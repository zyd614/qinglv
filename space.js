"use strict";
const typefaces={auto:"默认",sans:"黑体",serif:"宋体",kai:"楷体"};
const scenes={auto:"默认",bloom:"春日花桥",harbor:"海边灯塔",hills:"湖畔晚霞",none:"留白"};
function sceneFor(user,decor=user.appearance?.decor) {
  if (decor&&decor!=="auto") return decor;
  return user.gender==="女"?"bloom":user.gender==="男"?"harbor":"hills";
}
function applyLook(user) {
  document.body.dataset.font=user.appearance?.font||"auto";
  document.body.dataset.scene=sceneFor(user);
  const wall=$("wallpaper"),url=user.appearance?.image;
  if (url && wall.getAttribute("src")!==url) wall.src=url;
  if (!url) wall.removeAttribute("src");
  wall.hidden=!url;
}
function studioPreview(user) {
  return `<div class="studio-scene" id="lookPreview" data-scene="${sceneFor(user)}" data-font="${user.appearance.font}" data-color="${user.theme}">
    <div class="hero-art"></div><span>相遇</span><small>属于我们的每一天</small></div>`;
}
function openStudio() {
  const u=state.user,look=u.appearance;
  openEditor("装扮我的空间",`${studioPreview(u)}
    ${radio("theme",colors,u.theme,"主题色")}
    ${radio("decor",scenes,look.decor,"首页插画")}
    ${radio("font",typefaces,look.font,"界面字体")}
    ${radio("background",textures,u.background,"背景纹理")}
    <div class="wall-row">${upload}<img id="wallThumb" alt="我的背景预览" hidden>
      <label class="outline" for="upload">${icon("image-plus")}自定义背景照片</label>
      <button id="removeWall" class="link" type="button">移除照片</button></div>
    <p class="sub">默认封面优先显示共享相册的近照。也可以固定一幅插画或选留白。装扮随账号同步，只有自己可见。</p>`,
    "保存装扮",async data=>{
      data.image=(await prepareImage(data.image,1500)) || (removed?"":undefined);
      await change("appearance","PATCH",data);
      toast("已换上新装扮。");
    });
  $("modal").dataset.kind="studio";
  const form=$("editor"),preview=$("lookPreview"),file=$("upload");
  let removed=false;
  const update=()=>{
    preview.dataset.scene=sceneFor(u,form.elements.decor.value);
    preview.dataset.font=form.elements.font.value;
    preview.dataset.color=form.elements.theme.value;
    preview.dataset.texture=form.elements.background.value;
    const src=previewURL||(!removed&&look.image);
    $("wallThumb").hidden=$("removeWall").hidden=!src;
    if (src) $("wallThumb").src=src;
  };
  file.onchange=()=>{
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL=file.files[0]?URL.createObjectURL(file.files[0]):null;
    update();
  };
  $("removeWall").onclick=()=>{removed=true;file.value="";file.onchange();};
  for (const option of form.querySelectorAll("[type=radio]")) option.onchange=update;
  update();
}
function stylePage() {
  const me=state.user,look=me.appearance;
  return `<div class="duo-grid">${panel("我的装扮",studioPreview(me)+
    `<div class="look-labels">${[colors[me.theme],scenes[sceneFor(me)],typefaces[look.font]+"字体",look.image?"背景照片":textures[me.background]].map(name=>`<span>${name}</span>`).join("")}</div>`+
    doBtn("theme","编辑装扮","palette","primary"))}
    ${panel("插画集",`<p class="sub">选一幅喜欢的风景放在首页，另一半可以保留自己的风格。</p>
      <div class="gallery-covers">${Object.keys(scenes).slice(1,4).map(key=>`<button type="button" data-do="scene" data-value="${key}" data-scene="${key}" aria-pressed="${sceneFor(me)===key}">
      <span class="hero-art"></span><b>${scenes[key]}</b>${icon(sceneFor(me)===key?"circle-check":"circle")}</button>`).join("")}</div>`)}</div>`;
}
extraPages.theme=stylePage;
extraActions.scene=decor=>change("appearance","PATCH",{decor});
function todayTogether() {
  const firstKiss=incoming()[0];
  const latest=rowsOf("kiss").find(isMe);
  const next=upcoming().find(item=>item.diff>=0);
  const calendar=next?.anniversary?(next.diff===0?"今天是周年纪念日":`距周年 ${next.diff} 天`):
    next?`${next.diff?next.diff+" 天后":"今天"} · ${next.title}`:"约好下一次见面";
  const alerts=ourUpdates().filter(([key,label])=>key!=="kiss"&&label!==next?.label);
  const topics=[
    ["photo","今日合拍",state.together.subject,"camera"],
    ["quiz","默契挑战","猜猜对方怎么选","messages-square"],
    ["calendar","共同日历",calendar,"calendar-heart"],
    ["room","相遇小屋",state.together.balance+" 颗爱心","house"]
  ];
  const letter=firstKiss||latest?.reply&&latest;
  return `${letter?`<section class="in-love">
     ${avatar(partner())}<div><b>${nameOf(partner().id)} ${firstKiss?"送来一份想念":"回应了你"}</b>
     <p>${esc(firstKiss?letter.message:letter.reply)}</p></div>
     ${firstKiss?doBtn("hug","回应","heart","soft",letter.id):goPage("kiss","看往来","link","arrow-up-right")}</section>`:""}
    <div class="today-topics">${topics.map(([key,title,copy,glyph])=>
      `<a data-page="${key}" ${key==="calendar"&&next?`data-day="${next.target}" href="${calendarUrl(next.target)}"`:`href="${pagePath(key)}"`} title="${esc(copy)}"><span>${icon(glyph)}</span><div><b>${title}</b><small>${esc(copy)}</small></div></a>`).join("")}</div>
    ${alerts.length?`<div class="duo-alerts">${alerts.slice(0,2).map(reminderLink).join("")}
      ${alerts.length>2?goPage("inbox","查看全部"):""}</div>`:""}`;
}
