// Kantor AI — Perencana (ide konten mingguan) dan Penulis (naskah Shorts/TikTok).
// Ide disusun dari data luar yang nyata: perusahaan BEI yang ramai dibaca dan yang pembacanya melonjak
// di Wikipedia Indonesia (dikumpulkan bertahap tiap jam). Perusahaan yang sudah punya video dilewati.
// Alasan tiap ide ditulis deterministik dari data; AI hanya mengusulkan judul/sudut cerita.
// Naskah hanya teks dan hanya memakai isi profil bersumber. Tidak ada yang terbit otomatis.
import { json, fail, cleanText } from "./util.js";
import { hasStats, wibDay } from "./stats.js";
import { askJson, unverifiedNumbers } from "./article.js";
import { logActivity, readJson, writeJson, suggestions, IDEAS_KEY, SCRIPTS_KEY } from "./kantor.js";
import { queueEdit, readQueue, tokens, scriptMoments } from "./agents.js";
import { factCheckPending } from "./factcheck.js";
import { queueable } from "./mutu.js";
import { fypScore } from "./fyp.js";
import { lessons, openings, OPENINGS } from "./target.js";
import { elevenNarration } from "./narration.js";
import { autoAudio } from "./tts.js";

const YT_KEY = "_system/youtube-sync.json";
const WIKI_UA = "OnivLa-Perencana/1.0 (https://onivla-3-0.alvinoyogi99.workers.dev)";
const MAX_IDEAS = 5;
const fmt = (n) => Number(n || 0).toLocaleString("id-ID");
const low = (s) => String(s || "").trim().toLowerCase();
// Merek yang dipakai orang sehari-hari paling banyak ditonton (data kanal: Gojek, Alfamart, Indofood teratas) → diprioritaskan.
export const CONSUMER = /makan|minum|\bmi\b|mie|kopi|teh\b|susu|snack|biskuit|rokok|ritel|retail|mart\b|minimarket|supermarket|swalayan|toko|bioskop|cineplex|\bxxi\b|seluler|telekomunikasi|telkom|indosat|\bxl\b|smartfren|ojek|gojek|\bgoto\b|grab|tokopedia|bukalapak|blibli|traveloka|e-?commerce|aplikasi|bank rakyat|\bbri\b|\bbca\b|mandiri|\bbni\b|bank digital|kosmetik|sampo|sabun|farmasi|obat|jamu|sido muncul|kalbe|unilever|indofood|mayora|wings|garudafood|ultrajaya|sari roti|nippon indosari|matahari|ramayana|erajaya|ace hardware|maskapai|garuda indonesia|kereta|motor|honda|yamaha|astra/i;
export const brandBoost = (...t) => (CONSUMER.test(t.filter(Boolean).join(" ")) ? 2 : 1);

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

/** Kandidat ide + alasan (deterministik). Sumbernya HANYA dari luar: perusahaan BEI yang ramai dibaca
 * dan yang pembacanya melonjak di Wikipedia Indonesia. Perusahaan yang sudah punya video di OnivLa dilewati. */
export async function ideaCandidates(env, now = Date.now(), info = {}) {
  let snap = await readJson(env, SNAP_KEY, null);
  if (!snap || Object.keys(snap.items || {}).length < 30) snap = await refreshWikiSnapshot(env, { now, pages: 8 });
  Object.assign(info, { category: snap.category || "", tracked: Object.keys(snap.items || {}).length, error: snap.error || "" });
  const cos = (await env.DB.prepare("SELECT id, name, status, description, story, key_facts, sources FROM companies").all()).results || [];
  const vids = (await env.DB.prepare("SELECT title, company FROM videos").all()).results || [];
  const queue = ((await readJson(env, "_system/kantor-queue.json", { items: [] })).items || []).map((x) => low(x.name));
  const profileOf = (title, name) => {
    const t = tokens(name);
    return cos.find((c) => low(wikiTitle(c.sources).replace(/_/g, " ")) === low(title))
      || (t.length ? cos.find((c) => { const ct = tokens(c.name); return t.every((w) => ct.includes(w)); }) : null) || null;
  };
  const pool = [];
  for (const [title, v] of Object.entries(snap.items || {})) {
    const name = title.replace(/\s*\([^)]*\)\s*$/, "").trim();
    if (!name || !(v.d30 > 0)) continue;
    const co = profileOf(title, name);
    if (co && co.status !== "published") continue; // draft sedang diperiksa / diarsipkan (ditolak)
    const t = tokens(co ? co.name : name);
    const hasVideo = vids.some((x) => (co && low(x.company) === low(co.name)) || (t.length && t.every((w) => tokens(x.title).includes(w))));
    if (hasVideo) continue; // jangan ambil ide dari konten yang sudah diunggah
    if (!co && queue.includes(low(name))) continue; // sudah antre di Periset
    pool.push({ title, name, co, ...v, ratio: v.base > 0 ? v.d7 / v.base : 0 });
  }
  const pick = (x, trend) => {
    const surge = trend === "melonjak";
    const reason = surge
      ? `Pembaca Wikipedia-nya melonjak: ${fmt(x.d7)} kali dalam 7 hari, ${x.ratio.toFixed(1).replace(".", ",")}× rata-rata mingguan 4 minggu sebelumnya`
      : `Termasuk perusahaan BEI paling ramai dibaca di Wikipedia: ${fmt(x.d30)} kali dalam 30 hari${brandBoost(x.name, x.co && x.co.description) > 1 ? "; mereknya dipakai sehari-hari (paling banyak ditonton di kanal)" : ""}`;
    return { kind: x.co ? "video" : "profil", trend, company: x.co ? x.co.name : x.name, company_id: x.co ? x.co.id : "", video: null,
      reason: `${reason}. ${x.co ? "Profil sudah terbit, belum ada videonya." : "Belum ada profil di OnivLa."}`,
      signals: { wiki_7d: x.d7, wiki_30d: x.d30, ...(surge ? { ratio: Math.round(x.ratio * 10) / 10 } : {}) },
      material: x.co ? [x.co.description, x.co.story, x.co.key_facts].map((m) => cleanText(m, 1500)).filter(Boolean).join("\n") : "" };
  };
  const surging = pool.filter((x) => x.d7 >= 300 && x.base >= 30 && x.ratio >= 2).sort((a, b) => b.ratio - a.ratio).slice(0, 2);
  const score = (x) => x.d30 * brandBoost(x.name, x.co && x.co.description); // merek sehari-hari dihitung 2× lebih ramai
  const busy = pool.filter((x) => !surging.includes(x)).sort((a, b) => score(b) - score(a)).slice(0, MAX_IDEAS - surging.length);
  return [...surging.map((x) => pick(x, "melonjak")), ...busy.map((x) => pick(x, "ramai"))];
}

// judul bawaan (tanpa fakta, karena belum ada bahan): pertanyaan pemancing yang bergiliran, bukan "Kisah X" seragam
const shortName = (c) => String(c || "").replace(/^PT\s+|\s+Tbk\.?$|\s*\(Persero\)/gi, "").trim();
const ASK_TITLES = [(c) => `Siapa Sebenarnya di Balik ${c}?`, (c) => `${c}: Awalnya Bukan Seperti Sekarang`, (c) => `Rahasia ${c} yang Jarang Orang Tahu`, (c) => `${c}: Dari Mana Semuanya Dimulai?`];
const DEFAULT_TITLE = { video: (c, i = 0) => ASK_TITLES[i % ASK_TITLES.length](shortName(c)), artikel: (c) => `Artikel: kisah ${shortName(c)}`, profil: (c, i = 0) => ASK_TITLES[i % ASK_TITLES.length](shortName(c)) };

/** Perencana: susun ide konten minggu ini. Ide lama yang dipakai/diabaikan tetap tersimpan. */
export async function buildIdeas(env, { trigger = "admin", now = Date.now() } = {}) {
  const info = {};
  const cands = (await ideaCandidates(env, now, info)).slice(0, MAX_IDEAS);
  const ideas = cands.map((c, i) => ({ id: `${ymd(now)}-${i + 1}`, kind: c.kind, trend: c.trend, company: c.company, company_id: c.company_id, video: c.video,
    title: DEFAULT_TITLE[c.kind](c.company, i), angle: "", reason: c.reason, signals: c.signals, status: "baru" }));
  let by = "aturan";
  const forAi = cands.map((c, i) => ({ c, i })).filter((x) => x.c.kind === "video" && x.c.material);
  if (env.AI && forAi.length) {
    try {
      const data = forAi.map(({ c, i }) => `IDE ${i + 1}: ${c.company}\nAlasan: ${c.reason}\nBahan:\n${c.material}`).join("\n\n---\n\n");
      const j = await askJson(env,
        `Kamu Perencana konten OnivLa (edukasi bisnis Indonesia: YouTube Shorts dan TikTok). Untuk tiap IDE, usulkan judul video pendek yang memancing rasa ingin tahu (maks. 70 huruf) dan sudut cerita 1 kalimat.
ATURAN: judul harus berisi masalah, perubahan, atau pertentangan (apa yang hampir gagal, berubah, atau tidak masuk akal), bukan gelar seperti "terbesar" atau "Kisah X"; hanya pakai fakta di Bahan; jangan mengarang angka, tahun, atau nama; bukan saran investasi; tanpa clickbait palsu.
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
  const doc = { at: new Date(now).toISOString(), trigger, by, ideas, source: info, history: [...(prev.history || []), ...(prev.ideas || []).filter((x) => x.status !== "baru")].slice(-30) };
  await writeJson(env, IDEAS_KEY, doc);
  await logActivity(env, "perencana", ideas.length ? `${ideas.length} ide konten dari Wikipedia: ${ideas.map((x) => `${x.company} (${x.trend})`).join(", ")}.` : `Belum ada ide: data Wikipedia belum terkumpul${info.error ? ` (${info.error})` : ""}.`);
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

const SCRIPT_SYSTEM = `Kamu Penulis naskah OnivLa (edukasi bisnis Indonesia) untuk YouTube Shorts dan TikTok berdurasi 25-30 detik (pendek dan padat agar ditonton sampai habis: makin banyak penonton yang menonton sampai akhir, makin mudah masuk FYP).
Tulis dalam Bahasa Indonesia yang santai tapi jelas, untuk dibacakan narator.
ATURAN WAJIB:
1. Gunakan HANYA fakta di SUMBER. Jangan mengarang angka, tahun, nama orang, atau klaim. Bukan saran investasi.
2. Total narasi (hook + points + closing) 55-65 kata. Naskah di bawah 48 kata atau di atas 75 kata DITOLAK.
3. hook: 1 kalimat pembuka MAKS. 12 kata (selesai diucapkan dalam ±3 detik) yang memancing rasa ingin tahu: fakta paling mengejutkan dari SUMBER atau pertanyaan. JANGAN membuka dengan definisi seperti "X adalah salah satu perusahaan ...", dan JANGAN memakai pola "Apa yang membuat X menjadi ...?". Pilih salah satu gaya dan ganti-ganti: merek yang dikenal penonton ("Kamu pasti pernah belanja di ..."), angka atau tahun mengejutkan, tokoh pendirinya, kejadian dramatis, atau "Tahu nggak, ...".
4. points: 3 poin cerita. SETIAP poin berupa 1-2 kalimat lengkap untuk dibacakan (12-20 kata), bukan judul singkat atau potongan kata.
4b. Pancingan (open loop): hook atau awal poin pertama menjanjikan SATU fakta yang baru dijawab di poin terakhir atau penutup, agar penonton bertahan sampai habis. Contoh gaya (jangan disalin persis, ganti-ganti): "...dan pemiliknya ternyata bukan orang sembarangan.", "Tapi bagian paling mengejutkannya ada di akhir." Jawabannya WAJIB fakta dari SUMBER.
5. Tiap kalimat harus berisi fakta. Jangan menulis kalimat pengisi atau sebab-akibat karangan seperti "yang memungkinkan perusahaan mengembangkan bisnisnya" atau "sehingga dapat dinikmati masyarakat di seluruh dunia".
6. Bedakan negara dan kawasan: Asia, Eropa, Afrika, Timur Tengah adalah kawasan, bukan negara.
7. closing: 1-2 kalimat penutup yang MENYAMBUNG kembali ke hook (mengulang gambaran atau kata kunci hook dengan makna baru), agar video terasa berputar dan ditonton ulang; lalu DIAKHIRI satu pertanyaan pilihan singkat untuk penonton (dua pilihan, misalnya "Kamu tim A atau tim B?" atau "Kamu sudah pernah pakai X atau belum?") agar penonton berkomentar.
8. onscreen: 3-5 teks layar pendek (maks. 5 kata), satu per poin. Jangan menyarankan logo atau tulisan OnivLa di dalam video.
9a. teaser: 2-5 kata untuk teks BESAR di detik pertama video (penonton memutuskan menggeser atau tidak dalam 1 detik): inti paling mengejutkan dari hook, boleh diakhiri tanda tanya atau seru, misalnya "Lahir Sejak 1992?" atau "Tidak Boleh Mati!". Fakta dari SUMBER.
9. title: judul video maks. 70 huruf, DIAWALI nama merek atau nama pendek perusahaan yang paling dikenal penonton (yang dicari orang), lalu kalimat yang memancing rasa ingin tahu, misalnya "Allo Bank: Bank Digital yang Lahir Sejak 1992". caption: 1 pertanyaan pilihan (dua pilihan) untuk kolom komentar TikTok (tanpa hashtag), berdasar fakta di SUMBER.
10. Semua teks dalam Bahasa Indonesia, termasuk judul. Jangan memakai kata bahasa Inggris seperti "Why", "Secret", atau "Facts".
11. Variasikan subjek kalimat: sebut nama perusahaan, nama pendek/mereknya, atau nama orangnya. Frasa "perusahaan ini" paling banyak SATU kali di seluruh naskah, dan jangan memulai dua poin dengan kata yang sama.
Jawab HANYA JSON.`;
// teks besar detik pertama: maks. 5 kata / 32 huruf (harus terbaca dalam 1 detik)
export const teaserOf = (t) => cleanText(String(t || "").split(/['"`{}\[\]<>|]/)[0], 60).split(/\s+/).filter(Boolean).slice(0, 5).join(" ").slice(0, 32).trim();
const ENGLISH = /\b(why|how|what|secret|secrets|facts?|story|the|success|journey)\b/i;
export const FYP_MIN = 85; // di bawah ini naskah diperbaiki sekali lagi sebelum disimpan
export const MIN_SCRIPT_WORDS = 48; // ±25-30 detik narasi (naskah lama yang lebih panjang tetap sah)
export const MAX_SCRIPT_WORDS = 75; // batas di perintah penulis (tidak memicu tulis ulang)
const REGIONS = "Asia|Eropa|Afrika|Timur Tengah|Oseania|Amerika Latin|Asia Tenggara";
/** Cek mutu naskah (Tedy untuk naskah): hook berupa definisi, kalimat pengisi, kawasan disebut negara. */
export function scriptIssues(s) {
  const out = [], hook = String(s.hook || ""), body = [s.hook, ...(s.points || []), s.closing].join(" ");
  if (/\badalah\s+(salah\s+satu|sebuah|perusahaan)\b/i.test(hook)) out.push("Hook masih berupa definisi (\"... adalah salah satu ...\"); buka dengan fakta paling menarik atau pertanyaan.");
  const filler = body.match(/yang memungkinkan (perusahaan|mereka)[^.]*|sehingga (produknya )?dapat dinikmati[^.]*/i);
  if (filler) out.push(`Kalimat pengisi tanpa fakta: "${filler[0].trim()}"; hapus atau ganti dengan fakta dari SUMBER.`);
  if (/^\s*apa yang membuat\b/i.test(hook)) out.push("Hook memakai pola \"Apa yang membuat ...\" yang sudah terlalu sering; buka dengan merek, angka, tokoh, atau kejadian dari SUMBER.");
  const pi = (body.match(/\bperusahaan ini\b/gi) || []).length;
  if (pi > 2) out.push(`Frasa "perusahaan ini" dipakai ${pi} kali; ganti dengan nama perusahaan, nama pendeknya, merek, atau nama orangnya supaya tidak monoton.`);
  const starts = (s.points || []).map((p) => String(p).split(/\s+/).slice(0, 2).join(" ").toLowerCase());
  if (starts.length > 2 && new Set(starts).size <= starts.length - 2) out.push("Terlalu banyak poin dibuka dengan kata yang sama; variasikan awal kalimat.");
  const reg = body.match(new RegExp(`negara[^.]{0,60}?\\b(${REGIONS})\\b`, "i"));
  if (reg) out.push(`${reg[1]} adalah kawasan, bukan negara; tulis "negara dan kawasan" atau sebut negaranya.`);
  return out;
}
const SCHEMA_SCRIPT = { type: "object", properties: { title: { type: "string" }, hook: { type: "string" }, points: { type: "array", items: { type: "string" } }, closing: { type: "string" }, onscreen: { type: "array", items: { type: "string" } }, caption: { type: "string" }, teaser: { type: "string" } }, required: ["title", "hook", "points", "closing"] };

const materialOf = (c, moments = []) => [["Perusahaan", c.name], ["Kategori", c.category], ["Ringkasan", c.description], ["Tahun berdiri", c.year], ["Pendiri", c.founder], ["Kantor pusat", c.headquarters],
  ["Kode saham", c.ticker], ["Induk usaha", c.parent], ["Merek", c.brands], ["Produk", c.products], ["Model bisnis", c.business_model], ["Kisah", c.story], ["Fakta kunci", c.key_facts], ["Momen menegangkan (kutipan dari sumber)", moments.join("\n")]]
  .filter(([, v]) => cleanText(v, 6000)).map(([k, v]) => `${k}:\n${cleanText(v, 6000)}`).join("\n\n");

/** Admin menyunting naskah (judul, hook, poin, penutup, teks layar, caption). Teks ucapan ElevenLabs dihitung ulang,
 * audio lama dilepas agar dibuat ulang, angka yang tidak ada di profil ditandai lagi. Naskah yang sudah jadi video tidak bisa diubah. */
export async function editScript(env, id, b) {
  const all = await readJson(env, SCRIPTS_KEY, []);
  const doc = all.find((x) => x.id === cleanText(id, 40));
  if (!doc) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
  if (doc.video && doc.video.state === "render") throw Object.assign(new Error("Naskah sedang dirender; tunggu selesai dulu"), { status: 409 });
  if (doc.video && doc.video.state === "terunggah") throw Object.assign(new Error("Naskah ini sudah menjadi video; buat naskah baru."), { status: 409 });
  const list = (v, n, max) => (Array.isArray(v) ? v : String(v || "").split("\n")).map((x) => cleanText(String(x), max)).filter(Boolean).slice(0, n);
  if (typeof b.title === "string") doc.title = cleanText(b.title, 90) || doc.title;
  if (typeof b.hook === "string") doc.hook = cleanText(b.hook, 300);
  if (b.points !== undefined) doc.points = list(b.points, 4, 500);
  if (typeof b.closing === "string") doc.closing = cleanText(b.closing, 300);
  if (b.onscreen !== undefined) doc.onscreen = list(b.onscreen, 5, 60);
  if (typeof b.caption === "string") doc.caption = cleanText(b.caption, 300);
  if (typeof b.teaser === "string") doc.teaser = teaserOf(b.teaser); // teks besar detik pertama (2-5 kata); kosong = judul
  if (!doc.hook || (doc.points || []).length < 2) throw Object.assign(new Error("Naskah butuh hook dan minimal 2 poin"), { status: 400 });
  const narration = [doc.hook, ...doc.points, doc.closing].filter(Boolean).join("\n"), words = narration.split(/\s+/).filter(Boolean).length;
  const c = doc.company_id ? await env.DB.prepare("SELECT * FROM companies WHERE id=?").bind(doc.company_id).first() : null;
  Object.assign(doc, { words, short: words < MIN_SCRIPT_WORDS, issues: scriptIssues(doc), edited_at: new Date().toISOString(),
    unverified: c ? unverifiedNumbers(`${doc.title}\n${narration}\n${(doc.onscreen || []).join("\n")}\n${doc.caption || ""}`, materialOf(c, doc.moments)) : doc.unverified || [] });
  const spoken = elevenNarration(doc), changed = spoken !== doc.eleven;
  doc.eleven = spoken;
  if (changed) { // ucapan berubah: audio dibuat ulang dari teks baru (masa tinjau 24 jam dihitung lagi)
    delete doc.audio;
    if (doc.video) doc.video = doc.video.state === "ditahan" ? { state: "ditahan" } : {}; // tahanan admin tetap; izin angka harus diberikan ulang
  } // hanya judul/teks layar/caption berubah: audio tetap dipakai
  await writeJson(env, SCRIPTS_KEY, all);
  await logActivity(env, "penulis", `Naskah "${doc.title}" disunting admin (${words} kata).`, null, { unverified: doc.unverified });
  return doc;
}

/** Penulis memadatkan naskah lama yang terlalu panjang menjadi 55-65 kata (fakta sama) dan melengkapi teaser.
 * Lewat editScript: audio lama dilepas bila kata yang diucapkan berubah, angka dicek ulang. */
export async function shortenScript(env, id, { save = false } = {}) {
  if (!env.AI || typeof env.AI.run !== "function") throw Object.assign(new Error("Workers AI belum aktif (binding AI di wrangler.toml)"), { status: 503 });
  const doc = (await readJson(env, SCRIPTS_KEY, [])).find((x) => x.id === cleanText(id, 40));
  if (!doc) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
  const c = doc.company_id ? await env.DB.prepare("SELECT * FROM companies WHERE id=?").bind(doc.company_id).first() : null;
  const old = { title: doc.title, teaser: doc.teaser || "", hook: doc.hook, points: doc.points, closing: doc.closing, onscreen: doc.onscreen || [], caption: doc.caption || "" };
  const count = (x) => [x.hook, ...(x.points || []), x.closing].join(" ").split(/\s+/).filter(Boolean).length;
  let best = null;
  for (let tries = 0; tries < 3; tries++) {
    const j = await askJson(env, SCRIPT_SYSTEM, `${best ? `Percobaan sebelumnya ${count(best)} kata (harus 55-65). ` : ""}PADATKAN naskah berikut menjadi 55-65 kata total, MINIMAL 55 kata (hook maks. 12 kata; 3 poin, tiap poin 1 kalimat utuh 12-18 kata yang enak dibacakan; penutup 1-2 kalimat yang menyambung ke hook dan diakhiri pertanyaan pilihan). Pertahankan fakta yang sama persis; JANGAN menambah fakta di luar SUMBER dan JANGAN membalik hubungan kepemilikan (siapa induk, siapa anak usaha). Lengkapi teaser 2-5 kata. Judul diawali nama merek.\nNaskah lama: ${JSON.stringify(old)}${c ? `\n\nSUMBER:\n${materialOf(c, doc.moments)}` : ""}`, { max: 1200, temperature: 0.4, schema: SCHEMA_SCRIPT });
    const x = { title: cleanText(String(j.title || ""), 90) || doc.title, hook: cleanText(String(j.hook || ""), 300), points: (Array.isArray(j.points) ? j.points : []).map((p) => cleanText(String(p), 500)).filter(Boolean).slice(0, 4),
      closing: cleanText(String(j.closing || ""), 300), onscreen: (Array.isArray(j.onscreen) ? j.onscreen : old.onscreen).map((t) => cleanText(String(t), 60)).filter(Boolean).slice(0, 5), caption: cleanText(String(j.caption || ""), 300) || old.caption, teaser: teaserOf(j.teaser) || old.teaser };
    if (!x.hook || x.points.length < 2) continue;
    if (!best || Math.abs(count(x) - 60) < Math.abs(count(best) - 60)) best = x;
    if (count(best) >= MIN_SCRIPT_WORDS && count(best) <= MAX_SCRIPT_WORDS) break;
  }
  if (!best || count(best) < MIN_SCRIPT_WORDS || count(best) > MAX_SCRIPT_WORDS)
    throw Object.assign(new Error(`AI belum berhasil memadatkan dengan pas${best ? ` (${count(best)} kata, target 55-65)` : ""}; naskah tidak diubah. Coba lagi atau sunting manual.`), { status: 502 });
  if (ENGLISH.test(best.title)) best.title = doc.title;
  // usulan dulu: admin membaca hasilnya, baru disimpan (AI bisa salah menangkap fakta)
  if (!save) return { draft: true, id: doc.id, ...best, words: count(best), unverified: c ? unverifiedNumbers(`${best.title}\n${[best.hook, ...best.points, best.closing].join("\n")}`, materialOf(c, doc.moments)) : [] };
  const out = await editScript(env, doc.id, best);
  await logActivity(env, "penulis", `Naskah "${out.title}" dipadatkan: ${count(old)} → ${out.words} kata.`).catch(() => {});
  return out;
}

/** Penulis: naskah Shorts/TikTok ±30 detik dari profil perusahaan bersumber. */
/** Bagong menulis 5 pembuka berbeda untuk naskah yang sama, lalu dipilih yang skornya tertinggi. Pembuka baru dibuang bila
 *  memuat angka di luar bahan atau ditolak pemeriksa fakta; naskah asli selalu jadi cadangan. */
export async function sharpen(env, s, material, company, past = "") {
  const score = (x) => fypScore(x, { company }).score, base = score(s);
  const j = await askJson(env, `Kamu penyunting pembuka video pendek OnivLa. Penonton memutuskan menggeser atau menonton dalam 1-2 detik.
Buat 5 paket pembuka BERBEDA untuk NASKAH, masing-masing dengan jenis ketegangan lain: (1) hampir gagal atau krisis, (2) keputusan yang terlihat tidak masuk akal, (3) asal-usul yang bertolak belakang dengan keadaan sekarang, (4) hal sehari-hari penonton yang ternyata terkait, (5) angka yang mengejutkan.
ATURAN: hanya fakta yang tertulis di SUMBER; bila SUMBER tidak mendukung satu jenis, pakai jenis lain. Jangan mengarang krisis, angka, atau tuduhan. Bukan saran investasi. Bahasa Indonesia santai.
hook: maks. 12 kata, langsung ke kejadiannya, tanpa sapaan kosong. teaser: 2-5 kata. title: maks. 70 huruf, sebut merek yang dikenal, berisi masalah atau perubahan, bukan gelar seperti "terbesar" atau "Kisah X". closing: 1-2 kalimat yang menjawab hook dan mengulang kata kuncinya, diakhiri pertanyaan dua pilihan.
Jawab HANYA JSON {"options":[{"jenis":1,"hook":"","teaser":"","title":"","closing":""}]}. jenis = nomor 1-5 di atas.`,
    `${past ? past + "\n\n" : ""}NASKAH:\n${JSON.stringify({ title: s.title, hook: s.hook, points: s.points, closing: s.closing })}\n\nSUMBER:\n${material}`,
    { max: 1200, temperature: 0.8, schema: { type: "object", properties: { options: { type: "array", items: { type: "object", properties: { jenis: { type: "number" }, hook: { type: "string" }, teaser: { type: "string" }, title: { type: "string" }, closing: { type: "string" } }, required: ["hook", "teaser", "title", "closing"] } } }, required: ["options"] } });
  const count = (x) => [x.hook, ...x.points, x.closing].join(" ").split(/\s+/).filter(Boolean).length;
  const cands = (Array.isArray(j.options) ? j.options : []).slice(0, 5).map((o) => {
    const x = { ...s, hook: cleanText(String(o?.hook || ""), 200), teaser: teaserOf(o?.teaser) || s.teaser, title: cleanText(String(o?.title || ""), 90) || s.title, closing: cleanText(String(o?.closing || ""), 300) || s.closing };
    if (OPENINGS[Number(o?.jenis)]) x.opening = OPENINGS[Number(o.jenis)];
    x.words = count(x); return x;
  }).filter((x) => x.hook && x.hook.split(/\s+/).length <= 14 && x.words >= MIN_SCRIPT_WORDS && x.words <= MAX_SCRIPT_WORDS && !ENGLISH.test(x.title) && scriptIssues(x).length <= scriptIssues(s).length
    && !unverifiedNumbers(`${x.title}\n${x.hook}\n${x.teaser}\n${x.closing}`, material).length).map((x) => ({ x, n: score(x) })).filter((c) => c.n > base);
  // Jenis pembuka yang terbukti lebih banyak ditonton didahulukan; yang belum pernah dicoba diberi kesempatan supaya ada pembanding.
  const op = await openings(env).catch(() => []), bonus = (c) => { const o = op.find((y) => y.name === c.x.opening); return !c.x.opening ? 0 : !o ? 5 : o.best ? 8 : 0; };
  cands.sort((a, b) => b.n + bonus(b) - a.n - bonus(a)); cands.splice(2);
  for (const { x } of cands) {
    const c = await askJson(env, `Kamu pemeriksa fakta redaksi OnivLa. Daftar klaim dalam DRAF yang TIDAK didukung atau dilebih-lebihkan dibanding BUKTI. Jawab JSON {"issues":[{"claim":"","reason":""}]}. Jika semua didukung, issues = [].`,
      `DRAF:\n${[x.title, x.teaser, x.hook, x.closing].join("\n")}\n\nBUKTI:\n${material}`, { max: 500, temperature: 0.1, schema: { type: "object", properties: { issues: { type: "array", items: { type: "object", properties: { claim: { type: "string" }, reason: { type: "string" } }, required: ["claim", "reason"] } } }, required: ["issues"] } });
    if (Array.isArray(c.issues) && !c.issues.length) { const { words, ...rest } = x; return rest; }
  }
  return s;
}

/** Tedy membaca SELURUH naskah (bukan hanya angkanya). Ada temuan atau skor FYP masih rendah → Bagong memperbaiki sekali, lalu dicek lagi.
 *  Versi baru hanya dipakai bila temuannya tidak bertambah dan skornya tidak turun; sisa temuan ditampilkan ke admin. */
async function verifyScript(env, s, material, company) {
  const text = (x) => [x.title, x.teaser, x.hook, ...x.points, x.closing, ...(x.onscreen || [])].filter(Boolean).join("\n");
  const check = async (x) => { const r = await askJson(env, `Kamu pemeriksa fakta redaksi OnivLa. Daftar klaim dalam DRAF NASKAH yang TIDAK didukung, dilebih-lebihkan, atau bertentangan dengan BUKTI (nama, urutan kejadian, siapa pemilik siapa, sebab-akibat). Abaikan pertanyaan ke penonton dan gaya bahasa. Maks. 5. Jawab JSON {"issues":[{"claim":"","reason":""}]}. Jika semua didukung, issues = [].`,
    `DRAF NASKAH:\n${text(x)}\n\nBUKTI:\n${material}`, { max: 700, temperature: 0.1, schema: { type: "object", properties: { issues: { type: "array", items: { type: "object", properties: { claim: { type: "string" }, reason: { type: "string" } }, required: ["claim", "reason"] } } }, required: ["issues"] } });
    return (Array.isArray(r.issues) ? r.issues : []).map((i) => ({ claim: cleanText(String(i?.claim || ""), 160), reason: cleanText(String(i?.reason || ""), 160) })).filter((i) => i.claim).slice(0, 5); };
  const claims = await check(s), fyp = fypScore(s, { company });
  if (!claims.length && fyp.score >= FYP_MIN) return { s, claims };
  const tips = fyp.score >= FYP_MIN ? [] : fyp.parts.filter((p) => p.tip).map((p) => p.tip);
  const j = await askJson(env, SCRIPT_SYSTEM, `PERBAIKI NASKAH ini. Temuan:\n${[...claims.map((x) => `- Hapus atau betulkan "${x.claim}": ${x.reason}`), ...tips.map((t) => `- ${t}`)].join("\n")}\nPertahankan yang sudah benar, total 55-65 kata, tetap 3 poin.\n\nNASKAH:\n${JSON.stringify({ title: s.title, teaser: s.teaser, hook: s.hook, points: s.points, closing: s.closing, onscreen: s.onscreen, caption: s.caption })}\n\nSUMBER:\n${material}`, { max: 1400, temperature: 0.4, schema: SCHEMA_SCRIPT });
  const pts = (Array.isArray(j.points) ? j.points : []).map((p) => cleanText(String(p), 500)).filter(Boolean).slice(0, 4);
  const x = { ...s, title: cleanText(String(j.title || ""), 90) || s.title, hook: cleanText(String(j.hook || ""), 300), points: pts, closing: cleanText(String(j.closing || ""), 300) || s.closing, teaser: teaserOf(j.teaser) || s.teaser, caption: cleanText(String(j.caption || ""), 300) || s.caption };
  const n = [x.hook, ...pts, x.closing].join(" ").split(/\s+/).filter(Boolean).length;
  if (!x.hook || pts.length < 2 || n < MIN_SCRIPT_WORDS || n > MAX_SCRIPT_WORDS || ENGLISH.test(x.title) || unverifiedNumbers(text(x), material).length > unverifiedNumbers(text(s), material).length || scriptIssues(x).length > scriptIssues(s).length) return { s, claims };
  const after = await check(x);
  return after.length <= claims.length && fypScore(x, { company }).score >= fyp.score ? { s: x, claims: after } : { s, claims };
}

export async function writeScript(env, { company, angle = "", idea = "" }) {
  if (!env.AI || typeof env.AI.run !== "function") throw Object.assign(new Error("Workers AI belum aktif (binding AI di wrangler.toml)"), { status: 503 });
  const c = await env.DB.prepare("SELECT * FROM companies WHERE id=?").bind(cleanText(company, 120)).first();
  if (!c) throw Object.assign(new Error("Pilih profil perusahaan"), { status: 400 });
  const moments = await scriptMoments(c).catch(() => []);
  const material = materialOf(c, moments);
  const ang = cleanText(angle, 300);
  const list = (v, n, max) => (Array.isArray(v) ? v : String(v || "").split("\n")).map((x) => cleanText(String(x).replace(/^\s*[-•*]+\s*|^\s*\d+[.)]\s+/, ""), max)).filter(Boolean).slice(0, n);
  const shape = (j) => ({ title: cleanText(String(j.title || ""), 90) || `Kisah ${c.name}`, hook: cleanText(String(j.hook || ""), 300), points: list(j.points, 4, 500),
    closing: cleanText(String(j.closing || ""), 300), onscreen: list(j.onscreen, 5, 60), caption: cleanText(String(j.caption || ""), 300), teaser: teaserOf(j.teaser) });
  const count = (x) => [x.hook, ...x.points, x.closing].join(" ").split(/\s+/).filter(Boolean).length;
  const recent = (await readJson(env, SCRIPTS_KEY, [])).slice(-5).map((x) => x.hook).filter(Boolean);
  const past = await lessons(env).catch(() => "");
  const ask = `${past ? past + "\n\n" : ""}${moments.length ? "Pakai minimal satu dari \"Momen menegangkan\" di SUMBER sebagai inti cerita.\n\n" : ""}${ang ? `Sudut cerita yang diminta: ${ang}\n\n` : ""}${recent.length ? `Pembuka video sebelumnya (JANGAN mirip pola kalimatnya):\n${recent.map((h) => `- ${h}`).join("\n")}\n\n` : ""}SUMBER:\n${material}`;
  let s = shape(await askJson(env, SCRIPT_SYSTEM, ask, { max: 1400, temperature: 0.5, schema: SCHEMA_SCRIPT }));
  // terlalu panjang (> MAX) juga ditulis ulang: video > 32 detik jarang ditonton sampai habis
  const bad = (x) => (count(x) < MIN_SCRIPT_WORDS ? 10 : 0) + (count(x) > MAX_SCRIPT_WORDS ? 3 : 0) + (ENGLISH.test(x.title) ? 5 : 0) + scriptIssues(x).length;
  const off = (x) => Math.abs(count(x) - 60); // makin dekat 60 kata makin baik
  for (let tries = 0; tries < 2 && bad(s) > 0; tries++) {
    // terlalu pendek / terlalu panjang / judul berbahasa Inggris / hook definisi, kalimat pengisi → minta ditulis ulang
    const why = [count(s) < MIN_SCRIPT_WORDS ? `hanya ${count(s)} kata` : "", count(s) > MAX_SCRIPT_WORDS ? `terlalu panjang (${count(s)} kata)` : "", ENGLISH.test(s.title) ? "judulnya memakai bahasa Inggris" : "", ...scriptIssues(s)].filter(Boolean).join("; ");
    const again = shape(await askJson(env, SCRIPT_SYSTEM, `${ask}\n\nNASKAH SEBELUMNYA DITOLAK: ${why}. Tulis ulang lengkap 55-65 kata: 3 poin, tiap poin 1-2 kalimat utuh (12-20 kata) yang enak dibacakan, judul berbahasa Indonesia. Tetap hanya memakai fakta di SUMBER.\nNaskah sebelumnya: ${JSON.stringify(s)}`, { max: 1400, temperature: 0.6, schema: SCHEMA_SCRIPT }));
    if (again.hook && again.points.length >= 2 && (bad(again) < bad(s) || (bad(again) === bad(s) && off(again) < off(s)))) s = again;
  }
  if (!s.hook || s.points.length < 2) throw Object.assign(new Error("Naskah dari AI tidak lengkap; coba lagi."), { status: 502 });
  if (ENGLISH.test(s.title)) s.title = `Kisah ${c.name}`;
  try { s = await sharpen(env, s, material, c, past); } catch (e) { console.warn("pembuka", e && e.message); } // gagal → naskah asli dipakai
  let claims = [];
  try { ({ s, claims } = await verifyScript(env, s, material, c)); } catch (e) { console.warn("cek naskah", e && e.message); }
  const narration = [s.hook, ...s.points, s.closing].filter(Boolean).join("\n");
  const doc = { id: `n-${Date.now().toString(36)}`, at: new Date().toISOString(), company: c.name, company_id: c.id, angle: ang, idea: cleanText(idea, 40), ...s,
    words: narration.split(/\s+/).filter(Boolean).length, short: narration.split(/\s+/).filter(Boolean).length < MIN_SCRIPT_WORDS, unverified: unverifiedNumbers(`${s.title}\n${narration}\n${s.onscreen.join("\n")}\n${s.caption}`, material), source: "profil OnivLa (bersumber)", ...(moments.length ? { moments } : {}), issues: [...scriptIssues(s), ...claims.map((x) => `Tedy: "${x.claim}" ${x.reason}`)] };
  doc.eleven = elevenNarration(doc);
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
export const readSettings = async (env) => ({ auto_research: true, auto_max: 2, auto_scripts: true, auto_publish: true, auto_articles: true, research_daily: 2, ...(await readJson(env, SETTINGS_KEY, {})) });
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

// ---------- Pantauan Wikipedia: perusahaan BEI, dikumpulkan bertahap (2 halaman API per jam) ----------
export const SNAP_KEY = "_system/wiki-listed.json";

/** Ringkas pageviews harian (maks. 60 hari) → pembaca 7 hari, 30 hari, dan rata-rata mingguan 4 minggu sebelumnya. */
export function viewStats(pv) {
  const vals = Object.entries(pv || {}).filter(([, n]) => n !== null && n !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([, n]) => Number(n) || 0);
  const sum = (a) => a.reduce((n, x) => n + x, 0);
  const d7 = sum(vals.slice(-7)), prev = vals.slice(-35, -7);
  return { d7, d30: sum(vals.slice(-30)), base: prev.length >= 14 ? Math.round(sum(prev) / prev.length * 7) : 0 };
}

async function wikiApi(params) {
  const r = await fetch(`https://id.wikipedia.org/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params })}`, { headers: { "user-agent": WIKI_UA, accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`Wikipedia HTTP ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(`Wikipedia: ${j.error.info || j.error.code}`);
  return j;
}

/** Lanjutkan pemindaian kategori perusahaan BEI dari posisi terakhir; simpan pembaca 7/30 hari tiap perusahaan. */
export async function refreshWikiSnapshot(env, { now = Date.now(), pages = 2 } = {}) {
  const snap = await readJson(env, SNAP_KEY, { category: "", cont: null, pass: 0, items: {} });
  snap.items = snap.items || {};
  try {
    if (!snap.category) {
      const cos = (await env.DB.prepare("SELECT sources FROM companies").all()).results || [];
      const diag = {};
      await trendingCompanies(now, { pages: 1, diag, seeds: cos.map((c) => wikiTitle(c.sources)).filter(Boolean) });
      if (!diag.members) throw new Error(diag.error || "kategori perusahaan BEI tidak ditemukan");
      snap.category = diag.category;
    }
    for (let i = 0; i < pages; i++) {
      const j = await wikiApi({ action: "query", generator: "categorymembers", gcmtitle: snap.category, gcmtype: "page", gcmlimit: "50", prop: "pageviews", pvipdays: "60", ...(snap.cont || {}) });
      for (const p of j?.query?.pages || []) {
        if (!p || !p.title || !p.pageviews) continue;
        snap.items[p.title] = { ...viewStats(p.pageviews), at: new Date(now).toISOString().slice(0, 10) };
      }
      snap.cont = j.continue || null;
      if (!snap.cont) { snap.pass = (snap.pass || 0) + 1; snap.passed_at = new Date(now).toISOString(); break; }
    }
    const old = new Date(now - 21 * 86400e3).toISOString().slice(0, 10);
    for (const [t, v] of Object.entries(snap.items)) if (v.at < old) delete snap.items[t];
    snap.error = "";
  } catch (e) { snap.error = String(e && e.message || e).slice(0, 160); }
  snap.at = new Date(now).toISOString();
  await writeJson(env, SNAP_KEY, snap);
  return snap;
}

/** Isi antrean Periset otomatis (maks. `max`): induk usaha tanpa profil dan perusahaan BEI yang ramai dibaca, bergantian. */
export async function autoQueue(env, { max, now = Date.now(), force = false, dry = false, quiet = false, diag = {} } = {}) {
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
    if (known(c.name) || !queueable(c.name)) continue;
    if (dry) { added.push(c); seen.add(low(c.name)); continue; }
    try { await queueEdit(env, { name: c.name }); added.push(c); seen.add(low(c.name)); } catch { /* sudah ada / penuh: lewati */ }
  }
  if (dry) return added;
  await writeJson(env, SETTINGS_KEY, { ...st, last_auto: { at: new Date(now).toISOString(), added } });
  if (quiet && !added.length) return added;
  await logActivity(env, "perencana", added.length ? `Menambahkan ke antrean Periset: ${added.map((x) => `${x.name} (${x.reason})`).join("; ")}.` : "Tidak ada perusahaan baru untuk antrean Periset minggu ini.");
  return added;
}

// ---------- Naskah otomatis: Bagong menulis tiap Senin setelah ide disusun ----------
/** Tulis maks. `max` naskah: dulu ide "baru" yang profilnya sudah terbit, lalu profil terbit yang belum punya video
 * maupun naskah (paling ramai dibaca di Wikipedia dulu). Naskah hanya teks; tidak ada yang terbit otomatis. */
/** Sudut cerita untuk video kedua dst. bila semua profil terbit sudah punya video. */
export const SCRIPT_ANGLES = ["masa paling sulit atau keputusan paling berisiko yang tertulis di sumber, dan akibatnya", "merek dan produk yang paling dikenal masyarakat", "cara perusahaan ini menghasilkan uang", "titik balik penting dalam sejarahnya"];
export async function autoScripts(env, { max, now = Date.now(), force = false } = {}) {
  const st = await readSettings(env);
  if ((st.auto_scripts === false && !force) || !env.AI) return [];
  const limit = Math.max(1, Math.min(3, Number(max) || 2));
  const ideas = await readJson(env, IDEAS_KEY, { ideas: [] });
  const scripts = await readJson(env, SCRIPTS_KEY, []);
  const done = new Set(scripts.filter((x) => x.jadi || (x.words || 0) >= MIN_SCRIPT_WORDS).map((x) => x.company_id)); // naskah terlalu pendek ditulis ulang
  const picks = [];
  for (const it of ideas.ideas || []) {
    if (picks.length >= limit) break;
    if (it.status === "baru" && it.kind === "video" && it.company_id && !done.has(it.company_id)) { picks.push({ company: it.company_id, name: it.company, angle: it.angle || "", idea: it.id, why: `ide ${it.trend || "minggu ini"}` }); done.add(it.company_id); }
  }
  if (picks.length < limit) {
    const cos = (await env.DB.prepare("SELECT id, name, sources, category, description FROM companies WHERE status='published'").all()).results || [];
    const vids = (await env.DB.prepare("SELECT title, company, published_at FROM videos").all()).results || [];
    const snap = (await readJson(env, SNAP_KEY, { items: {} })).items || {};
    const reads = (c) => { const t = wikiTitle(c.sources).replace(/_/g, " "); const v = snap[t] || Object.entries(snap).find(([k]) => { const kt = tokens(k.replace(/\s*\([^)]*\)\s*$/, "")); const ct = tokens(c.name); return kt.length && kt.every((w) => ct.includes(w)); })?.[1]; return v ? v.d30 : 0; };
    const free = cos.filter((c) => !done.has(c.id) && !vids.some((v) => low(v.company) === low(c.name) || (tokens(c.name).length && tokens(c.name).every((w) => tokens(v.title).includes(w)))))
      .map((c) => ({ c, r: reads(c), b: brandBoost(c.name, c.category, c.description) })).sort((a, b) => b.r * b.b - a.r * a.b || b.b - a.b); // merek sehari-hari didahulukan
    for (const { c, r } of free) {
      if (picks.length >= limit) break;
      picks.push({ company: c.id, name: c.name, angle: "", idea: "", why: r ? `profil tanpa video, dibaca ${fmt(r)} kali di Wikipedia dalam 30 hari` : "profil tanpa video" });
    }
    // Semua profil terbit sudah punya video → sudut cerita baru untuk perusahaan yang paling populer (tiap sudut sekali per perusahaan).
    if (picks.length < limit) {
      const usedAngle = new Set(scripts.filter((x) => x.angle).map((x) => `${x.company_id}|${x.angle}`)), taken = new Set([...picks.map((p) => p.company), ...scripts.filter((x) => (x.words || 0) >= MIN_SCRIPT_WORDS && x.video?.state !== "terunggah").map((x) => x.company_id)]); // yang naskahnya belum jadi video ditunggu dulu
      // Perusahaan yang videonya tayang 7 hari terakhir tidak diulang dulu (penonton jenuh melihat perusahaan yang sama).
      const week = now - 7 * 86400e3, recentVid = (c) => vids.some((v) => low(v.company) === low(c.name) && Date.parse(v.published_at || "") >= week - 86400e3)
        || scripts.some((x) => x.company_id === c.id && x.video?.state === "terunggah" && Date.parse(x.video.at || x.at || "") >= week);
      const pool = cos.filter((c) => !recentVid(c)).map((c) => ({ c, r: reads(c) })).sort((a, b) => b.r - a.r);
      for (const angle of SCRIPT_ANGLES) for (const { c } of pool) {
        if (picks.length >= limit) break;
        if (taken.has(c.id) || usedAngle.has(`${c.id}|${angle}`)) continue;
        picks.push({ company: c.id, name: c.name, angle, idea: "", why: `sudut baru: ${angle}` }); taken.add(c.id);
      }
    }
  }
  const out = [];
  for (const p of picks) {
    try {
      let d = await writeScript(env, p);
      // Naskah terlalu pendek tidak dijadikan video: langsung tulis ulang sekali (sudut lain bila ada), jangan tunggu besok.
      if (d.short) { const again = await writeScript(env, { ...p, angle: p.angle ? (SCRIPT_ANGLES.find((a) => a !== p.angle) || p.angle) : p.angle }).catch(() => null); if (again && !again.short) d = again; }
      out.push({ id: d.id, company: p.name, title: d.title, why: p.why, ...(d.short ? { short: true } : {}) });
    }
    catch (e) { out.push({ company: p.name, error: String(e && e.message || e).slice(0, 160) }); }
  }
  // Audio narasi ElevenLabs untuk naskah baru (bila kunci API dipasang dan suara dipilih).
  const audio = await autoAudio(env, out.filter((x) => x.id).map((x) => x.id), { now });
  for (const a of audio) { const o = out.find((x) => x.id === a.id); if (o) o.audio = a.error ? { error: a.error } : { chars: a.chars }; }
  await writeJson(env, SETTINGS_KEY, { ...(await readSettings(env)), last_scripts: { at: new Date(now).toISOString(), items: out } });
  if (!picks.length) await logActivity(env, "penulis", "Tidak ada naskah baru: semua profil terbit sudah punya video atau naskah, atau videonya baru tayang 7 hari terakhir. Terbitkan profil dari Periset agar bisa ditulis.");
  else if (out.some((x) => x.error)) await logActivity(env, "penulis", `Naskah gagal: ${out.filter((x) => x.error).map((x) => `${x.company} (${x.error})`).join("; ")}.`);
  return out;
}

/** Rute /api/admin/kantor/ideas|idea|script|check-next|settings|auto-queue (POST). */
export async function plannerAdmin(request, env, path) {
  if (request.method !== "POST") return fail("Method not allowed", 405);
  let b; try { b = await request.json(); } catch { b = {}; }
  b = b && typeof b === "object" ? b : {};
  try {
    if (path.endsWith("/ideas")) return json({ ok: true, data: await buildIdeas(env, { trigger: "admin" }) });
    if (path.endsWith("/idea")) return json({ ok: true, data: await ideaAction(env, { id: String(b.id || ""), action: String(b.action || "") }) });
    if (path.endsWith("/script") && b.id && b.action === "padatkan") return json({ ok: true, data: await shortenScript(env, b.id, { save: b.save === true }) });
    if (path.endsWith("/script") && b.id) return json({ ok: true, data: await editScript(env, b.id, b) });
    if (path.endsWith("/script")) return json({ ok: true, data: await writeScript(env, { company: b.company, angle: b.angle, idea: b.idea }) }, 201);
    if (path.endsWith("/auto-scripts")) return json({ ok: true, data: await autoScripts(env, { force: true }) });
    if (path.endsWith("/check-next")) return json({ ok: true, data: await factCheckPending(env, { max: 1 }) });
    if (path.endsWith("/settings")) {
      const st = await readSettings(env);
      if (typeof b.auto_research === "boolean") st.auto_research = b.auto_research;
      if (typeof b.auto_scripts === "boolean") st.auto_scripts = b.auto_scripts;
      if ([1, 2, 3].includes(Number(b.scripts_daily))) st.scripts_daily = Number(b.scripts_daily);
      if (typeof b.auto_publish === "boolean") st.auto_publish = b.auto_publish;
      if (typeof b.auto_articles === "boolean") st.auto_articles = b.auto_articles;
      if ([1, 2, 3].includes(Number(b.research_daily))) st.research_daily = Number(b.research_daily);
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
