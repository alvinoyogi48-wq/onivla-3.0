// Aturan mutu bersama untuk kelima karyawan Kantor OnivLa (tanpa AI, tanpa jaringan: hasilnya selalu sama dan bisa diuji).
// - Pragos: memastikan artikel sumber memang tentang perusahaan yang diminta.
// - Tedy: sumber salah subjek, "Tbk" tanpa kode saham, janji judul, isi berulang, konten kembar.
// - Bagong & Petrok: tidak membuat konten kembar. Giman: hanya nama perusahaan yang masuk antrean.
import { readSources } from "./util.js";

/** Naik setiap aturan Tedy bertambah: hasil cek versi lama dianggap perlu dicek ulang. */
export const RULES_V = 2;

const LEGAL = new Set(["pt", "tbk", "persero", "cv", "perum", "ud", "the", "and", "dan", "of", "perusahaan", "company"]);
// Kata yang dipakai ribuan perusahaan: kecocokan pada kata ini saja TIDAK membuktikan apa pun.
const COMMON = new Set(["indonesia", "nusantara", "internasional", "international", "group", "grup", "corp", "corporation", "holding", "holdings",
  "bank", "industri", "industries", "resources", "sukses", "makmur", "jaya", "abadi", "sejahtera", "energi", "energy", "central", "asia", "tbk", "inc", "ltd"]);
const NUM = { satu: "1", dua: "2", tiga: "3", empat: "4", lima: "5", ii: "2", iii: "3" };

/** Kata-kata nama (tanpa PT/Tbk/Persero); "Dua" = "2". */
export const nameWords = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/)
  .filter((w) => w && !LEGAL.has(w)).map((w) => NUM[w] || w);
export const isCommon = (w) => COMMON.has(String(w).toLowerCase());
const same = (a, b) => a.length === b.length && a.every((w, i) => w === b[i]);
/** Kata pembeda; bila semua katanya umum ("Bank Central Asia"), semua kata dipakai. */
const distinct = (w) => { const d = w.filter((x) => !COMMON.has(x)); return d.length ? d : w; };

const LEAD = 700;
const COMPANY = /perusahaan|badan usaha|badan pengelola|lembaga pengelola|anak usaha|\bBUMN\b|konglomerat|kelompok usaha|\bbank\b|emiten|holding|induk usaha|maskapai|waralaba|ritel|pengembang|penyedia|produsen|merek|operator|jaringan|perseroan|company|conglomerate|corporation|enterprise|airline|manufacturer|retailer|brand|chain|developer|\bPT\b/i;
const NOT_COMPANY = /\b(adalah|merupakan)\s+(sebuah\s+|salah satu\s+|suatu\s+)?(kawasan|kelurahan|kecamatan|kabupaten|kota|desa|pulau|perumahan|permukiman|stasiun|jalan|film|lagu|album|seorang)\b|\(lahir\b|\bis an? (area|district|neighbou?rhood|city|town|village|film|song|Indonesian (businessman|politician|entrepreneur))\b|dapat merujuk|may refer to|bisa mengacu/i;

/**
 * Apakah artikel (judul + isi) memang tentang perusahaan `name`? Mengembalikan {ok, score, reason}.
 * Subjek = judul artikel, atau bagian kalimat pertama sebelum "adalah/merupakan/is" (memuat nama resmi dan singkatannya).
 * Nama yang hanya disebut di tengah isi (mis. sebagai pemegang saham) tidak dihitung.
 */
export function sourceFit(name, title, text) {
  const want = nameWords(name), t = nameWords(String(title || "").split(/\s+—\s+/)[0]);
  const body = String(text || "").replace(/^Kode saham di Bursa Efek Indonesia[^\n]*\n/, "").trim(), lead = body.slice(0, LEAD);
  if (!want.length) return { ok: false, score: 0, reason: "nama kosong" };
  if (NOT_COMPANY.test(lead.slice(0, 350))) return { ok: false, score: 0, reason: `"${title}" bukan artikel perusahaan` };
  if (!COMPANY.test(lead)) return { ok: false, score: 0, reason: `"${title}" tidak menjelaskan sebuah perusahaan` };
  const need = distinct(want), subject = nameWords(((/^[\s\S]*?(?=\s(?:adalah|merupakan|ialah|is|was)\s)/i.exec(lead) || [lead.slice(0, 160)])[0]).replace(/[()]/g, " "));
  const inTitle = need.every((w) => t.includes(w)), inSubject = need.every((w) => subject.includes(w));
  if (!inTitle && !inSubject) return { ok: false, score: 0, reason: `"${title}" bukan tentang ${name}` };
  // "Unilever Indonesia" tidak boleh diisi dari artikel Unilever pusat: kata "Indonesia" wajib ada di pembuka artikel.
  if (want.includes("indonesia") && !t.includes("indonesia") && !/indonesia/i.test(lead)) return { ok: false, score: 0, reason: `"${title}" bukan perusahaan di Indonesia` };
  // Judul dengan kata pembeda lain = perusahaan lain segrup (Astra vs Astra Agro Lestari).
  const extra = distinct(t).filter((w) => !COMMON.has(w) && !want.includes(w));
  if (inTitle && !inSubject && extra.length >= need.length) return { ok: false, score: 0, reason: `"${title}" perusahaan lain yang namanya mirip` };
  if (inTitle && extra.length && /\b(group|grup)\b/i.test(name)) return { ok: false, score: 0, reason: `"${title}" anak usaha, bukan ${name}` };
  // Nama resmi lengkap ("PT Indofood Sukses Makmur Tbk") tidak boleh diisi dari artikel yang judulnya punya kata pembeda tambahan ("Indofood CBP").
  if (inTitle && extra.length && /^\s*PT\b|\bTbk\.?\s*$/i.test(name)) return { ok: false, score: 0, reason: `"${title}" perusahaan lain yang namanya mirip` };
  const hit = want.filter((w) => t.includes(w)).length;
  return { ok: true, score: (same(want, t) ? 2 : 0) + hit / Math.max(want.length, t.length, 1) + (inSubject ? 0.5 : 0), reason: "" };
}

/** Kecocokan sumber dengan profil yang sudah jadi: nama, atau kode saham di infobox, atau judul artikel = salah satu mereknya. */
export function profileFit(row, title, text) {
  const f = sourceFit(row.name, title, text);
  if (f.ok) return f;
  const tk = String(row.ticker || "").trim(), t = nameWords(String(title || "").split(/\s+—\s+/)[0]);
  if (tk && new RegExp(`^Kode saham di Bursa Efek Indonesia[^\\n]*: ${tk}\\.`).test(String(text || ""))) return { ok: true, score: 1, reason: "" };
  if (t.length && String(row.brands || "").split(/[,\n]/).some((b) => same(nameWords(b), t))) return { ok: true, score: 0.8, reason: "" };
  return f;
}

/** Urutan judul hasil pencarian: yang paling mirip nama dibuka lebih dulu. */
export function rankTitles(name, titles) {
  const w = nameWords(name);
  const s = (t) => { const x = nameWords(t); return x.filter((y) => w.includes(y)).length / Math.max(w.length, x.length, 1); };
  return titles.map((t, i) => ({ t, i, s: s(t) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.t);
}

/** Nama yang layak masuk antrean Periset: perusahaan, bukan pemerintah, keluarga, orang, atau kata umum. */
export function queueable(name) {
  const n = String(name || "").trim();
  if (nameWords(n).length === 0 || n.length > 90) return false;
  return !/\b(pemerintah|negara republik|republik indonesia|kementerian|keluarga|masyarakat|publik|pemegang saham|daftar|kategori|tidak (ada|diketahui)|koperasi karyawan)\b/i.test(n) && !/^(bapak|ibu|tuan|h\.|ir\.|dr\.)\s/i.test(n) && !/[;:?!]/.test(n);
}

// ---------- Kategori ----------
const catKey = (s) => String(s || "").toLowerCase().replace(/&/g, " dan ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Rapikan kategori dan samakan ejaannya dengan yang sudah dipakai ("Makanan dan Minuman" → "Makanan & Minuman"). `used` = kategori yang ada, tersering dulu. */
export function tidyCategory(raw, used = []) {
  let c = String(raw || "").replace(/^[^\p{L}\p{N}]+|[\s:;,.\-–—]+$/gu, "").trim();
  if (!/\s/.test(c) && /-/.test(c)) c = c.replace(/-+/g, " ");
  c = c.replace(/\s+/g, " ");
  if (!c) return "";
  const k = catKey(c), hit = used.find((u) => catKey(u) === k && !/^[^\p{L}\p{N}]/u.test(u) && (/\s/.test(u) || !/-/.test(u)));
  return hit || c[0].toUpperCase() + c.slice(1);
}
export const badCategory = (c) => { const s = String(c || "").trim(); return !!s && (/^[^\p{L}\p{N}]/u.test(s) || (!/\s/.test(s) && (s.match(/-/g) || []).length >= 2)); };

// ---------- Isi berulang & kembar ----------
const plain = (s) => String(s || "").toLowerCase().replace(/^##\s*/gm, "").replace(/[^\p{L}\p{N}\s.!?]+/gu, " ").replace(/\s+/g, " ").trim();
const grams = (s, n = 4) => { const w = plain(s).replace(/[.!?]/g, " ").split(/\s+/).filter(Boolean), o = new Set(); for (let i = 0; i + n <= w.length; i++) o.add(w.slice(i, i + n).join(" ")); return o; };
/** Kemiripan dua teks 0–1 (rangkaian 4 kata yang sama, dibanding teks yang lebih pendek). */
export function similarity(a, b) {
  const A = grams(a), B = grams(b); if (!A.size || !B.size) return 0;
  let n = 0; for (const g of A) if (B.has(g)) n++;
  return n / Math.min(A.size, B.size);
}
const STOP = new Set(["yang", "dan", "di", "ke", "dari", "untuk", "dengan", "ini", "itu", "pada", "dalam", "adalah", "juga", "sebagai", "oleh", "atau", "para", "akan", "dapat", "telah", "karena", "sangat"]);
const bag = (s) => new Set(plain(s).replace(/[.!?]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));
/** Kalimat yang isinya mengulang kalimat sebelumnya (≥ 75% kata pentingnya sama). */
export function repeatedSentences(text) {
  const list = String(text || "").replace(/^##.*$/gm, "").split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 6);
  const out = [], bags = list.map(bag);
  for (let i = 1; i < list.length; i++) for (let j = 0; j < i; j++) {
    let n = 0; for (const w of bags[i]) if (bags[j].has(w)) n++;
    if (bags[i].size >= 4 && n / Math.max(bags[i].size, bags[j].size) >= 0.75) { out.push(list[i]); break; }
  }
  return out;
}

// ---------- Momen menegangkan ----------
const TENSE = [[/\b(hampir|nyaris) (bangkrut|tutup|runtuh|gagal)|bangkrut|pailit|kolaps|runtuh|likuidasi/i, 5], [/krisis|diselamatkan|gulung tikar|terpuruk|kebakaran|dinasionalisasi/i, 4],
  [/merugi|kerugian|\brugi\b|gagal|ditolak|berhenti (memproduksi|beroperasi)|menutup|ditutup|terlilit|utang/i, 3], [/diambil alih|mengambil alih|diakuisisi|mengakuisisi|dijual (kepada|ke)|menjual (saham|seluruh)|berpisah|batal/i, 2],
  [/(berganti|mengganti|mengubah|berubah) nama|sebelumnya bernama|semula|awalnya|berawal dari|bermula dari|pertama di (indonesia|asia)/i, 1]];
// Perkara hukum dan tuduhan tidak dijadikan bahan sensasi.
const SENSITIVE = /korupsi|tersangka|terdakwa|suap|pidana|pencucian uang|dugaan|diduga|penipuan|penggelapan|kpk\b|pembunuhan|pelecehan|tewas/i;
/** Kalimat sumber yang berisi masalah atau titik balik, disalin apa adanya (paling dramatis dulu). */
export function tenseMoments(text, max = 6) {
  const list = String(text || "").replace(/^=+.*=+$/gm, "").replace(/\b(PT|Tbk|Rp|No|Jl|Dr|Ir)\./g, "$1").split(/(?<=[.!?])\s+(?=[A-Z0-9"])|\n+/).map((s) => s.trim()), out = [];
  for (const [i, s] of list.entries()) {
    const n = s.split(/\s+/).length; if (n < 7 || n > 45 || SENSITIVE.test(s) || !/[.!?]$/.test(s)) continue;
    const hit = TENSE.find(([re]) => re.test(s)); if (hit && !out.some((o) => o.s === s)) out.push({ s, i, w: hit[1] });
  }
  return out.sort((a, b) => b.w - a.w || a.i - b.i).slice(0, max).map((x) => x.s);
}

// ---------- Judul ----------
export const titleKey = (t) => plain(String(t || "").split("|")[0].replace(/#[\p{L}\p{N}_]+/gu, " ")).replace(/[.!?]/g, "").replace(/\s+/g, " ").trim();
const MONTH = "januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|january|february|march|may|june|july|august|october|december";
/** Judul yang hanya berisi tanggal/jam/nama berkas (judul bawaan aplikasi unggah). */
export const emptyTitle = (t) => { const s = titleKey(t); return !s || (String(t).match(/,/g) || []).length >= 3 && !/[.!?:]/.test(t) /* deretan kata kunci, bukan judul */ || new RegExp(`^(\\d{1,2} (${MONTH}) \\d{4}|(${MONTH}) \\d{1,2} \\d{4}|[\\d ]+|(vid|img|video|mov|export|untitled|tanpa judul)[ \\d]*)$`, "i").test(s.replace(/[_-]/g, " ")); };
/** Judul dari kalimat pertama deskripsi (dipotong di batas kata). "" bila deskripsi kosong. */
export function titleFromText(desc, max = 80) {
  const s = (String(desc || "").replace(/#[\p{L}\p{N}_]+/gu, "").split(/(?<=[.!?])\s|\n/).map((x) => x.trim()).find((x) => x.split(/\s+/).length >= 4) || "").replace(/[.\s]+$/, "");
  return s.length <= max ? s : s.slice(0, max).replace(/\s+\S*$/, "").replace(/[,;:\s]+(di|ke|dari|dan|yang|untuk|dengan)?$/i, "") + "…";
}

const PROMISE = [
  [/\b(laba|untung|keuntungan|rugi)\b/i, /\b(laba|untung|keuntungan|rugi|kerugian)\b[^.\n]{0,120}\d|\d[^.\n]{0,120}\b(laba|untung|keuntungan|rugi|kerugian)\b/i, "laba atau rugi"],
  [/\b(pendapatan|omzet|omset|penjualan)\b/i, /\b(pendapatan|omzet|omset|penjualan)\b[^.\n]{0,120}\d|\d[^.\n]{0,120}\b(pendapatan|omzet|omset|penjualan)\b/i, "pendapatan"],
  [/\b(harga|valuasi|kapitalisasi)\b/i, /\b(harga|valuasi|kapitalisasi|rp|us\$)[^.\n]{0,120}\d/i, "harga atau valuasi"],
];
/** Janji judul yang tidak ditepati isi: angka laba/pendapatan/harga, atau "5 fakta" tanpa 5 bagian. */
export function titleGap(title, body) {
  const out = [];
  for (const [ask, proof, label] of PROMISE) if (ask.test(title) && !proof.test(String(body || ""))) out.push(`Judul menjanjikan ${label}, tetapi isi tidak menyebut angkanya.`);
  const m = /(?:^|\s)(\d{1,2})\s+(fakta|strategi|cara|alasan|pelajaran|langkah|rahasia|hal)\b/i.exec(String(title || ""));
  if (m) { const n = Math.max((String(body).match(/^##\s/gm) || []).length, (String(body).match(/^(-|\d+[.)])\s/gm) || []).length); if (n < Number(m[1])) out.push(`Judul menjanjikan ${m[1]} ${m[2].toLowerCase()}, isi hanya memuat ${n}.`); }
  return out;
}

/** Frasa pengisi yang tidak memberi informasi. */
const FILLER = /(?:dapat|bisa) (?:menjadi contoh|dijadikan contoh)|memainkan peran penting|terus (?:berinovasi|berkembang) (?:dan|untuk)|(?:telah|sudah) membuktikan (?:diri|bahwa)|di era (?:digital|globalisasi|modern) (?:ini|saat ini)|tidak dapat dipungkiri|dalam dunia bisnis yang/gi;
/** Temuan mutu tulisan artikel (dipakai Bagong untuk menulis ulang dan Tedy untuk menahan). */
export function articleIssues({ title, body }) {
  const out = titleGap(title, body), rep = repeatedSentences(body);
  if (rep.length) out.push(`Ada ${rep.length} kalimat yang mengulang kalimat lain, mis. "${rep[0].slice(0, 90)}".`);
  const f = String(body || "").match(FILLER) || [];
  if (f.length >= 3) out.push(`Terlalu banyak kalimat pengisi (${[...new Set(f.map((x) => x.toLowerCase()))].slice(0, 3).join(", ")}).`);
  return out;
}

/** Artikel lain (bukan arsip) tentang perusahaan yang sama yang judul atau isinya kembar. null bila tidak ada. */
export async function twinArticle(env, { id = "", title, body, company, created_at = "" }) {
  const rows = (await env.DB.prepare("SELECT id, title, body, status, created_at FROM insights WHERE lower(company)=lower(?) AND status!='archived' AND id!=?").bind(company || "", id).all()).results || [];
  const k = titleKey(title);
  return rows.find((r) => {
    // Yang ditandai kembar hanya yang lebih baru, supaya artikel aslinya tidak ikut ditahan.
    if (id && (String(r.created_at || "") > String(created_at || "") || (String(r.created_at || "") === String(created_at || "") && r.id > id))) return false;
    return titleKey(r.title) === k || similarity(r.body, body) >= 0.35;
  }) || null;
}

/** Cek mutu tanpa jaringan untuk satu baris; dipakai Tedy saat mengecek dan sekali lagi tepat sebelum terbit otomatis. */
export async function rowIssues(env, type, row) {
  const out = [];
  if (type === "companies") {
    if (/\bTbk\b/i.test(row.name || "") && !String(row.ticker || "").trim()) out.push("Nama memakai \"Tbk\" tetapi kode saham kosong; pastikan perusahaan ini memang tercatat di BEI.");
    if (badCategory(row.category)) out.push(`Penulisan kategori "${row.category}" tidak rapi.`);
    const k = nameWords(row.name).join(" ");
    const twin = ((await env.DB.prepare("SELECT id, name FROM companies WHERE id!=? AND status='published'").bind(row.id).all()).results || []).find((c) => nameWords(c.name).join(" ") === k);
    if (twin) out.push(`Profil kembar dengan "${twin.name}" (${twin.id}).`);
    const rep = repeatedSentences(row.story);
    if (rep.length) out.push(`Kisah mengulang kalimat yang sama, mis. "${rep[0].slice(0, 90)}".`);
  } else {
    out.push(...articleIssues(row));
    const twin = await twinArticle(env, row);
    if (twin) out.push(`Isi atau judul kembar dengan artikel "${twin.title}" (${twin.id}).`);
  }
  return out;
}
export const wikiSources = (row) => readSources(row.sources).filter((s) => /^https:\/\/(id|en)\.(m\.)?wikipedia\.org\/wiki\//.test(s.url || ""));
