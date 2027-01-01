"use strict";

// Keep drafts in this tab's memory, separate from server state and offline caches.
const mailDraft={photo:null,replyTo:null,sending:false};
const noteSummary=n=>n.image?"[图片] "+n.content:n.content;
const findMessage=id=>state.messages.find(m=>m.id===id);
// Keep the action buttons out of long conversations until a message is selected.
function closeNoteMenu(restoreFocus=false) {
  const open=document.querySelector('#conversation .note-menu[aria-expanded=true]');
  if (!open) return;
  open.setAttribute("aria-expanded","false");
  const panel=$(open.getAttribute("aria-controls"));
  panel.hidden=true;
  panel.replaceChildren();
  if (restoreFocus) open.focus({preventScroll:true});
}
document.addEventListener("click",event=>{
  if (tab!=="messages") return;
  const button=event.target.closest("#conversation .note-menu");
  const opening=button?.getAttribute("aria-expanded")==="false";
  closeNoteMenu();
  if (!opening) return;
  const note=findMessage(button.closest("[data-note]").dataset.note);
  if (!note) return;
  const panel=$(button.getAttribute("aria-controls"));
  panel.innerHTML=recordActions(note);
  panel.hidden=false;
  button.setAttribute("aria-expanded","true");
  icons();
  panel.scrollIntoView({block:"nearest",behavior:"instant"});
});
document.addEventListener("keydown",event=>{
  if (event.key==="Escape"&&tab==="messages") closeNoteMenu(true);
});
// Keep the quoted message in the conversation pane when the keyboard reduces its height.
function alignQuotedNote() {
  const pane=$("conversation");
  if (!pane||!mailDraft.replyTo||!$("noteForm")?.contains(document.activeElement)) return;
  const note=pane.querySelector(`[data-note="${CSS.escape(mailDraft.replyTo)}"]`);
  if (!note) return;
  const area=pane.getBoundingClientRect(),target=note.getBoundingClientRect();
  if (target.bottom>area.bottom) pane.scrollTop+=target.bottom-area.bottom+8;
  else if (target.top<area.top&&target.height<area.height) pane.scrollTop+=target.top-area.top-8;
}
window.addEventListener("resize",alignQuotedNote);
function quotePreview(source) {
  if (!source) return `<small class="mail-quote unavailable">原留言已不可用</small>`;
  return `<button type="button" class="mail-quote" data-do="originalNote" data-value="${source.id}" aria-label="跳到原留言">
    ${icon("reply")}<span><b>${nameOf(source.author)}</b>　${esc(noteSummary(source))}</span></button>`;
}
function reactionBadges(note) {
  if (!note.reactions?.length) return "";
  const grouped=Object.groupBy(note.reactions,r=>r.emoji);
  return `<div class="reaction-list">${Object.entries(grouped).map(([emoji,rows])=>{
    const mine=rows.some(isMe);
    const title=rows.map(r=>nameOf(r.author)).join("、")+" 回应了 "+esc(emoji);
    return `<button type="button" data-do="reactNote" data-value="${note.id}" class="reaction" title="${title}"
      aria-label="${title}，查看回应" aria-pressed="${mine}">${esc(emoji)}${rows.length>1?" 2":""}</button>`;
  }).join("")}</div>`;
}
function reactNote(id) {
  const note=findMessage(id);
  if (!note) return;
  const reactions=note.reactions||[];
  const current=reactions.find(isMe)?.emoji;
  const names=reactions.map(r=>`<div>${avatar(state.profiles[r.author])}<span>${nameOf(r.author)}</span><b>${esc(r.emoji)}</b></div>`).join("");
  openEditor("表情回应",`<p class="react-source">${nameOf(note.author)}　${esc(noteSummary(note))}</p>
    <div class="react-choices">${togetherCatalog.reactions.map(emoji=>
      `<button type="button" data-do="setReaction" data-value="${id}" data-emoji="${emoji}"
       aria-pressed="${emoji===current}" aria-label="${emoji===current?"撤回":"回应"} ${emoji}">${emoji}</button>`).join("")}</div>
    <p class="sub">${current?"点已选的表情可以撤回，选另一个可以替换。":"选择一个表情，对方能看到你的回应。"}</p>
    ${names?`<div class="react-people">${names}</div>`:""}`);
}
async function setReaction(id,button) {
  const modal=$("modal"),group=button.parentElement;
  const emoji=button.getAttribute("aria-pressed")==="true"?"":button.dataset.emoji;
  const controls=group.querySelectorAll("button");
  controls.forEach(b=>b.disabled=true);
  try {
    const next=await api("messages/react","POST",{id,emoji});
    if (!state||state.user.id!==next.user.id||state.space?.id!==next.space?.id) return;
    if (group.isConnected&&modal.open) modal.close();
    if (tab==="messages"&&$("conversation")) syncMail(next);
    else render(next);
  } finally {controls.forEach(b=>b.disabled=false);}
}
function mailExtras() {
  const {replyTo,photo}=mailDraft;
  const quote=replyTo&&findMessage(replyTo);
  const reply=replyTo?`<div class="mail-reply">${icon("reply")}<span>${quote?
    `回复 ${nameOf(quote.author)}　${esc(noteSummary(quote))}`:"原留言已不可用，请取消引用"}</span>
    ${doBtn("clearReply","取消引用","x","icon")}</div>`:"";
  const file=photo?`<div class="mail-attachment">${photo.url?`<img alt="待发图片" src="${photo.url}">`:icon("image")}
    <span>${photo.data?"图片已就绪，可加一句话":"正在处理图片…"}</span>${doBtn("clearPicture","移除图片","x","icon")}</div>`:"";
  return reply+file;
}
function refreshMailExtras() {
  if (!$("mailExtras")) return;
  const pane=$("conversation");
  const pinned=pane.scrollHeight-pane.clientHeight-pane.scrollTop<55;
  $("mailExtras").innerHTML=mailExtras();
  const input=$("noteForm").elements.content;
  input.required=!mailDraft.photo;
  if (pinned) pane.scrollTop=pane.scrollHeight;
  icons();
}
function discardPicture() {
  if (mailDraft.photo?.url) URL.revokeObjectURL(mailDraft.photo.url);
  mailDraft.photo=null;
}
function clearChatDraft() {
  discardPicture();
  mailDraft.replyTo=null;
  journalUI.draft="";
}
async function attachPicture(file) {
  if (mailDraft.sending||!file) return;
  discardPicture();
  const photo=mailDraft.photo={};
  refreshMailExtras();
  try {
    const data=await prepareImage(file,1920);
    if (photo!==mailDraft.photo) return;
    if (!data||data.length-data.indexOf(",")-1>Math.ceil(4*1024*1024/3)*4)
      throw new Error("图片处理后超过 4 MiB 或文件为空，请换一张。");
    photo.data=data;
    photo.url=URL.createObjectURL(file);
  } catch (err) {
    if (photo!==mailDraft.photo) return;
    discardPicture();
    toast(err.message);
  }
  refreshMailExtras();
}
function originalNote(id,keepFilter=false) {
  if (!findMessage(id)) return toast("原留言已不可用。");
  const selector=`[data-note="${CSS.escape(id)}"]`;
  if (!keepFilter||!document.querySelector(selector)) {
    clearMailFilter();
    renderBook();
  }
  const node=document.querySelector(selector),pane=$("conversation");
  if (!node) return;
  pane.scrollTop+=node.getBoundingClientRect().top-pane.getBoundingClientRect().top-Math.max(8,(pane.clientHeight-node.offsetHeight)/2);
  node.tabIndex=-1;
  node.focus({preventScroll:true});
  node.classList.add("is-source");
  setTimeout(()=>node.classList.remove("is-source"),2200);
  checkReadSoon();
}
document.addEventListener("change",e=>{
  if (e.target.id!=="mailPhoto") return;
  const file=e.target.files[0];
  e.target.value="";
  attachPicture(file);
});
document.addEventListener("paste",e=>{
  if (!e.target.closest("#noteForm textarea")) return;
  const file=Array.from(e.clipboardData?.files||[]).find(f=>f.type.startsWith("image/"));
  if (file) {e.preventDefault();attachPicture(file);}
});
Object.assign(extraActions,{
  originalNote:id=>originalNote(id),reactNote,setReaction,
  replyNote:id=>{
    if (mailDraft.sending) return;
    mailDraft.replyTo=id;
    refreshMailExtras();
    $("noteForm").elements.content.focus();
    requestAnimationFrame(alignQuotedNote);
  },
  clearReply:()=>{if (!mailDraft.sending) {mailDraft.replyTo=null;refreshMailExtras();}},
  choosePicture:()=>{if (!mailDraft.sending) $("mailPhoto").click();},
  clearPicture:()=>{if (!mailDraft.sending) {discardPicture();refreshMailExtras();}}
});

// Search a read-only list. Only opening the original conversation can issue a read receipt.
function archiveMatches(notes,filters) {
  const words=filters.query.normalize("NFKC").trim().toLowerCase().split(/\s+/).filter(Boolean);
  return notes.filter(n=>{
    if (filters.from&&filters.from!==n.author) return false;
    if (filters.day&&dateKey(n.createdAt)!==filters.day) return false;
    if (filters.kind==="pictures"&&!n.image||filters.kind==="voices"&&!n.voice||
        filters.kind==="answers"&&!n.question||filters.kind==="stars"&&!n.starred||
        filters.kind==="replies"&&!n.replyTo) return false;
    const haystack=[n.content,n.question,state.profiles[n.author]?.name,dateKey(n.createdAt)].join(" ").normalize("NFKC").toLowerCase();
    return words.every(w=>haystack.includes(w));
  });
}
function searchMailArchive() {
  const who=[["","两个人"],[state.user.id,"我发送的"],[partner().id,"对方发送的"]];
  const kinds=[["all","全部类型"],["pictures","图片"],["voices","语音"],["answers","每日问答"],["replies","引用回复"],["stars","星标"]];
  openEditor("查找聊天记录",`<div class="archive-filters">
    <label class="archive-input">${icon("search")}<input name="query" type="search" value="${esc(journalUI.mailSearch)}"
      placeholder="关键词、问题或昵称" aria-label="查找聊天内容" maxlength="100" autocomplete="off"></label>
    ${selectBox("from","发送人",who)}${selectBox("kind","消息类型",kinds,journalUI.mailMode)}
    <div class="archive-date"><input name="day" type="date" aria-label="指定日期"><button type="button" class="link" id="resetArchive">清空条件</button></div>
    </div><div id="archiveHits"></div>`);
  $("modal").dataset.kind="archiveMail";
  const results=$("archiveHits"),form=$("editor"),filters=form.querySelector(".archive-filters");
  let limit=20,found=[];
  function display() {
    results.innerHTML=`<p class="sub" role="status">${found.length?"共 "+found.length+" 条，点开查看上下文。":"没有匹配的留言，换个条件试试。"}</p>
      ${found.slice(0,limit).map(n=>`<button type="button" class="archive-hit" data-message="${n.id}">
        ${n.image?`<img src="${esc(n.image)}" alt="" loading="lazy">`:icon(n.voice?"mic":n.question?"messages-square":n.replyTo?"reply":"mail")}
        <span><small>${nameOf(n.author)} · ${dateKey(n.createdAt)}　${clockText(n.createdAt)}${n.starred?" · 星标":""}</small>
          <b>${esc(n.voice?"语音留言":n.content||"图片留言")}</b>${n.question?`<small>${esc(n.question)}</small>`:""}</span>${icon("chevron-right")}</button>`).join("")}
      ${found.length>limit?'<button type="button" id="moreArchive" class="link">再看 20 条</button>':""}`;
    icons();
  }
  const apply=()=>{
    found=archiveMatches(state.messages,Object.fromEntries(new FormData(form)));
    limit=20;
    display();
  };
  filters.oninput=apply;
  filters.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing&&e.target.name==="query") e.preventDefault();};
  $("resetArchive").onclick=()=>{
    for (const [name,value] of Object.entries({from:"",query:"",kind:"all",day:""})) form.elements[name].value=value;
    apply();
  };
  results.onclick=e=>{
    if (e.target.closest("#moreArchive")) {
      limit+=20;
      display();
      results.querySelectorAll(".archive-hit")[limit-20]?.focus();
      return;
    }
    const id=e.target.closest("[data-message]")?.dataset.message;
    if (!id) return;
    $("modal").close();
    originalNote(id);
  };
  apply();
}
extraActions.mailArchive=searchMailArchive;
