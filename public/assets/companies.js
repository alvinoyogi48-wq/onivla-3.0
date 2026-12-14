/* Direktori perusahaan: pencarian + filter industri, disinkronkan ke URL (?q=&c=). */
(() => {
  "use strict";
  const { api, companyCard, chips, empty, errorBox } = window.OnivLa;
  const grid = document.getElementById("grid"), count = document.getElementById("count");
  const input = document.getElementById("q"), form = document.getElementById("search-form"), host = document.getElementById("industries");
  const params = new URLSearchParams(location.search);
  let all = [], cat = params.get("c") || "", q = params.get("q") || "";
  input.value = q;

  const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  function sync() {
    const u = new URL(location.href);
    q ? u.searchParams.set("q", q) : u.searchParams.delete("q");
    cat ? u.searchParams.set("c", cat) : u.searchParams.delete("c");
    history.replaceState(null, "", u);
  }
  function draw() {
    const nq = norm(q);
    const rows = all.filter((c) => (!cat || c.category === cat) && (!nq || norm(`${c.name} ${c.category} ${c.description} ${c.products}`).includes(nq)));
    count.textContent = all.length ? `${rows.length} dari ${all.length} perusahaan` : "";
    grid.replaceChildren(...(rows.length ? rows.map(companyCard) : [all.length
      ? empty("Tidak ada hasil", "Coba kata kunci lain atau pilih semua industri.")
      : empty("Direktori sedang disiapkan", "Profil perusahaan terverifikasi akan tampil di sini setelah dipublikasikan.")]));
  }

  api("/api/companies").then((list) => {
    all = list;
    const cats = [...new Set(list.map((c) => c.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
    if (cat && !cats.includes(cat)) cat = "";
    chips(host, cats, "Semua industri", (v) => { cat = v; sync(); draw(); }, cat);
    draw();
  }).catch(() => { grid.replaceChildren(errorBox("direktori")); });

  let t = 0;
  input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { q = input.value.trim(); sync(); draw(); }, 120); });
  form.addEventListener("submit", (e) => { e.preventDefault(); q = input.value.trim(); sync(); draw(); input.blur(); });
})();
