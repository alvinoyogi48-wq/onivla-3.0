// Draft artikel otomatis dari video YouTube (Workers AI, binding "AI" di wrangler.toml).
// Prinsip: SELALU draft (tidak pernah terbit sendiri), bahan HANYA deskripsi video + profil perusahaan
// yang bersumber, dan setiap angka yang tidak ada di bahan ditandai untuk diperiksa admin.
import { cleanText, slug, readSources } from "./util.js";

export const DEFAULT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const RESERVED = new Set(["new"]);

const SYSTEM = `Kamu penulis redaksi OnivLa, media edukasi bisnis Indonesia. Tulis artikel dalam Bahasa Indonesia yang baku namun santai dan mudah dipahami pelajar.
ATURAN WAJIB:
1. Gunakan HANYA fakta yang ada di BAHAN. Jangan menambah tahun, angka, nama orang, peristiwa, atau klaim apa pun yang tidak tertulis di BAHAN.
2. Jika BAHAN tidak cukup untuk suatu bagian, lewati bagian itu. Lebih baik pendek daripada mengarang.
3. Bukan saran investasi. Jangan menyarankan membeli atau menjual saham.
4. Tulis nama media persis "OnivLa". Jangan menyebut dirimu AI.
5. Format isi: paragraf dipisah satu baris kosong; subjudul diawali "## "; poin diawali "- ". Tanpa tanda bintang, tanpa tautan.
6. Panjang isi 350-600 kata, 3-5 subjudul.
Jawab HANYA dengan JSON: {"title": "...", "summary": "...", "body": "..."}. title maks 90 huruf tanpa emoji; summary 1-2 kalimat maks 300 huruf.`;

/** Bahan untuk AI: deskripsi video + profil perusahaan (hanya kolom berisi). */
export function buildMaterial(video, company) {
  const c = company || {};
  const rows = [
    ["Judul video", video.title], ["Deskripsi video (ditulis kreator)", video.description],
    ["Nama perusahaan", c.name], ["Kategori", c.category], ["Ringkasan perusahaan", c.description],
    ["Tahun berdiri", c.year], ["Pendiri", c.founder], ["Kantor pusat", c.headquarters], ["Kode saham", c.ticker],
    ["Induk usaha", c.parent], ["Merek", c.brands], ["Produk/layanan", c.products], ["Model bisnis", c.business_model],
    ["Kisah perusahaan", c.story], ["Fakta kunci", c.key_facts],
  ];
  return rows.filter(([, v]) => cleanText(v, 9000)).map(([k, v]) => `${k}:\n${cleanText(v, 9000)}`).join("\n\n");
}

/** Ambil objek JSON pertama dari jawaban model (toleran terhadap teks/kode pembungkus). */
export function parseModelJson(out) {
  if (out && typeof out === "object" && out.title) return out;
  const s = String(out || "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

const fixBrand = (s) => String(s || "").replace(/\bonivla\b/gi, "OnivLa");
const tidyBody = (s) => fixBrand(s).replace(/\r/g, "").replace(/\*\*/g, "").replace(/^#{1,6}\s*/gm, (m) => (m.trim() ? "## " : m)).replace(/\n{3,}/g, "\n\n").trim();

/** Angka di teks hasil yang TIDAK muncul di bahan (mis. tahun karangan). */
export function unverifiedNumbers(text, material) {
  const norm = (x) => x.replace(/[.,](?=\d{3}\b)/g, "").replace(",", ".");
  const have = new Set((String(material).match(/\d[\d.,]*\d|\d/g) || []).map(norm));
  const out = [];
  for (const raw of String(text).match(/\d[\d.,]*\d|\d{2,}/g) || []) {
    const n = norm(raw);
    if (!have.has(n) && !out.includes(raw)) out.push(raw);
  }
  return out;
}

/** Buat draft artikel untuk satu video. Mengembalikan {id, title, unverified} atau melempar galat. */
export async function draftArticle(env, videoId) {
  if (!env.AI || typeof env.AI.run !== "function") throw new Error("Workers AI belum aktif (binding AI di wrangler.toml)");
  const video = await env.DB.prepare("SELECT * FROM videos WHERE id=?").bind(videoId).first();
  if (!video) throw new Error("Video tidak ditemukan");
  if (!video.company) throw new Error("Video belum tertaut ke profil perusahaan (artikel wajib bersumber)");
  const company = await env.DB.prepare("SELECT * FROM companies WHERE lower(name)=lower(?) LIMIT 1").bind(video.company).first();
  if (!company) throw new Error(`Profil "${video.company}" tidak ditemukan`);
  const sources = readSources(company.sources);
  if (!sources.length) throw new Error(`Profil ${company.name} belum punya sumber`);

  const material = buildMaterial(video, company);
  const res = await env.AI.run(env.AI_MODEL || DEFAULT_MODEL, {
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: `BAHAN:\n\n${material}` }],
    max_tokens: 1800, temperature: 0.4,
  });
  const j = parseModelJson(res && (res.response ?? res.result?.response ?? res));
  if (!j || !j.title || !j.body) throw new Error("Jawaban AI tidak dapat dibaca; coba lagi");

  const title = cleanText(fixBrand(j.title).replace(/[\p{Extended_Pictographic}️]/gu, "").replace(/\s+/g, " "), 180);
  const body = cleanText(tidyBody(j.body), 20000);
  const summary = cleanText(fixBrand(j.summary || ""), 400);
  if (body.length < 300) throw new Error("Draft AI terlalu pendek; lengkapi deskripsi video lalu coba lagi");

  const base = slug(title) || slug(video.title) || "artikel";
  let id = RESERVED.has(base) ? base + "-artikel" : base;
  for (let n = 2; await env.DB.prepare("SELECT 1 FROM insights WHERE id=?").bind(id).first(); n++) id = `${base}-${n}`;
  const allSources = [...sources, { title: `Video OnivLa: ${cleanText(video.title, 120)}`, url: video.url }].filter((s) => /^https:\/\//.test(s.url || ""));
  await env.DB.prepare("INSERT INTO insights (id, title, summary, body, category, company, cover_url, source, sources, published_at, status) VALUES (?,?,?,?,?,?,?,?,?,?, 'draft')")
    .bind(id, title, summary, body, cleanText(company.category || video.category, 80), company.name, "", "", JSON.stringify(allSources), "").run();
  return { id, title, video: video.id, unverified: unverifiedNumbers(`${title}\n${summary}\n${body}`, material) };
}
