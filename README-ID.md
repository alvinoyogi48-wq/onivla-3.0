# ONIVLA — THE BUSINESS UNIVERSE (3.0)

Roblox 3D sinematik · hitam `#101010` · merah `#E32636` · putih · Alvino sebagai host. Cloudflare Workers + D1 + R2.

> **Status:** paket siap dipersiapkan untuk deployment. **Belum di-deploy** dan belum diuji di Cloudflare sungguhan. Lihat `docs/AUDIT-DAN-MIGRASI.md`.

## Halaman
`/` Home · `/companies` (+ `/companies/:id`) · `/originals` · `/insights` (+ `/insights/:id`) · `/admin.html` (Admin Studio, noindex)

## Deploy (urut)
1. `npm install`
2. `npx wrangler d1 create onivla-db` → salin `database_id` ke `wrangler.toml`.
3. `npx wrangler r2 bucket create onivla-media`
4. Ubah `SITE_URL` di `wrangler.toml` bila domain bukan `onivla.com`, lalu `SITE_URL=https://domain-anda npm run build:pages` (mengisi canonical statis).
5. `npm run db:remote` (migrasi 0001–0003).
6. `npx wrangler secret put ADMIN_TOKEN` — string acak **≥ 24 karakter**.
7. `npx wrangler deploy --dry-run`, lalu `npx wrangler deploy`.
8. Cek `/api/health` (`db:true`, `admin_configured:true`), `/sitemap.xml`, `/robots.txt`.
9. (Opsional) Muat draft perusahaan: `npx wrangler d1 execute onivla-db --remote --file=seeds/priority-companies-draft.sql`, lalu **verifikasi** (lihat `seeds/CATATAN-VERIFIKASI.md`) dan terbitkan lewat Admin Studio.
10. Pasang Cloudflare Access untuk `/admin.html` dan `/api/admin/*` sebagai lapisan tambahan.

## Alur konten
Admin Studio → simpan **Draft** → periksa fakta → **Terbitkan**. Perusahaan dan artikel wajib ≥ 1 sumber https; video wajib URL. Tidak ada data dummy di backend; situs menampilkan keadaan kosong yang jujur bila belum ada konten terbit.

## Media
Gambar ≤ 8 MB (JPEG/PNG/WebP/AVIF). Video langsung ≤ 25 MB (MP4/WebM/MOV); video panjang gunakan YouTube (diputar via `youtube-nocookie`, dimuat hanya saat diklik).

## Pengembangan
- `npm run build:pages` — rakit `site-src/` → `public/`
- `npm test` — 14 tes backend (D1 SQLite asli)
- `npm run check` — pemeriksa statis (CSP, tautan aset, JSON-LD)
- `npm run preview -- --fixtures` — pratinjau lokal tanpa akun Cloudflare dengan **data uji berlabel [UJI]** (jangan dipakai produksi)
- `npm run dev` — `wrangler dev` (butuh `database_id`; jalankan `npm run db:local` dulu)

## Keamanan singkat
Cookie sesi HttpOnly/SameSite=Strict/`__Host-`, 8 jam; Bearer `ADMIN_TOKEN` tetap didukung; 8 percobaan gagal → blok 15 menit per IP; CSP ketat; upload diverifikasi magic bytes; media dilayani dengan `nosniff`.

## Aset visual
Hero kota voxel dirender kode (`public/assets/city.js`). Foto Alvino adalah potongan key art kiriman pemilik. Key art asli (memuat logo pihak ketiga) ada di `design-source/` dan **tidak dipublikasikan**. Jangan menambahkan logo/karakter perusahaan tanpa izin.

## Lisensi pihak ketiga
Lihat `THIRD_PARTY_NOTICES.md`.
