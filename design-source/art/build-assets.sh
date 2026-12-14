#!/usr/bin/env bash
# Membuat ulang semua aset ilustrasi OnivLa di public/assets/art/ (WebP) dan gambar share (JPG).
# Pakai dari root proyek: bash design-source/art/build-assets.sh   (butuh Playwright+Chromium dan Python Pillow)
set -euo pipefail
ART="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$ART/../.." && pwd)"; TMP="$(mktemp -d)"; OUT="$ROOT/public/assets/art"
mkdir -p "$OUT"
node "$ART/render.cjs" "$TMP" \
  'banner-companies|city|1600|700|{"monument":true,"T":34,"cy":0.2,"seed":11}' \
  'banner-originals|studio|1600|700|{}' \
  'banner-insights|chart|1600|700|{"T":66,"cy":0.43,"cx":0.6}' \
  'cover-company|city|1600|500|{"T":30,"cx":0.5,"cy":-0.05,"seed":29,"n":17,"dim":0.25}' \
  'thumb-video|studio|1280|720|{"T":64,"cx":0.55,"cy":0.16}' \
  'deadend|deadend|1000|600|{}'
python3 - "$TMP" "$OUT" <<'PY'
import sys
from PIL import Image
tmp, out = sys.argv[1], sys.argv[2]
jobs = {"banner-companies": [800, 1600], "banner-originals": [800, 1600], "banner-insights": [800, 1600],
        "cover-company": [800, 1600], "thumb-video": [640, 1280], "deadend": [500, 1000]}
for name, widths in jobs.items():
    im = Image.open(f"{tmp}/{name}.png").convert("RGB")
    for w in widths:
        h = round(im.height * w / im.width)
        im.resize((w, h), Image.LANCZOS).save(f"{out}/{name}-{w}.webp", "WEBP", quality=80, method=6)
        print("webp", f"{name}-{w}.webp", f"{w}x{h}")
PY
# gambar share per halaman (1200x630 JPG; WebP tidak didukung semua aplikasi chat)
node - "$TMP" "$ROOT" "$ART" <<'JS'
const { chromium } = require("playwright"); const [tmp, root, art] = process.argv.slice(2);
const pages = [["companies", "banner-companies", "COMPANY UNIVERSE", "Direktori <em>perusahaan</em> Indonesia"],
  ["originals", "banner-originals", "OnivLa Originals", "Dokumenter <em>bisnis</em> Indonesia"],
  ["insights", "banner-insights", "BUSINESS INSIGHTS", "Analisis bisnis <em>bersumber</em>"]];
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  for (const [slug, img, k, t] of pages) {
    await p.goto(`file://${art}/og.html?art=${encodeURIComponent("file://" + tmp + "/" + img + ".png")}&k=${encodeURIComponent(k)}&t=${encodeURIComponent(t)}`);
    await p.waitForTimeout(300); await p.screenshot({ path: `${root}/public/assets/og-${slug}.jpg`, type: "jpeg", quality: 86 }); console.log("og", slug);
  } await b.close(); })();
JS
rm -rf "$TMP"
