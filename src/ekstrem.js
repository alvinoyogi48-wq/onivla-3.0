// Papan peringkat mode Ekstrem (game Juragan Saham): siapa yang bertahan paling lama.
// Permainannya berjalan di HP pemain, jadi server tidak bisa memeriksa isinya. Yang dijaga: tiap permainan memegang tiket
// bertanda tangan server berisi waktu mulainya, dan jumlah hari tidak bisa melebihi waktu nyata yang sudah lewat.
import { json, fail } from "./util.js";
import { kenali, isiJson, mingguKe } from "./bursa.js";

/** Kecepatan tertinggi game: 60 detik permainan per hari, 2 kali kecepatan. */
export const EKSTREM = { msPerHari: 30e3, longgar: 15e3, maks: 999, min: 2, permainan: 300, papan: 50 };
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function tanda(env, isi) {
  const k = await crypto.subtle.importKey("raw", enc.encode(String(env.ADMIN_TOKEN)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode("ekstrem:" + isi))).slice(0, 40);
}
export async function buatTiket(env, now) { const isi = `${Math.floor(now)}.${hex(crypto.getRandomValues(new Uint8Array(8)))}`; return `${isi}.${await tanda(env, isi)}`; }
async function bacaTiket(env, t, now) {
  const x = /^(\d{13})\.([0-9a-f]{16})\.([0-9a-f]{40})$/.exec(String(t || ""));
  if (!x || await tanda(env, `${x[1]}.${x[2]}`) !== x[3] || +x[1] > now) return null;
  return { mulai: +x[1], id: x[2] };
}

const siapCache = new WeakMap();
/** Tabel peringkat sudah ada (migrasi 0008)? */
export async function hasEkstrem(env) {
  const c = siapCache.get(env.DB);
  if (c && (c.ok || Date.now() - c.at < 30000)) return c.ok;
  let ok = false;
  try { await env.DB.prepare("SELECT tamat FROM game_ekstrem LIMIT 0").all(); ok = true; } catch { /* belum dimigrasi */ }
  siapCache.set(env.DB, { ok, at: Date.now() });
  return ok;
}
export const ekstremCache = siapCache;

const papanCache = new WeakMap();
export const ekstremPapanCache = papanCache;
/** Permainan terbaik tiap pemain. m = minggu berjalan, atau null untuk sepanjang masa. Hari sama: yang lebih dulu mencapainya di atas. */
export async function papanEkstrem(env, m, now, segar) {
  let K = papanCache.get(env.DB); if (!K) papanCache.set(env.DB, K = new Map());
  const c = K.get(m); if (c && !segar && now >= c.at && now - c.at < 15000) return c.L;
  const s = env.DB.prepare(`SELECT id, nama, hari, tamat FROM (
      SELECT e.pemain AS id, p.nama, e.hari, e.tamat, e.waktu, ROW_NUMBER() OVER (PARTITION BY e.pemain ORDER BY e.hari DESC, e.waktu ASC) AS no
      FROM game_ekstrem e JOIN game_pemain p ON p.id = e.pemain WHERE p.sembunyi = 0 ${m ? "AND e.minggu = ?" : ""})
    WHERE no = 1 ORDER BY hari DESC, waktu ASC, id ASC LIMIT 1000`);
  const L = ((await (m ? s.bind(m) : s).all()).results || []).map((x, i) => ({ ...x, ke: i + 1 }));
  if (K.size > 4) K.clear();
  K.set(m, { at: now, L });
  return L;
}
async function lihat(env, p, now, segar) {
  const [M, S] = await Promise.all([papanEkstrem(env, mingguKe(now), now, segar), papanEkstrem(env, null, now, segar)]);
  const rapi = (L) => ({ jumlah: L.length, papan: L.slice(0, EKSTREM.papan).map((x) => ({ ke: x.ke, nama: x.nama, hari: x.hari, ...(x.tamat ? {} : { main: true }), ...(p && x.id === p.id ? { aku: true } : {}) })), aku: (({ ke, hari } = {}) => (ke ? { ke, hari } : null))(p ? L.find((x) => x.id === p.id) : undefined) });
  return { nama: p ? p.nama : null, minggu: rapi(M), semua: rapi(S) };
}

export async function ekstremPublik(request, env, url, path, method, now = Date.now()) {
  if (!(await hasEkstrem(env)) || !env.ADMIN_TOKEN) return fail("Papan peringkat belum dibuka.", 503);
  const origin = request.headers.get("origin");
  if (method !== "GET" && origin && origin !== url.origin) return fail("Permintaan ditolak.", 403);
  const ada = request.headers.has("x-pemain"), p = ada ? await kenali(request, env) : null;
  if (path === "/api/game/ekstrem" && method === "GET") {
    if (ada && !p) return fail("Akunmu tidak dikenali.", 401);
    return json({ ok: true, data: await lihat(env, p && !p.sembunyi ? p : null, now) });
  }
  if (method !== "POST") return fail("Method not allowed", 405);
  if (path === "/api/game/ekstrem/mulai") return json({ ok: true, tiket: await buatTiket(env, now) }, 201);
  if (path !== "/api/game/ekstrem/catat") return fail("Route not found", 404);
  if (!p) return fail("Akunmu tidak dikenali.", 401);
  if (p.sembunyi) return fail("Akun ini dinonaktifkan pengelola.", 403);
  const b = await isiJson(request); if (!b) return fail("Permintaan tidak terbaca.", 400);
  const t = await bacaTiket(env, b.tiket, now); if (!t) return fail("Permainan ini tidak bisa dicatat.", 422);
  if (!Number.isInteger(b.hari) || b.hari < 1) return fail("Jumlah harinya tidak terbaca.", 422);
  const hari = Math.min(b.hari, EKSTREM.maks, Math.floor((now - t.mulai + EKSTREM.longgar) / EKSTREM.msPerHari) + 1), tamat = b.tamat ? 1 : 0;
  if (hari < EKSTREM.min) return fail(`Bertahan minimal ${EKSTREM.min} hari dulu supaya tercatat.`, 422);
  const lama = await env.DB.prepare("SELECT pemain FROM game_ekstrem WHERE id = ?").bind(t.id).first();
  if (lama && lama.pemain !== p.id) return fail("Permainan ini sudah dicatat pemain lain.", 409);
  if (!lama && (await env.DB.prepare("SELECT COUNT(*) AS n FROM game_ekstrem WHERE pemain = ?").bind(p.id).first()).n >= EKSTREM.permainan) return fail("Catatanmu sudah penuh.", 429);
  // Permainan yang sudah tamat tidak bisa diubah lagi.
  await env.DB.prepare(`INSERT INTO game_ekstrem (id, pemain, hari, tamat, minggu, waktu) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET tamat = excluded.tamat, minggu = CASE WHEN excluded.hari > hari THEN excluded.minggu ELSE minggu END,
      waktu = CASE WHEN excluded.hari > hari THEN excluded.waktu ELSE waktu END, hari = MAX(hari, excluded.hari)
    WHERE game_ekstrem.tamat = 0 AND game_ekstrem.pemain = excluded.pemain`).bind(t.id, p.id, hari, tamat, mingguKe(now), Math.floor(now)).run();
  return json({ ok: true, hari, data: await lihat(env, p, now, true) });
}
