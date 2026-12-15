/* OnivLa — halaman publik Kantor AI: ruang kantor bergerak + status nyata dari /api/kantor (hanya data aman). */
(() => {
  "use strict";
  const { api, h, empty, errorBox } = window.OnivLa;
  const $ = (id) => document.getElementById(id);
  const DESC = {
    perencana: "Mencari perusahaan yang sedang ramai dan menyusun ide konten mingguan.",
    periset: "Menyusun draft profil perusahaan dari Wikipedia dan situs resmi, lengkap dengan sumber.",
    pemeriksa: "Mengecek fakta, angka, dan sumber setiap draft; hanya yang lolos semua cek boleh terbit otomatis.",
    penulis: "Menulis 1 artikel per hari dari profil yang sudah terbit, plus naskah video pendek.",
    sosmed: "Memantau YouTube tiap jam dan memasang video baru ke OnivLa Originals.",
  };
  const ago = (s) => {
    const t = Date.parse(s || ""); if (!t) return "belum ada catatan";
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (m < 60) return m <= 1 ? "baru saja" : `${m} menit lalu`;
    const hr = Math.round(m / 60); if (hr < 24) return `${hr} jam lalu`;
    const d = Math.round(hr / 24); return d < 30 ? `${d} hari lalu` : new Date(t).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  };
  const color = (k) => (window.OnivLaOffice && window.OnivLaOffice.colors[k]) || "#e32636";
  const statusChip = (d) => h("span", { class: "kp-status" + (d.status === "kerja" ? " on" : ""), text: d.status === "kerja" ? d.label : "Istirahat" });

  function detail(d) {
    $("kp-detail").replaceChildren(
      h("div", { class: "kp-detail-head" }, h("span", { class: "kp-dot", "data-k": d.key }), h("b", { text: `${d.name} · ${d.role}` }), statusChip(d)),
      d.status === "kerja" && d.doing ? h("p", {}, h("b", { text: "Sedang: " }), d.doing) : null,
      h("p", { text: DESC[d.key] || d.job }),
      h("p", { class: "muted", text: `${d.week} tugas dalam 7 hari · terakhir ${ago(d.last_at)}` }));
  }

  function draw(data) {
    const p = data.published;
    $("kp-stats").replaceChildren(...[[data.week, "tugas tim 7 hari"], [p.companies, "profil terbit"], [p.videos, "video"], [p.insights, "artikel"]]
      .map(([n, l]) => h("li", {}, h("b", { text: Number(n || 0).toLocaleString("id-ID") }), h("span", { text: l }))));

    let sel = (data.desks.find((d) => d.status === "kerja") || data.desks[0] || {}).key;
    const pick = (k) => {
      sel = k; const d = data.desks.find((x) => x.key === k);
      if (d) detail(d);
      else if (k === "alvino") $("kp-detail").replaceChildren(h("div", { class: "kp-detail-head" }, h("span", { class: "kp-dot", "data-k": "alvino" }), h("b", { text: "Alvino · Pemandu OnivLa" })),
        h("p", { text: "Wajah OnivLa dan pemimpin kantor ini. Alvino meninjau hasil kerja tim dan bisa menahan draft sebelum terbit." }));
      for (const [key, el] of Object.entries(svg._desks || {})) el.querySelector(".desk-hit").setAttribute("fill-opacity", key === k ? 0.16 : 0);
      for (const c of document.querySelectorAll(".kp-card")) c.setAttribute("aria-pressed", String(c.dataset.k === k));
    };
    const svg = window.OnivLaOffice.svg({ desks: data.desks, fresh: data.fresh, bubbles: data.bubbles, headlines: data.headlines }, { sel, pick, bossLabel: "Pemandu" });
    svg.setAttribute("aria-label", "Ruang kantor AI OnivLa: Alvino dan lima karyawan AI");
    $("kp-office").replaceChildren(svg);

    $("kp-crew").replaceChildren(...data.desks.map((d) => h("button", { class: "kp-card", type: "button", "data-k": d.key, "aria-pressed": "false", onclick: () => { pick(d.key); $("kp-office").scrollIntoView({ behavior: "smooth", block: "center" }); } },
      h("span", { class: "kp-avatar", "data-k": d.key, "aria-hidden": "true", text: d.name[0] }),
      h("span", { class: "kp-card-body" }, h("b", { text: d.name }), h("small", { text: d.role }), h("span", { class: "kp-card-desc", text: DESC[d.key] || d.job })),
      statusChip(d))));
    pick(sel);

    $("kp-activity").replaceChildren(...(data.activity.length ? data.activity.map((a) => h("li", {},
      h("span", { class: "kp-dot", "data-k": a.desk, "aria-hidden": "true" }),
      h("span", {}, h("b", { text: a.name }), ` ${a.verb} `, h("a", { href: a.url, text: a.title })),
      h("small", { class: "muted", text: ago(a.at) })))
      : [h("li", { class: "kp-empty" }, empty("Belum ada hasil yang terbit", "Hasil kerja tim muncul di sini setelah disetujui dan diterbitkan."))]));
  }

  async function load() {
    try { draw(await api("/api/kantor")); }
    catch { $("kp-office").replaceChildren(errorBox("ruang kantor")); }
  }
  load();
  setInterval(() => { if (!document.hidden) api("/api/kantor").then((d) => {
    // Perbarui status tanpa menggambar ulang ruang (posisi karakter tetap).
    for (const x of d.desks) { const c = document.querySelector(`.kp-card[data-k="${x.key}"] .kp-status`); if (c) { c.textContent = x.status === "kerja" ? x.label : "Istirahat"; c.classList.toggle("on", x.status === "kerja"); } }
  }).catch(() => {}); }, 120000);
})();
