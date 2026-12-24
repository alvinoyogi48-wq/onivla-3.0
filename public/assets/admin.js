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
      await api("/api/admin/session", "POST", { token: $("token").value, remember: $("remember").checked });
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
    state.view = b.dataset.view; state.filter = "all"; state.q = ""; state.viewSeq = (state.viewSeq || 0) + 1;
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
    const bakBox = h("div", { class: "panel" }, h("h3", { text: "Cadangan database" }), h("p", { class: "muted small", text: "Memuat…" }));
    const gameBox = h("div", { class: "panel" }, h("h3", { text: "Game Juragan Saham" }), h("p", { class: "muted small", text: "Memuat…" }));
    const gscBox = h("div", { class: "panel" }, h("h3", { text: "Google Search Console" }), h("p", { class: "muted small", text: "Memuat…" }));
    const todoBox = h("div", { class: "panel todo-panel" }, h("h3", { text: "Perlu tindakan" }), h("p", { class: "muted small", text: "Memuat…" }));
    view().replaceChildren(
      h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Control room" }), h("h2", { text: "Ringkasan" }))),
      todoBox,
      h("div", { class: "stats stats-3" }, ...["companies", "videos", "insights"].map((t) => h("div", { class: "stat" },
        h("small", { text: TYPES[t].label }), h("b", { text: String(cnt(t, "published")) }), h("span", { text: `terbit${cnt(t, "draft") ? ` · ${cnt(t, "draft")} draft` : ""}` })))),
      statsBox, ytBox,
      h("details", { class: "fold" }, h("summary", { text: "Pengaturan, cadangan & panduan" }),
        h("div", { class: "panel vid-note" }, h("div", {}, h("h3", { text: "Pustaka media & gambar" }), h("p", { class: "muted small", text: "Semua gambar dan video yang pernah diunggah ke R2: lihat, unggah, atau hapus yang tidak dipakai. Untuk konten baru, unggah gambar langsung di formulirnya." })),
          h("button", { class: "btn ghost sm", type: "button", text: "Buka pustaka", onclick: openMedia })),
        h("div", { class: "panel vid-note" }, h("div", {}, h("h3", { text: "Kategori" }), h("p", { class: "muted small", text: "Kategori artikel, video, dan industri perusahaan: perbaiki ejaan atau gabungkan kategori yang dobel." })),
          h("button", { class: "btn ghost sm", type: "button", text: "Kelola kategori", onclick: openCategories })),
        bakBox, gscBox, gameBox,
        ...(state.schema >= 4 ? [companyGaps()] : []),
      h("div", { class: "panel" }, h("h3", { text: "Alur kerja konten" }),
        h("ul", {}, h("li", { text: "Simpan sebagai Draft → periksa fakta dan sumber → ubah ke Published." }),
          h("li", { text: "Perusahaan dan artikel tidak bisa terbit tanpa minimal satu sumber (https)." }),
          h("li", { text: "Video tidak bisa terbit tanpa URL. Gambar: unggah langsung pada formulir (pustaka media ada di atas)." }),
          h("li", { text: "Jangan menulis angka, pendiri, atau data keuangan yang belum diverifikasi." }))),
      h("div", { class: "panel" }, h("h3", { text: "Keamanan" }), h("p", { class: "muted small", text: "Sesi berlaku 8 jam lewat cookie HttpOnly. Percobaan token salah dibatasi. Disarankan menambah Cloudflare Access pada /admin dan /api/admin/*." })),
        h("p", { class: "muted small", text: health ? `Versi ${health.version} · database ${health.ok && health.db ? "OK" : "bermasalah"} · skema ${health.schema || "?"}` : "API tidak terjangkau" })));
    renderTodo(todoBox);
    renderStats(statsBox);
    renderYouTube(ytBox);
    renderBackup(bakBox);
    renderSearchConsole(gscBox);
    renderGame(gameBox);
  }

  // ---------- Perlu tindakan (ringkas, dari Kantor AI) ----------
  // pustaka media tidak lagi di menu bawah (jarang dipakai); dibuka dari Ringkasan → Pengaturan
  // halaman yang jarang dipakai (pustaka media, kategori) tidak di menu bawah; dibuka dari Ringkasan → Pengaturan
  const openPage = (v) => () => { state.view = v; state.viewSeq = (state.viewSeq || 0) + 1; document.querySelectorAll("#tabs button").forEach((x) => x.setAttribute("aria-selected", "false")); render(); window.scrollTo(0, 0); };
  const openMedia = openPage("media"), openCategories = openPage("categories");
  const backBtn = () => h("button", { class: "btn ghost sm", type: "button", text: "← Ringkasan", onclick: () => goView("overview") });
  const goView = (v) => { const b = document.querySelector(`#tabs button[data-view="${v}"]`); if (b) b.click(); };
  async function renderTodo(box) {
    const title = h("h3", { text: "Perlu tindakan" });
    let d;
    try { d = (await api("/api/admin/kantor")).data; } catch (e) { box.replaceChildren(title, h("p", { class: "err", text: e.message })); return; }
    const rows = [];
    const row = (n, text, label, view, ktab) => rows.push(h("div", { class: "todo-row" }, h("b", { class: "todo-n", text: String(n) }), h("span", { text }), h("button", { class: "btn ghost sm", type: "button", text: label, onclick: () => { if (ktab) localStorage.setItem("onivla-ktab", ktab); goView(view); } })));
    if (d.inbox.length) row(d.inbox.length, "draft menunggu persetujuan", "Periksa", "agents", "setuju");
    const ideas = ((d.ideas && d.ideas.ideas) || []).filter((x) => x.status === "baru").length;
    if (ideas) row(ideas, "ide konten baru", "Lihat", "agents", "ide");
    const archived = new Set(state.data.companies.filter((c) => c.status === "archived").map((c) => c.id));
    const scripts = d.scripts.filter((x) => x.words >= 48 && !x.audio && !(x.video && x.video.state) && !archived.has(x.company_id)).length;
    if (scripts) row(scripts, "naskah siap direkam", "Buka", "agents", "naskah");
    const failed = (d.queue || []).filter((x) => x.status === "gagal").length;
    if (failed) row(failed, "riset Pragos gagal", "Lihat", "agents", "ide");
    box.replaceChildren(title, rows.length ? h("div", { class: "todo-list" }, ...rows) : h("p", { class: "ok-text small", text: "✓ Semua beres. Karyawan AI bekerja otomatis sesuai jadwal." }));
  }

  // ---------- cadangan database D1 → R2 ----------
  async function renderBackup(box) {
    const title = h("h3", { text: "Cadangan database" });
    let d;
    try { d = (await api("/api/admin/backup")).data; } catch (e) { box.replaceChildren(title, h("p", { class: "err", text: e.message })); return; }
    const kb = (n) => (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
    const btn = h("button", { class: "btn sm", type: "button", text: "Buat cadangan sekarang" });
    btn.onclick = async () => {
      btn.disabled = true; btn.textContent = "Mencadangkan…";
      try { const r = await api("/api/admin/backup", "POST"); toast(`Cadangan dibuat (${kb(r.data.size)}).`); renderBackup(box); }
      catch (e) { toast(e.message); btn.disabled = false; btn.textContent = "Buat cadangan sekarang"; }
    };
    const rows = d.items.length ? h("ul", { class: "small" }, ...d.items.slice(0, 6).map((x) => h("li", {},
      h("a", { href: "/api/admin/backup/file?name=" + encodeURIComponent(x.name), text: when(x.at) }),
      ` · ${kb(x.size)} · ${Object.entries(x.counts).map(([t, n]) => `${t} ${n}`).join(", ")}${x.trigger === "cron" ? " · otomatis" : ""}`)))
      : h("p", { class: "small", text: "Belum ada cadangan. Tekan tombol di bawah untuk membuat yang pertama." });
    box.replaceChildren(title,
      h("p", { class: "muted small", text: `${d.schedule}. Disimpan pribadi di R2 (_system/backups/), tidak bisa dibuka publik. Ketuk tanggal untuk mengunduh. Data tidak pernah dihapus atau diubah oleh cadangan.` }),
      rows, h("div", { class: "toolbar" }, btn));
  }

  // ---------- game Juragan Saham: Bursa Pemain ----------
  async function renderGame(box) {
    const title = h("h3", { text: "Game Juragan Saham" });
    let d;
    try { d = (await api("/api/admin/game")).data; } catch (e) { box.replaceChildren(title, h("p", { class: "err", text: e.message })); return; }
    if (!d.siap) {
      const buka = h("button", { class: "btn sm", type: "button", text: "Buka Bursa Pemain dan papan peringkat" });
      buka.onclick = async () => { buka.disabled = true; try { await api("/api/admin/migrate", "POST", { name: "0007_game_bursa.sql" }); await api("/api/admin/migrate", "POST", { name: "0008_game_ekstrem.sql" }); toast("Bursa Pemain dan papan peringkat dibuka."); renderGame(box); } catch (e) { toast(e.message); buka.disabled = false; } };
      box.replaceChildren(title, h("p", { class: "small", text: "Gamenya sudah bisa dimainkan. Bursa antar pemain dan papan skor belum dibuka. Tombol ini hanya menambah tabel baru, data lama tidak berubah." }), h("div", { class: "toolbar" }, buka));
      return;
    }
    const bukaE = d.ekstremSiap ? null : h("button", { class: "btn sm", type: "button", text: "Buka papan peringkat Ekstrem" });
    if (bukaE) bukaE.onclick = async () => { bukaE.disabled = true; try { await api("/api/admin/migrate", "POST", { name: "0008_game_ekstrem.sql" }); toast("Papan peringkat Ekstrem dibuka."); renderGame(box); } catch (e) { toast(e.message); bukaE.disabled = false; } };
    const baris = (jenis, x, ket) => { const b = h("button", { class: "btn sm", type: "button", text: x.sembunyi ? "Tampilkan" : "Sembunyikan" });
      b.onclick = async () => { b.disabled = true; try { await api("/api/admin/game", "POST", { jenis, id: x.id, sembunyi: !x.sembunyi }); renderGame(box); } catch (e) { toast(e.message); b.disabled = false; } };
      return h("li", {}, `${x.nama}${ket ? ` (${ket})` : ""} `, b); };
    box.replaceChildren(title, h("p", { class: "small", text: `${d.jumlah} pemain terdaftar. Sembunyikan nama yang tidak pantas; pemainnya langsung hilang dari papan skor.` }),
      h("h4", { text: "Papan skor minggu ini" }), d.papan.length ? h("ol", { class: "small" }, ...d.papan.map((x) => h("li", { text: `${x.nama}, Rp${x.nilai.toLocaleString("id-ID")}` }))) : h("p", { class: "small", text: "Belum ada pemain yang masuk papan skor." }),
      h("h4", { text: "Peringkat mode Ekstrem" }), bukaE || (d.ekstrem.length ? h("ul", { class: "small" }, ...d.ekstrem.map((x) => baris("pemain", x, `peringkat ${x.ke}, ${x.hari} hari`))) : h("p", { class: "small", text: "Belum ada rekor yang tercatat." })),
      h("h4", { text: "Pemain terbaru" }), d.pemain.length ? h("ul", { class: "small" }, ...d.pemain.slice(0, 12).map((x) => baris("pemain", x))) : h("p", { class: "small", text: "Belum ada pemain." }),
      h("h4", { text: "Perusahaan pemain" }), d.usaha.length ? h("ul", { class: "small" }, ...d.usaha.slice(0, 12).map((x) => baris("usaha", x, `${x.kode}, milik ${x.pemilik}`))) : h("p", { class: "small", text: "Belum ada perusahaan pemain." }));
  }

  // ---------- Google Search Console (verifikasi file HTML) ----------
  async function renderSearchConsole(box) {
    const title = h("h3", { text: "Google Search Console" });
    let d;
    try { d = (await api("/api/admin/site")).data; } catch (e) { box.replaceChildren(title, h("p", { class: "err", text: e.message })); return; }
    const site = location.origin;
    const input = h("input", { type: "text", placeholder: "google1234abcd5678ef90.html", "aria-label": "Nama file verifikasi Google" });
    input.value = d.google_file || "";
    const save = h("button", { class: "btn sm", type: "button", text: "Simpan" });
    save.onclick = async () => {
      save.disabled = true;
      try { const r = await api("/api/admin/site", "POST", { google: input.value }); toast(r.data.google_file ? "Tersimpan. Kembali ke Google lalu tekan Verifikasi." : "Kode verifikasi dihapus."); renderSearchConsole(box); }
      catch (e) { toast(e.message); save.disabled = false; }
    };
    const status = d.google_file
      ? h("p", { class: "small" }, h("span", { class: "badge published", text: "aktif" }), " File verifikasi tersedia di ", h("a", { href: "/" + d.google_file, target: "_blank", rel: "noopener", text: "/" + d.google_file }), ".")
      : h("p", { class: "small", text: "Belum ada file verifikasi." });
    box.replaceChildren(title, status,
      h("ol", { class: "small" },
        h("li", { text: `Buka search.google.com/search-console, pilih Awalan URL, isi ${site}/` }),
        h("li", { text: "Pilih metode File HTML. Salin nama filenya (google….html) dan tempel di bawah, lalu Simpan." }),
        h("li", { text: "Kembali ke Google, tekan Verifikasi." }),
        h("li", { text: `Setelah terverifikasi, buka menu Sitemap dan kirim: sitemap.xml` })),
      h("div", { class: "toolbar" }, input, save));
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
      h("div", { class: "stats mini-stats compact-4" }, tile("Hari ini", d.today, ""), tile("7 hari", d.last7, ""), tile("30 hari", d.range, ""), tile("Total", d.total, "")),
      h("div", { class: "chart" }, h("p", { class: "chart-title", text: "Kunjungan per hari (30 hari, WIB)" }), h("div", { class: "cols", role: "group", "aria-label": "Grafik kunjungan harian" }, ...cols),
        h("div", { class: "axis" }, h("span", { text: shortDay(d.daily[0].day) }), h("span", { text: "Hari ini" })), readout, table),
      h("details", { class: "chart-table" }, h("summary", { text: "Halaman terpopuler (30 hari)" }), pages,
        h("p", { class: "muted small", text: "Dihitung tanpa cookie dan tanpa menyimpan IP. Bot, browser otomatis, halaman 404, dan Admin Studio tidak dihitung." })));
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
      ...(type === "videos" ? videoPanels() : []),
      h("div", { class: "toolbar" }, search, seg),
      h("div", { class: "list" }, ...(rows.length ? rows.map((x) => rowFor(type, x)) : [h("p", { class: "muted", text: "Belum ada data pada filter ini." })])));
  }
  // tab Video: "Menunggu tinjauan" selalu terlihat paling atas, pengaturan video otomatis dilipat di bawahnya.
  // Dibuat sekali per kunjungan tab (pencarian daftar tidak memuat ulang pemutar video).
  function videoPanels() {
    if (state.vidPanels && state.vidPanelsView === state.viewSeq) return state.vidPanels;
    const pend = h("div", { class: "panel vid-pending" }, h("h3", { text: "Menunggu tinjauan" }), h("p", { class: "muted small", text: "Memuat…" }));
    const box = h("details", { class: "fold vid-fold" }, h("summary", { text: "Pengaturan & antrean video otomatis" }));
    videoView(box, pend);
    state.vidPanelsView = state.viewSeq; return (state.vidPanels = [pend, box]);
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

  let jumpK = (id) => { const el = $(id); if (el) el.scrollIntoView({ behavior: "smooth" }); }; // diganti renderKantor: pindah baris lalu gulir
  async function renderKantor() {
    const head = h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Karyawan AI" }), h("h2", { text: "Kantor AI" })));
    const roomBox = h("div", { class: "panel kantor-room" }, h("p", { class: "muted small", text: "Memuat ruang kantor…" }));
    const ideaBox = h("div", { class: "panel kantor-ideas", id: "kantor-ideas" }, h("h3", { text: "Ide konten minggu ini" }), h("p", { class: "muted small", text: "Memuat…" }));
    const scriptBox = h("div", { class: "panel kantor-scripts", id: "kantor-scripts" }, h("h3", { text: "Naskah Shorts / TikTok" }), h("p", { class: "muted small", text: "Memuat…" }));
    const repBox = h("div", { class: "panel kantor-report" }, h("h3", { text: "Laporan mingguan" }), h("p", { class: "muted small", text: "Memuat…" }));
    const inBox = h("div", { class: "panel kantor-inbox", id: "kantor-inbox" }, h("h3", { text: "Kotak Persetujuan" }), h("p", { class: "muted small", text: "Memuat…" }));
    const logBox = h("div", { class: "panel kantor-log" }, h("h3", { text: "Aktivitas karyawan" }), h("p", { class: "muted small", text: "Memuat…" }));
    const qBox = h("div", { class: "panel kantor-queue", id: "kantor-queue" }, h("h3", { text: "Antrean Periset" }), h("p", { class: "muted small", text: "Memuat…" }));
    const roomFold = h("details", { class: "fold room-fold", open: localStorage.getItem("onivla-room") === "0" ? null : true,
      ontoggle: (e) => localStorage.setItem("onivla-room", e.target.open ? "1" : "0") }, h("summary", { text: "Ruang kantor — 5 karyawan" }), roomBox);
    const tools = h("details", { class: "fold" }, h("summary", { text: "Laporan, aktivitas & alat manual" }), repBox, logBox, ...agentTools());
    const growBox = h("details", { class: "fold grow-fold" }, h("summary", { text: "Pertumbuhan otomatis" }));
    const vidNote = h("div", { class: "panel vid-note" }, h("p", { class: "small", text: "▶ Video otomatis (pratinjau, setujui & unggah, pengaturan) sekarang ada di tab Video." }),
      h("button", { class: "btn ghost sm", type: "button", text: "Buka tab Video", onclick: () => goView("videos") }));
    const fbBox = h("details", { class: "fold fb-fold" }, h("summary", { text: "Kartu berita Facebook" }));
    // baris menu Kantor: satu kelompok tampil sekaligus agar tidak perlu menggulir jauh (pilihan terakhir diingat)
    const KTABS = [["setuju", "✅ Persetujuan", [vidNote, inBox]], ["naskah", "🎬 Naskah", [scriptBox]], ["ide", "💡 Ide & Riset", [ideaBox, qBox]],
      ["tim", "👥 Karyawan", [roomFold, tools]], ["otomatis", "⚙️ Otomatis", [growBox, fbBox]]];
    const kbar = h("div", { class: "ktabs", role: "tablist", "aria-label": "Bagian Kantor" });
    const showK = (key) => { if (!KTABS.some((t) => t[0] === key)) key = "setuju"; localStorage.setItem("onivla-ktab", key);
      for (const [k, , els] of KTABS) els.forEach((el) => { el.hidden = k !== key; });
      kbar.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.k === key))); };
    kbar.append(...KTABS.map(([k, label]) => h("button", { type: "button", role: "tab", "data-k": k, text: label, onclick: () => { showK(k); kbar.scrollIntoView({ block: "nearest" }); } })));
    jumpK = (id) => { const el = $(id); const t = KTABS.find(([, , els]) => els.some((x) => x === el || x.contains(el))); if (t) showK(t[0]); if (el) el.scrollIntoView({ behavior: "smooth" }); };
    view().replaceChildren(head, kbar, vidNote, inBox, growBox, fbBox, ideaBox, scriptBox, qBox, roomFold, tools);
    showK(localStorage.getItem("onivla-ktab") || "setuju");
    api("/api/admin/kantor/video").then((r) => { const n = (r.data.items || []).filter((x) => x.state === "pratinjau").length; if (!n) return;
      vidNote.classList.add("hot"); vidNote.querySelector("p").textContent = `▶ ${n} video menunggu tinjauan Anda. Tonton lalu setujui atau tolak di tab Video.`;
      vidNote.querySelector("button").className = "btn sm"; }).catch(() => {});
    kartuView(fbBox);
    let d;
    try { d = (await api("/api/admin/kantor")).data; } catch (e) { inBox.replaceChildren(h("h3", { text: "Kotak Persetujuan" }), h("p", { class: "err", text: e.message })); return; }
    // angka kecil di baris menu: yang menunggu Anda
    const kn = (k, n) => { const b = kbar.querySelector(`[data-k="${k}"]`); if (b && n) b.append(h("span", { class: "kn", text: String(n) })); };
    kn("setuju", d.inbox.length); kn("ide", ((d.ideas && d.ideas.ideas) || []).filter((x) => x.status === "baru").length + (d.queue || []).filter((x) => x.status === "gagal").length);

    // Peringatan jatah ElevenLabs (hampir/habis bulan ini)
    const al = d.tts && d.tts.alert;
    if (al) inBox.before(h("div", { class: "panel" }, h("p", { class: al.kind === "hampir" ? "small" : "err", text: `${al.kind === "hampir" ? "⚠️" : "⛔"} ${al.text}` }), h("p", { class: "muted small", text: ago(al.at) })));
    officeView(roomBox, d);
    const ft = d.fyp_target, oldFt = document.getElementById("kantor-fyp"); if (oldFt) oldFt.remove();
    if (ft && ft.judged) { const N = (x) => Number(x || 0).toLocaleString("id-ID");
      inBox.before(h("div", { class: "panel", id: "kantor-fyp" }, h("h3", {}, "Target FYP ", h("span", { class: "badge " + (ft.hits ? "published" : "draft"), text: `${ft.hits} tembus` })),
        h("div", { class: "kpis" }, ...[["Target per video", N(ft.target), "penonton"], ["Biasanya berhenti di", N(ft.median), `${ft.judged} video dinilai`], ["Tertinggi", N(ft.max), ft.hits ? "" : `${ft.days} hari belum tembus`]]
          .map(([k, v, s]) => h("div", { class: "kpi" }, h("span", { class: "muted small", text: k }), h("b", { text: v }), h("span", { class: "muted small", text: s })))),
        ft.next ? h("p", { class: "small warn-text", text: `Unggah video berikutnya setelah pukul ${new Date(ft.next).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} (jarak 6 jam).` }) : null,
        ft.openings && ft.openings.length ? h("p", { class: "small", text: "Hasil jenis pembuka: " + ft.openings.map((o) => `${o.name} ${N(o.median)} (${o.n} video)`).join(" · ") }) : null,
        h("ul", {}, ...ft.tips.map((t) => h("li", { class: "small", text: t }))))); }
    growthView(growBox, d);
    ideasView(ideaBox, d);
    scriptsView(scriptBox, d);

    // Laporan
    const repBtn = h("button", { class: "btn ghost sm", type: "button", text: "Susun laporan sekarang" });
    repBtn.onclick = async () => { busy(repBtn, true); try { await api("/api/admin/kantor/report", "POST"); toast("Laporan disusun."); renderKantor(); } catch (e) { toast(e.message); busy(repBtn, false, "Susun laporan sekarang"); } };
    const r = d.report;
    if (!r) repBox.replaceChildren(h("h3", { text: "Laporan mingguan" }), h("p", { class: "muted small", text: "Belum ada laporan. Perencana menyusunnya otomatis tiap Senin pukul 08.17 WIB, atau tekan tombol di bawah." }), h("div", { class: "toolbar" }, repBtn));
    else {
      const n = r.numbers, tiles = [];
      if (n.site) tiles.push(["Pengunjung situs (7 hari)", n.site.views7.toLocaleString("id-ID"), n.site.prev7 ? `minggu lalu ${n.site.prev7.toLocaleString("id-ID")}` : ""]);
      if (n.youtube) tiles.push(["Views YouTube (video terbaru)", n.youtube.total_views.toLocaleString("id-ID"), `${n.youtube.new_this_week} video baru minggu ini`]);
      tiles.push(["Menunggu persetujuan", String(r.pending), "draft"]);
      repBox.replaceChildren(...[h("h3", { text: "Laporan mingguan" }),
        h("p", { class: "muted small", text: `${new Date(r.at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })} · periode ${n.period.from} s.d. ${n.period.to} · oleh Perencana` }),
        h("div", { class: "kpis" }, ...tiles.map(([k, v, s]) => h("div", { class: "kpi" }, h("span", { class: "muted small", text: k }), h("b", { text: v }), s ? h("span", { class: "muted small", text: s }) : null))),
        r.advice.summary ? h("p", { text: r.advice.summary }) : null,
        h("h4", { text: "Saran Perencana" }), h("ul", {}, ...r.advice.tips.map((t) => h("li", { text: t }))),
        n.youtube && n.youtube.top.length ? h("p", { class: "muted small", text: "Video teratas: " + n.youtube.top.map((t) => `${t.title} (${t.views.toLocaleString("id-ID")} views)`).join(" · ") }) : null,
        n.site && n.site.top.length ? h("p", { class: "muted small", text: "Halaman teratas: " + n.site.top.map((t) => `${t.path} (${t.views})`).join(" · ") }) : null,
        h("div", { class: "toolbar" }, repBtn)].filter(Boolean));
    }

    repBox.append(waView(d));

    // Kotak Persetujuan
    const decide = async (it, status, btn) => {
      if (status === "archived" && !confirm(`Tolak "${it.title}"? Item diarsipkan (tidak dihapus) dan bisa dipulihkan dari tab ${TYPE_LABEL[it.type]}.`)) return;
      if (status === "published" && it.type !== "videos" && !it.check && !confirm(`"${it.title}" belum dicek Tedy (Pemeriksa fakta). Tetap terbitkan?`)) return;
      if (status === "published" && it.check && it.check.verdict !== "lolos" && !confirm(`Tedy menandai "${it.title}": ${it.check.verdict}. Sudah Anda periksa dan tetap terbitkan?`)) return;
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
          checkView(it), autoLine(it)),
        h("div", { class: "acts" },
          h("button", { class: "btn ghost sm", type: "button", text: "Periksa", onclick: () => openItem(it) }),
          it.type !== "videos" ? h("button", { class: "btn ghost sm", type: "button", text: it.check ? "Cek fakta ulang" : "Cek fakta", onclick: (e) => runCheck(it, e.target) }) : null,
          h("button", { class: "btn sm", type: "button", text: "Setujui & terbitkan", onclick: (e) => decide(it, "published", e.target) }),
          h("button", { class: "btn ghost sm", type: "button", text: "Tolak", onclick: (e) => decide(it, "archived", e.target) })))))
        : h("p", { class: "muted small", text: "Tidak ada yang menunggu. Semua beres 👍" }),
      // Konten yang sudah tayang tetapi punya temuan Tedy: diperbaiki admin, tidak ada yang diubah otomatis.
      ...((d.fixes || []).length ? [h("h3", { id: "kantor-fixes" }, "Sudah tayang, perlu diperbaiki ", h("span", { class: "badge draft", text: String(d.fixes.length) })),
        h("div", { class: "cat-list" }, ...d.fixes.map((it) => h("div", { class: "cat-row inbox-row" },
          h("div", {}, h("span", { class: "tag-type", text: TYPE_LABEL[it.type] }), " ", h("b", { text: it.title }), it.urgent ? h("span", { class: "badge archived", text: "utama" }) : null,
            ...it.notes.map((t) => h("p", { class: "small warn-text", text: t }))),
          h("div", { class: "acts" }, h("button", { class: "btn sm", type: "button", text: "Perbaiki", onclick: () => openItem(it) }),
            h("button", { class: "btn ghost sm", type: "button", text: "Cek fakta ulang", onclick: (e) => runCheck(it, e.target) })))))] : []));

    // Antrean Periset
    const qName = h("input", { type: "text", placeholder: "mis. PT Telkom Indonesia (Persero) Tbk", autocomplete: "off", "aria-label": "Nama perusahaan untuk diriset" });
    const qAdd = h("button", { class: "btn ghost sm", type: "button", text: "Tambah ke antrean" });
    const addQ = async (name, btn) => { if (!name.trim()) return; btn.disabled = true; try { await api("/api/admin/kantor/queue", "POST", { name }); toast("Masuk antrean Periset."); renderKantor(); } catch (e) { toast(e.message); btn.disabled = false; } };
    qAdd.onclick = () => addQ(qName.value, qAdd);
    const qRun = h("button", { class: "btn sm", type: "button", text: "Riset 1 sekarang" });
    qRun.onclick = async () => { busy(qRun, true); try { const r = (await api("/api/admin/kantor/research-next", "POST")).data; await loadAll(); toast(r.length ? (r[0].ok ? `Draft profil dibuat: ${r[0].name}` : `Gagal: ${r[0].error}`) : "Antrean kosong."); renderKantor(); } catch (e) { toast(e.message); busy(qRun, false, "Riset 1 sekarang"); } };
    const QSTAT = { antre: "draft", selesai: "published", gagal: "archived" };
    qBox.replaceChildren(...[h("h3", { text: "Antrean Periset" }),
      h("p", { class: "muted small", text: `Pragos meriset ${(d.settings && d.settings.research_daily) || 2} nama tiap hari 09.17 WIB; antrean kurang diisi Giman otomatis; Tedy langsung mengecek drafnya.` }),
      h("div", { class: "toolbar" }, qName, qAdd, d.queue.some((x) => x.status === "antre") ? qRun : null),
      d.suggestions.length ? h("div", {}, h("p", { class: "small", text: "Usulan Perencana (induk usaha yang belum punya profil):" }),
        h("div", { class: "team" }, ...d.suggestions.map((x) => h("button", { class: "chip chip-btn", type: "button", text: "+ " + x.name, title: x.reason, onclick: (e) => addQ(x.name, e.target) })))) : null,
      d.queue.length ? h("div", { class: "cat-list" }, ...d.queue.slice(0, 15).map((x) => h("div", { class: "cat-row" },
        h("div", {}, h("b", { text: x.name }), " ", h("span", { class: "badge " + (QSTAT[x.status] || "draft"), text: x.status }), x.result ? h("p", { class: "muted small", text: x.result }) : null),
        x.status !== "selesai" ? h("button", { class: "btn ghost sm", type: "button", text: "Hapus", onclick: async (e) => { e.target.disabled = true; try { await api("/api/admin/kantor/queue", "POST", { name: x.name, remove: true }); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } } }) : null)))
        : h("p", { class: "muted small", text: "Antrean kosong." }),
      h("details", { class: "fold" }, h("summary", { text: "Riset otomatis" }), autoView(d))].filter(Boolean));

    // Aktivitas
    logBox.replaceChildren(h("h3", { text: "Aktivitas karyawan" }),
      h("div", { class: "team" }, ...d.desks.map((x) => h("span", { class: "chip", text: `${x.name} · ${x.role}` }))),
      d.log.length ? h("ul", { class: "log" }, ...d.log.slice(0, 20).map((e) => h("li", {}, h("b", { text: d.agents[e.agent] || e.agent }), ` — ${e.text} `, h("span", { class: "muted small", text: ago(e.at) }))))
        : h("p", { class: "muted small", text: "Belum ada aktivitas tercatat." }));
  }

  // Ruang kantor (SVG isometrik) ada di /assets/office.js — dipakai bersama halaman publik /kantor.
  const officeSvg = (d, sel, pick) => window.OnivLaOffice.svg({ desks: d.desks, bubbles: d.bubbles, fresh: ((d.ideas && d.ideas.ideas) || []).filter((x) => x.status === "baru").length, pending: d.inbox.length },
    { sel, pick, onBoard: () => jumpK("kantor-ideas"), onBoss: () => jumpK("kantor-inbox") });

  const DESK_ACTIONS = {
    perencana: (d) => [["Susun ide sekarang", "/api/admin/kantor/ideas", "Ide konten disusun."], ["Susun laporan", "/api/admin/kantor/report", "Laporan disusun."]],
    periset: (d) => d.tasks ? [["Riset 1 sekarang", "/api/admin/kantor/research-next", "Periset selesai."]] : [],
    pemeriksa: (d) => d.tasks ? [["Cek 1 draft sekarang", "/api/admin/kantor/check-next", "Cek fakta selesai."]] : [],
    penulis: () => [],
    sosmed: () => [["Cek YouTube sekarang", "/api/admin/youtube/sync", "YouTube dicek."]],
  };
  const DESK_JUMP = { periset: ["Lihat antrean", "kantor-queue"], penulis: ["Tulis naskah", "kantor-scripts"], perencana: ["Lihat ide", "kantor-ideas"], pemeriksa: ["Kotak Persetujuan", "kantor-inbox"] };
  function officeView(box, d) {
    let sel = state.kantorDesk || "perencana";
    const detail = h("div", { class: "desk-detail", "aria-live": "polite" });
    const showDetail = () => {
      const desk = d.desks.find((x) => x.key === sel) || d.desks[0];
      const acts = DESK_ACTIONS[desk.key](desk).map(([label, path, ok]) => h("button", { class: "btn sm", type: "button", text: label, onclick: async (e) => {
        busy(e.target, true);
        try { await api(path, "POST", {}); await loadAll(); toast(ok); renderKantor(); } catch (er) { toast(er.message); busy(e.target, false, label); } } }));
      const jump = DESK_JUMP[desk.key] ? h("button", { class: "btn ghost sm", type: "button", text: DESK_JUMP[desk.key][0], onclick: () => jumpK(DESK_JUMP[desk.key][1]) }) : null;
      detail.replaceChildren(...[
        h("div", { class: "desk-head" }, h("span", { class: `dot d-${desk.key}` }), h("b", { text: `${desk.name} · ${desk.role}` }),
          h("span", { class: "badge " + (desk.status === "kerja" ? "published" : "archived"), text: desk.label })),
        h("p", { class: "muted small", text: `${desk.job}. ${desk.week} tugas dalam 7 hari${desk.tasks ? ` · ${desk.tasks} menunggu` : ""}.` }),
        desk.recent.length ? h("ul", { class: "log" }, ...desk.recent.map((e) => h("li", {}, e.text, " ", h("span", { class: "muted small", text: ago(e.at) }))))
          : h("p", { class: "muted small", text: "Belum ada pekerjaan tercatat." }),
        acts.length || jump ? h("div", { class: "toolbar" }, ...acts, jump) : null].filter(Boolean));
    };
    const svg = officeSvg(d, sel, (k) => {
      sel = state.kantorDesk = k;
      for (const [key, el] of Object.entries(svg._desks)) el.querySelector(".desk-hit").setAttribute("fill-opacity", key === k ? 0.16 : 0);
      showDetail();
    });
    showDetail();
    box.replaceChildren(h("div", { class: "office-wrap" }, svg), detail,
      h("p", { class: "muted small", text: "Status dari catatan kerja nyata. Ketuk karyawan untuk detail." }));
  }

  // ---------- Ide konten (Perencana) ----------
  const KIND = { video: "Video", artikel: "Artikel", profil: "Profil" };
  const ISTAT = { baru: "draft", dipakai: "published", diabaikan: "archived", "sudah ada": "published" };
  function ideasView(box, d) {
    const doc = d.ideas || { ideas: [] };
    const run = h("button", { class: "btn ghost sm", type: "button", text: "Susun ide sekarang" });
    run.onclick = async () => { busy(run, true); try { await api("/api/admin/kantor/ideas", "POST", {}); toast("Ide konten disusun."); renderKantor(); } catch (e) { toast(e.message); busy(run, false, "Susun ide sekarang"); } };
    const act = (it, action, label, okMsg) => h("button", { class: "btn ghost sm", type: "button", text: label, onclick: async (e) => {
      e.target.disabled = true; try { await api("/api/admin/kantor/idea", "POST", { id: it.id, action }); toast(okMsg); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } } });
    const main = (it) => {
      if (it.kind === "profil") return act(it, "riset", "Riset profilnya", "Masuk antrean Periset.");
      if (it.kind === "artikel") return h("button", { class: "btn sm", type: "button", text: "Draft artikel", onclick: async (e) => {
        busy(e.target, true);
        try { const a = (await api("/api/admin/youtube/article", "POST", { video: it.video })).data; await api("/api/admin/kantor/idea", "POST", { id: it.id, action: "pakai" }); await loadAll(); toast(`Draft artikel: ${a.title}`); renderKantor(); }
        catch (er) { toast(er.message); busy(e.target, false, "Draft artikel"); } } });
      return h("button", { class: "btn sm", type: "button", text: "Jadikan naskah", onclick: async (e) => {
        busy(e.target, true);
        try { await api("/api/admin/kantor/script", "POST", { company: it.company_id, angle: it.angle || it.title, idea: it.id }); toast("Naskah ditulis."); renderKantor(); }
        catch (er) { toast(er.message); busy(e.target, false, "Jadikan naskah"); } } });
    };
    const list = (doc.ideas || []).slice().sort((a, b) => (a.status === "baru" ? 0 : 1) - (b.status === "baru" ? 0 : 1));
    box.replaceChildren(...[h("h3", { text: "Ide konten minggu ini" }),
      h("p", { class: "muted small", text: doc.at ? `Disusun Perencana ${ago(doc.at)} dari Wikipedia${doc.source && doc.source.tracked ? ` (${doc.source.tracked} perusahaan BEI dipantau)` : ""} · ${doc.by === "ai" ? "judul diusulkan AI dari profil bersumber" : "judul bawaan"} · otomatis tiap Senin 08.17 WIB. Perusahaan yang sudah punya video dilewati.` : "Belum ada ide. Disusun otomatis tiap Senin dari Wikipedia." }),
      list.length ? h("div", { class: "cat-list" }, ...list.map((it) => h("div", { class: "cat-row idea-row" + (it.status === "baru" ? "" : " done") },
        h("div", {}, it.trend ? h("span", { class: "tag-type trend-" + it.trend, text: it.trend === "melonjak" ? "Melonjak" : "Ramai" }) : null, it.trend ? " " : null, h("span", { class: "tag-type", text: KIND[it.kind] || it.kind }), " ", h("b", { text: it.title }), " ", it.status !== "baru" ? h("span", { class: "badge " + ISTAT[it.status], text: it.status }) : null,
          h("p", { class: "small", text: it.company }),
          it.angle ? h("p", { class: "small", text: it.angle }) : null,
          h("p", { class: "muted small", text: "Alasan: " + it.reason })),
        h("div", { class: "acts" }, ...(it.status === "baru" ? [main(it), act(it, "abaikan", "Abaikan", "Ide diabaikan.")] : it.status === "diabaikan" ? [act(it, "kembalikan", "Kembalikan", "Ide dikembalikan.")] : [])))))
        : doc.at ? h("p", { class: "muted small", text: doc.source && doc.source.error ? `Data Wikipedia belum terbaca: ${doc.source.error}. Pantauan dicoba lagi tiap jam.` : "Belum ada ide: data Wikipedia masih dikumpulkan (bertahap tiap jam). Coba Susun ide sekarang lagi nanti." }) : null,
      h("div", { class: "toolbar" }, run)].filter(Boolean));
  }

  // skor kelayakan FYP 1-100 (panduan dari hal yang bisa diukur sebelum diunggah, bukan jaminan)
  const fypView = (f) => !f ? null : h("details", { class: "fyp" },
    h("summary", {}, h("span", { class: "fyp-score " + (f.score >= 80 ? "hi" : f.score >= 60 ? "mid" : "lo"), text: `${f.score}` }), h("b", { text: ` Skor FYP · ${f.label}` }), f.estimate ? h("span", { class: "muted small", text: " (perkiraan, video belum jadi)" }) : null),
    h("ul", { class: "fyp-parts" }, ...f.parts.map((p) => h("li", {}, h("span", { class: p.got >= p.max ? "ok-text" : "warn-text", text: `${p.got >= p.max ? "✓" : "⚠️"} ${p.name} ${p.max ? `${p.got}/${p.max}` : p.got}` }), p.tip ? h("span", { class: "muted", text: ` · ${p.tip}` }) : null))),
    h("p", { class: "muted small", text: "Panduan dari hook, durasi, pancingan, ajakan komentar, judul, topik, dan mutu gambar. Masuk FYP tetap ditentukan penonton setelah video tayang (ditonton sampai habis, diulang, dikomentari, dibagikan)." }));

  // ---------- Naskah Shorts/TikTok (Penulis) ----------
  const scriptText = (x) => [x.title, x.teaser ? `TEASER: ${x.teaser}` : "", "", `HOOK: ${x.hook}`, "", ...x.points.map((p, i) => `${i + 1}. ${p}`), "", `PENUTUP: ${x.closing}`,
    x.onscreen.length ? `\nTEKS LAYAR: ${x.onscreen.join(" | ")}` : "", x.caption ? `\nCAPTION: ${x.caption}` : ""].join("\n").replace(/\n{3,}/g, "\n\n").trim();
  function scriptCard(x) {
    return h("div", { class: "script-card" }, ...[
      h("div", { class: "agent-block-head" }, h("b", { text: x.title }), copyBtn(() => scriptText(x))),
      h("p", { class: "muted small", text: `${x.company} · ${x.words} kata (±${Math.round(x.words / 2.3)} detik) · ${ago(x.at)}` }),
      x.words < 48 ? h("p", { class: "small warn-text", text: `⚠ Terlalu pendek (${x.words} kata, target 55–65). Tulis ulang sebelum dipakai.` }) : x.words > 75 ? h("div", { class: "toolbar" }, h("p", { class: "small warn-text", text: `⚠ Terlalu panjang (${x.words} kata, ±${Math.round(x.words / 2.3)} detik). Target 55–65 kata (25–30 detik) agar ditonton sampai habis.` }),
        !(x.video && x.video.state === "terunggah") ? h("button", { class: "btn sm", type: "button", text: "Padatkan jadi ±60 kata", onclick: async (e) => {
          busy(e.target, true);
          try { const r = (await api("/api/admin/kantor/script", "POST", { id: x.id, action: "padatkan" })).data; busy(e.target, false, "Padatkan lagi");
            // usulan ditampilkan dulu; baru tersimpan setelah admin menekan "Pakai hasil ini"
            const box = h("div", { class: "agent-block pad-draft" }, h("b", { text: `Usulan: ${r.words} kata (±${Math.round(r.words / 2.3)} detik)` }),
              r.unverified.length ? h("p", { class: "small warn-text", text: `Periksa angka ini: ${r.unverified.join(", ")}` }) : null,
              h("p", { class: "small" }, h("b", { text: "Judul: " }), r.title), h("p", { class: "small" }, h("b", { text: "Teaser: " }), r.teaser || "—"),
              h("p", { class: "small" }, h("b", { text: "Hook: " }), r.hook), h("ol", { class: "small" }, ...r.points.map((p) => h("li", { text: p }))), h("p", { class: "small" }, h("b", { text: "Penutup: " }), r.closing),
              h("p", { class: "muted small", text: "Baca dulu: pastikan faktanya benar. Naskah lama baru diganti setelah Anda menekan Pakai." }),
              h("div", { class: "toolbar" }, h("button", { class: "btn sm", type: "button", text: "Pakai hasil ini", onclick: async (ev) => {
                if (x.audio && !confirm("Narasi berubah, jadi audio lama dilepas dan perlu direkam ulang. Lanjut?")) return;
                busy(ev.target, true); try { await api("/api/admin/kantor/script", "POST", { id: x.id, title: r.title, teaser: r.teaser, hook: r.hook, points: r.points, closing: r.closing, onscreen: r.onscreen, caption: r.caption }); toast(`Naskah dipadatkan: ${r.words} kata.`); renderKantor(); } catch (er) { toast(er.message); busy(ev.target, false, "Pakai hasil ini"); } } }),
                h("button", { class: "btn ghost sm", type: "button", text: "Batal", onclick: () => box.remove() })));
            const old = e.target.closest(".toolbar").parentElement.querySelector(".pad-draft"); if (old) old.remove(); e.target.closest(".toolbar").after(box); }
          catch (er) { toast(er.message); busy(e.target, false, "Padatkan jadi ±60 kata"); } } }) : null) : null,
      fypView(x.fyp),
      x.unverified.length ? h("p", { class: "small warn-text", text: `Periksa angka ini (tidak ada di profil): ${x.unverified.join(", ")}` }) : null,
      teaserBox(x),
      h("p", {}, h("b", { text: "Hook: " }), x.hook),
      h("ol", {}, ...x.points.map((p) => h("li", { text: p }))),
      h("p", {}, h("b", { text: "Penutup: " }), x.closing),
      x.eleven ? h("details", { class: "eleven" }, h("summary", { text: "Narasi untuk ElevenLabs" }),
        h("p", { class: "muted small", text: "Angka, persen, dan singkatan sudah ditulis seperti diucapkan. Tempel di ElevenLabs (Text to Speech); baris kosong = jeda. Tanpa judul dan teks layar." }),
        h("div", { class: "agent-block" }, h("div", { class: "agent-block-head" }, h("b", { text: `±${Math.round(x.eleven.split(/\s+/).length / 2.3)} detik` }), copyBtn(() => x.eleven)),
          (() => { const ta = h("textarea", { rows: 8, readonly: true, "aria-label": "Narasi ElevenLabs" }); ta.value = x.eleven; return ta; })())) : null,
      x.onscreen.length ? h("div", { class: "team" }, ...x.onscreen.map((t) => h("span", { class: "chip", text: t }))) : null,
      x.caption ? h("p", { class: "muted small", text: "Caption: " + x.caption }) : null,
      audioView(x)].filter(Boolean));
  }
  // teaser: teks besar 2-5 kata di detik pertama video (penonton memutuskan menggeser atau tidak dalam ±1 detik)
  function teaserBox(x) {
    const done = x.video && x.video.state === "terunggah";
    if (done) return x.teaser ? h("p", {}, h("b", { text: "Teaser: " }), x.teaser) : null;
    const inp = h("input", { type: "text", maxlength: "32", placeholder: "mis. Lahir Sejak 1992?", autocomplete: "off", "aria-label": "Teaser detik pertama" });
    inp.value = x.teaser || "";
    const save = h("button", { class: "btn ghost sm", type: "button", text: "Simpan teaser", onclick: async (e) => {
      e.target.disabled = true;
      try { await api("/api/admin/kantor/script", "POST", { id: x.id, teaser: inp.value }); toast("Teaser disimpan. Render ulang videonya agar ikut berubah."); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } } });
    return h("div", { class: "teaser-box" }, h("label", { class: "field" }, "Teaser detik pertama (2–5 kata, tampil besar di awal video; kosong = judul)", inp), h("div", { class: "toolbar" }, save));
  }
  function audioView(x) {
    const t = state.tts || {};
    const src = `/api/admin/kantor/audio?id=${encodeURIComponent(x.id)}`;
    const make = h("button", { class: x.audio ? "btn ghost sm" : "btn sm", type: "button", text: x.audio ? "Buat ulang audio" : "Buat audio narasi", onclick: async (e) => {
      if (x.audio && !confirm("Buat ulang audio? Ini memakai kuota huruf ElevenLabs lagi.")) return;
      busy(e.target, true);
      try { const r = (await api("/api/admin/kantor/audio", "POST", { id: x.id })).data; toast(`Audio jadi (${r.chars} huruf).`); renderKantor(); }
      catch (er) { toast(er.message); busy(e.target, false, x.audio ? "Buat ulang audio" : "Buat audio narasi"); } } });
    const ready = t.configured && t.voice_id;
    return h("div", { class: "audio-box" }, ...[
      x.audio ? h("p", { class: "small ok-text", text: `🔊 Audio ElevenLabs ${ago(x.audio.at)} · ${x.audio.chars} huruf` }) : null,
      x.audio ? h("audio", { controls: true, preload: "none", src }) : null,
      h("div", { class: "toolbar" }, ...[ready ? make : null, x.audio ? h("a", { class: "btn ghost sm", href: src + "&download=1", text: "Unduh MP3" }) : null].filter(Boolean)),
      !ready && !x.audio ? h("p", { class: "muted small", text: t.configured ? "Pilih suara ElevenLabs dulu (Voice ID) di pengaturan audio di atas." : "Audio otomatis belum aktif: pasang kunci API ElevenLabs (lihat pengaturan audio di atas)." }) : null].filter(Boolean));
  }
  function ttsView(d) {
    const t = d.tts || {};
    const voice = h("input", { type: "text", placeholder: "Voice ID, mis. 21m00Tcm4TlvDq8ikWAM", autocomplete: "off", "aria-label": "Voice ID ElevenLabs" });
    voice.value = t.voice_id || "";
    const limit = h("input", { type: "number", min: "500", step: "500", "aria-label": "Batas huruf per bulan" });
    limit.value = String(t.monthly_limit || 9000);
    const save = h("button", { class: "btn sm", type: "button", text: "Simpan", onclick: async (e) => {
      e.target.disabled = true;
      try { await api("/api/admin/kantor/tts", "POST", { voice_id: voice.value, monthly_limit: Number(limit.value) }); toast("Pengaturan audio disimpan."); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } } });
    const auto = h("button", { class: "btn ghost sm", type: "button", text: t.auto_audio ? "Matikan audio otomatis" : "Nyalakan audio otomatis", onclick: async (e) => {
      e.target.disabled = true;
      try { await api("/api/admin/kantor/tts", "POST", { auto_audio: !t.auto_audio }); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } } });
    return h("details", { class: "tts-box", open: !(t.configured && t.voice_id) ? true : null }, ...[
      h("summary", { text: `Audio narasi ElevenLabs — ${t.configured ? (t.voice_id ? (t.auto_audio ? "aktif, otomatis" : "aktif, manual") : "pilih suara") : "belum dipasang"}` }),
      h("p", { class: `small ${t.configured ? "ok-text" : "warn-text"}`, text: t.configured ? "✓ Kunci API ElevenLabs terpasang (secret Cloudflare)." : "Kunci API belum dipasang. Buat di ElevenLabs → Profile → API Keys, lalu simpan di Cloudflare → Workers → onivla-3-0 → Settings → Variables and Secrets → Add → Secret, nama ELEVENLABS_API_KEY. Jangan kirim kuncinya lewat chat." }),
      h("p", { class: "muted small", text: `Pemakaian ${t.used || 0} / ${t.monthly_limit || 9000} huruf bulan ini. Paket gratis ElevenLabs ±10.000 huruf per bulan; untuk channel yang dimonetisasi, cek syarat lisensi komersial paketnya.` }),
      h("label", { class: "field" }, "Voice ID (ElevenLabs → Voices → pilih suara → Copy Voice ID)", voice),
      h("label", { class: "field" }, "Batas huruf per bulan", limit),
      h("div", { class: "toolbar" }, save, t.configured && t.voice_id ? auto : null)].filter(Boolean));
  }
  function scriptsView(box, d) {
    const cos = state.data.companies.filter((c) => c.status !== "archived");
    const sel = h("select", { "aria-label": "Profil perusahaan untuk naskah" }, h("option", { value: "", text: "— pilih profil perusahaan —" }),
      ...cos.map((c) => h("option", { value: c.id, text: c.name + (c.status === "draft" ? " (draft)" : "") })));
    const angle = h("input", { type: "text", placeholder: "Sudut cerita (opsional), mis. bangkit setelah krisis 1998", autocomplete: "off" });
    const out = h("div", { class: "agent-out", "aria-live": "polite" });
    const btn = h("button", { class: "btn", type: "button", text: "Tulis naskah" });
    btn.onclick = async () => {
      if (!sel.value) { toast("Pilih profil perusahaan dulu."); return; }
      busy(btn, true); out.replaceChildren();
      try { const x = (await api("/api/admin/kantor/script", "POST", { company: sel.value, angle: angle.value })).data; out.replaceChildren(scriptCard(x)); toast("Naskah ditulis."); }
      catch (e) { out.replaceChildren(h("p", { class: "err", text: e.message })); }
      finally { busy(btn, false, "Tulis naskah"); }
    };
    state.tts = d.tts || {};
    const st = d.settings || {}, autoOn = st.auto_scripts !== false;
    const autoTgl = h("button", { class: "btn ghost sm", type: "button", text: autoOn ? "Matikan naskah otomatis" : "Nyalakan naskah otomatis", onclick: async (e) => {
      e.target.disabled = true;
      try { await api("/api/admin/kantor/settings", "POST", { auto_scripts: !autoOn }); toast(autoOn ? "Naskah otomatis dimatikan." : "Naskah otomatis dinyalakan."); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } } });
    const autoRun = h("button", { class: "btn ghost sm", type: "button", text: "Tulis 2 naskah otomatis sekarang", onclick: async (e) => {
      busy(e.target, true);
      try { const r = (await api("/api/admin/kantor/auto-scripts", "POST", {})).data; const ok = r.filter((x) => !x.error); toast(ok.length ? `Naskah ditulis: ${ok.map((x) => x.company).join(", ")}` : r.length ? `Gagal: ${r[0].error}` : "Tidak ada profil terbit tanpa video/naskah."); renderKantor(); }
      catch (er) { toast(er.message); busy(e.target, false, "Tulis 2 naskah otomatis sekarang"); } } });
    const lastAuto = st.last_scripts ? h("p", { class: "muted small", text: `Terakhir ${ago(st.last_scripts.at)}: ${st.last_scripts.items.length ? st.last_scripts.items.map((x) => x.error ? `${x.company} gagal` : `${x.company} (${x.why})`).join("; ") : "tidak ada yang perlu ditulis"}.` }) : null;
    const archived = new Set(state.data.companies.filter((c) => c.status === "archived").map((c) => c.id));
    const usable = d.scripts.filter((x) => x.words >= 48 && !archived.has(x.company_id)), short = d.scripts.filter((x) => x.words < 48 || archived.has(x.company_id)); // target 55-65 kata
    const item = (x) => h("details", { class: "script-item" },
      h("summary", {}, h("b", { text: x.title }), h("span", { class: "muted small", text: ` · ${x.company.replace(/^PT\s+|\s+Tbk\.?$/g, "")} · ±${Math.round(x.words / 2.3)} dtk${x.audio ? " · 🔊" : ""}` })),
      scriptCard(x));
    box.replaceChildren(...[h("h3", { text: "Naskah Shorts / TikTok" }),
      h("p", { class: "small " + (autoOn ? "ok-text" : "muted"), text: autoOn ? `✓ Otomatis tiap hari 08.17 WIB: Bagong menulis ${Number(st.scripts_daily) || 1} naskah + audio dari profil terbit tanpa video. Setelah 24 jam masa tinjau, naskah jadi video otomatis.` : "Naskah otomatis mati." }),
      autoOn ? h("div", { class: "cat-row" }, h("div", {}, h("b", { text: "Naskah per hari" }), h("p", { class: "muted small", text: "Sesuaikan dengan kuota ElevenLabs (±1.000 huruf per naskah) dan stok profil terbit." })),
        h("div", { class: "acts" }, ...[1, 2, 3].map((n) => h("button", { class: n === (Number(st.scripts_daily) || 1) ? "btn sm" : "btn ghost sm", type: "button", text: String(n), "aria-pressed": String(n === (Number(st.scripts_daily) || 1)), onclick: async (e) => {
          e.target.disabled = true; try { await api("/api/admin/kantor/settings", "POST", { scripts_daily: n }); toast(`Bagong menulis ${n} naskah per hari.`); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } } })))) : null,
      usable.length ? h("div", { class: "script-list" }, ...usable.map(item)) : h("p", { class: "muted small", text: "Belum ada naskah siap pakai." }),
      lastAuto, h("div", { class: "toolbar" }, autoRun), out,
      h("details", { class: "fold" }, h("summary", { text: "Tulis manual, audio ElevenLabs & pengaturan" }),
        h("label", { class: "field" }, "Profil perusahaan", sel), h("label", { class: "field" }, "Sudut cerita", angle),
        h("div", { class: "toolbar" }, btn, autoTgl), ttsView(d),
        short.length ? h("details", {}, h("summary", { text: `Naskah lama: terlalu pendek / profil diarsipkan (${short.length})` }), ...short.map(scriptCard)) : null)].filter(Boolean));
  }

  // ---------- Riset otomatis (Giman mengisi antrean) ----------
  // ---------- Pertumbuhan otomatis ----------
  const left = (iso) => { const m = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 60000)); return m >= 90 ? `±${Math.round(m / 60)} jam` : `${m} menit`; };
  function autoLine(it) {
    const a = it.auto; if (!a) return null;
    const hold = (on, label) => h("button", { class: "btn ghost sm", type: "button", text: label, onclick: async (e) => {
      e.target.disabled = true;
      try { await api("/api/admin/kantor/hold", "POST", { type: it.type, id: it.id, hold: on }); toast(on ? "Ditahan: tidak akan terbit otomatis." : "Tahanan dilepas."); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } } });
    if (a.state === "tunggu") return h("div", { class: "auto-line" }, h("span", { class: "small ok-text", text: `⏱ Terbit otomatis ${Date.parse(a.at) <= Date.now() ? "pada putaran jam berikutnya" : left(a.at) + " lagi"} (lolos semua cek Tedy).` }), hold(true, "Tahan"));
    if (a.state === "ditahan") return h("div", { class: "auto-line" }, h("span", { class: "small warn-text", text: "⏸ Ditahan: tidak terbit otomatis." }), hold(false, "Lepas tahan"));
    return h("p", { class: "muted small", text: `Tidak terbit otomatis: ${a.reason}.` });
  }
  function growthView(box, d) {
    const st = d.settings || {};
    const set = (body, msg) => async (e) => { e.target.disabled = true; try { await api("/api/admin/kantor/settings", "POST", body); toast(msg); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } };
    const row = (on, title, desc, key) => h("div", { class: "cat-row" }, h("div", {}, h("b", { text: title }), " ", h("span", { class: "badge " + (on ? "published" : "archived"), text: on ? "aktif" : "mati" }), h("p", { class: "muted small", text: desc })),
      h("button", { class: "btn ghost sm", type: "button", text: on ? "Matikan" : "Nyalakan", onclick: set({ [key]: !on }, on ? `${title} dimatikan.` : `${title} dinyalakan.`) }));
    const daily = Number(st.research_daily) || 2;
    const perDay = h("div", { class: "cat-row" }, h("div", {}, h("b", { text: "Riset Pragos per hari" }), h("p", { class: "muted small", text: "Nama perusahaan yang diriset tiap pagi 09.17 WIB. Antrean kurang diisi Giman dari Wikipedia." })),
      h("div", { class: "acts" }, ...[1, 2, 3].map((n) => h("button", { class: n === daily ? "btn sm" : "btn ghost sm", type: "button", text: String(n), "aria-pressed": String(n === daily), onclick: set({ research_daily: n }, `Pragos meriset ${n} nama per hari.`) }))));
    const art = h("button", { class: "btn ghost sm", type: "button", text: "Tulis 1 artikel sekarang", onclick: async (e) => {
      busy(e.target, true);
      try { const r = (await api("/api/admin/kantor/auto-articles", "POST", {})).data; toast(r.length ? (r[0].error ? `Gagal: ${r[0].error}` : `Draft artikel: ${r[0].title}`) : "Semua profil terbit sudah punya artikel."); await loadAll(); renderKantor(); }
      catch (er) { toast(er.message); busy(e.target, false, "Tulis 1 artikel sekarang"); } } });
    const on = st.auto_publish !== false;
    box.querySelector("summary").textContent = `Pertumbuhan otomatis — ${on ? "terbit otomatis aktif" : "terbit otomatis mati"}, riset ${daily}/hari`;
    box.append(h("div", { class: "cat-list" },
      row(on, "Terbit otomatis 24 jam", "Draft buatan Pragos/Bagong yang lolos semua cek Tedy (fakta dan format) terbit sendiri 24 jam setelah lolos. Tekan Tahan di Kotak Persetujuan untuk mencegah. Draft manual dan yang bermasalah tidak pernah terbit sendiri.", "auto_publish"),
      row(st.auto_articles !== false, "Artikel dari profil", "Bagong menulis 1 draft artikel tiap hari 10.17 WIB dari profil terbit yang belum punya artikel; Tedy langsung mengecek.", "auto_articles"),
      perDay), h("div", { class: "toolbar" }, art));
  }

  // ---------- Video otomatis (render + unggah YouTube lewat GitHub Actions) ----------
  const VSTATE = { siap: ["published", "siap dirender"], tunggu: ["draft", "masa tinjau"], ditahan: ["archived", "ditahan"], "perlu-izin": ["archived", "perlu izin"],
    render: ["draft", "sedang dirender"], pratinjau: ["draft", "menunggu tinjauan"], mengunggah: ["draft", "sedang diunggah"], terunggah: ["published", "terunggah"], gagal: ["archived", "gagal"], tidak: ["archived", "belum bisa"] };
  // Kartu berita Facebook: Petrok menyiapkan teks dari profil/artikel terbit, gambar digambar di sini, tayang hanya setelah tombol Posting.
  const KSTATE = { antre: ["draft", "masa tinjau"], ditahan: ["archived", "ditahan"], gagal: ["archived", "gagal"], terposting: ["published", "terposting"] };
  async function kartuView(box) {
    const reload = () => { const open = box.open; box.replaceChildren(h("summary", { text: "Kartu berita Facebook" })); box.open = open; kartuView(box); };
    let d; try { d = (await api("/api/admin/facebook/kartu")).data; } catch (e) { box.append(h("p", { class: "err", text: e.message })); return; }
    const waiting = d.items.filter((x) => x.state !== "terposting"), auto = !(d.settings && d.settings.auto === false);
    box.querySelector("summary").textContent = `Kartu berita Facebook — ${waiting.length} menunggu`;
    const sel = h("select", { "aria-label": "Perusahaan" }, h("option", { value: "", text: "Pilih profil perusahaan…" }), ...(d.companies || []).map((c) => h("option", { value: c.id, text: c.name })));
    const make = h("button", { class: "btn sm", type: "button", text: "Buat kartu", onclick: async (e) => {
      if (!sel.value) return toast("Pilih perusahaan dulu.");
      busy(e.target, true); try { await api("/api/admin/facebook/kartu", "POST", { buat: { kind: "company", ref: sel.value } }); toast("Kartu disiapkan. Periksa sebelum posting."); reload(); } catch (er) { toast(er.message); busy(e.target, false, "Buat kartu"); } } });
    box.append(
      h("p", { class: "muted small", text: "Tiap hari 13.17 WIB Petrok menyiapkan 1 kartu dari profil yang sudah terbit. Teks hanya dari bahan OnivLa; angka yang tidak ada di bahan ditandai dan harus dibetulkan dulu." }),
      h("div", { class: "cat-row" }, h("div", {}, h("b", { text: "Posting otomatis" }), " ", h("span", { class: "badge " + (auto ? "published" : "archived"), text: auto ? "aktif" : "mati" }),
        h("p", { class: "muted small", text: "Kartu yang sudah lewat masa tinjau 24 jam, tidak ditahan, dan lolos cek angka diposting otomatis oleh GitHub Actions sekitar 14.30 WIB, paling banyak 1 kartu per hari. Selama masa tinjau Anda bisa mengedit, menahan, membuang, atau memposting sendiri." + (d.next ? ` Saat ini: ${d.next}.` : "") })),
        h("button", { class: "btn ghost sm", type: "button", text: auto ? "Matikan" : "Nyalakan", onclick: async (e) => { e.target.disabled = true; try { await api("/api/admin/facebook/kartu", "POST", { auto: !auto }); toast(auto ? "Posting otomatis dimatikan." : "Posting otomatis dinyalakan."); reload(); } catch (er) { toast(er.message); e.target.disabled = false; } } })),
      d.configured ? null : h("p", { class: "err", text: "Secret Cloudflare FB_PAGE_ID dan FB_PAGE_TOKEN belum dipasang, jadi tombol Posting belum bisa dipakai." }),
      h("div", { class: "toolbar" }, sel, make));
    for (const x of d.items) box.append(kartuCard(x, d, reload));
    if (!d.items.length) box.append(h("p", { class: "muted small", text: "Belum ada kartu." }));
  }
  function kartuCard(x, d, reload) {
    const K = window.OnivLaKartu, cv = h("canvas", { class: "kartu-cv", width: 1080, height: 1350, "aria-label": `Pratinjau kartu ${x.judul}` });
    const it = { ...x }, done = x.state === "terposting", st = x.state === "antre" && x.hold ? "ditahan" : x.state;
    const draw = () => K && K.draw(cv, it).catch((e) => console.warn(e));
    const field = (k, label, rows) => { const el = h(rows > 1 ? "textarea" : "input", { rows: rows > 1 ? rows : null, disabled: done }); el.value = it[k] || ""; el.oninput = () => { it[k] = el.value; draw(); }; return h("label", { class: "kartu-f" }, h("span", { class: "small muted", text: label }), el); };
    const warn = [x.unverified && x.unverified.length ? `Angka belum terverifikasi: ${x.unverified.join(", ")}` : "", x.long && x.long.length ? `Terlalu panjang: ${x.long.join(", ")}` : "", x.asing && x.asing.length ? `Kata judul tidak ada di bahan: ${x.asing.join(", ")}` : "", x.error ? `Galat terakhir: ${x.error}` : ""].filter(Boolean);
    const send = (action, okMsg) => async (e) => {
      const btn = e.target; btn.disabled = true;
      try {
        const body = { id: x.id, action, judul: it.judul, sub: it.sub, penjelas: it.penjelas, caption: it.caption };
        if (action === "posting") { await draw(); body.image = K.toJpeg(cv); }
        await api("/api/admin/facebook/kartu", "POST", body); toast(okMsg); reload();
      } catch (er) { toast(er.message); btn.disabled = false; }
    };
    draw();
    return h("div", { class: "panel kartu-item" },
      h("p", {}, h("b", { text: x.company || x.judul }), " ", h("span", { class: "badge " + (KSTATE[st] || ["draft"])[0], text: (KSTATE[st] || [, st])[1] }),
        x.state === "antre" && !x.hold && x.ready_at && warn.length ? h("span", { class: "muted small", text: " · tidak diposting otomatis sampai dibetulkan" }) : x.state === "antre" && !x.hold && x.ready_at ? h("span", { class: "muted small", text: Date.parse(x.ready_at) > Date.now() ? ` · otomatis diposting mulai ${new Date(x.ready_at).toLocaleString("id-ID", { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : " · siap diposting otomatis" }) : null,
        done && x.by === "otomatis" ? h("span", { class: "muted small", text: " · otomatis" }) : null,
        done && x.post_id ? [" ", h("a", { href: `https://www.facebook.com/${x.post_id}`, target: "_blank", rel: "noopener", text: "Lihat di Facebook" })] : null),
      warn.length ? h("p", { class: "err small", text: warn.join(" · ") }) : null,
      h("div", { class: "kartu-grid" }, cv, h("div", {},
        field("judul", "Judul (maks 26 huruf)", 1), field("sub", "Subjudul (maks 70)", 2), field("penjelas", "Penjelas (maks 160)", 3), field("caption", "Teks postingan (sumber, tautan OnivLa, dan tagar ditambahkan otomatis)", 5),
        x.sumber ? h("p", { class: "muted small", text: `Sumber: ${x.sumber}` }) : null,
        done ? null : h("div", { class: "acts" },
          h("button", { class: "btn ghost sm", type: "button", text: "Simpan", onclick: send("simpan", "Kartu disimpan.") }),
          h("button", { class: "btn sm", type: "button", text: "Posting ke Facebook", disabled: !d.configured, onclick: (e) => { if (confirm(`Posting kartu "${it.judul}" ke Halaman Facebook OnivLa sekarang? Langsung tayang publik.`)) send("posting", "Terposting di Facebook.")(e); } }),
          x.hold || x.state === "gagal" ? h("button", { class: "btn ghost sm", type: "button", text: "Lepas tahan", onclick: send("lepas", "Kartu kembali ke antrean otomatis.") })
            : h("button", { class: "btn ghost sm", type: "button", text: "Tahan", onclick: send("tahan", "Ditahan: tidak diposting otomatis.") }),
          h("button", { class: "btn ghost sm", type: "button", text: "Buang", onclick: (e) => { if (confirm(`Buang kartu "${it.judul}"?`)) send("buang", "Kartu dibuang.")(e); } })))));
  }

  async function videoView(box, pend) {
    let d; try { d = (await api("/api/admin/kantor/video")).data; } catch (e) { box.append(h("p", { class: "err", text: e.message })); if (pend) pend.replaceChildren(h("h3", { text: "Menunggu tinjauan" }), h("p", { class: "err", text: e.message })); return; }
    const st = d.settings || {}, on = !!st.auto_video;
    const post = (body, msg) => async (e) => { e.target.disabled = true; try { await api("/api/admin/kantor/video", "POST", body); toast(msg); const open = box.open; box.replaceChildren(h("summary", { text: "Pengaturan & antrean video otomatis" })); box.open = open; videoView(box, pend); } catch (er) { toast(er.message); e.target.disabled = false; } };
    box.querySelector("summary").textContent = `Pengaturan & antrean video otomatis — ${on ? "aktif" : "mati"}`;
    const review = st.review !== false;
    const act = (x) => {
      const b = (label, action, msg) => h("button", { class: "btn ghost sm", type: "button", text: label, onclick: post({ id: x.id, action }, msg) });
      if (x.state === "siap" || x.state === "tunggu") return [d.trigger && d.trigger.configured ? h("button", { class: "btn sm", type: "button", text: review ? "Buat video sekarang" : "Buat & unggah sekarang",
        onclick: (e) => { if (confirm(review ? `Buat video "${x.title}" sekarang${x.state === "tunggu" ? " tanpa menunggu masa tinjau 24 jam" : ""}? Video masuk pratinjau dulu, belum diunggah.` : `Buat video "${x.title}" sekarang dan unggah ke YouTube${x.state === "tunggu" ? " tanpa menunggu masa tinjau 24 jam" : ""}?`)) post({ trigger: true, id: x.id }, "Render dimulai di GitHub (sekitar 20 menit).")(e); } }) : null,
        b("Tahan", "tahan", "Ditahan: tidak dibuat video.")];
      if (x.state === "pratinjau") return [h("button", { class: "btn sm", type: "button", text: "Setujui & unggah", onclick: (e) => { if (confirm(`Unggah video "${x.title}" ke YouTube${st.facebook !== false ? " dan Facebook" : ""} sekarang?`)) post({ id: x.id, action: "setujui" }, "Disetujui. Video diunggah dalam beberapa menit.")(e); } }),
        ...x.jadi ? [] : [h("button", { class: "btn ghost sm", type: "button", text: "Tolak", onclick: (e) => { if (confirm(`Tolak video "${x.title}"? File pratinjau dihapus dan naskah ditahan (bisa diedit lalu dilepas untuk dirender ulang).`)) post({ id: x.id, action: "tolak" }, "Ditolak: naskah ditahan.")(e); } }),
        h("button", { class: "btn ghost sm", type: "button", text: "Render ulang", onclick: (e) => { if (confirm(`Hapus pratinjau "${x.title}" dan kembalikan ke antrean render?`)) post({ id: x.id, action: "ulang" }, "Kembali ke antrean render.")(e); } })]];
      if (x.state === "ditahan") return b("Lepas tahan", "lepas", "Tahanan dilepas.");
      if (x.state === "perlu-izin") return b("Izinkan dibuat video", "izinkan", "Diizinkan.");
      if (x.state === "gagal") return b("Coba lagi", "ulang", "Akan dicoba lagi pada putaran berikutnya.");
      return null;
    };
    const info = (x) => x.state === "tunggu" ? `mulai ${left(x.at)} lagi` : x.state === "terunggah" ? "" : x.state === "pratinjau" ? [`${x.jadi ? "Dimasukkan" : "Selesai dirender"} ${ago(x.at)}${x.size ? ` · ${(x.size / 1048576).toFixed(0)} MB` : ""}. Tonton dulu, lalu setujui atau ${x.jadi ? "buang" : "tolak"}.`, x.error].filter(Boolean).join(" ") : x.reason || x.error || "";
    const pv = (x, kind) => `/api/admin/kantor/video/preview?id=${encodeURIComponent(x.id)}&kind=${kind}`;
    // jam ramai penonton Indonesia (12.00 / 19.00 WIB) terdekat, minimal 20 menit setelah video diunggah
    const jamRamai = (at) => { const t0 = Math.max(Date.parse(at) || 0, Date.now()) + 20 * 60e3, W = 7 * 3600e3;
      for (let d = 0; d < 3; d++) for (const hh of [12, 19]) { const day = Math.floor((t0 + W) / 864e5) + d, t = day * 864e5 + hh * 3600e3 - W;
        if (t >= t0) { const dw = new Date(t + W), today = Math.floor((Date.now() + W) / 864e5), hari = day === today ? "hari ini" : day === today + 1 ? "besok" : ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"][dw.getUTCDay()]; return `${hari} pukul ${hh}.00 WIB`; } }
      return "pukul 19.00 WIB"; };
    const isPend = (x) => x.state === "pratinjau" || x.state === "mengunggah";
    const rowOf = (x) => h("div", { class: "cat-row" },
      h("div", {}, h("b", { text: x.title }), " ", h("span", { class: "badge " + (VSTATE[x.state] || ["draft"])[0], text: (VSTATE[x.state] || [, x.state])[1] }),
        x.state === "terunggah" ? h("p", { class: "small" }, h("a", { href: `https://youtu.be/${x.youtube_id}`, target: "_blank", rel: "noopener", text: `youtu.be/${x.youtube_id}` }),
          x.facebook ? (x.facebook.id ? [" · ", h("a", { href: `https://www.facebook.com/reel/${x.facebook.id}`, target: "_blank", rel: "noopener", text: x.facebook.state === "DRAFT" ? "Facebook (draf)" : "Facebook Reels" })]
            : h("span", { class: "muted", text: ` · Facebook gagal: ${x.facebook.error}` })) : null) : info(x) ? h("p", { class: "muted small", text: info(x) }) : null,
        x.state === "terunggah" && Date.now() - Date.parse(x.at) < 48 * 3600e3 ? h("p", { class: "small warn-text", text: `⏰ Masih privat di YouTube? Jadwalkan tayang ${jamRamai(x.at)} di YouTube Studio (Konten → video → Visibilitas → Jadwalkan). Jam ramai penonton Indonesia: 12.00 dan 19.00 WIB.` }) : null,
        x.state !== "terunggah" ? fypView(x.fyp) : null,
        x.state === "pratinjau" && (x.checks || []).length ? h("ul", { class: "vid-checks" }, ...x.checks.map((c) => h("li", { class: c.ok ? "ok-text" : "warn-text", title: c.note || "" }, `${c.ok ? "✓" : "⚠️"} ${c.name}`, c.note ? h("span", { class: "muted", text: ` · ${c.note}` }) : null))) : null,
        x.state === "pratinjau" ? h("video", { class: "vid-preview", controls: true, playsinline: true, preload: "none", poster: pv(x, "jpg"), src: pv(x, "mp4") }) : null,
        x.state === "pratinjau" ? h("p", { class: "small" }, h("a", { href: pv(x, "mp4"), download: `onivla-${x.id}.mp4`, text: "Unduh MP4" }), " · ", h("a", { href: pv(x, "jpg"), target: "_blank", rel: "noopener", text: "Lihat thumbnail" })) : null,
        x.state === "terunggah" && x.mp4_until ? h("p", { class: "small" }, h("a", { href: pv(x, "mp4"), download: `onivla-${x.id}.mp4`, text: "Unduh MP4" }),
          h("span", { class: "muted", text: ` · tersimpan sampai ${new Date(x.mp4_until).toLocaleDateString("id-ID", { day: "numeric", month: "long" })}, lalu dihapus otomatis` })) : null,
        x.description ? h("details", { class: "vid-tiktok vid-meta" }, h("summary", { text: "Deskripsi & thumbnail" }),
          (() => { // thumbnail: salinan OnivLa (pratinjau / unggahan baru); video lama memakai gambar dari YouTube
            const yt = x.youtube_id ? `https://i.ytimg.com/vi/${encodeURIComponent(x.youtube_id)}/hqdefault.jpg` : "";
            const img = h("img", { class: "vid-thumb", src: pv(x, "jpg"), alt: `Thumbnail ${x.title}`, loading: "lazy" });
            const dl = h("a", { class: "btn ghost sm", href: pv(x, "jpg"), download: `thumbnail-${x.id}.jpg`, text: "Unduh thumbnail" });
            img.onerror = () => { if (yt && img.src !== yt) { img.src = yt; dl.href = yt; dl.removeAttribute("download"); dl.target = "_blank"; dl.textContent = "Buka thumbnail YouTube"; } else img.remove(); };
            return h("div", { class: "vid-thumb-box" }, img, dl); })(),
          h("p", { class: "muted small", text: "Judul YouTube" }), h("pre", { class: "small", text: x.yt_title }), copyBtn(() => x.yt_title),
          h("p", { class: "muted small", text: "Deskripsi" }), h("pre", { class: "small", text: x.description }), copyBtn(() => x.description),
          x.tags ? [h("p", { class: "muted small", text: "Tag (kolom Tag di YouTube Studio)" }), h("pre", { class: "small", text: x.tags }), copyBtn(() => x.tags)] : null) : null,
        (x.state === "pratinjau" || x.state === "terunggah") && x.tiktok ? h("details", { class: "vid-tiktok" }, h("summary", { text: "Caption TikTok & komentar sematan" }),
          h("pre", { class: "small", text: x.tiktok }), copyBtn(() => x.tiktok),
          x.comment ? [h("p", { class: "muted small", text: "Tulis ini sebagai komentar pertama lalu sematkan (pin):" }), h("pre", { class: "small", text: x.comment }), copyBtn(() => x.comment)] : null,
          h("p", { class: "muted small", text: "Saat unggah di TikTok: tambahkan musik yang sedang tren dengan volume 5-10% agar narasi tetap jelas." })) : null),
      h("div", { class: "acts" }, ...[...[].concat(act(x)), !["render", "mengunggah"].includes(x.state) ? h("button", { class: "btn ghost sm", type: "button", text: "Buang", onclick: (e) => { if (confirm(x.jadi ? `Buang video "${x.title}" dari daftar ini? File di sini dihapus; yang sudah di YouTube tidak tersentuh.` : `Buang naskah "${x.title}" beserta audionya? Tidak bisa dibatalkan.`)) post({ id: x.id, action: "buang" }, "Naskah dibuang.")(e); } }) : null].filter(Boolean)));
    const pending = (d.items || []).filter(isPend);
    const rows = (d.items || []).filter((x) => !(pend && isPend(x)) && (x.state !== "tidak" || x.reason !== "naskah terlalu pendek")).slice(0, 10).map(rowOf);
    if (pend) pend.replaceChildren(h("h3", { text: `Menunggu tinjauan${pending.length ? ` (${pending.length})` : ""}` }),
      pending.length ? h("div", { class: "cat-list" }, ...pending.map(rowOf))
        : h("p", { class: "muted small", text: review ? "Tidak ada video yang menunggu tinjauan. Video otomatis yang selesai dirender akan muncul di sini dulu sebelum diunggah." : "Tinjau dulu sedang dimatikan: video langsung diunggah setelah dirender (nyalakan di pengaturan di bawah)." }),
      jadiForm(() => post({}, "Video masuk ke Menunggu tinjauan.")({ target: {} })));
    box.append(
      h("div", { class: "cat-row" }, h("div", {}, h("b", { text: "Buat dan unggah video otomatis" }), " ", h("span", { class: "badge " + (on ? "published" : "archived"), text: on ? "aktif" : "mati" }),
        h("p", { class: "muted small", text: "Dua kali sehari (11.17 dan 18.17 WIB, jadi sekitar 11.40 dan 18.40 WIB, sebelum jam ramai), Cloudflare memicu GitHub Actions merender 1 video kartun 3D dari naskah Bagong yang sudah punya audio dan lewat masa tinjau 24 jam, lalu Petrok mengunggahnya ke YouTube dengan judul, deskripsi, tag, dan thumbnail otomatis. Naskah dengan angka yang belum terverifikasi butuh izin Anda." })),
        h("button", { class: "btn ghost sm", type: "button", text: on ? "Matikan" : "Nyalakan", onclick: post({ auto_video: !on }, on ? "Video otomatis dimatikan." : "Video otomatis dinyalakan.") })),
      h("div", { class: "cat-row" }, h("div", {}, h("b", { text: "Tinjau dulu sebelum diunggah" }), " ", h("span", { class: "badge " + (review ? "published" : "archived"), text: review ? "aktif" : "mati" }),
        h("p", { class: "muted small", text: "Bila aktif, video yang selesai dirender disimpan sebagai pratinjau di sini. Video baru diunggah ke YouTube dan Facebook setelah Anda menonton dan menekan Setujui & unggah. Bila dimatikan, video langsung diunggah setelah dirender." })),
        h("button", { class: "btn ghost sm", type: "button", text: review ? "Matikan" : "Nyalakan", onclick: post({ review: !review }, review ? "Video langsung diunggah setelah dirender." : "Video menunggu tinjauan Anda sebelum diunggah.") })),
      (() => { // format seri: judul seri + nomor episode di pembuka video, deskripsi, dan caption TikTok
        const inp = h("input", { type: "text", maxlength: "40", value: st.series ?? "Kisah Perusahaan Indonesia", placeholder: "kosongkan = tanpa seri", "aria-label": "Nama seri" });
        return h("div", { class: "cat-row" }, h("div", {}, h("b", { text: "Format seri" }),
          h("p", { class: "muted small", text: "Nama seri dan nomor episode (misalnya \"Kisah Perusahaan Indonesia #12\") tampil kecil di pembuka video, di deskripsi YouTube, dan di caption TikTok, supaya penonton mau mengikuti episode berikutnya. Kosongkan untuk mematikan." }), inp),
          h("button", { class: "btn ghost sm", type: "button", text: "Simpan", onclick: (e) => post({ series: inp.value.trim() }, inp.value.trim() ? `Seri: ${inp.value.trim()}.` : "Format seri dimatikan.")(e) })); })(),
      h("div", { class: "cat-row" }, h("div", {}, h("b", { text: "Status unggahan" }), h("p", { class: "muted small", text: "Selama proyek Google belum diaudit, YouTube mengunci unggahan lewat API sebagai privat. Ubah jadi publik di YouTube Studio." })),
        h("div", { class: "acts" }, ...[["private", "Privat"], ["unlisted", "Tidak publik"], ["public", "Publik"]].map(([v, t]) => h("button", { class: v === st.privacy ? "btn sm" : "btn ghost sm", type: "button", text: t, "aria-pressed": String(v === st.privacy), onclick: post({ privacy: v }, `Status unggahan: ${t}.`) })))),
      h("div", { class: "cat-row" }, h("div", {}, h("b", { text: "Facebook Reels" }), " ", h("span", { class: "badge " + (st.facebook !== false ? "published" : "archived"), text: st.facebook !== false ? "ikut diunggah" : "mati" }),
        h("p", { class: "muted small", text: "Video yang sama juga diunggah ke Halaman Facebook OnivLa (butuh secret FB_PAGE_ID dan FB_PAGE_TOKEN di GitHub). Status Privat/Tidak publik = draf di Facebook; Publik = langsung terbit. Gagal di Facebook tidak membatalkan YouTube." })),
        h("button", { class: "btn ghost sm", type: "button", text: st.facebook !== false ? "Matikan" : "Nyalakan", onclick: post({ facebook: st.facebook === false }, st.facebook !== false ? "Unggah Facebook dimatikan." : "Unggah Facebook dinyalakan.") })),
      (() => { // pemicu render dari Cloudflare
        const tg = d.trigger || {}, last = st.trigger;
        const txt = !tg.configured ? "⚠️ Pemicu render belum dipasang: simpan secret GITHUB_TOKEN di Cloudflare (lihat docs/VIDEO-OTOMATIS.md). Sementara itu hanya jadwal cadangan GitHub (12.37 & 19.37 WIB) yang jalan, dan GitHub bisa terlambat atau mematikannya bila repo 60 hari sepi."
          : last ? `✓ Pemicu render aktif. Terakhir ${ago(last.at)}: ${last.error ? "gagal, " + last.error : last.started ? "render dimulai" : last.note || "tidak ada naskah siap"}.` : "✓ Pemicu render aktif; belum pernah berjalan.";
        return h("div", { class: "cat-row" }, h("div", {}, h("b", { text: "Pemicu render" }), h("p", { class: "small " + (tg.configured && !(last && last.error) ? "ok-text" : "muted"), text: txt })),
          tg.configured ? h("button", { class: "btn ghost sm", type: "button", text: "Render sekarang", onclick: post({ trigger: true }, "Dicek: bila ada naskah siap, render dimulai di GitHub.") }) : null);
      })(),
      rows.length ? h("div", { class: "cat-list" }, ...rows) : h("p", { class: "muted small", text: "Belum ada naskah." }),
      coverView(d.coverage || []),
      h("p", { class: "muted small", text: "Kunci YouTube disimpan di GitHub Secrets (lihat docs/VIDEO-OTOMATIS.md), tidak pernah di sini." }));
  }

  // Video jadi (dibuat di luar mesin otomatis): file + judul/deskripsi/tag → "Menunggu tinjauan" → Setujui & unggah seperti biasa.
  const MAX_JADI = 95 * 1048576;
  const kirimFile = (id, kind, isi, naik) => new Promise((ok, bad) => { // XHR: fetch tidak memberi tahu persen terkirim
    const x = new XMLHttpRequest(); x.open("PUT", `/api/admin/kantor/video/preview?id=${encodeURIComponent(id)}&kind=${kind}`); x.setRequestHeader("content-type", kind === "jpg" ? "image/jpeg" : "video/mp4");
    if (naik) x.upload.onprogress = (e) => { if (e.lengthComputable) naik(e.loaded / e.total); };
    x.onerror = () => bad(new Error("Koneksi terputus saat mengirim video. Coba lagi."));
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch { /* bukan JSON */ } if (x.status === 200 && j.ok) ok(); else bad(new Error(j.error || `Video gagal dikirim (HTTP ${x.status})`)); };
    x.send(isi); });
  // sampul dari detik pertama video; null bila HP tidak bisa membacanya (video tetap masuk)
  const ambilSampul = (id) => new Promise((ok) => {
    const v = document.createElement("video"), end = (b) => { clearTimeout(t); v.removeAttribute("src"); v.load(); ok(b); }, t = setTimeout(() => end(null), 20000);
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.onerror = () => end(null);
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
    v.onseeked = () => { try { const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0); c.toBlob((b) => end(b), "image/jpeg", 0.88); } catch { end(null); } };
    v.src = `/api/admin/kantor/video/preview?id=${encodeURIComponent(id)}&kind=mp4`; });
  function jadiForm(selesai) {
    const file = h("input", { type: "file", accept: "video/mp4,.mp4" }), judul = h("input", { type: "text", maxlength: "100", autocomplete: "off" });
    const desk = h("textarea", { maxlength: "4800" }), tag = h("textarea", { placeholder: "pisahkan dengan koma" }), tik = h("textarea", { maxlength: "2000" });
    const co = h("select", {}, h("option", { value: "", text: "— tidak ada —" }), ...state.data.companies.filter((c) => c.status === "published").map((c) => h("option", { value: c.id, text: c.name })));
    const info = h("p", { class: "small", role: "status", "aria-live": "polite" }), bar = h("progress", { class: "jadi-bar", max: "1", value: "0", hidden: true, "aria-label": "Kemajuan pengiriman" });
    const lapor = (t, salah) => { info.className = "small" + (salah ? " err" : ""); info.textContent = t; };
    const btn = h("button", { class: "btn", type: "button", text: "Masukkan ke tinjauan", onclick: async () => {
      const f = file.files[0];
      if (!f) return lapor("Pilih file videonya dulu.", true);
      if (!/\.mp4$/i.test(f.name) && f.type !== "video/mp4") return lapor("File harus MP4.", true);
      if (f.size > MAX_JADI) return lapor(`File ${(f.size / 1048576).toFixed(0)} MB; paling besar 95 MB.`, true);
      if (judul.value.trim().length < 5) return lapor("Isi judulnya dulu (minimal 5 huruf).", true);
      btn.disabled = true; let id = "";
      try {
        lapor("Menyiapkan…"); id = (await api("/api/admin/kantor/video", "POST", { jadi: { title: judul.value, description: desk.value, tags: tag.value, tiktok: tik.value, company_id: co.value } })).data.id;
        bar.hidden = false; await kirimFile(id, "mp4", f, (p) => { bar.value = p; lapor(`Mengirim video ${Math.round(p * 100)}%. Jangan tutup halaman ini.`); });
        await api("/api/admin/kantor/video", "POST", { id, action: "masuk" });
        lapor("Membuat sampul…"); const jpg = await ambilSampul(id); if (jpg) await kirimFile(id, "jpg", jpg).catch(() => {});
        selesai();
      } catch (e) {
        if (id) await api("/api/admin/kantor/video", "POST", { id, action: "buang" }).catch(() => {}); // jangan tinggalkan catatan tanpa file
        bar.hidden = true; lapor(e.message, true); btn.disabled = false;
      } } });
    const isi = (label, el, ket) => h("label", { class: "field" }, label, el, ket ? h("small", { text: ket }) : null);
    return h("details", { class: "jadi-box" }, h("summary", { class: "btn ghost sm", text: "+ Masukkan video jadi" }), h("div", { class: "jadi-isi" },
      h("p", { class: "muted small", text: "Untuk video yang dibuat di luar mesin otomatis. Video belum diunggah ke mana pun sampai Anda menekan Setujui & unggah. Bila sudah pernah Anda unggah sendiri, jangan dimasukkan lagi supaya tidak tayang dua kali." }),
      isi("File video (MP4, maks. 95 MB)", file), isi("Judul YouTube", judul), isi("Deskripsi YouTube", desk), isi("Tag YouTube", tag), isi("Caption TikTok (opsional)", tik, "Untuk disalin saat unggah manual ke TikTok."),
      isi("Perusahaan (opsional)", co, "Supaya video tersambung ke profilnya di situs."), btn, bar, info));
  }

  // Daftar centang perusahaan yang sudah dibahas (video, artikel, naskah antre)
  function coverView(list) {
    if (!list.length) return null;
    const done = list.filter((c) => c.video).length;
    const yes = (t) => h("span", { class: "badge published", text: "✓ " + t }), no = (t) => h("span", { class: "badge draft", text: "– " + t });
    return h("details", { class: "cover-box" }, h("summary", { text: `Perusahaan yang sudah dibahas — ${done} dari ${list.length} punya video` }),
      h("div", { class: "cat-list" }, ...list.map((c) => {
        const links = c.video ? [...c.video.youtube.map((v) => h("a", { href: `https://youtu.be/${v.youtube_id}`, target: "_blank", rel: "noopener", text: v.title })),
          ...c.video.site.filter((v) => !c.video.youtube.some((y) => v.url && v.url.includes(y.youtube_id))).map((v) => v.url ? h("a", { href: v.url, target: "_blank", rel: "noopener", text: v.title }) : h("span", { text: v.title }))] : [];
        return h("div", { class: "cat-row" }, h("div", {},
          h("b", { text: (c.video ? "☑ " : "☐ ") + c.name }), c.category ? h("span", { class: "muted small", text: " · " + c.category }) : null,
          h("p", { class: "small" }, c.video ? yes("video") : no("video"), " ", c.articles ? yes(`${c.articles} artikel`) : no("artikel"), " ",
            ...c.antre.map((a) => h("span", { class: "badge draft", text: `⏳ naskah ${(VSTATE[a.state] || [, a.state])[1]}` }))),
          links.length ? h("p", { class: "small" }, ...links.flatMap((l, i) => (i ? [" · ", l] : [l]))) : null));
      })));
  }

  function autoView(d) {
    const st = d.settings || { auto_research: true, auto_max: 2 }, on = st.auto_research !== false;
    const toggle = h("button", { class: on ? "btn ghost sm" : "btn sm", type: "button", text: on ? "Matikan riset otomatis" : "Nyalakan riset otomatis", onclick: async (e) => {
      e.target.disabled = true;
      try { await api("/api/admin/kantor/settings", "POST", { auto_research: !on }); toast(on ? "Riset otomatis dimatikan." : "Riset otomatis dinyalakan."); renderKantor(); } catch (er) { toast(er.message); e.target.disabled = false; } } });
    const now = h("button", { class: "btn ghost sm", type: "button", text: "Isi antrean sekarang", onclick: async (e) => {
      busy(e.target, true);
      try { const r = (await api("/api/admin/kantor/auto-queue", "POST", {})).data; toast(r.length ? `Ditambahkan: ${r.map((x) => x.name).join(", ")}` : "Tidak ada perusahaan baru yang cocok."); renderKantor(); }
      catch (er) { toast(er.message); busy(e.target, false, "Isi antrean sekarang"); } } });
    const last = st.last_auto ? h("p", { class: "muted small", text: `Terakhir ${ago(st.last_auto.at)}: ${st.last_auto.added.length ? st.last_auto.added.map((x) => `${x.name} (${x.reason})`).join("; ") : "tidak ada yang baru"}.` }) : null;
    return h("div", { class: "auto-box" }, ...[
      h("p", { class: "small " + (on ? "ok-text" : "muted"), text: on ? `✓ Riset otomatis menyala: tiap Senin 08.17 WIB Giman memasukkan ${st.auto_max || 2} perusahaan (induk usaha tanpa profil dan perusahaan BEI yang ramai dibaca di Wikipedia), lalu Pragos meriset tiap hari pukul 09.17 WIB (${st.research_daily || 2} nama per hari; antrean kurang diisi ulang otomatis) dan Tedy langsung mengecek draftnya.` : "Riset otomatis mati: antrean hanya diisi manual. Pragos tetap mengerjakan antrean tiap hari pukul 09.17 WIB." }),
      last, h("div", { class: "toolbar" }, toggle, now)].filter(Boolean));
  }

  // ---------- WhatsApp (CallMeBot) ----------
  function waView(d) {
    const wa = d.wa || { configured: false, last: null };
    const send = (test, label) => h("button", { class: test ? "btn ghost sm" : "btn sm", type: "button", text: label, onclick: async (e) => {
      busy(e.target, true);
      try { await api("/api/admin/kantor/whatsapp", "POST", test ? { test: true } : {}); toast(test ? "Pesan uji dikirim. Cek WhatsApp Anda." : "Laporan dikirim ke WhatsApp."); renderKantor(); }
      catch (er) { toast(er.message); busy(e.target, false, label); } } });
    const last = wa.last ? h("p", { class: "small " + (wa.last.ok ? "ok-text" : "warn-text"), text: `${wa.last.ok ? "✓ Terakhir terkirim" : "⚠ Gagal kirim"} ${ago(wa.last.at)}${wa.last.ok ? "" : ": " + wa.last.info}` }) : null;
    if (!wa.configured) return h("div", { class: "wa-box" }, h("h4", { text: "Kirim ke WhatsApp" }),
      h("p", { class: "muted small", text: "Belum diatur. Aktifkan CallMeBot di WhatsApp Anda, lalu simpan dua secret di Cloudflare: WA_PHONE (nomor dengan kode negara, mis. +62812…) dan WA_APIKEY (kunci dari CallMeBot). Setelah itu laporan dikirim otomatis tiap Senin 08.17 WIB." }));
    return h("div", { class: "wa-box" }, ...[h("h4", { text: "Kirim ke WhatsApp" }),
      h("p", { class: "muted small", text: "Tersambung lewat CallMeBot. Laporan dikirim otomatis tiap Senin 08.17 WIB setelah disusun." }), last,
      h("div", { class: "toolbar" }, d.report ? send(false, "Kirim laporan sekarang") : null, send(true, "Kirim pesan uji"))].filter(Boolean));
  }

  function checkView(it) {
    if (it.type === "videos") return null;
    const c = it.check;
    if (!c) return h("p", { class: "small warn-text", text: "⚠ Belum dicek Tedy. Draft dari Pragos dicek langsung; yang lain otomatis tiap jam, atau tekan Cek fakta." });
    const head = c.verdict === "lolos" ? h("p", { class: "small ok-text", text: "✓ Lolos cek fakta: semua klaim didukung sumber." })
      : c.verdict === "tidak bisa dicek" ? h("p", { class: "small warn-text", text: "Tidak bisa dicek: sumber tidak bisa dibaca." })
      : h("p", { class: "small warn-text", text: `⚠ Perlu dicek: ${c.issues.length} temuan fakta${c.format && c.format.length ? `, ${c.format.length} catatan format` : ""}${c.numbers.length ? `, angka tak ada di sumber: ${c.numbers.join(", ")}` : ""}` });
    const list = c.issues.length ? h("ul", { class: "issues" }, ...c.issues.map((x) => h("li", {}, h("q", { text: x.claim }), " — ", h("span", { class: "muted", text: x.reason })))) : null;
    const fmtList = c.format && c.format.length ? h("ul", { class: "issues" }, ...c.format.map((x) => h("li", { text: "Format/kelengkapan: " + x }))) : null;
    return h("div", {}, ...[head, list, fmtList, c.stale ? h("p", { class: "muted small", text: "Diedit setelah dicek — akan dicek ulang otomatis." }) : null].filter(Boolean));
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
      h("div", { class: "panel agent" }, h("h3", { text: "Admin Sosmed — teks unggahan YouTube & TikTok" }),
        h("p", { class: "muted small", text: "Judul, deskripsi, tag YouTube, hashtag, dan caption TikTok dari data video/profil yang sudah ada. Tidak menyimpan apa pun; tinggal salin." }),
        h("label", { class: "field" }, "Bahan", sel),
        h("div", { class: "toolbar" }, sBtn), sOut)];
  }

  async function renderCategories() {
    view().replaceChildren(h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Taksonomi" }), h("h2", { text: "Kategori" })), backBtn()), h("p", { class: "muted", text: "Memuat…" }));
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
    view().replaceChildren(h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Taksonomi" }), h("h2", { text: "Kategori" })), backBtn()),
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
    view().replaceChildren(h("div", { class: "head" }, h("div", {}, h("p", { class: "eyebrow", text: "Cloudflare R2" }), h("h2", { text: "Gambar & media" })), backBtn()),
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

  // ---------- Aplikasi OnivLa Studio (PWA) ----------
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/admin-sw.js", { scope: "/admin" }).catch(() => { /* tidak wajib */ });
  window.addEventListener("beforeinstallprompt", (ev) => {
    ev.preventDefault();
    if (document.querySelector(".install-app")) return;
    const btn = h("button", { class: "btn sm install-app", type: "button", text: "📲 Pasang aplikasi OnivLa Studio" });
    btn.onclick = async () => { btn.remove(); ev.prompt(); try { const r = await ev.userChoice; if (r.outcome === "accepted") toast("Aplikasi dipasang. Buka dari layar utama."); } catch { /* batal */ } };
    document.body.append(btn);
  });
  window.addEventListener("appinstalled", () => { const b = document.querySelector(".install-app"); if (b) b.remove(); });

  boot();
})();
