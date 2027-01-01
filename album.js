"use strict";

let albumLimit=36;
const photoSelection={active:false,ids:new Set(),month:"",query:""};
function resetPhotoSelection() {
  photoSelection.ids.clear();
  Object.assign(photoSelection,{active:false,month:"",query:""});
}
function photoSelectionBar(items) {
  const {active,ids,query,month}=photoSelection;
  const months=[...new Set(photos().map(p=>dateKey(p.createdAt).slice(0,7)))];
  const actions=active?doBtn("stopPicking","取消","","link"):doBtn("startPicking","多选","check-check","link");
  return `<div class="photo-tools">
    <button type="button" class="link" data-do="filterPhotos">${icon("search")}${query?"修改关键词":"搜照片"}</button>
    <select id="albumMonth" aria-label="按月筛选照片">${["",...months].map(m=>`<option value="${m}" ${m===month?"selected":""}>${m||"全部月份"}</option>`).join("")}</select>
    ${actions}</div>
    ${query||month?`<div class="photo-match">${items.length} 张${query?" · "+esc(query):""} ${doBtn("clearPhotoFind","清除筛选","x","link")}</div>`:""}
    ${active?`<div class="photo-batch">
      <span role="status">已选 ${ids.size} / 100</span>
      ${doBtn("pickShown","选本页","","link")}
      <button class="primary" data-do="keepPicked" ${!ids.size?"disabled":""}>${icon("book-plus")}放入相册</button>
    </div>`:""}`;
}
function batchAlbum() {
  const chosen=[...photoSelection.ids];
  if (!chosen.length) return;
  const books=rowsOf("photobook");
  const byId=new Map(photos().map(p=>[p.id,p]));
  const options=[["","新建共同相册"],...books.map(b=>[b.id,b.title+" · "+b.photos.length+" 张"])];
  albumEditor("收好这 "+chosen.length+" 张照片",`<div class="batch-film">${chosen.map(id=>{
    const p=byId.get(id);
    return p?`<img alt="" src="${esc(p.image)}">`:"";
  }).join("")}</div>
    ${selectBox("album","放到哪里",options,"")}
    ${inputBox("title","新相册名","text","","required maxlength=60 placeholder='这次一起去的地方'")}
    <p id="batchInfo" class="sub"></p>`,"保存",async data=>{
      const previous=new Set(books.map(b=>b.id));
      if (data.album) {
        const book=bookById(data.album);
        if (!book) throw new Error("这本相册已经不可用。");
        const photos=chosen.filter(id=>!book.photos.includes(id));
        if (!photos.length) throw new Error("选中的照片都在这本相册里了。");
        await saveTogether("bookadd",{id:book.id,photos});
      } else await saveTogether("photobook",{title:data.title,photos:chosen});
      if (tab!=="album"||!state?.space) return;
      const id=data.album||rowsOf("photobook").find(r=>isMe(r)&&!previous.has(r.id))?.id;
      selectAlbum("books",id);
    });
  const {album,title}=$("editor").elements;
  album.onchange=()=>{
    const book=bookById(album.value);
    title.closest("label").hidden=title.disabled=!!book;
    const count=chosen.filter(id=>book?.photos.includes(id)).length;
    $("batchInfo").textContent=book?"将添加 "+(chosen.length-count)+" 张，跳过 "+count+" 张已有照片。":"按选择顺序排版，第一张用作封面。两个人都能看到。";
  };
  album.onchange();
}
const bookById=id=>rowsOf("photobook").find(book=>book.id===id);
function albumRoute() {
  const query=new URLSearchParams(location.search);
  const mode=query.get("view");
  return {mode:mode==="timeline"||mode==="books"?mode:"wall",book:mode==="books"&&bookById(query.get("book"))};
}
function resetAlbum() {
  resetPhotoSelection();
  albumLimit=36;
  if ($("viewer").open) $("viewer").close();
  if ($("modal").open&&$("modal").dataset.kind==="album") $("modal").close();
}
function selectAlbum(mode,book="",replace=false) {
  if (mode==="books") resetPhotoSelection();
  const path=pagePath("album")+(mode==="wall"?"":"?view="+mode)+(book?"&book="+encodeURIComponent(book):"");
  if (path!==location.pathname+location.search) history[replace?"replaceState":"pushState"](null,"",path);
  albumLimit=36;
  if (mode==="books"||book) resetDailyFilters();
  renderBook();
  enterPage([document.querySelector(".album-body")],8);
  window.scrollTo(0,0);
}

function bookItems(book) {
  const index=new Map(photos().map(p=>[p.id,p]));
  return book.photos.map(id=>index.get(id)).filter(Boolean);
}
function albumItems(book) {
  if (book) return bookItems(book);
  const {month,query}=photoSelection,words=query.trim().normalize("NFKC").toLowerCase().split(/\s+/).filter(Boolean);
  return filteredDays().filter(p=>{
    if (!p.image||month&&!dateKey(p.createdAt).startsWith(month)) return false;
    if (!words.length) return true;
    const text=[p.content,state.profiles[p.author]?.name,dateKey(p.createdAt)].join(" ").normalize("NFKC").toLowerCase();
    return words.every(word=>text.includes(word));
  });
}
function albumPage() {
  const saved=history.state?.gallery;
  if (journalUI.newPage&&samePlanSpace(saved)) {
    albumLimit=saved.limit;
    journalUI.dailyFilter=saved.filter;
    journalUI.dailyDate=saved.date;
    journalUI.dailyMonth=saved.month;
  }
  const {mode,book}=albumRoute(),all=photos(),books=rowsOf("photobook");
  if (photoSelection.ids.size) {
    const valid=new Set(all.map(p=>p.id));
    for (const id of photoSelection.ids) if (!valid.has(id)) photoSelection.ids.delete(id);
  }
  if (!all.length) resetPhotoSelection();
  const items=albumItems(book);
  const count=book?`${items.length} 张照片　·　${nameOf(book.author)} 创建`:
    `${all.length} 张照片　·　${books.length} 本共同相册`;
  const header=`<header class="album-head">
    <div><h1>${book?esc(book.title):"双人相册"}</h1><p>${count}</p></div>
    <div class="album-actions" ${photoSelection.active?"hidden":""}>${book?doBtn("albumAdd","选入照片","images","outline",book.id):
      doBtn("albumCreate","新建相册","book-plus","outline")}
      ${doBtn("albumUpload","上传照片","upload","primary",book?.id||"")}</div>
  </header>`;
  const tools=book?`<div class="album-tools">
    ${book.photos.length?doBtn("albumCover","换封面","image","link",book.id)+doBtn("albumRemove","移出照片","minus","link",book.id):""}
    ${isMe(book)?doBtn("albumEdit","编辑","pencil","link",book.id)+doBtn("albumDelete","删除相册","trash-2","link",book.id):""}
  </div>`:`<div class="album-tabs" role="group" aria-label="相册视图">
    ${[["wall","照片墙"],["timeline","时间轴"],["books","共同相册"]].map(([key,label])=>
      `<button data-do="albumView" data-value="${key}" aria-pressed="${mode===key}">${label}</button>`).join("")}
    </div>${mode==="books"?"":`<select id="dailyFilter" aria-label="筛选照片">
      ${[["all","全部照片"],["mine","我拍的"],["other","对方拍的"],["stars","我的收藏"]].map(([k,v])=>
        `<option value="${k}" ${journalUI.dailyFilter===k?"selected":""}>${v}</option>`).join("")}</select>`}`;
  const empty=mode==="books"&&!book?!books.length:!items.length;
  return `<section class="album-page">
    ${book?doBtn("albumView","共同相册","chevron-left","link book-back","books"):""}
    ${header}
    ${book?.note?`<p class="book-note">${esc(book.note)}</p>`:""}
    <div class="album-bar">${tools}</div>
    ${mode!=="books"&&all.length?photoSelectionBar(items):""}
    ${journalUI.dailyDate&&mode!=="books"?cmd("day",journalUI.dailyDate.replaceAll("-","."),"x","soft clear-date",""):""}
    <div class="album-body">${empty?albumBlank(mode,book,all.length):mode==="books"&&!book?
      albumShelf(books,all):albumGrid(items,mode,book)}</div>
    <footer class="album-foot">${goPage("dailies","回到日常","link","notebook-pen")}
      ${goPage("privacy","查看空间用量","link","hard-drive")}</footer>
  </section>`;
}
function albumBlank(mode,book,total) {
  let heading="第一张照片，会是在哪儿拍的？",text="上传一张合照，或者今天路过的一小片风景。",button="";
  if (book) {
    heading="这本相册还是空的";
    text=total?"从照片墙选几张放进来，也可以上传新照片。":"上传照片后，你们都可以设置封面。";
  } else if (mode==="books") {
    heading="给一段日子起个名字";
    text="第一次旅行、家里的猫、两个人的晚餐……建一本相册，两个人都能往里放照片。";
  } else if (total) {
    heading="没有符合条件的照片";
    text=journalUI.dailyFilter==="stars"?"看大图时点星标就能收藏，只有自己能看到收藏标记。":"试试换个日期或作者。";
    button=cmd("resetDiary","查看全部照片","rotate-ccw","link");
  }
  return `<div class="album-empty">${townPicture("printAlbum")}<h2>${heading}</h2><p>${text}</p>${button}</div>`;
}
function albumShelf(books,all) {
  const index=new Map(all.map(p=>[p.id,p]));
  return `<div class="album-shelf">${books.map(book=>{
    const cover=index.get(book.cover);
    return `<button class="album-book" data-do="albumOpen" data-value="${book.id}">
      <span class="book-print"><img loading="lazy" alt="" src="${cover?esc(cover.image):"/camera.svg"}"></span>
      <b>${esc(book.title)}</b><span>${book.photos.length} 张　·　${nameOf(book.author)} 创建</span>
    </button>`;
  }).join("")}</div>`;
}
function albumGrid(items,mode,book) {
  const counts=new Map(),slice=items.slice(0,albumLimit);
  const order=new Map([...photoSelection.ids].map((id,i)=>[id,i]));
  for (const r of rowsOf("photocomment")) counts.set(r.photo,(counts.get(r.photo)||0)+1);
  function tile(p) {
    const count=counts.get(p.id);
    const picking=photoSelection.active&&!book;
    const position=picking?(order.get(p.id)??-1):-1;
    return `<button class="album-tile" data-photo="${p.id}" ${picking?`aria-pressed="${position>=0}"`:""} aria-label="${picking?"选择":"查看"}${nameOf(p.author)}的照片，${dateKey(p.createdAt)}${count?`，${count} 条评论`:""}">
      ${journalPhoto(p,"album-tile")}
      ${picking?`<span class="photo-number">${position>=0?position+1:""}</span>`:""}
      ${book?.cover===p.id?'<span class="book-mark">封面</span>':""}
      <span class="tile-info"><span>${nameOf(p.author)}</span><time>${dateKey(p.createdAt).slice(5).replace("-",".")}</time>
        ${p.starred?icon("star"):""}${count?icon("message-circle")+count:""}</span>
    </button>`;
  }
  let grid;
  if (mode==="timeline") {
    const days=new Map();
    for(const p of slice) {
      const date=dateKey(p.createdAt);
      if (!days.has(date)) days.set(date,[]);
      days.get(date).push(p);
    }
    grid=[...days].map(([date,day])=>`<section class="album-day">
      <h2><span>${date.slice(0,4)}</span>${dayLabel(date)}</h2>
      <div class="album-roll">${day.map(tile).join("")}</div>
    </section>`).join("");
  } else {
    grid=`<div class="album-wall ${slice.length>=5?"with-lead":"few"}">${slice.map(tile).join("")}</div>`;
  }
  return grid+(items.length>albumLimit?doBtn("albumMore",`再看 ${Math.min(36,items.length-albumLimit)} 张`,"chevron-down","link album-more"):"");
}

function albumEditor(title,fields,button,action) {
  openEditor(title,fields,button,action);
  $("modal").dataset.kind="album";
}
function selectionGrid(list,single=false,cover="") {
  return `<div class="album-picker">${list.map(p=>`<label>
    <input type="${single?"radio":"checkbox"}" name="picked" value="${p.id}" ${cover===p.id?"checked":""}
      aria-label="${nameOf(p.author)} ${time(p.createdAt)} ${esc(p.content.slice(0,30))}">
    <img alt="" src="${esc(p.image)}" loading="lazy"><span>${icon("check")}</span>
  </label>`).join("")}</div><p class="sub" id="pickCount"></p>`;
}
const selectedAlbumPhotos=()=>[...$("fields").querySelectorAll("[name=picked]:checked")].map(el=>el.value);
function countSelected() {
  const update=()=>{ $("pickCount").textContent=`已选 ${selectedAlbumPhotos().length} 张　·　每次最多 100 张`; };
  document.querySelector(".album-picker").onchange=update;
  update();
}
function albumDetails(book) {
  const select=!book&&photos().length;
  const fields=inputBox("title","相册名","text",book?.title||"","required maxlength=60 placeholder=\"比如，和你看过的海\"")+
    `<label>简介（选填）<textarea name="note" maxlength="180">${esc(book?.note)}</textarea></label>`+
    (select?`<p class="sub">挑几张照片，也可以以后再选。</p>${selectionGrid(photos())}`:"");
  albumEditor(book?"编辑相册":"新建共同相册",fields,book?"保存":"创建相册",async ({title,note})=>{
    if (book) return saveTogether("bookedit",{id:book.id,title,note});
    const before=new Set(rowsOf("photobook").map(r=>r.id));
    await saveTogether("photobook",{title,note,photos:selectedAlbumPhotos()});
    if (tab!=="album"||!state?.space) return;
    const created=rowsOf("photobook").find(r=>isMe(r)&&!before.has(r.id));
    selectAlbum("books",created?.id);
  });
  if (select) countSelected();
}
function chooseBookPhotos(id,kind) {
  const book=bookById(id),members=new Set(book.photos);
  const cover=kind==="bookcover",add=kind==="bookadd";
  const list=add?photos().filter(p=>!members.has(p.id)):bookItems(book);
  if (!list.length) return toast(photos().length?"所有照片都在这本相册里了。":"请先上传照片。");
  const label=cover?"设置封面":add?"选入照片":"移出照片";
  const tip=cover?"选一张作为封面。":add?"同一张照片可以放进多本相册。":"只从这本相册移出，原图和评论都会保留。";
  albumEditor(label,`<p class="sub">${tip}</p>`+selectionGrid(list,cover,cover?book.cover:""),label,()=>{
    const photos=selectedAlbumPhotos();
    if (!photos.length) throw new Error("请先选择照片。");
    return saveTogether(kind,cover?{id,photo:photos[0]}:{id,photos});
  });
  if (!cover) countSelected();
}

function uploadAlbum(album) {
  const hint=album?`新照片将加入《${esc(bookById(album).title)}》，并逐张发布到日常。`:"每张照片都会发布为一篇日常。";
  let done=0,queue=[],pause=false;
  function cleanup() {
    for (const item of queue) URL.revokeObjectURL(item.url);
    queue=[];
  }
  albumEditor("上传照片",`<p class="sub">${hint}</p>
    <input id="albumFiles" type="file" class="visually-hidden" multiple accept="image/jpeg,image/png,image/webp">
    <label class="choose-photos" for="albumFiles">${icon("image-plus")}选择照片</label>
    <div id="uploadStrip"></div>
    <progress id="uploadMeter" aria-label="已发布照片" hidden></progress>
    <p class="sub" role="status" id="uploadProgress"></p>
    ${noteBox("给这组照片写一句话（选填）","content",500)}`,"上传并发布",async ({content})=>{
    if (!queue.length) throw new Error("请先选择照片。");
    if (done===queue.length) return;
    pause=false;
    input.disabled=true;
    caption.readOnly=true;
    $("editHint").replaceChildren();
    const counter=document.createElement("span"),stop=document.createElement("button");
    stop.type="button";
    stop.className="link";
    stop.textContent="暂停";
    stop.onclick=()=>{pause=true;stop.disabled=true;stop.textContent="本张发完后暂停";};
    $("editHint").append(counter,stop);
    try {
      await publishing(async active=>{
        resetDailyFilters();
        while (done<queue.length&&active()&&!pause) {
          const item=queue[done];
          const n=done+1;
          counter.textContent=`${n} / ${queue.length}`;
          stop.hidden=n===queue.length;
          mark(item,"sending","处理中");
          progress.textContent=`正在处理第 ${n} 张照片`;
          const image=await prepareImage(item.file,1920);
          if (!image) throw new Error("不能上传空文件。");
          if (!active()) return;
          mark(item,"sending","发布中");
          progress.textContent=`正在发布第 ${n} 张照片`;
          await change("dailies","POST",{image,content,album,requestId:item.requestId});
          if (!active()) return;
          mark(item,"sent","已发布");
          meter.value=++done;
        }
        if (!active()) return;
        if (done<queue.length) {
          progress.textContent=`已暂停，下次从第 ${done+1} 张继续。`;
          return;
        }
        if (!album&&albumRoute().mode==="books") selectAlbum("wall");
        toast(`已上传 ${done} 张照片。`);
      });
      if (done<queue.length) return false;
    } catch(error) {
      if (queue[done]) {
        mark(queue[done],"failed","待重试");
        progress.textContent=`第 ${done+1} 张未确认，可重试或移除这张照片。`;
      }
      throw error;
    } finally {
      if (input.isConnected) describe();
    }
  });
  const input=$("albumFiles"),strip=$("uploadStrip"),progress=$("uploadProgress"),meter=$("uploadMeter");
  const caption=$("fields").querySelector("textarea");
  function describe() {
    const total=queue.length;
    input.disabled=done>0;
    input.nextElementSibling.hidden=done>0;
    caption.readOnly=done>0;
    $("editHint").textContent=done?`已发布 ${done} / ${total} 张`:total?`已选 ${total} 张`:"最多 12 张";
    $("save").textContent=done&&done===total?"完成":done?"继续发布":
      strip.querySelector(".failed")?"重试发布":"上传并发布";
    meter.hidden=!total;
    meter.max=total||1;
    meter.value=done;
    strip.hidden=!total;
    if (!total) progress.textContent="JPG、PNG 或 WebP，每张不超过 24 MB。";
    if (done&&done===total) progress.textContent="所选照片均已发布。";
  }
  function mark(item,status,text) {
    item.tile.className=status;
    item.tile.querySelector("span").textContent=text;
    item.tile.querySelector("button").hidden=["sent","sending"].includes(status);
    if (status==="failed"||status==="sending") {
      const top=item.tile.offsetTop,bottom=top+item.tile.offsetHeight;
      if (top<strip.scrollTop||bottom>strip.scrollTop+strip.clientHeight) strip.scrollTop=top;
    }
  }
  function add(file) {
    const tile=document.createElement("div"),url=URL.createObjectURL(file);
    const item={file,url,tile,requestId:publishingId()};
    queue.push(item);
    tile.innerHTML=`<img alt=""><span></span><button type="button" aria-label="移除照片">${icon("x")}</button>`;
    const img=tile.querySelector("img"),remove=tile.querySelector("button");
    img.src=url;
    img.alt=file.name;
    remove.setAttribute("aria-label","移除 "+file.name);
    remove.onclick=()=>{
      queue.splice(queue.indexOf(item),1);
      URL.revokeObjectURL(url);
      tile.remove();
      $("modalError").textContent="";
      progress.textContent="";
      describe();
    };
    strip.append(tile);
  }
  $("modal").addEventListener("close",cleanup,{once:true});
  input.onchange=()=>{
    const files=[...input.files];
    input.value="";
    if (!files.length) return;
    if (files.length>12) {
      $("modalError").textContent="一次最多选择 12 张照片。";
      return;
    }
    cleanup();
    strip.replaceChildren();
    $("modalError").textContent="";
    progress.textContent="";
    for (const file of files) add(file);
    describe();
    icons();
  };
  caption.oninput=()=>{for (const item of queue) item.requestId=publishingId();};
  describe();
}

Object.assign(extraActions,{
  albumNews:id=>{
    const row=state.together.rows.find(r=>r.id===id);
    if (!row) return toast("这条相册动态已不可用。");
    if (row.kind==="photobook") {
      history.pushState(null,"",pagePath("album")+"?view=books&book="+encodeURIComponent(id));
      navigate("album",true);
    } else if (row.kind==="photocomment") {
      resetDailyFilters();
      resetPhotoSelection();
      if (tab==="album") selectAlbum("wall");
      else navigate("album");
      showPhoto(row.photo);
      if ($("viewer").open) setPhotoThread(true);
    }
  },
  startPicking:()=>{photoSelection.active=true;renderBook();},
  stopPicking:()=>{photoSelection.active=false;photoSelection.ids.clear();renderBook();},
  pickShown:()=>{
    for (const photo of albumItems().slice(0,albumLimit)) {
      if (photoSelection.ids.size>=100) break;
      photoSelection.ids.add(photo.id);
    }
    renderBook();
    if (photoSelection.ids.size===100) toast("本次最多选 100 张。");
  },
  filterPhotos:()=>albumEditor("搜照片",inputBox("query","照片文字、昵称或日期","search",photoSelection.query,"maxlength=80 placeholder='例如 杭州 日落'"),"查找",data=>{
    photoSelection.query=data.query.trim();
    albumLimit=36;
    renderBook();
  }),
  clearPhotoFind:()=>{photoSelection.query=photoSelection.month="";resetDailyFilters();albumLimit=36;renderBook();},
  keepPicked:batchAlbum,
  albumView:mode=>selectAlbum(mode),
  albumOpen:id=>selectAlbum("books",id),
  albumMore:()=>{albumLimit+=36;renderBook();},
  albumCreate:()=>albumDetails(),
  albumEdit:id=>albumDetails(bookById(id)),
  albumDelete:async id=>{
    if (!confirm(`删除《${bookById(id).title}》？原图和评论会保留在照片墙。`)) return;
    await saveTogether("bookdelete",{id});
    if (tab==="album"&&state?.space) selectAlbum("books","",true);
  },
  albumUpload:uploadAlbum,
  albumAdd:id=>chooseBookPhotos(id,"bookadd"),
  albumRemove:id=>chooseBookPhotos(id,"booktake"),
  albumCover:id=>chooseBookPhotos(id,"bookcover"),
  eraseComment:id=>{
    if (confirm("删除这条评论？")) return saveTogether("deletecomment",{id});
  }
});

// Private message images stay in their own sequence without album comments.
function visiblePhotos() {
  if (tab==="messages") return filteredNotes().filter(m=>m.image);
  if (tab==="trips") return travelViewerPhotos();
  if (tab==="book") return bookRange().items.filter(p=>p.image);
  if (tab==="memories") {
    const today=todayKey(),key=$("memoryChoice")?.value||today.slice(5);
    return photos().filter(p=>stampDay(p.createdAt)<today&&stampDay(p.createdAt).slice(5)===key);
  }
  if (tab==="review"||tab==="year") return photos().filter(p=>stampDay(p.createdAt).startsWith(reportPeriod()));
  return tab==="album"?albumItems(albumRoute().book):photos();
}
function restoreAlbumPosition() {
  const saved=history.state?.gallery;
  if (!samePlanSpace(saved)) return;
  const tile=document.querySelector(`.album-tile[data-photo="${CSS.escape(saved.id)}"]`);
  tile?.focus({preventScroll:true});
  const top=tile&&saved.offset!=null?window.scrollY+tile.getBoundingClientRect().top-saved.offset:saved.top;
  window.scrollTo({top,behavior:"instant"});
}
function openPhotoSource() {
  const id=journalUI.viewerId;
  const from=tab;
  $("viewer").close();
  if (from==="messages") return originalNote(id,true);
  if (!state.dailies.some(row=>row.id===id)) return toast("这篇日常已不可用。");
  if (from==="album") {
    // Keep only navigation metadata in history. No caption, search query or image data.
    const tile=document.querySelector(`.album-tile[data-photo="${CSS.escape(id)}"]`);
    const owner={space:state.space.id,user:state.user.id,id};
    const gallery={...owner,top:window.scrollY,offset:tile?.getBoundingClientRect().top,limit:albumLimit,
      filter:journalUI.dailyFilter,date:journalUI.dailyDate,month:journalUI.dailyMonth};
    history.replaceState({...history.state,gallery},"");
    history.scrollRestoration="manual";
    history.pushState({diarySource:owner},"",pagePath("dailies"));
    history.scrollRestoration="auto";
    navigate("dailies",true);
    return;
  }
  locateDiary(id);
  if (from!=="dailies") navigate("dailies");
  else renderBook();
  revealDiary(id);
}
function measureCaption() {
  const copy=$("photoText");
  if (!copy.clientHeight&&!copy.textContent) $("captionMore").hidden=true;
  else if (copy.clientHeight&&!copy.classList.contains("reading"))
    $("captionMore").hidden=copy.scrollHeight<=copy.clientHeight+1;
}
function expandCaption(open) {
  const copy=$("photoText"),more=$("captionMore");
  copy.classList.toggle("reading",open);
  copy.tabIndex=open?0:-1;
  copy.scrollTop=0;
  more.textContent=open?"收起":"展开全文";
  more.setAttribute("aria-expanded",String(open));
  if (open) {
    setPhotoThread(false);
    if (motionEnabled()) copy.animate([{opacity:.5},{opacity:1}],{duration:180,easing:paperEase});
  }
}
function setPhotoThread(open) {
  if (open) {
    expandCaption(false);
    focusOnPhoto(false);
  }
  $("photoThread").hidden=!open;
  $("discussPhoto").setAttribute("aria-expanded",String(open));
  if (open) {
    $("photoComments").scrollTop=$("photoComments").scrollHeight;
    $("hideThread").focus({preventScroll:true});
  }
}
function syncAlbumViewer() {
  const id=journalUI.viewerId,list=visiblePhotos(),index=list.findIndex(p=>p.id===id);
  if (index===-1) return $("viewer").close();
  const item=list[index],mail=tab==="messages";
  $("photoNumber").textContent=`${index+1} / ${list.length}`;
  $("photoBy").textContent=state.profiles[item.author].name;
  $("photoDate").textContent=`${dateKey(item.createdAt).replaceAll("-",".")}　${clockText(item.createdAt)}`;
  $("photoDate").dateTime=new Date(item.createdAt).toISOString();
  if ($("photoText").textContent!==item.content) $("photoText").textContent=item.content;
  $("photoOriginal").hidden=!["messages","dailies","album","home"].includes(tab);
  $("photoOriginal").querySelector("span").textContent=mail?"定位留言":"查看日常";
  $("previousPhoto").hidden=$("nextPhoto").hidden=list.length<2;
  $("photoNumber").hidden=list.length<2;
  $("photoStar").hidden=$("discussPhoto").hidden=mail;
  if (mail) return;
  const star=$("photoStar");
  star.setAttribute("aria-pressed",String(!!item.starred));
  star.setAttribute("aria-label",star.title=item.starred?"取消收藏":"收藏照片，仅自己可见");
  const notes=rowsOf("photocomment").filter(r=>r.photo===id).reverse();
  $("commentCount").textContent=notes.length||"";
  const pane=$("photoComments"),key=id+":"+notes.map(r=>r.id).join(",");
  if (pane.dataset.key===key) return;
  const bottom=pane.scrollHeight-pane.scrollTop-pane.clientHeight<48||!pane.dataset.key?.startsWith(id);
  pane.dataset.key=key;
  pane.innerHTML=notes.map(r=>`<article><div><b>${nameOf(r.author)}</b><time>${time(r.created)}</time>
    ${isMe(r)?doBtn("eraseComment","删除评论","trash-2","icon",r.id):""}</div><p>${esc(r.content)}</p></article>`).join("")||
    `<p class="thread-empty">还没有评论，写下你记得的细节吧。</p>`;
  if (bottom) pane.scrollTop=pane.scrollHeight;
  icons();
}
const commentDrafts=new Map();
function focusOnPhoto(focus) {
  $("viewer").classList.toggle("photo-only",focus);
  $("focusPhoto").setAttribute("aria-pressed",String(focus));
}
let loadingPhoto,photoFeedback;
function clearPhotoImage() {
  clearTimeout(loadingPhoto);
  clearTimeout(photoFeedback);
  const img=$("fullPhoto");
  img.onload=img.onerror=null;
  img.removeAttribute("src");
  img.alt="";
  $("photoLoad").hidden=true;
  $("photoStatus").textContent="";
  $("photoTint").getContext("2d")?.clearRect(0,0,8,8);
}
function loadPhotoImage(item,direction) {
  // A fresh element keeps a late response from replacing the selected picture.
  clearPhotoImage();
  const img=new Image(),status=$("photoLoad"),label=status.querySelector("span");
  img.id="fullPhoto";
  img.draggable=false;
  img.hidden=true;
  img.alt=tab==="messages"?"信箱图片":item.content||"日常照片";
  $("fullPhoto").replaceWith(img);
  $("retryPhoto").hidden=true;
  loadingPhoto=setTimeout(()=>{
    label.textContent="正在加载照片…";
    status.hidden=false;
  },220);
  img.onload=()=>{
    clearTimeout(loadingPhoto);
    rememberPhotoRatio(item.id,img.naturalWidth,img.naturalHeight);
    status.hidden=true;
    img.hidden=false;
    // Use only the displayed photo for the soft background. No extra fetch or persisted copy.
    $("photoTint").getContext("2d")?.drawImage(img,0,0,8,8);
    if (motionEnabled()) img.animate([{opacity:.32,transform:`translateX(${direction*18}px)`},{opacity:1,transform:"none"}],
      {duration:250,easing:paperEase});
  };
  img.onerror=()=>{
    clearTimeout(loadingPhoto);
    focusOnPhoto(false);
    label.textContent="照片未能加载";
    status.hidden=$("retryPhoto").hidden=false;
  };
  img.src=item.image;
}
function showPhoto(id,direction=0) {
  const item=visiblePhotos().find(p=>p.id===id);
  if (!item) return;
  if ($("viewer").open) commentDrafts.set(journalUI.viewerId,$("photoComment").value);
  else setPhotoThread(false);
  journalUI.viewerId=id;
  expandCaption(false);
  $("photoComment").value=commentDrafts.get(id)||"";
  $("commentStatus").textContent=$("photoStatus").textContent="";
  loadPhotoImage(item,direction);
  syncAlbumViewer();
  $("photoText").scrollTop=0;
  if (!$("viewer").open) $("viewer").showModal();
  measureCaption();
}
function stepPhoto(delta) {
  const list=visiblePhotos(),index=list.findIndex(p=>p.id===journalUI.viewerId);
  if (list.length>1&&index>=0) showPhoto(list[(index+delta+list.length)%list.length].id,delta);
}
function bindAlbumViewer() {
  const viewer=$("viewer"),stage=$("photoStage"),input=$("photoComment");
  $("photoOriginal").onclick=openPhotoSource;
  $("captionMore").onclick=()=>expandCaption(!$("photoText").classList.contains("reading"));
  if (window.ResizeObserver) new ResizeObserver(measureCaption).observe($("photoText"));
  else window.addEventListener("resize",measureCaption);
  $("discussPhoto").onclick=()=>setPhotoThread($("photoThread").hidden);
  $("hideThread").onclick=()=>{
    setPhotoThread(false);
    $("discussPhoto").focus();
  };
  $("photoStar").onclick=()=>busy($("photoStar"),async ()=>{
    const id=journalUI.viewerId,starred=$("photoStar").getAttribute("aria-pressed")!=="true";
    await change("star","PATCH",{id,starred});
    if (viewer.open&&journalUI.viewerId===id) {
      const status=$("photoStatus");
      const message=starred?"已收藏，仅自己可见。":"已取消收藏。";
      status.textContent=message;
      clearTimeout(photoFeedback);
      photoFeedback=setTimeout(()=>{if (status.textContent===message) status.textContent="";},2400);
    }
  });
  $("commentForm").onsubmit=event=>{
    event.preventDefault();
    const photo=journalUI.viewerId,content=input.value.trim();
    if (!content) return $("commentStatus").textContent="请先写下评论。";
    busy($("commentSend"),async ()=>{
      $("commentStatus").textContent="";
      await saveTogether("photocomment",{photo,content});
      if (commentDrafts.get(photo)?.trim()===content) commentDrafts.delete(photo);
      if (viewer.open&&photo===journalUI.viewerId) {
        if (input.value.trim()===content) input.value="";
        $("photoComments").scrollTop=$("photoComments").scrollHeight;
        input.focus();
      }
    });
  };
  let start=null,ignoreTapUntil=0;
  $("retryPhoto").onclick=()=>{
    const item=visiblePhotos().find(p=>p.id===journalUI.viewerId);
    if (!item) return viewer.close();
    $("focusPhoto").focus({preventScroll:true});
    loadPhotoImage(item,0);
  };
  $("focusPhoto").onclick=e=>{
    if (e.detail&&performance.now()<ignoreTapUntil) return;
    if (!$("photoThread").hidden) return setPhotoThread(false);
    if (!$("fullPhoto").hidden||viewer.classList.contains("photo-only"))
      focusOnPhoto(!viewer.classList.contains("photo-only"));
  };
  viewer.oncancel=e=>{
    if (!viewer.classList.contains("photo-only")) return;
    e.preventDefault();
    focusOnPhoto(false);
  };
  stage.onpointerdown=e=>{
    start=e.isPrimary&&e.pointerType==="touch"&&e.target.closest("#focusPhoto")?{x:e.clientX,y:e.clientY}:null;
  };
  stage.onpointercancel=()=>{start=null;};
  stage.onpointerup=e=>{
    if (!start) return;
    const x=e.clientX-start.x,y=e.clientY-start.y;
    start=null;
    if (Math.hypot(x,y)>10) ignoreTapUntil=performance.now()+350;
    if (Math.abs(x)>48&&Math.abs(x)>Math.abs(y)*1.5) stepPhoto(x<0?1:-1);
  };
  viewer.onclose=()=>{
    if (viewer.open) return;
    start=null;
    ignoreTapUntil=0;
    focusOnPhoto(false);
    journalUI.viewerId=null;
    expandCaption(false);
    commentDrafts.clear();
    setPhotoThread(false);
    input.value="";
    clearPhotoImage();
    $("photoDate").removeAttribute("datetime");
    $("photoDate").textContent=$("photoText").textContent=$("photoBy").textContent="";
    $("commentStatus").textContent=$("photoStatus").textContent="";
    $("photoComments").replaceChildren();
    delete $("photoComments").dataset.key;
  };
}
