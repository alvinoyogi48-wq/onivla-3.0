/* Beranda OnivLa: angka nyata, industri, perusahaan unggulan, video & insight terbaru — semua dari API (tanpa data dummy). */
(() => {
  "use strict";
  const { api, h, companyCard, videoCard, insightCard, empty, errorBox } = window.OnivLa;
  const fill = (id, nodes, emptyMsg) => { const host = document.getElementById(id); if (!host) return; host.replaceChildren(...(nodes.length ? nodes : [emptyMsg])); };
  const fmt = (n) => n.toLocaleString("id-ID");

  // Angka pada tiga pilar: hanya ditampilkan bila > 0 (tidak ada angka karangan).
  api("/api/stats").then((s) => {
    document.querySelectorAll("[data-stat]").forEach((el) => {
      const n = Number(s[el.dataset.stat]) || 0;
      if (n > 0) el.replaceChildren(h("b", { text: fmt(n) }), el.dataset.unit);
    });
  }).catch(() => { /* angka bersifat tambahan; abaikan bila gagal */ });

  // Perusahaan: unggulan dulu, kalau belum ada pakai yang terbaru. Baris industri dari data nyata.
  api("/api/companies?limit=200")
    .then((all) => {
      const featured = all.filter((c) => c.featured);
      const list = (featured.length ? featured : all).slice(0, 10);
      fill("featured", list.map(companyCard), empty("Direktori sedang disiapkan", "Profil perusahaan terverifikasi akan tampil di sini setelah dipublikasikan."));
      const counts = new Map();
      all.forEach((c) => c.category && counts.set(c.category, (counts.get(c.category) || 0) + 1));
      const row = document.getElementById("industries");
      if (row && counts.size) {
        const cats = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "id")).slice(0, 12);
        row.replaceChildren(...cats.map(([c, n]) => h("a", { href: "/companies?c=" + encodeURIComponent(c) }, c, h("small", { text: String(n) }))));
        row.hidden = false;
      }
    })
    .catch(() => fill("featured", [], errorBox("perusahaan")));

  api("/api/videos?limit=3")
    .then((v) => fill("home-videos", v.map(videoCard), empty("Dokumenter segera hadir", "Video OnivLa Originals akan tayang di sini.")))
    .catch(() => fill("home-videos", [], errorBox("video")));

  api("/api/insights?limit=3")
    .then((i) => fill("home-insights", i.map(insightCard), empty("Artikel segera hadir", "Analisis bisnis bersumber akan terbit di sini.")))
    .catch(() => fill("home-insights", [], errorBox("artikel")));

  // Jadwal kerja Kantor AI: 4 tugas terdekat (tanpa tugas per jam), dari jadwal cron yang sama dengan halaman /kantor.
  const WIB = 7 * 3600e3, dayKey = (t) => new Date(t + WIB).toISOString().slice(0, 10);
  const hari = (t) => { const k = dayKey(t); return k === dayKey(Date.now()) ? "Hari ini" : k === dayKey(Date.now() + 864e5) ? "Besok"
    : new Date(t + WIB).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }); };
  api("/api/kantor").then((d) => {
    const names = Object.fromEntries((d.desks || []).map((x) => [x.key, x.name]));
    const up = (d.jadwal || []).filter((x) => x.aktif && x.rutin !== "jam" && x.next_at).sort((a, b) => Date.parse(a.next_at) - Date.parse(b.next_at)).slice(0, 4);
    fill("home-jadwal", up.map((x, i) => { const t = Date.parse(x.next_at);
      return h("li", { class: "jd-item" + (i === 0 ? " next" : "") },
        h("span", { class: "jd-when" }, h("b", { text: x.jam }), h("small", { text: i === 0 ? "Berikutnya · " + hari(t) : hari(t) })),
        h("span", { class: "jd-who" }, h("i", { class: "jd-dot", "data-k": x.desk, "aria-hidden": "true" }), names[x.desk] || "Sistem"),
        h("span", { class: "jd-task", text: x.tugas })); }),
      empty("Jadwal belum tersedia", "Lihat halaman Kantor AI untuk jadwal lengkap."));
  }).catch(() => fill("home-jadwal", [], errorBox("jadwal")));

  // Kedalaman 3D: kartu Alvino miring mengikuti pointer (desktop). Dimatikan untuk reduced-motion & layar sentuh.
  const stage = document.querySelector("[data-tilt]");
  const card = stage && stage.querySelector(".host-card");
  if (card && matchMedia("(hover: hover) and (pointer: fine)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let raf = 0;
    stage.addEventListener("pointermove", (e) => {
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { card.style.setProperty("--ry", (x * 14).toFixed(2) + "deg"); card.style.setProperty("--rx", (-y * 10).toFixed(2) + "deg"); });
    });
    stage.addEventListener("pointerleave", () => { card.style.setProperty("--ry", "0deg"); card.style.setProperty("--rx", "0deg"); });
  }
})();
