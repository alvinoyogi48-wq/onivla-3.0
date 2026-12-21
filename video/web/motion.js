// Motion helpers: smooth, continuous, "animated" movement for cameras and cards.
// Import in story.js:  import { M } from './motion.js';
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const ramp = (f, a, b) => clamp((f - a) / (b - a));
export const M = {
  smooth: (t) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); },           // smootherstep (glides)
  easeOut: (t) => 1 - Math.pow(1 - clamp(t), 3),                                          // fast start, soft land (reference "burst" moves)
  easeIn: (t) => Math.pow(clamp(t), 3),
  // gerak kamera satu adegan: satu puncak kecepatan, tetapi ujungnya tidak pernah benar-benar berhenti (gambar tidak mati)
  bell: (t) => { t = clamp(t); return 0.72 * (t * t * t * (t * (t * 6 - 15) + 10)) + 0.28 * t; },
  bellOut: (t) => { t = clamp(t); return 0.75 * (1 - Math.pow(1 - t, 3)) + 0.25 * t; },
  back: (t, s = 1.7) => { t = clamp(t) - 1; return t * t * ((s + 1) * t + s) + 1; },        // overshoot then settle (pops, arrivals)
  anticip: (t, s = 0.12) => { t = clamp(t); return t < 0.25 ? -s * Math.sin(t / 0.25 * Math.PI) : M.back((t - 0.25) / 0.75); }, // wind-up then go
  spring: (t, freq = 3, damp = 5) => { t = Math.max(0, t); return 1 - Math.exp(-damp * t) * Math.cos(freq * 2 * Math.PI * t); },  // settle wobble (t in s)
};
/** Centripetal Catmull-Rom through 3D points; u in [0,1] over the whole path (constant-ish speed). */
export const spline = (pts, u) => {
  const n = pts.length - 1, x = clamp(u) * n, i = Math.min(n - 1, Math.floor(x)), t = x - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
  return p1.map((_, k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t));
};
/** Camera from keys {f,pos,look,fov,roll,ease?}. 3+ keys inside one glide use a spline (no corners).
 *  Every hold creeps (push-in) so nothing ever freezes; add kicks for impacts. */
export const camFromKeys = (K, f, { creep = 0.0012, kicks = [], glide = null } = {}) => {
  // glide: satu gerakan utuh per adegan ("bell": pelan -> cepat -> pelan) melewati semua kunci, tanpa berhenti di tengah.
  // glide = 'smooth' | 'easeOut' (mulai cepat, untuk pembuka). Tanpa glide: tiap ruas punya easing sendiri (adegan berketukan).
  let c;
  if (f <= K[0].f) c = { ...K[0] };
  else if (f >= K[K.length - 1].f) c = { ...K[K.length - 1] };
  else if (glide && K.length >= 2) {
    // satu "bell" utuh: titik-titik kunci (+ path) dijadikan satu lintasan, lalu kemajuan di sepanjang lintasan diatur
    // menurut JARAK (posisi + arah pandang + fov), bukan menurut frame kunci. Jadi kamera tidak pernah melambat/berhenti
    // di kunci tengah (stop-go) dan tidak diam di ujung adegan: puncak kecepatan hanya satu.
    const N = []; // node: pos, look, fov, roll
    K.forEach((k, j) => { if (j && k.path) { const a = K[j - 1]; k.path.forEach((p, m) => { const t = (m + 1) / (k.path.length + 1); N.push({ pos: p, look: lerp3(a.look, k.look, t), fov: lerp(a.fov, k.fov, t), roll: lerp(a.roll || 0, k.roll || 0, t) }); }); }
      N.push({ pos: k.pos, look: k.look, fov: k.fov, roll: k.roll || 0 }); });
    const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const cost = N.slice(1).map((n, j) => d3(N[j].pos, n.pos) + 0.5 * d3(N[j].look, n.look) + 0.12 * Math.abs(N[j].fov - n.fov) + 0.05 * Math.abs(N[j].roll - n.roll) + 1e-4);
    const tot = cost.reduce((x, y) => x + y, 0), sTarget = M[glide]((f - K[0].f) / (K[K.length - 1].f - K[0].f)) * tot;
    let j = 0, acc = 0; while (j < cost.length - 1 && acc + cost[j] < sTarget) { acc += cost[j]; j++; }
    const t = clamp((sTarget - acc) / cost[j]), a = N[j], b = N[j + 1];
    c = { pos: N.length > 2 ? spline(N.map((n) => n.pos), (j + t) / (N.length - 1)) : lerp3(a.pos, b.pos, t), look: lerp3(a.look, b.look, t), fov: lerp(a.fov, b.fov, t), roll: lerp(a.roll, b.roll, t) };
  } else {
    const i = K.findIndex((k, j) => f >= k.f && f <= K[j + 1].f), a = K[i], b = K[i + 1];
    const ease = M[b.ease || 'smooth'], t = ease((f - a.f) / (b.f - a.f));
    if (b.path) { // optional via-points for curved moves: b.path = [[x,y,z], ...]
      const pts = [a.pos, ...b.path, b.pos]; c = { pos: spline(pts, t), look: lerp3(a.look, b.look, t), fov: lerp(a.fov, b.fov, t), roll: lerp(a.roll || 0, b.roll || 0, t) };
    } else c = { pos: lerp3(a.pos, b.pos, t), look: lerp3(a.look, b.look, t), fov: lerp(a.fov, b.fov, t), roll: lerp(a.roll || 0, b.roll || 0, t) };
  }
  // dorongan pelan terus-menerus (+0,07..0,13 % zoom per frame) agar gambar tidak pernah mati, dibatasi 12 %
  // tersebar rata sepanjang adegan (maks. 0,11 %/frame, total maks. 15 %) supaya tidak berhenti di tengah adegan
  { const L = Math.max(1, K[K.length - 1].f - K[0].f), tot = Math.min(0.15, creep * 0.92 * L); c.fov *= 1 - tot * clamp((f - K[0].f) / L); }
  // aksen tumbukan: dorongan zoom halus 1 kali (naik 4 frame, turun 12 frame), bukan guncangan bolak-balik
  for (const k of kicks) { const d = f - k.f; if (d >= 0 && d < 16) c.fov *= 1 - k.a * (d < 4 ? M.smooth(d / 4) : 1 - M.smooth((d - 4) / 12)); }
  return c;
};
/** Idle life for a card: breathing bob + small sway, deterministic per seed. Use on EVERY on-screen character. */
export const idle = (f, seed = 1) => ({
  bob: 0.006 * Math.sin((f + seed * 11) * 0.11),
  tilt: 1.2 * Math.sin((f + seed * 7) * 0.05),
  headTilt: 1.5 * Math.sin((f + seed * 5) * 0.037 + 1),
});
/** Blink: 4-frame lid every 0.5-2.3 s. */
export const blinkAt = (f, seed) => { const per = 38 + (seed * 17) % 31, ph = (f + seed * 13) % per; return ph < 2 ? 0.5 : ph < 4 ? 1 : 0; };
/** Walk: phase for step cycles + planted travel. speed m/s, stride m. */
export const walk = (f, f0, speed = 1.1, stride = 0.8) => { const t = Math.max(0, f - f0) / 30; return { dist: t * speed, phase: (t * speed / (2 * stride)) % 1 }; };
/** Round values used in card keys so canvas redraws happen only when the pose visibly changes. */
export const q = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;
