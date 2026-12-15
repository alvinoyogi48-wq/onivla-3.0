/* OnivLa Admin Studio — satu admin, cookie sesi HttpOnly (token tidak disimpan di browser). Semua teks via textContent. */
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
    if (r.status === 401 && !(path === "/api/admin/session" && method === "POST")) { showLogin(); const e = new Error("Sesi berakhir. Masuk kembali."); e.status = 401; throw e; }
    if (!r.ok || !j.ok) { const e = new Error(j.error || `HTTP ${r.status}`); e.data = j; e.status = r.status; throw e; }
    return j;
  }

  const TYPES = {
    companies: { label: "perusahaan", title: "name", fields: [
      ["name", "Nama perusahaan", "text", { req: 1 }], ["category", "Industri", "text", { req: 1, list: "cats" }],
      [["sector", "Sektor (IDX-IC)", "select", { v4: 1, opts: "sectors" }], ["ownership", "Kepemilikan", "select", { v4: 1, opts: "ownership" }]],
      [["ticker", "Kode saham BEI (bila Tbk)", "text", { v4: 1, hint: "4 huruf, mis. BBCA. Kosongkan bila tidak tercatat di bursa.", upper: 1 }], ["parent", "Induk usaha (ID atau nama)", "text", { v4: 1, list: "co-names" }]],
      ["brands", "Merek / produk milik perusahaan", "textarea", { v4: 1, hint: "Pisahkan dengan koma. Dipakai pencarian: pengunjung yang mengetik nama merek akan menemukan perusahaan ini." }],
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
      ["title", "Judul video", "text", { req: 1 }], [["company", "Perusahaan", "text", { list: "co-by-name", hint: "Pilih dari daftar agar terhubung ke profil perusahaan." }], ["category", "Kategori", "text", { list: "cats" }]],
      ["description", "Deskripsi", "textarea"], ["url", "URL video (YouTube https, atau unggah MP4/WebM)", "video", { hint: "Video biasa dan YouTube Shorts (youtube.com/shorts/…) didukung. Shorts otomatis tampil vertikal." }],
      ["tiktok_url", "Tautan TikTok (opsional)", "url", { hint: "Isi bila video yang sama juga ada di TikTok; halaman video menampilkan tombol Tonton di TikTok." }],
      ["thumbnail_url", "Thumbnail (opsional; YouTube otomatis)", "image"], [["duration", "Durasi (mis. 12:40)", "text"], ["published_at", "Tanggal tayang", "date"]],
      ["featured", "Unggulan", "check"],
    ] },
    insights: { label: "artikel", title: "title", fields: [
      ["title", "Judul", "text", { req: 1 }], ["summary", "Ringkasan (maks 400)", "textarea"],
      ["body", "Isi artikel", "textarea", { req: 1, tall: 1, words: 1, hint: "Paragraf dipisah baris kosong. '## Subjudul', '- poin'." }],
      [["category", "Kategori", "text", { list: "cats" }], ["company", "Perusahaan terkait (nama persis)", "text", { list: "co-by-name" }]],
      ["cover_url", "Gambar sampul", "image"], ["sources", "Sumber referensi (wajib untuk terbit)", "textarea", { hint: "Satu per baris: Judul | https://url" }],
      ["source", "URL sumber utama (opsional)", "url"], ["published_at", "Tanggal terbit", "date"],
    ] },
  };
  const state = { view: "overview", data: { companies: [], videos: [], insights: [] }, filter: "all", q: "", mediaKind: "images/", schema: 4, facets: null };
  const MIGRATE_MSG = "Database belum dimigrasi ke versi 4 (migrasi 0004). Kolom sektor, kode saham, kepemilikan, induk usaha, dan merek disembunyikan sampai migrasi dijalankan. Lihat DEPLOY-ANDROID.md bagian Migrasi 0004.";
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
    state.schema = c.schema || 3;
    if (!state.facets) { try { state.facets = (await (await fetch("/api/companies/facets")).json()).data; } catch { /* opsional */ } }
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
    banner(state.schema < 4 ? MIGRATE_MSG : "", state.schema < 4 ? "bad" : "");
    if (state.view === "overview") return renderOverview();
    if (state.view === "media") return renderMedia();
    if (state.view === "categories") return renderCategories();
    if (state.view === "agents") return renderKantor();
    return renderList(state.view);
  }

  // ---------- ringkasan ----------
  async function renderOverview() {
    const cnt = (t, s) => state.data[t].filter((x) => x.status === s).length;
    let health = null;
    try { health = await (await fetch("/api/health")).json(); } catch { /* offline */ }
    const statsBox = h("div", { class: "panel stats-panel" }, h("h3", { text: "Statistik pengunjung" }), h("p", { class: "muted small", text: "Memuat…" }));
    const ytBox = h("div", { class: "panel yt-panel" }, h("h3", { text: "YouTube otomatis" }), h("p", { class: "muted small", text: "Memuat…" }));
    view().replaceChildren(
      h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Control room" }), h("h2", { text: "Ringkasan" }))),
      statsBox, ytBox,
      h("div", { class: "stats" }, ...["companies", "videos", "insights"].map((t) => h("div", { class: "stat" },
        h("small", { text: TYPES[t].label }), h("b", { text: String(state.data[t].length) }), h("span", { text: `${cnt(t, "published")} terbit · ${cnt(t, "draft")} draft · ${cnt(t, "archived")} arsip` }))),
        h("div", { class: "stat" }, h("small", { text: "API / Database" }), h("b", { text: health && health.ok ? (health.db ? "OK" : "DB ✗") : "✗" }), h("span", { text: health ? `versi ${health.version} · skema ${health.schema || "?"}` : "tidak terjangkau" }))),
      ...(state.schema >= 4 ? [companyGaps()] : []),
      h("div", { class: "panel" }, h("h3", { text: "Alur kerja konten" }),
        h("ul", {}, h("li", { text: "Simpan sebagai Draft → periksa fakta dan sumber → ubah ke Published." }),
          h("li", { text: "Perusahaan dan artikel tidak bisa terbit tanpa minimal satu sumber (https)." }),
          h("li", { text: "Video tidak bisa terbit tanpa URL. Gambar: unggah di tab Gambar & media atau langsung pada formulir." }),
          h("li", { text: "Jangan menulis angka, pendiri, atau data keuangan yang belum diverifikasi." }))),
      h("div", { class: "panel" }, h("h3", { text: "Keamanan" }), h("p", { class: "muted small", text: "Sesi berlaku 8 jam lewat cookie HttpOnly. Percobaan token salah dibatasi. Disarankan menambah Cloudflare Access pada /admin dan /api/admin/*." })));
    renderStats(statsBox);
    renderYouTube(ytBox);
  }

  // ---------- sinkron YouTube → Originals ----------
  const when = (iso) => { try { return new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }); } catch { return iso; } };
  async function renderYouTube(box, fresh) {
    let d;
    try { d = (await api("/api/admin/youtube")).data; } catch (e) { box.replaceChildren(h("h3", { text: "YouTube otomatis" }), h("p", { class: "err", text: e.message })); return; }
    const last = fresh || d.last;
    const btn = h("button", { class: "btn sm", type: "button", text: "Cek sekarang" });
    btn.onclick = async () => {
      btn.disabled = true; btn.textContent = "Memeriksa…";
      try { const r = await api("/api/admin/youtube/sync", "POST"); await loadAll(); toast(r.data.imported.length ? `${r.data.imported.length} video baru masuk Originals.` : "Tidak ada video baru."); renderYouTube(box, r.data); }
      catch (e) { toast(e.message); renderYouTube(box, e.data && e.data.data); }
    };
    const status = !last ? h("p", { class: "small", text: "Belum pernah dicek. Pengecekan otomatis berjalan tiap jam; tekan Cek sekarang untuk mencoba." })
      : last.ok ? h("p", { class: "small" }, h("span", { class: "badge published", text: "berjalan" }), ` Terakhir dicek ${when(last.at)} · ${last.checked} video di feed · ${last.imported.length} baru${last.linked.length ? ` · ${last.linked.length} ditautkan` : ""}.`)
      : h("p", { class: "small" }, h("span", { class: "badge draft", text: "gagal" }), ` ${when(last.at)}: ${last.error}`);
    const artNote = last && ((last.articles || []).length || (last.article_errors || []).length) ? h("p", { class: "small" }, [
      ...(last.articles || []).map((a) => `Draft artikel dibuat: ${a.title}. `), ...(last.article_errors || []).map((x) => `Draft artikel gagal (${x.video}): ${x.error}. `)].join("")) : null;
    const news = last && last.imported && last.imported.length ? h("ul", {}, ...last.imported.map((x) => h("li", { text: `${x.title}${x.company ? " → " + x.company : ""} (${x.status === "published" ? "terbit" : "draft"})` }))) : null;
    const pend = d.pending.length ? h("div", { class: "yt-pending" },
      h("h4", { text: "Video tanpa profil perusahaan" }),
      h("p", { class: "muted small", text: "Profil tidak dibuat otomatis agar datanya tidak ditebak. Buat profil dengan sumber, lalu video tertaut otomatis." }),
      ...d.pending.map((x) => h("div", { class: "cat-row" }, h("div", {}, h("b", { text: x.title })),
        h("button", { class: "btn ghost sm", type: "button", text: "Buat profil perusahaan", onclick: () => openEditor("companies", null, { name: x.name_hint, status: "draft" }, x.id) })))) : null;
    // ---- draft artikel otomatis (Workers AI) ----
    let arts = null;
    if (d.ai) {
      const vids = state.data.videos.filter((v) => v.company);
      const sel = h("select", { "aria-label": "Video untuk draft artikel" }, ...vids.map((v) => h("option", { value: v.id, text: v.title.slice(0, 70) })));
      const gen = h("button", { class: "btn ghost sm", type: "button", text: "Buat draft artikel" });
      gen.onclick = async () => {
        if (!sel.value) return;
        gen.disabled = true; gen.textContent = "Menulis draft… (±30 detik)";
        try { const r = await api("/api/admin/youtube/article", "POST", { video: sel.value }); await loadAll(); toast(`Draft "${r.data.title}" dibuat. Periksa sebelum terbit.`); renderYouTube(box); }
        catch (e) { toast(e.message); gen.disabled = false; gen.textContent = "Buat draft artikel"; }
      };
      const open = (id) => { const it = state.data.insights.find((x) => x.id === id); if (it) openEditor("insights", it); else toast("Draft tidak ditemukan; muat ulang halaman."); };
      arts = h("div", { class: "yt-pending" },
        h("h4", { text: "Draft artikel otomatis" }),
        h("p", { class: "muted small", text: `${d.auto_article ? "Video baru yang tertaut ke profil perusahaan otomatis dibuatkan draft artikel." : "Pembuatan otomatis dimatikan (YT_AUTO_ARTICLE = \"0\")."} Bahannya hanya deskripsi video dan profil perusahaan bersumber. Artikel tidak pernah terbit sendiri: baca, perbaiki, lalu terbitkan.` }),
        ...d.articles.map((a) => h("div", { class: "cat-row" },
          h("div", {}, h("b", { text: a.title }), " ", h("span", { class: "badge " + a.status, text: a.status === "published" ? "terbit" : a.status }),
            a.unverified.length ? h("p", { class: "small warn-text", text: `Periksa angka ini (tidak ada di bahan): ${a.unverified.join(", ")}` }) : h("p", { class: "muted small", text: "Semua angka ada di bahan sumber." })),
          h("button", { class: "btn ghost sm", type: "button", text: a.status === "published" ? "Edit" : "Periksa draft", onclick: () => open(a.id) }))),
        vids.length ? h("div", { class: "toolbar" }, sel, gen) : h("p", { class: "muted small", text: "Belum ada video yang tertaut ke profil perusahaan." }));
    }
    box.replaceChildren(...[h("h3", { text: "YouTube otomatis" }),
      h("p", { class: "muted small", text: `Channel ${d.handle || "-"}${d.channelId ? " (" + d.channelId + ")" : ""}. Video baru ${d.auto_publish ? "langsung terbit" : "masuk sebagai draft"} di Originals dan ditautkan ke perusahaan bila judulnya menyebut nama atau mereknya.` }),
      status, news, artNote, h("div", { class: "toolbar" }, btn), pend, arts].filter(Boolean));
  }

  // ---------- statistik pengunjung ----------
  const STATS_SQL = "CREATE TABLE IF NOT EXISTS page_views (day TEXT NOT NULL, path TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, path));";
  const num = (n) => Number(n).toLocaleString("id-ID");
  const shortDay = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
  async function renderStats(box) {
    let j;
    try { j = await api("/api/admin/stats?days=30"); } catch (e) { box.replaceChildren(h("h3", { text: "Statistik pengunjung" }), h("p", { class: "err", text: e.message })); return; }
    if (!j.enabled) {
      const code = h("code", { class: "sql", text: STATS_SQL });
      box.replaceChildren(h("h3", { text: "Statistik pengunjung belum aktif" }),
        h("p", { class: "small", text: "Satu langkah sekali saja: buka Cloudflare → D1 → onivla-db → Console, tempel perintah di bawah, lalu tekan Execute. Perintah ini hanya membuat tabel baru (migrasi 0005), data lama tidak disentuh." }),
        code, h("div", { class: "toolbar" }, h("button", { class: "btn sm", type: "button", text: "Salin perintah", onclick: async () => { try { await navigator.clipboard.writeText(STATS_SQL); toast("Perintah disalin."); } catch { prompt("Salin perintah:", STATS_SQL); } } })));
      return;
    }
    const d = j.data;
    const tile = (label, v, sub) => h("div", { class: "stat" }, h("small", { text: label }), h("b", { text: num(v) }), h("span", { text: sub }));
    const max = Math.max(1, ...d.daily.map((x) => x.views));
    const peak = d.daily.reduce((a, x) => (x.views > a.views ? x : a), d.daily[0]);
    const readout = h("p", { class: "chart-readout", "aria-live": "polite", text: d.range ? `Puncak: ${shortDay(peak.day)} · ${num(peak.views)} kunjungan` : "Belum ada kunjungan tercatat. Angka mulai bertambah saat situs dibuka pengunjung." });
    const show = (x) => { readout.textContent = `${shortDay(x.day)} · ${num(x.views)} kunjungan`; };
    const cols = d.daily.map((x) => {
      const c = h("button", { class: "col" + (x === peak && x.views ? " peak" : ""), type: "button", "aria-label": `${shortDay(x.day)}: ${num(x.views)} kunjungan` },
        h("span", { class: "bar" + (x.views ? "" : " zero") }));
      c.firstChild.style.setProperty("--h", (x.views / max * 100).toFixed(1) + "%");
      c.addEventListener("mouseenter", () => show(x)); c.addEventListener("focus", () => show(x)); c.addEventListener("click", () => show(x));
      return c;
    });
    const table = h("details", { class: "chart-table" }, h("summary", { text: "Lihat sebagai tabel" }),
      h("div", { class: "table-wrap" }, h("table", { class: "mini" }, h("thead", {}, h("tr", {}, h("th", { text: "Tanggal" }), h("th", { text: "Kunjungan" }))),
        h("tbody", {}, ...d.daily.slice().reverse().map((x) => h("tr", {}, h("td", { text: shortDay(x.day) }), h("td", { text: num(x.views) })))))));
    const pages = d.pages.length ? h("ol", { class: "top-pages" }, ...d.pages.map((x) => h("li", {},
      h("a", { href: x.path, target: "_blank", rel: "noopener" }, h("span", { class: "kind", text: x.kind }), h("span", { class: "t", text: x.title })), h("b", { text: num(x.views) }))))
      : h("p", { class: "muted small", text: "Belum ada data halaman." });
    box.replaceChildren(
      h("h3", { text: "Statistik pengunjung" }),
      h("div", { class: "stats mini-stats" }, tile("Hari ini", d.today, "kunjungan halaman"), tile("7 hari", d.last7, "kunjungan halaman"), tile("30 hari", d.range, "kunjungan halaman"), tile("Sejak aktif", d.total, "kunjungan halaman")),
      h("div", { class: "chart" }, h("p", { class: "chart-title", text: "Kunjungan per hari, 30 hari terakhir (WIB)" }), h("div", { class: "cols", role: "group", "aria-label": "Grafik kunjungan harian" }, ...cols),
        h("div", { class: "axis" }, h("span", { text: shortDay(d.daily[0].day) }), h("span", { text: "Hari ini" })), readout, table),
      h("h3", { class: "sub", text: "Halaman terpopuler (30 hari)" }), pages,
      h("p", { class: "muted small", text: "Dihitung tanpa cookie dan tanpa menyimpan IP. Bot, browser otomatis, halaman 404, dan Admin Studio tidak dihitung." }));
  }

  // Kelengkapan data Company Universe (hanya menghitung, tidak mengubah apa pun).
  function companyGaps() {
    const all = state.data.companies;
    const miss = (k) => all.filter((x) => !x[k]).length;
    return h("div", { class: "panel" }, h("h3", { text: "Kelengkapan Company Universe" }),
      h("ul", {}, h("li", { text: `${miss("sector")} dari ${all.length} perusahaan belum punya sektor IDX-IC.` }),
        h("li", { text: `${miss("ownership")} belum diisi kepemilikan (BUMN/BUMD/swasta/asing).` }),
        h("li", { text: `${all.filter((x) => x.status === "published" && !x.sources).length} profil terbit tanpa sumber (seharusnya 0).` })),
      h("p", { class: "muted small", text: "Isi hanya bila faktanya sudah diverifikasi dari sumber resmi." }));
  }

  // ---------- daftar ----------
  function renderList(type) {
    const T = TYPES[type];
    const all = state.data[type];
    const rows = all.filter((x) => (state.filter === "all" || x.status === state.filter) && (!state.q || (`${x.name || x.title} ${x.category || ""} ${x.company || ""} ${x.ticker || ""} ${x.brands || ""}`).toLowerCase().includes(state.q.toLowerCase())));
    const search = h("input", { type: "search", placeholder: "Cari…", value: state.q, "aria-label": "Cari" });
    search.addEventListener("input", () => { state.q = search.value; const pos = search.selectionStart; renderList(type); const s = view().querySelector("input[type=search]"); s.focus(); s.setSelectionRange(pos, pos); });
    const seg = h("div", { class: "seg", role: "group", "aria-label": "Filter status" }, ...[["all", "Semua"], ["draft", "Draft"], ["published", "Terbit"], ["archived", "Arsip"]].map(([k, l]) =>
      h("button", { type: "button", "aria-pressed": String(state.filter === k), text: l, onclick: () => { state.filter = k; renderList(type); } })));
    view().replaceChildren(
      h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: `${all.length} total` }), h("h2", { text: T.label[0].toUpperCase() + T.label.slice(1) })),
        h("div", { class: "head-acts" }, type === "companies" ? h("button", { class: "btn ghost", type: "button", text: "Impor CSV", onclick: renderImport }) : null,
          h("button", { class: "btn", type: "button", text: "+ Tambah " + T.label, onclick: () => openEditor(type) }))),
      h("div", { class: "toolbar" }, search, seg),
      h("div", { class: "list" }, ...(rows.length ? rows.map((x) => rowFor(type, x)) : [h("p", { class: "muted", text: "Belum ada data pada filter ini." })])));
  }
  const YTID = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/;
  const PUBLIC_PATH = { companies: "/companies/", videos: "/originals/", insights: "/insights/" };
  function thumbOf(type, x) {
    if (type === "companies") return x.logo_url || x.cover_url || "";
    if (type === "videos") { const m = YTID.exec(x.url || ""); return x.thumbnail_url || (m ? `https://i.ytimg.com/vi/${m[1]}/mqdefault.jpg` : ""); }
    return x.cover_url || "";
  }
  function rowFor(type, x) {
    const T = TYPES[type];
    const next = x.status === "published" ? ["draft", "Jadikan draft"] : ["published", "Terbitkan"];
    const meta = [x.ticker, x.category, x.company, x.id].filter(Boolean);
    const act = (label, fn, cls = "btn ghost sm") => h("button", { class: cls, type: "button", text: label, onclick: fn });
    const src = thumbOf(type, x);
    const thumb = h("div", { class: "thumb" + (type === "companies" ? " logo" : "") }, src ? h("img", { src, alt: "", loading: "lazy", decoding: "async" }) : h("span", { text: String(x[T.title] || "?").replace(/^(PT|CV)\s+/i, "").slice(0, 2).toUpperCase() }));
    const img = thumb.querySelector("img"); if (img) img.addEventListener("error", () => { img.remove(); thumb.append(h("span", { text: "—" })); }, { once: true });
    return h("div", { class: "row" },
      h("div", { class: "row-main" }, thumb, h("div", {}, h("h3", {}, x[T.title], x.featured ? h("span", { class: "star", title: "Unggulan", text: " ★" }) : null),
        h("div", { class: "meta" }, h("span", { class: "badge " + x.status, text: x.status === "published" ? "terbit" : x.status }), ...meta.map((m) => h("span", { text: m }))))),
      h("div", { class: "acts" }, act("Edit", () => openEditor(type, x)), act(next[1], () => setStatus(type, x, next[0]), "btn sm"),
        x.status === "published" ? h("a", { class: "btn ghost sm", href: PUBLIC_PATH[type] + encodeURIComponent(x.id), target: "_blank", rel: "noopener", text: "Lihat ↗" }) : null,
        type !== "insights" ? act(x.featured ? "★ Lepas unggulan" : "☆ Unggulan", () => setFeatured(type, x)) : null,
        x.status !== "archived" ? act("Arsipkan", () => setStatus(type, x, "archived")) : null,
        act("Hapus", () => remove(type, x), "btn danger sm")));
  }
  async function setFeatured(type, x) {
    try { await api(`/api/admin/${type}/${encodeURIComponent(x.id)}`, "PATCH", { featured: !x.featured }); await loadAll(); render(); toast(x.featured ? "Dilepas dari unggulan." : "Ditandai unggulan."); }
    catch (e) { toast(e.message); }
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
    if (o.v4 && state.schema < 4) return null;
    let val = item ? item[name] ?? "" : editorPrefill[name] ?? "";
    if (name === "sources" && item) val = sourcesText(item);
    const wrap = h("label", { class: "field" + (kind === "check" ? " check" : "") });
    if (kind === "check") { wrap.append(h("input", { type: "checkbox", name, checked: item && item[name] ? true : null }), label); return wrap; }
    wrap.append(label + (o.req ? " *" : ""));
    let input;
    if (kind === "select") {
      const f = state.facets || { sectors: [], ownership: [] };
      const opts = o.opts === "sectors" ? f.sectors.map((x) => [x.slug, x.name]) : f.ownership.map((x) => [x.key, x.label]);
      input = h("select", { name }, h("option", { value: "", text: "— belum diisi —" }), ...opts.map(([v, l]) => h("option", { value: v, text: l, selected: v === val ? true : null })));
      wrap.append(input);
      if (o.hint) wrap.append(h("small", { text: o.hint }));
      return wrap;
    }
    if (kind === "textarea") input = h("textarea", { name, required: o.req ? true : null, class: o.tall ? "tall" : null }, String(val));
    else input = h("input", { name, type: kind === "image" || kind === "video" ? "text" : kind, value: String(val), required: o.req ? true : null, list: o.list || null, inputmode: kind === "url" || kind === "image" || kind === "video" ? "url" : null, autocomplete: "off" });
    if (kind === "textarea") input.value = String(val);
    if (o.upper) { input.setAttribute("autocapitalize", "characters"); input.setAttribute("maxlength", "4"); input.addEventListener("input", () => { input.value = input.value.toUpperCase(); }); }
    wrap.append(input);
    if (o.hint) wrap.append(h("small", { text: o.hint }));
    if (o.words) {
      // Perkiraan sama dengan server (src/content.js readingStats): ~200 kata per menit.
      const out = h("small", { class: "word-count", "aria-live": "polite" });
      const upd = () => { const w = input.value.replace(/^\s*(##|-)\s+/gm, "").split(/\s+/).filter(Boolean).length; out.textContent = `${w} kata · ± ${Math.max(1, Math.round(w / 200))} menit baca`; };
      input.addEventListener("input", upd); upd(); wrap.append(out);
    }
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
  // prefill: isian awal formulir baru (mis. nama perusahaan dari judul video YouTube); linkVideo: video yang ditautkan setelah disimpan.
  let editorPrefill = {}, editorLinkVideo = "";
  function openEditor(type, item, prefill = {}, linkVideo = "") {
    editing = item || null; editType = type; editorPrefill = item ? {} : prefill; editorLinkVideo = item ? "" : linkVideo;
    const T = TYPES[type];
    $("editor-kind").textContent = item ? "Edit " + T.label : "Tambah " + T.label;
    $("editor-h").textContent = item ? item[T.title] : "Entri baru";
    $("editor-err").textContent = "";
    const cats = [...new Set([...state.data[type].map((x) => x.category).filter(Boolean), ...(SUGGESTED_CATS[type] || [])])].sort((a, b) => a.localeCompare(b, "id"));
    const f = $("fields"); f.replaceChildren();
    f.append(h("datalist", { id: "cats" }, ...cats.map((c) => h("option", { value: c }))));
    if (type !== "companies") f.append(h("datalist", { id: "co-by-name" }, ...state.data.companies.map((c) => h("option", { value: c.name }))));
    if (type === "companies") f.append(h("datalist", { id: "co-names" }, ...state.data.companies.filter((c) => !item || c.id !== item.id).map((c) => h("option", { value: c.id, label: c.name }))));
    if (!item) f.append(h("label", { class: "field" }, "ID / slug (opsional)", h("input", { name: "id", pattern: "[a-z0-9-]+", placeholder: "otomatis dari judul", autocomplete: "off" }), h("small", { text: "huruf kecil, angka, tanda hubung" })));
    for (const d of T.fields) {
      const el = Array.isArray(d[0]) ? h("div", { class: "pair" }, ...d.map((x) => fieldEl(x, item))) : fieldEl(d, item);
      if (el && (el.childNodes.length || !Array.isArray(d[0]))) f.append(el);
    }
    const st = h("select", { name: "status" }, ...[["draft", "Draft (belum tampil)"], ["published", "Published (tampil di situs)"], ["archived", "Archived"]].map(([v, l]) => h("option", { value: v, text: l, selected: (item ? item.status : "draft") === v ? true : null })));
    f.prepend(h("label", { class: "field" }, "Status", st));
    $("editor").showModal();
    editorSnap = snapshot();
  }
  // Cegah perubahan hilang saat formulir ditutup tanpa disimpan.
  let editorSnap = "";
  const snapshot = () => JSON.stringify([...new FormData($("editor-form")).entries()].filter(([, v]) => typeof v === "string"));
  const closeEditor = () => { if (snapshot() !== editorSnap && !confirm("Perubahan belum disimpan. Tutup tanpa menyimpan?")) return; $("editor").close(); };
  $("editor-close").onclick = $("editor-cancel").onclick = closeEditor;
  $("editor").addEventListener("cancel", (e) => { if (snapshot() !== editorSnap) { e.preventDefault(); closeEditor(); } });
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
      if (editType === "companies" && editorLinkVideo && body.name) {
        try { await api(`/api/admin/videos/${encodeURIComponent(editorLinkVideo)}`, "PATCH", { company: body.name }); } catch (err) { toast("Profil tersimpan, tapi video belum tertaut: " + err.message); }
      }
      $("editor").close(); await loadAll(); render(); toast("Tersimpan.");
    } catch (err) { $("editor-err").textContent = (err.data && err.data.errors ? err.data.errors.join(" • ") : err.message); }
    finally { btn.disabled = false; }
  });

  // ---------- kategori ----------
  // Saran kategori artikel sesuai rencana konten OnivLa; kategori bebas tetap boleh dipakai.
  const SUGGESTED_CATS = { insights: ["Sejarah perusahaan", "Ekonomi Indonesia", "Industri", "Bisnis", "Saham dan pasar modal", "Analisis perusahaan", "Edukasi investasi"] };
  const CAT_LABEL = { companies: ["Industri perusahaan", "Dipakai filter Industri di halaman Companies. Wajib diisi untuk setiap perusahaan."], videos: ["Kategori video", "Dipakai chip kategori di halaman Originals."], insights: ["Kategori artikel", "Dipakai chip kategori di halaman Insights."] };
  // ---------- Redaksi AI: agen Periset & Admin sosmed (Workers AI) ----------
  const copyBtn = (getText) => h("button", { class: "btn ghost sm", type: "button", text: "Salin", onclick: async (e) => {
    const t = getText();
    try { await navigator.clipboard.writeText(t); } catch { const ta = h("textarea", {}); ta.value = t; document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    e.target.textContent = "Tersalin ✓"; setTimeout(() => { e.target.textContent = "Salin"; }, 1600);
  } });
  const busy = (btn, on, label) => { btn.disabled = on; btn.textContent = on ? "Bekerja… (±20–40 detik)" : label; };

  // ---------- Kantor AI: laporan, Kotak Persetujuan, aktivitas karyawan ----------
  const TYPE_LABEL = { companies: "Profil", videos: "Video", insights: "Artikel" };
  const ago = (iso) => { const t = Date.parse(String(iso).replace(" ", "T") + (String(iso).includes("Z") || String(iso).includes("+") ? "" : "Z")); if (!t) return ""; const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? "baru saja" : m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`; };

  async function renderKantor() {
    const head = h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Karyawan AI" }), h("h2", { text: "Kantor AI" })));
    const intro = h("p", { class: "muted", text: "Karyawan AI bekerja rutin dan menyiapkan bahan. Semua hasil masuk Kotak Persetujuan — tidak ada yang terbit tanpa persetujuan Anda." });
    const repBox = h("div", { class: "panel kantor-report" }, h("h3", { text: "Laporan mingguan" }), h("p", { class: "muted small", text: "Memuat…" }));
    const inBox = h("div", { class: "panel kantor-inbox" }, h("h3", { text: "Kotak Persetujuan" }), h("p", { class: "muted small", text: "Memuat…" }));
    const logBox = h("div", { class: "panel kantor-log" }, h("h3", { text: "Aktivitas karyawan" }), h("p", { class: "muted small", text: "Memuat…" }));
    const qBox = h("div", { class: "panel kantor-queue" }, h("h3", { text: "Antrean Periset" }), h("p", { class: "muted small", text: "Memuat…" }));
    view().replaceChildren(head, intro, repBox, inBox, qBox, logBox, ...agentTools());
    let d;
    try { d = (await api("/api/admin/kantor")).data; } catch (e) { inBox.replaceChildren(h("h3", { text: "Kotak Persetujuan" }), h("p", { class: "err", text: e.message })); return; }

    // Laporan
    const repBtn = h("button", { class: "btn ghost sm", type: "button", text: "Susun laporan sekarang" });
    repBtn.onclick = async () => { busy(repBtn, true); try { await api("/api/admin/kantor/report", "POST"); toast("Laporan disusun."); renderKantor(); } catch (e) { toast(e.message); busy(repBtn, false, "Susun laporan sekarang"); } };
    const r = d.report;
    if (!r) repBox.replaceChildren(h("h3", { text: "Laporan mingguan" }), h("p", { class: "muted small", text: "Belum ada laporan. Analis menyusunnya otomatis tiap Senin pukul 08.17 WIB, atau tekan tombol di bawah." }), h("div", { class: "toolbar" }, repBtn));
    else {
      const n = r.numbers, tiles = [];
      if (n.site) tiles.push(["Pengunjung situs (7 hari)", n.site.views7.toLocaleString("id-ID"), n.site.prev7 ? `minggu lalu ${n.site.prev7.toLocaleString("id-ID")}` : ""]);
      if (n.youtube) tiles.push(["Views YouTube (video terbaru)", n.youtube.total_views.toLocaleString("id-ID"), `${n.youtube.new_this_week} video baru minggu ini`]);
      tiles.push(["Menunggu persetujuan", String(r.pending), "draft"]);
      repBox.replaceChildren(...[h("h3", { text: "Laporan mingguan" }),
        h("p", { class: "muted small", text: `${new Date(r.at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })} · periode ${n.period.from} s.d. ${n.period.to} · oleh Analis & Manajer` }),
        h("div", { class: "kpis" }, ...tiles.map(([k, v, s]) => h("div", { class: "kpi" }, h("span", { class: "muted small", text: k }), h("b", { text: v }), s ? h("span", { class: "muted small", text: s }) : null))),
        r.advice.summary ? h("p", { text: r.advice.summary }) : null,
        h("h4", { text: "Saran Manajer" }), h("ul", {}, ...r.advice.tips.map((t) => h("li", { text: t }))),
        n.youtube && n.youtube.top.length ? h("p", { class: "muted small", text: "Video teratas: " + n.youtube.top.map((t) => `${t.title} (${t.views.toLocaleString("id-ID")} views)`).join(" · ") }) : null,
        n.site && n.site.top.length ? h("p", { class: "muted small", text: "Halaman teratas: " + n.site.top.map((t) => `${t.path} (${t.views})`).join(" · ") }) : null,
        h("div", { class: "toolbar" }, repBtn)].filter(Boolean));
    }

    // Kotak Persetujuan
    const decide = async (it, status, btn) => {
      if (status === "archived" && !confirm(`Tolak "${it.title}"? Item diarsipkan (tidak dihapus) dan bisa dipulihkan dari tab ${TYPE_LABEL[it.type]}.`)) return;
      btn.disabled = true;
      try { await api(`/api/admin/${it.type}/${encodeURIComponent(it.id)}`, "PATCH", { status }); await loadAll(); toast(status === "published" ? "Diterbitkan." : "Diarsipkan."); renderKantor(); }
      catch (e) { toast(e.message); btn.disabled = false; }
    };
    const openItem = (it) => { const x = state.data[it.type].find((y) => y.id === it.id); if (x) openEditor(it.type, x); else toast("Muat ulang halaman untuk membuka item ini."); };
    inBox.replaceChildren(h("h3", {}, "Kotak Persetujuan ", h("span", { class: "badge " + (d.inbox.length ? "draft" : "published"), text: String(d.inbox.length) })),
      d.inbox.length ? h("div", { class: "cat-list" }, ...d.inbox.map((it) => h("div", { class: "cat-row inbox-row" },
        h("div", {}, h("span", { class: "tag-type", text: TYPE_LABEL[it.type] }), " ", h("b", { text: it.title }),
          h("p", { class: "muted small", text: `oleh ${it.by}${it.created_at ? " · " + ago(it.created_at) : ""}` }),
          it.unverified && it.unverified.length ? h("p", { class: "small warn-text", text: `Periksa angka ini (tidak ada di sumber): ${it.unverified.join(", ")}` }) : null,
          checkView(it)),
        h("div", { class: "acts" },
          h("button", { class: "btn ghost sm", type: "button", text: "Periksa", onclick: () => openItem(it) }),
          it.type !== "videos" ? h("button", { class: "btn ghost sm", type: "button", text: it.check ? "Cek fakta ulang" : "Cek fakta", onclick: (e) => runCheck(it, e.target) }) : null,
          h("button", { class: "btn sm", type: "button", text: "Setujui & terbitkan", onclick: (e) => decide(it, "published", e.target) }),
          h("button", { class: "btn ghost sm", type: "button", text: "Tolak", onclick: (e) => decide(it, "archived", e.target) })))))
        : h("p", { class: "muted small", text: "Tidak ada yang menunggu. Semua beres 👍" }));

    // Antrean Periset
    const qName = h("input", { type: "text", placeholder: "mis. PT Telkom Indonesia (Persero) Tbk", autocomplete: "off", "aria-label": "Nama perusahaan untuk diriset" });
    const qAdd = h("button", { class: "btn ghost sm", type: "button", text: "Tambah ke antrean" });
    const addQ = async (name, btn) => { if (!name.trim()) return; btn.disabled = true; try { await api("/api/admin/kantor/queue", "POST", { name }); toast("Masuk antrean Periset."); renderKantor(); } catch (e) { toast(e.message); btn.disabled = false; } };
    qAdd.onclick = () => addQ(qName.value, qAdd);
    const qRun = h("button", { class: "btn sm", type: "button", text: "Riset 1 sekarang" });
    qRun.onclick = async () => { busy(qRun, true); try { const r = (await api("/api/admin/kantor/research-next", "POST")).data; await loadAll(); toast(r.length ? (r[0].ok ? `Draft profil dibuat: ${r[0].name}` : `Gagal: ${r[0].error}`) : "Antrean kosong."); renderKantor(); } catch (e) { toast(e.message); busy(qRun, false, "Riset 1 sekarang"); } };
    const QSTAT = { antre: "draft", selesai: "published", gagal: "archived" };
    qBox.replaceChildren(...[h("h3", { text: "Antrean Periset" }),
      h("p", { class: "muted small", text: "Periset mengambil 2 nama tiap Senin pukul 09.17 WIB: mencari artikelnya di Wikipedia bahasa Indonesia dan situs resmi (Wikidata), lalu membuat draft profil bersumber. Hasilnya masuk Kotak Persetujuan dan dicek Pemeriksa fakta." }),
      h("div", { class: "toolbar" }, qName, qAdd, d.queue.some((x) => x.status === "antre") ? qRun : null),
      d.suggestions.length ? h("div", {}, h("p", { class: "small", text: "Usulan Perencana (induk usaha yang belum punya profil):" }),
        h("div", { class: "team" }, ...d.suggestions.map((x) => h("button", { class: "chip chip-btn", type: "button", text: "+ " + x.name, title: x.reason, onclick: (e) => addQ(x.name, e.target) })))) : null,
      d.queue.length ? h("div", { class: "cat-list" }, ...d.queue.slice(0, 15).map((x) => h("div", { class: "cat-row" },
        h("div", {}, h("b", { text: x.name }), " ", h("span", { class: "badge " + (QSTAT[x.status] || "draft"), text: x.status }), x.result ? h("p", { class: "muted small", text: x.result }) : null),
        x.status !== "selesai" ? h("button", { class: "btn ghost sm", type: "button", text: "Hapus", onclick: async (e) => { e.target.disabled = true; try { await api("/api/admin/kantor/queue", "POST", { name: x.name, remove: true }); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } } }) : null)))
        : h("p", { class: "muted small", text: "Antrean kosong. Tambahkan nama perusahaan untuk video berikutnya." })].filter(Boolean));

    // Aktivitas
    logBox.replaceChildren(h("h3", { text: "Aktivitas karyawan" }),
      h("div", { class: "team" }, ...Object.entries(d.agents).map(([k, v]) => h("span", { class: "chip", text: v }))),
      d.log.length ? h("ul", { class: "log" }, ...d.log.slice(0, 20).map((e) => h("li", {}, h("b", { text: d.agents[e.agent] || e.agent }), ` — ${e.text} `, h("span", { class: "muted small", text: ago(e.at) }))))
        : h("p", { class: "muted small", text: "Belum ada aktivitas tercatat." }));
  }

  function checkView(it) {
    if (it.type === "videos") return null;
    const c = it.check;
    if (!c) return h("p", { class: "muted small", text: "Belum dicek Pemeriksa fakta (otomatis tiap jam, atau tekan Cek fakta)." });
    const head = c.verdict === "lolos" ? h("p", { class: "small ok-text", text: "✓ Lolos cek fakta: semua klaim didukung sumber." })
      : c.verdict === "tidak bisa dicek" ? h("p", { class: "small warn-text", text: "Tidak bisa dicek: sumber tidak bisa dibaca." })
      : h("p", { class: "small warn-text", text: `⚠ Perlu dicek: ${c.issues.length} temuan${c.numbers.length ? `, angka tak ada di sumber: ${c.numbers.join(", ")}` : ""}` });
    const list = c.issues.length ? h("ul", { class: "issues" }, ...c.issues.map((x) => h("li", {}, h("q", { text: x.claim }), " — ", h("span", { class: "muted", text: x.reason })))) : null;
    return h("div", {}, ...[head, list, c.stale ? h("p", { class: "muted small", text: "Diedit setelah dicek — akan dicek ulang otomatis." }) : null].filter(Boolean));
  }
  async function runCheck(it, btn) {
    busy(btn, true);
    try { const r = (await api("/api/admin/kantor/check", "POST", { type: it.type, id: it.id })).data; toast(r.verdict === "lolos" ? "Lolos cek fakta." : `Cek fakta: ${r.verdict}.`); renderKantor(); }
    catch (e) { toast(e.message); busy(btn, false, "Cek fakta"); }
  }

  function agentTools() {
    // Periset
    const rName = h("input", { type: "text", placeholder: "mis. PT Telkom Indonesia (Persero) Tbk", autocomplete: "off" });
    const rUrls = h("textarea", { rows: 4, placeholder: "https://situs-resmi-perusahaan.co.id/tentang\nhttps://www.idx.co.id/...\nhttps://berita-tepercaya.com/..." });
    const rOut = h("div", { class: "agent-out", "aria-live": "polite" });
    const rBtn = h("button", { class: "btn", type: "button", text: "Jalankan Periset" });
    rBtn.onclick = async () => {
      busy(rBtn, true); rOut.replaceChildren();
      try {
        const d = (await api("/api/admin/agents/research", "POST", { name: rName.value, urls: rUrls.value.split(/\s+/).filter(Boolean) })).data;
        await loadAll();
        const item = state.data.companies.find((x) => x.id === d.id);
        rOut.replaceChildren(...[
          h("p", {}, h("span", { class: "badge draft", text: "draft" }), ` Profil "${d.name}" dibuat dari ${d.sources.length} sumber. Belum tampil di situs.`),
          d.unverified.length ? h("p", { class: "small warn-text", text: `Periksa angka ini (tidak ditemukan di sumber): ${d.unverified.join(", ")}` }) : h("p", { class: "muted small", text: "Semua angka ditemukan di sumber." }),
          d.empty.length ? h("p", { class: "muted small", text: `Belum terisi (tidak ada di sumber): ${d.empty.join(", ")}` }) : null,
          d.failed.length ? h("p", { class: "small warn-text", text: `Tidak bisa dibaca: ${d.failed.map((f) => `${f.url} (${f.error})`).join("; ")}` }) : null,
          item ? h("button", { class: "btn ghost sm", type: "button", text: "Periksa & lengkapi draft", onclick: () => openEditor("companies", item) }) : null].filter(Boolean));
        rName.value = ""; rUrls.value = "";
      } catch (e) {
        rOut.replaceChildren(h("p", { class: "err", text: e.message }));
      } finally { busy(rBtn, false, "Jalankan Periset"); }
    };

    // Admin sosmed
    const sel = h("select", { "aria-label": "Bahan teks unggahan" },
      h("option", { value: "", text: "— pilih video atau perusahaan —" }),
      h("optgroup", { label: "Video" }, ...state.data.videos.map((v) => h("option", { value: "video:" + v.id, text: v.title.slice(0, 70) }))),
      h("optgroup", { label: "Perusahaan" }, ...state.data.companies.map((c) => h("option", { value: "company:" + c.id, text: c.name }))));
    const sOut = h("div", { class: "agent-out", "aria-live": "polite" });
    const sBtn = h("button", { class: "btn", type: "button", text: "Buat teks unggahan" });
    sBtn.onclick = async () => {
      if (!sel.value) { toast("Pilih video atau perusahaan dulu."); return; }
      const [kind, id] = sel.value.split(/:(.*)/s);
      busy(sBtn, true); sOut.replaceChildren();
      try {
        const d = (await api("/api/admin/agents/social", "POST", { [kind]: id })).data;
        const block = (label, text, rows) => { const ta = h("textarea", { rows, readonly: true }); ta.value = text; return h("div", { class: "agent-block" }, h("div", { class: "agent-block-head" }, h("b", { text: label }), copyBtn(() => ta.value)), ta); };
        sOut.replaceChildren(...[
          d.unverified.length ? h("p", { class: "small warn-text", text: `Periksa angka ini (tidak ada di bahan): ${d.unverified.join(", ")}` }) : null,
          block("Judul YouTube", d.yt_title, 2), block("Deskripsi YouTube", d.yt_description + (d.hashtags ? "\n\n" + d.hashtags : ""), 9),
          block("Tag YouTube (tempel di kolom Tag)", d.yt_tags, 3), block("Hashtag", d.hashtags, 2), block("Caption TikTok", d.tiktok_caption + (d.hashtags ? "\n\n" + d.hashtags : ""), 5)].filter(Boolean));
      } catch (e) {
        sOut.replaceChildren(h("p", { class: "err", text: e.message }));
      } finally { busy(sBtn, false, "Buat teks unggahan"); }
    };

    return [
      h("div", { class: "panel agent" }, h("h3", { text: "Periset — profil perusahaan dari tautan" }),
        h("p", { class: "muted small", text: "Agen membaca HANYA tautan yang Anda berikan (maks. 3: situs resmi, IDX, berita tepercaya), lalu membuat draft profil beserta sumbernya. Angka yang tidak ditemukan di sumber ditandai." }),
        h("label", { class: "field" }, "Nama perusahaan", rName),
        h("label", { class: "field" }, "Tautan sumber (satu per baris, https)", rUrls),
        h("div", { class: "toolbar" }, rBtn), rOut),
      h("div", { class: "panel agent" }, h("h3", { text: "Admin sosmed — teks unggahan YouTube & TikTok" }),
        h("p", { class: "muted small", text: "Judul, deskripsi, tag YouTube, hashtag, dan caption TikTok dari data video/profil yang sudah ada. Tidak menyimpan apa pun; tinggal salin." }),
        h("label", { class: "field" }, "Bahan", sel),
        h("div", { class: "toolbar" }, sBtn), sOut)];
  }

  async function renderCategories() {
    view().replaceChildren(h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Taksonomi" }), h("h2", { text: "Kategori" }))), h("p", { class: "muted", text: "Memuat…" }));
    let data;
    try { data = (await api("/api/admin/categories")).data; } catch (e) { banner(e.message, "bad"); return; }
    const panel = (type) => {
      const [title, hint] = CAT_LABEL[type];
      const list = data[type];
      const rows = list.map((c) => h("div", { class: "cat-row" },
        h("div", {}, h("b", { text: c.name }), h("span", { class: "muted small", text: ` · ${c.count} konten (${c.published} terbit)` })),
        h("div", { class: "acts" },
          h("button", { class: "btn ghost sm", type: "button", text: "Ganti nama / gabung", onclick: () => renameCat(type, c, list) }),
          type !== "companies" ? h("button", { class: "btn danger sm", type: "button", text: "Kosongkan", onclick: () => clearCat(type, c) }) : null)));
      const sug = (SUGGESTED_CATS[type] || []).filter((x) => !list.some((c) => c.name === x));
      return h("div", { class: "panel" }, h("h3", { text: title }), h("p", { class: "muted small", text: hint }),
        h("div", { class: "cat-list" }, ...(rows.length ? rows : [h("p", { class: "muted small", text: "Belum ada kategori dipakai." })])),
        sug.length ? h("p", { class: "small sug" }, h("b", { text: "Saran yang belum dipakai: " }), sug.join(" · "), h("span", { class: "muted", text: " — muncul sebagai pilihan saat menulis artikel." })) : null);
    };
    const f = state.facets;
    const sectors = f ? h("div", { class: "panel" }, h("h3", { text: "Sektor IDX-IC (baku)" }),
      h("p", { class: "muted small", text: "11 sektor resmi Bursa Efek Indonesia. Tetap, tidak dapat diubah; pilih di formulir perusahaan." }),
      h("div", { class: "chip-list" }, ...f.sectors.map((x) => h("span", { class: "chip-s", text: `${x.name} · ${x.count}` })))) : null;
    view().replaceChildren(h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Taksonomi" }), h("h2", { text: "Kategori" }))),
      h("p", { class: "muted small intro", text: "Ganti nama untuk memperbaiki ejaan, atau ketik nama kategori lain yang sudah ada untuk menggabungkan keduanya. Perubahan berlaku untuk semua konten dengan kategori tersebut dan langsung tampil di situs." }),
      panel("insights"), panel("videos"), panel("companies"), sectors);
  }
  async function renameCat(type, c, list) {
    const to = (prompt(`Nama baru untuk "${c.name}" (${c.count} konten).\nKetik nama kategori lain yang sudah ada untuk menggabungkan.`, c.name) || "").trim();
    if (!to || to === c.name) return;
    const merge = list.some((x) => x.name === to);
    if (merge && !confirm(`"${c.name}" akan digabung ke "${to}". Lanjutkan?`)) return;
    try { const j = await api("/api/admin/categories", "POST", { type, from: c.name, to }); await loadAll(); renderCategories(); toast(`${j.changes} konten diperbarui.`); }
    catch (e) { toast(e.message); }
  }
  async function clearCat(type, c) {
    if (!confirm(`Kosongkan kategori "${c.name}" dari ${c.count} konten? Kontennya tidak dihapus.`)) return;
    try { const j = await api("/api/admin/categories", "POST", { type, from: c.name, to: "" }); await loadAll(); renderCategories(); toast(`${j.changes} konten diperbarui.`); }
    catch (e) { toast(e.message); }
  }

  // ---------- impor CSV (perusahaan) ----------
  const CSV_COLS = ["id", "name", "category", "description", "sector", "ticker", "ownership", "parent", "brands", "year", "founder", "founded_city", "headquarters", "country", "website", "products", "business_model", "key_facts", "story", "sources"];
  const REQUIRED = ["name", "category", "description"];
  /** Parser CSV RFC 4180 (tanda kutip, koma/titik koma, baris baru di dalam sel). */
  function parseCsv(text) {
    text = text.replace(/^\uFEFF/, "");
    const first = text.split(/\r?\n/, 1)[0] || "";
    const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : ",";
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim()));
  }
  function csvToRecords(text) {
    const rows = parseCsv(text);
    if (rows.length < 2) return { error: "CSV kosong atau hanya berisi judul kolom." };
    const head = rows[0].map((x) => x.trim().toLowerCase());
    const unknown = head.filter((x) => x && !CSV_COLS.includes(x));
    const missing = REQUIRED.filter((c) => !head.includes(c));
    if (missing.length) return { error: "Kolom wajib tidak ada: " + missing.join(", ") };
    const recs = rows.slice(1).map((r) => {
      const o = {};
      head.forEach((k, i) => { if (CSV_COLS.includes(k) && r[i] !== undefined && r[i].trim() !== "") o[k] = r[i].trim(); });
      // Beberapa sumber dalam satu sel: pisahkan dengan baris baru atau ";" sebelum URL berikutnya.
      if (o.sources) o.sources = o.sources.split(/\s*;\s*(?=[^;]*https:\/\/)/).join("\n");
      return o;
    });
    return { recs, unknown };
  }
  function renderImport() {
    let parsed = null;
    const out = h("div", { class: "import-out" });
    const ta = h("textarea", { class: "tall", placeholder: CSV_COLS.slice(0, 6).join(",") + ",…", "aria-label": "Tempel isi CSV" });
    const file = h("input", { type: "file", accept: ".csv,text/csv", "aria-label": "Pilih berkas CSV" });
    const go = h("button", { class: "btn", type: "button", text: "Impor sebagai draft", disabled: true });
    const tpl = () => {
      const sample = [CSV_COLS.join(","), "contoh-pt,PT Contoh Tbk,Perbankan,\"Deskripsi singkat yang faktanya sudah diverifikasi.\",keuangan,ABCD,swasta,,\"Merek A, Merek B\",1990,,,Jakarta,Indonesia,https://contoh.co.id,,,,,Laporan tahunan | https://contoh.co.id/laporan"].join("\n");
      const a = h("a", { href: URL.createObjectURL(new Blob(["\uFEFF" + sample + "\n"], { type: "text/csv" })), download: "template-perusahaan-onivla.csv" });
      document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    };
    const preview = () => {
      out.replaceChildren(); go.disabled = true; parsed = null;
      if (!ta.value.trim()) return;
      const r = csvToRecords(ta.value);
      if (r.error) { out.append(h("p", { class: "err", text: r.error })); return; }
      parsed = r.recs;
      out.append(h("p", { class: "small", text: `${r.recs.length} baris siap diimpor sebagai DRAFT (tidak langsung tampil di situs).` }));
      if (r.unknown.length) out.append(h("p", { class: "muted small", text: "Kolom diabaikan: " + r.unknown.join(", ") }));
      const cols = ["name", "category", "sector", "ticker", "ownership"];
      out.append(h("div", { class: "table-wrap" }, h("table", { class: "mini" }, h("thead", {}, h("tr", {}, h("th", { text: "#" }), ...cols.map((c) => h("th", { text: c })))),
        h("tbody", {}, ...r.recs.slice(0, 50).map((x, i) => h("tr", {}, h("td", { text: String(i + 1) }), ...cols.map((c) => h("td", { text: x[c] || "" }))))))));
      if (r.recs.length > 50) out.append(h("p", { class: "muted small", text: `…dan ${r.recs.length - 50} baris lainnya.` }));
      go.disabled = !r.recs.length;
    };
    ta.addEventListener("input", preview);
    file.addEventListener("change", async () => { if (file.files[0]) { ta.value = await file.files[0].text(); preview(); } });
    go.addEventListener("click", async () => {
      if (!parsed) return;
      go.disabled = true;
      const created = [], skipped = [];
      try {
        for (let i = 0; i < parsed.length; i += 300) {
          const j = await api("/api/admin/companies/import", "POST", { rows: parsed.slice(i, i + 300) });
          created.push(...j.created); skipped.push(...j.skipped.map((s) => ({ ...s, line: s.line + i })));
        }
      } catch (e) { out.append(h("p", { class: "err", text: e.message })); }
      await loadAll();
      out.replaceChildren(h("p", { class: "small", text: `${created.length} perusahaan ditambahkan sebagai draft. ${skipped.length} baris dilewati.` }),
        ...(skipped.length ? [h("ul", { class: "small" }, ...skipped.slice(0, 100).map((s) => h("li", { text: `Baris ${s.line}${s.id ? " (" + s.id + ")" : ""}: ${s.reason}` })))] : []));
      toast(`Impor selesai: ${created.length} draft baru.`);
    });
    view().replaceChildren(
      h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Perusahaan" }), h("h2", { text: "Impor CSV" })),
        h("button", { class: "btn ghost", type: "button", text: "← Kembali", onclick: () => renderList("companies") })),
      h("div", { class: "panel" },
        h("p", { class: "small", text: "Semua baris masuk sebagai DRAFT. Periksa fakta dan sumber setiap profil sebelum diterbitkan. ID yang sudah ada dilewati (data lama tidak ditimpa)." }),
        h("p", { class: "muted small", text: "Kolom wajib: name, category, description. Sektor memakai slug (mis. keuangan, energi, teknologi). Kepemilikan: bumn, bumd, swasta, asing. Beberapa sumber: pisahkan dengan baris baru atau \";\"." }),
        h("div", { class: "toolbar" }, file, h("button", { class: "btn ghost sm", type: "button", text: "Unduh template", onclick: tpl })),
        h("label", { class: "field" }, "Atau tempel isi CSV", ta), out, h("div", { class: "toolbar" }, go)));
  }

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
