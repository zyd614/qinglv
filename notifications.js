const { randomInt } = require("node:crypto");
const { fail, hash } = require("./database");

function notifications(config, store) {
  const transport = config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASS
    ? require("nodemailer").createTransport({
      host: config.SMTP_HOST,
      port: Number(config.SMTP_PORT || 465),
      secure: config.SMTP_SECURE !== "false",
      auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    }) : null;
  const codes = new Map();
  const send = (to, subject, text) => transport.sendMail({
    from: config.MAIL_FROM || config.SMTP_USER, to: { address: to }, subject, text,
  });

  async function verify(id, email, code) {
    if (!transport) fail(409, "管理员尚未配置邮件服务。");
    if (typeof email !== "string" || email.length > 254 || !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
      fail(400, "请填写有效的邮箱地址。");
    }
    const pending = codes.get(id);
    if (code === undefined) {
      for (const [key, value] of codes) if (value.expires < Date.now()) codes.delete(key);
      if (pending && pending.sent > Date.now() - 60000) fail(429, "请稍后再发送验证码。");
      const value = String(randomInt(100000, 1000000));
      codes.set(id, { email, digest: hash(value), tries: 0, sent: Date.now(), expires: Date.now() + 600000 });
      try { await send(email, "相遇 · 邮箱验证", `你的验证码为 ${value}，10 分钟内有效。如果你没有申请，请忽略此邮件。`); }
      catch { fail(502, "邮件发送失败，请稍后再试。"); }
      return;
    }
    if (!pending || pending.email !== email || pending.expires < Date.now() || ++pending.tries > 5 ||
        typeof code !== "string" || pending.digest !== hash(code)) fail(400, "验证码不正确或已过期。");
    codes.delete(id);
    store.run("UPDATE users SET email=? WHERE id=? AND disabled=0", email, id);
  }

  function disable(id) {
    codes.delete(id);
    store.run("UPDATE users SET email='' WHERE id=?", id);
  }

  function notify(user) {
    if (!transport) return;
    const other = store.one(`SELECT email FROM users u JOIN members m ON u.id=m.user_id
      WHERE m.space_id=? AND u.id<>? AND u.disabled=0`, user.space_id, user.id);
    if (other?.email) send(other.email, "相遇 · 收到一条新留言",
      "你的另一半给你留了一句话，登录相遇查看。" + (config.SITE_URL || ""))
      .catch(() => console.error("留言提醒发送失败，请检查 SMTP 配置。"));
  }

  return { enabled: !!transport, notify, verify, disable };
}
module.exports = { notifications };
