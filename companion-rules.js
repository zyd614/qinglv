"use strict";
const companionRules=(()=>{
  const lengths=[10,25,45,60];
  const activities=["安静陪伴","一起读书","专心工作","睡前闲聊"];
  const signals=["有空聊聊","忙一会儿","在路上","想安静一会儿","准备休息"];
  function phase(row,now) {
    if (!row) return "idle";
    if (row.status==="waiting"&&now>=row.expires) return "expired";
    if (row.status==="active"&&now>=row.ends) return "finished";
    return row.status;
  }
  // A still-open day does not break a run that was current yesterday.
  function checkins(rows,today) {
    const counts=new Map();
    for (const r of rows) {
      if (r.kind!=="checkin"||r.day>today) continue;
      if (!counts.has(r.day)) counts.set(r.day,new Set());
      counts.get(r.day).add(r.author);
    }
    const ordinal=day=>Date.parse(day)/86400000;
    const paired=[...counts.keys()].filter(day=>counts.get(day).size===2).map(ordinal).sort((a,b)=>b-a);
    const last=ordinal(today);
    let streak=0;
    if (paired[0]>=last-1) while (paired[streak]===paired[0]-streak) streak++;
    return {streak,total:paired.length,counts};
  }
  return {lengths,activities,signals,phase,checkins};
})();
if (typeof module!=="undefined") module.exports=companionRules;
