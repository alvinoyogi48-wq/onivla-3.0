// Lokasi khusus episode PIK 2: L kawasan properti tepi laut, M pabrik kaleng, N ruang jual-beli saham.
// Tiap klip menampilkan apa yang sedang diucapkan narasi (S.ep = p0..p7).
import { JOB } from './job.js';
import { M as E, clamp, lerp, ramp, idle, blinkAt, walk, q } from './motion.js';
export const zona = (S) => 'EP' + ({ p0: 1, p4: 1, p5: 1, p7: 1, p3: 3, p8: 3 }[S.ep] || 2);
export const XL = 1400, XM = 1800, XN = 1900;
const FONT = 'Poppins, "DejaVu Sans", Arial, sans-serif';
export const cahaya = (S, L) => S.ep === 'p2' ? { ...L.retro, shadowExt: 14 } : { ...L.day, shadowExt: 'p1p3p6p8'.includes(S.ep) ? 13 : 26 };

export function bangun(ctx, { world, C, canvasTex, flat }) {
  const { THREE, add, box, tbox, P, water, M } = ctx, NOSH = { cast: false };
  const G = (x) => { const g = new THREE.Group(); g.position.x = x; world.add(g); return g; };
  const L = G(XL), F = G(XM), N = G(XN);
  const cyl = (r, h, n = 20) => new THREE.CylinderGeometry(r, r, h, n);
  const perak = C('#c9d0d6'), INK = '#1a1518';
  const lukis = (w, h, fn) => { const t = canvasTex(w, h); fn(t.g); t.t.needsUpdate = true; return t.t; };
  const ikon = [(g) => { g.fillStyle = '#d8392b'; g.beginPath(); g.arc(0, 8, 52, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#4f9a3a'; g.beginPath(); g.moveTo(-34, -42); g.lineTo(0, -22); g.lineTo(34, -42); g.lineTo(10, -52); g.lineTo(0, -70); g.lineTo(-10, -52); g.closePath(); g.fill(); g.stroke(); },
    (g) => { g.fillStyle = '#7fb6d8'; g.beginPath(); g.ellipse(-8, 0, 58, 34, 0, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(40, 0); g.lineTo(80, -32); g.lineTo(80, 32); g.closePath(); g.fill(); g.stroke(); g.fillStyle = INK; g.beginPath(); g.arc(-38, -8, 6, 0, 7); g.fill(); },
    (g) => { g.fillStyle = '#f0b52a'; g.beginPath(); g.ellipse(0, -4, 32, 62, 0, 0, 7); g.fill(); g.stroke(); g.lineWidth = 4; for (let y = -40; y < 44; y += 18) { g.beginPath(); g.moveTo(-26, y); g.lineTo(26, y); g.stroke(); } g.lineWidth = 7; g.fillStyle = '#4f9a3a'; g.beginPath(); g.moveTo(0, 66); g.lineTo(-46, 0); g.lineTo(-14, 56); g.lineTo(0, 66); g.lineTo(46, 0); g.lineTo(14, 56); g.closePath(); g.fill(); g.stroke(); }];
  const sisi = ['#c8372d', '#2f6fb8', '#e0a526'].map((col, k) => flat(lukis(1024, 400, (g) => {
    const m = g.createLinearGradient(0, 0, 0, 400); m.addColorStop(0, '#e4e9ec'); m.addColorStop(0.5, '#cfd6da'); m.addColorStop(1, '#b4bdc3'); g.fillStyle = m; g.fillRect(0, 0, 1024, 400);
    g.fillStyle = col; g.fillRect(0, 72, 1024, 256); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, 88, 1024, 8); g.fillRect(0, 304, 1024, 8); g.fillStyle = INK; for (const y of [68, 326]) g.fillRect(0, y, 1024, 7); g.fillStyle = 'rgba(26,21,24,.4)'; for (const y of [24, 40, 356, 374]) g.fillRect(0, y, 1024, 4);
    for (let i = 0; i < 4; i++) { g.save(); g.translate(128 + i * 256, 200); g.fillStyle = '#fff6e0'; g.strokeStyle = INK; g.lineWidth = 7; g.beginPath(); g.ellipse(0, 0, 100, 94, 0, 0, 7); g.fill(); g.stroke(); ikon[k](g); g.restore(); } })));
  const tutupM = flat(lukis(256, 256, (g) => { g.fillStyle = '#dfe5e8'; g.fillRect(0, 0, 256, 256); g.strokeStyle = 'rgba(26,21,24,.55)'; g.lineWidth = 6; for (const q0 of [108, 84]) { g.beginPath(); g.arc(128, 128, q0, 0, 7); g.stroke(); } g.fillStyle = '#b4bdc3'; g.beginPath(); g.ellipse(128, 150, 20, 34, 0, 0, 7); g.fill(); g.stroke(); }));
  const can = (p, x, y, z, k, s = 1) => { const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); p.add(g); const m = add(new THREE.CylinderGeometry(0.43, 0.43, 1.0, 56), [sisi[k % 3], tutupM, tutupM], 0, 0.5, 0, g); m.rotation.y = 0.78 + k * 0.5; return g; };
  const batu = (rx, ry) => { const m = ctx.texM(P.stone(21, 32, 10, 78, 128, 128), 1, 1); m.map.repeat.set(rx, ry); return m; };
  const plester = (seed, col, rx = 1, ry = 1) => ctx.texM(P.plaster(seed, 40), rx, ry, col), papan = (seed, col, rx = 2, ry = 1) => ctx.texM(P.planks(seed), rx, ry, col);
  const plane = (p, w, d, mat, x, y, z) => { const m = add(new THREE.PlaneGeometry(w, d), mat, x, y, z, p, NOSH); m.rotation.x = -Math.PI / 2; return m; };
  const teks = (g, t, x, y, fs, max, col, w = 800) => { g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; do { g.font = `${w} ${fs}px ${FONT}`; fs -= 4; } while (g.measureText(t).width > max && fs > 20); g.fillText(t, x, y); };

  // ---------- L: kawasan properti ----------
  plane(L, 360, 150, C('#8fbf5e'), 0, 0, -20); plane(L, 13, 86, batu(4, 26), 0, 0.02, -3); plane(L, 5, 44, C('#5b5a5f'), 0, 0.04, -23);
  for (let z = -8; z > -43; z -= 6) plane(L, 0.25, 2.6, C('#f4f1e6'), 0, 0.06, z);
  water(700, 500, 0, -0.3, -330, L);
  for (const s of [-1, 1]) { const rum = plane(L, 1.6, 40, C('#6fae45'), s * 3.4, 0.07, -24); rum.receiveShadow = true; }
  for (let i = -3; i <= 3; i++) plane(L, 0.42, 1.6, C('#f4f1e6'), i * 0.72, 0.07, -4.2);
  const bulat = (x, y, z, q0, col, p = L) => add(new THREE.SphereGeometry(q0, 18, 14), C(col), x, y, z, p);
  const pohon = (x, z, k = 1) => { add(new THREE.CylinderGeometry(0.2 * k, 0.32 * k, 2.4 * k, 10), M.trunk, x, 1.2 * k, z, L); bulat(x - 0.8 * k, 2.9 * k, z, 1.15 * k, '#4f8a3a'); bulat(x + 0.8 * k, 3.0 * k, z - 0.2, 1.2 * k, '#6aa246'); bulat(x, 3.9 * k, z, 1.3 * k, '#5b9640'); };
  for (let i = -9; i <= 9; i++) { bulat(i * 2.6, 0.7, -47, 1.5, i % 2 ? '#5b9640' : '#4f8a3a'); if (i % 2) pohon(i * 2.7, -50, 1.5 + (Math.abs(i) % 3) * 0.2); }
  // dinding jendela: bingkai, pantulan kaca, tirai, dan garis lantai dilukis; pelat balkon dibuat sungguhan supaya ada bayangan
  const jendela = (seed, dinding, kaca, jenis) => lukis(512, 256, (g) => { const rn = P.rng(seed); g.fillStyle = dinding; g.fillRect(0, 0, 512, 256); for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(90,70,40,${0.03 + rn() * 0.05})`; g.beginPath(); g.ellipse(rn() * 512, rn() * 256, 14 + rn() * 30, 8 + rn() * 12, 0, 0, 7); g.fill(); }
    const n = jenis ? 4 : 3, w = 512 / n; for (let i = 0; i < n; i++) { const x = i * w + (jenis ? 7 : 24), ww = w - (jenis ? 14 : 48), y = jenis ? 20 : 58, h = jenis ? 212 : 150; const m = g.createLinearGradient(0, y, 0, y + h); m.addColorStop(0, kaca[0]); m.addColorStop(1, kaca[1]); g.fillStyle = m; g.fillRect(x, y, ww, h);
      g.save(); g.beginPath(); g.rect(x, y, ww, h); g.clip(); if (rn() > 0.5) { g.fillStyle = 'rgba(255,246,220,.75)'; g.fillRect(x, y, ww * 0.32, h); } g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(x + ww * 0.45, y); g.lineTo(x + ww * 0.7, y); g.lineTo(x + ww * 0.4, y + h); g.lineTo(x + ww * 0.15, y + h); g.fill(); g.fillStyle = 'rgba(20,30,50,.35)'; g.fillRect(x, y, ww, 18); g.restore();
      g.strokeStyle = '#fdfaf2'; g.lineWidth = 12; g.strokeRect(x, y, ww, h); g.lineWidth = 7; g.beginPath(); g.moveTo(x + ww / 2, y); g.lineTo(x + ww / 2, y + h); g.stroke(); g.strokeStyle = 'rgba(26,21,24,.7)'; g.lineWidth = 4; g.strokeRect(x - 7, y - 7, ww + 14, h + 14); }
    g.fillStyle = 'rgba(26,21,24,.55)'; g.fillRect(0, 0, 512, 5); });
  const TX = [jendela(3, '#f3e6cc', ['#8cc6e0', '#4f8fb8'], 0), jendela(4, '#dfe8ea', ['#7fc0dc', '#2f78a4'], 1), jendela(5, '#efc9a6', ['#8cc6e0', '#4a86ac'], 0), jendela(6, '#cfe0cf', ['#9accdf', '#4f8fae'], 0)];
  const ATAP = ['#d9cfb8', '#b9c6cc', '#a8432f', '#8fa88f'], towers = [], LT = 2.3;
  // [x, z, lebar, lantai, jenis]: tinggi ke belakang bertahap, celah di tengah supaya langit dan laut terlihat
  [[-13, -17, 7, 5, 0], [13.5, -18, 7, 6, 2], [-15, -28, 8, 8, 1], [16, -30, 8, 7, 3], [-14.5, -41, 7.5, 9, 2], [14.5, -43, 7.5, 11, 1], [-27, -36, 9, 7, 3], [28, -40, 9, 9, 0], [-24, -58, 9, 13, 0], [23, -60, 9, 12, 3], [-13, -62, 7, 10, 1], [12, -64, 7, 14, 2], [-40, -58, 11, 10, 2], [40, -62, 11, 12, 1]].forEach(([x, z, w, n, k], i) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); L.add(g); const h = n * LT, d = w * 0.85, t = TX[k].clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(k === 1 ? 2 : Math.max(1, Math.round(w / 6)), n); t.needsUpdate = true; const y0 = 2.6;
    const at = C(ATAP[k]), pelat = C(k === 1 ? '#a9bcc6' : '#fbf5e6'); add(box(w, h, d), [flat(t), flat(t), at, at, flat(t), flat(t)], 0, y0 + h / 2, 0, g);
    add(box(w + 1.2, y0, d + 1.2), C('#e9dcc2'), 0, y0 / 2, 0, g); add(box(w + 0.2, 1.5, 0.3), C('#4f87a8'), 0, 1.05, d / 2 + 0.6, g); add(box(w + 2.2, 0.35, d + 2.4), C(k === 2 ? '#a8432f' : '#d9774a'), 0, y0, 0.2, g);
    for (let j = 1; j <= n; j++) { if (k === 1 && j % 2 && j < n) continue; add(box(w + 0.9, 0.3, d + 1.1), pelat, 0, y0 + j * LT, 0.1, g); }
    if (k !== 1) for (let j = 0; j < n; j++) for (const sx of [-1, 1]) { add(box(w * 0.3, 0.75, 1.0), C(k === 2 ? '#fff1dc' : '#ffffff'), sx * w * 0.3, y0 + j * LT + 0.5, d / 2 + 0.55, g); }
    if (k === 2) { const a = add(new THREE.ConeGeometry(w * 0.78, 2.6, 4), at, 0, y0 + h + 1.4, 0, g); a.rotation.y = Math.PI / 4; } else { add(box(w * 0.5, 1.4, d * 0.5), at, 0, y0 + h + 0.8, 0, g); if (k === 1) add(cyl(0.1, 4, 8), C('#c0272d'), 0, y0 + h + 3, 0, g); else for (const sx of [-1, 1]) bulat(sx * w * 0.36, y0 + h + 0.7, d * 0.3, 0.75, '#6aa246', g); }
    towers.push({ g, d: i * 0.045 }); });
  { const g = new THREE.Group(); g.position.set(1.5, 0, -88); L.add(g); const t = TX[1].clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 14); t.needsUpdate = true; add(new THREE.CylinderGeometry(3.6, 4.6, 32, 40), flat(t), 0, 16, 0, g); for (let j = 1; j < 7; j++) add(new THREE.CylinderGeometry(4.9 - j * 0.14, 4.9 - j * 0.14, 0.4, 40), C('#fbf5e6'), 0, j * 4.6, 0, g); add(new THREE.ConeGeometry(3.8, 6, 40), C('#e0a526'), 0, 35, 0, g); towers.push({ g, d: 0.5 }); }
  const houses = [];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const g = new THREE.Group(); g.position.set(s * (8.6 + i * 6.2), 0, -7.5); L.add(g);
    add(tbox(4.6, 3.2, 4, 1), plester(40 + i, ['#f2d6a8', '#cfe3d2', '#f4c7b5'][i]), 0, 1.6, 0, g); const rf = add(new THREE.ConeGeometry(3.9, 2, 4), C('#a8432f'), 0, 4.2, 0, g); rf.rotation.y = Math.PI / 4;
    add(box(1.1, 2, 0.24), C('#7a5434'), 0, 1.0, 2.05, g); add(box(1.8, 0.25, 1.2), C('#a8432f'), 0, 2.25, 2.4, g); for (const w of [-1.55, 1.55]) { add(box(1.15, 1.25, 0.2), C('#fdfaf2'), w, 1.75, 2.0, g); add(box(0.85, 0.95, 0.24), C('#6fb0d0'), w, 1.75, 2.03, g); bulat(w, 0.4, 2.7, 0.5, '#5b9640', g); } houses.push({ g, d: 0.1 + i * 0.08 }); }
  const daun = [C('#4f9a3a'), C('#6ab04a')], palm = (x, z) => { const g = new THREE.Group(); g.position.set(x, 0, z); L.add(g); add(new THREE.CylinderGeometry(0.13, 0.22, 4.6, 12), M.trunk, 0, 2.3, 0, g);
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; for (const [q0, y, tl, ln] of [[0.7, 4.65, 0.05, 0.85], [1.75, 4.3, -0.6, 0.75]]) { const b = add(new THREE.SphereGeometry(1, 12, 8), daun[k % 2], Math.cos(a) * q0, y, Math.sin(a) * q0, g); b.scale.set(ln, 0.13, 0.34); b.rotation.set(0, -a, tl, 'YXZ'); } } };
  for (const z of [-3, -12, -21, -30, -39]) { palm(-5.6, z); palm(5.6, z); }
  for (const [x, z] of [[-4.4, 1.5], [4.4, 1.5], [-4.4, -8], [4.4, -8]]) { add(new THREE.CylinderGeometry(0.08, 0.12, 4.2, 12), C('#2d3a3a'), x, 2.1, z, L); bulat(x, 4.35, z, 0.28, '#fff2c4'); }
  // tumpukan uang: koin emas dan ikatan uang kertas
  const money = new THREE.Group(); L.add(money); const stacks = [], KH = 0.21;
  const koin = lukis(1024, 64, (g) => { const m = g.createLinearGradient(0, 0, 0, 64); m.addColorStop(0, '#ffdf6b'); m.addColorStop(0.45, '#f5bf2c'); m.addColorStop(1, '#d8920f'); g.fillStyle = m; g.fillRect(0, 0, 1024, 64); g.fillStyle = 'rgba(140,84,8,.45)'; for (let x = 0; x < 1024; x += 16) g.fillRect(x, 14, 5, 38); g.fillStyle = INK; g.fillRect(0, 58, 1024, 6); });
  const muka = flat(lukis(256, 256, (g) => { g.fillStyle = '#ffd34a'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#b9780c'; g.lineWidth = 9; g.beginPath(); g.arc(128, 128, 100, 0, 7); g.stroke(); teks(g, 'Rp', 128, 134, 110, 170, '#b9780c', 900); }));
  [[-3.3, 0.2, 24], [-1.75, 1.6, 17], [3.3, 0, 28], [1.75, 1.4, 21], [-4.9, -0.2, 20], [4.9, -0.4, 13], [0, -2.2, 32]].forEach(([x, z, n], i) => { const t = koin.clone(), h = n * KH; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, n); t.needsUpdate = true; const g = new THREE.Group(); g.position.set(x, 0, z); money.add(g); const c = add(new THREE.CylinderGeometry(0.7, 0.7, h, 56), [flat(t), muka, muka], 0, 0, 0, g); stacks.push({ c, h, n, d: i * 0.05 }); });
  const kertas = flat(lukis(512, 128, (g) => { g.fillStyle = '#e06a84'; g.fillRect(0, 0, 512, 128); g.strokeStyle = 'rgba(110,20,50,.45)'; g.lineWidth = 3; for (let y = 14; y < 128; y += 14) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); } g.fillStyle = '#fff6e4'; g.fillRect(206, 0, 100, 128); g.fillStyle = INK; g.fillRect(202, 0, 5, 128); g.fillRect(305, 0, 5, 128); }));
  const kertasAtas = flat(lukis(512, 256, (g) => { g.fillStyle = '#ea7f97'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#a8324e'; g.lineWidth = 7; g.strokeRect(22, 22, 468, 212); g.fillStyle = '#fff6e4'; g.fillRect(206, 0, 100, 256); g.fillStyle = INK; g.fillRect(202, 0, 5, 256); g.fillRect(305, 0, 5, 256); teks(g, 'Rp', 110, 134, 90, 150, '#a8324e', 900); teks(g, 'Rp', 402, 134, 90, 150, '#a8324e', 900); })), kertasSisi = C('#e06a84');
  const ikat = (p, x, y, z, w = 1.5, h = 0.3, d = 0.75) => add(box(w, h, d), [kertasSisi, kertasSisi, kertasAtas, kertasAtas, kertas, kertas], x, y, z, p);
  for (const [x, z, n, ry] of [[-1.7, 3.6, 4, 0.3], [1.8, 3.7, 3, -0.35], [-3.4, 3.2, 3, 0.7], [3.5, 3.0, 5, -0.6]]) for (let k = 0; k < n; k++) ikat(money, x, 0.22 + k * 0.3, z).rotation.y = ry + (k % 2) * 0.16;
  // kaleng yang ditinggalkan
  const left = new THREE.Group(); L.add(left);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - r; i++) can(left, -2.6 + (i - (2 - r) / 2) * 0.9, r * 1.02, 3.2, r + i);
  for (const [x, z, ry, k] of [[-0.7, 4.4, 0.5, 0], [0.9, 3.4, -0.6, 1], [2.6, 4.2, 1.1, 2], [-3.6, 5.2, -0.3, 1]]) { const g = can(left, x, 0.42, z, k); g.rotation.set(Math.PI / 2, 0, ry); }
  // gapura kawasan dengan papan nama yang berganti
  const gate = new THREE.Group(); L.add(gate); for (const s of [-1, 1]) { add(tbox(1.1, 8.2, 1.1, 1), C('#f6f1e4'), s * 3.9, 4.1, -2, gate); add(tbox(1.5, 0.4, 1.5, 1), C('#d9a441'), s * 3.9, 8.3, -2, gate); }
  add(tbox(8.6, 3.5, 0.5, 1), C('#1f4e6e'), 0, 6.0, -2, gate); const nm = canvasTex(1600, 700), nmM = add(new THREE.PlaneGeometry(6.7, 2.95), flat(nm.t), 0, 6.0, -1.72, gate, NOSH); let nk = '';
  const drawName = (k) => { if (k === nk) return; nk = k; const g = nm.g; g.fillStyle = k === 'b' ? '#fffaf0' : '#d8cdb8'; g.fillRect(0, 0, 1600, 700);
    const T = k === 'b' ? ['PANTAI INDAH', 'KAPUK DUA', 'NAMA SEJAK 2023'] : ['PRATAMA ABADI', 'NUSA INDUSTRI', 'NAMA LAMA'];
    teks(g, T[0], 800, 160, 210, 1440, '#17324a', 900); teks(g, T[1], 800, 375, 210, 1440, '#17324a', 900); teks(g, T[2], 800, 590, 110, 1300, k === 'b' ? '#c0272d' : '#7a6a52'); nm.t.needsUpdate = true; };
  // dua papan pilihan
  const pilih = new THREE.Group(); L.add(pilih); pilih.scale.setScalar(0.67); pilih.position.set(0, 0.75, 0.5); for (const [x, t, col] of [[-1.75, 'PIK 1', '#2f7fb8'], [1.75, 'PIK 2', '#d2452f']]) { add(cyl(0.11, 3.4, 10), C('#5a4a3a'), x, 1.7, 0.2, pilih); add(tbox(2.9, 1.6, 0.25, 1), C('#ffffff'), x, 3.7, 0.3, pilih);
    const c = canvasTex(800, 420); c.g.fillStyle = col; c.g.fillRect(0, 0, 800, 420); teks(c.g, t, 400, 220, 250, 700, '#ffffff', 900); c.t.needsUpdate = true; add(new THREE.PlaneGeometry(2.66, 1.38), flat(c.t), x, 3.7, 0.44, pilih, NOSH); }

  // ---------- M: di dalam pabrik kaleng ----------
  plane(F, 60, 48, batu(20, 16), 0, 0, 5); add(tbox(40, 13, 0.5, 2), plester(51, '#e6c58e'), 0, 6.5, -6, F);
  for (const s of [-1, 1]) add(tbox(0.5, 13, 34, 2), plester(52, '#dcb880'), s * 15, 6.5, 8, F, NOSH);
  for (let i = -3; i <= 3; i++) { add(box(2.4, 1.7, 0.1), C('#bfe0ee'), i * 3.6, 10.2, -5.7, F, NOSH); add(box(0.4, 13, 0.7), M.wood, i * 3.6 + 1.8, 6.5, -5.6, F); }
  add(tbox(40, 2.6, 0.2, 2), papan(53, '#c98a55', 1, 1), 0, 1.3, -5.65, F);
  add(tbox(6.6, 2.7, 0.3, 1), C('#5a3a24'), 0, 7.1, -5.3, F); const sg = canvasTex(1400, 540); sg.g.fillStyle = '#f6ecd2'; sg.g.fillRect(0, 0, 1400, 540); teks(sg.g, 'PABRIK KALENG', 700, 190, 180, 1280, '#a8322a', 900); teks(sg.g, 'TANGERANG · 2001', 700, 400, 120, 1200, '#3a2a22'); sg.t.needsUpdate = true; add(new THREE.PlaneGeometry(6.2, 2.4), flat(sg.t), 0, 7.1, -5.12, F, NOSH);
  const belt = (z) => { add(tbox(26, 0.25, 1.5, 1), C('#3a3a40'), 0, 1.1, z, F); add(box(26, 0.5, 0.14), C('#e0a526'), 0, 1.08, z + 0.8, F); for (let x = -12; x <= 12; x += 3) add(box(0.2, 1.0, 1.2), C('#5c5a57'), x, 0.5, z, F); for (let x = -12.5; x <= 12.5; x += 1) { const r = add(cyl(0.12, 0.3, 32), C('#a9adb4'), x, 1.1, z + 0.88, F); r.rotation.x = Math.PI / 2; } };
  belt(0); belt(-3.4); const run = []; for (let i = 0; i < 18; i++) { run.push({ g: can(F, 0, 1.24, 0, i), i, s: 1 }); run.push({ g: can(F, 0, 1.24, -3.4, i + 1), i, s: -1 }); }
  const press = new THREE.Group(); F.add(press); for (const s of [-1, 1]) add(tbox(0.4, 4.4, 1.9, 1), C('#3f7a6a'), 3.4 + s * 1.1, 2.2, 0, press); add(tbox(2.8, 1.1, 2.1, 1), C('#4f9a84'), 3.4, 4.5, 0, press); add(cyl(0.2, 1.6, 12), perak, 3.4, 3.6, 0, press); const head = add(cyl(0.62, 0.4, 48), C('#e0a526'), 3.4, 2.7, 0, press);
  for (const cx of [-8.5, 8.5]) for (let r = 0; r < 4; r++) for (let i = 0; i < 4 - r; i++) can(F, cx + (i - (3 - r) / 2) * 0.92, r * 1.02, 3.0, r + i);
  for (const cx of [-3.7, 4.4]) for (let r = 0; r < 2; r++) for (let i = 0; i < 2 - r; i++) can(F, cx + (i - (1 - r) / 2) * 0.92, r * 1.02, 3.6, r + i);

  // ---------- N: ruang jual-beli saham ----------
  plane(N, 40, 40, papan(54, '#e0a870', 10, 10), 0, 0, 5); add(tbox(30, 24, 0.4, 2), plester(55, "#8fb4c8"), 0, 12, -5, N); add(tbox(30, 2.4, 0.2, 2), papan(56, "#c07a48", 1, 1), 0, 1.2, -4.7, N); for (const s of [-1, 1]) add(tbox(0.4, 12, 30, 2), plester(57, '#84a8bc'), s * 10, 6, 8, N, NOSH);
  for (const x of [-6.5, 6.5]) { add(cyl(0.5, 0.9, 14), C('#efe8da'), x, 0.45, -3.6, N); for (let k = 0; k < 3; k++) add(new THREE.SphereGeometry(0.7, 10, 8), C(k % 2 ? '#4f8a3a' : '#6aa246'), x + (k - 1) * 0.4, 1.5 + (k % 2) * 0.5, -3.6, N); }
  add(tbox(6.2, 6.0, 0.3, 1), C('#d9a441'), 0, 6.0, -4.7, N); const pc = canvasTex(1000, 970); add(new THREE.PlaneGeometry(5.8, 5.63), flat(pc.t), 0, 6.0, -4.52, N, NOSH); let pk = '';
  const drawPie = (v) => { if (String(v) === pk) return; pk = String(v); const g = pc.g; g.fillStyle = '#fffaf0'; g.fillRect(0, 0, 1000, 970); if (v < 0) { teks(g, 'TAHUN', 500, 270, 130, 800, '#17324a', 900); teks(g, '2021', 500, 540, 380, 900, '#d2452f', 900); pc.t.needsUpdate = true; return; } teks(g, 'SAHAM DIBELI', 500, 95, 105, 860, '#17324a', 900);
    g.fillStyle = '#d8d2c4'; g.beginPath(); g.arc(500, 550, 350, 0, 7); g.fill(); if (v > 0) { g.fillStyle = '#d2452f'; g.beginPath(); g.moveTo(500, 550); g.arc(500, 550, 350, -Math.PI / 2, -Math.PI / 2 + v / 100 * 2 * Math.PI); g.fill(); }
    g.strokeStyle = '#17324a'; g.lineWidth = 12; g.beginPath(); g.arc(500, 550, 350, 0, 7); g.stroke(); g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(500, 550, 205, 0, 7); g.fill(); g.stroke(); teks(g, Math.round(v) + '%', 500, 560, 170, 360, '#d2452f', 900); pc.t.needsUpdate = true; };
  add(tbox(5.6, 0.22, 1.9, 1), papan(58, '#b56a3a', 1, 1), 0, 0.85, 0.8, N); for (const x of [-2.5, 2.5]) add(box(0.25, 0.75, 1.4), C('#5a3420'), x, 0.38, 0.8, N);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3 - i; k++) ikat(N, (k - (2 - i) / 2) * 0.8, 1.07 + i * 0.21, 0.9, 0.75, 0.2, 0.42);
  const tags = [['AGUNG SEDAYU', -1.22], ['SALIM GROUP', 1.22]].map(([t, x]) => { const g = new THREE.Group(); g.position.set(x, 2.62, 3.2); N.add(g); add(tbox(2.2, 0.72, 0.12, 1), C('#17324a'), 0, 0, 0, g); const c = canvasTex(900, 260); c.g.fillStyle = '#f5bf2c'; c.g.fillRect(0, 0, 900, 260); teks(c.g, t, 450, 135, 130, 830, '#17324a', 900); c.t.needsUpdate = true; add(new THREE.PlaneGeometry(2.08, 0.6), flat(c.t), 0, 0, 0.08, g, NOSH); return g; });

  return (W, f) => { const p = W.ep; L.visible = F.visible = N.visible = !!p; if (!p) return;
    const pop = (o, k) => { o.visible = k > 0.01; o.scale.set(1, Math.max(0.01, k), 1); };
    towers.forEach(({ g, d }) => pop(g, E.back(clamp((p.grow - d) / 0.35), 1.1))); houses.forEach(({ g, d }) => pop(g, E.back(clamp((p.grow - d) / 0.3), 1.1)));
    money.visible = p.id === 'p0'; left.visible = p.id === 'p4'; gate.visible = p.id === 'p5'; pilih.visible = p.id === 'p7';
    stacks.forEach(({ c, h, n, d }) => { const v = Math.ceil(n * clamp((p.uang - d) / 0.6)); c.position.y = v * KH - h / 2 + 0.06; });
    drawName(p.nama); nmM.scale.y = gate.scale.y = 1; nmM.scale.y = Math.max(0.03, p.flip);
    drawPie(p.saham); tags.forEach((g, i) => { const k = p.id === 'p3' ? p.tag[i] : 0; g.visible = k > 0.01; g.scale.setScalar(Math.max(0.01, k)); });
    run.forEach(({ g, i, s }) => { g.position.x = s * ((((i * 1.4 + f * 0.05) % 25.2) + 25.2) % 25.2 - 12.6); }); head.position.y = 2.55 + 0.4 * Math.abs(Math.cos(f * 0.05 / 1.4 * Math.PI));
  };
}

const EV = JOB.peristiwa || {}; // frame saat katanya diucapkan (tools/episode.mjs)
export const keadaan = (S, f) => ({ id: S.ep, grow: S.ep === 'p4' ? ramp(f, EV.properti, S.b - 6) * 1.0 : 1, uang: S.ep === 'p0' ? 0.5 + 0.6 * E.easeOut(ramp(f, 0, 72)) : 1,
  nama: f >= EV.nama ? 'b' : 'a', flip: S.ep === 'p5' ? clamp(Math.abs(f - EV.nama) / 6) : 1, saham: S.ep === 'p8' ? Math.round(80 * E.easeOut(ramp(f, S.a, EV.persen + 26))) : -1,
  tag: [E.back(ramp(f, EV.agung, EV.agung + 10)), E.back(ramp(f, EV.salim, EV.salim + 10))] });
const CAM = { // [posisi, arah pandang, fov] awal -> akhir
  p0: [[[XL + 0.3, 2.0, 10.6], [XL + 0.05, 2.5, -4], 44], [[XL + 2.4, 4.8, 17], [XL, 4.9, -12], 47], 'easeOut'],
  p1: [[[XM - 3.0, 2.3, 4.4], [XM - 1.2, 1.7, 0], 44], [[XM - 0.4, 2.7, 6.6], [XM + 0.1, 2.2, 0], 46]],
  p2: [[[XM - 3.0, 2.6, 12.6], [XM - 0.4, 3.6, -3], 46], [[XM + 0.2, 2.5, 10.2], [XM - 0.4, 3.5, -3], 46]],
  p3: [[[XN - 2.2, 3.0, 15.4], [XN, 4.3, -2], 46], [[XN + 0.5, 2.8, 13.6], [XN, 4.4, -2], 45]],
  p8: [[[XN + 1.4, 3.1, 11.6], [XN + 0.1, 4.2, -4.5], 47], [[XN - 0.5, 2.8, 13.2], [XN, 4.1, -4.5], 47]],
  p4: [[[XL - 0.7, 2.1, 12.4], [XL - 0.1, 2.6, -4], 46], [[XL + 0.8, 3.0, 14.8], [XL + 0.2, 4.6, -12], 48]],
  p5: [[[XL - 2.2, 2.4, 17.6], [XL, 5.0, -2], 46], [[XL + 0.3, 2.6, 15.6], [XL, 4.9, -2], 44]],
  p6: [[[XM + 1.5, 2.2, 6.6], [XM + 0.1, 1.9, 0], 46], [[XM + 0.2, 2.4, 7.8], [XM + 0.1, 2.1, 0], 46]],
  p7: [[[XL + 2.8, 5.4, 19], [XL, 5.0, -12], 47], [[XL + 0.3, 2.0, 10.6], [XL + 0.05, 2.5, -4], 44]],
};
export const kamera = (S, f) => { const [a, b, e] = CAM[S.ep], t = E[e === 'easeOut' ? 'bellOut' : 'bell'](ramp(f, S.a, S.b)), l3 = (x, y) => x.map((v, i) => lerp(v, y[i], t));
  const pos = l3(a[0], b[0]); return { pos, look: l3(a[1], b[1]), fov: lerp(a[2], b[2], t), roll: 0, shadowAt: S.ep === 'p1' || S.ep === 'p2' || S.ep === 'p6' ? [XM, 1, 1] : S.ep === 'p3' || S.ep === 'p8' ? [XN, 1, 1] : [XL, 2, 1] }; };

const jas = (tunic, tie, skin, ex = {}) => ({ tunic, collar: true, tie, skin, hair: '#1f1714', pants: '#20283a', shoes: '#202020', ...ex });
const JA = jas('#24364f', '#d2452f', '#f0c49c'), JB = jas('#4a3a5a', '#e0a526', '#d9a57a', { stout: true });
const PEK = { tunic: '#2c5a8a', skin: '#c4895e', cap: '#f2c13a', apron: '#e8e0cc', pants: '#2c3446', shoes: '#3a2a22' };
export const tokoh = (S, f, T) => { const out = [], u = ramp(f, S.a, S.b), tint = S.ep === 'p2' ? '#f4e6cc' : '#ffffff';
  const A = (who, seed, o, x, z, ex = {}) => { const i = idle(f, seed), O = { seed, blink: blinkAt(f, seed), bob: q(i.bob, 3), tilt: q(i.tilt, 1), headTilt: q(i.headTilt, 1), ...o }; const nm = typeof who === 'string' ? who : 'o' + seed;
    out.push({ who: typeof who === 'string' ? who : 'petugas', key: nm + JSON.stringify(O), draw: (p) => T.tokoh(p, who, O), x, y: 0, z, tint, ...ex }); };
  const jalan = (s) => { const w = walk(f, S.a, 1, 0.7); return { bob: q(Math.abs(Math.sin(w.phase * 6.283)) * 0.02, 3), tilt: q(3 * Math.sin(w.phase * 6.283 + s), 1), wk: q(w.phase, 2) }; };
  const gembira = (s) => ({ bob: q(Math.abs(Math.sin((f + s) * 0.35)) * 0.03, 3) });
  switch (S.ep) {
    case 'p0': A('alvino:' + S.baju, 31, { L: 'up', R: 'up', expr: 'shock', facing: 0, ...gembira(0) }, XL + 0.05, 5.8); break;
    case 'p1': A('alvino:' + S.baju, 31, f >= S.a + 32 ? { L: 'up', R: 'up', expr: 'shock', facing: 0, ...gembira(0) } : { R: 'head', expr: 'bingung', facing: -1, look: -0.4 }, XM + 0.35, 2.3); A(PEK, 41, { R: 'lift', expr: 'smile', facing: 1 }, XM - 0.6, -1.7); A(PEK, 42, { R: 'point', expr: 'smile', facing: -1 }, XM + 5.8, 1.8); break;
    case 'p2': A('alvino:' + S.baju, 31, f < S.a + 40 ? { R: 'point', L: 'hip', expr: 'yakin', facing: 1, look: 0.4 } : f < S.a + 79 ? { R: 'head', expr: 'bingung', facing: 1, look: 0.4 } : { R: 'thumb', L: 'hip', expr: 'laugh', facing: 0, ...gembira(4) }, XM - 0.9, 4.4); A(PEK, 41, { R: 'lift', expr: 'smile', facing: 1 }, XM + 1.0, 2.2); A(PEK, 42, { L: 'hip', R: 'wave', wv: q(f * 0.3, 1), expr: 'grin', facing: -1 }, XM - 1.6, -1.7); break;
    case 'p3': { const m = (f0) => E.smooth(ramp(f, f0 - 36, f0)), ja = m(EV.agung), jb = m(EV.salim), O1 = ja < 1 ? jalan(1) : gembira(2), O2 = jb < 1 ? jalan(3) : gembira(8);
      A(JA, 51, { R: ja < 1 ? 'hang' : 'wave', wv: q(f * 0.3, 1), L: 'hip', expr: 'grin', facing: 1, ...O1 }, q(XN - 1.22 - 3.4 * (1 - ja), 2), 3.2);
      A(JB, 52, { R: jb < 1 ? 'hang' : 'wave', wv: q(f * 0.3 + 1, 1), L: 'hip', expr: 'grin', facing: -1, ...O2 }, q(XN + 1.22 + 3.4 * (1 - jb), 2), 3.2); break; }
    case 'p8': { const w = f > EV.persen + 14;
      A('alvino:' + S.baju, 31, w ? { L: 'up', R: 'up', expr: 'shock', facing: 0, ...gembira(0) } : { R: 'point', L: 'hip', expr: 'bingung', facing: 1, look: 0.4 }, XN + 0.1, 4.4);
      A(JA, 51, { R: 'thumb', L: 'hip', expr: 'grin', facing: 1, ...gembira(2) }, XN - 1.6, 2.6); A(JB, 52, { R: 'thumb', L: 'hip', expr: 'grin', facing: -1, ...gembira(8) }, XN + 1.6, 2.6); break; }
    case 'p4': { const naik = f >= EV.properti + 8; A('alvino:' + S.baju, 31, naik ? { L: 'up', R: 'point', expr: 'shock', facing: 1, look: 0.3 } : { R: 'head', expr: 'bingung', facing: -1, look: -0.4 }, XL + 0.9, 6.6); break; }
    case 'p5': { const b = f >= EV.nama; A('alvino:' + S.baju, 31, b ? { R: 'point', L: 'hip', expr: 'grin', facing: 1 } : { R: 'head', expr: 'yakin', facing: 1, look: 0.4 }, XL - 0.7, 8.6);
      A('ibu', 13, b ? { L: 'up', R: 'up', expr: 'laugh', facing: 0, ...gembira(3) } : { expr: 'smile', facing: -1 }, XL + 1.5, 6.4); A('pemuda', 9, { L: 'phone', expr: b ? 'grin' : 'squint', facing: 1 }, XL - 2.3, 5.6); break; }
    case 'p6': A(PEK, 41, { R: 'wave', wv: q(f * 0.35, 1), expr: 'grin', facing: 1 }, XM - 0.6, -1.7); A('alvino:' + S.baju, 31, { R: 'point', L: 'up', expr: 'shock', facing: 1, look: 0.4 }, XM - 0.2, 2.6); break;
    case 'p7': A('alvino:' + S.baju, 31, u < 0.45 ? { R: 'point', L: 'hip', expr: 'grin', facing: 1 } : f < S.b - 16 ? { L: 'point', R: 'point', expr: 'bingung', facing: 0 } : { L: 'up', R: 'up', expr: 'shock', facing: 0, ...gembira(0) }, XL + 0.05, 5.8);
      A('ibu', 13, { R: 'point', expr: 'smile', facing: 1 }, XL - 1.6, 3.6); A('pemuda', 9, { R: 'thumb', expr: 'grin', facing: -1 }, XL + 1.7, 3.6); break;
  } return out; };
export const efek = (S, f, T) => { const out = [], B = (f0, pos, s, c) => { if (f >= f0 && f < f0 + 16) { const t = q((f - f0) / 16, 2); out.push({ key: 'pb' + f0 + t, draw: (p) => T.fxBurst(p, t, c), x: pos[0], y: pos[1], z: pos[2], s, blob: false, shadow: false, order: 5, burst: [t, c] }); } };
  if (S.ep === 'p3') { B(EV.agung, [XN - 1.22, 1.6, 3.0], 1.6, '#ffe27a'); B(EV.salim, [XN + 1.22, 1.6, 3.0], 1.6, '#ffe27a'); }
  if (S.ep === 'p8') B(EV.persen + 24, [XN, 5.6, -4.2], 4, '#ffe27a');
  if (S.ep === 'p5') B(EV.nama, [XL, 4.2, -1.3], 3.2, '#ffe27a'); return out; };
export const lensa = (S) => ({ focus: { p0: 7, p4: 7, p5: 12, p7: 7, p3: 13, p8: 10 }[S.ep] || 8, cinf: { p0: 3, p4: 3, p5: 2, p7: 3, p3: 1, p8: 1 }[S.ep] || 2 });
