"use strict";

const edition=(()=>{
  const requested=new URLSearchParams(location.search).get("design");
  let key=document.documentElement.dataset.edition;
  try {
    if (requested==="a"||requested==="b") sessionStorage.setItem("encounter-look",requested);
    const preview=sessionStorage.getItem("encounter-look");
    if (preview==="a"||preview==="b") key=preview;
  } catch {}
  document.documentElement.dataset.edition=key;
  for (const el of document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]'))
    el.href=el.getAttribute("href").replace("/mark-a-","/mark-"+key+"-");
  return key;
})();

function applyBrand(site) {
  if (!site) return;
  document.title = state?.space ? pageInfo[tab][0]+" · "+site.title : site.title + " · 两个人的生活手记";
  const custom=!!site.logo;
  for (const mark of document.querySelectorAll(".wordmark")) {
    const title=mark.querySelector("span"),image=mark.querySelector("img");
    mark.classList.toggle("custom",custom);
    title.hidden=false;
    title.textContent=site.title;
    image.alt="";
    const src=site.logo||"/encounter-"+edition+".svg";
    if (image.getAttribute("src")!==src) image.src=src;
  }
  const cover=document.querySelector(".cover-scene");
  if (site.cover) {
    cover.src=site.cover;
    cover.alt=site.title+"封面";
  } else if (edition==="b") {
    cover.src="/crossing.svg";
    cover.alt="两个人沿海边的步道相遇";
  } else if (cover.getAttribute("src")!=="/seawall.webp") {
    cover.src="/seawall.webp";
    cover.alt="海边并排停着两辆自行车";
  }
  document.querySelector(".cover-copy p:last-child").textContent=site.tagline==="把照片、悄悄话和小小心愿，留在两个人的书里。"? "两个人的生活手记":site.tagline;
  $("toRegister").disabled=!site.registration || site.maintenance;
  if ($("toRegister").disabled) {
    if (signingUp) setAuthMode(false);
    $("accessNote").textContent=site.maintenance?"站点正在维护，仅后台成员可以登录。":"站点暂停注册，已有账号可正常登录。";
  }
}

function initCommunity() {
  api("site").then(applyBrand).catch(()=>{});
  $("staffPortal").onclick=()=>busy($("staffPortal"),async()=>{
    const next=await api("admin/state");
    await loadGroup("adminScripts");
    render(next);
    window.scrollTo(0,0);
  });
  $("community").onclick=()=>openCenter();
  $("recoverPassword").onclick=()=>{
    openEditor("重设密码",`<p class="sub">请先联系站长向你的已验证邮箱发送重置码，10 分钟内有效。</p>
      <label for="accountRecovery">账号</label><input id="accountRecovery" name="username" autocomplete="username" required maxlength="32" value="${escapeText($("usernameInput").value)}">
      <label for="recoverCode">邮箱重置码</label><input id="recoverCode" name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="8">
      <label for="recoverNew">新密码</label><input id="recoverNew" type="password" autocomplete="new-password" required minlength="8" maxlength="128" name="password">`,
      "确认重置",async data=>{
        await api("recover","POST",data);
        setAuthMode(false);
        $("usernameInput").value=data.username;
        toast("密码已重设，请用新密码登录。");
      });
  };
}

function serviceButton(key,label,glyph,style="outline") {
  return `<button type="button" class="${style}" data-service="${key}">${icon(glyph)}${label}</button>`;
}

function renderCommunity() {
  const {site,staff,festival,separation,notices=[],tickets=[]}=state;
  applyBrand(site);
  $("staffPortal").hidden=!staff;
  const latest=Math.max(0,...notices.map(n=>n.updated),...tickets.map(t=>t.updated));
  const seenKey="notice-viewed-"+state.user.id;
  let viewed=0;
  try { viewed=Number(localStorage.getItem(seenKey)||0); } catch {}
  const unread=latest>viewed;
  $("community").classList.toggle("has-alert",unread||!!separation);
  if (!state.space) $("community").removeAttribute("data-duo");
  let message="";
  if (separation) message=separation.ready?"已确认解绑，可在处理前撤回":"你们有一条解绑申请";
  else if (unread && notices.length) message=notices[0].title;
  else if (unread) message="有新的反馈进展";
  else if (festival) message=festival+" · 去看看今天的惊喜";
  const visible=!!message && !(tab==="messages" && state.space);
  $("bulletin").hidden=!visible;
  $("bulletin").innerHTML=visible?`<button type="button" data-service="center">${icon(separation?"heart-handshake":festival?"gift":"megaphone")}<span>${escapeText(message)}</span>${icon("chevron-right")}</button>`:"";
  $("signed").classList.toggle("festive",!!festival);
}

function openCenter() {
  const {space,notices,tickets,festival,site}=state;
  const latest=Math.max(0,...notices.map(n=>n.updated),...tickets.map(t=>t.updated));
  try {localStorage.setItem("notice-viewed-"+state.user.id,String(latest));} catch {}
  renderCommunity();
  const alerts=notices.map(n=>`<article class="service-item"><small>${n.kind} · ${time(n.updated)}</small>
    <h3>${escapeText(n.title)}</h3><p>${escapeText(n.body)}</p></article>`).join("");
  openEditor("消息与空间管理",`${space?interactionList(3):""}${space?goPage("inbox","双人提醒 · "+ourUpdates().length,"link","bell"):""}<div class="service-links">
     ${serviceButton("feedback","意见反馈","message-square")}
     ${space?serviceButton("separation","配对管理","heart-handshake"):""}
     ${space?serviceButton("achievements","相伴徽章","award"):""}
     ${space&&(site.ranking||state.ranking.mine)?serviceButton("rank","情侣榜单","trophy"):""}</div>
     ${festival?`<section class="festival-card"><img src="/balloons.svg" alt=""><h3>${escapeText(festival)}快乐！</h3>
       <p>愿今天也有一件值得一起记下的小事。</p></section>`:""}
     ${alerts||'<p class="sub">暂无站点公告。</p>'}
     ${tickets.length?`<h3 class="my-feedback">我的反馈</h3>${tickets.map(t=>`<article class="service-item">
        <small>${time(t.created)} · ${t.reply?"已回复":"待回复"}</small><p>${escapeText(t.body)}</p>
        ${t.reply?`<p class="reply">管理员回复 · ${escapeText(t.reply)}</p>`:""}</article>`).join("")}`:""}`);
}

function pairingSettings() {
  const request=state.separation;
  const status=!request?"当前已配对":request.ready ? `双方已确认，${time(request.ready)} 后可由后台处理。处理前任一方都可撤回。` :
    request.mine?"已提交申请，等待对方确认。":"对方申请了解绑，等待你确认。";
  openEditor("配对管理",`<div class="identity-editor">${avatar(partner())}<div><b>${escapeText(partner().name)}</b><p>${status}</p></div></div>
    <p class="service-item">双方同意后进入 24 小时冷静期，再由管理员处理。解绑后两人会退出登录，原来的手记、照片和留言会封存。重新配对时会创建全新空间，不能再访问原来的内容。</p>
    <div class="service-links">
    ${!request?serviceButton("request","申请解绑","unlink","outline warn"):serviceButton("cancel","撤回申请","undo-2")}
    ${request&&!request.mine&&!request.ready?serviceButton("confirm","同意解绑","check","primary"):""}</div>`);
}

function achievements() {
  navigate("awards");
}

function ranking() {
  const {ranking:r,site}=state;
  openEditor("情侣榜单",`<p class="sub">双方同意后，站内已配对用户可在前 50 名中看到你们的昵称、相伴天数和已完成心愿数。任一方退出后立即下榜。</p>
    <div class="service-links">${serviceButton("vote",r.mine?"退出榜单":"同意参与",r.mine?"log-out":"trophy",r.mine?"outline":"primary")}
    <small>${site.ranking?r.count+" / 2 人同意":"站长已关闭榜单"}</small></div>
    ${r.rows?.map((item,i)=>`<div class="rank-row"><b>${i+1}</b><span>${escapeText(item.names)}</span><small>${item.days} 天 · ${item.completed} 个心愿</small></div>`).join("")||'<p class="sub">暂无上榜情侣。</p>'}`);
}

function onServiceClick(button,event) {
  event.preventDefault();
  const task=button.dataset.service;
  if (task==="center") return openCenter();
  if (task==="separation") return pairingSettings();
  if (task==="achievements") return achievements();
  if (task==="rank") return ranking();
  if (task==="feedback") {
    return openEditor("意见反馈",`<textarea name="body" maxlength="800" required aria-label="反馈内容" placeholder="你遇到了什么问题？"></textarea>
      <p class="sub">提交给站点管理员，回复会出现在消息中心。请勿填写密码或验证码。</p>`,
      "提交反馈",async data=>{await change("tickets","POST",data);toast("反馈已提交。");});
  }
  if (task==="vote") return busy(button,async()=>{
    await change("ranking","POST",{join:!state.ranking.mine,spaceId:state.space.id});
    ranking();
  });
  if (["request","cancel","confirm"].includes(task)) {
    const label={request:"发起解绑申请",cancel:"撤回解绑申请",confirm:"确认解绑并进入冷静期"}[task];
    if (!confirm("确定要"+label+"吗？")) return;
    busy(button,async()=>{
      await change("separation","POST",{spaceId:state.space.id,action:task});
      pairingSettings();
    });
  }
}
