"use strict";

const atlas={};
let atlasObserver,routeFrame,paintRoute;
function resetTravel() {
  cancelAnimationFrame(routeFrame);
  atlasObserver?.disconnect();
  paintRoute=null;
  Object.assign(atlas,{year:"",start:"",end:"",city:"",focus:"",mode:"notes",speed:1,elapsed:0,playing:false,view:null,roll:"",itinerary:""});
}
resetTravel();
const tripWishes=()=>state.wishes.filter(w=>w.category==="旅行"&&!w.completed);
const tripById=id=>rowsOf("trip").find(t=>t.id===id);
const cityName=title=>{
  const name=title.trim();
  const short=name.replace(/市$/,"");
  return travelCities.has(short)?short:name;
};
function tripPoint(t) {
  if (t.pin==="none") return null;
  if (Array.isArray(t.pin)) return t.pin.map(n=>n/10);
  return travelCities.get(cityName(t.title))||null;
}
function tripCollection() {
  const all=rowsOf("trip").sort((a,b)=>b.day.localeCompare(a.day)||b.created-a.created);
  const years=[...new Set(all.map(t=>t.day.slice(0,4)))];
  if (!years.includes(atlas.year)) atlas.year="";
  const trips=all.filter(t=>t.day.startsWith(atlas.year)&&(!atlas.start||t.day>=atlas.start)&&(!atlas.end||t.day<=atlas.end));
  const cities=new Map();
  for (const t of trips) {
    const name=cityName(t.title);
    if (!cities.has(name)) cities.set(name,[]);
    cities.get(name).push(t);
  }
  if (!cities.has(atlas.city)) atlas.city="";
  const itinerary=trips.map(t=>t.id+"."+t.rev).join(",");
  if (itinerary!==atlas.itinerary) {
    atlas.itinerary=itinerary;
    atlas.view=null;
    atlas.focus=(cities.get(atlas.city)||trips)[0]?.id||"";
    atlas.elapsed=0;
    atlas.playing=false;
  }
  return {all,years,trips,cities,visible:cities.get(atlas.city)||trips};
}
function tripStamp(city,items,index) {
  return `<button type="button" class="city-stamp ink-${index%4}" data-do="city" data-value="${esc(city)}"
    aria-pressed="${atlas.city===city}" title="${esc(city)} · 到访 ${items.length} 次">
    <span>${icon(["mountain","train-front","sunrise","sailboat"][index%4])}
      <b>${esc(city)}</b><time>${items.at(-1).day.replaceAll("-",".")}</time>
      <small>到访 ${items.length} 次</small></span></button>`;
}
const travelPhotos=t=>t?.photos||(t?.photo?[t.photo]:[]);
const travelIndex=()=>new Map(photos().map(p=>[p.id,p]));
function tripRoll(trips) {
  const index=travelIndex();
  const ids=new Set(trips.flatMap(travelPhotos));
  return [...ids].map(id=>index.get(id)).filter(Boolean);
}
function travelViewerPhotos() {
  return tripRoll(atlas.roll?[tripById(atlas.roll)]:tripCollection().visible);
}
function tripPrint(t,index,style) {
  const ids=travelPhotos(t),photo=index.get(ids[0]);
  if (!photo) return `<div class="${style} sketch-view" aria-hidden="true"></div>`;
  return `<button class="${style}" data-do="tripRoll" data-value="${t.id}" aria-label="查看${esc(t.title)}的 ${ids.length} 张照片">
    <img loading="lazy" src="${esc(photo.image)}" alt="${esc(photo.content.slice(0,50)||"旅行照片")}">
    ${ids.length>1?`<span>${icon("images")} ${ids.length}</span>`:""}</button>`;
}
function travelCard(t,index) {
  const wish=state.wishes.find(w=>w.id===t.wish);
  return `<article class="travel-card">
    ${tripPrint(t,index,"trip-photo")}
    <div class="trip-copy"><div class="paper-head"><h3>${esc(t.title)}</h3>
      <div class="quick">${isMe(t)?doBtn("editTrip","编辑足迹","pencil","icon",t.id)+removeBtn(t):""}</div></div>
      <div class="trip-meta"><time>${t.day.replaceAll("-",".")}</time> · ${nameOf(t.author)}
        ${tripPoint(t)?"":" · 未标记"}</div>
      ${t.note?`<p>${esc(t.note)}</p>`:""}
      ${wish?`<p class="trip-wish">${icon("sparkles")}${esc(wish.content)}</p>`:""}
      <div class="trip-links">${doBtn("locateTrip","看这一站","locate-fixed","link",t.id)}
        ${doBtn("tripBills","账单","wallet","link",t.id)}
        ${doBtn("postcard","制作明信片","mail","link",t.id)}</div>
    </div></article>`;
}
function travelGallery(visible,index) {
  const seen=new Set();
  const groups=visible.map(t=>{
    const items=travelPhotos(t).filter(id=>!seen.has(id)&&index.has(id));
    for (const id of items) seen.add(id);
    if (!items.length) return "";
    return `<section class="roll-group${items.length===1?" single":""}"><header><h3>${esc(t.title)}</h3><time>${t.day.replaceAll("-",".")}</time>
      ${doBtn("postcard","制作明信片","mail","link",t.id)}</header>
      <div class="album-roll">${items.map(id=>`<button class="album-tile" data-do="rollPhoto" data-value="${id}" aria-label="查看${esc(t.title)}的照片">
        <img loading="lazy" src="${esc(index.get(id).image)}" alt="${esc(index.get(id).content||"旅行照片")}"></button>`).join("")}</div></section>`;
  }).join("");
  if (!seen.size) return `<div class="journey-blank">${icon("images")}<p>在足迹中选好照片，就能在这里按站翻看。</p>
    ${visible.some(isMe)?doBtn("editTrip","为足迹选照片","plus","link",visible.find(isMe).id):doBtn("trip","记录足迹","plus","link")}</div>`;
  return `<div class="roll-title"><span>共 ${seen.size} 张 · 重复照片只显示一次</span>
    ${doBtn("saveTravelBook","存成共同相册","book-plus","link")}</div><div class="trip-rolls">${groups}</div>`;
}
function saveTravelBook() {
  const items=tripRoll(tripCollection().visible);
  const title=Array.from([atlas.start?atlas.start+" 至 "+atlas.end:atlas.year,atlas.city,"旅行相册"].filter(Boolean).join(" · ")).slice(0,60).join("");
  albumEditor("存成共同相册",inputBox("title","相册名","text",title)+
    `<p class="sub">选中的照片会存成独立相册。以后编辑足迹不会改变这本相册。</p>${selectionGrid(items)}`,
    "创建相册",async ({title})=>{
      const photos=selectedAlbumPhotos();
      if (!photos.length) throw new Error("请至少选择一张照片。");
      const before=new Set(rowsOf("photobook").map(b=>b.id));
      await saveTogether("photobook",{title,photos});
      if (!state?.space||tab!=="trips") return;
      const book=rowsOf("photobook").find(b=>isMe(b)&&!before.has(b.id));
      if (book) {
        history.pushState(null,"",pagePath("album")+"?view=books&book="+encodeURIComponent(book.id));
        navigate("album",true);
      }
    });
  [...$("fields").querySelectorAll("[name=picked]")].slice(0,100).forEach(el=>{el.checked=true;});
  countSelected();
}
function tripFeature(t,number,total,index) {
  if (!t&&atlas.start) return `${townPicture("trips")}<h2>这段时间没有足迹</h2><p>试试其他日期，或清除筛选。</p>`;
  if (!t) return `${townPicture("trips")}
      <h2>第一站，去哪儿了？</h2><p>写下到访日期和城市，把那一天的照片贴在地图旁边。</p>`;
  return `${tripPrint(t,index,"feature-print")}
    <div class="feature-ticket"><span>第 ${String(number).padStart(2,"0")} / ${String(total).padStart(2,"0")} 站</span>
      <time>${t.day.replaceAll("-"," . ")}</time></div>
    <div class="feature-city"><h2>${esc(t.title)}</h2>${doBtn("postcard","制作明信片","mail","icon",t.id)}</div>
    <p>${esc(t.note||state.profiles[t.author].name+" 记录了这一站")}</p>`;
}
function routeControls(count) {
  if (count<2) return "";
  return `<div class="route-bar">
    <button id="routePlay" class="primary">${icon("play")}回放路线</button>
    <button class="icon" id="routePrev" aria-label="上一站">${icon("skip-back")}</button>
    <input id="routeSeek" type="range" aria-label="跳到指定站点" min="0" max="${count-1}" step="1" value="${count-1}">
    <button class="icon" id="routeNext" aria-label="下一站">${icon("skip-forward")}</button>
    <select id="routeSpeed" aria-label="回放速度">${[.5,1,2].map(n=>`<option value="${n}" ${atlas.speed===n?"selected":""}>${n}×</option>`).join("")}</select>
  </div>`;
}
function atlasTools(editor=false) {
  return `<div class="atlas-tools"><button type="button" data-map="fit" title="重置视图" aria-label="重置视图">${icon("scan")}</button>
    <button type="button" data-map="out" title="缩小" aria-label="缩小">${icon("minus")}</button>
    <button type="button" data-map="in" title="放大" aria-label="放大">${icon("plus")}</button></div>
    <canvas id="${editor?"tripPicker":"atlasMap"}" aria-label="${editor?"点选城市附近的大致位置":"旅行足迹地图，按日期连接标记"}" tabindex="0"></canvas>`;
}
function routeDiary(trips) {
  if (!trips.length) return "";
  const expenses=Object.groupBy(rowsOf("expense").filter(r=>r.tripId),r=>r.tripId);
  const stamps=trips.slice().reverse();
  const costs=stamps.reduce((n,t)=>n+totalAmount(expenses[t.id]||[]),0);
  const photos=tripRoll(trips).length;
  return `<section class="route-diary"><div class="paper-head"><h2>沿途各站</h2>
    <small>${photos} 张照片${costs?" · 关联开销 "+yuan(costs):""}</small></div>
    <div class="stop-strip" id="stopStrip">${stamps.map((t,i)=>{
      const sum=totalAmount(expenses[t.id]||[]);
      return `<button type="button" data-do="jumpStop" data-value="${t.id}" aria-pressed="${t.id===atlas.focus}">
        <small>${String(i+1).padStart(2,"0")}　${t.day.replaceAll("-",".")}</small>
        <b>${esc(t.title)}</b><span>${travelPhotos(t).length} 张照片${sum?" · "+yuan(sum):""}</span></button>`;
    }).join("")}</div>
    ${photos&&!atlas.city?doBtn("saveTravelBook","把这段旅程存为相册","book-plus","link"):""}</section>`;
}
function tripPage() {
  const {all,years,trips,cities,visible}=tripCollection();
  const unmarked=trips.filter(t=>!tripPoint(t)).length,wishes=tripWishes(),index=travelIndex();
  const active=trips.find(t=>t.id===atlas.focus);
  const tabs=[["notes","沿途手记"],["photos","旅行相册"],["stamps","城市印章"]];
  const collection=atlas.mode==="photos"?travelGallery(visible,index):atlas.mode==="stamps"?
    `<div class="travel-stamps">${[...cities].map(([name,items],i)=>tripStamp(name,items,i)).join("")}</div>`:
    `<div class="travel-cards">${visible.map(t=>travelCard(t,index)).join("")}</div>`;
  return `<div id="atlas">
    <header class="journey-head"><div><h1>旅行足迹</h1>
      <p>${cities.size} 座城市　·　${trips.length} 次到访　·　直线约 <b id="airDistance">–</b> km</p></div>
      <div class="quick"><select id="atlasYear" aria-label="按年份查看"><option value="">全部年份</option>
        ${years.map(y=>`<option value="${y}" ${atlas.year===y?"selected":""}>${y} 年</option>`).join("")}</select>
      ${all.length?doBtn("travelRange","按日期","calendar-days","link"):""}
      ${addBtn("trip","点亮城市")}</div>
    </header>
    ${atlas.start?`<div class="route-period"><b>${atlas.start} 至 ${atlas.end}</b>${doBtn("allStops","清除日期","x","link")}</div>`:""}
    <div class="atlas-cover">
      <section class="atlas-map" aria-label="地图与足迹">
        <div class="atlas-caption">${icon("route")}<b id="routeCaption" aria-live="polite"></b></div>
        ${atlasTools()}<canvas id="routeLayer" aria-hidden="true"></canvas>
        <div id="atlasLabels"></div>
        <div id="atlasMessage" role="status">正在展开地图…</div>
        <span class="atlas-source">Natural Earth · <a href="https://www.geonames.org/export/" target="_blank" rel="noreferrer">GeoNames</a></span>
      </section>
      <aside id="tripFeature">${tripFeature(active,trips.length-trips.indexOf(active),trips.length,index)}</aside>
      ${routeControls(trips.length)}
    </div>
    ${routeDiary(trips)}
    ${unmarked?`<p class="atlas-hint">${unmarked} 站没有地图标记，回放时会展示手记，路线在此处断开。</p>`:""}
    ${trips.length?`<div class="journey-nav"><div class="album-tabs" role="group" aria-label="旅行视图">
      ${tabs.map(([key,label])=>`<button data-do="tripMode" data-value="${key}" aria-pressed="${atlas.mode===key}">${label}</button>`).join("")}</div>
      <select id="atlasCity" aria-label="按城市筛选"><option value="">全部城市</option>
        ${[...cities.keys()].map(city=>`<option value="${esc(city)}" ${city===atlas.city?"selected":""}>${esc(city)}</option>`).join("")}</select></div>
      <div id="tripCollection">${collection}</div>`:
      all.length?`<div class="journey-blank">这段时间没有足迹。${doBtn("allStops","查看全部","rotate-ccw","link")}</div>`:
      `<div class="journey-start"><div><h2>从一张照片出发</h2><p>选一张旅行照片，把拍下它的那天写进足迹。</p></div>
      ${photos().length?`<div class="trip-starters">${photos().slice(0,6).map(p=>`<button type="button" data-do="tripFromPhoto" data-value="${p.id}">
        <img src="${esc(p.image)}" loading="lazy" alt="${esc(p.content.slice(0,35)||"旅行照片")}"><small>${stampDay(p.createdAt)}</small></button>`).join("")}</div>`:goPage("album","打开相册","outline","images")}</div>`}
    ${wishes.length?`<section class="travel-wishes"><div class="paper-head"><h2>想一起去</h2>${goPage("wishes","心愿单","link","arrow-up-right")}</div>
      <div>${wishes.map(w=>doBtn("tripWish",w.content,"flag","soft",w.id)).join("")}</div><p class="sub">点选一项旅行心愿，在记录到访时一起勾选。</p></section>`:""}
  </div>`;
}
extraPages.trips=tripPage;

function editTrip(t=null,wish=null,photo=null) {
  const wishes=tripWishes();
  const manual=Array.isArray(t?.pin);
  let pin=manual?t.pin:null;
  const mode=manual?"manual":t?.pin||"auto";
  const available=photos(),chosen=photo?[photo.id]:travelPhotos(t).slice();
  const books=rowsOf("photobook").filter(b=>b.photos.length);
  openEditor(t?"编辑旅行足迹":"点亮一座城市",`
    ${inputBox("title","城市或地点","text",t?.title||atlas.city,"required maxlength=60 list=tripCities autocomplete=off placeholder=例如，杭州")}
    <datalist id="tripCities">${[...travelCities.keys()].map(n=>`<option value="${esc(n)}"></option>`).join("")}</datalist>
    <div class="trip-settings">${inputBox("day","到访日期","date",t?.day||(photo?stampDay(photo.createdAt):todayKey()),`required min="1900-01-01" max="${todayKey()}"`)}
    ${selectBox("mode","地图标记",[["auto","按城市匹配"],["manual","在地图上选点"],["none","只记文字和照片"]],mode)}</div>
    <div class="atlas-map picker-map" id="pointEditor" hidden>${atlasTools(true)}</div>
    <p class="sub" id="pinSummary" role="status"></p>
    <label id="saveTripPin" class="consent-check" hidden><input type="checkbox" name="keepPoint">同意将所选位置取整到 0.1°，和足迹一起保存并向另一半展示。</label>
    ${available.length?`<div class="trip-picks"><div class="paper-head"><b>旅行照片</b>
      ${books.length?`<select id="tripSource" aria-label="从相册选图"><option value="">全部照片</option>
        ${books.map(b=>`<option value="${b.id}">${esc(b.title)}</option>`).join("")}</select>`:""}</div>
      ${selectionGrid(available)}</div>`:'<p class="sub">还没有照片，可以先保存足迹，在双人相册上传后再来选。</p>'}
    ${!t&&wishes.length?selectBox("wish","同时完成旅行心愿（选填）",[["","不勾选心愿"],...wishes.map(w=>[w.id,w.content])],wish?.id):""}
    <label>旅行回忆（选填）<textarea name="note" rows="3" maxlength="180" placeholder="那天最难忘的一刻……">${esc(t?.note)}</textarea></label>`,
    t?"保存修改":"保存足迹",async data=>{
      const picked=wishes.find(w=>w.id===data.wish);
      if (data.mode==="manual"&&!pin) throw new Error("请在地图上点选一个位置。");
      const payload={title:data.title,day:data.day,photos:chosen,note:data.note,
        pin:data.mode==="manual"?pin:data.mode,keepPoint:data.keepPoint==="on",
        ...(picked&&{wish:picked.id,wishTitle:picked.content}),...(t&&{id:t.id,rev:t.rev||0})};
      await saveTogether("trip",payload);
      resetTravel();
      if (tab==="trips") renderBook();
      else navigate("trips");
      toast(picked?"足迹已保存，旅行心愿也实现了。":"这段回忆已经收好。");
    });
  $("modal").dataset.kind="trip";
  if (available.length) {
    const inputs=[...$("fields").querySelectorAll("[name=picked]")];
    function showSelection() {
      for (const input of inputs) {
        const pos=chosen.indexOf(input.value);
        input.checked=pos>=0;
        input.closest("label").querySelector("span").textContent=pos>=0?String(pos+1):"";
      }
      $("pickCount").textContent="已选 "+chosen.length+" / 12 张 · 按勾选顺序排列，第 1 张为封面";
    }
    showSelection();
    document.querySelector(".trip-picks .album-picker").onchange=event=>{
      const {value,checked}=event.target;
      $("modalError").textContent="";
      if (!checked) chosen.splice(chosen.indexOf(value),1);
      else if (chosen.length<12) chosen.push(value);
      else $("modalError").textContent="每一站最多选 12 张。";
      showSelection();
    };
    if ($("tripSource")) $("tripSource").onchange=event=>{
      const book=books.find(b=>b.id===event.target.value);
      const ids=book&&new Set(book.photos);
      for (const input of inputs) input.closest("label").hidden=!!ids&&!ids.has(input.value);
    };
  }
  const fields=$("editor").elements;
  const title=fields.namedItem("title"),modeField=fields.namedItem("mode");
  const picker=$("pointEditor"),summary=$("pinSummary");
  let mounted=false;
  function describe() {
    const manual=modeField.value==="manual";
    $("saveTripPin").hidden=picker.hidden=!manual;
    fields.keepPoint.required=manual;
    const name=cityName(title.value);
    summary.textContent=manual?(pin?`已选经度 ${pin[0]/10}°，纬度 ${pin[1]/10}°。可拖动地图，点选修改。`:"拖动或缩放地图，再点选位置。"):
      modeField.value==="none"?"保留城市印章，不在地图上显示这条记录。":
      !name?"城市名在本机匹配，不会读取设备位置。":travelCities.has(name)?`已匹配${name}附近，另一半可见标记。`:
      "未匹配到城市，可手动选点，或直接保存为无标记的足迹。";
    if (manual&&!mounted) {
      mounted=true;
      const initial=pin?pin.map(n=>n/10):travelCities.get(name);
      drawTravelMap(picker,[],point=>{
        pin=point.map(n=>Math.round(n*10));
        fields.keepPoint.checked=false;
        describe();
      },initial,!!pin).catch(()=>{summary.textContent="地图加载失败，请稍后重试。";mounted=false;});
    }
  }
  title.oninput=modeField.onchange=describe;
  describe();
}

function focusCity(name) {
  const {cities,trips}=tripCollection();
  atlas.city=name;
  atlas.focus=(cities.get(name)||trips)[0]?.id||"";
  atlas.playing=false;
  atlas.elapsed=0;
  atlas.view=null;
  if (atlas.mode==="stamps"&&name) atlas.mode="notes";
  renderBook();
}
function showTripOnMap(id) {
  Object.assign(atlas,{focus:id,playing:false,elapsed:0,view:null});
  renderBook();
  document.querySelector(".atlas-cover").scrollIntoView({block:"center",behavior:motionEnabled()?"smooth":"instant"});
}
Object.assign(extraActions,{
  trip:()=>editTrip(),
  tripFromPhoto:id=>{
    const photo=travelIndex().get(id);
    if (!photo) return toast("这张照片已经不可用。");
    editTrip(null,null,photo);
  },
  jumpStop:id=>{
    atlas.city="";
    showTripOnMap(id);
  },
  allStops:()=>{resetTravel();renderBook();},
  travelRange:()=>{
    const {all}=tripCollection();
    const bounds=`required min="1900-01-01" max="${todayKey()}"`;
    openEditor("选择一段旅程",inputBox("start","从哪天出发","date",atlas.start||all.at(-1)?.day,bounds)+
      inputBox("end","到哪天结束","date",atlas.end||all[0]?.day,bounds)+
      '<p class="sub">只回放这段时间内的足迹，同时筛选相册、印章和关联开销。</p>',"展开路线",({start,end})=>{
        if (start>end) throw new Error("结束日期不能早于出发日期。");
        resetTravel();
        Object.assign(atlas,{start,end});
        renderBook();
      });
  },
  editTrip:id=>editTrip(tripById(id)),
  tripWish:id=>editTrip(null,tripWishes().find(w=>w.id===id)),
  city:name=>focusCity(atlas.city===name?"":name),
  locateTrip:showTripOnMap,
  tripMode:mode=>{
    atlas.mode=mode;
    renderBook();
    enterPage([$("tripCollection")],8);
  },
  tripRoll:id=>{atlas.roll=id;showPhoto(travelPhotos(tripById(id))[0]);},
  rollPhoto:id=>{atlas.roll="";showPhoto(id);},
  saveTravelBook,
  postcard:id=>createPostcard(tripById(id))
});

function mountTravel() {
  atlasObserver?.disconnect();
  cancelAnimationFrame(routeFrame);
  paintRoute=null;
  if (tab!=="trips") return resetTravel();
  if (atlas.start) $("atlasYear").insertAdjacentHTML("afterbegin",'<option value="range" selected disabled>选定日期</option>');
  $("atlasYear").onchange=event=>{
    resetTravel();
    atlas.year=event.target.value;
    renderBook();
  };
  if ($("atlasCity")) $("atlasCity").onchange=event=>focusCity(event.target.value);
  const box=$("atlasMap").parentElement;
  const {trips}=tripCollection();
  mountRoutePlayer(trips.slice().reverse());
  drawTravelMap(box,trips).catch(()=>{
    if (!box.isConnected) return;
    $("atlasMessage").hidden=false;
    $("atlasMessage").textContent="地图加载失败，仍可翻看手记和相册。";
  });
}

const stopDuration=3800,travelDuration=1400;
function mountRoutePlayer(steps) {
  const play=$("routePlay"),seek=$("routeSeek"),index=travelIndex();
  const last=steps.length-1;
  let at=steps.findIndex(t=>t.id===atlas.focus),previousTime=0;
  if (at>=last) {
    atlas.playing=false;
    atlas.elapsed=0;
  }
  function syncControls() {
    const step=steps[at];
    $("routeCaption").textContent=step?`${step.title}${tripPoint(step)?"":" · 未标记"}`:"我们的路线";
    const strip=$("stopStrip");
    if (strip) for (const button of strip.children) {
      const selected=button.dataset.value===step?.id;
      button.setAttribute("aria-pressed",String(selected));
      if (selected) strip.scrollLeft=button.offsetLeft-(strip.clientWidth-button.offsetWidth)/2;
    }
    if (!play) return;
    seek.value=String(at);
    seek.setAttribute("aria-valuetext",`第 ${at+1} 站，${step.title}`);
    $("routePrev").disabled=at<=0;
    $("routeNext").disabled=at>=last;
    const label=atlas.playing?"暂停":at===last?"回放路线":atlas.elapsed>0?"继续播放":"播放路线";
    play.innerHTML=icon(atlas.playing?"pause":"play")+label;
    play.setAttribute("aria-label",label);
    for (const pin of document.querySelectorAll(".atlas-pin")) {
      pin.setAttribute("aria-pressed",String(pin.dataset.value===cityName(step.title)&&!!tripPoint(step)));
    }
    icons();
  }
  function jump(next,playing) {
    if (!playing) cancelAnimationFrame(routeFrame);
    at=next;
    Object.assign(atlas,{focus:steps[at].id,playing,elapsed:0});
    if (atlas.city) {
      atlas.city="";
      renderBook();
      $("routeSeek")?.focus({preventScroll:true});
      return;
    }
    $("tripFeature").innerHTML=tripFeature(steps[at],at+1,steps.length,index);
    enterPage([$("tripFeature").firstElementChild,$("tripFeature").querySelector(".feature-city")],7);
    syncControls();
    paintRoute?.();
  }
  function tick(now) {
    if (!play.isConnected||!atlas.playing) return;
    if (!document.hidden&&!$("modal").open&&!$("viewer").open) {
      atlas.elapsed+=previousTime?Math.min(100,now-previousTime)*atlas.speed:0;
      if (atlas.elapsed>=stopDuration) jump(at+1,at+1<last);
      else if (atlas.elapsed>=stopDuration-travelDuration&&motionEnabled()) paintRoute?.();
    }
    previousTime=now;
    if (atlas.playing) routeFrame=requestAnimationFrame(tick);
  }
  syncControls();
  if (!play) return;
  if (atlas.playing) routeFrame=requestAnimationFrame(tick);
  play.onclick=()=>{
    if (atlas.playing) {
      atlas.playing=false;
      cancelAnimationFrame(routeFrame);
      syncControls();
      return;
    }
    if (at===last||atlas.city) {
      Object.assign(atlas,{city:"",focus:steps[0].id,elapsed:0,playing:true,view:null});
      return renderBook();
    }
    atlas.playing=true;
    syncControls();
    previousTime=0;
    routeFrame=requestAnimationFrame(tick);
  };
  seek.oninput=()=>jump(Number(seek.value),false);
  $("routePrev").onclick=()=>jump(at-1,false);
  $("routeNext").onclick=()=>jump(at+1,false);
  $("routeSpeed").onchange=e=>{atlas.speed=Number(e.target.value);};
}

// The basemap is static during a replay. Only the short route overlay is redrawn on each frame.
function routePainter(steps,projection,scale) {
  const canvas=$("routeLayer"),ctx=canvas.getContext("2d"),base=$("atlasMap");
  canvas.width=base.width;
  canvas.height=base.height;
  ctx.scale(scale,scale);
  const points=steps.map(tripPoint);
  const segments=points.map((point,i)=>point&&points[i+1]?d3.geoInterpolate(point,points[i+1]):null);
  const path=d3.geoPath(projection,ctx);
  const ink=getComputedStyle($("atlas")).getPropertyValue("--stamp").trim();
  let active=-1,paths;
  return ()=>{
    const i=steps.findIndex(t=>t.id===atlas.focus);
    ctx.clearRect(0,0,canvas.width/scale,canvas.height/scale);
    if (i<0) return;
    if (i!==active) {
      active=i;
      paths=points.slice(0,i).flatMap((p,n)=>segments[n]?[[p,points[n+1]]]:[]);
    }
    const progress=motionEnabled()?Math.max(0,1-(stopDuration-atlas.elapsed)/travelDuration):0;
    const point=progress&&segments[i]?segments[i](progress):points[i];
    const completed=progress&&segments[i]?[...paths,[points[i],point]]:paths;
    ctx.beginPath();
    path({type:"MultiLineString",coordinates:completed});
    ctx.lineWidth=2.4;
    ctx.strokeStyle=ink;
    ctx.stroke();
    if (!point) return;
    const [x,y]=projection(point);
    ctx.fillStyle=ink;
    ctx.globalAlpha=.16;
    ctx.beginPath();ctx.arc(x,y,16,0,2*Math.PI);ctx.fill();
    ctx.globalAlpha=1;
    ctx.beginPath();ctx.arc(x,y,7,0,2*Math.PI);ctx.fill();
    ctx.strokeStyle="#fff";ctx.lineWidth=2.5;ctx.stroke();
  };
}

// Cut the world at the largest empty longitude gap, so trips across the date line stay together.
function atlasExtent(points) {
  if (!points.length) return {lon:107,lat:28,dx:104,dy:55};
  const lons=points.map(p=>p[0]).sort((a,b)=>a-b);
  let high=-90,low=90;
  for (const [,lat] of points) {high=Math.max(high,lat);low=Math.min(low,lat);}
  let gap=-1,start=0;
  lons.forEach((lon,i)=>{
    const next=lons[i+1]??lons[0]+360;
    if (next-lon>gap) {gap=next-lon;start=next;}
  });
  return {lon:(start+(360-gap)/2+180)%360-180,lat:(high+low)/2,dx:360-gap,dy:high-low};
}
function atlasRoutes(trips) {
  const routes=[];
  let previous=null,total=0;
  for (const t of trips.slice().reverse()) {
    const point=tripPoint(t);
    if (point&&previous) {
      routes.push([previous,point]);
      total+=d3.geoDistance(previous,point)*6371.0088;
    }
    previous=point;
  }
  return {routes,total:Math.round(total)};
}
async function drawTravelMap(box,trips,onPick,initial,hasPin=false) {
  const canvas=box.querySelector("canvas"),ctx=canvas.getContext("2d");
  const land=await mapData();
  if (!canvas.isConnected||onPick&&!$("modal").open) return;
  const stops=trips.map(t=>({city:cityName(t.title),point:tripPoint(t)})).filter(d=>d.point);
  const {routes,total}=atlasRoutes(trips);
  const extent=atlasExtent(initial?[initial]:stops.map(s=>s.point));
  const reference=[...travelCities];
  if (initial) reference.sort((a,b)=>Number(b[1]===initial)-Number(a[1]===initial));
  let view=onPick?null:atlas.view,projection,frame,start,marker=hasPin?initial:null;
  const labels=box.querySelector("#atlasLabels");
  if (!onPick) {
    $("airDistance").textContent=total.toLocaleString("zh-CN");
    const msg=$("atlasMessage");
    msg.hidden=!!stops.length;
    msg.textContent=trips.length?"编辑足迹即可补上标记":atlas.start?"暂无到访记录":"点亮第一座城市，开始绘制路线";
  }
  function draw() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!canvas.isConnected||!w||!h) return;
    if (view?.width!==w) view=null;
    const scale=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    ctx.scale(scale,scale);
    if (!view) {
      const margin=onPick?24:Math.min(74,w*.2);
      const regional=!onPick&&stops.length>1&&(extent.dx>.05||extent.dy>.05);
      const unit=Math.min((w-2*margin)/Math.max(extent.dx,regional?1.6:10),(h-2*margin)/Math.max(extent.dy,regional?1.1:7));
      view={lon:extent.lon,lat:extent.lat,unit:Math.max(.5,unit),width:w};
    }
    view.unit=Math.min(130,Math.max(w/360,view.unit));
    view.lat=Math.max(-89,Math.min(89,view.lat));
    view.lon=(view.lon+540)%360-180;
    if (!onPick) atlas.view=view;
    const unit=view.unit;
    projection=d3.geoEquirectangular().rotate([-view.lon,0]).center([0,view.lat])
      .scale(unit*180/Math.PI).translate([w/2,h/2]).clipExtent([[0,0],[w,h]]).precision(.4);
    const path=d3.geoPath(projection,ctx);
    function layer(feature,fill,stroke,width=1) {
      ctx.beginPath();path(feature);
      if (fill) {ctx.fillStyle=fill;ctx.fill();}
      if (stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
    }
    layer(land,"#f6f1e2","#93b5ae",1.5);
    const step=unit<4?30:unit<9?10:unit<20?5:unit<56?2:1;
    layer(d3.geoGraticule().step([step,step])(),null,"#55796720",.85);
    // Sparse reference labels help orient inland stops and the manual picker.
    const occupied=[];
    for (const el of box.querySelectorAll(".atlas-tools,.atlas-caption,.atlas-source")) {
      occupied.push([el.offsetLeft+el.offsetWidth/2,el.offsetTop+el.offsetHeight/2,el.offsetWidth/2+3,el.offsetHeight/2+3]);
    }
    const inside=([x,y],mx=0,my=mx)=>x>=mx&&x<w-mx&&y>=my&&y<h-my;
    function take(x,y,rx,ry) {
      if (occupied.some(([a,b,u,v])=>Math.abs(a-x)<rx+u&&Math.abs(b-y)<ry+v)) return false;
      occupied.push([x,y,rx,ry]);
      return true;
    }
    if (labels) {
      labels.replaceChildren();
      const current=trips.find(t=>t.id===atlas.focus);
      const selected=current&&tripPoint(current)?cityName(current.title):"";
      const ordered=stops.slice().sort((a,b)=>Number(b.city===selected)-Number(a.city===selected));
      for (const {point} of stops) {
        const [x,y]=projection(point);
        if (inside([x,y])) occupied.push([x,y,10,10]);
      }
      const used=new Set();
      for (const {point,city} of ordered) {
        const [x,y]=projection(point);
        const key=city+":"+point.join(",");
        if (!inside([x,y],5)||used.has(key)) continue;
        used.add(key);
        const size=Math.min(52,10+Array.from(city).length*7);
        const positions=[[size+12,0],[-size-12,0],[0,-27],[0,27],[-15,-30],[15,-30],[15,30],[-15,30]];
        const offset=positions.find(([dx,dy])=>inside([x+dx,y+dy],size,16)&&take(x+dx,y+dy,size,14));
        const button=document.createElement("button");
        button.className="atlas-pin";
        button.type="button";
        button.dataset.do="city";button.dataset.value=city;
        button.ariaLabel="查看"+city+"足迹";
        button.title=city;
        button.setAttribute("aria-pressed",String(city===selected));
        button.style.left=x+"px";button.style.top=y+"px";
        if (offset) {
          const label=document.createElement("span");
          label.style.transform="translate("+offset[0]+"px,"+offset[1]+"px)";
          label.textContent=city;
          button.append(label);
        }
        labels.append(button);
      }
    }
    if (unit>=3) {
      ctx.font="11px sans-serif";ctx.textAlign="center";
      for (const [city,point] of reference) {
        const [x,y]=projection(point);
        if (!inside([x,y],36,26)||!take(x,y,35,21)) continue;
        ctx.fillStyle="#47696086";
        ctx.beginPath();ctx.arc(x,y,2,0,Math.PI*2);ctx.fill();
        ctx.fillText(city,x,y+14);
      }
    }
    const route={type:"MultiLineString",coordinates:routes};
    layer(route,null,"#fffaf3df",4.2);
    ctx.setLineDash([6,4]);
    layer(route,null,"#817369af",1.8);
    ctx.setLineDash([]);
    if (!onPick) {
      paintRoute=routePainter(trips.slice().reverse(),projection,scale);
      paintRoute();
    }
    if (marker) {
      const [x,y]=projection(marker);
      ctx.fillStyle="#cf4938";ctx.strokeStyle="#fff";ctx.lineWidth=3;
      ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    if (onPick&&canvas.matches(":focus-visible")) {
      ctx.strokeStyle="#234a50";ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(w/2-10,h/2);ctx.lineTo(w/2+10,h/2);
      ctx.moveTo(w/2,h/2-10);ctx.lineTo(w/2,h/2+10);ctx.stroke();
    }
  }
  function requestDraw() {
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(draw);
  }
  const observer=new ResizeObserver(requestDraw);
  observer.observe(canvas);
  if (onPick) {
    canvas.onfocus=canvas.onblur=requestDraw;
    $("modal").addEventListener("close",()=>observer.disconnect(),{once:true});
  }
  else atlasObserver=observer;
  draw();
  for (const btn of box.querySelectorAll("[data-map]")) btn.onclick=()=>{
    if (!view) return;
    if (btn.dataset.map==="fit") view=null;
    else view.unit*=btn.dataset.map==="in"?1.65:1/1.65;
    draw();
  };
  canvas.onpointerdown=e=>{
    if (!view||!e.isPrimary||e.button!==0) return;
    canvas.setPointerCapture(e.pointerId);
    start={id:e.pointerId,x:e.clientX,y:e.clientY,...view};
  };
  canvas.onpointermove=e=>{
    if (e.pointerId!==start?.id) return;
    const dx=e.clientX-start.x,dy=e.clientY-start.y;
    if (!start.moved&&Math.hypot(dx,dy)<5) return;
    start.moved=true;
    view.lon=start.lon-dx/start.unit;
    view.lat=start.lat+dy/start.unit;
    requestDraw();
  };
  canvas.onpointerup=e=>{
    if (e.pointerId!==start?.id) return;
    if (!start.moved&&onPick) {
      const rect=canvas.getBoundingClientRect();
      const p=projection.invert([e.clientX-rect.left,e.clientY-rect.top]);
      if (Math.abs(p[1])<=90) {
        marker=p.map(n=>Math.round(n*10)/10);
        onPick(marker);
        draw();
      }
    }
    start=null;
  };
  canvas.onpointercancel=()=>{start=null;};
  canvas.onkeydown=e=>{
    if (!view) return;
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
    if (dir) {
      view.lon+=dir[0]*36/view.unit;
      view.lat+=dir[1]*36/view.unit;
    } else if (e.key==="Enter"&&onPick) {
      marker=[view.lon,view.lat].map(n=>Math.round(n*10)/10);
      onPick(marker);
    } else return;
    e.preventDefault();
    draw();
  };
}
