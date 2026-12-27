"use strict";
// Shared by the collection and the server. A pin never confers an achievement.
function sharedBadges(data) {
  const {space,prompt,dailies,messages,wishes,together}=data;
  const rows=kind=>together.rows.filter(r=>r.kind===kind);
  const day=ms=>new Date(ms+28800000).toISOString().slice(0,10);
  const paired=list=>{
    const people=new Map();
    for (const r of list) {
      if (!people.has(r.day)) people.set(r.day,new Set());
      people.get(r.day).add(r.author);
    }
    return [...people].filter(([,ids])=>ids.size===2).map(([key])=>key);
  };
  const all=[];
  function add(group,key,name,glyph,page,hint,goal,dates) {
    const count=dates.length,earned=count>=goal;
    const date=earned?dates.filter(Boolean).sort()[goal-1]||"":"";
    all.push({group,key,name,glyph,page,hint,goal,count,earned,date});
  }
  const books=dailies.map(r=>day(r.createdAt));
  const home=paired(rows("housework"));
  const stays=paired(rows("checkin"));
  add("记录","diary","第一篇手记","book-heart","dailies","写下第一篇日常",1,books);
  add("记录","month","三十个日子","calendar-days","dailies","在不同的日子写日常",30,[...new Set(books)]);
  add("记录","letter","第一封信","mail","messages","在信箱留下一条消息",1,messages.map(r=>day(r.createdAt)));
  add("记录","pairphoto","同一天的光","camera","photo","同一天各拍一张每日照片",1,paired(together.photos));
  add("记录","album","拾光成集","images","album","收集十张日常照片",10,dailies.filter(r=>r.image).map(r=>day(r.createdAt)));
  const notes=rows("epilogue").filter(r=>r.note);
  const years=[...new Set(notes.map(r=>r.year))];
  add("记录","annual","写在卷末","feather","yearbook","为同一年各写一段寄语",1,years.map(y=>notes.filter(r=>r.year===y)).filter(list=>list.length===2).map(list=>day(Math.max(...list.map(r=>r.updated)))));
  add("生活","wish","心愿成真","sparkles","wishes","一起实现一个心愿",1,wishes.filter(w=>w.completed).map(w=>w.finished?day(w.finished):""));
  add("生活","trip","出发吧","map-pin","trips","留下第一条旅行足迹",1,rows("trip").map(r=>day(r.created)));
  add("生活","date","如约而至","tickets","dates","完成一次双人约会",1,rows("meet").filter(r=>r.status==="done").map(r=>day(r.updated)));
  add("生活","hundred","十件小事","list-checks","hundred","在恋爱百件事里勾选十件",10,rows("hundred").map(r=>r.day));
  add("小屋","cat","家有毛球","cat","room","领养小屋的橘猫",1,rows("item").filter(r=>r.item==="cat").map(r=>day(r.created)));
  add("小屋","stars","星空来信","moon-star","room","同日浇水后，轻点庭院的太阳或月亮",1,rows("starlight").map(r=>r.day));
  add("小屋","home","小屋管家","house","room","两人同日照料小屋，累计三天",3,home);
  add("相伴","stay","相伴七日","coffee","companion","两人同日打卡，累计七天",7,stays);
  const days=Math.max(1,1+(Date.parse(prompt.day)-Date.parse(space.since))/86400000);
  for (const n of [100,365,520,1314]) {
    all.push({group:"相伴",key:"day"+n,name:n+" 天",glyph:"heart",page:"milestone",hint:`一起走过 ${n} 天`,
      goal:n,count:days,earned:days>=n,date:days>=n?new Date(Date.parse(space.since)+(n-1)*86400000).toISOString().slice(0,10):""});
  }
  return all;
}
if (typeof module!=="undefined") module.exports=sharedBadges;
