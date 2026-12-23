-- OnivLa — game Juragan Saham: Bursa Pemain dan papan skor mingguan.
-- AMAN UNTUK DATA LAMA: hanya membuat tabel baru berawalan game_. Tidak ada UPDATE/DELETE/DROP pada tabel yang ada.
-- Privasi: tanpa email atau nomor HP. Alamat IP tidak disimpan, hanya sidik satu arah yang berganti tiap minggu (pembatas akun ganda).
CREATE TABLE IF NOT EXISTS game_pemain (
  id TEXT PRIMARY KEY, nama TEXT NOT NULL, nama_kunci TEXT NOT NULL UNIQUE, kunci_hash TEXT NOT NULL,
  jaringan TEXT NOT NULL DEFAULT '', minggu TEXT NOT NULL, aktif TEXT NOT NULL, sembunyi INTEGER NOT NULL DEFAULT 0, dibuat INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS game_pemain_jaringan ON game_pemain (minggu, jaringan);
CREATE TABLE IF NOT EXISTS game_usaha (
  id TEXT PRIMARY KEY, pemain TEXT NOT NULL UNIQUE, nama TEXT NOT NULL, kode TEXT NOT NULL UNIQUE, sektor INTEGER NOT NULL,
  sembunyi INTEGER NOT NULL DEFAULT 0, dibuat INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS game_minggu (minggu TEXT PRIMARY KEY, tik INTEGER NOT NULL, faktor TEXT NOT NULL, jejak TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS game_pasar (
  minggu TEXT NOT NULL, usaha TEXT NOT NULL, uang REAL NOT NULL, saham REAL NOT NULL, ver INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (minggu, usaha)
);
CREATE TABLE IF NOT EXISTS game_dompet (
  minggu TEXT NOT NULL, pemain TEXT NOT NULL, uang REAL NOT NULL, ver INTEGER NOT NULL DEFAULT 0,
  transaksi INTEGER NOT NULL DEFAULT 0, terakhir INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (minggu, pemain)
);
CREATE TABLE IF NOT EXISTS game_milik (
  minggu TEXT NOT NULL, pemain TEXT NOT NULL, usaha TEXT NOT NULL, lembar INTEGER NOT NULL, modal REAL NOT NULL,
  PRIMARY KEY (minggu, pemain, usaha)
);
CREATE TABLE IF NOT EXISTS game_transaksi (
  id INTEGER PRIMARY KEY AUTOINCREMENT, minggu TEXT NOT NULL, pemain TEXT NOT NULL, usaha TEXT NOT NULL, sisi TEXT NOT NULL,
  lembar INTEGER NOT NULL, nilai REAL NOT NULL, waktu INTEGER NOT NULL, jaga INTEGER NOT NULL
);
