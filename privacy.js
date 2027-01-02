"use strict";
const {randomUUID}=require("node:crypto");
const {fail}=require("./database");
const {togetherState}=require("./together");
const {togetherCatalog}=require("./catalog");
const {retire,usage,forgetPhotos}=require("./media");
const {listRecycle}=require("./recycling");
const {personalPlans,forgetWishContributions}=require("./wish-details");

function privateStatus(store,user) {
  return {album:user.space_id?usage(store,user.space_id,Date.now()):null,recycle:listRecycle(store,user)};
}
function personalExport(store,user) {
  const data=store.state(user.id);
  const mine=row=>row.author===user.id;
  const result={
    format:"xiangyu-personal-v1",exportedAt:new Date().toISOString(),profile:data.user,
    feedback:store.all("SELECT body,reply,created,updated FROM tickets WHERE user_id=?",user.id),
    space:data.space,album:[],messages:[],wishes:[],activities:[],hearts:[]
  };
  if (data.space) {
    result.album=data.dailies.filter(mine);
    const ownPhotos=new Set(result.album.filter(r=>r.image).map(r=>r.id));
    const ownMessages=new Set(data.messages.filter(mine).map(m=>m.id));
    result.messages=data.messages.filter(mine).map(({reactions,replyTo,...message})=>({
      ...message,replyTo:ownMessages.has(replyTo)?replyTo:null
    }));
    result.reactions=data.messages.flatMap(m=>(m.reactions||[]).filter(mine).map(r=>({
      emoji:r.emoji,entry:mine(m)?m.id:null,messageCreatedAt:m.createdAt
    })));
    result.wishes=data.wishes.filter(mine);
    const shared=togetherState(store,data);
    result.duets=shared.photos.filter(p=>mine(p)&&ownPhotos.has(p.id));
    const ownEntries=new Set(result.album.map(r=>r.id));
    const activities=shared.rows.filter(row=>mine(row)&&row.kind!=="noticed"&&!row.sealed);
    result.yearbookContributions=[];
    for (const row of shared.rows) {
      if (row.kind!=="chapter"&&row.kind!=="edition") continue;
      const contribution={kind:row.kind,year:row.year,month:row.month};
      if (row.picks) row.picks=row.picks.filter(id=>ownPhotos.has(id));
      const keys=row.kind==="chapter"?["note","entry","picks"]:["title","cover","style"];
      for (const key of keys) {
        // Earlier shared revisions have no attribution. Do not guess who wrote them.
        const writer=row.writers?row.writers[key]:row.rev===1?row.author:null;
        if (writer!==user.id||key==="cover"&&!ownPhotos.has(row.cover)||key==="entry"&&!ownEntries.has(row.entry)) {
          delete row[key];
        } else contribution[key]=row[key];
      }
      if (!mine(row)&&keys.some(key=>contribution[key])) result.yearbookContributions.push(contribution);
      delete row.writers;
    }
    result.wishContributions=personalPlans(data.wishes,activities,user.id);
    const ownTrips=new Set(activities.filter(row=>row.kind==="trip").map(row=>row.id));
    const ownActivities=new Set(activities.map(row=>row.id));
    result.activities=activities.map(row=>{
      if (row.kind==="pairlink") {
        row.photos=row.photos.filter(id=>ownPhotos.has(id));
        if (!/^little:\d{1,2}$/.test(row.target)&&!ownActivities.has(row.target.split(":")[1])) delete row.target;
      }
      if (row.kind==="expense"&&!ownTrips.has(row.tripId)) delete row.tripId;
      if (row.kind==="datechoice") {
        delete row.choice;
        delete row.ticket;
        row.ideas=row.ideas.filter(id=>ownActivities.has(id)||togetherCatalog.ideas.some(q=>q.id===id));
      }
      if (["meetnote","couponmemo"].includes(row.kind)&&!ownActivities.has(row.ticket)) delete row.ticket;
      if (["meet","littlenote","littledone","littlewant"].includes(row.kind)&&row.item&&
          !/^\d{1,2}$/.test(row.item)&&!ownActivities.has(row.item)) delete row.item;
      // Do not package another person's reply or a link to their photograph.
      if (row.kind==="kiss") delete row.reply;
      if (row.kind==="surprisereply") delete row.parent;
      if (row.kind==="giftreply") delete row.gift;
      if (row.kind==="homereply") delete row.entry;
      if (row.kind==="pairpage"||row.kind==="pairleaf") {
        if (!ownEntries.has(row.entry)) delete row.entry;
        if (!ownActivities.has(row.event)) delete row.event;
        delete row.parent;delete row.kept;
      }
      if (row.kind==="gallerywall") {
        row.photos=row.photos.filter(id=>ownPhotos.has(id));
        if (!ownActivities.has(row.souvenir)) delete row.souvenir;
      }
      if (row.kind==="moodreply") {
        delete row.entry;
        delete row.seen;
      }
      if (["trip","meetnote","couponmemo","letter","photocomment","littlenote"].includes(row.kind)&&!ownPhotos.has(row.photo)) delete row.photo;
      if (row.kind==="photobook") {
        row.photos=row.photos.filter(id=>ownPhotos.has(id));
        if (!ownPhotos.has(row.cover)) row.cover=row.photos[0]||"";
      }
      if (row.kind==="letter") {
        delete row.replyTo;
        delete row.opened;
      }
      if (row.kind==="trip") {
        row.photos=row.photos.filter(id=>ownPhotos.has(id));
        if (!result.wishes.some(w=>w.id===row.wish)) delete row.wish;
      }
      if (row.kind==="meet") {
        delete row.lastActor;
        delete row.lastAction;
        for (const field of ["offer","slot"]) if (row[field]?.by!==user.id) delete row[field];
        if (!result.wishes.some(w=>w.id===row.wish)) delete row.wish;
      }
      return row;
    });
    result.hearts=store.all("SELECT day,task,value FROM heart_log WHERE author=? AND space_id=?",user.id,user.space_id);
  }
  return result;
}
function clearPersonal(store,user) {
  const {run,one,all}=store;
  if (user.space_id) run("DELETE FROM distance_shares WHERE space_id=?",user.space_id);
  retire(store,one("SELECT image FROM users WHERE id=?",user.id).image);
  retire(store,one("SELECT image FROM appearance WHERE id=?",user.id)?.image);
  run("UPDATE appearance SET image='',shortcuts='[]',revision=revision+1 WHERE id=?",user.id);
  for (const table of ["mail_verifications","recovery","stars","tickets","ranking_votes","invites"]) {
    run(`DELETE FROM ${table} WHERE user_id=?`,user.id);
  }
  for (const row of all(`SELECT id,payload FROM recycle WHERE kind IN ('messages','dailies') AND instr(payload,?)>0`,user.id)) {
    const data=JSON.parse(row.payload);
    data.stars=data.stars.filter(r=>r.user_id!==user.id);
    run("UPDATE recycle SET payload=? WHERE id=?",JSON.stringify(data),row.id);
  }
  run("UPDATE users SET email='',mood='',birthday='',image='',avatar='♡' WHERE id=?",user.id);
  run(`DELETE FROM together_log WHERE kind='moodreply' AND tag IN
    (SELECT id FROM together_log WHERE kind='mood' AND author=?)`,user.id);
  run("DELETE FROM together_log WHERE kind IN ('mood','moodreply','letterstar','availability','littlewant','littlenote','pairlink','quietprefs','noticed') AND author=?",user.id);
}
function closeAccount(store,user) {
  if (user.space_id) fail(409,"请先完成双人空间的解绑，再注销账号。");
  const {run,all}=store;
  clearPersonal(store,user);
  forgetWishContributions(store,user.id);
  run("DELETE FROM message_reactions WHERE user_id=?",user.id);
  for (const row of all("SELECT id,payload FROM recycle WHERE kind='messages' AND instr(payload,?)>0",user.id)) {
    const data=JSON.parse(row.payload);
    data.message_reactions=(data.message_reactions||[]).filter(r=>r.user_id!==user.id);
    run("UPDATE recycle SET payload=? WHERE id=?",JSON.stringify(data),row.id);
  }
  run("DELETE FROM appearance WHERE id=?",user.id);
  run(`DELETE FROM together_log WHERE kind='pairleaf' AND tag IN
    (SELECT id FROM together_log WHERE kind='pairpage' AND author=?)`,user.id);
  run(`DELETE FROM together_log WHERE kind='homereply' AND tag IN
    (SELECT id FROM together_log WHERE kind='homenote' AND author=?)`,user.id);
  run(`DELETE FROM together_log WHERE kind='ideavote' AND json_extract(body,'$.idea') IN
    (SELECT id FROM together_log WHERE kind='dateidea' AND author=?)`,user.id);
  run(`DELETE FROM together_log WHERE kind='letterstar' AND json_extract(body,'$.letter') IN
    (SELECT id FROM together_log WHERE kind='letter' AND author=?)`,user.id);
  run(`DELETE FROM together_log WHERE kind IN ('songnote','songlike') AND json_extract(body,'$.song') IN
    (SELECT id FROM together_log WHERE author=? AND kind='song'
     UNION ALL SELECT id FROM recycle WHERE author=? AND kind='song')`,user.id,user.id);
  for (const table of ["entries","recycle"]) {
    forgetPhotos(store,all(`SELECT id FROM ${table} WHERE author=? AND kind='dailies' AND image<>''`,user.id).map(r=>r.id));
    for (const row of all(`SELECT image FROM ${table} WHERE author=? AND image LIKE 'r2:%'`,user.id)) retire(store,row.image);
    run(`DELETE FROM ${table} WHERE author=?`,user.id);
  }
  for (const table of ["sessions","staff","visits"]) run(`DELETE FROM ${table} WHERE user_id=?`,user.id);
  run("DELETE FROM reports WHERE reporter=?",user.id);
  run("DELETE FROM heart_log WHERE author=?",user.id);
  for (const row of all(`SELECT f.image FROM reveal_files f JOIN together_log t ON t.id=f.id WHERE t.author=?`,user.id))
    retire(store,row.image);
  run(`DELETE FROM together_log WHERE kind='surprisereply' AND tag IN
    (SELECT id FROM together_log WHERE kind='surprise' AND author=?)`,user.id);
  for (const row of all(`SELECT f.image FROM track_files f JOIN together_log t ON t.id=f.id WHERE t.author=?`,user.id))
    retire(store,row.image);
  run("DELETE FROM music_rooms WHERE space_id IN (SELECT space_id FROM members WHERE user_id=?)",user.id);
  run("DELETE FROM together_log WHERE author=?",user.id);
  run(`UPDATE together_log SET body=json_set(body,'$.reply','') WHERE kind='kiss'
    AND space_id IN (SELECT space_id FROM members WHERE user_id=?)`,user.id);
  run("DELETE FROM game_tables WHERE space_id IN (SELECT space_id FROM members WHERE user_id=?)",user.id);
  run("UPDATE events SET actor='已注销' WHERE actor=?",user.username);
  run("UPDATE events SET target='已注销' WHERE target=? OR instr(target,?)=1",user.username,user.username+" · ");
  // Keep an anonymous key only so foreign keys in the former partner's archived data remain valid.
  run(`UPDATE users SET username=?,password_hash='',name='已注销',gender='保密',disabled=1,
    theme='sage',background='paper',created_at=0 WHERE id=?`,"!closed-"+randomUUID(),user.id);
  run("INSERT INTO closed_accounts VALUES(?,?)",user.id,Date.now());
}

module.exports={privateStatus,personalExport,clearPersonal,closeAccount};
