"use strict";

const bookBatch=8;
const scrapbook={};
function resetScrapbook() {
  Object.assign(scrapbook,{year:"",month:"",onlyPhotos:false,page:0,anniversary:""});
}
resetScrapbook();

function bookSelection(posts,filters) {
  const years=new Set(),months=new Set(),items=[];
  let pictures=0;
  for (const post of posts) {
    const day=stampDay(post.createdAt);
    years.add(day.slice(0,4));
    if (filters.year&&!day.startsWith(filters.year)) continue;
    months.add(day.slice(5,7));
    if (filters.month&&day.slice(5,7)!==filters.month) continue;
    if (post.image) pictures++;
    if (post.image||!filters.onlyPhotos) items.push(post);
  }
  const pages=Math.max(1,Math.ceil(items.length/bookBatch));
  const page=Math.min(pages-1,Math.max(0,filters.page));
  items.reverse();
  return {items,years,months,pictures,pages,page,excerpt:items.slice(page*bookBatch,(page+1)*bookBatch)};
}
const bookRange=()=>bookSelection(state.dailies,scrapbook);
function bookPages({pages,page,items},where) {
  if (pages===1) return "";
  const prev=page>0?doBtn("bookPage","上一页","chevron-left","link",page-1):"<span></span>";
  const next=page<pages-1?doBtn("bookPage","下一页","chevron-right","link",page+1):"<span></span>";
  return `<div role="navigation" class="scrap-nav no-print" aria-label="${where}翻页">${prev}
    <label>${page+1} / ${pages} 页 ${icon("chevron-down")}
      <select class="scrap-jump" aria-label="跳到第几页">${Array.from({length:pages},(_,n)=>
        `<option value="${n}" ${n===page?"selected":""}>第 ${n+1} 页 · ${stampDay(items[n*bookBatch].createdAt)}</option>`).join("")}</select>
    </label>${next}</div>`;
}
function bookHeading({items,pictures}) {
  const filtered=scrapbook.year||scrapbook.onlyPhotos;
  const dates=items.length?[items[0],items.at(-1)].map(p=>stampDay(p.createdAt)):[];
  const range=dates.length?[...new Set(dates)].join("  —  ").replaceAll("-","."):"";
  return `<header class="scrap-cover">
    <div><span>${filtered?"选中的日常":"全部日常"}　/　${items.length} 篇 · ${pictures} 张照片</span>
      <h2>${nameOf(state.user.id)} 和 ${nameOf(partner().id)}</h2>
      <p>${range}</p><small>从 ${esc(state.space.since)} 起，已相伴 ${daysTogether()} 天</small>
    </div>
    <img src="${state.user.theme==="ocean"?"/harbor.svg":"/bloom.svg"}" alt="">
  </header>`;
}
function bookRows(posts,print=false) {
  return posts.map(post=>`<article class="scrap-leaf">
    <header><time>${stampDay(post.createdAt).replaceAll("-"," . ")}</time><b>${nameOf(post.author)}</b></header>
    ${post.image?(print?`<img src="${esc(post.image)}" alt="手记照片">`:imageButton(post,"scrap-shot")):""}
    ${post.content?`<p>${esc(post.content)}</p>`:""}</article>`).join("");
}
function bookPage() {
  const selection=bookRange(),{items,years,months,pages,page}=selection;
  const {year,month,onlyPhotos}=scrapbook;
  const controls=state.dailies.length?`<div class="scrap-filters no-print">
    <select id="scrapYear" aria-label="纪念册年份"><option value="">全部年份</option>
      ${[...years].sort().reverse().map(y=>`<option value="${y}" ${year===y?"selected":""}>${y} 年</option>`).join("")}
      ${year&&!years.has(year)?`<option value="${year}" selected>${year} 年</option>`:""}</select>
    <select id="scrapMonth" aria-label="纪念册月份" ${year?"":"disabled"}><option value="">全部月份</option>
      ${Array.from({length:12},(_,i)=>`<option value="${pad(i+1)}" ${month===pad(i+1)?"selected":""}
        ${months.has(pad(i+1))?"":"disabled"}>${i+1} 月</option>`).join("")}</select>
    <label><input id="scrapPhotos" type="checkbox" ${onlyPhotos?"checked":""}>只看有图</label>
  </div>`:"";
  return `<section class="scrap">
    <header class="scrap-head no-print"><h1>纪念册</h1>
      ${items.length?doBtn("saveBook","保存 "+items.length+" 篇","download","primary"):""}</header>
    ${controls}
    ${items.length?`<div id="printView">
      ${bookHeading(selection)}
      <div class="no-print">
        <div class="scrap-guide"><p>按时间从早到晚排列。保存时包含所选范围的全部 ${items.length} 篇，可在打印窗口另存为 PDF。</p>
          ${pages>1?doBtn("bookPage",page===pages-1?"回到开头":"看最近一篇",page===pages-1?"arrow-up":"arrow-down","link",page===pages-1?0:"last"):""}</div>
        ${bookPages(selection,"顶部")}
        <div id="bookReading">${bookRows(selection.excerpt)}</div>
        ${bookPages(selection,"底部")}
      </div><div id="bookAll"></div>
    </div>`:`<div class="scrap-empty"><img src="/camera.svg" alt="">
      ${state.dailies.length?`<h2>这个范围没有日常</h2>${doBtn("clearBook","查看全部日常","rotate-ccw","outline")}`:
        `<h2>等你们写下第一页</h2>${action("post","写日常","feather","primary")}`}</div>`}
    </section>`;
}
function mountScrapbook() {
  if ($("memoryChoice")) $("memoryChoice").onchange=e=>chooseAnniversary(e.target.value);
  if (!$("scrapYear")) return;
  $("scrapYear").onchange=e=>filterBook({year:e.target.value,month:""});
  $("scrapMonth").onchange=e=>filterBook({month:e.target.value});
  $("scrapPhotos").onchange=e=>filterBook({onlyPhotos:e.target.checked});
  for (const el of document.querySelectorAll(".scrap-jump")) el.onchange=e=>turnBookPage(e.target.value);
}
function filterBook(changes) {
  Object.assign(scrapbook,changes,{page:0});
  renderBook();
  enterPage([$("bookReading")],6);
}
function turnBookPage(value) {
  const last=value==="last";
  scrapbook.page=last?bookRange().pages-1:Number(value);
  renderBook();
  const target=last?$("bookReading")?.lastElementChild:document.querySelector(".scrap-nav");
  target?.scrollIntoView({block:last?"end":"start",behavior:"instant"});
  enterPage([$("bookReading")],7);
}

// Keep the full selection out of the screen DOM until a print is requested.
function prepareBookPrint() {
  const all=$("bookAll");
  if (tab!=="book"||!all||all.childElementCount) return;
  all.innerHTML=bookRows(bookRange().items,true);
}
window.addEventListener("beforeprint",prepareBookPrint);
window.addEventListener("afterprint",()=>$("bookAll")?.replaceChildren());
async function saveBook() {
  if (!$("bookAll")||$("printView").classList.contains("printing")) return;
  const all=$("bookAll");
  prepareBookPrint();
  try {await printPages();}
  finally {all.replaceChildren();}
}

function memoryDays(posts,today) {
  const days=new Map();
  for (const post of posts) {
    const date=stampDay(post.createdAt),key=date.slice(5);
    if (date>=today) continue;
    if (!days.has(key)) days.set(key,new Map());
    const years=days.get(key),year=date.slice(0,4);
    if (!years.has(year)) years.set(year,[]);
    years.get(year).push(post);
  }
  return days;
}
const memoryLabel=key=>Number(key.slice(0,2))+" 月 "+Number(key.slice(3))+" 日";
function memoriesPage() {
  const now=todayKey(),today=now.slice(5);
  const days=memoryDays(state.dailies,now);
  const key=days.has(scrapbook.anniversary)?scrapbook.anniversary:today;
  const groups=days.get(key);
  const keys=[...new Set([today,...days.keys()])].sort(),pos=keys.indexOf(key);
  const options=keys.map(k=>`<option value="${k}" ${k===key?"selected":""}>${memoryLabel(k)}${k===today?" · 今天":""}</option>`).join("");
  const dayBar=keys.length>1?`<div class="echo-days">
    ${doBtn("chooseAnniversary","前一个有记录的日期","chevron-left","icon",keys[(pos+keys.length-1)%keys.length])}
    <label>${memoryLabel(key)}${icon("chevron-down")}<select id="memoryChoice" aria-label="翻到另一个日期">${options}</select></label>
    ${doBtn("chooseAnniversary","下一个有记录的日期","chevron-right","icon",keys[(pos+1)%keys.length])}
    ${key!==today?doBtn("chooseAnniversary","回到今天","rotate-ccw","link",today):""}</div>`:`<h2>${memoryLabel(today)}</h2>`;
  const recent=[...new Set(state.dailies.map(r=>stampDay(r.createdAt)).filter(d=>d<now))].slice(0,4);
  const sameDay=groups?[...groups].sort(([a],[b])=>b.localeCompare(a)).map(([year,posts])=>
    `<section class="echo-year"><div><h2>${year} 年</h2>${doBtn("monthFromMemory","翻看月报","arrow-up-right","link",year+"-"+key)}</div>
      ${posts.map(p=>postCard(p)).join("")}</section>`).join(""):"";
  return `<div class="echo">
    <header class="scrap-head"><h1>那年今日</h1>${action("post","写日常","feather","primary")}</header>
    ${dayBar}
    <div id="echoPages">${sameDay||`<div class="echo-blank">
      <img alt="" src="${state.user.theme==="ocean"?"/harbor.svg":"/bloom.svg"}">
      <div><h2>往年的今天还没有手记</h2>
      <p>${recent.length?"也可以翻翻最近的日子。":"把今天记下来，明年这一天就能翻到。"}</p></div></div>
      ${recent.length?`<section class="echo-recent"><h2>最近写过的日子</h2>
        ${recent.map(date=>{
          const posts=days.get(date.slice(5)).get(date.slice(0,4)),image=posts.find(p=>p.image);
          return `<button data-do="chooseAnniversary" data-value="${date.slice(5)}">
            ${image?`<img loading="lazy" src="${esc(image.image)}" alt="">`:icon("notebook-pen")}
            <span><time>${date.replaceAll("-"," . ")}</time><b>${esc(posts.find(p=>p.content)?.content||"留了一张照片")}</b></span>${icon("arrow-up-right")}
          </button>`;
        }).join("")}</section>`:""}`}</div></div>`;
}
function chooseAnniversary(key) {
  scrapbook.anniversary=key;
  renderBook();
  window.scrollTo({top:0,behavior:"instant"});
  enterPage([$("echoPages")],8);
}
Object.assign(extraPages,{book:bookPage,memories:memoriesPage});
Object.assign(extraActions,{
  saveBook,bookPage:turnBookPage,chooseAnniversary,
  clearBook:()=>filterBook({year:"",month:"",onlyPhotos:false}),
  monthFromMemory:day=>{viewOptions.review=day.slice(0,7);viewOptions.reportDay=day;navigate("review");}
});
