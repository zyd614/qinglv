"use strict";
const arcadeKinds=["memory","sketch","gomoku"];
const gameViews=new Map();
const sketchColors=["#353444","#cc4760","#2774b2","#39966a","#efa01c"];
const pen={lines:[],color:0,round:null};
const gameSymbols=["coffee","heart","moon","star","cake-slice","gift","flower","cat"];
function matchBoard(g,playing) {
  const names=[g.first,Object.keys(state.profiles).find(id=>id!==g.first)];
  return `<div class="paper-head">${names.map((id,i)=>`<b>${nameOf(id)} · ${g.score[i]} 对</b>`).join("")}</div>
    <div class="flip-grid">${g.deck.map((v,i)=>`<button type="button" data-do="move" data-value="${i}"
    class="${v===null?"back":g.matched.includes(i)?"matched":"open"}" ${!playing||g.until||v!==null?"disabled":""}
    aria-label="第 ${i+1} 张牌">${v===null?icon("sparkles"):icon(gameSymbols[v])}</button>`).join("")}</div>`;
}
function chessBoard(g,playing) {
  return `<div class="paper-head"><b>黑棋 · ${nameOf(g.first)}</b><b>白棋 · ${nameOf(Object.keys(state.profiles).find(id=>id!==g.first))}</b></div>
    <div class="gomoku">${g.board.map((v,i)=>`<button aria-label="${Math.floor(i/15)+1} 行 ${i%15+1} 列"
    class="${v===1?"black":v===2?"white":""} ${g.last===i?"last":""}" ${!playing||v?"disabled":""} data-do="move" data-value="${i}"></button>`).join("")}</div>`;
}
function sketchBoard(g,playing) {
  if (!g.drawing && !playing) return blank("等对方画好，就轮到你来猜。","pencil");
  const tools=sketchColors.map((color,i)=>`<button class="ink ink${i}" aria-label="画笔 ${i+1}" data-do="ink" data-value="${i}" aria-pressed="${pen.color===i}"></button>`).join("");
  return `<canvas width="600" height="400" id="drawing" aria-label="画板"></canvas>
    ${!g.drawing?`<div class="quick">${tools}${doBtn("undo","撤回","undo-2","icon")}${doBtn("clearSketch","清空","trash-2","icon")}</div>
      <div class="quick"><input id="answerWord" aria-label="谜底" maxlength="16" placeholder="写下谜底">${doBtn("sendSketch","交给对方","send","primary")}</div>`:
    `${g.word?`<h3>谜底 · ${esc(g.word)}</h3>`:""}
     <p>已猜 ${g.guesses.length} / 8　${g.guesses.map(esc).join("、")}</p>
     ${playing?`<div class="quick"><input id="guessInput" aria-label="猜词" placeholder="你的答案" maxlength="16">${doBtn("guess","猜一下","send","primary")}</div>`:""}`}`;
}
function gameContent(kind) {
  const data=gameViews.get(kind);
  if (!data) return blank("正在连接你们的棋桌…","loader");
  const g=data.game;
  if (!g) return `<div class="start-game">${icon(pageInfo[kind][1])}<h2>准备好了吗？</h2>
    ${doBtn("startGame","发起一局","play","primary")}</div>`;
  const playing=g.turn===state.user.id&&!g.winner;
  const label=g.winner==="over"?"这局已结束":g.winner==="draw"?"平局！":g.winner?
    nameOf(g.winner)+(kind==="sketch"?" 猜中了！":" 获胜！"):g.until?"没配上，交换回合":playing?"轮到你了":"等待 "+nameOf(g.turn);
  return `<div class="paper-head"><h2>${label}</h2>${g.winner?doBtn("startGame","再来一局","refresh-cw","primary"):doBtn("endGame","结束本局","flag","link")}</div>
    ${{gomoku:chessBoard,memory:matchBoard,sketch:sketchBoard}[kind](g,playing)}`;
}
const gameHelp={
  memory:"轮流翻开两张牌。图案相同得一分并继续翻，否则 2.5 秒后盖回，轮到另一个人。配完八对后分数高的人赢。",
  sketch:"发起人先画，在画板上完成一幅画并写下谜底。交给对方后有 8 次猜词机会，下一局自动交换角色。",
  gomoku:"发起人执黑先行。轮流点击交叉点落子，横、竖、斜任一方向先连成五子或以上获胜。"
};
for (const k of arcadeKinds) extraPages[k]=()=>`<div class="duo-grid split"><section class="paper stack" id="gameDesk">${gameContent(k)}</section>
  <aside class="stack">${panel("玩法",`<p>${gameHelp[k]}</p><p class="sub">两个人分别进入这个页面即可同步。关掉网页后，回来还能继续。</p>
    ${doBtn("copyGame","复制双人游戏链接","link","outline")}`)}
    ${arcadeKinds.filter(key=>key!==k).map(key=>goPage(key,pageInfo[key][0],"soft",pageInfo[key][1])).join("")}</aside></div>`;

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
  if (data.game.drawing) return renderDrawing(data.game.drawing);
  if (pen.round!==data.revision) {
    pen.round=data.revision;
    pen.lines=[];
  }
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
    if (!e.isPrimary) return;
    if (pen.lines.length>=160 || pen.lines.reduce((n,l)=>n+l.length,0)>27990) return toast("画板满了，可以撤回几笔。");
    canvas.setPointerCapture(e.pointerId);
    pen.lines.push([pen.color]);
    point(e);
  };
  canvas.onpointermove=e=>{if (canvas.hasPointerCapture(e.pointerId)) point(e);};
  canvas.onpointerup=e=>{if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);};
}
function installGame(k,next) {
  const old=gameViews.get(k);
  if (old && (old.revision>next.revision || (old.revision===next.revision && (!old.game?.until||next.game?.until)))) return;
  gameViews.set(k,next);
  const turns=state.together.turns.filter(kind=>kind!==k);
  if (next.game && !next.game.winner && next.game.turn===state.user.id) turns.push(k);
  state.together.turns=turns;
  if (tab!==k||!$("gameDesk")) return;
  const draft=$("guessInput")?.value;
  $("gameDesk").innerHTML=gameContent(k);
  if (draft&&$("guessInput")&&old?.revision===next.revision) $("guessInput").value=draft;
  if (k==="sketch") bindDrawing();
  icons();
}
let polling=false;
async function pollGame() {
  if (!state?.space||!arcadeKinds.includes(tab)||polling||document.hidden||!$("gameDesk")) return;
  const k=tab,space=state.space.id;
  polling=true;
  try {
    const next=await api("game/"+k);
    if (state?.space?.id===space) installGame(k,next);
  } catch(error) {
    if (!gameViews.has(k) && $("gameDesk")) $("gameDesk").innerHTML=blank(error.message,"wifi-off");
  } finally {polling=false;}
}
function mountGame() {
  if (tab==="sketch") bindDrawing();
  pollGame();
}
setInterval(pollGame,1200);
async function gameMove(data) {
  const k=tab;
  try {
    const next=await api("game/"+k,"POST",{revision:gameViews.get(k).revision,...data});
    if (state?.space) installGame(k,next);
  } catch(error) {
    await pollGame();
    throw error;
  }
}
Object.assign(extraActions,{
  startGame:()=>gameMove({action:"start"}),
  endGame:()=>confirm("双方的这局游戏都会结束，确定吗？")&&gameMove({action:"end"}),
  move:v=>gameMove({index:+v}),
  ink:(v,button)=>{
    pen.color=+v;
    document.querySelectorAll(".ink").forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
  },
  undo:()=>{pen.lines.pop();renderDrawing(pen.lines);},
  clearSketch:()=>{pen.lines=[];renderDrawing([]);},
  sendSketch:()=>gameMove({drawing:pen.lines,word:$("answerWord").value}),
  guess:()=>gameMove({guess:$("guessInput").value}),
  copyGame:async()=>{
    try {await navigator.clipboard.writeText(location.href); toast("链接已复制，仅配对的另一半能进入这局游戏。");}
    catch {openEditor("游戏链接",inputBox("url","复制给另一半","text",location.href,"readonly"));}
  }
});
