// Redaksi AI (Workers AI): agen Periset dan Admin sosmed.
// - Periset: membaca HANYA tautan yang diberikan admin, lalu membuat DRAFT profil perusahaan bersumber.
// - Admin sosmed: menyusun judul/deskripsi/tag YouTube, hashtag, dan caption TikTok dari data yang sudah ada.
// Tidak ada yang terbit otomatis; angka yang tidak ada di sumber ditandai.
import { cleanText, slug } from "./util.js";
import { SECTORS } from "./sectors.js";
import { buildRecord, insertRecord } from "./content.js";
import { askJson, unverifiedNumbers } from "./article.js";
import { logActivity } from "./kantor.js";
import { factCheck } from "./factcheck.js";
import { readSource, htmlToText, wikiTicker, tickerLine } from "./sources.js";
import { sourceFit, rankTitles, tidyCategory, wikiSources, profileFit, tenseMoments } from "./mutu.js";
export { htmlToText };

const MAX_URLS = 3;
/** Buang kata/huruf nyasar di depan nama ("E Alamtri …", "Emiten PT Aneka Tambang …"): nama dimulai dari "PT" atau kata pertama nama yang diminta. */
export function cleanName(got, asked) {
  const w = String(got || "").split(/\s+/).filter(Boolean), first = tokens(asked)[0];
  if (!w.length || !first) return String(got || "");
  const at = w.findIndex((x) => tokens(x)[0] === first);
  if (at <= 0) return w.join(" ");
  return (/^PT$/i.test(w[at - 1]) ? w.slice(at - 1) : w.slice(at)).join(" ").replace(/^pt\b/i, "PT");
}
const fixBrand = (s) => String(s || "").replace(/\bonivla\b/gi, "OnivLa");

const PROFILE_FIELDS = ["name", "category", "description", "year", "founder", "country", "founded_city", "headquarters", "website", "products",
  "business_model", "story", "key_facts", "ticker", "sector", "parent", "brands"];

const RESEARCH_SYSTEM = `Kamu periset redaksi OnivLa, ensiklopedia perusahaan Indonesia. Dari SUMBER yang diberikan, isi profil perusahaan dalam Bahasa Indonesia.
ATURAN WAJIB:
1. Gunakan HANYA informasi yang tertulis di SUMBER. Jangan memakai pengetahuanmu sendiri. Jika tidak ada di SUMBER, isi "" (string kosong).
2. Jangan mengarang angka, tahun, nama orang, atau klaim. Bukan saran investasi.
3. Kolom: name (nama resmi lengkap, mis. "PT ... Tbk"), category (industri singkat, mis. "Perbankan"), description (2 kalimat ringkas, 120-250 huruf: apa usahanya dan seberapa besar/dikenal menurut sumber),
   year (tahun berdiri, 4 digit), founder, country, founded_city, headquarters, website (URL https situs resmi), products (dipisah koma),
   business_model (1-2 kalimat: cara perusahaan menghasilkan uang), story (2 paragraf dipisah baris kosong), key_facts (3-6 fakta, satu per baris, tanpa tanda "-"),
   ticker (kode saham BEI 4 huruf bila tercatat), sector (sektor IDX-IC, salah satu: ${SECTORS.map((s) => s.slug).join(", ")}; isi HANYA bila sumber jelas menyebut sektornya, jika ragu ""), parent (induk usaha), brands (merek milik perusahaan, dipisah koma; jangan mengulang isi products).
Tulis bentuk badan usaha tanpa titik: "PT", bukan "P.T.". Kolom name HANYA nama perusahaan: tanpa kata seperti "Emiten", "Profil", "Perusahaan", atau huruf lepas di depannya.
Jawab HANYA dengan JSON berisi kolom-kolom di atas.`;

/** Lengkapi kolom kosong dari pembuka artikel Wikipedia perusahaan itu sendiri (tertulis di sumber, bukan tebakan AI). */
export function fillFromLead(v, src) {
  if (!src || !/^https:\/\/[a-z]+\.wikipedia\.org\/wiki\//.test(src.url || "")) return v;
  const lead = String(src.text || "").slice(0, 1500), first = (/^[\s\S]*?[a-z0-9)]\.(?=\s+[A-Z]|$)/.exec(lead.replace(/^Kode saham[^\n]*\n/, "").replace(/\b(PT|Tbk|Ir|Dr)\./g, "$1")) || [lead.slice(0, 400)])[0];
  const NAME = "[A-Z][\\p{L}'’-]+(?:\\s+[A-Z][\\p{L}'’-]+){0,3}";
  if (!v.headquarters) { const m = new RegExp(`(?:[Bb]erkantor pusat|[Bb]erpusat|[Bb]ermarkas) di (${NAME}(?:, ${NAME})?)`, "u").exec(lead); if (m) v.headquarters = m[1]; }
  if (!v.founder) { const m = new RegExp(`didirikan(?: pada[^.,]{0,40})? oleh (${NAME})`, "u").exec(first) || new RegExp(`Perusahaan ini didirikan(?: pada[^.,]{0,40})? oleh (${NAME})`, "u").exec(lead); if (m && !/^(PT|Pemerintah|Keluarga)\b/.test(m[1])) v.founder = m[1]; }
  // BUMN hanya bila kalimat pertama menyebutnya langsung tentang perusahaan ini (bukan "anak usaha BUMN").
  if (!v.ownership && (/\(Persero\)/.test(first.slice(0, 160)) || /(adalah|merupakan)\s+(sebuah\s+)?(badan usaha milik negara|BUMN|perusahaan milik negara)/i.test(first))) v.ownership = "bumn";
  return v;
}

/**
 * Agen Periset: baca tautan sumber → draft profil perusahaan.
 * @param cols kolom companies yang ada di database (lihat writableCols di worker.js)
 */
export async function researchCompany(env, { name, urls, preread = [] }, cols) {
  const want = cleanText(name, 120);
  if (!want) throw Object.assign(new Error("Nama perusahaan wajib diisi"), { status: 400 });
  const list = [...new Set((Array.isArray(urls) ? urls : String(urls || "").split(/\s+/)).map((x) => cleanText(x, 500)).filter(Boolean))];
  if (!list.length && !preread.length) throw Object.assign(new Error("Isi minimal satu tautan sumber (https)"), { status: 400 });
  if (list.length > MAX_URLS) throw Object.assign(new Error(`Maksimal ${MAX_URLS} tautan sumber`), { status: 400 });

  const read = [...preread], failed = [];
  for (const url of list.filter((u) => !read.some((r) => r.url === u))) {
    try { read.push(await readSource(url)); } catch (e) { failed.push({ url, error: String(e && e.message || e).slice(0, 160) }); }
  }
  if (!read.length) throw Object.assign(new Error(`Tidak ada sumber yang bisa dibaca: ${failed.map((f) => `${f.url} (${f.error})`).join("; ")}`), { status: 422, failed });

  const material = read.map((s, i) => `SUMBER ${i + 1}: ${s.title} — ${s.url}\n${s.text}`).join("\n\n---\n\n");
  const str = { type: "string" };
  const schema = { type: "object", properties: Object.fromEntries(PROFILE_FIELDS.map((k) => [k, str])), required: ["name", "category", "description"] };
  const j = await askJson(env, RESEARCH_SYSTEM, `Perusahaan yang diteliti: ${want}\n\n${material}`, { max: 2400, temperature: 0.2, schema });

  const v = {};
  for (const k of PROFILE_FIELDS) v[k] = typeof j[k] === "string" || typeof j[k] === "number" ? fixBrand(String(j[k])).trim() : Array.isArray(j[k]) ? j[k].join(k === "key_facts" ? "\n" : ", ") : "";
  const legal = (x) => String(x || "").replace(/\bP\.\s?T\.?(?=\s)/g, "PT").replace(/\bTbk\./g, "Tbk").replace(/\s+/g, " ").trim()
    .replace(/^[^\p{L}\p{N}]+/u, "").replace(/[\s:;,\-–—]+$/u, "").trim();
  // Nama yang diminta (antrean/form) diutamakan; AI kadang menambah kata ("Eksisting PT …").
  const asked = legal(want), got = cleanName(legal(v.name), asked);
  v.name = /^PT\s|\bTbk$/.test(asked) || !got || !tokens(got).some((t) => tokens(asked).includes(t)) ? asked : got;
  // "Tbk" di nama yang diminta hanya dipertahankan bila sumber memang menyebut perusahaan ini tercatat di bursa.
  const all = read.map((x) => x.text).join("\n");
  if (/\bTbk$/.test(v.name) && !/\bTbk\b|Bursa Efek|\bIDX\b|Indonesia Stock Exchange/i.test(all)) v.name = v.name.replace(/\s+Tbk$/, "");
  v.parent = legal(v.parent);
  // Kolom pendek kadang diawali sisa label (": Sudono Salim") → buang tanda baca di awal/akhir.
  for (const k of ["founder", "country", "founded_city", "headquarters", "category"]) v[k] = String(v[k] || "").replace(/^[^\p{L}\p{N}]+/u, "").replace(/[\s:;,\-–—]+$/u, "").trim();
  if (v.description) v.description = v.description[0].toUpperCase() + v.description.slice(1);
  if (v.brands && v.products && v.brands.toLowerCase() === v.products.toLowerCase()) v.products = "";
  v.ticker = /^[A-Z]{4}$/.test(v.ticker.toUpperCase().replace(/\.JK$/, "")) ? v.ticker.toUpperCase().replace(/\.JK$/, "") : "";
  // Kode saham hanya dipakai bila tertulis di sumber (AI kadang menebak kode milik emiten lain).
  if (v.ticker && !new RegExp(`\\b${v.ticker}\\b`).test(read.map((x) => x.text).join("\n"))) v.ticker = "";
  v.sector = SECTORS.some((s) => s.slug === v.sector.toLowerCase()) ? v.sector.toLowerCase() : "";
  v.website = /^https:\/\//.test(v.website) ? v.website : "";
  v.year = /^\d{4}$/.test(v.year) ? v.year : "";
  fillFromLead(v, read[0]);
  v.category = tidyCategory(v.category, ((await env.DB.prepare("SELECT category, COUNT(*) AS n FROM companies WHERE COALESCE(category,'')<>'' GROUP BY category ORDER BY n DESC, category").all()).results || []).map((r) => r.category));
  // Tahun kosong padahal ringkasan/kisah menyebut "didirikan pada (tanggal) YYYY" → pakai tahun itu (sudah dari sumber).
  if (!v.year) { const m = `${v.description}\n${v.story}`.match(/didirikan(?:\s+pada)?(?:\s+(?:tahun|tanggal))?(?:\s+\d{1,2}\s+\p{L}+)?\s+(1[89]\d\d|20[0-2]\d)\b/iu); if (m) v.year = m[1]; }
  // Fakta kunci minimal 3: lengkapi dari kolom yang sudah diambil dari sumber (tanpa klaim baru).
  const facts = v.key_facts.split("\n").map((x) => x.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean);
  const has = (re) => facts.some((f) => re.test(f));
  const extra = [
    v.year && !has(new RegExp(v.year)) && `Didirikan pada ${v.year}${v.founded_city ? ` di ${v.founded_city}` : ""}.`,
    v.ticker && !has(new RegExp(v.ticker)) && `Tercatat di Bursa Efek Indonesia dengan kode saham ${v.ticker}.`,
    v.headquarters && !has(/kantor pusat|berpusat/i) && `Berkantor pusat di ${v.headquarters}.`,
    v.parent && !has(new RegExp(v.parent.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")) && `Bagian dari kelompok usaha ${v.parent}.`,
  ].filter(Boolean);
  while (facts.length < 3 && extra.length) facts.push(extra.shift());
  v.key_facts = facts.slice(0, 6).join("\n");
  // Ringkasan terlalu pendek → tambah kalimat pertama kisah (sudah dari sumber, tanpa klaim baru).
  if (v.description.length < 100 && v.story) {
    const first = (v.story.split(/\n\s*\n/)[0].match(/[^.!?]+[.!?]/) || [""])[0].trim();
    if (first && !v.description.includes(first)) v.description = `${v.description.replace(/\s*$/, "")}${/[.!?]$/.test(v.description) ? "" : "."} ${first}`.trim();
  }
  if (!v.category) v.category = "Lainnya";
  if (!v.description) throw Object.assign(new Error("Sumber tidak cukup untuk menulis deskripsi perusahaan; tambahkan tautan lain"), { status: 422, failed });

  const id = slug(v.name) || slug(want);
  const dupe = await env.DB.prepare("SELECT id FROM companies WHERE id=? OR lower(name)=lower(?) LIMIT 1").bind(id, v.name).first();
  if (dupe) throw Object.assign(new Error(`Profil sudah ada (${dupe.id}); tidak ditimpa`), { status: 409 });

  const rec = buildRecord("companies", { ...v, sources: read.map((s) => ({ title: s.title, url: s.url })), status: "draft" }, null);
  if (rec.errors.length) throw Object.assign(new Error(rec.errors[0]), { status: 422 });
  await insertRecord(env, "companies", id, rec, cols);

  const filled = PROFILE_FIELDS.filter((k) => rec.values[k]);
  const check = PROFILE_FIELDS.filter((k) => k !== "name").map((k) => rec.values[k] || "").join("\n");
  const out = { id, name: v.name, sources: read.map((s) => s.url), failed, empty: PROFILE_FIELDS.filter((k) => !filled.includes(k)),
    unverified: unverifiedNumbers(check, read.map((s) => s.text).join("\n")) };
  await logActivity(env, "periset", `Draft profil ${v.name} dari ${read.length} sumber.`, { type: "companies", id }, { unverified: out.unverified });
  return out;
}

const SOCIAL_SYSTEM = `Kamu admin media sosial OnivLa, kanal dokumenter bisnis Indonesia (animasi 3D, tokoh Alvino). Dari BAHAN, buat teks unggahan dalam Bahasa Indonesia yang menarik untuk pelajar dan anak muda.
ATURAN WAJIB:
1. Gunakan HANYA fakta dari BAHAN. Jangan menambah angka, tahun, atau klaim baru. Bukan saran investasi; jangan mengajak membeli saham.
2. Tulis nama kanal persis "OnivLa".
3. yt_title maks 90 huruf, boleh 1 emoji di akhir. yt_description 3-5 paragraf pendek (1-2 kalimat per paragraf, dipisah baris kosong, total maks 700 huruf), diakhiri ajakan follow dan pertanyaan untuk komentar (tanpa hashtag).
4. yt_tags: 10-15 kata kunci pencarian (nama perusahaan, kode saham bila ada, topik, "OnivLa"). Jangan memasukkan nama lembaga/perusahaan lain yang bukan subjek video, dan jangan tag yang hanya berupa angka.
5. hashtags: 6-8 hashtag tanpa spasi. tiktok_caption: maks 300 huruf, santai, tanpa hashtag.
Jawab HANYA dengan JSON: {"yt_title":"","yt_description":"","yt_tags":[],"hashtags":[],"tiktok_caption":""}`;

/** Deskripsi satu blok panjang → paragraf pendek (2 kalimat), agar enak dibaca di YouTube. */
export function paragraphs(text) {
  const t = String(text || "").replace(/\r/g, "").trim();
  if (/\n/.test(t) || t.length < 200) return t.replace(/\n{3,}/g, "\n\n");
  const sentences = t.match(/[^.!?]+[.!?]+["')]*\s*|[^.!?]+$/g) || [t];
  const out = [];
  for (let i = 0; i < sentences.length; i += 2) out.push(sentences.slice(i, i + 2).join("").trim());
  return out.filter(Boolean).join("\n\n");
}

/** Agen Admin sosmed: teks unggahan YouTube + TikTok dari video dan/atau profil perusahaan. Tidak menyimpan apa pun. */
export async function socialCopy(env, { video, company }) {
  let v = null, c = null;
  if (video) { v = await env.DB.prepare("SELECT * FROM videos WHERE id=?").bind(cleanText(video, 120)).first(); if (!v) throw Object.assign(new Error("Video tidak ditemukan"), { status: 404 }); }
  if (company) c = await env.DB.prepare("SELECT * FROM companies WHERE id=?").bind(cleanText(company, 120)).first();
  else if (v && v.company) c = await env.DB.prepare("SELECT * FROM companies WHERE lower(name)=lower(?) LIMIT 1").bind(v.company).first();
  if (!v && !c) throw Object.assign(new Error("Pilih video atau profil perusahaan"), { status: 400 });

  const rows = [
    ["Judul video saat ini", v?.title], ["Deskripsi video saat ini", v?.description],
    ["Perusahaan", c?.name], ["Kode saham", c?.ticker], ["Kategori", c?.category], ["Ringkasan", c?.description],
    ["Tahun berdiri", c?.year], ["Merek", c?.brands], ["Kisah", c?.story], ["Fakta kunci", c?.key_facts],
  ].filter(([, x]) => cleanText(x, 6000));
  const material = rows.map(([k, x]) => `${k}:\n${cleanText(x, 6000)}`).join("\n\n");
  const str = { type: "string" }, arr = { type: "array", items: { type: "string" } };
  const schema = { type: "object", properties: { yt_title: str, yt_description: str, yt_tags: arr, hashtags: arr, tiktok_caption: str }, required: ["yt_title", "yt_description", "yt_tags", "hashtags", "tiktok_caption"] };
  const j = await askJson(env, SOCIAL_SYSTEM, `BAHAN:\n\n${material}`, { max: 2200, temperature: 0.5, schema });

  const list = (x) => (Array.isArray(x) ? x : String(x || "").split(/[,\n]/)).map((t) => cleanText(String(t), 60)).filter(Boolean);
  const ticker = /^[A-Z]{4}$/.test(c?.ticker || "") ? c.ticker : "";
  // Nama perusahaan lain yang ada di database tapi bukan subjek → bukan tag (mis. "Bank Indonesia" di video BCA tetap lolos bila tak ada profilnya, jadi cek juga daftar umum).
  const OTHER = /^(bank indonesia|ojk|bursa efek indonesia|bei|idx)$/i;
  const tagIn = [...(ticker ? [ticker] : []), ...list(j.yt_tags).map((t) => fixBrand(t.replace(/^#/, "")).trim())];
  const tags = []; let len = 0;
  for (const t of tagIn) {
    if (!t || /^\d+$/.test(t) || OTHER.test(t) || tags.some((x) => x.toLowerCase() === t.toLowerCase()) || len + t.length + 1 > 480) continue;
    tags.push(t); len += t.length + 1;
  }
  // Hashtag: tanpa spasi/tanda; buang salah ketik kode saham (mis. #bbc untuk BBCA); pastikan #KODE ada.
  let hashtags = list(j.hashtags).map((t) => "#" + fixBrand(t.replace(/^#+/, "")).replace(/[^\p{L}\p{N}_]/gu, "")).filter((t) => t.length > 2);
  if (ticker) {
    hashtags = hashtags.filter((t) => { const w = t.slice(1).toUpperCase(); return w === ticker || !(ticker.startsWith(w) || w.startsWith(ticker)); });
    if (!hashtags.some((t) => t.slice(1).toUpperCase() === ticker)) hashtags.unshift("#" + ticker);
  }
  hashtags = hashtags.filter((t, i) => hashtags.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i).slice(0, 10);
  const out = {
    yt_title: cleanText(fixBrand(j.yt_title), 100),
    yt_description: cleanText(paragraphs(fixBrand(j.yt_description)), 4500),
    yt_tags: tags.join(","),
    hashtags: hashtags.join(" "),
    tiktok_caption: cleanText(fixBrand(j.tiktok_caption), 400),
  };
  if (!out.yt_title && !out.yt_description) throw Object.assign(new Error("Jawaban AI kosong; coba lagi"), { status: 422 });
  out.unverified = unverifiedNumbers(Object.values(out).join("\n"), material);
  await logActivity(env, "sosmed", `Teks unggahan YouTube & TikTok untuk ${v ? v.title : c.name}.`);
  return out;
}

// ---------- Antrean Periset (otomatis mingguan) ----------
// Admin (atau usulan Perencana) menaruh nama perusahaan di antrean. Periset mencari artikelnya di Wikipedia
// bahasa Indonesia dan situs resmi dari Wikidata (P856), lalu membuat DRAFT profil dari sumber itu.
const QUEUE_KEY = "_system/kantor-queue.json";
const WIKI_UA = "OnivLa-Periset/1.0 (https://onivla-3-0.alvinoyogi99.workers.dev)";
const LEGAL = new Set(["pt", "tbk", "persero", "cv", "perum", "ud", "the", "and", "dan"]);

export async function readQueue(env) {
  try { const o = await env.MEDIA.get(QUEUE_KEY); return o ? JSON.parse(await new Response(o.body).text()) : { items: [] }; } catch { return { items: [] }; }
}
const writeQueue = (env, q) => env.MEDIA.put(QUEUE_KEY, JSON.stringify(q), { httpMetadata: { contentType: "application/json" } });
// nama disamakan tanpa PT/Tbk/Persero dan tanda baca: "PT Allo Bank Indonesia Tbk" = "Allo Bank Indonesia" (cegah riset dobel)
const keyOf = (n) => tokens(cleanText(n, 120)).join(" ") || cleanText(n, 120).toLowerCase().replace(/\s+/g, " ");

export async function queueEdit(env, { name, remove = false }) {
  const n = cleanText(name, 120);
  if (!n) throw Object.assign(new Error("Nama perusahaan wajib diisi"), { status: 400 });
  const q = await readQueue(env);
  q.items = q.items || [];
  const i = q.items.findIndex((x) => keyOf(x.name) === keyOf(n));
  if (remove) { if (i >= 0) q.items.splice(i, 1); }
  else {
    if (await env.DB.prepare("SELECT 1 FROM companies WHERE lower(name)=lower(?) OR id=?").bind(n, slug(n)).first()) throw Object.assign(new Error("Profil perusahaan ini sudah ada"), { status: 409 });
    const same = ((await env.DB.prepare("SELECT name FROM companies").all()).results || []).find((c) => keyOf(c.name) === keyOf(n));
    if (same) throw Object.assign(new Error(`Profil perusahaan ini sudah ada (${same.name})`), { status: 409 });
    if (i >= 0 && q.items[i].status === "antre") throw Object.assign(new Error("Sudah ada di antrean"), { status: 409 });
    if (i >= 0) q.items.splice(i, 1);
    if (q.items.filter((x) => x.status === "antre").length >= 30) throw Object.assign(new Error("Antrean penuh (maks. 30)"), { status: 400 });
    q.items.push({ name: n, status: "antre", added_at: new Date().toISOString() });
  }
  q.items = q.items.slice(-60);
  await writeQueue(env, q);
  return q;
}

export const tokens = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !LEGAL.has(w));

/** Gangguan sementara (dibatasi, server sibuk, waktu habis) ditandai `retry` supaya nama tidak dianggap gagal. */
async function wikiJson(url, headers) {
  let r;
  try { r = await fetch(url, { headers, signal: AbortSignal.timeout(10000) }); }
  catch (e) { throw Object.assign(new Error(`Wikipedia tidak terjangkau (${String(e && e.message || e).slice(0, 80)})`), { retry: true }); }
  if (r.status === 429 || r.status >= 500) throw Object.assign(new Error(`Wikipedia sedang membatasi permintaan (HTTP ${r.status})`), { retry: true });
  if (!r.ok) throw new Error(`Wikipedia menjawab HTTP ${r.status}`);
  return r.json();
}

/** Cari sumber untuk sebuah nama: artikel Wikipedia Indonesia (teks bersih) + situs resmi dari Wikidata.
 *  Artikel hanya dipakai bila memang tentang perusahaan itu (lihat sourceFit); lebih baik gagal daripada salah perusahaan. */
export async function findSources(name) {
  const H = { "user-agent": WIKI_UA, accept: "application/json" };
  const api = "https://id.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*";
  const query = cleanText(name, 120).replace(/^\s*P\.?\s?T\.?\s+/i, "").replace(/\s*\(Persero\)/i, "").replace(/\s+Tbk\.?\s*$/i, "");
  const sr = await wikiJson(`${api}&action=query&list=search&srlimit=5&srsearch=${encodeURIComponent(query)}`, H);
  const titles = rankTitles(name, (sr?.query?.search || []).map((x) => x.title)).slice(0, 4), why = [];
  let best = null;
  for (const t of titles) {
    const pg = await wikiJson(`${api}&action=query&prop=extracts|pageprops&explaintext=1&redirects=1&titles=${encodeURIComponent(t)}`, H);
    const page = pg?.query?.pages?.[0] || {}, text = cleanText(page.extract || "", 9000), title = page.title || t;
    const fit = sourceFit(name, title, text);
    if (!fit.ok) { why.push(fit.reason); continue; }
    if (text.length < 200) { why.push(`artikel "${title}" terlalu pendek`); continue; }
    if (!best || fit.score > best.score) best = { page, text, title, score: fit.score };
    if (best.score >= 2) break; // judulnya persis sama: tidak perlu membuka yang lain
  }
  if (!best) throw new Error(`Tidak ditemukan di Wikipedia Indonesia untuk "${name}"${why.length ? `: ${[...new Set(why)].slice(0, 2).join("; ")}` : ""}`);
  const { page, text } = best;
  const wikiUrl = `https://id.wikipedia.org/wiki/${encodeURIComponent(best.title.replace(/ /g, "_"))}`;
  const pre = [{ url: wikiUrl, title: `${best.title} — Wikipedia bahasa Indonesia`, text: tickerLine(await wikiTicker("id.wikipedia.org", best.title)) + text }];
  const urls = [], notes = [];
  const qid = page.pageprops?.wikibase_item;
  if (qid && /^Q\d+$/.test(qid)) {
    try {
      const wd = await (await fetch(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { headers: H, signal: AbortSignal.timeout(10000) })).json();
      const site = wd?.entities?.[qid]?.claims?.P856?.[0]?.mainsnak?.datavalue?.value;
      if (typeof site === "string" && /^https?:\/\//.test(site)) urls.push(site.replace(/^http:/, "https:"));
      else notes.push("Wikidata tidak mencantumkan situs resmi");
      // Sumber kedua: Wikipedia bahasa Inggris (bila ada), agar profil tidak bergantung pada satu sumber.
      const en = wd?.entities?.[qid]?.sitelinks?.enwiki?.title;
      if (typeof en === "string" && en) {
        try {
          const ej = await (await fetch(`https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&action=query&prop=extracts&explaintext=1&redirects=1&titles=${encodeURIComponent(en)}`, { headers: H, signal: AbortSignal.timeout(10000) })).json();
          const ep = ej?.query?.pages?.[0] || {};
          const et = cleanText(ep.extract || "", 7000);
          if (et.length >= 200) pre.push({ url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(ep.title || en).replace(/ /g, "_"))}`, title: `${ep.title || en} — English Wikipedia`, text: et });
        } catch (e) { notes.push(`Wikipedia bahasa Inggris tidak terbaca (${String(e && e.message || e).slice(0, 80)})`); }
      }
    } catch (e) { notes.push(`Wikidata tidak terbaca (${String(e && e.message || e).slice(0, 80)})`); }
  }
  return { preread: pre, urls, notes, title: best.title };
}

/** Pragos membuka lagi sumber Wikipedia profil dan menyalin kalimat paling menegangkan untuk bahan naskah Bagong. [] bila sumber tidak terbaca atau salah perusahaan. */
export async function scriptMoments(row, max = 6) {
  const out = [];
  for (const s of wikiSources(row).slice(0, 2)) {
    try { const r = await readSource(s.url, 14000); if (!profileFit(row, r.title, r.text).ok) continue;
      for (const m of tenseMoments(r.text, max)) if (!out.includes(m)) out.push(m); } catch { /* sumber sibuk: naskah tetap ditulis dari profil */ }
    if (out.length >= max) break;
  }
  return out.slice(0, max);
}

/** Jalankan antrean: maks. `max` nama per putaran. Hasil selalu draft; gagal dicatat dan tidak diulang otomatis. */
export async function runResearchQueue(env, { max = 1, cols } = {}) {
  const q = await readQueue(env);
  const todo = (q.items || []).filter((x) => x.status === "antre").slice(0, max);
  const done = [];
  for (const it of todo) {
    try {
      const src = await findSources(it.name);
      const r = await researchCompany(env, { name: it.name, urls: src.urls, preread: src.preread }, cols);
      Object.assign(it, { status: "selesai", at: new Date().toISOString(), id: r.id,
        result: `Draft profil ${r.name} dari ${r.sources.length} sumber${r.failed.length ? `; tidak terbaca: ${r.failed.map((f) => f.url).join(", ")}` : ""}${src.notes.length ? `; ${src.notes.join("; ")}` : ""}` });
      done.push({ name: it.name, ok: true, id: r.id });
      // Pemeriksa langsung mengecek draft baru (tidak menunggu putaran per jam).
      if (env.AI) { try { await factCheck(env, "companies", r.id); } catch (e) { console.warn("cek fakta langsung", e && e.message); } }
    } catch (e) {
      const msg = String(e && e.message || e).slice(0, 200);
      // Gangguan sementara: tetap di antrean dan dicoba lagi putaran berikutnya (maks. 3 kali).
      if (e && e.retry && (it.tries || 0) < 2) { it.tries = (it.tries || 0) + 1; it.result = `${msg}; dicoba lagi otomatis`; done.push({ name: it.name, ok: false, error: msg, retry: true }); continue; }
      Object.assign(it, { status: "gagal", at: new Date().toISOString(), result: msg });
      done.push({ name: it.name, ok: false, error: msg });
      await logActivity(env, "periset", `Gagal meriset ${it.name}: ${msg}`);
    }
  }
  if (todo.length) await writeQueue(env, q);
  return done;
}
