// Narasi siap tempel ke ElevenLabs (text-to-speech) dari naskah Bagong.
// Angka, persen, singkatan, dan simbol ditulis seperti diucapkan dalam Bahasa Indonesia agar suara AI tidak salah baca.
// Hanya teks: tidak memanggil ElevenLabs dan tidak menambahkan logo/tulisan apa pun ke video.

const ONES = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];

/** Bilangan bulat → kata Bahasa Indonesia (0 s.d. 999 triliun). */
export function terbilang(n) {
  n = Math.floor(Math.abs(Number(n) || 0));
  if (n === 0) return "nol";
  const t = (x) => {
    if (x < 12) return ONES[x];
    if (x < 20) return `${ONES[x - 10]} belas`;
    if (x < 100) return `${ONES[Math.floor(x / 10)]} puluh${x % 10 ? " " + ONES[x % 10] : ""}`;
    if (x < 200) return `seratus${x - 100 ? " " + t(x - 100) : ""}`;
    if (x < 1000) return `${ONES[Math.floor(x / 100)]} ratus${x % 100 ? " " + t(x % 100) : ""}`;
    if (x < 2000) return `seribu${x - 1000 ? " " + t(x - 1000) : ""}`;
    for (const [v, w] of [[1e12, "triliun"], [1e9, "miliar"], [1e6, "juta"], [1e3, "ribu"]]) {
      if (x >= v) { const r = x % v; return `${t(Math.floor(x / v))} ${w}${r ? " " + t(r) : ""}`; }
    }
    return String(x);
  };
  return t(n);
}

const LETTER = { A: "a", B: "be", C: "ce", D: "de", E: "e", F: "ef", G: "ge", H: "ha", I: "i", J: "je", K: "ka", L: "el", M: "em", N: "en", O: "o", P: "pe", Q: "ki", R: "er", S: "es", T: "te", U: "u", V: "ve", W: "we", X: "eks", Y: "ye", Z: "zet" };
const spell = (w) => w.split("").map((c) => LETTER[c] || c).join(" ");
// Singkatan yang lazim dibaca sebagai kata, bukan dieja.
const AS_WORD = new Set(["BUMN", "UMKM", "ASEAN", "NASA", "OJK", "BUMD"]);
const SAY_WORD = { OJK: "o je ka" };

/** Satu kalimat/paragraf → teks yang mudah diucapkan. */
export function speakable(text) {
  let s = String(text || "");
  s = s.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ""); // emoji
  s = s.replace(/\bP\.?\s?T\.?(?=\s)/g, "pe te").replace(/\bTbk\b\.?/g, "te be ka").replace(/\s*&\s*/g, " dan ");
  s = s.replace(/\bRp\s?([\d.]+(?:,\d+)?)\s*(triliun|miliar|juta|ribu)?/gi, (_, n, u) => `${n}${u ? " " + u : ""} rupiah`);
  s = s.replace(/(\d[\d.]*)(?:,(\d+))?\s?%/g, (_, a, b) => `${a}${b ? "," + b : ""} persen`);
  s = s.replace(/\b(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?\b/g, (_, a, b) => {
    const int = terbilang(Number(a.replace(/\./g, "")));
    return b ? `${int} koma ${b.split("").map((d) => terbilang(Number(d))).join(" ")}` : int;
  });
  s = s.replace(/\b([A-Z][a-z]+)([A-Z]{2,4})\b/g, "$1 $2"); // KlikBCA → Klik BCA (singkatan di ujung nama produk tetap dieja)
  s = s.replace(/\b[A-Z]{2,4}\b/g, (w) => (SAY_WORD[w] ? SAY_WORD[w] : AS_WORD.has(w) ? w : spell(w)));
  return s.replace(/\s+([,.!?])/g, "$1").replace(/\s{2,}/g, " ").trim();
}

/** Naskah Bagong → narasi ElevenLabs: hook, poin, penutup dipisah baris kosong (jeda alami), tanpa judul/teks layar. */
export function elevenNarration(script) {
  const parts = [script.hook, ...(script.points || []), script.closing].map((x) => speakable(x)).filter(Boolean);
  return parts.map((p) => (/[.!?…,]$/.test(p) ? p : p + ".")).join("\n\n");
}
