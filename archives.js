"use strict";
const {Buffer}=require("node:buffer");
const {hash,fail}=require("./database");
const {DAY,migrateImages,cleanMedia}=require("./media");
const {randomUUID}=require("node:crypto");

// Explicit list, in dependency order. Sessions, invitations, verification codes,
// reset codes and operational queues must never be restored as working credentials.
const tables=["users","closed_accounts","spaces","members","entries","plans","stars","reports",
  "answers","staff","configuration","identity_images","visits","events","notices","tickets",
  "questions","separations","ranking_votes","together_log","heart_log","photo_tasks","game_tables",
  "space_limits","recycle","appearance","message_status","message_links","message_reactions","track_files","wish_details","reveal_files"];
const chinaDate=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);
// A backup made just after midnight must not suppress the next 03:15 run.
const backupDay=ms=>chinaDate(ms-3*3600000);
function snapshot(store,at) {
  // No await while capturing a consistent SQL view. R2 images are immutable and
  // their second copies outlive the archives that can reference them.
  const chunks=[];
  let total=0;
  function line(value) {
    const bytes=Buffer.from(JSON.stringify(value)+"\n");
    total+=bytes.length;
    if (total>24*1024*1024) fail(507,"数据库快照超过 24 MiB。请先迁移旧照片，或改用分卷备份。");
    chunks.push(bytes);
  }
  line({format:"xiangyu-v7",at,tables});
  store.transaction(()=>{
    for (const table of tables) {
      const limit=["users","entries","recycle","identity_images","appearance","track_files","reveal_files"].includes(table)?1:50;
      let last=0;
      for (;;) {
        const result=store.all(`SELECT rowid AS cursor_id,* FROM ${table} WHERE rowid>? ORDER BY rowid LIMIT ?`,last,limit);
        for (const {cursor_id,...row} of result) {
          line([table,row]);
          last=cursor_id;
        }
        if (result.length<limit) break;
      }
    }
  });
  return Buffer.concat(chunks,total);
}
async function archive(store,at=Date.now()) {
  const bytes=snapshot(store,at);
  const digest=hash(bytes);
  const key=`archives/${chinaDate(at)}-${randomUUID()}-${digest}.jsonl`;
  await store.vault.put(key,bytes,{httpMetadata:{contentType:"application/x-ndjson",cacheControl:"private, no-store"}});
  try {
    const uploaded=await store.vault.get(key);
    if (!uploaded||hash(Buffer.from(await uploaded.arrayBuffer()))!==digest) fail(503,"快照读取校验失败。");
    store.run("INSERT INTO snapshots VALUES(?,?,?)",key,"R2",at);
  } catch(error) {
    await store.vault.delete([key]).catch(()=>{});
    throw error;
  }
  return key;
}

// Only read a snapshot already recorded for this site. Never accept an object
// path from the client, and return no record data, identifiers or file contents.
async function verifyLatestArchive(store) {
  const last=store.one("SELECT id,at FROM snapshots WHERE kind='R2' ORDER BY at DESC LIMIT 1");
  if (!last) fail(404,"还没有独立云备份。");
  const digest=last.id.match(/^archives\/\d{4}-\d{2}-\d{2}-[0-9a-f-]{36}-([0-9a-f]{64})\.jsonl$/)?.[1];
  if (!digest) fail(409,"快照名称不符合本站格式。");
  const file=await store.vault.get(last.id);
  if (!file) fail(404,"备份桶中找不到最近的快照。");
  if (file.size>24*1024*1024) fail(413,"文件超出快照上限。");
  const bytes=Buffer.from(await file.arrayBuffer());
  if (hash(bytes)!==digest) fail(409,"快照内容与写入时不一致，请保留旧副本并检查存储。");
  if (store.one("SELECT id FROM snapshots WHERE kind='R2' ORDER BY at DESC LIMIT 1")?.id!==last.id)
    fail(409,"已有更新的快照，请刷新后重新校验。");
  return {at:last.at,bytes:bytes.length,checked:Date.now()};
}

async function prune(store,now) {
  const expired=store.all("SELECT id FROM snapshots WHERE kind='R2' AND at<? LIMIT 100",now-30*DAY);
  if (expired.length) {
    await store.vault.delete(expired.map(r=>r.id));
    for (const row of expired) store.run("DELETE FROM snapshots WHERE id=?",row.id);
  }
}
function maintenance(store) {
  let busy=false;
  const status=key=>store.one("SELECT * FROM storage_jobs WHERE name=?",key);
  async function record(name,action) {
    const start=Date.now();
    store.run(`INSERT INTO storage_jobs VALUES(?,?,NULL,'') ON CONFLICT(name)
      DO UPDATE SET attempted=excluded.attempted,error=''`,name,start);
    try {
      const result=await action();
      store.run("UPDATE storage_jobs SET succeeded=?,error='' WHERE name=?",start,name);
      return result;
    } catch(error) {
      const message=error.status===507?error.message:"任务失败，请检查存储权限和可用容量后重试。";
      store.run("UPDATE storage_jobs SET error=? WHERE name=?",message,name);
      fail(503,message);
    }
  }
  async function localBackup() {
    const file=await store.storage.backup();
    store.run("INSERT INTO snapshots VALUES(?,?,?)",file,"SQLite · 自动",Date.now());
  }
  return async function run(mode="scheduled") {
    if (busy) fail(409,"正在执行存储任务。");
    const now=Date.now();
    if (mode==="archive" && status("archive")?.attempted>now-60000) fail(429,"请在一分钟后再试。");
    busy=true;
    try {
      store.run("DELETE FROM together_log WHERE kind='availability' AND json_extract(body,'$.expires')<=?",now);
      if (mode==="migrate") return await record("migrate",()=>migrateImages(store));
      if (mode==="archive") return await record("archive",()=>archive(store));
      const errors=[];
      const attempt=async (name,fn)=>{try { await record(name,fn); } catch(error) {errors.push(error);} };
      if (store.media && store.vault) await attempt("migrate",()=>migrateImages(store));
      const last=status("daily")?.succeeded;
      if (!last || backupDay(last)!==backupDay(now)) {
        if (store.vault) await attempt("daily",()=>archive(store,now));
        else if (store.storage.engine==="SQLite" && store.storage.backup) await attempt("daily",localBackup);
        else if (store.storage.engine==="Cloudflare") await attempt("daily",()=>{throw new Error("Missing R2");});
      }
      await attempt("clean",async()=>{
        if (store.vault) await prune(store,now);
        if (store.storage.prune) await store.storage.prune();
        await cleanMedia(store);
      });
      if (errors.length) throw errors[0];
    } finally {busy=false;}
  };
}
module.exports={maintenance,tables,snapshot,verifyLatestArchive};
