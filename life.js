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
const moneyBox=(name,label,value="",req="required")=>inputBox(name,label,"number",value,`step="0.01" min="0.01" max="99999999.99" ${req}`);
const totalAmount=list=>list.reduce((n,r)=>n+r.amount,0);
const progress=(now,goal)=>`<progress value="${Math.min(now,goal)}" max="${goal||1}"></progress>`;
const currentBudget=()=>rowsOf("budget").find(b=>b.month===viewMonth());
const expenseKinds=["饮食","交通","居家","娱乐","旅行","其他"];
function budgetLine(label,amount,budget) {
  return `<div class="stack tight"><div class="paper-head"><b>${label}</b><span>${yuan(amount)}${budget?" / "+yuan(budget):""}</span></div>
    ${budget?progress(amount,budget)+`<p class="sub">${budget<amount?"超出":"剩余"} ${yuan(Math.abs(budget-amount))}</p>`:""}</div>`;
}
function ledgerPage() {
  const entries=rowsOf("expense").filter(r=>r.day.startsWith(viewMonth())).sort((a,b)=>b.day.localeCompare(a.day));
  const budget=currentBudget(),total=totalAmount(entries);
  const sum=key=>totalAmount(entries.filter(r=>r.category===key));
  return `<div class="duo-grid"><div class="stack">${panel(monthJump(),
    `<div class="amount-panel"><p>共同支出</p><div class="big-num">${yuan(total)}</div>
    <p>${[state.user,partner()].map(p=>nameOf(p.id)+"　"+yuan(totalAmount(entries.filter(r=>r.author===p.id)))).join("　/　")}</p></div>`+
    budgetLine("本月预算",total,budget?.amount)+budgetLine("其中旅行",sum("旅行"),budget?.trip)+
    doBtn("budget","设置月度和旅行预算","sliders-horizontal","outline"),addBtn("expense","记账"))}
    ${panel("支出分布",expenseKinds.filter(k=>sum(k)).map(k=>lineItem(k,yuan(sum(k)),`<b>${Math.round(100*sum(k)/total)}%</b>`)).join("")||blank("有了第一笔支出就会显示分类。","wallet"))}</div>
    ${panel("本月明细",entries.map(r=>lineItem(esc(r.title),`${r.day.slice(5)} · ${r.category} · ${nameOf(r.author)}`,`<b>${yuan(r.amount)}</b>${removeBtn(r)}`)).join("")||blank("还没有支出。","notebook-pen"),goPage("goals","存钱罐","link","piggy-bank"))}</div>`;
}
function goalsPage() {
  return `<div class="stack">${panel("我们的目标","<p class='sub'>这里仅用于记录，两个人都能看到金额。没有资金转入或转出。</p>",addBtn("goal","新目标"))}
    <div class="duo-grid">${rowsOf("goal").map(g=>{
      const entries=rowsOf("deposit").filter(r=>r.goal===g.id),value=totalAmount(entries);
      return panel(esc(g.title),`<p class="big-num">${yuan(value)}</p>${progress(value,g.amount)}
        <p>目标 ${yuan(g.amount)} · ${value>=g.amount?"已经达成！":`还差 ${yuan(g.amount)}`}${g.day?" · "+g.day:""}</p>`+
        doBtn("deposit","记一笔存入","plus","primary",g.id)+entries.map(r=>lineItem(nameOf(r.author)+" · "+yuan(r.amount),`${time(r.created)} ${esc(r.note)}`,removeBtn(r))).join(""),removeBtn(g));
    }).join("")||blank("比如一起存下第一笔旅行基金。","piggy-bank")}</div></div>`;
}
Object.assign(extraPages,{moods:moodPage,ledger:ledgerPage,goals:goalsPage});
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
  expense:()=>newRecord("expense","记一笔支出",inputBox("title","用途")+moneyBox("amount","金额（元）")+
    dateBox(todayKey().startsWith(viewMonth())?todayKey():viewMonth()+"-01")+selectBox("category","分类",expenseKinds),
    d=>{viewOptions.ledger=d.day.slice(0,7);return d;}),
  budget:()=>{
    const b=currentBudget();
    newRecord("budget",viewMonth()+" 预算",moneyBox("amount","本月总预算（元）",b?b.amount/100:"")+
      moneyBox("trip","其中旅行预算（可选）",b?.trip?b.trip/100:"",""),d=>({...d,month:viewMonth()}));
  },
  goal:()=>newRecord("goal","建立共同目标",inputBox("title","想一起实现的事")+moneyBox("amount","目标金额（元）")+dateBox("","")),
  deposit:id=>newRecord("deposit","记录存入",moneyBox("amount","这次存了多少元")+noteBox(),d=>({...d,id})),
  care:id=>{
    const r=rowsOf("mood").find(r=>r.id===id);
    openEditor("给对方一点关心",inputBox("message","想说的话","text",`看到了你 ${dayLabel(r.day)} 的心情，给你一个拥抱。`,"required maxlength=180"),"送给对方",d=>saveTogether("kiss",d));
  }
});
