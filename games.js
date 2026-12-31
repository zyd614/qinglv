const {randomInt} = require("node:crypto");
const {integer,requireValue} = require("./together");

function five(board, index) {
  const x=index%15, y=Math.floor(index/15);
  return [[1,0],[0,1],[1,1],[1,-1]].some(([dx,dy])=>{
    let length=1;
    for (const sign of [-1,1]) {
      let i=x+dx*sign, j=y+dy*sign;
      while (i>=0 && i<15 && j>=0 && j<15 && board[15*j+i]===board[index]) {
        length++;
        i+=dx*sign;
        j+=dy*sign;
      }
    }
    return length>=5;
  });
}

function start(kind,me) {
  const base={first:me,turn:me,winner:""};
  if (kind==="gomoku") return {...base,board:Array(225).fill(0),last:-1,moves:[]};
  if (kind==="sketch") return {...base,guesses:[]};
  const deck=Array.from({length:16},(_,i)=>i%8);
  for (let i=deck.length-1;i>0;i--) {
    const j=randomInt(i+1);
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return {...base,deck,score:[0,0],flipped:[],matched:[],until:0};
}

function play(kind,g,me,other,b,text) {
  requireValue(g && !g.winner && g.turn===me,"请等对方出招。",409);
  if (kind==="sketch") {
    if (!g.drawing) {
      const {drawing}=b;
      requireValue(Array.isArray(drawing) && drawing.length>0 && drawing.length<=160,"请画出题目。");
      for (const line of drawing) {
        requireValue(Array.isArray(line) && line.length>=3 && line.length%2===1);
        integer(line[0],0,4);
        for (let i=1;i<line.length;i++) integer(line[i],0,i%2?600:400);
      }
      g.drawing=drawing;
      g.word=text(b.word,16);
      g.turn=other;
    } else {
      const guess=text(b.guess,16);
      g.guesses.push(guess);
      if (guess.toLowerCase()===g.word.toLowerCase()) g.winner=me;
      else if (g.guesses.length>=8) g.winner="over";
    }
    return;
  }
  if (kind==="gomoku") {
    const i=integer(b.index,0,224);
    requireValue(!g.board[i],"此处已有棋子。",409);
    g.board[i]=me===g.first?1:2;
    g.last=i;
    g.moves?.push(i);
    g.turn=other;
    if (five(g.board,i)) g.winner=me;
    else if (g.board.every(Boolean)) g.winner="draw";
    return;
  }
  const i=integer(b.index,0,15);
  requireValue(!g.until && !g.flipped.includes(i) && !g.matched.includes(i),"请再选一张牌。",409);
  g.flipped.push(i);
  if (g.flipped.length<2) return;
  if (g.deck[i]===g.deck[g.flipped[0]]) {
    g.matched.push(...g.flipped);
    g.flipped=[];
    g.score[me===g.first?0:1]++;
    if (g.matched.length===16) g.winner=g.score[0]===g.score[1]?"draw":
      ((g.score[0]>g.score[1])===(me===g.first)?me:other);
  } else {
    g.until=Date.now()+2500;
    g.turn=other;
  }
}

function gameRequest(store,user,kind,method,b,text,seen) {
  const space=user.space_id, me=user.id;
  requireValue(space,"请先完成配对。",403);
  const row=store.one("SELECT revision,data FROM game_tables WHERE space_id=? AND kind=?",space,kind);
  let revision=row?.revision||0;
  // A mismatched pair can flip back without a new move. Always send the board for that poll.
  if (method==="GET"&&seen===String(revision)&&kind!=="memory") return {revision,unchanged:true};
  let game=row?JSON.parse(row.data):null;
  if (method==="GET"&&seen===String(revision)&&!game?.until) return {revision,unchanged:true};
  if (game?.until && Date.now()>=game.until) {
    game.flipped=[];
    game.until=0;
  }
  if (method==="POST") {
    requireValue(b.revision===revision,"棋局已有变化，请刷新。",409);
    const other=store.one("SELECT user_id AS id FROM members WHERE space_id=? AND active=1 AND user_id<>?",space,me).id;
    if (b.action==="start") {
      requireValue(!game || game.winner,"这一局还在进行。",409);
      game=start(kind,kind==="sketch" && game ? (game.first===me?other:me) : me);
    } else if (b.action==="end") {
      requireValue(game && !game.winner,"游戏未开始。",409);
      game.winner="over";
    } else play(kind,game,me,other,b,text);
    store.run("INSERT OR REPLACE INTO game_tables VALUES(?,?,?,?)",space,kind,++revision,JSON.stringify(game));
  }
  // Never serialize the hidden deck or a live drawing's solution to the guesser.
  if (game?.deck) game.deck=game.deck.map((v,i)=>game.flipped.includes(i)||game.matched.includes(i)?v:null);
  if (game?.word && me!==game.first && !game.winner) delete game.word;
  return {revision,game};
}

module.exports={gameRequest};
