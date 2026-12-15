# Laporan Uji OnivLa 4.0 — Fase 7

Tanggal uji: 15 Desember 2026. Situs: `https://onivla-3-0.alvinoyogi99.workers.dev` (versi `main` a6a3ba6, Fase 6)
dan `wrangler dev` lokal untuk uji yang menulis data. Database produksi **tidak** dipakai untuk uji tulis.

## Daftar periksa brief (bagian 9)

| # | Standar | Hasil | Cara uji |
|---|---|---|---|
| 1 | Periksa seluruh halaman | ✅ 19 halaman (16 dari sitemap + 2 halaman 404 + admin) × HP & desktop | Playwright, Pixel 7 + desktop 1440 |
| 2 | Tidak ada halaman kosong tak disengaja | ✅ Sektor tanpa perusahaan memakai empty state | Pemeriksaan teks & section kosong |
| 3 | Tombol & navigasi | ✅ Menu ☰ HP, header desktop, 32 tautan internal = 200 | Playwright + curl |
| 4 | Pencarian & filter | ✅ Companies (cari, tanpa hasil, chip sektor, filter di URL), Insights (cari, kategori) | Playwright di situs live |
| 5 | CRUD admin | ✅ Tambah, edit, unggulan, draft, ganti nama kategori, hapus — lewat formulir di HP | Playwright di `wrangler dev` |
| 6 | Penyimpanan database | ✅ Setiap perubahan admin terbaca di API & halaman publik; draft → 404 | Playwright + smoke 61/61 |
| 7 | Tampilan Android | ✅ Pixel 7, tanpa geser horizontal | Tangkapan layar + pengukuran |
| 8 | Tampilan desktop | ✅ 1440 px (1 masalah ditemukan & diperbaiki, lihat bawah) | Tangkapan layar + pengukuran |
| 9 | Kecepatan & error | ✅ Tanpa error JS; LCP HP 0,9–1,7 dtk (target < 2,5 dtk) | Lighthouse (HP, 4G simulasi) |
| 10 | Tanpa data palsu | ✅ 3 perusahaan, 3 video, 2 artikel; semua bersumber; kepemilikan dikosongkan bila belum terverifikasi | Tinjauan konten |

## Lighthouse (HP, situs live sebelum perbaikan)

| Halaman | Performa | Aksesibilitas | Best practices | SEO | LCP |
|---|---|---|---|---|---|
| `/` | 98 | 96 | 100 | 100 | 1,5 dtk |
| `/companies` | 100 | 98 | 100 | 100 | 0,9 dtk |
| `/companies/astra-international` | 100 | 100 | 100 | 100 | 1,2 dtk |
| `/originals/indomie-dari-nol-menjadi-mendunia` | 99 | 95 | 100 | 100 | 1,7 dtk |
| `/insights/perjalanan-astra` | 100 | 96 | 100 | 100 | 1,4 dtk |

Setelah perbaikan (diuji lokal): aksesibilitas, best practices, dan SEO = **100** di 6 halaman.

## Masalah yang ditemukan dan diperbaiki

1. **Beranda desktop bisa digeser ke samping 15 px** — pita merah miring (marquee) melebar karena `scale(1.02)`.
   Perbaikan: `main{overflow-x:clip}`.
2. **Logo cadangan semua perusahaan bertuliskan "PT"** (3 huruf pertama nama). Kini memakai inisial nama tanpa
   bentuk badan usaha: PT Astra International Tbk → **AI**, GoTo → **GG**, Indofood CBP → **IC**. Inisial yang diisi
   admin tetap diutamakan. Logo resmi tetap perlu diunggah lewat Admin Studio.
3. **Admin menampilkan "Tidak dapat terhubung ke API" sebelum login** padahal API normal (401 dianggap error jaringan).
4. **Kontras teks merah kecil** (label eyebrow, tautan kategori) 4,16:1 < 4,5:1 (WCAG AA). Kini memakai merah terang
   palet yang sudah ada (`--red-hi` #ff4a58, 5,3–5,8:1). Merah utama brand (#e32636) untuk tombol, logo, dan judul besar tidak berubah.
5. **Urutan judul** di Companies & Insights (h1 → h3): ditambah judul h2 tersembunyi untuk pembaca layar.
6. **Manifesto beranda**: `aria-label` pada `<p>` (tidak diizinkan) dihapus; teks tetap terbaca utuh.

## Batasan uji

- Pemutaran video YouTube sampai berjalan tidak dapat diuji dari lingkungan uji (domain video YouTube diblokir);
  yang diuji: tombol putar memuat pemutar `youtube-nocookie.com` dengan video yang benar.
- Uji di HP Android sungguhan tetap disarankan (uji di sini memakai emulasi Pixel 7).
- Uji tulis (CRUD) dijalankan di database lokal, bukan produksi, agar data asli tidak berubah.

## Perintah uji

```bash
npm test                      # 34 tes
npm run check
npx wrangler deploy --dry-run
BASE=https://onivla-3-0.alvinoyogi99.workers.dev node scripts/smoke.mjs   # tanpa ADMIN_TOKEN = hanya baca
```
