"use strict";

const boxState={};
function resetDateBox() {
  Object.assign(boxState,{place:"不限",budget:"100",minutes:"120",weather:"晴朗",pool:"全部",seen:[],pick:"",shelf:"全部",limit:6,editing:false});
}
resetDateBox();

function dateIdeas() {
  const ideas=[...rowsOf("dateidea"),...togetherCatalog.ideas].map(r=>({...r,mine:false,other:false}));
  const byId=new Map(ideas.map(r=>[r.id,r]));
  for (const mark of rowsOf("ideavote")) {
    const idea=byId.get(mark.idea);
    if (idea) idea[isMe(mark)?"mine":"other"]=true;
  }
  return ideas;
}
const ideaById=id=>dateIdeas().find(q=>q.id===id);
const ideaCount=q=>Number(q.mine)+Number(q.other);
const ideaIcon=place=>({"家里":"house","室内":"coffee","户外":"trees","线上":"video"})[place];
const ideaGroup=(q,scope)=>scope==="全部"||(scope==="都想去"?q.mine&&q.other:scope==="想去"?q.mine||q.other:!!q.author);
function eligibleIdea(q) {
  const {budget,minutes,place,weather,pool}=boxState;
  if (q.cost>+budget||q.minutes>+minutes||!ideaGroup(q,pool)) return false;
  if (place!=="不限"&&place!==q.place) return false;
  if (q.place==="户外"&&["下雨","酷热或严寒"].includes(weather)) return false;
  return weather==="晴朗"||!["shadow","sunset"].includes(q.id);
}
const ideaMeta=q=>`${q.place} · ${q.minutes} 分钟 · ${q.cost?"约 "+q.cost+" 元":"不花钱"}`;
const ideaNote=q=>`${q.detail}\n预计 ${q.minutes} 分钟，两人${q.cost?"约 "+q.cost+" 元":"不花钱"}。`;
function ideaVote(q) {
  return `<button type="button" data-do="ideaVote" data-value="${q.id}" aria-pressed="${q.mine}"
    class="outline idea-vote" title="${q.mine?"取消想去":"标记想去"}">${icon("heart")}${q.mine?"已标记":"想去"}</button>`;
}
function ideaMark(q) {
  const label=q.mine&&q.other?"双方都想去":q.other?nameOf(partner().id)+" 想去":q.mine?"我想去":"";
  return label?`<span class="idea-mark">${icon(q.mine&&q.other?"heart-handshake":"heart")}${label}</span>`:"";
}
function boxFilters(count) {
  const filter=(key,label,items)=>`<div class="box-choices" role="group" aria-label="${label}"><b>${label}</b><div>${items.map(item=>{
    const [value,name]=Array.isArray(item)?item:[item,item];
    return `<button type="button" data-filter="${key}" data-do="boxFilter" data-value="${value}" aria-pressed="${boxState[key]===value}">${name}</button>`;
  }).join("")}</div></div>`;
  return `<div class="paper box-filters"><div class="paper-head"><h2>这次怎么约？</h2>
    ${doBtn("resetBox","重置","rotate-ccw","link")}</div>
    ${filter("budget","两人预算",[["0","免费"],["50","≤50 元"],["100","≤100 元"],["300","≤300 元"],["9999","不限"]])}
    ${filter("minutes","可用时间",[["30","半小时内"],["60","1 小时内"],["120","2 小时内"],["1440","不限"]])}
    ${filter("place","约会场景",["不限",...togetherCatalog.ideaPlaces])}
    ${filter("weather","天气",["晴朗","阴天","下雨","酷热或严寒"])}
    ${filter("pool","从哪儿抽",["全部","都想去","自拟"])}
    <div class="box-match"><p class="sub" aria-live="polite">${icon("sliders-horizontal")}符合条件的点子有 <b>${count}</b> 个</p>
      ${doBtn("backToBox","回到盲盒","arrow-up","link")}</div></div>`;
}

const boxPresets=[
  ["零预算","budget","0"],["一小时内","minutes","60"],["下雨天","weather","下雨"],
  ["宅在家","place","家里"],["异地","place","线上"],["都想去","pool","都想去"]
];
function boxQuickFilters(count) {
  const {editing,place,budget,minutes,weather,pool}=boxState;
  const summary=[budget==="9999"?"预算不限":budget==="0"?"免费":"≤"+budget+" 元",
    minutes==="1440"?"时间不限":minutes+" 分钟内",place==="不限"?"":place,weather,pool==="全部"?"":pool].filter(Boolean);
  return `<div class="box-quick"><div class="box-tags" role="group" aria-label="快速筛选">
    ${boxPresets.map(([label,key,value],i)=>`<button data-do="boxPreset" data-value="${i}" aria-pressed="${boxState[key]===value}">${label}</button>`).join("")}</div>
    <button class="link" type="button" aria-expanded="${editing}" aria-controls="boxOptions" data-do="boxOptions">
      ${icon("sliders-horizontal")}${editing?"收起筛选":"更多条件"}</button></div>
    <p class="box-summary">${summary.join(" · ")}　${count} 个可选</p>
    <section id="boxOptions" ${editing?"":"hidden"}>${boxFilters(count)}</section>`;
}
function boxCard(q) {
  return `<div class="box-card">
    <div class="box-band">${icon(ideaIcon(q.place))}${ideaMeta(q)}</div>
    <h2>${esc(q.title)}</h2><p>${esc(q.detail)}</p>
    <div class="box-sign">${q.author?nameOf(q.author)+" 的点子":"相遇推荐"}${ideaMark(q)}</div>
    <div class="box-actions">${doBtn("invitePick","发约会票","tickets","primary",q.id)}${ideaVote(q)}</div>
    ${doBtn("scheduleDate","直接写进共享日历","calendar-plus","link",q.id)}
  </div>`;
}

function boxResult(options) {
  const pick=options.find(q=>q.id===boxState.pick);
  const left=options.filter(q=>!boxState.seen.includes(q.id)).length;
  if (!options.length) {
    const weather=boxState.place==="户外"&&["下雨","酷热或严寒"].includes(boxState.weather);
    const copy=weather?"当前天气已排除户外活动，换成室内试试。":boxState.pool==="都想去"?
      "两个人都点了「想去」的点子才会放进来。也可以放宽预算和时间。":boxState.pool==="自拟"?
      "可以先写一个符合条件的点子，或者放宽预算和时间。":"试试增加可用时间，或放宽场景和预算。";
    return `<div class="box-empty">${icon(weather?"cloud-rain":"package-open")}<h2>暂时没有合适的点子</h2><p>${copy}</p>
      ${weather?doBtn("indoorBox","换到室内","house","primary"):doBtn("resetBox","恢复默认条件","rotate-ccw","outline")}
      ${doBtn("writeIdea","自己添一个","plus","link")}</div>`;
  }
  if (!pick) return `<div class="town-banner">${townPicture("datebox")}<div><h2>下一次约会，去哪儿？</h2>
    <p class="sub">共 ${options.length} 个点子，抽完前不重复。</p>
    ${doBtn("drawDate","打开盲盒","dices","primary box-draw")}</div></div>`;
  const recent=boxState.seen.map(id=>options.find(q=>q.id===id)).filter(Boolean).reverse();
  return `${boxCard(pick)}<div class="box-redraw">${options.length===1?
    `<p class="sub">只有这一个符合条件，可以放宽筛选再抽。</p>${doBtn("resetBox","重置条件","rotate-ccw","link")}`:
    `<span class="sub">${left?"这轮还剩 "+left+" 个":"本轮已抽完"}</span>${doBtn("drawDate",left?"再抽一个":"再来一轮","dices","soft")}`}</div>
    ${recent.length>1?`<div class="box-tags box-recent" role="group" aria-label="本轮抽过的点子"><b>本轮抽过</b>
      ${recent.map(q=>`<button type="button" data-do="boxRecall" data-value="${q.id}" aria-pressed="${q.id===pick.id}">${esc(q.title)}</button>`).join("")}</div>`:""}`;
}

function ideaShelf(ideas) {
  const {shelf,limit}=boxState;
  const groups=["全部","想去","都想去","自拟"];
  const visible=ideas.filter(q=>ideaGroup(q,shelf)).sort((a,b)=>ideaCount(b)-ideaCount(a));
  return `<section class="paper idea-shelf"><div class="paper-head"><h2>约会点子库</h2>
    ${doBtn("writeIdea","添个点子","plus","soft")}</div>
    <p class="sub">这里列出所有点子。你的「想去」对另一半可见，两个人都点过就能从「都想去」里抽。</p>
    <div class="box-tags" role="group" aria-label="点子库分类">${groups.map(key=>`<button type="button" data-do="ideaScope" data-value="${key}"
      aria-pressed="${key===shelf}">${key} ${ideas.filter(q=>ideaGroup(q,key)).length}</button>`).join("")}</div>
    ${visible.length?`<div class="idea-cards">${visible.slice(0,limit).map(q=>`<article data-idea="${q.id}">
      <p class="idea-kicker">${icon(ideaIcon(q.place))}${ideaMeta(q)}</p>
      <h3>${esc(q.title)}</h3><p>${esc(q.detail)}</p>
      <div class="box-sign">${q.author?nameOf(q.author)+" 的点子":""}${ideaMark(q)}</div>
      <div class="box-actions">${ideaVote(q)}${doBtn("invitePick","邀约","tickets","link",q.id)}
        ${q.author&&isMe(q)?doBtn("dropIdea","删除点子","trash-2","icon",q.id):""}</div>
      </article>`).join("")}</div>`:blank(shelf==="自拟"?"写下一个只有你们才懂的约会点子。":"选出感兴趣的点子，等对方一起点亮。","heart")}
    ${visible.length>limit?doBtn("moreIdeas","查看更多","chevron-down","link"):""}
  </section>`;
}
const activeChoice=()=>rowsOf("datechoice").find(r=>["waiting","picked"].includes(r.status));
function choiceBoard(ideas) {
  const group=activeChoice(),last=rowsOf("datechoice").find(r=>r.ticket);
  const recent=last&&dateById(last.ticket);
  if (!group) return `<section class="choice-start">
    <div><h2>我挑几个，你来选</h2><p>挑两三个点子发给${nameOf(partner().id)}，选定后就能约时间。</p></div>
    ${doBtn("makeChoice","挑选点子","list-checks","outline")}
    ${recent?doBtn("openDate","上次共选 · "+recent.title,"ticket","link",recent.id):""}</section>`;
  const picked=group.status==="picked";
  const choices=ideas.filter(q=>picked?group.choice===q.id:group.ideas.includes(q.id));
  return `<section class="choice-board" id="choiceBoard"><div class="paper-head">
    <h2>${picked?"选好了，就去这里":isMe(group)?"等"+nameOf(partner().id)+"选一个":"想选哪一个？"}</h2>
    ${doBtn("closeChoice","结束共选","","link",group.id)}</div><div class="choice-options">
    ${choices.map(q=>`<article><small>${ideaMeta(q)}</small><h3>${esc(q.title)}</h3>
      <p>${esc(q.detail)}</p>${picked?doBtn("bookChoice","定时间，发约会票","tickets","primary",group.id):
        isMe(group)?"":doBtn("chooseIdea","选这个","check","outline",group.id+":"+q.id)}</article>`).join("")}
    </div></section>`;
}
function makeChoice() {
  const pool=dateIdeas().filter(eligibleIdea);
  if (pool.length<2) return toast("先放宽筛选条件，至少需要两个点子。");
  const rank=q=>q.id===boxState.pick?-2:boxState.seen.includes(q.id)?-1:2-ideaCount(q);
  pool.sort((a,b)=>rank(a)-rank(b));
  openEditor("挑两三个点子",`<p class="sub">按当前条件筛选，抽过的排在前面。发送后由对方选一个。</p>
    <div class="choice-list">${pool.map(q=>`<label><input name="idea" value="${q.id}" type="checkbox" ${q.id===boxState.pick?"checked":""}>
      <span><b>${esc(q.title)}</b><small>${ideaMeta(q)}</small></span></label>`).join("")}</div>`,
    "发给对方",async()=>{
      const ideas=new FormData($("editor")).getAll("idea");
      if (ideas.length<2||ideas.length>3) throw new Error("请选两到三个不同的点子。");
      await saveTogether("datechoice",{action:"send",ideas});
      $("choiceBoard")?.scrollIntoView({block:"center"});
      toast("已发出，等对方来选。");
    });
  $("modal").dataset.kind="choice";
  const inputs=[...$("fields").querySelectorAll('[name="idea"]')];
  const update=()=>{
    const n=inputs.filter(el=>el.checked).length;
    inputs.forEach(el=>el.disabled=n>=3&&!el.checked);
    $("save").textContent="发给对方 · "+n+"/3";
    $("save").disabled=n<2;
  };
  inputs.forEach(el=>el.onchange=update);
  update();
}
function dateBoxPage() {
  const ideas=dateIdeas(),options=ideas.filter(eligibleIdea);
  const board=choiceBoard(ideas);
  return `<div id="dateBoxDesk" class="stack">${activeChoice()?board:""}<div class="box-game">
    <section class="box-machine" aria-live="polite">${boxResult(options)}</section>
    ${boxQuickFilters(options.length)}</div>
    ${activeChoice()?"":board}${ideaShelf(ideas)}<div class="box-links">${goPage("dates","查看约会票","link","tickets")}${goPage("calendar","共享日历","link","calendar-days")}</div></div>`;
}
function drawDate() {
  const pool=dateIdeas().filter(eligibleIdea);
  if (!pool.length) return renderBook();
  let next=pool.filter(q=>!boxState.seen.includes(q.id));
  if (!next.length) {
    boxState.seen=[];
    next=pool.length===1?pool:pool.filter(q=>q.id!==boxState.pick);
  }
  boxState.editing=false;
  boxState.pick=next[Math.floor(Math.random()*next.length)].id;
  boxState.seen.push(boxState.pick);
  renderBook();
  const card=document.querySelector(".box-card");
  card.closest(".box-machine").scrollIntoView({block:"center"});
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    card.animate([{opacity:.25,transform:"translateY(18px) rotate(-3deg)"},{opacity:1,transform:"none"}],{duration:320,easing:"ease-out"});
}
function changeDateFilter(key,value) {
  if (boxState[key]===value) return;
  boxState[key]=value;
  boxState.pick="";
  boxState.seen=[];
  renderBook();
  const focus=[...document.querySelectorAll(".box-choices button")].find(b=>b.dataset.filter===key&&b.dataset.value===value);
  if (boxState.editing) focus?.focus({preventScroll:true});
}
function writeIdea() {
  openEditor("往盲盒里添个点子",`<p class="sub">两个人都能看见、抽取或邀约。</p>
    ${inputBox("title","约会名称","text","","required maxlength=60 placeholder='比如，给彼此做一枚书签'")}
    ${selectBox("place","场景",togetherCatalog.ideaPlaces,boxState.place)}
    <div class="box-fields">
      ${inputBox("cost","两人预算（元）","number",0,"required min=0 max=9999 step=1")}
      ${inputBox("minutes","时长（分钟）","number",30,"required min=5 max=1440 step=1")}
    </div>${noteBox("一起做什么？","detail",130,"required")}`,"加入点子库",async data=>{
      await saveTogether("dateidea",{...data,cost:+data.cost,minutes:+data.minutes});
      boxState.shelf="自拟";
      boxState.limit=6;
      if (tab==="datebox") {
        renderBook();
        document.querySelector(".idea-shelf").scrollIntoView({block:"start"});
      }
      toast("已加入两个人的点子库。");
    });
}
Object.assign(extraPages,{datebox:dateBoxPage});
Object.assign(extraActions,{
  drawDate,writeIdea,makeChoice,
  chooseIdea:value=>{
    const [id,idea]=value.split(":"),group=activeChoice();
    if (group?.id===id) return saveTogether("datechoice",{action:"pick",id,idea,rev:group.rev});
  },
  closeChoice:id=>{
    const group=activeChoice();
    if (group?.id===id&&confirm("结束这次共选？不会删除原点子。"))
      return saveTogether("datechoice",{action:"close",id,rev:group.rev});
  },
  bookChoice:id=>{
    const group=activeChoice(),q=group&&ideaById(group.choice);
    if (!q||group.id!==id) return toast("共选已经更新，请重新查看。");
    inviteEditor({title:q.title,note:ideaNote(q),place:({"家里":"家里","线上":"视频通话"})[q.place],
      choiceId:id,choiceRev:group.rev});
  },
  boxOptions:()=>{
    boxState.editing=!boxState.editing;
    renderBook();
    document.querySelector("[data-do=boxOptions]").focus({preventScroll:true});
  },
  boxPreset:index=>{
    const [,key,value]=boxPresets[index];
    const defaults={budget:"100",minutes:"120",weather:"晴朗",place:"不限",pool:"全部"};
    changeDateFilter(key,boxState[key]===value?defaults[key]:value);
    document.querySelector('[data-do=boxPreset][data-value="'+index+'"]').focus({preventScroll:true});
  },
  boxRecall:id=>{
    if (!boxState.seen.includes(id)) return;
    boxState.pick=id;
    renderBook();
    document.querySelector(".box-card")?.scrollIntoView({block:"center"});
  },
  backToBox:()=>document.querySelector(".box-machine").scrollIntoView({block:"center"}),
  boxFilter:(value,button)=>changeDateFilter(button.dataset.filter,value),
  indoorBox:()=>changeDateFilter("place","室内"),
  resetBox:()=>{resetDateBox();renderBook();},
  moreIdeas:()=>{boxState.limit+=6;renderBook();},
  ideaScope:value=>{boxState.shelf=value;boxState.limit=6;renderBook();},
  ideaVote:(id,button)=>saveTogether("ideavote",{id,wanted:button.getAttribute("aria-pressed")!=="true"}),
  dropIdea:id=>{
    if (confirm("确定删除这个点子和双方的「想去」标记？此操作无法恢复。已发出的约会票和日程会保留。"))
      return saveTogether("dropidea",{id});
  },
  invitePick:id=>{
    const q=ideaById(id);
    inviteEditor({title:q.title,note:ideaNote(q),place:({"家里":"家里","线上":"视频通话"})[q.place]});
  },
  scheduleDate:id=>{
    const q=ideaById(id);
    editPlan(q.title,ideaNote(q));
  }
});
