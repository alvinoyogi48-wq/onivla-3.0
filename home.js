/* Beranda: perusahaan unggulan, video terbaru, insight terbaru — semua dari API (tanpa data dummy). */
(() => {
  "use strict";
  const { api, companyCard, videoCard, insightCard, empty, errorBox } = window.ONIVLA;
  const fill = (id, nodes, emptyMsg) => { const host = document.getElementById(id); if (!host) return; host.replaceChildren(...(nodes.length ? nodes : [emptyMsg])); };

  api("/api/companies?featured=1&limit=10")
    .then((f) => (f.length ? f : api("/api/companies?limit=10")))
    .then((list) => fill("featured", list.map(companyCard), empty("Direktori sedang disiapkan", "Profil perusahaan terverifikasi akan tampil di sini setelah dipublikasikan.")))
    .catch(() => fill("featured", [], errorBox("perusahaan")));

  api("/api/videos?limit=3")
    .then((v) => fill("home-videos", v.map(videoCard), empty("Dokumenter segera hadir", "Video ONIVLA Originals akan tayang di sini.")))
    .catch(() => fill("home-videos", [], errorBox("video")));

  api("/api/insights?limit=3")
    .then((i) => fill("home-insights", i.map(insightCard), empty("Artikel segera hadir", "Analisis bisnis bersumber akan terbit di sini.")))
    .catch(() => fill("home-insights", [], errorBox("artikel")));
})();
