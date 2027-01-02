"use strict";
// Keep only the public connection-error page and its icon. Never cache logins, the app
// shell, authenticated requests, journal content or personal media.
const cacheKey="xiangyu-offline-v60";
self.addEventListener("install",event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheKey);
  // Static Assets can redirect /offline.html to /offline. A redirected
  // response cannot be returned directly for a navigation in manual mode.
  const [page,icon]=await Promise.all(["/offline.html","/mark-a-192.png"].map(url=>fetch(url,{cache:"reload"})));
  if (!page.ok) throw new Error("Offline page unavailable");
  if (icon.ok&&icon.headers.get("Content-Type")?.startsWith("image/png")) await cache.put("/mark-a-192.png",icon);
  await cache.put("/offline.html",new Response(await page.text(),{
    headers:{"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; img-src 'self'; base-uri 'none'"}
  }));
  await self.skipWaiting();
})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  for (const key of await caches.keys()) {
    if (key!==cacheKey&&key.startsWith("xiangyu-offline-")) await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
  const req=event.request;
  const url=new URL(req.url);
  if (req.method==="GET"&&url.origin===self.location.origin&&url.pathname==="/mark-a-192.png"&&!url.search) {
    event.respondWith(fetch(req).catch(()=>caches.match("/mark-a-192.png")));
    return;
  }
  if (req.method!=="GET" || req.mode!=="navigate" || url.origin!==self.location.origin || url.pathname.startsWith("/api/")) return;
  event.respondWith(fetch(req).catch(()=>caches.match("/offline.html")));
});
