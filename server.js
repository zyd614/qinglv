const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { Readable } = require("node:stream");
const { openStore } = require("./local-sql");
const { fail } = require("./database");
const { assets, pages, htmlFor } = require("./assets");
const { createApi } = require("./api");
const { maintenance } = require("./archives");
const { serveVoice } = require("./sharing");

function smtp(config) {
  const transport = config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASS
    ? require("nodemailer").createTransport({
      host: config.SMTP_HOST,
      port: Number(config.SMTP_PORT || 465),
      secure: config.SMTP_SECURE !== "false",
      auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    }) : null;
  if (!transport) return null;
  return (to, subject, text) => transport.sendMail({
    from: config.MAIL_FROM || config.SMTP_USER, to: { address: to }, subject, text,
  });
}

function createServer(config = process.env) {
  const file = config.DB_FILE || path.join(__dirname, "data", "encounter.sqlite");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const store = openStore(file);
  store.maintenance=maintenance(store);
  const api = createApi(store, config, smtp(config));

  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    try {
      const route = new URL(req.url, "http://localhost").pathname;
      if (route.startsWith("/api/")) {
        const result = await api({ method: req.method, headers: req.headers, body: req }, route, req.socket.remoteAddress);
        res.writeHead(result.status, Object.fromEntries(result.headers));
        if (result.headers.has("X-Encounter-Sync") && result.body) {
          const stream=Readable.fromWeb(result.body);
          res.on("close",()=>stream.destroy());
          return stream.on("error",error=>res.destroy(error)).pipe(res);
        }
        return res.end(Buffer.from(await result.arrayBuffer()));
      }
      const page=route.replace(/\/index\.html$/,"/").replace(/\/?$/,"/");
      const asset = assets.get(route) || (pages.has(page) && assets.get("/"));
      if (!asset || !["GET","HEAD"].includes(req.method)) fail(404, "页面不存在。");
      const data = await fs.promises.readFile(path.join(__dirname, asset[0]));
      if (asset[1]==="audio/mpeg") {
        const result=serveVoice(data,new Headers({"Content-Type":asset[1]}),req.headers.range);
        res.writeHead(result.status,Object.fromEntries(result.headers));
        return res.end(req.method==="HEAD"?undefined:Buffer.from(await result.arrayBuffer()));
      }
      res.writeHead(200, { "Content-Type": asset[1] + "; charset=utf-8" });
      res.end(asset[0]==="index.html"?htmlFor(page,data.toString()):data);
    } catch (error) {
      if (!error.status) console.error("请求失败", error.code || error.name);
      if (!res.headersSent) {
        res.writeHead(error.status || 500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(error.status ? error.message : "服务暂时不可用。");
      }
    }
  });
  let timer;
  if (file!==":memory:") server.once("listening",()=>{
    const tick=async()=>{
      try { await store.maintenance(); }
      catch { console.error("存储维护失败，请检查管理台。"); }
      if (server.listening) timer=setTimeout(tick,3600000).unref();
    };
    timer=setTimeout(tick,60000).unref();
  });
  server.on("close", ()=>{clearTimeout(timer);store.close();});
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
