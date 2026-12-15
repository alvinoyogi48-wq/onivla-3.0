/* OnivLa Originals: sorotan (video unggulan/terbaru), filter kategori & perusahaan (?k=&p=), pop-up ?v=<id> (tautan lama). */
(() => {
  "use strict";
  const { api, h, videoCard, thumbBox, chips, empty, errorBox, openPlayer, fmtDate } = window.OnivLa;
  const $ = (id) => document.getElementById(id);
  const grid = $("grid"), count = $("count"), fCo = $("f-co");
  const params = new URLSearchParams(location.search);
  let all = [], cat = params.get("k") || "", co = params.get("p") || "";

  function sync() {
    const u = new URL(location.href);
    cat ? u.searchParams.set("k", cat) : u.searchParams.delete("k");
    co ? u.searchParams.set("p", co) : u.searchParams.delete("p");
    history.replaceState(null, "", u);
  }
  function draw() {
    const rows = all.filter((v) => (!cat || v.category === cat) && (!co || v.company === co));
    count.textContent = all.length ? `${rows.length} video` : "";
    grid.replaceChildren(...(rows.length ? rows.map(videoCard) : [empty(all.length ? "Tidak ada video untuk filter ini" : "Dokumenter segera hadir", all.length ? "Pilih kategori atau perusahaan lain." : "Video OnivLa Originals akan tayang di sini setelah dipublikasikan.")]));
  }
  function feature(v, label) {
    const page = "/originals/" + encodeURIComponent(v.id);
    const btn = h("button", { class: "vid-thumb feature-thumb" + (v.vertical ? " is-vertical" : ""), type: "button", "aria-label": "Putar video: " + v.title },
      ...thumbBox(v, "(max-width: 860px) 92vw, 760px"), h("span", { class: "play", "aria-hidden": "true", text: "▶" }), v.duration ? h("span", { class: "dur", text: v.duration }) : null);
    btn.addEventListener("click", () => openPlayer(v, btn));
    $("feature-label").textContent = label;
    $("feature").replaceChildren(btn, h("div", { class: "feature-info" },
      h("span", { class: "tag", text: [v.category, v.company].filter(Boolean).join(" · ") || "OnivLa Original" }),
      h("h2", {}, h("a", { href: page, text: v.title })),
      h("p", { class: "byline", text: [fmtDate(v.published_at || v.created_at), v.duration].filter(Boolean).join(" · ") }),
      v.description ? h("p", { class: "desc", text: v.description }) : null,
      h("div", { class: "video-acts" }, h("button", { class: "btn", type: "button", text: "▶ Putar", onclick: () => openPlayer(v, btn) }), h("a", { class: "btn ghost", href: page, text: "Halaman video" }))));
    $("feature-sec").hidden = false;
  }

  api("/api/videos").then((list) => {
    all = list;
    if (list.length) { const f = list.find((v) => v.featured); feature(f || list[0], f ? "Sorotan" : "Terbaru"); }
    const cats = [...new Set(list.map((v) => v.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
    if (cat && !cats.includes(cat)) cat = "";
    chips($("cats"), cats, "Semua", (v) => { cat = v; sync(); draw(); }, cat);
    const cos = [...new Set(list.map((v) => v.company).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
    if (co && !cos.includes(co)) co = "";
    if (cos.length > 1) { $("co-bar").hidden = false; for (const c of cos) fCo.append(h("option", { value: c, text: c })); fCo.value = co; }
    fCo.addEventListener("change", () => { co = fCo.value; sync(); draw(); });
    draw();
    const id = params.get("v");
    const v = id && list.find((x) => x.id === id);
    if (v) openPlayer(v);
  }).catch(() => grid.replaceChildren(errorBox("video")));
})();
