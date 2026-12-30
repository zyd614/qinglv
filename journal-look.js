"use strict";

// Keep a selected photo only while this account is open. The public cover is separate.
let coverSelection="",coverKey="";
function coverPhotos() {
  const decor=state.user.appearance?.decor;
  return decor&&decor!=="auto"?[]:photos().slice(0,12);
}
function renderCover(direction=0) {
  const frame=$("coverPhoto"),list=coverPhotos();
  const pos=Math.max(0,list.findIndex(p=>p.id===coverSelection)),item=list[pos];
  const view=item?[item.id,pos,list.length,item.content,stampDay(item.createdAt),state.profiles[item.author].name]:[document.body.dataset.scene,todayKey()];
  const key=JSON.stringify([state.space.id,...view]);
  if (coverKey===key) return;
  coverKey=key;
  frame.dataset.photoId=item?.id||"";
  if (document.body.dataset.scene==="none") {
    frame.replaceChildren();
    return;
  }
  const prev=doBtn("flipCover","上一张","chevron-left","icon","-1");
  const next=doBtn("flipCover","下一张","chevron-right","icon","1");
  frame.innerHTML=`${item?imageButton(item,"cover-shot"):'<span class="cover-shot"><span class="hero-art"></span></span>'}
    <div class="print-caption">${list.length>1?`${prev}<span aria-live="polite">${pos+1} / ${list.length}</span>${next}`:""}
    ${item?goPage("album","相册","link","images"):doBtn("theme","换封面","image","link")}</div>`;
  if (direction) {
    const shot=frame.querySelector(".cover-shot");
    if (motionEnabled()) shot.animate([
      {opacity:.35,transform:`translateX(${direction*14}px)`},{opacity:1,transform:"none"}
    ],{duration:280,easing:paperEase});
    frame.querySelector(`[data-value="${direction}"]`)?.focus({preventScroll:true});
  }
}
extraActions.flipCover=value=>{
  const list=coverPhotos(),step=Number(value);
  if (list.length<2) return;
  const current=list.findIndex(p=>p.id===$("coverPhoto").dataset.photoId);
  coverSelection=list[(current+list.length+step)%list.length].id;
  renderCover(step);
  renderBook();
};

// Leave vertical scrolling and pinch zoom to the browser.
const photoFrame=document.getElementById("coverPhoto");
let coverTouch=null;
photoFrame.addEventListener("pointerdown",e=>{
  coverTouch=e.pointerType==="touch"&&e.isPrimary&&e.target.closest(".cover-shot[data-photo]")?
    {id:e.pointerId,x:e.clientX,y:e.clientY}:null;
});
photoFrame.addEventListener("pointercancel",()=>{coverTouch=null;});
photoFrame.addEventListener("pointerup",e=>{
  const start=coverTouch;
  coverTouch=null;
  if (!start||e.pointerId!==start.id) return;
  const dx=e.clientX-start.x,dy=e.clientY-start.y;
  if (Math.abs(dx)>48&&Math.abs(dx)>1.6*Math.abs(dy)) extraActions.flipCover(dx<0?"1":"-1");
});

// The catalogue owns routes. Keep new routes discoverable even before they're grouped.
const journalGroups={
  record:[
    ["照片和文字","album","messages","letters","songs","trips"],
    ["翻回从前","memories","review","year","book","yearbook"]
  ],
  play:[
    ["送给对方","kiss","gifts","coupons","redemptions"],
    ["一起做","quiz","datebox","photo","hundred"],
    ["双人游戏","memory","sketch","gomoku"]
  ],
  life:[
    ["日子与约定","dates","events","milestone","wishes","future"],
    ["两个人的生活","companion","distance","moods","ledger","goals"]
  ],
  mine:[
    ["个人设置","theme","inbox","privacy"],
    ["双人空间","pairing","awards","install"]
  ]
};
function directoryCover(group,agenda) {
  const who=partner(),user=state.user;
  if (group==="record") {
    const shots=photos();
    return `<div><span>记录　/　${todayKey().slice(0,7).replace("-",".")}</span>
      <h1>两个人的手记</h1><p>${state.dailies.length} 篇日常 · ${shots.length} 张照片</p>
      ${goPage("dailies","翻看日常","primary","book-open")}</div>
      ${shots.length?`<div class="index-film">${shots.slice(0,2).map(r=>imageButton(r,"index-shot")).join("")}</div>`:
        '<img src="/camera.svg" alt="">'}`;
  }
  if (group==="play") {
    const turn=state.together.turns[0],quiz=quizInvites();
    const resume=turn?goPage(turn,"继续"+pageInfo[turn][0],"link","play"):quiz?
      goPage("quiz","还有 "+quiz+" 道题等你","link","messages-square"):"";
    return `<div><span>一起玩</span><h1>相遇小屋</h1><p>${state.together.balance} 颗爱心 · ${roomTime().period}</p>
      ${goPage("room","进小屋","primary","house")}${resume}</div>${cottageScene()}`;
  }
  if (group==="life") {
    const next=agenda.find(item=>item.diff>=0);
    const day=next?.target||todayKey(),date=new Date(day);
    const ticket=next?.type==="meet";
    return `<div><span>生活　/　${next?"下一次约定":"今天"}</span><h1>${esc(next?.title||"下一次见面")}</h1>
      <p>${next?esc(next.when+(next.time?" · "+next.time:"")):"还没有约定"}</p>
      <a data-page="calendar" data-day="${day}" href="${calendarUrl(day)}" class="primary">${icon("calendar-days")}看日历</a>
      ${ticket?doBtn("openDate","约会票","ticket","link",next.id):""}</div>
      <div class="index-date"><b>${+day.slice(5,7)} 月</b><strong>${day.slice(8)}</strong><small>星期${"日一二三四五六"[date.getUTCDay()]}</small></div>`;
  }
  const active=rowsOf("pinbadge").find(isMe);
  const badge=active&&sharedBadges(state).find(r=>r.earned&&r.key===active.badge);
  return `<div><span>我的空间</span><h1>${esc(user.name)}</h1><p>与 ${esc(who.name)} 相伴 ${daysTogether()} 天</p>
    ${goPage("profile","个人资料","primary","user-round")}${badge?doBtn("viewBadge",badge.name,badge.glyph,"link",badge.key):""}</div>
    <div class="index-portraits">${avatar(user)}${avatar(who)}</div>`;
}
function journalDirectory(group,featured,agenda) {
  const sections=journalGroups[group].map(([name,...keys])=>({name,keys}));
  const placed=new Set([featured,...sections.flatMap(s=>s.keys)]);
  if (group==="record") placed.add("recall");
  const other=Object.keys(pageInfo).filter(key=>pageInfo[key][2]===group&&!placed.has(key));
  if (other.length) sections.push({name:"其他",keys:other});
  const link=key=>{
    const [name,glyph,,detail]=pageInfo[key];
    return `<a class="index-line" data-page="${key}" href="${pagePath(key)}" title="${esc(detail)}">
      ${icon(glyph)}<div><b>${esc(name)}</b>${key==="privacy"||key==="pairing"?`<p>${esc(detail)}</p>`:""}</div>
      ${group==="play"?"":icon("chevron-right")}</a>`;
  };
  return `<section class="index-cover ${group}">${directoryCover(group,agenda)}</section>
    ${group==="record"?goPage("recall","找回忆","recall-link","search"):""}
    <div class="index-groups">${sections.map(({name,keys})=>`<section><h2>${name}</h2>${keys.map(link).join("")}</section>`).join("")}</div>`;
}

// Animate a navigation once. Passive activity updates never animate the whole page.
const paperEase="cubic-bezier(.18,.76,.26,1)";
function motionEnabled() {
  return typeof Element.prototype.animate==="function"&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
}
const paperMotion=new WeakMap();
function enterPage(elements,dy=12,dx=0) {
  if (!motionEnabled()) return;
  [...new Set(elements.filter(el=>el&&!el.hidden))].forEach((el,i)=>{
    paperMotion.get(el)?.cancel();
    const move=el.animate([
      {opacity:.4,transform:`translate(${dx}px,${dy}px)`},
      {opacity:1,transform:"none"}
    ],{duration:260,delay:Math.min(i,3)*30,easing:paperEase,fill:"backwards"});
    paperMotion.set(el,move);
  });
}
function animateJournal(previous) {
  if (!motionEnabled()) return;
  const level=key=>pageInfo[key]?.[2]?1:0;
  const dx=previous?14*(level(tab)-level(previous)):0;
  if (tab==="home") {
    enterPage([$("welcome"),document.querySelector(".today-page"),document.querySelector(".home-grid")],dx?3:10,dx);
    return;
  }
  const page=$("page");
  if (page.querySelector(".index-cover")) {
    enterPage([page.querySelector(".index-cover"),...page.querySelectorAll(".index-groups section")],dx?3:10,dx);
    return;
  }
  enterPage([page.querySelector(".subheading"),page.lastElementChild],dx?3:8,dx);
}

// Some mobile browsers resize only the visual viewport when a keyboard opens.
// Leave native layout resizing and pinch zoom alone.
if (window.visualViewport) {
  const viewport=window.visualViewport,root=document.documentElement;
  let pending=false;
  function fitEditor() {
    pending=false;
    const field=document.activeElement;
    const inModal=field?.closest("#modal[open]");
    const inChat=field?.closest("#noteForm");
    const inComment=field?.closest("#commentForm");
    const keyboard=innerWidth<=760&&Math.abs(viewport.scale-1)<.02&&innerHeight-viewport.height>90&&
      (inModal||inChat||inComment)&&field.matches("textarea,input:not([type=button],[type=checkbox],[type=radio],[type=file],[type=range])");
    if (!keyboard) {
      if (root.hasAttribute("data-keyboard")) {
        root.removeAttribute("data-keyboard");
        root.style.removeProperty("--visible-height");
        root.style.removeProperty("--keyboard-bottom");
      }
      return;
    }
    const pane=inChat&&document.getElementById("conversation");
    const atBottom=pane&&pane.scrollHeight-pane.clientHeight-pane.scrollTop<48;
    root.dataset.keyboard=inModal?"editor":inComment?"comment":"mail";
    root.style.setProperty("--visible-height",Math.floor(viewport.height)+"px");
    root.style.setProperty("--keyboard-bottom",Math.max(0,Math.ceil(innerHeight-viewport.height-viewport.offsetTop))+"px");
    if (inModal) {
      const fields=document.getElementById("fields");
      const area=fields.getBoundingClientRect(),rect=field.getBoundingClientRect();
      if (rect.height<=area.height) {
        if (rect.bottom>area.bottom) fields.scrollTop+=rect.bottom-area.bottom+4;
        else if (rect.top<area.top) fields.scrollTop+=rect.top-area.top-4;
      }
    } else if (pane) {
      if (atBottom) pane.scrollTop=pane.scrollHeight;
      alignQuotedNote();
    }
  }
  function requestFit() {
    if (pending) return;
    pending=true;
    requestAnimationFrame(fitEditor);
  }
  viewport.addEventListener("scroll",requestFit);
  viewport.addEventListener("resize",requestFit);
  window.addEventListener("resize",requestFit);
  document.addEventListener("focusin",requestFit);
  document.addEventListener("focusout",requestFit);
}
