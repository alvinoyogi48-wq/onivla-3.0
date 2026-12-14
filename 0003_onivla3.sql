-- OnivLa 3.0: sumber referensi, unggulan, artikel panjang, rate-limit login admin.
-- Hanya menambah kolom/tabel baru; data dan API lama tetap valid.

ALTER TABLE companies ADD COLUMN headquarters TEXT DEFAULT '';
ALTER TABLE companies ADD COLUMN business_model TEXT DEFAULT '';
ALTER TABLE companies ADD COLUMN sources TEXT DEFAULT '';          -- JSON: [{"title":"...","url":"https://..."}]
ALTER TABLE companies ADD COLUMN featured INTEGER NOT NULL DEFAULT 0;

ALTER TABLE videos ADD COLUMN category TEXT DEFAULT '';
ALTER TABLE videos ADD COLUMN featured INTEGER NOT NULL DEFAULT 0;

ALTER TABLE insights ADD COLUMN summary TEXT DEFAULT '';
ALTER TABLE insights ADD COLUMN company TEXT DEFAULT '';
ALTER TABLE insights ADD COLUMN cover_url TEXT DEFAULT '';
ALTER TABLE insights ADD COLUMN sources TEXT DEFAULT '';           -- JSON, sama seperti companies
ALTER TABLE insights ADD COLUMN updated_at TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS auth_attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_companies_featured ON companies(status, featured);
