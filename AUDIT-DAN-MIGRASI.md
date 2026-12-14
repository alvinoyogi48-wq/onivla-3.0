# ONIVLA 3.0 — Laporan audit, konflik, dan rencana migrasi

## 1. Isi kedua ZIP
- **ZIP 1 (OnivLa 2.0 + referensi 3.0):** `platform/` (Worker 213 baris, D1 2 migrasi, 7 halaman/aset statis), `ARAH-DESAIN-ONIVLA-3.0.md`, `onivla-hero.png` (key art Alvino), salinan template `design-reference/`.
- **ZIP 2 (21st.dev "Overstory Studio Landing"):** React + TypeScript + Tailwind + GSAP, 2.881 baris, MIT. **Identik byte-per-byte** dengan `design-reference/` di ZIP 1 (diverifikasi `diff -r`), jadi tidak ada konflik antar-ZIP.

## 2. Konflik dan temuan
| # | Temuan | Dampak | Tindakan di 3.0 |
|---|---|---|---|
| 1 | Template berupa React/Tailwind/GSAP, tema hutan; platform berupa HTML statis + Worker tanpa build | Memasang mentah = rombak total, bundle berat di Android | Hanya **pola** diambil (reveal saat scroll, teks manifesto menyala per kata, track horizontal, hero berlapis parallax) dan ditulis ulang vanilla JS. Tanpa GSAP/React. Lisensi MIT dipertahankan (`THIRD_PARTY_NOTICES.md`). |
| 2 | `not_found_handling = "single-page-application"` | Membuka `/api/...` atau `/sitemap.xml` di browser (navigasi) menyajikan `index.html`, bukan Worker | Diganti `404-page` + `run_worker_first` untuk rute dinamis. |
| 3 | Sitemap dinamis di Worker **tidak pernah terpanggil**; `public/sitemap.xml` statis hanya memuat `/` | SEO: profil perusahaan tak terindeks via sitemap | Sitemap & robots dibuat dinamis di Worker memakai `SITE_URL`; berkas statis dihapus. |
| 4 | Semua konten langsung `published`; tidak ada draft | Fakta belum diverifikasi bisa langsung tayang | Status `draft/published/archived`, default **draft**, `PATCH` status, aturan terbit (perusahaan & artikel wajib ≥1 sumber https; video wajib URL). |
| 5 | Token admin di `sessionStorage` + dikirim sebagai Bearer dari JS | Dapat dicuri bila ada XSS | Login → cookie sesi **HttpOnly, SameSite=Strict, Secure, `__Host-`**, HMAC-bertanda-tangan, 8 jam; cek Origin untuk CSRF. Bearer tetap didukung untuk skrip/API. |
| 6 | Tidak ada pembatasan percobaan token | Brute-force | Tabel `auth_attempts`: 8 gagal/15 menit/IP → 429 (juga memblokir token benar selama jendela). Token < 24 karakter ditolak (503). Perbandingan token tanpa bocor panjang. |
| 7 | Tanpa header keamanan | Clickjacking, XSS, sniffing | CSP ketat (`script-src 'self'`, tanpa inline), `nosniff`, `frame-ancestors 'none'`, Referrer/Permissions-Policy lewat `_headers` **dan** Worker (tes memastikan identik). |
| 8 | Upload hanya percaya `file.type` klien; `formData()` menampung 100 MB di memori Worker (batas 128 MB) | Berkas menyamar, risiko crash/OOM | Verifikasi **magic bytes**, SVG/HTML ditolak, cek `Content-Length` sebelum parse, batas video 25 MB (video panjang → YouTube), gambar 8 MB. |
| 9 | `/media/:key` hanya `includes("..")`, tanpa Range | Video tak bisa di-seek di Android/Safari; key longgar | Regex key ketat (uuid), dukungan **Range 206/416**, ETag/304, `immutable`, `nosniff`. |
| 10 | `INSERT` duplikat → 500; `LIKE` dengan `%`/`_` tak di-escape | Error tak jelas; pencarian menyesatkan | 409 untuk ID ganda; `ESCAPE` pada LIKE. |
| 11 | Tidak ada daftar/hapus media | Admin tak bisa mengelola gambar | `GET/DELETE /api/admin/media`, hapus ditolak (409) bila masih dipakai. |
| 12 | Kartu perusahaan tanpa halaman SEO (`company.html?id=`, konten dirender JS) | Mesin pencari tak melihat isi | `/companies/:id` & `/insights/:id` dirender server (title, canonical, OG, JSON-LD, breadcrumb); `company.html?id=` → 301. |
| 13 | Font Google + `@import` | Permintaan eksternal, lambat di Android | Font sistem, tanpa unduhan font. |
| 14 | `onivla-hero.png` memuat **logo pihak ketiga** (Indomie, gojek, BCA, Telkomsel, IDX) | Risiko hak merek/hak cipta | **Tidak dipakai di situs.** Hanya potongan Alvino (tanpa logo perusahaan) yang dipublikasikan; berkas asli disimpan di `design-source/`. |
| 15 | Tabel `subscribers` tanpa endpoint | Fitur belum aktif | Dibiarkan tak terpakai; tidak ada newsletter/form di UI (sesuai arahan). |
| 16 | `compatibility_date` 2026-12-14 | Bisa ditolak wrangler lama | Diset `2025-11-01`. |

Struktur API lama **dipertahankan** (`/api/companies`, `/videos`, `/insights`, `/api/admin/*`, `/media/*`, `/api/health`). Perubahan yang tidak kompatibel-mundur: (a) `POST` kini default `draft` (sebelumnya langsung terbit); (b) daftar `/api/insights` memotong `body` 600 karakter (isi penuh di `/api/insights/:id`); (c) URL harus **https**; (d) batas video 25 MB.

## 3. Rencana migrasi (sudah dikerjakan di kode)
1. Pertahankan Worker + D1 + R2; tambahkan `0003_onivla3.sql` (hanya `ADD COLUMN`/tabel baru → data 2.0 aman).
2. Pisahkan Worker ke modul (`src/auth,content,media,seo,security,util`).
3. Bangun ulang frontend statis (`site-src/` → `public/` via `npm run build:pages`): Home, Companies, Originals, Insights, detail SSR, Admin Studio.
4. Hero: kota voxel isometrik bergaya Roblox di Canvas 2D (lapisan statis + kendaraan/beacon animasi, jeda saat tak terlihat, statis bila `prefers-reduced-motion`, mode ringan di Android).
5. Seed **draft** 10 perusahaan prioritas dengan sumber (lihat `seeds/CATATAN-VERIFIKASI.md`).
6. Tes + pemeriksa statis + verifikasi browser (Pixel 7 & desktop).

## 4. Hasil pemeriksaan (14 Des 2026)
- `npm test`: **14/14 lulus** — dijalankan terhadap D1 SQLite asli (migrasi 0001–0003 benar-benar dieksekusi) dan R2/Assets tiruan.
- `npm run check`: sintaks JS, tanpa inline style/script/handler, aset ada, JSON-LD valid → OK.
- Browser (Chromium, emulasi Pixel 7 + desktop 1440): tidak ada error JS maupun pelanggaran CSP; alur admin login → draft → ditolak tanpa sumber → terbit terbukti.

## 5. Yang BELUM terbukti (jujur)
- **Belum di-deploy** dan belum dijalankan di `wrangler dev`/Cloudflare sungguhan (sandbox tanpa jaringan/akun; wrangler tidak terpasang). D1/R2/Assets disimulasikan. Jalankan `npx wrangler deploy --dry-run` lalu `wrangler dev` dulu — terutama `run_worker_first` array (butuh wrangler 4 terbaru) dan perilaku `html_handling`.
- Performa Android hanya diperiksa lewat emulasi; ukur di perangkat nyata (Lighthouse/PageSpeed) setelah deploy.
- Pemutar YouTube dan thumbnail tidak dapat diuji (host diblokir sandbox).
- Fakta seed bersumber Wikipedia pada beberapa perusahaan dan **harus diverifikasi** sebelum terbit.
- Alvino memakai potongan key art kiriman Anda (gambar 2D). Model 3D/Roblox asli Alvino belum ada; hero 3D adalah kota voxel orisinal.
