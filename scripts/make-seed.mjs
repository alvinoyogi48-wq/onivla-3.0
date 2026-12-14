// Membuat seeds/priority-companies-draft.sql dari seeds/priority-companies.mjs. Status selalu 'draft'.
import { writeFileSync } from "node:fs";
import { COMPANIES } from "../seeds/priority-companies.mjs";
const q = (v) => "'" + String(v ?? "").replace(/'/g, "''") + "'";
const cols = ["id","name","category","description","initial","year","founder","founded_city","country","headquarters","website","story","key_facts","sources"];
const lines = ["-- DRAFT: profil prioritas ONIVLA. Semua berstatus 'draft' (tidak tampil di situs).", "-- Periksa tiap fakta ke sumber resmi (lihat seeds/CATATAN-VERIFIKASI.md), lalu terbitkan lewat Admin Studio.", "-- Jalankan: npx wrangler d1 execute onivla-db --remote --file=seeds/priority-companies-draft.sql", ""];
for (const c of COMPANIES) {
  const vals = cols.map((k) => q(k === "sources" ? JSON.stringify(c.sources) : c[k]));
  lines.push(`INSERT OR IGNORE INTO companies (${cols.join(",")},status,featured) VALUES (${vals.join(",")},'draft',0);`);
}
writeFileSync(new URL("../seeds/priority-companies-draft.sql", import.meta.url), lines.join("\n") + "\n");
console.log("seed ditulis:", COMPANIES.length, "perusahaan (draft)");
