"use strict";

const reportPeriod=()=>String(viewOptions[tab]||todayKey().slice(0,tab==="year"?4:7));
const reportLabel=p=>p.length===4?p+" 年":p.slice(0,4)+" 年 "+Number(p.slice(5))+" 月";
const reportIllustration=()=>state.user.theme==="ocean"?"/harbor.svg":"/bloom.svg";

// Dates on tickets and trips are already in Beijing time. Posts are stored as timestamps.
function collectReport(data,period) {
  const days=new Map(),periods=new Set(),annual=period.length===4;
  const logs=[],pictures=[],trips=[],wishes=[],meetings=[];
  const people=new Map(Object.keys(data.profiles).map(id=>[id,{logs:0,notes:0}]));
  let notes=0,kisses=0;
  function include(day) {
    if (!day) return;
    const key=day.slice(0,period.length);
    periods.add(key);
    if (key!==period) return;
    if (!days.has(day)) days.set(day,{day,logs:[],photos:[],trips:[],meetings:[],wishes:[],notes:0,kisses:0});
    return days.get(day);
  }
  for (const post of data.dailies) {
    const day=include(stampDay(post.createdAt));
    if (!day) continue;
    logs.push(post);
    day.logs.push(post);
    if (post.image) {
      day.photos.push(post);
      pictures.push(post);
    }
    people.get(post.author).logs++;
  }
  // Message bodies and attachments never enter a report.
  for (const {createdAt,author} of data.messages) {
    const day=include(stampDay(createdAt));
    if (!day) continue;
    day.notes++;
    notes++;
    people.get(author).notes++;
  }
  for (const r of data.together.rows) {
    if (r.kind==="trip") {
      const day=include(r.day);
      if (day) {day.trips.push(r);trips.push(r);}
    } else if (r.kind==="meet"&&r.status==="done") {
      const day=include(r.slot?.day);
      if (day) {day.meetings.push(r);meetings.push(r);}
    } else if (r.kind==="kiss") {
      const day=include(stampDay(r.created));
      if (day) {day.kisses++;kisses++;}
    }
  }
  for (const w of data.wishes) {
    if (!w.completed||!w.finished) continue;
    const day=include(stampDay(w.finished));
    if (day) {day.wishes.push(w);wishes.push(w);}
  }
  const dates=[...days.keys()].sort();
  let peak=null;
  const months=Array.from({length:12},(_,i)=>({key:period.slice(0,4)+"-"+pad(i+1),count:0}));
  for (const key of dates) {
    const day=days.get(key);
    day.count=day.logs.length+day.notes+day.meetings.length+day.trips.length+day.wishes.length+day.kisses;
    if (!peak||day.count>=peak.count) peak=day;
    const month=months[Number(key.slice(5,7))-1];
    month.count++;
    if (day.photos.length) month.image=day.photos[0].image;
  }
  const cities=new Set(trips.map(r=>r.title)).size;
  const stats=[[logs.length,"篇日常"],[pictures.length,"张照片"],[notes,"条留言与回答"],
    [wishes.length,"个心愿实现"],[kisses,"次想念"],[cities,"座城市"]];
  const edition=data.together.rows.find(r=>annual?r.kind==="edition"&&r.year===Number(period):
    r.kind==="chapter"&&r.year===Number(period.slice(0,4))&&r.month===Number(period.slice(5)));
  const featured=pictures.find(p=>p.id===(annual?edition?.cover:edition?.entry))||pictures[0];
  return {period,annual,days,dates,periods,people,logs,pictures,trips,wishes,meetings,months,peak,stats,featured};
}

function reportToolbar(report) {
  const {period,annual,periods}=report,current=todayKey().slice(0,period.length);
  const options=[...new Set([period,current,...periods])].sort().reverse();
  const unit=annual?"年":"月";
  return `<header class="issue-tools no-print">
    <div><h1>${annual?"年度报告":"恋爱月报"}</h1>
      <div>${doBtn("print","打印 / 存为 PDF","printer","icon")}${doBtn("reportPoster","存为图片","image-down","primary")}</div>
    </div>
    <div><div class="issue-period">
      ${doBtn("shiftReport","上一"+unit,"chevron-left","icon",-1)}
      <label><span>${reportLabel(period)}</span>${icon("chevron-down")}
        <select id="reportPeriod" aria-label="切换${unit}份">${options.map(p=>
          `<option value="${p}" ${p===period?"selected":""}>${reportLabel(p)}</option>`).join("")}</select></label>
      ${doBtn("shiftReport","下一"+unit,"chevron-right","icon",1)}
    </div>${period!==current?doBtn("shiftReport","回到本"+unit,"rotate-ccw","link",0):
      annual?doBtn("reportBook","年度回忆册","book-heart","link",period):doBtn("reportYear","看全年","calendar-days","link",period.slice(0,4))}
    </div></header>`;
}
function reportHero(report) {
  const {period,annual,pictures,featured}=report;
  const cover=pictures.find(p=>p.id===viewOptions.reportCover?.[period])||featured;
  const line=report.days.size?`有 ${report.days.size} 天，我们留下了记录`:"还没有留下记录";
  return `<figure class="issue-hero">
    ${cover?imageButton(cover,"issue-picture"):`<img src="${reportIllustration()}" alt="海边插画">`}
    <figcaption><span>${annual?"年度报告":period.slice(0,4)+" · 恋爱月报"}</span>
      <strong>${annual?period:period.slice(5)}<small>${annual?"年":"月"}</small></strong>
      <p>${line}</p></figcaption>
    ${pictures.length>1?doBtn("reportCover","换封面","images","link no-print"):""}</figure>`;
}

function annualIndex(report) {
  return `<section class="issue-calendar"><h2>十二个月</h2>
    <div class="issue-months">${report.months.map(({key,count,image},i)=>
      `<button type="button" data-do="reportMonth" data-value="${key}" aria-label="${i+1} 月，${count} 天有记录，查看月报"
        class="${image?"illustrated":count?"written":""}">
        ${image?`<img alt="" src="${esc(image)}" loading="lazy">`:""}
        <b>${i+1}<small> 月</small></b>${count?`<span>${count} 天</span>`:""}
      </button>`).join("")}</div></section>`;
}
function reportDayDetails(day) {
  const parts=[[day.logs.length,"篇日常"],[day.notes,"条留言与回答"],[day.kisses,"次想念"],
    [day.trips.length,"段旅行"],[day.meetings.length,"次约会"],[day.wishes.length,"个心愿实现"]];
  const title=day.logs.find(r=>r.content)?.content||day.meetings[0]?.title||day.trips[0]?.title||day.wishes[0]?.content;
  const canOpen=day.logs.length||day.meetings.length||day.trips.length;
  return `<div class="issue-day-copy"><b>${dayLabel(day.day)}</b>
    <p>${parts.filter(([n])=>n).map(([n,label])=>n+" "+label).join(" · ")}</p>${title?`<q>${esc(title)}</q>`:""}</div>
    ${canOpen?doBtn("reportRecall","回看当天","arrow-up-right","link",day.day):""}`;
}
function monthlyIndex(report) {
  const {period,peak,days}=report;
  const first=new Date(period+"-01T00:00:00Z");
  const offset=(first.getUTCDay()+6)%7;
  const total=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  const selected=days.get(viewOptions.reportDay)||peak;
  return `<section class="issue-calendar">
    <h2>有记录的日子</h2>
    <div class="issue-days" role="group" aria-label="选择有记录的日期">
      ${Array.from("一二三四五六日",s=>`<span>${s}</span>`).join("")}${"<i></i>".repeat(offset)}
      ${Array.from({length:total},(_,i)=>{
        const day=period+"-"+pad(i+1),entry=days.get(day),image=entry?.photos[0]?.image;
        return entry?`<button data-do="selectReportDay" data-value="${day}" aria-pressed="${selected.day===day}"
          aria-label="${dayLabel(day)}，${entry.count} 条记录" class="${image?"illustrated":"written"}">
          ${image?`<img src="${esc(image)}" loading="lazy" alt="">`:""}<span>${i+1}</span></button>`:`<span>${i+1}</span>`;
      }).join("")}
    </div>
    <div class="issue-entry no-print" id="reportDay" aria-live="polite">${reportDayDetails(selected)}</div>
  </section>`;
}

function reportHighlights(report) {
  const {logs,meetings,trips,wishes}=report;
  const events=[
    ...meetings.map(r=>[r.slot.day,"约会",r.title]),
    ...trips.map(r=>[r.day,"旅行",r.title]),
    ...wishes.map(w=>[stampDay(w.finished),"心愿",w.content])
  ].sort((a,b)=>b[0].localeCompare(a[0])).slice(0,6);
  const people=[...report.people].map(([id,count])=>`<div class="issue-person">${avatar(state.profiles[id])}
    <span><b>${nameOf(id)}</b><small>${count.logs} 篇日常 · ${count.notes} 条留言与回答</small></span></div>`).join("");
  return `<div class="issue-after">
    <section><h2>两个人的笔迹</h2>${people}</section>
    ${events.length?`<section><h2>一起做过的事</h2>${events.map(([day,label,title])=>`<p class="issue-event">
      <time>${day.slice(5).replace("-"," / ")}</time><span>${label}</span><b>${esc(title)}</b></p>`).join("")}</section>`:""}
    ${logs.length?`<section><h2>${logs.length===1?"那天写下的":"第一篇与最近一篇"}</h2>
      ${[...new Set([logs.at(-1),logs[0]])].map(p=>`<blockquote><p>${esc(p.content||"留了一张照片")}</p>
        <small>${nameOf(p.author)}　${stampDay(p.createdAt).replaceAll("-",".")}</small></blockquote>`).join("")}</section>`:""}
  </div>`;
}
function reportPage() {
  const r=collectReport(state,reportPeriod());
  const {period,annual,peak,stats}=r;
  const nearest=[...r.periods].sort().reverse();
  const suggested=nearest.find(p=>p<period)||nearest.at(-1);
  return `<div class="issue">${reportToolbar(r)}
    <div id="printView" class="issue-content">
      <div class="issue-spread">
        <section>${reportHero(r)}
        ${peak?`<div class="issue-summary"><h2>${dayLabel(peak.day)}，最热闹的一天</h2><p>这一天留下了 ${peak.count} 条记录。</p></div>
          <dl class="issue-stats">${stats.map(([n,label])=>`<div><dt>${label}</dt><dd>${n}</dd></div>`).join("")}</dl>`:""}
        </section>
        ${peak?(annual?annualIndex(r):monthlyIndex(r)):`<section class="issue-blank"><h2>这一页，留给我们</h2>
          <p>日常、留言、旅行和完成的约会，都会出现在这里。</p>
          <div class="no-print">${suggested?doBtn("changeReport","去看 "+reportLabel(suggested),"history","outline",suggested):action("post","写今天的日常","feather","primary")}</div>
        </section>`}
      </div>
      ${peak?reportHighlights(r):""}
    </div>
    <footer class="issue-bottom no-print">
      ${annual?doBtn("reportMonth","查看月报","calendar-days","link",r.dates.at(-1)?.slice(0,7)||period+"-01"):
        doBtn("reportYear","查看年报","calendar-days","link",period.slice(0,4))}
      ${doBtn("reportBook","翻开年度回忆册","book-heart","link",period.slice(0,4))}
      ${doBtn("print","打印 / 存为 PDF","printer","link")}
    </footer></div>`;
}

function mountReport() {
  $("reportPeriod").onchange=e=>changeReport(e.target.value);
}
function changeReport(period) {
  viewOptions[tab]=period;
  delete viewOptions.reportDay;
  renderBook();
  enterPage([$("printView")],8);
}
function shiftReport(step) {
  const period=reportPeriod();
  if (+step===0) return changeReport(todayKey().slice(0,period.length));
  const date=new Date(period+(period.length===4?"-01-01":"-01")+"T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth()+Number(step)*(period.length===4?12:1));
  if (date.getUTCFullYear()<1900||date.getUTCFullYear()>9999) return;
  changeReport(date.toISOString().slice(0,period.length));
}
function selectReportDay(day,button) {
  const entry=collectReport(state,reportPeriod()).days.get(day);
  if (!entry) return;
  viewOptions.reportDay=day;
  for (const b of document.querySelectorAll(".issue-days button")) b.setAttribute("aria-pressed",String(b===button));
  const node=$("reportDay");
  node.innerHTML=reportDayDetails(entry);
  icons();
  enterPage([node],5);
  const nav=$("nav").getBoundingClientRect(),bottom=nav.top>innerHeight/2?nav.top:innerHeight;
  if (node.getBoundingClientRect().bottom>bottom) node.scrollIntoView({block:"nearest",behavior:motionEnabled()?"smooth":"instant"});
}
function reportCover() {
  const r=collectReport(state,reportPeriod());
  const chosen=r.pictures.find(p=>p.id===viewOptions.reportCover?.[r.period])||r.featured;
  if (!chosen) return;
  albumEditor("选择画报封面",`<p class="sub">只在当前标签页预览，刷新后恢复。不会更改两个人的年度回忆册。</p>
    ${selectionGrid(r.pictures,true,chosen.id)}`,"用这张照片",({picked})=>{
    (viewOptions.reportCover??={})[r.period]=picked;
    renderBook();
    enterPage([document.querySelector(".issue-hero")],4);
  });
}

function paintReportPoster(canvas,report,img,names) {
  const ctx=canvas.getContext("2d"),style=getComputedStyle(document.body);
  const ink=style.getPropertyValue("--ink"),accent=style.getPropertyValue("--accent");
  const {period,annual,days,stats}=report;
  function type(text,x,y,size,color,serif=false,weight=500,maxWidth=1040) {
    ctx.fillStyle=color;
    ctx.font=weight+" "+size+"px "+(serif?'Georgia,"Songti SC",serif':'"PingFang SC","Microsoft YaHei",sans-serif');
    ctx.fillText(text,x,y,maxWidth);
  }
  ctx.fillStyle=style.getPropertyValue("--bg");
  ctx.fillRect(0,0,1200,1600);
  const scale=Math.max(1080/img.naturalWidth,840/img.naturalHeight);
  const width=img.naturalWidth*scale,height=img.naturalHeight*scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(60,180,1080,840);
  ctx.clip();
  ctx.drawImage(img,600-width/2,600-height/2,width,height);
  ctx.restore();
  type(annual?"年度报告":"恋爱月报",60,124,78,ink,true,600);
  ctx.textAlign="right";
  type(period.replace("-"," / "),1140,121,64,accent,true);
  ctx.textAlign="left";
  type(names||"相遇 · 两个人的手记",62,1092,38,accent,false,500);
  type(days.size?`有 ${days.size} 天，我们留下了记录`:"留给我们的这一页",60,1210,76,ink,true,600);
  ctx.fillStyle=accent;
  ctx.fillRect(60,1270,1080,3);
  for (const [i,index] of [0,1,2,4].entries()) {
    const x=60+i*273;
    type(String(stats[index][0]),x,1400,88,ink,true,500,240);
    type(stats[index][1],x,1478,34,ink);
  }
  ctx.fillStyle=accent;
  ctx.fillRect(60,1540,1080,2);
}
function reportPoster() {
  const report=collectReport(state,reportPeriod());
  const photo=report.pictures.find(p=>p.id===viewOptions.reportCover?.[report.period])||report.featured;
  const art=reportIllustration();
  const pair=state.user.name+"  &  "+partner().name;
  let ready=false,source="",generation=0;
  openEditor("保存这期画报",`<div class="poster-options">
      <canvas id="reportPreview" width="1200" height="1600" role="img" aria-label="画报预览"></canvas>
      ${photo?'<label><input id="posterArt" type="checkbox">用海边插画替换照片</label>':""}
      <label><input id="posterNames" type="checkbox">印上双方昵称</label>
      <p class="sub">只在本机生成，包含所选封面和统计数字。请预览后再保存。</p></div>`,"保存 PNG",async()=>{
    if (!ready) throw new Error("请等待预览加载完成。");
    const current=source,version=generation;
    const next=await api("state");
    if (!canvas.isConnected||!$("modal").open||!ready||version!==generation) throw new Error("请确认新的预览后再保存。");
    if (!next.space||next.space.id!==state.space?.id||next.user.id!==state.user.id||
        (current!==art&&!next.dailies.some(p=>p.id===photo.id&&p.image===current))) {
      throw new Error("这张照片或空间已变化，请关闭预览后重试。");
    }
    const link=document.createElement("a");
    link.download="相遇-"+report.period+".png";
    link.href=canvas.toDataURL("image/png");
    link.click();
  });
  $("modal").dataset.kind="collection";
  const canvas=$("reportPreview");
  async function preview() {
    const version=++generation;
    const src=$("posterArt")?.checked||!photo?art:photo.image;
    ready=false;
    canvas.hidden=true;
    $("modalError").textContent="";
    const img=new Image();
    img.src=src;
    try {
      await img.decode();
      if (version!==generation||!canvas.isConnected) return;
      paintReportPoster(canvas,report,img,$("posterNames").checked?pair:"");
      source=src;
      canvas.hidden=false;
      ready=true;
    } catch {
      if (version===generation&&canvas.isConnected) $("modalError").textContent="封面加载失败，请切换插画或重新打开预览。";
    }
  }
  canvas.parentElement.onchange=preview;
  preview();
}
Object.assign(extraPages,{review:reportPage,year:reportPage});
Object.assign(extraActions,{
  shiftReport,changeReport,selectReportDay,reportCover,reportPoster,
  reportMonth:period=>{viewOptions.review=period;delete viewOptions.reportDay;navigate("review");},
  reportYear:year=>{viewOptions.year=year;navigate("year");},
  reportBook:year=>{viewOptions.year=year;bookLeaf=0;navigate("yearbook");},
  reportRecall:day=>{
    resetRecall();
    recallView.day=day;
    pushPlanRoute(pagePath("recall"));
    navigate("recall",true);
  }
});
