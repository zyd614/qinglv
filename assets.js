const {togetherCatalog,pagePath} = require("./catalog");
const assets = new Map([
  ["/", ["index.html", "text/html"]], ["/index.html", ["index.html", "text/html"]],
  ["/app.js", ["app.js", "text/javascript"]], ["/styles.css", ["styles.css", "text/css"]],
  ["/journal.js", ["journal.js", "text/javascript"]], ["/journal.css", ["journal.css", "text/css"]],
  ["/admin.js", ["admin.js", "text/javascript"]], ["/admin.css", ["admin.css", "text/css"]],
  ["/community.js", ["community.js", "text/javascript"]],
  ["/account-tools.js", ["account-tools.js", "text/javascript"]],
  ["/space.css",["space.css","text/css"]],
  ["/together.css",["together.css","text/css"]],
  ["/moments.js",["moments.js","text/javascript"]],
  ["/dates.js",["dates.js","text/javascript"]],
  ["/dates.css",["dates.css","text/css"]],
  ["/chat.js",["chat.js","text/javascript"]],
  ["/chat.css",["chat.css","text/css"]],
  ["/music.js",["music.js","text/javascript"]],
  ["/music.css",["music.css","text/css"]],
  ["/cities.js",["cities.js","text/javascript"]],
  ["/travel.js",["travel.js","text/javascript"]],
  ["/travel.css",["travel.css","text/css"]],
  ["/postoffice.js",["postoffice.js","text/javascript"]],
  ["/postoffice.css",["postoffice.css","text/css"]],
  ["/quizzes.js",["quizzes.js","text/javascript"]],
  ["/quizzes.css",["quizzes.css","text/css"]],
  ["/seaside-letter.mp3",["seaside-letter.mp3","audio/mpeg"]],
  ["/seaside.svg",["seaside.svg","image/svg+xml"]],
  ["/voice.js",["voice.js","text/javascript"]],
  ["/distance.js",["distance.js","text/javascript"]],
  ["/land.json",["node_modules/world-atlas/land-50m.json","application/json"]],
  ...["d3-array","d3-geo","topojson-client","world-atlas"].map(k=>["/"+k+"-license.txt",["node_modules/"+k+"/LICENSE","text/plain"]]),
  ...["d3-array","d3-geo","topojson-client"].map(k=>["/"+k+".js",["node_modules/"+k+"/dist/"+k+".min.js","text/javascript"]]),
  ...["presence","space","install","sw"].map(name=>["/"+name+".js",[name+".js","text/javascript"]]),
  ["/manifest.webmanifest",["manifest.webmanifest","application/manifest+json"]],
  ["/offline.html",["offline.html","text/html"]],
  ...[192,512].map(n=>["/app-"+n+".png",["app-"+n+".png","image/png"]]),
  ...["harbor","bloom"].map(name=>["/"+name+".svg",[name+".svg","image/svg+xml"]]),
  ["/fflate.js", ["node_modules/fflate/umd/index.js", "text/javascript"]],
  ...["catalog","explore","life","play","arcade","cottage","keepsakes"].map(key=>["/"+key+".js",[key+".js","text/javascript"]]),
  ["/explore.css", ["explore.css","text/css"]],
  ["/camera.svg", ["camera.svg", "image/svg+xml"]],
  ["/letters.svg", ["letters.svg", "image/svg+xml"]],
  ["/balloons.svg", ["balloons.svg", "image/svg+xml"]],
  ["/lucide.js", ["node_modules/lucide/dist/umd/lucide.min.js", "text/javascript"]],
  ["/landscape.svg", ["landscape.svg", "image/svg+xml"]],
  ["/cranes.svg", ["cranes.svg", "image/svg+xml"]],
  ["/mark.svg", ["mark.svg", "image/svg+xml"]],
]);

const pages=new Map(Object.keys(togetherCatalog.pages).map(key=>[pagePath(key),togetherCatalog.pages[key][0]]));
function htmlFor(route,html) {
  if (!pages.has(route) || route==="/") return html;
  return html.replace(/<title>.*?<\/title>/,"<title>"+pages.get(route)+" · 相遇</title>");
}
module.exports = { assets, pages, htmlFor };
