const { DatabaseSync, backup } = require("node:sqlite");
const fs = require("node:fs");
const path = require("node:path");
const { createStore } = require("./database");

function openStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
  `);
  const one = (sql, ...params) => db.prepare(sql).get(...params);
  const all = (sql, ...params) => db.prepare(sql).all(...params);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  const store=createStore({ exec: sql => db.exec(sql), one, all, run, transaction, close: () => db.close() });
  store.storage={
    engine:"SQLite",
    size:()=>one("PRAGMA page_size").page_size*one("PRAGMA page_count").page_count,
    prune:()=>{
      const folder=path.join(path.dirname(filename),"backups");
      for (const row of all("SELECT id FROM snapshots WHERE kind='SQLite · 自动' AND at<?",Date.now()-30*86400000)) {
        if (!/^encounter-[0-9TZ-]+\.sqlite$/.test(row.id)) continue;
        fs.rmSync(path.join(folder,row.id),{force:true});
        run("DELETE FROM snapshots WHERE id=?",row.id);
      }
    },
    backup: filename===":memory:" ? null : async ()=>{
      const folder = path.join(path.dirname(filename),"backups");
      fs.mkdirSync(folder,{recursive:true,mode:0o700});
      const name="encounter-"+new Date().toISOString().replace(/[:.]/g,"-")+".sqlite";
      const file=path.join(folder,name);
      await backup(db,file);
      fs.chmodSync(file,0o600);
      return name;
    }
  };
  return store;
}
module.exports = { openStore };
