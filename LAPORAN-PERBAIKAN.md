# Laporan Audit & Perbaikan — ONIVLA 3.0 (14 Des 2026)

## Status jujur
| Pemeriksaan | Hasil |
|---|---|
| `npm test` (D1 SQLite asli, R2/Assets tiruan) | **16/16 lulus** (14 lama + 2 baru; keduanya **gagal** pada kode lama, jadi bugnya memang ada) |
| `npm run check` (sintaks, CSP, aset, JSON-LD) | OK |
| `wrangler deploy --dry-run` (wrangler 4.173.1) | **Lulus**: konfigurasi valid, binding DB/MEDIA/ASSETS/SITE_URL terbaca, 25 aset |
| Migrasi D1 lokal (`d1 migrations apply --local`) | 0001–0003 **lulus** |
| Seed draft (`d1 execute --local --file=…`) | 10 perintah lulus, semua berstatus `draft` |
| `wrangler dev` (runtime **workerd** asli + D1/R2 lokal) + `npm run smoke` | **36/36 lulus** setelah perbaikan (sebelumnya 35/36) |
| Browser Chromium, emulasi Pixel 7 | Tidak ada error JS atau pelanggaran CSP; login admin benar/salah bekerja |
| **Deploy ke akun Cloudflare sungguhan** | **BELUM.** Lingkungan ini tidak punya akun/kredensial Cloudflare. Gunakan `npm run smoke` setelah deploy untuk membuktikannya. |

## Struktur proyek (tidak dibangun ulang)
`worker.js` (router) · `src/` (auth, content, media, seo, security, util) · `public/` (aset statis + `_headers` + `_tpl/`) ·
`site-src/` → `public/` lewat `npm run build:pages` · `migrations/` (D1) · `seeds/` (draft) · `test/` · `scripts/`.
Arsitektur Workers + Static Assets + D1 + R2 sudah tepat; perbaikan bersifat bedah.

## Masalah yang ditemukan & diperbaiki
| # | Masalah | Bukti | Perbaikan |
|---|---|---|---|
| 1 | **Admin Studio tanpa `noindex`/`no-store` di URL sebenarnya.** Workers Assets (`html_handling`) mengalihkan `/admin.html` → `/admin`, tetapi aturan `_headers` hanya untuk `/admin.html`. | `wrangler dev`: `/admin.html` → 307 `/admin`; `/admin` tanpa `X-Robots-Tag`, `Cache-Control: public, max-age=0` | `_headers` menambah aturan `/admin`; tautan navigasi ke `/admin`; `robots.txt` `Disallow: /admin` (mencakup `/admin.html`). |
| 2 | **`Cache-Control` admin bertabrakan**: `/assets/admin.js` mendapat `public, max-age=86400, no-store` (aturan `/assets/*` dan khusus tergabung). | header nyata dari `wrangler dev` | `! Cache-Control` melepas header bawaan → kini `no-store` saja (terverifikasi). |
| 3 | **Foto HEIC/HEIF (umum dari kamera ponsel) disimpan sebagai video `.mp4`**: deteksi magic bytes menganggap semua `ftyp` selain avif/qt sebagai MP4. | tes baru gagal pada kode lama | Brand `heic/heix/hevc/mif1/msf1…` ditolak (415). |
| 4 | **Data lama OnivLa 2.0 bisa membuat `/api/insights` dan halaman artikel error 500**: kolom `insights.source` di 2.0 tidak divalidasi sebagai URL; `new URL(...)` melempar exception untuk seluruh daftar. | tes baru gagal pada kode lama | `hostOf()` aman; sumber non-URL diabaikan (`util.js`, `content.js`, `seo.js`). |
| 5 | Unggah R2 memakai `file.stream()`: binding R2 produksi mewajibkan stream dengan panjang diketahui. Miniflare lokal lebih longgar, jadi tidak bisa dibuktikan di sini. | analisis kode (pencegahan) | `MEDIA.put(key, file)`: Blob, panjang selalu diketahui. |
| 6 | `serveMedia`: crash bila objek terhapus di antara `head()` dan `get()`; `If-None-Match` lemah (`W/"…"`) atau berisi daftar tidak menghasilkan 304. | analisis + tes baru | Penanganan `null` → 404; pencocokan ETag lemah/daftar. |
| 7 | Admin: token salah menampilkan "Sesi berakhir. Masuk kembali." alih-alih "Token tidak valid". | Playwright | `admin.js` tidak memperlakukan 401 dari login sebagai sesi kedaluwarsa. |
| 8 | `wrangler` `^4.0.0` terlalu longgar: `run_worker_first` berbentuk array butuh wrangler 4 terbaru; tidak ada lockfile. | — | `^4.173.1` + `package-lock.json` (versi yang diuji). |

## Konfigurasi deploy
- **`wrangler.toml`**: `workers_dev = true`, `[observability] enabled = true` (log di Dashboard / `wrangler tail`), komentar jelas untuk `database_id` dan `SITE_URL`, `.dev.vars` untuk dev lokal. D1 (`DB`, migrasi `migrations/`) dan R2 (`MEDIA`) sudah benar dan terverifikasi lewat `--dry-run` dan `wrangler dev`.
- **`package.json`**: `predeploy` (check + test otomatis sebelum `npm run deploy`), `deploy:dry`, `smoke`, `engines.node >= 22.5`.
- **`.github/workflows/deploy.yml`** (baru): deploy dari GitHub (cocok untuk Android), menolak placeholder `database_id`, migrasi remote, deploy, pasang `ADMIN_TOKEN`, uji asap.
- **`scripts/smoke.mjs`** (baru): uji asap terhadap Worker yang berjalan (lokal atau produksi), membersihkan data ujinya sendiri.

## File yang diubah
| File | Perubahan |
|---|---|
| `wrangler.toml` | workers_dev, observability, komentar deploy |
| `package.json`, `package-lock.json` (baru) | versi wrangler, skrip `predeploy`/`deploy:dry`/`smoke`, engines |
| `public/_headers` | aturan `/admin`, `! Cache-Control` untuk aset admin |
| `src/media.js` | HEIC ditolak, `put(file)`, ETag lemah, null-safe |
| `src/util.js` | `hostOf()`, `readSources` membuang URL tidak valid |
| `src/content.js` | `allSources`/`mapInsight` aman untuk data lama |
| `src/seo.js` | hostname aman, robots `Disallow: /admin` |
| `site-src/layout.html` → `public/*.html`, `public/_tpl/*.tpl` (dibangun ulang via `build:pages`) | tautan Admin → `/admin` (satu-satunya perubahan) |
| `public/assets/admin.js` | pesan login salah, teks Cloudflare Access |
| `test/api.test.mjs` | 2 tes baru, asersi robots disesuaikan |
| `scripts/smoke.mjs` (baru) | uji asap |
| `.github/workflows/deploy.yml` (baru) | CI deploy |
| `DEPLOY-ANDROID.md` (baru), `README-ID.md`, `docs/AUDIT-DAN-MIGRASI.md`, `LAPORAN-PERBAIKAN.md` (baru) | dokumentasi |

## Catatan, belum diubah (perlu keputusan Anda)
- `SITE_URL = "https://onivla.com"`: bila domain itu belum milik Anda, ganti (lihat `DEPLOY-ANDROID.md`), kalau tidak canonical dan sitemap menunjuk domain yang salah.
- `migrations/0001_init.sql` diawali `PRAGMA foreign_keys = ON;`. Diterima D1 lokal. Tidak saya ubah karena migrasi ini mungkin sudah diterapkan di D1 produksi OnivLa 2.0, dan skemanya tidak memakai foreign key.
- Insight lama 2.0 yang `source`-nya bukan URL kini tampil tanpa sumber itu. Saat diedit di Admin Studio, kosongkan/perbaiki kolom "URL sumber utama" agar bisa disimpan.
- Fakta seed (sebagian bersumber Wikipedia) tetap **draft** dan wajib diverifikasi sebelum terbit.
- Lapisan tambahan yang disarankan: Cloudflare Access untuk `/admin*` dan `/api/admin/*`.

## Perintah yang harus dijalankan
Lihat `DEPLOY-ANDROID.md` (Cara A: GitHub Actions; Cara B: Termux + Ubuntu). Urutan inti:
```bash
npm ci
npx wrangler d1 create onivla-db          # salin database_id ke wrangler.toml
npx wrangler r2 bucket create onivla-media
npm run db:remote
npm run deploy                            # check + test otomatis, lalu deploy
npx wrangler secret put ADMIN_TOKEN       # ≥ 24 karakter
BASE=https://onivla.<subdomain>.workers.dev ADMIN_TOKEN=<token> npm run smoke   # harus "0 gagal"
```
