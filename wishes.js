"use strict";
const wishById=id=>state.wishes.find(w=>w.id===id);
const wishSteps=w=>w.plan.steps||[];
const wishPicks=w=>w.plan.picks||[];
const wishYear=w=>w.due?.slice(0,4)||w.plan.year||"";
const wishProgress=w=>wishSteps(w).filter(s=>s.checkedBy).length;
const wishTemplates=[
  ["旅行","坐一次夜车，醒来就能看海",["一起选一座海边城市","查好往返车次","找间能看日出的民宿"]],
  ["日常","一起布置我们的第一个家",["量好房间尺寸","各挑一件喜欢的家具","在新家做第一顿晚饭"]],
  ["成长","学会给彼此拍一卷胶片",["选好相机和胶卷","挑个下午去散步拍照","一起冲洗，选出最喜欢的一张"]],
  ["纪念","每年在同一个地方合影",["选一个对我们有意义的地方","约好今年的拍摄日期","把照片放进双人相册"]]
];
function resetWishFilters() {
  Object.assign(journalUI,{wishCategory:"全部",wishMode:"all",wishQuery:""});
}
const planSections=["wishes","future","goals","ledger"];
function planPosition() {
  if (!planSections.includes(tab)) return null;
  return {user:state.user.id,space:state.space.id,y:window.scrollY,
    open:Array.from(document.querySelectorAll("#page details[data-record][open]"),el=>el.dataset.record)};
}
function samePlanSpace(mark) {
  return mark?.user===state.user.id&&mark.space===state.space.id;
}
function pushPlanRoute(path,detail=false) {
  const mark=planPosition();
  // Keep search terms, names, notes and amounts out of history.
  if (mark) {
    history.replaceState({...history.state,position:mark},"");
    // Only entries with a saved position need manual restoration on Back/Forward.
    history.scrollRestoration="manual";
  }
  const back=detail&&mark?{user:mark.user,space:mark.space,page:tab}:null;
  history.pushState(back?{back}:null,"",path);
  if (mark) history.scrollRestoration="auto";
}
function planBack() {
  const back=history.state?.back;
  if (!samePlanSpace(back)||!planSections.includes(back.page)) return "";
  return doBtn("planBack","返回"+({goals:"存钱罐",future:"计划",wishes:"心愿单",ledger:"账本"})[back.page],"arrow-left","link");
}
function restorePlanView(mark) {
  if (!planSections.includes(tab)) return;
  if (samePlanSpace(mark)) {
    const open=new Set(mark.open);
    for (const el of document.querySelectorAll("#page details[data-record]")) el.open=open.has(el.dataset.record);
    window.scrollTo({top:mark.y,behavior:"instant"});
  } else if (tab==="goals") {
    const id=new URLSearchParams(location.search).get("goal");
    const el=Array.from(document.querySelectorAll(".saving-sheet details")).find(el=>el.dataset.record===id);
    if (!el) return;
    el.open=true;
    el.closest(".saving-sheet").scrollIntoView({block:"start",behavior:"instant"});
  }
}
function viewWish(id) {
  pushPlanRoute(pagePath("future")+"?wish="+encodeURIComponent(id),true);
  navigate("future",true);
}
extraActions.planBack=()=>history.back();
extraActions.viewGoal=id=>{
  pushPlanRoute(pagePath("goals")+"?goal="+encodeURIComponent(id),true);
  navigate("goals",true);
};
function wishUpdate(w,fields) {
  return change("wishes/"+w.id,"PATCH",{...fields,rev:w.rev});
}
function wishDate(w) {
  if (w.completed) return w.finished?stampDay(w.finished)+" 实现":"已实现";
  if (!w.due) return w.plan.year?w.plan.year+" 年":"日期待定";
  const days=daysFrom(w.due);
  return w.due+(days===0?" · 今天":days<0?" · 已过期":days<=30?` · 还有 ${days} 天`:"");
}
function wishArt() {
  const fir=(x,y,size)=>`<path transform="translate(${x} ${y}) scale(${size})" d="M0 0l-8 20h4l-9 17h6l-10 17h15v8h4v-8h15L7 37h6L4 20h4Z"/>`;
  return `<svg aria-hidden="true" class="wish-art" viewBox="0 0 680 230" fill="none">
    <defs><linearGradient id="wishSun" x1="0" x2="0" y1="0" y2="1">
      <stop stop-color="#e7a16b"/><stop offset="1" stop-color="#ffe4a1"/></linearGradient></defs>
    <circle cx="420" cy="121" r="79" fill="url(#wishSun)" opacity=".82"/>
    <path d="M164 66h60q2-17 21-14q15-26 38-2q23-2 25 10h50M514 106h23q6-15 24-10q24-26 43 2h55" fill="#fffaf1" opacity=".94"/>
    <g fill="currentColor">
      <path d="M0 181L83 132 151 146 224 122 282 137 351 104 380 116 406 109 493 152 595 108 680 115V230H0Z" opacity=".12"/>
      <path d="M0 208Q115 129 201 164T373 155T535 137T680 124V230H0Z" opacity=".22"/>
      <path d="M0 230L0 196Q61 162 158 180Q250 200 385 174Q445 162 514 171Q614 181 680 150V230Z" opacity=".35"/>
      <path d="M299 230Q350 206 405 205T534 182Q611 134 680 149V230Z" opacity=".55"/>
      <g opacity=".68">${fir(600,126,1)}${fir(632,105,1.34)}${fir(660,130,1)}${fir(565,153,.68)}${fir(235,162,.6)}${fir(220,171,.42)}</g>
      <path d="M397 230Q455 197 563 195T680 175V230Z" opacity=".72"/>
    </g>
    <path d="M368 176q-67 5-44 12q13 5-28 9q-103 10-153 33h78q17-13 92-30q42-6 20-12q-22-5 35-12" fill="#fff4da" opacity=".88"/>
    <g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M350 46q7 0 12 7q3-8 12-10m-48 24q6-2 10 4q3-6 8-7m47 14q6-1 10 5q4-8 10-8"/></g>
    <g class="wish-flight"><path d="M266 109l3 12m11-12-3 12" stroke="currentColor"/>
      <path d="M266 109C215 49 310 39 287 92L280 109Z" fill="currentColor"/>
      <path d="M269 109Q250 63 272 61Q294 64 277 109Z" fill="#fff5de"/>
      <path d="M267 119h12l-2 9h-8z" fill="currentColor"/></g>
    <g class="wish-flight far"><path d="M513 68C464 14 560 11 525 68Z" fill="#597b80"/>
      <path d="M516 68Q499 28 518 28Q538 29 522 68Z" fill="#fff5de"/>
      <path d="M514 72h10l-2 7h-6z" fill="#805442"/></g>
    </svg>`;
}
function wishCover(future) {
  const all=state.wishes,done=all.filter(w=>w.completed).length;
  const both=all.filter(w=>!w.completed&&wishPicks(w).length===2).length;
  const plans=all.filter(w=>!w.completed&&(wishYear(w)||wishSteps(w).length||w.plan.goal)).length;
  return `<header class="wish-cover">${townPicture(future?"future":"wishes")}<div><h1>${future?"人生计划":"我们的心愿单"}</h1>
    <p>${all.length?future?`${plans} 项已安排，${all.length-done-plans} 项还在构想`:
      `已实现 ${done} / ${all.length} 个心愿 · ${both} 个两人都想先做`:future?"先约定一个年份，再写下第一步。":"第一件想一起做的事是什么？"}</p>
    <div class="wish-links">${cmd("addWish",future?"新计划":"许个心愿","plus","primary")}
      ${future?goPage("wishes","心愿单","link","sparkles"):goPage("future","人生计划","link","signpost")}</div>
  </div></header>`;
}
function pickWishButton(w) {
  const picks=wishPicks(w),mine=picks.includes(state.user.id);
  const title=mine?"取消我的优先选择":"标为我想先做";
  return `<button class="wish-pick" data-do="pickWish" data-value="${w.id}" aria-label="${title}" title="${title}" aria-pressed="${mine}">
    ${icon("heart")}${picks.length===2?"都想先做":mine?"我想先做":picks.length?"我也想做":"想先做"}</button>`;
}
function wishSummary(w,goals) {
  const list=wishSteps(w),picks=wishPicks(w);
  const reason=picks.length===1&&picks[0]!==state.user.id?nameOf(picks[0])+" 想先做":nameOf(w.author)+" 许下";
  const savings=goals.get(w.plan.goal);
  return `<article class="wish-line" data-category="${w.category||"日常"}">
    <button data-do="viewWish" data-value="${w.id}" class="wish-open">
      <span class="wish-mark">${icon(wishKinds[w.category||"日常"])}</span><div><h3>${esc(w.content)}</h3>
      <p>${wishDate(w)}<span> · ${w.completed?nameOf(w.author)+" 许下":reason}</span></p>
      ${list.length||savings?`<div class="wish-meta">${list.length?`<span>${icon("list-checks")}步骤 ${wishProgress(w)} / ${list.length}</span>`:""}
        ${savings?`<span>${icon("piggy-bank")}${esc(savings.title)}</span>`:""}</div>`:""}</div></button>
    <div class="wish-ops">${w.completed?doBtn("viewWish","看回忆","book-heart","link",w.id):
      pickWishButton(w)+doBtn("wishDone","完成","circle","link",w.id)}
      ${doBtn("viewWish","查看详情","chevron-right","icon",w.id)}</div></article>`;
}
function wishMatches(w) {
  const {wishCategory:category,wishMode:mode,wishQuery:query}=journalUI;
  return (category==="全部"||(w.category||"日常")===category)&&
    (mode==="all"||mode==="both"&&!w.completed&&wishPicks(w).length===2||mode==="open"&&!w.completed||mode==="done"&&w.completed)&&
    (!query||[w.content,...wishSteps(w).map(s=>s.title)].some(s=>s.toLowerCase().includes(query.trim().toLowerCase())));
}
function wishResults() {
  const goals=new Map(rowsOf("goal").map(g=>[g.id,g]));
  const list=state.wishes.filter(wishMatches).sort((a,b)=>a.completed-b.completed||
    (a.completed?b.finished-a.finished:wishPicks(b).length-wishPicks(a).length));
  return list.map(w=>wishSummary(w,goals)).join("")||`<div class="wish-empty">${blank(state.wishes.length?"没有符合条件的心愿。":"写下第一件想和对方做的事，或从灵感里挑一个。","feather")}
    ${state.wishes.length?cmd("resetWishes","显示全部","rotate-ccw","link"):cmd("addWish","许下第一个心愿","plus","outline")}</div>`;
}
function wishIdeas() {
  return `<section class="wish-ideas"><h2>从一件事开始</h2><p>点开看看准备步骤，再改成你们的计划。</p>
    ${wishTemplates.map(([kind,title],index)=>`<button data-do="wishIdea" data-value="${index}">${icon(wishKinds[kind])}
    <span>${title}</span>${icon("plus")}</button>`).join("")}</section>`;
}
function wishPage() {
  if (!state.wishes.length) return `<section class="dreams">${wishCover(false)}${wishIdeas()}</section>`;
  const filters=[["all","全部"],["open","待完成"],["both","都想先做"],["done","已实现"]];
  return `<section class="dreams">${wishCover(false)}<div class="dream-layout">
    <div><div class="wish-menu">${segments("wishMode",filters,journalUI.wishMode,"心愿进度筛选")}
      <select id="wishCategory" aria-label="筛选心愿分类">${["全部",...Object.keys(wishKinds)].map(key=>
        `<option value="${key}" ${key===journalUI.wishCategory?"selected":""}>${key==="全部"?"全部分类":key}</option>`).join("")}</select></div>
      <div id="wishResults">${wishResults()}</div>
    </div><aside><div class="wish-search">${icon("search")}<input type="search" id="wishQuery" maxlength="100" value="${esc(journalUI.wishQuery||"")}" placeholder="搜心愿或步骤" aria-label="搜索心愿或步骤"></div>
    ${state.wishes.some(w=>!w.completed)?cmd("draw","随机抽一个心愿","dices","outline"):""}${wishIdeas()}</aside>
    </div></section>`;
}
function planTimeline() {
  const all=state.wishes.filter(w=>!w.completed);
  if (!all.length) return `${wishCover(true)}${wishIdeas()}`;
  const goals=new Map(rowsOf("goal").map(g=>[g.id,g]));
  const sortKey=w=>w.due||(wishYear(w)||"9999")+"-12-31";
  const groups=Object.groupBy(all.sort((a,b)=>sortKey(a).localeCompare(sortKey(b))),w=>wishYear(w)||"未定");
  const next=all.flatMap(w=>wishSteps(w).filter(s=>!s.checkedBy&&(!s.owner||s.owner===state.user.id))
    .map(s=>({s,w}))).sort((a,b)=>(a.s.due||"9999").localeCompare(b.s.due||"9999"));
  return `${wishCover(true)}<div class="dream-layout"><div class="wish-years">
    ${Object.entries(groups).map(([year,items])=>`<section><h2>${year==="未定"?"还没定时间":year+" 年"}<small>${items.length} 项</small></h2>
      ${items.map(w=>wishSummary(w,goals)).join("")}</section>`).join("")}
    </div><aside><section class="wish-mine"><h2>我接下来要做的</h2>${next.map(({w,s})=>
      `<button data-do="viewWish" data-value="${w.id}"><span>${esc(s.title)}</span><small>${s.due||"日期待定"} · ${s.owner?"我负责":"一起做"}</small></button>`).join("")||
      "<p>打开一项计划，给自己或两个人安排第一步。</p>"}</section>${wishIdeas()}</aside></div>`;
}
function wishStepLine(w,s) {
  const checked=!!s.checkedBy,allowed=!w.completed&&(!s.owner||s.owner===state.user.id);
  const who=s.owner?nameOf(s.owner)+" 负责":"一起做";
  return `<li class="wish-step ${checked?"checked":""}">
    <button class="step-check" data-do="checkWishStep" data-value="${s.id}" ${allowed?"":"disabled"} aria-pressed="${checked}"
      aria-label="${checked?"撤销完成":"完成步骤"} ${esc(s.title)}">${icon(checked?"circle-check":"circle")}</button>
    <div><b>${esc(s.title)}</b><p>${checked?nameOf(s.checkedBy)+" 已完成":who}
    ${s.due?" · "+scheduleLink(s.due,s.due):""}</p></div>
    ${!w.completed&&isMe(s)?doBtn("editWishStep","编辑步骤","pencil","icon",s.id)+doBtn("removeWishStep","移除步骤","x","icon",s.id):""}</li>`;
}
function wishSavings(w) {
  const g=rowsOf("goal").find(r=>r.id===w.plan.goal);
  if (!g) return `<section class="wish-fund"><h2>共同存钱罐</h2>
    <p>${w.plan.goal?"原目标已移除，可在回收站恢复或重新关联。":"为这件事准备一笔钱，进度会在这里同步。"}</p>
    ${rowsOf("goal").length?cmd("editWish","关联目标","link","link",w.id):goPage("goals","建立存钱目标","link","piggy-bank")}</section>`;
  const amount=totalAmount(rowsOf("deposit").filter(r=>r.goal===g.id));
  return `<section class="wish-fund"><h2>${esc(g.title)}</h2><p>已存 ${yuan(amount)} / ${yuan(g.amount)}</p>
    ${progress(amount,g.amount)}<div class="wish-links">${doBtn("deposit","记录存入","plus","link",g.id)}
      ${doBtn("viewGoal","看存入明细","piggy-bank","link",g.id)}</div></section>`;
}
function wishDetail(w) {
  const steps=wishSteps(w),memories=w.plan.memories||[];
  const left=steps.length-wishProgress(w);
  return `<div class="wish-crumb">${planBack()}${goPage("future","全部计划","link","signpost")}${goPage("wishes","心愿单","link","sparkles")}</div>
    <section class="wish-detail ${w.completed?"fulfilled":""}">
      ${wishArt()}<div><div class="wish-stamp">${wishTag(w)}<span>${nameOf(w.author)} 许下</span></div>
      <h1>${esc(w.content)}</h1><p>${w.completed?wishDate(w)+(w.due?" · "+scheduleLink(w.due,"原计划 "+w.due):""):
        w.due?scheduleLink(w.due,wishDate(w),"calendar-days"):wishDate(w)}</p>
      <div class="wish-links">${doBtn("wishDone",w.completed?"撤销完成":"标为已实现",w.completed?"undo-2":"check",w.completed?"outline":"primary",w.id)}
        ${!w.completed?pickWishButton(w):""}${cmd("editWish","编辑","pencil","link",w.id)}
        ${doBtn("trashWish","移到回收站","trash-2","icon",w.id)}</div></div>
    </section>
    <div class="dream-layout"><div>
    ${w.completed?`<section class="wish-memories"><div class="paper-head"><h2>实现那天</h2>
      ${doBtn("wishMemory",memories.some(isMe)?"编辑我的回忆":"写下我的回忆","pen-line","link",w.id)}</div>
      ${memories.map(m=>`<article>${avatar(state.profiles[m.author])}<div><b>${nameOf(m.author)}</b><small>${time(m.at)}</small>
        <p>${esc(m.note)}</p></div></article>`).join("")||"<p>那天最想记住的一个瞬间是什么？</p>"}</section>`:""}
    <section class="wish-steps"><div class="paper-head"><h2>准备步骤<small>${steps.length-left} / ${steps.length}</small></h2>
      ${w.completed?"":doBtn("editWishStep","添加步骤","plus","link")}</div>
      ${steps.length?`${progress(steps.length-left,steps.length)}<ol>${steps.map(s=>wishStepLine(w,s)).join("")}</ol>
        ${!left&&!w.completed?'<p>准备就绪。等真正实现那天，再把这件事标为已实现。</p>':""}`:
        w.completed?"<p>没有记录准备步骤。</p>":blank("先写一件现在能做的小事，再决定由谁负责。","list-checks")}</section></div>
      <aside>${!w.completed?`<section class="wish-outing"><h2>约好时间</h2>
        <p>${w.due?"已记在共同日历，可以发张约会票确认时间。":"定好具体日期后，这个心愿会出现在共同日历里。"}</p>
        <div class="wish-links">${wishInviteButton(w)}${w.category==="旅行"?doBtn("tripWish","去过了，记一站","map-pin-plus","link",w.id):""}</div></section>`:""}
        ${wishSavings(w)}</aside></div>`;
}
const selectedWish=()=>wishById(new URLSearchParams(location.search).get("wish"));
function futurePage() {
  const detail=new URLSearchParams(location.search).has("wish"),w=selectedWish();
  const removed=`<div class="wish-empty">${blank("这项计划暂时找不到了，可能已被移入回收站。","archive")}
    ${goPage("future","返回全部计划","outline","arrow-left")}</div>`;
  return `<section class="dreams">${detail?(w?wishDetail(w):removed):planTimeline()}</section>`;
}
function mountWishes() {
  const input=$("wishQuery");
  if (input) input.oninput=()=>{
    journalUI.wishQuery=input.value;
    $("wishResults").innerHTML=wishResults();
    icons();
  };
}
function wishEditor(title,fields,label,action) {
  openEditor(title,fields,label,action);
  $("modal").dataset.kind="wish";
}
function editWish(id,seed="",template=null) {
  const w=wishById(id),goals=rowsOf("goal"),year=w?.plan.year||(!w&&tab==="future"?todayKey().slice(0,4):"");
  const options=[["","暂不关联"],...goals.map(g=>[g.id,g.title+" · "+yuan(g.amount)])];
  if (w?.plan.goal&&!goals.some(g=>g.id===w.plan.goal)) options.push([w.plan.goal,"原目标已移除"]);
  const mode=w?.due?"day":year?"year":"later";
  const content=w?.content??template?.[1]??seed;
  const creatingPlan=!w&&(tab==="future"||template);
  wishEditor(w?"编辑心愿":creatingPlan?"新计划":"许个心愿",`<div class="wish-form">
    ${inputBox("content","想和你一起","text",content,'id="wishInput" required maxlength="100" placeholder="比如，去海边看第一场日出"')}
    <div>${selectBox("category","分类",Object.keys(wishKinds),w?.category||template?.[0])}
      ${selectBox("when","想什么时候实现",[["later","还没想好"],["year","先定年份"],["day","具体日期"]],mode)}</div>
    ${inputBox("year","目标年份","number",year,'min="1900" max="9999" step="1" inputmode="numeric" required')}
    ${inputBox("due","计划日期 · 同步共同日历","date",w?.due||"",'min="1900-01-01" max="9999-12-31" required')}
    ${options.length>1?selectBox("goal","关联存钱目标",options,w?.plan.goal):""}
    ${!w?`<label>准备步骤 <small>选填，每行一步，最多 8 步</small>
      <textarea name="steps" maxlength="648" rows="3" placeholder="先做什么？之后可以分配给彼此。">${esc(template?.[2].join("\n")||"")}</textarea></label>`:""}
    </div>`,w?"保存修改":creatingPlan?"建立计划":"加入心愿单",async data=>{
    const payload={content:data.content,category:data.category,due:data.due||"",year:data.year||"",goal:data.goal||""};
    if (w) payload.rev=w.rev;
    else payload.steps=data.steps.split("\n").map(s=>s.trim()).filter(Boolean);
    const result=await api(w?"wishes/"+w.id:"wishes",w?"PATCH":"POST",payload);
    resetWishFilters();
    render(result);
    if (creatingPlan) viewWish(result.wishes.find(r=>isMe(r)).id);
    toast(w?"已更新心愿。":"已加入心愿单。");
  });
  const f=$("editor").elements;
  function chooseDate() {
    for (const field of [f.due,f.year]) field.disabled=field.parentElement.hidden=f.when.value!==(field===f.due?"day":"year");
    if (!f.year.disabled&&!f.year.value) f.year.value=(f.due.value||todayKey()).slice(0,4);
  }
  f.when.onchange=chooseDate;
  chooseDate();
}
function editWishStep(id) {
  const w=selectedWish(),s=wishSteps(w).find(s=>s.id===id);
  const people=[["","一起做"],[state.user.id,state.user.name+"（我）"],[partner().id,partner().name]];
  wishEditor(s?"编辑步骤":"添加步骤",inputBox("title","要做什么","text",s?.title||"","required maxlength=80")+
    selectBox("owner","由谁负责",people,s?.owner)+
    inputBox("due","计划日期（可选）","date",s?.due||"",'min="1900-01-01" max="9999-12-31"')+
    `<p class="sub">有日期的步骤会显示在共同日历中。指定负责人后由本人勾选，一起做的步骤两个人都能勾选。</p>`,
    "保存",data=>wishUpdate(w,{...data,action:s?"editStep":"addStep",step:id}));
}
function showWishChange(selector) {
  if (!motionEnabled()) return;
  const el=document.querySelector(selector);
  if (el) el.animate([{backgroundColor:"var(--tint)"},{backgroundColor:"transparent"}],{duration:680});
}
Object.assign(extraActions,{
  viewWish,editWishStep,
  wishIdea:index=>editWish(null,"",wishTemplates[index]),
  pickWish:async id=>{
    const w=wishById(id);
    await wishUpdate(w,{action:"pick",picked:!wishPicks(w).includes(state.user.id)});
    showWishChange('.wish-pick[data-value="'+id+'"]');
  },
  wishDone:async id=>{
    const w=wishById(id),left=wishSteps(w).length-wishProgress(w);
    if (w.completed&&!confirm("把这件事放回待完成？写下的回忆会保留到再次实现时。")) return;
    if (!w.completed&&left&&!confirm(`还有 ${left} 个步骤未勾选。确认心愿已经实现？未完成的步骤会暂停提醒。`)) return;
    await wishUpdate(w,{completed:!w.completed});
    if (!w.completed) {
      if (tab!=="future"||selectedWish()?.id!==id) viewWish(id);
      enterPage([document.querySelector(".wish-memories")],12);
    }
    toast(w.completed?"已放回待完成。":"心愿已实现，写下今天的回忆吧。");
  },
  trashWish:async id=>{
    if (!confirm("将心愿、步骤和回忆移到回收站？创建人可在 7 天内恢复，存钱记录会保留。")) return;
    await wishUpdate(wishById(id),{action:"trash"});
    history.replaceState(null,"",pagePath("future"));
    renderBook();
  },
  checkWishStep:async id=>{
    const w=selectedWish(),s=wishSteps(w).find(r=>r.id===id);
    await wishUpdate(w,{action:"checkStep",step:id,checked:!s.checkedBy});
    showWishChange('.step-check[data-value="'+id+'"]');
  },
  removeWishStep:id=>{
    if (confirm("移除这个准备步骤？移除后无法恢复。")) return wishUpdate(selectedWish(),{action:"removeStep",step:id});
  },
  wishMemory:id=>{
    const w=wishById(id),mine=w.plan.memories?.find(isMe);
    wishEditor("实现那天",`<label>想记住的一个瞬间<textarea name="note" rows="5" maxlength="300" ${mine?"":"required"}>${esc(mine?.note||"")}</textarea></label>
      <p class="sub">你们都可以阅读，只能修改自己的回忆。${mine?"清空后保存可删除这段回忆。":""}</p>`,
      "保存回忆",data=>wishUpdate(w,{action:"reflection",note:data.note}));
  }
});
