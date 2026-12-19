const { randomUUID, randomBytes, createHash } = require("node:crypto");
const { today } = require("./questions");

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function createStore({ exec, one, all, run, transaction, close }) {
  exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
      name TEXT NOT NULL, gender TEXT NOT NULL, avatar TEXT NOT NULL, image TEXT NOT NULL DEFAULT '',
      birthday TEXT NOT NULL DEFAULT '', theme TEXT NOT NULL, background TEXT NOT NULL DEFAULT 'paper',
      mood TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', disabled INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), admin_key TEXT,
      expires INTEGER NOT NULL, CHECK ((user_id IS NULL) != (admin_key IS NULL))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS user_sessions ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS mail_verifications (
      user_id TEXT PRIMARY KEY REFERENCES users(id), email TEXT NOT NULL,
      digest TEXT NOT NULL, tries INTEGER NOT NULL, sent INTEGER NOT NULL, expires INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS invites (
      user_id TEXT PRIMARY KEY REFERENCES users(id), code TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS spaces (
      id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, since TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS members (
      user_id TEXT PRIMARY KEY REFERENCES users(id), space_id TEXT NOT NULL REFERENCES spaces(id),
      slot INTEGER NOT NULL CHECK(slot IN (1,2)), UNIQUE(space_id,slot),
      UNIQUE(space_id,user_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS entries (
      id TEXT PRIMARY KEY, space_id TEXT NOT NULL, author TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('dailies','messages','wishes')),
      content TEXT NOT NULL, image TEXT NOT NULL DEFAULT '', completed INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, FOREIGN KEY(space_id,author) REFERENCES members(space_id,user_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS space_entries ON entries(space_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS reports (
      entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
      reporter TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS stars (
      user_id TEXT NOT NULL REFERENCES users(id),
      entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
      PRIMARY KEY(user_id,entry_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS plans (
      entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
      category TEXT NOT NULL, due TEXT NOT NULL, finished INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS answers (
      entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
      space_id TEXT NOT NULL, author TEXT NOT NULL, day TEXT NOT NULL, question TEXT NOT NULL,
      UNIQUE(space_id,author,day), FOREIGN KEY(space_id,author) REFERENCES members(space_id,user_id)
    ) STRICT;
  `);
  function member(id) {
    return one(`SELECT u.id, u.name, u.username, u.email, u.disabled, m.space_id
      FROM users u LEFT JOIN members m ON m.user_id=u.id WHERE u.id=?`, id);
  }

  function unpaired(id) {
    const user = member(id);
    if (!user || user.disabled) fail(403, "当前账号不可用。");
    if (user.space_id) fail(409, "你已经有双人空间了。");
  }

  function invite(id) {
    transaction(() => {
      unpaired(id);
      const code = randomBytes(6).toString("hex").toUpperCase();
      run("INSERT OR REPLACE INTO invites VALUES(?,?,?)", id, code, Date.now() + 86400000);
    });
  }

  function join(id, code) {
    transaction(() => {
      unpaired(id);
      const inviter = one(`SELECT i.user_id FROM invites i JOIN users u ON u.id=i.user_id
        WHERE code=? AND expires>? AND u.disabled=0`, code, Date.now());
      if (!inviter) fail(400, "邀请码无效或已过期，请向对方索取新邀请码。");
      if (inviter.user_id === id) fail(400, "这是你自己的邀请码，请填写对方的。");
      unpaired(inviter.user_id);
      const space = randomUUID();
      const since = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
      run("INSERT INTO spaces VALUES(?,?,?)", space, Date.now(), since);
      run("INSERT INTO members VALUES(?,?,1),(?,?,2)", inviter.user_id, space, id, space);
      run("DELETE FROM invites WHERE user_id IN (?,?)", inviter.user_id, id);
    });
  }

  function questionFor(spaceId) {
    const prompt = today({ id: spaceId });
    const existing = one("SELECT question FROM answers WHERE space_id=? AND day=? LIMIT 1", spaceId, prompt.day);
    if (existing) prompt.question = existing.question;
    return prompt;
  }

  const personColumns = `u.id,u.name,u.gender,u.avatar,u.birthday,u.theme,u.background,u.mood,
    CASE WHEN u.image='' THEN '' ELSE '/api/avatars/'||u.id END AS image`;
  function state(id) {
    const account = member(id);
    if (!account || account.disabled) fail(401, "请重新登录。");
    const user = { ...one(`SELECT ${personColumns} FROM users u WHERE u.id=?`, id),
      role: "member", username: account.username, email: account.email };
    const spaceId = account.space_id;
    if (!spaceId) {
      const invite = one("SELECT code,expires FROM invites WHERE user_id=? AND expires>?", id, Date.now());
      return { user, space: null, invite: invite || null };
    }
    const space = one("SELECT id,created_at AS pairedAt,since FROM spaces WHERE id=?", spaceId);
    const people = all(`SELECT ${personColumns} FROM members m JOIN users u ON u.id=m.user_id
      WHERE m.space_id=? ORDER BY m.slot`, spaceId);
    const profiles = Object.fromEntries(people.map(person => [person.id, person]));
    const records = { dailies: [], messages: [], wishes: [] };
    const rows = all(`SELECT e.id,e.kind,e.author,e.content,e.created_at AS createdAt,e.completed,
      CASE WHEN e.image='' THEN '' ELSE '/api/photos/'||e.id END AS image,
      EXISTS(SELECT 1 FROM reports r WHERE r.entry_id=e.id AND r.reporter=?) AS reported,
      EXISTS(SELECT 1 FROM stars s WHERE s.entry_id=e.id AND s.user_id=?) AS starred,
      p.category,p.due,p.finished,a.day,a.question
      FROM entries e LEFT JOIN plans p ON p.entry_id=e.id LEFT JOIN answers a ON a.entry_id=e.id
      WHERE e.space_id=? ORDER BY e.created_at DESC,e.rowid DESC`, id, id, spaceId);
    for (const { kind, ...entry } of rows) {
      records[kind].push({ ...entry, completed: !!entry.completed, reported: !!entry.reported, starred: !!entry.starred });
    }
    return { user, space, profiles, prompt: questionFor(spaceId), ...records };
  }

  function overview() {
    const users = all(`SELECT u.id,u.username,u.name,u.disabled,u.created_at AS createdAt,m.space_id AS spaceId
      FROM users u LEFT JOIN members m ON m.user_id=u.id ORDER BY u.created_at DESC`);
    const spaces = all("SELECT id,created_at AS pairedAt FROM spaces ORDER BY created_at DESC");
    const reports = all(`SELECT e.id,e.kind,e.content,u.username AS author,p.username AS reporter,
        r.created_at AS createdAt,CASE WHEN e.image='' THEN '' ELSE '/api/photos/'||e.id END AS image
      FROM reports r JOIN entries e ON e.id=r.entry_id JOIN users u ON u.id=e.author
      JOIN users p ON p.id=r.reporter ORDER BY r.created_at DESC`);
    return { user: { role: "admin" }, users, spaces, reports };
  }

  function picture(viewer, type, id) {
    let row;
    if (viewer.admin) {
      if (type === "photos") {
        row = one("SELECT image FROM entries JOIN reports ON reports.entry_id=entries.id WHERE entries.id=?", id);
      }
    } else if (type === "avatars") {
      row = one(`SELECT u.image FROM users u LEFT JOIN members m ON m.user_id=u.id
        WHERE u.id=? AND (u.id=? OR m.space_id=?)`, id, viewer.id, viewer.space_id);
    } else {
      row = one("SELECT image FROM entries WHERE space_id=? AND id=? AND kind='dailies'", viewer.space_id, id);
    }
    if (!row?.image) fail(404, "未找到图片。");
    return row.image;
  }

  function moderate(entryId, decision) {
    transaction(() => {
      if (!one("SELECT 1 FROM reports WHERE entry_id=?", entryId)) fail(404, "这条反馈已处理。");
      if (decision === "remove") run("DELETE FROM entries WHERE id=?", entryId);
      else if (decision === "dismiss") run("DELETE FROM reports WHERE entry_id=?", entryId);
      else fail(400, "请选择处理方式。");
    });
  }

  function setDisabled(id, disabled) {
    transaction(() => {
      if (!run("UPDATE users SET disabled=? WHERE id=?", Number(disabled), id).changes) fail(404, "用户不存在。");
      if (disabled) {
        run("DELETE FROM sessions WHERE user_id=?", id);
        run("DELETE FROM invites WHERE user_id=?", id);
        run("DELETE FROM mail_verifications WHERE user_id=?", id);
      }
    });
  }

  return { one, all, run, transaction, member, invite, join, state, overview, picture, moderate, questionFor,
    setDisabled, close };
}

module.exports = { createStore, hash, fail };
