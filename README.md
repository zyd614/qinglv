# 相遇

[![一键部署到 Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/zyd614/qinglv)

两个人共写一本生活手记。每个人注册自己的账号，通过一次性邀请码建立双人空间。一个站点可以容纳多对情侣，各自的相册、信箱和心愿单独立保存。

## 一键部署到 Cloudflare

1. 点击上方的 **Deploy to Cloudflare**，登录 Cloudflare 并按提示连接 GitHub，确认要使用的账号和项目名。
2. 保留默认构建、部署命令和 `JOURNAL` 绑定。管理员登录名默认为 `admin`。在密钥 `ADMIN_PASSWORD` 中设置一个只在这里使用的长随机密码。不要把密码写入仓库。
3. 点击部署，等待构建完成并打开 Cloudflare 提供的站点地址。如果首次使用 Workers，跟随提示开通 `workers.dev` 子域名。若部署页面没有提示设置密码，在 Worker 的 Settings → Variables and Secrets 中新增 `ADMIN_PASSWORD`，选择 **Secret** 并重新部署。没有配置此密码时，普通用户可以注册，管理员登录保持关闭。

静态页面和 API 同域发布。Workers 自动创建使用 SQLite 的 Durable Object，第一次访问时自动建表。无需手动创建 D1、配置数据库 ID 或额外开通 R2。每次全新部署有自己的数据，本机 SQLite、测试账号、演示图片和本机管理员密码都不会同步到云端。

**云端邮件提醒可选。** 在 Worker 设置中添加密钥 `RESEND_API_KEY`、已在 Resend 验证的发信地址 `MAIL_FROM` 和站点完整地址 `SITE_URL`。配置后，用户可自行验证收件邮箱。未配置时，站内信和其他功能正常工作。

**容量与备份。** 该配置适合小型站点。一个 SQLite Durable Object 保存全站的账号、配对、手记和照片，照片也占用数据库容量。请留意 [Cloudflare 配额](https://developers.cloudflare.com/durable-objects/platform/limits/) 与 [计费](https://developers.cloudflare.com/durable-objects/platform/pricing/)。有真实数据后，请保留原有的 Durable Object 命名空间和迁移记录。在删除资源前做好备份，了解 [SQLite 时间点恢复](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#point-in-time-recovery-api)。

### 开发者本地验证 Cloudflare 版

使用 Node.js 24 和 npm，运行 `npm ci` 后可使用以下命令。

| 命令 | 用途 |
| --- | --- |
| `npm run cf:dev` | 启动本地 Workers 和独立的模拟存储，数据保存在 `.wrangler/` |
| `npm run cf:check` | 在本机打包并检查资源绑定，不上传 |
| `npm run deploy` | 已登录 Wrangler 后，发布到当前 Cloudflare 账号 |

开发时可将 `.dev.vars.example` 复制为 `.dev.vars`，填写本地测试用的管理员密码。只把 `build-assets.js` 生成的 `dist/public` 作为静态资源目录，项目根目录包含服务端代码和私密配置。

## 在电脑或自己的服务器上启动 Node.js 版

使用 Node.js 24 或更高版本，数据库使用 Node 内置的 SQLite。首次启动时在项目目录运行下列命令。

```sh
npm ci
npm run setup
npm start
```

打开 [http://127.0.0.1:5270](http://127.0.0.1:5270)。安装脚本仅在缺少 `.env` 时创建文件，默认管理员账号为 `admin`，随机生成的密码保存在本机 `.env` 的 `ADMIN_PASSWORD` 中。管理员和用户使用同一个登录页。请妥善保管该文件，避免将它或数据库上传到公开仓库。

## 两个人开始使用

1. 在两个设备上各注册一个账号。本机体验可用普通窗口和无痕窗口分别登录，普通浏览器的多个标签页共用同一登录状态。
2. 一人点击“生成邀请码”，私下将它发给另一人。邀请码在 24 小时内有效，换码会让原码失效。
3. 另一人核对并输入邀请码，点击“建立双人空间”。每人只能配对一次，双方现有邀请码随即失效。当前版本没有自助解绑功能。
4. 点击首页日期修改在一起的第一天。点击右上角头像修改昵称、性别、生日和头像，点击调色板修改主题。两个人的账号和外观设置彼此独立。
5. **日常** 可切换时间线和相册，点日历上的日期回看当天照片。**信箱** 可搜索、插入表情并查看每日问答。收藏的留言和日常仅自己可见。
6. **今日一问** 按北京时间每天更新，双方各答一次，提交后对方即可看到。**心愿单** 支持分类、计划日期和完成记录，点击“抽一个”可以从待完成的心愿里选出下一次约会。

## 管理和隐私

- 管理员可查看账号和配对状态，停用或恢复用户。停用会撤销该用户的登录状态和未使用的邀请码，并保留原配对与内容。
- 用户可点旗帜图标，选择一条日常或留言提交审核。管理员后台仅能查看被反馈的那一条内容及其附图，并可保留或删除。普通用户不能直接删除日常或留言，双方均可维护心愿单。
- 密码使用独立随机盐和 scrypt 保存。登录凭证存放在 HttpOnly Cookie 中，数据库只保留凭证摘要。资料、照片和手记通过服务端配对关系控制访问。服务器持有明文内容，服务没有端到端加密。
- Node.js 版邮件提醒可选。在 `.env` 配置 `SMTP_HOST`、`SMTP_PORT`、`SMTP_SECURE`、`SMTP_USER`、`SMTP_PASS`、`MAIL_FROM`，重启后用户可在个人设置中验证邮箱并开启提醒。通知邮件不附带留言原文。未配置 SMTP 时站内留言照常使用。

## 自有服务器部署与备份

- 服务器上也使用 Node.js 24+ 并执行上述安装命令。默认绑定本机回环地址。可用 HTTPS 反向代理将域名转发到 `127.0.0.1:5270`，保留原始 Host，并将请求体上限设为至少 6 MiB。将 `SITE_URL` 设为实际的 HTTPS 站点地址，不带末尾斜杠，以启用 Secure Cookie。建议在反向代理上按来源地址限流。
- 已有旧版 `.env` 时，先更换旧的示例管理员密码并确认 `ADMIN_USERNAME`、`ADMIN_PASSWORD`、`HOST`、`PORT` 和 `SITE_URL`。未配置管理员密码时管理入口不可用。账号注册不再依赖旧的男女方密码。
- 持久化整个 `data/` 目录。新平台以 `data/encounter.sqlite` 保存账号、会话、配对及照片。旧的演示文件 `data/space.json` 会原样保留，不会自动分配给新用户。备份时可先停止服务再复制整个数据目录，在线备份应使用 SQLite 自带的备份工具。单独保管 `.env`。
- 适合单个 Node 实例和持久磁盘。面向公众开放前请配置 HTTPS、监控存储空间、验证恢复流程并制定隐私和内容管理规则。

## 测试

运行 `npm test`。自动化测试使用独立的内存数据库，覆盖注册与登录、邀请码并发使用、两对情侣的数据隔离、图片访问、反馈审核和账号状态。
