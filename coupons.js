"use strict";

const couponIdeas=[
  ["抱抱券","无论今天过得怎么样，见面先给你一个长长的拥抱。","berry","heart"],
  ["早餐券","明早你可以多睡一会儿，买菜、做饭和洗碗都交给我。","honey","utensils"],
  ["电影券","你选片，我准备零食。今晚把沙发第一排留给你。","iris","clapperboard"],
  ["奶茶券","今天的第一杯我请，甜度、加料都听你的。","leaf","coffee"],
  ["散步券","找一个傍晚，放下手机，一起走一条没走过的小路。","sea","map-pin"],
  ["晚安券","睡前给你读一段喜欢的文字，陪你说说今天的事。","iris","moon"]
];
const couponView={};
function resetCoupons() {
  Object.assign(couponView,{tab:"active",limit:8,albumLimit:6});
}
resetCoupons();
const couponById=id=>rowsOf("coupon").find(r=>r.id===id);
const couponNumber=r=>r.id.slice(0,8).toUpperCase();
const couponDate=ms=>new Date(ms+28800000).toISOString().slice(0,16).replace("T"," ");
const couponBook=()=>rowsOf("coupon").filter(r=>r.status==="used").sort((a,b)=>(b.usedAt||b.updated)-(a.usedAt||a.updated));
function couponStamp(r) {
  return `<span class="cp-seal" aria-hidden="true">${icon(togetherCatalog.couponIcons[r.motif]?r.motif:"heart")}</span>`;
}
function couponDeadline(r) {
  if (!r.expires) return "长期有效";
  const days=daysFrom(r.expires);
  if (r.status==="issued"&&days>=0&&days<=3) return ["今天到期","明天到期","2 天后到期","3 天后到期"][days];
  return r.expires+" 到期";
}
function couponFace(r,preview=false) {
  const status={issued:isMe(r)?"已送出":"可使用",pending:"待兑现",used:"已兑现",expired:"已过期"};
  return `<div class="cp-face" data-color="${esc(r.color||"berry")}">
    <div class="cp-text"><div class="cp-top">
      <span>${preview?"赠给 "+nameOf(partner().id):nameOf(r.author)+" 送给 "+nameOf(isMe(r)?partner().id:state.user.id)}</span>
      ${preview||r.status==="used"?"":`<b>${status[r.status]}</b>`}</div>
      <h3>${esc(r.title||"给你的专属券")}</h3>
      ${r.note?`<p>${esc(r.note)}</p>`:""}
      <div class="cp-valid">${icon("calendar-days")}${preview?r.expires?esc(r.expires)+" 到期":"长期有效":couponDeadline(r)}</div>
    </div>
    <div class="cp-stub">${r.status==="used"?'<strong class="cp-paid">已兑现</strong>':couponStamp(r)}<span>${preview?"仅限一次":"№ "+couponNumber(r)}</span><i></i></div>
  </div>`;
}
function couponTrail(r) {
  const list=[["赠送",r.created],["申请",r.requestedAt||(r.status==="pending"&&r.updated)],["兑现",r.usedAt||(r.status==="used"&&r.updated)]];
  return `<div class="cp-trail">${list.filter(([,at])=>at).map(([label,at])=>`<span>${label} ${couponDate(at)}</span>`).join("")}</div>`;
}
function couponCard(r) {
  const button=(key,label,glyph,style="primary")=>doBtn(key,label,glyph,style,r.id);
  let action=button("copyCoupon","再送一张","copy","link"),hint="等对方申请兑换";
  if (r.status==="pending") {
    action=isMe(r)?button("honor","确认兑现","check"):goPage("redemptions","兑换纪念册","link","book-heart");
    hint=isMe(r)?"实际兑现后再确认":"等对方确认兑现";
  } else if (r.status==="expired") {
    hint="已过期，无法申请";
    if (!isMe(r)) action=button("copyCoupon","回赠同款","gift","link");
  } else if (!isMe(r)) {
    action=button("redeem","申请兑换","ticket-check");
    hint="仅限使用一次";
  }
  return `<article class="cp-item" data-coupon="${r.id}">
    ${couponFace(r)}${couponTrail(r)}
    <div class="cp-foot"><span>${hint}</span>${action}</div>
  </article>`;
}
function couponBanner(used) {
  return `<section class="paper cp-banner"><div><div class="ribbon">${icon("gift")}给 ${nameOf(partner().id)}</div>
    <h2>这一次，换我请你</h2>
    <div class="cp-buttons">${doBtn("coupon","自制兑换券","plus","primary")}
      ${goPage("redemptions","兑换纪念册 · "+used,"outline","book-heart")}</div></div>
    <div class="cp-art" aria-hidden="true"><i>${icon("sparkles")}</i><i>${icon("sparkle")}</i>
      <div class="cp-back"></div><div class="cp-slip">${icon("coffee")}</div><div class="cp-slip">${icon("heart")}</div>
      <div class="cp-pocket"><b>${icon("heart")}</b></div>
    </div></section>`;
}
function couponPage() {
  const rows=rowsOf("coupon"),active=rows.filter(r=>r.status==="pending"||r.status==="issued");
  const priority=r=>r.status==="pending"&&isMe(r)?0:r.status==="issued"&&!isMe(r)?1:2;
  active.sort((a,b)=>priority(a)-priority(b)||
    (priority(a)===1?(a.expires||"9999-12-31").localeCompare(b.expires||"9999-12-31"):0)||b.updated-a.updated);
  const tabs=[
    ["active","券夹",active],["received","我收到的",active.filter(r=>!isMe(r))],
    ["sent","我送出的",active.filter(isMe)],["pending","待兑现",active.filter(r=>r.status==="pending")],
    ["expired","已过期",rows.filter(r=>r.status==="expired")]
  ];
  const selected=tabs.find(([key])=>key===couponView.tab)||tabs[0];
  const items=selected[2];
  const templates=`<section class="paper cp-ideas"><div class="paper-head"><h2>挑一张，写给对方</h2><small>送出前可修改</small></div>
    <div>${couponIdeas.map(([title,,color,motif],i)=>`<button type="button" data-do="coupon" data-value="${i}" data-color="${color}">
      ${icon(motif)}<b>${title}</b></button>`).join("")}</div></section>`;
  const wallet=`<section class="paper cp-wallet"><div class="cp-tabs" role="group" aria-label="券夹筛选">${tabs.map(([key,label,list])=>
    `<button type="button" data-do="couponTab" data-value="${key}" aria-pressed="${key===selected[0]}">${label} ${list.length}</button>`).join("")}</div>
    ${items.length?`<div class="cp-grid">${items.slice(0,couponView.limit).map(couponCard).join("")}</div>`:
      blank(active.length?"这个分类暂时没有兑换券。":rows.some(r=>r.status==="used")?"兑现过的券都在兑换纪念册里。":"还没有兑换券，挑一张喜欢的送给对方吧。","ticket")}
    ${items.length>couponView.limit?doBtn("moreCoupons","查看更多","chevron-down","link"):""}
    <p class="sub">收券人申请，送券人兑现后确认。有效期按北京时间计算，已申请的券不会过期。</p></section>`;
  const used=rows.filter(r=>r.status==="used").length;
  return `<div id="couponDesk" class="stack">
    <header class="cp-head"><h1>恋爱兑换券</h1>${active.length?doBtn("coupon","送一张券","plus","primary"):""}</header>
    ${active.length?`<div class="cp-head cp-summary"><span>${icon("ticket")}待我确认 ${active.filter(r=>r.status==="pending"&&isMe(r)).length} 张</span>
      ${goPage("redemptions","兑换纪念册 · "+used,"link","book-heart")}</div>${wallet}${templates}`:
      couponBanner(used)+templates+(rows.length?wallet:"")}</div>`;
}

function couponMemory(r,notes) {
  const entry=p=>{
    const mine=p.id===state.user.id;
    const note=notes.find(n=>n.author===p.id);
    const post=note?.photo&&photos().find(photo=>photo.id===note.photo);
    return `<div class="cp-page"><div class="cp-writer">${avatar(p)}<b>${esc(p.name)}</b>
      ${mine?doBtn("couponMemo",note?"修改回忆":"写段回忆","pencil","link",r.id):""}</div>
      ${post?imageButton(post):""}
      ${note?`<p>${esc(note.content)}</p>`:`<p class="sub">${mine?"记下那天的小细节。":"等对方写下这一页。"}</p>`}</div>`;
  };
  return `<article class="paper cp-album" data-coupon="${r.id}">
    <div class="cp-head"><span>${icon("stamp")}${stampDay(r.usedAt||r.updated)}</span>${doBtn("copyCoupon","再送一张","gift","link",r.id)}</div>
    ${couponFace(r)}${couponTrail(r)}
    <div class="cp-spread">${entry(state.profiles[r.author])}${entry(isMe(r)?partner():state.user)}</div></article>`;
}
function redemptionPage() {
  const all=couponBook(),notes=new Map();
  for (const r of rowsOf("couponmemo")) {
    if (!notes.has(r.ticket)) notes.set(r.ticket,[]);
    notes.get(r.ticket).push(r);
  }
  return `<div class="stack" id="redemptionBook">
    <header class="cp-head"><h1>兑换纪念册</h1>${goPage("coupons","回到券夹","link","ticket")}</header>
    ${all.length?`<p class="cp-summary">${all.length} 份承诺已兑现</p>`:""}
    ${all.length?all.slice(0,couponView.albumLimit).map(r=>couponMemory(r,notes.get(r.id)||[])).join(""):
      `<section class="cp-unwritten"><div class="cp-book-art" aria-hidden="true"><span>${icon("heart")}</span><span>${icon("stamp")}</span></div>
       <h2>留给第一次兑现的那天</h2><p>送券人确认兑现后，两个人都能在这里写下回忆、选一张照片。</p>
       ${goPage("coupons",rowsOf("coupon").some(r=>r.status==="pending")?"查看待兑现的券":"去挑一张券","primary","ticket")}</section>`}
    ${all.length>couponView.albumLimit?doBtn("olderCoupons","更早的记录","chevron-down","link"):""}
  </div>`;
}

function couponPicker(name,label,values,value) {
  return `<fieldset class="cp-picker"><legend>${label}</legend>${Object.entries(values).map(([key,text])=>
    `<label title="${text}" ${name==="color"?`data-color="${key}"`:""}><input type="radio" name="${name}" aria-label="${text}"
      value="${key}" ${key===value?"checked":""}><span>${icon(name==="color"?"check":key)}</span></label>`).join("")}</fieldset>`;
}
function composeCoupon(index,copy) {
  const [title,note,color,motif]=copy?[copy.title,copy.note,copy.color||"berry",copy.motif||"heart"]:
    couponIdeas[index]||["","","berry","heart"];
  openEditor("送一张兑换券",`<div class="cp-compose">
    <div id="couponPreview"></div>
    <div class="cp-edit">${inputBox("title","券名","text",title,'maxlength=60 required placeholder="例如，周日早餐券"')}
      <label>使用说明（选填）<textarea name="note" maxlength="180" rows="2" placeholder="打算怎样兑现这份承诺？">${esc(note)}</textarea></label>
      ${couponPicker("color","券面颜色",togetherCatalog.couponColors,color)}
      ${couponPicker("motif","图案",togetherCatalog.couponIcons,motif)}
      ${inputBox("expires","有效期至（选填）","date","",`min="${todayKey()}" max="9999-12-31"`)}
      <div class="cp-shortcuts">${[[0,"长期有效"],[7,"一周后"],[30,"30 天后"]].map(([n,label])=>
        `<button type="button" data-days="${n}">${label}</button>`).join("")}</div>
      <p class="sub">截止日当天仍可申请，以北京时间为准。留空则长期有效。</p>
    </div></div>`, "确认送给 "+partner().name,async data=>{
      const known=new Set(rowsOf("coupon").map(r=>r.id));
      await saveTogether("coupon",data);
      if (tab!=="coupons"&&tab!=="redemptions") return;
      const sent=rowsOf("coupon").find(r=>isMe(r)&&!known.has(r.id));
      if (tab!=="coupons") navigate("coupons");
      if (sent) {
        couponView.tab="sent";
        couponView.limit=8;
        renderBook();
        const card=document.querySelector(`[data-coupon="${sent.id}"]`);
        card?.scrollIntoView({block:"center"});
        if (card&&motionEnabled()) {
          card.classList.add("cp-arrive");
          card.querySelector(".cp-face").addEventListener("animationend",()=>card.classList.remove("cp-arrive"),{once:true});
        }
      }
      toast("送出成功，对方可以在券夹里查看。");
    });
  $("modal").dataset.kind="coupon";
  const area=$("fields").querySelector(".cp-compose");
  const expires=$("editor").elements.expires;
  function preview() {
    const data=Object.fromEntries(new FormData($("editor")));
    $("couponPreview").innerHTML=couponFace(data,true);
    for (const b of area.querySelectorAll("[data-days]"))
      b.setAttribute("aria-pressed",expires.value===(+b.dataset.days?addDays(todayKey(),+b.dataset.days):""));
    icons();
  }
  area.addEventListener("input",preview);
  for (const button of area.querySelectorAll("[data-days]")) button.onclick=()=>{
    expires.value=+button.dataset.days?addDays(todayKey(),+button.dataset.days):"";
    preview();
  };
  preview();
}
function confirmCoupon(id,honor) {
  const r=couponById(id);
  if (!r) return;
  const title=honor?"确认已兑现这份承诺？":"向对方申请兑换？";
  const hint=honor?"确认后这张券会盖上兑现章，收进两个人的兑换纪念册，不能重复使用。":
    "提交后会提醒对方兑现。申请无法撤回，已申请的券到期后仍可兑现。";
  openEditor(title,couponFace(r)+`<p class="sub cp-hint">${hint}</p>`,honor?"已兑现，收入纪念册":"确认申请",async()=>{
    await saveTogether(honor?"honor":"redeem",{id});
    if (tab!=="coupons") return;
    if (honor) {
      navigate("redemptions");
      const stamp=document.querySelector('[data-coupon="'+id+'"] .cp-paid');
      if (stamp&&motionEnabled()) stamp.animate([
        {opacity:0,transform:"rotate(-22deg) scale(2.3)"},
        {opacity:1,transform:"rotate(-13deg) scale(.91)",offset:.62},
        {opacity:1,transform:"rotate(-13deg) scale(1.06)",offset:.77},
        {opacity:1,transform:"rotate(-13deg) scale(1)"}
      ],{duration:390,delay:220,fill:"backwards",easing:"ease-out"});
      toast("已兑现，来写下今天的回忆吧。");
    } else {
      couponView.tab="pending";
      couponView.limit=8;
      renderBook();
      toast("已申请兑换，等对方兑现。");
    }
  });
}
function editCouponMemo(id) {
  const r=couponById(id),note=rowsOf("couponmemo").find(n=>n.ticket===id&&isMe(n));
  const options=photos().map(p=>[p.id,stampDay(p.createdAt)+" · "+state.profiles[p.author].name+" · "+(p.content.slice(0,30)||"照片")]);
  openEditor("写在兑换纪念册里",`<p class="ribbon">${esc(r.title)} · ${stampDay(r.usedAt||r.updated)}</p>
    <label>我想记住的事<textarea name="content" maxlength="240" required>${esc(note?.content)}</textarea></label>
    ${selectBox("photo","相册照片（选填）",[["","不附照片"],...options],note?.photo)}
    <p class="sub">这段回忆两个人都能看到，只有你可以修改。</p>`,"保存回忆",async data=>{
      await saveTogether("couponmemo",{...data,id});
      toast("已写入兑换纪念册。");
    });
}
Object.assign(extraPages,{coupons:couponPage,redemptions:redemptionPage});
Object.assign(extraActions,{
  coupon:index=>composeCoupon(index),
  copyCoupon:id=>composeCoupon("",couponById(id)),
  redeem:id=>confirmCoupon(id,false),
  honor:id=>confirmCoupon(id,true),
  couponMemo:editCouponMemo,
  couponTab:key=>{couponView.tab=key;couponView.limit=8;renderBook();},
  moreCoupons:()=>{couponView.limit+=8;renderBook();},
  olderCoupons:()=>{couponView.albumLimit+=6;renderBook();}
});
