"use strict";
function voiceButton(note) {
  return `<button type="button" class="voice-play" data-listen="${esc(note.voice)}">
    ${icon("circle-play")}<span>${esc(note.content)}</span>${icon("audio-lines")}</button>`;
}
document.addEventListener("click",event=>{
  const button=event.target.closest("[data-listen]");
  if (!button) return;
  openEditor("语音留言",`<audio class="voice-player" controls preload="none" src="${esc(button.dataset.listen)}"></audio>`);
  const audio=document.querySelector("#fields audio");
  audio.play().catch(()=>{});
  $("modal").addEventListener("close",()=>{audio.pause();audio.removeAttribute("src");audio.load();},{once:true});
});
function recordVoice() {
  if (mailDraft.photo||mailDraft.sending) return toast("请先发送或移除待发图片，再录语音。");
  const replyTo=mailDraft.replyTo;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
    return openEditor("语音留言","<p>此浏览器无法录音。请使用支持录音的浏览器，在安全连接下打开相遇。</p>");
  const mimeType=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(m=>MediaRecorder.isTypeSupported(m));
  if (!mimeType) return openEditor("语音留言","<p>当前设备没有可用的录音格式。</p>");
  let stream,recorder,start,interval,timeout,clip,localURL,seconds,active=true;
  openEditor("录一条语音",`${replyTo?`<p class="sub">将引用所选留言回复。</p>`:""}<div class="voice-studio">
    <button type="button" id="micAction" aria-label="开始录音">${icon("mic")}</button>
    <b id="recordClock">00:00</b><p id="micTip">点击麦克风开始，最长 60 秒</p>
    <audio class="voice-player" id="voicePreview" controls hidden></audio>
    <p class="sub">录音先保存在当前页面。试听后点击发送，或关闭窗口丢弃。</p>
    </div>`,"发送语音",async()=>{
      if (!clip) throw new Error("请先完成录音。");
      preview.pause();
      mic.disabled=true;
      try {
        const voice=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result);
          reader.onerror=()=>reject(new Error("读取录音失败。"));
          reader.readAsDataURL(clip);
        });
        if (!active) return;
        const result=await api("messages","POST",{voice,seconds,replyTo});
        mailDraft.replyTo=null;
        clearMailFilter();
        render(result);
        toast("语音已送达。");
      } finally {mic.disabled=false;}
    });
  const modal=$("modal"),mic=$("micAction"),preview=$("voicePreview"),tip=$("micTip"),save=$("save");
  save.hidden=true;
  const stopTracks=()=>{stream?.getTracks().forEach(t=>t.stop());stream=null;};
  const free=()=>{
    clearTimeout(timeout);clearInterval(interval);
    stopTracks();
    preview.pause();
    if (localURL) URL.revokeObjectURL(localURL);
    localURL=null;
  };
  const cancel=()=>{
    active=false;
    if (recorder?.state==="recording") recorder.stop();
    free();
    window.removeEventListener("pagehide",cancel);
    document.removeEventListener("visibilitychange",visibility);
  };
  const stop=()=>{
    if(recorder?.state!=="recording") return;
    seconds=Math.max(1,Math.min(60,Math.round((performance.now()-start)/1000)));
    clearInterval(interval);clearTimeout(timeout);
    mic.disabled=true;
    recorder.stop();
    stopTracks();
  };
  const visibility=()=>{if (document.hidden) stop();};
  modal.addEventListener("close",cancel,{once:true});
  window.addEventListener("pagehide",cancel,{once:true});
  document.addEventListener("visibilitychange",visibility);
  mic.onclick=async()=>{
    if (recorder?.state==="recording") return stop();
    free();
    save.hidden=preview.hidden=true;
    clip=null;
    mic.disabled=true;
    tip.textContent="等待麦克风授权…";
    $("modalError").textContent="";
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
      if (!active||!modal.open||document.hidden) {
        stopTracks();
        if (active) tip.textContent="页面已切到后台，请回到这里重新录音。";
        return;
      }
      const parts=[];
      recorder=new MediaRecorder(stream,{mimeType,audioBitsPerSecond:64000});
      recorder.ondataavailable=e=>{if(e.data.size) parts.push(e.data);};
      recorder.onstop=()=>{
        free();
        if (!active) return;
        mic.disabled=false;
        mic.classList.remove("recording");
        mic.innerHTML=icon("mic");
        mic.setAttribute("aria-label","重新录音");
        icons();
        const blob=new Blob(parts,{type:mimeType.split(";")[0]});
        if (!seconds||blob.size<128||blob.size>1048576) {
          tip.textContent="录音为空或超过 1 MiB，请重新录一段。";
          return;
        }
        clip=blob;
        preview.src=localURL=URL.createObjectURL(clip);
        save.hidden=preview.hidden=false;
        tip.textContent=`录好了 ${seconds} 秒 · 点击麦克风可重录`;
        $("recordClock").textContent=seconds===60?"01:00":"00:"+pad(seconds);
      };
      recorder.start();
      start=performance.now();seconds=0;
      mic.classList.add("recording");
      mic.innerHTML=icon("square");icons();
      mic.setAttribute("aria-label","停止录音");
      tip.textContent="正在录音，轻点停止";
      $("recordClock").textContent="00:00";
      interval=setInterval(()=>{$("recordClock").textContent="00:"+pad(Math.min(59,Math.floor((performance.now()-start)/1000)));},250);
      timeout=setTimeout(stop,60000);
    } catch {
      free();
      if (active) tip.textContent="没有获得麦克风权限或录音设备不可用，请检查后重试。";
    } finally {mic.disabled=false;}
  };
}
extraActions.voice=recordVoice;
