// Baju Alvino per klip, dipilih dari tempat adegan dan isi kalimat. Hanya bajunya yang berganti: wajah, rambut, ikat kepala, dan tempelan
// merah-putih selalu sama (gambarnya di web/tokoh.js, BAJU). Klip pembuka dan penutup memakai jaket hitam khasnya, supaya Alvino
// langsung dikenali dan bingkai akhir menyambung ke bingkai awal.
export const DAFTAR_BAJU = ['jaket', 'kantor', 'pabrik', 'tambang', 'proyek', 'kedai', 'batik', 'jadul', 'hoodie', 'lab', 'tani', 'santai'];
// urutan = prioritas: tempat yang jelas dulu, lalu kegiatan
const ATURAN = [
  ['tambang', /\btambang\b|pertambangan|menambang|batu ?bara|\bnikel\b|\bbijih\b|\bsmelter\b|kilang|pengeboran|\bmigas\b/i],
  ['lab', /laborator|farmasi|\bobat\b|obat-obatan|\bvaksin\b|rumah sakit|\bklinik\b|kesehatan|\bjamu\b/i],
  ['tani', /perkebunan|\bkebun\b|\bsawit\b|\bpetani\b|pertanian|\bsawah\b|peternak|\bpanen\b/i],
  ['pabrik', /\bpabrik\b|\bproduksi\b|memproduksi|\bmesin\b|\bmerakit\b|perakitan|manufaktur|\bkaleng\b/i],
  ['kedai', /\bkopi\b|\bkedai\b|\bkafe\b|\bbarista\b|restoran|rumah makan|\bdapur\b|\bgerai\b|\bwarung\b|\broti\b|\bmenu\b/i],
  ['kantor', /\bsaham|\bbursa\b|\bIPO\b|akuisisi|mengakuisisi|investasi|investor|\bbank\b|\bnasabah\b|\bdirektur\b|\blaba\b|pendapatan|\bmerger\b/i],
  ['proyek', /properti|perumahan|konstruksi|jalan tol|\bgedung\b|apartemen|pelabuhan|proyek|\bekspor\b|bandara/i],
  ['santai', /\bpantai\b|\bwisata\b|\bhotel\b|\bresor\b|liburan|\bpulau\b/i],
  ['hoodie', /aplikasi|digital|teknologi|internet|\bonline\b|startup|e-?commerce|\bserver\b/i],
];
const JENIS = { tambang: 'tambang', produk: 'kedai', bursa: 'kantor', ekspor: 'proyek', gerai: 'kedai', nama: 'batik', sejarah: 'jadul' };
const TEMA = { pangan: 'kedai', tambang: 'tambang', bank: 'kantor', digital: 'hoodie' };

/** Baju untuk satu klip: s.baju (ditentukan sendiri) > pembuka/penutup > tempat adegan > kata di kalimat > tema perusahaan. */
export function bajuUntuk(s, tema = 'kota') {
  if (DAFTAR_BAJU.includes(s.baju)) return s.baju;
  if (s.kind === 'hook' || s.kind === 'penutup') return 'jaket';
  if (s.kind === 'tambang' || s.kind === 'bursa' || s.kind === 'produk' && tema === 'pangan') return JENIS[s.kind];
  const t = `${s.line || ''} ${s.text || ''}`, r = ATURAN.find(([, re]) => re.test(t));
  return r ? r[0] : JENIS[s.kind] || TEMA[tema] || 'jaket';
}
export const pasangBaju = (segs, tema) => segs.map((s) => ({ ...s, baju: bajuUntuk(s, tema) }));
