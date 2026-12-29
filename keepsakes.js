"use strict";
function pastToday() {
  return state.dailies.filter(r=>{
    const key=stampDay(r.createdAt);
    return key.slice(5)===todayKey().slice(5)&&key<todayKey();
  });
}
function milestonesPage() {
  const count=daysTogether();
  const steps=[100,365,520,1314];
  const num=steps.includes(viewOptions.step)?viewOptions.step:steps.find(n=>n>=count)||1314;
  const reached=count>=num,day=addDays(state.space.since,num-1);
  return `<div class="planner milestones">
    <header class="planner-head"><div><h1>相伴里程碑</h1><p>从 ${memoryDate(state.space.since)} 起 · 相伴 ${count} 天</p></div>
      <div>${goPage("events","纪念日","outline","calendar-heart")}</div></header>
    <div class="milestone-steps" role="group" aria-label="选择纪念日">${steps.map(n=>
      `<button data-do="step" data-value="${n}" aria-pressed="${num===n}">${n} 天</button>`).join("")}</div>
    <div class="paper stack celebration" id="printView">
      <img src="/balloons.svg" alt=""><p class="milestone-pair"><span>${nameOf(state.user.id)}</span>♡<span>${nameOf(partner().id)}</span></p>
      <h2>相伴第 <strong>${num}</strong> 天</h2><time datetime="${day}">${memoryDate(day)}</time>
      <p>${reached?({100:"一百次早安，故事才刚开始。",365:"从春到冬，四季都有你。",520:"把这一天，读作我爱你。",1314:"一生一世，从这些平常的日子里长出来。"})[num]:memoryCountdown(num-count)}</p>
      <div class="no-print">${scheduleLink(day,"看日历","calendar-days")}
        ${reached?doBtn("print","保存纪念页","download","soft"):doBtn("letterDay","写给那天的我们","mail","soft",day)}</div>
    </div></div>`;
}
function summaryPage() {
  const yearMode=tab==="year";
  const period=yearMode?String(viewOptions.year||todayKey().slice(0,4)):viewMonth();
  const inPeriod=ms=>ms&&stampDay(ms).startsWith(period);
  const logs=state.dailies.filter(r=>inPeriod(r.createdAt));
  const notes=state.messages.filter(r=>inPeriod(r.createdAt));
  const pics=logs.filter(r=>r.image);
  const trips=rowsOf("trip").filter(r=>r.day.startsWith(period));
  const wishes=state.wishes.filter(w=>w.completed&&inPeriod(w.finished));
  const stats=[
    [logs.length,"篇日常"],[pics.length,"张照片"],[notes.length,"封信与回答"],[wishes.length,"个心愿实现"],
    [rowsOf("kiss").filter(r=>inPeriod(r.created)).length,"次想念"],[new Set(trips.map(r=>r.title)).size,"座城市"]
  ];
  const countBy=Object.groupBy([...logs,...notes],r=>stampDay(r.createdAt));
  const peak=Object.entries(countBy).sort((a,b)=>b[1].length-a[1].length)[0];
  const controls=yearMode?`<div class="quick">${doBtn("yearJump","上一年","chevron-left","icon",-1)}
    <b>${period} 年</b>${doBtn("yearJump","下一年","chevron-right","icon",1)}</div>`:monthJump();
  return `<div class="stack"><div class="paper-head no-print">${controls}${doBtn("print","保存报告","download","primary")}</div>
    <div class="stack" id="printView"><header class="paper recap-cover"><p>${nameOf(state.user.id)}　♡　${nameOf(partner().id)}</p>
    <h1>${period.replace("-"," · ")}　${yearMode?"年度报告":"恋爱月报"}</h1>
    <p>${peak?`有 ${Object.keys(countBy).length} 天留下了文字或照片。${dayLabel(peak[0])} 最热闹，写了 ${peak[1].length} 条。`:"这个时段还没有手记或留言。"}</p>
    <div class="report-stats">${stats.map(([n,title])=>`<div><b>${n}</b>${title}</div>`).join("")}</div></header>
    ${pics.length?`<div class="recap-photos">${pics.slice(0,6).map(r=>imageButton(r,"tile")).join("")}</div>`:""}
    <div class="duo-grid">${panel("我们写下的",Object.values(state.profiles).map(p=>lineItem(nameOf(p.id),
      `${logs.filter(r=>r.author===p.id).length} 篇日常 · ${notes.filter(r=>r.author===p.id).length} 封信与回答`,"",avatar(p))).join(""))}
      ${panel("值得记住的瞬间",wishes.slice(0,3).map(r=>lineItem(esc(r.content),"实现于 "+stampDay(r.finished))).join("")+
      trips.slice(0,3).map(r=>lineItem(esc(r.title),r.day)).join("") || blank("这一页，留给下一个实现的心愿。","sparkles"))}</div>
    ${logs.length?panel("第一篇和最近一篇",[...new Set([logs.at(-1),logs[0]])].map(r=>lineItem(esc(r.content||"留了一张照片"),byline(r))).join("")):""}
    </div>${yearMode?goPage("yearbook","翻开年度回忆册","soft","book-heart"):""}
    ${goPage(yearMode?"review":"year",yearMode?"查看月报":"查看年报","link","arrow-up-right")}</div>`;
}
function bookPage() {
  return `<div class="stack"><div class="paper-head no-print"><p class="sub">共 ${state.dailies.length} 篇 · 打印时选择「另存为 PDF」可保留图文。</p>
    ${doBtn("print","导出纪念册","download","primary")}</div><div id="printView" class="stack">
    <header class="recap-cover paper"><p>${state.space.since} — ${todayKey()}</p><h1>${nameOf(state.user.id)} 和 ${nameOf(partner().id)} 的纪念册</h1>
    <p>在一起的第 ${daysTogether()} 天</p></header>
    ${state.dailies.slice().reverse().map(r=>`<article class="paper stack book-leaf"><h3>${stampDay(r.createdAt)} · ${nameOf(r.author)}</h3>
    ${r.image?`<img loading="lazy" src="${esc(r.image)}" alt="手记照片">`:""}<p>${esc(r.content)}</p></article>`).join("")||blank("写下第一篇日常，就能生成属于你们的纪念册。")}</div></div>`;
}
async function printPages() {
  const view=$("printView");
  view.classList.add("printing");
  try {
    const images=Array.from(view.querySelectorAll("img"));
    for (const img of images) img.loading="eager";
    await Promise.all(images.map(img=>img.decode().catch(()=>{throw new Error("有照片加载失败，请刷新后再保存。");})));
    if (view.isConnected) window.print();
  } finally {view.classList.remove("printing");}
}

Object.assign(extraPages,{year:summaryPage,review:summaryPage,
  book:bookPage,milestone:milestonesPage,memories:()=>`<div class="stack">${panel(dayLabel(todayKey())+" · 往年今日",
  pastToday().map(r=>`<h3>${stampDay(r.createdAt).slice(0,4)} 年</h3>`+postCard(r)).join("")||
  blank("往年这一天还没有日常，今天的记录会在未来重逢。","history"),action("post","写日常","plus"))}</div>`});
Object.assign(extraActions,{
  yearJump:v=>{viewOptions.year=Math.min(9999,Math.max(1900,Number(viewOptions.year||todayKey().slice(0,4))+(+v)));renderBook();},
  step:v=>{
    viewOptions.step=+v;
    renderBook();
    document.querySelector('.milestone-steps [aria-pressed=true]')?.focus({preventScroll:true});
    enterPage([$("printView")],7);
  },
  print:printPages
});
