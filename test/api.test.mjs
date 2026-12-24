import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createEnv, call, bearer, login, BASE, PUBLIC, TOKEN, ROOT } from "./harness.mjs";
import { CSP } from "../src/security.js";
import { COMPANIES } from "../seeds/priority-companies.mjs";

const j = (r) => r.json();
const post = (env, path, body, method = "POST") => call(env, path, { method, body, headers: bearer });
const SRC = [{ title: "Sumber", url: "https://example.com/a" }];
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3, 4]);
const form = (bytes, name = "x.png", type = "image/png") => { const f = new FormData(); f.append("file", new File([bytes], name, { type })); return f; };

test("health: DB hidup dan admin terkonfigurasi", async () => {
  const env = createEnv();
  const d = await j(await call(env, "/api/health"));
  assert.deepEqual([d.ok, d.db, d.admin_configured, d.version], [true, true, true, "4.0.99"]);
});

test("stats: hanya menghitung konten terbit", async () => {
  const env = createEnv();
  assert.deepEqual((await j(await call(env, "/api/stats"))).data, { companies: 0, industries: 0, videos: 0, insights: 0 });
  await post(env, "/api/admin/companies", { name: "A", category: "Bank", description: "d", sources: SRC, status: "published" });
  await post(env, "/api/admin/companies", { name: "B", category: "Energi", description: "d", sources: SRC, status: "published" });
  await post(env, "/api/admin/companies", { name: "C", category: "Ritel", description: "d" });
  await post(env, "/api/admin/videos", { title: "V", url: "https://youtu.be/abcdefghijk", status: "published" });
  await post(env, "/api/admin/insights", { title: "I", body: "b", sources: SRC });
  assert.deepEqual((await j(await call(env, "/api/stats"))).data, { companies: 2, industries: 2, videos: 1, insights: 0 });
});

test("migrasi 0001-0003 menghasilkan kolom baru", () => {
  const env = createEnv();
  const cols = (t) => env.DB.raw.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  assert.ok(["sources", "featured", "business_model", "headquarters"].every((c) => cols("companies").includes(c)));
  assert.ok(cols("insights").includes("sources") && cols("videos").includes("category"));
  assert.ok(cols("auth_attempts").includes("window_start"));
});

test("draft tidak tampil publik; terbit wajib sumber; PATCH status", async () => {
  const env = createEnv();
  let r = await post(env, "/api/admin/companies", { name: "Uji Satu", category: "Teknologi", description: "Deskripsi uji." });
  assert.equal(r.status, 201);
  assert.equal((await j(await call(env, "/api/companies"))).data.length, 0);
  r = await post(env, "/api/admin/companies/uji-satu", { status: "published" }, "PATCH");
  assert.equal(r.status, 422);
  assert.match((await j(r)).error, /sumber/i);
  r = await post(env, "/api/admin/companies/uji-satu", { status: "published", sources: SRC }, "PATCH");
  assert.equal(r.status, 200);
  const pub = (await j(await call(env, "/api/companies"))).data;
  assert.equal(pub.length, 1);
  assert.deepEqual(pub[0].sources, SRC);
  await post(env, "/api/admin/companies/uji-satu", { status: "draft" }, "PATCH");
  assert.equal((await j(await call(env, "/api/companies"))).data.length, 0);
  assert.equal((await call(env, "/api/companies/uji-satu")).status, 404);
});

test("validasi: https saja, duplikat 409, status tidak valid, video tanpa URL, insight tanpa sumber", async () => {
  const env = createEnv();
  const base = { name: "A", category: "B", description: "C" };
  assert.equal((await post(env, "/api/admin/companies", { ...base, website: "http://insecure.example" })).status, 422);
  assert.equal((await post(env, "/api/admin/companies", { ...base, website: "javascript:alert(1)" })).status, 422);
  assert.equal((await post(env, "/api/admin/companies", base)).status, 201);
  assert.equal((await post(env, "/api/admin/companies", base)).status, 409);
  assert.equal((await post(env, "/api/admin/companies", { ...base, id: "z", status: "bogus" })).status, 422);
  assert.equal((await post(env, "/api/admin/videos", { title: "V", status: "published" })).status, 422);
  assert.equal((await post(env, "/api/admin/insights", { title: "I", body: "isi", status: "published" })).status, 422);
  const ok = await post(env, "/api/admin/insights", { title: "I", body: "isi", status: "published", sources: SRC });
  assert.equal(ok.status, 201);
  assert.equal((await post(env, "/api/admin/insights", { title: "J", body: "x", sources: [{ url: "ftp://x" }] })).status, 422);
});

test("auth: tanpa/ salah token 401, admin belum dikonfigurasi 503, token pendek ditolak", async () => {
  const env = createEnv();
  assert.equal((await call(env, "/api/admin/companies")).status, 401);
  assert.equal((await call(env, "/api/admin/companies", { headers: { authorization: "Bearer salah" } })).status, 401);
  assert.equal((await call(env, "/api/admin/companies", { headers: bearer })).status, 200);
  assert.equal((await call(createEnv({ ADMIN_TOKEN: undefined }), "/api/admin/companies", { headers: bearer })).status, 503);
  assert.equal((await call(createEnv({ ADMIN_TOKEN: "pendek" }), "/api/admin/companies", { headers: { authorization: "Bearer pendek" } })).status, 503);
  assert.equal((await call(env, "/api/admin/media", { method: "POST", body: form(PNG) })).status, 401);
});

test("sesi cookie: HttpOnly+SameSite, CSRF ditolak tanpa Origin, logout menghapus", async () => {
  const env = createEnv();
  const { res, cookie } = await login(env);
  assert.equal(res.status, 200);
  const sc = res.headers.get("set-cookie");
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Max-Age=28800/);
  assert.equal((await call(env, "/api/admin/companies", { headers: { cookie } })).status, 200);
  const body = { name: "C", category: "D", description: "E" };
  assert.equal((await call(env, "/api/admin/companies", { method: "POST", body, headers: { cookie } })).status, 403);
  assert.equal((await call(env, "/api/admin/companies", { method: "POST", body, headers: { cookie, origin: "https://evil.example" } })).status, 403);
  assert.equal((await call(env, "/api/admin/companies", { method: "POST", body, headers: { cookie, origin: BASE } })).status, 201);
  assert.equal((await call(env, "/api/admin/companies", { headers: { cookie: cookie.slice(0, -3) + "AAA" } })).status, 401);
  const out = await call(env, "/api/admin/session", { method: "DELETE", headers: { cookie, origin: BASE } });
  assert.match(out.headers.get("set-cookie"), /Max-Age=0/);

  // "Ingat HP ini": 30 hari; sesi batal bila ADMIN_TOKEN diganti
  const rem = await call(env, "/api/admin/session", { method: "POST", body: { token: TOKEN, remember: true }, headers: { origin: BASE }, ip: "8.8.8.8" });
  const rc = rem.headers.get("set-cookie");
  assert.match(rc, /Max-Age=2592000/); assert.match(rc, /HttpOnly/);
  const remCookie = rc.split(";")[0];
  assert.equal((await call(env, "/api/admin/companies", { headers: { cookie: remCookie } })).status, 200);
  assert.equal((await call({ ...env, ADMIN_TOKEN: "z".repeat(32) }, "/api/admin/companies", { headers: { cookie: remCookie } })).status, 401, "token diganti → keluar");
  assert.match((await call(env, "/api/admin/session", { method: "POST", body: { token: TOKEN, remember: "ya" }, headers: { origin: BASE }, ip: "7.7.7.7" })).headers.get("set-cookie"), /Max-Age=28800/);
});

test("rate-limit: 8 token salah → 429, bahkan untuk token benar", async () => {
  const env = createEnv();
  for (let i = 0; i < 8; i++) {
    const r = await call(env, "/api/admin/session", { method: "POST", body: { token: "x".repeat(30) }, headers: { origin: BASE }, ip: "7.7.7.7" });
    assert.equal(r.status, 401);
  }
  const r = await call(env, "/api/admin/session", { method: "POST", body: { token: TOKEN }, headers: { origin: BASE }, ip: "7.7.7.7" });
  assert.equal(r.status, 429);
  assert.equal((await call(env, "/api/admin/companies", { headers: bearer, ip: "7.7.7.7" })).status, 429);
  assert.equal((await call(env, "/api/admin/companies", { headers: bearer, ip: "8.8.8.8" })).status, 200);
});

test("media: magic bytes, tipe palsu/SVG ditolak, sajikan + Range + 304, hapus dengan perlindungan 'dipakai'", async () => {
  const env = createEnv();
  const bad = await call(env, "/api/admin/media", { method: "POST", body: form(new TextEncoder().encode("<html><script>1</script></html>"), "x.png", "image/png"), headers: bearer });
  assert.equal(bad.status, 415);
  const svg = await call(env, "/api/admin/media", { method: "POST", body: form(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"), "x.svg", "image/svg+xml"), headers: bearer });
  assert.equal(svg.status, 415);
  const up = await call(env, "/api/admin/media", { method: "POST", body: form(PNG), headers: bearer });
  assert.equal(up.status, 201);
  const m = await j(up);
  assert.match(m.path, /^\/media\/images\/[0-9a-f-]{36}\.png$/);
  const got = await call(env, m.path);
  assert.equal(got.headers.get("content-type"), "image/png");
  assert.equal(got.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await got.arrayBuffer()).byteLength, PNG.length);
  const rg = await call(env, m.path, { headers: { range: "bytes=2-5" } });
  assert.equal(rg.status, 206);
  assert.equal(rg.headers.get("content-range"), `bytes 2-5/${PNG.length}`);
  assert.equal((await rg.arrayBuffer()).byteLength, 4);
  assert.equal((await call(env, m.path, { headers: { range: "bytes=999-" } })).status, 416);
  assert.equal((await call(env, m.path, { headers: { "if-none-match": got.headers.get("etag") } })).status, 304);
  assert.equal((await call(env, "/media/images/%2e%2e%2fsecret")).status, 400);
  // dipakai konten → 409; force → 200
  await post(env, "/api/admin/companies", { name: "M", category: "C", description: "D", logo_url: m.path });
  assert.equal((await call(env, "/api/admin" + m.path.replace("/media/", "/media/"), { method: "DELETE", headers: bearer })).status, 409);
  assert.equal((await call(env, "/api/admin" + m.path + "?force=1", { method: "DELETE", headers: bearer })).status, 200);
  assert.equal((await call(env, m.path)).status, 404);
  const list = await j(await call(env, "/api/admin/media?prefix=images/", { headers: bearer }));
  assert.equal(list.data.length, 0);
});

test("media: Content-Length melebihi batas → 413 sebelum diparse", async () => {
  const env = createEnv();
  const r = await call(env, "/api/admin/media", { method: "POST", body: form(PNG), headers: { ...bearer, "content-length": String(40 * 1024 * 1024) } });
  assert.equal(r.status, 413);
});

test("media: foto HEIC (ftyp heic) ditolak, bukan disimpan sebagai MP4; ETag lemah → 304", async () => {
  const env = createEnv();
  const heic = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]);
  assert.equal((await call(env, "/api/admin/media", { method: "POST", body: form(heic, "IMG_1.heic", "image/heic"), headers: bearer })).status, 415);
  const m = await j(await call(env, "/api/admin/media", { method: "POST", body: form(PNG), headers: bearer }));
  const etag = (await call(env, m.path)).headers.get("etag");
  assert.equal((await call(env, m.path, { headers: { "if-none-match": `W/${etag}, "lain"` } })).status, 304);
});

test("data lama 2.0: insights.source bukan URL tidak membuat API/halaman error 500", async () => {
  const env = createEnv();
  env.DB.raw.prepare("INSERT INTO insights (id,title,body,source,status,sources) VALUES ('lama','Artikel lama','Isi','Kompas, 2023','published','[{\"title\":\"x\",\"url\":\"bukan url\"}]')").run();
  const list = await call(env, "/api/insights");
  assert.equal(list.status, 200);
  const d = (await j(list)).data[0];
  assert.deepEqual([d.source, d.sources.length], ["", 0]);
  assert.equal((await call(env, "/api/insights/lama")).status, 200);
  assert.equal((await call(env, "/insights/lama")).status, 200);
});

test("pencarian: karakter % dan _ diperlakukan literal", async () => {
  const env = createEnv();
  await post(env, "/api/admin/companies", { name: "Alpha", category: "X", description: "d", sources: SRC, status: "published" });
  assert.equal((await j(await call(env, "/api/companies?q=%25"))).data.length, 0);
  assert.equal((await j(await call(env, "/api/companies?q=alp"))).data.length, 1);
});

test("SEO: halaman detail SSR, JSON-LD, escape XSS, 404 untuk draft", async () => {
  const env = createEnv();
  await post(env, "/api/admin/companies", { name: "<script>alert(1)</script> Co", id: "xss-co", category: "T", description: "Desk </script><img src=x onerror=1>", story: "Paragraf satu.\n\n## Sub\n- poin", sources: SRC, status: "published", year: "1999" });
  await post(env, "/api/admin/companies", { name: "Rahasia", id: "rahasia", category: "T", description: "d" });
  const res = await call(env, "/companies/xss-co");
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.ok(!html.includes("<script>alert(1)"), "nama tidak ter-escape");
  assert.ok(!html.includes("<img src=x"), "deskripsi tidak ter-escape");
  assert.match(html, /<link rel="canonical" href="https:\/\/onivla\.test\/companies\/xss-co">/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /"foundingDate":"1999"/);
  assert.match(html, /<h2>Sub<\/h2>/);
  assert.equal(res.headers.get("content-security-policy"), CSP);
  assert.equal((await call(env, "/companies/rahasia")).status, 404);
  assert.equal((await call(env, "/companies/tidak-ada")).status, 404);
  assert.equal((await call(env, "/companies/BAD%20ID")).status, 404);
});

test("SEO: artikel (Article JSON-LD + sumber), sitemap, robots, redirect lama, template tertutup", async () => {
  const env = createEnv();
  await post(env, "/api/admin/insights", { title: "Artikel Uji", id: "artikel-uji", body: "Isi pertama.\n\nIsi kedua.", summary: "Ringkas", sources: SRC, status: "published", published_at: "2026-12-01" });
  await post(env, "/api/admin/insights", { title: "Draft", id: "draft-x", body: "b" });
  await post(env, "/api/admin/companies", { name: "Pub", id: "pub", category: "T", description: "d", sources: SRC, status: "published" });
  const art = await (await call(env, "/insights/artikel-uji")).text();
  assert.match(art, /"@type":"Article"/); assert.match(art, /"citation"/); assert.match(art, /https:\/\/example\.com\/a/);
  assert.equal((await call(env, "/insights/draft-x")).status, 404);
  const sm = await (await call(env, "/sitemap.xml")).text();
  assert.ok(sm.includes("https://onivla.test/companies/pub") && sm.includes("/insights/artikel-uji") && !sm.includes("draft-x"));
  const robots = await (await call(env, "/robots.txt")).text();
  assert.match(robots, /Disallow: \/admin\n/); assert.match(robots, /Sitemap: https:\/\/onivla\.test\/sitemap\.xml/);
  const rd = await call(env, "/company.html?id=pub");
  assert.equal(rd.status, 301); assert.equal(rd.headers.get("location"), "/companies/pub");
  assert.equal((await call(env, "/_tpl/company.tpl")).status, 404);
});

test("keamanan: header di API dan halaman; CSP identik dengan public/_headers", async () => {
  const env = createEnv();
  const api = await call(env, "/api/companies");
  for (const k of ["content-security-policy", "x-content-type-options", "referrer-policy", "x-frame-options", "permissions-policy"]) assert.ok(api.headers.get(k), k);
  const headersFile = readFileSync(join(PUBLIC, "_headers"), "utf8");
  assert.ok(headersFile.includes(`Content-Security-Policy: ${CSP}`), "CSP worker ≠ _headers");
  assert.equal((await call(env, "/api/tidak-ada")).status, 404);
  assert.equal((await call(env, "/api/companies", { method: "DELETE" })).status, 405);
});

test("seed draft: SQL valid dan semua draft", async () => {
  const env = createEnv();
  env.DB.raw.exec(readFileSync(join(ROOT, "seeds/priority-companies-draft.sql"), "utf8"));
  const rows = env.DB.raw.prepare("SELECT status, sources FROM companies").all();
  assert.equal(rows.length, COMPANIES.length);
  assert.ok(rows.every((r) => r.status === "draft" && JSON.parse(r.sources).length >= 1));
  assert.equal((await j(await call(env, "/api/companies"))).data.length, 0);
});

// ================= Fase 3: Company Universe =================
const co = (name, extra = {}) => ({ name, category: "Perbankan", description: "Deskripsi " + name, sources: SRC, status: "published", ...extra });

test("migrasi 0004: hanya menambah kolom, data lama utuh", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { MIGRATIONS, migrate } = await import("./harness.mjs");
  const db = new DatabaseSync(":memory:");
  migrate(db, MIGRATIONS.filter((f) => f < "0004"));
  db.prepare("INSERT INTO companies (id,name,category,description,status,sources) VALUES ('lama','PT Lama','Energi','d','published','[]')").run();
  migrate(db, MIGRATIONS.filter((f) => f.startsWith("0004")));
  const row = db.prepare("SELECT * FROM companies WHERE id='lama'").get();
  assert.equal(row.name, "PT Lama");
  assert.deepEqual([row.ticker, row.sector, row.ownership, row.parent, row.brands], ["", "", "", "", ""]);
  const sql = readFileSync(join(ROOT, "migrations", MIGRATIONS.find((f) => f.startsWith("0004"))), "utf8").replace(/--.*$/gm, "");
  assert.doesNotMatch(sql, /\b(DROP|DELETE|UPDATE)\b/i);
});

test("validasi kolom baru: kode saham, sektor, kepemilikan", async () => {
  const env = createEnv();
  let r = await post(env, "/api/admin/companies", co("Bank A", { ticker: "bbca.jk", sector: "keuangan", ownership: "swasta" }));
  assert.equal(r.status, 201);
  const d = (await j(await call(env, "/api/companies/bank-a"))).data;
  assert.deepEqual([d.ticker, d.sector, d.sector_name, d.ownership, d.ownership_label], ["BBCA", "keuangan", "Keuangan", "swasta", "Swasta nasional"]);
  assert.equal((await post(env, "/api/admin/companies", co("B", { ticker: "BC" }))).status, 422);
  assert.equal((await post(env, "/api/admin/companies", co("C", { sector: "perbankan" }))).status, 422);
  assert.equal((await post(env, "/api/admin/companies", co("D", { ownership: "negara" }))).status, 422);
  assert.equal((await post(env, "/api/admin/companies", co("Sector"))).status, 422, "ID 'sector' dicadangkan untuk rute");
});

test("direktori: filter sektor/kepemilikan/Tbk, cari merek, paginasi, urutan, kompatibel lama", async () => {
  const env = createEnv();
  await post(env, "/api/admin/companies", co("Indofood Contoh", { category: "Makanan & Minuman", sector: "konsumen-primer", ticker: "INDF", ownership: "swasta", brands: "Indomie, Chitato", year: "1990" }));
  await post(env, "/api/admin/companies", co("Bank Negara Contoh", { sector: "keuangan", ownership: "bumn", ticker: "BBNI", year: "1946" }));
  await post(env, "/api/admin/companies", co("Startup Contoh", { category: "Teknologi", sector: "teknologi", ownership: "swasta", year: "2015" }));
  await post(env, "/api/admin/companies", co("Draft Contoh", { sector: "keuangan", status: "draft" }));
  for (let i = 0; i < 27; i++) await post(env, "/api/admin/companies", co(`Isi ${String(i).padStart(2, "0")}`));
  const names = async (qs) => (await j(await call(env, "/api/companies?" + qs))).data.map((c) => c.name);

  assert.deepEqual(await names("q=indomie"), ["Indofood Contoh"], "cari nama merek menemukan pemiliknya");
  assert.deepEqual(await names("q=BBNI"), ["Bank Negara Contoh"]);
  assert.deepEqual(await names("sector=keuangan"), ["Bank Negara Contoh"], "draft tidak ikut");
  assert.deepEqual(await names("ownership=bumn"), ["Bank Negara Contoh"]);
  assert.deepEqual(await names("ownership=tbk"), ["Bank Negara Contoh", "Indofood Contoh"]);
  assert.deepEqual(await names("sector=tidak-ada"), []);
  assert.deepEqual(await names("c=Teknologi"), ["Startup Contoh"], "?c= dari tautan industri beranda");
  assert.deepEqual((await names("sort=founded")).slice(0, 3), ["Bank Negara Contoh", "Indofood Contoh", "Startup Contoh"]);

  const p1 = await j(await call(env, "/api/companies?page=1&limit=24"));
  assert.deepEqual(p1.meta, { total: 30, page: 1, limit: 24, pages: 2 });
  assert.equal(p1.data.length, 24);
  const p2 = await j(await call(env, "/api/companies?page=2&limit=24"));
  assert.equal(p2.data.length, 6);
  assert.equal(new Set([...p1.data, ...p2.data].map((c) => c.id)).size, 30, "tidak ada duplikat antarhalaman");
  const legacy = await j(await call(env, "/api/companies"));
  assert.equal(legacy.data.length, 30);
  assert.equal(legacy.meta, undefined, "tanpa ?page format lama tetap");
});

test("facets: jumlah per sektor, industri, kepemilikan (hanya terbit)", async () => {
  const env = createEnv();
  await post(env, "/api/admin/companies", co("A", { sector: "keuangan", ownership: "bumn", ticker: "AAAA" }));
  await post(env, "/api/admin/companies", co("B", { sector: "keuangan", category: "Asuransi" }));
  await post(env, "/api/admin/companies", co("C", { sector: "energi", status: "draft" }));
  const f = (await j(await call(env, "/api/companies/facets"))).data;
  assert.equal(f.total, 2); assert.equal(f.listed, 1); assert.equal(f.schema, 4);
  assert.equal(f.sectors.length, 11);
  assert.equal(f.sectors.find((x) => x.slug === "keuangan").count, 2);
  assert.equal(f.sectors.find((x) => x.slug === "energi").count, 0);
  assert.deepEqual(f.categories, [{ name: "Asuransi", count: 1 }, { name: "Perbankan", count: 1 }]);
  assert.equal(f.ownership.find((x) => x.key === "bumn").count, 1);
});

test("SSR sektor: indeks, daftar, kosong=noindex, 404, sitemap", async () => {
  const env = createEnv();
  await post(env, "/api/admin/companies", co("Bank <X>", { sector: "keuangan", ticker: "BBXX" }));
  let r = await call(env, "/companies/sector/keuangan");
  assert.equal(r.status, 200);
  let t = await r.text();
  assert.match(t, /<h1>Keuangan<\/h1>/);
  assert.match(t, /href="\/companies\/bank-x"/);
  assert.match(t, /Bank &lt;X&gt;/);
  assert.match(t, /"@type":"ItemList"/);
  assert.match(t, /Tbk · BBXX/);
  assert.doesNotMatch(t, /noindex/);
  t = await (await call(env, "/companies/sector/energi")).text();
  assert.match(t, /noindex/); assert.match(t, /Belum ada profil/);
  assert.equal((await call(env, "/companies/sector/ngawur")).status, 404);
  r = await call(env, "/companies/sector");
  assert.equal(r.status, 200);
  assert.equal(((await r.text()).match(/class="sector-card"/g) || []).length, 11);
  const sm = await (await call(env, "/sitemap.xml")).text();
  assert.match(sm, /\/companies\/sector\/keuangan</);
  assert.doesNotMatch(sm, /\/companies\/sector\/energi</);
});

test("SSR detail: induk usaha, anak usaha, merek, tickerSymbol", async () => {
  const env = createEnv();
  await post(env, "/api/admin/companies", co("Induk Grup", { sector: "konsumen-primer" }));
  await post(env, "/api/admin/companies", co("Anak Satu", { parent: "induk-grup", ticker: "ANAK", brands: "Merek A, Merek B" }));
  await post(env, "/api/admin/companies", co("Anak Dua", { parent: "Induk Grup" }));
  await post(env, "/api/admin/companies", co("Anak Draft", { parent: "induk-grup", status: "draft" }));
  const child = await (await call(env, "/companies/anak-satu")).text();
  assert.match(child, /<a href="\/companies\/induk-grup">Induk Grup<\/a>/);
  assert.match(child, /"tickerSymbol":"IDX:ANAK"/);
  assert.match(child, /"parentOrganization"/);
  assert.match(child, /<li>Merek A<\/li><li>Merek B<\/li>/);
  const parent = await (await call(env, "/companies/induk-grup")).text();
  assert.match(parent, /Anak usaha/);
  assert.match(parent, /anak-satu/); assert.match(parent, /anak-dua/);
  assert.doesNotMatch(parent, /anak-draft/);
  assert.match(parent, /href="\/companies\/sector\/konsumen-primer"/);
});

test("impor CSV: selalu draft, duplikat & baris salah dilewati, batas baris", async () => {
  const env = createEnv();
  await post(env, "/api/admin/companies", co("Sudah Ada"));
  const rows = [
    { name: "Baru Satu", category: "Energi", description: "d", sector: "energi", status: "published", featured: true },
    { name: "Sudah Ada", category: "X", description: "d" },
    { name: "Baru Satu", category: "Energi", description: "d" },
    { name: "Tanpa Deskripsi", category: "X" },
    { name: "Kode Salah", category: "X", description: "d", ticker: "12" },
    { category: "X", description: "tanpa nama" },
    { name: "Sector", category: "X", description: "d" },
  ];
  const r = await post(env, "/api/admin/companies/import", { rows });
  assert.equal(r.status, 201);
  const d = await j(r);
  assert.deepEqual(d.created, ["baru-satu"]);
  assert.deepEqual(d.skipped.map((s) => s.line), [2, 3, 4, 5, 6, 7]);
  const row = env.DB.raw.prepare("SELECT status, featured, sector FROM companies WHERE id='baru-satu'").get();
  assert.deepEqual({ ...row }, { status: "draft", featured: 0, sector: "energi" }, "status/featured dari CSV diabaikan");
  assert.equal((await post(env, "/api/admin/companies/import", { rows: Array(301).fill(rows[0]) })).status, 413);
  assert.equal((await call(env, "/api/admin/companies/import", { method: "POST", body: { rows } })).status, 401);
});

test("database belum dimigrasi 0004: situs tetap jalan, kolom baru ditolak jelas", async () => {
  const env = createEnv({}, "0003");
  assert.equal((await j(await call(env, "/api/health"))).schema, 3);
  assert.equal((await post(env, "/api/admin/companies", co("Lama A"))).status, 201);
  assert.equal((await post(env, "/api/admin/companies", co("Lama B", { ticker: "ABCD" }))).status, 503);
  assert.equal((await post(env, "/api/admin/companies/lama-a", { description: "baru" }, "PATCH")).status, 200);
  assert.deepEqual((await j(await call(env, "/api/companies?q=lama"))).data.map((c) => c.name), ["Lama A"]);
  assert.equal((await j(await call(env, "/api/companies?page=1"))).meta.total, 1);
  assert.deepEqual((await j(await call(env, "/api/companies?sector=keuangan"))).data, []);
  assert.equal((await j(await call(env, "/api/companies/facets"))).data.schema, 3);
  assert.equal((await call(env, "/companies/lama-a")).status, 200);
  assert.equal((await call(env, "/companies/sector/keuangan")).status, 200);
  assert.equal((await call(env, "/sitemap.xml")).status, 200);
  const imp = await j(await post(env, "/api/admin/companies/import", { rows: [{ name: "Imp", category: "X", description: "d" }, { name: "Imp2", category: "X", description: "d", sector: "energi" }] }));
  assert.deepEqual(imp.created, ["imp"]);
  assert.match(imp.skipped[0].reason, /migrasi 0004/);
});

// ================= Fase 4: Originals =================
test("durasi ISO 8601 untuk VideoObject", async () => {
  const { isoDuration } = await import("../src/seo.js");
  assert.equal(isoDuration("12:40"), "PT12M40S");
  assert.equal(isoDuration("1:02:03"), "PT1H2M3S");
  assert.equal(isoDuration("0:45"), "PT45S");
  assert.equal(isoDuration("10:00"), "PT10M");
  assert.equal(isoDuration("12 menit"), "");
  assert.equal(isoDuration("1:75"), "");
});

test("SSR video: VideoObject, pemutar tertunda, tautan perusahaan, terkait, 404 draft, sitemap", async () => {
  const env = createEnv();
  await post(env, "/api/admin/companies", co("Gojek Contoh", { category: "Teknologi" }));
  await post(env, "/api/admin/videos", { id: "kisah-a", title: "Kisah <A>", company: "gojek contoh", category: "Teknologi", description: "Paragraf satu.\n\nParagraf dua.", url: "https://youtu.be/abcdefghijk", duration: "12:40", published_at: "2026-12-01", status: "published" });
  await post(env, "/api/admin/videos", { id: "lain-kategori", title: "Lain", category: "Energi", url: "https://youtu.be/bbbbbbbbbbb", published_at: "2026-12-10", status: "published" });
  await post(env, "/api/admin/videos", { id: "sama-co", title: "Sama perusahaan", company: "Gojek Contoh", url: "https://youtu.be/ccccccccccc", published_at: "2026-11-01", status: "published" });
  await post(env, "/api/admin/videos", { id: "berkas", title: "Berkas MP4", url: "https://cdn.example.com/a.mp4", thumbnail_url: "https://cdn.example.com/a.jpg", status: "published" });
  await post(env, "/api/admin/videos", { id: "draf", title: "Draf", url: "https://youtu.be/ddddddddddd" });

  let r = await call(env, "/originals/kisah-a");
  assert.equal(r.status, 200);
  const t = await r.text();
  const vo = JSON.parse(t.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema.org","@type":"VideoObject".*?)<\/script>/)[1]);
  assert.equal(vo.name, "Kisah <A>");
  assert.equal(vo.duration, "PT12M40S");
  assert.equal(vo.uploadDate, "2026-12-01");
  assert.equal(vo.embedUrl, "https://www.youtube-nocookie.com/embed/abcdefghijk");
  assert.deepEqual(vo.thumbnailUrl, ["https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg"]);
  assert.equal(vo.about.url, "https://onivla.test/companies/gojek-contoh");
  assert.match(t, /<h1>Kisah &lt;A&gt;<\/h1>/);
  assert.match(t, /data-yt="abcdefghijk"/);
  assert.doesNotMatch(t, /<iframe/, "iframe YouTube tidak dimuat sebelum tombol putar ditekan");
  assert.match(t, /<a href="\/companies\/gojek-contoh">Gojek Contoh<\/a>/);
  assert.match(t, /og:type" content="video.other"/);
  assert.match(t, /<p>Paragraf satu.<\/p><p>Paragraf dua.<\/p>/);
  const order = [...t.matchAll(/class="vid-card vid-link" href="\/originals\/([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.equal(order[0], "sama-co", "video perusahaan yang sama didahulukan");
  assert.deepEqual([...order].sort(), ["berkas", "lain-kategori", "sama-co"]);
  assert.ok(!order.includes("draf"));

  const f = await (await call(env, "/originals/berkas")).text();
  assert.match(f, /<video src="https:\/\/cdn.example.com\/a.mp4"/);
  assert.match(f, /"contentUrl":"https:\/\/cdn.example.com\/a.mp4"/);
  assert.equal((await call(env, "/originals/draf")).status, 404);
  assert.equal((await call(env, "/originals/tidak-ada")).status, 404);
  assert.equal((await call(env, "/originals/%3Cx%3E")).status, 404);
  const sm = await (await call(env, "/sitemap.xml")).text();
  assert.match(sm, /\/originals\/kisah-a</);
  assert.doesNotMatch(sm, /\/originals\/draf</);
  const cp = await (await call(env, "/companies/gojek-contoh")).text();
  assert.match(cp, /href="\/originals\/kisah-a"/, "profil perusahaan menautkan halaman video");
  assert.equal((await call(env, "/originals")).status, 200, "halaman daftar statis tetap ada");
});

test("YouTube Shorts: dikenali dari tautan, tampil vertikal, video biasa tetap horizontal", async () => {
  const env = createEnv();
  await post(env, "/api/admin/videos", { id: "short", title: "Astra Shorts", url: "https://youtube.com/shorts/AbCdEfGhIjK?si=xyz123", duration: "0:58", status: "published" });
  await post(env, "/api/admin/videos", { id: "biasa", title: "Biasa", url: "https://www.youtube.com/watch?v=bbbbbbbbbbb", status: "published" });
  const list = (await j(await call(env, "/api/videos"))).data;
  assert.deepEqual(Object.fromEntries(list.map((v) => [v.id, v.vertical])), { short: true, biasa: false });
  const t = await (await call(env, "/originals/short")).text();
  assert.match(t, /class="vplayer vertical" data-yt="AbCdEfGhIjK"/);
  assert.match(t, /class="wrap video-grid is-vertical"><div class="video-side">/);
  assert.match(t, /data-hi="https:\/\/i.ytimg.com\/vi\/AbCdEfGhIjK\/oardefault.jpg" data-portrait="1"/);
  assert.match(t, /"contentUrl":"https:\/\/www.youtube.com\/shorts\/AbCdEfGhIjK"/);
  assert.match(t, /"embedUrl":"https:\/\/www.youtube-nocookie.com\/embed\/AbCdEfGhIjK"/);
  assert.match(t, /"duration":"PT58S"/);
  assert.match(t, /href="https:\/\/www.youtube.com\/shorts\/AbCdEfGhIjK"/);
  const b = await (await call(env, "/originals/biasa")).text();
  assert.match(b, /class="vid-thumb is-vertical"><img class="bg"/, "kartu terkait Shorts memakai bingkai potret");
  assert.match(b, /<div class="wrap video-main"><div class="vplayer" data-yt/);
  assert.doesNotMatch(b, /vplayer vertical/);
});

test("Business Insights: pencarian, kategori, perusahaan, urutan, halaman, facets, waktu baca", async () => {
  const env = createEnv();
  const words = (n) => Array.from({ length: n }, (_, i) => "kata" + i).join(" ");
  await post(env, "/api/admin/companies", { id: "astra", name: "PT Astra", category: "Otomotif", description: "d", sources: SRC, status: "published" });
  await post(env, "/api/admin/insights", { id: "a1", title: "Perjalanan Astra", body: "## Awal\n\n" + words(600), category: "Otomotif", company: "PT Astra", sources: SRC, status: "published", published_at: "2026-12-01" });
  await post(env, "/api/admin/insights", { id: "a2", title: "Bengkel dan suku cadang", body: "Isi tentang onderdil.", category: "Otomotif", company: "PT Astra", sources: SRC, status: "published", published_at: "2026-12-05" });
  await post(env, "/api/admin/insights", { id: "m1", title: "Mi instan", body: "Isi tentang Indomie.", summary: "Ringkas", category: "Makanan & Minuman", sources: SRC, status: "published", published_at: "2026-12-10" });
  await post(env, "/api/admin/insights", { id: "d1", title: "Draf", body: "Indomie draf", category: "Otomotif" });
  await post(env, "/api/admin/videos", { id: "v-astra", title: "Astra Shorts", company: "PT Astra", url: "https://youtube.com/shorts/AbCdEfGhIjK", status: "published" });

  const old = (await j(await call(env, "/api/insights"))).data;
  assert.deepEqual(old.map((x) => x.id), ["m1", "a2", "a1"], "tanpa ?page: format lama, urut terbaru");
  assert.equal(old.find((x) => x.id === "a1").reading_minutes, 3, "600 kata ≈ 3 menit");
  assert.equal(old.find((x) => x.id === "m1").reading_minutes, 1, "minimal 1 menit");

  const ids = async (qs) => (await j(await call(env, "/api/insights?page=1&" + qs))).data.map((x) => x.id);
  assert.deepEqual(await ids("q=indomie"), ["m1"], "cari isi artikel; draf tidak ikut");
  assert.deepEqual(await ids("q=astra"), ["a2", "a1"], "cari nama perusahaan");
  assert.deepEqual(await ids("category=Otomotif&sort=oldest"), ["a1", "a2"]);
  assert.deepEqual(await ids("k=Otomotif&sort=title"), ["a2", "a1"]);
  assert.deepEqual(await ids("company=pt%20astra"), ["a2", "a1"]);
  assert.deepEqual(await ids("q=%25"), [], "wildcard LIKE di-escape");
  const pg = await j(await call(env, "/api/insights?page=2&limit=2"));
  assert.deepEqual([pg.data.map((x) => x.id), pg.meta], [["a1"], { total: 3, page: 2, limit: 2, pages: 2 }]);

  const f = (await j(await call(env, "/api/insights/facets"))).data;
  assert.deepEqual(f, { total: 3, categories: [{ name: "Makanan & Minuman", count: 1 }, { name: "Otomotif", count: 2 }], companies: [{ name: "PT Astra", count: 2 }] });

  const t = await (await call(env, "/insights/a1")).text();
  assert.match(t, /3 menit baca/);
  assert.match(t, /href="\/insights\?k=Otomotif"/);
  assert.match(t, /"timeRequired":"PT3M"/);
  assert.match(t, /"wordCount":601/);
  assert.match(t, /"articleSection":"Otomotif"/);
  assert.match(t, /"about":\{"@type":"Organization","name":"PT Astra"/);
  assert.match(t, /<h2>Tonton dokumenternya<\/h2>.*href="\/originals\/v-astra"/s);
  const rel = t.slice(t.indexOf("Artikel terkait"));
  assert.ok(rel.indexOf('href="/insights/a2"') < rel.indexOf('href="/insights/m1"'), "terkait: perusahaan sama lebih dulu");
  assert.doesNotMatch(rel, /href="\/insights\/a1"|href="\/insights\/d1"/, "tidak menautkan diri sendiri atau draf");

  assert.equal((await post(env, "/api/admin/insights", { id: "facets", title: "X", body: "b" })).status, 422, "ID sistem ditolak");
});

test("statistik kunjungan: /api/hit aman, tanpa cookie, bot & lintas situs diabaikan", async () => {
  const env = createEnv();
  const hit = (p, headers = {}, raw) => call(env, "/api/hit", { method: "POST", body: raw ?? { p }, headers: { "content-type": "text/plain;charset=UTF-8", "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/131", ...headers } });
  const views = () => env.DB.raw.prepare("SELECT path, views FROM page_views ORDER BY path").all().map((r) => ({ ...r }));
  for (const p of ["/", "/insights/", "/insights", "/companies/astra", "/companies/sector/energi"]) {
    const r = await hit(p);
    assert.equal(r.status, 204); assert.equal(r.headers.get("set-cookie"), null);
  }
  for (const [p, h, raw] of [["/admin"], ["/api/health"], ["/x/../admin"], ["/insights/A B"], ["/companies/a/b"], ["/", { "user-agent": "Googlebot/2.1" }], ["/", { origin: "https://jahat.example" }], ["/", { "sec-fetch-site": "cross-site" }], [null, {}, "bukan json"], [null, {}, JSON.stringify({ p: "/" + "a".repeat(600) })]]) {
    assert.equal((await hit(p, h, raw)).status, 204, `selalu 204: ${p ?? raw}`);
  }
  assert.deepEqual(views(), [{ path: "/", views: 1 }, { path: "/companies/astra", views: 1 }, { path: "/companies/sector/energi", views: 1 }, { path: "/insights", views: 2 }]);
  assert.equal((await call(env, "/api/hit")).status, 405);
  assert.equal((await j(await call(env, "/api/health"))).stats, true);

  // Tanpa migrasi 0005: tetap 204, dasbor memberi tahu.
  const old = createEnv({}, "0004");
  assert.equal((await call(old, "/api/hit", { method: "POST", body: { p: "/" } })).status, 204);
  assert.equal((await j(await call(old, "/api/health"))).stats, false);
  assert.deepEqual(await j(await call(old, "/api/admin/stats", { headers: bearer })), { ok: true, enabled: false });
});

test("statistik kunjungan: dasbor admin (wajib login), judul halaman, deret harian lengkap", async () => {
  const env = createEnv();
  assert.equal((await call(env, "/api/admin/stats")).status, 401);
  await post(env, "/api/admin/companies", { id: "astra", name: "PT Astra", category: "Otomotif", description: "d", sources: SRC, status: "published" });
  await post(env, "/api/admin/insights", { id: "a1", title: "Perjalanan Astra", body: "isi", sources: SRC, status: "published" });
  const db = env.DB.raw;
  const { wibDay } = await import("../src/stats.js");
  const add = (back, path, v) => db.prepare("INSERT INTO page_views (day, path, views) VALUES (?, ?, ?)").run(wibDay(back), path, v);
  add(0, "/", 5); add(0, "/companies/astra", 3); add(3, "/insights/a1", 7); add(10, "/", 2); add(60, "/", 100);
  const r = await j(await call(env, "/api/admin/stats?days=30", { headers: bearer }));
  assert.equal(r.enabled, true);
  const d = r.data;
  assert.deepEqual([d.days, d.today, d.last7, d.range, d.total], [30, 8, 15, 17, 117]);
  assert.equal(d.daily.length, 30); assert.equal(d.daily.at(-1).day, wibDay(0)); assert.equal(d.daily.at(-1).views, 8);
  assert.deepEqual(d.pages.map((p) => [p.path, p.views, p.title]), [["/", 7, "Beranda"], ["/insights/a1", 7, "Perjalanan Astra"], ["/companies/astra", 3, "PT Astra"]]);
  assert.equal((await j(await call(env, "/api/admin/stats?days=999", { headers: bearer }))).data.days, 90);
});

test("kategori: daftar dengan jumlah, ganti nama/gabung, kosongkan, validasi & login", async () => {
  const env = createEnv();
  assert.equal((await call(env, "/api/admin/categories")).status, 401);
  await post(env, "/api/admin/companies", { id: "c1", name: "A", category: "Otomotf", description: "d", sources: SRC, status: "published" });
  await post(env, "/api/admin/companies", { id: "c2", name: "B", category: "Otomotif", description: "d", sources: SRC });
  await post(env, "/api/admin/insights", { id: "i1", title: "X", body: "isi", category: "Sejarah", sources: SRC, status: "published" });
  await post(env, "/api/admin/insights", { id: "i2", title: "Y", body: "isi", category: "Bisnis" });
  let d = (await j(await call(env, "/api/admin/categories", { headers: bearer }))).data;
  assert.deepEqual(d.companies, [{ name: "Otomotf", count: 1, published: 1 }, { name: "Otomotif", count: 1, published: 0 }]);
  assert.deepEqual(d.videos, []);

  const cat = (body) => post(env, "/api/admin/categories", body);
  assert.deepEqual(await j(await cat({ type: "companies", from: "Otomotf", to: "Otomotif" })), { ok: true, changes: 1 });
  d = (await j(await call(env, "/api/admin/categories", { headers: bearer }))).data;
  assert.deepEqual(d.companies, [{ name: "Otomotif", count: 2, published: 1 }]);
  assert.equal((await j(await call(env, "/api/companies/c1"))).data.category, "Otomotif", "tampil di situs publik");

  assert.equal((await cat({ type: "insights", from: "Sejarah", to: "Sejarah perusahaan" })).status, 200);
  assert.equal((await j(await call(env, "/api/insights/i1"))).data.category, "Sejarah perusahaan");
  assert.deepEqual(await j(await cat({ type: "insights", from: "Bisnis", to: "" })), { ok: true, changes: 1 });

  for (const [body, code] of [[{ type: "companies", from: "Otomotif", to: "" }, 422], [{ type: "users", from: "a", to: "b" }, 422], [{ type: "videos", from: "", to: "b" }, 422], [{ type: "videos", from: "a", to: "a" }, 422]]) {
    assert.equal((await cat(body)).status, code, JSON.stringify(body));
  }
  assert.equal((await call(env, "/api/admin/categories", { method: "POST", body: "{", headers: bearer })).status, 400);
  assert.equal((await call(env, "/api/admin/categories", { method: "DELETE", headers: bearer })).status, 405);
});

test("Admin Studio: aset berversi, halaman Kategori & Media dari Ringkasan, beacon tidak menghitung admin", async () => {
  const html = readFileSync(join(PUBLIC, "admin.html"), "utf8");
  assert.match(html, /href="\/assets\/admin\.css\?v=[0-9a-f]{8}"/);
  assert.match(html, /src="\/assets\/admin\.js\?v=[0-9a-f]{8}"/);
  assert.doesNotMatch(html, /data-view="(categories|media)"/, "jarang dipakai: tidak di menu bawah");
  const js = readFileSync(join(PUBLIC, "assets", "admin.js"), "utf8");
  assert.match(js, /openPage\("categories"\)/); assert.match(js, /openPage\("media"\)/);
  assert.match(js, /state\.view === "categories"\) return renderCategories\(\)/, "halaman kategori tetap ada");
  assert.doesNotMatch(html, /core\.js/, "admin tidak memuat beacon");
});

test("inisial logo cadangan tidak lagi \"PT\" untuk semua perusahaan", async () => {
  const { initialOf } = await import("../src/seo.js");
  const names = { "PT Astra International Tbk": "AI", "PT GoTo Gojek Tokopedia Tbk": "GG", "PT Pertamina (Persero)": "P", "Bank Central Asia": "BC", "PT": "O" };
  for (const [name, want] of Object.entries(names)) assert.equal(initialOf({ name }), want, name);
  assert.equal(initialOf({ name: "PT X", initial: "BCA" }), "BCA", "inisial dari admin tetap dipakai");
  const env = createEnv();
  await post(env, "/api/admin/companies", { id: "astra", name: "PT Astra International Tbk", category: "Otomotif", description: "d", sources: SRC, status: "published" });
  const html = await (await call(env, "/companies/astra")).text();
  assert.match(html, /<div class="logo-tile"><span>AI<\/span>/);
});

test("sinkron YouTube: video baru masuk, tertaut ke perusahaan, tidak diimpor ulang, profil tidak dibuat otomatis", async () => {
  const { parseFeed, matchCompany, videoSlug, nameHint, cleanDescription } = await import("../src/youtube.js");
  const worker = (await import("../worker.js")).default;
  const CH = "UC" + "a".repeat(22);
  const entry = (id, title, shorts, desc = "Deskripsi video.\n#shorts #bisnis") => `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId><yt:channelId>${CH}</yt:channelId><title>${title}</title><link rel="alternate" href="https://www.youtube.com/${shorts ? "shorts/" + id : "watch?v=" + id}"/><published>2026-12-20T10:00:00+00:00</published><media:group><media:description>${desc}</media:description></media:group></entry>`;
  let feed = `<?xml version="1.0"?><feed>${[entry("AAAAAAAAAAA", "BCA: Dari Bank Kecil Jadi Raksasa | Kisah Bisnis", true), entry("BBBBBBBBBBB", "Indomie &amp; Mi Instan Indonesia 🍜", false), entry("9XUFhSs6cTY", "Lama", true)].join("")}</feed>`;
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init = {}) => {
    u = String(u); calls.push((init.method || "GET") + " " + u);
    if (u === "https://www.youtube.com/@OnivLa-f3f") return new Response(`<html>"externalId":"${CH}"</html>`);
    if (u.startsWith("https://www.youtube.com/feeds/videos.xml?channel_id=" + CH)) return new Response(feed);
    if (u.startsWith("https://www.youtube.com/shorts/")) return new Response(null, { status: 303 });
    throw new Error("fetch tak terduga " + u);
  };
  try {
    assert.equal(parseFeed(feed).length, 3);
    assert.equal(videoSlug("INDOMIE: DARI NOL MENJADI MENDUNIA! 🌍🇮🇩 | KISAH BISNIS INDONESIA"), "indomie-dari-nol-menjadi-mendunia");
    assert.equal(nameHint("BCA: Dari Bank Kecil Jadi Raksasa | Kisah"), "BCA");
    assert.equal(cleanDescription("Isi.\n#shorts #bisnis\nAkhir"), "Isi.\nAkhir");
    const env = createEnv({ YT_HANDLE: "@OnivLa-f3f", YT_AUTO_PUBLISH: "1" });
    await post(env, "/api/admin/companies", { id: "indofood-cbp", name: "PT Indofood CBP Sukses Makmur Tbk", category: "Makanan & Minuman", brands: "Indomie, Pop Mie", description: "d", sources: SRC, status: "published" });
    await post(env, "/api/admin/videos", { id: "indomie-lama", title: "Lama", url: "https://youtube.com/shorts/9XUFhSs6cTY", status: "published" });
    assert.equal((await call(env, "/api/admin/youtube/sync", { method: "POST" })).status, 401, "wajib login");

    // putaran pertama lewat Cron Trigger
    const jobs = []; await worker.scheduled({ cron: "17 * * * *" }, env, { waitUntil: (p) => jobs.push(p) }); const r1 = await jobs[0];
    assert.equal(r1.ok, true, r1.error); assert.equal(r1.channelId, CH); assert.equal(r1.checked, 3);
    assert.deepEqual(r1.imported.map((x) => [x.id, x.company, x.shorts]), [["indomie-mi-instan-indonesia", "PT Indofood CBP Sukses Makmur Tbk", false], ["bca-dari-bank-kecil-jadi-raksasa", "", true]]);
    const v = (await j(await call(env, "/api/videos/indomie-mi-instan-indonesia"))).data;
    assert.deepEqual([v.company, v.category, v.url, v.published_at, v.description], ["PT Indofood CBP Sukses Makmur Tbk", "Makanan & Minuman", "https://www.youtube.com/watch?v=BBBBBBBBBBB", "2026-12-20", "Deskripsi video."]);
    assert.equal((await call(env, "/originals/bca-dari-bank-kecil-jadi-raksasa")).status, 200, "langsung terbit");
    assert.equal((await j(await call(env, "/api/companies"))).data.length, 1, "profil perusahaan TIDAK dibuat otomatis");

    const st = (await j(await call(env, "/api/admin/youtube", { headers: bearer }))).data;
    assert.deepEqual(st.pending.map((x) => [x.id, x.name_hint]), [["bca-dari-bank-kecil-jadi-raksasa", "BCA"]]);
    assert.equal(st.last.ok, true); assert.equal(st.channelId, CH);

    // profil dibuat admin → putaran berikut menautkan; video yang dihapus tidak diimpor ulang
    await post(env, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Perbankan", brands: "BCA, KlikBCA", description: "d", sources: SRC, status: "published" });
    await call(env, "/api/admin/videos/indomie-mi-instan-indonesia", { method: "DELETE", headers: bearer });
    calls.length = 0;
    const r2 = await j(await call(env, "/api/admin/youtube/sync", { method: "POST", headers: bearer }));
    assert.equal(r2.ok, true); assert.deepEqual(r2.data.imported, [], "tidak ada impor ulang");
    assert.deepEqual(r2.data.linked, [{ id: "bca-dari-bank-kecil-jadi-raksasa", company: "PT Bank Central Asia Tbk" }]);
    assert.equal((await j(await call(env, "/api/videos/bca-dari-bank-kecil-jadi-raksasa"))).data.category, "Perbankan");
    assert.equal(calls.filter((c) => c.includes("/@OnivLa")).length, 0, "ID channel disimpan, tidak dicari ulang");
    assert.equal((await call(env, "/api/videos/indomie-mi-instan-indonesia")).status, 404);

    // draft bila YT_AUTO_PUBLISH = "0"; galat dilaporkan, bukan crash
    const env2 = createEnv({ YT_HANDLE: "@OnivLa-f3f", YT_AUTO_PUBLISH: "0" });
    await worker.scheduled({}, env2, { waitUntil: (p) => jobs.push(p) }); await jobs.at(-1);
    assert.equal((await j(await call(env2, "/api/admin/videos", { headers: bearer }))).data.every((x) => x.status === "draft"), true);
    feed = "<feed></feed>";
    const env3 = createEnv({ YT_HANDLE: "" });
    const bad = await call(env3, "/api/admin/youtube/sync", { method: "POST", headers: bearer });
    assert.equal(bad.status, 502); assert.match((await j(bad)).error, /YT_HANDLE/);
    const two = [{ id: "a", name: "PT Astra International Tbk" }, { id: "g", name: "PT GoTo Gojek Tokopedia Tbk", brands: "Gojek" }];
    assert.equal(matchCompany("Kisah Astra dan Gojek", two), null, "dua perusahaan sama kuat → tidak ditautkan");
    assert.equal(matchCompany("Astra International dan Gojek", two).id, "a", "kecocokan terpanjang menang");
    assert.equal(matchCompany("Gojek: dari 20 pengemudi ojek", two).id, "g");
    assert.equal(matchCompany("Indomie mendunia", two), null);
  } finally { globalThis.fetch = realFetch; }
});

test("sinkron YouTube: feed 503 → cadangan halaman channel + oEmbed", async () => {
  const { pageVideoIds } = await import("../src/youtube.js");
  const CH = "UC" + "b".repeat(22);
  const calls = [];
  let titles = { CCCCCCCCCCC: "Kisah Pop Mie | OnivLa", DDDDDDDDDDD: "" };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init = {}) => {
    u = String(u); calls.push(u);
    if (u.startsWith("https://www.youtube.com/feeds/")) return new Response("Service Unavailable", { status: 503 });
    if (u === `https://www.youtube.com/channel/${CH}/videos`) return new Response(`{"videoId":"EEEEEEEEEEE"}{"videoId":"EEEEEEEEEEE"}{"videoId":"9XUFhSs6cTY"}`);
    if (u === `https://www.youtube.com/channel/${CH}/shorts`) return new Response(`"reelWatchEndpoint":{"videoId":"CCCCCCCCCCC"}{"videoId":"DDDDDDDDDDD"}`);
    if (u.startsWith("https://www.youtube.com/oembed")) { const id = decodeURIComponent(u).slice(-11); const t = id === "EEEEEEEEEEE" ? "Video Panjang Astra" : titles[id]; return t ? Response.json({ title: t }) : new Response("Not Found", { status: 404 }); }
    if (u.startsWith("https://www.youtube.com/shorts/")) return new Response(null, { status: 303 });
    throw new Error("fetch tak terduga " + u);
  };
  try {
    assert.deepEqual(pageVideoIds(`"videoId":"AAAAAAAAAAA" "videoId":"AAAAAAAAAAA" "videoId":"BBBBBBBBBBB"`), ["AAAAAAAAAAA", "BBBBBBBBBBB"]);
    assert.deepEqual(pageVideoIds(String.raw`'\x7b\x22videoId\x22:\x22AAAAAAAAAAA\x22\x7d' {\"videoId\":\"BBBBBBBBBBB\"}`), ["AAAAAAAAAAA", "BBBBBBBBBBB"], "format m.youtube.com");
    const env = createEnv({ YT_CHANNEL_ID: CH });
    await post(env, "/api/admin/companies", { id: "indofood-cbp", name: "PT Indofood CBP Sukses Makmur Tbk", category: "Makanan & Minuman", brands: "Indomie, Pop Mie", description: "d", sources: SRC, status: "published" });
    await post(env, "/api/admin/videos", { id: "lama", title: "Lama", url: "https://youtube.com/shorts/9XUFhSs6cTY", status: "published" });
    const r = await j(await call(env, "/api/admin/youtube/sync", { method: "POST", headers: bearer }));
    assert.equal(r.ok, true, r.error); assert.equal(r.data.source, "channel-page"); assert.equal(r.data.checked, 4);
    assert.ok(calls.some((c) => c.includes("playlist_id=UU" + "b".repeat(22))), "feed Uploads dicoba");
    assert.deepEqual(r.data.imported.map((x) => [x.title, x.company, x.shorts]).sort(), [["Kisah Pop Mie | OnivLa", "PT Indofood CBP Sukses Makmur Tbk", true], ["Video Panjang Astra", "", false]]);
    const pm = (await j(await call(env, "/api/videos/kisah-pop-mie"))).data;
    assert.equal(pm.url, "https://www.youtube.com/shorts/CCCCCCCCCCC");
    // judul belum ada (oEmbed gagal) → dicoba lagi pada putaran berikutnya, bukan dilewati selamanya
    titles.DDDDDDDDDDD = "Video Baru";
    const r2 = await j(await call(env, "/api/admin/youtube/sync", { method: "POST", headers: bearer }));
    assert.deepEqual(r2.data.imported.map((x) => x.title), ["Video Baru"]);
    // semua jalur gagal → galat jelas
    globalThis.fetch = async () => new Response("x", { status: 503 });
    const bad = await j(await call(env, "/api/admin/youtube/sync", { method: "POST", headers: bearer }));
    assert.equal(bad.ok, false); assert.match(bad.error, /feed HTTP 503; feed HTTP 503; videos HTTP 503; shorts HTTP 503/);
  } finally { globalThis.fetch = realFetch; }
});

test("urutan publik: tanggal tayang sama → yang terakhir masuk tampil duluan", async () => {
  const env = createEnv();
  for (const id of ["satu", "dua", "tiga", "empat"]) {
    await post(env, "/api/admin/videos", { id, title: id, url: "https://youtube.com/watch?v=" + "x".repeat(11), published_at: "2026-12-15", status: "published" });
    await env.DB.prepare("UPDATE videos SET created_at=datetime('2026-12-15 05:00:00', '+' || ? || ' minutes') WHERE id=?").bind(["satu", "dua", "tiga", "empat"].indexOf(id), id).run();
  }
  assert.deepEqual((await j(await call(env, "/api/videos?limit=3"))).data.map((v) => v.id), ["empat", "tiga", "dua"]);
});

test("tautan TikTok: tombol di halaman video; aman bila migrasi 0006 belum dijalankan", async () => {
  const env = createEnv();
  const TT = "https://www.tiktok.com/@onivla/video/7400000000000000000";
  assert.equal((await post(env, "/api/admin/videos", { id: "bca", title: "BCA", url: "https://www.youtube.com/shorts/zDl2uaQHc8k", tiktok_url: "https://example.com/x", status: "published" })).status, 422, "bukan TikTok ditolak");
  assert.equal((await post(env, "/api/admin/videos", { id: "bca", title: "BCA", url: "https://www.youtube.com/shorts/zDl2uaQHc8k", tiktok_url: TT, status: "published" })).status, 201);
  assert.equal((await j(await call(env, "/api/videos/bca"))).data.tiktok_url, TT);
  let html = await (await call(env, "/originals/bca")).text();
  assert.match(html, /href="https:\/\/www\.tiktok\.com\/@onivla\/video\/7400000000000000000"[^>]*>Tonton di TikTok/);
  assert.match(html, /Tonton di YouTube/);
  // PATCH lain tidak menghapus tautan TikTok; dikosongkan → tombol hilang
  await call(env, "/api/admin/videos/bca", { method: "PATCH", headers: { ...bearer, "content-type": "application/json" }, body: JSON.stringify({ company: "BCA" }) });
  assert.equal((await j(await call(env, "/api/videos/bca"))).data.tiktok_url, TT);
  await call(env, "/api/admin/videos/bca", { method: "PATCH", headers: { ...bearer, "content-type": "application/json" }, body: JSON.stringify({ tiktok_url: "" }) });
  html = await (await call(env, "/originals/bca")).text();
  assert.doesNotMatch(html, /Tonton di TikTok/);
  assert.match(html, /href="https:\/\/www\.tiktok\.com\/@onivla83"[^>]*>OnivLa di TikTok/, "tanpa tautan khusus → profil TikTok OnivLa");
  assert.equal((await j(await call(env, "/api/health"))).tiktok, true);

  const old = createEnv({}, "0005");
  assert.equal((await post(old, "/api/admin/videos", { id: "v1", title: "V1", url: "https://www.youtube.com/shorts/zDl2uaQHc8k", tiktok_url: "", status: "published" })).status, 201, "form tanpa TikTok tetap bisa disimpan");
  const r = await post(old, "/api/admin/videos", { id: "v2", title: "V2", url: "https://www.youtube.com/shorts/zDl2uaQHc8k", tiktok_url: TT, status: "published" });
  assert.equal(r.status, 503); assert.match((await j(r)).error, /0006/);
  assert.equal((await call(old, "/originals/v1")).status, 200);
  assert.equal((await j(await call(old, "/api/health"))).tiktok, false);
});

test("migrasi 0006 dari Admin: wajib login, menambah kolom sekali, data lama utuh", async () => {
  const env = createEnv({}, "0005");
  await post(env, "/api/admin/videos", { id: "lama", title: "Lama", url: "https://www.youtube.com/shorts/zDl2uaQHc8k", status: "published" });
  assert.equal((await call(env, "/api/admin/migrate", { method: "POST", body: { name: "0006_video_tiktok.sql" } })).status, 401);
  assert.equal((await post(env, "/api/admin/migrate", { name: "0099_x.sql" })).status, 422);
  const r1 = await j(await post(env, "/api/admin/migrate", { name: "0006_video_tiktok.sql" }));
  assert.deepEqual([r1.ok, r1.applied], [true, true]);
  const r2 = await j(await post(env, "/api/admin/migrate", { name: "0006_video_tiktok.sql" }));
  assert.deepEqual([r2.ok, r2.applied], [true, false], "dipanggil ulang aman");
  assert.equal((await j(await call(env, "/api/health"))).tiktok, true);
  assert.equal((await j(await call(env, "/api/videos/lama"))).data.title, "Lama");
  assert.equal((await post(env, "/api/admin/videos/lama", { tiktok_url: "https://vt.tiktok.com/ZSabc123/" }, "PATCH")).status, 200);
  assert.equal((await j(await call(env, "/api/videos/lama"))).data.tiktok_url, "https://vt.tiktok.com/ZSabc123/");
});

test("draft artikel otomatis (Workers AI): hanya draft, bersumber, angka karangan ditandai", async () => {
  const { unverifiedNumbers, parseModelJson } = await import("../src/article.js");
  const worker = (await import("../worker.js")).default;
  const CH = "UC" + "c".repeat(22);
  const entry = (id, title, desc) => `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><link rel="alternate" href="https://www.youtube.com/shorts/${id}"/><published>2026-12-20T10:00:00+00:00</published><media:group><media:description>${desc}</media:description></media:group></entry>`;
  const feed = `<feed>${entry("AAAAAAAAAAA", "BCA Pernah Hampir Runtuh?!", "Berdiri sejak 1957, BCA diselamatkan saat krisis 1998.")}${entry("BBBBBBBBBBB", "Kisah Warung Kopi", "Tanpa perusahaan.")}</feed>`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => {
    u = String(u);
    if (u.startsWith("https://www.youtube.com/feeds/")) return new Response(feed);
    throw new Error("fetch tak terduga " + u);
  };
  const prompts = [];
  let reply = { title: "Kisah onivla: BCA Bangkit dari Krisis 🏦", summary: "BCA berdiri 1957 dan bangkit setelah 1998.",
    body: "Pembuka tentang **BCA** yang dikenal luas oleh masyarakat Indonesia sebagai bank swasta besar.\n\n### Awal berdiri\n\nBCA mulai beroperasi pada 1957 di Jakarta dan terus tumbuh.\n\n## Krisis\n\nPada 1998 krisis moneter melanda dan pemerintah turun tangan. Pada 1965 terjadi hal lain yang dikarang.\n\n- Poin satu tentang pemulihan.\n- Poin dua tentang kepercayaan nasabah.\n\n## Penutup\n\nKisah ini menunjukkan pentingnya kepercayaan dalam bisnis perbankan bagi semua orang." };
  const AI = { run: async (model, input) => { prompts.push({ model, input }); return { response: typeof reply === "string" ? reply : "```json\n" + JSON.stringify(reply) + "\n```" }; } };
  try {
    assert.deepEqual(unverifiedNumbers("Tahun 1957, 1998, dan 1965; Rp1.500", "1957 dan 1998 serta 1500"), ["1965"]);
    assert.equal(parseModelJson('teks {"title":"a","body":"b"} akhir').title, "a");
    assert.equal(parseModelJson('{"title": "a", "body": "baris satu\n\n## Sub\nbaris"}').body, "baris satu\n\n## Sub\nbaris", "baris baru mentah di dalam string");
    assert.equal(parseModelJson('{\n  "title": "a",\n  "body": "isi\nlagi"\n}').body, "isi\nlagi");
    const env = createEnv({ YT_CHANNEL_ID: CH, AI });
    await post(env, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Perbankan", brands: "BCA", year: "1957", description: "Bank swasta.", key_facts: "Diambil alih BPPN pada 1998.", sources: SRC, status: "published" });
    assert.equal((await call(env, "/api/admin/youtube/article", { method: "POST", body: { video: "x" } })).status, 401);

    const jobs = []; await worker.scheduled({}, env, { waitUntil: (p) => jobs.push(p) }); const r = await jobs[0];
    assert.equal(r.ok, true, r.error);
    assert.equal(r.articles.length, 1, "hanya video yang tertaut perusahaan");
    const a = r.articles[0];
    assert.deepEqual(a.unverified, ["1965"], "angka karangan ditandai");
    assert.equal(prompts[0].model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
    const material = prompts[0].input.messages[1].content;
    assert.match(material, /Berdiri sejak 1957/); assert.match(material, /BPPN/);

    const ins = (await j(await call(env, "/api/admin/insights", { headers: bearer }))).data.find((x) => x.id === a.id);
    assert.equal(ins.status, "draft", "tidak pernah terbit sendiri");
    assert.equal(ins.title, "Kisah OnivLa: BCA Bangkit dari Krisis");
    assert.equal(ins.company, "PT Bank Central Asia Tbk"); assert.equal(ins.category, "Perbankan");
    assert.doesNotMatch(ins.body, /\*\*|###/); assert.match(ins.body, /## Awal berdiri/);
    assert.ok(ins.sources_list.some((s) => s.url === "https://www.youtube.com/shorts/AAAAAAAAAAA"), "video ikut jadi sumber");
    assert.ok(ins.sources_list.length >= 2);
    assert.equal((await call(env, `/insights/${a.id}`)).status, 404, "draft tidak tampil publik");

    // tidak dibuat ulang; status admin menampilkan draft
    const r2 = await j(await call(env, "/api/admin/youtube/sync", { method: "POST", headers: bearer }));
    assert.deepEqual(r2.data.articles, []);
    const st = (await j(await call(env, "/api/admin/youtube", { headers: bearer }))).data;
    assert.equal(st.ai, true); assert.deepEqual(st.articles.map((x) => [x.id, x.status, x.unverified]), [[a.id, "draft", ["1965"]]]);

    // manual: video tanpa perusahaan ditolak; jawaban AI rusak → galat jelas; berhasil → id unik
    const noCo = await post(env, "/api/admin/youtube/article", { video: "kisah-warung-kopi" });
    assert.equal(noCo.status, 422); assert.match((await j(noCo)).error, /profil perusahaan/);
    reply = "maaf saya tidak bisa";
    assert.match((await j(await post(env, "/api/admin/youtube/article", { video: "bca-pernah-hampir-runtuh" }))).error, /tidak dapat dibaca.*Awal jawaban: maaf saya tidak bisa/);
    reply = { title: "Kisah OnivLa: BCA Bangkit dari Krisis", summary: "s", body: "x".repeat(400) };
    const ok2 = await j(await post(env, "/api/admin/youtube/article", { video: "bca-pernah-hampir-runtuh" }));
    assert.equal(ok2.ok, true); assert.equal(ok2.data.id, a.id + "-2");

    // tanpa binding AI / dimatikan → tidak ada draft
    const env2 = createEnv({ YT_CHANNEL_ID: CH });
    await post(env2, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Perbankan", brands: "BCA", description: "d", sources: SRC, status: "published" });
    const r3 = await j(await call(env2, "/api/admin/youtube/sync", { method: "POST", headers: bearer }));
    assert.deepEqual(r3.data.articles, []); assert.equal((await j(await call(env2, "/api/admin/youtube", { headers: bearer }))).data.ai, false);
    const env3 = createEnv({ YT_CHANNEL_ID: CH, AI, YT_AUTO_ARTICLE: "0" });
    await post(env3, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Perbankan", brands: "BCA", description: "d", sources: SRC, status: "published" });
    assert.deepEqual((await j(await call(env3, "/api/admin/youtube/sync", { method: "POST", headers: bearer }))).data.articles, []);
  } finally { globalThis.fetch = realFetch; }
});

test("Redaksi AI: Periset membuat draft profil dari tautan; Admin sosmed menyusun teks unggahan", async () => {
  const { htmlToText } = await import("../src/agents.js");
  const page = `<html><head><title>Tentang Telkom &amp; Sejarah</title><style>.x{}</style><script>var a=1</script></head><body><nav>Menu Beranda</nav>
    <h1>Telkom Indonesia</h1><p>PT Telkom Indonesia (Persero) Tbk adalah BUMN telekomunikasi yang berdiri pada 1965 di Bandung.</p><p>Telkom tercatat di bursa dengan kode TLKM sejak 1995. Merek: IndiHome, Telkomsel.</p>${"<p>Paragraf tambahan tentang layanan digital.</p>".repeat(5)}</body></html>`;
  assert.deepEqual(Object.keys(htmlToText(page)), ["title", "text"]);
  assert.equal(htmlToText(page).title, "Tentang Telkom & Sejarah");
  assert.doesNotMatch(htmlToText(page).text, /var a|Menu Beranda/);

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => {
    u = String(u);
    if (u === "https://telkom.example/tentang") return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
    if (u === "https://diblokir.example/") return new Response("Forbidden", { status: 403 });
    throw new Error("fetch tak terduga " + u);
  };
  let reply = { name: "PT Telkom Indonesia (Persero) Tbk", category: "Telekomunikasi", description: "BUMN telekomunikasi Indonesia.", year: "1965", founded_city: "Bandung",
    ticker: "tlkm", sector: "Infrastruktur", website: "http://telkom.example", key_facts: "- Berdiri pada 1965.\n- Tercatat sejak 1995.\n- Pelanggan 2030 juta.", brands: ["IndiHome", "Telkomsel"], founder: "" };
  const seen = [];
  const AI = { run: async (m, input) => { seen.push(input.messages[1].content); return { response: JSON.stringify(reply) }; } };
  try {
    const env = createEnv({ AI });
    assert.equal((await call(env, "/api/admin/agents/research", { method: "POST", body: { name: "Telkom", urls: ["https://telkom.example/tentang"] } })).status, 401);
    assert.equal((await post(env, "/api/admin/agents/research", { name: "Telkom", urls: [] })).status, 400);
    assert.equal((await post(env, "/api/admin/agents/research", { name: "Telkom", urls: ["http://telkom.example/tentang"] })).status, 422, "http ditolak");

    const r = await post(env, "/api/admin/agents/research", { name: "Telkom", urls: ["https://telkom.example/tentang", "https://diblokir.example/"] });
    assert.equal(r.status, 201);
    const d = (await j(r)).data;
    assert.equal(d.id, "pt-telkom-indonesia-persero-tbk");
    assert.deepEqual(d.unverified, ["2030"], "angka karangan ditandai");
    assert.equal(d.failed.length, 1); assert.match(d.failed[0].error, /403/);
    assert.ok(d.empty.includes("founder"));
    assert.match(seen[0], /SUMBER 1: Tentang Telkom & Sejarah — https:\/\/telkom\.example\/tentang/);
    const co = (await j(await call(env, "/api/admin/companies", { headers: bearer }))).data.find((x) => x.id === d.id);
    assert.equal(co.status, "draft", "tidak pernah terbit sendiri");
    assert.deepEqual([co.ticker, co.sector, co.website, co.brands], ["TLKM", "infrastruktur", "", "IndiHome, Telkomsel"], "sektor dinormalkan; website http dikosongkan");
    assert.equal(co.key_facts, "Berdiri pada 1965.\nTercatat sejak 1995.\nPelanggan 2030 juta.");
    assert.deepEqual(co.sources_list.map((s) => s.url), ["https://telkom.example/tentang"]);
    assert.equal((await call(env, `/companies/${d.id}`)).status, 404);
    assert.equal((await post(env, "/api/admin/agents/research", { name: "Telkom", urls: ["https://telkom.example/tentang"] })).status, 409, "profil yang ada tidak ditimpa");
    const allBad = await post(env, "/api/admin/agents/research", { name: "X", urls: ["https://diblokir.example/"] });
    assert.equal(allBad.status, 422); assert.match((await j(allBad)).error, /Tidak ada sumber/);

    // Admin sosmed
    await post(env, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Perbankan", ticker: "BBCA", year: "1957", description: "Bank swasta.", sources: SRC, status: "published" });
    await post(env, "/api/admin/videos", { id: "bca-v", title: "BCA Pernah Hampir Runtuh", company: "PT Bank Central Asia Tbk", description: "Krisis 1998.", url: "https://www.youtube.com/shorts/zDl2uaQHc8k", status: "published" });
    reply = { yt_title: "Kisah onivla: BCA Bangkit 🏦", yt_description: "BCA berdiri 1957.\n\n\n\nKrisis 1998 hampir meruntuhkannya.", yt_tags: ["BCA", "BBCA", "#krisis 1998", "BCA"],
      hashtags: ["BCA", "#Kisah Bisnis", "onivla"], tiktok_caption: "BCA pernah hampir runtuh tahun 1999!" };
    const s = (await j(await post(env, "/api/admin/agents/social", { video: "bca-v" }))).data;
    assert.equal(s.yt_title, "Kisah OnivLa: BCA Bangkit 🏦");
    assert.equal(s.yt_tags, "BBCA,BCA,krisis 1998");
    assert.equal(s.hashtags, "#BBCA #BCA #KisahBisnis #OnivLa");
    reply = { ...reply, yt_tags: ["BCA", "Bank Indonesia", "1998", "bbca"], hashtags: ["#bbc", "#BBCA", "#perbankan", "#Perbankan"],
      yt_description: "Kalimat satu. Kalimat dua yang agak panjang sedikit untuk uji. Kalimat tiga tentang krisis 1998. Kalimat empat tentang 1957! Follow OnivLa untuk kisah lainnya? Ya ini kalimat keenam yang menutup paragraf terakhir dengan cukup panjang." };
    const s2 = (await j(await post(env, "/api/admin/agents/social", { video: "bca-v" }))).data;
    assert.equal(s2.yt_tags, "BBCA,BCA", "lembaga lain, angka, duplikat dibuang");
    assert.equal(s2.hashtags, "#BBCA #perbankan", "salah ketik #bbc dibuang, duplikat beda huruf dibuang");
    assert.equal(s2.yt_description.split("\n\n").length, 3, "dipecah jadi paragraf");
    assert.equal(s.yt_description, "BCA berdiri 1957.\n\nKrisis 1998 hampir meruntuhkannya.");
    assert.deepEqual(s.unverified, ["1999"]);
    assert.match(seen.at(-1), /Kode saham:\nBBCA/, "profil tertaut ikut jadi bahan");
    assert.equal((await post(env, "/api/admin/agents/social", {})).status, 400);
    assert.equal((await post(env, "/api/admin/agents/social", { video: "tidak-ada" })).status, 404);
    const noAi = createEnv();
    await post(noAi, "/api/admin/videos", { id: "v", title: "V", url: "https://www.youtube.com/shorts/zDl2uaQHc8k" });
    assert.match((await j(await post(noAi, "/api/admin/agents/social", { video: "v" }))).error, /Workers AI belum aktif/);
  } finally { globalThis.fetch = realFetch; }
});

test("askJson: mode JSON dipakai bila ada skema, cadangan tanpa mode JSON, jawaban terpotong diperbaiki", async () => {
  const { askJson } = await import("../src/article.js");
  const calls = [];
  const env = (impl) => ({ AI: { run: async (m, input) => { calls.push(!!input.response_format); return impl(input); } } });
  const schema = { type: "object", properties: { a: { type: "string" } } };
  calls.length = 0;
  assert.deepEqual(await askJson(env(() => ({ response: { a: "objek" } })), "s", "u", { schema }), { a: "objek" });
  assert.deepEqual(calls, [true]);
  calls.length = 0;
  assert.deepEqual(await askJson(env((i) => { if (i.response_format) throw new Error("tidak didukung"); return { response: '{"a":"biasa"}' }; }), "s", "u", { schema }), { a: "biasa" });
  assert.deepEqual(calls, [true, false]);
  assert.deepEqual(await askJson(env(() => ({ response: '{"a":"teks panjang\nterpotong di teng' })), "s", "u"), { a: "teks panjang\nterpotong di teng" });
  await assert.rejects(askJson(env(() => ({ response: "maaf" })), "s", "u"), /\(4 huruf\) Awal jawaban: maaf/);
  await assert.rejects(askJson({}, "s", "u"), /Workers AI belum aktif/);
});

test("Kantor AI: log karyawan, Kotak Persetujuan, laporan mingguan (angka dari data, saran AI tanpa angka karangan)", async () => {
  const { isWeeklySlot, reportNumbers } = await import("../src/kantor.js");
  const worker = (await import("../worker.js")).default;
  const CH = "UC" + "d".repeat(22);
  const feed = `<feed><entry><yt:videoId>AAAAAAAAAAA</yt:videoId><title>BCA Bangkit</title><link rel="alternate" href="https://www.youtube.com/shorts/AAAAAAAAAAA"/><published>2026-12-14T10:00:00+00:00</published><media:group><media:description>BCA berdiri 1957.</media:description><media:community><media:statistics views="1200"/></media:community></media:group></entry>
    <entry><yt:videoId>BBBBBBBBBBB</yt:videoId><title>Gojek</title><link rel="alternate" href="https://www.youtube.com/shorts/BBBBBBBBBBB"/><published>2026-11-01T10:00:00+00:00</published><media:group><media:description>x</media:description><media:community><media:statistics views="300"/></media:community></media:group></entry></feed>`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => { if (String(u).startsWith("https://www.youtube.com/feeds/")) return new Response(feed); throw new Error("fetch tak terduga " + u); };
  let advice = { summary: "Minggu ini ada 1500 views YouTube.", advice: ["Terbitkan draft yang menunggu.", "Unggah video baru.", "Bagikan artikel."] };
  const AI = { run: async (m, input) => {
    const sys = input.messages[0].content;
    if (sys.includes("Perencana di kantor")) return { response: advice };
    if (sys.includes("Perencana konten")) return { response: { ideas: [] } };
    return { response: { title: "Kisah BCA", summary: "s", body: "BCA berdiri 1957. ".repeat(30) } };
  } };
  try {
    const env = createEnv({ YT_CHANNEL_ID: CH, AI });
    await post(env, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Perbankan", brands: "BCA", description: "d", sources: SRC, status: "published" });
    await post(env, "/api/admin/companies", { id: "manual", name: "PT Manual", category: "X", description: "d" });
    assert.equal((await call(env, "/api/admin/kantor")).status, 401);

    const jobs = []; await worker.scheduled({ scheduledTime: Date.parse("2026-12-15T05:17:00Z") }, env, { waitUntil: (p) => jobs.push(p) }); await jobs[0];
    let k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.deepEqual(k.log.map((e) => e.agent).sort(), ["pemeriksa", "penulis", "sosmed", "sosmed"], "impor 2 video + 1 draft artikel + 1 cek fakta tercatat");
    const art = k.inbox.find((x) => x.type === "insights");
    assert.equal(art.by, "Penulis"); assert.deepEqual(art.unverified, []);
    assert.equal(k.inbox.find((x) => x.id === "manual").by, "Manual");
    assert.equal(k.report, null, "bukan Senin pagi → belum ada laporan");

    // Senin 01:17 UTC = 08:17 WIB → laporan otomatis
    assert.equal(isWeeklySlot(Date.parse("2026-12-14T01:17:00Z")), true); assert.equal(isWeeklySlot(Date.parse("2026-12-14T02:17:00Z")), false);
    await env.DB.prepare("INSERT INTO page_views (day, path, views) VALUES (?, '/', 40), (?, '/originals', 10), ('2026-12-01', '/', 25)").bind("2026-12-14", "2026-12-13").run();
    await worker.scheduled({ scheduledTime: Date.parse("2026-12-14T01:17:00Z") }, env, { waitUntil: (p) => jobs.push(p) }); await jobs.at(-1);
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.ok(k.report, "laporan mingguan tersimpan");
    assert.deepEqual([k.report.numbers.youtube.total_views, k.report.numbers.youtube.videos], [1500, 2]);
    assert.equal(k.report.numbers.youtube.top[0].title, "BCA Bangkit");
    assert.equal(k.report.advice_by, "ai"); assert.equal(k.report.advice.tips.length, 3);
    assert.equal(k.report.pending, k.inbox.length);
    assert.ok(k.ideas.at, "ide konten ikut disusun Senin pagi");
    assert.deepEqual(k.desks.map((d) => d.key), ["perencana", "periset", "pemeriksa", "penulis", "sosmed"]);
    assert.deepEqual([k.desks[0].status, k.desks[0].label, k.desks[1].label], ["kerja", "Cari ide", "Istirahat"], "status dari log 60 menit terakhir");

    const n = await reportNumbers(env, Date.parse("2026-12-15T05:00:00Z"));
    assert.deepEqual([n.site.views7, n.site.top[0].path], [50, "/"]);
    assert.equal(n.content.companies.draft, 1);

    // saran AI yang mengarang angka ditolak → saran berbasis aturan
    advice = { summary: "Views naik 999%.", advice: ["a", "b", "c"] };
    const rep = (await j(await call(env, "/api/admin/kantor/report", { method: "POST", headers: bearer }))).data;
    assert.equal(rep.advice_by, "aturan"); assert.match(rep.advice.tips[0], /draft menunggu/);
    // tanpa AI tetap jalan
    const env2 = createEnv();
    const rep2 = (await j(await call(env2, "/api/admin/kantor/report", { method: "POST", headers: bearer }))).data;
    assert.equal(rep2.advice_by, "aturan"); assert.equal(rep2.numbers.youtube, null);

    // Tolak = arsip (tidak dihapus); keluar dari Kotak Persetujuan
    assert.equal((await post(env, "/api/admin/companies/manual", { status: "archived" }, "PATCH")).status, 200);
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.inbox.some((x) => x.id === "manual"), false);
    assert.equal((await j(await call(env, "/api/admin/companies", { headers: bearer }))).data.some((x) => x.id === "manual"), true);
  } finally { globalThis.fetch = realFetch; }
});

test("Kantor tahap 2: antrean Periset (Wikipedia + Wikidata) dan Pemeriksa fakta", async () => {
  const worker = (await import("../worker.js")).default;
  const wikiText = "PT Indofood Sukses Makmur Tbk adalah perusahaan makanan Indonesia yang didirikan pada 1990 di Jakarta. Perusahaan ini merupakan induk dari Indofood CBP. ".repeat(4);
  const site = `<html><head><title>Indofood — Tentang Kami</title></head><body>${"<p>Indofood adalah Total Food Solutions company.</p>".repeat(8)}</body></html>`;
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => {
    u = String(u); calls.push(u);
    if (u.includes("id.wikipedia.org/w/api.php") && u.includes("list=search")) {
      if (u.includes("Tidak%20Ada")) return Response.json({ query: { search: [{ title: "Sesuatu Lain" }] } });
      return Response.json({ query: { search: [{ title: "Daftar perusahaan" }, { title: "Indofood Sukses Makmur" }] } });
    }
    if (u.includes("id.wikipedia.org/w/api.php") && u.includes("prop=extracts")) return Response.json({ query: { pages: [{ title: "Indofood Sukses Makmur", extract: wikiText, pageprops: { wikibase_item: "Q123" } }] } });
    if (u === "https://www.wikidata.org/wiki/Special:EntityData/Q123.json") return Response.json({ entities: { Q123: { claims: { P856: [{ mainsnak: { datavalue: { value: "https://www.indofood.com/" } } }] }, sitelinks: { enwiki: { title: "Indofood" } } } } });
    if (u.includes("en.wikipedia.org/w/api.php") && u.includes("titles=Indofood")) return Response.json({ query: { pages: [{ title: "Indofood", extract: "Indofood is an Indonesian food company founded in 1990. ".repeat(6) }] } });
    if (u === "https://www.indofood.com/") return new Response(site, { headers: { "content-type": "text/html" } });
    if (u === "https://sumber.example/bca") return new Response(`<p>${"BCA berdiri pada 1957 di Jakarta. ".repeat(10)}</p>`, { headers: { "content-type": "text/html" } });
    throw new Error("fetch tak terduga " + u);
  };
  const AI = { run: async (m, input) => {
    const sys = input.messages[0].content;
    if (sys.includes("periset")) return { response: { name: "Eksisting P.T. Indofood Sukses Makmur Tbk.", brands: "Indomie, Chitato", products: "indomie, chitato", parent: "P.T. Grup Contoh", category: "Makanan & Minuman", description: "Perusahaan makanan Indonesia.", year: "1990", founded_city: "Jakarta", key_facts: "Didirikan pada 1990." } };
    if (sys.includes("pemeriksa fakta")) return { response: { issues: input.messages[1].content.includes("Liem") ? [{ claim: "didirikan oleh Liem", reason: "tidak ada di bukti" }] : [] } };
    return { response: "{}" };
  } };
  try {
    const env = createEnv({ AI });
    await post(env, "/api/admin/companies", { id: "indofood-cbp", name: "PT Indofood CBP Sukses Makmur Tbk", category: "Makanan", description: "d", parent: "PT Indofood Sukses Makmur Tbk", sources: SRC, status: "published" });
    let k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.deepEqual(k.suggestions.map((x) => x.name), ["PT Indofood Sukses Makmur Tbk"], "Perencana mengusulkan induk usaha tanpa profil");

    assert.equal((await call(env, "/api/admin/kantor/queue", { method: "POST", body: { name: "X" } })).status, 401);
    assert.equal((await post(env, "/api/admin/kantor/queue", { name: "PT Indofood CBP Sukses Makmur Tbk" })).status, 409, "profil yang ada tidak diantrekan");
    assert.equal((await post(env, "/api/admin/kantor/queue", { name: "PT Indofood Sukses Makmur Tbk" })).status, 200);
    assert.equal((await post(env, "/api/admin/kantor/queue", { name: "pt indofood sukses makmur tbk" })).status, 409, "duplikat");
    await post(env, "/api/admin/kantor/queue", { name: "Tidak Ada Sama Sekali" });
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.deepEqual(k.queue.map((x) => x.status), ["antre", "antre"]); assert.deepEqual(k.suggestions, [], "usulan hilang setelah diantrekan");

    // Periset harian 09.17 WIB: diatur 1 nama per hari (bawaan 2)
    assert.equal((await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data.settings.research_daily, 2);
    await post(env, "/api/admin/kantor/settings", { research_daily: 1 });
    const jt = []; await worker.scheduled({ scheduledTime: Date.parse("2026-12-15T02:17:00Z") }, env, { waitUntil: (p) => jt.push(p) }); await jt[0];
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.deepEqual(k.queue.map((x) => x.status).sort(), ["antre", "selesai"], "1 nama per hari");
    // Senin 02:17 UTC (09.17 WIB): sisa antrean dikerjakan
    const jobs = []; await worker.scheduled({ scheduledTime: Date.parse("2026-12-21T02:17:00Z") }, env, { waitUntil: (p) => jobs.push(p) }); await jobs[0];
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    const [fail2, ok1] = k.queue;
    assert.equal(ok1.status, "selesai"); assert.equal(ok1.id, "pt-indofood-sukses-makmur-tbk");
    assert.equal(fail2.status, "gagal"); assert.match(fail2.result, /Tidak ditemukan di Wikipedia/);
    const co = (await j(await call(env, "/api/admin/companies", { headers: bearer }))).data.find((x) => x.id === ok1.id);
    assert.equal(co.status, "draft");
    assert.deepEqual([co.name, co.parent], ["PT Indofood Sukses Makmur Tbk", "PT Grup Contoh"], "nama dari antrean, P.T. → PT");
    assert.equal(co.key_facts, "Didirikan pada 1990.\nBagian dari kelompok usaha PT Grup Contoh.", "fakta dilengkapi dari kolom bersumber, tahun tidak diulang");
    assert.deepEqual([co.brands, co.products], ["Indomie, Chitato", ""], "products kembar dikosongkan");
    assert.deepEqual(co.sources_list.map((s) => s.url), ["https://id.wikipedia.org/wiki/Indofood_Sukses_Makmur", "https://en.wikipedia.org/wiki/Indofood", "https://www.indofood.com/"], "Wikipedia bahasa Inggris jadi sumber kedua");
    const item = k.inbox.find((x) => x.id === ok1.id);
    assert.equal(item.by, "Periset");
    assert.ok(calls.some((c) => c.includes("Special:EntityData/Q123")));

    // Pemeriksa langsung mengecek draft Periset (tanpa menunggu jam berikutnya), termasuk format & kelengkapan
    const chk = item.check;
    assert.ok(chk, "sudah dicek pada putaran yang sama");
    assert.deepEqual(chk.issues, [], "fakta didukung sumber");
    assert.equal(chk.verdict, "perlu dicek", "tetapi ringkasan/kisah terlalu pendek");
    assert.ok(chk.format.some((x) => /Ringkasan terlalu pendek/.test(x)) && chk.format.some((x) => /Kisah perusahaan terlalu pendek/.test(x)));
    assert.ok(!chk.format.some((x) => /sumber/.test(x)), "3 sumber cukup"); assert.equal(chk.stale, false);
    const { formatIssues } = await import("../src/factcheck.js");
    assert.deepEqual(formatIssues("companies", { name: ": P.T.  Contoh Eksisting", sources: JSON.stringify(SRC), category: "", description: "x".repeat(120), story: "y".repeat(400) }),
      ["Nama memakai \"P.T.\"; tulis \"PT\".", "Nama diawali tanda baca.", "Nama mengandung kata yang bukan bagian nama perusahaan.", "Nama berisi spasi ganda.", "Hanya 1 sumber; usahakan minimal 2 sumber berbeda.", "Kategori kosong."]);

    // Artikel dengan klaim tak berdasar → "perlu dicek"; diedit → stale
    await post(env, "/api/admin/insights", { id: "bca-a", title: "BCA", body: "BCA berdiri pada 1957 dan didirikan oleh Liem pada 1960.", sources: "BCA | https://sumber.example/bca" });
    const r = (await j(await post(env, "/api/admin/kantor/check", { type: "insights", id: "bca-a" }))).data;
    assert.equal(r.verdict, "perlu dicek"); assert.deepEqual(r.numbers, ["1960"]); assert.equal(r.issues[0].reason, "tidak ada di bukti");
    assert.equal(r.sources_read, 1);
    await env.DB.prepare("UPDATE insights SET updated_at='2030-01-01 00:00:00' WHERE id='bca-a'").run();
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.inbox.find((x) => x.id === "bca-a").check.stale, true, "diedit setelah dicek");
    assert.equal(k.inbox.find((x) => x.id === "bca-a").by, "Manual");
    assert.equal((await post(env, "/api/admin/kantor/check", { type: "videos", id: "x" })).status, 400);
    assert.equal((await post(env, "/api/admin/kantor/research-next", {})).status, 200, "antrean kosong tetap ok");
  } finally { globalThis.fetch = realFetch; }
});

test("Kantor tahap 3: 5 meja, ide konten Perencana, naskah Shorts Penulis", async () => {
  const { deskStatus, AGENTS } = await import("../src/kantor.js");
  const { wikiTitle } = await import("../src/planner.js");
  // log lama (manajer/analis/youtube) masuk ke meja yang sekarang
  const now = Date.parse("2026-12-15T05:00:00Z");
  const d = deskStatus([{ at: "2026-12-15T04:30:00.000Z", agent: "youtube", text: "x" }, { at: "2026-12-10T00:00:00.000Z", agent: "analis", text: "y" }], now, { periset: 2 });
  assert.deepEqual(d.map((x) => [x.key, x.status]), [["perencana", "istirahat"], ["periset", "istirahat"], ["pemeriksa", "istirahat"], ["penulis", "istirahat"], ["sosmed", "kerja"]]);
  assert.deepEqual([d[0].week, d[1].tasks, d[4].label, AGENTS.manajer, AGENTS.youtube], [1, 2, "Posting", "Perencana", "Admin Sosmed"]);
  assert.equal(wikiTitle(JSON.stringify([{ url: "https://bca.co.id" }, { url: "https://id.wikipedia.org/wiki/Bank_Central_Asia" }])), "Bank_Central_Asia");

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => { throw new Error("fetch tak terduga " + u); }; // data Wikipedia diambil dari pantauan yang tersimpan
  let ideaReply = { ideas: [{ no: 2, title: "Bank yang bangkit setelah krisis", angle: "Cerita BCA berdiri 1957 dan bertahan." }] };
  let scriptReply = { title: "Rahasia BCA", hook: "Tahu nggak, BCA berdiri tahun 1957?", points: ["- BCA berdiri 1957.", "Kini melayani 40 juta nasabah."], closing: "Ikuti kisah lainnya.", onscreen: ["Berdiri 1957", "Bertahan"], caption: "Kisah BCA." };
  const AI = { run: async (m, input) => {
    const sys = input.messages[0].content;
    if (sys.includes("Perencana konten")) return { response: ideaReply };
    if (sys.includes("Penulis naskah")) return { response: scriptReply };
    return { response: "{}" };
  } };
  try {
    const env = createEnv({ AI });
    const src = JSON.stringify([{ title: "Wikipedia", url: "https://id.wikipedia.org/wiki/Bank_Central_Asia" }]);
    await post(env, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Perbankan", description: "Bank swasta.", story: "BCA berdiri 1957.", sources: src, parent: "Grup Djarum", status: "published" });
    await post(env, "/api/admin/companies", { id: "gojek", name: "Gojek", category: "Teknologi", description: "Aplikasi.", sources: SRC, status: "published" });
    await post(env, "/api/admin/videos", { id: "gojek-v", title: "Gojek", company: "Gojek", url: "https://www.youtube.com/watch?v=BBBBBBBBBBB", status: "published" });
    assert.equal((await call(env, "/api/admin/kantor/ideas", { method: "POST" })).status, 401);
    await post(env, "/api/admin/companies", { id: "lama", name: "Draft Ditolak", category: "X", description: "d", parent: "Induk Dari Arsip", status: "archived" });
    // pantauan Wikipedia (dikumpulkan cron tiap jam)
    const items = { "Bank Central Asia": { d7: 900, d30: 5000, base: 1000, at: "2026-12-14" }, "Gojek": { d7: 800, d30: 9000, base: 900, at: "2026-12-14" },
      "Draft Ditolak": { d7: 50, d30: 8000, base: 10, at: "2026-12-14" }, "Unilever Indonesia (perusahaan)": { d7: 1200, d30: 2000, base: 200, at: "2026-12-14" },
      "Grup Antre": { d7: 10, d30: 7000, base: 10, at: "2026-12-14" } };
    for (let i = 0; i < 30; i++) items[`Perusahaan Kecil ${i}`] = { d7: 1, d30: 10 + i, base: 1, at: "2026-12-14" };
    await env.MEDIA.put("_system/wiki-listed.json", JSON.stringify({ category: "Kategori:Perusahaan yang terdaftar di Bursa Efek Indonesia", items }));
    await env.MEDIA.put("_system/kantor-queue.json", JSON.stringify({ items: [{ name: "Grup Antre", status: "antre" }] }));

    const doc = (await j(await post(env, "/api/admin/kantor/ideas", {}))).data;
    const by = Object.fromEntries(doc.ideas.map((x) => [x.company, x]));
    assert.equal(doc.ideas.length, 5);
    assert.deepEqual([doc.ideas[0].company, doc.ideas[0].trend, doc.ideas[0].kind], ["Unilever Indonesia", "melonjak", "profil"], "lonjakan dulu");
    assert.match(doc.ideas[0].reason, /melonjak: 1\.200 kali dalam 7 hari, 6,0×.*Belum ada profil/);
    assert.deepEqual([by["PT Bank Central Asia Tbk"].kind, by["PT Bank Central Asia Tbk"].trend, by["PT Bank Central Asia Tbk"].company_id], ["video", "ramai", "bca"]);
    assert.match(by["PT Bank Central Asia Tbk"].reason, /5\.000 kali dalam 30 hari.*belum ada videonya/);
    assert.equal(by["PT Bank Central Asia Tbk"].title, "Bank yang bangkit setelah krisis", "judul AI tanpa angka karangan dipakai");
    assert.equal(by.Gojek, undefined, "sudah punya video → tidak dijadikan ide");
    assert.equal(by["Draft Ditolak"], undefined, "profil diarsipkan dilewati");
    assert.equal(by["Grup Antre"], undefined, "sudah antre di Periset");
    assert.equal(by["Grup Djarum"], undefined, "tidak ada lagi ide dari isi situs sendiri");
    assert.ok(!doc.ideas.some((x) => x.kind === "artikel"));
    assert.equal(doc.source.tracked, 35);

    // angka karangan di judul AI → judul bawaan
    ideaReply = { ideas: [{ no: 2, title: "BCA untung 99 triliun", angle: "x" }] };
    const doc2 = (await j(await post(env, "/api/admin/kantor/ideas", {}))).data;
    assert.equal(doc2.ideas.find((x) => x.company.includes("Central")).title, "Bank Central Asia: Awalnya Bukan Seperti Sekarang"); // judul bawaan bergiliran, bukan "Kisah X"

    // aksi ide
    const dj = doc2.ideas.find((x) => x.kind === "profil");
    assert.equal((await j(await post(env, "/api/admin/kantor/idea", { id: dj.id, action: "riset" }))).data.status, "dipakai");
    let k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.ok(k.queue.some((x) => x.name === "Unilever Indonesia"), "masuk antrean Periset");
    const gj = doc2.ideas.find((x) => x.kind === "profil" && x.id !== dj.id);
    assert.equal((await j(await post(env, "/api/admin/kantor/idea", { id: gj.id, action: "abaikan" }))).data.status, "diabaikan");
    assert.equal((await post(env, "/api/admin/kantor/idea", { id: "tidak-ada", action: "abaikan" })).status, 404);
    assert.equal((await post(env, "/api/admin/kantor/idea", { id: gj.id, action: "hapus" })).status, 400);

    // naskah: angka yang tidak ada di profil ditandai; ide jadi "dipakai"
    const bi = doc2.ideas.find((x) => x.kind === "video");
    const r = await post(env, "/api/admin/kantor/script", { company: "bca", angle: "Bertahan sejak 1957", idea: bi.id });
    assert.equal(r.status, 201);
    const sc = (await j(r)).data;
    assert.deepEqual(sc.points, ["BCA berdiri 1957.", "Kini melayani 40 juta nasabah."], "tanda '-' dibuang");
    assert.deepEqual(sc.unverified, ["40"]);
    assert.ok(sc.words > 10); assert.match(sc.eleven, /seribu sembilan ratus lima puluh tujuh/);
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.scripts[0].id, sc.id);
    assert.deepEqual([k.ideas.ideas.find((x) => x.id === bi.id).status, k.ideas.ideas.find((x) => x.id === bi.id).script], ["dipakai", sc.id]);
    assert.deepEqual(k.desks.map((x) => x.status), ["kerja", "istirahat", "istirahat", "kerja", "istirahat"]);
    assert.equal((await post(env, "/api/admin/kantor/script", { company: "tidak-ada" })).status, 400);
    scriptReply = { title: "x", hook: "", points: [] };
    assert.equal((await post(env, "/api/admin/kantor/script", { company: "bca" })).status, 502);
    assert.equal((await post(createEnv(), "/api/admin/kantor/script", { company: "bca" })).status, 503);
    assert.equal((await j(await post(env, "/api/admin/kantor/check-next", {}))).ok, true);
  } finally { globalThis.fetch = realFetch; }
});

test("Kantor: laporan mingguan ke WhatsApp lewat CallMeBot (secret tidak bocor)", async () => {
  const worker = (await import("../worker.js")).default;
  const realFetch = globalThis.fetch;
  const sent = [];
  let reply = new Response("Message queued. You will receive it in a few seconds.");
  globalThis.fetch = async (u) => {
    u = String(u);
    if (u.startsWith("https://api.callmebot.com/whatsapp.php")) { sent.push(new URL(u)); return reply.clone(); }
    if (u.startsWith("https://www.youtube.com/")) return new Response("<feed></feed>");
    throw new Error("fetch tak terduga " + u);
  };
  try {
    const off = createEnv();
    let k = (await j(await call(off, "/api/admin/kantor", { headers: bearer }))).data;
    assert.deepEqual(k.wa, { configured: false, last: null });
    assert.equal((await post(off, "/api/admin/kantor/whatsapp", { test: true })).status, 400);
    assert.equal((await call(off, "/api/admin/kantor/whatsapp", { method: "POST", body: { test: true } })).status, 401);

    const env = createEnv({ WA_PHONE: "+62 812-0000-1111", WA_APIKEY: "123456", SITE_URL: "https://contoh.example" });
    assert.equal((await post(env, "/api/admin/kantor/whatsapp", {})).status, 409, "belum ada laporan");
    const t = await post(env, "/api/admin/kantor/whatsapp", { test: true });
    assert.equal(t.status, 200);
    assert.deepEqual([sent[0].searchParams.get("phone"), sent[0].searchParams.get("apikey")], ["+6281200001111", "123456"]);
    assert.match(sent[0].searchParams.get("text"), /Kantor AI OnivLa/);

    // cron Senin 08.17 WIB: laporan → ide → WhatsApp
    await post(env, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Perbankan", description: "d", sources: SRC, status: "published" });
    const snapItems = { "Bank Central Asia": { d7: 900, d30: 5000, base: 1000, at: "2026-12-13" } };
    for (let i = 0; i < 30; i++) snapItems[`Perusahaan Kecil ${i}`] = { d7: 1, d30: 10 + i, base: 1, at: "2026-12-13" };
    await env.MEDIA.put("_system/wiki-listed.json", JSON.stringify({ category: "Kategori:Perusahaan yang tercatat di Bursa Efek Indonesia", items: snapItems }));
    const jobs = []; await worker.scheduled({ scheduledTime: Date.parse("2026-12-14T01:17:00Z") }, env, { waitUntil: (p) => jobs.push(p) }); await jobs[0];
    const msg = sent.at(-1).searchParams.get("text");
    assert.match(msg, /\*Laporan mingguan OnivLa\*/);
    assert.match(msg, /Terbit: 1 profil, 0 video, 0 artikel/);
    assert.match(msg, /Ide konten baru: 5 \(PT Bank Central Asia Tbk, /);
    assert.match(msg, /\*Saran Giman\*\n1\. /);
    assert.match(msg, /Buka Kantor AI: https:\/\/contoh\.example\/admin/);
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.wa.configured, true); assert.equal(k.wa.last.ok, true);
    assert.ok(k.log.some((e) => /dikirim ke WhatsApp/.test(e.text)));

    // gagal: pesan galat tanpa nomor/kunci
    reply = new Response("<p>APIKey is invalid for phone +6281200001111 key 123456</p>", { status: 203 });
    const bad = await post(env, "/api/admin/kantor/whatsapp", {});
    assert.equal(bad.status, 502);
    const err = (await j(bad)).error;
    assert.match(err, /invalid/); assert.doesNotMatch(err, /6281200001111|123456/);
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.wa.last.ok, false); assert.doesNotMatch(JSON.stringify(k.wa), /123456/);
    // tanpa secret: cron tidak mencoba kirim
    const n = sent.length;
    const jobs2 = []; await worker.scheduled({ scheduledTime: Date.parse("2026-12-14T01:17:00Z") }, off, { waitUntil: (p) => jobs2.push(p) }); await jobs2[0];
    assert.equal(sent.length, n);
  } finally { globalThis.fetch = realFetch; }
});

test("Riset otomatis: Giman mengisi antrean Periset tiap Senin (induk usaha + BEI ramai dibaca), bisa dimatikan", async () => {
  const worker = (await import("../worker.js")).default;
  const realFetch = globalThis.fetch;
  const wikiCalls = [];
  globalThis.fetch = async (u) => {
    u = String(u);
    if (u.startsWith("https://id.wikipedia.org/w/api.php") && u.includes("generator=categorymembers")) {
      const url = new URL(u); if (url.searchParams.get("pvipdays") === "60") return Response.json({ query: { pages: [] } }); // pantauan per jam
      wikiCalls.push(url);
      if (url.searchParams.get("gcmtitle") !== "Kategori:Perusahaan yang tercatat di Bursa Efek Indonesia") return Response.json({ query: { pages: [] } });
      if (!url.searchParams.get("gcmcontinue")) return Response.json({ continue: { gcmcontinue: "page|X", continue: "gcmcontinue||" }, query: { pages: [
        { title: "Bank Central Asia", pageviews: { "2026-12-01": 900, "2026-12-02": null } },
        { title: "Bank Mandiri", pageviews: { "2026-12-01": 500, "2026-12-02": 300 } },
        { title: "Ditolak Lama", pageviews: { "2026-12-01": 5000 } }] } });
      return Response.json({ query: { pages: [{ title: "Telkom Indonesia", pageviews: { "2026-12-01": 600 } }, { title: "Sepi", pageviews: {} }] } });
    }
    if (u.startsWith("https://www.youtube.com/")) return new Response("<feed></feed>");
    throw new Error("fetch tak terduga " + u);
  };
  try {
    const env = createEnv({ WA_PHONE: "+62811", WA_APIKEY: "k" });
    const wiki = JSON.stringify([{ title: "Wikipedia", url: "https://id.wikipedia.org/wiki/Bank_Central_Asia" }]);
    await post(env, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Perbankan", description: "d", sources: wiki, parent: "PT Dwimuria Investama Andalan", status: "published" });
    await post(env, "/api/admin/companies", { id: "dl", name: "PT Ditolak Lama Tbk", category: "X", description: "d", parent: "Grup Arsip", status: "archived" });
    const snapItems = {}; for (let i = 0; i < 30; i++) snapItems[`Perusahaan Kecil ${i}`] = { d7: 1, d30: 10 + i, base: 1, at: "2026-12-13" };
    await env.MEDIA.put("_system/wiki-listed.json", JSON.stringify({ category: "Kategori:Perusahaan yang tercatat di Bursa Efek Indonesia", items: snapItems }));
    let k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.settings.auto_research, true, "menyala bawaan");

    // Senin 08.17 WIB: 1 induk usaha + 1 perusahaan BEI teramai yang belum punya profil
    const sent = [];
    const f0 = globalThis.fetch;
    globalThis.fetch = async (u) => { if (String(u).startsWith("https://api.callmebot.com/")) { sent.push(new URL(String(u))); return new Response("Message queued"); } return f0(u); };
    const jobs = []; await worker.scheduled({ scheduledTime: Date.parse("2026-12-14T01:17:00Z") }, env, { waitUntil: (p) => jobs.push(p) }); await jobs[0];
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.deepEqual(k.queue.map((x) => [x.name, x.status]).reverse(), [["PT Dwimuria Investama Andalan", "antre"], ["Bank Mandiri", "antre"]],
      "BCA (sudah ada via Wikipedia) dan Ditolak Lama (diarsipkan) dilewati; Grup Arsip dari profil arsip tidak diusulkan");
    assert.match(k.settings.last_auto.added[1].reason, /dibaca 800 kali di Wikipedia/);
    assert.ok(k.log.some((e) => e.agent === "perencana" && /Menambahkan ke antrean Periset: PT Dwimuria/.test(e.text)));
    assert.equal(wikiCalls.length, 2, "mengikuti continue");
    assert.match(sent.at(-1).searchParams.get("text"), /Riset otomatis hari ini: PT Dwimuria Investama Andalan, Bank Mandiri/);

    // pratinjau: calon saja, antrean tidak berubah
    const pv = (await j(await post(env, "/api/admin/kantor/auto-queue", { preview: true }))).data;
    assert.deepEqual(pv.candidates.map((x) => x.name), ["Telkom Indonesia"]);
    assert.deepEqual([pv.wikipedia.members, pv.wikipedia.with_views, pv.wikipedia.category], [5, 4, "Kategori:Perusahaan yang tercatat di Bursa Efek Indonesia"]);
    assert.equal((await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data.queue.length, 2);
    // tombol "Isi antrean sekarang": berikutnya Telkom (Mandiri sudah di antrean)
    const now = (await j(await post(env, "/api/admin/kantor/auto-queue", {}))).data;
    assert.deepEqual(now.map((x) => x.name), ["Telkom Indonesia"]);

    // dimatikan → cron tidak menambah
    assert.equal((await j(await post(env, "/api/admin/kantor/settings", { auto_research: false }))).data.auto_research, false);
    const before = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data.queue.length;
    const jobs2 = []; await worker.scheduled({ scheduledTime: Date.parse("2026-12-21T01:17:00Z") }, env, { waitUntil: (p) => jobs2.push(p) }); await jobs2[0];
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.queue.length, before); assert.equal(k.settings.auto_research, false);
    assert.equal((await call(env, "/api/admin/kantor/settings", { method: "POST", body: { auto_research: true } })).status, 401);
  } finally { globalThis.fetch = realFetch; }
});

test("Riset otomatis: kategori Wikipedia kosong → ambil kategori dari halaman perusahaan yang sudah ada; galat dilaporkan", async () => {
  const { trendingCompanies } = await import("../src/planner.js");
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (u) => {
      const url = new URL(String(u));
      if (url.searchParams.get("prop") === "categories") {
        assert.equal(url.searchParams.get("titles"), "Bank_Central_Asia|Astra_International");
        return Response.json({ query: { pages: [{ title: "Bank Central Asia", categories: [{ title: "Kategori:Bank di Indonesia" }, { title: "Kategori:Perusahaan yang terdaftar di Bursa Efek Indonesia" }] }] } });
      }
      if (url.searchParams.get("list") === "search") return Response.json({ query: { search: [] } });
      if (url.searchParams.get("gcmtitle") === "Kategori:Perusahaan yang terdaftar di Bursa Efek Indonesia") return Response.json({ query: { pages: [{ title: "Unilever Indonesia", pageviews: { a: 70 } }] } });
      return Response.json({ batchcomplete: true });
    };
    const diag = {};
    assert.deepEqual(await trendingCompanies(Date.now(), { diag, seeds: ["Bank_Central_Asia", "Astra_International"] }), [{ title: "Unilever Indonesia", views: 70 }]);
    assert.deepEqual(diag.categories_seen, ["Kategori:Bank di Indonesia", "Kategori:Perusahaan yang terdaftar di Bursa Efek Indonesia"]);
    assert.deepEqual([diag.category, diag.members], ["Kategori:Perusahaan yang terdaftar di Bursa Efek Indonesia", 1]);
    globalThis.fetch = async () => new Response("x", { status: 429 });
    const d2 = {};
    assert.deepEqual(await trendingCompanies(Date.now(), { diag: d2 }), []);
    assert.match(d2.error, /HTTP 429/);
  } finally { globalThis.fetch = realFetch; }
});

test("Evaluasi: nama tanpa tanda baca di depan, deskripsi video kosong diisi dari YouTube, ide profil basi", async () => {
  const realFetch = globalThis.fetch;
  const page = `<html><head><title>JC&C</title></head><body>${"<p>Jardine Cycle & Carriage adalah perusahaan investasi Singapura.</p>".repeat(8)}</body></html>`;
  const CH = "UC" + "e".repeat(22);
  const feed = `<feed><entry><yt:videoId>CCCCCCCCCCC</yt:videoId><title>Astra</title><link rel="alternate" href="https://www.youtube.com/shorts/CCCCCCCCCCC"/><published>2026-12-01T10:00:00+00:00</published><media:group><media:description>Kisah Astra dari 1957.</media:description></media:group></entry>
    <entry><yt:videoId>DDDDDDDDDDD</yt:videoId><title>BCA</title><link rel="alternate" href="https://www.youtube.com/shorts/DDDDDDDDDDD"/><published>2026-12-02T10:00:00+00:00</published><media:group><media:description>Deskripsi baru.</media:description></media:group></entry></feed>`;
  globalThis.fetch = async (u) => {
    u = String(u);
    if (u === "https://jcc.example/") return new Response(page, { headers: { "content-type": "text/html" } });
    if (u.startsWith("https://www.youtube.com/feeds/")) return new Response(feed);
    throw new Error("fetch tak terduga " + u);
  };
  const AI = { run: async () => ({ response: { name: ": Jardine Cycle & Carriage Limited", category: "Investasi", description: "Perusahaan investasi Singapura." } }) };
  try {
    const env = createEnv({ AI, YT_CHANNEL_ID: CH, YT_AUTO_ARTICLE: "0" });
    const r = await post(env, "/api/admin/agents/research", { name: "Jardine Cycle & Carriage", urls: ["https://jcc.example/"] });
    assert.equal(r.status, 201);
    assert.equal((await j(r)).data.name, "Jardine Cycle & Carriage Limited");

    await post(env, "/api/admin/videos", { id: "astra-v", title: "Astra", url: "https://www.youtube.com/shorts/CCCCCCCCCCC", description: "", status: "published" });
    await post(env, "/api/admin/videos", { id: "bca-v", title: "BCA", url: "https://www.youtube.com/shorts/DDDDDDDDDDD", description: "Ditulis manual.", status: "published" });
    const s = (await j(await post(env, "/api/admin/youtube/sync", {}))).data;
    assert.deepEqual(s.described, ["astra-v"]);
    const vids = (await j(await call(env, "/api/admin/videos", { headers: bearer }))).data;
    assert.equal(vids.find((v) => v.id === "astra-v").description, "Kisah Astra dari 1957.");
    assert.equal(vids.find((v) => v.id === "bca-v").description, "Ditulis manual.", "tidak menimpa");

    await env.MEDIA.put("_system/kantor-ideas.json", JSON.stringify({ at: new Date().toISOString(), ideas: [{ id: "1", kind: "profil", company: "Jardine Cycle & Carriage", status: "baru" }, { id: "2", kind: "profil", company: "Grup Lain", status: "baru" }] }));
    const k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.deepEqual(k.ideas.ideas.map((x) => x.status), ["sudah ada", "baru"]);
    assert.equal(k.desks[0].tasks, 1);
  } finally { globalThis.fetch = realFetch; }
});

test("Cadangan database ke R2 (manual + bulanan) dan verifikasi Google Search Console", async () => {
  const worker = (await import("../worker.js")).default;
  const env = createEnv();
  const before = (await j(await call(env, "/api/companies"))).data.length;
  assert.equal((await call(env, "/api/admin/backup")).status, 401, "tanpa login ditolak");
  assert.deepEqual((await j(await call(env, "/api/admin/backup", { headers: bearer }))).data.items, []);
  const made = await j(await post(env, "/api/admin/backup", {}));
  assert.ok(made.ok && /^db-[0-9-]+\.json$/.test(made.data.name));
  assert.ok("companies" in made.data.counts && "videos" in made.data.counts && !("auth_attempts" in made.data.counts));
  const file = await call(env, "/api/admin/backup/file?name=" + made.data.name, { headers: bearer });
  assert.equal(file.status, 200);
  const dump = await file.json();
  assert.equal(dump.tables.companies.rows.length, made.data.counts.companies);
  assert.match(dump.tables.companies.schema, /CREATE TABLE/);
  assert.equal((await call(env, "/api/admin/backup/file?name=" + made.data.name)).status, 401);
  assert.equal((await call(env, "/api/admin/backup/file?name=../kantor-log.json", { headers: bearer })).status, 400);
  assert.equal((await call(env, "/media/_system/backups/" + made.data.name)).status, 400, "tidak bisa dibuka publik");
  assert.equal((await j(await call(env, "/api/companies"))).data.length, before, "data tidak berubah");

  // Bulanan: tanggal 1, 02.17 UTC → cadangan otomatis; jam lain tidak.
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("<feed></feed>");
  try {
    const env2 = createEnv(); const jobs = [];
    await worker.scheduled({ scheduledTime: Date.UTC(2027, 0, 1, 3, 17) }, env2, { waitUntil: (p) => jobs.push(p) }); await jobs.at(-1);
    assert.equal((await j(await call(env2, "/api/admin/backup", { headers: bearer }))).data.items.length, 0);
    await worker.scheduled({ scheduledTime: Date.UTC(2027, 0, 1, 2, 17) }, env2, { waitUntil: (p) => jobs.push(p) }); await jobs.at(-1);
    const items = (await j(await call(env2, "/api/admin/backup", { headers: bearer }))).data.items;
    assert.equal(items.length, 1); assert.equal(items[0].trigger, "cron");
  } finally { globalThis.fetch = realFetch; }

  // Search Console: file verifikasi hanya tersedia setelah disimpan admin.
  assert.equal((await call(env, "/google1234abcd5678ef90.html")).status, 404);
  assert.equal((await post(env, "/api/admin/site", { google: "bukan kode" })).status, 400);
  const s = await j(await post(env, "/api/admin/site", { google: "https://x/Google1234abcd5678ef90.html" }));
  assert.equal(s.data.google_file, "google1234abcd5678ef90.html");
  const v = await call(env, "/google1234abcd5678ef90.html");
  assert.equal(v.status, 200); assert.equal(await v.text(), "google-site-verification: google1234abcd5678ef90.html");
  assert.equal((await call(env, "/googleffffffffffffffff.html")).status, 404, "kode lain tidak dijawab");
  assert.match(await (await call(env, "/robots.txt")).text(), /Sitemap: .*\/sitemap\.xml/);
});

test("Ide ramai & melonjak: pantauan Wikipedia bertahap tiap jam (lanjut dari posisi terakhir)", async () => {
  const { viewStats, refreshWikiSnapshot, SNAP_KEY } = await import("../src/planner.js");
  // 35 hari: 28 hari pertama 10/hari, 7 hari terakhir 100/hari; hari ini belum ada (null)
  const pv = {}; for (let i = 0; i < 35; i++) pv[`2026-11-${String(i + 1).padStart(2, "0")}`] = i < 28 ? 10 : 100;
  pv["2026-12-31"] = null;
  assert.deepEqual(viewStats(pv), { d7: 700, d30: 23 * 10 + 700, base: 70 });
  assert.deepEqual(viewStats({ a: 5 }), { d7: 5, d30: 5, base: 0 }, "riwayat pendek → tanpa pembanding");

  const realFetch = globalThis.fetch; const calls = [];
  globalThis.fetch = async (u) => {
    const url = new URL(String(u)); calls.push(url);
    if (url.searchParams.get("pvipdays") === "30") return Response.json({ query: { pages: [{ title: "A", pageviews: { x: 1 } }] } }); // penemuan kategori
    const c = url.searchParams.get("gcmcontinue");
    if (!c) return Response.json({ continue: { gcmcontinue: "p2", continue: "gcmcontinue||" }, query: { pages: [{ title: "Astra International", pageviews: pv }] } });
    if (c === "p2") return Response.json({ continue: { gcmcontinue: "p3", continue: "gcmcontinue||" }, query: { pages: [{ title: "Bank Mandiri", pageviews: { a: 3 } }] } });
    return Response.json({ query: { pages: [{ title: "Telkom Indonesia", pageviews: { a: 4 } }, { title: "Tanpa Data" }] } });
  };
  try {
    const env = createEnv();
    let s = await refreshWikiSnapshot(env, { now: Date.parse("2026-12-15T05:17:00Z") });
    assert.equal(s.category, "Kategori:Perusahaan yang tercatat di Bursa Efek Indonesia");
    assert.deepEqual(Object.keys(s.items), ["Astra International", "Bank Mandiri"]);
    assert.deepEqual(s.cont, { gcmcontinue: "p3", continue: "gcmcontinue||" }); assert.equal(s.pass || 0, 0);
    s = await refreshWikiSnapshot(env, { now: Date.parse("2026-12-15T06:17:00Z") });
    assert.deepEqual([Object.keys(s.items).length, s.cont, s.pass], [3, null, 1], "satu putaran selesai, mulai lagi dari awal jam berikutnya");
    assert.equal(calls.filter((u) => u.searchParams.get("pvipdays") === "30").length, 1, "kategori dicari sekali saja");
    // data lebih dari 21 hari dibuang; galat dicatat tanpa menghapus data
    globalThis.fetch = async () => new Response("x", { status: 503 });
    s = await refreshWikiSnapshot(env, { now: Date.parse("2027-01-20T05:17:00Z") });
    assert.match(s.error, /HTTP 503/);
    assert.equal(Object.keys(JSON.parse(await new Response((await env.MEDIA.get(SNAP_KEY)).body).text()).items).length, 3);
  } finally { globalThis.fetch = realFetch; }
});

test("Bagong otomatis: naskah tiap hari 08.17 WIB (ide berprofil dulu, lalu profil terbit tanpa video); jumlah per hari; bisa dimatikan", async () => {
  const worker = (await import("../worker.js")).default;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => { if (String(u).startsWith("https://www.youtube.com/")) return new Response("<feed></feed>"); return Response.json({ query: { pages: [] } }); };
  const written = [];
  const AI = { run: async (m, input) => {
    const sys = input.messages[0].content;
    if (sys.includes("Penulis naskah")) { const name = /Perusahaan:\n(.+)/.exec(input.messages[1].content)[1]; if (!input.messages[1].content.startsWith("PERBAIKI")) written.push(name); const long = "kalimat panjang yang enak dibacakan narator dengan tenang ".repeat(2); return { response: { title: `Kisah ${name}`, hook: "Tahu nggak?", points: [long, "Lalu " + long, "Kini " + long], closing: "Ikuti.", onscreen: [], caption: "" } }; }
    if (sys.includes("Perencana konten")) return { response: { ideas: [] } };
    return { response: { issues: [] } };
  } };
  try {
    const env = createEnv({ AI, WA_PHONE: "+62811", WA_APIKEY: "k" });
    const sent = []; const f0 = globalThis.fetch;
    globalThis.fetch = async (u) => { if (String(u).startsWith("https://api.callmebot.com/")) { sent.push(new URL(String(u))); return new Response("Message queued"); } return f0(u); };
    for (const [id, name] of [["astra", "PT Astra International Tbk"], ["alfa", "PT Sumber Alfaria Trijaya Tbk"], ["bca", "PT Bank Central Asia Tbk"], ["jcc", "Jardine Cycle & Carriage Limited"]])
      await post(env, "/api/admin/companies", { id, name, category: "X", description: "d", sources: SRC, status: "published" });
    await post(env, "/api/admin/videos", { id: "astra-v", title: "ASTRA — dari satu langkah", company: "PT Astra International Tbk", url: "https://www.youtube.com/watch?v=AAAAAAAAAAA", status: "published", published_at: "2026-11-01" });
    const items = { "Sumber Alfaria Trijaya": { d7: 500, d30: 3000, base: 400, at: "2026-12-20" }, "Jardine Cycle & Carriage": { d7: 50, d30: 900, base: 40, at: "2026-12-20" }, "Astra International": { d7: 900, d30: 9000, base: 900, at: "2026-12-20" } };
    for (let i = 0; i < 30; i++) items[`Kecil ${i}`] = { d7: 1, d30: 5, base: 1, at: "2026-12-20" };
    await env.MEDIA.put("_system/wiki-listed.json", JSON.stringify({ category: "K", items }));

    assert.equal((await post(env, "/api/admin/kantor/settings", { scripts_daily: 2 })).status, 200);
    const jobs = []; await worker.scheduled({ scheduledTime: Date.parse("2026-12-21T01:17:00Z") }, env, { waitUntil: (p) => jobs.push(p) }); await jobs[0];
    assert.deepEqual(written, ["PT Sumber Alfaria Trijaya Tbk", "Jardine Cycle & Carriage Limited"], "ide yang profilnya terbit; Astra sudah punya video");
    let k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.scripts.length, 2);
    assert.equal(k.ideas.ideas.find((x) => x.company === "PT Sumber Alfaria Trijaya Tbk").status, "dipakai");
    assert.deepEqual(k.settings.last_scripts.items.map((x) => x.why), ["ide ramai", "ide ramai"]);
    assert.match(sent.at(-1).searchParams.get("text"), /Naskah siap dari Bagong: Kisah PT Sumber Alfaria Trijaya Tbk; Kisah Jardine/);

    // tombol manual: tidak menulis ulang perusahaan yang sudah punya naskah
    const r = (await j(await post(env, "/api/admin/kantor/auto-scripts", {}))).data;
    assert.deepEqual(r.map((x) => [x.company, x.why]), [["PT Bank Central Asia Tbk", "profil tanpa video"], ["PT Astra International Tbk", "sudut baru: masa paling sulit atau keputusan paling berisiko yang tertulis di sumber, dan akibatnya"]],
      "cadangan: profil terbit tanpa video & naskah; lalu sudut baru untuk perusahaan yang sudah punya video (yang naskahnya belum jadi video ditunggu)");
    assert.equal(written.filter((x) => x === "PT Astra International Tbk").length, 1);
    // hari biasa (Selasa) juga menulis; jam lain tidak
    await post(env, "/api/admin/kantor/settings", { scripts_daily: 1 });
    await post(env, "/api/admin/companies", { id: "gojek", name: "PT GoTo Gojek Tokopedia Tbk", category: "X", description: "d", sources: SRC, status: "published" });
    await worker.scheduled({ scheduledTime: Date.parse("2026-12-22T05:17:00Z") }, env, { waitUntil: (p) => jobs.push(p) }); await jobs.at(-1);
    assert.ok(!written.includes("PT GoTo Gojek Tokopedia Tbk"), "bukan jam 08.17 WIB");
    await worker.scheduled({ scheduledTime: Date.parse("2026-12-22T01:17:00Z") }, env, { waitUntil: (p) => jobs.push(p) }); await jobs.at(-1);
    assert.equal(written.at(-1), "PT GoTo Gojek Tokopedia Tbk", "Selasa 08.17 WIB: 1 naskah");
    // dimatikan → cron tidak menulis
    await post(env, "/api/admin/kantor/settings", { auto_scripts: false });
    const n = written.length;
    await worker.scheduled({ scheduledTime: Date.parse("2026-12-28T01:17:00Z") }, env, { waitUntil: (p) => jobs.push(p) }); await jobs.at(-1);
    assert.equal(written.length, n);
    assert.equal((await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data.settings.auto_scripts, false);
  } finally { globalThis.fetch = realFetch; }
});

test("Bagong: naskah terlalu pendek / judul bahasa Inggris → ditulis ulang", async () => {
  const replies = [
    { title: "Why BCA Sukses?", hook: "Apa rahasianya?", points: ["Didirikan 1957", "Bank swasta"], closing: "Tonton lainnya!" },
    { title: "Kisah Bank yang Bertahan", hook: "Bank ini berdiri sejak 1957.", points: ["", "Lalu ", "Kini ", "Sampai sekarang "].map((p) => p + "BCA berdiri pada 1957 sebagai bank swasta dan terus tumbuh melayani nasabah di seluruh Indonesia."), closing: "Ikuti kisah perusahaan lainnya." }];
  const prompts = [];
  const AI = { run: async (m, input) => { prompts.push(input.messages[1].content); return { response: replies[Math.min(prompts.length - 1, 1)] }; } };
  const env = createEnv({ AI });
  await post(env, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Bank", description: "Bank swasta.", story: "BCA berdiri 1957.", sources: SRC, status: "published" });
  const sc = (await j(await post(env, "/api/admin/kantor/script", { company: "bca" }))).data;
  assert.equal(prompts.filter((p) => /DITOLAK/.test(p)).length, 1); assert.match(prompts[1], /DITOLAK: hanya \d+ kata; judulnya memakai bahasa Inggris/);
  assert.equal(sc.title, "Kisah Bank yang Bertahan"); assert.ok(sc.words >= 48 && sc.words <= 75, `${sc.words} kata`); assert.equal(sc.short, false);
  // AI tetap gagal → judul Inggris diganti, naskah ditandai pendek
  const env2 = createEnv({ AI: { run: async () => ({ response: replies[0] }) } });
  await post(env2, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Bank", description: "Bank swasta.", story: "BCA berdiri 1957.", sources: SRC, status: "published" });
  const s2 = (await j(await post(env2, "/api/admin/kantor/script", { company: "bca" }))).data;
  assert.deepEqual([s2.title, s2.short], ["Kisah PT Bank Central Asia Tbk", true]);
});

test("Narasi ElevenLabs: angka, persen, singkatan, simbol ditulis seperti diucapkan", async () => {
  const { terbilang, speakable, elevenNarration } = await import("../src/narration.js");
  assert.deepEqual([0, 11, 19, 100, 115, 1000, 1899, 1957, 2024, 1763, 50000, 1200000].map(terbilang),
    ["nol", "sebelas", "sembilan belas", "seratus", "seratus lima belas", "seribu", "seribu delapan ratus sembilan puluh sembilan", "seribu sembilan ratus lima puluh tujuh",
      "dua ribu dua puluh empat", "seribu tujuh ratus enam puluh tiga", "lima puluh ribu", "satu juta dua ratus ribu"]);
  assert.equal(speakable("PT Bank Central Asia Tbk berdiri 1957 🚀"), "pe te Bank Central Asia te be ka berdiri seribu sembilan ratus lima puluh tujuh");
  assert.equal(speakable("Memegang 50,1% saham Astra & kode INDF."), "Memegang lima puluh koma satu persen saham Astra dan kode i en de ef.");
  assert.equal(speakable("Laba Rp 2,5 triliun menurut OJK, BUMN"), "Laba dua koma lima triliun rupiah menurut o je ka, BUMN");
  assert.equal(speakable("Tonton di OnivLa dan TikTok"), "Tonton di OnivLa dan TikTok", "nama tidak dieja");
  assert.equal(elevenNarration({ hook: "Tahu nggak?", points: ["Berdiri 1990", "Ekspor ke Asia."], closing: "Ikuti kisah lainnya!" }),
    "Tahu nggak?\n\nBerdiri seribu sembilan ratus sembilan puluh.\n\nEkspor ke Asia.\n\nIkuti kisah lainnya!");
  // naskah lama (tanpa kolom eleven) tetap mendapat narasi di admin
  const env = createEnv();
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([{ id: "n-1", at: new Date().toISOString(), company: "X", title: "T", hook: "Sejak 1899.", points: ["A."], closing: "B.", onscreen: [], caption: "", words: 4, unverified: [] }]));
  const k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
  assert.equal(k.scripts[0].eleven, "Sejak seribu delapan ratus sembilan puluh sembilan.\n\nA.\n\nB.");
});

test("Audio narasi ElevenLabs: kunci rahasia tidak bocor, kuota bulanan, audio pribadi, otomatis setelah naskah Bagong", async () => {
  const realFetch = globalThis.fetch; const tts = [];
  let reply = () => new Response(new Uint8Array(5000).fill(7), { headers: { "content-type": "audio/mpeg" } });
  globalThis.fetch = async (u, init = {}) => {
    u = String(u);
    if (u.startsWith("https://api.elevenlabs.io/v1/text-to-speech/")) { tts.push({ u, init, body: JSON.parse(init.body) }); return reply(); }
    if (u.startsWith("https://www.youtube.com/")) return new Response("<feed></feed>");
    return Response.json({ query: { pages: [] } });
  };
  const long = "kalimat panjang yang enak dibacakan narator dengan tenang ".repeat(5);
  const AI = { run: async (m, input) => input.messages[0].content.includes("Penulis naskah")
    ? { response: { title: "Kisah BCA", hook: "Berdiri 1957.", points: [long, long, long], closing: "Ikuti.", onscreen: [], caption: "" } } : { response: { ideas: [], issues: [] } } };
  try {
    const off = createEnv({ AI });
    await post(off, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Bank", description: "d", sources: SRC, status: "published" });
    const sc = (await j(await post(off, "/api/admin/kantor/script", { company: "bca" }))).data;
    assert.match((await j(await post(off, "/api/admin/kantor/audio", { id: sc.id }))).error, /ELEVENLABS_API_KEY/);
    assert.equal((await j(await call(off, "/api/admin/kantor", { headers: bearer }))).data.tts.configured, false);

    const env = createEnv({ AI, ELEVENLABS_API_KEY: "sk_rahasia_123" });
    await post(env, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Bank", description: "d", sources: SRC, status: "published" });
    const s1 = (await j(await post(env, "/api/admin/kantor/script", { company: "bca" }))).data;
    assert.match((await j(await post(env, "/api/admin/kantor/audio", { id: s1.id }))).error, /Pilih suara/);
    assert.equal((await post(env, "/api/admin/kantor/tts", { voice_id: "ada spasi!" })).status, 400);
    assert.equal((await call(env, "/api/admin/kantor/tts", { method: "POST", body: { voice_id: "x" } })).status, 401);
    const st = (await j(await post(env, "/api/admin/kantor/tts", { voice_id: "21m00Tcm4TlvDq8ikWAM", monthly_limit: 9000 }))).data;
    assert.deepEqual([st.configured, st.voice_id, st.used, st.auto_audio], [true, "21m00Tcm4TlvDq8ikWAM", 0, true]);
    assert.ok(!JSON.stringify(st).includes("sk_rahasia"));

    const a = (await j(await post(env, "/api/admin/kantor/audio", { id: s1.id }))).data;
    assert.equal(tts.length, 1);
    assert.match(tts[0].u, /text-to-speech\/21m00Tcm4TlvDq8ikWAM\/with-timestamps\?output_format=mp3_44100_128/);
    assert.equal(tts[0].init.headers["xi-api-key"], "sk_rahasia_123");
    assert.equal(tts[0].body.model_id, "eleven_multilingual_v2");
    assert.match(tts[0].body.text, /^Berdiri seribu sembilan ratus lima puluh tujuh\./, "teks narasi yang mudah diucapkan");
    assert.equal(a.chars, tts[0].body.text.length);
    const play = await call(env, `/api/admin/kantor/audio?id=${s1.id}`, { headers: bearer });
    assert.deepEqual([play.status, play.headers.get("content-type"), (await play.arrayBuffer()).byteLength], [200, "audio/mpeg", 5000]);
    assert.equal((await call(env, `/api/admin/kantor/audio?id=${s1.id}`)).status, 401, "hanya admin");
    assert.equal((await call(env, `/media/_system/audio/${s1.id}.mp3`)).status, 400, "tidak bisa dibuka publik");
    let k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.scripts[0].audio.chars, a.chars); assert.equal(k.tts.used, a.chars);

    // galat ElevenLabs: kunci tidak ikut tampil
    reply = () => Response.json({ detail: { status: "quota_exceeded", message: "quota exceeded for key sk_rahasia_123" } }, { status: 401 });
    const bad = await j(await post(env, "/api/admin/kantor/audio", { id: s1.id }));
    assert.match(bad.error, /quota exceeded/); assert.doesNotMatch(bad.error, /sk_rahasia/);
    // batas bulanan
    reply = () => new Response(new Uint8Array(5000), { headers: { "content-type": "audio/mpeg" } });
    await post(env, "/api/admin/kantor/tts", { monthly_limit: 500 });
    const lim = await post(env, "/api/admin/kantor/audio", { id: s1.id });
    assert.equal(lim.status, 429); assert.match((await j(lim)).error, /Batas bulanan/);
    // suara sendiri diunggah admin (mp3): tanpa kuota API, waktu kata lama dihapus
    await env.MEDIA.put(`_system/audio/${s1.id}.words.json`, "[]");
    const up = (bytes, id = s1.id) => { const f = new FormData(); f.append("id", id); f.append("file", new File([bytes], "suara.mp3", { type: "audio/mpeg" })); return call(env, "/api/admin/kantor/audio", { method: "POST", body: f, headers: bearer }); };
    const mp3 = new Uint8Array(4000); mp3.set([0x49, 0x44, 0x33]);
    assert.equal((await call(env, "/api/admin/kantor/audio", { method: "POST", body: (() => { const f = new FormData(); f.append("id", s1.id); f.append("file", new File([mp3], "a.mp3")); return f; })() })).status, 401, "hanya admin");
    assert.equal((await up(new Uint8Array(4000))).status, 415, "bukan mp3 ditolak");
    assert.equal((await up(mp3, "n-tidakada")).status, 404);
    const u = await j(await up(mp3));
    assert.deepEqual([u.ok, u.data.voice_id, u.data.size, u.data.chars], [true, "unggahan", 4000, 0]);
    assert.equal(await env.MEDIA.get(`_system/audio/${s1.id}.words.json`), null);
    assert.equal((await (await call(env, `/api/admin/kantor/audio?id=${s1.id}`, { headers: bearer })).arrayBuffer()).byteLength, 4000);

    // otomatis setelah Bagong menulis naskah (tombol / Senin)
    await post(env, "/api/admin/kantor/tts", { monthly_limit: 9000 });
    await post(env, "/api/admin/companies", { id: "astra", name: "PT Astra International Tbk", category: "Otomotif", description: "d", sources: SRC, status: "published" });
    const n = tts.length;
    const r = (await j(await post(env, "/api/admin/kantor/auto-scripts", {}))).data;
    assert.equal(r.length, 1); assert.ok(r[0].audio && r[0].audio.chars > 0); assert.equal(tts.length, n + 1);
    await post(env, "/api/admin/kantor/tts", { auto_audio: false });
    k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.tts.auto_audio, false);
  } finally { globalThis.fetch = realFetch; }
});

test("Aplikasi OnivLa Studio (PWA admin): manifest, ikon, service worker tanpa cache data admin", async () => {
  const env = createEnv();
  const html = await (await call(env, "/admin")).text();
  assert.match(html, /<link rel="manifest" href="\/admin.webmanifest">/);
  const m = JSON.parse(readFileSync(join(PUBLIC, "admin.webmanifest"), "utf8"));
  assert.deepEqual([m.name, m.start_url, m.scope, m.display], ["OnivLa Studio", "/admin", "/admin", "standalone"]);
  for (const i of m.icons) assert.ok(readFileSync(join(PUBLIC, i.src)).length > 1000, i.src);
  const sw = readFileSync(join(PUBLIC, "admin-sw.js"), "utf8");
  assert.doesNotMatch(sw, /caches\./, "tidak menyimpan data admin di cache");
  assert.match(readFileSync(join(PUBLIC, "_headers"), "utf8"), /\/admin-sw\.js\n  Cache-Control: no-cache/);
});

test("Kantor AI publik: /api/kantor hanya data aman (tanpa draft, log mentah, naskah); halaman /kantor + nav + sitemap", async () => {
  const env = createEnv();
  const pub = await j(await post(env, "/api/admin/companies", { name: "Terbit Jaya", category: "Ritel", description: "d", sources: SRC, status: "published" }));
  const dr = await j(await post(env, "/api/admin/companies", { name: "Rahasia Draft", category: "Ritel", description: "d", sources: SRC }));
  const now = new Date().toISOString();
  await env.MEDIA.put("_system/kantor-log.json", JSON.stringify([
    { at: now, agent: "periset", text: "Draft profil Terbit Jaya dari 3 sumber. CATATAN-INTERNAL", ref: { type: "companies", id: pub.id } },
    { at: now, agent: "periset", text: "Draft profil Rahasia Draft", ref: { type: "companies", id: dr.id } },
    { at: now, agent: "pemeriksa", text: "Cek fakta \"Terbit Jaya\": perlu dicek", ref: { type: "companies", id: pub.id } },
    { at: now, agent: "penulis", text: "Naskah Shorts \"Judul Rahasia\" (120 kata)" },
  ]));
  await env.MEDIA.put("_system/kantor-ideas.json", JSON.stringify({ ideas: [{ status: "baru", title: "Ide Rahasia" }, { status: "dipakai" }] }));
  const r = await call(env, "/api/kantor");
  assert.equal(r.headers.get("cache-control"), "public, max-age=60");
  const raw = await r.text(), d = JSON.parse(raw).data;
  for (const bad of ["Rahasia", "CATATAN-INTERNAL", "perlu dicek", "Naskah Shorts", "120 kata"]) assert.ok(!raw.includes(bad), bad);
  // ruang lebih hidup: label kerja, balon dari kejadian nyata (tanpa nama), papan judul terbit
  assert.equal(d.desks.find((x) => x.key === "periset").doing, "Riset profil");
  assert.equal(d.desks.find((x) => x.key === "perencana").doing, "");
  assert.deepEqual(d.bubbles.map((b) => [b.desk, b.text]), [["penulis", "Naskah siap 🎬"], ["pemeriksa", "Perlu dicek 🔍"], ["periset", "Draft baru 📄"], ["periset", "Draft baru 📄"]]);
  assert.deepEqual(d.headlines, ["Terbit Jaya"]);
  assert.equal(d.desks.length, 5);
  assert.deepEqual(d.desks.map((x) => x.name), ["Giman", "Pragos", "Tedy", "Bagong", "Petrok"]);
  const pr = d.desks.find((x) => x.key === "periset");
  assert.deepEqual([pr.status, pr.week, "recent" in pr, "tasks" in pr], ["kerja", 2, false, false]);
  assert.equal(d.fresh, 1);
  assert.deepEqual(d.activity.map((a) => [a.name, a.verb, a.title, a.url]).sort(),
    [["Pragos", "meriset profil", "Terbit Jaya", `/companies/${pub.id}`], ["Tedy", "mengecek fakta", "Terbit Jaya", `/companies/${pub.id}`]]);
  assert.deepEqual(d.published, { companies: 1, videos: 0, insights: 0 });
  // kosong: tidak error
  const e2 = createEnv();
  const d2 = (await j(await call(e2, "/api/kantor"))).data;
  assert.deepEqual([d2.activity.length, d2.week, d2.desks.every((x) => x.status === "istirahat")], [0, 0, true]);
  // halaman statis, nav, sitemap
  const html = readFileSync(join(ROOT, "public/kantor.html"), "utf8");
  assert.match(html, /\/assets\/office\.js\?v=[0-9a-f]{8}/); assert.match(html, /\/assets\/kantor\.js\?v=/); assert.match(html, /office\.css\?v=/);
  assert.match(html, /<a href="\/kantor" aria-current="page">Kantor AI<\/a>/);
  assert.match(readFileSync(join(ROOT, "public/index.html"), "utf8"), /<a href="\/kantor">Kantor AI<\/a>/);
  const admin = readFileSync(join(ROOT, "public/admin.html"), "utf8");
  assert.ok(admin.indexOf("office.js?v=") > 0 && admin.indexOf("office.js?v=") < admin.indexOf("admin.js?v="));
  assert.match(await (await call(env, "/sitemap.xml")).text(), /\/kantor<\/loc>/);
});

test("Pertumbuhan otomatis: terbit 24 jam bila lolos semua cek Tedy (hanya buatan AI, bisa ditahan), artikel dari profil, riset per hari", async () => {
  const worker = (await import("../worker.js")).default;
  const { autoPublish, autoArticles } = await import("../src/growth.js");
  const reply = { title: "Bagaimana Maju Jaya Menghasilkan Uang", summary: "Ringkasan Maju Jaya.", body: "## Awal\n\n" + "Maju Jaya adalah perusahaan ritel yang melayani pelanggan di banyak kota. ".repeat(8) + "\n\n## Model bisnis\n\nPenjualan barang kebutuhan harian." };
  const AI = { run: async () => ({ response: JSON.stringify(reply) }) };
  const env = createEnv({ AI });
  const mk = async (b) => (await j(await post(env, "/api/admin/companies", { category: "Ritel", description: "Perusahaan ritel di Indonesia yang melayani pelanggan.", story: ["Perusahaan ini berawal dari satu toko kecil di pinggir pasar kota.", "Modal pertamanya berasal dari tabungan keluarga selama beberapa tahun.", "Cabang kedua dibuka setelah pelanggan dari kampung sebelah berdatangan.", "Gudang pusat lalu dibangun supaya pengiriman barang lebih cepat.", "Kini jaringan ritelnya melayani pembeli lewat gerai dan aplikasi."].join(" "), sources: SRC, ...b }))).id;
  const ai1 = await mk({ name: "AI Lolos" }), ai2 = await mk({ name: "AI Ditahan" }), ai3 = await mk({ name: "AI Bermasalah" }), ai4 = await mk({ name: "AI Diubah" }), man = await mk({ name: "Manual Lolos" });
  const row = (id) => env.DB.raw.prepare("SELECT * FROM companies WHERE id=?").get(id);
  const now = new Date().toISOString();
  await env.MEDIA.put("_system/kantor-log.json", JSON.stringify([ai1, ai2, ai3, ai4].map((id) => ({ at: now, agent: "periset", text: "Draft profil", ref: { type: "companies", id } }))));
  const ok = (id, extra = {}) => ({ v: 2, verdict: "lolos", issues: [], numbers: [], format: [], at: now, updated_at: row(id).updated_at || row(id).created_at, ...extra });
  await env.MEDIA.put("_system/kantor-checks.json", JSON.stringify({ [`companies:${ai1}`]: ok(ai1), [`companies:${ai2}`]: ok(ai2), [`companies:${ai3}`]: ok(ai3, { verdict: "perlu dicek" }),
    [`companies:${ai4}`]: ok(ai4, { updated_at: "2000-01-01 00:00:00" }), [`companies:${man}`]: ok(man) }));
  assert.equal((await call(env, "/api/admin/kantor/hold", { method: "POST", body: { type: "companies", id: ai2, hold: true } })).status, 401);
  assert.equal((await j(await post(env, "/api/admin/kantor/hold", { type: "companies", id: ai2, hold: true }))).data.held, true);

  // Kotak Persetujuan menunjukkan status terbit otomatis
  const k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
  const st = Object.fromEntries(k.inbox.map((x) => [x.title, x.auto.state]));
  assert.deepEqual(st, { "AI Lolos": "tunggu", "AI Ditahan": "ditahan", "AI Bermasalah": "tidak", "AI Diubah": "tidak", "Manual Lolos": "tidak" });
  assert.match(k.inbox.find((x) => x.title === "Manual Lolos").auto.reason, /manual/);
  assert.deepEqual([k.settings.auto_publish, k.settings.auto_articles, k.settings.research_daily], [true, true, 2]);

  // Belum 24 jam: tidak ada yang terbit
  assert.deepEqual(await autoPublish(env, { now: Date.now() + 3600e3 }), []);
  // Setelah 24 jam lewat cron: hanya "AI Lolos"
  const t = new Date(Date.now() + 26 * 3600e3); t.setUTCHours(5, 17, 0, 0); if (t - Date.now() < 25 * 3600e3) t.setUTCDate(t.getUTCDate() + 1);
  const jobs = []; await worker.scheduled({ scheduledTime: +t }, env, { waitUntil: (p) => jobs.push(p) }); await jobs[0];
  const status = (id) => row(id).status;
  assert.deepEqual([ai1, ai2, ai3, ai4, man].map(status), ["published", "draft", "draft", "draft", "draft"]);
  const log = JSON.parse(await new Response((await env.MEDIA.get("_system/kantor-log.json")).body).text());
  assert.ok(log.some((e) => e.auto_publish && e.ref.id === ai1 && /Terbit otomatis "AI Lolos"/.test(e.text)));
  // Lepas tahan → ikut terbit; dimatikan → tidak
  await post(env, "/api/admin/kantor/hold", { type: "companies", id: ai2, hold: false });
  await post(env, "/api/admin/kantor/settings", { auto_publish: false });
  const j2 = []; await worker.scheduled({ scheduledTime: +t + 3600e3 }, env, { waitUntil: (p) => j2.push(p) }); await j2[0];
  assert.equal(status(ai2), "draft", "dimatikan");
  assert.deepEqual((await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data.inbox.find((x) => x.title === "AI Ditahan").auto.state, "tidak");
  await post(env, "/api/admin/kantor/settings", { auto_publish: true, research_daily: 3 });
  assert.deepEqual((await autoPublish(env, { now: +t })).map((x) => x.title), ["AI Ditahan"]);
  assert.equal((await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data.settings.research_daily, 3);
  await post(env, "/api/admin/kantor/settings", { research_daily: 9 });
  assert.equal((await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data.settings.research_daily, 3, "nilai tidak valid diabaikan");

  // Bagong: artikel dari profil terbit tanpa artikel → draft bersumber, tidak diulang
  const realFetch = globalThis.fetch; globalThis.fetch = async () => new Response("", { status: 404 });
  try {
    const a = await autoArticles(env, { max: 1 });
    assert.equal(a.length, 1); assert.ok(!a[0].error, a[0].error);
    const ins = env.DB.raw.prepare("SELECT * FROM insights WHERE id=?").get(a[0].id);
    assert.ok(["AI Lolos", "AI Ditahan"].includes(ins.company));
    assert.deepEqual([ins.status, ins.title, JSON.parse(ins.sources).length >= 1], ["draft", `${ins.company}: Bagaimana Maju Jaya Menghasilkan Uang`, true], "judul tanpa nama perusahaan diberi nama di depan");
    const b = await autoArticles(env, { max: 5 });
    assert.equal(b.length, 1, "profil kedua dapat artikel; yang pertama tidak diulang");
    assert.deepEqual(await autoArticles(env, { max: 5 }), [], "semua profil terbit sudah punya artikel");
    const lg = JSON.parse(await new Response((await env.MEDIA.get("_system/kantor-log.json")).body).text());
    assert.ok(lg.some((e) => e.agent === "penulis" && e.ref && e.ref.type === "insights" && /dari profil/.test(e.text)));
  } finally { globalThis.fetch = realFetch; }
});

test("Ruang kantor: ringkasan kejadian aman untuk balon & label kerja", async () => {
  const { eventGist, crewBubbles } = await import("../src/kantor.js");
  const g = (agent, text, extra = {}) => eventGist({ agent, text, ...extra });
  assert.deepEqual(g("pemeriksa", 'Cek fakta "X": lolos.'), { doing: "Cek fakta", bubble: "Lolos ✓" });
  assert.deepEqual(g("pemeriksa", 'Terbit otomatis "X": lolos', { auto_publish: true }), { doing: "Terbitkan", bubble: "Terbit! 🚀" });
  assert.equal(g("periset", "Gagal meriset PT Rahasia: 404").bubble, "Hmm, gagal 😅");
  assert.equal(g("penulis", 'Audio narasi ElevenLabs untuk "X"').bubble, "Suara jadi 🎙️");
  assert.equal(g("youtube", "Video baru masuk Originals: X").bubble, "Video baru ▶");
  assert.equal(g("analis", "Laporan mingguan dikirim ke WhatsApp.").bubble, "Laporan terkirim 📨");
  const now = Date.parse("2026-12-15T12:00:00Z");
  const old = [{ at: "2026-12-10T00:00:00.000Z", agent: "periset", text: "Draft profil A" }];
  assert.deepEqual(crewBubbles(old, now), [{ desk: "periset", text: "Draft baru 📄" }], "cadangan 7 hari");
  assert.deepEqual(crewBubbles([{ at: "2026-11-01T00:00:00.000Z", agent: "periset", text: "x" }], now), []);
  const many = Array.from({ length: 20 }, (_, i) => ({ at: "2026-12-15T10:00:00.000Z", agent: "pemeriksa", text: `Cek fakta "${i}": lolos.` }));
  assert.equal(crewBubbles(many, now).length, 12);
});

test("Video otomatis: antrean 24 jam, izin angka, tahan, klaim render, lapor hasil, metadata YouTube", async () => {
  const { uploadMeta, videoState, VIDEO_DELAY_MS } = await import("../src/video.js");
  const env = createEnv();
  await post(env, "/api/admin/companies", { id: "indf", name: "PT Indofood Sukses Makmur Tbk", category: "Makanan", ticker: "INDF", year: 1990, description: "d", sources: SRC, status: "published" });
  const old = new Date(Date.now() - VIDEO_DELAY_MS - 60e3).toISOString(), fresh = new Date().toISOString();
  const S = (id, o) => ({ id, title: `Kisah ${id}`, company: "PT Indofood Sukses Makmur Tbk", company_id: "indf", hook: "Hook.", points: ["Satu.", "Dua."], closing: "Tutup.", onscreen: ["A", "B"], caption: "Cerita singkat.", words: 120, unverified: [], eleven: "Hook.\n\nSatu.\n\nDua.\n\nTutup.", ...o });
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([
    S("n-tanpaaudio", {}), S("n-baru", { audio: { at: fresh } }), S("n-angka", { audio: { at: old }, unverified: ["2.300"] }), S("n-siap", { audio: { at: old } })]));
  // mati secara bawaan: runner tidak mendapat pekerjaan
  let d = (await j(await post(env, "/api/admin/kantor/video/next", {}))).data;
  assert.equal(d.job, null); assert.match(d.reason, /dimatikan/);
  assert.equal((await call(env, "/api/admin/kantor/video/next", { method: "POST", body: {} })).status, 401, "hanya admin/runner bertoken");
  await post(env, "/api/admin/kantor/video", { auto_video: true, privacy: "public" });
  const st = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data;
  const by = Object.fromEntries(st.items.map((x) => [x.id, x.state]));
  assert.deepEqual(by, { "n-tanpaaudio": "tidak", "n-baru": "tunggu", "n-angka": "perlu-izin", "n-siap": "siap" });
  assert.equal(st.settings.privacy, "public");
  // peek tidak mengklaim; next mengklaim dan menandai render
  d = (await j(await post(env, "/api/admin/kantor/video/next", { peek: true }))).data;
  assert.equal(d.job.id, "n-siap");
  assert.deepEqual([d.job.company.ticker, d.job.company.year, d.job.lines.length, d.job.privacy], ["INDF", "1990", 4, "public"]);
  assert.match(d.job.audio, /\/api\/admin\/kantor\/audio\?id=n-siap&download=1/);
  assert.match(d.job.meta.title, /#Shorts$/); assert.ok(d.job.meta.tags.includes("INDF"));
  assert.match(d.job.meta.description, /https:\/\/onivla\.test\/companies\/indf/);
  d = (await j(await post(env, "/api/admin/kantor/video/next", {}))).data;
  assert.equal(d.job.id, "n-siap");
  d = (await j(await post(env, "/api/admin/kantor/video/next", {}))).data;
  assert.equal(d.job, null, "yang sedang dirender tidak diambil dua kali; angka belum terverifikasi menunggu izin");
  // izin → siap; tahan → tidak diambil
  await post(env, "/api/admin/kantor/video", { id: "n-angka", action: "izinkan" });
  await post(env, "/api/admin/kantor/video", { id: "n-angka", action: "tahan" });
  assert.equal((await j(await post(env, "/api/admin/kantor/video/next", {}))).data.job, null);
  await post(env, "/api/admin/kantor/video", { id: "n-angka", action: "lepas" });
  // lapor: id YouTube harus valid
  assert.equal((await post(env, "/api/admin/kantor/video/done", { id: "n-siap", ok: true, youtube_id: "<x>" })).status, 400);
  assert.equal((await j(await post(env, "/api/admin/kantor/video/done", { id: "n-siap", ok: true, youtube_id: "abcDEF12345" }))).data.state, "terunggah");
  d = (await j(await post(env, "/api/admin/kantor/video/next", {}))).data;
  assert.equal(d.job.id, "n-angka", "setelah izin dan lepas tahan");
  await post(env, "/api/admin/kantor/video/done", { id: "n-angka", ok: false, error: "render gagal" });
  const items = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items;
  const siap = items.find((x) => x.id === "n-siap");
  assert.deepEqual({ id: siap.id, title: siap.title, company: siap.company, state: siap.state, youtube_id: siap.youtube_id }, { id: "n-siap", title: "Kisah n-siap", company: "PT Indofood Sukses Makmur Tbk", state: "terunggah", youtube_id: "abcDEF12345" });
  assert.equal(siap.fyp, undefined, "video tayang tidak diberi skor"); assert.match(siap.description, /Indofood/, "deskripsi siap salin");
  assert.equal(items.find((x) => x.id === "n-angka").state, "siap", "gagal sekali dicoba lagi");
  // gagal dua kali berhenti
  assert.equal(videoState({ audio: { at: old }, video: { state: "gagal", tries: 2, error: "x" } }).state, "gagal");
  // paksa satu naskah lewat id (tanpa masa tunggu)
  assert.equal((await j(await post(env, "/api/admin/kantor/video/next", { id: "n-baru", peek: true }))).data.job.id, "n-baru");
  assert.equal((await post(env, "/api/admin/kantor/video/next", { id: "n-tanpaaudio" })).status, 400);
  // buang: hilang dari daftar beserta audionya; yang sedang dirender tidak bisa dibuang
  await env.MEDIA.put("_system/audio/n-tanpaaudio.mp3", "x");
  assert.equal((await post(env, "/api/admin/kantor/video", { id: "n-tanpaaudio", action: "buang" })).status, 200);
  assert.equal(await env.MEDIA.get("_system/audio/n-tanpaaudio.mp3"), null);
  assert.ok(!(await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items.some((x) => x.id === "n-tanpaaudio"));
  assert.equal((await post(env, "/api/admin/kantor/video", { id: "n-tanpaaudio", action: "buang" })).status, 404);
  await post(env, "/api/admin/kantor/video/next", { id: "n-baru" });
  assert.equal((await post(env, "/api/admin/kantor/video", { id: "n-baru", action: "buang" })).status, 409);
  // metadata: batas tag 500 huruf, tanpa kunci rahasia
  const m = uploadMeta({ title: "x".repeat(120), caption: "c" }, { id: "a", name: "PT Sangat Panjang Sekali Tbk", brands: Array.from({ length: 40 }, (_, i) => "Merek " + i).join(", ") }, "https://s");
  assert.ok(m.title.length <= 100 && m.tags.join("").length + m.tags.length * 3 <= 500);
});

test("Video otomatis: adegan dipilih dari isi kalimat (pembuka, sejarah, produk, ekspor, bursa, penutup)", async () => {
  const { planSegments } = await import("../video/run.mjs");
  const lines = ["Indofood perusahaan makanan terbesar.", "Didirikan pada tahun 1990 di Jakarta.", "Punya merek mi instan terkenal.", "Ekspor ke Australia, Asia, dan Eropa.", "Tercatat di bursa dengan kode saham INDF.", "Terus mengembangkan bisnisnya.", "Tonton cerita lainnya."];
  const narration = lines.join("\n\n");
  const words = narration.split(/\s+/).map((w, i) => ({ w, s: i * 0.4, e: i * 0.4 + 0.35 }));
  const segs = planSegments({ narration, lines, onscreen: ["A", "B", "C", "D", "E"], company: { ticker: "INDF", category: "Makanan & Minuman" } }, words, 900);
  assert.deepEqual(segs.map((s) => s.kind), ["hook", "sejarah", "produk", "ekspor", "bursa", "info", "penutup"]);
  assert.deepEqual(segs[3].countries, ["AUSTRALIA", "ASIA", "EROPA"]);
  assert.equal(segs[5].grow, true); assert.equal(segs[5].text, "E");
  assert.equal(segs[0].a, 0); assert.equal(segs.at(-1).b, 899);
  for (let i = 1; i < segs.length; i++) assert.equal(segs[i].a, segs[i - 1].b + 1);
  // tanpa kode saham: kalimat bursa jadi adegan info
  assert.equal(planSegments({ narration, lines, company: {} }, words, 900)[4].kind, "info");
});

test("Facebook Reels: ikut diunggah setelah YouTube, privat = draf, gagal tidak membatalkan YouTube, bisa dimatikan", async () => {
  const fb = await import("../video/tools/facebook.mjs");
  assert.equal(fb.fbState("private"), "DRAFT"); assert.equal(fb.fbState("unlisted"), "DRAFT"); assert.equal(fb.fbState("public"), "PUBLISHED");
  assert.equal(fb.fbCaption({ title: "Kisah Alamtri #Shorts", description: "Cerita.\n\n#Shorts #OnivLa" }), "Kisah Alamtri\n\nCerita.\n\n#Reels #OnivLa");
  assert.equal(fb.fbConfigured({}), false); assert.equal(fb.fbConfigured({ FB_PAGE_ID: "1", FB_PAGE_TOKEN: "t" }), true);
  // alur unggah: start → file ke rupload → finish (tanpa jaringan sungguhan)
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  const mp4 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fb-")), "v.mp4"); fs.writeFileSync(mp4, Buffer.alloc(1234));
  const calls = [];
  const f = async (url, o = {}) => { const b = o.body && typeof o.body === "string" ? JSON.parse(o.body) : null; calls.push({ url, b, h: o.headers || {}, size: o.body && o.body.length });
    if (/video_reels$/.test(url) && b.upload_phase === "start") return new Response(JSON.stringify({ video_id: "987654321", upload_url: "https://rupload.facebook.com/video-upload/v23.0/987654321" }));
    if (/rupload/.test(url)) return new Response(JSON.stringify({ success: true }));
    return new Response(JSON.stringify({ success: true })); };
  const r = await fb.fbUpload(mp4, { privacy: "private", meta: { title: "Judul #Shorts", description: "D" } }, { FB_PAGE_ID: "1581", FB_PAGE_TOKEN: "TOK" }, f);
  assert.deepEqual(r, { id: "987654321", state: "DRAFT" });
  assert.equal(calls.length, 3); assert.match(calls[0].url, /graph\.facebook\.com\/v\d+\.0\/1581\/video_reels$/);
  assert.deepEqual([calls[1].h.authorization, calls[1].h.file_size, calls[1].size], ["OAuth TOK", "1234", 1234]);
  assert.deepEqual([calls[2].b.upload_phase, calls[2].b.video_state, calls[2].b.description], ["finish", "DRAFT", "Judul\n\nD"]);
  const bad = async () => new Response(JSON.stringify({ error: { message: "Invalid OAuth access token" } }), { status: 400 });
  // terbitkan draf: coba video_reels finish PUBLISHED, cadangan published=true; hapus pakai DELETE
  const seen = []; const pub = async (url, o = {}) => { seen.push([o.method, url, o.body ? JSON.parse(o.body) : null]);
    return /video_reels/.test(url) ? new Response(JSON.stringify({ error: { message: "tidak didukung" } }), { status: 400 }) : new Response(JSON.stringify({ success: true })); };
  assert.equal(await fb.fbPublish("123456", { FB_PAGE_ID: "1581", FB_PAGE_TOKEN: "T" }, pub), "published");
  assert.deepEqual([seen[0][2].video_state, seen[1][1].endsWith("/123456"), seen[1][2].published], ["PUBLISHED", true, true]);
  const del = []; await fb.fbDelete("123456", { FB_PAGE_TOKEN: "T" }, async (url, o) => { del.push([o.method, url]); return new Response(JSON.stringify({ success: true })); });
  assert.equal(del[0][0], "DELETE"); assert.match(del[0][1], /\/123456\?access_token=T$/);
  await assert.rejects(fb.fbUpload(mp4, { meta: {} }, { FB_PAGE_ID: "1", FB_PAGE_TOKEN: "x" }, bad), /Invalid OAuth/);
  // Worker: hasil Facebook disimpan di naskah, gagal Facebook tetap terunggah di YouTube, setelan bisa dimatikan
  const env = createEnv();
  const old = new Date(Date.now() - 25 * 3600e3).toISOString();
  const S = (id) => ({ id, title: `Kisah ${id}`, company: "PT X Tbk", hook: "H.", points: ["S."], closing: "T.", words: 120, unverified: [], audio: { at: old } });
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([S("n-a"), S("n-b")]));
  await post(env, "/api/admin/kantor/video", { auto_video: true });
  let st = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.settings;
  assert.equal(st.facebook, true, "bawaan: ikut Facebook (bila secret ada)");
  assert.equal((await j(await post(env, "/api/admin/kantor/video/next", { id: "n-a", peek: true }))).data.job.facebook, true);
  await post(env, "/api/admin/kantor/video/done", { id: "n-a", ok: true, youtube_id: "abcDEF12345", facebook_id: "987654321", facebook_state: "DRAFT" });
  await post(env, "/api/admin/kantor/video/done", { id: "n-b", ok: true, youtube_id: "abcDEF12346", facebook_error: "token Facebook ditolak" });
  const items = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items, by = Object.fromEntries(items.map((x) => [x.id, x]));
  assert.deepEqual(by["n-a"].facebook, { id: "987654321", state: "DRAFT" });
  assert.equal(by["n-b"].state, "terunggah"); assert.deepEqual(by["n-b"].facebook, { error: "token Facebook ditolak" });
  await post(env, "/api/admin/kantor/video/done", { id: "n-a", ok: true, youtube_id: "abcDEF12345", facebook_id: "<script>" });
  assert.deepEqual((await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items.find((x) => x.id === "n-a").facebook, { id: "987654321", state: "DRAFT" }, "id Facebook tidak valid diabaikan (data lama tetap)");
  // video lama: hanya catat Facebook, data YouTube tidak berubah; naskah yang belum terunggah ditolak
  const before = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items.find((x) => x.id === "n-b");
  assert.equal((await j(await post(env, "/api/admin/kantor/video/done", { id: "n-b", facebook_only: true, facebook_id: "1122334455", facebook_state: "DRAFT" }))).data.facebook.id, "1122334455");
  const after = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items.find((x) => x.id === "n-b");
  assert.deepEqual([after.youtube_id, after.at, after.facebook], [before.youtube_id, before.at, { id: "1122334455", state: "DRAFT" }]);
  assert.equal((await post(env, "/api/admin/kantor/video/done", { id: "n-b", facebook_only: true, facebook_id: "x" })).status, 400);
  await post(env, "/api/admin/kantor/video", { facebook: false });
  st = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.settings;
  assert.equal(st.facebook, false); assert.equal(st.auto_video, true);
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([S("n-c")]));
  assert.equal((await j(await post(env, "/api/admin/kantor/video/next", { id: "n-c", peek: true }))).data.job.facebook, false);
  // workflow: secret FB_* hanya lewat GitHub Secrets
  const wf = fs.readFileSync(new URL("../.github/workflows/video.yml", import.meta.url), "utf8");
  assert.match(wf, /FB_PAGE_TOKEN: \$\{\{ secrets\.FB_PAGE_TOKEN \}\}/);
  assert.match(fs.readFileSync(new URL("../.github/workflows/facebook-uji.yml", import.meta.url), "utf8"), /STAGE: fbuji/);
});

test("Periset & Tedy: huruf nyasar di nama dibuang, kode saham harus ada di sumber", async () => {
  const { cleanName } = await import("../src/agents.js");
  const { formatIssues } = await import("../src/factcheck.js");
  assert.equal(cleanName("E Alamtri Resources Indonesia Tbk", "Alamtri Resources Indonesia"), "Alamtri Resources Indonesia Tbk");
  assert.equal(cleanName("Emiten PT Aneka Tambang Tbk", "Aneka Tambang"), "PT Aneka Tambang Tbk");
  assert.equal(cleanName("PT Bank Central Asia Tbk", "Bank Central Asia"), "PT Bank Central Asia Tbk");
  const base = { category: "X", description: "d".repeat(120), story: "s".repeat(320), sources: JSON.stringify([{ url: "https://a.test" }, { url: "https://b.test" }]) };
  assert.ok(formatIssues("companies", { ...base, name: "E Alamtri Resources Indonesia Tbk" }).some((x) => /huruf lepas/.test(x)));
  assert.ok(formatIssues("companies", { ...base, name: "Emiten PT Aneka Tambang Tbk" }).some((x) => /bukan bagian nama/.test(x)));
  assert.deepEqual(formatIssues("companies", { ...base, name: "PT Aneka Tambang Tbk" }), []);

  // Periset: kode saham yang tidak tertulis di sumber dikosongkan; ringkasan pendek dilengkapi dari kisah
  const AI = { run: async () => ({ response: { name: "E Alamtri Resources Indonesia Tbk", category: "Pertambangan", description: "Perusahaan energi.", ticker: "ALMI",
    story: "Alamtri didirikan sebagai perusahaan batu bara besar di Kalimantan.\n\nKemudian tumbuh.", key_facts: "Fakta satu\nFakta dua\nFakta tiga" } }) };
  const env = createEnv({ AI });
  const { researchCompany } = await import("../src/agents.js");
  const r = await researchCompany(env, { name: "Alamtri Resources Indonesia", preread: [{ url: "https://id.wikipedia.org/wiki/Alamtri", title: "Alamtri", text: "PT Alamtri Resources Indonesia Tbk adalah perusahaan batu bara. ".repeat(10) }] }, null);
  const row = await env.DB.prepare("SELECT name, ticker, description FROM companies WHERE id=?").bind(r.id).first();
  assert.equal(row.name, "Alamtri Resources Indonesia Tbk");
  assert.ok(!row.ticker, "ALMI tidak ada di sumber");
  assert.match(row.description, /Perusahaan energi\. Alamtri didirikan sebagai perusahaan batu bara besar di Kalimantan\./);
});

test("Kuota ElevenLabs: peringatan hampir habis & habis sekali per bulan (catatan, banner admin, WhatsApp)", async () => {
  const realFetch = globalThis.fetch; const wa = [];
  let reply = () => new Response(new Uint8Array(5000).fill(7), { headers: { "content-type": "audio/mpeg" } });
  globalThis.fetch = async (u, init = {}) => {
    u = String(u);
    if (u.startsWith("https://api.elevenlabs.io/")) return reply();
    if (u.startsWith("https://api.callmebot.com/")) { wa.push(new URL(u).searchParams.get("text")); return new Response("Message queued"); }
    return Response.json({});
  };
  try {
    const env = createEnv({ ELEVENLABS_API_KEY: "sk_x", WA_PHONE: "+62811", WA_APIKEY: "k" });
    const S = (id) => ({ id, title: `Kisah ${id}`, company: "X", hook: "H.", points: ["A".repeat(300)], closing: "C.", onscreen: [], caption: "", words: 120, unverified: [], eleven: "a".repeat(400) });
    await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([S("n-1"), S("n-2"), S("n-3"), S("n-4")]));
    await post(env, "/api/admin/kantor/tts", { voice_id: "AbCdEfGhIjKlMn", monthly_limit: 1000 });
    assert.equal((await post(env, "/api/admin/kantor/audio", { id: "n-1" })).status, 200);
    assert.equal(wa.length, 0, "400/1000: belum perlu peringatan");
    assert.equal((await post(env, "/api/admin/kantor/audio", { id: "n-2" })).status, 200);
    assert.equal(wa.length, 1); assert.match(wa[0], /hampir habis: sisa 200 huruf/);
    assert.equal((await post(env, "/api/admin/kantor/audio", { id: "n-3" })).status, 429);
    assert.equal((await post(env, "/api/admin/kantor/audio", { id: "n-4" })).status, 429);
    assert.equal(wa.length, 2, "habis hanya dikabari sekali"); assert.match(wa[1], /habis \(800 dari 1000 huruf\)/);
    const k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.equal(k.tts.alert.kind, "habis");
    // kuota akun ElevenLabs habis (ditolak server ElevenLabs)
    const env2 = createEnv({ ELEVENLABS_API_KEY: "sk_x" });
    await env2.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([S("n-9")]));
    await post(env2, "/api/admin/kantor/tts", { voice_id: "AbCdEfGhIjKlMn" });
    reply = () => Response.json({ detail: { status: "quota_exceeded", message: "This request exceeds your quota of 10000." } }, { status: 401 });
    assert.notEqual((await post(env2, "/api/admin/kantor/audio", { id: "n-9" })).status, 200);
    assert.match((await j(await call(env2, "/api/admin/kantor", { headers: bearer }))).data.tts.alert.text, /kuota akun habis/);
  } finally { globalThis.fetch = realFetch; }
});

test("Evaluasi karyawan: Bagong menulis ulang hook definisi & kalimat pengisi, artikel pendek diperpanjang, tagar dibuang dari judul video", async () => {
  const { scriptIssues } = await import("../src/planner.js");
  const { draftCompanyArticle } = await import("../src/article.js");
  const { siteTitle } = await import("../src/youtube.js");
  // naskah Indofood yang sudah tayang: 3 temuan
  const bad = { hook: "Indofood Sukses Makmur adalah salah satu perusahaan makanan terbesar di Indonesia.", points: ["Ekspor ke berbagai negara seperti Australia, Asia, dan Eropa, sehingga produknya dapat dinikmati oleh masyarakat di seluruh dunia."], closing: "Tonton lainnya." };
  const iss = scriptIssues(bad);
  assert.equal(iss.length, 3); assert.match(iss[0], /Hook masih berupa definisi/); assert.match(iss[1], /Kalimat pengisi/); assert.match(iss[2], /Asia adalah kawasan/);
  assert.deepEqual(scriptIssues({ hook: "Tahu nggak, mi instan ini lahir dari pabrik kecil?", points: ["Ekspor ke negara Amerika Serikat dan Malaysia."], closing: "x" }), []);
  // Bagong diminta menulis ulang dengan alasan temuan
  const long = "Perusahaan ini berdiri pada 1990 dan memiliki banyak merek yang dikenal masyarakat Indonesia.";
  const prompts = [];
  const replies = [{ title: "Kisah Indofood", ...bad, points: [bad.points[0], long, long, long] }, { title: "Kisah Indofood", hook: "Tahu nggak, Indofood dulu bernama lain?", points: [long, long.replace("Perusahaan ini", "Indofood"), long.replace("Perusahaan ini", "Grup ini"), long.replace("Perusahaan ini", "Produsen Indomie ini")], closing: "Tonton kisah perusahaan lainnya." }];
  const env = createEnv({ AI: { run: async (m, input) => { prompts.push(input.messages[1].content); return { response: replies[Math.min(prompts.length - 1, 1)] }; } } });
  await post(env, "/api/admin/companies", { id: "indf", name: "PT Indofood Sukses Makmur Tbk", category: "Makanan", description: "Produsen makanan.", story: "Berdiri 1990.", sources: SRC, status: "published" });
  const sc = (await j(await post(env, "/api/admin/kantor/script", { company: "indf" }))).data;
  assert.equal(prompts.filter((p) => /DITOLAK/.test(p)).length, 1); assert.match(prompts[1], /DITOLAK: .*Hook masih berupa definisi.*Kalimat pengisi.*kawasan/);
  assert.equal(sc.hook, "Tahu nggak, Indofood dulu bernama lain?"); assert.deepEqual(sc.issues, []);
  // artikel < 250 kata → diminta sekali lagi, versi lebih panjang dipakai
  const asks = [];
  const short = { title: "Cara Indofood Menghasilkan Uang", summary: "Ringkas.", body: "## Awal\n\n" + "Indofood berdiri pada 1990 sebagai produsen makanan. ".repeat(12) };
  const full = { ...short, body: "## Awal\n\n" + Array.from({ length: 40 }, (_, i) => { const k = String.fromCharCode(97 + i % 26) + (i > 25 ? "z" : "y"); return `Bagian${k} menjelaskan pokok${k} tentang usaha${k} Indofood lewat contoh${k} sederhana.`; }).join(" ") };
  const env2 = createEnv({ AI: { run: async (m, input) => { asks.push(input.messages[1].content); return { response: asks.length === 1 ? short : full }; } } });
  await post(env2, "/api/admin/companies", { id: "indf", name: "PT Indofood Sukses Makmur Tbk", category: "Makanan", description: "Produsen makanan dan minuman.", story: "Berdiri 1990. ".repeat(40), sources: SRC, status: "published" });
  const a = await draftCompanyArticle(env2, "indf");
  assert.equal(asks.length, 2); assert.match(asks[1], /TERLALU PENDEK/);
  const row = await env2.DB.prepare("SELECT body FROM insights WHERE id=?").bind(a.id).first();
  assert.ok(row.body.split(/\s+/).length >= 250);
  assert.equal(siteTitle("Indofood Sukses Makmur, Raja Makanan Indonesia #Shorts"), "Indofood Sukses Makmur, Raja Makanan Indonesia");
  assert.equal(siteTitle("#Shorts"), "#Shorts");
});

test("Pragos & Tedy: kode saham BEI dibaca dari infobox Wikipedia (teks ekstrak tidak memuatnya)", async () => {
  const { readSource } = await import("../src/sources.js");
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => {
    u = String(u);
    if (u.includes("action=raw")) return new Response("{{Infobox company\n| name = PT Aneka Tambang Tbk\n| traded_as = {{IDX|ANTM}}<br/>{{ASX|ATM}}}<br/>Komponen [[LQ45]]\n}}");
    return Response.json({ query: { pages: [{ title: "Aneka Tambang", extract: "PT Aneka Tambang Tbk adalah perusahaan pertambangan. ".repeat(10) }] } });
  };
  try {
    const r = await readSource("https://id.wikipedia.org/wiki/Aneka_Tambang");
    assert.match(r.text, /^Kode saham di Bursa Efek Indonesia \(infobox Wikipedia\): ANTM\.\n/);
    globalThis.fetch = async (u) => String(u).includes("action=raw") ? new Response("gagal", { status: 429 }) : Response.json({ query: { pages: [{ title: "X", extract: "Teks panjang. ".repeat(30) }] } });
    assert.doesNotMatch((await readSource("https://id.wikipedia.org/wiki/X")).text, /Kode saham/, "infobox gagal dibaca → teks tetap ada tanpa kode");
  } finally { globalThis.fetch = real; }
});

test("Ganti nama perusahaan: video & artikel tertaut ikut diperbarui; artikel diarsipkan tidak menghalangi Bagong menulis ulang", async () => {
  const env = createEnv();
  await post(env, "/api/admin/companies", { id: "alam", name: "E Alamtri Resources Indonesia Tbk", category: "Tambang", description: "d", sources: SRC, status: "published" });
  await post(env, "/api/admin/videos", { id: "v1", title: "Kisah Alamtri", company: "E Alamtri Resources Indonesia Tbk", url: "https://www.youtube.com/watch?v=AAAAAAAAAAA", status: "published" });
  await post(env, "/api/admin/insights", { id: "a1", title: "Artikel Alamtri", summary: "s", body: "b", company: "E Alamtri Resources Indonesia Tbk", sources: SRC, status: "draft" });
  const r = await j(await post(env, "/api/admin/companies/alam", { name: "PT Alamtri Resources Indonesia Tbk" }, "PATCH"));
  assert.deepEqual(r.renamed, { videos: 1, insights: 1 });
  assert.equal((await env.DB.prepare("SELECT company FROM videos WHERE id='v1'").first()).company, "PT Alamtri Resources Indonesia Tbk");
  assert.equal((await env.DB.prepare("SELECT company FROM insights WHERE id='a1'").first()).company, "PT Alamtri Resources Indonesia Tbk");
  const r2 = await j(await post(env, "/api/admin/companies/alam", { ticker: "ADRO" }, "PATCH"));
  assert.equal(r2.renamed, undefined, "tanpa ganti nama tidak menyentuh tabel lain");
  // artikel diarsipkan → autoArticles memilih perusahaan ini lagi
  const { autoArticles } = await import("../src/growth.js");
  const seen = []; env.AI = { run: async (m, input) => { seen.push(input.messages[1].content); return { response: { title: "T", summary: "s", body: "" } }; } };
  await env.DB.prepare("UPDATE companies SET story=? WHERE id='alam'").bind("Cerita panjang. ".repeat(60)).run();
  await autoArticles(env); assert.equal(seen.length, 0, "masih ada draft aktif");
  await post(env, "/api/admin/insights/a1", { status: "archived" }, "PATCH");
  await autoArticles(env); assert.equal(seen.length, 1, "draft diarsipkan → ditulis ulang");
});

test("Tedy: Wikipedia dibaca dulu; situs yang gagal dibaca tidak menghabiskan jatah 3 sumber", async () => {
  const { factCheck } = await import("../src/factcheck.js");
  const real = globalThis.fetch, hits = [];
  globalThis.fetch = async (u) => {
    u = String(u); hits.push(u);
    if (u.includes("action=raw")) return new Response("| traded_as = {{BEI|GOTO}}");
    if (u.includes("wikipedia.org/w/api.php")) return Response.json({ query: { pages: [{ title: "Gojek", extract: "Gojek didirikan di Jakarta pada 2010 dan meluncurkan aplikasi pada 2015. ".repeat(5) }] } });
    return new Response("Forbidden", { status: 403 });
  };
  try {
    const env = createEnv({ AI: { run: async () => ({ response: { issues: [] } }) } });
    const sources = [1, 2, 3, 4].map((i) => ({ title: `Situs ${i}`, url: `https://situs${i}.example.com/` })).concat([{ title: "Gojek — Wikipedia", url: "https://id.wikipedia.org/wiki/Gojek" }]);
    await post(env, "/api/admin/companies", { id: "goto", name: "PT GoTo Gojek Tokopedia Tbk", category: "Teknologi", description: "Perusahaan teknologi Indonesia yang lahir dari Gojek, didirikan pada 2010 dan meluncurkan aplikasinya pada 2015.", story: "Gojek didirikan di Jakarta pada 2010 sebagai layanan ojek. Awalnya pesanan masuk lewat telepon ke sebuah kantor kecil. Pada 2015 aplikasinya diluncurkan dan penggunanya bertambah cepat. Layanan antar makanan menyusul setelah pengemudi makin banyak. Pembayaran digital kemudian memudahkan pelanggan bertransaksi tanpa uang tunai.", ticker: "GOTO", year: "2010", sources, status: "published" });
    const r = await factCheck(env, "companies", "goto");
    assert.equal(r.sources_read, 1); assert.equal(r.verdict, "lolos", JSON.stringify(r));
    assert.ok(hits.findIndex((u) => u.includes("wikipedia")) < hits.findIndex((u) => u.includes("situs1")), "Wikipedia dibaca lebih dulu");
    assert.equal(r.failed.length, 4, "situs lain tetap dicoba, gagalnya dicatat");
  } finally { globalThis.fetch = real; }
});

test("Bagong: judul artikel wajib menyebut perusahaan (singkatan BCA/Antam dihitung)", async () => {
  const { titleWithName } = await import("../src/article.js");
  assert.equal(titleWithName("Penghasil Uang Terbesar Kedua Di Indonesia", "PT Alamtri Resources Indonesia Tbk"), "Alamtri Resources Indonesia: Penghasil Uang Terbesar Kedua Di Indonesia");
  assert.equal(titleWithName("Cara Indofood Menghasilkan Uang", "PT Indofood Sukses Makmur Tbk"), "Cara Indofood Menghasilkan Uang");
  assert.equal(titleWithName("Kisah Bangkitnya BCA", "PT Bank Central Asia Tbk"), "Kisah Bangkitnya BCA");
  assert.equal(titleWithName("Emas dan Nikel dari Antam", "PT Aneka Tambang Tbk"), "Emas dan Nikel dari Antam");
  assert.equal(titleWithName("Bank Digital Masa Kini", "PT Allo Bank Indonesia Tbk"), "Allo Bank Indonesia: Bank Digital Masa Kini");
});

test("Pemicu render dari Cloudflare: 11.17 & 18.17 WIB bila ada naskah siap; jadwal cadangan GitHub tidak dobel", async () => {
  const { VIDEO_DELAY_MS } = await import("../src/video.js");
  const worker = (await import("../worker.js")).default;
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (u, o = {}) => { u = String(u); if (u.startsWith("https://api.github.com/")) { calls.push({ u, o }); return new Response(null, { status: 204 }); } if (u.startsWith("https://www.youtube.com/")) return new Response("<feed></feed>"); return Response.json({ query: { pages: [] } }); };
  try {
    const env = createEnv();
    const old = new Date(Date.parse("2026-12-21T04:17:00Z") - VIDEO_DELAY_MS - 60e3).toISOString(); // terikat jam uji, bukan jam sekarang
    await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([{ id: "n-siap", title: "Kisah Siap", company: "X", hook: "H.", points: ["A."], closing: "C.", words: 120, unverified: [], eleven: "H.", audio: { at: old } }]));
    await post(env, "/api/admin/kantor/video", { auto_video: true });
    const run = async (iso) => { const jobs = []; await worker.scheduled({ scheduledTime: Date.parse(iso) }, env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs); };
    // tanpa token: tidak memanggil GitHub, admin memberi tahu
    await run("2026-12-21T04:17:00Z");
    assert.equal(calls.length, 0);
    let d = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data;
    assert.deepEqual(d.trigger, { configured: false, repo: "alvinoyogi48-wq/onivla-3.0" });
    env.GITHUB_TOKEN = "github_pat_contoh";
    await run("2026-12-21T05:17:00Z"); assert.equal(calls.length, 0, "jam lain tidak memicu");
    await run("2026-12-21T04:17:00Z");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].u, "https://api.github.com/repos/alvinoyogi48-wq/onivla-3.0/actions/workflows/video.yml/dispatches");
    assert.equal(calls[0].o.headers.authorization, "Bearer github_pat_contoh");
    assert.deepEqual(JSON.parse(calls[0].o.body), { ref: "main", inputs: {} });
    d = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data;
    assert.equal(d.settings.trigger.started, true); assert.equal(d.settings.trigger.job, "n-siap"); assert.equal(d.trigger.configured, true);
    // runner mengambil pekerjaan → jadwal cadangan GitHub (slot) menolak dalam 3 jam
    await post(env, "/api/admin/kantor/video/next", {});
    const slot = (await j(await post(env, "/api/admin/kantor/video/next", { peek: true, slot: true }))).data;
    assert.equal(slot.job, null); assert.match(slot.reason, /pemicu Cloudflare/);
    // tidak ada naskah siap → tidak memicu; GitHub menolak → dicatat
    const again = (await j(await post(env, "/api/admin/kantor/video", { trigger: true }))).data;
    assert.equal(again.started, false); assert.equal(calls.length, 1, "naskah sedang dirender, tidak dipicu lagi");
    globalThis.fetch = async (u) => String(u).startsWith("https://api.github.com/") ? new Response('{"message":"Bad credentials"}', { status: 401 }) : Response.json({});
    await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([{ id: "n-2", title: "Kisah Dua", company: "X", hook: "H.", points: ["A."], closing: "C.", words: 120, unverified: [], eleven: "H.", audio: { at: old } }]));
    const r = (await j(await post(env, "/api/admin/kantor/video", { trigger: true }))).data;
    assert.equal(r.ok, false); assert.match(r.error, /HTTP 401/);
    const k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.ok(k.log.some((e) => /Pemicu render gagal: GitHub menjawab HTTP 401/.test(e.text)));
  } finally { globalThis.fetch = real; }
});

test("Video: waktu kata asli dari ElevenLabs, subtitle ditulis seperti naskah (1990, INDF, PT)", async () => {
  const { wordTimes } = await import("../src/tts.js");
  const { displayWords } = await import("../video/tools/display.mjs");
  const text = "Berdiri seribu sembilan ratus.";
  const al = { characters: [...text], character_start_times_seconds: [...text].map((_, i) => i * 0.1), character_end_times_seconds: [...text].map((_, i) => i * 0.1 + 0.08) };
  assert.deepEqual(wordTimes(al).map((w) => [w.w, w.s]), [["Berdiri", 0], ["seribu", 0.8], ["sembilan", 1.5], ["ratus.", 2.4]]);
  // ElevenLabs menjawab JSON (audio base64 + waktu huruf) → audio & waktu kata disimpan; job video memuat alamat waktu kata
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => String(u).startsWith("https://api.elevenlabs.io/") ? Response.json({ audio_base64: Buffer.alloc(2000, 7).toString("base64"), alignment: al }) : Response.json({});
  try {
    const env = createEnv({ ELEVENLABS_API_KEY: "sk_contoh_kunci_panjang_123" });
    await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([{ id: "n-w1", title: "T", company: "X", hook: "Berdiri 1900.", points: [], closing: "", words: 120, unverified: [], eleven: text }]));
    await post(env, "/api/admin/kantor/tts", { voice_id: "21m00Tcm4TlvDq8ikWAM" });
    const a = (await j(await post(env, "/api/admin/kantor/audio", { id: "n-w1" }))).data;
    assert.equal(a.words, 4); assert.equal(a.size, 2000);
    const w = await j(await call(env, "/api/admin/kantor/audio?id=n-w1&words=1", { headers: bearer }));
    assert.equal(w.length, 4);
    await post(env, "/api/admin/kantor/video", { auto_video: true });
    const job = (await j(await post(env, "/api/admin/kantor/video/next", { id: "n-w1", peek: true }))).data.job;
    assert.equal(job.timing, "/api/admin/kantor/audio?id=n-w1&words=1");
  } finally { globalThis.fetch = real; }
  // subtitle: ucapan → tulisan naskah, waktu digabung
  const spokenW = "Didirikan pada tahun seribu sembilan ratus sembilan puluh sebagai pe te Panganjaya, kode saham i en de ef.".split(" ").map((w, i) => ({ w, s: i, e: i + 0.5 }));
  const shown = displayWords(["Didirikan pada tahun 1990 sebagai PT Panganjaya, kode saham INDF."], spokenW);
  assert.deepEqual(shown.map((x) => x.w), ["Didirikan", "pada", "tahun", "1990", "sebagai", "PT", "Panganjaya,", "kode", "saham", "INDF."]);
  assert.deepEqual([shown[3].s, shown[3].e], [3, 7.5], "1990 tampil selama kelima kata ucapannya");
  // naskah dan ucapan tidak cocok sebagian → kata ucapan tetap tampil, lalu kembali sejajar
  const odd = displayWords(["Halo semua, Indofood 1990."], "Halo eh semua, Indofood seribu sembilan ratus sembilan puluh.".split(" ").map((w, i) => ({ w, s: i, e: i })));
  assert.deepEqual(odd.map((x) => x.w), ["Halo", "eh", "semua,", "Indofood", "1990."]);
});

test("Adegan video menurut kategori: rak makanan hanya pangan, 'produksi' bukan 'produk', tambang punya lokasi sendiri", async () => {
  const { temaOf } = await import("../video/tools/tema.mjs");
  const { planSegments } = await import("../video/run.mjs");
  assert.equal(temaOf("Makanan & Minuman"), "pangan"); assert.equal(temaOf("Ritel"), "pangan");
  assert.equal(temaOf("Pertambangan"), "tambang"); assert.equal(temaOf("Energi"), "tambang");
  assert.equal(temaOf("Perbankan"), "bank"); assert.equal(temaOf("Teknologi"), "digital");
  assert.equal(temaOf("Otomotif & Konglomerasi"), "kota"); assert.equal(temaOf(""), "kota");
  const lines = ["Pembuka cerita.", "Produk mereka ada di setiap warung.", "Kapasitas produksi terus naik.", "Penutup."];
  const job = (category) => ({ narration: lines.join("\n\n"), lines, onscreen: [], company: { category, ticker: "" } });
  const words = lines.join(" ").split(/\s+/).map((w, i) => ({ w, s: i * 0.5, e: i * 0.5 + 0.4 }));
  const kinds = (cat) => planSegments(job(cat), words, 400).map((s) => s.kind);
  assert.deepEqual(kinds("Makanan & Minuman"), ["hook", "produk", "info", "penutup"], "produksi tidak dianggap produk");
  // satu adegan per kalimat, sesuai isi kalimatnya: kalimat tanpa kata khas tema tidak dipaksa jadi adegan khas
  assert.deepEqual(kinds("Perbankan"), ["hook", "info", "penutup"], "kalimat info berurutan digabung");
  assert.deepEqual(kinds("Teknologi"), ["hook", "info", "penutup"]);
  assert.deepEqual(kinds("Otomotif & Konglomerasi"), ["hook", "info", "penutup"]);
  const app = ["Pembuka.", "Berdiri tahun 2010.", "Jutaan pengguna memakai aplikasinya.", "Penutup."];
  assert.deepEqual(planSegments({ narration: app.join("\n\n"), lines: app, onscreen: [], company: { category: "Teknologi" } }, words, 400).map((s) => s.kind), ["hook", "sejarah", "layanan", "penutup"]);
  assert.deepEqual(kinds("Pertambangan"), ["hook", "info", "tambang", "penutup"], "produksi = adegan tambang");
  const two = ["Pembuka.", "Kantor pusatnya di Jakarta.", "Penutup."];
  assert.deepEqual(planSegments({ narration: two.join("\n\n"), lines: two, onscreen: [], company: { category: "Pertambangan" } }, words, 300).map((s) => s.kind), ["hook", "info", "penutup"]);
  const forbes = ["Pembuka.", "Dalam daftar Forbes Global 2000 tahun 2023, perusahaan ini masuk peringkat dunia.", "Penutup."];
  assert.deepEqual(planSegments({ narration: forbes.join("\n\n"), lines: forbes, onscreen: [], company: { category: "Perbankan" } }, forbes.join(" ").split(/\s+/).map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.25 })), 300).map((s) => s.kind), ["hook", "peringkat", "penutup"], "Forbes Global 2000 = adegan peringkat, bukan ekspor");
  const coal = ["Pembuka.", "Mereka menambang batu bara di Kalimantan.", "Penutup."];
  assert.deepEqual(planSegments({ narration: coal.join("\n\n"), lines: coal, onscreen: [], company: { category: "Pertambangan" } }, words, 300).map((s) => s.kind), ["hook", "tambang", "penutup"]);
});

test("Adegan per kalimat (Alamtri): nama berganti, peta blok, bidang usaha, peringkat Forbes muncul saat diucapkan", async () => {
  const A = await import("../video/tools/adegan.mjs");
  assert.deepEqual(A.sentences("Produksi 62,88 juta ton. Peringkat ke-1.393 di dunia. Tonton!"), ["Produksi 62,88 juta ton.", "Peringkat ke-1.393 di dunia.", "Tonton!"]);
  assert.deepEqual(A.namesIn("Namanya dulu Adaro, kini PT Alamtri Resources Indonesia Tbk.").map((n) => n.label), ["ADARO", "ALAMTRI RESOURCES INDONESIA"]);
  assert.deepEqual(A.namesIn("Namanya PT Adaro Energy Tbk pada 2008 sampai 2022, lalu PT Adaro Energy Indonesia Tbk sampai 2024, sebelum menjadi Alamtri."),
    [{ label: "ADARO ENERGY", years: "2008–2022" }, { label: "ADARO ENERGY INDONESIA", years: "HINGGA 2024" }, { label: "ALAMTRI", years: "" }]);
  assert.deepEqual(A.mapIn("Pemerintah membagi Kalimantan Timur dan Kalimantan Selatan menjadi delapan blok batu bara. Enadimsa mengajukan tawaran untuk Blok 8 di Tabalong."),
    { island: "Kalimantan", blocks: 8, hi: 8, places: ["KALIMANTAN TIMUR", "KALIMANTAN SELATAN", "TABALONG"] });
  assert.deepEqual(A.ranksIn("Dalam daftar Forbes Global 2000 tahun 2023, perusahaan ini menempati peringkat ke-1.393 di dunia dan ke-7 di Indonesia. Hanya dua perusahaan batu bara Indonesia yang masuk daftar itu."),
    { title: "FORBES GLOBAL 2000 · 2023", rows: [{ n: "1.393", where: "DUNIA" }, { n: "7", where: "INDONESIA" }, { n: "2", where: "PERUSAHAAN BATU BARA INDONESIA", count: true }] });
  assert.deepEqual(A.itemsIn("Usahanya mencakup tambang dan jasa batu bara, energi, mineral, hingga infrastruktur pendukung."), ["TAMBANG", "JASA BATU BARA", "ENERGI", "MINERAL", "INFRASTRUKTUR PENDUKUNG"]);
  const lines = ["Pada 2022, perusahaan ini memproduksi 62,88 juta ton batu bara. Namanya dulu Adaro, kini PT Alamtri Resources Indonesia Tbk.",
    "Usahanya mencakup tambang dan jasa batu bara, energi, mineral, hingga infrastruktur pendukung.", "Tonton juga kisah lainnya!"];
  const narration = lines.join("\n\n"), words = narration.split(/\s+/).map((w, i) => ({ w, s: i * 0.4, e: i * 0.4 + 0.35 }));
  const segs = A.planSegments({ narration, lines, onscreen: [], company: { name: "Alamtri", category: "Pertambangan", ticker: "ADRO" } }, words, 1200);
  assert.deepEqual(segs.map((s) => s.kind), ["tambang", "nama", "usaha", "penutup"]);
  const [, nama, usaha] = segs;
  assert.equal(nama.ev.length, 2); assert.ok(nama.ev[0] < nama.ev[1]);
  // momen "kini PT Alamtri" jatuh tepat saat kata Alamtri diucapkan
  const iAl = words.findIndex((w) => w.w === "Alamtri"); assert.equal(Math.round(nama.a + nama.ev[1] * (nama.b - nama.a)), Math.round(words[iAl].s * 30));
  assert.equal(usaha.items.length, 5); assert.equal(usaha.ev.length, 5); assert.ok(usaha.ev.every((u, i) => i === 0 || u > usaha.ev[i - 1]));
  // zona kota H ada di dunia 3D; subtitle pindah ke atas di adegan papan baru; suara ketukan ikut ev
  const fs = await import("node:fs");
  const world = fs.readFileSync(new URL("../video/web/world.js", import.meta.url), "utf8"), story = fs.readFileSync(new URL("../video/web/story.js", import.meta.url), "utf8");
  assert.match(world, /ZH = 400/); assert.match(world, /s\.mode === 'usaha'/); assert.match(story, /sign2: sign2At/);
  assert.match(fs.readFileSync(new URL("../video/tools/subs.py", import.meta.url), "utf8"), /'nama', 'peta', 'peringkat', 'usaha'/);
  assert.match(fs.readFileSync(new URL("../video/tools/audio.py", import.meta.url), "utf8"), /k in \("nama", "peta", "peringkat", "usaha"\)/);
});

test("Jadwal kerja publik: sesuai cron (WIB), waktu berikutnya benar, video dijeda bila video otomatis mati", async () => {
  const { jadwalPublik, nextRun, JADWAL } = await import("../src/jadwal.js");
  // Rabu 17 Des 2026 09.00 WIB = 02.00 UTC
  const now = Date.parse("2026-12-17T02:00:00Z");
  const L = jadwalPublik(now, { videoOn: true }), by = Object.fromEntries(L.map((x) => [x.id, x]));
  assert.deepEqual(L.filter((x) => x.rutin !== "jam").map((x) => x.jam), ["08.17", "08.17", "09.17", "09.17", "10.17", "11.17", "18.17"]);
  assert.equal(by.naskah.waktu, "Setiap hari, 08.17 WIB"); assert.equal(by.naskah.next_at, "2026-12-18T01:17:00.000Z", "naskah berikutnya besok 08.17");
  assert.equal(by.riset.next_at, "2026-12-17T02:17:00.000Z"); assert.equal(by.video1.next_at, "2026-12-17T04:17:00.000Z"); assert.equal(by.video2.next_at, "2026-12-17T11:17:00.000Z");
  assert.equal(by.laporan.waktu, "Setiap Senin, 08.17 WIB"); assert.equal(by.laporan.next_at, "2026-12-21T01:17:00.000Z");
  assert.equal(by.cadangan.next_at, "2027-01-01T02:17:00.000Z"); assert.equal(by.cek.next_at, "2026-12-17T02:17:00.000Z");
  assert.equal(nextRun({ rutin: "jam" }, Date.parse("2026-12-17T02:17:00Z")), Date.parse("2026-12-17T03:17:00Z"), "tepat pada menit 17 → jam berikutnya");
  assert.ok(JADWAL.every((x) => ["perencana", "periset", "pemeriksa", "penulis", "sosmed", "sistem"].includes(x.desk)));
  const off = jadwalPublik(now, { videoOn: false });
  assert.deepEqual(off.filter((x) => !x.aktif).map((x) => x.id), ["video1", "video2"]);
  // lewat API publik: jadwal ikut, tanpa isi naskah
  const env = createEnv();
  const d = (await j(await call(env, "/api/kantor"))).data;
  assert.equal(d.jadwal.length, JADWAL.length);
  assert.ok(d.jadwal.filter((x) => x.id.startsWith("video")).every((x) => !x.aktif), "video otomatis bawaan mati → dijeda");
  const html = readFileSync(join(ROOT, "public/kantor.html"), "utf8");
  assert.match(html, /id="kp-jadwal"/); assert.match(html, /Jadwal kerja/);
  const home = readFileSync(join(ROOT, "public/index.html"), "utf8");
  assert.match(home, /id="home-jadwal"/); assert.match(home, /href="\/kantor">Jadwal lengkap/);
});

test("Admin menyunting naskah: teks ucapan dihitung ulang, audio lama dilepas, tahanan tetap, video terunggah tidak bisa diubah", async () => {
  const env = createEnv();
  await post(env, "/api/admin/companies", { id: "alam", name: "PT Alamtri Resources Indonesia Tbk", category: "Pertambangan", description: "Pada tahun 2022 memproduksi 62,88 juta ton batu bara.", sources: SRC, status: "published" });
  const base = { company: "PT Alamtri Resources Indonesia Tbk", company_id: "alam", title: "Kisah Alamtri", hook: "Lama.", points: ["Satu.", "Dua."], closing: "Akhir.", onscreen: [], eleven: "lama", words: 4 };
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([
    { ...base, id: "n-a", audio: { at: "2026-12-17T00:00:00Z", chars: 10 }, video: { state: "ditahan" } },
    { ...base, id: "n-b", video: { state: "terunggah", youtube_id: "x" } }]));
  const r = await post(env, "/api/admin/kantor/script", { id: "n-a", hook: "Dulu, pada 2022, PT Alamtri memproduksi 62,88 juta ton batu bara.", points: ["Kode sahamnya ADRO.", "Namanya berganti pada 2024 dari Adaro Energy Indonesia."], closing: "Itulah kisah Alamtri." });
  assert.equal(r.status, 200);
  const d = (await j(r)).data;
  assert.match(d.eleven, /dua ribu dua puluh dua/); assert.match(d.eleven, /pe te Alamtri/); assert.match(d.eleven, /a de er o/);
  assert.equal(d.audio, undefined, "audio lama dilepas"); assert.deepEqual(d.video, { state: "ditahan" }, "tahanan admin tetap");
  assert.ok(d.unverified.includes("2024") && !d.unverified.includes("2022"), "angka di luar profil ditandai: " + d.unverified);
  assert.ok(d.edited_at); assert.equal(d.words, 25);
  const saved = JSON.parse(await new Response((await env.MEDIA.get("_system/kantor-scripts.json")).body).text());
  assert.equal(saved.find((x) => x.id === "n-a").hook, d.hook);
  // hanya teks layar/judul berubah → audio tetap
  const cur = JSON.parse(await new Response((await env.MEDIA.get("_system/kantor-scripts.json")).body).text());
  cur.find((x) => x.id === "n-a").audio = { at: "2026-12-17T01:00:00Z", chars: 9 };
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify(cur));
  const d2 = (await j(await post(env, "/api/admin/kantor/script", { id: "n-a", onscreen: ["Tabalong", "ADRO"], title: "Judul Baru" }))).data;
  assert.deepEqual([d2.audio && d2.audio.chars, d2.onscreen, d2.title], [9, ["Tabalong", "ADRO"], "Judul Baru"], "audio tidak dibuang bila ucapan sama");
  assert.equal((await post(env, "/api/admin/kantor/script", { id: "n-b", hook: "Baru" })).status, 409);
  assert.equal((await post(env, "/api/admin/kantor/script", { id: "n-x", hook: "Baru" })).status, 404);
  assert.equal((await post(env, "/api/admin/kantor/script", { id: "n-a", points: ["cuma satu"] })).status, 400);
});

test("Buat & unggah sekarang (naskah tertentu, tanpa masa tinjau) dan daftar centang perusahaan yang sudah dibahas", async () => {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (u, o = {}) => { calls.push({ u: String(u), o }); return new Response(null, { status: 204 }); };
  try {
    const env = createEnv({ GITHUB_TOKEN: "github_pat_contoh" });
    for (const [id, name, cat] of [["alam", "PT Alamtri Resources Indonesia Tbk", "Pertambangan"], ["indf", "PT Indofood Sukses Makmur Tbk", "Makanan"], ["bca", "PT Bank Central Asia Tbk", "Perbankan"]])
      await post(env, "/api/admin/companies", { id, name, category: cat, description: "Profil.", sources: SRC, status: "published" });
    await post(env, "/api/admin/insights", { title: "Cara Indofood Menghasilkan Uang", company: "PT Indofood Sukses Makmur Tbk", summary: "Ringkas.", body: "Isi artikel.", sources: SRC, status: "published" });
    const now = new Date().toISOString(), base = { hook: "H.", points: ["A.", "B."], closing: "C.", words: 120, unverified: [], eleven: "H." };
    await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([
      { ...base, id: "n-indf", title: "Bedah Indofood", company: "PT Indofood Sukses Makmur Tbk", company_id: "indf", audio: { at: now }, video: { state: "terunggah", youtube_id: "abcDEF12345" } },
      { ...base, id: "n-alam", title: "Kisah Alamtri", company: "PT Alamtri Resources Indonesia Tbk", company_id: "alam", audio: { at: now } },
      { ...base, id: "n-bca", title: "Kisah BCA", company: "PT Bank Central Asia Tbk", company_id: "bca", audio: { at: now }, video: { state: "ditahan" } }]));
    // naskah dalam masa tinjau dipicu langsung dengan job_id
    const r = (await j(await post(env, "/api/admin/kantor/video", { trigger: true, id: "n-alam" }))).data;
    assert.equal(r.started, true); assert.equal(r.job, "n-alam");
    assert.deepEqual(JSON.parse(calls.at(-1).o.body), { ref: "main", inputs: { job_id: "n-alam" } });
    // ditahan / sudah terunggah → ditolak, GitHub tidak dipanggil
    const n = calls.length;
    assert.equal((await post(env, "/api/admin/kantor/video", { trigger: true, id: "n-bca" })).status, 409);
    assert.equal((await post(env, "/api/admin/kantor/video", { trigger: true, id: "n-indf" })).status, 409);
    assert.equal(calls.length, n);
    // daftar centang
    const cov = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.coverage;
    assert.deepEqual(cov.map((c) => [c.id, !!c.video, c.articles, c.antre.map((a) => a.state).join()]),
      [["indf", true, 1, ""], ["alam", false, 0, "tunggu"], ["bca", false, 0, "ditahan"]]);
    assert.equal(cov[0].video.youtube[0].youtube_id, "abcDEF12345");
    const admin = readFileSync(join(ROOT, "public/assets/admin.js"), "utf8");
    assert.match(admin, /Perusahaan yang sudah dibahas/); assert.match(admin, /Buat & unggah sekarang/);
  } finally { globalThis.fetch = real; }
});

test("Suara latar video: semua jenis adegan (tambang, layanan, penutup non-pangan) tidak bikin audio.py gagal", async (t) => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtempSync, writeFileSync, existsSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  if (spawnSync("python3", ["-c", "import numpy"]).status !== 0) return t.skip("python3/numpy tidak tersedia");
  const dir = mkdtempSync(join(tmpdir(), "onivla-audio-"));
  try {
    const kinds = ["hook", "sejarah", "info", "bursa", "tambang", "layanan", "ekspor", "produk", "penutup"];
    const segs = kinds.map((kind, i) => ({ kind, a: i * 30, b: i * 30 + 29, countries: [] }));
    for (const tema of ["tambang", "bank", "digital", "pangan"]) {
      writeFileSync(join(dir, "job.json"), JSON.stringify({ frames: 270, tema, segs, company: { ticker: "ADRO" } }));
      const r = spawnSync("python3", [join(ROOT, "video/tools/audio.py"), join(dir, "job.json"), dir], { encoding: "utf8" });
      assert.equal(r.status, 0, `${tema}: ${r.stderr}`);
      assert.ok(existsSync(join(dir, "sfx.wav")) && existsSync(join(dir, "music.wav")));
    }
    const subs = readFileSync(join(ROOT, "video/tools/subs.py"), "utf8");
    assert.match(subs, /TOP_KINDS = \{[^}]*'info'/, "subtitle adegan info pindah ke atas agar papan tidak tertutup");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Video beda per tema: gedung pembuka, pola pembuka bervariasi, palet dan musik per tema", () => {
  const world = readFileSync(join(ROOT, "video/web/world.js"), "utf8"), story = readFileSync(join(ROOT, "video/web/story.js"), "utf8"), audio = readFileSync(join(ROOT, "video/tools/audio.py"), "utf8");
  assert.match(world, /if \(TAMBANG\) \{ \/\/ kantor tambang/); assert.match(world, /TEMA === 'bank'\) \{ \/\/ gedung bank/); assert.match(world, /TEMA === 'digital'\) \{ \/\/ gedung kaca/);
  assert.match(world, /textBoard\(8, 4\.5, ZF - 22/, "papan informasi di lokasi tambang");
  assert.match(story, /export const POLA = /); assert.match(story, /POLA === 1/); assert.match(story, /POLA === 2/);
  assert.match(story, /const TINT = \{\s*tambang:/); assert.match(story, /S\.board/);
  assert.match(audio, /"tambang": dict\(bpm=110/); assert.match(audio, /"digital": dict\(bpm=124/);
  assert.doesNotMatch(world + story, /\bONIVLA\b|\bOnivla\b/, "penulisan brand");
});

test("Tipografi kinetik: angka dan nama penting tampil besar saat diucapkan, tidak di adegan papan", async (t) => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  if (spawnSync("python3", ["-c", "import json"]).status !== 0) return t.skip("python3 tidak tersedia");
  const dir = mkdtempSync(join(tmpdir(), "onivla-subs-"));
  try {
    const W = "Pada 2022, perusahaan ini memproduksi 62,88 juta ton batu bara di Kalimantan. Masuk peringkat ke-1.393 dunia.".split(" ").map((w, i) => ({ w, s: i * 0.7, e: i * 0.7 + 0.5 }));
    writeFileSync(join(dir, "w.json"), JSON.stringify(W));
    writeFileSync(join(dir, "job.json"), JSON.stringify({ segs: [{ kind: "hook", a: 0, b: 299 }, { kind: "tambang", a: 300, b: 600, board: true }] }));
    const r = spawnSync("python3", [join(ROOT, "video/tools/subs.py"), join(dir, "w.json"), join(dir, "o.ass"), join(dir, "job.json")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const k = readFileSync(join(dir, "o.ass"), "utf8").split("\n").filter((l) => l.startsWith("Dialogue: 1,")).map((l) => l.replace(/\{[^}]*\}/g, "").split(",,").pop());
    assert.deepEqual(k, ["2022", "62,88 JUTA TON"], "angka + satuan, maks. 2 per adegan, tidak di adegan papan (detik 10+)");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Kartu berita Facebook: teks dari bahan terbit, angka karangan diblokir, posting foto hanya lewat tombol admin", async () => {
  const { temaKartu, postCaption, autoCards, KARTU_KEY } = await import("../src/kartu.js");
  assert.deepEqual(["Pertambangan", "Bank", "Makanan & Minuman", "Teknologi", "Properti"].map(temaKartu), ["tambang", "bank", "pangan", "digital", "kota"]);
  const AI = { run: async () => ({ response: { judul: "adaro kini alamtri onivla", sub: "Produsen batu bara terbesar kedua ganti nama tahun 2019", penjelas: "Produksi 62,88 juta ton pada 2022.", caption: "Adaro kini bernama Alamtri." } }) };
  const env = createEnv({ AI, FB_PAGE_ID: "123", FB_PAGE_TOKEN: "tok" });
  await post(env, "/api/admin/companies", { id: "alamtri", name: "PT Alamtri Resources Indonesia Tbk", category: "Pertambangan", ticker: "ADRO", description: "Produsen batu bara.", key_facts: "Produsen batu bara terbesar kedua di Indonesia. Produksi 62,88 juta ton pada 2022.", sources: [{ title: "Wiki", url: "https://id.wikipedia.org/wiki/Alamtri" }], status: "published" });
  await post(env, "/api/admin/companies", { id: "draf", name: "PT Draf", category: "Bank", description: "d", sources: SRC, status: "draft" });
  assert.equal((await post(env, "/api/admin/facebook/kartu", { buat: { kind: "company", ref: "draf" } })).status, 404, "hanya konten terbit");
  const it = (await j(await post(env, "/api/admin/facebook/kartu", { buat: { kind: "company", ref: "alamtri" } }))).data.item;
  assert.equal(it.judul, "ADARO KINI ALAMTRI OnivLa", "huruf besar tetap menulis OnivLa");
  assert.deepEqual([it.tema, it.ticker, it.sumber, it.state], ["tambang", "ADRO", "Wikipedia", "antre"]);
  assert.deepEqual(it.unverified, ["2019"], "tahun karangan ditandai");
  assert.equal(it.material, undefined, "bahan tidak dikirim ke browser");
  const list = (await j(await call(env, "/api/admin/facebook/kartu", { headers: bearer }))).data;
  assert.equal(list.configured, true); assert.deepEqual(list.companies.map((c) => c.id), ["alamtri"]);
  assert.equal((await call(createEnv(), "/api/admin/facebook/kartu")).status, 401);
  const img = "data:image/jpeg;base64," + Buffer.alloc(6000, 1).toString("base64");
  const r1 = await post(env, "/api/admin/facebook/kartu", { id: it.id, action: "posting", image: img });
  assert.equal(r1.status, 422); assert.match((await j(r1)).error, /2019/);
  const calls = [], realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), body: init.body }); return new Response(JSON.stringify({ id: "9", post_id: "123_9" })); };
  try {
    const r2 = await post(env, "/api/admin/facebook/kartu", { id: it.id, action: "posting", judul: "Adaro kini Alamtri", sub: "Produsen batu bara terbesar kedua ganti nama", image: img });
    assert.equal(r2.status, 200, JSON.stringify(await r2.clone().json()));
    const done = (await j(r2)).data.item;
    assert.deepEqual([done.state, done.post_id, done.judul], ["terposting", "123_9", "ADARO KINI ALAMTRI"]);
    assert.equal(calls.length, 1); assert.equal(calls[0].url, "https://graph.facebook.com/v23.0/123/photos");
    const cap = calls[0].body.get("caption");
    assert.match(cap, /Sumber: https:\/\/id\.wikipedia\.org\/wiki\/Alamtri/); assert.match(cap, /onivla\.test\/companies\/alamtri/); assert.match(cap, /#OnivLa #BisnisIndonesia #ADRO/);
    assert.equal(calls[0].body.get("source").type, "image/jpeg");
    assert.equal((await post(env, "/api/admin/facebook/kartu", { id: it.id, action: "posting", image: img })).status, 409, "tidak terposting dua kali");
  } finally { globalThis.fetch = realFetch; }
  // tanpa secret Cloudflare: tidak bisa posting
  const env2 = createEnv({ AI });
  await post(env2, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Bank", description: "Bank swasta.", sources: SRC, status: "published" });
  const k2 = (await autoCards(env2)); assert.equal(k2.ref, "bca", "cron memilih profil terbit tanpa kartu");
  assert.equal(await autoCards(env2), null, "satu kartu per profil");
  const r3 = await post(env2, "/api/admin/facebook/kartu", { id: k2.id, action: "posting", judul: "BCA", sub: "BANK SWASTA", penjelas: "Bank swasta.", caption: "Bank swasta.", image: img });
  assert.equal(r3.status, 503);
  assert.equal(JSON.parse(await new Response((await env2.MEDIA.get(KARTU_KEY)).body).text())[0].state, "antre");
  assert.equal(postCaption({ caption: "x", sources: [], path: "/companies/a", ticker: "" }, "https://s"), "x\n\nSelengkapnya di OnivLa: https://s/companies/a\n\n#OnivLa #BisnisIndonesia");
  const admin = readFileSync(join(ROOT, "public/assets/admin.js"), "utf8"), kartu = readFileSync(join(ROOT, "public/assets/kartu.js"), "utf8");
  assert.match(admin, /Posting kartu .* ke Halaman Facebook OnivLa sekarang\?/, "posting butuh konfirmasi");
  assert.match(kartu, /fillText\("OnivLa"/); assert.match(kartu, /\/assets\/fonts\/Anton-Regular\.ttf/);
  assert.doesNotMatch(kartu, /<img|drawImage/, "tanpa foto/logo");
});

test("Kartu Facebook otomatis: masa tinjau 24 jam, tahan, cek angka, 1 per hari, laporan GitHub Actions", async () => {
  const { nextAuto, draftCard, KARTU_KEY } = await import("../src/kartu.js");
  const H = 3600e3, t0 = Date.parse("2026-12-17T06:17:00Z");
  const card = (o) => ({ id: "k" + Math.random(), state: "antre", at: new Date(t0).toISOString(), ready_at: new Date(t0 + 24 * H).toISOString(), judul: "J", sub: "S", caption: "C", unverified: [], long: [], ...o });
  const a = card({ id: "a" });
  assert.equal(nextAuto([a], { auto: true }, t0 + 23 * H).item, null, "belum lewat masa tinjau");
  assert.equal(nextAuto([a], { auto: true }, t0 + 25 * H).item.id, "a");
  assert.equal(nextAuto([a], { auto: false }, t0 + 25 * H).item, null, "dimatikan");
  assert.equal(nextAuto([card({ hold: true })], { auto: true }, t0 + 25 * H).item, null, "ditahan");
  assert.equal(nextAuto([card({ unverified: ["2019"] })], { auto: true }, t0 + 25 * H).item, null, "angka belum terverifikasi");
  assert.equal(nextAuto([card({ state: "gagal" })], { auto: true }, t0 + 25 * H).item, null, "gagal tidak dicoba ulang otomatis");
  assert.equal(nextAuto([a, card({ state: "terposting", posted_at: new Date(t0 + 10 * H).toISOString() })], { auto: true }, t0 + 25 * H).item, null, "maks 1 per hari");
  assert.equal(nextAuto([card({ id: "baru", at: new Date(t0 + H).toISOString(), ready_at: new Date(t0 + 25 * H).toISOString() }), card({ id: "lama" })], { auto: true }, t0 + 26 * H).item.id, "lama", "yang paling lama dulu");

  const AI = { run: async () => ({ response: { judul: "BCA", sub: "Bank swasta", penjelas: "Bank swasta.", caption: "Bank swasta." } }) };
  const env = createEnv({ AI });
  await post(env, "/api/admin/companies", { id: "bca", name: "PT Bank Central Asia Tbk", category: "Bank", ticker: "BBCA", description: "Bank swasta.", sources: SRC, status: "published" });
  const k = await draftCard(env, { kind: "company", ref: "bca" }, Date.now() - 25 * H);
  const next = (await j(await post(env, "/api/admin/facebook/kartu/next", {}))).data.item;
  assert.equal(next.id, k.id); assert.match(next.post_caption, /Selengkapnya di OnivLa: https:\/\/onivla\.test\/companies\/bca/); assert.equal(next.material, undefined);
  assert.equal((await call(env, "/api/admin/facebook/kartu/next", { method: "POST" })).status, 401, "butuh token admin");
  // tahan → tidak diambil; lepas → diambil lagi
  await post(env, "/api/admin/facebook/kartu", { id: k.id, action: "tahan" });
  assert.equal((await j(await post(env, "/api/admin/facebook/kartu/next", {}))).data.item, null);
  await post(env, "/api/admin/facebook/kartu", { id: k.id, action: "lepas" });
  // galat dicatat sebagai gagal, tidak diambil lagi
  assert.equal((await j(await post(env, "/api/admin/facebook/kartu/done", { id: k.id, error: "Facebook menolak foto: token" }))).data.item.state, "gagal");
  assert.equal((await j(await post(env, "/api/admin/facebook/kartu/next", {}))).data.item, null);
  await post(env, "/api/admin/facebook/kartu", { id: k.id, action: "lepas" });
  const done = (await j(await post(env, "/api/admin/facebook/kartu/done", { id: k.id, post_id: "1581005351743305_77" }))).data.item;
  assert.deepEqual([done.state, done.post_id, done.by], ["terposting", "1581005351743305_77", "otomatis"]);
  assert.equal((await post(env, "/api/admin/facebook/kartu/done", { id: k.id, post_id: "1_2" })).status, 409);
  // tombol nyala/mati
  assert.equal((await j(await post(env, "/api/admin/facebook/kartu", { auto: false }))).data.settings.auto, false);
  assert.equal((await j(await call(env, "/api/admin/facebook/kartu", { headers: bearer }))).data.next, "posting otomatis dimatikan");
  assert.equal(JSON.parse(await new Response((await env.MEDIA.get(KARTU_KEY)).body).text())[0].state, "terposting");

  // fbPhoto (GitHub Actions)
  const { fbPhoto } = await import("../video/tools/facebook.mjs");
  const calls = [];
  const id = await fbPhoto(Buffer.alloc(10), "teks", { FB_PAGE_ID: "123", FB_PAGE_TOKEN: "tok" }, async (u, init) => { calls.push([u, init.body.get("caption"), init.body.get("source").type]); return new Response(JSON.stringify({ id: "9", post_id: "123_9" })); });
  assert.equal(id, "123_9"); assert.deepEqual(calls[0], ["https://graph.facebook.com/v23.0/123/photos", "teks", "image/jpeg"]);
  await assert.rejects(fbPhoto(Buffer.alloc(1), "x", { FB_PAGE_ID: "1", FB_PAGE_TOKEN: "t" }, async () => new Response(JSON.stringify({ error: { message: "Invalid token" } }), { status: 400 })), /Invalid token/);
  const wf = readFileSync(join(ROOT, ".github/workflows/kartu-facebook.yml"), "utf8");
  assert.match(wf, /cron: "23 7 \* \* \*"/); assert.match(wf, /secrets\.FB_PAGE_TOKEN/); assert.match(wf, /node kartu\.mjs/);
  assert.doesNotMatch(wf + readFileSync(join(ROOT, "video/kartu.mjs"), "utf8"), /EAA[A-Za-z0-9]{10}/, "tanpa token di kode");
});

test("Thumbnail: pita KISAH memakai nama utuh, tidak terpotong di kata pertama", async (t) => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  if (spawnSync("python3", ["-c", "import PIL"]).status !== 0) return t.skip("Pillow tidak tersedia");
  const dir = mkdtempSync(join(tmpdir(), "onivla-thumb-"));
  try {
    spawnSync("python3", ["-c", `from PIL import Image; Image.new('RGB',(1080,1920),(90,90,90)).save('${join(dir, "f.jpg")}')`]);
    const run = (title, name) => {
      writeFileSync(join(dir, "j.json"), JSON.stringify({ title, company: { name } }));
      const r = spawnSync("python3", [join(ROOT, "video/tools/thumb.py"), join(dir, "f.jpg"), join(dir, "j.json"), join(dir, "o.jpg")], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split(" | ")[1];
    };
    assert.equal(run("Aneka Tambang, Produsen Nikel Terbesar", "PT Aneka Tambang Tbk"), "KISAH ANEKA TAMBANG");
    assert.equal(run("Kisah Alamtri, Dulu Bernama Adaro", "PT Alamtri Resources Indonesia Tbk"), "KISAH ALAMTRI");
    assert.equal(run("Indofood Sukses Makmur, Raja Makanan Indonesia", "PT Indofood Sukses Makmur Tbk"), "KISAH INDOFOOD SUKSES MAKMUR");
    assert.equal(run("Astra, Grup Usaha Otomotif Terbesar", "PT Astra International Tbk"), "KISAH ASTRA");
    assert.equal(run("Dari 20 Pengemudi Jadi Raksasa", "PT GoTo Gojek Tokopedia Tbk"), "KISAH GOTO GOJEK TOKOPEDIA");
    assert.equal(run("Salim Group, Salah Satu Konglomerat Terbesar", "Salim Group"), "KISAH SALIM GROUP");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Kartu: kata judul yang tidak ada di bahan ditandai dan tidak diposting otomatis", async () => {
  const { foreignWords, nextAuto } = await import("../src/kartu.js");
  const mat = "Perusahaan: PT Aneka Tambang Tbk\nKode saham: ANTM\nRingkasan: perusahaan pertambangan yang memproduksi emas dan nikel. Produsen nikel terbesar di Indonesia.";
  assert.deepEqual(foreignWords({ material: mat, judul: "ANTM BERTUMBUH", sub: "PERUSAHAAN PERTAMBANGAN" }), ["bertumbuh"]);
  assert.deepEqual(foreignWords({ material: mat, judul: "ANTM PRODUSEN NIKEL", sub: "TERBESAR DI INDONESIA" }), []);
  assert.deepEqual(foreignWords({ material: "PT Adaro Energy kini Alamtri, produsen batu bara terbesar kedua", judul: "ADARO KINI ALAMTRI", sub: "PRODUSEN BATU BARA TERBESAR KEDUA GANTI NAMA" }), [], "kata netral boleh");
  const t0 = Date.parse("2026-12-17T06:17:00Z"), c = { id: "a", state: "antre", at: new Date(t0).toISOString(), ready_at: new Date(t0 + 864e5).toISOString(), judul: "J", sub: "S", caption: "C", unverified: [], long: [], asing: ["bertumbuh"] };
  assert.equal(nextAuto([c], { auto: true }, t0 + 2 * 864e5).item, null);
  assert.equal(nextAuto([{ ...c, asing: [] }], { auto: true }, t0 + 2 * 864e5).item.id, "a");
});

test("Naskah otomatis: tulis ulang bila terlalu pendek; sudut baru tidak memakai perusahaan yang videonya tayang 7 hari terakhir", async () => {
  const { autoScripts } = await import("../src/planner.js");
  const { SCRIPTS_KEY } = await import("../src/kantor.js");
  let n = 0;
  const long = { title: "Kisah Panjang", hook: "Tahu nggak?", points: Array.from({ length: 4 }, () => "Perusahaan ini berdiri di Jakarta dan tumbuh menjadi grup usaha besar dengan banyak anak perusahaan yang dikenal luas oleh masyarakat Indonesia dari kota besar sampai desa di seluruh nusantara."), closing: "Tonton kisah lainnya di OnivLa!", onscreen: ["A"], caption: "c" };
  const short = { ...long, points: ["Pendek.", "Singkat."], closing: "Ya." };
  const AI = { run: async () => { n++; return { response: n <= 3 ? short : long }; } }; // writeScript sudah mencoba 3x; panggilan ke-4 = tulis ulang dari autoScripts
  const env = createEnv({ AI });
  for (const [id, name] of [["lama", "PT Lama Tbk"], ["baru", "PT Baru Tbk"]]) await post(env, "/api/admin/companies", { id, name, category: "Bank", description: "Bank swasta.", sources: SRC, status: "published" });
  const now = Date.parse("2026-12-19T01:17:00Z");
  await env.DB.prepare("INSERT INTO videos (id,title,company,url,status,published_at) VALUES ('v1','Kisah Lama','PT Lama Tbk','https://youtu.be/a','published','2026-12-17'),('v2','Kisah Baru','PT Baru Tbk','https://youtu.be/b','published','2026-12-01')").run();
  await env.MEDIA.put(SCRIPTS_KEY, JSON.stringify([{ id: "n-0", company_id: "baru", words: 200, at: "2026-12-01T00:00:00Z", video: { state: "terunggah", at: "2026-12-01T00:00:00Z" } }]));
  const out = await autoScripts(env, { now, max: 1, force: true });
  assert.equal(out.length, 1); assert.equal(out[0].company, "PT Baru Tbk", "PT Lama baru tayang 2 hari lalu, dilewati");
  assert.equal(out[0].short, undefined, "naskah pendek langsung ditulis ulang");
  assert.ok(n >= 4, "AI dipanggil lagi untuk tulis ulang");
});

test("Cek format profil: kolom diawali tanda baca dan tahun berdiri kosong tidak lolos terbit otomatis", async () => {
  const { formatIssues } = await import("../src/factcheck.js");
  const base = { name: "Salim Group", category: "Konglomerat", sources: JSON.stringify([{ url: "https://id.wikipedia.org/a" }, { url: "https://en.wikipedia.org/b" }]),
    description: "Salim Group adalah salah satu konglomerat terbesar di Indonesia, didirikan pada tahun 1972 oleh Sudono Salim dan punya banyak anak usaha.", story: "x".repeat(320) };
  const f = formatIssues("companies", { ...base, founder: ": Sudono Salim", headquarters: ": Indonesia", year: "" });
  assert.ok(f.some((x) => /diawali tanda baca: founder, headquarters/.test(x)), f.join(" | "));
  assert.ok(f.some((x) => /Tahun berdiri kosong/.test(x)));
  assert.deepEqual(formatIssues("companies", { ...base, founder: "Sudono Salim", headquarters: "Indonesia", year: "1972" }), []);
});

test("Adegan konglomerat: daftar 'termasuk/seperti' jadi layar usaha berjudul tepat, proyek luar negeri jadi adegan ekspor, adegan tidak menumpuk", async () => {
  const { planSegments, kindOf } = await import("../video/tools/adegan.mjs");
  const { scriptIssues } = await import("../src/planner.js");
  const lines = ["Apa yang membuat Salim Group besar?",
    "Salim Group didirikan pada 4 Oktober 1972 oleh Sudono Salim. Grup ini berkembang pesat.",
    "Salim memiliki beberapa anak perusahaan, termasuk Indofood dan Bogasari. Anak perusahaannya terlibat dalam produksi mi instan, tepung, dan minyak sawit.",
    "Grup ini terlibat dalam berbagai sektor seperti properti, hiburan, dan industri. Salim juga memiliki merek terkenal seperti Indomaret dan Indomobil.",
    "Salim Group juga terlibat dalam sejumlah proyek di Benggala Barat, India. Pada 1999, rencana menjual saham Indofood kepada San Miguel Corporation dari Filipina dibatalkan.",
    "Itulah kisah Salim Group."];
  const job = { lines, narration: lines.join("\n\n"), onscreen: [], company: { name: "Salim Group", category: "Konglomerat", year: "1972" } };
  const words = []; let t = 0; for (const p of lines) for (const w of p.split(/\s+/)) { words.push({ w, s: t, e: t + 0.33 }); t += 0.38; }
  const segs = planSegments(job, words, Math.round(t * 30));
  // daftar nama diri → papan nama berganti; daftar produk → toko; bidang usaha → layar
  assert.deepEqual(segs.map((s) => s.kind), ["hook", "sejarah", "info", "nama", "produk", "usaha", "nama", "ekspor", "sejarah", "penutup"]);
  const nm = segs.filter((s) => s.kind === "nama");
  assert.deepEqual(nm.map((s) => s.names.map((n) => n.label + "/" + n.years)), [["INDOFOOD/ANAK USAHA", "BOGASARI/ANAK USAHA"], ["INDOMARET/MEREK", "INDOMOBIL/MEREK"]]);
  assert.ok(segs.some((s) => s.kind === "produk" && /mi instan/.test(s.line)), "produk → adegan toko");
  const us = segs.filter((s) => s.kind === "usaha");
  assert.deepEqual(us.map((s) => [s.head, s.items]), [["BIDANG USAHA", ["PROPERTI", "HIBURAN", "INDUSTRI"]]]);
  assert.ok(segs.every((s, i) => i === 0 || s.kind !== segs[i - 1].kind || s.v === segs[i - 1].v + 1), "sudut kamera bergantian");
  assert.deepEqual(segs.find((s) => s.kind === "ekspor").countries, ["INDIA"]);
  assert.equal(segs.find((s) => /San Miguel/.test(s.line)).kind, "sejarah", "rencana jual saham bukan adegan ekspor");
  assert.ok(segs.every((s) => (s.b - s.a) / 30 < 12), "tidak ada adegan yang menumpuk lebih dari 12 detik");
  assert.equal(kindOf("Merek terkenalnya antara lain Indomie dan Chitato.", "pangan"), "usaha");
  // jumlah gerai → jalan deretan gerai; buka gerai di luar negeri → pelabuhan; tanggal bukan jumlah gerai; cabang bank tidak
  assert.equal(kindOf("Didirikan pada 18 Agustus 2018, kini gerainya sudah lebih dari 300 di Indonesia dan Singapura.", "pangan"), "gerai");
  assert.equal(kindOf("Pada 9 November 2023, Fore membuka gerai di Bugis Junction, Singapura.", "pangan"), "ekspor");
  assert.equal(kindOf("Fore Coffee berawal dari bilik di lantai dua gerai Otten Coffee, di Jalan Senopati, Jakarta.", "pangan"), "sejarah");
  assert.notEqual(kindOf("Kini bank ini punya 1.200 cabang di seluruh Indonesia.", "bank"), "gerai");
  assert.ok(scriptIssues({ hook: "Apa yang membuat Salim besar?", points: [], closing: "" }).some((x) => /Apa yang membuat/.test(x)), "pola pembuka yang sudah terlalu sering ditolak");
  // naskah monoton ditolak
  const iss = scriptIssues({ hook: "Tahu nggak?", points: ["Perusahaan ini berdiri 1972.", "Perusahaan ini punya Indofood.", "Perusahaan ini punya Indomaret."], closing: "x" });
  assert.ok(iss.some((x) => /"perusahaan ini" dipakai 3 kali/.test(x))); assert.ok(iss.some((x) => /dibuka dengan kata yang sama/.test(x)));
});

test("video jadi: dimasukkan admin → menunggu tinjauan → disetujui; tidak pernah dirender atau dibuatkan audio", async () => {
  const env = createEnv({ GITHUB_TOKEN: "gh-test" }), V = "/api/admin/kantor/video";
  await post(env, "/api/admin/companies", { id: "pik", name: "PT PIK Tbk", category: "Properti", description: "d", sources: SRC, status: "published" });
  const list = async () => (await j(await call(env, V, { headers: bearer }))).data.items;
  const put = (id, body, kind = "mp4") => call(env, `${V}/preview?id=${id}&kind=${kind}`, { method: "PUT", body, headers: { ...bearer, "content-length": String(body.length) } });
  const isi = { title: "PIK 2 <b> Dulunya Pabrik Kaleng", description: "Baris 1\n\nBaris 2 #Shorts", tags: "PIK 2, #properti, PIK 2,, sejarah", tiktok: "Caption #fyp", company_id: "pik" };
  assert.equal((await call(env, V, { method: "POST", body: { jadi: isi } })).status, 401);
  assert.equal((await post(env, V, { jadi: { ...isi, title: "x" } })).status, 400);
  assert.equal((await post(env, V, { jadi: { ...isi, company_id: "tidak-ada" } })).status, 400);
  const id = (await j(await post(env, V, { jadi: isi }))).data.id;
  assert.match(id, /^n-[a-z0-9]+$/);
  let it = (await list())[0]; assert.equal(it.state, "tidak"); assert.match(it.reason, /belum selesai/);
  assert.equal((await post(env, V, { id, action: "masuk" })).status, 409, "file belum ada");
  await put(id, "bukan video sama sekali"); assert.equal((await post(env, V, { id, action: "masuk" })).status, 415);
  const mp4 = "\0\0\0\x20ftypisom" + "x".repeat(50);
  await put(id, mp4); assert.equal((await post(env, V, { id, action: "masuk" })).status, 200);
  assert.equal((await post(env, V, { id, action: "masuk" })).status, 409, "tidak dua kali");
  it = (await list())[0];
  assert.deepEqual([it.state, it.jadi, it.size, it.company, it.fyp], ["pratinjau", true, mp4.length, "PT PIK Tbk", undefined]);
  assert.deepEqual([it.yt_title, it.description, it.tags, it.tiktok], ["PIK 2 b Dulunya Pabrik Kaleng", isi.description, "PIK 2, properti, sejarah", "Caption #fyp"]);
  // tidak ikut antrean render, tidak muncul di daftar naskah, tidak bisa dikembalikan ke render
  await post(env, V, { auto_video: true });
  assert.equal((await j(await post(env, `${V}/next`, {}))).data.job, null);
  assert.equal((await post(env, `${V}/next`, { id })).status, 409);
  for (const action of ["ulang", "tolak", "lepas"]) assert.equal((await post(env, V, { id, action })).status, 409);
  assert.deepEqual((await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data.scripts, []);
  // runner "terbit" mengambil teks yang ditulis admin
  const job = (await j(await post(env, `${V}/next`, { id, peek: true }))).data.job;
  assert.deepEqual([job.meta.title, job.meta.description, job.meta.tags], ["PIK 2 b Dulunya Pabrik Kaleng", isi.description, ["PIK 2", "properti", "sejarah"]]);
  const real = globalThis.fetch; let sent; globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return new Response(null, { status: 204 }); };
  try { assert.equal((await post(env, V, { id, action: "setujui" })).status, 200); } finally { globalThis.fetch = real; }
  assert.deepEqual(sent.inputs, { job_id: id, publish: "true" });
  await post(env, `${V}/done`, { id, ok: true, youtube_id: "abcDEF12345" });
  assert.equal((await list())[0].state, "terunggah");
  // buang: catatan dan file hilang
  const id2 = (await j(await post(env, V, { jadi: { title: "Video kedua" } }))).data.id; await put(id2, mp4);
  assert.equal((await post(env, V, { id: id2, action: "buang" })).status, 200);
  assert.equal(await env.MEDIA.head(`_system/preview/${id2}.mp4`), null);
});

test("video: pratinjau dulu, tonton di admin, setujui → GitHub mengunggah file yang sama", async () => {
  const env = createEnv({ GITHUB_TOKEN: "gh-test" });
  const old = new Date(Date.now() - 25 * 3600e3).toISOString();
  const S = (id) => ({ id, title: `Kisah ${id}`, company: "PT X Tbk", hook: "H.", points: ["S."], closing: "T.", words: 120, unverified: [], audio: { at: old } });
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([S("n-p"), S("n-q")]));
  await post(env, "/api/admin/kantor/video", { auto_video: true });
  assert.equal((await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.settings.review, true, "bawaan: tinjau dulu");
  const job = (await j(await post(env, "/api/admin/kantor/video/next", {}))).data.job;
  assert.equal(job.review, true);
  // runner menyimpan MP4 + thumbnail lalu melapor pratinjau
  const mp4 = "0123456789abcdef".repeat(4);
  const put = (id, kind, body, h = {}) => call(env, `/api/admin/kantor/video/preview?id=${id}&kind=${kind}`, { method: "PUT", body, headers: { ...bearer, "content-type": "video/mp4", "content-length": String(body.length), ...h } });
  assert.equal((await call(env, "/api/admin/kantor/video/preview?id=n-p&kind=mp4", { method: "PUT", body: mp4 })).status, 401, "hanya runner/admin");
  assert.equal((await put("n-tidakada", "mp4", mp4)).status, 404);
  assert.equal((await put("n-p", "mp4", mp4, { "content-length": String(200 * 1048576) })).status, 413);
  assert.equal((await put(job.id, "mp4", mp4)).status, 200);
  assert.equal((await put(job.id, "jpg", "JPEGDATA")).status, 200);
  assert.equal((await j(await post(env, "/api/admin/kantor/video/done", { id: job.id, ok: true, preview: true, size: mp4.length,
    checks: [{ name: "Frame hitam", ok: true, note: "tidak ada" }, { name: "Kamera halus", ok: false, note: "2 goyangan" }, { name: "<b>", ok: "ya" }, "x"] }))).data.state, "pratinjau");
  let items = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items, it = items.find((x) => x.id === job.id);
  assert.equal(it.state, "pratinjau"); assert.equal(it.size, 64);
  assert.deepEqual(it.checks.slice(0, 2), [{ name: "Frame hitam", ok: true, note: "tidak ada" }, { name: "Kamera halus", ok: false, note: "2 goyangan" }]);
  assert.equal(it.checks.length, 3); assert.equal(it.checks[2].ok, false, "ok hanya bila benar-benar true");
  // naskah pratinjau tidak diambil lagi oleh antrean otomatis
  assert.equal((await j(await post(env, "/api/admin/kantor/video/next", { peek: true }))).data.job.id, "n-q");
  // admin menonton: GET penuh dan Range (untuk pemutar video)
  const g = await call(env, `/api/admin/kantor/video/preview?id=${job.id}&kind=mp4`, { headers: bearer });
  assert.equal(g.status, 200); assert.equal(g.headers.get("content-type"), "video/mp4"); assert.equal(await g.text(), mp4); assert.match(g.headers.get("cache-control"), /no-store/);
  const rg = await call(env, `/api/admin/kantor/video/preview?id=${job.id}&kind=mp4`, { headers: { ...bearer, range: "bytes=2-5" } });
  assert.equal(rg.status, 206); assert.equal(await rg.text(), "2345"); assert.equal(rg.headers.get("content-range"), "bytes 2-5/64");
  assert.equal((await call(env, `/api/admin/kantor/video/preview?id=${job.id}&kind=mp4`)).status, 401, "pratinjau privat");
  // setujui: memicu workflow publish untuk naskah itu
  const sent = [], realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init = {}) => { sent.push({ u: String(u), body: JSON.parse(init.body || "{}") }); return new Response(null, { status: 204 }); };
  try {
    assert.equal((await post(env, "/api/admin/kantor/video", { id: "n-q", action: "setujui" })).status, 409, "hanya naskah pratinjau");
    assert.equal((await post(env, "/api/admin/kantor/video", { id: job.id, action: "setujui" })).status, 200);
  } finally { globalThis.fetch = realFetch; }
  assert.equal(sent.length, 1); assert.match(sent[0].u, /actions\/workflows\/video\.yml\/dispatches$/);
  assert.deepEqual(sent[0].body, { ref: "main", inputs: { job_id: job.id, publish: "true" } });
  it = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items.find((x) => x.id === job.id);
  assert.equal(it.state, "mengunggah");
  // unggah gagal: kembali ke pratinjau dengan pesan, file tetap ada
  await post(env, "/api/admin/kantor/video/done", { id: job.id, ok: false, publish: true, error: "kuota YouTube habis" });
  it = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items.find((x) => x.id === job.id);
  assert.equal(it.state, "pratinjau"); assert.match(it.error, /kuota YouTube habis/);
  // unggah berhasil: terunggah, MP4 disimpan 7 hari (bisa diunduh), lalu dihapus otomatis
  await post(env, "/api/admin/kantor/video/done", { id: job.id, ok: true, youtube_id: "abcDEF12345" });
  assert.equal((await call(env, `/api/admin/kantor/video/preview?id=${job.id}&kind=mp4`, { headers: bearer })).status, 200);
  it = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items.find((x) => x.id === job.id);
  assert.equal(it.state, "terunggah"); assert.ok(Date.parse(it.mp4_until) - Date.now() > 6.9 * 86400e3);
  const sc = JSON.parse(await new Response((await env.MEDIA.get("_system/kantor-scripts.json")).body).text());
  sc.find((x) => x.id === job.id).video.mp4_until = new Date(Date.now() - 1000).toISOString();
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify(sc));
  it = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items.find((x) => x.id === job.id);
  assert.equal(it.mp4_until, undefined);
  assert.equal((await call(env, `/api/admin/kantor/video/preview?id=${job.id}&kind=mp4`, { headers: bearer })).status, 404, "lewat 7 hari: MP4 dihapus");
  // tolak: file dihapus, naskah ditahan
  await put("n-q", "mp4", mp4); await post(env, "/api/admin/kantor/video/done", { id: "n-q", ok: true, preview: true, size: 64 });
  await post(env, "/api/admin/kantor/video", { id: "n-q", action: "tolak" });
  items = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items;
  assert.equal(items.find((x) => x.id === "n-q").state, "ditahan");
  assert.equal((await call(env, "/api/admin/kantor/video/preview?id=n-q&kind=mp4", { headers: bearer })).status, 404);
  // tinjau bisa dimatikan: runner langsung mengunggah
  await post(env, "/api/admin/kantor/video", { review: false });
  await post(env, "/api/admin/kantor/video", { id: "n-q", action: "lepas" });
  assert.equal((await j(await post(env, "/api/admin/kantor/video/next", { id: "n-q", peek: true }))).data.job.review, false);
});

test("Adegan mengikuti narasi: ganti nama 'dengan nama', induk usaha di layar, produk bank bukan rak warung, teks layar per isi", async () => {
  const { planSegments } = await import("../video/tools/adegan.mjs");
  const lines = ["Bank digital ini ternyata sudah lahir sejak 1992.",
    "Allo Bank lahir dengan nama Bank Arta Griya, lalu setahun kemudian berganti nama menjadi Bank Harda Griya.",
    "Kini induk usahanya adalah CT Corp, yang mengarahkannya fokus ke layanan digital dan terhubung dengan ekosistem bisnis CT Corp.",
    "Produknya antara lain Allo Apps dan paylater instan, dengan modal inti 6 triliun rupiah dan kantor pusat di Jakarta.",
    "Jadi, bank digital yang terasa baru ini ternyata sudah lahir sejak 1992."];
  const job = { lines, narration: lines.join("\n\n"), onscreen: ["Sejak 1992", "Bank Arta Griya", "CT Corp", "Allo Apps"], company: { name: "PT Allo Bank Indonesia Tbk", category: "Perbankan", year: "1992", ticker: "BBHI" } };
  const words = []; let t = 0; for (const p of lines) for (const w of p.split(/\s+/)) { words.push({ w, s: t, e: t + 0.3 }); t += 0.36; }
  const segs = planSegments(job, words, Math.round(t * 30));
  assert.deepEqual(segs.map((s) => s.kind), ["sejarah", "nama", "info", "usaha", "penutup"]);
  assert.deepEqual(segs[1].names.map((n) => n.label), ["BANK ARTA GRIYA", "BANK HARDA GRIYA"]);
  assert.deepEqual(segs.map((s) => s.text).slice(0, 4), ["Sejak 1992", "Bank Arta Griya", "CT Corp", "Allo Apps"], "teks layar milik kalimat yang menyebutkannya");
  assert.deepEqual(segs[3].items, ["ALLO APPS", "PAYLATER INSTAN"], "anak kalimat 'dengan modal inti …' bukan produk");
  // perusahaan pangan tetap ke rak warung
  const food = ["Indofood besar.", "Produknya antara lain mi instan dan tepung terigu.", "Tonton lainnya."];
  const fw = food.join(" ").split(/\s+/).map((w, i) => ({ w, s: i * 0.4, e: i * 0.4 + 0.3 }));
  assert.equal(planSegments({ lines: food, narration: food.join("\n\n"), onscreen: [], company: { category: "Makanan" } }, fw, 300)[1].kind, "produk");
});

test("FYP: format seri, tagar topik, caption TikTok, pertanyaan pilihan di akhir video", async () => {
  const { uploadMeta } = await import("../src/video.js");
  const { MIN_SCRIPT_WORDS, MAX_SCRIPT_WORDS } = await import("../src/planner.js");
  assert.deepEqual([MIN_SCRIPT_WORDS, MAX_SCRIPT_WORDS], [48, 75]);
  const m = uploadMeta({ title: "Allo Bank: Bank Digital Sejak 1992", caption: "Kamu pakai Allo Bank atau bank digital lain?" },
    { id: "allo", name: "PT Allo Bank Indonesia Tbk", ticker: "BBHI", category: "Perbankan", brands: "Allo Bank, Allo Prime" }, "https://onivla.test", { name: "Kisah Perusahaan Indonesia", ep: 12 });
  assert.match(m.description, /Seri Kisah Perusahaan Indonesia #12/);
  assert.match(m.description, /#BBHI #Perbankan #AlloBank/);
  assert.match(m.tiktok, /^Allo Bank: Bank Digital Sejak 1992 \| Kisah Perusahaan Indonesia #12/);
  assert.match(m.tiktok, /#fyp/); assert.doesNotMatch(m.tiktok, /#Shorts/);
  assert.equal(m.comment, "Kamu pakai Allo Bank atau bank digital lain?");
  assert.equal(uploadMeta({ title: "X", caption: "Bukan pertanyaan." }, { name: "X" }).comment, "");
  // job: seri bernomor episode dan pertanyaan akhir; seri bisa diganti/dimatikan dari admin
  const env = createEnv();
  await post(env, "/api/admin/companies", { id: "allo", name: "PT Allo Bank Indonesia Tbk", category: "Perbankan", ticker: "BBHI", description: "d", sources: SRC, status: "published" });
  const old = new Date(Date.now() - 25 * 3600e3).toISOString();
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([
    { id: "n-lama", title: "Lama", company_id: "allo", hook: "H.", points: ["a.", "b."], closing: "c.", words: 70, unverified: [], video: { state: "terunggah", youtube_id: "x" } },
    { id: "n-allo", title: "Allo", company_id: "allo", hook: "H.", points: ["a.", "b."], closing: "c.", caption: "Kamu tim A atau tim B?", words: 70, unverified: [], audio: { at: old } }]));
  await post(env, "/api/admin/kantor/video", { auto_video: true });
  let d = (await j(await post(env, "/api/admin/kantor/video/next", { peek: true }))).data;
  assert.deepEqual(d.job.series, { name: "Kisah Perusahaan Indonesia", ep: 2 });
  assert.equal(d.job.ask, "Kamu tim A atau tim B?");
  await post(env, "/api/admin/kantor/video", { series: "" });
  d = (await j(await post(env, "/api/admin/kantor/video/next", { peek: true }))).data;
  assert.equal(d.job.series, null);
  assert.doesNotMatch(d.job.meta.description, /Seri /);
});

test("Skor FYP 1-100: naskah kuat tinggi, naskah lemah rendah dengan saran; mutu video ikut dihitung; tampil di API", async () => {
  const { fypScore } = await import("../src/fyp.js");
  const kuat = { title: "Allo Bank: Bank Digital yang Ternyata Lahir Sejak 1992", hook: "Bank digital ini ternyata sudah lahir sejak 1992.",
    points: ["Allo Bank lahir dengan nama Bank Arta Griya.", "Kini induk usahanya adalah CT Corp.", "Produknya antara lain Allo Apps."],
    closing: "Jadi, bank digital ini ternyata sudah lahir sejak 1992.", caption: "Kamu pakai Allo Bank atau bank digital lain?", words: 70, unverified: [] };
  const co = { name: "PT Allo Bank Indonesia Tbk", category: "Perbankan" };
  const a = fypScore(kuat, { company: co });
  assert.ok(a.score >= 90 && a.estimate, `skor naskah kuat ${a.score}`);
  const b = fypScore(kuat, { company: co, checks: [{ ok: true }, { ok: true }, { ok: false, name: "Kamera halus" }, { ok: true }] });
  assert.equal(b.estimate, false); assert.ok(b.score < a.score); assert.match(b.parts.find((p) => p.name === "Mutu gambar").tip, /Kamera halus/);
  const lemah = fypScore({ title: "Kisah Sebuah Perusahaan", hook: "PT X adalah salah satu perusahaan tambang terbesar yang beroperasi di wilayah timur Indonesia sejak lama sekali.",
    points: ["a"], closing: "Terima kasih.", caption: "Cerita singkat.", words: 140, unverified: ["2.300"] }, { company: { name: "PT X", category: "Pertambangan" } });
  assert.ok(lemah.score < 40, `skor naskah lemah ${lemah.score}`); assert.equal(lemah.label, "Perlu diperbaiki");
  assert.ok(lemah.parts.filter((p) => p.tip).length >= 5, "tiap kekurangan punya saran");
  // API video & kantor menyertakan skor
  const env = createEnv();
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([{ id: "n-1", ...kuat, company: co.name, company_id: "" }]));
  const v = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data;
  assert.equal(v.items[0].fyp.score, a.score);
  const k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
  assert.equal(k.scripts[0].fyp.label, a.label);
});

test("Teaser detik pertama: dipotong 5 kata, bisa disunting admin, ikut ke job video, menambah skor hook", async () => {
  const { teaserOf } = await import("../src/planner.js");
  const { fypScore } = await import("../src/fyp.js");
  assert.equal(teaserOf("  Lahir   Sejak 1992?  "), "Lahir Sejak 1992?");
  assert.equal(teaserOf("satu dua tiga empat lima enam tujuh").split(" ").length, 5);
  const base = { title: "Allo Bank: Lahir 1992", hook: "Bank digital ini ternyata sudah lahir sejak 1992.", points: ["a.", "b."], closing: "c.", words: 70, unverified: [] };
  const hk = (s) => fypScore(s, {}).parts.find((p) => p.name.startsWith("Hook"));
  assert.ok(hk({ ...base, teaser: "Lahir Sejak 1992?" }).got > hk(base).got);
  assert.match(hk(base).tip, /teaser/i);
  const env = createEnv();
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([{ id: "n-t", ...base, company: "Allo", company_id: "" }]));
  const r = await call(env, "/api/admin/kantor/script", { method: "POST", headers: { ...bearer, "content-type": "application/json" }, body: JSON.stringify({ id: "n-t", teaser: "Lahir Sejak 1992?" }) });
  assert.equal(r.status, 200);
  const saved = JSON.parse(await new Response((await env.MEDIA.get("_system/kantor-scripts.json")).body).text());
  assert.equal(saved[0].teaser, "Lahir Sejak 1992?");
  const { jobFor } = await import("../src/video.js");
  if (typeof jobFor === "function") { const jb = await jobFor(env, saved[0], {}); assert.equal(jb.teaser, "Lahir Sejak 1992?"); }
});

test("Evaluasi karyawan 2: Bagong memadatkan naskah panjang, Pragos tidak riset dobel (PT/Tbk), deskripsi & thumbnail video terunggah", async () => {
  const long = { title: "CT Corp: Konglomerat", hook: "Tahu nggak, CT Corp lahir dari toko buku?", points: Array.from({ length: 4 }, () => "CT Corp punya banyak usaha di bidang media, ritel, keuangan, dan gaya hidup yang dikenal masyarakat Indonesia sampai sekarang ini."), closing: "Kamu tahu atau belum?", words: 90, unverified: [] };
  const short = { title: "CT Corp: Lahir dari Toko Buku", teaser: "Dari Toko Buku?", hook: "Tahu nggak, CT Corp lahir dari toko buku?", points: ["CT Corp punya usaha media, ritel, dan keuangan yang dikenal masyarakat.", "Usahanya terus bertambah dari tahun ke tahun di banyak kota.", "Kini namanya dikenal hampir semua orang di seluruh penjuru Indonesia, dari kota sampai desa."], closing: "Jadi, toko buku itu jadi raksasa. Kamu tahu atau belum?" };
  const env = createEnv({ AI: { run: async () => ({ response: short }) } });
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([{ id: "n-ct", ...long, company: "CT Corp", company_id: "", audio: { at: "x", chars: 10 } }]));
  const dr = (await j(await post(env, "/api/admin/kantor/script", { id: "n-ct", action: "padatkan" }))).data;
  assert.equal(dr.draft, true, "usulan dulu, belum disimpan");
  const still = JSON.parse(await new Response((await env.MEDIA.get("_system/kantor-scripts.json")).body).text())[0];
  assert.equal(still.words, 90); assert.ok(still.audio, "naskah lama utuh sebelum disetujui");
  const r = (await j(await post(env, "/api/admin/kantor/script", { id: "n-ct", action: "padatkan", save: true }))).data;
  assert.ok(r.words >= 48 && r.words <= 75, `${r.words} kata`); assert.equal(r.teaser, "Dari Toko Buku?"); assert.equal(r.audio, undefined, "audio lama dilepas karena narasi berubah");
  // AI memadatkan terlalu jauh → ditolak, naskah tidak diubah
  const env3 = createEnv({ AI: { run: async () => ({ response: { ...short, points: ["Pendek.", "Sekali."], closing: "Ya?" } }) } });
  await env3.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([{ id: "n-ct", ...long, company: "CT Corp", company_id: "" }]));
  assert.equal((await post(env3, "/api/admin/kantor/script", { id: "n-ct", action: "padatkan" })).status, 502);
  const { teaserOf } = await import("../src/planner.js");
  assert.equal(teaserOf("Lahir 1987?','onscreen':["), "Lahir 1987?");
  // Pragos: "PT Allo Bank Indonesia Tbk" sudah ada → "Allo Bank Indonesia" ditolak
  await post(env, "/api/admin/companies", { id: "allo", name: "PT Allo Bank Indonesia Tbk", category: "Bank", description: "Bank.", story: "Bank.", sources: SRC, status: "published" });
  const q = await post(env, "/api/admin/kantor/queue", { name: "Allo Bank Indonesia" });
  assert.equal(q.status, 409);
  // video terunggah: judul, deskripsi, tag siap salin
  await env.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([{ id: "n-a", title: "Allo Bank: Lahir 1992", company: "PT Allo Bank Indonesia Tbk", company_id: "allo", hook: "H.", points: ["a.", "b."], closing: "c.", caption: "Kamu tim A atau B?", words: 60, unverified: [], video: { state: "terunggah", youtube_id: "Rwr6ysQOmH8", at: new Date().toISOString() } }]));
  const v = (await j(await call(env, "/api/admin/kantor/video", { headers: bearer }))).data.items[0];
  assert.match(v.yt_title, /#Shorts/); assert.match(v.description, /Kamu tim A atau B\?/); assert.ok(v.tags.includes("OnivLa"));
});

test("Evaluasi karyawan 3 (mutu): sumber salah perusahaan, konten kembar, janji judul, kategori, judul tanggal", async () => {
  const m = await import("../src/mutu.js");
  // Pragos: kasus nyata yang pernah salah
  const free = "PT Freeport Indonesia (PTFI) adalah perusahaan tambang mineral afiliasi dari Freeport-McMoRan dan Mineral Industri Indonesia (MIND ID).";
  assert.equal(m.sourceFit("PT Mineral Industri Indonesia (Persero)", "Freeport Indonesia", free).ok, false, "hanya disebut sebagai pemilik");
  assert.equal(m.sourceFit("PT Mineral Industri Indonesia (Persero)", "MIND ID", "PT Mineral Industri Indonesia (Persero) atau MIND ID adalah holding industri pertambangan BUMN.").ok, true, "nama resmi di kalimat pertama");
  assert.equal(m.sourceFit("Pantai Indah Kapuk Dua", "Pantai Indah Kapuk", "Pantai Indah Kapuk adalah kawasan permukiman di Jakarta yang dikembangkan perusahaan Agung Sedayu.").ok, false);
  assert.equal(m.sourceFit("Pantai Indah Kapuk Dua", "Pantai Indah Kapuk 2", "PT Pantai Indah Kapuk Dua Tbk adalah perusahaan properti di Indonesia.").ok, true, "Dua = 2");
  assert.equal(m.sourceFit("Astra", "Astra Agro Lestari", "PT Agro Contoh adalah perusahaan perkebunan di Indonesia.").ok, false, "perusahaan segrup");
  assert.equal(m.sourceFit("Salim Group", "Sudono Salim", "Sudono Salim (lahir 1916) adalah seorang pengusaha pendiri perusahaan Salim Group.").ok, false, "orang");
  assert.equal(m.sourceFit("Unilever Indonesia", "Unilever", "Unilever adalah perusahaan barang konsumsi multinasional asal Britania Raya.").ok, false, "induk global");
  assert.equal(m.sourceFit("PT Bank Central Asia Tbk", "Bank Central Asia", "PT Bank Central Asia Tbk atau BCA adalah bank swasta di Indonesia.").ok, true);
  assert.equal(m.sourceFit("PT Indofood Sukses Makmur Tbk", "Indofood CBP", "Indofood CBP Sukses Makmur adalah anak usaha Indofood Sukses Makmur. Perusahaan ini berkantor pusat di Jakarta.").ok, false, "induk ≠ anak usaha");
  assert.deepEqual(m.rankTitles("Agung Sedayu Group", ["Sugianto Kusuma", "Agung Sedayu Realestat Indonesia", "Agung Sedayu Group"])[0], "Agung Sedayu Group");
  // kategori
  assert.equal(m.tidyCategory("-Properti-Real-Estat"), "Properti Real Estat");
  assert.equal(m.tidyCategory("makanan dan minuman", ["Makanan & Minuman"]), "Makanan & Minuman");
  // judul
  assert.equal(m.emptyTitle("16 Desember 2026"), true); assert.equal(m.emptyTitle("VID_20261216"), true); assert.equal(m.emptyTitle("Kisah 1990"), false);
  assert.match(m.titleGap("Laba PT Contoh", "Perusahaan tambang.")[0], /tidak menyebut angkanya/); assert.deepEqual(m.titleGap("Laba PT Contoh", "Laba bersihnya Rp5 triliun."), []);
  assert.match(m.titleGap("5 Fakta Contoh", "## A\n\nx\n\n## B\n\ny")[0], /hanya memuat 2/);
  // Giman
  assert.deepEqual(["Pemerintah Indonesia", "PT Astra Honda Motor", "Keluarga Hartono", "Djarum"].map(m.queueable), [false, true, false, true]);
});

test("Evaluasi karyawan 3 (alur): Tedy menandai yang sudah tayang, Bagong tidak menulis kembar, terbit otomatis dibatalkan", async () => {
  const { factCheck, publishedFixes, pendingChecks } = await import("../src/factcheck.js");
  const { draftCompanyArticle } = await import("../src/article.js");
  const { autoPublish } = await import("../src/growth.js");
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => { u = String(u);
    if (u.includes("action=raw")) return new Response("");
    if (u.includes("wikipedia.org/w/api.php")) return Response.json({ query: { pages: [{ title: "Freeport Indonesia", extract: "PT Freeport Indonesia adalah perusahaan tambang yang sahamnya dimiliki Mineral Industri Indonesia. ".repeat(4) }] } });
    return new Response("", { status: 404 }); };
  const body = Array.from({ length: 40 }, (_, i) => { const k = String.fromCharCode(97 + i % 26) + (i > 25 ? "z" : "y"); return `Bagian${k} menjelaskan pokok${k} tentang usaha${k} tambang lewat contoh${k} sederhana.`; }).join(" ");
  const asks = [];
  const AI = { run: async (m, input) => { const s = input.messages[0].content; if (s.includes("pemeriksa fakta")) return { response: { issues: [] } }; asks.push(input.messages[1].content); return { response: { title: "Kisah Mineral Industri Indonesia", summary: "Ringkasan tentang perusahaan tambang milik negara di Indonesia ini.", body } }; } };
  try {
    const env = createEnv({ AI });
    await post(env, "/api/admin/companies", { id: "mind", name: "PT Mineral Industri Indonesia (Persero)", category: "Pertambangan", description: "Perusahaan tambang.", story: "Holding tambang. " + body, sources: [{ title: "W", url: "https://id.wikipedia.org/wiki/Freeport_Indonesia" }], status: "published" });
    const c = await factCheck(env, "companies", "mind");
    assert.equal(c.mismatch, true); assert.match(c.format[0], /Sumber salah perusahaan/);
    // artikel ikut tertahan karena profilnya bersumber salah
    const a = await draftCompanyArticle(env, "mind"); const n = asks.length;
    const ca = await factCheck(env, "insights", a.id);
    assert.equal(ca.verdict, "perlu dicek"); assert.match(ca.format[0], /sumber yang salah/);
    // artikel kedua yang kembar ditolak dan tidak disimpan
    await assert.rejects(draftCompanyArticle(env, "mind"), /Artikel serupa sudah ada/); assert.ok(asks.length > n);
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM insights").get().n, 1);
    // daftar perbaikan di admin; setelah diedit, menunggu cek ulang
    const k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data;
    assert.deepEqual(k.fixes.map((x) => [x.type, x.id, x.urgent]), [["companies", "mind", true]]);
    assert.doesNotMatch(JSON.stringify(await j(await call(env, "/api/kantor"))), /Sumber salah/, "temuan tidak bocor ke halaman publik");
    await env.DB.prepare("UPDATE companies SET updated_at='2030-01-01 00:00:00' WHERE id='mind'").run();
    assert.deepEqual(await publishedFixes(env), []);
    assert.ok((await pendingChecks(env)).some((x) => x.id === "mind"), "yang diedit dicek ulang");
    // terbit otomatis: lolos dulu, lalu ada artikel kembar yang terbit lebih dulu → batal
    await env.DB.prepare("INSERT INTO insights (id,title,summary,body,company,sources,status,created_at) VALUES ('x1','Kisah Mineral Industri Indonesia','s',?,'PT Mineral Industri Indonesia (Persero)',?,'published','2020-01-01 00:00:00')").bind(body, JSON.stringify([{ url: "https://a.test" }])).run();
    const row = env.DB.raw.prepare("SELECT * FROM insights WHERE id=?").get(a.id);
    await env.MEDIA.put("_system/kantor-log.json", JSON.stringify([{ at: "2026-01-01", agent: "penulis", text: "Draft", ref: { type: "insights", id: a.id } }]));
    await env.MEDIA.put("_system/kantor-checks.json", JSON.stringify({ [`insights:${a.id}`]: { v: 2, verdict: "lolos", format: [], issues: [], at: "2026-01-01T00:00:00Z", updated_at: row.updated_at || row.created_at } }));
    assert.deepEqual(await autoPublish(env, { now: Date.now() + 48 * 3600e3 }), []);
    assert.equal(env.DB.raw.prepare("SELECT status FROM insights WHERE id=?").get(a.id).status, "draft");
  } finally { globalThis.fetch = real; }
});

test("Evaluasi karyawan 3 (Petrok & Pragos): unggahan ulang jadi draft, tautan dari deskripsi, judul tanggal, Wikipedia sibuk dicoba lagi", async () => {
  const { syncYouTube, matchDescription, matchCompany } = await import("../src/youtube.js");
  const { runResearchQueue, readQueue, queueEdit, findSources, fillFromLead } = await import("../src/agents.js");
  const real = globalThis.fetch;
  const e = (id, title, desc) => `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><link rel="alternate" href="https://www.youtube.com/shorts/${id}"/><published>2026-12-20T10:00:00+00:00</published><media:group><media:description>${desc}</media:description></media:group></entry>`;
  let feed = `<feed>${e("CCCCCCCCCCC", "16 Desember 2026", "Siapa sangka minimarket ini awalnya warung kelontong. Kini gerainya banyak.")}${e("BBBBBBBBBBB", "Gedung yang Tidak Boleh Mati", "Kedua. #DCII")}${e("AAAAAAAAAAA", "Gedung yang Tidak Boleh Mati", "Profil lengkap DCI: https://x.test/companies/dci")}</feed>`;
  globalThis.fetch = async (u) => { u = String(u); if (u.includes("youtube.com/feeds")) return new Response(feed); if (u.includes("wikipedia")) return new Response("<html>slow down</html>", { status: 429 }); return new Response("", { status: 404 }); };
  try {
    const env = createEnv({ YT_CHANNEL_ID: "UC" + "d".repeat(22) });
    await post(env, "/api/admin/companies", { id: "dci", name: "DCI Indonesia Tbk", ticker: "DCII", category: "Teknologi", description: "d", sources: SRC, status: "published" });
    await env.DB.prepare("INSERT INTO videos (id,title,url,description,status) VALUES ('lama','17 Desember 2026','https://www.youtube.com/shorts/DDDDDDDDDDD','Cerita bank digital yang lahir sejak lama. Lanjut.','published')").run();
    feed = feed.replace("</feed>", e("DDDDDDDDDDD", "17 Desember 2026", "Cerita bank digital yang lahir sejak lama.") + "</feed>");
    const r = await syncYouTube(env); assert.equal(r.ok, true, r.error);
    assert.deepEqual(r.imported.map((x) => [x.yt[0], x.status, x.company, x.twin || ""]), [["A", "published", "DCI Indonesia Tbk", ""], ["B", "draft", "DCI Indonesia Tbk", "gedung-yang-tidak-boleh-mati"], ["C", "published", "", ""]]);
    assert.equal(r.imported[2].title, "Siapa sangka minimarket ini awalnya warung kelontong");
    assert.deepEqual(r.retitled, [{ id: "lama", title: "Cerita bank digital yang lahir sejak lama" }]);
    const cos = [{ id: "bca", name: "PT Bank Central Asia Tbk" }, { id: "allo", name: "PT Allo Bank Indonesia Tbk", ticker: "BBHI" }];
    assert.equal(matchCompany("Allo Bank: Bank Digital Sejak 1992", cos).id, "allo", "kata umum 'Bank' tidak bikin seri");
    assert.equal(matchDescription("Bersama PT Bank Central Asia Tbk dan PT Allo Bank Indonesia Tbk", cos), null, "dua perusahaan → tidak ditebak");
    // Wikipedia membatasi permintaan: tetap antre, gagal setelah 3 kali
    await queueEdit(env, { name: "Djarum" });
    for (const s of ["antre", "antre", "gagal"]) { await runResearchQueue(env, { max: 1 }); assert.equal((await readQueue(env)).items[0].status, s); }
    // artikel tentang perusahaan lain ditolak walau satu kata namanya sama
    globalThis.fetch = async (u) => { u = String(u);
      if (u.includes("list=search")) return Response.json({ query: { search: [{ title: "Freeport Indonesia" }] } });
      return Response.json({ query: { pages: [{ title: "Freeport Indonesia", extract: "PT Freeport Indonesia adalah perusahaan tambang milik Mineral Industri Indonesia. ".repeat(5) }] } }); };
    await assert.rejects(findSources("PT Mineral Industri Indonesia (Persero)"), /bukan tentang/);
    const v = fillFromLead({}, { url: "https://id.wikipedia.org/wiki/X", text: "PT Contoh Jaya (Persero) adalah badan usaha milik negara yang didirikan oleh Budi Santoso pada 1990. Perusahaan ini berkantor pusat di Jakarta Selatan, Indonesia. Lalu tumbuh." });
    assert.deepEqual(v, { headquarters: "Jakarta Selatan, Indonesia", founder: "Budi Santoso", ownership: "bumn" });
  } finally { globalThis.fetch = real; }
});

test("Target FYP: penonton dicatat per umur video, mentok dikenali, Bagong belajar dan memilih pembuka terkuat yang bersumber", async () => {
  const { recordViews, targetReport, targetTips, lessons, TARGET_VIEWS } = await import("../src/target.js");
  const { parseFeed } = await import("../src/youtube.js");
  const { emptyTitle } = await import("../src/mutu.js");
  const { nextJob } = await import("../src/video.js");
  const now = Date.parse("2026-12-23T06:00:00Z"), ago = (h) => new Date(now - h * 3600e3).toISOString();
  const p = parseFeed('<entry><yt:videoId>AAAAAAAAAAA</yt:videoId><title>A</title><published>2026-12-20T10:00:00+00:00</published><media:starRating count="7" average="5"/><media:statistics views="1200"/></entry>')[0];
  assert.deepEqual([p.published, p.publishedAt, p.views, p.likes], ["2026-12-20", "2026-12-20T10:00:00+00:00", 1200, 7]);
  assert.equal(emptyTitle("sejarah alfamart, alfamart, djoko susanto, kisah sukses"), true, "deretan kata kunci"); assert.equal(emptyTitle("Gojek, Grab, dan Maxim: Siapa Menang?"), false);
  const env = createEnv();
  const feed = [1705, 1484, 1462, 1443, 1152].map((views, i) => ({ id: "V" + i, title: `Kisah ${i}`, publishedAt: ago(100 + i * 24), views })).concat([{ id: "N1", title: "Baru", publishedAt: ago(25), views: 900 }, { id: "N2", title: "Baru 2", publishedAt: ago(24.5), views: 800 }]);
  const st = await recordViews(env, feed, now);
  assert.equal(st.videos.N1.h24, 900); assert.equal(st.videos.V0.h24, undefined, "video lama tidak diberi angka 24 jam karangan");
  const r = targetReport(st, now);
  assert.deepEqual([r.judged, r.hits, r.median, r.max, r.flat, r.close], [5, 0, 1462, 1705, true, true]);
  assert.match(targetTips(r).join(" "), /tidak meneruskan.*6 jam/); assert.match(await lessons(env, now), /MENTOK[\s\S]*Kisah 0/);
  const k = (await j(await call(env, "/api/admin/kantor", { headers: bearer }))).data; assert.equal(k.fyp_target.target, TARGET_VIEWS);
  assert.doesNotMatch(JSON.stringify(await j(await call(env, "/api/kantor"))), /fyp_target|MENTOK/, "tidak tampil publik");
  await recordViews(env, [{ ...feed[0], views: 6000 }], now + 3600e3);
  assert.match(await lessons(env, now + 3600e3), /TEMBUS/);

  // Bagong: pembuka berangka karangan dibuang, yang ditolak pemeriksa dilewati, sisanya yang terkuat dipakai
  const pts = ["Allo Bank lahir dengan nama Bank Arta Griya di Jakarta dan melayani banyak nasabah kecil.", "Namanya lalu berganti lagi menjadi Bank Harda Internasional sebelum pemiliknya ikut berganti juga.", "Sekarang bank itu melayani nasabahnya lewat aplikasi dan menjadi bagian dari CT Corp."];
  const base = { title: "Kisah Allo Bank", hook: "Allo Bank melayani nasabah lewat aplikasi di ponsel.", points: pts, closing: "Itulah cerita Allo Bank. Kamu sudah pakai atau belum?", onscreen: [], caption: "Kamu pakai Allo Bank atau bank lain?", teaser: "Allo Bank" };
  const opt = (hook, title) => ({ hook, title, teaser: "Dulu Bukan Ini?", closing: "Ternyata bank digital itu dulu bernama lain. Kamu sudah tahu atau belum?" });
  const seen = [];
  const AI = { run: async (m, input) => { const sys = input.messages[0].content, u = input.messages[1].content;
    if (sys.includes("penyunting pembuka")) return { response: { options: [opt("Bank ini ternyata rugi 900 miliar, tapi malah bertahan?", "Allo Bank: Ternyata Rugi 900 Miliar"), opt("Bank digital ini ternyata hampir bangkrut dulu?", "Allo Bank: Ternyata Hampir Bangkrut"), opt("Bank digital ini ternyata dulu bernama lain.", "Allo Bank: Ternyata Dulu Bernama Lain")] } };
    if (sys.includes("pemeriksa fakta")) { seen.push(u); return { response: { issues: /hampir bangkrut/i.test(u.split("BUKTI")[0]) ? [{ claim: "hampir bangkrut", reason: "tidak ada" }] : [] } }; }
    return { response: base }; } };
  const e2 = createEnv({ AI });
  await post(e2, "/api/admin/companies", { id: "allo", name: "PT Allo Bank Indonesia Tbk", category: "Perbankan", description: pts.join(" "), sources: SRC, status: "published" });
  const s = (await j(await post(e2, "/api/admin/kantor/script", { company: "allo" }))).data;
  assert.equal(s.hook, "Bank digital ini ternyata dulu bernama lain."); assert.deepEqual(s.points, pts); assert.deepEqual(s.unverified, []);
  assert.ok(seen.every((x) => !/900 miliar/.test(x)), "angka karangan tidak pernah sampai tahap akhir");
  // render: naskah siap berskor tertinggi lebih dulu
  const au = { at: ago(30) };
  await e2.MEDIA.put("_system/video-settings.json", JSON.stringify({ auto_video: true }));
  await e2.MEDIA.put("_system/kantor-scripts.json", JSON.stringify([{ id: "lemah", ...base, words: 60, unverified: [], audio: au }, { id: "kuat", ...s, id2: 1, words: 60, audio: au }].map((x, i) => ({ ...x, id: ["lemah", "kuat"][i] }))));
  assert.equal((await nextJob(e2, { now, peek: true })).job.id, "kuat");
});

test("Naskah FYP: Pragos menyalin momen menegangkan, Tedy membaca seluruh naskah, jenis pembuka dibandingkan", async () => {
  const { tenseMoments } = await import("../src/mutu.js");
  const { openings, fypTarget, recordViews } = await import("../src/target.js");
  const wiki = "PT Contoh Jaya Tbk adalah perusahaan kopi di Indonesia. Perusahaan ini berkantor pusat di Jakarta dan punya banyak gerai. Pada 1998, Contoh Jaya hampir bangkrut karena krisis moneter melanda negara. Direkturnya menjadi tersangka korupsi setelah perusahaan bangkrut pada tahun itu juga. Perusahaan ini semula bernama Warung Kopi Bu Sri di Bandung.";
  assert.deepEqual(tenseMoments(wiki), ["Pada 1998, Contoh Jaya hampir bangkrut karena krisis moneter melanda negara.", "Perusahaan ini semula bernama Warung Kopi Bu Sri di Bandung."], "paling dramatis dulu; perkara hukum tidak dipakai");
  const real = globalThis.fetch; let title = "Contoh Jaya";
  globalThis.fetch = async (u) => String(u).includes("action=raw") ? new Response("") : Response.json({ query: { pages: [{ title, extract: (title === "Contoh Jaya" ? wiki : wiki.replaceAll("Contoh Jaya", "Usaha Lain")) }] } });
  try {
    const mk = (extra) => ({ title: "Contoh Jaya: Ternyata Pernah Hampir Bangkrut", teaser: "Hampir Bangkrut?", hook: "Kedai kopi ini ternyata pernah hampir bangkrut tahun 1998?", points: ["Awalnya usaha ini cuma warung kecil bernama Warung Kopi Bu Sri di Bandung.", extra, "Sekarang kantor pusatnya ada di Jakarta dan gerainya sudah banyak di mana-mana."], closing: "Ternyata kedai kopi yang hampir bangkrut itu selamat. Kamu tim kopi susu atau kopi hitam?", onscreen: [], caption: "Kamu tim kopi susu atau kopi hitam?" });
    const asks = [];
    const AI = { run: async (m, input) => { const sys = input.messages[0].content, u = input.messages[1].content; asks.push(u);
      if (sys.includes("penyunting pembuka")) return { response: { options: [] } };
      if (sys.includes("pemeriksa fakta")) return { response: { issues: /diselamatkan Jepang/.test(u.split("BUKTI")[0]) ? [{ claim: "diselamatkan Jepang", reason: "tidak ada di bukti" }] : [] } };
      return { response: mk(u.startsWith("PERBAIKI") ? "Lalu krisis moneter datang dan usahanya nyaris habis dalam waktu singkat sekali." : "Lalu krisis moneter datang dan usahanya diselamatkan Jepang dalam waktu singkat sekali.") }; } };
    const env = createEnv({ AI });
    await post(env, "/api/admin/companies", { id: "contoh", name: "PT Contoh Jaya Tbk", category: "Kopi", description: "Perusahaan kopi.", sources: [{ title: "W", url: "https://id.wikipedia.org/wiki/Contoh_Jaya" }], status: "published" });
    const s = (await j(await post(env, "/api/admin/kantor/script", { company: "contoh" }))).data;
    assert.match(asks[0], /Momen menegangkan[\s\S]*hampir bangkrut/); assert.equal(s.moments.length, 2);
    assert.doesNotMatch(s.points.join(" "), /Jepang/, "klaim karangan tanpa angka pun dibetulkan"); assert.deepEqual(s.issues, []);
    assert.deepEqual(s.unverified, [], "1998 ada di momen sumber");
    const ed = (await j(await call(env, "/api/admin/kantor/script", { method: "POST", headers: { ...bearer, "content-type": "application/json" }, body: JSON.stringify({ id: s.id, teaser: "Nyaris Tutup?" }) }))).data;
    assert.deepEqual(ed.unverified, [], "disunting: angka dari momen tetap dikenal");
    title = "Usaha Lain"; asks.length = 0;
    const s2 = (await j(await post(env, "/api/admin/kantor/script", { company: "contoh" }))).data;
    assert.equal(s2.moments, undefined, "sumber perusahaan lain tidak dipakai");
    // jenis pembuka: baru disebut terbaik bila buktinya cukup
    const now = Date.now(), old = new Date(now - 100 * 3600e3).toISOString();
    const sc = (n) => Array.from({ length: n * 2 }, (_, i) => ({ id: "s" + i, title: "x", hook: "h", points: [], opening: i % 2 ? "hampir gagal" : "angka mengejutkan", video: { state: "terunggah", youtube_id: "Y" + i } }));
    const e2 = createEnv(); await recordViews(e2, Array.from({ length: 6 }, (_, i) => ({ id: "Y" + i, title: "x", publishedAt: old, views: i % 2 ? 3000 : 1200 })), now);
    await e2.MEDIA.put("_system/kantor-scripts.json", JSON.stringify(sc(2)));
    assert.ok(!(await openings(e2, now)).some((o) => o.best), "2 video per jenis belum cukup");
    await e2.MEDIA.put("_system/kantor-scripts.json", JSON.stringify(sc(3)));
    const t = await fypTarget(e2, now); assert.deepEqual([t.openings[0].name, t.openings[0].best], ["hampir gagal", true]); assert.match(t.tips[0], /hampir gagal/); assert.equal(t.next, null);
  } finally { globalThis.fetch = real; }
});
