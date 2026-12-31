"use strict";
const ledgerSearch={query:"",payer:"all"};
function clearLedgerSearch() {
  Object.assign(ledgerSearch,{query:"",payer:"all"});
}
const expenseKinds=["饮食","交通","居家","娱乐","旅行","其他"];
const billIcons=["utensils","tram-front","house","ticket","luggage","shopping-bag"];
const totalAmount=list=>list.reduce((n,r)=>n+r.amount,0);
const isTripExpense=r=>r.category==="旅行"||!!r.tripId;
const paidByMe=r=>isMe(r)!==(r.payer==="partner");
const ledgerTrips=()=>rowsOf("trip").sort((a,b)=>b.day.localeCompare(a.day));
const ledgerMonths=month=>rowsOf("expense").filter(r=>r.day.startsWith(month));
const ledgerBudget=month=>rowsOf("budget").find(b=>b.month===month);
const validLedgerMonth=m=>/^(19\d\d|[2-9]\d{3})-(0[1-9]|1[0-2])$/.test(m);
function shiftLedgerMonth(month,n) {
  const d=new Date(month+"-01");
  d.setUTCMonth(d.getUTCMonth()+n);
  return d.getUTCFullYear()<1900||d.getUTCFullYear()>9999?"":d.toISOString().slice(0,7);
}
function ledgerRoute() {
  const q=new URLSearchParams(location.search),m=q.get("month"),view=q.get("view"),trip=q.get("trip");
  return {month:validLedgerMonth(m)?m:todayKey().slice(0,7),view:["split","travel"].includes(view)?view:"month",
    pending:view==="split"&&q.get("pending")==="1",
    category:expenseKinds.includes(q.get("category"))?q.get("category"):"",
    trip:trip==="loose"||rowsOf("trip").some(t=>t.id===trip)?trip:""};
}
function ledgerPath({month,view,trip,category,pending}) {
  const q=new URLSearchParams();
  if (month) q.set("month",month);
  if (view!=="month") q.set("view",view);
  if (view==="travel"&&trip) q.set("trip",trip);
  if (view==="split"&&pending) q.set("pending","1");
  if (category) q.set("category",category);
  return pagePath("ledger")+"?"+q;
}
function showLedger(fields,focusList=false) {
  const next={...ledgerRoute(),category:"",pending:false,...fields};
  const path=ledgerPath(next);
  if (location.pathname+location.search!==path) pushPlanRoute(path);
  renderBook();
  const target=focusList?$("billList"):$("ledgerSpread");
  if (motionEnabled()) enterPage([target],6);
  if (focusList||target.getBoundingClientRect().top<0)
    target.scrollIntoView({behavior:motionEnabled()?"smooth":"instant",block:"start"});
}
function ledgerHeading(saving=false) {
  return `<header class="ledger-heading"><h1>${saving?"共同存钱罐":"情侣账本"}</h1><div>
    ${saving?goPage("ledger","情侣账本","link","wallet")+addBtn("goal","新目标"):
      goPage("goals","共同存钱罐","link","piggy-bank")+addBtn("expense","记一笔")}</div></header>`;
}
function ledgerToolbar({month,view,trip},trips) {
  const [year,mm]=month.split("-");
  return `<div class="bill-tools"><div class="bill-tabs" role="group" aria-label="查看账单">
    ${[["month","月度总览"],["split","双人分摊"],["travel","旅行账单"]].map(([key,label])=>
      `<button data-do="billView" data-value="${key}" aria-pressed="${view===key}">${label}</button>`).join("")}
    </div>${view==="travel"?`<select id="billTrip" aria-label="选择旅行足迹">
      ${[["","所有旅行 · 跨月汇总"],...trips.map(t=>[t.id,t.title+" · "+t.day]),["loose","未关联足迹"]].map(([id,title])=>
        `<option value="${esc(id)}" ${trip===id?"selected":""}>${esc(title)}</option>`).join("")}</select>`:
    `<div class="bill-month">${doBtn("billMonth","上个月","chevron-left","icon",shiftLedgerMonth(month,-1))}
      <label>${year} 年 ${Number(mm)} 月${icon("chevron-down")}<input id="billPicker" type="month" min="1900-01" max="9999-12" value="${month}" aria-label="选择月份"></label>
      ${doBtn("billMonth","下个月","chevron-right","icon",shiftLedgerMonth(month,1))}
      ${month!==todayKey().slice(0,7)?doBtn("billMonth","本月","","link",todayKey().slice(0,7)):""}</div>`}</div>`;
}

function billHero(label,amount,sub="") {
  return `<div class="bill-print${amount>=100000000?" bill-large":""}">${townPicture(tab==="goals"?"goals":"ledger")}<div><b>${label}</b><strong>${yuan(amount)}</strong>${sub?`<p>${sub}</p>`:""}</div></div>`;
}
function billLimit(label,value,limit) {
  const left=limit-value;
  return `<div class="bill-limit${limit&&left<0?" over":""}"><div><span>${label}</span><b>${limit?yuan(limit):"未设置"}</b></div>
    ${progress(value,limit||0)}<p>${limit?(left<0?"已超出":"还可用"):"已支出"} <span>${yuan(limit?Math.abs(left):value)}</span></p></div>`;
}
function billOverview(entries,month) {
  const b=ledgerBudget(month),total=totalAmount(entries),trip=totalAmount(entries.filter(isTripExpense));
  const last=shiftLedgerMonth(month,-1),previous=last?ledgerMonths(last):[];
  const change=total-totalAmount(previous);
  const comparison=previous.length&&entries.length?"比上月"+(change?(change>0?"多 ":"少 ")+yuan(Math.abs(change)):"持平"):"";
  return `<section class="bill-slip">${billHero(Number(month.slice(-2))+" 月共同支出",total,comparison)}
    <div class="bill-limits">${billLimit("月度预算",total,b?.amount)}${billLimit("其中旅行",trip,b?.trip)}</div>
    <footer>${doBtn("billDetails",`查看 ${entries.length} 笔明细`,"list","link")}
    ${doBtn("budget",b?"调整预算":"设置预算","sliders-horizontal","link")}</footer></section>`;
}
function billContributions(entries,saving=false) {
  return `<table class="bill-pair"><thead><tr><th scope="col">${saving?"存入人":"成员"}</th>
    <th scope="col">${saving?"累计存入":"实付"}</th>${saving?"":'<th scope="col">承担</th>'}</tr></thead>
    <tbody>${[state.user,partner()].map((p,i)=>{
      const paid=totalAmount(entries.filter(r=>(saving?isMe(r):paidByMe(r))===!i));
      const share=entries.reduce((sum,r)=>sum+(paidByMe(r)===!i?r.amount-(r.otherShare||0):r.otherShare||0),0);
      return `<tr><th scope="row"><span title="${nameOf(p.id)}">${nameOf(p.id)}</span></th>
        <td>${yuan(paid)}</td>${saving?"":`<td>${yuan(share)}</td>`}</tr>`;
    }).join("")}</tbody></table>`;
}
function billBalance(entries,travel=false) {
  const pending=entries.filter(r=>r.otherShare&&!r.settled);
  const net=pending.reduce((n,r)=>n+(paidByMe(r)?r.otherShare:-r.otherShare),0);
  const me=nameOf(state.user.id),other=nameOf(partner().id);
  const summary=net?`${net>0?other:me} 应付给 ${net>0?me:other}`:pending.length?"待分摊金额相抵":"暂无待结算";
  const reminder=pending.length?`${pending.length} 笔待结算 · 已抵扣双方垫付`:"";
  return `<section class="bill-slip">${travel?billHero("旅行支出 · "+entries.length+" 笔",totalAmount(entries),summary+(net?" "+yuan(Math.abs(net)):"")):
    billHero(summary,Math.abs(net),reminder)}${billContributions(entries)}
    <footer>${travel||!pending.length?doBtn("billDetails","查看明细","list","link"):
      doBtn("billPending",`核对 ${pending.length} 笔待结算`,"list-checks","link")}
      ${travel?goPage("trips","查看旅行足迹","link","map-pinned"):"只做记录，不会转账"}</footer></section>`;
}
function billCategories(entries,category) {
  const total=totalAmount(entries);
  let offset=0;
  const parts=expenseKinds.map((key,i)=>({key,i,value:totalAmount(entries.filter(r=>r.category===key))}))
    .filter(r=>r.value).sort((a,b)=>b.value-a.value);
  const chart=parts.map(({value,i,key})=>{
    const pct=value/total*100;
    const item=`<circle class="bill-color-${i}" cx="60" cy="60" r="50" pathLength="100" stroke="currentColor"
      stroke-dasharray="${pct} 100" stroke-dashoffset="${-offset}" opacity="${!category||key===category?1:.22}"/>`;
    offset+=pct;
    return item;
  }).join("");
  return `<section class="bill-stats"><h2>支出分布</h2><div class="bill-breakdown">
    <div class="bill-wheel"><svg viewBox="0 0 120 120" fill="none" stroke-width="17" aria-hidden="true">
      <circle cx="60" cy="60" r="50" stroke="var(--wash)"/>${chart}</svg>
      <span><b>${entries.length}</b>笔支出</span></div>
    <div>${parts.map(({key,i,value})=>`<button class="bill-key" data-do="billFilter" data-value="${key}" aria-pressed="${category===key}">
      <i class="bill-color-${i}"></i>${key}<small>${+(value/total*100).toFixed(1)}%</small><b>${yuan(value)}</b></button>`).join("")||
      "<p>记下第一笔开销后，就能看到各类支出的占比。</p>"}</div></div></section>`;
}
function ledgerTrend(month) {
  const data=Array.from({length:6},(_,i)=>shiftLedgerMonth(month,i-5)).filter(Boolean)
    .map(m=>({m,value:totalAmount(ledgerMonths(m))}));
  const max=Math.max(...data.map(d=>d.value),1);
  return `<section class="bill-trend"><h2>近半年支出</h2><div>${data.map(({m,value})=>
    `<button data-do="billMonth" data-value="${m}" title="${m} · ${yuan(value)}" aria-label="查看 ${m}，支出 ${yuan(value)}" aria-pressed="${m===month}">
      <small>${value>=1000000?"≈"+(value/1000000).toFixed(1)+"万":value?value/100:"—"}</small>
      <svg viewBox="0 0 28 80" aria-hidden="true"><rect width="28" height="80" rx="3" fill="var(--wash)"/>
      <rect width="28" height="${value?Math.max(3,value/max*80):0}" rx="3" fill="currentColor"/></svg>${Number(m.slice(-2))}月</button>`).join("")}</div></section>`;
}
function billControls(r,action) {
  return isMe(r)?`${doBtn(action,"编辑","pencil","icon",r.id)}${doBtn("removeBill","移到回收站","trash-2","icon",r.id)}`:"";
}
function billRow(r,trips) {
  const index=expenseKinds.indexOf(r.category),payer=paidByMe(r)?state.user:partner(),other=paidByMe(r)?partner():state.user;
  const trip=r.tripId?trips.get(r.tripId):null;
  const mode=r.split==="equal"?"平分":r.split==="custom"?"自定分摊":"独自承担";
  const breakdown=r.otherShare?`${nameOf(payer.id)} 承担 ${yuan(r.amount-r.otherShare)}，${nameOf(other.id)} 承担 ${yuan(r.otherShare)}`:"";
  return `<details class="bill-item" data-record="${r.id}"><summary><span class="bill-symbol bill-color-${index}">${icon(billIcons[index])}</span>
    <div><b>${esc(r.title)}</b><p>${r.category} · ${r.payer?"付款人":"记账人"} ${nameOf(payer.id)}${trip?" · "+esc(trip.title):""}</p></div>
    <div><strong>${yuan(r.amount)}</strong><p>${r.otherShare?(r.settled?"已结清":`待结算 <span>${yuan(r.otherShare)}</span>`):""}</p></div>${icon("chevron-down")}</summary>
    <div class="bill-detail"><p>${nameOf(r.author)} 记账 · ${r.payer?mode:"旧账按记录人付款统计，未分摊"}</p>
    ${breakdown?`<p>${breakdown}</p>`:""}${r.note?`<p>${esc(r.note)}</p>`:""}
    ${r.tripId&&!trip?"<p>关联的足迹已移除，旅行开销仍保留。</p>":""}
    <div>${trip?doBtn("tripBills","查看这趟旅行","map-pin","link",trip.id):""}
      ${r.otherShare?doBtn("markBill",r.settled?"撤销结清":"标记已结清",r.settled?"undo-2":"check","link",r.id):""}
      ${billControls(r,"expense")}</div></div></details>`;
}
function billMatches(entries,route,trips,search=ledgerSearch) {
  const words=search.query.trim().toLowerCase().normalize("NFKC").split(/\s+/).filter(Boolean);
  return entries.filter(r=>{
    if (route.pending&&(!r.otherShare||r.settled)) return false;
    if (route.category&&route.category!==r.category) return false;
    if (search.payer!=="all"&&paidByMe(r)!==(search.payer==="me")) return false;
    const haystack=[r.title,r.note,r.category,r.day,trips.get(r.tripId)?.title].join(" ").toLowerCase().normalize("NFKC");
    return words.every(word=>haystack.includes(word));
  }).sort((a,b)=>b.day.localeCompare(a.day));
}
function ledgerCsv(list,trips) {
  // Always quote cells. Keep spreadsheet software from interpreting titles or notes as formulas.
  const field=value=>{
    const s=String(value??"");
    const safe=/^[\s\u0000-\u001f]*[=+@\-＝＋＠－]/u.test(s)?"'"+s:s;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  const data=[["日期","用途","分类","金额（元）","付款人","付款人承担（元）","另一方承担（元）","结算状态","旅行足迹","备注"]];
  for (const r of list) {
    const share=r.otherShare||0;
    data.push([r.day,r.title,r.category,(r.amount/100).toFixed(2),(paidByMe(r)?state.user:partner()).name,
      ((r.amount-share)/100).toFixed(2),(share/100).toFixed(2),share?(r.settled?"已结清":"待结算"):"独自承担",
      trips.get(r.tripId)?.title||"",r.note]);
  }
  return "\uFEFF"+data.map(row=>row.map(field).join(",")).join("\r\n");
}
function billResults(filtered,trips) {
  const groups=Object.groupBy(filtered,r=>r.day);
  const travel=ledgerRoute().view==="travel";
  if (!filtered.length) return blank("没有符合这些条件的支出。可以更换关键词或清空筛选。","search");
  return `<div class="bill-matches"><span role="status">${filtered.length} 笔　合计 <b>${yuan(totalAmount(filtered))}</b></span>
    ${doBtn("billExport","导出 CSV","download","link")}</div>
    ${Object.entries(groups).map(([day,items])=>`<div class="bill-day"><time datetime="${day}">${day===todayKey()?"今天 · ":""}${travel?day:day.slice(5).replace("-"," / ")}</time>
      <span>合计 ${yuan(totalAmount(items))}</span></div>${items.map(r=>billRow(r,trips)).join("")}`).join("")}`;
}
function billList(entries,route,trips) {
  const {category,view,pending}=route;
  const filtered=billMatches(entries,route,trips);
  const title=view==="travel"?"旅行明细":view==="split"?"分摊明细":"每日开销";
  return `<section id="billList"><header><h2>${title}</h2>${pending?doBtn("billDetails","待结算","x","link"):
    category?doBtn("billFilter",category,"x","link"):
    doBtn("expense","记一笔","plus","link")}</header>
    ${entries.length?`<div class="bill-find">
      <label>${icon("search")}<input type="search" autocomplete="off" id="billSearch" placeholder="用途、备注、地点或日期" aria-label="搜索明细" maxlength="80" value="${esc(ledgerSearch.query)}"></label>
      <select id="billWho" aria-label="按付款人筛选">${[["all","全部付款人"],["me","我付款"],["other","对方付款"]].map(([value,title])=>
        `<option value="${value}" ${ledgerSearch.payer===value?"selected":""}>${title}</option>`).join("")}</select>
      ${doBtn("billReset","清空","","link")}</div>
      <div id="billResults">${billResults(filtered,trips)}</div>`:
      blank(view==="travel"?"选择关联足迹后，这里的开销会按旅程汇总。":"这个月还没有记录，记下第一笔开销吧。","notebook-pen")}
    </section>`;
}
function ledgerData() {
  const route=ledgerRoute(),{month,view,category,trip}=route;
  const trips=ledgerTrips(),lookup=new Map(trips.map(t=>[t.id,t]));
  const travel=view==="travel";
  const entries=travel?rowsOf("expense").filter(r=>isTripExpense(r)&&(!trip||(trip==="loose"?!lookup.has(r.tripId):r.tripId===trip))):
    ledgerMonths(month);
  return {entries,route,lookup,trips,travel};
}
function ledgerPage() {
  const {entries,route,lookup,trips,travel}=ledgerData(),{month,view,category}=route;
  return `<section class="ledger">${ledgerHeading()}${ledgerToolbar(route,trips)}
    <div id="ledgerSpread">${view==="month"?billOverview(entries,month):billBalance(entries,travel)}
    <aside>${billCategories(entries,category)}${travel?"":ledgerTrend(month)}
    ${view==="split"?`<p class="bill-hint">点开一笔支出即可查看分摊、标记结清。已结清的支出仍计入实付和承担金额。</p>`:""}</aside>
    ${billList(entries,route,lookup)}</div></section>`;
}
function savingEstimate(remaining,days) {
  if (days==null||!(days>=0)) return "";
  if (remaining<=0) return "已存金额达到目标。";
  const weeks=Math.ceil((days+1)/7);
  return "含今天还有 "+(days+1)+" 天，按 "+weeks+" 周算，两人合计每周约存 "+yuan(Math.ceil(remaining/weeks))+"。";
}
function goalSheet(g,items) {
  const amount=totalAmount(items),left=g.amount-amount,days=g.day?daysFrom(g.day):null;
  const deadline=days===null?"未设日期":g.day+(left<=0?"":days<0?" · 已到期":days===0?" · 今天到期":` · 还有 ${days} 天`);
  const percent=left<=0?100:Math.floor(amount*100/g.amount);
  return `<article class="saving-sheet"><header><h2>${esc(g.title)}</h2><div>${billControls(g,"goal")}</div></header>
    <p>${deadline}</p>${left>0&&days!=null&&days>=0?`<p>${savingEstimate(left,days)}</p>`:""}<div class="saving-amount"><strong>${yuan(amount)}</strong><span>${percent}%</span></div>
    ${progress(amount,g.amount)}<p>目标 ${yuan(g.amount)} · ${left<=0?"已达成"+(left<0?"，多存了 "+yuan(-left):""):"还差 "+yuan(left)}</p>
    ${doBtn("deposit","记录存入","plus","soft",g.id)}
    ${billContributions(items,true)}
    ${state.wishes.filter(w=>w.plan.goal===g.id).map(w=>doBtn("viewWish",w.content,"signpost","link goal-wish",w.id)).join("")}
    <div class="saving-actions"><details data-record="${g.id}"><summary>存入明细（${items.length}）${icon("chevron-down")}</summary>
      ${items.map(r=>`<div class="saving-entry"><div>${nameOf(r.author)}<p>${time(r.created)}</p>${r.note?`<p>${esc(r.note)}</p>`:""}</div>
      <b>${yuan(r.amount)}</b>${removeBtn(r)}</div>`).join("")||"<p>还没有存入记录。</p>"}</details></div></article>`;
}
function goalsPage() {
  const goals=rowsOf("goal"),all=rowsOf("deposit"),byGoal=Object.groupBy(all,r=>r.goal);
  const done=goals.filter(g=>totalAmount(byGoal[g.id]||[])>=g.amount).length;
  const selected=new URLSearchParams(location.search).get("goal");
  return `<section class="ledger">${ledgerHeading(true)}${planBack()}
    ${selected&&!goals.some(g=>g.id===selected)?'<p class="bill-hint" role="status">找不到这个目标，可以到回收站查看。</p>':""}
    <div class="saving-lead">${billHero("两人累计存入",totalAmount(all),`已实现 ${done} 项 · 进行中 ${goals.length-done} 项`)}</div>
    <p class="bill-hint">两个人都可以记录存入，这里不会实际转账。</p>
    <div class="saving-grid">${goals.map(g=>goalSheet(g,byGoal[g.id]||[])).join("")||
      `<section class="saving-empty"><h2>想先为哪件事存钱？</h2>
        <div class="goal-starters">${["周末短途旅行","我们的新家","周年纪念礼物"].map((label,i)=>doBtn("goalIdea",label,["plane","house","gift"][i],"outline",label)).join("")}</div>
        <p class="bill-hint">选好目标后，填写金额和日期，看看每周需要存多少。</p></section>`}</div></section>`;
}
function mountLedger() {
  const picker=$("billPicker"),trip=$("billTrip");
  const search=$("billSearch"),who=$("billWho");
  if (search) {
    const {entries,route,lookup}=ledgerData();
    const refreshList=()=>{
      ledgerSearch.query=search.value;
      ledgerSearch.payer=who.value;
      $("billResults").innerHTML=billResults(billMatches(entries,route,lookup),lookup);
      icons();
    };
    search.oninput=who.onchange=refreshList;
  }
  if (picker) picker.onchange=()=>{if (validLedgerMonth(picker.value)) showLedger({month:picker.value});};
  if (trip) trip.onchange=()=>showLedger({trip:trip.value});
  if (!motionEnabled()) return;
  document.querySelectorAll(".bill-trend rect:last-child").forEach((bar,i)=>{
    bar.animate([{transform:"scaleY(0)"},{transform:"scaleY(1)"}],{duration:400,delay:i*38,easing:paperEase,fill:"backwards"});
  });
  document.querySelectorAll(".bill-item,.saving-actions details").forEach(el=>{
    el.ontoggle=()=>{if (el.open) enterPage([...el.children].slice(1,5),5);};
  });
}
const moneyBox=(name,label,value,required=true)=>inputBox(name,label,"number",value?value/100:"",
  `step="0.01" inputmode="decimal" min="0.01" max="99999999.99" ${required?"required":""}`);
function billEditor(title,fields,save) {
  openEditor(title,fields,"保存",async data=>{await save(data);toast("已经记下了。");});
  $("modal").dataset.kind="ledger";
}
function editExpense(id) {
  const old=rowsOf("expense").find(r=>r.id===id),route=ledgerRoute();
  const {month,view,category}=route,travel=view==="travel";
  const trips=ledgerTrips(),selected=trips.find(t=>t.id===route.trip);
  const options=[["","不关联足迹"],...trips.map(t=>[t.id,t.title+" · "+t.day])];
  if (old?.tripId&&!trips.some(t=>t.id===old.tripId)) options.push([old.tripId,"原足迹已移除"]);
  const day=old?.day||selected?.day||(travel||todayKey().startsWith(month)?todayKey():month+"-01");
  const me=state.user.name,other=partner().name;
  billEditor(old?"编辑支出":"记一笔支出",`<div class="bill-form">
    ${inputBox("title","用途","text",old?.title||"",'required maxlength="60" placeholder="比如，周末的早午餐"')}
    ${moneyBox("amount","金额（元）",old?.amount)}${dateBox(day)}
    ${selectBox("category","分类",expenseKinds,old?.category||category||(travel?"旅行":"饮食"))}
    ${selectBox("payer","付款人",[["author",me+"（我）"],["partner",other]],old?.payer)}
    ${selectBox("split","分摊方式",[["none","付款人独自承担"],["equal","两人平分"],["custom","自定金额"]],old?.split||(old?"none":"equal"))}
    ${moneyBox("otherShare","另一人承担（元）",old?.otherShare)}
    <p class="bill-preview" id="splitPreview" aria-live="polite"></p>
    ${selectBox("tripId","关联旅行足迹",options,old?old.tripId:selected?.id)}
    ${inputBox("note","备注（可选）","text",old?.note||"","maxlength=180")}
    ${old?.settled?'<p class="sub">更改付款人、总金额或承担金额后，需重新确认结清。</p>':""}</div>`,async data=>{
    await saveTogether("expense",{...data,...(old?{id,rev:old.rev||0}:{})});
    clearLedgerSearch();
    const keepTravel=travel&&isTripExpense(data);
    const dest={month:data.day.slice(0,7),view:keepTravel?"travel":travel?"month":view,
      trip:keepTravel&&route.trip?data.tripId||"loose":"",category:data.category===category?category:""};
    history.replaceState(null,"",ledgerPath(dest));
    renderBook();
  });
  const f=$("editor").elements,preview=$("splitPreview");
  function previewSplit() {
    const payer=f.payer.value==="author"?me:other,second=f.payer.value==="author"?other:me;
    const custom=f.split.value==="custom",equal=f.split.value==="equal",input=f.otherShare;
    input.disabled=input.parentElement.hidden=!custom;
    input.parentElement.firstChild.textContent=second+" 承担（元）";
    const amount=Math.round(f.amount.valueAsNumber*100),part=custom?Math.round(input.valueAsNumber*100):equal?Math.floor(amount/2):0;
    if (!amount||!f.amount.validity.valid) preview.textContent=equal?"平分时，多出的 1 分由付款人承担。":"填写金额后可核对分摊。";
    else if (custom&&(!input.validity.valid||part>amount)) preview.textContent=`请填写 ${second} 承担的金额，最多 ${yuan(amount)}。`;
    else preview.textContent=`${payer} 承担 ${yuan(amount-part)} · ${second} 承担 ${yuan(part)}`;
  }
  $("fields").querySelector(".bill-form").oninput=previewSplit;
  previewSplit();
}
Object.assign(extraPages,{ledger:ledgerPage,goals:goalsPage});
Object.assign(extraActions,{
  expense:editExpense,
  billReset:()=>{clearLedgerSearch();showLedger({},true);},
  billExport:()=>{
    const {entries,route,lookup}=ledgerData();
    const list=billMatches(entries,route,lookup);
    if (!list.length) return toast("当前没有可导出的明细。");
    const url=URL.createObjectURL(new Blob([ledgerCsv(list,lookup)],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");
    a.href=url;
    a.download=`相遇-${route.view==="travel"?"旅行账单":route.month}-${list.length}笔.csv`;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  },
  billView:view=>showLedger({view,trip:""}),
  billDetails:()=>showLedger({},true),
  billPending:()=>showLedger({pending:true},true),
  billMonth:month=>{if (validLedgerMonth(month)) showLedger({month});},
  billFilter:value=>showLedger({category:ledgerRoute().category===value?"":value},true),
  tripBills:trip=>{
    if (tab==="ledger") return showLedger({view:"travel",trip});
    history.pushState(null,"",ledgerPath({view:"travel",trip}));
    navigate("ledger",true);
  },
  markBill:id=>{
    const r=rowsOf("expense").find(r=>r.id===id);
    if (r&&confirm(r.settled?"撤销结清后，将重新计入待结算金额。":`确认「${r.title}」的 ${yuan(r.otherShare)} 已结清？这里只更新记录，不会转账。`))
      return saveTogether("settleexpense",{id,rev:r.rev,settled:!r.settled});
  },
  removeBill:id=>{
    const row=state.together.rows.find(r=>r.id===id);
    if (row&&confirm(`将「${row.title}」移到回收站？7 天内可以恢复。`)) return saveTogether("remove",{id,rev:row.rev||0});
  },
  budget:()=>{
    const {month}=ledgerRoute(),b=ledgerBudget(month);
    billEditor(month+" 预算",moneyBox("amount","当月总预算（元）",b?.amount)+
      moneyBox("trip","其中旅行预算（元，可选）",b?.trip,false)+
      `<p class="sub">旅行预算包含在总预算中。旅行分类和关联足迹的支出都会计入旅行预算，每笔只计一次。</p>`,
      data=>saveTogether("budget",{...data,month,rev:b?(b.rev||1):0}));
  },
  goalIdea:title=>extraActions.goal("",title),
  goal:(id,starter="")=>{
    const g=rowsOf("goal").find(r=>r.id===id);
    billEditor(g?"编辑目标":"建立共同目标",inputBox("title","想一起实现的事","text",g?.title||(typeof starter==="string"?starter:""))+
      moneyBox("amount","目标金额（元）",g?.amount)+inputBox("day","计划完成日期（可选）","date",g?.day||"",""),
      data=>saveTogether("goal",{...data,...(g?{id,rev:g.rev||0}:{})}));
    const {amount,day}=$("editor").elements;
    const saved=totalAmount(rowsOf("deposit").filter(d=>d.goal===id));
    const hint=document.createElement("p");
    hint.className="bill-hint";
    hint.setAttribute("role","status");
    day.closest("label").after(hint);
    const estimate=()=>{
      const cost=Math.round(Number(amount.value)*100),days=daysFrom(day.value);
      hint.textContent="";
      if (!(cost>0&&days>=0&&Number.isSafeInteger(cost))) return;
      hint.textContent=savingEstimate(cost-saved,days);
    };
    amount.oninput=day.oninput=estimate;
    estimate();
  },
  deposit:id=>{
    const g=rowsOf("goal").find(r=>r.id===id);
    billEditor("存入 · "+g.title,moneyBox("amount","这次存了多少元")+noteBox()+`<p class="sub">以你的名义记录，不会实际扣款。</p>`,
      data=>saveTogether("deposit",{...data,id}));
  }
});
