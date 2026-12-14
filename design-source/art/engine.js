/* OnivLa Art Engine — ilustrasi voxel isometrik bergaya Roblox, dirender dengan Canvas 2D.
 * Dipakai oleh design-source/art/render.cjs untuk menghasilkan aset WebP di public/assets/art/.
 * Semua gambar dibuat dari kode (tanpa foto, tanpa logo pihak ketiga). */
"use strict";

const PAL = {
  dark:  { top: "#4a4d57", l: "#1d1e24", r: "#2c2e35" },
  mid:   { top: "#62656f", l: "#2a2c33", r: "#3b3d46" },
  black: { top: "#2b2b30", l: "#0d0d0f", r: "#17171a" },
  red:   { top: "#ff5e6c", l: "#9d111c", r: "#cf1c2d" },
  white: { top: "#ffffff", l: "#a9adb8", r: "#d4d6de" },
  plate: { top: "#1c1c21", l: "#0b0b0d", r: "#121215" },
  road:  { top: "#131317", l: "#09090b", r: "#0e0e11" },
};
const WIN = { warm: "#ffd98a", cool: "#bfe0ff", red: "#ff4a58", white: "#fff6f0" };

function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

class Scene {
  constructor(W, H, T, ox, oy) {
    this.W = W; this.H = H; this.T = T; this.ox = ox; this.oy = oy;
    this.items = []; this.emit = []; this.cones = [];
  }
  P(x, y, z) { return [this.ox + (x - y) * this.T, this.oy + (x + y) * this.T * 0.5 - z * this.T]; }
  box(x, y, z, w, d, h, pal, opt = {}) { this.items.push({ x, y, z, w, d, h, pal, opt }); return this; }
  cone(from, to1, to2, color, a = 0.22) { this.cones.push({ from, to1, to2, color, a }); }

  quad(c, pts, fill) { c.fillStyle = fill; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); }
  // Titik pada wajah kiri (bidang y = Y, u sepanjang x) dan kanan (bidang x = X, u sepanjang y).
  faceL(Y, x0, x1, z0, z1) { return [this.P(x0, Y, z0), this.P(x1, Y, z0), this.P(x1, Y, z1), this.P(x0, Y, z1)]; }
  faceR(X, y0, y1, z0, z1) { return [this.P(X, y0, z0), this.P(X, y1, z0), this.P(X, y1, z1), this.P(X, y0, z1)]; }

  drawBox(c, b) {
    const { x, y, z, w, d, h, pal, opt } = b, P = (a, bb, cc) => this.P(a, bb, cc);
    this.quad(c, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], pal.l);
    this.quad(c, [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)], pal.r);
    this.quad(c, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], pal.top);
    // tepi atas tipis: kesan plastik Roblox yang tegas
    c.strokeStyle = opt.edge || "rgba(255,255,255,.16)"; c.lineWidth = Math.max(1, this.T / 30);
    c.beginPath(); const e = [P(x, y + d, z + h), P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)];
    e.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.stroke();
    if (opt.studs) this.studs(c, b);
    if (opt.windows) this.windows(c, b);
    if (opt.paint) opt.paint(c, this, b);
    if (opt.glow) this.emit.push({ pts: [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], color: opt.glow });
  }
  studs(c, b) {
    const { x, y, z, w, d, h } = b, s = b.opt.studs;
    for (let i = 0.5; i < w; i += s) for (let j = 0.5; j < d; j += s) {
      const [px, py] = this.P(x + i, y + j, z + h), r = this.T * 0.17 * s;
      c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.ellipse(px, py + r * 0.25, r, r * 0.5, 0, 0, 7); c.fill();
      c.fillStyle = "rgba(255,255,255,.06)"; c.beginPath(); c.ellipse(px, py - r * 0.1, r, r * 0.5, 0, 0, 7); c.fill();
    }
  }
  windows(c, b) {
    const { x, y, z, w, d, h, opt } = b, R = opt.rand, cols = opt.windows;
    const floors = Math.floor(h / 0.42);
    for (const side of ["L", "R"]) {
      const len = side === "L" ? w : d, n = Math.max(1, Math.round(len * cols));
      for (let f = 0; f < floors; f++) for (let k = 0; k < n; k++) {
        const lit = R() < (opt.lit ?? 0.55); if (!lit && R() < 0.7) continue;
        const u0 = (k + 0.22) / n * len, u1 = (k + 0.78) / n * len, z0 = z + 0.12 + f * 0.42, z1 = z0 + 0.22;
        if (z1 > z + h - 0.08) continue;
        const pal = opt.winPal || [WIN.warm, WIN.cool, WIN.white, WIN.red];
        const col = lit ? pal[Math.floor(R() * pal.length)] : "rgba(0,0,0,.35)";
        const pts = side === "L" ? this.faceL(y + d, x + u0, x + u1, z0, z1) : this.faceR(x + w, y + u0, y + u1, z0, z1);
        c.globalAlpha = lit ? (side === "L" ? 0.85 : 0.95) : 1; this.quad(c, pts, col); c.globalAlpha = 1;
        if (lit && R() < 0.35) this.emit.push({ pts, color: col });
      }
    }
  }

  render(c, bg) {
    const { W, H } = this;
    bg(c, this);
    this.items.sort((a, b) => (b.opt.base ? 1 : 0) - (a.opt.base ? 1 : 0) || (a.x + a.w / 2 + a.y + a.d / 2) - (b.x + b.w / 2 + b.y + b.d / 2) || a.z - b.z || (a.opt.layer || 0) - (b.opt.layer || 0));
    for (const it of this.items) this.drawBox(c, it);
    // kerucut cahaya
    c.save(); c.globalCompositeOperation = "lighter";
    for (const k of this.cones) {
      const g = c.createLinearGradient(k.from[0], k.from[1], (k.to1[0] + k.to2[0]) / 2, (k.to1[1] + k.to2[1]) / 2);
      g.addColorStop(0, hexA(k.color, k.a)); g.addColorStop(1, hexA(k.color, 0));
      this.quad(c, [k.from, k.to1, k.to2], g);
    }
    c.restore();
    // bloom: elemen bercahaya digambar ulang, diburamkan, lalu ditambahkan
    const gl = document.createElement("canvas"); gl.width = W; gl.height = H; const g = gl.getContext("2d");
    for (const e of this.emit) this.quad(g, e.pts, e.color);
    c.save(); c.globalCompositeOperation = "lighter"; c.filter = `blur(${Math.round(this.T * 0.45)}px)`; c.globalAlpha = 0.55; c.drawImage(gl, 0, 0);
    c.filter = `blur(${Math.round(this.T * 1.3)}px)`; c.globalAlpha = 0.45; c.drawImage(gl, 0, 0); c.restore();
  }
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }

// ---------- latar & pasca-proses ----------
function sky(c, s, tint = "#2a0609") {
  const g = c.createLinearGradient(0, 0, 0, s.H); g.addColorStop(0, "#060608"); g.addColorStop(0.55, "#0d0d10"); g.addColorStop(1, "#101010");
  c.fillStyle = g; c.fillRect(0, 0, s.W, s.H);
  const r = c.createRadialGradient(s.W * 0.7, s.H * 0.35, 0, s.W * 0.7, s.H * 0.35, s.W * 0.6);
  r.addColorStop(0, hexA(tint, 0.9)); r.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = r; c.fillRect(0, 0, s.W, s.H);
}
// siluet gedung jauh, diburamkan bertingkat = kesan kedalaman lensa (depth of field)
function skyline(c, s, seed, layers = 3, base = 0.55) {
  const R = rng(seed);
  for (let L = 0; L < layers; L++) {
    const y0 = s.H * (base + L * 0.05), shade = 18 + L * 9;
    c.save(); c.filter = `blur(${(layers - L) * 2.5}px)`; c.fillStyle = `rgb(${shade},${shade},${shade + 3})`;
    let x = -20;
    while (x < s.W + 20) {
      const w = 18 + R() * 60, h = s.H * (0.06 + R() * (0.22 - L * 0.04));
      c.fillRect(x, y0 - h, w, h + s.H);
      if (R() < 0.3) { c.fillStyle = hexA("#e32636", 0.35 + L * 0.1); c.fillRect(x + w * 0.4, y0 - h - 3, 3, 3); c.fillStyle = `rgb(${shade},${shade},${shade + 3})`; }
      x += w + R() * 8;
    }
    c.restore();
  }
  const f = c.createLinearGradient(0, s.H * base, 0, s.H * (base + 0.25)); f.addColorStop(0, "rgba(13,13,16,0)"); f.addColorStop(1, "rgba(13,13,16,1)");
  c.fillStyle = f; c.fillRect(0, s.H * base, s.W, s.H);
}
function finish(c, s, { fogTop = 0.0, vignette = 0.75, grain = true } = {}) {
  if (fogTop) { const f = c.createLinearGradient(0, 0, 0, s.H * 0.6); f.addColorStop(0, `rgba(8,8,10,${fogTop})`); f.addColorStop(1, "rgba(8,8,10,0)"); c.fillStyle = f; c.fillRect(0, 0, s.W, s.H); }
  const v = c.createRadialGradient(s.W / 2, s.H / 2, Math.min(s.W, s.H) * 0.35, s.W / 2, s.H / 2, Math.max(s.W, s.H) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, `rgba(0,0,0,${vignette})`); c.fillStyle = v; c.fillRect(0, 0, s.W, s.H);
  if (grain) { // butiran halus agar gradasi tidak "banding" setelah kompresi WebP
    const id = c.getImageData(0, 0, s.W, s.H), d = id.data, R = rng(7);
    for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * 6; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    c.putImageData(id, 0, 0);
  }
}

// ---------- komponen ----------
function building(s, x, y, w, d, h, kind, R) {
  const pal = PAL[kind];
  s.box(x, y, 0, w, d, h, pal, { windows: kind === "white" ? 1.4 : 1.8, rand: R, lit: kind === "red" ? 0.4 : 0.6,
    winPal: kind === "white" ? ["#5a6272", "#e32636", "#8a93a6"] : undefined });
  if (h > 4 && R() < 0.5) s.box(x + w * 0.3, y + d * 0.3, h, w * 0.4, d * 0.4, 0.5 + R() * 0.8, kind === "red" ? PAL.white : PAL.red); // mahkota
  if (h > 5 && R() < 0.6) s.box(x + w / 2 - 0.04, y + d / 2 - 0.04, h, 0.08, 0.08, 1.2, PAL.white, { glow: "#ff4a58", layer: 1 }); // antena
}
function monument(s, x, y) { // tugu kota (terinspirasi landmark ibu kota), tanpa logo
  s.box(x - 0.9, y - 0.9, 0, 3.8, 3.8, 0.18, PAL.white, { studs: 1 });
  s.box(x - 0.2, y - 0.2, 0.18, 2.4, 2.4, 0.45, PAL.white);
  s.box(x + 0.35, y + 0.35, 0.63, 1.3, 1.3, 0.35, PAL.mid);
  s.box(x + 0.75, y + 0.75, 0.98, 0.5, 0.5, 6.4, PAL.white);
  s.box(x + 0.68, y + 0.68, 7.38, 0.64, 0.64, 0.22, PAL.white);
  s.box(x + 0.8, y + 0.8, 7.6, 0.4, 0.4, 0.55, PAL.red, { glow: "#ff4a58" });
}
function car(s, x, y, along, R) {
  const red = R() < 0.5, w = along === "x" ? 0.55 : 0.3, d = along === "x" ? 0.3 : 0.55;
  s.box(x, y, 0.06, w, d, 0.18, red ? PAL.red : PAL.white, { layer: 2 });
  s.box(x + w * 0.2, y + d * 0.2, 0.24, w * 0.6, d * 0.6, 0.12, PAL.black, { layer: 3 });
  const [px, py] = s.P(x + w, y + d / 2, 0.15); s.emit.push({ pts: [[px - 3, py - 2], [px + 3, py - 2], [px + 3, py + 2], [px - 3, py + 2]], color: red ? "#ff4a58" : "#fff6f0" });
}

// ---------- adegan ----------
const SCENES = {};

SCENES.city = (W, H, o = {}) => {
  const T = o.T || W / 36, s = new Scene(W, H, T, W * (o.cx ?? 0.66), H * (o.cy ?? 0.08)), R = rng(o.seed || 11);
  const N = o.n || 13, mid = Math.floor(N / 2);
  s.box(-1, -1, -0.3, N + 2, N + 2, 0.3, PAL.plate, { base: true });
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const road = i % 4 === 3 || j % 4 === 3;
    if (road) {
      s.box(i, j, 0, 1, 1, 0.04, PAL.road, { layer: -1, edge: "rgba(255,255,255,.03)", paint: (c, sc) => {
        c.fillStyle = "rgba(255,255,255,.28)";
        if (i % 4 === 3 && j % 4 !== 3) sc.quad(c, [sc.P(i + 0.46, j + 0.3, 0.05), sc.P(i + 0.54, j + 0.3, 0.05), sc.P(i + 0.54, j + 0.7, 0.05), sc.P(i + 0.46, j + 0.7, 0.05)], c.fillStyle);
        if (j % 4 === 3 && i % 4 !== 3) sc.quad(c, [sc.P(i + 0.3, j + 0.46, 0.05), sc.P(i + 0.7, j + 0.46, 0.05), sc.P(i + 0.7, j + 0.54, 0.05), sc.P(i + 0.3, j + 0.54, 0.05)], c.fillStyle);
      } });
      if (R() < 0.18) car(s, i + 0.25, j + 0.25, i % 4 === 3 ? "y" : "x", R);
      continue;
    }
    if (o.monument && Math.abs(i - mid) <= 1 && Math.abs(j - mid) <= 1) continue;
    if (R() < 0.08) { s.box(i + 0.1, j + 0.1, 0, 0.8, 0.8, 0.1, { top: "#1f3b2a", l: "#10231a", r: "#173022" }, { studs: 1 }); continue; } // taman
    const dist = Math.hypot(i - mid, j - mid) / mid, k = R();
    const h = 0.8 + Math.pow(R(), 1.6) * (o.maxH || 9) * (1.15 - dist * 0.6);
    const kind = k < 0.13 ? "red" : k < 0.22 ? "white" : k < 0.6 ? "dark" : "mid";
    building(s, i + 0.12, j + 0.12, 0.76, 0.76, h, kind, R);
  }
  if (o.monument) monument(s, mid - 0.5, mid - 0.5);
  return { s, bg: (c, sc) => { sky(c, sc); skyline(c, sc, (o.seed || 11) + 3, 3, o.horizon ?? 0.42); } };
};

SCENES.studio = (W, H, o = {}) => {
  const T = o.T || W / 19, s = new Scene(W, H, T, W * (o.cx ?? 0.6), H * (o.cy ?? 0.1));
  s.box(0, 0, -0.3, 8, 7, 0.3, PAL.plate, { studs: 1, base: true });
  // layar latar: siluet kota dengan cakrawala merah (tanpa teks/logo)
  s.box(0.2, 0, 0, 7.6, 0.35, 4.4, PAL.black, { paint: (c, sc) => {
    const g = c.createLinearGradient(0, sc.P(0, 0.35, 4.2)[1], 0, sc.P(0, 0.35, 0.3)[1]); g.addColorStop(0, "#1a0306"); g.addColorStop(1, "#e32636");
    sc.quad(c, sc.faceL(0.35, 0.45, 7.6, 0.3, 4.15), g);
    const R = rng(5); let x = 0.45;
    while (x < 7.5) { const w = 0.22 + R() * 0.5, h = 0.5 + R() * 2.1; sc.quad(c, sc.faceL(0.35, x, Math.min(7.6, x + w), 0.3, 0.3 + h), "#140306"); x += w + 0.04; }
    sc.emit.push({ pts: sc.faceL(0.35, 0.45, 7.6, 0.3, 1.0), color: "#e32636" });
  } });
  s.box(0, 0.35, 0, 8, 0.25, 0.3, PAL.white);
  // kamera sinema di atas tripod
  const cx = 5.0, cy = 4.4;
  for (const [dx, dy] of [[-0.45, 0.1], [0.4, -0.35], [0.35, 0.5]]) s.box(cx + dx, cy + dy, 0, 0.13, 0.13, 1.5, PAL.mid);
  s.box(cx - 0.3, cy - 0.3, 1.5, 0.7, 0.7, 0.2, PAL.dark);
  s.box(cx - 0.75, cy - 0.5, 1.7, 1.7, 1.0, 1.0, PAL.black, { paint: (c, sc) => sc.quad(c, sc.faceL(cy + 0.5, cx - 0.5, cx + 0.6, 2.2, 2.4), "#e32636") });
  s.box(cx - 1.45, cy - 0.2, 1.95, 0.7, 0.4, 0.5, PAL.mid);
  s.box(cx - 1.85, cy - 0.27, 1.9, 0.4, 0.54, 0.64, PAL.dark, { glow: "#bfe0ff" });
  s.box(cx - 0.55, cy - 0.4, 2.7, 0.75, 0.75, 0.75, PAL.dark);
  s.box(cx + 0.25, cy - 0.4, 2.7, 0.75, 0.75, 0.75, PAL.dark);
  s.box(cx + 0.95, cy - 0.15, 1.9, 0.3, 0.5, 0.35, PAL.red, { glow: "#ff4a58" });
  // papan klapper besar
  s.box(1.2, 3.6, 0, 2.6, 0.4, 1.7, PAL.black, { paint: (c, sc) => {
    c.fillStyle = "rgba(255,255,255,.7)"; for (let r = 0; r < 3; r++) sc.quad(c, sc.faceL(4.0, 1.4, 3.6, 0.3 + r * 0.38, 0.36 + r * 0.38), c.fillStyle);
  } });
  s.box(1.2, 3.6, 1.7, 2.6, 0.4, 0.38, PAL.white, { paint: (c, sc) => { for (let k = 0; k < 6; k++) if (k % 2 === 0) sc.quad(c, sc.faceL(4.0, 1.2 + k * 0.433, 1.2 + (k + 1) * 0.433, 1.7, 2.08), "#101010"); } });
  // lampu sorot + kerucut cahaya
  for (const [lx, ly, col] of [[0.7, 6.0, "#ff4a58"], [7.1, 1.6, "#fff6f0"]]) {
    s.box(lx, ly, 0, 0.13, 0.13, 2.6, PAL.mid);
    s.box(lx - 0.33, ly - 0.33, 2.6, 0.8, 0.8, 0.6, PAL.black, { glow: col });
    s.cone(s.P(lx + 0.06, ly + 0.06, 2.8), s.P(2.8, 2.6, 0), s.P(5.4, 5.0, 0), col, 0.18);
  }
  // kursi sutradara
  s.box(6.5, 5.4, 0, 0.9, 0.8, 0.65, PAL.black); s.box(6.5, 5.4, 0.65, 0.9, 0.14, 0.85, PAL.red);
  return { s, bg: (c, sc) => sky(c, sc, "#3a070c") };
};

SCENES.chart = (W, H, o = {}) => {
  const T = o.T || W / 20, s = new Scene(W, H, T, W * (o.cx ?? 0.58), H * (o.cy ?? 0.16));
  s.box(0, 0, -0.3, 8.4, 6.6, 0.3, PAL.plate, { studs: 1, base: true });
  // papan pasar: candlestick generik (tanpa nama emiten)
  s.box(0.2, 0.2, 0, 4.4, 0.35, 3.8, PAL.black, { paint: (c, sc) => {
    sc.quad(c, sc.faceL(0.55, 0.4, 4.4, 0.3, 3.6), "#0b0b0e");
    for (let g = 1; g < 4; g++) sc.quad(c, sc.faceL(0.55, 0.4, 4.4, 0.3 + g * 0.8, 0.32 + g * 0.8), "rgba(255,255,255,.07)");
    const R = rng(21); let v = 1.0;
    for (let k = 0; k < 13; k++) {
      const up = R() < 0.64, nv = Math.min(3.3, Math.max(0.6, v + (up ? 1 : -1) * (0.12 + R() * 0.32) + 0.08)), x0 = 0.55 + k * 0.29;
      const lo = Math.min(v, nv), hi = Math.max(v, nv), col = nv >= v ? "#ffffff" : "#e32636";
      sc.quad(c, sc.faceL(0.55, x0 + 0.085, x0 + 0.115, lo - 0.14, hi + 0.14), col);
      const p = sc.faceL(0.55, x0, x0 + 0.2, lo, hi + 0.02); sc.quad(c, p, col); if (k > 9) sc.emit.push({ pts: p, color: col });
      v = nv;
    }
  } });
  // grafik batang tumbuh
  const hs = [0.9, 1.4, 1.2, 2.0, 2.6, 3.5];
  hs.forEach((h, k) => s.box(4.6 + k * 0.6, 4.2, 0, 0.48, 0.48, h, k === hs.length - 1 ? PAL.red : k % 2 ? PAL.white : PAL.mid, { glow: k === hs.length - 1 ? "#ff4a58" : null }));
  // panah naik dari kubus merah
  for (let k = 0; k < 8; k++) s.box(4.5 + k * 0.48, 2.7, 1.6 + k * 0.36, 0.36, 0.36, 0.36, PAL.red, { glow: k > 5 ? "#ff4a58" : null });
  s.box(8.34, 2.7, 4.48, 0.36, 0.36, 0.36, PAL.white);
  // tumpukan dokumen (artikel)
  for (let k = 0; k < 5; k++) s.box(1.0, 4.4, k * 0.09, 1.6, 1.15, 0.08, k % 2 ? PAL.white : { top: "#f2f2f4", l: "#a3a6b0", r: "#c9cbd3" });
  s.box(1.3, 4.65, 0.45, 1.0, 0.12, 0.02, PAL.red); s.box(1.3, 4.95, 0.45, 0.7, 0.08, 0.02, PAL.mid);
  return { s, bg: (c, sc) => { sky(c, sc, "#2a0609"); skyline(c, sc, 33, 2, 0.42); } };
};

SCENES.deadend = (W, H, o = {}) => {
  const T = o.T || W / 20, s = new Scene(W, H, T, W * 0.5, H * 0.16);
  s.box(0, 0, -0.3, 9, 7, 0.3, PAL.plate, { studs: 1, base: true });
  for (let i = 0; i < 9; i++) for (let j = 2; j < 5; j++) s.box(i, j, 0, 1, 1, 0.04, PAL.road, { layer: -1 });
  for (let i = 0; i < 6; i++) s.box(i + 0.3, 3.45, 0.04, 0.4, 0.1, 0.01, PAL.white, { layer: 0 });
  // palang jalan merah-putih
  s.box(6.2, 1.8, 0, 0.25, 0.25, 1.1, PAL.white); s.box(6.2, 5.0, 0, 0.25, 0.25, 1.1, PAL.white);
  s.box(6.2, 1.8, 1.1, 0.25, 3.45, 0.45, PAL.white, { layer: 1, paint: (c, sc) => { for (let k = 0; k < 7; k++) if (k % 2 === 0) sc.quad(c, sc.faceR(6.45, 1.8 + k * 0.49, 1.8 + (k + 1) * 0.49, 1.1, 1.55), "#e32636"); } });
  // kerucut lalu lintas
  for (const [x, y] of [[4.6, 2.3], [5.0, 4.4], [3.9, 3.6]]) { s.box(x, y, 0, 0.6, 0.6, 0.12, PAL.black); s.box(x + 0.1, y + 0.1, 0.12, 0.4, 0.4, 0.35, PAL.red); s.box(x + 0.13, y + 0.13, 0.47, 0.34, 0.34, 0.12, PAL.white); s.box(x + 0.17, y + 0.17, 0.59, 0.26, 0.26, 0.3, PAL.red); }
  // rambu tanda tanya
  s.box(7.6, 5.6, 0, 0.14, 0.14, 2.2, PAL.mid);
  s.box(7.2, 5.6, 2.2, 0.95, 0.14, 0.95, PAL.red, { glow: "#ff4a58", paint: (c, sc) => {
    const px = [[0.25, 0.7], [0.35, 0.78], [0.5, 0.8], [0.65, 0.75], [0.7, 0.62], [0.6, 0.5], [0.5, 0.42], [0.5, 0.32], [0.5, 0.14]];
    for (const [u, v] of px) sc.quad(c, sc.faceL(5.74, 7.2 + u * 0.95 - 0.05, 7.2 + u * 0.95 + 0.05, 2.2 + v * 0.95 - 0.05, 2.2 + v * 0.95 + 0.05), "#fff");
  } });
  // gedung latar
  const R = rng(4); for (let i = 0; i < 4; i++) building(s, i * 1.4 + 0.2, 0.1, 1.0, 1.0, 1.5 + R() * 3, ["dark", "mid", "red", "dark"][i], R);
  return { s, bg: (c, sc) => sky(c, sc, "#24060a") };
};

window.renderScene = (name, W, H, opts = {}) => {
  const cv = document.getElementById("c"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d"); const { s, bg } = SCENES[name](W, H, opts);
  s.render(c, bg); finish(c, s, opts.finish || {});
  if (opts.dim) { c.fillStyle = `rgba(16,16,16,${opts.dim})`; c.fillRect(0, 0, W, H); }
  return true;
};
