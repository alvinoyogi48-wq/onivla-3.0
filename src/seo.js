// Render sisi-server untuk halaman detail (SEO, JSON-LD, tanpa JavaScript), sitemap, dan robots.txt.
import { esc, hostOf } from "./util.js";
import { mapCompany, mapInsight, allSources } from "./content.js";

const NAME = "OnivLa — The Business Universe";
const DEADEND = `<img class="empty-art" src="/assets/art/deadend-500.webp" srcset="/assets/art/deadend-500.webp 500w, /assets/art/deadend-1000.webp 1000w" sizes="(max-width: 620px) 80vw, 420px" width="500" height="300" alt="" decoding="async">`;
export const STATIC_PAGES = ["/", "/companies", "/originals", "/insights"];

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

const initialOf = (c) => esc((c.initial || c.name || "O").slice(0, 3));

export async function renderCompany(env, tpl, id, site) {
  const row = id ? await env.DB.prepare("SELECT * FROM companies WHERE id=? AND status='published'").bind(id).first() : null;
  if (!row) {
    const h = head({ title: `Perusahaan tidak ditemukan — ${NAME}`, description: "Profil perusahaan yang Anda cari tidak tersedia.", canonical: `${site}/companies`, noindex: true });
    return { status: 404, html: fill(tpl, h, `<div class="wrap empty-page">${DEADEND}<p class="eyebrow">404</p><h1>Profil tidak ditemukan</h1><p>Profil ini belum dipublikasikan atau sudah dipindahkan.</p><a class="btn" href="/companies">Lihat semua perusahaan</a></div>`) };
  }
  const c = mapCompany(row);
  const canonical = `${site}/companies/${encodeURIComponent(c.id)}`;
  const vids = (await env.DB.prepare("SELECT id,title,thumbnail_url,url FROM videos WHERE status='published' AND lower(company)=lower(?) ORDER BY COALESCE(NULLIF(published_at,''),created_at) DESC LIMIT 3").bind(c.name).all()).results || [];
  const ins = (await env.DB.prepare("SELECT id,title,summary,category FROM insights WHERE status='published' AND lower(company)=lower(?) ORDER BY COALESCE(NULLIF(published_at,''),created_at) DESC LIMIT 3").bind(c.name).all()).results || [];

  const facts = [
    ["Industri", c.category], ["Tahun berdiri", c.year], ["Pendiri", c.founder],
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
  const crumbs = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Beranda", item: site + "/" },
    { "@type": "ListItem", position: 2, name: "Companies", item: site + "/companies" },
    { "@type": "ListItem", position: 3, name: c.name, item: canonical } ] };

  const related = [
    ...vids.map((v) => `<a class="mini-card" href="/originals?v=${encodeURIComponent(v.id)}"><span class="tag">Original</span><strong>${esc(v.title)}</strong></a>`),
    ...ins.map((i) => `<a class="mini-card" href="/insights/${encodeURIComponent(i.id)}"><span class="tag">Insight</span><strong>${esc(i.title)}</strong></a>`),
  ].join("");

  const html = `<article class="detail">
<header class="detail-hero">${c.cover_url ? `<img class="detail-cover" src="${esc(c.cover_url)}" alt="" decoding="async">` : `<img class="detail-cover is-art" src="/assets/art/cover-company-1600.webp" srcset="/assets/art/cover-company-800.webp 800w, /assets/art/cover-company-1600.webp 1600w" sizes="100vw" width="1600" height="500" alt="" decoding="async">`}<div class="detail-shade"></div>
<div class="wrap"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">Beranda</a><span aria-hidden="true">/</span><a href="/companies">Companies</a><span aria-hidden="true">/</span><span>${esc(c.name)}</span></nav>
<div class="detail-head"><div class="logo-tile">${c.logo_url ? `<img src="${esc(c.logo_url)}" alt="Logo ${esc(c.name)}" decoding="async">` : `<span>${initialOf(c)}</span>`}</div>
<div><p class="eyebrow">${esc(c.category)}</p><h1>${esc(c.name)}</h1><p class="lead">${esc(c.description)}</p></div></div></div></header>
<div class="wrap detail-grid"><div class="prose">
${c.story ? `<h2>Kisahnya</h2>${textToHtml(c.story)}` : ""}
${c.business_model ? `<h2>Model bisnis</h2>${textToHtml(c.business_model)}` : ""}
${keyFacts.length ? `<h2>Fakta penting</h2>${keyFacts.length > 1 ? `<ul>${keyFacts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : `<p>${esc(keyFacts[0])}</p>`}` : ""}
${!c.story && !c.business_model && !keyFacts.length ? `<p class="muted">Kisah lengkap perusahaan ini sedang disusun dan akan ditambahkan setelah diverifikasi.</p>` : ""}
${sourcesHtml(c.sources)}</div>
<aside class="snapshot" aria-label="Ringkasan perusahaan"><h2>Ringkasan</h2><dl>${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>${c.website ? `<a class="btn block" href="${esc(c.website)}" target="_blank" rel="noopener noreferrer">Situs resmi ↗</a>` : ""}</aside></div>
${related ? `<section class="wrap related"><h2>Lanjut jelajahi</h2><div class="mini-grid">${related}</div></section>` : ""}
</article>`;
  return { status: 200, html: fill(tpl, head({ title, description, canonical, image, type: "article", extra: ld(org) + ld(crumbs) }), html) };
}

export async function renderInsight(env, tpl, id, site) {
  const row = id ? await env.DB.prepare("SELECT * FROM insights WHERE id=? AND status='published'").bind(id).first() : null;
  if (!row) {
    const h = head({ title: `Artikel tidak ditemukan — ${NAME}`, description: "Artikel yang Anda cari tidak tersedia.", canonical: `${site}/insights`, noindex: true });
    return { status: 404, html: fill(tpl, h, `<div class="wrap empty-page">${DEADEND}<p class="eyebrow">404</p><h1>Artikel tidak ditemukan</h1><p>Artikel ini belum dipublikasikan atau sudah dipindahkan.</p><a class="btn" href="/insights">Lihat Business Insights</a></div>`) };
  }
  const a = mapInsight(row, true);
  const canonical = `${site}/insights/${encodeURIComponent(a.id)}`;
  const description = (a.summary || a.body).replace(/\s+/g, " ").slice(0, 155);
  const image = absUrl(site, a.cover_url) || `${site}/assets/og-insights.jpg`;
  const date = a.published_at || a.created_at;
  const article = { "@context": "https://schema.org", "@type": "Article", headline: a.title, description, inLanguage: "id-ID",
    datePublished: dateOnly(date), dateModified: dateOnly(a.updated_at || date), mainEntityOfPage: canonical, image: [image],
    author: { "@type": "Organization", name: "OnivLa" }, publisher: { "@type": "Organization", name: "OnivLa", url: site } };
  if (a.sources.length) article.citation = a.sources.map((s) => ({ "@type": "CreativeWork", name: s.title, url: s.url }));
  const crumbs = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Beranda", item: site + "/" },
    { "@type": "ListItem", position: 2, name: "Insights", item: site + "/insights" },
    { "@type": "ListItem", position: 3, name: a.title, item: canonical } ] };
  let companyLink = "";
  if (a.company) {
    const cr = await env.DB.prepare("SELECT id FROM companies WHERE status='published' AND lower(name)=lower(?)").bind(a.company).first();
    companyLink = cr ? `<a href="/companies/${encodeURIComponent(cr.id)}">${esc(a.company)}</a>` : esc(a.company);
  }
  const html = `<article class="detail article">
<header class="wrap article-head"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">Beranda</a><span aria-hidden="true">/</span><a href="/insights">Insights</a><span aria-hidden="true">/</span><span>Artikel</span></nav>
<p class="eyebrow">${esc(a.category || "Business Insight")}</p><h1>${esc(a.title)}</h1>${a.summary ? `<p class="lead">${esc(a.summary)}</p>` : ""}
<p class="byline">${esc(fmtDate(date))}${companyLink ? ` · ${companyLink}` : ""} · Redaksi OnivLa</p></header>
${a.cover_url ? `<div class="wrap"><img class="article-cover" src="${esc(a.cover_url)}" alt="" decoding="async"></div>` : ""}
<div class="wrap article-body"><div class="prose">${textToHtml(a.body)}${sourcesHtml(a.sources)}</div></div></article>`;
  return { status: 200, html: fill(tpl, head({ title: `${a.title} | OnivLa Insights`, description, canonical, image, type: "article", extra: ld(article) + ld(crumbs) }), html) };
}

export async function sitemapXml(env, site) {
  const [cs, is] = await Promise.all([
    env.DB.prepare("SELECT id, updated_at FROM companies WHERE status='published' ORDER BY name COLLATE NOCASE LIMIT 5000").all(),
    env.DB.prepare("SELECT id, updated_at, published_at, created_at FROM insights WHERE status='published' ORDER BY created_at DESC LIMIT 5000").all(),
  ]);
  const url = (loc, lastmod, freq, pri) => `<url><loc>${esc(loc)}</loc>${lastmod ? `<lastmod>${esc(lastmod)}</lastmod>` : ""}<changefreq>${freq}</changefreq><priority>${pri}</priority></url>`;
  const parts = [
    url(site + "/", "", "weekly", "1.0"),
    url(site + "/companies", "", "weekly", "0.9"),
    url(site + "/originals", "", "weekly", "0.8"),
    url(site + "/insights", "", "weekly", "0.8"),
    ...(cs.results || []).map((r) => url(`${site}/companies/${encodeURIComponent(r.id)}`, dateOnly(r.updated_at), "monthly", "0.7")),
    ...(is.results || []).map((r) => url(`${site}/insights/${encodeURIComponent(r.id)}`, dateOnly(r.updated_at || r.published_at || r.created_at), "monthly", "0.6")),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${parts.join("")}</urlset>`;
}

export function robotsTxt(site) {
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${site}/sitemap.xml\n`;
}
