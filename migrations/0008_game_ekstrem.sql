-- OnivLa — game Juragan Saham: papan peringkat mode Ekstrem.
-- AMAN UNTUK DATA LAMA: hanya membuat satu tabel baru berawalan game_. Tidak ada UPDATE/DELETE/DROP pada tabel yang ada.
-- Privasi: hanya menyimpan id pemain, jumlah hari bertahan, dan waktunya.
CREATE TABLE IF NOT EXISTS game_ekstrem (
  id TEXT PRIMARY KEY, pemain TEXT NOT NULL, hari INTEGER NOT NULL, tamat INTEGER NOT NULL DEFAULT 0,
  minggu TEXT NOT NULL, waktu INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS game_ekstrem_minggu ON game_ekstrem (minggu, hari);
CREATE INDEX IF NOT EXISTS game_ekstrem_pemain ON game_ekstrem (pemain, hari);
