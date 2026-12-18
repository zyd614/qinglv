const crypto = require("node:crypto");
const scrypt = require("node:util").promisify(crypto.scrypt);
const { fail, hash } = require("./database");

const SESSION_AGE = 30 * 86400;
const normalize = username => typeof username === "string" ? username.normalize("NFKC").trim().toLowerCase() : "";
const genders = ["男", "女", "保密"];
const defaults = gender => ({ 男: "ocean", 女: "rose", 保密: "sage" })[gender];

async function derive(password, salt) {
  const key = await scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  return key.toString("hex");
}

function accounts(store, config) {
  const adminName = normalize(config.ADMIN_USERNAME) || "admin";
  const adminPassword = config.ADMIN_PASSWORD;
  const adminKey = adminPassword ? hash(JSON.stringify([adminName, adminPassword])) : null;
  const dummySalt = crypto.randomBytes(16).toString("hex");
  const { one, run } = store;
  const cookie = (token, age) => `encounter_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}`
    + (config.SITE_URL?.startsWith("https://") ? "; Secure" : "");

  function sessionId(req) {
    const token = req.headers.cookie?.match(/(?:^|;\s*)encounter_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    return token && hash(token);
  }

  function current(req) {
    const digest = sessionId(req);
    if (!digest) return null;
    const row = one("SELECT user_id,admin_key FROM sessions WHERE digest=? AND expires>?", digest, Date.now());
    if (!row) return null;
    if (row.admin_key) return row.admin_key === adminKey ? { admin: true } : null;
    const user = store.member(row.user_id);
    return user && !user.disabled ? user : null;
  }

  function logout(req, res) {
    const digest = sessionId(req);
    if (digest) run("DELETE FROM sessions WHERE digest=?", digest);
    res.setHeader("Set-Cookie", cookie("", 0));
  }

  async function register(body) {
    const username = normalize(body.username);
    if (!/^[\p{L}\p{N}_.-]{2,32}$/u.test(username)) fail(400, "账号需为 2–32 位，可使用中文、字母、数字、点、下划线或短横线。");
    if (username === adminName || one("SELECT 1 FROM users WHERE username=?", username)) fail(409, "这个账号已被使用，请换一个。");
    if (typeof body.password !== "string" || body.password.trim().length < 8 || body.password.length > 128) {
      fail(400, "密码请使用 8–128 个字符。");
    }
    const gender = body.gender || "保密";
    if (!genders.includes(gender)) fail(400, "请选择性别。");
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : username.slice(0, 20);
    if (name.length > 20) fail(400, "昵称不能超过 20 个字符。");
    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = salt + ":" + await derive(body.password, salt);
    const id = crypto.randomUUID();
    const saved = run(`INSERT INTO users(id,username,password_hash,name,gender,avatar,theme,created_at)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(username) DO NOTHING`,
      id, username, passwordHash, name, gender, Array.from(name)[0], defaults(gender), Date.now());
    if (!saved.changes) fail(409, "这个账号已被使用，请换一个。");
    return id;
  }

  async function login(body) {
    const username = normalize(body.username);
    const password = body.password;
    if (!username || typeof password !== "string" || !password || password.length > 128) {
      fail(401, "账号或密码不正确。");
    }
    if (adminKey && username === adminName && crypto.timingSafeEqual(
      Buffer.from(hash(password)), Buffer.from(hash(adminPassword)))) return null;
    const user = one("SELECT id,password_hash FROM users WHERE username=?", username);
    const [salt, expected] = user ? user.password_hash.split(":") : [dummySalt, "0".repeat(128)];
    const actual = await derive(password, salt);
    if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual)) || !user) fail(401, "账号或密码不正确。");
    if (store.member(user.id).disabled) fail(403, "账号已停用，请联系管理员。");
    return user.id;
  }

  async function enter(req, res, body, signup) {
    const userId = signup ? await register(body) : await login(body);
    const token = crypto.randomBytes(32).toString("hex");
    logout(req, res);
    run("DELETE FROM sessions WHERE expires<=?", Date.now());
    run("INSERT INTO sessions VALUES(?,?,?,?)", hash(token), userId, userId ? null : adminKey,
      Date.now() + SESSION_AGE * 1000);
    res.setHeader("Set-Cookie", cookie(token, SESSION_AGE));
    return userId ? store.member(userId) : { admin: true };
  }
  return { enter, current, logout };
}

module.exports = { accounts, genders, defaults };
