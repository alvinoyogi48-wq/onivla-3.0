// Perencana adegan video OnivLa: satu adegan per KALIMAT narasi, jenis adegan dipilih dari isi kalimat,
// lalu kalimat berurutan yang jenisnya sama digabung. Semua teks di layar diambil dari kalimat naskah itu sendiri
// (nama, tahun, peringkat, bidang usaha, nama wilayah); tidak ada angka atau data karangan.
//
// Jenis adegan:
//   hook      pembuka umum (papan nama) bila kalimat pertama tidak punya adegan yang lebih cocok
//   sejarah   pendirian/masa lalu: papan nama + "SEJAK tahun" (hanya bila kalimatnya soal pendirian) atau dekade dari kalimat
//   nama      pergantian nama: papan nama berganti mengikuti nama + tahun di kalimat
//   peta      wilayah/blok/konsesi: papan peta ilustrasi pulau yang disebut, blok yang disebut menyala
//   peringkat daftar peringkat (mis. Forbes): papan peringkat + podium, baris muncul saat diucapkan
//   usaha     bidang usaha: ikon + label tiap bidang yang disebut, muncul satu per satu
//   bursa     kode saham di layar bursa
//   gerai     jumlah gerai/toko: jalan dengan deretan gerai, angka jumlahnya naik di layar
//   tambang / produk / layanan / ekspor   adegan khas tema (produksi, rak produk, layanan, pelabuhan)
//   info      kalimat lain: teks layar naskah di layar besar
//   penutup   paragraf terakhir
import { temaOf } from './tema.mjs';

export const COUNTRIES = ['Australia', 'Asia', 'Eropa', 'Afrika', 'Amerika', 'Timur Tengah', 'Jepang', 'Tiongkok', 'China', 'Korea', 'India', 'Malaysia', 'Singapura', 'Thailand', 'Vietnam', 'Filipina', 'Arab Saudi', 'Nigeria', 'Mesir', 'Belanda', 'Inggris', 'Jerman', 'Turki', 'Spanyol', 'Amerika Serikat'];
const NUMW = /^(satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|seratus|seribu|sejuta|semiliar|setengah|\d+)$/;
const ANGKA = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10, sebelas: 11, 'dua belas': 12 };
const PULAU = ['Kalimantan', 'Sumatera', 'Sumatra', 'Jawa', 'Sulawesi', 'Papua', 'Bali', 'Nusa Tenggara', 'Maluku'];
const FOODISH = /makan|minum|mi instan|tepung|minyak|susu|camilan|snack|kopi|\bteh\b|roti|bumbu|gula|beras|biskuit/i; // produk yang pantas di rak warung
const norm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const clean = (x) => String(x || '').replace(/\s+/g, ' ').trim();

/** Pecah teks jadi kalimat (titik/tanda tanya/seru diikuti spasi dan huruf besar/angka). Desimal "62,88" dan "1.393" aman. */
export function sentences(t) {
  return String(t || '').split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/).map((s) => s.trim()).filter(Boolean);
}

/** Nama-nama perusahaan di kalimat, berurutan, dengan tahun yang menyertainya ("2008–2022", "HINGGA 2024"). */
export function namesIn(t, company = '') {
  const found = [];
  const add = (label, at) => {
    label = clean(label.replace(/^PT\.?\s+/i, '').replace(/\s+Tbk\.?$/i, '').replace(/[.,;:]+$/, ''));
    if (label.length < 3 || /^(PT|Tbk|Ini|Itu|Kini|Dulu)$/i.test(label)) return;
    if (found.some((f) => f.label.toLowerCase() === label.toLowerCase())) return;
    found.push({ label, at });
  };
  for (const m of t.matchAll(/\bPT\.?\s+([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,5}?)\s+Tbk\b/g)) add(m[1], m.index);
  for (const m of t.matchAll(/\b(?:dulu|kini|menjadi|bernama|namanya|nama)\s+(?:PT\.?\s+)?([A-Z][\w&'-]+(?:\s+(?!Tbk\b)[A-Z][\w&'-]+){0,4})/g)) add(m[1], m.index + m[0].indexOf(m[1]));
  found.sort((a, b) => a.at - b.at);
  // tahun sesudah nama (sampai nama berikutnya)
  return found.map((f, i) => {
    const seg = t.slice(f.at, i + 1 < found.length ? found[i + 1].at : undefined);
    const r = seg.match(/\b((?:18|19|20)\d\d)\s*(?:sampai|hingga|s\.?d\.?|-|–)\s*((?:18|19|20)\d\d)\b/i);
    const u = !r && seg.match(/\b(?:sampai|hingga)\s+((?:18|19|20)\d\d)\b/i), p = !r && !u && seg.match(/\b(?:sejak|pada|tahun)\s+((?:18|19|20)\d\d)\b/i);
    return { label: f.label.toUpperCase(), years: r ? `${r[1]}–${r[2]}` : u ? `HINGGA ${u[1]}` : p ? p[1] : '' };
  }).filter((x, i, all) => !all.some((y, j) => j !== i && y.label.startsWith(x.label + ' ') && !x.years && j > i)); // "ALAMTRI" + "ALAMTRI RESOURCES ..." → yang lengkap
}

/** Peta: pulau, jumlah blok, blok yang disebut, nama tempat (dari kalimat). */
export function mapIn(t) {
  const island = PULAU.find((p) => new RegExp(`\\b${p}\\b`, 'i').test(t)) || '';
  const nb = t.match(/\b(\d+|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|dua belas)\s+blok\b/i);
  const hi = t.match(/\bblok\s+(\d+)\b/i);
  const places = [];
  for (const m of t.matchAll(/\b(Kalimantan|Sumatera|Sumatra|Jawa|Sulawesi|Papua|Nusa Tenggara)\s+(Timur|Barat|Selatan|Utara|Tengah)\b/g)) places.push(`${m[1]} ${m[2]}`);
  for (const m of t.matchAll(/\bdi\s+([A-Z][a-z]{3,}(?:\s+[A-Z][a-z]{3,})?)/g)) if (!PULAU.includes(m[1]) && !places.some((p) => p.includes(m[1])) && !/^(Indonesia|Jakarta)$/.test(m[1]) && !COUNTRIES.includes(m[1])) places.push(m[1]);
  const blocks = nb ? (ANGKA[nb[1].toLowerCase()] || Number(nb[1]) || 0) : 0;
  return { island: island === 'Sumatra' ? 'Sumatera' : island, blocks: Math.min(12, blocks), hi: hi ? Number(hi[1]) : 0, places: [...new Set(places)].slice(0, 3).map((p) => p.toUpperCase()) };
}

/** Peringkat: judul daftar (+tahun) dan baris "#angka WILAYAH" dari kalimat. */
export function ranksIn(t) {
  const forbes = /Forbes\s+Global\s+2000/i.test(t), yr = t.match(/\b(?:tahun|edisi)\s+((?:19|20)\d\d)\b/i);
  const title = forbes ? `FORBES GLOBAL 2000${yr ? ' · ' + yr[1] : ''}` : (t.match(/\bdaftar\s+([A-Z][\w ]{2,30}?)(?:\s+tahun|\s*,|\s*\.)/) || [])[1]?.toUpperCase() || 'PERINGKAT';
  const rows = [];
  for (const m of t.matchAll(/\bke-?\s?([\d.]+)\s+(?:di\s+)?(dunia|Indonesia|Asia Tenggara|Asia|nasional|ASEAN)\b/gi)) rows.push({ n: m[1].replace(/\.$/, ''), where: m[2].toUpperCase() });
  for (const m of t.matchAll(/\b(?:hanya|cuma)\s+(\w+)\s+perusahaan\s+([\w ]{3,40}?)\s+yang\s+masuk/gi)) rows.push({ n: String(ANGKA[m[1].toLowerCase()] || m[1]).toUpperCase(), where: `PERUSAHAAN ${m[2]}`.toUpperCase().slice(0, 34), count: true });
  return { title, rows: rows.slice(0, 3) };
}

/** Bidang usaha yang disebut: "mencakup A, B, C, hingga D". */
export function itemsIn(t) {
  const m = t.match(/\b(?:mencakup|meliputi|bergerak di(?:\s+bidang)?|terdiri (?:dari|atas)|antara lain|termasuk|seperti|produksi|memproduksi)\s+([^.]+)/i);
  if (!m) return [];
  return m[1].replace(/,?\s+(?:dengan|untuk|yang|sejak|pada|di)\s.*$/i, '').split(/\s*,\s*|\s+dan\s+|\s+hingga\s+|\s+serta\s+/i).map((x) => clean(x).replace(/^(juga|pula|hingga|dan|serta|sampai)\s+/i, '')).filter((x) => x.length >= 3)
    .map((x) => x.split(' ').slice(0, 3).join(' ').toUpperCase()).filter((x, i, a) => a.indexOf(x) === i).slice(0, 6);
}

const has = {
  nama: (t, names) => names.length >= 2 && /\b(nama|namanya|bernama|menjadi|kini|berganti|dulu|sebelum)\b/i.test(t),
  peta: (t) => /\bblok\b|\bwilayah\b|membagi|\bkonsesi\b|\bprovinsi\b|\bkabupaten\b/i.test(t),
  peringkat: (t) => /\bperingkat\b|\bForbes\b|\bdaftar\b|\branking\b|\burutan ke/i.test(t),
  bursa: (t, c) => c.ticker && /saham|bursa|\bBEI\b|\bIDX\b|melantai|go public|\bIPO\b|tercatat/i.test(t),
  usaha: (t) => itemsIn(t).length >= 2,
  produksi: (t) => /\b(memproduksi|produksi|menghasilkan|kapasitas)\b|\b(juta|ribu)\s+ton\b/i.test(t),
  ekspor: (t) => /ekspor|mancanegara|internasional|seluruh dunia|luar negeri/i.test(t.replace(/\bForbes\s+Global\s+2000\b|\bGlobal\s+2000\b/gi, ''))
    || (/\b(proyek|pabrik|kantor|cabang|beroperasi|pasar|anak usaha|perkebunan)\b|\bmembuka (gerai|toko|cabang|kedai)\b/i.test(t) && COUNTRIES.some((x) => x !== 'Asia' && new RegExp(`\\b${x}\\b`).test(t))), // usaha di negara lain
  // jumlah gerai/toko ("lebih dari 300 gerai"): jalan penuh deretan gerai + angka yang naik (bukan untuk cabang bank)
  gerai: (t) => /\b(gerai|gerainya|outlet|toko|tokonya|kedai)\b/i.test(t) && /\b\d[\d.]*\b(?!\s*(Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember))/i.test(t.replace(/\b(18|19|20)\d\d\b/g, '')),
  sejarah: (t) => /didirikan|berdiri|sejarah|awal mula|bermula|berawal|\b(18|19|20)\d\d(-an)?\b/i.test(t),
  tambang: (t) => /\b(tambang|tambangnya|pertambangan|menambang|batu ?bara|nikel|emas|bijih|mineral|energi|pembangkit|listrik|alat berat|cadangan)\b/i.test(t),
  bank: (t) => /\b(bank|perbankan|nasabah|tabungan|kredit|pinjaman|transaksi|ATM|cabang|rekening|layanan|simpanan|dana)\b/i.test(t),
  digital: (t) => /\b(aplikasi|pengguna|pengemudi|ojek|transportasi|pesan antar|belanja|e-?commerce|digital|platform|teknologi|mitra|pembayaran|layanan|online|daring)\b/i.test(t),
  produk: (t) => /\b(produk|produknya|merek|mereknya|makanan|minuman|camilan|toko|warung|ritel|pasar|konsumen|mi instan)\b/i.test(t),
};

/** Jenis adegan untuk satu kalimat. */
export function kindOf(t, tema, c = {}, first = false) {
  const names = namesIn(t, c.name);
  if (has.nama(t, names)) return 'nama';
  if (has.peta(t)) return 'peta';
  if (has.produksi(t)) return tema === 'tambang' ? 'tambang' : first ? 'hook' : has.usaha(t) ? 'usaha' : 'info'; // 'produksi' bukan rak produk; daftar produk → layar usaha
  if (has.peringkat(t)) return 'peringkat';
  if (has.bursa(t, c)) return 'bursa';
  if (has.usaha(t)) return 'usaha';
  if (has.ekspor(t)) return 'ekspor';
  if (has.gerai(t) && tema !== 'bank' && tema !== 'tambang') return 'gerai';
  if (has.sejarah(t)) return 'sejarah';
  if (first) return 'hook'; // kalimat pembuka yang hanya menyebut bidang usaha tetap dibuka dengan papan nama
  // induk usaha / pemilik / akuisisi: nama pemiliknya ditampilkan di layar besar (bukan loket atau rak)
  if (/\binduk (usaha|perusahaan)|\bdimiliki\b|\bdiakuisisi\b|\bmengakuisisi\b|\bpemegang saham\b|\bpemiliknya\b/i.test(t)) return 'info';
  if (tema === 'bank' && has.bank(t)) return 'layanan';
  if (tema === 'digital' && has.digital(t)) return 'layanan';
  if (tema === 'pangan' && has.produk(t)) return 'produk';
  if (tema === 'tambang' && has.tambang(t)) return 'tambang';
  return first ? 'hook' : 'info';
}

export function planSegments(job, words, frames) {
  const paras = job.narration.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const lines = job.lines.length === paras.length ? job.lines : paras;
  const counts = paras.map((p) => p.split(/\s+/).filter(Boolean).length);
  const c = job.company || {}, tema = temaOf(c.category), last = paras.length - 1;
  // 1) unit = kalimat (kata ucapan dipecah di tanda akhir kalimat; dipasangkan dengan kalimat naskah bila jumlahnya sama)
  const units = []; let k = 0;
  paras.forEach((p, i) => {
    const pw = words.slice(k, k + counts[i]); k += counts[i];
    const ls = sentences(lines[i]), ws = [];
    let cur = []; for (const w of pw) { cur.push(w); if (/[.!?]["')”]*$/.test(w.w)) { ws.push(cur); cur = []; } } if (cur.length) ws.push(cur);
    if (i < last && ls.length > 1 && ls.length === ws.length) ls.forEach((t, j) => units.push({ para: i, t, words: ws[j] }));
    else units.push({ para: i, t: String(lines[i] || ''), words: pw });
  });
  // 2) jenis per kalimat; kalimat berurutan dengan jenis sama digabung
  const segs = [];
  units.forEach((u, n) => {
    const kind = u.para === last ? 'penutup' : kindOf(u.t, tema, c, n === 0);
    const prev = segs[segs.length - 1];
    // kalimat sejenis digabung hanya bila gabungannya pendek (≤ 9 detik) dan adegannya tidak membawa data sendiri;
    // adegan panjang yang sama terus terasa monoton.
    const span = prev && prev.words.length && u.words.length ? (u.words[u.words.length - 1].e ?? u.words[u.words.length - 1].s) - prev.words[0].s : 0;
    if (prev && prev.kind === kind && !['hook', 'usaha', 'ekspor', 'nama', 'peta', 'peringkat'].includes(kind) && span <= 9) { prev.line += ' ' + u.t; prev.words.push(...u.words); prev.paras.add(u.para); return; }
    segs.push({ kind, line: u.t, words: [...u.words], paras: new Set([u.para]) });
  });
  // 3) waktu, teks layar, data adegan
  segs.forEach((s, i) => { s.a = i === 0 ? 0 : Math.max(0, Math.round((s.words[0]?.s ?? 0) * 30) - 3); });
  segs.forEach((s, i) => { s.b = i < segs.length - 1 ? segs[i + 1].a - 1 : frames - 1; });
  // teks layar: dicocokkan ke paragraf yang menyebutkannya (naskah kadang memberi teks layar untuk pembuka juga);
  // bila tidak ada yang cocok sama sekali, urutan lama dipakai (teks ke-1 untuk poin pertama).
  const scrOf = (() => { const ons = (job.onscreen || []).map(String), toks = (x) => x.split(/\s+/).map(norm).filter((w) => w.length >= 3 || /^\d+$/.test(w));
    // kata cocok juga bila awalannya sama ("gerai" ↔ "gerainya"); angka harus persis
    const pw = paras.map((p, i) => toks(String(lines[i] || p))), hit = (w, x) => w === x || (!/^\d+$/.test(w) && w.length >= 4 && x.startsWith(w));
    const score = (o, i) => toks(o).filter((w) => pw[i].some((x) => hit(w, x))).length;
    if (!ons.some((o) => paras.some((_, i) => score(o, i) > 0))) return (pi) => ons[pi - 1];
    const map = {}, used = new Set();
    // pasangan paling cocok dipasang lebih dulu (bukan urut paragraf), seri → urutan lama (teks ke-j untuk paragraf j+1)
    const pairs = []; paras.forEach((_, i) => ons.forEach((o, j) => { const sc = score(o, i); if (sc > 0) pairs.push([sc, j === i - 1 ? 1 : 0, i, j]); }));
    pairs.sort((x, y) => y[0] - x[0] || y[1] - x[1] || x[2] - y[2]);
    for (const [, , i, j] of pairs) if (!(i in map) && !used.has(j)) { map[i] = ons[j]; used.add(j); }
    return (pi) => map[pi]; })();
  const shown = new Set();
  const planned = segs.filter((s) => s.b > s.a).map((s) => {
    const L = Math.max(1, s.b - s.a), uOf = (w) => Math.round(((w.s * 30 - s.a) / L) * 1000) / 1000, t = s.line;
    // teks layar: milik paragraf kalimat ini (sekali saja), atau 5 kata pertama kalimat
    const pi = [...s.paras][0], scr = scrOf(pi);
    const text = scr && !shown.has(pi) ? (shown.add(pi), scr) : t.split(/\s+/).slice(0, 5).join(' ');
    // saat sebuah kata/frasa diucapkan (kata ke-3 huruf pertama cocok); null bila tidak ditemukan
    let after = -1;
    const when = (phrase) => { const toks = String(phrase).split(/\s+/).map(norm).filter((x) => x.length >= 3); if (!toks.length) return null;
      const j = s.words.findIndex((w, j) => j > after && (norm(w.w).startsWith(toks[0]) || (norm(w.w).length >= 3 && toks[0].startsWith(norm(w.w)))));
      if (j < 0) return null; after = j; return uOf(s.words[j]); };
    // awal sebutan urutan ("ke-1.393" atau ucapan "ke-seribu ...") supaya baris peringkat muncul saat angkanya mulai diucapkan
    const ordinal = () => { const j = s.words.findIndex((w, j) => j > after && /^ke(-\S|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas)/i.test(w.w)); if (j < 0) return null; after = j; return uOf(s.words[j]); };
    const spread = (n, a = 0.2, b = 0.78) => Array.from({ length: n }, (_, i) => Math.round((a + (n > 1 ? (b - a) * i / (n - 1) : 0)) * 1000) / 1000);
    const fill = (us) => { const sp = spread(us.length); let lastU = 0.05; return us.map((u, i) => { const v = u != null && u > lastU && u < 0.95 ? u : Math.max(lastU + 0.06, sp[i]); lastU = v; return Math.round(Math.min(0.95, v) * 1000) / 1000; }); };
    const out = { kind: s.kind, a: s.a, b: s.b, line: t, text,
      countries: s.kind === 'ekspor' ? COUNTRIES.filter((x) => new RegExp(`\\b${x}\\b`, 'i').test(t)).slice(0, 3).map((x) => x.toUpperCase()) : [],
      grow: /tumbuh|berkembang|ekspansi|mengembangkan|terbesar|memperluas/i.test(t) };
    if (s.kind === 'nama') { out.names = namesIn(t, c.name).slice(0, 4); out.ev = fill(out.names.map((n) => when(n.label))); }
    if (s.kind === 'peta') { // ev[0]: pulau + wilayah muncul, ev[1]: kotak blok muncul ("... blok"), ev[2]: blok yang disebut menyala ("Blok 8")
      out.map = mapIn(t); const e0 = when(out.map.island || 'wilayah'), e1 = when('blok'), e2 = out.map.hi ? when('blok') : null;
      out.ev = fill(out.map.hi ? [e0, e1, e2] : [e0, e1]); }
    if (s.kind === 'peringkat') { out.ranks = ranksIn(t); out.ev = fill([when(out.ranks.title.split(' ')[0]), ...out.ranks.rows.map((r) => r.count ? when('hanya') : ordinal() ?? when(r.where.split(' ')[0]))]); }
    if (s.kind === 'usaha') { out.items = itemsIn(t); out.ev = fill(out.items.map((x) => when(x)));
      out.head = /produksi|memproduksi|\bproduk/i.test(t) ? 'PRODUK' : /\bmerek/i.test(t) ? 'MEREK' : /anak (perusahaan|usaha)/i.test(t) ? 'ANAK USAHA' : 'BIDANG USAHA';
      // Daftar nama diri (anak usaha, merek) → papan nama di jalan yang berganti tiap nama diucapkan; daftar produk → toko.
      // Layar "bidang usaha" berturut-turut terasa monoton, jadi tempatnya dibuat berbeda.
      const proper = out.items.length >= 2 && out.items.every((x) => new RegExp(`\\b${x.split(' ')[0].charAt(0)}${x.split(' ')[0].slice(1).toLowerCase()}`).test(t));
      if ((out.head === 'ANAK USAHA' || out.head === 'MEREK') && proper) {
        out.kind = 'nama'; out.names = out.items.slice(0, 4).map((label) => ({ label, years: out.head })); delete out.items;
      } else if (out.head === 'PRODUK' && (tema === 'pangan' || (tema === 'kota' && FOODISH.test(t)))) { out.kind = 'produk'; delete out.items; delete out.ev; }
      // produk bank/aplikasi/tambang (mis. "Allo Apps dan paylater") tetap di layar daftar produk, bukan rak warung
    }
    if (s.kind === 'sejarah') { // papan "SEJAK tahun" hanya untuk kalimat pendirian; selain itu dekade/tahun dari kalimat
      const founded = /didirikan|berdiri/i.test(t) || (c.year && new RegExp(`\\b${c.year}\\b`).test(t));
      const yr = t.match(/\b((?:18|19|20)\d\d(?:-an)?)\b/i);
      out.sub = founded && c.year ? `SEJAK ${c.year}` : yr ? (/-an$/i.test(yr[1]) ? `ERA ${yr[1].toUpperCase()}` : `TAHUN ${yr[1]}`) : '';
      out.founded = !!founded;
    }
    keysFor(out, s.words, L, uOf);
    return out;
  });
  // adegan sejenis berturut-turut: nomor urut untuk sudut kamera bergantian
  planned.forEach((s, i) => { s.v = i > 0 && planned[i - 1].kind === s.kind ? planned[i - 1].v + 1 : 0; });
  return planned;
}

// Ketukan mengikuti narasi: momen animasi jatuh saat kata kunci diucapkan (kata teks layar, nama diri, awal sebutan angka).
function keysFor(s, ws, L, uOf) {
  const scr = String(s.text || '').split(/\s+/).map(norm).filter((x) => x.length >= 3);
  const hit = (w) => { const v = norm(w.w); return v.length >= 3 && scr.some((x) => x.startsWith(v) || v.startsWith(x)); };
  const cand = ws.map((w, j) => {
    const prev = ws[j - 1], v = norm(w.w), isNum = NUMW.test(v), prevNum = prev && NUMW.test(norm(prev.w));
    const score = hit(w) ? 4 : isNum && !prevNum ? 3 : j > 0 && /^\p{Lu}/u.test(w.w) && !/[.!?]$/.test(prev.w) ? 2 : 0;
    return { u: uOf(w), score };
  }).filter((c) => c.score && c.u >= 0.08 && c.u <= 0.9).sort((x, y) => y.score - x.score || x.u - y.u);
  const keys = [], gap = Math.max(24, 0.2 * L);
  for (const c of cand) if (keys.length < 3 && keys.every((k) => Math.abs(k - c.u) * L >= gap)) keys.push(c.u);
  for (const d of [0.3, 0.55, 0.8, 0.12, 0.42, 0.68, 0.9]) if (keys.length < 3 && keys.every((k) => Math.abs(k - d) * L >= gap)) keys.push(d);
  s.keys = keys.sort((x, y) => x - y).map((u) => Math.round(u * 1000) / 1000);
}
