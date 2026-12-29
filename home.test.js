"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const vm=require("node:vm");
const {togetherCatalog,pagePath}=require("./catalog");
const {assets}=require("./assets");

test("发布的所有前端脚本都能解析，页面脚本之间没有重复的全局声明",()=>{
  const html=readFileSync(join(__dirname,"index.html"),"utf8");
  const scripts=new Map();
  for (const [route,[file,type]] of assets) {
    if (type!=="text/javascript") continue;
    const source=readFileSync(join(__dirname,file),"utf8");
    new vm.Script(source,{filename:file});
    scripts.set(route,source);
  }
  const sources=Array.from(html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g),([,route])=>{
    assert.ok(scripts.has(route),route);
    return scripts.get(route);
  });
  assert.ok(sources.length);
  new vm.Script(sources.join("\n;\n"),{filename:"index.html"});
});

test("公开登录只加载首屏资源，地图、游戏、导出和管理员脚本分别按需加载",()=>{
  const html=readFileSync(join(__dirname,"index.html"),"utf8");
  const first=html.replace(/<template\b[\s\S]*?<\/template>/g,"");
  const scripts=Array.from(first.matchAll(/<script\b[^>]*src="([^"]+)"/g),m=>m[1]);
  assert.ok(scripts.includes("/app.js"));
  assert.ok(scripts.length<=8);
  assert.equal(first.match(/rel="stylesheet"/g).length,3);
  for (const [id,file] of Object.entries({mapScripts:"travel",gameScripts:"arcade",adminScripts:"admin",exportScripts:"fflate"})) {
    const content=html.split('<template id="'+id+'">')[1].split("</template>")[0];
    assert.ok(content.includes('/'+file+'.js'));
    assert.ok(!scripts.includes('/'+file+'.js'));
  }
});

// Exercise the same reminder builders as the browser, without starting timers or network calls.
function journalContext(rows) {
  const day="2026-06-21",other={id:"b",name:"阿川"};
  const viewer={id:"a",name:"晚晚"};
  const context=vm.createContext({
    togetherCatalog,pagePath,location:{pathname:"/"},setInterval:()=>{},
    calendarRules:require("./schedule"),partner:()=>other,icon:()=>"",escapeText:s=>String(s??""),
    companionReminder:()=>"",quizInvites:()=>0,unreadMail:()=>0,
    waitingToOpen:()=>false,roomIsPlaying:()=>false,pastToday:()=>[],
    model:{user:viewer,profiles:{a:viewer,b:other},prompt:{day},space:{since:"2026-02-01"},
      wishes:[],together:{rows,turns:[],radio:{}}}
  });
  for (const file of ["explore.js","calendar.js","dates.js","moods.js"]) {
    vm.runInContext(readFileSync(join(__dirname,file),"utf8"),context,{filename:file});
  }
  vm.runInContext("state=model",context);
  return context;
}
function reminders(rows) {
  const context=journalContext(rows);
  return vm.runInContext("ourUpdates().map(reminderLink)",context);
}

test("共同日历跨年查找下次见面，改期确认前保留原时间",()=>{
  const slot=(day,time="12:00")=>({day,time,start:Date.parse(day+"T"+time+":00+08:00"),place:"海边"});
  const date={kind:"meet",id:"next",status:"accepted",slot:slot("2027-01-02"),offer:slot("2026-12-31")};
  const now=slot("2026-12-30").start;
  const ctx=journalContext([
    {...date,id:"later",slot:slot("2027-01-04")},{...date,id:"done",status:"done",slot:slot("2027-01-01")},
    {...date,id:"past",slot:slot("2026-12-30","11:59")},{...date,id:"invite",status:"invited",slot:null},date
  ]);
  assert.equal(ctx.nextMeeting(now).id,"next");
  assert.equal(ctx.nextMeeting(now).slot.day,"2027-01-02");
  date.slot=date.offer;
  date.offer=null;
  assert.equal(ctx.nextMeeting(now).slot.day,"2026-12-31");
  assert.equal(ctx.nextMeeting(date.slot.start+1).id,"later");
  assert.equal(ctx.nextMeeting(slot("2027-01-05").start),undefined);
});

test("账单两端的实付与承担按付款人计算，已结清项目仍计入，存款按记录人统计",()=>{
  const ctx=journalContext([]);
  ctx.yuan=n=>String(n);
  vm.runInContext(readFileSync(join(__dirname,"ledger.js"),"utf8"),ctx);
  const expenses=[{author:"a",payer:"partner",amount:9999999999,otherShare:4999999999},
    {author:"b",payer:"partner",amount:4505,otherShare:100,settled:true}];
  const summary=ctx.billContributions(expenses);
  assert.match(summary,/晚晚[\s\S]*?<td>4505<\/td><td>5000004404<\/td>/);
  assert.match(summary,/阿川[\s\S]*?<td>9999999999<\/td><td>5000000100<\/td>/);
  const savings=ctx.billContributions([{author:"b",amount:36743},{author:"a",amount:15666}],true);
  assert.match(savings,/晚晚[\s\S]*?<td>15666<\/td>/);
  assert.match(savings,/阿川[\s\S]*?<td>36743<\/td>/);
});

test("首页优先展示即将到来的改期请求，约会与原日历项目只出现一次",()=>{
  const slot={day:"2026-06-21",start:1,time:"11:00",place:"公园",by:"a"};
  const offer={...slot,by:"b",day:"2026-06-22",start:2};
  const first={kind:"meet",id:"first",title:"散步",status:"accepted",slot,offer};
  const later={...first,id:"later",title:"晚餐",slot:null,status:"pending",offer:{...offer,start:3}};
  const updates=reminders([later,first,{kind:"event",title:"今天到期",day:slot.day}]);
  assert.equal(updates.length,3);
  assert.match(updates[0],/data-do="openDate" data-value="first"/);
  assert.match(updates[1],/data-do="openDate" data-value="later"/);
  assert.match(updates[2],/calendar\/?\?day=2026-06-21/);
  const confirmed=reminders([{...first,offer:null}]);
  assert.equal(confirmed.length,1);
  assert.match(confirmed[0],/data-value="first"/);
  assert.equal(reminders([{...first,status:"done",offer:null}]).length,0);
});

test("心情提醒带原始日期，收到后消失，礼物到期前不会提前提醒",()=>{
  const reply={kind:"moodreply",author:"b",day:"2026-06-17",seen:false};
  const gift={kind:"gift",author:"b",day:"2026-06-22"};
  const updates=reminders([gift,reply]);
  assert.equal(updates.length,1);
  assert.match(updates[0],/moods\/\?day=2026-06-17/);
  assert.equal(reminders([gift,{...reply,seen:true}]).length,0);
});
test("到期礼盒只用目标编号跳转，隐藏名称与正文，静音和拆封都移除待办",()=>{
  const gift={kind:"gift",author:"b",id:"one",day:"2026-06-21",title:"未拆封的名字",content:"未拆封的正文"};
  const list=reminders([gift,{...gift,id:"two"}]);
  assert.equal(list.length,2);
  assert.match(list[0],/data-do="openGift" data-value="one"/);
  assert.match(list[1],/data-value="two"/);
  assert.ok(!list.join("").includes("未拆封"));
  assert.equal(reminders([{...gift,opened:1}]).length,0);
  assert.equal(reminders([gift,{kind:"quietprefs",author:"a",muted:["gifts"]}]).length,0);
  assert.equal(reminders([gift,{kind:"quietprefs",author:"b",muted:["gifts"]}]).length,1);
});

test("五子棋只标出穿过最后一手的胜线，横竖或两个斜向均不能跨边界",()=>{
  const context=vm.createContext({
    extraPages:{},extraActions:{},setInterval:()=>{},
    window:{addEventListener(){}},document:{addEventListener(){}}
  });
  vm.runInContext(readFileSync(join(__dirname,"arcade.js"),"utf8"),context);
  for (const step of [1,15,14,16]) {
    const indices=[-2,-1,0,1,2].map(n=>112+step*n);
    const board=Array(225).fill(0);
    for (const i of indices) board[i]=2;
    const game={board,last:112,winner:"player"};
    assert.deepEqual(Array.from(context.winningStones(game)).sort((a,b)=>a-b),indices);
    assert.equal(context.winningStones({...game,winner:"over"}).length,0);
  }
  const board=Array(225).fill(0);
  board.fill(1,12,17);
  assert.equal(context.winningStones({board,last:14,winner:"player"}).length,0);
});
