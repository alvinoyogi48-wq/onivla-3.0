// Bursa Pemain (game Juragan Saham): bursa antar pemain asli dan papan skor mingguan.
// Pengaman skor: tidak ada angka dari HP pemain yang dipercaya. Uang, harga, dan transaksi dihitung di sini.
// Harga memakai kolam likuiditas (uang x saham tetap), jadi membeli menaikkan harga dan menjual menurunkannya.
import { json, fail } from "./util.js";
import { clientIp } from "./auth.js";
import { hasEkstrem, papanEkstrem, ekstremPapanCache } from "./ekstrem.js";

export const ATURAN = { modal: 1e8, biaya: 0.003, porsi: 0.25, jeda: 2, tahan: 120, akun: 10, usaha: 300, tikMenit: 10, minTransaksi: 3 };
const KOLAM = { uang: 5e8, saham: 5e5 };
const SEKTOR = 11, JEJAK = 24;
// Dimainkan komputer supaya bursa tidak kosong saat pemain masih sedikit. Ditandai "Komputer" di layar.
const RUMAH = [["Kopi Pagi", "KOPIP", 3], ["Bakso Komet", "KOMET", 3], ["Surya Kampung", "SURYK", 1], ["Robot Rajin", "RAJIN", 2], ["Kos Bahagia", "KOSBA", 4], ["Paket Kilat", "KILAT", 5], ["Emas Sungai", "SUNGA", 0], ["Sekrup Jaya", "SEKRU", 6], ["Batik Keren", "BATKR", 7], ["Koperasi Maju", "KOPMA", 8], ["Jembatan Kita", "JEMBA", 9], ["Klinik Ramah", "KLINI", 10]];
const KASAR = /anjing|bangsat|kontol|memek|ngentot|jancok|asu\b|babi\b|goblok|tolol|pepek|peler|lonte|pelacur|perek|bajingan|kampret|setan|fuck|shit|bitch|nigg|porn|bokep|sex|nazi|hitler|judi|slot|gacor|togel/i;
const RESMI = /onivla|alvino|admin|komputer|stockbit|\bbei\b|\bidx\b|\bojk\b/i;

const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const acak = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (t) => hex(await crypto.subtle.digest("SHA-256", enc.encode(t)));
/** Senin WIB pada minggu berjalan, mis. "2026-12-21". */
export const mingguKe = (now = Date.now(), mundur = 0) => { const d = new Date(now + 7 * 3600e3 - mundur * 7 * 86400e3); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const tutupPada = (now) => Date.parse(mingguKe(now, -1) + "T00:00:00Z") - 7 * 3600e3;
/** Sidik jaringan satu arah; kuncinya rahasia server dan minggunya ikut dihitung, jadi tidak bisa dilacak balik atau antar minggu. */
async function jaringan(request, env, m) {
  const k = await crypto.subtle.importKey("raw", enc.encode(String(env.ADMIN_TOKEN)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(`game:${m}:${clientIp(request)}`))).slice(0, 24);
}
const rapikan = (v) => String(v ?? "").normalize("NFKC").replace(/[^\p{L}\p{N} .-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 22);
const longgar = (n) => n.toLowerCase().replace(/0/g, "o").replace(/[1!]/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t");
export function cekNama(v) {
  const n = rapikan(v), rapat = longgar(n).replace(/[ .-]/g, "");
  if (n.length < 3) return { salah: "Nama minimal 3 huruf." };
  if (KASAR.test(longgar(n)) || KASAR.test(rapat)) return { salah: "Nama itu tidak bisa dipakai. Pilih yang lain ya." };
  if (RESMI.test(longgar(n)) || /onivla|alvino|admin/.test(rapat)) return { salah: "Nama itu dipakai resmi. Pilih yang lain ya." };
  return { nama: n };
}

const siapCache = new WeakMap();
/** Tabel game sudah ada (migrasi 0007)? */
export async function hasBursa(env) {
  const c = siapCache.get(env.DB);
  if (c && (c.ok || Date.now() - c.at < 30000)) return c.ok;
  let ok = false;
  try { await env.DB.prepare("SELECT jaga FROM game_transaksi LIMIT 0").all(); ok = true; } catch { /* belum dimigrasi */ }
  siapCache.set(env.DB, { ok, at: Date.now() });
  return ok;
}
export const bursaCache = siapCache;

const normal = () => { const u = crypto.getRandomValues(new Uint32Array(2)); return Math.sqrt(-2 * Math.log((u[0] + 1) / 4294967297)) * Math.cos(2 * Math.PI * u[1] / 4294967296); };
const harga = (p, f) => p.uang / p.saham * f;

/** Membuka minggu baru (semua mulai dari modal yang sama) dan menggerakkan harga tiap 10 menit saat ada yang melihat. */
async function keadaan(env, now) {
  const m = mingguKe(now), tik = Math.floor(now / (ATURAN.tikMenit * 60e3)), DB = env.DB;
  let w = await DB.prepare("SELECT * FROM game_minggu WHERE minggu = ?").bind(m).first();
  if (!w) {
    const lama = mingguKe(now, 4);
    await DB.batch([
      ...RUMAH.map(([n, k, s]) => DB.prepare("INSERT OR IGNORE INTO game_usaha (id, pemain, nama, kode, sektor, dibuat) VALUES (?, ?, ?, ?, ?, ?)").bind("u" + k.toLowerCase(), "komputer-" + k.toLowerCase(), n, k, s, now)),
      DB.prepare(`INSERT OR IGNORE INTO game_pasar (minggu, usaha, uang, saham) SELECT ?, u.id, ?, ? FROM game_usaha u LEFT JOIN game_pemain p ON p.id = u.pemain
        WHERE u.sembunyi = 0 AND (p.id IS NULL OR (p.sembunyi = 0 AND p.aktif >= ?)) ORDER BY (p.id IS NULL) DESC, p.aktif DESC LIMIT ?`).bind(m, KOLAM.uang, KOLAM.saham, mingguKe(now, 2), ATURAN.usaha),
      DB.prepare("INSERT OR IGNORE INTO game_minggu (minggu, tik, faktor, jejak) VALUES (?, ?, '{}', '{}')").bind(m, tik - 36),
      // Hanya data permainan yang lebih tua dari 4 minggu.
      ...["game_transaksi", "game_milik", "game_dompet", "game_pasar", "game_minggu"].map((t) => DB.prepare(`DELETE FROM ${t} WHERE minggu < ?`).bind(lama)),
    ]);
    w = await DB.prepare("SELECT * FROM game_minggu WHERE minggu = ?").bind(m).first();
  }
  let F = JSON.parse(w.faktor), J = JSON.parse(w.jejak);
  const P = (await DB.prepare(`SELECT g.usaha, g.uang, g.saham, g.ver, u.nama, u.kode, u.sektor, u.pemain, u.sembunyi, p.nama AS pemilik, p.jaringan, p.sembunyi AS psembunyi
    FROM game_pasar g JOIN game_usaha u ON u.id = g.usaha LEFT JOIN game_pemain p ON p.id = u.pemain WHERE g.minggu = ?`).bind(m).all()).results || [];
  if (tik > w.tik) {
    const n = Math.min(144, tik - w.tik), f2 = {}, j2 = {};
    for (const p of P) {
      const f = F[p.usaha] || 1, b = Math.exp(normal() * 0.012 * Math.sqrt(n) - Math.log(f) * Math.min(1, 0.004 * n));
      f2[p.usaha] = +Math.min(3, Math.max(0.35, f * b)).toFixed(5);
      j2[p.usaha] = [...(J[p.usaha] || [1000]), Math.round(harga(p, f2[p.usaha]))].slice(-JEJAK);
    }
    const r = await DB.prepare("UPDATE game_minggu SET tik = ?, faktor = ?, jejak = ? WHERE minggu = ? AND tik = ?").bind(tik, JSON.stringify(f2), JSON.stringify(j2), m, w.tik).run();
    if (r.meta && r.meta.changes) { F = f2; J = j2; }
    else { const v = await DB.prepare("SELECT faktor, jejak FROM game_minggu WHERE minggu = ?").bind(m).first(); F = JSON.parse(v.faktor); J = JSON.parse(v.jejak); }
  }
  return { m, F, J, P };
}

export async function kenali(request, env) {
  const [id, kunci] = String(request.headers.get("x-pemain") || "").split(".");
  if (!/^p[0-9a-f]{16}$/.test(id || "") || !/^[0-9a-f]{48}$/.test(kunci || "")) return null;
  const p = await env.DB.prepare("SELECT * FROM game_pemain WHERE id = ?").bind(id).first();
  return p && p.kunci_hash === await sha(kunci) ? p : null;
}
async function dompet(env, m, pemain, request) {
  const q = () => env.DB.prepare("SELECT * FROM game_dompet WHERE minggu = ? AND pemain = ?").bind(m, pemain).first();
  let d = await q();
  if (!d) {
    await env.DB.batch([env.DB.prepare("INSERT OR IGNORE INTO game_dompet (minggu, pemain, uang) VALUES (?, ?, ?)").bind(m, pemain, ATURAN.modal), env.DB.prepare("UPDATE game_pemain SET aktif = ?, jaringan = ? WHERE id = ?").bind(m, await jaringan(request, env, m), pemain)]);
    d = await q();
  }
  return d;
}
/** Nilai kalau dijual sekarang juga, jadi harga yang dikerek sendiri tidak ikut terhitung penuh. */
const cair = (p, f, n) => f * p.uang * n / (p.saham + n) * (1 - ATURAN.biaya);

const papanCache = new WeakMap();
async function hitungPapan(env, m, now, segar) {
  let K = papanCache.get(env.DB); if (!K) papanCache.set(env.DB, K = new Map());
  const c = K.get(m); if (c && !segar && now - c.at < 30000) return c.L;
  const DB = env.DB, w = await DB.prepare("SELECT faktor FROM game_minggu WHERE minggu = ?").bind(m).first();
  if (!w) return [];
  const F = JSON.parse(w.faktor), sql = (s) => DB.prepare(s).bind(m).all().then((r) => r.results || []);
  const [D, M, P] = await Promise.all([
    sql("SELECT d.pemain, d.uang, d.transaksi, p.nama FROM game_dompet d JOIN game_pemain p ON p.id = d.pemain WHERE d.minggu = ? AND p.sembunyi = 0 AND d.transaksi > 0"),
    sql("SELECT pemain, usaha, lembar FROM game_milik WHERE minggu = ? AND lembar > 0"), sql("SELECT usaha, uang, saham FROM game_pasar WHERE minggu = ?")]);
  const pasar = new Map(P.map((p) => [p.usaha, p])), nilai = new Map(D.map((d) => [d.pemain, d.uang]));
  for (const x of M) if (nilai.has(x.pemain) && pasar.has(x.usaha)) nilai.set(x.pemain, nilai.get(x.pemain) + cair(pasar.get(x.usaha), F[x.usaha] || 1, x.lembar));
  const L = D.filter((d) => d.transaksi >= ATURAN.minTransaksi).map((d) => ({ id: d.pemain, nama: d.nama, nilai: Math.round(nilai.get(d.pemain)) })).sort((a, b) => b.nilai - a.nilai || (a.id < b.id ? -1 : 1)).map((x, i) => ({ ...x, ke: i + 1 }));
  if (K.size > 4) K.clear();
  K.set(m, { at: now, L });
  return L;
}

async function lihat(env, K, pemain, now, request) {
  const punya = {}; let aku = null;
  if (pemain) {
    const d = await dompet(env, K.m, pemain.id, request);
    const H = (await env.DB.prepare("SELECT usaha, lembar, modal FROM game_milik WHERE minggu = ? AND pemain = ? AND lembar > 0").bind(K.m, pemain.id).all()).results || [];
    let nilai = d.uang;
    for (const x of H) { const p = K.P.find((q) => q.usaha === x.usaha); if (p) { const c = cair(p, K.F[x.usaha] || 1, x.lembar); nilai += c; punya[x.usaha] = { lembar: x.lembar, modal: Math.round(x.modal), nilai: Math.round(c) }; } }
    aku = { nama: pemain.nama, uang: Math.floor(d.uang), nilai: Math.round(nilai), transaksi: d.transaksi, usaha: (K.P.find((p) => p.pemain === pemain.id) || {}).usaha || null };
  }
  const L = await hitungPapan(env, K.m, now), J = await hitungPapan(env, mingguKe(now, 1), now);
  if (aku) aku.ke = (L.find((x) => x.id === pemain.id) || {}).ke || null;
  const rapi = (A, n) => A.slice(0, n).map((x) => ({ ke: x.ke, nama: x.nama, nilai: x.nilai, ...(pemain && x.id === pemain.id ? { aku: true } : {}) }));
  return {
    minggu: K.m, tutup: tutupPada(now), aturan: ATURAN, aku, pemain: L.length, papan: rapi(L, 50), juara: rapi(J, 3),
    pasar: K.P.filter((p) => (!p.sembunyi && !p.psembunyi) || punya[p.usaha]).map((p) => ({ id: p.usaha, nama: p.sembunyi || p.psembunyi ? "Disembunyikan" : p.nama, kode: p.kode, sektor: p.sektor, pemilik: p.psembunyi ? "" : p.pemilik || "", harga: Math.round(harga(p, K.F[p.usaha] || 1)), jejak: K.J[p.usaha] || [], ...(punya[p.usaha] ? { punya: punya[p.usaha] } : {}) })),
  };
}

const PINDAH = (e) => /NOT NULL|constraint/i.test(String(e && e.message || e));
async function transaksi(env, pemain, b, now, request) {
  const jual = b.sisi === "jual", detik = Math.floor(now / 1000);
  if (!jual && b.sisi !== "beli") return fail("Pilih beli atau jual.", 422);
  for (let coba = 0; coba < 4; coba++) {
    const K = await keadaan(env, now), p = K.P.find((x) => x.usaha === b.usaha), DB = env.DB;
    if (!p) return fail("Perusahaan itu tidak ada di bursa minggu ini.", 404);
    const f = K.F[p.usaha] || 1, d = await dompet(env, K.m, pemain.id, request);
    if (detik - d.terakhir < ATURAN.jeda) return fail("Sabar, tunggu 2 detik dulu.", 429);
    const h = (await DB.prepare("SELECT lembar, modal FROM game_milik WHERE minggu = ? AND pemain = ? AND usaha = ?").bind(K.m, pemain.id, p.usaha).first()) || { lembar: 0, modal: 0 };
    let n, nilai, uang, saham, modal;
    if (jual) {
      n = b.jumlah === "semua" ? h.lembar : Math.floor(Number(b.jumlah));
      if (!(n > 0) || n > h.lembar) return fail("Sahammu tidak sebanyak itu.", 422);
      const x = await DB.prepare("SELECT MAX(waktu) AS w FROM game_transaksi WHERE minggu = ? AND pemain = ? AND usaha = ? AND sisi = 'beli'").bind(K.m, pemain.id, p.usaha).first();
      const sisa = ATURAN.tahan - (detik - ((x && x.w) || 0));
      if (sisa > 0) return fail(`Saham yang baru dibeli bisa dijual ${sisa} detik lagi.`, 422);
      const kotor = p.uang * n / (p.saham + n);
      nilai = kotor * f * (1 - ATURAN.biaya); uang = p.uang - kotor; saham = p.saham + n; modal = h.modal * (1 - n / h.lembar);
    } else {
      if (p.sembunyi || p.psembunyi) return fail("Saham ini sedang tidak bisa dibeli.", 422);
      if (p.pemain === pemain.id) return fail("Kamu tidak bisa membeli saham perusahaanmu sendiri di sini.", 422);
      if (p.jaringan && p.jaringan === pemain.jaringan) return fail("Pemiliknya memakai jaringan internet yang sama denganmu, jadi sahamnya tidak bisa kamu beli.", 422);
      const minta = Number(b.jumlah);
      if (!Number.isFinite(minta) || minta <= 0) return fail("Jumlahnya tidak benar.", 422);
      const batas = ATURAN.modal * ATURAN.porsi - h.modal;
      if (batas < 1e4) return fail("Kamu sudah memegang batas paling banyak di perusahaan ini.", 422);
      const bersih = Math.min(minta, d.uang, batas) * (1 - ATURAN.biaya) / f;
      n = Math.floor(p.saham * bersih / (p.uang + bersih));
      if (n < 1) return fail("Uangmu belum cukup untuk satu lembar.", 422);
      const masuk = p.uang * n / (p.saham - n);
      nilai = masuk * f / (1 - ATURAN.biaya); uang = p.uang + masuk; saham = p.saham - n; modal = h.modal + nilai;
      if (nilai > d.uang + 1e-6) return fail("Uangmu belum cukup.", 422);
    }
    const lembar = h.lembar + (jual ? -n : n), kas = d.uang + (jual ? nilai : -nilai);
    try {
      // Baris pertama gagal (dan seluruh paket dibatalkan) kalau harga atau dompet sudah berubah sejak dibaca.
      await DB.batch([
        DB.prepare(`INSERT INTO game_transaksi (minggu, pemain, usaha, sisi, lembar, nilai, waktu, jaga) VALUES (?, ?, ?, ?, ?, ?, ?,
          CASE WHEN (SELECT ver FROM game_pasar WHERE minggu = ? AND usaha = ?) = ? AND (SELECT ver FROM game_dompet WHERE minggu = ? AND pemain = ?) = ? THEN 1 ELSE NULL END)`)
          .bind(K.m, pemain.id, p.usaha, b.sisi, n, nilai, detik, K.m, p.usaha, p.ver, K.m, pemain.id, d.ver),
        DB.prepare("UPDATE game_pasar SET uang = ?, saham = ?, ver = ver + 1 WHERE minggu = ? AND usaha = ?").bind(uang, saham, K.m, p.usaha),
        DB.prepare("UPDATE game_dompet SET uang = ?, ver = ver + 1, transaksi = transaksi + 1, terakhir = ? WHERE minggu = ? AND pemain = ?").bind(kas, detik, K.m, pemain.id),
        DB.prepare("INSERT INTO game_milik (minggu, pemain, usaha, lembar, modal) VALUES (?, ?, ?, ?, ?) ON CONFLICT(minggu, pemain, usaha) DO UPDATE SET lembar = excluded.lembar, modal = excluded.modal").bind(K.m, pemain.id, p.usaha, lembar, modal),
      ]);
    } catch (e) { if (PINDAH(e)) continue; throw e; }
    papanCache.get(env.DB)?.delete(K.m);
    return json({ ok: true, transaksi: { sisi: b.sisi, kode: p.kode, lembar: n, nilai: Math.round(nilai) }, data: await lihat(env, await keadaan(env, now), pemain, now, request) });
  }
  return fail("Bursa sedang ramai. Coba sekali lagi.", 409);
}

export async function isiJson(request) {
  if (Number(request.headers.get("content-length") || 0) > 2048) return null;
  try { const t = await request.text(); if (t.length > 2048) return null; const v = JSON.parse(t); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; }
}
export async function bursaPublik(request, env, url, path, method, now = Date.now()) {
  if (!(await hasBursa(env)) || !env.ADMIN_TOKEN) return fail("Bursa Pemain belum dibuka.", 503);
  const origin = request.headers.get("origin");
  if (method !== "GET" && origin && origin !== url.origin) return fail("Permintaan ditolak.", 403);
  if (path === "/api/game/bursa" && method === "GET") {
    const p = request.headers.has("x-pemain") ? await kenali(request, env) : null;
    if (request.headers.has("x-pemain") && !p) return fail("Akunmu tidak dikenali.", 401);
    if (p && p.sembunyi) return fail("Akun ini dinonaktifkan pengelola.", 403);
    return json({ ok: true, data: await lihat(env, await keadaan(env, now), p, now, request) });
  }
  if (method !== "POST") return fail("Method not allowed", 405);
  const b = await isiJson(request); if (!b) return fail("Permintaan tidak terbaca.", 400);
  const m = mingguKe(now);
  if (path === "/api/game/daftar") {
    const c = cekNama(b.nama); if (c.salah) return fail(c.salah, 422);
    const j = await jaringan(request, env, m);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM game_pemain WHERE minggu = ? AND jaringan = ?").bind(m, j).first();
    if (n.n >= ATURAN.akun) return fail("Terlalu banyak akun baru dari jaringan ini. Coba lagi minggu depan atau pakai jaringan lain.", 429);
    const id = "p" + acak(8), kunci = acak(24);
    try { await env.DB.prepare("INSERT INTO game_pemain (id, nama, nama_kunci, kunci_hash, jaringan, minggu, aktif, dibuat) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, c.nama, longgar(c.nama).replace(/[ .-]/g, ""), await sha(kunci), j, m, m, now).run(); }
    catch (e) { if (PINDAH(e) || /UNIQUE/i.test(String(e.message))) return fail("Nama itu sudah dipakai pemain lain.", 409); throw e; }
    return json({ ok: true, id, kunci, nama: c.nama }, 201);
  }
  const p = await kenali(request, env);
  if (!p) return fail("Akunmu tidak dikenali.", 401);
  if (p.sembunyi) return fail("Akun ini dinonaktifkan pengelola.", 403);
  if (path === "/api/game/transaksi") return transaksi(env, p, b, now, request);
  if (path === "/api/game/usaha") {
    const c = cekNama(b.nama), kode = String(b.kode || "").toUpperCase(), s = Number(b.sektor);
    if (c.salah) return fail(c.salah, 422);
    if (!/^[A-Z]{5}$/.test(kode) || KASAR.test(kode)) return fail("Kode saham harus 5 huruf dan sopan.", 422);
    if (!Number.isInteger(s) || s < 0 || s >= SEKTOR) return fail("Industrinya tidak dikenal.", 422);
    const K = await keadaan(env, now);
    if (K.P.length >= ATURAN.usaha) return fail("Bursa minggu ini sudah penuh. Coba lagi hari Senin.", 409);
    const id = "u" + acak(8);
    try {
      await env.DB.batch([env.DB.prepare("INSERT INTO game_usaha (id, pemain, nama, kode, sektor, dibuat) VALUES (?, ?, ?, ?, ?, ?)").bind(id, p.id, c.nama, kode, s, now),
        env.DB.prepare("INSERT INTO game_pasar (minggu, usaha, uang, saham) VALUES (?, ?, ?, ?)").bind(K.m, id, KOLAM.uang, KOLAM.saham)]);
    } catch (e) { const t = String(e.message); if (/pemain/.test(t)) return fail("Perusahaanmu sudah tercatat.", 409); if (/kode/.test(t)) return fail("Kode itu sudah dipakai. Coba kode lain.", 409); throw e; }
    return json({ ok: true, data: await lihat(env, await keadaan(env, now), p, now, request) }, 201);
  }
  if (path === "/api/game/hapus") {
    // Pemain bisa menghapus akunnya sendiri; perusahaannya ikut hilang dari bursa.
    const E = await hasEkstrem(env);
    await env.DB.batch([...(E ? [env.DB.prepare("DELETE FROM game_ekstrem WHERE pemain = ?").bind(p.id)] : []),
      env.DB.prepare("UPDATE game_usaha SET sembunyi = 1, nama = 'Dihapus' WHERE pemain = ?").bind(p.id),
      env.DB.prepare("UPDATE game_pemain SET nama = 'Dihapus', nama_kunci = id, kunci_hash = '', jaringan = '', sembunyi = 1 WHERE id = ?").bind(p.id)]);
    papanCache.get(env.DB)?.clear(); ekstremPapanCache.delete(env.DB);
    return json({ ok: true });
  }
  return fail("Route not found", 404);
}

/** Admin: melihat pemain dan menyembunyikan nama yang tidak pantas. */
export async function bursaAdmin(request, env, method, now = Date.now()) {
  if (!(await hasBursa(env))) return json({ ok: true, data: { siap: false, pemain: [], usaha: [] } });
  if (method === "GET") {
    const q = async (s) => (await env.DB.prepare(s).all()).results || [];
    const [jumlah, pemain, usaha] = await Promise.all([env.DB.prepare("SELECT COUNT(*) AS n FROM game_pemain").first(), q("SELECT id, nama, aktif, sembunyi, dibuat FROM game_pemain ORDER BY dibuat DESC LIMIT 50"), q("SELECT u.id, u.nama, u.kode, u.sembunyi, p.nama AS pemilik FROM game_usaha u JOIN game_pemain p ON p.id = u.pemain ORDER BY u.dibuat DESC LIMIT 50")]);
    return json({ ok: true, data: { siap: true, jumlah: jumlah.n, pemain, usaha, papan: (await hitungPapan(env, mingguKe(now), now, true)).slice(0, 10), ekstremSiap: await hasEkstrem(env), ekstrem: (await hasEkstrem(env)) ? (await papanEkstrem(env, null, now, true)).slice(0, 10) : [] } });
  }
  if (method !== "POST") return fail("Method not allowed", 405);
  const b = await isiJson(request), T = { pemain: "game_pemain", usaha: "game_usaha" }[b && b.jenis];
  if (!T || typeof b.id !== "string") return fail("Data tidak lengkap", 422);
  const r = await env.DB.prepare(`UPDATE ${T} SET sembunyi = ? WHERE id = ?`).bind(b.sembunyi ? 1 : 0, b.id).run();
  papanCache.get(env.DB)?.clear(); ekstremPapanCache.delete(env.DB);
  return r.meta.changes ? json({ ok: true }) : fail("Tidak ditemukan", 404);
}
