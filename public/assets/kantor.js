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
    $("kp-detail").replaceChildren(...[ // replaceChildren menulis null sebagai teks "null": buang yang kosong
      h("div", { class: "kp-detail-head" }, h("span", { class: "kp-dot", "data-k": d.key }), h("b", { text: `${d.name} · ${d.role}` }), statusChip(d)),
      d.status === "kerja" && d.doing ? h("p", {}, h("b", { text: "Sedang: " }), d.doing) : null,
      h("p", { text: DESC[d.key] || d.job }),
      h("p", { class: "muted", text: `${d.week} tugas dalam 7 hari · terakhir ${ago(d.last_at)}` })].filter(Boolean));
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

  // ---------- jadwal kerja (WIB) ----------
  const WIB = 7 * 3600e3;
  const dayKey = (t) => new Date(t + WIB).toISOString().slice(0, 10);
  const when = (iso) => {
    const t = Date.parse(iso || ""); if (!t) return "";
    const d = new Date(t + WIB), jam = `${String(d.getUTCHours()).padStart(2, "0")}.${String(d.getUTCMinutes()).padStart(2, "0")}`;
    const today = dayKey(Date.now()), tom = dayKey(Date.now() + 864e5), k = dayKey(t);
    const hari = k === today ? "hari ini" : k === tom ? "besok" : d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
    return `${hari}, ${jam} WIB`;
  };
  const inMin = (iso) => { const m = Math.round((Date.parse(iso) - Date.now()) / 60000); return m <= 0 ? "sebentar lagi" : m < 60 ? `${m} menit lagi` : `${Math.floor(m / 60)} jam ${m % 60} menit lagi`; };
  function jadwal(data) {
    const list = data.jadwal || [], names = Object.fromEntries((data.desks || []).map((d) => [d.key, d.name]));
    if (!list.length) { $("kp-jadwal").replaceChildren(h("li", { class: "kp-empty" }, empty("Jadwal belum tersedia", "Coba muat ulang halaman sebentar lagi."))); $("kp-next").replaceChildren(); return; }
    const up = list.filter((x) => x.aktif && x.rutin !== "jam" && x.next_at).sort((a, b) => Date.parse(a.next_at) - Date.parse(b.next_at))[0];
    $("kp-next").replaceChildren(...(up ? [h("span", { class: "kp-dot", "data-k": up.desk, "aria-hidden": "true" }),
      h("span", {}, h("b", { text: "Berikutnya: " }), `${names[up.desk] || "Sistem"} — ${up.tugas} `), h("small", { class: "muted", text: `${when(up.next_at)} (${inMin(up.next_at)})` })] : []));
    $("kp-jadwal").replaceChildren(...list.map((x) => h("li", { class: x.aktif ? "" : "off" },
      h("span", { class: "kp-jam", text: x.rutin === "jam" ? "Tiap jam" : x.jam }),
      h("span", { class: "kp-dot", "data-k": x.desk, "aria-hidden": "true" }),
      h("span", { class: "kp-jadwal-body" }, h("b", { text: names[x.desk] || "Sistem" }), ` ${x.tugas}`,
        h("small", { class: "muted", text: x.aktif ? `${x.waktu}${x.rutin === "jam" ? "" : " · berikutnya " + when(x.next_at)}` : `${x.waktu} · sedang dijeda` })))));
  }

  async function load() {
    try { const d = await api("/api/kantor"); draw(d); jadwal(d); }
    catch { $("kp-office").replaceChildren(errorBox("ruang kantor")); }
  }
  load();
  setInterval(() => { if (!document.hidden) api("/api/kantor").then((d) => {
    // Perbarui status tanpa menggambar ulang ruang (posisi karakter tetap).
    jadwal(d);
    for (const x of d.desks) { const c = document.querySelector(`.kp-card[data-k="${x.key}"] .kp-status`); if (c) { c.textContent = x.status === "kerja" ? x.label : "Istirahat"; c.classList.toggle("on", x.status === "kerja"); } }
  }).catch(() => {}); }, 120000);
})();
