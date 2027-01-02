"use strict";
const typefaces={auto:"手写搭配",sans:"黑体",serif:"宋体",kai:"楷体"};
const scenes={auto:"默认",spring:"樱花海岸",summer:"海边列车",bloom:"春日花桥",harbor:"海边灯塔",hills:"湖畔晚霞",catSpring:"樱花来信",catSummer:"盛夏码头",catAutumn:"枫叶列车",catWinter:"初雪灯塔",seasons:"四季轮换",none:"留白"};
const seasonLooks={
  catSpring:["rose","auto","paper"],catSummer:["ocean","sans","lines"],
  catAutumn:["sunset","serif","blush"],catWinter:["lilac","kai","paper"]
};
function seasonKey(month) {
  return ["catWinter","catSpring","catSummer","catAutumn"][Math.floor((month%12)/3)];
}
function sceneFor(user,decor=user.appearance?.decor,theme=user.theme) {
  if (decor==="seasons") return seasonKey(+(state?.prompt?.day||stampDay(Date.now())).slice(5,7));
  if (decor&&decor!=="auto") return decor;
  return ["ocean","sage"].includes(theme)?"summer":"spring";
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
  const recent=state.dailies?.filter(p=>p.image).slice(0,12)||[];
  const cover=recent.find(p=>p.id===coverSelection)||recent[0];
  return `<div class="studio-scene" data-texture="${user.background}" data-scene="${sceneFor(user)}" data-font="${user.appearance.font}" data-color="${user.theme}">
    <div class="hero-art">${cover?`<img alt="" src="${esc(cover.image)}" ${user.appearance.decor==="auto"?"":"hidden"}>`:""}</div>
    <span>两个人的手记</span><small>今天 · ${todayKey().slice(5).replace("-"," / ")}</small></div>`;
}
function studioOptions(name,title,values,selected) {
  const sample=key=>{
    if (name==="decor") return key==="auto"?icon("images"):`<i class="hero-art" data-scene="${key==="seasons"?sceneFor(state.user,key):key}"></i>`;
    if (name==="font") return `<b data-font="${key}" aria-hidden="true">相遇</b>`;
    if (name==="background") return `<i data-texture="${key}"></i>`;
    return `<i class="swatch ${key}"></i>`;
  };
  return `<fieldset class="studio-options" data-for="${name}"><legend class="visually-hidden">${title}</legend>
    ${Object.entries(values).map(([key,label])=>`<label>
      <input type="radio" class="visually-hidden" name="${name}" value="${key}" ${key===selected?"checked":""}>
      <span>${sample(key)}${label}</span></label>`).join("")}</fieldset>`;
}
function openStudio(initialDecor,preset=false) {
  const u=state.user,look=u.appearance;
  const set=preset&&seasonLooks[initialDecor];
  const panes=[
    ["theme","配色",colors,set?.[0]||u.theme],
    ["decor","封面",scenes,initialDecor||look.decor],
    ["font","字体",typefaces,set?.[1]||look.font],
    ["background","背景",textures,set?.[2]||u.background]
  ];
  const wallpaper=`<div class="wall-row">${upload}<label class="link" for="upload">${icon("image-plus")}背景照片</label>
      <img id="wallThumb" alt="我的背景预览" hidden>
      <button id="removeWall" class="link" type="button">移除</button></div>`;
  openEditor("空间装扮",`${studioPreview(u)}
    <div class="look-check"><small id="lookDescription" aria-live="polite"></small>
      <button id="compareLook" type="button" class="link" aria-pressed="false">${icon("eye")}对比原装扮</button></div>
    <div class="studio-switch" role="group" aria-label="选择装扮项目">
      ${panes.map(([key,title])=>`<button type="button" aria-controls="studio-${key}">${title}</button>`).join("")}
    </div>
    <div class="studio-panes">${panes.map(([key,title,options,value])=>`<section id="studio-${key}" hidden>
      ${studioOptions(key,title,options,value)}
      ${key==="background"?wallpaper:key==="decor"?'<p class="sub">默认展示相册近照。四季轮换按北京时间在 3、6、9、12 月换图。</p>':""}
      </section>`).join("")}</div>`,
    "保存装扮",async data=>{
      data.image=(await prepareImage(data.image,1500)) || (removed?"":undefined);
      await change("appearance","PATCH",data);
      toast("已换上新装扮。");
    },"仅自己可见");
  $("modal").dataset.kind="studio";
  const form=$("editor"),preview=form.querySelector(".studio-scene"),file=$("upload");
  const controls=form.querySelectorAll(".studio-switch button");
  function selectPanel(id) {
    for (const control of controls) {
      const pane=$(control.getAttribute("aria-controls"));
      pane.hidden=pane.id!==id;
      control.setAttribute("aria-pressed",String(!pane.hidden));
    }
    $("fields").scrollTop=0;
  }
  for (const control of controls) control.onclick=()=>selectPanel(control.getAttribute("aria-controls"));
  selectPanel(initialDecor&&!set?"studio-decor":"studio-theme");
  let removed=false;
  const update=(compare=false)=>{
    const value=name=>compare?(name==="font"||name==="decor"?look[name]:u[name]):form.elements[name].value;
    $("compareLook").setAttribute("aria-pressed",String(compare));
    $("save").textContent=compare?"应用试选装扮":"保存装扮";
    $("compareLook").lastChild.textContent=compare?"返回预览":"对比原装扮";
    $("lookDescription").textContent=(compare?"原装扮 · ":"")+colors[value("theme")]+" · "+typefaces[value("font")]+" · "+scenes[value("decor")];
    preview.dataset.scene=sceneFor(u,value("decor"),value("theme"));
    const image=preview.querySelector("img");
    if (image) image.hidden=value("decor")!=="auto";
    preview.dataset.font=value("font");
    preview.dataset.color=value("theme");
    preview.dataset.texture=value("background");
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
  for (const option of form.querySelectorAll("[type=radio]")) option.onchange=()=>update();
  $("compareLook").onclick=()=>update($("compareLook").getAttribute("aria-pressed")!=="true");
  update();
  $("fields").scrollTop=0;
}
function stylePage() {
  const me=state.user,look=me.appearance;
  const applied=Object.keys(seasonLooks).find(key=>{
    const [theme,font,background]=seasonLooks[key];
    return look.decor===key&&me.theme===theme&&look.font===font&&me.background===background;
  });
  return `<div class="wardrobe"><section class="current-look">${studioPreview(me)}
    <div><h2>现在的装扮</h2>
    <p class="sub">${colors[me.theme]}　·　${typefaces[look.font]}　·　${look.image?"背景照片":textures[me.background]}</p>
    ${doBtn("theme","自由搭配","palette","primary")}</div></section>
    <section class="season-rail"><div class="paper-head"><h2>两只猫的四季</h2>${doBtn("scene",look.decor==="seasons"?"已开启轮换":"随季节换图","calendar-days","link","seasons")}</div>
    <div>${Object.entries(seasonLooks).map(([key,[theme,font]])=>`<button type="button" data-do="seasonLook" data-value="${key}"
      data-scene="${key}" aria-pressed="${applied===key}"><i class="hero-art"></i>
      <b>${scenes[key]}${applied===key?icon("circle-check"):""}</b>
      <small>${colors[theme]} · ${typefaces[font]}</small></button>`).join("")}</div></section>
    <section class="single-cover"><h2>只换封面</h2><p class="sub">保留配色和字体。默认封面优先展示相册近照。</p>
      <div class="gallery-covers">${Object.keys(scenes).map(key=>`<button type="button" data-do="scene" data-value="${key}" data-scene="${key==="seasons"?sceneFor(me,key):key}" aria-pressed="${look.decor===key}">
      <span class="hero-art">${key==="auto"?icon("images"):""}</span><b>${scenes[key]}</b>${icon(look.decor===key?"circle-check":"circle")}</button>`).join("")}</div></section></div>`;
}
extraPages.theme=stylePage;
extraActions.seasonLook=decor=>openStudio(decor,true);
extraActions.scene=decor=>openStudio(decor);
function homeShortcuts() {
  const keys=state.user.appearance.shortcuts;
  return keys?.length===4&&keys.every(key=>pageInfo[key]?.[2])?keys:togetherCatalog.homeShortcuts;
}
extraActions.editShortcuts=()=>{
  const keys=[...homeShortcuts()];
  const options=Object.entries(pageInfo).filter(([,v])=>!v[2]).map(([group,[title]])=>{
    const items=Object.entries(pageInfo).filter(([,v])=>v[2]===group);
    return items.length?`<optgroup label="${title}">${items.map(([id,[name]])=>`<option value="${id}">${name}</option>`).join("")}</optgroup>`:"";
  }).join("");
  openEditor("我的常用入口",`<p class="sub">选择四个入口。选中已有的入口会互换位置，只修改你的首页。</p>
    <div class="shortcut-editor">${keys.map((key,i)=>`<div>
      <label><span>${i+1}</span><select aria-label="第 ${i+1} 个入口">${options}</select></label>
      <button type="button" aria-label="上移第 ${i+1} 个入口" ${i===0?"disabled":""}>${icon("arrow-up")}</button>
      <button type="button" aria-label="下移第 ${i+1} 个入口" ${i===keys.length-1?"disabled":""}>${icon("arrow-down")}</button>
    </div>`).join("")}</div><button class="link" type="button" id="resetShortcuts">${icon("rotate-ccw")}恢复默认</button>`,
    "保存入口",async()=>{
      await change("appearance","PATCH",{shortcuts:keys});
      toast("已更新你的首页。");
    });
  $("modal").dataset.kind="shortcuts";
  const rows=Array.from(document.querySelectorAll(".shortcut-editor>div"));
  const paint=()=>rows.forEach((row,i)=>row.querySelector("select").value=keys[i]);
  function replace(i,key) {
    const old=keys.indexOf(key);
    if (old>=0) keys[old]=keys[i];
    keys[i]=key;
    paint();
  }
  rows.forEach((row,i)=>{
    const select=row.querySelector("select");
    select.onchange=()=>replace(i,select.value);
    row.querySelectorAll("button").forEach((button,j)=>button.onclick=()=>{
      const target=i+(j?1:-1);
      replace(i,keys[target]);
      rows[target].querySelector("select").focus({preventScroll:true});
    });
  });
  $("resetShortcuts").onclick=()=>{keys.splice(0,keys.length,...togetherCatalog.homeShortcuts);paint();};
  paint();
};

function shortcutLink(key,next) {
  const [title,glyph,,detail]=pageInfo[key];
  const calendar=next?.anniversary?(next.diff===0?"今天是周年纪念日":`距周年 ${next.diff} 天`):
    next?`${next.diff?next.diff+" 天后":"今天"} · ${next.title}`:"约好下一次见面";
  const [label,copy,mark]=({
    photo:["今日合拍",state.together.subject,"camera"],
    quiz:["默契挑战","猜猜对方怎么选","messages-square"],
    calendar:["共同日历",calendar,"calendar-heart"],
    room:["相遇小屋",state.together.balance+" 颗爱心","house"]
  })[key]||[title,detail,glyph];
  const path=key==="calendar"&&next?`data-day="${next.target}" href="${calendarUrl(next.target)}"`:`href="${pagePath(key)}"`;
  return `<a data-page="${key}" ${path} title="${esc(copy)}">
    <span>${icon(mark)}</span><div><b>${label}</b><small>${esc(copy)}</small></div></a>`;
}
function todayFeature(item) {
  const copy=(hint,title,detail,cta)=>`<span class="feature-copy"><small>${esc(hint)}</small>
    <b>${esc(title)}</b>${detail?`<small>${esc(detail)}</small>`:""}</span>
    <span class="feature-go">${esc(cta)} ${icon("chevron-right")}</span>`;
  const stamp=(day,photo="")=>`<time class="day-stamp-mini" datetime="${day}">${+day.slice(5,7)} 月<strong>${day.slice(8)}</strong>${photo}</time>`;
  if (item) {
    const [page,glyph]=pageInfo[item.key];
    const mark=item.day?stamp(item.day):`<span class="focus-icon">${icon(glyph)}</span>`;
    return reminderTarget(item,mark+copy(item.hint||page,item.title||item.label,item.detail,item.cta||"查看"),"today-feature");
  }
  const last=state.dailies[0];
  if (last) {
    const day=dateKey(last.createdAt);
    const mark=stamp(day,last.image?`<img data-journal-photo="recent-${last.id}" decoding="async" src="${esc(last.image)}" alt="">`:"");
    return `<button type="button" class="today-feature" data-do="recentDay" data-value="${day}">
      ${mark}${copy("最近的日常 · "+state.profiles[last.author].name,last.content||"这一天的照片","","回看")}</button>`;
  }
  const note=state.messages[0];
  if (note) return `<button type="button" class="today-feature" data-do="jumpUnread">
    ${avatar(state.profiles[note.author])}${copy("最近的留言",noteSummary(note),"","看信")}</button>`;
  const kiss=!quietKeys().has("kiss")&&rowsOf("kiss")[0];
  if (kiss) return `<a class="today-feature" href="${pagePath("kiss")}" data-page="kiss">
    ${avatar(partner())}${copy("想念往来",kiss.reply||kiss.message,"","回看")}</a>`;
  return `<button type="button" class="today-feature first-entry" data-action="post">
    <span class="focus-icon">${icon("camera")}</span>${copy("第一篇日常","今天拍了什么？","","去写")}</button>`;
}
function homeInteractions(pending) {
  if (!pending.length) return "";
  const top=pending[0];
  return `<div class="home-activity"><button type="button" data-do="readInteraction" data-value="${esc(top.id)}">
    ${avatar(partner())}<span><small>${nameOf(partner().id)} · ${time(top.at)}</small><b>${esc(top.body)}</b></span>${icon("chevron-right")}</button>
    ${pending.length>1?doBtn("showUnread","还有 "+(pending.length-1)+" 条未读","bell","link"):""}</div>`;
}
extraActions.showUnread=()=>{
  viewOptions.onlyUnread=true;
  navigate("inbox");
  document.querySelector(".activity-paper")?.scrollIntoView({block:"center"});
};
function todayTogether(updates,agenda) {
  const pending=interactionFeed().filter(r=>!r.seen);
  const next=agenda.find(item=>item.diff>=0&&!(updates[0]?.ticket&&item.id===updates[0].ticket)&&item.label!==updates[0]?.label);
  const today=todayKey(),week="日一二三四五六"[new Date(today).getUTCDay()];
  return `<section class="today-page" aria-label="今天">
    <div class="today-heading">
      <h2>今天 <time datetime="${today}">${today.slice(5).replace("-"," / ")}　周${week}</time></h2>
      ${goPage("inbox","待回应 "+updates.filter(r=>r.section==="reply").length+" · 未读 "+pending.length,"link","bell")}
    </div>
    ${shoreFocus(updates,pending)}
    <div class="surprise-strip">${doBtn("composeReveal","准备惊喜","gift","link")}${doBtn("revealHistory","查看往来","history","link")}</div>
    <div class="today-heading"><h2>常用</h2>${doBtn("editShortcuts","调整","sliders-horizontal","link")}</div>
    <div class="today-topics">${homeShortcuts().map(key=>shortcutLink(key,next)).join("")}</div>
  </section>`;
}
extraActions.recentDay=day=>{
  resetDailyFilters();
  journalUI.dailyDate=day;
  journalUI.dailyMonth=day.slice(0,7);
  navigate("dailies");
};
