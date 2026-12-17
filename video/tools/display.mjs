// Subtitle ditulis seperti naskah, bukan seperti ucapan: "seribu sembilan ratus sembilan puluh" → "1990",
// "i en de ef" → "INDF", "pe te" → "PT". Waktu tiap kata tetap dari audio (words.json); kata yang diucapkan
// beberapa kata digabung jadi satu tampilan (mulai kata pertama, selesai kata terakhir).
import { speakable } from '../../src/narration.js';

const norm = (w) => String(w).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
const spoken = (t) => speakable(t).split(/\s+/).map(norm).filter(Boolean);

/** lines: kalimat tertulis (hook, poin, penutup). words: [{w,s,e}] kata yang diucapkan. → [{w,s,e}] untuk subtitle. */
export function displayWords(lines, words) {
  const written = (lines || []).join(' ').split(/\s+/).filter(Boolean);
  const out = []; let k = 0, i = 0;
  const match = (ii, kk) => { // berapa token tertulis (n) cocok dengan berapa kata ucapan (m) mulai di (ii, kk)
    for (let n = 1; n <= 3 && ii + n <= written.length; n++) { // mis. "Rp 5 triliun" diucapkan "lima triliun rupiah"
      const sp = spoken(written.slice(ii, ii + n).join(' '));
      if (sp.length && kk + sp.length <= words.length && sp.every((x, j) => x === norm(words[kk + j].w))) return { n, m: sp.length };
    }
    return null;
  };
  while (k < words.length) {
    const hit = match(i, k);
    if (hit) {
      const g = words.slice(k, k + hit.m);
      out.push({ w: written.slice(i, i + hit.n).join(' '), s: g[0].s, e: g[g.length - 1].e });
      k += hit.m; i += hit.n; continue;
    }
    // tidak cocok: cari titik temu terdekat (maks. 4 token/kata ke depan); kata ucapan di antaranya tampil apa adanya
    let best = null;
    for (let d = 1; d <= 8 && !best; d++) for (let di = 0; di <= Math.min(d, 4); di++) { const dk = d - di; if (dk <= 4 && match(i + di, k + dk)) { best = { di, dk }; break; } }
    if (!best) { out.push({ ...words[k] }); k++; continue; }
    for (let j = 0; j < best.dk; j++) out.push({ ...words[k + j] });
    k += best.dk; i += best.di;
  }
  return out;
}
