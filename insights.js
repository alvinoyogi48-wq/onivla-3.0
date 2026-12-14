/* Business Insights: daftar artikel + filter kategori. */
(() => {
  "use strict";
  const { api, insightCard, chips, empty, errorBox } = window.ONIVLA;
  const grid = document.getElementById("grid"), count = document.getElementById("count"), host = document.getElementById("cats");
  let all = [], cat = "";
  function draw() {
    const rows = all.filter((i) => !cat || i.category === cat);
    count.textContent = all.length ? `${rows.length} artikel` : "";
    grid.replaceChildren(...(rows.length ? rows.map(insightCard) : [empty(all.length ? "Tidak ada artikel di kategori ini" : "Artikel segera hadir", all.length ? "Pilih kategori lain." : "Analisis bisnis bersumber akan terbit di sini setelah dipublikasikan.")]));
  }
  api("/api/insights").then((list) => {
    all = list;
    const cats = [...new Set(list.map((i) => i.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
    chips(host, cats, "Semua", (v) => { cat = v; draw(); });
    draw();
  }).catch(() => grid.replaceChildren(errorBox("artikel")));
})();
