// Membuat public/assets/og-onivla.jpg (1200x630) dari og-home.html + potongan character sheet Alvino.
// Pakai dari root proyek: python3 (potong) lalu: node design-source/art/build-og-home.cjs <alvino-crop.png>
const { chromium } = require("playwright"); const { join } = require("node:path");
(async () => {
  const art = process.argv[2]; const root = join(__dirname, "..", "..");
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await p.goto("file://" + join(__dirname, "og-home.html") + "?art=" + encodeURIComponent("file://" + art));
  await p.waitForFunction(() => document.getElementById("art").complete); await p.waitForTimeout(200);
  await p.screenshot({ path: join(root, "public/assets/og-onivla.jpg"), type: "jpeg", quality: 86 });
  await b.close(); console.log("og-onivla.jpg");
})();
