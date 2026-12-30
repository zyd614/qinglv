"use strict";
const $ = id => document.getElementById(id);
const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const icons = () => window.lucide?.createIcons();
const escapeText = value => String(value ?? "").replace(/[&<>"']/g, ch =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const time = ms => new Date(ms).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const genders = ["女", "男", "保密"];
const colors = { rose: "樱粉", ocean: "雾蓝", sage: "薄荷", lilac: "紫藤", sunset: "晚霞" };
const textures = { paper: "柔雾", lines: "细线", blush: "渐变",grid:"方格",dots:"点阵" };
const moods = { "想你": "heart", "开心": "sun", "平静": "cloud", "抱抱": "hand-heart" };
let signingUp = false;
let toastTimer;
let version = 0;
let previewURL;
let saveAction;
let serverClockSkew=0;

// Templates keep inactive files out of the browser's preload scanner. Fetch each
// group in parallel, preserving the original cascade and classic script order.
const resourceLoads=new Map();
function loadGroup(id) {
  if (resourceLoads.has(id)) return resourceLoads.get(id);
  const template=$(id);
  const tasks=Array.from(template.content.children,source=>new Promise((resolve,reject)=>{
    const node=document.createElement(source.localName);
    node.onload=resolve;
    node.onerror=()=>reject(new Error("页面资源加载失败，请刷新重试。"));
    if (source.localName==="script") {
      node.async=false;
      node.src=source.getAttribute("src");
    } else {
      node.rel="stylesheet";
      node.href=source.getAttribute("href");
    }
    template.before(node);
  }));
  const ready=Promise.all(tasks).then(()=>{template.dataset.ready="true";});
  resourceLoads.set(id,ready);
  return ready;
}
let memberReady;
async function loadMember(user) {
  memberReady??=Promise.all(["memberStyles","chapterStyles","memberScripts"].map(loadGroup))
    .then(()=>bindAlbumViewer());
  if (user.role==="admin") await Promise.all([memberReady,loadGroup("adminScripts")]);
  else await memberReady;
}

function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => $("toast").hidden = true, 3100);
}

const memberVersions=new WeakMap();

// The base belongs to this request, even if another response renders first.
// Keep the partially assembled lists private until the last batch arrives.
async function readMember(response,base) {
  const token=response.headers.get("X-Encounter-Sync");
  const invalid=()=>{throw new Error("同步数据不完整，请刷新页面。");};
  if (response.status===204) {
    if (token!==memberVersions.get(base)) invalid();
    return base;
  }
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let pending="",manifest,complete=false;
  const lists={},original={...base,rows:base?.together?.rows,photos:base?.together?.photos};
  function receive(part) {
    if (complete) invalid();
    if (!manifest) {
      manifest=part;
      for (const key of Object.keys(manifest.counts)) lists[key]=[];
      return;
    }
    if (part==="end") {complete=true;return;}
    const [key,items]=part;
    for (const item of items) {
      if (!Array.isArray(item)) lists[key].push(item);
      else {
        const [start,count]=item;
        if (!original[key]||!Number.isInteger(start)||!Number.isInteger(count)||
            start<0||count<1||start+count>original[key].length) invalid();
        for (let i=start;i<start+count;i++) lists[key].push(original[key][i]);
      }
    }
  }
  try {
    while (true) {
      const {done,value}=await reader.read();
      if (done) break;
      const lines=(pending+decoder.decode(value,{stream:true})).split("\n");
      pending=lines.pop();
      for (const line of lines) receive(JSON.parse(line));
    }
  } finally {
    reader.releaseLock();
  }
  if (!complete||pending||decoder.decode()) invalid();
  const next={...(manifest.details||base),together:{...(manifest.activity||base?.together)}};
  for (const key of ["dailies","messages","wishes","rows","photos"]) {
    const list=lists[key]||original[key];
    if (!list||(lists[key]&&list.length!==manifest.counts[key])) invalid();
    if (key==="rows"||key==="photos") next.together[key]=list;
    else next[key]=list;
  }
  if (!next.user||!next.space) invalid();
  memberVersions.set(next,token);
  return next;
}

async function api(route, method = "GET", body = {}, reset = false) {
  const start=performance.now(),base=state;
  const canStream=typeof ReadableStream!=="undefined"&&typeof TextDecoder!=="undefined";
  const response = await fetch("/api/" + route, {
    method, signal:route.startsWith("game/")?globalThis.AbortSignal?.timeout?.(10000):undefined,
    headers: { "Content-Type": "application/json",
      ...(method==="GET"&&route.startsWith("game/")&&body.revision!=null&&{"X-Game-Revision":String(body.revision)}),
      ...(canStream && {"X-Encounter-Sync": reset?"v1":memberVersions.get(base)||"v1"}),
      ...(base?.space && { "X-Encounter-Space": base.space.id }),
      ...(base && { "X-Encounter-User": base.user.id || "admin" }) },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
  const serverTime=Number(response.headers.get("X-Server-Time"));
  if (serverTime && ["state","together/listen","together/letter","together/openletter","together/focus","together/availability"].includes(route))
    serverClockSkew=serverTime+(performance.now()-start)/2-Date.now();
  if (!response.ok) {
    const data=await response.json();
    if ((response.status === 401 || response.status === 412) && route !== "login" && state &&
        state.user.id===base?.user.id) signOut();
    throw Object.assign(new Error(data.error || "操作失败，请重试。"),{status:response.status});
  }
  if (!response.headers.has("X-Encounter-Sync")) return response.json();
  let next;
  try {
    next=await readMember(response,base);
  } catch (error) {
    // A write may already have committed. Recover with a read, never a replay.
    if (reset||state!==base) throw error;
    next=await api("state","GET",{},true);
  }
  let snapshot=base;
  while (base && snapshot!==state && method!=="GET") {
    if (!state || state.user.id!==base.user.id || state.space?.id!==next.space.id)
      throw new Error("当前账号或配对已变更，请刷新页面。");
    snapshot=state;
    next=await api("state");
  }
  return next;
}

function signOut() {
  resetAlbum();
  resetRecall();
  if ($("gameScripts").dataset.ready) resetGames();
  clearPostOffice();
  leaveMusic();
  clearChatDraft();
  stopChannel();
  state = null;
  version++;
  location.replace("/");
}

function setAuthMode(register) {
  signingUp = register;
  $("registration").hidden = !register;
  $("toRegister").setAttribute("aria-pressed", String(register));
  $("toLogin").setAttribute("aria-pressed", String(!register));
  $("authTitle").textContent = register ? "创建你的账号" : "欢迎回来";
  $("recoverPassword").hidden=register;
  $("usernameInput").placeholder = register ? "2–32 位，可使用中文" : "请输入账号";
  $("passwordInput").placeholder = register ? "至少 8 个字符" : "请输入密码";
  $("passwordInput").autocomplete = register ? "new-password" : "current-password";
  $("passwordInput").minLength = register ? 8 : 1;
  $("passwordInput").value = "";
  $("authSubmit").querySelector("span").textContent = register ? "注册并继续" : "登录相遇";
  $("formError").textContent = "";
  setPasswordVisible(false);
  enterPage([$("loginForm")],10);
}

function setPasswordVisible(show) {
  $("passwordInput").type = show ? "text" : "password";
  $("togglePassword").setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
  $("togglePassword").innerHTML = icon(show ? "eye-off" : "eye");
  icons();
}

$("togglePassword").onclick = () => setPasswordVisible($("passwordInput").type === "password");
$("toLogin").onclick = () => setAuthMode(false);
$("toRegister").onclick = () => setAuthMode(true);
$("loginForm").onsubmit = async event => {
  event.preventDefault();
  if ($("authSubmit").disabled) return;
  $("formError").textContent = "";
  $("authSubmit").disabled = true;
  version++;
  try {
    const body = Object.fromEntries(new FormData(event.currentTarget));
    const next = await api(signingUp ? "register" : "login", "POST", body);
    $("loginForm").reset();
    $("authSubmit").querySelector("span").textContent="正在打开空间…";
    await loadMember(next.user);
    window.scrollTo(0,0);
    render(next);
  } catch (error) { $("formError").textContent = error.message; }
  finally {
    $("authSubmit").disabled = false;
    $("authSubmit").querySelector("span").textContent=signingUp?"注册并继续":"登录相遇";
  }
};

function avatar(person) {
  const image = person.image ? `<img alt="" src="${escapeText(person.image)}">` : escapeText(person.avatar);
  return `<span class="avatar ${person.theme}">${image}</span>`;
}

function render(next) {
  if (!next.space||state?.space?.id!==next.space.id||state?.user.id!==next.user.id) {
    clearPostOffice();
    resetQuiz();
    resetDateBox();
    resetCoupons();
    resetAlbum();
    if ($("mapScripts").dataset.ready) resetTravel();
    if ($("scrapbookScripts").dataset.ready) resetScrapbook();
    if ($("gameScripts").dataset.ready) resetGames();
    resetCalendar();
    resetMoodPage();
    resetHundred();
    resetRecall();
    delete viewOptions.review;
    delete viewOptions.year;
    delete viewOptions.reportDay;
    delete viewOptions.reportCover;
    resetDuet();
    resetMailCenter();
    resetCompanion();
    resetCottage();
    resetCollection();
    resetWishFilters();
    resetDailyFilters();
    coverSelection=coverKey="";
    $("coverPhoto").replaceChildren();
    leaveMusic();
  }
  if (state&&(state.user.id!==next.user.id||state.space?.id!==next.space?.id)) clearChatDraft();
  version++;
  state = next;
  const { user, space } = state;
  const admin = user.role === "admin";
  document.body.dataset.gender = user.gender || "";
  document.body.dataset.theme = user.theme || "";
  document.body.dataset.background = user.background || "";
  applyLook(user);
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).getPropertyValue("--bg").trim();
  $("auth").hidden = true;
  $("signed").hidden = false;
  $("admin").hidden = !admin;
  $("me").hidden = $("themeSettingsButton").hidden = admin;
  $("pair").hidden = admin || !!space;
  $("nav").hidden = $("journal").hidden = !space;
  $("mailJump").hidden=!space;
  document.body.classList.toggle("backoffice",admin);
  if (admin) renderAdmin();
  else {
    renderCommunity();
    $("me").innerHTML = avatar(user);
    if (space) {
      renderJournal();
      if ($("viewer").open) syncAlbumViewer();
    }
    else renderPair();
  }
  connectChannel();
  updateSignals();
  icons();
}

async function refresh() {
  const startingVersion = version;
  if (state?.user.role==="admin") return;
  const result = await api("state");
  if (!state&&startingVersion===version) await loadMember(result.user);
  const listening=tab==="songs"&&music.joined&&state?.space?.id===result.space?.id;
  if (startingVersion === version && (listening||!$("modal").open) && (!$("viewer").open||tab==="album") && !hasLiveDraft()) {
    if (state && state.user.id !== result.user.id) return location.reload();
    if (result===state || (!memberVersions.has(result) && JSON.stringify(result)===JSON.stringify(state))) return;
    if (state?.space && result.space?.id===state.space.id && tab==="messages" && $("conversation") &&
        JSON.stringify(state.user)===JSON.stringify(result.user)) return syncMail(result);
    const paired = state && !state.space && result.space;
    render(result);
    if (paired) toast("配对成功");
  }
}

async function change(route, method = "POST", body = {}) {
  const next = await api(route, method, body);
  if (state && state.user.id !== next.user.id) return location.reload();
  render(next);
}

async function busy(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  try { await action(); }
  catch (error) {
    if ($("modal").open) $("modalError").textContent = error.message;
    else if ($("viewer").open) $($("photoThread").hidden?"photoStatus":"commentStatus").textContent=error.message;
    else toast(error.message);
  } finally { button.disabled = false; }
}

function chooseInvitation(receive) {
  $("sendMode").setAttribute("aria-pressed",String(!receive));
  $("receiveMode").setAttribute("aria-pressed",String(receive));
  $("sendPanel").hidden=receive;
  $("joinForm").hidden=!receive;
  const panel=receive?$("joinForm"):$("sendPanel");
  if (motionEnabled()) panel.animate([
    {opacity:0,transform:"perspective(800px) rotateX(-12deg) translateY(6px)"},
    {opacity:1,transform:"none"}
  ],{duration:290,easing:paperEase});
  if (receive) $("partnerCode").focus({preventScroll:true});
}
$("sendMode").onclick=()=>chooseInvitation(false);
$("receiveMode").onclick=()=>chooseInvitation(true);
function renderPair() {
  $("firstName").textContent = state.user.name;
  const invite = state.invite;
  $("inviteBox").hidden = !invite;
  $("inviteIntro").hidden = !!invite;
  $("checkPair").hidden = !invite;
  $("createCode").className = invite ? "link" : "primary wide";
  $("createCode").textContent = invite ? "换一个邀请码" : "生成邀请码";
  $("myCode").textContent = invite?.code.match(/.{4}/g).join("-") || "";
  $("expires").textContent = invite ? `${time(invite.expires)} 前有效 · 仅可使用一次` : "";
}

$("createCode").onclick = () => busy($("createCode"), async () => {
  if (state.invite && !confirm("生成新邀请码后，旧码会失效。确定更换吗？")) return;
  await change("invites");
});

$("copyCode").onclick = () => busy($("copyCode"), async () => {
  try {
    await navigator.clipboard.writeText($("myCode").textContent);
    toast("邀请码已复制，请私下发给另一半。");
  } catch {
    const range = document.createRange();
    range.selectNodeContents($("myCode"));
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    toast("已选中邀请码，请复制后发给另一半。");
  }
});

$("joinForm").onsubmit = async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button");
  const code = $("partnerCode").value.trim();
  $("joinError").textContent = "";
  if (button.disabled) return;
  if (!/^[A-Fa-f0-9]{12}$/.test(code.replace(/[\s-]/g,""))) {
    $("joinError").textContent = "请填写完整的 12 位邀请码。";
    return;
  }
  if (!confirm("确认这是另一半亲自发来的邀请码吗？配对后，你们会共享一本手记。")) return;
  button.disabled = true;
  try { await change("join", "POST", { code }); toast("配对成功"); }
  catch (error) { $("joinError").textContent = error.message; }
  finally { button.disabled = false; }
};
$("checkPair").onclick = () => busy($("checkPair"), async () => {
  await refresh();
  if (!state.space) toast("还在等待另一半加入。");
});
setInterval(() => {
  if (state && !$("pair").hidden && !document.hidden && !$("modal").open) {
    refresh().catch(() => {});
  }
}, 5000);

setInterval(() => {
  if (state?.space && !document.hidden && !$("modal").open && (!$("viewer").open||tab==="album") && !document.activeElement.matches("textarea, input")) {
    refresh().catch(() => {});
  }
}, 15000);

function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function birthdayText(birthday) {
  if (!birthday) return "未设置生日";
  const now = new Date();
  const next = new Date(now.getFullYear(), Number(birthday.slice(5,7))-1, Number(birthday.slice(8)));
  now.setHours(0,0,0,0);
  if (next < now) next.setFullYear(next.getFullYear() + 1);
  const days = Math.round((next-now)/86400000);
  return days ? `还有 ${days} 天` : "今天生日！";
}

const partner = () => Object.values(state.profiles).find(person => person.id !== state.user.id);
const tabLink = (target, label) => `<button class="link" data-tab="${target}">${label} ${icon("arrow-up-right")}</button>`;
const action = (name, label, glyph, style = "primary") => `<button class="${style}" data-action="${name}">${icon(glyph)} ${label}</button>`;

function renderJournal() {
  const { user, space } = state;
  const other = partner();
  $("couple").innerHTML = `<div class="avatars">${avatar(user)}${avatar(other)}</div>
    <div class="couple-name"><span>${escapeText(user.name)}</span>${icon("heart")}<span>${escapeText(other.name)}</span></div>
    <small data-presence></small>`;
  $("heartActions").innerHTML=action("post","写日常","pen-line")+
    doBtn("jumpUnread","发消息","message-circle","soft")+
    doBtn("kiss","想你一下","heart","icon")+
    `<a data-page="companion" href="${pagePath("companion")}" aria-label="陪伴时光" title="陪伴时光">${icon("moon-star")}<span>陪伴</span></a>`;
  $("days").textContent = daysTogether();
  $("since").textContent = "从 " + space.since.replaceAll("-", ".") + " 起";
  $("editDate").setAttribute("aria-label","修改相伴日期，当前为 "+space.since);
  $("welcome").hidden = tab !== "home";
  if (tab==="home") renderCover();
  for (const button of $("nav").querySelectorAll("button")) {
    if (button.dataset.tab === (pageInfo[tab][2]||tab)) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  renderBook();
}

function photo(entry) {
  return entry.image ? `<img loading="lazy" src="${escapeText(entry.image)}" class="photo" alt="日常照片">` : "";
}

function openEditor(title, fields, label, action, hint="") {
  if ($("modal").open) $("modal").close();
  if ($("modal").dataset.kind==="duet") $("save").disabled=false;
  $("modal").removeAttribute("data-kind");
  $("fields").innerHTML = fields;
  $("modalTitle").textContent = title;
  $("editHint").textContent = hint;
  $("modalError").textContent = "";
  $("save").textContent = label || "";
  $("save").hidden = !label;
  saveAction = action;
  icons();
  $("modal").showModal();
  $("fields").scrollTop = 0;
}

$("close").onclick = () => $("modal").close();
$("modal").onclose = () => {
  const kind=$("modal").dataset.kind;
  if (!$("modal").open&&kind==="duet") $("save").disabled=false;
  if (!$("modal").open&&["post","album","trip","postcard","calendar","ledger","wish","companion","collection","mood","shortcuts","duet","studio","daily","profile"].includes(kind)) {
    $("fields").replaceChildren();
    $("modal").removeAttribute("data-kind");
    saveAction=null;
    if (kind==="post"&&tab==="letters"&&state?.space) renderBook();
  }
  if (previewURL) URL.revokeObjectURL(previewURL);
  previewURL = null;
};
$("editor").onsubmit = event => {
  event.preventDefault();
  if (!saveAction) return;
  const data = Object.fromEntries(new FormData($("editor")));
  const action = saveAction;
  busy($("save"), async () => {
    $("modalError").textContent = "";
    await action(data);
    if (saveAction === action) $("modal").close();
  });
};

function radio(name, values, current, title) {
  return `<fieldset class="choices ${name==="theme" ? "colors" : ""}"><legend>${title}</legend>` +
    Object.entries(values).map(([value,label]) => `<label>
    <input type="radio" name="${name}" value="${value}" ${value===current?"checked":""}>
    <span>${name==="theme" ? `<b class="${value}"></b>` : ""}${label}</span></label>`).join("") + "</fieldset>";
}

function watchFile() {
  const input = $("upload");
  const preview = $("filePreview");
  const remove = $("removeFile");
  const photoMode = !$("profileName");
  const update = () => {
    if (previewURL) URL.revokeObjectURL(previewURL);
    const file = input.files[0];
    previewURL = file ? URL.createObjectURL(file) : null;
    const src = previewURL || (!photoMode && !$("clearAvatar").value && state.user.image);
    preview.hidden = !src;
    remove.hidden = !src;
    if (src) preview.src = src;
    if (photoMode) {
      $("photoLabel").textContent = src?"换一张照片":"添加照片";
      $("dailyInput").rows=src?3:5;
      $("modalError").textContent="";
    }
    else $("avatarFallback").hidden = !!src;
  };
  input.onchange = update;
  remove.onclick = () => {
    if (!photoMode) $("clearAvatar").value = "yes";
    input.value = "";
    update();
  };
  if (!photoMode) {
    $("profileAvatar").oninput = event => {
      $("avatarFallback").textContent = event.target.value || Array.from($("profileName").value)[0] || "♡";
    };
  } else {
    $("dailyInput").oninput = event => {
      $("dailyCount").textContent = event.target.value.length + " / 500";
      $("modalError").textContent = "";
    }
  }
  update();
}

const upload = '<input class="visually-hidden" id="upload" type="file" name="image" accept="image/jpeg,image/png,image/webp">';

async function prepareImage(file, longestSide) {
  if (!file?.size) return undefined;
  if (file.size > 24 * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(file.type)) {
    throw new Error("请使用不超过 24 MB 的 JPG、PNG 或 WebP 图片。");
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("无法打开这张图片。"); });
  const scale = Math.min(1, longestSide / Math.max(bitmap.width,bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1,Math.round(bitmap.width*scale));
  canvas.height = Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/webp", .86);
}

function editProfile() {
  const user = state.user;
  openEditor("个人设置", `<div class="identity-editor">
    <div class="avatar ${user.theme}"><span id="avatarFallback">${escapeText(user.avatar)}</span><img id="filePreview" alt="头像预览" hidden></div>
    <div><b>${escapeText(user.username)}</b>
      <div class="quick">${upload}<label class="link" for="upload">${icon("camera")}更换头像</label>
      <input id="clearAvatar" name="clear" type="hidden" value="">
      <button type="button" class="link" id="removeFile">移除</button></div></div></div>
    <div class="name-fields">
    <div><label for="profileName">昵称</label><input id="profileName" name="name" value="${escapeText(user.name)}" maxlength="20" required></div>
    <div><label for="profileAvatar">头像文字</label><input id="profileAvatar" name="avatar" maxlength="4" value="${escapeText(user.avatar)}"></div>
    </div>
    ${radio("gender",Object.fromEntries(genders.map(g=>[g,g])),user.gender,"性别")}
    <p class="sub">更改性别后会切换到对应的默认配色。</p>
    <label for="birthday">生日</label><input name="birthday" type="date" id="birthday" value="${user.birthday}" max="${localToday()}">
    <div class="row-buttons">${action("mail","邮箱与提醒","bell","link")}
      <button class="link" type="button" data-service="center">消息与空间管理</button></div>`,
    "保存资料", async data => {
      const image = await prepareImage(data.image, 440);
      if (!image && data.clear) data.image = "";
      else data.image = image;
      await change("profile","PATCH",data);
      toast("个人资料已更新。");
    });
  $("modal").dataset.kind="profile";
  watchFile();
}

function editTheme() {
  openStudio();
}

function editSince() {
  openEditor("在一起的日子", `<p class="sub">从这一天开始计算相伴天数，两个人会同时看到。</p>
   <label for="sinceDate">在一起的第一天</label><input name="since" id="sinceDate" type="date"
   value="${state.space.since}" max="${localToday()}" required>`,"保存纪念日",data=>change("anniversary","PATCH",data));
}

function compose() {
  const today=new Date();
  openEditor("写日常", `<div class="entry-date"><time>${today.getMonth()+1} 月 ${today.getDate()} 日　周${"日一二三四五六"[today.getDay()]}</time>
      <small id="dailyCount">0 / 500</small></div>
    <textarea name="content" id="dailyInput" aria-label="日常内容" maxlength="500" rows="5"
      placeholder="今天想记下什么？"></textarea>
    <div class="photo-zone">
      <img class="preview" id="filePreview" hidden alt="照片预览">
      <button type="button" class="icon" aria-label="移除照片" id="removeFile" hidden>${icon("x")}</button>
    </div>
    <div class="daily-attach">${upload}
      <label id="selectPhoto" for="upload">${icon("image-plus")}<span id="photoLabel">添加照片</span></label>
    </div>`,
    "发布日常", async data => {
      data.image = await prepareImage(data.image, 1920);
      if (!data.content.trim() && !data.image) throw new Error("写几句话或添加一张照片吧。");
      resetDailyFilters();
      await change("dailies","POST",data);
      toast("已记在你们的手记里。");
    },"发布到双人手记");
  $("modal").dataset.kind="daily";
  watchFile();
}

function editMail() {
  if (state.user.email) {
    openEditor("邮件提醒", `<p>已开启提醒 · ${escapeText(state.user.email)}</p><p class="sub">关闭后可以重新绑定其他邮箱。</p>`,
      "关闭邮件提醒",()=>change("email","DELETE"));
  } else if (!state.mailEnabled) {
    openEditor("邮件提醒", '<p>网站暂未配置发信服务，留言仍会保存在你们的信箱里。</p>');
  } else {
    openEditor("开启邮件提醒", `<p class="sub">对方留言时，向你验证过的邮箱发送提醒。邮件不包含留言原文。</p>
      <label for="email">个人邮箱</label><input name="email" type="email" id="email" autocomplete="email" required>
      <label for="mailCode">验证码</label>
      <div class="row"><input name="code" id="mailCode" inputmode="numeric" maxlength="6" required>
        <button class="soft" type="button" id="sendMailCode">发送验证码</button></div><p class="sub" id="sent"></p>`,
      "验证并开启",data=>change("email","POST",data));
    $("sendMailCode").onclick = () => busy($("sendMailCode"), async () => {
      if (!$("email").reportValidity()) return;
      await api("email","POST",{ email:$("email").value });
      $("sent").textContent = "验证码已发送，10 分钟内有效。";
      $("modalError").textContent = "";
    });
  }
}

$("themeSettingsButton").onclick = editTheme;
$("me").onclick = editProfile;
$("editDate").onclick = editSince;

$("logoutButton").onclick = () => busy($("logoutButton"), async () => {
  await api("logout","POST");
  signOut();
});

function navigate(target,historyMove=false) {
  if (!state?.space) return;
  if ($("modal").open) $("modal").close();
  if ($("viewer").open) $("viewer").close();
  routeTo(target,historyMove);
  window.scrollTo(0,0);
  renderCommunity();
  renderJournal();
  icons();
  refresh().catch(error => toast(error.message));
}
$("home").onclick = () => navigate("home");

window.addEventListener("popstate",()=> {
  if (state?.space) navigate(currentPage(),true);
  else tab=currentPage();
});
document.addEventListener("click", event => {
  const anchor=event.target.closest("a[data-page]");
  if (anchor && state?.space && !event.ctrlKey && !event.shiftKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    if (anchor.dataset.day&&anchor.dataset.page==="calendar") return goCalendarDay(anchor.dataset.day);
    if (anchor.dataset.day&&anchor.dataset.page==="moods") return openMoodDay(anchor.dataset.day);
    return navigate(anchor.dataset.page);
  }
  const button = event.target.closest("button");
  if (!button || !state) return;
  if (button.dataset.ops) return onAdminClick(button,event);
  if (button.dataset.service) return onServiceClick(button,event);
  if (state.user.role==="admin") return;
  const data = button.dataset;
  if (data.do && (state.space || ["personalZip","clearPersonal","closeAccount"].includes(data.do))) {
    event.preventDefault();
    return handleExplore(button);
  }
  if (handleJournalClick(button, event)) return;
  if (data.tab) return navigate(data.tab);
  if (data.action) {
    event.preventDefault();
    return {post:compose,profile:editProfile,mail:editMail}[data.action]();
  }
  if (data.mood) return busy(button,()=>quickMood(data.mood));
  if (data.report && confirm("确认提交审核吗？管理员将能查看这条内容及其照片或语音，并可将它删除。")) {
    return busy(button,async ()=>{
      await change("reports","POST",{id:data.report});
      toast("已提交管理员审核。");
    });
  }
});

$("page").onsubmit = sendNote;
$("page").addEventListener("input", journalInput);
$("page").addEventListener("keydown", journalKeys);
$("exitPhoto").onclick = () => $("viewer").close();
$("previousPhoto").onclick = () => stepPhoto(-1);
$("nextPhoto").onclick = () => stepPhoto(1);
$("viewer").onkeydown = event => {
  if (event.target.matches("input,textarea")) return;
  if (event.key === "ArrowLeft") stepPhoto(-1);
  if (event.key === "ArrowRight") stepPhoto(1);
};

document.addEventListener("visibilitychange", () => {
  if (document.hidden || !state || $("modal").open) return;
  const draft = $("noteForm")?.querySelector("textarea");
  if (!draft?.value) refresh().catch(()=>{});
});
icons();
initCommunity();
refresh().catch(error=>{
  if (error.status!==401&&!state) $("formError").textContent=error.message;
});
