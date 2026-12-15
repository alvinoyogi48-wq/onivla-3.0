// Kantor AI — Perencana (ide konten mingguan) dan Penulis (naskah Shorts/TikTok).
// Ide disusun dari data nyata: views YouTube (feed publik), halaman situs yang paling dibuka,
// profil yang belum punya video/artikel, dan jumlah pembaca halamannya di Wikipedia.
// Alasan tiap ide ditulis deterministik dari data; AI hanya mengusulkan judul/sudut cerita.
// Naskah hanya teks dan hanya memakai isi profil bersumber. Tidak ada yang terbit otomatis.
import { json, fail, cleanText } from "./util.js";
import { hasStats, wibDay } from "./stats.js";
import { askJson, unverifiedNumbers } from "./article.js";
import { logActivity, readJson, writeJson, suggestions, IDEAS_KEY, SCRIPTS_KEY } from "./kantor.js";
import { queueEdit, readQueue, tokens } from "./agents.js";
import { factCheckPending } from "./factcheck.js";

const YT_KEY = "_system/youtube-sync.json";
const WIKI_UA = "OnivLa-Perencana/1.0 (https://onivla-3-0.alvinoyogi99.workers.dev)";
const MAX_IDEAS = 5;
const fmt = (n) => Number(n || 0).toLocaleString("id-ID");
const low = (s) => String(s || "").trim().toLowerCase();

/** Judul artikel Wikipedia bahasa Indonesia dari daftar sumber profil. */
export function wikiTitle(sourcesJson) {
  let list = [];
  try { list = JSON.parse(sourcesJson || "[]"); } catch { /* kosong */ }
  for (const s of Array.isArray(list) ? list : []) {
    const m = /^https:\/\/id\.wikipedia\.org\/wiki\/([^?#]+)/.exec(String(s && s.url || ""));
    if (m) { try { return decodeURIComponent(m[1]); } catch { return m[1]; } }
  }
  return "";
}

const ymd = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");

/** Jumlah pembaca halaman Wikipedia (30 hari terakhir, tanpa bot). null bila tidak bisa dibaca. */
export async function wikiViews(title, now = Date.now()) {
  if (!title) return null;
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/id.wikipedia.org/all-access/user/${encodeURIComponent(title.replace(/ /g, "_"))}/daily/${ymd(now - 31 * 86400e3)}/${ymd(now - 86400e3)}`;
  try {
    const r = await fetch(url, { headers: { "user-agent": WIKI_UA, accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const items = (await r.json())?.items;
    return Array.isArray(items) ? items.reduce((n, x) => n + (Number(x.views) || 0), 0) : null;
  } catch { return null; }
}

/** Kandidat ide + alasan (deterministik). */
export async function ideaCandidates(env, now = Date.now()) {
  const cos = (await env.DB.prepare("SELECT id, name, category, description, story, key_facts, sources FROM companies WHERE status='published'").all()).results || [];
  const vids = (await env.DB.prepare("SELECT id, title, company, url FROM videos WHERE status='published'").all()).results || [];
  const arts = (await env.DB.prepare("SELECT company FROM insights WHERE status IN ('published','draft')").all()).results || [];
  const yt = await readJson(env, YT_KEY, {});
  const feed = Array.isArray(yt.feed) ? yt.feed.filter((v) => Number.isFinite(v.views)) : [];
  let pages = [];
  if (await hasStats(env)) {
    pages = ((await env.DB.prepare("SELECT path, SUM(views) AS v FROM page_views WHERE day >= ? GROUP BY path ORDER BY v DESC LIMIT 20").bind(wibDay(6, now)).all()).results || [])
      .map((r) => ({ path: r.path, views: Number(r.v) || 0 }));
  }
  const reads = new Map(await Promise.all(cos.slice(0, 12).map(async (c) => [c.id, await wikiViews(wikiTitle(c.sources), now)])));

  const out = [];
  for (const c of cos) {
    const myVids = vids.filter((v) => low(v.company) === low(c.name));
    const hasArt = arts.some((a) => low(a.company) === low(c.name));
    const reasons = [], signals = {};
    let score = 0, kind = null, video = null;
    const page = pages.find((p) => p.path === `/companies/${c.id}`);
    if (page) { signals.site_views = page.views; reasons.push(`Profilnya dibuka ${fmt(page.views)} kali di situs dalam 7 hari`); score += page.views; }
    const wv = reads.get(c.id);
    if (Number.isFinite(wv) && wv > 0) { signals.wiki_views = wv; reasons.push(`Halaman Wikipedia-nya dibaca ${fmt(wv)} kali dalam 30 hari terakhir`); score += wv / 100; }
    if (!myVids.length) {
      kind = "video"; score += 50; reasons.unshift("Profil sudah terbit tetapi belum ada videonya");
    } else {
      const top = myVids.map((v) => ({ v, f: feed.find((x) => String(v.url || "").includes(x.id)) })).filter((x) => x.f).sort((a, b) => b.f.views - a.f.views)[0];
      if (top) { signals.yt_views = top.f.views; score += top.f.views / 20; }
      if (!hasArt) { kind = "artikel"; video = myVids[0].id; score += 30; reasons.unshift(`Sudah ada video "${myVids[0].title}" tetapi belum ada artikelnya`); }
      else if (top && top.f.views === Math.max(...feed.map((x) => x.views))) {
        kind = "video"; reasons.unshift(`Video "${top.f.title}" paling banyak ditonton (${fmt(top.f.views)} views), cocok dibuat lanjutannya`);
      }
    }
    if (!kind) continue;
    out.push({ kind, company: c.name, company_id: c.id, video, reason: reasons.join(". ") + ".", signals, score, material: [c.description, c.story, c.key_facts].map((x) => cleanText(x, 1500)).filter(Boolean).join("\n") });
  }
  // Perusahaan yang disebut sebagai induk usaha tetapi belum punya profil.
  const queue = (await readJson(env, "_system/kantor-queue.json", { items: [] })).items || [];
  for (const s of await suggestions(env, queue)) out.push({ kind: "profil", company: s.name, company_id: "", video: null, reason: `Disebut sebagai induk usaha di profil OnivLa tetapi belum punya profil sendiri.`, signals: {}, score: 10, material: "" });
  return out.sort((a, b) => b.score - a.score || a.company.localeCompare(b.company));
}

const DEFAULT_TITLE = { video: (c) => `Kisah ${c}`, artikel: (c) => `Artikel: kisah ${c}`, profil: (c) => `Profil ${c}` };

/** Perencana: susun ide konten minggu ini. Ide lama yang dipakai/diabaikan tetap tersimpan. */
export async function buildIdeas(env, { trigger = "admin", now = Date.now() } = {}) {
  const cands = (await ideaCandidates(env, now)).slice(0, MAX_IDEAS);
  const ideas = cands.map((c, i) => ({ id: `${ymd(now)}-${i + 1}`, kind: c.kind, company: c.company, company_id: c.company_id, video: c.video,
    title: DEFAULT_TITLE[c.kind](c.company), angle: "", reason: c.reason, signals: c.signals, status: "baru" }));
  let by = "aturan";
  const forAi = cands.map((c, i) => ({ c, i })).filter((x) => x.c.kind === "video" && x.c.material);
  if (env.AI && forAi.length) {
    try {
      const data = forAi.map(({ c, i }) => `IDE ${i + 1}: ${c.company}\nAlasan: ${c.reason}\nBahan:\n${c.material}`).join("\n\n---\n\n");
      const j = await askJson(env,
        `Kamu Perencana konten OnivLa (edukasi bisnis Indonesia: YouTube Shorts dan TikTok). Untuk tiap IDE, usulkan judul video pendek yang memancing rasa ingin tahu (maks. 70 huruf) dan sudut cerita 1 kalimat.
ATURAN: hanya pakai fakta di Bahan; jangan mengarang angka, tahun, atau nama; bukan saran investasi; tanpa clickbait palsu.
Jawab JSON {"ideas":[{"no":1,"title":"","angle":""}]}.`,
        data, { max: 900, temperature: 0.5, schema: { type: "object", properties: { ideas: { type: "array", items: { type: "object", properties: { no: { type: "number" }, title: { type: "string" }, angle: { type: "string" } }, required: ["no", "title", "angle"] } } }, required: ["ideas"] } });
      for (const x of Array.isArray(j.ideas) ? j.ideas : []) {
        const hit = forAi.find(({ i }) => i + 1 === Number(x.no));
        if (!hit) continue;
        const title = cleanText(String(x.title || ""), 90), angle = cleanText(String(x.angle || ""), 300);
        if (!title || unverifiedNumbers(`${title}\n${angle}`, `${hit.c.material}\n${hit.c.reason}`).length) continue;
        Object.assign(ideas[hit.i], { title, angle }); by = "ai";
      }
    } catch (e) { console.warn("perencana ide", e && e.message); }
  }
  const prev = await readJson(env, IDEAS_KEY, { at: null, ideas: [], history: [] });
  const doc = { at: new Date(now).toISOString(), trigger, by, ideas, history: [...(prev.history || []), ...(prev.ideas || []).filter((x) => x.status !== "baru")].slice(-30) };
  await writeJson(env, IDEAS_KEY, doc);
  await logActivity(env, "perencana", ideas.length ? `${ideas.length} ide konten disusun: ${ideas.map((x) => x.company).join(", ")}.` : "Belum ada ide baru: semua profil sudah punya video dan artikel.");
  return doc;
}

/** Ubah status ide: abaikan / kembalikan / pakai / riset (masuk antrean Periset). */
export async function ideaAction(env, { id, action }) {
  const doc = await readJson(env, IDEAS_KEY, { at: null, ideas: [] });
  const it = (doc.ideas || []).find((x) => x.id === id);
  if (!it) throw Object.assign(new Error("Ide tidak ditemukan"), { status: 404 });
  if (action === "abaikan") it.status = "diabaikan";
  else if (action === "kembalikan") it.status = "baru";
  else if (action === "pakai") it.status = "dipakai";
  else if (action === "riset") { await queueEdit(env, { name: it.company }); it.status = "dipakai"; }
  else throw Object.assign(new Error("Aksi tidak dikenal"), { status: 400 });
  await writeJson(env, IDEAS_KEY, doc);
  return it;
}

const SCRIPT_SYSTEM = `Kamu Penulis naskah OnivLa (edukasi bisnis Indonesia) untuk YouTube Shorts dan TikTok berdurasi sekitar 60 detik.
Tulis dalam Bahasa Indonesia yang santai tapi jelas, untuk dibacakan narator.
ATURAN WAJIB:
1. Gunakan HANYA fakta di SUMBER. Jangan mengarang angka, tahun, nama orang, atau klaim. Bukan saran investasi.
2. Total narasi 120-170 kata.
3. hook: 1 kalimat pembuka (3 detik pertama) yang memancing rasa ingin tahu.
4. points: 3-4 poin cerita, masing-masing 1-2 kalimat.
5. closing: 1-2 kalimat penutup + ajakan menonton cerita perusahaan lain.
6. onscreen: 3-5 teks layar pendek (maks. 5 kata), satu per poin. Jangan menyarankan logo atau tulisan OnivLa di dalam video.
7. title: judul video maks. 70 huruf. caption: 1-2 kalimat untuk TikTok tanpa hashtag.
Jawab HANYA JSON.`;
const SCHEMA_SCRIPT = { type: "object", properties: { title: { type: "string" }, hook: { type: "string" }, points: { type: "array", items: { type: "string" } }, closing: { type: "string" }, onscreen: { type: "array", items: { type: "string" } }, caption: { type: "string" } }, required: ["title", "hook", "points", "closing"] };

/** Penulis: naskah Shorts/TikTok ±60 detik dari profil perusahaan bersumber. */
export async function writeScript(env, { company, angle = "", idea = "" }) {
  if (!env.AI || typeof env.AI.run !== "function") throw Object.assign(new Error("Workers AI belum aktif (binding AI di wrangler.toml)"), { status: 503 });
  const c = await env.DB.prepare("SELECT * FROM companies WHERE id=?").bind(cleanText(company, 120)).first();
  if (!c) throw Object.assign(new Error("Pilih profil perusahaan"), { status: 400 });
  const rows = [["Perusahaan", c.name], ["Kategori", c.category], ["Ringkasan", c.description], ["Tahun berdiri", c.year], ["Pendiri", c.founder], ["Kantor pusat", c.headquarters],
    ["Kode saham", c.ticker], ["Induk usaha", c.parent], ["Merek", c.brands], ["Produk", c.products], ["Model bisnis", c.business_model], ["Kisah", c.story], ["Fakta kunci", c.key_facts]]
    .filter(([, v]) => cleanText(v, 6000));
  const material = rows.map(([k, v]) => `${k}:\n${cleanText(v, 6000)}`).join("\n\n");
  const ang = cleanText(angle, 300);
  const j = await askJson(env, SCRIPT_SYSTEM, `${ang ? `Sudut cerita yang diminta: ${ang}\n\n` : ""}SUMBER:\n${material}`, { max: 1100, temperature: 0.5, schema: SCHEMA_SCRIPT });
  const list = (v, n, max) => (Array.isArray(v) ? v : String(v || "").split("\n")).map((x) => cleanText(String(x).replace(/^\s*[-•*\d.]+\s*/, ""), max)).filter(Boolean).slice(0, n);
  const s = { title: cleanText(String(j.title || ""), 90) || `Kisah ${c.name}`, hook: cleanText(String(j.hook || ""), 300), points: list(j.points, 4, 400),
    closing: cleanText(String(j.closing || ""), 300), onscreen: list(j.onscreen, 5, 60), caption: cleanText(String(j.caption || ""), 300) };
  if (!s.hook || s.points.length < 2) throw Object.assign(new Error("Naskah dari AI tidak lengkap; coba lagi."), { status: 502 });
  const narration = [s.hook, ...s.points, s.closing].filter(Boolean).join("\n");
  const doc = { id: `n-${Date.now().toString(36)}`, at: new Date().toISOString(), company: c.name, company_id: c.id, angle: ang, idea: cleanText(idea, 40), ...s,
    words: narration.split(/\s+/).filter(Boolean).length, unverified: unverifiedNumbers(`${s.title}\n${narration}\n${s.onscreen.join("\n")}\n${s.caption}`, material), source: "profil OnivLa (bersumber)" };
  const all = await readJson(env, SCRIPTS_KEY, []);
  await writeJson(env, SCRIPTS_KEY, [...all, doc].slice(-20));
  if (doc.idea) {
    const ideas = await readJson(env, IDEAS_KEY, { ideas: [] });
    const it = (ideas.ideas || []).find((x) => x.id === doc.idea);
    if (it) { it.status = "dipakai"; it.script = doc.id; await writeJson(env, IDEAS_KEY, ideas); }
  }
  await logActivity(env, "penulis", `Naskah Shorts "${doc.title}" (${doc.words} kata) untuk ${c.name}.`, null, { unverified: doc.unverified });
  return doc;
}

// ---------- Riset otomatis: Perencana mengisi antrean Periset tiap Senin ----------
export const SETTINGS_KEY = "_system/kantor-settings.json";
export const readSettings = async (env) => ({ auto_research: true, auto_max: 2, ...(await readJson(env, SETTINGS_KEY, {})) });
const LISTED_CAT = "Kategori:Perusahaan yang tercatat di Bursa Efek Indonesia";

/** Perusahaan tercatat BEI di Wikipedia Indonesia + jumlah pembaca 30 hari. Tiap minggu mulai dari huruf berbeda (bergilir).
 * Bila kategori bawaan kosong, cari nama kategori yang benar lewat pencarian Wikipedia. `diag` menjelaskan apa yang terjadi. */
export async function trendingCompanies(now = Date.now(), { pages = 3, diag = {}, seeds = [] } = {}) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", start = letters[(Math.floor(now / (7 * 86400e3)) * 5) % 26];
  const H = { "user-agent": WIKI_UA, accept: "application/json" };
  const api = async (params) => {
    const r = await fetch(`https://id.wikipedia.org/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params })}`, { headers: H, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`Wikipedia HTTP ${r.status}`);
    return r.json();
  };
  const scan = async (cat) => {
    const views = new Map();
    let cont = {}, members = 0;
    for (let i = 0; i < pages; i++) {
      const j = await api({ action: "query", generator: "categorymembers", gcmtitle: cat, gcmtype: "page", gcmlimit: "50", gcmstartsortkeyprefix: start, prop: "pageviews", pvipdays: "30", ...cont });
      if (j.error) throw new Error(`Wikipedia: ${j.error.info || j.error.code}`);
      for (const p of j?.query?.pages || []) {
        if (!p || !p.title) continue;
        members++;
        const v = Object.values(p.pageviews || {}).reduce((n, x) => n + (Number(x) || 0), 0);
        views.set(p.title, Math.max(views.get(p.title) || 0, v));
      }
      if (!j.continue) break;
      cont = j.continue;
    }
    return { views, members };
  };
  diag.start = start;
  try {
    let cat = LISTED_CAT, r = await scan(cat);
    if (!r.members && seeds.length) {
      // kategori dari halaman perusahaan yang sudah ada di OnivLa (BCA, Astra, …): pilih yang menyebut Bursa Efek Indonesia
      const j = await api({ action: "query", prop: "categories", cllimit: "max", clshow: "!hidden", redirects: "1", titles: seeds.slice(0, 10).join("|") });
      const count = new Map();
      for (const p of j?.query?.pages || []) for (const c of p.categories || []) count.set(c.title, (count.get(c.title) || 0) + 1);
      diag.categories_seen = [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 15);
      const alt = diag.categories_seen.find((t) => /bursa efek indonesia|\bBEI\b|\bIDX\b/i.test(t));
      if (alt) { cat = alt; r = await scan(cat); }
    }
    if (!r.members) {
      const sr = await api({ action: "query", list: "search", srnamespace: "14", srlimit: "5", srsearch: "perusahaan tercatat Bursa Efek Indonesia" });
      diag.searched = (sr?.query?.search || []).map((x) => x.title);
      const alt = diag.searched.find((t) => /bursa efek indonesia/i.test(t) && /perusahaan/i.test(t) && t !== LISTED_CAT);
      if (alt) { cat = alt; r = await scan(cat); }
    }
    Object.assign(diag, { category: cat, members: r.members, with_views: [...r.views.values()].filter((v) => v > 0).length });
    return [...r.views].map(([title, v]) => ({ title, views: v })).filter((x) => x.views > 0).sort((a, b) => b.views - a.views);
  } catch (e) { diag.error = String(e && e.message || e).slice(0, 160); return []; }
}

/** Isi antrean Periset otomatis (maks. `max`): induk usaha tanpa profil dan perusahaan BEI yang ramai dibaca, bergantian. */
export async function autoQueue(env, { max, now = Date.now(), force = false, dry = false, diag = {} } = {}) {
  const st = await readSettings(env);
  if (!st.auto_research && !force) return [];
  const limit = Math.max(1, Math.min(5, Number(max || st.auto_max) || 2));
  const q = await readQueue(env);
  const seen = new Set((q.items || []).map((x) => low(x.name)));
  const cos = (await env.DB.prepare("SELECT name, sources FROM companies").all()).results || []; // termasuk yang diarsipkan (sudah ditolak)
  const seeds = cos.map((c) => wikiTitle(c.sources)).filter(Boolean);
  const wikiKnown = new Set(seeds.map((t) => t.replace(/_/g, " ").toLowerCase()));
  const known = (name) => {
    if (seen.has(low(name)) || wikiKnown.has(low(name))) return true;
    const t = tokens(name);
    return !t.length || cos.some((c) => { const ct = tokens(c.name); return t.every((w) => ct.includes(w)); });
  };
  const parents = (await suggestions(env, q.items || [])).map((s) => ({ name: s.name, reason: "induk usaha yang disebut di profil OnivLa" }));
  const trend = (await trendingCompanies(now, { diag, seeds })).map((x) => ({ name: x.title, reason: `dibaca ${fmt(x.views)} kali di Wikipedia dalam 30 hari` }));
  const mixed = [];
  for (let i = 0; i < Math.max(parents.length, trend.length); i++) { if (parents[i]) mixed.push(parents[i]); if (trend[i]) mixed.push(trend[i]); }
  const added = [];
  for (const c of mixed) {
    if (added.length >= limit) break;
    if (known(c.name)) continue;
    if (dry) { added.push(c); seen.add(low(c.name)); continue; }
    try { await queueEdit(env, { name: c.name }); added.push(c); seen.add(low(c.name)); } catch { /* sudah ada / penuh: lewati */ }
  }
  if (dry) return added;
  await writeJson(env, SETTINGS_KEY, { ...st, last_auto: { at: new Date(now).toISOString(), added } });
  await logActivity(env, "perencana", added.length ? `Menambahkan ke antrean Periset: ${added.map((x) => `${x.name} (${x.reason})`).join("; ")}.` : "Tidak ada perusahaan baru untuk antrean Periset minggu ini.");
  return added;
}

/** Rute /api/admin/kantor/ideas|idea|script|check-next|settings|auto-queue (POST). */
export async function plannerAdmin(request, env, path) {
  if (request.method !== "POST") return fail("Method not allowed", 405);
  let b; try { b = await request.json(); } catch { b = {}; }
  b = b && typeof b === "object" ? b : {};
  try {
    if (path.endsWith("/ideas")) return json({ ok: true, data: await buildIdeas(env, { trigger: "admin" }) });
    if (path.endsWith("/idea")) return json({ ok: true, data: await ideaAction(env, { id: String(b.id || ""), action: String(b.action || "") }) });
    if (path.endsWith("/script")) return json({ ok: true, data: await writeScript(env, { company: b.company, angle: b.angle, idea: b.idea }) }, 201);
    if (path.endsWith("/check-next")) return json({ ok: true, data: await factCheckPending(env, { max: 1 }) });
    if (path.endsWith("/settings")) {
      const st = await readSettings(env);
      if (typeof b.auto_research === "boolean") st.auto_research = b.auto_research;
      await writeJson(env, SETTINGS_KEY, st);
      return json({ ok: true, data: st });
    }
    if (path.endsWith("/auto-queue")) return json({ ok: true, data: await (async () => {
      if (b.preview !== true) return autoQueue(env, { force: true });
      const diag = {};
      const candidates = await autoQueue(env, { force: true, dry: true, max: 5, diag });
      return { candidates, wikipedia: diag };
    })() });
  } catch (e) { return json({ ok: false, error: String(e && e.message || e).slice(0, 400) }, (e && e.status) || 502); }
  return fail("Not found", 404);
}
