// Template cerita video perusahaan OnivLa. Semua adegan dibangun dari job.json:
// segs = [{kind, a, b, text, line}] (frame 30 fps), dipilih video/run.mjs dari isi tiap kalimat naskah.
// Jenis adegan: hook | sejarah | nama | peta | peringkat | usaha | produk | tambang | layanan | ekspor | gerai | bursa | info | penutup. Tidak ada angka atau logo karangan:
// papan dan layar hanya menampilkan nama perusahaan, tahun berdiri, kode saham, dan teks layar dari naskah.
import { M, clamp, lerp, ramp, camFromKeys, idle, blinkAt, walk, q } from './motion.js';
import { ZA, ZB, ZC, ZD, ZE, ZF, ZG, ZH, ZI, ZJ, ZK, ROOF, SIGN, SCREEN, QUAY, FLOOR, MAPB, RANKB } from './world.js';
import { JOB } from './job.js';
import * as EP from './episode.js'; // adegan khusus perusahaan ini (bila ada), lihat tools/episode.mjs
export const FPS = 30, TOTAL = JOB.frames;
// tema dari kategori perusahaan (video/tools/tema.mjs). Job lama tanpa tema = pangan (perilaku lama).
export const TEMA = JOB.tema || 'pangan';
const MAKAN = TEMA === 'pangan'; // penutup makan mi di teras hanya untuk perusahaan pangan; lainnya di jalan depan papan nama
const LIGHT_OF = { hook: 'day', sejarah: 'retro', produk: 'day', tambang: 'day', layanan: 'day', ekspor: 'day', bursa: 'day', info: 'day', nama: 'day', peta: 'day', peringkat: 'day', usaha: 'day', penutup: 'golden' };
export const SHOTS = JOB.segs.map((s, i) => ({ id: s.kind + i, kind: s.kind, i, a: s.a, b: s.b, text: s.text || '', countries: s.countries || [], grow: !!s.grow, board: !!s.board, ep: s.ep || '', baju: s.baju || 'jaket', keys: s.keys || null, reveal: s.reveal || null,
  names: s.names || [], map: s.map || null, ranks: s.ranks || null, items: s.items || [], head: s.head || '', v: s.v || 0, sub: s.sub || '', founded: !!s.founded, ev: s.ev || [], light: LIGHT_OF[s.kind] || 'day' }));
// pola pembuka (0: dorong ke papan nama, 1: turun dari udara, 2: mulai dekat Alvino lalu mundur, 3: berjalan di jalan setinggi mata menuju papan)
// bergiliran dari server (job.pola 0-3) agar dua video berurutan tidak dibuka dengan gerak kamera yang sama; job lama: dari id naskah.
const hashId = (t) => { let h = 7; for (const ch of String(t || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
// tema selain pangan tidak memakai pola 0 (gerak kamera video pangan lama), agar pembukanya jelas berbeda
export const POLA = Number.isInteger(JOB.pola) ? JOB.pola % 4 : MAKAN ? hashId(JOB.id) % 3 : 1 + hashId(JOB.id) % 2;
export const shotAt = (f) => SHOTS.find((s) => f >= s.a && f <= s.b) || SHOTS[f < 0 ? 0 : SHOTS.length - 1];
// zona H (kota): papan nama kedua untuk pergantian nama, papan peta, panggung peringkat. Sejarah perusahaan tambang ikut di H
// (kantor tambang di zona A tidak cocok untuk cerita pendirian di kota).
// kedai kopi / kafe / restoran: bukan pabrik → pembuka, cerita gerai, dan penutup di kios kecil berkanopi (B)
const KEDAI = /kopi|kedai|kafe|cafe|coffee|restoran|rumah makan|bakery|roti|donat/i.test(String((JOB.company || {}).category || ''));
const SEJ = TEMA === 'tambang' ? 'H' : 'A', SX = SEJ === 'H' ? ZH : ZA;
const zoneOfKind = (k) => ({ hook: 'A', sejarah: SEJ, nama: 'H', peta: 'H', peringkat: 'H', usaha: 'D', produk: 'B', tambang: 'F', layanan: 'G', ekspor: 'C', gerai: 'A', bursa: 'D', info: 'D', penutup: MAKAN ? 'E' : 'A' }[k]);
// variasi lokasi per video (dari id naskah, atau job.lokasi { info: ['I','J'], penutup: 'K' } bila diatur):
// adegan info bergiliran antara layar bursa (D), ruang server (I) dan lobi kantor (J); penutup kadang di atap gedung malam (K).
const VAR = hashId(JOB.id), LOK = JOB.lokasi || {};
const INFO_POOL = LOK.info ? [].concat(LOK.info) : ({ digital: ['I', 'J', 'D'], bank: ['J', 'I', 'D'], tambang: ['J', 'D'] }[TEMA] || ['J', 'D']);
const PENUTUP_Z = LOK.penutup || (KEDAI ? 'B' : MAKAN ? (VAR % 3 === 0 ? 'K' : 'E') : (VAR % 2 ? 'A' : 'K'));
// adegan pembuka (hook / sejarah pertama) tidak selalu di jalan depan gedung: atap gedung malam (K), ruang server (I), lobi (J)
// atau jalan (A). Kalimat pembuka tentang digital/aplikasi/teknologi -> ruang server. job.lokasi.buka bisa memaksa ('A' = cara lama).
const FIRST = SHOTS[0];
const OPEN_Z = (() => { if (!FIRST || (FIRST.kind !== 'hook' && FIRST.kind !== 'sejarah')) return null;
  const first = String((JOB.segs[0] || {}).line || '') + ' ' + String(FIRST.text || '');
  // kalimat pembuka tentang kedai / bilik / kios / warung → kios kecil berkanopi (B)
  if (!LOK.buka && (KEDAI || /\bkedai|\bbilik|\bkios|\bwarung|gerobak|lapak/i.test(first))) return 'B';
  const z = LOK.buka || (/\bdigital|aplikasi|\bonline|internet|pusat data|\bserver|teknologi|fintech/i.test(String((JOB.segs[0] || {}).line || '') + ' ' + String(FIRST.text || '')) ? 'I'
    : ({ bank: ['K', 'J', 'A'], digital: ['I', 'K', 'J'], tambang: ['A', 'K'] }[TEMA] || (MAKAN ? ['A', 'K'] : ['K', 'J', 'A']))[(VAR >>> 3) % (TEMA === 'tambang' || MAKAN ? 2 : 3)]);
  return z === 'A' ? null : z; })();
let prevZ = null;
SHOTS.forEach((S) => { const n = SHOTS.filter((x) => x.kind === S.kind && x.i < S.i).length; let z;
  if (S === FIRST && OPEN_Z) { z = OPEN_Z; S.open = true; }
  else if (S.kind === 'info') { const P = INFO_POOL.filter((x) => x !== OPEN_Z); z = (P.length ? P : INFO_POOL)[(VAR + n) % (P.length || INFO_POOL.length)]; }
  else if (KEDAI && (S.kind === 'sejarah' || S.kind === 'hook')) z = 'B'; // gerai kopi, bukan pabrik
  else if (S.kind === 'penutup') z = PENUTUP_Z === OPEN_Z && !LOK.penutup && !KEDAI ? (MAKAN ? 'E' : 'A') : PENUTUP_Z;
  // layar daftar produk/bidang usaha bank & teknologi: di lobi kantor atau ruang server, tidak sama dengan adegan sebelumnya/pembuka
  else if (S.kind === 'usaha' && (TEMA === 'bank' || TEMA === 'digital')) z = LOK.usaha || (TEMA === 'bank' ? ['J', 'I', 'D'] : ['I', 'J', 'D']).filter((x) => x !== prevZ && x !== OPEN_Z)[0];
  else z = zoneOfKind(S.kind);
  if (S.ep) z = EP.zona(S);
  S.zone = z; prevZ = z;
  if (z === 'K') S.light = 'night'; else if (z === 'I') S.light = 'server'; else if (S.open) S.light = 'day'; });
const zoneOf = (S) => S.zone;
const ZX = { A: ZA, B: ZB, C: ZC, D: ZD, E: ZE, F: ZF, G: ZG, H: ZH, I: ZI, J: ZJ, K: ZK };
const nthOfKind = (S) => SHOTS.filter((x) => x.kind === S.kind && x.i < S.i).length;

// ---------- lights ----------
const SEA = { waterDeep: '#2f6f8f', waterShal: '#5fa8bf', glint: '#e9f6ff' };
export const LIGHTS = {
  day: { az: 62, el: 48, sky: '#c8dcf4', ground: '#8a8670', hemi: 1.15, sun: '#fff3df', sunI: 2.4, fog: '#cfe0f0', fogNear: 90, fogFar: 1100,
    skyTop: '#3f86d8', skyHor: '#c9e0f4', sat: 1.12, vig: 0.2, shadowExt: 22, ...SEA },
  retro: { az: 70, el: 40, sky: '#d8cdb4', ground: '#7a6a52', hemi: 1.1, sun: '#ffe6c0', sunI: 2.3, fog: '#e6d6b8', fogNear: 70, fogFar: 900,
    skyTop: '#8fa8c0', skyHor: '#ecdcbc', sat: 0.78, gain: '#fff0d8', lift: '#1a1008', vig: 0.32, shadowExt: 22, ...SEA },
  golden: { az: 110, el: 14, sky: '#a294c8', ground: '#6a4c40', hemi: 1.0, sun: '#ffb168', sunI: 2.9, fog: '#f2bc8e', fogNear: 80, fogFar: 950,
    skyTop: '#6f70b4', skyHor: '#ffc480', sunDisc: '#fff0c8', sunSize: 0.004, sat: 1.14, gain: '#fff1e0', vig: 0.28, shadowExt: 16, waterDeep: '#3a5a7a', waterShal: '#d89a70', glint: '#fff0c8' },
  // malam di atap gedung: bulan kebiruan, langit navy; jendela kota dan papan nama menyala sendiri
  night: { az: 210, el: 38, sky: '#5a6aa8', ground: '#1c1c30', hemi: 0.95, sun: '#b4c2ff', sunI: 1.1, fog: '#121834', fogNear: 140, fogFar: 760,
    skyTop: '#050a1f', skyHor: '#2b3170', sunDisc: '#f6f2dc', sunSize: 0.0012, sat: 1.12, gain: '#e4eaff', vig: 0.36, shadowExt: 18, cloud: '#272c52', ...SEA },
  // ruang server: cahaya dingin, ujung ruangan memudar gelap
  server: { az: 62, el: 60, sky: '#a9c2ff', ground: '#1a2232', hemi: 1.0, sun: '#d4e2ff', sunI: 1.4, fog: '#0c1322', fogNear: 26, fogFar: 140,
    skyTop: '#0c1322', skyHor: '#0c1322', sat: 1.1, gain: '#eaf2ff', vig: 0.32, shadowExt: 22, ...SEA },
};
// palet per tema: tambang hangat berdebu, bank biru bersih, digital cerah. Adegan sejarah (retro) tetap sama untuk semua.
const TINT = {
  tambang: { day: { skyTop: '#4f86c4', skyHor: '#ead8b6', fog: '#e4d0ae', sky: '#dccdb0', ground: '#8a6a48', sat: 1.16, gain: '#fff6ea', vig: 0.2 },
    golden: { skyTop: '#6a5f9c', skyHor: '#ffb070', fog: '#f0b386', sat: 1.08 } },
  bank: { day: { skyTop: '#2c6cc2', skyHor: '#d6e8f8', fog: '#d6e6f6', sky: '#cfe0f6', sat: 1.14, gain: '#f6faff', vig: 0.18 },
    golden: { skyTop: '#5d6fb8', skyHor: '#ffcf96', sat: 1.08 } },
  digital: { day: { skyTop: '#2f8cf0', skyHor: '#c6ecff', fog: '#cdebff', sky: '#c6e4fa', sat: 1.24, vig: 0.15 },
    golden: { skyTop: '#7a62c4', skyHor: '#ffb98a', sat: 1.2 } },
};
export const lightFor = (S, f) => S.ep ? EP.cahaya(S, LIGHTS, f) : ({ ...LIGHTS[S.light], ...((TINT[TEMA] || {})[S.light] || {}) });

// ---------- cameras (keys relative to the shot: u in 0..1) ----------
const SY = SIGN.y, SZ = SIGN.z;
const K = (S, u, pos, look, fov, ease, extra = {}) => ({ f: Math.round(S.a + u * (S.b - S.a)), pos, look, fov, ...(ease ? { ease } : {}), ...extra });
const camKeys = (S) => {
  const n = nthOfKind(S);
  // adegan di kios (selain rak produk dan pembuka): tiap adegan sudut berbeda, satu gerak tenang
  // penutup di kios: maju pelan, berakhir dekat wajah Alvino melambai (sama dengan frame pertama → video berputar)
  if (S.zone === 'B' && S.kind === 'penutup') return [K(S, 0, [ZB + 3.4, 2.6, 13.2], [ZB, 1.8, 0], 44), K(S, 1, [ZB + 0.9, 1.95, 8.5], [ZB + 0.9, 1.8, 4.8], 42, 'smooth')];
  if (S.zone === 'B' && S.kind !== 'produk' && !S.open) return [
    [[ZB + 3.6, 2.3, 12.2], [ZB + 1.4, 2.0, 8.6], [ZB, 1.8, 0]],
    [[ZB - 8.4, 2.8, 10.6], [ZB - 5.6, 2.4, 9.0], [ZB + 0.4, 1.7, 0]],
    [[ZB + 7.6, 2.2, 10.4], [ZB + 5.2, 2.2, 9.2], [ZB - 0.4, 1.8, 0]]][n % 3].reduce((a, p, i, arr) => i < 2 ? [...a, K(S, i, p, arr[2], i ? 40 : 44, i ? 'smooth' : undefined)] : a, []);
  // pembuka: frame pertama dekat wajah Alvino (jelas di layar HP), lalu satu tarikan mundur yang tenang membuka papan nama / layar besar
  if (S.open && S.zone === 'K') return [K(S, 0, [ZK - 0.4, ROOF + 1.95, 7.9], [ZK - 0.35, ROOF + 1.8, 4.2], 42),
    K(S, 1, [ZK + 0.6, ROOF + 3.4, 15], [ZK, ROOF + 4.6, SZ], 44, 'smooth')];
  if (S.open && S.zone === 'B') return [K(S, 0, [ZB - 1.0, 1.95, 10.9], [ZB - 0.95, 1.8, 7.2], 42), // wajah Alvino lalu mundur memperlihatkan kios kecil
    K(S, 1, [ZB + 0.4, 3.0, 13.5], [ZB, 1.9, -0.6], 44, 'smooth')];
  if (S.open) { const X = ZX[S.zone]; return [K(S, 0, [X - 1.0, 1.95, 10.9], [X - 0.95, 1.8, 7.2], 42),
    K(S, 1, [X - 0.7, 3.4, 16.6], [X, 4.6, SCREEN.z], 44, 'smooth')]; }
  switch (S.kind) {
    case 'hook':
      if (POLA === 1) return [K(S, 0, [ZA + 6, 30, 46], [ZA, 3, -6], 50), K(S, 0.55, [ZA + 3, 9, 26], [ZA, 4.5, -2], 46, 'smooth', { path: [[ZA + 5, 18, 36]] }),
        K(S, 1, [ZA + 0.6, 3.4, 15], [ZA, 4.6, SZ], 44, 'smooth')];
      if (POLA === 3) return [K(S, 0, [ZA - 3.2, 1.3, 40], [ZA - 0.5, 2.2, 0], 40), K(S, 0.5, [ZA - 1.6, 2.0, 25], [ZA, 3.8, SZ], 42, 'smooth'), // berjalan di jalan setinggi mata menuju papan
        K(S, 1, [ZA + 0.6, 3.4, 15], [ZA, 4.6, SZ], 44, 'smooth')];
      if (POLA === 2) return [K(S, 0, [ZA - 0.1, 1.7, 7.6], [ZA - 0.4, 1.55, 4.2], 40), K(S, 0.45, [ZA + 0.3, 2.0, 9.2], [ZA - 0.3, 1.7, 4.2], 42, 'smooth'),
        K(S, 1, [ZA + 2.4, 5.2, 24], [ZA, 4.8, SZ], 46, 'smooth', { path: [[ZA + 1.6, 3.0, 15]] })];
      return [K(S, 0, [ZA + 3.5, 8, 34], [ZA, 4.5, 0], 48), K(S, 1, [ZA + 0.6, 3.2, 15], [ZA, 4.6, SZ], 44, 'smooth', { path: [[ZA + 2.5, 5, 24]] })];
    case 'sejarah': return SEJ === 'H'
      ? [K(S, 0, [ZH - 4, 10, 32], [ZH, 3.5, 0], 48), K(S, 0.6, [ZH + 1.4, 3.6, 18], [ZH, 5.0, -4], 42, 'smooth', { path: [[ZH - 2, 7, 26]] }), K(S, 1, [ZH + 0.5, 4.6, 13], [ZH, SY, SZ], 38)]
      : [K(S, 0, [ZA + 3.5, 11, 42], [ZA, 3.5, 0], 48), K(S, 0.6, [ZA + 1.4, 3.4, 18], [ZA, 5.0, -4], 42, 'smooth', { path: [[ZA + 3, 7, 30]] }), K(S, 1, [ZA + 0.5, 4.6, 14], [ZA, SY, SZ], 38)];
    case 'nama': return [K(S, 0, [ZH + 3, 3, 21], [ZH, 4.6, SZ], 46), K(S, 0.35, [ZH + 1, 4, 14], [ZH, SY, SZ], 42, 'smooth'), K(S, 1, [ZH + 0.4, 4.6, 12], [ZH, SY, SZ], 40, 'smooth')];
    case 'peta': { const bx = ZH + MAPB.x, bz = MAPB.z;
      // papan diletakkan agak rendah di gambar: judul papan tidak tertutup subtitle atas (subs.py TOP_KINDS)
      return [K(S, 0, [ZH - 10.5, 7, 15], [bx + 1, 5.0, bz], 46), K(S, 0.3, [bx + 5.38, 4.9, bz + 17.39], [bx, 5.4, bz], 42, 'smooth'), K(S, 1, [bx + 5.03, 4.8, bz + 16.24], [bx, 5.4, bz], 41, 'smooth')]; }
    case 'peringkat': { const tx = ZH + RANKB.x - 0.8, tz = RANKB.z + 2;
      return [K(S, 0, [ZH + 10, 6.5, 16], [tx, 5.2, tz], 46), K(S, 0.3, [ZH + 11.93, 4.8, 11.7], [tx, 5.6, tz], 42, 'smooth'), K(S, 1, [ZH + 12.22, 4.6, 10.75], [tx, 5.6, tz], 41, 'smooth')]; }
    case 'usaha': { const X = ZX[S.zone]; return S.v % 2 === 1 // layar usaha berturut-turut: sudut kamera bergantian supaya tidak monoton
      // dua kunci saja (tanpa titik belok): satu gerakan lurus, kecepatan gambar tidak turun-naik di tengah adegan
      ? [K(S, 0, [X + 3.6, 4.9, 13], [X, SCREEN.y, SCREEN.z], 39), K(S, 1, [X + 0.4, 4.4, 16.8], [X, 4.4, SCREEN.z], 42)]
      : [K(S, 0, [X - 2.5, 3.2, 22], [X, 5.2, -3], 46), K(S, 1, [X - 0.3, 4.4, 17], [X, 4.4, SCREEN.z], 42)]; }
    case 'produk': return [K(S, 0, [ZB + 0.6, 2.0, 11], [ZB, 1.9, 0], 44), K(S, 0.25, [ZB + 0.2, 2.0, 7.5], [ZB, 2.0, -1.6], 40),
      K(S, 0.33, [ZB - 2.2, 2.0, 2.2], [ZB - 2.2, 1.95, -1.6], 38, 'smooth', { path: [[ZB - 1.4, 2.5, 4.8]] }), K(S, 0.43, [ZB - 2.0, 2.0, 2.15], [ZB - 2.0, 1.95, -1.6], 37.5),
      K(S, 0.5, [ZB, 2.0, 2.2], [ZB, 1.95, -1.6], 38, 'easeOut'), K(S, 0.6, [ZB + 0.15, 2.0, 2.15], [ZB + 0.15, 1.95, -1.6], 37.5),
      K(S, 0.67, [ZB + 2.2, 2.0, 2.4], [ZB + 2.3, 1.95, -1.6], 40, 'easeOut'), K(S, 0.75, [ZB + 2.3, 2.0, 2.5], [ZB + 2.4, 1.95, -1.6], 40),
      K(S, 0.9, [ZB + 1.2, 1.9, 8.6], [ZB + 0.6, 1.6, 0], 44, 'smooth', { path: [[ZB + 1.8, 2.5, 5.0]] }), K(S, 1, [ZB + 1.0, 1.85, 8.0], [ZB + 0.5, 1.6, 0], 43)];
    case 'tambang': if (S.board) return [K(S, 0, [ZF - 13, 6.5, 15], [ZF - 22, 4.2, -8.5], 46), K(S, 0.55, [ZF - 20.5, 3.6, 6.5], [ZF - 22, 4.4, -8.5], 47, 'smooth', { path: [[ZF - 16, 5, 11]] }),
      K(S, 0.8, [ZF - 21, 3.2, 5.8], [ZF - 22, 4.4, -8.5], 46), K(S, 1, [ZF - 20.4, 2.2, 6.6], [ZF - 21.4, 1.7, -0.6], 42, 'smooth')];
      return [K(S, 0, [ZF + 6, 7.5, 27], [ZF - 2, 3, -8], 46), K(S, 0.45, [ZF + 3.6, 4.0, 15], [ZF - 1.2, 2.5, -6], 44, 'smooth', { path: [[ZF + 6, 8, 24]] }),
      K(S, 0.7, [ZF + 3.4, 3.0, 12.5], [ZF - 0.2, 2.3, -6], 42), K(S, 1, [ZF + 3.6, 2.2, 12.2], [ZF + 2.6, 1.9, 4.2], 42, 'smooth')];
    case 'layanan': if (S.board) return TEMA === 'bank'
      ? [K(S, 0, [ZG + 2.5, 3.0, 9.5], [ZG + 8, 3.0, -4], 46), K(S, 0.5, [ZG + 6.9, 3.3, 3.2], [ZG + 7.4, 3.9, -5.7], 48, 'smooth'),
        K(S, 0.75, [ZG + 7.0, 3.2, 2.8], [ZG + 7.4, 3.9, -5.7], 47), K(S, 1, [ZG + 5.6, 2.1, 7.2], [ZG + 9.4, 1.5, -1.0], 42, 'smooth')]
      : [K(S, 0, [ZG - 6, 3.0, 14], [ZG - 15, 5.8, -12], 46), K(S, 0.5, [ZG - 13.4, 4.6, 0.8], [ZG - 15, 6.2, -12.15], 47, 'smooth', { path: [[ZG - 10.5, 4.2, 8.5]] }),
        K(S, 0.75, [ZG - 13.6, 4.4, 0.2], [ZG - 15, 6.2, -12.15], 46), K(S, 1, [ZG - 11.9, 2.2, 9.4], [ZG - 14.0, 1.5, 1.8], 42, 'smooth')];
      return TEMA === 'bank'
      ? [K(S, 0, [ZG + 0.8, 3.4, 15], [ZG, 2.6, -4], 46), K(S, 0.5, [ZG - 0.4, 2.3, 7.2], [ZG - 0.6, 1.9, -3], 42, 'smooth'),
        K(S, 0.72, [ZG + 3.6, 2.3, 6.4], [ZG + 4.2, 1.9, -3], 42), K(S, 1, [ZG + 2.0, 2.0, 8.8], [ZG + 1.8, 1.8, 2.8], 42, 'smooth')]
      : [K(S, 0, [ZG + 2, 3.0, 22], [ZG, 6.5, -6], 48), K(S, 0.5, [ZG + 0.5, 3.0, 15], [ZG, 6.8, -7], 44, 'smooth'),
        K(S, 0.75, [ZG - 0.4, 2.4, 13.5], [ZG - 0.6, 1.5, 4.2], 44, 'smooth'), K(S, 1, [ZG + 1.6, 2.0, 10.5], [ZG + 1.6, 1.6, 4.6], 42, 'smooth')];
    // jumlah gerai: maju pelan di trotoar kanan memandang deretan gerai di kiri, membelakangi pabrik (cerobong tak tampak);
    // kamera di trotoar, bukan di aspal, supaya tidak menembus mobil yang parkir
    case 'gerai': return [K(S, 0, [ZA + 1.2, 1.7, 1], [ZA - 5.5, 2.3, 28], 50), K(S, 1, [ZA + 1.0, 1.8, 7], [ZA - 5.5, 2.3, 34], 48, 'smooth')];
    case 'ekspor': return [K(S, 0, [ZC + 7, 3.6, 1], [ZC + 1, 4.0, -30], 46), K(S, 0.55, [ZC + 9, 13, -1], [ZC + 1, 4, -36], 46, 'smooth'), K(S, 1, [ZC + 5, 15, -2], [ZC, 13, -42], 44, 'smooth')];
    case 'bursa': return [K(S, 0, [ZD + 3, 2.4, 24], [ZD, 5, -4], 46), K(S, 0.6, [ZD + 1.2, 3.6, 15], [ZD, SCREEN.y, SCREEN.z], 42, 'smooth'), K(S, 1, [ZD + 0.6, 4.4, 11.5], [ZD, SCREEN.y, SCREEN.z], 40)];
    case 'info': { const X = ZX[S.zone]; return n % 2 === 0
      ? [K(S, 0, [X - 2.5, 3.2, 21], [X, 5.2, -3], 46), K(S, 1, [X - 0.6, 4.0, 15.6], [X, 4.3, SCREEN.z], 42, 'smooth')] // akhir cukup lebar: layar + warga
      : [K(S, 0, [X + 0.8, 4.2, 15], [X, 4.8, SCREEN.z], 42), K(S, 1, [X + 3, 5.5, 21], [X, 7.0, -4], 48, 'easeOut', { roll: 1.5 })]; }
    // penutup: satu gerakan mundur utuh dari wajah warga ke papan nama (tanpa maju dulu lalu berbalik = dua gerakan)
    // penutup: satu dorongan maju yang tenang dan berakhir dekat wajah Alvino melambai, sama seperti frame pertama, agar video terasa berputar (loop)
    case 'penutup': if (S.zone === 'K') return [K(S, 0, [ZK + 3.2, ROOF + 6.0, 24], [ZK, ROOF + 5.4, -3], 46), K(S, 1, [ZK + 0.7, ROOF + 1.95, 10.3], [ZK + 0.7, ROOF + 1.8, 6.6], 42, 'smooth')];
      if (!MAKAN) return [K(S, 0, [ZA + 2.6, 6.5, 26], [ZA, 4.6, -3], 46), K(S, 1, [ZA + 0.7, 1.95, 10.3], [ZA + 0.7, 1.8, 6.6], 42, 'smooth')];
      return [K(S, 0, [ZE + 3, 5.5, 17], [ZE, 2.6, -2], 48), K(S, 1, [ZE + 1.5, FLOOR + 1.95, 3.1], [ZE + 1.5, FLOOR + 1.8, -0.6], 42, 'smooth')];
  }
  return [K(S, 0, [ZA, 3, 20], [ZA, 4, 0], 46), K(S, 1, [ZA, 3, 18], [ZA, 4, 0], 46)];
};
const CAMS = new Map(SHOTS.map((S) => [S.i, camKeys(S)]));
// ketukan adegan khas: tiga momen (kamera menyentak, letupan, SFX) seperti adegan produk; adegan papan: kata muncul satu per satu
export const KHAS_U = [0.3, 0.55, 0.8];
const boardWords = (S) => String(S.text || '').split(/\s+/).filter(Boolean).length;
// job dari run.mjs membawa S.keys (saat kata kunci narasi diucapkan) dan S.reveal (saat kata papan diucapkan); job lama memakai jarak tetap
export const revealU = (S) => { if (S.reveal && S.reveal.length) return S.reveal; const n = Math.min(6, boardWords(S)); return Array.from({ length: n }, (_, k) => 0.15 + k * Math.min(0.1, 0.45 / Math.max(1, n))); };
const keysU = (S) => S.keys && S.keys.length ? S.keys : KHAS_U;
const khasBeats = (S) => (S.board ? revealU(S) : keysU(S)).map((u) => Math.round(S.a + u * (S.b - S.a)));
const evFrames = (S) => S.ev.map((u) => Math.round(S.a + u * (S.b - S.a)));
const EVK = new Set(['nama', 'peta', 'peringkat', 'usaha']);
const beats = (S) => EVK.has(S.kind) ? evFrames(S) : S.kind === 'produk' ? [0.33, 0.5, 0.67].map((u) => Math.round(S.a + u * (S.b - S.a)))
  : S.kind === 'tambang' || S.kind === 'layanan' ? khasBeats(S)
  : S.kind === 'bursa' ? litFrames(S) : S.kind === 'ekspor' ? stampFrames(S) : [];
const litFrames = (S) => { const n = String(JOB.company.ticker || '').replace(/[^A-Za-z0-9]/g, '').length || 4, f0 = Math.round(S.a + 0.62 * (S.b - S.a)), st = Math.max(5, Math.round(0.06 * (S.b - S.a))); return Array.from({ length: n }, (_, i) => f0 + i * st); };
const stampFrames = (S) => S.countries.slice(0, 3).map((_, i) => Math.round(S.a + (0.35 + i * 0.12) * (S.b - S.a)));
const KICKS = SHOTS.flatMap((S) => beats(S).map((f) => ({ f, a: 0.025 })));
// kamera tenang: tanpa zoom/potongan di tiap kata kunci (penekanan lewat tipografi kinetik di subs.py); hanya goyangan kamera tangan halus
const FLASH = SHOTS.filter((S, i) => i > 0 && zoneOf(S) !== zoneOf(SHOTS[i - 1])).map((S) => S.a);
const SHADOW = { H: [ZH, 2, 2], A: [ZA, 2, 2], B: [ZB, 1, 0.5], C: [ZC, 2, -10], D: [ZD, 3, 0], E: [ZE, 1, -0.5], F: [ZF, 3, -2], G: [ZG, 2, 0], I: [ZI, 3, 4], J: [ZJ, 3, 4], K: [ZK, ROOF + 2, 4] };
const BOARD_SHADOW = { tambang: [ZF - 21, 2, -3], layanan: TEMA === 'bank' ? [ZG + 8, 2, -1] : [ZG - 14, 2, -3] };
export const camAt = (f) => {
  // satu gerakan utuh per adegan, kecuali adegan yang kameranya mengikuti ketukan (produk, papan berketukan); pembuka mulai cepat
  { const S = shotAt(f); if (S.ep) { const c = EP.kamera(S, f); c.flash = 0; for (const a of FLASH) if (f >= a && f < a + 6) c.flash = (1 - (f - a) / 6) * 0.35; return c; } }
  const S = shotAt(f), beat = S.kind === 'produk' || ((S.kind === 'tambang' || S.kind === 'layanan') && S.board);
  // tanpa sentakan zoom di kata kunci (terbaca "zoom mendadak" oleh cek kamera halus); penekanan lewat tipografi & letupan
  const c = camFromKeys(CAMS.get(S.i), f, { kicks: beat ? KICKS : [], glide: beat ? null : S.kind === 'hook' || S.open ? 'bellOut' : 'bell' });
  // tanpa goyang tangan bolak-balik: ayunan sinus membuat kecepatan kamera naik-turun (stop-go) di cek kamera halus
  c.roll = c.roll || 0;
  // ayunan melingkar halus mengelilingi subjek (subjek tetap di tengah, latar bergeser): satu ayunan per adegan mengikuti
  // kurva yang sama dengan dorongan kamera, jadi gambar selalu hidup tanpa goyangan. Arah bergantian tiap adegan.
  if (!beat) {
    const L = Math.max(1, S.b - S.a), s = M[S.kind === 'hook' || S.open ? 'bellOut' : 'bell']((f - S.a) / L), A = clamp(L * 0.016, 1.8, 4.5) * (S.i % 2 ? -1 : 1);
    const fx = c.look[0] - c.pos[0], fz = c.look[2] - c.pos[2], n = Math.hypot(fx, fz) || 1, off = A * (s - 0.5);
    c.pos = [c.pos[0] - fz / n * off, c.pos[1], c.pos[2] + fx / n * off];
  }
  c.flash = 0; for (const a of FLASH) if (f >= a && f < a + 6) c.flash = (1 - (f - a) / 6) * 0.7;
  c.shadowAt = S.board ? BOARD_SHADOW[S.kind] : S.kind === 'peta' ? [ZH - 16, 2, -3] : S.kind === 'peringkat' ? [ZH + 16, 2, -3] : SHADOW[zoneOf(S)];
  return c;
};

// ---------- lens ----------
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const dofAt = (f) => {
  const S = shotAt(f), C = camAt(f), u = (f - S.a) / Math.max(1, S.b - S.a);
  if (S.ep) return EP.lensa(S, f);
  if (S.kind === 'produk') return u > 0.3 && u < 0.8 ? { focus: dist(C.pos, C.look), cinf: 9 } : { focus: dist(C.pos, [ZB, 1.8, 2]), cinf: 5 };
  if (S.open && u < 0.35) return { focus: dist(C.pos, S.zone === 'K' ? [ZK - 0.4, ROOF + 1.7, 4.2] : [ZX[S.zone] - 1.0, 1.7, 7.2]), cinf: 3 }; // wajah Alvino tajam
  if (S.zone === 'B' && S.kind === 'penutup') return { focus: dist(C.pos, u > 0.5 ? [ZB + 0.9, 1.7, 4.8] : [ZB, 1.6, 1.8]), cinf: 3 };
  if (S.zone === 'B' && S.kind !== 'produk' && !S.open) return { focus: dist(C.pos, [ZB, 1.6, 1.8]), cinf: 3 };
  if (S.open && S.zone === 'B') return { focus: dist(C.pos, [ZB, 1.6, 0.4]), cinf: 3 };
  if (S.open) return S.zone === 'K' ? { focus: dist(C.pos, [ZK, ROOF + SY, SZ]), cinf: lerp(0, 3, M.smooth(ramp(u, 0.5, 0.9))) } : { focus: dist(C.pos, [ZX[S.zone], SCREEN.y, SCREEN.z]), cinf: 3 };
  if (S.kind === 'penutup' && S.zone === 'K') return { focus: dist(C.pos, [ZK + 0.2, ROOF + 1.7, 5.4]), cinf: lerp(8, 0, M.smooth(ramp(u, 0.6, 0.9))) };
  if (S.kind === 'penutup') return { focus: MAKAN ? dist(C.pos, [ZE, FLOOR + 1.4, -1.2]) : dist(C.pos, [ZA + 0.2, 1.7, 5.4]), cinf: lerp(8, 0, M.smooth(ramp(u, 0.6, 0.9))) };
  if (S.board) return u > 0.3 && u < 0.85 ? { focus: dist(C.pos, C.look), cinf: 3 } : { focus: 20, cinf: 0 };
  if (S.kind === 'peta' || S.kind === 'peringkat' || S.kind === 'nama') return u > 0.25 ? { focus: dist(C.pos, C.look), cinf: 3 } : { focus: 20, cinf: 0 };
  if (S.kind === 'gerai') return { focus: dist(C.pos, [ZA - 1.0, 1.6, 16]), cinf: 3 };
  if (S.kind === 'bursa' || S.kind === 'info' || S.kind === 'usaha') return { focus: dist(C.pos, [ZX[S.zone], SCREEN.y, SCREEN.z]), cinf: 3 };
  return { focus: 20, cinf: 0 };
};

// ---------- world state ----------
// papan nama zona H: adegan nama membalik papan ke nama berikutnya tepat saat nama itu diucapkan (balik 10 frame: tutup lalu buka)
const sign2At = (S, f, glow) => {
  if (S.kind === 'sejarah' && SEJ === 'H') return { glow, ...(S.sub ? { sub: S.sub } : {}) };
  if (S.kind !== 'nama' || !S.names.length) return { glow: 0 };
  const ev = evFrames(S); let idx = 0; for (let k = 1; k < ev.length; k++) if (f >= ev[k]) idx = k;
  let flip = 0; for (let k = 1; k < ev.length; k++) { const d = f - ev[k]; if (d >= -5 && d < 5) { flip = q((d + 5) / 10, 2); if (d < 0) idx = k - 1; } }
  const nm = S.names[Math.min(idx, S.names.length - 1)], pulse = ev.some((x) => f >= x && f < x + 20) ? 1 : 0;
  return { name: nm.label, sub: nm.years, glow: pulse && nm.years ? 1 : 0, flip };
};
export const worldAt = (f) => {
  const S = shotAt(f), u = (f - S.a) / Math.max(1, S.b - S.a);
  const evN = EVK.has(S.kind) ? evFrames(S).filter((x) => f >= x).length : 0;
  const glow = S.kind === 'sejarah' && !S.open ? q(M.smooth(ramp(u, 0.55, 0.65)), 1) : S.kind === 'hook' || S.open ? q(M.smooth(ramp(u, 0.75, 0.85)), 1) : 0;
  const lit = S.kind === 'bursa' ? litFrames(S).filter((x) => f >= x).length : 0;
  const ek = SHOTS.find((x) => x.kind === 'ekspor');
  return {
    ep: S.ep ? EP.keadaan(S, f) : null,
    sign: { v: 0, flip: 0, glow, ...(S.kind === 'sejarah' && SEJ === 'A' && S.sub ? { sub: S.sub } : {}) },
    sign2: sign2At(S, f, glow),
    signK: { glow: S.open && S.zone === 'K' ? glow : 0, ...(S.open && S.zone === 'K' && S.sub ? { sub: S.sub } : {}) },
    map: S.kind === 'peta' && S.map ? { ...S.map, n: evN } : null,
    rank: S.kind === 'peringkat' && S.ranks ? { ...S.ranks, n: evN } : null,
    screen: S.kind === 'usaha' ? { mode: 'usaha', items: S.items, head: S.head, shown: evN } : { mode: S.kind === 'bursa' ? 'ticker' : 'text', text: S.open && f < S.a + 88 ? '' /* layar kosong selama teaser tampil */ : S.kind === 'info' || S.open ? S.text : (SHOTS.find((x) => x.kind === 'info') || {}).text || '', lit, tick: Math.floor(f / 2) },
    board: S.board ? { text: S.text, n: khasBeats(S).filter((x) => f >= x).length >= revealU(S).length ? 1e9 : khasBeats(S).filter((x) => f >= x).length }
      : { text: (SHOTS.find((x) => x.board) || {}).text || '' }, // papan teks di lokasi khas, kata muncul satu per satu
    carOff: S.kind === 'gerai', // adegan deretan gerai: mobil yang datang/parkir tidak menutupi gerai
    ship: ek && f > ek.a ? q(Math.max(0, f - ek.a - 20) * 0.045, 2) : 0,
    dig: S.kind === 'tambang' ? q(1.35 * Math.cos((f - S.a) * 0.045), 3) : 1.35, // ekskavator berayun: tumpukan batu bara <-> bak truk
    haul: S.kind === 'tambang' && !S.board ? q(Math.min(45, (f - S.a) * 0.22), 2) : 0, // truk angkut melintas di gambar lebar lalu keluar
    queue: S.kind === 'layanan' && !S.board ? 12 + khasBeats(S).filter((x) => f >= x).length : 12, // nomor antrean berganti tiap ketukan
    ride: S.kind === 'layanan' && !S.board ? q(Math.min(60, (f - S.a) * 0.3), 2) : 0, // motor kurir melintas
  };
};

// ---------- actors (2D cards) ----------
const R = (T, who, o, pos, extra = {}) => ({ who, o, key: who + JSON.stringify(o), draw: (p) => T.tokoh(p, who, o), x: pos[0], y: pos[1], z: pos[2], ...extra });
const live = (f, seed, o) => { const i = idle(f, seed); return { seed, blink: blinkAt(f, seed), bob: q(i.bob, 3), tilt: q(i.tilt, 1), headTilt: q(i.headTilt, 1), ...o }; };
const laughO = (f, s) => ({ bob: q(Math.abs(Math.sin((f + s) * 0.55)) * 0.022, 3), tilt: q(4 * Math.sin(f * 0.5 + s), 1) });
const stepO = (f, f0, s) => { const w = walk(f, f0, 1.0, 0.7); return { bob: q(Math.abs(Math.sin(w.phase * Math.PI * 2)) * 0.02, 3), tilt: q(3 * Math.sin(w.phase * Math.PI * 2 + s), 1), wk: q(w.phase, 2) }; };

const SWAP = {
  tambang: { hook: { pemuda: 'penambang', ibu: 'penambang2', anakSD: null }, sejarah: { pemuda: 'penambang', nenek: 'penambang2' }, penutup: { nenek: 'penambang', pemuda: 'penambang2' } },
  bank: { penutup: { nenek: 'petugas', pemuda: 'petugas2' } },
  digital: { hook: { ibu: 'kurir' }, penutup: { nenek: 'kurir' } },
};
export const actorsAt = (f, T) => {
  const S = shotAt(f), out = [], u = (f - S.a) / Math.max(1, S.b - S.a);
  if (S.ep) return EP.tokoh(S, f, T);
  const tint = S.light === 'golden' ? '#ffe0c4' : S.light === 'retro' ? '#f4e6cc' : S.light === 'night' ? '#b4c0e8' : S.light === 'server' ? '#dfe8ff' : '#ffffff';
  const A = (o, pos, ex = {}) => out.push(R(T, 'alvino:' + S.baju, live(f, 31, o), pos, { tint, ...ex })); // Alvino, pemandu cerita OnivLa
  const P = (who0, seed, o, pos, ex = {}) => { // warga di jalan depan papan nama diganti tokoh sesuai tema (penambang, petugas bank, kurir)
    const who = who0 in ((SWAP[TEMA] || {})[S.kind] || {}) ? SWAP[TEMA][S.kind][who0] : who0; if (!who) return;
    if (who !== who0 && o.L === 'phone') o = { ...o, L: 'hip' };
    out.push(R(T, who, live(f, seed, o), pos, { tint, ...ex })); };
  if (S.open && S.zone === 'K') { // pembuka di atap gedung malam: warga menatap papan nama bercahaya, Alvino menunjuk
    const ex = { ground: ROOF };
    A(u < 0.3 ? { R: 'wave', wv: q(f * 0.35, 1), expr: 'grin', facing: 0 } : u < 0.5 ? { R: 'head', expr: 'smile', facing: 1, look: 0.3 } : { R: 'point', L: 'hip', expr: 'grin', facing: 1, look: 0.6 }, [ZK - 0.4, ROOF, 4.2], ex);
    P('pemuda', 9, { L: 'phone', expr: u > 0.78 ? 'grin' : 'squint', facing: 1, look: 0.4 }, [ZK + 2.2, ROOF, 2.6], ex);
    P('ibu', 13, { expr: u > 0.78 ? 'grin' : 'smile', facing: -1, look: -0.3 }, [ZK - 2.6, ROOF, 2.2], ex);
    return out;
  }
  if (S.open) { // pembuka di ruang server / lobi: warga di depan layar besar
    const X = ZX[S.zone], hi = u > 0.78;
    A(hi ? { R: 'point', L: 'hip', expr: 'grin', facing: 1, look: 0.5 } : u < 0.3 ? { R: 'wave', wv: q(f * 0.35, 1), expr: 'grin', facing: 0 } : { R: 'head', expr: 'smile', facing: 1, look: 0.3 }, [X - 1.0, 0, 7.2]);
    P('pemuda', 9, hi ? { L: 'phone', R: 'thumb', expr: 'grin', facing: 1, look: 0.4 } : { L: 'phone', expr: 'squint', facing: 1, look: 0.6 }, [X - 2.0, 0, 4.0]);
    P('bapak', 4, hi ? { R: 'point', expr: 'shock', facing: -1, look: -0.4 } : { L: 'hip', R: 'hip', expr: 'neutral', facing: -1, look: -0.6 }, [X + 2.3, 0, 4.6]);
    return out;
  }
  switch (S.zone === 'B' && !S.open ? 'produk' : S.kind) { // adegan apa pun di kios memakai pemeran kios
    case 'hook':
      A(u < 0.5 ? { R: 'head', expr: 'smile', facing: 1, look: 0.3 } : { R: 'point', L: 'hip', expr: 'grin', facing: 1, look: 0.6 }, [ZA - 0.4, 0, 4.2]);
      P('pemuda', 9, { L: 'phone', expr: 'smile', facing: -1, ...stepO(f, S.a, 1) }, [ZA + 2.2, 0, q(2 + walk(f, S.a, 0.6).dist * 0.4, 2)]);
      P('ibu', 13, { expr: 'smile', facing: 1 }, [ZA - 2.6, 0, 2.2]);
      P('anakSD', 8, { L: 'wave', wv: q(f * 0.35, 1), expr: 'grin', facing: 1 }, [ZA + 1.2, 0, 3.0], { s: 0.82 });
      break;
    case 'sejarah':
      A(u < 0.55 ? { R: 'head', expr: 'smile', facing: 1, ...stepO(f, S.a, 3) } : { R: 'point', expr: 'yakin', facing: 1, look: 0.5 }, [SX - 2.2, 0, 9]);
      P('pemuda', 9, { expr: 'smile', facing: 0, ...stepO(f, S.a, 1) }, [SX - 5.3, 0, q(3 + walk(f, S.a, 0.9).dist, 2)]);
      P('bapak', 4, { expr: 'smile', facing: 0, ...stepO(f, S.a, 2) }, [SX + 5.4, 0, q(16 - walk(f, S.a, 0.7).dist, 2)]);
      P('nenek', 13, { expr: 'smile', facing: 1 }, [SX + 6.2, 0, 6]);
      break;
    case 'nama': case 'peta': case 'peringkat': { // momen = saat nama/wilayah/peringkat diucapkan: kaget sebentar, akhir adegan bersorak
      const ev = evFrames(S), nb = ev.filter((x) => f >= x).length, near = ev.some((x) => f >= x && f < x + 18), happy = nb >= ev.length && f >= (ev[ev.length - 1] || S.b) + 18;
      const wow = near && !happy, cheer = (seed, base) => happy ? { L: 'up', R: 'up', expr: 'laugh', facing: 0, ...laughO(f, seed) } : wow ? { ...base, expr: 'grin' } : base;
      if (S.kind === 'nama') { // warga di depan papan nama kota, Alvino menunjuk papan yang berganti
        A(happy ? { R: 'thumb', L: 'hip', expr: 'grin', facing: 1 } : wow ? { L: 'up', R: 'point', expr: 'shock', facing: 1, look: 0.5 } : { R: 'point', L: 'hip', expr: 'yakin', facing: 1, look: 0.4 }, [ZH - 1.0, 0, 7.2]);
        P('pemuda', 9, cheer(1, { L: 'phone', expr: nb > 1 ? 'grin' : 'squint', facing: 1, look: 0.4 }), [ZH - 2.0, 0, 4.0]);
        P('bapak', 4, cheer(5, { L: 'hip', R: nb > 1 ? 'point' : 'hip', expr: 'smile', facing: -1, look: -0.4 }), [ZH + 2.3, 0, 4.6]);
        P('anakSMA', 14, cheer(7, { expr: 'smile', facing: 0 }), [ZH + 0.3, 0, 6.2]);
      } else if (S.kind === 'peta') { // Alvino menunjuk papan peta
        A(wow ? { L: 'up', R: 'point', expr: 'shock', facing: -1, look: -0.5 } : happy ? { R: 'thumb', L: 'hip', expr: 'grin', facing: 1 } : { R: 'point', L: 'hip', expr: nb ? 'grin' : 'yakin', facing: -1, look: -0.5 }, [ZH - 15.31, 0, -4.74]);
        P('pemuda', 9, cheer(3, { L: 'phone', expr: 'smile', facing: -1, look: -0.4 }), [ZH - 12.4, 0, -3.6]);
      } else { // podium peringkat
        A(wow ? { L: 'up', R: 'point', expr: 'shock', facing: 1, look: 0.5 } : happy ? { L: 'up', R: 'up', expr: 'laugh', facing: 0, ...laughO(f, 9) } : { R: 'point', L: 'hip', expr: nb ? 'grin' : 'yakin', facing: 1, look: 0.4 }, [ZH + 15.6, 0, -2.6]);
        P('pemuda', 9, cheer(2, { L: 'phone', expr: 'smile', facing: -1, look: -0.3 }), [ZH + 19.6, 0, -1.8]);
        P('bapak', 4, cheer(6, { L: 'hip', expr: 'smile', facing: 1, look: 0.3 }), [ZH + 14.4, 0, -1.6]);
      }
      break;
    }
    case 'produk': {
      const happy = u > 0.8;
      if (S.kind !== 'produk') { // adegan cerita di kios (kedai kopi): pedagang melayani, pembeli datang, Alvino bercerita
        A(S.kind === 'penutup' && u > 0.6 ? { R: 'wave', wv: q(f * 0.35, 1), expr: 'grin', facing: 0 } : u > 0.75 ? { R: 'thumb', expr: 'grin', facing: 0 } : { R: 'point', L: 'hip', expr: 'yakin', facing: 1, look: 0.4 }, [ZB + 0.9, 0, 4.8]);
        P('pedagang', 11, { R: u > 0.5 ? 'lift' : 'hip', L: 'hip', expr: 'smile', facing: -1 }, [ZB + 0.6, 0, -0.9]);
        P('ibu', 13, { expr: 'smile', facing: 1, look: 0.4 }, [ZB - 1.4, 0, 2.3]);
        P('pemuda', 9, { L: 'phone', expr: u > 0.6 ? 'grin' : 'smile', facing: -1 }, [ZB + 1.7, 0, 2.5]);
        break;
      }
      if (u < 0.3 || u > 0.8) A(happy ? { L: 'up', R: 'belly', expr: 'laugh', facing: 1, ...laughO(f, 9) } : { R: 'point', expr: 'yakin', facing: 1, look: 0.4 }, [ZB + 0.9, 0, 4.8]);
      P('pedagang', 11, { R: u > 0.6 ? 'lift' : 'hip', L: 'hip', expr: u > 0.6 ? 'grin' : 'smile', facing: -1 }, [ZB + 3.0, 0, -0.9]);
      if (u > 0.29 && u < 0.86) break; // pembeli tidak terlihat saat kamera dekat rak
      P('ibu', 13, { expr: 'smile', facing: 1, look: 0.4 }, [ZB - 1.4, 0, 2.3]);
      P('anakSD', 8, happy ? { L: 'up', R: 'belly', expr: 'laugh', facing: -1, ...laughO(f, 3) } : { L: 'reach', expr: 'grin', facing: -1 }, [ZB - 0.3, 0, 2.7], { s: 0.82 });
      P('pemuda', 9, happy ? { R: 'thumb', expr: 'laugh', facing: -1, ...laughO(f, 7) } : { L: 'phone', expr: 'smile', facing: -1 }, [ZB + 1.7, 0, 2.5]);
      break;
    }
    case 'tambang': case 'layanan': { // adegan khas: reaksi di tiap ketukan, akhir adegan semua tertawa (seperti adegan produk)
      const bt = khasBeats(S), nb = bt.filter((x) => f >= x).length, near = bt.some((x) => f >= x && f < x + 18);
      const happy = S.board ? u > 0.82 : nb >= 3, wow = near && !happy;
      const AL = happy ? { L: 'up', R: 'belly', expr: 'laugh', facing: 0, ...laughO(f, 9) } : wow ? { L: 'up', R: 'point', expr: 'shock', facing: -1, look: -0.4 }
        : { R: 'point', L: 'hip', expr: nb ? 'grin' : 'yakin', facing: -1, look: -0.5 };
      const cheer = (seed, base) => happy ? { L: 'up', R: 'up', expr: 'laugh', facing: 0, ...laughO(f, seed) } : wow ? { ...base, expr: 'grin' } : base;
      const walkIn = (x0, x1, z, f0, dur) => { const k = clamp((f - f0) / dur); return [q(lerp(x0, x1, M.smooth(k)), 2), 0, z]; };
      const walking = (f0, dur) => f < f0 + dur ? stepO(f, f0, 4) : {};
      if (S.kind === 'tambang' && S.board) { // di depan papan informasi lokasi
        A(AL, [ZF - 20.6, 0, 0.6]);
        P('penambang', 23, cheer(1, { R: nb ? 'point' : 'hang', L: 'hip', expr: 'smile', facing: 1, look: 0.3 }), [ZF - 22.2, 0, -0.4]);
        P('penambang2', 24, cheer(5, { R: 'wave', wv: q(f * 0.35, 1), expr: 'smile', facing: -1, look: -0.2, ...walking(S.a, 60) }), walkIn(ZF - 16.5, ZF - 19.4, -1.0, S.a, 60));
      } else if (S.kind === 'tambang') { // tepi jalan tambang: ekskavator membongkar, truk lewat, pekerja datang
        A(AL, [ZF + 2.6, 0, 5.2]);
        P('penambang', 23, cheer(2, { R: 'wave', wv: q(f * 0.35, 1), expr: 'grin', facing: -1, look: -0.4 }), [ZF + 4.6, 0, 3.8]);
        P('penambang2', 24, cheer(6, { L: 'hip', R: nb ? 'thumb' : 'hang', expr: 'smile', facing: 1, look: 0.2, ...walking(S.a, 75) }), walkIn(ZF - 3.0, ZF + 0.6, 3.4, S.a, 75));
      } else if (S.board && TEMA === 'bank') { // pojok ATM dan layar informasi
        A(AL, [ZG + 8.2, 0, 1.0]);
        P('bapak', 4, cheer(3, { R: 'lift', expr: 'smile', facing: 1, look: 0.3 }), [ZG + 10.5, 0, -1.4]);
        P('pemuda', 9, cheer(7, { L: 'phone', R: nb ? 'thumb' : 'hang', expr: 'smile', facing: f < S.a + 60 ? 1 : -1, look: -0.3, ...walking(S.a, 60) }), walkIn(ZG + 5.6, ZG + 9.2, 0.2, S.a, 60));
      } else if (S.board) { // depan layar gedung: kurir mengantar paket
        A(AL, [ZG - 13.4, 0, 3.4]);
        P('kurir', 27, cheer(3, { R: 'lift', expr: 'smile', facing: 1, look: 0.3, ...walking(S.a, 70) }), walkIn(ZG - 18.5, ZG - 14.6, 2.0, S.a, 70));
        P('ibu', 13, cheer(8, { L: 'phone', R: nb ? 'thumb' : 'hang', expr: 'smile', facing: -1 }), [ZG - 14.0, 0, 0.6]);
      } else if (TEMA === 'bank') { // aula kantor cabang: nomor antrean berganti tiap ketukan, petugas memanggil
        P('petugas', 25, { R: near ? 'wave' : 'hang', wv: q(f * 0.4, 1), expr: happy ? 'laugh' : 'smile', facing: 0, ...(happy ? laughO(f, 4) : {}) }, [ZG + 0.0, 0.75, -3.3], { ground: 0.75 });
        P('petugas2', 26, { R: happy ? 'thumb' : 'hang', expr: happy ? 'grin' : 'smile', facing: 0, look: 0.2 }, [ZG + 4.33, 0.75, -3.3], { ground: 0.75 });
        P('ibu', 13, cheer(1, { expr: 'smile', facing: 0, look: -0.2 }), [ZG - 0.5, 0, -1.7]);
        P('bapak', 4, cheer(5, { L: 'hip', expr: 'smile', facing: -1 }), [ZG - 2.8, 0, 0.6]);
        P('pemuda', 9, cheer(7, { L: 'phone', expr: nb ? 'grin' : 'squint', facing: 1, look: 0.4 }), [ZG + 6.2, 0, 1.8]);
        A(AL, [ZG + 1.8, 0, 3.4]);
      } else { // jalan kota: ikon aplikasi meletup di papan layar, kurir melintas, warga memegang ponsel
        P('pemuda', 9, cheer(1, { L: 'phone', R: nb ? 'thumb' : 'hang', expr: 'grin', facing: 1, look: 0.3 }), [ZG - 1.4, 0, 5.0]);
        P('kurir', 27, cheer(4, { R: 'lift', expr: 'smile', facing: -1 }), [ZG + 2.9, 0, 3.6]);
        P('anakSMA', 14, cheer(5, { L: 'phone', expr: nb ? 'grin' : 'smile', facing: 0 }), [ZG + 0.3, 0, 3.3]);
        P('ibu', 13, cheer(8, { L: 'phone', expr: 'smile', facing: 1 }), [ZG + 4.4, 0, 2.8]);
        A(AL, [ZG + 1.4, 0, 5.6]);
      }
      break;
    }
    case 'gerai': { // warga berjalan di trotoar depan deretan gerai, Alvino di jalan menunjuk ke deretan gerai
      A(u < 0.35 ? { R: 'head', expr: 'smile', facing: 0 } : u < 0.7 ? { R: 'point', expr: 'yakin', facing: -1, look: -0.6 } : { R: 'thumb', L: 'hip', expr: 'grin', facing: 0 }, [ZA - 1.0, 0, 16]);
      P('pemuda', 9, { L: 'phone', expr: 'smile', facing: 0, ...stepO(f, S.a, 1) }, [ZA - 4.4, 0, q(34 - walk(f, S.a, 0.8).dist, 2)]);
      P('ibu', 13, { expr: 'smile', facing: 0, ...stepO(f, S.a, 2) }, [ZA - 4.8, 0, q(21 + walk(f, S.a, 0.6).dist, 2)]);
      P('bapak', 4, { expr: 'smile', facing: -1, look: -0.5 }, [ZA - 4.2, 0, 28]);
      P('anakSMA', 14, { L: 'phone', expr: 'grin', facing: 0, ...stepO(f, S.a, 3) }, [ZA - 3.4, 0, q(40 - walk(f, S.a, 0.7).dist, 2)]);
      break;
    }
    case 'ekspor':
      A(u < 0.5 ? { R: 'wave', wv: q(f * 0.4, 1), expr: 'grin', facing: -1 } : { L: 'up', R: 'point', expr: 'shock', facing: -1, look: -0.3 }, [ZC + 6.0, QUAY, -4.2]);
      P('workA', 21, { R: 'wave', wv: q(f * 0.35, 1), expr: 'grin', facing: -1 }, [ZC - 0.2, QUAY, -8.0]);
      P('workB', 22, { L: 'wave', wv: q(f * 0.3 + 1, 1), expr: 'smile', facing: -1 }, [ZC + 2.4, QUAY, -7.4]);
      break;
    case 'bursa': case 'info': case 'usaha': {
      const ZD = ZX[S.zone], hi = S.kind === 'bursa' ? f >= (litFrames(S).slice(-1)[0] || S.b) : S.kind === 'usaha' ? f >= (evFrames(S).slice(-1)[0] || S.b) : u > 0.5;
      A(hi ? { R: 'thumb', L: 'hip', expr: 'grin', facing: 1 } : { R: 'point', L: 'hip', expr: 'yakin', facing: 1, look: 0.4 }, [ZD - 1.0, 0, 7.2]);
      P('pemuda', 9, hi ? { L: 'phone', R: 'thumb', expr: 'grin', facing: 1, look: 0.4 } : { L: 'phone', expr: 'squint', facing: 1, look: 0.6 }, [ZD - 2.0, 0, 4.0]);
      P('bapak', 4, hi ? { R: 'point', expr: 'yakin', facing: -1, look: -0.4 } : { L: 'hip', R: 'hip', expr: 'neutral', facing: -1, look: -0.6 }, [ZD + 2.3, 0, 4.6]);
      P('anakSMA', 14, S.grow && hi ? { L: 'up', R: 'up', expr: 'laugh', facing: 0, ...laughO(f, 5) } : { expr: 'smile', facing: 0 }, [ZD + 0.3, 0, 6.2]);
      break;
    }
    case 'penutup': if (S.zone === 'K') { // malam di atap gedung: warga berkumpul di depan papan nama bercahaya
      const ex = { ground: ROOF };
      A(u < 0.6 ? { R: 'thumb', expr: 'laugh', facing: -1, ...laughO(f, 2) } : { R: 'wave', wv: q(f * 0.45, 1), expr: 'grin', facing: 0 }, [ZK + 0.7, ROOF, 6.6], ex);
      P('bapak', 4, { R: u > 0.4 ? 'thumb' : 'hang', expr: u > 0.3 ? 'laugh' : 'smile', facing: 1, ...(u > 0.3 && u < 0.7 ? laughO(f, 1) : {}) }, [ZK - 1.3, ROOF, 5.4], ex);
      P('ibu', 13, { expr: 'smile', facing: -1, look: -0.3 }, [ZK + 2.1, ROOF, 5.3], ex);
      P('pemuda', 9, { L: 'phone', R: 'thumb', expr: 'grin', facing: 1, look: 0.3 }, [ZK - 2.4, ROOF, 4.3], ex);
      P('nenek', 15, { expr: 'smile', facing: -1 }, [ZK + 1.1, ROOF, 4.4], ex);
      break;
    } else if (!MAKAN) { // warga berkumpul di depan papan nama, Alvino melambai
      A(u < 0.6 ? { R: 'thumb', expr: 'laugh', facing: -1, ...laughO(f, 2) } : { R: 'wave', wv: q(f * 0.45, 1), expr: 'grin', facing: 0 }, [ZA + 0.7, 0, 6.6]);
      P('bapak', 4, { R: u > 0.4 ? 'thumb' : 'hang', expr: u > 0.3 ? 'laugh' : 'smile', facing: 1, ...(u > 0.3 && u < 0.7 ? laughO(f, 1) : {}) }, [ZA - 1.3, 0, 5.4]);
      P('ibu', 13, { expr: 'smile', facing: -1, look: -0.3 }, [ZA + 2.1, 0, 5.3]);
      P('anakSD', 8, { L: 'up', expr: 'laugh', facing: 0, ...laughO(f, 4) }, [ZA - 0.3, 0, 5.9], { s: 0.82 });
      P('nenek', 15, { expr: 'smile', facing: -1 }, [ZA + 1.1, 0, 4.4]);
      P('pemuda', 9, { L: 'phone', R: 'thumb', expr: 'grin', facing: 1, look: 0.3 }, [ZA - 2.4, 0, 4.3]);
      break;
    } else {
      const ex = { ground: FLOOR };
      A(u < 0.6 ? { R: 'thumb', expr: 'laugh', facing: -1, ...laughO(f, 2) } : { R: 'wave', wv: q(f * 0.45, 1), expr: 'grin', facing: 0 }, [ZE + 1.5, FLOOR, -0.6], ex);
      P('bapak', 4, { R: u > 0.4 ? 'thumb' : 'hang', expr: u > 0.3 ? 'laugh' : 'smile', facing: 1, ...(u > 0.3 && u < 0.7 ? laughO(f, 1) : {}) }, [ZE - 1.25, FLOOR, -1.7], ex);
      P('ibu', 13, { expr: 'smile', facing: -1, look: -0.3 }, [ZE + 1.3, FLOOR, -1.8], ex);
      P('anakSD', 8, { L: 'up', expr: 'laugh', facing: 0, ...laughO(f, 4) }, [ZE - 0.2, FLOOR, -1.35], { ...ex, s: 0.82 });
      P('nenek', 15, { expr: 'smile', facing: -1 }, [ZE + 0.55, FLOOR, -2.3], ex);
      break;
    }
  }
  return out;
};

// ---------- 2D effects ----------
const FX = (key, draw, pos, s, extra = {}) => ({ key, draw, x: pos[0], y: pos[1], z: pos[2], s, blob: false, shadow: false, order: 5, ...extra });
const birds = (p, t) => { for (let i = 0; i < 5; i++) { const x = 120 + i * 85 + Math.sin(t * 6 + i) * 20, y = 400 + Math.sin(i * 2.1) * 80, w = Math.sin(t * 40 + i * 1.7) * 18;
  p.stroke([[x - 30, y - w], [x, y + 6], [x + 30, y - w]], 7); } };
const stamp = (p, str, rot) => { const g = p.g; g.save(); g.translate(300, 500); g.rotate(rot); g.lineWidth = 16; g.strokeStyle = '#d62828'; g.fillStyle = 'rgba(255,255,255,.92)';
  g.beginPath(); g.roundRect(-270, -85, 540, 170, 30); g.fill(); g.stroke(); g.font = '900 92px Poppins, "DejaVu Sans", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#d62828';
  let fs = 92; while (g.measureText(str).width > 470) { fs -= 4; g.font = `900 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`; } g.fillText(str, 0, 4); g.restore(); };
const globe = (p, spin, pins) => {
  const g = p.g; p.ell(300, 500, 230, 230, '#4aa3d8', 12);
  g.save(); g.beginPath(); g.ellipse(300, 500, 224, 224, 0, 0, 7); g.clip();
  const land = [[-0.9, -0.35, 70, 50], [-0.5, 0.1, 55, 85], [0.1, -0.4, 80, 45], [0.25, 0.05, 60, 70], [0.7, -0.25, 75, 55], [0.95, 0.45, 50, 32], [1.4, -0.1, 60, 60]];
  for (const [lx, ly, rx, ry] of land) { const a = lx + spin, x = 300 + Math.sin(a) * 220, vis = Math.cos(a); if (vis <= 0) continue;
    g.fillStyle = '#6fbf4a'; g.strokeStyle = '#241726'; g.lineWidth = 6; g.beginPath(); g.ellipse(x, 500 + ly * 220, rx * vis, ry, 0, 0, 7); g.fill(); g.stroke(); }
  g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 3; for (const k of [-0.5, 0, 0.5]) { g.beginPath(); g.ellipse(300, 500 + k * 220, 224 * Math.sqrt(1 - k * k), 14, 0, 0, 7); g.stroke(); }
  g.restore(); p.ell(240, 420, 50, 30, 'rgba(255,255,255,.35)', 0);
  pins.forEach(([a, b, t]) => { if (t <= 0) return; const x = 300 + a * 200, y = 500 + b * 200 - 30 * M.back(t); p.ell(x, y, 26 * t, 26 * t, '#d62828', 6); p.ell(x, y, 9 * t, 9 * t, '#ffffff', 0); });
};
const grow = (p, t) => { // tiga gedung tumbuh + panah naik (ilustrasi, tanpa angka)
  const H = [190, 300, 420]; for (let i = 0; i < 3; i++) { const k = M.back(clamp((t - i * 0.18) / 0.4)); if (k <= 0) continue; const x = 120 + i * 180, h = H[i] * k;
    p.poly([[x - 70, 860], [x + 70, 860], [x + 70, 860 - h], [x - 70, 860 - h]], ['#f2c13a', '#e2473d', '#2f8f5a'][i], 10);
    for (let r = 0; r < Math.floor(h / 70); r++) { p.poly([[x - 40, 830 - r * 70], [x - 8, 830 - r * 70], [x - 8, 800 - r * 70], [x - 40, 800 - r * 70]], '#ffffff', 5); p.poly([[x + 8, 830 - r * 70], [x + 40, 830 - r * 70], [x + 40, 800 - r * 70], [x + 8, 800 - r * 70]], '#ffffff', 5); } }
  const a = M.back(clamp((t - 0.6) / 0.3)); if (a > 0) { const g = p.g; g.save(); g.translate(300, 330); g.scale(a, a); p.poly([[-150, 60], [60, -120], [20, -150], [150, -170], [130, -40], [100, -80], [-110, 110]], '#9fd36a', 12); g.restore(); }
};

export const fxAt = (f, T) => {
  const S = shotAt(f), out = [], u = (f - S.a) / Math.max(1, S.b - S.a);
  if (S.ep) return EP.efek(S, f, T);
  const outdoor = S.kind === 'tambang' || (S.kind === 'layanan' && TEMA !== 'bank') || zoneOf(S) === 'H';
  if (S.zone !== 'K' && !S.open && (S.kind === 'sejarah' || S.kind === 'hook' || S.kind === 'penutup' || S.kind === 'ekspor' || outdoor)) {
    const t = q((f % 300) / 300, 3), base = S.kind === 'penutup' ? (MAKAN ? [ZE - 6, 7, -8] : [ZA - 8, 14, -6]) : S.kind === 'ekspor' ? [ZC - 6, 14, -30]
      : zoneOf(S) === 'H' ? [ZH - 8 + (S.kind === 'peringkat' ? 20 : S.kind === 'peta' ? -12 : 0), 14, -10] : S.kind === 'tambang' ? (S.board ? [ZF - 30, 13, -14] : [ZF - 8, 13, -10]) : S.kind === 'layanan' ? (S.board ? [ZG - 22, 14, -16] : [ZG - 8, 15, -10]) : [ZA - 8, 14, -6];
    out.push(FX('birds' + t, (p) => birds(p, t), [base[0] + t * 14, base[1] + t * 2, base[2]], 3.2));
  }
  if (S.kind === 'hook' || S.open) { const f0 = Math.round(S.a + 0.78 * (S.b - S.a)); if (f >= f0 && f < f0 + 16) { const t = q((f - f0) / 16, 2);
    const at = !S.open ? [ZA, SY - 2.8, SZ + 0.4] : S.zone === 'K' ? [ZK, ROOF + SY - 2.8, SZ + 0.4] : S.zone === 'B' ? [ZB, 2.4, 1.4] : [ZX[S.zone], SCREEN.y - 2.6, SCREEN.z + 0.5];
    out.push(FX('bh' + t, (p) => T.fxBurst(p, t, '#ffe27a'), at, 3.2, { burst: [t, '#ffe27a'] })); } }
  if (S.kind === 'produk') beats(S).forEach((f0, k) => { if (f >= f0 && f < f0 + 15) { const t = q((f - f0) / 15, 2), x = [-2.2, 0, 2.25][k]; out.push(FX('pk' + k + t, (p) => T.fxBurst(p, t, '#ffe27a'), [ZB + x, 1.25, -1.2], 0.55, { burst: [t, '#ffe27a'] })); } });
  if (S.kind === 'tambang' || S.kind === 'layanan') { // letupan di tiap ketukan adegan khas (kata papan / bongkar batu bara / antrean / ikon aplikasi)
    const BX = { tambang: [ZF - 22, 4.9, -8.1], layanan: TEMA === 'bank' ? [ZG + 7.4, 4.3, -5.4] : [ZG - 15, 6.5, -11.8] }[S.kind];
    const spots = S.board ? khasBeats(S).map(() => [BX, 2.4]) : S.kind === 'tambang' ? [[[ZF + 1.6, 3.8, -6.0], 3.2], [[ZF - 9, 3.4, -6.4], 3.2], [[ZF + 2.4, 2.4, 4.6], 1.6]]
      : TEMA === 'bank' ? [[[ZG, 4.4, -5.5], 2.4], [[ZG, 4.4, -5.5], 2.4], [[ZG + 1.4, 2.4, 2.6], 1.6]] : [[[ZG, 9.6, -7.0], 4.5], [[ZG, 7.4, -7.0], 4.5], [[ZG + 1.2, 2.4, 4.2], 1.6]];
    const cols = ['#ffe27a', '#9fd36a', '#7ad0ff', '#ff9a7a', '#ffe27a', '#c8a2ff'];
    khasBeats(S).forEach((f0, k) => { if (f >= f0 && f < f0 + 16 && spots[k]) { const t = q((f - f0) / 16, 2), [pos, sc] = spots[k];
      out.push(FX('kb' + k + t, (p) => T.fxBurst(p, t, cols[k % cols.length]), pos, sc, { burst: [t, cols[k % cols.length]] })); } });
  }
  if (S.kind === 'tambang' && !S.board) { // debu di belakang roda truk yang melintas
    const hx = ZF + 12 - Math.min(45, (f - S.a) * 0.22) + 3.2; if (hx > ZF - 25)
    for (let i = 0; i < 3; i++) { const t = ((f + i * 9) % 27) / 27;
      out.push(FX('du' + i + q(t, 2) + q(hx, 1), (p) => { p.g.globalAlpha = (1 - t) * 0.55; p.ell(300, 500, 260, 200, '#d9b48a', 0); }, [hx + t * 2.2, 0.6 + t * 0.9, -0.9 + (i - 1) * 0.8], 1.2 + t * 1.6)); } }
  if (S.kind === 'ekspor') {
    const sh = Math.max(0, f - S.a - 20) * 0.045;
    stampFrames(S).forEach((f0, k) => { if (f < f0) return; const kk = q(M.back(ramp(f, f0, f0 + 9)), 2), str = S.countries[k];
      out.push(FX('st' + k + kk, (p) => stamp(p, str, [-0.08, 0.06, -0.05][k]), [ZC + 1 + [-1.2, 1.0, -0.4][k], [12.5, 10.5, 8.5][k], -30 - sh], 3.0 * kk)); });
    if (u > 0.55) {
      const a = M.back(ramp(u, 0.55, 0.65)), spin = q((f - S.a) * 0.02, 2);
      const pins = [0.62, 0.68, 0.74, 0.8, 0.86, 0.92].map((v, i) => [[-0.55, 0.1, 0.45, 0.7, -0.2, 0.25][i], [-0.2, -0.45, 0.1, -0.4, 0.45, 0.6][i], q(clamp((u - v) / 0.04), 2)]);
      out.push(FX('gl' + q(a, 2) + spin + pins.map((p) => p[2]).join(), (p) => globe(p, spin, pins), [ZC, 9 + 4 * (1 - a), -44], 9 * a));
    }
  }
  if (EVK.has(S.kind)) { // letupan kecil di tiap momen (nama berganti, blok menyala, baris peringkat, ikon usaha)
    const pos = S.kind === 'nama' ? [[ZH, SY - 1.2, SZ + 0.5], 3.0] : S.kind === 'peta' ? [[ZH + MAPB.x + 0.4, MAPB.y, MAPB.z + 1.2], 2.6]
      : S.kind === 'peringkat' ? [[ZH + RANKB.x - 1.2, RANKB.y - 1, RANKB.z + 1.4], 2.6] : [[ZX[S.zone], SCREEN.y, SCREEN.z + 0.5], 2.4];
    const cols = ['#ffe27a', '#9fd36a', '#7ad0ff', '#ff9a7a', '#c8a2ff', '#ffe27a'];
    evFrames(S).forEach((f0, k) => { if (f >= f0 && f < f0 + 16) { const t = q((f - f0) / 16, 2); out.push(FX('ev' + k + t, (p) => T.fxBurst(p, t, cols[k % cols.length]), pos[0], pos[1], { burst: [t, cols[k % cols.length]] })); } });
  }
  if (S.kind === 'bursa') { const f0 = litFrames(S).slice(-1)[0]; if (f >= f0 && f < f0 + 16) { const t = q((f - f0) / 16, 2); out.push(FX('bs' + t, (p) => T.fxBurst(p, t, '#ffe27a'), [ZD, SCREEN.y - 2.8, SCREEN.z + 0.5], 4, { burst: [t, '#ffe27a'] })); } }
  if (S.kind === 'info' && S.grow) { const t = q(clamp((u - 0.2) / 0.6), 2); out.push(FX('gr' + t, (p) => grow(p, t), [ZX[S.zone], 8.7, -3.2], 4.2)); }
  if (S.kind === 'penutup' && S.zone === 'E') for (let i = 0; i < 4; i++) { const t = ((f + i * 17) % 50) / 50, x = [-1.05, -0.35, 0.35, 1.05][i];
    out.push(FX('stm' + i + q(t, 2), (p) => { p.g.globalAlpha = Math.sin(t * Math.PI) * 0.8; p.stroke([[300, 900], [270, 700], [330, 500], [290, 300]], 26, '#ffffff'); }, [ZE + x + Math.sin(t * 6 + i) * 0.03, FLOOR + 1.0 + t * 0.25, -0.45], 0.25)); }
  return out;
};
