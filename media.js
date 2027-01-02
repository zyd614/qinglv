"use strict";
const {randomUUID}=require("node:crypto");
const {Buffer}=require("node:buffer");
const {fail,hash}=require("./database");

const DAY=86400000, MIB=1024*1024, DEFAULT_MB=256;
const sizeSQL=`CASE WHEN image='' THEN 0 WHEN image LIKE 'r2:%' THEN CAST(substr(image,4) AS INTEGER)
 ELSE (length(image)-instr(image,','))/4*3 - CASE WHEN substr(image,-2)='==' THEN 2
 WHEN substr(image,-1)='=' THEN 1 ELSE 0 END END`;
const allImages=`SELECT image FROM entries WHERE image<>'' UNION ALL SELECT image FROM users WHERE image<>''
  UNION ALL SELECT image FROM appearance WHERE image<>''
  UNION ALL SELECT image FROM track_files
  UNION ALL SELECT image FROM reveal_files
  UNION ALL SELECT image FROM recycle WHERE image<>''`;
function usage(store,space,visibleAt=null) {
  const row=store.one(`SELECT coalesce(sum(${sizeSQL}),0) AS used,count(CASE WHEN kind='dailies' OR photo=1 THEN 1 END) AS count,
    count(CASE WHEN kind='messages' AND coalesce(photo,0)=0 THEN 1 END) AS voices
    FROM entries LEFT JOIN message_links ON entries.id=message_links.entry_id WHERE space_id=? AND image<>''`,space);
  const tracks=store.one(`SELECT coalesce(sum(${sizeSQL}),0) AS bytes,count(*) AS count FROM track_files WHERE space_id=?`,space);
  const sealed=store.one(`SELECT coalesce(sum(${sizeSQL}),0) AS bytes,count(*) AS count FROM reveal_files
    WHERE space_id=? AND (? IS NULL OR id IN (SELECT id FROM together_log WHERE space_id=? AND kind='surprise' AND json_extract(body,'$.at')<=?))`,space,visibleAt,space,visibleAt);
  return {...row,count:row.count+sealed.count,used:row.used+tracks.bytes+sealed.bytes,tracks:tracks.count,
    limit:store.one("SELECT capacity FROM space_limits WHERE space_id=?",space)?.capacity??DEFAULT_MB*MIB};
}
function checkSpace(store,space,bytes) {
  if (!space) fail(403,"请先完成配对。");
  const {used,limit}=usage(store,space);
  if (used+bytes>limit) fail(413,"媒体共享额度不足，请联系站长调整额度。");
}
// A manual check only. Keep object keys and pagination cursors inside the Worker.
function bucketMeter(store) {
  let pending,last;
  const cached=()=>last && Date.now()-last.at<15*60000 ? last : undefined;
  async function measure(bucket) {
    let cursor,bytes=0,count=0;
    try {
      for (let i=0;i<5;i++) {
        const page=await bucket.list({limit:1000,cursor});
        for (const item of page.objects) {
          bytes+=item.size;
          count++;
        }
        if (!page.truncated) return {bytes,count,partial:false};
        if (!page.cursor||page.cursor===cursor) break;
        cursor=page.cursor;
      }
      return {bytes,count,partial:true};
    } catch {
      return null;
    }
  }
  async function scan() {
    const [media,vault]=await Promise.all([measure(store.media),measure(store.vault)]);
    const result={at:Date.now(),media,vault};
    if (media&&vault) last=result;
    return result;
  }
  return {cached,read:()=>cached()||(pending??=scan().finally(()=>{pending=null;}))};
}
function storageStats(store) {
  const images=store.one(`SELECT count(*) AS amount,coalesce(sum(${sizeSQL}),0) AS bytes,
    count(CASE WHEN image LIKE 'r2:%' THEN 1 END) AS objects,
    count(CASE WHEN image LIKE 'data:%' THEN 1 END) AS inline
    FROM (${allImages})`);
  const spaces=store.all(`SELECT s.id,coalesce(l.capacity,?) AS capacity,coalesce(t.used,0) AS used,
    coalesce(t.n,0) AS count, x.archived FROM spaces s LEFT JOIN space_limits l ON s.id=l.space_id
    LEFT JOIN separations x ON s.id=x.space_id LEFT JOIN
    (SELECT space_id,count(*) AS n,sum(${sizeSQL}) AS used FROM
      (SELECT space_id,image FROM entries WHERE image<>'' UNION ALL SELECT space_id,image FROM track_files UNION ALL SELECT space_id,image FROM reveal_files) GROUP BY space_id) t
    ON s.id=t.space_id ORDER BY used DESC,s.created_at DESC`,DEFAULT_MB*MIB);
  return {images,spaces,defaultMiB:DEFAULT_MB,objects:!!(store.media&&store.vault),
    jobs:store.all("SELECT * FROM storage_jobs"),
    pending:store.one("SELECT count(*) AS n FROM media_cleanup WHERE active_until>0").n,
    recycle:store.all(`SELECT id,kind,space_id AS space,removed,expires FROM recycle
      WHERE expires>? AND kind IN ('dailies','messages') ORDER BY removed DESC`,Date.now())};
}
function setQuota(store,id,miB) {
  if (!Number.isInteger(miB)||miB<1||miB>102400) fail(400,"请填写 1 至 102400 之间的整数。");
  if (!store.one("SELECT 1 FROM spaces WHERE id=?",id)) fail(404,"空间不存在。");
  store.run("INSERT OR REPLACE INTO space_limits VALUES(?,?)",id,miB*MIB);
}
function unpack(image) {
  if (image.startsWith("r2:")) {
    const match=/^r2:(\d+):(png|jpeg|webp|webm|mp4|ogg|mpeg):([a-f0-9-]{36}):([a-f0-9]{64})$/.exec(image);
    if (!match) fail(500,"媒体文件引用异常。");
    const [,size,type,id,digest]=match;
    const prefix=["webm","mp4","ogg","mpeg"].includes(type)?"audio/":"image/";
    return {size:Number(size),type:prefix+type,key:`media/${id}-${digest}`,digest};
  }
  const split=image.indexOf(",");
  const bytes=Buffer.from(image.slice(split+1),"base64");
  return {size:bytes.length,bytes,type:image.slice(5,image.indexOf(";"))};
}
async function checkedGet(bucket,file) {
  const result=await bucket.get(file.key);
  if (!result) return null;
  const bytes=Buffer.from(await result.arrayBuffer());
  return bytes.length===file.size && hash(bytes)===file.digest ? bytes : null;
}
async function checkedPut(bucket,file,bytes) {
  await bucket.put(file.key,bytes,{httpMetadata:{contentType:file.type,cacheControl:"private, no-store"}});
  if (!await checkedGet(bucket,file)) throw new Error("Media verification failed");
}
async function readMedia(store,image) {
  const file=unpack(image);
  if (file.bytes) return file;
  if (!store.media||!store.vault) fail(503,"媒体存储未连接，请联系站长。");
  let bytes=await checkedGet(store.media,file).catch(()=>null);
  if (!bytes) {
    bytes=await checkedGet(store.vault,file).catch(()=>null);
    if (!bytes) fail(503,"媒体文件暂不可用，请稍后重试。");
    // Serve a verified mirror without rewriting a potentially retired object.
  }
  return {type:file.type,bytes};
}
function retire(store,image,now=Date.now()) {
  if (!image?.startsWith("r2:")) return;
  store.run("INSERT OR REPLACE INTO media_cleanup VALUES(?,?,?)",image,now,now+31*DAY);
}
async function stageMedia(store,image) {
  if (!image || !store.media && !store.vault && store.storage.engine!=="Cloudflare") return image;
  if (!store.media||!store.vault) fail(503,"请先连接媒体和备份存储。");
  const {bytes,type}=unpack(image);
  const ref=`r2:${bytes.length}:${type.slice(6)}:${randomUUID()}:${hash(bytes)}`;
  const file=unpack(ref);
  // A crash before the SQL commit must leave a reclaimable upload, not a permanent orphan.
  store.run("INSERT INTO media_cleanup VALUES(?,?,?)",ref,Date.now()+3600000,Date.now()+3600000);
  try {
    await checkedPut(store.vault,file,bytes);
    await checkedPut(store.media,file,bytes);
    return ref;
  } catch {
    fail(503,"媒体文件未能完整保存，请稍后重试。");
  }
}
function acceptMedia(store,image) {
  if (image?.startsWith("r2:")&&!store.run("DELETE FROM media_cleanup WHERE ref=? AND active_until>?",image,Date.now()).changes)
    fail(409,"文件上传已过期，请重试。");
}
async function migrateImages(store,max=12) {
  if (!store.media||!store.vault) fail(409,"当前没有连接两份对象存储。");
  let moved=0;
  for (const table of ["users","entries","recycle","appearance","track_files","reveal_files"]) {
    const ids=store.all(`SELECT id FROM ${table} WHERE image LIKE 'data:%' LIMIT ?`,max-moved);
    for (const {id} of ids) {
      const before=store.one(`SELECT image FROM ${table} WHERE id=?`,id)?.image;
      if (!before?.startsWith("data:")) continue;
      const ref=await stageMedia(store,before);
      store.transaction(()=>{
        const update=store.run(`UPDATE ${table} SET image=? WHERE id=? AND image=?`,ref,id,before);
        if (update.changes) { acceptMedia(store,ref); moved++; }
      });
    }
    if (moved>=max) break;
  }
  return moved;
}
// Keep links during the restore window. Remove them together only after permanent deletion.
function forgetPhotos(store,ids) {
  if (!ids.length) return;
  const gone=new Set(ids);
  store.run(`DELETE FROM together_log WHERE kind='pairlink' AND EXISTS
    (SELECT 1 FROM json_each(body,'$.photos') WHERE value IN (SELECT value FROM json_each(?)))`,JSON.stringify(ids));
  store.run(`UPDATE together_log SET body=json_set(body,'$.photo','') WHERE kind='littlenote'
    AND json_extract(body,'$.photo') IN (SELECT value FROM json_each(?))`,JSON.stringify(ids));
  store.run(`DELETE FROM together_log WHERE kind='photocomment'
    AND json_extract(body,'$.photo') IN (SELECT value FROM json_each(?))`,JSON.stringify(ids));
  function prune(row) {
    const record=JSON.parse(row.body);
    const original=record.photos||[record.photo].filter(Boolean);
    const photos=original.filter(id=>!gone.has(id));
    if (photos.length===original.length) return false;
    record.photos=photos;
    if (row.kind==="trip") record.photo=photos[0]||"";
    else if (gone.has(record.cover)) record.cover=photos[0]||"";
    row.body=JSON.stringify(record);
    return true;
  }
  for (const row of store.all("SELECT id,kind,body FROM together_log WHERE kind IN ('photobook','trip')")) {
    if (prune(row)) store.run("UPDATE together_log SET body=? WHERE id=?",row.body,row.id);
  }
  for (const row of store.all("SELECT id,payload FROM recycle WHERE kind='trip'")) {
    const data=JSON.parse(row.payload);
    if (prune(data.moment)) store.run("UPDATE recycle SET payload=? WHERE id=?",JSON.stringify(data),row.id);
  }
}
async function cleanMedia(store) {
  const now=Date.now();
  store.transaction(()=>{
    store.run("DELETE FROM distance_shares WHERE expires<=?",now);
    store.run("DELETE FROM music_rooms WHERE changed<=?",now-DAY);
    const expired=store.all("SELECT id,kind,image FROM recycle WHERE expires<=? LIMIT 100",now);
    forgetPhotos(store,expired.filter(r=>r.kind==="dailies"&&r.image).map(r=>r.id));
    for (const row of expired) {
      if (row.kind==="song") store.run(`DELETE FROM together_log WHERE kind IN ('songnote','songlike')
        AND json_extract(body,'$.song')=?`,row.id);
      retire(store,row.image,now);
      store.run("DELETE FROM recycle WHERE id=?",row.id);
    }
  });
  if (!store.media||!store.vault) return;
  const jobs=store.all(`SELECT * FROM media_cleanup WHERE (active_until>0 AND active_until<=?) OR mirror_until<=? LIMIT 100`,now,now);
  if (!jobs.length) return;
  const live=jobs.filter(r=>r.active_until>0),expired=jobs.filter(r=>r.mirror_until<=now);
  if (live.length) {
    await store.media.delete(live.map(r=>unpack(r.ref).key));
    for (const {ref} of live) store.run("UPDATE media_cleanup SET active_until=0 WHERE ref=?",ref);
  }
  if (expired.length) {
    await store.vault.delete(expired.map(r=>unpack(r.ref).key));
    for (const {ref} of expired) store.run("DELETE FROM media_cleanup WHERE ref=?",ref);
  }
}
module.exports={usage,storageStats,bucketMeter,setQuota,checkSpace,unpack,readMedia,retire,stageMedia,acceptMedia,migrateImages,cleanMedia,forgetPhotos,DAY};
