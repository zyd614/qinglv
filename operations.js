"use strict";

const { randomUUID } = require("node:crypto");
const { fail } = require("./database");
const {storageStats,setQuota}=require("./media");
const {stashEntry,restore}=require("./recycling");

const DAY = 86400000;
const chinaDay = (at = Date.now()) => new Date(at + 8 * 3600000).toISOString().slice(0,10);
const lunar = new Intl.DateTimeFormat("en-u-ca-chinese", {
  timeZone:"Asia/Shanghai",month:"numeric",day:"numeric",
});
function holiday(day) {
  const fixed = {"02-14":"情人节","05-20":"520","12-25":"圣诞节","01-01":"元旦"};
  if (fixed[day.slice(5)]) return fixed[day.slice(5)];
  if (lunar.resolvedOptions().calendar!=="chinese") return "";
  const parts=Object.fromEntries(lunar.formatToParts(Date.parse(day)).map(part=>[part.type,part.value]));
  return parts.month==="7" && parts.day==="7" ? "七夕" : "";
}
const defaults = {
  title:"相遇", tagline:"把照片、悄悄话和小小心愿，留在两个人的书里。",
  theme:"auto", registration:true, maintenance:false, mail:true, festivals:true, ranking:false,
  inviteHours:24, logo:"", cover:"",
};
const roleNames = { manager:"运营管理员", reviewer:"审核员", member:"普通用户" };
const permissions = {
  owner:["users","reports","tickets","notices","questions","roles","settings","backups","pairs","reset","quota","restore","migrate","archive"],
  manager:["users","reports","tickets","notices","questions","pairs"],
  reviewer:["reports"],
};

function choice(value, allowed) {
  if (!allowed.includes(value)) fail(400,"选项无效。");
  return value;
}

function operations(store, {mail, auth, text, imageValue, dateValue, storage}) {
  const {one,all,run,transaction} = store;
  const log = (kind, actor, action, target="") => run(
    "INSERT INTO events(kind,actor,action,target,at) VALUES(?,?,?,?,?)",kind,actor,action,target,Date.now());
  const settings = () => ({...defaults,...JSON.parse(one("SELECT value FROM configuration WHERE key='site'")?.value || "{}")});
  const date = value => value ? dateValue(value,true) : "";
  const tierOf = user => user.admin ? "owner" : user.tier;
  const actor = user => user.admin ? auth.adminName : user.username;

  function track(user) {
    if (!user || user.admin) return;
    const day = chinaDay();
    const last = one("SELECT seen FROM visits WHERE day=? AND user_id=?",day,user.id);
    if (!last || last.seen < Date.now()-300000) {
      run("INSERT OR REPLACE INTO visits VALUES(?,?,?)",user.id,day,Date.now());
    }
  }

  function stats(users,spaces) {
    const days = Array.from({length:30},(_,i)=>({
      day:chinaDay(Date.now()-(29-i)*DAY),users:0,pairs:0,active:0
    }));
    const byDate = new Map(days.map(item=>[item.day,item]));
    for (const user of users) {
      const entry=byDate.get(chinaDay(user.createdAt));
      if (entry) entry.users++;
    }
    for (const space of spaces) {
      const entry=byDate.get(chinaDay(space.pairedAt));
      if (entry) entry.pairs++;
    }
    for (const row of all("SELECT day,count(*) AS n FROM visits WHERE day>=? GROUP BY day",days[0].day)) {
      if (byDate.has(row.day)) byDate.get(row.day).active=row.n;
    }
    return days;
  }

  function adminState(user) {
    const tier = tierOf(user);
    if (!permissions[tier]) fail(403,"需要后台管理权限。");
    const overview=store.overview(tier==="reviewer");
    const identity={role:"admin",tier,username:actor(user),id:user.id};
    const moderation=all("SELECT action,target,at,actor FROM events WHERE kind='review' ORDER BY id DESC LIMIT 100");
    const common={user:identity,reports:overview.reports,moderation};
    if (tier==="reviewer") return common;
    const result={
      ...common,users:overview.users,spaces:overview.spaces,
      trend:stats(overview.users,overview.spaces),
      tickets:all(`SELECT t.*, u.username FROM tickets t JOIN users u ON t.user_id=u.id
        ORDER BY (t.reply='') DESC,t.updated DESC`),
      notices:all("SELECT * FROM notices ORDER BY updated DESC"),
      questions:all("SELECT * FROM questions ORDER BY rowid DESC"),
      activity:all("SELECT * FROM events WHERE kind IN ('admin','review') ORDER BY id DESC LIMIT 12"),
      archives:one("SELECT count(*) AS n FROM separations WHERE archived IS NOT NULL").n,
    };
    if (tier==="owner") Object.assign(result,{
      settings:settings(),mailReady:mail.enabled,
      audit:all("SELECT * FROM events ORDER BY id DESC LIMIT 300"),
      storage:{
        engine:storage.engine, bytes:storage.size(),
        ...storageStats(store),
        counts:all("SELECT kind,count(*) AS n FROM entries GROUP BY kind"),
        latestArchive:one("SELECT at FROM snapshots WHERE kind='R2' ORDER BY at DESC LIMIT 1")?.at,
        snapshots:all("SELECT * FROM snapshots ORDER BY at DESC LIMIT 20"),
      },
    });
    return result;
  }

  function board() {
    return all(`SELECT group_concat(u.name,' 与 ') AS names,s.since,
      (SELECT count(*) FROM entries e WHERE e.space_id=s.id AND e.kind='wishes' AND e.completed=1) AS completed
      FROM spaces s JOIN members m ON m.space_id=s.id AND m.active=1 JOIN users u ON m.user_id=u.id
      JOIN ranking_votes v ON v.user_id=m.user_id AND v.space_id=s.id WHERE u.disabled=0
      GROUP BY s.id HAVING count(*)=2 ORDER BY s.since,completed DESC LIMIT 50`)
      .map(({since,...item})=>({...item,days:Math.max(1,1+(Date.parse(chinaDay())-Date.parse(since))/DAY)}));
  }

  function memberState(user,skipHistory=false) {
    const site = settings();
    const day=chinaDay();
    const data=store.state(user.id,skipHistory);
    data.site=site;
    data.staff=user.tier||null;
    data.mailEnabled=mail.enabled && site.mail;
    data.notices=all(`SELECT id,kind,title,body,updated FROM notices WHERE published=1
      AND (starts='' OR starts<=?) AND (ends='' OR ends>=?) ORDER BY updated DESC LIMIT 30`,day,day);
    data.tickets=all("SELECT body,reply,updated,created FROM tickets WHERE user_id=? ORDER BY updated DESC LIMIT 40",user.id);
    data.festival=site.festivals ? data.notices.find(n=>n.kind==="节日")?.title || holiday(day) : "";
    if (data.space) {
      const space=data.space.id;
      const separation=one("SELECT * FROM separations WHERE space_id=? AND archived IS NULL",space);
      data.separation=separation ? { mine:separation.requester===user.id, requested:separation.requested,
        ready:separation.confirmed ? separation.confirmed+DAY : null } : null;
      const votes=all("SELECT user_id FROM ranking_votes WHERE space_id=?",space);
      data.ranking={mine:votes.some(v=>v.user_id===user.id),count:votes.length};
      if (site.ranking) data.ranking.rows=board();
    }
    return data;
  }

  function pairRequest(user, body) {
    const space=user.space_id;
    if (!space || body.spaceId!==space) fail(409,"配对状态已变化，请刷新后重试。");
    transaction(()=>{
      const row=one("SELECT * FROM separations WHERE space_id=?",space);
      if (body.action==="request" && !row) {
        run("INSERT INTO separations(space_id,requester,requested) VALUES(?,?,?)",space,user.id,Date.now());
      } else if (body.action==="confirm" && row && row.requester!==user.id && !row.confirmed) {
        run("UPDATE separations SET confirmed=? WHERE space_id=?",Date.now(),space);
      } else if (body.action==="cancel" && row && !row.archived) {
        run("DELETE FROM separations WHERE space_id=?",space);
      } else fail(409,"请检查当前的解绑申请状态。");
      log("pair",user.username,{request:"发起解绑",confirm:"确认解绑",cancel:"撤回解绑"}[body.action],space);
    });
  }

  function resolvePair(space, decision) {
    transaction(()=>{
      const pending=one("SELECT * FROM separations WHERE space_id=? AND archived IS NULL",space);
      if (!pending) fail(409,"申请已撤回或已处理。");
      if (decision==="reject") {
        run("DELETE FROM separations WHERE space_id=?",space);
        return;
      }
      if (decision!=="approve" || !pending.confirmed || Date.now()<pending.confirmed+DAY) {
        fail(409,"双方确认并经过 24 小时冷静期后才能解除配对。");
      }
      const members=all("SELECT user_id FROM members WHERE space_id=? AND active=1",space);
      if (members.length!==2) fail(409,"配对状态已变化。");
      for (const {user_id:id} of members) {
        run("DELETE FROM sessions WHERE user_id=?",id);
        run("UPDATE users SET mood='' WHERE id=?",id);
      }
      run("UPDATE members SET active=0 WHERE space_id=?",space);
      run("DELETE FROM distance_shares WHERE space_id=?",space);
      run("UPDATE separations SET archived=? WHERE space_id=?",Date.now(),space);
      run("DELETE FROM ranking_votes WHERE space_id=?",space);
    });
  }

  function updateSettings(body) {
    const next=settings();
    if (body.title!==undefined) next.title=text(body.title,16);
    if (body.tagline!==undefined) next.tagline=text(body.tagline,70);
    if (body.theme!==undefined) next.theme=choice(body.theme,["auto","rose","ocean","sage","lilac","sunset"]);
    if (body.inviteHours!==undefined) next.inviteHours=choice(body.inviteHours,[1,6,12,24,48,72]);
    for (const key of ["registration","maintenance","mail","festivals","ranking"]) {
      if (body[key]!==undefined) next[key]=choice(body[key],[true,false]);
    }
    transaction(()=>{
      for (const kind of ["logo","cover"]) {
        if (body[kind]===undefined) continue;
        const image=imageValue(body[kind],kind==="logo"?250000:1500000);
        if (image) run("INSERT OR REPLACE INTO identity_images VALUES(?,?)",kind,image);
        else run("DELETE FROM identity_images WHERE kind=?",kind);
        next[kind]=image ? "/api/branding/"+kind+"?v="+Date.now() : "";
      }
      run("INSERT OR REPLACE INTO configuration VALUES('site',?)",JSON.stringify(next));
    });
  }

  function notice(method,id,body) {
    if (method!=="POST" && !one("SELECT 1 FROM notices WHERE id=?",id)) fail(404,"公告不存在。");
    if (method==="DELETE") return run("DELETE FROM notices WHERE id=?",id);
    const starts=date(body.starts), ends=date(body.ends);
    if (starts && ends && starts>ends) fail(400,"结束日期不能早于发布日期。");
    run("INSERT OR REPLACE INTO notices VALUES(?,?,?,?,?,?,?,?)",id,choice(body.kind,["公告","维护","节日"]),
      text(body.title,60),text(body.body,1000),starts,ends,Number(choice(body.published,[true,false])),Date.now());
  }

  function question(method,id,body) {
    if (method!=="POST" && !one("SELECT 1 FROM questions WHERE id=?",id)) fail(404,"题目不存在。");
    transaction(()=>{
      if (method==="DELETE") run("DELETE FROM questions WHERE id=?",id);
      else {
        const day=date(body.scheduled);
        const value=text(body.body,120);
        const enabled=choice(body.enabled,[true,false]);
        if (one("SELECT 1 FROM questions WHERE id<>? AND body=?",id,value)) fail(409,"题目已存在。");
        if (enabled && day && one("SELECT 1 FROM questions WHERE id<>? AND scheduled=? AND enabled=1",id,day)) {
          fail(409,"当天已有指定问题。");
        }
        run(`INSERT INTO questions VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET
          body=excluded.body,enabled=excluded.enabled,scheduled=excluded.scheduled`,id,value,Number(enabled),day);
      }
      if (!one("SELECT 1 FROM questions WHERE enabled=1 AND scheduled=''")) fail(409,"至少保留一道启用的轮换题。");
    });
  }

  async function adminAction(user, route, method, body) {
    const tier=tierOf(user);
    const parsed=route.match(/^\/api\/admin\/([a-z]+)(?:\/([a-z0-9-]+))?$/);
    if (!parsed || !permissions[tier]?.includes(parsed[1])) fail(403,"当前角色没有这项权限。");
    const resource=parsed[1], id=parsed[2];
    const collection=["notices","questions"].includes(resource);
    const allowed=collection ? (id?["DELETE","PATCH"]:["POST"]) :
      resource==="settings"&&!id ? ["PATCH"] :
      ["archive","migrate","backups"].includes(resource) ? (id?[]:["POST"]) :
      resource==="restore" ? (id?["POST"]:[]) :
      id&&!["settings","backups"].includes(resource) ? ["PATCH"] : [];
    if (!allowed.includes(method)) fail(400,"操作或目标不正确。");
    let target=id || "", action="", kind="admin";
    if (["users","roles","reset"].includes(resource)) {
      const account=store.member(id);
      if (!account) fail(404,"找不到此用户。");
      if (tier!=="owner" && account.tier) fail(403,"只有站长可以管理后台成员。");
      target=account.username;
      if (resource==="roles") {
        const role=choice(body.tier,["manager","reviewer","member"]);
        if (role==="member") run("DELETE FROM staff WHERE user_id=?",id);
        else run("INSERT OR REPLACE INTO staff VALUES(?,?)",id,role);
        run("DELETE FROM sessions WHERE user_id=?",id);
        action="权限调整为"+roleNames[role];
      } else if (resource==="reset") {
        await mail.reset(account);
        action="发送密码重置邮件";
      } else if (body.action==="logout") {
        run("DELETE FROM sessions WHERE user_id=?",id);
        action="退出所有设备";
      } else if (body.name!==undefined) {
        run("UPDATE users SET name=? WHERE id=?",text(body.name,20),id);
        action="修改昵称";
      } else {
        store.setDisabled(id,choice(body.disabled,[true,false]));
        action=body.disabled?"停用账号":"恢复账号";
      }
    } else if (resource==="reports") {
      const detail=one("SELECT username,kind FROM entries e JOIN users u ON u.id=e.author WHERE e.id=?",id);
      store.moderate(id,body.decision,key=>stashEntry(store,key));
      kind="review";
      action=body.decision==="remove"?"删除被举报内容":"保留被举报内容";
      target=(detail?.username||"")+" · "+(detail?.kind==="messages"?"留言":"日常");
    } else if (resource==="pairs") {
      resolvePair(id,body.decision);
      action=body.decision==="approve"?"解绑并归档":"驳回解绑";
    } else if (resource==="tickets") {
      if (!run("UPDATE tickets SET reply=?,updated=? WHERE id=?",text(body.reply,800),Date.now(),id).changes) fail(404,"反馈不存在。");
      action="回复用户反馈";
    } else if (collection) {
      const uid=id||randomUUID();
      if (resource==="notices") notice(method,uid,body);
      else question(method,uid,body);
      action=({POST:"新增",PATCH:"编辑",DELETE:"删除"})[method]+(resource==="notices"?"公告":"每日问题");
      target=resource==="notices"&&body.title ? body.title : uid.slice(0,8);
    } else if (resource==="settings") {
      updateSettings(body);
      action="更新站点配置";
      target=Object.keys(body).filter(k=>Object.hasOwn(defaults,k)).join(", ");
    } else if (resource==="quota") {
      setQuota(store,id,body.miB);
      action="调整相册额度至 "+body.miB+" MiB";
    } else if (resource==="restore") {
      restore(store,user,id);
      action="恢复审核回收站内容";
    } else if (resource==="migrate" || resource==="archive") {
      if (!store.maintenance || !store.vault) fail(409,"请先连接 R2。");
      await store.maintenance(resource);
      action=resource==="archive"?"备份至独立存储桶":"迁移旧照片";
    } else if (resource==="backups") {
      if (!storage.backup) fail(409,"当前环境不支持备份。");
      if (one("SELECT 1 FROM snapshots WHERE at>?",Date.now()-60000)) fail(429,"请在一分钟后再试。");
      const marker=await storage.backup();
      run("INSERT OR IGNORE INTO snapshots VALUES(?,?,?)",marker,storage.engine,Date.now());
      action="创建备份记录";
      target=storage.engine;
    }
    log(kind,actor(user),action,target);
  }

  function memberAction(user, route, body) {
    if (route==="/api/separation") pairRequest(user,body);
    else if (route==="/api/ranking") {
      if (!user.space_id || user.space_id!==body.spaceId) fail(409,"请先配对并刷新页面。");
      if (choice(body.join,[true,false])) {
        if (!settings().ranking) fail(409,"榜单未开放。");
        run("INSERT OR IGNORE INTO ranking_votes VALUES(?,?)",user.space_id,user.id);
      } else run("DELETE FROM ranking_votes WHERE space_id=? AND user_id=?",user.space_id,user.id);
    } else if (route==="/api/tickets") {
      run("INSERT INTO tickets(id,user_id,body,created,updated) VALUES(?,?,?,?,?)",
        randomUUID(),user.id,text(body.body,800),Date.now(),Date.now());
    } else fail(404,"请求不存在。");
  }

  return { log, settings, track, adminState, memberState, adminAction, memberAction };
}

module.exports={ operations };
