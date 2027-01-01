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
function wishCover(future,steps=false) {
  const all=state.wishes,done=all.filter(w=>w.completed).length;
  const both=all.filter(w=>!w.completed&&wishPicks(w).length===2).length;
  const plans=all.filter(w=>!w.completed&&(wishYear(w)||wishSteps(w).length||w.plan.goal)).length;
  return `<header class="wish-cover">${townPicture(steps?"ridge":future?"future":"wishes")}<div><h1>${future?"人生计划":"我们的心愿单"}</h1>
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
  const savings=goals.get(w.plan.goal),last=w.plan.comments?.at(-1);
  return `<article class="wish-line" data-category="${w.category||"日常"}">
    <button data-do="viewWish" data-value="${w.id}" class="wish-open">
      <span class="wish-mark">${icon(wishKinds[w.category||"日常"])}</span><div><h3>${esc(w.content)}</h3>
      <p>${wishDate(w)}<span> · ${w.completed?nameOf(w.author)+" 许下":reason}</span></p>
      ${list.length||savings?`<div class="wish-meta">${list.length?`<span>${icon("list-checks")}步骤 ${wishProgress(w)} / ${list.length}</span>`:""}
        ${savings?`<span>${icon("piggy-bank")}${esc(savings.title)}</span>`:""}</div>`:""}</div></button>
    <div class="wish-ops">${w.completed?doBtn("viewWish","看回忆","book-heart","link",w.id):
      pickWishButton(w)+doBtn("wishDone","完成","circle","link",w.id)}
      ${doBtn("viewWish","查看详情","chevron-right","icon",w.id)}</div>
    ${last?`<button class="wish-last" data-do="openWishTalk" data-value="${w.id}">${icon("message-circle")}<span>${nameOf(last.author)} · ${esc(last.note)}</span><small>${w.plan.comments.length} 条</small></button>`:""}</article>`;
}
function wishMatches(w) {
  const {wishCategory:category,wishMode:mode,wishQuery:query}=journalUI;
  return (category==="全部"||(w.category||"日常")===category)&&
    (mode==="all"||mode==="both"&&!w.completed&&wishPicks(w).length===2||mode==="open"&&!w.completed||mode==="reply"&&w.plan.comments?.length&&!isMe(w.plan.comments.at(-1))||mode==="done"&&w.completed)&&
    (!query||[w.content,...wishSteps(w).map(s=>s.title),...(w.plan.comments||[]).map(c=>c.note)].some(s=>s.toLowerCase().includes(query.trim().toLowerCase())));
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
  const filters=[["all","全部"],["open","待完成"],["both","都想先做"],["reply","对方留言"],["done","已实现"]];
  return `<section class="dreams">${wishCover(false)}<div class="dream-layout">
    <div><div class="wish-menu">${segments("wishMode",filters,journalUI.wishMode,"心愿进度筛选")}
      <select id="wishCategory" aria-label="筛选心愿分类">${["全部",...Object.keys(wishKinds)].map(key=>
        `<option value="${key}" ${key===journalUI.wishCategory?"selected":""}>${key==="全部"?"全部分类":key}</option>`).join("")}</select></div>
      <div id="wishResults">${wishResults()}</div>
    </div><aside><div class="wish-search">${icon("search")}<input type="search" id="wishQuery" maxlength="100" value="${esc(journalUI.wishQuery||"")}" placeholder="搜心愿、步骤或留言" aria-label="搜索心愿、步骤或留言"></div>
    ${state.wishes.some(w=>!w.completed)?cmd("draw","随机抽一个心愿","dices","outline"):""}${wishIdeas()}</aside>
    </div></section>`;
}
function planQueue(filters,items) {
  const {who,when}=filters;
  return items.filter(({s})=>{
    if (who==="me"&&s.owner!==state.user.id||who==="partner"&&s.owner!==partner().id||who==="shared"&&s.owner) return false;
    if (when==="done") return !!s.checkedBy;
    if (s.checkedBy) return false;
    if (when==="any") return true;
    if (when==="undated") return !s.due;
    if (!s.due) return false;
    const days=daysFrom(s.due);
    if (when==="late") return days<0;
    if (when==="week") return days>=0&&days<7;
    return when==="later"&&days>=7;
  }).sort((a,b)=>(a.s.due||"9999-12-32").localeCompare(b.s.due||"9999-12-32"));
}
function taskRoute() {
  const params=new URLSearchParams(location.search);
  const filter=(name,options)=>options.includes(params.get(name))?params.get(name):options[0];
  return {who:filter("who",["all","me","partner","shared"]),when:filter("when",["any","late","week","later","undated","done"])};
}
function taskPath({who,when}) {
  return pagePath("future")+"?view=steps&who="+who+"&when="+when;
}
function planDesk(all) {
  const filters=taskRoute();
  const items=all.flatMap(w=>wishSteps(w).map(s=>({s,w})));
  const visible=planQueue(filters,items);
  const periods=[["any","待办"],["late","已过期"],["week","七天内"],["later","以后"],["undated","未定"],["done","已完成"]];
  return `<section class="task-desk"><div class="task-head"><h2>准备清单</h2>
    <select id="taskWho" aria-label="按负责人筛选">${[["all","所有人"],["me","我负责"],["partner","对方负责"],["shared","一起做"]].map(([k,label])=>
      `<option value="${k}" ${k===filters.who?"selected":""}>${label}</option>`).join("")}</select></div>
    <div class="task-periods">${periods.map(([when,label])=>`<button data-do="taskPeriod" data-value="${when}" aria-pressed="${when===filters.when}">${label} <b>${planQueue({...filters,when},items).length}</b></button>`).join("")}</div>
    <div class="task-lines">${visible.map(({s,w})=>{
      const can=!s.owner||s.owner===state.user.id;
      const date=s.due?daysFrom(s.due):null;
      const label=s.checkedBy?nameOf(s.checkedBy)+" 已完成":s.owner?nameOf(s.owner)+" 负责":"一起做";
      return `<article>
        <button type="button" class="step-check" data-do="queueCheck" data-value="${w.id}/${s.id}" ${can?"":"disabled"}
          aria-label="${s.checkedBy?"撤销完成":"完成步骤"} ${esc(s.title)}" aria-pressed="${!!s.checkedBy}">${icon(s.checkedBy?"circle-check":"circle")}</button>
        <button data-do="viewWish" data-value="${w.id}"><b>${esc(s.title)}</b><small>${label} · ${esc(w.content)}</small></button>
        <span class="${date!==null&&date<0&&!s.checkedBy?"late":""}">${s.due?scheduleLink(s.due,date===0?"今天":date===1?"明天":s.due,"calendar-days"):"未定日期"}</span>
      </article>`;
    }).join("")||blank(items.length?"这个范围里没有步骤，试试其他筛选。":"先打开一项心愿，为它添加准备步骤。","list-checks")}</div>
    <p class="sub">这里汇总尚未实现的心愿。点击步骤文字查看计划，日期可以打开共同日历。</p></section>`;
}
function planTimeline() {
  const all=state.wishes.filter(w=>!w.completed);
  const steps=new URLSearchParams(location.search).get("view")==="steps";
  const heading=`${wishCover(true,steps)}<div role="group" class="plan-nav" aria-label="计划视图">
    <button data-do="planView" data-value="timeline" aria-pressed="${!steps}">按年份</button>
    <button data-do="planView" data-value="steps" aria-pressed="${steps}">准备清单</button></div>`;
  if (steps) return heading+planDesk(all);
  if (!all.length) return heading+wishIdeas();
  const goals=new Map(rowsOf("goal").map(g=>[g.id,g]));
  const sortKey=w=>w.due||(wishYear(w)||"9999")+"-12-31";
  const groups=Object.groupBy(all.sort((a,b)=>sortKey(a).localeCompare(sortKey(b))),w=>wishYear(w)||"未定");
  const next=all.flatMap(w=>wishSteps(w).filter(s=>!s.checkedBy&&(!s.owner||s.owner===state.user.id))
    .map(s=>({s,w}))).sort((a,b)=>(a.s.due||"9999").localeCompare(b.s.due||"9999"));
  return `${heading}<div class="dream-layout"><div class="wish-years">
    ${Object.entries(groups).map(([year,items])=>`<section><h2>${year==="未定"?"还没定时间":year+" 年"}<small>${items.length} 项</small></h2>
      ${items.map(w=>wishSummary(w,goals)).join("")}</section>`).join("")}
    </div><aside><section class="wish-mine"><h2>我接下来要做的</h2>${next.map(({w,s})=>
      `<button data-do="viewWish" data-value="${w.id}"><span>${esc(s.title)}</span><small>${s.due||"日期待定"} · ${s.owner?"我负责":"一起做"}</small></button>`).join("")||
      "<p>打开一项计划，给自己或两个人安排第一步。</p>"}</section>${wishIdeas()}</aside></div>`;
}
function wishStepLine(w,s) {
  const checked=!!s.checkedBy,allowed=!w.completed&&(!s.owner||s.owner===state.user.id);
  const who=s.owner?nameOf(s.owner)+" 负责":"一起做";
  return `<li data-step="${s.id}" class="wish-step ${checked?"checked":""}">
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
function wishTalk(w) {
  const notes=w.plan.comments||[];
  return `<section class="wish-talk" id="wishTalk" tabindex="-1"><div class="paper-head"><h2>一起商量 <small>${notes.length}</small></h2>
    ${doBtn("commentWish","留一句","message-circle","outline",w.id)}</div>
    ${notes.length?`<div class="wish-thread">${notes.map(n=>`<article data-comment="${n.id}">${avatar(state.profiles[n.author])}
      <div><small>${nameOf(n.author)} · ${time(n.at)}</small><p>${esc(n.note)}</p></div>
      ${isMe(n)?doBtn("dropWishComment","删除我的留言","trash-2","icon",n.id):""}</article>`).join("")}</div>`:
      "<p>开始前，有什么想先和对方聊聊？</p>"}</section>`;
}
function revealWishTalk(id,comment) {
  if (tab!=="future"||selectedWish()?.id!==id) viewWish(id);
  const talk=$("wishTalk");
  if (!talk) return;
  const row=comment?talk.querySelector('[data-comment="'+CSS.escape(comment)+'"]'):talk.querySelector("article:last-child");
  talk.focus({preventScroll:true});
  (row||talk).scrollIntoView({block:"center",behavior:motionEnabled()?"smooth":"instant"});
  if (row) enterPage([row],7);
}
function wishDetail(w) {
  const steps=wishSteps(w),memories=w.plan.memories||[];
  const left=steps.length-wishProgress(w);
  return `<div class="wish-crumb">${planBack()}${goPage("future","全部计划","link","signpost")}${goPage("wishes","心愿单","link","sparkles")}</div>
    <section class="wish-detail ${w.completed?"fulfilled":""}">
      ${townPicture("bottle")}<div><div class="wish-stamp">${wishTag(w)}<span>${nameOf(w.author)} 许下</span></div>
      <h1>${esc(w.content)}</h1><p>${w.completed?wishDate(w)+(w.due?" · "+scheduleLink(w.due,"原计划 "+w.due):""):
        w.due?scheduleLink(w.due,wishDate(w),"calendar-days"):wishDate(w)}</p>
      <div class="wish-links">${doBtn("wishDone",w.completed?"撤销完成":"标为已实现",w.completed?"undo-2":"check",w.completed?"outline":"primary",w.id)}
        ${!w.completed?pickWishButton(w):""}${cmd("editWish","编辑","pencil","link",w.id)}
        ${doBtn("trashWish","移到回收站","trash-2","icon",w.id)}</div></div>
    </section>
    <div class="dream-layout"><div>
    ${wishTalk(w)}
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
  if ($("taskWho")) $("taskWho").onchange=e=>changePlanQueue({who:e.target.value});
  const thread=document.querySelector(".wish-thread");
  if (thread) thread.scrollTop=thread.scrollHeight;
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
function changePlanQueue(fields,timeline=false) {
  const url=timeline?pagePath("future"):taskPath({...taskRoute(),...fields});
  if (url===location.pathname+location.search) return;
  pushPlanRoute(url);
  renderBook();
  enterPage([document.querySelector(".task-desk,.wish-years")],5);
  if (fields.who) $("taskWho").focus({preventScroll:true});
}
function showWishChange(selector) {
  if (!motionEnabled()) return;
  const el=document.querySelector(selector);
  if (el) el.animate([{backgroundColor:"var(--tint)"},{backgroundColor:"transparent"}],{duration:680});
}
Object.assign(extraActions,{
  viewWish,editWishStep,
  openWishTalk:id=>revealWishTalk(id),
  commentWish:id=>{
    const w=wishById(id);
    if (!w) return;
    wishEditor("一起商量",`<p class="sub">${esc(w.content)}</p><label>写给${nameOf(partner().id)}
      <textarea maxlength="240" name="note" required rows="4" placeholder="想从哪里开始？"></textarea></label>`,
      "发送留言",async data=>{
        await wishUpdate(w,{action:"comment",note:data.note});
        if (tab==="future"&&selectedWish()?.id===w.id) revealWishTalk(id);
      });
  },
  dropWishComment:comment=>{
    const w=selectedWish();
    if (w&&confirm("删除自己的这条留言？")) return wishUpdate(w,{action:"removeComment",comment});
  },
  planView:view=>changePlanQueue({},view==="timeline"),
  taskPeriod:when=>changePlanQueue({when}),
  queueCheck:async value=>{
    const [id,step]=value.split("/"),w=wishById(id);
    const s=w&&wishSteps(w).find(s=>s.id===step);
    if (!s||w.completed) return toast("计划已更新，请重新查看。");
    await wishUpdate(w,{action:"checkStep",step,checked:!s.checkedBy});
    toast(s.checkedBy?"已放回待办":"这一步完成了。");
  },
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
