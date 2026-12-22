# Video otomatis OnivLa (render + unggah YouTube)

Alurnya:

1. Bagong menulis naskah, lalu audio narasi ElevenLabs dibuat otomatis.
2. Ada masa tinjau 24 jam. Di admin → Kantor AI → "Video otomatis YouTube" Anda bisa **Tahan** naskah yang tidak mau dijadikan video.
3. Dua kali sehari (11.17 dan 18.17 WIB, jadi sekitar 11.40 dan 18.40 WIB, sebelum jam ramai siang dan malam), cron Cloudflare memicu GitHub Actions (workflow **Video OnivLa**). Jadwal GitHub sendiri (12.37 dan 19.37 WIB) hanya cadangan dan tidak jalan bila Cloudflare sudah memicu render dalam 3 jam terakhir. Workflow merender 1 video kartun 3D vertikal 1080x1920 per jadwal. Render dibagi ke 4 server sekaligus (±15–20 menit), lalu digabung, diberi subtitle, dan diunggah.
   - Isinya: Alvino sebagai pemandu, plus adegan yang dipilih dari isi naskah: papan nama perusahaan, sejarah, produk, ekspor, layar kode saham, dan penutup.
   - Adegan menyesuaikan kategori perusahaan: rak warung dan makan bersama di teras hanya untuk makanan, minuman, dan ritel; perusahaan tambang dan energi mendapat lokasi tambang (truk, ekskavator, tumpukan batu bara); bank mendapat aula kantor cabang (loket, nomor antrean, ATM); teknologi mendapat jalan kota (motor ojek, kurir paket, papan layar ponsel dengan ikon polos); semua selain makanan ditutup di depan papan nama.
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

### 4. Pemicu render dari Cloudflare (token GitHub)

Jadwal bawaan GitHub sering terlambat, dan GitHub mematikannya otomatis bila repo publik 60 hari tanpa aktivitas. Karena itu Cloudflare yang memicu render.

1. Di GitHub: foto profil → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Isi nama `onivla-pemicu-render`, masa berlaku sepanjang mungkin (atau "No expiration" bila tersedia).
3. **Repository access → Only select repositories** → pilih `onivla-3.0` saja.
4. **Permissions → Repository permissions → Actions → Read and write**. Izin lain biarkan "No access".
5. Tekan **Generate token**, salin tokennya (hanya muncul sekali). Jangan kirim lewat chat.
6. Di Cloudflare: **Workers & Pages → onivla-3-0 → Settings → Variables and Secrets → Add** → tipe **Secret**, nama `GITHUB_TOKEN`, tempel tokennya, **Deploy**. Wajib tipe Secret, karena tipe Text terhapus saat deploy.
7. Cek di admin → Kantor AI → **Video otomatis YouTube**: baris **Pemicu render** berubah menjadi "✓ aktif". Tombol **Render sekarang** memicu render bila ada naskah siap.

Bila token kedaluwarsa, baris itu menampilkan galat dari GitHub; buat token baru dengan langkah yang sama.

### 5. Nyalakan

1. Buka admin → Kantor AI → **Video otomatis YouTube**, lalu tekan **Nyalakan**.
2. Untuk uji pertama: buka GitHub → **Actions → Video OnivLa → Run workflow**.
   - Isi `job_id` dengan ID naskah (misalnya `n-mxole79w`).
   - Centang **Render saja** kalau ingin melihat hasilnya dulu.
   - MP4-nya muncul di bagian **Artifacts** pada halaman run.

## Tinjau dulu sebelum diunggah (pratinjau)

Bawaan sejak 4.0.37: video yang selesai dirender **tidak langsung diunggah**. GitHub menyimpan MP4 dan thumbnail
ke penyimpanan privat OnivLa (R2 `_system/preview/`), lalu naskah berstatus **menunggu tinjauan** di
admin → Kantor AI → Video otomatis YouTube. Di sana video bisa ditonton dan diunduh.

- **Setujui & unggah**: Worker menjalankan workflow `video.yml` dengan `publish: true`. Job `terbitkan` mengunduh
  file yang sama, lalu mengunggahnya ke YouTube (dan Facebook bila aktif) tanpa render ulang (sekitar 2–5 menit).
  Butuh secret `GITHUB_TOKEN` di Cloudflare. Bila unggah gagal, video kembali menunggu tinjauan dengan pesan galat.
- **Tolak**: file pratinjau dihapus dan naskah ditahan. Edit naskah, lalu tekan Lepas tahan untuk dirender ulang.
- **Render ulang**: file pratinjau dihapus dan naskah kembali ke antrean render.
- Setelan **Tinjau dulu sebelum diunggah** bisa dimatikan; video lalu langsung diunggah setelah dirender seperti dulu.

### Memasukkan video jadi

Video yang dibuat di luar mesin otomatis: admin → tab **Video** → **+ Masukkan video jadi**. Pilih file MP4 (maks. 95 MB), isi judul, deskripsi,
dan tag. Video tampil di **Menunggu tinjauan** dan baru diunggah setelah **Setujui & unggah**, dengan teks persis seperti yang ditulis.
Video jadi tidak pernah dirender ulang; pilihannya hanya disetujui atau dibuang. Caption TikTok tetap disalin manual.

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

## Fitur FYP (4.0.40)

- **Detik pertama**: judul pembuka sudah penuh di frame 0 dan "meletup" (tanpa fade), plus hentakan suara di detik 0.
- **Pembuka bervariasi**: ruang server (kalimat tentang digital/aplikasi/teknologi), atap gedung malam, lobi, atau jalan.
- **Naskah 25-30 detik** (55-65 kata) dengan pancingan (open loop) yang dijawab di akhir, dan penutup berupa pertanyaan pilihan.
- **Kartu pertanyaan** 3 detik terakhir video (dari caption yang berupa pertanyaan) + "Tulis jawabanmu di komentar".
- **Format seri**: "Kisah Perusahaan Indonesia #N" kecil di pembuka, di deskripsi YouTube, dan caption TikTok. Nama seri diatur di
  admin → Video → Pengaturan → Format seri (kosongkan untuk mematikan).
- **Judul diawali merek**, tagar topik (nama, kode saham, kategori, merek).
- **Caption TikTok siap salin** + komentar untuk disematkan di panel "Menunggu tinjauan".

## Cek gerak gaya tenang (4.0.41)

Pratinjau admin memakai `video/tools/cek/tenang.py` (patokan gaya OnivLa yang tenang):
- **Kamera halus**: tanpa goyangan bolak-balik, tanpa zoom mendadak (> 0,9 %/frame), kamera tidak diam total > 20 frame,
  dan tiap adegan satu gerakan utuh (puncak kedua dihitung bila lembahnya turun ≥ 15 %, kecepatan dihaluskan 0,5 detik).
- **Gerak gambar**: tidak ada 2 detik berturut-turut dengan gambar hampir mati (< 1,6), 3 detik pertama rata-rata ≥ 2,0.

Patokan Shorts cepat (`still_frame.py`, `smooth_camera.py`) tetap dijalankan dan dicatat di log GitHub sebagai info.
Kamera: satu gerakan utuh per adegan mengikuti jarak lintasan, tanpa sentakan zoom di kata kunci, tanpa goyang tangan,
plus ayunan melingkar halus mengelilingi subjek.

## Skor FYP 1-100 (4.0.42)

Tiap naskah (tab Kantor) dan video yang belum tayang (tab Video) punya skor kelayakan FYP (`src/fyp.js`):
Hook 3 detik pertama 20 · Durasi 15 · Pancingan sampai akhir 10 · Penutup menyambung ke awal 5 · Ajakan komentar 10 ·
Judul mudah dicari 10 · Topik dekat penonton 10 · Mutu gambar 20 (dari cek video; sebelum dirender skornya perkiraan dari 80).
Angka belum terverifikasi −10. ≥80 Siap FYP, 60-79 Cukup, <60 Perlu diperbaiki; tiap bagian yang kurang diberi saran.
Ini panduan, bukan jaminan: FYP ditentukan perilaku penonton setelah video tayang.

## Adegan khusus per perusahaan

Bila ada folder `video/episode/<id perusahaan>/`, mesin memakai adegan khusus itu, bukan adegan bawaan. Syaratnya, semua frasa di `episode.json`
diucapkan di narasi. Bila naskahnya berbeda, video tetap jadi dengan adegan bawaan. Log tahap "Ambil naskah, audio, susun adegan" menyebutkan yang dipakai.
