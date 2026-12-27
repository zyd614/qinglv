"use strict";
const seasons=togetherCatalog.seasons;
function roomTime() {
  const bj=new Date(Date.now()+serverClockSkew+28800000), h=bj.getUTCHours(),month=bj.getUTCMonth()+1;
  const override=rowsOf("item").filter(r=>r.visible && seasons.includes(r.item)).sort((a,b)=>b.updated-a.updated)[0];
  const season=override?.item||seasons[Math.floor(month%12/3+3)%4];
  const period=h<6||h>=19?"夜晚":h>=16?"黄昏":"白天";
  return {period:tab==="room"&&roomView.light||period,season};
}
function cottageScene() {
  const {period,season}=roomTime(),night=period==="夜晚", dusk=period==="黄昏";
  const has=k=>rowsOf("item").some(r=>r.visible && r.item===k);
  const lights=has("lights")||state.festival, snow=season==="winter";
  const [lawn,leaf,leaf2]={
    winter:["#e6f2f6","#8daeb4","#577f83"],summer:["#b7ce82","#91bd63","#498662"],
    autumn:["#eaca85","#efad54","#b65932"],spring:["#c3d990","#ffbdc7","#d97f92"]
  }[season];
  const sky=night?["#213057","#907da2"]:dusk?["#db8692","#ffdda0"]:["#96d2ed","#fff3d0"];
  const size=.66+Math.min(.44,(state.together.growth.water||0)*.025);
  const repeat=(count,draw)=>Array.from({length:count},(_,i)=>draw(i)).join("");
  const pine=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0v-30" stroke="#785545" stroke-width="6"/><path d="M-26 -16L-12 -40H-20L-8 -65H-14L0 -96L14 -65H8L20 -40H12L26 -16Z" fill="${leaf2}"/>
    <path d="M-13 -63L0 -96L14 -65L5 -68L0 -62L-5 -68Z" fill="${snow?"white":leaf}"/></g>`;
  return `<svg class="cottage-art" role="img" aria-label="${togetherCatalog.items[season][0]} · ${period}" viewBox="0 0 800 430" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>
    <linearGradient id="glass" x2="0" y2="1"><stop stop-color="#ffdb8a"/><stop offset="1" stop-color="#fff8d8"/></linearGradient>
    <pattern id="roof" width="23" height="15" patternUnits="userSpaceOnUse"><rect width="23" height="15" fill="#b9574a"/><path d="M0 0Q11 20 23 0" fill="none" stroke="#944c46" stroke-width="2"/></pattern>
  </defs>
  <rect width="800" height="430" fill="url(#sky)"/>
  <circle cx="603" cy="${dusk?141:86}" r="55" fill="#fffbd2" opacity=".22"/>
  <circle cx="603" cy="${dusk?141:86}" r="39" fill="#fff5c4"/>
  ${night?repeat(34,i=>`<circle cx="${i*157%800}" cy="${i*89%160}" r="${i%3===0?2:1}" fill="#fff7db"/>`):
    repeat(3,i=>`<path transform="translate(${40+i*283} ${70+i%2*38})" d="M0 0Q9 -21 38 -19C52 -56 109 -42 109 -16Q137 -21 151 0Z" fill="white" opacity=".66"/>`)}
  <path d="M0 178L121 90 245 178 347 85 478 199 577 157 670 112 800 165V325H0Z" fill="#9faebb" opacity=".66"/>
  <path d="M0 175 Q138 121 253 213T585 204T800 170V300H0Z" fill="#7f9e97"/>
  <path d="M0 240Q220 213 440 239T800 224V330H0Z" fill="${night?"#727b99":"#a6d5d2"}"/>
  ${repeat(9,i=>`<rect x="${i*179%800}" y="${253+i%4*10}" width="${32+i*4}" height="3" rx="2" fill="#fff" opacity=".55"/>`)}
  <g>${repeat(11,i=>pine(i*84,300-i%4*12,.8+(i%4)*.27))}</g>
  <path d="M0 288 Q142 220 400 282T800 255V430H0Z" fill="${lawn}"/>
  <path d="M395 303Q331 348 420 363T408 430H588Q647 362 509 347T451 304Z" fill="#f6d9b3"/>
  <ellipse cx="457" cy="322" rx="191" ry="23" fill="#635942" opacity=".16"/>
  <path d="M496 137V78H535V151" fill="#ac6551"/><rect x="489" y="72" width="53" height="14" rx="3" fill="#713c3c"/>
  ${repeat(3,i=>`<circle cx="${517+i*19}" cy="${54-i*21}" r="${9+i*4}" fill="white" opacity=".5"/>`)}
  <path d="M321 313V199L412 113 521 212V313Z" fill="#ffe2b3"/>
  <path d="M504 205H600V313H504Z" fill="#d8956b"/>
  <path d="M410 101H542L627 216H512Z" fill="url(#roof)" stroke="#7d4644" stroke-width="6" stroke-linejoin="round"/>
  <path d="M293 218L412 103 533 218" fill="none" stroke="#894337" stroke-width="29" stroke-linejoin="round"/>
  <path d="M287 209L411 91 539 209" fill="none" stroke="${snow?"white":"#df7957"}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
  ${snow?'<path d="M412 92H544L561 117H437Z" fill="white"/>':""}
  <path d="M387 315V256A28 28 0 0 1 443 256V315Z" fill="#795150" stroke="#fffcdf" stroke-width="5"/>
  <circle cx="432" cy="277" r="4" fill="#ffc654"/><rect x="376" y="311" width="77" height="10" rx="3" fill="#865b49"/>
  ${[335,457,542].map(x=>`<rect x="${x}" y="234" width="37" height="45" rx="2" fill="url(#glass)" stroke="#865449" stroke-width="5"/>
    <path d="M${x+19} 234v45 M${x} 256h37" stroke="#a36850" stroke-width="3"/>`).join("")}
  <circle cx="413" cy="180" r="21" fill="url(#glass)" stroke="#87483b" stroke-width="6"/>
  <path d="M413 159v42 M392 180h42" stroke="#925440" stroke-width="4"/>
  ${lights?`<path d="M299 217 Q410 264 524 217T698 207" stroke="#7f4638" stroke-width="2" fill="none"/>`+
    repeat(10,i=>`<circle cx="${310+i*23}" cy="${222+18*Math.sin(i*Math.PI/9)}" r="6" fill="${["#fff690","#f38484","#fff8e8"][i%3]}"/>`):""}
  ${has("flowers")?repeat(3,i=>`<g transform="translate(${463+17*i} 289)"><path d="M-7 -7H7L5 4H-5Z" fill="#ac5041"/><circle cy="-11" r="6" fill="#ff7083"/></g>`):""}
  <g transform="translate(166 333) scale(${size})">
  <ellipse rx="98" ry="12" fill="#735946" opacity=".19"/>
  <path d="M-23 0Q-8 -39 -16 -99L-44 -143L-20 -131L0 -102L38 -166L18 -88Q6 -47 24 0Z" fill="#865740"/>
  ${repeat(12,i=>`<circle cx="${Math.round(Math.cos(i*1.7)*66)}" cy="${-174+Math.round(Math.sin(i*1.7)*46)}" r="${42+i%3*7}" fill="${i<6?leaf2:leaf}"/>`)}
  <circle cy="-177" r="61" fill="${leaf}"/>
  ${repeat(19,i=>`<circle cx="${i*79%137-68}" cy="${-220+i*59%92}" r="${i%4+3}" fill="${snow?"#fff":"#fff4a1"}" opacity=".75"/>`)}
  </g>
  ${has("swing")?`<path d="M77 ${327-size*151}V301H126V${327-size*151}" fill="none" stroke="#865440" stroke-width="3"/><rect x="67" y="297" width="70" height="9" rx="4" fill="#be7743"/>`:""}
  ${repeat(32,i=>`<circle cx="${(i*91%360)+(i%2?490:0)}" cy="${333+i*61%100}" r="${i%4+2}" fill="${["#fff","#feaa84","#ffe180"][i%3]}"/>`)}
  ${has("bench")?`<g transform="translate(590 323)" stroke="#72463e" stroke-width="7"><path d="M9 39V-18M114 39V-18"/><path d="M0 0H126M0 15H126" stroke-width="11" stroke="#a45b43"/></g>`:""}
  ${has("cat")?`<g transform="translate(314 361) scale(${1+Math.min(.35,(state.together.growth.feed||0)*.04)})" fill="#f09543">
    <path d="M0 1Q47 15 36 -24" fill="none" stroke="#df7737" stroke-width="10" stroke-linecap="round"/>
    <ellipse rx="20" ry="24" cy="-15"/><path d="M-22 -44L-22 -62L-9 -53Q1 -57 10 -53L21 -62L21 -38Q21 -22 0 -22Q-22 -22 -22 -44Z"/>
    <circle cx="-9" cy="-40" r="2.5" fill="#543934"/><circle cx="9" cy="-40" r="2.5" fill="#543934"/><circle cy="-35" r="3" fill="#fff"/>
    <ellipse rx="10" ry="13" cy="-7" fill="#fff1d5"/>
    ${has("scarf")?'<path fill="#c64961" d="M-17-26q15 5 34 0v6l-6 1 7 14-7 2-5-15-23-2z"/>':""}</g>`:""}
  ${has("ball")?'<circle cx="268" cy="363" r="14" fill="#da6086"/><path d="M258 353l19 19m-23-8 17 11m8-22q-26 8-18 21t-47-1" fill="none" stroke="#9c4767" stroke-width="2"/>':""}
  ${rowsOf("starlight").length?`<path d="M282 68L315 84 342 49 375 63 418 24" fill="none" stroke="#fff6c3" stroke-width="2"/>
    ${[[282,68],[315,84],[342,49],[375,63],[418,24]].map(([x,y])=>`<path transform="translate(${x} ${y})" fill="#fff7ba" d="M0-12L3-3 12 0 3 3 0 12-3 3-12 0-3-3Z"/>`).join("")}`:""}
  ${night||dusk?`<rect width="800" height="430" fill="${night?"#131740":"#ec804c"}" opacity="${night ? .24 : .1}"/>`:""}
  ${snow?repeat(60,i=>`<circle cx="${i*271%800}" cy="${i*69%430}" r="${1+i%3}" fill="white" opacity=".75"/>`):""}
  </svg>`;
}
let roomView;
function resetCottage() {
  roomView={conflict:false,yard:false,light:"",panel:"today",draft:null,selected:"sofa"};
}
resetCottage();
const roomHas=key=>rowsOf("item").some(r=>r.item===key&&r.visible);
const roomTransform=p=>`translate(${p.x} ${p.y}) scale(${p.flip?-1:1} 1)`;
function roomPositions(saved={}) {
  const result={};
  for (const [key,[,x,y]] of Object.entries(togetherCatalog.furniture)) {
    if (!togetherCatalog.items[key]||rowsOf("item").some(r=>r.item===key))
      result[key]={...(saved[key]||{x,y,flip:false})};
  }
  return result;
}
function roomEditor() {
  const {positions}=roomView.draft;
  return `<div class="room-editor"><div class="room-picker">${Object.keys(positions).filter(k=>!togetherCatalog.items[k]||roomHas(k)).map(k=>
    doBtn("pickFurniture",togetherCatalog.furniture[k][0],"","link",k)).join("")}</div>
    <div class="room-move">${["left","up","down","right"].map((dir,i)=>doBtn("nudgeFurniture","向"+"左上下右"[i]+"移动","arrow-"+dir,"icon",dir)).join("")}
      ${doBtn("mirrorFurniture","翻转","flip-horizontal","link")}${doBtn("resetFurniture","还原","rotate-ccw","link")}</div>
    <p class="sub">拖动家具，或在列表中选择后轻点地板。方向键可以微调，保存后对方也能看到。</p>
    ${roomView.conflict?`<p role="alert">对方已经重新布置过。载入最新布局后，这次未保存的调整将被放弃。</p>
      ${doBtn("cancelLayout","载入最新布局","refresh-cw","primary")}`:
      `<div class="quick">${doBtn("cancelLayout","取消","", "outline")}${doBtn("saveLayout","保存布置","check","primary")}</div>`}</div>`;
}
function roomChores(info) {
  const {today,days}=info;
  return `<section class="chore-list"><h2>今天谁当家</h2>
    <p class="sub">一起打理了 ${days} 天${days?" · 窗台的花开了":" · 两个人都做完，窗边就会开花"}</p>
    ${[state.user,partner()].map(p=>{
      const record=today.find(r=>r.author===p.id);
      return lineItem(esc(p.name),record?esc(record.chore):"还没选家务",record?icon("check"):"",avatar(p));
    }).join("")}
    ${today.some(isMe)?`<div class="room-done">${icon(today.length===2?"flower-2":"coffee")} ${today.length===2?"今天也一起把家收拾好了":"今天的家务完成了，等对方回家"}</div>`:
      `<div class="chore-buttons">${togetherCatalog.chores.map((name,i)=>doBtn("housework",name,["brush","coffee","library","sun"][i],"soft",name)).join("")}</div>
      <p class="sub">任选一件，每人每天获得 1 颗爱心。</p>`}
    <div class="chore-days" aria-label="近七天的家务">${roomRepeat(7,i=>{
      const date=addDays(todayKey(),i-6),n=info.counts[date]||0;
      return `<span title="${date} · ${n} 人完成" data-n="${n}">${icon(n===2?"flower-2":n?"sprout":"circle-dashed")}${i===6?"今":Number(date.slice(-2))}</span>`;
    })}</div></section>`;
}
function roomStore(season) {
  return `<div class="shop-grid">${Object.entries(togetherCatalog.items).map(([k,[name,cost,glyph]])=>{
    const owned=rowsOf("item").find(i=>i.item===k);
    const active=owned?.visible&&(!seasons.includes(k)||season===k);
    return `<div class="furnishing">${icon(glyph)}<b>${name}</b>
      <small>${togetherCatalog.furniture[k]?"客厅":seasons.includes(k)?"四季":["cat","lights","scarf","ball"].includes(k)?"全屋":"庭院"}</small>${owned?
      doBtn(active?"hideItem":"placeItem",active?"收起":"布置",active?"check":"plus","link",owned.id):
      doBtn("buy",cost+" 爱心","heart","soft",k)}</div>`;
  }).join("")}</div><p class="sub">使用两人共有的爱心。收起后可以随时放回，家具位置会保留。</p>`;
}
function roomTasks(hasCat,complete) {
  const links={diary:"dailies",answer:"messages",kiss:"kiss",photo:"photo",quiz:"quiz",date:"calendar",hundred:"hundred"};
  return Object.entries(togetherCatalog.rewards).map(([key,[name,points]])=>lineItem(name,
    `${state.together.tasks.filter(t=>t.task===key).length} / 2 人完成 · +${points} 爱心`,
    complete(key)?icon("check-circle"):links[key]?goPage(links[key],"去完成"):key==="housework"?doBtn("roomPanel","选家务","","link","today"):
    Object.hasOwn(catTasks,key)&&!hasCat?"<small>需领养橘猫</small>":doBtn(key,name,"","link"))).join("")+
    `<p class="sub">每项每人每天奖励一次，余额两人共享。累计获得 ${state.together.earned} 颗爱心。</p>`;
}
function roomPage() {
  const {balance,tasks,growth}=state.together,{yard,light,draft,panel}=roomView;
  const complete=key=>tasks.some(r=>isMe(r)&&r.task===key);
  const hasCat=rowsOf("item").some(i=>i.item==="cat");
  const work=rowsOf("housework"),counts={};
  for (const r of work) counts[r.day]=(counts[r.day]||0)+1;
  const days=Object.values(counts).filter(n=>n===2).length;
  const {season,period}=roomTime(),layout=rowsOf("layout")[0];
  const pos=draft?.positions||roomPositions(layout?.positions);
  const aside=draft?roomEditor():panel==="today"?roomChores({days,counts,today:work.filter(r=>r.day===todayKey())}):
    panel==="pet"?petPanel(hasCat):panel==="shop"?roomStore(season):roomTasks(hasCat,complete);
  return `<div class="house-page"><header class="pair-heading"><h1>相遇小屋</h1><div class="room-balance">${icon("heart")} ${balance} 颗爱心</div></header>
    <div class="house-spread"><section>
      <div class="room-top">${draft?"<b>布置客厅</b>":`<div class="room-tabs">${["客厅","庭院"].map((label,i)=>doBtn("roomZone",label,"",yard===!!i?"current":"",i)).join("")}</div>`}
      <div class="room-weather"><span>${togetherCatalog.items[season][0]}</span>
      <select aria-label="预览光线" id="roomLight">${["","白天","黄昏","夜晚"].map(x=>`<option value="${x}" ${x===light?"selected":""}>${x?"预览"+x:"自动 · "+period}</option>`).join("")}</select></div></div>
      <div class="sky-scene ${draft?"moving":""}" ${draft?'id="roomDraft" tabindex="0" aria-label="用方向键移动所选家具"':""}>
      ${yard?`${cottageScene()}<button type="button" class="sky-tap ${period==="黄昏"?"dusk":""}" data-do="starlight" aria-label="轻点天空，寻找彩蛋"></button>`:livingScene(pos,period,season,days)}
      </div>
      ${draft?"":`<div class="room-under"><p class="sub">${yard?`一起浇水 ${growth.water||0} 次${state.festival?" · "+esc(state.festival)+"亮起了小灯":""}`:roomHas("cat")?"点一下，摸摸"+esc(petName()):layout?"布置于 "+stampDay(layout.updated):"六件家具，等你们放到喜欢的位置"}</p>
      <div class="quick">${!yard?doBtn("editLayout","布置家具","move","primary"):""}${complete("water")?"<span>已浇水</span>":doBtn("water","浇水","droplets","soft")}</div></div>
      ${yard?`<p class="sub">${rowsOf("starlight").length?"你们的星章已经挂在天空。":"两人今天都浇过水后，试试轻点天上的太阳或月亮。"}</p>`:""}`}
    </section>
    <aside>${draft?"":`<div class="room-tabs">${Object.entries({today:"日常",pet:"猫咪",shop:"商店",tasks:"任务"}).map(([k,v])=>doBtn("roomPanel",v,"",panel===k?"current":"",k)).join("")}</div>`}
      <div class="room-details">${aside}</div></aside></div></div>`;
}
extraPages.room=roomPage;
function selectFurniture(key) {
  roomView.selected=key;
  document.querySelectorAll("[data-furniture]").forEach(el=>el.classList.toggle("chosen",el.dataset.furniture===key));
  document.querySelectorAll('[data-do="pickFurniture"]').forEach(btn=>btn.setAttribute("aria-pressed",String(btn.dataset.value===key)));
}
function moveFurniture(dx,dy,mirror=false) {
  const key=roomView.selected,margin=togetherCatalog.furniture[key][3],p=roomView.draft.positions[key];
  p.x=Math.max(margin,Math.min(800-margin,Math.round(p.x+dx)));
  p.y=Math.max(310,Math.min(key==="rug"?395:433,Math.round(p.y+dy)));
  if (mirror) p.flip=!p.flip;
  document.querySelector(`[data-furniture="${key}"]`).setAttribute("transform",roomTransform(p));
}
function petReaction(message) {
  const cat=$("hearthCat");
  if (cat) {
    cat.classList.remove("happy");
    cat.getBoundingClientRect();
    cat.classList.add("happy");
    setTimeout(()=>cat.classList.remove("happy"),1700);
  }
  toast(petName()+message);
}
async function careForCat(key) {
  await saveTogether(key,{});
  if (tab==="room") petReaction({feed:"吃饱了，伸了个懒腰。",brush:"眯起了眼睛。",playcat:"追着你的手跑了两圈。"}[key]);
}
function mountCottage() {
  $("roomLight").onchange=e=>{roomView.light=e.target.value;renderBook();};
  const cat=$("hearthCat");
  if (cat&&!roomView.draft) {
    cat.onclick=()=>petReaction("蹭了蹭你的手。");
    cat.onkeydown=e=>{if ([" ","Enter"].includes(e.key)) {e.preventDefault();cat.onclick();}};
  }
  if (!roomView.draft) return;
  const scene=$("livingScene");
  selectFurniture(roomView.selected);
  let drag;
  const point=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(scene.getScreenCTM().inverse());
  scene.onpointerdown=e=>{
    if (!e.isPrimary||e.button!==0) return;
    const start=point(e);
    // The picker takes precedence even if a phone snaps a tap to a nearby piece.
    const hit=e.target.closest("[data-furniture]")?.dataset.furniture;
    const key=roomView.placeNext&&start.y>=300?null:hit;
    roomView.placeNext=false;
    if (key) selectFurniture(key);
    else if (start.y<300) return;
    const pos=roomView.draft.positions[roomView.selected];
    drag={id:e.pointerId,dx:key?pos.x-start.x:0,dy:key?pos.y-start.y:0};
    scene.setPointerCapture(e.pointerId);
    $("roomDraft").focus({preventScroll:true});
    if (!key) moveFurniture(start.x-pos.x,start.y-pos.y);
  };
  scene.onpointermove=e=>{
    if (drag?.id!==e.pointerId) return;
    const {x,y}=point(e),pos=roomView.draft.positions[roomView.selected];
    moveFurniture(x+drag.dx-pos.x,y+drag.dy-pos.y);
  };
  scene.onlostpointercapture=()=>{
    drag=null;
    const layer=scene.querySelectorAll("[data-furniture]");
    const depth=el=>el.dataset.furniture==="rug"?0:roomView.draft.positions[el.dataset.furniture].y;
    const end=layer[layer.length-1].nextSibling;
    [...layer].sort((a,b)=>depth(a)-depth(b)).forEach(el=>scene.insertBefore(el,end));
  };
  $("roomDraft").onkeydown=e=>{
    if (!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    extraActions.nudgeFurniture(e.key.slice(5).toLowerCase());
  };
}
Object.assign(extraActions,{
  roomPanel:key=>{roomView.panel=key;renderBook();},
  roomZone:n=>{roomView.yard=!!Number(n);renderBook();},
  editLayout:()=>{
    const layout=rowsOf("layout")[0];
    roomView.conflict=false;
    roomView.placeNext=false;
    roomView.draft={rev:layout?.rev||0,positions:roomPositions(layout?.positions)};
    roomView.selected="sofa";
    renderBook();
  },
  pickFurniture:key=>{selectFurniture(key);roomView.placeNext=true;},
  mirrorFurniture:()=>moveFurniture(0,0,true),
  nudgeFurniture:d=>moveFurniture(...{up:[0,-6],down:[0,6],left:[-6,0],right:[6,0]}[d]),
  resetFurniture:()=>{roomView.draft.positions=roomPositions();renderBook();},
  cancelLayout:()=>{roomView.draft=null;renderBook();return refresh();},
  saveLayout:async()=>{
    const draft=roomView.draft;
    const house=document.querySelector(".house-spread");
    house.inert=true;
    try {
      await saveTogether("layout",draft);
    } catch (error) {
      if (error.status===409&&roomView.draft===draft) {
        roomView.conflict=true;
        renderBook();
      }
      throw error;
    } finally {house.inert=false;}
    if (roomView.draft===draft) {
      roomView.draft=null;
      renderBook();
      toast("家具摆好了，已经同步给对方。");
    }
  },
  housework:chore=>saveTogether("housework",{day:todayKey(),chore}),
  water:()=>saveTogether("water",{}),feed:()=>careForCat("feed"),
  buy:item=>{
    const [name,cost]=togetherCatalog.items[item];
    if (confirm(`花 ${cost} 颗共同爱心解锁「${name}」？`)) return saveTogether("buy",{item});
  },
  hideItem:id=>saveTogether("place",{id,visible:false}),
  placeItem:id=>saveTogether("place",{id,visible:true})
});
