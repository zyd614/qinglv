const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { randomUUID } = require("node:crypto");
const { accounts, genders, defaults } = require("./accounts");
const { notifications } = require("./notifications");
const { openStore, fail } = require("./database");

const assets = new Map([
  ["/", ["index.html", "text/html"]], ["/index.html", ["index.html", "text/html"]],
  ["/app.js", ["app.js", "text/javascript"]], ["/styles.css", ["styles.css", "text/css"]],
  ["/lucide.js", ["node_modules/lucide/dist/umd/lucide.min.js", "text/javascript"]],
  ["/landscape.svg", ["landscape.svg", "image/svg+xml"]],
  ["/cranes.svg", ["cranes.svg", "image/svg+xml"]],
  ["/mark.svg", ["mark.svg", "image/svg+xml"]],
]);

function json(res, status, result) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(result));
}

async function bodyOf(req, limit) {
  if (req.method === "GET" || (req.method === "DELETE" && !Number(req.headers["content-length"]))) return {};
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") fail(415, "请使用 JSON。");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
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

function dateValue(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value || value < "1900-01-01" ||
      value > new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10)) fail(400, "请填写有效的日期。");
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

function updateProfile(store, user, body) {
  const before = store.one("SELECT * FROM users WHERE id=?", user.id);
  const gender = body.gender ?? before.gender;
  if (!genders.includes(gender)) fail(400, "请选择性别。");
  const theme = body.theme ?? (gender === before.gender ? before.theme : defaults(gender));
  const background = body.background ?? before.background;
  if (!["rose", "ocean", "lilac", "sage", "sunset"].includes(theme) ||
      !["paper", "lines", "blush"].includes(background)) fail(400, "请选择可用的主题和背景。");
  const name = text(body.name ?? before.name, 20);
  const birthday = body.birthday === undefined ? before.birthday : body.birthday === "" ? "" : dateValue(body.birthday);
  const avatar = text(body.avatar ?? before.avatar, 4, true) || Array.from(name)[0];
  const image = body.image === undefined ? before.image : imageValue(body.image, 1024 * 1024);
  store.run(`UPDATE users SET name=?,gender=?,avatar=?,image=?,birthday=?,theme=?,background=? WHERE id=?`,
    name, gender, avatar, image, birthday, theme, background, user.id);
}

function writeSpace(store, mail, user, route, method, body) {
  const space = user.space_id;
  if (!space) fail(403, "请先和另一半完成配对。");
  const { run } = store;
  if (route === "/api/anniversary" && method === "PATCH") {
    run("UPDATE spaces SET since=? WHERE id=?", dateValue(body.since), space);
  } else if (route === "/api/mood" && method === "PATCH") {
    if (!["想你", "开心", "平静", "抱抱", "想见面", ""].includes(body.mood)) fail(400, "请选择心情。");
    run("UPDATE users SET mood=? WHERE id=?", body.mood, user.id);
  } else if (method === "POST" && /^\/api\/(dailies|messages|wishes)$/.test(route)) {
    const kind = route.slice(5);
    const image = kind === "dailies" ? imageValue(body.image, 4 * 1024 * 1024) : "";
    const content = text(body.content, { dailies: 500, messages: 300, wishes: 100 }[kind], !!image);
    run(`INSERT INTO entries(id,space_id,author,kind,content,image,created_at) VALUES(?,?,?,?,?,?,?)`,
      randomUUID(), space, user.id, kind, content, image, Date.now());
    if (kind === "messages") mail.notify(user);
    return 201;
  } else if (route === "/api/reports" && method === "POST") {
    const id = text(body.id, 40);
    const record = store.one(`SELECT id FROM entries WHERE space_id=? AND id=? AND kind IN ('dailies','messages')`, space, id);
    if (!record) fail(404, "内容不存在。");
    run("INSERT OR IGNORE INTO reports VALUES(?,?,?)", id, user.id, Date.now());
  } else if (/^\/api\/wishes\/[a-f0-9-]+$/.test(route) && ["PATCH","DELETE"].includes(method)) {
    const id = route.split("/").pop();
    if (method === "PATCH" && typeof body.completed !== "boolean") fail(400, "心愿状态无效。");
    const result = method === "PATCH"
      ? run("UPDATE entries SET completed=? WHERE id=? AND space_id=? AND kind='wishes'", Number(body.completed), id, space)
      : run("DELETE FROM entries WHERE id=? AND space_id=? AND kind='wishes'", id, space);
    if (!result.changes) fail(404, "心愿不存在。");
  } else if (method === "DELETE" && /^\/api\/(dailies|messages)\//.test(route)) {
    fail(403, "仅平台管理员可以处理已反馈的内容。");
  } else fail(404, "未找到请求的内容。");
  return 200;
}

function createServer(config = process.env) {
  const file = config.DB_FILE || path.join(__dirname, "data", "encounter.sqlite");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const store = openStore(file);
  const auth = accounts(store, config);
  const mail = notifications(config, store);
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

  async function api(req, res, route) {
    const method = req.method;
    const ip = req.socket.remoteAddress;
    if (method !== "GET") {
      const origin = req.headers.origin;
      if (req.headers["sec-fetch-site"] === "cross-site" ||
          (origin && ![`http://${req.headers.host}`, `https://${req.headers.host}`, config.SITE_URL].includes(origin))) {
        fail(403, "请从本站提交。");
      }
    }
    const entering = method === "POST" && ["/api/register", "/api/login"].includes(route);
    if (entering) throttle(ip + route, route === "/api/register" ? 12 : 40);
    if (!entering && route !== "/api/logout" && !auth.current(req)) fail(401, "请先登录。");
    const payload = await bodyOf(req, ["/api/dailies", "/api/profile"].includes(route) ? 6 * 1024 * 1024 : 16384);
    const user = entering ? await auth.enter(req, res, payload, route === "/api/register") : auth.current(req);
    // The session owns the identity. A stale tab must not write under a different account.
    const expected = req.headers["x-encounter-user"];
    if (!entering && expected && user && expected !== (user.admin ? "admin" : user.id)) {
      fail(412, "当前账号已切换，请刷新页面。");
    }
    if (method === "POST" && route === "/api/logout") {
      auth.logout(req, res);
      return json(res, 200, { ok: true });
    }
    if (!user) fail(401, "请重新登录。");
    const reading = method === "GET" && route === "/api/state";
    const media = route.match(/^\/api\/(avatars|photos)\/([a-f0-9-]+)$/);
    if (method === "GET" && media) {
      const image = store.picture(user, media[1], media[2]);
      res.writeHead(200, { "Content-Type": image.slice(5, image.indexOf(";")) });
      return res.end(Buffer.from(image.slice(image.indexOf(",") + 1), "base64"));
    }

    if (user.admin) {
      if (!entering && !reading) {
        const target = route.match(/^\/api\/admin\/(users|reports)\/([a-f0-9-]+)$/);
        if (!target || method !== "PATCH") fail(403, "管理员没有双人空间。");
        if (target[1] === "users") {
          if (typeof payload.disabled !== "boolean") fail(400, "请选择用户状态。");
          store.setDisabled(target[2], payload.disabled);
        } else store.moderate(target[2], payload.decision);
      }
      return json(res, 200, store.overview());
    }

    let status = entering && route === "/api/register" ? 201 : 200;
    if (!entering && !reading) {
      if (route.startsWith("/api/admin/")) fail(403, "需要平台管理权限。");
      if (route === "/api/invites" && method === "POST") {
        throttle("invite:" + user.id, 15);
        store.invite(user.id);
      } else if (route === "/api/join" && method === "POST") {
        throttle("join:" + user.id, 12);
        const code = text(payload.code, 40).toUpperCase().replace(/[\s-]/g, "");
        store.join(user.id, code);
      } else if (route === "/api/profile" && method === "PATCH") {
        updateProfile(store, user, payload);
      } else if (route === "/api/email" && method === "POST") {
        throttle("mail:" + user.id, 10);
        await mail.verify(user.id, payload.email, payload.code);
      } else if (route === "/api/email" && method === "DELETE") {
        mail.disable(user.id);
      } else {
        if (route === "/api/messages") throttle("message:" + user.id, 20);
        status = writeSpace(store, mail, user, route, method, payload);
      }
    }
    json(res, status, { ...store.state(user.id), mailEnabled: !!mail.enabled });
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    try {
      const route = new URL(req.url, "http://localhost").pathname;
      if (route.startsWith("/api/")) return await api(req, res, route);
      const asset = assets.get(route);
      if (!asset || !["GET","HEAD"].includes(req.method)) fail(404, "页面不存在。");
      const data = await fs.promises.readFile(path.join(__dirname, asset[0]));
      res.writeHead(200, { "Content-Type": asset[1] + "; charset=utf-8" });
      res.end(data);
    } catch (error) {
      if (!error.status) console.error("请求失败", error.code || error.name);
      if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : "服务暂时不可用。" });
    }
  });
  server.on("close", store.close);
  return server;
}

if (require.main === module) {
  require("dotenv").config({ path: path.join(__dirname, ".env") });
  const host = process.env.HOST || "127.0.0.1";
  const port = Number(process.env.PORT || 5270);
  if (!process.env.ADMIN_PASSWORD) console.warn("管理员尚未启用。请在 .env 中配置 ADMIN_PASSWORD。");
  createServer().listen(port, host, () => console.log(`相遇 · http://${host}:${port}`));
}

module.exports = { createServer };
