import { DurableObject } from "cloudflare:workers";
import storeModule from "./database.js";
import apiModule from "./api.js";
import archives from "./archives.js";
import sharing from "./sharing.js";
import catalog from "./catalog.js";

function cloudMail(env) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return null;
  return async (to, subject, text) => {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }),
    });
    if (!result.ok) throw new Error("Email provider rejected request");
  };
}

// One SQLite object owns the account directory and both halves of each atomic pairing.
export class JournalDatabase extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const { sql } = ctx.storage;
    const store = storeModule.createStore({
      exec: schema => sql.exec(schema),
      one: (query, ...args) => sql.exec(query, ...args).toArray()[0],
      all: (query, ...args) => sql.exec(query, ...args).toArray(),
      run: (query, ...args) => ({ changes: sql.exec(query, ...args).rowsWritten }),
      transaction: fn => ctx.storage.transactionSync(fn),
    });
    store.storage = {
      engine: "Cloudflare",
      size: () => sql.databaseSize,
      backup: () => ctx.storage.getCurrentBookmark(),
    };
    store.media=env.MEDIA;
    store.vault=env.VAULT;
    this.jobs=store.maintenance=archives.maintenance(store);
    this.api = apiModule.createApi(store, env, cloudMail(env), task => ctx.waitUntil(task));
  }

  async maintain() {
    await this.jobs();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const headers = Object.fromEntries(request.headers);
    headers.host = url.host;
    const response = await this.api(
      { method: request.method, body: request.body, headers },
      url.pathname, request.headers.get("cf-connecting-ip") || "local"
    );
    const cookie = response.headers.get("Set-Cookie");
    if (cookie && url.protocol === "https:" && !cookie.includes("; Secure")) {
      response.headers.set("Set-Cookie", cookie + "; Secure");
    }
    return response;
  }
}

export default {
  async scheduled(_event,env) {
    await env.JOURNAL.getByName("platform").maintain();
  },
  async fetch(request, env) {
    const path=new URL(request.url).pathname;
    if (path===catalog.togetherCatalog.themeSong.track) {
      // Supply byte ranges even when the static asset service returns a whole file.
      const range=request.headers.get("Range");
      if (!range||request.method!=="GET") return env.ASSETS.fetch(request);
      const asset=await env.ASSETS.fetch(request.url);
      if (asset.status!==200) return asset;
      const headers=new Headers({"Content-Type":"audio/mpeg","Cross-Origin-Resource-Policy":"same-origin",
        "X-Content-Type-Options":"nosniff","Cache-Control":"no-cache"});
      return sharing.serveVoice(new Uint8Array(await asset.arrayBuffer()),headers,range);
    }
    if (!path.startsWith("/api/")) return new Response("Not found", { status: 404 });
    return env.JOURNAL.getByName("platform").fetch(request);
  },
};
