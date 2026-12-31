"use strict";

const activeDate=t=>t.status==="pending"||t.status==="accepted";
const needsDateReply=t=>activeDate(t)&&t.offer&&t.offer.by!==state.user.id;
const dateSlot=t=>t.offer||t.slot;
const dateNo=t=>t.id.slice(0,8).toUpperCase();
const dateById=id=>rowsOf("meet").find(t=>t.id===id);
const dateLabel=s=>`${s.day}　${s.time}`;
const dateStamp=s=>`${s.day.replaceAll("-",".")}　周${"日一二三四五六"[new Date(s.day).getUTCDay()]}`;
function wishInviteButton(item) {
  const ticket=rowsOf("meet").find(t=>t.wish===item.id&&activeDate(t));
  return ticket?doBtn("openDate","查看约会","ticket","link",ticket.id):doBtn("inviteWish","邀约","tickets","link",item.id);
}
function dateStatus(t) {
  if (!activeDate(t)) return {cancelled:"已取消",done:"已赴约",declined:"未成行"}[t.status];
  if (!t.offer) return Date.now()<t.slot.start?"已约好":"等待留念";
  if (t.offer.start<=Date.now()) return "提议已过期";
  if (needsDateReply(t)) return t.slot?"收到改期请求":"等你答复";
  return t.slot?"改期待确认":"等待对方";
}
function dateCountdown(s) {
  const minutes=Math.ceil((s.start-Date.now())/60000);
  if (minutes<=0) return "已到约定时间";
  return "距见面 "+[Math.floor(minutes/1440)+" 天",Math.floor(minutes%1440/60)+" 小时",minutes%60+" 分钟"]
    .filter(part=>part[0]!=="0").join(" ");
}
function dateTicket(t) {
  const s=dateSlot(t),live=activeDate(t);
  const conflict=t.slot&&t.offer;
  const waiting=live&&t.offer;
  const done=t.status==="done";
  const passengers=[state.profiles[t.author],...Object.values(state.profiles).filter(p=>p.id!==t.author)];
  const button=(action,label,glyph,style="link")=>doBtn(action,label,glyph,style,t.id);
  const accept=needsDateReply(t)&&s.start>Date.now();
  const finish=live&&t.slot&&t.slot.start<=Date.now();
  const status=dateStatus(t);
  return `<article class="rail-ticket ${done?"stamped":""}" data-ticket="${t.id}">
    <div class="rail-main">
      <div class="rail-band"><b>${icon("train-front")} 相遇特快</b><span>双人同行　/　02</span></div>
      <img class="rail-art" src="/shore-summer.webp" alt="">
      <div class="rail-content">
        <div class="rail-people">${passengers.map(p=>`<span>${avatar(p)}${esc(p.name)}</span>`).join(icon("heart"))}</div>
        <h2>${esc(t.title)}</h2>
        <p>${icon("map-pin")}${esc(s.place)}</p>
        ${t.note?`<blockquote>${esc(t.note)}</blockquote>`:""}
        ${conflict?`<div class="rail-change"><b>${nameOf(s.by)} 提议改期</b>。确认前仍按原约定见面。<br>原约定　${dateLabel(t.slot)} · ${esc(t.slot.place)}</div>`:""}
      </div>
    </div>
    <div class="rail-stub">
      <div class="rail-stamp">${icon(done?"check":"ticket")} ${status}</div>
      <div><small>${conflict?"新提议":"约会时间"} · 北京时间</small><b>${s.time}</b>
      <strong>${dateStamp(s)}</strong></div>
      <div class="rail-code" aria-hidden="true"></div><small>NO. ${dateNo(t)}</small>
    </div>
    <div class="rail-actions">
      ${live&&!waiting?`<span data-countdown="${t.slot.start}">${dateCountdown(t.slot)}</span>`:""}
      ${accept?button("acceptDate",conflict?"同意改期":"确认赴约","check","primary"):""}
      ${finish?button("finishDate","完成约会","circle-check",accept?"soft":"primary"):""}
      ${live?button("proposeDate",t.slot?"提议改期":"换个时间或地点","calendar-clock","outline"):""}
      ${waiting?button("passDate",needsDateReply(t)?(t.slot?"保留原约定":"这次不去"):(t.slot?"撤回改期":"撤回邀请")):""}
      ${live&&t.slot?button("calendarDate","看日历","calendar-days")+button("cancelDate","取消约会"):""}
      ${done?button("noteDate",rowsOf("meetnote").some(n=>n.ticket===t.id&&isMe(n))?"修改我的回忆":"写下回忆","pen-line","primary")+button("saveDate","保存纪念票","download","outline"):""}
      ${!live&&!done?button("againDate","再约一次","calendar-plus","outline"):""}
      ${t.item?doBtn("openLittle",done?"回看这件事":"查看这件事","book-heart","link",t.item):""}
    </div>${done?duetLinks("meet:"+t.id):""}</article>`;
}
function dateNotes(t) {
  const notes=rowsOf("meetnote").filter(n=>n.ticket===t.id);
  return `<div class="duo-grid">${[state.user,partner()].map(p=>{
    const n=notes.find(row=>row.author===p.id);
    const post=n&&photos().find(r=>r.id===n.photo);
    return panel(`${esc(p.name)} 的回忆`,n?`${post?imageButton(post):""}<p class="rail-memo">${esc(n.content)}</p>`:
      `<p class="sub">${p===state.user?"写下那天最想记住的一刻。":"等对方来写这一页。"}</p>`);
  }).join("")}</div>`;
}
function datesPage() {
  const entries=rowsOf("meet");
  const current=entries.filter(activeDate).sort((a,b)=>Number(!!needsDateReply(b))-Number(!!needsDateReply(a))||
    (a.slot||a.offer).start-(b.slot||b.offer).start);
  const past=entries.filter(t=>!activeDate(t)).sort((a,b)=>b.updated-a.updated);
  // Follow the selected ticket when the partner completes or cancels it.
  const focused=entries.find(t=>t.id===viewOptions.dateId);
  const history=focused?!activeDate(focused):viewOptions.dateHistory??(!current.length&&past.length>0);
  const list=history?past:current;
  const selected=list.find(t=>t.id===viewOptions.dateId)||list[0];
  viewOptions.dateId=selected?.id;
  const suggestions=dateIdeas().filter(q=>q.mine&&q.other).slice(0,4);
  const quick=suggestions.length?suggestions:[ideaById("books"),ideaById("picnic"),ideaById("cloud")];
  const empty=`<section class="rail-empty"><img src="/shore-summer.webp" alt=""><div>
    <small>相遇特快　·　双人同行</small>
    <h2>${history?"这里收藏走过的路":"下一站，和你见面"}</h2>
    <p>${history?"完成约会后，两个人都能在票根上写下回忆。":"选好时间和地点，给"+nameOf(partner().id)+" 发一张约会票。对方确认后，会自动记入你们的共享日历。"}</p>
    ${doBtn("inviteDay","发起约会","tickets","primary")}</div></section>`;
  return `<div class="duo-grid split rail-layout"><div class="stack">
      ${selected?dateTicket(selected):empty}
      ${selected?.status==="done"?dateNotes(selected):""}
      </div><aside class="stack">
      ${!entries.length?"":panel("我的票夹",`<div class="rail-tabs">${[["待赴约",current],["历史票根",past]].map(([label,group],i)=>
        `<button type="button" data-do="dateTab" data-value="${i}" aria-pressed="${i===Number(history)}">${label} ${group.length}</button>`).join("")}</div>
        ${list.map(t=>`<button type="button" class="rail-row" data-do="selectDate" data-value="${t.id}" aria-pressed="${t===selected}">
          <time>${dateSlot(t).day.slice(5).replace("-","/")}<small>${dateSlot(t).time}</small></time>
          <span><b>${esc(t.title)}</b><small>${dateStatus(t)}</small></span>${icon("chevron-right")}</button>`).join("")||`<p class="sub">这里还没有约会票。</p>`}`,
          doBtn("inviteDay","新邀请","plus","soft"),"rail-list")}
      ${panel(suggestions.length?"两个人都想去":"挑个点子发邀请",`<div class="rail-picks">${quick.map(q=>`<button type="button" data-do="invitePick" data-value="${q.id}">${icon(ideaIcon(q.place))}
        <span><b>${esc(q.title)}</b><small>${ideaMeta(q)}</small></span>${icon("chevron-right")}</button>`).join("")}</div>`)}
      ${panel("更多约会灵感",goPage("datebox","打开约会盲盒","link","dices")+goPage("wishes","从心愿单里挑一个","link","sparkles")+
        goPage("calendar","看共享日历","link","calendar-days"))}
      </aside></div>`;
}
function showDate(t) {
  if (!t) return toast("这张票已不可用，回到票夹查看其他约会。");
  viewOptions.dateHistory=!activeDate(t);
  viewOptions.dateId=t.id;
  if (tab!=="dates"||$("modal").open) navigate("dates");
  else {renderBook();window.scrollTo(0,0);}
}
async function updateDate(t,action,changes={}) {
  if (!t) throw new Error("这张票已不可用，请回到票夹。");
  await saveTogether("meet",{...changes,action,id:t.id,rev:t.rev});
  // Don't navigate back if the reader left the ticket while saving.
  if (tab==="dates"&&viewOptions.dateId===t.id) showDate(dateById(t.id));
}
function inviteEditor(seed={},ticket) {
  const existing=ticket&&dateSlot(ticket);
  const candidate=existing?.day||seed.day;
  const day=candidate&&candidate>=todayKey()?candidate:addDays(todayKey(),1);
  const time=existing?.time||"19:00";
  const elapsed=Date.parse(`${day}T${time}:00+08:00`)<=Date.now();
  const fixed=seed.wish||seed.item||seed.choiceId?"readonly":"";
  const details=ticket?`<b>${esc(ticket.title)}</b>`:inputBox("title","约会主题","text",seed.title||"",`required maxlength=100 ${fixed}`);
  const fields=`${details}<div class="rail-inputs">
    ${inputBox("day","约会日期","date",day,`required min="${todayKey()}"`)}
    ${inputBox("time","时间（北京）","time",elapsed?"":time)}</div>
    ${inputBox("place","见面地点或线上方式","text",existing?.place||seed.place||"",'required maxlength=60 placeholder="例如，江边书店门口"')}
    ${ticket?"":`<label>给对方留句话（可选）<textarea maxlength="180" name="note">${esc(seed.note||"")}</textarea></label>`}
    <p class="sub">${ticket?.slot?"对方同意后才会替换日历中的原约定。":"对方确认后，约会会出现在你们的共享日历中。"}</p>`;
  openEditor(ticket?"提议新时间或地点":"发一张约会票",fields,ticket?"发出提议":"发给对方",async data=>{
    if (ticket) await updateDate(ticket,"propose",data);
    else {
      const known=new Set(rowsOf("meet").map(t=>t.id));
      await saveTogether("meet",{...data,action:"invite",wish:seed.wish,item:seed.item,choiceId:seed.choiceId,choiceRev:seed.choiceRev});
      const created=rowsOf("meet").find(t=>isMe(t)&&!known.has(t.id));
      if (created) showDate(created);
    }
    toast("已送到对方的票夹。");
  });
  watchScheduleConflict(ticket?.id);
}
function finishDate(id) {
  const t=dateById(id);
  const wish=state.wishes.find(w=>w.id===t.wish&&!w.completed&&w.content===t.title);
  openEditor("完成这次约会",`<p>${esc(t.title)} · ${dateLabel(t.slot)}</p>
    <p class="sub">约会票将收入历史票根，双方都可以写下回忆。${t.offer?"未确认的改期提议将同时结束。":""}</p>
    ${wish?`<label class="consent-check"><input type="checkbox" name="completeWish">把关联的心愿标为已实现</label>`:""}
    ${t.item&&!littleByKey(t.item)?.done?`<label class="consent-check"><input type="checkbox" name="completeLittle" checked>在恋爱 100 件事里一起打勾</label>`:""}`,
    "确认完成",data=>updateDate(t,"finish",{completeWish:!!data.completeWish,completeLittle:!!data.completeLittle}));
}
function noteDate(id) {
  const note=rowsOf("meetnote").find(n=>n.ticket===id&&isMe(n));
  const options=photos().map(p=>[p.id,stampDay(p.createdAt)+" · "+state.profiles[p.author].name+" · "+(p.content.slice(0,30)||"照片")]);
  openEditor("这次见面，想记住什么？",`<label>写在票根背面<textarea name="content" maxlength="240" required>${esc(note?.content)}</textarea></label>`+
    selectBox("photo","选一张相册照片（可选）",[["","不附照片"],...options],note?.photo)+
    `<p class="sub">对方也能看到这段回忆，各自可以修改自己的内容。</p>`,"保存回忆",
    data=>saveTogether("meetnote",{...data,id}));
}
extraPages.dates=datesPage;
Object.assign(extraActions,{
  dateTab:v=>{viewOptions.dateHistory=v==="1";viewOptions.dateId="";renderBook();window.scrollTo(0,0);},
  selectDate:id=>showDate(dateById(id)),
  openDate:id=>showDate(dateById(id)),
  inviteDay:day=>inviteEditor({day}),
  inviteWish:id=>{
    const w=state.wishes.find(w=>w.id===id);
    inviteEditor({title:w.content,day:w.due,wish:w.id});
  },
  againDate:id=>{
    const t=dateById(id);
    inviteEditor({title:t.title,note:t.note,place:dateSlot(t).place,item:t.item});
  },
  proposeDate:id=>inviteEditor({},dateById(id)),
  acceptDate:async id=>{await updateDate(dateById(id),"accept");toast("约好了，已记入共享日历。");},
  passDate:id=>{
    const t=dateById(id);
    if (confirm(t.slot?"结束改期提议，保留已确认的约定？":"结束本次邀请？")) return updateDate(t,"pass");
  },
  cancelDate:id=>{
    const t=dateById(id);
    if (confirm("取消这次已确认的约会？双方的日历都会移除这条安排。")) return updateDate(t,"cancel");
  },
  calendarDate:id=>goCalendarDay(dateById(id).slot.day),
  finishDate,noteDate,
  saveDate:id=>saveTicketCard(dateById(id))
});

setInterval(()=>{
  if (tab!=="dates"||!state?.space||document.hidden||$("modal").open||$("viewer").open) return;
  const t=dateById(document.querySelector("[data-ticket]")?.dataset.ticket);
  if (!t||!activeDate(t)) return;
  const countdown=document.querySelector("[data-countdown]");
  if (countdown) countdown.textContent=dateCountdown(t.slot);
  const ready=!!(t.slot&&t.slot.start<=Date.now());
  if (ready!==!!document.querySelector('[data-do="finishDate"]')||
    document.querySelector(".rail-stamp")?.textContent.trim()!==dateStatus(t)) renderBook();
},10000);

async function saveTicketCard(t) {
  const art=new Image();
  art.src="/shore-summer.webp";
  await art.decode();
  const canvas=document.createElement("canvas");
  canvas.width=1400;canvas.height=980;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#fff8e9";ctx.fillRect(0,0,1400,980);
  ctx.fillStyle="#22495b";ctx.fillRect(0,0,1400,102);
  ctx.fillStyle="#fff8e9";ctx.font="bold 38px sans-serif";
  ctx.fillText("相遇特快　/　双人纪念票",64,65);
  ctx.textAlign="right";ctx.font="31px monospace";ctx.fillText("NO. "+dateNo(t),1330,62);
  const crop=art.naturalWidth*455/1400;
  ctx.drawImage(art,0,(art.naturalHeight-crop)*.6,art.naturalWidth,crop,0,102,1400,455);
  ctx.fillStyle="#21455a";ctx.textAlign="left";
  ctx.font="bold 62px sans-serif";
  const chars=Array.from(t.title);
  ctx.fillText(chars.slice(0,18).join("")+(chars.length>18?"…":""),64,672,1030);
  ctx.font="40px sans-serif";ctx.fillStyle="#ad5037";
  ctx.fillText([state.user.name,partner().name].join("　♡　"),64,762,960);
  ctx.save();ctx.translate(1205,710);ctx.rotate(-.18);
  ctx.beginPath();ctx.arc(0,0,107,0,2*Math.PI);
  ctx.lineWidth=6;ctx.strokeStyle="#b4533b";ctx.stroke();
  ctx.font="bold 46px serif";ctx.textAlign="center";ctx.fillText("已赴约",0,16);ctx.restore();
  ctx.beginPath();ctx.moveTo(0,847);ctx.lineTo(1400,847);
  ctx.setLineDash([12,12]);ctx.strokeStyle="#d9b9a1";ctx.lineWidth=3;ctx.stroke();
  ctx.fillStyle="#21455a";ctx.font="36px sans-serif";
  ctx.fillText(dateStamp(t.slot)+"　"+t.slot.time,64,927);
  ctx.textAlign="right";ctx.fillText("收藏我们的见面",1330,927);
  const link=document.createElement("a");
  link.download=`相遇-约会票-${t.slot.day}.png`;
  link.href=canvas.toDataURL("image/png");
  link.click();
}
