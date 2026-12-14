/* ONIVLA Originals: grid video, filter kategori, tautan langsung ?v=<id>. */
(() => {
  "use strict";
  const { api, videoCard, chips, empty, errorBox, openPlayer } = window.ONIVLA;
  const grid = document.getElementById("grid"), count = document.getElementById("count"), host = document.getElementById("cats");
  let all = [], cat = "";
  function draw() {
    const rows = all.filter((v) => !cat || v.category === cat);
    count.textContent = all.length ? `${rows.length} video` : "";
    grid.replaceChildren(...(rows.length ? rows.map(videoCard) : [empty(all.length ? "Tidak ada video di kategori ini" : "Dokumenter segera hadir", all.length ? "Pilih kategori lain." : "Video ONIVLA Originals akan tayang di sini setelah dipublikasikan.")]));
  }
  api("/api/videos").then((list) => {
    all = list;
    const cats = [...new Set(list.map((v) => v.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
    chips(host, cats, "Semua", (v) => { cat = v; draw(); });
    draw();
    const id = new URLSearchParams(location.search).get("v");
    const v = id && list.find((x) => x.id === id);
    if (v) openPlayer(v);
  }).catch(() => grid.replaceChildren(errorBox("video")));
})();
