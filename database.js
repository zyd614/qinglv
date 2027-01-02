const { randomUUID, randomBytes, createHash } = require("node:crypto");
const { today, prompts } = require("./questions");
const {togetherCatalog}=require("./catalog");

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function createStore({ exec, one, all, run, transaction, close, externalVersion=()=>0 }) {
  // All SQL writes invalidate the history shortcut, including UPDATE ... RETURNING
  // and rolled-back transactions. Conservatively treat unknown statements as writes.
  let writes=0;
  const tracked=query=>(sql,...params)=>{
    if (!/^\s*SELECT\b/i.test(sql)) writes++;
    return query(sql,...params);
  };
  one=tracked(one);
  all=tracked(all);
  run=tracked(run);
  const revision=()=>writes+"/"+externalVersion();
  const membership = `CREATE TABLE IF NOT EXISTS members (
    user_id TEXT NOT NULL REFERENCES users(id), space_id TEXT NOT NULL REFERENCES spaces(id),
    slot INTEGER NOT NULL CHECK(slot IN (1,2)), active INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY(space_id,user_id), UNIQUE(space_id,slot)
  ) STRICT;`;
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
    ${membership}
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
    CREATE TABLE IF NOT EXISTS wish_details (
      entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
      rev INTEGER NOT NULL, body TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS answers (
      entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
      space_id TEXT NOT NULL, author TEXT NOT NULL, day TEXT NOT NULL, question TEXT NOT NULL,
      UNIQUE(space_id,author,day), FOREIGN KEY(space_id,author) REFERENCES members(space_id,user_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS staff (
      user_id TEXT PRIMARY KEY REFERENCES users(id), tier TEXT NOT NULL CHECK(tier IN ('manager','reviewer'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS configuration (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS identity_images (kind TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS visits (
      user_id TEXT NOT NULL REFERENCES users(id), day TEXT NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY(user_id,day)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS visit_by_day ON visits(day);
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY, kind TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
      target TEXT NOT NULL, at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS by_event ON events(kind,at);
    CREATE TABLE IF NOT EXISTS notices (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
      starts TEXT NOT NULL, ends TEXT NOT NULL, published INTEGER NOT NULL, updated INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), body TEXT NOT NULL,
      reply TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY, body TEXT UNIQUE NOT NULL, enabled INTEGER NOT NULL, scheduled TEXT NOT NULL
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS scheduled_question ON questions(scheduled) WHERE scheduled<>'' AND enabled=1;
    CREATE TABLE IF NOT EXISTS separations (
      space_id TEXT PRIMARY KEY REFERENCES spaces(id), requester TEXT NOT NULL REFERENCES users(id),
      requested INTEGER NOT NULL, confirmed INTEGER, archived INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ranking_votes (
      space_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY(space_id,user_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS recovery (
      user_id TEXT PRIMARY KEY REFERENCES users(id), digest TEXT NOT NULL, sent INTEGER NOT NULL, tries INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS snapshots (id TEXT PRIMARY KEY, kind TEXT NOT NULL, at INTEGER NOT NULL) STRICT;
  `);
  // Preserve all existing foreign keys, including historical entry authors, when upgrading v1.
  if (!all("PRAGMA table_info(members)").some(column => column.name === "active")) {
    transaction(() => {
      exec("PRAGMA defer_foreign_keys=ON");
      exec("CREATE TABLE membership_v1 AS SELECT user_id,space_id,slot FROM members");
      exec("DROP TABLE members");
      exec(membership);
      exec("INSERT INTO members(user_id,space_id,slot) SELECT user_id,space_id,slot FROM membership_v1");
      if (all("PRAGMA foreign_key_check").length) throw new Error("配对升级校验失败");
      exec("DROP TABLE membership_v1");
    });
  }
  exec("CREATE UNIQUE INDEX IF NOT EXISTS current_member ON members(user_id) WHERE active=1");
  exec(`
    CREATE TABLE IF NOT EXISTS together_log (
      id TEXT PRIMARY KEY, space_id TEXT NOT NULL, author TEXT NOT NULL, kind TEXT NOT NULL,
      tag TEXT, body TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL,
      UNIQUE(space_id,kind,tag), FOREIGN KEY(space_id,author) REFERENCES members(space_id,user_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS together_recent ON together_log(space_id,created DESC);
    CREATE TABLE IF NOT EXISTS track_files (
      id TEXT PRIMARY KEY REFERENCES together_log(id) ON DELETE CASCADE,
      space_id TEXT NOT NULL REFERENCES spaces(id), image TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS track_space ON track_files(space_id);
    CREATE TABLE IF NOT EXISTS reveal_files (
      id TEXT PRIMARY KEY REFERENCES together_log(id) ON DELETE CASCADE,
      space_id TEXT NOT NULL REFERENCES spaces(id), image TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS reveal_space ON reveal_files(space_id);
    CREATE INDEX IF NOT EXISTS surprise_clock ON together_log(space_id,kind,created);
    CREATE TABLE IF NOT EXISTS music_rooms (
      space_id TEXT PRIMARY KEY REFERENCES spaces(id), song TEXT NOT NULL, rev INTEGER NOT NULL,
      playing INTEGER NOT NULL, position REAL NOT NULL, changed INTEGER NOT NULL, actor TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS heart_log (
      space_id TEXT NOT NULL, author TEXT NOT NULL, day TEXT NOT NULL, task TEXT NOT NULL, value INTEGER NOT NULL,
      PRIMARY KEY(space_id,author,day,task), FOREIGN KEY(space_id,author) REFERENCES members(space_id,user_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS photo_tasks (
      entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
      space_id TEXT NOT NULL, author TEXT NOT NULL, day TEXT NOT NULL, subject TEXT NOT NULL,
      UNIQUE(space_id,author,day), FOREIGN KEY(space_id,author) REFERENCES members(space_id,user_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS game_tables (
      space_id TEXT NOT NULL REFERENCES spaces(id), kind TEXT NOT NULL, revision INTEGER NOT NULL, data TEXT NOT NULL,
      PRIMARY KEY(space_id,kind)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS space_limits (
      space_id TEXT PRIMARY KEY REFERENCES spaces(id), capacity INTEGER NOT NULL CHECK(capacity>0)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS recycle (
      id TEXT PRIMARY KEY, space_id TEXT NOT NULL, author TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL,
      image TEXT NOT NULL, removed INTEGER NOT NULL, expires INTEGER NOT NULL,
      FOREIGN KEY(space_id,author) REFERENCES members(space_id,user_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS recycle_expiry ON recycle(expires);
    CREATE INDEX IF NOT EXISTS recycle_space ON recycle(space_id);
    CREATE TABLE IF NOT EXISTS media_cleanup (
      ref TEXT PRIMARY KEY, active_until INTEGER NOT NULL, mirror_until INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS storage_jobs (
      name TEXT PRIMARY KEY, attempted INTEGER NOT NULL, succeeded INTEGER, error TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS closed_accounts (
      id TEXT PRIMARY KEY REFERENCES users(id), closed INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS message_status (
      entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE, seen INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS message_links (
      entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
      reply_to TEXT, photo INTEGER NOT NULL CHECK(photo IN (0,1))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS message_reactions (
      entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id), emoji TEXT NOT NULL,
      PRIMARY KEY(entry_id,user_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS distance_shares (
      space_id TEXT NOT NULL, user_id TEXT NOT NULL, lat INTEGER NOT NULL, lon INTEGER NOT NULL, expires INTEGER NOT NULL,
      PRIMARY KEY(space_id,user_id), FOREIGN KEY(space_id,user_id) REFERENCES members(space_id,user_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS appearance (
      id TEXT PRIMARY KEY REFERENCES users(id), font TEXT NOT NULL DEFAULT 'auto',
      decor TEXT NOT NULL DEFAULT 'auto', image TEXT NOT NULL DEFAULT '', visible INTEGER NOT NULL DEFAULT 1,
      revision INTEGER NOT NULL DEFAULT 0, shortcuts TEXT NOT NULL DEFAULT '[]'
    ) STRICT;
  `);
  if (!all("PRAGMA table_info(appearance)").some(column=>column.name==="shortcuts")) {
    exec("ALTER TABLE appearance ADD COLUMN shortcuts TEXT NOT NULL DEFAULT '[]'");
  }
  if (!one("SELECT 1 FROM configuration WHERE key='seeded'")) {
    transaction(() => {
      prompts.forEach((q,i)=>run("INSERT OR IGNORE INTO questions VALUES(?,?,1,'')", "q"+i, q));
      run("INSERT INTO configuration VALUES('seeded','true')");
    });
  }
  function member(id) {
    return one(`SELECT u.id,u.name,u.username,u.email,u.disabled,m.space_id,s.tier
      FROM users u LEFT JOIN members m ON m.user_id=u.id AND m.active=1
      LEFT JOIN staff s ON s.user_id=u.id WHERE u.id=? AND u.id NOT IN (SELECT id FROM closed_accounts)`, id);
  }

  function unpaired(id) {
    const user = member(id);
    if (!user || user.disabled) fail(403, "当前账号不可用。");
    if (user.space_id) fail(409, "你已经有双人空间了。");
  }

  function invite(id, hours=24) {
    transaction(() => {
      unpaired(id);
      const code = randomBytes(6).toString("hex").toUpperCase();
      run("INSERT OR REPLACE INTO invites VALUES(?,?,?)", id, code, Date.now() + hours*3600000);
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
      run("INSERT INTO members(user_id,space_id,slot) VALUES(?,?,1),(?,?,2)", inviter.user_id, space, id, space);
      run("DELETE FROM invites WHERE user_id IN (?,?)", inviter.user_id, id);
    });
  }

  function questionFor(spaceId) {
    const bank = all("SELECT body FROM questions WHERE enabled=1 AND scheduled='' ORDER BY rowid").map(q=>q.body);
    const prompt = today({ id: spaceId }, Date.now(), bank.length ? bank : prompts);
    const existing = one("SELECT question FROM answers WHERE space_id=? AND day=? LIMIT 1", spaceId, prompt.day);
    const special = one("SELECT body FROM questions WHERE enabled=1 AND scheduled=?", prompt.day);
    prompt.question = existing?.question || special?.body || prompt.question;
    return prompt;
  }

  const personColumns = `u.id,u.name,u.gender,u.avatar,u.birthday,u.theme,u.background,u.mood,
    CASE WHEN u.image='' THEN '' ELSE '/api/avatars/'||u.id END AS image`;
  const attachmentFields=`CASE WHEN (e.kind='dailies' OR l.photo=1) AND e.image<>'' THEN '/api/photos/'||e.id ELSE '' END AS image,
    CASE WHEN e.kind='messages' AND coalesce(l.photo,0)=0 AND e.image<>'' THEN '/api/voices/'||e.id ELSE '' END AS voice`;
  function state(id,skipHistory=false) {
    const account = member(id);
    if (!account || account.disabled) fail(401, "请重新登录。");
    const user = { ...one(`SELECT ${personColumns} FROM users u WHERE u.id=?`, id),
      role: "member", username: account.username, email: account.email };
    const look=one(`SELECT font,decor,visible,revision,shortcuts,image<>'' AS hasImage FROM appearance WHERE id=?`,id);
    const shortcuts=JSON.parse(look?.shortcuts||"[]");
    user.appearance={font:look?.font||"auto",decor:look?.decor||"auto",visible:look?.visible!==0,
      shortcuts:shortcuts.length?shortcuts:[...togetherCatalog.homeShortcuts],
      image:look?.hasImage?"/api/backgrounds/"+id+"?v="+look.revision:""};
    const spaceId = account.space_id;
    if (!spaceId) {
      const invite = one("SELECT code,expires FROM invites WHERE user_id=? AND expires>?", id, Date.now());
      return { user, space: null, invite: invite || null };
    }
    const space = one("SELECT id,created_at AS pairedAt,since FROM spaces WHERE id=?", spaceId);
    const people = all(`SELECT ${personColumns} FROM members m JOIN users u ON u.id=m.user_id
      WHERE m.space_id=? AND m.active=1 ORDER BY m.slot`, spaceId);
    const profiles = Object.fromEntries(people.map(person => [person.id, person]));
    if (skipHistory) {
      // Photo moderation and links in togetherState still need the visible IDs.
      const dailies=all("SELECT id,image<>'' AS image FROM entries WHERE space_id=? AND kind='dailies'",spaceId);
      return {user,space,profiles,prompt:questionFor(spaceId),dailies};
    }
    const records = { dailies: [], messages: [], wishes: [] };
    const rows = all(`SELECT e.id,e.kind,e.author,e.content,e.created_at AS createdAt,e.completed,
      ${attachmentFields},l.reply_to AS replyTo,
      EXISTS(SELECT 1 FROM reports r WHERE r.entry_id=e.id AND r.reporter=?) AS reported,
      EXISTS(SELECT 1 FROM stars s WHERE s.entry_id=e.id AND s.user_id=?) AS starred,
      p.category,p.due,p.finished,a.day,a.question,ms.seen,wd.rev AS wish_rev,wd.body AS wish_body
      FROM entries e LEFT JOIN plans p ON p.entry_id=e.id LEFT JOIN answers a ON a.entry_id=e.id
      LEFT JOIN wish_details wd ON wd.entry_id=e.id
      LEFT JOIN message_status ms ON ms.entry_id=e.id
      LEFT JOIN message_links l ON l.entry_id=e.id
      WHERE e.space_id=? ORDER BY e.created_at DESC,e.rowid DESC`, id, id, spaceId);
    for (const { kind,wish_rev,wish_body,...entry } of rows) {
      if (kind==="wishes") {
        entry.rev=wish_rev||0;
        entry.plan=JSON.parse(wish_body||"{}");
      }
      records[kind].push({ ...entry, completed: !!entry.completed, reported: !!entry.reported, starred: !!entry.starred });
    }
    const messages=new Map(records.messages.map(m=>[m.id,m]));
    for (const r of all(`SELECT r.entry_id,r.user_id,r.emoji FROM entries e JOIN message_reactions r ON e.id=r.entry_id
      WHERE e.space_id=? AND e.kind='messages' ORDER BY r.rowid`,spaceId)) {
      const message=messages.get(r.entry_id);
      (message.reactions??=[]).push({author:r.user_id,emoji:r.emoji});
    }
    return { user, space, profiles, prompt: questionFor(spaceId), ...records };
  }

  function overview(reviewOnly=false) {
    const reports = all(`SELECT e.id,e.kind,e.content,u.username AS author,p.username AS reporter,
        r.created_at AS createdAt,${attachmentFields}
      FROM reports r JOIN entries e ON e.id=r.entry_id JOIN users u ON u.id=e.author
      LEFT JOIN message_links l ON l.entry_id=e.id
      JOIN users p ON p.id=r.reporter ORDER BY r.created_at DESC`);
    if (reviewOnly) return { reports };
    const users = all(`SELECT u.id,u.username,u.name,u.disabled,u.created_at AS createdAt,m.space_id AS spaceId,
      u.email<>'' AS verified, s.tier,(SELECT MAX(seen) FROM visits v WHERE v.user_id=u.id) AS lastSeen
      FROM users u LEFT JOIN members m ON m.user_id=u.id AND m.active=1 LEFT JOIN staff s ON s.user_id=u.id
      WHERE u.id NOT IN (SELECT id FROM closed_accounts) ORDER BY u.created_at DESC`);
    const spaces = all(`SELECT s.id,s.created_at AS pairedAt,s.since,x.requested,x.confirmed FROM spaces s
      LEFT JOIN separations x ON x.space_id=s.id WHERE x.archived IS NULL ORDER BY s.created_at DESC`);
    return { users, spaces, reports };
  }

  function picture(viewer, type, id) {
    let row;
    if (type==="photos"||type==="voices") {
      const where=viewer.admin?"EXISTS(SELECT 1 FROM reports WHERE entry_id=e.id)":"e.space_id=?";
      const file=one(`SELECT e.image AS ref,${attachmentFields} FROM entries e
        LEFT JOIN message_links l ON l.entry_id=e.id WHERE e.id=? AND ${where}`,id,...(viewer.admin?[]:[viewer.space_id]));
      if (file?.[type==="voices"?"voice":"image"]) row={image:file.ref};
    } else if (viewer.admin) {
      fail(404,"未找到媒体文件。");
    } else if (type === "backgrounds") {
      if (viewer.id===id) row=one("SELECT image FROM appearance WHERE id=?",id);
    } else if (type === "avatars") {
      row = one(`SELECT u.image FROM users u LEFT JOIN members m ON m.user_id=u.id AND m.active=1
        WHERE u.id=? AND (u.id=? OR m.space_id=?)`, id, viewer.id, viewer.space_id);
    }
    if (!row?.image) fail(404, "未找到媒体文件。");
    return row.image;
  }

  function moderate(entryId, decision, archive) {
    transaction(() => {
      if (!one("SELECT 1 FROM reports WHERE entry_id=?", entryId)) fail(404, "这条反馈已处理。");
      if (decision === "remove") {
        archive(entryId);
        run("DELETE FROM entries WHERE id=?", entryId);
      }
      else if (decision === "dismiss") run("DELETE FROM reports WHERE entry_id=?", entryId);
      else fail(400, "请选择处理方式。");
    });
  }

  function setDisabled(id, disabled) {
    transaction(() => {
      if (!run("UPDATE users SET disabled=? WHERE id=?", Number(disabled), id).changes) fail(404, "用户不存在。");
      if (disabled) {
        run("DELETE FROM distance_shares WHERE space_id IN (SELECT space_id FROM members WHERE user_id=? AND active=1)",id);
        run("DELETE FROM sessions WHERE user_id=?", id);
        run("DELETE FROM invites WHERE user_id=?", id);
        run("DELETE FROM mail_verifications WHERE user_id=?", id);
        run("DELETE FROM recovery WHERE user_id=?", id);
      }
    });
  }

  return { one, all, run, transaction, revision, member, invite, join, state, overview, picture, moderate, questionFor,
    setDisabled, close };
}

module.exports = { createStore, hash, fail };
