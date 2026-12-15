// Redaksi AI (Workers AI): agen Periset dan Admin sosmed.
// - Periset: membaca HANYA tautan yang diberikan admin, lalu membuat DRAFT profil perusahaan bersumber.
// - Admin sosmed: menyusun judul/deskripsi/tag YouTube, hashtag, dan caption TikTok dari data yang sudah ada.
// Tidak ada yang terbit otomatis; angka yang tidak ada di sumber ditandai.
import { cleanText, slug } from "./util.js";
import { SECTORS } from "./sectors.js";
import { buildRecord, insertRecord } from "./content.js";
import { askJson, unverifiedNumbers } from "./article.js";
import { logActivity } from "./kantor.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MAX_URLS = 3, PER_SOURCE = 6000;
const fixBrand = (s) => String(s || "").replace(/\bonivla\b/gi, "OnivLa");

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) => String(s).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

/** Teks bacaan dari HTML: tanpa skrip/gaya/navigasi, spasi dirapikan. */
export function htmlToText(html) {
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || "").replace(/\s+/g, " ").trim();
  const text = decode(String(html)
    .replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(nav|header|footer)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " "))
    .replace(/[ \t\f\v ]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{2,}/g, "\n").trim();
  return { title, text };
}

/** Ambil satu sumber (https saja). Mengembalikan {url, title, text} atau melempar galat yang mudah dipahami. */
async function readSource(url) {
  let u;
  try { u = new URL(url); } catch { throw new Error("bukan URL"); }
  if (u.protocol !== "https:") throw new Error("wajib https");
  const r = await fetch(u.href, { headers: { "user-agent": UA, "accept-language": "id,en;q=0.8", accept: "text/html,*/*;q=0.5" }, redirect: "follow", signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`situs menjawab HTTP ${r.status}`);
  const type = r.headers.get("content-type") || "";
  if (!/html|text\/plain/i.test(type)) throw new Error(`bukan halaman teks (${type.split(";")[0] || "?"})`);
  const { title, text } = htmlToText((await r.text()).slice(0, 600000));
  if (text.length < 200) throw new Error("isi halaman terlalu sedikit (mungkin diblokir atau butuh JavaScript)");
  return { url: u.href, title: cleanText(title, 140) || u.hostname, text: text.slice(0, PER_SOURCE) };
}

const PROFILE_FIELDS = ["name", "category", "description", "year", "founder", "country", "founded_city", "headquarters", "website", "products",
  "business_model", "story", "key_facts", "ticker", "sector", "parent", "brands"];

const RESEARCH_SYSTEM = `Kamu periset redaksi OnivLa, ensiklopedia perusahaan Indonesia. Dari SUMBER yang diberikan, isi profil perusahaan dalam Bahasa Indonesia.
ATURAN WAJIB:
1. Gunakan HANYA informasi yang tertulis di SUMBER. Jangan memakai pengetahuanmu sendiri. Jika tidak ada di SUMBER, isi "" (string kosong).
2. Jangan mengarang angka, tahun, nama orang, atau klaim. Bukan saran investasi.
3. Kolom: name (nama resmi lengkap, mis. "PT ... Tbk"), category (industri singkat, mis. "Perbankan"), description (1-2 kalimat ringkas),
   year (tahun berdiri, 4 digit), founder, country, founded_city, headquarters, website (URL https situs resmi), products (dipisah koma),
   business_model (1-2 kalimat: cara perusahaan menghasilkan uang), story (2 paragraf dipisah baris kosong), key_facts (3-6 fakta, satu per baris, tanpa tanda "-"),
   ticker (kode saham BEI 4 huruf bila tercatat), sector (salah satu: ${SECTORS.map((s) => s.slug).join(", ")}), parent (induk usaha), brands (merek, dipisah koma).
Jawab HANYA dengan JSON berisi kolom-kolom di atas.`;

/**
 * Agen Periset: baca tautan sumber → draft profil perusahaan.
 * @param cols kolom companies yang ada di database (lihat writableCols di worker.js)
 */
export async function researchCompany(env, { name, urls }, cols) {
  const want = cleanText(name, 120);
  if (!want) throw Object.assign(new Error("Nama perusahaan wajib diisi"), { status: 400 });
  const list = [...new Set((Array.isArray(urls) ? urls : String(urls || "").split(/\s+/)).map((x) => cleanText(x, 500)).filter(Boolean))];
  if (!list.length) throw Object.assign(new Error("Isi minimal satu tautan sumber (https)"), { status: 400 });
  if (list.length > MAX_URLS) throw Object.assign(new Error(`Maksimal ${MAX_URLS} tautan sumber`), { status: 400 });

  const read = [], failed = [];
  for (const url of list) {
    try { read.push(await readSource(url)); } catch (e) { failed.push({ url, error: String(e && e.message || e).slice(0, 160) }); }
  }
  if (!read.length) throw Object.assign(new Error(`Tidak ada sumber yang bisa dibaca: ${failed.map((f) => `${f.url} (${f.error})`).join("; ")}`), { status: 422, failed });

  const material = read.map((s, i) => `SUMBER ${i + 1}: ${s.title} — ${s.url}\n${s.text}`).join("\n\n---\n\n");
  const str = { type: "string" };
  const schema = { type: "object", properties: Object.fromEntries(PROFILE_FIELDS.map((k) => [k, str])), required: ["name", "category", "description"] };
  const j = await askJson(env, RESEARCH_SYSTEM, `Perusahaan yang diteliti: ${want}\n\n${material}`, { max: 2400, temperature: 0.2, schema });

  const v = {};
  for (const k of PROFILE_FIELDS) v[k] = typeof j[k] === "string" || typeof j[k] === "number" ? fixBrand(String(j[k])).trim() : Array.isArray(j[k]) ? j[k].join(k === "key_facts" ? "\n" : ", ") : "";
  v.name = v.name || want;
  v.key_facts = v.key_facts.split("\n").map((x) => x.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean).join("\n");
  v.ticker = /^[A-Z]{4}$/.test(v.ticker.toUpperCase().replace(/\.JK$/, "")) ? v.ticker.toUpperCase().replace(/\.JK$/, "") : "";
  v.sector = SECTORS.some((s) => s.slug === v.sector.toLowerCase()) ? v.sector.toLowerCase() : "";
  v.website = /^https:\/\//.test(v.website) ? v.website : "";
  v.year = /^\d{4}$/.test(v.year) ? v.year : "";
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
