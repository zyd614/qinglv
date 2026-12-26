"use strict";
function anniversaryIn(date,year) {
  if (+date.slice(0,4)>year) return "";
  const value=year+date.slice(4);
  return new Date(value).toISOString().startsWith(value)?value:year+"-02-28";
}
function occasions() {
  return [
    {title:"相伴周年",day:state.space.since,annual:true,lead:7,anniversary:true},
    ...Object.values(state.profiles).filter(p=>p.birthday).map(p=>({title:p.name+"的生日",day:p.birthday,annual:true,lead:7})),
    ...rowsOf("event")
  ].map(r=>({...r,type:"event"}));
}
function plans() {
  const tickets=rowsOf("meet").filter(t=>t.status==="accepted"||t.status==="done");
  const dates=tickets.map(t=>({type:"meet",id:t.id,title:t.title,day:t.slot.day,time:t.slot.time,
    done:t.status==="done",who:t.status==="done"?"已赴约":"双人约会",note:t.slot.place}));
  const linked=new Set(tickets.map(t=>t.wish+"@"+t.slot.day));
  return [...rowsOf("plan"),...dates,...state.wishes.filter(w=>w.due&&!linked.has(w.id+"@"+w.due)).map(w=>({
    type:"wish",day:w.due,title:w.content,done:w.completed,who:"心愿",author:w.author}))];
}
function upcoming() {
  const year=+todayKey().slice(0,4);
  return [...occasions(),...plans().filter(r=>!r.done)].map(r=>{
    let target=r.day;
    if (r.anniversary && target===todayKey()) target=anniversaryIn(r.day,year+1);
    else if (r.annual && target<todayKey()) {
      target=anniversaryIn(r.day,year);
      if (target<todayKey()) target=anniversaryIn(r.day,year+1);
    }
    const diff=daysFrom(target);
    const when=diff<0?"已过 "+(-diff)+" 天":diff===0?"今天":"还有 "+diff+" 天";
    return {...r,target,diff,lead:r.lead??1,when,label:r.title+" · "+when};
  }).filter(r=>r.type==="event"||r.diff>=0).sort((a,b)=>(a.diff<0)-(b.diff<0)||a.diff-b.diff);
}
const viewMonth=()=>viewOptions[tab]||todayKey().slice(0,7);
function monthJump() {
  return `<div class="quick">${doBtn("jump","上个月","chevron-left","icon",-1)}
    <b>${viewMonth().replace("-"," 年 ")} 月</b>${doBtn("jump","下个月","chevron-right","icon",1)}
    ${doBtn("jump","本月","","link",0)}</div>`;
}
function dateGrid(grouped,mood=false) {
  const start=viewMonth()+"-01", first=new Date(start);
  const padding=(first.getUTCDay()+6)%7;
  const size=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  return `<div class="month-cells">${Array.from("一二三四五六日").map(d=>`<b>${d}</b>`).join("")}
    ${"<i></i>".repeat(padding)}${Array.from({length:size},(_,i)=>{
      const day=addDays(start,i),list=grouped[day]||[];
      return `<button class="${day===todayKey()?"today":""}" aria-pressed="${viewOptions[tab+"Day"]===day}" data-do="pickDay" data-value="${day}">
        <span>${i+1}</span>${mood?`<div class="mood-dots">${[state.user,partner()].map(p=>{
          const m=list.find(r=>r.author===p.id);
          return m?`<span class="avatar ${p.theme}" title="${esc(p.name)} · ${m.mood}">${icon(moods[m.mood]||"heart")}</span>`:"";
        }).join("")}</div>`:list.slice(0,2).map(r=>`<small class="${r.type||"plan"}">${esc(r.title)}</small>`).join("")}
        ${list.length>2?"+"+(list.length-2):""}</button>`;
    }).join("")}</div>`;
}
function calendarPage(mood=false) {
  const year=+viewMonth().slice(0,4), selection=viewOptions[tab+"Day"];
  const deliveries=rowsOf("letter").map(r=>({type:"timepost",id:r.id,title:r.title||"神秘来信",
    day:r.day,time:postTime(r.arriveAt).slice(-5),who:"时光邮局"}));
  const rows=mood ? rowsOf("mood").filter(r=>r.mood) :
    [...occasions().map(r=>({...r,day:r.annual?anniversaryIn(r.day,year):r.day})),...plans(),...deliveries];
  const monthRows=rows.filter(r=>r.day.startsWith(viewMonth())).sort((a,b)=>a.day.localeCompare(b.day)||(a.time||"").localeCompare(b.time||""));
  const filtered=monthRows.filter(r=>!selection||r.day===selection);
  const clear=selection?doBtn("pickDay","整月","x","link"):"";
  const details=filtered.map(r=>{
    if (r.type==="timepost") return lineItem(esc(r.title),`${r.day.slice(5)} ${r.time} · 时光邮局`,
      doBtn("locatePost","看信封","mail","link",r.id));
    if (mood) return lineItem(nameOf(r.author)+" · "+r.mood,r.day.slice(5),isMe(r)?"":doBtn("care","关心一下","heart","link",r.id),avatar(state.profiles[r.author]));
    const buttons=r.type==="meet"?doBtn("openDate","看票","ticket","link",r.id):r.type?goPage(r.type==="event"?"events":"wishes","查看"):(
      (r.done?"<small>已完成</small>":isMe(r)||r.who==="一起"?doBtn("finish","完成","check","link",r.id):"")+removeBtn(r));
    return lineItem(esc(r.title),`${r.day.slice(5)} ${r.time||""} · ${r.who==="个人"?nameOf(r.author):r.who||"纪念日"}${r.note?"<br>"+esc(r.note):""}`,buttons);
  }).join("");
  return `<div class="duo-grid split"><div class="stack">
    ${panel(monthJump(),dateGrid(Object.groupBy(monthRows,r=>r.day),mood),mood?"":addBtn("plan","日程"),"cal-panel")}
    ${mood?moodCard():""}</div>
    <aside class="stack">${panel(selection?dayLabel(selection):mood?"本月心情":"当月安排",details||blank(mood?"当天还没有记下心情。":"这段时间还没有安排。","calendar-days"),clear)}
    ${mood?goPage("kiss","给对方发一份想念","soft","heart"):doBtn("inviteDay","发起双人约会","tickets","primary",selection||"")+
      (selection&&selection>todayKey()?doBtn("letterDay","寄信到这一天","mail-plus","soft",selection):"")+
      goPage("events","管理纪念日和提醒","soft","calendar-heart")}</aside></div>`;
}
function eventPage() {
  return `<div class="duo-grid">${panel("接下来的纪念日",upcoming().filter(r=>r.type==="event").map(r=>
    lineItem(esc(r.title),`${r.target} · ${r.annual?"每年":"单次"} · ${r.lead?"提前 "+r.lead+" 天":"当天"}提醒`,
      `<strong>${r.when}</strong>${removeBtn(r)}`,icon("calendar-heart"))).join(""),addBtn("event","纪念日"))}
    <div class="stack">${panel("从那天开始",`<p class="big-num">${daysTogether()} <small>天</small></p><p>${state.space.since}</p>
    <p class="sub">按北京时间计算。打开首页或消息页就能看到临近提醒，闰日纪念日在平年按 2 月 28 日计算。</p>`,doBtn("since","修改","pencil","link"))}
      ${doBtn("gift","为纪念日准备礼物","gift","primary",upcoming().find(o=>o.type==="event"&&o.diff>=0)?.target||"")}
      ${goPage("milestone","查看相伴里程碑","soft","flag")}${goPage("calendar","打开共享日历","outline","calendar-days")}</div></div>`;
}
function editPlan(title="",note="") {
  const start=viewOptions.calendarDay || (viewMonth()===todayKey().slice(0,7)?todayKey():viewMonth()+"-01");
  newRecord("plan","写进共享日历",inputBox("title","安排","text",title)+dateBox(title?todayKey():start)+inputBox("time","时间（可选）","time","","")+
    selectBox("who","参与人",["一起",["个人","我的日程（对方可见）"]])+`<label>备注<textarea name="note" maxlength="180">${esc(note)}</textarea></label>`,data=>{
      viewOptions.calendar=data.day.slice(0,7);
      viewOptions.calendarDay=data.day;
      return data;
    });
}
const yuan=n=>"¥"+(n/100).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2});
const moneyBox=(name,label,value="",req="required")=>inputBox(name,label,"number",value,`step="0.01" min="0.01" max="99999999.99" ${req}`);
const totalAmount=list=>list.reduce((n,r)=>n+r.amount,0);
const progress=(now,goal)=>`<progress value="${Math.min(now,goal)}" max="${goal||1}"></progress>`;
const currentBudget=()=>rowsOf("budget").find(b=>b.month===viewMonth());
const expenseKinds=["饮食","交通","居家","娱乐","旅行","其他"];
function budgetLine(label,amount,budget) {
  return `<div class="stack tight"><div class="paper-head"><b>${label}</b><span>${yuan(amount)}${budget?" / "+yuan(budget):""}</span></div>
    ${budget?progress(amount,budget)+`<p class="sub">${budget<amount?"超出":"剩余"} ${yuan(Math.abs(budget-amount))}</p>`:""}</div>`;
}
function ledgerPage() {
  const entries=rowsOf("expense").filter(r=>r.day.startsWith(viewMonth())).sort((a,b)=>b.day.localeCompare(a.day));
  const budget=currentBudget(),total=totalAmount(entries);
  const sum=key=>totalAmount(entries.filter(r=>r.category===key));
  return `<div class="duo-grid"><div class="stack">${panel(monthJump(),
    `<div class="amount-panel"><p>共同支出</p><div class="big-num">${yuan(total)}</div>
    <p>${[state.user,partner()].map(p=>nameOf(p.id)+"　"+yuan(totalAmount(entries.filter(r=>r.author===p.id)))).join("　/　")}</p></div>`+
    budgetLine("本月预算",total,budget?.amount)+budgetLine("其中旅行",sum("旅行"),budget?.trip)+
    doBtn("budget","设置月度和旅行预算","sliders-horizontal","outline"),addBtn("expense","记账"))}
    ${panel("支出分布",expenseKinds.filter(k=>sum(k)).map(k=>lineItem(k,yuan(sum(k)),`<b>${Math.round(100*sum(k)/total)}%</b>`)).join("")||blank("有了第一笔支出就会显示分类。","wallet"))}</div>
    ${panel("本月明细",entries.map(r=>lineItem(esc(r.title),`${r.day.slice(5)} · ${r.category} · ${nameOf(r.author)}`,`<b>${yuan(r.amount)}</b>${removeBtn(r)}`)).join("")||blank("还没有支出。","notebook-pen"),goPage("goals","存钱罐","link","piggy-bank"))}</div>`;
}
function goalsPage() {
  return `<div class="stack">${panel("我们的目标","<p class='sub'>这里仅用于记录，两个人都能看到金额。没有资金转入或转出。</p>",addBtn("goal","新目标"))}
    <div class="duo-grid">${rowsOf("goal").map(g=>{
      const entries=rowsOf("deposit").filter(r=>r.goal===g.id),value=totalAmount(entries);
      return panel(esc(g.title),`<p class="big-num">${yuan(value)}</p>${progress(value,g.amount)}
        <p>目标 ${yuan(g.amount)} · ${value>=g.amount?"已经达成！":`还差 ${yuan(g.amount)}`}${g.day?" · "+g.day:""}</p>`+
        doBtn("deposit","记一笔存入","plus","primary",g.id)+entries.map(r=>lineItem(nameOf(r.author)+" · "+yuan(r.amount),`${time(r.created)} ${esc(r.note)}`,removeBtn(r))).join(""),removeBtn(g));
    }).join("")||blank("比如一起存下第一笔旅行基金。","piggy-bank")}</div></div>`;
}
Object.assign(extraPages,{calendar:()=>calendarPage(),moods:()=>calendarPage(true),events:eventPage,ledger:ledgerPage,goals:goalsPage});
Object.assign(extraActions,{
  jump:v=>{
    const d=new Date(viewMonth()+"-01");
    d.setUTCMonth(d.getUTCMonth()+Number(v));
    if (d.getUTCFullYear()<1900||d.getUTCFullYear()>9999) return;
    viewOptions[tab]=+v?d.toISOString().slice(0,7):"";
    viewOptions[tab+"Day"]="";
    renderBook();
  },
  pickDay:v=>{viewOptions[tab+"Day"]=v===viewOptions[tab+"Day"]?"":v;renderBook();},
  plan:()=>editPlan(),
  finish:id=>saveTogether("finish",{id}),
  event:()=>newRecord("event","新纪念日",inputBox("title","纪念日名称")+dateBox()+selectBox("annual","重复",["每年","仅一次"])+
    inputBox("lead","提前提醒天数（0 表示当天）","number",7,'required min="0" max="90"'),
    d=>({...d,annual:d.annual==="每年",lead:Number(d.lead)})),
  expense:()=>newRecord("expense","记一笔支出",inputBox("title","用途")+moneyBox("amount","金额（元）")+
    dateBox(todayKey().startsWith(viewMonth())?todayKey():viewMonth()+"-01")+selectBox("category","分类",expenseKinds),
    d=>{viewOptions.ledger=d.day.slice(0,7);return d;}),
  budget:()=>{
    const b=currentBudget();
    newRecord("budget",viewMonth()+" 预算",moneyBox("amount","本月总预算（元）",b?b.amount/100:"")+
      moneyBox("trip","其中旅行预算（可选）",b?.trip?b.trip/100:"",""),d=>({...d,month:viewMonth()}));
  },
  goal:()=>newRecord("goal","建立共同目标",inputBox("title","想一起实现的事")+moneyBox("amount","目标金额（元）")+dateBox("","")),
  deposit:id=>newRecord("deposit","记录存入",moneyBox("amount","这次存了多少元")+noteBox(),d=>({...d,id})),
  care:id=>{
    const r=rowsOf("mood").find(r=>r.id===id);
    openEditor("给对方一点关心",inputBox("message","想说的话","text",`看到了你 ${dayLabel(r.day)} 的心情，给你一个拥抱。`,"required maxlength=180"),"送给对方",d=>saveTogether("kiss",d));
  }
});
