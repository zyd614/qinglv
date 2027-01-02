"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const fs=require("node:fs");
const path=require("node:path");
const {tmpdir}=require("node:os");
const {openStore}=require("./local-sql");
const {createApi}=require("./api");
const {maintenance}=require("./archives");
const {restoreArchive}=require("./restore-archive");
const {DAY,unpack,cleanMedia,usage,migrateImages}=require("./media");
const password=randomUUID();
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=","base64");
const picture="data:image/png;base64,"+png.toString("base64");
class Bucket extends Map {
  async get(key) {
    const bytes=super.get(key);
    return bytes&&{arrayBuffer:async()=>bytes};
  }
  async put(key,value) {
    if (this.fault) throw new Error("offline");
    this.set(key,Buffer.from(value));
  }
  async delete(keys) {
    for (const key of keys) super.delete(key);
  }
}
async function platform(t,config={}) {
  const store=openStore(":memory:");
  t.after(store.close);
  const media=store.media=new Bucket(),vault=store.vault=new Bucket();
  store.maintenance=maintenance(store);
  const api=createApi(store,{ADMIN_PASSWORD:password,...config});
  function session() {
    let cookie="";
    return async(route,body,status=200,method=body?"POST":"GET",range)=>{
      const res=await api({method,headers:{cookie,"content-type":"application/json",range},
        body:body?[Buffer.from(JSON.stringify(body))]:[]},"/api/"+route,"local");
      assert.equal(res.status,status,route+" "+res.status);
      if (res.headers.get("set-cookie")) cookie=res.headers.get("set-cookie").split(";")[0];
      if (/^(image|audio)\//.test(res.headers.get("content-type"))) return Buffer.from(await res.arrayBuffer());
      return res.json();
    };
  }
  const [a,b,c,admin]=[session(),session(),session(),session()];
  const aa=await a("register",{username:"alice",password},201);
  const bb=await b("register",{username:"bob",password},201);
  await c("register",{username:"third",password},201);
  await admin("login",{username:"admin",password});
  const {space}=await b("join",{code:(await a("invites",{})).invite.code});
  return {store,media,vault,a,b,c,session,admin,space:space.id,alice:aa.user.id,bob:bb.user.id};
}

test("日常重试复用原记录，按作者隔离，不重复写入相册、媒体和奖励",async t=>{
  const {a,b,c,media,vault,store}=await platform(t);
  const post={content:" 一起看海 ",requestId:randomUUID()};
  await c("dailies",post,403);
  await a("dailies",{...post,requestId:"bad"},400);
  const created=await a("dailies",post,201);
  assert.deepEqual((await a("dailies",post)).dailies,created.dailies);
  await a("dailies",{...post,content:"改过了"},409);
  await a("dailies",{...post,image:picture},409);
  assert.equal((await b("dailies",post,201)).dailies.length,2);
  const first=(await a("dailies",{image:picture},201)).dailies.find(row=>row.image).id;
  const book=data=>data.together.rows.find(row=>row.kind==="photobook");
  const {id:album}=book(await a("together/photobook",{title:"相片",photos:[first]}));
  const photo={requestId:randomUUID(),image:picture,album};
  const sent=await a("dailies",photo,201);
  const retry=await a("dailies",photo);
  assert.equal(retry.dailies.length,4);
  assert.equal(retry.together.balance,sent.together.balance);
  assert.deepEqual(book(retry).photos,book(sent).photos);
  assert.equal(book(retry).photos.length,2);
  assert.equal(media.size,2);
  assert.equal(vault.size,2);
  const id=created.dailies[0].id;
  store.transaction(()=>{
    require("./recycling").stashEntry(store,id);
    store.run("DELETE FROM entries WHERE id=?",id);
  });
  await a("dailies",post,409);
  assert.equal((await b("state")).dailies.length,3);
});

test("同一次发布的两个请求交错写入媒体时，只提交一篇日常并清理暂存副本",async t=>{
  const {a,store,media,vault}=await platform(t);
  const photo={requestId:randomUUID(),image:picture};
  const started=Promise.withResolvers(),resume=Promise.withResolvers();
  const put=vault.put.bind(vault);
  vault.put=async(key,value)=>{
    vault.put=put;
    started.resolve();
    await resume.promise;
    return put(key,value);
  };
  const slow=a("dailies",photo);
  await started.promise;
  const first=await a("dailies",photo,201);
  resume.resolve();
  assert.deepEqual((await slow).dailies,first.dailies);
  assert.equal(first.dailies.length,1);
  assert.equal(store.one("SELECT count(*) AS n FROM media_cleanup").n,1);
  store.run("UPDATE media_cleanup SET active_until=1,mirror_until=1");
  await cleanMedia(store);
  assert.equal(media.size,1);
  assert.equal(vault.size,1);
});

test("仅站长可按需统计两个 R2 桶，合并并发查询、跟随游标、隐藏键名，并标注不完整的结果",async t=>{
  const {a,store,media,vault,admin,alice}=await platform(t);
  const path="admin/r2-usage";
  await admin(path,null,409);
  store.storage.engine="Cloudflare";
  let calls=0;
  media.list=async({cursor})=>{
    calls++;
    return {truncated:!cursor,cursor:"next",objects:[{key:"private",size:cursor?17:23}]};
  };
  vault.list=async()=>{throw new Error("private");};
  await a(path,null,403);
  store.run("INSERT INTO staff(user_id,tier) VALUES(?,'manager')",alice);
  await a(path,null,403);
  assert.equal((await admin("state")).storage.r2,undefined);
  assert.equal(calls,0);
  const incomplete=await admin(path);
  assert.equal(incomplete.vault,null);
  assert.deepEqual(incomplete.media,{bytes:40,count:2,partial:false});
  assert.ok(!JSON.stringify(incomplete).includes("private"));
  let pages=0;
  vault.list=async()=>({objects:[{size:7}],truncated:true,cursor:String(++pages)});
  const [first,second]=await Promise.all([admin(path),admin(path)]);
  assert.deepEqual(first.vault,{bytes:35,count:5,partial:true});
  assert.deepEqual(first,second);
  assert.deepEqual(first,(await admin("state")).storage.r2);
  assert.deepEqual(first,await admin(path));
  assert.equal(pages,5);
  assert.equal(calls,4);
});

test("百件事保留编号，双方独立标记，自定义项目不改变原进度和奖励",async t=>{
  const {store,a,b,c,session,space}=await platform(t);
  const list=require("./catalog").togetherCatalog.hundredGroups.flatMap(([,items])=>items.split("|"));
  assert.equal(list.length,100);
  assert.equal(list[10],"去看日出");
  const rows=(data,kind)=>data.together.rows.filter(r=>r.kind===kind);
  const want="together/littlewant";
  const body={item:"10",wanted:true};
  await a(want,body);
  await a(want,body);
  assert.equal(rows(await b(want,body),"littlewant").length,2);
  assert.equal(rows(await a(want,{...body,wanted:false}),"littlewant").length,1);
  await a(want,{item:"010",wanted:true},404);
  const ordinary={index:10,checked:true};
  const first=await a("together/hundred",ordinary);
  const duplicate=await b("together/hundred",ordinary);
  assert.deepEqual(rows(duplicate,"hundred"),rows(first,"hundred"));
  assert.equal(duplicate.together.balance,first.together.balance);
  const custom=rows(await b("together/littleidea",{title:"放一只纸船"}),"littleidea")[0];
  await a("together/littleidea",{title:custom.title},409);
  const item=custom.id;
  await a(want,{item,wanted:true});
  const own=await a("together/littledone",{item,checked:true});
  assert.equal(rows(own,"littledone").length,1);
  assert.deepEqual(rows(own,"hundred"),rows(first,"hundred"));
  assert.equal(own.together.balance,first.together.balance);
  assert.equal(store.one("SELECT count(*) AS n FROM heart_log WHERE task='hundred' AND space_id=?",space).n,1);
  await a("together/littledone",{item:"10",checked:false},400);
  const d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  await c(want,{item,wanted:true},404);
  await d("together/littledone",{item,checked:false},404);
  assert.ok(!JSON.stringify(await c("state")).includes(custom.title));
});

test("百件事关联约会改期、留念和撤销。相册、对方的感想与已完成票根独立保留",async t=>{
  const {store,a,b,c,session,alice}=await platform(t);
  const data=(state,kind)=>state.together.rows.filter(r=>r.kind===kind);
  const route="together/meet",notes="together/littlenote";
  const invite={action:"invite",item:"10",title:"去看日出",time:"05:50",day:"2099-10-03",place:"海边"};
  await a(route,{...invite,title:"换一件事"},409);
  const {id}=data(await a(route,invite),"meet")[0];
  await b(route,invite,409);
  await b(route,{action:"propose",day:invite.day,time:"05:30",place:invite.place,id,rev:1});
  const accepted=data(await a(route,{action:"accept",id,rev:2}),"meet")[0];
  assert.equal(accepted.slot.time,"05:30");
  assert.equal(accepted.item,"10");
  const finish={action:"finish",id,rev:3,completeLittle:true};
  await b(route,finish,409);
  store.run("UPDATE together_log SET body=json_set(body,'$.slot.start',1) WHERE id=?",id);
  const done=data(await b(route,finish),"hundred")[0];
  assert.equal(done.index,10);
  await b(route,finish,409);
  const d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const photo=(await b("dailies",{image:picture},201)).dailies[0].id;
  const other=(await c("dailies",{image:picture},201)).dailies[0].id;
  const note={item:"10",completion:done.id,content:"风有点凉",photo,rev:0};
  await a(notes,{...note,photo:other},404);
  await c(notes,note,409);
  await a(notes,note);
  await a(notes,note,409);
  await b(notes,{...note,content:"下次去看星星"});
  const pack=JSON.stringify(await a("privacy/export",{password}));
  assert.ok(pack.includes(note.content)&&!pack.includes("下次去看星星")&&!pack.includes(photo));
  const undo={index:10,checked:false,completion:done.id};
  const after=await b("together/hundred",undo);
  assert.equal(data(after,"hundred").length,0);
  assert.equal(data(after,"littlenote").length,2);
  assert.equal(after.dailies[0].id,photo);
  assert.equal(data(after,"meet")[0].status,"done");
  await a("together/hundred",{index:10,checked:true});
  await b("together/hundred",undo,409);
  await a(notes,{...note,rev:1},409);
  await a("privacy/clear",{password,confirm:"清理资料"});
  const left=data(await b("state"),"littlenote");
  assert.equal(left.length,1);
  assert.notEqual(left[0].author,alice);
  store.run("DELETE FROM entries WHERE id=?",photo);
  assert.equal(data(await b("state"),"littlenote")[0].photo,"");
});

test("约会确认与改期须由另一人答复，过期或过时的操作不覆盖双方已确认的时间",async t=>{
  const {a,b,c,store}=await platform(t);
  const ticket=data=>data.together.rows.find(r=>r.kind==="meet");
  const invite={action:"invite",title:"看日落",place:"海边",day:"2099-01-02",time:"18:00"};
  const route="together/meet";
  await a(route,{...invite,time:"24:01"},400);
  await a(route,{...invite,day:"2001-06-01"},400);
  const {id,rev}=ticket(await a(route,invite));
  const accept={action:"accept",id,rev};
  await a(route,accept,403);
  await c(route,accept,403);
  const later={action:"propose",id,rev,time:"19:00",place:"海边",day:invite.day};
  assert.equal(ticket(await b(route,later)).slot,null);
  await b(route,accept,409);
  await b(route,{...accept,rev:2},403);
  const agreed=ticket(await a(route,{...accept,rev:2}));
  assert.equal(agreed.slot.time,"19:00");
  const request=ticket(await a(route,{...later,time:"20:00",rev:3}));
  assert.equal(request.slot.time,"19:00");
  assert.equal(request.offer.time,"20:00");
  const pass={action:"pass",id,rev:4};
  const declined=ticket(await b(route,pass));
  assert.equal(declined.slot.time,"19:00");
  assert.equal(declined.offer,null);
  await b(route,{...pass,action:"finish",rev:5},409);
  assert.equal(ticket(await b(route,{...pass,action:"cancel",rev:5})).status,"cancelled");
  await a(route,{...later,rev:6},409);
  const second=ticket(await a(route,invite));
  assert.equal(ticket(await b(route,{action:"pass",id:second.id,rev:1})).status,"declined");
  const third=ticket(await a(route,invite));
  store.run("UPDATE together_log SET body=json_set(body,'$.offer.start',1) WHERE id=?",third.id);
  await b(route,{...accept,id:third.id},409);
});

test("约会联动心愿、个人回忆与相册，独立空间不能操作票根，导出只带自己的内容",async t=>{
  const {a,b,c,session,store}=await platform(t);
  const key="together/meet";
  const name="看一次流星";
  const wish=(await a("wishes",{content:name},201)).wishes[0];
  const draft={title:name,action:"invite",time:"19:00",day:"2099-03-20",place:"天台",wish:wish.id};
  await b(key,{...draft,title:"别的心愿"},409);
  const {id}=(await b(key,draft)).together.rows[0];
  const d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  await c(key,{action:"accept",id,rev:1},404);
  await a(key,{action:"accept",id,rev:1});
  const finish={action:"finish",id,rev:2,completeWish:true};
  await b("together/meetnote",{id,content:"太早了"},409);
  store.run("UPDATE together_log SET body=json_set(body,'$.slot.start',1) WHERE id=?",id);
  const data=await b(key,finish);
  assert.equal(data.wishes[0].completed,true);
  assert.equal(data.together.balance,3);
  await a(key,finish,409);
  const note={id,content:"对方的独立记录"};
  const outside=(await c("dailies",{image:picture},201)).dailies[0];
  await b("together/meetnote",{...note,photo:outside.id},400);
  const mine=(await b("dailies",{image:picture},201)).dailies[0];
  await a("together/meetnote",{...note,photo:mine.id});
  await b("together/meetnote",{id,content:"第一版"});
  const latest=await b("together/meetnote",{id,content:"星光很亮"});
  assert.equal(latest.together.rows.filter(r=>r.kind==="meetnote").length,2);
  const pack=JSON.stringify(await b("privacy/export",{password}));
  assert.ok(pack.includes("星光很亮")&&!pack.includes(note.content));
  assert.ok(!JSON.stringify(await a("privacy/export",{password})).includes(mine.id));
});

test("位置需要双方确认，普通状态、个人导出和云快照不含坐标，停止或到期即失效",async t=>{
  const {store,a,b,c,vault}=await platform(t);
  const left={action:"share",consent:true,lat:312,lon:1215};
  await c("distance",left,403);
  await a("distance",{...left,consent:false},400);
  await a("distance",{...left,lon:1881},400);
  await a("distance",{...left,lat:312.33},400);
  await a("distance",left);
  assert.equal((await b("distance")).points,undefined);
  await a("distance",left,409);
  const next=await b("distance",{...left,lat:399,lon:1164});
  assert.equal(next.distance.points,undefined);
  assert.deepEqual((await a("distance")).points,[[121.5,31.2],[116.4,39.9]]);
  assert.equal((await a("privacy/export",{password})).distance,undefined);
  await store.maintenance();
  const file=store.one("SELECT id FROM snapshots").id;
  assert.equal((await (await vault.get(file)).arrayBuffer()).toString().includes("distance_shares"),false);
  await b("distance",{action:"stop"});
  assert.equal((await a("distance")).mine,false);
  await a("distance",left);
  await b("distance",left);
  store.run("UPDATE distance_shares SET expires=1");
  assert.equal((await a("distance")).points,undefined);
  await cleanMedia(store);
  assert.equal(store.one("SELECT count(*) AS n FROM distance_shares").n,0);
});

test("只有收礼人可以拆封并回信，同一份礼物并发操作只成功一次，导出分开",async t=>{
  const {a,b,c,session,bob}=await platform(t);
  const second=session();
  await second("login",{username:"bob",password});
  const d=session();
  await d("register",{username:"outside",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const day=(await a("state")).prompt.day;
  const payload={title:"送给周五的云",content:"今晚一起坐最后一班渡轮",wrap:"sun",day};
  const gift=(await a("together/gift",payload)).together.rows.find(r=>r.kind==="gift");
  const reply={id:gift.id,content:"记得带件外套"};
  const open="together/unwrap",answer="together/giftreply";
  for (const value of [await b("state"),await b("privacy/export",{password}),await c("state")]) {
    const json=JSON.stringify(value);
    assert.ok(!json.includes(payload.title)&&!json.includes(payload.content));
  }
  await c(open,reply,404);
  await b(answer,reply,409);
  await a(answer,reply,403);
  await c(answer,reply,404);
  for (const route of [open,answer]) {
    const results=await Promise.all([b(route,reply),second(route,reply,409)]);
    assert.ok(results[1].error);
  }
  const after=await a("state");
  const letters=after.together.rows.filter(r=>r.kind==="giftreply");
  assert.equal(letters.length,1);
  assert.equal(letters[0].author,bob);
  assert.equal(letters[0].content,reply.content);
  assert.ok(!JSON.stringify(await a("privacy/export",{password})).includes(reply.content));
  const pack=JSON.stringify(await b("privacy/export",{password}));
  assert.ok(pack.includes(reply.content)&&!pack.includes(payload.title)&&!pack.includes(gift.id));
  await a("together/withdraw",reply,409);
  const next=(await a("together/gift",payload)).together.rows.find(r=>r.kind==="gift"&&!r.opened);
  await a("together/withdraw",{id:next.id});
  await b(open,{id:next.id},404);
  await b(answer,{...reply,id:next.id},404);
});

test("个人静音按账号过滤，只允许可选互动，防止旧标签覆盖并可清理",async t=>{
  const {a,b}=await platform(t);
  const route="together/quietprefs";
  const prefs=data=>data.together.rows.filter(r=>r.kind==="quietprefs");
  const first={rev:0,muted:["gifts","kiss","kiss"]};
  for (const muted of [true,["messages"],["dates"],["__proto__"],["admin"]])
    await a(route,{rev:0,muted},400);
  const mine=prefs(await a(route,first));
  assert.deepEqual(mine[0].muted,["gifts","kiss"]);
  assert.equal(prefs(await b("state")).length,0);
  await a(route,first,409);
  const other=prefs(await b(route,{rev:0,muted:["quiz"]}));
  assert.equal(other.length,1);
  assert.deepEqual(prefs(await a("state")),mine);
  assert.ok(!JSON.stringify(await b("privacy/export",{password})).includes(mine[0].id));
  await a("privacy/clear",{password,confirm:"清理资料"});
  assert.deepEqual(prefs(await a("state")),[]);
  assert.deepEqual(prefs(await b("state")),other);
});

test("礼盒按约定日期由收礼人拆封，双方照料宠物及一起浇水点亮星章",async t=>{
  const {store,a,b,c,space,alice}=await platform(t);
  const day=(await a("state")).prompt.day;
  const send={title:"日出",content:"周六接你去看海",wrap:"sea",day:"2099-01-01"};
  const future=(await a("together/gift",send)).together.rows[0];
  assert.ok(!JSON.stringify(await b("state")).includes(send.content));
  assert.equal((await b("state")).together.rows[0].title,undefined);
  await b("together/unwrap",{id:future.id},409);
  await b("together/withdraw",{id:future.id},403);
  await a("together/withdraw",{id:future.id});
  const {id}=(await a("together/gift",{...send,day})).together.rows[0];
  await a("together/unwrap",{id},403);
  await c("together/unwrap",{id},403);
  assert.equal((await b("together/unwrap",{id})).together.rows[0].content,send.content);
  await a("together/withdraw",{id},409);
  await b("together/unwrap",{id},409);
  await a("together/brush",{},400);
  await a("together/water",{});
  await a("together/starlight",{},409);
  await b("together/water",{});
  await b("together/starlight",{});
  await a("together/starlight",{},409);
  store.run("INSERT INTO heart_log VALUES(?,?,?,?,?)",space,alice,day,"quiz",5);
  await a("together/buy",{item:"cat"});
  await a("together/petname",{name:"橘宝"});
  await a("together/brush",{});
  await a("together/brush",{},409);
  assert.equal((await b("together/brush",{})).together.growth.brush,2);
  assert.equal((await b("state")).together.rows.find(r=>r.kind==="petname").name,"橘宝");
});

test("信箱图片单独收发、引用和表情严格按空间隔离，只有原图被举报才允许审核",async t=>{
  const {a,b,c,session,admin,space,store,media,alice}=await platform(t);
  const d=session();
  await d("register",{username:"dora",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const send="messages",react=send+"/react";
  await a(send,{image:picture,answerDay:"2001-01-01"},400);
  await a(send,{image:picture,voice:"invalid"},400);
  const post=(await a("dailies",{content:"普通日常"},201)).dailies[0];
  await a(send,{replyTo:post.id,content:"错误引用"},404);
  const photo=(await a(send,{image:picture},201)).messages[0];
  const {id}=photo,src=photo.image.slice(5);
  assert.equal(src,"photos/"+id);
  assert.equal(photo.voice,"");
  assert.equal(usage(store,space).voices,0);
  assert.equal(usage(store,space).count,1);
  assert.equal(usage(store,space).used,png.length);
  assert.equal(media.size,1);
  assert.deepEqual(await b(src),png);
  await b("voices/"+id,null,404);
  await admin(src,null,404);
  await c(src,null,404);
  await c(send,{replyTo:id,content:"越界"},404);
  await c(send,{replyTo:id,image:picture},404);
  assert.equal(media.size,1);
  await c(react,{id,emoji:"❤️"},404);
  await a(react,{id:post.id,emoji:"❤️"},404);
  await a(react,{id,emoji:"其他字符"},400);
  await a(react,{id,emoji:"❤️"});
  await b(react,{id,emoji:"🌷"});
  const reactions=(await a(react,{id,emoji:"🥰"})).messages[0].reactions;
  assert.equal(reactions.length,2);
  assert.equal(reactions.find(r=>r.author===alice).emoji,"🥰");
  assert.equal((await a(react,{id,emoji:""})).messages[0].reactions.length,1);
  const reply=(await b(send,{content:"看到了",replyTo:id,image:picture},201)).messages[0];
  assert.equal(reply.replyTo,id);
  assert.equal((await b("state")).dailies.length,1);
  const pack=await b("privacy/export",{password});
  assert.equal(pack.messages[0].replyTo,null);
  assert.equal(pack.messages[0].image,reply.image);
  assert.equal(pack.reactions[0].emoji,"🌷");
  assert.ok(!JSON.stringify((await a("privacy/export",{password})).messages).includes("🌷"));
  await a("reports",{id:reply.id});
  const report=(await admin("state")).reports[0];
  assert.equal(report.replyTo,undefined);
  assert.deepEqual(await admin(report.image.slice(5)),png);
  await admin(src,null,404);
  await b("reports",{id});
  await admin("admin/reports/"+id,{decision:"remove"},200,"PATCH");
  await b(src,null,404);
  await b(react,{id,emoji:"❤️"},404);
  assert.equal((await b("state")).messages.length,1);
  await admin("admin/restore/"+id,{});
  const restored=await a("state");
  assert.equal(restored.messages.find(m=>m.id===id).reactions[0].emoji,"🌷");
  assert.equal(restored.messages.find(m=>m.id===reply.id).replyTo,id);
  assert.deepEqual(await b(src),png);
});

test("新版快照恢复后仍可独立读取图片、引用和表情回应",async t=>{
  const {a,b,vault,store,alice}=await platform(t);
  const src=(await a("messages",{content:"周末"},201)).messages[0];
  const {id}=(await b("messages",{replyTo:src.id,image:picture},201)).messages[0];
  await a("messages/react",{id,emoji:"👍"});
  await store.maintenance();
  const dir=fs.mkdtempSync(path.join(tmpdir(),"xiangyu-chat-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  for (const [name,bytes] of vault) {
    const dest=path.join(dir,name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,bytes);
  }
  const target=path.join(dir,"restored.sqlite");
  const file=path.join(dir,store.one("SELECT id FROM snapshots").id);
  assert.equal(restoreArchive(file,dir,target).files,1);
  const restored=openStore(target);
  try {
    const reply=restored.state(alice).messages.find(m=>m.id===id);
    assert.equal(reply.replyTo,src.id);
    assert.equal(reply.reactions[0].emoji,"👍");
    assert.equal(restored.picture(restored.member(alice),"photos",id),picture);
  } finally {restored.close();}
});

test("语音支持分段读取，拒绝无效的播放区间",async()=>{
  const {serveVoice}=require("./sharing");
  const bytes=Buffer.from([1,2,3,4,5]);
  for (const [range,expected] of [["bytes=0-1",[1,2]],["bytes=3-",[4,5]],["bytes=-3",[3,4,5]],["bytes=4-7",[5]]]) {
    const res=serveVoice(bytes,new Headers(),range);
    assert.equal(res.status,206);
    assert.equal(res.headers.get("content-length"),String(expected.length));
    assert.deepEqual([...new Uint8Array(await res.arrayBuffer())],expected);
  }
  for (const range of ["bytes=5-","bytes=2-0","bytes=-","bytes=3-4,6-7"]) {
    const res=serveVoice(bytes,new Headers(),range);
    assert.equal(res.status,416);
    assert.equal(res.headers.get("content-range"),"bytes *"+"/5");
  }
});

test("语音附件仅对本空间和被举报条目的审核者可读，校验格式、额度、导出和回收",async t=>{
  const {store,a,b,c,admin,space,media,vault,alice}=await platform(t);
  // Container signature fixture only. No recorded sound is stored in the test suite.
  const head=Buffer.concat([Buffer.from("1a45dfa3","hex"),Buffer.from("webm----A_OPUS"),Buffer.alloc(116)]);
  const clip=Buffer.concat([head,Buffer.from("1f43b675","hex"),Buffer.alloc(200)]);
  const payload={voice:"data:audio/webm;base64,"+clip.toString("base64"),seconds:3};
  await a("messages",{...payload,seconds:61},400);
  await a("messages",{...payload,voice:picture},400);
  await a("messages",{...payload,voice:"data:audio/webm;base64,"+head.toString("base64")},400);
  await a("messages",{...payload,voice:"data:audio/webm;base64,"+png.toString("base64")},400);
  await a("messages",{...payload,answerDay:"1999-11-01"},400);
  const note=(await a("messages",payload,201)).messages[0];
  assert.equal(note.image,"");
  assert.equal(note.voice,"/api/voices/"+note.id);
  const link=note.voice.slice(5);
  assert.equal(usage(store,space).voices,1);
  assert.equal(usage(store,space).count,0);
  assert.equal(usage(store,space).used,clip.length);
  assert.equal(media.size,1);
  assert.equal(vault.size,1);
  assert.deepEqual(await b(link),clip);
  await c(link,null,404);
  await a("photos/"+note.id,null,404);
  await admin(link,null,404);
  assert.equal((await a("privacy/export",{password})).messages[0].voice,note.voice);
  assert.equal((await b("privacy/export",{password})).messages.length,0);
  await b("reports",{id:note.id});
  assert.deepEqual(await admin(link),clip);
  await admin("admin/reports/"+note.id,{decision:"remove"},200,"PATCH");
  await a(link,null,404);
  await admin("admin/restore/"+note.id,{});
  assert.deepEqual(await a(link),clip);
  await admin(link,null,404);
  await store.maintenance();
  const dir=fs.mkdtempSync(path.join(tmpdir(),"xiangyu-voice-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  for (const [key,bytes] of vault) {
    fs.mkdirSync(path.dirname(path.join(dir,key)),{recursive:true});
    fs.writeFileSync(path.join(dir,key),bytes);
  }
  const file=path.join(dir,store.one("SELECT id FROM snapshots").id);
  const target=path.join(dir,"restored.sqlite");
  assert.equal(restoreArchive(file,dir,target).files,1);
  const restored=openStore(target);
  try {assert.equal(restored.picture(restored.member(alice),"voices",note.id),payload.voice);}
  finally {restored.close();}
});

test("双人通知即时唤醒，不携带正文，隐藏在线状态仍可收信，退出后旧连接失效",async t=>{
  const {a,b,c,admin}=await platform(t);
  const left={tab:randomUUID()},right={tab:randomUUID()};
  await c("live",left,403);
  await a("live",{tab:"bad"},400);
  assert.equal((await a("live",left)).online,false);
  assert.equal((await b("live",right)).online,true);
  const current=await a("live",left);
  assert.equal(current.online,true);
  const waiting=a("live",{...left,...current});
  await b("messages",{content:"等到花开"},201);
  const event=await waiting;
  assert.notEqual(event.cursor,current.cursor);
  assert.deepEqual(Object.keys(event).sort(),["cursor","online"]);
  await b("appearance",{visible:false},200,"PATCH");
  assert.equal((await a("live",left)).online,false);
  assert.equal((await b("live",right)).online,true);
  assert.equal((await a("live",left)).online,false);
  const session=await a("live",left);
  const old=a("live",{...left,...session},412);
  await a("logout",{});
  await old;
  assert.equal((await b("live",right)).online,false);
  assert.equal((await admin("state")).storage.images.amount,0);
});

test("只有收件人能标记已读，重复回执不改时间，回收后可还原",async t=>{
  const {a,b,c,admin,store,space,alice}=await platform(t);
  const {id}= (await a("messages",{content:"回执"},201)).messages[0];
  const request={ids:[id]};
  await c("messages/read",request,403);
  await b("messages/read",{ids:[id,"bad"]},400);
  assert.deepEqual((await a("messages/read",request)).ids,[]);
  assert.equal((await a("state")).messages[0].seen,0);
  const receipt=await b("messages/read",request);
  assert.deepEqual(receipt.ids,[id]);
  assert.deepEqual((await b("messages/read",request)).ids,[]);
  await b("reports",{id});
  await admin("admin/reports/"+id,{decision:"remove"},200,"PATCH");
  assert.equal(store.one("SELECT count(*) AS n FROM message_status").n,0);
  await admin("admin/restore/"+id,{});
  assert.equal((await a("state")).messages[0].seen,receipt.seen);
  store.run("INSERT INTO entries VALUES(?,?,?,?,?,?,?,?)",randomUUID(),space,alice,"messages","旧留言","",0,Date.now()+1);
  assert.equal((await b("state")).messages[0].seen,null);
});

test("首页只保存自己的四个不同子页，拒绝非法入口，改装扮和重新登录都保留顺序",async t=>{
  const {a,b,session,alice}=await platform(t);
  const defaults=["photo","quiz","calendar","room"];
  const custom=["hundred","moods","album","dates"];
  const save=(shortcuts,status=200)=>a("appearance",{shortcuts},status,"PATCH");
  assert.deepEqual((await a("state")).user.appearance.shortcuts,defaults);
  assert.deepEqual((await save(custom)).user.appearance.shortcuts,custom);
  for (const invalid of [null,"photo",[],custom.slice(1),[...custom,"goals"],
    ...["album","home","play","__proto__","constructor","admin",["room"],"/api/state"].map(k=>[k,...custom.slice(1)])]) {
    await save(invalid,400);
  }
  assert.deepEqual((await a("appearance",{decor:"harbor"},200,"PATCH")).user.appearance.shortcuts,custom);
  const other=await b("state");
  assert.deepEqual(other.user.appearance.shortcuts,defaults);
  assert.equal(other.profiles[alice].appearance,undefined);
  assert.deepEqual((await session()("login",{username:"alice",password})).user.appearance.shortcuts,custom);
  assert.deepEqual((await a("privacy/export",{password})).profile.appearance.shortcuts,custom);
  await a("privacy/clear",{password,confirm:"清理资料"});
  assert.deepEqual((await a("state")).user.appearance.shortcuts,defaults);
});

test("旧版装扮表升级后保留原设置并自动提供首页入口",t=>{
  const dir=fs.mkdtempSync(path.join(tmpdir(),"xiangyu-home-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const file=path.join(dir,"look.sqlite");
  const db=openStore(file);
  try {
    db.run("INSERT INTO users(id,username,password_hash,name,gender,avatar,theme,created_at) VALUES(?,?,?,?,?,?,?,?)","old","old","test","旧账号","女","旧","rose",0);
    db.run("INSERT INTO appearance(id,font,decor,visible) VALUES('old','kai','bloom',0)");
    db.run("ALTER TABLE appearance DROP COLUMN shortcuts");
  } finally {db.close();}
  const upgraded=openStore(file);
  try {
    assert.deepEqual(upgraded.state("old").user.appearance,{
      font:"kai",decor:"bloom",visible:false,image:"",shortcuts:["photo","quiz","calendar","room"]
    });
  } finally {upgraded.close();}
});

test("装扮独立同步，背景照片仅本人可读，导出、清理和备份还原保留权限",async t=>{
  const {a,b,c,admin,store,alice,vault}=await platform(t);
  await a("appearance",{decor:"javascript:abc"},400,"PATCH");
  for (const decor of ["spring","summer"]) {
    assert.equal((await a("appearance",{decor},200,"PATCH")).user.appearance.decor,decor);
    assert.equal((await b("state")).user.appearance.decor,"auto");
  }
  await a("appearance",{font:"xxx"},400,"PATCH");
  const choices={theme:"ocean",background:"dots",font:"kai",decor:"bloom",image:picture,shortcuts:["wishes","companion","trips","album"]};
  const result=await a("appearance",choices,200,"PATCH");
  const wall="backgrounds/"+alice;
  assert.equal(result.user.appearance.font,"kai");
  assert.equal(result.user.appearance.decor,"bloom");
  assert.deepEqual(await a(wall),png);
  for (const visitor of [b,c,admin]) await visitor(wall,null,404);
  assert.equal((await b("state")).profiles[alice].appearance,undefined);
  assert.equal((await b("state")).user.appearance.image,"");
  const pack=await a("privacy/export",{password});
  assert.equal(pack.profile.appearance.image,result.user.appearance.image);
  const {id}=(await a("messages",{content:"照片"},201)).messages[0];
  await b("messages/read",{ids:[id]});
  await store.maintenance();
  const dir=fs.mkdtempSync(path.join(tmpdir(),"xiangyu-look-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  for (const [key,bytes] of vault) {
    const file=path.join(dir,key);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,bytes);
  }
  const target=path.join(dir,"restored.sqlite");
  const snapshot=path.join(dir,store.one("SELECT id FROM snapshots").id);
  assert.equal(restoreArchive(snapshot,dir,target).files,1);
  // v2 contains appearance and receipts. v1 predates both.
  const [header,...rows]=fs.readFileSync(snapshot,"utf8").trimEnd().split("\n").map(line=>JSON.parse(line));
  assert.equal(header.format,"xiangyu-v7");
  const previous=header.tables.slice(0,header.tables.indexOf("message_links"));
  for (const version of ["v2","v3","v4","v5","v6"]) {
    const schema=version==="v6"?header.tables.slice(0,header.tables.indexOf("reveal_files")):
      version==="v5"?header.tables.slice(0,header.tables.indexOf("wish_details")):
      version==="v4"?header.tables.slice(0,header.tables.indexOf("track_files")):previous;
    const text=[{...header,tables:schema,format:"xiangyu-"+version},...rows.filter(([t])=>schema.includes(t))]
      .map(row=>JSON.stringify(row)+"\n").join("");
    const file=path.join(dir,version+"-"+require("./database").hash(text)+".jsonl");
    fs.writeFileSync(file,text);
    assert.equal(restoreArchive(file,dir,path.join(dir,version+".sqlite")).files,1);
  }
  const tables=previous.slice(0,previous.indexOf("appearance"));
  const v1=[{...header,tables,format:"xiangyu-v1"},...rows.filter(([table])=>tables.includes(table))]
    .map(row=>JSON.stringify(row)+"\n").join("");
  const v1file=path.join(dir,"old-"+require("./database").hash(v1)+".jsonl");
  fs.writeFileSync(v1file,v1);
  const legacy=path.join(dir,"old.sqlite");
  assert.equal(restoreArchive(v1file,dir,legacy).files,0);
  const oldDb=openStore(legacy);
  try {
    assert.equal(oldDb.state(alice).messages[0].seen,null);
    assert.equal(oldDb.state(alice).user.appearance.image,"");
  } finally {oldDb.close();}
  const db=openStore(target);
  try {
    assert.equal(db.picture(db.member(alice),"backgrounds",alice),picture);
    assert.deepEqual(db.state(alice).user.appearance.shortcuts,choices.shortcuts);
    assert.ok(db.state(alice).messages[0].seen>0);
  } finally {db.close();}
  await a("privacy/clear",{password,confirm:"清理资料"});
  await a(wall,null,404);
  assert.equal((await a("state")).user.appearance.image,"");
});

test("私有照片双写、额度并发校验、独立权限、校验失败与残留清除",async t=>{
  const {store,a,b,c,admin,space,vault,media}=await platform(t);
  await a("admin/quota/"+space,{miB:1},403,"PATCH");
  await admin("admin/quota/"+space,{miB:1},200,"PATCH");
  const big="data:image/png;base64,"+Buffer.concat([png,Buffer.alloc(600000)]).toString("base64");
  const result=await Promise.allSettled([a("dailies",{image:big},201),b("dailies",{image:big},413)]);
  assert.equal(result.filter(r=>r.status==="rejected").length,0);
  assert.equal(usage(store,space).used,png.length+600000);
  const image=store.one("SELECT id,image FROM entries").image;
  assert.match(image,/^r2:/);
  const key=unpack(image).key;
  const photo=result[0].value.dailies[0].id;
  await c("photos/"+photo,null,404);
  await admin("photos/"+photo,null,404);
  media.set(key,Buffer.from("bad"));
  assert.equal((await b("photos/"+photo)).length,600000+png.length);
  vault.fault=true;
  await a("profile",{image:picture},503,"PATCH");
  assert.equal((await a("state")).user.image,"");
  store.run("UPDATE media_cleanup SET active_until=1,mirror_until=1");
  await cleanMedia(store);
  assert.equal(media.size,1);
  assert.equal(vault.size,1);
  vault.set(key,Buffer.from("corrupt"));
  await b("photos/"+photo,null,503);
});

test("校验并迁移旧图，定时备份、清理、离线恢复和拒绝损坏的快照",async t=>{
  const {store,a,b,admin,space,vault,media,alice}=await platform(t);
  const dir=fs.mkdtempSync(path.join(tmpdir(),"xiangyu-vault-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const id=randomUUID();
  store.run("INSERT INTO entries VALUES(?,?,?,?,?,?,?,?)",id,space,alice,"dailies","一起看海",picture,0,Date.now());
  assert.equal(usage(store,space).used,png.length);
  media.fault=true;
  await assert.rejects(migrateImages(store));
  assert.equal(store.one("SELECT image FROM entries").image,picture);
  assert.deepEqual(await b("photos/"+id),png);
  media.fault=false;
  await admin("admin/migrate",{});
  assert.deepEqual(await b("photos/"+id),png);
  assert.equal(usage(store,space).used,png.length);
  await a("profile",{image:picture},200,"PATCH");
  await a("together/expense",{amount:"1.90",category:"旅行",day:"2026-12-20",title:"地铁"});
  await a("wishes",{content:"看日出",steps:["选海滩"],year:"2030"},201);
  await store.maintenance();
  await store.maintenance();
  assert.equal(store.one("SELECT count(*) AS n FROM snapshots").n,1);
  const key=store.one("SELECT id FROM snapshots").id;
  const file=path.join(dir,key);
  for (const [name,bytes] of vault) {
    fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true});
    fs.writeFileSync(path.join(dir,name),bytes);
  }
  const dbfile=path.join(dir,"restore.sqlite");
  assert.equal(restoreArchive(file,dir,dbfile).files,2);
  const db=openStore(dbfile);
  try {
    assert.equal(db.state(alice).dailies[0].content,"一起看海");
    assert.equal(db.state(alice).wishes[0].plan.steps[0].title,"选海滩");
    assert.equal(db.picture(db.member(alice),"photos",id),picture);
    assert.equal(db.one("SELECT count(*) AS n FROM sessions").n,0);
    assert.equal(db.one("SELECT count(*) AS n FROM together_log").n,1);
  } finally {db.close();}
  assert.throws(()=>restoreArchive(file,dir,dbfile),/拒绝覆盖/);
  fs.appendFileSync(file,"bad");
  assert.throws(()=>restoreArchive(file,dir,path.join(dir,"bad.sqlite")),/摘要/);
  store.run("UPDATE snapshots SET at=1");
  await store.maintenance();
  assert.equal(vault.has(key),false);
});

test("每日合拍只存两张原图，可同时关联百件事、自定义小事和赴约票，区分双方的导出和清理范围",async t=>{
  const {store,a,b,c,session,space,alice}=await platform(t);
  const d=session();
  await d("register",{username:"elsewhere",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const day=(await a("state")).prompt.day;
  const photo={challenge:day,image:picture},route="together/pairlink";
  const links=data=>data.together.rows.filter(r=>r.kind==="pairlink");
  const first=(await a("dailies",photo,201)).dailies[0].id;
  const outside=(await c("dailies",photo,201)).dailies[0].id;
  const done=(await a("together/hundred",{index:10,checked:true})).together.rows.find(r=>r.kind==="hundred");
  const add={action:"add",id:done.id,day,photos:[first,outside]};
  await a(route,add,409);
  const both=await b("dailies",photo,201);
  const second=both.dailies.find(p=>p.id!==first).id;
  await a(route,add,409);
  add.photos=[first,second];
  await c(route,add,404);
  await a(route,{...add,photos:[first,first]},409);
  await a(route,{...add,day:"2000-01-01"},409);
  const before=usage(store,space);
  const linked=links(await a(route,add))[0];
  assert.equal(linked.target,"little:10");
  assert.equal(linked.author,alice);
  assert.equal(links(await b(route,add)).length,1);
  const remove={action:"remove",id:linked.id};
  await b(route,remove,403);
  await c(route,remove,404);
  const ticket=(await a("together/meet",{action:"invite",day:"2099-02-01",time:"05:15",title:"日出",place:"灯塔"}))
    .together.rows.find(r=>r.kind==="meet");
  const toDate={...add,id:ticket.id};
  await a(route,toDate,409);
  await b("together/meet",{id:ticket.id,action:"accept",rev:1});
  await a(route,toDate,409);
  store.run("UPDATE together_log SET body=json_set(body,'$.slot.start',1) WHERE id=?",ticket.id);
  await a("together/meet",{id:ticket.id,action:"finish",rev:2});
  const dateLink=links(await b(route,toDate)).find(r=>r.target==="meet:"+ticket.id);
  assert.ok(dateLink);
  const custom=(await b("together/littleidea",{title:"海边看云"})).together.rows.find(r=>r.kind==="littleidea");
  await b(route,{...add,id:custom.id},409);
  const customDone=(await b("together/littledone",{item:custom.id,checked:true})).together.rows.find(r=>r.kind==="littledone");
  const data=await a(route,{...add,id:customDone.id});
  assert.equal(links(data).length,3);
  assert.equal(data.dailies.length,2);
  assert.equal(data.together.photos.length,2);
  assert.deepEqual(usage(store,space),before);
  const pack=await a("privacy/export",{password});
  assert.equal(pack.activities.filter(r=>r.kind==="pairlink").length,2);
  assert.ok(!JSON.stringify(pack).includes(second));
  assert.ok(!JSON.stringify(pack).includes(custom.id));
  const undone=await a("together/hundred",{index:10,checked:false,completion:done.id});
  assert.equal(links(undone).length,2);
  assert.equal(links(await b("together/hundred",{index:10,checked:true})).length,3);
  assert.equal(links(await a(route,remove)).length,2);
  await a("privacy/clear",{password,confirm:"清理资料"});
  assert.deepEqual(links(await b("state")),[dateLink]);
  assert.deepEqual(usage(store,space),before);
});

test("合拍跨日拒收旧题，原图下架隐藏关联，恢复重现，替换或到期不串用",async t=>{
  const {a,b,store,admin}=await platform(t);
  const route="together/pairlink",day=(await a("state")).prompt.day;
  const photo={challenge:day,image:picture};
  const first=(await a("dailies",photo,201)).dailies[0].id;
  const pair=await b("dailies",photo,201);
  const photos=pair.together.photos.map(r=>r.id);
  const target=(await b("together/hundred",{index:0,checked:true})).together.rows.find(r=>r.kind==="hundred");
  const link={action:"add",day,photos,id:target.id};
  const links=data=>data.together.rows.filter(r=>r.kind==="pairlink");
  await a(route,link);
  const remove=async()=>{
    await b("reports",{id:first});
    await admin("admin/reports/"+first,{decision:"remove"},200,"PATCH");
    const data=await b("state");
    assert.equal(data.together.photos.length,1);
    assert.deepEqual(links(data),[]);
    await b(route,link,409);
  };
  await remove();
  await admin("admin/restore/"+first,{});
  assert.equal(links(await a("state")).length,1);
  await remove();
  const replaced=await a("dailies",photo,201);
  assert.equal(replaced.together.photos.length,2);
  assert.equal(links(replaced).length,0);
  await a(route,link,409);
  await admin("admin/restore/"+first,{},409);
  store.run("UPDATE recycle SET expires=1");
  await cleanMedia(store);
  assert.equal(store.one("SELECT count(*) AS n FROM together_log WHERE kind='pairlink'").n,0);
  const tomorrow=Date.now()+DAY;
  t.mock.method(Date,"now",()=>tomorrow);
  await b("dailies",photo,409);
  const next=(await b("state")).prompt.day;
  const nextState=await b("dailies",{...photo,challenge:next},201);
  assert.equal(nextState.dailies.length,3);
  assert.equal(nextState.together.photos.filter(p=>p.day===next).length,1);
});

test("七天回收站，举报照片和心愿、账单、合拍仅按原权限恢复",async t=>{
  const {a,b,c,store,admin,media,vault}=await platform(t);
  const day=(await a("state")).prompt.day;
  const log=await a("dailies",{image:picture,challenge:day},201);
  const id=log.dailies[0].id;
  await b("reports",{id});
  await admin("admin/reports/"+id,{decision:"remove"},200,"PATCH");
  await b("photos/"+id,null,404);
  await a("privacy/restore",{id},403);
  await admin("admin/restore/"+id,{});
  assert.deepEqual(await b("photos/"+id),png);
  assert.equal((await b("state")).together.photos.length,1);
  const wish=(await a("wishes",{content:"周末",category:"约会"},201)).wishes[0].id;
  await b("wishes/"+wish,null,200,"DELETE");
  await b("privacy/restore",{id:wish},403);
  await c("privacy/restore",{id:wish},403);
  const restored=await a("privacy/restore",{id:wish});
  assert.equal(restored.wishes[0].category,"约会");
  const expense=(await a("together/expense",{day,category:"旅行",amount:"5",title:"车票"})).together.rows[0];
  await a("together/remove",{id:expense.id});
  const rows=(await a("privacy/restore",{id:expense.id})).together.rows;
  assert.equal(rows[0].amount,500);
  await a("reports",{id});
  await admin("admin/reports/"+id,{decision:"remove"},200,"PATCH");
  store.run("UPDATE recycle SET expires=1");
  await admin("admin/restore/"+id,{},404);
  // Cross a millisecond boundary on every clock read during a single sweep.
  let tick=Date.now();
  t.mock.method(Date,"now",()=>++tick);
  await cleanMedia(store);
  assert.equal(media.size,0);
  assert.equal(vault.size,1);
});

test("自动备份读取校验失败后能重试，未验证的副本不会显示为成功",async t=>{
  const store=openStore(":memory:");
  t.after(store.close);
  const vault=store.vault=new Bucket();
  store.media=new Bucket();
  const jobs=maintenance(store);
  vault.get=async()=>null;
  await assert.rejects(jobs(),/任务失败/);
  const daily=()=>store.one("SELECT * FROM storage_jobs WHERE name='daily'");
  assert.ok(daily().error);
  assert.equal(daily().succeeded,null);
  assert.equal(vault.size,0);
  assert.equal(store.one("SELECT count(*) AS n FROM snapshots").n,0);
  delete vault.get;
  await jobs();
  assert.ok(daily().succeeded);
  assert.equal(daily().error,"");
  assert.equal(vault.size,1);
});

test("本地自动备份可以重新打开，仅清除过期的自动副本",async t=>{
  const dir=fs.mkdtempSync(path.join(tmpdir(),"xiangyu-sql-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const store=openStore(path.join(dir,"test.sqlite"));
  try {
    const jobs=maintenance(store);
    await jobs();
    await jobs();
    const copies=store.all("SELECT id FROM snapshots WHERE kind='SQLite · 自动'");
    assert.equal(copies.length,1);
    const file=path.join(dir,"backups",copies[0].id);
    const restored=openStore(file);
    try {assert.equal(restored.one("PRAGMA integrity_check").integrity_check,"ok");}
    finally {restored.close();}
    const manual="encounter-2020-01-01T00-00-00-000Z.sqlite";
    fs.copyFileSync(file,path.join(dir,"backups",manual));
    store.run("UPDATE snapshots SET at=1");
    store.run("INSERT INTO snapshots VALUES(?,'SQLite',1)",manual);
    await jobs();
    assert.equal(fs.existsSync(file),false);
    assert.equal(fs.existsSync(path.join(dir,"backups",manual)),true);
  } finally {store.close();}
});

test("个人导出排除对方和待揭晓内容，清理需验密，解绑后注销并撤销会话",async t=>{
  const {a,b,alice,admin,store,space}=await platform(t);
  await a("profile",{image:picture,birthday:"2001-02-03"},200,"PATCH");
  await b("messages",{content:"只属于对方"},201);
  await a("messages",{content:"我的留言"},201);
  await a("together/letter",{title:"写给以后",content:"尚未揭晓",day:"2098-01-01"});
  await a("privacy/export",{password:"wrong"},403);
  const pack=JSON.stringify(await a("privacy/export",{password}));
  assert.ok(pack.includes("我的留言"));
  for (const token of ["只属于对方","尚未揭晓",password,"password_hash","r2:","digest"]) assert.ok(!pack.includes(token));
  await a("privacy/clear",{password,confirm:"清理资料"});
  assert.equal((await a("state")).user.image,"");
  assert.equal((await a("state")).messages.length,2);
  const close={password,confirm:"注销账号"};
  await a("privacy/close",close,409);
  await a("separation",{spaceId:space,action:"request"});
  await b("separation",{spaceId:space,action:"confirm"});
  store.run("UPDATE separations SET confirmed=?",Date.now()-2*DAY);
  await admin("admin/pairs/"+space,{decision:"approve"},200,"PATCH");
  await a("login",{username:"alice",password});
  await a("privacy/close",{password,confirm:"wrong"},400);
  await a("privacy/close",close);
  await a("state",null,401);
  await a("login",{username:"alice",password},401);
  assert.equal(store.member(alice),undefined);
  assert.equal(store.one("SELECT count(*) AS n FROM entries WHERE author=?",alice).n,0);
  assert.equal(store.one("SELECT count(*) AS n FROM entries").n,1);
  assert.equal((await admin("state")).users.some(r=>r.id===alice),false);
  assert.deepEqual(store.all("PRAGMA foreign_key_check"),[]);
});

function songUpload() {
  const bytes=fs.readFileSync(path.join(__dirname,"seaside-letter.mp3"));
  return {title:"两个人的歌",audio:"data:audio/mpeg;base64,"+bytes.toString("base64"),duration:36.5,permission:true};
}
test("同听仅限本空间的音频，校验进度、版本和权限，暂停与点歌不会互相覆盖",async t=>{
  const {a,b,c,session,admin,space,store}=await platform(t);
  const d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const route="together/listen";
  const play={song:"seaside",position:3.5,playing:true,rev:0};
  const link=(await a("together/song",{title:"外部分享",url:"https://example.org/"})).together.rows[0];
  await a(route,{...play,song:link.id},404);
  await a(route,{...play,position:-1},400);
  await a(route,{...play,position:36.5},400);
  await a(route,{...play,playing:1},400);
  const initial=(await a(route,play)).together.radio;
  assert.equal(initial.playing,1);
  assert.equal(initial.position,3.5);
  assert.deepEqual((await b("state")).together.radio,initial);
  await b(route,play,409);
  const paused=(await b(route,{...play,rev:initial.rev,position:15,playing:false})).together.radio;
  assert.equal(paused.playing,0);
  assert.equal(paused.position,15);
  assert.ok(paused.rev>initial.rev);
  const song=(await a("together/song",songUpload())).together.rows[0];
  await b(route,{...play,rev:paused.rev,song:song.id});
  assert.equal((await c("state")).together.radio.rev,0);
  await c(route,{...play,song:song.id},404);
  await c("together/songnote",{id:song.id,content:"拒绝跨空间留言"},404);
  await c("together/songlike",{id:song.id,liked:true},404);
  await c(song.track.slice(5),null,404);
  await admin(song.track.slice(5),null,404);
  store.run("UPDATE music_rooms SET changed=? WHERE space_id=?",Date.now()-DAY-1,space);
  assert.equal((await a("state")).together.radio.rev,0);
  await cleanMedia(store);
  assert.equal(store.one("SELECT count(*) AS n FROM music_rooms").n,0);
});

test("音乐上传检查文件和共享额度，个人导出只含自己的上传与留言，回收及还原保留权限",async t=>{
  const {a,b,c,media,vault,store,space}=await platform(t);
  const upload=songUpload(),route="together/song";
  await c(route,upload,403);
  await a(route,{...upload,permission:false},400);
  await a(route,{...upload,audio:picture},400);
  await a(route,{...upload,audio:"data:audio/mpeg;base64,"+png.toString("base64")},400);
  await a(route,{...upload,duration:3601},400);
  await a(route,{...upload,duration:30},400);
  await a(route,{...upload,url:"http://example.org"},400);
  await a(route,{...upload,audio:"data:audio/mpeg;base64,"+Buffer.alloc(4194305).toString("base64")},413);
  assert.equal(media.size,0);
  require("./media").setQuota(store,space,1);
  const song=(await a(route,upload)).together.rows[0];
  const id=song.id,link=song.track.slice(5);
  const bytes=unpack(upload.audio).bytes;
  assert.equal(usage(store,space).tracks,1);
  assert.equal(usage(store,space).used,bytes.length);
  await b(route,upload,413);
  assert.equal(media.size,1);
  assert.equal(vault.size,1);
  assert.deepEqual(await b(link),bytes);
  await a("together/songlike",{id,liked:true});
  await a("together/songlike",{id,liked:true});
  await b("together/songlike",{id,liked:true});
  await b("together/songnote",{id,content:"旧留言"});
  await b("together/songnote",{id,content:"新留言"});
  const pack=await a("privacy/export",{password});
  assert.equal(pack.activities.filter(r=>r.kind==="songlike").length,1);
  assert.equal(pack.activities.find(r=>r.kind==="song").track,song.track);
  assert.ok(!JSON.stringify(pack).includes("新留言"));
  assert.ok(!JSON.stringify(await b("privacy/export",{password})).includes(song.track));
  await a("together/listen",{song:id,position:5,playing:true,rev:0});
  await b("together/remove",{id},403);
  const removed=await a("together/remove",{id});
  assert.equal(removed.together.radio.rev,0);
  assert.equal(removed.together.rows.length,0);
  assert.equal(usage(store,space).used,0);
  await b(link,null,404);
  await b("privacy/restore",{id},403);
  const data=await a("privacy/restore",{id});
  assert.deepEqual(await b(link),bytes);
  assert.deepEqual(data.together.rows.filter(r=>r.kind==="songnote").map(r=>r.content),["新留言"]);
  assert.equal(data.together.rows.filter(r=>r.kind==="songlike").length,2);
  await a("together/songlike",{id,liked:false});
  await b("together/songnote",{id,content:""});
  const rows=(await b("state")).together.rows;
  assert.equal(rows.filter(r=>r.kind==="songlike").length,1);
  assert.ok(!rows.some(r=>r.kind==="songnote"));
  await a("together/remove",{id});
  store.run("UPDATE recycle SET expires=0 WHERE id=?",id);
  await cleanMedia(store);
  assert.equal(media.size,0);
  assert.equal(store.one("SELECT count(*) AS n FROM together_log").n,0);
});

test("云快照能恢复私有歌曲和留言，临时同听进度不会被恢复",async t=>{
  const {a,b,store,vault}=await platform(t);
  const upload=songUpload();
  const {id}=(await a("together/song",upload)).together.rows[0];
  await b("together/songnote",{id,content:"海风"});
  await a("together/listen",{song:id,position:3,playing:true,rev:0});
  await store.maintenance();
  const dir=fs.mkdtempSync(path.join(tmpdir(),"xiangyu-song-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  for (const [key,bytes] of vault) {
    fs.mkdirSync(path.dirname(path.join(dir,key)),{recursive:true});
    fs.writeFileSync(path.join(dir,key),bytes);
  }
  const file=path.join(dir,store.one("SELECT id FROM snapshots").id);
  const target=path.join(dir,"restored.sqlite");
  assert.equal(restoreArchive(file,dir,target).files,1);
  const db=openStore(target);
  try {
    assert.ok(db.one("SELECT image FROM track_files WHERE id=?",id).image===upload.audio);
    assert.equal(db.one("SELECT count(*) AS n FROM music_rooms").n,0);
    assert.equal(db.one("SELECT count(*) AS n FROM together_log WHERE kind='songnote'").n,1);
  } finally {db.close();}
});

test("旅行足迹支持旧记录、手选标记与版本校验，只有作者能编辑或恢复",async t=>{
  const {a,b,c,store,space}=await platform(t);
  const path="together/trip",draft={title:"厦门",day:"2023-05-20",note:"码头的晚霞"};
  const trip=data=>data.together.rows.find(r=>r.kind==="trip");
  await a(path,{...draft,day:"2099-01-01"},400);
  await a(path,{...draft,pin:[1181,245]},400);
  for (const pin of [[1810,40],[100,902],[20.1,40],[100],[1,2,3],["210",40],{lat:20},"else"])
    await a(path,{...draft,pin,keepPoint:true},400);
  const initial=trip(await a(path,draft));
  assert.equal(initial.pin,"auto");
  assert.equal(initial.rev,1);
  const id=initial.id;
  // Simulate the exact data shape stored by previous releases.
  store.run("UPDATE together_log SET body=? WHERE id=?",JSON.stringify({...draft,photo:""}),id);
  const edit={...draft,id,rev:0,pin:[1181,245],keepPoint:true};
  await b(path,edit,403);
  await c(path,edit,403);
  const first=trip(await a(path,edit));
  assert.deepEqual(first.pin,[1181,245]);
  assert.equal(first.rev,1);
  assert.equal(first.created,initial.created);
  assert.deepEqual(trip(await b("state")).pin,first.pin);
  assert.equal(store.one("SELECT count(*) AS n FROM distance_shares WHERE space_id=?",space).n,0);
  await a(path,edit,409);
  await b("together/remove",{id},403);
  await a("together/remove",{id});
  assert.equal(trip(await b("state")),undefined);
  await b("privacy/restore",{id},403);
  const restored=trip(await a("privacy/restore",{id}));
  assert.deepEqual(restored.pin,first.pin);
  const last=trip(await a(path,{...draft,id,rev:1,pin:"none"}));
  assert.equal(last.pin,"none");
  assert.equal(last.rev,2);
  assert.equal(store.one("SELECT count(*) AS n FROM together_log WHERE kind='trip'").n,1);
});

test("记录足迹与完成旅行心愿在同一事务中进行，其他空间不可读写，导出不带另一半的私有引用",async t=>{
  const {a,b,c,session}=await platform(t);
  const d=session();
  await d("register",{username:"outside",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const path="together/trip",draft={title:"苏州",day:"2024-02-29",note:"一起乘船听雨"};
  const content="坐船看江南";
  const wish=(await a("wishes",{category:"旅行",content},201)).wishes[0];
  const other=(await a("wishes",{category:"日常",content},201)).wishes[0];
  const photo=(await a("dailies",{image:picture,content:"私有相片"},201)).dailies[0];
  const foreign=(await c("dailies",{image:picture},201)).dailies[0];
  const claim={...draft,wish:wish.id,wishTitle:content};
  await c(path,claim,409);
  await b(path,{...claim,wish:other.id},409);
  await b(path,{...claim,wishTitle:"过期的标题"},409);
  await b(path,{...claim,photo:foreign.id},400);
  assert.equal((await b("state")).wishes.find(w=>w.id===wish.id).completed,false);
  const result=await b(path,{...claim,photo:photo.id});
  const updated=result.wishes.find(w=>w.id===wish.id);
  assert.ok(updated.completed&&updated.finished);
  const trip=result.together.rows.find(r=>r.kind==="trip");
  assert.equal(trip.photo,photo.id);
  assert.equal(trip.wish,wish.id);
  await b(path,claim,409);
  await c(path,{...draft,id:trip.id,rev:1},404);
  assert.ok(!(await c("state")).together.rows.some(r=>r.kind==="trip"));
  const own=(await b("privacy/export",{password})).activities.filter(r=>r.kind==="trip");
  assert.equal(own.length,1);
  assert.equal(own[0].photo,undefined);
  assert.equal(own[0].wish,undefined);
  const pack=await a("privacy/export",{password});
  assert.ok(!JSON.stringify(pack).includes(draft.note));
});

test("时光邮局按北京时间的分钟投递，提前拆信、回信、珍藏均被拒绝，拆信时间只写入一次",async t=>{
  const {a,b}=await platform(t);
  const base=Date.now();
  const at=(Math.floor(base/60000)+2)*60000;
  const [day,time]=new Date(at+8*3600000).toISOString().slice(0,16).split("T");
  const photo=(await b("dailies",{image:picture},201)).dailies[0].id;
  const post={title:"只在拆开后出现",content:"藏在信里的话",delivery:"later",day,time,paper:"night",blind:true,photo};
  const letter=data=>data.together.rows.find(r=>r.kind==="letter");
  for (const bad of [{time:"24:00"},{time:"12:90"},{time:"12:00:05"},{paper:"unknown"},
    {delivery:"invalid"},{day:"1999-02-28"},{day:"2023-02-29"},{content:""},{content:"文".repeat(2001)}])
    await a("together/letter",{...post,...bad},400);
  const sent=letter(await a("together/letter",post));
  const sealed=row=>{
    for (const key of ["title","content","photo"]) assert.equal(Object.hasOwn(row,key),false);
  };
  assert.equal(sent.arriveAt,at);
  assert.equal(sent.ready,false);
  sealed(sent);
  const {id}=sent;
  const open="together/openletter",star="together/letterstar";
  await a(open,{id},403);
  await b(open,{id},409);
  await b(star,{id,starred:true},409);
  await a(star,{id,starred:true},409);
  const answer={title:"收到",content:"山高水长",paper:"pine",delivery:"now",replyTo:id};
  await b("together/letter",answer,409);
  const tomorrow=await a("privacy/export",{password});
  sealed(tomorrow.activities.find(r=>r.id===id));
  let now=at-1;
  t.mock.method(Date,"now",()=>now);
  sealed(letter(await b("state")));
  await b(open,{id},409);
  now=at;
  const onTime=letter(await b("state"));
  assert.equal(onTime.ready,true);
  sealed(onTime);
  await a("together/recallletter",{id},409);
  assert.equal(letter(await a("state")).content,post.content);
  await b("together/letter",answer,409);
  const read=letter(await b(open,{id}));
  assert.equal(read.opened,at);
  assert.equal(read.photo,photo);
  assert.equal(read.content,post.content);
  assert.equal(read.title,post.title);
  now+=1500;
  assert.equal(letter(await b(open,{id})).opened,at);
  assert.equal(letter(await a("state")).opened,at);
  await a("together/letter",answer,403);
  const reply=letter(await b("together/letter",answer));
  assert.equal(reply.replyTo,id);
  assert.equal(reply.ready,true);
  const delivered=letter(await a("state"));
  assert.equal(delivered.title,answer.title);
  assert.equal(delivered.content,undefined);
  assert.equal(letter(await a(open,{id:reply.id})).content,answer.content);
  const mine=JSON.stringify(await a("privacy/export",{password}));
  assert.ok(mine.includes(post.content)&&!mine.includes(photo)&&!mine.includes(answer.content));
  const other=JSON.stringify(await b("privacy/export",{password}));
  assert.ok(!other.includes(post.content)&&!other.includes(id));
});

test("时光邮局只允许本人撤回未送达信，跨空间的附件、原信、拆信和收藏操作被拒绝",async t=>{
  const {a,b,c,session,admin}=await platform(t);
  const d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const photo=(await c("dailies",{image:picture},201)).dailies[0].id;
  const post={title:"冬天",content:"雪落下的时候",paper:"ocean",delivery:"later",day:"2098-01-01",time:"00:01"};
  const first=data=>data.together.rows[0];
  const route="together/letter",recall="together/recallletter",open="together/openletter",star="together/letterstar";
  await a(route,{...post,photo},400);
  const id=first(await a(route,post)).id;
  await b(recall,{id},403);
  await c(recall,{id},404);
  await a(recall,{id});
  assert.equal(first(await b("state")),undefined);
  await b(open,{id},404);
  const now=first(await a(route,{...post,delivery:"now"}));
  await a(recall,{id:now.id},409);
  await c(open,{id:now.id},404);
  await c(star,{id:now.id,starred:true},404);
  await c(route,{...post,replyTo:now.id},404);
  assert.equal(first(await c("state")),undefined);
  await b(open,{id:now.id});
  for (const starred of [true,true,false,true]) {
    const data=await b(star,{id:now.id,starred});
    assert.equal(first(data).starred,starred);
    assert.equal(data.together.rows.length,1);
    assert.equal(first(await a("state")).starred,false);
  }
  assert.ok(!JSON.stringify(await admin("state")).includes(post.content));
  await b("privacy/clear",{password,confirm:"清理资料"});
  assert.equal(first(await b("state")).starred,false);
  assert.equal(first(await b("state")).content,post.content);
});

test("每日一题同时隐藏选项、猜测和理由，兼容只交选项的旧版并保留爱心奖励",async t=>{
  const {a,b}=await platform(t);
  const initial=await a("state"),day=initial.prompt.day;
  const route="together/quiz",sheet={day,answer:2,guess:1,reason:"很想再去一次"};
  const result=d=>d.together.rows.find(r=>r.kind==="quiz");
  await a(route,{...sheet,day:"2000-01-01"},409);
  await a(route,{...sheet,guess:5},400);
  await a(route,{...sheet,reason:"好".repeat(121)},400);
  const first=await a(route,sheet);
  assert.equal(first.together.balance,initial.together.balance+1);
  assert.equal(result(first).reason,sheet.reason);
  await a(route,sheet,409);
  const waiting=await b("state");
  for (const key of ["answer","guess","reason"]) assert.ok(!(key in result(waiting)));
  assert.ok(!JSON.stringify(waiting).includes(sheet.reason));
  const revealed=await b(route,{day,answer:1});
  assert.equal(revealed.together.balance,initial.together.balance+2);
  assert.equal(revealed.together.rows.find(r=>r.id===result(first).id).reason,sheet.reason);
  assert.equal(result(await a("state")).answer,1);
});

test("专属题只接受本空间另一人答一次，揭晓前双方隔离，导出只含本人回答",async t=>{
  const {a,b,c,session,alice}=await platform(t);
  const d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const body={title:"周末想做什么？",options:[" 摘草莓 ","露营"],answer:2,guess:1,reason:"喜欢帐篷"};
  const route="together/challenge",answer="together/duelanswer",cancel="together/cancelchallenge";
  for (const options of [[],["A"],["a"," Ａ "],["a"," "],["a","b","c","d","e"],["a","b".repeat(41)]])
    await a(route,{...body,options},400);
  for (const bad of [{answer:3},{title:" "},{guess:0},{answer:"1"}]) await a(route,{...body,...bad},400);
  const before=await a("state");
  assert.equal(before.together.rows.length,0);
  const created=await a(route,body);
  const question=created.together.rows.find(r=>r.kind==="challenge");
  const {id}=question;
  assert.deepEqual(question.options,["摘草莓","露营"]);
  const reply={id,answer:1,guess:2,reason:"想吃草莓"};
  await c(answer,reply,404);
  await c(cancel,{id},404);
  await a(answer,reply,403);
  await b(cancel,{id},403);
  await b(answer,{...reply,guess:3},400);
  const hidden=(await b("state")).together.rows;
  assert.equal(hidden.length,2);
  for (const row of hidden) for (const k of ["answer","guess","reason"]) assert.ok(!(k in row));
  assert.ok(!JSON.stringify(await b("privacy/export",{password})).includes(body.reason));
  const both=await b(answer,reply);
  const first=both.together.rows.find(r=>r.challenge===id&&r.author===alice);
  assert.deepEqual([first.answer,first.guess,first.reason],[2,1,body.reason]);
  assert.equal((await a("state")).together.rows.find(r=>r.challenge===id&&r.author!==alice).reason,reply.reason);
  assert.equal(both.together.balance,before.together.balance);
  await b(answer,reply,409);
  await a(cancel,{id},409);
  const pack=JSON.stringify(await a("privacy/export",{password}));
  assert.ok(pack.includes(body.reason)&&!pack.includes(reply.reason));
  const again=await b(route,{...body,options:["春","夏","秋","冬"],answer:4});
  const next=again.together.rows.find(r=>r.kind==="challenge").id;
  const removed=await b(cancel,{id:next});
  assert.equal(removed.together.rows.length,3);
  assert.ok(!JSON.stringify(removed.together.rows).includes(next));
  await a(answer,{id:next,answer:2},404);
});

test("约会盲盒隔离双人空间，想去标记分别保存，移除点子不影响已发出的邀请",async t=>{
  const {a,b,c,session,alice}=await platform(t);
  const d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const make="together/dateidea",vote="together/ideavote",remove="together/dropidea";
  const form={title:"在家画地图",detail:"用画笔串起我们的回忆",cost:5,place:"家里",minutes:45};
  for (const bad of [{title:" "},{cost:-1},{minutes:0},{minutes:3.5},{place:"其他"},{detail:"画".repeat(131)}])
    await a(make,{...form,...bad},400);
  const row=(await a(make,form)).together.rows.find(r=>r.kind==="dateidea");
  const {id}=row;
  const wanted={id,wanted:true};
  const votes=d=>d.together.rows.filter(r=>r.kind==="ideavote"&&r.idea===id);
  await c(vote,wanted,404);
  await c(remove,{id},404);
  await b(remove,{id},403);
  await a(vote,{id,wanted:"false"},400);
  await a(vote,{id:"bad",wanted:true},404);
  await a(vote,wanted);
  assert.equal(votes(await a(vote,wanted)).length,1);
  assert.equal(votes(await b(vote,wanted)).length,2);
  assert.equal(votes(await b(vote,{id,wanted:false}))[0].author,alice);
  await b(vote,wanted);
  await b(vote,{id:"cinema",wanted:true});
  const pack=await b("privacy/export",{password});
  assert.equal(pack.activities.filter(r=>r.kind==="ideavote").length,2);
  assert.ok(!JSON.stringify(pack).includes(form.detail));
  const meet=await b("together/meet",{action:"invite",title:form.title,place:form.place,day:"2099-01-02",time:"18:00",note:form.detail});
  const ticket=meet.together.rows.find(r=>r.kind==="meet");
  await b(vote,{id:ticket.id,wanted:true},404);
  const result=await a(remove,{id});
  assert.equal(votes(result).length,0);
  assert.ok(result.together.rows.some(r=>r.kind==="ideavote"&&r.idea==="cinema"));
  assert.ok(result.together.rows.some(r=>r.id===ticket.id&&r.note===form.detail));
  await b(vote,wanted,404);
});

test("兑换券按北京时间到期，及时申请可跨日兑现，原有无期限券仍然可用",async t=>{
  const {a,b,store}=await platform(t);
  const day=(await a("state")).prompt.day;
  const deadline=Date.parse(day+"T00:00:00+08:00")+DAY;
  let clock=deadline-1000;
  t.mock.method(Date,"now",()=>clock);
  const gift="together/coupon",redeem="together/redeem",honor="together/honor";
  const get=(data,id)=>data.together.rows.find(r=>r.kind==="coupon"&&(!id||id===r.id));
  const item={title:"陪伴券",color:"sea",motif:"moon",expires:day,note:"一起看星星"};
  for (const bad of [{expires:"2023-02-29"},{expires:"2000-01-01"},{motif:"nope"},{color:"other"},{note:"看".repeat(181)}])
    await a(gift,{...item,...bad},400);
  const first=get(await a(gift,item));
  const second=get(await a(gift,item));
  const old=get(await a(gift,{title:"旧券"}));
  store.run("UPDATE together_log SET body=? WHERE id=?",JSON.stringify({title:"旧券",note:"",status:"issued"}),old.id);
  assert.equal(first.motif,item.motif);
  assert.equal(first.color,item.color);
  assert.equal(first.expires,day);
  await a(redeem,{id:first.id},409);
  await a(honor,{id:first.id},409);
  const submitted=get(await b(redeem,{id:first.id}),first.id);
  assert.equal(submitted.requestedAt,clock);
  clock=deadline;
  const after=await b("state");
  assert.equal(get(after,second.id).status,"expired");
  assert.equal(get(after,first.id).status,"pending");
  assert.equal(get(after,old.id).status,"issued");
  await b(redeem,{id:second.id},409);
  await a(honor,{id:second.id},409);
  await b(honor,{id:first.id},403);
  const done=get(await a(honor,{id:first.id}),first.id);
  assert.equal(done.status,"used");
  assert.equal(done.usedAt,deadline);
  assert.equal(done.requestedAt,deadline-1000);
  await a(honor,{id:first.id},409);
  await b(redeem,{id:first.id},409);
  await b(redeem,{id:old.id});
  assert.equal(get(await a(honor,{id:old.id}),old.id).status,"used");
});

test("兑换纪念册仅限已兑现的券，双方分开写回忆且照片和个人导出隔离",async t=>{
  const {a,b,c,session,alice,bob}=await platform(t);
  const d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const id=(await a("together/coupon",{title:"下午茶券"})).together.rows[0].id;
  const memo="together/couponmemo",note={id,content:"第一杯红茶"};
  await b(memo,note,409);
  await b("together/redeem",{id});
  await a(memo,note,409);
  await a("together/honor",{id});
  await c(memo,note,404);
  await b("together/meetnote",note,404);
  await b(memo,{id,content:" "},400);
  await a(memo,{id,content:"心".repeat(241)},400);
  const outside=(await c("dailies",{image:picture},201)).dailies[0];
  await b(memo,{...note,photo:outside.id},400);
  const photo=(await b("dailies",{image:picture},201)).dailies[0];
  await a(memo,{...note,photo:photo.id});
  await b(memo,{id,content:"初稿"});
  const entries=(await b(memo,{id,author:alice,content:"多加点糖"})).together.rows.filter(r=>r.kind==="couponmemo");
  assert.equal(entries.length,2);
  assert.equal(entries.find(r=>r.author===alice).content,note.content);
  assert.equal(entries.find(r=>r.author===bob).content,"多加点糖");
  const pack=JSON.stringify(await a("privacy/export",{password}));
  assert.ok(pack.includes(note.content)&&!pack.includes("多加点糖")&&!pack.includes(photo.id));
  assert.ok(!JSON.stringify(await b("privacy/export",{password})).includes(note.content));
});

test("共同相册可协作，跨空间、信箱和无图日常不能加入，移出与删除不影响原图",async t=>{
  const {a,b,c,session,store,space}=await platform(t);
  const d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const book=data=>data.together.rows.find(r=>r.kind==="photobook");
  const first=(await a("dailies",{image:picture},201)).dailies[0].id;
  const plain=(await a("dailies",{content:"散步"},201)).dailies.find(p=>!p.image).id;
  const mail=(await a("messages",{image:picture},201)).messages[0].id;
  const elsewhere=(await c("dailies",{image:picture},201)).dailies[0].id;
  const {id}=book(await a("together/photobook",{title:"有风的日子",photos:[first,first]}));
  assert.deepEqual(book(await b("state")).photos,[first]);
  for(const photo of [mail,plain,elsewhere]) {
    await a("together/bookadd",{id,photos:[first,photo]},404);
    await a("together/photocomment",{photo,content:"星星"},404);
  }
  await c("dailies",{album:id,image:picture},404);
  assert.equal((await c("state")).dailies.length,1);
  await b("together/bookedit",{id,title:"春天"},403);
  await b("together/bookdelete",{id},403);
  assert.equal(book(await a("together/bookedit",{id,title:"春天"})).title,"春天");
  const next=await b("dailies",{image:picture,album:id},201);
  const second=next.dailies.find(p=>p.id!==first&&p.image).id;
  assert.deepEqual(book(next).photos,[second,first]);
  assert.equal(book(await b("together/bookcover",{id,photo:second})).cover,second);
  await a("together/photocomment",{photo:second,content:"星星"});
  const pack=await a("privacy/export",{password});
  assert.ok(!JSON.stringify(pack.activities).includes(second));
  const remaining=book(await b("together/booktake",{id,photos:[second]}));
  assert.deepEqual(remaining.photos,[first]);
  assert.equal(remaining.cover,first);
  await a("together/bookcover",{id,photo:second},409);
  assert.equal(book(await a("together/bookdelete",{id})),undefined);
  assert.deepEqual(await b("photos/"+first),png);
  assert.deepEqual(await a("photos/"+second),png);
  assert.equal(usage(store,space).used,png.length*3);
});

test("照片评论限本人删除，照片下架隐藏关联，恢复后可见，到期清除",async t=>{
  const {a,b,admin,store}=await platform(t);
  const id=(await a("dailies",{image:picture},201)).dailies[0].id;
  const check=(data,visible)=>{
    const rows=data.together.rows,book=rows.find(r=>r.kind==="photobook");
    assert.equal(book.cover,visible?id:"");
    assert.deepEqual(book.photos,visible?[id]:[]);
    assert.equal(rows.filter(r=>r.kind==="photocomment").length,Number(visible));
  };
  await a("together/photobook",{title:"夏天",photos:[id]});
  const body={photo:id,content:"记得那天"};
  await b("together/photocomment",{...body,content:"   "},400);
  await b("together/photocomment",{...body,content:"图".repeat(241)},400);
  const comment=(await b("together/photocomment",body)).together.rows.find(r=>r.kind==="photocomment");
  await a("together/deletecomment",{id:comment.id},403);
  assert.ok(!(await b("together/deletecomment",{id:comment.id})).together.rows.some(r=>r.id===comment.id));
  const remove=async()=>{
    await b("reports",{id});
    await admin("admin/reports/"+id,{decision:"remove"},200,"PATCH");
    check(await b("state"),false);
  };
  await b("together/photocomment",body);
  await remove();
  await admin("admin/restore/"+id,{});
  check(await a("state"),true);
  await remove();
  store.run("UPDATE recycle SET expires=1");
  await cleanMedia(store);
  assert.ok(!JSON.stringify(store.all("SELECT body FROM together_log WHERE kind IN ('photobook','photocomment')")).includes(id));
});

test("注销清除另一方相册中已注销用户的照片关联与评论，保留另一方原图",async t=>{
  const {a,b,space,store,admin}=await platform(t);
  const own=(await a("dailies",{image:picture},201)).dailies[0].id;
  const other=(await b("dailies",{image:picture},201)).dailies[0].id;
  await b("together/photobook",{title:"海边",photos:[own,other]});
  await b("together/photocomment",{photo:own,content:"白浪"});
  await b("together/photocomment",{photo:other,content:"贝壳"});
  await a("separation",{spaceId:space,action:"request"});
  await b("separation",{spaceId:space,action:"confirm"});
  store.run("UPDATE separations SET confirmed=?",Date.now()-2*DAY);
  await admin("admin/pairs/"+space,{decision:"approve"},200,"PATCH");
  await a("login",{username:"alice",password});
  await a("privacy/close",{password,confirm:"注销账号"});
  const book=JSON.parse(store.one("SELECT body FROM together_log WHERE kind='photobook'").body);
  assert.equal(book.cover,other);
  assert.deepEqual(book.photos,[other]);
  assert.deepEqual(store.all("SELECT body FROM together_log WHERE kind='photocomment'").map(r=>JSON.parse(r.body)),
    [{photo:other,content:"贝壳"}]);
});

test("旅行相册兼容旧封面，合并相同照片，拒绝外部图片、信箱图片和超量选择，个人导出只留本人照片",async t=>{
  const {a,b,c,session,store,space}=await platform(t);
  const d=session();
  await d("register",{username:"travelmate",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const trip=data=>data.together.rows.find(r=>r.kind==="trip");
  const path="together/trip",draft={title:"杭州",day:"2024-02-12"};
  const own=(await a("dailies",{image:picture},201)).dailies[0].id;
  const other=(await b("dailies",{image:picture},201)).dailies[0].id;
  const mail=(await a("messages",{image:picture},201)).messages[0].id;
  const outside=(await c("dailies",{image:picture},201)).dailies[0].id;
  const used=usage(store,space).used;
  for (const bad of [outside,mail]) await a(path,{...draft,photos:[own,bad]},404);
  await a(path,{...draft,photos:Array(13).fill(own)},400);
  await a(path,{...draft,photos:own},400);
  const {id}=trip(await a(path,{...draft,photo:own}));
  store.run("UPDATE together_log SET body=? WHERE id=?",JSON.stringify({...draft,photo:own}),id);
  assert.deepEqual(trip(await b("state")).photos,[own]);
  const update={...draft,id,rev:0,photos:[other,own,other]};
  await b(path,update,403);
  await c(path,update,404);
  const saved=trip(await a(path,update));
  await a(path,update,409);
  assert.equal(saved.photo,other);
  assert.deepEqual(saved.photos,[other,own]);
  const exported=(await a("privacy/export",{password})).activities.find(r=>r.id===id);
  assert.deepEqual(exported.photos,[own]);
  assert.ok(!JSON.stringify(exported).includes(other));
  const legacy=trip(await a(path,{...draft,id,rev:1,photo:other}));
  assert.deepEqual(legacy.photos,[other,own]);
  assert.deepEqual(trip(await a(path,{...draft,id,rev:2,photos:[]})).photos,[]);
  assert.equal(usage(store,space).used,used);
});

test("旅行照片下架后临时换封面，恢复后还原，永久删除也会清理回收站里的足迹",async t=>{
  const {a,b,admin,store}=await platform(t);
  const first=(await a("dailies",{image:picture},201)).dailies[0].id;
  const second=(await b("dailies",{image:picture},201)).dailies[0].id;
  const trip=data=>data.together.rows.find(r=>r.kind==="trip");
  const {id}=trip(await a("together/trip",{title:"厦门",day:"2024-06-20",photos:[first,second]}));
  const remove=async()=>{
    await b("reports",{id:first});
    await admin("admin/reports/"+first,{decision:"remove"},200,"PATCH");
  };
  await remove();
  assert.deepEqual(trip(await b("state")).photos,[second]);
  assert.equal(trip(await b("state")).photo,second);
  await a("together/trip",{id,rev:1,title:"厦门",day:"2024-06-20",note:"傍晚的海",photos:[second]});
  await admin("admin/restore/"+first,{});
  assert.deepEqual(trip(await b("state")).photos,[first,second]);
  await a("together/remove",{id});
  await remove();
  store.run("UPDATE recycle SET expires=1 WHERE id=?",first);
  await cleanMedia(store);
  assert.ok(!store.one("SELECT payload FROM recycle WHERE id=?",id).payload.includes(first));
  const restored=trip(await a("privacy/restore",{id}));
  assert.equal(restored.photo,second);
  assert.deepEqual(restored.photos,[second]);
});

test("周期日程按原始日期计算，月末、跨年、闰日、截止日和完成状态独立",()=>{
  const rules=require("./schedule");
  const monthly={day:"2024-01-31",repeat:"monthly",marks:{"2024-02-29":"done","2024-03-31":"skip"}};
  assert.deepEqual(rules.monthDays(monthly,"2023-12"),[]);
  assert.deepEqual(rules.monthDays(monthly,"2024-02"),["2024-02-29"]);
  assert.deepEqual(rules.monthDays(monthly,"2024-03"),["2024-03-31"]);
  assert.equal(rules.nextOpen(monthly,"2024-02-01"),"2024-04-30");
  assert.equal(rules.nextOpen({...monthly,until:"2024-04-29"},"2024-02-01"),"");
  const leap={day:"2024-02-29",repeat:"yearly"};
  assert.equal(rules.nextOpen(leap,"2025-01-01"),"2025-02-28");
  assert.equal(rules.nextOpen(leap,"2027-03-01"),"2028-02-29");
  const weekly={day:"2025-12-31",repeat:"weekly",until:"2026-01-21",marks:{"2026-01-07":"skip"}};
  assert.deepEqual(rules.monthDays(weekly,"2026-01"),["2026-01-07","2026-01-14","2026-01-21"]);
  assert.equal(rules.nextOpen(weekly,"2026-01-01"),"2026-01-14");
  assert.equal(rules.nextOpen(weekly,"2026-01-22"),"");
  assert.equal(rules.monthDays({day:"1900-01-01",repeat:"daily"},"2024-02").length,29);
  assert.equal(rules.nextOpen({day:"2024-01-01",done:true},"2024-01-01"),"");
});

test("共同日历逐次完成、跳过与撤销，编辑不覆盖另一方更新，旧日程和回收站兼容",async t=>{
  const {a,b,c,store,session}=await platform(t);
  const d=session();
  await d("register",{username:"calendarfriend",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const plan=data=>data.together.rows.find(r=>r.kind==="plan");
  const path="together/plan",mark="together/planstate";
  const draft={day:"2024-01-31",title:"一起散步",who:"一起",time:"19:20",repeat:"monthly",lead:3,until:"2024-04-30"};
  for (const bad of [{repeat:"tomorrow"},{time:"24:63"},{lead:91},{lead:-2},{until:"2023-12-31"},{until:"2024-02-30"}])
    await a(path,{...draft,...bad},400);
  const {id}=plan(await a(path,draft));
  const update={id,day:"2024-02-29",rev:1,status:"done"};
  await c(mark,update,404);
  await b(path,{id,...draft,rev:1},403);
  await b(mark,{...update,status:"skip"},403);
  for (const day of ["2024-02-28","2024-05-31","2023-12-31"]) await a(mark,{...update,day},400);
  assert.deepEqual(plan(await b(mark,update)).marks,{"2024-02-29":"done"});
  await a(mark,update,409);
  await a(path,{id,...draft,rev:1},409);
  await a("together/remove",{id,rev:1},409);
  const skip={id,day:"2024-03-31",rev:2,status:"skip"};
  assert.deepEqual(plan(await a(mark,skip)).marks,{"2024-02-29":"done","2024-03-31":"skip"});
  await b(mark,{...skip,rev:3,status:"open"},403);
  await b(mark,{...update,rev:3,status:"open"});
  const changed=plan(await a(path,{...draft,id,rev:4,lead:-1,who:"个人"}));
  assert.deepEqual(changed.marks,{"2024-03-31":"skip"});
  await b(mark,{...update,rev:5},403);
  await a("together/remove",{id,rev:5});
  assert.equal(plan(await b("state")),undefined);
  assert.deepEqual(plan(await a("privacy/restore",{id})).marks,changed.marks);
  await a(mark,{...skip,status:"open",rev:5});
  store.run("UPDATE together_log SET body=? WHERE id=?",JSON.stringify({title:"旧记录",day:draft.day,who:"一起",done:false}),id);
  assert.equal(plan(await b("together/finish",{id})).done,true);
  assert.equal(plan(await a(mark,{id,rev:1,status:"open",day:draft.day})).done,false);
});

test("纪念日可修改年度提醒，仅创建者能编辑，过时操作被拒绝",async t=>{
  const {a,b}=await platform(t);
  const path="together/event",draft={day:"2024-02-29",title:"第一次见面",annual:true,lead:7};
  const event=data=>data.together.rows.find(r=>r.kind==="event");
  const {id,rev}=event(await a(path,draft));
  await b(path,{...draft,id,rev},403);
  await a(path,{...draft,id,rev,lead:91},400);
  assert.equal(event(await a(path,{...draft,id,rev,lead:-1})).lead,-1);
  await a(path,{...draft,id,rev},409);
  assert.equal(event(await b("state")).lead,-1);
});


test("双人分摊按分取整，双方均可标记结清，修改金额需重新确认",async t=>{
  const {a,b,store}=await platform(t);
  const expense="together/expense",settle="together/settleexpense";
  const draft={title:"早餐",amount:"10.01",day:"2026-05-20",category:"饮食"};
  const row=data=>data.together.rows.find(r=>r.kind==="expense");
  const initial=row(await a(expense,draft));
  assert.equal(initial.otherShare,0);
  await b(settle,{id:initial.id,rev:initial.rev,settled:true},400);
  store.run("UPDATE together_log SET body=? WHERE id=?",JSON.stringify({...draft,amount:1001}),initial.id);
  const edit={...draft,id:initial.id,rev:0,split:"equal",payer:"partner"};
  await b(expense,edit,403);
  await a(expense,{...edit,payer:"unknown"},400);
  await a(expense,{...edit,split:"custom",otherShare:"10.02"},400);
  await a(expense,{...edit,split:"custom",otherShare:"1.999"},400);
  const shared=row(await a(expense,{...edit,otherShare:"10",settled:true}));
  assert.equal(shared.otherShare,500);
  assert.equal(shared.payer,"partner");
  assert.equal(shared.settled,false);
  const mark={id:initial.id,rev:1,settled:true};
  assert.equal(row(await b(settle,mark)).settled,true);
  await b(settle,mark,409);
  await a(expense,{...edit,rev:1},409);
  await a("together/remove",{id:edit.id,rev:1},409);
  assert.equal(row(await a(expense,{...edit,rev:2,note:"豆浆"})).settled,true);
  const update=row(await a(expense,{...edit,rev:3,split:"custom",otherShare:"6.36"}));
  assert.equal(update.otherShare,636);
  assert.equal(update.settled,false);
  await b(settle,{...mark,rev:4});
  assert.equal(row(await a(settle,{...mark,rev:5,settled:false})).settled,false);
  await a("together/remove",{id:edit.id,rev:6});
  assert.equal(row(await a("privacy/restore",{id:edit.id})).otherShare,636);
});

test("旅行账单只能关联本空间足迹，预算冲突不覆盖，移除足迹保留消费",async t=>{
  const {a,b,c,session}=await platform(t),d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const day="2024-05-20";
  const trip=(await b("together/trip",{title:"泉州",day})).together.rows[0];
  const draft={title:"回程车票",amount:"91.50",day,category:"交通",tripId:trip.id,split:"equal"};
  await c("together/expense",draft,404);
  const bill=(await a("together/expense",draft)).together.rows.find(r=>r.kind==="expense");
  assert.equal(bill.tripId,trip.id);
  await c("together/settleexpense",{id:bill.id,rev:bill.rev,settled:true},404);
  await b("together/expense",{...draft,tripId:bill.id},404);
  assert.ok(!JSON.stringify((await a("privacy/export",{password})).activities).includes(trip.id));
  await b("together/remove",{id:trip.id});
  await a("together/expense",draft,404);
  const edited=await a("together/expense",{...draft,id:bill.id,rev:1,note:"高铁"});
  assert.equal(edited.together.rows.find(r=>r.id===bill.id).tripId,trip.id);
  await b("privacy/restore",{id:trip.id});
  const budget={month:"2024-05",amount:"500",trip:"100",rev:0};
  await b("together/budget",{...budget,trip:"500.01"},400);
  await a("together/budget",budget);
  await b("together/budget",budget,409);
  const updated=await b("together/budget",{...budget,rev:1,trip:"300"});
  assert.deepEqual(updated.together.rows.filter(r=>r.kind==="budget").map(r=>[r.trip,r.rev]),[[30000,2]]);
});

test("共同存钱目标调整后保留双方记录，存入记录只能由本人撤销",async t=>{
  const {a,b}=await platform(t);
  const draft={title:"海边小住",amount:"1000",day:"2099-10-01"};
  const {id,rev}=(await a("together/goal",draft)).together.rows[0];
  await a("together/deposit",{id,amount:"500"});
  const money=await b("together/deposit",{id,amount:"399.99",note:"这周结余"});
  const deposit=money.together.rows.find(r=>r.note==="这周结余");
  await a("together/remove",{id:deposit.id},403);
  const edit={...draft,id,rev,amount:"800"};
  await b("together/goal",edit,403);
  const updated=(await a("together/goal",edit)).together.rows;
  assert.equal(updated.find(r=>r.id===id).amount,80000);
  assert.equal(updated.filter(r=>r.goal===id).reduce((n,r)=>n+r.amount,0),89999);
  await a("together/goal",edit,409);
  await a("together/remove",{id,rev:2},409);
});


test("人生计划按成员分工，修改校验版本，恢复心愿还原步骤和双方选择",async t=>{
  const {a,b,c,session,store,bob}=await platform(t),d=session();
  const stranger=(await d("register",{username:"newspace",password},201)).user.id;
  await c("join",{code:(await d("invites",{})).invite.code});
  const goal=(await b("together/goal",{title:"旅行金",amount:"5000"})).together.rows[0].id;
  const draft={content:"去大理",year:"2032",category:"旅行",goal,steps:["做好攻略"]};
  await c("wishes",draft,404);
  await a("wishes",{...draft,year:"0"},400);
  await a("wishes",{...draft,steps:["",null]},400);
  const {wishes}=await a("wishes",draft,201);
  assert.equal(wishes.length,1);
  const {id,plan}=wishes[0],path="wishes/"+id;
  const change=async(who,rev,action,values={},status=200)=>(await who(path,{action,rev,...values},status,"PATCH")).wishes?.[0];
  assert.equal(plan.year,"2032");
  assert.equal(plan.goal,goal);
  const step={owner:bob,title:"买去程车票",due:"2032-06-05"};
  await change(c,1,"addStep",step,404);
  await change(a,1,"addStep",{...step,owner:stranger},400);
  await change(a,1,"addStep",{...step,due:"2032-06-31"},400);
  const added=await change(a,1,"addStep",step);
  const mark={step:added.plan.steps[1].id,checked:true};
  await change(a,2,"checkStep",mark,403);
  await change(b,2,"removeStep",mark,403);
  await change(b,2,"editStep",{...step,...mark},403);
  assert.equal((await change(b,2,"checkStep",mark)).plan.steps[1].checkedBy,bob);
  await change(a,2,"pick",{picked:true},409);
  await change(a,3,"pick",{picked:true});
  const both=await change(b,4,"pick",{picked:true});
  assert.equal(new Set(both.plan.picks).size,2);
  await change(a,4,"trash",{},409);
  const updated=(await a(path,{...draft,rev:5,due:"2032-06-06"},200,"PATCH")).wishes[0];
  assert.equal(updated.plan.year,undefined);
  assert.equal(updated.plan.steps.length,2);
  assert.equal((await change(a,6,"editStep",{...mark,...step,title:"订往返票"})).plan.steps[1].checkedBy,"");
  await change(b,7,"trash");
  assert.equal(store.one("SELECT count(*) n FROM wish_details").n,0);
  await b("privacy/restore",{id},403);
  const restored=(await a("privacy/restore",{id})).wishes[0];
  assert.equal(restored.plan.steps[1].title,"订往返票");
  assert.equal(restored.plan.picks.length,2);
  assert.equal((await change(a,8,"removeStep",mark)).plan.steps.length,1);
});

test("人生计划保留旧心愿，完成与撤销不抹掉各自的回忆，导出只含本人内容",async t=>{
  const {a,b,store}=await platform(t);
  const goal=(await b("together/goal",{title:"另一人的目标",amount:"500"})).together.rows[0].id;
  const {id}=(await a("wishes",{content:"共同读书"},201)).wishes[0],path="wishes/"+id;
  store.run("DELETE FROM wish_details WHERE entry_id=?",id);
  const update=(user,rev,fields,status=200)=>user(path,{...fields,rev},status,"PATCH");
  const step={action:"addStep",title:"选一本短篇集",owner:""};
  await update(b,0,step);
  await update(a,1,{content:"读完一本书",goal});
  await update(a,2,{action:"reflection",note:"还没读完"},409);
  await update(b,2,{completed:true});
  await update(b,3,step,409);
  await update(a,3,{action:"reflection",note:"第一页的词句"});
  await update(b,4,{action:"reflection",note:"最后一页的词句"});
  await update(a,5,{completed:false});
  const done=(await update(a,6,{completed:true})).wishes[0];
  assert.equal(done.plan.memories.length,2);
  const own=JSON.stringify(await a("privacy/export",{password}));
  assert.ok(own.includes("第一页的词句"));
  for (const key of [goal,step.title,"最后一页的词句"]) assert.ok(!own.includes(key));
  const partner=JSON.stringify((await b("privacy/export",{password})).wishContributions);
  assert.ok(partner.includes("最后一页的词句")&&partner.includes(step.title)&&!partner.includes("第一页的词句"));
  const cleared=await update(b,7,{action:"reflection",note:""});
  assert.equal(cleared.wishes[0].plan.memories[0].note,"第一页的词句");
});

test("人生计划由旅行足迹完成后拒绝旧操作，已过期的目标不能跨空间重绑",async t=>{
  const {a,b}=await platform(t);
  const w=(await a("wishes",{content:"一起看海",category:"旅行",steps:["选城市"]},201)).wishes[0];
  const trip=await b("together/trip",{day:"2024-05-01",title:"厦门",wish:w.id,wishTitle:w.content});
  assert.equal(trip.wishes[0].rev,w.rev+1);
  assert.equal(trip.wishes[0].completed,true);
  assert.equal(trip.wishes[0].plan.steps.length,1);
  await a("wishes/"+w.id,{rev:w.rev,completed:false},409,"PATCH");
  await a("wishes/"+w.id,{rev:w.rev+1,content:w.content,goal:trip.together.rows[0].id},404,"PATCH");
});


test("人生计划注销时清除本人在对方心愿和回收站副本中的步骤与回忆",async t=>{
  const {a,b,alice,admin,store,space}=await platform(t);
  const goal=(await a("together/goal",{title:"存钱",amount:"500"})).together.rows[0].id;
  for (const recycle of [true,false]) {
    const w=(await b("wishes",{content:"看场演出",steps:["保留的步骤"],goal},201)).wishes[0];
    const path="wishes/"+w.id;
    await a(path,{action:"addStep",title:"清除的步骤",owner:alice,rev:1},200,"PATCH");
    await a(path,{action:"pick",picked:true,rev:2},200,"PATCH");
    await a(path,{completed:true,rev:3},200,"PATCH");
    await a(path,{action:"reflection",note:"清除的回忆",rev:4},200,"PATCH");
    if (recycle) await b(path,{action:"trash",rev:5},200,"PATCH");
  }
  await a("separation",{spaceId:space,action:"request"});
  await b("separation",{spaceId:space,action:"confirm"});
  store.run("UPDATE separations SET confirmed=?",Date.now()-2*DAY);
  await admin("admin/pairs/"+space,{decision:"approve"},200,"PATCH");
  await a("login",{username:"alice",password});
  await a("privacy/close",{password,confirm:"注销账号"});
  for (const row of [store.one("SELECT body FROM wish_details").body,store.one("SELECT payload FROM recycle").payload]) {
    assert.ok(row.includes("保留的步骤"));
    for (const key of [goal,alice,"清除的步骤","清除的回忆"]) assert.ok(!row.includes(key));
  }
});


test("陪伴打卡和晚安按北京时间独立记录，防止跨日、重复打卡和覆盖对方",async t=>{
  const {a,b,c,session}=await platform(t),d=session();
  await d("register",{username:"elsewhere",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const day=(await a("state")).prompt.day;
  const greeting="together/checkin",night="together/goodnight";
  const find=(data,kind)=>data.together.rows.find(r=>r.kind===kind);
  await a(greeting,{day:"2000-01-02"},409);
  await a(night,{day,note:" "},400);
  await b(greeting,{day,note:"a".repeat(81)},400);
  const one=find(await a(greeting,{day}),"checkin");
  await a(greeting,{day},409);
  await b(greeting,{day,id:one.id,rev:1},403);
  await b(greeting,{day,note:"到家啦"});
  await a(greeting,{day,id:one.id,rev:1,note:"正在等车"});
  await a(greeting,{day,id:one.id,rev:1,note:"旧的"},409);
  const data=await a(night,{day,note:"明天见，晚安。"});
  const old=find(data,"goodnight");
  assert.equal(data.together.rows.filter(r=>r.kind==="checkin").length,2);
  await b(night,{day,note:"好梦",id:old.id,rev:1},403);
  await c(night,{day,note:"好梦",id:old.id,rev:1},404);
  await b(night,{day,note:"今晚的晚风真舒服"});
  await a(night,{day,note:"晚安，明天见。",id:old.id,rev:1});
  const pack=JSON.stringify((await a("privacy/export",{password})).activities);
  assert.ok(pack.includes("正在等车")&&pack.includes("晚安，明天见。")&&!pack.includes("到家啦")&&!pack.includes("晚风"));
  assert.equal((await c("state")).together.rows.length,0);
  const now=Date.now();
  t.mock.method(Date,"now",()=>now+DAY);
  const tomorrow=new Date(now+DAY+8*3600000).toISOString().slice(0,10);
  await a(night,{day,note:"跨日提交"},409);
  await a(night,{day:tomorrow,id:old.id,rev:2,note:"覆盖昨天"},409);
  const next=await a(greeting,{day:tomorrow});
  assert.equal(next.together.rows.filter(r=>r.kind==="checkin").length,3);
});

test("陪伴连续天数只统计双方在同一天的打卡，跨年与闰日不断档",()=>{
  const {checkins}=require("./companion-rules");
  const both=(day)=>["a","b"].map(author=>({kind:"checkin",day,author}));
  const rows=[...both("2023-12-31"),...both("2024-01-01"),...both("2024-02-28"),...both("2024-02-29"),...both("2024-03-01"),
    ...both("2024-03-02").slice(0,1),...both("2024-03-02").slice(0,1),{kind:"goodnight",day:"2024-03-02",author:"b"}];
  assert.equal(checkins(rows,"2024-01-01").streak,2);
  assert.equal(checkins(rows,"2024-03-02").streak,3);
  assert.equal(checkins(rows,"2024-03-03").streak,0);
  assert.equal(checkins(rows,"2024-03-02").total,5);
  assert.equal(checkins([],"2024-03-02").streak,0);
});

test("陪伴计时必须对方接受，拒绝跨空间操作和重叠邀请，提前结束及到期均可再约",async t=>{
  const {a,b,c,session}=await platform(t),d=session();
  await d("register",{username:"outsider",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const path="together/focus",offer={action:"invite",activity:"一起读书",minutes:25};
  const latest=data=>data.together.rows.find(r=>r.kind==="focus");
  let now=Date.now();
  t.mock.method(Date,"now",()=>now);
  await a(path,{...offer,minutes:0},400);
  await a(path,{...offer,activity:"自定义"},400);
  const ticket=latest(await a(path,offer));
  assert.equal(ticket.expires,now+600000);
  const yes={action:"accept",id:ticket.id,rev:1};
  await a(path,yes,403);
  await c(path,yes,404);
  await b(path,{...yes,action:"cancel"},403);
  await b(path,offer,409);
  now+=30000;
  const active=latest(await b(path,{...yes,minutes:60,started:0}));
  assert.equal(active.started,now);
  assert.equal(active.ends,now+25*60000);
  await b(path,yes,409);
  await a(path,offer,409);
  now+=61000;
  const ended=latest(await a(path,{...yes,rev:2,action:"end"}));
  assert.equal(ended.ends,now);
  assert.equal(ended.status,"ended");
  const second=latest(await a(path,offer));
  now+=600000;
  assert.equal(latest(await b("state")).status,"expired");
  await b(path,{...yes,id:second.id},409);
  const third=latest(await b(path,offer));
  await a(path,{...yes,id:third.id});
  now+=25*60000;
  assert.equal(latest(await b("state")).status,"finished");
  await a(path,{action:"end",id:third.id,rev:2},409);
  const fourth=latest(await b(path,offer));
  assert.equal(latest(await a(path,{...yes,id:fourth.id,action:"decline"})).status,"declined");
  const fifth=latest(await a(path,offer));
  assert.equal(latest(await a(path,{...yes,id:fifth.id,action:"cancel"})).status,"cancelled");
});

test("陪伴状态可清除、自动到期，隐藏在线状态立即清除，送星星沿用想念与回应",async t=>{
  const {a,b,store}=await platform(t);
  const path="together/availability",pick={signal:"忙一会儿",token:""};
  const current=d=>d.together.rows.find(r=>r.kind==="availability");
  await a(path,{...pick,signal:"随便填"},400);
  const now=Date.now();
  t.mock.method(Date,"now",()=>now);
  const first=current(await a(path,pick));
  assert.equal(first.expires,now+7200000);
  await a(path,pick,409);
  assert.equal(current(await b("state")).signal,pick.signal);
  await b(path,{token:first.token,signal:""},409);
  await a(path,{token:first.token,signal:""});
  assert.equal(current(await b("state")),undefined);
  await a(path,pick);
  await a("appearance",{visible:false},200,"PATCH");
  assert.equal(current(await b("state")),undefined);
  await a(path,pick,403);
  await a("appearance",{visible:true},200,"PATCH");
  assert.equal(current(await b("state")),undefined);
  await a(path,pick);
  t.mock.method(Date,"now",()=>now+7200000);
  assert.equal(current(await b("state")),undefined);
  await store.maintenance();
  assert.equal(store.one("SELECT count(*) n FROM together_log WHERE kind='availability'").n,0);
  await a(path,pick);
  const star=(await b("together/kiss",{effect:"star",message:"自定义"})).together.rows.find(r=>r.effect==="star");
  assert.equal(star.message,"给你摘了一颗星星");
  await a("together/hug",{id:star.id,reply:"收到星星啦"});
});

test("小屋布置仅限本空间，避免覆盖新布局，家务每天由两人各获得一次爱心",async t=>{
  const {a,b,c,session}=await platform(t),d=session();
  await d("register",{username:"roomtest",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const route="together/layout",work="together/housework",day=(await a("state")).prompt.day;
  const find=data=>data.together.rows.find(r=>r.kind==="layout");
  const sofa={x:360,y:335,flip:true};
  const layout={rev:0,positions:{sofa}};
  for (const positions of [{lamp:null},{sofa:{...sofa,x:-1}},{sofa:{...sofa,y:500}},{sofa:{...sofa,flip:"true"}},
    {sofa:{...sofa,x:340.5}},{unknown:sofa},[],null]) await a(route,{rev:0,positions},400);
  await a(route,{rev:0,positions:{radio:sofa}},403);
  assert.equal(find(await a(route,layout)).rev,1);
  assert.deepEqual(find(await b("state")).positions,layout.positions);
  assert.equal(find(await c("state")),undefined);
  await b(route,layout,409);
  await b(route,{rev:1,positions:{lamp:sofa}});
  assert.equal(find(await a("state")).rev,2);
  await a(work,{day:"2000-01-01",chore:"晒晒被子"},409);
  await a(work,{chore:"未安排",day},400);
  assert.equal((await a(work,{day,chore:"晒晒被子"})).together.earned,1);
  await a(work,{day,chore:"整理书架"},409);
  const done=await b(work,{day,chore:"整理书架"});
  assert.equal(done.together.earned,2);
  assert.equal(done.together.rows.filter(r=>r.kind==="housework").length,2);
  await a("together/water",{});
  await a("together/buy",{item:"radio"});
  assert.equal(find(await b(route,{rev:2,positions:{radio:sofa}})).positions.radio.flip,true);
  await c(route,{rev:0,positions:{radio:sofa}},403);
});

test("年度回忆册封面和月精选校验空间、日期与版本，卷末寄语各自保存",async t=>{
  const {a,b,c,session,alice,store}=await platform(t),d=session();
  await d("register",{username:"editiontest",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const {dailies,prompt}=await a("dailies",{content:"在海边",image:picture},201);
  const cover=dailies[0].id,[year,month]=prompt.day.split("-").map(Number);
  const entry=(await b("dailies",{content:"散步"},201)).dailies[0].id;
  const edition={year,rev:0,title:"海风",cover,style:"sea"};
  const chapter={year,month,entry,note:"一段旁注",rev:0};
  const front="together/edition",leaf="together/chapter",end="together/epilogue";
  await c(front,edition,400);
  await c(leaf,chapter,400);
  await a(front,{...edition,year:year-1},400);
  await a(front,{...edition,style:"unknown"},400);
  await b(front,{...edition,cover:entry},400);
  await a(leaf,{...chapter,month:month%12+1},400);
  await a(front,edition);
  await b(front,edition,409);
  await b(front,{...edition,title:"晴天",rev:1});
  await b(leaf,chapter);
  await a(leaf,chapter,409);
  await a(end,{year,rev:0,note:"晚风"});
  await b(end,{year,rev:0,note:"海浪",author:alice});
  await b(end,{year,rev:0,note:"覆盖"},409);
  const rows=(await b("state")).together.rows;
  assert.equal(rows.find(r=>r.kind==="edition").title,"晴天");
  assert.equal(rows.find(r=>r.kind==="epilogue"&&r.author===alice).note,"晚风");
  assert.equal(rows.filter(r=>r.kind==="epilogue").length,2);
  assert.equal((await c("state")).together.rows.length,0);
  store.run("DELETE FROM entries WHERE id IN (?,?)",cover,entry);
  const after=(await b("state")).together.rows;
  assert.equal(after.find(r=>r.kind==="edition").cover,"");
  assert.equal(after.find(r=>r.kind==="chapter").entry,"");
});

test("相伴徽章依据当前记录点亮，只能佩戴已获得的徽章，双人独立切换",async t=>{
  const {a,b,alice}=await platform(t);
  const badges=require("./badge-rules"),pin="together/pinbadge",year=Number((await a("state")).prompt.day.slice(0,4));
  const flag=(s,key)=>badges(s).find(r=>r.key===key);
  assert.equal(badges(await a("state")).length,18);
  await a(pin,{rev:0,badge:"diary"},400);
  await a(pin,{rev:0,badge:"fake"},400);
  const start=await a("dailies",{content:"到家啦"},201);
  assert.equal(flag(start,"diary").date,start.prompt.day);
  await b(pin,{rev:0,badge:"diary"});
  await a("together/epilogue",{year,rev:0,note:"第一页"});
  await a(pin,{rev:0,badge:"annual"},400);
  await b("together/epilogue",{year,rev:0,note:"第二页"});
  const rows=(await a(pin,{rev:0,badge:"annual"})).together.rows;
  assert.equal(rows.filter(r=>r.kind==="pinbadge").length,2);
  assert.equal(rows.find(r=>r.kind==="pinbadge"&&r.author===alice).badge,"annual");
  await b(pin,{rev:0,badge:"annual"},409);
  await b(pin,{rev:1,badge:""});
  const cleared=await a("together/epilogue",{year,rev:1,note:""});
  assert.equal(flag(cleared,"annual").earned,false);
  await b(pin,{rev:2,badge:"annual"},400);
});

test("心情短笺按北京时间补记，旧快捷按钮保留文字，跨日和过时修改不覆盖",async t=>{
  const {a,b,alice,space,store}=await platform(t);
  const now=Date.now(),day=(await a("state")).prompt.day;
  const patch=(body,status)=>a("mood",body,status,"PATCH");
  const find=(data,key=day)=>data.together.rows.find(r=>r.kind==="mood"&&r.day===key);
  const data={day,today:day,mood:"疲惫",note:"今天跑了好远",need:"听我说说",rev:0};
  for (const invalid of [{mood:"没有"},{day:"2000-02-31"},{day:"9999-12-31"},{note:"长".repeat(181)},{need:"未知"}])
    await patch({...data,...invalid},400);
  const row=find(await patch(data));
  assert.equal(row.rev,1);
  assert.equal((await b("state")).profiles[alice].mood,"疲惫");
  assert.equal(find(await patch({mood:"平静"})).note,data.note);
  assert.equal(find(await b("state")).need,data.need);
  await patch({...data,id:row.id,rev:1},409);
  const prev="2000-02-29";
  store.run("INSERT INTO together_log VALUES(?,?,?,?,?,?,?,?)",randomUUID(),space,alice,"mood",alice+prev,
    JSON.stringify({day:prev,mood:"想见面"}),now,now);
  const legacy=find(await b("state"),prev);
  const clearedDay="2000-02-28";
  store.run("INSERT INTO together_log VALUES(?,?,?,?,?,?,?,?)",randomUUID(),space,alice,"mood",alice+clearedDay,
    JSON.stringify({day:clearedDay,mood:""}),now,now);
  assert.equal(find(await patch({...data,day:clearedDay}),clearedDay).mood,data.mood);
  const changed=await patch({...data,id:legacy.id,day:prev,mood:"开心"});
  assert.equal(changed.user.mood,"平静");
  assert.equal(find(changed,prev).rev,1);
  assert.equal(find(changed,prev).mood,"开心");
  const remove={...data,id:row.id,rev:2,mood:""};
  assert.equal(find(await patch(remove)),undefined);
  const fresh=find(await patch(data));
  assert.notEqual(fresh.id,row.id);
  await patch({...remove,rev:1},409);
  t.mock.method(Date,"now",()=>now+86400000);
  assert.equal((await b("state")).profiles[alice].mood,"");
  await patch({...data,id:fresh.id,rev:1},409);
  assert.equal(find(await b("state")).note,data.note);
});

test("心情回应只允许对方发送，查看、编辑、撤回按版本和空间隔离",async t=>{
  const {a,b,c,session}=await platform(t),d=session();
  await d("register",{username:"othermoods",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const patch=body=>a("mood",body,200,"PATCH");
  const first=(state,kind)=>state.together.rows.find(r=>r.kind===kind);
  const reply="together/moodreply",seen="together/moodseen";
  const {id,day}=first(await patch({mood:"想你"}),"mood");
  const data={id,rev:0,sourceRev:1,gesture:"陪着你",note:"过会儿给你打电话"};
  await a(reply,data,403);
  await c(reply,data,404);
  await b(reply,{...data,gesture:"其他"},400);
  await b(reply,{...data,sourceRev:0},409);
  const r=first(await b(reply,data),"moodreply");
  await b(reply,data,409);
  assert.equal(r.day,day);
  assert.equal(r.seen,false);
  await b(seen,{id:r.id,rev:1},403);
  await c(seen,{id:r.id,rev:1},404);
  assert.equal(first(await a(seen,{id:r.id,rev:1}),"moodreply").seen,true);
  const edit={...data,replyId:r.id,rev:1,gesture:"抱抱你"};
  assert.equal(first(await b(reply,edit),"moodreply").seen,false);
  await a(seen,{id:r.id,rev:1},409);
  await patch({id,day,rev:1,mood:"开心"});
  await b(reply,{...edit,rev:2},409);
  const remove={...edit,rev:2,sourceRev:2,remove:true};
  await a(reply,remove,403);
  assert.equal(first(await b(reply,remove),"moodreply"),undefined);
  await b(reply,{...data,sourceRev:2});
  await patch({id,rev:2,day,mood:""});
  assert.equal(first(await b("state"),"moodreply"),undefined);
  await b(reply,data,404);
});

test("心情和回应的导出只含自己写的文字，清理资料移除关联记录且不伤及对方心情",async t=>{
  const {a,b}=await platform(t);
  const write=async (user,note)=>(await user("mood",{note,mood:"开心",rev:0},200,"PATCH")).together.rows.find(r=>r.note===note);
  const left=await write(a,"第一份短笺"),right=await write(b,"第二份短笺");
  const reply=(user,id,note)=>user("together/moodreply",{id,note,gesture:"我在听",rev:0,sourceRev:1});
  await reply(a,right.id,"第一份回应");
  await reply(b,left.id,"第二份回应");
  const own=JSON.stringify(await a("privacy/export",{password}));
  assert.ok(own.includes("第一份短笺")&&own.includes("第一份回应"));
  assert.ok(!own.includes("第二份")&&!own.includes(right.id));
  await a("privacy/clear",{password,confirm:"清理资料"});
  const rows=(await b("state")).together.rows;
  assert.deepEqual(rows.map(r=>r.id),[right.id]);
});

function findMemories(model,query,kind="all",day="") {
  const vm=require("node:vm"),{togetherCatalog,pagePath}=require("./catalog");
  const context=vm.createContext({model,togetherCatalog,pagePath,location:{pathname:"/"},setInterval(){}});
  for (const file of ["explore.js","play.js","recall.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,file),"utf8"),context,{filename:file});
  }
  vm.runInContext("state=model",context);
  const rows=context.recallMatches(context.recallEntries(),{query,day,kind});
  return Array.from(rows,r=>({kind:r.kind,id:r.id,photos:Array.from(r.photos,p=>p.id)}));
}

test("找回忆沿真实关联展开五类记录，隐藏下架照片、未完成的约会和未开启的礼物，恢复后保持关联",async t=>{
  const {store,a,b,c,session,alice,vault,admin}=await platform(t);
  const d=session();
  await d("register",{username:"memory4",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const day=(await a("state")).prompt.day;
  const image={challenge:day,image:picture};
  const first=(await a("dailies",{...image,content:"芒果冰"},201)).dailies[0].id;
  const second=(await b("dailies",{...image,content:"两张车票"},201)).dailies[0].id;
  const photos=[first,second];
  await a("dailies",{content:"阳台浇水"},201);
  await a("together/trip",{title:"厦门",day,note:"傍晚的沙坡尾",photos});
  const invite={action:"invite",item:"10",title:"去看日出",place:"码头",day:"2099-06-02",time:"07:00"};
  const {id}=(await a("together/meet",invite)).together.rows.find(r=>r.kind==="meet");
  await b("together/meet",{action:"accept",id,rev:1});
  assert.equal(findMemories(await a("state"),"码头").length,0);
  store.run("UPDATE together_log SET body=json_set(body,'$.slot.start',1,'$.slot.day',?) WHERE id=?",day,id);
  await b("together/meet",{action:"finish",id,rev:2,completeLittle:true});
  await b("together/meetnote",{id,photo:first,content:"桂花香"});
  await a("together/pairlink",{action:"add",day,photos,id});
  const [year,month]=day.split("-").map(Number);
  await a("together/chapter",{year,month,entry:first,rev:0,note:"留下那片海"});
  const before=await a("state");
  const query="厦门 沙坡尾";
  const results=findMemories(before,query);
  assert.deepEqual(results.map(r=>r.kind).sort(),["daily","daily","duet","little","meet","trip"]);
  assert.deepEqual(results.flatMap(r=>r.photos),photos);
  assert.equal(findMemories(before,"桂花香","trip",day).length,1);
  assert.equal(findMemories(before,"芒果冰","all","1900-01-01").length,0);
  assert.equal(findMemories(await c("state"),query).length,0);
  before.together.rows.push({kind:"gift",title:"惊喜暗号"},{kind:"letter",content:"惊喜暗号"});
  assert.equal(findMemories(before,"惊喜暗号").length,0);

  await store.maintenance();
  const dir=fs.mkdtempSync(path.join(tmpdir(),"xiangyu-recall-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  for (const [name,bytes] of vault) {
    const dest=path.join(dir,name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,bytes);
  }
  const target=path.join(dir,"restored.sqlite");
  const file=path.join(dir,store.one("SELECT id FROM snapshots").id);
  assert.equal(restoreArchive(file,dir,target).files,2);
  const restored=openStore(target);
  try {
    const data=restored.state(alice);
    data.together=require("./together").togetherState(restored,data);
    assert.equal(data.dailies.length,3);
    assert.deepEqual(findMemories(data,query),results);
    assert.equal(data.together.rows.find(r=>r.kind==="chapter").entry,first);
    for (const key of photos) assert.equal(restored.picture(restored.member(alice),"photos",key),picture);
  } finally {restored.close();}
  await b("reports",{id:first});
  await admin("admin/reports/"+first,{decision:"remove"},200,"PATCH");
  const after=await b("state");
  assert.equal(findMemories(after,"芒果冰").length,0);
  assert.deepEqual(findMemories(after,"厦门").flatMap(r=>r.photos),[second]);
  assert.equal(after.together.rows.find(r=>r.kind==="chapter").entry,"");
  const completion=after.together.rows.find(r=>r.kind==="hundred").id;
  await b("together/hundred",{index:10,checked:false,completion});
  assert.equal(findMemories(await b("state"),"去看日出","little").length,0);
});

test("个人导出只收录自己的合拍与回忆册修改，替换月精选不转移旁注署名",async t=>{
  const {a,b,store}=await platform(t);
  const day=(await a("state")).prompt.day;
  const [year,month]=day.split("-").map(Number);
  const mine=(await a("dailies",{image:picture,challenge:day},201)).dailies[0].id;
  const other=(await b("dailies",{image:picture,challenge:day},201)).dailies[0].id;
  const note="山路尽头的落日",front={year,title:"海岛假期",style:"sea",cover:other,rev:0};
  await a("together/edition",front);
  await a("together/chapter",{year,month,entry:mine,note,rev:0});
  await b("together/chapter",{year,month,entry:other,note,rev:1});
  await b("together/edition",{...front,title:"落日之后",rev:1});
  const pack=await a("privacy/export",{password});
  assert.deepEqual(pack.duets.map(p=>p.id),[mine]);
  const serialized=JSON.stringify(pack);
  assert.ok(serialized.includes(note)&&!serialized.includes(other)&&!serialized.includes("落日之后"));
  const second=await b("privacy/export",{password});
  const text=JSON.stringify(second);
  assert.ok(!text.includes(mine)&&!text.includes(note));
  assert.ok(second.yearbookContributions.some(r=>r.entry===other));
  assert.ok(second.yearbookContributions.some(r=>r.title==="落日之后"));
  store.run("UPDATE together_log SET body=json_remove(body,'$.writers') WHERE kind='chapter'");
  assert.ok(!JSON.stringify(await a("privacy/export",{password})).includes(note));
  assert.equal((await a("state")).together.rows.find(r=>r.kind==="chapter").note,note);
});

test("互动已读按成员合并，同空间的另一人看不到回执",async t=>{
  const {a,b}=await platform(t),path="together/noticed";
  const receipts=data=>data.together.rows.filter(r=>r.kind==="noticed");
  const [first,second]=[randomUUID()+":123",randomUUID()+":456"];
  await a(path,{ids:[first]});
  assert.deepEqual(receipts(await a(path,{ids:[second,first]}))[0].ids,[second,first]);
  assert.deepEqual(receipts(await b("state")),[]);
  await b(path,{ids:[first]});
  assert.equal(receipts(await a("state")).length,1);
  await a(path,{ids:["not-an-event"]},400);
  await b(path,{ids:Array(61).fill(first)},400);
});
test("小屋的当日便签分开署名，编辑与移除都拒绝旧版本",async t=>{
  const {a,b,alice}=await platform(t),path="together/homenote";
  const day=(await a("state")).prompt.day;
  const notes=data=>data.together.rows.filter(r=>r.kind==="homenote");
  await a(path,{day,note:"窗子开着",rev:0});
  const [first]=notes(await b("state"));
  assert.equal(first.author,alice);
  assert.equal(first.note,"窗子开着");
  await b(path,{day,note:"不会被改",rev:first.rev,id:first.id},409);
  await b(path,{day,note:"我去关",rev:0});
  await a(path,{day,note:"厨房的窗子",rev:first.rev});
  await a(path,{day,note:"",rev:first.rev},409);
  await a(path,{day:"2001-01-01",note:"过去",rev:0},409);
  await a(path,{day,note:"",rev:first.rev+1});
  assert.deepEqual(notes(await b("state")).map(r=>r.note),["我去关"]);
});
test("站长只读验证云快照，能发现丢失和损坏，不泄露内容或改写存档",async t=>{
  const {store,a,admin,vault}=await platform(t),path="admin/verify-archive";
  await a(path,{},403);
  await admin(path,{},404);
  await store.maintenance("archive");
  const {id,at}=store.one("SELECT id,at FROM snapshots WHERE kind='R2'");
  const result=await admin(path,{id:"ignored"});
  assert.deepEqual(Object.keys(result).sort(),["at","bytes","checked"]);
  assert.equal(result.at,at);
  assert.equal(result.bytes,(await (await vault.get(id)).arrayBuffer()).length);
  vault.set(id,Buffer.from("broken"));
  await admin(path,{},409);
  assert.equal(vault.size,1);
  await vault.delete([id]);
  await admin(path,{},404);
  assert.equal(store.one("SELECT id FROM snapshots WHERE kind='R2'").id,id);
});

test("仅已配对的成员可以按授权目录读取音频，支持进度、收藏与到期下架",async t=>{
  const entry={id:"sample",title:"测试条目",artist:"测试",duration:126,expires:new Date(Date.now()+DAY).toISOString()};
  const track="library/lib-sample",song="lib-sample",mock=Buffer.from([1,2,3,4,5]);
  let reads=0;
  const {store,a,b,c,session}=await platform(t,{
    MUSIC_CATALOG:JSON.stringify([entry,{...entry,id:"../other"},{...entry,id:"old",expires:"2001-01-01T00:00:00Z"}]),
    LICENSED_MUSIC:{
      async head(path) {
        assert.equal(path,"catalog/sample.mp3");
        reads++;
        return {size:mock.length,httpMetadata:{contentType:"audio/mpeg"},etag:"demo"};
      },
      async get(path,{range,onlyIf}) {
        assert.equal(path,"catalog/sample.mp3");
        assert.equal(onlyIf.etagMatches,"demo");
        return {body:range?mock.subarray(range.offset,range.offset+range.length):mock};
      }
    }
  });
  const library=(await a("state")).together.library;
  assert.equal(library.length,1);
  assert.equal(library[0].track,"/api/"+track);
  await session()(track,null,401);
  await c(track,null,403);
  await b("library/lib-old",null,404);
  assert.equal(reads,0);
  assert.deepEqual(await a(track),mock);
  assert.deepEqual(await b(track,null,206,"GET","bytes=1-3"),mock.subarray(1,4));
  assert.deepEqual(await b(track,null,206,"GET","bytes=-2"),mock.subarray(3));
  await a(track,null,416,"GET","bytes=12-");
  await a("together/songlike",{id:song,liked:true});
  await b("together/songnote",{id:song,content:"留言"});
  const room=(await a("together/listen",{song,playing:true,position:9,rev:0})).together.radio;
  assert.equal(room.song,song);
  assert.deepEqual((await b("state")).together.radio,room);
  assert.equal((await a("state")).together.rows.find(r=>r.song===song&&r.kind==="songnote").content,"留言");
  store.library.get(song).expires=Date.now()-1;
  await a(track,null,404);
  await b("together/listen",{song,playing:true,position:0,rev:room.rev},404);
  const end=(await a("state")).together;
  assert.equal(end.library,undefined);
  assert.equal(end.rows.some(r=>r.song===song),false);
});

test("双人共选只接受同一空间的有效点子，只有对方可选，同一组最多生成一张约会票",async t=>{
  const {a,b,c,session,alice}=await platform(t);
  const d=session();
  await d("register",{username:"fourth",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const path="together/datechoice";
  const idea=async user=>(await user("together/dateidea",{title:"散步",detail:"去公园",cost:0,place:"户外",minutes:20})).together.rows.find(r=>r.kind==="dateidea");
  const mine=await idea(a),other=await idea(c);
  const send=ideas=>({action:"send",ideas});
  const group=data=>data.together.rows.find(r=>r.kind==="datechoice");
  for (const invalid of [[],["books"],["books","books"],["cloud","books","sunset","cinema"]])
    await a(path,send(invalid),400);
  await a(path,send([other.id,"books"]),404);
  const {id,rev}=group(await a(path,send(["books","cloud",mine.id])));
  await b(path,send(["books","cloud"]),409);
  await a("together/dropidea",{id:mine.id},409);
  const pick={id,rev,action:"pick",idea:mine.id};
  await a(path,pick,403);
  await c(path,pick,404);
  await b(path,{...pick,idea:"cinema"},400);
  const chosen=group(await b(path,pick));
  assert.equal(chosen.choice,mine.id);
  await b(path,pick,409);
  await a(path,{action:"close",id,rev},409);
  const invite={action:"invite",title:mine.title,day:"2099-01-01",time:"19:00",place:"公园",choiceId:id,choiceRev:chosen.rev};
  await b("together/meet",{...invite,title:"改标题"},400);
  const issued=await a("together/meet",invite);
  const ticket=issued.together.rows.find(r=>r.kind==="meet");
  assert.equal(group(issued).ticket,ticket.id);
  await b("together/meet",invite,409);
  const accept=await b("together/meet",{action:"accept",id:ticket.id,rev:ticket.rev});
  const saved=accept.together.rows.find(r=>r.kind==="meet");
  assert.notEqual(saved.lastActor,alice);
  assert.equal(saved.lastAction,"accept");
  await a("together/dropidea",{id:mine.id});
  const next=group(await b(path,send(["books","cloud"])));
  assert.equal(group(await a(path,{action:"close",id:next.id,rev:next.rev})).status,"closed");
});

test("只有拆开后的信和礼物可从两人的回忆中搜索",async t=>{
  const {a,b}=await platform(t);
  const day=(await a("state")).prompt.day;
  const letter=(await a("together/letter",{delivery:"now",title:"神秘信",paper:"peach",blind:true,content:"月光下的贝壳"}))
    .together.rows.find(r=>r.kind==="letter");
  const gift=(await b("together/gift",{day,title:"神秘礼物",content:"黄昏的风铃",wrap:"sea"}))
    .together.rows.find(r=>r.kind==="gift");
  for (const member of [a,b]) {
    assert.equal(findMemories(await member("state"),"贝壳").length,0);
    assert.equal(findMemories(await member("state"),"风铃").length,0);
  }
  await b("together/openletter",{id:letter.id});
  await a("together/unwrap",{id:gift.id});
  for (const member of [a,b]) {
    assert.equal(findMemories(await member("state"),"贝壳","letter")[0].id,letter.id);
    assert.equal(findMemories(await member("state"),"风铃","gift")[0].id,gift.id);
  }
});

test("月精选按手选顺序保存照片，拒绝跨空间和跨月，更新文字不改变选图",async t=>{
  const {a,b,c,session}=await platform(t),d=session();
  await d("register",{username:"anotheralbum",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const photo=async user=>(await user("dailies",{image:picture,content:"一张照片"},201)).dailies[0].id;
  const mine=await photo(a),other=await photo(b),foreign=await photo(c);
  const plain=(await a("dailies",{content:"只有文字"},201)).dailies[0].id;
  const [year,month]=(await a("state")).prompt.day.split("-").map(Number);
  const path="together/chapter",draft={year,month,note:"回家",entry:"",rev:0};
  for(const picks of [[foreign],[mine,mine],[plain],[mine,other,mine,other],"bad"])
    await a(path,{...draft,picks},400);
  await a(path,{...draft,picks:[mine],month:month%12+1},400);
  const selected=[other,mine];
  await a(path,{...draft,picks:selected});
  const updated=await b(path,{...draft,rev:1,note:"下次再来"});
  assert.deepEqual(updated.together.rows.find(r=>r.kind==="chapter").picks,selected);
  const pack=await a("privacy/export",{password});
  assert.deepEqual(pack.activities.find(r=>r.kind==="chapter").picks,[mine]);
  assert.ok(!JSON.stringify(pack).includes(other));
  await b(path,{...draft,rev:1,picks:[]},409);
  const last=await b(path,{...draft,rev:2,picks:[]});
  assert.deepEqual(last.together.rows.find(r=>r.kind==="chapter").picks,[]);
});

test("四季双猫装扮按个人保存，切换封面不改动对方的主题",async t=>{
  const {a,b}=await platform(t);
  const original=(await b("state")).user;
  for(const decor of ["catSpring","catSummer","catAutumn","catWinter","seasons"]) {
    const me=await a("appearance",{decor,theme:"ocean"},200,"PATCH");
    assert.equal(me.user.appearance.decor,decor);
    assert.equal((await a("state")).user.appearance.decor,decor);
  }
  const other=(await b("state")).user;
  assert.equal(other.appearance.decor,original.appearance.decor);
  assert.equal(other.theme,original.theme);
  await a("appearance",{decor:"catInvalid"},400,"PATCH");
});

test("冰箱便签回复仅限对方，拒绝过期便签、旧回复与跨空间访问，删除原文清理回复",async t=>{
  const {a,b,c,session}=await platform(t),d=session();
  await d("register",{username:"anotherhouse",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const note="together/homenote",answer="together/homereply",day=(await a("state")).prompt.day;
  const first=(await a(note,{day,note:"给你留的西瓜",rev:0})).together.rows.find(r=>r.kind==="homenote");
  const reply=state=>state.together.rows.find(r=>r.kind==="homereply");
  const body={id:first.id,sourceRev:first.rev,rev:0,note:"谢谢，我到家了"};
  await a(answer,body,403);
  await c(answer,body,404);
  await b(answer,{...body,note:""},400);
  await b(answer,{...body,note:"啊".repeat(121)},400);
  const sent=reply(await b(answer,body));
  assert.equal(sent.note,body.note);
  await b(answer,body,409);
  assert.equal(reply(await a("state")).entry,first.id);
  const own=JSON.stringify(await a("privacy/export",{password}));
  const other=JSON.stringify(await b("privacy/export",{password}));
  assert.ok(own.includes("留的西瓜")&&!own.includes("我到家了"));
  assert.ok(other.includes("我到家了")&&!other.includes("留的西瓜"));
  await a(note,{day,note:"换成了桃子",rev:first.rev});
  const edit={...body,rev:sent.rev,replyId:sent.id,note:"收到啦"};
  await b(answer,edit,409);
  const next=reply(await b(answer,{...edit,sourceRev:2}));
  assert.equal(next.note,"收到啦");
  await b(answer,{...edit,sourceRev:2,remove:true},409);
  assert.equal(reply(await b(answer,{...edit,sourceRev:2,rev:next.rev,remove:true})),undefined);
  await b(answer,{...body,sourceRev:2});
  await a(note,{day,note:"",rev:2});
  assert.equal(reply(await b("state")),undefined);
  await b(answer,body,404);
});

test("心愿讨论有独立署名，按版本删除自己的话，个人导出隔离，回收恢复保留讨论",async t=>{
  const {a,b,c,bob,session}=await platform(t),d=session();
  await d("register",{username:"anotherplan",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const {id}= (await a("wishes",{content:"搭一次渡轮"},201)).wishes[0];
  const change=async(user,rev,action,fields={},status=200)=>(await user("wishes/"+id,{rev,action,...fields},status,"PATCH")).wishes?.[0];
  const mine={note:"我选周五"},theirs={note:"我来买票"};
  await c("wishes/"+id,{action:"comment",rev:1,...mine},404,"PATCH");
  await change(a,1,"comment",{note:" "},400);
  await change(a,1,"comment",{note:"字".repeat(241)},400);
  const first=await change(a,1,"comment",mine);
  const comment=first.plan.comments[0].id;
  await change(b,1,"comment",theirs,409);
  await change(b,2,"removeComment",{comment},403);
  await change(b,2,"comment",theirs);
  const owner=JSON.stringify(await a("privacy/export",{password})),partner=JSON.stringify(await b("privacy/export",{password}));
  assert.ok(owner.includes(mine.note)&&!owner.includes(theirs.note));
  assert.ok(partner.includes(theirs.note)&&!partner.includes(mine.note));
  const remaining=await change(a,3,"removeComment",{comment});
  assert.equal(remaining.plan.comments.length,1);
  const picked=await change(b,4,"pick",{picked:true});
  assert.ok(picked.plan.pickedAt[bob]>0);
  const setup=await change(a,5,"addStep",{owner:bob,title:"看时刻表"});
  const step=setup.plan.steps[0];
  assert.ok(step.assignedAt>0);
  const checked=await change(b,6,"checkStep",{step:step.id,checked:true});
  assert.ok(checked.plan.steps[0].checkedAt>0);
  await change(a,7,"trash");
  const restored=(await a("privacy/restore",{id})).wishes.find(w=>w.id===id);
  assert.equal(restored.plan.comments[0].note,theirs.note);
});

test("一日封面撤回后释放当天名额和照片占用，重约不再使用旧文件",async t=>{
  const {a,b,store,space}=await platform(t);
  const data={format:"cover",at:Date.now()+DAY,image:picture,note:"一起去看海"};
  const book=async()=> (await a("together/surprise",data)).together.rows.find(r=>r.kind==="surprise");
  const first=await book();
  assert.equal(first.sealed,true);
  const original=store.one("SELECT image FROM reveal_files WHERE id=?",first.id).image;
  await a("together/surprise",data,409);
  await b("together/cancelreveal",{id:first.id},403);
  assert.equal(usage(store,space).used,png.length);
  await a("together/cancelreveal",{id:first.id});
  assert.equal(usage(store,space).used,0);
  assert.equal(store.one("SELECT count(*) AS n FROM reveal_files WHERE id=?",first.id).n,0);
  assert.ok(store.one("SELECT 1 FROM media_cleanup WHERE ref=?",original));
  const next=await book();
  assert.notEqual(next.id,first.id);
  assert.notEqual(store.one("SELECT image FROM reveal_files WHERE id=?",next.id).image,original);
  await a("together/cancelreveal",{id:first.id},404);
  assert.equal(usage(store,space).used,png.length);
  assert.ok(!(await b("state")).together.rows.some(r=>r.kind==="surprise"));
});

test("定时照片在两端不可提前读取，准时开放给原空间，回应与导出按作者隔离",async t=>{
  const {a,b,c,session,store,space}=await platform(t),d=session();
  await d("register",{username:"secondhouse",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const at=Date.now()+3600000,note="只在日出后打开";
  const shared=(data,kind)=>data.together.rows.find(r=>r.kind===kind);
  await a("together/surprise",{at:Date.now()-1,format:"note",note},400);
  await a("together/surprise",{at,format:"photo",note},400);
  const sent=await a("together/surprise",{at,format:"photo",note,image:picture});
  const row=shared(sent,"surprise"),url="reveals/"+row.id;
  assert.equal(row.sealed,true);
  assert.equal(row.note,undefined);
  assert.equal(shared(await b("state"),"surprise"),undefined);
  assert.equal(usage(store,space).used,png.length);
  for(const user of [a,b,c]){
    await user(url,null,404);
    const exported=JSON.stringify(await user("privacy/export",{password}));
    assert.ok(!exported.includes(note)&&!exported.includes(row.id));
  }
  await b("together/surprisereply",{id:row.id,note:"抢先"},404);
  store.run("UPDATE together_log SET body=json_set(body,'$.at',?) WHERE id=?",Date.now()-1,row.id);
  assert.equal(shared(await b("state"),"surprise").note,note);
  assert.deepEqual(await b(url),png);
  await c(url,null,404);
  await a("together/cancelreveal",{id:row.id},409);
  await a("together/surprisereply",{id:row.id,note:"自答"},403);
  await c("together/surprisereply",{id:row.id,note:"跨空间"},404);
  const reply={id:row.id,note:"等你回来一起看海"};
  await b("together/surprisereply",reply);
  await b("together/surprisereply",reply,409);
  assert.equal(shared(await a("state"),"surprisereply").note,reply.note);
  const own=JSON.stringify(await a("privacy/export",{password}));
  const theirs=JSON.stringify(await b("privacy/export",{password}));
  assert.ok(own.includes(note)&&!own.includes(reply.note));
  assert.ok(theirs.includes(reply.note)&&!theirs.includes(note));
});

test("免打扰支持跨午夜时段和可选反馈，仅自己的账号能读取",async t=>{
  const {a,b}=await platform(t);
  const args={rev:0,muted:[],start:"23:00",end:"08:00",pulse:true};
  await a("together/quietprefs",{...args,start:"25:00"},400);
  await a("together/quietprefs",{...args,end:""},400);
  await a("together/quietprefs",args);
  assert.ok((await a("state")).together.rows.find(r=>r.kind==="quietprefs").pulse);
  assert.ok(!(await b("state")).together.rows.some(r=>r.kind==="quietprefs"));
});

test("纪念页按来源和年份分开，生日兼容闰日，失效日常不能触发揭晓",async t=>{
  const {a,b,alice,bob,store}=await platform(t);
  for (const member of [a,b]) await member("profile",{name:"阿青",birthday:"2000-02-29"},200,"PATCH");
  const entry=(await a("dailies",{content:"世界的尽头"},201)).dailies[0].id;
  const other=(await b("dailies",{content:"沿路的小店"},201)).dailies[0].id;
  const form={format:"moment",day:"2027-02-28",label:"阿青的生日",entry,event:"birthday:"+alice};
  const path="together/pairpage";
  await a(path,{...form,day:"2027-03-01"},409);
  const {id}=(await a(path,form)).together.rows.find(r=>r.kind==="pairpage");
  await b(path,{...form,entry:other},409);
  await a(path,{...form,day:"2028-02-29"});
  await a(path,{...form,event:"birthday:"+bob});
  const event=(await b("together/event",{title:form.label,day:form.day,annual:false,lead:0})).together.rows.find(r=>r.kind==="event");
  await a(path,{...form,event:event.id,day:"2028-02-28"},409);
  const pages=(await a(path,{...form,event:event.id})).together.rows.filter(r=>r.kind==="pairpage");
  assert.equal(pages.length,4);
  store.run("DELETE FROM entries WHERE id=?",entry);
  await b("together/pairleaf",{id,entry:other},409);
  await a("together/unsealwithdraw",{id});
  await b(path,{...form,entry:other});
});

test("双人页对双方隐藏选择，拒绝自己代写、跨空间提交和提前珍藏，只有本人能导出自己的寄语",async t=>{
  const {a,b,c,session}=await platform(t),d=session();
  await d("register",{username:"booktester",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const first=(await a("dailies",{content:"灯塔"},201)).dailies[0].id;
  const second=(await b("dailies",{content:"海边"},201)).dailies[0].id;
  const foreign=(await c("dailies",{content:"独立空间"},201)).dailies[0].id;
  const form={format:"moment",day:"2027-04-02",label:"相遇纪念日",entry:first,note:"甲的寄语"};
  const page=data=>data.together.rows.find(r=>r.kind==="pairpage");
  await a("together/pairpage",{...form,entry:foreign},404);
  const {id}=page(await a("together/pairpage",form));
  assert.ok(!JSON.stringify(await a("privacy/export",{password})).includes("甲的寄语"));
  const row=page(await b("state"));
  assert.ok(row.sealed&&!row.note&&!row.entry);
  await b("together/pairpage",{...form,entry:second},409);
  const reply={id,entry:second,note:"乙的寄语"};
  await a("together/pairleaf",reply,403);
  await c("together/pairleaf",reply,404);
  await b("together/kept",{id,save:true},409);
  await b("together/pairleaf",reply);
  await b("together/pairleaf",reply,409);
  await a("together/unsealwithdraw",{id},409);
  assert.ok(page(await a("together/kept",{id,save:true})).kept);
  assert.ok(!page(await b("state")).kept);
  for (const [who,mine,other] of [[a,"甲","乙"],[b,"乙","甲"]]) {
    const pack=JSON.stringify(await who("privacy/export",{password}));
    assert.ok(pack.includes(mine+"的寄语")&&!pack.includes(other+"的寄语"));
  }
});
test("小屋墙面核对照片、共享版本与纪念品，花园双方每日各照料一次",async t=>{
  const {a,b,c,session,store}=await platform(t),d=session();
  await d("register",{username:"gallerytester",password},201);
  await c("join",{code:(await d("invites",{})).invite.code});
  const mine=(await a("dailies",{image:picture},201)).dailies[0].id;
  const foreign=(await c("dailies",{image:picture},201)).dailies[0].id;
  const path="together/gallerywall",wall={photos:[mine],style:"oak",rev:0};
  await b(path,{...wall,photos:[foreign]},404);
  await b(path,wall);
  await a(path,wall,409);
  const seed=(await a("together/gardenseed",{species:"柠檬",name:"小柠"})).together.rows.find(r=>r.kind==="gardenseed");
  const water="together/gardenwater";
  await c(water,{id:seed.id},404);
  await b(water,{id:seed.id});
  await b(water,{id:seed.id},409);
  await a(water,{id:seed.id});
  await b("together/gardenseed",{species:"薄荷",name:"薄荷"},409);
  assert.equal(store.one("SELECT count(*) AS n FROM together_log WHERE kind='gardenwater'").n,2);
});
test("只有在同一场景且双方未隐藏时才返回共处状态",async t=>{
  const {a,b}=await platform(t);
  const x={tab:randomUUID(),scene:"room"},y={tab:randomUUID(),scene:"companion"};
  assert.equal((await a("live",x)).together,false);
  assert.equal((await b("live",y)).together,false);
  y.scene="room";
  assert.equal((await b("live",y)).together,true);
  assert.equal((await a("live",x)).together,true);
  await b("appearance",{visible:false},200,"PATCH");
  assert.equal((await a("live",x)).together,false);
  assert.ok(!(await b("live",y)).together);
});
