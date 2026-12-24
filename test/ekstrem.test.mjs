import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createEnv, call, bearer, BASE, ROOT } from "./harness.mjs";
import { bursaPublik } from "../src/bursa.js";
import { ekstremPublik } from "../src/ekstrem.js";
import { MIGRASI_0008 } from "../src/bursa-tabel.js";

const SENIN = Date.parse("2026-12-21T03:00:00Z"), HARI = 30e3, MINGGU = 7 * 86400e3;
const api = async (env, path, { body, akun, now = SENIN, ip = "1.1.1.1", headers = {} } = {}) => {
  const url = new URL(BASE + "/api/game/" + path), method = body === undefined ? "GET" : "POST", f = path.startsWith("ekstrem") ? ekstremPublik : bursaPublik;
  const r = await f(new Request(url, { method, headers: { "cf-connecting-ip": ip, ...(akun ? { "x-pemain": `${akun.id}.${akun.kunci}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, url, url.pathname, method, now);
  return { status: r.status, ...(await r.json()) };
};
const daftar = (env, nama) => api(env, "daftar", { body: { nama } });
const tiket = async (env, now = SENIN) => (await api(env, "ekstrem/mulai", { body: {}, now })).tiket;
const catat = (env, akun, t, hari, tamat, now) => api(env, "ekstrem/catat", { akun, body: { tiket: t, hari, tamat }, now });

test("ekstrem: migrasi 0008 hanya membuat tabel baru, dan salinan di src sama dengan berkasnya", () => {
  const sql = readFileSync(join(ROOT, "migrations/0008_game_ekstrem.sql"), "utf8").replace(/^--.*$/gm, "");
  assert.deepEqual(MIGRASI_0008, sql.split(";").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean));
  assert.ok(MIGRASI_0008.every((x) => /^CREATE (TABLE|INDEX) IF NOT EXISTS game_/.test(x)));
});
test("ekstrem: sebelum migrasi tertutup rapi dan bursa tetap jalan, lalu bisa dibuka dari admin", async () => {
  const env = createEnv({}, "0007");
  assert.equal((await call(env, "/api/game/ekstrem")).status, 503);
  const a = await daftar(env, "Sebelum"); assert.equal(a.status, 201);
  assert.equal((await api(env, "hapus", { akun: a, body: {} })).status, 200);
  assert.equal((await (await call(env, "/api/admin/game", { headers: bearer })).json()).data.ekstremSiap, false);
  assert.equal((await call(env, "/api/admin/migrate", { method: "POST", body: { name: "0008_game_ekstrem.sql" } })).status, 401);
  assert.equal((await (await call(env, "/api/admin/migrate", { method: "POST", body: { name: "0008_game_ekstrem.sql" }, headers: bearer })).json()).applied, true);
  assert.deepEqual((await (await call(env, "/api/game/ekstrem")).json()).data, { nama: null, minggu: { jumlah: 0, papan: [], aku: null }, semua: { jumlah: 0, papan: [], aku: null } });
});
test("ekstrem: rekor tercatat, urut, dan hanya yang terbaik tiap pemain", async () => {
  const env = createEnv(), a = await daftar(env, "Ani"), b = await daftar(env, "Budi"), t1 = await tiket(env), t2 = await tiket(env), t3 = await tiket(env);
  assert.equal((await catat(env, a, t1, 20, 1, SENIN + 40 * HARI)).status, 200);
  assert.equal((await catat(env, a, t2, 12, 1, SENIN + 41 * HARI)).status, 200);
  const r = await catat(env, b, t3, 35, 0, SENIN + 42 * HARI);
  assert.deepEqual(r.data.semua.papan, [{ ke: 1, nama: "Budi", hari: 35, main: true, aku: true }, { ke: 2, nama: "Ani", hari: 20 }]);
  assert.deepEqual([r.data.semua.jumlah, r.data.minggu.aku], [2, { ke: 1, hari: 35 }]);
  assert.ok(!JSON.stringify(r).includes(a.id));
  // Hari sama: yang lebih dulu di atas.
  const c = await daftar(env, "Cici"), t4 = await tiket(env);
  assert.equal((await catat(env, c, t4, 20, 1, SENIN + 60 * HARI)).data.semua.aku.ke, 3);
});
test("ekstrem: hari tidak bisa melebihi waktu nyata", async () => {
  const env = createEnv(), a = await daftar(env, "Curang"), t = await tiket(env);
  assert.equal((await catat(env, a, t, 500, 1, SENIN + 1000)).status, 422);
  assert.equal((await catat(env, a, t, 500, 0, SENIN + 10 * HARI)).hari, 11);
  for (const h of [0, -5, 3.5, "90", null]) assert.equal((await catat(env, a, t, h, 0, SENIN + 90 * HARI)).status, 422);
  assert.equal((await catat(env, a, t, 5000, 1, SENIN + 5000 * HARI)).hari, 999);
});
test("ekstrem: tiket palsu, tiket orang lain, dan permainan tamat ditolak", async () => {
  const env = createEnv(), a = await daftar(env, "Ani"), b = await daftar(env, "Budi"), t = await tiket(env), now = SENIN + 50 * HARI;
  const [m, id, s] = t.split(".");
  for (const x of ["", "abc", `${m - 9e6}.${id}.${s}`, `${m}.${"0".repeat(16)}.${s}`, `${m}.${id}.${"0".repeat(40)}`]) assert.equal((await catat(env, a, x, 9, 0, now)).status, 422, x);
  assert.equal((await catat(env, a, t, 9, 0, now)).status, 200);
  assert.equal((await catat(env, b, t, 30, 0, now)).status, 409);
  assert.equal((await catat(env, a, t, 30, 1, now)).data.semua.aku.hari, 30);
  assert.equal((await catat(env, a, t, 49, 1, now)).data.semua.aku.hari, 30);
  assert.equal((await catat(env, null, t, 9, 0, now)).status, 401);
  assert.equal((await api(env, "ekstrem/mulai", { body: {}, headers: { origin: "https://lain.id" } })).status, 403);
});
test("ekstrem: papan mingguan diulang, sepanjang masa tetap", async () => {
  const env = createEnv(), a = await daftar(env, "Ani"), t = await tiket(env);
  await catat(env, a, t, 25, 1, SENIN + 50 * HARI);
  const d = (await api(env, "ekstrem", { akun: a, now: SENIN + MINGGU })).data;
  assert.deepEqual([d.minggu.jumlah, d.semua.aku.hari], [0, 25]);
});
test("ekstrem: akun dihapus atau disembunyikan hilang dari papan", async () => {
  const env = createEnv(), a = await daftar(env, "Ani"), b = await daftar(env, "Budi"), now = SENIN + 50 * HARI;
  await catat(env, a, await tiket(env), 25, 1, now); await catat(env, b, await tiket(env), 15, 1, now);
  assert.equal((await api(env, "hapus", { akun: a, body: {}, now })).status, 200);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM game_ekstrem").get().n, 1);
  assert.equal((await (await call(env, "/api/admin/game", { headers: bearer })).json()).data.ekstrem[0].nama, "Budi");
  await call(env, "/api/admin/game", { method: "POST", headers: bearer, body: { jenis: "pemain", id: b.id, sembunyi: 1 } });
  assert.equal((await api(env, "ekstrem", { now })).data.semua.jumlah, 0);
  assert.equal((await catat(env, b, await tiket(env), 9, 0, now + 50 * HARI)).status, 403);
});
test("game: alamat Netlify boleh memanggil server game, alamat lain dan admin tidak", async () => {
  const env = createEnv(), N = "https://onivla-saham.netlify.app", J = "https://jahat.example", h = (o) => ({ headers: { origin: o } });
  const pre = await call(env, "/api/game/daftar", { method: "OPTIONS", ...h(N) });
  assert.equal(pre.status, 204); assert.equal(pre.headers.get("access-control-allow-origin"), N); assert.match(pre.headers.get("access-control-allow-headers"), /x-pemain/);
  assert.equal((await call(env, "/api/game/daftar", { method: "OPTIONS", ...h(J) })).headers.get("access-control-allow-origin"), null);
  const r = await call(env, "/api/game/ekstrem/mulai", { method: "POST", body: {}, ...h(N) });
  assert.equal(r.status < 300, true); assert.equal(r.headers.get("access-control-allow-origin"), N); assert.equal(r.headers.get("access-control-allow-credentials"), null);
  assert.equal((await call(env, "/api/game/ekstrem/mulai", { method: "POST", body: {}, ...h(J) })).status, 403);
  const b = await call(env, "/api/game/bursa", h(N)); assert.equal(b.headers.get("access-control-allow-origin"), N);
  for (const p of ["/api/admin/game", "/api/health"]) assert.equal((await call(env, p, h(N))).headers.get("access-control-allow-origin"), null);
});
