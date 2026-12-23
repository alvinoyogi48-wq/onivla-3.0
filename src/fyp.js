// Skor kelayakan FYP (1-100) untuk satu naskah/video OnivLa. Ini PANDUAN dari hal yang bisa diukur sebelum diunggah
// (hook, durasi, pancingan, ajakan komentar, judul, topik, mutu gambar), bukan jaminan masuk FYP: algoritma TikTok/YouTube
// menilai dari perilaku penonton (ditonton sampai habis, ditonton ulang, komentar, dibagikan) setelah video tayang.
import { scriptIssues } from "./planner.js";

const words = (t) => String(t || "").split(/\s+/).filter(Boolean);
const STOP = new Set(["yang", "dan", "di", "ke", "dari", "ini", "itu", "ada", "dengan", "untuk", "pada", "sudah", "akan", "jadi", "kamu", "bisa", "juga", "tahu", "nggak", "adalah", "lebih", "para", "sebuah", "satu"]);
const keyWords = (t) => new Set(words(String(t).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ")).filter((w) => w.length > 3 && !STOP.has(w)));
// topik yang dekat dengan keseharian penonton lebih mudah dibagikan
const DEKAT = /makan|minum|pangan|ritel|minimarket|supermarket|bank|keuangan|digital|teknologi|aplikasi|e-?commerce|transport|ojek|logistik|telekomunikasi|seluler|kosmetik|kecantikan|otomotif|motor|mobil|rokok|farmasi|kesehatan|properti|media|hiburan|fashion|pakaian|kopi|restoran/i;
const ENGLISH = /\b(why|how|what|secret|secrets|facts?|story|the|success|journey)\b/i;

// Ketegangan: ada masalah, perubahan, atau pertentangan yang bikin orang ingin tahu kelanjutannya.
export const TEGANG = /\b(hampir|nyaris|bangkrut|tutup|ditutup|runtuh|krisis|rugi|gagal|ditolak|kalah|padahal|malah|justru|ternyata|tapi|kenapa|mengapa|dulu|dijual|dibeli|direbut|diam-diam|bukan|tidak boleh|nggak boleh|turun|jatuh|hilang|dilarang|berubah)\b/i;
// Judul label: menyebut gelar tanpa cerita ("Produsen Nikel Terbesar", "Kisah X"). Aturan redaksi, belum terbukti dari data kanal.
const LABEL = /\b(terbesar|raja|raksasa|salah satu|kisah|sejarah|profil)\b/i;
/** s: naskah (title, hook, points, closing, caption, words, unverified). company: { name, category, ticker, brands }.
 * checks: hasil cek video [{name, ok}] (kosong = belum dirender). seconds: durasi audio/video bila diketahui. */
export function fypScore(s = {}, { company = {}, checks = null, seconds = 0 } = {}) {
  const parts = [], add = (name, got, max, tip) => parts.push({ name, got: Math.max(0, Math.min(max, Math.round(got))), max, ...(got < max && tip ? { tip } : {}) });
  const hook = String(s.hook || ""), hw = words(hook).length, title = String(s.title || "");
  const isDef = scriptIssues({ hook, points: [], closing: "" }).length > 0;
  const hookHook = /\d|\?|\bkamu\b|tahu nggak|ternyata|siapa sangka|rahasia|pernah|bukan\b/i.test(hook);
  const tw = words(String(s.teaser || "")).length, teaserOk = tw >= 2 && tw <= 5; // teks besar detik pertama
  add("Hook 3 detik pertama", (hw && hw <= 12 ? 6 : hw <= 16 ? 3 : 0) + (teaserOk ? 2 : 0) + (isDef ? 0 : 4) + (hookHook ? 8 : 0), 20,
    !hw ? "Belum ada hook." : hw > 12 ? `Hook ${hw} kata; buat ≤12 kata agar selesai diucapkan dalam ±3 detik.` : !teaserOk ? "Isi teaser 2-5 kata (teks besar detik pertama) agar penonton tidak langsung menggeser." : !hookHook ? "Buka dengan angka/tahun, pertanyaan, \"ternyata\", atau sapaan \"kamu\" supaya penonton berhenti menggulir." : "Hook masih berupa definisi; buka dengan fakta paling mengejutkan.");
  const sec = seconds > 0 ? seconds : (Number(s.words) || words([s.hook, ...(s.points || []), s.closing].join(" ")).length) / 2.3;
  add("Durasi", sec >= 22 && sec <= 32 ? 15 : (sec >= 18 && sec < 22) || (sec > 32 && sec <= 36) ? 11 : sec > 36 && sec <= 42 ? 7 : 3, 15,
    `Sekitar ${Math.round(sec)} detik; 25-30 detik paling banyak ditonton sampai habis${sec > 32 ? " (padatkan naskah ke 55-65 kata)" : ""}.`);
  const awal = [hook, (s.points || [])[0] || ""].join(" ");
  add("Pancingan sampai akhir", /ternyata|tapi\b|namun|rahasia|bukan\b|siapa sangka|di akhir|paling mengejutkan|\?|…|\.\.\./i.test(awal) ? 10 : 0, 10,
    "Tambahkan janji di awal yang baru dijawab di akhir, misalnya \"…dan pemiliknya ternyata bukan orang sembarangan.\"");
  const hk = keyWords(hook), same = [...keyWords(s.closing)].filter((w) => hk.has(w)).length;
  add("Penutup menyambung ke awal", same >= 2 ? 5 : same === 1 ? 3 : 0, 5, "Ulang kata kunci hook di penutup agar video terasa berputar dan ditonton ulang.");
  const label = LABEL.test(title) && !TEGANG.test(title);
  add("Ketegangan cerita", (TEGANG.test(hook) ? 7 : 0) + (label ? 0 : TEGANG.test(title) ? 5 : 2) + (TEGANG.test((s.points || []).join(" ")) ? 3 : 0), 15,
    label ? "Judul hanya label (\"terbesar\", \"kisah\"); ganti dengan masalah atau perubahannya, misalnya \"Hampir Tutup, Aqua Malah Naikin Harga\"." : "Tunjukkan masalah atau pertentangannya sejak kalimat pertama: apa yang hampir gagal, berubah, atau tidak masuk akal.");
  const cap = String(s.caption || "").trim();
  add("Ajakan komentar", (/\?\s*$/.test(cap) ? 5 : 0) + (/\?\s*$/.test(cap) && /\batau\b/i.test(cap) ? 5 : 0), 10,
    !/\?\s*$/.test(cap) ? "Caption sebaiknya pertanyaan pilihan, misalnya \"Kamu pakai A atau B?\" (jadi kartu pertanyaan di akhir video)." : "Jadikan pertanyaan dua pilihan (\"… atau …?\") supaya gampang dijawab di komentar.");
  const short = String(company.name || s.company || "").replace(/^(PT|Pt)\.?\s+/, "").replace(/\s+Tbk\.?$/i, "").trim();
  const brands = String(company.brands || "").split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
  const first = title.toLowerCase(), brandFirst = [short, short.split(/\s+/).slice(0, 2).join(" "), ...brands].filter((x) => x && x.length >= 3).some((x) => first.startsWith(x.toLowerCase()));
  add("Judul mudah dicari", (brandFirst ? 6 : 0) + (title && title.length <= 70 ? 2 : 0) + (title && !ENGLISH.test(title) ? 2 : 0), 10,
    !brandFirst ? `Awali judul dengan merek/nama yang dicari orang, misalnya "${short || "Nama"}: …".` : "Judul maks. 70 huruf dan berbahasa Indonesia.");
  add("Topik dekat penonton", DEKAT.test(`${company.category || ""} ${company.name || s.company || ""}`) ? 10 : 5, 10, "Topik kurang dekat dengan keseharian penonton; perusahaan yang produknya dipakai sehari-hari lebih mudah dibagikan.");
  const vid = Array.isArray(checks) && checks.length ? checks : null;
  if (vid) add("Mutu gambar", vid.filter((c) => c.ok).length / vid.length * 20, 20, `Perbaiki: ${vid.filter((c) => !c.ok).map((c) => c.name).join(", ")}.`);
  let got = parts.reduce((a, p) => a + p.got, 0), max = parts.reduce((a, p) => a + p.max, 0);
  const unv = (s.unverified || []).length;
  if (unv) parts.push({ name: "Angka belum terverifikasi", got: -10, max: 0, tip: "Fakta keliru memancing komentar negatif dan laporan; cek angka sebelum diunggah." });
  const score = Math.max(1, Math.min(100, Math.round(got / max * 100) - (unv ? 10 : 0)));
  return { score, label: score >= 80 ? "Siap diuji" : score >= 60 ? "Cukup" : "Perlu diperbaiki", estimate: !vid, parts };
}

/** Skor FYP untuk beberapa naskah sekaligus (satu kueri D1 untuk data perusahaan). → Map id → hasil fypScore. */
export async function fypFor(env, scripts = []) {
  const ids = [...new Set(scripts.map((s) => s.company_id).filter(Boolean))].slice(0, 50), co = new Map();
  if (ids.length && env.DB) {
    try { const r = await env.DB.prepare(`SELECT id, name, category, ticker, brands FROM companies WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all();
      for (const c of r.results || []) co.set(c.id, c); } catch { /* skor tetap dihitung tanpa data perusahaan */ }
  }
  return new Map(scripts.map((s) => [s.id, fypScore(s, { company: co.get(s.company_id) || { name: s.company }, checks: (s.video || {}).checks || null, seconds: Number((s.video || {}).seconds) || 0 })]));
}
