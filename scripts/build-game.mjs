// Merakit game Juragan Saham: game-src/juragan.html (satu berkas) → public/juragan.html + public/juragan-aset/. Jalankan: npm run build:game
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = (/^SITE_URL\s*=\s*"([^"]+)"/m.exec(readFileSync(join(ROOT, "wrangler.toml"), "utf8")) || [])[1].replace(/\/+$/, "");
let s = readFileSync(join(ROOT, "game-src/juragan.html"), "utf8").replaceAll("gambar/", "/juragan-aset/gambar/");
const ambil = (a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw Error("bagian hilang: " + a); const isi = s.slice(i + a.length, j); s = s.slice(0, i) + "@@" + s.slice(j + b.length); return isi; };
const tulis = (nama, isi) => { writeFileSync(join(ROOT, "public/juragan-aset", nama), isi); return `/juragan-aset/${nama}?v=${createHash("sha1").update(isi).digest("hex").slice(0, 8)}`; };
let css = ambil("<style>", "</style>"); let tambahan = "", no = 0;
const jsMentah = (() => { const i = s.indexOf("<script>"), j = s.indexOf("</script>", i), isi = s.slice(i + 8, j); s = s.slice(0, i) + "##" + s.slice(j + 9); return isi; })();
// Gaya sebaris pada kerangka halaman dipindah ke berkas CSS.
s = s.replace(/<(\w+)([^>]*?) style="([^"]+)"/g, (_, t, a, g) => { const k = "g" + ++no; tambahan += `\n.${k}{${g}}`; return / class="/.test(a) ? `<${t}${a.replace(' class="', ` class="${k} `)}` : `<${t} class="${k}"${a}`; });
const desk = "Bangun perusahaanmu dari nol, bawa IPO, rekrut karyawan AI, lalu adu cuan di Bursa Pemain. Gratis, uangnya mainan.";
s = s.replace(/<meta name="claude:search"[^>]*>\n?/, "").replace(/<link rel="stylesheet" href="https:\/\/fonts[^>]*>\n?/, "")
  .replace("@@", () => `<link rel="stylesheet" href="${tulis("game.css", css + tambahan)}">
<meta name="juragan-online" content="${SITE}"><meta name="description" content="${desk}"><link rel="canonical" href="${SITE}/juragan"><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"><link rel="manifest" href="/juragan-aset/juragan.webmanifest"><link rel="apple-touch-icon" href="/juragan-aset/ikon-apple.png"><meta name="theme-color" content="#0b8553">
<meta property="og:type" content="website"><meta property="og:site_name" content="OnivLa"><meta property="og:title" content="Juragan Saham OnivLa"><meta property="og:description" content="${desk}"><meta property="og:url" content="${SITE}/juragan"><meta property="og:image" content="${SITE}/juragan-aset/og-juragan.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">`)
  .replace("##", () => `<script src="${tulis("game.js", jsMentah)}" defer></script>`);
writeFileSync(join(ROOT, "public/juragan.html"), s);
// Berkas kerja tanpa internet: nama simpanannya ikut isi halaman dan gambar, jadi tiap versi baru membersihkan yang lama.
const inti = ["/juragan", ...[...s.matchAll(/(?:href|src)="(\/juragan-aset\/game\.(?:css|js)\?v=\w+)"/g)].map((m) => m[1])];
const gbr = readdirSync(join(ROOT, "public/juragan-aset/gambar")).sort();
const hs = createHash("sha1").update(s); for (const f of gbr) hs.update(f).update(readFileSync(join(ROOT, "public/juragan-aset/gambar", f)));
if (inti.length !== 3) throw Error("berkas inti tidak lengkap");
writeFileSync(join(ROOT, "public/juragan-sw.js"), readFileSync(join(ROOT, "game-src/juragan-sw.js"), "utf8").replace("__VERSI__", hs.digest("hex").slice(0, 8)).replace("__INTI__", JSON.stringify(inti)).replace("__GAMBAR__", JSON.stringify(gbr.map((f) => "/juragan-aset/gambar/" + f))));
console.log("juragan.html dirakit");
