"use strict";
const $ = id => document.getElementById(id);
const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const icons = () => window.lucide?.createIcons();
const escapeText = value => String(value ?? "").replace(/[&<>"']/g, ch =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const time = ms => new Date(ms).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const genders = ["女", "男", "保密"];
const colors = { rose: "樱粉", ocean: "雾蓝", sage: "薄荷", lilac: "紫藤", sunset: "晚霞" };
const textures = { paper: "柔雾", lines: "细线", blush: "渐变" };
const moods = { "想你": "heart", "开心": "sun", "平静": "cloud", "抱抱": "hand-heart" };
let state = null;
let tab = "home";
let signingUp = false;
let toastTimer;
let version = 0;
let previewURL;
let saveAction;

function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => $("toast").hidden = true, 3100);
}

async function api(route, method = "GET", body = {}) {
  const response = await fetch("/api/" + route, {
    method, headers: { "Content-Type": "application/json",
      ...(state && { "X-Encounter-User": state.user.id || "admin" }) },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) {
    if ((response.status === 401 || response.status === 412) && route !== "login" && state) signOut();
    throw new Error(data.error || "操作失败，请重试。");
  }
  return data;
}

function signOut() {
  state = null;
  version++;
  location.replace(location.pathname);
}

function setAuthMode(register) {
  signingUp = register;
  $("registration").hidden = !register;
  $("toRegister").setAttribute("aria-pressed", String(register));
  $("toLogin").setAttribute("aria-pressed", String(!register));
  $("authTitle").textContent = register ? "创建你的账号" : "欢迎回来";
  $("authCopy").textContent = register ? "注册后就可以发送或接受另一半的邀请。" : "登录后，翻开你们的生活手记。";
  $("usernameInput").placeholder = register ? "2–32 位，可使用中文" : "请输入账号";
  $("passwordInput").placeholder = register ? "至少 8 个字符" : "请输入密码";
  $("passwordInput").autocomplete = register ? "new-password" : "current-password";
  $("passwordInput").minLength = register ? 8 : 1;
  $("passwordInput").value = "";
  $("authSubmit").querySelector("span").textContent = register ? "注册并继续" : "登录相遇";
  $("formError").textContent = "";
  setPasswordVisible(false);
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
  try {
    const body = Object.fromEntries(new FormData(event.currentTarget));
    const next = await api(signingUp ? "register" : "login", "POST", body);
    $("loginForm").reset();
    render(next);
    window.scrollTo(0,0);
  } catch (error) { $("formError").textContent = error.message; }
  finally { $("authSubmit").disabled = false; }
};

function avatar(person) {
  const image = person.image ? `<img alt="" src="${escapeText(person.image)}">` : escapeText(person.avatar);
  return `<span class="avatar ${person.theme}">${image}</span>`;
}

function render(next) {
  version++;
  state = next;
  const { user, space } = state;
  const admin = user.role === "admin";
  document.body.dataset.gender = user.gender || "";
  document.body.dataset.theme = user.theme || "";
  document.body.dataset.background = user.background || "";
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).getPropertyValue("--bg").trim();
  $("auth").hidden = true;
  $("signed").hidden = false;
  $("admin").hidden = !admin;
  $("me").hidden = $("themeSettingsButton").hidden = admin;
  $("pair").hidden = admin || !!space;
  $("nav").hidden = $("journal").hidden = !space;
  if (admin) renderAdmin();
  else {
    $("me").innerHTML = avatar(user);
    if (space) renderJournal();
    else renderPair();
  }
  icons();
}

async function refresh() {
  const startingVersion = version;
  const result = await api("state");
  const draft = $("page").querySelector("textarea, input");
  if (startingVersion === version && !$("modal").open && !draft?.value) {
    if (state && state.user.id !== result.user.id) return location.reload();
    if (JSON.stringify(result) === JSON.stringify(state)) return;
    const paired = state && !state.space && result.space;
    render(result);
    if (paired) toast("配对成功，欢迎来到你们的空间！");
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
    else toast(error.message);
  } finally { button.disabled = false; }
}

function renderPair() {
  $("firstName").textContent = state.user.name;
  const invite = state.invite;
  $("inviteBox").hidden = !invite;
  $("createCode").className = invite ? "link" : "primary";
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
  try { await change("join", "POST", { code }); toast("配对成功，写下第一条日常吧。"); }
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
  if (state?.space && !document.hidden && !$("modal").open && !$("page").contains(document.activeElement)) {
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
    <div class="couple-name"><span>${escapeText(user.name)}</span>${icon("heart")}<span>${escapeText(other.name)}</span></div>`;
  $("days").textContent = Math.max(1, Math.round((Date.parse(localToday())-Date.parse(space.since))/86400000)+1);
  $("since").textContent = "从 " + space.since.replaceAll("-", ".") + " 开始";
  $("welcome").hidden = tab !== "home";
  for (const button of $("nav").querySelectorAll("button")) {
    if (button.dataset.tab === tab) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  $("page").innerHTML = {home:homePage,dailies:dailyPage,messages:messagePage,wishes:wishPage}[tab]();
}

function meta(record) {
  const author = state.profiles[record.author];
  const label = record.reported ? "已反馈" : "向管理员反馈";
  return `<div class="meta">${avatar(author)}<div><strong>${escapeText(author.name)}</strong>
    <time>${time(record.createdAt)}</time></div>
    <button class="icon" data-report="${record.id}" title="${label}" aria-label="${label}" ${record.reported ? "disabled" : ""}>${icon(record.reported ? "check" : "flag")}</button></div>`;
}

function photo(entry) {
  return entry.image ? `<img loading="lazy" src="${escapeText(entry.image)}" class="photo" alt="日常照片">` : "";
}

function posts(entries) {
  if (!entries.length) return `<div class="empty"><img src="/cranes.svg" alt=""><h3>今天，想记住什么？</h3>
    <p>一张晚霞的照片，一顿好吃的饭，或是一句刚刚想到的话。</p>${action("post","写第一篇日常","feather","soft")}</div>`;
  return entries.map(entry => `<article class="post">${meta(entry)}
    ${entry.content ? `<p>${escapeText(entry.content)}</p>` : ""}${photo(entry)}</article>`).join("");
}

function homePage() {
  const other = partner();
  const { user, dailies, wishes, messages } = state;
  const rows = [user, other].map(person => `<div class="birthday">${avatar(person)}<span>${escapeText(person.name)}</span>
    <span class="sub">${birthdayText(person.birthday)}</span></div>`).join("");
  const last = messages[0];
  const mood = other.mood ? `${escapeText(other.name)} 的心情 · ${escapeText(other.mood)}` : "选一个此刻的心情，让对方看到。";
  return `<div class="dashboard">
    <div class="stack">
      <section class="card">
        <div class="section-head"><h2>${icon("book-heart")}生活手记</h2>${action("post","发日常","plus")}</div>
        ${posts(dailies.slice(0,3))}${dailies.length>3 ? tabLink("dailies","查看全部日常") : ""}
      </section>
      <section class="card">
        <div class="section-head"><h2>${icon("sparkles")}一起完成</h2>${tabLink("wishes","全部心愿")}</div>
        ${wishes.length ? wishRows(wishes.slice(0,3)) : '<p class="sub">先写下一个想和对方一起做的事吧。</p>'}
      </section>
    </div>
    <aside class="stack">
      <section class="card">
        <div class="section-head"><h2>${icon("sun")}此刻心情</h2></div>
        <p class="sub">${mood}</p>
        <div class="moods">${Object.entries(moods).map(([name,glyph]) =>
          `<button data-mood="${name}" aria-pressed="${user.mood===name}">${icon(glyph)}${name}</button>`).join("")}</div>
        <p class="sub">${user.mood ? "我的心情 · " + escapeText(user.mood) : "你的心情会显示在对方的首页。"}</p>
      </section>
      <section class="card">
        <div class="section-head"><h2>${icon("mail")}两人信箱</h2>${tabLink("messages","写留言")}</div>
        <p class="sub">${last ? escapeText(state.profiles[last.author].name) + " · " + time(last.createdAt) : "还没有留言，给另一半留个惊喜吧。"}</p>
        ${last ? `<p class="excerpt">${escapeText(last.content)}</p>` : ""}
      </section>
      <section class="card">
        <div class="section-head"><h2>${icon("cake")}生日提醒</h2>${action("profile","设置","pencil","link")}</div>
        ${rows}
      </section>
    </aside>
  </div>`;
}

function dailyPage() {
  return `<div class="stream">
    <div class="section-head"><div><h1>我们的日常</h1><p class="sub">写下了 ${state.dailies.length} 篇手记</p></div>
    ${action("post","发日常","plus")}</div>
    <section class="card">${posts(state.dailies)}</section></div>`;
}

function messagePage() {
  const notes = state.messages.map(note => `<article class="note ${note.author === state.user.id ? "mine" : ""}">
      ${meta(note)}<p class="bubble">${escapeText(note.content)}</p></article>`).join("");
  return `<div class="stream">
    <div class="section-head"><div><h1>两人信箱</h1><p class="sub">写几句话，留给 ${escapeText(partner().name)}。</p></div>
      ${action("mail",state.user.email ? "邮件提醒已开启" : "邮件提醒","bell","soft")}</div>
    <section class="card">
      <form id="noteForm"><textarea name="content" aria-label="留言" placeholder="今天想对你说……" maxlength="300" required></textarea>
        <div class="row-buttons"><span class="sub">对方进入信箱就能看到</span><button class="primary">${icon("send")}发送留言</button></div>
      </form>
      ${notes || `<div class="empty">${icon("mail-open")}<h3>这里等着你们的第一封信</h3></div>`}
    </section></div>`;
}

function wishRows(items) {
  return items.map(item => `<div class="wish ${item.completed?"done":""}">
    <button class="check" data-toggle="${item.id}" aria-pressed="${item.completed}" aria-label="${item.completed?"撤销完成":"标为完成"}">${item.completed?icon("check"):""}</button>
    <p>${escapeText(item.content)}</p><button class="icon" data-remove="${item.id}" aria-label="删除心愿">${icon("x")}</button></div>`).join("");
}

function wishPage() {
  const completed = state.wishes.filter(w => w.completed).length;
  return `<div class="stream">
    <div class="section-head"><div><h1>我们的心愿</h1><p class="sub">已完成 ${completed} / ${state.wishes.length} 个心愿</p></div></div>
    <section class="card">
      <form class="row" id="wishForm"><input name="content" maxlength="100" aria-label="心愿" placeholder="想和你一起……" required>
        <button class="primary">${icon("plus")}添加</button></form>
      ${wishRows(state.wishes) || `<div class="empty">${icon("sparkles")}<h3>把想做的事写下来</h3><p>看一次日出，去一座没有去过的城市。</p></div>`}
    </section></div>`;
}

function renderAdmin() {
  const { users, spaces, reports } = state;
  $("metrics").innerHTML = [["注册用户",users.length],["双人空间",spaces.length],["待审核",reports.length]]
    .map(([label,n]) => `<div class="metric">${label}<strong>${n}</strong></div>`).join("");
  $("reports").innerHTML = reports.map(item => `<article class="report">
    <div class="sub">${escapeText(item.reporter)} 反馈了 ${escapeText(item.author)} 的${item.kind==="messages"?"留言":"日常"} · ${time(item.createdAt)}</div>
    <p>${escapeText(item.content)}</p>${photo(item)}
    <button class="outline" data-decision="dismiss" data-entry="${item.id}">保留内容</button>
    <button class="primary danger" data-decision="remove" data-entry="${item.id}">删除内容</button></article>`).join("") || '<div class="empty">暂无待处理的反馈</div>';
  showPeople();
}

function showPeople() {
  const search = $("search").value.trim().toLowerCase();
  const pairs = new Map();
  for (const user of state.users) {
    if (!user.spaceId) continue;
    if (!pairs.has(user.spaceId)) pairs.set(user.spaceId, []);
    pairs.get(user.spaceId).push(user);
  }
  $("people").innerHTML = state.users.filter(user => (user.name + " " + user.username).toLowerCase().includes(search))
    .map(user => {
      const other = pairs.get(user.spaceId)?.find(person => person.id !== user.id);
      return `<div class="person"><div><strong>${escapeText(user.name)} · ${escapeText(user.username)}</strong>
        <small>${other ? "已与 " + escapeText(other.username) + " 配对" : "未配对"} · ${time(user.createdAt)} 注册</small></div>
        <span>${user.disabled ? "已停用" : "正常"}</span>
        <button class="outline" data-disable="${user.id}">${user.disabled?"恢复":"停用"}</button></div>`;
    }).join("") || '<div class="empty">暂无用户</div>';
}
$("search").oninput = showPeople;

function openEditor(title, fields, label, action) {
  if ($("modal").open) $("modal").close();
  $("fields").innerHTML = fields;
  $("modalTitle").textContent = title;
  $("modalError").textContent = "";
  $("save").textContent = label || "";
  $("save").hidden = !label;
  saveAction = action;
  icons();
  $("modal").showModal();
}

$("close").onclick = () => $("modal").close();
$("modal").onclose = () => {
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
  $("upload").onchange = event => {
    if (previewURL) URL.revokeObjectURL(previewURL);
    const file = event.target.files[0];
    $("filePreview").hidden = !file;
    if (file) {
      previewURL = URL.createObjectURL(file);
      $("filePreview").src = previewURL;
    }
  };
}

const upload = `<input id="upload" type="file" name="image" accept="image/jpeg,image/png,image/webp">
  <img alt="预览" class="preview" id="filePreview" hidden>`;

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
  openEditor("个人设置", `<div class="meta">${avatar(user)}<div>登录账号 · ${escapeText(user.username)}</div></div>
    <label for="profileName">昵称</label><input id="profileName" name="name" value="${escapeText(user.name)}" maxlength="20" required>
    ${radio("gender",Object.fromEntries(genders.map(g=>[g,g])),user.gender,"性别")}
    <p class="sub">修改性别会应用对应的默认配色，仍可单独调整主题。</p>
    <label for="birthday">生日</label><input name="birthday" type="date" id="birthday" value="${user.birthday}" max="${localToday()}">
    <label for="profileAvatar">头像文字</label><input id="profileAvatar" name="avatar" maxlength="4" value="${escapeText(user.avatar)}">
    <label for="upload">更换头像图片</label>${upload}
    ${user.image ? '<label><input name="clear" type="checkbox"> 移除图片，显示头像文字</label>' : ""}
    <div class="row-buttons">${action("mail","邮箱与提醒","bell","link")}</div>`,
    "保存资料", async data => {
      const image = await prepareImage(data.image, 440);
      if (!image && data.clear) data.image = "";
      else data.image = image;
      await change("profile","PATCH",data);
      toast("个人资料已更新。");
    });
  watchFile();
}

function editTheme() {
  const user = state.user;
  openEditor("主题与背景", `<p class="sub">主题只影响自己的界面，换设备登录也会保留。</p>
    ${radio("theme",colors,user.theme,"主题色")}
    ${radio("background",textures,user.background,"背景")}`, "保存主题",
    data => change("profile","PATCH",data));
}

function editSince() {
  openEditor("在一起的日子", `<p class="sub">从这一天开始计算相伴天数，两个人会同时看到。</p>
   <label for="sinceDate">在一起的第一天</label><input name="since" id="sinceDate" type="date"
   value="${state.space.since}" max="${localToday()}" required>`,"保存纪念日",data=>change("anniversary","PATCH",data));
}

function compose() {
  openEditor("记录日常", `<textarea name="content" id="dailyInput" aria-label="日常内容" maxlength="500" rows="5"
    placeholder="今天有什么想和对方分享？"></textarea><label for="upload">添加照片</label>${upload}`,
    "发布日常", async data => {
      data.image = await prepareImage(data.image, 1920);
      if (!data.content.trim() && !data.image) throw new Error("写几句话或添加一张照片吧。");
      await change("dailies","POST",data);
      toast("已记在你们的手记里。");
    });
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
$("reloadAdmin").onclick = () => busy($("reloadAdmin"),refresh);
$("logoutButton").onclick = () => busy($("logoutButton"), async () => {
  await api("logout","POST");
  signOut();
});

function navigate(target) {
  if (!state?.space) return;
  tab = target;
  renderJournal();
  icons();
  window.scrollTo(0,0);
  refresh().catch(error => toast(error.message));
}
$("home").onclick = () => navigate("home");

document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button || !state) return;
  const data = button.dataset;
  if (data.tab) return navigate(data.tab);
  if (data.action) {
    event.preventDefault();
    return {post:compose,profile:editProfile,mail:editMail}[data.action]();
  }
  if (data.mood) return busy(button,()=>change("mood","PATCH",{mood:state.user.mood===data.mood?"":data.mood}));
  if (data.toggle) {
    const item = state.wishes.find(wish=>wish.id===data.toggle);
    return busy(button,()=>change("wishes/"+item.id,"PATCH",{completed:!item.completed}));
  }
  if (data.remove && confirm("确定从你们的心愿单里删除这一项吗？")) {
    return busy(button,()=>change("wishes/"+data.remove,"DELETE"));
  }
  if (data.report && confirm("确认将这条内容提交给管理员审核吗？管理员将能查看这条内容及其附图，并可将它删除。")) {
    return busy(button,async ()=>{
      await change("reports","POST",{id:data.report});
      toast("已提交管理员审核。");
    });
  }
  if (data.disable) {
    const user = state.users.find(u=>u.id===data.disable);
    if (confirm(`确认${user.disabled?"恢复":"停用"}账号「${user.username}」吗？`)) {
      return busy(button,()=>change("admin/users/"+user.id,"PATCH",{disabled:!user.disabled}));
    }
  }
  if (data.decision && confirm(data.decision==="remove" ? "删除后双方都无法恢复，确定删除吗？" : "保留该内容并结束审核吗？")) {
    return busy(button,()=>change("admin/reports/"+data.entry,"PATCH",{decision:data.decision}));
  }
});

$("page").onsubmit = event => {
  event.preventDefault();
  const form = event.target;
  const content = new FormData(form).get("content").trim();
  if (!content) return toast("请填写内容。");
  const message = form.id === "noteForm";
  busy(form.querySelector("button"), async () => {
    await change(message ? "messages" : "wishes","POST",{content});
    toast(message ? "留言已送达信箱。" : "已加入心愿单。");
  });
};

document.addEventListener("visibilitychange", () => {
  if (document.hidden || !state || $("modal").open) return;
  const draft = $("page").querySelector("textarea, input");
  if (!draft?.value) refresh().catch(()=>{});
});
icons();
refresh().catch(()=>{});
