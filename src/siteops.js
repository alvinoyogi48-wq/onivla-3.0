// Perawatan situs: cadangan database D1 → R2 (bulanan + manual) dan verifikasi Google Search Console.
// Cadangan disimpan di R2 _system/backups/ (tidak dapat diakses publik). Tidak ada data yang dihapus atau diubah.
import { json, fail, cleanText } from "./util.js";
import { readJson, writeJson } from "./kantor.js";

export const BACKUP_PREFIX = "_system/backups/";
const BACKUP_INDEX = "_system/backups/index.json";
const SITE_KEY = "_system/site-settings.json";
// Tabel sementara/keamanan yang tidak perlu dicadangkan (percobaan login, sesi).
const SKIP = new Set(["auth_attempts", "sessions", "admin_sessions"]);
const PAGE = 500;

/** Bulanan: tanggal 1, pukul 09.17 WIB (02.17 UTC). */
export const isMonthlySlot = (ms) => { const d = new Date(ms); return d.getUTCDate() === 1 && d.getUTCHours() === 2; };

/** Salin seluruh isi D1 (skema + baris) ke satu file JSON di R2. Hanya membaca database. */
export async function backupDatabase(env, { trigger = "admin", now = Date.now() } = {}) {
  const t0 = Date.now();
  const { results: tables } = await env.DB.prepare(
    "SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all();
  const out = { app: "OnivLa", kind: "d1-backup", created_at: new Date(now).toISOString(), trigger, tables: {} };
  const counts = {};
  for (const t of tables || []) {
    if (SKIP.has(t.name) || t.name.startsWith("game_") || !/^[A-Za-z0-9_]+$/.test(t.name)) continue;
    const rows = [];
    for (let off = 0; ; off += PAGE) {
      const { results } = await env.DB.prepare(`SELECT * FROM "${t.name}" LIMIT ? OFFSET ?`).bind(PAGE, off).all();
      rows.push(...(results || []));
      if (!results || results.length < PAGE) break;
    }
    out.tables[t.name] = { schema: t.sql, rows };
    counts[t.name] = rows.length;
  }
  const body = JSON.stringify(out);
  const stamp = new Date(now).toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const name = `db-${stamp}.json`;
  await env.MEDIA.put(BACKUP_PREFIX + name, body, { httpMetadata: { contentType: "application/json" } });
  const entry = { name, at: out.created_at, trigger, size: body.length, counts, ms: Date.now() - t0 };
  const idx = await readJson(env, BACKUP_INDEX, { items: [] });
  idx.items = [entry, ...(idx.items || []).filter((x) => x.name !== name)];
  await writeJson(env, BACKUP_INDEX, idx);
  return entry;
}

/** Ambil nama file verifikasi Google dari teks yang ditempel (nama file, URL, atau isi file). */
export function googleFile(v) {
  const m = /google[a-z0-9]{6,64}\.html/i.exec(String(v || ""));
  return m ? m[0].toLowerCase() : "";
}

/** GET /googleXXXX.html — hanya menjawab jika cocok dengan yang disimpan admin. */
export async function serveGoogleVerification(env, path) {
  const file = path.slice(1).toLowerCase();
  const s = await readJson(env, SITE_KEY, {});
  if (!s.google_file || s.google_file !== file) return null;
  return new Response(`google-site-verification: ${s.google_file}`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

/** /api/admin/backup (GET daftar, POST buat sekarang), /api/admin/backup/file?name= (unduh), /api/admin/site (Search Console). */
export async function siteOpsAdmin(request, env, path, url) {
  const method = request.method;
  if (path === "/api/admin/backup") {
    if (method === "GET") { const idx = await readJson(env, BACKUP_INDEX, { items: [] }); return json({ ok: true, data: { items: (idx.items || []).slice(0, 24), schedule: "Otomatis tiap tanggal 1, pukul 09.17 WIB" } }); }
    if (method === "POST") {
      try { return json({ ok: true, data: await backupDatabase(env, { trigger: "admin" }) }); }
      catch (e) { return fail("Cadangan gagal: " + String(e && e.message || e).slice(0, 200), 500); }
    }
    return fail("Method not allowed", 405);
  }
  if (path === "/api/admin/backup/file") {
    if (method !== "GET") return fail("Method not allowed", 405);
    const name = url.searchParams.get("name") || "";
    if (!/^db-[0-9-]+\.json$/.test(name)) return fail("Nama file tidak valid", 400);
    const obj = await env.MEDIA.get(BACKUP_PREFIX + name);
    if (!obj) return fail("Cadangan tidak ditemukan", 404);
    return new Response(obj.body, { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="onivla-${name}"`, "cache-control": "no-store" } });
  }
  if (path === "/api/admin/site") {
    const s = await readJson(env, SITE_KEY, {});
    if (method === "GET") return json({ ok: true, data: { google_file: s.google_file || "" } });
    if (method === "POST") {
      let b; try { b = await request.json(); } catch { b = {}; }
      const raw = cleanText(b && b.google, 300);
      const file = googleFile(raw);
      if (raw && !file) return fail("Tempel nama file verifikasi dari Google, contohnya google1234abcd5678ef90.html", 400);
      s.google_file = file; s.google_at = new Date().toISOString();
      await writeJson(env, SITE_KEY, s);
      return json({ ok: true, data: { google_file: file } });
    }
    return fail("Method not allowed", 405);
  }
  return fail("Route not found", 404);
}
