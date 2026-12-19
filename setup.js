const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");

const config = path.join(__dirname, ".env");
if (fs.existsSync(config)) {
  console.log("已存在 .env，保留原配置。请检查 ADMIN_USERNAME 和 ADMIN_PASSWORD。");
} else {
  const example = fs.readFileSync(path.join(__dirname, "local.env.example"), "utf8");
  const password = randomBytes(18).toString("base64url");
  fs.writeFileSync(config, example.replace(/^ADMIN_PASSWORD=$/m, "ADMIN_PASSWORD=" + password),
    { flag: "wx", mode: 0o600 });
  console.log("已生成 .env，管理员账号和随机密码仅保存在该文件中。");
}
