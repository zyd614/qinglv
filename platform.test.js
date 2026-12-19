const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const { createServer } = require("./server");

const password = randomUUID();
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=";

async function site(t) {
  const server = createServer({ DB_FILE: ":memory:", ADMIN_USERNAME: "owner", ADMIN_PASSWORD: password });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/`;
  return function client() {
    let cookie = "";
    async function request(route, method = "GET", data, status = 200) {
      const result = await fetch(url + route, { method, headers: { cookie, "content-type": "application/json" },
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
