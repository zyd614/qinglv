const { randomUUID } = require("node:crypto");
const { accounts, genders, defaults, normalize } = require("./accounts");
const { operations } = require("./operations");
const { notifications } = require("./notifications");
const { fail, hash } = require("./database");
const { togetherState, togetherAction, award, capturePhoto } = require("./together");
const { gameRequest } = require("./games");
const {stageMedia,acceptMedia,retire,unpack,readMedia,checkSpace,bucketMeter}=require("./media");
const {stashEntry,restore}=require("./recycling");
const {privateStatus,personalExport,clearPersonal,closeAccount}=require("./privacy");
const {liveUpdates,markRead}=require("./live");
const {memberSync}=require("./sync");
const {verifyLatestArchive}=require("./archives");
const {voiceValue,serveVoice,shareStatus,shareAction}=require("./sharing");
const {togetherCatalog}=require("./catalog");
const {validateTrack,songFields,connectLibrary,serveLibrary}=require("./listening");
const {configureWish,bumpWish,updateWishDetail}=require("./wish-details");

const { Buffer } = require("node:buffer");

function json(res, status, result) {
  return Response.json(result, { status, headers: res });
}

async function bodyOf(req, limit) {
  if (req.method === "GET" || (req.method === "DELETE" && !Number(req.headers["content-length"]))) return {};
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") fail(415, "请使用 JSON。");
  const chunks = [];
  let size = 0;
  for await (const chunk of req.body || []) {
    size += chunk.length;
    if (size > limit) fail(413, "上传内容太大。");
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
  catch { fail(400, "请求格式不正确。"); }
  if (!data || Array.isArray(data) || typeof data !== "object") fail(400, "请求格式不正确。");
  return data;
}

function text(value, max, optional = false) {
  const clean = typeof value === "string" ? value.trim() : "";
  if (!clean && !optional) fail(400, "请填写内容。");
  if (clean.length > max) fail(400, `最多填写 ${max} 个字符。`);
  return clean;
}

function dateValue(value, allowFuture = false) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value || value < "1900-01-01" ||
      (!allowFuture && value > new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10))) fail(400, "请填写有效的日期。");
  return value;
}

function imageValue(value, maxBytes) {
  if (value === "" || value === undefined) return "";
  if (typeof value !== "string") fail(400, "图片格式不正确。");
  const match = /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value);
  if (!match) fail(400, "请上传 JPG、PNG 或 WebP 图片。");
  const data = Buffer.from(match[2], "base64");
  if (data.length > maxBytes) fail(413, "图片太大，请先压缩。");
  const type = match[1];
  const magic = data.subarray(0, 12).toString("hex");
  const valid = (type === "png" && magic.startsWith("89504e470d0a1a0a")) ||
    (type === "jpeg" && magic.startsWith("ffd8ff")) ||
    (type === "webp" && magic.startsWith("52494646") && magic.endsWith("57454250"));
  if (!valid) fail(400, "图片格式不正确。");
  return value;
}

function updateProfile(store, user, body, uploaded) {
  const before = store.one("SELECT * FROM users WHERE id=?", user.id);
  const gender = body.gender ?? before.gender;
  if (!genders.includes(gender)) fail(400, "请选择性别。");
  const theme = body.theme ?? (gender === before.gender ? before.theme : defaults(gender));
  const background = body.background ?? before.background;
  if (!["rose", "ocean", "lilac", "sage", "sunset"].includes(theme) ||
      !["paper", "lines", "blush", "grid", "dots"].includes(background)) fail(400, "请选择可用的主题和背景。");
  const name = text(body.name ?? before.name, 20);
  const birthday = body.birthday === undefined ? before.birthday : body.birthday === "" ? "" : dateValue(body.birthday);
  const avatar = text(body.avatar ?? before.avatar, 4, true) || Array.from(name)[0];
  const image = uploaded===undefined ? before.image : uploaded;
  if (image!==before.image) {
    acceptMedia(store,image);
    retire(store,before.image);
  }
  store.run(`UPDATE users SET name=?,gender=?,avatar=?,image=?,birthday=?,theme=?,background=? WHERE id=?`,
    name, gender, avatar, image, birthday, theme, background, user.id);
}

function updateAppearance(store,user,body,uploaded) {
  const old=store.one("SELECT * FROM appearance WHERE id=?",user.id);
  const {shortcuts}=body;
  if (shortcuts!==undefined&&(!Array.isArray(shortcuts)||shortcuts.length!==togetherCatalog.homeShortcuts.length||
      new Set(shortcuts).size!==shortcuts.length||shortcuts.some(key=>typeof key!=="string"||
        !Object.hasOwn(togetherCatalog.pages,key)||!togetherCatalog.pages[key][2]))) {
    fail(400,"请为首页选择四个不同的常用入口。");
  }
  const font=body.font??old?.font??"auto",decor=body.decor??old?.decor??"auto";
  const visible=body.visible===undefined?old?.visible!==0:body.visible;
  if (!["auto","sans","serif","kai"].includes(font)||!["auto","bloom","harbor","hills","spring","summer","catSpring","catSummer","catAutumn","catWinter","seasons","none"].includes(decor)
      ||typeof visible!=="boolean") fail(400,"请检查字体、插画和在线设置。");
  const image=uploaded===undefined?old?.image||"":uploaded;
  if (uploaded!==undefined) {
    acceptMedia(store,uploaded);
    retire(store,old?.image);
  }
  updateProfile(store,user,{theme:body.theme,background:body.background});
  if (!visible) store.run("DELETE FROM together_log WHERE kind='availability' AND author=?",user.id);
  store.run(`INSERT INTO appearance(id,font,decor,image,visible,revision,shortcuts) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET font=excluded.font,decor=excluded.decor,image=excluded.image,
    visible=excluded.visible,revision=excluded.revision,shortcuts=excluded.shortcuts`,
    user.id,font,decor,image,Number(visible),uploaded===undefined?old?.revision||0:Date.now(),
    shortcuts?JSON.stringify(shortcuts):old?.shortcuts||"[]");
}

function planFields(body) {
  const category = body.category ?? "日常";
  if (!["日常","旅行","美食","约会","成长","纪念"].includes(category)) fail(400, "请选择心愿分类。");
  const due = body.due === undefined || body.due === "" ? "" : dateValue(body.due, true);
  return [category, due];
}

function checkReply(store,space,body) {
  if (body.replyTo==null) return null;
  const id=text(body.replyTo,40);
  if (!store.one("SELECT 1 FROM entries WHERE kind='messages' AND space_id=? AND id=?",space,id))
    fail(404,"原留言已不可用，请取消引用后再发送。");
  return id;
}

// A lost response must not cause another diary entry, reward or album attachment.
function dailyEntryId(user,requestId) {
  if (!user.space_id) fail(403,"请先和另一半完成配对。");
  if (typeof requestId!=="string"||!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(requestId))
    fail(400,"发布编号格式不正确。");
  const id=hash(JSON.stringify(["dailies",user.space_id,user.id,requestId.toLowerCase()]));
  return [id.slice(0,8),id.slice(8,12),id.slice(12,16),id.slice(16,20),id.slice(20,32)].join("-");
}
function dailyPublished(store,user,id,body) {
  const row=store.one("SELECT content,image FROM entries WHERE id=? AND space_id=? AND author=? AND kind='dailies'",
    id,user.space_id,user.id);
  if (!row) {
    if (store.one("SELECT id FROM recycle WHERE id=?",id)) fail(409,"这篇日常已移入回收站。");
    return false;
  }
  const image=imageValue(body.image,4*1024*1024);
  const digest=value=>{
    const file=unpack(value);
    return file.digest||hash(file.bytes);
  };
  if (row.content!==text(body.content,500,!!image)||!!row.image!==!!image||image&&digest(image)!==digest(row.image))
    fail(409,"这篇日常已有不同的内容，请先查看手记。");
  return true;
}

function writeSpace(store, mail, user, route, method, body,uploaded,dailyId) {
  const space = user.space_id;
  if (!space) fail(403, "请先和另一半完成配对。");
  const { run } = store;
  if (route === "/api/anniversary" && method === "PATCH") {
    run("UPDATE spaces SET since=? WHERE id=?", dateValue(body.since), space);
  } else if (route === "/api/mood" && method === "PATCH") {
    store.transaction(()=>togetherAction(store,user,"mood",body,{text,dateValue}));
  } else if (method==="POST"&&route==="/api/messages/react") {
    const id=text(body.id,40);
    if (body.emoji!==""&&!togetherCatalog.reactions.includes(body.emoji)) fail(400,"请选择支持的回应。");
    store.transaction(()=>{
      if (!store.one("SELECT 1 FROM entries WHERE kind='messages' AND id=? AND space_id=?",id,space))
        fail(404,"这条留言已不可用。");
      if (!body.emoji) run("DELETE FROM message_reactions WHERE entry_id=? AND user_id=?",id,user.id);
      else run(`INSERT INTO message_reactions VALUES(?,?,?) ON CONFLICT(entry_id,user_id)
        DO UPDATE SET emoji=excluded.emoji`,id,user.id,body.emoji);
    });
  } else if (method === "POST" && /^\/api\/(dailies|messages|wishes)$/.test(route)) {
    const kind = route.slice(5);
    const image=uploaded||"";
    const voice=kind==="messages"&&body.voice!==undefined;
    const content=voice?`语音留言 · ${body.seconds} 秒`:
      text(body.content, { dailies: 500, messages: 300, wishes: 100 }[kind], !!image);
    const id = dailyId || randomUUID();
    store.transaction(() => {
      if (image) {
        checkSpace(store,space,unpack(image).size);
        acceptMedia(store,image);
      }
      run(`INSERT INTO entries(id,space_id,author,kind,content,image,created_at) VALUES(?,?,?,?,?,?,?)`,
        id, space, user.id, kind, content, image, Date.now());
      if (kind === "messages") {
        const replyTo=checkReply(store,space,body);
        run("INSERT INTO message_status(entry_id) VALUES(?)",id);
        // Keep only an ID. Removing a quoted message must also hide its preview.
        if (replyTo||image&&!voice) run("INSERT INTO message_links VALUES(?,?,?)",id,replyTo,Number(!!image&&!voice));
      }
      if (kind === "dailies") {
        if (body.album) togetherAction(store,user,"bookadd",{id:body.album,photos:[id]},{text,dateValue});
        award(store,user,"diary");
        if (body.challenge!==undefined) {
          if (!image) fail(400,"请添加照片。");
          capturePhoto(store,user,id,body.challenge);
        }
      } else if (kind === "wishes") {
        run("INSERT INTO plans(entry_id,category,due) VALUES(?,?,?)", id, ...planFields(body));
        configureWish(store,user,id,body,{},text,true);
      } else if (kind === "messages" && body.answerDay !== undefined) {
        const prompt = store.questionFor(space);
        if (prompt.day !== body.answerDay) fail(409, "今天的问题更新了，请刷新后再回答。");
        const result = run(`INSERT INTO answers VALUES(?,?,?,?,?) ON CONFLICT(space_id,author,day) DO NOTHING`,
          id, space, user.id, prompt.day, prompt.question);
        if (!result.changes) fail(409, "今天已经回答过了，去信箱看看吧。");
        award(store,user,"answer",prompt.day);
      }
    });
    if (kind === "messages") mail.notify(user);
    return 201;
  } else if (route === "/api/star" && method === "PATCH") {
    const id = text(body.id, 40);
    if (typeof body.starred !== "boolean") fail(400, "收藏状态无效。");
    const item = store.one("SELECT id FROM entries WHERE id=? AND space_id=? AND kind IN ('messages','dailies')", id, space);
    if (!item) fail(404, "内容不存在。");
    if (body.starred) run("INSERT OR IGNORE INTO stars VALUES(?,?)", user.id, id);
    else run("DELETE FROM stars WHERE user_id=? AND entry_id=?", user.id, id);
  } else if (route === "/api/reports" && method === "POST") {
    const id = text(body.id, 40);
    const record = store.one(`SELECT id FROM entries WHERE space_id=? AND id=? AND kind IN ('dailies','messages')`, space, id);
    if (!record) fail(404, "内容不存在。");
    run("INSERT OR IGNORE INTO reports VALUES(?,?,?)", id, user.id, Date.now());
  } else if (/^\/api\/wishes\/[a-f0-9-]+$/.test(route) && ["PATCH","DELETE"].includes(method)) {
    const id = route.split("/").pop();
    store.transaction(() => {
      const item = store.one(`SELECT e.completed,d.rev,d.body FROM entries e LEFT JOIN wish_details d ON d.entry_id=e.id
        WHERE e.id=? AND e.space_id=? AND e.kind='wishes'`, id, space);
      if (!item) fail(404, "心愿不存在。");
      if ((body.action!==undefined||body.rev!==undefined)&&body.rev!==(item.rev||0))
        fail(409,"心愿已更新，请刷新后再操作。");
      const plan=JSON.parse(item.body||"{}");
      if (method === "DELETE"||body.action==="trash") {
        stashEntry(store,id);
        run("DELETE FROM entries WHERE id=? AND space_id=?", id, space);
      } else if (body.action!==undefined) {
        updateWishDetail(store,user,id,body,item,plan,text,dateValue);
      } else if (typeof body.completed === "boolean") {
        if (item.completed === Number(body.completed)) return;
        run("UPDATE entries SET completed=? WHERE id=? AND space_id=?", Number(body.completed), id, space);
        run(`INSERT INTO plans VALUES(?,'日常','',?) ON CONFLICT(entry_id) DO UPDATE SET finished=excluded.finished`,
          id, body.completed ? Date.now() : null);
        bumpWish(store,id);
      } else {
        run("UPDATE entries SET content=? WHERE id=? AND space_id=?", text(body.content,100), id, space);
        run(`INSERT INTO plans(entry_id,category,due) VALUES(?,?,?) ON CONFLICT(entry_id)
          DO UPDATE SET category=excluded.category,due=excluded.due`, id, ...planFields(body));
        configureWish(store,user,id,body,plan,text);
      }
    });
  } else if (method === "DELETE" && /^\/api\/(dailies|messages)\//.test(route)) {
    fail(403, "仅平台管理员可以处理已反馈的内容。");
  } else fail(404, "未找到请求的内容。");
  return 200;
}

function createApi(store, config, sendMail, waitUntil) {
  connectLibrary(store,config);
  const auth = accounts(store, config);
  const live=liveUpdates(store);
  const meter=bucketMeter(store);
  let checkingArchive;
  const sync=memberSync();
  const mail = notifications(config, store, sendMail, waitUntil);
  const ops = operations(store,{mail,auth,text,imageValue,dateValue,storage:store.storage});
  const attempts = new Map();
  function throttle(key, limit) {
    const now = Date.now();
    let current = attempts.get(key);
    if (!current || current.until < now) {
      for (const [k, item] of attempts) if (item.until < now) attempts.delete(k);
      current = { count: 0, until: now + 60000 };
      attempts.set(key, current);
    }
    if (++current.count > limit) fail(429, "操作太频繁，请稍后再试。");
  }

  async function api(req, res, route, ip) {
    const method = req.method;
    if (method==="GET" && route==="/api/site") return json(res,200,ops.settings());
    if (method==="GET" && /^\/api\/branding\/(logo|cover)$/.test(route)) {
      const image=store.one("SELECT data FROM identity_images WHERE kind=?",route.split("/").pop())?.data;
      if (!image) fail(404,"图片不存在。");
      res.set("Content-Type",image.slice(5,image.indexOf(";")));
      return new Response(Buffer.from(image.split(",")[1],"base64"),{headers:res});
    }
    if (method !== "GET") {
      const origin = req.headers.origin;
      if (req.headers["sec-fetch-site"] === "cross-site" ||
          (origin && ![`http://${req.headers.host}`, `https://${req.headers.host}`, config.SITE_URL].includes(origin))) {
        fail(403, "请从本站提交。");
      }
    }
    const entering = method === "POST" && ["/api/register", "/api/login"].includes(route);
    if (route==="/api/recover" && method==="POST") {
      throttle("recover:"+ip,10);
      const account=await auth.recover(await bodyOf(req,16384));
      ops.log("security",account,"重设密码");
      return json(res,200,{ok:true});
    }
    if (entering) throttle(ip + route, route === "/api/register" ? 12 : 40);
    if (!entering && route !== "/api/logout" && !auth.current(req)) fail(401, "请先登录。");
    const payload = await bodyOf(req, ["/api/messages","/api/dailies","/api/together/song","/api/together/surprise","/api/profile","/api/appearance","/api/admin/settings"].includes(route) ?
      6 * 1024 * 1024 : route==="/api/game/sketch" ? 128*1024 : 16384);
    const settings=ops.settings();
    if (route==="/api/register" && (!settings.registration || settings.maintenance)) fail(403,"暂未开放注册。");
    let user;
    if (entering) {
      const signup=route==="/api/register";
      try {
        user=await auth.enter(req,res,payload,signup,settings.theme==="auto"?null:settings.theme);
      } catch (error) {
        if (!signup && [401,403].includes(error.status)) {
          const name=normalize(payload.username);
          const known=name===auth.adminName || store.one("SELECT 1 FROM users WHERE username=?",name);
          ops.log("security",known?name:"未知账号","登录失败");
        }
        throw error;
      }
      ops.log("login",user.admin?auth.adminName:user.username,signup?"注册并登录":"登录成功");
    } else user=auth.current(req);
    // The session owns the identity. A stale tab must not write under a different account.
    const expected = req.headers["x-encounter-user"];
    if (!entering && expected && user && expected !== (user.admin ? "admin" : user.id)) {
      fail(412, "当前账号已切换，请刷新页面。");
    }
    if (method === "POST" && route === "/api/logout") {
      if (user?.space_id) live.hide(user);
      auth.logout(req, res);
      return json(res, 200, { ok: true });
    }
    if (!user) fail(401, "请重新登录。");
    const expectedSpace=req.headers["x-encounter-space"];
    if (!entering && expectedSpace && expectedSpace!==user.space_id) fail(412,"配对已变更，请刷新页面。");
    if (settings.maintenance && !user.admin && !user.tier) {
      auth.logout(req,res);
      fail(401,"站点正在维护，请稍后再试。");
    }
    const reading = method === "GET" && route === "/api/state";
    function recheck() {
      const latest=auth.current(req);
      if (!latest || latest.id!==user.id || latest.space_id!==user.space_id || latest.tier!==user.tier ||
          latest.admin!==user.admin) fail(412,"会话或配对已变更，请重新登录。");
    }
    if (method==="GET"&&route.startsWith("/api/library/")) {
      if (!user.space_id) fail(403,"请完成配对后再听歌。");
      throttle("library:"+user.id,120);
      return serveLibrary(store,config.LICENSED_MUSIC,route.slice("/api/library/".length),res,req.headers.range,recheck);
    }
    const media = route.match(/^\/api\/(avatars|photos|backgrounds|voices|tracks|reveals)\/([a-f0-9-]+)$/);
    if (method === "GET" && media) {
      const staffReport=user.tier && ["photos","voices"].includes(media[1]) && store.one("SELECT 1 FROM reports WHERE entry_id=?",media[2]);
      const authorized=()=>media[1]==="reveals"?
        user.space_id&&store.one(`SELECT f.image FROM reveal_files f JOIN together_log t ON t.id=f.id AND t.space_id=f.space_id
          WHERE f.space_id=? AND f.id=? AND t.kind='surprise' AND json_extract(t.body,'$.at')<=?`,user.space_id,media[2],Date.now())?.image:
        media[1]==="tracks"?
        user.space_id&&store.one("SELECT image FROM track_files WHERE id=? AND space_id=?",media[2],user.space_id)?.image:
        store.picture(staffReport ? {admin:true} : user, media[1], media[2]);
      const image=authorized();
      if (!image) fail(404,"找不到这份媒体文件。");
      const file=await readMedia(store,image);
      recheck();
      if (authorized()!==image) fail(404,"媒体文件已更新。");
      res.set("Content-Type",file.type);
      if (media[1]==="voices"||media[1]==="tracks") return serveVoice(file.bytes,res,req.headers.range);
      return new Response(file.bytes,{headers:res});
    }

    if (user.admin || route.startsWith("/api/admin/")) {
      if (!user.admin && !user.tier) fail(403,"需要后台管理权限。");
      if (method==="POST" && route==="/api/admin/verify-archive") {
        if (!user.admin) fail(403,"仅站长可校验备份。");
        if (!store.vault) fail(409,"本站尚未连接备份桶。");
        throttle("verify-archive",4);
        const result=await (checkingArchive??=verifyLatestArchive(store).finally(()=>{checkingArchive=null;}));
        recheck();
        return json(res,200,result);
      }
      if (method==="GET" && route==="/api/admin/r2-usage") {
        if (!user.admin) fail(403,"仅站长可查询云端容量。");
        if (store.storage.engine!=="Cloudflare"||!store.media||!store.vault) fail(409,"当前站点未连接两个 R2 存储桶。");
        throttle("r2-usage",12);
        const report=await meter.read();
        recheck();
        return json(res,200,report);
      }
      if (!reading && !entering && !(method==="GET" && route==="/api/admin/state")) {
        await ops.adminAction(user,route,method,payload);
      }
      const dashboard=ops.adminState(user);
      if (dashboard.storage) dashboard.storage.r2=meter.cached();
      return json(res,200,dashboard);
    }

    if (route==="/api/distance" && method==="GET") return json(res,200,shareStatus(store,user,true));
    if (route==="/api/live" && method==="POST") {
      throttle("live:"+user.id,180);
      return json(res,200,await live.poll(user,payload,recheck));
    }
    if (route==="/api/messages/read" && method==="POST") {
      throttle("read:"+user.id,90);
      const receipts=markRead(store,user,payload.ids);
      if (receipts.ids.length) live.changed(user.space_id);
      return json(res,200,receipts);
    }
    const game=route.match(/^\/api\/game\/(gomoku|memory|sketch)$/);
    if (game && ["GET","POST"].includes(method)) {
      if (method==="POST") throttle(route+user.id,90);
      const execute=()=>gameRequest(store,user,game[1],method,payload,text,req.headers["x-game-revision"]);
      return json(res,200,method==="POST"?store.transaction(execute):execute());
    }
    ops.track(user);
    let status = entering && route === "/api/register" ? 201 : 200;
    if (!entering && !reading) {
      let uploaded;
      const isProfile=route==="/api/profile" && method==="PATCH";
      const isAppearance=route==="/api/appearance" && method==="PATCH";
      const isMessage=route==="/api/messages"&&method==="POST";
      const isDaily=route==="/api/dailies"&&method==="POST";
      const dailyId=isDaily&&payload.requestId!==undefined?dailyEntryId(user,payload.requestId):null;
      const replay=dailyId&&dailyPublished(store,user,dailyId,payload);
      if (isMessage) {
        if (!user.space_id) fail(403,"请先和另一半完成配对。");
        if (payload.voice!==undefined&&payload.image!==undefined) fail(400,"语音和图片请分开发送。");
        if (payload.answerDay!==undefined&&(payload.voice!==undefined||payload.image!==undefined||payload.replyTo!=null))
          fail(400,"每日问答请单独提交文字。");
        // Check before R2 writes and again in the transaction if moderation raced the upload.
        if (payload.image!==undefined||payload.voice!==undefined) checkReply(store,user.space_id,payload);
      }
      if (!replay && payload.image!==undefined && (isProfile || isAppearance || isMessage || isDaily || route==="/api/together/surprise"&&method==="POST")) {
        const raw=imageValue(payload.image,(isProfile?1:isAppearance?2:4)*1024*1024);
        if (raw) {
          throttle("upload:"+user.id,20);
          if (!isProfile && !isAppearance) checkSpace(store,user.space_id,unpack(raw).size);
          uploaded=await stageMedia(store,raw);
          recheck();
        } else uploaded="";
      }
      if (isMessage && payload.voice!==undefined) {
        throttle("upload:"+user.id,20);
        const raw=voiceValue(payload);
        checkSpace(store,user.space_id,unpack(raw).size);
        uploaded=await stageMedia(store,raw);
        recheck();
      }
      if (route==="/api/distance"&&method==="POST") {
        if (payload.action!=="stop") throttle("share:"+user.id,8);
        store.transaction(()=>shareAction(store,user,payload));
        live.changed(user.space_id);
      } else if (isAppearance) {
        store.transaction(()=>updateAppearance(store,user,payload,uploaded));
        if (payload.visible===false) {
          live.hide(user);
          live.changed(user.space_id);
        }
      } else if (route==="/api/privacy/restore" && method==="POST") {
        restore(store,user,text(payload.id,40));
      } else if (method==="POST" && /^\/api\/privacy\/(export|clear|close)$/.test(route)) {
        throttle("privacy:"+user.id,6);
        await auth.verifySelf(user,payload.password);
        recheck();
        if (route.endsWith("/export")) return json(res,200,personalExport(store,user));
        const closing=route.endsWith("/close");
        if (payload.confirm!==(closing?"注销账号":"清理资料")) fail(400,"请按提示输入确认文字。");
        store.transaction(()=>{
          if (closing) closeAccount(store,user);
          else clearPersonal(store,user);
        });
        if (closing) {
          auth.logout(req,res);
          return json(res,200,{closed:true});
        }
      } else if (/^\/api\/together\/[a-z]+$/.test(route) && route!=="/api/together/mood" && method==="POST") {
        throttle(route+user.id,route.endsWith("/kiss")?10:60);
        const song=route==="/api/together/song"?songFields(payload,text):null;
        if (song&&payload.audio!==undefined) {
          if (!user.space_id) fail(403,"请先完成配对。");
          throttle("upload:"+user.id,20);
          const raw=validateTrack(payload);
          checkSpace(store,user.space_id,unpack(raw).size);
          uploaded=await stageMedia(store,raw);
          recheck();
        }
        store.transaction(()=>togetherAction(store,user,route.split("/").pop(),payload,{text,dateValue,uploaded,song}));
      } else if (["/api/separation","/api/ranking","/api/tickets"].includes(route) && method==="POST") {
        throttle(route+user.id,10);
        ops.memberAction(user,route,payload);
      } else if (route === "/api/invites" && method === "POST") {
        throttle("invite:" + user.id, 15);
        store.invite(user.id,settings.inviteHours);
      } else if (route === "/api/join" && method === "POST") {
        throttle("join:" + user.id, 12);
        const code = text(payload.code, 40).toUpperCase().replace(/[\s-]/g, "");
        store.join(user.id, code);
      } else if (route === "/api/profile" && method === "PATCH") {
        store.transaction(()=>updateProfile(store,user,payload,uploaded));
      } else if (route === "/api/email" && method === "POST") {
        if (!settings.mail) fail(409,"邮件提醒暂时关闭。");
        throttle("mail:" + user.id, 10);
        await mail.verify(user.id, payload.email, payload.code);
      } else if (route === "/api/email" && method === "DELETE") {
        mail.disable(user.id);
      } else {
        if (route === "/api/messages") throttle("message:" + user.id, 20);
        if (route === "/api/messages/react") throttle("react:" + user.id, 60);
        // Another request can commit while R2 is being written. Check again before the synchronous insert.
        if (!replay&&!(dailyId&&uploaded&&dailyPublished(store,user,dailyId,payload)))
          status = writeSpace(store, settings.mail ? mail : {notify(){}}, user, route, method, payload,uploaded,dailyId);
      }
    }
    if (user.space_id && !entering && !reading &&
      /^\/api\/(messages|dailies|profile|mood|anniversary|wishes|together|privacy\/restore)(\/|$)/.test(route))
      live.changed(user.space_id);
    const requestSync=req.headers["x-encounter-sync"];
    const streaming=requestSync==="v1"||/^v1(?:\.[0-9a-f]{32}){8}$/.test(requestSync);
    const revision=streaming && store.revision();
    const skipHistory=reading && streaming && sync.reusable(user,requestSync,revision);
    const data=ops.memberState(user,skipHistory);
    data.privacy=privateStatus(store,store.member(user.id));
    if (data.space) {
      data.together=togetherState(store,data);
      // Only show today's Beijing date on the home page and in messages.
      for (const person of Object.values(data.profiles)) {
        const today=data.together.rows.find(r=>r.kind==="mood"&&r.day===data.prompt.day&&r.author===person.id);
        person.mood=today?.mood||"";
      }
      data.user.mood=data.profiles[data.user.id].mood;
      data.distance=shareStatus(store,{id:user.id,space_id:data.space.id});
    }
    res.set("X-Server-Time",String(Date.now()));
    if (data.space && streaming) {
      return sync.send(data,entering?"v1":requestSync,res,status,revision,skipHistory);
    }
    return json(res, status, data);
  }

  return async function handle(req, route, ip) {
    const headers = new Headers({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    try {
      return await api(req, headers, route, ip);
    } catch (error) {
      if (!error.status) console.error("请求失败", error.code || error.name);
      return json(headers, error.status || 500, { error: error.status ? error.message : "服务暂时不可用。" });
    }
  };
}

module.exports = { createApi };
