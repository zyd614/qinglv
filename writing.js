"use strict";

// Files only live in this document. Saving text across reloads is opt-in per draft.
let dailyDraft=null;
function publishingId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const hex=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
}
function hasDailyDraft() {
  return !!(dailyDraft?.text||dailyDraft?.file);
}
function updateWritingButtons() {
  for (const button of document.querySelectorAll('[data-action="post"]')) {
    const label=button.lastChild;
    if (label?.nodeType===Node.TEXT_NODE&&["写日常","继续写"].includes(label.data.trim()))
      label.data=hasDailyDraft()?" 继续写":" 写日常";
  }
}
function forgetDailyText() {
  try { sessionStorage.removeItem(dailyStorageKey); } catch {}
}
function clearDailyDraft() {
  dailyDraft=null;
  forgetDailyText();
  updateWritingButtons();
}
function syncDailyDraft(next) {
  if (state&&state.user.id===next.user.id&&state.space?.id===next.space?.id) return;
  if (state||!next.space) {
    if ($("modal").open&&["daily","album"].includes($("modal").dataset.kind)) $("modal").close();
    clearDailyDraft();
    return;
  }
  try {
    const saved=JSON.parse(sessionStorage.getItem(dailyStorageKey));
    if (!saved) return;
    if (saved.user!==next.user.id||saved.space!==next.space.id||typeof saved.text!=="string"||
        !saved.text.trim()||saved.text.length>500||!(saved.until>Date.now())||
        !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(saved.requestId)) return forgetDailyText();
    dailyDraft={text:saved.text,requestId:saved.requestId,missing:!!saved.hadPhoto,keep:true};
  } catch { forgetDailyText(); }
}
function storeDailyText(draft) {
  if (!draft.keep||!draft.text.trim()) return forgetDailyText();
  try {
    sessionStorage.setItem(dailyStorageKey,JSON.stringify({
      user:state.user.id,space:state.space.id,until:Date.now()+86400000,
      text:draft.text,requestId:draft.requestId,hadPhoto:!!draft.file||draft.missing
    }));
  } catch {
    forgetDailyText();
    draft.keep=false;
    $("keepDaily").checked=false;
    $("modalError").textContent="浏览器无法保存文字，刷新前请先复制。";
  }
}

// Keep the queue stable during encoding and while the server confirms the write.
async function publishing(work) {
  const modal=$("modal"),fields=$("fields"),close=$("close"),action=saveAction;
  const prevent=event=>event.preventDefault();
  modal.addEventListener("cancel",prevent);
  fields.inert=close.disabled=true;
  $("save").setAttribute("aria-busy","true");
  try {
    await work(()=>modal.open&&saveAction===action);
  } catch (error) {
    if (error instanceof TypeError||error.name==="TimeoutError")
      throw new Error("没有收到发布结果，请检查网络后重试。");
    throw error;
  } finally {
    fields.inert=close.disabled=false;
    $("save").removeAttribute("aria-busy");
    modal.removeEventListener("cancel",prevent);
  }
}

function compose() {
  const today=new Date(),resume=hasDailyDraft();
  const draft=dailyDraft??={text:"",requestId:publishingId(),keep:false};
  openEditor(resume?"继续写日常":"写日常", `<div class="entry-date">
      <time>${today.getMonth()+1} 月 ${today.getDate()} 日　周${"日一二三四五六"[today.getDay()]}</time>
      <button type="button" class="link" id="discardDaily" ${resume?"":"hidden"}>清空草稿</button>
      <small id="dailyCount"></small></div>
    <textarea name="content" id="dailyInput" aria-label="日常内容" maxlength="500" rows="5"
      placeholder="今天想记下什么？"></textarea>
    <div class="photo-zone">
      <img class="preview" id="filePreview" hidden alt="照片预览">
      <button type="button" class="icon" aria-label="移除照片" id="removeFile" hidden>${icon("x")}</button>
    </div>
    <div class="missing-photo" id="missingPhoto" hidden>请重新选择照片
      <button type="button" class="link" id="textOnly">只发文字</button></div>
    <div class="daily-attach">${upload}
      <label id="selectPhoto" for="upload">${icon("image-plus")}<span id="photoLabel">添加照片</span></label>
      <label class="keep-daily"><input type="checkbox" id="keepDaily">刷新后保留文字</label>
    </div>`,
    "发布日常", async ()=> {
      if (draft.missing) throw new Error("照片没有保存在浏览器里。请重新选择，或点「只发文字」。");
      if (!draft.text.trim()&&!draft.file) throw new Error("写几句话或添加一张照片吧。");
      if (draft.file&&!draft.file.size) throw new Error("这张照片是空文件，请换一张。");
      try {
        await publishing(async active=>{
          if (draft.file) $("editHint").textContent="正在处理照片…";
          const image=await prepareImage(draft.file,1920);
          if (!active()||dailyDraft!==draft) return;
          $("editHint").textContent="正在发布…";
          resetDailyFilters();
          await change("dailies","POST",{content:draft.text,image,requestId:draft.requestId});
          if (dailyDraft!==draft) return;
          clearDailyDraft();
          toast("已记在你们的手记里。");
        });
      } catch (error) {
        if (dailyDraft===draft) {
          $("editHint").textContent="草稿已保留";
          $("save").textContent="重新发布";
        }
        throw error;
      }
    });
  $("modal").dataset.kind="daily";
  const input=$("dailyInput"),photo=$("upload"),preview=$("filePreview"),keep=$("keepDaily");
  input.value=draft.text;
  keep.checked=draft.keep;
  function describe() {
    $("dailyCount").textContent=draft.text.length+" / 500";
    $("editHint").textContent=draft.keep&&draft.text.trim()?"文字已保存至本标签页":
      hasDailyDraft()?"草稿暂存于本页":"发布到双人手记";
  }
  function changed(newRequest=true) {
    $("modalError").textContent="";
    $("save").textContent="发布日常";
    if (newRequest) draft.requestId=publishingId();
    storeDailyText(draft);
    describe();
  }
  let url;
  function showPhoto() {
    if (url) URL.revokeObjectURL(url);
    url=draft.file?URL.createObjectURL(draft.file):null;
    preview.hidden=$("removeFile").hidden=!url;
    if (url) preview.src=url;
    else preview.removeAttribute("src");
    $("photoLabel").textContent=url?"换一张照片":"添加照片";
    $("missingPhoto").hidden=!draft.missing;
    input.rows=url?3:5;
  }
  input.oninput=()=>{draft.text=input.value;changed();};
  $("discardDaily").onclick=()=>{
    if (!confirm("要清空这篇未发布的日常吗？文字和所选照片都会从草稿中移除。")) return;
    draft.text=input.value=photo.value="";
    draft.file=null;
    draft.keep=keep.checked=draft.missing=false;
    $("discardDaily").hidden=true;
    $("modalTitle").textContent="写日常";
    showPhoto();
    changed();
    updateWritingButtons();
    input.focus();
  };
  keep.onchange=()=>{draft.keep=keep.checked;changed(false);};
  photo.onchange=()=>{
    if (!photo.files.length) return;
    const restoring=draft.missing;
    draft.file=photo.files[0];
    draft.missing=false;
    showPhoto();
    changed(!restoring);
  };
  $("removeFile").onclick=$("textOnly").onclick=()=>{
    draft.file=null;
    draft.missing=false;
    photo.value="";
    showPhoto();
    changed();
  };
  $("modal").addEventListener("close",()=>{
    if (url) URL.revokeObjectURL(url);
    if (!hasDailyDraft()&&dailyDraft===draft) clearDailyDraft();
    else updateWritingButtons();
  },{once:true});
  describe();
  showPhoto();
}
