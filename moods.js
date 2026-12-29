"use strict";
const moodPeople=()=>[state.user,partner()];
const moodEntries=()=>rowsOf("mood").filter(r=>r.mood);
const moodReplies=()=>new Map(rowsOf("moodreply").map(r=>[r.entry,r]));
const moodOn=(day,author=state.user.id)=>state.together.rows.find(r=>r.kind==="mood"&&r.mood&&r.day===day&&r.author===author);
const moodPath=day=>pagePath("moods")+"?day="+day;
const gestureIcon=gesture=>["heart","ear","party-popper","coffee"][togetherCatalog.moodGestures.indexOf(gesture)];
let moodView;
function resetMoodPage() {
  moodView={review:false,filter:"",person:""};
}
resetMoodPage();

function moodAlert() {
  const unread=rowsOf("moodreply").filter(r=>!isMe(r)&&!r.seen).sort((a,b)=>b.updated-a.updated);
  if (unread.length) return ["moods",`${partner().name} 回应了你的心情${unread.length>1?" · "+unread.length+" 条未读":""}`,unread[0].day];
  const entry=moodOn(todayKey(),partner().id);
  if (entry?.need&&!moodReplies().has(entry.id)) return ["moods",`${partner().name} 在今天的心情里写下了一个小愿望`,entry.day];
}
function openMoodDay(day) {
  resetMoodPage();
  if (tab==="moods") chooseMoodDay(day);
  else {
    history.pushState(null,"",moodPath(day));
    navigate("moods",true);
  }
  showMoodNotes();
}
function showMoodNotes() {
  if (matchMedia("(max-width:860px)").matches)
    $("moodDateNotes").scrollIntoView({block:"start",behavior:motionEnabled()?"smooth":"instant"});
}
function moodSelection() {
  const {day,month}=calendarSelection();
  if (month>todayKey().slice(0,7)||day>todayKey()) return todayKey();
  if (day) return day;
  return moodEntries().filter(r=>r.day.startsWith(month)).map(r=>r.day).sort().at(-1)||month+"-01";
}
function chooseMoodDay(day,focus=false) {
  if (day>todayKey()||day<"1900-01-01") return;
  const before=moodSelection();
  history.replaceState(null,"",moodPath(day));
  renderBook();
  if (focus) document.querySelector(".mood-grid [aria-pressed=true]")?.focus({preventScroll:true});
  if (before.slice(0,7)!==day.slice(0,7)) enterPage([$("moodMonth")],8);
  enterPage([$("moodDateNotes")],6);
}
function moodMonth(delta) {
  if (!delta) {
    resetMoodPage();
    return chooseMoodDay(todayKey());
  }
  const month=moodSelection().slice(0,7),d=new Date(month+"-01");
  d.setUTCMonth(d.getUTCMonth()+delta);
  if (d.getUTCFullYear()<1900||d.getUTCFullYear()>9999) return;
  jumpMoodMonth(d.toISOString().slice(0,7));
}
function jumpMoodMonth(next) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(next)||next<"1900-01"||next>todayKey().slice(0,7))
    throw new Error("请选择本月或以前的月份。");
  const last=moodEntries().filter(r=>r.day.startsWith(next)).map(r=>r.day).sort().at(-1);
  chooseMoodDay(next===todayKey().slice(0,7)?todayKey():last||next+"-01");
}
function moodCalendar(day,entries,replies) {
  const month=day.slice(0,7),first=month+"-01",people=moodPeople();
  const days=Object.groupBy(entries,r=>r.day);
  const cells=Array.from({length:calendarRules.monthEnd(month)},(_,i)=>{
    const date=addDays(first,i),list=days[date]||[];
    const pair=people.map(p=>list.find(r=>r.author===p.id));
    const unread=pair[0]&&replies.get(pair[0].id)?.seen===false;
    const description=pair.map((r,j)=>r?people[j].name+" "+r.mood:"").filter(Boolean).join("，");
    const label=esc(dayLabel(date)+(description?"，"+description:"")+(unread?"，有新回应":""));
    return `<button type="button" data-do="moodDay" data-value="${date}" aria-label="${label}" title="${label}"
      aria-pressed="${date===day}" ${date===todayKey()?'aria-current="date"':""} ${date>todayKey()?"disabled":""}>
      <span>${i+1}${unread?'<i class="mood-mail"></i>':""}</span>
      <span class="mood-pair">${pair.map(r=>r?moodStamp(r.mood):"<i></i>").join("")}</span></button>`;
  }).join("");
  return `<section class="mood-sheet"><div id="moodGrid" class="mood-grid">${Array.from("一二三四五六日",d=>`<b>${d}</b>`).join("")}
    ${"<i></i>".repeat((new Date(first).getUTCDay()+6)%7)}${cells}</div>
    <div class="mood-key">${people.map((p,i)=>`<span>${avatar(p)}<b title="${esc(p.name)}">${esc(p.name)}</b>${i?"右":"左"}</span>`).join("")}
    ${entries.some(r=>isMe(r)&&replies.get(r.id)?.seen===false)?'<span><i class="mood-mail"></i>新回应</span>':""}</div></section>`;
}
function moodConversation(p,record,reply,day) {
  const own=state.user.id===p.id;
  const today=day===todayKey();
  const action=own?doBtn("writeMood",record?"编辑":today?"记录心情":"补记心情","pen-line","link",day):
    record?doBtn("respondMood",reply?"修改回应":"回应","message-circle-heart","link",record.id):"";
  return `<article class="mood-record">
    <header>${avatar(p)}<b>${esc(p.name)}</b>${record?`<span>${moodStamp(record.mood)}${esc(record.mood)}</span>`:""}${action}</header>
    ${record?`${record.note?`<p>${esc(record.note)}</p>`:""}
    ${record.need?`<div class="mood-need">${icon("heart")} ${esc(record.need)}</div>`:""}`:
      `<p class="sub">${today?own?"今天过得怎么样？":"等你来分享今天的心情。":"这一天还没有记录。"}</p>`}
    ${reply?`<div class="mood-response">
      <b>${icon(gestureIcon(reply.gesture))}${nameOf(reply.author)} · ${esc(reply.gesture)}</b>
      ${reply.note?`<p>${esc(reply.note)}</p>`:""}
      ${reply.sourceRev!==(record.rev||0)?"<small>这条回应之后，心情有过修改。</small>":""}
      <div>${own&&!reply.seen?doBtn("moodReceived","收到了","check","link",reply.id):`<small>${reply.seen?"已收到":"已送出"}</small>`}
      ${!own?doBtn("withdrawMoodReply","撤回","","link",record.id):""}</div></div>`:""}
    ${own&&record?doBtn("clearMood","移除这条心情","trash-2","mood-remove link",record.id):""}
    </article>`;
}
function moodDayNotes(day,entries,replies) {
  const records=entries.filter(r=>r.day===day);
  const title=(day===todayKey()?"今天 · ":"")+dayLabel(day);
  return `<aside id="moodDateNotes" class="mood-notes">
    ${moodLandscape(records)}
    <div class="mood-date"><h2>${title}</h2>${day!==todayKey()?doBtn("moodMonth","回到今天","","link",0):
      goPage("kiss","送一份想念","link","heart")}</div>
    ${moodPeople().map(p=>{
      const r=records.find(e=>e.author===p.id);
      return moodConversation(p,r,replies.get(r?.id),day);
    }).join("")}
    </aside>`;
}
function moodRecap(entries,replies) {
  const days=Object.values(Object.groupBy(entries,r=>r.day));
  const pairDays=days.filter(list=>list.length===2);
  const same=pairDays.filter(([a,b])=>a.mood===b.mood).length;
  const people=moodPeople();
  const counts=people.map(p=>entries.filter(r=>r.author===p.id));
  const byFeeling=togetherCatalog.moodChoices.map(m=>({m,n:counts.map(list=>list.filter(r=>r.mood===m).length)}));
  const top=Math.max(1,...byFeeling.flatMap(r=>r.n));
  const visible=entries.filter(r=>(!moodView.person||r.author===moodView.person)&&(!moodView.filter||r.mood===moodView.filter))
    .sort((a,b)=>b.day.localeCompare(a.day)||b.updated-a.updated);
  return `<section class="mood-summary">
    <div class="mood-tally">${[[days.length,"天有记录"],[pairDays.length,"天都写了"],[same,"天心情相同"],[entries.filter(r=>replies.has(r.id)).length,"条回应"]]
      .map(([n,s])=>`<span><strong>${n}</strong>${s}</span>`).join("")}</div>
    <div class="mood-people">${people.map((p,i)=>`<span>${esc(p.name)} · ${counts[i].length} 天</span>`).join("")}</div>
    <div class="mood-chart">${byFeeling.map(({m,n})=>`<button data-do="filterFeeling" data-value="${m}" aria-pressed="${moodView.filter===m}"
      aria-label="${m}，${nameOf(people[0].id)} ${n[0]} 天，${nameOf(people[1].id)} ${n[1]} 天">
      <span>${moodStamp(m)}${m}</span><span>${n.map(v=>`<progress max="${top}" value="${v}"></progress>`).join("")}</span><small>${n.join(" / ")}</small>
      </button>`).join("")}</div><p class="sub">点选一种心情，回看那几天。再点一次查看全部。</p></section>
    <aside class="mood-archive"><div class="mood-date"><h2>${moodView.filter||"所有心情"} · ${visible.length}</h2>
      <select id="moodPerson" aria-label="按记录人筛选"><option value="">两个人</option>${people.map(p=>`<option value="${p.id}" ${moodView.person===p.id?"selected":""}>${esc(p.name)}</option>`).join("")}</select></div>
      <div class="mood-history">${visible.map(r=>`<button data-do="moodDay" data-value="${r.day}">${moodStamp(r.mood)}
        <span><small>${dayLabel(r.day)}　${nameOf(r.author)} · ${r.mood}</small>
        <b>${esc(r.note||r.need||r.mood)}</b></span>${replies.has(r.id)?icon("message-circle-heart"):icon("chevron-right")}</button>`).join("")||
          blank(entries.length?"这个月没有符合筛选条件的记录。":"这个月还没有心情记录。","cloud-sun")}</div>
    </aside>`;
}
function moodPage() {
  const day=moodSelection(),month=day.slice(0,7);
  const entries=moodEntries().filter(r=>r.day.startsWith(month)),replies=moodReplies();
  const review=moodView.review;
  const writing=review?todayKey():day;
  const writeLabel=writing===todayKey()?moodOn(writing)?"编辑今天":"记录今天":(moodOn(writing)?"编辑 ":"补记 ")+(+writing.slice(5,7))+"/"+(+writing.slice(8));
  return `<div class="mood-page"><header class="pair-heading"><h1>心情日历</h1>
    <div>${doBtn("writeMood",writeLabel,"pen-line","primary",writing)}</div></header>
    <div class="mood-nav"><div class="mood-month"><button data-do="pickMoodMonth" title="选择月份"><b>${month.slice(0,4)} 年 ${Number(month.slice(5))} 月</b>${icon("chevron-down")}</button>
      ${doBtn("moodMonth","上个月","chevron-left","icon",-1)}
      ${month===todayKey().slice(0,7)?`<button class="icon" disabled aria-label="下个月">${icon("chevron-right")}</button>`:doBtn("moodMonth","下个月","chevron-right","icon",1)}
      ${day!==todayKey()?doBtn("moodMonth","今天","","link",0):""}</div>
      <div class="mood-toggle">${["月历","回顾"].map((label,i)=>`<button data-do="moodTab" data-value="${i}" aria-pressed="${review===!!i}">${label}</button>`).join("")}</div>
    </div>
    <div class="mood-spread" id="moodMonth">${review?moodRecap(entries,replies):
      moodCalendar(day,entries,replies)+moodDayNotes(day,entries,replies)}</div></div>`;
}
function mountMoods() {
  const grid=$("moodGrid");
  if ($("moodPerson")) $("moodPerson").onchange=e=>{moodView.person=e.target.value;renderBook();};
  if (!grid) return;
  grid.onkeydown=e=>{
    const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
    if (!step||!e.target.dataset.value) return;
    e.preventDefault();
    chooseMoodDay(addDays(e.target.dataset.value,step),true);
  };
  let touch=null;
  grid.ontouchstart=e=>{touch=e.touches.length===1?e.touches[0]:null;};
  grid.ontouchend=e=>{
    if (!touch) return;
    const dx=e.changedTouches[0].clientX-touch.clientX,dy=e.changedTouches[0].clientY-touch.clientY;
    touch=null;
    if (Math.abs(dx)>58&&Math.abs(dx)>1.5*Math.abs(dy)) {
      if (dx<0&&moodSelection().slice(0,7)===todayKey().slice(0,7)) return;
      moodMonth(dx<0?1:-1);
    }
  };
}
function moodPayload(day,row) {
  return {day,today:todayKey(),id:row?.id||"",rev:row?.rev||0};
}
async function quickMood(mood) {
  const day=todayKey(),entry=moodOn(day);
  if (entry?.mood===mood) return clearMood(entry);
  await change("mood","PATCH",{...moodPayload(day,entry),mood});
}
async function clearMood(entry) {
  if (!entry||!isMe(entry)) return;
  const hasReply=moodReplies().has(entry.id);
  if (!confirm(`移除 ${dayLabel(entry.day)} 的心情${hasReply?"和收到的回应":""}？移除后无法恢复。`)) return;
  await change("mood","PATCH",{...moodPayload(entry.day,entry),mood:""});
  toast("已移除这一天的心情。");
}
function moodNoteBox(value,label,placeholder) {
  return `<label>${label}<textarea name="note" rows="3" maxlength="180" placeholder="${placeholder}">${esc(value||"")}</textarea></label>`;
}
function moodRadio(key,value,checked,content) {
  return `<label><input type="radio" name="${key}" value="${value}" ${checked?"checked":""} required><span>${content}</span></label>`;
}
function writeMood(day) {
  const entry=moodOn(day),payload=moodPayload(day,entry);
  const today=day===todayKey();
  const options=togetherCatalog.moodChoices.map(m=>moodRadio("mood",m,m===entry?.mood,moodStamp(m)+m)).join("");
  openEditor(today?"今天过得怎么样？":`${day.replaceAll("-"," · ")} 的心情`,
    `<fieldset class="feeling-choices"><legend>选一个心情</legend>${options}</fieldset>
    ${moodNoteBox(entry?.note,"想让对方知道的事","可选，写下一两句话")}
    <fieldset class="feeling-choices needs"><legend>希望对方怎么陪你</legend>
    ${["",...togetherCatalog.moodNeeds].map(n=>moodRadio("need",n,n===(entry?.need||""),n||"没有特别需要")).join("")}</fieldset>
    <p class="sub">${today?"保存后会更新首页和信箱的今日心情。":"补记仅更新这一天，今天的心情不变。"}短笺和陪伴意愿在双人空间里可见。</p>`,
    "保存心情",async values=>{
      await change("mood","PATCH",{...payload,...values});
      if (tab==="moods") {
        resetMoodPage();
        chooseMoodDay(day);
      }
      toast(today?"已记下今天的心情。":"已保存这一天的心情。");
    });
  $("modal").dataset.kind="mood";
}
function replyPayload(entry,reply) {
  return {id:entry.id,sourceRev:entry.rev||0,replyId:reply?.id||"",rev:reply?.rev||0};
}
function respondMood(id) {
  const entry=moodEntries().find(r=>r.id===id),reply=moodReplies().get(id);
  if (!entry||isMe(entry)) return;
  const preset={"听我说说":"我在听","想要抱抱":"抱抱你","一起庆祝":"为你开心","想打电话":"陪着你","想静一静":"陪着你"};
  const chosen=reply?.gesture||preset[entry.need]||(entry.mood==="开心"?"为你开心":"抱抱你");
  openEditor(`回应${state.profiles[entry.author].name}的心情`,
    `<div class="mood-quote">${moodStamp(entry.mood)}<div><b>${dayLabel(entry.day)} · ${entry.mood}</b>
    ${entry.note?`<p>${esc(entry.note)}</p>`:""}${entry.need?`<small>${esc(entry.need)}</small>`:""}</div></div>
    <fieldset class="feeling-choices"><legend>想对你说</legend>
    ${togetherCatalog.moodGestures.map(g=>moodRadio("gesture",g,g===chosen,icon(gestureIcon(g))+g)).join("")}</fieldset>
    ${moodNoteBox(reply?.note,"再捎一句话","可选，写给对方")}`,
    reply?"保存回应":"送出回应",async values=>{
      await saveTogether("moodreply",{...replyPayload(entry,reply),...values});
      toast("回应留在了这一天。");
      enterPage([document.querySelector(".mood-response")]);
    });
  $("modal").dataset.kind="mood";
}
extraPages.moods=moodPage;
Object.assign(extraActions,{
  writeMood,respondMood,
  clearMood:id=>clearMood(moodEntries().find(r=>r.id===id)),
  withdrawMoodReply:id=>{
    const entry=moodEntries().find(r=>r.id===id),reply=moodReplies().get(id);
    if (entry&&reply&&isMe(reply)&&confirm("撤回你写的这条回应？"))
      return saveTogether("moodreply",{...replyPayload(entry,reply),remove:true});
  },
  moodReceived:async id=>{
    const reply=rowsOf("moodreply").find(r=>r.id===id);
    if (!reply) return;
    await saveTogether("moodseen",{id,rev:reply.rev});
    toast("对方会看到你已收到这份回应。");
  },
  moodTab:v=>{moodView.review=v==="1";renderBook();enterPage([$("moodMonth")]);},
  pickMoodMonth:()=>{
    openEditor("选择月份",inputBox("month","查看哪一个月","month",moodSelection().slice(0,7),
      'required min="1900-01" max="'+todayKey().slice(0,7)+'"'),"查看",({month})=>jumpMoodMonth(month));
    $("modal").dataset.kind="mood";
  },
  moodDay:day=>{
    moodView.review=false;
    chooseMoodDay(day,true);
    showMoodNotes();
  },
  moodMonth:v=>moodMonth(Number(v)),
  filterFeeling:v=>{moodView.filter=moodView.filter===v?"":v;renderBook();enterPage([document.querySelector(".mood-history")]);}
});
