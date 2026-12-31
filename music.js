"use strict";

// The player lives outside the page markup so live updates never restart it.
const roomAudio=new Audio();
const music={library:null,shelf:0,term:"",id:"",joined:false,pending:false,favorites:false,source:"",dragging:false,request:0,reconnecting:false,session:0};
function songList() {
  const songs=[...(state.together.library||[]),...rowsOf("song")],legacy=togetherCatalog.themeSong,room=state.together.radio;
  // Keep access to old notes and active sessions without suggesting the old demo.
  if (room.rev&&room.song===legacy.id||state.together.rows.some(r=>r.song===legacy.id)) songs.push(legacy);
  return songs;
}
const findSong=id=>id===togetherCatalog.themeSong.id?togetherCatalog.themeSong:
  state.together.library?.find(s=>s.id===id)||state.together.rows.find(r=>r.kind==="song"&&r.id===id);
const selectedSong=()=>findSong(music.joined||!music.id&&roomIsPlaying()?state.together.radio.song:music.id)||songList()[0]||togetherCatalog.themeSong;
const trackTime=n=>`${Math.floor(n/60)}:${pad(Math.floor(n%60))}`;
function musicPosition() {
  const room=state.together.radio;
  const elapsed=room.playing?Math.max(0,Date.now()+serverClockSkew-room.changed)/1000:0;
  return Math.min(findSong(room.song)?.duration||0,room.position+elapsed);
}
function roomIsPlaying() {
  const room=state.together.radio;
  return !!room.playing&&musicPosition()<findSong(room.song)?.duration;
}
function stopTrack() {
  music.request++;
  music.dragging=false;
  roomAudio.pause();
  if (music.source) {
    music.source="";
    roomAudio.removeAttribute("src");
    roomAudio.load();
  }
}
function leaveMusic() {
  music.session++;
  music.reconnecting=false;
  stopTrack();
  music.id=music.term="";
  music.library=null;
  music.shelf=0;
  music.joined=music.pending=music.favorites=false;
}
function failMusic() {
  if (!music.source||!state?.space||tab!=="songs") return;
  if (!navigator.onLine) return interruptListening();
  stopTrack();
  music.joined=false;
  renderBook();
  toast("播放中断，请检查网络或点播放重试。");
}
function setTrack(song,position,play) {
  if (music.source!==song.track) {
    stopTrack();
    music.source=song.track;
    roomAudio.src=song.track;
  }
  if (!play) roomAudio.pause();
  if (Math.abs(roomAudio.currentTime-position)>(play&&!roomAudio.paused?0.75:0.03))
    roomAudio.currentTime=position;
  if (play&&roomAudio.paused) {
    const request=++music.request;
    roomAudio.play().catch(error=>{
      if (music.request===request&&error.name!=="AbortError") failMusic();
    });
  }
}
function syncMusic() {
  if (!state?.space||tab!=="songs") return leaveMusic();
  if (music.pending) return;
  if (!navigator.onLine&&!music.reconnecting) return interruptListening();
  if (music.reconnecting) return paintMusic();
  if (music.joined&&(!state.together.radio.rev||!findSong(state.together.radio.song)?.track)) {
    leaveMusic();
    return renderBook();
  }
  const song=selectedSong();
  if (music.library===null&&roomIsPlaying()&&!$("musicDeck")) return renderBook();
  if (music.joined) setTrack(song,musicPosition(),roomIsPlaying());
  else if (music.source&&music.source!==song.track) stopTrack();
  paintMusic();
}
function paintMusic() {
  const deck=$("musicDeck");
  if (!deck||tab!=="songs"||!state?.space) return;
  const song=selectedSong();
  const playing=!roomAudio.paused&&!roomAudio.ended&&!!music.source;
  if (deck.dataset.playing!==String(playing)) {
    deck.dataset.playing=String(playing);
    const button=deck.querySelector("[data-do=toggleTrack]");
    if (button) button.title=button.ariaLabel=playing?"暂停":"播放";
  }
  const status=$("songStatus");
  const label=music.reconnecting?(navigator.onLine?"等待同步":"已离线"):!song.track?"歌曲推荐":
    music.joined?(playing?"同听中":musicPosition()>=song.duration?"同听已结束":"同听已暂停"):(playing?"自己听":"单人试听");
  if (status&&status.textContent!==label) status.textContent=label;
  if (!music.joined&&!music.pending&&!!$("roomInvite")!==roomIsPlaying()) return renderBook();
  const bar=$("musicTime");
  if (bar&&!music.dragging) {
    const pos=music.reconnecting?Math.min(song.duration,music.position):Math.min(song.duration,roomAudio.currentTime||0);
    bar.value=pos;
    $("musicElapsed").textContent=trackTime(pos);
    bar.setAttribute("aria-valuetext",trackTime(pos));
  }
}
setInterval(()=>{
  if (!state?.space||tab!=="songs") return;
  if (music.joined&&!music.pending&&!music.dragging&&music.source&&roomAudio.readyState>=1) {
    const pos=musicPosition();
    if (pos>=selectedSong().duration) roomAudio.pause();
    else if (!roomAudio.paused&&Math.abs(pos-roomAudio.currentTime)>0.9) roomAudio.currentTime=pos;
  }
  paintMusic();
},500);
roomAudio.addEventListener("error",failMusic);
for (const event of ["playing","pause","ended"]) roomAudio.addEventListener(event,paintMusic);
window.addEventListener("pagehide",leaveMusic);
function interruptListening() {
  if (!state?.space||tab!=="songs"||music.reconnecting) return;
  music.position=roomAudio.currentTime||0;
  music.reconnecting=true;
  stopTrack();
  renderBook();
}
async function reconnectListening() {
  if (!music.reconnecting||!state?.space||tab!=="songs"||!navigator.onLine) return;
  const session=music.session;
  try {
    // Resume from the room's current state, never replay a stale seek or pause.
    await refresh();
    if (session!==music.session||!music.reconnecting||!navigator.onLine) return;
    music.reconnecting=false;
    if (!music.joined&&music.position&&selectedSong().track) setTrack(selectedSong(),music.position,false);
    renderBook();
  } catch {
    if (session===music.session) toast("暂时连不上，稍后可以点重新同步。");
  }
}
window.addEventListener("offline",interruptListening);
window.addEventListener("online",reconnectListening);
document.addEventListener("input",event=>{
  if (event.target.id!=="musicTime") return;
  music.dragging=true;
  $("musicElapsed").textContent=trackTime(+event.target.value);
});
document.addEventListener("change",event=>{
  if (event.target.id!=="musicTime") return;
  music.dragging=false;
  const time=+event.target.value;
  const song=selectedSong();
  busy(event.target,()=>playTrack(song,time,!roomAudio.paused&&time<song.duration));
});

async function playTrack(song,position,playing,share=music.joined) {
  if (music.pending||!song.track) return;
  if (music.reconnecting||!navigator.onLine) return toast("网络恢复后再播放。");
  music.id=song.id;
  setTrack(song,position,playing);
  if (!share) {
    if ($("musicDeck")?.dataset.song!==song.id) renderBook();
    return paintMusic();
  }
  const room=state.together.radio,session=music.session;
  music.pending=music.joined=true;
  try {
    await saveTogether("listen",{song:song.id,position,playing,rev:room.rev});
  } catch (error) {
    if (session!==music.session||music.reconnecting) return;
    if (!error.status) {
      interruptListening();
      return reconnectListening();
    }
    music.joined=false;
    stopTrack();
    await refresh().catch(()=>{});
    throw error;
  } finally {
    if (session===music.session) {
      music.pending=false;
      if (state?.space&&tab==="songs") renderBook();
    }
  }
}
function nextTrack(step) {
  const queue=songList().filter(r=>r.track);
  const i=queue.findIndex(r=>r.id===selectedSong().id);
  return playTrack(queue[(i+step+queue.length)%queue.length],0,true);
}
// The directory contains credits only. Search stays local until the visitor
// explicitly opens a music service. Platform pages are never audio sources.
const songShelves=[
  ["春日","沿着花开的方向",[
    ["简单爱","周杰伦"],["小幸运","田馥甄"],["暖暖","梁静茹"],["有点甜","汪苏泷 / BY2"],
    ["告白气球","周杰伦"],["遇见","孙燕姿"],["喜欢你","陈洁仪"],["爱你","王心凌"]
  ]],
  ["日落","海风慢慢吹",[
    ["晴天","周杰伦"],["日落大道","梁博"],["夏天的风","温岚"],["橘子汽水","南拳妈妈"],
    ["旅行的意义","陈绮贞"],["稻香","周杰伦"],["宁夏","梁静茹"],["慢慢喜欢你","莫文蔚"]
  ]],
  ["夜车","靠窗的两个座位",[
    ["夜曲","周杰伦"],["十年","陈奕迅"],["那些年","胡夏"],["后来","刘若英"],
    ["如果可以","韦礼安"],["唯一","告五人"],["安静","周杰伦"],["突然好想你","五月天"]
  ]],
  ["合唱","一人一只耳机",[
    ["小酒窝","林俊杰 / 蔡卓妍"],["珊瑚海","周杰伦 / 梁心颐"],["屋顶","吴宗宪 / 温岚"],["被风吹过的夏天","林俊杰 / 金莎"],
    ["今天你要嫁给我","陶喆 / 蔡依林"],["因为爱情","陈奕迅 / 王菲"],["梁山伯与茱丽叶","卓文萱 / 曹格"],["私奔到月球","五月天 / 陈绮贞"]
  ]]
];
const songDirectory=songShelves.flatMap(([, ,songs],shelf)=>songs.map(([title,artist])=>({title,artist,shelf})));
const songQuery=song=>[song.title,song.artist?.replaceAll(" / "," ")].filter(Boolean).join(" ");
const serviceUrl=(query,cloud=false)=>cloud?
  "https://music.163.com/#/search/m/?s="+encodeURIComponent(query)+"&type=1":
  "https://www.kugou.com/yy/html/search.html#searchType=song&searchKeyWord="+encodeURIComponent(query);
const serviceLinks=query=>["酷狗","网易云"].map((label,i)=>
  `<a href="${esc(serviceUrl(query,i))}" target="_blank" rel="noopener noreferrer" aria-label="在${label}搜索 ${esc(query)}">${label}${icon("arrow-up-right")}</a>`).join("");
function knownSong(entry) {
  return rowsOf("song").find(r=>r.title===entry.title&&r.artist===entry.artist);
}
function songChoices() {
  const query=music.term.trim(),terms=query.toLowerCase().split(/\s+/);
  const tracks=songDirectory.filter(song=>query?terms.every(t=>songQuery(song).toLowerCase().includes(t)):song.shelf===music.shelf);
  return `<div class="tune-count"><span>${query?"搜索结果":"选曲"} · ${tracks.length} 首</span>
    ${query?`<span>去搜全曲库 ${serviceLinks(query)}</span>`:"<span>到平台搜歌</span>"}</div>
    ${tracks.map((entry,i)=>{
      const saved=knownSong(entry);
      return `<div class="tune-row"><small>${pad(i+1)}</small>
        <div><b>${esc(entry.title)}</b><small>${esc(entry.artist)}</small></div>
        <span>${serviceLinks(songQuery(entry))}</span>
        ${saved?doBtn("viewRecommendation","查看 "+entry.title,"check","icon",saved.id):
          doBtn("sendRecommendation","分享 "+entry.title,"send","icon",String(songDirectory.indexOf(entry)))}</div>`;
    }).join("")||blank("选单里没找到，可以用上面的平台入口搜索，或手动推荐这首歌。","search")}`;
}
function discoverSongs() {
  return `<section class="discover-songs" aria-label="华语选曲">
    <div class="shelf-cover" data-shelf="${music.shelf}"><small>华语选曲　/　0${music.shelf+1}</small>
      <h2>${songShelves[music.shelf][1]}</h2>
      <div>${songShelves.map(([name],i)=>`<button type="button" data-do="pickShelf" data-value="${i}" aria-pressed="${i===music.shelf}">${name}</button>`).join("")}</div></div>
    <label class="tune-search">${icon("search")}<input type="search" id="songQuery" maxlength="60" aria-label="搜索歌名或歌手" placeholder="搜歌名或歌手" value="${esc(music.term)}"></label>
    <p class="sub">点平台名去搜歌，点纸飞机分享给对方。商业歌曲由平台播放，站内不提供音源。</p>
    <div id="songResults" aria-live="polite">${songChoices()}</div></section>`;
}
document.addEventListener("input",e=>{
  if (e.target.id==="trackQuery") {
    const query=e.target.value.trim().toLowerCase();
    const matches=document.querySelectorAll(".track-line[data-credits]");
    let total=0;
    for (const line of matches) {
      line.hidden=!line.dataset.credits.toLowerCase().includes(query);
      if (!line.hidden) total++;
    }
    document.querySelector(".song-filter span").textContent=total+" 首";
    return;
  }
  if (e.target.id!=="songQuery") return;
  music.term=e.target.value;
  $("songResults").innerHTML=songChoices();
  icons();
});
Object.assign(extraActions,{
  pickShelf:value=>{music.shelf=Number(value);music.term="";renderBook();},
  musicView:value=>{music.library=value==="library";renderBook();},
  viewRecommendation:id=>{
    if (!findSong(id)) return toast("歌单刚刚更新了。");
    music.library=true;
    if (!music.joined&&!music.pending) music.id=id;
    renderBook();
    focusMusic("#musicDeck");
  },
  sendRecommendation:index=>{
    const song=songDirectory[index];
    if (!song) return;
    const {title,artist}=song;
    openEditor("分享给"+partner().name,`<p><b>${esc(title)}</b> · ${esc(artist)}</p>`+
      noteBox("想对对方说的话（选填）"),"分享并加入歌单",async({note})=>{
        if (knownSong(song)) return toast("已经在两人的歌单里了。");
        await saveTogether("song",{title,artist,note,url:serviceUrl(songQuery(song))});
        toast("已分享《"+title+"》，可以在歌单里留言了。");
      });
  }
});
function platformLink(song) {
  if (song.url===serviceUrl(songQuery(song))) return `<span class="tune-links">${serviceLinks(songQuery(song))}</span>`;
  return song.url?`<a class="link song-link" href="${esc(song.url)}" target="_blank" rel="noopener noreferrer">去音乐平台听 ${icon("external-link")}</a>`:"";
}
function songDeck(song,liked) {
  const active=roomIsPlaying(), room=state.together.radio;
  const hasQueue=songList().filter(r=>r.track).length>1;
  const invite=music.reconnecting?doBtn("reconnectRoom","重新同步","refresh-cw","listen-btn"):music.joined?doBtn("exitRoom","退出同听","log-out","listen-btn"):
    active?doBtn("joinRoom","加入同听","headphones","listen-btn"):
    song.track?doBtn("startRoom","发起同听","headphones","listen-btn"):"";
  return `<section id="musicDeck" data-song="${esc(song.id)}" aria-label="音乐播放器">
    <div class="record-art" aria-hidden="true"><div class="record-disc"></div>
      <div class="record-cover"><span>相 遇</span><span>${esc(song.artist||"我们的歌单")}</span></div></div>
    <div class="song-player">
      <div class="listen-status"><span>${icon(music.joined?"radio":"headphones")}<b id="songStatus" role="status"></b></span>${invite}</div>
      ${music.reconnecting?'<div class="music-caption">网络恢复后重新读取进度</div>':music.joined?'<div class="music-caption">两人都可控制进度</div>':""}
      ${active&&!music.joined?`<div id="roomInvite">${room.actor===state.user.id?"继续同听":nameOf(room.actor)+" 邀你一起听"}《${esc(findSong(room.song).title)}》</div>`:""}
      <h2 title="${esc(song.title)}">${esc(song.title)}</h2><p title="${esc(song.artist||"未知歌手")}">${esc(song.artist||"未知歌手")}</p>
      ${song.track?`<input type="range" ${music.reconnecting?"disabled":""} min="0" max="${song.duration}" step="0.1" value="0" aria-label="播放进度" id="musicTime">
        <div class="song-time"><time id="musicElapsed">0:00</time><time>${trackTime(song.duration)}</time></div>
        <div class="song-controls" ${music.reconnecting?"inert":""}>
          ${doBtn("muteMusic",roomAudio.muted?"打开声音":"静音",roomAudio.muted?"volume-x":"volume-2","icon")}
          ${hasQueue?doBtn("prevSong","上一首","skip-back","icon"):doBtn("restartMusic","从头播放","rotate-ccw","icon")}
          <button type="button" data-do="toggleTrack" aria-label="播放">${icon("play")}${icon("pause")}</button>
          ${hasQueue?doBtn("nextSong","下一首","skip-forward","icon"):doBtn("skipMusic","快进 10 秒","fast-forward","icon")}
          ${doBtn("likeMusic",liked?"取消喜欢":"喜欢这首歌","heart","icon",song.id)}
        </div>`:`<p class="song-offsite">在平台搜索这首歌，播放进度由平台控制。</p>${platformLink(song)}`}
    </div>
  </section>`;
}
function songDetails(song,liked) {
  const notes=rowsOf("songnote").filter(r=>r.song===song.id);
  const otherLikes=rowsOf("songlike").some(r=>r.song===song.id&&!isMe(r));
  const mine=notes.find(isMe);
  return panel("听后留言",`<div class="song-card">
    <div><b>《${esc(song.title)}》</b>${removeBtn(song)}</div>
    ${song.artist?`<small>${esc(song.artist)}</small>`:""}
    <p>${esc(song.note||"没有附言，听听这首歌吧。")}</p>
    <div>${song.author?`<span>${byline(song)}</span>`:song.expires?"授权曲库":"相遇出品"}${platformLink(song)}</div>
    ${otherLikes?`<p class="other-likes">${icon("heart")}${liked?"两个人都喜欢":nameOf(partner().id)+" 喜欢这首歌"}</p>`:""}</div>
    ${[state.user,partner()].map(person=>{
      const note=notes.find(r=>r.author===person.id);
      return `<div class="song-note">${avatar(person)}<div><b>${esc(person.name)}</b>
        ${note?`<small>${time(note.updated)}</small><p>${esc(note.content)}</p>`:'<p class="sub">还没有写下感受</p>'}</div></div>`;
    }).join("")}`,doBtn("writeSongNote",mine?"编辑留言":"写留言","pen-line","link",song.id),"song-notes");
}
function musicPage() {
  music.dragging=false;
  const song=selectedSong();
  const liked=new Set(rowsOf("songlike").filter(isMe).map(r=>r.song));
  const all=songList(),songs=all.filter(s=>!music.favorites||liked.has(s.id));
  const licensed=!!state.together.library?.length;
  const library=music.library??(licensed||roomIsPlaying());
  const head=`<div class="stack music-space ${liked.has(song.id)?"is-liked":""}">
    <header class="music-title"><a class="music-back icon" href="${pagePath("record")}" data-page="record" aria-label="返回记录">${icon("arrow-left")}</a><h1>一起听歌</h1>${addBtn("song","推荐歌曲")}</header>
    <div class="tune-tabs">
      <button data-do="musicView" data-value="directory" aria-pressed="${!library}">发现</button>
      <button data-do="musicView" data-value="library" aria-pressed="${library}">${licensed?"曲库与歌单":"我们的歌单"} · ${all.length}</button></div>`;
  if (!library) return head+((music.source||music.joined||roomIsPlaying())?
    doBtn("musicView",music.joined||music.source?"返回播放器":"有一份同听邀请，去看看","headphones","soft","library"):"")+discoverSongs()+"</div>";
  if (!all.length) return head+blank("从「发现」分享一首歌，就会收在这里。","list-music")+doBtn("musicView","去选歌","arrow-right","link","directory")+"</div>";
  return `${head}
    ${songDeck(song,liked.has(song.id))}<div class="music-shortcuts">${doBtn("showPlaylist","歌单 · "+songList().length,"list-music","link")}
      ${doBtn("showMusicNotes","听后留言","message-circle","link")}</div>
    <div class="duo-grid">${panel(licensed?"曲库与歌单":"我们的歌单",`${licensed?`<label class="tune-search">${icon("search")}<input type="search" id="trackQuery" autocomplete="off" aria-label="查找可听歌曲" placeholder="在曲库与歌单中搜索"></label>`:""}<div class="song-filter">
      ${[["all","全部"],["liked","我喜欢"]].map(([k,v])=>`<button data-do="filterSongs" data-value="${k}" aria-pressed="${music.favorites===(k==="liked")}">${v}</button>`).join("")}
      <span>${songs.length} 首</span></div><div class="track-list">${songs.map(s=>`
        <div class="track-line ${s.id===song.id?"current":""}" data-credits="${esc(songQuery(s))}">
          <button class="pick-track" data-do="pickTrack" data-value="${esc(s.id)}" aria-label="${s.track?"播放":"查看"} ${esc(s.title)}">
            <span class="track-icon">${icon(s.track?"disc-3":"music-2")}</span>
            <span><b>${esc(s.title)}</b><small>${esc(s.artist||"未知歌手")}${s.author?" · "+nameOf(s.author)+" 推荐":s.expires?" · 曲库":""}</small></span>
            <time>${s.track?trackTime(s.duration):s.url?"外链":"推荐"}</time></button>
          ${doBtn("likeMusic",liked.has(s.id)?"取消喜欢":"喜欢","heart","icon",s.id)}
        </div>`).join("")||blank("点歌名旁的爱心，收藏你喜欢的歌。","heart")}</div>
      <p class="sub">点歌名查看推荐或播放。平台歌曲在站外听，有分享权限的音频可以在空间里同步听。</p>`,
      doBtn("backToPlayer","回到播放器","arrow-up","link"),"song-library")}${songDetails(song,liked.has(song.id))}</div></div>`;
}
extraPages.songs=musicPage;
function focusMusic(selector) {
  const target=document.querySelector(selector);
  target.tabIndex=-1;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:"start",behavior:motionEnabled()?"smooth":"instant"});
}
function readSongFile(file) {
  if (file.size>4194304) throw new Error("请选择 4 MiB 以内的 MP3 文件。");
  if (!/\.mp3$/i.test(file.name)) throw new Error("请选择 MP3 文件。");
  return new Promise((resolve,reject)=>{
    const probe=new Audio(),reader=new FileReader();
    const url=URL.createObjectURL(file);
    const timer=setTimeout(()=>fail(),15000);
    function cleanup() {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      probe.onerror=probe.onloadedmetadata=null;
    }
    function fail() {
      cleanup();
      reject(new Error("无法读取文件，请检查 MP3 格式。"));
    }
    probe.preload="metadata";
    probe.onerror=reader.onerror=fail;
    probe.onloadedmetadata=()=>{
      const duration=probe.duration;
      cleanup();
      if (!Number.isFinite(duration)||duration<1||duration>3600)
        return reject(new Error("请使用 1 秒到 60 分钟的音乐。"));
      reader.onload=()=>resolve({audio:"data:audio/mpeg;base64,"+reader.result.split(",")[1],duration,permission:true});
      reader.readAsDataURL(file);
    };
    probe.src=url;
  });
}
function recommendSong() {
  openEditor("推荐一首歌",inputBox("title","歌名")+inputBox("artist","歌手（选填）","text","","maxlength=60")+
    `<label>上传 MP3（选填，最大 4 MiB）<input type="file" name="file" id="songFile" accept=".mp3,audio/mpeg"></label>
    <p class="sub">上传后可在空间同听，占用共享额度。只填写歌名也能加入歌单。</p>
    <label id="songConsent" hidden><input type="checkbox" name="permission">我确认有权与另一半分享这份音乐</label>`+
    inputBox("url","音乐平台链接（选填，仅 HTTPS）","url","","maxlength=500")+noteBox("想对另一半说的话"),
    "加入歌单",async({file,permission,...data})=>{
      if (file?.name) {
        if (!permission) throw new Error("请确认音乐的分享权限。");
        Object.assign(data,await readSongFile(file));
      }
      music.favorites=false;
      music.library=true;
      await saveTogether("song",data);
      if (!music.joined) {music.id=rowsOf("song").find(isMe)?.id||"";renderBook();}
      toast("已加入我们的歌单。");
    });
  $("songFile").onchange=event=>{
    const file=event.target.files[0];
    $("songConsent").hidden=!file;
    const fields=$("editor").elements;
    fields.permission.checked=false;
    fields.permission.required=!!file;
    if (file&&!fields.title.value) fields.title.value=file.name.replace(/\.mp3$/i,"").slice(0,60);
  };
}
Object.assign(extraActions,{
  song:recommendSong,
  reconnectRoom:()=>navigator.onLine?reconnectListening():toast("网络恢复后会自动同步。"),
  backToPlayer:()=>focusMusic("#musicDeck"),
  showPlaylist:()=>focusMusic(".song-library"),
  showMusicNotes:()=>focusMusic(".song-notes"),
  filterSongs:value=>{music.favorites=value==="liked";renderBook();},
  writeSongNote:id=>{
    const mine=rowsOf("songnote").find(r=>r.song===id&&isMe(r));
    openEditor("听后留言",`<label>《${esc(findSong(id).title)}》
      <textarea name="content" maxlength="240" rows="4" placeholder="哪一刻想到了对方？" ${mine?"":"required"}>${esc(mine?.content)}</textarea>
      </label>${mine?'<p class="sub">清空并保存可删除自己的留言。</p>':""}`,"保存",({content})=>saveTogether("songnote",{id,content}));
  },
  likeMusic:id=>saveTogether("songlike",{id,liked:!rowsOf("songlike").some(r=>r.song===id&&isMe(r))}),
  pickTrack:id=>{
    if (!findSong(id)) return toast("歌曲已下架，请重新选择。");
    if (music.reconnecting) return toast("网络恢复后再切歌。");
    const song=findSong(id);
    if (!song.track) {
      if (music.pending) return;
      if (music.joined&&!confirm("这条推荐无法同听。退出本机同听并查看推荐吗？")) return;
      stopTrack();
      music.id=id;
      music.joined=false;
      renderBook();
      $("musicDeck").scrollIntoView({block:"center"});
      return;
    }
    return playTrack(song,0,true);
  },
  toggleTrack:()=>{
    const song=selectedSong();
    return playTrack(song,roomAudio.ended||roomAudio.currentTime>=song.duration?0:roomAudio.currentTime,roomAudio.paused);
  },
  prevSong:()=>nextTrack(-1),
  nextSong:()=>nextTrack(1),
  restartMusic:()=>playTrack(selectedSong(),0,true),
  skipMusic:()=>{
    const song=selectedSong(),pos=Math.min(roomAudio.currentTime+10,song.duration);
    return playTrack(song,pos,!roomAudio.paused&&pos<song.duration);
  },
  muteMusic:()=>{roomAudio.muted=!roomAudio.muted;renderBook();},
  startRoom:()=>playTrack(selectedSong(),roomAudio.ended||roomAudio.currentTime>=selectedSong().duration?0:roomAudio.currentTime,true,true),
  joinRoom:()=>{
    if (!roomIsPlaying()) return renderBook();
    music.joined=true;
    renderBook();
  },
  exitRoom:()=>{
    if (music.pending) return;
    music.id=selectedSong().id;
    stopTrack();
    music.joined=false;
    renderBook();
    toast("本机已退出，另一半可继续收听。");
  }
});
