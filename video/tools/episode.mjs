// Episode khusus: adegan yang dibuat khusus untuk satu perusahaan (video/episode/<id perusahaan>/).
//   episode.json  klip dan peristiwa, masing-masing ditandai FRASA yang diucapkan narasi (bukan nomor frame),
//                 jadi waktunya mengikuti suara apa pun yang direkam
//                 warna: 'asli' = tanpa filter warna akhir; tanpaJudul: true = tanpa teks judul di detik pertama
//   adegan.js     isi dunianya (lihat web/episode-kosong.js untuk fungsi yang boleh diekspor)
// Bila satu saja frasa tidak ada di narasi (naskahnya sudah berubah), hasilnya null dan video memakai adegan bawaan.
import fs from 'node:fs'; import path from 'node:path';
const norm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Indeks kata pertama tempat frasa diucapkan, mulai dari kata ke-`dari`; -1 bila tidak ada. */
export function cariFrasa(words, frasa, dari = 0) {
  const p = String(frasa).split(/\s+/).map(norm).filter(Boolean); if (!p.length) return -1;
  for (let i = dari; i + p.length <= words.length; i++) if (p.every((x, k) => norm(words[i + k].w) === x)) return i;
  return -1;
}

export function susunEpisode(ep, words, frames) {
  const segs = [], peristiwa = {}; let at = 0;
  for (const [i, s] of ep.segs.entries()) {
    const { mulai, ev, ...isi } = s, j = cariFrasa(words, mulai, at); if (j < 0) return null;
    at = j + 1; segs.push({ countries: [], grow: false, keys: [0.2, 0.5, 0.8], v: 0, ...isi, a: i ? Math.max(0, Math.round(words[j].s * 30) - 3) : 0, _ev: ev });
  }
  for (const [nama, p] of Object.entries(ep.peristiwa || {})) {
    const j = cariFrasa(words, p.saat); if (j < 0) return null;
    peristiwa[nama] = Math.min(frames - 1, Math.max(0, Math.round(words[j].s * 30) + (p.geser || 0)));
  }
  for (const [i, s] of segs.entries()) {
    s.b = i < segs.length - 1 ? segs[i + 1].a - 1 : frames - 1; if (s.b <= s.a) return null;
    if (s._ev) s.ev = s._ev.map((n) => Math.round(((peristiwa[n] - s.a) / (s.b - s.a)) * 1000) / 1000); delete s._ev;
  }
  return { segs, peristiwa };
}

/** Episode untuk perusahaan ini, atau null. `akar` = folder video/episode. */
export function episodeUntuk(akar, companyId, words, frames, log = () => {}) {
  if (!/^[a-z0-9-]+$/.test(String(companyId || ''))) return null;
  const f = path.join(akar, companyId, 'episode.json'); if (!fs.existsSync(f)) return null;
  const ep = JSON.parse(fs.readFileSync(f, 'utf8')), r = susunEpisode(ep, words, frames);
  if (!r) { log(`episode khusus ${companyId} tidak cocok dengan narasi ini; memakai adegan bawaan`); return null; }
  return { episode: companyId, ...r, ...(ep.teaser ? { teaser: ep.teaser } : {}), ...(ep.ask ? { ask: ep.ask } : {}), ...(ep.warna ? { warna: ep.warna } : {}), ...(ep.catatan ? { catatan: ep.catatan } : {}), ...(ep.pojok ? { pojok: ep.pojok } : {}), ...(ep.tanpaJudul ? { tanpaJudul: true } : {}) };
}
