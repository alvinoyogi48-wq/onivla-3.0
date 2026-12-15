-- OnivLa 4.0 — tombol "Tonton di TikTok" di halaman video.
-- AMAN UNTUK DATA LAMA: hanya menambah satu kolom (default kosong). Tidak ada UPDATE/DELETE/DROP.
ALTER TABLE videos ADD COLUMN tiktok_url TEXT NOT NULL DEFAULT '';
