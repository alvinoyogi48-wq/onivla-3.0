/* OnivLa — inti bersama: DOM aman (tanpa innerHTML), API, kartu, pemutar video, animasi scroll. */
(() => {
  "use strict";
  const O = (window.OnivLa = window.OnivLa || {});
  document.documentElement.classList.add("js");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  /** Pembuat elemen yang aman: teks selalu lewat textContent. */
  O.h = function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  };
  const h = O.h;

  // opts.raw: kembalikan seluruh respons ({data, meta}) — dipakai paginasi direktori.
  O.api = async function api(path, opts = {}) {
    const r = await fetch(path, { headers: { accept: "application/json" } });
    let j = null;
    try { j = await r.json(); } catch { /* abaikan */ }
    if (!r.ok || !j || !j.ok) throw new Error((j && j.error) || `API ${r.status}`);
    return opts.raw ? j : j.data;
  };
  O.safeHttps = (u) => { try { const x = new URL(u, location.origin); return x.protocol === "https:" || x.origin === location.origin ? x.href : ""; } catch { return ""; } };
  O.fmtDate = (s) => {
    if (!s) return "";
    const d = new Date(String(s).slice(0, 10) + "T00:00:00Z");
    return Number.isNaN(+d) ? "" : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  };
  O.empty = (title, text) => h("div", { class: "empty" }, h("strong", { text: title }), text);
  O.errorBox = (what) => O.empty("Belum bisa memuat " + what, "Periksa koneksi Anda, lalu muat ulang halaman.");

  // ---------- kartu ----------
  // Lencana kode saham (Tbk) dan BUMN/BUMD — sama dengan companyCardHtml di src/seo.js.
  O.coBadges = (c) => {
    const b = [];
    if (c.ticker) b.push(h("span", { class: "badge-co tbk", title: "Tercatat di Bursa Efek Indonesia", text: "Tbk · " + c.ticker }));
    if (c.ownership === "bumn" || c.ownership === "bumd") b.push(h("span", { class: "badge-co", text: c.ownership_label }));
    return b.length ? h("div", { class: "co-badges" }, ...b) : null;
  };
  // Inisial cadangan bila belum ada logo: "PT Astra International Tbk" → "AI" (bukan "PT ").
  const LEGAL = /^(pt|cv|tbk|persero|perum|ud|fa)$/i;
  O.initials = (c) => {
    if (c.initial) return String(c.initial).slice(0, 3);
    const w = String(c.name || "").split(/\s+/).map((x) => x.replace(/[^\p{L}\p{N}]/gu, "")).filter((x) => x && !LEGAL.test(x));
    return (w.slice(0, 2).map((x) => x[0]).join("") || "O").toUpperCase();
  };
  O.companyCard = (c) => {
    const logo = h("div", { class: "co-logo", "aria-hidden": c.logo_url ? null : "true" });
    const src = c.logo_url && O.safeHttps(c.logo_url);
    if (src) logo.append(h("img", { src, alt: "Logo " + c.name, loading: "lazy", decoding: "async", width: 64, height: 64 }));
    else logo.append(O.initials(c));
    return h("a", { class: "co-card", href: "/companies/" + encodeURIComponent(c.id) },
      h("div", { class: "co-top" }, logo, h("div", {}, h("span", { class: "tag", text: c.category }), h("h3", { text: c.name }))),
      O.coBadges(c),
      h("p", { class: "desc", text: c.description }),
      h("div", { class: "co-meta" }, h("span", { text: c.year ? "Sejak " + c.year : c.headquarters || c.country || "Profil perusahaan" }), h("span", { class: "go", "aria-hidden": "true", text: "Buka →" })));
  };

  const YT = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/;
  O.ytId = (u) => { const m = YT.exec(u || ""); return m ? m[1] : ""; };
  O.videoThumb = (v) => v.thumbnail_url ? O.safeHttps(v.thumbnail_url) : O.ytId(v.url) ? `https://i.ytimg.com/vi/${O.ytId(v.url)}/hqdefault.jpg` : "";

  // Thumbnail cadangan (ilustrasi studio OnivLa) bila video tidak punya thumbnail atau thumbnail gagal dimuat.
  const FALLBACK = { src: "/assets/art/thumb-video-640.webp", srcset: "/assets/art/thumb-video-640.webp 640w, /assets/art/thumb-video-1280.webp 1280w" };
  O.thumbImg = (src, sizes = "(max-width: 620px) 92vw, 400px") => {
    const img = h("img", { src: src || FALLBACK.src, srcset: src ? null : FALLBACK.srcset, sizes, alt: "", loading: "lazy", decoding: "async", width: 640, height: 360 });
    if (src) img.addEventListener("error", () => { img.srcset = FALLBACK.srcset; img.src = FALLBACK.src; }, { once: true });
    return img;
  };
  /** Isi kotak thumbnail. Shorts: latar buram + bingkai potret 9:16 agar grid tetap rata 16:9. */
  O.thumbBox = (v, sizes) => {
    const src = O.videoThumb(v);
    if (!v.vertical) return [O.thumbImg(src, sizes)];
    const bg = O.thumbImg(src, sizes); bg.className = "bg"; bg.setAttribute("aria-hidden", "true");
    return [bg, h("span", { class: "portrait" }, O.thumbImg(src, "200px")), h("span", { class: "shorts-badge", text: "Shorts" })];
  };
  O.videoCard = (v) => {
    const btn = h("button", { class: "vid-thumb" + (v.vertical ? " is-vertical" : ""), type: "button", "aria-label": "Putar video: " + v.title, "data-vid": v.id },
      ...O.thumbBox(v),
      h("span", { class: "play", "aria-hidden": "true", text: "▶" }), v.duration ? h("span", { class: "dur", text: v.duration }) : null);
    btn.addEventListener("click", () => O.openPlayer(v, btn));
    // Thumbnail = putar cepat (pop-up). Judul = halaman video lengkap (/originals/:id).
    const page = "/originals/" + encodeURIComponent(v.id);
    return h("article", { class: "vid-card" }, btn,
      h("div", { class: "vid-info" }, ([v.category, v.company].filter(Boolean).length ? h("span", { class: "tag", text: [v.category, v.company].filter(Boolean).join(" · ") }) : h("span", { class: "tag" }, h("span", { class: "ol", text: "OnivLa" }), " Original")),
        h("h3", {}, h("a", { href: page, text: v.title })), v.description ? h("p", { class: "desc", text: v.description }) : null,
        h("a", { class: "vid-more", href: page, text: "Halaman video →" })));
  };

  O.insightCard = (i) => {
    const text = i.summary || (i.body || "").replace(/^\s*(##|-)\s+/gm, "").replace(/\s+/g, " ").slice(0, 200);
    const n = (i.sources || []).length;
    const meta = [O.fmtDate(i.published_at || i.created_at), i.reading_minutes ? `${i.reading_minutes} menit baca` : "", n ? `${n} sumber` : ""];
    return h("a", { class: "in-card", href: "/insights/" + encodeURIComponent(i.id) },
      h("span", { class: "tag", text: i.category || "Business Insight" }), h("h3", { text: i.title }),
      i.company ? h("p", { class: "in-co", text: i.company }) : null, h("p", { class: "desc", text: text }),
      h("div", { class: "in-meta", text: meta.filter(Boolean).join(" · ") }));
  };

  /** Chip filter: render ke container, panggil onChange(value). */
  O.chips = (host, values, label, onChange, initial = "") => {
    host.replaceChildren();
    const make = (val, text) => {
      const b = h("button", { class: "chip", type: "button", "aria-pressed": String(val === initial), text });
      b.addEventListener("click", () => {
        host.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
        onChange(val);
      });
      host.append(b);
    };
    make("", label);
    values.forEach((v) => make(v, v));
  };

  // ---------- pemutar video ----------
  const YT_ORIGIN = "https://www.youtube-nocookie.com";
  /**
   * Pasang pemutar YouTube di `box`. Selama video belum benar-benar berputar, sampul OnivLa yang tajam
   * menutupi pemutar (pointer-events:none, jadi ketukan tetap sampai ke YouTube). Ini menyembunyikan
   * gambar tunggu bawaan YouTube yang buram/tertarik di HP saat autoplay ditolak browser.
   * Sampul hilang saat YouTube melapor video berputar, saat pengguna mengetuk pemutar,
   * atau setelah 6 detik bila pemutar tidak pernah membalas.
   */
  O.embedYT = (box, id, { title = "Video OnivLa Originals", poster = "", portrait = "" } = {}) => {
    const frame = h("iframe", {
      src: `${YT_ORIGIN}/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`,
      title, allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin",
    });
    const img = h("img", { src: poster || FALLBACK.src, alt: "", decoding: "async" });
    img.addEventListener("error", () => { if (!img.src.endsWith(FALLBACK.src)) img.src = FALLBACK.src; }, { once: true });
    if (portrait) { const hi = new Image(); hi.onload = () => { if (hi.naturalHeight > hi.naturalWidth && hi.naturalWidth >= 180) img.src = hi.src; }; hi.src = portrait; }
    const cover = h("div", { class: "yt-cover", "aria-hidden": "true" }, img, h("span", { class: "yt-wait" }, h("span", { text: "▶" })));
    box.replaceChildren(frame, cover);

    let done = false, heard = false, tapTimer = 0;
    const reveal = () => { if (done) return; done = true; cleanup(); cover.classList.add("gone"); setTimeout(() => cover.remove(), 400); };
    const onMsg = (e) => {
      if (e.origin !== YT_ORIGIN || e.source !== frame.contentWindow) return;
      let d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
      if (!d) return;
      if (!heard) { heard = true; clearInterval(ping); }
      const s = d.event === "onStateChange" ? d.info : (d.event === "infoDelivery" || d.event === "initialDelivery") && d.info ? d.info.playerState : undefined;
      // 1 = berputar, 2 = dijeda, 0 = selesai. Saat buffering (3) sampul tetap tampil dengan putaran tunggu.
      if (s === 0 || s === 1 || s === 2) reveal();
      // Autoplay ditolak (belum mulai / cued): ganti putaran tunggu dengan tombol putar.
      else if ((s === -1 || s === 5) && !tapTimer) tapTimer = setTimeout(() => cover.classList.add("tap"), 1200);
    };
    const onBlur = () => setTimeout(() => { if (document.activeElement === frame) reveal(); }, 0);
    const ping = setInterval(() => {
      if (!frame.isConnected) return cleanup();
      try { frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YT_ORIGIN); } catch { /* belum siap */ }
    }, 400);
    const fallback = setTimeout(() => { if (!heard) reveal(); }, 6000);
    function cleanup() { clearInterval(ping); clearTimeout(fallback); clearTimeout(tapTimer); removeEventListener("message", onMsg); removeEventListener("blur", onBlur); }
    addEventListener("message", onMsg);
    addEventListener("blur", onBlur);
    return frame;
  };
  const ytPortrait = (v) => (v.vertical && !v.thumbnail_url && O.ytId(v.url) ? `https://i.ytimg.com/vi/${O.ytId(v.url)}/oardefault.jpg` : "");

  let dlg = null, stage = null, titleEl = null, foot = null, lastFocus = null;
  function ensureDialog() {
    if (dlg) return;
    stage = h("div", { class: "player-stage" });
    titleEl = h("h2", { id: "player-title" });
    foot = h("div", { class: "player-foot" });
    const close = h("button", { class: "player-close", type: "button", "aria-label": "Tutup pemutar", text: "×" });
    dlg = h("dialog", { class: "player", "aria-labelledby": "player-title" }, h("div", { class: "player-bar" }, titleEl, close), stage, foot);
    close.addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("close", () => { stage.replaceChildren(); if (lastFocus && lastFocus.focus) lastFocus.focus(); const u = new URL(location.href); if (u.searchParams.has("v")) { u.searchParams.delete("v"); history.replaceState(null, "", u); } });
    document.body.append(dlg);
  }
  O.openPlayer = (v, from) => {
    ensureDialog();
    lastFocus = from || document.activeElement;
    dlg.classList.toggle("vertical", !!v.vertical);
    titleEl.textContent = v.title;
    foot.replaceChildren([v.company, v.description].filter(Boolean).join(" — "), " ", h("a", { class: "vid-more", href: "/originals/" + encodeURIComponent(v.id), text: "Halaman video →" }));
    stage.replaceChildren();
    const id = O.ytId(v.url);
    const url = O.safeHttps(v.url);
    if (id) O.embedYT(stage, id, { title: v.title, poster: O.videoThumb(v), portrait: ytPortrait(v) });
    else if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) stage.append(h("video", { src: url, controls: true, autoplay: true, playsinline: true, preload: "metadata", poster: O.videoThumb(v) || FALLBACK.src }));
    else { stage.append(h("div", { class: "empty" }, h("strong", { text: "Video ini dibuka di situs sumbernya" }), url ? h("a", { class: "btn sm", href: url, target: "_blank", rel: "noopener noreferrer", text: "Buka video ↗" }) : "Tautan video belum tersedia.")); }
    dlg.showModal();
    const u = new URL(location.href); u.searchParams.set("v", v.id); history.replaceState(null, "", u);
  };

  // Gambar dengan data-fallback (kartu/halaman dari server): ganti ke ilustrasi bila gagal dimuat.
  const swap = (img) => { const f = img.dataset.fallback; if (f && !img.src.endsWith(f)) { img.removeAttribute("srcset"); img.src = f; } };
  document.addEventListener("error", (e) => { if (e.target.tagName === "IMG" && e.target.dataset.fallback) swap(e.target); }, true);

  // ---------- statistik kunjungan ----------
  // Hanya alamat halaman yang dikirim (tanpa cookie/ID). Halaman 404 dan browser otomatis tidak dihitung.
  document.addEventListener("DOMContentLoaded", () => {
    try {
      if (!navigator.sendBeacon || navigator.webdriver || document.body.classList.contains("page-404") || document.querySelector(".empty-page")) return;
      navigator.sendBeacon("/api/hit", JSON.stringify({ p: location.pathname }));
    } catch { /* statistik bersifat opsional */ }
  });

  // ---------- navigasi mobile ----------
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("img[data-fallback]").forEach((img) => { if (img.complete && !img.naturalWidth) swap(img); });
    const burger = document.querySelector(".burger"), nav = document.getElementById("nav");
    if (burger && nav) {
      const set = (open) => { nav.classList.toggle("open", open); burger.setAttribute("aria-expanded", String(open)); burger.setAttribute("aria-label", open ? "Tutup menu" : "Buka menu"); };
      burger.addEventListener("click", () => set(!nav.classList.contains("open")));
      nav.addEventListener("click", (e) => { if (e.target.closest("a")) set(false); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
    }

    // indikator progres scroll (garis merah di bawah header)
    const bar = document.querySelector(".progress");
    if (bar) {
      let busy = false;
      const paint = () => { busy = false; const max = document.documentElement.scrollHeight - innerHeight; bar.style.setProperty("--p", max > 0 ? Math.min(1, scrollY / max).toFixed(4) : "0"); };
      addEventListener("scroll", () => { if (!busy) { busy = true; requestAnimationFrame(paint); } }, { passive: true });
      paint();
    }

    // reveal saat scroll
    const items = document.querySelectorAll("[data-reveal]");
    if (items.length && "IntersectionObserver" in window && !reduce.matches) {
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
      items.forEach((el) => io.observe(el));
    } else items.forEach((el) => el.classList.add("in"));

    // manifesto: kata menyala mengikuti scroll
    const m = document.querySelector("[data-words]");
    if (m && !reduce.matches) {
      const words = m.textContent.trim().split(/\s+/);
      m.replaceChildren(...words.map((w, i) => h("span", { class: "w", text: w + (i < words.length - 1 ? " " : "") })));
      const spans = [...m.children];
      let ticking = false;
      const update = () => {
        ticking = false;
        const r = m.getBoundingClientRect(), vh = innerHeight;
        const p = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (r.height + vh * 0.35)));
        const n = Math.round(p * spans.length);
        spans.forEach((s, i) => s.classList.toggle("on", i < n));
      };
      addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
      update();
    }
  });
})();
