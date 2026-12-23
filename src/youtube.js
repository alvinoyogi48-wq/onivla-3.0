// Sinkron otomatis channel YouTube OnivLa → OnivLa Originals.
// Dijalankan oleh Cron Trigger (lihat wrangler.toml) dan tombol "Cek sekarang" di Admin Studio.
// - Membaca feed publik YouTube (tanpa API key): https://www.youtube.com/feeds/videos.xml?channel_id=UC…
// - Video baru masuk ke tabel videos (status: published, atau draft bila YT_AUTO_PUBLISH = "0").
// - Ditautkan ke perusahaan bila judulnya menyebut nama/merek perusahaan yang sudah ada.
// - Profil perusahaan TIDAK pernah dibuat atau diterbitkan otomatis (data wajib bersumber, tidak ditebak).
// Status disimpan di R2 (_system/youtube-sync.json; tidak dapat diakses publik), jadi tidak perlu migrasi D1.
import { json, fail, cleanText, slug } from "./util.js";
import { draftArticle } from "./article.js";
import { recordViews } from "./target.js";
import { logActivity, readJson, SCRIPTS_KEY } from "./kantor.js";
import { titleKey, emptyTitle, titleFromText, nameWords, isCommon } from "./mutu.js";

const STATE_KEY = "_system/youtube-sync.json";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const HDR = { "user-agent": UA, "accept-language": "id,en;q=0.8" };
const CHANNEL_RE = /^UC[A-Za-z0-9_-]{22}$/;
const VID_RE = /^[A-Za-z0-9_-]{11}$/;
const RESERVED = new Set(["sector", "facets", "import", "new"]);
const LEGAL = /^(pt|cv|tbk|persero|perum|ud|fa)$/i;

const decode = (s) => String(s || "")
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const tag = (xml, name) => { const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml); return m ? decode(m[1]).trim() : ""; };

/** Mengurai feed Atom YouTube menjadi daftar video (terbaru dulu). */
/** Judul video untuk situs: tagar (#Shorts, #BisnisIndonesia, …) dibuang. */
export const siteTitle = (t) => String(t || "").replace(/(^|\s)#[\p{L}\p{N}_]+/gu, " ").replace(/\s+/g, " ").trim() || String(t || "");
export function parseFeed(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const id = tag(e, "yt:videoId");
    if (!VID_RE.test(id)) continue;
    const link = (/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/.exec(e) || [])[1] || "";
    const at = tag(e, "published"), likes = /<media:starRating[^>]*\bcount="(\d+)"/.exec(e);
    const views = /<media:statistics[^>]*\bviews="(\d+)"/.exec(e);
    out.push({ id, title: tag(e, "title"), published: tag(e, "published").slice(0, 10), description: tag(e, "media:description"), shortsLink: /\/shorts\//.test(link), ...(views ? { views: Number(views[1]) } : {}), ...(views && Date.parse(at) ? { publishedAt: at } : {}), ...(likes ? { likes: Number(likes[1]) } : {}) });
  }
  return out;
}

/** Deskripsi YouTube yang rapi untuk situs: tanpa baris yang hanya berisi tagar, maks. 1500 huruf. */
export function cleanDescription(d) {
  const lines = String(d || "").split(/\r?\n/).filter((l) => !/^\s*(#[\p{L}\p{N}_]+\s*)+$/u.test(l));
  return cleanText(lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), 1500);
}

/** Slug video dari judul: bagian sebelum "|", tanpa emoji, maks. 60 huruf di batas kata. */
export function videoSlug(title) {
  let s = slug(String(title || "").split("|")[0]);
  if (s.length > 60) s = s.slice(0, 60).replace(/-[^-]*$/, "");
  return s || "video";
}

/** Kata kunci pencocokan per perusahaan: nama tanpa PT/Tbk, kata pertamanya, dan merek. */
export function companyKeys(c) {
  const words = String(c.name || "").split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}&.-]/gu, "")).filter((w) => w && !LEGAL.test(w));
  const keys = new Set();
  if (words.length) { keys.add(words.join(" ")); if (words[0].length >= 4 && !isCommon(words[0])) keys.add(words[0]); /* "Bank" bukan penanda satu perusahaan */ }
  for (const b of String(c.brands || "").split(/[,\n]/)) { const t = b.trim(); if (t.length >= 3) keys.add(t); }
  return [...keys];
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Perusahaan yang disebut di judul (kecocokan terpanjang; ambigu → tidak ditautkan). */
export function matchCompany(title, companies) {
  let best = null, bestLen = 0, tie = false;
  for (const c of companies) for (const k of companyKeys(c)) {
    if (!new RegExp(`(^|[^\\p{L}\\p{N}])${esc(k)}($|[^\\p{L}\\p{N}])`, "iu").test(title)) continue;
    if (k.length > bestLen) { best = c; bestLen = k.length; tie = false; } else if (k.length === bestLen && best && best.id !== c.id) tie = true;
  }
  return tie ? null : best;
}

/** Perusahaan dari deskripsi: tautan profil OnivLa, $KODE/#KODE saham, atau nama lengkapnya. Hanya bila tepat satu perusahaan yang cocok. */
export function matchDescription(desc, companies) {
  const d = String(desc || ""), one = (list) => { const u = [...new Set(list)]; return u.length === 1 ? u[0] : null; };
  const ids = new Set([...d.matchAll(/\/companies\/([a-z0-9-]+)/gi)].map((m) => m[1].toLowerCase()));
  const byLink = companies.filter((c) => ids.has(c.id)); if (byLink.length) return one(byLink);
  const byTicker = companies.filter((c) => /^[A-Z]{4}$/.test(c.ticker || "") && new RegExp(`[$#]${c.ticker}\\b`).test(d)); if (byTicker.length) return one(byTicker);
  const text = ` ${nameWords(d).join(" ")} `;
  return one(companies.filter((c) => { const w = nameWords(c.name); return w.length >= 2 && text.includes(` ${w.join(" ")} `); }));
}

/** Usulan nama perusahaan dari judul video (hanya untuk mengisi formulir; tetap diperiksa admin). */
export const nameHint = (title) => cleanText(String(title || "").split(/[:|—–!?]| - /)[0].replace(/[^\p{L}\p{N}&.' -]/gu, " ").replace(/\s+/g, " ").trim(), 80);

async function readState(env) {
  try { const o = await env.MEDIA.get(STATE_KEY); return o ? JSON.parse(await new Response(o.body).text()) : {}; } catch { return {}; }
}
const writeState = (env, s) => env.MEDIA.put(STATE_KEY, JSON.stringify(s), { httpMetadata: { contentType: "application/json" } });

async function resolveChannel(env, state) {
  const fixed = String(env.YT_CHANNEL_ID || "").trim();
  if (CHANNEL_RE.test(fixed)) return fixed;
  if (CHANNEL_RE.test(state.channelId || "") && state.handle === env.YT_HANDLE) return state.channelId;
  const handle = String(env.YT_HANDLE || "").trim().replace(/^@?/, "@");
  if (!/^@[A-Za-z0-9._-]{3,30}$/.test(handle)) throw new Error("YT_HANDLE belum diisi di wrangler.toml");
  const r = await fetch(`https://www.youtube.com/${handle}`, { headers: HDR, redirect: "follow" });
  const html = await r.text();
  const id = (/"externalId":"(UC[A-Za-z0-9_-]{22})"/.exec(html) || /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})"/.exec(html) || [])[1];
  if (!id) throw new Error(`ID channel untuk ${handle} tidak ditemukan (HTTP ${r.status})`);
  return id;
}

/** ID video unik (urutan halaman: terbaru dulu) dari HTML tab channel. */
export function pageVideoIds(html, max = 30) {
  const out = [];
  // m.youtube.com menyandikan ytInitialData sebagai string (\x22 = ", \" = ")
  const text = String(html).replace(/\\x22/g, '"').replace(/\\"/g, '"');
  for (const m of text.matchAll(/"videoId":\s*"([A-Za-z0-9_-]{11})"/g)) { if (!out.includes(m[1])) out.push(m[1]); if (out.length >= max) break; }
  return out;
}

/** Daftar video terbaru channel. Feed RSS dulu; bila YouTube menolak (mis. 503 untuk server Cloudflare),
 *  feed playlist Uploads, lalu halaman channel (tab Video + Shorts) dengan judul dari oEmbed. */
async function fetchVideos(env, channelId) {
  const tries = [];
  for (const q of [`channel_id=${channelId}`, `playlist_id=UU${channelId.slice(2)}`]) {
    try {
      const r = await fetch(`https://www.youtube.com/feeds/videos.xml?${q}`, { headers: HDR });
      if (r.ok) { const feed = parseFeed(await r.text()); if (feed.length) return { source: q.split("=")[0] === "channel_id" ? "feed" : "uploads-feed", feed }; tries.push("feed kosong"); }
      else tries.push(`feed HTTP ${r.status}`);
    } catch (e) { tries.push("feed " + (e.message || e)); }
  }
  const base = `https://www.youtube.com/channel/${channelId}`;
  const tabs = [];
  for (const [tab, shorts] of [["videos", false], ["shorts", true]]) {
    try {
      const r = await fetch(`${base}/${tab}`, { headers: HDR, redirect: "follow" });
      if (!r.ok) { tries.push(`${tab} HTTP ${r.status}`); continue; }
      const ids = pageVideoIds(await r.text());
      if (!ids.length) tries.push(`${tab}: tidak ada video (${new URL(r.url || base).host})`);
      for (const id of ids) if (!tabs.some((t) => t.id === id)) tabs.push({ id, shortsLink: shorts });
    } catch (e) { tries.push(`${tab} ${e.message || e}`); }
  }
  if (!tabs.length) throw new Error(`Daftar video tidak dapat dibaca (${tries.join("; ")})`);
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  return { source: "channel-page", feed: tabs.map((t) => ({ ...t, title: "", published: today, description: "", needsTitle: true })) };
}

async function oembedTitle(id) {
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + id)}`, { headers: HDR });
  if (!r.ok) return "";
  const j = await r.json().catch(() => ({}));
  return cleanText(j.title || "", 180);
}

/** Shorts? Dari tautan feed, atau youtube.com/shorts/<id> yang menjawab 200 (video biasa dialihkan). */
async function isShortsVideo(v) {
  if (v.shortsLink) return true;
  try { const r = await fetch(`https://www.youtube.com/shorts/${v.id}`, { method: "HEAD", redirect: "manual", headers: { "user-agent": UA } }); return r.status === 200; } catch { return false; }
}

/** Satu putaran sinkron. Mengembalikan ringkasan; status disimpan untuk Admin Studio. */
export async function syncYouTube(env, { trigger = "cron" } = {}) {
  const state = await readState(env);
  const result = { at: new Date().toISOString(), trigger, ok: false, handle: env.YT_HANDLE || "", channelId: "", source: "", checked: 0, imported: [], linked: [], articles: [], article_errors: [], error: "" };
  try {
    if (!env.DB || !env.MEDIA) throw new Error("Binding DB/MEDIA tidak tersedia");
    result.channelId = await resolveChannel(env, state);
    const { source, feed } = await fetchVideos(env, result.channelId);
    result.source = source;
    result.checked = feed.length;
    if (feed.some((v) => Number.isFinite(v.views))) { state.feed = feed.map((v) => ({ yt: v.id, title: v.title, published: v.published, views: v.views })); state.feedAt = result.at;
      try { await recordViews(env, feed); } catch (e) { console.warn("target FYP", e && e.message); } }
    const seen = new Set(state.seen || []);
    const companies = (await env.DB.prepare("SELECT * FROM companies").all()).results || [];
    // video buatan OnivLa sendiri: perusahaannya sudah pasti dari naskah (judul seperti "Gedung di Cibitung..." tidak menyebut nama perusahaan)
    const ytCo = new Map((await readJson(env, SCRIPTS_KEY, [])).filter((x) => x.video && x.video.youtube_id && x.company_id)
      .map((x) => [x.video.youtube_id, companies.find((c) => c.id === x.company_id)]).filter(([, c]) => c));
    const ytOf = (url) => (/(?:shorts\/|v=|youtu\.be\/)([A-Za-z0-9_-]{6,20})/.exec(String(url || "")) || [])[1] || "";
    const publish = String(env.YT_AUTO_PUBLISH ?? "1") !== "0";

    for (const v of feed.slice().reverse()) {
      if (seen.has(v.id)) continue;
      const exists = await env.DB.prepare("SELECT id FROM videos WHERE instr(url, ?) > 0 LIMIT 1").bind(v.id).first();
      if (exists) { seen.add(v.id); continue; }
      if (v.needsTitle) { v.title = await oembedTitle(v.id); if (!v.title) continue; } // coba lagi di putaran berikutnya
      seen.add(v.id);
      const shorts = await isShortsVideo(v);
      v.title = siteTitle(v.title); // "#Shorts" dan tagar lain tidak ikut ke judul di situs
      if (emptyTitle(v.title)) v.title = titleFromText(cleanDescription(v.description)) || v.title; // judul bawaan aplikasi ("16 Desember 2026")
      const co = ytCo.get(v.id) || matchCompany(v.title, companies) || matchDescription(v.description, companies);
      // Unggahan ulang: judul sama dengan video yang sudah ada → draft (admin memilih mana yang dipakai), tanpa artikel kedua.
      const twin = emptyTitle(v.title) ? null : ((await env.DB.prepare("SELECT id, title FROM videos WHERE status!='archived'").all()).results || []).find((x) => titleKey(x.title) === titleKey(v.title));
      const status = publish && !twin && !emptyTitle(v.title) ? "published" : "draft";
      let id = videoSlug(v.title);
      if (RESERVED.has(id)) id += "-video";
      for (let n = 2; await env.DB.prepare("SELECT 1 FROM videos WHERE id=?").bind(id).first(); n++) id = `${videoSlug(v.title)}-${n}`;
      await env.DB.prepare("INSERT INTO videos (id, title, company, category, description, url, thumbnail_url, duration, published_at, featured, status) VALUES (?,?,?,?,?,?,?,?,?,0,?)")
        .bind(id, cleanText(v.title, 180), co ? co.name : "", co ? cleanText(co.category, 80) : "", cleanDescription(v.description),
          shorts ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`, "", "", v.published, status).run();
      result.imported.push({ id, yt: v.id, title: v.title, company: co ? co.name : "", status, shorts, ...(twin ? { twin: twin.id } : {}) });
    }

    // Judul di situs yang masih bawaan aplikasi diganti begitu judul YouTube (atau deskripsinya) memberi judul yang jelas.
    result.retitled = [];
    for (const v of feed) {
      const row = await env.DB.prepare("SELECT id, title, description FROM videos WHERE instr(url, ?) > 0 LIMIT 1").bind(v.id).first();
      if (!row || !emptyTitle(row.title)) continue;
      const t = v.title && !emptyTitle(siteTitle(v.title)) ? siteTitle(v.title) : titleFromText(row.description || cleanDescription(v.description));
      if (!t || emptyTitle(t)) continue;
      await env.DB.prepare("UPDATE videos SET title=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(cleanText(t, 180), row.id).run();
      result.retitled.push({ id: row.id, title: t });
    }

    // Deskripsi video yang masih kosong diisi dari YouTube (yang sudah ada tidak ditimpa).
    result.described = [];
    for (const v of feed) {
      const d = cleanDescription(v.description || "");
      if (!d) continue;
      const row = await env.DB.prepare("SELECT id FROM videos WHERE instr(url, ?) > 0 AND COALESCE(description,'')='' LIMIT 1").bind(v.id).first();
      if (!row) continue;
      await env.DB.prepare("UPDATE videos SET description=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(d, row.id).run();
      result.described.push(row.id);
    }

    // Video impor yang belum bertaut: coba tautkan lagi (mis. profil perusahaannya baru dibuat).
    const auto = new Set([...(state.importedIds || []), ...result.imported.map((x) => x.id)]);
    for (const id of auto) {
      const row = await env.DB.prepare("SELECT id, title, company, url, description FROM videos WHERE id=?").bind(id).first();
      if (!row || row.company) continue;
      const co = ytCo.get(ytOf(row.url)) || matchCompany(row.title, companies) || matchDescription(row.description, companies);
      if (!co) continue;
      await env.DB.prepare("UPDATE videos SET company=?, category=CASE WHEN COALESCE(category,'')='' THEN ? ELSE category END, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(co.name, cleanText(co.category, 80), id).run();
      result.linked.push({ id, company: co.name });
    }
    state.importedIds = [...auto].filter(Boolean).slice(-200);

    // Draft artikel otomatis (Workers AI) untuk video impor yang sudah bertaut ke profil perusahaan.
    // Selalu draft; dibatasi per putaran agar ringan. YT_AUTO_ARTICLE = "0" mematikannya.
    if (env.AI && String(env.YT_AUTO_ARTICLE ?? "1") !== "0") {
      state.articles = state.articles || {};
      state.article_fails = state.article_fails || {};
      let budget = trigger === "cron" ? 2 : 1;
      for (const id of state.importedIds) {
        if (budget <= 0) break;
        if (state.articles[id] || (state.article_fails[id] || 0) >= 3) continue; // gagal 3x: berhenti mencoba (admin masih bisa meminta manual)
        const row = await env.DB.prepare("SELECT company FROM videos WHERE id=?").bind(id).first();
        if (!row || !row.company) continue;
        budget--;
        try {
          const a = await draftArticle(env, id); state.articles[id] = { ...a, at: new Date().toISOString() }; result.articles.push(a);
          await logActivity(env, "penulis", `Draft artikel "${a.title}" dari video baru.`, { type: "insights", id: a.id }, { unverified: a.unverified });
        }
        catch (e) {
          if (e && e.twin) { state.articles[id] = { skipped: e.twinId, at: new Date().toISOString() }; continue; } // sudah ada artikel serupa
          state.article_fails[id] = (state.article_fails[id] || 0) + 1;
          result.article_errors.push({ video: id, error: String(e && e.message || e).slice(0, 200) });
        }
      }
    }
    state.seen = [...seen].slice(-500);
    state.channelId = result.channelId; state.handle = env.YT_HANDLE;
    result.ok = true;
  } catch (e) {
    result.error = String(e && e.message || e).slice(0, 300);
    console.error("youtube-sync", result.error);
  }
  for (const x of result.imported) await logActivity(env, "sosmed", `Video baru masuk Originals: ${x.title}${x.company ? ` (tertaut ke ${x.company})` : " (belum ada profil perusahaan)"}${x.twin ? `. Judulnya sama dengan video ${x.twin}, jadi disimpan sebagai draft` : ""}.`, { type: "videos", id: x.id });
  for (const x of result.linked) await logActivity(env, "sosmed", `Video ${x.id} ditautkan ke ${x.company}.`, { type: "videos", id: x.id });
  for (const x of result.retitled || []) await logActivity(env, "sosmed", `Judul video ${x.id} dirapikan jadi "${x.title}".`, { type: "videos", id: x.id });
  if (result.described && result.described.length) await logActivity(env, "sosmed", `Deskripsi diisi dari YouTube: ${result.described.join(", ")}.`);
  state.last = result;
  try { await writeState(env, state); } catch (e) { console.error("youtube-sync state", e); }
  return result;
}

/** GET /api/admin/youtube — status sinkron + video impor yang belum punya profil perusahaan. */
export async function youtubeStatus(env) {
  const state = await readState(env);
  const ids = state.importedIds || [];
  const pending = [];
  for (const id of ids) {
    const row = await env.DB.prepare("SELECT id, title, company, status FROM videos WHERE id=?").bind(id).first();
    if (row && !row.company) pending.push({ id: row.id, title: row.title, status: row.status, name_hint: nameHint(row.title) });
  }
  const arts = state.articles || {};
  const articles = [];
  for (const a of Object.values(arts).filter((x) => x && x.id).sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 10)) {
    const row = await env.DB.prepare("SELECT id, title, status FROM insights WHERE id=?").bind(a.id).first();
    if (row) articles.push({ id: row.id, title: row.title, status: row.status, video: a.video, at: a.at, unverified: a.unverified || [] });
  }
  return json({ ok: true, data: { handle: env.YT_HANDLE || "", channelId: state.channelId || "", auto_publish: String(env.YT_AUTO_PUBLISH ?? "1") !== "0",
    ai: !!env.AI, auto_article: !!env.AI && String(env.YT_AUTO_ARTICLE ?? "1") !== "0", last: state.last || null, pending, articles } });
}

export async function youtubeAdmin(request, env, path) {
  if (path === "/api/admin/youtube" && request.method === "GET") return youtubeStatus(env);
  if (path === "/api/admin/youtube/sync" && request.method === "POST") {
    const r = await syncYouTube(env, { trigger: "admin" });
    return json({ ok: r.ok, data: r, error: r.ok ? undefined : r.error }, r.ok ? 200 : 502);
  }
  if (path === "/api/admin/youtube/article" && request.method === "POST") {
    let b; try { b = await request.json(); } catch { b = null; }
    const vid = b && cleanText(b.video, 120);
    if (!vid) return fail("video wajib diisi");
    try {
      const a = await draftArticle(env, vid, { allowTwin: true });
      const state = await readState(env);
      state.articles = { ...(state.articles || {}), [vid]: { ...a, at: new Date().toISOString() } };
      await writeState(env, state);
      await logActivity(env, "penulis", `Draft artikel "${a.title}" (diminta admin).`, { type: "insights", id: a.id }, { unverified: a.unverified });
      return json({ ok: true, data: a }, 201);
    } catch (e) { return fail(String(e && e.message || e).slice(0, 300), 422); }
  }
  return fail("Method not allowed", 405);
}
