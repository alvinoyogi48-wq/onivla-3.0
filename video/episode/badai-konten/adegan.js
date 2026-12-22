// Uji konsep "Badai Konten": b0 badai kertas, b1 lima kru datang, b2 langit emas.
import { clamp, lerp } from './motion.js';
import * as THREE from './lib/three.module.js';
import { JOB } from './job.js';
import { M as E, ramp, idle, blinkAt, q } from './motion.js';
export const zona = () => 'EPB';
const X0 = 3000, FONT = 'Poppins, "DejaVu Sans", Arial, sans-serif', INK = '#1a1518', V = JOB.peristiwa, N = JOB.frames, TAU = Math.PI * 2;
const DEK = 0.95, BELAKANG = 2.0, sm = (f, a, b) => E.smooth(ramp(f, a, b)), pop = (f, a, n = 9) => E.back(ramp(f, a, a + n), 1.6);
/** besarnya badai: 1 = penuh, 0 = laut emas; kembali 1 di akhir supaya bingkai terakhir menyambung ke bingkai pertama */
const SOAL = V.soal + 2, badai = (f) => f >= SOAL ? sm(f, SOAL, N - 2) : f >= V.setuju ? 0.42 * (1 - sm(f, V.setuju, V.setuju + 26)) : 1 - 0.58 * sm(f, V.panggil, V.c5);
const hangat = (f) => f >= SOAL ? 1 - sm(f, SOAL, N - 2) : sm(f, V.lima - 2, V.lima + 14);
const emas = (f) => f >= SOAL ? 1 - sm(f, SOAL, SOAL + 16) : sm(f, V.setuju, V.setuju + 24);
const LS = { az: 48, el: 34, sky: '#c4c8f4', ground: '#4a3a5c', hemi: 1.5, sun: '#ffe2cc', sunI: 2.3, fog: '#8d6f9c', fogNear: 26, fogFar: 260, skyTop: '#232c60', skyHor: '#f29a72', sunDisc: '#000000', sunSize: 0.006, sat: 1.2, gain: '#fff4f2', lift: '#04030a', vig: 0.34, shadowExt: 12, waterDeep: '#2f6f8f', waterShal: '#5fa8bf' };
const LK = { ...LS, az: 42, el: 40, sky: '#e2daf4', ground: '#6a4a52', hemi: 1.62, sun: '#ffedd6', sunI: 2.5, fog: '#8a6a98', fogNear: 30, skyTop: '#27306a', skyHor: '#f7a274', gain: '#fff5ea', vig: 0.3 };
const LE = { ...LS, az: -62, el: 11, sky: '#fff0dc', ground: '#d8a68a', hemi: 2.5, sun: '#ffdca0', sunI: 2.4, fog: '#ffc98e', fogNear: 60, fogFar: 520, skyTop: '#5b9be6', skyHor: '#ffcf8c', sunDisc: '#fff0b8', sat: 1.18, gain: '#fff8ec', lift: '#040200', vig: 0.2 };
const c1 = new THREE.Color(), c2 = new THREE.Color(), campur = (A, B, t) => { if (t <= 0) return A; if (t >= 1) return B; const o = {}; for (const k in A) o[k] = typeof A[k] === 'number' ? lerp(A[k], B[k], t) : '#' + c1.set(A[k]).lerp(c2.set(B[k]), t).getHexString(); return o; };
export const cahaya = (S, L, f) => campur(campur(LS, LK, hangat(f)), LE, emas(f));
const gel = (f, k, p = 0) => Math.sin(TAU * k * f / N + p); // putaran utuh sepanjang video: awal = akhir
const pose = (f) => { const b = badai(f), g = 0.18 + 0.82 * Math.max(0, (b - 0.42) / 0.58), kaget = f < V.terus ? sm(f, V.kerja - 4, V.kerja + 8) : 0, tenang = 1 - g;
  return { y: -0.05 * tenang + g * (0.3 + 0.42 * gel(f, 11)), roll: g * (0.13 * gel(f, 11, 1.1) - 0.03) + 0.012 * tenang * gel(f, 9), pitch: 0.05 + g * (0.07 + 0.07 * gel(f, 11, 2.4)), yaw: 0.08 * tenang - 0.16 * g * (0.5 + kaget) }; };
const mat4 = (f) => { const p = pose(f), m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.pitch, p.yaw, p.roll, 'YXZ')); m.setPosition(X0, p.y, 0); return m; };

export function bangun(ctx, { world, C, canvasTex, flat }) {
  const { add, box, tbox, P, texM } = ctx, NOSH = { cast: false };
  const G = new THREE.Group(); G.position.x = X0; world.add(G);
  const lukis = (w, h, fn) => { const t = canvasTex(w, h); fn(t.g); t.t.needsUpdate = true; return t.t; };
  const teks = (g, t, x, y, fs, max, col, w = 900) => { g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; do { g.font = `${w} ${fs}px ${FONT}`; fs -= 4; } while (g.measureText(t).width > max && fs > 20); g.fillText(t, x, y); };
  const ds = (m) => { m.side = THREE.DoubleSide; return m; };
  // ---- laut ----
  const NX = 150, NZ = 150, LW = 150, LD = 190, laut = new THREE.PlaneGeometry(LW, LD, NX, NZ); laut.rotateX(-Math.PI / 2); laut.translate(0, 0, -62);
  const asal = laut.attributes.position.array.slice();
  const airTex = (d, m, s, g0) => { const t = lukis(1024, 1024, (g) => { const r = P.rng(5); g.fillStyle = d; g.fillRect(0, 0, 1024, 1024); g.lineCap = 'round';
    for (let i = 0; i < 520; i++) { g.strokeStyle = [m, m, s, g0][i % 4 === 3 && r() > 0.45 ? 2 : i % 4]; g.globalAlpha = 0.35 + r() * 0.5; g.lineWidth = 3 + r() * 8; const x = r() * 1024, y = r() * 1024, w = 40 + r() * 130; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 12 - r() * 16, x + w, y); g.stroke(); } g.globalAlpha = 1; });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(13, 16); return flat(t); };
  const airE = airTex('#3f8fd0', '#62addf', '#ffe9b4', '#357fc0'), airB = airTex('#3a55a8', '#5070c4', '#8fa9ea', '#2f458f'), WS = new THREE.Color('#ed9ccf'), WE = new THREE.Color('#ffffff');
  const mLaut = add(laut, airE, 0, 0, 0, G, NOSH);
  const tinggi = (x, z, t, A) => { if (A < 0.2 && z < -25) A *= Math.max(0, 1 - (-25 - z) / 30); const near = clamp((Math.hypot(x, z) - 3) / 9, 0.12, 1); return A * near * (Math.sin(x * 0.23 + z * 0.34 + t * 7) + 0.6 * Math.sin(x * 0.5 - z * 0.21 + t * 10) + 0.35 * Math.sin(x * 0.9 + z * 0.8 + t * 14)); };
  // ---- kertas kerjaan ----
  const ISI = [['IDE?', '#d2452f'], ['CAPTION', '#2f7fb8'], ['DEADLINE', '#c0272d'], ['RISET', '#3c8f5a'], ['POSTING', '#8a4fb8'], ['REVISI', '#e07b1a'], ['NASKAH', '#1f4e6e'], ['CEK FAKTA', '#3c8f5a']];
  const KM = ISI.map(([t, col], i) => ds(new THREE.MeshToonMaterial({ gradientMap: ctx.grad, map: lukis(384, 512, (g) => { g.fillStyle = ['#fffaf0', '#fff3d6', '#f4f7ff'][i % 3]; g.fillRect(0, 0, 384, 512); g.fillStyle = col; g.fillRect(0, 0, 384, 130); teks(g, t, 192, 70, 92, 340, '#ffffff');
    g.strokeStyle = 'rgba(40,40,70,.42)'; g.lineWidth = 11; for (let y = 180; y < 470; y += 44) { g.beginPath(); g.moveTo(40, y); g.lineTo(y % 3 ? 344 : 230, y); g.stroke(); } g.strokeStyle = INK; g.lineWidth = 12; g.strokeRect(5, 5, 374, 502); }) })));
  const tumpuk = (daftar, par) => { const g = new THREE.Group(); par.add(g); KM.forEach((m, k) => { const pos = [], uv = [], nor = [], idx = []; let n = 0;
      for (const d of daftar) { if (d.k !== k) continue; const v = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], N = new THREE.Vector3(0, 0, 1).applyQuaternion(d.q);
        for (const [a, b] of v) { const p = new THREE.Vector3(a * 0.75 * d.s, b * d.s, 0).applyQuaternion(d.q).add(d.p); pos.push(p.x, p.y, p.z); uv.push(a + 0.5, b + 0.5); nor.push(N.x, N.y, N.z); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; }
      if (!n) return; const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); b.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); b.setIndex(idx); add(b, m, 0, 0, 0, g); }); return g; };
  const hadap = (n, up, rot) => { const z = n.clone().normalize(), x = new THREE.Vector3().crossVectors(up, z).normalize(), y = new THREE.Vector3().crossVectors(z, x); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rot)); };
  // ---- ombak raksasa ----
  const kurva = new THREE.CatmullRomCurve3([[0, -1.5, 5.5], [0, 0.2, 2.4], [0, 2.6, -0.2], [0, 5.6, -1.5], [0, 8.6, -1.2], [0, 10.8, 0.6], [0, 11.6, 3.0], [0, 10.9, 5.0], [0, 9.6, 5.9]].map((a) => new THREE.Vector3(...a)));
  const besar = (x) => 0.42 + 0.58 * Math.exp(-((x - 1) ** 2) / 120), titik = (x, t) => { const p = kurva.getPoint(t), k = besar(x) * (1 + 0.05 * Math.sin(x * 1.3)); return new THREE.Vector3(x, p.y * k, p.z * k - 0.02 * x * x + 0.5 * Math.sin(x * 0.7)); };
  const ombak = new THREE.Group(); G.add(ombak); { const nx = 70, nt = 34, pos = [], uv = [], idx = []; for (let i = 0; i <= nx; i++) for (let j = 0; j <= nt; j++) { const x = -26 + 52 * i / nx, p = titik(x, j / nt); pos.push(p.x, p.y, p.z); uv.push(i / nx * 0.8, j / nt * 0.25); if (i < nx && j < nt) { const a = i * (nt + 1) + j; idx.push(a, a + nt + 1, a + 1, a + 1, a + nt + 1, a + nt + 2); } }
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); b.setIndex(idx); b.computeVertexNormals(); add(b, ds(airB.clone()), 0, 0, 0, ombak);
    const r = P.rng(12), d = []; for (let i = 0; i < 620; i++) { const x = -17 + 36 * r(), t = 0.1 + 0.88 * Math.sqrt(r()), p = titik(x, t), a = titik(x + 0.1, t).sub(p), c = titik(x, Math.min(1, t + 0.01)).sub(titik(x, Math.max(0, t - 0.01))), n = new THREE.Vector3().crossVectors(a, c).normalize(); if (n.z < 0 && t < 0.6) n.negate();
      n.add(new THREE.Vector3((r() - 0.5) * 0.5, (r() - 0.5) * 0.5, (r() - 0.5) * 0.3)); p.addScaledVector(n, 0.12 + r() * 0.25); d.push({ k: i % 8, p, q: hadap(n, c, (r() - 0.5) * 1.1), s: 1.05 + r() * 0.75 }); }
    tumpuk(d, ombak);
    // buih di bibir ombak
    const bm = [new THREE.MeshBasicMaterial({ color: '#f4f2ff' }), new THREE.MeshBasicMaterial({ color: '#cfd2f4' })], bg = new THREE.SphereGeometry(1, 10, 8); for (let i = 0; i < 760; i++) { const x = -22 + 45 * r(), v = r(), p = titik(x, 0.9 + v * 0.1), m = add(bg, bm[i % 3 ? 0 : 1], p.x, p.y + (r() - 0.55) * 0.5 - v * 0.3, p.z + (r() - 0.2) * 0.5 - (i % 3 ? 0 : 0.35), ombak, NOSH); m.scale.setScalar(0.09 + r() * r() * 0.3); m.scale.x *= 1.9; m.scale.y *= 0.75; m.rotation.z = (r() - 0.5) * 0.9; if (i % 3 === 0) m.scale.multiplyScalar(1.3); } }
  // kertas beterbangan dan mengapung
  const _t = (seed, n, lebar, tg, z0, z1, s0) => { const r = P.rng(seed), d = []; for (let i = 0; i < n; i++) d.push({ k: i % 8, p: new THREE.Vector3((r() - 0.5) * lebar, tg[0] + r() * (tg[1] - tg[0]), z0 + r() * (z1 - z0)), q: new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 1.6, (r() - 0.5) * 1.6, (r() - 0.5) * 2)), s: s0 + r() * 0.3 }); return tumpuk(d, G); };
  const lbr = new THREE.PlaneGeometry(0.75, 1), ud = []; { const r = P.rng(4); for (let i = 0; i < 64; i++) { const m = add(lbr, KM[i % 8], 0, 0, 0, G); m.scale.setScalar(0.5 + r() * 0.35); ud.push({ m, x: r() * 26, y: 1.5 + r() * 11, z: -7 + r() * 7, k: 2 + (r() * 3 | 0), a: r() * 6, s: 1 + (r() * 3 | 0), ambang: 0.25 + r() * 0.7 }); } }
  const apung = (() => { const r = P.rng(8), d = []; for (let i = 0; i < 46; i++) { const a = r() * 6.283, R = 3.6 + r() * 7; d.push({ k: i % 8, p: new THREE.Vector3(Math.cos(a) * R, 0.24, Math.sin(a) * R), q: hadap(new THREE.Vector3((r() - 0.5) * 0.3, 1, (r() - 0.5) * 0.3), new THREE.Vector3(0, 0, -1), r() * 6), s: 0.9 }); } return tumpuk(d, G); })();
  // ---- awan ----
  const awanan = (cols, seed, n, y0) => { const g = new THREE.Group(); G.add(g); const r = P.rng(seed), M = cols.map(C); for (let i = 0; i < n; i++) { const x = -95 + 190 * r(), y = y0 + r() * 34, z = -115 - r() * 40, s = 5 + r() * 6; for (let k = 0; k < 6; k++) { const m = add(new THREE.SphereGeometry(s * (0.7 + r() * 0.6), 18, 12), M[k % M.length], x + (k - 2.5) * s * 0.85, y + (r() - 0.3) * s * 0.7, z + r() * 4, g, NOSH); m.scale.y = 0.62; m.material.fog = false; } } return g; };
  const awB = awanan(['#4a4a86', '#5d5796', '#3c3f78'], 3, 26, 34), awE = awanan(['#fff0d8', '#ffd9b0', '#ffe6c6'], 9, 9, 34);
  const petir = add(new THREE.ShapeGeometry(new THREE.Shape([[0, 0], [5, 17], [1.5, 17], [6, 34], [9.5, 34], [6.5, 21], [10, 21]].map(([a, b]) => new THREE.Vector2(a, b)))), new THREE.MeshBasicMaterial({ color: '#fff6c8', side: THREE.DoubleSide, fog: false }), -31, 17, -108, G, NOSH);
  // ---- hujan ----
  const hujan = (() => { const r = P.rng(2), pos = [], idx = []; for (let i = 0; i < 300; i++) { const x = (r() - 0.5) * 22, y = r() * 15, z = -7 + r() * 9, l = 0.7 + r() * 0.8, w = 0.011, n = i * 4; pos.push(x - w, y, z, x + w, y, z, x + w - l * 0.32, y - l, z, x - w - l * 0.32, y - l, z); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setIndex(idx); const m = add(b, new THREE.MeshBasicMaterial({ color: '#dfe6ff', transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0, G, NOSH); m.userData.ndSkip = true; m.renderOrder = 6; return m; })();
  // ---- perahu ----
  const K = new THREE.Group(); K.matrixAutoUpdate = false; world.add(K);
  const lebar = (z) => { const t = (z + 4.4) / 8.6; return 2.5 * Math.pow(Math.sin(Math.PI * clamp(0.2 + 0.8 * t, 0, 1)), 0.62) + 0.02; }, atas = (z) => 1.28 + (z > 1 ? 0.03 * (z - 1) ** 2 : 0) + (z < -1 ? 0.07 * (z + 1) ** 2 : 0), bawah = (z) => -0.95 + (z > 2 ? 0.16 * (z - 2) ** 2 : 0);
  const kayu = lukis(1024, 512, (g) => { const r = P.rng(31), col = ['#b06a35', '#a86030', '#bd7840', '#9f5a2c']; for (let i = 0; i < 8; i++) { g.fillStyle = i === 7 ? '#c8372d' : i === 6 ? '#fbf1da' : col[i % 4]; g.fillRect(0, 512 - (i + 1) * 64, 1024, 64); g.fillStyle = INK; g.fillRect(0, 512 - (i + 1) * 64, 1024, 6);
      if (i < 6) { g.strokeStyle = 'rgba(70,30,10,.35)'; g.lineWidth = 3; for (let k = 0; k < 9; k++) { const x = r() * 950, y = 512 - i * 64 - 12 - r() * 40; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 40 + r() * 120, y + 2); g.stroke(); } const s = 140 + r() * 700; g.fillStyle = INK; g.fillRect(s, 512 - (i + 1) * 64, 5, 64); for (const q of [-14, 14]) { g.beginPath(); g.arc(s + q, 512 - i * 64 - 32, 5, 0, 7); g.fill(); } } } });
  for (const s of [-1, 1]) { const nz = 48, nh = 14, pos = [], uv = [], idx = []; for (let i = 0; i <= nz; i++) for (let j = 0; j <= nh; j++) { const z = -4.4 + 8.6 * i / nz, h = j / nh, w = lebar(z) * Math.pow(Math.sin(h * Math.PI / 2 * 0.98 + 0.02), 0.55); pos.push(s * w, lerp(bawah(z), atas(z), h), z); uv.push(i / nz, h); if (i < nz && j < nh) { const a = i * (nh + 1) + j; s > 0 ? idx.push(a, a + 1, a + nh + 1, a + 1, a + nh + 2, a + nh + 1) : idx.push(a, a + nh + 1, a + 1, a + 1, a + nh + 1, a + nh + 2); } }
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); b.setIndex(idx); b.computeVertexNormals(); add(b, ds(flat(kayu)), 0, 0, 0, K);
    const c = new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => { const z = -4.4 + 8.6 * i / 23; return new THREE.Vector3(s * lebar(z), atas(z), z); })); add(new THREE.TubeGeometry(c, 60, 0.12, 10), C('#6e3c1d'), 0, 0, 0, K); }
  const papan = (seed, col, a, b) => texM(P.planks(seed), a, b, col), dekS = new THREE.Shape(); for (let i = 0; i <= 30; i++) { const z = -4.3 + 8.2 * i / 30; i ? dekS.lineTo(lebar(z) * 0.95, -z) : dekS.moveTo(lebar(z) * 0.95, -z); } for (let i = 30; i >= 0; i--) { const z = -4.3 + 8.2 * i / 30; dekS.lineTo(-lebar(z) * 0.95, -z); }
  const dg = new THREE.ShapeGeometry(dekS); const dm = papan(61, '#dda066', 0.5, 0.5); dm.side = THREE.DoubleSide; const dk = add(dg, dm, 0, DEK, 0, K); dk.rotation.x = -Math.PI / 2;
  add(tbox(4.3, BELAKANG - DEK, 2.0, 1), papan(62, '#b97a45', 1, 1), 0, (BELAKANG + DEK) / 2, -3.0, K); add(box(4.5, 0.14, 2.15), C('#e0a566'), 0, BELAKANG - 0.05, -3.0, K); for (let i = 0; i < 2; i++) add(tbox(1.0, 0.36, 0.4, 1), C('#c98a50'), 0, DEK + 0.18 + 0.36 * i * 0.5, -1.65 + (1 - i) * 0.2, K);
  add(new THREE.CylinderGeometry(0.13, 0.18, 9.6, 14), C('#7a4826'), 0, 5.6, -3.9, K); const yard = add(new THREE.CylinderGeometry(0.09, 0.09, 5.2, 10), C('#7a4826'), 0, 10.0, -3.8, K); yard.rotation.z = Math.PI / 2;
  const layarT = (robek) => lukis(1024, 1024, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fbf1da' : '#d2452f'; g.fillRect(i * 128, 0, 128, 1024); } g.fillStyle = 'rgba(120,60,30,.18)'; for (let y = 250; y < 1024; y += 250) g.fillRect(0, y, 1024, 7);
    if (robek) { g.fillStyle = '#e7c98a'; g.strokeStyle = INK; g.lineWidth = 9; for (const [x, y, r] of [[250, 560, 0.2], [690, 330, -0.3]]) { g.save(); g.translate(x, y); g.rotate(r); g.fillRect(-90, -80, 180, 160); g.setLineDash([24, 16]); g.strokeRect(-90, -80, 180, 160); g.restore(); } }
    else { g.fillStyle = '#17324a'; g.fillRect(90, 330, 844, 330); g.strokeStyle = '#fbf1da'; g.lineWidth = 12; g.strokeRect(110, 350, 804, 290); teks(g, 'KANTOR AI', 512, 502, 190, 740, '#ffd640'); } g.strokeStyle = INK; g.lineWidth = 14; g.strokeRect(6, 6, 1012, 1012); });
  const LY = new THREE.Group(); LY.position.set(0, 9.9, -3.7); K.add(LY); const layarG = (() => { const b = new THREE.PlaneGeometry(4.9, 3.9, 24, 18), a = b.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i) / 2.45, y = a.getY(i) / 1.95; a.setZ(i, 0.95 * (1 - x * x) * (1 - 0.7 * y * y)); a.setX(i, a.getX(i) * (1 - 0.06 * (y + 1))); } b.computeVertexNormals(); return b; })();
  const layB = add(layarG, ds(flat(layarT(false))), 0, -1.95, 0, LY), gulung = add(new THREE.CylinderGeometry(0.24, 0.24, 4.7, 14), flat(lukis(512, 64, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fbf1da' : '#d2452f'; g.fillRect(0, i * 8, 512, 8); } })), 0, 9.72, -3.6, K); gulung.rotation.z = Math.PI / 2;
  const tali = (a, b) => add(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b)), 1, 0.03, 6), C('#4a3322'), 0, 0, 0, K); for (const s of [-1, 1]) { tali([s * 2.4, 9.9, -3.8], [s * 2.35, 1.4, -0.6]); tali([s * 2.3, 6.1, -3.7], [s * 2.1, 2.0, -3.4]); }
  // lentera
  const cahayaT = lukis(256, 256, (g) => { const r = g.createRadialGradient(128, 128, 4, 128, 128, 126); r.addColorStop(0, 'rgba(255,214,130,.85)'); r.addColorStop(0.35, 'rgba(255,180,90,.32)'); r.addColorStop(1, 'rgba(255,160,80,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); });
  const pijar = []; for (const [x, y, z] of [[-2.4, 3.1, -0.5], [2.4, 3.1, -0.5]]) { add(new THREE.CylinderGeometry(0.05, 0.06, 1.7, 8), C('#4a3322'), x, 2.1, z, K); add(new THREE.SphereGeometry(0.23, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe9a8' }), x, y, z, K); add(new THREE.ConeGeometry(0.28, 0.24, 12), C('#3a2a22'), x, y + 0.28, z, K);
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: cahayaT, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); h.scale.setScalar(2.8); h.position.set(x, y, z + 0.1); h.renderOrder = 5; K.add(h); pijar.push(h); }
  // tombol setuju
  const tombol = new THREE.Group(); tombol.position.set(0.55, DEK, 1.75); K.add(tombol); add(tbox(1.35, 1.0, 0.95, 1), C('#17324a'), 0, 0.5, 0, tombol); add(new THREE.CylinderGeometry(0.52, 0.56, 0.16, 36), C('#fbf1da'), 0, 1.08, 0, tombol); const tut = add(new THREE.CylinderGeometry(0.4, 0.42, 0.2, 36), C('#35b85c'), 0, 1.22, 0, tombol);
  add(new THREE.PlaneGeometry(1.24, 0.6), flat(lukis(620, 300, (g) => { g.fillStyle = '#35b85c'; g.fillRect(0, 0, 620, 300); g.strokeStyle = '#ffffff'; g.lineWidth = 14; g.strokeRect(14, 14, 592, 272); teks(g, 'SETUJU', 310, 158, 170, 530, '#ffffff'); })), 0, 0.5, 0.49, tombol, NOSH);
  // tumpukan kertas rapi di akhir cerita
  const rapi = [0, 1, 2, 3, 4].map((b) => { const r = P.rng(22 + b), d = []; for (let i = b * 5; i < b * 5 + 5; i++) d.push({ k: (i * 3) % 8, p: new THREE.Vector3(-1.55 + (r() - 0.5) * 0.08, DEK + 0.04 + i * 0.035, 1.15), q: hadap(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), (r() - 0.5) * 0.2), s: 0.85 }); return tumpuk(d, K); });
  const papanT = (w, h, pw, ph, fn, par = K) => { const g = new THREE.Group(); par.add(g); add(box(w + 0.12, h + 0.12, 0.06), C(INK), 0, 0, -0.04, g); add(new THREE.PlaneGeometry(w, h), flat(lukis(pw, ph, fn)), 0, 0, 0, g, NOSH); return g; };
  const link = papanT(3.5, 0.95, 1400, 380, (g) => { g.fillStyle = '#ffd640'; g.fillRect(0, 0, 1400, 380); g.strokeStyle = '#17324a'; g.lineWidth = 22; g.strokeRect(24, 24, 1352, 332); teks(g, 'LINK DI BIO', 700, 200, 230, 1200, '#17324a'); }); link.position.set(0, 5.35, -3.4);
  const besarT = [0, 3, 6, 7, 1].map((k) => { const g = new THREE.Group(); K.add(g); add(lbr, KM[k], 0, 0, 0, g); return g; });
  const TT = [[-1.12, 4.05, 1.5, 0.14], [1.12, 4.15, 1.5, -0.12], [-1.2, 2.5, 2.2, -0.1], [1.22, 2.6, 2.2, 0.12], [0.02, 5.2, 1.2, 0.04]];
  const lampu = new THREE.Group(); K.add(lampu); { add(new THREE.SphereGeometry(0.3, 24, 16), new THREE.MeshBasicMaterial({ color: '#ffe45c' }), 0, 0.1, 0, lampu); add(new THREE.CylinderGeometry(0.15, 0.13, 0.24, 14), C('#8f98a3'), 0, -0.28, 0, lampu); for (let i = 0; i < 7; i++) { const a = -0.55 + i * 0.7, m = add(box(0.06, 0.2, 0.06), new THREE.MeshBasicMaterial({ color: '#ffd640' }), Math.sin(a - 1.55) * 0.52, 0.1 + Math.cos(a - 1.55) * 0.52, 0, lampu); m.rotation.z = -(a - 1.55); } } lampu.position.set(-1.42, 4.05, 0.2);
  const buku = papanT(0.95, 1.2, 475, 600, (g) => { g.fillStyle = '#f4f7ff'; g.fillRect(0, 0, 475, 600); g.fillStyle = '#3c8f5a'; g.fillRect(0, 0, 475, 130); teks(g, 'SUMBER', 238, 70, 92, 430, '#ffffff'); g.lineCap = 'round'; for (let i = 0; i < 3; i++) { const y = 215 + i * 130; g.strokeStyle = '#1f9d55'; g.lineWidth = 20; g.beginPath(); g.moveTo(45, y); g.lineTo(75, y + 28); g.lineTo(125, y - 30); g.stroke(); g.strokeStyle = 'rgba(40,40,70,.5)'; g.lineWidth = 13; g.beginPath(); g.moveTo(165, y - 12); g.lineTo(425, y - 12); g.moveTo(165, y + 24); g.lineTo(340, y + 24); g.stroke(); } }); buku.position.set(-0.5, 4.95, -2.4);
  const angkaG = (cap) => papanT(1.05, 1.25, 525, 625, (g) => { g.fillStyle = '#fffaf0'; g.fillRect(0, 0, 525, 625); teks(g, '90%', 262, 190, 230, 470, '#17324a'); g.strokeStyle = 'rgba(40,40,70,.4)'; g.lineWidth = 6; g.beginPath(); g.moveTo(50, 330); g.lineTo(475, 330); g.stroke(); teks(g, 'SUMBER:', 262, 400, 74, 440, '#5a5560', 800); teks(g, '?', 262, 520, 150, 200, '#d2452f'); if (cap) { g.save(); g.translate(262, 300); g.rotate(-0.3); g.strokeStyle = g.fillStyle = '#d3222a'; g.lineWidth = 20; g.fillStyle = 'rgba(255,236,232,.94)'; g.fillRect(-235, -88, 470, 176); g.strokeRect(-235, -88, 470, 176); teks(g, 'CEK LAGI', 0, 8, 112, 430, '#d3222a'); g.restore(); } });
  const an0 = angkaG(false), an1 = angkaG(true); for (const a of [an0, an1]) a.position.set(0.44, 3.0, 0.75);
  const cpt = papanT(1.45, 1.0, 725, 500, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 725, 500); g.fillStyle = '#a855f7'; g.fillRect(0, 0, 725, 130); teks(g, 'CAPTION', 362, 70, 96, 600, '#ffffff'); g.strokeStyle = 'rgba(40,40,70,.5)'; g.lineWidth = 16; g.lineCap = 'round'; for (const [y, x] of [[195, 660], [250, 590]]) { g.beginPath(); g.moveTo(60, y); g.lineTo(x, y); g.stroke(); } teks(g, '#ide  #konten', 330, 345, 74, 560, '#2f7fd0', 800); g.fillStyle = '#e8375a'; g.beginPath(); g.moveTo(640, 455); g.bezierCurveTo(540, 385, 590, 305, 640, 355); g.bezierCurveTo(690, 305, 740, 385, 640, 455); g.fill(); }); cpt.position.set(0.9, 5.0, -2.3);
  const pil = [['CARI IDE', '#d2452f', -0.98], ['NULIS', '#2f7fb8', 0.98]].map(([t, col, x]) => { const g = papanT(1.7, 0.95, 850, 475, (c) => { c.fillStyle = col; c.fillRect(0, 0, 850, 475); c.strokeStyle = '#fffaf0'; c.lineWidth = 20; c.strokeRect(26, 26, 798, 423); teks(c, t, 425, 248, 200, 720, '#ffffff'); }); g.position.set(x * 0.76 - 0.1, 4.62, 1.75); return g; });
  // cipratan di haluan
  const cip = new THREE.Group(); G.add(cip); { const r = P.rng(17), bm = [new THREE.MeshBasicMaterial({ color: '#f7f6ff' }), new THREE.MeshBasicMaterial({ color: '#c3cbf2' })], bg = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 420; i++) { const a = r() * 6.283, h = r() * r() * r() * 2.6, R = 1 + h * 0.18 + r() * 0.16, z0 = Math.sin(a), m = add(bg, bm[i % 4 ? 0 : 1], Math.cos(a) * 2.75 * R, 0.1 + h, z0 * 4.4 * R - 0.2, cip, NOSH), q = 0.07 + r() * r() * (h > 0.7 ? 0.1 : 0.3); m.scale.set(q * (h > 0.7 ? 0.8 : 1.7), q * (h > 0.7 ? 1.5 : 0.55), q * (h > 0.7 ? 0.8 : 1.7)); m.userData.ndSkip = true; } }
  return (W, f) => { const aktif = !!W.ep; G.visible = K.visible = aktif; if (!aktif) return; const b = badai(f), e = emas(f), t = TAU * f / N;
    const a = laut.attributes.position, A = 0.09 + 0.62 * b; for (let i = 0; i < a.count; i++) { const x = asal[i * 3], z = asal[i * 3 + 2]; a.setY(i, tinggi(x, z, t, A)); } a.needsUpdate = true; laut.computeVertexNormals();
    airE.color.copy(WS).lerp(WE, e); mLaut.userData.ndSkip = b < 0.3; airE.map.offset.y = (3 * f / N) % 1;
    const naik = clamp(b * 1.5); ombak.visible = b > 0.03; ombak.scale.set(1.12, lerp(0.7, 1.2, b), 1.1); ombak.position.set(-1.5 + 1.2 * gel(f, 3), lerp(-15, 0, naik) + 0.5 * b * gel(f, 8), lerp(-24, -9.6, b));
    ud.forEach(({ m, x, y, z, k, a: a0, s: sp, ambang }) => { m.visible = b > (z > -3.6 ? 0.97 : ambang); const u = (x + 26 * k * f / N) % 26; m.position.set(u - 13, y + 0.8 * gel(f, sp * 6, a0), z); m.rotation.set(0.7 * gel(f, sp * 5, a0), 0.8 * gel(f, sp * 7, a0 * 2), a0 + TAU * sp * 2 * f / N); });
    apung.visible = b > 0.5; apung.position.y = 0.25 * gel(f, 9); apung.rotation.y = 0.1 * gel(f, 2);
    hujan.visible = b > 0.6; hujan.material.opacity = 0.42 * clamp((b - 0.6) * 3); hujan.position.y = -((f * 0.62) % 1.24); hujan.position.x = -((f * 0.2) % 0.4);
    awB.position.y = 75 * (1 - clamp(b * 2)); awB.visible = b > 0.02; awE.visible = e > 0.02; awE.position.y = 50 * (1 - e);
    petir.visible = [V.kerja + 2, V.kerja + 3, V.kerja + 7, V.kerja + 8, V.kerja + 9, V.sendiri + 12, V.sendiri + 13, V.sendiri + 17, V.sendiri + 18].includes(f);
    cip.scale.y = 0.12 + 0.88 * b * (0.75 + 0.35 * gel(f, 11, 0.6)); 
    const buka = f >= SOAL ? 1 - sm(f, SOAL, SOAL + 14) : E.back(ramp(f, V.lima - 3, V.lima + 13), 1.1); LY.scale.set(1, Math.max(0.02, buka), Math.max(0.05, buka)); LY.visible = buka > 0.03; gulung.scale.set(1.3 - 0.9 * clamp(buka), 1, 1.3 - 0.9 * clamp(buka));
    pijar.forEach((h) => { h.userData.ndSkip = true; h.material.opacity = clamp(hangat(f)) * (1 - e) * (0.85 + 0.12 * gel(f, 60)); });
    // lima tugas menempel di sekeliling Alvino, tepat saat disebut; hilang saat kru datang
    [V.k1, V.k2, V.k3, V.k4, V.k5].forEach((k, i) => { const g = besarT[i], u = E.easeOut(ramp(f, k - 5, k + 3)), h = sm(f, V.lima - 4, V.lima + 8); g.visible = f > k - 5 && h < 1; const T = TT[i]; g.position.set(lerp((i - 2) * 1.2, T[0], u), lerp(8, T[1], u) + 7 * h + 0.05 * gel(f, 20, i), lerp(-7, T[2], u)); g.rotation.set(0, 0, lerp(2.5, T[3], u) + 0.05 * gel(f, 16, i * 2)); g.scale.setScalar(lerp(0.6, 1.22, u) * (1 + 0.16 * Math.max(0, 1 - Math.abs(f - k - 4) / 4))); });
    const muncul = (g, f0, f1, n = 9) => { const v = f < f1 - 6 ? pop(f, f0, n) : 1 - sm(f, f1 - 6, f1); g.visible = v > 0.02 && f >= f0; g.scale.setScalar(Math.max(0.01, v)); };
    muncul(lampu, V.c1 + 7, V.c2 + 4); lampu.rotation.z = 0.1 * gel(f, 30); muncul(buku, V.c2 + 4, V.c3 + 4); muncul(an0, V.c4 + 22, V.tandai, 9); an0.visible = f >= V.c4 + 22 && f < V.tandai; if (an0.visible) an0.scale.setScalar(Math.max(0.01, pop(f, V.c4 + 22)));
    an1.visible = f >= V.tandai && f < V.c5 + 5; { const d = f - V.tandai; an1.scale.setScalar(1 + 0.22 * Math.max(0, 1 - d / 7)); an1.rotation.z = 0.14 * Math.exp(-d / 7) * Math.sin(d * 1.1); } muncul(cpt, V.caption - 6, V.baca + 4);
    [V.c2, V.c3, V.c4, V.c5, V.baca - 6].forEach((k, i) => { const v = f >= SOAL ? 1 - sm(f, SOAL, SOAL + 10) : sm(f, k, k + 6); rapi[i].visible = v > 0.02; rapi[i].position.y = 1.5 * (1 - v); });
    { const v = f >= V.nama ? 1 - sm(f, V.nama + 6, V.nama + 16) : pop(f, V.c5 + 8); tombol.visible = v > 0.02 && f > V.c5 + 8; tombol.scale.setScalar(Math.max(0.01, v)); const d = f - V.setuju; tut.position.y = 1.22 - 0.13 * (d < 0 ? sm(f, V.setuju - 3, V.setuju) : Math.max(0, 1 - d / 9)); tut.material.color.set(d >= 0 && d < 10 ? '#7dff9c' : '#35b85c'); }
    { const v = f >= V.kamu ? 1 - sm(f, V.kamu, V.kamu + 8) : pop(f, V.link - 2, 11); link.visible = f >= V.link - 2 && v > 0.02; link.scale.set(1, Math.max(0.01, v), 1); link.rotation.z = 0.025 * gel(f, 30); }
    [V.q1, V.q2].forEach((k, i) => { muncul(pil[i], k - 3, SOAL + 8, 10); pil[i].scale.multiplyScalar(0.78); pil[i].rotation.z = (i ? -0.06 : 0.06) + 0.02 * gel(f, 24, i); });
    K.matrix.copy(mat4(f)); K.matrixWorldNeedsUpdate = true; };
}
export const keadaan = () => ({ id: 'x' });
// ---- kamera: satu pengambilan tanpa potongan. [mulai, posisi a, arah a, posisi b, arah b, fov a, fov b, miring, lama melesat]
const BT = [
  [0, [0.25, 3.35, 6.5], [0.05, 3.75, 0], [0.2, 3.3, 6.1], [0.05, 3.65, 0], 52, 51, 2, 0],
  [V.kerja, [1.0, 3.0, 9.6], [0.4, 5.9, -4], [1.2, 3.2, 10.4], [0.4, 6.1, -4], 64, 65, -4, 9],
  [V.k1 - 4, [0.35, 3.9, 9.3], [0.02, 3.65, 0], [-0.15, 3.8, 8.7], [0.02, 3.6, 0], 52, 51, 2, 9],
  [V.sendiri, [6.5, 7.5, 21], [0.2, 4.6, -4], [5.2, 7.2, 22.5], [0.2, 4.7, -4], 52, 52, -3, 11],
  [V.terus, [-0.7, 3.4, 7.2], [0.05, 3.3, 0], [-0.4, 3.5, 7.6], [0.05, 3.5, 0], 50, 50, 0, 11],
  [V.lima - 3, [0.3, 4.9, 10.8], [0, 4.6, -2], [0.2, 4.8, 10.3], [0, 4.4, -2], 52, 51, 0, 9],
  [V.c1, [-1.15, 3.5, 5.3], [-1.38, 3.1, 0.2], [-1.25, 3.45, 4.95], [-1.38, 3.15, 0.2], 46, 45, 3, 9],
  [V.c2, [-0.85, 4.35, 2.2], [-1.0, 3.75, -2.6], [-0.95, 4.3, 1.9], [-1.0, 3.75, -2.6], 48, 47, -3, 8],
  [V.c3, [0.2, 4.3, 1.75], [0, 3.55, -2.6], [0.05, 4.2, 1.35], [0, 3.55, -2.6], 47, 46, 3, 8],
  [V.c4, [1.05, 3.5, 5.6], [0.9, 2.95, 0.3], [0.9, 3.4, 5.1], [0.86, 2.95, 0.3], 47, 46, -3, 9],
  [V.c5, [0.95, 4.4, 2.3], [0.98, 3.75, -2.6], [1.0, 4.35, 1.95], [0.98, 3.78, -2.6], 48, 47, 3, 9],
  [V.baca - 2, [0.0, 3.5, 7.7], [0.14, 2.5, 1.5], [0.25, 3.45, 7.2], [0.18, 2.45, 1.5], 47, 46, 0, 10],
  [V.setuju + 5, [-0.3, 5.0, 12.2], [0, 4.2, -2], [-0.2, 5.1, 12.6], [0, 4.3, -2], 50, 50, 0, 16],
  [V.nama - 2, [-0.5, 6.0, 6.6], [0, 7.6, -3.7], [-0.2, 6.1, 5.9], [0, 7.7, -3.7], 50, 49, 0, 12],
  [V.link - 2, [0.5, 5.0, 10.6], [0, 4.5, -2.5], [0.3, 4.9, 10.0], [0, 4.45, -2.5], 49, 48, 0, 11],
  [V.kamu - 2, [-0.3, 4.0, 8.5], [0.0, 3.4, 1.2], [-0.05, 3.9, 8.0], [0.0, 3.4, 1.2], 50, 49, 0, 11],
];
const lv = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const kamera = (S, f) => { const di = (i, f) => { const B = BT[i], z = i < BT.length - 1 ? BT[i + 1][0] : N, t = (f - B[0]) / (z - B[0]); return { pos: lv(B[1], B[3], t), look: lv(B[2], B[4], t), fov: lerp(B[5], B[6], t), roll: B[7] }; };
  const cp = (A, B, t) => ({ pos: lv(A.pos, B.pos, t), look: lv(A.look, B.look, t), fov: lerp(A.fov, B.fov, t), roll: lerp(A.roll, B.roll, t) });
  let i = BT.length - 1; while (i && f < BT[i][0]) i--; let c = di(i, f); const w = BT[i][8], d = f - BT[i][0]; if (i && d < w) c = cp(di(i - 1, f), c, E.smooth((d + 1) / (w + 1)));
  if (f >= SOAL) c = cp(c, di(0, 0), E.smooth((f - SOAL) / (N - 1 - SOAL)));
  // kamera ikut sebagian ayunan perahu supaya tokoh tetap di bingkai
  const an = [clamp(c.look[0], -1.5, 1.5), clamp(c.look[1], 2.5, 4), clamp(c.look[2], -2.6, 2)], v = new THREE.Vector3(...an).applyMatrix4(mat4(f)), g = [v.x - X0 - an[0], v.y - an[1], v.z - an[2]].map((x) => x * 0.88), kasih = (v) => [X0 + v[0] + g[0], v[1] + g[1], v[2] + g[2]];
  return { ...c, pos: kasih(c.pos), look: kasih(c.look), shadowAt: [X0, 2, 0] }; };
// ---- kru: warna mengikuti meja di Kantor AI ----
const KRU = { giman: { tunic: '#e32636', hair: '#3b2416', skin: '#f1c27d', pants: '#2b2f45', shoes: '#202020' }, pragos: { tunic: '#3b82f6', hair: '#1b1716', skin: '#d8a272', pants: '#3a3a3a', shoes: '#202020' }, bagong: { tunic: '#f0b429', hair: '#1b1b1b', skin: '#c98f60', pants: '#4a3a24', shoes: '#202020', stout: true }, tedy: { tunic: '#2fbf71', hair: '#6b3d1f', skin: '#f1c27d', pants: '#1f3b2c', shoes: '#202020' }, petrok: { tunic: '#a855f7', hair: '#5a3418', skin: '#d8a272', pants: '#2c2346', shoes: '#202020' } };
export const PROP = {};
export const tokoh = (S, f, T) => { const out = [], Mx = mat4(f), roll = pose(f).roll;
  const A = (who, seed, o, x, y, z, extra, k = 0) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(Mx), i = idle(f, seed), O = { seed, facing: 0, blink: blinkAt(f, seed), bob: q(i.bob, 3), tilt: q(i.tilt, 1), headTilt: q(i.headTilt, 1), ...o }, w = KRU[who] || who;
    out.push({ who: 'petugas', key: who + JSON.stringify(O) + (extra || '') + k, draw: (p) => { T.tokoh(p, w, O); if (extra) alatKru[extra](p, k); }, x: v.x, y: v.y, z: v.z, roll: roll * 0.9, s: 1.12, blob: false }); };
  const loncat = (s) => ({ bob: q(Math.abs(Math.sin((f + s) * 0.35)) * 0.035, 3) }), panik = { bob: q(Math.abs(Math.sin(f * 0.6)) * 0.02, 3) };
  // Alvino
  const pindah = f >= SOAL ? 1 - sm(f, SOAL, SOAL + 12) : sm(f, V.c4, V.c4 + 10), ax = -0.42 * pindah, az = lerp(2.15, 1.7, pindah);
  const hp = () => A('alvino:jaket', 31, { L: 'hip', R: 'up', expr: 'smile' }, ax, DEK, az, 'hp');
  const AL = (o, extra, k) => A('alvino:jaket', 31, o, ax, DEK + (o.naik || 0), az, extra, k);
  if (f < V.kerja + 3) hp();
  else if (f < V.k1 - 2) AL({ L: 'up', R: 'up', expr: 'shock', ...panik });
  else if (f < V.sendiri) { const k = f < V.k2 ? 0 : f < V.k3 ? 1 : f < V.k4 ? 2 : f < V.k5 ? 3 : 4; AL([{ L: 'up', R: 'hip', expr: 'shock', facing: -1, look: -0.4 }, { R: 'up', L: 'hip', expr: 'shock', facing: 1, look: 0.4 }, { L: 'head', R: 'point', expr: 'bingung', facing: -1, look: -0.4 }, { R: 'head', L: 'point', expr: 'bingung', facing: 1, look: 0.4 }, { L: 'head', R: 'head', expr: 'shock' }][k]); }
  else if (f < V.terus) AL({ L: 'up', R: 'up', expr: 'shock', ...panik });
  else if (f < V.panggil) AL({ L: 'hip', R: 'finger', expr: 'yakin' });
  else if (f < V.c1) AL({ L: f < V.lima ? 'cheek' : 'up', R: f < V.lima ? 'cheek' : 'up', expr: 'laugh', ...(f < V.lima ? {} : loncat(0)) });
  else if (f < V.baca - 8) AL({ R: 'thumb', L: 'hip', expr: 'grin' });
  else if (f < V.tekan) AL({ L: 'belly', R: 'belly', expr: 'smile', look: 0 }, 'baca');
  else if (f < V.setuju - 3) AL({ L: 'hip', R: 'up', expr: 'yakin', facing: 1 });
  else if (f < V.setuju + 9) AL({ L: 'hip', R: 'point', expr: 'laugh', facing: 1 });
  else if (f < V.link) AL({ L: 'up', R: 'up', expr: 'laugh', ...loncat(0) });
  else if (f < V.kamu) AL({ L: 'hip', R: 'up', expr: 'grin' });
  else if (f < V.q1) AL({ L: 'cheek', R: 'hip', expr: 'yakin' });
  else if (f < V.q2) AL({ L: 'up', R: 'hip', expr: 'bingung', facing: -1, look: -0.4 });
  else if (f < SOAL) AL({ L: 'hip', R: 'up', expr: 'bingung', facing: 1, look: 0.4 });
  else hp();
  // kru: melompat masuk satu per satu, pergi saat badai kembali
  if (f >= V.lima - 5) { const ria = f >= V.setuju + 4 && f < V.kamu, tamu = (i) => { const k0 = V.lima - 4 + i * 5; if (f < k0) return null; if (f >= SOAL) { const v = ramp(f, SOAL + i, SOAL + i + 11); return v >= 1 ? null : 9 * v * v; } const u = ramp(f, k0, k0 + 9); return u < 1 ? 8 * (1 - u * u) : 0.22 * Math.max(0, Math.sin(ramp(f, k0 + 9, k0 + 16) * Math.PI)); };
    const kerja = (a, b) => f >= a - 4 && f < b + 6, sibuk = (a) => q(ramp(f, a, a + 34), 2);
    const K1 = (i, who, seed, x, y, z, diam, aktif, alat, k = 0) => { const h = tamu(i); if (h === null) return; A(who, seed, ria ? { L: 'up', R: 'up', expr: i % 2 ? 'laugh' : 'grin', ...loncat(i * 3) } : aktif || diam, x, y + h, z, ria ? who + '0' : alat, ria ? 0 : k); };
    K1(1, 'pragos', 61, -1.45, BELAKANG, -2.6, { R: 'up', L: 'hip', expr: 'smile' }, kerja(V.c2, V.c3) && { R: 'up', L: 'hip', expr: 'grin', ...loncat(2) }, 'pragos', kerja(V.c2, V.c3) ? q(gel(f, 26), 1) : 0);
    K1(4, 'petrok', 65, 1.45, BELAKANG, -2.6, { R: 'up', L: 'hip', expr: 'grin' }, kerja(V.c5, V.baca) && { R: 'up', L: 'up', expr: 'laugh', ...loncat(4) }, 'petrok');
    K1(2, 'bagong', 63, 0, BELAKANG, -2.6, { L: 'belly', R: 'belly', expr: 'smile' }, null, 'bagong', f < V.c3 ? 0 : kerja(V.c3, V.c4) ? sibuk(V.c3) : 1);
    K1(0, 'giman', 60, -1.42, DEK, 0.2, { L: 'belly', R: 'belly', expr: 'grin' }, kerja(V.c1, V.c2) && { L: 'belly', R: 'belly', expr: f < V.c1 + 7 ? 'yakin' : 'laugh', ...(f < V.c1 + 7 ? {} : loncat(1)) }, 'giman');
    K1(3, 'tedy', 64, 1.42, DEK, 0.2, { R: 'up', L: 'up', expr: 'yakin' }, kerja(V.c4, V.c5) && (f < V.c4 + 20 ? { R: 'up', L: 'hip', expr: 'yakin' } : f < V.tandai ? { R: 'up', L: 'cheek', expr: 'bingung', facing: -1, look: -0.4 } : { R: 'up', L: 'point', expr: 'yakin', facing: -1 }), kerja(V.c4, V.c5) ? 'tedyC' : 'tedy'); }
  return out; };
export const efek = (S, f, T) => { const out = [], Mx = mat4(f), B = (f0, p0, s, c) => { if (f >= f0 && f < f0 + 14) { const t = q((f - f0) / 14, 2), v = new THREE.Vector3(...p0).applyMatrix4(Mx); out.push({ key: 'pb' + f0 + t, draw: (p) => T.fxBurst(p, t, c), x: v.x, y: v.y, z: v.z, s, blob: false, shadow: false, order: 5, burst: [t, c] }); } };
  B(V.c1 + 7, [-1.42, 3.3, 0.1], 1.5, '#ffe27a'); B(V.tandai, [0.3, 2.2, 0.7], 2, '#ff8a7a'); B(V.setuju, [0.55, 1.4, 1.7], 3, '#ffe27a'); B(V.link, [0, 4.4, -3.5], 3.4, '#ffe27a'); return out; };
export const lensa = (S, f) => ({ focus: 9, cinf: 1.2 * clamp((badai(f) - 0.45) * 4) });
// alat dan ciri khas tiap kru, digambar di kartu tokoh (kanvas 600x1000; tangan 'up' di 449,282 dan 151,282; tangan 'belly' di 280-320,588)
const HR = '#1d1518';
const lembar = (p, x, y, w, h, rot, fn, c = '#fffaf0') => { const g = p.g; g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = c; g.strokeStyle = HR; g.lineWidth = 9; g.lineJoin = 'round'; g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.fill(); g.stroke(); fn(g); g.restore(); };
const garis = (g, x0, x1, ys, c = 'rgba(40,40,70,.55)') => { g.strokeStyle = c; g.lineWidth = 6; for (const y of ys) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); } };
const tangan = (p, x, y) => p.ell(x, y, 13, 14, HR, 0);
const cepol = (p) => { p.ell(300, 168, 42, 36, '#3b2416', 9); p.stroke([[268, 194], [332, 194]], 12, '#ffd640'); };
const kacamata = (p) => { const g = p.g; g.save(); g.strokeStyle = HR; g.lineWidth = 8; g.fillStyle = 'rgba(255,255,255,.35)'; for (const x of [264, 336]) { g.beginPath(); g.arc(x, 312, 31, 0, 7); g.fill(); g.stroke(); } g.beginPath(); g.moveTo(295, 308); g.lineTo(305, 308); g.stroke(); g.restore(); };
const jabrik = (p) => p.poly([[196, 248], [178, 190], [222, 204], [226, 146], [268, 184], [300, 126], [328, 184], [376, 146], [378, 204], [424, 190], [404, 248], [300, 212]], '#1b1b1b', 7);
const topi = (p) => { p.poly([[178, 276], [186, 222], [222, 180], [300, 160], [378, 180], [414, 222], [422, 276], [300, 262]], '#23985a', 9); p.poly([[196, 270], [300, 252], [404, 270], [420, 292], [300, 280], [180, 292]], '#187344', 8); p.ell(300, 160, 12, 8, '#187344', 6); };
const headset = (p) => { const g = p.g; g.save(); g.lineCap = 'round'; g.strokeStyle = HR; g.lineWidth = 34; g.beginPath(); g.arc(300, 312, 134, Math.PI * 1.04, Math.PI * 1.96); g.stroke(); g.strokeStyle = '#c084fc'; g.lineWidth = 18; g.stroke(); g.restore(); for (const x of [168, 432]) p.ell(x, 318, 25, 42, '#7e3fd0', 9); };
const stempel = (p) => { const g = p.g; g.save(); g.translate(452, 262); g.strokeStyle = HR; g.lineWidth = 9; g.fillStyle = '#8a5733'; g.beginPath(); g.rect(-16, -70, 32, 80); g.fill(); g.stroke(); g.beginPath(); g.arc(0, -78, 28, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#1f9d55'; g.beginPath(); g.rect(-48, 8, 96, 34); g.fill(); g.stroke(); g.restore(); tangan(p, 452, 232); };
const alatKru = {
  hp: (p) => { lembar(p, 456, 226, 92, 150, 0.12, (g) => { g.fillStyle = '#e8375a'; g.fillRect(-36, -62, 72, 124); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-14, -24); g.lineTo(22, 0); g.lineTo(-14, 24); g.fill(); }, '#2a2a33'); tangan(p, 449, 296); },
  baca: (p) => { lembar(p, 300, 560, 210, 230, -0.04, (g) => { g.fillStyle = '#35b85c'; g.fillRect(-100, -110, 200, 44); garis(g, -76, 76, [-36, -4, 28]); garis(g, -76, 20, [60]); }); tangan(p, 196, 590); tangan(p, 402, 582); },
  giman0: cepol, giman: (p) => { cepol(p); lembar(p, 300, 545, 290, 190, -0.03, (g) => { g.fillStyle = '#9fd4ee'; g.fillRect(-138, -88, 276, 176); g.fillStyle = '#e8cf8a'; for (const [x, y, a, b] of [[-70, -20, 52, 40], [62, 26, 58, 42]]) { g.beginPath(); g.ellipse(x, y, a, b, 0.2, 0, 7); g.fill(); g.lineWidth = 5; g.stroke(); } g.setLineDash([14, 10]); g.strokeStyle = '#d2452f'; g.lineWidth = 8; g.beginPath(); g.moveTo(-80, -14); g.quadraticCurveTo(0, -80, 64, 18); g.stroke(); g.setLineDash([]); g.lineWidth = 11; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(64 - 18, 22 - s * 18); g.lineTo(64 + 18, 22 + s * 18); g.stroke(); } }); tangan(p, 160, 570); tangan(p, 440, 562); },
  pragos0: kacamata, pragos: (p, k) => { kacamata(p); const g = p.g; g.save(); g.translate(449, 284); g.rotate(-0.24 + 0.1 * k); for (const [x, w, h, c] of [[-105, 70, 34, '#e0a526'], [-38, 92, 46, '#8a5733'], [58, 104, 62, '#e0a526']]) { g.fillStyle = c; g.strokeStyle = HR; g.lineWidth = 9; g.beginPath(); g.rect(x - w / 2 + 14, -h / 2, w, h); g.fill(); g.stroke(); } g.restore(); tangan(p, 449, 306); },
  bagong0: jabrik, bagong: (p, k) => { jabrik(p); lembar(p, 296, 540, 210, 220, 0.04, (g) => { g.fillStyle = '#f0b429'; g.fillRect(-100, -105, 200, 46); g.fillStyle = HR; g.font = `900 34px ${FONT}`; g.textAlign = 'center'; g.fillText('NASKAH', 0, -70); [-32, 0, 32, 64].forEach((y, i) => { const u = clamp(k * 4 - i); if (u > 0) garis(g, -78, lerp(-78, i === 3 ? 20 : 78, u), [y]); }); }); const g = p.g, bi = Math.min(3, Math.floor(k * 4)), bu = k >= 1 ? 1 : k * 4 - bi, px = k > 0 && k < 1 ? lerp(222, 376, bu) : 400, py = k > 0 && k < 1 ? 500 + bi * 32 : 560; g.save(); g.translate(px, py); g.rotate(0.6); g.fillStyle = '#d2452f'; g.strokeStyle = HR; g.lineWidth = 7; g.beginPath(); g.rect(-9, -80, 18, 110); g.fill(); g.stroke(); g.restore(); tangan(p, 196, 588); tangan(p, px + 4, py + 14); },
  tedy0: topi, tedyC: (p) => { topi(p); stempel(p); }, tedy: (p) => { topi(p); stempel(p); lembar(p, 132, 205, 150, 190, -0.12, (g) => { garis(g, -52, 52, [-62, -36]); g.strokeStyle = '#1f9d55'; g.lineWidth = 20; g.lineCap = 'round'; g.beginPath(); g.moveTo(-40, 26); g.lineTo(-10, 58); g.lineTo(46, -8); g.stroke(); }); tangan(p, 151, 292); },
  petrok0: headset, petrok: (p) => { headset(p); lembar(p, 456, 232, 92, 150, 0.12, (g) => { g.fillStyle = '#c084fc'; g.fillRect(-36, -60, 72, 74); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-14, -42); g.lineTo(20, -22); g.lineTo(-14, -2); g.fill(); garis(g, -30, 30, [34, 52], '#ffffff'); }, '#2a2a33'); tangan(p, 449, 296); },
};
