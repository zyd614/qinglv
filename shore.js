"use strict";

const shoreTime=()=>Date.now()+serverClockSkew;
const beijingMinute=at=>new Date(at+28800000).toISOString().slice(11,16);
const revealById=id=>rowsOf("surprise").find(r=>r.id===id);
const revealAnswer=id=>rowsOf("surprisereply").find(r=>r.parent===id);
const revealKinds={note:"便签",photo:"照片",cover:"一日封面"};
const deliveredCover=()=>rowsOf("surprise").find(r=>!isMe(r)&&!r.sealed&&r.format==="cover"&&r.day===todayKey());
function surpriseCover() {
  const cover=deliveredCover();
  if (!cover||viewOptions.hiddenCover===cover.id) return "";
  return `<button class="cover-shot" data-do="showReveal" data-value="${cover.id}" aria-label="打开来自对方的一日封面">
    <img src="${esc(cover.image)}" alt=""></button>
    <div class="print-caption">${doBtn("hideCover","恢复原封面","undo-2","link",cover.id)}</div>`;
}

function revealForm() {
  const now=shoreTime(),soon=Math.ceil((now+600000)/60000)*60000;
  const tomorrow=addDays(stampDay(now),1);
  openEditor("留一份惊喜",`<div class="reveal-compose">
    <p class="recipient">${avatar(partner())}给 ${nameOf(partner().id)}</p>
    <fieldset class="reveal-kinds"><legend class="visually-hidden">惊喜类型</legend>
      ${Object.entries(revealKinds).map(([key,label])=>`<label><input name="format" type="radio" value="${key}" ${key==="note"?"checked":""}><span>${label}</span></label>`).join("")}
    </fieldset>
    <label class="reveal-file" hidden>选一张新照片<input type="file" accept="image/png,image/jpeg,image/webp" name="image"><img hidden alt="本机预览"></label>
    <label>留句话<textarea name="note" rows="3" maxlength="600" placeholder="比如，明天醒来的时候，想让你看到……"></textarea></label>
    <div class="shore-split">${inputBox("day","揭晓日期","date",stampDay(soon),"required")}${inputBox("time","北京时间","time",beijingMinute(soon),"required")}</div>
    <div class="reveal-when"><button type="button" class="link" data-later="soon">十分钟后</button>
      <button type="button" class="link" data-later="morning">明早 8 点</button>
      <button type="button" class="link" data-later="night">明晚 9 点</button></div>
    <p class="sub" id="revealHint"></p></div>`,"封好惊喜",async data=>{
      const at=Date.parse(data.day+"T"+data.time+":00+08:00");
      if (!(at>shoreTime())) throw new Error("请选择未来的时间。");
      const image=data.format==="note"?undefined:await prepareImage(data.image,1800);
      if (data.format!=="note"&&!image) throw new Error("请先选择照片。");
      await saveTogether("surprise",{at,format:data.format,note:data.note,image});
      toast("已经封好，揭晓前可以撤回。");
    });
  $("modal").dataset.kind="collection";
  const form=$("editor"),f=form.elements,photo=form.querySelector(".reveal-file"),thumb=photo.querySelector("img");
  function update() {
    const cover=f.format.value==="cover",note=f.format.value==="note";
    photo.hidden=f.image.disabled=note;
    f.note.required=note;
    f.day.min=cover?tomorrow:todayKey();
    if (cover&&f.day.value<tomorrow) {f.day.value=tomorrow;f.time.value="08:00";}
    form.querySelector('[data-later=soon]').hidden=cover;
    $("revealHint").textContent=(cover?"当天只在对方首页临时展示，不改变原装扮。":"")+
      "到点前双方都不能再看内容。"+(note?"":"照片不会提前进入相册。");
  }
  for (const el of form.querySelectorAll("[name=format]")) el.onchange=update;
  for (const el of form.querySelectorAll("[data-later]")) el.onclick=()=>{
    const soon=shoreTime()+600000,later=el.dataset.later;
    f.day.value=later==="soon"?stampDay(soon):tomorrow;
    f.time.value=later==="soon"?beijingMinute(soon):later==="morning"?"08:00":"21:00";
  };
  f.image.onchange=()=>{
    if (previewURL) URL.revokeObjectURL(previewURL);
    const file=f.image.files[0];
    previewURL=file?URL.createObjectURL(file):null;
    thumb.hidden=!file;
    if (previewURL) thumb.src=previewURL;
  };
  update();
}
function revealCard(row) {
  const answer=revealAnswer(row.id),mine=isMe(row);
  return `<article class="shore-note">
    <small>${mine?"送给 "+nameOf(partner().id):"来自 "+nameOf(row.author)}　·　${postTime(row.at)}</small>
    ${row.image?`<img alt="惊喜照片" src="${esc(row.image)}">`:townPicture("bottle")}
    ${row.note?`<p>${esc(row.note)}</p>`:""}
    ${answer?`<blockquote><b>${nameOf(answer.author)} 的回应</b><p>${esc(answer.note)}</p></blockquote>`:
      mine?"<small>已经送达，等对方回应。</small>":`<label>捎一句回应<textarea name="note" required maxlength="240" rows="2" placeholder="把这一刻的心情告诉对方"></textarea></label>
      <div class="quick">${["看到了，好想抱抱你","谢谢你，我很喜欢"].map(s=>`<button type="button" class="link" data-say="${s}">${s}</button>`).join("")}</div>`}
    </article>`;
}
async function showReveal(id) {
  const row=revealById(id);
  if (!row||row.sealed) return toast("这份惊喜还不能查看。");
  const canReply=!isMe(row)&&!revealAnswer(id);
  openEditor(revealKinds[row.format],revealCard(row),canReply?"送出回应":"",canReply?async data=>{
    await saveTogether("surprisereply",{id,note:data.note});
    toast("回应已送出，双人惊喜里可以回看。");
  }:null);
  $("modal").dataset.kind="collection";
  for (const el of $("fields").querySelectorAll("[data-say]")) el.onclick=()=>{
    $("editor").elements.note.value=el.dataset.say;
    $("editor").elements.note.focus();
  };
  const seen=interactionFeed().filter(i=>!i.seen&&i.key==="inbox"&&i.target===id).map(i=>i.id);
  if (seen.length) await saveTogether("noticed",{ids:seen});
}
function revealHistory() {
  const list=rowsOf("surprise").sort((a,b)=>b.at-a.at);
  openEditor("双人惊喜",`<div class="paper-head"><p>按揭晓时间排列</p>${doBtn("composeReveal","准备惊喜","plus","primary")}</div>
    <div class="reveal-list">${list.map(r=>`<div>${icon(r.sealed?"lock-keyhole":r.image?"image":"mail")}
      <span><b>${r.sealed?"等待揭晓":(isMe(r)?"我送出的":"我收到的")+revealKinds[r.format]}</b><small>${postTime(r.at)} · ${r.sealed?"北京时间":revealAnswer(r.id)?"已回应":isMe(r)?"已送达":"待回应"}</small></span>
      ${r.sealed?doBtn("cancelReveal","撤回","","link",r.id):doBtn("showReveal","打开","chevron-right","link",r.id)}</div>`).join("")||
      `<div class="reveal-blank">${townPicture("printMail")}<p>第一次给对方的惊喜，想在哪一刻送到？</p></div>`}</div>`);
  $("modal").dataset.kind="collection";
}

function quietNow(prefs,minute=beijingMinute(shoreTime())) {
  if (!prefs?.start||!prefs.end) return false;
  return prefs.start<prefs.end?minute>=prefs.start&&minute<prefs.end:minute>=prefs.start||minute<prefs.end;
}
function shoreGreeting(agenda) {
  const hour=+beijingMinute(shoreTime()).slice(0,2);
  const greeting=hour<6?"夜深了":hour<11?"早安":hour<14?"午安":hour<18?"下午好":"晚上好";
  const special=agenda.find(r=>r.diff===0&&r.type==="event");
  const day=todayKey(),old=pastToday().length;
  return `<div class="shore-greeting">
    <h1>${special?esc(special.title):greeting+"，"+esc(state.user.name)}</h1>
    ${special?`<a class="link" data-page="calendar" data-day="${day}" href="${calendarUrl(day)}">看今天的安排</a>`:
    old?goPage("memories","那年今天 · "+old,"link","history"):`<small class="shore-pair" data-together hidden></small>`}
    </div>`;
}
function shoreFocus(updates,pending) {
  const id=$("coverPhoto").dataset.photoId;
  const reply=updates.find(r=>r.section==="reply");
  const notice=pending.find(r=>!(r.key==="dailies"&&r.target===id));
  if (reply) return todayFeature(reply);
  if (notice) return homeInteractions([notice]);
  if (updates.length) return todayFeature(updates[0]);
  const photo=id&&state.dailies.find(r=>r.id===id);
  if (photo) return isMe(photo)?goPage("album","翻翻相册","link shore-direct","images"):
    doBtn("directPhoto","回应"+partner().name+"的照片","message-circle","link shore-direct",id);
  return todayFeature();
}
Object.assign(extraActions,{
  returnNotice:()=>history.back(),
  composeReveal:revealForm,showReveal,revealHistory,
  directPhoto:id=>{
    const photo=state.dailies.find(r=>r.id===id&&r.image);
    if (!photo) return toast("照片已经不可用。");
    openEditor("回应"+partner().name,`<div class="shore-note"><img src="${esc(photo.image)}" alt=""><p>${esc(photo.content)}</p>
      <label>写在照片下<textarea name="content" maxlength="240" required rows="3"></textarea></label></div>`,
      "发送评论",async data=>{
        await saveTogether("photocomment",{photo:id,content:data.content});
        const seen=interactionFeed().filter(r=>r.key==="dailies"&&r.target===id&&!r.seen).map(r=>r.id);
        if (seen.length) await saveTogether("noticed",{ids:seen}).catch(()=>{});
        toast("已写在照片下。");
      });
    $("modal").dataset.kind="collection";
  },
  hideCover:id=>{viewOptions.hiddenCover=id;coverKey="";renderCover();},
  cancelReveal:async id=>{
    if (!confirm("撤回这份尚未揭晓的惊喜？")) return;
    await saveTogether("cancelreveal",{id});
    if ($("modal").open) revealHistory();
  }
});

// Only an opaque delivery ID and a short expiry are kept outside the tab.
function presentOnce(id,show) {
  const scope=state.user.id+"."+state.space.id;
  const key="encounter-notice-"+scope;
  const claim=()=>{
    if (document.hidden||state?.user.id+"."+state?.space?.id!==scope) return;
    try {
      const now=Date.now(),recent=JSON.parse(localStorage.getItem(key)||"{}");
      if (recent[id]>now) return;
      const entries=Object.entries(recent).filter(([,until])=>until>now).slice(-30);
      localStorage.setItem(key,JSON.stringify({...Object.fromEntries(entries),[id]:now+90000}));
    } catch {}
    show();
  };
  if (navigator.locks?.request) navigator.locks.request(key,claim).catch(()=>{});
  else claim();
}

// A list entry can be opened through several feature-specific routers.
// Preserve only the return position on the original entry, never the text.
let noticeReturn;
function rememberNoticePosition(id) {
  noticeReturn={user:state.user.id,space:state.space.id,id,top:scrollY,tab:inboxTab,
    limit:inboxShown.activity||10,unread:!!viewOptions.onlyUnread};
  history.replaceState({...history.state,fromInbox:id},"");
}
function returnToInbox() {
  if (tab!=="inbox"||!noticeReturn||!samePlanSpace(noticeReturn)||history.state?.fromInbox!==noticeReturn.id) return;
  inboxTab=noticeReturn.tab;
  inboxShown.activity=noticeReturn.limit;
  viewOptions.onlyUnread=noticeReturn.unread;
  const mark=noticeReturn;
  requestAnimationFrame(()=>{
    if (tab!=="inbox") return;
    scrollTo({top:mark.top,behavior:"instant"});
    const el=[...document.querySelectorAll(".activity-line")].find(el=>el.dataset.value===mark.id);
    el?.focus({preventScroll:true});
  });
  noticeReturn=null;
}
function displayBrandArt(key) {
  const colours=edition==="a"?["#e8efeb","#197971","#ee663e","#f2b44e","#173e3e"]:["#e7edff","#355dbc","#f47b43","#ffbd59","#1d3059"];
  const [bg,blue,red,sun,ink]=colours;
  const paper="#fffdf5";
  const shapes={
    mail:`<g transform="translate(68 13) rotate(-8 72 52)"><path fill="${blue}" d="M0 42 71 1l72 41v70H0z"/>
      <path fill="${paper}" d="M16 15h108v74H16z"/>
      <path d="M33 33h59m-59 11h74M33 55h32" stroke="${ink}" stroke-width="3"/>
      <path fill="${red}" d="M0 42l71 50 72-50v70H0z"/>
      <path fill="#ff9864" d="M0 112l71-41 72 41z"/>
      <circle cx="71" cy="82" r="10" fill="${sun}"/></g>
      <path fill="${blue}" d="m213 17 38-10-15 28-6-15-8 10 1-11z"/>
      <path d="M32 74q5-48 53-61M221 55q24 18 42-5" stroke="${ink}" stroke-dasharray="3 6" stroke-width="2" fill="none"/>`,
    wish:`<circle cx="224" cy="38" r="25" fill="${sun}"/><path d="M0 117q49-26 112-6t188-7v36H0" fill="${blue}" opacity=".25"/>
      <path d="M39 100q80 44 98-3C149 72 92 68 92 89c0 16 46 7 84-16" fill="none" stroke="${ink}" stroke-width="2" stroke-dasharray="5 5"/>
      <path d="M88 50 234 17l-47 80-38-21-12 14-1-24z" fill="${red}"/>
      <path d="m88 50 146-33-98 49z" fill="${paper}"/><path d="m136 66 98-49-85 59-12 14z" fill="${ink}"/>
      <path d="M41 27h20m-10-10v20m190 48h16m-8-8v16" stroke="${blue}" stroke-width="3"/>`,
    photo:`<g transform="rotate(9 160 70)"><path fill="${red}" d="M99 22h106v94H99z"/><circle cx="156" cy="65" r="24" fill="${sun}"/></g>
      <g transform="rotate(-8 130 65)"><path d="M68 20h116v104H68z" fill="${paper}"/><path fill="#97cce4" d="M76 28h100v71H76z"/>
      <circle cx="141" cy="48" r="12" fill="${sun}"/><path d="M76 87l31-34 20 28 20-16 29 25v9H76z" fill="${blue}"/></g>
      <path d="M230 45q-18 1-15 20l5 29q6 10 12 0l-4-26" fill="none" stroke="${ink}" stroke-width="4"/>`,
    hills:`<circle cx="196" cy="44" r="25" fill="${sun}"/><path d="M0 114 94 47l33 35 42-45 131 64v39H0" fill="${blue}"/>
      <path d="M0 129l80-48 73 31 84-41 63 18v51H0" fill="${ink}"/>
      <path d="M125 140c89-20-33-27 56-52-59 26 68 32-14 52Z" fill="${paper}"/>
      <path d="M92 57V13" stroke="${ink}" stroke-width="3"/><path d="M94 11l35 12-35 11" fill="${red}"/>`,
    night:`<path fill="${ink}" d="M0 0h300v140H0z"/><circle cx="176" cy="51" r="28" fill="${sun}"/><circle cx="164" cy="42" r="26" fill="${ink}"/>
      <path d="M0 110q56-34 128-2t172-13v45H0" fill="${blue}"/><path d="M0 134q153-7 300-17v23H0" fill="${paper}" opacity=".4"/>
      <path d="M64 49h18m-9-9v18m147-42v13m-7-6h14m25 46h14m-7-7v14" stroke="${paper}" stroke-width="2"/>`
  };
  const type=({printMail:"mail",messages:"mail",letters:"mail",wishes:"wish",bottle:"wish",album:"photo",
    printAlbum:"photo",photo:"photo",future:"hills",ridge:"hills",printFireworks:"night"})[key];
  if (!type) return "";
  return `<svg viewBox="0 0 300 140" aria-hidden="true" class="paper-symbol" xmlns="http://www.w3.org/2000/svg">${shapes[type]}</svg>`;
}
