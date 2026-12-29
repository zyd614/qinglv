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

Object.assign(extraPages,{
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
