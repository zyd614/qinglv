"use strict";
let channel=null,readTimer,marking=false;
function unreadMail() {
  return state?.messages?.filter(m=>m.author!==state.user.id&&m.seen===0).length||0;
}
function updateSignals() {
  const total=unreadMail();
  const badge=$("mailBadge");
  badge.hidden=!total;
  badge.textContent=total>99?"99+":total;
  $("mailJump").setAttribute("aria-label",total?`信箱，${total} 条未读`:"信箱");
  for (const el of document.querySelectorAll("[data-presence]")) {
    el.dataset.presence=channel?.online?"online":"away";
    el.textContent=!channel?.ready?(navigator.onLine?"连接中":"网络已断开"):channel.online?"在线":"暂离";
  }
  const jump=$("unreadJump");
  if (jump) {
    jump.hidden=!total;
    jump.textContent=total+" 条未读";
  }
}
function stopChannel() {
  const link=channel;
  if (!link) return;
  channel=null;
  link.abort.abort();
  fetch("/api/live",{method:"POST",headers:link.headers,keepalive:true,
    body:JSON.stringify({tab:link.id,leave:true})}).catch(()=>{});
  updateSignals();
}
function connectChannel() {
  if (!state?.space || document.hidden || !navigator.onLine) return stopChannel();
  const key=state.space.id+"/"+state.user.id+"/"+state.user.appearance.visible;
  if (channel?.key===key) return;
  stopChannel();
  const id=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(18)),n=>n.toString(16).padStart(2,"0")).join("");
  channel={key,id,headers:{"Content-Type":"application/json",
    "X-Encounter-Space":state.space.id,"X-Encounter-User":state.user.id},abort:new AbortController()};
  listenForUpdates(channel);
}
async function listenForUpdates(link) {
  let backoff=1000;
  while (channel===link) {
    try {
      const res=await fetch("/api/live",{method:"POST",headers:link.headers,signal:link.abort.signal,
        body:JSON.stringify({tab:link.id,cursor:link.cursor,online:link.online})});
      if (channel!==link) break;
      if ([401,412].includes(res.status)) return signOut();
      if (!res.ok) throw new Error("连接暂不可用");
      const event=await res.json();
      if (channel!==link) break;
      const sync=!link.ready || link.cursor!==event.cursor;
      link.ready=true;
      link.online=event.online;
      updateSignals();
      if (sync) {
        const latest=state.messages[0]?.id;
        await refresh();
        if (channel!==link) break;
        const note=state.messages[0];
        if (link.cursor && tab!=="messages" && note && !isMe(note) && note.id!==latest && note.seen===0)
          toast(partner().name+" 发来了新消息");
      }
      link.cursor=event.cursor;
      backoff=1000;
    } catch {
      if (channel!==link) break;
      link.ready=link.online=false;
      updateSignals();
      await new Promise(done=>setTimeout(done,backoff));
      backoff=Math.min(15000,backoff*2);
    }
  }
}
function syncMail(next) {
  // Keep the actual composer node, selection, IME and search field intact.
  const pane=$("conversation");
  const pinned=pane.scrollHeight-pane.scrollTop-pane.clientHeight<55;
  const previous=pane.scrollTop;
  state=next;
  version++;
  renderJournalContent(conversation(),false,pane);
  refreshMailExtras();
  $("mailTotal").textContent=state.messages.length;
  const other=partner();
  $("penpalName").textContent=other.name;
  $("penpalMood").textContent=other.mood?" · "+other.mood:"";
  document.querySelector(".mail-sidebar .prompt").outerHTML=promptCard();
  icons();
  pane.scrollTop=pinned?pane.scrollHeight:previous;
  updateSignals();
  checkReadSoon();
}
function checkReadSoon() {
  clearTimeout(readTimer);
  if (state?.space && tab==="messages") readTimer=setTimeout(checkVisibleNotes,320);
}
async function checkVisibleNotes() {
  const pane=$("conversation");
  if (marking || !pane || !state?.space || document.hidden || $("modal").open || $("viewer").open || tab!=="messages") return;
  const bounds=pane.getBoundingClientRect();
  const ids=[];
  for (const el of pane.querySelectorAll("[data-unread]")) {
    const box=el.getBoundingClientRect();
    const height=Math.min(innerHeight,box.bottom,bounds.bottom)-Math.max(0,box.top,bounds.top);
    if (height>=Math.min(box.height*.6,bounds.height*.6) && height>0) ids.push(el.dataset.note);
    if (ids.length===50) break;
  }
  if (!ids.length) return;
  marking=true;
  let delay=450;
  try {
    const space=state.space.id,user=state.user.id;
    const receipt=await api("messages/read","POST",{ids});
    if (state?.space?.id!==space||state.user.id!==user) return;
    for (const note of state.messages) if (receipt.ids.includes(note.id)) note.seen=receipt.seen;
    for (const el of pane.querySelectorAll("[data-unread]")) if (ids.includes(el.dataset.note)) delete el.dataset.unread;
    updateSignals();
    if (receipt.ids.length!==ids.length) await refresh();
  } catch { delay=5000; }
  finally {
    marking=false;
    clearTimeout(readTimer);
    readTimer=setTimeout(checkVisibleNotes,delay);
  }
}
function jumpUnread() {
  const id=state.messages.filter(m=>!isMe(m)&&m.seen===0).at(-1)?.id;
  clearMailFilter();
  if (tab==="messages") renderBook();
  else navigate("messages");
  if (id) document.querySelector('[data-note="'+id+'"]')?.scrollIntoView({block:"center"});
  checkReadSoon();
}
extraActions.jumpUnread=jumpUnread;
document.getElementById("mailJump").onclick=jumpUnread;
document.addEventListener("scroll",event=>{
  if (event.target.id==="conversation"||event.target===document) checkReadSoon();
},true);
document.addEventListener("visibilitychange",()=>{ connectChannel();checkReadSoon(); });
window.addEventListener("pagehide",stopChannel);
window.addEventListener("pageshow",connectChannel);
window.addEventListener("online",connectChannel);
window.addEventListener("offline",stopChannel);
window.addEventListener("resize",checkReadSoon);
for (const dialog of document.querySelectorAll("dialog")) dialog.addEventListener("close",()=>{
  checkReadSoon();
  if (state?.space&&!document.hidden) refresh().catch(()=>{});
});
