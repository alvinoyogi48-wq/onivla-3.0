import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createEnv, call, bearer, BASE, ROOT } from "./harness.mjs";
import { bursaPublik, mingguKe, cekNama, ATURAN } from "../src/bursa.js";
import { MIGRASI_0007 } from "../src/bursa-tabel.js";

const SENIN = Date.parse("2026-12-21T03:00:00Z");
/** Memanggil modul langsung supaya jamnya bisa diatur. */
const api = async (env, path, { body, akun, now = SENIN, ip = "1.1.1.1", headers = {} } = {}) => {
  const url = new URL(BASE + "/api/game/" + path), method = body === undefined ? "GET" : "POST";
  const r = await bursaPublik(new Request(url, { method, headers: { "cf-connecting-ip": ip, ...(akun ? { "x-pemain": `${akun.id}.${akun.kunci}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, url, url.pathname, method, now);
  return { status: r.status, ...(await r.json()) };
};
const daftar = async (env, nama, ip = "1.1.1.1", now = SENIN) => { const r = await api(env, "daftar", { body: { nama }, ip, now }); assert.equal(r.status, 201, r.error); return { ...r, ip }; };
const order = (env, akun, usaha, sisi, jumlah, now) => api(env, "transaksi", { akun, body: { usaha, sisi, jumlah }, now, ip: akun.ip });

test("bursa: migrasi 0007 hanya membuat tabel baru, dan salinan di src sama dengan berkasnya", () => {
  const sql = readFileSync(join(ROOT, "migrations/0007_game_bursa.sql"), "utf8").replace(/^--.*$/gm, "");
  assert.deepEqual(MIGRASI_0007, sql.split(";").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean));
  assert.ok(MIGRASI_0007.every((x) => /^CREATE (TABLE|INDEX) IF NOT EXISTS game_/.test(x)));
});
test("bursa: sebelum migrasi tertutup rapi, lalu bisa dibuka dari admin", async () => {
  const env = createEnv({}, "0006");
  assert.equal((await call(env, "/api/game/bursa")).status, 503);
  assert.equal((await (await call(env, "/api/admin/game", { headers: bearer })).json()).data.siap, false);
  assert.equal((await call(env, "/api/admin/migrate", { method: "POST", body: { name: "0007_game_bursa.sql" } })).status, 401);
  assert.equal((await (await call(env, "/api/admin/migrate", { method: "POST", body: { name: "0007_game_bursa.sql" }, headers: bearer })).json()).applied, true);
  const d = (await (await call(env, "/api/game/bursa")).json()).data;
  assert.equal(d.pasar.length, 12); assert.ok(d.pasar.every((p) => p.harga > 700 && p.harga < 1400 && p.pemilik === ""));
});
test("bursa: nama kasar, nama resmi, dan nama kembar ditolak", async () => {
  for (const n of ["ab", "K0nt0l", "a.n.j.i.n.g", "OnivLa", "0nivla", "Admin", "<b>", "g4c0r"]) assert.ok(cekNama(n).salah, n);
  assert.equal(cekNama("  Budi <b>Jaya</b> ").nama, "Budi bJayab");
  const env = createEnv(); await daftar(env, "Budi");
  assert.equal((await api(env, "daftar", { body: { nama: "BUDI" } })).status, 409);
});
test("bursa: beli lalu jual selalu rugi tipis, uang tidak pernah tercipta", async () => {
  const env = createEnv(), a = await daftar(env, "Ani");
  let r = await order(env, a, "ukopip", "beli", 2e7, SENIN); assert.equal(r.status, 200, r.error);
  assert.ok(r.data.aku.uang >= 8e7 && r.data.aku.uang < 8.01e7); assert.ok(r.data.aku.nilai < 1e8 && r.data.aku.nilai > 9.95e7);
  assert.equal((await order(env, a, "ukopip", "jual", "semua", SENIN + 5000)).status, 422, "harus ditahan 2 menit");
  r = await order(env, a, "ukopip", "jual", "semua", SENIN + 130e3); assert.equal(r.status, 200, r.error);
  assert.ok(r.data.aku.uang < 1e8 && r.data.aku.uang > 9.9e7);
});
test("bursa: jumlah aneh, akun palsu, dan batas porsi ditolak", async () => {
  const env = createEnv(), a = await daftar(env, "Ani"); let t = SENIN;
  for (const j of [-5e6, 0, "NaN", null, 1e999, {}, []]) assert.equal((await order(env, a, "ukopip", "beli", j, t += 3000)).status, 422, String(j));
  for (const j of [-1, 5, "semua"]) assert.equal((await order(env, a, "ukopip", "jual", j, t += 3000)).status, 422, String(j));
  assert.equal((await order(env, a, "tidakada", "beli", 1e6, t += 3000)).status, 404);
  assert.equal((await order(env, { ...a, kunci: "0".repeat(48) }, "ukopip", "beli", 1e6, t)).status, 401);
  assert.equal((await order(env, { id: "p' OR 1=1--", kunci: "x" }, "ukopip", "beli", 1e6, t)).status, 401);
  assert.equal((await api(env, "transaksi", { body: { usaha: "ukopip", sisi: "beli", jumlah: 1 } })).status, 401);
  assert.equal((await api(env, "daftar", { body: { nama: "Lain" }, headers: { origin: "https://jahat.test" } })).status, 403);
  assert.equal((await order(env, a, "ukopip", "beli", 1e9, t += 3000)).status, 200);
  const d = (await api(env, "bursa", { akun: a, now: t })).data; assert.ok(d.aku.uang >= 7.5e7 - 1, "maksimal 25% per perusahaan");
  assert.equal((await order(env, a, "ukopip", "beli", 1e6, t += 3000)).status, 422);
  assert.equal((await order(env, a, "ukilat", "beli", 1e6, t += 3000)).status, 200);
  assert.equal((await order(env, a, "ukomet", "beli", 1e6, t += 100)).status, 429, "jeda 2 detik");
});
test("bursa: skor kiriman dari HP diabaikan", async () => {
  const env = createEnv(), a = await daftar(env, "Curang");
  const r = await api(env, "transaksi", { akun: a, body: { usaha: "ukopip", sisi: "beli", jumlah: 1e6, uang: 1e15, nilai: 1e15, harga: 1, pemain: "x" } });
  assert.equal(r.status, 200); assert.ok(r.data.aku.nilai < 1e8);
  assert.equal((await api(env, "papan", { akun: a, body: { nilai: 1e15 } })).status, 404);
});
test("bursa: perusahaan sendiri dan milik akun ganda di jaringan sama tidak bisa dibeli", async () => {
  const env = createEnv(), a = await daftar(env, "Ani", "5.5.5.5"), b = await daftar(env, "Akun Dua", "5.5.5.5"), c = await daftar(env, "Citra", "6.6.6.6");
  const u = await api(env, "usaha", { akun: a, body: { nama: "Warung Ani", kode: "ANIKU", sektor: 3 }, ip: a.ip }); assert.equal(u.status, 201, u.error);
  const id = u.data.aku.usaha; assert.ok(id);
  assert.equal((await api(env, "usaha", { akun: a, body: { nama: "Lagi Ani", kode: "ANIDU", sektor: 3 } })).status, 409);
  assert.equal((await api(env, "usaha", { akun: c, body: { nama: "Warung C", kode: "ANIKU", sektor: 3 } })).status, 409);
  assert.equal((await order(env, a, id, "beli", 1e6)).status, 422);
  assert.equal((await order(env, b, id, "beli", 1e6)).status, 422);
  const r = await order(env, c, id, "beli", 2e7); assert.equal(r.status, 200, r.error);
  assert.ok(r.data.pasar.find((x) => x.id === id).harga > 1060, "membeli menaikkan harga");
  for (let i = 0; i < ATURAN.akun - 2; i++) await daftar(env, "Akun nomor " + String.fromCharCode(65 + i), "5.5.5.5");
  assert.equal((await api(env, "daftar", { body: { nama: "Kebanyakan" }, ip: "5.5.5.5" })).status, 429);
});
test("bursa: transaksi yang harganya sudah berubah dibatalkan utuh lalu diulang dengan harga baru", async () => {
  const env = createEnv(), a = await daftar(env, "Ani", "1.1.1.1"), b = await daftar(env, "Budi", "2.2.2.2"); await api(env, "bursa", { akun: a }); await api(env, "bursa", { akun: b });
  const asli = env.DB.batch; let sela = 0;
  env.DB.batch = async (L) => { if (!sela++) env.DB.raw.exec("UPDATE game_pasar SET uang = uang * 1.1, ver = ver + 1 WHERE usaha = 'ukopip'"); return asli(L); };
  const r = await order(env, a, "ukopip", "beli", 1e7); assert.equal(r.status, 200, r.error);
  assert.equal(sela, 2, "percobaan pertama gagal, kedua berhasil");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM game_transaksi").get().n, 1);
  assert.equal(r.data.aku.transaksi, 1);
});
test("bursa: papan skor perlu 3 transaksi; minggu baru mulai dari modal yang sama dan juara lama tercatat", async () => {
  const env = createEnv(), a = await daftar(env, "Ani", "1.1.1.1"), b = await daftar(env, "Budi", "2.2.2.2"); let t = SENIN;
  for (const u of ["ukopip", "ukomet", "ukilat"]) assert.equal((await order(env, a, u, "beli", 1e7, t += 3000)).status, 200);
  await order(env, b, "ukopip", "beli", 1e7, t += 3000);
  let d = (await api(env, "bursa", { akun: a, now: t += 3000 })).data;
  assert.deepEqual(d.papan.map((x) => [x.ke, x.nama, x.aku]), [[1, "Ani", true]]); assert.ok(!JSON.stringify(d).includes(a.id) && !JSON.stringify(d).includes(b.id), "id pemain tidak bocor");
  const depan = SENIN + 7 * 86400e3; assert.notEqual(mingguKe(depan), mingguKe(SENIN));
  d = (await api(env, "bursa", { akun: a, now: depan })).data;
  assert.equal(d.aku.uang, 1e8); assert.equal(d.papan.length, 0); assert.equal(d.juara[0].nama, "Ani"); assert.ok(d.tutup > depan && d.tutup - depan < 7 * 86400e3);
  assert.equal(mingguKe(Date.parse("2026-12-20T16:59:00Z")), "2026-12-14"); assert.equal(mingguKe(Date.parse("2026-12-20T17:01:00Z")), "2026-12-21");
});
test("bursa: harga bergerak sendiri tapi tetap dalam batas wajar seminggu penuh", async () => {
  const env = createEnv(), L = [];
  for (let i = 0; i < 1000; i += 5) L.push(...(await api(env, "bursa", { now: SENIN + i * 600e3 * 0.9 })).data.pasar.map((p) => p.harga));
  assert.ok(Math.min(...L) >= 350 && Math.max(...L) <= 3000, `${Math.min(...L)}..${Math.max(...L)}`); assert.ok(new Set(L).size > 100);
});
test("bursa: admin menyembunyikan pemain; pemain bisa menghapus akunnya; IP dan kunci tidak tersimpan mentah", async () => {
  const env = createEnv(), a = await daftar(env, "Ani", "7.7.7.7"); let t = Date.now();
  for (const u of ["ukopip", "ukomet", "ukilat"]) assert.equal((await order(env, a, u, "beli", 1e7, t += 3000)).status, 200);
  const isi = JSON.stringify(env.DB.raw.prepare("SELECT * FROM game_pemain").all()); assert.ok(!isi.includes("7.7.7.7") && !isi.includes(a.kunci));
  assert.equal((await call(env, "/api/admin/game")).status, 401);
  const l = (await (await call(env, "/api/admin/game", { headers: bearer })).json()).data; assert.equal(l.pemain[0].nama, "Ani"); assert.equal(l.papan.length, 1);
  assert.equal((await call(env, "/api/admin/game", { method: "POST", headers: bearer, body: { jenis: "pemain", id: a.id, sembunyi: true } })).status, 200);
  assert.equal((await api(env, "bursa", { now: t })).data.papan.length, 0); assert.equal((await api(env, "bursa", { akun: a, now: t })).status, 403);
  await call(env, "/api/admin/game", { method: "POST", headers: bearer, body: { jenis: "pemain", id: a.id, sembunyi: false } });
  assert.equal((await api(env, "hapus", { akun: a, body: {}, now: t })).status, 200);
  assert.equal((await api(env, "bursa", { akun: a, now: t })).status, 401); assert.ok(!JSON.stringify(env.DB.raw.prepare("SELECT * FROM game_pemain").all()).includes("Ani"));
});
