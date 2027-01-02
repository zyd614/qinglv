"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {readFileSync}=require("node:fs");
const {openStore}=require("./local-sql");
const {createApi}=require("./api");

// Run the deployed browser decoder on actual API responses.
const source=readFileSync(require.resolve("./app"),"utf8");
const readMember=new Function(source.slice(source.indexOf("const memberVersions="),
  source.indexOf("async function api("))+"\nreturn readMember;")();
const header="x-encounter-sync";
async function pair(t) {
  const store=openStore(":memory:");
  t.after(store.close);
  let api=createApi(store,{});
  const password=randomUUID();
  async function session(username) {
    let cookie="";
    async function request(route="state",body,headers={},method=body?"POST":"GET") {
      const response=await api({method,headers:{cookie,"content-type":"application/json",...headers},
        body:body?[Buffer.from(JSON.stringify(body))]:[]},"/api/"+route,"local");
      if (response.headers.has("set-cookie")) cookie=response.headers.get("set-cookie").split(";")[0];
      return response;
    }
    const user=(await (await request("register",{username,password})).json()).user;
    const client={request,user,token:"v1"};
    client.full=async()=> (await request()).json();
    client.sync=async(route,body,method)=>{
      const response=await request(route,body,{[header]:client.token},method);
      assert.ok(response.ok,route+" "+response.status);
      const wire=await response.clone().text();
      const before=client.data;
      client.data=await readMember(response,before);
      client.token=response.headers.get(header);
      assert.ok(client.token);
      if (response.status===204) assert.equal(client.data,before);
      return wire;
    };
    return client;
  }
  const a=await session("alice"),b=await session("bob");
  const code=(await (await a.request("invites",{})).json()).invite.code;
  const {space}=await (await b.request("join",{code})).json();
  return {store,a,b,space,restart:()=>{api=createApi(store,{});}};
}

test("5000 条历史按批读取，空闲校验和百件事不重传历史，服务重启仍能校准",async t=>{
  const {store,a,b,space,restart}=await pair(t);
  const now=Date.now();
  store.transaction(()=>{
    for (let i=0;i<5000;i++) {
      const id=randomUUID();
      store.run("INSERT INTO entries(id,space_id,author,kind,content,created_at) VALUES(?,?,?,?,?,?)",
        id,space.id,i%4<2?a.user.id:b.user.id,i%2?"messages":"dailies","一".repeat(40),now-i*600000);
      if (i%2) store.run("INSERT INTO message_status(entry_id) VALUES(?)",id);
    }
  });
  const first=await a.sync();
  assert.ok(Buffer.byteLength(first)>2000000);
  assert.ok(first.split("\n").length>32);
  assert.deepEqual(a.data,await a.full());
  assert.equal(await a.sync(),"");
  const history=a.data.dailies;
  const wire=await a.sync("together/hundred",{index:10,checked:true})+await a.sync();
  assert.ok(Buffer.byteLength(wire)<32768);
  assert.equal(a.data.dailies,history);
  assert.deepEqual(a.data,await a.full());
  restart();
  assert.equal(await a.sync(),"");
  const day=a.data.prompt.day;
  for (const [route,body,method] of [["together/checkin",{day}],["mood",{mood:"开心"},"PATCH"]]) {
    const patch=await a.sync(route,body,method);
    assert.ok(!patch.includes("一".repeat(40))&&Buffer.byteLength(patch)<32768);
    assert.deepEqual(a.data,await a.full());
  }
  const note=a.data.messages.find(m=>m.author===b.user.id);
  await a.request("messages/read",{ids:[note.id]});
  const receipt=await a.sync();
  assert.ok(receipt&&Buffer.byteLength(receipt)<32768);
  assert.deepEqual(a.data,await a.full());
  store.run("DELETE FROM entries WHERE id=?",a.data.dailies[102].id);
  await a.sync();
  assert.deepEqual(a.data,await a.full());
});

test("双方同时提交、断流后恢复、隐藏答案与跨日状态均与全量读取一致",async t=>{
  const {a,b}=await pair(t);
  await Promise.all([a.sync(),b.sync()]);
  const day=a.data.prompt.day;
  await Promise.all([a.sync("messages",{content:"早呀"}),b.sync("messages",{content:"早安"})]);
  for (const person of [a,b]) {
    await person.sync();
    assert.equal(person.data.messages.length,2);
    assert.deepEqual(person.data,await person.full());
  }
  await a.sync("together/quiz",{day,answer:1});
  const interrupted=await b.request("state",null,{[header]:b.token});
  const truncated=(await interrupted.text()).split("\n").slice(0,-2).join("\n")+"\n";
  await assert.rejects(readMember(new Response(truncated,{headers:interrupted.headers}),b.data),/同步数据不完整/);
  assert.equal(b.data.together.rows.length,0);
  await b.sync();
  assert.equal(b.data.together.rows.find(r=>r.kind==="quiz").answer,undefined);
  await b.sync("together/quiz",{day,answer:2});
  await a.sync("mood",{mood:"开心"},"PATCH");
  assert.deepEqual(a.data.together.rows.filter(r=>r.kind==="quiz").map(r=>r.answer).sort(),[1,2]);
  const tomorrow=Date.now()+86400000;
  t.mock.method(Date,"now",()=>tomorrow);
  await a.sync();
  assert.notEqual(a.data.prompt.day,day);
  assert.equal(a.data.user.mood,"");
  assert.deepEqual(a.data,await a.full());
});

test("写入后响应中断只重读，迟到的写入响应不覆盖另一人的新留言",async t=>{
  const {a,b}=await pair(t);
  const calls=[];
  let mode="";
  const fetch=async(url,{method,body,headers})=>{
    const route=url.slice(5);
    calls.push(method+" "+route);
    const response=await a.request(route,body&&JSON.parse(body),{[header]:headers["X-Encounter-Sync"]},method);
    if (route==="messages" && mode==="interrupt")
      return new Response((await response.text()).split("\n")[0]+"\n",{headers:response.headers});
    if (route==="messages" && mode==="late") {
      await b.request("messages",{content:"我也到了"});
      await client.refresh();
    }
    return response;
  };
  const client=new Function("fetch","let state=null;"+source.slice(source.indexOf("const memberVersions="),
    source.indexOf("function signOut()"))+'return {api,refresh:async()=>{state=await api("state")}};')(fetch);
  await client.refresh();
  mode="interrupt";
  const first=await client.api("messages","POST",{content:"出发啦"});
  assert.deepEqual(first,await a.full());
  assert.deepEqual(calls,["GET state","POST messages","GET state"]);
  mode="late";
  const next=await client.api("messages","POST",{content:"我到了"});
  assert.equal(next.messages.length,3);
  assert.deepEqual(next,await a.full());
  assert.equal(calls.filter(c=>c==="POST messages").length,2);
});

test("旧页面仍读 JSON，错版本、切换账号、权限变更和禁用都重新鉴权",async t=>{
  const {store,a,b}=await pair(t);
  await a.sync();
  const old=await b.request("state",null,{[header]:"v0"});
  assert.deepEqual(await old.json(),await b.full());
  const stale=await b.request("messages",{content:"旧账号留言"},{[header]:a.token,"x-encounter-user":a.user.id});
  assert.equal(stale.status,412);
  b.token=a.token;
  await b.sync();
  assert.deepEqual(b.data,await b.full());
  assert.equal(b.data.messages.length,0);
  store.run("INSERT INTO staff VALUES(?,?)",a.user.id,"reviewer");
  await a.sync();
  assert.equal(a.data.staff,"reviewer");
  assert.deepEqual(a.data,await a.full());
  store.run("DELETE FROM staff WHERE user_id=?",a.user.id);
  await a.sync();
  assert.equal(a.data.staff,null);
  store.setDisabled(a.user.id,true);
  assert.equal((await a.request("state",null,{[header]:a.token})).status,401);
});

test("定时惊喜发出后不进入对方的增量记录，时间到了即使没有写入也能收到",async t=>{
  const {a,b}=await pair(t);
  await b.sync();
  const real=Date.now,at=real()+600000;
  const text="日出之后的天空";
  const wire=await a.sync("together/surprise",{at,format:"note",note:text});
  assert.ok(!wire.includes(text));
  const sent=a.data.together.rows.find(r=>r.kind==="surprise");
  const before=await b.sync();
  assert.ok(!before.includes(text)&&!before.includes(sent.id));
  assert.ok(!b.data.together.rows.some(r=>r.kind==="surprise"));
  try {
    Date.now=()=>at+100;
    const after=await b.sync();
    assert.ok(after.includes(text));
    assert.equal(b.data.together.rows.find(r=>r.kind==="surprise").note,text);
  } finally {Date.now=real;}
});

test("双向纪念页在两人选好前隐藏原文关联，揭晓后同步两页，原日常移除后同步失效",async t=>{
  const {a,b,store,restart}=await pair(t);
  await a.sync("dailies",{content:"末班车"});
  await b.sync("dailies",{content:"海边"});
  await a.sync();
  const [sea,bus]=a.data.dailies.map(r=>r.id);
  const first={format:"moment",label:"相伴第 100 天",day:a.data.prompt.day,entry:bus,note:"记得那天的雨"};
  const sent=await a.sync("together/pairpage",first);
  const {id}=a.data.together.rows.find(r=>r.kind==="pairpage");
  const received=await b.sync();
  for (const wire of [sent,received]) {
    assert.ok(wire.includes(id)&&!wire.includes(bus)&&!wire.includes(first.note));
  }
  restart();
  assert.equal(await b.sync(),"");
  const second={id,entry:sea,note:"那时海风好大"};
  await b.sync("together/pairleaf",second);
  await a.sync();
  for (const client of [a,b]) {
    const pages=client.data.together.rows.filter(r=>r.id===id||r.parent===id);
    assert.deepEqual(pages.map(r=>[r.entry,r.note,r.sealed]),[[sea,second.note,false],[bus,first.note,false]]);
    assert.deepEqual(client.data,await client.full());
  }
  store.run("DELETE FROM entries WHERE id=?",bus);
  await b.sync();
  assert.equal(b.data.together.rows.find(r=>r.id===id).entry,"");
  assert.deepEqual(b.data,await b.full());
});

test("胶囊到点前隐藏两份文字，撤回一页后不会单方面打开，补齐后两端同时可读",async t=>{
  const {a,b}=await pair(t);
  const real=Date.now,at=real()+600000;
  const first="去看蓝冰",second="坐第一班车";
  await a.sync("together/pairpage",{format:"capsule",at,note:first});
  const {id}=a.data.together.rows.find(r=>r.kind==="pairpage");
  await b.sync("together/pairleaf",{id,note:second});
  const wire=await a.sync();
  assert.ok(!wire.includes(first)&&!wire.includes(second));
  assert.ok(b.data.together.rows.filter(r=>r.id===id||r.parent===id).every(r=>r.sealed&&!r.note));
  await b.sync("together/unsealwithdraw",{id});
  try {
    Date.now=()=>at+1;
    await a.sync();
    assert.equal(a.data.together.rows.find(r=>r.id===id).sealed,true);
    await b.sync("together/pairleaf",{id,note:"等雪停"});
    await a.sync();
    for (const client of [a,b]) {
      assert.equal(client.data.together.rows.find(r=>r.id===id).note,first);
      assert.equal(client.data.together.rows.find(r=>r.parent===id).note,"等雪停");
      assert.deepEqual(client.data,await client.full());
    }
  } finally {Date.now=real;}
});
