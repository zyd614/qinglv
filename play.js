"use strict";
const hundredGroups=[
  ["从日常开始","一起逛早市|给彼此做早餐|交换一天的歌单|穿情侣装散步|逛一次夜市|学一道新菜|整理旧照片|一起换床单|买一束鲜花|关掉手机聊一晚"],
  ["出门走走","去看日出|坐公交到终点|骑车去郊外|在江边吹风|去小镇住一晚|坐一次长途火车|逛当地菜场|收集旅行印章|去一座海岛|去对方的家乡"],
  ["小小浪漫","写一封手写信|为对方准备惊喜|看一场烟花|定制纪念日蛋糕|在雨里共撑一把伞|互挑香水|坐一次摩天轮|看一场露天电影|捡一片心形树叶|重新走一次初遇的路"],
  ["一起吃饭","包一顿饺子|烤一盘饼干|在家吃火锅|找一家老字号|做两杯特调|参加美食节|分享一个冰淇淋|搭配野餐便当|烤肉看星星|学做彼此的家乡菜"],
  ["探索自然","去露营|爬一座山|看一片花海|去果园采摘|看一场流星雨|去海边捡贝壳|拍一张彩虹|去植物园|在草地上发呆|一起堆雪人"],
  ["动手创造","画彼此的肖像|做一件陶器|扎染一件衣服|拼完一幅拼图|搭积木城堡|做一盏花灯|编一对手绳|录一首合唱|种活一盆植物|剪一段旅行视频"],
  ["城市约会","一起听现场音乐|去一次美术馆|逛旧书店|探一家小咖啡馆|参观博物馆|逛一次市集|看一场话剧|打卡城市地标|在街头拍大头贴|坐一次观光船"],
  ["并肩成长","一起跑五公里|上一堂舞蹈课|共同读一本书|学一门新语言|一起游泳|打一次羽毛球|学会拍人像|一起做志愿者|帮彼此实现一个目标|坚持早睡一周"],
  ["认真倾听","说出初见的印象|聊一件童年往事|互画理想的家|约定吵架后的暗号|列出对方十个优点|交换一个小秘密|讲讲最喜欢的回忆|给对方一次按摩|录下晚安语音|拥抱一分钟"],
  ["写给未来","存下第一笔旅行基金|定下下个生日的计划|写一封跨年信|制作时间胶囊|留一段给未来的视频|重拍第一张合照|制定共同愿望清单|为对方拍一天的照片|打印我们的纪念册|庆祝完成一百件事"]
];
function hundredPage() {
  const done=new Map(rowsOf("hundred").map(r=>[r.index,r]));
  return `<div class="stack">${panel("一起完成 "+done.size+" / 100",progress(done.size,100))}
  <div class="duo-grid">${hundredGroups.map(([name,items],g)=>panel(name,`<div class="checklist">${items.split("|").map((item,i)=>{
    const n=g*10+i,r=done.get(n);
    return `<button type="button" data-do="hundred" data-value="${n}" aria-pressed="${!!r}">${icon(r?"check-circle":"circle")} ${n+1}. ${item}
      ${r?`<small>${nameOf(r.author)} · ${r.day}</small>`:""}</button>`;
  }).join("")}</div>`)).join("")}</div></div>`;
}
function kissPage() {
  return `<div class="duo-grid">${panel(`给 ${nameOf(partner().id)}`,`<button class="pulse-heart" data-do="kiss">${icon("heart")}想你一下</button>
    <p class="sub">轻点爱心，对方打开空间就会收到。也可以给今天的心情多写一句。</p>${doBtn("customKiss","捎一句话","message-circle-heart","outline")}`)}
    ${panel("想念往来",rowsOf("kiss").map(r=>lineItem(esc(r.message),byline(r)+(r.reply?`<br>回应 · ${esc(r.reply)}`:""),
      r.reply?"":isMe(r)?"<small>已送达</small>":doBtn("hug","回应","heart","soft",r.id),avatar(state.profiles[r.author]))).join("")||blank("点一下爱心，送出第一份想念。","heart"))}</div>`;
}
function quizPage() {
  const list=rowsOf("quiz"),today=list.filter(r=>r.day===todayKey());
  const q=togetherCatalog.quiz[state.together.quiz], mine=today.find(isMe);
  const history=Object.values(Object.groupBy(list,r=>r.day)).filter(a=>a.length===2);
  const matches=history.filter(([a,b])=>a.answer===b.answer).length;
  return `<div class="duo-grid">${panel(q[0],
    `<p class="sub">${todayKey()} · ${today.length} / 2 人已作答。每天一次，选好后无法修改。</p>
    <div class="pick-answer">${q.slice(1).map((answer,i)=>`<button class="outline" data-do="quiz" data-value="${i+1}" ${mine?"disabled":""}>
    <b>${"ABCD"[i]}</b>${esc(answer)}<div>${today.filter(r=>r.answer===i+1).map(r=>avatar(state.profiles[r.author])).join("")}</div></button>`).join("")}</div>
    <h3>${today.length===2?today[0].answer===today[1].answer?"这次心有灵犀！":"不同的选择，也值得聊一聊。":mine?"等对方选好就揭晓。":"猜猜对方会选哪一个？"}</h3>`)}
    ${panel("已有 "+matches+" 次默契",history.map(pair=>{
      const answers=togetherCatalog.quiz[pair[0].index];
      return lineItem(esc(answers[0]),pair[0].day+"<br>"+pair.map(r=>nameOf(r.author)+" · "+esc(answers[r.answer])).join("<br>"));
    }).join("")||blank("揭晓后，答案会留在这里。","messages-square"))}</div>`;
}
function couponPage() {
  return `<div class="stack">${panel("把承诺送给对方","<p class='sub'>收券人申请兑换，送券人兑现后核销。每张券只能使用一次。</p>",addBtn("coupon","送一张券"))}
    <div class="portals">${rowsOf("coupon").map(r=>{
      let status=r.status==="used"?"已兑现":r.status==="pending"?"等待兑现":isMe(r)?"已送出":"待使用";
      if (!isMe(r)&&r.status==="issued") status=doBtn("redeem","申请兑换","ticket","primary",r.id);
      if (isMe(r)&&r.status==="pending") status=doBtn("honor","确认兑现","check","primary",r.id);
      return `<article class="paper stack voucher"><div class="ribbon">${icon("ticket")}${byline(r)}</div>
        <h2>${esc(r.title)}</h2><p>${esc(r.note)}</p><div>${status}</div></article>`;
    }).join("")||blank("从一张抱抱券、奶茶券或早餐券开始。","ticket")}</div></div>`;
}
const datesForTwo={
  家里:[
    ["交换导演的家庭影院","各选一部短片，关掉大灯。看完猜对方最喜欢的镜头。",0],
    ["客厅音乐会","各挑三首歌，轮流当电台主持人介绍这首歌。",0],
    ["冰箱里的晚餐","限时选三样食材，一起设计新菜，再给它起个名字。",30],
    ["甜点工作室","选购一份烘焙材料，为对方装饰一块小蛋糕。",90]
  ],
  室内:[
    ["书店寻宝","分头找一本适合对方的书，在约定的书架碰头，互读第一页。",0],
    ["展厅里的平行世界","选一个免费开放的展馆，分别选出最想带回家的展品。",0],
    ["面馆评审团","挑一家没试过的小店，互相点单，饭后写一句点评。",48],
    ["陶艺双人课","一起捏一对杯子，在杯底刻上对方的名字。",180]
  ],
  户外:[
    ["颜色散步","抽一个颜色，沿路各拍五张同色照片，再一起选封面。",0],
    ["日落收集者","带上水和一张垫子，在公园等日落，拍下同一个瞬间。",0],
    ["公园野餐","各自准备一份惊喜小吃，在树荫下一起拆开。",45],
    ["湖边骑行","租两辆车沿湖慢骑，中途停下买两杯饮料。",95]
  ]
};
function dateBoxPage() {
  const pick=viewOptions.datePick,filters=viewOptions.filters||{};
  return `<div class="duo-grid">${panel("为下一次见面抽签",`<div id="boxFilters">
    ${selectBox("budget","两人预算（元）",[["0","不花钱"],["50","50 元以内"],["100","100 元以内"],["300","300 元以内"]],filters.budget||"100")}
    ${selectBox("weather","天气",["晴朗","阴天","下雨","酷热或严寒"],filters.weather)}
    ${selectBox("place","场景",["随意","家里","室内","户外"],filters.place)}</div>
    ${doBtn("drawDate",pick?"换一个":"打开盲盒","dices","primary")}`)}
    <article class="paper stack date-result"><img src="/balloons.svg" alt="">
    ${pick?`<small>${pick[3]} · 预计 ${pick[2]} 元</small><h2>${pick[0]}</h2><p>${pick[1]}</p>
    ${doBtn("invitePick","发一张约会票","tickets","primary")}
    ${doBtn("scheduleDate","直接加入共享日历","calendar-plus","link")}`:"<h2>今天一起去哪儿？</h2><p>抽到喜欢的计划，就把时间留给彼此。</p>"+goPage("dates","查看约会票","link","tickets")}</article></div>`;
}
document.addEventListener("change",event=>{
  const filters=event.target.closest("#boxFilters");
  if (filters) {
    viewOptions.filters=Object.fromEntries(Array.from(filters.querySelectorAll("select"),s=>[s.name,s.value]));
    if (viewOptions.datePick) {
      viewOptions.datePick=null;
      renderBook();
    }
  }
});
function drawDate() {
  const {budget,weather,place}=viewOptions.filters||{budget:"100",weather:"晴朗",place:"随意"};
  const indoors=["下雨","酷热或严寒"].includes(weather);
  if (indoors && place==="户外") return toast("天气不适合户外活动，试试家里或室内吧。");
  const options=Object.entries(datesForTwo).flatMap(([key,items])=>(
    (place==="随意"||place===key)&&!(indoors&&key==="户外")?items.map(item=>[...item,key]):[]
  )).filter(p=>p[2]<=+budget && p[0]!==viewOptions.datePick?.[0]);
  viewOptions.datePick=options[Math.floor(Math.random()*options.length)];
  renderBook();
}
const challengePairs=()=>Object.groupBy(state.together.photos,r=>r.day);
function photoPage() {
  const pairs=challengePairs(), today=pairs[todayKey()]||[];
  const row=(r)=>`<figure>${imageButton(state.dailies.find(p=>p.id===r.id),"tile")}<figcaption>${nameOf(r.author)}</figcaption></figure>`;
  const frame=(day,pair)=>panel(esc(pair[0]?.subject||state.together.subject),
    `<div class="photo-pair">${Object.values(state.profiles).map(p=>{
      const r=pair.find(r=>r.author===p.id);
      return r?row(r):blank(`等待 ${p.name} 拍照`,"camera");
    }).join("")}</div><div class="paper-head"><small>${day} · ${pair.length} / 2</small>
    ${pair.length===2?doBtn("savePhoto","保存合照卡","download","primary",day):""}</div>`);
  return `<div class="stack"><div class="duo-grid">${frame(todayKey(),today)}
    ${panel("两个镜头，同一个今天",`<p>每天北京时间零点换题。各自拍一张，会同时记入你们的日常。两张到齐就能保存合照卡。</p>`+
    (today.some(isMe)?goPage("album","去相册","outline","images"):addBtn("challenge","上传今日照片")))}</div>
    <div class="duo-grid">${Object.entries(pairs).filter(([key])=>key!==todayKey()).map(([key,items])=>frame(key,items)).join("")}</div></div>`;
}
function uploadChallenge() {
  const day=todayKey(),subject=state.together.subject;
  openEditor("每日合拍 · "+subject,`<label>添加照片<input type="file" name="image" accept="image/jpeg,image/png,image/webp" required></label>
    ${noteBox("想写的话（可选）","content",400)}<p class="sub">每日限一张，和普通日常一样，发布后不能自行删除。</p>`,"发布到日常",async data=>{
      const image=await prepareImage(data.image,1280);
      if (!image) throw new Error("请先选择照片。");
      await change("dailies","POST",{challenge:day,content:`合拍 · ${subject}\n${data.content.trim()}`,image});
    });
}
Object.assign(extraPages,{kiss:kissPage,quiz:quizPage,datebox:dateBoxPage,coupons:couponPage,photo:photoPage,hundred:hundredPage});
Object.assign(extraActions,{
  kiss:async()=>{await saveTogether("kiss",{});toast("想念送到了。");},
  customKiss:()=>newRecord("kiss","给你捎句话",noteBox("想说的话","message",180,"required")),
  hug:id=>newRecord("hug","回应想念",inputBox("reply","回应","text","我也想你啦！","maxlength=80 required"),d=>({...d,id})),
  quiz:v=>saveTogether("quiz",{answer:+v,day:todayKey()}),
  coupon:()=>newRecord("coupon","送一张兑换券",inputBox("title","券名","text","抱抱券")+noteBox("使用说明")),
  redeem:id=>saveTogether("redeem",{id}),
  honor:id=>confirm("已经兑现这份承诺了吗？确认后不能再次使用。")&&saveTogether("honor",{id}),
  drawDate,
  scheduleDate:()=>editPlan(viewOptions.datePick[0],viewOptions.datePick[1]+" 预计 "+viewOptions.datePick[2]+" 元。"),
  hundred:v=>saveTogether("hundred",{index:+v,checked:!rowsOf("hundred").some(r=>r.index===+v)}),
  challenge:uploadChallenge
});
