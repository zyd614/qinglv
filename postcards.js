"use strict";

// Composing, previewing and downloading a card all happen in this browser.
function createPostcard(t) {
  const items=tripRoll([t]),names=state.user.name+" & "+partner().name;
  const layouts=[["air","航空邮戳"],["print","城市画报"]];
  if (items.length>=2) layouts.push(["film","胶片拼贴"]);
  const sources=items.length?items.map(p=>p.image):["/seaside.svg"];
  openEditor("城市纪念明信片",`<canvas id="travelPostcard" width="1500" height="1040" role="img" aria-label="${esc(t.title)}明信片预览"></canvas>
    <div class="postcard-options">${selectBox("layout","版式",layouts)}
      ${inputBox("greeting","一句话（选填）","text","","maxlength=32 placeholder=想把这一天寄给你")}</div>
    ${items.length>1?`<details><summary>更换主图 · ${items.length} 张可选</summary>${selectionGrid(items,true,items[0].id)}</details>`:""}
    <label class="consent-check"><input type="checkbox" id="cardNames">印上双方昵称</label>
    ${t.note?'<label class="consent-check"><input type="checkbox" id="cardNote">用足迹回忆摘要替换一句话</label>':""}
    <p class="sub">含地点、日期和${items.length?"所选照片":"海边插画"}，仅在本机生成。请预览后保存。</p>`,
    "保存 PNG",()=>{
      if (!ready||tripById(t.id)?.rev!==t.rev) throw new Error("足迹或图片发生变化，请重新打开预览。");
      const a=document.createElement("a");
      a.download=`相遇-${t.title.replace(/[\\/:*?"<>|]/g,"").slice(0,18)}-${t.day}.png`;
      a.href=canvas.toDataURL("image/png");
      a.click();
    });
  $("modal").dataset.kind="postcard";
  const canvas=$("travelPostcard"),form=$("editor").elements;
  const images=new Map();
  let generation=0,ready=false;
  function loadArt(src) {
    if (!images.has(src)) {
      const img=new Image();
      img.src=src;
      images.set(src,img.decode().then(()=>img));
    }
    return images.get(src);
  }
  async function preview() {
    const version=++generation,layout=form.layout.value;
    const first=Math.max(0,items.findIndex(p=>p.id===form.picked?.value));
    const note=$("cardNote")?.checked;
    form.greeting.disabled=!!note;
    const caption=(note?t.note:form.greeting.value.trim())||"想把这一天寄给你";
    const signature=$("cardNames").checked?names:"";
    ready=false;
    $("save").disabled=true;
    $("modalError").textContent="";
    try {
      const count=layout==="film"?Math.min(3,sources.length):1;
      const pictures=await Promise.all(Array.from({length:count},(_,i)=>loadArt(sources[(first+i)%sources.length])));
      if (!canvas.isConnected||version!==generation) return;
      drawPostcard(canvas,t,layout,pictures,caption,signature);
      ready=true;
    } catch {
      if (canvas.isConnected&&version===generation) $("modalError").textContent="照片加载失败，请更换主图或重新打开预览。";
    } finally {
      if (canvas.isConnected&&version===generation) $("save").disabled=!ready;
    }
  }
  $("fields").addEventListener("input",preview);
  $("modal").addEventListener("close",()=>{
    generation++;
    $("fields").removeEventListener("input",preview);
    $("save").disabled=false;
  },{once:true});
  preview();
}

function drawPostcard(canvas,t,layout,pictures,caption,signature) {
  const ctx=canvas.getContext("2d"),date=t.day.replaceAll("-"," . ");
  const paper="#fcf7e9",ink="#173b45",red="#a23e30";
  function text(value,x,y,max,css,color,align="left") {
    ctx.fillStyle=color;
    ctx.font=css;
    ctx.textAlign=align;
    const chars=Array.from(value.replace(/\s+/g," "));
    if (ctx.measureText(chars.join("")).width>max) {
      while (chars.length&&ctx.measureText(chars.join("")+"…").width>max) chars.pop();
      chars.push("…");
    }
    ctx.fillText(chars.join(""),x,y);
  }
  function photo(img,x,y,w,h) {
    const k=Math.max(w/img.naturalWidth,h/img.naturalHeight);
    const sw=w/k,sh=h/k;
    ctx.drawImage(img,(img.naturalWidth-sw)/2,(img.naturalHeight-sh)/2,sw,sh,x,y,w,h);
  }
  function stamp(x,y,color) {
    ctx.save();
    ctx.translate(x,y);ctx.rotate(-.19);
    ctx.strokeStyle=color;ctx.lineWidth=4;
    for (const r of [111,100]) {
      ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();
    }
    for (const line of [-20,0,20]) {
      ctx.beginPath();ctx.moveTo(-202,line);
      ctx.bezierCurveTo(-170,line-20,-144,line+22,-103,line);ctx.stroke();
    }
    text("XIANGYU",0,-44,150,"bold 23px Georgia",color,"center");
    text("旅  行",0,16,172,"bold 46px serif",color,"center");
    text(t.day.replaceAll("-","."),0,58,154,"bold 21px monospace",color,"center");
    ctx.restore();
  }
  ctx.fillStyle=paper;ctx.fillRect(0,0,1500,1040);
  if (layout==="air") {
    for (let i=-20;i<1530;i+=66) {
      ctx.fillStyle=(i+20)%132===0?red:ink;
      for (const y of [0,1025]) {
        ctx.beginPath();ctx.moveTo(i,y);ctx.lineTo(i+36,y);ctx.lineTo(i+24,y+15);ctx.lineTo(i-12,y+15);ctx.fill();
      }
    }
    photo(pictures[0],44,54,1412,640);
    text("PAR AVION     /     "+date,62,759,900,"bold 27px monospace",red);
    text(t.title,60,856,970,"bold 82px serif",ink);
    text(caption,63,919,1030,"36px KaiTi, serif",ink);
    text(signature,63,978,1010,"27px sans-serif",red);
    stamp(1300,838,red);
  } else if (layout==="print") {
    photo(pictures[0],35,35,1430,970);
    const fade=ctx.createLinearGradient(0,440,0,1005);
    fade.addColorStop(0,"#0a222900");fade.addColorStop(1,"#0a2229c9");
    ctx.fillStyle=fade;ctx.fillRect(35,440,1430,565);
    text(date,93,708,680,"34px Georgia",paper);
    text(t.title,88,844,1260,"bold 120px serif",paper);
    text(caption,94,934,810,"37px KaiTi, serif",paper);
    text(signature,1395,934,450,"30px sans-serif",paper,"right");
    ctx.fillStyle=paper;ctx.fillRect(1160,70,264,260);
    stamp(1294,202,red);
  } else {
    ctx.fillStyle="#1d2423";ctx.fillRect(0,0,1500,1040);
    ctx.fillStyle="#ddd2b5";
    for (let x=38;x<1480;x+=56) for (const y of [33,762]) ctx.fillRect(x,y,30,20);
    const w=(1440-(pictures.length-1)*18)/pictures.length;
    pictures.forEach((img,i)=>{
      const x=30+i*(w+18);
      photo(img,x,83,w,610);
      text("▶  0"+(i+1)+"    XIANGYU  35",x,735,w,"bold 21px monospace","#e7a755");
    });
    text(t.title,54,898,680,"bold 76px serif",paper);
    text(caption,56,978,950,"34px KaiTi, serif",paper);
    text(date,1440,892,630,"38px Georgia","#e7a755","right");
    text(signature,1440,977,415,"28px sans-serif",paper,"right");
  }
}
