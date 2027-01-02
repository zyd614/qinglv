"use strict";

const journalUI = {
  dailyDate: "", dailyMonth: "", dailyFilter: "all",dailyPage:0,
  mailMode: "all", mailSearch: "", wishMode: "all", wishCategory: "全部",
  draft: "", viewerId: null, newPage: true, mailBottom: false, calendarOpen: false,
};

const wishKinds = {
  "日常": "coffee", "旅行": "plane", "美食": "utensils",
  "约会": "ticket", "成长": "sprout", "纪念": "gift",
};
const moodColors = ["peach","honey","sky","lilac"];
const pad = value => String(value).padStart(2, "0");
const dateKey = ms => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
};
const dayLabel = date => `${+date.slice(5,7)} 月 ${+date.slice(8)} 日`;
const clockText = ms => new Date(ms).toLocaleTimeString("zh-CN", { hour:"2-digit", minute:"2-digit", hour12:false });
const dayTitle = key => key === localToday() ? "今天" :
  (key.slice(0,4) === localToday().slice(0,4) ? "" : key.slice(0,4)+" 年 ") + dayLabel(key);
const photos = () => state.dailies.filter(post => post.image);
const ownAnswer = () => state.messages.find(note => note.day === state.prompt.day && note.author === state.user.id);
const dailyAnswers = () => state.messages.filter(note => note.day === state.prompt.day);

function cmd(key, label, glyph, style = "soft", value = "") {
  return `<button type="button" class="${style}" data-cmd="${key}" data-value="${escapeText(value)}"
    title="${escapeText(label)}" aria-label="${escapeText(label)}">${glyph ? icon(glyph) : ""}${style.includes("icon") ? "" : escapeText(label)}</button>`;
}

function segments(key, values, selected, label) {
  return `<div class="segments" role="group" aria-label="${label}">${values.map(([value,name,glyph]) =>
    `<button type="button" data-cmd="${key}" data-value="${value}" aria-pressed="${value===selected}">${glyph ? icon(glyph) : ""}${name}</button>`
  ).join("")}</div>`;
}

function renderBook() {
  const arriving=journalUI.newPage;
  if (arriving) expandedDailies.clear();
  const searchFocus=!arriving&&tab==="recall"&&recallFocus();
  const planMark=arriving?history.state?.position:planPosition();
  const homeOffset=!arriving&&tab==="home"&&window.scrollY;
  const log = $("conversation");
  const fromEnd = log ? log.scrollHeight - log.scrollTop - log.clientHeight : 0;
  const previousScroll = log?.scrollTop || 0;
  const agendaPane=!arriving&&tab==="calendar"&&$("agendaBody");
  const agendaScroll=agendaPane?.scrollTop;
  const previous=$("journal").dataset.page;
  $("journal").dataset.page = tab;
  document.title=pageInfo[tab][0]+" · "+state.site.title;
  const agenda=upcoming(),updates=ourUpdates(agenda);
  if (tab==="home") $("homeGreeting").innerHTML=shoreGreeting(agenda);
  renderJournalContent(renderSection(updates,agenda),arriving);
  observeDailyText();
  afterSection(updates.length);
  if (agendaScroll&&agendaPane.dataset.scope===$("agendaBody")?.dataset.scope) $("agendaBody").scrollTop=agendaScroll;
  if (tab === "messages") {
    const pane = $("conversation");
    pane.scrollTop = journalUI.newPage || journalUI.mailBottom || fromEnd < 60 ? pane.scrollHeight : previousScroll;
    journalUI.mailBottom = false;
    updateMailTools();
  }
  journalUI.newPage = false;
  updateSignals();
  checkReadSoon();
  icons();
  if (homeOffset) window.scrollTo({top:homeOffset,behavior:"instant"});
  restorePlanView(planMark);
  if (searchFocus) searchFocus();
  // Measure anchors before the entrance transform shifts their bounding rectangles.
  if (arriving&&tab==="album") restoreAlbumPosition();
  if (arriving&&tab==="dailies"&&samePlanSpace(history.state?.diarySource))
    revealDiary(history.state.diarySource.id);
  if (arriving) animateJournal(previous);
}

function recordActions(item) {
  const label = item.starred ? "取消收藏" : "收藏";
  return `<div class="record-actions">
    ${tab==="messages"?doBtn("replyNote","引用回复","reply","icon",item.id)+doBtn("reactNote","表情回应","smile-plus","icon",item.id):""}
    <button type="button" data-star="${item.id}" aria-pressed="${item.starred}" title="${label}" aria-label="${label}">${icon("star")}</button>
    <button type="button" data-report="${item.id}" title="${item.reported?"已反馈":"向管理员反馈"}"
      aria-label="${item.reported?"已反馈":"向管理员反馈"}" ${item.reported?"disabled":""}>${icon(item.reported?"check":"flag")}</button>
  </div>`;
}

// Only remember measured proportions in this document, never the image bytes.
const photoRatios=new Map();
function rememberPhotoRatio(id,width,height) {
  if (!id||!(width>0&&height>0)||!Number.isFinite(width/height)) return;
  if (photoRatios.size>=512&&!photoRatios.has(id)) photoRatios.delete(photoRatios.keys().next().value);
  photoRatios.set(id,Math.min(2.4,Math.max(.65,width/height)));
}
function renderJournalContent(html,arriving,page=$("page")) {
  if (!["dailies","home","album","messages","memories"].includes(tab)) {
    page.innerHTML=html;
    return;
  }
  // A star toggle, comment or longer album page should keep already decoded photos.
  const existing=new Map();
  if (!arriving) for (const photo of page.querySelectorAll("img[data-journal-photo]")) {
    existing.set(photo.dataset.journalPhoto,photo);
  }
  const template=document.createElement("template"),reused=[];
  template.innerHTML=html;
  for (const fresh of template.content.querySelectorAll("img[data-journal-photo]")) {
    const old=existing.get(fresh.dataset.journalPhoto);
    if (old&&old.getAttribute("src")===fresh.getAttribute("src")) {
      old.alt=fresh.alt;
      if (old.dataset.loaded==="failed") markPhotoFailed(fresh.parentElement);
      // Keep live images out of the template's separate document to avoid new requests.
      const slot=document.createComment("");
      fresh.replaceWith(slot);
      reused.push([slot,old]);
      existing.delete(old.dataset.journalPhoto);
    } else if (fresh.parentElement.classList.contains("snapshot")) {
      const ratio=photoRatios.get(fresh.parentElement.dataset.photo);
      if (ratio) fresh.style.aspectRatio=String(ratio);
    }
  }
  page.replaceChildren(template.content);
  for (const [slot,photo] of reused) slot.replaceWith(photo);
}
function journalPhoto(item,style) {
  const loading=style==="cover-shot"?'loading="eager" fetchpriority="high"':'loading="lazy"';
  return `<img data-journal-photo="${style}-${item.id}" ${loading} decoding="async"
    alt="${escapeText(item.content.slice(0,60)||"日常照片")}" src="${escapeText(item.image)}">
    <span class="photo-wait" aria-hidden="true">${icon("image")}<span>重试</span></span>`;
}
document.addEventListener("load",event=>{
  const photo=event.target;
  if (!photo.matches?.("img[data-journal-photo]")) return;
  photo.dataset.loaded="true";
  const button=photo.closest("[data-photo]");
  if (!button) return;
  rememberPhotoRatio(button.dataset.photo,photo.naturalWidth,photo.naturalHeight);
  if (button.dataset.photoLabel) {
    button.setAttribute("aria-label",button.dataset.photoLabel);
    delete button.dataset.photoLabel;
  }
},true);
function markPhotoFailed(button) {
  button.dataset.photoLabel??=button.getAttribute("aria-label");
  button.setAttribute("aria-label","重新加载照片");
}
document.addEventListener("error",event=>{
  const photo=event.target;
  if (!photo.matches?.("img[data-journal-photo]")) return;
  const button=photo.closest("[data-photo]");
  if (!button) return;
  markPhotoFailed(button);
  photo.dataset.loaded="failed";
},true);
function retryJournalPhoto(button) {
  const photo=button.querySelector('img[data-loaded="failed"]');
  if (!photo) return false;
  delete photo.dataset.loaded;
  photo.loading="eager";
  photo.src=photo.getAttribute("src");
  // The home date stamp may be waiting for the same image as the cover.
  if (button.classList?.contains("cover-shot")) {
    const thumb=document.querySelector(".today-feature img[data-journal-photo]");
    if (thumb?.src===photo.src&&!thumb.naturalWidth) thumb.src=photo.src;
  }
  return true;
}
function imageButton(item, style = "snapshot") {
  const managed=["cover-shot","mail-picture","tile"].includes(style)||
    (style==="snapshot"&&["home","dailies","memories"].includes(tab));
  return `<button type="button" data-photo="${item.id}" class="${style}" aria-label="查看${escapeText(state.profiles[item.author].name)}的照片">
    ${managed?journalPhoto(item,style):`<img loading="lazy" alt="${escapeText(item.content.slice(0,60) || "日常照片")}" src="${escapeText(item.image)}">`}
  </button>`;
}

function authorStamp(item) {
  const profile = state.profiles[item.author];
  return `<div class="meta">${avatar(profile)}<div><strong>${escapeText(profile.name)}</strong>
    <time>${dayTitle(dateKey(item.createdAt))} · ${clockText(item.createdAt)}</time></div>${recordActions(item)}</div>`;
}

const expandedDailies=new Set();
let dailyTextObserver;
function observeDailyText() {
  dailyTextObserver?.disconnect();
  const copies=document.querySelectorAll(".post .diary-text");
  if (!copies.length) return;
  const measure=copy=>{
    if (!copy.isConnected||!copy.clientHeight) return;
    const toggle=copy.nextElementSibling;
    toggle.hidden=toggle.getAttribute("aria-expanded")!=="true"&&copy.scrollHeight<=copy.clientHeight+1;
  };
  if (window.ResizeObserver) {
    dailyTextObserver??=new ResizeObserver(rows=>rows.forEach(row=>measure(row.target)));
    copies.forEach(copy=>dailyTextObserver.observe(copy));
  } else copies.forEach(measure);
}
function toggleDailyText(button,open) {
  const copy=button.previousElementSibling;
  if (open) expandedDailies.add(button.dataset.value);
  else expandedDailies.delete(button.dataset.value);
  button.setAttribute("aria-expanded",String(open));
  button.querySelector("span").textContent=open?"收起":"展开全文";
  copy.classList.toggle("folded",!open);
  if (!open&&copy.getBoundingClientRect().top<0) copy.scrollIntoView({block:"center",behavior:"instant"});
  if (open&&motionEnabled()) copy.animate([{opacity:.62},{opacity:1}],{duration:180,easing:paperEase});
}
function postCard(item, home = false) {
  const open=expandedDailies.has(item.id);
  const foldable=home||tab==="dailies";
  const content=escapeText(item.content);
  const body=!content?"":!foldable?`<p>${content}</p>`:
    `<p class="diary-text ${open?"":"folded"}" id="entry-${item.id}">${content}</p>
      <button type="button" class="read-daily" data-cmd="readDaily" data-value="${item.id}"
        aria-expanded="${open}" aria-controls="entry-${item.id}" ${open?"":"hidden"}>
        <span>${open?"收起":"展开全文"}</span>${icon("chevron-down")}</button>`;
  return `<article class="post paper ${home?"preview-post":""}">${authorStamp(item)}
    ${item.image ? home&&item.id===$("coverPhoto").dataset.photoId?
      '<button type="button" class="link diary-original" data-photo="'+item.id+'">查看原图</button>':imageButton(item) : ""}
    ${body}</article>`;
}

function promptCard() {
  const answers = dailyAnswers();
  const responded = ownAnswer();
  const label = responded ? "查看回答" : answers.length ? "我也来答" : "写下回答";
  return `<section class="prompt paper">
    <div class="ribbon">${icon("messages-square")} 今日一问 <time>${state.prompt.day.slice(5).replace("-"," / ")}</time></div>
    <h3>${escapeText(state.prompt.question)}</h3>
    <div class="prompt-bottom">
      <div class="respondents">${[state.user,partner()].map(p => `<span class="${answers.some(a=>a.author===p.id)?"has-reply":""}">${avatar(p)}</span>`).join("")}
        <small>${answers.length} / 2 人已答</small></div>
      ${cmd(responded?"todayAnswers":"answer",label,responded?"arrow-right":"pen-line","link")}
    </div></section>`;
}

function moodCard() {
  const other = partner();
  const line = other.mood ? `${escapeText(other.name)} 此刻的心情 · ${escapeText(other.mood)}` : `等 ${escapeText(other.name)} 来分享心情`;
  return `<section class="mood-paper paper">
    <div class="paper-head"><h2>此刻心情</h2><small>${state.user.mood ? "我 · "+escapeText(state.user.mood) : "选一个心情"}</small></div>
    <div class="moods">${Object.entries(moods).map(([name,glyph],i) =>
      `<button class="${moodColors[i]}" data-mood="${name}" aria-pressed="${state.user.mood===name}">${icon(glyph)}${name}</button>`).join("")}</div>
    <div class="other-mood">${avatar(other)}<p>${line}</p></div>
    <div class="mood-shortcuts">${doBtn("writeMood",state.user.mood?"写心情短笺":"更多心情","pen-line","link",todayKey())}
      ${goPage("moods","心情日历","link","calendar-days")}</div></section>`;
}

function diaryWeek(posts) {
  const days=Array.from({length:7},(_,i)=>addDays(todayKey(),i-6));
  const weekly=Object.groupBy(posts.filter(p=>p.createdAt>=Date.parse(days[0]+"T00:00:00+08:00")),p=>stampDay(p.createdAt));
  const count=days.filter(day=>weekly[day]?.length).length;
  if (!count) return "";
  return `<section class="diary-week"><div class="paper-head"><h2>这七天</h2>
    <small>留下了 ${count} 天日常</small></div><div class="diary-strip">
    ${days.map(d=>{
      const entries=weekly[d]||[],pic=entries.find(p=>p.image);
      const title=d+"，"+(entries.length?entries.length+" 篇日常":"查看当天日历");
      const content=`<span>${pic?`<img alt="" loading="lazy" data-journal-photo="strip-${pic.id}" src="${esc(pic.image)}">`:entries.length?icon("feather"):icon("minus")}</span>
        <small>${d===todayKey()?"今天":+d.slice(8)}</small>`;
      return entries.length?`<button data-do="revisitDay" data-value="${d}" aria-label="${title}">${content}</button>`:
        `<a href="${calendarUrl(d)}" data-day="${d}" data-page="calendar" aria-label="${title}">${content}</a>`;
    }).join("")}</div></section>`;
}

function homePage(updates,agenda) {
  const {dailies,user,wishes}=state,other=partner();
  const pending=wishes.filter(w=>!w.completed);
  const next=pending.filter(w=>w.due).sort((a,b)=>a.due.localeCompare(b.due))[0]||pending[0];
  const birthdays=[user,other].filter(p=>p.birthday);
  // The first diary can feature above the shortcuts. Never repeat that entry in the feed.
  const covered=$("coverPhoto").dataset.photoId;
  const recent=dailies.filter((r,i)=>r.id!==covered&&(i!==0||covered||updates.length||interactionFeed().some(item=>!item.seen))).slice(0,3);
  const diary=recent.length?`<section class="home-diary">
    <div class="paper-head"><h2>日常片段</h2>${tabLink("dailies","全部日常")}</div>
    ${recent.map(r=>postCard(r,true)).join("")}</section>`:"";
  const occasions=birthdays.length||next?`<section class="paper upcoming">
    <div class="paper-head"><h2>一起期待</h2>${goPage("calendar","日历","link","calendar-days")}</div>
    ${birthdays.map(p=>`<div class="occasion">${icon("cake-slice")}
      <span>${escapeText(p.name)}的生日</span><small>${birthdayText(p.birthday)}</small></div>`).join("")}
    ${next?`<button class="occasion" data-do="viewWish" data-value="${next.id}">${icon("sparkles")}<span>${esc(next.content)}</span>
      <small>${next.due?dayLabel(next.due):"心愿单"} ${icon("chevron-right")}</small></button>`:""}
  </section>`:"";
  return todayTogether(updates,agenda)+`<div class="home-grid">
    <div class="home-column">${diary||promptCard()}${occasions}</div>
    <aside class="home-column">${diary?promptCard():""}${moodCard()}${diaryWeek(dailies)}</aside>
  </div>`;
}

function emptyDiary(filtered) {
  return `<div class="empty paper">
    <img src="/camera.svg" alt=""><h3>${filtered?"这里还没有手记":"第一篇日常，留给今天"}</h3>
    <p>${filtered?"换个日期或筛选条件，看看其他回忆。":"下班路上的晚霞、刚出炉的面包，或是刚才想起对方的那个瞬间。"}</p>
    ${filtered?cmd("resetDiary","查看全部","rotate-ccw"):action("post","记录这一刻","feather","soft")}</div>`;
}

function monthGrid() {
  const month = journalUI.dailyMonth || localToday().slice(0,7);
  const [year,m] = month.split("-").map(Number);
  const length = new Date(year,m,0).getDate();
  const blanks = (new Date(year,m-1,1).getDay()+6)%7;
  const dates = new Set(state.dailies.map(item => dateKey(item.createdAt)));
  return `<section class="calendar paper ${journalUI.calendarOpen?"opened":""}">
    <div class="paper-head"><h3>${year} 年 ${m} 月</h3><div>
      ${cmd("month","上个月","chevron-left","icon","-1")}
      ${cmd("month","下个月","chevron-right","icon","1")}</div></div>
    <div class="dates">${Array.from("一二三四五六日").map(d=>`<span>${d}</span>`).join("")}
      ${"<i></i>".repeat(blanks)}
      ${Array.from({length},(_,i)=>{
        const key=month+"-"+pad(i+1);
        const has=dates.has(key);
        return `<button data-cmd="day" data-value="${key}" title="${key}" class="${key===localToday()?"current":""}"
          aria-pressed="${journalUI.dailyDate===key}" ${has?"":"disabled"}>${i+1}</button>`;
      }).join("")}
    </div>
    <div class="calendar-foot"><span>有记录的日子</span>${cmd("month","回到本月","","link","0")}</div>
  </section>`;
}

function filteredDays() {
  const {dailyDate,dailyFilter} = journalUI;
  return state.dailies.filter(post =>
    (!dailyDate || dateKey(post.createdAt)===dailyDate) &&
    (dailyFilter==="all" || (dailyFilter==="stars" ? post.starred : (post.author===state.user.id)===(dailyFilter==="mine"))));
}

const diaryBatch=12;
function diarySlice(items,requested) {
  const count=Math.max(1,Math.ceil(items.length/diaryBatch));
  const page=Math.max(0,Math.min(count-1,Math.trunc(requested)||0));
  const start=page*diaryBatch;
  return {count,page,rows:items.slice(start,start+diaryBatch)};
}
function locateDiary(id) {
  const post=state.dailies.find(item=>item.id===id);
  if (!post) return false;
  let index=filteredDays().indexOf(post);
  if (index<0) {
    resetDailyFilters();
    index=state.dailies.indexOf(post);
  }
  journalUI.dailyPage=Math.floor(index/diaryBatch);
  journalUI.calendarOpen=false;
  return true;
}
function revealDiary(id) {
  const row=document.querySelector(`.diary-main [data-daily="${CSS.escape(id)}"] .post`);
  if (!row) return;
  const copy=row.querySelector(".diary-text.folded");
  if (copy&&copy.scrollHeight>copy.clientHeight+1) {
    copy.nextElementSibling.hidden=false;
    toggleDailyText(copy.nextElementSibling,true);
  }
  row.tabIndex=-1;
  row.focus({preventScroll:true});
  row.scrollIntoView({block:row.offsetHeight>innerHeight*.74?"start":"center",behavior:"instant"});
  row.classList.add("is-source");
  setTimeout(()=>row.classList.remove("is-source"),2200);
}
function diaryPager(items,{page,count},bottom=false) {
  if (count<2) return "";
  const step=(target,label,glyph)=>`<button type="button" data-cmd="diaryPage" data-value="${target}" ${target<0||target>=count?"disabled":""}>
    ${target<page?icon(glyph):""}${label}${target>page?icon(glyph):""}</button>`;
  const index=bottom?`<span>${page+1} / ${count}</span>`:`<select id="diaryJump" aria-label="按页首日期跳到日常">
    ${Array.from({length:count},(_,i)=>`<option value="${i}" ${i===page?"selected":""}>${i+1} / ${count}　${dateKey(items[i*diaryBatch].createdAt).replaceAll("-",".")}</option>`).join("")}
    </select>`;
  return `<div class="diary-pages" role="group" aria-label="日常翻页">
    ${step(page-1,"较新","chevron-left")}${index}${step(page+1,"更早","chevron-right")}
  </div>`;
}
function turnDiaryPage(value) {
  journalUI.dailyPage=Number(value);
  renderBook();
  const picker=$("diaryJump");
  picker?.focus({preventScroll:true});
  picker?.closest(".diary-pages").scrollIntoView({block:"start",behavior:"instant"});
  enterPage(Array.from(document.querySelectorAll(".diary-main .day-row")).slice(0,3),4);
}
function datedTimeline(items) {
  let previous="";
  const source=history.state?.diarySource;
  return items.map(item=>{
    const key=dateKey(item.createdAt);
    const date=key===previous ? "" : `<div class="day-stamp"><strong>${key.slice(8)}</strong><span>${+key.slice(5,7)} 月</span></div>`;
    previous=key;
    const back=samePlanSpace(source)&&source.id===item.id?
      cmd("albumBack","返回相册","arrow-left","link diary-back"):"";
    return `<div class="day-row" data-daily="${item.id}"><div class="rail">${date}</div>
      <div class="day-body">${back}${postCard(item)}</div></div>`;
  }).join("");
}

function dailyPage() {
  if (journalUI.newPage&&samePlanSpace(history.state?.diarySource)) locateDiary(history.state.diarySource.id);
  const {dailyFilter,dailyDate}=journalUI;
  const items=filteredDays();
  const slice=diarySlice(items,journalUI.dailyPage);
  journalUI.dailyPage=slice.page;
  const allPhotos=photos();
  return `<header class="chapter">
    <div><h1>日常</h1><p>${state.dailies.length} 篇手记<span>·</span>${allPhotos.length} 张照片</p></div>
    ${action("post","写日常","feather")}
  </header>
  <div class="diary-grid">
    <div class="diary-main">
      <div class="paper-head switches">${segments("dailyMode",[["timeline","时间线","list"],["album","相册","layout-grid"]],"timeline","日常视图")}
        <div class="quick">
          ${cmd("calendar","记录日历","calendar-days","icon mobile-calendar")}
          <select id="dailyFilter" aria-label="筛选作者或收藏">
            ${[["all","全部日常"],["mine","我写的"],["other","对方写的"],["stars","我的收藏"]].map(([k,v])=>`<option value="${k}" ${dailyFilter===k?"selected":""}>${v}</option>`).join("")}
          </select>
        </div>
      </div>
      ${dailyDate?cmd("day",dailyDate.replaceAll("-","."),"x","soft clear-date",""):""}
      ${diaryPager(items,slice)}
      ${datedTimeline(slice.rows) || emptyDiary(dailyDate||dailyFilter!=="all")}
      ${diaryPager(items,slice,true)}
    </div>
    <aside class="diary-side">${monthGrid()}
      ${allPhotos.length ? `<section class="little-album paper"><div class="paper-head"><h3>相册一角</h3>
         ${cmd("album","全部照片","arrow-up-right","link")}</div>
         <div class="thumbs">${allPhotos.slice(0,6).map(item=>imageButton(item,"tile")).join("")}</div></section>`:""}
    </aside>
  </div>`;
}

function resetDailyFilters() {
  Object.assign(journalUI,{dailyDate:"",dailyMonth:"",dailyFilter:"all",dailyPage:0,calendarOpen:false});
}

function filteredNotes() {
  const {mailMode, mailSearch} = journalUI;
  const term = mailSearch.trim().toLocaleLowerCase();
  return state.messages.filter(note => {
    if (mailMode === "stars" && !note.starred) return false;
    if (mailMode === "answers" && !note.question) return false;
    if (mailMode === "pictures" && !note.image) return false;
    return !term || [noteSummary(note), note.question, state.profiles[note.author].name]
      .some(value => value?.toLocaleLowerCase().includes(term));
  }).reverse();
}
function conversation() {
  const {mailMode,mailSearch}=journalUI;
  const items=filteredNotes();
  const sources=items.some(n=>n.replyTo)?new Map(state.messages.map(n=>[n.id,n])):null;
  if (!items.length) {
    const filtered = mailMode !== "all" || mailSearch.trim();
    return `<div class="empty">${townPicture("printMail")}
      <h3>${filtered?"没有找到这类留言":"写下第一封信"}</h3>
      <p>${filtered?"换个关键词，或者回到所有留言。":"今天的好消息、突然的想念，都可以写在这里。"}</p>
      ${filtered?cmd("allMail","全部留言","rotate-ccw"):cmd("answer","回答今日一问","pen-line")}</div>`;
  }
  let day = "";
  return items.map(note=>{
    const date = dateKey(note.createdAt);
    const divider = day === date ? "" : `<div class="thread-date">${dayTitle(date)}</div>`;
    day = date;
    const mine = note.author === state.user.id;
    const sender = state.profiles[note.author];
    return `${divider}<article class="note ${mine?"mine":""}" data-note="${note.id}" ${!mine&&note.seen===0?"data-unread":""}>
      ${avatar(sender)}<div class="message-body">
        <div class="byline"><b>${escapeText(sender.name)}</b><time>${clockText(note.createdAt)}</time>
        ${mine&&note.seen!=null?`<small class="receipt ${note.seen?"seen":""}">${note.seen?"已读":"已发送"}</small>`:""}
        <button class="note-menu" type="button" aria-controls="tools-${note.id}" aria-expanded="false"
          aria-label="留言操作${note.starred?"，已收藏":""}" title="留言操作">${note.starred?icon("star"):""}${icon("ellipsis")}</button></div>
        <div id="tools-${note.id}" class="note-options" role="group" aria-label="留言操作" hidden></div>
        <div class="bubble">${note.question ? `<div class="question-copy">${icon("messages-square")}${escapeText(note.question)}</div>` : ""}
          ${note.replyTo?quotePreview(sources.get(note.replyTo)):""}
          ${note.image?imageButton(note,"mail-picture"):""}
          ${note.voice?voiceButton(note):note.content?`<p>${escapeText(note.content)}</p>`:""}</div>
        ${note.reactions?.length?`<div class="note-tools">${reactionBadges(note)}</div>`:""}
      </div></article>`;
  }).join("");
}

function messagePage() {
  const other = partner();
  const filters = [["all","全部"],["pictures","图片","images"],["stars","星标","star"],["answers","每日问答"]];
  return `<div class="mailgrid">
    <aside class="mail-sidebar">
      <div class="mail-illustration paper">
        ${townPicture("printMail")}
        <h1>两人信箱</h1>
        <p>已交换 <span id="mailTotal">${state.messages.length}</span> 条留言</p>
        ${doBtn("mailArchive","查找聊天记录","search","link")}
        ${action("mail",state.user.email ? "已开启邮件提醒" : "邮件提醒","bell","link")}
      </div>
      ${promptCard()}
    </aside>
    <section class="mailbox paper">
      <div class="mail-header">
        <div class="penpal">${avatar(other)}<div><h2 id="penpalName">${escapeText(other.name)}</h2>
        <span data-presence></span><span id="penpalMood">${other.mood?" · "+escapeText(other.mood):""}</span></div></div>
        <div class="quick">
          <button type="button" id="unreadJump" data-do="jumpUnread" class="link" hidden></button>
          ${action("mail","邮件提醒","bell","mail-toggle mobile-mail")}
          ${cmd("findMail","搜索留言","search","icon")}</div>
      </div>
      <div class="mail-filters">${segments("mailMode",filters,journalUI.mailMode,"筛选信件")}
        <div class="mail-query" ${journalUI.mailSearch?"":"hidden"}>
          <input type="search" aria-label="搜索留言" id="mailSearch" placeholder="搜内容、问题或昵称" value="${escapeText(journalUI.mailSearch)}">
          <output for="mailSearch" id="mailMatches" aria-live="polite"></output>
          ${doBtn("mailArchive","筛选","sliders-horizontal","link")}${cmd("closeSearch","收起搜索","x","icon")}
        </div>
      </div>
      <div class="conversation" id="conversation" role="log" aria-label="双方留言">${conversation()}</div>
      <form id="noteForm">
        <button type="button" id="mailLatest" data-cmd="mailLatest" hidden>${icon("arrow-down")}最新留言</button>
        <div id="mailExtras" aria-live="polite">${mailExtras()}</div>
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden id="mailPhoto" aria-label="选择留言图片">
        <textarea name="content" rows="2" aria-label="留言" placeholder="今天想对你说什么？" maxlength="300" ${mailDraft.photo?"":"required"}>${escapeText(journalUI.draft)}</textarea>
        <div id="emojiBox" hidden>${["❤️","🥰","🥺","🤗","😘","😊","🌷","🌙","☀️","🎉","☕","✨"].map(emoji=>cmd("emoji",emoji,"","emoji",emoji)).join("")}</div>
        <div class="row-buttons"><div class="quick">${cmd("emojiBox","表情","smile","icon")}
          ${doBtn("choosePicture","发送图片","image-plus","icon")}
          ${doBtn("voice","录制语音","mic","icon")}
          ${cmd("answer","今日一问","messages-square","link")}<small id="remaining">${journalUI.draft.length}/300</small></div>
          <button type="submit" class="primary">${icon("send")}发送</button>
        </div>
      </form>
    </section>
  </div>`;
}

function updateMailTools() {
  const pane=$("conversation");
  if (!pane) return;
  const field=$("mailSearch"),open=!field.parentElement.hidden;
  document.querySelector('[data-cmd="findMail"]').setAttribute("aria-expanded",String(open));
  if (open) $("mailMatches").textContent=pane.querySelectorAll("[data-note]").length+" 条";
  $("mailLatest").hidden=pane.scrollHeight-pane.scrollTop-pane.clientHeight<120;
}
function closeMailSearch() {
  const field=$("mailSearch");
  field.parentElement.hidden=true;
  field.value="";
  journalInput({target:field});
  document.querySelector('[data-cmd="findMail"]').focus({preventScroll:true});
}
function journalKeys(event) {
  if (event.key==="Escape"&&!event.isComposing&&event.target.id==="mailSearch") {
    event.preventDefault();
    closeMailSearch();
    return;
  }
  if (event.target.name === "content" && event.key === "Enter" && !event.isComposing &&
      !event.shiftKey && window.matchMedia("(pointer:fine)").matches) {
    event.preventDefault();
    event.target.form.requestSubmit();
  }
}

function journalInput(event) {
  const field = event.target;
  if (field.id==="albumMonth") {
    photoSelection.month=field.value;
    journalUI.dailyDate="";
    albumLimit=36;
    renderBook();
    $("albumMonth")?.focus({preventScroll:true});
  } else if (field.id === "dailyFilter") {
    journalUI.dailyFilter = field.value;
    journalUI.dailyPage = 0;
    renderBook();
    $("dailyFilter")?.focus({preventScroll:true});
  } else if (field.id === "mailSearch") {
    journalUI.mailSearch = field.value;
    renderJournalContent(conversation(),false,$("conversation"));
    $("conversation").scrollTop = $("conversation").scrollHeight;
    updateMailTools();
    checkReadSoon();
    icons();
  } else if (field.name === "content") {
    journalUI.draft = field.value;
    $("remaining").textContent = field.value.length + "/300";
  }
}

function clearMailFilter(mode="all") {
  journalUI.mailSearch = "";
  journalUI.mailMode = mode;
  journalUI.mailBottom = true;
}

function sendNote(event) {
  event.preventDefault();
  const form = event.target;
  const content = journalUI.draft.trim();
  const photo=mailDraft.photo,replyTo=mailDraft.replyTo;
  if (mailDraft.sending) return;
  if (photo&&!photo.data) return toast("正在处理图片，请稍等。");
  if (!content&&!photo) return toast("请写点什么或选择一张图片。");
  const button = form.querySelector("button[type=submit]");
  busy(button, async ()=>{
    const input = form.elements.content;
    mailDraft.sending=true;
    input.readOnly = true;
    try {
      const result = await api("messages","POST",{content,image:photo?.data,replyTo});
      if (!state||state.user.id!==result.user.id||state.space?.id!==result.space?.id) return;
      clearMailFilter();
      clearChatDraft();
      render(result);
      if (tab==="messages"&&window.matchMedia("(pointer:fine)").matches) $("noteForm").elements.content.focus({preventScroll:true});
    } finally { input.readOnly = false;mailDraft.sending=false; }
  });
}

function answerPrompt() {
  if (ownAnswer()) return showAnswers();
  const { question, day } = state.prompt;
  openEditor("今日一问", `<div class="question-panel"><p class="ribbon">${day.replaceAll("-"," · ")}</p>
     <h3>${escapeText(question)}</h3></div>
     <textarea name="content" aria-label="你的回答" maxlength="300" rows="4" required placeholder="写下此刻想到的答案……"></textarea>
     <p class="sub">每天可回答一次。提交后，另一半会在信箱里看到。</p>`,
    "寄给另一半", async data=>{
      if (!data.content.trim()) throw new Error("请填写你的回答。");
      const result = await api("messages","POST",{content:data.content,answerDay:day});
      clearMailFilter("answers");
      routeTo("messages");
      render(result);
      window.scrollTo(0,0);
    });
}

function showAnswers() {
  clearMailFilter("answers");
  navigate("messages");
}

function wishTag(item) {
  const category = item.category || "日常";
  return `<span class="wish-tag" data-category="${category}">${icon(wishKinds[category])}${category}</span>`;
}

function drawWish(exclude) {
  const open = state.wishes.filter(w=>!w.completed);
  const options = open.length<2 ? open : open.filter(w=>w.id!==exclude);
  if (!options.length) return;
  const chosen = options[Math.floor(Math.random()*options.length)];
  openEditor("下一次约会", `<div class="draw">
    <img src="/balloons.svg" alt="">${wishTag(chosen)}
    <h2>${escapeText(chosen.content)}</h2>
    <p class="sub">${chosen.due ? "原计划 · "+chosen.due : "从待完成的心愿里抽到"}</p>
    ${wishInviteButton(chosen)}
    ${open.length>1?cmd("draw","再抽一次","dices","link",chosen.id):""}</div>`,
    "安排日期",()=>editWish(chosen.id));
}

function handleJournalClick(button,event) {
  const {cmd: command, value, star, photo} = button.dataset;
  if (star) {
    busy(button,async ()=>{
      const starred = button.getAttribute("aria-pressed")!=="true";
      await change("star","PATCH",{id:star,starred});
      const mark=document.querySelector(`#page [data-star="${CSS.escape(star)}"]`)||
        document.querySelector(`[data-note="${CSS.escape(star)}"] .note-menu`);
      if (mark&&document.activeElement===document.body) mark.focus({preventScroll:true});
      if (mark&&starred&&motionEnabled()) mark.querySelector("svg")?.animate(
        [{transform:"scale(.82)"},{transform:"scale(1.32) rotate(-10deg)"},{transform:"scale(1)"}],{duration:340,easing:paperEase});
      toast(starred ? "已收藏，仅自己可见。" : "已取消收藏。");
    });
    return true;
  }
  if (photo) {
    if (retryJournalPhoto(button)) return true;
    if (tab==="album"&&photoSelection.active&&button.classList.contains("album-tile")) {
      const picked=photoSelection.ids;
      if (picked.has(photo)) picked.delete(photo);
      else if (picked.size<100) picked.add(photo);
      else {toast("一次最多选择 100 张照片。");return true;}
      renderBook();
      document.querySelector('.album-tile[data-photo="'+CSS.escape(photo)+'"]')?.focus({preventScroll:true});
    } else showPhoto(photo);
    return true;
  }
  if (!command) return false;
  event.preventDefault();
  switch(command) {
    case "readDaily": toggleDailyText(button,button.getAttribute("aria-expanded")!=="true"); return true;
    case "albumBack": history.back(); return true;
    case "month": {
      const [year,month] = (journalUI.dailyMonth || localToday().slice(0,7)).split("-").map(Number);
      journalUI.dailyMonth = +value ? dateKey(new Date(year,month-1+Number(value),1)).slice(0,7) : "";
      break;
    }
    case "diaryPage": turnDiaryPage(value); return true;
    case "day":
      journalUI.dailyPage=0;
      journalUI.dailyDate = journalUI.dailyDate===value ? "" : value;
      journalUI.calendarOpen = false;
      break;
    case "calendar": journalUI.calendarOpen=!journalUI.calendarOpen; break;
    case "resetDiary": if (tab==="album") photoSelection.query=photoSelection.month="";resetDailyFilters();break;
    case "album": resetDailyFilters(); navigate("album"); return true;
    case "dailyMode": navigate(value==="album"?"album":"dailies"); return true;
    case "wishMode": journalUI.wishMode=value; break;
    case "resetWishes": resetWishFilters(); break;
    case "addWish": case "editWish": editWish(value); return true;
    case "draw": drawWish(value); return true;
    case "answer": answerPrompt(); return true;
    case "todayAnswers": showAnswers(); return true;
    case "mailMode": case "allMail": {
      const mode=command==="allMail"?"all":value;
      journalUI.mailMode=mode;
      document.querySelectorAll('[data-cmd="mailMode"]').forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.value===mode)));
      if (command==="allMail") closeMailSearch();
      else journalInput({target:$("mailSearch")});
      return true;
    }
    case "closeSearch": closeMailSearch();return true;
    case "findMail": {
      const field=$("mailSearch");
      if (!field.parentElement.hidden) {closeMailSearch();return true;}
      field.parentElement.hidden=false;
      updateMailTools();
      field.focus();
      if (motionEnabled()) field.parentElement.animate([{opacity:0,transform:"translateY(-4px)"},{opacity:1,transform:"none"}],{duration:180,easing:paperEase});
      return true;
    }
    case "mailLatest": {
      const pane=$("conversation");
      pane.scrollTo({top:pane.scrollHeight,behavior:motionEnabled()?"smooth":"instant"});
      $("noteForm").elements.content.focus({preventScroll:true});
      return true;
    }
    case "emojiBox": $("emojiBox").hidden=!$("emojiBox").hidden; return true;
    case "emoji": {
      const input=$("noteForm").elements.content;
      if (input.value.length-input.selectionEnd+input.selectionStart+value.length<=300) {
        input.setRangeText(value,input.selectionStart,input.selectionEnd,"end");
        input.dispatchEvent(new Event("input",{bubbles:true}));
      }
      $("emojiBox").hidden=true;
      input.focus();
      return true;
    }
    default: return false;
  }
  renderBook();
  return true;
}

document.addEventListener("change",event=>{
  if (event.target.id==="diaryJump") turnDiaryPage(event.target.value);
  if (event.target.id==="wishCategory") {
    journalUI.wishCategory=event.target.value;
    renderBook();
  }
});
