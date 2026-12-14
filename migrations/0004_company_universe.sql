-- OnivLa 4.0 — Fase 3: Company Universe.
-- AMAN UNTUK DATA LAMA: hanya menambah kolom (nilai awal kosong) dan indeks. Tidak ada UPDATE/DELETE/DROP.
-- Kolom lama `category` (industri, teks bebas) tetap dipakai apa adanya.

-- Kode saham di Bursa Efek Indonesia (mis. BBCA). Kosong = tidak tercatat (bukan Tbk).
ALTER TABLE companies ADD COLUMN ticker TEXT DEFAULT '';
-- Sektor baku IDX-IC (slug, lihat src/sectors.js), mis. 'keuangan'.
ALTER TABLE companies ADD COLUMN sector TEXT DEFAULT '';
-- Kepemilikan: 'bumn' | 'bumd' | 'swasta' | 'asing' | '' (belum diisi).
ALTER TABLE companies ADD COLUMN ownership TEXT DEFAULT '';
-- Induk usaha: ID profil OnivLa atau nama perusahaan induk.
ALTER TABLE companies ADD COLUMN parent TEXT DEFAULT '';
-- Merek/produk milik perusahaan, dipisah koma atau baris baru (mis. "Indomie, Chitato").
ALTER TABLE companies ADD COLUMN brands TEXT DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_companies_status_sector ON companies(status, sector);
CREATE INDEX IF NOT EXISTS idx_companies_status_ownership ON companies(status, ownership);
CREATE INDEX IF NOT EXISTS idx_companies_ticker ON companies(ticker);
