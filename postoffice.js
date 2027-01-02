"use strict";

const officeMail={filter:"all",reading:"",drafts:new Map(),timer:0};
const postById=id=>state.together.rows.find(r=>r.kind==="letter"&&r.id===id);
const postTime=ms=>new Date(ms+28800000).toISOString().slice(0,16).replace("T"," ");
const waitingToOpen=r=>r.ready&&!isMe(r)&&!r.opened;
const canReadPost=r=>r.ready&&(isMe(r)||r.opened);
const postPaper=r=>r.paper||"peach";
const postTitle=r=>esc(r.title||"一封神秘来信");
function resetPostView() {
  officeMail.filter="all";
  officeMail.reading="";
}
function clearPostOffice() {
  clearTimeout(officeMail.timer);
  officeMail.drafts.clear();
  resetPostView();
  if ($("modal")?.dataset.kind==="post") {
    $("fields").replaceChildren();
    $("modal").close();
  }
}
function deliveryText(at) {
  const s=Math.ceil((at-Date.now()-serverClockSkew)/1000);
  if (s<=0) return "正在投递";
  if (s>=86400) return `还有 ${Math.floor(s/86400)} 天 ${Math.floor(s%86400/3600)} 小时`;
  return `还有 ${pad(Math.floor(s/3600))}:${pad(Math.floor(s%3600/60))}:${pad(s%60)}`;
}
function scheduleLetters() {
  clearTimeout(officeMail.timer);
  const next=rowsOf("letter").reduce((at,r)=>r.ready?at:Math.min(at,r.arriveAt),Infinity);
  if (!Number.isFinite(next)) return;
  // Only the server may release the letter. A timer just asks for a fresh state.
  const delay=Math.max(1000,Math.min(2147483647,next-Date.now()-serverClockSkew+200));
  officeMail.timer=setTimeout(async()=>{
    if (!state?.space||document.hidden) return;
    if (!$("modal").open&&!$("viewer").open) await refresh().catch(()=>{});
  },delay);
}
setInterval(()=>{
  if (tab!=="letters"||document.hidden||!state?.space) return;
  for (const el of document.querySelectorAll("[data-post-time]"))
    el.textContent=deliveryText(+el.dataset.postTime);
},1000);

function postage(paper) {
  const [label,glyph]=togetherCatalog.stationery[paper];
  return `<span class="postage" data-paper="${paper}" aria-hidden="true">${icon(glyph)}<span>${label}</span></span>`;
}
function postStatus(r) {
  if (!r.ready) return "在路上";
  if (waitingToOpen(r)) return "等待拆信";
  if (isMe(r)&&!r.opened) return "已送达";
  return isMe(r)?"对方已拆":"已拆阅";
}
function starPostButton(r) {
  return `<button type="button" class="icon keep-post" data-do="keepPost" data-value="${r.id}"
    aria-pressed="${r.starred}" title="${r.starred?"取消珍藏":"珍藏 · 仅自己可见"}" aria-label="${r.starred?"取消珍藏":"珍藏"}">${icon("star")}</button>`;
}
function envelope(r) {
  const mine=isMe(r);
  const copy=mine?"寄给 "+nameOf(partner().id):"来自 "+nameOf(r.author);
  const title=postTitle(r);
  const action=waitingToOpen(r)?doBtn("openPost","拆信","mail-open","primary",r.id):
    canReadPost(r)?doBtn("openPost","读信","book-open","link",r.id):
    mine?doBtn("recallPost","撤回","undo-2","link",r.id):icon("lock-keyhole");
  return `<article class="envelope ${waitingToOpen(r)?"new-post":""}" data-paper="${postPaper(r)}" data-envelope="${r.id}">
    <div class="post-front">
      <div class="post-destination">${icon(mine?"send":"mail")} ${copy}${r.replyTo?" · 回信":""}</div>
      <h3>${title}</h3>
      <time>${postTime(r.arriveAt)} ${r.ready?"送达":"投递"}</time>
      ${postage(postPaper(r))}
    </div>
    <div class="post-footer"><span class="post-flag">${postStatus(r)}</span>
      ${r.ready?(canReadPost(r)?starPostButton(r):""):`<span data-post-time="${r.arriveAt}">${deliveryText(r.arriveAt)}</span>`}
      ${action}</div>
  </article>`;
}
function letterSheet(r,preview=false) {
  const pic=r.photo&&photos().find(p=>p.id===r.photo);
  const who=preview||isMe(r)?partner():state.user;
  const author=preview||isMe(r)?state.user:partner();
  return `<article class="post-sheet" data-paper="${postPaper(r)}">
    <div class="sheet-top"><div><span>相 遇　 /　 ${togetherCatalog.stationery[postPaper(r)][0]}</span>
      <h2>${postTitle(r)}</h2></div>${postage(postPaper(r))}</div>
    <div class="salutation">致 ${esc(who.name)}</div>
    <p class="post-text">${esc(r.content)}</p>
    ${pic?(preview?`<img class="post-preview-img" alt="随信照片" src="${esc(pic.image)}">`:imageButton(pic,"post-photo")):
       r.photo?'<p class="sub">原照片已不在相册中。</p>':""}
    <div class="post-signature"><b>${esc(author.name)}</b><time>${postTime(r.created).slice(0,10).replaceAll("-",".")}</time></div>
  </article>`;
}
function readPostPage(r) {
  const parent=r.replyTo&&postById(r.replyTo);
  const replies=rowsOf("letter").filter(item=>item.replyTo===r.id);
  const status=r.opened?`${isMe(r)?"对方":"你"}于 ${postTime(r.opened)} 拆开`:"等待对方拆开";
  return `<div class="post-reader stack">
    <div class="paper-head no-print">${doBtn("postBack","返回邮局","arrow-left","link")}
      <div class="quick">${starPostButton(r)}${doBtn("print","打印 / 存为 PDF","printer","outline")}</div></div>
    <div id="printView">${letterSheet(r)}</div>
    <div class="paper-head post-proof no-print"><p>${icon("mail-check")}${postTime(r.arriveAt)} 送达 · ${status}</p>
      ${isMe(r)?"":doBtn("answerPost",officeMail.drafts.has(r.id)?"继续回信":"写回信","reply","primary",r.id)}</div>
    ${parent||replies.length?`<section class="paper post-thread no-print"><h2>往返信件</h2>
      ${[parent,...replies].filter(Boolean).map(item=>`<div class="paper-head">
        <div><small>${parent===item?"上一封":"回信"} · ${postStatus(item)}</small><b>${postTitle(item)}</b></div>
        ${item.ready?doBtn("openPost",waitingToOpen(item)?"拆信":"读信","arrow-up-right","link",item.id):
          `<span data-post-time="${item.arriveAt}">${deliveryText(item.arriveAt)}</span>`}</div>`).join("")}
    </section>`:""}</div>`;
}
function dispatchDates(action,choices) {
  return choices.map(([day,label])=>`<button type="button" data-do="${action}" data-value="${day}">
    <time datetime="${day}">${day.slice(0,4)===todayKey().slice(0,4)?day.slice(5).replace("-"," / "):day.replaceAll("-",".")}</time><b>${esc(label)}</b>${icon("chevron-right")}</button>`).join("");
}
function postHero(letters) {
  const pending=letters.filter(waitingToOpen);
  const next=letters.find(r=>!r.ready);
  const intro=pending.length?`有 ${pending.length} 封信，等你亲手拆开`:
    next?"下一封信，正在路上":letters.length?"把今天写给以后的我们":"有些话，想在那天说";
  const tip=pending.length?`最近一封于 ${postTime(pending[0].arriveAt)} 送达`:
    next?`<span data-post-time="${next.arriveAt}">${deliveryText(next.arriveAt)}</span><span class="post-arrival">${postTime(next.arriveAt)} 送达</span>`:
    "选一张信纸，约好它抵达的时间。";
  const drafts=Array.from(officeMail.drafts.keys()).filter(id=>!id||postById(id));
  return `<section class="post-hero town-banner">${townPicture("letters")}
    <div class="post-intro"><div class="post-kicker">${icon("mailbox")} ${todayKey().replaceAll("-",".")}</div>
      <h2>${intro}</h2><p>${tip}</p>
      <div class="post-buttons">${doBtn("letter",drafts.includes("")?"继续写信":"写一封信","feather","primary")}
        ${pending.length?doBtn("openPost","拆开来信","mail-open","outline",pending[0].id):""}</div></div>
    </section>
    ${drafts.length?`<div class="post-drafts">${icon("file-pen-line")} 本页暂存
      ${drafts.map(id=>doBtn(id?"answerPost":"letter",officeMail.drafts.get(id).title||"未命名草稿","pencil","link",id)).join("")}</div>`:""}`;
}
function lettersPage() {
  const source=rowsOf("letter");
  const current=source.find(r=>r.id===officeMail.reading);
  if (current&&canReadPost(current)) return readPostPage(current);
  const groups=[
    ["all","全部",()=>true],["ready","待拆",waitingToOpen],["travel","在路上",r=>!r.ready],
    ["received","收到的",r=>!isMe(r)],["sent","寄出的",isMe],["stars","珍藏",r=>r.starred]
  ];
  const rank=r=>waitingToOpen(r)?0:r.ready?2:1;
  const sorted=source.sort((a,b)=>rank(a)-rank(b)||(a.ready?b.arriveAt-a.arriveAt:a.arriveAt-b.arriveAt));
  const selected=groups.find(g=>g[0]===officeMail.filter)||groups[0];
  const list=sorted.filter(selected[2]);
  const anniversary=upcoming().find(r=>r.anniversary&&r.target>todayKey());
  const hero=postHero(sorted)+pairPageShelf()+doBtn("myKeepsakes","我的珍藏","bookmark","link");
  if (!source.length) return `<div class="stack post-office">${hero}
    <section class="dispatch"><h2>哪天送到？</h2><div>${dispatchDates("letterDay",[
      [addDays(todayKey(),1),"明天的信"],[addDays(todayKey(),7),"一周后读"],
      [anniversary?.target||addDays(todayKey(),100),anniversary?"周年纪念日":"100 天后"]])}</div>
      <p class="sub">寄出前可以修改时间，或选「立即寄出」。投递时间按北京时间计算。</p></section></div>`;
  return `<div class="stack post-office">${hero}
    <div class="post-tabs" role="group" aria-label="筛选信件">${groups.map(([key,label,fn])=>
      `<button type="button" data-do="postFilter" data-value="${key}" aria-pressed="${selected[0]===key}">${label}<span>${source.filter(fn).length}</span></button>`).join("")}</div>
    ${list.length?`<div class="post-boxes">${list.map(envelope).join("")}</div>`:
      `<section class="paper">${blank(!source.length?"这里会收好你们寄出的每一封信。":selected[0]==="stars"?"读信时点星星，只有你能看到珍藏标记。":"这里暂时没有信件。","mails")}</section>`}
    <p class="sub post-hint">投递与拆信时间均为北京时间。拆开新信后，寄件人会看到拆信时间。珍藏标记仅自己可见。</p>
  </div>`;
}
extraPages.letters=lettersPage;
function composePost(replyTo="",selectedDay="") {
  const parent=replyTo?postById(replyTo):null;
  if (replyTo&&(!parent||isMe(parent)||!parent.opened)) return toast("请先拆开对方的来信。");
  const draft=officeMail.drafts.get(replyTo);
  const title=draft?.title??(parent?("回信 · "+parent.title).slice(0,60):"");
  const delivery=selectedDay?"later":draft?.delivery||(parent?"now":"later");
  const day=selectedDay||draft?.day||addDays(todayKey(),7);
  const paper=draft?.paper||(state.user.gender==="男"?"ocean":"peach");
  const dates=[["明天",addDays(todayKey(),1)],["一周后",addDays(todayKey(),7)],["100 天后",addDays(todayKey(),100)]];
  const anniv=upcoming().find(r=>r.anniversary&&r.target>todayKey());
  if (anniv) dates.push(["周年纪念日",anniv.target]);
  const pictures=photos().map(p=>[p.id,`${stampDay(p.createdAt)} · ${state.profiles[p.author].name} · ${p.content.slice(0,28)||"照片"}`]);
  const fields=`<div id="postForm">
    <div class="to-post">${avatar(partner())}<b>寄给 ${nameOf(partner().id)}</b>${parent?`<span>回复《${postTitle(parent)}》</span>`:""}</div>
    <fieldset class="post-papers"><legend>挑选信纸</legend>${Object.entries(togetherCatalog.stationery).map(([k,[label,glyph]])=>
      `<label data-paper="${k}"><input type="radio" name="paper" value="${k}" ${k===paper?"checked":""}><span>${icon(glyph)}${label}</span></label>`).join("")}</fieldset>
    <div id="postPad" data-paper="${paper}">
      <input name="title" value="${esc(title)}" maxlength="60" required placeholder="给这封信起个名字" aria-label="信件标题">
      <textarea name="content" required maxlength="2000" rows="5" aria-label="信件正文" placeholder="亲爱的，见字如面……">${esc(draft?.content)}</textarea>
      <span id="postLength"></span>
    </div>
    ${pictures.length?selectBox("photo","夹一张相册照片（选填）",[["","不附照片"],...pictures],draft?.photo):""}
    <div class="post-method"><b>投递方式</b>
      ${[["later","定时投递"],["now","立即寄出"]].map(([k,label])=>`<label><input type="radio" name="delivery" value="${k}" ${k===delivery?"checked":""}><span>${label}</span></label>`).join("")}</div>
    <div id="postDate">
      <div class="post-fields">${inputBox("day","投递日期","date",day,`required min="${todayKey()}"`)}
        ${inputBox("time","时间（北京）","time",draft?.time||"20:00","required")}</div>
      <div class="post-presets">${dates.map(([label,date])=>`<button type="button" data-send-on="${date}">${label}</button>`).join("")}</div>
    </div>
    <label class="consent-check"><input type="checkbox" name="blind" ${draft?.blind?"checked":""}>隐藏信封标题，拆信时给对方一个惊喜</label>
    <p class="sub">定时信寄出后双方都不能提前看正文，送达前可撤回。相册原图仍在相册中可见。</p>
    </div>
    <div id="postSample" hidden></div>
    <div class="post-edit-tools"><button class="link" id="reviewPost" type="button">${icon("eye")}预览信纸</button>
      <button class="link" id="discardPost" type="button">丢弃草稿</button></div>
    <p class="sub">关闭写信窗口会暂存草稿，刷新、关闭网页或退出账号后清除。</p>`;
  openEditor(parent?"写一封回信":"写一封信",fields,"封好寄出",async data=>{
    const payload={...data,blind:data.blind==="on",replyTo};
    await saveTogether("letter",payload);
    officeMail.drafts.delete(replyTo);
    resetPostView();
    if (tab!=="letters") navigate("letters");
    else renderBook();
    window.scrollTo(0,0);
    toast(data.delivery==="now"?"已送达，等对方拆信。":"信已封好，会在约定时间送达。");
  });
  $("modal").dataset.kind="post";
  const editor=$("editor"),form=$("postForm"),sample=$("postSample"),controls=editor.elements;
  const value=()=>Object.fromEntries(new FormData(editor));
  const update=(save=true)=>{
    const timed=controls.delivery.value==="later";
    $("postDate").hidden=!timed;
    controls.day.disabled=controls.time.disabled=!timed;
    $("postPad").dataset.paper=controls.paper.value;
    $("postLength").textContent=controls.content.value.length+" / 2000";
    $("save").textContent=timed?"封好，定时寄出":"立即寄出";
    if (save) officeMail.drafts.set(replyTo,{...value(),day:controls.day.value,time:controls.time.value});
  };
  form.oninput=()=>update();
  form.onchange=()=>update();
  for (const btn of form.querySelectorAll("[data-send-on]")) btn.onclick=()=>{
    controls.day.value=btn.dataset.sendOn;
    update();
  };
  $("discardPost").onclick=()=>{
    if (confirm("丢弃这份草稿吗？当前文字将被清除。")) {
      officeMail.drafts.delete(replyTo);
      $("modal").close();
    }
  };
  $("reviewPost").onclick=()=>{
    if (sample.hidden&&!editor.reportValidity()) return;
    const preview=sample.hidden;
    sample.hidden=!preview;
    form.hidden=preview;
    const data=value();
    const when=data.delivery==="now"?"立即投递":`${data.day} ${data.time}（北京）投递`;
    sample.innerHTML=preview?letterSheet({...data,created:Date.now()},true)+`<p class="sub">${when} · ${data.blind?"隐藏标题":"标题可见"}</p>`:"";
    $("reviewPost").textContent=preview?"返回修改":"预览信纸";
    $("modal").scrollTop=0;
    icons();
  };
  update(false);
}

async function openPost(id) {
  const letter=postById(id);
  if (!letter?.ready) return toast("信还在路上。");
  if (waitingToOpen(letter)) {
    await saveTogether("openletter",{id});
    if (!state?.space||tab!=="letters"||!postById(id)?.opened) return;
  }
  officeMail.reading=id;
  renderBook();
  window.scrollTo(0,0);
}
Object.assign(extraActions,{
  letter:()=>composePost(),
  answerPost:id=>composePost(id),
  letterDay:day=>composePost("",day),
  postFilter:key=>{officeMail.filter=key;renderBook();},
  postBack:()=>{officeMail.reading="";renderBook();window.scrollTo(0,0);},
  openPost,
  locatePost:id=>{
    navigate("letters");
    const target=document.querySelector(`[data-envelope="${id}"]`);
    if (!target) return;
    target.classList.add("post-highlight");
    target.scrollIntoView({block:"center"});
  },
  keepPost:id=>saveTogether("letterstar",{id,starred:!postById(id).starred}),
  recallPost:async id=>{
    if (!confirm("确定撤回这封尚未送达的信吗？信件会删除，无法恢复。")) return;
    await saveTogether("recallletter",{id});
    toast("信件已撤回。");
  }
});
