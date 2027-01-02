"use strict";
// Offline disaster recovery only. This command refuses to overwrite an existing
// database and never opens a connection to a live Worker.
const fs=require("node:fs");
const path=require("node:path");
const {openStore}=require("./local-sql");
const {hash}=require("./database");
const {unpack}=require("./media");
const {tables}=require("./archives");
const {insertRow}=require("./recycling");

function restoreArchive(filename,vault,target) {
  const source=fs.readFileSync(filename);
  const digest=path.basename(filename).match(/-([0-9a-f]{64})\.jsonl$/)?.[1];
  if (!digest || hash(source)!==digest) throw new Error("备份摘要校验失败，请使用未经改名的完整快照。");
  const lines=source.toString("utf8").trimEnd().split("\n");
  const manifest=JSON.parse(lines.shift());
  const expected=manifest.format==="xiangyu-v1"?tables.slice(0,tables.indexOf("appearance")):
    ["xiangyu-v2","xiangyu-v3"].includes(manifest.format)?tables.slice(0,tables.indexOf("message_links")):
    manifest.format==="xiangyu-v4"?tables.slice(0,tables.indexOf("track_files")):
    manifest.format==="xiangyu-v5"?tables.slice(0,tables.indexOf("wish_details")):
    manifest.format==="xiangyu-v6"?tables.slice(0,tables.indexOf("reveal_files")):
    manifest.format==="xiangyu-v7"?tables:null;
  if (!expected||JSON.stringify(expected)!==JSON.stringify(manifest.tables))
    throw new Error("备份格式与当前版本不兼容。");
  for (const suffix of ["","-wal","-shm","-journal"]) {
    if (fs.existsSync(target+suffix)) throw new Error("目标或相关文件已存在，拒绝覆盖。");
  }
  fs.closeSync(fs.openSync(target,"wx",0o600));
  let db,files=0,verified=false;
  try {
    db=openStore(target);
    db.transaction(()=>{
      db.run("DELETE FROM questions");
      db.run("DELETE FROM configuration");
      for (const line of lines) {
        const [table,row]=JSON.parse(line);
        if (!expected.includes(table)) throw new Error("备份包含未知数据表。");
        if (row.image?.startsWith("r2:")) {
          const file=unpack(row.image);
          const bytes=fs.readFileSync(path.join(vault,file.key));
          if (hash(bytes)!==file.digest || bytes.length!==file.size) throw new Error("媒体校验失败，已停止恢复。");
          row.image=`data:${file.type};base64,${bytes.toString("base64")}`;
          files++;
        }
        insertRow(db,table,row);
      }
      if (db.all("PRAGMA foreign_key_check").length || db.one("PRAGMA integrity_check").integrity_check!=="ok")
        throw new Error("恢复数据完整性校验失败。");
    });
    verified=true;
    return {at:manifest.at,records:lines.length,files};
  } finally {
    db?.close();
    if (!verified) fs.unlinkSync(target);
  }
}
if (require.main===module) {
  if (process.argv.length!==5) {
    console.error("用法：node restore-archive.js 快照.jsonl 本地备份桶目录 新文件.sqlite");
    process.exitCode=1;
  } else {
    try {console.log("恢复副本已通过完整性检查",restoreArchive(...process.argv.slice(2)));}
    catch {console.error("恢复失败。请检查目标路径、备份版本、文件名和关联的 media 文件。");process.exitCode=1;}
  }
}
module.exports={restoreArchive};
