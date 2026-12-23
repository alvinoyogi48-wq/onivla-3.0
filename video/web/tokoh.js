FACE.snore = { eye: ["dash", "dash"], brow: [0, -1], mouth: "o" };
FACE.stubborn = { eye: ["lid", "lid"], brow: [4, -3], mouth: "frown" };
FACE.squint = { eye: ["slit", "slit"], brow: [3, -2], mouth: "dash" };

FACE.malu = { eye: ["happy", "happy"], brow: [-3, 2], mouth: "wave" };
FACE.bingung = { eye: ["dot", "small"], brow: [-4, 3], mouth: "wave" };
FACE.yakin = { eye: ["happy", "happy"], brow: [2, -3], mouth: "smirk" };

// ---------------- OnivLa cast: Indonesian everyday outfits (original designs) + the kit's Roman-era set ----------------
// outfit keys: tunic (shirt), pants, shoes, batik (pattern colour), batikBase, collar (white collar), tie, peci, hijab, hair, cap,
//              beard, moustache, brows, apron, dress, stout, toga, cape, armor, helmet, spear, shield
const INDO = {
  // turis berhijab (pink), celana krem
  turis: { tunic: "#3f8fb0", skin: "#f1c8a0", hijab: "#e46d8c", pants: "#d9c6a0", shoes: "#f2f2f2" },
  // bapak pemandu: peci, kemeja batik cokelat, kumis
  pemandu: { tunic: "#8a4f2a", batik: "#e3b25a", skin: "#c99067", peci: true, hair: "#2a201c", moustache: "#3a2a22", pants: "#2f3440", shoes: "#3a2a22", stout: true },
  // anak SD: kemeja putih, celana merah, topi
  anakSD: { tunic: "#f4f4f0", collar: true, tie: "#c0272d", skin: "#e8b48a", hair: "#1f1714", pants: "#c0272d", shoes: "#202020", kid: true },
  // anak SMP: kemeja putih, celana biru
  anakSMP: { tunic: "#f4f4f0", collar: true, tie: "#2a4c8a", skin: "#d9a57a", hair: "#1f1714", pants: "#2a4c8a", shoes: "#202020" },
  // anak SMA: kemeja putih, rok/celana abu
  anakSMA: { tunic: "#f4f4f0", collar: true, tie: "#6f7480", skin: "#f0c49c", hijab: "#f4f4f0", dress: "#7d828c", shoes: "#202020" },
  // ibu kebaya
  ibu: { tunic: "#d8586a", batik: "#f2d27a", skin: "#e2ad85", hijab: "#7a3b6e", dress: "#5a3a2a", shoes: "#3a2a22" },
  // bapak sarung + koko
  bapak: { tunic: "#f0ede4", collar: true, skin: "#c4895e", peci: true, hair: "#2a201c", dress: "#3d6a4a", batik: "#2a4a35", batikDress: true, shoes: "#3a2a22" },
  // pemuda kaos + jaket ojol-hijau (tanpa logo)
  pemuda: { tunic: "#2f9e5a", skin: "#d39b70", hair: "#1c1512", pants: "#2c3446", shoes: "#eeeeee" },
  // pedagang: kaos oblong + celemek + topi
  pedagang: { tunic: "#f0a040", skin: "#b97f57", cap: "#3c5a8a", apron: "#e8e0cc", pants: "#4a4038", moustache: "#2a1d16" },
  // nenek berkerudung
  // Alvino (karakter OnivLa): rambut hitam acak, ikat kepala merah putih, jaket hitam terbuka, bendera merah-putih di dada, sepatu merah (tanpa topi)
  // dengan garis merah, kaos putih, bendera kecil di dada, celana hitam. Mengikuti lembar karakter resmi.
  alvino: { tunic: "#1d1d24", sleeve: "#1d1d24", skin: "#f2cfa6", hair: "#141418", cap: "#16161b", pants: "#1a1a20", shoes: "#e5322d", alv: true, gaya: "wolf", ikat: true },
  // pekerja tambang: topi proyek kuning/putih + rompi oranye (tanpa logo)
  penambang: { tunic: "#2c4a6e", skin: "#c4895e", cap: "#f2c13a", apron: "#f2862e", pants: "#2c3446", shoes: "#3a2a22" },
  penambang2: { tunic: "#f2862e", skin: "#e2b08a", cap: "#f6f6f2", pants: "#3a3f4a", shoes: "#3a2a22", moustache: "#2a1d16" },
  // petugas layanan (kemeja putih, dasi biru) dan kurir paket (tanpa logo)
  petugas: { tunic: "#f4f4f0", collar: true, tie: "#2f5f8f", skin: "#d9a57a", hair: "#1f1714", pants: "#2c3446", shoes: "#202020" },
  petugas2: { tunic: "#dfe9f4", collar: true, skin: "#f0c49c", hijab: "#2f5f8f", dress: "#2c3446", shoes: "#202020" },
  kurir: { tunic: "#e2473d", skin: "#c4895e", cap: "#f2f2f2", pants: "#2c3446", shoes: "#eeeeee" },
  nenek: { tunic: "#6f8f6a", batik: "#e8d9a8", skin: "#e2b892", hijab: "#ece6da", dress: "#6a4a3a", brows: "#e8e2d8", shoes: "#3a2a22" },
};
// ---------------- Roman-era cast (kept from the kit) ----------------
const STEEL = "#aeb6bf", BRASS = "#d9a845", LEATHER = "#7a4a2a";
export const OUTFITS = {
  legion: { tunic: "#b8322f", cape: "#8f2228", skin: SKIN, helmet: true, armor: true, spear: true, shield: true },
  old: { tunic: "#9c4a3c", cape: "#6e3330", skin: "#f3d6bb", helmet: "old", armor: true, spear: true, shield: false, beard: "#f4f1ea", brows: "#f4f1ea" },
  toga: { tunic: "#f1ead8", skin: "#f5c9a0", toga: "#6b3c8f", hair: "#3b2a20", stout: true },
  civA: { tunic: "#4f7fb8", skin: "#f5c9a0", hair: "#5a3b2a" },
  civB: { tunic: "#d9a441", skin: SKIN, hair: "#2b211c", dress: "#c25a7a" },
  civC: { tunic: "#5d8a3a", skin: "#c99067", hair: "#1e1714", stout: true },
  workA: { tunic: "#8a5d3b", skin: "#f5c9a0", cap: "#c2733a", apron: "#d8c9a6" },
  workB: { tunic: "#3f6a6f", skin: "#ecd0b6", cap: "#5b4a8a", moustache: "#4a3020" },
  ...INDO,
};
// Baju Alvino (alvino:kantor, alvino:pabrik, ...): wajah, rambut, ikat kepala, dan bendera di dada tetap; yang berganti hanya baju, celana, sepatu.
// Dipilih otomatis per klip oleh tools/baju.mjs.
const BAJU = {
  kantor: { tunic: "#2b3a5c", sleeve: "#2b3a5c", pants: "#222d48", shoes: "#1c1c22", sabuk: "#222d48" },
  pabrik: { tunic: "#3f86b8", sleeve: "#3f86b8", pants: "#2f6a96", shoes: "#3a2a22", sabuk: "#25506f" },
  tambang: { tunic: "#f07f24", sleeve: "#2c4a6e", pants: "#2c3a52", shoes: "#5a3b26", sabuk: "#f07f24" },
  proyek: { tunic: "#cfe03a", sleeve: "#e9e7df", pants: "#4a5568", shoes: "#5a3b26", sabuk: "#cfe03a" },
  kedai: { tunic: "#f3efe4", sleeve: "#dcd6c6", pants: "#2c2c34", shoes: "#3a2a22", sabuk: "#5b3a26" },
  batik: { tunic: "#7a3f22", sleeve: "#7a3f22", batik: "#e3b25a", pants: "#23232a", shoes: "#1c1c22", sabuk: "#5e2f18" },
  jadul: { tunic: "#efe2c2", sleeve: "#d8c79f", pants: "#6b4a30", shoes: "#3a2a22", sabuk: "#5a3b26" },
  hoodie: { tunic: "#5b6fd6", sleeve: "#5b6fd6", pants: "#2c3446", shoes: "#eeeeee", sabuk: "#5b6fd6" },
  lab: { tunic: "#f7f8f8", sleeve: "#dfe5e8", pants: "#3d4a5c", shoes: "#eeeeee", sabuk: "#e4eaec" },
  tani: { tunic: "#b8402f", sleeve: "#b8402f", pants: "#4c5a3a", shoes: "#3f5a34", sabuk: "#4a3524" },
  santai: { tunic: "#2fa79b", sleeve: "#2fa79b", pants: "#e2d2ac", shoes: "#a8683a", sabuk: "#2fa79b" },
};
for (const [k, b] of Object.entries(BAJU)) OUTFITS[`alvino:${k}`] = { ...INDO.alvino, ...b, baju: k };
OUTFITS["alvino:jaket"] = INDO.alvino;
// Alvino lama (topi hitam) tetap disimpan.
OUTFITS.alvinoLama = { ...INDO.alvino, gaya: undefined, ikat: undefined, shoes: "#2a2a30" };

/** galea: iron bowl, brass brow band, cheek guards, transverse red crest */
const galea = (p, H, cx, hc, light, thick, ow, old, u) => {
  const crest = old ? "#8d4b3f" : "#d2372f", bowl = old ? "#8f8a7e" : STEEL;
  // crest (behind the bowl top)
  const cy0 = hc - H.b * 0.98;
  const cr = ellPts(cx, cy0, 0.66 * 2 * H.a, 0.42 * 2 * H.b, 180, 360, 0, 40);
  cr.push([cx + 0.66 * 2 * H.a * 0.98, cy0 + 4 * u], [cx - 0.66 * 2 * H.a * 0.98, cy0 + 4 * u]);
  const crP = [...ellPts(cx, cy0 + 2 * u, 0.62 * 2 * H.a, 0.36 * 2 * H.b, 180, 360, 0, 40)];
  p.shadedFill(crP, crest, mul(crest, [0.7, 0.62, 0.7]), light, 0.62 * 2 * H.a, 0.3);
  p.clip(crP, () => { for (let i = -9; i <= 9; i++) p.stroke([[cx + i * 7.4 * u, cy0], [cx + i * 9.4 * u, cy0 - 0.62 * H.b * Math.cos(i / 11)]], 1.4 * u, mul(crest, [0.62, 0.55, 0.62])); });
  if (old) p.clip(crP, () => { for (let i = 0; i < 6; i++) p.ell(cx + (i - 3) * 22 * u, cy0 - 18 * u - (i % 2) * 10 * u, 9 * u, 5 * u, "#6f6a5e", 0); });
  p.inkRing(crP, ow * 0.85, thick);
  p.poly(rrect(cx - 10 * u, cy0 - 6 * u, cx + 10 * u, cy0 + 6 * u, 3 * u), BRASS, 2 * u);
  // bowl: upper head cap
  const bandY = hc - H.b * 0.42;
  const bp = ellPts(cx, bandY, H.a * 1.05, H.b * 0.66, 180, 360, 0, 48);
  p.shadedFill(bp, bowl, mul(bowl, [0.62, 0.64, 0.72]), light, H.a, 0.4);
  p.clip(bp, () => {
    p.stroke(ellPts(cx - 20 * u, bandY - 0.3 * H.b, 0.25 * H.a, 0.18 * H.b, 200, 300, 0, 16), 4 * u, "#ffffff55");
    if (old) for (let i = 0; i < 9; i++) p.ell(cx + Math.sin(i * 2.3) * 0.8 * H.a, bandY - (0.08 + 0.5 * ((i * 0.37) % 1)) * H.b, (3 + (i % 3) * 2) * u, (2 + (i % 2)) * u, "#8a4b22", 0);
  });
  p.inkRing(bp, ow * 0.9, thick);
  p.band([[cx - H.a * 1.04, bandY], [cx + H.a * 1.04, bandY]], old ? "#a88a4a" : BRASS, 7 * u, 1.8 * u, "round");
  for (const s of [-1, 1]) p.dot(cx + s * 0.55 * H.a, bandY, 2.2 * u, "#fff3c4");
};
const cheeks = (p, H, cx, hc, light, ow, old, u) => {
  const bowl = old ? "#8f8a7e" : STEEL;
  for (const s of [-1, 1]) {
    const x0 = cx + s * 0.78 * H.a, x1 = cx + s * 1.07 * H.a, y0 = hc - H.b * 0.42, y1 = hc + H.b * 0.48;
    const pts = [[x0, y0], [x1, y0], [x1 - s * 0.04 * H.a, y1 - 0.1 * H.b], [x0 + s * 0.06 * H.a, y1], [x0 - s * 0.05 * H.a, (y0 + y1) / 2]];
    p.shadedFill(pts, bowl, mul(bowl, [0.62, 0.64, 0.72]), light, 0.2 * H.a, 0.3);
    p.poly(pts, null, ow * 0.8);
    p.dot((x0 + x1) / 2, (y0 + y1) / 2 - 0.05 * H.b, 2.2 * u, BRASS);
  }
};
const cobweb = (p, cx, cy, r, u) => {
  const g = p.g; g.save(); g.globalAlpha = 0.8;
  for (let i = 0; i < 7; i++) { const a = -Math.PI * (0.05 + 0.9 * i / 6); p.stroke([[cx, cy], [cx + Math.cos(a) * r, cy + Math.sin(a) * r]], 1.1 * u, "#f2f2f2"); }
  for (let k = 1; k <= 4; k++) { const rr = r * k / 4.3, pts = []; for (let i = 0; i < 7; i++) { const a = -Math.PI * (0.05 + 0.9 * i / 6); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); } p.stroke(pts, 1 * u, "#f2f2f2"); }
  g.restore();
};

/** Rambut Alvino (acak berlapis) dan ikat kepala merah putih: ciri khasnya sejak Desember 2026. */
const rambutBaru = (p, O, H, cx, hc, light, ow, u, facing) => {
  const a = H.a, b = H.b, P = (l) => l.map(([x, y]) => [cx + x * a, hc + y * b]);
  if (O.gaya === "wolf") { // rambut acak berlapis: siluet disederhanakan dari desain pemilik OnivLa
    const lem = (v, k, n = 9) => { const o = []; for (let i = 1; i < v.length; i++) { const [x0, y0] = v[i - 1], [x1, y1] = v[i], dx = x1 - x0, dy = y1 - y0, s = (i % 2 ? k : -k) , cx0 = (x0 + x1) / 2 + dy * s, cy0 = (y0 + y1) / 2 - dx * s; for (let j = 0; j < n; j++) { const q = j / n; o.push([(1 - q) ** 2 * x0 + 2 * q * (1 - q) * cx0 + q * q * x1, (1 - q) ** 2 * y0 + 2 * q * (1 - q) * cy0 + q * q * y1]); } } o.push(v[v.length - 1]); return o; };
    // lembah, ujung, lembah, ujung ... dari kiri bawah memutar ke kanan bawah
    const luar = lem([[-0.96, 0.02], [-1.1, 0.3], [-1.08, -0.06], [-1.32, 0.02], [-1.12, -0.32], [-1.42, -0.42], [-1.1, -0.7], [-1.3, -0.98], [-0.88, -1.06], [-0.86, -1.4], [-0.42, -1.3], [-0.12, -1.5], [0.12, -1.38], [0.48, -1.68], [0.5, -1.32], [0.98, -1.32], [0.96, -0.98], [1.34, -0.92], [1.12, -0.64], [1.44, -0.4], [1.12, -0.28], [1.32, 0.04], [1.06, -0.04], [1.1, 0.3], [0.96, 0.02]], 0.2);
    const poni = lem([[0.96, 0.02], [0.85, -0.06], [0.8, -0.58], [0.56, -0.44], [0.44, -0.78], [0.08, -0.4], [-0.06, -0.78], [-0.34, -0.46], [-0.5, -0.74], [-0.74, -0.3], [-0.82, -0.56], [-0.87, -0.04], [-0.96, 0.02]], -0.1);
    const h = P([...luar, ...poni]); p.shadedFill(h, "#1b1a20", "#08080b", light, a, 0.35); p.poly(h, null, ow * 0.8);
    for (const l of [[[-0.1, -1.36], [-0.5, -1.16], [-0.72, -0.78]], [[0.1, -1.3], [-0.14, -1.0], [-0.2, -0.7]], [[0.3, -1.34], [0.6, -1.08], [0.7, -0.74]], [[-0.95, -0.72], [-1.0, -0.5], [-0.98, -0.3]], [[1.0, -0.66], [1.02, -0.46], [0.98, -0.28]]]) { const q = P(l); p.stroke(curve(q[0], q[1], q[2]), 3.2 * u, "#44424e"); }
  }
};
const ikatKepala = (p, O, H, cx, hc, u) => {
  const a = H.a, b = H.b, P = (l) => l.map(([x, y]) => [cx + x * a, hc + (y - 0.05) * b]);
  if (O.ikat) { // ikat kepala merah putih melingkar mengikuti dahi, simpul dan dua ujung kain di samping
    const M = "#e02a2a", K = "#ffffff", L = (dy) => Array.from({ length: 25 }, (_, i) => { const x = -1.12 + 2.24 * i / 24; return [x, dy - 0.24 * (1 - (x / 1.12) ** 2)]; });
    p.poly(P([[1.04, -0.5], [1.5, -0.34], [1.62, 0.02], [1.34, -0.1], [1.08, -0.36]]), K, 2.6 * u); p.poly(P([[1.04, -0.62], [1.5, -0.86], [1.78, -0.62], [1.5, -0.5], [1.08, -0.44]]), M, 2.6 * u);
    p.poly(P([...L(-0.78), ...L(-0.38).reverse()]), K, 3 * u); p.poly(P([...L(-0.78), ...L(-0.58).reverse()]), M, 0); p.poly(P([...L(-0.78), ...L(-0.38).reverse()]), null, 3 * u);
    p.ell(cx + 1.12 * a, hc - 0.55 * b, 0.13 * a, 0.17 * b, M, 2.8 * u);
  }
};
/** Garis tepi terang tipis di sekeliling Alvino supaya tetap menonjol di latar gelap dan layar kecil. */
let kanvasTepi = null;
const denganTepi = (p, gambar) => {
  const g = p.g, c = g.canvas, m = g.getTransform(), w = 6 * Math.hypot(m.a, m.b);
  kanvasTepi ??= [document.createElement("canvas"), document.createElement("canvas")];
  for (const k of kanvasTepi) { k.width = c.width; k.height = c.height; }
  const [A, B] = kanvasTepi, ga = A.getContext("2d"), gb = B.getContext("2d");
  ga.setTransform(m); gambar(new p.constructor(ga));
  gb.drawImage(A, 0, 0); gb.globalCompositeOperation = "source-in"; gb.fillStyle = "#fff6df"; gb.fillRect(0, 0, B.width, B.height);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < 20; i++) g.drawImage(B, Math.cos(i * Math.PI / 10) * w, Math.sin(i * Math.PI / 10) * w);
  g.drawImage(A, 0, 0); g.restore();
};
/** front-facing Roman-era character. opts: expr, blink, look, facing, seed, L/R arm poses, tilt, headTilt, bob, nohelmet, light */
export const tokoh = (p, key, opts = {}) => romanFront(p, key, opts);
export const romanFront = (p, key, opts = {}) => {
  const O = typeof key === "string" ? OUTFITS[key] : key;
  if (O.gaya && !opts.tepi) return denganTepi(p, (q) => romanFront(q, O, { ...opts, tepi: true }));
  const lapang = !!O.gaya; // rambut mengembang: tangan di dekat kepala digeser keluar
  const { expr = "neutral", blink = 0, look = 0, facing = 0, seed = 3, L = "hang", R = O.spear ? "spear" : "hang", tilt = 0, headTilt = 0,
    bob = 0, nohelmet = false, light = rad(-120), web = false, step = 0 } = opts;
  const lid = lidOf(blink), skin = O.skin ?? SKIN;
  const H = headBlob(seed, 118, facing), W = 2 * H.a, HH = 2 * H.b, u = W / 100;
  const torsoL = O.stout ? 1.12 : 1.08, legsL = 1.38, sole = 975;
  const torsoBot = sole - legsL * HH - bob * HH, chin = torsoBot - torsoL * HH, hc = chin - H.b, hipY = torsoBot - 0.12 * HH;
  const thick = thickAngle(light), ow = 5 * u, cx = 300;
  const legCol = O.pants ?? mix(O.tunic, INK, 0.62), armCol = O.sleeve ?? mix(O.tunic, INK, O.collar ? 0.12 : 0.5);
  const helmet = !!O.helmet && !nohelmet, old = O.helmet === "old";
  p.rot = null;
  // ---- cape behind everything ----
  if (O.cape) {
    const cp = [[cx - 0.48 * W, chin + 0.08 * HH], [cx + 0.48 * W, chin + 0.08 * HH], [cx + 0.62 * W, sole - 0.55 * HH], [cx + 0.2 * W, sole - 0.45 * HH], [cx - 0.2 * W, sole - 0.5 * HH], [cx - 0.62 * W, sole - 0.55 * HH]];
    p.gradFill(cp, O.cape, mul(O.cape, [0.6, 0.6, 0.7]), light); p.inkRing(cp, ow * 0.8, thick);
  }
  // ---- legs ----
  const dress = !!O.dress;
  for (const side of [-1, 1]) {
    const up = Math.max(0, Math.sin(Math.PI * 2 * (step + (side > 0 ? 0.5 : 0)))) * 30 * (step ? 1 : 0);
    const hx = cx + side * 16 * u, fx = cx + side * 22 * u, fy = sole - 4 * u - up;
    p.stroke(curve([hx, hipY], [(hx + fx) / 2 + side * 2 * u, (hipY + fy) / 2], [fx, fy]), 5.8 * u, legCol);
    const sandal = O.shoes ?? (O.helmet ? LEATHER : "#5a3b2a");
    p.stroke([[fx - side * 3 * u, fy], [fx + side * 13 * u, fy + 0.5 * u]], 7.5 * u + 3, INK);
    p.stroke([[fx - side * 3 * u, fy], [fx + side * 13 * u, fy + 0.5 * u]], 7.5 * u, sandal);
    if (O.helmet) for (let k = 1; k <= 3; k++) p.stroke([[fx - 4 * u, fy - k * 0.07 * HH], [fx + 4 * u, fy - k * 0.07 * HH - 2 * u]], 2 * u, LEATHER);
  }
  // ---- upper body ----
  p.rot = tilt ? [rad(tilt), cx, hipY] : null;
  const T = { a: (0.4 * W) / 1.06 * (O.stout ? 1.12 : 1), b: 0.5 * (torsoBot - (chin - 0.25 * HH)), nTop: 2.2, nBot: 2.6, egg: O.stout ? 0.17 : 0.12, asym: 0.04 * facing, rot: 0, noise: 0.006, seed: seed + 7 };
  const tcx = cx + 3 * u * facing, tcy = torsoBot - T.b, tp = blobPts(tcx, tcy, T);
  const S = (side) => [tcx + side * 0.85 * T.a, chin + 0.12 * HH];
  const arm = (side, pose) => {
    const s = S(side), X = (k) => tcx + side * (T.a * 1.1 + k * u);
    switch (pose) {
      case "spear": return { pts: [s, [X(6), s[1] + 0.42 * HH], [X(10), s[1] + 0.2 * HH]], front: false };
      case "point": return { pts: [s, [X(28), s[1] - 0.02 * HH], [X(62), s[1] - 0.1 * HH]], front: false, finger: true };
      case "up": if (lapang) return { pts: [s, [X(38), s[1] - 0.16 * HH], [X(44), s[1] - 0.78 * HH]], front: false }; return { pts: [s, [X(14), s[1] - 0.3 * HH], [X(22), s[1] - 0.75 * HH]], front: false };
      case "wave": if (lapang) return { pts: [s, [X(36), s[1] - 0.06 * HH], [X(50 + 10 * Math.sin(opts.wv || 0)), s[1] - 0.6 * HH]], front: false }; return { pts: [s, [X(16), s[1] - 0.2 * HH], [X(30 + 10 * Math.sin(opts.wv || 0)), s[1] - 0.62 * HH]], front: false };
      case "hip": return { pts: [s, [X(22), s[1] + 0.3 * HH], [tcx + side * T.a * 0.95, torsoBot - 0.3 * HH]], front: false };
      case "belly": return { pts: [s, [X(8), s[1] + 0.45 * HH], [tcx + side * 0.25 * T.a, torsoBot - 0.35 * HH]], front: true };
      case "temple": return { pts: [s, [X(26), s[1] + 0.05 * HH], [cx + side * (H.a + 16 * u), hc - 0.1 * HH]], front: false, swirl: true };
      case "lift": if (lapang) return { pts: [s, [X(38), s[1] - 0.14 * HH], [X(38), s[1] - 0.8 * HH]], front: false }; return { pts: [s, [X(20), s[1] - 0.25 * HH], [X(4), s[1] - 0.82 * HH]], front: false };
      case "shield": return { pts: [s, [X(4), s[1] + 0.4 * HH], [tcx + side * 0.6 * T.a, torsoBot - 0.1 * HH]], front: true };
      case "cross": return { pts: [s, [X(2), s[1] + 0.38 * HH], [tcx - side * 0.45 * T.a, s[1] + 0.32 * HH]], front: true };
      case "reach": { const lf = (opts.lift || 0) * 0.62 * HH; return { pts: [s, [X(42), s[1] - 0.12 * HH - lf * 0.6], [X(82), s[1] - 0.5 * HH - lf]], front: false }; }
      case "cheek": if (lapang) return { pts: [s, [X(22), s[1] + 0.14 * HH], [cx + side * H.a * 0.74, hc + 0.66 * H.b]], front: false, atas: true }; return { pts: [s, [X(16), s[1] + 0.05 * HH], [cx + side * (H.a + 2 * u), hc + 0.25 * H.b]], front: false };
      case "phone": return { pts: [s, [X(10), s[1] + 0.3 * HH], [tcx + side * 0.25 * T.a, chin + 0.42 * HH]], front: true, phone: true };
      case "selfie": return { pts: [s, [X(30), s[1] - 0.2 * HH], [X(46), s[1] - 0.62 * HH]], front: false, phone: true };
      case "finger": { const wg = opts.wag || 0; return { pts: [s, [X(14), s[1] + 0.1 * HH], [cx + side * (H.a + (lapang ? 34 : 12) * u) + wg * 10 * u, hc + (lapang ? 0.3 : 0.1) * HH]], front: false, fingerUp: true }; }
      case "head": if (lapang) return { pts: [s, [X(34), s[1] - 0.12 * HH], [cx + side * H.a * 0.98, hc + 0.36 * H.b]], front: false, atas: true }; return { pts: [s, [X(26), s[1] - 0.05 * HH], [cx + side * (H.a * 0.6), hc - 0.7 * H.b]], front: false };
      case "thumb": return { pts: [s, [X(20), s[1] + 0.12 * HH], [X(44), s[1] - 0.12 * HH]], front: false, thumb: true };
      default: return { pts: [s, [X(4), s[1] + 0.48 * HH], [X(3), chin + 1.04 * HH]], front: false };
    }
  };
  const arms = [arm(-1, L), arm(1, R)];
  const drawArm = (a) => {
    p.stroke(curve(a.pts[0], a.pts[1], a.pts[2]), 5.2 * u, armCol);
    const [hx, hy] = a.pts[2];
    p.dot(hx, hy, 5.5 * u);
    if (a.finger) { const dx = a.pts[2][0] - a.pts[1][0], dy = a.pts[2][1] - a.pts[1][1], l = Math.hypot(dx, dy); p.stroke([[hx, hy], [hx + dx / l * 14 * u, hy + dy / l * 14 * u]], 2.6 * u); }
    if (a.fingerUp) p.stroke([[hx, hy], [hx + (opts.wag || 0) * 4 * u, hy - 16 * u]], 2.8 * u);
    if (a.phone) { const ph = rrect(hx - 9 * u, hy - 26 * u, hx + 9 * u, hy + 4 * u, 3 * u); p.poly(ph, "#2b2e38", 1.8 * u); p.poly(rrect(hx - 6 * u, hy - 22 * u, hx + 6 * u, hy, 1.5 * u), "#9fd4ff", 0); p.dot(hx, hy, 5.5 * u); }
    if (a.thumb) p.stroke([[hx, hy], [hx + Math.sign(hx - cx) * 6 * u, hy - 12 * u]], 2.6 * u);
  };
  // spear behind
  if (O.spear && R === "spear") {
    const [hx, hy] = arms[1].pts[2], s0 = [hx + 2 * u, sole - 2 * u], s1 = [hx - 3 * u, 70];
    p.band([s0, s1], old ? "#6d5236" : "#8a5a34", 4.2 * u, 1.4 * u, "round");
    const tip = [[s1[0] - 7 * u, s1[1] + 6 * u], [s1[0], s1[1] - 34 * u], [s1[0] + 7 * u, s1[1] + 6 * u], [s1[0], s1[1] + 14 * u]];
    p.poly(tip, old ? "#8b7c6a" : "#c9cfd6", 2 * u);
    if (web) cobweb(p, s1[0] - 2 * u, s1[1] + 60 * u, 70 * u, u);
  }
  for (const a of arms) if (!a.front && !a.atas) drawArm(a);
  // torso
  if (dress) {
    const D = { a: 0.5 * W * 0.98, b: 0.5 * ((sole - 0.35 * HH) - (chin - 0.2 * HH)), nTop: 2.0, nBot: 3.0, egg: 0.35, asym: 0, rot: 0, noise: 0.006, seed: seed + 9 };
    const dp = blobPts(cx, sole - 0.35 * HH - D.b, D);
    p.gradFill(dp, O.dress, mul(O.dress, SH_CLOTH), light);
    if (O.batikDress) p.clip(dp, () => batikFill(p, cx - W, chin, cx + W, sole, O.batik, u, seed));
    else if (O.dress && O.tunic !== O.dress) p.clip(dp, () => { for (let i = -4; i <= 4; i++) p.stroke([[cx + i * 14 * u, torsoBot], [cx + i * 17 * u, sole]], 1.2 * u, mul(O.dress, [0.8, 0.8, 0.85])); });
    p.inkRing(dp, ow, thick);
  }
  // skirt / pteruges below the torso
  if (!dress) {
    const sk = [[tcx - 0.92 * T.a, torsoBot - 0.2 * HH], [tcx + 0.92 * T.a, torsoBot - 0.2 * HH], [tcx + 1.0 * T.a, torsoBot + 0.3 * HH], [tcx - 1.0 * T.a, torsoBot + 0.3 * HH]];
    p.gradFill(sk, O.tunic, mul(O.tunic, SH_CLOTH), light);
    if (O.baju) p.clip(sk, () => { if (O.batik) batikFill(p, tcx - 1.5 * T.a, chin - 0.2 * HH, tcx + 1.5 * T.a, torsoBot + 0.3 * HH, O.batik, u, seed); isiBaju(p, O, tcx, T, chin, torsoBot, HH, u); });
    p.poly(sk, null, ow * 0.8);
    if (O.armor) for (let i = -3; i <= 3; i++) { const x = tcx + i * 0.27 * T.a, st = [[x - 9 * u, torsoBot - 0.05 * HH], [x + 9 * u, torsoBot - 0.05 * HH], [x + 9 * u, torsoBot + 0.22 * HH], [x - 9 * u, torsoBot + 0.22 * HH]]; p.poly(st, old ? "#5e4632" : LEATHER, 1.6 * u); }
  }
  p.gradFill(tp, O.tunic, mul(O.tunic, SH_CLOTH), light);
  if (O.batik && !O.batikDress) p.clip(tp, () => batikFill(p, tcx - 1.5 * T.a, chin - 0.2 * HH, tcx + 1.5 * T.a, torsoBot + 0.3 * HH, O.batik, u, seed));
  if (O.collar) p.clip(tp, () => {
    for (let i = -1; i <= 1; i++) p.dot(tcx, chin + (0.28 + i * 0.2) * HH, 1.8 * u, "#c9c9c4");
    p.stroke([[tcx, chin + 0.05 * HH], [tcx, torsoBot - 0.2 * HH]], 1.4 * u, "#c9c9c4");
    if (O.tie) p.poly([[tcx - 4 * u, chin + 0.08 * HH], [tcx + 4 * u, chin + 0.08 * HH], [tcx + 6 * u, chin + 0.42 * HH], [tcx, chin + 0.5 * HH], [tcx - 6 * u, chin + 0.42 * HH]], O.tie, 1.4 * u);
    p.poly([[tcx - 18 * u, chin - 0.02 * HH], [tcx, chin + 0.12 * HH], [tcx - 2 * u, chin + 0.02 * HH]], "#ffffff", 1.4 * u);
    p.poly([[tcx + 18 * u, chin - 0.02 * HH], [tcx, chin + 0.12 * HH], [tcx + 2 * u, chin + 0.02 * HH]], "#ffffff", 1.4 * u);
  });
  p.clip(tp, () => {
    if (O.armor) {
      const top = chin - 0.1 * HH, bot = torsoBot - 0.25 * HH, n = 5;
      for (let i = 0; i < n; i++) {
        const y0 = top + (bot - top) * i / n, y1 = top + (bot - top) * (i + 1) / n;
        const c = old ? (i % 2 ? "#8d8679" : "#9a9384") : (i % 2 ? "#a7b0ba" : "#bcc4cc");
        p.poly([[tcx - 1.5 * T.a, y0], [tcx + 1.5 * T.a, y0 + 3 * u], [tcx + 1.5 * T.a, y1 + 3 * u], [tcx - 1.5 * T.a, y1]], c, 1.8 * u);
      }
      p.band([[tcx - 1.4 * T.a, torsoBot - 0.2 * HH], [tcx + 1.4 * T.a, torsoBot - 0.2 * HH]], LEATHER, 0.08 * HH, 1.5 * u);
      for (let i = -2; i <= 2; i++) p.dot(tcx + i * 0.3 * T.a, torsoBot - 0.2 * HH, 2.4 * u, BRASS);
      if (old) for (let i = 0; i < 5; i++) p.ell(tcx + Math.sin(i * 1.7) * 0.7 * T.a, top + (bot - top) * ((i * 0.31) % 1), 6 * u, 3 * u, "#8a4b22", 0);
    } else {
      p.band([[tcx - 1.4 * T.a, torsoBot - 0.24 * HH], [tcx + 1.4 * T.a, torsoBot - 0.24 * HH]], O.sabuk ? O.sabuk : O.apron ? "#5a3b2a" : O.alv ? "#2c2c34" : "#e2c27a", 0.05 * HH, 1.2 * u);
      if (O.toga) p.band([[tcx - 1.0 * T.a, chin - 0.1 * HH], [tcx + 1.1 * T.a, torsoBot - 0.1 * HH]], O.toga, 0.16 * HH, 1.6 * u);
      if (O.apron) p.poly([[tcx - 0.55 * T.a, torsoBot - 0.2 * HH], [tcx + 0.55 * T.a, torsoBot - 0.2 * HH], [tcx + 0.6 * T.a, torsoBot + 0.2 * HH], [tcx - 0.6 * T.a, torsoBot + 0.2 * HH]], O.apron, 1.6 * u);
      p.stroke([[tcx - 0.2 * T.a, chin + 0.02 * HH], [tcx, chin + 0.16 * HH], [tcx + 0.2 * T.a, chin + 0.02 * HH]], 2 * u);
    }
  });
  if (O.baju) p.clip(tp, () => { isiBaju(p, O, tcx, T, chin, torsoBot, HH, u); benderaDada(p, tcx + 0.55 * T.a, chin + 0.3 * HH, u); });
  else if (O.alv) p.clip(tp, () => { // open jacket: white tee, red stripe on the left placket, flag patch on the chest
    p.poly([[tcx - 0.3 * T.a, chin - 0.05 * HH], [tcx + 0.3 * T.a, chin - 0.05 * HH], [tcx + 0.24 * T.a, torsoBot + 0.1 * HH], [tcx - 0.24 * T.a, torsoBot + 0.1 * HH]], "#f2f2f0", 1.4 * u);
    p.stroke([[tcx - 0.36 * T.a, chin + 0.02 * HH], [tcx - 0.34 * T.a, torsoBot]], 3.2 * u, "#d62828");
    const fx = tcx + 0.55 * T.a, fy = chin + 0.3 * HH;
    p.poly([[fx - 7 * u, fy - 4.5 * u], [fx + 7 * u, fy - 4.5 * u], [fx + 7 * u, fy], [fx - 7 * u, fy]], "#d62828", 0.8 * u);
    p.poly([[fx - 7 * u, fy], [fx + 7 * u, fy], [fx + 7 * u, fy + 4.5 * u], [fx - 7 * u, fy + 4.5 * u]], "#ffffff", 0.8 * u);
  });
  p.inkRing(tp, ow, thick);
  if (O.armor) for (const s of [-1, 1]) { // shoulder plates
    const sp = ellPts(tcx + s * 0.72 * T.a, chin + 0.1 * HH, 0.42 * T.a, 0.13 * HH, 180, 360, s * 8, 20);
    p.poly(sp, old ? "#9a9384" : "#c5ccd3", 1.8 * u);
  }
  if (O.hijab) { // drape over the shoulders and chest
    const dr = blobPts(cx, chin + 0.16 * HH, { a: 0.52 * W, b: 0.3 * HH, nTop: 2.4, nBot: 1.7, egg: -0.25, asym: 0, rot: 0, noise: 0.01, seed: seed + 5 });
    p.shadedFill(dr, O.hijab, mul(O.hijab, SH_CLOTH), light, 0.5 * W, 0.3);
    p.clip(dr, () => { for (const s_ of [-1, 1]) p.stroke(curve([cx + s_ * 0.08 * W, chin], [cx + s_ * 0.2 * W, chin + 0.2 * HH], [cx + s_ * 0.1 * W, chin + 0.42 * HH]), 1.4 * u, mul(O.hijab, [0.75, 0.75, 0.8])); });
    p.inkRing(dr, ow * 0.85, thick);
  }
  for (const a of arms) if (a.front) drawArm(a);
  // shield in front, held by the left hand
  if (O.shield && L === "shield") {
    const sx = tcx - 0.55 * T.a, sy = torsoBot + 0.05 * HH, sw = 0.36 * W, sh = 0.78 * HH;
    const sp = rrect(sx - sw, sy - sh, sx + sw, sy + sh, 8 * u);
    p.gradFill(sp, "#c0302c", "#7d1d22", light);
    p.clip(sp, () => {
      p.band([[sx - sw, sy], [sx + sw, sy]], BRASS, 6 * u, 1.2 * u);
      p.band([[sx, sy - sh], [sx, sy + sh]], BRASS, 6 * u, 1.2 * u);
      for (const s of [-1, 1]) { p.stroke([[sx + s * 12 * u, sy - 14 * u], [sx + s * 34 * u, sy - 46 * u], [sx + s * 22 * u, sy - 44 * u], [sx + s * 46 * u, sy - 74 * u]], 3.5 * u, BRASS); p.stroke([[sx + s * 12 * u, sy + 14 * u], [sx + s * 34 * u, sy + 46 * u], [sx + s * 22 * u, sy + 44 * u], [sx + s * 46 * u, sy + 74 * u]], 3.5 * u, BRASS); }
      p.stroke(ellPts(sx - sw * 0.5, sy - sh * 0.7, sw * 0.3, sh * 0.1, 200, 320, 0, 10), 3 * u, "#ffffff44");
    });
    p.ell(sx, sy, 13 * u, 13 * u, "#e6c068", 2.2 * u);
    p.inkRing(sp, ow, thick);
  }
  // ---- head ----
  const [cpx, cpy] = rotAbout([cx, chin], rad(tilt), [cx, hipY]);
  const Ah = tilt + headTilt;
  p.rot = Ah ? [rad(Ah), cx, chin, cpx - cx, cpy - chin] : null;
  if (helmet) galea(p, H, cx, hc, light, thick, ow, old, u);
  const hp = blobPts(cx, hc, H);
  if (O.hair && !helmet && !O.hijab) { const hb = blobPts(cx, hc - 0.03 * HH, { ...H, a: H.a * 1.04, b: H.b * 1.05 }); p.poly(hb, O.hair, 0); }
  p.shadedFill(hp, skin, mul(skin, SH_SKIN), light, H.a);
  p.inkRing(hp, ow, thick);
  if (helmet) {
    const bandY = hc - H.b * 0.42, bp = ellPts(cx, bandY, H.a * 1.05, H.b * 0.66, 180, 360, 0, 48);
    p.shadedFill(bp, old ? "#8f8a7e" : STEEL, mul(old ? "#8f8a7e" : STEEL, [0.62, 0.64, 0.72]), light, H.a, 0.4);
    p.clip(bp, () => { p.stroke(ellPts(cx - 20 * u, bandY - 0.3 * H.b, 0.25 * H.a, 0.18 * H.b, 200, 300, 0, 16), 5 * u, "#ffffff66");
      if (old) for (let i = 0; i < 9; i++) p.ell(cx + Math.sin(i * 2.3) * 0.8 * H.a, bandY - (0.08 + 0.5 * ((i * 0.37) % 1)) * H.b, (4 + (i % 3) * 2) * u, (2.5 + (i % 2)) * u, "#8a4b22", 0); });
    p.poly(bp, null, ow * 0.9);
    p.band([[cx - H.a * 1.05, bandY], [cx + H.a * 1.05, bandY]], old ? "#a88a4a" : BRASS, 7 * u, 1.8 * u, "round");
    p.poly(rrect(cx - 4 * u, bandY - 0.55 * H.b, cx + 4 * u, bandY - 3 * u, 2 * u), old ? "#a88a4a" : BRASS, 1.5 * u);
    cheeks(p, H, cx, hc, light, ow, old, u);
  } else if (O.cap && !O.alv) hatOn(p, { hat: "cap", cap: O.cap, jacket: O.tunic }, hp, H, cx, hc, light, seed, facing, false);
  if (O.gaya) rambutBaru(p, O, H, cx, hc, light, ow, u, facing);
  else if (O.alv) { // black cap (dome + short brim) with red/white patch, spiky fringe peeking out to the brows
    const by = hc - 0.36 * H.b;
    const sp = [[cx - 1.06 * H.a, by + 0.62 * H.b]];
    for (let i = 0; i <= 9; i++) { const x = cx - 1.0 * H.a + i * 0.222 * H.a; sp.push([x, by + 0.05 * H.b], [x + 0.11 * H.a, by + (0.3 + 0.1 * ((i * 5) % 3)) * H.b]); }
    sp.push([cx + 1.06 * H.a, by + 0.62 * H.b], [cx + 1.06 * H.a, by - 0.1 * H.b], [cx - 1.06 * H.a, by - 0.1 * H.b]);
    p.poly(sp, O.hair, 1.6 * u);
    const TA = 0, rr = (pts) => pts.map(([x, y]) => [cx + (x - cx) * Math.cos(TA) - (y - by) * Math.sin(TA), by + (x - cx) * Math.sin(TA) + (y - by) * Math.cos(TA)]); // cap tilted
    const dome = rr(ellPts(cx, by, 1.1 * H.a, 0.98 * H.b, 180, 360, 0, 40));
    p.shadedFill(dome, O.cap, "#050507", light, H.a, 0.4);
    p.clip(dome, () => p.stroke(rr(ellPts(cx - 0.35 * H.a, by - 0.55 * H.b, 0.3 * H.a, 0.2 * H.b, 200, 300, 0, 12)), 4 * u, "#ffffff30"));
    p.poly(dome, null, ow * 0.9);
    p.poly(rr(ellPts(cx + 6 * u * facing, by + 0.02 * H.b, 0.98 * H.a, 0.17 * H.b, 0, 360, 0, 36)), "#25252d", 1.8 * u);
    const px = cx + 0.4 * H.a + 3 * u * facing, py = by - 0.5 * H.b;
    p.poly(rr([[px - 10 * u, py - 5.5 * u], [px + 10 * u, py - 5.5 * u], [px + 10 * u, py], [px - 10 * u, py]]), "#d62828", 0.9 * u);
    p.poly(rr([[px - 10 * u, py], [px + 10 * u, py], [px + 10 * u, py + 5.5 * u], [px - 10 * u, py + 5.5 * u]]), "#ffffff", 0.9 * u);
  }
  else if (O.hair && !O.hijab) hatOn(p, { hat: "hair", hair: O.hair, jacket: O.tunic }, hp, H, cx, hc, light, seed, facing, false);
  if (O.hijab) hijabOn(p, O.hijab, H, cx, hc, light, thick, ow, u, facing, seed);
  if (O.peci) peciOn(p, H, cx, hc, light, ow, u);
  else if (O.helmet && nohelmet) { // bald old head with white side tufts
    for (const s of [-1, 1]) p.ell(cx + s * 0.9 * H.a, hc - 0.1 * H.b, 0.22 * H.a, 0.3 * H.b, "#f4f1ea", 3 * u);
  }
  if (O.beard) {
    const bd = blobPts(cx + 6 * u * facing, hc + 0.85 * H.b, { a: 0.62 * H.a, b: 0.75 * H.b, nTop: 2.4, nBot: 1.6, egg: -0.35, asym: 0, rot: 0, noise: 0.02, seed: seed + 4 });
    p.shadedFill(bd, O.beard, mul(O.beard, [0.86, 0.86, 0.92]), light, 0.6 * H.a, 0.3);
    p.clip(bd, () => { for (let i = -3; i <= 3; i++) p.stroke([[cx + i * 9 * u, hc + 0.45 * H.b], [cx + i * 7 * u, hc + 1.35 * H.b]], 1.2 * u, "#c9c4bb"); });
    p.inkRing(bd, ow * 0.8, thick);
  }
  if (O.gaya) for (const s of [-1, 1]) p.ell(cx + 7 * u * facing + s * 30 * u, hc + 15 * u, 7.5 * u, 4.2 * u, "#f0837a77", 0); // pipi merona
  faceFront(p, cx, hc + (O.gaya ? 2 * u : 0), O.gaya ? W * 1.2 : W, expr, facing, look, lid, helmet, skin, O.beard ? O.beard : O.moustache, !!O.stout);
  if (O.brows) for (const s of [-1, 1]) p.ell(cx + 7 * u * facing + s * 14 * u, hc - 20 * u, 11 * u, 5 * u, O.brows, 2 * u);
  if (O.beard) { // re-draw the mouth over the beard for open mouths
    if (expr === "shock" || expr === "snore") p.ell(cx + 8 * u * facing, hc + 22 * u, 6 * u, 7 * u, "#5a1e28", 2 * u);
  }
  if (O.gaya && !lid) { const F = FACE[expr] || FACE.neutral, v = 1.2 * u; for (const s of [-1, 1]) if (F.eye[(facing ? s === facing : s > 0) ? 1 : 0] === "dot") p.ell(cx + 7 * v * facing + s * 13 * v + look * 3 * v + 1.2 * v, hc + 2 * u - 2 * v, 1.4 * v, 1.9 * v, "#ffffff", 0); } // kilau mata
  if (O.ikat) ikatKepala(p, O, H, cx, hc, u); // setelah wajah, supaya alis kaget tidak menimpa kain
  p.rot = null;
  for (const a of arms) if (a.atas) drawArm(a);
  if (arms.some((a) => a.swirl)) { // cuckoo swirl next to the temple
    const a = arms.find((x) => x.swirl), [hx, hy] = a.pts[2], ph = opts.swirl || 0, pts = [];
    for (let i = 0; i < 40; i++) { const t = i / 40 * Math.PI * 4 + ph, r = (4 + i * 0.7) * u; pts.push([hx + Math.cos(t) * r, hy - 40 * u + Math.sin(t) * r]); }
    p.stroke(pts, 3 * u, "#ffffff"); p.stroke(pts, 1.4 * u, INK);
  }
};

const benderaDada = (p, x, y, u) => { p.poly([[x - 7 * u, y - 4.5 * u], [x + 7 * u, y - 4.5 * u], [x + 7 * u, y], [x - 7 * u, y]], "#d62828", 0.8 * u); p.poly([[x - 7 * u, y], [x + 7 * u, y], [x + 7 * u, y + 4.5 * u], [x - 7 * u, y + 4.5 * u]], "#ffffff", 0.8 * u); };
/** Rincian baju Alvino di depan badan. x: -1..1 = lebar badan, y: 0 = dagu, 1 = bawah badan (digambar juga di ujung bawah baju). */
const isiBaju = (p, O, cx, T, chin, bot, HH, u) => {
  const X = (x) => cx + x * T.a, Y = (y) => chin + y * (bot - chin), P = (l) => l.map(([x, y]) => [X(x), Y(y)]);
  const bid = (l, c, w = 1.4) => p.poly(P(l), c, w * u), grs = (l, w, c) => p.stroke(P(l), w * u, c);
  const kancing = (ys, c, x = 0) => ys.forEach((y) => p.dot(X(x), Y(y), 1.9 * u, c));
  const kerah = (c) => { for (const s of [-1, 1]) bid([[s * 0.42, -0.02], [0, 0.15], [s * 0.06, 0.02]], c); };
  const dalam = (c, a = 0.3, b = 0.24) => bid([[-a, -0.05], [a, -0.05], [b, 1.4], [-b, 1.4]], c);
  const pantul = (ys) => { for (const y of ys) { bid([[-1.5, y], [1.5, y], [1.5, y + 0.1], [-1.5, y + 0.1]], "#f4f6ee", 1); grs([[-1.5, y + 0.05], [1.5, y + 0.05]], 1.6, "#b9c0b4"); } };
  switch (O.baju) {
    case "kantor": // jas biru tua, kemeja putih, dasi merah
      bid([[-0.36, -0.05], [0.36, -0.05], [0, 0.72]], "#fbfbf8"); bid([[-0.09, 0.1], [0.09, 0.1], [0.12, 0.5], [0, 0.66], [-0.12, 0.5]], "#c9302c");
      for (const s of [-1, 1]) bid([[s * 0.36, -0.05], [s * 0.6, 0.12], [s * 0.42, 0.24], [0, 0.72]], "#3a4c76"); grs([[0, 0.72], [0, 1.4]], 1.6, "#141c30"); kancing([0.82, 0.96], "#e0c070", 0.09); break;
    case "pabrik": // baju kerja terusan: ritsleting, saku, garis pantul
      kerah("#5aa0d0"); grs([[0, 0.12], [0, 1.4]], 2, "#1d4a69"); bid([[-0.78, 0.26], [-0.3, 0.26], [-0.3, 0.5], [-0.78, 0.5]], "#4c94c6"); grs([[-0.78, 0.33], [-0.3, 0.33]], 1.2, "#1d4a69"); pantul([0.6]); break;
    case "tambang": case "proyek": // rompi terbuka di atas kaos + garis pantul
      for (const y of [0.42, 0.62]) pantul([y]); dalam(O.baju === "tambang" ? "#2c4a6e" : "#f7f5ee", 0.3, 0.2); for (const s of [-1, 1]) grs([[s * 0.3, -0.05], [s * 0.2, 1.4]], 2, "#3a3420"); break;
    case "kedai": // kemeja putih + celemek cokelat
      kerah("#ffffff"); kancing([0.2], "#b8b09c"); for (const s of [-1, 1]) grs([[s * 0.5, -0.05], [s * 0.42, 0.34]], 3.4, "#6f4528");
      bid([[-0.52, 0.32], [0.52, 0.32], [0.74, 0.62], [0.74, 1.6], [-0.74, 1.6], [-0.74, 0.62]], "#8a5733", 1.8); bid([[-0.34, 0.74], [0.34, 0.74], [0.3, 0.98], [-0.3, 0.98]], "#7a4a2a"); break;
    case "batik": kerah("#8f4d2b"); grs([[0, 0.14], [0, 1.4]], 1.6, "#3a1c0e"); kancing([0.3, 0.52, 0.74, 0.96], "#f2d79a"); break;
    case "jadul": // kemeja krem + bretel
      kerah("#fbf1d8"); grs([[0, 0.14], [0, 0.8]], 1.2, "#b39f74"); kancing([0.28, 0.46, 0.64], "#8a6a44"); for (const s of [-1, 1]) grs([[s * 0.52, -0.1], [s * 0.46, 0.82]], 4, "#6b4a30"); bid([[-1.6, 0.86], [1.6, 0.86], [1.6, 1.6], [-1.6, 1.6]], "#6b4a30"); break;
    case "hoodie": // tudung, tali, saku depan
      p.ell(X(0), Y(0.04), 0.62 * T.a, 0.17 * (bot - chin), "#4657b8", 1.8 * u); for (const s of [-1, 1]) { grs([[s * 0.16, 0.16], [s * 0.2, 0.44]], 1.8, "#f2f2f2"); } bid([[-0.42, 0.62], [0.42, 0.62], [0.62, 0.92], [-0.62, 0.92]], "#4f62c8", 1.6); break;
    case "lab": // jas putih terbuka, kemeja biru muda, pena di saku
      dalam("#9cc7e2", 0.3, 0.16); for (const s of [-1, 1]) bid([[s * 0.3, -0.05], [s * 0.56, 0.14], [s * 0.4, 0.22], [s * 0.24, 0.5]], "#ffffff"); bid([[-0.8, 0.32], [-0.4, 0.32], [-0.4, 0.52], [-0.8, 0.52]], "#eef2f3"); grs([[-0.66, 0.24], [-0.66, 0.42]], 2.2, "#2f5f8f"); break;
    case "tani": // kemeja kotak-kotak
      for (let i = -3; i <= 3; i++) grs([[i * 0.34, -0.1], [i * 0.34, 1.5]], 3.4, "#7d2319"); for (let i = 0; i < 8; i++) grs([[-1.5, 0.04 + i * 0.17], [1.5, 0.04 + i * 0.17]], 2.6, i % 2 ? "#7d2319" : "#e9c27a"); kerah("#c9523f"); kancing([0.3, 0.52, 0.74], "#f2e2bc"); break;
    case "santai": // kemeja pantai bermotif bunga
      for (const [x, y, c] of [[-0.62, 0.18, "#ffd35a"], [-0.3, 0.44, "#fff4e0"], [0.62, 0.56, "#ffd35a"], [-0.7, 0.68, "#ff8a6a"], [0.24, 0.8, "#ff8a6a"], [-0.24, 0.96, "#ffd35a"], [0.72, 0.94, "#fff4e0"]]) { for (let k = 0; k < 5; k++) p.dot(X(x) + Math.cos(k * 1.257) * 5 * u, Y(y) + Math.sin(k * 1.257) * 5 * u, 3.4 * u, c); p.dot(X(x), Y(y), 2.4 * u, "#b5542f"); }
      bid([[-0.24, -0.05], [0.24, -0.05], [0, 0.24]], "#f7f5ee"); kerah("#46c0b3"); break;
  }
};

/** batik pattern (kawung-like circles + parang diagonals) inside a clip */
const batikFill = (p, x0, y0, x1, y1, col, u, seed) => {
  const st = 26 * u;
  for (let y = y0, r = 0; y < y1; y += st, r++) for (let x = x0 + (r % 2) * st / 2; x < x1; x += st) {
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; p.ell(x + Math.cos(a) * 6 * u, y + Math.sin(a) * 6 * u, 4.5 * u, 2.6 * u, col, 0, 0, 360, k * 90 + 45); }
    p.dot(x, y, 1.6 * u, mul(col, [0.55, 0.45, 0.4]));
  }
  for (let i = -8; i < 12; i++) p.stroke([[x0 + i * 3 * st, y0], [x0 + i * 3 * st + (y1 - y0) * 0.8, y1]], 2.2 * u, mul(col, [0.75, 0.65, 0.55]));
};
/** hijab: frame around the face (even-odd ring), drawn after the head skin and before the face */
const hijabOn = (p, col, H, cx, hc, light, thick, ow, u, facing, seed) => {
  const out = blobPts(cx, hc + 6 * u, { ...H, a: H.a * 1.16, b: H.b * 1.2, egg: 0.02, seed: seed + 11 });
  const ocx = cx + 6 * u * facing, inn = ellPts(ocx, hc + 5 * u, 38 * u, 37 * u, 0, 360, 0, 48);
  const g = p.g; g.beginPath();
  out.forEach(([x, y], i) => { const [X, Y] = p.P(x, y); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath();
  inn.slice().reverse().forEach(([x, y], i) => { const [X, Y] = p.P(x, y); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath();
  g.fillStyle = col; g.fill("evenodd");
  p.clip(out, () => { p.stroke(ellPts(cx - 22 * u, hc - 0.55 * H.b, 0.35 * H.a, 0.3 * H.b, 200, 300, 0, 16), 4 * u, "#ffffff55");
    p.stroke(ellPts(ocx, hc + 5 * u, 44 * u, 43 * u, 20, 160, 0, 24), 3 * u, mul(col, [0.7, 0.7, 0.78])); });
  p.inkRing(out, ow, thick); p.stroke([...inn, inn[0]], 2.2 * u, mul(col, [0.45, 0.42, 0.5]));
};
/** peci (black velvet cap) */
const peciOn = (p, H, cx, hc, light, ow, u) => {
  const yb = hc - H.b * 0.5, yt = hc - H.b * 1.12, wb = H.a * 0.98, wt = H.a * 0.9;
  const pts = [[cx - wb, yb], [cx - wt, yt + 6 * u], [cx - wt + 6 * u, yt], [cx + wt - 6 * u, yt], [cx + wt, yt + 6 * u], [cx + wb, yb], [cx, yb + 4 * u]];
  p.shadedFill(pts, "#26232b", "#121016", light, wb, 0.4);
  p.stroke([[cx - wt + 10 * u, yt + 10 * u], [cx - wt + 30 * u, yt + 8 * u]], 3 * u, "#ffffff33");
  p.poly(pts, null, ow);
};

/** loose helmet prop card (lifted off the old soldier) */
export const helmetCard = (p) => {
  const H = headBlob(3, 118, 0), u = 2 * H.a / 100, hc = 560, light = rad(-120), thick = thickAngle(light), ow = 5 * u;
  galea(p, H, 300, hc, light, thick, ow, true, u);
  const bandY = hc - H.b * 0.42, bp = ellPts(300, bandY, H.a * 1.05, H.b * 0.66, 180, 360, 0, 48);
  // dark inside visible from below
  p.ell(300, bandY, H.a * 1.05, 0.12 * H.b, "#2a221e", 0);
  p.shadedFill(bp, "#8f8a7e", mul("#8f8a7e", [0.62, 0.64, 0.72]), light, H.a, 0.4);
  p.clip(bp, () => { for (let i = 0; i < 9; i++) p.ell(300 + Math.sin(i * 2.3) * 0.8 * H.a, bandY - (0.08 + 0.5 * ((i * 0.37) % 1)) * H.b, (4 + (i % 3) * 2) * u, (2.5 + (i % 2)) * u, "#8a4b22", 0); });
  p.poly(bp, null, ow * 0.9);
  p.band([[300 - H.a * 1.05, bandY], [300 + H.a * 1.05, bandY]], "#a88a4a", 7 * u, 1.8 * u, "round");
  cheeks(p, H, 300, hc, light, ow, true, u);
};

/** ZZZ for the sleeping guard */
export const fxZ = (p, t) => {
  const g = p.g; g.save(); g.font = "900 120px Arial Black, Arial"; g.lineJoin = "round";
  for (let i = 0; i < 3; i++) {
    const k = (t + i / 3) % 1, x = 220 + i * 70 + Math.sin(k * 6) * 20, y = 700 - k * 500, s = 0.5 + k * 0.7;
    g.save(); g.translate(x, y); g.scale(s, s); g.globalAlpha = Math.min(1, (1 - k) * 2.5);
    g.lineWidth = 16; g.strokeStyle = INK; g.strokeText("Z", 0, 0); g.fillStyle = "#ffffff"; g.fillText("Z", 0, 0); g.restore();
  }
  g.restore();
};
/** falling leaf */
export const fxLeaf = (p, col) => { p.poly([[300, 380], [420, 470], [300, 620], [180, 470]], col, 14); p.stroke([[300, 400], [300, 600]], 8); };
/** dust cloud puff (k 0..1 growth) */
export const fxDust = (p, k, col = "#e8dcc4") => {
  const g = p.g; g.save(); g.globalAlpha = Math.max(0, 1 - k * k);
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, r = 90 + 150 * k; p.ell(300 + Math.cos(a) * r, 520 + Math.sin(a) * r * 0.6, 120 + 60 * k, 100 + 50 * k, col, 12); }
  p.ell(300, 520, 170 + 110 * k, 140 + 80 * k, col, 0);
  g.restore();
};
export const fxDrip = (p) => p.ell(300, 500, 40, 64, "#9fd4ff", 10);
export const fxWood = (p, seed) => { p.poly([[200, 420], [400, 400], [420, 560], [230, 600]], "#5b3d22", 14); p.stroke([[240, 450], [380, 440]], 6, "#3a2614"); p.ell(330, 520, 26, 18, "#4d7a32", 0); };

export const headCenter = (seed = 3) => { const H = headBlob(seed, 118, 0), HH = 2 * H.b; return 975 - 1.38 * HH - 1.08 * HH - H.b; };
