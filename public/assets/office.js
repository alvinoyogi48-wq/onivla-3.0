/* OnivLa — ruang kantor AI isometrik (SVG, tanpa gambar luar). Dipakai Admin Studio dan halaman publik /kantor.
   window.OnivLaOffice.svg({desks, fresh, pending}, {sel, pick, onBoard, onBoss, bossLabel}) → <svg>.
   Status karyawan selalu dari catatan kerja nyata; gerakan hanya hiasan. */
(() => {
  "use strict";
  // ---------- Ruang kantor (SVG isometrik; status dari log kerja nyata) ----------
  const SVGNS = "http://www.w3.org/2000/svg";
  function sv(tag, attrs, ...kids) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) { if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v); }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const DESK_COLOR = { perencana: "#e32636", periset: "#3b82f6", pemeriksa: "#2fbf71", penulis: "#f0b429", sosmed: "#a855f7" };
  const DESK_POS = { perencana: [0.9, 1.0], periset: [3.8, 1.0], pemeriksa: [0.9, 4.1], penulis: [3.8, 4.1], sosmed: [6.7, 4.1] };
  const U = 40, CX = 0.866 * U, CY = 0.5 * U, ROOM = { w: 9.4, d: 7.2, h: 3 };
  // Lantai 2 (loft): di atas sisi belakang, lantainya sejajar puncak dinding lantai 1; naik lewat tangga di kanan.
  const LOFT = { w: 6.4, d: 4.4, z: 3, h: 2.6 };
  const iso = (x, y, z = 0) => [(x - y) * CX, (x + y) * CY - z * U];
  const pts = (...p) => p.map((q) => iso(...q).map((n) => n.toFixed(1)).join(",")).join(" ");
  function box(x, y, z, w, d, hh, [top, front, side], cls) {
    return sv("g", { class: cls },
      sv("polygon", { points: pts([x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + hh], [x + w, y, z + hh]), fill: side }),
      sv("polygon", { points: pts([x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + hh], [x, y + d, z + hh]), fill: front }),
      sv("polygon", { points: pts([x, y, z + hh], [x + w, y, z + hh], [x + w, y + d, z + hh], [x, y + d, z + hh]), fill: top }));
  }
  const WOOD = ["#d9a86c", "#b5824a", "#8f6236"], DARK = ["#3a3a46", "#2a2a33", "#1f1f27"];
  function pill(x, y, name, label, working, color, tasks) {
    const w1 = name.length * 8.6 + 16, w2 = label.length * 7.6 + 14, w = w1 + w2 + 4;
    const g = sv("g", { class: "pill", "data-w": w.toFixed(0), transform: `translate(${(x - w / 2).toFixed(1)},${(y - 13).toFixed(1)})` },
      sv("rect", { width: w, height: 26, rx: 13, fill: "#0d0d10", stroke: color, "stroke-width": 1.5 }),
      sv("text", { x: 10, y: 17.5, class: "pill-name" }, name),
      sv("rect", { x: w1, y: 4, width: w2, height: 18, rx: 9, fill: working ? color : "#3b3b45" }),
      sv("text", { x: w1 + w2 / 2, y: 17, class: "pill-stat", "text-anchor": "middle", fill: working ? "#111" : "#ddd" }, label));
    if (tasks) g.append(sv("circle", { cx: w - 2, cy: 2, r: 9, fill: "#ff4a58" }), sv("text", { x: w - 2, y: 6, "text-anchor": "middle", class: "pill-badge" }, String(tasks > 9 ? "9+" : tasks)));
    return g;
  }
  // Karakter bergerak: yang "kerja" duduk mengetik di mejanya; yang "istirahat" berjalan ke sofa, kopi, papan ide, jendela,
  // lalu kadang kembali duduk. Gerakan hanya hiasan; status tetap dari catatan kerja nyata.
  const CREW = {};
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)");
  // Tempat singgah karyawan yang sedang tidak bekerja: lantai 1 (papan ide, jendela, dispenser) dan lantai 2 (sofa, kopi, meja rapat).
  const SPOTS = { board: [2.0, 0.55, 0], window: [5.0, 0.55, 0], air: [8.5, 3.3, 0], sofa1: [0.95, -3.45, 3], sofa2: [0.95, -2.65, 3], coffee: [6.0, -3.35, 3], rapat1: [2.4, -1.3, 3], rapat2: [3.65, -2.0, 3] };
  const GRAPH = (() => {
    const n = { M0: [3.15, 0.55, 0], M1: [3.15, 3.3, 0], M2: [3.15, 6.15, 0], R1: [6.05, 3.3, 0], R2: [6.05, 6.15, 0],
      T1: [8.2, 1.6, 0], SB: [9.25, 0.58, 0], ST: [6.72, 0.58, 3], UL: [6.0, -0.5, 3], U1: [3.2, -0.85, 3], U2: [1.4, -0.85, 3], ...SPOTS }, e = [];
    const link = (a, b) => e.push([a, b]);
    for (const [k, [x, y]] of Object.entries(DESK_POS)) {
      const ch = "chair:" + k, cx = x + 0.8; n[ch] = [cx, y + 1.5, 0];
      const ai = (y < 2 ? "A:" : "F:") + k; n[ai] = [cx, y < 2 ? 3.3 : 6.15, 0]; link(ch, ai);
    }
    const line = (ids) => ids.sort((a, b) => n[a][0] - n[b][0]).forEach((id, i, arr) => { if (i) link(arr[i - 1], id); });
    line(["A:perencana", "A:periset", "M1", "R1", "air"]);
    line(["F:pemeriksa", "F:penulis", "F:sosmed", "M2", "R2"]);
    line(["board", "M0", "window"]);
    n["chair:alvino"] = [4.65, -2.5, 3];
    for (const [a, b] of [["M0", "M1"], ["M1", "M2"], ["R1", "R2"], ["R1", "T1"], ["T1", "SB"], ["SB", "ST"], ["ST", "UL"], ["UL", "U1"], ["UL", "coffee"],
      ["U1", "U2"], ["U1", "chair:alvino"], ["U1", "rapat2"], ["U2", "rapat1"], ["U2", "sofa2"], ["sofa1", "sofa2"]]) link(a, b);
    const adj = {}; for (const [a, b] of e) { (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); }
    return { n, adj };
  })();
  function route(from, to) {
    const prev = { [from]: null }, q = [from];
    while (q.length) { const c = q.shift(); if (c === to) break; for (const nx of GRAPH.adj[c] || []) if (!(nx in prev)) { prev[nx] = c; q.push(nx); } }
    if (!(to in prev)) return [];
    const path = []; for (let c = to; c && c !== from; c = prev[c]) path.unshift(c);
    return path;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function crewState(desk) {
    const home = "chair:" + desk.key;
    const [hx, hy, hz] = GRAPH.n[home];
    const st = CREW[desk.key] || (CREW[desk.key] = { node: home, x: hx, y: hy, z: hz, path: [], wait: rnd(1, 5) });
    st.working = desk.status === "kerja";
    if (REDUCED.matches) Object.assign(st, { node: home, x: hx, y: hy, z: hz, path: [], wait: Infinity });
    return st;
  }
  function stepCrew(st, key, dt) {
    const home = "chair:" + key;
    if (st.path.length) {
      const [tx, ty, tz] = GRAPH.n[st.path[0]], dx = tx - st.x, dy = ty - st.y, dz = tz - st.z, dist = Math.hypot(dx, dy, dz * 0.5), v = 1.15 * dt;
      if (dist <= v) { st.x = tx; st.y = ty; st.z = tz; st.node = st.path.shift(); if (!st.path.length) st.wait = st.working ? Infinity : st.node === home ? rnd(6, 14) : rnd(3, 8); }
      else { st.x += (dx / dist) * v; st.y += (dy / dist) * v; st.z += (dz / dist) * v; }
      if (Math.abs(dx) + Math.abs(dy) > 0.01) { st.fx = dx; st.fy = dy; } // arah hadap saat berjalan
      return;
    }
    if (st.working) { if (st.node !== home) st.path = route(st.node, home); return; }
    if (st.wait === Infinity) st.wait = rnd(1, 4);
    st.wait -= dt;
    if (st.wait > 0) return;
    const taken = new Set(Object.values(CREW).flatMap((o) => [o.node, o.path[o.path.length - 1]]));
    const opts = [...Object.keys(SPOTS).filter((k) => !taken.has(k)), home].filter((k) => k !== st.node);
    st.path = route(st.node, opts[Math.floor(Math.random() * opts.length)]);
    if (!st.path.length) st.wait = rnd(3, 6);
  }
  const mode = (st, key) => st.path.length ? "walk" : st.node === "chair:" + key ? (st.working || key === "alvino" ? "work" : "nap") : st.node.startsWith("sofa") ? "rest" : "stand";
  // Karakter kotak-kotak 3D (gaya blok, gambar buatan sendiri): digambar di titik asal lalu digeser per frame.
  const LOOK = { perencana: { hair: "#3b2416", pants: "#2b2f45" }, periset: { hair: "#111111", pants: "#3a3a3a" }, pemeriksa: { hair: "#6b3d1f", pants: "#1f3b2c" },
    penulis: { hair: "#1b1b1b", pants: "#4a3a24" }, sosmed: { hair: "#8a5a2b", pants: "#2c2346" } };
  const SKIN = ["#f1c27d", "#d8a272", "#f1c27d"];
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16), c = (v) => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`; };
  const tri = (c) => [c, shade(c, 0.8), shade(c, 0.62)];
  // Ekspresi sederhana (mata titik + mulut garis) di sisi depan kepala; berganti lewat kelas CSS sesuai kegiatan:
  // kerja = fokus, jalan/berdiri = senyum, sofa = senang (^^), tidur = mata terpejam, bicara = mulut terbuka.
  const FY = 0.192, INK = "#2b1d14";
  const quad = (x, z, w, hh) => sv("polygon", { points: pts([x, FY, z], [x + w, FY, z], [x + w, FY, z + hh], [x, FY, z + hh]), fill: INK });
  const line = (cls, ...p) => sv("polyline", { class: cls, points: pts(...p.map(([x, z]) => [x, FY, z])), fill: "none", stroke: INK, "stroke-width": 1.7, "stroke-linecap": "round", "stroke-linejoin": "round" });
  function face(alv = false) {
    const ez = alv ? 1.15 : 1.17, eh = alv ? 0.035 : 0.05, L = -0.12, R = 0.06;
    return sv("g", { class: "face" },
      sv("g", { class: "e-open" }, quad(L, ez, 0.06, eh), quad(R, ez, 0.06, eh)),
      sv("g", { class: "e-shut" }, line("", [L, ez + 0.02], [L + 0.07, ez + 0.02]), line("", [R, ez + 0.02], [R + 0.07, ez + 0.02])),
      sv("g", { class: "e-happy" }, line("", [L, ez + 0.01], [L + 0.035, ez + 0.045], [L + 0.07, ez + 0.01]), line("", [R, ez + 0.01], [R + 0.035, ez + 0.045], [R + 0.07, ez + 0.01])),
      alv ? line("m-smile", [-0.08, 1.085], [-0.01, 1.07], [0.05, 1.075], [0.09, 1.1]) : line("m-smile", [-0.08, 1.1], [-0.04, 1.075], [0.03, 1.075], [0.07, 1.1]),
      line("m-flat", [-0.05, 1.085], [0.05, 1.085]),
      sv("polygon", { class: "m-open", points: pts([-0.04, FY, 1.06], [0.04, FY, 1.06], [0.04, FY, 1.11], [-0.04, FY, 1.11]), fill: "#5a1f1f" }),
      line("m-o", [-0.015, 1.08], [0.015, 1.08]),
      // alis: datar (biasa), miring ke dalam (fokus bekerja), naik (senang/bicara); pipi merona
      alv ? null : line("b-n", [L - 0.005, 1.265], [L + 0.07, 1.265]), alv ? null : line("b-n", [R - 0.005, 1.265], [R + 0.07, 1.265]),
      alv ? null : line("b-f", [L - 0.005, 1.28], [L + 0.07, 1.255]), alv ? null : line("b-f", [R - 0.005, 1.255], [R + 0.07, 1.28]),
      alv ? null : line("b-u", [L - 0.005, 1.27], [L + 0.035, 1.295], [L + 0.07, 1.27]), alv ? null : line("b-u", [R - 0.005, 1.27], [R + 0.035, 1.295], [R + 0.07, 1.27]),
      alv ? null : sv("polygon", { class: "blush", points: pts([L - 0.02, FY, 1.1], [L + 0.05, FY, 1.1], [L + 0.05, FY, 1.135], [L - 0.02, FY, 1.135]), fill: "#ff8fa3", "fill-opacity": 0.55 }),
      alv ? null : sv("polygon", { class: "blush", points: pts([R + 0.03, FY, 1.1], [R + 0.1, FY, 1.1], [R + 0.1, FY, 1.135], [R + 0.03, FY, 1.135]), fill: "#ff8fa3", "fill-opacity": 0.55 }));
  }
  // Gaya rambut / penutup kepala khas tiap karyawan (balok seperti badannya).
  function hairStyle(key, hair) {
    const H = tri(hair);
    if (key === "perencana") return [box(-0.13, -0.02, 1.42, 0.26, 0.22, 0.1, H), box(-0.06, 0.08, 1.5, 0.16, 0.12, 0.06, H)];
    if (key === "periset") return [box(-0.21, -0.21, 1.42, 0.2, 0.42, 0.04, H), box(-0.21, 0.15, 1.24, 0.14, 0.06, 0.12, H)];
    if (key === "penulis") return [box(-0.08, -0.06, 1.42, 0.1, 0.1, 0.12, H), box(0.03, 0.0, 1.42, 0.09, 0.09, 0.08, H), box(-0.16, 0.05, 1.42, 0.08, 0.08, 0.07, H)];
    if (key === "pemeriksa") return [box(-0.22, -0.22, 1.36, 0.44, 0.44, 0.12, tri("#2fbf71")), box(-0.16, 0.21, 1.36, 0.32, 0.16, 0.03, tri("#1f8a50")), box(-0.03, -0.03, 1.48, 0.06, 0.06, 0.03, tri("#1f8a50"))];
    if (key === "sosmed") return [box(-0.23, -0.03, 1.42, 0.46, 0.06, 0.05, tri("#2a2a33")), box(0.19, -0.08, 1.1, 0.06, 0.16, 0.18, tri("#7e3fd0")), box(0.205, -0.05, 1.14, 0.04, 0.1, 0.1, tri("#c084fc"))];
    return [];
  }
  // Alvino (karakter tetap OnivLa): topi hitam berbendera Merah Putih, rambut hitam, jaket hitam bergaris merah, kaos putih.
  const BLACK = ["#2a2a2e", "#1c1c20", "#121215"], JACKET = ["#26262b", "#1a1a1f", "#111114"], WHITE = ["#f4f4f4", "#e2e2e2", "#cfcfcf"],
    RED = ["#e32636", "#c81e2d", "#a51824"], ALV_SKIN = ["#f6d2ad", "#e9bf96", "#d9aa7f"];
  function alvinoMate(onTap, label, pending) {
    const part = (cls, ...kids) => sv("g", { class: cls }, ...kids);
    const arm = (x, cls) => part(cls, box(x, -0.06, 0.52, 0.12, 0.12, 0.1, tri("#f6d2ad")), box(x - 0.005, -0.065, 0.62, 0.13, 0.13, 0.36, JACKET));
    const g = sv("g", { class: "mate alvino", onclick: onTap },
      part("leg leg-l", box(-0.17, -0.07, 0, 0.15, 0.15, 0.48, BLACK)),
      arm(-0.33, "arm arm-l"),
      part("leg leg-r", box(0.02, -0.07, 0, 0.15, 0.15, 0.48, BLACK)),
      part("torso", box(-0.21, -0.1, 0.48, 0.42, 0.2, 0.52, JACKET),
        box(-0.07, 0.1, 0.5, 0.14, 0.012, 0.47, WHITE), box(-0.11, 0.112, 0.52, 0.03, 0.01, 0.44, RED),
        box(0.09, 0.112, 0.86, 0.07, 0.01, 0.035, RED), box(0.09, 0.112, 0.825, 0.07, 0.01, 0.035, WHITE),
        sv("polygon", { class: "bk", points: pts([-0.21, 0.125, 0.48], [0.21, 0.125, 0.48], [0.21, 0.125, 1.0], [-0.21, 0.125, 1.0]), fill: JACKET[1] })),
      arm(0.21, "arm arm-r"),
      part("headg",
        box(-0.21, -0.21, 1.02, 0.42, 0.06, 0.3, BLACK), box(-0.21, -0.21, 1.02, 0.06, 0.42, 0.3, BLACK),
        box(-0.19, -0.19, 1.0, 0.38, 0.38, 0.36, ALV_SKIN),
        box(-0.19, 0.19, 1.22, 0.38, 0.03, 0.12, BLACK), box(0.19, -0.19, 1.18, 0.03, 0.4, 0.16, BLACK),
        box(-0.22, -0.22, 1.34, 0.44, 0.44, 0.13, BLACK), box(-0.2, 0.22, 1.345, 0.4, 0.08, 0.03, BLACK),
        box(-0.07, 0.222, 1.41, 0.14, 0.006, 0.035, RED), box(-0.07, 0.222, 1.375, 0.14, 0.006, 0.035, WHITE), face(true),
        sv("polygon", { class: "bk", points: pts([-0.19, 0.235, 1.0], [0.19, 0.235, 1.0], [0.19, 0.235, 1.47], [-0.19, 0.235, 1.47]), fill: BLACK[1] })));
    const tag = sv("g", { class: "tag", onclick: onTap }, pill(0, -104, "Alvino", label, true, "#ffffff", pending));
    return { g, tag };
  }
  // Label karyawan yang sedang tidak bekerja: kapan tugas terakhirnya beres (dari catatan kerja nyata), bukan sekadar "Istirahat".
  function ago(at, now = Date.now()) {
    const t = Date.parse(at || ""); if (!t) return "";
    const m = Math.max(0, Math.round((now - t) / 60000));
    return "✓ " + (m < 2 ? "baru saja" : m < 60 ? `${m} mnt lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : m < 2880 ? "kemarin" : `${Math.round(m / 1440)} hari lalu`);
  }
  // Ciri khas tiap karyawan (dipegang di tangan kanan / dipakai di wajah), digambar dari balok seperti badannya.
  function prop(key) {
    const ring = (x, y, z, r, stroke) => { const [cx, cy] = iso(x, y, z); return sv("circle", { cx: cx.toFixed(1), cy: cy.toFixed(1), r, fill: "rgba(190,230,255,.35)", stroke, "stroke-width": 2.2 }); };
    if (key === "perencana") return [box(0.2, 0.07, 0.42, 0.22, 0.04, 0.3, tri("#f4f4f4")), box(0.24, 0.1, 0.62, 0.14, 0.01, 0.025, tri("#e32636")), box(0.24, 0.1, 0.55, 0.11, 0.01, 0.025, tri("#9a9aa6")), box(0.24, 0.1, 0.48, 0.13, 0.01, 0.025, tri("#9a9aa6"))];
    if (key === "penulis") return [box(0.24, 0.08, 0.4, 0.07, 0.07, 0.42, tri("#f0b429")), box(0.25, 0.09, 0.34, 0.05, 0.05, 0.06, tri("#f6d2ad")), box(0.24, 0.08, 0.82, 0.07, 0.07, 0.06, tri("#ff8fa3"))];
    if (key === "pemeriksa") return [box(0.3, 0.08, 0.4, 0.05, 0.05, 0.24, tri("#7a4a26")), ring(0.4, 0.1, 0.78, 9, "#ffd166")];
    if (key === "sosmed") return [box(0.19, 0.07, 0.42, 0.2, 0.04, 0.34, ["#111", "#111", "#222"]), sv("polygon", { points: pts([0.205, 0.112, 0.45], [0.375, 0.112, 0.45], [0.375, 0.112, 0.73], [0.205, 0.112, 0.73]), fill: "#c084fc" }), box(0.24, 0.113, 0.6, 0.08, 0.002, 0.06, tri("#ff4a58"))];
    return [];
  }
  function glasses() {
    const rim = (x) => sv("polygon", { points: pts([x, FY + 0.002, 1.13], [x + 0.1, FY + 0.002, 1.13], [x + 0.1, FY + 0.002, 1.24], [x, FY + 0.002, 1.24]), fill: "none", stroke: "#111", "stroke-width": 1.6 });
    return sv("g", { class: "glasses" }, rim(-0.14), rim(0.04), sv("polyline", { points: pts([-0.04, FY + 0.002, 1.2], [0.04, FY + 0.002, 1.2]), stroke: "#111", "stroke-width": 1.6, fill: "none" }));
  }
  function mate(desk, pick) {
    const color = DESK_COLOR[desk.key], lk = LOOK[desk.key] || LOOK.perencana;
    const part = (cls, ...kids) => sv("g", { class: cls }, ...kids);
    const g = sv("g", { class: "mate", onclick: () => pick(desk.key) },
      part("leg leg-l", box(-0.17, -0.07, 0, 0.15, 0.15, 0.48, tri(lk.pants)), box(-0.18, -0.08, 0, 0.17, 0.2, 0.07, tri("#2b2b33"))),
      part("arm arm-l", box(-0.33, -0.06, 0.52, 0.12, 0.12, 0.46, tri(color))),
      part("leg leg-r", box(0.02, -0.07, 0, 0.15, 0.15, 0.48, tri(lk.pants)), box(0.01, -0.08, 0, 0.17, 0.2, 0.07, tri("#2b2b33"))),
      part("torso", box(-0.21, -0.1, 0.48, 0.42, 0.2, 0.52, tri(color)),
        sv("polygon", { points: pts([-0.1, 0.102, 1.0], [0, 0.102, 0.9], [0.1, 0.102, 1.0]), fill: "#f4f4f4" }),
        sv("polygon", { points: pts([0.05, 0.103, 0.8], [0.15, 0.103, 0.8], [0.15, 0.103, 0.87], [0.05, 0.103, 0.87]), fill: "#ffffff" }),
        sv("polygon", { points: pts([0.05, 0.104, 0.85], [0.15, 0.104, 0.85], [0.15, 0.104, 0.87], [0.05, 0.104, 0.87]), fill: shade(color, 0.7) }),
        sv("polygon", { class: "bk", points: pts([-0.21, 0.106, 0.48], [0.21, 0.106, 0.48], [0.21, 0.106, 1.0], [-0.21, 0.106, 1.0]), fill: tri(color)[1] })),
      part("arm arm-r", box(0.21, -0.06, 0.52, 0.12, 0.12, 0.46, tri(color)), ...prop(desk.key)),
      part("headg", box(-0.21, -0.21, 1.1, 0.42, 0.06, 0.26, tri(lk.hair)), box(-0.21, -0.21, 1.1, 0.06, 0.42, 0.26, tri(lk.hair)),
        box(-0.19, -0.19, 1.0, 0.38, 0.38, 0.36, tri(SKIN[0])), box(-0.21, -0.21, 1.34, 0.42, 0.42, 0.08, tri(lk.hair)), ...hairStyle(desk.key, lk.hair), face(), desk.key === "periset" ? glasses() : null,
        sv("polygon", { class: "bk", points: pts([-0.19, 0.196, 1.0], [0.19, 0.196, 1.0], [0.19, 0.196, 1.36], [-0.19, 0.196, 1.36]), fill: tri(lk.hair)[1] })),
      sv("text", { x: 16, y: -66, class: "zz" }, "z"), sv("text", { x: 24, y: -76, class: "zz zz2" }, "z"));
    const tag = sv("g", { class: "tag", onclick: () => pick(desk.key) }, pill(0, -104, desk.name, desk.status === "kerja" ? (desk.doing || desk.label) : (ago(desk.last_at || (desk.last && desk.last.at)) || "Siap kerja"), desk.status === "kerja", color, desk.tasks));
    return { g, tag };
  }
  function worker(desk, selected, pick) {
    const [x, y] = DESK_POS[desk.key], color = DESK_COLOR[desk.key], working = desk.status === "kerja";
    const g = sv("g", { class: `desk ${working ? "wk" : "idle"}`, "data-key": desk.key, role: "button", tabindex: "0",
      "aria-label": `${desk.name}, ${desk.role}: ${desk.label}${desk.tasks ? `, ${desk.tasks} tugas menunggu` : ""}. Buka detail.`,
      onclick: () => pick(desk.key), onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(desk.key); } } });
    g.append(sv("polygon", { class: "desk-hit", points: pts([x - 0.3, y - 0.3], [x + 1.9, y - 0.3], [x + 1.9, y + 2.1], [x - 0.3, y + 2.1]), fill: color, "fill-opacity": selected ? 0.16 : 0 }));
    g.append(box(x, y, 0, 1.6, 0.9, 0.72, WOOD));
    g.append(box(x + 0.45, y + 0.15, 0.72, 0.7, 0.08, 0.5, DARK));
    g.append(sv("polygon", { class: "screen", points: pts([x + 0.5, y + 0.23, 0.77], [x + 1.1, y + 0.23, 0.77], [x + 1.1, y + 0.23, 1.17], [x + 0.5, y + 0.23, 1.17]), fill: working ? color : "#15151b" }));
    // isi mini layar: baris teks (naskah/riset), centang untuk pemeriksa; berkedip pelan saat bekerja
    const sy = y + 0.225, ln = (z, x0, x1, c, cls) => sv("polyline", { class: cls, points: pts([x0, sy, z], [x1, sy, z]), stroke: c, "stroke-width": 2.2, "stroke-linecap": "round", fill: "none" });
    const ink = working ? "rgba(17,17,17,.55)" : "rgba(255,255,255,.18)";
    if (desk.key === "pemeriksa") g.append(sv("polyline", { class: "scr-l", points: pts([x + 0.64, sy, 0.98], [x + 0.75, sy, 0.88], [x + 0.96, sy, 1.08]), stroke: working ? "#111" : "rgba(47,191,113,.6)", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round", fill: "none" }));
    else g.append(ln(1.08, x + 0.57, x + 1.0, ink), ln(1.0, x + 0.57, x + 0.92, ink), ln(0.92, x + 0.57, x + 0.8, ink, "scr-l"));
    g.append(box(x + 1.3, y + 0.45, 0.72, 0.14, 0.14, 0.16, tri(color)), box(x + 0.1, y + 0.15, 0.72, 0.18, 0.18, 0.14, ["#c7663a", "#a9532d", "#8a4123"]),
      sv("circle", { cx: iso(x + 0.19, y + 0.24, 0.98)[0], cy: iso(x + 0.19, y + 0.24, 0.98)[1], r: 7, fill: "#3aa35d" }));
    g.append(box(x + 0.55, y + 1.25, 0, 0.5, 0.5, 0.42, DARK));
    return g;
  }
  function officeSvg(d, o = {}) {
    const sel = o.sel, pick = o.pick || (() => {});
    const { w: W, d: D, h: H } = ROOM;
    const { w: LW, d: LD, z: LZ, h: LHT } = LOFT;
    const [minX] = iso(0, D), maxX = Math.max(iso(W, 0)[0], iso(LW, -LD)[0]), [, minY] = iso(0, -LD, LZ + LHT), [, maxY] = iso(W, D);
    const svg = sv("svg", { viewBox: `${(minX - 6).toFixed(0)} ${(minY - 50).toFixed(0)} ${(maxX - minX + 12).toFixed(0)} ${(maxY - minY + 56).toFixed(0)}`, class: "office", role: "group", "aria-label": "Ruang kantor AI" });
    // Lantai 2: dinding penyangga (tertutup dinding belakang lantai 1), lantai, dinding kiri & belakang, garis merah.
    svg.append(
      sv("polygon", { points: pts([LW, -LD, 0], [LW, 0, 0], [LW, 0, LZ], [LW, -LD, LZ]), fill: "#1c1c24" }),
      sv("polygon", { class: "floor", points: pts([0, -LD, LZ], [LW, -LD, LZ], [LW, 0, LZ], [0, 0, LZ]), fill: "#26232c" }),
      sv("polygon", { points: pts([0, -LD, LZ], [0, 0, LZ], [0, 0, LZ + LHT], [0, -LD, LZ + LHT]), fill: "#2b2b36" }),
      sv("polygon", { points: pts([0, -LD, LZ], [LW, -LD, LZ], [LW, -LD, LZ + LHT], [0, -LD, LZ + LHT]), fill: "#33333f" }),
      sv("polygon", { points: pts([0, -LD, LZ + LHT], [LW, -LD, LZ + LHT], [LW, -LD, LZ + LHT - 0.12], [0, -LD, LZ + LHT - 0.12]), fill: "#e32636" }));
    for (let i = 1; i < LW; i++) svg.append(sv("polyline", { points: pts([i, -LD, LZ], [i, 0, LZ]), stroke: "#2e2a35", "stroke-width": 1, fill: "none" }));
    for (let j = 1; j < LD; j++) svg.append(sv("polyline", { points: pts([0, -j, LZ], [LW, -j, LZ]), stroke: "#2e2a35", "stroke-width": 1, fill: "none" }));
    svg.append(
      sv("polygon", { class: "floor", points: pts([0, 0], [W, 0], [W, D], [0, D]), fill: "#22222a" }),
      sv("polygon", { points: pts([0, 0, 0], [0, D, 0], [0, D, H], [0, 0, H]), fill: "#2b2b36" }),
      sv("polygon", { points: pts([0, 0, 0], [W, 0, 0], [W, 0, H], [0, 0, H]), fill: "#33333f" }),
      sv("polygon", { points: pts([0, 0, H], [W, 0, H], [W, 0, H - 0.12], [0, 0, H - 0.12]), fill: "#e32636" }));
    for (let i = 1; i < W; i++) svg.append(sv("polyline", { points: pts([i, 0], [i, D]), stroke: "#2a2a33", "stroke-width": 1, fill: "none" }));
    for (let j = 1; j < D; j++) svg.append(sv("polyline", { points: pts([0, j], [W, j]), stroke: "#2a2a33", "stroke-width": 1, fill: "none" }));
    // papan ide (dinding belakang): satu catatan per ide baru
    const fresh = d.fresh || 0, pending = d.pending || 0;
    const act = (fn) => fn ? { role: "button", tabindex: "0", onclick: fn, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } } } : {};
    const board = sv("g", { class: "board" + (o.onBoard ? " tap" : ""), "aria-label": `Papan ide minggu ini: ${fresh} ide baru.${o.onBoard ? " Buka daftar ide." : ""}`, ...act(o.onBoard) },
      sv("polygon", { points: pts([0.9, 0, 0.9], [3.2, 0, 0.9], [3.2, 0, 2.1], [0.9, 0, 2.1]), fill: "#f3f3f3" }));
    const NOTE = ["#ffd166", "#ff8fa3", "#8ecae6", "#b9fbc0", "#ffd166", "#ff8fa3"];
    for (let i = 0; i < Math.min(fresh, 6); i++) { const nx = 1.1 + (i % 3) * 0.7, nz = 1.95 - Math.floor(i / 3) * 0.5; board.append(sv("polygon", { points: pts([nx, 0, nz - 0.4], [nx + 0.45, 0, nz - 0.4], [nx + 0.45, 0, nz], [nx, 0, nz]), fill: NOTE[i] }),
      ...[0.1, 0.2, 0.3].map((dz, k) => sv("polyline", { points: pts([nx + 0.07, 0, nz - dz], [nx + (k === 2 ? 0.25 : 0.38), 0, nz - dz]), stroke: "rgba(0,0,0,.35)", "stroke-width": 1.4, fill: "none" }))); }
    const [bx] = iso(2.05, 0, 2.1), [, topY] = iso(0.9, 0, 2.1);
    // Papan bergantian: jumlah ide minggu ini ↔ judul yang baru terbit (data nyata).
    const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
    const boardMsgs = [[`IDE MINGGU INI · ${fresh}`, "#ffd166"], ...(d.headlines || []).slice(0, 5).map((t) => [`BARU TERBIT: ${cut(t, 30)}`, "#2fbf71"])];
    const boardTag = sv("g", { class: "pill board-tag" });
    let boardAt = 0, boardI = 0;
    const setBoard = (i) => {
      const [bl, stroke] = boardMsgs[i % boardMsgs.length], bw = bl.length * 7.4 + 22;
      boardTag.setAttribute("transform", `translate(${(bx - bw / 2).toFixed(1)},${(topY - 30).toFixed(1)})`);
      boardTag.replaceChildren(sv("rect", { width: bw, height: 22, rx: 11, fill: "#0d0d10", stroke, "stroke-width": 1.5 }),
        sv("text", { x: bw / 2, y: 15.5, class: "wall-label", "text-anchor": "middle" }, bl));
    };
    setBoard(0);
    svg.append(board,
      sv("polygon", { points: pts([4.2, 0, 1.0], [5.8, 0, 1.0], [5.8, 0, 2.3], [4.2, 0, 2.3]), fill: "#6fa8dc", "fill-opacity": 0.55 }),
      sv("polyline", { points: pts([5.0, 0, 1.0], [5.0, 0, 2.3]), stroke: "#33333f", "stroke-width": 3, fill: "none" }));
    // ---- dekorasi (hiasan; tidak menghalangi jalur jalan karyawan) ----
    const wallQ = (x0, x1, z0, z1, fill, y = -LD + 0.004) => sv("polygon", { points: pts([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]), fill });
    const sideQ = (y0, y1, z0, z1, fill, x = 0.004) => sv("polygon", { points: pts([x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]), fill });
    // karpet depan sofa + karpet tengah
    svg.append(sv("polygon", { points: pts([0.7, -4.1, LZ], [2.0, -4.1, LZ], [2.0, -2.05, LZ], [0.7, -2.05, LZ]), fill: "#3a2f5c" }),
      sv("polygon", { points: pts([0.82, -3.98, LZ], [1.88, -3.98, LZ], [1.88, -2.17, LZ], [0.82, -2.17, LZ]), fill: "none", stroke: "#e0b84a", "stroke-width": 1.5, "stroke-opacity": 0.55 }),
      sv("polygon", { points: pts([3.3, 2.75], [6.0, 2.75], [6.0, 3.85], [3.3, 3.85]), fill: "#2c2c3a" }));
    // poster di dinding belakang (kanan) dan dua bingkai foto di dinding kiri
    // poster grafik naik (bukan logo)
    const PY = -LD + 0.002, PX = 4.2, PZ = LZ + 0.95;
    svg.append(wallQ(PX, PX + 0.9, PZ, PZ + 1.2, "#f4f4f4"), wallQ(PX + 0.07, PX + 0.83, PZ + 0.08, PZ + 1.12, "#1f2a44"),
      ...[[0.16, 0.3, "#2fbf71"], [0.34, 0.5, "#f0b429"], [0.52, 0.7, "#3b82f6"], [0.7, 0.85, "#ff8fa3"]].map(([bx, hh, c]) => wallQ(PX + bx, PX + bx + 0.1, PZ + 0.2, PZ + 0.2 + hh, c, PY)),
      sv("polyline", { points: pts([PX + 0.16, PY, PZ + 0.6], [PX + 0.4, PY, PZ + 0.75], [PX + 0.58, PY, PZ + 0.7], [PX + 0.78, PY, PZ + 1.0]), stroke: "#fff", "stroke-width": 2, fill: "none", "stroke-linejoin": "round" }),
      // jendela lantai 2 di atas sofa
      wallQ(0.5, 1.9, LZ + 0.9, LZ + 2.1, "#6fa8dc"), sv("polyline", { points: pts([1.2, -LD + 0.003, LZ + 0.9], [1.2, -LD + 0.003, LZ + 2.1]), stroke: "#33333f", "stroke-width": 3, fill: "none" }),
      sideQ(0.5, 1.4, 1.2, 1.95, "#d9a86c"), sideQ(0.56, 1.34, 1.26, 1.89, "#8ecae6"), sv("polygon", { points: pts([0.002, 0.6, 1.3], [0.002, 0.95, 1.65], [0.002, 1.3, 1.3]), fill: "#2f8f4e" }),
      sideQ(1.6, 2.2, 1.35, 1.95, "#d9a86c"), sideQ(1.65, 2.15, 1.4, 1.9, "#ffd166"), sv("circle", { cx: iso(0, 1.9, 1.68)[0], cy: iso(0, 1.9, 1.68)[1], r: 5, fill: "#ff8fa3" }));
    // jam dinding: menunjukkan jam asli perangkat
    const CK = [2.95, LZ + 1.75, 0.42], ckPt = (a, r) => iso(CK[0] + Math.cos(a) * r, -LD + 0.003, CK[1] + Math.sin(a) * r).map((n) => n.toFixed(1)).join(",");
    const ring = (r, fill, stroke) => sv("polygon", { points: Array.from({ length: 28 }, (_, i) => ckPt((i / 28) * Math.PI * 2, r)).join(" "), fill, stroke, "stroke-width": 2 });
    const hands = sv("g", { class: "clock-hands" });
    const setClock = () => { const n = new Date(), hA = Math.PI / 2 - ((n.getHours() % 12) + n.getMinutes() / 60) * Math.PI / 6, mA = Math.PI / 2 - n.getMinutes() * Math.PI / 30;
      const c = ckPt(0, 0); hands.replaceChildren(sv("polyline", { points: `${c} ${ckPt(hA, CK[2] * 0.5)}`, stroke: "#111", "stroke-width": 3, "stroke-linecap": "round", fill: "none" }),
        sv("polyline", { points: `${c} ${ckPt(mA, CK[2] * 0.78)}`, stroke: "#e32636", "stroke-width": 2, "stroke-linecap": "round", fill: "none" })); };
    setClock();
    svg.append(ring(CK[2], "#f4f4f4", "#111"), ...[0, 1, 2, 3].map((k) => sv("circle", { cx: ckPt(k * Math.PI / 2, CK[2] * 0.8).split(",")[0], cy: ckPt(k * Math.PI / 2, CK[2] * 0.8).split(",")[1], r: 1.6, fill: "#111" })), hands);
    // meja Alvino (bos) + karakter Alvino 3D: duduk meninjau bila ada draft menunggu, selain itu ikut berkeliling.
    const tapBoss = o.onBoss || (() => pick("alvino"));
    const boss = sv("g", { class: "desk boss", "aria-label": o.onBoss ? `Meja Alvino: ${pending} draft menunggu persetujuan. Buka Kotak Persetujuan.` : "Meja Alvino, pemandu OnivLa", ...act(tapBoss) },
      box(3.7, -3.9, LZ, 1.9, 0.9, 0.75, ["#4a4a58", "#383844", "#2b2b35"]),
      box(4.35, -3.75, LZ + 0.75, 0.6, 0.08, 0.45, DARK),
      sv("polygon", { class: "screen", points: pts([4.4, -3.67, LZ + 0.8], [4.9, -3.67, LZ + 0.8], [4.9, -3.67, LZ + 1.15], [4.4, -3.67, LZ + 1.15]), fill: pending ? "#ffffff" : "#15151b" }),
      box(4.4, -2.75, LZ, 0.5, 0.5, 0.42, DARK));
    // adegan: benda diam + karyawan bergerak, diurutkan belakang → depan
    const scene = sv("g", { class: "scene" }), tags = sv("g", { class: "tags" });
    const items = [
      { el: boss, depth: 4.65 - 3.45 },
      { el: sv("g", {}, box(0, 2.6, 0, 0.35, 1.1, 1.6, ["#6b4b2f", "#57391f", "#3f2814"]),
        ...[0.35, 0.85, 1.3].flatMap((z, r) => ["#e32636", "#3b82f6", "#f0b429", "#2fbf71", "#a855f7", "#ff8fa3"].slice(r, r + 4).map((c, i) => box(0.35, 2.7 + i * 0.22, z, 0.01, 0.15, 0.3 - (i % 2) * 0.06, tri(c))))), depth: 3.3 },
      // lampu berdiri di samping sofa (lantai 2)
      { el: sv("g", {}, box(0.2, -1.95, LZ, 0.3, 0.3, 0.06, DARK), box(0.32, -1.83, LZ + 0.06, 0.06, 0.06, 1.25, DARK), box(0.15, -2.0, LZ + 1.3, 0.4, 0.4, 0.28, ["#ffe8a3", "#f6d27a", "#e6bd5e"]),
        sv("ellipse", { cx: iso(0.35, -1.8, LZ)[0], cy: iso(0.35, -1.8, LZ)[1], rx: 34, ry: 18, fill: "#ffd166", "fill-opacity": 0.08 })), depth: 0.35 - 1.8 },
      { el: sv("g", {}, box(0.15, 0.15, 0, 0.45, 0.45, 0.5, ["#c7663a", "#a9532d", "#8a4123"]), sv("circle", { cx: iso(0.38, 0.38, 0.95)[0], cy: iso(0.38, 0.38, 0.95)[1], r: 19, fill: "#2f8f4e" }),
        sv("circle", { cx: iso(0.38, 0.38, 1.25)[0] + 6, cy: iso(0.38, 0.38, 1.25)[1], r: 12, fill: "#3aa35d" })), depth: 0.76 },
      // printer + tanaman di pojok kiri depan lantai 1
      { el: sv("g", {}, box(0.15, 6.1, 0, 0.6, 0.7, 0.7, ["#c9c9d2", "#a9a9b4", "#8c8c98"]), box(0.25, 6.2, 0.7, 0.4, 0.5, 0.12, ["#3a3a46", "#2a2a33", "#1f1f27"]), box(0.3, 6.3, 0.82, 0.3, 0.3, 0.02, tri("#ffffff"))), depth: 0.45 + 6.45 },
      { el: sv("g", {}, box(0.15, 5.4, 0, 0.4, 0.4, 0.45, ["#c7663a", "#a9532d", "#8a4123"]), sv("circle", { cx: iso(0.35, 5.6, 0.85)[0], cy: iso(0.35, 5.6, 0.85)[1], r: 16, fill: "#2f8f4e" })), depth: 0.35 + 5.6 },
      // tangga ke lantai 2 (menempel dinding belakang, naik ke kiri) + pegangan
      { el: sv("g", { class: "stairs" }, ...Array.from({ length: 10 }, (_, i) => 9 - i).map((k) => box(9.0 - (k + 1) * 0.24, 0.15, 0, 0.24, 0.85, (k + 1) * 0.3, ["#b08f68", "#83674a", "#66503a"])),
        sv("polyline", { points: pts([9.0, 0.2, 1.1], [6.6, 0.2, 3.8]), stroke: "#d9d9e0", "stroke-width": 2.5, fill: "none", "stroke-linecap": "round" }),
        ...[9.0, 8.2, 7.4, 6.6].map((x) => sv("polyline", { points: pts([x, 0.2, (9.0 - x) / 0.24 * 0.3 + 0.3], [x, 0.2, (9.0 - x) / 0.24 * 0.3 + 1.1]), stroke: "#d9d9e0", "stroke-width": 1.8, fill: "none" }))), depth: 0.5 },
      // lantai 2: sofa, meja rapat + bangku, pojok kopi, tanaman
      { el: sv("g", {}, box(0.1, -3.95, LZ, 0.55, 1.6, 0.38, ["#5b5bd6", "#4646b8", "#36369a"]), box(0.1, -3.95, LZ + 0.38, 0.18, 1.6, 0.45, ["#6d6de8", "#4f4fc4", "#3c3ca6"])), depth: 0.4 - 3.15 },
      { el: sv("g", {}, box(1.65, -2.35, LZ, 0.25, 0.25, 0.3, DARK), box(2.0, -2.6, LZ, 1.1, 0.8, 0.5, WOOD), box(2.35, -2.35, LZ + 0.5, 0.18, 0.18, 0.12, tri("#f4f4f4")), box(3.25, -2.35, LZ, 0.25, 0.25, 0.3, DARK)), depth: 2.55 - 2.2 },
      { el: sv("g", {}, box(5.7, -4.35, LZ, 0.65, 0.55, 0.85, WOOD), box(5.8, -4.3, LZ + 0.85, 0.4, 0.35, 0.45, ["#2a2a33", "#1f1f27", "#15151b"]), box(5.88, -3.98, LZ + 1.0, 0.08, 0.02, 0.08, tri("#e32636")),
        box(6.05, -3.98, LZ + 0.85, 0.1, 0.1, 0.12, tri("#f4f4f4"))), depth: 6.0 - 4.1 },
      { el: sv("g", {}, box(0.12, -4.32, LZ, 0.35, 0.35, 0.4, ["#c7663a", "#a9532d", "#8a4123"]), sv("circle", { cx: iso(0.3, -4.15, LZ + 0.78)[0], cy: iso(0.3, -4.15, LZ + 0.78)[1], r: 15, fill: "#2f8f4e" })), depth: 0.3 - 4.15 },
      // pagar tepi lantai 2 (depan & kanan; pojok kanan depan terbuka untuk tangga)
      { el: sv("g", { class: "rail" }, sv("polyline", { points: pts([0, 0, LZ + 0.45], [5.6, 0, LZ + 0.45]), stroke: "#d9d9e0", "stroke-width": 2.5, fill: "none" }),
        sv("polyline", { points: pts([LW, -LD, LZ + 0.45], [LW, -1.0, LZ + 0.45]), stroke: "#d9d9e0", "stroke-width": 2.5, fill: "none" }),
        ...[0.4, 1.4, 2.4, 3.4, 4.4, 5.4].map((x) => sv("polyline", { points: pts([x, 0, LZ], [x, 0, LZ + 0.45]), stroke: "#d9d9e0", "stroke-width": 1.6, fill: "none" })),
        ...[-4.2, -3.2, -2.2, -1.2].map((y) => sv("polyline", { points: pts([LW, y, LZ], [LW, y, LZ + 0.45]), stroke: "#d9d9e0", "stroke-width": 1.6, fill: "none" }))), depth: LW },
      { el: sv("g", {}, box(8.9, 2.75, 0, 0.42, 0.42, 0.95, ["#d9d9e0", "#b8b8c2", "#9a9aa6"]), box(8.97, 2.82, 0.95, 0.28, 0.28, 0.35, ["#8ecae6", "#6fb0cf", "#5a98b8"])), depth: 9.1 + 2.95 },
      { el: sv("g", {}, box(8.6, 6.4, 0, 0.45, 0.45, 0.45, ["#c7663a", "#a9532d", "#8a4123"]), sv("circle", { cx: iso(8.82, 6.62, 0.75)[0], cy: iso(8.82, 6.62, 0.75)[1], r: 16, fill: "#2f8f4e" })), depth: 8.8 + 6.6 },
    ];
    const deskEls = {}, crew = [];
    for (const desk of d.desks) {
      const [x, y] = DESK_POS[desk.key];
      const el = worker(desk, sel === desk.key, pick); deskEls[desk.key] = el;
      items.push({ el, depth: x + 0.8 + y + 0.95 });
      const st = crewState(desk), m = mate(desk, pick);
      const it = { el: m.g, depth: 0, st, key: desk.key, tag: m.tag, working: desk.status === "kerja" };
      items.push(it); crew.push(it); tags.append(m.tag);
    }
    {
      const alv = { key: "alvino", status: pending ? "kerja" : "istirahat" };
      const st = crewState(alv), m = alvinoMate(tapBoss, pending ? "Meninjau" : (o.bossLabel || "Bos"), pending);
      const it = { el: m.g, depth: 0, st, key: "alvino", tag: m.tag, working: !!pending };
      items.push(it); crew.push(it); tags.append(m.tag);
    }
    const vb = svg.getAttribute("viewBox").split(" ").map(Number);
    for (const c of crew) c.half = Number(c.tag.firstChild.getAttribute("data-w")) / 2 + 6;
    // Label anti-tumpuk: tiap label dicarikan posisi terdekat (atas/bawah, kelipatan satu baris) yang tidak menabrak
    // label lain maupun papan; label bertahan di baris lamanya selama masih aman agar tidak berkedip.
    const ROW = 29, LH = 26;
    const boardBox = () => { const m = /translate\(([-\d.]+),([-\d.]+)\)/.exec(boardTag.getAttribute("transform") || ""), w = Number(boardTag.firstChild && boardTag.firstChild.getAttribute("width")) || 0;
      return m ? { x: Number(m[1]) + w / 2, y: Number(m[2]) + 11, hw: w / 2, hh: 11 } : null; };
    const layoutTags = () => {
      const want = crew.map((c) => { const [sx, sy] = iso(c.st.x, c.st.y, c.st.z); return { c, x: Math.min(Math.max(sx, vb[0] + c.half), vb[0] + vb[2] - c.half), y: sy - 104, hw: c.half - 4 }; })
        .sort((a, b) => b.y - a.y);
      const placed = [boardBox()].filter(Boolean).map((b) => ({ x: b.x, y: b.y, hw: b.hw, hh: b.hh }));
      if (talk) { const [tx, ty] = iso(talk.c.st.x, talk.c.st.y, talk.c.st.z); placed.push({ x: Math.min(Math.max(tx, vb[0] + talk.half), vb[0] + vb[2] - talk.half), y: ty - 136 + (talk.c.off || 0), hw: talk.half, hh: 15, own: talk.c }); }
      const hit = (x, y, hw, c) => placed.some((p) => p.own !== c && Math.abs(x - p.x) < hw + p.hw + 4 && Math.abs(y - p.y) < LH / 2 + (p.hh || LH / 2) + 3);
      for (const w of want) {
        const ok = (cand) => { const y = w.y + cand; return y - LH / 2 >= vb[1] + 2 && y + LH / 2 <= vb[1] + vb[3] - 2 && !hit(w.x, y, w.hw, w.c); };
        let off = 0;
        if (w.c.slot && ok(w.c.slot) && !ok(0)) off = w.c.slot; // tetap di baris lama selama aman (tidak berkedip)
        else for (let i = 1; i < 14; i++) {
          const cand = i === 1 ? 0 : (i % 2 ? -1 : 1) * Math.floor(i / 2) * ROW;
          if (ok(cand)) { off = cand; break; }
        }
        placed.push({ x: w.x, y: w.y + off, hw: w.hw });
        w.c.slot = off; w.c.off = off; w.c.tx = w.x;
      }
    };
    const place = (dt = 1) => {
      layoutTags();
      for (const c of crew) {
        const [sx, sy] = iso(c.st.x, c.st.y, c.st.z), t = `translate(${sx.toFixed(1)},${sy.toFixed(1)})`;
        let flip = false, back = false;
        if (c.st.path.length && c.st.fx !== undefined) { if (Math.abs(c.st.fy) >= Math.abs(c.st.fx)) back = c.st.fy < 0; else { flip = true; back = c.st.fx < 0; } }
        c.el.setAttribute("transform", `${t} scale(${flip ? -1.34 : 1.34},1.34)`); c.tag.setAttribute("transform", `translate(${c.tx.toFixed(1)},${(sy + c.off).toFixed(1)})`);
        const md = mode(c.st, c.key), cls = `mate ${md}${back ? " back" : ""}${talk && talk.c === c ? " talk" : ""}`; if (c.el.dataset.cls !== cls) { c.el.dataset.cls = cls; c.el.setAttribute("class", cls); }
        c.depth = c.st.x + c.st.y + (md === "work" || md === "nap" ? 0.01 : 0);
      }
    };
    let order = "";
    const sortScene = () => {
      const sorted = items.slice().sort((a, b) => a.depth - b.depth), sig = sorted.map((i) => items.indexOf(i)).join(",");
      if (sig !== order) { order = sig; sorted.forEach((i) => scene.append(i.el)); }
    };
    // Balon obrolan: kejadian nyata (tanpa nama draft) bergiliran di atas karyawannya; ☕ di pojok kopi hanya hiasan.
    const bubbles = sv("g", { class: "bubbles", "aria-hidden": "true" });
    const queue = (d.bubbles || []).filter((b) => crew.some((c) => c.key === b.desk));
    let qi = 0, talk = null, talkAt = 4;
    const say = (c, text) => {
      const w = Math.max(44, [...text].length * 8 + 20);
      const g = sv("g", {}, sv("g", { class: "bubble" }, sv("rect", { x: -w / 2, y: -26, width: w, height: 24, rx: 12, fill: "#ffffff" }),
        sv("polygon", { points: "-5,-3 5,-3 0,5", fill: "#ffffff" }), sv("text", { x: 0, y: -9.5, "text-anchor": "middle", class: "bubble-text" }, text)));
      bubbles.replaceChildren(g); talk = { c, g, half: w / 2 + 4 };
    };
    const nextBubble = () => {
      const idle = crew.filter((c) => c.st.node === "coffee" && !c.st.path.length);
      if (idle.length && Math.random() < 0.3) return say(idle[0], "☕");
      if (!queue.length) { bubbles.replaceChildren(); talk = null; return; }
      const b = queue[qi++ % queue.length], who = crew.find((c) => c.key === b.desk); say(who, b.text);
      if (who && who.key !== "alvino") fly(who);
    };
    const placeBubble = () => {
      if (!talk) return;
      const [sx, sy] = iso(talk.c.st.x, talk.c.st.y, talk.c.st.z), y = sy - 122 + (talk.c.off || 0), clamp = (v) => Math.min(Math.max(v, vb[0] + talk.half), vb[0] + vb[2] - talk.half);
      let x = clamp(sx);
      const bb = boardBox(); // balon tidak boleh menutupi papan: geser ke sisi papan yang muat
      if (bb && Math.abs(x - bb.x) < talk.half + bb.hw + 4 && Math.abs(y - 13 - bb.y) < 14 + bb.hh + 3) {
        const l = bb.x - bb.hw - talk.half - 6, r = bb.x + bb.hw + talk.half + 6;
        x = l >= vb[0] + talk.half && (sx <= bb.x || r > vb[0] + vb[2] - talk.half) ? l : clamp(r);
      }
      talk.g.setAttribute("transform", `translate(${x.toFixed(1)},${y.toFixed(1)})`);
    };
    place(); sortScene();
    // Kertas terbang: tiap kejadian kerja nyata (balon) mengirim selembar kertas ke meja Alvino (Kotak Persetujuan) di lantai 2.
    const papers = sv("g", { class: "papers", "aria-hidden": "true" }), flights = [], BOSS_AT = [4.65, -3.45, LOFT.z + 0.85];
    function fly(c) {
      if (REDUCED.matches || flights.length > 2) return;
      const el = sv("g", {}, sv("rect", { x: -9, y: -12, width: 18, height: 24, rx: 2, fill: "#ffffff", stroke: "#c9c9d2", "stroke-width": 1.2 }),
        ...[-6, -1, 4].map((y, i) => sv("line", { x1: -5, y1: y, x2: i === 2 ? 1 : 5, y2: y, stroke: "#9a9aa6", "stroke-width": 1.5 })));
      papers.append(el); flights.push({ el, from: [c.st.x, c.st.y, c.st.z + 1.6], t: 0, dur: 1.9 });
    }
    function stepPapers(dt) {
      for (let i = flights.length - 1; i >= 0; i--) {
        const f = flights[i]; f.t += dt; const p = Math.min(1, f.t / f.dur), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
        const x = f.from[0] + (BOSS_AT[0] - f.from[0]) * e, y = f.from[1] + (BOSS_AT[1] - f.from[1]) * e, z = f.from[2] + (BOSS_AT[2] - f.from[2]) * e + Math.sin(Math.PI * p) * 2.4;
        const [sx, sy] = iso(x, y, z);
        f.el.setAttribute("transform", `translate(${sx.toFixed(1)},${sy.toFixed(1)}) rotate(${(Math.sin(p * 9) * 18).toFixed(1)}) scale(${(1 - 0.35 * p).toFixed(2)})`);
        if (p >= 1) {
          f.el.remove(); flights.splice(i, 1);
          const [px, py] = iso(...BOSS_AT), ring = sv("circle", { class: "paper-pop", cx: px.toFixed(1), cy: py.toFixed(1), r: 6, fill: "none", stroke: "#ffd166", "stroke-width": 2.5 });
          papers.append(ring); setTimeout(() => ring.remove(), 700);
        }
      }
    }
    svg.append(scene, papers, boardTag, tags, bubbles);
    svg._desks = deskEls;
    // Perbesar: ketuk lantai/dinding untuk zoom 1,8× ke titik itu, ketuk lagi untuk kembali (berguna di HP).
    const full = svg.getAttribute("viewBox"), Z = 1.8;
    const hint = sv("g", { class: "zoom-hint", "aria-hidden": "true" }, sv("rect", { x: vb[0] + 8, y: vb[1] + 8, width: 176, height: 24, rx: 12, fill: "rgba(13,13,16,.8)", stroke: "#3b3b45" }),
      sv("text", { x: vb[0] + 96, y: vb[1] + 24.5, "text-anchor": "middle", class: "wall-label" }, "🔍 Ketuk lantai: perbesar"));
    svg.append(hint);
    let zoomed = false;
    svg.addEventListener("click", (e) => {
      if (e.target.closest(".mate,.tag,.desk,.board.tap")) return;
      if (zoomed) { zoomed = false; svg.setAttribute("viewBox", full); svg.classList.remove("zoomed"); return; }
      const m = svg.getScreenCTM(); if (!m) return;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()), w = vb[2] / Z, h = vb[3] / Z;
      const x = Math.min(Math.max(p.x - w / 2, vb[0]), vb[0] + vb[2] - w), y = Math.min(Math.max(p.y - h / 2, vb[1]), vb[1] + vb[3] - h);
      zoomed = true; svg.setAttribute("viewBox", `${x.toFixed(0)} ${y.toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}`); svg.classList.add("zoomed");
    });
    // animasi: berhenti saat tab tersembunyi / ruang tidak terlihat / halaman diganti
    if (!REDUCED.matches) {
      let last = 0, acc = 0, seen = true, clockAt = 0;
      const io = "IntersectionObserver" in window ? new IntersectionObserver(([en]) => { seen = en.isIntersecting; }) : null;
      if (io) io.observe(svg);
      const frame = (t) => {
        if (!svg.isConnected && last) { if (io) io.disconnect(); return; }
        const dt = last ? Math.min(0.1, (t - last) / 1000) : 0; last = t;
        if (seen && !document.hidden && dt) {
          for (const c of crew) stepCrew(c.st, c.key, dt);
          boardAt += dt; clockAt += dt; if (clockAt > 30) { clockAt = 0; setClock(); }
          if (boardMsgs.length > 1 && boardAt > 6) { boardAt = 0; boardI++; setBoard(boardI % 2 ? 1 + ((boardI - 1) / 2) % (boardMsgs.length - 1) : 0); }
          place(dt); acc += dt; if (acc > 0.2) { acc = 0; sortScene(); }
          talkAt += dt;
          if (talk && talkAt > 3.4) { bubbles.replaceChildren(); talk = null; }
          if (!talk && talkAt > 5.5) { talkAt = 0; nextBubble(); }
          placeBubble(); stepPapers(dt);
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }
    return svg;
  }
  window.OnivLaOffice = { svg: officeSvg, colors: DESK_COLOR };
})();
