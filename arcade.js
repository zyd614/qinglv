"use strict";
const arcadeKinds=["memory","sketch","gomoku"];
const gameViews=new Map();
const sketchColors=["#353444","#cc4760","#2774b2","#39966a","#efa01c"];
const pen={lines:[],color:0,round:null};
const gameSymbols=["coffee","heart","moon","star","cake-slice","gift","flower","cat"];
const gameReads=new Map(),gameWrites=new Map(),gameFailures=new Set();
const gameFaces=["咖啡","爱心","月亮","星星","蛋糕","礼物","花朵","小猫"];
const gameHelp={
  memory:["找出藏在海风里的八对图案","翻出相同的图案得一分，还能继续翻。没配上时两张牌会在 2.5 秒后盖回，换对方来。八对全部找齐，分数高的人赢。","你先翻，每次两张"],
  sketch:["把你想到的，画给对方猜","第一局由发起人画画并写下谜底。交给对方后，最多可以猜八次。再来一局时交换角色。","你先画，对方来猜"],
  gomoku:["先把五颗棋子连成一线","发起人执黑先行，轮流点交叉处落子。横、竖、斜任一方向先连成五子或以上就赢了。","你执黑棋，先落一子"]
};
function resetGames() {
  gameViews.clear();
  gameReads.clear();
  gameWrites.clear();
  gameFailures.clear();
  Object.assign(pen,{lines:[],round:null,color:0,word:"",guess:"",guessRound:null});
}
function gameWelcome(kind) {
  return `<div class="game-poster">${townPicture(kind)}
    <div class="game-start"><div class="play-pair">${[state.user,partner()].map(p=>`${avatar(p)}<span>${nameOf(p.id)}</span>`).join(icon("heart"))}</div>
    <h2>${gameHelp[kind][0]}</h2><p>${gameHelp[kind][1]}</p>
    ${doBtn("startGame","发起一局","play","primary")}
    <small>${gameHelp[kind][2]}</small></div></div>`;
}
function gamePeople(kind,g) {
  const roles={memory:g.score?.map(n=>n+" 对"),gomoku:["黑棋","白棋"],sketch:["画画","猜词"]};
  return `<div class="game-people">${[g.first,Object.keys(state.profiles).find(id=>id!==g.first)].map((id,i)=>{
    const active=id===(g.winner||g.turn);
    return `<div class="${active?"on-turn":""}">${avatar(state.profiles[id])}<b title="${nameOf(id)}">${nameOf(id)}</b>
      <span>${roles[kind][i]}</span></div>`;
  }).join("")}</div>`;
}
function matchBoard(g,playing) {
  return `<div class="flip-grid">${g.deck.map((v,i)=>{
    const face=v===null?"back":g.matched.includes(i)?"matched":"open";
    return `<button type="button" data-do="move" data-value="${i}" class="${face}" ${!playing||g.until||v!==null?"disabled":""}
      aria-label="第 ${i+1} 张牌，${v===null?"未翻开":gameFaces[v]+(face==="matched"?"，已配对":"")}">
      <span class="${v===null?"":"painted-card face-"+v}">${icon(v===null?"shell":gameSymbols[v])}</span></button>`;
  }).join("")}</div>`;
}
function winningStones(g) {
  if (!g.winner||g.last<0||g.winner==="over"||g.winner==="draw") return [];
  const x=g.last%15,y=Math.floor(g.last/15);
  for (const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
    const result=[g.last];
    for (const side of [-1,1]) {
      for (let i=x+side*dx,j=y+side*dy;i>=0&&i<15&&j>=0&&j<15;i+=side*dx,j+=side*dy) {
        if (g.board[i+j*15]!==g.board[g.last]) break;
        result.push(i+j*15);
      }
    }
    if (result.length>=5) return result;
  }
  return [];
}
function chessBoard(g,playing) {
  const win=winningStones(g);
  return `<div class="gomoku" role="group" aria-label="十五路棋盘">${g.board.map((v,i)=>
    `<button aria-label="${Math.floor(i/15)+1} 行 ${i%15+1} 列${v===1?"，黑棋":v===2?"，白棋":""}${g.last===i?"，最后一手":""}"
    class="${v===1?"black":v===2?"white":""} ${g.last===i?"last":""} ${win.includes(i)?"five":""}" ${!playing||v?"disabled":""}
    data-do="move" data-value="${i}"></button>`).join("")}</div>`;
}
function sketchBoard(g,playing,revision) {
  if (!g.drawing&&!playing) return `<div class="sketch-wait">${townPicture("sketch")}<p>${g.winner?"这一局没有交画":"对方正在画，交画后就能猜了"}</p></div>`;
  const tools=sketchColors.map((color,i)=>`<button class="ink ink${i}" aria-label="${["墨黑","珊瑚红","海蓝","草绿","橙黄"][i]}画笔" data-do="ink" data-value="${i}" aria-pressed="${pen.color===i}"></button>`).join("");
  if (!g.drawing&&pen.round!==revision) Object.assign(pen,{round:revision,lines:[],word:""});
  if (pen.guessRound!==revision) Object.assign(pen,{guessRound:revision,guess:""});
  return `<canvas width="600" height="400" id="drawing" aria-label="${g.drawing?"本局画作":"画板"}"></canvas>
    <div class="sketch-toolbox">${!g.drawing?`<div class="sketch-tools">${tools}${doBtn("undo","撤回","undo-2","icon")}${doBtn("clearSketch","清空","trash-2","icon")}</div>
      <div class="sketch-send"><input id="answerWord" value="${esc(pen.word)}" aria-label="谜底" maxlength="16" placeholder="写下谜底，只给你看">${doBtn("sendSketch","交画","send","primary")}</div>`:
    `${g.word?`<h3>谜底 · ${esc(g.word)}</h3>`:""}
     ${playing?`<div class="sketch-send"><input id="guessInput" value="${esc(pen.guess)}" aria-label="猜词" placeholder="猜猜画的是什么" maxlength="16">${doBtn("guess","猜一下","send","primary")}</div>`:""}
     <p>已猜 ${g.guesses.length} / 8　${g.guesses.map(esc).join("、")}</p>`}</div>`;
}
function gameTurn(kind,g,playing) {
  if (g.winner==="over") return kind==="sketch"&&g.guesses.length===8?"八次机会用完了":"本局已结束";
  if (g.winner==="draw") return "平局";
  if (g.winner) return (g.winner===state.user.id?"你":"对方")+(kind==="sketch"?"猜中了！":"赢了！");
  if (g.until) return "没配上，稍后换手";
  if (!playing) return kind==="sketch"?(g.drawing?"等对方猜":"等对方画"):"轮到对方";
  return kind==="sketch"?(g.drawing?"轮到你猜":"轮到你画"):kind==="gomoku"?"轮到你落子":g.flipped.length?"再翻一张":"轮到你翻牌";
}
function gameContent(kind) {
  const data=gameViews.get(kind);
  if (!data) return `<p class="game-connecting" role="status">正在同步对局…</p>`;
  const g=data.game;
  if (!g) return gameWelcome(kind);
  const playing=g.turn===state.user.id&&!g.winner;
  const caption=kind==="memory"?`已配 ${g.matched.length/2} / 8 对`:kind==="gomoku"?`已落 ${g.board.filter(Boolean).length} 子`:"";
  return `<div class="game-round ${g.winner?"finished":""}">
    <div class="round-main">
      <div class="game-turn"><h2 role="status">${gameTurn(kind,g,playing)}</h2>
        ${g.winner?doBtn("startGame","再来一局","refresh-cw","primary"):doBtn("endGame","结束本局","flag","link")}</div>
      ${gamePeople(kind,g)}
      ${caption?`<p>${caption}</p>`:""}
      ${kind==="gomoku"&&g.moves?.length?doBtn("replayMoves","逐手复盘","history","link"):""}
    </div>
    <div class="game-board">${{gomoku:chessBoard,memory:matchBoard,sketch:sketchBoard}[kind](g,playing,data.revision)}</div></div>`;
}
for (const k of arcadeKinds) extraPages[k]=()=>`<div class="arcade" data-game="${k}">
  <header>${goPage("play","一起玩","desk-back","arrow-left")}<h1>${pageInfo[k][0]}</h1><span id="gameSync" role="status"></span>${doBtn("copyGame","复制链接","link","link")}</header>
  <div class="arcade-spread"><section id="gameDesk">${gameContent(k)}</section>
    <aside><details><summary>玩法说明 ${icon("chevron-down")}</summary>
      <p>${gameHelp[k][1]}</p><p>重新打开这个页面即可接着玩。${k==="sketch"?"未交的画只保留在当前标签页，刷新前记得交画。":""}</p></details>
      <div class="game-links" role="navigation" aria-label="其他双人游戏">${arcadeKinds.filter(key=>key!==k).map(key=>goPage(key,pageInfo[key][0],"link",pageInfo[key][1])).join("")}</div></aside>
  </div></div>`;
function renderDrawing(lines) {
  const ctx=$("drawing").getContext("2d");
  ctx.fillStyle="#fff";
  ctx.fillRect(0,0,600,400);
  ctx.lineCap=ctx.lineJoin="round";
  ctx.lineWidth=5;
  for (const [color,...coords] of lines) {
    ctx.strokeStyle=sketchColors[color];
    ctx.beginPath();
    ctx.moveTo(coords[0],coords[1]);
    ctx.lineTo(coords[0]+.1,coords[1]);
    for (let i=2;i<coords.length;i+=2) ctx.lineTo(coords[i],coords[i+1]);
    ctx.stroke();
  }
}
function bindDrawing() {
  const data=gameViews.get("sketch"),canvas=$("drawing");
  if (!canvas) return;
  const input=$("guessInput")||$("answerWord");
  if (input) {
    input.oninput=()=>{pen[input.id==="guessInput"?"guess":"word"]=input.value;};
    input.onkeydown=e=>{
      if (e.key==="Enter"&&!e.isComposing) input.nextElementSibling.click();
    };
  }
  if (data.game.drawing) return renderDrawing(data.game.drawing);

  renderDrawing(pen.lines);
  function point(e) {
    const rect=canvas.getBoundingClientRect();
    const x=Math.max(0,Math.min(600,Math.round((e.clientX-rect.left)*600/rect.width)));
    const y=Math.max(0,Math.min(400,Math.round((e.clientY-rect.top)*400/rect.height)));
    const line=pen.lines.at(-1);
    if (line.length>1&&Math.hypot(line.at(-2)-x,line.at(-1)-y)<3) return;
    if (pen.lines.reduce((n,l)=>n+l.length,0)>28000) return;
    line.push(x,y);
    renderDrawing(pen.lines);
  }
  canvas.onpointerdown=e=>{
    if (!e.isPrimary||e.button!==0||gameWrites.has("sketch")) return;
    if (pen.lines.length>=160 || pen.lines.reduce((n,l)=>n+l.length,0)>27990) return toast("画板满了，可以撤回几笔。");
    canvas.setPointerCapture(e.pointerId);
    pen.lines.push([pen.color]);
    point(e);
  };
  canvas.onpointermove=e=>{if (canvas.hasPointerCapture(e.pointerId)) point(e);};
  canvas.onpointerup=e=>{
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    point(e);
    canvas.releasePointerCapture(e.pointerId);
  };
}
function gameConnection() {
  const node=$("gameSync");
  if (!node) return;
  const down=!navigator.onLine||gameFailures.has(tab);
  node.dataset.down=String(down);
  node.textContent=!navigator.onLine?"离线，等待重连":down?"正在重连":gameWrites.has(tab)?"提交中":gameViews.has(tab)?"已同步":"连接中";
  $("gameDesk").setAttribute("aria-busy",String(gameWrites.has(tab)));
  const loading=document.querySelector(".game-connecting");
  if (loading) loading.textContent=down?"连接中断，恢复后自动继续":"正在同步对局…";
}
function animateTurn(k,g,old) {
  if (!motionEnabled()||!g) return;
  if (!old?.game||old.game.winner) return enterPage([document.querySelector(".game-board")],7);
  if (k==="memory") document.querySelectorAll(".flip-grid button").forEach((cell,i)=>{
    if (old.game.deck[i]!==g.deck[i]) {
      cell.firstElementChild.animate([{transform:"perspective(400px) rotateY(90deg)"},{transform:"none"}],
        {duration:230,easing:paperEase});
    } else if (g.matched.includes(i)&&!old.game.matched.includes(i)) {
      cell.animate([{transform:"scale(1)"},{transform:"scale(1.055)"},{transform:"scale(1)"}],{duration:260});
    }
  });
  if (k==="gomoku"&&g.last!==old.game.last) document.querySelector(".gomoku .last")?.classList.add("placed");
  if (k==="sketch"&&g.drawing&&!old.game.drawing) enterPage([$("drawing")],5);
  if (g.winner) enterPage([document.querySelector(".game-turn")],7);
}
let flipTimer;
function installGame(k,next) {
  const old=gameViews.get(k);
  if (next.unchanged||old&&(old.revision>next.revision||old.revision===next.revision&&(!old.game?.until||next.game?.until))) return;
  gameViews.set(k,next);
  const turns=state.together.turns.filter(kind=>kind!==k);
  if (next.game&&!next.game.winner&&next.game.turn===state.user.id) turns.push(k);
  state.together.turns=turns;
  if (tab!==k||!$("gameDesk")) return;
  if (next.game?.until) {
    clearTimeout(flipTimer);
    const delay=next.game.until-Date.now()-serverClockSkew;
    flipTimer=setTimeout(()=>{if (tab===k) pollGame();},Math.max(80,Math.min(2500,delay)+35));
  }
  const typing=document.activeElement===$("guessInput");
  $("gameDesk").innerHTML=gameContent(k);
  if (k==="sketch") bindDrawing();
  if (typing) $("guessInput")?.focus({preventScroll:true});
  icons();
  animateTurn(k,next.game,old);
}
async function pollGame() {
  const k=tab;
  if (!state?.space||!arcadeKinds.includes(k)||gameReads.has(k)||gameWrites.has(k)||document.hidden||!$("gameDesk")||!navigator.onLine) return;
  const reading={};
  gameReads.set(k,reading);
  try {
    const current=gameViews.get(k);
    const revision=current?.game?.until?undefined:current?.revision;
    const next=await api("game/"+k,"GET",{revision});
    if (gameReads.get(k)!==reading) return;
    gameFailures.delete(k);
    installGame(k,next);
  } catch {
    if (gameReads.get(k)===reading) gameFailures.add(k);
  } finally {
    if (gameReads.get(k)===reading) gameReads.delete(k);
    if (tab===k) gameConnection();
  }
}
function mountGame() {
  if (tab==="sketch") bindDrawing();
  gameConnection();
  pollGame();
}
setInterval(pollGame,1200);
window.addEventListener("offline",gameConnection);
window.addEventListener("online",pollGame);
document.addEventListener("visibilitychange",pollGame);
async function gameMove(data) {
  const k=tab;
  if (gameWrites.has(k)||!gameViews.has(k)) return;
  if (!navigator.onLine) return toast("暂时离线，连上后再试。");
  // A late read must not replace a committed move, including after an account switch.
  gameReads.delete(k);
  const write={};
  gameWrites.set(k,write);
  gameConnection();
  try {
    const next=await api("game/"+k,"POST",{revision:gameViews.get(k).revision,...data});
    if (gameWrites.get(k)!==write) return;
    gameFailures.delete(k);
    installGame(k,next);
  } catch(error) {
    if (gameWrites.get(k)!==write) return;
    gameWrites.delete(k);
    if (!error.status) gameFailures.add(k);
    await pollGame();
    if (tab!==k||!state?.space) return;
    throw error.status?error:new Error("没收到确认，正在核对对局。请查看最新回合。");
  } finally {
    if (gameWrites.get(k)===write) gameWrites.delete(k);
    if (tab===k) gameConnection();
  }
}
Object.assign(extraActions,{
  replayMoves:()=>{
    const game=gameViews.get("gomoku")?.game;
    if (!game?.moves?.length||tab!=="gomoku") return;
    const moves=[...game.moves];
    openEditor("本局复盘",`<div class="review-board">
      <div id="reviewBoard"></div><div class="review-bar">
      <button type="button" id="prevMove" aria-label="上一步">${icon("chevron-left")}</button>
      <output id="moveInfo" aria-live="polite"></output>
      <button type="button" id="nextMove" aria-label="下一步">${icon("chevron-right")}</button></div>
      <input type="range" id="moveSlider" min="0" max="${moves.length}" value="${moves.length}" aria-label="复盘手数">
      <p class="sub">复盘停在打开时的棋局。关闭后回到实时对局。</p></div>`);
    $("modal").dataset.kind="replay";
    const slider=$("moveSlider");
    function step(n) {
      slider.value=n;
      const board=Array(225).fill(0);
      moves.slice(0,n).forEach((index,i)=>board[index]=i%2+1);
      const last=n?moves[n-1]:-1;
      $("reviewBoard").innerHTML=chessBoard({board,last,winner:n===moves.length?game.winner:""},false);
      $("moveInfo").textContent=n?`第 ${n} / ${moves.length} 手 · ${n%2?"黑":"白"}棋　${Math.floor(last/15)+1} 行 ${last%15+1} 列`:"开局";
      $("prevMove").disabled=n===0;
      $("nextMove").disabled=n===moves.length;
    }
    slider.oninput=()=>step(+slider.value);
    $("prevMove").onclick=()=>step(+slider.value-1);
    $("nextMove").onclick=()=>step(+slider.value+1);
    step(moves.length);
  },
  startGame:()=>gameMove({action:"start"}),
  endGame:()=>confirm("双方的这局游戏都会结束，确定吗？")&&gameMove({action:"end"}),
  move:v=>gameMove({index:+v}),
  ink:(v,button)=>{
    pen.color=+v;
    document.querySelectorAll(".ink").forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
  },
  undo:()=>{if (gameWrites.has("sketch")) return;pen.lines.pop();renderDrawing(pen.lines);},
  clearSketch:()=>{if (gameWrites.has("sketch")||!pen.lines.length||!confirm("清空这张画布？")) return;pen.lines=[];renderDrawing([]);},
  sendSketch:()=>gameMove({drawing:pen.lines,word:$("answerWord").value}),
  guess:()=>gameMove({guess:$("guessInput").value}),
  copyGame:async()=>{
    try {await navigator.clipboard.writeText(location.href); toast("链接已复制，仅配对的另一半能进入这局游戏。");}
    catch {openEditor("游戏链接",inputBox("url","复制给另一半","text",location.href,"readonly"));}
  }
});
