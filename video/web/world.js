// Dunia template video perusahaan OnivLa (data dari job.json). Lima lokasi berjajar di sumbu x:
// A jalan Jakarta 1990 (x=0), B warung (x=60), C pelabuhan (x=-70), D gedung bursa (x=130), E teras rumah (x=190),
// F tambang terbuka (x=260, hanya untuk tema 'tambang'), G layanan (x=330: aula bank untuk tema 'bank', jalan kota digital untuk tema 'digital'),
// H kota (x=400), I ruang server (x=470), J lobi kantor (x=540), K atap gedung malam (x=720, lantai atap setinggi ROOF).
// Semua produk generik: tanpa logo atau merek di kemasan.
import { JOB } from './job.js';
import { bangun as bangunEpisode } from './episode.js';
export const ZA = 0, ZB = 60, ZC = -70, ZD = 130, ZE = 190, ZF = 260, ZG = 330, ZH = 400;
// lokasi tambahan: I ruang server, J lobi kantor (keduanya punya layar dinding di posisi SCREEN), K atap gedung malam (lantai atap di y = ROOF)
export const ZI = 470, ZJ = 540, ZK = 720, ROOF = 30;
export const SIGN = { y: 6.2, z: -3.6 };
export const SCREEN = { y: 5.4, z: -3.45 };
export const QUAY = 1.2, FLOOR = 0.3;
// zona H: papan peta (kiri) dan papan peringkat (kanan), relatif terhadap ZH; menghadap ke tengah
export const MAPB = { x: -18, y: 5.0, z: -6, rot: 0.3 }, RANKB = { x: 18, y: 6.2, z: -7.5, rot: -0.3 };

export function build(ctx) {
  const { THREE, scene, M, toon, texM, add, box, tbox, P, water } = ctx;
  const world = new THREE.Group(); scene.add(world);
  const canvasTex = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { c, g: c.getContext('2d'), t }; };
  const flat = (t) => new THREE.MeshToonMaterial({ gradientMap: ctx.grad, map: t });
  const C = (c) => toon({ color: c });

  // ---------- shared materials ----------
  const paving = texM(P.stone(21, 32, 10, 78, 128, 128), 1, 1); paving.map.repeat.set(14, 14);
  const asphalt = C('#5b5a5f'), lineW = C('#f1efe6'), darkWin = C('#2b2430'), glass = C('#5f86a8');
  const leaf = C('#4f8a3a'), leaf2 = C('#6aa246'), pole = C('#2d3a3a'), roofRed = C('#a8432f'), woodM = M.wood;
  const lawn = texM(P.grass(6), 1, 1); lawn.map.repeat.set(10, 10);
  const far = add(new THREE.CircleGeometry(900, 48), M.hillFar, 0, -0.05, 0, world, { cast: false }); far.rotation.x = -Math.PI / 2;
  const groundPlane = (mat, w, d, x, z, y = 0) => { const g = add(new THREE.PlaneGeometry(w, d), mat, x, y, z, world, { cast: false }); g.rotation.x = -Math.PI / 2; return g; };
  const tree = (x, z, s = 1, y = 0) => { const t = new THREE.Group(); t.position.set(x, y, z); world.add(t); add(new THREE.CylinderGeometry(0.22 * s, 0.32 * s, 2.6 * s, 8), M.trunk, 0, 1.3 * s, 0, t);
    const r = P.rng(Math.abs(x * 7 + z * 13) | 0); for (let k = 0; k < 4; k++) add(new THREE.SphereGeometry((1.2 + r() * 0.6) * s, 12, 10), k % 2 ? leaf : leaf2, (r() - 0.5) * 1.8 * s, (3.0 + r() * 1.2) * s, (r() - 0.5) * 1.8 * s, t); };
  const lamp = (x, z) => { add(new THREE.CylinderGeometry(0.08, 0.12, 4.2, 8), pole, x, 2.1, z, world); add(new THREE.SphereGeometry(0.26, 12, 8), C('#fff2c4'), x, 4.35, z, world); };
  const wallCols = ['#f2d6a8', '#cfe3d2', '#f4c7b5', '#e9e4d2', '#c9d8ee', '#f0e0a0'];
  // etalase lantai dasar: ruang toko terang (rak + lampu hangat + pintu kaca), bukan kotak gelap
  const front = canvasTex(512, 256); { const g = front.g; g.fillStyle = '#f3e2c2'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#fff6dc'; for (const x of [96, 256, 416]) { g.beginPath(); g.ellipse(x, 18, 36, 10, 0, 0, 7); g.fill(); }
    g.fillStyle = '#b98a5a'; for (const y of [86, 146, 206]) { g.fillRect(14, y, 190, 8); g.fillRect(308, y, 190, 8); }
    const cols = ['#d6533a', '#3c8f5a', '#e2a93b', '#4a78b8', '#9a5ab8']; let k = 0;
    for (const y of [86, 146, 206]) for (let x = 20; x < 200; x += 26) { g.fillStyle = cols[k++ % 5]; g.fillRect(x, y - 30, 18, 30); g.fillRect(x + 294, y - 30, 18, 30); }
    g.fillStyle = '#7d8f9c'; g.fillRect(212, 40, 88, 216); g.fillStyle = '#cfe1ea'; g.fillRect(220, 48, 72, 208);
    g.strokeStyle = '#4b3a2e'; g.lineWidth = 10; g.strokeRect(5, 5, 502, 246); front.t.needsUpdate = true; }
  const frontM = flat(front.t);
  const shop = (x, z, rot, w, seed) => {
    const rh = P.rng(seed), g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; world.add(g);
    const h = 5 + rh() * 3, d = 7, col = wallCols[(rh() * wallCols.length) | 0];
    add(tbox(w, h, d, 2), texM(P.plaster(30 + seed, 40), 1, 1, col), 0, h / 2, 0, g);
    for (let i = 0; i < Math.floor(w / 2.2); i++) add(box(1.1, 1.3, 0.1), darkWin, -w / 2 + 1.2 + i * 2.2, h * 0.68, d / 2 + 0.03, g, { cast: false });
    add(box(w * 0.8, 2.2, 0.1), [darkWin, darkWin, darkWin, darkWin, frontM, darkWin], 0, 1.1, d / 2 + 0.03, g, { cast: false });
    add(tbox(w + 0.4, 0.25, 1.6, 1), roofRed, 0, 2.7, d / 2 + 0.7, g);
    const rf = add(new THREE.ConeGeometry(Math.hypot(w, d) / 2 + 0.4, 2, 4), roofRed, 0, h + 1, 0, g); rf.rotation.y = Math.PI / 4; rf.scale.set(w / Math.hypot(w, d) * 1.414, 1, d / Math.hypot(w, d) * 1.414);
  };

  // ---------- alat bantu bersama (tambang, kendaraan, papan teks) ----------
  const yel = C('#f2b417'), dark = C('#3a3a3e'), steel = C('#6b6f78'), coal = C('#2b2b31'), coal2 = C('#44444c');
  const rockCols = ['#b07a4c', '#c8935e', '#98683f', '#bb8555', '#a4713f'];
  const pile = (x, z, r, h) => { add(new THREE.ConeGeometry(r, h, 18), coal, x, h / 2, z, world); const rr = P.rng((x * 31 + z * 7) | 0);
    for (let i = 0; i < 14; i++) { const a = rr() * 6.28, d = r * (0.3 + rr() * 0.75); add(new THREE.DodecahedronGeometry(0.16 + rr() * 0.18), i % 2 ? coal : coal2, x + Math.cos(a) * d, Math.max(0.12, h * (1 - d / r)), z + Math.sin(a) * d, world); } };
  // truk angkut tambang (dump truck), tanpa logo
  const truck = (x, z, rot, load) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; world.add(g);
    add(tbox(2.8, 0.6, 6.6, 1), dark, 0, 1.25, 0, g);
    add(tbox(2.8, 2.0, 1.7, 1), yel, 0, 2.4, -2.4, g); add(box(2.2, 0.8, 0.04), glass, 0, 2.8, -3.26, g, { cast: false });
    add(tbox(3.1, 1.5, 4.4, 1), yel, 0, 2.45, 0.9, g); add(box(3.2, 0.25, 0.3), C('#d89a10'), 0, 3.25, -1.25, g);
    for (const [wx, wz] of [[-1.35, -2.3], [1.35, -2.3], [-1.35, 1.6], [1.35, 1.6]]) add(new THREE.CylinderGeometry(0.95, 0.95, 0.7, 18), C('#1e1e22'), wx, 0.95, wz, g).rotation.z = Math.PI / 2;
    let heap = null; if (load) { heap = add(new THREE.SphereGeometry(1.5, 14, 8), coal, 0, 3.1, 0.9, g); heap.scale.set(0.95, 0.42, 1.35); }
    return { g, heap }; };
  // tebing tambang berundak dengan lapisan batu bara
  // tebing tambang berundak dengan lapisan batu bara: tiap undakan dipotong-potong dengan lebar, tinggi, dan kedalaman
  // tidak rata (bukan balok lurus seperti tembok), bukit membulat di belakangnya, pohon di bibir tebing
  const terraces = (x, z0, w, n, step, dz, trees = 0) => { const r = P.rng((x * 13 + z0 * 7 + n) | 0 || 5);
    for (let k = 0; k < n; k++) { const h0 = step + k * step, z1 = z0 - k * dz; let xs = x - w / 2;
      while (xs < x + w / 2 - 0.5) { const sw = Math.min(x + w / 2 - xs, 12 + r() * 14), h = h0 + (r() - 0.4) * step * 0.35, z = z1 + (r() - 0.5) * dz * 0.35, cx = xs + sw / 2;
        const m = add(tbox(sw + 0.8, h, dz + 0.2, 2), texM(P.plaster(92 + k, 30), 1, 1, rockCols[(k + ((r() * 2) | 0)) % 5]), cx, h / 2 - 0.3, z, world); m.rotation.y = (r() - 0.5) * 0.08; m.rotation.x = -0.22; // dinding lereng miring ke belakang
        if (k % 2 === 0) add(box(sw, 0.5 + r() * 0.3, 0.06), C('#2a2a30'), cx, h * (0.45 + r() * 0.2), z + dz / 2 + 0.13, world, { cast: false });
        add(box(sw, 0.12, 0.6), C('#d8ab78'), cx, h + 0.06, z + dz / 2 - 0.2, world, { cast: false });
        if (k === n - 1 && trees && r() < 0.6) tree(cx + (r() - 0.5) * sw * 0.6, z - dz * 0.2, 0.8 + r() * 0.4, h);
        xs += sw; } }
    const zb = z0 - n * dz - 6, hb = step * (n + 1.5);
    for (let i = 0; i < Math.ceil(w / 22); i++) { const hl = add(new THREE.SphereGeometry(16 + r() * 8, 18, 10), M.hillFar, x - w / 2 + 11 + i * 22 + (r() - 0.5) * 6, hb * (0.15 + r() * 0.2), zb - r() * 8, world, { cast: false }); hl.scale.set(1.1, 0.42, 0.7); }
  };
  const motoWheels = [];
  const moto = (x, z, rot, col) => { const m = new THREE.Group(); m.position.set(x, 0, z); m.rotation.y = rot; world.add(m);
    for (const wz of [-0.75, 0.75]) { const w = add(new THREE.TorusGeometry(0.34, 0.11, 8, 20), C('#1e1e22'), 0, 0.42, wz, m); w.rotation.y = Math.PI / 2; motoWheels.push(w); }
    add(tbox(0.42, 0.45, 1.2, 1), C(col), 0, 0.78, 0.05, m); add(tbox(0.38, 0.14, 0.75, 1), C('#2a2a30'), 0, 1.08, 0.25, m);
    add(tbox(0.36, 0.7, 0.18, 1), C(col), 0, 0.95, -0.65, m); add(box(0.9, 0.06, 0.06), C('#2a2a30'), 0, 1.35, -0.7, m); return m; };
  const glassTex = (base, pane, rx, ry) => { const t = canvasTex(256, 256); t.g.fillStyle = base; t.g.fillRect(0, 0, 256, 256); t.g.fillStyle = pane; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) t.g.fillRect(i * 64 + 5, j * 64 + 5, 54, 54);
    t.t.wrapS = t.t.wrapT = THREE.RepeatWrapping; t.t.repeat.set(rx, ry); t.t.needsUpdate = true; return flat(t.t); };
  // ikon garis putih sederhana per bidang usaha (bukan logo): dipilih dari kata di label
  function icon(g, label, x, y, r) {
    const L = String(label).toLowerCase(); g.save(); g.translate(x, y); g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff'; g.lineWidth = r * 0.22; g.lineCap = 'round'; g.lineJoin = 'round';
    const P2 = (pts, fill) => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a * r, b * r) : g.moveTo(a * r, b * r))); g.closePath(); fill ? g.fill() : g.stroke(); };
    if (/energi|listrik|pembangkit/.test(L)) P2([[0.2, -1], [-0.5, 0.15], [0, 0.15], [-0.2, 1], [0.5, -0.15], [0, -0.15]], true);
    else if (/mineral|emas|nikel|logam/.test(L)) { P2([[-0.8, -0.3], [-0.4, -0.8], [0.4, -0.8], [0.8, -0.3], [0, 0.9]]); g.beginPath(); g.moveTo(-0.8 * r, -0.3 * r); g.lineTo(0.8 * r, -0.3 * r); g.stroke(); }
    else if (/infrastruktur|jalan|pelabuhan|logistik/.test(L)) { g.beginPath(); g.moveTo(-1 * r, 0.3 * r); g.lineTo(1 * r, 0.3 * r); g.stroke(); g.beginPath(); g.arc(0, 0.9 * r, 0.95 * r, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); for (const k of [-0.6, 0, 0.6]) { g.beginPath(); g.moveTo(k * r, 0.3 * r); g.lineTo(k * r, 0.9 * r); g.stroke(); } }
    else if (/jasa|layanan|servis/.test(L)) { g.beginPath(); g.arc(0, 0, 0.45 * r, 0, 7); g.stroke(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; g.beginPath(); g.moveTo(Math.cos(a) * 0.6 * r, Math.sin(a) * 0.6 * r); g.lineTo(Math.cos(a) * 0.9 * r, Math.sin(a) * 0.9 * r); g.stroke(); } }
    else if (/batu ?bara|tambang|pertambangan/.test(L)) { g.beginPath(); g.moveTo(-0.8 * r, 0.8 * r); g.lineTo(0.6 * r, -0.6 * r); g.stroke(); g.beginPath(); g.arc(0.25 * r, -0.25 * r, 0.75 * r, Math.PI * 1.05, Math.PI * 1.75); g.stroke(); }
    else if (/bank|keuangan|asuransi|kredit/.test(L)) { P2([[-0.9, -0.35], [0, -0.95], [0.9, -0.35]]); for (const k of [-0.55, 0, 0.55]) { g.beginPath(); g.moveTo(k * r, -0.2 * r); g.lineTo(k * r, 0.6 * r); g.stroke(); } g.beginPath(); g.moveTo(-0.9 * r, 0.8 * r); g.lineTo(0.9 * r, 0.8 * r); g.stroke(); }
    else if (/makan|minum|pangan|mi\b|susu/.test(L)) { g.beginPath(); g.arc(0, -0.1 * r, 0.85 * r, 0, Math.PI); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(-0.3 * r, -0.4 * r); g.lineTo(0.3 * r, -0.9 * r); g.stroke(); }
    else if (/paylater|bayar|pembayaran|kartu|cicil|dompet|e-?wallet|kredit instan/.test(L)) { g.beginPath(); g.roundRect(-0.95 * r, -0.6 * r, 1.9 * r, 1.2 * r, 0.18 * r); g.stroke(); g.beginPath(); g.moveTo(-0.95 * r, -0.2 * r); g.lineTo(0.95 * r, -0.2 * r); g.stroke(); g.beginPath(); g.moveTo(-0.6 * r, 0.3 * r); g.lineTo(-0.1 * r, 0.3 * r); g.stroke(); }
    else if (/digital|teknologi|aplikasi|apps?\b|telekomunikasi|internet|mobile|online/.test(L)) { g.beginPath(); g.roundRect(-0.5 * r, -0.95 * r, 1.0 * r, 1.9 * r, 0.2 * r); g.stroke(); g.beginPath(); g.arc(0, 0.68 * r, 0.08 * r, 0, 7); g.fill(); }
    else if (/properti|perumahan|real estat|bangunan/.test(L)) { P2([[-0.85, -0.05], [0, -0.85], [0.85, -0.05], [0.6, -0.05], [0.6, 0.85], [-0.6, 0.85], [-0.6, -0.05]]); }
    else { g.beginPath(); g.moveTo(-0.5 * r, 0); g.lineTo(-0.1 * r, 0.45 * r); g.lineTo(0.6 * r, -0.45 * r); g.stroke(); }
    g.restore();
  }
  // teks layar dari naskah (maks. 5 kata) dibungkus sampai 3 baris, kuning di atas biru gelap
  function bigText(g, text, cy = 470, shown = 1e9) {
    const words = String(text || '').toUpperCase().split(/\s+/).filter(Boolean), rows = []; let fs = 150;
    const wrap = () => { rows.length = 0; let cur = ''; g.font = `900 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`; for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > 860 && cur) { rows.push(cur); cur = w; } else cur = t; } if (cur) rows.push(cur); }; // kamera potret hanya melihat ±900 px tengah layar
    wrap(); while ((rows.length > 4 || rows.some((r) => g.measureText(r).width > 880)) && fs > 52) { fs -= 8; wrap(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const y0 = cy - (rows.length - 1) * fs * 0.6;
    if (shown >= words.length) { rows.forEach((r, i) => { g.fillStyle = '#ffd640'; g.fillText(r, 800, y0 + i * fs * 1.2); }); return; }
    // gaya karaoke: semua kata tampil redup, menyala kuning saat diucapkan (kata terbaru putih); tata letak tidak bergeser
    let k = 0; g.textAlign = 'left'; const sp = g.measureText(' ').width;
    rows.forEach((r, i) => { let x = 800 - g.measureText(r).width / 2;
      for (const w of r.split(' ')) { g.fillStyle = k < shown ? (k === shown - 1 ? '#ffffff' : '#ffd640') : '#2c4566'; g.fillText(w, x, y0 + i * fs * 1.2); x += g.measureText(w).width + sp; k++; } });
  }
  // papan teks di lokasi khas (adegan kedua tambang/layanan): nama perusahaan di atas, teks layar naskah di tengah
  let boardDraw = null, signH = null, mapDraw = null, rankDraw = null;
  const textBoard = (w, h, x, y, z, rotY = 0, frame = '#1d2433') => {
    const t = canvasTex(1600, 900), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; world.add(g);
    add(tbox(w + 0.5, h + 0.5, 0.3, 1), C(frame), 0, 0, -0.18, g);
    add(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t.t, toneMapped: false }), 0, 0, 0, g, { cast: false });
    let key = null; boardDraw = (b) => { const text = b.text || '', k0 = text + ':' + b.n; if (k0 === key) return; key = k0; const c = t.g;
      c.fillStyle = '#0d1b2e'; c.fillRect(0, 0, 1600, 900); c.fillStyle = '#16304f'; c.fillRect(0, 0, 1600, 150);
      c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle'; const head = String(JOB.company.name || '').toUpperCase(); let hs = 72;
      c.font = `700 ${hs}px Poppins, "DejaVu Sans", Arial, sans-serif`; while (c.measureText(head).width > 1500 && hs > 34) { hs -= 4; c.font = `700 ${hs}px Poppins, "DejaVu Sans", Arial, sans-serif`; } c.fillText(head, 800, 78);
      bigText(c, text, 520, b.n ?? 1e9); t.t.needsUpdate = true; };
    return g; };

  // ======================= A: jalan Jakarta 1990 / gedung pembuka per tema =======================
  // pangan & kota: pabrik bercerobong (perilaku lama). tambang: kantor tambang di tepi tambang terbuka.
  // bank: gedung bank berpilar + menara. digital: gedung kaca modern. Papan nama selalu di SIGN (adegan pembuka, sejarah, penutup).
  const TEMA = JOB.tema || 'pangan', TAMBANG = TEMA === 'tambang';
  const dirtA = TAMBANG ? texM(P.plaster(88, 34), 1, 1, '#c8a072') : null; if (dirtA) dirtA.map.repeat.set(10, 10);
  groundPlane(TAMBANG ? dirtA : paving, 60, 70, ZA, 10);
  add(box(8, 0.04, 60), TAMBANG ? C('#a7784c') : asphalt, ZA, 0.02, 18, world, { cast: false });
  if (TAMBANG) for (const dx of [-1.8, 1.8]) add(box(0.4, 0.045, 60), C('#8a6038'), ZA + dx, 0.03, 18, world, { cast: false }); // bekas ban
  else for (let z = -8; z < 46; z += 4) add(box(0.18, 0.05, 2), lineW, ZA, 0.03, z, world, { cast: false });
  if (!TAMBANG) for (let i = 0; i < 5; i++) { shop(ZA - 10, 4 + i * 8.6, Math.PI / 2, 8.2, 3 + i); shop(ZA + 10, 4 + i * 8.6, -Math.PI / 2, 8.2, 11 + i); }
  // ujung jalan tidak terbuka ke tanah kosong yang gelap: deretan toko melintang menutup pandangan
  if (!TAMBANG) { groundPlane(paving, 60, 24, ZA, 56); for (const [x, sd] of [[-13, 61], [-4.3, 62], [4.3, 63], [13, 64]]) shop(ZA + x, 51.5, Math.PI, 8.2, sd); }
  const office = new THREE.Group(); office.position.set(ZA, 0, -8); world.add(office);
  if (TAMBANG) { // kantor tambang: dua lantai putih bergaris biru, kontainer kantor, tiang bendera; di belakang tebing tambang
    add(tbox(14, 8.6, 8, 2), texM(P.plaster(77, 38), 1, 1, '#eef0f2'), 0, 4.3, 0, office);
    for (const y of [3.0, 8.45]) add(box(14.06, 0.45, 8.06), C('#2f6f9f'), 0, y, 0, office, { cast: false });
    for (let i = 0; i < 6; i++) { const x = -5.4 + i * 2.16; if (i !== 2 && i !== 3) { add(box(1.3, 1.1, 0.1), darkWin, x, 1.7, 4.03, office, { cast: false }); add(box(1.3, 1.1, 0.1), darkWin, x, 5.6, 4.03, office, { cast: false }); } }
    add(box(2.6, 2.4, 0.12), C('#3c3a40'), 0, 1.2, 4.04, office, { cast: false });
    const st = add(tbox(1.2, 0.2, 7.2, 1), C('#8a8f98'), 7.7, 2.6, 0.6, office); st.rotation.x = -0.62; // tangga luar
    for (const [x, y] of [[10.6, 1.3], [10.6, 3.9], [-10.6, 1.3]]) { add(tbox(6, 2.6, 2.6, 1), C('#f2f2ee'), x, y, 1.2, office); add(box(6.05, 0.3, 2.65), C('#2f6f9f'), x, y + 1.15, 1.2, office, { cast: false }); add(box(1.2, 0.8, 0.05), darkWin, x - 1.2, y + 0.1, 2.52, office, { cast: false }); }
    add(new THREE.CylinderGeometry(0.07, 0.09, 9, 8), pole, ZA - 8.2, 4.5, -1.6, world);
    add(box(1.8, 0.55, 0.04), C('#d62828'), ZA - 7.25, 8.6, -1.6, world, { cast: false }); add(box(1.8, 0.55, 0.04), C('#ffffff'), ZA - 7.25, 8.05, -1.6, world, { cast: false });
    terraces(ZA, -20, 96, 3, 3.4, 6, 1);
    pile(ZA - 14, 4, 3.2, 2.8); pile(ZA - 15, 14, 2.4, 2.0); pile(ZA - 13, 24, 2.8, 2.4);
    for (let i = 0; i < 3; i++) truck(ZA + 13.5, 5 + i * 9, -Math.PI / 2 + 0.25, i === 1);
    const shed = new THREE.Group(); shed.position.set(ZA + 15, 0, 34); world.add(shed); // bengkel alat berat
    add(tbox(10, 6, 8, 2), C('#d8dcdf'), 0, 3, 0, shed); add(box(6, 4.6, 0.1), C('#2e3238'), -1.4, 2.3, 4.03, shed, { cast: false }); add(tbox(10.6, 0.4, 8.6, 1), C('#2f6f9f'), 0, 6.2, 0, shed);
    for (const x of [-5, 5]) { add(new THREE.CylinderGeometry(0.12, 0.16, 7, 8), pole, ZA + x, 3.5, 2, world); add(tbox(1.6, 0.7, 0.3, 1), C('#e8e8e0'), ZA + x, 7.1, 2, world); }
    for (const x of [-4.6, 4.6]) add(new THREE.ConeGeometry(0.22, 0.6, 12), C('#f2862e'), ZA + x, 0.3, 6, world);
  } else if (TEMA === 'bank') { // gedung bank: aula berpilar, tangga depan, menara kaca di belakang
    add(tbox(17, 9.4, 8, 2), texM(P.plaster(77, 38), 1, 1, '#f4efe4'), 0, 4.7, 0, office);
    add(tbox(18, 0.8, 9.6, 1), C('#e4dccb'), 0, 9.6, 0.6, office); add(tbox(16, 0.6, 8.6, 1), C('#d9cfb9'), 0, 10.3, 0.4, office);
    for (const x of [-7.3, -5.0, 5.0, 7.3]) { add(new THREE.CylinderGeometry(0.42, 0.5, 8.4, 16), C('#fbf8f0'), x, 4.6, 4.9, office); add(tbox(1.2, 0.4, 1.2, 1), C('#e4dccb'), x, 0.6, 4.9, office); add(tbox(1.2, 0.35, 1.2, 1), C('#e4dccb'), x, 8.9, 4.9, office); }
    for (let i = 0; i < 3; i++) add(tbox(16 - i * 0.6, 0.2, 1.2, 1), C('#d9d2c2'), 0, 0.1 + i * 0.2, 6.6 - i * 0.6, office);
    for (let i = 0; i < 6; i++) if (i !== 2 && i !== 3) add(box(1.2, 2.2, 0.1), C('#3a5a7a'), -5.4 + i * 2.16, 2.2, 4.03, office, { cast: false });
    add(box(2.6, 3.0, 0.12), C('#2c3446'), 0, 1.5, 4.04, office, { cast: false });
    add(tbox(12, 30, 9, 2), glassTex('#9fbfd8', '#3f6b92', 4, 10), 0, 15, -9.5, office);
    add(tbox(12.4, 0.6, 9.4, 1), C('#d9a845'), 0, 30.3, -9.5, office);
  } else if (TEMA === 'digital') { // gedung kaca modern dengan sirip hijau, menara samping, parkir motor
    add(tbox(16, 11, 8, 2), glassTex('#b9e0f2', '#5f9fc4', 5, 5), 0, 5.5, 0, office);
    for (const x of [-8.1, 8.1]) add(tbox(0.5, 11.6, 0.6, 1), C('#2fb36a'), x, 5.8, 4.0, office);
    add(tbox(16.4, 0.5, 8.4, 1), C('#2fb36a'), 0, 11.2, 0, office);
    add(box(6, 3.2, 0.12), C('#2c4a5e'), 0, 1.6, 4.05, office, { cast: false });
    add(tbox(10, 26, 9, 2), glassTex('#a9d2ea', '#4f87b0', 4, 9), -10, 13, -7, office);
    add(tbox(9, 18, 8, 2), glassTex('#c4e6f4', '#6aa6c8', 4, 7), 11, 9, -6, office);
    for (let i = 0; i < 4; i++) moto(ZA + 5.6 + i * 0.95, 1.0, 0.15, ['#2f9e5a', '#2f6fb8', '#e2473d', '#f07a28'][i]);
  } else { // pabrik/kantor lama (pangan & kota)
    add(tbox(14, 8, 8, 2), texM(P.plaster(77, 38), 1, 1, '#f3ead6'), 0, 4, 0, office);
    for (let i = 0; i < 6; i++) if (i !== 2 && i !== 3) add(box(1.3, 1.1, 0.1), darkWin, -5.4 + i * 2.16, 2.0, 4.03, office, { cast: false });
    add(box(2.6, 2.6, 0.12), C('#3c3a40'), 0, 1.3, 4.04, office, { cast: false });
    add(tbox(14.6, 0.5, 8.6, 2), C('#c9b98f'), 0, 8.25, 0, office);
    add(new THREE.CylinderGeometry(0.6, 0.75, 6, 12), C('#b9a98a'), 5, 11, -2, office); // chimney
    add(tbox(6, 4, 5, 2), texM(P.plaster(79, 30), 1, 1, '#e2d6bd'), -9.5, 2, -1, office);
    add(tbox(6, 4, 5, 2), texM(P.plaster(80, 30), 1, 1, '#e2d6bd'), 9.5, 2, -1, office);
  }
  // fence + gate posts (palang gerbang untuk tambang)
  const MODERN = TEMA === 'bank' || TEMA === 'digital'; // gedung modern: tanpa pagar, langsung pelataran
  if (!MODERN) for (const x of [-7, 7]) add(tbox(0.5, 1.6, 0.5, 1), C(TAMBANG ? '#f2b417' : '#e7e1d0'), ZA + x, 0.8, -2.2, world);
  if (TAMBANG) { const bar = add(box(5.6, 0.16, 0.16), C('#d62828'), ZA - 3.9, 1.35, -2.2, world); bar.rotation.z = 0.5; for (let i = 0; i < 3; i++) add(box(0.6, 0.17, 0.17), C('#ffffff'), ZA - 6 + i * 1.6, 0.5 + i * 0.85, -2.2, world); }
  else if (!MODERN) for (const s of [-1, 1]) add(box(4.6, 0.12, 0.08), pole, ZA + s * 4.8, 0.9, -2.2, world);
  const board = add(tbox(6.2, 3.8, 0.3, 1), C('#2e4d6b'), ZA, SIGN.y, SIGN.z - 0.2, world);
  // papan nama (dipakai di A dan H): nama dibagi dua baris seimbang + baris kecil (SEJAK tahun / tahun nama / era).
  // Adegan "nama" mengganti nama di papan mengikuti kalimat; adegan sejarah bisa mengganti baris kecilnya.
  const splitName = (nm) => { nm = String(nm || '').toUpperCase().trim(); const ws = nm.split(/\s+/);
    let cut = 1, best = 1e9; for (let i = 1; i < ws.length; i++) { const d = Math.abs(ws.slice(0, i).join(' ').length - ws.slice(i).join(' ').length); if (d < best) { best = d; cut = i; } }
    return ws.length > 1 ? [ws.slice(0, cut).join(' '), ws.slice(cut).join(' ')] : [nm, '']; };
  const DEFAULT_NAME = String(JOB.company.name || '');
  const SIGN_SUB = JOB.company.year ? `SEJAK ${JOB.company.year}` : String(JOB.company.headquarters || JOB.company.category || '').toUpperCase().slice(0, 22);
  const makeSign = (x) => {
    const sign = canvasTex(1600, 960), signG = new THREE.Group(); signG.position.set(x, SIGN.y, SIGN.z); world.add(signG);
    add(new THREE.PlaneGeometry(5.8, 3.48), flat(sign.t), 0, 0, 0, signG, { cast: false });
    let signKey = '';
    const draw = (s) => {
      const name = s.name || DEFAULT_NAME, year = s.sub ?? SIGN_SUB, key = name + '|' + year + ':' + s.glow; if (key === signKey) return; signKey = key; const g = sign.g;
      g.fillStyle = '#fbf6e9'; g.fillRect(0, 0, 1600, 960); g.strokeStyle = '#2e4d6b'; g.lineWidth = 28; g.strokeRect(14, 14, 1572, 932);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1f2a44';
      const lines = splitName(name);
      let fs = 190; g.font = `800 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`; while (Math.max(...lines.map((l) => g.measureText(l).width)) > 1440) { fs -= 6; g.font = `800 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`; }
      if (lines[1]) { g.fillText(lines[0], 800, 200); g.fillText(lines[1], 800, 420); } else g.fillText(lines[0], 800, 310);
      g.fillStyle = '#c0272d'; g.fillRect(200, 540, 1200, 10);
      if (s.glow > 0) { g.fillStyle = `rgba(255,214,64,${0.9 * s.glow})`; g.beginPath(); g.ellipse(800, 730, 560, 140, 0, 0, 7); g.fill(); }
      if (year) { g.fillStyle = '#c0272d'; let ys = 150; g.font = `800 ${ys}px Poppins, "DejaVu Sans", Arial, sans-serif`; while (g.measureText(year).width > 1400 && ys > 60) { ys -= 6; g.font = `800 ${ys}px Poppins, "DejaVu Sans", Arial, sans-serif`; } g.fillText(year, 800, 730); }
      sign.t.needsUpdate = true;
    };
    return { draw, g: signG };
  };
  const signA = makeSign(ZA);
  // old boxy cars
  const cars = [];
  const car = (x, z, rot, col) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; world.add(g);
    const body = C(col); add(tbox(1.8, 0.8, 4.2, 1), body, 0, 0.75, 0, g); add(tbox(1.6, 0.7, 2.2, 1), body, 0, 1.5, -0.2, g);
    for (const s of [-1, 1]) add(box(0.02, 0.5, 1.9), glass, s * 0.81, 1.5, -0.2, g, { cast: false });
    add(box(1.4, 0.5, 0.02), glass, 0, 1.5, 0.91, g, { cast: false });
    for (const [wx, wz] of [[-0.9, 1.3], [0.9, 1.3], [-0.9, -1.3], [0.9, -1.3]]) { const w = add(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14), C('#1e1e22'), wx, 0.36, wz, g); w.rotation.z = Math.PI / 2; }
    if (TAMBANG) { add(new THREE.CylinderGeometry(0.025, 0.03, 3.2, 6), C('#d0d0d0'), 0.7, 3.0, 1.6, g); add(box(0.04, 0.4, 0.6), C('#f2862e'), 0.7, 4.4, 1.9, g); } // bendera cambuk mobil tambang
    cars.push(g); return g; };
  if (TAMBANG) { car(ZA - 1.9, 14, Math.PI, '#f2f2f2'); car(ZA + 1.9, 26, 0, '#f2f2f2'); car(ZA + 2.4, 34, 0, '#e8e8e8'); }
  else { car(ZA - 1.9, 14, Math.PI, '#d9a441'); car(ZA + 1.9, 26, 0, '#6a8fb8'); car(ZA + 2.4, 34, 0, '#b84a3a'); }
  for (const z of [2, 12, 22, 32]) { lamp(ZA - 5, z); lamp(ZA + 5, z + 4); }
  [[-16, -6], [16, -4], [-20, 14], [20, 20], [-14, 44], [15, 42]].forEach(([x, z]) => tree(ZA + x, z));

  // ======================= B: warung =======================
  groundPlane(paving, 40, 40, ZB, 4);
  const W0 = new THREE.Group(); W0.position.set(ZB, 0, 0); world.add(W0);
  const wplank = texM(P.planks(31), 2, 1, '#e9d2a8');
  add(tbox(7.4, 3.4, 0.3, 2), wplank, 0, 1.7, -2.1, W0);
  for (const s of [-1, 1]) add(tbox(0.3, 3.4, 3.0, 2), wplank, s * 3.55, 1.7, -0.75, W0);
  add(tbox(7.8, 0.2, 3.6, 2), M.wood, 0, 3.45, -0.6, W0);
  // striped awning (canvas texture)
  const aw = canvasTex(512, 128); for (let i = 0; i < 8; i++) { aw.g.fillStyle = i % 2 ? '#f6f2e6' : '#2f8f5a'; aw.g.fillRect(i * 64, 0, 64, 128); } aw.t.needsUpdate = true;
  const awn = add(new THREE.BoxGeometry(7.9, 0.08, 1.8), [C('#2f8f5a'), C('#2f8f5a'), flat(aw.t), flat(aw.t), C('#2f8f5a'), C('#2f8f5a')], 0, 3.15, 1.6, W0); awn.rotation.x = 0.32;
  // valance with scallops
  for (let i = 0; i < 12; i++) add(box(0.66, 0.28, 0.04), i % 2 ? C('#f6f2e6') : C('#2f8f5a'), -3.63 + i * 0.66, 2.74, 2.47, W0);
  // counter
  add(tbox(6.6, 1.0, 0.8, 1), texM(P.planks(32), 2, 1, '#c9955e'), 0, 0.5, 0.75, W0);
  add(tbox(6.8, 0.08, 0.95, 1), M.wood, 0, 1.04, 0.75, W0);
  // product textures (generic, no brand)
  const packTex = (draw) => { const t = canvasTex(256, 360); draw(t.g); t.t.needsUpdate = true; return t.t; };
  const mie = packTex((g) => { g.fillStyle = '#f4c430'; g.fillRect(0, 0, 256, 360); g.fillStyle = '#d6332a'; g.fillRect(0, 40, 256, 70); g.fillStyle = '#ffffff'; g.fillRect(0, 118, 256, 10);
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(128, 250, 96, 46, 0, 0, 7); g.fill(); g.fillStyle = '#e8a33a'; g.beginPath(); g.ellipse(128, 238, 80, 28, 0, 0, 7); g.fill();
    g.strokeStyle = '#c47a20'; g.lineWidth = 5; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(64 + i * 22, 232); g.bezierCurveTo(74 + i * 22, 220, 84 + i * 22, 250, 94 + i * 22, 236); g.stroke(); }
    g.fillStyle = '#3c9a4a'; g.beginPath(); g.ellipse(150, 228, 14, 8, 0.4, 0, 7); g.fill(); });
  const chip = packTex((g) => { const gr = g.createLinearGradient(0, 0, 0, 360); gr.addColorStop(0, '#f07a28'); gr.addColorStop(1, '#c94a18'); g.fillStyle = gr; g.fillRect(0, 0, 256, 360);
    g.fillStyle = '#ffd23f'; for (const [x, y, r] of [[90, 210, 50], [160, 250, 44], [120, 290, 40]]) { g.beginPath(); g.ellipse(x, y, r, r * 0.7, 0.3, 0, 7); g.fill(); g.strokeStyle = '#e0a020'; g.lineWidth = 4;
      for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(x - r * 0.8, y + k * 9); g.quadraticCurveTo(x, y + k * 9 - 8, x + r * 0.8, y + k * 9); g.stroke(); } }
    g.fillStyle = '#ffffff'; g.fillRect(30, 60, 196, 56); });
  const krup = packTex((g) => { g.fillStyle = '#6a3d9a'; g.fillRect(0, 0, 256, 360); g.fillStyle = '#9fd36a'; g.fillRect(0, 280, 256, 80);
    g.fillStyle = '#f3e6b8'; for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(70 + (i % 3) * 58, 170 + (i > 2 ? 50 : 0), 34, 20, i, 0, 7); g.fill(); }
    g.fillStyle = '#ffffff'; g.fillRect(30, 50, 196, 50); });
  const packMat = (t, side) => [C(side), C(side), C(side), C(side), flat(t), C(side)];
  // kedai kopi: rak berisi kantong biji kopi, kopi botol, dan gelas kopi (tanpa merek), mesin kopi di meja
  const KOPI = /kopi|kafe|cafe|coffee/i.test(String((JOB.company || {}).category || ''));
  const bag = (base, band) => packTex((g) => { g.fillStyle = base; g.fillRect(0, 0, 256, 360); g.fillStyle = band; g.fillRect(0, 150, 256, 120);
    g.fillStyle = '#5a3420'; for (const [x, y] of [[96, 210], [160, 214]]) { g.beginPath(); g.ellipse(x, y, 30, 42, 0.4, 0, 7); g.fill(); g.strokeStyle = band; g.lineWidth = 6; g.beginPath(); g.moveTo(x - 8, y - 36); g.quadraticCurveTo(x + 12, y, x - 6, y + 38); g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 0, 256, 24); });
  const bottle = packTex((g) => { g.fillStyle = '#efe2c8'; g.fillRect(0, 0, 256, 360); g.fillStyle = '#8a5a3a'; g.fillRect(0, 120, 256, 240); g.fillStyle = '#f6efe2'; g.fillRect(0, 170, 256, 70); g.fillStyle = '#3a2416'; g.fillRect(70, 0, 116, 40); });
  const PM = KOPI ? { mie: packMat(bag('#c8a27a', '#efe4d2'), '#b38c62'), chip: packMat(bag('#2e2622', '#c9a46a'), '#2a221e'), krup: packMat(bottle, '#8a5a3a') }
    : { mie: packMat(mie, '#e0b020'), chip: packMat(chip, '#d0601e'), krup: packMat(krup, '#5a3088') };
  // shelves: three sections (mi | keripik | kerupuk), three boards
  for (const y of [1.25, 1.95, 2.65]) add(tbox(6.6, 0.06, 0.5, 1), M.wood, 0, y, -1.7, W0);
  const sect = [['mie', -2.2], ['chip', 0], ['krup', 2.2]];
  for (const [k, cx] of sect) for (const y of [1.25, 1.95, 2.65]) for (let i = 0; i < 6; i++) {
    const w = k === 'mie' ? 0.3 : 0.32, h = k === 'mie' ? 0.42 : 0.52;
    const pk = add(box(w, h, k === 'mie' ? 0.06 : 0.14), PM[k], cx - 0.9 + i * 0.36, y + 0.03 + h / 2, -1.6 + (i % 2) * 0.05, W0); pk.rotation.z = (i % 3 - 1) * 0.03;
  }
  // packs on the counter + a jar
  if (!KOPI) for (let i = 0; i < 4; i++) add(box(0.3, 0.42, 0.06), PM.mie, -2.6 + i * 0.34, 1.29, 0.85, W0).rotation.x = -0.25;
  else { // gelas kopi bawa pulang berjajar + mesin kopi
    for (let i = 0; i < 4; i++) { const cx = -2.6 + i * 0.34; add(new THREE.CylinderGeometry(0.11, 0.08, 0.32, 14), C('#f7f3ea'), cx, 1.24, 0.85, W0); add(new THREE.CylinderGeometry(0.106, 0.096, 0.12, 14), C('#a0703f'), cx, 1.22, 0.85, W0); add(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 14), C('#3a2a22'), cx, 1.42, 0.85, W0); }
    const em = new THREE.Group(); em.position.set(1.6, 1.08, 0.7); W0.add(em);
    add(tbox(1.3, 0.75, 0.6, 1), C('#b9bec6'), 0, 0.375, 0, em); add(box(1.3, 0.12, 0.62), C('#3a3a40'), 0, 0.8, 0, em);
    for (const x of [-0.3, 0.3]) { add(box(0.18, 0.1, 0.18), C('#2b2b30'), x, 0.42, 0.33, em); add(new THREE.CylinderGeometry(0.08, 0.06, 0.16, 12), C('#f7f3ea'), x, 0.08, 0.35, em); }
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.25, 8), C('#d9dde2'), 0.56, 0.95, 0, em); }
    // hanging sachet strips (renteng)
  const sach = canvasTex(64, 512); for (let i = 0; i < 8; i++) { sach.g.fillStyle = (KOPI ? ['#6b4226', '#c8a27a', '#2e2622', '#e9dcc4'] : ['#f4c430', '#e2473d', '#3c9a4a', '#f07a28'])[i % 4]; sach.g.fillRect(0, i * 64, 64, 60); sach.g.fillStyle = '#ffffff'; sach.g.fillRect(8, i * 64 + 22, 48, 14); } sach.t.needsUpdate = true;
  const sachM = new THREE.MeshToonMaterial({ gradientMap: ctx.grad, map: sach.t, side: THREE.DoubleSide });
  for (const x of [-3.1, -2.7, 2.7, 3.1]) add(new THREE.PlaneGeometry(0.26, 1.3), sachM, x, 2.0, 1.25, W0, { cast: false });
  // neighbours + dressing
  shop(ZB - 9.5, -3.5, 0, 8.2, 41); shop(ZB + 9.5, -3.5, 0, 8.2, 42);
  for (const x of [-10, 10]) lamp(ZB + x, 7); // tiang lampu di pinggir agar tidak menghalangi kamera samping
  [[-15, 8], [15, 9], [-18, -10], [18, -9]].forEach(([x, z]) => tree(ZB + x, z));
  // plastic stools in front
  for (const x of [-1.6, 1.4]) { add(new THREE.CylinderGeometry(0.22, 0.26, 0.45, 12), C('#2a6fb8'), ZB + x, 0.225, 2.0, world); }

  // ======================= C: pelabuhan =======================
  add(tbox(56, QUAY, 18, 2), texM(P.stone(23, 30, 6, 70, 128, 128), 1, 1), ZC, QUAY / 2, -1, world);
  water(140, 110, ZC, 0.15, -64);
  add(box(56, 0.25, 0.4), C('#f2c13a'), ZC, QUAY + 0.05, -9.9, world, { cast: false });
  for (let i = 0; i < 8; i++) add(new THREE.CylinderGeometry(0.2, 0.25, 0.5, 10), C('#2d2d33'), ZC - 24 + i * 7, QUAY + 0.25, -9.4, world);
  const contCols = ['#c0392b', '#2471a3', '#1e8449', '#d68910', '#7d3c98', '#5d6d7e'];
  const cont = (x, y, z, col, rot = 0, parent = world) => { const m = add(tbox(6, 2.6, 2.4, 1), texM(P.planks(50 + ((x * 3) | 0)), 1, 1, col), x, y + 1.3, z, parent); m.rotation.y = rot; return m; };
  const cr = P.rng(77);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 1 + ((cr() * 3) | 0); k++) cont(ZC - 22 + j * 6.4, QUAY + k * 2.6, 2.5 - i * 2.6, contCols[(cr() * 6) | 0]);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) cont(ZC + 22 + (i % 2) * 6.4, QUAY + k * 2.6, 4 - i * 2.6, contCols[(cr() * 6) | 0]);
  // gantry crane
  const crane = new THREE.Group(); crane.position.set(ZC - 4, QUAY, -6); world.add(crane); const cy = C('#e8b830');
  for (const [x, z] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) add(tbox(0.6, 16, 0.6, 1), cy, x, 8, z, crane);
  add(tbox(9, 1.2, 1.0, 1), cy, 0, 16, -3, crane); add(tbox(9, 1.2, 1.0, 1), cy, 0, 16, 3, crane);
  add(tbox(1.4, 1.2, 30, 1), cy, 0, 17.2, -9, crane); add(tbox(2.4, 2, 2.4, 1), C('#4a4f5a'), 0, 15.8, -10, crane);
  // ship
  const ship = new THREE.Group(); ship.position.set(ZC + 1, 0, -30); ship.rotation.y = Math.PI / 2 - 0.45; world.add(ship);
  add(tbox(30, 2.6, 7, 2), C('#22314f'), 0, 0.6, 0, ship); add(tbox(30.2, 1.2, 7.2, 2), C('#a8322a'), 0, -0.9, 0, ship);
  add(box(30.3, 0.2, 7.3), C('#f2f2f2'), 0, 1.95, 0, ship);
  const bow = add(new THREE.CylinderGeometry(3.5, 3.5, 3.8, 3, 1, false), C('#22314f'), 16, 0.2, 0, ship); bow.rotation.y = Math.PI / 6; bow.scale.set(0.9, 1, 1);
  add(tbox(4, 6, 6, 1), C('#f2f2f2'), -12, 5, 0, ship); add(box(4.1, 0.8, 6.1), darkWin, -12, 7.2, 0, ship, { cast: false });
  add(new THREE.CylinderGeometry(0.6, 0.7, 2.4, 12), C('#c0392b'), -12.5, 9.2, 0, ship);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) cont(-6 + i * 6.4, 1.9 + k * 2.6, -1.3 + j * 2.6, contCols[(i + j * 2 + k) % 6], 0, ship);
  // far ships + far coast
  for (const [x, z, s] of [[-40, -120, 0.7], [40, -140, 0.6]]) { const g = new THREE.Group(); g.position.set(ZC + x, 0, z); g.scale.setScalar(s); world.add(g); add(tbox(30, 3, 7, 2), C('#3a4a64'), 0, 0.5, 0, g); add(tbox(4, 5, 6, 1), C('#eeeeee'), -12, 4.5, 0, g); }
  for (let i = 0; i < 6; i++) { const h = add(new THREE.SphereGeometry(60, 18, 10), M.hillFar, ZC - 200 + i * 80, -18, -260 - (i % 2) * 40, world, { cast: false }); h.scale.y = 0.5; }

  // ======================= D: gedung bursa =======================
  groundPlane(paving, 44, 44, ZD, 6);
  const gw = canvasTex(256, 256); gw.g.fillStyle = '#8fb3cf'; gw.g.fillRect(0, 0, 256, 256); gw.g.fillStyle = '#4f7697'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) gw.g.fillRect(i * 64 + 6, j * 64 + 6, 52, 52); gw.t.wrapS = gw.t.wrapT = THREE.RepeatWrapping; gw.t.repeat.set(5, 6); gw.t.needsUpdate = true;
  add(tbox(18, 14, 8, 2), flat(gw.t), ZD, 7, -8, world);
  add(tbox(10, 22, 7, 2), flat(gw.t), ZD - 13, 11, -14, world); add(tbox(9, 18, 7, 2), flat(gw.t), ZD + 13, 9, -13, world);
  add(tbox(11.2, 6.6, 0.5, 1), C('#1d2433'), ZD, SCREEN.y, SCREEN.z - 0.3, world);
  const scr = canvasTex(1600, 900);
  const scrM = add(new THREE.PlaneGeometry(10.4, 5.85), new THREE.MeshBasicMaterial({ map: scr.t, toneMapped: false }), ZD, SCREEN.y, SCREEN.z, world, { cast: false });
  let scrKey = '';
  const drawScreen = (s) => {
    const key = JSON.stringify(s); if (key === scrKey) return; scrKey = key; const g = scr.g;
    g.fillStyle = '#0d1b2e'; g.fillRect(0, 0, 1600, 900);
    g.fillStyle = '#16304f'; g.fillRect(0, 0, 1600, 140); g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 70px Poppins, "DejaVu Sans", Arial, sans-serif'; const head = s.mode === 'ticker' ? 'BURSA EFEK INDONESIA' : s.mode === 'usaha' ? (s.head || 'BIDANG USAHA') : String(JOB.company.name || '').toUpperCase(); let hs = 70; while (g.measureText(head).width > 1500 && hs > 34) { hs -= 4; g.font = `700 ${hs}px Poppins, "DejaVu Sans", Arial, sans-serif`; } g.fillText(head, 800, 72);
    const tk = String(JOB.company.ticker || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    if (s.mode === 'ticker' && tk) {
      g.fillStyle = '#8fb3cf'; g.font = '700 62px Poppins, "DejaVu Sans", Arial, sans-serif'; g.fillText('KODE SAHAM', 800, 250);
      // huruf diletakkan menurut lebarnya masing-masing (huruf sempit seperti "I" tidak membuat celah: "INDF", bukan "I NDF")
      const L = tk.split(''), n = L.length; let fs = Math.round(Math.min(250, 1300 / n) * 1.2), W, gap, tot;
      const fit = () => { g.font = `900 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`; W = L.map((c) => g.measureText(c).width); gap = fs * 0.06; tot = W.reduce((a, b) => a + b, 0) + gap * (n - 1); };
      fit(); while (tot > 1400 && fs > 80) { fs -= 8; fit(); }
      const X = []; let cx = 800 - tot / 2; for (let i = 0; i < n; i++) { X.push(cx + W[i] / 2); cx += W[i] + gap; }
      for (let i = 0; i < n; i++) { const x = X[i], on = i < s.lit;
        if (on) { g.fillStyle = 'rgba(255,214,64,.25)'; g.beginPath(); g.ellipse(x, 520, W[i] / 2 + 18, 170, 0, 0, 7); g.fill(); }
        g.fillStyle = on || s.lit === 0 ? '#ffd640' : '#ffffff'; g.fillText(L[i], x, 520); }
    } else if (s.mode === 'usaha') { // bidang usaha yang disebut kalimat: ikon sederhana + label, muncul satu per satu
      // satu kolom di tengah layar: video tegak 9:16 hanya menangkap bagian tengah layar lebar
      const items = s.items || [], n = items.length, cols = 1, ch = 610 / Math.max(1, n);
      items.forEach((it, k) => { if (k >= s.shown) return; const cI = 0, r = k;
        const cx = 380, cy = 160 + ch * (r + 0.5), sz = Math.min(150, ch * 0.62), fresh = k === s.shown - 1;
        g.fillStyle = ['#2f9e5a', '#e2473d', '#f2b417', '#2f6fb8', '#8a4fbf', '#2fb3a8'][k % 6]; g.beginPath(); g.arc(cx, cy, sz * 0.62, 0, 7); g.fill();
        icon(g, it, cx, cy, sz * 0.36);
        g.textAlign = 'left'; g.fillStyle = fresh ? '#ffffff' : '#ffd640'; let fs = Math.min(80, ch * 0.5); g.font = `800 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`;
        while (g.measureText(it).width > 880 && fs > 30) { fs -= 4; g.font = `800 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`; } g.fillText(it, cx + sz * 0.85, cy + 4); g.textAlign = 'center'; });
    } else { // teks layar dari naskah (maks. 5 kata), dibungkus sampai 3 baris
      const words = String(s.text || '').toUpperCase().split(/\s+/).filter(Boolean), rows = []; let fs = 150;
      const wrap = () => { rows.length = 0; let cur = ''; g.font = `900 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`; for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > 1420 && cur) { rows.push(cur); cur = w; } else cur = t; } if (cur) rows.push(cur); };
      wrap(); while ((rows.length > 3 || rows.some((r) => g.measureText(r).width > 1440)) && fs > 60) { fs -= 8; wrap(); }
      const y0 = 470 - (rows.length - 1) * fs * 0.6; rows.forEach((r, i) => { g.fillStyle = '#ffd640'; g.fillText(r, 800, y0 + i * fs * 1.2); });
    }
    // running strip: nama perusahaan / kode saham
    g.fillStyle = '#16304f'; g.fillRect(0, 780, 1600, 120); g.fillStyle = '#9fd36a'; g.font = '700 64px Poppins, "DejaVu Sans", Arial, sans-serif'; g.textAlign = 'left';
    const strip = (tk || String(JOB.company.name || '').toUpperCase().slice(0, 24)) + '  •  ', sw = Math.max(480, g.measureText(strip).width);
    const off = -((s.tick * 6) % sw); for (let x = off; x < 1600; x += sw) g.fillText(strip, x + 20, 842);
    scr.t.needsUpdate = true;
  };
  for (const x of [-9, 9]) lamp(ZD + x, 6);
  [[-18, 10], [18, 12], [-20, -2], [21, 0]].forEach(([x, z]) => tree(ZD + x, z));
  for (const x of [-4, 4]) add(tbox(2.6, 0.45, 0.6, 1), M.wood, ZD + x, 0.45, 8, world);

  // ======================= E: teras rumah =======================
  groundPlane(lawn, 40, 40, ZE, 2);
  add(tbox(11, FLOOR, 8, 2), texM(P.planks(61), 3, 2, '#d8b088'), ZE, FLOOR / 2, -1, world);
  add(tbox(11, 3.6, 0.3, 2), texM(P.plaster(62, 36), 1, 1, '#f2e2c4'), ZE, FLOOR + 1.8, -5, world);
  add(box(2.2, 1.4, 0.1), C('#ffe2a0'), ZE - 2.6, FLOOR + 2.0, -4.84, world, { cast: false });
  add(box(2.2, 1.4, 0.1), C('#ffe2a0'), ZE + 2.6, FLOOR + 2.0, -4.84, world, { cast: false });
  for (const x of [-2.6, 2.6]) { add(box(2.4, 0.1, 0.14), M.wood, ZE + x, FLOOR + 1.25, -4.8, world); add(box(0.1, 1.5, 0.14), M.wood, ZE + x, FLOOR + 2.0, -4.8, world); }
  add(box(1.2, 2.3, 0.1), M.door, ZE, FLOOR + 1.15, -4.84, world, { cast: false });
  const rf = add(tbox(12.4, 0.3, 9.4, 2), roofRed, ZE, FLOOR + 3.8, -1, world); rf.rotation.x = 0.12;
  for (const [x, z] of [[-5.2, 2.8], [5.2, 2.8]]) add(tbox(0.25, 3.7, 0.25, 1), M.wood, ZE + x, FLOOR + 1.8, z, world);
  // dining table + bowls
  add(tbox(3.2, 0.1, 1.3, 1), texM(P.planks(63), 1, 1, '#a86a3a'), ZE, FLOOR + 0.8, -0.6, world);
  for (const [x, z] of [[-1.4, -0.6], [1.4, -0.6], [-1.4, -1.2], [1.4, 0]]) add(box(0.08, 0.8, 0.08), M.wood, ZE + x * 1.0, FLOOR + 0.4, z, world);
  const bowl = (x, z) => { add(new THREE.CylinderGeometry(0.22, 0.13, 0.15, 18), C('#f6f6f2'), ZE + x, FLOOR + 0.92, z, world); const n = add(new THREE.SphereGeometry(0.19, 16, 8), C('#f2c35a'), ZE + x, FLOOR + 0.98, z, world); n.scale.y = 0.3;
    add(new THREE.SphereGeometry(0.06, 8, 6), C('#3c9a4a'), ZE + x + 0.06, FLOOR + 1.02, z + 0.03, world); add(new THREE.SphereGeometry(0.07, 8, 6), C('#fff4d8'), ZE + x - 0.06, FLOOR + 1.02, z - 0.02, world); };
  for (const x of [-1.05, -0.35, 0.35, 1.05]) bowl(x, -0.45);
  add(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 12), C('#cfe6ee'), ZE + 0.0, FLOOR + 1.0, -0.95, world);
  const lampE = add(new THREE.ConeGeometry(0.45, 0.35, 16, 1, true), C('#f4d08a'), ZE, FLOOR + 3.0, -0.6, world); add(new THREE.SphereGeometry(0.14, 10, 8), C('#fff2c4'), ZE, FLOOR + 2.9, -0.6, world);
  [[-9, 4], [9, 5], [-11, -6], [11, -7], [-7, 12], [8, 13]].forEach(([x, z]) => tree(ZE + x, z, 0.9));
  for (let i = 0; i < 10; i++) add(new THREE.SphereGeometry(0.5, 10, 8), i % 2 ? leaf : leaf2, ZE - 5.5 + i * 1.2, 0.3, 3.6, world).scale.y = 0.7;

  // ======================= F: tambang terbuka (batu bara) =======================
  // tebing berundak dengan lapisan batu bara, tumpukan batu bara, ekskavator, truk angkut, ban berjalan. Tanpa logo.
  let exUpper = null, hauler = null, loadHeap = null;
  if (JOB.tema === 'tambang') {
    const dirt = texM(P.plaster(91, 34), 1, 1, '#c39566'); dirt.map.repeat.set(8, 8);
    groundPlane(dirt, 90, 80, ZF, 0);
    terraces(ZF, -15, 96, 5, 2.6, 4.2);
    for (let i = 0; i < 6; i++) { const hh = add(new THREE.SphereGeometry(40, 16, 10), M.hillFar, ZF - 100 + i * 40, -10, -70 - (i % 2) * 15, world, { cast: false }); hh.scale.y = 0.55; }
    // jalan tambang + bekas ban
    add(box(90, 0.03, 5), C('#a7784c'), ZF, 0.02, -0.5, world, { cast: false });
    for (const dz of [-1.6, 0.6]) add(box(90, 0.035, 0.35), C('#8a6038'), ZF, 0.03, -0.5 + dz, world, { cast: false });
    // tumpukan batu bara
    pile(ZF - 9, -7, 3.6, 3.0); pile(ZF - 14.5, -4.5, 2.6, 2.2); pile(ZF + 14, -8, 3.0, 2.6);
    // ekskavator: kaki rantai diam, badan atas berputar (W.dig)
    const ex = new THREE.Group(); ex.position.set(ZF - 4.2, 0, -7.2); world.add(ex);
    for (const s2 of [-1, 1]) { add(tbox(0.9, 0.9, 4.2, 1), dark, s2 * 1.25, 0.45, 0, ex); for (let i = 0; i < 5; i++) add(new THREE.CylinderGeometry(0.22, 0.22, 0.92, 10), steel, s2 * 1.25, 0.45, -1.6 + i * 0.8, ex).rotation.z = Math.PI / 2; }
    exUpper = new THREE.Group(); exUpper.position.set(0, 1.0, 0); ex.add(exUpper);
    add(tbox(2.8, 1.3, 3.2, 1), yel, 0, 0.75, 0.3, exUpper); add(tbox(2.6, 0.9, 0.9, 1), dark, 0, 0.8, 1.9, exUpper);
    add(tbox(1.2, 1.4, 1.3, 1), yel, -0.75, 2.0, -0.7, exUpper); add(box(1.0, 0.8, 0.04), glass, -0.75, 2.15, -1.37, exUpper, { cast: false });
    const boom = new THREE.Group(); boom.position.set(0.5, 1.3, -1.2); exUpper.add(boom); boom.rotation.x = 0.75;
    add(tbox(0.5, 0.5, 4.4, 1), yel, 0, 0, -2.2, boom);
    const stick = new THREE.Group(); stick.position.set(0, 0, -4.3); boom.add(stick); stick.rotation.x = -1.9;
    add(tbox(0.4, 0.4, 3.2, 1), yel, 0, 0, -1.6, stick);
    const bucket = add(tbox(1.1, 0.8, 0.9, 1), dark, 0, -0.2, -3.3, stick); bucket.rotation.x = 0.4;
    add(new THREE.SphereGeometry(0.4, 10, 6), coal, 0, 0.15, -3.3, stick).scale.y = 0.5;
    // truk angkut: satu dimuat di samping ekskavator, satu melintas di jalan tambang (W.haul)
    const t1 = truck(ZF + 1.6, -6.4, Math.PI / 2 + 0.15, true); loadHeap = t1.heap;
    hauler = truck(ZF + 12, -0.9, -Math.PI / 2, true).g;
    // ban berjalan ke silo
    const belt = new THREE.Group(); belt.position.set(ZF + 9, 0, -11); belt.rotation.y = -0.3; world.add(belt);
    const bb = add(tbox(1.1, 0.3, 14, 1), dark, 0, 4.0, 0, belt); bb.rotation.x = -0.42;
    for (let i = 0; i < 4; i++) add(tbox(0.25, 1.2 + i * 1.75, 0.25, 1), steel, 0, (1.2 + i * 1.75) / 2, 5.6 - i * 3.6, belt);
    add(new THREE.CylinderGeometry(2.2, 2.2, 8, 18), C('#c9cdd4'), ZF + 11.5, 4, -18.5, world); add(new THREE.ConeGeometry(2.4, 1.6, 18), C('#a9aeb7'), ZF + 11.5, 8.8, -18.5, world);
    // menara lampu + pos jaga
    for (const x of [-9, 18]) { add(new THREE.CylinderGeometry(0.12, 0.16, 7, 8), pole, ZF + x, 3.5, 3, world); add(tbox(1.6, 0.7, 0.3, 1), C('#e8e8e0'), ZF + x, 7.1, 3, world); }
    add(tbox(4, 2.6, 3, 1), C('#eef0f2'), ZF + 16, 1.3, 7, world); add(tbox(4.4, 0.25, 3.4, 1), C('#2f6f9f'), ZF + 16, 2.75, 7, world);
    add(box(1.4, 0.8, 0.05), glass, ZF + 15, 1.6, 8.53, world, { cast: false });
    for (const x of [-12, -8, 8, 12]) { add(new THREE.ConeGeometry(0.22, 0.6, 12), C('#f2862e'), ZF + x, 0.3, 2.6, world); }
    // papan informasi lokasi (adegan tambang kedua): teks layar dari naskah
    textBoard(8, 4.5, ZF - 22, 4.6, -8.5, 0, '#2f6f9f');
    for (const x of [-3.4, 3.4]) add(tbox(0.35, 3.0, 0.35, 1), steel, ZF - 22 + x, 1.3, -8.75, world);
    const t3 = truck(ZF - 31, -4.5, Math.PI / 2 - 0.2, false); void t3; pile(ZF - 30, -11, 2.8, 2.4);
    [[-24, 10], [24, 12], [-38, 2], [29, 1]].forEach(([x, z]) => tree(ZF + x, z));
  }

  // ======================= G: layanan (bank / digital) =======================
  // Tanpa nama bank, logo, atau merek aplikasi: hanya bentuk umum (loket, ATM, ikon warna polos).
  let queueDraw = null, courier = null;
  if (JOB.tema === 'bank') {
    const tile = texM(P.stone(95, 40, 8, 86, 128, 128), 1, 1); tile.map.repeat.set(8, 8);
    groundPlane(tile, 30, 26, ZG, 2);
    add(tbox(26, 7, 0.4, 2), texM(P.plaster(96, 30), 1, 1, '#f4efe4'), ZG, 3.5, -6.2, world);
    for (const x of [-12.5, 12.5]) add(tbox(0.4, 7, 14, 2), texM(P.plaster(97, 30), 1, 1, '#efe8da'), ZG + x, 3.5, 0.6, world);
    add(box(26, 1.1, 0.05), C('#2f5f8f'), ZG, 0.55, -5.98, world, { cast: false });
    add(box(26, 0.18, 0.05), C('#d9a845'), ZG, 1.2, -5.97, world, { cast: false });
    // loket: meja panjang, kaca pembatas, tiga jendela
    add(tbox(13, 1.15, 1.0, 1), texM(P.planks(98), 2, 1, '#b07a4a'), ZG, 0.575, -2.6, world);
    add(tbox(13.3, 0.1, 1.2, 1), C('#efe6d4'), ZG, 1.2, -2.6, world);
    for (const x of [-6.5, -2.17, 2.17, 6.5]) add(box(0.08, 1.2, 1.0), C('#bcd3e2'), ZG + x, 1.85, -2.6, world, { cast: false });
    add(box(13, 0.08, 1.0), C('#bcd3e2'), ZG, 2.45, -2.6, world, { cast: false });
    add(tbox(13, 0.75, 2.2, 1), C('#8a6a4a'), ZG, 0.375, -4.1, world); // panggung petugas di balik loket
    for (const x of [-4.33, 0, 4.33]) { add(tbox(1.2, 0.08, 0.7, 1), C('#2c3446'), ZG + x, 1.04, -3.4, world); add(box(0.7, 0.45, 0.05), C('#2c3446'), ZG + x + 0.4, 1.5, -3.2, world).rotation.y = 0.3; }
    // layar nomor antrean (angka generik, berganti tiap beberapa detik)
    const qt = canvasTex(512, 160); add(tbox(3.4, 1.1, 0.2, 1), C('#1d2433'), ZG, 4.4, -5.95, world);
    add(new THREE.PlaneGeometry(3.1, 0.95), new THREE.MeshBasicMaterial({ map: qt.t, toneMapped: false }), ZG, 4.4, -5.83, world, { cast: false });
    let qk = -1; queueDraw = (n) => { if (n === qk) return; qk = n; const g = qt.g; g.fillStyle = '#0d1b2e'; g.fillRect(0, 0, 512, 160); g.fillStyle = '#ff4a3a'; g.font = '900 110px Poppins, "DejaVu Sans", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('A' + String(n).padStart(3, '0'), 256, 84); qt.t.needsUpdate = true; };
    // jam dinding, ATM, tiang antrean, kursi tunggu, pot tanaman
    add(new THREE.CylinderGeometry(0.55, 0.55, 0.1, 24), C('#ffffff'), ZG - 6, 4.6, -5.9, world).rotation.x = Math.PI / 2;
    add(box(0.06, 0.4, 0.04), C('#1d2433'), ZG - 6, 4.72, -5.8, world, { cast: false }); add(box(0.3, 0.06, 0.04), C('#1d2433'), ZG - 5.88, 4.6, -5.8, world, { cast: false });
    for (let i = 0; i < 3; i++) { const g = new THREE.Group(); g.position.set(ZG + 11.6, 0, -3.5 + i * 2.2); g.rotation.y = -Math.PI / 2; world.add(g);
      add(tbox(1.5, 2.4, 0.9, 1), C('#3c4a5a'), 0, 1.2, 0, g); add(box(0.9, 0.6, 0.04), C('#8fd0f0'), 0, 1.75, 0.46, g, { cast: false }); add(box(1.0, 0.25, 0.3), C('#2a3440'), 0, 1.1, 0.5, g); }
    for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.07, 0.1, 1.0, 10), C('#d9a845'), ZG - 3 + i * 2, 0.5, 0.2, world);
    for (let i = 0; i < 3; i++) add(box(1.95, 0.06, 0.06), C('#c0272d'), ZG - 2 + i * 2, 0.85, 0.2, world, { cast: false });
    for (let i = 0; i < 4; i++) { add(tbox(0.6, 0.12, 0.6, 1), C('#2f5f8f'), ZG - 10.2 + i * 0.75, 0.5, 1.5, world); add(box(0.6, 0.6, 0.1), C('#2f5f8f'), ZG - 10.2 + i * 0.75, 0.85, 1.2, world); }
    for (const x of [-11, 10]) { add(new THREE.CylinderGeometry(0.35, 0.28, 0.6, 12), C('#c9b98f'), ZG + x, 0.3, -5.3, world); for (let k = 0; k < 3; k++) add(new THREE.SphereGeometry(0.5, 10, 8), k % 2 ? leaf : leaf2, ZG + x + (k - 1) * 0.3, 1.0 + k * 0.3, -5.3, world); }
    textBoard(5.0, 2.8, ZG + 7.4, 4.1, -5.72); // layar informasi di dinding (adegan layanan kedua)
  }
  if (JOB.tema === 'digital') {
    groundPlane(paving, 50, 40, ZG, 4);
    add(box(50, 0.04, 6), asphalt, ZG, 0.02, 9, world, { cast: false });
    for (let x = -24; x < 25; x += 4) add(box(2, 0.05, 0.18), lineW, ZG + x, 0.03, 9, world, { cast: false });
    // gedung kaca + papan layar besar bergambar ponsel dan ikon aplikasi polos
    const gw2 = canvasTex(256, 256); gw2.g.fillStyle = '#9cc3dd'; gw2.g.fillRect(0, 0, 256, 256); gw2.g.fillStyle = '#5f8fb4'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) gw2.g.fillRect(i * 64 + 5, j * 64 + 5, 54, 54); gw2.t.wrapS = gw2.t.wrapT = THREE.RepeatWrapping; gw2.t.repeat.set(5, 7); gw2.t.needsUpdate = true;
    add(tbox(20, 16, 8, 2), flat(gw2.t), ZG, 8, -12, world); add(tbox(9, 22, 7, 2), flat(gw2.t), ZG - 15, 11, -16, world); add(tbox(9, 19, 7, 2), flat(gw2.t), ZG + 15, 9.5, -15, world);
    const bt = canvasTex(900, 1200), g = bt.g;
    g.fillStyle = '#16304f'; g.fillRect(0, 0, 900, 1200);
    g.fillStyle = '#1d1d24'; g.beginPath(); g.roundRect(250, 80, 400, 1040, 60); g.fill(); g.fillStyle = '#f4f7fb'; g.beginPath(); g.roundRect(275, 150, 350, 900, 24); g.fill();
    const ic = ['#2f9e5a', '#e2473d', '#f2b417', '#2f6fb8', '#8a4fbf', '#f07a28', '#2fb3a8', '#d6336c', '#5b6a7a'];
    for (let i = 0; i < 9; i++) { g.fillStyle = ic[i]; g.beginPath(); g.roundRect(300 + (i % 3) * 110, 200 + Math.floor(i / 3) * 120, 84, 84, 20); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(342 + (i % 3) * 110, 242 + Math.floor(i / 3) * 120, 18, 0, 7); g.fill(); }
    g.fillStyle = '#dfe9f4'; g.fillRect(300, 590, 300, 380); g.strokeStyle = '#9cb4c8'; g.lineWidth = 10; g.beginPath(); g.moveTo(300, 700); g.lineTo(600, 680); g.moveTo(420, 590); g.lineTo(440, 970); g.moveTo(300, 880); g.lineTo(600, 900); g.stroke();
    g.fillStyle = '#e2473d'; g.beginPath(); g.arc(470, 770, 40, Math.PI, 0); g.lineTo(470, 850); g.closePath(); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(470, 770, 16, 0, 7); g.fill();
    bt.t.needsUpdate = true;
    add(tbox(7.6, 10, 0.4, 1), C('#1d2433'), ZG, 8.6, -7.6, world);
    add(new THREE.PlaneGeometry(7.2, 9.6), new THREE.MeshBasicMaterial({ map: bt.t, toneMapped: false }), ZG, 8.6, -7.38, world, { cast: false });
    // motor (pengemudi ojek) + kotak paket
    moto(ZG - 2.4, 4.3, 0.25, '#2f9e5a'); moto(ZG - 3.9, 4.0, 0.25, '#2f6fb8'); moto(ZG + 6.0, 3.6, -0.3, '#e2473d');
    for (const [x, z, s] of [[ZG + 3.7, 3.2, 0.7], [ZG + 4.4, 3.4, 0.55], [ZG + 4.0, 3.3, 0.45]]) add(tbox(s, s * 0.7, s, 1), C('#c9955e'), x, s * 0.35 + (s < 0.6 ? 0.5 : 0), z, world);
    courier = moto(ZG + 26, 9.8, -Math.PI / 2, '#f07a28'); // motor kurir yang melintas
    for (const x of [-5, 9]) lamp(ZG + x, 6);
    textBoard(7.0, 3.9, ZG - 15, 6.2, -12.15); // layar gedung (adegan layanan kedua)
    [[-20, 4], [20, 5], [-22, -6], [22, -5]].forEach(([x, z]) => tree(ZG + x, z));
    for (const x of [-4, 4]) add(tbox(2.6, 0.45, 0.6, 1), M.wood, ZG + x, 0.45, 1.6, world);
  }

  // ======================= H: kantor pusat di kota (x=400) =======================
  // Menara kaca dengan papan nama (adegan nama & pendirian), papan peta ilustrasi (kiri), panggung peringkat (kanan).
  groundPlane(paving, 84, 60, ZH, 4);
  add(box(84, 0.04, 7), asphalt, ZH, 0.02, 15, world, { cast: false });
  for (let x = -40; x < 41; x += 4) add(box(2, 0.05, 0.18), lineW, ZH + x, 0.03, 15, world, { cast: false });
  const hq = new THREE.Group(); hq.position.set(ZH, 0, -8); world.add(hq);
  add(tbox(14, 9.4, 8, 2), texM(P.plaster(71, 38), 1, 1, '#eef1f4'), 0, 4.7, 0, hq);
  for (let i = 0; i < 6; i++) if (i !== 2 && i !== 3) { add(box(1.3, 1.5, 0.1), C('#3f6b92'), -5.4 + i * 2.16, 2.0, 4.03, hq, { cast: false }); add(box(1.3, 1.5, 0.1), C('#3f6b92'), -5.4 + i * 2.16, 5.8, 4.03, hq, { cast: false }); }
  add(box(3.0, 2.8, 0.12), C('#2c3446'), 0, 1.4, 4.04, hq, { cast: false });
  add(tbox(14.6, 0.5, 8.6, 1), C('#2e4d6b'), 0, 9.6, 0, hq);
  add(tbox(11, 28, 9, 2), glassTex('#a9c8e0', '#45719a', 4, 9), 0, 14, -9.5, hq);
  add(tbox(10, 20, 8, 2), glassTex('#b9d6ea', '#5a86ab', 4, 7), -15, 10, -22, hq);
  add(tbox(9, 24, 8, 2), glassTex('#a3c4dc', '#3f6b92', 4, 8), 15, 12, -22, hq);
  add(tbox(6.2, 3.8, 0.3, 1), C('#2e4d6b'), ZH, SIGN.y, SIGN.z - 0.2, world);
  signH = makeSign(ZH);
  for (const x of [-7, 7]) { add(new THREE.CylinderGeometry(0.35, 0.28, 0.6, 12), C('#c9b98f'), ZH + x, 0.3, -2.6, world); for (let k = 0; k < 3; k++) add(new THREE.SphereGeometry(0.5, 10, 8), k % 2 ? leaf : leaf2, ZH + x + (k - 1) * 0.3, 1.0 + k * 0.3, -2.6, world); }
  for (const x of [-9, 9, -27, 27]) lamp(ZH + x, 8);
  [[-34, 2], [34, 3], [-30, -14], [31, -12]].forEach(([x, z]) => tree(ZH + x, z));
  // papan berkaki dengan kanvas (peta / peringkat)
  const standBoard = (cw, ch, w, h, x, y, z, rotY) => { const t = canvasTex(cw, ch), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; world.add(g);
    add(tbox(w + 0.5, h + 0.5, 0.3, 1), C('#1d2433'), 0, 0, -0.18, g);
    add(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t.t, toneMapped: false }), 0, 0, 0, g, { cast: false });
    for (const s2 of [-1, 1]) add(tbox(0.3, y - h / 2 + 0.3, 0.3, 1), C('#4a4f5a'), s2 * (w / 2 - 0.6), -(h / 2) - (y - h / 2) / 2 + 0.15, -0.3, g);
    return t; };
  // ---- peta ilustrasi (bukan batas resmi): pulau yang disebut, wilayah, kotak blok, blok yang disebut menyala
  const mapT = standBoard(1200, 1400, 6, 7, ZH + MAPB.x, MAPB.y, MAPB.z, MAPB.rot);
  const BORNEO = [[0.62, 0.17], [0.70, 0.14], [0.78, 0.20], [0.80, 0.27], [0.74, 0.32], [0.76, 0.40], [0.72, 0.47], [0.75, 0.56], [0.70, 0.64], [0.72, 0.72], [0.66, 0.80], [0.58, 0.84], [0.50, 0.81], [0.42, 0.84], [0.33, 0.80], [0.26, 0.72], [0.18, 0.62], [0.14, 0.52], [0.18, 0.44], [0.28, 0.40], [0.36, 0.33], [0.45, 0.30], [0.52, 0.24], [0.57, 0.20]];
  const BLOB = [[0.5, 0.2], [0.72, 0.28], [0.82, 0.5], [0.74, 0.74], [0.5, 0.84], [0.27, 0.74], [0.18, 0.5], [0.28, 0.28]];
  const REG = { TIMUR: [0.66, 0.3], SELATAN: [0.5, 0.82], BARAT: [0.3, 0.56], UTARA: [0.62, 0.26], TENGAH: [0.47, 0.6] };
  let mapKey = '';
  mapDraw = (m) => { if (!m) return; const key = JSON.stringify(m); if (key === mapKey) return; mapKey = key; const g = mapT.g, W2 = 1200, H2 = 1400;
    const X = (u) => 60 + u * 1080, Y = (v) => 180 + v * 1100;
    g.fillStyle = '#9ccbe8'; g.fillRect(0, 0, W2, H2);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(0, k * 175); g.lineTo(W2, k * 175 + 30); g.stroke(); }
    g.fillStyle = '#16304f'; g.fillRect(0, 0, W2, 150); g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 84px Poppins, "DejaVu Sans", Arial, sans-serif';
    g.fillText(String(m.island || 'INDONESIA').toUpperCase(), W2 / 2, 78);
    const poly = m.island === 'Kalimantan' ? BORNEO : BLOB;
    const path = () => { g.beginPath(); poly.forEach(([u, v], i) => (i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v)))); g.closePath(); };
    g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowOffsetY = 12; g.fillStyle = '#8fc36a'; path(); g.fill(); g.restore();
    g.strokeStyle = '#2c4a2a'; g.lineWidth = 10; path(); g.stroke();
    if (m.blocks && m.n >= 2) { // kotak blok di bagian timur-selatan pulau (ilustrasi)
      const cols = 2, rows = Math.ceil(m.blocks / cols), x0 = 0.4, x1 = 0.66, y0 = 0.4, y1 = 0.8;
      g.save(); path(); g.clip();
      for (let b = 0; b < m.blocks; b++) { const r = Math.floor(b / cols), cI = b % cols, bx = X(x0 + (x1 - x0) * cI / cols), by = Y(y0 + (y1 - y0) * r / rows), bw = X(x0 + (x1 - x0) / cols) - X(x0), bh = Y(y0 + (y1 - y0) / rows) - Y(y0);
        const on = m.n >= 3 && b + 1 === m.hi; g.fillStyle = on ? 'rgba(255,214,64,.92)' : 'rgba(255,255,255,.18)'; g.fillRect(bx, by, bw, bh);
        g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.setLineDash([18, 12]); g.strokeRect(bx, by, bw, bh); g.setLineDash([]);
        g.fillStyle = on ? '#1f2a44' : '#ffffff'; g.font = '800 64px Poppins, "DejaVu Sans", Arial, sans-serif'; g.fillText(String(b + 1), bx + bw / 2, by + bh / 2); }
      g.restore(); }
    const chip = (txt, cx, cy, bg, fg, fs = 46) => { g.font = `800 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`; const w = g.measureText(txt).width + 44; g.fillStyle = bg; g.beginPath(); g.roundRect(cx - w / 2, cy - fs * 0.75, w, fs * 1.5, 18); g.fill(); g.fillStyle = fg; g.fillText(txt, cx, cy + 2); };
    if (m.n >= 1) (m.places || []).forEach((p, i) => { const r = Object.keys(REG).find((k) => p.endsWith(' ' + k)); if (r) chip(p, X(REG[r][0]) - (r === 'TIMUR' ? 60 : 0), Y(REG[r][1]) + (i % 2 ? 50 : -50), 'rgba(22,48,79,.88)', '#ffffff', 40); });
    if (m.n >= 3 && m.hi) { chip(`BLOK ${m.hi}`, W2 / 2, 1230, '#d62828', '#ffffff', 64); const pl = (m.places || []).find((p) => !Object.keys(REG).some((k) => p.endsWith(' ' + k))); if (pl) chip(pl, W2 / 2, 1320, '#16304f', '#ffd640', 48); }
    g.fillStyle = 'rgba(22,48,79,.75)'; g.font = '700 34px Poppins, "DejaVu Sans", Arial, sans-serif'; g.textAlign = 'right'; g.fillText('ILUSTRASI', W2 - 30, 190); g.textAlign = 'center';
    mapT.t.needsUpdate = true; };
  // ---- panggung peringkat: papan daftar + podium + piala (tanpa logo)
  const rankT = standBoard(1200, 1000, 6, 5, ZH + RANKB.x, RANKB.y, RANKB.z, RANKB.rot);
  const pod = new THREE.Group(); pod.position.set(ZH + RANKB.x - 0.6, 0, RANKB.z + 3.2); pod.rotation.y = RANKB.rot; world.add(pod);
  for (const [x, h, col] of [[-1.5, 0.8, '#c9ccd2'], [0, 1.25, '#f2c13a'], [1.5, 0.55, '#c98a4a']]) { add(tbox(1.45, h, 1.4, 1), C('#2e4d6b'), x, h / 2, 0, pod); add(box(1.47, 0.08, 1.42), C(col), x, h + 0.04, 0, pod); }
  const gold = C('#f2c13a'); add(new THREE.CylinderGeometry(0.28, 0.36, 0.18, 16), C('#5a3a1a'), 0, 1.34, 0, pod); add(new THREE.CylinderGeometry(0.06, 0.06, 0.35, 10), gold, 0, 1.6, 0, pod);
  const cup = add(new THREE.SphereGeometry(0.34, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), gold, 0, 2.12, 0, pod); cup.rotation.x = Math.PI;
  for (const s2 of [-1, 1]) add(new THREE.TorusGeometry(0.14, 0.035, 8, 14), gold, s2 * 0.38, 2.02, 0, pod).rotation.y = Math.PI / 2;
  let rankKey = '';
  rankDraw = (r) => { if (!r) return; const key = JSON.stringify(r); if (key === rankKey) return; rankKey = key; const g = rankT.g;
    g.fillStyle = '#0d1b2e'; g.fillRect(0, 0, 1200, 1000); g.fillStyle = '#16304f'; g.fillRect(0, 0, 1200, 170);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = r.n >= 1 ? '#ffd640' : '#ffffff'; let fs = 78; g.font = `800 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`; while (g.measureText(r.title).width > 1120 && fs > 40) { fs -= 4; g.font = `800 ${fs}px Poppins, "DejaVu Sans", Arial, sans-serif`; } g.fillText(r.title, 600, 88);
    (r.rows || []).forEach((row, i) => { if (r.n < i + 2) return; const y = 300 + i * 240;
      g.fillStyle = i % 2 ? '#13263f' : '#18304f'; g.fillRect(40, y - 95, 1120, 190);
      g.textAlign = 'left'; g.fillStyle = '#ffd640'; g.font = '900 130px Poppins, "DejaVu Sans", Arial, sans-serif'; const num = row.count ? row.n : '#' + row.n; g.fillText(num, 80, y + 6);
      const nw = g.measureText(num).width; g.fillStyle = '#ffffff'; let ws = 64; g.font = `800 ${ws}px Poppins, "DejaVu Sans", Arial, sans-serif`; while (g.measureText(row.where).width > 1020 - nw && ws > 30) { ws -= 4; g.font = `800 ${ws}px Poppins, "DejaVu Sans", Arial, sans-serif`; } g.fillText(row.where, 120 + nw, y + 6); g.textAlign = 'center'; });
    rankT.t.needsUpdate = true; };

  // ======================= I/J: ruang server & lobi kantor (layar dinding memakai kanvas layar bursa) =======================
  // Ruangan tertutup tanpa logo. Cangkang ruangan tidak membuat bayangan, jadi cahaya tetap masuk seperti lampu ruangan.
  const NOSH = { cast: false };
  const wallScreen = (x, frame) => { add(tbox(11.2, 6.6, 0.5, 1), C(frame), x, SCREEN.y, SCREEN.z - 0.3, world, NOSH);
    add(new THREE.PlaneGeometry(10.4, 5.85), new THREE.MeshBasicMaterial({ map: scr.t, toneMapped: false }), x, SCREEN.y, SCREEN.z, world, NOSH); };
  const glow = (col) => new THREE.MeshBasicMaterial({ color: col, toneMapped: false });
  const room = (x, floorM, wallM, sideM, ceilCol, h = 11) => {
    groundPlane(floorM, 28, 34, x, 11, 0.01);
    add(box(28, h, 0.4), wallM, x, h / 2, -4.0, world, NOSH);
    for (const sx of [-13, 13]) add(box(0.4, h, 34), sideM, x + sx, h / 2, 11, world, NOSH);
    const ce = add(new THREE.PlaneGeometry(28, 34), C(ceilCol), x, h, 11, world, NOSH); ce.rotation.x = Math.PI / 2; };
  // ---- I: ruang server: lantai panggung, deretan rak dengan lampu berkedip, lampu garis di langit-langit
  const gridT = canvasTex(256, 256); gridT.g.fillStyle = '#2a3242'; gridT.g.fillRect(0, 0, 256, 256); gridT.g.strokeStyle = '#3d485c'; gridT.g.lineWidth = 6; gridT.g.strokeRect(3, 3, 250, 250);
  gridT.g.fillStyle = '#323b4e'; for (let i = 0; i < 4; i++) gridT.g.fillRect(40 + i * 50, 120, 30, 16); gridT.t.wrapS = gridT.t.wrapT = THREE.RepeatWrapping; gridT.t.repeat.set(14, 17); gridT.t.needsUpdate = true;
  room(ZI, flat(gridT.t), C('#141c2c'), C('#18202f'), '#0f1522');
  wallScreen(ZI, '#0b111c');
  for (const sx of [-1, 1]) add(box(11.6, 0.08, 0.08), glow('#38d6ff'), ZI, SCREEN.y + sx * 3.45, SCREEN.z - 0.02, world, NOSH); // garis cahaya di atas & bawah layar
  const LED = [glow('#3dff9a'), glow('#38d6ff'), glow('#ffb347'), glow('#3dff9a')], ledOn = LED.map((m) => m.color.clone());
  const rackM = C('#1b2332'), rackFace = C('#232d40');
  for (let k = -5; k <= 5; k++) { const x = ZI + k * 1.12; add(tbox(1.08, 2.3, 1.1, 1), rackM, x, 1.15, -2.9, world); // deretan rak tepat di bawah layar (terlihat di belakang tokoh)
    for (let r = 0; r < 6; r++) { const m = LED[(k + 5 + r * 2) % LED.length]; add(box(0.07, 0.05, 0.03), m, x - 0.36, 0.35 + r * 0.33, -2.33, world, NOSH); add(box(0.07, 0.05, 0.03), m, x - 0.22, 0.35 + r * 0.33, -2.33, world, NOSH);
      add(box(0.5, 0.035, 0.025), C('#3a4660'), x + 0.18, 0.47 + r * 0.33, -2.34, world, NOSH); } }
  add(box(12.4, 0.06, 0.06), glow('#38d6ff'), ZI, 2.33, -2.33, world, NOSH);
  for (const sx of [-1, 1]) for (const rx2 of [4.6, 8.4]) for (let k = 0; k < 9; k++) {
    const z = -1.6 + k * 1.25, x = ZI + sx * rx2; add(tbox(1.1, 2.9, 1.2, 1), rackM, x, 1.45, z, world);
    const fx = x - sx * 0.56; add(box(0.02, 2.6, 1.0), rackFace, fx, 1.5, z, world, NOSH);
    for (let r = 0; r < 7; r++) { const m = LED[(k * 3 + r + (sx > 0 ? 1 : 0) + (rx2 > 6 ? 2 : 0)) % LED.length];
      add(box(0.03, 0.05, 0.08), m, fx - sx * 0.02, 0.5 + r * 0.33, z - 0.36, world, NOSH); add(box(0.03, 0.05, 0.08), m, fx - sx * 0.02, 0.5 + r * 0.33, z - 0.2, world, NOSH);
      add(box(0.025, 0.035, 0.5), C('#3a4660'), fx - sx * 0.015, 0.62 + r * 0.33, z + 0.18, world, NOSH); } }
  for (const sx of [-1, 1]) { add(box(0.08, 0.04, 12), glow('#38d6ff'), ZI + sx * 3.9, 0.03, 3.4, world, NOSH); // garis lantai di lorong
    add(box(0.5, 0.06, 26), glow('#cfe8ff'), ZI + sx * 6.5, 10.9, 9, world, NOSH); add(box(1.6, 0.3, 26), C('#2a3448'), ZI + sx * 6.5, 8.6, 9, world, NOSH); } // lampu & rak kabel atas
  // ---- J: lobi kantor: lantai marmer, dinding kayu di belakang layar LED, meja resepsionis, pilar, sofa, tanaman, dinding kaca
  const marble = texM(P.stone(141, 40, 6, 90, 128, 128), 1, 1, '#f4f1ea'); marble.map.repeat.set(7, 8);
  const woodWall = texM(P.planks(142, Math.PI / 2), 1, 1, '#b98a5c'); woodWall.map.repeat.set(5, 2);
  room(ZJ, marble, woodWall, glassTex('#a9c6dc', '#557d9f', 3, 3), '#f2f0ea');
  wallScreen(ZJ, '#1d2433');
  add(box(11.8, 0.1, 0.1), glow('#ffd28a'), ZJ, SCREEN.y + 3.5, SCREEN.z - 0.1, world, NOSH);
  add(tbox(7.4, 1.1, 1.0, 1), C('#f6f4ef'), ZJ, 0.55, -0.9, world); add(box(7.6, 0.08, 1.2), C('#2b2f38'), ZJ, 1.12, -0.9, world); // meja resepsionis
  add(box(7.42, 0.12, 0.02), glow('#ffd28a'), ZJ, 0.18, -0.39, world, NOSH);
  for (const sx of [-1, 1]) { for (const z of [3, 12]) add(new THREE.CylinderGeometry(0.55, 0.55, 11, 20), C('#e9e4d8'), ZJ + sx * 8.5, 5.5, z, world);
    const so = new THREE.Group(); so.position.set(ZJ + sx * 10.6, 0, 7); so.rotation.y = -sx * Math.PI / 2; world.add(so); // sofa tamu
    add(tbox(3.6, 0.5, 1.1, 1), C('#2f4a6b'), 0, 0.35, 0, so); add(box(3.6, 0.8, 0.3), C('#2f4a6b'), 0, 0.8, -0.45, so); add(tbox(1.4, 0.45, 0.8, 1), C('#8a6a4a'), 0, 0.22, 1.3, so);
    for (const z of [-2.6, 16]) { add(new THREE.CylinderGeometry(0.45, 0.35, 0.8, 14), C('#d8d2c4'), ZJ + sx * 11.4, 0.4, z, world); for (let k = 0; k < 3; k++) add(new THREE.SphereGeometry(0.62, 10, 8), k % 2 ? leaf : leaf2, ZJ + sx * 11.4 + (k - 1) * 0.35, 1.3 + k * 0.35, z, world); } }
  for (let i = 0; i < 5; i++) for (const sx of [-4, 0, 4]) { const d = add(new THREE.CircleGeometry(0.35, 16), glow('#fff6e0'), ZJ + sx, 10.95, 1 + i * 5, world, NOSH); d.rotation.x = Math.PI / 2; }
  // ======================= K: atap gedung malam =======================
  // lantai atap di y = ROOF di atas gedung kaca; papan nama bercahaya, lampu gantung, cerobong AC, tangki air; kota bercahaya di sekeliling.
  add(tbox(34, ROOF, 36, 4), glassTex('#2a3550', '#f2c96a', 4, 8), ZK, ROOF / 2, 7, world, NOSH);
  const roofT = texM(P.stone(151, 220, 6, 34, 128, 128), 1, 1, '#9aa3b4'); roofT.map.repeat.set(9, 9);
  groundPlane(roofT, 34, 36, ZK, 7, ROOF + 0.01);
  for (const [w, d, x, z] of [[34, 0.4, 0, -10.8], [34, 0.4, 0, 24.8], [0.4, 36, -16.8, 7], [0.4, 36, 16.8, 7]]) add(box(w, 1.2, d), C('#5d6678'), ZK + x, ROOF + 0.6, z, world);
  add(box(6.6, 4.2, 0.3), C('#1d2433'), ZK, ROOF + SIGN.y, SIGN.z - 0.2, world); // rangka papan nama
  for (const sx of [-2.4, 2.4]) add(box(0.25, SIGN.y - 1.6, 0.25), C('#3a4150'), ZK + sx, ROOF + (SIGN.y - 1.6) / 2, SIGN.z - 0.35, world);
  const signK = makeSign(ZK); signK.g.position.y += ROOF; { const m = signK.g.children[0]; m.material = new THREE.MeshBasicMaterial({ map: m.material.map, toneMapped: false }); }
  add(box(6.8, 0.1, 0.1), glow('#ffd28a'), ZK, ROOF + SIGN.y + 2.15, SIGN.z, world, NOSH);
  const bulbM = glow('#ffe2a0'); // lampu gantung di antara dua tiang
  for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 8), C('#3a4150'), ZK + sx * 7, ROOF + 2.1, 1.0, world);
  for (let i = 0; i <= 20; i++) { const u = i / 20, x = ZK - 7 + 14 * u, y = ROOF + 3.9 - Math.sin(Math.PI * u) * 0.8; add(new THREE.SphereGeometry(0.07, 8, 6), bulbM, x, y, 1.0, world, NOSH); }
  for (const [x, z] of [[-11, -6], [-8.5, -6], [11, -5]]) { add(tbox(2.0, 1.4, 1.6, 1), C('#c9ccd2'), ZK + x, ROOF + 0.7, z, world); add(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 16), C('#3a4150'), ZK + x, ROOF + 1.43, z, world); }
  add(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 18), C('#8a93a6'), ZK + 12, ROOF + 2.9, 2, world); for (const a of [0, 1, 2, 3]) add(box(0.15, 1.6, 0.15), C('#3a4150'), ZK + 12 + Math.cos(a * 1.57 + 0.8), ROOF + 0.8, 2 + Math.sin(a * 1.57 + 0.8), world);
  add(new THREE.CylinderGeometry(0.06, 0.1, 7, 8), C('#3a4150'), ZK - 13, ROOF + 3.5, -8, world); const beacon = glow('#ff3b3b'); add(new THREE.SphereGeometry(0.18, 10, 8), beacon, ZK - 13, ROOF + 7.1, -8, world, NOSH);
  // kota malam: gedung dengan jendela menyala (tekstur sendiri, tidak terpengaruh cahaya), sebagian lebih rendah dari atap
  const nightWin = (seed) => { const t = canvasTex(256, 512), r = P.rng(seed), g = t.g; g.fillStyle = '#121a2e'; g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 20; j++) { const v = r(); if (v < 0.42) continue; g.fillStyle = v > 0.93 ? '#bfe4ff' : v > 0.7 ? '#ffd98a' : '#f2b45a'; g.fillRect(8 + i * 31, 8 + j * 25, 20, 15); }
    t.t.wrapS = t.t.wrapT = THREE.RepeatWrapping; t.t.needsUpdate = true; return t.t; };
  const NW = [nightWin(161), nightWin(162), nightWin(163)];
  { const r = P.rng(170); for (let i = 0; i < 46; i++) { const a = -Math.PI * 0.05 - r() * Math.PI * 1.1 + (i % 4 === 0 ? Math.PI : 0), d = 38 + r() * 120;
      const x = ZK + Math.cos(a) * d, z = 7 + Math.sin(a) * d * 0.9, w = 7 + r() * 9, h = 12 + r() * (d > 80 ? 90 : 45);
      if (x < ZJ + 60) continue; // jangan masuk ke ruang lobi / server
      const tex = NW[i % 3].clone(); tex.repeat.set(w / 8, h / 10); tex.needsUpdate = true;
      add(box(w, h, w * (0.8 + r() * 0.4)), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), x, h / 2, z, world, NOSH);
      if (h > 60 && i % 3 === 0) add(new THREE.SphereGeometry(0.5, 8, 6), beacon, x, h + 0.6, z, world, NOSH); } }

  const episode = bangunEpisode(ctx, { world, C, canvasTex, flat });
  return {
    ground: 0, clouds: 12,
    update(W, f) {
      episode(W, f);
      const s = W.sign || { v: 0, flip: 0, glow: 0 };
      signA.draw(s); signA.g.scale.y = Math.max(0.02, Math.abs(Math.cos(Math.PI * (s.flip || 0))));
      signK.draw(W.signK || { glow: 0 });
      LED.forEach((m, i) => m.color.copy(ledOn[i]).multiplyScalar(((f >> 2) + i * 3) % 7 === 0 ? 0.25 : 1)); beacon.color.setRGB((f % 40) < 20 ? 1 : 0.25, 0.23, 0.23);
      if (signH) { const h = W.sign2 || {}; signH.draw(h); signH.g.scale.y = Math.max(0.02, Math.abs(Math.cos(Math.PI * (h.flip || 0)))); }
      if (mapDraw) mapDraw(W.map || null); if (rankDraw) rankDraw(W.rank || null);
      drawScreen(W.screen || { mode: 'text', text: '', lit: 0, tick: 0 });
      ship.position.z = -30 - (W.ship || 0); ship.rotation.x = 0.008 * Math.sin(f * 0.05);
      // mobil pertama datang lalu parkir di jalan (tidak menembus gerbang/gedung), mobil kedua menjauh; tanpa lompatan posisi
      cars[0].position.z = 14 + Math.max(0, 30 - f * 0.08); cars[1].position.z = 26 + f * 0.064;
      cars[0].visible = !W.carOff;
      if (exUpper) exUpper.rotation.y = W.dig || 0;
      if (hauler) hauler.position.x = ZF + 12 - (W.haul || 0);
      if (queueDraw) queueDraw(W.queue || 12);
      if (courier) { courier.position.x = ZG + 26 - (W.ride || 0); }
      if (boardDraw) boardDraw(W.board || { text: '' });
    },
  };
}
