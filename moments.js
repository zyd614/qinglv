"use strict";
const catTasks={feed:["喂食","fish"],brush:["梳毛","brush"],playcat:["陪玩","volleyball"]};
function petName() {return rowsOf("petname")[0]?.name||"团团";}
function petPanel(hasCat) {
  if (!hasCat) return panel("等一只小猫回家",`<p>攒够 6 颗爱心，就能一起领养橘猫。你们可以给它起名字，每天分工照顾它。</p>`,
    doBtn("buy","领养橘猫","cat","soft","cat"));
  const {growth,tasks}=state.together;
  const care=tasks.filter(t=>Object.hasOwn(catTasks,t.task));
  const count=Object.keys(catTasks).reduce((sum,k)=>sum+(growth[k]||0),0);
  const level=count>=60?"形影不离":count>=20?"亲密伙伴":count>=5?"渐渐熟悉":"初来乍到";
  const threshold=[5,20,60].find(n=>n>count);
  return panel(esc(petName())+" 的一天",`<div class="cat-level">
    <b>${icon("paw-print")}${level}</b><small>一起照料 ${count} 次</small>
    ${progress(count,threshold||count)}<p>${threshold?`再照料 ${threshold-count} 次，和它更亲近。`:"它已经很信任你们了。"}</p></div>
    <div class="pet-pair">${[state.user,partner()].map(p=>{
      const done=care.filter(t=>t.author===p.id).map(t=>catTasks[t.task][0]);
      return lineItem(esc(p.name),done.join(" · ")||"今天还没有照料","",avatar(p));
    }).join("")}</div>
    <div class="cat-actions">${Object.entries(catTasks).map(([k,[label,glyph]])=>
      care.some(t=>isMe(t)&&t.task===k)?`<span>${icon("check")}${label}</span>`:doBtn(k,label,glyph,"soft")).join("")}</div>`,
    doBtn("petname","改名","pen-line","link"));
}
const wraps={rose:"莓果红",sea:"海盐蓝",sun:"蜂蜜金"};
function giftArt(wrap,opened=false) {
  return `<div class="parcel ${wrap} ${opened?"unwrapped":""}" aria-hidden="true"><i></i><b></b><span></span>${icon("heart")}</div>`;
}
const giftById=id=>rowsOf("gift").find(g=>g.id===id);
function openGift(id) {
  delete viewOptions.giftYear;
  const url=pagePath("gifts")+(id?"?gift="+encodeURIComponent(id):"");
  if (location.pathname+location.search!==url) history.pushState(null,"",url);
  navigate("gifts",true);
}
function selectGiftYear(year) {
  viewOptions.giftYear=year;
  history.replaceState(null,"",pagePath("gifts"));
  renderBook();
  enterPage([document.querySelector(".parcel-stage")]);
}
function giftStatus(g,reply) {
  if (reply) return isMe(reply)?"你已经回信":"收到回信";
  if (g.opened) return "已拆开";
  if (g.day>todayKey()) return `还有 ${daysFrom(g.day)} 天`;
  return isMe(g)?"等对方拆开":"可以拆开了";
}
function giftPage() {
  const gifts=rowsOf("gift"),today=todayKey();
  const years=[...new Set(gifts.map(g=>g.day.slice(0,4)))].sort().reverse();
  const id=new URLSearchParams(location.search).get("gift");
  const picked=giftById(id);
  const year=picked?.day.slice(0,4)||(years.includes(viewOptions.giftYear)?viewOptions.giftYear:"");
  const list=gifts.filter(g=>g.day.startsWith(year));
  const replies=new Map(rowsOf("giftreply").map(r=>[r.gift,r]));
  const nearest=list.filter(g=>!g.opened&&!isMe(g)).sort((a,b)=>a.day.localeCompare(b.day))[0];
  const selected=picked||nearest||list[0];
  const next=upcoming().find(e=>e.type==="event"&&e.diff>=0);
  const hidden=g=>!isMe(g)&&!g.opened;
  const title=g=>hidden(g)?"一份未拆的惊喜":g.title;
  const from=g=>isMe(g)?"送给 "+nameOf(partner().id):nameOf(g.author)+" 送给你";
  function feature(g) {
    if (id&&!picked) return `<div class="parcel-stage"><h2>这份礼物已撤回或不可用</h2>${doBtn("openGift","返回礼盒","arrow-left","outline")}</div>`;
    if (!g) return `<div class="first-gift town-banner">${townPicture("gifts")}<div>
      <h2>第一份礼物，送给${nameOf(partner().id)}</h2>
      <p>写好卡片，等约定的日子再拆封。</p>
      ${doBtn("gift","准备礼物","gift","primary",next?.target||"")}</div></div>`;
    const reply=replies.get(g.id),mine=isMe(g);
    return `<article class="parcel-stage" data-gift="${g.id}">
      <div class="parcel-meta"><span>${from(g)}</span><time>${g.day.replaceAll("-",".")} 拆封</time></div>
      ${giftArt(g.wrap,!!g.opened)}
      ${g.opened?personalStar(g):""}
      <h2>${esc(title(g))}</h2>
      ${hidden(g)?`<p>${g.day>today?`再等 ${daysFrom(g.day)} 天，就能拆开这份礼物。`:"礼物已经到了，亲手拆开吧。"}</p>`:
        `<p class="parcel-letter">${esc(g.content)}</p>`}
      ${reply?`<blockquote><b>${nameOf(reply.author)} 的回信</b><p>${esc(reply.content)}</p><time>${time(reply.created)}</time></blockquote>`:""}
      ${g.opened?(!mine&&!reply?doBtn("replyGift","写封回信","pen-line","primary",g.id):`<small>${time(g.opened)} 已拆开</small>`):
        mine?doBtn("withdraw","撤回礼物","undo-2","outline",g.id):
        g.day<=today?doBtn("unwrap","拆礼物","gift","primary",g.id):""}
      </article>`;
  }
  return `<div class="post-center">
    <header><h1>惊喜礼盒</h1>${gifts.length?doBtn("gift","送礼物","plus","primary"):goPage("events","看纪念日","link","calendar-days")}</header>
    <div class="quick">${doBtn("myKeepsakes","我的珍藏","bookmark","link")}${doBtn("startSecret","交换秘密","mail","link","secret")}${doBtn("startSecret","埋下胶囊","clock","link","capsule")}</div>
    <div class="post-columns${gifts.length||id?"":" first-parcel"}">
      ${feature(selected)}
      ${!gifts.length&&!id?`<section class="dispatch"><h2>选个拆礼物的日子</h2>
        <div>${dispatchDates("gift",[[today,"今天就拆"],[addDays(today,1),"明天给你"],[next?.target||addDays(today,7),next?.title||"一周后"]])}</div></section>`:""}
      <aside class="parcel-list" ${gifts.length?"":"hidden"}>
        <header><h2>往来礼物</h2>
          <select id="giftYear" aria-label="按拆封年份查看"><option value="">全部年份</option>
            ${years.map(y=>`<option ${year===y?"selected":""} value="${y}">${y} 年</option>`).join("")}</select>
        </header>
        ${list.map(g=>`<button type="button" data-do="openGift" data-value="${g.id}" aria-pressed="${selected===g&&(!id||!!picked)}">
          ${giftArt(g.wrap,!!g.opened)}<span><b>${esc(title(g))}</b><small>${g.day} · ${isMe(g)?"送出":"收到"}</small></span>
          <em>${giftStatus(g,replies.get(g.id))}</em></button>`).join("")||`<p class="sub">送出或收到礼物后，就能在这里翻看。</p>`}
        ${gifts.length?goPage("events","从纪念日挑个日子","link","calendar-days"):""}
      </aside></div></div>`;
}
function replyGift(id) {
  const g=giftById(id);
  if (!g?.opened||isMe(g)) return toast("这份礼物暂时无法回信。");
  openEditor("回信给"+partner().name,`<p class="parcel-quote">${esc(g.title)}</p>`+
    noteBox("想对另一半说的话","content",400,"required")+
    `<p class="sub">一份礼物可以回信一次。寄出后会留在这份礼盒里。</p>`,"寄出回信",async data=>{
      await saveTogether("giftreply",{id,content:data.content});
      toast("回信已寄出。");
    });
}
async function unwrapGift(id) {
  try {
    await saveTogether("unwrap",{id});
  } catch (error) {
    if ([404,409].includes(error.status)) await refresh();
    throw error;
  }
  const gift=giftById(id);
  if (!gift||tab!=="gifts") return;
  openEditor("拆开惊喜",`<div class="reveal">${giftArt(gift.wrap,true)}
    <h2>${esc(gift.title)}</h2><p>${esc(gift.content)}</p>
    ${doBtn("replyGift","写封回信","pen-line","primary",id)}</div>`);
  if (!motionEnabled()) return;
  const reveal=$("modal").querySelector(".reveal");
  for (const lid of reveal.querySelectorAll(".parcel b,.parcel span")) {
    lid.animate([{transform:"translate(-8px,22px) rotate(-9deg)"},{transform:"translateY(-10px) rotate(5deg)"},{transform:"none"}],
      {duration:460,easing:paperEase});
  }
  reveal.querySelector(".parcel svg").animate([{opacity:0,transform:"translateY(24px) scale(.5)"},{opacity:1,transform:"none"}],
    {delay:110,duration:360,fill:"backwards",easing:paperEase});
}
function giftEditor(day) {
  const draft=pageDrafts.get("gift");
  day=day||draft?.day;
  const occasions=upcoming().filter(e=>e.diff>=0&&e.type==="event").slice(0,12);
  const presets=[["","自己选日期"],...occasions.map(e=>[e.target,e.title+" · "+e.target])];
  openEditor("准备惊喜",`${inputBox("title","礼物名称")}
    ${noteBox("卡片内容","content",600,"required")}
    ${selectBox("wrap","选择包装",Object.entries(wraps),"rose")}
    ${selectBox("occasion","选一个纪念日",presets,day||"")}
    ${inputBox("day","拆封日期","date",day||todayKey(),`required min="${todayKey()}"`)}
    <p class="sub">这是一张数字心意卡。对方拆开前看不到名称和内容，拆开后不能撤回。按北京时间计算。</p>`,
    "送出礼盒",async({title,content,wrap,day})=>{
      const previous=new Set(rowsOf("gift").map(g=>g.id));
      await saveTogether("gift",{title,content,wrap,day});
      const created=rowsOf("gift").find(g=>isMe(g)&&!previous.has(g.id));
      if (created&&tab==="gifts") openGift(created.id);
      pageDrafts.delete("gift");toast("礼盒已送出。");
    });
  const fields=$("editor").elements;
  if (draft) {
    fields.title.value=draft.title;
    fields.content.value=draft.content;
    fields.wrap.value=draft.wrap;
  }
  $("modal").dataset.kind="collection";
  const keep=()=>pageDrafts.set("gift",Object.fromEntries(new FormData($("editor"))));
  $("fields").insertAdjacentHTML("beforeend",'<div class="paper-head"><small>草稿仅留在当前标签页。</small><button type="button" class="link" id="dropGiftDraft">丢弃草稿</button></div>');
  $("dropGiftDraft").onclick=()=>{pageDrafts.delete("gift");$("modal").close();};
  for (const field of [fields.title,fields.content,fields.day]) field.addEventListener("input",keep);
  const preview=document.createElement("div");
  preview.className="wrap-picker";
  fields.wrap.closest("label").hidden=true;
  preview.setAttribute("role","group");
  preview.setAttribute("aria-label","选择包装");
  const caption=document.createElement("b");
  caption.textContent="选择包装";
  fields.wrap.closest("label").after(caption,preview);
  const paint=()=>{
    preview.innerHTML=Object.keys(wraps).map(key=>`<button type="button" aria-pressed="${fields.wrap.value===key}" data-wrap="${key}">${giftArt(key)}${wraps[key]}</button>`).join("");
  };
  preview.onclick=event=>{
    const key=event.target.closest("button[data-wrap]")?.dataset.wrap;
    if (!key) return;
    fields.wrap.value=key;keep();
    paint();
    preview.querySelector("[aria-pressed=true]").focus({preventScroll:true});
  };
  fields.wrap.onchange=paint;
  paint();
  fields.occasion.onchange=()=>{if(fields.occasion.value) fields.day.value=fields.occasion.value;};
  fields.day.onchange=()=>{fields.occasion.value="";};
}
extraPages.gifts=giftPage;
Object.assign(extraActions,{
  petname:()=>openEditor("给橘猫取名",inputBox("name","你们想怎么叫它？","text",petName(),"required maxlength=10"),"保存名字",data=>saveTogether("petname",data)),
  brush:()=>careForCat("brush"),playcat:()=>careForCat("playcat"),
  starlight:async()=>{
    if (!rowsOf("starlight").length) await saveTogether("starlight",{});
    openEditor("藏在天空里的信",`<div class="sky-secret">${icon("sparkles")}<h2>你们点亮了一片星空</h2>
      <p>那天，你们各自带来一壶水。树长高了一点，星星也近了一点。</p>
      <small>${esc(rowsOf("starlight")[0].day)} · 小屋的第一枚星章</small></div>`);
  },
  gift:giftEditor,openGift,replyGift,unwrap:unwrapGift,
  withdraw:async id=>{
    if (!confirm("撤回这份尚未拆开的礼物？")) return;
    await saveTogether("withdraw",{id});
    if (tab==="gifts") selectGiftYear(viewOptions.giftYear||"");
    toast("已撤回礼物。");
  }
});
