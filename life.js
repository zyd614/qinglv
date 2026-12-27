"use strict";
const viewMonth=()=>viewOptions[tab]||todayKey().slice(0,7);
function monthJump() {
  return `<div class="quick">${doBtn("jump","上个月","chevron-left","icon",-1)}
    <b>${viewMonth().replace("-"," 年 ")} 月</b>${doBtn("jump","下个月","chevron-right","icon",1)}
    ${doBtn("jump","本月","","link",0)}</div>`;
}
const yuan=n=>"¥"+(n/100).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2});
const progress=(now,goal)=>`<progress value="${Math.min(now,goal)}" max="${goal||1}"></progress>`;
Object.assign(extraActions,{
  jump:v=>{
    const d=new Date(viewMonth()+"-01");
    d.setUTCMonth(d.getUTCMonth()+Number(v));
    if (d.getUTCFullYear()<1900||d.getUTCFullYear()>9999) return;
    viewOptions[tab]=+v?d.toISOString().slice(0,7):"";
    viewOptions[tab+"Day"]="";
    renderBook();
  }
});
