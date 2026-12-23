// Video otomatis: Bagong menulis naskah + audio → GitHub Actions merender video kartun 3D → Petrok mengunggah ke YouTube.
// Worker hanya menyimpan antrean dan metadata (judul, deskripsi, tag). Render dan unggah terjadi di GitHub Actions
// (.github/workflows/video.yml) memakai secret GitHub; kunci YouTube tidak pernah disimpan di Worker, kode, atau chat.
// Status per naskah disimpan di naskah itu sendiri (field `video`) di R2 _system/kantor-scripts.json.
import { json, fail, cleanText } from "./util.js";
import { readJson, writeJson, logActivity, SCRIPTS_KEY } from "./kantor.js";
import { elevenNarration } from "./narration.js";
import { fypFor } from "./fyp.js";
import { waConfigured, sendWhatsApp } from "./notify.js";

export const VIDEO_KEY = "_system/video-settings.json";
export const VIDEO_DELAY_MS = 24 * 3600e3; // masa tinjau setelah audio jadi
const STALE_MS = 3 * 3600e3;               // render yang tidak melapor dianggap gagal
const MAX_TRIES = 2;
const SLOT_GAP_MS = 3 * 3600e3;            // jarak minimal jadwal cadangan GitHub dari render terakhir
export const RENDER_HOURS_UTC = [4, 11];   // pemicu Cloudflare: 11.17 & 18.17 WIB (cron menit 17)
export const GITHUB_REPO = "alvinoyogi48-wq/onivla-3.0";
const DEFAULTS = { auto_video: false, privacy: "private", per_run: 1, facebook: true, review: true }; // review: video ditinjau dulu di admin sebelum diunggah // facebook: ikut unggah ke Facebook Reels bila secret FB_* ada di GitHub
export const readVideoSettings = async (env) => ({ ...DEFAULTS, ...(await readJson(env, VIDEO_KEY, {})) });

/** Status antrean satu naskah: siap | tunggu | ditahan | perlu-izin | render | pratinjau | mengunggah | terunggah | gagal | tidak.
 * pratinjau: video sudah jadi dan tersimpan di R2 (_system/preview/), menunggu "Setujui & unggah" di admin. */
export function videoState(s, now = Date.now()) {
  const v = s.video || {};
  if (v.state === "terunggah") return { state: "terunggah", youtube_id: v.youtube_id, at: v.at, ...(v.facebook ? { facebook: v.facebook } : {}),
    ...(v.mp4_until && Date.parse(v.mp4_until) > now ? { mp4_until: v.mp4_until } : {}) }; // MP4 masih bisa diunduh di admin
  if (v.state === "ditahan") return { state: "ditahan" };
  if (v.state === "mengunggah" && now - Date.parse(v.at || 0) < STALE_MS) return { state: "mengunggah", at: v.at };
  if (v.state === "pratinjau" || v.state === "mengunggah") return { state: "pratinjau", at: v.preview_at || v.at, size: v.size || 0, checks: v.checks || [],
    ...(v.state === "mengunggah" ? { error: "Unggahan tidak melapor; coba setujui lagi." } : v.error ? { error: v.error } : {}) };
  if (v.state === "render" && now - Date.parse(v.at || 0) < STALE_MS) return { state: "render", at: v.at };
  if (v.state === "gagal" && (v.tries || 0) >= MAX_TRIES) return { state: "gagal", error: v.error || "", tries: v.tries };
  if (s.jadi) return { state: "tidak", reason: "file video belum selesai dimasukkan; buang lalu masukkan lagi" };
  if (!s.audio || !s.audio.at) return { state: "tidak", reason: "audio narasi belum dibuat" };
  if (s.short) return { state: "tidak", reason: "naskah terlalu pendek" };
  if ((s.unverified || []).length && !v.allowed) return { state: "perlu-izin", reason: `angka belum terverifikasi: ${(s.unverified || []).slice(0, 3).join(", ")}` };
  const ready = Date.parse(s.audio.at) + VIDEO_DELAY_MS;
  if (now < ready) return { state: "tunggu", at: new Date(ready).toISOString() };
  return { state: "siap", ...(v.state === "gagal" ? { retry: v.tries || 1, error: v.error || "" } : {}) };
}

const hashTag = (s) => cleanText(String(s || ""), 60).replace(/^(PT|Pt)\.?\s+/, "").replace(/\bTbk\.?$/i, "").replace(/[^\p{L}\p{N}]+/gu, "");
const firstOf = (v, n) => String(v || "").split(/[\n,;]+/).map((x) => cleanText(x.replace(/^\s*[-•*]\s*/, ""), 40)).filter(Boolean).slice(0, n);

export const DEFAULT_SERIES = "Kisah Perusahaan Indonesia";
/** Judul, deskripsi, dan tag YouTube dari naskah Bagong + profil perusahaan (hanya data yang sudah ada).
 * series { name, ep }: format seri ("Kisah Perusahaan Indonesia #12") agar penonton mengikuti episode berikutnya.
 * tiktok: caption siap salin untuk unggah manual TikTok; comment: pertanyaan untuk komentar yang disematkan. */
export function uploadMeta(script, company = {}, site = "", series = null) {
  if (script.jadi) { // video jadi dari admin: teks dipakai persis seperti yang ditulis admin
    const m = script.jadi;
    return { title: script.title, description: m.description || "", tags: m.tags || [], categoryId: "27", defaultLanguage: "id", defaultAudioLanguage: "id", tiktok: m.tiktok || script.title, comment: "" };
  }
  const base = cleanText(script.title || `Kisah ${script.company}`, 90);
  const title = (base.length <= 90 ? `${base} #Shorts` : base).slice(0, 100);
  const name = company.name || script.company || "";
  const url = company.id && site ? `${site}/companies/${encodeURIComponent(company.id)}` : "";
  const brands = firstOf(company.brands, 2);
  const tags = [...new Set([name, hashTag(name), company.ticker, company.category, ...firstOf(company.brands, 3), series && series.name, "sejarah perusahaan", "bisnis Indonesia", "profil perusahaan", "OnivLa", "Shorts"]
    .map((t) => cleanText(String(t || ""), 60)).filter(Boolean))];
  const keep = []; let len = 0;
  for (const t of tags) { if (len + t.length + 3 > 480) break; keep.push(t); len += t.length + 3; } // batas YouTube 500 karakter
  // tagar topik: nama, kode saham, kategori, merek (maks. 2), seri; lalu tagar umum
  const topic = [...new Set([hashTag(name), company.ticker && hashTag(company.ticker), hashTag(company.category), ...brands.map(hashTag), series && series.name && hashTag(series.name)]
    .filter((t) => t && t.length >= 2 && t.length <= 30))].slice(0, 5).map((t) => `#${t}`);
  const hashtags = ["#Shorts", ...topic, "#BisnisIndonesia", "#OnivLa"];
  const ask = cleanText(script.caption || "", 300);
  const seri = series && series.name ? `${series.name}${series.ep ? ` #${series.ep}` : ""}` : "";
  const description = [
    ask || cleanText(script.hook || "", 300),
    seri ? `Seri ${seri}. Ikuti OnivLa supaya tidak ketinggalan episode berikutnya.` : "",
    url ? `Profil lengkap ${name}: ${url}` : "",
    "Ditulis dari profil perusahaan bersumber di OnivLa. Bila ada data yang keliru, kabari kami lewat kolom komentar.",
    hashtags.join(" "),
  ].filter(Boolean).join("\n\n").slice(0, 4800);
  const tiktok = [`${base}${seri ? ` | ${seri}` : ""}`, ask, [...topic, "#BisnisIndonesia", "#FaktaUnik", "#fyp"].join(" ")].filter(Boolean).join("\n\n").slice(0, 2000);
  return { title, description, tags: keep, categoryId: "27", defaultLanguage: "id", defaultAudioLanguage: "id", tiktok, comment: /\?\s*$/.test(ask) ? ask : "" };
}

// nomor episode = jumlah video yang sudah terunggah + 1 (penghitung episodes di pengaturan, atau hitungan naskah terunggah)
const seriesOf = (st, done) => st.series === "" ? null : { name: cleanText(st.series || DEFAULT_SERIES, 40), ep: Math.max(done, Number(st.episodes) || 0) + 1 };

async function companyOf(env, s) {
  if (!env.DB) return {};
  const id = cleanText(s.company_id || "", 120);
  const c = id ? await env.DB.prepare("SELECT id, name, category, year, ticker, brands, headquarters, status FROM companies WHERE id=?").bind(id).first() : null;
  return c || { name: s.company };
}

/** Paket kerja untuk runner GitHub Actions: naskah, teks yang dibacakan, data adegan, metadata unggah. */
export async function jobFor(env, s, settings) {
  const c = await companyOf(env, s);
  const site = String(env.SITE_URL || "").replace(/\/+$/, "");
  // pola pembuka bergiliran (0-3) menurut jumlah video yang sudah terunggah, agar dua video berurutan tidak dibuka sama
  const done = (await readJson(env, SCRIPTS_KEY, [])).filter((x) => x.video && x.video.state === "terunggah" && x.id !== s.id).length;
  const series = seriesOf(settings, done);
  return {
    id: s.id, title: s.title, pola: done % 4, company: { id: c.id || "", name: c.name || s.company, year: c.year || "", ticker: c.ticker || "", category: c.category || "", headquarters: c.headquarters || "" },
    lines: [s.hook, ...(s.points || []), s.closing].filter(Boolean), onscreen: s.onscreen || [], narration: s.eleven || elevenNarration(s),
    audio: `/api/admin/kantor/audio?id=${encodeURIComponent(s.id)}&download=1`,
    ...(s.audio && s.audio.words ? { timing: `/api/admin/kantor/audio?id=${encodeURIComponent(s.id)}&words=1` } : {}),
    review: settings.review !== false, meta: uploadMeta(s, c, site, series), series,
    // ask: pertanyaan pilihan di akhir video (ajakan berkomentar), dari caption yang berupa pertanyaan
    teaser: cleanText(s.teaser || "", 60), // teks besar detik pertama (subs.py); kosong = judul
    ask: /\?\s*$/.test(String(s.caption || "")) ? cleanText(s.caption, 160) : "", privacy: ["private", "unlisted", "public"].includes(settings.privacy) ? settings.privacy : "private", facebook: settings.facebook !== false,
  };
}

async function update(env, id, fn) {
  const all = await readJson(env, SCRIPTS_KEY, []);
  const s = all.find((x) => x.id === id);
  if (!s) return null;
  fn(s); await writeJson(env, SCRIPTS_KEY, all); return s;
}

/** Runner minta pekerjaan berikutnya (dan menandainya sedang dirender). force=id untuk naskah tertentu (tanpa masa tunggu). */
export async function nextJob(env, { now = Date.now(), force = "", peek = false, slot = false } = {}) {
  const settings = await readVideoSettings(env);
  const all = await readJson(env, SCRIPTS_KEY, []);
  let pick = null;
  if (force) {
    pick = all.find((s) => s.id === force);
    if (!pick) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
    if (pick.jadi && !peek) throw Object.assign(new Error("Video ini sudah jadi; tidak perlu dirender"), { status: 409 });
    if (!pick.audio && !pick.jadi) throw Object.assign(new Error("Audio narasi naskah ini belum dibuat"), { status: 400 });
  } else {
    if (!settings.auto_video) return { job: null, reason: "Video otomatis sedang dimatikan di admin." };
    // Jadwal cadangan GitHub tidak jalan bila render baru saja dimulai (oleh pemicu Cloudflare).
    if (slot && all.some((s) => s.video && s.video.at && ["render", "terunggah", "gagal"].includes(s.video.state) && now - Date.parse(s.video.at) < SLOT_GAP_MS))
      return { job: null, reason: "Render sudah dimulai pemicu Cloudflare dalam 3 jam terakhir; jadwal cadangan GitHub tidak dipakai." };
    // Yang siap dan skornya tertinggi dibuat lebih dulu (skor sama → yang lebih lama menunggu).
    const ready = all.filter((s) => videoState(s, now).state === "siap"), sc = ready.length > 1 ? await fypFor(env, ready) : null;
    pick = sc ? ready.slice().sort((a, b) => sc.get(b.id).score - sc.get(a.id).score)[0] : ready[0] || null;
    if (!pick) return { job: null, reason: "Tidak ada naskah yang siap (butuh audio, lolos masa tinjau 24 jam, dan tidak ditahan)." };
  }
  const job = await jobFor(env, pick, settings);
  if (!peek) {
    await update(env, pick.id, (s) => { s.video = { ...(s.video || {}), state: "render", at: new Date(now).toISOString(), tries: ((s.video || {}).tries || 0) + 1 }; });
    await logActivity(env, "sosmed", `Mulai merender video "${pick.title}".`);
  }
  return { job };
}

/** Jalankan workflow video.yml di GitHub (butuh secret GITHUB_TOKEN). Mengembalikan pesan galat, atau "" bila berhasil. */
async function dispatch(env, inputs) {
  const repo = String(env.GITHUB_REPO || GITHUB_REPO);
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/video.yml/dispatches`, {
      method: "POST", body: JSON.stringify({ ref: "main", inputs }), signal: AbortSignal.timeout(15000),
      headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "onivla-worker", "content-type": "application/json" } });
    return r.status === 204 ? "" : `GitHub menjawab HTTP ${r.status}: ${(await r.text()).slice(0, 160)}`;
  } catch (e) { return `GitHub tidak bisa dihubungi: ${String(e && e.message || e).slice(0, 120)}`; }
}

// ---------- pratinjau: MP4 + thumbnail hasil render disimpan privat di R2 sampai disetujui ----------
const PREVIEW_MAX = 95 * 1048576;
const previewKey = (id, kind) => `_system/preview/${id}.${kind === "jpg" ? "jpg" : "mp4"}`;
const KEEP_MP4_MS = 7 * 86400e3;
/** Hapus MP4 video terunggah yang masa simpannya (7 hari) sudah lewat; thumbnail (kecil) tetap. */
async function pruneKept(env, now = Date.now()) {
  const all = await readJson(env, SCRIPTS_KEY, []); let changed = false;
  for (const s of all) {
    const v = s.video || {};
    if (v.state !== "terunggah" || !v.mp4_until || Date.parse(v.mp4_until) > now) continue;
    await dropPreview(env, s.id, ["mp4"]); delete v.mp4_until; changed = true;
  }
  if (changed) await writeJson(env, SCRIPTS_KEY, all);
}
const dropPreview = async (env, id, kinds = ["mp4", "jpg"]) => { if (env.MEDIA && env.MEDIA.delete) for (const k of kinds) await env.MEDIA.delete(previewKey(id, k)).catch(() => {}); };

/** PUT (runner, isi mentah) atau GET/HEAD (admin, mendukung Range agar video bisa diputar dan digeser) ?id=&kind=mp4|jpg */
async function previewFile(request, env, url) {
  const id = cleanText(url.searchParams.get("id") || "", 40), kind = url.searchParams.get("kind") === "jpg" ? "jpg" : "mp4";
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(id)) return fail("id tidak valid", 400);
  if (!env.MEDIA) return fail("Penyimpanan R2 belum terpasang", 503);
  const key = previewKey(id, kind), type = kind === "jpg" ? "image/jpeg" : "video/mp4";
  if (request.method === "PUT") {
    if (!(await readJson(env, SCRIPTS_KEY, [])).some((x) => x.id === id)) return fail("Naskah tidak ditemukan", 404);
    const len = Number(request.headers.get("content-length") || 0);
    if (!len) return fail("Isi berkas kosong", 400);
    if (len > PREVIEW_MAX) return fail("Berkas pratinjau terlalu besar (maks 95 MB)", 413);
    await env.MEDIA.put(key, request.body, { httpMetadata: { contentType: type } });
    return json({ ok: true, data: { key, size: len } });
  }
  if (request.method !== "GET" && request.method !== "HEAD") return fail("Method not allowed", 405);
  const head = await env.MEDIA.head(key);
  if (!head) return fail("Pratinjau tidak ditemukan", 404);
  const size = head.size, base = { "content-type": type, "cache-control": "private, no-store", "accept-ranges": "bytes", "x-content-type-options": "nosniff" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (m && (m[1] || m[2])) {
    let start, end;
    if (!m[1]) { start = Math.max(0, size - Number(m[2])); end = size - 1; } else { start = Number(m[1]); end = m[2] ? Math.min(size - 1, Number(m[2])) : size - 1; }
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${size}` } });
    const obj = await env.MEDIA.get(key, { range: { offset: start, length: end - start + 1 } });
    return new Response(request.method === "HEAD" ? null : obj.body, { status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  if (request.method === "HEAD") return new Response(null, { headers: { ...base, "content-length": String(size) } });
  const obj = await env.MEDIA.get(key);
  return new Response(obj.body, { headers: { ...base, "content-length": String(size) } });
}

// ---------- video jadi: MP4 yang dibuat di luar mesin otomatis, dimasukkan admin ke "Menunggu tinjauan" ----------
// Tiga langkah: tambahJadi (catat teks) → PUT /video/preview (file) → aksi "masuk" (periksa file, tampil di tinjauan).
const polos = (v, n) => cleanText(String(v || "").replace(/[<>]/g, ""), n); // YouTube menolak < dan > di judul dan deskripsi
export async function tambahJadi(env, b, { now = Date.now() } = {}) {
  const title = polos(b.title, 100).replace(/\s+/g, " ");
  if (title.length < 5) throw Object.assign(new Error("Judul minimal 5 huruf"), { status: 400 });
  const tags = []; let len = 0;
  for (const t of new Set(String(b.tags || "").split(/[\n,]+/).map((x) => polos(x.replace(/^\s*#/, ""), 60)).filter(Boolean))) { if (len + t.length + 3 > 480) break; tags.push(t); len += t.length + 3; }
  let c = null;
  if (b.company_id) {
    c = await env.DB.prepare("SELECT id, name FROM companies WHERE id=?").bind(cleanText(String(b.company_id), 120)).first();
    if (!c) throw Object.assign(new Error("Perusahaan tidak ditemukan"), { status: 400 });
  }
  const s = { id: `n-${now.toString(36)}`, at: new Date(now).toISOString(), title, company: c ? c.name : "", company_id: c ? c.id : "", hook: "", points: [], closing: "", onscreen: [], caption: "", words: 0, unverified: [],
    jadi: { description: polos(b.description, 4800), tags, tiktok: polos(b.tiktok, 2000) } };
  const all = await readJson(env, SCRIPTS_KEY, []);
  if (all.some((x) => x.id === s.id)) throw Object.assign(new Error("Coba lagi sebentar"), { status: 409 });
  await writeJson(env, SCRIPTS_KEY, [...all, s].slice(-20));
  return s.id;
}
async function masukTinjauan(env, id, { now = Date.now() } = {}) {
  const s0 = (await readJson(env, SCRIPTS_KEY, [])).find((x) => x.id === id);
  if (!s0 || !s0.jadi) throw Object.assign(new Error("Video tidak ditemukan"), { status: 404 });
  if ((s0.video || {}).state) throw Object.assign(new Error("Video ini sudah pernah dimasukkan"), { status: 409 });
  const f = env.MEDIA && await env.MEDIA.head(previewKey(id, "mp4"));
  if (!f) throw Object.assign(new Error("File video belum terkirim"), { status: 409 });
  const h = new Uint8Array(await new Response((await env.MEDIA.get(previewKey(id, "mp4"), { range: { offset: 0, length: 12 } })).body).arrayBuffer()), teks = String.fromCharCode(...h.slice(4, 12));
  if (!teks.startsWith("ftyp") || teks.endsWith("qt  ")) throw Object.assign(new Error("File harus MP4"), { status: 415 });
  const t = new Date(now).toISOString();
  await update(env, id, (s) => { s.video = { state: "pratinjau", at: t, preview_at: t, size: f.size, error: "", checks: [] }; });
  await logActivity(env, "sosmed", `Video jadi "${s0.title}" dimasukkan admin dan menunggu tinjauan.`).catch(() => {});
}

/** Pemicu render dari cron Cloudflare (lebih tepat waktu daripada jadwal GitHub, dan tidak mati setelah 60 hari repo sepi).
 * Butuh secret Cloudflare GITHUB_TOKEN (fine-grained, repo OnivLa saja, izin Actions: Read and write). Hanya memicu bila ada naskah siap. */
export async function triggerRender(env, { now = Date.now(), force = false, id = "" } = {}) {
  const st = await readVideoSettings(env);
  const save = async (t) => { const cur = await readVideoSettings(env); cur.trigger = t; await writeJson(env, VIDEO_KEY, cur); return t; };
  if (!env.GITHUB_TOKEN) return { ok: false, skipped: "Secret GITHUB_TOKEN belum dipasang di Cloudflare" };
  if (!st.auto_video && !force) return { ok: false, skipped: "Video otomatis dimatikan" };
  // id: admin memilih naskah tertentu ("Buat & unggah sekarang") → tanpa masa tinjau 24 jam, tetapi tetap butuh audio,
  // tidak ditahan, angka terverifikasi/diizinkan, dan belum dirender/terunggah.
  if (id) {
    const s = (await readJson(env, SCRIPTS_KEY, [])).find((x) => x.id === id);
    if (!s) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
    const v = videoState(s, now);
    if (!["siap", "tunggu"].includes(v.state)) throw Object.assign(new Error(`Naskah ini tidak bisa dibuat sekarang (${v.state}${v.reason ? ": " + v.reason : ""}).`), { status: 409 });
  }
  const { job, reason } = await nextJob(env, { now, peek: true, force: id }).catch((e) => ({ job: null, reason: e.message }));
  if (!job) return save({ at: new Date(now).toISOString(), ok: true, started: false, note: reason || "tidak ada naskah siap" });
  const err = await dispatch(env, id ? { job_id: id } : {});
  const t = await save({ at: new Date(now).toISOString(), ok: !err, started: !err, job: job.id, ...(err ? { error: err } : {}) });
  await logActivity(env, "sosmed", err ? `Pemicu render gagal: ${err}` : `Memicu render video "${job.title}" di GitHub.`).catch(() => {});
  if (err && waConfigured(env)) await sendWhatsApp(env, `OnivLa: pemicu render video gagal. ${err}`).catch(() => {});
  return t;
}

/** Daftar centang: perusahaan terbit yang sudah dibahas (video di YouTube/Originals, artikel) dan yang naskahnya sedang antre. */
export async function coverage(env, scripts, now = Date.now()) {
  if (!env.DB) return [];
  const low = (x) => String(x || "").toLowerCase().trim();
  const [cos, vids, ins] = await Promise.all([
    env.DB.prepare("SELECT id, name, category FROM companies WHERE status='published' ORDER BY name").all(),
    env.DB.prepare("SELECT title, company, url FROM videos WHERE status='published'").all(),
    env.DB.prepare("SELECT company FROM insights WHERE status='published'").all()]).then((r) => r.map((x) => x.results || []));
  return cos.map((c) => {
    const mine = scripts.filter((s) => s.company_id === c.id || low(s.company) === low(c.name));
    const yt = mine.filter((s) => s.video && s.video.state === "terunggah").map((s) => ({ title: s.title, youtube_id: s.video.youtube_id }));
    const site = vids.filter((v) => low(v.company) === low(c.name)).map((v) => ({ title: v.title, url: v.url }));
    const antre = mine.filter((s) => ["siap", "tunggu", "render", "perlu-izin", "ditahan", "pratinjau", "mengunggah"].includes(videoState(s, now).state)).map((s) => ({ id: s.id, title: s.title, state: videoState(s, now).state }));
    const articles = ins.filter((i) => low(i.company) === low(c.name)).length;
    return { id: c.id, name: c.name, category: c.category || "", video: yt.length || site.length ? { youtube: yt, site } : null, articles, antre };
  }).sort((a, b) => (!!b.video - !!a.video) || (b.antre.length - a.antre.length) || a.name.localeCompare(b.name, "id"));
}

/** Hasil pemeriksaan otomatis dari runner (frame hitam, gambar macet, gerak, kamera): maks 8 baris pendek. */
const cleanChecks = (c) => (Array.isArray(c) ? c : []).slice(0, 8).filter((x) => x && typeof x === "object")
  .map((x) => ({ name: cleanText(String(x.name || ""), 40), ok: x.ok === true, note: cleanText(String(x.note || ""), 200) })).filter((x) => x.name);

/** Runner melapor hasil: {id, ok, youtube_id, thumbnail, error, facebook_id?, facebook_state?, facebook_error?}. */
export async function finishJob(env, b, { now = Date.now() } = {}) {
  const id = cleanText(String(b.id || ""), 40);
  if (b.facebook_only === true) { // video lama yang sudah terunggah dikirim ke Facebook: hanya catat hasil Facebook, data YouTube tetap
    const fid = /^\d{5,25}$/.test(String(b.facebook_id || "")) ? String(b.facebook_id) : "";
    if (!fid) throw Object.assign(new Error("facebook_id tidak valid"), { status: 400 });
    const s = await update(env, id, (s) => { if ((s.video || {}).state === "terunggah") s.video.facebook = { id: fid, state: b.facebook_state === "PUBLISHED" ? "PUBLISHED" : "DRAFT" }; });
    if (!s) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
    if ((s.video || {}).state !== "terunggah") throw Object.assign(new Error("Naskah ini belum terunggah ke YouTube"), { status: 409 });
    await logActivity(env, "sosmed", `Video "${s.title}" dikirim ke Facebook Reels${s.video.facebook.state === "DRAFT" ? " sebagai draf" : ""}.`).catch(() => {});
    return { id, state: s.video.state, facebook: s.video.facebook };
  }
  if (b.preview === true && b.ok === true) { // render selesai dalam mode tinjau: video menunggu persetujuan di admin
    const s = await update(env, id, (s) => { const t = new Date(now).toISOString(); s.video = { ...(s.video || {}), state: "pratinjau", at: t, preview_at: t, size: Math.max(0, Number(b.size) || 0), error: "", checks: cleanChecks(b.checks) }; });
    if (!s) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
    await logActivity(env, "sosmed", `Video "${s.title}" selesai dirender dan menunggu tinjauan di admin.`).catch(() => {});
    if (waConfigured(env)) await sendWhatsApp(env, `OnivLa: video "${s.title}" siap ditinjau. Buka admin → Video otomatis untuk menonton lalu Setujui & unggah.`).catch(() => {});
    return { id, state: "pratinjau" };
  }
  if (b.publish === true && b.ok !== true) { // unggah video yang sudah disetujui gagal: pratinjau tetap ada, bisa disetujui lagi
    const s = await update(env, id, (s) => { s.video = { ...(s.video || {}), state: "pratinjau", error: "Unggah gagal: " + cleanText(String(b.error || "tanpa keterangan"), 280) }; });
    if (!s) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
    await logActivity(env, "sosmed", `Unggah video "${s.title}" gagal: ${s.video.error}`).catch(() => {});
    return { id, state: "pratinjau" };
  }
  const ok = b.ok === true, yt = cleanText(String(b.youtube_id || ""), 20);
  // Facebook Reels opsional: id angka + status (DRAFT/PUBLISHED), atau pesan gagal; YouTube tetap dianggap berhasil
  const fbId = /^\d{5,25}$/.test(String(b.facebook_id || "")) ? String(b.facebook_id) : "";
  const fb = fbId ? { id: fbId, state: b.facebook_state === "PUBLISHED" ? "PUBLISHED" : "DRAFT" } : b.facebook_error ? { error: cleanText(String(b.facebook_error), 280) } : null;
  if (ok && !/^[A-Za-z0-9_-]{6,20}$/.test(yt)) throw Object.assign(new Error("youtube_id tidak valid"), { status: 400 });
  // MP4 pratinjau disimpan 7 hari setelah tayang agar masih bisa diunduh (mis. untuk TikTok), lalu dihapus otomatis
  const kept = ok && env.MEDIA && env.MEDIA.head ? !!(await env.MEDIA.head(previewKey(id, "mp4")).catch(() => null)) : false;
  const s = await update(env, id, (s) => {
    const v = s.video || {};
    s.video = ok ? { ...v, state: "terunggah", at: new Date(now).toISOString(), youtube_id: yt, thumbnail: b.thumbnail === true, error: "", ...(fb ? { facebook: fb } : {}), ...(kept ? { mp4_until: new Date(now + KEEP_MP4_MS).toISOString() } : {}) }
      : { ...v, state: "gagal", at: new Date(now).toISOString(), error: cleanText(String(b.error || "gagal tanpa keterangan"), 300) };
  });
  if (!s) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
  if (ok) { await pruneKept(env, now);
    const st = await readVideoSettings(env), up = (await readJson(env, SCRIPTS_KEY, [])).filter((x) => x.video && x.video.state === "terunggah").length;
    st.episodes = Math.max((Number(st.episodes) || 0) + 1, up); await writeJson(env, VIDEO_KEY, st); } // nomor episode seri tetap naik walau daftar naskah dipangkas
  await logActivity(env, "sosmed", ok ? `Video "${s.title}" terunggah ke YouTube (${yt})${b.privacy === "private" ? ", masih privat" : ""}${fb ? (fb.id ? `; Facebook Reels ${fb.state === "DRAFT" ? "sebagai draf" : "terbit"}` : `; Facebook gagal: ${fb.error}`) : ""}.` : `Video "${s.title}" gagal: ${s.video.error}`);
  return { id, state: s.video.state };
}

/** /api/admin/kantor/video (GET status, POST pengaturan atau aksi), /video/next (POST, runner), /video/done (POST, runner),
 * /video/preview (PUT runner, GET admin). */
export async function videoAdmin(request, env, path, url) {
  try {
    if (path.endsWith("/video/preview")) return await previewFile(request, env, url);
    if (path.endsWith("/video/next")) {
      if (request.method !== "POST") return fail("Method not allowed", 405);
      let b; try { b = await request.json(); } catch { b = {}; }
      return json({ ok: true, data: await nextJob(env, { force: cleanText(String(b.id || ""), 40), peek: b.peek === true, slot: b.slot === true }) });
    }
    if (path.endsWith("/video/done")) {
      if (request.method !== "POST") return fail("Method not allowed", 405);
      let b; try { b = await request.json(); } catch { b = {}; }
      return json({ ok: true, data: await finishJob(env, b || {}) });
    }
    const st = await readVideoSettings(env);
    if (request.method === "POST") {
      let b; try { b = await request.json(); } catch { b = {}; }
      if (b && b.trigger === true) return json({ ok: true, data: await triggerRender(env, { force: true, id: cleanText(String(b.id || ""), 40) }) }); // tombol "Render sekarang" / "Buat & unggah sekarang"
      if (b.jadi && typeof b.jadi === "object") return json({ ok: true, data: { id: await tambahJadi(env, b.jadi) } });
      if (b.id && b.action === "masuk") { const id = cleanText(String(b.id), 40); await masukTinjauan(env, id); return json({ ok: true, data: { id, state: "pratinjau" } }); }
      if (b.id) {
        const act = String(b.action || ""), id = cleanText(String(b.id), 40);
        if (!["tahan", "lepas", "izinkan", "ulang", "buang", "setujui", "tolak"].includes(act)) return fail("Aksi tidak dikenal", 400);
        if (!["setujui", "buang"].includes(act) && (await readJson(env, SCRIPTS_KEY, [])).some((x) => x.id === id && x.jadi)) return fail("Video jadi hanya bisa disetujui atau dibuang", 409);
        if (act === "setujui") { // pratinjau disetujui: GitHub mengunggah MP4 yang sama ke YouTube (+ Facebook) tanpa render ulang
          const s0 = (await readJson(env, SCRIPTS_KEY, [])).find((x) => x.id === id);
          if (!s0) return fail("Naskah tidak ditemukan", 404);
          if (videoState(s0).state !== "pratinjau") return fail("Naskah ini tidak sedang menunggu tinjauan", 409);
          if (!env.MEDIA || !(await env.MEDIA.head(previewKey(id, "mp4")))) return fail("File pratinjau tidak ada; render ulang dulu", 409);
          if (!env.GITHUB_TOKEN) return fail("Secret GITHUB_TOKEN belum dipasang di Cloudflare", 503);
          const err = await dispatch(env, { job_id: id, publish: "true" });
          if (err) return fail(err, 502);
          await update(env, id, (s) => { s.video = { ...(s.video || {}), state: "mengunggah", at: new Date().toISOString(), error: "" }; });
          await logActivity(env, "sosmed", `Video "${s0.title}" disetujui; mulai diunggah.`).catch(() => {});
        }
        if (act === "tolak" || act === "ulang" || act === "buang") await dropPreview(env, id);
        if (act === "buang") {
          // Buang naskah dari daftar Bagong beserta audionya (video yang sudah di YouTube tidak tersentuh).
          const all = await readJson(env, SCRIPTS_KEY, []), s = all.find((x) => x.id === id);
          if (!s) return fail("Naskah tidak ditemukan", 404);
          if ((s.video || {}).state === "render") return fail("Naskah sedang dirender; tunggu selesai dulu", 409);
          await writeJson(env, SCRIPTS_KEY, all.filter((x) => x.id !== id));
          if (env.MEDIA && env.MEDIA.delete) { await env.MEDIA.delete(`_system/audio/${id}.mp3`).catch(() => {}); await env.MEDIA.delete(`_system/audio/${id}.words.json`).catch(() => {}); }
          await logActivity(env, "penulis", `Naskah dibuang: "${String(s.title || id).slice(0, 80)}".`).catch(() => {});
        }
        const s = act === "buang" || act === "setujui" ? true : await update(env, id, (s) => {
          const v = s.video || {};
          if (act === "tahan" || act === "tolak") s.video = { ...v, state: "ditahan" };
          if (act === "lepas" || act === "ulang") s.video = { ...v, state: "", tries: 0, error: "" };
          if (act === "izinkan") s.video = { ...v, allowed: true };
        });
        if (!s) return fail("Naskah tidak ditemukan", 404);
      } else {
        if (typeof b.auto_video === "boolean") st.auto_video = b.auto_video;
        if (typeof b.facebook === "boolean") st.facebook = b.facebook;
        if (typeof b.review === "boolean") st.review = b.review;
        if (typeof b.series === "string") st.series = cleanText(b.series, 40); // "" = tanpa format seri
        if (["private", "unlisted", "public"].includes(b.privacy)) st.privacy = b.privacy;
        await writeJson(env, VIDEO_KEY, st);
      }
    } else if (request.method !== "GET") return fail("Method not allowed", 405);
    await pruneKept(env).catch(() => {}); // MP4 lebih dari 7 hari setelah tayang dibuang
    const now = Date.now(), all = await readJson(env, SCRIPTS_KEY, []);
    const fyp = await fypFor(env, all); // skor kelayakan FYP 1-100 (panduan) per naskah/video
    const items = all.slice().reverse().map((s) => ({ id: s.id, title: s.title, company: s.company, ...(s.jadi ? { jadi: true } : {}), ...videoState(s, now), ...((s.video || {}).state === "terunggah" || s.jadi ? {} : { fyp: fyp.get(s.id) }) })); // yang sudah tayang dinilai penonton
    // video yang menunggu tinjauan: caption TikTok siap salin (TikTok diunggah manual)
    const st2 = await readVideoSettings(env), up = all.filter((x) => x.video && x.video.state === "terunggah").length, site = String(env.SITE_URL || "").replace(/\/+$/, "");
    // + judul, deskripsi, tag YouTube siap salin (juga untuk 6 video terakhir yang sudah terunggah; nomor episode tidak diketahui lagi)
    let nUp = 0;
    for (const it of items) {
      if (it.state !== "pratinjau" && !(it.state === "terunggah" && nUp++ < 6)) continue;
      const s = all.find((x) => x.id === it.id), m = uploadMeta(s, await companyOf(env, s), site, it.state === "pratinjau" ? seriesOf(st2, up) : (st2.series === "" ? null : { name: st2.series || DEFAULT_SERIES }));
      Object.assign(it, { tiktok: m.tiktok, comment: m.comment, yt_title: m.title, description: m.description, tags: m.tags.join(", ") });
    }
    return json({ ok: true, data: { settings: await readVideoSettings(env), items, coverage: await coverage(env, all, now), trigger: { configured: !!env.GITHUB_TOKEN, repo: String(env.GITHUB_REPO || GITHUB_REPO) } } });
  } catch (e) { return json({ ok: false, error: String(e && e.message || e).slice(0, 300) }, (e && e.status) || 502); }
}
