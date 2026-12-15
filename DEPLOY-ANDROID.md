# Deploy OnivLa 3.0 ke Cloudflare Workers dari Android

Ada dua cara. **Cara A** paling andal di ponsel karena wrangler berjalan di server GitHub, bukan di HP.

> Catatan: binari `workerd` (dipakai wrangler untuk `wrangler dev`) tidak dibuat untuk Android. Karena itu
> wrangler sering gagal dipasang atau dijalankan langsung di Termux. Bila memakai Termux, jalankan di dalam
> Ubuntu (`proot-distro`) seperti di Cara B.

---

## Migrasi database 0004 — Company Universe (OnivLa 4.0, Fase 3)

Migrasi ini **hanya menambah** 5 kolom pada tabel `companies` (`ticker`, `sector`, `ownership`, `parent`, `brands`)
dan 3 indeks. Tidak ada data yang diubah atau dihapus. Situs tetap berjalan normal sebelum migrasi dijalankan;
hanya fitur sektor, kode saham, kepemilikan, induk usaha, dan merek yang belum aktif (Admin Studio menampilkan peringatan).

**Dari HP (Dashboard Cloudflare):** Workers & Pages → **D1** → `onivla-db` → tab **Console**.

1. Periksa riwayat migrasi dulu:
   ```sql
   SELECT name FROM d1_migrations ORDER BY id;
   ```
   - Bila muncul `0001_init.sql` s.d. `0003_onivla3.sql` dan **belum ada** `0004_company_universe.sql` → lanjut ke langkah 2, lalu langkah 3.
   - Bila sudah ada `0004_company_universe.sql` → migrasi sudah jalan, berhenti di sini.
   - Bila muncul error `no such table: d1_migrations` → jalankan langkah 2 saja (lewati langkah 3).
2. Jalankan (salin semua sekaligus):
   ```sql
   ALTER TABLE companies ADD COLUMN ticker TEXT DEFAULT '';
   ALTER TABLE companies ADD COLUMN sector TEXT DEFAULT '';
   ALTER TABLE companies ADD COLUMN ownership TEXT DEFAULT '';
   ALTER TABLE companies ADD COLUMN parent TEXT DEFAULT '';
   ALTER TABLE companies ADD COLUMN brands TEXT DEFAULT '';
   CREATE INDEX IF NOT EXISTS idx_companies_status_sector ON companies(status, sector);
   CREATE INDEX IF NOT EXISTS idx_companies_status_ownership ON companies(status, ownership);
   CREATE INDEX IF NOT EXISTS idx_companies_ticker ON companies(ticker);
   ```
   Bila Console hanya menjalankan satu perintah per kali, jalankan baris demi baris.
   Bila muncul `duplicate column name`, kolom itu sudah ada — lanjutkan ke baris berikutnya.
3. Catat migrasi agar `wrangler d1 migrations apply` tidak menjalankannya dua kali:
   ```sql
   INSERT INTO d1_migrations (name) VALUES ('0004_company_universe.sql');
   ```
4. Buka `https://onivla-3-0.alvinoyogi99.workers.dev/api/health` → harus berisi `"schema":4` (bisa perlu ±30 detik).

**Dari Termux/komputer:** `npx wrangler d1 migrations apply onivla-db --remote` (menjalankan langkah 2–3 otomatis).

---

## Migrasi database 0005 — Statistik pengunjung (OnivLa 4.0, Fase 6)

Migrasi ini **hanya membuat satu tabel baru** `page_views` (jumlah kunjungan per halaman per hari, WIB).
Tidak ada tabel lama yang diubah. Tanpa cookie dan tanpa menyimpan IP; bot dan Admin Studio tidak dihitung.
Sebelum dijalankan, situs tetap normal; Ringkasan di Admin Studio menampilkan perintah yang perlu dijalankan.

**Dari HP:** Workers & Pages → **D1** → `onivla-db` → **Console**, jalankan:
```sql
CREATE TABLE IF NOT EXISTS page_views (day TEXT NOT NULL, path TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, path));
```
Lalu (hanya bila tabel `d1_migrations` ada):
```sql
INSERT INTO d1_migrations (name) VALUES ('0005_page_views.sql');
```
Periksa `/api/health` → harus berisi `"stats":true` (bisa perlu ±30 detik).

**Dari Termux/komputer:** `npx wrangler d1 migrations apply onivla-db --remote`.

## Migrasi database 0006 — Tautan TikTok di video

Migrasi ini **hanya menambah satu kolom** `tiktok_url` (default kosong) di tabel `videos`. Data lama tidak diubah.
Sebelum dijalankan, situs tetap normal; hanya kolom "Tautan TikTok" di Admin yang belum bisa disimpan.

**Dari HP:** Workers & Pages → **D1** → `onivla-db` → **Console**, jalankan:
```sql
ALTER TABLE videos ADD COLUMN tiktok_url TEXT NOT NULL DEFAULT '';
```
Lalu (hanya bila tabel `d1_migrations` ada):
```sql
INSERT INTO d1_migrations (name) VALUES ('0006_video_tiktok.sql');
```
Periksa `/api/health` → harus berisi `"tiktok":true` (bisa perlu ±30 detik).
Jangan jalankan `ALTER TABLE` dua kali (galat "duplicate column" berarti kolomnya sudah ada — aman).

---

## Persiapan sekali (keduanya)

1. Akun Cloudflare. **R2 harus diaktifkan dulu** di Dashboard → R2 (Cloudflare bisa meminta data
   penagihan meski Anda tetap di kuota gratis).
2. Buat token admin acak ≥ 24 karakter dan simpan di pengelola kata sandi, misalnya dengan:
   `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`
3. Tentukan `SITE_URL` di `wrangler.toml`:
   - punya domain → `https://domain-anda.com`
   - belum punya → `https://onivla.<subdomain-akun>.workers.dev` (subdomain terlihat di Dashboard → Workers & Pages)
   - lalu jalankan `SITE_URL=<nilai sama> npm run build:pages` agar canonical di halaman statis ikut berubah.

---

## Cara A — GitHub Actions (disarankan untuk Android)

1. **Buat D1 dan R2 lewat Dashboard Cloudflare (browser HP):**
   - Workers & Pages → D1 → *Create database* → nama `onivla-db` → salin **Database ID**.
   - R2 → *Create bucket* → nama `onivla-media`.
2. Edit `wrangler.toml`: ganti `PASTE_YOUR_D1_DATABASE_ID_HERE` dengan Database ID tadi.
3. Unggah folder proyek ke repo GitHub **privat** (aplikasi GitHub / browser "Add file → Upload files",
   atau `git push` dari Termux). Jangan unggah `node_modules/`, `.wrangler/`, `.dev.vars`.
4. Buat API token: Dashboard → My Profile → API Tokens → *Create Token* → template **Edit Cloudflare Workers**,
   tambahkan izin **Account → D1 → Edit** (dan **Workers R2 Storage → Edit** bila ingin mengelola bucket).
5. Di repo GitHub → Settings → Secrets and variables → Actions:
   - Secret `CLOUDFLARE_API_TOKEN` = token dari langkah 4
   - Secret `CLOUDFLARE_ACCOUNT_ID` = Account ID (Dashboard → Workers & Pages, kolom kanan)
   - Secret `ADMIN_TOKEN` = token admin dari Persiapan
   - (opsional) Variable `SMOKE_BASE` = URL Worker, mis. `https://onivla.<subdomain>.workers.dev`
6. Tab **Actions → Deploy OnivLa → Run workflow**. Workflow menjalankan: `npm ci` → `check` + `test` →
   menolak bila `database_id` masih placeholder → migrasi D1 remote → `wrangler deploy` → pasang `ADMIN_TOKEN`
   → uji asap publik (bila `SMOKE_BASE` diisi).
7. Periksa log workflow. Deploy **baru dianggap berhasil** bila semua langkah hijau dan langkah
   "Smoke test publik" lulus (lihat bagian *Verifikasi*).

---

## Cara B — Termux + Ubuntu (proot-distro)

Instal Termux dari F-Droid atau GitHub (bukan Play Store), lalu:

```bash
# --- di Termux ---
pkg update && pkg upgrade -y
pkg install -y proot-distro
termux-setup-storage            # izinkan akses penyimpanan (untuk membaca ZIP di Download)
proot-distro install ubuntu
proot-distro login ubuntu

# --- di dalam Ubuntu ---
apt update && apt install -y curl unzip ca-certificates git
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
node -v                          # harus >= 22.5 (tes memakai node:sqlite)

cd ~ && unzip /sdcard/Download/OnivLa-3.0-FIXED.zip && cd onivla-3.0
npm ci

# Login: pilih salah satu
npx wrangler login               # membuka browser HP; izinkan, lalu kembali ke Termux
# atau: export CLOUDFLARE_API_TOKEN=...   (token dari Cara A langkah 4)
#       export CLOUDFLARE_ACCOUNT_ID=...

npx wrangler d1 create onivla-db
#   → salin database_id ke wrangler.toml (nano wrangler.toml).
#     Bila wrangler menawarkan menambah binding otomatis, pilih "No": binding DB sudah ada.
npx wrangler r2 bucket create onivla-media

# bila SITE_URL diubah:
SITE_URL=https://domain-anda npm run build:pages

npm run db:remote                # migrasi 0001–0003 ke D1 sungguhan
npm run deploy:dry               # validasi konfigurasi tanpa mengunggah
npm run deploy                   # menjalankan check + test, lalu wrangler deploy
npx wrangler secret put ADMIN_TOKEN   # tempel token admin (≥ 24 karakter)
```

Uji lokal sebelum deploy (opsional, di Ubuntu proot pada HP arm64):

```bash
printf 'ADMIN_TOKEN="%s"\n' "token-lokal-minimal-24-karakter-xx" > .dev.vars
npm run db:local
npm run dev                       # http://127.0.0.1:8787
# terminal Termux kedua: proot-distro login ubuntu, cd ~/onivla-3.0, lalu
BASE=http://127.0.0.1:8787 ADMIN_TOKEN=token-lokal-minimal-24-karakter-xx npm run smoke
```

---

## Verifikasi setelah deploy (wajib sebelum menyebut "berhasil")

```bash
BASE=https://onivla.<subdomain>.workers.dev ADMIN_TOKEN=<token-admin> npm run smoke
```

Harus berakhir dengan `… lulus, 0 gagal`. Skrip ini membuat satu perusahaan uji (`smoke-test-…`) dan satu
gambar 1×1 di R2, memeriksa D1/R2/SSR/sitemap/keamanan, lalu **menghapus keduanya lagi**.
Tanpa `ADMIN_TOKEN` hanya pemeriksaan publik (read-only) yang dijalankan.

Periksa juga secara manual:
- `https://<url>/api/health` → `"db":true,"admin_configured":true`
- `https://<url>/admin` → bisa login dengan token admin
- Log error: Dashboard → Workers → onivla-3-0 → Logs, atau `npx wrangler tail`

## Masalah umum
| Gejala | Penyebab / solusi |
|---|---|
| `npm install` gagal di Termux (workerd / platform tidak didukung) | Jalankan di `proot-distro` Ubuntu (Cara B) atau pakai GitHub Actions (Cara A). |
| `wrangler deploy`: database tidak ditemukan | `database_id` masih placeholder atau salah akun. |
| `/api/health` → `admin_configured:false`, admin 503 | `ADMIN_TOKEN` belum dipasang atau < 24 karakter. |
| Unggah media gagal 500 | Bucket `onivla-media` belum dibuat / R2 belum diaktifkan. |
| Canonical/sitemap menunjuk `onivla.com` | Ubah `SITE_URL` di `wrangler.toml` + `npm run build:pages`, lalu deploy ulang. |
| `wrangler login` tidak kembali ke Termux | Gunakan `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` sebagai variabel lingkungan. |

## Laporan mingguan ke WhatsApp (CallMeBot, gratis)

1. Aktifkan CallMeBot di WhatsApp Anda: ikuti petunjuk di halaman resmi CallMeBot (bagian WhatsApp) — simpan nomor bot mereka di kontak, kirim pesan aktivasi, lalu tunggu balasan berisi **apikey**.
2. Cloudflare dashboard → Workers & Pages → **onivla-3-0** → Settings → **Variables and Secrets** → Add:
   - `WA_PHONE` (type **Secret**): nomor Anda dengan kode negara, mis. `+62812…`
   - `WA_APIKEY` (type **Secret**): apikey dari CallMeBot
3. Buka admin → tab **Kantor** → Laporan mingguan → **Kirim pesan uji**.

Laporan dikirim otomatis tiap Senin 08.17 WIB. Nomor dan kunci tidak disimpan di kode/GitHub; secret tetap ada walau situs di-deploy ulang.

## Cadangan database (otomatis)

- Tiap tanggal 1 pukul 09.17 WIB, seluruh isi database D1 disalin ke R2 `_system/backups/db-<tanggal>.json` (pribadi, tidak bisa dibuka publik).
- Admin → Ringkasan → **Cadangan database**: tombol **Buat cadangan sekarang** dan tautan unduh tiap cadangan.
- Cadangan hanya membaca database; tidak ada data yang dihapus atau diubah. Tabel percobaan login tidak ikut dicadangkan.
- Pemulihan tidak otomatis (sengaja, agar data tidak tertimpa). Jika perlu, kirim file cadangan ke pengembang untuk dipulihkan dengan aman. Cloudflare D1 juga menyimpan riwayat 30 hari (Time Travel).

## Google Search Console

1. Buka search.google.com/search-console → **Awalan URL** → isi alamat situs (diakhiri `/`).
2. Pilih metode **File HTML**, salin nama filenya (`google….html`).
3. Admin → Ringkasan → **Google Search Console** → tempel nama file → **Simpan**.
4. Kembali ke Google → **Verifikasi**. Setelah berhasil, menu **Sitemap** → kirim `sitemap.xml`.

## Audio narasi ElevenLabs (otomatis)

1. ElevenLabs → Profile → **API Keys** → buat kunci. Jangan kirim kunci lewat chat/GitHub.
2. Cloudflare → Workers & Pages → worker OnivLa → **Settings → Variables and Secrets → Add → Secret**, nama `ELEVENLABS_API_KEY`, tempel kunci → Deploy/Save.
3. ElevenLabs → **Voices** → pilih suara (cocok untuk Bahasa Indonesia) → **Copy Voice ID**.
4. Admin → Kantor AI → Naskah Shorts / TikTok → **Audio narasi ElevenLabs** → tempel Voice ID → Simpan.
5. Tiap naskah punya tombol **Buat audio narasi**, pemutar, dan **Unduh MP3**. Naskah otomatis Bagong (Senin) langsung dibuatkan audionya.
- Batas huruf per bulan (bawaan 9.000) menjaga kuota paket ElevenLabs. Audio disimpan pribadi di R2 `_system/audio/`.

## Aplikasi OnivLa Studio (admin di layar utama)

1. Buka `/admin` di **Chrome** Android.
2. Ketuk tombol **📲 Pasang aplikasi OnivLa Studio** (kanan bawah), atau menu **⋮ → Tambahkan ke layar utama / Instal aplikasi**.
3. Ikon **OnivLa Studio** muncul di layar utama; terbuka layar penuh tanpa bilah alamat.
- Data admin tidak disimpan di HP (tanpa cache); tetap perlu internet dan login token (sesi 8 jam, atau 30 hari bila "Ingat HP ini" dicentang; ganti ADMIN_TOKEN untuk mengeluarkan semua perangkat).
