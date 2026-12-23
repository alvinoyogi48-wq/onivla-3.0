// Draft artikel otomatis dari video YouTube (Workers AI, binding "AI" di wrangler.toml).
// Prinsip: artikel SELALU dibuat sebagai draft; hanya terbit sendiri lewat growth.js bila lolos semua cek Tedy. Bahan HANYA deskripsi video + profil perusahaan
// yang bersumber, dan setiap angka yang tidak ada di bahan ditandai untuk diperiksa admin.
import { cleanText, slug, readSources } from "./util.js";
import { articleIssues, twinArticle, titleKey } from "./mutu.js";

export const DEFAULT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const RESERVED = new Set(["new"]);

const SYSTEM = `Kamu penulis redaksi OnivLa, media edukasi bisnis Indonesia. Tulis artikel dalam Bahasa Indonesia yang baku namun santai dan mudah dipahami pelajar.
ATURAN WAJIB:
1. Gunakan HANYA fakta yang ada di BAHAN. Jangan menambah tahun, angka, nama orang, peristiwa, atau klaim apa pun yang tidak tertulis di BAHAN.
2. Jika BAHAN tipis, jangan mengarang fakta baru: jelaskan lebih dalam fakta yang ada (artinya bagi pembaca, istilah bisnisnya, pelajarannya) sampai panjangnya cukup.
7. Bedakan merek milik perusahaan dan merek mitra/lisensi; ikuti persis apa yang tertulis di BAHAN.
8. Judul wajib menyebut nama perusahaan dan tidak boleh mengubah atau melebih-lebihkan klaim di BAHAN (mis. "produksi batu bara terbesar kedua" jangan menjadi "penghasil uang terbesar kedua").
9. Jangan mengulang fakta yang sama di bagian lain. Setiap paragraf memberi informasi atau penjelasan baru. Jangan menutup dengan daftar poin yang mengulang isi di atasnya.
10. Hindari kalimat kosong seperti "memainkan peran penting", "terus berinovasi", "dapat menjadi contoh", "telah membuktikan diri". Jelaskan istilah bisnis dengan contoh sehari-hari.
11. Judul harus ditepati isi: jangan menulis "laba", "pendapatan", atau "harga" di judul bila BAHAN tidak memuat angkanya. Paragraf pertama langsung berisi fakta paling menarik, bukan definisi.
3. Bukan saran investasi. Jangan menyarankan membeli atau menjual saham.
4. Tulis nama media persis "OnivLa". Jangan menyebut dirimu AI.
5. Format isi: paragraf dipisah satu baris kosong; subjudul diawali "## "; poin diawali "- ". Tanpa tanda bintang, tanpa tautan.
6. Panjang isi 350-600 kata, 3-5 subjudul.
Jawab HANYA dengan JSON: {"title": "...", "summary": "...", "body": "..."}. title maks 90 huruf tanpa emoji; summary 1-2 kalimat maks 300 huruf.`;

const GENERIC = new Set(["indonesia", "internasional", "international", "resources", "sukses", "makmur", "bank", "group", "grup", "energy", "energi", "central", "persero", "tbk", "the"]);
/** Judul artikel wajib menyebut perusahaannya; bila tidak, nama pendeknya ditaruh di depan ("Alamtri Resources Indonesia: ..."). */
export function titleWithName(title, name) {
  const short = String(name || "").replace(/^\s*P\.?\s?T\.?\s+/i, "").replace(/\s+Tbk\.?\s*$/i, "").replace(/\s*\(Persero\)\s*/i, " ").trim();
  const tok = (x) => String(x).toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length >= 3);
  const key = tok(short).filter((w) => !GENERIC.has(w)), have = new Set(tok(title));
  const all = tok(short), init = all.map((w) => w[0]).join("");
  // singkatan ikut dihitung: BCA (Bank Central Asia), Antam (ANeka TAMbang)
  const abbr = (w) => (all.length >= 2 && w === init) || (all.length >= 2 && w.length >= 4 && w.startsWith(all[0].slice(0, 2)) && w.includes(all[1].slice(0, 3)));
  if (!short || !key.length || key.some((w) => have.has(w)) || [...have].some(abbr)) return title;
  return `${short}: ${title}`;
}
const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
export const MIN_ARTICLE_WORDS = 250;
/** Minta artikel; bila isinya di bawah 250 kata (batas Tedy), minta sekali lagi agar diperpanjang tanpa fakta baru. */
async function askArticle(env, system, material) {
  let j = await askJson(env, system, `BAHAN:\n\n${material}`, { max: 2200, temperature: 0.4, schema: SCHEMA_ARTICLE });
  if (j && j.body && words(j.body) < MIN_ARTICLE_WORDS) {
    const again = await askJson(env, system, `BAHAN:\n\n${material}\n\nDRAFT SEBELUMNYA TERLALU PENDEK (${words(j.body)} kata, minimal 350). Tulis ulang lengkap 350-600 kata dengan 3-5 subjudul. Perdalam penjelasan fakta yang ada; tetap JANGAN menambah fakta, angka, atau nama yang tidak ada di BAHAN.\nDraft sebelumnya: ${JSON.stringify(j)}`, { max: 2600, temperature: 0.5, schema: SCHEMA_ARTICLE }).catch(() => null);
    if (again && again.title && words(again.body) > words(j.body)) j = again;
  }
  // Tedy menahan artikel yang berulang, penuh kalimat pengisi, atau judulnya tidak ditepati → perbaiki dulu sebelum disimpan (maks. 2 kali).
  const nums = (x) => unverifiedNumbers(`${x.title}\n${x.summary || ""}\n${x.body}`, material);
  const faults = (x) => [...articleIssues(x), ...(words(x.body) < MIN_ARTICLE_WORDS ? [`Isi hanya ${words(x.body)} kata.`] : []), ...(nums(x).length ? [`Angka tidak ada di BAHAN: ${nums(x).join(", ")}; hapus.`] : [])];
  for (let i = 0; i < 2 && j && j.title && j.body; i++) {
    const bad = faults(j);
    if (!bad.length) break;
    const again = await askJson(env, system, `BAHAN:\n\n${material}\n\nDRAFT SEBELUMNYA DITOLAK PEMERIKSA:\n- ${bad.join("\n- ")}\nTulis ulang lengkap (350-600 kata, 3-5 subjudul) dan perbaiki semua temuan itu. Tetap JANGAN menambah fakta, angka, atau nama yang tidak ada di BAHAN.\nDraft sebelumnya: ${JSON.stringify(j)}`, { max: 2600, temperature: 0.5, schema: SCHEMA_ARTICLE }).catch(() => null);
    if (again && again.title && again.body && faults(again).length < bad.length) j = again;
  }
  return j;
}
/** Galat khusus: artikel serupa sudah ada (bukan kegagalan AI, jadi tidak perlu dicoba lagi). */
const twinError = (t) => Object.assign(new Error(`Artikel serupa sudah ada: "${t.title}" (${t.id})`), { twin: true, twinId: t.id });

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

/** Escape karakter kendali (baris baru, tab) yang ditulis mentah di dalam string JSON oleh model. */
function escapeRawControls(s) {
  let out = "", inStr = false, esc = false;
  for (const ch of s) {
    if (inStr) {
      if (esc) { esc = false; out += ch; continue; }
      if (ch === "\\") { esc = true; out += ch; continue; }
      if (ch === '"') inStr = false;
      out += ch === "\n" ? "\\n" : ch === "\r" ? "" : ch === "\t" ? "\\t" : ch;
    } else { if (ch === '"') inStr = true; out += ch; }
  }
  return out;
}
/** Ambil objek JSON pertama dari jawaban model (toleran terhadap teks/kode pembungkus dan baris baru mentah). */
export function parseModelJson(out) {
  if (out && typeof out === "object") return out.response !== undefined ? parseModelJson(out.response) : Object.keys(out).length ? out : null;
  const s = String(out || "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0) return null;
  const tries = b > a ? [s.slice(a, b + 1), escapeRawControls(s.slice(a, b + 1))] : [];
  tries.push(closeTruncated(escapeRawControls(s.slice(a))));
  for (const t of tries) { try { const j = JSON.parse(t); if (j && typeof j === "object") return j; } catch { /* coba berikutnya */ } }
  return null;
}

/** Tutup JSON yang terpotong di tengah (batas token): tutup string, buang koma/kunci gantung, tutup kurung. */
function closeTruncated(s) {
  const stack = []; let inStr = false, esc = false;
  for (const ch of s) {
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true; else if (ch === "{" || ch === "[") stack.push(ch); else if (ch === "}" || ch === "]") stack.pop();
  }
  let out = s.replace(/\\$/, "");
  if (inStr) out += '"';
  out = out.replace(/,\s*$/, "").replace(/,\s*"[^"]*"\s*:?\s*$/, "").replace(/:\s*$/, ': ""');
  while (stack.length) out += stack.pop() === "{" ? "}" : "]";
  return out;
}

/**
 * Panggil Workers AI dan kembalikan objek JSON. Mode JSON (response_format) dicoba dulu bila skema diberikan;
 * bila model/akun tidak mendukung atau hasilnya tak terbaca, ulangi tanpa mode JSON.
 */
export async function askJson(env, system, user, { max = 1800, temperature = 0.4, schema = null } = {}) {
  if (!env.AI || typeof env.AI.run !== "function") throw new Error("Workers AI belum aktif (binding AI di wrangler.toml)");
  const model = env.AI_MODEL || DEFAULT_MODEL;
  const base = { messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: max, temperature };
  const pick = (res) => (res && typeof res === "object" && "response" in res ? res.response : res && res.result ? res.result.response : res);
  let raw = null, j = null;
  if (schema) {
    try { raw = pick(await env.AI.run(model, { ...base, response_format: { type: "json_schema", json_schema: schema } })); j = parseModelJson(raw); }
    catch (e) { console.warn("Workers AI mode JSON gagal, mencoba biasa:", e && e.message); }
  }
  if (!j) { raw = pick(await env.AI.run(model, base)); j = parseModelJson(raw); }
  if (!j) {
    const t = (typeof raw === "string" ? raw : JSON.stringify(raw ?? null)).replace(/\s+/g, " ");
    throw new Error(`Jawaban AI tidak dapat dibaca; coba lagi. (${t.length} huruf) Awal jawaban: ${t.slice(0, 120)} … Akhir: ${t.slice(-80)}`);
  }
  return j;
}
const str = { type: "string" };
export const SCHEMA_ARTICLE = { type: "object", properties: { title: str, summary: str, body: str }, required: ["title", "summary", "body"] };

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
export async function draftArticle(env, videoId, { allowTwin = false } = {}) {
  if (!env.AI || typeof env.AI.run !== "function") throw new Error("Workers AI belum aktif (binding AI di wrangler.toml)");
  const video = await env.DB.prepare("SELECT * FROM videos WHERE id=?").bind(videoId).first();
  if (!video) throw new Error("Video tidak ditemukan");
  if (!video.company) throw new Error("Video belum tertaut ke profil perusahaan (artikel wajib bersumber)");
  const company = await env.DB.prepare("SELECT * FROM companies WHERE lower(name)=lower(?) LIMIT 1").bind(video.company).first();
  if (!company) throw new Error(`Profil "${video.company}" tidak ditemukan`);
  const sources = readSources(company.sources);
  if (!sources.length) throw new Error(`Profil ${company.name} belum punya sumber`);

  // Video unggahan ulang (judul sama) tidak dibuatkan artikel kedua.
  const others = (await env.DB.prepare("SELECT id, title, url FROM videos WHERE id!=? AND lower(company)=lower(?)").bind(videoId, video.company).all()).results || [];
  const sib = others.filter((v) => titleKey(v.title) === titleKey(video.title));
  for (const v of [video, ...sib]) {
    const old = await env.DB.prepare("SELECT id, title FROM insights WHERE status!='archived' AND instr(sources, ?) > 0 LIMIT 1").bind(v.url || "-").first();
    if (old && !allowTwin) throw twinError(old);
  }

  const material = buildMaterial(video, company);
  const j = await askArticle(env, SYSTEM, material);
  if (!j.title || !j.body) throw new Error("Jawaban AI tidak lengkap (judul/isi kosong); coba lagi");

  const title = cleanText(titleWithName(fixBrand(j.title).replace(/[\p{Extended_Pictographic}️]/gu, "").replace(/\s+/g, " "), company.name), 180);
  const body = cleanText(tidyBody(j.body), 20000);
  const summary = cleanText(fixBrand(j.summary || ""), 400);
  if (body.length < 300) throw new Error("Draft AI terlalu pendek; lengkapi deskripsi video lalu coba lagi");
  const twin = await twinArticle(env, { title, body, company: company.name });
  if (twin && !allowTwin) throw twinError(twin); // admin boleh meminta artikel kedua; Tedy tetap menandainya kembar

  const base = slug(title) || slug(video.title) || "artikel";
  let id = RESERVED.has(base) ? base + "-artikel" : base;
  for (let n = 2; await env.DB.prepare("SELECT 1 FROM insights WHERE id=?").bind(id).first(); n++) id = `${base}-${n}`;
  const allSources = [...sources, { title: `Video OnivLa: ${cleanText(video.title, 120)}`, url: video.url }].filter((s) => /^https:\/\//.test(s.url || ""));
  await env.DB.prepare("INSERT INTO insights (id, title, summary, body, category, company, cover_url, source, sources, published_at, status) VALUES (?,?,?,?,?,?,?,?,?,?, 'draft')")
    .bind(id, title, summary, body, cleanText(company.category || video.category, 80), company.name, "", "", JSON.stringify(allSources), "").run();
  return { id, title, video: video.id, unverified: unverifiedNumbers(`${title}\n${summary}\n${body}`, material) };
}

/** Draft artikel dari profil perusahaan yang SUDAH TERBIT (Bagong, otomatis harian). Bahan hanya profil bersumber. */
export async function draftCompanyArticle(env, companyId) {
  if (!env.AI || typeof env.AI.run !== "function") throw new Error("Workers AI belum aktif (binding AI di wrangler.toml)");
  const company = await env.DB.prepare("SELECT * FROM companies WHERE id=? AND status='published'").bind(companyId).first();
  if (!company) throw new Error("Profil terbit tidak ditemukan");
  const sources = readSources(company.sources).filter((s) => /^https:\/\//.test(s.url || ""));
  if (!sources.length) throw new Error(`Profil ${company.name} belum punya sumber`);
  const material = buildMaterial({}, company);
  if (material.length < 400) throw new Error(`Profil ${company.name} terlalu tipis untuk artikel`);
  const j = await askArticle(env, SYSTEM + "\nSudut artikel: jelaskan bagaimana perusahaan ini menghasilkan uang dan apa yang bisa dipelajari pelajar dari perjalanannya. Judul dalam Bahasa Indonesia.", material);
  if (!j.title || !j.body) throw new Error("Jawaban AI tidak lengkap (judul/isi kosong)");
  const title = cleanText(titleWithName(fixBrand(j.title).replace(/[\p{Extended_Pictographic}️]/gu, "").replace(/\s+/g, " "), company.name), 180);
  const body = cleanText(tidyBody(j.body), 20000);
  const summary = cleanText(fixBrand(j.summary || ""), 400);
  if (body.length < 300) throw new Error("Draft AI terlalu pendek");
  const twin = await twinArticle(env, { title, body, company: company.name });
  if (twin) throw twinError(twin);
  const base = slug(title) || slug(company.name) || "artikel";
  let id = RESERVED.has(base) ? base + "-artikel" : base;
  for (let n = 2; await env.DB.prepare("SELECT 1 FROM insights WHERE id=?").bind(id).first(); n++) id = `${base}-${n}`;
  await env.DB.prepare("INSERT INTO insights (id, title, summary, body, category, company, cover_url, source, sources, published_at, status) VALUES (?,?,?,?,?,?,?,?,?,?, 'draft')")
    .bind(id, title, summary, body, cleanText(company.category, 80), company.name, "", "", JSON.stringify(sources), "").run();
  return { id, title, company: company.name, unverified: unverifiedNumbers(`${title}\n${summary}\n${body}`, material) };
}
