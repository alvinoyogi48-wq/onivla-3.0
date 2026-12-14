// Render adegan ke PNG mentah. Pakai: node design-source/art/render.cjs <outdir> name:W:H[:json-opsi] ...
// Butuh Playwright + Chromium (sudah ada di lingkungan pengembangan; bukan dependensi situs).
const { chromium } = require("playwright");
const { writeFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");
(async () => {
  const [out, ...jobs] = process.argv.slice(2); mkdirSync(out, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("file://" + join(__dirname, "index.html"));
  for (const job of jobs) {
    const [file, name, W, H, opts] = job.split("|");
    await p.evaluate(([n, w, h, o]) => window.renderScene(n, +w, +h, JSON.parse(o || "{}")), [name, W, H, opts]);
    const data = await p.evaluate(() => document.getElementById("c").toDataURL("image/png"));
    writeFileSync(join(out, file + ".png"), Buffer.from(data.split(",")[1], "base64"));
    console.log("render", file, W + "x" + H);
  }
  if (errs.length) { console.error(errs); process.exitCode = 1; }
  await b.close();
})();
