/* Direktori perusahaan: pencarian, sektor, industri, kepemilikan, urutan, dan paginasi "muat lebih banyak".
   Filter disinkronkan ke URL (?q=&s=&c=&o=&sort=) sehingga bisa dibagikan. Data diambil per halaman dari server. */
(() => {
  "use strict";
  const { api, h, companyCard, chips, empty, errorBox } = window.OnivLa;
  const $ = (id) => document.getElementById(id);
  const grid = $("grid"), count = $("count"), more = $("more"), input = $("q");
  const fCat = $("f-cat"), fOwn = $("f-own"), fSort = $("f-sort"), reset = $("f-reset");
  const PER = 24;
  const p = new URLSearchParams(location.search);
  const st = { q: p.get("q") || "", s: p.get("s") || "", c: p.get("c") || "", o: p.get("o") || "", sort: p.get("sort") || "name", page: 1, pages: 1, total: 0, all: 0 };
  input.value = st.q;
  let seq = 0;

  function sync() {
    const u = new URL(location.href);
    for (const [k, v] of [["q", st.q], ["s", st.s], ["c", st.c], ["o", st.o], ["sort", st.sort === "name" ? "" : st.sort]]) v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
    history.replaceState(null, "", u);
    reset.hidden = !(st.q || st.s || st.c || st.o);
  }
  function query(page) {
    const u = new URLSearchParams({ page: String(page), limit: String(PER), sort: st.sort });
    if (st.q) u.set("q", st.q);
    if (st.s) u.set("sector", st.s);
    if (st.c) u.set("category", st.c);
    if (st.o) u.set("ownership", st.o);
    return "/api/companies?" + u;
  }
  async function load(append = false) {
    const my = ++seq;
    const page = append ? st.page + 1 : 1;
    more.disabled = true;
    if (!append) grid.setAttribute("aria-busy", "true");
    try {
      const r = await api(query(page), { raw: true });
      if (my !== seq) return;
      st.page = r.meta.page; st.pages = r.meta.pages; st.total = r.meta.total;
      const cards = r.data.map(companyCard);
      if (append) grid.append(...cards);
      else grid.replaceChildren(...(cards.length ? cards : [st.all
        ? empty("Tidak ada hasil", "Coba kata kunci lain, misalnya nama merek (contoh: produk yang Anda kenal), atau reset filter.")
        : empty("Direktori sedang disiapkan", "Profil perusahaan terverifikasi akan tampil di sini setelah dipublikasikan.")]));
      const shown = grid.querySelectorAll(".co-card").length;
      count.textContent = st.all ? `Menampilkan ${shown} dari ${st.total} perusahaan` : "";
      more.hidden = st.page >= st.pages;
    } catch {
      if (my === seq && !append) grid.replaceChildren(errorBox("direktori"));
    } finally { more.disabled = false; grid.removeAttribute("aria-busy"); }
  }
  const apply = () => { sync(); load(); };

  api("/api/companies/facets").then((f) => {
    st.all = f.total;
    const secs = f.sectors.filter((x) => x.count);
    if (st.s && !f.sectors.some((x) => x.slug === st.s)) st.s = "";
    if (secs.length) {
      $("sectors").hidden = false;
      const host = $("sector-chips");
      chips(host, secs.map((x) => x.slug), "Semua sektor", (v) => { st.s = v; apply(); }, st.s);
      // Label chip = nama sektor + jumlah.
      host.querySelectorAll(".chip").forEach((b, i) => { if (i) { const x = secs[i - 1]; b.replaceChildren(x.name, h("span", { class: "n", text: String(x.count) })); } });
    }
    for (const c of f.categories) fCat.append(h("option", { value: c.name, text: `${c.name} (${c.count})` }));
    if (st.c && !f.categories.some((x) => x.name === st.c)) st.c = "";
    fCat.value = st.c;
    const owns = [...(f.listed ? [{ key: "tbk", label: "Tercatat di BEI (Tbk)", count: f.listed }] : []), ...f.ownership.filter((x) => x.count)];
    if (owns.length) { $("own-wrap").hidden = false; for (const o of owns) fOwn.append(h("option", { value: o.key, text: `${o.label} (${o.count})` })); }
    if (st.o && !owns.some((x) => x.key === st.o)) st.o = "";
    fOwn.value = st.o;
    if (![...fSort.options].some((o) => o.value === st.sort)) st.sort = "name";
    fSort.value = st.sort;
    apply();
  }).catch(() => { grid.replaceChildren(errorBox("direktori")); });

  fCat.addEventListener("change", () => { st.c = fCat.value; apply(); });
  fOwn.addEventListener("change", () => { st.o = fOwn.value; apply(); });
  fSort.addEventListener("change", () => { st.sort = fSort.value; apply(); });
  more.addEventListener("click", () => load(true));
  reset.addEventListener("click", () => {
    Object.assign(st, { q: "", s: "", c: "", o: "" }); input.value = ""; fCat.value = ""; fOwn.value = "";
    $("sector-chips").querySelectorAll(".chip").forEach((b, i) => b.setAttribute("aria-pressed", String(i === 0)));
    apply();
  });
  let t = 0;
  input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { st.q = input.value.trim(); apply(); }, 250); });
  $("search-form").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(t); st.q = input.value.trim(); apply(); input.blur(); });
})();
