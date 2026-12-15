// Membuat ulang semua gambar share 1200x630 (JPG) dengan logo resmi OnivLa.
// Pakai dari root proyek: node design-source/art/build-og.cjs   (butuh Playwright + Chromium)
// Beranda: Alvino dari design-source/alvino-character-sheet.png (dipotong lewat Python, lihat og-alvino.png).
const { chromium } = require("playwright"); const { join } = require("node:path");
const ART = __dirname, ROOT = join(__dirname, "..", ".."), A = join(ROOT, "public/assets");
const f = (p) => encodeURIComponent("file://" + p);
const logo = f(join(A, "logo-onivla-720.webp"));
const pages = [["companies", "banner-companies", "COMPANY UNIVERSE", "Direktori <em>perusahaan</em> Indonesia"],
  ["originals", "banner-originals", "OnivLa Originals", "Dokumenter <em>bisnis</em> Indonesia"],
  ["insights", "banner-insights", "BUSINESS INSIGHTS", "Analisis bisnis <em>bersumber</em>"]];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  const shot = async (url, out) => { await p.goto(url); await p.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth)); await p.waitForTimeout(200);
    await p.screenshot({ path: join(A, out), type: "jpeg", quality: 86 }); console.log(out); };
  await shot(`file://${ART}/og-home.html?logo=${logo}&art=${f(join(ART, "og-alvino.png"))}`, "og-onivla.jpg");
  for (const [slug, img, k, t] of pages)
    await shot(`file://${ART}/og.html?logo=${logo}&art=${f(join(A, "art", img + "-1600.webp"))}&k=${encodeURIComponent(k)}&t=${encodeURIComponent(t)}`, `og-${slug}.jpg`);
  await b.close();
})();
