"use strict";
function lettersPage() {
  const letters=rowsOf("letter").sort((a,b)=>a.day.localeCompare(b.day));
  return `<div class="stack"><section class="paper hub-cover">
    <div><h2>写给未来的我们</h2><p>到约定那天的北京时间零点，两个人都能拆开。寄出后无法提前阅读或修改。</p>
    ${addBtn("letter","写一封信")}</div><img src="/letters.svg" alt=""></section>
    <div class="duo-grid">${letters.map(r=>panel(esc(r.title),`<p class="sub">${byline(r)} 寄出 · ${r.day} 开启</p>`+
      (r.content?`<details><summary>拆开信笺</summary><p class="letter-body">${esc(r.content)}</p></details>`:
      `<div class="ribbon">${icon("lock-keyhole")}还有 ${daysFrom(r.day)} 天</div>`),"","postmark")).join("")||blank("等你寄出第一封信。","mail")}</div></div>`;
}
function songPage() {
  const songs=rowsOf("song");
  return `<div class="stack">${panel("两个人的旋律",`<p class="sub">${songs.length} 首歌 · 点歌名旁的链接到音乐平台收听</p>`,addBtn("song","推荐歌曲"))}
    <div class="duo-grid">${songs.map(r=>`<article class="paper stack">${lineItem(esc(r.title),esc(r.artist||"未知歌手"),
    (r.url?`<a href="${esc(r.url)}" class="link" target="_blank" rel="noopener noreferrer" aria-label="去音乐平台收听">${icon("external-link")}</a>`:"")+removeBtn(r),`<span class="vinyl">${icon("music")}</span>`)}
    <p>${esc(r.note)}</p><small>${byline(r)}</small></article>`).join("")||blank("把第一首想起对方的歌放进来。","music")}</div></div>`;
}
function tripPage() {
  const trips=rowsOf("trip").sort((a,b)=>b.day.localeCompare(a.day));
  const cities=[...new Set(trips.map(r=>r.title))];
  const active=cities.includes(viewOptions.city)?viewOptions.city:"";
  const stamps=cities.map((city,i)=>{
    const stops=trips.filter(r=>r.title===city);
    return `<button data-do="city" class="city-stamp tone-${i%5}" data-value="${esc(city)}" aria-pressed="${city===active}">
      ${icon("map-pin")}<b>${esc(city)}</b><time>${stops.at(-1).day.replaceAll("-",".")}</time>
      <span>到访 ${stops.length} 次</span></button>`;
  }).join("");
  return `<div class="stack">${panel("已点亮 "+cities.length+" 座城市",`<div class="stamp-set">${stamps||"去过的城市会成为一枚枚旅行印章。"}</div>
    ${cities.length?`<p class="sub">${active?"再点印章查看所有足迹。":"点城市印章，翻看每一次停留。"}</p>`:""}`,addBtn("trip","点亮城市"),"passport")}
    <div class="portals">${trips.filter(r=>!active||r.title===active).map(r=>{
      const post=state.dailies.find(p=>p.id===r.photo&&p.image);
      return `<article class="paper stack">${post?imageButton(post,"tile"):""}${lineItem(esc(r.title),`${r.day} · ${nameOf(r.author)}`,removeBtn(r),icon("map-pin"))}
        <p>${esc(r.note)}</p>${post?`<small>${esc(post.content)}</small>`:""}</article>`;
    }).join("")||blank("先记下一座一起去过的城市吧。","map-pin")}</div></div>`;
}
function pastToday() {
  return state.dailies.filter(r=>{
    const key=stampDay(r.createdAt);
    return key.slice(5)===todayKey().slice(5)&&key<todayKey();
  });
}
function milestonesPage() {
  const count=daysTogether();
  const steps=[100,520,1314];
  const num=steps.includes(viewOptions.step)?viewOptions.step:steps.find(n=>n>=count)||1314;
  const reached=count>=num;
  return `<div class="paper stack celebration" id="printView">
    <div class="stamp-set no-print">${steps.map(n=>doBtn("step",n+" 天","",num===n?"primary":"outline",n)).join("")}</div>
    <img src="/balloons.svg" alt=""><p>${nameOf(state.user.id)}　♡　${nameOf(partner().id)}</p>
    <h1>${reached?"我们走过的":"一起期待的"}第 <strong>${num}</strong> 天</h1>
    <h3>${addDays(state.space.since,num-1).replaceAll("-"," · ")}</h3>
    <p>${reached?({100:"一百次早安，故事才刚开始。",520:"把这一天，读作我爱你。",1314:"一生一世，从这些平常的日子里长出来。"})[num]:`还有 ${num-count} 天，不急，我们慢慢走。`}</p>
    ${reached?doBtn("print","保存纪念页","download","soft no-print"):goPage("letters","写给那天的我们","link","mail")}</div>`;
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
async function savePhotoCard(day) {
  const pair=challengePairs()[day];
  if (pair?.length!==2) return;
  const canvas=document.createElement("canvas");
  canvas.width=1440;
  canvas.height=1030;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle=getComputedStyle(document.body).getPropertyValue("--wash");
  ctx.fillRect(0,0,1440,1030);
  ctx.fillStyle=getComputedStyle(document.body).getPropertyValue("--accent");
  ctx.font="600 56px sans-serif";
  ctx.textAlign="center";
  ctx.fillText(pair[0].subject,720,116);
  for (const [i,r] of pair.entries()) {
    const image=new Image();
    image.src="/api/photos/"+r.id;
    await image.decode();
    const side=Math.min(image.width,image.height);
    ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,60+670*i,180,650,650);
    ctx.font="38px sans-serif";
    ctx.fillText(state.profiles[r.author].name,385+670*i,900,600);
  }
  ctx.font="26px sans-serif";
  ctx.fillText(`${state.site.title}　 /　${day}`,720,980);
  const link=document.createElement("a");
  link.download="合拍-"+day+".png";
  link.href=canvas.toDataURL();
  link.click();
}
Object.assign(extraPages,{letters:lettersPage,songs:songPage,trips:tripPage,year:summaryPage,review:summaryPage,
  book:bookPage,milestone:milestonesPage,memories:()=>`<div class="stack">${panel(dayLabel(todayKey())+" · 往年今日",
  pastToday().map(r=>`<h3>${stampDay(r.createdAt).slice(0,4)} 年</h3>`+postCard(r)).join("")||
  blank("往年这一天还没有日常，今天的记录会在未来重逢。","history"),action("post","写日常","plus"))}</div>`});
Object.assign(extraActions,{
  letter:()=>newRecord("letter","寄往未来",inputBox("title","信封上的标题（双方可见）")+
    dateBox(addDays(todayKey(),30),`min="${addDays(todayKey(),1)}" required`)+noteBox("信件正文","content",2000,"required")),
  song:()=>newRecord("song","推荐一首歌",inputBox("title","歌名")+inputBox("artist","歌手","text","","maxlength=60")+
    inputBox("url","音乐平台链接（可选，仅 HTTPS）","url","","maxlength=500")+noteBox("推荐理由")),
  trip:()=>newRecord("trip","记录一次旅行",inputBox("title","城市")+dateBox(todayKey(),`max="${todayKey()}" required`)+
    selectBox("photo","关联相册里的照片",[["","暂不关联"],...photos().map(r=>[r.id,`${stampDay(r.createdAt)} · ${state.profiles[r.author].name} · ${r.content.slice(0,32)||"照片"}`])])+noteBox("旅行回忆")),
  city:value=>{viewOptions.city=viewOptions.city===value?"":value;renderBook();},
  yearJump:v=>{viewOptions.year=Math.min(9999,Math.max(1900,Number(viewOptions.year||todayKey().slice(0,4))+(+v)));renderBook();},
  step:v=>{viewOptions.step=+v;renderBook();},
  print:printPages,savePhoto:savePhotoCard
});
