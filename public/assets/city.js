/* ONIVLA — kota voxel isometrik bergaya Roblox untuk hero.
 * Canvas 2D murni (tanpa library). Lapisan statis dirender sekali; hanya kendaraan, beacon, dan
 * parallax yang bergerak. Berhenti saat tidak terlihat; statis bila prefers-reduced-motion. */
(() => {
  "use strict";
  const cv = document.getElementById("city");
  if (!cv || !cv.getContext) return;
  const ctx = cv.getContext("2d", { alpha: false });
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const lite = innerWidth < 760 || (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  const BLOCK = 5, PAD = 28;

  const PAL = [
    { top: "#4d505b", left: "#25272d", right: "#34363f", win: ["#ffd98a", "#ffe9b8", "#a9d4ff"] },
    { top: "#3b3d46", left: "#1b1c21", right: "#27282f", win: ["#ffd98a", "#ff9aa3", "#a9d4ff"] },
    { top: "#ff5e6c", left: "#a2111c", right: "#cf1c2d", win: ["#fff2f2", "#ffd0d4", "#ffe9b8"] },
    { top: "#ffffff", left: "#b4b7c2", right: "#dcdee6", win: ["#5a6272", "#e32636", "#8a93a6"] },
  ];

  let W = 0, H = 0, dpr = 1, hw = 0, hh = 0, TW = 0, ox = 0, oy = 0;
  let layer = null, buildings = new Map(), lanes = [], beacons = [];
  let raf = 0, last = 0, onscreen = true, tabVisible = true;
  let px = 0, py = 0, tpx = 0, tpy = 0;

  // ---- acak deterministik per koordinat ----
  function hash(a, b, c) {
    let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const X = (x, y) => ox + (x - y) * hw;
  const Y = (x, y, z) => oy + (x + y) * hh - z;

  function quad(c, x1, y1, z1, x2, y2, z2, x3, y3, z3, x4, y4, z4, fill) {
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(X(x1, y1), Y(x1, y1, z1));
    c.lineTo(X(x2, y2), Y(x2, y2, z2));
    c.lineTo(X(x3, y3), Y(x3, y3, z3));
    c.lineTo(X(x4, y4), Y(x4, y4, z4));
    c.closePath();
    c.fill();
  }
  function box(c, x, y, w, d, h, p) {
    quad(c, x, y + d, h, x + w, y + d, h, x + w, y + d, 0, x, y + d, 0, p.left);
    quad(c, x + w, y, h, x + w, y + d, h, x + w, y + d, 0, x + w, y, 0, p.right);
    quad(c, x, y, h, x + w, y, h, x + w, y + d, h, x, y + d, h, p.top);
  }
  function hull(x, y, w, d, h) {
    return [[X(x, y + d), Y(x, y + d, 0)], [X(x, y + d), Y(x, y + d, h)], [X(x, y), Y(x, y, h)],
      [X(x + w, y), Y(x + w, y, h)], [X(x + w, y), Y(x + w, y, 0)], [X(x + w, y + d), Y(x + w, y + d, 0)]];
  }
  function inside(poly, x, y) {
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) r = !r;
    }
    return r;
  }

  // ---- windows ----
  function windows(c, bx, by, w, d, h, pal, gx, gy) {
    const floorH = TW * 0.16, floors = Math.max(1, Math.round(h / floorH));
    if (floors < 3) return;
    const cols = lite ? 2 : 3;
    const batches = {};
    for (const face of [0, 1]) {
      for (let f = 1; f < floors; f++) {
        const z0 = f * floorH + floorH * 0.18, z1 = z0 + floorH * 0.52;
        for (let k = 0; k < cols; k++) {
          const r = hash(gx * 7 + face, gy * 13 + f, k + 3);
          if (r > 0.46) continue;
          const u0 = 0.1 + k * (0.8 / cols), u1 = u0 + (0.8 / cols) * 0.62;
          const col = pal.win[(r * 100 | 0) % pal.win.length];
          const path = batches[col] || (batches[col] = new Path2D());
          let a, b, cc, dd;
          if (face === 0) { // sisi kiri (bidang y = by + d)
            a = [X(bx + u0 * w, by + d), Y(bx + u0 * w, by + d, z1)]; b = [X(bx + u1 * w, by + d), Y(bx + u1 * w, by + d, z1)];
            cc = [X(bx + u1 * w, by + d), Y(bx + u1 * w, by + d, z0)]; dd = [X(bx + u0 * w, by + d), Y(bx + u0 * w, by + d, z0)];
          } else { // sisi kanan (bidang x = bx + w)
            a = [X(bx + w, by + u0 * d), Y(bx + w, by + u0 * d, z1)]; b = [X(bx + w, by + u1 * d), Y(bx + w, by + u1 * d, z1)];
            cc = [X(bx + w, by + u1 * d), Y(bx + w, by + u1 * d, z0)]; dd = [X(bx + w, by + u0 * d), Y(bx + w, by + u0 * d, z0)];
          }
          path.moveTo(a[0], a[1]); path.lineTo(b[0], b[1]); path.lineTo(cc[0], cc[1]); path.lineTo(dd[0], dd[1]); path.closePath();
        }
      }
    }
    c.globalAlpha = 0.92;
    for (const col in batches) { c.fillStyle = col; c.fill(batches[col]); }
    c.globalAlpha = 1;
  }

  // ---- bangun lapisan statis ----
  function build() {
    dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2);
    const r = cv.getBoundingClientRect();
    W = Math.max(320, Math.round(r.width)); H = Math.max(360, Math.round(r.height));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    TW = Math.max(lite ? 34 : 52, Math.min(W / (lite ? 9 : 13), lite ? 64 : 104));
    hw = TW / 2; hh = TW / 4;

    layer = document.createElement("canvas");
    layer.width = Math.round((W + PAD * 2) * dpr); layer.height = Math.round((H + PAD * 2) * dpr);
    const c = layer.getContext("2d", { alpha: false });
    c.scale(dpr, dpr);
    c.translate(PAD, PAD);

    // pusat plaza (2.5, 2.5) diletakkan di kanan-tengah agar teks di kiri tetap terbaca
    ox = W * (W < 760 ? 0.55 : 0.62); oy = H * (W < 760 ? 0.62 : 0.5) - 5 * hh;
    c.fillStyle = "#101010"; c.fillRect(-PAD, -PAD, W + PAD * 2, H + PAD * 2);

    const maxH = TW * 6.2;
    const inv = (sx, sy) => [((sy - oy) / hh + (sx - ox) / hw) / 2, ((sy - oy) / hh - (sx - ox) / hw) / 2];
    const cs = [inv(-PAD, -PAD), inv(W + PAD, -PAD), inv(-PAD, H + PAD + maxH), inv(W + PAD, H + PAD + maxH)];
    const gx0 = Math.floor(Math.min(...cs.map((p) => p[0]))) - 1, gx1 = Math.ceil(Math.max(...cs.map((p) => p[0]))) + 1;
    const gy0 = Math.floor(Math.min(...cs.map((p) => p[1]))) - 1, gy1 = Math.ceil(Math.max(...cs.map((p) => p[1]))) + 1;
    const onScreen = (gx, gy) => { const sx = X(gx, gy), sy = Y(gx, gy, 0); return sx > -TW * 2 && sx < W + TW * 2 && sy > -TW && sy < H + maxH + TW; };
    const mod = (n) => ((n % BLOCK) + BLOCK) % BLOCK;
    const isRoadX = (gx) => mod(gx) === 0, isRoadY = (gy) => mod(gy) === 0;
    const inPlaza = (gx, gy) => gx >= 1 && gx <= 4 && gy >= 1 && gy <= 4;

    // tanah
    for (let s = gx0 + gy0; s <= gx1 + gy1; s++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const gy = s - gx; if (gy < gy0 || gy > gy1 || !onScreen(gx, gy)) continue;
        const road = isRoadX(gx) || isRoadY(gy);
        const park = !road && hash(gx, gy, 9) < 0.1 && !inPlaza(gx, gy);
        quad(c, gx, gy, 0, gx + 1, gy, 0, gx + 1, gy + 1, 0, gx, gy + 1, 0, road ? "#0b0b0c" : park ? "#17261c" : inPlaza(gx, gy) ? "#2a2b31" : "#17181b");
        if (road && !(isRoadX(gx) && isRoadY(gy))) { // marka jalan putus-putus
          c.fillStyle = "rgba(255,255,255,.22)";
          const along = isRoadX(gx);
          const a = along ? [gx + 0.48, gy + 0.2, gx + 0.52, gy + 0.8] : [gx + 0.2, gy + 0.48, gx + 0.8, gy + 0.52];
          quad(c, a[0], a[1], 0, a[2], along ? a[1] : a[1], 0, a[2], a[3], 0, a[0], a[3], 0, "rgba(255,255,255,.2)");
        }
      }
    }

    // bangunan
    buildings = new Map(); beacons = [];
    const tall = [];
    for (let s = gx0 + gy0; s <= gx1 + gy1; s++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const gy = s - gx; if (gy < gy0 || gy > gy1 || !onScreen(gx, gy)) continue;
        if (isRoadX(gx) || isRoadY(gy) || inPlaza(gx, gy)) continue;
        if (hash(gx, gy, 9) < 0.1) { // taman: pohon voxel
          const t = { top: "#3ea35a", left: "#1f6b36", right: "#2b8546" };
          box(c, gx + 0.38, gy + 0.38, 0.24, 0.24, TW * 0.1, { top: "#6b4a2b", left: "#3c2a18", right: "#523820" });
          box(c, gx + 0.2, gy + 0.2, 0.6, 0.6, TW * 0.32, t); continue;
        }
        const d = Math.hypot(gx - 2.5, gy - 2.5);
        const r = hash(gx, gy, 1), floors = 2 + Math.floor(Math.pow(r, 1.35) * (6 + 17 * Math.exp(-d / 9)));
        const h = floors * TW * 0.16;
        const kind = hash(gx, gy, 2), pal = kind < 0.5 ? PAL[0] : kind < 0.8 ? PAL[1] : kind < 0.91 ? PAL[2] : PAL[3];
        const m = 0.08, bx = gx + m, by = gy + m, w = 1 - m * 2;
        box(c, bx, by, w, w, h, pal);
        if (!lite || floors > 6) windows(c, bx, by, w, w, h, pal, gx, gy);
        if (floors <= 3 && TW >= 60) { // stud Roblox di atap
          c.fillStyle = "rgba(255,255,255,.16)";
          for (const [u, v] of [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]]) {
            c.beginPath(); c.ellipse(X(bx + u * w, by + v * w), Y(bx + u * w, by + v * w, h), hw * 0.1, hh * 0.1, 0, 0, 6.283); c.fill();
          }
        }
        if (floors > 9) box(c, bx + w * 0.38, by + w * 0.38, w * 0.24, w * 0.24, h + TW * 0.28, pal); // menara atap
        buildings.set(gx + "," + gy, hull(bx, by, w, w, h + (floors > 9 ? TW * 0.28 : 0)));
        if (floors >= 17) tall.push({ x: bx + w / 2, y: by + w / 2, z: h + TW * 0.28, gx, gy });
      }
    }

    // plaza + tugu bergaya Monas
    if (onScreen(2, 2)) {
      box(c, 1.1, 1.1, 2.8, 2.8, TW * 0.05, { top: "#3a3b42", left: "#1b1c20", right: "#26272c" });
      box(c, 1.9, 1.9, 1.2, 1.2, TW * 0.22, { top: "#ffffff", left: "#b4b7c2", right: "#dcdee6" });
      box(c, 2.3, 2.3, 0.4, 0.4, TW * 0.55, { top: "#ffffff", left: "#c5c8d1", right: "#e9ebf0" });
      box(c, 2.38, 2.38, 0.24, 0.24, TW * 5.6, { top: "#ffffff", left: "#c9ccd5", right: "#eceef3" });
      box(c, 2.34, 2.34, 0.32, 0.32, TW * 0.34, { top: "#ff8f98", left: "#e32636", right: "#ff4a58" });
      c.save(); c.shadowColor = "#e32636"; c.shadowBlur = 18;
      box(c, 2.42, 2.42, 0.16, 0.16, TW * 0.5, { top: "#ffffff", left: "#ffd3d6", right: "#fff1f2" }); c.restore();
      beacons.push({ x: 2.5, y: 2.5, z: TW * 6.1 });
    }
    tall.sort((a, b) => b.z - a.z).slice(0, 10).forEach((t) => beacons.push(t));

    makeLanes(gx0, gx1, gy0, gy1);
  }

  // ---- jalur kendaraan (hanya segmen yang tidak tertutup bangunan) ----
  function makeLanes(gx0, gx1, gy0, gy1) {
    lanes = [];
    const count = lite ? 7 : 14;
    const lines = [];
    for (let k = Math.ceil(gx0 / BLOCK); k * BLOCK <= gx1; k++) lines.push({ axis: "y", fixed: k * BLOCK });
    for (let k = Math.ceil(gy0 / BLOCK); k * BLOCK <= gy1; k++) lines.push({ axis: "x", fixed: k * BLOCK });
    const colors = [["#ffffff", "#dcdee6"], ["#e32636", "#ff5e6c"], ["#2f323a", "#4d505b"], ["#ffffff", "#dcdee6"]];
    for (let i = 0; i < count; i++) {
      const ln = lines[Math.floor(hash(i, 5, 77) * lines.length)];
      if (!ln) continue;
      const dir = hash(i, 6, 77) < 0.5 ? 1 : -1, lane = ln.fixed + (dir > 0 ? 0.34 : 0.66);
      const lo = ln.axis === "y" ? gy0 : gx0, hi = ln.axis === "y" ? gy1 : gx1;
      const samples = [];
      for (let t = lo; t <= hi; t += 0.5) {
        const x = ln.axis === "y" ? lane : t, y = ln.axis === "y" ? t : lane;
        const sx = X(x, y), sy = Y(x, y, TW * 0.04);
        let vis = sx > -20 && sx < W + 20 && sy > -20 && sy < H + 20;
        const tx = Math.floor(x), ty = Math.floor(y);
        for (let a = 0; vis && a <= 8; a++) for (let b = 0; b <= 8 - a; b++) {
          if (!a && !b) continue;
          const hl = buildings.get(tx + a + "," + (ty + b));
          if (hl && inside(hl, sx, sy)) { vis = false; break; }
        }
        samples.push(vis);
      }
      lanes.push({ axis: ln.axis, lane, dir, lo, hi, samples, speed: 0.7 + hash(i, 7, 77) * 1.1, pos: lo + hash(i, 8, 77) * (hi - lo), pal: colors[i % colors.length] });
    }
  }

  // ---- bingkai ----
  function frame(dt, t) {
    const dw = Math.round(W * dpr), dh = Math.round(H * dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, Math.round((-PAD + px) * dpr), Math.round((-PAD + py) * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, px * dpr, py * dpr);
    // kendaraan
    for (const l of lanes) {
      l.pos += l.dir * l.speed * dt;
      if (l.pos > l.hi) l.pos = l.lo; else if (l.pos < l.lo) l.pos = l.hi;
      const i = Math.round((l.pos - l.lo) / 0.5);
      if (!l.samples[i] || !l.samples[i + 1] || !l.samples[i - 1]) continue;
      const x = l.axis === "y" ? l.lane : l.pos, y = l.axis === "y" ? l.pos : l.lane;
      const pal = { top: l.pal[1], left: l.pal[0], right: l.pal[0] };
      const bx = l.axis === "y" ? x - 0.09 : x - 0.17, by = l.axis === "y" ? y - 0.17 : y - 0.09;
      box(ctx, bx, by, l.axis === "y" ? 0.18 : 0.34, l.axis === "y" ? 0.34 : 0.18, TW * 0.075, pal);
      ctx.fillStyle = l.dir > 0 ? "rgba(255,248,220,.95)" : "rgba(255,70,80,.95)";
      const hx = l.axis === "y" ? x : x + l.dir * 0.18, hy = l.axis === "y" ? y + l.dir * 0.18 : y;
      ctx.fillRect(X(hx, hy) - 1.5, Y(hx, hy, TW * 0.05) - 1.5, 3, 3);
    }
    // beacon berdenyut
    ctx.fillStyle = "#e32636";
    beacons.forEach((b, i) => {
      const a = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.2 + i * 1.7));
      ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(X(b.x, b.y), Y(b.x, b.y, b.z), 2.6 + a * 1.4, 0, 6.283); ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    void dw; void dh;
  }

  function loop(now) {
    raf = 0;
    if (!onscreen || !tabVisible || motion.matches) return;
    const minGap = lite ? 33 : 16;
    if (now - last >= minGap) {
      const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
      last = now;
      px += (tpx - px) * 0.06; py += (tpy - py) * 0.06;
      frame(dt, now / 1000);
    }
    raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && onscreen && tabVisible && !motion.matches) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  function still() { px = py = 0; frame(0, 0); }

  function start() {
    build();
    if (motion.matches) still(); else { frame(0, 0); kick(); }
  }

  // ---- interaksi ----
  if (!lite) addEventListener("pointermove", (e) => {
    if (motion.matches || !onscreen) return;
    tpx = -((e.clientX / innerWidth) - 0.5) * 26; tpy = -((e.clientY / innerHeight) - 0.5) * 14;
  }, { passive: true });
  addEventListener("scroll", () => { if (!motion.matches && onscreen) tpy = Math.max(-PAD, -scrollY * 0.06); }, { passive: true });
  document.addEventListener("visibilitychange", () => { tabVisible = !document.hidden; kick(); });
  if ("IntersectionObserver" in window) new IntersectionObserver((es) => { onscreen = es[0].isIntersecting; kick(); }).observe(cv);
  motion.addEventListener && motion.addEventListener("change", () => (motion.matches ? (cancelAnimationFrame(raf), raf = 0, still()) : kick()));
  let lastW = innerWidth, timer = 0;
  addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (Math.abs(innerWidth - lastW) > 40) { lastW = innerWidth; start(); } }, 200);
  });

  start();
})();
