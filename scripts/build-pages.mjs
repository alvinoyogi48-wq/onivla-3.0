// Merakit halaman statis dari site-src/ (layout + pages) ke public/. Jalankan: npm run build:pages
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// Default: SITE_URL dari wrangler.toml, agar halaman statis selalu sama dengan Worker.
const tomlSite = (/^SITE_URL\s*=\s*"([^"]+)"/m.exec(readFileSync(join(ROOT, "wrangler.toml"), "utf8")) || [])[1];
const SITE = (process.env.SITE_URL || tomlSite || "https://onivla.com").replace(/\/+$/, "");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
// Versi aset (hash isi berkas) agar browser tidak memakai CSS/JS lama dari cache setelah deploy.
const ver = (f) => createHash("sha1").update(readFileSync(join(ROOT, "public/assets", f))).digest("hex").slice(0, 8);
const asset = (f) => `/assets/${f}?v=${ver(f)}`;
const layout = read("site-src/layout.html").replace('href="/assets/site.css"', () => `href="${asset("site.css")}"`).replace('src="/assets/core.js"', () => `src="${asset("core.js")}"`);
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const NAV = [["home", "/", "Home"], ["companies", "/companies", "Companies"], ["originals", "/originals", "Originals"], ["insights", "/insights", "Insights"], ["kantor", "/kantor", "Kantor AI"]];
const nav = (active) => NAV.map(([k, href, label]) => `      <a href="${href}"${k === active ? ' aria-current="page"' : ""}>${label}</a>`).join("\n");

const ogImg = (m) => `${SITE}${asset(m.og || "og-onivla.jpg")}`; // ?v= agar aplikasi chat mengambil gambar baru
const baseHead = (m) => [
  `<title>${esc(m.title)}</title>`,
  `<meta name="description" content="${esc(m.description)}">`,
  m.noindex ? `<meta name="robots" content="noindex,nofollow">` : `<meta name="robots" content="index,follow,max-image-preview:large">`,
  m.path !== undefined ? `<link rel="canonical" href="${SITE}${m.path}">` : "",
  `<meta property="og:site_name" content="OnivLa">`, `<meta property="og:locale" content="id_ID">`, `<meta property="og:type" content="website">`,
  `<meta property="og:title" content="${esc(m.title)}">`, `<meta property="og:description" content="${esc(m.description)}">`,
  m.path !== undefined ? `<meta property="og:url" content="${SITE}${m.path}">` : "",
  `<meta property="og:image" content="${ogImg(m)}">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`,
  `<meta name="twitter:card" content="summary_large_image">`,
  m.extra || "",
].filter(Boolean).join("\n");

const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

const PAGES = [
  { file: "index.html", body: "index", nav: "home", scripts: ["city", "home"], bodyClass: "page-home", title: "OnivLa — The Business Universe | Dunia Perusahaan Indonesia dalam Semesta Roblox", description: "Profil perusahaan Indonesia, dokumenter OnivLa Originals, dan analisis bisnis bersumber — dipandu Alvino dalam kota Roblox 3D sinematik.", path: "/",
    extra: ld({ "@context": "https://schema.org", "@type": "WebSite", name: "OnivLa — The Business Universe", url: SITE + "/", inLanguage: "id-ID", potentialAction: { "@type": "SearchAction", target: `${SITE}/companies?q={search_term_string}`, "query-input": "required name=search_term_string" } }) + ld({ "@context": "https://schema.org", "@type": "Organization", name: "OnivLa", url: SITE + "/", logo: SITE + "/assets/icon-512.png" }) },
  { file: "companies.html", body: "companies", nav: "companies", scripts: ["companies"], bodyClass: "page-companies", og: "og-companies.jpg", title: "Companies — Direktori Perusahaan Indonesia | OnivLa", description: "Direktori profil perusahaan Indonesia lengkap dengan pencarian, filter industri, sejarah, dan sumber referensi yang dapat diperiksa.", path: "/companies" },
  { file: "originals.html", body: "originals", nav: "originals", scripts: ["originals"], bodyClass: "page-originals", og: "og-originals.jpg", title: "OnivLa Originals — Dokumenter Perusahaan Indonesia", description: "Dokumenter perusahaan Indonesia dari OnivLa dalam gaya Roblox sinematik. Tonton langsung dengan pemutar YouTube yang menjaga privasi.", path: "/originals" },
  { file: "insights.html", body: "insights", nav: "insights", scripts: ["insights"], bodyClass: "page-insights", og: "og-insights.jpg", title: "Business Insights — Analisis Bisnis dengan Sumber | OnivLa", description: "Artikel dan analisis bisnis perusahaan Indonesia. Setiap artikel dilengkapi sumber referensi yang dapat Anda periksa sendiri.", path: "/insights" },
  { file: "kantor.html", body: "kantor", nav: "kantor", scripts: ["office", "kantor"], bodyClass: "page-kantor", title: "Kantor AI OnivLa — Tim di Balik Layar", description: "Lihat lima karyawan AI OnivLa bekerja: mencari ide, meriset profil perusahaan, mengecek fakta, dan menulis — semuanya diperiksa sebelum terbit.", path: "/kantor",
    extra: `<link rel="stylesheet" href="${asset("office.css")}">` },
  { file: "privasi.html", body: "privasi", nav: "", scripts: [], bodyClass: "page-privasi", title: "Kebijakan Privasi — OnivLa", description: "Kebijakan privasi situs OnivLa dan alat internal OnivLa Video yang mengunggah video ke kanal YouTube OnivLa.", path: "/privasi" },
  { file: "404.html", body: "404", nav: "", scripts: [], bodyClass: "page-404", title: "Halaman tidak ditemukan — OnivLa", description: "Halaman yang Anda cari tidak ditemukan.", noindex: true },
  { file: "_tpl/company.tpl", body: null, nav: "companies", scripts: [], bodyClass: "page-detail", tpl: true },
  { file: "_tpl/video.tpl", body: null, nav: "originals", scripts: ["video"], bodyClass: "page-detail page-video", tpl: true },
  { file: "_tpl/insight.tpl", body: null, nav: "insights", scripts: [], bodyClass: "page-detail", tpl: true },
];

for (const p of PAGES) {
  const content = p.tpl ? "<!--CONTENT-->" : read(`site-src/pages/${p.body}.html`);
  const head = p.tpl ? "<!--SEO-->" : baseHead(p);
  const scripts = p.scripts.map((s) => `<script src="${asset(s + ".js")}" defer></script>`).join("\n");
  const out = layout.replace("{{head}}", () => head).replace("{{nav}}", () => nav(p.nav)).replace("{{content}}", () => content)
    .replace("{{scripts}}", () => scripts).replace("{{bodyClass}}", p.bodyClass);
  const dest = join(ROOT, "public", p.file);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, out);
  console.log("built", p.file);
}

// admin.html ditulis tangan (bukan dari layout); hanya stempel versi CSS/JS-nya agar HP langsung memakai Admin Studio terbaru.
{
  const dest = join(ROOT, "public/admin.html");
  const html = readFileSync(dest, "utf8")
    .replace(/href="\/assets\/admin\.css(?:\?v=[0-9a-f]+)?"/, () => `href="${asset("admin.css")}"`)
    .replace(/src="\/assets\/admin\.js(?:\?v=[0-9a-f]+)?"/, () => `src="${asset("admin.js")}"`)
    .replace(/src="\/assets\/kartu\.js(?:\?v=[0-9a-f]+)?"/, () => `src="${asset("kartu.js")}"`)
    .replace(/href="\/assets\/office\.css(?:\?v=[0-9a-f]+)?"/, () => `href="${asset("office.css")}"`)
    .replace(/src="\/assets\/office\.js(?:\?v=[0-9a-f]+)?"/, () => `src="${asset("office.js")}"`);
  writeFileSync(dest, html);
  console.log("stamped admin.html");
}
