# Deploy ONIVLA 3.0 ke Cloudflare Workers dari Android

Ada dua cara. **Cara A** paling andal di ponsel karena wrangler berjalan di server GitHub, bukan di HP.

> Catatan: binari `workerd` (dipakai wrangler untuk `wrangler dev`) tidak dibuat untuk Android. Karena itu
> wrangler sering gagal dipasang atau dijalankan langsung di Termux. Bila memakai Termux, jalankan di dalam
> Ubuntu (`proot-distro`) seperti di Cara B.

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
6. Tab **Actions → Deploy ONIVLA → Run workflow**. Workflow menjalankan: `npm ci` → `check` + `test` →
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

cd ~ && unzip /sdcard/Download/ONIVLA-3.0-FIXED.zip && cd onivla-3.0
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
