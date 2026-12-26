"use strict";

const atlas={year:"",city:"",expanded:false};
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
  const trips=all.filter(t=>t.day.startsWith(atlas.year));
  const cities=new Map();
  for (const t of trips) {
    const name=cityName(t.title);
    if (!cities.has(name)) cities.set(name,[]);
    cities.get(name).push(t);
  }
  if (!cities.has(atlas.city)) atlas.city="";
  return {years,trips,cities};
}
function tripStamp(city,items,index) {
  return `<button type="button" class="city-stamp ink-${index%4}" data-do="city" data-value="${esc(city)}"
    aria-pressed="${atlas.city===city}" title="${esc(city)} · 到访 ${items.length} 次">
    <span>${icon(["mountain","train-front","sunrise","sailboat"][index%4])}
      <b>${esc(city)}</b><time>${items.at(-1).day.replaceAll("-",".")}</time>
      <small>到访 ${items.length} 次</small></span></button>`;
}
function travelCard(t) {
  const photo=state.dailies.find(p=>p.image&&p.id===t.photo);
  const wish=state.wishes.find(w=>w.id===t.wish);
  return `<article class="paper travel-card">
    ${photo?imageButton(photo,"trip-photo"):`<div class="trip-photo sketch-view" aria-hidden="true"></div>`}
    <div class="trip-copy"><div class="paper-head"><h3>${esc(t.title)}</h3>
      <div class="quick">${isMe(t)?doBtn("editTrip","编辑足迹","pencil","icon",t.id)+removeBtn(t):""}</div></div>
      <div class="trip-meta"><time>${t.day.replaceAll("-",".")}</time> · ${nameOf(t.author)}
        ${tripPoint(t)?"":" · 未标记"}</div>
      ${t.note?`<p>${esc(t.note)}</p>`:""}
      ${wish?`<p class="trip-wish">${icon("sparkles")}${esc(wish.content)}</p>`:""}
      <div>${doBtn("postcard","制作明信片","mail","link",t.id)}</div>
    </div></article>`;
}
function atlasTools(editor=false) {
  return `<div class="atlas-tools"><button type="button" data-map="fit" title="重置视图" aria-label="重置视图">${icon("scan")}</button>
    <button type="button" data-map="out" title="缩小" aria-label="缩小">${icon("minus")}</button>
    <button type="button" data-map="in" title="放大" aria-label="放大">${icon("plus")}</button></div>
    <canvas id="${editor?"tripPicker":"atlasMap"}" aria-label="${editor?"点选城市附近的大致位置":"旅行足迹地图，按日期连接标记"}" tabindex="0"></canvas>`;
}
function tripPage() {
  const {years,trips,cities}=tripCollection();
  const visible=cities.get(atlas.city)||trips;
  const stops=trips.filter(tripPoint).length;
  const wishes=tripWishes();
  const stamps=[...cities];
  const shown=atlas.expanded?stamps:stamps.slice(0,7);
  if (atlas.city&&!shown.some(([name])=>name===atlas.city)) shown[shown.length-1]=[atlas.city,cities.get(atlas.city)];
  return `<div id="atlas" class="stack">
    <div class="atlas-cover">
      <section class="atlas-map" aria-label="地图与足迹">
        <div class="atlas-caption">${icon("route")}<b>${esc(atlas.city||"我们的路线")}</b></div>
        ${atlasTools()}
        <div id="atlasLabels"></div>
        <div id="atlasMessage" role="status">正在展开地图…</div>
        <span class="atlas-source">Natural Earth · <a href="https://www.geonames.org/export/" target="_blank" rel="noreferrer">GeoNames</a></span>
      </section>
      <aside class="atlas-summary">
        <div class="atlas-ticket"><span>${icon("plane")} XIANGYU</span>
          <select id="atlasYear" aria-label="按年份查看"><option value="">全部年份</option>
            ${years.map(y=>`<option value="${y}" ${atlas.year===y?"selected":""}>${y} 年</option>`).join("")}</select></div>
        <h2>双人旅行护照</h2>
        <p>${esc(state.user.name)}<span> &amp; </span>${esc(partner().name)}</p>
        <div class="atlas-numbers"><div><b>${cities.size}</b>座城市</div><div><b>${trips.length}</b>次到访</div>
          <div><b id="airDistance">–</b>直线距离 (km)</div></div>
        <p class="atlas-hint">${stops===trips.length?"按到访日期连线，点城市查看回忆。":`有 ${trips.length-stops} 条足迹未标记，连线在此处断开。`}</p>
        ${addBtn("trip","点亮城市")}
      </aside>
    </div>
    ${cities.size?`<section class="paper atlas-collection"><div class="paper-head"><h2>城市印章</h2>
        <div class="quick">${atlas.city?doBtn("city","全部城市","x","link"):""}
        ${cities.size>7?doBtn("allStamps",atlas.expanded?"收起":"展开全部 "+cities.size+" 枚",atlas.expanded?"chevron-up":"chevron-down","link"):""}</div></div>
      <div class="travel-stamps">${shown.map(([name,items],i)=>tripStamp(name,items,i)).join("")}</div></section>`:
      `<div class="paper first-trip"><div><h2>第一枚印章，会落在哪里？</h2>
        <p>写下城市和到访日期，就能点亮地图。也可以从相册挑一张合照。</p></div>${doBtn("trip","记录第一站","map-pin-plus","outline")}</div>`}
    ${wishes.length?`<section class="paper travel-wishes"><div class="paper-head"><h2>想一起去</h2>${goPage("wishes","心愿单","link","arrow-up-right")}</div>
      <div>${wishes.map(w=>doBtn("tripWish",w.content,"flag","soft",w.id)).join("")}</div><p class="sub">点选一项旅行心愿，在记录到访时一起勾选。</p></section>`:""}
    ${visible.length?`<div class="paper-head trip-heading"><h2>${esc(atlas.city||"沿途回忆")} · ${visible.length}</h2>
      ${doBtn("trip","再记一站","plus","link")}</div>
      <div class="travel-cards">${visible.map(travelCard).join("")}</div>`:""}
  </div>`;
}
extraPages.trips=tripPage;

function editTrip(t=null,wish=null) {
  const wishes=tripWishes();
  const manual=Array.isArray(t?.pin);
  let pin=manual?t.pin:null;
  const mode=manual?"manual":t?.pin||"auto";
  const album=photos().map(p=>[p.id,`${stampDay(p.createdAt)} · ${state.profiles[p.author].name} · ${p.content.slice(0,24)||"照片"}`]);
  openEditor(t?"编辑旅行足迹":"点亮一座城市",`
    ${inputBox("title","城市或地点","text",t?.title||atlas.city,"required maxlength=60 list=tripCities autocomplete=off placeholder=例如，杭州")}
    <datalist id="tripCities">${[...travelCities.keys()].map(n=>`<option value="${esc(n)}"></option>`).join("")}</datalist>
    <div class="trip-settings">${inputBox("day","到访日期","date",t?.day||todayKey(),`required min="1900-01-01" max="${todayKey()}"`)}
    ${selectBox("mode","地图标记",[["auto","按城市匹配"],["manual","在地图上选点"],["none","只记文字和照片"]],mode)}</div>
    <div class="atlas-map picker-map" id="pointEditor" hidden>${atlasTools(true)}</div>
    <p class="sub" id="pinSummary" role="status"></p>
    <label id="saveTripPin" class="consent-check" hidden><input type="checkbox" name="keepPoint">同意将所选位置取整到 0.1°，和足迹一起保存并向另一半展示。</label>
    ${selectBox("photo","相册照片（选填）",[["","暂不关联"],...album],t?.photo)}
    ${!t&&wishes.length?selectBox("wish","同时完成旅行心愿（选填）",[["","不勾选心愿"],...wishes.map(w=>[w.id,w.content])],wish?.id):""}
    <label>旅行回忆（选填）<textarea name="note" rows="3" maxlength="180" placeholder="那天最难忘的一刻……">${esc(t?.note)}</textarea></label>`,
    t?"保存修改":"保存足迹",async data=>{
      const picked=wishes.find(w=>w.id===data.wish);
      if (data.mode==="manual"&&!pin) throw new Error("请在地图上点选一个位置。");
      const payload={title:data.title,day:data.day,photo:data.photo,note:data.note,
        pin:data.mode==="manual"?pin:data.mode,keepPoint:data.keepPoint==="on",
        ...(picked&&{wish:picked.id,wishTitle:picked.content}),...(t&&{id:t.id,rev:t.rev||0})};
      await saveTogether("trip",payload);
      atlas.year=atlas.city="";
      if (tab==="trips") renderBook();
      else navigate("trips");
      toast(picked?"足迹已保存，旅行心愿也实现了。":"这段回忆已经收好。");
    });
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

Object.assign(extraActions,{
  trip:()=>editTrip(),
  editTrip:id=>editTrip(tripById(id)),
  tripWish:id=>editTrip(null,tripWishes().find(w=>w.id===id)),
  city:name=>{atlas.city=atlas.city===name?"":name;renderBook();},
  allStamps:()=>{atlas.expanded=!atlas.expanded;renderBook();},
  postcard:id=>createPostcard(tripById(id))
});
let atlasObserver;
function mountTravel() {
  atlasObserver?.disconnect();
  if (tab!=="trips") {
    atlas.year=atlas.city="";
    atlas.expanded=false;
    return;
  }
  $("atlasYear").onchange=event=>{
    atlas.year=event.target.value;
    atlas.city="";
    renderBook();
  };
  const box=$("atlasMap").parentElement;
  const {trips}=tripCollection();
  drawTravelMap(box,trips).catch(()=>{
    if (box.isConnected) $("atlasMessage").textContent="地图加载失败，仍可查看下方的足迹。";
  });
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
  let view,projection,frame,start,marker=hasPin?initial:null;
  const labels=box.querySelector("#atlasLabels");
  if (!onPick) {
    $("airDistance").textContent=total.toLocaleString("zh-CN");
    const msg=$("atlasMessage");
    msg.hidden=!!stops.length;
    msg.textContent=trips.length?"编辑足迹即可补上标记":"点亮第一座城市，开始绘制路线";
  }
  function draw() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!canvas.isConnected||!w||!h) return;
    const scale=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    ctx.scale(scale,scale);
    if (!view) {
      const margin=onPick?24:Math.min(74,w*.2);
      const unit=Math.min((w-2*margin)/Math.max(extent.dx,10),(h-2*margin)/Math.max(extent.dy,7));
      view={lon:extent.lon,lat:extent.lat,unit:Math.max(.5,unit)};
    }
    view.unit=Math.min(130,Math.max(w/360,view.unit));
    view.lat=Math.max(-89,Math.min(89,view.lat));
    view.lon=(view.lon+540)%360-180;
    const unit=view.unit;
    projection=d3.geoEquirectangular().rotate([-view.lon,0]).center([0,view.lat])
      .scale(unit*180/Math.PI).translate([w/2,h/2]).clipExtent([[0,0],[w,h]]).precision(.4);
    const path=d3.geoPath(projection,ctx);
    function layer(feature,fill,stroke,width=1) {
      ctx.beginPath();path(feature);
      if (fill) {ctx.fillStyle=fill;ctx.fill();}
      if (stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
    }
    layer(land,"#f8efd6","#83b7b0",2);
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
      const ordered=stops.slice().sort((a,b)=>Number(b.city===atlas.city)-Number(a.city===atlas.city));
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
        button.setAttribute("aria-pressed",String(city===atlas.city));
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
    layer(route,null,"#b64a3e",2.3);
    ctx.setLineDash([]);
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
async function createPostcard(t) {
  const photo=photos().find(p=>p.id===t.photo);
  const names=[state.user.name,partner().name].join("  &  ");
  const art=new Image();
  art.src=photo?photo.image:"/seaside.svg";
  try { await art.decode(); }
  catch {throw new Error("图片暂时无法读取，请刷新后重试。");}
  if (tab!=="trips"||!state?.space||$("modal").open) return;
  const current=tripById(t.id);
  if (!current||current.rev!==t.rev) return toast("足迹已变化，请重新制作。");
  openEditor("旅行明信片",`<canvas id="travelPostcard" width="1500" height="1040" role="img" aria-label="明信片预览"></canvas>
    <label class="consent-check"><input type="checkbox" id="cardNames">印上双方昵称</label>
    ${t.note?'<label class="consent-check"><input type="checkbox" id="cardNote">印上回忆摘要</label>':""}
    <p class="sub">明信片含城市、到访日期和${photo?"所选照片":"海边插画"}，请预览后保存。图片在本机生成。</p>`,
    "保存 PNG",()=>{
      const a=document.createElement("a");
      a.download=`相遇-旅行明信片-${t.day}.png`;
      a.href=$("travelPostcard").toDataURL("image/png");
      a.click();
    });
  const canvas=$("travelPostcard"),ctx=canvas.getContext("2d");
  function paint() {
    ctx.fillStyle="#fff9e9";ctx.fillRect(0,0,1500,1040);
    for (let i=-20;i<1530;i+=66) {
      ctx.fillStyle=(i+20)%132===0?"#c34f43":"#265667";
      for (const y of [0,1025]) {
        ctx.beginPath();ctx.moveTo(i,y);ctx.lineTo(i+36,y);ctx.lineTo(i+24,y+15);ctx.lineTo(i-12,y+15);ctx.fill();
      }
    }
    const k=Math.max(1412/art.naturalWidth,640/art.naturalHeight);
    const width=1412/k,height=640/k;
    ctx.drawImage(art,(art.naturalWidth-width)/2,(art.naturalHeight-height)/2,width,height,44,54,1412,640);
    ctx.textAlign="left";
    ctx.fillStyle="#9b4839";ctx.font="bold 25px monospace";
    ctx.fillText("XIANGYU   /   POSTCARD     •     "+t.day.replaceAll("-","."),68,762);
    ctx.fillStyle="#234a50";ctx.font="bold 76px serif";
    const shorten=(value,limit)=>{
      const chars=Array.from(value.replace(/\s+/g," "));
      return chars.slice(0,limit).join("")+(chars.length>limit?"…":"");
    };
    ctx.fillText(shorten(t.title,20),62,863,1050);
    ctx.font="35px sans-serif";ctx.fillStyle="#41585a";
    const text=$("cardNote")?.checked?shorten(t.note,30):"沿途的风景，两个人的回忆。";
    ctx.fillText(text,68,948,1075);
    ctx.save();ctx.translate(1300,815);ctx.rotate(-.2);
    ctx.strokeStyle=ctx.fillStyle="#b04e3d";ctx.lineWidth=5;
    for (const radius of [122,110]) {
      ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.stroke();
    }
    ctx.textAlign="center";ctx.font="bold 23px monospace";ctx.fillText("★  AIR MAIL  ★",0,-42);
    ctx.font="bold 40px serif";ctx.fillText("相 遇",0,14);
    ctx.font="bold 24px sans-serif";ctx.fillText($("cardNames").checked?names:"双人旅行",0,61,158);
    ctx.restore();
  }
  paint();
  $("cardNames").onchange=paint;
  if ($("cardNote")) $("cardNote").onchange=paint;
}
