"use strict";
const bindingNames={linen:"杏色书衣",sea:"深海蓝",tea:"松针绿"};
let bookLeaf=0,badgeFilter="全部";
function resetCollection() {
  bookLeaf=0;
  badgeFilter="全部";
}
const bookYear=()=>Number(viewOptions.year||todayKey().slice(0,4));
const bookEntries=(year,month)=>state.dailies.filter(r=>stampDay(r.createdAt).startsWith(month?year+"-"+pad(month):String(year))).reverse();
const bookRecord=(kind,month)=>rowsOf(kind).find(r=>r.year===bookYear()&&(!month||r.month===month)&&(kind!=="epilogue"||isMe(r)));
function annualChapters(year) {
  const chapters=[];
  for (let month=1;month<=12;month++) {
    const period=year+"-"+pad(month),inPeriod=ms=>ms&&stampDay(ms).startsWith(period);
    const records=bookEntries(year,month);
    const letters=state.messages.filter(r=>inPeriod(r.createdAt)).length;
    const notes=bookRecord("chapter",month);
    const picked=records.find(r=>r.id===notes?.entry);
    const photos=records.filter(r=>r.image);
    if (picked?.image) photos.unshift(...photos.splice(photos.indexOf(picked),1));
    const selected=notes?.picks?.map(id=>photos.find(p=>p.id===id)).filter(Boolean);
    const prints=selected?.length?selected:photos.slice(0,3);
    const moment=picked?.content?picked:records.find(r=>r.content);
    const events=[
      ...rowsOf("meet").filter(r=>r.status==="done"&&r.slot.day.startsWith(period)).map(r=>"赴约 · "+r.title),
      ...rowsOf("trip").filter(r=>r.day.startsWith(period)).map(r=>"去过 · "+r.title),
      ...state.wishes.filter(r=>r.completed&&inPeriod(r.finished)).map(r=>"实现了 · "+r.content),
      ...rowsOf("gift").filter(r=>inPeriod(r.opened)).map(r=>"拆开了 · "+r.title)
    ];
    const nights=rowsOf("goodnight").filter(r=>r.day.startsWith(period)).length;
    if (nights) events.push("说了 "+nights+" 次晚安");
    const chores=rowsOf("housework").filter(r=>r.day.startsWith(period)).length;
    if (chores) events.push("照料小屋 "+chores+" 次");
    if (!records.length&&!letters&&!events.length&&!notes?.note) continue;
    chapters.push({month,records,letters,photos,prints,moment,events,note:notes?.note});
  }
  return chapters;
}
function annualPhoto(photos,month) {
  return `<div class="folio-art ${photos.length>1?"mosaic":""}">${photos.length?photos.slice(0,3).map(p=>imageButton(p,"tile")).join(""):`<div class="season-print" aria-hidden="true" data-scene="${seasonKey(month)}"></div>`}</div>`;
}
function annualPage(year,m) {
  const entry=m.moment;
  return `<article class="folio chapter">${annualPhoto(m.prints,m.month)}
    <div class="folio-type"><small>相遇　/　${year} · ${pad(m.month)}</small><h2>${m.month} 月的我们</h2>
      <b>${m.records.length} 篇日常　${m.letters} 条留言　${m.photos.length} 张照片</b>
      ${m.note?`<p class="pencil">${esc(m.note)}</p>`:""}
      ${entry?`<blockquote>${esc(entry.content.slice(0,110))}${entry.content.length>110?"…":""}<small>${nameOf(entry.author)} · ${stampDay(entry.createdAt)}</small></blockquote>`:""}
      ${m.events.slice(0,3).map(s=>`<p>${esc(s.slice(0,42))}${s.length>42?"…":""}</p>`).join("")}
      ${doBtn("editChapter","挑选日常 · 写旁注","pen-line","link no-print",m.month)}
    </div></article>`;
}
function annualEnding(year) {
  const notes=rowsOf("epilogue").filter(r=>r.year===year);
  return `<article class="folio ending">${Object.values(state.profiles).map((p,i)=>{
    const note=notes.find(r=>r.author===p.id)?.note;
    return `<div class="folio-type"><small>${year}　/　卷末寄语　${i+1}</small>
      <h2>${esc(p.name)}</h2><p class="handwriting">${note?esc(note):p.id===state.user.id?"想给这一年的我们，留下些什么？":"留给你来写。"}</p>
      ${p.id===state.user.id?doBtn("yearNote",note?"修改寄语":"写下寄语","feather","soft no-print"):""}</div>`;
  }).join("")}</article>`;
}
function yearbookPage() {
  const year=bookYear(),book=bookRecord("edition"),chapters=annualChapters(year);
  const photos=chapters.flatMap(m=>m.photos);
  const cover=photos.find(p=>p.id===book?.cover)||chapters.find(m=>m.prints.length)?.prints[0];
  const style=book?.style||(state.user.theme==="ocean"?"sea":"linen");
  const hasNotes=rowsOf("epilogue").some(r=>r.year===year&&r.note);
  const splash=`<article class="folio front">
    <div class="folio-frame">${annualPhoto(cover?[cover]:[],Number(todayKey().slice(5,7)))}<span>${Object.keys(state.profiles).map(nameOf).join("　&　")}</span></div>
    <div class="folio-type"><small>相 遇　 /　年 度 回 忆 册</small><strong>${year}</strong><h2>${esc(book?.title||"我们这一年")}</h2>
    <p>${chapters.length?`${chapters.length} 个月留下了记录，珍藏了 ${photos.length} 张照片。`:"这一年还没有日常。可以先写一段卷末寄语。"}</p>
    <div class="quick no-print">${chapters.length?doBtn("leaf","开始翻阅","book-open","primary",chapters[0].month):goPage("dailies","写一篇日常","soft","pen-line")}
      ${doBtn("editEdition","编辑封面","pencil","link")}</div></div></article>`;
  const pages=[{id:0,title:"封面",html:splash},...chapters.map(m=>({id:m.month,title:m.month+" 月",html:annualPage(year,m)})),{id:13,title:"卷末寄语",html:annualEnding(year)}];
  const at=Math.max(0,pages.findIndex(p=>p.id===bookLeaf));
  const years=[...new Set([year,+todayKey().slice(0,4),...state.dailies.map(p=>+stampDay(p.createdAt).slice(0,4)),
    ...state.together.rows.filter(r=>["edition","chapter","epilogue"].includes(r.kind)).map(r=>r.year)])].sort((a,b)=>b-a);
  return `<div class="annual-book stack" data-binding="${style}">
    <header class="pair-heading no-print"><h1>年度回忆册</h1><div class="book-tools">
    <div class="quick">${doBtn("albumYear","上一年","chevron-left","icon",-1)}<select id="bookYearPick" aria-label="回忆册年份">${years.map(y=>`<option value="${y}" ${y===year?"selected":""}>${y} 年</option>`).join("")}</select>${doBtn("albumYear","下一年","chevron-right","icon",1)}</div>
    ${chapters.length||hasNotes||book?doBtn("print","保存整本","download","outline"):""}</div></header>
    <div class="book-index no-print">${pages.map((p,i)=>doBtn("leaf",p.title,"",at===i?"current":"",p.id)).join("")}</div>
    <div id="printView" class="yearbook" tabindex="0" aria-label="年度回忆册，可用左右方向键翻页">${pages.map((p,i)=>`<section data-leaf="${p.id}" class="${i===at?"current":""}">${p.html}</section>`).join("")}</div>
    <div class="folio-tools no-print">${at?doBtn("leaf","上一页","arrow-left","link",pages[at-1].id):"<span></span>"}
    <small aria-live="polite">${pages[at].title}　${at+1} / ${pages.length}</small>${at<pages.length-1?doBtn("leaf","下一页","arrow-right","link",pages[at+1].id):doBtn("leaf","回封面","book","link",0)}</div>
    <section class="chapter-calendar no-print"><div class="paper-head"><h2>十二个月</h2>
      <small>${chapters.length} 个月有记录</small></div>
      <div class="chapter-grid">${Array.from({length:12},(_,i)=>{
        const n=i+1,m=chapters.find(row=>row.month===n),pic=m?.prints[0];
        return `<button data-do="${m?"leaf":"editChapter"}" data-value="${n}" aria-pressed="${pages[at].id===n}">
          ${pic?`<img src="${esc(pic.image)}" loading="lazy" alt="">`:m?`<span class="season-print" data-scene="${seasonKey(n)}"></span>`:icon("plus")}
          <b>${n} 月</b><small>${m?m.note?"有旁注":m.photos.length?m.photos.length+" 张照片":m.records.length?m.records.length+" 篇日常":"已收录":"写旁注"}</small></button>`;
      }).join("")}</div></section>
    <p class="sub no-print">左右滑动翻页。每月可选三张照片和一篇日常，空白月份也能写旁注。保存时选择「另存为 PDF」。</p>
    </div>`;
}
function mountYearbook() {
  $("bookYearPick").onchange=e=>extraActions.albumYear(+e.target.value-bookYear());
  const view=$("printView");
  const idx=document.querySelector(".book-index"),active=idx.querySelector(".current");
  idx.scrollLeft=active.offsetLeft-idx.clientWidth/2+active.clientWidth/2;
  function turn(direction) {
    const current=view.querySelector(".current");
    const to=direction>0?current.nextElementSibling:current.previousElementSibling;
    if (!to) return;
    extraActions.leaf(to.dataset.leaf);
    $("printView").focus({preventScroll:true});
  }
  view.onkeydown=e=>{
    if (["ArrowLeft","ArrowRight"].includes(e.key)) {
      e.preventDefault();
      turn(e.key==="ArrowLeft"?-1:1);
    }
  };
  let start;
  view.ontouchstart=e=>{start=e.touches.length===1?e.touches[0]:null;};
  view.ontouchend=e=>{
    if (!start) return;
    const dx=start.clientX-e.changedTouches[0].clientX,dy=start.clientY-e.changedTouches[0].clientY;
    if (Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5) turn(dx);
    start=null;
  };
}
extraPages.yearbook=yearbookPage;
function diaryChooser(name,entries,selected) {
  if (!entries.length) return `<input type="hidden" name="${name}" value="">`;
  return `<fieldset class="diary-choices"><legend>${name==="cover"?"封面照片":"本月精选"}</legend>
    <label><input type="radio" name="${name}" value="" ${selected?"":"checked"}>自动挑选</label>
    ${entries.map(r=>`<label><input type="radio" name="${name}" value="${r.id}" ${r.id===selected?"checked":""}>
      ${r.image?`<img src="${esc(r.image)}" loading="lazy" alt="">`:""}
      <span>${stampDay(r.createdAt)} · ${nameOf(r.author)}<small>${esc(r.content.slice(0,35)||"留了一张照片")}</small></span></label>`).join("")}</fieldset>`;
}
function editYearbook(kind,month) {
  const year=bookYear(),current=bookRecord(kind,month),rev=current?.rev||0;
  const cover=kind==="edition",note=kind==="epilogue";
  const entries=bookEntries(year,month);
  const photos=entries.filter(r=>r.image);
  const picks=current?.picks?.slice()||[];
  const fields=cover?inputBox("title","书名","text",current?.title||"我们这一年","required maxlength=18")+
      selectBox("style","书衣",Object.entries(bindingNames),document.querySelector(".annual-book").dataset.binding)+
      diaryChooser("cover",entries.filter(r=>r.image),current?.cover):
    `<label>${note?"给这一年的我们":"这一页的旁注"}<textarea name="note" rows="4" maxlength="${note?180:80}">${esc(current?.note||"")}</textarea></label>
      ${note?'<p class="sub">对方也能读到，只有你可以修改。清空文字并保存可移除寄语。</p>':(photos.length?`<section class="year-picks"><h3>本月照片</h3>${selectionGrid(photos)}</section>`:"")+diaryChooser("entry",entries,current?.entry)}`;
  openEditor(`${year} 年 · ${cover?"编辑封面":note?"卷末寄语":month+" 月精选"}`,fields,"保存",data=>{
    delete data.picked;
    return saveTogether(kind,{...data,year,month,rev,...(kind==="chapter"&&photos.length?{picks}:{})});
  });
  $("modal").dataset.kind="collection";
  const grid=document.querySelector(".year-picks .album-picker");
  if (grid) {
    const draw=()=>{
      for (const input of grid.querySelectorAll("input")) {
        const pos=picks.indexOf(input.value);
        input.checked=pos>=0;
        input.disabled=pos<0&&picks.length>=3;
        input.closest("label").querySelector("span").textContent=pos<0?"":String(pos+1);
      }
      $("pickCount").textContent=picks.length?"已选 "+picks.length+" / 3 张，按点击顺序排版。取消全部可恢复自动挑选。":"自动挑选，点击照片可指定顺序，最多三张。";
    };
    grid.onchange=e=>{
      const id=e.target.value;
      if (e.target.checked) picks.push(id);
      else picks.splice(picks.indexOf(id),1);
      draw();
    };
    draw();
  }
}
Object.assign(extraActions,{
  editEdition:()=>editYearbook("edition"),
  editChapter:m=>editYearbook("chapter",Number(m)),
  yearNote:()=>editYearbook("epilogue"),
  leaf:n=>{
    const below=document.activeElement?.closest(".chapter-grid,.folio-tools");
    const back=Number(n)<bookLeaf;
    bookLeaf=Number(n);
    renderBook();
    if (below) {
      $("printView").scrollIntoView({block:"start",behavior:motionEnabled()?"smooth":"instant"});
      $("printView").focus({preventScroll:true});
    }
    $("printView").classList.add(back?"turned-back":"turned");
  },
  albumYear:n=>{bookLeaf=0;extraActions.yearJump(n);}
});
