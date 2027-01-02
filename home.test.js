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

test("日常草稿默认不落盘，仅按选择保存文字，换账号、换空间和过期时清除",()=>{
  const source=readFileSync(join(__dirname,"writing.js"),"utf8");
  const person={user:{id:"alice"},space:{id:"sea"}};
  const storage=new Map();
  const sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  const open=()=>{
    const env=vm.createContext({state:null,sessionStorage,dailyStorageKey:"test",
      document:{querySelectorAll:()=>[]},$:()=>({open:false})});
    vm.runInContext(source,env);
    return env;
  };
  const draft={requestId:require("node:crypto").randomUUID(),text:"看海",file:{name:"private.png",bytes:"private"}};
  const first=open();
  first.state=person;
  first.storeDailyText(draft);
  assert.equal(storage.size,0);
  first.storeDailyText({...draft,keep:true});
  assert.ok(!storage.get("test").includes("private"));
  const next=open();
  next.syncDailyDraft(person);
  assert.equal(vm.runInContext("dailyDraft.text",next),draft.text);
  assert.equal(vm.runInContext("dailyDraft.missing",next),true);
  for (const patch of [{user:{id:"bob"}},{space:{id:"other"}},{space:null},{}]) {
    first.storeDailyText({...draft,keep:true});
    if (!Object.keys(patch).length) storage.set("test",JSON.stringify({...JSON.parse(storage.get("test")),until:1}));
    const fresh=open();
    fresh.syncDailyDraft({...person,...patch});
    assert.equal(fresh.hasDailyDraft(),false);
    assert.equal(storage.size,0);
  }
});

test("公开登录只加载首屏资源，地图、游戏、导出和管理员脚本分别按需加载",()=>{
  const html=readFileSync(join(__dirname,"index.html"),"utf8");
  const first=html.replace(/<template\b[\s\S]*?<\/template>/g,"");
  const scripts=Array.from(first.matchAll(/<script\b[^>]*src="([^"]+)"/g),m=>m[1]);
  assert.ok(scripts.includes("/app.js"));
  assert.ok(scripts.length<=8);
  assert.equal(first.match(/rel="stylesheet"/g).length,3);
  for (const [id,file] of Object.entries({mapScripts:"travel",gameScripts:"arcade",reportScripts:"reports",scrapbookScripts:"scrapbook",adminScripts:"admin",exportScripts:"fflate"})) {
    const content=html.split('<template id="'+id+'">')[1].split("</template>")[0];
    assert.ok(content.includes('/'+file+'.js'));
    assert.ok(!scripts.includes('/'+file+'.js'));
  }
});

test("纪念册按最早到最近翻页，保留完整打印顺序，往年同日按北京时间分组",()=>{
  const ctx=journalContext([]);
  ctx.window={addEventListener(){}};
  vm.runInContext(readFileSync(join(__dirname,"scrapbook.js"),"utf8"),ctx);
  const posts=Array.from({length:101},(_,id)=>({id,createdAt:Date.UTC(2024,2,1-id),image:id%2?"photo":""}));
  const first=ctx.bookSelection(posts,{page:0});
  assert.equal(first.items.length,101);
  assert.equal(first.pages,13);
  assert.equal(first.excerpt.length,8);
  assert.equal(first.excerpt[0].id,100);
  assert.equal(ctx.bookSelection(posts,{page:99}).excerpt.at(-1).id,0);
  assert.equal(posts[0].id,0);
  const photos=ctx.bookSelection(posts,{year:"2024",month:"02",onlyPhotos:true,page:10});
  assert.equal(photos.items.length,15);
  assert.equal(photos.page,1);
  assert.equal(photos.items.at(-1).id,1);
  assert.equal(ctx.bookSelection(posts,{year:"2000",page:4}).excerpt.length,0);
  const days=ctx.memoryDays([...posts,{createdAt:Date.parse("2020-02-28T16:00:00Z")}],"2024-03-01");
  assert.equal(days.has("03-01"),false);
  assert.deepEqual(Array.from(days.get("02-29").keys()),["2024","2020"]);
});

test("时间线分页不改变原始顺序，收藏筛选和解除筛选后从有效页开始",()=>{
  const ctx=journalContext([]);
  ctx.document={addEventListener(){}};
  vm.runInContext(readFileSync(join(__dirname,"journal.js"),"utf8"),ctx,{filename:"journal.js"});
  const rows=ctx.model.dailies=Array.from({length:101},(_,id)=>({id,starred:id%4===0,createdAt:Date.UTC(2025,4,1-id)}));
  const pages=ctx.diarySlice(rows,0).count;
  assert.equal(pages,9);
  const all=Array.from({length:pages},(_,i)=>ctx.diarySlice(rows,i).rows).flat();
  assert.deepEqual(all,rows);
  assert.equal(ctx.diarySlice(rows,999).page,8);
  assert.equal(ctx.diarySlice([],0).rows.length,0);
  assert.equal(ctx.diaryPager([],ctx.diarySlice([],0)),"");
  vm.runInContext("journalUI.dailyFilter='stars';journalUI.dailyPage=8",ctx);
  assert.deepEqual(Array.from(ctx.diarySlice(ctx.filteredDays(),8).rows,r=>r.id),[96,100]);
  ctx.resetDailyFilters();
  assert.equal(vm.runInContext("journalUI.dailyPage",ctx),0);
  assert.equal(ctx.filteredDays().length,101);
});

test("照片只记住有限的显示比例，封面优先加载，列表照片按需加载",()=>{
  const ctx=journalContext([]);
  ctx.document={addEventListener(){}};
  vm.runInContext(readFileSync(join(__dirname,"journal.js"),"utf8"),ctx);
  const ratios=vm.runInContext("photoRatios",ctx);
  ctx.rememberPhotoRatio("empty",0,400);
  ctx.rememberPhotoRatio("bad",NaN,100);
  assert.equal(ratios.size,0);
  ctx.rememberPhotoRatio("first",1200,800);
  ctx.rememberPhotoRatio("tall",100,900);
  ctx.rememberPhotoRatio("wide",900,100);
  assert.equal(ratios.get("first"),1.5);
  assert.equal(ratios.get("tall"),.65);
  assert.equal(ratios.get("wide"),2.4);
  for (let i=0;i<510;i++) ctx.rememberPhotoRatio("p"+i,400,400);
  assert.equal(ratios.size,512);
  assert.equal(ratios.has("first"),false);
  const item={id:"p",image:"/api/photos/p",content:"海风"};
  assert.match(ctx.journalPhoto(item,"cover-shot"),/loading="eager" fetchpriority="high"/);
  assert.match(ctx.journalPhoto(item,"album-tile"),/loading="lazy"/);
});

test("列表照片失败可原位重试，成功后恢复原来的无障碍标签",()=>{
  const ctx=journalContext([]),handlers={};
  ctx.document={addEventListener:(name,handler)=>handlers[name]=handler};
  vm.runInContext(readFileSync(join(__dirname,"journal.js"),"utf8"),ctx);
  const button={dataset:{photo:"p"},"aria-label":"查看晚晚的照片",
    getAttribute:key=>button[key],setAttribute:(key,value)=>button[key]=value,
    querySelector:()=>photo.dataset.loaded==="failed"?photo:null};
  const photo={dataset:{},matches:()=>true,closest:()=>button,getAttribute:()=>"/api/photos/p"};
  const event={target:photo};
  handlers.error(event);
  assert.equal(button["aria-label"],"重新加载照片");
  assert.equal(ctx.retryJournalPhoto(button),true);
  assert.equal(photo.src,"/api/photos/p");
  assert.equal(ctx.retryJournalPhoto(button),false);
  handlers.error(event);
  ctx.retryJournalPhoto(button);
  handlers.load(event);
  assert.equal(photo.dataset.loaded,"true");
  assert.equal(button["aria-label"],"查看晚晚的照片");
  assert.equal(button.dataset.photoLabel,undefined);
});

test("照片定位日常时保留适用的筛选，跨页定位，已移除记录不改动列表",()=>{
  const ctx=journalContext([]);
  ctx.document={addEventListener(){}};
  vm.runInContext(readFileSync(join(__dirname,"journal.js"),"utf8"),ctx);
  ctx.model.dailies=Array.from({length:64},(_,id)=>({id,starred:id%2===0,createdAt:Date.now()}));
  vm.runInContext("journalUI.dailyFilter='stars';journalUI.calendarOpen=true",ctx);
  const position=()=>Array.from(vm.runInContext("[journalUI.dailyFilter,journalUI.dailyPage,journalUI.calendarOpen]",ctx));
  assert.equal(ctx.locateDiary(52),true);
  assert.deepEqual(position(),["stars",2,false]);
  assert.equal(ctx.locateDiary(99),false);
  assert.deepEqual(position(),["stars",2,false]);
  assert.equal(ctx.locateDiary(51),true);
  assert.deepEqual(position(),["all",4,false]);
});

test("信箱大图按当前搜索和星标结果翻页，始终与日常照片分开",()=>{
  const ctx=journalContext([]);
  ctx.document={addEventListener(){}};
  ctx.noteSummary=n=>n.content;
  for (const file of ["journal.js","album.js"])
    vm.runInContext(readFileSync(join(__dirname,file),"utf8"),ctx,{filename:file});
  ctx.model.dailies=[{id:"other",image:"daily"}];
  ctx.model.messages=[
    {id:4,image:"d",content:"海边",starred:true,author:"a"},
    {id:3,image:"c",content:"公园",starred:true,author:"b"},
    {id:2,content:"海边",starred:true,author:"b"},
    {id:1,image:"a",content:"海边",author:"a"}
  ];
  const ids=()=>Array.from(ctx.visiblePhotos(),post=>post.id);
  vm.runInContext("tab='messages';journalUI.mailSearch=' 海边 '",ctx);
  assert.deepEqual(ids(),[1,4]);
  vm.runInContext("journalUI.mailMode='stars'",ctx);
  assert.deepEqual(ids(),[4]);
  vm.runInContext("journalUI.mailSearch='阿川'",ctx);
  assert.deepEqual(ids(),[3]);
  assert.deepEqual(ctx.model.messages.map(row=>row.id),[4,3,2,1]);
});

test("提醒和站点消息分批显示，加载数量互相独立，退出后清空",()=>{
  const ctx=journalContext([]);
  const rows=Array.from({length:21},(_,i)=>i);
  const display=key=>ctx.inboxRows(key,rows,i=>"<b>"+i+"</b>");
  assert.equal((display("done").match(/<b>/g)||[]).length,10);
  assert.match(display("done"),/再看 10 条/);
  vm.runInContext("inboxShown.done=20",ctx);
  assert.match(display("done"),/再看 1 条/);
  assert.match(display("site"),/再看 10 条/);
  vm.runInContext("inboxShown.done=30",ctx);
  assert.doesNotMatch(display("done"),/moreInbox/);
  ctx.resetMailCenter();
  assert.match(display("done"),/再看 10 条/);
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

test("双人纪念页仅提醒尚未提交的另一方，揭晓后在已处理里直达原页",()=>{
  const page={kind:"pairpage",id:"ours",author:"b",format:"moment",label:"相伴周年",day:"2026-06-21",at:0,sealed:true,paired:false};
  assert.match(reminders([page])[0],/data-do="pairBook" data-value="ours"/);
  assert.equal(reminders([{...page,author:"a"}]).length,0);
  assert.equal(reminders([page,{kind:"quietprefs",author:"a",muted:["events"]}]).length,0);
  const rows=[{...page,paired:true,sealed:false},{kind:"pairleaf",author:"a",parent:page.id,created:123}];
  assert.equal(reminders(rows).length,0);
  assert.match(vm.runInContext("handledUpdates().map(reminderLink)[0]",journalContext(rows)),/data-value="ours"/);
});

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

function reportContext() {
  const context=journalContext([]);
  context.document={addEventListener(){}};
  vm.runInContext(readFileSync(join(__dirname,"journal.js"),"utf8"),context);
  vm.runInContext(readFileSync(join(__dirname,"reports.js"),"utf8"),context);
  return context;
}

test("画报按北京时间跨月统计，同一日常的照片不重复计数，留言只计数",()=>{
  const ctx=reportContext();
  const midnight=Date.parse("2024-02-29T16:00:00Z");
  const before={id:"before",image:"/a",author:"a",createdAt:midnight-1};
  const after={id:"after",image:"/b",author:"b",createdAt:midnight};
  const data={profiles:{a:{},b:{}},dailies:[after,before],wishes:[],
    messages:[{author:"a",createdAt:midnight-1,content:"不在画报中展示",image:"/mail"}],
    together:{rows:[{kind:"meet",status:"declined",slot:{day:"2024-02-27"}},
      {kind:"meet",status:"done",slot:{day:"2024-02-28"}},{kind:"gift",title:"礼物正文"}]}};
  const feb=ctx.collectReport(data,"2024-02");
  assert.deepEqual(Array.from(feb.dates),["2024-02-28","2024-02-29"]);
  assert.equal(feb.peak.count,2);
  assert.equal(feb.people.get("a").notes,1);
  assert.equal(feb.stats[1][0],1);
  assert.equal(feb.featured.id,"before");
  assert.doesNotMatch(JSON.stringify(feb),/不在画报中展示|礼物正文|\/mail/);
  assert.match(ctx.monthlyIndex(feb),/2024-02-29/);
  assert.equal(ctx.collectReport(data,"2024-03").featured.id,"after");
  const year=ctx.collectReport(data,"2024");
  assert.equal(year.months[1].count,2);
  assert.equal(year.months[2].count,1);
  assert.equal(year.months[3].count,0);
});

test("月报沿用月精选，年报沿用封面，下架照片后回退到可见图片，空年份能找回有记录的年份",()=>{
  const ctx=reportContext();
  const photo=id=>({id,image:"/"+id,author:"a",createdAt:Date.parse("2025-05-10T03:00Z")});
  const data={profiles:{a:{},b:{}},dailies:[photo("new"),photo("pick"),photo("cover")],messages:[],
    wishes:[{completed:false,finished:Date.now()}],together:{rows:[
      {kind:"chapter",year:2025,month:5,entry:"pick"},{kind:"edition",year:2025,cover:"cover"},
      {kind:"trip",day:"2025-05-10",title:"厦门"},{kind:"trip",day:"2025-05-12",title:"厦门"}]}};
  assert.equal(ctx.collectReport(data,"2025-05").featured.id,"pick");
  const annual=ctx.collectReport(data,"2025");
  assert.equal(annual.featured.id,"cover");
  assert.equal(annual.stats[5][0],1);
  data.dailies.splice(1);
  assert.equal(ctx.collectReport(data,"2025").featured.id,"new");
  assert.equal(ctx.collectReport(data,"2025-05").featured.id,"new");
  const empty=ctx.collectReport(data,"2026");
  assert.equal(empty.days.size,0);
  assert.deepEqual(Array.from(empty.periods),["2025"]);
});

test("账本搜索可组合付款人和地点，导出保留分摊精度并保护公式单元格",()=>{
  const ctx=journalContext([]);
  vm.runInContext(readFileSync(join(__dirname,"ledger.js"),"utf8"),ctx);
  const entries=[
    {day:"2027-01-02",title:"=1+1",note:"他写的，咖啡",category:"饮食",author:"a",payer:"partner",amount:4101,otherShare:2050,tripId:"s"},
    {day:"2027-01-03",title:"咖啡",category:"饮食",author:"a",amount:3200,tripId:"s"}
  ];
  const trips=new Map([["s",{title:"上海"}]]);
  const match=ctx.billMatches(entries,{category:"饮食"},trips,{query:"上海  咖啡",payer:"other"});
  assert.equal(match.length,1);
  const csv=ctx.ledgerCsv(match,trips);
  assert.ok(csv.includes('"\'=1+1"'));
  assert.ok(csv.includes('"41.01","阿川","20.51","20.50","待结算","上海"'));
  assert.equal(ctx.billMatches(entries,{pending:true},trips,{query:"",payer:"me"}).length,0);
});

test("照片墙组合筛选保留选择顺序，新页面与退出清除临时选择",()=>{
  const ctx=journalContext([]);
  ctx.document={addEventListener(){}};
  ctx.$=()=>({open:false});
  for (const file of ["journal.js","album.js"])
    vm.runInContext(readFileSync(join(__dirname,file),"utf8"),ctx);
  const time=new Date(2026,6,4,12).getTime();
  ctx.model.dailies=[
    {author:"a",content:"一起看日落",id:"a1",image:"1",createdAt:time},
    {author:"b",content:"日落",id:"b1",image:"2",createdAt:time},
    {author:"b",content:"日落",id:"b2",image:"3",createdAt:time-15*86400000},
    {author:"a",content:"没有照片",id:"a2",image:"",createdAt:time}
  ];
  vm.runInContext('photoSelection.month="2026-07";photoSelection.query="阿川  日落";photoSelection.ids.add("b2");photoSelection.ids.add("a1")',ctx);
  assert.deepEqual(Array.from(ctx.albumItems(),p=>p.id),["b1"]);
  assert.deepEqual(Array.from(vm.runInContext("photoSelection.ids",ctx)),["b2","a1"]);
  ctx.resetAlbum();
  assert.equal(ctx.albumItems().length,3);
  assert.equal(vm.runInContext("photoSelection.ids.size",ctx),0);
});

test("聊天记录按发送人、日期、消息类型与文字组合检索，不改变已读状态",()=>{
  const ctx=journalContext([]);
  ctx.document=ctx.window={addEventListener(){}};
  for (const file of ["journal.js","chat.js"]) vm.runInContext(readFileSync(join(__dirname,file),"utf8"),ctx);
  const createdAt=new Date(2026,5,4,11).getTime();
  const notes=[{author:"b",createdAt,seen:0,content:"海边",voice:"clip"},{author:"a",createdAt,content:"去海边"}];
  const filters={kind:"voices",day:"2026-06-04",from:"b",query:"阿川 海边"};
  assert.equal(ctx.archiveMatches(notes,filters).length,1);
  assert.equal(ctx.archiveMatches(notes,{...filters,day:"2026-06-05"}).length,0);
  assert.equal(ctx.archiveMatches(notes,{...filters,from:"a"}).length,0);
  assert.equal(notes[0].seen,0);
});

test("合照取景保持正方形，横竖照片可以独立移动、放大和居中",()=>{
  const ctx=journalContext([]);
  vm.runInContext(readFileSync(join(__dirname,"duet.js"),"utf8"),ctx);
  assert.deepEqual(Array.from(ctx.duetCrop(800,600)),[100,0,600,600]);
  assert.deepEqual(Array.from(ctx.duetCrop(600,800,200,0,100)),[0,500,300,300]);
  assert.deepEqual(Array.from(ctx.duetCrop(800,600,150,100,0)),[400,0,400,400]);
});

test("对方想做包含双方标记，已完成的小事从想做清单移到纪念墙",()=>{
  const ctx=journalContext([
    {kind:"littlewant",author:"b",item:"0"},{kind:"littlewant",author:"a",item:"0"},
    {kind:"littlewant",author:"b",item:"1"},{kind:"littlewant",author:"b",item:"2"},
    {kind:"hundred",author:"a",index:2,day:"2026-06-21"}
  ]);
  vm.runInContext(readFileSync(join(__dirname,"play.js"),"utf8"),ctx);
  const keys=mode=>Array.from(vm.runInContext('littleView.mode="'+mode+'";matchingLittle(littleItems())',ctx),i=>i.key);
  assert.deepEqual(keys("partner"),["0","1"]);
  assert.deepEqual(keys("both"),["0"]);
  assert.deepEqual(keys("done"),["2"]);
});

test("准备清单按负责人和日期分组，七天含今天，未定、过期和完成不混入",()=>{
  const ctx=journalContext([]);
  vm.runInContext(readFileSync(join(__dirname,"wishes.js"),"utf8"),ctx);
  const items=[
    {s:{id:"1",due:"2026-06-20",owner:"a"}},
    {s:{id:"2",due:"2026-06-21",owner:"b"}},
    {s:{id:"3",due:"2026-06-27",owner:""}},
    {s:{id:"4",due:"2026-06-28",owner:"a"}},
    {s:{id:"5",owner:""}},
    {s:{id:"6",due:"2026-06-26",owner:"b",checkedBy:"b"}}
  ];
  const query=(when,who="all")=>Array.from(ctx.planQueue({when,who},items),i=>i.s.id);
  assert.deepEqual(query("week"),["2","3"]);
  assert.deepEqual(query("week","shared"),["3"]);
  assert.deepEqual(query("done","partner"),["6"]);
  assert.deepEqual(query("undated"),["5"]);
  assert.deepEqual(query("later"),["4"]);
  assert.deepEqual(query("late"),["1"]);
  assert.deepEqual(query("any","me"),["1","4"]);
});
