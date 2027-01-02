"use strict";
const {randomUUID}=require("node:crypto");
const {fail}=require("./database");

// Only opaque change notifications cross the waiting connection. The client
// fetches actual content through the normal authenticated state endpoint.
function liveUpdates(store) {
  const rooms=new Map();
  let sweepAt=0;
  function wake(room) {
    for (const finish of room.waiters.values()) finish();
  }
  function changed(space) {
    const room=rooms.get(space);
    if (room) {
      room.cursor=randomUUID();
      delete room.nextReveal;
      wake(room);
    }
  }
  function prune(now) {
    if (now<sweepAt) return;
    sweepAt=now+20000;
    for (const [id,room] of rooms) {
      for (const [key,tab] of room.tabs) if (tab.until<=now) room.tabs.delete(key);
      if (!room.waiters.size && room.expires<=now) rooms.delete(id);
    }
  }
  function online(room,except) {
    return [...room.tabs.values()].some(tab=>tab.id!==except && tab.until>Date.now());
  }
  function hide(user) {
    const room=rooms.get(user.space_id);
    if (!room) return;
    for (const [key,tab] of room.tabs) if (tab.id===user.id) room.tabs.delete(key);
    wake(room);
  }
  async function poll(user,body,recheck) {
    const space=user.space_id;
    if (!space) fail(403,"请先完成配对。");
    if (typeof body.tab!=="string"||!/^[a-f0-9-]{36}$/.test(body.tab)) fail(400,"连接标识无效。");
    const now=Date.now();
    prune(now);
    const room=rooms.get(space) || {cursor:randomUUID(),tabs:new Map(),waiters:new Map()};
    room.expires=now+60000;
    rooms.set(space,room);
    // Do not send an upcoming deadline to either browser. Wake the existing
    // long poll with a fresh opaque cursor when a delivery becomes due.
    if (room.nextReveal&&room.nextReveal<=now) changed(space);
    if (room.nextReveal===undefined) {
      room.nextReveal=store.one(`SELECT min(json_extract(body,'$.at')) AS due FROM together_log
        WHERE space_id=? AND kind IN ('surprise','pairpage') AND json_extract(body,'$.at')>?`,space,now)?.due||0;
    }
    const key=user.id+"/"+body.tab;
    room.waiters.get(key)?.();
    if (body.leave) {
      if (room.tabs.delete(key)) wake(room);
      return {closed:true};
    }
    if ([...room.waiters.keys()].filter(k=>k.startsWith(user.id+"/")).length>=6) fail(429,"同时打开的页面过多。");
    const visible=store.one("SELECT visible FROM appearance WHERE id=?",user.id)?.visible!==0;
    const scene=visible&&["room","companion"].includes(body.scene)?body.scene:"";
    const sameScene=()=>!!scene&&[...room.tabs.values()].some(t=>t.id!==user.id&&t.scene===scene&&t.until>Date.now());
    if (visible) {
      const previousScene=room.tabs.get(key)?.scene;
      const first=![...room.tabs.values()].some(t=>t.id===user.id && t.until>now);
      room.tabs.set(key,{id:user.id,until:now+40000,scene});
      if (first||scene!==(previousScene||"")) wake(room);
    }
    if (body.cursor===room.cursor && body.online===online(room,user.id) && !!body.together===sameScene()) {
      await new Promise(resolve=>{
        const finish=()=>{
          clearTimeout(timer);
          room.waiters.delete(key);
          resolve();
        };
        const timer=setTimeout(()=>{
          if (room.nextReveal&&room.nextReveal<=Date.now()) changed(space);
          else finish();
        },room.nextReveal?Math.min(20000,Math.max(1,room.nextReveal-Date.now()+15)):20000);
        room.waiters.set(key,finish);
      });
    }
    recheck();
    const stillVisible=scene&&store.one("SELECT visible FROM appearance WHERE id=?",user.id)?.visible!==0;
    return {cursor:room.cursor,online:online(room,user.id),...(scene?{together:!!stillVisible&&sameScene()}:{})};
  }
  return {poll,changed,hide};
}
function markRead(store,user,ids) {
  if (!user.space_id) fail(403,"请先完成配对。");
  if (!Array.isArray(ids)||!ids.length||ids.length>50||ids.some(id=>typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id)))
    fail(400,"请选择要标记的留言。");
  const seen=Date.now();
  const updated=store.all(`UPDATE message_status SET seen=? WHERE seen=0 AND entry_id IN
    (SELECT id FROM entries WHERE kind='messages' AND space_id=? AND author<>? AND id IN (${ids.map(()=>"?").join(",")}))
    RETURNING entry_id AS id`,seen,user.space_id,user.id,...ids);
  return {seen,ids:updated.map(row=>row.id)};
}
module.exports={liveUpdates,markRead};
