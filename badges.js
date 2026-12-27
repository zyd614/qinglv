"use strict";
const badgeColors={"记录":"#496f8a","生活":"#9c4b44","小屋":"#427265","相伴":"#765276"};
function medal(r) {
  return `<span class="enamel ${r.earned?"earned":""}" data-series="${r.group}" aria-hidden="true"><i>${icon(r.glyph)}</i></span>`;
}
function badgePin(person,all) {
  const current=rowsOf("pinbadge").find(r=>r.author===person.id);
  const active=all.find(r=>r.earned&&r.key===current?.badge);
  return `<button class="badge-pin" data-do="${active?"viewBadge":"filterBadges"}" data-value="${active?active.key:"已点亮"}">
    ${active?medal(active):avatar(person)}<span>${esc(person.name)}<small>${active?active.name:"还没佩戴"}</small></span></button>`;
}
function badgePage() {
  const all=sharedBadges(state);
  const earned=all.filter(r=>r.earned).sort((a,b)=>b.date.localeCompare(a.date));
  const next=all.filter(r=>!r.earned).sort((a,b)=>b.count/b.goal-a.count/a.goal)[0];
  const mine=rowsOf("pinbadge").find(isMe)?.badge;
  const list=badgeFilter==="全部"?all:badgeFilter==="已点亮"?earned:badgeFilter==="未点亮"?all.filter(r=>!r.earned):all.filter(r=>r.group===badgeFilter);
  return `<div class="badge-page">
    <header class="pair-heading"><h1>相伴徽章</h1>${state.site.ranking||state.ranking.mine?serviceButton("rank","情侣榜单","trophy"):""}</header>
    <section class="badge-case"><div><small>我们一起点亮了</small><p><b>${earned.length}</b> / ${all.length} 枚</p>
      ${progress(earned.length,all.length)}</div>
      ${[state.user,partner()].map(p=>badgePin(p,all)).join("")}
    </section>
    <div class="badge-hint">${next?`${icon("sparkles")}<span>下一枚 · ${next.name}　${next.hint}</span>${doBtn("viewBadge","看进度","chevron-right","link",next.key)}`:"所有徽章都已点亮"}</div>
    <div class="book-index">${["全部","记录","生活","小屋","相伴","已点亮","未点亮"].map(s=>doBtn("filterBadges",s,"",badgeFilter===s?"current":"",s)).join("")}</div>
    <div class="medal-grid">${list.map(r=>`<button data-do="viewBadge" data-value="${r.key}" class="medal-slot" aria-label="${r.name}，${r.earned?"已点亮":"未点亮"}">
      ${medal(r)}<b>${r.name}</b><small>${r.earned?mine===r.key?"正在佩戴":r.date||"已点亮":`${r.count} / ${r.goal}`}</small>
      ${r.earned?"":progress(r.count,r.goal)}
    </button>`).join("")}</div>
    ${list.length?"":blank(badgeFilter==="已点亮"?"还没有点亮徽章。写下第一篇日常试试吧。":"这一组已经全部点亮了。","award")}
    <p class="sub">根据你们当前的记录计算。点击徽章查看条件，点亮后可佩戴或保存纪念卡。</p>
    </div>`;
}
function showBadge(key) {
  const r=sharedBadges(state).find(r=>r.key===key);
  if (!r) return;
  const pin=rowsOf("pinbadge").find(isMe);
  const pinned=pin?.badge===key;
  if (r.page==="milestone") viewOptions.step=r.goal;
  openEditor("相伴徽章",`<div class="badge-detail">${medal(r)}<h2>${r.name}</h2><p>${r.hint}</p>
    <small>${r.earned?`${r.date}　已点亮`:`已完成 ${r.count} / ${r.goal}`}</small>
    ${r.earned?`<div class="quick">${doBtn("badgeCard","保存纪念卡","download","soft",r.key)}</div>`:progress(r.count,r.goal)}
    ${goPage(r.page,"去"+pageInfo[r.page][0],"link","arrow-right")}</div>`,
    r.earned?pinned?"摘下徽章":"佩戴这枚徽章":"",async()=>{
      await saveTogether("pinbadge",{badge:pinned?"":key,rev:pin?.rev||0});
      toast(pinned?"已摘下徽章。":"已佩戴「"+r.name+"」。");
    });
  $("modal").dataset.kind="collection";
}
async function badgeCard(key) {
  const r=sharedBadges(state).find(x=>x.key===key&&x.earned);
  if (!r) return;
  const canvas=document.createElement("canvas");
  canvas.width=1080;
  canvas.height=1350;
  const ctx=canvas.getContext("2d"),color=badgeColors[r.group];
  ctx.fillStyle=color;
  ctx.fillRect(0,0,1080,1350);
  ctx.strokeStyle="#edcf92";
  ctx.lineWidth=3;
  ctx.strokeRect(48,48,984,1254);
  ctx.strokeRect(61,61,958,1228);
  const circle=(radius,fill)=>{
    ctx.fillStyle=fill;
    ctx.beginPath();
    ctx.arc(540,504,radius,0,Math.PI*2);
    ctx.fill();
  };
  circle(230,"#edc782");
  circle(220,"#fff1cd");
  circle(210,color);
  for (let i=0;i<36;i++) {
    const a=i*Math.PI/18;
    ctx.beginPath();
    ctx.arc(540+189*Math.cos(a),504+189*Math.sin(a),4,0,2*Math.PI);
    ctx.fillStyle="#f9d79a";
    ctx.fill();
  }
  const glyph=document.querySelector(".badge-detail .enamel svg").cloneNode(true);
  glyph.setAttribute("stroke","#fff1cd");
  glyph.setAttribute("width",200);
  glyph.setAttribute("height",200);
  const names=Object.values(state.profiles).map(p=>p.name).join("   &   ");
  const src=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(glyph)],{type:"image/svg+xml"}));
  try {
    const image=new Image();
    image.src=src;
    await image.decode();
    ctx.drawImage(image,440,404,200,200);
  } finally {URL.revokeObjectURL(src);}
  ctx.fillStyle="#fff1cd";
  ctx.textAlign="center";
  const line=(text,y,size)=>{
    ctx.font=`${size}px serif`;
    ctx.fillText(text,540,y,875);
  };
  line("相 遇　 /　相 伴 徽 章",181,37);
  line(r.name,889,90);
  line(r.hint,984,37);
  line(names,1130,48);
  line(r.date.replaceAll("-","  ·  "),1216,32);
  const link=document.createElement("a");
  link.href=canvas.toDataURL();
  link.download="相伴徽章-"+r.name+".png";
  link.click();
}
extraPages.awards=badgePage;
Object.assign(extraActions,{
  viewBadge:showBadge,badgeCard,
  filterBadges:key=>{
    badgeFilter=key;
    renderBook();
    const index=document.querySelector(".badge-page .book-index");
    index.scrollLeft=index.querySelector(".current").offsetLeft-index.clientWidth/2;
  }
});
