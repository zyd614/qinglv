"use strict";
let duetDay="",duetMonth="",lastDuet=[];
function resetDuet() {
  duetDay=duetMonth="";
  lastDuet=[];
}
const duetDate=day=>day.replaceAll("-",".");
const duetPair=(day,data=state)=>data.together.photos.filter(p=>p.day===day);
const duetPost=id=>state.dailies.find(p=>p.id===id&&p.image);
const duetNote=post=>post.content.replace(/^合拍 · [^\n]*(?:\n|$)/,"").trim();

function duetFrame(person,entry,left,today) {
  const post=entry&&duetPost(entry.id),mine=person.id===state.user.id;
  const label=mine?"拍下今天":today?"等你入镜":"这格留白";
  const art=townPicture(left?"duetLeft":"duetRight");
  const button=today&&mine&&!post;
  const empty=`${art}<span class="duet-aim">${icon(button?"camera":"heart")}<span>${label}</span></span>`;
  return `<figure>
    ${post?imageButton(post,"duet-shot"):button?
      `<button type="button" class="duet-shot take" data-do="challenge">${empty}</button>`:
      `<div class="duet-shot waiting">${empty}</div>`}
    <figcaption><b>${esc(person.name)}${!post&&mine&&today?"（我）":""}</b>${post?`<time>${clockText(post.createdAt)}</time>`:""}</figcaption>
    ${post&&duetNote(post)?`<p>${esc(duetNote(post))}</p>`:""}
  </figure>`;
}
function duetTargets() {
  return [
    ...rowsOf("meet").filter(t=>t.status==="done").map(t=>({id:t.id,target:"meet:"+t.id,title:"约会 · "+t.title+" · "+t.slot.day})),
    ...littleItems().filter(i=>i.done).map(i=>({id:i.done.id,target:"little:"+i.key,title:"小事 · "+i.title+" · "+i.done.day}))
  ];
}
function duetLinks(target) {
  const links=rowsOf("pairlink").filter(r=>r.target===target);
  if (!links.length) return "";
  return `<div class="duet-back">${links.map(r=>doBtn("openDuet",dayLabel(r.day)+"的合拍","images","link",r.day)).join("")}</div>`;
}
function duetConnections(day) {
  const links=rowsOf("pairlink").filter(r=>r.day===day);
  if (!links.length) return "";
  const targets=duetTargets();
  return `<div class="duet-related">${links.map(r=>{
    const title=targets.find(t=>t.target===r.target)?.title;
    if (!title) return "";
    const [kind,key]=r.target.split(":");
    return `<div>${doBtn(kind==="meet"?"openDate":"openLittle",title,kind==="meet"?"ticket":"book-heart","link",key)}
      ${isMe(r)?doBtn("unlinkDuet","取消关联","unlink","icon",r.id):""}</div>`;
  }).join("")}</div>`;
}
function duetWindow(day,pair) {
  const today=day===todayKey(),full=pair.length===2;
  const subject=pair[0]?.subject||state.together.subject;
  const mine=pair.some(isMe);
  const hint=full?"两张都到了":!today?"当天只有一张可用照片":mine?"你的照片已发布，等另一半来合拍":pair.length?"另一半拍好了，轮到你啦":"每天一人一张，北京时间零点换题";
  return `<section class="duet-sheet" id="duetSheet">
    <header><div><span>${today?"今日主题":"那天的主题"}</span><h2>${esc(subject)}</h2></div>
      <time datetime="${day}">${duetDate(day)}</time></header>
    <div class="duet-frames">${Object.values(state.profiles).map((p,i)=>duetFrame(p,pair.find(r=>r.author===p.id),!i,today)).join("")}</div>
    <div class="duet-status" role="status"><span>${icon(full?"circle-check":"aperture")}${hint}</span><b>${pair.length} / 2</b></div>
    <div class="duet-controls">
      ${full?doBtn("savePhoto","制作合照","image-down","primary",day)+doBtn("linkDuet","关联回忆","link","outline",day):
        today&&!mine?doBtn("challenge","拍照或选照片","camera","primary"):goPage("album","查看相册","outline","images")}
      ${!today?doBtn("openDuet","回到今天","calendar-days","outline",todayKey()):""}
    </div>
    ${full?duetConnections(day):""}
  </section>`;
}
function photoPage() {
  const today=todayKey(),pairs=Object.groupBy(state.together.photos,p=>p.day);
  const day=duetDay&&pairs[duetDay]?duetDay:today;
  const days=Object.keys(pairs).sort().reverse();
  const months=[...new Set([today,...days].map(d=>d.slice(0,7)))];
  const month=months.includes(duetMonth)?duetMonth:day.slice(0,7);
  const dates=days.filter(d=>d.startsWith(month));
  return `<div class="duet-page">
    <div class="duet-title"><h1>每日合拍</h1><span>${icon("images")}一起拍了 <b>${days.filter(d=>pairs[d].length===2).length}</b> 天</span></div>
    <div class="duet-desk">${duetWindow(day,pairs[day]||[])}
      <aside class="duet-history">
        <div><h2>翻翻那天</h2><select id="duetMonth" aria-label="回看月份">${months.map(m=>`<option value="${m}" ${m===month?"selected":""}>${m.slice(0,4)} 年 ${Number(m.slice(5))} 月</option>`).join("")}</select></div>
        <div class="duet-roll">${dates.map(d=>`<button type="button" data-do="openDuet" data-value="${d}" aria-pressed="${day===d}">
          <span>${Object.keys(state.profiles).map(id=>{
            const entry=pairs[d].find(r=>r.author===id);
            return entry?`<img alt="" loading="lazy" src="/api/photos/${entry.id}">`:`<i>${icon("camera")}</i>`;
          }).join("")}</span><b>${esc(pairs[d][0].subject)}</b>
          <time>${d===today?"今天":dayLabel(d)} · ${pairs[d].length===2?"已合拍":"单张"}</time></button>`).join("")}</div>
        ${dates.length?"":`<section class="duet-empty"><b>一人一张，拼成一页</b><p>两张都到齐后，可以调整取景和版式，把合照下载到自己的设备。</p></section>`}
      </aside>
    </div></div>`;
}
function mountDuet() {
  $("duetMonth").onchange=event=>{
    duetMonth=event.target.value;
    renderBook();
    enterPage([document.querySelector(".duet-roll")],5);
  };
  const shots=Array.from($("duetSheet").querySelectorAll("[data-photo]"));
  if (!journalUI.newPage&&motionEnabled()) {
    for (const shot of shots) {
      if (!lastDuet.includes(shot.dataset.photo)) shot.animate([
        {opacity:.25,transform:"translateY(-8px) rotate(-2deg)"},
        {opacity:1,transform:"translateY(0) rotate(0)"}
      ],{duration:300,easing:paperEase});
    }
  }
  lastDuet=shots.map(shot=>shot.dataset.photo);
  for (const img of $("duetSheet").querySelectorAll("img")) {
    img.onerror=()=>{
      if (!img.isConnected) return;
      $("duetSheet").querySelector(".duet-status span").textContent="照片加载失败，请刷新后再试。";
      const save=$("duetSheet").querySelector('[data-do="savePhoto"]');
      if (save) save.disabled=true;
    };
    if (img.complete&&!img.naturalWidth) img.onerror();
  }
}
function openDuet(day) {
  duetMonth=day===todayKey()?"":day.slice(0,7);
  duetDay=day===todayKey()?"":day;
  if (tab!=="photo") return navigate("photo");
  renderBook();
  window.scrollTo({top:0,behavior:motionEnabled()?"smooth":"instant"});
  enterPage([$("duetSheet")],10);
}
function linkDuet(day) {
  const photos=duetPair(day).map(r=>r.id);
  const attached=rowsOf("pairlink").filter(r=>r.day===day).map(r=>r.target);
  const options=duetTargets().filter(t=>!attached.includes(t.target)).map(t=>[t.id,t.title]);
  if (!options.length) {
    openEditor("关联回忆",`<p>${attached.length?"这天的合拍已关联所有完成的项目。":"完成一件小事或一次约会后，就能把合拍放进去。"}</p>`+
      goPage("hundred","去看百件事","link","book-heart")+goPage("dates","查看约会票","link","ticket"));
    return;
  }
  openEditor("关联回忆",selectBox("id","选一件已完成的事",options)+
    `<p class="sub">两张照片仍保存在原来的日常中，不会重复占用容量。</p>`,"确认关联",async data=>{
      await saveTogether("pairlink",{action:"add",day,photos,id:data.id});
      toast("已关联，可以从那次回忆打开合拍。");
    });
}
function uploadChallenge() {
  const day=todayKey(),subject=state.together.subject;
  let image;
  openEditor("今天的照片",`<label class="duet-picker" for="duetFile">
    <img id="duetPreview" alt="准备发布的照片" hidden>
    <span>${icon("camera")}<span id="duetPickLabel">从相册选择或拍照</span></span></label>
    <input type="file" id="duetFile" name="image" accept="image/jpeg,image/png,image/webp" class="visually-hidden">
    <label>${esc(subject)}<textarea name="content" placeholder="想对另一半说点什么？（选填）" maxlength="400"></textarea></label>
    <p class="sub">每天限一张，同时记入日常。发布后不能自行删除。</p>`,"发布到日常",async data=>{
      if (!image) throw new Error("请先选好照片，等预览出现后再发布。");
      await change("dailies","POST",{challenge:day,content:"合拍 · "+subject+"\n"+data.content.trim(),image});
      toast("已收进今天的合拍。");
    });
  $("modal").dataset.kind="duet";
  const file=$("duetFile"),preview=$("duetPreview");
  $("save").disabled=true;
  file.onchange=async()=>{
    const selected=file.files[0];
    if (!selected) return;
    image=null;
    preview.hidden=true;
    $("save").disabled=true;
    $("modalError").textContent="";
    $("duetPickLabel").textContent="正在准备预览…";
    try {
      const result=await prepareImage(selected,1280);
      if (!file.isConnected||file.files[0]!==selected) return;
      if (!result) throw new Error("照片为空，请重新选择。");
      if (previewURL) URL.revokeObjectURL(previewURL);
      preview.src=previewURL=URL.createObjectURL(selected);
      await preview.decode();
      if (!file.isConnected||file.files[0]!==selected) return;
      image=result;
      preview.hidden=false;
      $("save").disabled=false;
      $("duetPickLabel").textContent="换一张";
    } catch (error) {
      if (!file.isConnected||file.files[0]!==selected) return;
      $("modalError").textContent=error.message;
      $("duetPickLabel").textContent="重新选择";
      file.value="";
    }
  };
  file.click();
}
extraPages.photo=photoPage;
Object.assign(extraActions,{
  openDuet,linkDuet,challenge:uploadChallenge,savePhoto:previewDuet,
  unlinkDuet:id=>{
    if (confirm("只取消这次关联？原照片和回忆都会保留。")) return saveTogether("pairlink",{action:"remove",id});
  }
});
// Draw the preview and the downloaded PNG on the same canvas. Hidden fields
// are omitted from the pixels, including the date in the filename.
function duetCrop(width,height,zoom=100,x=50,y=50) {
  const size=Math.min(width,height)*100/Math.max(100,Math.min(250,zoom));
  return [(width-size)*x/100,(height-size)*y/100,size,size];
}
function drawDuet(canvas,frames,options) {
  const vertical=options.layout==="strip",side=vertical?960:660;
  const gap=24,pad=52,top=options.text?148:pad;
  const slot=side+(options.names?84:0);
  const width=canvas.width=pad*2+(vertical?side:side*2+gap);
  const height=canvas.height=top+(vertical?slot*2+gap:slot)+(options.date?106:pad);
  const ctx=canvas.getContext("2d"),style=getComputedStyle(document.body);
  const stock={cream:["#fff5df","#483228","#a85633"],night:["#19283d","#fff4df","#edd39e"]}[options.paper];
  ctx.fillStyle=stock?.[0]||style.getPropertyValue("--bg");
  ctx.fillRect(0,0,width,height);
  ctx.textAlign="center";
  ctx.fillStyle=stock?.[1]||style.getPropertyValue("--ink");
  if (options.text) {
    ctx.font="bold 57px serif";
    ctx.fillText(options.heading?.trim()||frames[0].subject,width/2,98,width-pad*2);
  }
  for (const [i,frame] of frames.entries()) {
    const x=pad+(vertical?0:i*(side+gap)),y=top+(vertical?i*(slot+gap):0);
    const img=frame.img,id=frame.order;
    const crop=duetCrop(img.naturalWidth,img.naturalHeight,options["zoom"+id],options["x"+id],options["y"+id]);
    ctx.drawImage(img,...crop,x,y,side,side);
    if (options.names) {
      ctx.font="38px sans-serif";
      ctx.fillText(frame.name,x+side/2,y+side+60,side-18);
    }
  }
  if (options.date) {
    ctx.font="italic 36px Georgia,serif";
    ctx.fillStyle=stock?.[2]||style.getPropertyValue("--accent");
    ctx.fillText(duetDate(frames[0].day),width/2,height-47);
  }
}

function previewDuet(day) {
  const pair=duetPair(day),frames=Object.values(state.profiles).map(p=>pair.find(r=>r.author===p.id));
  const missing="合拍照片暂不可用，请关闭预览并刷新后再试。";
  if (frames.length!==2||frames.some(p=>!p||!duetPost(p.id))) throw new Error(missing);
  const choices=[["names","昵称"],["date","日期"],["text","主题文字"]];
  let ready=false;
  openEditor("制作合照",`<div class="duet-proof"><canvas id="duetCanvas" hidden aria-label="合照预览"></canvas>
    <p id="duetLoading" role="status">正在读取两张照片…</p></div>
    <div class="duet-layout"><label><input type="radio" name="layout" value="wide" checked>横向并排</label>
      <label><input type="radio" name="layout" value="strip">竖向相纸</label></div>
    <div class="duet-fields">${choices.map(([name,label])=>`<label><input type="checkbox" name="${name}" checked>${label}</label>`).join("")}</div>
    <div class="duet-paper">
      ${selectBox("paper","相纸",[["auto","跟随主题"],["cream","暖白相纸"],["night","午夜蓝"]],"auto")}
      <button type="button" id="swapFrames" class="outline" aria-pressed="false">${icon("repeat")}交换位置</button>
    </div>
    ${inputBox("heading","合照标题","text",frames[0].subject,"maxlength=32")}
    <section class="crop-controls"><div class="crop-tabs">${frames.map((f,i)=>`<button type="button" aria-pressed="${!i}" data-crop="${i}">${nameOf(f.author)}</button>`).join("")}
      <button type="button" class="link" id="restoreCrop">重置取景</button></div>
      ${frames.map((f,i)=>`<div class="crop-pad" data-frame="${i}" ${i?"hidden":""}>${[["zoom","放大",100,250,100],["x","左右",0,100,50],["y","上下",0,100,50]].map(([key,title,min,max,value])=>`<label>${title}<input type="range" name="${key}${i}" min="${min}" max="${max}" value="${value}"><output>${value}%</output></label>`).join("")}</div>`).join("")}
      <p class="sub">放大后可以上下左右取景。合照在本机生成，不会再次上传。</p>
    </section>`,"下载合照",async data=>{
      if (!ready) throw new Error(missing);
      const latest=await api("state");
      if (!canvas.isConnected||!$("modal").open) return;
      if (!latest.space||!frames.every(f=>duetPair(day,latest).some(r=>r.id===f.id))) {
        canvas.hidden=true;
        ready=false;
        throw new Error(missing);
      }
      drawDuet(canvas,loaded,data);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if (!blob) throw new Error("无法生成图片，请重新打开预览。");
      if (!canvas.isConnected||!$("modal").open) return;
      const link=document.createElement("a");
      link.download=data.date?"合拍-"+day+".png":"合拍.png";
      link.href=URL.createObjectURL(blob);
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    });
  $("modal").dataset.kind="duet";
  const canvas=$("duetCanvas"),loading=$("duetLoading");
  const loaded=frames.map((p,order)=>{
    const img=new Image();
    img.src=duetPost(p.id).image;
    return {...p,img,order,name:state.profiles[p.author].name};
  });
  const renderProof=()=>{
    if (ready) drawDuet(canvas,loaded,Object.fromEntries(new FormData($("editor"))));
  };
  $("save").disabled=true;
  let active=0;
  const tabs=[...$("fields").querySelectorAll("[data-crop]")];
  const pads=[...$("fields").querySelectorAll("[data-frame]")];
  for (const button of tabs) button.onclick=()=>{
    active=Number(button.dataset.crop);
    for (const tab of tabs) tab.setAttribute("aria-pressed",String(tab===button));
    pads.forEach((pad,i)=>pad.hidden=i!==active);
  };
  $("restoreCrop").onclick=()=>{
    for (const input of pads[active].querySelectorAll("input")) {
      input.value=input.defaultValue;
      input.nextElementSibling.textContent=input.value+"%";
    }
    renderProof();
  };
  $("swapFrames").onclick=()=>{
    loaded.reverse();
    $("swapFrames").setAttribute("aria-pressed",String(loaded[0].order===1));
    const parent=tabs[0].parentElement;
    for (const frame of loaded) parent.insertBefore(tabs[frame.order],$("restoreCrop"));
    renderProof();
  };
  for (const field of $("fields").querySelectorAll("input,select")) field.oninput=()=>{
    if (field.type==="range") field.nextElementSibling.textContent=field.value+"%";
    $("editor").elements.heading.closest("label").hidden=!$("editor").elements.text.checked;
    renderProof();
  };
  Promise.all(loaded.map(frame=>frame.img.decode())).then(()=>{
    if (!canvas.isConnected||!$("modal").open) return;
    ready=true;
    renderProof();
    loading.hidden=true;
    canvas.hidden=false;
    $("save").disabled=false;
    enterPage([canvas],4);
  }).catch(()=>{
    if (!canvas.isConnected) return;
    ready=false;
    loading.textContent=missing;
  });
}
