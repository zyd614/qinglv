"use strict";
const companionView={day:"",star:null,expiry:0,tick:0};
const companionTime=()=>Date.now()+serverClockSkew;
const companionClock=ms=>new Date(ms+28800000).toISOString().slice(11,16);
const companionPhase=r=>companionRules.phase(r,companionTime());
const companionSession=()=>state.together.rows.find(r=>r.kind==="focus");
const companionSignal=id=>rowsOf("availability").find(r=>r.author===id&&r.expires>companionTime());
const companionEntry=(kind,author,day=todayKey())=>state.together.rows.find(r=>r.kind===kind&&r.author===author&&r.day===day);
const companionWeek=()=>companionView.day?Math.floor(-daysFrom(companionView.day)/7):0;
const companionNames=()=>[state.user,partner()];
function resetCompanion() {
  clearTimeout(companionView.expiry);
  clearTimeout(companionView.tick);
  Object.assign(companionView,{day:"",star:null,expiry:0,tick:0});
}
function companionReminder() {
  const row=companionSession(),phase=companionPhase(row);
  if (phase==="waiting"&&!isMe(row)) return `${partner().name} 邀你${row.activity} ${row.minutes} 分钟`;
  if (phase==="active") return `${row.activity}进行中，点这里回到计时`;
  if (!companionEntry("goodnight",state.user.id)&&companionEntry("goodnight",partner().id))
    return `${partner().name} 留了一句晚安`;
  if (!companionEntry("checkin",state.user.id)&&companionEntry("checkin",partner().id))
    return `${partner().name} 已经打卡，来看看今天的留言`;
  return "";
}

function companionScene() {
  const stars=Array.from({length:66},(_,i)=>{
    const x=(i*173+29)%800,y=(i*i*71+23*i+25)%155;
    if (Math.hypot(x-455,y-78)<42) return "";
    return i%8?`<circle cx="${x}" cy="${y}" r="${i%4===1?1.45:.85}" opacity="${.34+(i%6)*.1}"/>`:
      `<path class="sea-twinkle" transform="translate(${x},${y})" d="M0 -6Q.8 0 4.5 0Q.8 .2 0 6Q-.8 .2 -4.5 0Q-.8 0 0 -6"/>`;
  }).join("");
  const sent=rowsOf("kiss").filter(r=>r.effect==="star"&&stampDay(r.created)===todayKey()).slice().reverse();
  const dots=sent.map((r,i)=>[15+(i*79+Number(r.id.charCodeAt(0)))%364,22+Math.round(75+58*Math.sin(i*4.5))]);
  return `${townPicture("companion")}<svg class="shared-sky" viewBox="0 0 400 280" aria-hidden="true">
    <path fill="#ffebc1" d="M283 49a23 23 0 1 1-24 34 21 21 0 0 0 24-34Z"/>
    <path d="M0 194L75 143 143 175 269 134 400 184V280H0Z" fill="#294664"/>
    <path d="M0 195Q160 171 400 184V280H0" fill="#345879"/>
    <path d="M257 197h46m-15 7h32m-64 5h25m4 8h17m-33 8h51m-62 12h34" stroke="#ffe0ae" opacity=".67" stroke-width="2.5"/>
    <path d="M0 172l49-14 91 47 38 4 65 71H0zm400 14-21-31-72 34 42 13-50 39-19 39h120" fill="#172e49"/>
    <g fill="#fff4c0">${Array.from({length:19},(_,i)=>`<circle cx="${8+i*7}" cy="${179+Math.floor(i*1.7)+i%4*2}" r="1.4"/>`).join("")}</g>
    <path d="M330 176l4-38h10l6 38Z" fill="#eee0c7"/><path d="M333 149h12l1 9h-14zm-2-12 7-9 9 9z" fill="#dc7152"/>
    <circle cx="339" cy="139" r="5" fill="#ffdc92"/>
    <g class="sky-trace"><polyline points="${dots.slice(-15).map(p=>p.join(",")).join(" ")}" fill="none" stroke="#fff4bd" stroke-opacity=".48" stroke-dasharray="3 4"/>
    ${dots.slice(-15).map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3" fill="#ffe3a9"/>`).join("")}</g>
    </svg><svg class="companion-scene" viewBox="0 0 800 350" aria-hidden="true">
    <defs>
      <linearGradient id="meteorTrail"><stop stop-color="#ffe1b2" stop-opacity="0"/><stop offset="1" stop-color="#ffe1b2"/></linearGradient>
    </defs>
    <g fill="#fff7d5">${stars}</g>
    <g class="sea-meteor"><path d="M-130 19L0 2V-2Z" fill="url(#meteorTrail)"/><path d="M0-14L3-3 14 0 3 3 0 14-3 3-14 0-3-3Z" fill="#fff4b9"/></g>
  </svg>`;
}
function companionRemaining(ms) {
  const seconds=Math.ceil(Math.max(0,ms)/1000);
  return pad(Math.floor(seconds/60))+":"+pad(seconds%60);
}
function companionStage() {
  const other=partner(),signal=companionSignal(other.id),row=companionSession(),phase=companionPhase(row);
  const mine=row&&isMe(row),star=doBtn("sendStar","送颗星星","star","sky-btn");
  let title="一起待一会儿",sub="约个时间，一起读书、工作或聊天。";
  let actions=doBtn("inviteFocus","邀请陪伴","coffee","sky-main")+star;
  if (phase==="waiting") {
    title=mine?"等待对方加入":"收到陪伴邀请";
    sub=`${row.activity} · ${row.minutes} 分钟　<span id="pairClock">${companionRemaining(row.expires-companionTime())}</span> 后失效`;
    actions=mine?doBtn("focusAction","撤回邀请","undo-2","sky-main","cancel")+star:
      doBtn("focusAction","一起开始","play","sky-main","accept")+doBtn("focusAction","这次先不了","","sky-btn","decline");
  } else if (phase==="active") {
    title=`<span id="pairClock" role="timer">${companionRemaining(row.ends-companionTime())}</span>`;
    sub=`${row.activity} · ${row.minutes} 分钟　${companionClock(row.ends)} 结束`;
    actions=doBtn("sendStar","送颗星星","star","sky-main")+doBtn("focusAction","提前结束","square","sky-btn","end");
  } else if (row&&stampDay(row.ends||row.expires||row.created)===todayKey()) {
    if (phase==="finished") {
      title="这段时间，刚刚好";
      sub=`${row.activity}的 ${row.minutes} 分钟到了。`;
    } else if (phase==="ended") sub="上一次陪伴已提前结束，随时可以再约。";
    else if (mine&&phase==="declined") sub="对方这次没能加入，换个时间再约吧。";
    else if (mine&&phase==="expired") sub="上一份邀请已过期，可以重新邀请。";
  }
  const both=companionNames().every(p=>companionEntry("goodnight",p.id));
  return `<section id="companionSky" class="${both?"moonlit":""}" data-phase="${phase}">
    ${companionScene()}
    <div class="sky-copy"><div class="sky-person">${avatar(other)}<b>${nameOf(other.id)}</b>
      <span data-presence></span>${signal?`<span class="sky-status">· ${esc(signal.signal)}</span>`:""}</div>
      <h2>${title}</h2><p>${sub}</p><div class="sky-actions">${actions}</div>${sharedStars()}
    </div><div class="sky-diary">
      ${doBtn("pairCheck",companionEntry("checkin",state.user.id)?"改留言":"今天打卡","check","link")}
      ${doBtn("pairNight",companionEntry("goodnight",state.user.id)?"改晚安":companionEntry("goodnight",other.id)?"回晚安":"写晚安","moon","link")}
      ${doBtn("pairLog","看记录","chevron-down","link")}</div></section>`;
}
function companionDays(stats,selected) {
  const week=companionWeek(),last=addDays(todayKey(),-7*week),first=addDays(last,-6);
  const dayName=d=>["日","一","二","三","四","五","六"][new Date(d).getUTCDay()];
  const nights=rowsOf("goodnight");
  return `<div class="pair-week-head">
    ${doBtn("pairWeek","前七天","chevron-left","icon","1")}
    <label class="pair-picker">${selected.slice(0,4)} 年 ${+selected.slice(5,7)} 月 ${+selected.slice(8)} 日 ${icon("chevron-down")}
      <input id="pairDayPicker" type="date" aria-label="查看指定日期" min="1900-01-01" max="${todayKey()}" value="${selected}"></label>
    <button type="button" data-do="pairWeek" data-value="-1" class="icon" aria-label="后七天" ${!week?"disabled":""}>${icon("chevron-right")}</button>
    </div>
    <div class="pair-week">${Array.from({length:7},(_,i)=>{
      const day=addDays(first,i),count=stats.counts.get(day)?.size||0;
      const night=nights.some(r=>r.day===day);
      return `<button type="button" data-do="pairDate" data-value="${day}" ${day<"1900-01-01"?"disabled":""} aria-pressed="${day===selected}" data-count="${count}"
        aria-label="${day}，${count} 人打卡${night?"，有晚安留言":""}">
        <span>${day===todayKey()?"今天":"周"+dayName(day)}</span><b>${+day.slice(8)}</b>
        <span class="pair-stamps">${icon("heart")}${night?icon("moon"):""}</span></button>`;
    }).join("")}</div>`;
}
function companionDaily(stats,selected) {
  const me=companionEntry("checkin",state.user.id,selected),today=selected===todayKey();
  const checked=companionNames().filter(p=>companionEntry("checkin",p.id,selected)).length;
  const night=companionEntry("goodnight",state.user.id),received=companionEntry("goodnight",partner().id);
  const write=today&&!night;
  return `<section class="pair-daily"><header><h2>双人打卡</h2>${today?doBtn("pairCheck",me?"改留言":"今天打卡",me?"pencil":"check",me?"link":"primary"):doBtn("pairDate","回到今天","calendar-days","link",todayKey())}</header>
    <div class="pair-totals"><p class="pair-summary"><span>${["还没打卡","一人已打卡","两人已打卡"][checked]}</span> · 连续 <b>${stats.streak}</b> 天 · 累计 <b>${stats.total}</b> 天</p>
      ${doBtn(write?"pairNight":"seeNight",write?received?"回晚安":"写晚安":"看晚安","moon","link")}</div>
    ${companionDays(stats,selected)}
    <div class="pair-log">${companionNames().map(p=>{
      const entry=companionEntry("checkin",p.id,selected);
      return `<article>${avatar(p)}<div><b>${nameOf(p.id)}</b>${entry?`<small>${companionClock(entry.created)} 打卡</small>`:""}
        <p>${entry?esc(entry.note)||"来过啦。":today?"今天还没打卡":"当天未打卡"}</p></div>
        ${entry?icon("circle-check"):""}</article>`;
    }).join("")}</div></section>`;
}
function companionNights(selected) {
  const mine=companionEntry("goodnight",state.user.id,selected);
  const other=companionEntry("goodnight",partner().id,selected);
  const today=selected===todayKey();
  const notes=[mine,other].filter(Boolean).sort((a,b)=>a.created-b.created);
  return `<section class="pair-nights">
    <header><h2>${icon("moon-star")}${today?"睡前晚安":dayLabel(selected)+" 的晚安"}</h2>
      ${today&&mine?doBtn("pairNight","改写","pencil","link"):""}</header>
    ${notes.length?notes.map(r=>`<article><div>${nameOf(r.author)}<time>${companionClock(r.created)}</time></div>
      <p>${esc(r.note)}</p></article>`).join(""):
      `<div class="night-empty">${icon("mail")}<p>${today?"睡前，留一句明早醒来也能读到的话。":"这一天没有留下晚安。"}</p></div>`}
    ${today&&!mine?doBtn("pairNight",other?"回一句晚安":"写一句晚安","pen-line","outline"):""}
    ${notes.length===2?`<p class="night-postmark">${icon("sparkles")} 已互道晚安</p>`:""}</section>`;
}
function companionHistory(selected) {
  const rows=rowsOf("focus").filter(r=>r.started&&stampDay(r.started)===selected);
  if (!rows.length) return "";
  return `<section class="pair-history"><h2>这一天的陪伴</h2>${rows.map(r=>{
    const phase=companionPhase(r),active=phase==="active";
    const time=active?"进行中":phase==="ended"?"提前结束":"计时完成";
    return `<div><b>${esc(r.activity)}</b><span>${companionClock(r.started)} – ${stampDay(r.ends)===selected?"":"次日 "}${companionClock(r.ends)}</span><small>${time}</small></div>`;
  }).join("")}<p>记录双方约定的计时，离开网页后仍会继续。</p></section>`;
}
function companionPage() {
  const signal=companionSignal(state.user.id),visible=state.user.appearance.visible;
  const stats=companionRules.checkins(state.together.rows,todayKey());
  const selected=companionView.day||todayKey();
  const star=incoming().find(r=>r.effect==="star");
  return `<section class="companion"><header class="pair-heading">${goPage("life","生活","desk-back","arrow-left")}<h1>陪伴时光</h1><div>
    ${goPage("kiss","想念往来","link","heart")}${doBtn("pairStatus",signal?signal.signal:visible?"我的状态":"已隐身",visible?"radio":"eye-off","outline")}</div></header>
    ${companionStage()}
    ${star?`<section class="pair-star">${icon("star")}<span>${nameOf(star.author)} 给你摘了一颗星星</span>
      ${doBtn("hug","回应","heart","link",star.id)}</section>`:""}
    <div class="pair-spread" tabindex="-1">${companionDaily(stats,selected)}<aside>${companionNights(selected)}${companionHistory(selected)}</aside></div>
    <p class="pair-zone">按北京时间记录。点日期可以回看打卡、晚安和陪伴计时。</p></section>`;
}
function mountCompanion() {
  clearTimeout(companionView.expiry);
  clearTimeout(companionView.tick);
  const row=companionSession(),phase=companionPhase(row);
  const until=phase==="active"?row.ends:phase==="waiting"?row.expires:0;
  const now=companionTime();
  const deadlines=[until,...rowsOf("availability").map(r=>r.expires)].filter(t=>t>now);
  if (deadlines.length&&["home","companion","inbox"].includes(tab)) {
    const scope=state.space.id;
    companionView.expiry=setTimeout(()=>{
      if (state?.space?.id===scope&&["home","companion","inbox"].includes(tab)) {
        renderCommunity();
        renderBook();
      }
    },Math.max(50,Math.min(...deadlines)-now+30));
  }
  if (tab!=="companion") return;
  animateTouch();
  const clock=$("pairClock");
  if (clock&&until) {
    const tick=()=>{
      if (!clock.isConnected||!state?.space) return;
      const left=until-companionTime();
      if (left<=0) {
        renderCommunity();
        return renderBook();
      }
      clock.textContent=companionRemaining(left);
      companionView.tick=setTimeout(tick,(left%1000||1000)+2);
    };
    tick();
  }
  const picker=$("pairDayPicker");
  picker.onchange=()=>{if (picker.value&&picker.validity.valid) extraActions.pairDate(picker.value);};
  const latest=rowsOf("kiss").find(r=>r.effect==="star");
  if (latest&&companionView.star!==latest.id&&!journalUI.newPage&&now-latest.created<20000) {
    if (motionEnabled()) $("companionSky").classList.add("star-flight");
    toast(isMe(latest)?"星星送出去了。":partner().name+" 送来一颗星星。");
  }
  companionView.star=latest?.id||null;
}
function pairEditor(title,fields,button,save) {
  openEditor(title,fields,button,save);
  $("modal").dataset.kind="companion";
}
function editPairNote(kind) {
  const night=kind==="goodnight",day=todayKey(),old=companionEntry(kind,state.user.id);
  pairEditor(night?"睡前晚安":"今天的打卡",`<label>${night?"给对方留一句晚安":"此刻想分享的事（选填）"}
    <textarea name="note" rows="4" maxlength="${night?180:80}" ${night?"required":""}
      placeholder="${night?"晚安，明天醒来再聊。":"比如，今天在路边看到第一朵桂花。"}">${esc(old?.note||"")}</textarea></label>
    ${night?`<div class="night-prompts">${["晚安，今天也辛苦了。","好梦，明天见。","月亮替我抱抱你。"].map(s=>doBtn("nightText",s,"","link",s)).join("")}</div>`:""}
    <p class="sub">只有你们两个人能看到。当天可以改写，日期按北京时间计算。</p>`,
    old?"保存修改":night?"送出晚安":"打卡",async data=>{
      await saveTogether(kind,{...data,day,...(old?{id:old.id,rev:old.rev}:{})});
      toast(old?"已经改好了。":night?"晚安已经送出。":"今天打过卡啦。");
    });
}
Object.assign(extraPages,{companion:companionPage});
Object.assign(extraActions,{
  pairLog:()=>{
    const panel=document.querySelector(".pair-spread");
    panel.focus({preventScroll:true});
    panel.scrollIntoView({block:"start",behavior:motionEnabled()?"smooth":"instant"});
  },
  pairDate:day=>{
    if (day<"1900-01-01"||day>todayKey()) return;
    companionView.day=day===todayKey()?"":day;
    renderBook();
    if (motionEnabled()) enterPage([document.querySelector(".pair-log"),document.querySelector(".pair-nights")],5);
  },
  pairWeek:value=>extraActions.pairDate(addDays(todayKey(),-7*(companionWeek()+Number(value)))),
  pairCheck:()=>editPairNote("checkin"),
  pairNight:()=>editPairNote("goodnight"),
  seeNight:()=>document.querySelector(".pair-nights").scrollIntoView({block:"center",behavior:motionEnabled()?"smooth":"instant"}),
  nightText:value=>{
    const field=$("editor").elements.note;
    if (field.value.length-(field.selectionEnd-field.selectionStart)+value.length>field.maxLength) throw new Error("晚安最多写 180 个字。");
    field.setRangeText(value,field.selectionStart,field.selectionEnd,"end");
    field.focus();
  },
  pairStatus:()=>{
    if (!state.user.appearance.visible)
      return pairEditor("已隐藏在线状态",`<p class="sub">开启后，对方可以看到你在线。临时状态也会对对方可见。</p>`,
        "显示我的在线状态",()=>change("appearance","PATCH",{visible:true}));
    const old=companionSignal(state.user.id);
    pairEditor("我的状态",selectBox("signal","告诉对方我现在",[["","不附加状态"],...companionRules.signals],old?.signal)+
      `<p class="sub">临时状态会显示两小时，${old?"当前状态到 "+companionClock(old.expires)+"（北京时间）。":"可以随时清除。"}隐藏在线状态会同时清除这句话。</p>
      ${doBtn("hidePairPresence","隐藏我的在线状态","eye-off","link")}`,
      "保存状态",data=>saveTogether("availability",{...data,token:old?.token||""}));
  },
  hidePairPresence:async()=>{
    await change("appearance","PATCH",{visible:false});
    $("modal").close();
  },
  sendStar:()=>saveTogether("kiss",{effect:"star"}),
  inviteFocus:()=>pairEditor("邀请陪伴",selectBox("activity","一起做什么",companionRules.activities)+
    selectBox("minutes","多长时间",companionRules.lengths.map(n=>[String(n),n+" 分钟"]),"25")+
    `<p class="sub">邀请 10 分钟内有效。对方接受后同步计时，离开页面也会继续。你们随时可以提前结束。</p>`,
    "发送邀请",data=>saveTogether("focus",{...data,minutes:+data.minutes,action:"invite"})),
  focusAction:action=>{
    const row=companionSession();
    if (action==="end"&&!confirm("确定提前结束这次陪伴？双方的计时会一起停止。")) return;
    return saveTogether("focus",{action,id:row.id,rev:row.rev});
  }
});
