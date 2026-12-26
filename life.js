"use strict";
const viewMonth=()=>viewOptions[tab]||todayKey().slice(0,7);
function monthJump() {
  return `<div class="quick">${doBtn("jump","上个月","chevron-left","icon",-1)}
    <b>${viewMonth().replace("-"," 年 ")} 月</b>${doBtn("jump","下个月","chevron-right","icon",1)}
    ${doBtn("jump","本月","","link",0)}</div>`;
}
function moodPage() {
  const month=viewMonth(),start=month+"-01",selection=viewOptions.moodsDay;
  const rows=rowsOf("mood").filter(r=>r.mood&&r.day.startsWith(month)).sort((a,b)=>a.day.localeCompare(b.day));
  const grouped=Object.groupBy(rows,r=>r.day);
  const grid=`<div class="month-cells">${Array.from("一二三四五六日").map(d=>`<b>${d}</b>`).join("")}
    ${"<i></i>".repeat((new Date(start).getUTCDay()+6)%7)}${Array.from({length:calendarRules.monthEnd(month)},(_,i)=>{
      const day=addDays(start,i),list=grouped[day]||[];
      return `<button class="${day===todayKey()?"today":""}" aria-pressed="${selection===day}" data-do="pickDay" data-value="${day}">
        <span>${i+1}</span><div class="mood-dots">${[state.user,partner()].map(p=>{
          const m=list.find(r=>r.author===p.id);
          return m?`<span class="avatar ${p.theme}" title="${esc(p.name)} · ${m.mood}">${icon(moods[m.mood]||"heart")}</span>`:"";
        }).join("")}</div></button>`;
    }).join("")}</div>`;
  const details=rows.filter(r=>!selection||r.day===selection).map(r=>lineItem(nameOf(r.author)+" · "+r.mood,r.day.slice(5),
    isMe(r)?"":doBtn("care","关心一下","heart","link",r.id),avatar(state.profiles[r.author]))).join("");
  return `<div class="duo-grid split"><div class="stack">${panel(monthJump(),grid,"","cal-panel")}${moodCard()}</div>
    <aside class="stack">${panel(selection?dayLabel(selection):"本月心情",details||blank("当天还没有记下心情。","calendar-days"),
      selection?doBtn("pickDay","整月","x","link"):"")}${goPage("kiss","给对方发一份想念","soft","heart")}</aside></div>`;
}
const yuan=n=>"¥"+(n/100).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2});
const progress=(now,goal)=>`<progress value="${Math.min(now,goal)}" max="${goal||1}"></progress>`;
Object.assign(extraPages,{moods:moodPage});
Object.assign(extraActions,{
  jump:v=>{
    const d=new Date(viewMonth()+"-01");
    d.setUTCMonth(d.getUTCMonth()+Number(v));
    if (d.getUTCFullYear()<1900||d.getUTCFullYear()>9999) return;
    viewOptions[tab]=+v?d.toISOString().slice(0,7):"";
    viewOptions[tab+"Day"]="";
    renderBook();
  },
  pickDay:v=>{viewOptions[tab+"Day"]=v===viewOptions[tab+"Day"]?"":v;renderBook();},
  care:id=>{
    const r=rowsOf("mood").find(r=>r.id===id);
    openEditor("给对方一点关心",inputBox("message","想说的话","text",`看到了你 ${dayLabel(r.day)} 的心情，给你一个拥抱。`,"required maxlength=180"),"送给对方",d=>saveTogether("kiss",d));
  }
});
