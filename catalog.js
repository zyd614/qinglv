"use strict";

// This catalog is also used by the static page builder and the server's input validators.
const togetherCatalog = {
  pages: {
    home:["首页","house",""],
    record:["记录","book-open",""],
    play:["一起玩","gamepad-2",""],
    life:["生活","coffee",""],
    mine:["我的","user-round",""],
    dailies:["日常","notebook-pen","record","沿时间线翻阅手记"],
    album:["相册","images","record","把喜欢的照片收在一起"],
    messages:["信箱","mail","record","图文、语音、引用回复和每日问答"],
    yearbook:["年度回忆册","book-heart","record","一月一页，珍藏这一年"],
    letters:["时光邮局","mailbox","record","写给此刻的你，也写给未来的我们"],
    trips:["旅行足迹","map-pinned","record","把走过的城市连成地图，把回忆做成明信片"],
    songs:["音乐空间","disc-3","record","两个人的歌单，隔着距离一起听"],
    memories:["那年今日","history","record","再读往年这一天的手记"],
    review:["恋爱月报","chart-no-axes-column","record","每月留下的小习惯"],
    year:["年度报告","calendar-heart","record","把一整年装进口袋"],
    book:["纪念册","book-heart","record","导出整本图文手记"],
    room:["相遇小屋","house","play","种树、养猫和添置家具"],
    gifts:["惊喜礼盒","gift","play","留一份到日子才能拆的惊喜"],
    kiss:["想你一下","heart","play","轻轻告诉对方，我想你了"],
    quiz:["默契挑战","messages-square","play","每天答一题，也可以给对方出一道专属题。"],
    datebox:["约会盲盒","dices","play","选好预算和天气就出发"],
    coupons:["恋爱兑换券","ticket","play","给对方一份专属承诺"],
    photo:["每日拍照","camera","play","一人一张，拼成今天"],
    hundred:["恋爱 100 件事","list-checks","play","从一件小事开始打勾"],
    memory:["翻牌配对","grid-2x2","play","记住牌面，找出八对图案"],
    sketch:["你画我猜","pencil-ruler","play","轮流出题，画出那个词"],
    gomoku:["五子棋","circle-dot","play","黑白对弈，五子连珠"],
    calendar:["共享日历","calendar-days","life","安排见面和纪念日"],
    dates:["双人约会票","tickets","life","约好时间，一起收藏每次见面"],
    distance:["两地之间","map-pinned","life","双方同意后，看看相距多远"],
    events:["纪念日","calendar-heart","life","自定义倒数与提前提醒"],
    ledger:["情侣账本","wallet","life","月度支出和旅行预算"],
    goals:["共同存钱罐","piggy-bank","life","看看离梦想还有多远"],
    moods:["心情日历","smile","life","记录心情，给对方一个拥抱"],
    wishes:["心愿单","sparkles","life","把心愿变成下一次约会"],
    milestone:["相伴里程碑","flag","life","第 100、520、1314 天"],
    profile:["个人资料","user-round","mine","头像、昵称和生日"],
    privacy:["数据与隐私","shield-check","mine","查看额度、导出资料和恢复记录"],
    theme:["空间装扮","palette","mine","配色、字体、插画和私人背景"],
    install:["添加到桌面","smartphone","mine","从手机或电脑桌面打开相遇"],
    awards:["相伴徽章","award","mine","收藏一路走来的成就"],
    inbox:["消息与提醒","bell","mine","站内通知、反馈和邮件设置"],
    pairing:["配对管理","heart-handshake","mine","查看当前配对和解绑进度"]
  },
  stationery:{peach:["春日花信","flower-2"],ocean:["海边来信","waves"],pine:["山野手记","trees"],night:["星夜密语","moon-star"]},
  themeSong:{id:"seaside",title:"海风来信",artist:"相遇 · 原创试听曲",duration:36.5,
    track:"/seaside-letter.mp3",note:"当钢琴和吉他遇见，就像我们在海边的车站碰面。"},
  reactions:["❤️","🥰","😂","🥹","🤗","👍","😘","🌷"],
  quiz:[
    ["只有一天假期，你会选？","睡到自然醒","坐上早班车","在家做顿饭","临时去海边"],
    ["想住一晚的地方？","湖畔木屋","山顶帐篷","海边民宿","城市高楼"],
    ["晚餐后最想一起做什么？","散步","看电影","打游戏","吹风聊天"],
    ["想和对方学一门手艺？","做陶器","烘焙","弹吉他","摄影"],
    ["如果一起开家店？","书店","咖啡馆","花店","面包房"],
    ["更想收到哪种惊喜？","一束花","手写信","一桌菜","一张车票"],
    ["哪一刻最适合拥抱？","清晨醒来","分别前","下班后","睡前"],
    ["选一段旅途的背景音？","爵士","民谣","摇滚","只听风声"],
    ["下一张合照在哪里拍？","路边小店","夕阳下","家门口","游乐园"],
    ["两个人能养一只小动物？","猫","狗","兔子","小鱼"],
    ["第一次露营最想带什么？","望远镜","吊床","相机","吉他"],
    ["周末一起去逛什么？","菜市场","博物馆","旧书摊","公园"],
    ["最想一起回到哪个季节？","春","夏","秋","冬"],
    ["一起变老以后呢？","环游世界","种菜养花","开家小店","每天散步"]
  ],
  challenges:["窗外的天空","今天的第一口","手边的蓝色","脚下的路","藏起来的爱心","今天的光影","最舒服的角落","身边的圆形","回家的路灯","你想带我去的地方","桌上的小物","一张倒影","看到的花草","今天的笑脸","特别的门牌","喜欢的颜色","晚饭时分","想分享的风景","一抹绿色","一双鞋","夜色里的光"],
  seasons:["spring","summer","autumn","winter"],
  items:{
    flowers:["窗边花盆",2,"flower-2"], bench:["双人长椅",4,"armchair"], cat:["橘猫团团",6,"cat"],
    lights:["星光灯串",5,"sparkles"], swing:["树下秋千",8,"wind"], ball:["猫咪毛线球",3,"circle-dot"],
    scarf:["猫咪小围巾",4,"ribbon"],winter:["雪中小屋",10,"snowflake"],
    autumn:["金色秋日",10,"leaf"], spring:["樱花时节",10,"flower"], summer:["夏日原野",10,"sun"]
  },
  rewards:{diary:["写日常",2],answer:["回答今日一问",2],kiss:["送出想念",1],water:["给树浇水",1],feed:["喂猫",1],brush:["梳毛",1],playcat:["陪玩",1],quiz:["默契挑战",1],photo:["每日拍照",2],date:["完成约会",3],hundred:["完成一件小事",2]}
};
function pagePath(key) {
  if (key==="home") return "/";
  const group=togetherCatalog.pages[key][2];
  return "/"+(group?group+"/":"")+key+"/";
}
if (typeof module !== "undefined") module.exports={togetherCatalog,pagePath};
