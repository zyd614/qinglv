"use strict";
const office = {
  page:"overview", filter:"all", query:"", period:7, index:0, mobile:false,
};
const titles = {
  overview:["数据概览","layout-dashboard"], users:["用户管理","users"], pairs:["情侣空间","heart-handshake"],
  reports:["内容审核","shield-check"], tickets:["用户反馈","messages-square"], notices:["站点公告","megaphone"],
  questions:["每日一问","message-circle-question"], appearance:["外观管理","palette"],
  settings:["系统设置","settings"], roles:["权限管理","key-round"], audit:["安全日志","scroll-text"],
  storage:["存储与备份","database"],
};
const tiers={owner:"超级管理员",manager:"运营管理员",reviewer:"审核员",member:"普通用户"};
const groups=[
  ["工作台",["overview","users","pairs"]],
  ["内容与运营",["reports","tickets","notices","questions"]],
  ["平台设置",["appearance","settings","roles","audit","storage"]],
];

function opsBtn(op,label,glyph="",id="",style="ops-btn") {
  return `<button type="button" class="${style}" data-ops="${op}" data-key="${escapeText(id)}">
    ${glyph?icon(glyph):""}${escapeText(label)}</button>`;
}
const officeDate = value => value ? new Date(value).toLocaleString("zh-CN",{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false,timeZone:"Asia/Shanghai"}) : "—";
const labelStatus = (label,tone="green") => `<span class="ops-status ${tone}">${escapeText(label)}</span>`;
const txt = (value,alt="—") => escapeText(value||alt);
const adminBlank = text => `<div class="ops-empty">${icon("inbox")}<p>${escapeText(text)}</p></div>`;
const field = (name,title,value,max=80,extra="") => `<label for="ops-${name}">${title}</label>
  <input id="ops-${name}" name="${name}" value="${escapeText(value)}" maxlength="${max}" ${extra}>`;

function opsOptions(values,chosen) {
  return Object.entries(values).map(([key,label])=>
    `<option value="${key}" ${String(chosen)===key?"selected":""}>${escapeText(label)}</option>`).join("");
}
function opsChoices(name,title,options,chosen) {
  return `<label for="ops-${name}">${title}</label><select id="ops-${name}" name="${name}">${opsOptions(options,chosen)}</select>`;
}
function opsToggle(name,label,help,checked) {
  return `<label class="ops-toggle"><span>${label}<small>${help}</small></span>
    <input type="checkbox" name="${name}" ${checked?"checked":""}></label>`;
}
function opsBox(title,body,action="",extra="") {
  return `<section class="ops-box ${extra}"><div class="ops-heading"><h2>${title}</h2>${action}</div>${body}</section>`;
}
function allowedPages() {
  return state.user.tier==="owner" ? Object.keys(titles) :
    state.user.tier==="manager" ? groups.slice(0,2).flatMap(g=>g[1]) : ["reports"];
}
function totalPending(key) {
  if (key==="reports") return state.reports.length;
  if (key==="tickets") return state.tickets?.filter(t=>!t.reply).length||0;
  if (key==="pairs") return state.spaces?.filter(s=>s.confirmed && s.confirmed+86400000<=Date.now()).length||0;
  return 0;
}

function renderAdmin() {
  const valid=allowedPages();
  if (!valid.includes(office.page)) office.page=valid[0];
  const user=state.user;
  const nav=groups.map(([heading,pages])=>{
    const items=pages.filter(p=>valid.includes(p));
    if (!items.length) return "";
    return `<p>${heading}</p>${items.map(key=>{
      const count=totalPending(key);
      return `<button data-ops="page" data-key="${key}" ${office.page===key?'aria-current="page"':""}>
        ${icon(titles[key][1])}${titles[key][0]}${count?`<b>${count}</b>`:""}</button>`;
    }).join("")}`;
  }).join("");
  $("admin").innerHTML=`<div class="ops-shell ${office.mobile?"drawer-open":""}">
    <button data-ops="menu" class="ops-shade" aria-label="收起菜单"></button>
    <aside class="ops-rail">
      <div class="ops-brand"><img src="${state.settings?.logo||"/cats-icon.png"}" alt=""><b>${txt(state.settings?.title,"相遇")}</b><span>管理台</span></div>
      <div class="ops-nav" role="navigation" aria-label="管理菜单">${nav}</div>
      <div class="ops-user"><i>${escapeText(Array.from(user.username)[0].toUpperCase())}</i>
        <div><b>${escapeText(user.username)}</b><small>${tiers[user.tier]}</small></div>
        <button data-ops="exit" title="退出登录" aria-label="退出登录">${icon("log-out")}</button></div>
    </aside>
    <section class="ops-body">
      <div class="ops-bar"><div class="ops-crumb">
        <button class="ops-menu" data-ops="menu" aria-label="管理菜单">${icon("menu")}</button>
        <span>管理中心</span>${icon("chevron-right")}<b>${titles[office.page][0]}</b></div>
        <div class="ops-actions">${user.id?opsBtn("return","返回空间","house"):""}
          ${opsBtn("reload","刷新","refresh-cw","","ops-btn muted")}
          <button data-ops="exit" aria-label="退出登录" class="ops-exit">${icon("log-out")}</button>
        </div>
      </div>
      <div class="ops-content"><header class="ops-page-title"><h1>${titles[office.page][0]}</h1>
        ${pageActions()}</header><div id="adminPanel"></div></div>
    </section></div>`;
  renderPanel();
}

function pageActions() {
  switch(office.page) {
    case "overview": return `<span>北京时间 · ${officeDate(Date.now())} 更新</span>`;
    case "questions": return opsBtn("editQuestion","添加题目","plus");
    case "notices": return opsBtn("editNotice","发布公告","plus");
    case "storage": return opsBtn("backup",state.storage.engine==="Cloudflare"?"创建恢复点":"立即备份","database-backup");
    case "users": return opsBtn("export","导出用户列表","download","","ops-btn muted");
    default: return "";
  }
}

function renderPanel() {
  const pages={overview:opsOverview,settings:opsSettings,appearance:opsAppearance,storage:storagePanel};
  $("adminPanel").innerHTML=pages[office.page]?.()||listPage();
  if ($("opsQuery")) $("opsQuery").oninput=event=>{
    office.query=event.target.value;
    office.index=0;
    renderList();
  };
  if ($("opsFilter")) $("opsFilter").onchange=event=>{
    office.filter=event.target.value;
    office.index=0;
    renderList();
  };
  if ($("opsList")) renderList();
  if ($("configForm")) $("configForm").onsubmit=saveSettings;
  icons();
}

function metrics(cards) {
  return `<div class="ops-cards">${cards.map(([label,value,note,glyph,tone,page])=>
    `<button class="ops-metric ${tone}" data-ops="page" data-key="${page}">
      <span>${label}</span><i>${icon(glyph)}</i>
      <strong>${Number(value).toLocaleString("zh-CN")}</strong>
      <small>${escapeText(note)}</small>
    </button>`).join("")}</div>`;
}

function opsOverview() {
  const {users,spaces,trend,activity}=state;
  const stats=trend.at(-1);
  const counts=metrics([
    ["注册用户",users.length,`今日新增 ${stats.users} 人`,"users","blue","users"],
    ["双人空间",spaces.length,`今日配对 ${stats.pairs} 对`,"heart","pink","pairs"],
    ["今日活跃",stats.active,"按登录及访问账号去重","activity","teal","users"],
    ["待审核内容",state.reports.length,`另有 ${totalPending("tickets")} 条反馈待回复`,"shield-alert","amber","reports"],
  ]);
  const todo=[["reports","内容举报","flag","pink"],["tickets","用户反馈","message-square","blue"],["pairs","到期解绑","unlink","amber"]]
    .map(([key,label,glyph,tone])=>`<button data-ops="page" data-key="${key}" class="todo-item ${tone}">
      <i>${icon(glyph)}</i><span>${label}</span><b>${totalPending(key)}</b>${icon("chevron-right")}</button>`).join("");
  const chart=opsBox("用户趋势",trendChart(),`<div class="ops-tabs">${[7,30].map(days=>
    `<button data-ops="range" data-key="${days}" aria-pressed="${office.period===days}">近 ${days} 天</button>`).join("")}</div>`);
  const actions=activity.length?activity.slice(0,6).map(e=>
    `<div class="ops-log"><i>${icon(e.kind==="review"?"shield-check":"settings-2")}</i><b>${txt(e.actor)}</b>
    <span>${txt(e.action)}</span><span class="ops-target">${txt(e.target)}</span><time>${officeDate(e.at)}</time></div>`).join(""):adminBlank("管理操作将在这里记录");
  return `${counts}<div class="ops-split">${chart}${opsBox("待处理",todo)}</div>${opsBox("近期操作",actions,
    state.user.tier==="owner"?opsBtn("page","查看日志","arrow-up-right","audit","ops-link"):"")}`;
}

function trendChart() {
  const rows=state.trend.slice(-office.period);
  const cap=4*Math.max(1,Math.ceil(Math.max(...rows.flatMap(r=>[r.users,r.active]))/4));
  const x=i=>36+560*i/(rows.length-1);
  const y=n=>199-168*n/cap;
  const grid=Array.from({length:5},(_,i)=>`<path d="M36 ${y(cap*i/4)}H596" stroke="#e5ebf3" stroke-dasharray="4 4"/>
    <text x="25" y="${y(cap*i/4)+4}" text-anchor="end">${cap*i/4}</text>`).join("");
  const series=(key,color)=>{
    const path=rows.map((r,i)=>`${x(i)},${y(r[key])}`).join(" ");
    return `<polyline points="${path}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round"/>
      ${rows.map((r,i)=>`<circle cx="${x(i)}" cy="${y(r[key])}" r="${rows.length>7?2.5:4.4}" fill="${color}" stroke="white" stroke-width="1.5"/>`).join("")}`;
  };
  const labels=rows.map((r,i)=>`${(rows.length===7||[0,6,12,18,24,29].includes(i))?
    `<text x="${x(i)}" y="225" text-anchor="middle">${r.day.slice(5).replace("-","/")}</text>`:""}
    <rect x="${x(i)-280/(rows.length-1)}" y="25" width="${560/(rows.length-1)}" height="182" fill="transparent">
      <title>${r.day}　活跃 ${r.active}　新增 ${r.users}　配对 ${r.pairs}</title></rect>`).join("");
  return `<div class="ops-legend"><span>活跃用户</span><span>新增用户</span></div>
    <svg viewBox="0 0 632 238" class="ops-chart" role="img" aria-label="近${office.period}天，活跃用户与新增用户趋势">
      <defs><linearGradient id="trendFill" x2="0" y2="1"><stop stop-color="#4179f4" stop-opacity=".17"/><stop offset="1" stop-color="#4179f4" stop-opacity=".01"/></linearGradient></defs>
      ${grid}<polygon points="36,199 ${rows.map((r,i)=>x(i)+","+y(r.active)).join(" ")} 596,199" fill="url(#trendFill)"/>
      ${series("active","#386fe6")}${series("users","#18a38c")}${labels}</svg>`;
}

const listMeta = {
  users:["按账号或昵称搜索",{all:"全部用户",paired:"已配对",single:"未配对",disabled:"已停用",active:"今日活跃"}],
  pairs:["按任一方账号或昵称搜索",{all:"全部空间",waiting:"待对方确认",cooling:"冷静期",ready:"待处理"}],
  reports:["按举报人、作者或内容搜索",{all:"待审核",history:"处理记录"}],
  tickets:["搜索反馈、回复或账号",{all:"全部反馈",open:"待回复",done:"已回复"}],
  notices:["搜索公告标题或内容",{all:"所有公告",draft:"草稿",online:"展示中",future:"定时发布",ended:"已结束"}],
  questions:["搜索题目",{all:"全部题目",enabled:"轮换中",scheduled:"指定日期",off:"已停用"}],
  roles:["搜索账号或昵称",{all:"全部账号",staff:"后台成员",manager:"运营管理员",reviewer:"审核员"}],
  audit:["按操作者、事件或目标搜索",{all:"全部记录",login:"登录成功",security:"安全提醒",review:"审核操作",admin:"后台操作",pair:"解绑流程"}],
};
const hints={
  reports:"只显示用户提交的单条内容。删除后双方都无法再查看它。",
  pairs:"仅双方确认并经过 24 小时后才能批准。解绑后历史手记封存，无法在新空间中读取。",
  roles:"运营管理员负责账号、配对与内容运营。审核员仅可处理举报。只有超级管理员可授权、重置密码或管理系统。",
  audit:"最近 300 条登录和操作记录，时间为北京时间。登录失败和密码重设会标为安全提醒。",
  questions:"轮换题每天自动更新。指定日期的题目优先，已作答的空间保留原题。",
  notices:"发布后显示在用户的消息中心，起止日期按北京时间计算。节日公告可触发节日装饰。",
  tickets:"用户提交的意见和你的回复会在对应用户的消息中心保留。",
};

function listPage() {
  const [placeholder,filters]=listMeta[office.page];
  const failures=office.page==="audit"?state.audit.filter(e=>e.action==="登录失败" && e.at>Date.now()-900000).length:0;
  return `<div class="ops-box list-box">
    ${failures>=3?`<p class="ops-hint warn">最近 15 分钟有 ${failures} 次登录失败，请检查安全提醒。</p>`:""}
    ${hints[office.page]?`<p class="ops-hint">${hints[office.page]}</p>`:""}
    <div class="ops-toolbar"><div>${icon("search")}<input type="search" id="opsQuery" autocomplete="off" aria-label="搜索" placeholder="${placeholder}" value="${escapeText(office.query)}"></div>
    <select id="opsFilter" aria-label="筛选">${opsOptions(filters,office.filter)}</select></div>
    <div id="opsList"></div></div>`;
}

function chinaToday() {
  return new Date(Date.now()+28800000).toISOString().slice(0,10);
}
const pairMode = pair => !pair.requested ? "paired" : !pair.confirmed ? "waiting" :
  pair.confirmed+86400000>Date.now() ? "cooling" : "ready";
const noticeMode = n => !n.published?"draft":n.starts>chinaToday()?"future":n.ends&&n.ends<chinaToday()?"ended":"online";
const questionMode = q => !q.enabled?"off":q.scheduled?"scheduled":"enabled";

function listItems() {
  const {page,filter}=office;
  const test=(...values)=>values.some(x=>String(x??"").toLowerCase().includes(office.query.trim().toLowerCase()));
  const byMode=mode=>filter==="all" || mode===filter;
  if (page==="users"||page==="roles") return state.users.filter(u=>{
    if (!test(u.username,u.name)) return false;
    if (page==="roles") return filter==="staff" ? !!u.tier : byMode(u.tier);
    return filter==="active"?u.lastSeen&&new Date(u.lastSeen+28800000).toISOString().slice(0,10)===chinaToday():
      filter==="disabled"?u.disabled:byMode(u.spaceId?"paired":"single");
  });
  if (page==="pairs") {
    const pairs=new Map(state.spaces.map(s=>[s.id,{...s,people:[]}]));
    for (const u of state.users) pairs.get(u.spaceId)?.people.push(u);
    return [...pairs.values()].filter(p=>byMode(pairMode(p))&&test(...p.people.flatMap(u=>[u.username,u.name])));
  }
  if (page==="reports") return (filter==="history"?state.moderation:state.reports).filter(r=>test(r.author,r.reporter,r.content,r.target,r.actor,r.action));
  if (page==="tickets") return state.tickets.filter(r=>test(r.username,r.body,r.reply)&&byMode(r.reply?"done":"open"));
  if (page==="questions") return state.questions.filter(q=>test(q.body)&&byMode(questionMode(q)));
  if (page==="notices") return state.notices.filter(n=>test(n.title,n.body)&&byMode(noticeMode(n)));
  return state.audit.filter(e=>byMode(e.kind)&&test(e.actor,e.action,e.target));
}

function userLabel(user) {
  return `<div class="ops-name"><i>${escapeText(Array.from(user.name)[0])}</i><div><b>${txt(user.name)}</b><small>${txt(user.username)}</small></div></div>`;
}
function rowFor(item) {
  const button=(op,label,style="ops-link")=>opsBtn(op,label,"",item.id,style);
  const muted = content=>`<span class="ops-secondary">${content}</span>`;
  switch (office.page) {
    case "users": return [userLabel(item),item.spaceId?"已配对":"未配对",officeDate(item.createdAt),officeDate(item.lastSeen),
      item.disabled?labelStatus("停用","red"):labelStatus("正常"),item.tier&&state.user.tier!=="owner"?tiers[item.tier]:
        button("manage","管理")+button("disable",item.disabled?"恢复":"停用",item.disabled?"ops-link":"ops-link warn")];
    case "roles": return [userLabel(item),labelStatus(tiers[item.tier||"member"],item.tier?"blue":"gray"),
      item.disabled?"停用":"正常",button("role","调整权限")];
    case "pairs": {
      const mode=pairMode(item);
      const people=item.people.map(userLabel);
      return [people[0],people[1],`${item.since}<small>第 ${Math.max(1,1+(Date.parse(chinaToday())-Date.parse(item.since))/86400000)} 天</small>`,
        labelStatus(mode==="paired"?"已配对":listMeta.pairs[1][mode],mode==="paired"?"green":"amber")+
        (mode==="cooling"?`<small>${officeDate(item.confirmed+86400000)} 到期</small>`:""),
        (mode==="ready"?button("approve","批准解绑","ops-link warn"):"")+(item.requested?button("reject","驳回"):muted("无申请"))];
    }
    case "notices": {
      const mode=noticeMode(item);
      return [`<b>${txt(item.title)}</b><small>${txt(item.body)}</small>`,item.kind,labelStatus(listMeta.notices[1][mode],mode==="online"?"green":"gray"),
        `${txt(item.starts,"立即")} 至 ${txt(item.ends,"长期")}`,button("editNotice","编辑")+button("remove","删除","ops-link warn")];
    }
    case "questions": return [txt(item.body),txt(item.scheduled,"自动轮换"),labelStatus(item.enabled?"启用":"停用",item.enabled?"green":"gray"),
      button("editQuestion","编辑")+button("flip",item.enabled?"停用":"启用")+button("remove","删除","ops-link warn")];
    case "tickets": return [txt(item.username),`<p>${txt(item.body)}</p>${item.reply?`<small>回复 · ${txt(item.reply)}</small>`:""}`,
      officeDate(item.updated),labelStatus(item.reply?"已回复":"待回复",item.reply?"green":"amber"),button("reply",item.reply?"修改回复":"回复")];
    default: return [officeDate(item.at),txt(item.actor),item.kind==="security"?labelStatus(item.action,"red"):txt(item.action),txt(item.target)];
  }
}

function reportTile(item) {
  return `<article class="report ops-report"><div>${labelStatus(item.kind==="messages"?"留言":"日常","blue")}
    <b>${txt(item.reporter)}</b> 反馈了 <b>${txt(item.author)}</b> 的内容 <small>${officeDate(item.createdAt)}</small></div>
    ${item.voice?voiceButton(item):`<p>${escapeText(item.content)}</p>`}${photo(item)}
    ${opsBtn("dismiss","保留内容","check",item.id,"ops-btn muted")}
    ${opsBtn("removeReport","删除内容","trash-2",item.id,"ops-btn danger")}</article>`;
}
function renderList() {
  const items=listItems();
  const n=10, pages=Math.ceil(items.length/n);
  office.index=Math.max(0,Math.min(office.index,pages-1));
  const rows=items.slice(office.index*n,office.index*n+n);
  const labels={
    users:["用户 / 账号","关系","注册时间","最近访问","状态","操作"],
    roles:["用户 / 账号","权限","状态","操作"],
    pairs:["成员一","成员二","纪念日","配对状态","处理"],
    questions:["问题","时间","状态","操作"],
    notices:["公告","类型","状态","展示时间","操作"],
    tickets:["用户","反馈与回复","更新时间","进度","操作"],
  }[office.page]||["时间","操作者","操作","目标"];
  const body=office.page==="reports"&&office.filter!=="history"?rows.map(reportTile).join(""):
    `<div class="ops-table"><table><thead><tr>${labels.map(l=>`<th>${l}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(item=>`<tr>${rowFor(item).map((x,i)=>`<td data-field="${labels[i]}">${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  $("opsList").innerHTML=(rows.length?body:adminBlank(office.query?"没有匹配的记录":"这里暂时没有记录"))+
    `<div class="ops-pager"><span>共 ${items.length} 条${office.page==="pairs"?" · 已归档 "+state.archives+" 对":""}</span>
     ${pages>1?`<div><button data-ops="prev" ${office.index?"":"disabled"}>上一页</button>
     ${office.index+1} / ${pages}<button data-ops="next" ${office.index+1===pages?"disabled":""}>下一页</button></div>`:""}</div>`;
  icons();
}

function opsSettings() {
  const s=state.settings;
  const form=`<form id="configForm">
    ${opsToggle("registration","开放注册","关闭后，已有用户仍可登录。",s.registration)}
    ${opsToggle("maintenance","维护模式","暂停普通用户的登录、浏览和写入，保留管理入口。",s.maintenance)}
    ${opsToggle("mail","留言邮件提醒",state.mailReady?"已配置发信服务，仅向已验证邮箱发送提醒。":"未配置发信服务，开启后仍需配置密钥。",s.mail)}
    ${opsToggle("festivals","节日装饰","为元旦、情人节、520、七夕、圣诞节和节日公告展示装饰。",s.festivals)}
    ${opsToggle("ranking","自愿参与情侣榜","双方在消息中心同意后才会展示昵称、相伴天数和完成心愿数。",s.ranking)}
    ${opsChoices("inviteHours","新邀请码有效期",Object.fromEntries([1,6,12,24,48,72].map(n=>[n,n+" 小时"])),s.inviteHours)}
    <button class="ops-btn">保存设置</button></form>`;
  return `<div class="ops-split">${opsBox("访问与功能",form)}
    ${opsBox("服务状态",`<div class="ops-detail">存储方式 <b>${state.storage.engine}</b></div>
      <div class="ops-detail">邮件服务 ${state.mailReady?labelStatus("已配置"):labelStatus("未配置","gray")}</div>
      <p class="ops-hint">发信密钥只保存在服务器配置中。Cloudflare 使用 RESEND_API_KEY 和 MAIL_FROM，自有服务器使用 SMTP 配置。</p>
      <p class="ops-hint">变更即时生效。维护模式下，普通账号下次请求时会退出登录。</p>`)}
  </div>`;
}

function opsAppearance() {
  const s=state.settings;
  const input=(name,title)=>`<label for="brand-${name}">${title}</label>
    <input type="file" id="brand-${name}" name="${name}" accept="image/png,image/jpeg,image/webp">
    ${s[name]?`<label class="clear-file"><input type="checkbox" name="reset-${name}">恢复默认${title}</label>`:""}`;
  const form=`<form id="configForm">
    ${field("title","网站名称",s.title,16,"required")}
    ${field("tagline","登录页文案",s.tagline,70,"required")}
    ${opsChoices("theme","新用户默认主题",{auto:"按性别自动选择",...colors},s.theme)}
    ${input("logo","网站标志")}${input("cover","登录背景")}
    <button class="ops-btn">保存外观</button></form>`;
  return `<div class="ops-split">${opsBox("品牌和主题",form)}
    ${opsBox("当前外观",`<div class="brand-sample">
      ${!s.logo&&s.title==="相遇"?'<img class="sample-signature" src="/xiangyu.webp" alt="相遇">':
        `<img class="sample-logo" src="${s.logo||"/cats-icon.png"}" alt=""><b>${txt(s.title)}</b>`}
      <p>${txt(s.tagline)}</p><img class="sample-cover" src="${s.cover||"/seawall.webp"}" alt=""></div>
      <p class="ops-hint">标志推荐使用正方形图片，登录背景推荐使用横图。新主题不会覆盖现有用户的选择。</p>`)}
  </div>`;
}

async function saveSettings(event) {
  event.preventDefault();
  const form=event.currentTarget;
  const data=Object.fromEntries(new FormData(form));
  const changes={};
  if (office.page==="settings") {
    for (const key of ["maintenance","registration","mail","festivals","ranking"]) changes[key]=!!data[key];
    changes.inviteHours=Number(data.inviteHours);
    if (changes.maintenance&&!state.settings.maintenance&&!confirm("开启维护会让普通用户在下次访问时退出登录，确定继续吗？")) return;
  } else {
    Object.assign(changes,{title:data.title,tagline:data.tagline,theme:data.theme});
  }
  await busy(form.querySelector("button"),async()=>{
    if ("logo" in data) {
      for (const name of ["logo","cover"]) {
        if (data[name].size) changes[name]=await prepareImage(data[name],name==="logo"?300:1500);
        else if (data["reset-"+name]) changes[name]="";
      }
    }
    await updateOffice("settings","PATCH",changes);
    applyBrand(state.settings);
  });
}

async function updateOffice(path,method="PATCH",data={},message="操作已保存") {
  const next=await api("admin/"+path,method,data);
  render(next);
  toast(message);
}

function goOffice(page,filter="all") {
  Object.assign(office,{page,filter,query:"",index:0,mobile:false});
  renderAdmin();
  icons();
  window.scrollTo(0,0);
}

function officeEditor(op,key) {
  const person=state.users?.find(u=>u.id===key);
  if (op==="manage") {
    const reset=state.user.tier==="owner" ? (person.verified && state.mailReady && !person.disabled ?
      opsBtn("sendReset","发送密码重置邮件","mail",key,"outline"):'<p class="sub">重置密码需要正常账号、已验证邮箱和发信服务。</p>'):"";
    openEditor("管理用户",`${userLabel(person)}
      ${field("name","显示昵称",person.name,20,"required")}
      <div class="ops-modal-actions">${opsBtn("revoke","退出所有设备","log-out",key,"outline")}${reset}</div>`,"保存昵称",
      data=>updateOffice("users/"+key,"PATCH",data));
  } else if (op==="role") {
    openEditor("调整后台权限",`${userLabel(person)}
      ${opsChoices("tier","角色",{member:"普通用户",manager:"运营管理员",reviewer:"审核员"},person.tier||"member")}
      <p class="ops-hint">授权后该账号需重新登录，从右上角的盾牌图标进入管理台。超级管理员只在服务器端配置。</p>`,"确认调整",
      data=>updateOffice("roles/"+key,"PATCH",data));
  } else if (op==="editNotice") {
    const n=state.notices.find(n=>n.id===key)||{};
    openEditor(key?"编辑公告":"发布公告",`
      ${opsChoices("kind","公告类型",{公告:"站点公告",节日:"节日活动",维护:"维护通知"},n.kind)}
      ${field("title","标题",n.title,60,"required")}
      <label for="bodyText">正文</label><textarea name="body" id="bodyText" required maxlength="1000">${escapeText(n.body)}</textarea>
      <div class="ops-dates"><div>${field("starts","开始日期",n.starts,10,'type="date"')}</div>
        <div>${field("ends","结束日期",n.ends,10,'type="date"')}</div></div>
      ${opsToggle("published","发布到站点","关闭时保存为草稿，日期留空表示不限。",n.published!==0)}`,"保存公告",
      data=>updateOffice("notices"+(key?"/"+key:""),key?"PATCH":"POST",{...data,published:!!data.published}));
  } else if (op==="editQuestion") {
    const q=state.questions.find(q=>q.id===key)||{};
    openEditor(key?"编辑每日问题":"添加每日问题",`<label for="bodyText">问题</label><textarea name="body" required maxlength="120" id="bodyText">${escapeText(q.body)}</textarea>
      ${field("scheduled","指定日期（不填则加入轮换）",q.scheduled,10,'type="date"')}
      ${opsToggle("enabled","启用","启用后按日期或轮换展示。",q.enabled!==0)}`,
      "保存问题",data=>updateOffice("questions"+(key?"/"+key:""),key?"PATCH":"POST",{...data,enabled:!!data.enabled}));
  } else if (op==="reply") {
    const ticket=state.tickets.find(t=>t.id===key);
    openEditor("回复反馈",`<p class="ops-hint">${txt(ticket.username)} · ${txt(ticket.body)}</p>
      <label for="opsReply">回复内容</label><textarea name="reply" id="opsReply" required maxlength="800">${escapeText(ticket.reply)}</textarea>`,
      "发送回复",data=>updateOffice("tickets/"+key,"PATCH",data));
  }
}

function exportUsers() {
  const rows=[["账号","昵称","状态","配对","注册时间","最近访问"],...listItems().map(u=>[u.username,u.name,u.disabled?"停用":"正常",u.spaceId?"已配对":"未配对",officeDate(u.createdAt),officeDate(u.lastSeen)])];
  const quote=value=>'"'+String(value).replace(/^\s*[=+\-@]/,"'$&").replaceAll('"','""')+'"';
  const url=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(r=>r.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");
  a.href=url;
  a.download="相遇-用户列表-"+chinaToday()+".csv";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}

function onAdminClick(button,event) {
  event.preventDefault();
  const {ops:op,key}=button.dataset;
  if (op==="menu") {
    office.mobile=!office.mobile;
    document.querySelector(".ops-shell").classList.toggle("drawer-open",office.mobile);
    return;
  }
  if (op==="page") return goOffice(key,button.classList.contains("todo-item")?({pairs:"ready",tickets:"open",reports:"all"})[key]:
    button.classList.contains("teal")?"active":"all");
  if (op==="exit") return $("logoutButton").click();
  if (op==="return") return busy(button,async()=>{render(await api("state"));window.scrollTo(0,0);});
  if (op==="reload") return busy(button,async()=>{render(await api("admin/state"));toast("数据已更新。");});
  if (op==="verifyArchive") return busy(button,async()=>{
    const output=$("archiveResult");
    output.textContent="正在从备份桶读取快照…";
    try {
      const result=await api("admin/verify-archive","POST");
      if (output.isConnected) {
        output.textContent=`${officeDate(result.at)} 快照通过校验 · ${bytes(result.bytes)}。校验时间 ${officeDate(result.checked)}。`;
        output.dataset.ok="true";
      }
    } catch (error) {
      if (output.isConnected) {output.textContent=error.message;output.dataset.ok="false";}
    }
  });
  if (op==="checkBuckets") return busy(button,async()=>{
    const storage=state.storage;
    const report=await api("admin/r2-usage");
    if (!button.isConnected||state?.storage!==storage) return;
    storage.r2=report;
    $("cloudReading").innerHTML=cloudReading(storage);
  });
  if (op==="prev"||op==="next") {office.index+=op==="next"?1:-1;renderList();window.scrollTo(0,0);return;}
  if (op==="range") {office.period=Number(key);renderPanel();return;}
  if (op==="export") return exportUsers();
  if (op==="setQuota") {
    const row=state.storage.spaces.find(s=>s.id===key);
    return openEditor("调整媒体额度",`<p class="sub">当前已用 ${bytes(row.used)}。额度降低到已用量以下时，暂停新增照片、语音和音乐，已有文件保留。</p>
      ${inputBox("miB","共享媒体总额度（MiB）","number",row.capacity/1048576,'required min="1" max="102400" step="1"')}`,
      "保存额度",data=>updateOffice("quota/"+key,"PATCH",{miB:Number(data.miB)}));
  }
  if (["role","editNotice","editQuestion","manage","reply"].includes(op)) return officeEditor(op,key);
  if (op==="flip") {
    const q=state.questions.find(q=>q.id===key);
    return busy(button,()=>updateOffice("questions/"+key,"PATCH",{...q,enabled:!q.enabled}));
  }
  const disabled=!state.users?.find(u=>u.id===key)?.disabled;
  const actions={
    disable:[disabled?"停用该账号并让它在所有设备上退出":"恢复该账号","users/"+key,{disabled}],
    revoke:["让该账号在所有设备上退出","users/"+key,{action:"logout"}],
    sendReset:["向该用户的已验证邮箱发送重置码","reset/"+key,{}],
    approve:["解除这对情侣的配对并封存原空间，双方将退出登录","pairs/"+key,{decision:"approve"}],
    reject:["驳回解绑申请并保留原有配对","pairs/"+key,{decision:"reject"}],
    dismiss:["保留原内容并结束审核","reports/"+key,{decision:"dismiss"}],
    removeReport:["将这条被举报的内容移至回收站，保留 7 天","reports/"+key,{decision:"remove"}],
    remove:["删除当前记录",office.page+"/"+key,{},"DELETE"],
    restorePost:["恢复原空间中的这条内容","restore/"+key,{},"POST"],
    archiveNow:["创建独立 R2 云备份","archive",{},"POST"],
    migrateImages:["校验并迁移下一批旧图片","migrate",{},"POST"],
    backup:["创建一条数据库备份记录","backups",{},"POST"],
  };
  const entry=actions[op];
  if (!entry||!confirm("确定要"+entry[0]+"吗？")) return;
  return busy(button,async()=>{
    await updateOffice(entry[1],entry[3]||"PATCH",entry[2],op==="sendReset"?"密码重置邮件已发送。":"操作已完成。");
    $("modal").close();
  });
}
document.addEventListener("keydown",event=>{
  if (event.key==="Escape" && office.mobile) {
    office.mobile=false;
    document.querySelector(".ops-shell")?.classList.remove("drawer-open");
  }
});
