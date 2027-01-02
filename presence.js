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
  for (const item of document.querySelectorAll("[data-together]")) {
    item.hidden=!channel?.online;
    item.textContent=channel?.online?"两个人都在":"";
  }
  for (const el of document.querySelectorAll("[data-shared-scene]")) {
    el.hidden=!(channel?.together&&channel.scene===tab&&state.user.appearance.visible);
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
  const scene=state.user.appearance.visible&&["room","companion"].includes(tab)?tab:"";
  const key=state.space.id+"/"+state.user.id+"/"+state.user.appearance.visible+"/"+scene;
  if (channel?.key===key) return;
  stopChannel();
  const id=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(18)),n=>n.toString(16).padStart(2,"0")).join("");
  channel={key,id,scene,headers:{"Content-Type":"application/json",
    "X-Encounter-Space":state.space.id,"X-Encounter-User":state.user.id},abort:new AbortController()};
  listenForUpdates(channel);
}
async function listenForUpdates(link) {
  let backoff=1000;
  while (channel===link) {
    try {
      const res=await fetch("/api/live",{method:"POST",headers:link.headers,signal:link.abort.signal,
        body:JSON.stringify({tab:link.id,cursor:link.cursor,online:link.online,scene:link.scene,together:link.together})});
      if (channel!==link) break;
      if ([401,412].includes(res.status)) return signOut();
      if (!res.ok) throw new Error("连接暂不可用");
      const event=await res.json();
      if (channel!==link) break;
      const sync=!link.ready || link.cursor!==event.cursor;
      link.ready=true;
      link.online=event.online;
      link.together=event.together;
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
  updateMailTools();
  updateInteractions();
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
  if (event.target.id==="conversation") updateMailTools();
  if (event.target.id==="conversation"||event.target===document) checkReadSoon();
},true);
document.addEventListener("visibilitychange",()=>{ connectChannel();checkReadSoon();if (!document.hidden) updateInteractions(); });
window.addEventListener("pagehide",stopChannel);
window.addEventListener("pageshow",connectChannel);
window.addEventListener("online",connectChannel);
window.addEventListener("offline",stopChannel);
window.addEventListener("resize",checkReadSoon);
for (const dialog of document.querySelectorAll("dialog")) dialog.addEventListener("close",()=>{
  checkReadSoon();
  if (state?.space&&!document.hidden) refresh().catch(()=>{});
});

// Build notifications exclusively from the signed-in member's filtered view.
// An answer sheet, gift contents and private notes never enter a banner.
const noticeKinds={
  housework:["room","完成了今天的家务"],homenote:["room","给小屋留了一张便签"],homereply:["room","回复了冰箱上的便签"],item:["room","给小屋添了新装饰"],
  kiss:["kiss","发来一份想念"],song:["songs","分享了一首歌"],songnote:["songs","写下了听后留言"],
  photobook:["album","新建了一本共同相册"],photocomment:["album","给照片留了评论"],
  littleidea:["hundred","添了一件想一起做的小事"],littledone:["hundred","完成了一件自定义小事"],
  littlewant:["hundred","标记了一件想一起做的小事"],littlenote:["hundred","写下了完成小事的感想"],
  dateidea:["datebox","添了一个约会点子"],ideavote:["datebox","标记了想去的约会点子"],
  checkin:["companion","写下了今天的打卡留言"],goodnight:["companion","留了一句晚安"],
  couponmemo:["redemptions","写下了兑换回忆"],hundred:["hundred","完成了一件小事"],
  giftreply:["gifts","回复了你的礼物"],moodreply:["moods","回应了你的心情"]
};
function interactionFeed() {
  const quiet=quietKeys(),rows=state.together.rows,incoming=[];
  const seen=new Set(rows.find(r=>r.kind==="noticed"&&isMe(r))?.ids||[]);
  const start=Date.parse(addDays(todayKey(),-6)+"T00:00:00+08:00");
  const answeredMoods=new Set(rows.filter(r=>r.kind==="moodreply").map(r=>r.entry));
  const completed=new Set(rows.filter(row=>row.kind==="hundred"||row.kind==="littledone")
    .map(row=>row.kind==="hundred"?String(row.index):row.item));
  const add=(row,key,body,target="",at=row.created)=>{
    if (isMe(row)||quiet.has(key)||!at||at<start) return;
    const id=row.id+":"+at;
    incoming.push({id,key,body,target,at,seen:seen.has(id)});
  };
  for (const row of rows) {
    if (row.kind==="kiss"&&row.reply&&isMe(row)) {
      add({...row,author:partner().id},"kiss","回应了你的想念",row.id,row.updated);
      continue;
    }
    const reply=(key,text,target=row.id,at=row.updated)=>add({...row,author:partner().id},key,text,target,at);
    if (row.kind==="meet") {
      if (needsDateReply(row)) reply("dates",row.rev>1?"提议了新的约会时间或地点":"发来约会邀请");
      else if (row.lastActor&&row.lastActor!==state.user.id) {
        const label={accept:"确认了约会，已同步到日历",pass:"答复了约会提议",cancel:"取消了约会",finish:"确认完成了约会，一起写回忆吧"}[row.lastAction];
        if (label) reply("dates",label);
      }
    }
    if (row.kind==="datechoice") {
      if (row.status==="waiting") add(row,"datebox","挑了几个约会点子，等你来选",row.id);
      if (row.status==="picked"&&isMe(row)) reply("datebox","选好了约会点子，去定时间吧");
    }
    if (row.kind==="focus"&&row.status==="waiting") add(row,"companion","邀请你一起陪伴计时",row.id);
    if (row.kind==="letter"&&waitingToOpen(row)) add(row,"letters","寄来的信到了，等你拆开",row.id,row.arriveAt);
    if (row.kind==="gift"&&!row.opened&&row.day<=todayKey())
      add(row,"gifts","送来的礼物可以拆开了",row.id,Math.max(row.created,Date.parse(row.day+"T00:00:00+08:00")));
    if (row.kind==="coupon") {
      if (row.status==="issued") add(row,"coupons","送来一张兑换券",row.id);
      if (row.status==="pending"&&isMe(row)) reply("coupons","申请兑换，等你确认兑现");
      if (row.status==="used") add(row,"redemptions","确认兑现了约定，可以写回忆了",row.id,row.usedAt||row.updated);
    }
    if (row.kind==="mood"&&row.mood&&(row.need||row.note)&&!answeredMoods.has(row.id))
      add(row,"moods","留了一张心情短笺",row.day,row.updated);
    if (row.kind==="moodreply"&&row.seen) continue;
    const entry=noticeKinds[row.kind];
    if (!entry||isMe(row)||row.kind==="kiss"&&row.reply) continue;
    if (row.kind==="littlewant"&&completed.has(row.item)) continue;
    let target=row.gift||row.ticket||row.idea||row.song||row.id;
    if (entry[0]==="hundred") target=row.kind==="hundred"?String(row.index):row.item||row.id;
    if (row.kind==="moodreply") target=row.day;
    add(row,...entry,target,["homenote","homereply","moodreply","littlenote"].includes(row.kind)?row.updated:row.created);
  }
  if (!quiet.has("surprise")) for (const row of rows) {
    if (row.kind==="surprise"&&!row.sealed) add(row,"inbox","送来一份惊喜",row.id,row.at);
    if (row.kind==="surprisereply") add(row,"inbox","回应了你的惊喜",row.parent);
  }
  for (const r of rows) {
    if (r.kind==="pairpage") {
      const key=r.format==="moment"?"events":"letters";
      if (!r.paired) add(r,key,"邀请你一起写一页",r.id);
      else if (!r.sealed) {
        const leaf=rows.find(i=>i.kind==="pairleaf"&&i.parent===r.id);
        if (leaf) add({author:partner().id,id:leaf.id},key,"你们的两页已揭晓",r.id,Math.max(r.at,leaf.created));
      }
    }
    if (r.kind==="gardenseed") add(r,"room","在花园里种下了一棵植物",r.id);
    if (r.kind==="gardenwater") add(r,"room","照料了你们的花园",r.id);
  }
  const radio=state.together.radio;
  if (radio.actor&&!music.joined&&roomIsPlaying())
    add({id:radio.actor,author:radio.actor,created:radio.changed},"songs","邀请你一起听歌",radio.song);
  for (const round of quizRounds().values()) {
    if (!round.other||(!round.author&&!round.revealed&&round.day!==todayKey())) continue;
    if (round.mine&&round.mine.created>=round.other.created) continue;
    add(round.other,"quiz",round.mine?"答完了默契挑战，一起看结果":round.author?"给你出了一道专属题":"已提交默契挑战，等你答题",round.key);
  }
  const pairs=new Set(),photosById=new Map(state.dailies.map(r=>[r.id,r]));
  for (const p of state.together.photos||[]) {
    pairs.add(p.id);
    const row=photosById.get(p.id);
    if (row) add(row,"photo","拍下了每日合拍",p.day,row.createdAt);
  }
  for (const row of state.dailies) if (!pairs.has(row.id)) add(row,"dailies","写了一篇日常",row.id,row.createdAt);
  for (const row of state.wishes) {
    add(row,"wishes","许下了新心愿",row.id,row.createdAt);
    for (const note of row.plan.comments||[]) add(note,"wishes","在心愿下留了言",row.id+"/"+note.id,note.at);
    if (row.completed) continue;
    const other=partner().id;
    if (row.plan.pickedAt?.[other]) add({id:row.id,author:other},"wishes","标记了想先做的心愿",row.id,row.plan.pickedAt[other]);
    for (const step of row.plan.steps||[]) {
      if (step.checkedBy&&step.checkedAt) add({id:step.id,author:step.checkedBy},"wishes","完成了一项准备步骤",row.id+"/step/"+step.id,step.checkedAt);
      else if (step.owner===state.user.id&&step.assignedAt) add(step,"wishes","请你负责一项准备步骤",row.id+"/step/"+step.id,step.assignedAt);
    }
  }
  return incoming.sort((a,b)=>b.at-a.at).slice(0,60);
}
let previousNotices,noticeTimeout,activeNotice;
function dismissInteraction() {
  clearTimeout(noticeTimeout);
  activeNotice=null;
  $("partnerAlert").hidden=true;
  $("partnerAlert").firstElementChild.replaceChildren();
}
function resetInteractions() {
  previousNotices=undefined;
  dismissInteraction();
  $("community").removeAttribute("data-count");
  $("community").setAttribute("aria-label","消息与空间管理");
}
function updateInteractions() {
  if (!state?.space) return;
  const feed=interactionFeed(),pending=feed.filter(r=>!r.seen);
  const bell=$("community");
  if (pending.length) bell.dataset.count=pending.length>9?"9+":String(pending.length);
  else bell.removeAttribute("data-count");
  bell.setAttribute("aria-label",pending.length?"消息与空间管理，"+pending.length+" 条未读互动":"消息与空间管理");
  if (activeNotice&&!pending.some(r=>r.id===activeNotice)) dismissInteraction();
  const arrival=pending.find(r=>!previousNotices?.has(r.id));
  if (document.hidden) return;
  const fresh=previousNotices!==undefined;
  previousNotices=new Set(feed.map(r=>r.id));
  if (!arrival||hasLiveDraft()||$("modal").open||$("viewer").open||tab==="inbox") return;
  const prefs=rowsOf("quietprefs").find(isMe);
  if (quietNow(prefs)) return;
  presentOnce(arrival.id,()=>{
    if (!state?.space||document.hidden||$("modal").open||$("viewer").open||tab==="inbox"||!interactionFeed().some(i=>i.id===arrival.id&&!i.seen)) return;
    if (prefs?.pulse&&fresh&&typeof navigator.vibrate==="function") navigator.vibrate(30);
    showInteraction(arrival,!fresh&&pending.length>1?pending.length:0);
  });
}
function showInteraction(arrival,count) {
  const bar=$("partnerAlert");
  activeNotice=arrival.id;
  clearTimeout(noticeTimeout);
  bar.hidden=false;
  const summary=count>1;
  bar.firstElementChild.innerHTML=avatar(partner())+`<span><b>${esc(partner().name)}</b><small>${esc(arrival.body)}</small></span>`;
  const button=bar.querySelector(".alert-open");
  button.textContent=summary?"查看 "+count+" 条":arrival.key==="quiz"?"去看看":"查看";
  button.dataset.value=summary?"all":arrival.id;
  if (motionEnabled()) bar.animate([{opacity:0,transform:"translate(-50%,-8px)"},{opacity:1,transform:"translate(-50%,0)"}],{duration:260,easing:paperEase});
  noticeTimeout=setTimeout(()=>{if (!bar.matches(":focus-within")) dismissInteraction();},7500);
}
function interactionList(limit=60) {
  const feed=interactionFeed(),n=feed.filter(r=>!r.seen).length;
  if (!feed.length) return "";
  const filtering=tab==="inbox"&&viewOptions.onlyUnread&&n;
  const entries=(filtering?feed.filter(r=>!r.seen):feed).slice(0,limit);
  return `<section class="activity-paper"><header><h2>两人的动态</h2>${n?doBtn("seenInteractions","全部已读","check-check","link"):"<small>近七天</small>"}</header>
    ${tab==="inbox"&&n?doBtn("filterUnread",filtering?"显示全部动态":"只看未读 · "+n,filtering?"list":"bell","link"):""}
    ${inboxRows("activity",entries,r=>`<button class="activity-line" type="button" data-do="readInteraction" data-value="${esc(r.id)}" data-new="${!r.seen}">
      <span>${icon(pageInfo[r.key][1])}</span><span><small>${nameOf(partner().id)} · ${time(r.at)}</small><b>${esc(r.body)}</b></span>${icon("chevron-right")}</button>`)}
    ${feed.length>limit?goPage("inbox","查看全部动态","link","arrow-right"):""}</section>`;
}
Object.assign(extraActions,{
  filterUnread:()=>{viewOptions.onlyUnread=!viewOptions.onlyUnread;renderBook();},
  dismissInteraction,
  seenInteractions:async()=>{
    const ids=interactionFeed().filter(r=>!r.seen).map(r=>r.id);
    if ($("modal").open) $("modal").close();
    if (ids.length) await saveTogether("noticed",{ids});
  },
  readInteraction:async id=>{
    const item=interactionFeed().find(r=>r.id===id);
    dismissInteraction();
    if (!item) return navigate("inbox");
    const user=state.user.id,space=state.space.id;
    if ($("modal").open) $("modal").close();
    if (!item.seen) await saveTogether("noticed",{ids:[id]});
    if (user!==state?.user.id||space!==state?.space?.id) return;
    const {key,target}=item;
    if (tab==="inbox"&&key!=="inbox") rememberNoticePosition(id);
    if (key==="inbox") return showReveal(target);
    if ((key==="letters"||key==="events")&&pairedById(target)) {
      noticeReturn=null;
      return showPairPage(target);
    }
    if (key==="quiz") quizView.focus=target;
    if (key==="kiss") Object.assign(kissView,{filter:"all",target,limit:Math.max(8,1+rowsOf("kiss").findIndex(r=>r.id===target))});
    if (key==="room") {
      const event=state.together.rows.find(r=>r.id===target);
      roomView.panel=event?.kind.startsWith("garden")?"garden":"today";
      roomView.day=event?.day||todayKey();
      navigate("room");
      if (event&&["homenote","homereply"].includes(event.kind))
        document.querySelector(".fridge")?.scrollIntoView({block:"center"});
      return;
    }
    if (key==="moods") return openMoodDay(target);
    if (key==="wishes") {
      const [wish,comment,step]=target.split("/");
      if (comment==="step"&&step) {
        viewWish(wish);
        const row=document.querySelector('[data-step="'+CSS.escape(step)+'"]');
        row?.scrollIntoView({block:"center"});
        if (row) enterPage([row],7);
        return;
      }
      if (comment) return revealWishTalk(wish,comment);
      return viewWish(wish);
    }
    if (key==="dailies") locateDiary(target);
    if (key==="songs"&&findSong(target)&&!music.joined) {music.library=true;music.id=target;}
    if (key==="album") return extraActions.albumNews(target);
    if (key==="photo") return openDuet(target);
    if (key==="hundred"&&littleByKey(target)) {
      resetHundred();
      const item=littleByKey(target);
      littleView.group=item.group;
      littleView.key=target;
      littleView.page=Math.max(0,Math.floor(matchingLittle(littleItems()).findIndex(i=>i.key===target)/10));
      return navigate("hundred");
    }
    if (key==="dates") return extraActions.openDate(target);
    if (key==="gifts") return openGift(target);
    if (key==="letters") resetPostView();
    if (key==="datebox"&&ideaById(target)) {
      boxState.shelf="全部";
      boxState.limit=dateIdeas().length;
    }
    if (key==="coupons"||key==="redemptions") {
      resetCoupons();
      couponView.limit=couponView.albumLimit=rowsOf("coupon").length;
    }
    navigate(key);
    const selector={letters:"data-envelope",coupons:"data-coupon",redemptions:"data-coupon",datebox:"data-idea"}[key];
    const targetRow=selector&&Array.from(document.querySelectorAll("#page ["+selector+"]")).find(el=>el.getAttribute(selector)===target);
    if (targetRow) {
      targetRow.setAttribute("tabindex","-1");
      targetRow.focus({preventScroll:true});
      targetRow.scrollIntoView({block:"center"});
      if (motionEnabled()) enterPage([targetRow],10);
    }
    if (key==="kiss") $("kiss-"+target)?.focus();
    if (key==="dailies") revealDiary(target);
  }
});
