"use strict";
const {randomUUID}=require("node:crypto");
const {fail}=require("./database");

// All writes run inside the same transaction as the original wish.
function bumpWish(store,id) {
  store.run(`INSERT INTO wish_details VALUES(?,1,'{}')
    ON CONFLICT(entry_id) DO UPDATE SET rev=rev+1`,id);
}
function configureWish(store,user,id,body,plan,text,creating=false) {
  if (body.due) delete plan.year;
  else if (body.year!==undefined) {
    if (body.year==="") delete plan.year;
    else {
      if (typeof body.year!=="string"||!/^(19\d\d|[2-9]\d{3})$/.test(body.year)) fail(400,"请填写有效的目标年份。");
      plan.year=body.year;
    }
  }
  if (body.goal!==undefined) {
    if (body.goal==="") delete plan.goal;
    else {
      const goal=text(body.goal,48);
      if (goal!==plan.goal&&!store.one("SELECT 1 FROM together_log WHERE kind='goal' AND id=? AND space_id=?",goal,user.space_id))
        fail(404,"请选择当前空间的存钱目标。");
      plan.goal=goal;
    }
  }
  if (creating&&body.steps!==undefined) {
    if (!Array.isArray(body.steps)||body.steps.length>8) fail(400,"一次最多填写 8 个准备步骤。");
    plan.steps=body.steps.map(s=>({id:randomUUID(),title:text(s,80),author:user.id,owner:"",due:"",checkedBy:""}));
  }
  saveDetail(store,id,plan);
}
function saveDetail(store,id,plan) {
  store.run(`INSERT INTO wish_details VALUES(?,1,?)
    ON CONFLICT(entry_id) DO UPDATE SET rev=rev+1,body=excluded.body`,id,JSON.stringify(plan));
}
function updateWishDetail(store,user,id,body,item,plan,text,dateValue) {
  const me=user.id,action=body.action;
  if (action==="reflection") {
    if (!item.completed) fail(409,"实现心愿后再写下回忆。");
    const note=text(body.note,300,true);
    plan.memories=(plan.memories||[]).filter(m=>m.author!==me);
    if (note) plan.memories.push({author:me,note,at:Date.now()});
  } else {
    if (item.completed) fail(409,"这个心愿已实现，请先撤销完成。");
    if (action==="pick") {
      if (typeof body.picked!=="boolean") fail(400,"请选择优先状态。");
      plan.picks=(plan.picks||[]).filter(key=>key!==me);
      if (body.picked) plan.picks.push(me);
    } else {
      const steps=plan.steps??=[];
      const old=steps.find(s=>s.id===body.step);
      if (action!=="addStep"&&!old) fail(404,"这个步骤已不存在。");
      if (action==="checkStep") {
        if (old.owner&&old.owner!==me) fail(403,"这一步由对方勾选。");
        if (typeof body.checked!=="boolean") fail(400,"请选择完成状态。");
        old.checkedBy=body.checked?me:"";
      } else {
        if (action!=="addStep"&&old.author!==me) fail(403,"只能修改自己添加的步骤。");
        if (action==="removeStep") plan.steps=steps.filter(s=>s!==old);
        else if (action==="addStep"||action==="editStep") {
          const owner=body.owner===""?"":text(body.owner,48);
          if (owner&&!store.one("SELECT 1 FROM members WHERE user_id=? AND space_id=? AND active=1",owner,user.space_id))
            fail(400,"负责人必须是你们两人中的一位。");
          const values={owner,title:text(body.title,80),due:body.due?dateValue(body.due,true):""};
          if (action==="addStep") {
            if (steps.length>=30) fail(400,"一项计划最多添加 30 个步骤。");
            steps.push({id:randomUUID(),author:me,...values,checkedBy:""});
          } else {
            if (values.owner!==old.owner||values.title!==old.title) old.checkedBy="";
            Object.assign(old,values);
          }
        } else fail(400,"不支持的心愿操作。");
      }
    }
  }
  saveDetail(store,id,plan);
}

// Never export the partner's steps, notes or choices through a shared wish.
function personalPlans(wishes,activities,me) {
  const goals=new Set(activities.filter(r=>r.kind==="goal").map(r=>r.id));
  const mine=r=>r.author===me;
  const contributions=[];
  for (const w of wishes) {
    const {year,goal,picks,memories,steps}=w.plan;
    const plan={picked:!!picks?.includes(me),memories:(memories||[]).filter(mine),
      steps:(steps||[]).filter(mine).map(s=>({id:s.id,title:s.title,due:s.due,assignedToMe:s.owner===me,checkedByMe:s.checkedBy===me}))};
    if (mine(w)) w.plan={...plan,year,goal:goals.has(goal)?goal:undefined};
    else if (plan.steps.length||plan.memories.length||plan.picked) contributions.push(plan);
  }
  return contributions;
}
function forgetWishContributions(store,me) {
  const strip=body=>{
    const plan=JSON.parse(body);
    plan.steps=plan.steps?.filter(s=>s.author!==me);
    for (const step of plan.steps||[]) {
      if (step.owner===me) step.owner="";
      if (step.checkedBy===me) step.checkedBy="";
    }
    plan.memories=plan.memories?.filter(r=>r.author!==me);
    plan.picks=plan.picks?.filter(id=>id!==me);
    if (plan.goal&&store.one("SELECT 1 FROM together_log WHERE id=? AND author=? UNION ALL SELECT 1 FROM recycle WHERE id=? AND author=?",
      plan.goal,me,plan.goal,me)) delete plan.goal;
    return JSON.stringify(plan);
  };
  for (const r of store.all(`SELECT d.entry_id,d.body FROM wish_details d JOIN entries e ON e.id=d.entry_id
    WHERE e.space_id IN (SELECT space_id FROM members WHERE user_id=?)`,me))
    store.run("UPDATE wish_details SET body=?,rev=rev+1 WHERE entry_id=?",strip(r.body),r.entry_id);
  for (const r of store.all(`SELECT id,payload FROM recycle WHERE kind='wishes'
    AND space_id IN (SELECT space_id FROM members WHERE user_id=?)`,me)) {
    const data=JSON.parse(r.payload),detail=data.wish_details?.[0];
    if (!detail) continue;
    detail.body=strip(detail.body);
    detail.rev++;
    store.run("UPDATE recycle SET payload=? WHERE id=?",JSON.stringify(data),r.id);
  }
}
module.exports={configureWish,bumpWish,updateWishDetail,personalPlans,forgetWishContributions};
