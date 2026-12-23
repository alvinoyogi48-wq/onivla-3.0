// Kantor AI OnivLa — 5 karyawan AI, Kotak Persetujuan, dan laporan mingguan.
import { fypFor } from "./fyp.js";
import { publishedFixes } from "./factcheck.js";
import { queueable } from "./mutu.js";
import { fypTarget } from "./target.js";
import { elevenNarration } from "./narration.js";
import { autoState, makers, readHolds } from "./growth.js";
// Semua data kantor disimpan di R2 (_system/…, tidak dapat diakses publik): tidak perlu migrasi D1.
// Karyawan AI tidak menerbitkan apa pun; hasil kerja masuk Kotak Persetujuan (status draft).
import { json, fail, cleanText } from "./util.js";
import { wibDay, hasStats } from "./stats.js";
import { askJson, unverifiedNumbers } from "./article.js";

const LOG_KEY = "_system/kantor-log.json";
const REPORT_KEY = "_system/kantor-report.json";
const YT_KEY = "_system/youtube-sync.json";
const MAX_LOG = 300;
const QUEUE_KEY = "_system/kantor-queue.json";
const CHECK_KEY = "_system/kantor-checks.json";
export const IDEAS_KEY = "_system/kantor-ideas.json";
export const SCRIPTS_KEY = "_system/kantor-scripts.json";

/** Lima meja karyawan AI. Nama panggilan hanya untuk tampilan kantor. */
export const DESKS = {
  perencana: { name: "Giman", role: "Perencana", job: "Ide konten mingguan dan laporan", busy: "Cari ide" },
  periset: { name: "Pragos", role: "Periset", job: "Draft profil perusahaan dari Wikipedia dan situs resmi", busy: "Riset" },
  pemeriksa: { name: "Tedy", role: "Pemeriksa", job: "Cek fakta semua draft sebelum disetujui", busy: "Cek fakta" },
  penulis: { name: "Bagong", role: "Penulis", job: "Draft artikel dan naskah Shorts/TikTok", busy: "Nulis" },
  sosmed: { name: "Petrok", role: "Admin Sosmed", job: "Pantau YouTube tiap jam, judul, deskripsi, tag, caption", busy: "Posting" },
};
/** Kunci lama di log (sebelum digabung jadi 5 meja) → meja sekarang. */
const DESK_OF = { manajer: "perencana", analis: "perencana", youtube: "sosmed" };
export const deskOf = (a) => DESK_OF[a] || a;
export const AGENTS = Object.fromEntries([...Object.keys(DESKS), ...Object.keys(DESK_OF)].map((k) => [k, DESKS[deskOf(k)].role]));
const BUSY_MS = 60 * 60e3;

export async function readJson(env, key, fallback) {
  try { const o = await env.MEDIA.get(key); return o ? JSON.parse(await new Response(o.body).text()) : fallback; } catch { return fallback; }
}
export const writeJson = (env, key, v) => env.MEDIA.put(key, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });

/** Catat pekerjaan karyawan AI. ref = {type, id} untuk menautkan ke item di Kotak Persetujuan. Tidak pernah melempar galat. */
export async function logActivity(env, agent, text, ref = null, extra = {}) {
  try {
    if (!env.MEDIA) return;
    const log = await readJson(env, LOG_KEY, []);
    log.push({ at: new Date().toISOString(), agent, text: cleanText(text, 300), ...(ref ? { ref } : {}), ...extra });
    await writeJson(env, LOG_KEY, log.slice(-MAX_LOG));
  } catch (e) { console.error("kantor log", e); }
}

/** Kotak Persetujuan: semua draft (perusahaan, video, artikel), terbaru dulu, dengan asal (karyawan AI / manual). */
async function inbox(env, log, ytState, checks = {}, auto = null) {
  const made = auto ? makers(log) : null;
  const origin = new Map();
  // Asal = catatan PERTAMA yang membuat item (cek fakta dan tautan bukan pembuat).
  for (const e of log) if (e.ref && !["pemeriksa"].includes(e.agent) && !origin.has(`${e.ref.type}:${e.ref.id}`)) origin.set(`${e.ref.type}:${e.ref.id}`, e);
  const arts = ytState.articles || {};
  const items = [];
  for (const [type, col] of [["companies", "name"], ["videos", "title"], ["insights", "title"]]) {
    const rows = (await env.DB.prepare(`SELECT id, ${col} AS title, created_at, updated_at FROM ${type} WHERE status='draft' ORDER BY created_at DESC LIMIT 100`).all()).results || [];
    for (const r of rows) {
      const o = origin.get(`${type}:${r.id}`);
      let unverified = o?.unverified || [];
      if (type === "insights") { const a = Object.values(arts).find((x) => x.id === r.id); if (a) unverified = a.unverified || unverified; }
      const ck = checks[`${type}:${r.id}`];
      const check = ck ? { verdict: ck.verdict, issues: ck.issues || [], numbers: ck.numbers || [], format: ck.format || [], at: ck.at, stale: ck.updated_at !== (r.updated_at || r.created_at || ""), failed: ck.failed || [] } : null;
      const au = auto ? autoState(type, r, ck, made.get(`${type}:${r.id}`), !!auto.holds[`${type}:${r.id}`], auto.enabled) : null;
      items.push({ type, id: r.id, title: r.title, created_at: r.created_at, by: o ? (AGENTS[o.agent] || o.agent) : "Manual", note: o?.text || "", unverified, check, ...(au ? { auto: au } : {}) });
    }
  }
  return items.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

const sum = (rows) => rows.reduce((n, r) => n + (Number(r.v) || 0), 0);

/** Angka laporan (deterministik — bukan buatan AI). */
export async function reportNumbers(env, now = Date.now()) {
  const out = { period: { from: wibDay(6, now), to: wibDay(0, now) }, site: null, content: {}, youtube: null, team: {} };
  if (await hasStats(env)) {
    const d7 = wibDay(6, now), p7 = wibDay(13, now);
    const [cur, prev, top] = await Promise.all([
      env.DB.prepare("SELECT SUM(views) AS v FROM page_views WHERE day >= ?").bind(d7).first(),
      env.DB.prepare("SELECT SUM(views) AS v FROM page_views WHERE day >= ? AND day < ?").bind(p7, d7).first(),
      env.DB.prepare("SELECT path, SUM(views) AS v FROM page_views WHERE day >= ? GROUP BY path ORDER BY v DESC, path LIMIT 5").bind(d7).all(),
    ]);
    out.site = { views7: Number(cur?.v) || 0, prev7: Number(prev?.v) || 0, top: (top.results || []).map((r) => ({ path: r.path, views: Number(r.v) || 0 })) };
  }
  for (const t of ["companies", "videos", "insights"]) {
    const r = await env.DB.prepare(`SELECT SUM(status='published') AS pub, SUM(status='draft') AS draft FROM ${t}`).first();
    out.content[t] = { published: Number(r?.pub) || 0, draft: Number(r?.draft) || 0 };
  }
  out.content.videos_no_company = Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM videos WHERE status='published' AND COALESCE(company,'')=''").first())?.n) || 0;

  out.fyp = await fypTarget(env, now).catch(() => null);
  out.fixes = (await publishedFixes(env).catch(() => [])).map((x) => ({ title: x.title, urgent: x.urgent }));

  const yt = await readJson(env, YT_KEY, {});
  if (Array.isArray(yt.feed) && yt.feed.length) {
    const vids = yt.feed.filter((v) => Number.isFinite(v.views));
    const since = out.period.from;
    out.youtube = {
      checked_at: yt.feedAt || "", videos: vids.length, total_views: vids.reduce((n, v) => n + v.views, 0),
      new_this_week: vids.filter((v) => (v.published || "") >= since).length,
      top: vids.slice().sort((a, b) => b.views - a.views).slice(0, 3).map((v) => ({ title: v.title, views: v.views })),
    };
  }
  const log = await readJson(env, LOG_KEY, []);
  const fromIso = new Date(now - 7 * 86400e3).toISOString();
  for (const e of log) if (e.at >= fromIso) out.team[deskOf(e.agent)] = (out.team[deskOf(e.agent)] || 0) + 1;
  return out;
}

const fmt = (n) => Number(n || 0).toLocaleString("id-ID");

/** Saran sederhana tanpa AI (dipakai bila Workers AI tidak tersedia/gagal). */
function ruleAdvice(n, inboxCount) {
  const tips = [];
  if (n.fixes && n.fixes.length) tips.push(`${n.fixes.length} konten yang sudah tayang punya temuan Tedy; perbaiki dulu: ${n.fixes.slice(0, 3).map((x) => x.title).join(", ")}.`);
  if (inboxCount) tips.push(`Ada ${inboxCount} draft menunggu di Kotak Persetujuan; periksa dan terbitkan yang sudah layak.`);
  if (n.fyp && n.fyp.flat) tips.push(n.fyp.tips[0]);
  if (n.content.videos_no_company) tips.push(`${n.content.videos_no_company} video belum punya profil perusahaan; buat profilnya agar video, profil, dan artikel saling terhubung.`);
  if (n.youtube && !n.youtube.new_this_week) tips.push("Belum ada video baru minggu ini; jadwal unggah rutin membantu penonton kembali.");
  if (n.site && n.site.views7 < n.site.prev7) tips.push("Kunjungan situs turun dari minggu lalu; bagikan tautan artikel/profil di deskripsi video dan bio TikTok.");
  if (!tips.length) tips.push("Pertahankan ritme unggah dan lengkapi setiap video dengan profil dan artikel.");
  return tips.slice(0, 3);
}

/** Susun laporan mingguan (Perencana: angka deterministik + ringkasan & saran). Disimpan di R2. */
export async function buildReport(env, { trigger = "admin", now = Date.now() } = {}) {
  const n = await reportNumbers(env, now);
  const log = await readJson(env, LOG_KEY, []);
  const pending = (await inbox(env, log, await readJson(env, YT_KEY, {}))).length;

  const lines = [];
  if (n.site) lines.push(`Pengunjung situs 7 hari: ${n.site.views7} (minggu sebelumnya ${n.site.prev7}). Halaman teratas: ${n.site.top.map((t) => `${t.path} (${t.views})`).join(", ") || "-"}.`);
  if (n.youtube) lines.push(`YouTube (${n.youtube.videos} video terbaru di feed): total ${n.youtube.total_views} views; ${n.youtube.new_this_week} video baru minggu ini. Teratas: ${n.youtube.top.map((t) => `${t.title} (${t.views})`).join("; ")}.`);
  lines.push(`Konten terbit: ${n.content.companies.published} profil, ${n.content.videos.published} video, ${n.content.insights.published} artikel. Draft menunggu persetujuan: ${pending}. Video tanpa profil perusahaan: ${n.content.videos_no_company}.`);
  if (n.fyp && n.fyp.judged) lines.push(`Target FYP ${fmt(n.fyp.target)} penonton per video: ${n.fyp.hits} tembus, ${n.fyp.judged} video dinilai, nilai tengah ${fmt(n.fyp.median)}, tertinggi ${fmt(n.fyp.max)}. ${n.fyp.tips[0]}`);
  if (n.fixes && n.fixes.length) lines.push(`Konten tayang yang perlu diperbaiki: ${n.fixes.length} (${n.fixes.slice(0, 5).map((x) => x.title).join("; ")}).`);
  const team = Object.entries(n.team).map(([a, c]) => `${AGENTS[a] || a} ${c} tugas`).join(", ");
  lines.push(`Aktivitas karyawan AI 7 hari: ${team || "belum ada"}.`);

  let advice = null, by = "aturan";
  if (env.AI) {
    try {
      const j = await askJson(env,
        `Kamu Perencana di kantor redaksi OnivLa (media edukasi bisnis Indonesia: situs, YouTube, TikTok). Dari DATA mingguan, tulis dalam Bahasa Indonesia:
summary: 2 kalimat ringkasan kondisi minggu ini; advice: 3 saran tindakan konkret untuk pemilik (pendek, praktis).
ATURAN: hanya gunakan angka yang ada di DATA; jangan mengarang angka atau fakta; tulis nama "OnivLa". Jawab JSON {"summary":"","advice":["","",""]}.`,
        `DATA:\n${lines.join("\n")}`, { max: 700, temperature: 0.3, schema: { type: "object", properties: { summary: { type: "string" }, advice: { type: "array", items: { type: "string" } } }, required: ["summary", "advice"] } });
      const adv = (Array.isArray(j.advice) ? j.advice : []).map((x) => cleanText(String(x), 300)).filter(Boolean).slice(0, 3);
      const text = `${j.summary || ""}\n${adv.join("\n")}`;
      if (adv.length && !unverifiedNumbers(text, lines.join("\n")).length) { advice = { summary: cleanText(String(j.summary || ""), 500), tips: adv }; by = "ai"; }
    } catch (e) { console.warn("kantor laporan AI", e && e.message); }
  }
  if (!advice) advice = { summary: "", tips: ruleAdvice(n, pending) };

  const report = { at: new Date(now).toISOString(), trigger, numbers: n, pending, lines, advice, advice_by: by };
  const hist = await readJson(env, REPORT_KEY, { latest: null, history: [] });
  hist.history = [...(hist.history || []), { at: report.at, views7: n.site?.views7 ?? null, yt_views: n.youtube?.total_views ?? null, pending }].slice(-12);
  hist.latest = report;
  await writeJson(env, REPORT_KEY, hist);
  await logActivity(env, "perencana", `Laporan mingguan disusun (${n.site ? `${fmt(n.site.views7)} kunjungan situs` : "statistik situs belum aktif"}${n.youtube ? `, ${fmt(n.youtube.total_views)} views YouTube` : ""}).`);
  return report;
}

/** Laporan mingguan otomatis: Senin pukul 08.17 WIB (cron tiap jam menit 17 → 01:17 UTC). */
export const isWeeklySlot = (ms) => { const d = new Date(ms); return d.getUTCDay() === 1 && d.getUTCHours() === 1; };

/** Ringkasan aman (tanpa nama draft) dari satu catatan kerja: {doing, bubble}. Dipakai ruang kantor admin & publik. */
export function eventGist(e) {
  const k = deskOf(e.agent), t = String(e.text || "");
  const G = {
    periset: () => /^Gagal/.test(t) ? ["Riset ulang", "Hmm, gagal 😅"] : ["Riset profil", "Draft baru 📄"],
    pemeriksa: () => e.auto_publish || /^Terbit otomatis/.test(t) ? ["Terbitkan", "Terbit! 🚀"] : /: lolos/.test(t) ? ["Cek fakta", "Lolos ✓"] : /tidak bisa dicek/.test(t) ? ["Cek fakta", "Sumber sulit 🤔"] : ["Cek fakta", "Perlu dicek 🔍"],
    penulis: () => /Audio/.test(t) ? (/gagal/i.test(t) ? ["Rekam suara", "Suara gagal 😅"] : ["Rekam suara", "Suara jadi 🎙️"]) : /Naskah/.test(t) ? ["Tulis naskah", /gagal|Tidak ada/.test(t) ? "Naskah nanti ✍️" : "Naskah siap 🎬"] : /gagal/i.test(t) ? ["Tulis artikel", "Hmm, gagal 😅"] : ["Tulis artikel", "Artikel jadi ✍️"],
    sosmed: () => /Video baru/.test(t) ? ["Pasang video", "Video baru ▶"] : /ditautkan/.test(t) ? ["Tautkan video", "Tersambung 🔗"] : ["Cek YouTube", "Sosmed beres 📱"],
    perencana: () => /Laporan/.test(t) ? ["Susun laporan", /WhatsApp/.test(t) ? "Laporan terkirim 📨" : "Laporan siap 📊"] : /antrean/i.test(t) ? ["Isi antrean", "Antrean terisi 📋"] : ["Cari ide", "Ide baru 💡"],
  };
  const [doing, bubble] = (G[k] || (() => ["Kerja", "Beres ✓"]))();
  return { doing, bubble };
}
/** Balon obrolan dari kejadian nyata 48 jam terakhir (cadangan 7 hari), maks. 12, terbaru dulu. */
export function crewBubbles(log, now = Date.now()) {
  const pick = (ms) => log.filter((e) => e.at >= new Date(now - ms).toISOString() && DESKS[deskOf(e.agent)]);
  const rows = (pick(48 * 3600e3).length ? pick(48 * 3600e3) : pick(7 * 86400e3)).slice(-12).reverse();
  return rows.map((e) => ({ desk: deskOf(e.agent), text: eventGist(e).bubble }));
}

/** Status tiap meja dari log nyata: "kerja" bila ada catatan dalam 60 menit terakhir. */
export function deskStatus(log, now = Date.now(), tasks = {}) {
  const since = new Date(now - 7 * 86400e3).toISOString(), busyFrom = new Date(now - BUSY_MS).toISOString();
  return Object.entries(DESKS).map(([key, d]) => {
    const mine = log.filter((e) => deskOf(e.agent) === key);
    const last = mine[mine.length - 1] || null;
    const working = !!(last && last.at >= busyFrom);
    return { key, ...d, status: working ? "kerja" : "istirahat", label: working ? d.busy : "Istirahat", last, doing: working ? eventGist(last).doing : "",
      recent: mine.slice(-5).reverse(), week: mine.filter((e) => e.at >= since).length, tasks: tasks[key] || 0 };
  });
}

/** Usulan Perencana: induk usaha yang disebut di profil (yang tidak diarsipkan) tetapi belum punya profil sendiri. */
export async function suggestions(env, queued) {
  const rows = (await env.DB.prepare("SELECT DISTINCT parent FROM companies WHERE status <> 'archived' AND COALESCE(parent,'') <> ''").all().catch(() => ({ results: [] }))).results || [];
  const out = [];
  for (const { parent } of rows) {
    const p = cleanText(parent, 120);
    if (!p || !queueable(p) || queued.some((q) => q.name.toLowerCase() === p.toLowerCase())) continue;
    if (await env.DB.prepare("SELECT 1 FROM companies WHERE lower(name)=lower(?)").bind(p).first()) continue;
    out.push({ name: p, reason: "disebut sebagai induk usaha di profil OnivLa" });
  }
  return out.slice(0, 8);
}

/** Rute /api/admin/kantor… */
export async function kantorAdmin(request, env, path) {
  if (path === "/api/admin/kantor" && request.method === "GET") {
    const [log, yt, rep, queue, checks, ideas, scripts, waLast, settings] = await Promise.all([readJson(env, LOG_KEY, []), readJson(env, YT_KEY, {}), readJson(env, REPORT_KEY, { latest: null, history: [] }),
      readJson(env, QUEUE_KEY, { items: [] }), readJson(env, CHECK_KEY, {}), readJson(env, IDEAS_KEY, { at: null, ideas: [] }), readJson(env, SCRIPTS_KEY, []), readJson(env, "_system/kantor-wa.json", null), readJson(env, "_system/kantor-settings.json", {})]);
    const items = await inbox(env, log, yt, checks, { holds: await readHolds(env), enabled: settings.auto_publish !== false });
    const unchecked = items.filter((x) => x.type !== "videos" && (!x.check || x.check.stale)).length;
    // Ide "profil" yang perusahaannya kini sudah punya profil → tandai "sudah ada" (bukan tugas lagi).
    for (const it of ideas.ideas || []) {
      if (it.kind === "profil" && it.status === "baru" && await env.DB.prepare("SELECT 1 FROM companies WHERE status<>'archived' AND (lower(name)=lower(?) OR lower(name) LIKE lower(?) || '%' OR lower(name) LIKE '%' || lower(?))").bind(it.company, it.company, it.company).first()) it.status = "sudah ada";
    }
    const freshIdeas = (ideas.ideas || []).filter((x) => x.status === "baru");
    const tasks = { perencana: freshIdeas.length, periset: (queue.items || []).filter((x) => x.status === "antre").length, pemeriksa: unchecked };
    return json({ ok: true, data: { inbox: items, fyp_target: await fypTarget(env), fixes: await publishedFixes(env, checks), log: log.slice(-40).reverse(), report: rep.latest, history: rep.history || [], agents: AGENTS, ai: !!env.AI,
      desks: deskStatus(log, Date.now(), tasks), bubbles: crewBubbles(log), ideas, scripts: await (async () => { const list = scripts.filter((x) => !x.jadi).slice(-10).reverse(), fyp = await fypFor(env, list); return list.map((x) => ({ ...x, eleven: x.eleven || elevenNarration(x), fyp: fyp.get(x.id) })); })(), wa: { configured: !!(env.WA_PHONE && env.WA_APIKEY), last: waLast },
      settings: { auto_research: true, auto_max: 2, auto_scripts: true, auto_publish: true, auto_articles: true, research_daily: 2, ...settings },
      tts: await (async () => { const t = await readJson(env, "_system/tts-settings.json", {}); const m = new Date().toISOString().slice(0, 7);
        return { configured: !!env.ELEVENLABS_API_KEY, voice_id: t.voice_id || "", auto_audio: t.auto_audio !== false, monthly_limit: t.monthly_limit || 9000, used: t.used && t.used.month === m ? t.used.chars : 0, alert: t.alerts && t.alerts.month === m ? t.alerts.last || null : null }; })(),
      queue: (queue.items || []).slice().reverse(), suggestions: await suggestions(env, queue.items || []) } });
  }
  if (path === "/api/admin/kantor/report" && request.method === "POST") {
    try { return json({ ok: true, data: await buildReport(env, { trigger: "admin" }) }); }
    catch (e) { return fail(String(e && e.message || e).slice(0, 300), 500); }
  }
  return fail("Method not allowed", 405);
}

/** Halaman publik /kantor: hanya data aman — status meja, jumlah kerja, dan hasil yang SUDAH TERBIT.
 *  Tidak ada teks log mentah, draft, antrean, naskah, atau laporan internal. */
const PUBLIC_VERB = { periset: "meriset profil", pemeriksa: "mengecek fakta", penulis: "menulis artikel", sosmed: "memasang video", perencana: "menyiapkan" };
const PUBLIC_PATH = { companies: "/companies/", videos: "/originals/", insights: "/insights/" };
export async function kantorPublic(env, now = Date.now()) {
  const [log, ideas] = await Promise.all([readJson(env, LOG_KEY, []), readJson(env, IDEAS_KEY, { ideas: [] })]);
  const desks = deskStatus(log, now).map((d) => ({ key: d.key, name: d.name, role: d.role, job: d.job, status: d.status, label: d.label, doing: d.doing, week: d.week, last_at: d.last ? d.last.at : null }));
  const refs = new Map();
  for (const e of log.slice().reverse()) {
    if (!e.ref || !PUBLIC_PATH[e.ref.type] || !PUBLIC_VERB[deskOf(e.agent)]) continue;
    const k = `${deskOf(e.agent)}:${e.ref.type}:${e.ref.id}`;
    if (!refs.has(k)) refs.set(k, e);
    if (refs.size >= 40) break;
  }
  const activity = [];
  for (const e of refs.values()) {
    const col = e.ref.type === "companies" ? "name" : "title";
    const row = await env.DB.prepare(`SELECT ${col} AS title FROM ${e.ref.type} WHERE id=? AND status='published'`).bind(e.ref.id).first().catch(() => null);
    if (!row) continue;
    const key = deskOf(e.agent);
    activity.push({ at: e.at, desk: key, name: DESKS[key].name, verb: e.auto_publish ? "meloloskan dan menerbitkan" : PUBLIC_VERB[key], title: cleanText(row.title, 140), url: PUBLIC_PATH[e.ref.type] + encodeURIComponent(e.ref.id) });
    if (activity.length >= 8) break;
  }
  const n = await env.DB.prepare(`SELECT (SELECT COUNT(*) FROM companies WHERE status='published') AS companies,
    (SELECT COUNT(*) FROM videos WHERE status='published') AS videos, (SELECT COUNT(*) FROM insights WHERE status='published') AS insights`).first().catch(() => null);
  const latest = (await env.DB.prepare(`SELECT title FROM (SELECT name AS title, updated_at AS t FROM companies WHERE status='published'
    UNION ALL SELECT title, COALESCE(NULLIF(published_at,''), created_at) AS t FROM insights WHERE status='published'
    UNION ALL SELECT title, COALESCE(NULLIF(published_at,''), created_at) AS t FROM videos WHERE status='published') ORDER BY t DESC LIMIT 5`).all().catch(() => ({ results: [] }))).results || [];
  return { at: new Date(now).toISOString(), desks, fresh: (ideas.ideas || []).filter((x) => x.status === "baru").length, activity,
    bubbles: crewBubbles(log, now), headlines: latest.map((r) => cleanText(r.title, 140)).filter(Boolean),
    published: { companies: Number(n?.companies) || 0, videos: Number(n?.videos) || 0, insights: Number(n?.insights) || 0 },
    week: desks.reduce((s, d) => s + d.week, 0) };
}
