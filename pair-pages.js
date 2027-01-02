"use strict";

const pageDrafts=new Map();
const pairedById=id=>rowsOf("pairpage").find(r=>r.id===id);
const pairedLeaf=id=>rowsOf("pairleaf").find(r=>r.parent===id);
function personalStar(row) {
  return doBtn("keepTogether",row.kept?"取消珍藏":"珍藏",row.kept?"bookmark-check":"bookmark","link",row.id);
}
function pairPageShelf(moments=false) {
  const list=rowsOf("pairpage").filter(r=>(r.format==="moment")===moments);
  if (moments&&!list.length) return "";
  return `<section class="two-shelf">
    <div class="paper-head"><h2>${moments?"我们的纪念页":"两个人的秘密"}</h2>
      ${moments?"":`<div class="quick">${doBtn("startSecret","交换秘密","mail","link","secret")}
        ${doBtn("startSecret","埋下胶囊","clock","link","capsule")}</div>`}</div>
    ${list.map(r=>`<button type="button" data-do="pairBook" data-value="${r.id}" class="two-row">
      ${icon(r.kept?"bookmark-check":r.sealed?"lock-keyhole":"book-open")}<span><b>${esc(r.label)}</b>
      <small>${r.at?postTime(r.at)+" 开启":r.day}</small></span>
      <em>${!r.sealed?"翻开":r.paired?"等待到时":isMe(r)?"等对方":"轮到我"}</em>${icon("chevron-right")}</button>`).join("")||
      "<p>各写一段，等两人都提交再读。时光胶囊还能约定开启时间。</p>"}
    </section>`;
}
function findMoment(day,title,event) {
  return rowsOf("pairpage").find(r=>r.format==="moment"&&r.day===day&&
    (event?r.event===event:!r.event&&r.label===title));
}
function chooseMoment(day,title,event) {
  const existing=findMoment(day,title,event);
  if (existing) return showPairPage(existing.id);
  composePairPage("moment",null,day,title,event);
}
// Keep the native picker for keyboard and mobile use. A short filmstrip
// distinguishes photo-only entries even if they share a date and author.
function setupMomentPicker(selected) {
  const select=$("editor").elements.entry,query=$("momentSearch"),strip=$("momentStrip");
  const posts=state.dailies.map(p=>{
    const day=stampDay(p.createdAt),name=state.profiles[p.author]?.name||"";
    return {p,day,caption:day+" · "+name+" · "+(p.content.slice(0,26)||"一张照片"),
      search:[day,name,p.content].join(" ").toLowerCase()};
  });
  function preview() {
    const post=posts.find(({p})=>p.id===select.value)?.p;
    $("momentPreview").innerHTML=post?`${post.image?`<img alt="" src="${esc(post.image)}">`:""}<p>${esc(post.content)}</p>`:"";
    for (const button of strip.children) button.setAttribute("aria-pressed",String(button.value===select.value));
  }
  function filter(value) {
    const term=query.value.trim().toLowerCase();
    const matches=term?posts.filter(item=>item.search.includes(term)):posts;
    const options=[new Option(matches.length?"选一条日常（"+matches.length+"）":"没有找到，试试别的日期","")];
    for (const {p,caption} of matches) options.push(new Option(caption,p.id));
    select.replaceChildren(...options);
    select.value=matches.some(item=>item.p.id===value)?value:"";
    strip.innerHTML=matches.filter(({p})=>p.image).slice(0,12).map(({p,caption,day})=>
      `<button type="button" value="${esc(p.id)}" aria-label="${esc(caption)}"><img loading="lazy" src="${esc(p.image)}" alt=""><time>${day.slice(5).replace("-",".")}</time></button>`).join("");
    preview();
  }
  query.oninput=()=>filter(select.value);
  select.onchange=preview;
  strip.onclick=e=>{
    const button=e.target.closest("button");
    if (!button) return;
    select.value=button.value;
    preview();
    select.dispatchEvent(new Event("input",{bubbles:true}));
  };
  filter(selected);
}
function composePairPage(format,root=null,day="",label="",event="") {
  const moment=format==="moment",timed=format==="capsule",key=root?.id||[format,day,event||label].join("/"),draft=pageDrafts.get(key)||{};
  if (moment&&!state.dailies.length) {
    openEditor("挑一个真实瞬间",`<p>先在日常里记一件事或上传一张照片，再一起制作纪念页。</p>${goPage("dailies","去写日常","primary","pen-line")}`);
    return;
  }
  const title=root?.label||label||(timed?"时光胶囊":"双向秘密");
  openEditor(title,`<div id="pairPageDraft">
    <p class="sub">${moment?esc(day||root?.day)+" · 选中的日常仍在原处可见。双方选好后才公开各自的选择和寄语。":
      "双方都写好"+(timed?"并到了约定时间":"")+"才能看到内容。揭晓前可以撤回。"}</p>
    ${timed&&!root?`<div class="shore-split">${inputBox("day","开启日期","date",draft.day||addDays(todayKey(),30),"required")}
      ${inputBox("time","北京时间","time",draft.time||"20:00","required")}</div>`:""}
    ${moment?`<div class="moment-picker">
      <input id="momentSearch" type="search" aria-label="查找日常" placeholder="按原话、名字或日期找回忆" autocomplete="off">
      <div id="momentStrip"></div>
      <select required name="entry" aria-label="选一条日常"></select>
      <div id="momentPreview" aria-live="polite"></div>
    </div>`:""}
    <label>${moment?"给那天的我们（选填）":"想告诉对方的话"}<textarea name="note" rows="4" maxlength="480" ${moment?"":"required"}>${esc(draft.note||"")}</textarea></label>
    <div class="paper-head"><small>关闭后草稿仅留在本标签页，刷新即清除。</small><button type="button" id="discardPairDraft" class="link">丢弃草稿</button></div>
    </div>`,"封好这一页",async data=>{
    const at=timed&&!root?Date.parse(data.day+"T"+data.time+":00+08:00"):0;
    if (timed&&!root&&!(at>shoreTime())) throw new Error("请选择未来的时间。");
    const known=new Set(rowsOf("pairpage").map(r=>r.id));
    try {
      await saveTogether(root?"pairleaf":"pairpage",{id:root?.id,format,day,label,event,at,entry:data.entry||"",note:data.note});
    } catch (error) {
      if (!moment||root||error.status!==409||!$("modal").open||!fields.isConnected) throw error;
      const space=state.space.id;
      $("modal").close();
      await refresh();
      if (state?.space?.id!==space||$("modal").open) return;
      const existing=findMoment(day,label,event);
      if (!existing) throw error;
      if (!isMe(existing)&&!existing.paired) {
        pageDrafts.set(existing.id,data);
        pageDrafts.delete(key);
        composePairPage("moment",existing);
        $("modalError").textContent="对方也选好了。请确认你的选择，提交后双方就能看见。";
      } else showPairPage(existing.id);
      return;
    }
    pageDrafts.delete(key);
    const id=root?.id||rowsOf("pairpage").find(r=>isMe(r)&&!known.has(r.id))?.id;
    if (id&&fields.isConnected&&$("modal").open) showPairPage(id);
  });
  $("modal").dataset.kind="collection";
  const fields=$("pairPageDraft");
  if (moment) setupMomentPicker(draft.entry);
  fields.oninput=()=>{
    pageDrafts.set(key,Object.fromEntries(new FormData($("editor"))));
  };
  $("discardPairDraft").onclick=()=>{pageDrafts.delete(key);$("modal").close();};
}
function showPairPage(id) {
  const r=pairedById(id),s=pairedLeaf(id);
  if (!r) return toast("这一页已经撤回。");
  const waiting=!s&&!isMe(r),moment=r.format==="moment";
  const same=moment&&r.entry&&r.entry===s?.entry;
  const original=post=>post?`<figure>
    ${post.image?`<img src="${esc(post.image)}" alt="选中的照片">`:""}
    <figcaption><time>${stampDay(post.createdAt)}</time> · ${nameOf(post.author)} 的日常</figcaption>
    <p>${esc(post.content)}</p></figure>`:moment?"<small>原日常已不可用。</small>":"";
  const card=side=>{
    const post=state.dailies.find(p=>p.id===side.entry);
    return `<section><header>${avatar(state.profiles[side.author])}<b>${nameOf(side.author)}${moment?" 选的":""}</b></header>
      ${same?"":original(post)}
      ${side.note?`<blockquote>${esc(side.note)}</blockquote>`:""}</section>`;
  };
  const body=r.sealed?`<div class="pair-seal" data-waiting-page="${id}">${townPicture("printMail")}
    <h2>${waiting?"还差你这一页":s?"两页都封好了":"等对方留下另一页"}</h2>
    <p>${r.at?postTime(r.at)+"（北京）之后，双方写好即可揭晓。":"双方都提交后一起揭晓。"}</p>
    ${waiting?doBtn("writePair",r.format==="moment"?"挑一个瞬间":"写下我的话","pen-line","primary",id):
    doBtn("cancelPair","撤回","undo-2","link",id)}</div>`:
    `<div class="two-book" id="pairedPrint"><h2>${esc(r.label)}</h2>
      <small>${r.day}${same?"　你们选中了同一个瞬间":""}</small>
      ${same?original(state.dailies.find(p=>p.id===r.entry)):""}
      <div>${card(r)}${card(s)}</div></div>
    <div class="quick">${personalStar(r)}${doBtn("printPaired","保存纪念页","download","link")}
    ${doBtn("letter","写封回信","feather","link")}</div>`;
  openEditor(r.label,body);
  $("modal").dataset.kind="paired";
  if (!r.sealed&&motionEnabled()) enterPage([...document.querySelectorAll(".two-book section")],10);
}
function myKeepsakes() {
  const list=state.together.rows.filter(r=>r.kept||r.kind==="letter"&&r.starred);
  openEditor("我的珍藏",list.map(r=>doBtn("visitTreasure",r.title||r.label||"一封信",r.kind==="gift"?"gift":r.kind==="letter"?"mail":"book-open","link kept-row",r.id)).join("")||'<p>拆开礼物、信件或双人纪念页后点「珍藏」，只有你能看到这个标记。</p>');
  $("modal").dataset.kind="collection";
}
Object.assign(extraActions,{
  startSecret:format=>composePairPage(format),
  writePair:id=>{const r=pairedById(id);if(r) composePairPage(r.format,r);},
  pairBook:showPairPage,myKeepsakes,
  visitTreasure:id=>{
    if (pairedById(id)) return showPairPage(id);
    $("modal").close();
    if (giftById(id)) return openGift(id);
    navigate("letters");return openPost(id);
  },
  startMoment:(day,button)=>chooseMoment(day,button.dataset.label,button.dataset.event),
  cancelPair:async id=>{
    const root=pairedById(id);
    if (root&&confirm(isMe(root)?"撤回后，双方已封存的内容都会移除。确认撤回？":"撤回自己这一页，之后可以重写。")) {
      await saveTogether("unsealwithdraw",{id});$("modal").close();
    }
  },
  keepTogether:async id=>{
    const r=pairedById(id)||giftById(id);
    if (!r) return;
    await saveTogether("kept",{id,save:!r.kept});
    if (pairedById(id)&&$("modal").open) showPairPage(id);
    toast(r.kept?"已取消珍藏。":"已放进我的珍藏。");
  },
  printPaired:async()=>{
    const view=$("pairedPrint");
    if (!view) return;
    await Promise.all([...view.querySelectorAll("img")].map(img=>img.decode()));
    if (view.isConnected) window.print();
  }
});

function roomMementos() {
  return state.together.rows.filter(r=>r.kind==="gift"&&r.opened||r.kind==="meet"&&r.status==="done"||
    r.kind==="coupon"&&r.status==="used");
}
function houseWall() {
  const r=rowsOf("gallerywall")[0],list=(r?.photos||[]).map(id=>photos().find(p=>p.id===id)).filter(Boolean);
  const item=roomMementos().find(s=>s.id===r?.souvenir);
  return `<section class="home-wall" data-wall="${r?.style||"oak"}">
    <div class="wall-prints">${list.map(p=>imageButton(p,"wall-polaroid")).join("")||
      `<div class="wall-empty">${icon("images")}<p>选几张自己的照片，挂在这里。</p></div>`}</div>
    ${item?doBtn(item.kind==="gift"?"openGift":item.kind==="meet"?"openDate":"openPaid",item.title,
      item.kind==="gift"?"gift":"ticket","wall-token",item.id):""}</section>`;
}
function editHouseWall() {
  const row=rowsOf("gallerywall")[0];
  const images=photos(),chosen=[...(row?.photos||[])];
  openEditor("布置照片墙",selectBox("style","画框",[["oak","浅木"],["blue","海蓝"],["clay","陶土"]],row?.style)+
    selectBox("souvenir","留一件纪念品",[["","暂不摆放"],...roomMementos().map(r=>[r.id,r.title])],row?.souvenir)+
    (images.length?selectionGrid(images):goPage("album","去相册上传照片","link","images")),"挂到墙上",
    data=>saveTogether("gallerywall",{photos:chosen,style:data.style,souvenir:data.souvenir,rev:row?.rev||0}));
  $("modal").dataset.kind="collection";
  if (images.length) {
    const grid=$("fields").querySelector(".album-picker");
    const draw=()=>{
      for (const input of grid.querySelectorAll("input")) {
        const n=chosen.indexOf(input.value);
        input.checked=n>=0;
        input.disabled=n<0&&chosen.length>=6;
        input.closest("label").querySelector("span").textContent=n<0?"":n+1;
      }
      $("pickCount").textContent="按点击顺序挂起 · "+chosen.length+" / 6 张";
    };
    grid.onchange=e=>{
      const {value,checked}=e.target;
      if (checked) chosen.push(value);else chosen.splice(chosen.indexOf(value),1);
      draw();
    };
    draw();
  }
}
function gardenPlant(species,count) {
  const hue=species==="番茄"?"#dc623f":species==="柠檬"?"#efb434":"#6fb890";
  return `<svg class="garden-plant" aria-hidden="true" viewBox="0 0 300 158">
    <ellipse cx="151" cy="144" rx="83" ry="7" fill="#e5d2ba"/>
    <path d="M105 95h90l-13 48h-64z" fill="#cb7758"/><path d="M100 90h100v14H100z" fill="#e69874"/>
    <path fill="none" stroke="#49745a" stroke-width="4" d="M150 90v-${22+count*9}"/>
    ${Array.from({length:count+1},(_,i)=>`<g transform="translate(150 ${84-9*i}) scale(${i%2?-1:1} 1)">
      <path fill="${i%2?"#5c9776":"#39745b"}" d="M0 0Q10-30 49-23Q36 4 0 0"/>
      ${i>=4?`<circle fill="${hue}" cx="34" cy="-4" r="11"/>`:""}</g>`).join("")}
    <path fill="#294c47" d="M60 143q-17-18-7-43l-1-18 17 10 17-8 2 28q12 27-1 31z"/>
    <path d="M70 138q-41 15-47-15" stroke="#294c47" fill="none" stroke-width="8" stroke-linecap="round"/>
    <path d="M62 104l4 1m8 0 4-1" stroke="white" stroke-width="3" stroke-linecap="round"/></svg>`;
}
function catGarden() {
  const seeds=rowsOf("gardenseed"),current=seeds[0],visits=rowsOf("gardenwater").filter(r=>r.seed===current?.id);
  const watered=visits.some(r=>isMe(r)&&r.day===todayKey()),n=visits.length;
  return `<section class="cat-garden"><div class="paper-head"><h2>猫咪花园</h2><small>${seeds.length} 次播种</small></div>
    ${gardenPlant(current?.species,n)}
    <h3>${current?esc(current.name)+" · "+current.species:"第一盆，种点什么？"}</h3>
    ${current?`<p>${n===6?"已经成熟":n>=4?"快成熟了":n>1?"长出新叶":"刚刚发芽"}　${n} / 6 次照料</p>
       <p class="sub">${[state.user,partner()].map(p=>nameOf(p.id)+" "+visits.filter(r=>r.author===p.id).length+" 次").join("　")}</p>`:""}
    ${!current||n>=6?doBtn("plantGarden",current?"再种一盆":"选种子","sprout","primary"):
      watered?'<p>今天已照料，明天再来。</p>':doBtn("nurtureGarden","照料一次","droplets","primary",current.id)}
    <p class="sub">每人每天可照料当前植物一次，合计六次成熟。</p>
    ${seeds.slice(1).map(r=>`<p class="garden-season">${r.day}　${esc(r.name)} · ${r.species}</p>`).join("")}</section>`;
}
function sharedStars() {
  const count=rowsOf("kiss").filter(r=>r.effect==="star"&&stampDay(r.created)===todayKey()).length;
  const meeting=nextMeeting();
  return `<div class="sky-extra"><span data-shared-scene hidden>正在一起看星星</span>
    <span>今晚的星星　${count} 颗</span>
    ${meeting?doBtn("openDate",dateCountdown(meeting.slot),"ticket","link",meeting.id):""}
    <div>${doBtn("touchAcross","碰一碰","hand","link") +
      doBtn("morningNote","留给明早","sunrise","link")}</div></div>`;
}
function animateTouch() {
  const note=rowsOf("kiss").find(r=>r.effect==="touch");
  if (!note||note.id===companionView.touch) return;
  companionView.touch=note.id;
  if (companionTime()-note.created>15000) return;
  const el=document.querySelector("[data-do=touchAcross]");
  if (motionEnabled()&&el) el.animate([{outline:"2px solid #ffdd87",outlineOffset:"0px"},{outline:"2px solid transparent",outlineOffset:"26px"}],{duration:920,iterations:2});
  toast(isMe(note)?"轻轻碰了碰对方。":partner().name+" 轻轻碰了碰你。");
}
Object.assign(extraActions,{
  editHouseWall,
  openPaid:id=>{navigate("redemptions");document.querySelector('[data-coupon="'+CSS.escape(id)+'"]')?.scrollIntoView({block:"center"});},
  plantGarden:()=>{
    openEditor("种下一盆",selectBox("species","种子",["柠檬","番茄","薄荷"])+inputBox("name","给它起个名字","text","","required maxlength=16"),"种下",data=>saveTogether("gardenseed",data));
    $("modal").dataset.kind="collection";
  },
  nurtureGarden:id=>saveTogether("gardenwater",{id}),
  touchAcross:()=>saveTogether("kiss",{effect:"touch"}),
  morningNote:()=>{
    const day=addDays(todayKey(),1);
    pairEditor("留给明早",`<p>${day} 早上 8 点（北京）才会送到，之前可在首页的惊喜往来撤回。</p>
      <label>给明天醒来的你<textarea name="note" rows="3" maxlength="600" required></textarea></label>`,"预约送出",
      async data=>{await saveTogether("surprise",{note:data.note,format:"note",at:Date.parse(day+"T08:00:00+08:00")});toast("明早八点见。");});
  }
});
