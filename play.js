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

function littleProgress(items) {
  const tiles=hundredGroups.map(([title],i)=>{
    const entries=items.filter(r=>r.group===title&&r.number),count=entries.filter(r=>r.done).length;
    const wants=entries.filter(r=>!r.done&&r.mine&&r.other).length;
    return `<button type="button" data-do="littleChapter" data-value="${i}">
      <span><b>${title}</b><small>${count} / ${entries.length}</small></span>
      <progress max="${entries.length}" value="${count}" aria-label="${title}"></progress>
      <small>${count===entries.length?"全部完成":wants?wants+" 件都想做":"还剩 "+(entries.length-count)+" 件"}</small></button>`;
  });
  return `<div class="little-tally">${tiles.join("")}</div>`;
}
const chapterPrints=["coupons","dates","kiss","quiz","gomoku","sketch","trips","hundred","printMail","printFireworks"];
function littleCover(item) {
  if (!item) return "";
  const {key,done,notes,dates,mine,other}=item;
  const invite=dates.find(activeDate),ticket=dates.find(t=>t.status==="done");
  const photo=done&&littlePhoto(item);
  const status=mine&&other?"两个人都想做":other?nameOf(partner().id)+" 想和你一起做":mine?"放进了我的想做清单":"下一次，和你一起";
  return `<div class="little-postcard">
    <div class="little-art ${photo?"has-photo":""}${item.title.length>9?" long-title":""}">
      ${photo?imageButton(photo,"little-print"):townPicture(chapterPrints[hundredGroups.findIndex(([group])=>group===item.group)]||"printFireworks")}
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

const littleModes=[["all","全部"],["mine","我想做"],["partner","对方想做"],["both","都想做"],["done","已完成"]];
function matchingLittle(items) {
  const {group,query,mode}=littleView;
  const text=query.trim().toLowerCase();
  const filtered=items.filter(i=>(group?group===i.group:i.number||text||mode!=="all")&&
    (!text||i.title.toLowerCase().includes(text)||i.number?.includes(text)||i.group.includes(text))&&
    (mode==="all"||(mode==="done"?i.done:!i.done&&(mode==="partner"?i.other:i.mine&&(mode==="mine"||i.other)))));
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
    <div class="little-heading"><h1>恋爱 100 件事</h1><button class="link little-meter" data-do="littleProgress" title="查看分类进度"><b>${count}</b> / 100 ${icon("chevron-down")}</button></div>
    <progress class="little-progress" value="${count}" max="100" aria-label="共同完成进度"></progress>
    <div class="little-summary">
      <button type="button" data-do="littleQueue" data-value="partner">${nameOf(partner().id)} 想做 <b>${items.filter(i=>i.other&&!i.done).length}</b></button>
      <button type="button" data-do="littleQueue" data-value="both">两人都想做 <b>${items.filter(i=>i.other&&i.mine&&!i.done).length}</b></button>
      ${doBtn("littleProgress","分类进度","list-checks","link")}</div>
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
  if (!littleByKey(key)) return;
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
  littleProgress:()=>{
    openEditor("十个主题 · 两人的进度",littleProgress(littleItems())+'<p class="sub">点一个主题查看清单。自己添加的小事单独记录。</p>');
    $("modal").dataset.kind="collection";
  },
  littleChapter:index=>{
    $("modal").close();
    resetHundred();
    littleView.group=hundredGroups[+index][0];
    pickFilteredLittle();
    document.querySelector(".little-desk").scrollIntoView({block:"start"});
  },
  littleQueue:mode=>{
    resetHundred();
    littleView.mode=mode;
    pickFilteredLittle();
    if (!matchingLittle(littleItems()).length) $("littleShelf").scrollIntoView({block:"center"});
  },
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
