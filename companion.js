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

// Two cats and a seaside town. The sky and the lamps change with the shared rituals.
function companionScene() {
  const windows=(x,y,w,h,columns,rows)=>Array.from({length:columns*rows},(_,i)=>{
    const col=i%columns,line=Math.floor(i/columns);
    return `<rect x="${x+5+col*(w-6)/columns}" y="${y+5+line*(h-5)/rows}" width="3.4" height="5.5" rx=".6"
      fill="${(i*11+x+y)%7<3?"#ffcf8e":"#9ba8c5"}" opacity="${(i*3+x)%6<2?.2:.9}"/>`;
  }).join("");
  const town=Array.from({length:26},(_,i)=>{
    const x=i*32-10,w=26+i*11%12,h=18+i*19%31+Math.floor(Math.abs(i-12)*2),y=264-h;
    return `<g><path d="M${x} 265V${y}l${w/2} -9 ${w/2} 9V265Z" fill="${["#37344f","#484563","#242f4d"][i%3]}"/>
      ${windows(x,y,w,h,3,Math.floor(h/13))}</g>`;
  }).join("");
  const stars=Array.from({length:66},(_,i)=>{
    const x=(i*173+29)%800,y=(i*i*71+23*i+25)%155;
    if (Math.hypot(x-455,y-78)<42) return "";
    return i%8?`<circle cx="${x}" cy="${y}" r="${i%4===1?1.45:.85}" opacity="${.34+(i%6)*.1}"/>`:
      `<path class="sea-twinkle" transform="translate(${x},${y})" d="M0 -6Q.8 0 4.5 0Q.8 .2 0 6Q-.8 .2 -4.5 0Q-.8 0 0 -6"/>`;
  }).join("");
  return `<svg class="companion-scene" viewBox="0 0 800 350" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="lunarHalo"><stop stop-color="#fff7d4" stop-opacity=".53"/><stop offset="1" stop-color="#ffdca1" stop-opacity="0"/></radialGradient>
      <linearGradient id="tide" x2="0" y2="1"><stop stop-color="var(--sea-light)"/><stop offset="1" stop-color="var(--sea-dark)"/></linearGradient>
      <linearGradient id="ginger" x2=".25" y2="1"><stop stop-color="#ffe7ad"/><stop offset="1" stop-color="#c27a4f"/></linearGradient>
      <linearGradient id="inkCat" x2=".2" y2="1"><stop stop-color="#72708a"/><stop offset=".56" stop-color="#343959"/><stop offset="1" stop-color="#1c2038"/></linearGradient>
      <linearGradient id="meteorTrail"><stop stop-color="#ffe1b2" stop-opacity="0"/><stop offset="1" stop-color="#ffe1b2"/></linearGradient>
    </defs>
    <g fill="#fff7d5">${stars}</g>
    <g transform="translate(-77 0)">
      <circle cx="532" cy="78" r="106" fill="url(#lunarHalo)"/>
      <circle cx="532" cy="78" r="32" fill="#fff4cd"/>
      <path d="M525 50Q500 73 522 100Q511 99 505 89Q492 65 525 50" fill="#ffdba0" opacity=".52"/>
    </g>
    <g fill="#f7d7c9" opacity=".4" class="sea-clouds">
      <path d="M90 114q21-3 46-3q6-7 25-5q18-22 49-5q25-3 37 6l56 7Z"/>
      <path d="M459 107q24-5 60-3q9-8 25-5q17-14 35-3q29-2 35 5q33-2 72 6Z"/>
      <path d="M630 135l39-3q14-8 33-6q28-18 51-3l47 12Z"/>
    </g>
    <path d="M0 193L92 148 165 169 221 144 259 161 289 155 360 179 431 168 459 180 544 187 616 160 642 163 757 123 800 129V229H0Z" fill="var(--ridge)"/>
    <path d="M0 186Q102 148 184 172T343 183L437 201 594 200Q665 187 708 161T800 165V226H0Z" fill="#3d4364" opacity=".76"/>
    <path d="M0 194H800V287H0Z" fill="url(#tide)"/>
    <g class="sea-ripples" fill="none" stroke="#ffe3b3" stroke-linecap="round">
      <path d="M514 195h41m-34 4h22m-37 4h29m4 0h19m-34 4h25m-53 4h39m7 0h20m-35 5h21m-35 5h21m9 0h22m-67 8h36m9 0h40m-65 7h26m15 9h19m-70 0h24" stroke-width="2.2"/>
      <path d="M360 202h33m-75 10h46m53 2h8m232-10h21m-39 3h7m-74-6h29m-6 14h18m-334 5h35" opacity=".7"/>
    </g>
    <g class="sea-boat"><path d="M389 210h33l-6 5h-21Z" fill="#2c354f"/><path d="M404 208v-25l-12 25Zm2-20v20h12Z" fill="#fff2d4"/></g>
    <path d="M0 218q113-43 194-23t113 40l-307 23Zm800-39q-95 8-167 43l167 9Z" fill="#303551"/>
    <g fill="#ffd597">${Array.from({length:43},(_,i)=>`<circle cx="${i<21?i*13:660+(i-21)*7}" cy="${i<21?206+i*5%8:218-(i-21)*1.1+i*13%5}" r="1.4"/>`).join("")}</g>
    ${town}
    <path d="M0 267Q252 250 462 258T800 250V350H0Z" fill="#24243c"/>
    <path d="M0 302L800 264V350H0Z" fill="#121931"/>
    <path d="M0 281L800 251V267L0 304Z" fill="#49445e"/>
    <path d="M0 281L800 251V255L0 286Z" fill="#978193"/>
    <path d="M0 293L800 260" stroke="#251f3d" stroke-width="3"/>
    <g transform="translate(545 254) rotate(-2)">
      <ellipse cx="0" cy="8" rx="97" ry="8" fill="#101525" opacity=".6"/>
      <path d="M-47 1C-119 4-55 60-118 65" fill="none" stroke="#c27a4f" stroke-linecap="round" stroke-width="13"/>
      <path d="M-112 65l-9 .4" stroke="#ffe7bb" stroke-width="13" stroke-linecap="round"/>
      <path d="M37 0C110 2 59 59 126 54" fill="none" stroke="#222841" stroke-width="14" stroke-linecap="round"/>
      <g class="sea-cat amber"><path fill="url(#ginger)" stroke="#ffd69d" stroke-width="1.1"
        d="M-60 3Q-73-12-51-54Q-69-64-59-85L-60-102Q-47-98-42-91Q-35-94-22-90L-10-100Q-6-90-8-82Q3-61-17-51Q-1-26-2-3Q-17 13-60 3Z"/>
        <path d="M-59-81q19 2 11 6l-14 2m1 6q13-3 13 1l-9 6m11-30q2 20 6 15l2-16m8 1q-1 16 2 14l5-13m-36 54q27 0 11 6l-15 2m0 9q24-1 16 4l-17 2" fill="#b7704e"/>
        <path d="M-13-57q-16 14-39 5" stroke="#a34842" stroke-width="4" fill="none"/></g>
      <g class="sea-cat charcoal"><path fill="url(#inkCat)" stroke="#c8afad" stroke-width="1.2"
        d="M-1 3Q-12-14 10-60Q-13-66-6-93L-9-112Q3-108 11-100Q27-105 37-101L52-115L54-90Q63-66 40-58Q64-21 53 3Q26 13-1 3Z"/>
        <path d="M46-95l5-9 1 14M-4-100l10 5-8 3" fill="#faa68d"/>
        <path d="M23-101q-7 20-2 16l7-16m17 22q-12-1-3 5l10 2M3-28q26 5 9 8l-14 1" fill="#242744"/>
        <path d="M6-62q17 10 37 1" stroke="#dfae5e" stroke-width="4" fill="none"/></g>
      <path class="cat-heart" d="M-3-126C-22-137-8-148-3-139C3-149 16-136-3-126Z" fill="#ffd3b0"/>
    </g>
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
      <h2>${title}</h2><p>${sub}</p><div class="sky-actions">${actions}</div>
    </div></section>`;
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
  return `<section class="companion"><header class="pair-heading"><h1>陪伴时光</h1><div>
    ${goPage("kiss","想念往来","link","heart")}${doBtn("pairStatus",signal?signal.signal:visible?"我的状态":"已隐身",visible?"radio":"eye-off","outline")}</div></header>
    ${companionStage()}
    ${star?`<section class="pair-star">${icon("star")}<span>${nameOf(star.author)} 给你摘了一颗星星</span>
      ${doBtn("hug","回应","heart","link",star.id)}</section>`:""}
    <div class="pair-spread">${companionDaily(stats,selected)}<aside>${companionNights(selected)}${companionHistory(selected)}</aside></div>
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
