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
  const date=item?stampDay(item.createdAt):todayKey();
  const caption=`<time>${date.replaceAll("-"," . ")}</time>${item?goPage("album","双人相册","link","arrow-up-right"):doBtn("theme","换封面","image","link")}`;
  frame.innerHTML=`<div class="print-frame">
    ${item?imageButton(item,"cover-shot"):`<button type="button" class="cover-shot" aria-label="选择首页插画" data-do="theme"><span class="hero-art"></span></button>`}
    <div class="print-caption">${caption}${list.length>1?`<div>${prev}<span>${pos+1} / ${list.length}</span>${next}</div>`:""}</div></div>`;
  if (direction) {
    const shot=frame.querySelector(".cover-shot");
    if (motionEnabled()) shot.animate([
      {opacity:.35,transform:`translateX(${direction*14}px)`},{opacity:1,transform:"none"}
    ],{duration:340,easing:paperEase});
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
function journalDirectory(group,featured,heading,desc,image) {
  const sections=journalGroups[group].map(([name,...keys])=>({name,keys}));
  const placed=new Set([featured,...sections.flatMap(s=>s.keys)]);
  const other=Object.keys(pageInfo).filter(key=>pageInfo[key][2]===group&&!placed.has(key));
  if (other.length) sections.push({name:"其他",keys:other});
  const link=key=>{
    const [name,glyph,,detail]=pageInfo[key];
    return `<a class="index-line" data-page="${key}" href="${pagePath(key)}">${icon(glyph)}<div><b>${name}</b><p>${detail}</p></div>${icon("arrow-up-right")}</a>`;
  };
  return `<section class="index-cover ${group}"><div><span>${pageInfo[group][0]}</span>
    <h1>${esc(heading)}</h1><p>${esc(desc)}</p>
    ${goPage(featured,({play:"进小屋",record:"看日常",life:"看日历",mine:"个人资料"})[group],"primary","arrow-right")}</div>
    ${image?`<img src="/${image}.svg" alt="">`:cottageScene()}</section>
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
      {duration:330,delay:Math.min(i,3)*48,easing:paperEase,fill:"backwards"});
  });
}
function animateJournal() {
  if (!motionEnabled()) return;
  if (tab==="home") {
    enterPage([document.querySelector(".journal-intro"),$("coverPhoto"),document.querySelector(".today-topics"),document.querySelector(".home-grid")]);
    return;
  }
  const page=$("page");
  if (page.querySelector(".index-cover")) {
    enterPage([page.querySelector(".index-cover"),...page.querySelectorAll(".index-groups section")]);
    return;
  }
  enterPage([page.querySelector(".subheading"),page.lastElementChild],9);
}
