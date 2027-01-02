"use strict";

const scheduleKinds={
  all:"全部",plan:"日程",meet:"约会",event:"纪念日",wish:"心愿",timepost:"时光信"
};
const repeatLabels={none:"不重复",daily:"每天",weekly:"每周",monthly:"每月",yearly:"每年"};
const scheduleOrder=(a,b)=>a.day.localeCompare(b.day)||(a.time||"").localeCompare(b.time||"");
let calendarFilter="all";
function resetCalendar() {
  calendarFilter="all";
  if ($("modal").open&&$("modal").dataset.kind==="calendar") $("modal").close();
}
function anniversaryIn(date,year) {
  if (+date.slice(0,4)>year) return "";
  return calendarRules.inMonth(date,year+date.slice(4,7));
}
function occasions() {
  return [
    {title:"相伴周年",day:state.space.since,annual:true,lead:7,anniversary:true},
    ...Object.values(state.profiles).filter(p=>p.birthday).map(p=>({title:p.name+"的生日",day:p.birthday,annual:true,lead:7,birthdayOf:p.id})),
    ...rowsOf("event")
  ].map(r=>({...r,type:"event"}));
}
function datedCommitments() {
  const tickets=rowsOf("meet").filter(t=>t.status==="accepted"||t.status==="done");
  const linked=new Set(tickets.map(t=>t.wish+"@"+t.slot.day));
  return [...tickets.map(t=>({type:"meet",id:t.id,title:t.title,day:t.slot.day,time:t.slot.time,
    done:t.status==="done",who:t.status==="done"?"已赴约":t.offer?"原约定 · 改期待确认":"已约好",note:t.slot.place})),
    ...state.wishes.filter(w=>w.due&&!linked.has(w.id+"@"+w.due)).map(w=>({
      type:"wish",id:w.id,day:w.due,title:w.content,done:w.completed,who:w.completed?"已实现":"心愿",author:w.author
    })),
    ...state.wishes.flatMap(w=>(w.plan.steps||[]).filter(s=>s.due&&(!w.completed||s.checkedBy)).map(s=>({
      type:"wish",id:w.id,day:s.due,title:s.title,done:!!s.checkedBy,author:s.author,note:w.content,
      who:(s.owner?state.profiles[s.owner]?.name:"一起")+" · "+(s.checkedBy?"已完成":"计划步骤")
    })))];
}
function upcoming() {
  const today=todayKey(),year=+today.slice(0,4);
  const next=rowsOf("plan").map(r=>({...r,type:"plan",day:calendarRules.nextOpen(r,today)})).filter(r=>r.day);
  return [...occasions(),...datedCommitments().filter(r=>!r.done),...next].map(r=>{
    let target=r.day;
    if (r.anniversary&&target===today) target=anniversaryIn(r.day,year+1);
    else if (r.annual&&target<today) {
      target=anniversaryIn(r.day,year);
      if (target<today) target=anniversaryIn(r.day,year+1);
    }
    const diff=daysFrom(target);
    const when=diff<0?"已过 "+(-diff)+" 天":diff===0?"今天":diff===1?"明天":"还有 "+diff+" 天";
    return {...r,target,diff,lead:r.lead??1,when,label:r.title+" · "+when+(r.time?" "+r.time:"")};
  }).filter(r=>r.type==="event"||r.diff>=0).sort((a,b)=>(a.diff<0)-(b.diff<0)||a.diff-b.diff||(a.time||"").localeCompare(b.time||""));
}
function monthEntries(month) {
  const events=occasions().map(r=>{
    const day=r.annual?anniversaryIn(r.day,+month.slice(0,4)):r.day;
    if (r.anniversary&&day===r.day) return {...r,title:"在一起的第一天",firstDay:true};
    return {...r,day};
  });
  const letters=rowsOf("letter").map(r=>({type:"timepost",id:r.id,title:r.title||"神秘来信",
    day:r.day,time:postTime(r.arriveAt).slice(-5),who:"时光邮局"}));
  const plans=rowsOf("plan").flatMap(r=>calendarRules.monthDays(r,month).map(day=>{
    const status=calendarRules.status(r,day);
    return {...r,type:"plan",day,done:status==="done",skipped:status==="skip"};
  }));
  return [...events,...datedCommitments(),...letters,...plans].filter(r=>r.day.startsWith(month)).sort(scheduleOrder);
}

// Store just the date in the URL. Titles, notes and the selected category stay private to the page.
const calendarUrl=day=>pagePath("calendar")+(day.length===7?"?month=":"?day=")+day;
function calendarSelection() {
  const query=new URLSearchParams(location.search);
  const day=query.get("day"),month=query.get("month");
  if (day>="1900-01-01"&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day)&&+day.slice(8)<=calendarRules.monthEnd(day.slice(0,7)))
    return {month:day.slice(0,7),day};
  if (month>="1900-01"&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return {month,day:""};
  return {month:todayKey().slice(0,7),day:todayKey()};
}
function scheduleLink(day,label,glyph="") {
  return `<a class="link" href="${calendarUrl(day)}" data-page="calendar" data-day="${day}">${glyph?icon(glyph):""}${esc(label)}</a>`;
}
function goCalendarDay(day) {
  calendarFilter="all";
  if (tab==="calendar") return setCalendarDate(day);
  history.pushState(null,"",calendarUrl(day));
  navigate("calendar",true);
}
function setCalendarDate(day,focus=false) {
  const before=calendarSelection().month;
  history.replaceState(null,"",calendarUrl(day));
  renderBook();
  if (focus) document.querySelector('[data-do=calDay][data-value="'+day+'"]')?.focus({preventScroll:true});
  const current=day.slice(0,7);
  if (before!==current&&motionEnabled()) {
    $("monthSheet").animate([{opacity:.38,transform:`translateX(${current>before?12:-12}px)`},{opacity:1,transform:"none"}],
      {duration:270,easing:paperEase});
  }
  enterPage([$("agendaBody")],6);
}
function shiftCalendar(step) {
  const d=new Date(calendarSelection().month+"-01");
  d.setUTCMonth(d.getUTCMonth()+step);
  if (d.getUTCFullYear()>=1900&&d.getUTCFullYear()<=9999) setCalendarDate(d.toISOString().slice(0,7));
}
const calendarWeekday=day=>"星期"+"日一二三四五六"[new Date(day).getUTCDay()];
const leadLabel=lead=>lead<0?"不提醒":lead===0?"当天提醒":`提前 ${lead} 天提醒`;
const recurringPlan=r=>r.repeat&&r.repeat!=="none";
function monthSheet(month,selected,rows) {
  const grouped=Object.groupBy(rows,r=>r.day),size=calendarRules.monthEnd(month);
  const padding=(new Date(month+"-01").getUTCDay()+6)%7;
  return `<div id="monthSheet"><div class="month-bar">
    <label class="month-title">${month.slice(0,4)} 年 ${+month.slice(5)} 月 ${icon("chevron-down")}
      <input id="monthPicker" type="month" min="1900-01" max="9999-12" aria-label="选择月份" value="${month}"></label>
    <div class="quick">${doBtn("calMonth","上个月","chevron-left","icon","-1")}
      ${doBtn("calToday","今天","","link")}${doBtn("calMonth","下个月","chevron-right","icon","1")}</div></div>
    <div class="planner-grid">
      ${[..."一二三四五六日"].map(d=>`<b>周${d}</b>`).join("")}
      ${"<i></i>".repeat(padding)}${Array.from({length:size},(_,i)=>{
        const day=month+"-"+pad(i+1),today=day===todayKey();
        const list=grouped[day]||[],live=list.filter(r=>!r.skipped&&!r.done);
        const sorted=[...live,...list.filter(r=>r.done||r.skipped)];
        const label=`${day} ${calendarWeekday(day)}，${list.length?list.length+" 项，"+sorted.map(r=>r.title).join("、"):"没有安排"}`;
        return `<button type="button" data-do="calDay" data-value="${day}" aria-label="${esc(label)}" ${today?'aria-current="date"':""}
          aria-pressed="${selected===day}"><span>${i+1}</span>
          <div class="sheet-entries">${sorted.slice(0,2).map(r=>`<em data-entry="${r.type}" class="${r.done||r.skipped?"inactive":""}">${esc(r.title)}</em>`).join("")}
          ${list.length>2?`<small>+${list.length-2}</small>`:""}</div>
        </button>`;
      }).join("")}${"<i></i>".repeat((7-(padding+size)%7)%7)}</div>
    <div class="cal-legend" role="group" aria-label="按类型筛选">${Object.entries(scheduleKinds).map(([k,v])=>
      `<button data-do="calFilter" data-value="${k}" aria-pressed="${calendarFilter===k}">${k==="all"?"":`<i data-entry="${k}"></i>`}${v}</button>`).join("")}</div>
  </div>`;
}
function agendaItem(r) {
  let line=r.who,actions="",tools="";
  if (r.type==="plan") {
    const own=isMe(r),both=r.who==="一起",cycle=recurringPlan(r);
    const value=[r.id,r.day,r.rev||0].join("|");
    line=[both?"一起":state.profiles[r.author].name+"的日程",cycle?repeatLabels[r.repeat]:"",leadLabel(r.lead??1)].filter(Boolean).join(" · ");
    if (r.skipped) {
      line+=" · 已跳过";
      if (own) actions=doBtn("calReopen","恢复这次","undo-2","link",value);
    } else if (own||both) {
      actions=r.done?doBtn("calReopen","撤销完成","undo-2","link",value):doBtn("calFinish",cycle?"完成这次":"完成","check","link",value);
      if (cycle&&own&&!r.done) actions+=doBtn("calSkip","跳过这次","skip-forward","link",value);
    }
    if (r.done) line+=" · 已完成";
    if (own) tools=doBtn("editSchedule",cycle?"编辑系列":"编辑日程","pencil","icon",r.id)+
      doBtn("removeSchedule",cycle?"删除整个系列":"删除日程","trash-2","icon",r.id);
  } else if (r.type==="meet") actions=doBtn("openDate","查看约会票","ticket","link",r.id);
  else if (r.type==="event") {
    line=r.firstDay?"相伴起点":"纪念日 · "+leadLabel(r.lead);
    actions=goPage("events","查看纪念日","link","calendar-heart");
    if (r.day>=todayKey()) actions+=doBtn("occasionDate","约会","tickets","link",r.day);
  } else if (r.type==="wish") actions=doBtn("viewWish","查看计划","sparkles","link",r.id);
  else if (r.type==="timepost") actions=doBtn("locatePost","看信封","mail","link",r.id);
  return `<article class="agenda-item ${r.done||r.skipped?"inactive":""}" data-entry="${r.type}">
    <div class="agenda-line"><time>${r.time||"全天"}</time><b>${esc(r.title)}</b><div>${tools}</div></div>
    <p>${esc(line)}</p>${r.note?`<p class="agenda-note">${esc(r.note)}</p>`:""}
    ${actions?`<div class="agenda-links">${actions}</div>`:""}</article>`;
}
function agendaPanel(day,month,rows) {
  const list=day?rows.filter(r=>r.day===day):rows;
  let last="";
  const items=list.map(r=>{
    const title=!day&&r.day!==last?`<button data-do="calDay" data-value="${r.day}" class="link agenda-date">${dayLabel(r.day)} · ${calendarWeekday(r.day)}</button>`:"";
    last=r.day;
    return title+agendaItem(r);
  }).join("");
  const empty=calendarFilter==="all"?"还没有安排":`没有${scheduleKinds[calendarFilter]}`;
  return `<section id="dayAgenda">
    <header><div><h2>${day?dayLabel(day):"全月安排"}</h2><p>${day?calendarWeekday(day)+" · ":""}${list.length} 项</p></div>
      ${day?doBtn("calDay","看整月","list","link",month):doBtn("calToday","回到今天","calendar-days","link")}</header>
    <div id="agendaBody" data-scope="${day||month}-${calendarFilter}">${items||`<div class="cal-blank">${icon("calendar-plus")}<p>${day?"这一天":"这个月"}${empty}</p>
      ${calendarFilter==="all"?doBtn("plan","添加日程","plus","link"):doBtn("calFilter","清除筛选","x","link","all")}</div>`}</div>
    ${day&&day>todayKey()?`<div class="agenda-letter">${doBtn("letterDay","寄信到这一天","mail-plus","link",day)}</div>`:""}
  </section>`;
}
const memoryDate=day=>day.replaceAll("-"," . ");
function memoryCountdown(diff) {
  return diff===0?"就是今天":`${diff<0?"已过":"还有"} <strong>${Math.abs(diff)}</strong> 天`;
}
function countdownPrint(next) {
  if (!next) return "";
  return `<section class="occasion-print">${townPicture("events")}
    <div><p>${memoryDate(next.target)}</p><h3>${esc(next.title)}</h3>
      <b>${memoryCountdown(next.diff)}</b>
    </div>${scheduleLink(next.target,"看这一天","arrow-up-right")}</section>`;
}
function nextMeeting(now=Date.now()) {
  // An offer is only a proposal. Keep the confirmed slot until both agree.
  return rowsOf("meet").filter(t=>t.status==="accepted"&&t.slot?.start>=now)
    .sort((a,b)=>a.slot.start-b.slot.start)[0];
}
function meetingPrint(ticket) {
  if (!ticket) return "";
  const {slot,offer,title,id}=ticket;
  const date=slot.day===todayKey()?"今天":slot.day.slice(0,4)===todayKey().slice(0,4)?dayLabel(slot.day):slot.day.replaceAll("-",".");
  const reply=needsDateReply(ticket);
  return `<section class="meeting-print" data-start="${slot.start}">
    <div><p>${offer?"原约定 · 改期待确认":"下次见面"}　${scheduleLink(slot.day,date+" "+slot.time,"arrow-up-right")}</p>
    <h2>${esc(title)}</h2><div>${doBtn("openDate",reply?"看改期请求":"看约会票","ticket","link",id)}
      ${slot.place?`<span title="${esc(slot.place)}">${esc(slot.place)}</span>`:""}</div></div></section>`;
}
function calendarPage() {
  const {day,month}=calendarSelection(),today=todayKey();
  const all=monthEntries(month),rows=all.filter(r=>calendarFilter==="all"||r.type===calendarFilter);
  const next=upcoming().find(r=>r.type==="event"&&r.diff>=0),meeting=nextMeeting();
  const pending=rowsOf("meet").filter(t=>needsDateReply(t)&&t!==meeting);
  return `<div class="planner">
    <header class="planner-head"><div><h1>共同日历</h1>
      <p>今天 ${dayLabel(today)} · ${calendarWeekday(today)} · 北京时间</p></div>
      <div>${doBtn("inviteDay","发起约会","tickets","outline",day>=today?day:"")}${addBtn("plan","新建日程")}</div>
    </header>
    ${meetingPrint(meeting)}
    ${pending.length?`<div class="planner-invites">${pending.map(t=>doBtn("openDate",`${t.slot?"改期待确认":"新邀请"} · ${t.title}　${dateLabel(t.offer)}`,"ticket","link",t.id)).join("")}</div>`:""}
    <div class="planner-layout"><section class="planner-left">
      ${monthSheet(month,day,rows)}
      <div class="planner-foot">${goPage("events","管理纪念日","link","calendar-heart")}
        ${goPage("dates","约会票夹","link","ticket")}${goPage("moods","心情日历","link","smile")}</div>
    </section><aside>${agendaPanel(day,month,rows)}${countdownPrint(next)}</aside></div>
  </div>`;
}
function mountCalendar() {
  const picker=$("monthPicker");
  picker.onchange=()=>{
    if (picker.validity.valid&&picker.value) setCalendarDate(picker.value);
  };
  const sheet=$("monthSheet");
  sheet.onkeydown=e=>{
    if (e.target.dataset.do!=="calDay") return;
    const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
    if (!step) return;
    e.preventDefault();
    const day=addDays(e.target.dataset.value,step);
    if (day.length===10&&day>="1900-01-01") setCalendarDate(day,true);
  };
  let touch;
  const grid=sheet.querySelector(".planner-grid");
  grid.onpointerdown=e=>{
    touch=e.isPrimary&&e.pointerType==="touch"?{x:e.clientX,y:e.clientY,id:e.pointerId}:null;
  };
  grid.onpointercancel=()=>{touch=null;};
  grid.onpointerup=e=>{
    if (!touch||touch.id!==e.pointerId) return;
    const x=e.clientX-touch.x,y=e.clientY-touch.y;
    touch=null;
    if (Math.abs(x)>55&&Math.abs(x)>Math.abs(y)*1.5) shiftCalendar(x<0?1:-1);
  };
}
function eventPage() {
  const events=upcoming().filter(r=>r.type==="event"),next=events.find(r=>r.diff>=0);
  return `<div class="planner"><header class="planner-head">
    <div><h1>纪念日</h1><p>从 ${memoryDate(state.space.since)} 起 · 相伴 ${daysTogether()} 天</p></div>
    <div>${goPage("calendar","共同日历","outline","calendar-days")}${addBtn("event","新增纪念日")}</div></header>
    ${pairPageShelf(true)}
    <div class="planner-layout occasion-layout"><section class="occasion-list">${events.map(r=>`<article>
      <time><b>${r.target.slice(8)}</b>${+r.target.slice(5,7)} 月</time>
      <div><h3>${esc(r.title)}</h3><p>${r.target.slice(0,4)} 年 · ${r.annual?"每年":"单次"} · ${leadLabel(r.lead)}</p>
        <div class="agenda-links">${scheduleLink(r.target,"看日历","calendar-days")}
          <button type="button" data-do="startMoment" data-event="${esc(r.birthdayOf?"birthday:"+r.birthdayOf:r.id||"")}" data-label="${esc(r.title)}" data-value="${r.target}" class="link">${icon("book-open")}双人纪念页</button>
          ${r.diff>=0?doBtn("occasionDate","约会","ticket","link",r.target)+doBtn("gift","准备礼物","gift","link",r.target):""}</div></div>
      <div class="occasion-actions"><b>${r.when}</b><div>${r.id&&isMe(r)?doBtn("editOccasion","编辑纪念日","pencil","icon",r.id)+
        doBtn("removeOccasion","删除纪念日","trash-2","icon",r.id):r.anniversary?doBtn("since","修改相伴日期","pencil","icon"):""}</div></div>
    </article>`).join("")}</section><aside>${countdownPrint(next)}
      <p class="cal-help">按北京时间计算。2 月 29 日的纪念日在平年按 2 月 28 日计算。</p>
      ${goPage("milestone","查看相伴里程碑","link","flag")}</aside></div></div>`;
}

function scheduleEditor(title,fields,label,action) {
  openEditor(title,fields,label,action);
  $("modal").dataset.kind="calendar";
}
function leadField(lead) {
  return `<div class="schedule-lead">${selectBox("remind","站内提醒",[["same","当天"],["early","提前提醒"],["off","不提醒"]],lead<0?"off":lead===0?"same":"early")}
    ${inputBox("lead","提前天数","number",lead>0?lead:1,"required min=1 max=90")}</div>`;
}
function watchLead() {
  const {remind,lead}=$("editor").elements;
  remind.onchange=()=>{lead.closest("label").hidden=lead.disabled=remind.value!=="early";};
  remind.onchange();
}
const chosenLead=data=>data.remind==="off"?-1:data.remind==="same"?0:Number(data.lead);
function watchScheduleConflict(exclude) {
  const {day,time}=$("editor").elements;
  const hint=document.createElement("p");
  hint.className="schedule-conflict";
  hint.setAttribute("role","status");
  time.closest("label").parentElement.after(hint);
  function check() {
    const date=day.value,at=time.value;
    hint.textContent="";
    if (!date||!at||!day.validity.valid||!time.validity.valid) return;
    const conflicts=monthEntries(date.slice(0,7)).filter(r=>
      (r.type==="meet"||r.type==="plan")&&r.id!==exclude&&r.day===date&&r.time===at&&!r.done&&!r.skipped);
    if (!conflicts.length) return;
    const more=conflicts.length>1?`等 ${conflicts.length} 项安排`:"";
    hint.textContent=`${date} ${at} 已有「${conflicts[0].title}」${more}，仍可继续安排。`;
  }
  day.addEventListener("input",check);
  time.addEventListener("input",check);
  check();
}
function editPlan(title="",note="",row=null) {
  const {month,day}=calendarSelection();
  const start=tab==="calendar"?day||(month===todayKey().slice(0,7)?todayKey():month+"-01"):todayKey();
  const fields=inputBox("title","安排","text",row?.title||title,'required maxlength="60" placeholder="比如，一起去逛花市"')+
    `<div class="schedule-pair">${inputBox("day","开始日期","date",row?.day||start,"required min=1900-01-01 max=9999-12-31")}
      ${inputBox("time","时间（北京，可选）","time",row?.time||"","")}</div>
      <div class="schedule-pair">${selectBox("who","参与人",["一起",["个人","个人（对方可见）"]],row?.who)}
      ${selectBox("repeat","重复",Object.entries(repeatLabels),row?.repeat||"none")}</div>
      <div id="repeatSettings">${inputBox("until","重复至（可留空）","date",row?.until||"","max=9999-12-31")}
        <p class="sub" id="repeatHint"></p></div>
      ${leadField(row?.lead??1)}
      <label>备注（可选）<textarea name="note" maxlength="180">${esc(row?.note??note)}</textarea></label>
      <p class="sub">${row&&recurringPlan(row)?"编辑会应用到整个系列，仅保留修改后仍有安排的日期的完成与跳过记录。":"两人都能看到日程。共同日程可由任一人完成。"}提醒显示在首页和双人提醒中。</p>`;
  scheduleEditor(row?recurringPlan(row)?"编辑整个系列":"编辑日程":"写进共同日历",fields,row?"保存修改":"保存日程",async data=>{
    const payload={...data,lead:chosenLead(data),until:data.repeat==="none"?"":data.until};
    if (row) Object.assign(payload,{id:row.id,rev:row.rev||0});
    await saveTogether("plan",payload);
    if (tab==="calendar") {
      const target=row&&day&&calendarRules.matches(payload,day)?day:data.day;
      goCalendarDay(target);
    }
    toast(row?"日程已修改。":"已写进共同日历。");
  });
  watchLead();
  watchScheduleConflict(row?.id);
  const form=$("editor").elements;
  function repeatSettings() {
    $("repeatSettings").hidden=form.until.disabled=form.repeat.value==="none";
    form.until.min=form.day.value;
    $("repeatHint").textContent=({daily:"每天一次，包含结束当天。",weekly:"每周在相同星期重复。",
      monthly:"若当月没有这一天，安排在月末。下个月仍按原日期计算。",yearly:"闰日安排在平年按 2 月 28 日计算。"})[form.repeat.value]||"";
  }
  form.repeat.onchange=form.day.onchange=repeatSettings;
  repeatSettings();
}
function editOccasion(row) {
  scheduleEditor(row?"编辑纪念日":"新增纪念日",inputBox("title","纪念日名称","text",row?.title||"")+
    `<div class="schedule-pair">${dateBox(row?.day||todayKey(),"required min=1900-01-01 max=9999-12-31")}
    ${selectBox("annual","重复",["每年","仅一次"],row?.annual===false?"仅一次":"每年")}</div>`+
    leadField(row?.lead??7)+`<p class="sub">按北京时间在首页和双人提醒中提示，不会推送到手机系统。</p>`,
    row?"保存修改":"保存纪念日",async data=>{
      await saveTogether("event",{title:data.title,day:data.day,annual:data.annual==="每年",lead:chosenLead(data),
        ...(row&&{id:row.id,rev:row.rev||0})});
      toast("纪念日已保存。");
    });
  watchLead();
}
function markSchedule(value,status) {
  const [id,day,rev]=value.split("|");
  return saveTogether("planstate",{id,day,status,rev:Number(rev)});
}
function removeSchedule(kind,id) {
  const row=rowsOf(kind).find(r=>r.id===id);
  const type=kind==="event"?"纪念日":recurringPlan(row)?"整个重复系列（包括完成记录）":"日程";
  if (confirm(`将${type}「${row.title}」移到回收站？7 天内可以恢复。`)) return saveTogether("remove",{id,rev:row.rev||0});
}
Object.assign(extraPages,{calendar:calendarPage,events:eventPage});
Object.assign(extraActions,{
  calDay:key=>setCalendarDate(key===calendarSelection().day?key.slice(0,7):key),
  calToday:()=>goCalendarDay(todayKey()),
  calMonth:value=>shiftCalendar(+value),
  calFilter:value=>{calendarFilter=value;renderBook();enterPage([$("agendaBody")],6);},
  plan:()=>editPlan(),
  editSchedule:id=>editPlan("","",rowsOf("plan").find(r=>r.id===id)),
  calFinish:value=>markSchedule(value,"done"),
  calReopen:value=>markSchedule(value,"open"),
  calSkip:value=>markSchedule(value,"skip"),
  removeSchedule:id=>removeSchedule("plan",id),
  event:()=>editOccasion(),
  editOccasion:id=>editOccasion(rowsOf("event").find(r=>r.id===id)),
  removeOccasion:id=>removeSchedule("event",id),
  occasionDate:day=>inviteEditor({day})
});
