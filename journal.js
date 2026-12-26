"use strict";

const journalUI = {
  dailyMode: "timeline", dailyDate: "", dailyMonth: "", dailyFilter: "all",
  mailMode: "all", mailSearch: "", wishMode: "all", wishCategory: "全部",
  draft: "", viewerId: null, newPage: true, mailBottom: false, calendarOpen: false,
};

const wishKinds = {
  "日常": "coffee", "旅行": "plane", "美食": "utensils",
  "约会": "ticket", "成长": "sprout", "纪念": "gift",
};
const moodColors = ["peach","honey","sky","lilac"];
const pad = value => String(value).padStart(2, "0");
const dateKey = ms => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
};
const dayLabel = date => `${+date.slice(5,7)} 月 ${+date.slice(8)} 日`;
const clockText = ms => new Date(ms).toLocaleTimeString("zh-CN", { hour:"2-digit", minute:"2-digit", hour12:false });
const dayTitle = key => key === localToday() ? "今天" :
  (key.slice(0,4) === localToday().slice(0,4) ? "" : key.slice(0,4)+" 年 ") + dayLabel(key);
const photos = () => state.dailies.filter(post => post.image);
const ownAnswer = () => state.messages.find(note => note.day === state.prompt.day && note.author === state.user.id);
const dailyAnswers = () => state.messages.filter(note => note.day === state.prompt.day);

function cmd(key, label, glyph, style = "soft", value = "") {
  return `<button type="button" class="${style}" data-cmd="${key}" data-value="${escapeText(value)}"
    title="${escapeText(label)}" aria-label="${escapeText(label)}">${glyph ? icon(glyph) : ""}${style.includes("icon") ? "" : escapeText(label)}</button>`;
}

function segments(key, values, selected, label) {
  return `<div class="segments" role="group" aria-label="${label}">${values.map(([value,name,glyph]) =>
    `<button type="button" data-cmd="${key}" data-value="${value}" aria-pressed="${value===selected}">${glyph ? icon(glyph) : ""}${name}</button>`
  ).join("")}</div>`;
}

function renderBook() {
  const arriving=journalUI.newPage;
  const shortcutsOpen=!arriving&&document.querySelector(".home-links")?.open;
  const log = $("conversation");
  const fromEnd = log ? log.scrollHeight - log.scrollTop - log.clientHeight : 0;
  const previousScroll = log?.scrollTop || 0;
  $("journal").dataset.page = tab;
  document.title=pageInfo[tab][0]+" · "+state.site.title;
  $("page").innerHTML = renderSection();
  if (shortcutsOpen&&tab==="home") document.querySelector(".home-links").open=true;
  afterSection();
  if (tab === "messages") {
    const pane = $("conversation");
    pane.scrollTop = journalUI.newPage || journalUI.mailBottom || fromEnd < 60 ? pane.scrollHeight : previousScroll;
    journalUI.mailBottom = false;
  }
  journalUI.newPage = false;
  updateSignals();
  checkReadSoon();
  icons();
  if (arriving) animateJournal();
}

function recordActions(item) {
  const label = item.starred ? "取消收藏" : "收藏";
  return `<div class="record-actions">
    ${tab==="messages"?doBtn("replyNote","引用回复","reply","icon",item.id)+doBtn("reactNote","表情回应","smile-plus","icon",item.id):""}
    <button type="button" data-star="${item.id}" aria-pressed="${item.starred}" title="${label}" aria-label="${label}">${icon("star")}</button>
    <button type="button" data-report="${item.id}" title="${item.reported?"已反馈":"向管理员反馈"}"
      aria-label="${item.reported?"已反馈":"向管理员反馈"}" ${item.reported?"disabled":""}>${icon(item.reported?"check":"flag")}</button>
  </div>`;
}

function imageButton(item, style = "snapshot") {
  return `<button type="button" data-photo="${item.id}" class="${style}" aria-label="查看${escapeText(state.profiles[item.author].name)}的照片">
    <img loading="lazy" alt="${escapeText(item.content.slice(0,60) || "日常照片")}" src="${escapeText(item.image)}">
  </button>`;
}

function authorStamp(item) {
  const profile = state.profiles[item.author];
  return `<div class="meta">${avatar(profile)}<div><strong>${escapeText(profile.name)}</strong>
    <time>${dayTitle(dateKey(item.createdAt))} · ${clockText(item.createdAt)}</time></div>${recordActions(item)}</div>`;
}

function postCard(item, home = false) {
  return `<article class="post paper ${home?"preview-post":""}">${authorStamp(item)}
    ${item.image ? home&&item.id===$("coverPhoto").dataset.photoId?
      '<button type="button" class="link diary-original" data-photo="'+item.id+'">查看原图</button>':imageButton(item) : ""}
    ${item.content ? `<p>${escapeText(item.content)}</p>` : ""}</article>`;
}

function promptCard() {
  const answers = dailyAnswers();
  const responded = ownAnswer();
  const label = responded ? "查看回答" : answers.length ? "我也来答" : "写下回答";
  return `<section class="prompt paper">
    <div class="ribbon">${icon("messages-square")} 今日一问 <time>${state.prompt.day.slice(5).replace("-"," / ")}</time></div>
    <h3>${escapeText(state.prompt.question)}</h3>
    <div class="prompt-bottom">
      <div class="respondents">${[state.user,partner()].map(p => `<span class="${answers.some(a=>a.author===p.id)?"has-reply":""}">${avatar(p)}</span>`).join("")}
        <small>${answers.length} / 2 人已答</small></div>
      ${cmd(responded?"todayAnswers":"answer",label,responded?"arrow-right":"pen-line","link")}
    </div></section>`;
}

function moodCard() {
  const other = partner();
  const line = other.mood ? `${escapeText(other.name)} 此刻的心情 · ${escapeText(other.mood)}` : `等 ${escapeText(other.name)} 来分享心情`;
  return `<section class="mood-paper paper">
    <div class="paper-head"><h2>此刻心情</h2><small>${state.user.mood ? "我 · "+escapeText(state.user.mood) : "选一个心情"}</small></div>
    <div class="moods">${Object.entries(moods).map(([name,glyph],i) =>
      `<button class="${moodColors[i]}" data-mood="${name}" aria-pressed="${state.user.mood===name}">${icon(glyph)}${name}</button>`).join("")}</div>
    <div class="other-mood">${avatar(other)}<p>${line}</p></div></section>`;
}

function homePage() {
  const { dailies, messages, wishes, user } = state;
  const other = partner();
  const note = messages.find(item => item.author===other.id && !item.question);
  const pending = wishes.filter(wish => !wish.completed);
  const next = pending.filter(w => w.due).sort((a,b)=>a.due.localeCompare(b.due))[0] || pending[0];
  return todayTogether()+`<div class="home-grid">
    <div class="home-column">
      <section class="home-diary">
        <div class="paper-head"><h2>最近的日常</h2><div class="quick">${dailies.length?tabLink("dailies","全部")+action("post","写日常","plus"):tabLink("dailies","日常手记")}</div></div>
        ${dailies.length ? dailies.slice(0,2).map(r=>postCard(r,true)).join("") :
          '<div class="first-line"><p>今天，想给对方留点什么？</p>'+action("post","写下第一篇","pen-line","link")+'</div>'}
      </section>
      <section class="postcard paper">
        <div><div class="ribbon">${icon("mail")} ${note ? "来自 " + escapeText(other.name) : "两人信箱"}</div>
          <p class="excerpt">${note ? escapeText(noteSummary(note)) : "有些话，写下来留给对方慢慢读。"}</p>
          ${tabLink("messages",note?"去回信":"写一封信")}</div>
        <img src="/letters.svg" alt="">
      </section>
    </div>
    <aside class="home-column">
      ${promptCard()}${moodCard()}${partnerNews()}
      <details class="home-links"><summary>更多常用入口 ${icon("chevron-down")}</summary><div class="more-together">
        ${goPage("dates","双人约会票","link","tickets")}
        ${goPage("songs","音乐空间","link","disc-3")}
        ${goPage("trips","旅行足迹","link","route")}
        ${goPage("letters","时光邮局","link","mailbox")}
        ${goPage("album","双人相册","link","images")}
        ${goPage("calendar","共享日历","link","calendar-days")}
        ${goPage("gifts","惊喜礼盒","link","gift")}
        ${goPage("distance","两地之间","link","map-pinned")}
        ${goPage("datebox","抽个约会","link","dices")}
        ${goPage("yearbook","年度回忆册","link","book-heart")}
        ${goPage("wishes","心愿单","link","sparkles")}
        ${goPage("kiss","想念往来","link","heart")}
      </div></details>
      <section class="paper upcoming">
        <div class="paper-head"><h2>一起期待</h2>${cmd("profile","设置生日","pencil","icon")}</div>
        ${[user,other].map(p=>`<div class="occasion">${icon("cake-slice")}
          <span>${escapeText(p.name)}的生日</span><small>${birthdayText(p.birthday)}</small></div>`).join("")}
        <button class="occasion" data-tab="wishes">${icon("sparkles")}<span>${next ? escapeText(next.content) : "写个新心愿"}</span>
          <small>${next?.due ? dayLabel(next.due) : "心愿单"} ${icon("chevron-right")}</small></button>
      </section>
    </aside>
  </div>`;
}

function emptyDiary(filtered) {
  return `<div class="empty paper">
    <img src="/camera.svg" alt=""><h3>${filtered?"这里还没有手记":"第一篇日常，留给今天"}</h3>
    <p>${filtered?"换个日期或筛选条件，看看其他回忆。":"下班路上的晚霞、刚出炉的面包，或是刚才想起对方的那个瞬间。"}</p>
    ${filtered?cmd("resetDiary","查看全部","rotate-ccw"):action("post","记录这一刻","feather","soft")}</div>`;
}

function monthGrid() {
  const month = journalUI.dailyMonth || localToday().slice(0,7);
  const [year,m] = month.split("-").map(Number);
  const length = new Date(year,m,0).getDate();
  const blanks = (new Date(year,m-1,1).getDay()+6)%7;
  const dates = new Set(state.dailies.map(item => dateKey(item.createdAt)));
  return `<section class="calendar paper ${journalUI.calendarOpen?"opened":""}">
    <div class="paper-head"><h3>${year} 年 ${m} 月</h3><div>
      ${cmd("month","上个月","chevron-left","icon","-1")}
      ${cmd("month","下个月","chevron-right","icon","1")}</div></div>
    <div class="dates">${Array.from("一二三四五六日").map(d=>`<span>${d}</span>`).join("")}
      ${"<i></i>".repeat(blanks)}
      ${Array.from({length},(_,i)=>{
        const key=month+"-"+pad(i+1);
        const has=dates.has(key);
        return `<button data-cmd="day" data-value="${key}" title="${key}" class="${key===localToday()?"current":""}"
          aria-pressed="${journalUI.dailyDate===key}" ${has?"":"disabled"}>${i+1}</button>`;
      }).join("")}
    </div>
    <div class="calendar-foot"><span>有记录的日子</span>${cmd("month","回到本月","","link","0")}</div>
  </section>`;
}

function filteredDays() {
  const {dailyDate,dailyFilter} = journalUI;
  return state.dailies.filter(post =>
    (!dailyDate || dateKey(post.createdAt)===dailyDate) &&
    (dailyFilter==="all" || (dailyFilter==="stars" ? post.starred : (post.author===state.user.id)===(dailyFilter==="mine"))));
}

function datedTimeline(items) {
  let previous="";
  return items.map(item=>{
    const key=dateKey(item.createdAt);
    const date=key===previous ? "" : `<div class="day-stamp"><strong>${key.slice(8)}</strong><span>${+key.slice(5,7)} 月</span></div>`;
    previous=key;
    return `<div class="day-row"><div class="rail">${date}</div>${postCard(item)}</div>`;
  }).join("");
}

function dailyPage() {
  const {dailyMode,dailyFilter,dailyDate}=journalUI;
  const items=filteredDays();
  const pictures=items.filter(item=>item.image);
  const allPhotos=photos();
  const timeline=dailyMode==="timeline";
  const gallery=pictures.map(item=>`<figure>${imageButton(item,"tile")}<figcaption>${dayTitle(dateKey(item.createdAt))} · ${escapeText(state.profiles[item.author].name)}</figcaption></figure>`).join("");
  return `<header class="chapter">
    <div><h1>我们的日常</h1><p>${state.dailies.length} 篇手记<span>·</span>${allPhotos.length} 张照片</p></div>
    <img src="/camera.svg" alt="">${action("post","写日常","plus")}
  </header>
  <div class="diary-grid">
    <div class="diary-main">
      <div class="paper-head switches">${segments("dailyMode",[["timeline","时间线","list"],["album","相册","layout-grid"]],dailyMode,"日常视图")}
        <div class="quick">
          ${cmd("calendar","记录日历","calendar-days","icon mobile-calendar")}
          <select id="dailyFilter" aria-label="筛选作者或收藏">
            ${[["all","全部日常"],["mine","我写的"],["other","对方写的"],["stars","我的收藏"]].map(([k,v])=>`<option value="${k}" ${dailyFilter===k?"selected":""}>${v}</option>`).join("")}
          </select>
        </div>
      </div>
      ${dailyDate?cmd("day",dailyDate.replaceAll("-","."),"x","soft clear-date",""):""}
      ${timeline ? datedTimeline(items) || emptyDiary(dailyDate||dailyFilter!=="all") :
        gallery ? `<div class="album">${gallery}</div>` : emptyDiary(state.dailies.length>0)}
    </div>
    <aside class="diary-side">${monthGrid()}
      ${allPhotos.length&&timeline ? `<section class="little-album paper"><div class="paper-head"><h3>相册一角</h3>
         ${cmd("album","全部照片","arrow-up-right","link")}</div>
         <div class="thumbs">${allPhotos.slice(0,6).map(item=>imageButton(item,"tile")).join("")}</div></section>`:""}
    </aside>
  </div>`;
}

function resetDailyFilters() {
  Object.assign(journalUI,{dailyMode:"timeline",dailyDate:"",dailyMonth:"",dailyFilter:"all",calendarOpen:false});
}

function showPhoto(id) {
  const list = visiblePhotos();
  const i = list.findIndex(photo => photo.id===id);
  if (i===-1) return;
  journalUI.viewerId=id;
  const item=list[i];
  $("fullPhoto").src=item.image;
  $("fullPhoto").alt=tab==="messages"?"信箱图片":"日常照片";
  $("photoText").textContent=item.content;
  $("photoNumber").textContent=`${i+1} / ${list.length}　·　${time(item.createdAt)}`;
  $("previousPhoto").disabled=$("nextPhoto").disabled=list.length<2;
  if (!$("viewer").open) $("viewer").showModal();
}

function visiblePhotos() {
  if (tab==="messages") return state.messages.filter(m=>m.image).reverse();
  return tab === "album" ?
    filteredDays().filter(item=>item.image) : photos();
}

function stepPhoto(delta) {
  const list=visiblePhotos();
  const index=list.findIndex(item=>item.id===journalUI.viewerId);
  if (list.length) showPhoto(list[(index+delta+list.length)%list.length].id);
}

function conversation() {
  const {mailMode, mailSearch} = journalUI;
  const term = mailSearch.trim().toLocaleLowerCase();
  const sources=new Map(state.messages.map(n=>[n.id,n]));
  const items = state.messages.filter(note => {
    if (mailMode === "stars" && !note.starred) return false;
    if (mailMode === "answers" && !note.question) return false;
    if (mailMode === "pictures" && !note.image) return false;
    return !term || [noteSummary(note), note.question, state.profiles[note.author].name]
      .some(value => value?.toLocaleLowerCase().includes(term));
  }).reverse();
  if (!items.length) {
    const filtered = mailMode !== "all" || term;
    return `<div class="empty"><img src="/letters.svg" alt="">
      <h3>${filtered?"没有找到这类留言":"写下第一封信"}</h3>
      <p>${filtered?"换个关键词，或者回到所有留言。":"今天的好消息、突然的想念，都可以写在这里。"}</p>
      ${filtered?cmd("allMail","全部留言","rotate-ccw"):cmd("answer","回答今日一问","pen-line")}</div>`;
  }
  let day = "";
  return items.map(note=>{
    const date = dateKey(note.createdAt);
    const divider = day === date ? "" : `<div class="thread-date">${dayTitle(date)}</div>`;
    day = date;
    const mine = note.author === state.user.id;
    const sender = state.profiles[note.author];
    return `${divider}<article class="note ${mine?"mine":""}" data-note="${note.id}" ${!mine&&note.seen===0?"data-unread":""}>
      ${avatar(sender)}<div class="message-body">
        <div class="byline"><b>${escapeText(sender.name)}</b><time>${clockText(note.createdAt)}</time>
        ${mine&&note.seen!=null?`<small class="receipt ${note.seen?"seen":""}">${note.seen?"已读":"已发送"}</small>`:""}</div>
        <div class="bubble">${note.question ? `<div class="question-copy">${icon("messages-square")}${escapeText(note.question)}</div>` : ""}
          ${note.replyTo?quotePreview(sources.get(note.replyTo)):""}
          ${note.image?imageButton(note,"mail-picture"):""}
          ${note.voice?voiceButton(note):note.content?`<p>${escapeText(note.content)}</p>`:""}</div>
        <div class="note-tools">${reactionBadges(note)}${recordActions(note)}</div>
      </div></article>`;
  }).join("");
}

function messagePage() {
  const other = partner();
  const filters = [["all","全部"],["pictures","图片","images"],["stars","星标","star"],["answers","每日问答"]];
  return `<div class="mailgrid">
    <aside class="mail-sidebar">
      <div class="mail-illustration paper">
        <img src="/letters.svg" alt="">
        <h1>两人信箱</h1>
        <p>已交换 <span id="mailTotal">${state.messages.length}</span> 条留言</p>
        ${action("mail",state.user.email ? "已开启邮件提醒" : "邮件提醒","bell","link")}
      </div>
      ${promptCard()}
    </aside>
    <section class="mailbox paper">
      <div class="mail-header">
        <div class="penpal">${avatar(other)}<div><h2 id="penpalName">${escapeText(other.name)}</h2>
        <span data-presence></span><span id="penpalMood">${other.mood?" · "+escapeText(other.mood):""}</span></div></div>
        <div class="quick">
          <button type="button" id="unreadJump" data-do="jumpUnread" class="link" hidden></button>
          ${action("mail","邮件提醒","bell","mail-toggle mobile-mail")}
          ${cmd("findMail","搜索留言","search","icon")}</div>
      </div>
      <div class="mail-filters">${segments("mailMode",filters,journalUI.mailMode,"筛选信件")}
        <input type="search" aria-label="搜索留言" id="mailSearch" placeholder="搜索留言或问题" value="${escapeText(journalUI.mailSearch)}" ${journalUI.mailSearch?"":"hidden"}>
      </div>
      <div class="conversation" id="conversation" role="log" aria-label="双方留言">${conversation()}</div>
      <form id="noteForm">
        <div id="mailExtras" aria-live="polite">${mailExtras()}</div>
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden id="mailPhoto" aria-label="选择留言图片">
        <textarea name="content" rows="2" aria-label="留言" placeholder="今天想对你说什么？" maxlength="300" ${mailDraft.photo?"":"required"}>${escapeText(journalUI.draft)}</textarea>
        <div id="emojiBox" hidden>${["❤️","🥰","🥺","🤗","😘","😊","🌷","🌙","☀️","🎉","☕","✨"].map(emoji=>cmd("emoji",emoji,"","emoji",emoji)).join("")}</div>
        <div class="row-buttons"><div class="quick">${cmd("emojiBox","表情","smile","icon")}
          ${doBtn("choosePicture","发送图片","image-plus","icon")}
          ${doBtn("voice","录制语音","mic","icon")}
          ${cmd("answer","今日一问","messages-square","link")}<small id="remaining">${journalUI.draft.length}/300</small></div>
          <button type="submit" class="primary">${icon("send")}发送</button>
        </div>
      </form>
    </section>
  </div>`;
}

function journalKeys(event) {
  if (event.target.name === "content" && event.key === "Enter" && !event.isComposing &&
      !event.shiftKey && window.matchMedia("(pointer:fine)").matches) {
    event.preventDefault();
    event.target.form.requestSubmit();
  }
}

function journalInput(event) {
  const field = event.target;
  if (field.id === "dailyFilter") {
    journalUI.dailyFilter = field.value;
    renderBook();
  } else if (field.id === "mailSearch") {
    journalUI.mailSearch = field.value;
    $("conversation").innerHTML = conversation();
    $("conversation").scrollTop = $("conversation").scrollHeight;
    checkReadSoon();
    icons();
  } else if (field.name === "content") {
    journalUI.draft = field.value;
    $("remaining").textContent = field.value.length + "/300";
  }
}

function clearMailFilter(mode="all") {
  journalUI.mailSearch = "";
  journalUI.mailMode = mode;
  journalUI.mailBottom = true;
}

function sendNote(event) {
  event.preventDefault();
  const form = event.target;
  const content = journalUI.draft.trim();
  const photo=mailDraft.photo,replyTo=mailDraft.replyTo;
  if (mailDraft.sending) return;
  if (photo&&!photo.data) return toast("正在处理图片，请稍等。");
  if (!content&&!photo) return toast("请写点什么或选择一张图片。");
  const button = form.querySelector("button[type=submit]");
  busy(button, async ()=>{
    const input = form.elements.content;
    mailDraft.sending=true;
    input.readOnly = true;
    try {
      const result = await api("messages","POST",{content,image:photo?.data,replyTo});
      if (!state||state.user.id!==result.user.id||state.space?.id!==result.space?.id) return;
      clearMailFilter();
      clearChatDraft();
      render(result);
      if (tab==="messages"&&window.matchMedia("(pointer:fine)").matches) $("noteForm").elements.content.focus({preventScroll:true});
    } finally { input.readOnly = false;mailDraft.sending=false; }
  });
}

function answerPrompt() {
  if (ownAnswer()) return showAnswers();
  const { question, day } = state.prompt;
  openEditor("今日一问", `<div class="question-panel"><p class="ribbon">${day.replaceAll("-"," · ")}</p>
     <h3>${escapeText(question)}</h3></div>
     <textarea name="content" aria-label="你的回答" maxlength="300" rows="4" required placeholder="写下此刻想到的答案……"></textarea>
     <p class="sub">每天可回答一次。提交后，另一半会在信箱里看到。</p>`,
    "寄给另一半", async data=>{
      if (!data.content.trim()) throw new Error("请填写你的回答。");
      const result = await api("messages","POST",{content:data.content,answerDay:day});
      clearMailFilter("answers");
      routeTo("messages");
      render(result);
      window.scrollTo(0,0);
    });
}

function showAnswers() {
  clearMailFilter("answers");
  navigate("messages");
}

function wishTag(item) {
  const category = item.category || "日常";
  return `<span class="wish-tag" data-category="${category}">${icon(wishKinds[category])}${category}</span>`;
}

function wishTile(item) {
  const p = state.profiles[item.author];
  const target = item.due ? item.due.replaceAll("-",".") : "";
  const when = item.completed ? (item.finished ? dateKey(item.finished).replaceAll("-",".")+" 实现" : "已实现")
    : target ? "计划 "+target : "日期待定";
  return `<article class="wish paper ${item.completed?"done":""}" data-category="${item.category||"日常"}">
    <div class="paper-head">${wishTag(item)}
      <div class="quick">${cmd("editWish","编辑心愿","pencil","icon",item.id)}
        <button class="icon" data-remove="${item.id}" title="删除心愿" aria-label="删除心愿">${icon("trash-2")}</button>
      </div>
    </div>
    <h3>${escapeText(item.content)}</h3>
    ${!item.completed&&item.category==="旅行"?doBtn("tripWish","去过了，记一站","map-pin-plus","link",item.id):""}
    <div class="wish-who">${avatar(p)}<span>${escapeText(p.name)} 许下</span>
      ${item.completed?"":wishInviteButton(item)}</div>
    <div class="ticket-line">
      <small>${icon(item.completed?"calendar-check":"calendar-days")}${when}</small>
      <button class="complete" data-toggle="${item.id}" aria-pressed="${item.completed}"
        aria-label="${item.completed?"撤销完成":"标为完成"}">${icon(item.completed?"circle-check":"circle")}${item.completed?"已实现":"完成"}</button>
    </div>
  </article>`;
}

function wishPage() {
  const {wishes} = state;
  const completed = wishes.filter(w=>w.completed).length;
  const pending = wishes.length-completed;
  const filters = [["all",`全部 ${wishes.length}`],["open",`待完成 ${pending}`],["done",`已实现 ${completed}`]];
  const results = wishes.filter(w =>
    (journalUI.wishCategory==="全部" || (w.category || "日常")===journalUI.wishCategory) &&
    (journalUI.wishMode==="all" || w.completed===(journalUI.wishMode==="done")));
  return `<section class="wish-banner">
    <div><h1>一起实现的小心愿</h1>
      <p>已经实现 <strong>${completed}</strong> / ${wishes.length} 个心愿</p>
      <progress max="${wishes.length||1}" value="${completed}" aria-label="心愿进度"></progress>
    </div>
    <img src="/balloons.svg" alt="">
    <div class="quick">${pending?cmd("draw","抽一个","dices","outline"):""}${cmd("addWish","许个心愿","plus","primary")}</div>
  </section>
  <div class="paper-head wish-filters">${segments("wishMode",filters,journalUI.wishMode,"心愿进度筛选")}
    <select id="wishCategory" aria-label="筛选心愿分类">
      ${["全部",...Object.keys(wishKinds)].map(key=>`<option value="${key}" ${key===journalUI.wishCategory?"selected":""}>${key==="全部"?"全部分类":key}</option>`).join("")}
    </select>
  </div>
  ${results.length? `<div class="wish-grid">${results.map(wishTile).join("")}</div>` :
    `<div class="empty paper"><img src="/balloons.svg" alt="">
      <h3>${wishes.length?"这个分类暂时没有心愿":"想和你做的第一件事"}</h3>
      <p>${wishes.length?"试试其他分类吧。":"一起看日出，或去一家收藏了很久的小店。"}</p>
      ${wishes.length ? cmd("resetWishes","显示全部","rotate-ccw") : cmd("addWish","写下第一个愿望","feather")}</div>`}`;
}

function resetWishFilters() {
  journalUI.wishCategory="全部";
  journalUI.wishMode="all";
}

function editWish(id,seed="") {
  const wish = state.wishes.find(w=>w.id===id);
  openEditor(wish?"编辑心愿":"许个心愿", `<label for="wishInput">想和你一起</label>
    <input name="content" id="wishInput" maxlength="100" required value="${escapeText(wish?.content??seed)}" placeholder="比如，去海边看第一场日出">
    <fieldset class="choices categories"><legend>分类</legend>${Object.entries(wishKinds).map(([name,glyph]) =>
      `<label><input type="radio" name="category" value="${name}" ${(wish?.category||"日常")===name?"checked":""}>
      <span>${icon(glyph)}${name}</span></label>`).join("")}</fieldset>
    <label for="due">计划日期 <small>选填</small></label>
    <input type="date" name="due" id="due" min="1900-01-01" max="9999-12-31" value="${wish?.due||""}">`,
    wish?"保存修改":"加入心愿单", async data=>{
      const result = await api(wish?"wishes/"+wish.id:"wishes",wish?"PATCH":"POST",data);
      resetWishFilters();
      render(result);
      toast(wish?"已更新心愿。":"新心愿已加入。");
    });
}

function drawWish(exclude) {
  const open = state.wishes.filter(w=>!w.completed);
  const options = open.length<2 ? open : open.filter(w=>w.id!==exclude);
  if (!options.length) return;
  const chosen = options[Math.floor(Math.random()*options.length)];
  openEditor("下一次约会", `<div class="draw">
    <img src="/balloons.svg" alt="">${wishTag(chosen)}
    <h2>${escapeText(chosen.content)}</h2>
    <p class="sub">${chosen.due ? "原计划 · "+chosen.due : "从待完成的心愿里抽到"}</p>
    ${wishInviteButton(chosen)}
    ${open.length>1?cmd("draw","再抽一次","dices","link",chosen.id):""}</div>`,
    "安排日期",()=>editWish(chosen.id));
}

function handleJournalClick(button,event) {
  const {cmd: command, value, star, photo} = button.dataset;
  if (star) {
    busy(button,async ()=>{
      const starred = button.getAttribute("aria-pressed")!=="true";
      await change("star","PATCH",{id:star,starred});
      toast(starred ? "已收藏，仅自己可见。" : "已取消收藏。");
    });
    return true;
  }
  if (photo) { showPhoto(photo); return true; }
  if (!command) return false;
  event.preventDefault();
  switch(command) {
    case "month": {
      const [year,month] = (journalUI.dailyMonth || localToday().slice(0,7)).split("-").map(Number);
      journalUI.dailyMonth = +value ? dateKey(new Date(year,month-1+Number(value),1)).slice(0,7) : "";
      break;
    }
    case "day":
      journalUI.dailyDate = journalUI.dailyDate===value ? "" : value;
      journalUI.calendarOpen = false;
      break;
    case "calendar": journalUI.calendarOpen=!journalUI.calendarOpen; break;
    case "resetDiary": resetDailyFilters(); break;
    case "album": resetDailyFilters(); navigate("album"); return true;
    case "dailyMode": navigate(value==="album"?"album":"dailies"); return true;
    case "wishMode": journalUI.wishMode=value; break;
    case "resetWishes": resetWishFilters(); break;
    case "addWish": case "editWish": editWish(value); return true;
    case "draw": drawWish(value); return true;
    case "answer": answerPrompt(); return true;
    case "todayAnswers": showAnswers(); return true;
    case "mailMode": clearMailFilter(value); break;
    case "allMail": clearMailFilter(); break;
    case "findMail": {
      const field=$("mailSearch");
      if (!field.hidden) { journalUI.mailSearch=""; break; }
      field.hidden=false;
      field.focus();
      return true;
    }
    case "emojiBox": $("emojiBox").hidden=!$("emojiBox").hidden; return true;
    case "emoji": {
      const input=$("noteForm").elements.content;
      if (input.value.length-input.selectionEnd+input.selectionStart+value.length<=300) {
        input.setRangeText(value,input.selectionStart,input.selectionEnd,"end");
        input.dispatchEvent(new Event("input",{bubbles:true}));
      }
      $("emojiBox").hidden=true;
      input.focus();
      return true;
    }
    default: return false;
  }
  renderBook();
  return true;
}

document.addEventListener("change",event=>{
  if (event.target.id==="wishCategory") {
    journalUI.wishCategory=event.target.value;
    renderBook();
  }
});
