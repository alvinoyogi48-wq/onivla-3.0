// DATA UJI SAJA — hanya dipakai preview/tes visual. Tidak pernah masuk database produksi.
import { COMPANIES } from "../seeds/priority-companies.mjs";
export async function loadFixtures(env, call, bearer) {
  const post = (p, b) => call(env, p, { method: "POST", body: b, headers: bearer });
  COMPANIES.forEach(async () => {});
  let i = 0;
  for (const c of COMPANIES) {
    const r = await post("/api/admin/companies", { ...c, status: "published", featured: i++ < 6 });
    if (r.status !== 201) throw new Error("fixture company " + c.id + " " + (await r.text()));
  }
  const src = [{ title: "Sumber uji", url: "https://example.com/sumber" }];
  const vids = [
    ["[UJI] Dokumenter contoh A", "Gojek", "Teknologi", "dQw4w9WgXcQ", "12:40"], ["[UJI] Dokumenter contoh B", "Bank Mandiri", "Perbankan", "", "08:15"],
    ["[UJI] Dokumenter contoh C", "Pertamina", "Energi", "dQw4w9WgXcQ", "21:02"],
  ];
  for (const [t, co, cat, yt, d] of vids) {
    const r = await post("/api/admin/videos", { title: t, company: co, category: cat, description: "Deskripsi uji untuk pemeriksaan tata letak.", url: yt ? `https://www.youtube.com/watch?v=${yt}` : "https://example.com/v", duration: d, status: "published", published_at: "2026-12-01" });
    if (r.status !== 201) throw new Error("fixture video " + (await r.text()));
  }
  for (const [t, cat] of [["[UJI] Artikel contoh satu", "Industri"], ["[UJI] Artikel contoh dua", "Perbankan"], ["[UJI] Artikel contoh tiga", "Energi"]]) {
    const r = await post("/api/admin/insights", { title: t, category: cat, company: "Gojek", summary: "Ringkasan uji untuk memeriksa tata letak kartu artikel.", body: "Paragraf pertama uji.\n\n## Subjudul\n\n- poin satu\n- poin dua\n\nParagraf penutup uji.", sources: src, status: "published", published_at: "2026-12-05" });
    if (r.status !== 201) throw new Error("fixture insight " + (await r.text()));
  }
}
