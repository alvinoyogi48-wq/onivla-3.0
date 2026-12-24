// Render sisi-server untuk halaman detail (SEO, JSON-LD, tanpa JavaScript), sitemap, dan robots.txt.
import { esc, hostOf } from "./util.js";
import { mapCompany, mapVideo, mapInsight, allSources } from "./content.js";
import { SECTORS, SECTOR_BY_SLUG } from "./sectors.js";

const NAME = "OnivLa — The Business Universe";
const DEADEND = `<img class="empty-art" src="/assets/art/deadend-500.webp" srcset="/assets/art/deadend-500.webp 500w, /assets/art/deadend-1000.webp 1000w" sizes="(max-width: 620px) 80vw, 420px" width="500" height="300" alt="" decoding="async">`;
export const STATIC_PAGES = ["/", "/companies", "/originals", "/insights", "/kantor"];

const absUrl = (site, u) => (!u ? "" : u.startsWith("/") ? site + u : u);
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;
const dateOnly = (s) => (s ? String(s).slice(0, 10) : "");
const fmtDate = (s) => {
  const d = dateOnly(s);
  if (!d) return "";
  try { return new Date(d + "T00:00:00Z").toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); } catch { return d; }
};

export function textToHtml(text) {
  const out = [];
  let list = [];
  const flush = () => { if (list.length) { out.push(`<ul>${list.join("")}</ul>`); list = []; } };
  for (const block of String(text || "").split(/\n{2,}/)) {
    for (const line of block.split("\n")) {
      const t = line.trim();
      if (!t) continue;
      if (t.startsWith("## ")) { flush(); out.push(`<h2>${esc(t.slice(3))}</h2>`); }
      else if (t.startsWith("- ")) list.push(`<li>${esc(t.slice(2))}</li>`);
      else { flush(); out.push(`<p>${esc(t)}</p>`); }
    }
    flush();
  }
  return out.join("");
}

function sourcesHtml(list) {
  if (!list.length) return "";
  return `<section class="sources" aria-labelledby="src-h"><h2 id="src-h">Sumber &amp; referensi</h2><ol>${list
    .map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a><span>${esc(hostOf(s.url))}</span></li>`)
    .join("")}</ol><p class="muted small">Periksa fakta langsung pada sumber di atas. Informasi bersifat edukatif dan bukan saran investasi.</p></section>`;
}

function head({ title, description, canonical, image, type = "website", extra = "", noindex = false }) {
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    noindex ? `<meta name="robots" content="noindex,nofollow">` : `<meta name="robots" content="index,follow,max-image-preview:large">`,
    `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta property="og:site_name" content="OnivLa">`,
    `<meta property="og:locale" content="id_ID">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    image ? `<meta property="og:image" content="${esc(image)}">` : "",
    `<meta name="twitter:card" content="summary_large_image">`,
    extra,
  ].join("\n");
}

function fill(tpl, headHtml, contentHtml) {
  return tpl.replace("<!--SEO-->", () => headHtml).replace("<!--CONTENT-->", () => contentHtml);
}

// Inisial cadangan bila belum ada logo: "PT Astra International Tbk" → "AI" (bukan "PT ").
const LEGAL = /^(pt|cv|tbk|persero|perum|ud|fa)$/i;
export const initialOf = (c) => {
  if (c.initial) return esc(String(c.initial).slice(0, 3));
  const w = String(c.name || "").split(/\s+/).map((x) => x.replace(/[^\p{L}\p{N}]/gu, "")).filter((x) => x && !LEGAL.test(x));
  return esc((w.slice(0, 2).map((x) => x[0]).join("") || "O").toUpperCase());
};
const crumbsLd = (site, items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: items.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) });

/** Lencana kode saham / kepemilikan (dipakai kartu dan halaman detail). */
function badgesHtml(c) {
  const b = [];
  if (c.ticker) b.push(`<span class="badge-co tbk" title="Tercatat di Bursa Efek Indonesia">Tbk · ${esc(c.ticker)}</span>`);
  if (c.ownership === "bumn" || c.ownership === "bumd") b.push(`<span class="badge-co">${esc(c.ownership_label)}</span>`);
  return b.join("");
}

/** Kartu perusahaan dirender server — markup sama dengan OnivLa.companyCard di core.js. */
export function companyCardHtml(c) {
  const logo = c.logo_url ? `<img src="${esc(c.logo_url)}" alt="Logo ${esc(c.name)}" loading="lazy" decoding="async" width="64" height="64">` : initialOf(c);
  const badges = badgesHtml(c);
  return `<a class="co-card" href="/companies/${encodeURIComponent(c.id)}"><div class="co-top"><div class="co-logo"${c.logo_url ? "" : ' aria-hidden="true"'}>${logo}</div><div><span class="tag">${esc(c.category)}</span><h3>${esc(c.name)}</h3></div></div>${badges ? `<div class="co-badges">${badges}</div>` : ""}<p class="desc">${esc(c.description)}</p><div class="co-meta"><span>${esc(c.year ? "Sejak " + c.year : c.headquarters || c.country || "Profil perusahaan")}</span><span class="go" aria-hidden="true">Buka →</span></div></a>`;
}

export async function renderCompany(env, tpl, id, site, v4 = false) {
  const row = id ? await env.DB.prepare("SELECT * FROM companies WHERE id=? AND status='published'").bind(id).first() : null;
  if (!row) {
    const h = head({ title: `Perusahaan tidak ditemukan — ${NAME}`, description: "Profil perusahaan yang Anda cari tidak tersedia.", canonical: `${site}/companies`, noindex: true });
    return { status: 404, html: fill(tpl, h, `<div class="wrap empty-page">${DEADEND}<p class="eyebrow">404</p><h1>Profil tidak ditemukan</h1><p>Profil ini belum dipublikasikan atau sudah dipindahkan.</p><a class="btn" href="/companies">Lihat semua perusahaan</a></div>`) };
  }
  const c = mapCompany(row);
  const canonical = `${site}/companies/${encodeURIComponent(c.id)}`;
  // Video, artikel, induk usaha, dan anak usaha dibaca bersamaan (lebih cepat daripada satu per satu).
  const [vidsR, insR, p, subsR] = await Promise.all([
    env.DB.prepare("SELECT id,title,thumbnail_url,url FROM videos WHERE status='published' AND lower(company)=lower(?) ORDER BY COALESCE(NULLIF(published_at,''),created_at) DESC, created_at DESC LIMIT 3").bind(c.name).all(),
    env.DB.prepare("SELECT id,title,summary,category FROM insights WHERE status='published' AND lower(company)=lower(?) ORDER BY COALESCE(NULLIF(published_at,''),created_at) DESC, created_at DESC LIMIT 3").bind(c.name).all(),
    v4 && c.parent ? env.DB.prepare("SELECT id,name FROM companies WHERE status='published' AND (id=? OR lower(name)=lower(?)) LIMIT 1").bind(c.parent, c.parent).first() : null,
    v4 ? env.DB.prepare("SELECT * FROM companies WHERE status='published' AND id<>? AND (lower(parent)=lower(?) OR lower(parent)=lower(?)) ORDER BY name COLLATE NOCASE LIMIT 24").bind(c.id, c.id, c.name).all() : null,
  ]);
  const vids = vidsR.results || [], ins = insR.results || [];
  // Induk usaha (tautan bila profilnya terbit) dan anak usaha (profil lain yang menunjuk ke perusahaan ini).
  let parentHtml = "", parentLd = null;
  if (v4 && c.parent) {
    parentHtml = p ? `<a href="/companies/${encodeURIComponent(p.id)}">${esc(p.name)}</a>` : esc(c.parent);
    parentLd = p ? { "@type": "Organization", name: p.name, url: `${site}/companies/${encodeURIComponent(p.id)}` } : { "@type": "Organization", name: c.parent };
  }
  const subs = ((subsR && subsR.results) || []).map(mapCompany);
  const sector = SECTOR_BY_SLUG[c.sector];

  const facts = [
    ["Industri", c.category], ["Sektor (IDX-IC)", sector ? `<a href="/companies/sector/${sector.slug}">${esc(sector.name)}</a>` : "", true],
    ["Kode saham", c.ticker ? `${esc(c.ticker)} <span class="muted">· Bursa Efek Indonesia</span>` : "", true],
    ["Kepemilikan", c.ownership_label], ["Induk usaha", parentHtml, true],
    ["Tahun berdiri", c.year], ["Pendiri", c.founder],
    ["Kota berdiri", c.founded_city], ["Kantor pusat", c.headquarters], ["Negara", c.country], ["Produk & layanan", c.products],
  ].filter(([, v]) => v);
  const keyFacts = c.key_facts.split("\n").map((s) => s.trim()).filter(Boolean);
  const title = `${c.name} — Profil Perusahaan | OnivLa`;
  const description = c.description.length > 155 ? c.description.slice(0, 152) + "…" : c.description;
  const image = absUrl(site, c.cover_url || c.logo_url) || `${site}/assets/og-companies.jpg`;
  const org = { "@context": "https://schema.org", "@type": "Organization", name: c.name, description: c.description };
  if (c.website) org.url = c.website;
  if (/^\d{4}$/.test(c.year)) org.foundingDate = c.year;
  if (c.logo_url) org.logo = absUrl(site, c.logo_url);
  if (c.sources.length) org.sameAs = c.sources.map((s) => s.url);
  if (c.ticker) org.tickerSymbol = `IDX:${c.ticker}`;
  if (parentLd) org.parentOrganization = parentLd;
  if (c.brands.length) org.brand = c.brands.map((name) => ({ "@type": "Brand", name }));
  if (subs.length) org.subOrganization = subs.map((x) => ({ "@type": "Organization", name: x.name, url: `${site}/companies/${encodeURIComponent(x.id)}` }));
  const crumbs = crumbsLd(site, [["Beranda", site + "/"], ["Companies", site + "/companies"],
    ...(sector ? [[sector.name, `${site}/companies/sector/${sector.slug}`]] : []), [c.name, canonical]]);

  const related = [
    ...vids.map((v) => `<a class="mini-card" href="/originals/${encodeURIComponent(v.id)}"><span class="tag">Original</span><strong>${esc(v.title)}</strong></a>`),
    ...ins.map((i) => `<a class="mini-card" href="/insights/${encodeURIComponent(i.id)}"><span class="tag">Insight</span><strong>${esc(i.title)}</strong></a>`),
  ].join("");

  const html = `<article class="detail">
<header class="detail-hero">${c.cover_url ? `<img class="detail-cover" src="${esc(c.cover_url)}" alt="" decoding="async">` : `<img class="detail-cover is-art" src="/assets/art/cover-company-1600.webp" srcset="/assets/art/cover-company-800.webp 800w, /assets/art/cover-company-1600.webp 1600w" sizes="100vw" width="1600" height="500" alt="" decoding="async">`}<div class="detail-shade"></div>
<div class="wrap"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">Beranda</a><span aria-hidden="true">/</span><a href="/companies">Companies</a><span aria-hidden="true">/</span>${sector ? `<a href="/companies/sector/${sector.slug}">${esc(sector.name)}</a><span aria-hidden="true">/</span>` : ""}<span>${esc(c.name)}</span></nav>
<div class="detail-head"><div class="logo-tile">${c.logo_url ? `<img src="${esc(c.logo_url)}" alt="Logo ${esc(c.name)}" decoding="async">` : `<span>${initialOf(c)}</span>`}</div>
<div><p class="eyebrow">${esc(c.category)}</p><h1>${esc(c.name)}</h1>${badgesHtml(c) ? `<div class="co-badges">${badgesHtml(c)}</div>` : ""}<p class="lead">${esc(c.description)}</p></div></div></div></header>
<div class="wrap detail-grid"><div class="prose">
${c.story ? `<h2>Kisahnya</h2>${textToHtml(c.story)}` : ""}
${c.business_model ? `<h2>Model bisnis</h2>${textToHtml(c.business_model)}` : ""}
${c.brands.length ? `<h2>Merek &amp; produk</h2><ul class="brand-list">${c.brands.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}
${keyFacts.length ? `<h2>Fakta penting</h2>${keyFacts.length > 1 ? `<ul>${keyFacts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : `<p>${esc(keyFacts[0])}</p>`}` : ""}
${!c.story && !c.business_model && !keyFacts.length ? `<p class="muted">Kisah lengkap perusahaan ini sedang disusun dan akan ditambahkan setelah diverifikasi.</p>` : ""}
${sourcesHtml(c.sources)}</div>
<aside class="snapshot" aria-label="Ringkasan perusahaan"><h2>Ringkasan</h2><dl>${facts.map(([k, v, raw]) => `<div><dt>${esc(k)}</dt><dd>${raw ? v : esc(v)}</dd></div>`).join("")}</dl>${c.website ? `<a class="btn block" href="${esc(c.website)}" target="_blank" rel="noopener noreferrer">Situs resmi ↗</a>` : ""}</aside></div>
${subs.length ? `<section class="wrap related"><h2>Anak usaha &amp; afiliasi</h2><div class="grid cols-3">${subs.map(companyCardHtml).join("")}</div></section>` : ""}
${related ? `<section class="wrap related"><h2>Lanjut jelajahi</h2><div class="mini-grid">${related}</div></section>` : ""}
</article>`;
  return { status: 200, html: fill(tpl, head({ title, description, canonical, image, type: "article", extra: ld(org) + ld(crumbs) }), html) };
}

const SECTOR_ART = `<img class="page-art" src="/assets/art/banner-companies-1600.webp" srcset="/assets/art/banner-companies-800.webp 800w, /assets/art/banner-companies-1600.webp 1600w" sizes="(max-width: 860px) 100vw, 60vw" width="1600" height="700" alt="" decoding="async" fetchpriority="high">`;
const sectorNav = (active, counts) => `<nav class="sector-nav" aria-label="Sektor lain"><h2>Jelajahi per sektor</h2><div class="chips-wrap">${SECTORS.map((x) =>
  `<a class="chip"${x.slug === active ? ' aria-current="page"' : ""} href="/companies/sector/${x.slug}">${esc(x.name)}${counts && counts[x.slug] ? ` <span class="n">${counts[x.slug]}</span>` : ""}</a>`).join("")}</div></nav>`;

/** /companies/sector (indeks) dan /companies/sector/:slug — daftar perusahaan terbit per sektor IDX-IC. */
export async function renderSector(env, tpl, slugIn, site, v4 = false) {
  const counts = {};
  if (v4) for (const r of (await env.DB.prepare("SELECT sector, COUNT(*) AS n FROM companies WHERE status='published' AND sector<>'' GROUP BY sector").all()).results || []) counts[r.sector] = Number(r.n) || 0;
  const hero = (eyebrow, h1, lead) => `<section class="page-hero has-art studs">${SECTOR_ART}<div class="wrap"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">Beranda</a><span aria-hidden="true">/</span><a href="/companies">Companies</a>${slugIn ? `<span aria-hidden="true">/</span><a href="/companies/sector">Sektor</a>` : ""}</nav><p class="eyebrow">${eyebrow}</p><h1>${h1}</h1><p class="lead">${lead}</p></div></section>`;

  if (!slugIn) {
    const canonical = `${site}/companies/sector`;
    const cards = SECTORS.map((x) => `<a class="sector-card" href="/companies/sector/${x.slug}"><strong>${esc(x.name)}</strong><span>${esc(x.desc)}</span><em>${counts[x.slug] ? `${counts[x.slug]} perusahaan` : "Segera hadir"}</em></a>`).join("");
    const body = `${hero("Company Universe", "Perusahaan per <em>sektor</em>", "Sebelas sektor mengikuti klasifikasi industri Bursa Efek Indonesia (IDX-IC).")}<section class="section tight"><div class="wrap"><div class="sector-grid">${cards}</div></div></section>`;
    const h = head({ title: "Sektor Industri — Direktori Perusahaan Indonesia | OnivLa", description: "Jelajahi perusahaan Indonesia berdasarkan 11 sektor klasifikasi IDX-IC: energi, keuangan, teknologi, infrastruktur, dan lainnya.", canonical, image: `${site}/assets/og-companies.jpg`,
      extra: ld(crumbsLd(site, [["Beranda", site + "/"], ["Companies", site + "/companies"], ["Sektor", canonical]])) });
    return { status: 200, html: fill(tpl, h, body) };
  }

  const sec = SECTOR_BY_SLUG[slugIn];
  if (!sec) {
    const h = head({ title: `Sektor tidak ditemukan — ${NAME}`, description: "Sektor yang Anda cari tidak tersedia.", canonical: `${site}/companies/sector`, noindex: true });
    return { status: 404, html: fill(tpl, h, `<div class="wrap empty-page">${DEADEND}<p class="eyebrow">404</p><h1>Sektor tidak ditemukan</h1><p>Gunakan salah satu dari 11 sektor IDX-IC.</p><a class="btn" href="/companies/sector">Lihat semua sektor</a></div>`) };
  }
  const rows = v4 ? ((await env.DB.prepare("SELECT * FROM companies WHERE status='published' AND sector=? ORDER BY name COLLATE NOCASE LIMIT 500").bind(sec.slug).all()).results || []).map(mapCompany) : [];
  const canonical = `${site}/companies/sector/${sec.slug}`;
  const list = rows.length
    ? `<p class="count">${rows.length} perusahaan</p><div class="grid cols-3">${rows.map(companyCardHtml).join("")}</div>`
    : `<div class="empty"><strong>Belum ada profil di sektor ini</strong>Profil perusahaan sektor ${esc(sec.name)} akan tampil setelah diverifikasi dan dipublikasikan.</div>`;
  const body = `${hero("Sektor · IDX-IC", esc(sec.name), esc(sec.desc))}<section class="section tight"><div class="wrap">${list}${sectorNav(sec.slug, counts)}</div></section>`;
  const itemList = { "@context": "https://schema.org", "@type": "ItemList", name: `Perusahaan sektor ${sec.name}`, numberOfItems: rows.length,
    itemListElement: rows.slice(0, 100).map((c, i) => ({ "@type": "ListItem", position: i + 1, url: `${site}/companies/${encodeURIComponent(c.id)}`, name: c.name })) };
  const h = head({ title: `Sektor ${sec.name} — Perusahaan Indonesia | OnivLa`, description: `${sec.desc} Daftar profil perusahaan Indonesia sektor ${sec.name} beserta sumber referensinya.`.slice(0, 160), canonical,
    image: `${site}/assets/og-companies.jpg`, noindex: !rows.length,
    extra: ld(itemList) + ld(crumbsLd(site, [["Beranda", site + "/"], ["Companies", site + "/companies"], ["Sektor", `${site}/companies/sector`], [sec.name, canonical]])) });
  return { status: 200, html: fill(tpl, h, body) };
}

// ---------- OnivLa Originals ----------
/** Akun resmi OnivLa (tombol TikTok cadangan di halaman video + sameAs). */
export const OFFICIAL = { youtube: "https://www.youtube.com/@OnivLa-f3f", tiktok: "https://www.tiktok.com/@onivla83" };
const YT = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/;
export const ytId = (u) => { const m = YT.exec(u || ""); return m ? m[1] : ""; };
const THUMB_ART = "/assets/art/thumb-video-1280.webp";
/** Thumbnail absolut untuk OG/JSON-LD: thumbnail khusus → YouTube hqdefault → ilustrasi OnivLa. */
export const videoThumb = (v, site) => absUrl(site, v.thumbnail_url) || (ytId(v.url) ? `https://i.ytimg.com/vi/${ytId(v.url)}/hqdefault.jpg` : site + THUMB_ART);
/** "12:40" → "PT12M40S", "1:02:03" → "PT1H2M3S"; selain itu "" (JSON-LD tidak memuat durasi). */
export function isoDuration(d) {
  const m = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*$/.exec(d || "");
  if (!m) return "";
  const [h, mi, se] = [Number(m[1] || 0), Number(m[2]), Number(m[3])];
  if (se > 59 || (m[1] && mi > 59)) return "";
  return "PT" + (h ? h + "H" : "") + (mi ? mi + "M" : "") + (se || (!h && !mi) ? se + "S" : "");
}
const isDirectFile = (u) => /^(https:\/\/|\/media\/)[^\s]+\.(mp4|webm|mov)(\?|$)/i.test(u || "");

/** Gambar thumbnail. Shorts: latar buram + bingkai potret 9:16 di tengah, sehingga grid tetap rata 16:9. */
function thumbHtml(v, src) {
  const img = (cls, extra = "") => `<img${cls ? ` class="${cls}"` : ""} src="${src}" alt="" loading="lazy" decoding="async" width="640" height="360" data-fallback="/assets/art/thumb-video-640.webp"${extra}>`;
  return v.vertical ? `${img("bg", ' aria-hidden="true"')}<span class="portrait">${img("")}</span><span class="shorts-badge">Shorts</span>` : img("");
}

/** Kartu video dirender server (tautan ke halaman detail). */
export function videoCardHtml(v) {
  const t = v.thumbnail_url ? esc(v.thumbnail_url) : ytId(v.url) ? `https://i.ytimg.com/vi/${ytId(v.url)}/hqdefault.jpg` : "/assets/art/thumb-video-640.webp";
  const tag = [v.category, v.company].filter(Boolean).join(" · ");
  return `<a class="vid-card vid-link" href="/originals/${encodeURIComponent(v.id)}"><span class="vid-thumb${v.vertical ? " is-vertical" : ""}">${thumbHtml(v, t)}<span class="play" aria-hidden="true">▶</span>${v.duration ? `<span class="dur">${esc(v.duration)}</span>` : ""}</span><span class="vid-info">${tag ? `<span class="tag">${esc(tag)}</span>` : `<span class="tag"><span class="ol">OnivLa</span> Original</span>`}<h3>${esc(v.title)}</h3></span></a>`;
}

/** /originals/:id — halaman video (VideoObject JSON-LD). Pemutar YouTube baru dimuat saat tombol putar ditekan. */
export async function renderVideo(env, tpl, id, site) {
  const row = id ? await env.DB.prepare("SELECT * FROM videos WHERE id=? AND status='published'").bind(id).first() : null;
  if (!row) {
    const h = head({ title: `Video tidak ditemukan — ${NAME}`, description: "Video yang Anda cari tidak tersedia.", canonical: `${site}/originals`, noindex: true });
    return { status: 404, html: fill(tpl, h, `<div class="wrap empty-page">${DEADEND}<p class="eyebrow">404</p><h1>Video tidak ditemukan</h1><p>Video ini belum dipublikasikan atau sudah dipindahkan.</p><a class="btn" href="/originals">Lihat OnivLa Originals</a></div>`) };
  }
  const v = mapVideo(row);
  const canonical = `${site}/originals/${encodeURIComponent(v.id)}`;
  const yt = ytId(v.url);
  const thumb = videoThumb(v, site);
  const date = dateOnly(v.published_at || v.created_at);
  const description = (v.description || `Dokumenter OnivLa Originals: ${v.title}.`).replace(/\s+/g, " ").slice(0, 155);

  const [co, more] = await Promise.all([
    v.company ? env.DB.prepare("SELECT id,name FROM companies WHERE status='published' AND (lower(name)=lower(?) OR id=?) LIMIT 1").bind(v.company, v.company).first() : null,
    env.DB.prepare("SELECT * FROM videos WHERE status='published' AND id<>? ORDER BY (lower(company)=lower(?) AND company<>'') DESC, (category=? AND category<>'') DESC, COALESCE(NULLIF(published_at,''),created_at) DESC, created_at DESC LIMIT 6").bind(v.id, v.company, v.category).all(),
  ]);
  const ins = co ? (await env.DB.prepare("SELECT id,title FROM insights WHERE status='published' AND lower(company)=lower(?) ORDER BY COALESCE(NULLIF(published_at,''),created_at) DESC, created_at DESC LIMIT 3").bind(co.name).all()).results || [] : [];
  const related = (more.results || []).map(mapVideo);

  const obj = { "@context": "https://schema.org", "@type": "VideoObject", name: v.title, description, thumbnailUrl: [thumb], uploadDate: date, inLanguage: "id-ID",
    publisher: { "@type": "Organization", name: "OnivLa", url: site, sameAs: [OFFICIAL.youtube, OFFICIAL.tiktok] } };
  const dur = isoDuration(v.duration);
  if (dur) obj.duration = dur;
  if (yt) obj.embedUrl = `https://www.youtube-nocookie.com/embed/${yt}`;
  const direct = absUrl(site, v.url);
  if (isDirectFile(v.url)) obj.contentUrl = direct;
  else if (yt) obj.contentUrl = v.vertical ? `https://www.youtube.com/shorts/${yt}` : `https://www.youtube.com/watch?v=${yt}`;
  if (co) obj.about = { "@type": "Organization", name: co.name, url: `${site}/companies/${encodeURIComponent(co.id)}` };
  const crumbs = crumbsLd(site, [["Beranda", site + "/"], ["Originals", site + "/originals"], [v.title, canonical]]);

  // Pemutar: tanpa JavaScript tetap ada tautan ke sumber video. data-* dibaca /assets/video.js.
  // Shorts: data-hi = thumbnail potret (oardefault), dipakai hanya bila gambarnya memang potret (lihat video.js).
  const hi = yt && !v.thumbnail_url ? (v.vertical ? `https://i.ytimg.com/vi/${yt}/oardefault.jpg` : `https://i.ytimg.com/vi/${yt}/maxresdefault.jpg`) : "";
  const poster = `<img src="${esc(thumb.startsWith(site) ? thumb.slice(site.length) : thumb)}" alt="" width="${v.vertical ? 720 : 1280}" height="${v.vertical ? 1280 : 720}" decoding="async" fetchpriority="high" data-fallback="${THUMB_ART}"${hi ? ` data-hi="${hi}"${v.vertical ? ' data-portrait="1"' : ""}` : ""}>`;
  const ytPage = v.vertical ? `https://www.youtube.com/shorts/${yt}` : `https://www.youtube.com/watch?v=${yt}`;
  const vcls = v.vertical ? "vplayer vertical" : "vplayer";
  const player = yt
    ? `<div class="${vcls}" data-yt="${yt}" data-title="${esc(v.title)}">${poster}<a class="vplay" href="${ytPage}" target="_blank" rel="noopener noreferrer" aria-label="Putar video: ${esc(v.title)}"><span aria-hidden="true">▶</span></a></div>`
    : isDirectFile(v.url)
      ? `<div class="${vcls}"><video src="${esc(v.url)}" controls playsinline preload="metadata" poster="${esc(thumb.startsWith(site) ? thumb.slice(site.length) : thumb)}"></video></div>`
      : `<div class="${vcls}">${poster}${v.url ? `<a class="vplay" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer" aria-label="Buka video di situs sumber"><span aria-hidden="true">↗</span></a>` : ""}</div>`;
  const meta = [v.category, fmtDate(date), v.duration].filter(Boolean).map(esc).join(" · ");
  const html = `<article class="detail video-page">
<div class="wrap video-head"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">Beranda</a><span aria-hidden="true">/</span><a href="/originals">Originals</a><span aria-hidden="true">/</span><span>Video</span></nav></div>
${v.vertical ? "" : `<div class="wrap video-main">${player}</div>`}
<div class="wrap video-grid${v.vertical ? " is-vertical" : ""}">${v.vertical ? `<div class="video-side">${player}</div>` : ""}<div class="prose">
<p class="eyebrow"><span class="ol">OnivLa</span> Originals</p><h1>${esc(v.title)}</h1>
<p class="byline">${meta}</p>
${v.description ? textToHtml(v.description) : ""}
<div class="video-acts"><button class="btn ghost sm" type="button" id="share" hidden>Bagikan</button>${yt ? `<a class="btn ghost sm" href="${ytPage}" target="_blank" rel="noopener noreferrer">Tonton di YouTube ↗</a>` : ""}${v.tiktok_url ? `<a class="btn ghost sm" href="${esc(v.tiktok_url)}" target="_blank" rel="noopener noreferrer">Tonton di TikTok ↗</a>` : `<a class="btn ghost sm" href="${OFFICIAL.tiktok}" target="_blank" rel="noopener">OnivLa di TikTok ↗</a>`}</div>
</div>
<aside class="snapshot" aria-label="Tentang video"><h2>Tentang video</h2><dl>${[["Perusahaan", co ? `<a href="/companies/${encodeURIComponent(co.id)}">${esc(co.name)}</a>` : esc(v.company)], ["Kategori", esc(v.category)], ["Tayang", esc(fmtDate(date))], ["Durasi", esc(v.duration)]]
    .filter(([, x]) => x).map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join("")}</dl>${co ? `<a class="btn block" href="/companies/${encodeURIComponent(co.id)}">Profil ${esc(co.name)} →</a>` : ""}</aside></div>
${ins.length ? `<section class="wrap related"><h2>Baca juga</h2><div class="mini-grid">${ins.map((i) => `<a class="mini-card" href="/insights/${encodeURIComponent(i.id)}"><span class="tag">Insight</span><strong>${esc(i.title)}</strong></a>`).join("")}</div></section>` : ""}
${related.length ? `<section class="wrap related"><h2>Tonton berikutnya</h2><div class="grid cols-3">${related.map(videoCardHtml).join("")}</div></section>` : ""}
</article>`;
  const extra = ld(obj) + ld(crumbs) + `<meta property="og:video:url" content="${esc(canonical)}">`;
  return { status: 200, html: fill(tpl, head({ title: `${v.title} | OnivLa Originals`, description, canonical, image: thumb, type: "video.other", extra }), html) };
}

/** Kartu artikel dirender server (artikel terkait). */
export function insightCardHtml(i) {
  const meta = [fmtDate(i.published_at || i.created_at), `${i.reading_minutes} menit baca`].filter(Boolean).join(" · ");
  const text = i.summary || (i.body || "").replace(/^\s*(##|-)\s+/gm, "").replace(/\s+/g, " ").slice(0, 200);
  return `<a class="in-card" href="/insights/${encodeURIComponent(i.id)}"><span class="tag">${esc(i.category || "Business Insight")}</span><h3>${esc(i.title)}</h3><p class="desc">${esc(text)}</p><div class="in-meta">${esc(meta)}</div></a>`;
}

/** /insights/:id — artikel (Article JSON-LD), waktu baca, artikel terkait, dan dokumenter perusahaan terkait. */
export async function renderInsight(env, tpl, id, site) {
  const row = id ? await env.DB.prepare("SELECT * FROM insights WHERE id=? AND status='published'").bind(id).first() : null;
  if (!row) {
    const h = head({ title: `Artikel tidak ditemukan — ${NAME}`, description: "Artikel yang Anda cari tidak tersedia.", canonical: `${site}/insights`, noindex: true });
    return { status: 404, html: fill(tpl, h, `<div class="wrap empty-page">${DEADEND}<p class="eyebrow">404</p><h1>Artikel tidak ditemukan</h1><p>Artikel ini belum dipublikasikan atau sudah dipindahkan.</p><a class="btn" href="/insights">Lihat Business Insights</a></div>`) };
  }
  const a = mapInsight(row, true);
  const canonical = `${site}/insights/${encodeURIComponent(a.id)}`;
  const description = (a.summary || a.body).replace(/^\s*(##|-)\s+/gm, "").replace(/\s+/g, " ").slice(0, 155);
  const image = absUrl(site, a.cover_url) || `${site}/assets/og-insights.jpg`;
  const date = a.published_at || a.created_at;

  // Artikel terkait: perusahaan sama → kategori sama → terbaru. Video: dokumenter perusahaan yang sama.
  const [co, rel, vids] = await Promise.all([
    a.company ? env.DB.prepare("SELECT id,name FROM companies WHERE status='published' AND lower(name)=lower(?) LIMIT 1").bind(a.company).first() : null,
    env.DB.prepare("SELECT * FROM insights WHERE status='published' AND id<>? ORDER BY (lower(company)=lower(?) AND company<>'') DESC, (category=? AND category<>'') DESC, COALESCE(NULLIF(published_at,''),created_at) DESC, created_at DESC LIMIT 3").bind(a.id, a.company, a.category).all(),
    a.company ? env.DB.prepare("SELECT * FROM videos WHERE status='published' AND lower(company)=lower(?) ORDER BY COALESCE(NULLIF(published_at,''),created_at) DESC, created_at DESC LIMIT 3").bind(a.company).all() : null,
  ]);
  const related = (rel.results || []).map((r) => mapInsight(r));
  const videos = vids ? (vids.results || []).map(mapVideo) : [];

  const article = { "@context": "https://schema.org", "@type": "Article", headline: a.title, description, inLanguage: "id-ID",
    datePublished: dateOnly(date), dateModified: dateOnly(a.updated_at || date), mainEntityOfPage: canonical, image: [image],
    wordCount: a.word_count, timeRequired: `PT${a.reading_minutes}M`,
    author: { "@type": "Organization", name: "OnivLa" }, publisher: { "@type": "Organization", name: "OnivLa", url: site } };
  if (a.category) article.articleSection = a.category;
  if (co) article.about = { "@type": "Organization", name: co.name, url: `${site}/companies/${encodeURIComponent(co.id)}` };
  if (a.sources.length) article.citation = a.sources.map((s) => ({ "@type": "CreativeWork", name: s.title, url: s.url }));
  const crumbs = crumbsLd(site, [["Beranda", site + "/"], ["Insights", site + "/insights"], [a.title, canonical]]);

  const companyLink = a.company ? (co ? `<a href="/companies/${encodeURIComponent(co.id)}">${esc(a.company)}</a>` : esc(a.company)) : "";
  const catLink = a.category ? `<a href="/insights?k=${encodeURIComponent(a.category)}">${esc(a.category)}</a>` : "Business Insight";
  const byline = [esc(fmtDate(date)), `${a.reading_minutes} menit baca`, companyLink, "Redaksi OnivLa"].filter(Boolean).join(" · ");
  const html = `<article class="detail article">
<header class="wrap article-head"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">Beranda</a><span aria-hidden="true">/</span><a href="/insights">Insights</a><span aria-hidden="true">/</span><span>Artikel</span></nav>
<p class="eyebrow">${catLink}</p><h1>${esc(a.title)}</h1>${a.summary ? `<p class="lead">${esc(a.summary)}</p>` : ""}
<p class="byline">${byline}</p></header>
${a.cover_url ? `<div class="wrap"><img class="article-cover" src="${esc(a.cover_url)}" alt="" decoding="async"></div>` : ""}
<div class="wrap article-body"><div class="prose">${textToHtml(a.body)}${sourcesHtml(a.sources)}</div></div></article>
${videos.length ? `<section class="wrap related"><h2>Tonton dokumenternya</h2><div class="grid cols-3">${videos.map(videoCardHtml).join("")}</div></section>` : ""}
${related.length ? `<section class="wrap related"><h2>Artikel terkait</h2><div class="grid cols-3">${related.map(insightCardHtml).join("")}</div></section>` : ""}`;
  return { status: 200, html: fill(tpl, head({ title: `${a.title} | OnivLa Insights`, description, canonical, image, type: "article", extra: ld(article) + ld(crumbs) }), html) };
}

export async function sitemapXml(env, site, v4 = false) {
  const [cs, is, ss, vs] = await Promise.all([
    env.DB.prepare("SELECT id, updated_at FROM companies WHERE status='published' ORDER BY name COLLATE NOCASE LIMIT 5000").all(),
    env.DB.prepare("SELECT id, updated_at, published_at, created_at FROM insights WHERE status='published' ORDER BY created_at DESC LIMIT 5000").all(),
    v4 ? env.DB.prepare("SELECT DISTINCT sector FROM companies WHERE status='published' AND sector<>''").all() : { results: [] },
    env.DB.prepare("SELECT id, updated_at, published_at, created_at FROM videos WHERE status='published' ORDER BY created_at DESC LIMIT 5000").all(),
  ]);
  const url = (loc, lastmod, freq, pri) => `<url><loc>${esc(loc)}</loc>${lastmod ? `<lastmod>${esc(lastmod)}</lastmod>` : ""}<changefreq>${freq}</changefreq><priority>${pri}</priority></url>`;
  const parts = [
    url(site + "/", "", "weekly", "1.0"),
    url(site + "/companies", "", "weekly", "0.9"),
    url(site + "/originals", "", "weekly", "0.8"),
    url(site + "/insights", "", "weekly", "0.8"),
    url(site + "/kantor", "", "daily", "0.5"),
    url(site + "/juragan", "", "weekly", "0.6"),
    url(site + "/companies/sector", "", "weekly", "0.7"),
    ...(ss.results || []).filter((r) => SECTOR_BY_SLUG[r.sector]).map((r) => url(`${site}/companies/sector/${r.sector}`, "", "weekly", "0.7")),
    ...(cs.results || []).map((r) => url(`${site}/companies/${encodeURIComponent(r.id)}`, dateOnly(r.updated_at), "monthly", "0.7")),
    ...(vs.results || []).map((r) => url(`${site}/originals/${encodeURIComponent(r.id)}`, dateOnly(r.updated_at || r.published_at || r.created_at), "monthly", "0.6")),
    ...(is.results || []).map((r) => url(`${site}/insights/${encodeURIComponent(r.id)}`, dateOnly(r.updated_at || r.published_at || r.created_at), "monthly", "0.6")),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${parts.join("")}</urlset>`;
}

export function robotsTxt(site) {
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${site}/sitemap.xml\n`;
}
