// Harness uji: D1 (SQLite asli via node:sqlite), R2 (memori), dan ASSETS (berkas public/) untuk worker.js.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../worker.js";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PUBLIC = join(ROOT, "public");
export const TOKEN = "t".repeat(8) + "-test-admin-token-0123456789";

class Stmt {
  constructor(db, sql) { this.sql = sql; this.s = db.prepare(sql); this.args = []; }
  bind(...a) { this.args = a.map((v) => (v === undefined ? null : v)); return this; }
  async all() { return { results: this.s.all(...this.args).map((r) => ({ ...r })), success: true, meta: {} }; }
  async first() { const r = this.s.get(...this.args); return r ? { ...r } : null; }
  async run() { const r = this.s.run(...this.args); return { success: true, meta: { changes: Number(r.changes) } }; }
}
/** `upTo` (mis. "0003") membatasi migrasi yang dijalankan — untuk menguji Worker pada database yang belum dimigrasi. */
export const MIGRATIONS = readdirSync(join(ROOT, "migrations")).filter((x) => x.endsWith(".sql")).sort();
export function migrate(db, files) { for (const f of files) db.exec(readFileSync(join(ROOT, "migrations", f), "utf8")); }
export function createDB(upTo = "") {
  const db = new DatabaseSync(":memory:");
  migrate(db, MIGRATIONS.filter((f) => !upTo || f.slice(0, 4) <= upTo));
  // batch D1 = satu transaksi: gagal satu, batal semua.
  const batch = async (L) => { db.exec("BEGIN"); try { const out = []; for (const s of L) out.push(/^\s*SELECT/i.test(s.sql) ? await s.all() : await s.run()); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } };
  return { prepare: (sql) => new Stmt(db, sql), batch, raw: db };
}

export function createR2() {
  const store = new Map();
  const toBytes = async (v) => (v instanceof Uint8Array ? v : new Uint8Array(await new Response(v).arrayBuffer()));
  const meta = (key, o) => ({ key, size: o.bytes.length, httpEtag: `"${o.etag}"`, uploaded: o.uploaded });
  return {
    store,
    async put(key, value, opts = {}) { const bytes = await toBytes(value); store.set(key, { bytes, opts, etag: String(bytes.length) + "-" + key.length, uploaded: new Date() }); },
    async head(key) { const o = store.get(key); return o ? meta(key, o) : null; },
    async get(key, opts = {}) {
      const o = store.get(key); if (!o) return null;
      const r = opts.range; const bytes = r ? o.bytes.slice(r.offset, r.offset + r.length) : o.bytes;
      return { ...meta(key, o), body: new Response(bytes).body };
    },
    async delete(key) { store.delete(key); },
    async list({ prefix = "", limit = 1000 } = {}) {
      const objs = [...store.entries()].filter(([k]) => k.startsWith(prefix)).slice(0, limit).map(([k, o]) => meta(k, o));
      return { objects: objs, truncated: false };
    },
  };
}

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".tpl": "text/plain; charset=utf-8", ".txt": "text/plain", ".xml": "application/xml", ".webmanifest": "application/manifest+json" };

/** Meniru Workers Assets: html_handling=drop-trailing-slash, not_found_handling=404-page. */
export function createAssets() {
  return {
    async fetch(req) {
      let p = decodeURIComponent(new URL(req.url).pathname);
      if (p !== "/" && p.endsWith("/")) p = p.slice(0, -1);
      const cands = p === "/" ? ["/index.html"] : [p, p + ".html"];
      for (const c of cands) {
        const f = join(PUBLIC, c);
        if (f.startsWith(PUBLIC) && existsSync(f) && statSync(f).isFile()) {
          return new Response(readFileSync(f), { headers: { "content-type": TYPES[extname(f)] || "application/octet-stream" } });
        }
      }
      const nf = join(PUBLIC, "404.html");
      return new Response(existsSync(nf) ? readFileSync(nf) : "Not found", { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
    },
  };
}

export function createEnv(over = {}, upTo = "") {
  return { DB: createDB(upTo), MEDIA: createR2(), ASSETS: createAssets(), ADMIN_TOKEN: TOKEN, SITE_URL: "https://onivla.test", ...over };
}

export const BASE = "https://onivla.test";
export function call(env, path, { method = "GET", headers = {}, body, ip = "1.1.1.1" } = {}) {
  const init = { method, headers: { "cf-connecting-ip": ip, ...headers } };
  if (body !== undefined) {
    if (body instanceof FormData) init.body = body;
    else { init.body = typeof body === "string" ? body : JSON.stringify(body); init.headers["content-type"] ??= "application/json"; }
  }
  return worker.fetch(new Request(BASE + path, init), env);
}
export const bearer = { authorization: `Bearer ${TOKEN}` };
export async function login(env, ip = "9.9.9.9") {
  const res = await call(env, "/api/admin/session", { method: "POST", body: { token: TOKEN }, headers: { origin: BASE }, ip });
  const cookie = (res.headers.get("set-cookie") || "").split(";")[0];
  return { res, cookie };
}

// Daftar rute yang memicu Worker lebih dulu (harus sama dengan wrangler.toml run_worker_first).
export function workerFirst(path) {
  return /^\/(api|media|companies|originals|insights|_tpl)\//.test(path) || ["/sitemap.xml", "/robots.txt", "/company.html"].includes(path) || path.startsWith("/google");
}
