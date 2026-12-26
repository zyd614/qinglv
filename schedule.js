"use strict";

// The server and calendar use the same ISO day arithmetic. Never add local-time hours across DST.
const calendarRules=(()=>{
  const periods=["none","daily","weekly","monthly","yearly"];
  const iso=ms=>new Date(ms).toISOString().slice(0,10);
  const monthEnd=month=>new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate();
  function inMonth(day,month) {
    return month+"-"+String(Math.min(+day.slice(8),monthEnd(month))).padStart(2,"0");
  }
  function matches(plan,day) {
    if (day<plan.day||plan.until&&day>plan.until) return false;
    const month=day.slice(0,7);
    switch(plan.repeat) {
      case "daily": return true;
      case "weekly": return (Date.parse(day)-Date.parse(plan.day))%604800000===0;
      case "monthly": return inMonth(plan.day,month)===day;
      case "yearly": return day.slice(5,7)===plan.day.slice(5,7)&&inMonth(plan.day,month)===day;
      default: return day===plan.day;
    }
  }
  function status(plan,day) {
    if (!plan.repeat||plan.repeat==="none") return plan.done?"done":"open";
    return plan.marks?.[day]||"open";
  }
  // Start at the month being viewed, even for a series that started many years ago.
  function monthDays(plan,month) {
    if (plan.day.slice(0,7)>month||plan.until&&plan.until.slice(0,7)<month) return [];
    if (!plan.repeat||plan.repeat==="none") return plan.day.startsWith(month)?[plan.day]:[];
    if (plan.repeat==="monthly"||plan.repeat==="yearly") {
      const day=inMonth(plan.day,month);
      return matches(plan,day)?[day]:[];
    }
    const days=[];
    for (let i=1,n=monthEnd(month);i<=n;i++) {
      const key=month+"-"+String(i).padStart(2,"0");
      if (matches(plan,key)) days.push(key);
    }
    return days;
  }
  function nextOpen(plan,from) {
    const start=plan.day>from?plan.day:from;
    if (!plan.repeat||plan.repeat==="none") return plan.day>=from&&!plan.done?plan.day:"";
    const last=plan.until||"9999-12-31";
    if (start>last) return "";
    if (plan.repeat==="daily"||plan.repeat==="weekly") {
      const step=plan.repeat==="daily"?86400000:604800000;
      const origin=Date.parse(plan.day);
      const first=origin+Math.ceil((Date.parse(start)-origin)/step)*step;
      for (let ms=first,end=Date.parse(last);ms<=end;ms+=step) {
        const day=iso(ms);
        if (status(plan,day)==="open") return day;
      }
    } else {
      const annual=plan.repeat==="yearly";
      const date=new Date(start);
      date.setUTCDate(1);
      if (annual) date.setUTCMonth(+plan.day.slice(5,7)-1);
      while (date.getTime()<=Date.parse(last)) {
        const key=inMonth(plan.day,iso(date).slice(0,7));
        if (key>=start&&key<=last&&status(plan,key)==="open") return key;
        date.setUTCMonth(date.getUTCMonth()+(annual?12:1));
      }
    }
    return "";
  }
  return {periods,inMonth,matches,status,monthDays,nextOpen,monthEnd};
})();
if (typeof module!=="undefined") module.exports=calendarRules;
