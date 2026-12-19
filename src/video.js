// Video otomatis: Bagong menulis naskah + audio → GitHub Actions merender video kartun 3D → Petrok mengunggah ke YouTube.
// Worker hanya menyimpan antrean dan metadata (judul, deskripsi, tag). Render dan unggah terjadi di GitHub Actions
// (.github/workflows/video.yml) memakai secret GitHub; kunci YouTube tidak pernah disimpan di Worker, kode, atau chat.
// Status per naskah disimpan di naskah itu sendiri (field `video`) di R2 _system/kantor-scripts.json.
import { json, fail, cleanText } from "./util.js";
import { readJson, writeJson, logActivity, SCRIPTS_KEY } from "./kantor.js";
import { elevenNarration } from "./narration.js";
import { waConfigured, sendWhatsApp } from "./notify.js";

export const VIDEO_KEY = "_system/video-settings.json";
export const VIDEO_DELAY_MS = 24 * 3600e3; // masa tinjau setelah audio jadi
const STALE_MS = 3 * 3600e3;               // render yang tidak melapor dianggap gagal
const MAX_TRIES = 2;
const SLOT_GAP_MS = 3 * 3600e3;            // jarak minimal jadwal cadangan GitHub dari render terakhir
export const RENDER_HOURS_UTC = [4, 11];   // pemicu Cloudflare: 11.17 & 18.17 WIB (cron menit 17)
export const GITHUB_REPO = "alvinoyogi48-wq/onivla-3.0";
const DEFAULTS = { auto_video: false, privacy: "private", per_run: 1, facebook: true }; // facebook: ikut unggah ke Facebook Reels bila secret FB_* ada di GitHub
export const readVideoSettings = async (env) => ({ ...DEFAULTS, ...(await readJson(env, VIDEO_KEY, {})) });

/** Status antrean satu naskah: siap | tunggu | ditahan | perlu-izin | render | terunggah | gagal | tidak. */
export function videoState(s, now = Date.now()) {
  const v = s.video || {};
  if (v.state === "terunggah") return { state: "terunggah", youtube_id: v.youtube_id, at: v.at, ...(v.facebook ? { facebook: v.facebook } : {}) };
  if (v.state === "ditahan") return { state: "ditahan" };
  if (v.state === "render" && now - Date.parse(v.at || 0) < STALE_MS) return { state: "render", at: v.at };
  if (v.state === "gagal" && (v.tries || 0) >= MAX_TRIES) return { state: "gagal", error: v.error || "", tries: v.tries };
  if (!s.audio || !s.audio.at) return { state: "tidak", reason: "audio narasi belum dibuat" };
  if (s.short) return { state: "tidak", reason: "naskah terlalu pendek" };
  if ((s.unverified || []).length && !v.allowed) return { state: "perlu-izin", reason: `angka belum terverifikasi: ${(s.unverified || []).slice(0, 3).join(", ")}` };
  const ready = Date.parse(s.audio.at) + VIDEO_DELAY_MS;
  if (now < ready) return { state: "tunggu", at: new Date(ready).toISOString() };
  return { state: "siap", ...(v.state === "gagal" ? { retry: v.tries || 1, error: v.error || "" } : {}) };
}

const hashTag = (s) => cleanText(String(s || ""), 60).replace(/^(PT|Pt)\.?\s+/, "").replace(/\bTbk\.?$/i, "").replace(/[^\p{L}\p{N}]+/gu, "");
const firstOf = (v, n) => String(v || "").split(/[\n,;]+/).map((x) => cleanText(x.replace(/^\s*[-•*]\s*/, ""), 40)).filter(Boolean).slice(0, n);

/** Judul, deskripsi, dan tag YouTube dari naskah Bagong + profil perusahaan (hanya data yang sudah ada). */
export function uploadMeta(script, company = {}, site = "") {
  const base = cleanText(script.title || `Kisah ${script.company}`, 90);
  const title = (base.length <= 90 ? `${base} #Shorts` : base).slice(0, 100);
  const name = company.name || script.company || "";
  const url = company.id && site ? `${site}/companies/${encodeURIComponent(company.id)}` : "";
  const tags = [...new Set([name, hashTag(name), company.ticker, company.category, ...firstOf(company.brands, 3), "sejarah perusahaan", "bisnis Indonesia", "profil perusahaan", "OnivLa", "Shorts"]
    .map((t) => cleanText(String(t || ""), 60)).filter(Boolean))];
  const keep = []; let len = 0;
  for (const t of tags) { if (len + t.length + 3 > 480) break; keep.push(t); len += t.length + 3; } // batas YouTube 500 karakter
  const hashtags = ["#Shorts", hashTag(name) && `#${hashTag(name)}`, company.ticker && `#${hashTag(company.ticker)}`, "#BisnisIndonesia", "#OnivLa"].filter(Boolean);
  const description = [
    cleanText(script.caption || "", 300) || cleanText(script.hook || "", 300),
    url ? `Profil lengkap ${name}: ${url}` : "",
    "Ditulis dari profil perusahaan bersumber di OnivLa. Bila ada data yang keliru, kabari kami lewat kolom komentar.",
    hashtags.join(" "),
  ].filter(Boolean).join("\n\n").slice(0, 4800);
  return { title, description, tags: keep, categoryId: "27", defaultLanguage: "id", defaultAudioLanguage: "id" };
}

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
  return {
    id: s.id, title: s.title, pola: done % 4, company: { id: c.id || "", name: c.name || s.company, year: c.year || "", ticker: c.ticker || "", category: c.category || "", headquarters: c.headquarters || "" },
    lines: [s.hook, ...(s.points || []), s.closing].filter(Boolean), onscreen: s.onscreen || [], narration: s.eleven || elevenNarration(s),
    audio: `/api/admin/kantor/audio?id=${encodeURIComponent(s.id)}&download=1`,
    ...(s.audio && s.audio.words ? { timing: `/api/admin/kantor/audio?id=${encodeURIComponent(s.id)}&words=1` } : {}),
    meta: uploadMeta(s, c, site), privacy: ["private", "unlisted", "public"].includes(settings.privacy) ? settings.privacy : "private", facebook: settings.facebook !== false,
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
    if (!pick.audio) throw Object.assign(new Error("Audio narasi naskah ini belum dibuat"), { status: 400 });
  } else {
    if (!settings.auto_video) return { job: null, reason: "Video otomatis sedang dimatikan di admin." };
    // Jadwal cadangan GitHub tidak jalan bila render baru saja dimulai (oleh pemicu Cloudflare).
    if (slot && all.some((s) => s.video && s.video.at && ["render", "terunggah", "gagal"].includes(s.video.state) && now - Date.parse(s.video.at) < SLOT_GAP_MS))
      return { job: null, reason: "Render sudah dimulai pemicu Cloudflare dalam 3 jam terakhir; jadwal cadangan GitHub tidak dipakai." };
    pick = all.find((s) => videoState(s, now).state === "siap") || null;
    if (!pick) return { job: null, reason: "Tidak ada naskah yang siap (butuh audio, lolos masa tinjau 24 jam, dan tidak ditahan)." };
  }
  const job = await jobFor(env, pick, settings);
  if (!peek) {
    await update(env, pick.id, (s) => { s.video = { ...(s.video || {}), state: "render", at: new Date(now).toISOString(), tries: ((s.video || {}).tries || 0) + 1 }; });
    await logActivity(env, "sosmed", `Mulai merender video "${pick.title}".`);
  }
  return { job };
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
  const repo = String(env.GITHUB_REPO || GITHUB_REPO);
  let r, err = "";
  try {
    r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/video.yml/dispatches`, {
      method: "POST", body: JSON.stringify({ ref: "main", inputs: id ? { job_id: id } : {} }), signal: AbortSignal.timeout(15000),
      headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "onivla-worker", "content-type": "application/json" } });
    if (r.status !== 204) err = `GitHub menjawab HTTP ${r.status}: ${(await r.text()).slice(0, 160)}`;
  } catch (e) { err = `GitHub tidak bisa dihubungi: ${String(e && e.message || e).slice(0, 120)}`; }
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
    const antre = mine.filter((s) => ["siap", "tunggu", "render", "perlu-izin", "ditahan"].includes(videoState(s, now).state)).map((s) => ({ id: s.id, title: s.title, state: videoState(s, now).state }));
    const articles = ins.filter((i) => low(i.company) === low(c.name)).length;
    return { id: c.id, name: c.name, category: c.category || "", video: yt.length || site.length ? { youtube: yt, site } : null, articles, antre };
  }).sort((a, b) => (!!b.video - !!a.video) || (b.antre.length - a.antre.length) || a.name.localeCompare(b.name, "id"));
}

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
  const ok = b.ok === true, yt = cleanText(String(b.youtube_id || ""), 20);
  // Facebook Reels opsional: id angka + status (DRAFT/PUBLISHED), atau pesan gagal; YouTube tetap dianggap berhasil
  const fbId = /^\d{5,25}$/.test(String(b.facebook_id || "")) ? String(b.facebook_id) : "";
  const fb = fbId ? { id: fbId, state: b.facebook_state === "PUBLISHED" ? "PUBLISHED" : "DRAFT" } : b.facebook_error ? { error: cleanText(String(b.facebook_error), 280) } : null;
  if (ok && !/^[A-Za-z0-9_-]{6,20}$/.test(yt)) throw Object.assign(new Error("youtube_id tidak valid"), { status: 400 });
  const s = await update(env, id, (s) => {
    const v = s.video || {};
    s.video = ok ? { ...v, state: "terunggah", at: new Date(now).toISOString(), youtube_id: yt, thumbnail: b.thumbnail === true, error: "", ...(fb ? { facebook: fb } : {}) }
      : { ...v, state: "gagal", at: new Date(now).toISOString(), error: cleanText(String(b.error || "gagal tanpa keterangan"), 300) };
  });
  if (!s) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
  await logActivity(env, "sosmed", ok ? `Video "${s.title}" terunggah ke YouTube (${yt})${b.privacy === "private" ? ", masih privat" : ""}${fb ? (fb.id ? `; Facebook Reels ${fb.state === "DRAFT" ? "sebagai draf" : "terbit"}` : `; Facebook gagal: ${fb.error}`) : ""}.` : `Video "${s.title}" gagal: ${s.video.error}`);
  return { id, state: s.video.state };
}

/** /api/admin/kantor/video (GET status, POST pengaturan atau aksi), /video/next (POST, runner), /video/done (POST, runner). */
export async function videoAdmin(request, env, path, url) {
  try {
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
      if (b.id) {
        const act = String(b.action || ""), id = cleanText(String(b.id), 40);
        if (!["tahan", "lepas", "izinkan", "ulang", "buang"].includes(act)) return fail("Aksi tidak dikenal", 400);
        if (act === "buang") {
          // Buang naskah dari daftar Bagong beserta audionya (video yang sudah di YouTube tidak tersentuh).
          const all = await readJson(env, SCRIPTS_KEY, []), s = all.find((x) => x.id === id);
          if (!s) return fail("Naskah tidak ditemukan", 404);
          if ((s.video || {}).state === "render") return fail("Naskah sedang dirender; tunggu selesai dulu", 409);
          await writeJson(env, SCRIPTS_KEY, all.filter((x) => x.id !== id));
          if (env.MEDIA && env.MEDIA.delete) { await env.MEDIA.delete(`_system/audio/${id}.mp3`).catch(() => {}); await env.MEDIA.delete(`_system/audio/${id}.words.json`).catch(() => {}); }
          await logActivity(env, "penulis", `Naskah dibuang: "${String(s.title || id).slice(0, 80)}".`).catch(() => {});
        }
        const s = act === "buang" ? true : await update(env, id, (s) => {
          const v = s.video || {};
          if (act === "tahan") s.video = { ...v, state: "ditahan" };
          if (act === "lepas" || act === "ulang") s.video = { ...v, state: "", tries: 0, error: "" };
          if (act === "izinkan") s.video = { ...v, allowed: true };
        });
        if (!s) return fail("Naskah tidak ditemukan", 404);
      } else {
        if (typeof b.auto_video === "boolean") st.auto_video = b.auto_video;
        if (typeof b.facebook === "boolean") st.facebook = b.facebook;
        if (["private", "unlisted", "public"].includes(b.privacy)) st.privacy = b.privacy;
        await writeJson(env, VIDEO_KEY, st);
      }
    } else if (request.method !== "GET") return fail("Method not allowed", 405);
    const now = Date.now(), all = await readJson(env, SCRIPTS_KEY, []);
    const items = all.slice().reverse().map((s) => ({ id: s.id, title: s.title, company: s.company, ...videoState(s, now) }));
    return json({ ok: true, data: { settings: await readVideoSettings(env), items, coverage: await coverage(env, all, now), trigger: { configured: !!env.GITHUB_TOKEN, repo: String(env.GITHUB_REPO || GITHUB_REPO) } } });
  } catch (e) { return json({ ok: false, error: String(e && e.message || e).slice(0, 300) }, (e && e.status) || 502); }
}
