const assets = new Map([
  ["/", ["index.html", "text/html"]], ["/index.html", ["index.html", "text/html"]],
  ["/app.js", ["app.js", "text/javascript"]], ["/styles.css", ["styles.css", "text/css"]],
  ["/journal.js", ["journal.js", "text/javascript"]], ["/journal.css", ["journal.css", "text/css"]],
  ["/admin.js", ["admin.js", "text/javascript"]], ["/admin.css", ["admin.css", "text/css"]],
  ["/community.js", ["community.js", "text/javascript"]],
  ["/camera.svg", ["camera.svg", "image/svg+xml"]],
  ["/letters.svg", ["letters.svg", "image/svg+xml"]],
  ["/balloons.svg", ["balloons.svg", "image/svg+xml"]],
  ["/lucide.js", ["node_modules/lucide/dist/umd/lucide.min.js", "text/javascript"]],
  ["/landscape.svg", ["landscape.svg", "image/svg+xml"]],
  ["/cranes.svg", ["cranes.svg", "image/svg+xml"]],
  ["/mark.svg", ["mark.svg", "image/svg+xml"]],
]);

module.exports = { assets };
