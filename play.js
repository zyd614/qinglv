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
Object.assign(extraPages,{kiss:kissPage,coupons:couponPage,photo:photoPage,hundred:hundredPage});
Object.assign(extraActions,{
  kiss:async()=>{await saveTogether("kiss",{});toast("想念送到了。");},
  customKiss:()=>newRecord("kiss","给你捎句话",noteBox("想说的话","message",180,"required")),
  hug:id=>newRecord("hug","回应想念",inputBox("reply","回应","text","我也想你啦！","maxlength=80 required"),d=>({...d,id})),
  coupon:()=>newRecord("coupon","送一张兑换券",inputBox("title","券名","text","抱抱券")+noteBox("使用说明")),
  redeem:id=>saveTogether("redeem",{id}),
  honor:id=>confirm("已经兑现这份承诺了吗？确认后不能再次使用。")&&saveTogether("honor",{id}),
  hundred:v=>saveTogether("hundred",{index:+v,checked:!rowsOf("hundred").some(r=>r.index===+v)}),
  challenge:uploadChallenge
});
