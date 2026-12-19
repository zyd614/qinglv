const { randomInt } = require("node:crypto");
const { fail, hash } = require("./database");

function notifications(config, store, send, waitUntil = () => {}) {
  async function verify(id, email, code) {
    if (!send) fail(409, "管理员尚未配置邮件服务。");
    if (typeof email !== "string" || email.length > 254 || !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
      fail(400, "请填写有效的邮箱地址。");
    }
    const pending = store.one("SELECT * FROM mail_verifications WHERE user_id=?", id);
    if (code === undefined) {
      store.run("DELETE FROM mail_verifications WHERE expires<=?", Date.now());
      if (pending && pending.sent > Date.now() - 60000) fail(429, "请稍后再发送验证码。");
      const value = String(randomInt(100000, 1000000));
      store.run("INSERT OR REPLACE INTO mail_verifications VALUES (?,?,?,0,?,?)",
        id, email, hash(value), Date.now(), Date.now() + 600000);
      try { await send(email, "相遇 · 邮箱验证", `你的验证码为 ${value}，10 分钟内有效。如果你没有申请，请忽略此邮件。`); }
      catch {
        store.run("DELETE FROM mail_verifications WHERE user_id=? AND digest=?", id, hash(value));
        fail(502, "邮件发送失败，请稍后再试。");
      }
      return;
    }
    if (!pending || pending.email !== email || pending.expires <= Date.now() || pending.tries >= 5 ||
        typeof code !== "string" || pending.digest !== hash(code)) {
      if (pending && pending.tries < 5) store.run("UPDATE mail_verifications SET tries=tries+1 WHERE user_id=?", id);
      fail(400, "验证码不正确或已过期。");
    }
    store.transaction(() => {
      store.run("DELETE FROM mail_verifications WHERE user_id=?", id);
      store.run("UPDATE users SET email=? WHERE id=? AND disabled=0", email, id);
    });
  }

  function disable(id) {
    store.run("DELETE FROM mail_verifications WHERE user_id=?", id);
    store.run("UPDATE users SET email='' WHERE id=?", id);
  }

  function notify(user) {
    if (!send) return;
    const other = store.one(`SELECT email FROM users u JOIN members m ON u.id=m.user_id
      WHERE m.space_id=? AND u.id<>? AND u.disabled=0`, user.space_id, user.id);
    if (other?.email) waitUntil(send(other.email, "相遇 · 收到一条新留言",
      "你的另一半给你留了一句话，登录相遇查看。" + (config.SITE_URL || ""))
      .catch(() => console.error("留言提醒发送失败，请检查邮件服务配置。")));
  }

  return { enabled: !!send, notify, verify, disable };
}
module.exports = { notifications };
