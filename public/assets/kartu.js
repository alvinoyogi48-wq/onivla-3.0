// Penggambar kartu berita Facebook OnivLa (1080×1350) di <canvas> Admin Studio.
// Ilustrasi datar per tema (tanpa foto orang, tanpa logo perusahaan), judul besar, penjelas, sumber, dan teks OnivLa di kanan bawah.
"use strict";
(() => {
  const W = 1080, H = 1350, PANEL = 730;
  const SANS = '"Helvetica Neue", Arial, "DejaVu Sans", sans-serif';
  let fontReady = null;
  const loadFont = () => fontReady || (fontReady = (async () => {
    try { const f = new FontFace("AntonKartu", "url(/assets/fonts/Anton-Regular.ttf)"); await f.load(); document.fonts.add(f); } catch (e) { console.warn("font kartu", e); }
  })());

  const TEMA = {
    tambang: { chip: "#2f9e5a", sky: ["#0d1b2e", "#2b2f38"] },
    pangan: { chip: "#d9822b", sky: ["#1b1430", "#3a2a2a"] },
    bank: { chip: "#2d6cdf", sky: ["#0b1a33", "#1d3150"] },
    digital: { chip: "#7b4ddb", sky: ["#120f2e", "#1e2450"] },
    kota: { chip: "#1f8a9e", sky: ["#0d1b2e", "#24344c"] },
  };

  const poly = (c, pts, fill) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fillStyle = fill; c.fill(); };
  const rect = (c, x, y, w, h, fill) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };
  const rrect = (c, x, y, w, h, r, fill) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill(); };
  const circle = (c, x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); };

  // ---- ilustrasi per tema (area atas 0..PANEL) ----
  const SCENE = {
    tambang(c) {
      [[520, "#403428"], [580, "#544230"], [640, "#685038"]].forEach(([y0, col], i) => {
        const pts = [[0, H]]; for (let x = 0; x <= W + 90; x += 90) pts.push([x, y0 + i * 20 + (Math.floor(x / 90) % 2) * 18]); pts.push([W, H]); poly(c, pts, col);
      });
      rect(c, 0, 700, W, 40, "#121822");
      poly(c, [[640, 600], [830, 600], [850, 520], [620, 505]], "#f2b417");
      poly(c, [[632, 512], [842, 526], [820, 488], [700, 470], [650, 485]], "#1c1c20");
      rect(c, 835, 540, 80, 65, "#f2b417"); rect(c, 850, 552, 50, 28, "#96c8e6"); rect(c, 630, 600, 290, 22, "#3c3c42");
      for (const x of [680, 760, 880]) { circle(c, x, 632, 34, "#1a1a1e"); circle(c, x, 632, 12, "#78787e"); }
    },
    pangan(c) {
      rect(c, 0, 640, W, 100, "#2a2230");
      rect(c, 190, 330, 700, 330, "#f4ead8"); rect(c, 190, 300, 700, 40, "#c0392b");
      for (let i = 0; i < 10; i++) poly(c, [[190 + i * 70, 340], [260 + i * 70, 340], [225 + i * 70, 395]], i % 2 ? "#ffffff" : "#e74c3c");
      rect(c, 240, 430, 260, 230, "#8fc1d9"); rect(c, 560, 430, 140, 230, "#7a4b2a");
      const box = ["#e67e22", "#27ae60", "#f1c40f", "#3498db", "#e74c3c"];
      for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) rrect(c, 255 + i * 48, 470 + r * 80, 38, 60, 6, box[(i + r * 2) % 5]);
      rect(c, 250, 532, 240, 8, "#5b6b78"); rect(c, 250, 612, 240, 8, "#5b6b78");
      rrect(c, 760, 560, 110, 100, 10, "#d9a066"); rect(c, 775, 540, 80, 24, "#b5651d");
      circle(c, 790, 548, 16, "#e74c3c"); circle(c, 830, 545, 18, "#27ae60");
    },
    bank(c) {
      rect(c, 0, 660, W, 80, "#18263a");
      poly(c, [[230, 330], [850, 330], [540, 190]], "#e6e9ef");
      rect(c, 250, 330, 580, 40, "#cfd5df"); rect(c, 230, 620, 620, 40, "#cfd5df");
      for (let i = 0; i < 6; i++) rect(c, 280 + i * 96, 380, 40, 240, "#e6e9ef");
      circle(c, 540, 270, 26, "#f2c13a");
      for (let s = 0; s < 3; s++) for (let i = 0; i < 4 - s; i++) { const x = 880 + s * 0, y = 650 - i * 22; rrect(c, x - 60 + s * 70, y, 60, 18, 9, "#f2b417"); }
    },
    digital(c) {
      rect(c, 0, 660, W, 80, "#161a3a");
      const nodes = [[150, 250], [300, 420], [200, 560], [880, 230], [960, 430], [820, 580]];
      c.strokeStyle = "rgba(140,160,255,.45)"; c.lineWidth = 4;
      for (const [x, y] of nodes) { c.beginPath(); c.moveTo(x, y); c.lineTo(540, 420); c.stroke(); }
      for (const [x, y] of nodes) circle(c, x, y, 18, "#8ca0ff");
      rrect(c, 420, 200, 240, 450, 34, "#0b0d1a"); rrect(c, 436, 240, 208, 370, 12, "#2a3a8a");
      for (let i = 0; i < 4; i++) rrect(c, 456, 262 + i * 86, 168, 66, 10, ["#5f7cff", "#7b4ddb", "#2fb5a3", "#f2c13a"][i]);
      circle(c, 540, 628, 10, "#3a3f60");
    },
    kota(c) {
      rect(c, 0, 660, W, 80, "#121c2c");
      const b = [[40, 420, 140, "#2c4a6e"], [190, 300, 120, "#35577f"], [320, 380, 150, "#2c4a6e"], [480, 220, 130, "#3d6390"], [620, 340, 140, "#35577f"], [770, 260, 120, "#2c4a6e"], [900, 400, 150, "#35577f"]];
      for (const [x, y, w, col] of b) { rect(c, x, y, w, 660 - y, col); for (let yy = y + 20; yy < 640; yy += 44) for (let xx = x + 16; xx < x + w - 20; xx += 34) rect(c, xx, yy, 16, 22, (xx + yy) % 3 ? "#f6d77a" : "#1d3350"); }
    },
  };

  // Bungkus teks ke maks n baris; kecilkan huruf sampai muat.
  function fit(c, text, { font, size, min, width, lines }) {
    for (let s = size; s >= min; s -= 2) {
      c.font = font(s); const out = []; let cur = "";
      for (const w of String(text).split(/\s+/).filter(Boolean)) {
        const t = cur ? cur + " " + w : w;
        if (c.measureText(t).width <= width || !cur) cur = t; else { out.push(cur); cur = w; }
      }
      if (cur) out.push(cur);
      if (out.length <= lines && out.every((l) => c.measureText(l).width <= width)) return { size: s, lines: out };
    }
    c.font = font(min);
    return { size: min, lines: [String(text)] };
  }

  async function draw(canvas, item) {
    await loadFont();
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext("2d"), t = TEMA[item.tema] ? item.tema : "kota", th = TEMA[t];
    const g = c.createLinearGradient(0, 0, 0, PANEL); g.addColorStop(0, th.sky[0]); g.addColorStop(1, th.sky[1]); c.fillStyle = g; c.fillRect(0, 0, W, H);
    SCENE[t](c);
    // tanda samar: kode saham, atau kata pertama nama perusahaan
    const mark = item.ticker || String(item.company || "").replace(/^PT\.?\s+/i, "").split(/\s+/)[0] || "";
    if (mark) { const m = fit(c, mark.toUpperCase(), { font: (s) => `${s}px AntonKartu, Impact, sans-serif`, size: 330, min: 120, width: W - 120, lines: 1 }); c.font = `${m.size}px AntonKartu, Impact, sans-serif`; c.fillStyle = "rgba(255,255,255,.1)"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(m.lines[0], W / 2, 330); }
    // chip kategori
    const chip = [String(item.category || "").toUpperCase(), item.ticker].filter(Boolean).join(" \u00B7 ").slice(0, 40);
    if (chip) { c.font = `bold 34px ${SANS}`; const w = c.measureText(chip).width + 40; rrect(c, 60, 70, w, 54, 12, th.chip); c.fillStyle = "#fff"; c.textAlign = "left"; c.textBaseline = "middle"; c.fillText(chip, 80, 98); }
    // panel bawah
    rect(c, 0, PANEL, W, H - PANEL, "#0b1220");
    c.textAlign = "center"; c.textBaseline = "middle";
    const hl = fit(c, item.judul || "", { font: (s) => `${s}px AntonKartu, Impact, sans-serif`, size: 118, min: 70, width: W - 160, lines: 1 });
    rrect(c, 50, 760, W - 100, 140, 18, "#f2c13a");
    c.font = `${hl.size}px AntonKartu, Impact, sans-serif`; c.fillStyle = "#0b1220"; c.fillText(hl.lines[0], W / 2, 834);
    let y = 958;
    const sub = fit(c, item.sub || "", { font: (s) => `${s}px AntonKartu, Impact, sans-serif`, size: 74, min: 50, width: W - 120, lines: 2 });
    c.font = `${sub.size}px AntonKartu, Impact, sans-serif`; c.fillStyle = "#fff";
    sub.lines.forEach((l, i) => c.fillText(l, W / 2, y + i * sub.size * 1.12));
    y += (sub.lines.length - 0.5) * sub.size * 1.12 + 34;
    const pj = fit(c, item.penjelas || "", { font: (s) => `${s}px ${SANS}`, size: 32, min: 24, width: W - 140, lines: y > 1150 ? 1 : 2 });
    c.font = `${pj.size}px ${SANS}`; c.fillStyle = "#c8d3e6";
    pj.lines.forEach((l, i) => c.fillText(l, W / 2, y + i * pj.size * 1.3));
    c.strokeStyle = "#24324a"; c.lineWidth = 3; c.beginPath(); c.moveTo(60, 1235); c.lineTo(W - 60, 1235); c.stroke();
    c.textAlign = "left"; c.font = `26px ${SANS}`; c.fillStyle = "#8fa3c0"; c.fillText(item.sumber ? `Sumber: ${item.sumber}` : "Sumber: OnivLa", 60, 1285);
    c.textAlign = "right"; c.font = `bold 30px ${SANS}`; c.fillStyle = "#fff"; c.fillText("OnivLa", W - 60, 1285);
    return canvas;
  }

  window.OnivLaKartu = { draw, W, H, toJpeg: (canvas) => canvas.toDataURL("image/jpeg", 0.9) };
})();
