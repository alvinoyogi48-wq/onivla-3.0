/* ONIVLA Admin Studio — satu admin, cookie sesi HttpOnly (token tidak disimpan di browser). Semua teks via textContent. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v; else if (k === "text") el.textContent = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const toast = (s) => { const t = $("toast"); t.textContent = s; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3200); };
  const banner = (msg, kind = "") => { const b = $("banner"); b.textContent = msg; b.className = "banner " + kind; };

  async function api(path, method = "GET", body) {
    const init = { method, credentials: "same-origin", headers: {} };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) { init.body = JSON.stringify(body); init.headers["content-type"] = "application/json"; }
    const r = await fetch(path, init);
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !(path === "/api/admin/session" && method === "POST")) { showLogin(); throw new Error("Sesi berakhir. Masuk kembali."); }
    if (!r.ok || !j.ok) { const e = new Error(j.error || `HTTP ${r.status}`); e.data = j; e.status = r.status; throw e; }
    return j;
  }

  const TYPES = {
    companies: { label: "perusahaan", title: "name", fields: [
      ["name", "Nama perusahaan", "text", { req: 1 }], ["category", "Industri", "text", { req: 1, list: "cats" }],
      ["description", "Deskripsi singkat", "textarea", { req: 1, hint: "Maks 2000 karakter. Hanya fakta yang bersumber." }],
      [["initial", "Inisial (maks 3)", "text"], ["year", "Tahun berdiri", "text"]],
      [["founder", "Pendiri", "text"], ["founded_city", "Kota berdiri", "text"]],
      [["headquarters", "Kantor pusat", "text"], ["country", "Negara", "text"]],
      ["website", "Situs resmi (https)", "url"], ["products", "Produk / layanan", "text"],
      ["logo_url", "Logo", "image"], ["cover_url", "Cover / banner", "image"],
      ["story", "Kisah / sejarah", "textarea", { tall: 1, hint: "Pisahkan paragraf dengan baris kosong. '## Judul' untuk subjudul, '- ' untuk poin." }],
      ["business_model", "Model bisnis", "textarea"], ["key_facts", "Fakta penting", "textarea", { hint: "Satu fakta per baris." }],
      ["sources", "Sumber referensi (wajib untuk terbit)", "textarea", { hint: "Satu per baris: Judul | https://url" }],
      ["featured", "Tampilkan di Beranda (unggulan)", "check"],
    ] },
    videos: { label: "video", title: "title", fields: [
      ["title", "Judul video", "text", { req: 1 }], [["company", "Perusahaan", "text"], ["category", "Kategori", "text", { list: "cats" }]],
      ["description", "Deskripsi", "textarea"], ["url", "URL video (YouTube https, atau unggah MP4/WebM)", "video"],
      ["thumbnail_url", "Thumbnail (opsional; YouTube otomatis)", "image"], [["duration", "Durasi (mis. 12:40)", "text"], ["published_at", "Tanggal tayang", "date"]],
      ["featured", "Unggulan", "check"],
    ] },
    insights: { label: "artikel", title: "title", fields: [
      ["title", "Judul", "text", { req: 1 }], ["summary", "Ringkasan (maks 400)", "textarea"],
      ["body", "Isi artikel", "textarea", { req: 1, tall: 1, hint: "Paragraf dipisah baris kosong. '## Subjudul', '- poin'." }],
      [["category", "Kategori", "text", { list: "cats" }], ["company", "Perusahaan terkait (nama persis)", "text"]],
      ["cover_url", "Gambar sampul", "image"], ["sources", "Sumber referensi (wajib untuk terbit)", "textarea", { hint: "Satu per baris: Judul | https://url" }],
      ["source", "URL sumber utama (opsional)", "url"], ["published_at", "Tanggal terbit", "date"],
    ] },
  };
  const state = { view: "overview", data: { companies: [], videos: [], insights: [] }, filter: "all", q: "", mediaKind: "images/" };
  const view = () => $("view");

  // ---------- sesi ----------
  function showLogin() { $("logout").hidden = true; if (!$("login").open) $("login").showModal(); }
  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("login-err").textContent = "";
    try {
      await api("/api/admin/session", "POST", { token: $("token").value });
      $("token").value = ""; $("login").close(); await boot();
    } catch (err) { $("login-err").textContent = err.message; }
  });
  $("logout").addEventListener("click", async () => { try { await api("/api/admin/session", "DELETE"); } catch { /* sudah keluar */ } location.reload(); });

  async function loadAll() {
    const [c, v, i] = await Promise.all(["companies", "videos", "insights"].map((t) => api("/api/admin/" + t)));
    state.data = { companies: c.data, videos: v.data, insights: i.data };
  }
  async function boot() {
    try {
      await api("/api/admin/session");
      $("logout").hidden = false;
      await loadAll();
      render();
    } catch (e) {
      if (e.status && e.status !== 401) banner(e.message, "bad");
      else if (!e.status) banner("Tidak dapat terhubung ke API.", "bad");
    }
  }

  // ---------- navigasi ----------
  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]"); if (!b) return;
    state.view = b.dataset.view; state.filter = "all"; state.q = "";
    document.querySelectorAll("#tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    render();
  });
  function render() {
    banner("");
    if (state.view === "overview") return renderOverview();
    if (state.view === "media") return renderMedia();
    return renderList(state.view);
  }

  // ---------- ringkasan ----------
  async function renderOverview() {
    const cnt = (t, s) => state.data[t].filter((x) => x.status === s).length;
    let health = null;
    try { health = await (await fetch("/api/health")).json(); } catch { /* offline */ }
    view().replaceChildren(
      h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Control room" }), h("h2", { text: "Ringkasan" }))),
      h("div", { class: "stats" }, ...["companies", "videos", "insights"].map((t) => h("div", { class: "stat" },
        h("small", { text: TYPES[t].label }), h("b", { text: String(state.data[t].length) }), h("span", { text: `${cnt(t, "published")} terbit · ${cnt(t, "draft")} draft · ${cnt(t, "archived")} arsip` }))),
        h("div", { class: "stat" }, h("small", { text: "API / Database" }), h("b", { text: health && health.ok ? (health.db ? "OK" : "DB ✗") : "✗" }), h("span", { text: health ? "versi " + health.version : "tidak terjangkau" }))),
      h("div", { class: "panel" }, h("h3", { text: "Alur kerja konten" }),
        h("ul", {}, h("li", { text: "Simpan sebagai Draft → periksa fakta dan sumber → ubah ke Published." }),
          h("li", { text: "Perusahaan dan artikel tidak bisa terbit tanpa minimal satu sumber (https)." }),
          h("li", { text: "Video tidak bisa terbit tanpa URL. Gambar: unggah di tab Gambar & media atau langsung pada formulir." }),
          h("li", { text: "Jangan menulis angka, pendiri, atau data keuangan yang belum diverifikasi." }))),
      h("div", { class: "panel" }, h("h3", { text: "Keamanan" }), h("p", { class: "muted small", text: "Sesi berlaku 8 jam lewat cookie HttpOnly. Percobaan token salah dibatasi. Disarankan menambah Cloudflare Access pada /admin dan /api/admin/*." })));
  }

  // ---------- daftar ----------
  function renderList(type) {
    const T = TYPES[type];
    const all = state.data[type];
    const rows = all.filter((x) => (state.filter === "all" || x.status === state.filter) && (!state.q || (`${x.name || x.title} ${x.category || ""} ${x.company || ""}`).toLowerCase().includes(state.q.toLowerCase())));
    const search = h("input", { type: "search", placeholder: "Cari…", value: state.q, "aria-label": "Cari" });
    search.addEventListener("input", () => { state.q = search.value; const pos = search.selectionStart; renderList(type); const s = view().querySelector("input[type=search]"); s.focus(); s.setSelectionRange(pos, pos); });
    const seg = h("div", { class: "seg", role: "group", "aria-label": "Filter status" }, ...[["all", "Semua"], ["draft", "Draft"], ["published", "Terbit"], ["archived", "Arsip"]].map(([k, l]) =>
      h("button", { type: "button", "aria-pressed": String(state.filter === k), text: l, onclick: () => { state.filter = k; renderList(type); } })));
    view().replaceChildren(
      h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: `${all.length} total` }), h("h2", { text: T.label[0].toUpperCase() + T.label.slice(1) })),
        h("button", { class: "btn", type: "button", text: "+ Tambah " + T.label, onclick: () => openEditor(type) })),
      h("div", { class: "toolbar" }, search, seg),
      h("div", { class: "list" }, ...(rows.length ? rows.map((x) => rowFor(type, x)) : [h("p", { class: "muted", text: "Belum ada data pada filter ini." })])));
  }
  function rowFor(type, x) {
    const T = TYPES[type];
    const next = x.status === "published" ? ["draft", "Jadikan draft"] : ["published", "Terbitkan"];
    const meta = [x.category, x.company, x.id].filter(Boolean);
    const act = (label, fn, cls = "btn ghost sm") => h("button", { class: cls, type: "button", text: label, onclick: fn });
    return h("div", { class: "row" },
      h("div", {}, h("h3", {}, x[T.title], x.featured ? h("span", { class: "star", text: " ★" }) : null),
        h("div", { class: "meta" }, h("span", { class: "badge " + x.status, text: x.status === "published" ? "terbit" : x.status }), ...meta.map((m) => h("span", { text: m })))),
      h("div", { class: "acts" }, act("Edit", () => openEditor(type, x)), act(next[1], () => setStatus(type, x, next[0]), "btn sm"),
        x.status !== "archived" ? act("Arsipkan", () => setStatus(type, x, "archived")) : null,
        act("Hapus", () => remove(type, x), "btn danger sm")));
  }
  async function setStatus(type, x, status) {
    try { await api(`/api/admin/${type}/${encodeURIComponent(x.id)}`, "PATCH", { status }); await loadAll(); render(); toast("Status diubah: " + status); }
    catch (e) { toast(e.message); }
  }
  async function remove(type, x) {
    if (!confirm(`Hapus permanen "${x[TYPES[type].title]}"? Pertimbangkan Arsipkan.`)) return;
    try { await api(`/api/admin/${type}/${encodeURIComponent(x.id)}`, "DELETE"); await loadAll(); render(); toast("Dihapus."); }
    catch (e) { toast(e.message); }
  }

  // ---------- editor ----------
  let editing = null, editType = "";
  function sourcesText(x) { return (x.sources_list || []).map((s) => `${s.title} | ${s.url}`).join("\n"); }
  function fieldEl(def, item) {
    const [name, label, kind, o = {}] = def;
    let val = item ? item[name] ?? "" : "";
    if (name === "sources" && item) val = sourcesText(item);
    const wrap = h("label", { class: "field" + (kind === "check" ? " check" : "") });
    if (kind === "check") { wrap.append(h("input", { type: "checkbox", name, checked: item && item[name] ? true : null }), label); return wrap; }
    wrap.append(label + (o.req ? " *" : ""));
    let input;
    if (kind === "textarea") input = h("textarea", { name, required: o.req ? true : null, class: o.tall ? "tall" : null }, String(val));
    else input = h("input", { name, type: kind === "image" || kind === "video" ? "text" : kind, value: String(val), required: o.req ? true : null, list: o.list || null, inputmode: kind === "url" || kind === "image" || kind === "video" ? "url" : null, autocomplete: "off" });
    if (kind === "textarea") input.value = String(val);
    wrap.append(input);
    if (o.hint) wrap.append(h("small", { text: o.hint }));
    if (kind === "image" || kind === "video") {
      const prev = h("img", { alt: "", hidden: true });
      const sync = () => { if (kind === "image" && input.value && /^(https:\/\/|\/media\/)/.test(input.value)) { prev.src = input.value; prev.hidden = false; } else prev.hidden = true; };
      const file = h("input", { type: "file", accept: kind === "image" ? "image/jpeg,image/png,image/webp,image/avif" : "video/mp4,video/webm,video/quicktime,image/*", "aria-label": "Unggah " + label });
      file.addEventListener("change", async () => {
        if (!file.files[0]) return;
        file.disabled = true;
        try { const fd = new FormData(); fd.append("file", file.files[0]); const j = await api("/api/admin/media", "POST", fd); input.value = j.path; sync(); toast("Terunggah ke R2."); }
        catch (e) { toast(e.message); } finally { file.disabled = false; file.value = ""; }
      });
      input.addEventListener("input", sync); sync();
      wrap.append(h("div", { class: "upload" }, prev, file));
    }
    return wrap;
  }
  function openEditor(type, item) {
    editing = item || null; editType = type;
    const T = TYPES[type];
    $("editor-kind").textContent = item ? "Edit " + T.label : "Tambah " + T.label;
    $("editor-h").textContent = item ? item[T.title] : "Entri baru";
    $("editor-err").textContent = "";
    const cats = [...new Set(state.data[type].map((x) => x.category).filter(Boolean))];
    const f = $("fields"); f.replaceChildren();
    f.append(h("datalist", { id: "cats" }, ...cats.map((c) => h("option", { value: c }))));
    if (!item) f.append(h("label", { class: "field" }, "ID / slug (opsional)", h("input", { name: "id", pattern: "[a-z0-9-]+", placeholder: "otomatis dari judul", autocomplete: "off" }), h("small", { text: "huruf kecil, angka, tanda hubung" })));
    for (const d of T.fields) f.append(Array.isArray(d[0]) ? h("div", { class: "pair" }, ...d.map((x) => fieldEl(x, item))) : fieldEl(d, item));
    const st = h("select", { name: "status" }, ...[["draft", "Draft (belum tampil)"], ["published", "Published (tampil di situs)"], ["archived", "Archived"]].map(([v, l]) => h("option", { value: v, text: l, selected: (item ? item.status : "draft") === v ? true : null })));
    f.prepend(h("label", { class: "field" }, "Status", st));
    $("editor").showModal();
  }
  $("editor-close").onclick = $("editor-cancel").onclick = () => $("editor").close();
  $("editor-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget), body = {};
    for (const [k, v] of fd.entries()) if (k !== "id" || v) body[k] = v;
    const T = TYPES[editType];
    const flat = T.fields.flatMap((d) => (Array.isArray(d[0]) ? d : [d]));
    for (const d of flat) if (d[2] === "check") body[d[0]] = !!fd.get(d[0]);
    const btn = $("editor-save"); btn.disabled = true; $("editor-err").textContent = "";
    try {
      await api(`/api/admin/${editType}` + (editing ? "/" + encodeURIComponent(editing.id) : ""), editing ? "PUT" : "POST", body);
      $("editor").close(); await loadAll(); render(); toast("Tersimpan.");
    } catch (err) { $("editor-err").textContent = (err.data && err.data.errors ? err.data.errors.join(" • ") : err.message); }
    finally { btn.disabled = false; }
  });

  // ---------- media ----------
  async function renderMedia() {
    const kind = state.mediaKind;
    const file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime", "aria-label": "Unggah media" });
    file.addEventListener("change", async () => {
      if (!file.files[0]) return;
      try { const fd = new FormData(); fd.append("file", file.files[0]); const j = await api("/api/admin/media", "POST", fd); state.mediaKind = j.key.startsWith("videos/") ? "videos/" : "images/"; toast("Terunggah: " + j.path); renderMedia(); }
      catch (e) { toast(e.message); }
    });
    const seg = h("div", { class: "seg" }, ...[["images/", "Gambar"], ["videos/", "Video"]].map(([k, l]) => h("button", { type: "button", "aria-pressed": String(kind === k), text: l, onclick: () => { state.mediaKind = k; renderMedia(); } })));
    view().replaceChildren(h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Cloudflare R2" }), h("h2", { text: "Gambar & media" }))),
      h("div", { class: "toolbar" }, seg, file), h("p", { class: "muted small", text: "Gambar maks 8 MB (JPEG/PNG/WebP/AVIF). Video langsung maks 25 MB; untuk video panjang gunakan tautan YouTube." }), h("div", { class: "media-grid", id: "mg" }, "Memuat…"));
    try {
      const j = await api("/api/admin/media?prefix=" + encodeURIComponent(kind));
      const g = $("mg"); g.replaceChildren();
      if (!j.data.length) g.append(h("p", { class: "muted", text: "Belum ada berkas." }));
      for (const m of j.data) g.append(h("div", { class: "media-item" },
        kind === "images/" ? h("img", { src: m.path, alt: "", loading: "lazy" }) : h("div", { class: "vph", text: "VIDEO" }),
        h("div", { class: "mi" }, h("span", { text: `${(m.size / 1024).toFixed(0)} KB` }), h("div", {},
          h("button", { class: "btn ghost sm", type: "button", text: "Salin", onclick: async () => { try { await navigator.clipboard.writeText(m.path); toast("Path disalin: " + m.path); } catch { prompt("Salin path:", m.path); } } }),
          h("button", { class: "btn danger sm", type: "button", text: "Hapus", onclick: () => delMedia(m) })))));
    } catch (e) { banner(e.message, "bad"); }
  }
  // DELETE sebenarnya (dipisah agar jelas penanganan 409 "masih dipakai")
  async function delMedia(m) {
    if (!confirm("Hapus berkas ini dari R2?")) return;
    const url = "/api/admin/media/" + m.key.split("/").map(encodeURIComponent).join("/");
    try { await api(url, "DELETE"); toast("Dihapus."); renderMedia(); }
    catch (e) {
      if (e.status === 409 && confirm("Berkas masih dipakai konten. Tetap hapus paksa?")) { try { await api(url + "?force=1", "DELETE"); toast("Dihapus."); renderMedia(); } catch (e2) { toast(e2.message); } }
      else if (e.status !== 409) toast(e.message);
    }
  }

  boot();
})();
