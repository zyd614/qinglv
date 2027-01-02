"use strict";
const pageInfo=togetherCatalog.pages;
// Timers and visibility handlers in later scripts can fire before app.js finishes loading.
let state=null;
let tab=currentPage();
const extraPages={}, extraActions={};
const viewOptions={};
const esc=value=>escapeText(value);
const todayKey=()=>state.prompt.day;
const daysFrom=(date,from=todayKey())=>Math.round((Date.parse(date)-Date.parse(from))/86400000);
const addDays=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const stampDay=ms=>new Date(ms+28800000).toISOString().slice(0,10);
const daysTogether=()=>Math.max(1,1-daysFrom(state.space.since));
const rowsOf=kind=>state.together.rows.filter(row=>row.kind===kind);
const nameOf=id=>esc(state.profiles[id]?.name);
const isMe=row=>row.author===state.user.id;
const byline=row=>`${nameOf(row.author)} · ${time(row.created)}`;
const saveTogether=(kind,body)=>change("together/"+kind,"POST",body);
const hasLiveDraft=()=>!!document.querySelector("#drawing, #roomDraft, #guessInput, #printView.printing, #littleSearch:focus, #billSearch:focus, #houseQuery:focus, #moodQuery:focus, #wishQuery:focus, #songQuery:focus, #trackQuery:focus");
function currentPage() {
  const path=location.pathname.replace(/\/index\.html$/,"/").replace(/\/?$/,"/");
  return Object.keys(pageInfo).find(key=>pagePath(key)===path)||"home";
}
function routeTo(target,historyMove=false) {
  if (!Object.hasOwn(pageInfo,target)) target="home";
  if (target!==tab) routeRecall(target,historyMove);
  if (target!==tab&&(target==="letters"||tab==="letters")) resetPostView();
  if (target!==tab&&tab==="ledger") clearLedgerSearch();
  if (target!==tab&&tab==="quiz") resetQuiz();
  if (target!==tab&&tab==="kiss") Object.assign(kissView,{filter:"all",limit:8,target:""});
  if (target!==tab&&tab==="calendar") resetCalendar();
  if (target!==tab&&tab==="moods") resetMoodPage();
  if (target!==tab&&tab==="companion") resetCompanion();
  if (target!==tab&&tab==="inbox") resetInbox();
  if (target!==tab&&tab==="room") resetCottage();
  if (target!==tab&&["awards","yearbook"].includes(tab)) resetCollection();
  if (target==="album"||tab==="album") {
    resetAlbum();
    if (target!=="dailies"&&tab!=="dailies") resetDailyFilters();
  }
  if (target!==tab&&(tab==="coupons"||tab==="redemptions")) resetCoupons();
  if (tab==="dates"&&target!=="dates") {
    delete viewOptions.dateId;
    delete viewOptions.dateHistory;
  }
  if (!historyMove && (target!==tab||target==="future"&&location.search)) pushPlanRoute(pagePath(target));
  tab=target;
  journalUI.newPage=true;
}
function goPage(key,label=pageInfo[key][0],style="link",glyph="") {
  return `<a class="${style}" data-page="${key}" href="${pagePath(key)}">${glyph?icon(glyph):""}${esc(label)}</a>`;
}
function doBtn(key,label,glyph="",style="soft",value="") {
  return `<button type="button" class="${style}" data-do="${key}" data-value="${esc(value)}" aria-label="${esc(label)}" title="${esc(label)}">${glyph?icon(glyph):""}${style==="icon"?"":esc(label)}</button>`;
}
const addBtn=(key,label)=>doBtn(key,label,"plus","primary");
const removeBtn=r=>isMe(r)?doBtn("remove","删除记录","trash-2","icon",r.id):"";
const blank=(copy,glyph="feather")=>`<div class="quiet">${icon(glyph)}<p>${esc(copy)}</p></div>`;
const panel=(title,body,extra="",style="")=>`<section class="paper stack ${style}"><div class="paper-head"><h2>${title}</h2>${extra}</div>${body}</section>`;
const lineItem=(main,sub,buttons="",start="")=>`<div class="duo-line">${start}<div><b>${main}</b>${sub?`<p>${sub}</p>`:""}</div>${buttons}</div>`;
const inputBox=(name,title,type="text",value="",attr="required maxlength=60")=>`<label>${esc(title)}<input type="${type}" name="${name}" value="${esc(value)}" ${attr}></label>`;
const noteBox=(label="备注",name="note",max=180,required="")=>`<label>${label}<textarea name="${name}" maxlength="${max}" ${required}></textarea></label>`;
const selectBox=(name,title,options,selected="")=>`<label>${title}<select name="${name}">${options.map(v=>{
  const [key,value]=Array.isArray(v)?v:[v,v];
  return `<option value="${esc(key)}" ${key===selected?"selected":""}>${esc(value)}</option>`;
}).join("")}</select></label>`;
const dateBox=(value=todayKey(),attr="required")=>inputBox("day","日期","date",value,attr);
function newRecord(kind,title,fields,transform=x=>x) {
  openEditor(title,fields,"保存",async data=>{
    await saveTogether(kind,transform(data));
    toast("已经记下了。");
  });
}
function handleExplore(button) {
  const {do:key,value}=button.dataset;
  if (key==="tripWish"&&!$("mapScripts").dataset.ready) {
    return busy(button,async()=>{
      await loadGroup("mapScripts");
      if (button.isConnected&&state?.space) extraActions.tripWish(value);
    });
  }
  if (!Object.hasOwn(extraActions,key)) return;
  busy(button,()=>extraActions[key](value,button));
}
extraActions.remove=id=>{
  if (confirm("确定移到回收站吗？你可以在 7 天内恢复。")) return saveTogether("remove",{id});
};
function directory(group,agenda) {
  const featured={play:"room",record:"dailies",life:"calendar",mine:"profile"}[group];
  return journalDirectory(group,featured,agenda);
}
function incoming() {
  return rowsOf("kiss").filter(k=>!isMe(k)&&!k.reply);
}
const quietKeys=()=>new Set(rowsOf("quietprefs").find(isMe)?.muted||[]);
function partnerNews(active=[]) {
  const labels={
    photobook:["album","新建了一本共同相册"],photocomment:["album","在照片下写了评论"],
    quiz:["quiz","参加了默契挑战"],challenge:["quiz","给你出了一道专属题"],
    dateidea:["datebox","给约会盲盒添了新点子"],ideavote:["datebox","标记了想尝试的约会"],
    letter:["letters","寄出了一封信"],kiss:["kiss","发来一份想念"],
    checkin:["companion","留了一条打卡记录"],goodnight:["companion","留下一句晚安"],
    housework:["room","照料了小屋"],epilogue:["yearbook","写下年度寄语"],goal:["goals","建立了存钱目标"],plan:["calendar","添加了日程"],item:["room","给小屋添了新装饰"],
    song:["songs","分享了一首歌"],trip:["trips","点亮了一座城市"],hundred:["hundred","完成了一件小事"],
    coupon:["coupons","送来一张兑换券"],couponmemo:["redemptions","在兑换纪念册写下了回忆"],event:["events","记下了纪念日"]
  };
  const activities=state.together.rows.filter(r=>!isMe(r)&&labels[r.kind]).map(r=>[r.created,...labels[r.kind],r]);
  const myQuestions=new Set(rowsOf("challenge").filter(isMe).map(r=>r.id));
  const reply=rowsOf("duelanswer").find(r=>!isMe(r)&&myQuestions.has(r.challenge));
  if (reply) activities.push([reply.created,"quiz","答完了你的专属题，去看结果"]);
  for (const [k,copy] of [["dailies","写了一篇日常"],["messages","在信箱里留了言"],["wishes","许下了新心愿"]]) {
    const entry=state[k].find(r=>!isMe(r));
    if (entry) activities.push([entry.createdAt,k,copy]);
  }
  const omitted=quietKeys();
  for (const item of active) omitted.add(item.key);
  const recent=activities.filter(([,key])=>!omitted.has(key));
  if (!recent.length) return "";
  return panel(nameOf(partner().id)+" 的最近动态",recent.sort((a,b)=>b[0]-a[0]).slice(0,3)
    .map(([at,key,copy,row])=>{
      const content=`${icon(pageInfo[key][1])}<span>${copy}</span><small>${time(at)}</small>`;
      if (key==="album") return `<button class="news-row" data-do="albumNews" data-value="${row.id}">${content}</button>`;
      return `<a class="news-row" href="${pagePath(key)}" data-page="${key}">${content}</a>`;
    }).join(""));
}
function ourUpdates(agenda=upcoming()) {
  // Keep the home feature and the inbox on the same ordered set of targets.
  const replies=[],due=[],other=[];
  const answers=new Set(rowsOf("surprisereply").map(r=>r.parent));
  if (!quietKeys().has("surprise")) for (const r of rowsOf("surprise")) {
    if (!r.sealed&&!isMe(r)&&!answers.has(r.id)) replies.push({key:"inbox",reveal:r.id,
      label:partner().name+" 给你留了惊喜",cta:"打开",hint:"刚好送到",detail:"打开后可以直接回应"});
  }
  const tickets=rowsOf("meet").filter(activeDate);
  const ticketIds=new Set();
  const addTicket=(group,t,slot,hint,cta)=>{
    ticketIds.add(t.id);
    group.push({key:"dates",ticket:t.id,day:slot.day,title:t.title,hint,cta,
      detail:`${slot.time} · ${slot.place||slot.note}`,label:`${hint} · ${t.title} · ${dateLabel(slot)}`});
  };
  for (const t of tickets.filter(needsDateReply).sort((a,b)=>a.offer.start-b.offer.start))
    addTicket(replies,t,t.offer,t.slot?"对方提议改期":"收到约会邀请","答复");
  const choice=rowsOf("datechoice").find(r=>["waiting","picked"].includes(r.status));
  if (choice?.status==="waiting"&&!isMe(choice)) replies.push({key:"datebox",label:"对方挑了几个约会点子，等你选一个",cta:"去选"});
  if (choice?.status==="picked") replies.push({key:"datebox",label:"约会点子已选好，约个时间吧",cta:"去约"});
  const mood=moodAlert();
  if (mood) replies.push({key:mood[0],label:mood[1],day:mood[2],cta:"去看看"});
  const companion=companionReminder();
  if (companion) {
    const waiting=companionPhase(companionSession())==="waiting";
    (waiting?replies:other).push({key:"companion",label:companion});
  }
  const coupons=rowsOf("coupon");
  const requests=coupons.filter(r=>r.status==="pending"&&isMe(r));
  if (requests.length) replies.push({key:"coupons",label:`有 ${requests.length} 张券等你兑现`});
  if (state.distance?.other&&!state.distance.mine) replies.push({key:"distance",label:"对方邀请你查看两地距离"});
  const kisses=incoming();
  if (kisses.length) replies.push({key:"kiss",kiss:kisses[0].id,title:kisses[0].message,cta:"回应",
    hint:`${partner().name} 送来一份想念`,label:`有 ${kisses.length} 份想念等你回应`});
  const questions=quizInvites();
  if (questions) replies.push({key:"quiz",label:`有 ${questions} 道默契题等你作答`});
  const unread=unreadMail();
  if (unread) replies.push({key:"messages",label:`信箱里有 ${unread} 条未读消息`,cta:"去读"});
  const mail=rowsOf("letter").filter(waitingToOpen);
  if (mail.length) due.push({key:"letters",label:`有 ${mail.length} 封信等你拆开`});
  const gifts=rowsOf("gift").filter(r=>!isMe(r)&&!r.opened&&r.day<=todayKey());
  for (const r of rowsOf("pairpage")) {
    if (isMe(r)||r.paired) continue;
    const moment=r.format==="moment";
    replies.push({key:moment?"events":"letters",pair:r.id,day:r.day,label:r.label,
      hint:partner().name+" 留下了第一页",cta:moment?"挑一个瞬间":"写下我的话"});
  }
  for (const gift of gifts) due.push({key:"gifts",gift:gift.id,day:gift.day,
    label:"有一份礼物可以拆开了",detail:gift.day+" · 收到的礼盒",cta:"去拆开"});
  const soon=coupons.filter(r=>r.status==="issued"&&!isMe(r)&&r.expires&&daysFrom(r.expires)>=0&&daysFrom(r.expires)<=3);
  if (soon.length) (soon.some(r=>r.expires===todayKey())?due:other).push({key:"coupons",label:`有 ${soon.length} 张券将在 3 天内到期`});
  if ([100,365,520,1314].includes(daysTogether())) due.push({key:"milestone",label:`今天相伴 ${daysTogether()} 天，打开纪念页`});
  for (const t of tickets) {
    if (ticketIds.has(t.id)||!t.slot||t.slot.start>Date.now()) continue;
    addTicket(t.slot.day===todayKey()?due:other,t,t.slot,"见过面了吗？","留回忆");
  }
  for (const r of agenda.filter(r=>r.diff>=0&&r.diff<=r.lead)) {
    const group=r.diff===0?due:other;
    if (r.type==="meet") {
      if (!ticketIds.has(r.id)) addTicket(group,r,r,r.when+"的约会","看票");
    } else group.push({key:"calendar",label:r.label,day:r.target,title:r.title,detail:r.when+(r.time?" · "+r.time:"")});
  }
  const room=state.together.radio;
  if (room.actor!==state.user.id&&roomIsPlaying()) other.push({key:"songs",label:`${partner().name} 发起了同听，点这里加入`});
  for (const key of state.together.turns) {
    if (key!==tab) other.push({key,label:pageInfo[key][0]+" · 轮到你了"});
  }
  const memories=pastToday().length;
  if (memories) other.push({key:"memories",label:`往年今日有 ${memories} 篇回忆，去看看`});
  const muted=quietKeys();
  return [...replies.map(item=>({...item,section:"reply"})),...due,...other].filter(item=>!muted.has(item.key));
}
function reminderTarget(item,content,style) {
  if (item.pair) return `<button type="button" class="${style}" data-do="pairBook" data-value="${esc(item.pair)}">${content}</button>`;
  if (item.reveal) return `<button class="${style}" data-do="showReveal" data-value="${item.reveal}">${content}</button>`;
  if (item.gift) return `<button type="button" class="${style}" data-do="openGift" data-value="${esc(item.gift)}">${content}</button>`;
  const {key,day,ticket,kiss}=item;
  const action=ticket?"openDate":kiss?"hug":key==="messages"?"jumpUnread":"";
  if (action) return `<button type="button" class="${style}" data-do="${action}" data-value="${esc(ticket||kiss)}">${content}</button>`;
  const path=day?(key==="moods"?moodPath(day):calendarUrl(day)):pagePath(key);
  return `<a class="${style}" href="${path}" data-page="${key}" ${day?`data-day="${day}"`:""}>${content}</a>`;
}
function reminderLink(item) {
  return reminderTarget(item,icon(pageInfo[item.key][1])+esc(item.label),"link");
}
const lazyScreens={trips:"mapScripts",memory:"gameScripts",sketch:"gameScripts",gomoku:"gameScripts",
  review:"reportScripts",year:"reportScripts",book:"scrapbookScripts",memories:"scrapbookScripts"};
function loadScreen(target,group) {
  const active=()=>tab===target&&state?.space&&$("chapterLoading");
  loadGroup(group).then(()=>{
    if (active()) renderBook();
  },error=>{
    if (active()) $("chapterLoading").innerHTML=esc(error.message)+doBtn("reloadChapter","重新加载","refresh-cw");
  });
  return `<div id="chapterLoading" class="quiet" role="status">正在打开${pageInfo[target][0]}…</div>`;
}
extraActions.reloadChapter=()=>location.reload();
function renderSection(updates,agenda) {
  if (tab==="home") return homePage(updates,agenda);
  const group=lazyScreens[tab];
  if (group&&!$(group).dataset.ready) return loadScreen(tab,group);
  const [title,,parent,detail]=pageInfo[tab];
  if (!parent) return directory(tab,agenda);
  const crumb=noticeReturn&&samePlanSpace(noticeReturn)&&tab!=="inbox"?
    `<div class="crumb">${doBtn("returnNotice","返回消息","arrow-left","link")}</div>`:
    `<div class="crumb">${recallView.source===tab?doBtn("backToRecall","返回搜索结果","arrow-left","link"):goPage(parent,pageInfo[parent][0],"link","arrow-left")}</div>`;
  if (tab==="recall") return crumb+recallPage();
  if (group==="gameScripts"||tab==="companion") return extraPages[tab]();
  if (group==="reportScripts"||group==="scrapbookScripts"||tab==="songs") return crumb+extraPages[tab]();
  if (tab==="album") return (albumRoute().book?"":crumb)+albumPage();
  if (tab==="trips") return crumb+tripPage();
  if (["quiz","kiss","calendar","events","milestone","distance","profile","pairing","coupons","redemptions","install","ledger","goals","room","yearbook","awards","moods","hundred","photo"].includes(tab)) return crumb+extraPages[tab]();
  if (tab==="dailies") return crumb+dailyPage();
  if (tab==="wishes") return crumb+wishPage();
  if (tab==="future") return crumb+futurePage();
  if (tab==="messages") return crumb+messagePage();
  if (tab==="inbox") return crumb+inboxPage(updates);
  if (tab==="gifts") return crumb+giftPage();
  return `${crumb}<header class="subheading"><h1>${title}</h1><p>${detail}</p></header>${extraPages[tab]()}`;
}
setInterval(()=>{
  if (state?.space&&tab==="calendar"&&!document.hidden&&!$("modal").open&&
      Number(document.querySelector(".meeting-print")?.dataset.start)<Date.now()) renderBook();
  if (state?.space && (tab==="room"||tab==="play") && !document.hidden && !$("roomDraft") &&
    $("page").dataset.period!==roomTime().period) renderBook();
},60000);

function afterSection(count) {
  if (tab==="recall") mountRecall();
  if ($("reportPeriod")) mountReport();
  if ($("scrapbookScripts").dataset.ready&&(tab==="book"||tab==="memories")) mountScrapbook();
  if (tab==="gifts") $("giftYear").onchange=e=>selectGiftYear(e.target.value);
  mountCompanion();
  if (tab==="room") mountCottage();
  if (tab==="yearbook") mountYearbook();
  if (tab==="calendar") mountCalendar();
  if (tab==="moods") mountMoods();
  if (tab==="hundred") mountHundred();
  if (tab==="photo") mountDuet();
  if (tab==="wishes"||tab==="future") mountWishes();
  if (tab==="ledger"||tab==="goals") mountLedger();
  scheduleLetters();
  syncMusic();
  if ($("mapScripts").dataset.ready) mountTravel();
  if (tab==="distance") showDistance();
  if ($("gameScripts").dataset.ready&&arcadeKinds.includes(tab)) mountGame();
  if (tab==="room" || tab==="play") $("page").dataset.period=roomTime().period;
  updateInteractions();
  $("community").toggleAttribute("data-duo",count>0);
  $("community").title=count?`${count} 条双人提醒`:"消息与空间管理";
}
Object.assign(extraPages,{
  profile:()=>profilePage(),
  pairing:()=>pairingPage(),
  inbox:inboxPage
});
Object.assign(extraActions,{theme:()=>editTheme(), color:theme=>change("profile","PATCH",{theme}),since:()=>editSince()});

let inboxTab="";
const inboxBatch=10;
const inboxShown={};
function resetInbox() {
  inboxTab="";
  delete viewOptions.onlyUnread;
  for (const key of Object.keys(inboxShown)) delete inboxShown[key];
}
function resetMailCenter() {
  resetInbox();
  delete viewOptions.giftYear;
}
function handledUpdates() {
  const answers=new Map(rowsOf("giftreply").map(r=>[r.gift,r]));
  const leaves=new Map(rowsOf("pairleaf").map(r=>[r.parent,r.created]));
  const history=[];
  for (const r of state.together.rows) {
    if (r.kind==="pairpage"&&!r.sealed&&leaves.has(r.id)) {
      history.push({key:r.format==="moment"?"events":"letters",pair:r.id,at:Math.max(r.at,leaves.get(r.id)),
        label:r.label,detail:"两页已揭晓"});
    } else if (r.kind==="gift"&&r.opened) {
      const reply=answers.get(r.id);
      history.push({key:"gifts",gift:r.id,at:reply?.created||r.opened,label:r.title,
        detail:reply?(isMe(reply)?"已寄出回信":"收到了回信"):"已拆开礼物"});
    } else if (r.kind==="meet"&&["done","declined","cancelled"].includes(r.status)) {
      history.push({key:"dates",ticket:r.id,at:r.updated,label:r.title,detail:dateStatus(r)});
    } else if (r.kind==="moodreply"&&(isMe(r)||r.seen)) {
      history.push({key:"moods",day:r.day,at:r.updated,label:dayLabel(r.day)+"的心情",detail:isMe(r)?"已回应":"已收到回应"});
    } else if (r.kind==="kiss"&&r.reply) {
      history.push({key:"kiss",at:r.updated,label:r.message,detail:"已回应想念"});
    } else if (r.kind==="coupon"&&r.status==="used") {
      history.push({key:"redemptions",at:r.usedAt,label:r.title,detail:"已兑现"});
    } else if (r.kind==="letter"&&r.opened) {
      history.push({key:"letters",at:r.opened,label:r.title,detail:"已拆信"});
    }
  }
  return history.sort((a,b)=>b.at-a.at);
}
function inboxRows(key,items,renderLine) {
  const count=inboxShown[key]||inboxBatch;
  const next=Math.min(inboxBatch,items.length-count);
  return `<div id="list-${key}">${items.slice(0,count).map(renderLine).join("")}
    ${next>0?doBtn("moreInbox","再看 "+next+" 条","chevron-down","link inbox-more",key):""}</div>`;
}
extraActions.moreInbox=key=>{
  const old=$("list-"+key);
  if (!old) return;
  const count=inboxShown[key]||inboxBatch;
  const anchor=old.lastElementChild.getBoundingClientRect().top;
  inboxShown[key]=count+inboxBatch;
  renderBook();
  const first=$("list-"+key)?.children[count];
  if (!first) return;
  window.scrollBy({top:first.getBoundingClientRect().top-anchor,behavior:"instant"});
  first.setAttribute("tabindex","-1");
  first.focus({preventScroll:true});
};
function inboxPage(updates) {
  const groups=[
    ["reply","待回应",updates.filter(r=>r.section==="reply"),"暂时没有需要你回应的事。"],
    ["today","今天",updates.filter(r=>r.section!=="reply"),"今天没有新的提醒。"],
    ["done","已处理",handledUpdates(),"拆开的礼物和处理过的约定会留在这里。"]
  ];
  const active=groups.find(([key])=>key===inboxTab)||groups.find(([, ,list])=>list.length)||groups[0];
  const [key,,items,empty]=active;
  const lines=items.length?inboxRows(key,items,r=>{
    const glyph=pageInfo[r.key][1],name=pageInfo[r.key][0];
    const stamp=r.at?time(r.at):r.day;
    const detail=r.at?r.detail:r.hint||name;
    const label=r.title||r.label;
    const note=[detail,stamp,r.ticket&&!r.at?r.detail:""].filter(Boolean).join(" · ");
    return reminderTarget(r,
      `<span class="post-mark">${icon(glyph)}</span><span><small>${esc(note)}</small><b>${esc(label)}</b></span>${icon("chevron-right")}`,
      "inbox-line");
  }):"";
  const notices=[...state.notices.map(n=>[n.title,n.body]),...state.tickets.map(t=>[t.body,t.reply||"等待回复"])];
  return `<section class="post-center">
    <header><h1>消息与提醒</h1>${doBtn("quietSettings","提醒设置","sliders-horizontal","link")}</header>
    <div class="inbox-overview"><div><b>${groups[0][2].length}</b> 待回应</div><div><b>${interactionFeed().filter(r=>!r.seen).length}</b> 未读互动</div>
      ${doBtn("revealHistory","双人惊喜","gift","link")}</div>
    <div class="post-columns">
      <section class="inbox-list">
        <div class="inbox-tabs">${groups.map(([k,name,list])=>`<button type="button" data-do="inboxFilter" data-value="${k}" aria-pressed="${k===key}">${name}<span>${list.length}</span></button>`).join("")}</div>
        ${key==="today"&&items.length?`<p class="sub">今天和近期的安排</p>`:""}
        ${lines||blank(empty,key==="done"?"mail-open":"check-check")}
      </section>
      <aside class="stack">
        ${interactionList()}
        ${panel("站点消息",inboxRows("site",notices,([title,body])=>lineItem(esc(title),esc(body)))+
          `<div class="quick">${serviceButton("feedback","意见反馈","message-square")}${action("mail","邮箱提醒","mail","link")}</div>`)}
        ${interactionFeed().length?"":partnerNews([...updates,...groups[2][2].slice(0,3)])}
      </aside>
    </div></section>`;
}
extraActions.inboxFilter=key=>{
  inboxTab=key;
  renderBook();
  enterPage(Array.from(document.querySelectorAll(".inbox-line")).slice(0,4),5);
};
extraActions.quietSettings=()=>{
  const previous=rowsOf("quietprefs").find(isMe);
  const quiet=quietKeys();
  openEditor("提醒设置",`<p class="sub">勾选想静音的互动。它们不会再出现在你的首页提醒和站内待办里，仍可在原页面查看。另一半的设置不变。</p>
    <div class="shore-split">${inputBox("start","免打扰开始","time",previous?.start||"","")}${inputBox("end","结束（北京）","time",previous?.end||"","")}</div>
    <p class="sub">留空两个时间可关闭免打扰。静默时段保留消息和待办，暂停横幅与振动。</p>
    <label class="consent-check"><input type="checkbox" name="pulse" ${previous?.pulse?"checked":""}>收到互动时轻振一下（需设备支持）</label>
    <div class="post-checks">${Object.entries(togetherCatalog.quietOptions).map(([key,label])=>
      `<label><input type="checkbox" name="${key}" ${quiet.has(key)?"checked":""}>${esc(label)}</label>`).join("")}</div>
    <p class="sub">约会邀请、信箱和账号通知不受影响。</p>`,"保存设置",async data=>{
      await saveTogether("quietprefs",{rev:previous?.rev||0,muted:Object.keys(togetherCatalog.quietOptions).filter(k=>data[k]),start:data.start,end:data.end,pulse:!!data.pulse});
      toast("已保存你的提醒设置。");
    });
};
