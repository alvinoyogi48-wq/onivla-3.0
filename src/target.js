// Target FYP: karyawan belajar dari penonton video yang SUDAH tayang, bukan dari tebakan.
// Petrok mencatat penonton tiap jam → Giman menilai target → Bagong menghindari pola yang mentok.
// "Tembus" = video diteruskan YouTube melewati penonton percobaan. FYP sendiri ditentukan algoritma; ini alat ukur, bukan jaminan.
import { readJson, writeJson, logActivity, SCRIPTS_KEY } from "./kantor.js";

export const TARGET_KEY = "_system/fyp-target.json";
export const TARGET_VIEWS = 5000;      // ±3× penonton percobaan kanal saat ini (1.100–1.700)
const H = 3600e3, SPACING = 6 * H;
const num = (n) => Number(n || 0).toLocaleString("id-ID");
const ms = (v) => Date.parse(v.at || "") || 0;

/** Catat penonton dari feed YouTube. h24/h48 diisi sekali, hanya bila bacaannya memang dekat umur itu. */
export async function recordViews(env, feed, now = Date.now()) {
  const st = await readJson(env, TARGET_KEY, { videos: {} }); st.videos = st.videos || {};
  const fresh = [];
  for (const f of feed) {
    if (!Number.isFinite(f.views)) continue;
    const v = st.videos[f.id] || (st.videos[f.id] = { at: f.publishedAt || f.published || "" });
    if (f.publishedAt) v.at = f.publishedAt;
    v.title = String(f.title || v.title || "").replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "").trim(); v.views = f.views; if (Number.isFinite(f.likes)) v.likes = f.likes; v.seen = new Date(now).toISOString();
    const age = f.publishedAt ? now - Date.parse(f.publishedAt) : NaN;
    if (age >= 24 * H && age < 30 * H && v.h24 == null) v.h24 = f.views;
    if (age >= 48 * H && age < 54 * H && v.h48 == null) v.h48 = f.views;
    if (f.views >= TARGET_VIEWS && !v.hit) { v.hit = new Date(now).toISOString(); fresh.push(v); }
  }
  const keep = Object.entries(st.videos).sort((a, b) => ms(b[1]) - ms(a[1])).slice(0, 100);
  st.videos = Object.fromEntries(keep); st.at = new Date(now).toISOString();
  await writeJson(env, TARGET_KEY, st);
  for (const v of fresh) await logActivity(env, "sosmed", `Target tembus! "${v.title}" mencapai ${num(v.views)} penonton.`);
  return st;
}

/** Rapor target. Video di bawah 48 jam belum dinilai. */
export function targetReport(st, now = Date.now()) {
  const all = Object.values((st && st.videos) || {}).filter((v) => ms(v) && Number.isFinite(v.views)).sort((a, b) => ms(b) - ms(a));
  const old = all.filter((v) => now - ms(v) >= 48 * H), s = old.map((v) => v.views).sort((a, b) => a - b);
  const hits = all.filter((v) => v.views >= TARGET_VIEWS), lastHit = hits[0] || null;
  const since = lastHit ? ms(lastHit) : all.length ? ms(all[all.length - 1]) : now;
  const median = s.length ? s[Math.floor(s.length / 2)] : 0, max = s.length ? s[s.length - 1] : 0;
  const close = all.slice(0, 10).some((v, i, a) => a[i + 1] && ms(v) - ms(a[i + 1]) < SPACING && now - ms(v) < 72 * H && String(v.at).length > 10 && String(a[i + 1].at).length > 10);
  const newest = all.find((v) => String(v.at).length > 10), next = newest && now - ms(newest) < SPACING ? new Date(ms(newest) + SPACING).toISOString() : null;
  const row = (v) => ({ title: v.title, views: v.views, likes: v.likes ?? null });
  const by = old.slice().sort((a, b) => b.views - a.views);
  // Semua berhenti di angka mirip = berhenti di penonton percobaan; perbedaan kecil antar video tidak berarti apa-apa.
  const flat = old.length >= 5 && !hits.length && max < Math.max(1, median) * 2;
  return { target: TARGET_VIEWS, judged: old.length, hits: hits.length, days: Math.max(0, Math.floor((now - since) / 86400e3)), median, max, flat, close, next,
    top: by.slice(0, 3).map(row), low: by.slice(-3).reverse().map(row), winners: hits.slice(0, 3).map(row) };
}

export function targetTips(r) {
  if (!r.judged) return ["Belum ada video berumur 48 jam yang bisa dinilai."];
  const t = [];
  if (r.flat) t.push(`${r.judged} video berhenti di sekitar ${num(r.median)} penonton: YouTube memberi penonton percobaan, tetapi tidak meneruskan. Ganti cara membuka dan sudut cerita, bukan sekadar perusahaannya.`);
  if (r.hits) t.push(`Buat lanjutan dari yang tembus: ${r.winners.map((x) => `"${x.title}"`).join(", ")}.`);
  if (r.close) t.push("Ada video yang diunggah berjarak kurang dari 6 jam. Beri jarak supaya hasil tiap video bisa dibandingkan.");
  if (!r.hits) t.push("Cek di YouTube Studio: persentase \"ditonton vs digeser\" dan rata-rata durasi tonton. Dua angka itu yang menentukan video diteruskan atau tidak.");
  return t;
}

/** Catatan untuk Bagong: pola yang sudah terbukti mentok/tembus di kanal ini. "" bila datanya belum cukup. */
export async function lessons(env, now = Date.now()) {
  const r = targetReport(await readJson(env, TARGET_KEY, {}), now);
  if (r.judged < 5) return "";
  const list = (a) => a.map((x) => `- ${x.title}`).join("\n");
  return r.hits ? `JUDUL YANG TEMBUS DI KANAL INI (tiru jenis ketegangannya, jangan disalin):\n${list(r.winners)}`
    : `JUDUL YANG SUDAH DICOBA DAN MENTOK (jangan pakai pola seperti ini lagi; cari ketegangan yang lebih kuat):\n${list([...r.top, ...r.low])}`;
}

/** Jenis pembuka yang dicoba Bagong (nomor = nomor di perintahnya). */
export const OPENINGS = { 1: "hampir gagal", 2: "keputusan aneh", 3: "asal-usul terbalik", 4: "dekat keseharian", 5: "angka mengejutkan" };
/** Hasil tiap jenis pembuka dari video yang sudah berumur 48 jam. `best` hanya bila bukti cukup: ≥3 video per jenis, ada pembanding, dan unggul ≥25%. */
export async function openings(env, now = Date.now()) {
  const [st, scripts] = await Promise.all([readJson(env, TARGET_KEY, {}), readJson(env, SCRIPTS_KEY, [])]);
  let changed = false;
  for (const s of scripts) { const v = s.opening && s.video && st.videos && st.videos[s.video.youtube_id]; if (v && v.opening !== s.opening) { v.opening = s.opening; changed = true; } } // naskah lama dipangkas, catatan video tidak
  if (changed) await writeJson(env, TARGET_KEY, st);
  const g = new Map();
  for (const v of Object.values(st.videos || {})) if (v.opening && ms(v) && now - ms(v) >= 48 * H && Number.isFinite(v.views)) g.set(v.opening, [...(g.get(v.opening) || []), v.views]);
  const out = [...g].map(([name, a]) => { a.sort((x, y) => x - y); return { name, n: a.length, median: a[Math.floor(a.length / 2)] }; }).sort((a, b) => b.median - a.median);
  const solid = out.filter((o) => o.n >= 3);
  if (solid.length >= 2 && solid[0].median >= solid[1].median * 1.25) solid[0].best = true;
  return out;
}
export const fypTarget = async (env, now = Date.now()) => {
  const r = targetReport(await readJson(env, TARGET_KEY, {}), now), op = await openings(env, now).catch(() => []), tips = targetTips(r), best = op.find((o) => o.best);
  if (best) tips.unshift(`Pembuka "${best.name}" paling banyak ditonton (nilai tengah ${num(best.median)} dari ${best.n} video); Bagong memakainya lebih sering.`);
  return { ...r, openings: op, tips };
};
