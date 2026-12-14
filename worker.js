/**
 * OnivLa 4.0 — Cloudflare Worker (API + D1 + R2 + halaman SSR untuk SEO)
 *
 * Publik (GET):
 *   /api/health   /api/stats (jumlah konten terbit)
 *   /api/companies[?q=&category=&featured=1&limit=]   /api/companies/:id
 *   /api/videos[?category=&company=&featured=1&limit=] /api/videos/:id
 *   /api/insights[?category=&company=&limit=]          /api/insights/:id   (detail memuat body penuh)
 *   /media/(images|videos)/<uuid>.<ext>   (Range + ETag)
 *   /companies/:id  /insights/:id  /sitemap.xml  /robots.txt   (HTML/XML dirender server)
 * Admin (cookie sesi HttpOnly ATAU Authorization: Bearer <ADMIN_TOKEN>):
 *   POST/DELETE/GET /api/admin/session
 *   GET/POST /api/admin/{companies|videos|insights}      PUT|PATCH|DELETE /api/admin/{...}/:id
 *   GET/POST /api/admin/media                             DELETE /api/admin/media/<key>[?force=1]
 */
import { json, fail, cleanText, escapeLike, slug, readSources } from "./src/util.js";
import { withHeaders } from "./src/security.js";
import { SPECS, buildRecord, insertRecord, updateRecord, mapCompany, mapVideo, mapInsight } from "./src/content.js";
import { authenticate, clearFailures, clientIp, isLimited, makeSessionValue, recordFailure, secretConfigured, sessionCookie, tokenMatches } from "./src/auth.js";
import { uploadMedia, serveMedia, listMedia, deleteMedia } from "./src/media.js";
import { renderCompany, renderInsight, sitemapXml, robotsTxt } from "./src/seo.js";

const VERSION = "4.0.0-dev";
const PUBLIC_CACHE = { "cache-control": "public, max-age=30" };
const PAGE_CACHE = "public, max-age=60";
const MAX_JSON_BYTES = 256 * 1024;

const siteUrl = (env, url) => {
  const s = String(env.SITE_URL || "").replace(/\/+$/, "");
  return /^https?:\/\/[^/]+$/.test(s) ? s : url.origin;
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

  if (path === "/api/companies") {
    let sql = "SELECT * FROM companies WHERE status='published'";
    const args = [];
    const q = cleanText(sp.get("q"), 100), category = cleanText(sp.get("category"), 80);
    if (q) { const l = `%${escapeLike(q)}%`; sql += " AND (name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\')"; args.push(l, l, l); }
    if (category) { sql += " AND category = ?"; args.push(category); }
    if (sp.get("featured") === "1") sql += " AND featured = 1";
    sql += ` ORDER BY ${SPECS.companies.orderPublic} LIMIT ${limit}`;
    const rows = await env.DB.prepare(sql).bind(...args).all();
    return json({ ok: true, data: (rows.results || []).map(mapCompany) }, 200, PUBLIC_CACHE);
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
    let sql = "SELECT * FROM insights WHERE status='published'";
    const args = [];
    const category = cleanText(sp.get("category"), 80), company = cleanText(sp.get("company"), 120);
    if (category) { sql += " AND category = ?"; args.push(category); }
    if (company) { sql += " AND lower(company) = lower(?)"; args.push(company); }
    sql += ` ORDER BY ${SPECS.insights.orderPublic} LIMIT ${clamp(sp.get("limit"), 1, 100, 100)}`;
    const rows = await env.DB.prepare(sql).bind(...args).all();
    return json({ ok: true, data: (rows.results || []).map((r) => mapInsight(r)) }, 200, PUBLIC_CACHE);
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
      const s = await makeSessionValue(env);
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

  if (path === "/api/admin/media") {
    if (method === "GET") return listMedia(env, url);
    if (method === "POST") return uploadMedia(request, env, url);
  }
  const mm = path.match(/^\/api\/admin\/media\/((?:images|videos)\/[^/]+)$/);
  if (mm && method === "DELETE") return deleteMedia(env, decodeURIComponent(mm[1]), url.searchParams.get("force") === "1");

  const m = path.match(/^\/api\/admin\/(companies|videos|insights)(?:\/([a-z0-9-]+))?$/);
  if (!m) return fail("Route not found", 404);
  const type = m[1], id = m[2], spec = SPECS[type];

  if (!id && method === "GET") {
    const r = await env.DB.prepare(`SELECT * FROM ${spec.table} ORDER BY ${spec.orderAdmin} LIMIT 500`).all();
    return json({ ok: true, data: (r.results || []).map((row) => ({ ...row, sources_list: readSources(row.sources) })) });
  }
  if (!id && method === "POST") {
    const b = await bodyJson(request);
    if (!b) return fail("Invalid JSON");
    if (b.tooLarge) return fail("Payload terlalu besar", 413);
    const titleField = type === "companies" ? "name" : "title";
    const newId = slug(b.id || b[titleField]) || crypto.randomUUID();
    if (await env.DB.prepare(`SELECT 1 FROM ${spec.table} WHERE id=?`).bind(newId).first()) return fail(`ID "${newId}" sudah dipakai`, 409);
    const rec = buildRecord(type, b, null);
    if (rec.errors.length) return json({ ok: false, error: rec.errors[0], errors: rec.errors }, 422);
    await insertRecord(env, type, newId, rec);
    return json({ ok: true, id: newId, status: rec.status }, 201);
  }
  if (id && (method === "PUT" || method === "PATCH")) {
    const b = await bodyJson(request);
    if (!b) return fail("Invalid JSON");
    if (b.tooLarge) return fail("Payload terlalu besar", 413);
    const existing = await env.DB.prepare(`SELECT * FROM ${spec.table} WHERE id=?`).bind(id).first();
    if (!existing) return fail("Data tidak ditemukan", 404);
    const rec = buildRecord(type, b, existing);
    if (rec.errors.length) return json({ ok: false, error: rec.errors[0], errors: rec.errors }, 422);
    const r = await updateRecord(env, type, id, rec);
    return json({ ok: true, changes: r.meta.changes, status: rec.status });
  }
  if (id && method === "DELETE") {
    const r = await env.DB.prepare(`DELETE FROM ${spec.table} WHERE id=?`).bind(id).run();
    return r.meta.changes ? json({ ok: true, changes: r.meta.changes }) : fail("Data tidak ditemukan", 404);
  }
  return fail("Method not allowed", 405);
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
    if (method === "OPTIONS") return new Response(null, { status: 204, headers: { allow: "GET,POST,PUT,PATCH,DELETE,OPTIONS" } });
    if (path === "/api/health" && method === "GET") {
      let db = false;
      try { await env.DB.prepare("SELECT 1").first(); db = true; } catch (e) { console.error("health: db", e); }
      return json({ ok: true, service: "onivla-api", version: VERSION, db, admin_configured: secretConfigured(env) });
    }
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

  if (path === "/sitemap.xml") return withHeaders(new Response(await sitemapXml(env, site), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=1800" } }));
  if (path === "/robots.txt") return withHeaders(new Response(robotsTxt(site), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } }));
  if (path.startsWith("/_tpl/")) return fail("Not found", 404);

  let m = path.match(/^\/companies\/([^/]+)\/?$/);
  if (m) { const r = await renderCompany(env, await template(env, url, "company"), /^[a-z0-9-]+$/.test(m[1]) ? m[1] : "", site); return html(r.status, r.html); }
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
};
