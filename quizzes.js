"use strict";

const quizView={};
function resetQuiz() {
  Object.assign(quizView,{focus:"",filter:"all",limit:6});
}
resetQuiz();

function quizInvites() {
  const done=new Set(rowsOf("duelanswer").filter(isMe).map(r=>r.challenge));
  const daily=rowsOf("quiz").filter(r=>r.day===todayKey());
  return rowsOf("challenge").filter(q=>!isMe(q)&&!done.has(q.id)).length+
    Number(daily.length===1&&!isMe(daily[0]));
}

function quizRounds() {
  const rounds=new Map();
  function daily(key,index) {
    const [title,...options]=togetherCatalog.quiz[index];
    rounds.set(key,{key,title,options,day:key});
  }
  daily(todayKey(),state.together.quiz);
  for (const q of rowsOf("challenge"))
    rounds.set(q.id,{key:q.id,title:q.title,options:q.options,author:q.author,day:q.day});
  for (const r of state.together.rows) {
    if (r.kind!=="quiz"&&r.kind!=="duelanswer") continue;
    if (r.kind==="quiz"&&!rounds.has(r.day)) daily(r.day,r.index);
    const q=rounds.get(r.kind==="quiz"?r.day:r.challenge);
    if (!q) continue;
    q[isMe(r)?"mine":"other"]=r;
    if (q.mine&&q.other) {
      q.revealed=Math.max(q.mine.created,q.other.created);
      q.match=q.mine.answer===q.other.answer;
    }
  }
  return rounds;
}

const quizLabel=(q,index)=>"ABCD"[index-1]+" · "+q.options[index-1];
function quizResults(q) {
  const result=(r,other)=>`<article>
    <div>${avatar(state.profiles[r.author])}<b>${nameOf(r.author)}</b></div>
    <strong>${esc(quizLabel(q,r.answer))}</strong>
    ${r.reason?`<p>${esc(r.reason)}</p>`:""}
    ${r.guess?`<p class="sub">猜对方选 ${esc(quizLabel(q,r.guess))}<br>${r.guess===other.answer?"猜中了！":"猜错啦"}</p>`:""}
    ${!q.match?doBtn("quizWish","加入心愿单","plus","link",q.options[r.answer-1]):""}</article>`;
  return `<div class="quiz-outcome">
    <div class="quiz-verdict">${icon(q.match?"heart":"messages-square")}${q.match?"这次，我们选到了一起！":"两种答案，听听彼此的想法"}</div>
    <div class="quiz-pair">${result(q.mine,q.other)}${result(q.other,q.mine)}</div>
    ${q.match?doBtn("quizWish","把共同选择加入心愿单","plus","outline",q.options[q.mine.answer-1]):""}</div>`;
}

function quizBody(q) {
  if (q.revealed) return quizResults(q);
  if (q.mine) return `<div class="quiz-pair">
    <article><div>${avatar(state.user)}<b>我的答案</b></div><strong>${esc(quizLabel(q,q.mine.answer))}</strong>
    ${q.mine.reason?`<p>${esc(q.mine.reason)}</p>`:""}
    ${q.mine.guess?`<p class="sub">我猜对方选 ${esc(quizLabel(q,q.mine.guess))}</p>`:""}</article>
    <article class="quiz-locked">${icon("lock-keyhole")}<b>等对方作答</b><p class="sub">两人答完才会揭晓</p></article></div>
    <div class="quiz-foot"><p>${q.author?"对方作答前，可以撤回这道题。":"已获得 1 颗爱心，等对方在北京时间零点前作答。"}</p>
    ${q.author?doBtn("withdrawQuiz","撤回题目","undo-2","link",q.key):""}</div>`;
  return `<div class="quiz-choices">${q.options.map((option,i)=>`<button type="button" data-do="pickQuiz" data-round="${q.key}" data-value="${i+1}">
    <b>${"ABCD"[i]}</b><span>${esc(option)}</span></button>`).join("")}</div>
    <div class="quiz-foot"><p>${icon("lock-keyhole")}${q.other?"对方已答，等你揭晓":"选好后可以再确认，双方答完才揭晓"}</p>
    ${q.author?"":`<span>${icon("heart")}答题 +1</span>`}</div>`;
}

function quizStats(history) {
  const matches=history.filter(q=>q.match).length;
  const guesses=history.filter(q=>q.mine.guess);
  const correct=guesses.filter(q=>q.mine.guess===q.other.answer).length;
  const rate=history.length?Math.round(matches*100/history.length):0;
  return `<aside class="paper quiz-stats">
    <h2>我们的默契</h2>
    <div class="quiz-report">
      <div class="quiz-meter">
        <svg aria-hidden="true" viewBox="0 0 120 120" fill="none">
          <circle cx="60" cy="60" r="52" stroke="var(--tint)"/>
          <circle cx="60" cy="60" r="52" stroke="var(--accent)" pathLength="100" stroke-dasharray="${rate} 100" stroke-linecap="${rate?"round":"butt"}"/>
        </svg>
        <div><b>${history.length?rate+"%":"—"}</b><p>同选率</p></div>
      </div>
      <div class="quiz-totals"><p>一起答完<b>${history.length} 题</b></p><p>选得一样<b>${matches} 次</b></p>
        <p>我猜中了<b>${guesses.length?correct+" / "+guesses.length:"—"}</b></p></div>
    </div>
    <p class="sub">${history.length?"只统计两人都已作答的题目。":"第一题揭晓后，就能看到同选率。"}</p>
  </aside>`;
}

function quizSwitch(action,items,current,label) {
  return `<div class="quiz-switch" role="group" aria-label="${label}">${items.map(([key,title])=>
    `<button type="button" data-do="${action}" data-value="${key}" aria-pressed="${key===current}">${title}</button>`).join("")}</div>`;
}
function quizHistory(history) {
  const {filter,limit}=quizView;
  const list=history.filter(q=>filter==="all"||q.match===(filter==="same"));
  return `<section class="paper quiz-history"><div class="paper-head">
    <h2>默契回顾</h2>${quizSwitch("quizFilter",[["all","全部"],["same","选得一样"],["diff","各有想法"]],filter,"筛选回顾")}</div>
    ${list.length?list.slice(0,limit).map(q=>`<button type="button" class="quiz-log" data-do="reviewQuiz" data-value="${q.key}">
      <span class="${q.match?"same":""}">${icon(q.match?"heart":"messages-square")}</span>
      <div><p>${esc(q.title)}</p><p class="sub">${stampDay(q.revealed)} · ${q.author?"专属题":"每日一题"} · ${q.match?"选得一样":"各有想法"}</p></div>
      <b>${"ABCD"[q.mine.answer-1]} / ${"ABCD"[q.other.answer-1]}</b>${icon("chevron-right")}</button>`).join(""):
      blank(history.length?"还没有符合筛选条件的题目。":"双方答完的题目和想说的话，会留在这里。","messages-square")}
    ${list.length>limit?doBtn("olderQuiz","查看更多","chevron-down","link"):""}</section>`;
}

function quizPage() {
  const rounds=quizRounds(),all=[...rounds.values()];
  const history=all.filter(q=>q.revealed).sort((a,b)=>b.revealed-a.revealed);
  const pending=all.filter(q=>q.author&&!q.revealed);
  const first=pending.find(q=>!q.mine);
  const today=rounds.get(todayKey());
  const q=rounds.get(quizView.focus)||first||(today.mine&&pending[0])||today;
  quizView.focus=q.key;
  const custom=first||pending[0]||history.find(q=>q.author);
  const tabs=[[todayKey(),"每日一题"]];
  if (custom) tabs.push([q.author?q.key:custom.key,"专属题"+(pending.length?" · "+pending.length:"")]);
  const queue=pending.filter(r=>r!==q);
  return `<div class="stack" id="quizDesk">
    <header class="quiz-intro"><h1>默契挑战</h1>${doBtn("createQuiz","我来出题","plus","primary")}</header>
    <div class="quiz-tools">${quizSwitch("showQuiz",tabs,q.key,"选题")}
      <div class="quiz-ready">${[[state.user,q.mine],[partner(),q.other]].map(([user,done])=>
        `<span title="${esc(user.name)}${done?"已作答":"待作答"}">${avatar(user)}${done?icon("check"):""}</span>`).join("")}
        <small>${q.revealed?"已揭晓":q.mine?"等对方":q.other?"轮到你":"待作答"} · ${Number(!!q.mine)+Number(!!q.other)}/2</small>
      </div>
    </div>
    <div class="quiz-grid">
      <section class="paper quiz-sheet">
        <header><div><p>${q.author?nameOf(q.author)+" 出题":"每日一题"} · ${q.day.replaceAll("-",".")}</p>
          <h2>${esc(q.title)}</h2></div>
          <div aria-hidden="true" class="quiz-art"><i>A</i><i>B</i>${icon("sparkles")}</div></header>
        ${quizBody(q)}
      </section>${quizStats(history)}
    </div>
    ${queue.length?panel("还有 "+queue.length+" 道专属题",`<div class="quiz-queue">${queue.map(r=>
      `<button type="button" data-do="showQuiz" data-value="${r.key}"><b>${r.mine?"等对方":"轮到我"}</b><p>${esc(r.title)}</p>${icon("chevron-right")}</button>`).join("")}</div>`):""}
    ${quizHistory(history)}
  </div>`;
}

function quizFields(options,selected) {
  const answers=options.map((value,i)=>[i+1,"ABCD"[i]+" · "+value]);
  return `<div class="quiz-fields">${selectBox("answer","我的选择",[["","请选择"],...answers],selected)}
    ${selectBox("guess","猜对方选什么",[["","不猜了"],...answers])}</div>
    ${noteBox("为什么这样选？（选填）","reason",120)}
    <p class="sub">确认后不能改答案。双方答完，才能看到彼此的选择、猜测和理由。</p>`;
}
const quizSheet=data=>({answer:+data.answer,guess:data.guess?+data.guess:null,reason:data.reason});
function pickQuiz(choice,button) {
  const q=quizRounds().get(button.dataset.round);
  if (!q||q.mine) return;
  openEditor("确认答案",`<p class="quiz-title">${esc(q.title)}</p>`+quizFields(q.options,+choice),
    "确认提交",async data=>{
      quizView.focus=q.key;
      const sheet=quizSheet(data);
      if (q.author) await saveTogether("duelanswer",{id:q.key,...sheet});
      else await saveTogether("quiz",{day:q.day,...sheet});
      toast(quizRounds().get(q.key)?.revealed?"答案揭晓了！":"答好了，等对方来揭晓。");
    });
  $("editor").elements.answer.required=true;
}

function createQuiz() {
  const letters=[..."ABCD"];
  const ideas=[
    ["下一次约会，想把半天留给什么？","坐轮渡","逛花市","学做甜点","一起看展"],
    ["忙了一整天，你最想要什么？","一个拥抱","安静待一会儿","吃点好吃的","听我说说话"],
    ["如果能重播一个瞬间，你会选？","第一次见面","第一次牵手","第一次旅行","第一次一起做饭"]
  ];
  openEditor("给对方出一道题",`<div class="quiz-maker">
    <div class="quiz-hints"><span>找点灵感</span>${["约会","陪伴","回忆"].map((s,i)=>`<button type="button" data-idea="${i}">${s}</button>`).join("")}</div>
    ${inputBox("title","题目","text","","required maxlength=100 placeholder='想知道对方怎么选？'")}
    <div class="quiz-fields">${letters.map((key,i)=>inputBox(key,`选项 ${key}${i>1?"（选填）":""}`,"text","",`maxlength=40 ${i<2?"required":""}`)).join("")}</div>
    ${quizFields([],0)}</div>`,"出题并提交我的答案",async data=>{
      const options=letters.map(key=>data[key].trim());
      while (options.length>2&&!options.at(-1)) options.pop();
      const before=new Set(rowsOf("challenge").map(r=>r.id));
      await saveTogether("challenge",{title:data.title,options,...quizSheet(data)});
      const added=rowsOf("challenge").find(q=>isMe(q)&&!before.has(q.id));
      if (added&&tab==="quiz") showQuiz(added.id);
      toast("已出题，等对方来答。");
    });
  const fields=$("editor").elements;
  fields.answer.required=true;
  // Keep letter positions fixed so removing an option never silently changes a choice.
  function updateChoices() {
    const values=letters.map(key=>fields[key].value.trim());
    fields.D.setCustomValidity(values[3]&&!values[2]?"请先填写选项 C，或把这个选项移到 C。":"");
    for (const select of [fields.answer,fields.guess]) {
      const value=select.value;
      select.length=1;
      values.forEach((option,i)=>{
        if (option) select.add(new Option(letters[i]+" · "+option,String(i+1)));
      });
      select.value=values[+value-1]?value:"";
    }
  }
  letters.forEach(key=>fields[key].oninput=updateChoices);
  for (const button of $("fields").querySelectorAll("[data-idea]")) button.onclick=()=>{
    if (["title",...letters,"reason"].some(key=>fields[key].value)&&!confirm("换用这个题目？会替换当前题目、选项和答案。")) return;
    const [title,...options]=ideas[button.dataset.idea];
    fields.namedItem("title").value=title;
    letters.forEach((key,i)=>fields[key].value=options[i]);
    fields.answer.value=fields.guess.value=fields.reason.value="";
    updateChoices();
  };
}
function showQuiz(key) {
  quizView.focus=key;
  renderBook();
  document.querySelector(".quiz-tools").scrollIntoView({block:"nearest"});
}
function reviewQuiz(key) {
  const q=quizRounds().get(key);
  if (!q?.revealed) return;
  openEditor("答案回顾",`<p class="sub">${stampDay(q.revealed)} · ${q.author?nameOf(q.author)+" 出题":"每日一题"}</p>
    <p class="quiz-title">${esc(q.title)}</p>${quizResults(q)}
    <div class="quiz-all">${q.options.map((_,i)=>`<p>${esc(quizLabel(q,i+1))}</p>`).join("")}</div>`);
}
Object.assign(extraPages,{quiz:quizPage});
Object.assign(extraActions,{
  pickQuiz,createQuiz,reviewQuiz,showQuiz,
  quizWish:value=>editWish(null,value),
  quizFilter:value=>{quizView.filter=value;quizView.limit=6;renderBook();},
  olderQuiz:()=>{quizView.limit+=6;renderBook();},
  withdrawQuiz:async id=>{
    if (!confirm("撤回后，这道专属题和你的答案将一起删除，无法恢复。确定撤回？")) return;
    await saveTogether("cancelchallenge",{id});
    toast("专属题已撤回。");
  }
});
