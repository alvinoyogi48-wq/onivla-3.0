-- OnivLa 4.0 — Fase 6: statistik dasar Admin Studio.
-- AMAN UNTUK DATA LAMA: hanya membuat tabel baru. Tidak ada UPDATE/DELETE/DROP pada tabel yang ada.
-- Privasi: hanya menyimpan tanggal (WIB), alamat halaman, dan jumlah kunjungan.
-- Tidak ada cookie, IP, atau data pribadi pengunjung yang disimpan.
CREATE TABLE IF NOT EXISTS page_views (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, path)
);
