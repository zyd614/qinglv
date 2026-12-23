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
async function platform(t) {
  const store=openStore(":memory:");
  t.after(store.close);
  const media=store.media=new Bucket(),vault=store.vault=new Bucket();
  store.maintenance=maintenance(store);
  const api=createApi(store,{ADMIN_PASSWORD:password});
  function session() {
    let cookie="";
    return async(route,body,status=200,method=body?"POST":"GET")=>{
      const res=await api({method,headers:{cookie,"content-type":"application/json"},
        body:body?[Buffer.from(JSON.stringify(body))]:[]},"/api/"+route,"local");
      assert.equal(res.status,status,route+" "+res.status);
      if (res.headers.get("set-cookie")) cookie=res.headers.get("set-cookie").split(";")[0];
      if (res.headers.get("content-type").startsWith("image/")) return Buffer.from(await res.arrayBuffer());
      return res.json();
    };
  }
  const [a,b,c,admin]=[session(),session(),session(),session()];
  const aa=await a("register",{username:"alice",password},201);
  const bb=await b("register",{username:"bob",password},201);
  await c("register",{username:"third",password},201);
  await admin("login",{username:"admin",password});
  const {space}=await b("join",{code:(await a("invites",{})).invite.code});
  return {store,media,vault,a,b,c,admin,space:space.id,alice:aa.user.id,bob:bb.user.id};
}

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
