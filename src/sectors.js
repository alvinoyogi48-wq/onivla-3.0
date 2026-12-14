// Sektor baku untuk Company Universe, mengikuti 11 sektor IDX Industrial Classification (IDX-IC)
// yang dipakai Bursa Efek Indonesia. Slug dipakai di URL /companies/sector/:slug dan kolom companies.sector.
export const SECTORS = [
  { slug: "energi", name: "Energi", desc: "Minyak, gas, batu bara, dan energi alternatif — dari hulu hingga distribusi." },
  { slug: "barang-baku", name: "Barang Baku", desc: "Kimia, semen, logam, kertas, dan bahan baku lain untuk industri." },
  { slug: "perindustrian", name: "Perindustrian", desc: "Barang modal, mesin, konstruksi industri, dan jasa pendukung industri." },
  { slug: "konsumen-primer", name: "Barang Konsumen Primer", desc: "Makanan, minuman, rokok, perawatan pribadi, dan ritel kebutuhan pokok." },
  { slug: "konsumen-non-primer", name: "Barang Konsumen Non-Primer", desc: "Otomotif, pakaian, media, hiburan, pariwisata, dan ritel non-pokok." },
  { slug: "kesehatan", name: "Kesehatan", desc: "Farmasi, rumah sakit, alat kesehatan, dan layanan kesehatan." },
  { slug: "keuangan", name: "Keuangan", desc: "Bank, asuransi, pembiayaan, sekuritas, dan layanan keuangan lain." },
  { slug: "properti-real-estat", name: "Properti & Real Estat", desc: "Pengembang perumahan, perkantoran, kawasan industri, dan pengelola properti." },
  { slug: "teknologi", name: "Teknologi", desc: "Perangkat lunak, platform digital, internet, dan perangkat keras teknologi." },
  { slug: "infrastruktur", name: "Infrastruktur", desc: "Telekomunikasi, utilitas listrik dan air, jalan tol, serta konstruksi infrastruktur." },
  { slug: "transportasi-logistik", name: "Transportasi & Logistik", desc: "Maskapai, pelayaran, kereta, angkutan darat, dan jasa logistik." },
];
export const SECTOR_BY_SLUG = Object.fromEntries(SECTORS.map((s) => [s.slug, s]));

export const OWNERSHIP = { bumn: "BUMN", bumd: "BUMD", swasta: "Swasta nasional", asing: "Perusahaan asing (PMA)" };

/** Pisahkan daftar merek "A, B\nC" → ["A","B","C"] tanpa duplikat. */
export const splitList = (s) => [...new Set(String(s || "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean))];
