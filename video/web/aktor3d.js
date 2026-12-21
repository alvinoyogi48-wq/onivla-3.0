// Tokoh 3D OnivLa: badan, lengan, kaki, kepala, rambut/topi/kerudung dibangun dari bentuk 3D (bukan kartu gambar).
// Warna dan pakaian diambil dari OUTFITS (tokoh.js) sehingga setiap tokoh tetap dikenali; Alvino mengikuti lembar karakternya:
// topi hitam bertempel merah-putih, rambut hitam berponi, jaket hitam terbuka bergaris merah, kaos putih, bendera kecil di dada.
// Wajah (mata, alis, mulut, pipi) digambar pada tempelan melengkung di depan kepala, ikut berputar bersama kepala.
// Bawaan: tokoh tetap kartu 2D (pilihan pemilik OnivLa); hanya letupan yang 3D. ?tokoh3d=1 menyalakan tokoh 3D.
// API: makeActors3D(ctx) -> { draw(list, cam, f) }: menggambar tokoh (a.who ada di OUTFITS), mengembalikan sisanya (efek) untuk kartu.

const D2R = Math.PI / 180;
// sudut lengan [angkat ke samping, ke depan, tekuk siku] dalam radian; lengan kanan (kiri dicerminkan)
const ARM = {
  down: [0.14, 0.05, 0.12], hang: [0.14, 0.05, 0.12], hip: [0.75, -0.15, 1.75], point: [1.32, 0.62, 0.06], head: [2.35, 0.55, 2.2],
  wave: [2.45, 0.15, 0.55], up: [2.75, 0.25, 0.12], phone: [0.25, 1.15, 2.15], thumb: [0.3, 1.05, 1.55], reach: [1.0, 1.25, 0.1],
  lift: [0.45, 1.45, 0.9], belly: [0.35, 0.55, 1.55],
};

export function makeActors3D({ THREE, scene, toon, OUTFITS, NOINK, chars = false }) {
  const mats = new Map();
  const mat = (c) => { if (!mats.has(c)) mats.set(c, toon({ color: c })); return mats.get(c); };
  const G = {
    sph: new THREE.SphereGeometry(1, 28, 20), cyl: new THREE.CylinderGeometry(1, 1, 1, 20), cap: new THREE.CapsuleGeometry(1, 1, 6, 16),
    box: new THREE.BoxGeometry(1, 1, 1), cone: new THREE.CylinderGeometry(0.62, 1, 1, 24, 1, true),
    dome: new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    // tempelan wajah: potongan bola di depan kepala (lebar ±62°, tinggi ±48°)
    face: new THREE.SphereGeometry(1.012, 24, 18, Math.PI / 2 - 62 * D2R, 124 * D2R, Math.PI / 2 - 48 * D2R, 96 * D2R),
    // kerudung: bola dengan bukaan di depan untuk wajah
    hijab: new THREE.SphereGeometry(1, 28, 20, Math.PI / 2 + 50 * D2R, Math.PI * 2 - 100 * D2R, 0, Math.PI * 0.86),
  };
  G.cyl.translate(0, -0.5, 0); // silinder tumbuh ke bawah dari titik sendi
  const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, 'rgba(20,14,30,0.55)'); r.addColorStop(1, 'rgba(20,14,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); return t; })();

  // ---------- wajah: kanvas per ekspresi (disimpan) ----------
  const faceCache = new Map();
  const faceTex = (expr, blink, look, O) => {
    const key = `${expr}|${blink}|${Math.round((look || 0) * 4)}|${O.skin}|${O.brows || O.hair || ''}|${O.moustache || ''}`;
    if (faceCache.has(key)) return faceCache.get(key);
    const W = 512, H = 400, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const ink = '#241726', lx = (look || 0) * 10, ey = 178, ex = 92;
    g.lineCap = g.lineJoin = 'round';
    // pipi
    g.fillStyle = 'rgba(236,120,110,0.33)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(W / 2 + s * 128, 238, 40, 22, 0, 0, Math.PI * 2); g.fill(); }
    // mata
    const happy = expr === 'laugh' || expr === 'grin' && blink, shut = blink >= 1;
    for (const s of [-1, 1]) {
      const x = W / 2 + s * ex + lx;
      if (shut || happy || expr === 'malu') { g.strokeStyle = ink; g.lineWidth = 11; g.beginPath(); g.arc(x, ey + 10, 26, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); continue; }
      const big = expr === 'shock' ? 1.3 : expr === 'squint' ? 0.55 : 1, h = (blink > 0 ? 0.5 : 1) * big;
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x, ey, 30 * big, 38 * h, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = ink; g.beginPath(); g.ellipse(x + lx * 0.8, ey + 4, 20 * big, 27 * h, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x + lx * 0.8 - 7, ey - 8 * h, 7, 0, Math.PI * 2); g.fill();
    }
    // alis
    g.strokeStyle = O.brows || O.hair || '#3a2a22'; g.lineWidth = 12;
    const bt = expr === 'shock' ? -22 : expr === 'yakin' ? 6 : expr === 'squint' ? 8 : 0, ba = expr === 'yakin' ? 0.18 : expr === 'shock' ? -0.12 : 0;
    for (const s of [-1, 1]) { const x = W / 2 + s * ex; g.beginPath(); g.moveTo(x - 30, ey - 62 + bt - s * ba * 60); g.lineTo(x + 30, ey - 62 + bt + s * ba * 60); g.stroke(); }
    // kumis
    if (O.moustache) { g.fillStyle = O.moustache; g.beginPath(); g.ellipse(W / 2, 262, 58, 15, 0, 0, Math.PI * 2); g.fill(); }
    // mulut
    g.strokeStyle = ink; g.lineWidth = 10; const my = O.moustache ? 296 : 280;
    if (expr === 'laugh' || expr === 'grin' || expr === 'shock') {
      g.fillStyle = '#5a1e2a'; g.beginPath();
      if (expr === 'shock') g.ellipse(W / 2, my + 8, 26, 34, 0, 0, Math.PI * 2);
      else { g.moveTo(W / 2 - 62, my - 6); g.quadraticCurveTo(W / 2, my + (expr === 'laugh' ? 86 : 64), W / 2 + 62, my - 6); g.closePath(); }
      g.fill(); g.stroke();
      if (expr !== 'shock') { g.fillStyle = '#ffffff'; g.fillRect(W / 2 - 44, my - 4, 88, 12); g.fillStyle = '#f08a8a'; g.beginPath(); g.ellipse(W / 2, my + (expr === 'laugh' ? 42 : 30), 24, 12, 0, 0, Math.PI * 2); g.fill(); }
    } else if (expr === 'yakin') { g.beginPath(); g.moveTo(W / 2 - 40, my + 4); g.quadraticCurveTo(W / 2 + 4, my + 26, W / 2 + 46, my - 10); g.stroke(); }
    else if (expr === 'neutral' || expr === 'squint') { g.beginPath(); g.moveTo(W / 2 - 30, my + 6); g.lineTo(W / 2 + 30, my + 6); g.stroke(); }
    else { g.beginPath(); g.moveTo(W / 2 - 44, my); g.quadraticCurveTo(W / 2, my + 34, W / 2 + 44, my); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    faceCache.set(key, t); return t;
  };

  const batikTex = new Map();
  const patterned = (base, dots) => {
    const key = base + dots; if (batikTex.has(key)) return batikTex.get(key);
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, 128, 128); g.fillStyle = dots;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const cx = x * 32 + (y % 2) * 16 + 8, cy = y * 32 + 8; g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); g.fill(); g.fillRect(cx - 1.5, cy - 13, 3, 26); g.fillRect(cx - 13, cy - 1.5, 26, 3); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2);
    const m = toon({ map: t }); batikTex.set(key, m); return m;
  };

  // ---------- satu tokoh ----------
  const part = (parent, geo, m, s, p, cast = true) => { const o = new THREE.Mesh(geo, m); o.scale.set(...s); o.position.set(...p); o.castShadow = cast; o.receiveShadow = false; parent.add(o); return o; };
  function build(who) {
    const O = OUTFITS[who] || OUTFITS.pemuda, root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const skin = mat(O.skin || '#e8b48a'), shirt = O.batik ? patterned(O.tunic, O.batik) : mat(O.tunic || '#4f7fb8');
    const stout = O.stout ? 1.16 : 1, hipY = 0.62;
    // kaki + sepatu (atau rok/sarung)
    const legs = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(s * 0.12, hipY, 0); body.add(hip);
      part(hip, G.cyl, mat(O.pants || O.dress || '#2c3446'), [0.085, 0.56, 0.085], [0, 0, 0]);
      part(hip, G.sph, mat(O.shoes || '#202020'), [0.1, 0.07, 0.15], [0, -0.58, 0.04]);
      legs.push(hip);
    }
    if (O.dress) { const m = O.batikDress ? patterned(O.dress, O.batik) : mat(O.dress); part(body, G.cone, m, [0.3 * stout, 0.66, 0.26 * stout], [0, 0.5, 0]); }
    // badan
    const torso = new THREE.Group(); torso.position.y = hipY + 0.06; body.add(torso);
    part(torso, G.cap, shirt, [0.25 * stout, 0.22, 0.19 * stout], [0, 0.32, 0]);
    if (O.apron) part(torso, G.box, mat(O.apron), [0.36 * stout, 0.42, 0.04], [0, 0.22, 0.17 * stout]);
    if (O.collar) for (const s of [-1, 1]) part(torso, G.box, mat('#ffffff'), [0.11, 0.06, 0.03], [s * 0.06, 0.6, 0.17], false).rotation.z = s * 0.5;
    if (O.tie) part(torso, G.box, mat(O.tie), [0.05, 0.26, 0.03], [0, 0.44, 0.19 * stout]);
    if (O.alv) { // jaket terbuka: kaos putih di tengah, garis merah di tepi kiri jaket, bendera kecil di dada
      part(torso, G.box, mat('#f4f4f0'), [0.15, 0.46, 0.03], [0, 0.33, 0.185]);
      part(torso, G.box, mat('#c0272d'), [0.03, 0.46, 0.035], [-0.095, 0.33, 0.188]);
      part(torso, G.box, mat('#d8282e'), [0.07, 0.025, 0.02], [0.13, 0.47, 0.185], false);
      part(torso, G.box, mat('#ffffff'), [0.07, 0.025, 0.02], [0.13, 0.445, 0.185], false);
    }
    // lengan: bahu -> lengan atas -> siku -> lengan bawah -> tangan
    const arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.29 * stout, 0.55, 0); torso.add(sh);
      part(sh, G.sph, mat(O.sleeve || O.tunic || '#4f7fb8'), [0.085, 0.085, 0.085], [0, 0, 0]);
      part(sh, G.cyl, mat(O.sleeve || O.tunic || '#4f7fb8'), [0.072, 0.27, 0.072], [0, 0, 0]);
      const el = new THREE.Group(); el.position.y = -0.27; sh.add(el);
      part(el, G.cyl, O.sleeve ? mat(O.sleeve) : skin, [0.064, 0.25, 0.064], [0, 0, 0]);
      part(el, G.sph, skin, [0.075, 0.075, 0.075], [0, -0.27, 0]);
      arms.push({ sh, el, s });
    }
    // kepala
    const head = new THREE.Group(); head.position.y = hipY + 0.06 + 0.72; body.add(head);
    const HR = 0.4;
    part(head, G.cyl, skin, [0.07, 0.12, 0.07], [0, 0.02, 0]);
    const skull = part(head, G.sph, skin, [HR * 1.04, HR, HR * 0.96], [0, HR * 0.95, 0]);
    const face = new THREE.Mesh(G.face, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    face.scale.set(HR * 1.04, HR, HR * 0.96); face.position.copy(skull.position); face.rotation.y = 0; face.userData.ndSkip = true; head.add(face);
    for (const s of [-1, 1]) part(head, G.sph, skin, [0.06, 0.09, 0.05], [s * HR * 1.02, HR * 0.92, -0.02]); // telinga
    part(head, G.sph, mat(shade(O.skin || '#e8b48a')), [0.045, 0.04, 0.04], [0, HR * 0.8, HR * 0.95]); // hidung
    if (O.hijab) {
      const hj = mat(O.hijab);
      part(head, G.hijab, hj, [HR * 1.13, HR * 1.1, HR * 1.1], [0, HR * 0.95, -0.01]);
      part(head, G.cone, hj, [0.36, 0.34, 0.3], [0, 0.1, 0]);
    } else if (O.alv) {
      const blk = mat(O.cap || '#16161b');
      part(head, G.dome, blk, [HR * 1.1, HR * 0.95, HR * 1.06], [0, HR * 1.12, 0]);
      part(head, G.cyl, blk, [HR * 0.78, 0.03, HR * 0.5], [0, HR * 1.16, HR * 0.55]);
      part(head, G.box, mat('#d8282e'), [0.13, 0.04, 0.02], [0, HR * 1.62, HR * 0.93], false);
      part(head, G.box, mat('#ffffff'), [0.13, 0.04, 0.02], [0, HR * 1.58, HR * 0.93], false);
      for (let i = -2; i <= 2; i++) part(head, G.sph, mat(O.hair || '#141418'), [0.075, 0.05, 0.04], [i * 0.075, HR * 1.36 - Math.abs(i) * 0.012, HR * 0.8], false); // poni di bawah topi, di atas alis
    } else {
      if (O.hair && !O.peci && !O.cap) { const hm = mat(O.hair); part(head, G.dome, hm, [HR * 1.08, HR * 0.8, HR * 1.04], [0, HR * 1.12, -0.02]); part(head, G.sph, hm, [HR * 0.95, HR * 0.5, HR * 0.4], [0, HR * 1.5, HR * 0.42]); }
      if (O.peci) part(head, G.cyl, mat('#1b1b22'), [HR * 0.86, 0.2, HR * 0.8], [0, HR * 1.85, 0]);
      if (O.cap) { const cm = mat(O.cap); part(head, G.dome, cm, [HR * 1.1, HR * 0.92, HR * 1.06], [0, HR * 1.14, 0]); part(head, G.cyl, cm, [HR * 0.75, 0.03, HR * 0.48], [0, HR * 1.18, HR * 0.55]); }
    }
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.userData.ndSkip = true; blob.renderOrder = 1; scene.add(blob);
    scene.add(root); root.visible = blob.visible = false;
    return { root, body, torso, head, face, arms, legs, blob, O };
  }
  function shade(c) { const n = parseInt(c.slice(1), 16); const f = (v) => Math.round(v * 0.9).toString(16).padStart(2, '0'); return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255); }

  const pool = new Map();
  const take = (who, used) => {
    const list = pool.get(who) || pool.set(who, []).get(who), i = used.get(who) || 0; used.set(who, i + 1);
    return list[i] || (list[i] = build(who));
  };
  const setArm = (a, pose, o, f) => {
    const k = ARM[pose] || ARM.down; let [ab, fw, el] = k;
    if (pose === 'wave') el += 0.45 * Math.sin((o.wv ?? f * 0.35) * 1.0);
    a.sh.rotation.set(-fw, 0, a.s * ab, 'YXZ');
    a.el.rotation.set(-el, 0, 0);
  };

  // letupan 3D: sinar runcing yang memanjang ke segala arah + butiran yang terlempar (pengganti letupan gambar datar)
  const bursts = [];
  const makeBurst = () => {
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true }), rays = [], bits = [];
    const rg = new THREE.ConeGeometry(0.06, 1, 6); rg.translate(0, 0.5, 0);
    for (let i = 0; i < 14; i++) { const r = new THREE.Mesh(rg, m); const a = i / 14 * Math.PI * 2, e = ((i * 37) % 11) / 11 - 0.5;
      r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a), Math.sin(a), e * 0.9).normalize()); r.userData.ndSkip = true; g.add(r); rays.push(r); }
    for (let i = 0; i < 10; i++) { const b = new THREE.Mesh(G.sph, m); const a = i * 2.4; b.userData.dir = new THREE.Vector3(Math.cos(a), Math.sin(a * 1.3) * 0.8 + 0.3, Math.sin(a)).normalize(); b.userData.ndSkip = true; g.add(b); bits.push(b); }
    scene.add(g); return { g, m, rays, bits };
  };
  const drawBurst = (B, a, cam) => {
    const [t, col] = a.burst, s = (a.s || 1) * 0.42, e = 1 - (1 - t) ** 3;
    B.g.visible = true; B.g.quaternion.copy(cam.quaternion); B.g.position.set(a.x, a.y, a.z); B.g.scale.setScalar(s); B.m.color.set(col); B.m.opacity = t < 0.7 ? 1 : (1 - t) / 0.3;
    B.rays.forEach((r, i) => { const L = (0.4 + 2.2 * e) * (i % 2 ? 0.75 : 1); r.scale.set(1.4 * (1 - t) + 0.3, L, 1.4 * (1 - t) + 0.3); r.position.copy(r.up.clone().applyQuaternion(r.quaternion).multiplyScalar(0.35 + e * 0.5)); });
    B.bits.forEach((b, i) => { const d = (0.5 + 2.6 * e) * (0.7 + (i % 3) * 0.2); b.position.copy(b.userData.dir).multiplyScalar(d); b.position.y -= 1.2 * t * t; b.scale.setScalar(0.09 * (1 - t) + 0.02); });
  };

  return {
    draw(list, cam, f) {
      for (const L of pool.values()) for (const x of L) x.root.visible = x.blob.visible = false;
      bursts.forEach((b) => { b.g.visible = false; });
      const used = new Map(), rest = [];
      let nb = 0;
      for (const a of list) {
        if (a.burst) { drawBurst(bursts[nb] || (bursts[nb] = makeBurst()), a, cam); nb++; continue; }
        if (!chars || !a.who || !OUTFITS[a.who]) { rest.push(a); continue; } // tokoh 3D hanya bila diminta (?tokoh3d=1)
        const o = a.o || {}, x = take(a.who, used), s = (a.s || 1) * 0.94;
        x.root.visible = true; x.root.position.set(a.x, a.y + (o.bob || 0) * 2.2, a.z); x.root.scale.setScalar(s);
        // menghadap kamera, ditambah arah hadap tokoh (facing -1/0/1) agar tubuh berputar seperti benda 3D
        const yaw = Math.atan2(cam.position.x - a.x, cam.position.z - a.z) + (o.facing || 0) * 0.42 * (a.flip ? -1 : 1) + (a.yaw || 0);
        x.root.rotation.set(0, yaw, 0);
        x.body.rotation.z = (o.tilt || 0) * D2R * 0.6;
        x.head.rotation.set(0, (o.look || 0) * 0.35, (o.headTilt || 0) * D2R);
        x.face.material.map = faceTex(o.expr || 'smile', o.blink || 0, o.look || 0, x.O); x.face.material.needsUpdate = true;
        setArm(x.arms[1], o.R || 'down', o, f); setArm(x.arms[0], o.L || 'down', o, f);
        const sw = o.wk !== undefined ? Math.sin(o.wk * Math.PI * 2) * 0.5 : 0; // langkah kaki saat berjalan
        x.legs[0].rotation.x = sw; x.legs[1].rotation.x = -sw;
        x.blob.visible = a.blob !== false; x.blob.position.set(a.x, a.y + 0.02, a.z); x.blob.scale.set(1.0 * s, 0.7 * s, 1);
      }
      return rest;
    },
  };
}
