"use strict";
let landData,expireMap;
function mapData() {
  const script=src=>new Promise((resolve,reject)=>{
    const tag=document.createElement("script");
    tag.src=src;
    tag.onload=resolve;
    tag.onerror=reject;
    document.head.appendChild(tag);
  });
  if (!landData) landData=Promise.all([
    script("/d3-array.js").then(()=>script("/d3-geo.js")),
    script("/topojson-client.js"),
    fetch("/land.json").then(r=>r.json())
  ]).then(([,,geo])=>topojson.feature(geo,geo.objects.land)).catch(err=>{landData=null;throw err;});
  return landData;
}
function distancePage() {
  const {mine,other,expires}=state.distance;
  const shared=mine&&other;
  const hint=shared?"你们已互相分享本次位置":mine?"正在等对方确认，确认前对方看不到你的坐标。":
    other?partner().name+" 邀请你看看两地之间的距离":"各自选一个大致位置，看看相隔多远。";
  return `<div class="distance-layout duo-grid split"><section class="paper globecard">
    <div class="globe-title"><h1>两地之间</h1>
    <h2 id="miles">${shared?"正在测量直线距离…":mine?"等待对方确认":other?"收到位置邀请":"我们相隔多远？"}</h2></div>
    <canvas id="world" width="1080" height="640" role="img" aria-label="两人距离地图"></canvas>
    <div class="globe-legend">${shared?`<b>${esc(state.user.name)}</b><b>${nameOf(partner().id)}</b>
      <button type="button" class="link" id="mapZoom">看全球</button>`:"双方确认后才会标出位置"}</div>
    <small id="mapNotice">底图来自 Natural Earth · 经纬度取约数</small></section>
    <aside class="stack">${panel("本次分享",`<p>${esc(hint)}</p>${expires?`<p class="sub">${time(expires)} 自动结束</p>`:""}
      <div class="share-people">${[state.user,partner()].map((p,i)=>
      `<div>${avatar(p)}<b>${esc(p.name)}</b><small>${(i?other:mine)?"已确认":"未分享"}</small></div>`).join("")}</div>
      ${mine?"":doBtn("pickPoint","选择我的位置","map-pin","primary")}
      ${mine||other?doBtn("stopPoint",mine?"结束双方分享":"拒绝邀请","map-pin-off","outline"):""}`)}
    ${panel("只分享这一次",`<p class="sub">位置在你的设备上取整到 0.1°。双方都确认后，对方能看到你的大致坐标。这里显示的是球面距离，实际路程会不同。</p>
      <p class="sub">从第一人确认起最多 24 小时，期间不会跟踪移动。任一方结束时会清除双方在当前空间的分享。</p>`)}</aside></div>`;
}
function renderGlobe(canvas,land,points,global=false) {
  const ctx=canvas.getContext("2d"),W=canvas.width,H=canvas.height;
  const mid=points?d3.geoInterpolate(...points)(.5):[110,25];
  const angle=points?d3.geoDistance(...points):0;
  const size=points&&!global?Math.max(288,Math.min(2600,239/Math.max(.01,Math.sin(angle/2)))):288;
  const projection=d3.geoOrthographic().rotate([-mid[0],-mid[1]]).translate([W/2,H/2]).scale(size).precision(.35);
  const path=d3.geoPath(projection,ctx);
  ctx.clearRect(0,0,W,H);
  const layer=(shape,fill,stroke,width=1)=>{
    ctx.beginPath();path(shape);
    if (fill) {ctx.fillStyle=fill;ctx.fill();}
    if (stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  };
  const sea=ctx.createLinearGradient(0,0,W,H);
  sea.addColorStop(0,"#d1edf5");sea.addColorStop(1,"#83b3d5");
  layer({type:"Sphere"},sea,"#fff",5);
  layer(land,"#f5f2df","#e4e1cb",1);
  layer(d3.geoGraticule().step([10,10])(),"","#37688921",1.3);
  if (!points) return;
  ctx.setLineDash([9,8]);
  layer({type:"LineString",coordinates:points},null,"#77485d",5);
  ctx.setLineDash([]);
  points.forEach((point,i)=>{
    const [x,y]=projection(point);
    ctx.beginPath();ctx.arc(x,y,i?12:19,0,2*Math.PI);
    ctx.fillStyle=i?"#d45073":"#275985";ctx.fill();ctx.strokeStyle="white";ctx.lineWidth=4;ctx.stroke();
  });
}
async function showDistance() {
  clearTimeout(expireMap);
  const canvas=$("world"),status=state.distance;
  if (status.expires) expireMap=setTimeout(()=>{
    if (!canvas.isConnected) return;
    canvas.width=canvas.width;
    $("miles").textContent="分享已结束";
    refresh().catch(()=>{});
  },Math.max(1000,status.expires-Date.now()+250));
  try {
    const land=await mapData();
    if (!canvas.isConnected) return;
    const {points,expires}=status.mine&&status.other?await api("distance"):{};
    if (!canvas.isConnected) return;
    if (points && expires>Date.now()) {
      const dist=d3.geoDistance(...points)*6371.0088;
      $("miles").textContent=dist<1?"在同一处附近":"约 "+Math.round(dist).toLocaleString("zh-CN")+" 公里";
      let global=false;
      $("mapZoom").onclick=()=>{
        if (expires<=Date.now()) return;
        global=!global;
        renderGlobe(canvas,land,points,global);
        $("mapZoom").textContent=global?"看两地":"看全球";
      };
      renderGlobe(canvas,land,points);
    } else {
      renderGlobe(canvas,land);
      if (status.mine&&status.other) refresh().catch(()=>{});
    }
  } catch {
    if (canvas.isConnected) $("miles").textContent="地图加载失败，请刷新重试";
  }
}
function choosePoint() {
  let point,projection,land,request=0;
  openEditor("选择我的位置",`<p class="sub">可以点选地图上的城市附近，也可以让浏览器定位一次。在点击确认前，坐标只留在本页。</p>
    <canvas width="900" height="450" id="chooseMap" aria-label="点击地图选择大致位置"></canvas>
    <div class="quick"><button class="outline" type="button" id="locate">${icon("locate-fixed")}定位一次</button>
    <button type="button" class="link" id="worldView">看全球</button></div>
    <p id="pointText" role="status">尚未选择位置</p>
    <label class="consent-check"><input type="checkbox" id="consent" required>我同意在双方确认后向另一半分享本次大致坐标，最长 24 小时。</label>`,
    "确认本次分享",async()=>{
      if (!point||!$("consent").checked) throw new Error("请选择位置并确认分享。");
      await change("distance","POST",{action:"share",consent:true,lon:point[0],lat:point[1]});
      if (state.distance.other) window.scrollTo(0,0);
    });
  const canvas=$("chooseMap"),status=$("pointText"),locate=$("locate"),ctx=canvas.getContext("2d");
  let global=false;
  function draw() {
    if (!land) return;
    projection=d3.geoEquirectangular().translate([450,225]).center(global?[0,0]:[108,34]).scale(global?142:685);
    const path=d3.geoPath(projection,ctx);
    ctx.fillStyle="#d8edf7";ctx.fillRect(0,0,900,450);
    ctx.beginPath();path(land);ctx.fillStyle="#fff7db";ctx.fill();ctx.strokeStyle="#94a6ab";ctx.stroke();
    ctx.beginPath();path(d3.geoGraticule()());ctx.strokeStyle="#517a9d29";ctx.stroke();
    if (point) {
      const [x,y]=projection(point.map(v=>v/10));
      ctx.beginPath();ctx.arc(x,y,11,0,2*Math.PI);ctx.fillStyle="#c83763";ctx.fill();
      ctx.lineWidth=3;ctx.strokeStyle="white";ctx.stroke();ctx.lineWidth=1;
    }
  }
  function select(lon,lat) {
    point=[Math.round(lon*10),Math.round(lat*10)];
    $("consent").checked=false;
    status.textContent=`已选纬度 ${point[1]/10}°，经度 ${point[0]/10}°`;
    if (Math.abs(lon-108)>36||Math.abs(lat-34)>18) global=true;
    $("worldView").textContent=global?"看东亚":"看全球";
    draw();
  }
  mapData().then(result=>{if(canvas.isConnected){land=result;draw();}}).catch(()=>{status.textContent="地图暂不可用，仍可使用一次定位。";});
  $("worldView").onclick=()=>{global=!global;$("worldView").textContent=global?"看东亚":"看全球";draw();};
  canvas.onclick=e=>{
    if (!projection) return;
    request++;
    const rect=canvas.getBoundingClientRect();
    const [lon,lat]=projection.invert([(e.clientX-rect.left)*900/rect.width,(e.clientY-rect.top)*450/rect.height]);
    select(lon,Math.max(-90,Math.min(90,lat)));
  };
  locate.onclick=()=>{
    if (!navigator.geolocation) {status.textContent="设备不支持定位，可在图上点选。";return;}
    const token=++request;
    point=null;$("consent").checked=false;draw();
    status.textContent="等待浏览器定位…";
    navigator.geolocation.getCurrentPosition(pos=>{
      if (request===token&&canvas.isConnected&&$("modal").open) select(pos.coords.longitude,pos.coords.latitude);
    },()=>{if(request===token) status.textContent="没有获得位置，可在图上点选。";},
    {enableHighAccuracy:false,timeout:12000,maximumAge:0});
  };
}
extraPages.distance=distancePage;
extraActions.pickPoint=choosePoint;
extraActions.stopPoint=()=>change("distance","POST",{action:"stop"});
