"use strict";
const {fail}=require("./database");
const {DAY,unpack,checkSpace}=require("./media");
const children=["plans","answers","photo_tasks","stars","message_status","message_links","message_reactions","wish_details"];
const supported=new Set(["dailies","messages","wishes","plan","event","expense","goal","deposit","trip","song"]);

function stash(store,row,payload,image="") {
  if (!supported.has(row.kind)) fail(400,"暂不支持回收这类内容。");
  const now=Date.now();
  store.run("INSERT INTO recycle VALUES(?,?,?,?,?,?,?,?)",
    row.id,row.space_id,row.author,row.kind,JSON.stringify(payload),image,now,now+7*DAY);
}
// The caller must hold the same SQL transaction for archiving and removing the live row.
function stashEntry(store,id) {
  const row=store.one("SELECT * FROM entries WHERE id=?",id);
  if (!row) fail(404,"记录不存在。");
  const {image,...entry}=row;
  const payload={entry};
  for (const table of children) payload[table]=store.all(`SELECT * FROM ${table} WHERE entry_id=?`,id);
  stash(store,row,payload,image);
}
function stashMoment(store,space,id) {
  const moment=store.one("SELECT * FROM together_log WHERE space_id=? AND id=?",space,id);
  if (!moment) fail(404,"记录不存在。");
  const file=moment.kind==="song"&&store.one("SELECT image FROM track_files WHERE id=? AND space_id=?",id,space);
  stash(store,moment,{moment},file?.image||"");
  if (file) store.run("DELETE FROM music_rooms WHERE space_id=? AND song=?",space,id);
}
function listRecycle(store,user) {
  if (!user.space_id) return [];
  return store.all(`SELECT id,kind,removed,expires,payload FROM recycle
    WHERE space_id=? AND author=? AND expires>? AND kind NOT IN ('dailies','messages') ORDER BY removed DESC`,
    user.space_id,user.id,Date.now()).map(({payload,...item})=>{
      const {entry,moment}=JSON.parse(payload);
      const detail=moment?JSON.parse(moment.body):{};
      return {...item,label:entry?.content||detail.title||detail.note||"存入记录"};
    });
}
function insertRow(store,table,row) {
  const keys=Object.keys(row);
  if (keys.some(k=>!/^[a-z_]+$/.test(k))) fail(400,"记录格式异常。");
  store.run(`INSERT INTO ${table}(${keys.join(",")}) VALUES(${keys.map(()=>"?").join(",")})`,...Object.values(row));
}
function restore(store,user,id) {
  store.transaction(()=>{
    const row=store.one("SELECT * FROM recycle WHERE id=? AND expires>?",id,Date.now());
    if (!row) fail(404,"记录已恢复或已过期。");
    const moderated=["dailies","messages"].includes(row.kind);
    if (moderated ? !user.admin : user.space_id!==row.space_id||user.id!==row.author)
      fail(403,"无权恢复这条记录。");
    const data=JSON.parse(row.payload);
    if (data.entry) {
      if (row.image) checkSpace(store,row.space_id,unpack(row.image).size);
      for (const table of ["answers","photo_tasks"]) {
        const old=data[table][0];
        if (old && store.one(`SELECT 1 FROM ${table} WHERE author=? AND space_id=? AND day=?`,old.author,row.space_id,old.day))
          fail(409,"当天已经有新的记录，未覆盖新内容。");
      }
      insertRow(store,"entries",{...data.entry,image:row.image});
      for (const t of children) for (const value of data[t]||[]) insertRow(store,t,value);
      if (row.kind==="wishes") require("./wish-details").bumpWish(store,id);
    } else {
      if (row.kind==="deposit" && !store.one(`SELECT 1 FROM together_log WHERE id=? AND space_id=? AND kind='goal'`,
        JSON.parse(data.moment.body).goal,row.space_id)) fail(409,"请先恢复存钱目标。");
      insertRow(store,"together_log",data.moment);
      if (row.kind==="song"&&row.image) {
        checkSpace(store,row.space_id,unpack(row.image).size);
        store.run("INSERT INTO track_files VALUES(?,?,?)",id,row.space_id,row.image);
      }
    }
    store.run("DELETE FROM recycle WHERE id=?",row.id);
  });
}
module.exports={stashEntry,stashMoment,listRecycle,restore,insertRow};
