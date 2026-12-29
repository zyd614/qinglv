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
      <p>${next?esc(next.when+(next.time?" · "+next.time:"")):"一起选个日子吧"}</p>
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
  const playCopy={
    kiss:"捎一句想念",gifts:"定个拆封日",coupons:"送一份承诺",redemptions:"回看已兑现",
    quiz:"默契有几分",datebox:"抽个好点子",photo:"今天的两面",hundred:"一起打个勾",
    memory:"找相同图案",sketch:"轮流来出题",gomoku:"连成五颗子"
  };
  const link=key=>{
    const [name,glyph,,detail]=pageInfo[key];
    return `<a class="index-line" data-page="${key}" href="${pagePath(key)}">${icon(glyph)}<div><b>${name}</b><p>${playCopy[key]||detail}</p></div>${icon("arrow-up-right")}</a>`;
  };
  return `<section class="index-cover ${group}">${directoryCover(group,agenda)}</section>
    ${group==="record"?goPage("recall","找回忆　·　搜地点、文字，或选一天","recall-link","search"):""}
    <div class="index-groups">${sections.map(({name,keys})=>`<section><h2>${name}</h2>${keys.map(link).join("")}</section>`).join("")}</div>`;
}

// Animate a navigation once. Passive activity updates never animate the whole page.
const paperEase="cubic-bezier(.18,.76,.26,1)";
function motionEnabled() {
  return typeof Element.prototype.animate==="function"&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function enterPage(elements,dy=12) {
  if (!motionEnabled()) return;
  elements.filter(Boolean).forEach((el,i)=>{
    el.animate([{opacity:.28,transform:`translateY(${dy}px)`},{opacity:1,transform:"translateY(0)"}],
      {duration:280,delay:Math.min(i,3)*36,easing:paperEase,fill:"backwards"});
  });
}
function animateJournal() {
  if (!motionEnabled()) return;
  if (tab==="home") {
    enterPage([$("welcome"),document.querySelector(".today-page"),document.querySelector(".home-grid")]);
    return;
  }
  const page=$("page");
  if (page.querySelector(".index-cover")) {
    enterPage([page.querySelector(".index-cover"),...page.querySelectorAll(".index-groups section")]);
    return;
  }
  enterPage([page.querySelector(".subheading"),page.lastElementChild],9);
}
