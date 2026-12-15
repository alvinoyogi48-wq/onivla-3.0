// Statistik dasar tanpa pelacakan: jumlah kunjungan per halaman per hari (WIB).
// Tidak ada cookie, IP, atau sidik jari yang disimpan. Bot dan Admin Studio tidak dihitung.
import { json } from "./util.js";

const PAGE = /^\/(?:companies(?:\/sector(?:\/[a-z0-9-]+)?|\/[a-z0-9-]+)?|originals(?:\/[a-z0-9-]+)?|insights(?:\/[a-z0-9-]+)?)?$/;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|curl|wget|python|node-fetch|undici/i;
/** Tanggal WIB (UTC+7) dalam format YYYY-MM-DD, `back` hari ke belakang. */
export const wibDay = (back = 0, now = Date.now()) => new Date(now + 7 * 3600e3 - back * 86400e3).toISOString().slice(0, 10);

// Ada tabel page_views (migrasi 0005)? Hasil negatif dicek ulang tiap 30 detik.
const tableCache = new WeakMap();
export async function hasStats(env) {
  const c = tableCache.get(env.DB);
  if (c && (c.ok || Date.now() - c.at < 30000)) return c.ok;
  let ok = false;
  try { await env.DB.prepare("SELECT 1 FROM page_views LIMIT 0").all(); ok = true; } catch { /* belum dimigrasi */ }
  tableCache.set(env.DB, { ok, at: Date.now() });
  return ok;
}

/** POST /api/hit  body: {"p":"/insights/x"} (dikirim lewat navigator.sendBeacon). Selalu 204. */
export async function recordHit(request, env, url) {
  const done = new Response(null, { status: 204 });
  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin) return done;
  if (request.headers.get("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin") return done;
  if (BOT.test(request.headers.get("user-agent") || "")) return done;
  if (Number(request.headers.get("content-length") || 0) > 512) return done;
  let p = "";
  try { const t = await request.text(); if (t.length > 512) return done; p = String(JSON.parse(t).p || ""); } catch { return done; }
  if (!p.startsWith("/")) return done;
  p = p.replace(/\/+$/, "") || "/";
  if (p.length > 160 || !PAGE.test(p)) return done;
  if (!(await hasStats(env))) return done;
  try {
    await env.DB.prepare("INSERT INTO page_views (day, path, views) VALUES (?, ?, 1) ON CONFLICT(day, path) DO UPDATE SET views = views + 1").bind(wibDay(), p).run();
  } catch (e) { console.error("hit", e); }
  return done;
}

const STATIC = { "/": "Beranda", "/companies": "Companies", "/originals": "Originals", "/insights": "Insights", "/companies/sector": "Indeks sektor" };

/** GET /api/admin/stats?days=30 — ringkasan untuk dasbor Admin Studio. */
export async function adminStats(env, url) {
  const days = Math.min(90, Math.max(7, parseInt(url.searchParams.get("days"), 10) || 30));
  if (!(await hasStats(env))) return json({ ok: true, enabled: false });
  const from = wibDay(days - 1), today = wibDay(), d7 = wibDay(6);
  const [series, top, tot] = await Promise.all([
    env.DB.prepare("SELECT day, SUM(views) AS v FROM page_views WHERE day >= ? GROUP BY day ORDER BY day").bind(from).all(),
    env.DB.prepare("SELECT path, SUM(views) AS v FROM page_views WHERE day >= ? GROUP BY path ORDER BY v DESC, path LIMIT 10").bind(from).all(),
    env.DB.prepare("SELECT SUM(CASE WHEN day = ? THEN views ELSE 0 END) AS today, SUM(CASE WHEN day >= ? THEN views ELSE 0 END) AS d7, SUM(CASE WHEN day >= ? THEN views ELSE 0 END) AS range, SUM(views) AS total FROM page_views").bind(today, d7, from).first(),
  ]);
  const byDay = new Map((series.results || []).map((r) => [r.day, Number(r.v) || 0]));
  const daily = Array.from({ length: days }, (_, i) => { const d = wibDay(days - 1 - i); return { day: d, views: byDay.get(d) || 0 }; });

  // Judul halaman untuk daftar teratas.
  const rows = top.results || [];
  const ids = { companies: [], originals: [], insights: [] };
  for (const r of rows) { const m = /^\/(companies|originals|insights)\/([a-z0-9-]+)$/.exec(r.path); if (m && m[2] !== "sector") ids[m[1]].push(m[2]); }
  const names = new Map();
  const look = async (kind, table, col) => {
    if (!ids[kind].length) return;
    const q = await env.DB.prepare(`SELECT id, ${col} AS t FROM ${table} WHERE id IN (${ids[kind].map(() => "?").join(",")})`).bind(...ids[kind]).all();
    for (const x of q.results || []) names.set(`/${kind}/${x.id}`, x.t);
  };
  await Promise.all([look("companies", "companies", "name"), look("originals", "videos", "title"), look("insights", "insights", "title")]);
  const kindOf = (p) => (p.startsWith("/companies") ? "Perusahaan" : p.startsWith("/originals") ? "Video" : p.startsWith("/insights") ? "Artikel" : "Halaman");
  const pages = rows.map((r) => ({ path: r.path, views: Number(r.v) || 0, title: STATIC[r.path] || names.get(r.path) || r.path, kind: STATIC[r.path] ? "Halaman" : kindOf(r.path) }));
  const n = (v) => Number(v) || 0;
  return json({ ok: true, enabled: true, data: { days, today: n(tot && tot.today), last7: n(tot && tot.d7), range: n(tot && tot.range), total: n(tot && tot.total), daily, pages } });
}

