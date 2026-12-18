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
