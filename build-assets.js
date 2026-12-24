const fs = require("node:fs");
const path = require("node:path");
const { assets, pages, htmlFor } = require("./assets");
const output = path.join(__dirname, "dist", "public");
fs.mkdirSync(output, { recursive: true });
// Never use the repository root as a public assets directory.
for (const [route, [source]] of assets) {
  if (route === "/") continue;
  fs.copyFileSync(path.join(__dirname, source), path.join(output, route.slice(1)));
}
const html=fs.readFileSync(path.join(__dirname,"index.html"),"utf8");
for (const route of pages.keys()) {
  if (route==="/") continue;
  const folder=path.join(output,route.slice(1));
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,"index.html"),htmlFor(route,html));
}
fs.writeFileSync(path.join(output, "_headers"), `/*
  Content-Security-Policy: default-src 'self'; img-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cross-Origin-Resource-Policy: same-origin
  Cache-Control: no-cache
`);
