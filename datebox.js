"use strict";

const boxState={};
function resetDateBox() {
  Object.assign(boxState,{place:"不限",budget:"100",minutes:"120",weather:"晴朗",pool:"全部",seen:[],pick:"",shelf:"全部",limit:6});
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

function dateMachine() {
  return `<div class="date-machine" aria-hidden="true">
    <div class="box-stars">${icon("sparkles")}${icon("sparkle")}${icon("sparkles")}</div>
    <div class="box-lid"><i></i></div>
    <div class="box-globe"><div>${["heart","ticket","sun","music","camera","coffee","flower-2","heart","moon"].map(g=>`<i>${icon(g)}</i>`).join("")}</div></div>
    <div class="box-base"><b></b><i></i><span></span></div>
  </div>`;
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
  if (!pick) return `${dateMachine()}<h2>下一次约会，去哪儿？</h2>
    <p class="sub">共 ${options.length} 个点子，抽完前不重复。</p>
    ${doBtn("drawDate","打开盲盒","dices","primary box-draw")}`;
  return `${boxCard(pick)}<div class="box-redraw">${options.length===1?
    `<p class="sub">只有这一个符合条件，可以放宽筛选再抽。</p>${doBtn("resetBox","重置条件","rotate-ccw","link")}`:
    `<span class="sub">${left?"这轮还剩 "+left+" 个":"本轮已抽完"}</span>${doBtn("drawDate",left?"再抽一个":"再来一轮","dices","soft")}`}</div>`;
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
    ${visible.length?`<div class="idea-cards">${visible.slice(0,limit).map(q=>`<article>
      <p class="idea-kicker">${icon(ideaIcon(q.place))}${ideaMeta(q)}</p>
      <h3>${esc(q.title)}</h3><p>${esc(q.detail)}</p>
      <div class="box-sign">${q.author?nameOf(q.author)+" 的点子":""}${ideaMark(q)}</div>
      <div class="box-actions">${ideaVote(q)}${doBtn("invitePick","邀约","tickets","link",q.id)}
        ${q.author&&isMe(q)?doBtn("dropIdea","删除点子","trash-2","icon",q.id):""}</div>
      </article>`).join("")}</div>`:blank(shelf==="自拟"?"写下一个只有你们才懂的约会点子。":"选出感兴趣的点子，等对方一起点亮。","heart")}
    ${visible.length>limit?doBtn("moreIdeas","查看更多","chevron-down","link"):""}
  </section>`;
}
function dateBoxPage() {
  const ideas=dateIdeas(),options=ideas.filter(eligibleIdea);
  return `<div id="dateBoxDesk" class="stack"><div class="box-grid">${boxFilters(options.length)}
    <section class="paper box-machine" aria-live="polite">${boxResult(options)}</section></div>
    ${ideaShelf(ideas)}<div class="box-links">${goPage("dates","查看约会票","link","tickets")}${goPage("calendar","共享日历","link","calendar-days")}</div></div>`;
}
function drawDate() {
  const pool=dateIdeas().filter(eligibleIdea);
  if (!pool.length) return renderBook();
  let next=pool.filter(q=>!boxState.seen.includes(q.id));
  if (!next.length) {
    boxState.seen=[];
    next=pool.length===1?pool:pool.filter(q=>q.id!==boxState.pick);
  }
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
  focus?.focus({preventScroll:true});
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
  drawDate,writeIdea,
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
