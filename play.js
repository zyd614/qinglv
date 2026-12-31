"use strict";
const hundredGroups=togetherCatalog.hundredGroups||[];
const littleList=hundredGroups.flatMap(([group,text],g)=>text.split("|").map((title,i)=>({
  group,title,key:String(g*10+i),number:String(g*10+i+1).padStart(2,"0")
})));
const ownGroup="我们加的事";
let littleView;
function resetHundred() {
  littleView={key:"",query:"",group:"",mode:"all",page:0};
}
resetHundred();

function littleItems() {
  const custom=rowsOf("littleidea").map(r=>({key:r.id,group:ownGroup,title:r.title}));
  const items=new Map([...littleList,...custom].map(item=>[item.key,{...item,notes:[],dates:[]}]));
  for (const row of state.together.rows) {
    const entry=items.get(row.kind==="hundred"?String(row.index):row.item);
    if (!entry) continue;
    if (row.kind==="hundred"||row.kind==="littledone") entry.done=row;
    if (row.kind==="littlewant") entry[isMe(row)?"mine":"other"]=true;
    if (row.kind==="littlenote") entry.notes.push(row);
    if (row.kind==="meet") entry.dates.push(row);
  }
  return [...items.values()];
}
const littleByKey=key=>littleItems().find(item=>item.key===key);
const littlePhoto=item=>item.notes.map(n=>n.photo&&state.dailies.find(p=>p.id===n.photo&&p.image)).find(Boolean);

function littleSea() {
  return `<svg class="little-sea" aria-hidden="true" viewBox="0 0 400 216" preserveAspectRatio="xMaxYMax slice">
    <defs>
      <linearGradient id="morningSky" x2="0" y2="1"><stop class="sky-top"/><stop offset="1" stop-color="#ffe7b4"/></linearGradient>
      <linearGradient id="openSea" x2="0" y2="1"><stop stop-color="#70bbc1"/><stop offset="1" stop-color="#357790"/></linearGradient>
    </defs>
    <path fill="url(#morningSky)" d="M0 0H400V160H0z"/>
    <circle cx="307" cy="125" r="47" fill="#fff6ca"/>
    <g fill="#fffcf0" opacity=".69">
      <path d="M317 60q10-7 27-6c12-13 28-5 29-3q15-8 28-3v14zM195 93q13-5 22-4 13-8 19 0 21-3 27 3z"/>
      <path d="M0 100q21-9 41-3 21-17 40-1 15-5 29 4z"/>
    </g>
    <path d="M211 55q9-3 15 4 2-7 13-9M251 42q4-2 9 2 2-5 8-5M243 69l6 2 5-4" fill="none" stroke="#4e5153" stroke-linecap="round"/>
    <path d="M0 140l75-9 46 3 39-10 38 1 35 10 23-1 32 8h112v17H0z" fill="#90aba7"/>
    <path d="M400 98l-12 2-10 16-8 2-15 14-21 5-17 7h83z" fill="#5e858a"/>
    <path d="M0 140H400V216H0z" fill="url(#openSea)"/>
    <path d="M0 140h400M286 144h47m-61 5h45m-37 5h56m-31 6h37m-56 6h34m-54 5h38m-18 10h43m-11 8h26" stroke="#fff8d2" fill="none" stroke-width="3"/>
    <path d="M0 161q52 3 121-5t104-1M22 181q50-8 93 0m25-12h44m-54 24h68m167-30h35m-155 42q37-7 57-3m-302 5l63-7" stroke="#daeddd" fill="none" opacity=".6"/>
    <g class="paper-boats">
      <path d="M170 168l51 4 41-22-17 28-42 7z" fill="#fffcdf"/>
      <path d="M187 169l19-28 22 27-19 7z" fill="#faf3db"/>
      <path d="M206 141l7 32 16-5zM197 171l8 7 18-6z" fill="#d2a782"/>
      <path d="M170 168l36 10 15-6-18 13z" fill="#e67352"/>
      <path d="M304 177l21-21 18 23z" fill="#ffdc91"/><path d="M325 156l5 24 12-1z" fill="#ed8c63"/>
      <path d="M292 171l37 9 30-15-17 25-29 1z" fill="#fffcdf"/><path d="M292 171l38 10-17 10z" fill="#ef956a"/>
    </g>
    <path d="M191 188l54-6m70 12l31-1" stroke="#245e71" stroke-linecap="round" opacity=".6"/>
  </svg>`;
}
function littleCover(item) {
  if (!item) return "";
  const {key,done,notes,dates,mine,other}=item;
  const invite=dates.find(activeDate),ticket=dates.find(t=>t.status==="done");
  const photo=done&&littlePhoto(item);
  const status=mine&&other?"两个人都想做":other?nameOf(partner().id)+" 想和你一起做":mine?"放进了我的想做清单":"下一次，和你一起";
  return `<div class="little-postcard">
    <div class="little-art ${photo?"has-photo":""}${item.title.length>9?" long-title":""}">
      ${photo?imageButton(photo,"little-print"):littleSea()}
      <div class="little-caption"><span>${item.number?"№ "+item.number+"　·　":""}${item.group}</span><h2>${esc(item.title)}</h2></div>
      ${done?`<span class="little-stamp">${icon("check")} 已完成</span>`:doBtn("shuffleLittle","换一件","shuffle","little-shuffle")}
    </div>
    <div class="little-bottom">
      <div class="little-byline"><p>${done?`${done.day.replaceAll("-",".")}　${nameOf(done.author)} 打了勾`:status}</p>
      ${done?doBtn("hundred","撤销打勾","undo-2","link",key):`<button type="button" class="little-heart" data-do="wantLittle" data-value="${key}" aria-pressed="${!!mine}">${icon("heart")}${mine?"已标记":"想做"}</button>`}</div>
      <div class="little-buttons">
        ${done?doBtn("noteLittle",notes.some(isMe)?"编辑我的感想":"留照片和感想","camera","primary",key):
          invite?doBtn("openDate",dateStatus(invite),"ticket","primary",invite.id):doBtn("inviteLittle","约个时间","calendar-plus","primary",key)}
        ${done?(invite||ticket?doBtn("openDate",invite?"看约会票":"看票根","ticket","outline",(invite||ticket).id):""):
          doBtn("hundred","直接打勾","circle-check","outline",key)}
      </div>
      ${!done&&ticket?doBtn("openDate","回看已完成的票根","ticket","link",ticket.id):""}
      ${done?duetLinks("little:"+key):""}
      ${notes.map(n=>{
        const cover=state.dailies.find(p=>p.image&&p.id===n.photo);
        return `<div class="little-note">${cover?imageButton(cover,"little-thumb"):""}<p><b>${nameOf(n.author)}</b>${esc(n.content||"留下了一张照片")}</p></div>`;
      }).join("")}
    </div></div>`;
}

const littleModes=[["all","全部"],["mine","我想做"],["both","都想做"],["done","已完成"]];
function matchingLittle(items) {
  const {group,query,mode}=littleView;
  const text=query.trim().toLowerCase();
  const filtered=items.filter(i=>(group?group===i.group:i.number||text||mode!=="all")&&
    (!text||i.title.toLowerCase().includes(text)||i.number?.includes(text)||i.group.includes(text))&&
    (mode==="all"||(mode==="done"?i.done:!i.done&&i.mine&&(mode==="mine"||i.other))));
  if (mode==="done") filtered.sort((a,b)=>b.done.created-a.done.created);
  return filtered;
}
function littleShelf(items) {
  const list=matchingLittle(items);
  const page=littleView.page=Math.max(0,Math.min(littleView.page,Math.ceil(list.length/10)-1));
  const wall=littleView.mode==="done";
  const shown=list.slice(page*10,page*10+10);
  const rows=shown.map(item=>{
    const {key,title,number,mine,other,done}=item;
    const photo=wall&&littlePhoto(item);
    const label=mine&&other?"都想做":other?"对方想做":mine?"我想做":"";
    if (wall) return `<button class="little-memory" data-do="openLittle" data-value="${key}">
      ${photo?`<img src="${esc(photo.image)}" alt="" loading="lazy">`:`<span>${icon("heart-handshake")}${number?"№ "+number:"我们的事"}</span>`}
      <b>${esc(title)}</b><time>${done.day}</time></button>`;
    return `<div class="little-row${key===littleView.key?" is-picked":""}">
      <button data-do="hundred" data-value="${key}" aria-pressed="${!!done}" aria-label="${done?"撤销":"完成"}${esc(title)}">${icon(done?"circle-check":"circle")}</button>
      <button data-do="openLittle" data-value="${key}"><span>${number||"＋"}</span><strong>${esc(title)}</strong>
      <small>${done?dayLabel(done.day):label}</small>${icon("chevron-right")}</button></div>`;
  }).join("");
  return `<div class="little-count"><b>${wall?"纪念墙":littleView.group||"小事清单"}</b><span>${list.length} 件</span></div>
    <div class="${wall?"little-wall":"little-rows"}">${rows}</div>
    ${!list.length?`<p class="little-empty">${littleView.query?"没找到这件事，试试更短的关键词。":wall?"打勾后，照片和日期会留在这里。":littleView.mode==="both"?"两个人都点了「想做」的小事会出现在这里。":"这里还没有小事。"}</p>`:""}
    ${list.length>10?`<div class="little-pager"><button data-do="pageLittle" data-value="-1" ${page?"":"disabled"}>上一页</button>
      ${page+1} / ${Math.ceil(list.length/10)}
      <button data-do="pageLittle" data-value="1" ${page*10+10>=list.length?"disabled":""}>下一页</button></div>`:""}`;
}
function hundredPage() {
  if (!hundredGroups.length) return doBtn("reloadChapter","清单已更新，刷新后打开","refresh-cw","primary");
  const items=littleItems(),count=items.filter(i=>i.number&&i.done).length;
  const pick=items.find(i=>i.key===littleView.key)||items.find(i=>!i.done&&i.mine&&i.other)||
    items.find(i=>!i.done&&i.other)||items[10];
  littleView.key=pick.key;
  return `<section class="little-page">
    <div class="little-heading"><h1>恋爱 100 件事</h1><div><b>${count}</b> / 100</div></div>
    <progress class="little-progress" value="${count}" max="100" aria-label="共同完成进度"></progress>
    <div class="little-desk"><div id="littleFeature">${littleCover(pick)}</div>
    <div class="little-catalog">
      <div class="little-tools"><div>${icon("search")}<input id="littleSearch" type="search" value="${esc(littleView.query)}" maxlength="60" placeholder="搜小事或编号" aria-label="搜索小事或编号"></div>
        <select id="littleGroup" aria-label="选择分类">${["",ownGroup,...hundredGroups.map(([name])=>name)].map(v=>
          `<option value="${v}" ${littleView.group===v?"selected":""}>${v||"全部分类"}</option>`).join("")}</select>
      </div>
      <div class="little-tabs">${littleModes.map(([key,title])=>`<button type="button" data-do="filterLittle" data-value="${key}" aria-pressed="${key===littleView.mode}">${title}</button>`).join("")}</div>
      <div class="little-own">${doBtn("customLittle",ownGroup,"notebook-pen","link")}${doBtn("addLittle","加一件","plus","link")}</div>
      <div id="littleShelf">${littleShelf(items)}</div>
    </div></div></section>`;
}

function updateShelf() {
  $("littleShelf").innerHTML=littleShelf(littleItems());
  icons();
}
function mountHundred() {
  if (!$("littleSearch")) return;
  $("littleSearch").oninput=event=>{
    littleView.query=event.target.value;
    littleView.page=0;
    updateShelf();
  };
  $("littleGroup").onchange=event=>{
    littleView.group=event.target.value;
    littleView.page=0;
    pickFilteredLittle();
  };
}
function pickFilteredLittle() {
  const choices=matchingLittle(littleItems());
  if (choices.length&&!choices.some(i=>i.key===littleView.key)) littleView.key=choices[0].key;
  renderBook();
}
function openLittle(key) {
  littleView.key=key;
  if (tab!=="hundred") return navigate("hundred");
  $("littleFeature").innerHTML=littleCover(littleByKey(key));
  updateShelf();
  enterPage([$("littleFeature")],6);
  if ($("littleFeature").getBoundingClientRect().top<0)
    $("littleFeature").scrollIntoView({block:"start",behavior:motionEnabled()?"smooth":"instant"});
}
async function markLittleDone(key) {
  const item=littleByKey(key);
  if (!item) return;
  if (item.done&&!confirm(`撤销「${item.title}」的完成记录？它会从纪念墙移除，双方的感想、相册照片和已完成的约会票都会保留。`)) return;
  littleView.key=key;
  const fields={checked:!item.done,completion:item.done?.id};
  if (item.number) await saveTogether("hundred",{index:Number(key),...fields});
  else await saveTogether("littledone",{item:key,...fields});
  if (tab!=="hundred"||item.done) return;
  const stamp=document.querySelector(".little-stamp");
  if (stamp&&motionEnabled()) stamp.animate([
    {opacity:0,transform:"scale(1.8) rotate(-22deg)"},{opacity:1,transform:"scale(.9) rotate(-10deg)",offset:.72},
    {transform:"scale(1) rotate(-10deg)"}],{duration:300,easing:paperEase});
  toast("打勾了，去纪念墙留一张照片吧。");
}
function editLittleNote(key) {
  const item=littleByKey(key);
  const old=item.notes.find(isMe);
  const options=photos().map(p=>[p.id,stampDay(p.createdAt)+" · "+(p.content.slice(0,30)||"相册照片")]);
  openEditor("记下「"+item.title+"」",`<label>我的感想<textarea name="content" maxlength="240" placeholder="那天最想记住什么？">${esc(old?.content)}</textarea></label>`+
    selectBox("photo","从双人相册选一张照片",[["","不附照片"],...options],old?.photo)+
    `<p class="sub">两个人可以分别写，只有你能修改这一份。</p>`,
    "留在纪念墙",data=>saveTogether("littlenote",{...data,item:key,completion:item.done.id,rev:old?.rev||0}));
}
Object.assign(extraActions,{
  openLittle,noteLittle:editLittleNote,
  inviteLittle:key=>inviteEditor({title:littleByKey(key).title,item:key}),
  wantLittle:key=>saveTogether("littlewant",{item:key,wanted:!littleByKey(key).mine}),
  shuffleLittle:()=>{
    const options=matchingLittle(littleItems()).filter(i=>i.key!==littleView.key);
    const fresh=options.filter(i=>!i.done);
    const pool=fresh.length?fresh:options;
    if (!pool.length) return toast("当前筛选里没有其他小事了。");
    openLittle(pool[Math.floor(Math.random()*pool.length)].key);
  },
  filterLittle:mode=>{Object.assign(littleView,{mode,page:0});pickFilteredLittle();},
  pageLittle:step=>{
    littleView.page+=Number(step);
    updateShelf();
    if ($("littleShelf").getBoundingClientRect().top<0) $("littleShelf").scrollIntoView({block:"start"});
  },
  customLittle:()=>{resetHundred();littleView.group=ownGroup;pickFilteredLittle();},
  addLittle:()=>openEditor("我们加的事",inputBox("title","想一起做什么？","text","","required maxlength=36")+
    `<p class="sub">在单独的清单里打勾，不计入原来的 100 件和徽章。</p>`,"加入清单",async data=>{
      await saveTogether("littleidea",data);
      resetHundred();
      littleView.group=ownGroup;
      littleView.key=rowsOf("littleidea").find(r=>r.title===data.title.trim())?.id||"";
      if (tab==="hundred") renderBook();
    })
});

const postLines=["路过一家小店，下次想和你一起去。","今天有件小事，想留到晚上讲给你。","到家跟我说一声呀。"];
const kissView={filter:"all",limit:8,target:""};
function kissPage() {
  const all=rowsOf("kiss"),waiting=incoming(),mine=all.filter(isMe);
  const {filter,limit,target}=kissView;
  const list=filter==="waiting"?waiting:filter==="mine"?mine:all;
  let day="";
  const history=list.slice(0,limit).map(r=>{
    const key=stampDay(r.created);
    const marker=key===day?"":`<p class="kiss-date">${key===todayKey()?"今天":key===addDays(todayKey(),-1)?"昨天":key}</p>`;
    day=key;
    return `${marker}<article class="kiss-line" data-selected="${r.id===target}" id="kiss-${esc(r.id)}" tabindex="-1">
      ${avatar(state.profiles[r.author])}<div><small>${byline(r)}</small><p>${esc(r.message)}</p>
      ${r.reply?`<blockquote><small>${isMe(r)?nameOf(partner().id):"我"} · ${time(r.updated)}</small><p>${esc(r.reply)}</p></blockquote>`:""}</div>
      ${r.reply?"":isMe(r)?'<small>已发送</small>':doBtn("hug","回应","heart","soft",r.id)}</article>`;
  }).join("");
  return `<div class="miss-page">
    <section><h1>想你一下</h1>
    <div class="miss-print"><small>给 ${nameOf(partner().id)}</small><h2>在这一刻，想起你。</h2>
      <button type="button" class="pulse-heart" data-do="kiss">${icon("heart")}想你了</button>
      ${doBtn("customKiss","捎句话","pen-line","link")}</div>
    <div class="miss-drafts"><small>挑一句，改成自己的话</small>
      ${postLines.map((line,i)=>doBtn("customKiss",line,"pen-line","link",String(i))).join("")}</div></section>
    <section class="miss-history"><h2>想念往来</h2>
      <div class="miss-filter">${[["all","全部",all],["waiting","待回应",waiting],["mine","我发的",mine]].map(([k,v,arr])=>
        `<button data-do="filterKisses" data-value="${k}" aria-pressed="${filter===k}">${v} · ${arr.length}</button>`).join("")}</div>
      ${history||blank(filter==="waiting"?"每一份想念都回应了。":filter==="mine"?"送出想念后，可以在这里看对方的回复。":"送出第一份想念，往后可以在这里翻看。","heart")}
      ${list.length>limit?doBtn("moreKisses","更早的想念","chevron-down","link"):""}</section></div>`;
}
Object.assign(extraPages,{kiss:kissPage,hundred:hundredPage});
Object.assign(extraActions,{
  kiss:async()=>{
    await saveTogether("kiss",{});
    const heart=document.querySelector("#heartActions [data-do=kiss] svg,.miss-print .pulse-heart svg");
    if (heart&&motionEnabled()) heart.animate(
      [{transform:"scale(1)"},{transform:"scale(1.45)",fill:"currentColor"},{transform:"scale(1)"}],
      {duration:280,easing:paperEase});
    toast("想念送到了。");
  },
  filterKisses:filter=>{Object.assign(kissView,{filter,limit:8,target:""});renderBook();},
  moreKisses:()=>{kissView.limit+=8;renderBook();},
  customKiss:value=>{
    openEditor("给你捎句话",noteBox("想说的话","message",180,"required"),"送出想念",async({message})=>{
      if (!message.trim()) throw new Error("写一句想说的话吧。");
      await saveTogether("kiss",{message});
      toast("想念送到了。");
    });
    if (value) $("fields").querySelector("textarea").value=postLines[Number(value)]||"";
  },
  hug:id=>newRecord("hug","回应想念",inputBox("reply","回应","text","我也想你啦！","maxlength=80 required"),d=>({...d,id})),
  hundred:markLittleDone
});
