const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const { createServer } = require("./server");

const password = randomUUID();
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=";

async function site(t, options={}) {
  const server = createServer({ DB_FILE: ":memory:", ADMIN_USERNAME: "owner", ADMIN_PASSWORD: password, ...options });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/`;
  return function client() {
    let cookie = "";
    async function request(route, method = "GET", data, status = 200, headers={}) {
      const result = await fetch(url + route, { method, headers: { cookie, "content-type": "application/json", ...headers },
        body: data && JSON.stringify(data) });
      if (result.headers.has("set-cookie")) cookie = result.headers.get("set-cookie").split(";")[0];
      if (Array.isArray(status)) {
        assert.ok(status.includes(result.status));
        return result.status;
      }
      assert.equal(result.status, status, `${method} ${route} returned ${result.status}`);
      if (result.headers.get("content-type").startsWith("image/")) return result.arrayBuffer();
      return result.json();
    }
    return {
      request,
      signup: (username, gender = "保密") => request("register", "POST", { username, password, gender, name: "测试" }, 201),
      post: (route, body = {}, status) => request(route, "POST", body, status),
      patch: (route, body, status) => request(route, "PATCH", body, status),
      get: (route = "state", status) => request(route, "GET", undefined, status),
      del: (route, status) => request(route, "DELETE", undefined, status),
    };
  };
}

test("注册、重复账号、个人资料、主题以及重新登录", async t => {
  const make = await site(t);
  const a = make();
  await a.get("state", 401);
  await a.post("register", { username: "user", password: "short" }, 400);
  await a.post("register", { username: "OWNER", password }, 409);
  const { user } = await a.signup("Mei", "女");
  assert.equal(user.theme, "rose");
  assert.equal(user.role, "member");
  await make().post("register", { username: " mei ", password }, 409);
  await a.patch("profile", { name: "花花", gender: "男", image: png, birthday: "2001-02-29" }, 400);
  const next = await a.patch("profile", { name: "花花", gender: "男", image: png, birthday: "2000-02-29" });
  assert.equal(next.user.theme,"ocean");
  await a.patch("profile",{ theme:"lilac", background:"lines" });
  await a.post("logout");
  await a.get("state",401);
  await a.post("login",{username:"mei",password:"wrong"},401);
  await a.post("login",{password},401);
  const after = await a.post("login",{username:"Mei",password});
  assert.equal(after.user.name,"花花");
  assert.equal(after.user.id,user.id);
  assert.equal(after.user.theme,"lilac");
  assert.equal(after.user.background,"lines");
  assert.equal(after.user.birthday,"2000-02-29");
  assert.equal(after.user.password_hash,undefined);
  assert.ok((await a.get("avatars/"+user.id)).byteLength);
});

test("邀请码轮换、禁止自配对、并发加入时只能有一人成功", async t => {
  const make = await site(t);
  const [a,b,c,d] = [make(),make(),make(),make()];
  await Promise.all([a.signup("AA"),b.signup("BB"),c.signup("CC"),d.signup("DD")]);
  await a.post("messages",{content:"未配对"},403);
  const old = (await a.post("invites")).invite.code;
  const code = (await a.post("invites")).invite.code;
  const bCode = (await b.post("invites")).invite.code;
  const cCode = (await c.post("invites")).invite.code;
  await b.post("join",{code:old},400);
  await a.post("join",{code},400);
  const results = await Promise.all([b,c].map(client => client.post("join",{code},[200,400])));
  assert.deepEqual(results.sort(),[200,400]);
  const members = await Promise.all([b.get(),c.get()]);
  assert.equal(members.filter(x=>x.space).length,1);
  const pair = await a.get();
  assert.equal(Object.keys(pair.profiles).length,2);
  await d.post("join",{code},400);
  await d.post("join",{code:members[0].space?bCode:cCode},400);
  await a.post("invites",{},409);
  await a.post("join",{code},409);
});

test("两对情侣分别共享内容，图片、留言、心愿与个人资料相互隔离", async t => {
  const make = await site(t);
  const [a,b,c,d] = [make(),make(),make(),make()];
  await Promise.all([a.signup("aa","女"),b.signup("bb","女"),c.signup("cc","男"),d.signup("dd")]);
  await b.post("join",{code:(await a.post("invites")).invite.code.toLowerCase()});
  await d.post("join",{code:(await c.post("invites")).invite.code});
  const own = (await a.patch("profile",{image:png, name:"自定义昵称"})).user;
  await a.patch("mood",{mood:"平静"});
  await a.patch("anniversary",{since:"2020-03-14"});
  await a.post("dailies",{content:"私密日常",image:png},201);
  await a.post("messages",{content:"私密留言"},201);
  await a.post("wishes",{content:"旅行"},201);
  const pair = await b.get();
  const other = await d.get();
  assert.notEqual(pair.space.id,other.space.id);
  assert.equal(pair.space.since,"2020-03-14");
  assert.equal(pair.profiles[own.id].mood,"平静");
  assert.equal(pair.profiles[own.id].name,"自定义昵称");
  assert.equal(pair.profiles[own.id].email,undefined);
  assert.equal(pair.profiles[own.id].username,undefined);
  assert.equal(pair.messages[0].content,"私密留言");
  assert.equal(other.profiles[own.id],undefined);
  for (const key of ["messages","dailies","wishes"]) assert.equal(other[key].length,0);
  const photo = "photos/"+pair.dailies[0].id;
  const wish = "wishes/"+pair.wishes[0].id;
  assert.ok((await b.get(photo)).byteLength);
  assert.ok((await b.get("avatars/"+own.id)).byteLength);
  await c.get(photo,404);
  await d.get("avatars/"+own.id,404);
  await d.patch(wish,{completed:true},404);
  await d.del(wish,404);
  await d.post("reports",{id:pair.dailies[0].id},404);
  await b.patch(wish,{completed:true});
  assert.equal((await a.get()).wishes[0].completed,true);
  await a.del(wish);
  assert.equal((await b.get()).wishes.length,0);
  await b.del("messages/"+pair.messages[0].id,403);
  await a.del("dailies/"+pair.dailies[0].id,403);
});

test("平台只接收被反馈的内容，管理员可审核、停用账号和恢复访问", async t => {
  const make = await site(t);
  const admin = make(), a = make(), b = make();
  await admin.post("login",{username:"owner",password});
  const { user } = await a.signup("用户甲");
  await b.signup("用户乙");
  await b.post("join",{code:(await a.post("invites")).invite.code});
  await a.post("messages",{content:"未反馈的内容"},201);
  const { dailies } = await a.post("dailies",{content:"申请删除",image:png},201);
  const id = dailies[0].id;
  const initial = await admin.get();
  assert.equal(initial.users.length,2);
  assert.equal(initial.spaces.length,1);
  assert.equal(initial.reports.length,0);
  assert.equal(initial.messages,undefined);
  await admin.get("photos/"+id,404);
  await a.patch("admin/users/"+user.id,{disabled:true},403);
  await b.post("reports",{id});
  const overview = await admin.get();
  assert.equal(overview.reports.length,1);
  assert.equal(overview.reports[0].content,"申请删除");
  assert.ok((await admin.get("photos/"+id)).byteLength);
  await admin.patch("admin/reports/"+id,{decision:"remove"});
  assert.equal((await b.get()).dailies.length,0);
  assert.equal((await b.get()).messages.length,1);
  await admin.patch("admin/users/"+user.id,{disabled:true});
  await a.get("state",401);
  await a.post("login",{username:"用户甲",password},403);
  await admin.patch("admin/users/"+user.id,{disabled:false});
  assert.equal((await a.post("login",{username:"用户甲",password})).messages.length,1);
});

test("今日一问按北京时间更新，同一人每天只回答一次，星标仅自己可见", async t => {
  const { today } = require("./questions");
  const make = await site(t);
  const a = make(), b = make(), c = make(), d = make();
  await Promise.all([a.signup("甲甲"), b.signup("乙乙"), c.signup("丙丙"), d.signup("丁丁")]);
  const paired = await b.post("join",{code:(await a.post("invites")).invite.code});
  await c.post("join",{code:(await d.post("invites")).invite.code});
  assert.equal(today(paired.space, Date.parse("2026-12-18T15:59:59Z")).day,"2026-12-18");
  assert.equal(today(paired.space, Date.parse("2026-12-18T16:00:00Z")).day,"2026-12-19");
  const {day,question} = paired.prompt;
  assert.equal((await a.get()).prompt.question,question);
  await b.post("messages",{answerDay:"2000-01-01",content:"已过期"},409);
  const { messages } = await b.post("messages",{answerDay:day,content:"我的回答"},201);
  assert.equal(messages[0].question,question);
  await b.post("messages",{answerDay:day,content:"重复作答"},409);
  await a.post("messages",{answerDay:day,content:"另一份回答"},201);
  const id = messages[0].id;
  await a.patch("star",{id,starred:true});
  assert.ok((await a.get()).messages.find(m=>m.id===id).starred);
  assert.ok(!(await b.get()).messages.find(m=>m.id===id).starred);
  assert.equal((await a.get()).messages.length,2);
  assert.equal((await c.get()).messages.length,0);
  await c.patch("star",{id,starred:true},404);
  await a.patch("star",{id,starred:false});
  assert.ok(!(await a.get()).messages.find(m=>m.id===id).starred);
  const photo = (await b.post("dailies",{content:"相册",image:png},201)).dailies[0];
  assert.ok((await a.patch("star",{id:photo.id,starred:true})).dailies[0].starred);
  assert.equal((await b.get()).dailies[0].starred,false);
});

test("心愿的计划日期、分类、完成时间和编辑权限", async t => {
  const make = await site(t);
  const a = make(), b = make(), c = make(), d = make();
  await Promise.all([a.signup("AA"),b.signup("BB"),c.signup("CC"),d.signup("DD")]);
  await b.post("join",{code:(await a.post("invites")).invite.code});
  await c.post("join",{code:(await d.post("invites")).invite.code});
  await a.post("wishes",{content:"错误日期",due:"2030-02-30"},400);
  const after = await a.post("wishes",{content:"去海边",category:"旅行",due:"2030-01-03"},201);
  assert.equal(after.wishes.length,1);
  const route = "wishes/"+after.wishes[0].id;
  await c.patch(route,{content:"其他空间",category:"日常"},404);
  await a.patch(route,{content:"错误分类",category:"unknown"},400);
  assert.equal((await a.get()).wishes[0].content,"去海边");
  const result = await b.patch(route,{content:"坐车去海边",category:"约会",due:"2030-05-20"});
  assert.equal(result.wishes[0].due,"2030-05-20");
  assert.equal(result.wishes[0].category,"约会");
  await a.patch(route,{completed:true});
  const {wishes} = await b.get();
  assert.ok(wishes[0].finished);
  assert.equal(wishes[0].category,"约会");
  assert.equal((await b.patch(route,{completed:false})).wishes[0].finished,null);
  assert.equal((await a.del(route)).wishes.length,0);
});

test("邮件验证码在服务重新初始化后仍能验证，消息正文不进入提醒邮件",async t=>{
  const { notifications } = require("./notifications");
  const { openStore } = require("./local-sql");
  const store = openStore(":memory:");
  t.after(store.close);
  const inbox = [];
  const send = async (to, subject, body) => { inbox.push({to,subject,body}); };
  for (const id of ["aa","bb"]) store.run(
    "INSERT INTO users(id,username,password_hash,name,gender,avatar,theme,created_at) VALUES(?,?,?,?,?,?,?,?)",
    id,id,randomUUID(),id,"保密",id,"sage",Date.now());
  store.invite("aa");
  store.join("bb",store.state("aa").invite.code);
  await notifications({},store,send).verify("aa","sample@example.com");
  const code = inbox[0].body.match(/\d{6}/)[0];
  const handler = notifications({},store,send);
  await assert.rejects(handler.verify("aa","other@example.com",code),{status:400});
  await handler.verify("aa","sample@example.com",code);
  await assert.rejects(handler.verify("aa","sample@example.com",code),{status:400});
  handler.notify(store.member("bb"));
  assert.equal(inbox[1].to,"sample@example.com");
  assert.equal(inbox[1].body,"你的另一半给你留了一句话，登录相遇查看。");
  handler.disable("aa");
  handler.notify(store.member("bb"));
  assert.equal(inbox.length,2);
});

test("审核员只能审核单条举报，运营管理员不能授权或修改站点；撤销后旧会话失效",async t=>{
  const make=await site(t);
  const owner=make(), reviewer=make(), manager=make(), member=make();
  const r=(await reviewer.signup("审查员")).user;
  const m=(await manager.signup("运营人员")).user;
  const u=(await member.signup("普通账号")).user;
  await owner.post("login",{username:"owner",password});
  await member.get("admin/state",403);
  await owner.patch("admin/roles/"+r.id,{tier:"reviewer"});
  await owner.patch("admin/roles/"+m.id,{tier:"manager"});
  await reviewer.get("state",401);
  assert.equal((await reviewer.post("login",{username:"审查员",password})).staff,"reviewer");
  const limited=await reviewer.get("admin/state");
  assert.deepEqual(Object.keys(limited).sort(),["moderation","reports","user"]);
  await reviewer.patch("admin/users/"+u.id,{disabled:true},403);
  await reviewer.post("admin/notices",{},403);
  await manager.post("login",{username:"运营人员",password});
  const ops=await manager.get("admin/state");
  assert.equal(ops.users.length,3);
  assert.equal(ops.audit,undefined);
  assert.equal(ops.settings,undefined);
  await manager.patch("admin/settings",{ranking:true},403);
  await manager.patch("admin/roles/"+u.id,{tier:"reviewer"},403);
  await manager.patch("admin/users/"+r.id,{disabled:true},403);
  await manager.patch("admin/users/"+u.id,{name:"新昵称"});
  assert.equal((await member.get()).user.name,"新昵称");
  await owner.patch("admin/roles/"+r.id,{tier:"member"});
  await reviewer.get("admin/state",401);
  await reviewer.post("login",{username:"审查员",password});
  await reviewer.get("admin/state",403);
  await owner.patch("admin/users/"+u.id,{action:"logout"});
  await member.get("state",401);
});

test("站点开关、图片与默认主题、公告、反馈回复和指定日期的每日问题",async t=>{
  const make=await site(t);
  const owner=make(), a=make(), b=make();
  await owner.post("login",{username:"owner",password});
  await owner.patch("admin/settings",{registration:false,logo:png,theme:"ocean",inviteHours:6,title:"逢时"});
  await a.post("register",{username:"新人",password},403);
  assert.equal((await a.get("site")).title,"逢时");
  assert.ok((await a.get("branding/logo")).byteLength);
  await owner.patch("admin/settings",{registration:true});
  assert.equal((await a.signup("第一位","女")).user.theme,"ocean");
  await b.signup("第二位");
  const invite=(await a.post("invites")).invite;
  assert.ok(Math.abs(invite.expires-Date.now()-21600000)<3000);
  const {prompt}=await b.post("join",{code:invite.code});
  const note={kind:"节日",title:"问候",body:"今天快乐",published:false};
  const draft=(await owner.post("admin/notices",note)).notices[0];
  assert.equal((await a.get()).notices.length,0);
  await owner.patch("admin/notices/"+draft.id,{...note,published:true});
  assert.equal((await b.get()).festival,"问候");
  await owner.del("admin/notices/"+draft.id);
  assert.equal((await b.get()).notices.length,0);
  const ticket=(await a.post("tickets",{body:"请问如何操作？"})).tickets[0];
  assert.ok(ticket);
  assert.equal((await b.get()).tickets.length,0);
  const tid=(await owner.get()).tickets[0].id;
  await owner.patch("admin/tickets/"+tid,{reply:"已收到"});
  assert.equal((await a.get()).tickets[0].reply,"已收到");
  const question={body:"今天的午饭吃了什么？",enabled:true,scheduled:prompt.day};
  const saved=await owner.post("admin/questions",question);
  assert.equal((await a.get()).prompt.question,question.body);
  await a.post("messages",{content:"面条",answerDay:prompt.day},201);
  await owner.del("admin/questions/"+saved.questions[0].id);
  assert.equal((await b.get()).prompt.question,question.body);
  await owner.patch("admin/settings",{maintenance:true});
  await b.get("state",401);
  assert.equal((await owner.get()).settings.maintenance,true);
  await owner.patch("admin/settings",{maintenance:false});
  assert.equal((await b.post("login",{username:"第二位",password})).space.since,prompt.day);
});

test("双方同意才上榜，解绑需双方确认与冷静期，重新配对不泄露历史",async t=>{
  const {mkdtempSync,rmSync}=require("node:fs");
  const {tmpdir}=require("node:os");
  const path=require("node:path");
  const dir=mkdtempSync(path.join(tmpdir(),"encounter-test-"));
  const dbPath=path.join(dir,"test.sqlite");
  const make=await site(t,{DB_FILE:dbPath});
  const {DatabaseSync}=require("node:sqlite");
  const db=new DatabaseSync(dbPath);
  t.after(()=>db.close());
  // Node runs after hooks in registration order. Windows needs both connections closed first.
  t.after(()=>{
    assert.equal(path.dirname(dir),path.resolve(tmpdir()));
    assert.match(path.basename(dir),/^encounter-test-[a-zA-Z0-9]{6}$/);
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  });
  const owner=make(),a=make(),b=make(),c=make();
  await owner.post("login",{username:"owner",password});
  await owner.patch("admin/settings",{ranking:true});
  await a.signup("甲方");
  await b.signup("乙方");
  await c.signup("第三位");
  const spaceId=(await b.post("join",{code:(await a.post("invites")).invite.code})).space.id;
  const entry=(await b.post("dailies",{content:"仅旧空间",image:png},201)).dailies[0];
  assert.equal((await a.post("ranking",{join:true,spaceId})).ranking.rows.length,0);
  assert.equal((await b.post("ranking",{join:true,spaceId})).ranking.rows.length,1);
  assert.equal((await a.post("ranking",{join:false,spaceId})).ranking.rows.length,0);
  await a.post("separation",{spaceId,action:"request"});
  await a.post("separation",{spaceId,action:"confirm"},409);
  await c.post("separation",{spaceId,action:"confirm"},409);
  await owner.patch("admin/pairs/"+spaceId,{decision:"approve"},409);
  await b.post("separation",{spaceId,action:"confirm"});
  await owner.patch("admin/pairs/"+spaceId,{decision:"approve"},409);
  await a.post("separation",{spaceId,action:"cancel"});
  await owner.patch("admin/pairs/"+spaceId,{decision:"approve"},409);
  await a.post("separation",{spaceId,action:"request"});
  await b.post("separation",{spaceId,action:"confirm"});
  db.prepare("UPDATE separations SET confirmed=? WHERE space_id=?").run(Date.now()-86400010,spaceId);
  await owner.patch("admin/pairs/"+spaceId,{decision:"approve"});
  await b.get("state",401);
  await a.get("state",401);
  await a.post("login",{username:"甲方",password});
  await a.post("join",{code:(await c.post("invites")).invite.code});
  assert.equal((await a.get()).dailies.length,0);
  await c.get("photos/"+entry.id,404);
  await a.get("photos/"+entry.id,404);
  assert.ok(db.prepare("SELECT 1 FROM entries WHERE id=?").get(entry.id));
  await a.post("distance",{action:"share",consent:true,lat:312,lon:1215});
  const snapshots=(await owner.post("admin/backups")).storage.snapshots;
  const snapshot=new DatabaseSync(path.join(dir,"backups",snapshots[0].id),{readOnly:true});
  try {
    assert.equal(snapshot.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
    assert.equal(snapshot.prepare("SELECT count(*) AS n FROM distance_shares").get().n,0);
    assert.equal((await a.get("distance")).mine,true);
  } finally { snapshot.close(); }
});

test("密码重设仅使用已验证邮箱，重置码一次有效，旧会话全部退出",async t=>{
  const {createApi}=require("./api");
  const store=require("./local-sql").openStore(":memory:");
  t.after(store.close);
  const out=[];
  const api=createApi(store,{ADMIN_USERNAME:"owner",ADMIN_PASSWORD:password},async(to,subject,body)=>out.push({to,body}));
  function session() {
    let cookie="";
    return async (route,data,status=200) => {
      const res=await api({method:data?route.startsWith("admin/")?"PATCH":"POST":"GET",
        headers:{cookie,"content-type":"application/json"},body:data?[Buffer.from(JSON.stringify(data))]:[]},
        "/api/"+route,"local");
      if (res.headers.has("set-cookie")) cookie=res.headers.get("set-cookie").split(";")[0];
      assert.equal(res.status,status);
      return res.json();
    };
  }
  const owner=session(),user=session(),other=session();
  const username="验证用户";
  const id=(await user("register",{username,password},201)).user.id;
  await owner("login",{username:"owner",password});
  await owner("admin/reset/"+id,{},409);
  await user("email",{email:"user@example.com"});
  await user("email",{email:"user@example.com",code:out[0].body.match(/\d{6}/)[0]});
  const data=await owner("admin/reset/"+id,{});
  const code=out[1].body.match(/\d{8}/)[0];
  assert.equal(out[1].to,"user@example.com");
  assert.ok(!JSON.stringify(data).includes(code));
  const next={username,code,password:randomUUID()};
  await other("recover",next);
  await other("recover",next,400);
  await user("state",null,401);
  await user("login",{username,password},401);
  await user("login",{username,password:next.password});
});

test("旧版双人空间升级后，配对、作者与照片仍保留，重复启动安全",t=>{
  const {mkdtempSync,rmSync}=require("node:fs");
  const path=require("node:path");
  const temp=path.resolve(require("node:os").tmpdir());
  const dir=mkdtempSync(path.join(temp,"encounter-upgrade-"));
  const file=path.join(dir,"before.sqlite");
  t.after(()=>{
    assert.equal(path.dirname(dir),temp);
    assert.match(path.basename(dir),/^encounter-upgrade-[a-zA-Z0-9]{6}$/);
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  });
  const {DatabaseSync}=require("node:sqlite");
  const {openStore}=require("./local-sql");
  const db=new DatabaseSync(file);
  try {
    db.exec(`
      CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE,password_hash TEXT,name TEXT,gender TEXT,
        avatar TEXT,image TEXT DEFAULT '',birthday TEXT,theme TEXT,background TEXT,mood TEXT,email TEXT,disabled INTEGER DEFAULT 0,created_at INTEGER);
      CREATE TABLE spaces(id TEXT PRIMARY KEY,created_at INTEGER,since TEXT);
      CREATE TABLE members(user_id TEXT PRIMARY KEY REFERENCES users(id),space_id TEXT REFERENCES spaces(id),
        slot INTEGER,UNIQUE(space_id,slot),UNIQUE(space_id,user_id));
      CREATE TABLE entries(id TEXT PRIMARY KEY,space_id TEXT,author TEXT,kind TEXT,content TEXT,image TEXT,
        completed INTEGER,created_at INTEGER,FOREIGN KEY(space_id,author) REFERENCES members(space_id,user_id));
      INSERT INTO users(id,name) VALUES('a','甲'),('b','乙');
      INSERT INTO spaces VALUES('abc123',0,'2024-01-01');
      INSERT INTO members VALUES('a','abc123',1),('b','abc123',2);
    `);
    db.prepare("INSERT INTO entries VALUES('test','abc123','b','dailies','旧照片',?,0,0)").run(png);
  } finally { db.close(); }
  for (let i=0;i<2;i++) {
    const upgraded=openStore(file);
    try {
      assert.deepEqual(upgraded.all("PRAGMA foreign_key_check"),[]);
      const after=upgraded.state("a");
      assert.equal(after.space.id,"abc123");
      assert.equal(after.dailies[0].author,"b");
      assert.equal(after.dailies[0].content,"旧照片");
      assert.equal(upgraded.picture(upgraded.member("a"),"photos","test"),png);
      assert.equal(Object.keys(after.profiles).length,2);
    } finally { upgraded.close(); }
  }
});

async function couple(make,key="duo") {
  const a=make(), b=make();
  await a.signup(key+"a");
  await b.signup(key+"b");
  const {invite}=await a.post("invites");
  const {prompt}=await b.post("join",{code:invite.code});
  return {a,b,day:prompt.day};
}
const latestOf=(data,kind)=>data.together.rows.find(r=>r.kind===kind);

test("每个子页面可直接访问和刷新，未登录的浏览器只能获得公共页面",async t=>{
  const {pages}=require("./assets");
  const server=createServer({DB_FILE:":memory:"});
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url=`http://127.0.0.1:${server.address().port}`;
  for (const [path,title] of pages) {
    const result=await fetch(url+path);
    assert.equal(result.status,200);
    const html=await result.text();
    if (path!=="/") assert.ok(html.includes(`<title>${title} · 相遇</title>`));
    assert.ok(html.includes("loginForm"));
  }
  assert.equal((await fetch(url+"/play/fake/")).status,404);
  assert.equal((await fetch(url+"/api/game/sketch")).status,401);
  assert.equal((await fetch(url+"/together.js")).status,404);
});

test("未来信件到期才返回正文，默契挑战双人提交前隐藏另一方答案",async t=>{
  const make=await site(t);
  const {a,b,day}=await couple(make);
  const tomorrow=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
  await a.post("together/letter",{title:"见面",day,content:"今天"},400);
  const send=await a.post("together/letter",{title:"见面",day:tomorrow,content:"开封后可见"});
  assert.ok(!JSON.stringify(send).includes("开封后可见"));
  assert.ok(!JSON.stringify(await b.get()).includes("开封后可见"));
  await a.post("together/quiz",{day,answer:2});
  assert.equal(latestOf(await b.get(),"quiz").answer,undefined);
  await a.post("together/quiz",{day,answer:3},409);
  const reveal=await b.post("together/quiz",{day,answer:1});
  assert.deepEqual(reveal.together.rows.filter(r=>r.kind==="quiz").map(r=>r.answer).sort(),[1,2]);
  const time=Date.now();
  t.mock.method(Date,"now",()=>time+86400000);
  assert.equal(latestOf(await b.get(),"letter").content,"开封后可见");
  await b.post("together/quiz",{day,answer:3},409);
});

test("想念、兑换、日程与账本仅在当前空间流转，金额以分保存",async t=>{
  const make=await site(t);
  const {a,b,day}=await couple(make);
  const {a:c}=await couple(make,"other");
  const id=latestOf(await a.post("together/coupon",{title:"晚餐券"}),"coupon").id;
  await a.post("together/redeem",{id},409);
  await c.post("together/redeem",{id},404);
  await b.post("together/redeem",{id});
  await b.post("together/honor",{id},403);
  await a.post("together/honor",{id});
  await a.post("together/honor",{id},409);
  const kiss=latestOf(await a.post("together/kiss"),"kiss");
  await a.post("together/hug",{id:kiss.id,reply:"你好"},403);
  await b.post("together/hug",{id:kiss.id,reply:"抱抱"});
  assert.equal(latestOf(await a.get(),"kiss").reply,"抱抱");
  const plan=latestOf(await a.post("together/plan",{day,title:"春游",who:"一起"}),"plan");
  await c.post("together/finish",{id:plan.id},404);
  const finish=await b.post("together/finish",{id:plan.id});
  assert.equal(finish.together.balance,4);
  await a.post("together/expense",{title:"午餐",amount:"2.555",day,category:"饮食"},400);
  const expense=latestOf(await b.post("together/expense",{title:"晚餐",amount:"19.99",day,category:"饮食"}),"expense");
  assert.equal(expense.amount,1999);
  await a.post("together/remove",{id:expense.id},403);
  const goal=latestOf(await a.post("together/goal",{title:"旅行",amount:"1000"}),"goal");
  await c.post("together/deposit",{id:goal.id,amount:"30"},404);
  await b.post("together/deposit",{id:goal.id,amount:"88.88"});
  await a.post("together/remove",{id:goal.id},409);
  assert.equal((await c.get()).together.rows.length,0);
  await a.post("together/song",{title:"歌",url:"javascript:alert(1)"},400);
  await a.patch("mood",{mood:"平静"});
  await a.patch("mood",{mood:"开心"});
  const history=(await b.get()).together.rows.filter(r=>r.kind==="mood");
  assert.equal(history.length,1);
  assert.equal(history[0].mood,"开心");
});

test("合拍限制每天每人一张，重复写入不扣爱心或重复发放奖励",async t=>{
  const make=await site(t);
  const {a,b,day}=await couple(make);
  await a.post("together/buy",{item:"cat"},409);
  await a.post("together/feed",{},400);
  await a.post("dailies",{challenge:day,image:png},201);
  await a.post("dailies",{challenge:day,image:png},409);
  const pair=await b.post("dailies",{challenge:day,image:png},201);
  assert.equal(pair.together.photos.length,2);
  assert.equal(pair.dailies.length,2);
  assert.equal(pair.together.balance,8);
  const cats=await Promise.all([a,b].map(p=>p.post("together/buy",{item:"cat"},[200,409])));
  assert.deepEqual(cats.sort(),[200,409]);
  assert.equal((await b.get()).together.balance,2);
  await a.post("together/feed");
  await a.post("together/feed",{},409);
  await a.post("together/hundred",{index:100,checked:true},400);
  await a.post("together/hundred",{index:8,checked:true});
  await b.post("together/hundred",{index:8,checked:false});
  const again=await a.post("together/hundred",{index:8,checked:true});
  assert.equal(again.together.balance,5);
  assert.equal(again.together.growth.feed,1);
  const {a:c}=await couple(make,"other");
  await c.post("together/trip",{title:"厦门",day,photo:pair.dailies[0].id},400);
  await c.get("photos/"+pair.dailies[0].id,404);
});

test("双人游戏隔离、过期回合拒绝、五子棋胜负判定与猜词保密",async t=>{
  const make=await site(t);
  const {a,b}=await couple(make);
  const {a:c}=await couple(make,"other");
  const path="game/gomoku";
  const start={action:"start",revision:0};
  await a.post(path,start);
  assert.equal((await c.get(path)).game,null);
  await b.post(path,{revision:1,index:2},409);
  await a.post(path,{revision:0,index:2},409);
  let revision=1;
  for (let i=0;i<4;i++) {
    await a.post(path,{revision:revision++,index:i*16});
    await b.post(path,{revision:revision++,index:10+i*15});
  }
  const win=await a.post(path,{revision,index:64});
  assert.equal(win.game.winner,(await a.get()).user.id);
  assert.deepEqual((await b.get(path)).game.moves,[0,10,16,25,32,40,48,55,64]);
  await b.post(path,{revision:revision+1,index:124},409);
  await a.post("game/sketch",start);
  await a.post("game/sketch",{revision:1,drawing:[[1,30,40,70,80]],word:"谜底"});
  assert.ok(!JSON.stringify(await b.get("game/sketch")).includes("谜底"));
  const poll=rev=>b.request("game/sketch","GET",null,200,{"X-Game-Revision":String(rev)});
  assert.deepEqual(await poll(2),{revision:2,unchanged:true});
  const missed=await poll(1);
  assert.equal(missed.game.word,undefined);
  assert.deepEqual(missed.game.drawing,[[1,30,40,70,80]]);
  const solved=await b.post("game/sketch",{revision:2,guess:"谜底"});
  assert.equal(solved.game.word,"谜底");
  const game=await a.post("game/memory",start);
  assert.ok(game.game.deck.every(card=>card===null));
  await a.post("game/memory",{revision:1,index:10});
  const visible=await b.get("game/memory");
  assert.equal(visible.game.deck.filter(card=>card!==null).length,1);
  await a.post("game/memory",{revision:2,index:10},409);
});

test("翻牌等待结束时，即使回合版本没变也要盖回两张牌",()=>{
  const {gameRequest}=require("./games");
  const board={deck:[0,1,0,1],flipped:[0,1],matched:[],until:Date.now()+60000};
  const store={one:()=>({revision:3,data:JSON.stringify(board)})};
  const read=()=>gameRequest(store,{id:"a",space_id:"one"},"memory","GET",{},null,"3");
  assert.deepEqual(read().game.deck,[0,1,null,null]);
  board.until=Date.now()-1;
  const done=read();
  assert.equal(done.revision,3);
  assert.equal(done.game.until,0);
  assert.deepEqual(done.game.deck,[null,null,null,null]);
  assert.deepEqual(done.game.flipped,[]);
  board.until=0;
  assert.deepEqual(read(),{revision:3,unchanged:true});
});
