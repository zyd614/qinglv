"use strict";
const catTasks={feed:["喂食","fish"],brush:["梳毛","brush"],playcat:["陪玩","volleyball"]};
function petName() {return rowsOf("petname")[0]?.name||"团团";}
function petPanel(hasCat) {
  if (!hasCat) return panel("等一只小猫回家",`<p>攒够 6 颗爱心，就能一起领养橘猫。你们可以给它起名字，每天分工照顾它。</p>`,
    doBtn("buy","领养橘猫","cat","soft","cat"));
  const {growth,tasks}=state.together;
  const care=tasks.filter(t=>Object.hasOwn(catTasks,t.task));
  const count=Object.keys(catTasks).reduce((sum,k)=>sum+(growth[k]||0),0);
  const level=count>=60?"形影不离":count>=20?"亲密伙伴":count>=5?"渐渐熟悉":"初来乍到";
  const threshold=[5,20,60].find(n=>n>count);
  return panel(esc(petName())+" 的一天",`<div class="cat-level">
    <b>${icon("paw-print")}${level}</b><small>一起照料 ${count} 次</small>
    ${progress(count,threshold||count)}<p>${threshold?`再照料 ${threshold-count} 次，和它更亲近。`:"它已经很信任你们了。"}</p></div>
    <div class="pet-pair">${[state.user,partner()].map(p=>{
      const done=care.filter(t=>t.author===p.id).map(t=>catTasks[t.task][0]);
      return lineItem(esc(p.name),done.join(" · ")||"今天还没有照料","",avatar(p));
    }).join("")}</div>
    <div class="cat-actions">${Object.entries(catTasks).map(([k,[label,glyph]])=>
      care.some(t=>isMe(t)&&t.task===k)?`<span>${icon("check")}${label}</span>`:doBtn(k,label,glyph,"soft")).join("")}</div>`,
    doBtn("petname","改名","pen-line","link"));
}
const wraps={rose:"莓果红",sea:"海盐蓝",sun:"蜂蜜金"};
function giftArt(wrap,opened=false) {
  return `<div class="parcel ${wrap} ${opened?"unwrapped":""}" aria-hidden="true"><i></i><b></b><span></span>${icon("heart")}</div>`;
}
function giftPage() {
  const gifts=rowsOf("gift"),today=todayKey();
  const next=upcoming().find(e=>e.type==="event"&&e.diff>=0);
  const nearest=gifts.filter(g=>!g.opened&&!isMe(g)).sort((a,b)=>a.day.localeCompare(b.day))[0];
  const list=gifts.map(r=>{
    const mine=isMe(r),ready=r.day<=today,opened=!!r.opened;
    const title=opened||mine?r.title:"一份未拆的惊喜";
    const label=opened?`${time(r.opened)} 已拆开`:ready?(mine?"等待对方拆开":"今天可以拆开了"):`还要等 ${daysFrom(r.day)} 天`;
    const button=opened?"":mine?doBtn("withdraw","撤回","undo-2","link",r.id):
      ready?doBtn("unwrap","拆礼物","gift","primary",r.id):"";
    return `<article class="paper present">${giftArt(r.wrap,opened)}
      <div><small>${mine?"我送出的":nameOf(r.author)+" 送来的"} · ${esc(label)}</small>
      <h3>${esc(title)}</h3><p>${esc(r.content||"")}</p>
      <div class="paper-head"><small>${r.day} · 拆封日</small>${button}</div></div></article>`;
  }).join("");
  return `<div class="stack"><section class="paper gift-intro"><div>
    <div class="ribbon">${icon("calendar-heart")} ${next?esc(next.label):"礼物不一定要等到纪念日"}</div>
    <h2>留给 ${nameOf(partner().id)} 的惊喜</h2>
    <p>写一句想说的话，或许下一次约会。到约定那天，由对方亲手拆开。</p>
    <div class="quick">${doBtn("gift","准备礼物","gift","primary")}${goPage("events","看纪念日","link","calendar-days")}</div>
    </div>${giftArt(nearest?.wrap||"rose")}</section>
    ${list?`<div class="duo-grid">${list}</div>`:blank("还没有礼盒，送出第一份小惊喜吧。","package-open")}</div>`;
}
function giftEditor(day) {
  const occasions=upcoming().filter(e=>e.diff>=0&&e.type==="event").slice(0,12);
  const presets=[["","自己选日期"],...occasions.map(e=>[e.target,e.title+" · "+e.target])];
  openEditor("准备惊喜",`${inputBox("title","礼物名称")}
    ${noteBox("卡片内容","content",600,"required")}
    ${selectBox("wrap","选择包装",Object.entries(wraps),"rose")}
    ${selectBox("occasion","选一个纪念日",presets,day||"")}
    ${inputBox("day","拆封日期","date",day||todayKey(),`required min="${todayKey()}"`)}
    <p class="sub">这是一张数字心意卡。对方拆开前看不到名称和内容，拆开后不能撤回。按北京时间计算。</p>`,
    "送出礼盒",async({title,content,wrap,day})=>{
      await saveTogether("gift",{title,content,wrap,day});
      toast("礼盒已送出。");
    });
  const fields=$("editor").elements;
  fields.occasion.onchange=()=>{if(fields.occasion.value) fields.day.value=fields.occasion.value;};
  fields.day.onchange=()=>{fields.occasion.value="";};
}
function yearbookPage() {
  const year=String(viewOptions.year||todayKey().slice(0,4));
  const months=Array.from({length:12},(_,i)=>{
    const key=year+"-"+pad(i+1);
    const diaries=state.dailies.filter(r=>stampDay(r.createdAt).startsWith(key)).reverse();
    const letters=state.messages.filter(r=>stampDay(r.createdAt).startsWith(key));
    const trips=rowsOf("trip").filter(r=>r.day.startsWith(key));
    const fulfilled=state.wishes.filter(r=>r.finished&&stampDay(r.finished).startsWith(key));
    const presents=rowsOf("gift").filter(r=>r.opened&&stampDay(r.opened).startsWith(key));
    const dates=rowsOf("meet").filter(r=>r.status==="done"&&r.slot.day.startsWith(key));
    const photos=diaries.filter(r=>r.image);
    const moment=diaries.find(r=>r.content);
    const count=diaries.length+letters.length+trips.length+fulfilled.length+presents.length+dates.length;
    return {num:i+1,count,photos,diaries,letters,trips,fulfilled,presents,dates,moment};
  }).filter(m=>m.count>0);
  const at=Math.min(viewOptions.leaf||0,months.length);
  const pics=months.flatMap(m=>m.photos);
  const splash=`<article class="folio front"><div class="folio-art">${pics.length?imageButton(pics[0],"tile"):'<img src="/landscape.svg" alt="湖畔晚霞">'}</div>
    <div class="folio-type"><small>相遇　/　${year}</small><h2>我们这一年</h2>
    <b>${nameOf(state.user.id)}　♡　${nameOf(partner().id)}</b>
    <p>${months.length?`有 ${months.length} 个月留下了记录，珍藏了 ${pics.length} 张照片。`:"这一年还没有记录。换个年份，或从今天开始写一篇日常。"}</p>
    ${months.length?doBtn("leaf","开始翻阅","book-open","primary no-print",1):goPage("dailies","打开日常","link no-print","pen-line")}</div></article>`;
  const leaves=months.map(m=>{
    const lines=[...m.dates.map(t=>"赴约 · "+t.title),...m.trips.map(t=>"去过 · "+t.title),...m.fulfilled.map(w=>"实现了 · "+w.content),
      ...m.presents.map(g=>"拆开了 · "+g.title)];
    return `<article class="folio"><div class="folio-art ${m.photos.length>1?"mosaic":""}">${
      m.photos.length?m.photos.slice(0,3).map(p=>imageButton(p,"tile")).join(""):`<img alt="" src="/${m.num<=6?"bloom":"harbor"}.svg">`}</div>
      <div class="folio-type"><small>${year}　/　${pad(m.num)}</small><h2>${m.num} 月的我们</h2>
      <b>${m.diaries.length} 篇日常　${m.letters.length} 条留言　${m.photos.length} 张照片</b>
      ${m.moment?`<blockquote>${esc(m.moment.content.slice(0,130))}${m.moment.content.length>130?"…":""}<small>${nameOf(m.moment.author)} · ${stampDay(m.moment.createdAt)}</small></blockquote>`:""}
      ${lines.slice(0,3).map(s=>`<p>${esc(s)}</p>`).join("")}</div></article>`;
  });
  return `<div class="stack"><div class="folio-tools no-print">
    <div class="quick">${doBtn("albumYear","上一年","chevron-left","icon",-1)}<b>${year} 年</b>${doBtn("albumYear","下一年","chevron-right","icon",1)}</div>
    ${months.length?doBtn("print","保存整本","download","outline"):""}</div>
    <div id="printView" class="yearbook">${[splash,...leaves].map((html,i)=>`<section class="${i===at?"current":""}">${html}</section>`).join("")}</div>
    <div class="folio-tools no-print">${at?doBtn("leaf","上一页","arrow-left","link",at-1):"<span></span>"}
    <small>${at+1} / ${months.length+1}</small>${at<months.length?doBtn("leaf","下一页","arrow-right","link",at+1):at?doBtn("leaf","回封面","book","link",0):"<span></span>"}</div>
    <p class="sub no-print">按有记录的月份成册，每月精选至多三张照片和一段手记。保存时选择「另存为 PDF」，可保留整本内容。</p></div>`;
}
Object.assign(extraPages,{gifts:giftPage,yearbook:yearbookPage});
Object.assign(extraActions,{
  petname:()=>openEditor("给橘猫取名",inputBox("name","你们想怎么叫它？","text",petName(),"required maxlength=10"),"保存名字",data=>saveTogether("petname",data)),
  brush:()=>saveTogether("brush",{}),playcat:()=>saveTogether("playcat",{}),
  starlight:async()=>{
    if (!rowsOf("starlight").length) await saveTogether("starlight",{});
    openEditor("藏在天空里的信",`<div class="sky-secret">${icon("sparkles")}<h2>你们点亮了一片星空</h2>
      <p>那天，你们各自带来一壶水。树长高了一点，星星也近了一点。</p>
      <small>${esc(rowsOf("starlight")[0].day)} · 小屋的第一枚星章</small></div>`);
  },
  gift:giftEditor,
  unwrap:async id=>{
    await saveTogether("unwrap",{id});
    const gift=rowsOf("gift").find(g=>g.id===id);
    if (gift) openEditor("拆开惊喜",`<div class="reveal">${giftArt(gift.wrap,true)}<h2>${esc(gift.title)}</h2><p>${esc(gift.content)}</p></div>`);
  },
  withdraw:id=>{if(confirm("撤回这份尚未拆开的礼物？")) return saveTogether("withdraw",{id});},
  leaf:n=>{viewOptions.leaf=Number(n);renderBook();},
  albumYear:n=>{viewOptions.leaf=0;extraActions.yearJump(n);}
});
