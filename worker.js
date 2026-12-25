/**
 * OnivLa 4.0 — Cloudflare Worker (API + D1 + R2 + halaman SSR untuk SEO)
 *
 * Publik (GET):
 *   /api/health   /api/stats (jumlah konten terbit)
 *   /api/companies[?q=&category=&sector=&ownership=&featured=1&sort=&page=&limit=]   /api/companies/:id
 *   /api/companies/facets (jumlah per sektor/industri/kepemilikan)
 *   /api/videos[?category=&company=&featured=1&limit=] /api/videos/:id
 *   /api/insights[?q=&category=&company=&sort=newest|oldest|title&page=&limit=]  /api/insights/facets
 *   /api/insights/:id   (detail memuat body penuh)
 *   /media/(images|videos)/<uuid>.<ext>   (Range + ETag)
 *   /companies/:id  /companies/sector[/:slug]  /originals/:id  /insights/:id  /sitemap.xml  /robots.txt   (HTML/XML dirender server)
 * Admin (cookie sesi HttpOnly ATAU Authorization: Bearer <ADMIN_TOKEN>):
 *   POST/DELETE/GET /api/admin/session
 *   GET/POST /api/admin/{companies|videos|insights}      PUT|PATCH|DELETE /api/admin/{...}/:id
 *   GET /api/admin/stats   GET|POST /api/admin/categories   POST /api/hit (statistik kunjungan, tanpa cookie)
 *   GET /api/admin/youtube   POST /api/admin/youtube/sync   (sinkron channel YouTube; juga Cron Trigger tiap jam)
 *   POST /api/admin/companies/import  {rows:[...]}  (impor massal, selalu draft)
 *   GET/POST /api/admin/media                             DELETE /api/admin/media/<key>[?force=1]
 */
import { json, fail, cleanText, escapeLike, slug, readSources } from "./src/util.js";
import { withHeaders, denganCors } from "./src/security.js";
import { SPECS, V4_FIELDS, TIKTOK_FIELDS, buildRecord, insertRecord, updateRecord, mapCompany, mapVideo, mapInsight } from "./src/content.js";
import { SECTORS, SECTOR_BY_SLUG, OWNERSHIP } from "./src/sectors.js";
import { authenticate, clearFailures, clientIp, isLimited, makeSessionValue, recordFailure, secretConfigured, sessionCookie, tokenMatches, REMEMBER_SECONDS } from "./src/auth.js";
import { uploadMedia, serveMedia, listMedia, deleteMedia } from "./src/media.js";
import { recordHit, adminStats, hasStats } from "./src/stats.js";
import { researchCompany, socialCopy } from "./src/agents.js";
import { kantorAdmin, kantorPublic, buildReport, isWeeklySlot } from "./src/kantor.js";
import { plannerAdmin, buildIdeas, autoQueue, autoScripts, refreshWikiSnapshot, readSettings } from "./src/planner.js";
import { autoPublish, autoArticles, holdAdmin } from "./src/growth.js";
import { readQueue } from "./src/agents.js";
import { whatsappAdmin, sendWeeklyWhatsApp, waConfigured } from "./src/notify.js";
import { ttsAdmin } from "./src/tts.js";
import { videoAdmin, triggerRender, RENDER_HOURS_UTC, readVideoSettings } from "./src/video.js";
import { jadwalPublik } from "./src/jadwal.js";
import { siteOpsAdmin, backupDatabase, isMonthlySlot, serveGoogleVerification } from "./src/siteops.js";
import { factCheck, factCheckPending } from "./src/factcheck.js";
import { queueEdit, runResearchQueue } from "./src/agents.js";
import { bursaPublik, bursaAdmin, hasBursa, bursaCache } from "./src/bursa.js";
import { ekstremPublik, hasEkstrem, ekstremCache } from "./src/ekstrem.js";
import { MIGRASI_0007, MIGRASI_0008 } from "./src/bursa-tabel.js";
import { syncYouTube, youtubeAdmin } from "./src/youtube.js";
import { kartuAdmin, kartuAuto, autoCards } from "./src/kartu.js";
import { renderCompany, renderInsight, renderSector, renderVideo, sitemapXml, robotsTxt } from "./src/seo.js";

const VERSION = "4.8.1";
const PUBLIC_CACHE = { "cache-control": "public, max-age=30" };
const PAGE_CACHE = "public, max-age=60";
const MAX_JSON_BYTES = 256 * 1024;

const siteUrl = (env, url) => {
  const s = String(env.SITE_URL || "").replace(/\/+$/, "");
  return /^https?:\/\/[^/]+$/.test(s) ? s : url.origin;
};
// ID yang dipakai rute (/companies/sector, /api/companies/facets, /api/admin/companies/import).
const RESERVED_IDS = new Set(["sector", "facets", "import", "new"]);
const MAX_IMPORT = 300;

/**
 * Apakah migrasi 0004 (kolom ticker/sector/ownership/parent/brands) sudah dijalankan?
 * Bila belum, Worker tetap melayani fitur lama. Hasil "belum" dicek ulang tiap 30 detik.
 */
const schemaCache = new WeakMap();
export async function hasV4(env) {
  const c = schemaCache.get(env.DB);
  if (c && (c.ok || Date.now() - c.at < 30000)) return c.ok;
  let ok = false;
  try { await env.DB.prepare("SELECT ticker, sector, ownership, parent, brands FROM companies LIMIT 0").all(); ok = true; }
  catch { console.warn("OnivLa: migrasi 0004 belum dijalankan — fitur Company Universe baru dinonaktifkan"); }
  schemaCache.set(env.DB, { ok, at: Date.now() });
  return ok;
}
/** Apakah migrasi 0006 (videos.tiktok_url) sudah dijalankan? Cache sama seperti hasV4. */
const tiktokCache = new WeakMap();
export async function hasTikTok(env) {
  const c = tiktokCache.get(env.DB);
  if (c && (c.ok || Date.now() - c.at < 30000)) return c.ok;
  let ok = false;
  try { await env.DB.prepare("SELECT tiktok_url FROM videos LIMIT 0").all(); ok = true; }
  catch { console.warn("OnivLa: migrasi 0006 belum dijalankan — kolom Tautan TikTok dinonaktifkan"); }
  tiktokCache.set(env.DB, { ok, at: Date.now() });
  return ok;
}
const writableCols = (type, v4, tt = true) => Object.keys(SPECS[type].fields)
  .filter((n) => v4 || type !== "companies" || !V4_FIELDS.has(n))
  .filter((n) => tt || type !== "videos" || !TIKTOK_FIELDS.has(n));
/** POST /api/admin/migrate {name:"0006_video_tiktok.sql"} — migrasi aman (hanya menambah kolom) dari Admin, tanpa D1 Console. */
const SAFE_MIGRATIONS = {
  "0006_video_tiktok.sql": { done: hasTikTok, sql: "ALTER TABLE videos ADD COLUMN tiktok_url TEXT NOT NULL DEFAULT ''", cache: tiktokCache },
  "0007_game_bursa.sql": { done: hasBursa, sql: MIGRASI_0007, cache: bursaCache },
  "0008_game_ekstrem.sql": { done: hasEkstrem, sql: MIGRASI_0008, cache: ekstremCache },
};
async function runMigration(request, env) {
  const b = await bodyJson(request);
  const m = b && SAFE_MIGRATIONS[b.name];
  if (!m) return fail("Migrasi tidak dikenal. Yang tersedia: " + Object.keys(SAFE_MIGRATIONS).join(", "), 422);
  m.cache.delete(env.DB);
  if (await m.done(env)) return json({ ok: true, name: b.name, applied: false, note: "sudah dijalankan sebelumnya" });
  for (const q of [].concat(m.sql)) await env.DB.prepare(q).run();
  m.cache.delete(env.DB);
  try { await env.DB.prepare("INSERT INTO d1_migrations (name) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM d1_migrations WHERE name=?)").bind(b.name, b.name).run(); } catch { /* tabel d1_migrations tidak ada: lewati */ }
  return json({ ok: await m.done(env), name: b.name, applied: true });
}
const TIKTOK_MIGRATION = "Kolom Tautan TikTok belum tersedia: jalankan migrasi database 0006 terlebih dahulu.";
const sendsTikTok = (b) => [...TIKTOK_FIELDS].some((k) => b[k] !== undefined && b[k] !== null && String(b[k]).trim() !== "");
const MIGRATION_NEEDED = "Kolom baru (kode saham, sektor, kepemilikan, induk, merek) belum tersedia: jalankan migrasi database 0004 terlebih dahulu.";

/** WHERE untuk daftar perusahaan publik. Parameter: q, category (atau c), sector, ownership (bumn|bumd|swasta|asing|tbk), featured. */
function companyWhere(sp, v4) {
  const where = ["status='published'"], args = [];
  const q = cleanText(sp.get("q"), 100), category = cleanText(sp.get("category") || sp.get("c"), 80);
  if (q) {
    const cols = ["name", "description", "category", "products", ...(v4 ? ["brands", "ticker", "parent"] : [])];
    const l = `%${escapeLike(q)}%`;
    where.push(`(${cols.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(" OR ")})`);
    args.push(...cols.map(() => l));
  }
  if (category) { where.push("category = ?"); args.push(category); }
  if (sp.get("featured") === "1") where.push("featured = 1");
  const sector = sp.get("sector"), own = sp.get("ownership");
  if (sector) { if (v4 && SECTOR_BY_SLUG[sector]) { where.push("sector = ?"); args.push(sector); } else where.push("0"); }
  if (own) {
    if (v4 && own === "tbk") where.push("ticker <> ''");
    else if (v4 && OWNERSHIP[own]) { where.push("ownership = ?"); args.push(own); }
    else where.push("0");
  }
  return { where: where.join(" AND "), args };
}
const COMPANY_SORT = {
  name: "name COLLATE NOCASE ASC",
  newest: "created_at DESC, name COLLATE NOCASE ASC",
  updated: "COALESCE(NULLIF(updated_at,''), created_at) DESC",
  founded: "(year GLOB '[12][0-9][0-9][0-9]*') DESC, substr(year,1,4) ASC, name COLLATE NOCASE ASC",
};

/** WHERE untuk daftar artikel publik. Parameter: q, category (atau k), company (atau p). */
function insightWhere(sp) {
  const where = ["status='published'"], args = [];
  const q = cleanText(sp.get("q"), 100), category = cleanText(sp.get("category") || sp.get("k"), 80), company = cleanText(sp.get("company") || sp.get("p"), 120);
  if (q) {
    const cols = ["title", "summary", "body", "company", "category"];
    const l = `%${escapeLike(q)}%`;
    where.push(`(${cols.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(" OR ")})`);
    args.push(...cols.map(() => l));
  }
  if (category) { where.push("category = ?"); args.push(category); }
  if (company) { where.push("lower(company) = lower(?)"); args.push(company); }
  return { where: where.join(" AND "), args };
}
const INSIGHT_SORT = {
  newest: SPECS.insights.orderPublic,
  oldest: "COALESCE(NULLIF(published_at,''),created_at) ASC",
  title: "title COLLATE NOCASE ASC",
};

const clamp = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

async function bodyJson(request) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > MAX_JSON_BYTES) return { tooLarge: true };
  try {
    const text = await request.text();
    if (text.length > MAX_JSON_BYTES) return { tooLarge: true };
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch { return null; }
}

// ---------------- API publik ----------------
async function publicApi(env, url, path) {
  const sp = url.searchParams;
  const limit = clamp(sp.get("limit"), 1, 200, 200);

  // Angka nyata untuk homepage: hanya konten berstatus published.
  if (path === "/api/stats") {
    const r = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM companies WHERE status='published') AS companies,
              (SELECT COUNT(DISTINCT category) FROM companies WHERE status='published' AND category<>'') AS industries,
              (SELECT COUNT(*) FROM videos WHERE status='published') AS videos,
              (SELECT COUNT(*) FROM insights WHERE status='published') AS insights`
    ).first();
    const n = (v) => Number(v) || 0;
    return json({ ok: true, data: { companies: n(r.companies), industries: n(r.industries), videos: n(r.videos), insights: n(r.insights) } }, 200, { "cache-control": "public, max-age=60" });
  }

  if (path === "/api/kantor") {
    const [pub, vs] = await Promise.all([kantorPublic(env), readVideoSettings(env).catch(() => ({}))]);
    // jadwal kerja tim (jam tetap, tanpa isi draft); video ditandai nonaktif bila video otomatis dimatikan di admin
    return json({ ok: true, data: { ...pub, jadwal: jadwalPublik(Date.now(), { videoOn: !!vs.auto_video }) } }, 200, { "cache-control": "public, max-age=60" });
  }
  if (path === "/api/companies") {
    const v4 = await hasV4(env);
    const { where, args } = companyWhere(sp, v4);
    const order = COMPANY_SORT[sp.get("sort")] || COMPANY_SORT.name;
    // Tanpa ?page: perilaku lama (maks. 200 baris, tanpa meta) agar klien lama tetap jalan.
    if (!sp.has("page")) {
      const rows = await env.DB.prepare(`SELECT * FROM companies WHERE ${where} ORDER BY ${order} LIMIT ${limit}`).bind(...args).all();
      return json({ ok: true, data: (rows.results || []).map(mapCompany) }, 200, PUBLIC_CACHE);
    }
    const per = clamp(sp.get("limit"), 1, 60, 24), page = clamp(sp.get("page"), 1, 10000, 1);
    const [cnt, rows] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS n FROM companies WHERE ${where}`).bind(...args).first(),
      env.DB.prepare(`SELECT * FROM companies WHERE ${where} ORDER BY ${order} LIMIT ${per} OFFSET ${(page - 1) * per}`).bind(...args).all(),
    ]);
    const total = Number(cnt && cnt.n) || 0;
    return json({ ok: true, data: (rows.results || []).map(mapCompany), meta: { total, page, limit: per, pages: Math.max(1, Math.ceil(total / per)) } }, 200, PUBLIC_CACHE);
  }
  if (path === "/api/companies/facets") {
    const v4 = await hasV4(env);
    const rows = (await env.DB.prepare(v4
      ? "SELECT category, sector, ownership, (ticker <> '') AS listed, COUNT(*) AS n FROM companies WHERE status='published' GROUP BY 1,2,3,4"
      : "SELECT category, '' AS sector, '' AS ownership, 0 AS listed, COUNT(*) AS n FROM companies WHERE status='published' GROUP BY 1").all()).results || [];
    const add = (m, k, n) => { if (k) m.set(k, (m.get(k) || 0) + n); };
    const cat = new Map(), sec = new Map(), own = new Map();
    let total = 0, listed = 0;
    for (const r of rows) {
      const n = Number(r.n) || 0; total += n;
      add(cat, r.category, n); add(sec, SECTOR_BY_SLUG[r.sector] ? r.sector : "", n); add(own, OWNERSHIP[r.ownership] ? r.ownership : "", n);
      if (Number(r.listed)) listed += n;
    }
    return json({ ok: true, data: {
      total, listed, schema: v4 ? 4 : 3,
      sectors: SECTORS.map((x) => ({ slug: x.slug, name: x.name, count: sec.get(x.slug) || 0 })),
      categories: [...cat].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, "id")),
      ownership: Object.entries(OWNERSHIP).map(([key, label]) => ({ key, label, count: own.get(key) || 0 })),
    } }, 200, { "cache-control": "public, max-age=60" });
  }
  let m = path.match(/^\/api\/companies\/([a-z0-9-]+)$/);
  if (m) {
    const row = await env.DB.prepare("SELECT * FROM companies WHERE id=? AND status='published'").bind(m[1]).first();
    return row ? json({ ok: true, data: mapCompany(row) }, 200, PUBLIC_CACHE) : fail("Company not found", 404);
  }

  if (path === "/api/videos") {
    let sql = "SELECT * FROM videos WHERE status='published'";
    const args = [];
    const category = cleanText(sp.get("category"), 80), company = cleanText(sp.get("company"), 120);
    if (category) { sql += " AND category = ?"; args.push(category); }
    if (company) { sql += " AND lower(company) = lower(?)"; args.push(company); }
    if (sp.get("featured") === "1") sql += " AND featured = 1";
    sql += ` ORDER BY ${SPECS.videos.orderPublic} LIMIT ${limit}`;
    const rows = await env.DB.prepare(sql).bind(...args).all();
    return json({ ok: true, data: (rows.results || []).map(mapVideo) }, 200, PUBLIC_CACHE);
  }
  m = path.match(/^\/api\/videos\/([a-z0-9-]+)$/);
  if (m) {
    const row = await env.DB.prepare("SELECT * FROM videos WHERE id=? AND status='published'").bind(m[1]).first();
    return row ? json({ ok: true, data: mapVideo(row) }, 200, PUBLIC_CACHE) : fail("Video not found", 404);
  }

  if (path === "/api/insights") {
    const { where, args } = insightWhere(sp);
    const order = INSIGHT_SORT[sp.get("sort")] || INSIGHT_SORT.newest;
    // Tanpa ?page: perilaku lama (maks. 100 baris, tanpa meta) agar klien lama (beranda) tetap jalan.
    if (!sp.has("page")) {
      const rows = await env.DB.prepare(`SELECT * FROM insights WHERE ${where} ORDER BY ${order} LIMIT ${clamp(sp.get("limit"), 1, 100, 100)}`).bind(...args).all();
      return json({ ok: true, data: (rows.results || []).map((r) => mapInsight(r)) }, 200, PUBLIC_CACHE);
    }
    const per = clamp(sp.get("limit"), 1, 60, 12), page = clamp(sp.get("page"), 1, 10000, 1);
    const [cnt, rows] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS n FROM insights WHERE ${where}`).bind(...args).first(),
      env.DB.prepare(`SELECT * FROM insights WHERE ${where} ORDER BY ${order} LIMIT ${per} OFFSET ${(page - 1) * per}`).bind(...args).all(),
    ]);
    const total = Number(cnt && cnt.n) || 0;
    return json({ ok: true, data: (rows.results || []).map((r) => mapInsight(r)), meta: { total, page, limit: per, pages: Math.max(1, Math.ceil(total / per)) } }, 200, PUBLIC_CACHE);
  }
  if (path === "/api/insights/facets") {
    const rows = (await env.DB.prepare("SELECT category, company, COUNT(*) AS n FROM insights WHERE status='published' GROUP BY 1,2").all()).results || [];
    const cat = new Map(), co = new Map();
    let total = 0;
    for (const r of rows) {
      const n = Number(r.n) || 0; total += n;
      if (r.category) cat.set(r.category, (cat.get(r.category) || 0) + n);
      if (r.company) co.set(r.company, (co.get(r.company) || 0) + n);
    }
    const list = (m) => [...m].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, "id"));
    return json({ ok: true, data: { total, categories: list(cat), companies: list(co) } }, 200, { "cache-control": "public, max-age=60" });
  }
  m = path.match(/^\/api\/insights\/([a-z0-9-]+)$/);
  if (m) {
    const row = await env.DB.prepare("SELECT * FROM insights WHERE id=? AND status='published'").bind(m[1]).first();
    return row ? json({ ok: true, data: mapInsight(row, true) }, 200, PUBLIC_CACHE) : fail("Insight not found", 404);
  }
  return null;
}

// ---------------- API admin ----------------
async function adminApi(request, env, url, path, method) {
  if (!secretConfigured(env)) return fail("Admin belum dikonfigurasi: set secret ADMIN_TOKEN (minimal 24 karakter)", 503);
  const ip = clientIp(request);
  const tooMany = () => fail("Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.", 429, { "retry-after": "900" });

  if (path === "/api/admin/session") {
    if (method === "DELETE") return json({ ok: true }, 200, { "set-cookie": sessionCookie(url, "", 0) });
    if (method === "POST") {
      const origin = request.headers.get("origin");
      if (origin && origin !== url.origin) return fail("Permintaan lintas-origin ditolak", 403);
      if (await isLimited(env, ip)) return tooMany();
      const b = await bodyJson(request);
      if (!b || b.tooLarge || typeof b.token !== "string" || !(await tokenMatches(b.token, env.ADMIN_TOKEN))) {
        await recordFailure(env, ip);
        return fail("Token tidak valid", 401);
      }
      await clearFailures(env, ip);
      const s = b.remember === true ? await makeSessionValue(env, Date.now(), REMEMBER_SECONDS) : await makeSessionValue(env);
      return json({ ok: true }, 200, { "set-cookie": sessionCookie(url, s.value, s.maxAge) });
    }
  }

  if ((request.headers.get("authorization") || "").startsWith("Bearer ") && (await isLimited(env, ip))) return tooMany();
  const auth = await authenticate(request, env, url);
  if (!auth.ok) {
    if (auth.badBearer) await recordFailure(env, ip);
    return auth.csrf ? fail("Permintaan lintas-origin ditolak", 403) : fail("Unauthorized", 401);
  }

  if (path === "/api/admin/session" && method === "GET") return json({ ok: true, authenticated: true, via: auth.via });

  if (path === "/api/admin/stats" && method === "GET") return adminStats(env, url);
  if (path === "/api/admin/kantor" || path === "/api/admin/kantor/report") return kantorAdmin(request, env, path);
  if (path === "/api/admin/game") return bursaAdmin(request, env, method);
  if (path === "/api/admin/kantor/hold") return holdAdmin(request, env);
  if (path === "/api/admin/kantor/auto-articles" && method === "POST") return json({ ok: true, data: await autoArticles(env, { max: 1 }) });
  if (path === "/api/admin/kantor/whatsapp") return whatsappAdmin(request, env);
  if (path === "/api/admin/kantor/tts" || path === "/api/admin/kantor/audio") return ttsAdmin(request, env, path, url);
  if (path === "/api/admin/kantor/video" || path === "/api/admin/kantor/video/next" || path === "/api/admin/kantor/video/done" || path === "/api/admin/kantor/video/preview") return videoAdmin(request, env, path, url);
  if (path === "/api/admin/facebook/kartu") return kartuAdmin(request, env);
  if (path === "/api/admin/facebook/kartu/next" || path === "/api/admin/facebook/kartu/done") return kartuAuto(request, env, path);
  if (path === "/api/admin/backup" || path === "/api/admin/backup/file" || path === "/api/admin/site") return siteOpsAdmin(request, env, path, url);
  if (["/api/admin/kantor/ideas", "/api/admin/kantor/idea", "/api/admin/kantor/script", "/api/admin/kantor/check-next", "/api/admin/kantor/settings", "/api/admin/kantor/auto-queue", "/api/admin/kantor/auto-scripts"].includes(path)) return plannerAdmin(request, env, path);
  if (path === "/api/admin/kantor/check" || path === "/api/admin/kantor/queue" || path === "/api/admin/kantor/research-next") {
    if (method !== "POST") return fail("Method not allowed", 405);
    const b = (await bodyJson(request)) || {};
    if (b.tooLarge) return fail("Payload terlalu besar", 413);
    try {
      if (path.endsWith("/check")) return json({ ok: true, data: await factCheck(env, String(b.type || ""), String(b.id || "")) });
      if (path.endsWith("/queue")) return json({ ok: true, data: await queueEdit(env, b) });
      return json({ ok: true, data: await runResearchQueue(env, { max: 1, cols: writableCols("companies", await hasV4(env)) }) });
    } catch (e) { return json({ ok: false, error: String(e && e.message || e).slice(0, 400) }, (e && e.status) || 502); }
  }
  if (path === "/api/admin/agents/research" || path === "/api/admin/agents/social") {
    if (method !== "POST") return fail("Method not allowed", 405);
    const b = await bodyJson(request);
    if (!b || b.tooLarge) return fail("Invalid JSON");
    try {
      const data = path.endsWith("/research") ? await researchCompany(env, b, writableCols("companies", await hasV4(env))) : await socialCopy(env, b);
      return json({ ok: true, data }, path.endsWith("/research") ? 201 : 200);
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e).slice(0, 600), failed: e && e.failed }, (e && e.status) || 502);
    }
  }
  if (path === "/api/admin/migrate") return method === "POST" ? runMigration(request, env) : fail("Method not allowed", 405);
  if (path === "/api/admin/youtube" || path === "/api/admin/youtube/sync" || path === "/api/admin/youtube/article") return youtubeAdmin(request, env, path);

  // Kategori: daftar per jenis konten + ganti nama / gabungkan / kosongkan (massal).
  if (path === "/api/admin/categories") {
    if (method === "GET") {
      const out = {};
      for (const t of ["companies", "videos", "insights"]) {
        const r = await env.DB.prepare(`SELECT category AS name, COUNT(*) AS count, SUM(status='published') AS published FROM ${t} WHERE category <> '' GROUP BY category ORDER BY category COLLATE NOCASE`).all();
        out[t] = (r.results || []).map((x) => ({ name: x.name, count: Number(x.count) || 0, published: Number(x.published) || 0 }));
      }
      return json({ ok: true, data: out });
    }
    if (method === "POST") {
      const b = await bodyJson(request);
      if (!b || b.tooLarge) return fail("Invalid JSON");
      const type = b.type, from = cleanText(b.from, 80), to = cleanText(b.to, 80);
      if (!["companies", "videos", "insights"].includes(type)) return fail("Jenis konten tidak dikenal", 422);
      if (!from) return fail("Kategori asal wajib diisi", 422);
      if (!to && type === "companies") return fail("Industri perusahaan wajib diisi; gunakan ganti nama atau gabungkan", 422);
      if (from === to) return fail("Nama baru sama dengan nama lama", 422);
      const r = await env.DB.prepare(`UPDATE ${type} SET category = ?, updated_at = CURRENT_TIMESTAMP WHERE category = ?`).bind(to, from).run();
      return json({ ok: true, changes: (r.meta && r.meta.changes) || 0 });
    }
    return fail("Method not allowed", 405);
  }

  if (path === "/api/admin/media") {
    if (method === "GET") return listMedia(env, url);
    if (method === "POST") return uploadMedia(request, env, url);
  }
  const mm = path.match(/^\/api\/admin\/media\/((?:images|videos)\/[^/]+)$/);
  if (mm && method === "DELETE") return deleteMedia(env, decodeURIComponent(mm[1]), url.searchParams.get("force") === "1");

  if (path === "/api/admin/companies/import") return method === "POST" ? importCompanies(request, env) : fail("Method not allowed", 405);

  const m = path.match(/^\/api\/admin\/(companies|videos|insights)(?:\/([a-z0-9-]+))?$/);
  if (!m) return fail("Route not found", 404);
  const type = m[1], id = m[2], spec = SPECS[type];

  if (!id && method === "GET") {
    const r = await env.DB.prepare(`SELECT * FROM ${spec.table} ORDER BY ${spec.orderAdmin} LIMIT 5000`).all();
    return json({ ok: true, schema: (await hasV4(env)) ? 4 : 3, data: (r.results || []).map((row) => ({ ...row, sources_list: readSources(row.sources) })) });
  }
  if (!id && method === "POST") {
    const b = await bodyJson(request);
    if (!b) return fail("Invalid JSON");
    if (b.tooLarge) return fail("Payload terlalu besar", 413);
    const titleField = type === "companies" ? "name" : "title";
    const newId = slug(b.id || b[titleField]) || crypto.randomUUID();
    if (type !== "videos" && RESERVED_IDS.has(newId)) return fail(`ID "${newId}" dipakai sistem; pilih ID lain`, 422);
    if (await env.DB.prepare(`SELECT 1 FROM ${spec.table} WHERE id=?`).bind(newId).first()) return fail(`ID "${newId}" sudah dipakai`, 409);
    const v4 = await hasV4(env);
    if (type === "companies" && !v4 && sendsV4(b)) return fail(MIGRATION_NEEDED, 503);
    const tt = type === "videos" ? await hasTikTok(env) : true;
    if (!tt && sendsTikTok(b)) return fail(TIKTOK_MIGRATION, 503);
    const rec = buildRecord(type, b, null);
    if (rec.errors.length) return json({ ok: false, error: rec.errors[0], errors: rec.errors }, 422);
    await insertRecord(env, type, newId, rec, writableCols(type, v4, tt));
    return json({ ok: true, id: newId, status: rec.status }, 201);
  }
  if (id && (method === "PUT" || method === "PATCH")) {
    const b = await bodyJson(request);
    if (!b) return fail("Invalid JSON");
    if (b.tooLarge) return fail("Payload terlalu besar", 413);
    const existing = await env.DB.prepare(`SELECT * FROM ${spec.table} WHERE id=?`).bind(id).first();
    if (!existing) return fail("Data tidak ditemukan", 404);
    const v4 = await hasV4(env);
    if (type === "companies" && !v4 && sendsV4(b)) return fail(MIGRATION_NEEDED, 503);
    const tt = type === "videos" ? await hasTikTok(env) : true;
    if (!tt && sendsTikTok(b)) return fail(TIKTOK_MIGRATION, 503);
    const rec = buildRecord(type, b, existing);
    if (rec.errors.length) return json({ ok: false, error: rec.errors[0], errors: rec.errors }, 422);
    const r = await updateRecord(env, type, id, rec, writableCols(type, v4, tt));
    // Nama perusahaan diganti → video & artikel yang tertaut lewat nama ikut diperbarui agar tautannya tidak putus.
    let renamed;
    if (type === "companies" && rec.values && rec.values.name && existing.name && rec.values.name.toLowerCase() !== String(existing.name).toLowerCase()) {
      const v = await env.DB.prepare("UPDATE videos SET company=? WHERE lower(company)=lower(?)").bind(rec.values.name, existing.name).run();
      const i = await env.DB.prepare("UPDATE insights SET company=? WHERE lower(company)=lower(?)").bind(rec.values.name, existing.name).run();
      renamed = { videos: v.meta.changes, insights: i.meta.changes };
    }
    return json({ ok: true, changes: r.meta.changes, status: rec.status, ...(renamed ? { renamed } : {}) });
  }
  if (id && method === "DELETE") {
    const r = await env.DB.prepare(`DELETE FROM ${spec.table} WHERE id=?`).bind(id).run();
    return r.meta.changes ? json({ ok: true, changes: r.meta.changes }) : fail("Data tidak ditemukan", 404);
  }
  return fail("Method not allowed", 405);
}

const sendsV4 = (b) => [...V4_FIELDS].some((k) => b[k] !== undefined && b[k] !== null && String(b[k]).trim() !== "");

/** Impor massal (mis. dari CSV di Admin Studio). Semua baris SELALU masuk sebagai draft untuk diverifikasi. */
async function importCompanies(request, env) {
  const b = await bodyJson(request);
  if (!b) return fail("Invalid JSON");
  if (b.tooLarge) return fail("Payload terlalu besar", 413);
  if (!Array.isArray(b.rows) || !b.rows.length) return fail("rows wajib berupa daftar baris");
  if (b.rows.length > MAX_IMPORT) return fail(`Maksimal ${MAX_IMPORT} baris per impor`, 413);
  const v4 = await hasV4(env);
  const cols = writableCols("companies", v4);
  const created = [], skipped = [], seen = new Set();
  for (const [i, raw] of b.rows.entries()) {
    const line = i + 1;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) { skipped.push({ line, reason: "baris tidak valid" }); continue; }
    const row = { ...raw, status: "draft", featured: false };
    const id = slug(row.id || row.name);
    if (!id) { skipped.push({ line, reason: "nama wajib diisi" }); continue; }
    if (RESERVED_IDS.has(id)) { skipped.push({ line, id, reason: "ID dipakai sistem" }); continue; }
    if (seen.has(id) || (await env.DB.prepare("SELECT 1 FROM companies WHERE id=?").bind(id).first())) { skipped.push({ line, id, reason: "ID sudah ada" }); continue; }
    if (!v4 && sendsV4(row)) { skipped.push({ line, id, reason: "kolom baru butuh migrasi 0004" }); continue; }
    const rec = buildRecord("companies", row, null);
    if (rec.errors.length) { skipped.push({ line, id, reason: rec.errors.join("; ") }); continue; }
    await insertRecord(env, "companies", id, rec, cols);
    seen.add(id); created.push(id);
  }
  return json({ ok: true, created, skipped }, created.length ? 201 : 200);
}

// ---------------- halaman ----------------
async function template(env, url, name) {
  const res = await env.ASSETS.fetch(new Request(new URL(`/_tpl/${name}.tpl`, url)));
  if (!res.ok) throw new Error(`Template ${name} tidak ditemukan`);
  return res.text();
}
function html(status, body) {
  return withHeaders(new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": status === 200 ? PAGE_CACHE : "no-store", ...(status === 404 ? { "x-robots-tag": "noindex" } : {}) } }));
}
const redirect = (to, status = 301) => new Response(null, { status, headers: { location: to } });

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (path.startsWith("/api/")) {
    if (method === "OPTIONS" && path.startsWith("/api/game/")) return denganCors(request, new Response(null, { status: 204 }));
    if (method === "OPTIONS") return new Response(null, { status: 204, headers: { allow: "GET,POST,PUT,PATCH,DELETE,OPTIONS" } });
    if (path === "/api/health" && method === "GET") {
      let db = false;
      try { await env.DB.prepare("SELECT 1").first(); db = true; } catch (e) { console.error("health: db", e); }
      const schema = db ? ((await hasV4(env)) ? 4 : 3) : 0;
      return json({ ok: true, service: "onivla-api", version: VERSION, db, schema, stats: db ? await hasStats(env) : false, tiktok: db ? await hasTikTok(env) : false, game: db ? await hasBursa(env) : false, admin_configured: secretConfigured(env) });
    }
    if (path === "/api/hit") return method === "POST" ? recordHit(request, env, url) : fail("Method not allowed", 405);
    if (path === "/api/game/ekstrem" || path.startsWith("/api/game/ekstrem/")) return denganCors(request, await ekstremPublik(request, env, url, path, method));
    if (path.startsWith("/api/game/")) return denganCors(request, await bursaPublik(request, env, url, path, method));
    if (path.startsWith("/api/admin/") || path === "/api/admin") return adminApi(request, env, url, path, method);
    if (method === "GET" || method === "HEAD") {
      const r = await publicApi(env, url, path);
      if (r) return r;
    }
    return fail(method === "GET" || method === "HEAD" ? "Route not found" : "Method not allowed", method === "GET" || method === "HEAD" ? 404 : 405);
  }

  if (path.startsWith("/media/")) {
    if (method !== "GET" && method !== "HEAD") return fail("Method not allowed", 405);
    let key;
    try { key = decodeURIComponent(path.slice(7)); } catch { return fail("Media tidak valid", 400); }
    return serveMedia(request, env, key);
  }

  if (method !== "GET" && method !== "HEAD") return fail("Method not allowed", 405);
  const site = siteUrl(env, url);

  if (path === "/sitemap.xml") return withHeaders(new Response(await sitemapXml(env, site, await hasV4(env)), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=1800" } }));
  if (/^\/google[a-z0-9]{6,64}\.html$/i.test(path)) { const r = await serveGoogleVerification(env, path); if (r) return r; }
  if (path === "/robots.txt") return withHeaders(new Response(robotsTxt(site), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } }));
  if (path.startsWith("/_tpl/")) return fail("Not found", 404);

  let m = path.match(/^\/companies\/sector(?:\/([^/]*))?\/?$/);
  if (m) { const r = await renderSector(env, await template(env, url, "company"), m[1] || "", site, await hasV4(env)); return html(r.status, r.html); }
  m = path.match(/^\/companies\/([^/]+)\/?$/);
  if (m) { const r = await renderCompany(env, await template(env, url, "company"), /^[a-z0-9-]+$/.test(m[1]) ? m[1] : "", site, await hasV4(env)); return html(r.status, r.html); }
  m = path.match(/^\/originals\/([^/]+)\/?$/);
  if (m) { const r = await renderVideo(env, await template(env, url, "video"), /^[a-z0-9-]+$/.test(m[1]) ? m[1] : "", site); return html(r.status, r.html); }
  m = path.match(/^\/insights\/([^/]+)\/?$/);
  if (m) { const r = await renderInsight(env, await template(env, url, "insight"), /^[a-z0-9-]+$/.test(m[1]) ? m[1] : "", site); return html(r.status, r.html); }

  // Tautan lama OnivLa 2.0
  if (path === "/company.html") { const id = url.searchParams.get("id"); return redirect(id && /^[a-z0-9-]+$/.test(id) ? `/companies/${id}` : "/companies"); }

  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    try { return await route(request, env); }
    catch (err) { console.error("OnivLa error", err); return fail("Internal server error", 500); }
  },
  // Cron Trigger (wrangler.toml [triggers]): video baru di channel YouTube → OnivLa Originals.
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      const at = event.scheduledTime || Date.now();
      const r = await syncYouTube(env, { trigger: "cron" });
      // Perencana: pantau pembaca Wikipedia perusahaan BEI sedikit demi sedikit (2 permintaan per jam).
      try { await refreshWikiSnapshot(env, { now: at }); } catch (e) { console.error("pantauan wikipedia", e); }
      // Pemeriksa fakta: 1 draft per jam (yang belum dicek / berubah sejak dicek).
      try { await factCheckPending(env, { max: 1 }); } catch (e) { console.error("cek fakta", e); }
      const st = await readSettings(env).catch(() => ({}));
      const v4 = await hasV4(env).catch(() => false);
      // Terbit otomatis: draft buatan AI yang lolos semua cek Tedy, 24 jam setelah lolos (kecuali ditahan).
      try { await autoPublish(env, { now: at, enabled: st.auto_publish !== false, cols: { companies: writableCols("companies", v4), insights: writableCols("insights", v4) } }); } catch (e) { console.error("terbit otomatis", e); }
      // Perencana: laporan mingguan + ide konten + isi antrean Periset, Senin 08.17 WIB. Periset: Senin 09.17 WIB (2 nama dari antrean).
      if (isWeeklySlot(at)) {
        try { await buildReport(env, { trigger: "cron" }); } catch (e) { console.error("laporan mingguan", e); }
        try { await buildIdeas(env, { trigger: "cron", now: at }); } catch (e) { console.error("ide konten", e); }
        try { await autoQueue(env, { now: at }); } catch (e) { console.error("antrean otomatis", e); }
      }
      // Bagong: tiap hari 08.17 WIB menulis naskah video (+ audio ElevenLabs) dari profil terbit tanpa video.
      // Senin: setelah ide mingguan disusun di atas. Naskah lolos masa tinjau 24 jam → video otomatis keesokan harinya.
      if (new Date(at).getUTCHours() === 1) { try { await autoScripts(env, { now: at, max: Math.max(1, Math.min(3, Number(st.scripts_daily) || 1)) }); } catch (e) { console.error("naskah otomatis", e); } }
      if (isWeeklySlot(at) && waConfigured(env)) { try { await sendWeeklyWhatsApp(env, { trigger: "cron", now: at }); } catch (e) { console.error("whatsapp", e && e.message); } }
      // Video: Cloudflare memicu render di GitHub Actions 11.17 & 18.17 WIB bila ada naskah siap (jadwal GitHub hanya cadangan).
      if (RENDER_HOURS_UTC.includes(new Date(at).getUTCHours())) { try { await triggerRender(env, { now: at }); } catch (e) { console.error("pemicu render", e && e.message); } }
      // Cadangan database D1 → R2: tiap tanggal 1, 09.17 WIB.
      if (isMonthlySlot(at)) { try { await backupDatabase(env, { trigger: "cron", now: at }); } catch (e) { console.error("cadangan", e); } }
      // Periset: tiap hari 09.17 WIB, research_daily nama (bawaan 2). Antrean kurang → Giman mengisi ulang dulu.
      if (new Date(at).getUTCHours() === 2) {
        const daily = Math.max(1, Math.min(3, Number(st.research_daily) || 2));
        try {
          const waiting = ((await readQueue(env)).items || []).filter((x) => x.status === "antre").length;
          if (waiting < daily && st.auto_research !== false) await autoQueue(env, { now: at, max: daily - waiting, quiet: true });
        } catch (e) { console.error("isi antrean harian", e); }
        try { await runResearchQueue(env, { max: daily, cols: writableCols("companies", v4) }); } catch (e) { console.error("periset", e); }
      }
      // Bagong: tiap hari 10.17 WIB, 1 draft artikel dari profil terbit yang belum punya artikel.
      if (new Date(at).getUTCHours() === 3 && st.auto_articles !== false) { try { await autoArticles(env, { max: 1 }); } catch (e) { console.error("artikel otomatis", e); } }
      // Petrok: tiap hari 13.17 WIB menyiapkan 1 kartu Facebook dari profil terbit (hanya antre; tayang setelah admin menekan Posting).
      if (new Date(at).getUTCHours() === 6) { try { await autoCards(env, { now: at }); } catch (e) { console.error("kartu facebook", e); } }
      return r;
    })());
  },
};
