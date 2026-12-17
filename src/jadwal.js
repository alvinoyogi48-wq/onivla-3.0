// Jadwal kerja Kantor AI OnivLa (WIB = UTC+7). Satu daftar ini mengikuti scheduled() di worker.js
// (cron "17 * * * *") dan dipakai halaman publik /kantor. Ubah keduanya bersamaan.
import { RENDER_HOURS_UTC } from "./video.js";

const WIB = 7 * 3600e3, MIN = 17;

// rutin: "jam" = setiap jam; "harian" = setiap hari pada jam UTC; "senin" = setiap Senin; "bulanan" = tanggal 1
export const JADWAL = [
  { id: "naskah", desk: "penulis", rutin: "harian", utc: 1, tugas: "Menulis naskah video pendek dan membuat suara narasi" },
  { id: "laporan", desk: "perencana", rutin: "senin", utc: 1, tugas: "Laporan mingguan, ide konten, dan mengisi antrean riset" },
  { id: "riset", desk: "periset", rutin: "harian", utc: 2, tugas: "Meriset perusahaan dari antrean menjadi draft profil" },
  { id: "artikel", desk: "penulis", rutin: "harian", utc: 3, tugas: "Menulis draft artikel dari profil yang sudah terbit" },
  ...RENDER_HOURS_UTC.map((utc, i) => ({ id: "video" + (i + 1), desk: "sosmed", rutin: "harian", utc, tugas: "Membuat video dari naskah yang siap, lalu mengunggahnya ke YouTube" })),
  { id: "cadangan", desk: "sistem", rutin: "bulanan", utc: 2, tugas: "Mencadangkan database" },
  { id: "cek", desk: "pemeriksa", rutin: "jam", utc: null, tugas: "Memeriksa fakta 1 draft; draft yang lolos terbit otomatis 24 jam kemudian" },
  { id: "youtube", desk: "sosmed", rutin: "jam", utc: null, tugas: "Memantau kanal YouTube dan memasang video baru ke OnivLa Originals" },
];

const pad = (n) => String(n).padStart(2, "0");
export const jamWIB = (utc) => `${pad((utc + 7) % 24)}.${pad(MIN)}`;

/** waktu jalan berikutnya (ms) untuk satu tugas, dihitung dari now */
export function nextRun(item, now = Date.now()) {
  const fits = (t) => {
    const d = new Date(t);
    if (item.rutin === "jam") return true;
    if (d.getUTCHours() !== item.utc) return false;
    if (item.rutin === "senin") return d.getUTCDay() === 1;
    if (item.rutin === "bulanan") return d.getUTCDate() === 1;
    return true;
  };
  let t = Math.floor(now / 3600e3) * 3600e3 + MIN * 60e3;
  if (t <= now) t += 3600e3;
  for (let i = 0; i < 24 * 40; i++, t += 3600e3) if (fits(t)) return t;
  return null;
}

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export function waktuLabel(item) {
  if (item.rutin === "jam") return "Setiap jam, menit ke-17";
  const j = jamWIB(item.utc);
  if (item.rutin === "senin") return `Setiap Senin, ${j} WIB`;
  if (item.rutin === "bulanan") return `Setiap tanggal 1, ${j} WIB`;
  return `Setiap hari, ${j} WIB`;
}

/** daftar untuk halaman publik: urut menurut jam WIB, dengan waktu jalan berikutnya */
export function jadwalPublik(now = Date.now(), { videoOn = true } = {}) {
  const order = (x) => (x.rutin === "jam" ? 99 : ((x.utc + 7) % 24) + (x.rutin === "harian" ? 0 : 0.5));
  return JADWAL.slice().sort((a, b) => order(a) - order(b)).map((x) => {
    const at = nextRun(x, now), off = x.id.startsWith("video") && !videoOn;
    return { id: x.id, desk: x.desk, rutin: x.rutin, waktu: waktuLabel(x), jam: x.utc == null ? null : jamWIB(x.utc), tugas: x.tugas,
      next_at: off ? null : new Date(at).toISOString(), aktif: !off, wib_date: off ? null : new Date(at + WIB).toISOString().slice(0, 10) };
  });
}
