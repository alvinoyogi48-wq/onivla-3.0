# Video otomatis OnivLa (render + unggah YouTube)

Alurnya:

1. Bagong menulis naskah, lalu audio narasi ElevenLabs dibuat otomatis.
2. Ada masa tinjau 24 jam. Di admin → Kantor AI → "Video otomatis YouTube" Anda bisa **Tahan** naskah yang tidak mau dijadikan video.
3. Dua kali sehari (mulai 11.07 dan 18.07 WIB, jadi sekitar 11.30 dan 18.30 WIB, sebelum jam ramai siang dan malam), GitHub Actions (workflow **Video OnivLa**) merender 1 video kartun 3D vertikal 1080x1920 per jadwal. Render dibagi ke 4 server sekaligus (±15–20 menit), lalu digabung, diberi subtitle, dan diunggah.
   - Isinya: Alvino sebagai pemandu, plus adegan yang dipilih dari isi naskah: papan nama perusahaan, sejarah, produk, ekspor, layar kode saham, dan penutup.
   - Di dalam gambar tidak ada logo OnivLa maupun logo merek.
4. Petrok mengunggahnya ke YouTube dengan judul, deskripsi (termasuk link profil di website), tag, dan thumbnail otomatis.
   - Unggahan diberi tanda "konten sintetis", karena suara AI dan animasi.
5. Hasilnya tercatat di admin dan di aktivitas kantor. File MP4 juga tersimpan 7 hari sebagai artifact di GitHub Actions.

Kalau naskah punya angka yang belum terverifikasi oleh Tedy, video tidak dibuat sampai Anda menekan **Izinkan dibuat video**.

## Pasang sekali (dari HP bisa)

Kunci **jangan pernah dikirim lewat chat**. Semuanya cukup disimpan di GitHub Secrets.

### 1. Proyek Google Cloud

1. Buka console.cloud.google.com, masuk dengan akun Google pemilik channel YouTube OnivLa.
2. Buat proyek baru, misalnya `onivla-video`.
3. Aktifkan API: menu **APIs & Services → Library**, cari **YouTube Data API v3**, lalu tekan **Enable**.
4. Atur layar izin di **APIs & Services → OAuth consent screen**:
   - Tipe pengguna: **External**.
   - Isi nama aplikasi `OnivLa Video` dan email Anda.
   - Tambahkan email Anda sendiri sebagai **Test user**.
   - Setelah tersimpan, tekan **Publish app** supaya statusnya menjadi "In production". Peringatan "aplikasi belum diverifikasi" tidak apa-apa untuk dipakai sendiri. Kalau tetap di mode "Testing", refresh token kedaluwarsa setelah 7 hari dan unggahan otomatis akan berhenti.
5. Buat kunci di **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Tipe: **Web application**.
   - Pada **Authorized redirect URIs**, tambahkan `https://developers.google.com/oauthplayground`.
   - Simpan **Client ID** dan **Client secret**.

### 2. Refresh token

1. Buka developers.google.com/oauthplayground.
2. Klik ikon gerigi di kanan atas, centang **Use your own OAuth credentials**, lalu isi Client ID dan Client secret.
3. Di kotak kiri, ketik scope `https://www.googleapis.com/auth/youtube.upload`, lalu tekan **Authorize APIs**.
4. Pilih akun channel OnivLa. Kalau muncul "Google hasn't verified this app", pilih Lanjutkan.
5. Tekan **Exchange authorization code for tokens**. Salin **Refresh token**.

### 3. GitHub Secrets

Buka repo di GitHub → **Settings → Secrets and variables → Actions → New repository secret**, lalu isi:

| Nama | Isi |
|---|---|
| `ONIVLA_ADMIN_TOKEN` | token admin OnivLa (sama dengan secret `ADMIN_TOKEN` di Cloudflare) |
| `YT_CLIENT_ID` | Client ID |
| `YT_CLIENT_SECRET` | Client secret |
| `YT_REFRESH_TOKEN` | Refresh token |

Kalau `ADMIN_TOKEN` di Cloudflare diganti, ganti juga `ONIVLA_ADMIN_TOKEN` di sini.

### 4. Nyalakan

1. Buka admin → Kantor AI → **Video otomatis YouTube**, lalu tekan **Nyalakan**.
2. Untuk uji pertama: buka GitHub → **Actions → Video OnivLa → Run workflow**.
   - Isi `job_id` dengan ID naskah (misalnya `n-mxole79w`).
   - Centang **Render saja** kalau ingin melihat hasilnya dulu.
   - MP4-nya muncul di bagian **Artifacts** pada halaman run.

## Batasan dari Google

- **Unggahan terkunci privat.** Proyek API yang belum diaudit Google selalu mengunggah video sebagai **privat**, apa pun pengaturannya. Ubah jadi publik di YouTube Studio, atau ajukan audit lewat formulir "YouTube API Services – Audit and Quota Extension". Setelah lolos audit, pengaturan Privat / Tidak publik / Publik di admin berlaku.
- **Thumbnail buatan sendiri** hanya bisa dipasang kalau channel sudah verifikasi nomor HP (youtube.com/verify). Untuk Shorts, YouTube umumnya tetap menampilkan frame video di feed Shorts.
- **Kuota harian API** gratis cukup untuk beberapa unggahan per hari. Sistem ini hanya mengunggah 1 video per hari.

## Uji lokal (opsional, di komputer)

```bash
cd video && npm install && npx playwright install chromium
ONIVLA_SITE=https://onivla-3-0.alvinoyogi99.workers.dev ONIVLA_ADMIN_TOKEN=... JOB_ID=n-xxxx NO_UPLOAD=1 node run.mjs
```

Butuh `python3` (dengan numpy dan Pillow) serta `ffmpeg`. Hasilnya ada di `video/work/`.

## Lisensi pihak ketiga

- `video/web/lib/three.module.js` (three.js, MIT).
- Pen/toon (claude-animated-shorts, MIT).

Teks lisensinya ada di `video/LICENSES/`.
