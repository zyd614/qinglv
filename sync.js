"use strict";
const {hash}=require("./database");

// Each version describes an already authorized view, never raw database rows.
// Losing the optional index (e.g. on a Worker restart) only costs a bigger batch
// for a changed list. Unchanged lists still match their own version.
const stamp=value=>hash(JSON.stringify(value)).slice(0,32);
const limit=32000;
function memberSync() {
  const indexes=new Map(),issued=new Map();
  let size=0;
  function remember(key,blocks) {
    if (indexes.has(key)||!blocks.length||blocks.length>limit) return;
    while (size+blocks.length>limit) {
      const oldest=indexes.keys().next().value;
      size-=indexes.get(oldest).length;
      indexes.delete(oldest);
    }
    indexes.set(key,blocks);
    size+=blocks.length;
  }

  function reusable(user,requested,revision) {
    if (!requested || !user.space_id || !issued.has(requested)) return false;
    return issued.get(requested)===revision && requested.split(".")[1]===stamp([user.id,user.space_id,user.tier||null]);
  }

  function send(data,requested,headers,status,revision,skipHistory) {
    const {dailies,messages,wishes,together,...details}=data;
    const {rows,photos,...activity}=together;
    const lists={dailies,messages,wishes,rows,photos};
    const scope=stamp([data.user.id,data.space.id,data.staff]);
    const previous=requested.split(".");
    const valid=previous[1]===scope&&previous.length===9;
    const versions=["v1",scope,stamp(details),stamp(activity)];
    const manifest={counts:{}};
    if (!valid||previous[2]!==versions[2]) manifest.details=details;
    if (!valid||previous[3]!==versions[3]) manifest.activity=activity;
    const patches=[];
    for (const [key,list] of Object.entries(lists)) {
      if (skipHistory && ["dailies","messages","wishes"].includes(key)) {
        versions.push(previous[versions.length]);
        continue;
      }
      // Newest first. Anchor blocks at the oldest end so prepending a message
      // doesn't move every boundary. Activities change individually in place.
      const width=key==="rows"?1:32;
      const blocks=[];
      for (let end=list.length;end>0;end-=width) {
        const start=Math.max(0,end-width);
        blocks.push({start,length:end-start,id:stamp(list.slice(start,end))});
      }
      blocks.reverse();
      const token=stamp([scope,key,blocks.map(b=>b.id)]);
      const before=valid&&previous[versions.length];
      versions.push(token);
      if (before!==token) {
        manifest.counts[key]=list.length;
        const old=new Map(indexes.get(before)?.map(b=>[b.id,b]));
        patches.push({key,list,blocks,old});
      }
      remember(token,blocks);
    }
    const token=versions.join(".");
    if (issued.size>=512) issued.delete(issued.keys().next().value);
    issued.set(token,revision);
    headers.set("X-Encounter-Sync",token);
    if (requested===token) return new Response(null,{headers,status:204});

    // One consistent read, streamed in batches. No second SQL query or write
    // retry is needed if a partner changes something during transmission.
    function* lines() {
      yield manifest;
      for (const {key,list,blocks,old} of patches) {
        let batch=[];
        for (const block of blocks) {
          const reuse=old.get(block.id);
          if (reuse) {
            const last=batch.at(-1);
            if (Array.isArray(last)&&last[0]+last[1]===reuse.start) last[1]+=reuse.length;
            else batch.push([reuse.start,reuse.length]);
          } else batch.push(...list.slice(block.start,block.start+block.length));
          if (batch.length>=128) {
            yield [key,batch];
            batch=[];
          }
        }
        if (batch.length) yield [key,batch];
      }
      yield "end";
    }
    const source=lines(),encoder=new TextEncoder();
    headers.set("Content-Type","application/x-ndjson; charset=utf-8");
    return new Response(new ReadableStream({
      pull(controller) {
        const {done,value}=source.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(JSON.stringify(value)+"\n"));
      }
    }),{headers,status});
  }
  return {reusable,send};
}
module.exports={memberSync};
