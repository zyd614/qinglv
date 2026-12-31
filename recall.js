"use strict";

const recallKinds={all:"全部",daily:"日常",trip:"旅行",meet:"约会",little:"百件事",duet:"合拍",letter:"信件",gift:"礼物"};
const recallTargets={daily:"dailies",trip:"trips",meet:"dates",little:"hundred",duet:"photo",letter:"letters",gift:"gifts"};
const recallView={};
function resetRecall() {
  Object.assign(recallView,{query:"",day:"",month:"",photosOnly:false,kind:"all",limit:24,source:"",top:0});
}
resetRecall();
function routeRecall(target,historyMove) {
  if (tab==="recall") recallView.top=window.scrollY;
  if (target!==recallView.source||tab!=="recall") recallView.source="";
  if (!historyMove&&target==="recall") resetRecall();
}
const recallText=s=>s.normalize("NFKC").toLowerCase().trim();

// Only index records visible in this member response. No copy is kept across synchronizations.
function recallEntries() {
  const posts=new Map(state.dailies.map(p=>[p.id,p]));
  const entries=new Map();
  function add(kind,id,day,title,parts,ids,related=[]) {
    const key=kind+":"+id;
    const photos=[...new Set(ids)].map(i=>posts.get(i)).filter(p=>p?.image);
    const note=parts.filter(Boolean).join(" · ");
    const text=recallText([title,note,day].join(" "));
    const links=new Set([...related,...photos.map(p=>"daily:"+p.id)]);
    entries.set(key,{key,kind,id,day,title,note,photos,text,links});
  }
  for (const p of state.dailies) {
    add("daily",p.id,stampDay(p.createdAt),p.content||"留下一张照片",[state.profiles[p.author]?.name],[p.id]);
  }
  for (const t of rowsOf("trip")) add("trip",t.id,t.day,t.title,[t.note],t.photos||[t.photo]);
  const notes=Object.groupBy(rowsOf("meetnote"),r=>r.ticket);
  for (const t of rowsOf("meet")) {
    if (t.status!=="done"||!t.slot) continue;
    const memos=notes[t.id]||[];
    add("meet",t.id,t.slot.day,t.title,[t.slot.place,...memos.map(n=>n.content)],
      memos.map(n=>n.photo),t.item?["little:"+t.item]:[]);
  }
  for (const item of littleItems()) {
    if (item.done) add("little",item.key,item.done.day,item.title,item.notes.map(n=>n.content),item.notes.map(n=>n.photo));
  }
  const links=Object.groupBy(rowsOf("pairlink"),r=>r.day);
  const shots=state.together.photos.filter(p=>posts.get(p.id)?.image);
  for (const [day,duet] of Object.entries(Object.groupBy(shots,p=>p.day))) {
    const ids=duet.map(p=>p.id);
    const paired=duet.length===2;
    const targets=(links[day]||[]).filter(r=>paired&&r.photos.every(id=>ids.includes(id))).map(r=>r.target);
    add("duet",day,day,duet[0].subject||"每日合拍",[paired?"两个人的视角":"一张照片"],ids,targets);
  }
  // Even the sender only sees opened items in the shared memory search.
  for (const r of rowsOf("letter")) if (r.ready&&r.opened)
    add("letter",r.id,r.day,r.title,[r.content],[r.photo],r.replyTo?["letter:"+r.replyTo]:[]);
  const replies=new Map(rowsOf("giftreply").map(r=>[r.gift,r.content]));
  for (const r of rowsOf("gift")) if (r.opened)
    add("gift",r.id,r.day,r.title,[r.content,replies.get(r.id)],[]);
  // A date alone is not a link. Follow actual references so unrelated outings stay separate.
  for (const row of entries.values()) {
    for (const key of row.links) entries.get(key)?.links.add(row.key);
  }
  return entries;
}
function recallMatches(entries,filters) {
  const words=recallText(filters.query).split(/\s+/).filter(Boolean);
  const hits=new Set(),include=new Set();
  for (const row of entries.values()) {
    if (words.every(w=>row.text.includes(w))) {
      hits.add(row.key);
      include.add(row.key);
    }
  }
  if (words.length) {
    for (const key of include) {
      for (const next of entries.get(key).links) if (entries.has(next)) include.add(next);
    }
  }
  const used=new Set();
  return [...entries.values()].filter(row=>include.has(row.key)&&(!filters.day||row.day===filters.day)&&
      (!filters.month||row.day.startsWith(filters.month))&&(!filters.photosOnly||row.photos.length>0)&&
      (filters.kind==="all"||filters.kind===row.kind))
    .sort((a,b)=>b.day.localeCompare(a.day)||Number(hits.has(b.key))-Number(hits.has(a.key)))
    .map(row=>({...row,related:!hits.has(row.key),photos:row.photos.filter(p=>!used.has(p.id)&&used.add(p.id))}));
}

function recallPage() {
  const {query,day,kind}=recallView;
  return `<section class="recall">
    <header><h1>找回忆</h1>${goPage("yearbook","年度回忆册","link","book-heart")}</header>
    <div class="recall-controls" role="search" aria-label="搜索两个人的回忆">
      <label>${icon("search")}<input type="search" autocomplete="off" maxlength="80" id="recallQuery" value="${esc(query)}" placeholder="试试地点，或那天的一句话" aria-label="地点或关键词"></label>
      <label>${icon("calendar-days")}<input type="date" id="recallDay" aria-label="按日期查找" value="${esc(day)}"></label>
      ${doBtn("clearRecall","清空","rotate-ccw","link")}
    </div>
    <div class="recall-more">
      <label>月份 <input type="month" id="recallMonth" min="1900-01" value="${esc(recallView.month)}"></label>
      <button type="button" class="link" data-do="recallPhotos" aria-pressed="${recallView.photosOnly}">${icon("images")}只看有图</button>
      ${doBtn("randomRecall","随机翻一条","dices","link")}</div>
    <div class="recall-kinds" role="group" aria-label="记录类型">${Object.entries(recallKinds).map(([key,label])=>
      `<button type="button" data-do="recallKind" data-value="${key}" aria-pressed="${kind===key}">${label}</button>`).join("")}</div>
    <div id="recallResults">${recallResults()}</div>
  </section>`;
}
function recallResults() {
  const rows=recallMatches(recallEntries(),recallView);
  if (!rows.length) {
    const filtered=recallView.photosOnly||recallView.month||recallView.query||recallView.day||recallView.kind!=="all";
    return `<div class="recall-empty"><img src="/camera.svg" alt="">
      <h2>${filtered?"这次没找到":"还没有回忆"}</h2>
      <p>${filtered?"试试城市名，或换一天看看。":"先写一篇日常，或拍下今天的风景。"}</p>
      ${filtered?doBtn("clearRecall","查看全部记录","rotate-ccw","outline"):goPage("dailies","去写日常","primary","feather")}</div>`;
  }
  const picks=new Set(rowsOf("chapter").map(r=>r.entry));
  const limit=recallView.limit;
  let day="";
  const list=rows.slice(0,limit).map(r=>{
    const first=day!==r.day;
    day=r.day;
    const pick=r.kind==="daily"?doBtn("pickRecall",picks.has(r.id)?"查看月精选":"选入月精选",
      picks.has(r.id)?"book-open":"bookmark","link",r.id):"";
    const media=r.photos.map(p=>`<button type="button" class="recall-photo" data-do="pickRecall" data-value="${p.id}"
      aria-label="查看照片与月精选选项"><img loading="lazy" alt="${esc(p.content.slice(0,45)||"当天的照片")}" src="${esc(p.image)}"></button>`).join("");
    return `${first?`<h2><time datetime="${day}">${day.replaceAll("-"," . ")}</time></h2>`:""}
      <article class="recall-entry">
        <div><div class="recall-type"><span>${recallKinds[r.kind]}${r.related?" · 关联记录":""}</span>${pick}</div>
          <button type="button" class="recall-open" data-do="openRecall" data-value="${esc(r.key)}">
            <span><b>${esc(r.title)}</b>${r.note?`<small>${esc(r.note)}</small>`:""}</span>${icon("arrow-up-right")}</button>
        </div>${media?`<div class="recall-film">${media}</div>`:""}
      </article>`;
  }).join("");
  return `<p class="recall-count" role="status">${rows.length} 条记录${rows.some(r=>r.related)?"，含关联记录":""}</p>
    ${list}${rows.length>limit?doBtn("moreRecall","再往前翻","chevron-down","outline"):""}`;
}
function recallFocus() {
  const input=document.activeElement;
  if (!["recallQuery","recallDay"].includes(input?.id)) return;
  const {id,selectionStart,selectionEnd}=input;
  return ()=>{
    $(id).focus({preventScroll:true});
    if (selectionStart!=null) $(id).setSelectionRange(selectionStart,selectionEnd);
  };
}
function refreshRecall(changes) {
  Object.assign(recallView,{limit:24},changes);
  for (const el of document.querySelectorAll(".recall-kinds button")) {
    el.setAttribute("aria-pressed",String(el.dataset.value===recallView.kind));
  }
  $("recallMonth").value=recallView.month;
  $("recallDay").value=recallView.day;
  document.querySelector('[data-do="recallPhotos"]').setAttribute("aria-pressed",String(recallView.photosOnly));
  $("recallResults").innerHTML=recallResults();
  icons();
  if ("kind" in changes) enterPage([$("recallResults")],5);
}
function mountRecall() {
  $("recallQuery").oninput=e=>refreshRecall({query:e.target.value});
  $("recallDay").onchange=e=>refreshRecall({day:e.target.value,month:""});
  $("recallMonth").onchange=e=>refreshRecall({day:"",month:e.target.value});
  if (journalUI.newPage&&recallView.top) window.scrollTo({top:recallView.top,behavior:"instant"});
}

async function openRecall(key) {
  const screen=$("recallResults");
  if (key.startsWith("trip:")&&!$("mapScripts").dataset.ready) await loadGroup("mapScripts");
  if (!screen?.isConnected) return;
  const row=recallEntries().get(key);
  if (!row) return toast("这条记录已经不可用。");
  const {kind,id}=row;
  recallView.source=recallTargets[kind];
  if (kind==="gift") return openGift(id);
  if (kind==="letter") {
    navigate("letters");
    return openPost(id);
  }
  if (kind==="duet") return openDuet(id);
  if (kind==="little") return openLittle(id);
  if (kind==="meet") return showDate(dateById(id));
  if (kind==="trip") {
    resetTravel();
    atlas.year=row.day.slice(0,4);
    atlas.city=cityName(row.title);
    tripCollection();
    atlas.focus=id;
    return navigate("trips");
  }
  resetDailyFilters();
  const post=state.dailies.find(p=>p.id===id);
  const day=dateKey(post.createdAt);
  Object.assign(journalUI,{dailyDate:day,dailyMonth:day.slice(0,7)});
  locateDiary(id);
  navigate("dailies");
  revealDiary(id);
}
function pickRecall(id) {
  const post=state.dailies.find(p=>p.id===id);
  if (!post) return toast("这篇日常已经不可用。");
  const [year,month]=stampDay(post.createdAt).split("-").map(Number);
  const chapter=rowsOf("chapter").find(r=>r.year===year&&r.month===month);
  const chosen=chapter?.entry===id;
  const hint=chosen?"已是这个月的精选。":chapter?.entry?"将替换这个月的精选，原日常和旁注都会保留。":"两个人都能在年度回忆册里看到这一页。";
  openEditor(`${year} 年 · ${month} 月精选`, `<div class="recall-preview">
    ${post.image?`<img src="${esc(post.image)}" alt="精选照片">`:""}
    <p>${esc(post.content)}</p><small>${hint}</small></div>`,chosen?"翻到这一页":"选入月精选",async()=>{
      if (!chosen) await saveTogether("chapter",{year,month,entry:id,note:chapter?.note||"",rev:chapter?.rev||0});
      if (tab!=="recall"||!state?.space) return;
      viewOptions.year=year;
      bookLeaf=month;
      recallView.source="yearbook";
      navigate("yearbook");
    });
  $("modal").dataset.kind="collection";
}
Object.assign(extraActions,{
  clearRecall:()=>{
    $("recallQuery").value=$("recallDay").value="";
    refreshRecall({query:"",day:"",month:"",photosOnly:false,kind:"all"});
  },
  revisitDay:day=>{
    const days=[...new Set(state.dailies.map(r=>stampDay(r.createdAt)))];
    if (!days.length) return;
    const target=day||days[Math.floor(Math.random()*days.length)];
    navigate("recall");
    refreshRecall({day:target});
  },
  recallPhotos:()=>refreshRecall({photosOnly:!recallView.photosOnly}),
  randomRecall:()=>{
    const rows=recallMatches(recallEntries(),recallView);
    if (!rows.length) return toast("当前条件下没有回忆，换个条件试试。");
    return openRecall(rows[Math.floor(Math.random()*rows.length)].key);
  },
  recallKind:kind=>refreshRecall({kind}),
  moreRecall:()=>refreshRecall({limit:recallView.limit+24}),
  backToRecall:()=>history.back(),
  openRecall,pickRecall
});
