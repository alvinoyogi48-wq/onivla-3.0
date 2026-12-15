// Uji asap (smoke test) terhadap Worker yang SEDANG BERJALAN: `wrangler dev` atau hasil deploy.
// Pakai:
//   BASE=http://127.0.0.1:8787 ADMIN_TOKEN=... node scripts/smoke.mjs
//   BASE=https://onivla.<akun>.workers.dev ADMIN_TOKEN=... node scripts/smoke.mjs
// Membuat data uji berawalan "smoke-test-" lalu MENGHAPUSNYA lagi (termasuk berkas di R2).
// Tanpa ADMIN_TOKEN hanya pemeriksaan publik (read-only) yang dijalankan.
const BASE = (process.env.BASE || "http://127.0.0.1:8787").replace(/\/+$/, "");
const TOKEN = process.env.ADMIN_TOKEN || "";
let failed = 0, passed = 0;
const ok = (cond, msg, extra = "") => { if (cond) { passed++; console.log("✓", msg); } else { failed++; console.error("✗", msg, extra); } };
const req = (path, init = {}) => fetch(BASE + path, { redirect: "manual", ...init });
const auth = { authorization: `Bearer ${TOKEN}` };

// ---------- publik ----------
const health = await (await req("/api/health")).json().catch(() => ({}));
ok(health.ok === true, "GET /api/health ok", JSON.stringify(health));
ok(health.db === true, "D1 terhubung (health.db)", JSON.stringify(health));
ok(health.admin_configured === true, "ADMIN_TOKEN terpasang (health.admin_configured)");

for (const p of ["/", "/companies", "/originals", "/insights", "/admin"]) {
  const r = await req(p);
  ok(r.status === 200 && (r.headers.get("content-type") || "").includes("text/html"), `GET ${p} → 200 HTML`, r.status);
  if (p === "/") ok((r.headers.get("content-security-policy") || "").includes("default-src 'self'"), "CSP aktif di halaman statis");
  if (p === "/admin") ok((r.headers.get("x-robots-tag") || "").includes("noindex"), "/admin diberi X-Robots-Tag noindex");
}
let r = await req("/admin.html");
ok([301, 307, 308].includes(r.status), "/admin.html dialihkan ke /admin", r.status);
r = await req("/sitemap.xml");
ok(r.status === 200 && (await r.text()).includes("<urlset"), "sitemap.xml dinamis");
r = await req("/robots.txt");
ok(r.status === 200 && (await r.text()).includes("Sitemap:"), "robots.txt dinamis");
r = await req("/halaman-tidak-ada", { headers: { "sec-fetch-mode": "navigate", accept: "text/html" } });
ok(r.status === 404, "halaman tak dikenal → 404", r.status);
r = await req("/api/tidak-ada");
ok(r.status === 404 && (r.headers.get("content-type") || "").includes("json"), "API tak dikenal → 404 JSON");
r = await req("/_tpl/company.tpl");
ok(r.status === 404, "template internal /_tpl tidak bocor", r.status);
r = await req("/api/companies");
ok(r.status === 200 && Array.isArray((await r.json()).data), "GET /api/companies");
r = await req("/api/stats");
const st = (await r.json().catch(() => ({}))).data || {};
ok(r.status === 200 && ["companies", "industries", "videos", "insights"].every((k) => Number.isInteger(st[k])), "GET /api/stats (angka nyata)", JSON.stringify(st));
r = await req("/");
ok(!/\bONIVLA\b/.test(await r.text()), "beranda memakai penulisan OnivLa");
ok(health.schema === 4, "skema database versi 4 (migrasi 0004 sudah dijalankan)", "schema=" + health.schema);
r = await req("/api/companies?page=1&limit=6");
const pg = await r.json().catch(() => ({}));
ok(r.status === 200 && pg.meta && Number.isInteger(pg.meta.total), "GET /api/companies?page= (paginasi)", JSON.stringify(pg.meta));
r = await req("/api/companies/facets");
const fc = (await r.json().catch(() => ({}))).data || {};
ok(r.status === 200 && Array.isArray(fc.sectors) && fc.sectors.length === 11, "GET /api/companies/facets (11 sektor IDX-IC)");
r = await req("/companies/sector");
ok(r.status === 200 && (await r.text()).includes("sector-card"), "GET /companies/sector (indeks sektor)", r.status);
r = await req("/companies/sector/keuangan");
ok(r.status === 200, "GET /companies/sector/keuangan", r.status);
r = await req("/api/insights?page=1&limit=6&q=a");
const ip = await r.json().catch(() => ({}));
ok(r.status === 200 && ip.meta && Number.isInteger(ip.meta.total), "GET /api/insights?page=&q= (cari + paginasi artikel)", JSON.stringify(ip.meta));
r = await req("/api/insights/facets");
const fi = (await r.json().catch(() => ({}))).data || {};
ok(r.status === 200 && Array.isArray(fi.categories) && Array.isArray(fi.companies), "GET /api/insights/facets");
r = await req("/insights/artikel-tidak-ada");
ok(r.status === 404, "artikel tak dikenal → 404", r.status);
r = await req("/originals/video-tidak-ada");
ok(r.status === 404, "video tak dikenal → 404", r.status);
r = await req("/companies/sector/tidak-ada");
ok(r.status === 404, "sektor tak dikenal → 404", r.status);
r = await req("/api/hit");
ok(r.status === 405, "GET /api/hit → 405 (hanya POST lewat beacon)", r.status);
ok(typeof health.stats === "boolean", `health.stats = ${health.stats}${health.stats ? "" : " (jalankan migrasi 0005 untuk statistik)"}`);

if (!TOKEN) {
  console.log("\n(ADMIN_TOKEN tidak diisi: pemeriksaan admin/D1-tulis/R2 dilewati)");
} else {
  // ---------- autentikasi ----------
  r = await req("/api/admin/companies");
  ok(r.status === 401, "admin tanpa kredensial → 401", r.status);
  const origin = new URL(BASE).origin;
  r = await req("/api/admin/session", { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify({ token: TOKEN }) });
  const cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  ok(r.status === 200 && cookie.includes("onivla_session="), "login → cookie sesi", r.status);
  r = await req("/api/admin/session", { headers: { cookie } });
  ok(r.status === 200, "cookie sesi diterima");
  // ---------- statistik & kategori (read-only) ----------
  r = await req("/api/admin/stats", { headers: auth });
  const sj = await r.json().catch(() => ({}));
  ok(r.status === 200 && (sj.enabled === false || (Array.isArray(sj.data?.daily) && sj.data.daily.length === 30)), `GET /api/admin/stats (aktif: ${sj.enabled})`);
  r = await req("/api/admin/categories", { headers: auth });
  const cj = (await r.json().catch(() => ({}))).data || {};
  ok(r.status === 200 && ["companies", "videos", "insights"].every((t) => Array.isArray(cj[t])), "GET /api/admin/categories");
  r = await req("/api/admin/categories", { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ type: "companies", from: "x", to: "" }) });
  ok(r.status === 422, "kategori: industri perusahaan tidak boleh dikosongkan → 422", r.status);
  r = await req("/api/admin/companies", { method: "POST", headers: { cookie, origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
  ok(r.status === 403, "CSRF: origin asing ditolak", r.status);

  // ---------- D1 tulis + aturan terbit ----------
  const id = "smoke-test-" + Date.now();
  const json = { ...auth, "content-type": "application/json" };
  r = await req("/api/admin/companies", { method: "POST", headers: json, body: JSON.stringify({ id, name: "Smoke Test " + id, category: "Uji", description: "Data uji otomatis; akan dihapus." }) });
  ok(r.status === 201, "buat perusahaan (draft) di D1", r.status + " " + (await r.clone().text()));
  r = await req(`/companies/${id}`);
  ok(r.status === 404, "draft tidak tampil publik");
  r = await req(`/api/admin/companies/${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ status: "published" }) });
  ok(r.status === 422, "terbit tanpa sumber ditolak (422)", r.status);
  r = await req(`/api/admin/companies/${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ status: "published", sources: "Contoh | https://example.com" }) });
  ok(r.status === 200, "terbit dengan sumber", r.status);
  r = await req(`/companies/${id}`);
  const page = await r.text();
  ok(r.status === 200 && page.includes("application/ld+json") && page.includes(id), "halaman SSR /companies/:id + JSON-LD");
  ok((await (await req("/sitemap.xml")).text()).includes(`/companies/${id}`), "sitemap memuat perusahaan terbit");
  if (health.schema === 4) {
    r = await req(`/api/admin/companies/${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ ticker: "zzzz", sector: "teknologi", brands: "Merek Smoke" }) });
    ok(r.status === 200, "simpan kode saham/sektor/merek (kolom 0004)", r.status);
    r = await req(`/api/companies?q=${encodeURIComponent("Merek Smoke")}`);
    ok(((await r.json()).data || []).some((c) => c.id === id && c.ticker === "ZZZZ"), "cari nama merek menemukan perusahaan");
    const impId = id + "-imp";
    r = await req("/api/admin/companies/import", { method: "POST", headers: json, body: JSON.stringify({ rows: [{ id: impId, name: "Smoke Import", category: "Uji", description: "Data uji; akan dihapus.", status: "published" }] }) });
    const imp = await r.json().catch(() => ({}));
    ok(r.status === 201 && (imp.created || []).includes(impId), "impor CSV (API) membuat draft", r.status);
    ok((await req(`/companies/${impId}`)).status === 404, "hasil impor tetap draft (tidak tampil publik)");
    await req(`/api/admin/companies/${impId}`, { method: "DELETE", headers: auth });
  }

  // ---------- R2 ----------
  const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"), (c) => c.charCodeAt(0));
  const fd = new FormData();
  fd.append("file", new Blob([png], { type: "image/png" }), "smoke.png");
  r = await req("/api/admin/media", { method: "POST", headers: auth, body: fd });
  const up = await r.json().catch(() => ({}));
  ok(r.status === 201 && up.key, "unggah gambar ke R2", r.status + " " + JSON.stringify(up));
  if (up.key) {
    r = await req(up.path);
    const etag = r.headers.get("etag");
    ok(r.status === 200 && r.headers.get("content-type") === "image/png" && (await r.arrayBuffer()).byteLength === png.length, "sajikan media dari R2");
    r = await req(up.path, { headers: { range: "bytes=0-7" } });
    ok(r.status === 206 && (await r.arrayBuffer()).byteLength === 8, "Range request → 206", r.status);
    if (etag) { r = await req(up.path, { headers: { "if-none-match": etag } }); ok(r.status === 304, "ETag → 304", r.status); }
    const fake = new FormData();
    fake.append("file", new Blob(["<svg xmlns='http://www.w3.org/2000/svg'/>"], { type: "image/png" }), "x.png");
    r = await req("/api/admin/media", { method: "POST", headers: auth, body: fake });
    ok(r.status === 415, "berkas palsu (SVG berlabel PNG) ditolak", r.status);
    await req(`/api/admin/companies/${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ logo_url: up.path }) });
    r = await req(`/api/admin/media/${up.key}`, { method: "DELETE", headers: auth });
    ok(r.status === 409, "hapus media yang masih dipakai → 409", r.status);
    r = await req(`/api/admin/media/${up.key}?force=1`, { method: "DELETE", headers: auth });
    ok(r.status === 200, "hapus media (force)", r.status);
    ok((await req(up.path)).status === 404, "media terhapus dari R2");
  }

  // ---------- bersih-bersih ----------
  // ---------- Originals: halaman video ----------
  const vid = id + "-video";
  r = await req("/api/admin/videos", { method: "POST", headers: json, body: JSON.stringify({ id: vid, title: "Smoke Video", company: "Smoke Test " + id, url: "https://youtu.be/abcdefghijk", duration: "1:30", status: "published" }) });
  ok(r.status === 201, "buat video uji (terbit)", r.status);
  r = await req(`/originals/${vid}`);
  const vp = await r.text();
  ok(r.status === 200 && vp.includes('"@type":"VideoObject"') && vp.includes('"duration":"PT1M30S"'), "halaman SSR /originals/:id + VideoObject", r.status);
  ok(vp.includes(`href="/companies/${id}"`), "halaman video menautkan profil perusahaan");
  r = await req(`/api/admin/videos/${vid}`, { method: "DELETE", headers: auth });
  ok(r.status === 200, "hapus video uji", r.status);
  r = await req(`/api/admin/companies/${id}`, { method: "DELETE", headers: auth });
  ok(r.status === 200, "hapus data uji dari D1", r.status);
  await req("/api/admin/session", { method: "DELETE", headers: { cookie } });
}

console.log(`\n${passed} lulus, ${failed} gagal — ${BASE}`);
process.exit(failed ? 1 : 0);
