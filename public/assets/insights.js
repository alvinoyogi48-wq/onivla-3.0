/* Business Insights: pencarian, kategori, perusahaan, urutan, dan paginasi "muat lebih banyak".
   Filter disinkronkan ke URL (?q=&k=&p=&sort=) sehingga bisa dibagikan. Artikel terbaru tampil sebagai sorotan. */
(() => {
  "use strict";
  const { api, h, insightCard, chips, empty, errorBox } = window.OnivLa;
  const $ = (id) => document.getElementById(id);
  const grid = $("grid"), count = $("count"), more = $("more"), input = $("q");
  const fCo = $("f-co"), fSort = $("f-sort"), reset = $("f-reset");
  const PER = 12;
  const p = new URLSearchParams(location.search);
  const st = { q: p.get("q") || "", k: p.get("k") || "", p: p.get("p") || "", sort: p.get("sort") || "newest", page: 1, pages: 1, total: 0, all: 0 };
  input.value = st.q;
  let seq = 0;

  const filtered = () => !!(st.q || st.k || st.p);
  function sync() {
    const u = new URL(location.href);
    for (const [k, v] of [["q", st.q], ["k", st.k], ["p", st.p], ["sort", st.sort === "newest" ? "" : st.sort]]) v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
    history.replaceState(null, "", u);
    reset.hidden = !filtered();
  }
  function query(page) {
    const u = new URLSearchParams({ page: String(page), limit: String(PER), sort: st.sort });
    if (st.q) u.set("q", st.q);
    if (st.k) u.set("category", st.k);
    if (st.p) u.set("company", st.p);
    return "/api/insights?" + u;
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
      const cards = r.data.map(insightCard);
      // Sorotan: artikel terbaru dibuat lebar, hanya di tampilan awal tanpa filter.
      if (!append && !filtered() && st.sort === "newest" && cards.length >= 2) cards[0].classList.add("featured");
      if (append) grid.append(...cards);
      else grid.replaceChildren(...(cards.length ? cards : [st.all
        ? empty("Tidak ada artikel yang cocok", "Coba kata kunci lain, pilih kategori berbeda, atau reset filter.")
        : empty("Artikel segera hadir", "Analisis bisnis bersumber akan terbit di sini setelah dipublikasikan.")]));
      const shown = grid.querySelectorAll(".in-card").length;
      count.textContent = st.all ? `Menampilkan ${shown} dari ${st.total} artikel` : "";
      more.hidden = st.page >= st.pages;
    } catch {
      if (my === seq && !append) grid.replaceChildren(errorBox("artikel"));
    } finally { more.disabled = false; grid.removeAttribute("aria-busy"); }
  }
  const apply = () => { sync(); load(); };

  api("/api/insights/facets").then((f) => {
    st.all = f.total;
    if (st.k && !f.categories.some((x) => x.name === st.k)) st.k = "";
    if (f.categories.length) {
      $("cat-strip").hidden = false;
      const host = $("cats");
      chips(host, f.categories.map((x) => x.name), "Semua", (v) => { st.k = v; apply(); }, st.k);
      host.querySelectorAll(".chip").forEach((b, i) => { if (i) { const x = f.categories[i - 1]; b.replaceChildren(x.name, h("span", { class: "n", text: String(x.count) })); } });
    }
    if (f.companies.length) { $("co-wrap").hidden = false; for (const c of f.companies) fCo.append(h("option", { value: c.name, text: `${c.name} (${c.count})` })); }
    if (st.p && !f.companies.some((x) => x.name === st.p)) st.p = "";
    fCo.value = st.p;
    if (![...fSort.options].some((o) => o.value === st.sort)) st.sort = "newest";
    fSort.value = st.sort;
    apply();
  }).catch(() => { grid.replaceChildren(errorBox("artikel")); });

  fCo.addEventListener("change", () => { st.p = fCo.value; apply(); });
  fSort.addEventListener("change", () => { st.sort = fSort.value; apply(); });
  more.addEventListener("click", () => load(true));
  reset.addEventListener("click", () => {
    Object.assign(st, { q: "", k: "", p: "" }); input.value = ""; fCo.value = "";
    $("cats").querySelectorAll(".chip").forEach((b, i) => b.setAttribute("aria-pressed", String(i === 0)));
    apply();
  });
  let t = 0;
  input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { st.q = input.value.trim(); apply(); }, 250); });
  $("search-form").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(t); st.q = input.value.trim(); apply(); input.blur(); });
})();
