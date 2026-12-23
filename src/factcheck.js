// Pemeriksa fakta (Workers AI): mencocokkan draft dengan sumbernya sebelum sampai ke admin.
// Bukti = teks halaman sumber draft (https, maks. 3) + profil perusahaan tertaut + deskripsi video tertaut.
// Hasil hanya catatan untuk admin; tidak mengubah draft.
import { cleanText, readSources } from "./util.js";
import { readSource } from "./sources.js";
import { askJson, unverifiedNumbers } from "./article.js";
import { logActivity } from "./kantor.js";
import { RULES_V, profileFit, rowIssues } from "./mutu.js";

const CHECK_KEY = "_system/kantor-checks.json";
const YT = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([A-Za-z0-9_-]{11})/;

export async function readChecks(env) {
  try { const o = await env.MEDIA.get(CHECK_KEY); return o ? JSON.parse(await new Response(o.body).text()) : {}; } catch { return {}; }
}
const writeChecks = (env, c) => env.MEDIA.put(CHECK_KEY, JSON.stringify(c), { httpMetadata: { contentType: "application/json" } });

const COMPANY_TEXT = ["name", "description", "year", "founder", "founded_city", "headquarters", "products", "business_model", "story", "key_facts", "ticker", "parent", "brands"];
const profileText = (c) => COMPANY_TEXT.map((k) => (c[k] ? `${k}: ${c[k]}` : "")).filter(Boolean).join("\n");

/** Pemeriksaan format & kelengkapan (tanpa AI): nama, jumlah sumber, panjang ringkasan/cerita. */
export function formatIssues(type, row) {
  const out = [];
  const src = readSources(row.sources).filter((s) => /^https:\/\//.test(s.url || ""));
  if (type === "companies") {
    const name = String(row.name || "");
    if (/^\s*P\.\s*T\.?\s/i.test(name) || /\bP\.T\.?\s/.test(name)) out.push("Nama memakai \"P.T.\"; tulis \"PT\".");
    if (/^[^\p{L}\p{N}]/u.test(name)) out.push("Nama diawali tanda baca.");
    if (/\b(eksisting|existing|draft|untitled|emiten|profil)\b/i.test(name)) out.push("Nama mengandung kata yang bukan bagian nama perusahaan.");
    if (/^(?!PT\b)\p{L}\s/u.test(name)) out.push("Nama diawali huruf lepas (mis. \"E Alamtri\"); periksa nama resminya.");
    if (/\s{2,}/.test(name)) out.push("Nama berisi spasi ganda.");
    if (src.length < 2) out.push(`Hanya ${src.length} sumber; usahakan minimal 2 sumber berbeda.`);
    if (cleanText(row.description, 3000).length < 100) out.push("Ringkasan terlalu pendek (kurang dari 100 huruf).");
    if (cleanText(row.story, 6000).length < 300) out.push("Kisah perusahaan terlalu pendek (kurang dari 300 huruf).");
    if (!cleanText(row.category, 100)) out.push("Kategori kosong.");
    const bad = ["founder", "headquarters", "country", "founded_city"].filter((k) => /^[^\p{L}\p{N}]/u.test(String(row[k] || "").trim()));
    if (bad.length) out.push(`Kolom diawali tanda baca: ${bad.join(", ")}.`);
    if (!/^\d{4}$/.test(String(row.year || "")) && /didirikan[^.]{0,40}\b(1[89]\d\d|20[0-2]\d)\b/i.test(`${row.description || ""} ${row.story || ""}`)) out.push("Tahun berdiri kosong padahal disebut di ringkasan/kisah.");
  } else {
    if (!src.length) out.push("Belum ada sumber.");
    if (cleanText(row.summary, 1000).length < 60) out.push("Ringkasan artikel terlalu pendek.");
    if (cleanText(row.body, 20000).split(/\s+/).filter(Boolean).length < 250) out.push("Isi artikel kurang dari 250 kata.");
  }
  return out;
}

/** Periksa satu draft. type: companies | insights. */
export async function factCheck(env, type, id) {
  if (!["companies", "insights"].includes(type)) throw Object.assign(new Error("Hanya profil perusahaan dan artikel yang bisa dicek fakta"), { status: 400 });
  const row = await env.DB.prepare(`SELECT * FROM ${type} WHERE id=?`).bind(id).first();
  if (!row) throw Object.assign(new Error("Data tidak ditemukan"), { status: 404 });

  const draft = type === "insights" ? [row.title, row.summary, row.body].filter(Boolean).join("\n\n") : profileText(row);
  const evidence = [], failed = [], read = [], wiki = [];
  let web = 0, ok = 0;
  // Wikipedia dulu (selalu bisa dibaca); berhenti setelah 3 sumber web TERBACA (maks. 6 dicoba) — situs yang butuh JavaScript tidak menghabiskan jatah.
  const isWiki = (u) => /^https:\/\/[a-z-]+\.(m\.)?wikipedia\.org\/wiki\//.test(u || "");
  const list = readSources(row.sources).map((s, i) => ({ s, i })).sort((a, b) => (isWiki(b.s.url) - isWiki(a.s.url)) || a.i - b.i).map((x) => x.s);
  for (const s of list.slice(0, 8)) {
    const yt = YT.exec(s.url || "");
    if (yt) {
      const v = await env.DB.prepare("SELECT title, description FROM videos WHERE instr(url, ?) > 0 LIMIT 1").bind(yt[1]).first();
      if (v && v.description) { evidence.push(`VIDEO OnivLa "${v.title}" — deskripsi:\n${v.description}`); read.push(s.url); }
      continue;
    }
    if (ok >= 3 || web >= 6) break;
    web++;
    try { const r = await readSource(s.url, 7000); if (isWiki(s.url)) wiki.push(r); evidence.push(`SUMBER ${r.title} — ${r.url}\n${r.text}`); read.push(s.url); ok++; }
    catch (e) { failed.push({ url: s.url, error: String(e && e.message || e).slice(0, 140) }); }
  }
  // Profil: sumber Wikipedia harus tentang perusahaan ini. Artikel: ikut tertahan bila profil perusahaannya bersumber salah.
  let mismatch = "";
  if (type === "companies" && wiki.length) {
    const fits = wiki.map((r) => profileFit(row, r.title, r.text));
    if (!fits.some((f) => f.ok)) mismatch = `Sumber salah perusahaan: ${[...new Set(fits.map((f) => f.reason))].slice(0, 2).join("; ")}. Ganti sumber dan tulis ulang profilnya.`;
  }
  if (type === "insights" && row.company) {
    const c = await env.DB.prepare("SELECT * FROM companies WHERE lower(name)=lower(?) LIMIT 1").bind(row.company).first();
    if (c && ((await readChecks(env))[`companies:${c.id}`] || {}).mismatch) mismatch = `Profil ${c.name} memakai sumber yang salah; artikel ini perlu ditulis ulang setelah profilnya benar.`;
    else if (c) evidence.push(`PROFIL PERUSAHAAN (OnivLa, bersumber):\n${profileText(c)}`);
  }

  let result;
  if (!evidence.length) {
    result = { verdict: "tidak bisa dicek", issues: [], numbers: [], note: "Tidak ada sumber yang bisa dibaca." };
  } else {
    const ev = evidence.join("\n\n---\n\n").slice(0, 22000);
    const numbers = unverifiedNumbers(draft, ev);
    const j = await askJson(env,
      `Kamu pemeriksa fakta redaksi OnivLa. Bandingkan DRAF dengan BUKTI. Daftar klaim faktual dalam DRAF (nama, tahun, angka, peristiwa, kepemilikan) yang TIDAK didukung atau BERTENTANGAN dengan BUKTI.
Abaikan kalimat opini, pembuka, ajakan, atau kesimpulan umum. Jangan menilai gaya bahasa. Maks. 8 temuan, Bahasa Indonesia.
Jawab JSON {"issues":[{"claim":"kutipan singkat dari DRAF","reason":"tidak ada di bukti / bertentangan: ..."}]}. Jika semua didukung, issues = [].`,
      `DRAF:\n${draft.slice(0, 9000)}\n\nBUKTI:\n${ev}`,
      { max: 1200, temperature: 0.1, schema: { type: "object", properties: { issues: { type: "array", items: { type: "object", properties: { claim: { type: "string" }, reason: { type: "string" } }, required: ["claim", "reason"] } } }, required: ["issues"] } });
    const issues = (Array.isArray(j.issues) ? j.issues : []).map((x) => ({ claim: cleanText(String(x?.claim || ""), 240), reason: cleanText(String(x?.reason || ""), 240) })).filter((x) => x.claim).slice(0, 8);
    result = { verdict: issues.length || numbers.length ? "perlu dicek" : "lolos", issues, numbers };
  }
  result.format = [...(mismatch ? [mismatch] : []), ...formatIssues(type, row), ...(await rowIssues(env, type, row))];
  // Kode saham wajib tertulis di sumber (mencegah kode emiten lain, mis. ALMI untuk Alamtri).
  const tk = String(row.ticker || "").toUpperCase().trim();
  if (type === "companies" && tk && evidence.length && !new RegExp(`\\b${tk.replace(/[^A-Z0-9]/g, "")}\\b`).test(evidence.join("\n")))
    result.format.push(`Kode saham ${tk} tidak ditemukan di sumber; periksa kode BEI yang benar.`);
  if (result.format.length && result.verdict === "lolos") result.verdict = "perlu dicek";
  const checks = await readChecks(env);
  checks[`${type}:${id}`] = { ...result, v: RULES_V, ...(mismatch ? { mismatch: true } : {}), at: new Date().toISOString(), updated_at: row.updated_at || row.created_at || "", sources_read: read.length, failed };
  // Simpan maks. 200 hasil terbaru.
  const keys = Object.keys(checks).sort((a, b) => String(checks[a].at).localeCompare(String(checks[b].at)));
  for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete checks[k];
  await writeChecks(env, checks);
  const title = row.name || row.title;
  await logActivity(env, "pemeriksa", `Cek fakta "${title}": ${result.verdict}${result.issues.length ? ` (${result.issues.length} temuan)` : ""}${result.format.length ? `; format: ${result.format.join(" ")}` : ""}${result.numbers.length ? `, angka perlu dicek: ${result.numbers.join(", ")}` : ""}.`, { type, id });
  return checks[`${type}:${id}`];
}

/** Konten yang SUDAH TAYANG tetapi punya temuan Tedy: daftar perbaikan untuk admin (tidak ada yang diubah otomatis). */
export async function publishedFixes(env, checks = null) {
  const all = checks || await readChecks(env), out = [];
  for (const [type, col] of [["companies", "name"], ["insights", "title"]]) {
    const rows = (await env.DB.prepare(`SELECT id, ${col} AS title, created_at, updated_at FROM ${type} WHERE status='published' ORDER BY id LIMIT 500`).all()).results || [];
    for (const r of rows) {
      const c = all[`${type}:${r.id}`];
      if (!c || (c.v || 1) < RULES_V || c.verdict !== "perlu dicek" || c.updated_at !== (r.updated_at || r.created_at || "")) continue; // sudah diedit → tunggu cek ulang
      const notes = [...(c.format || []), ...(c.issues || []).map((x) => `"${x.claim}": ${x.reason}`), ...((c.numbers || []).length ? [`Angka tidak ada di sumber: ${c.numbers.join(", ")}.`] : [])];
      out.push({ type, id: r.id, title: r.title, urgent: !!c.mismatch, notes: notes.slice(0, 6) });
    }
  }
  return out.sort((a, b) => b.urgent - a.urgent || b.notes.length - a.notes.length);
}

/** Draft yang belum dicek (atau berubah sejak dicek), terlama dulu; lalu yang sudah terbit tetapi belum dicek dengan aturan terbaru atau berubah sejak dicek. */
export async function pendingChecks(env) {
  const checks = await readChecks(env);
  const out = [], later = [];
  for (const type of ["insights", "companies"]) {
    const rows = (await env.DB.prepare(`SELECT id, status, created_at, updated_at FROM ${type} WHERE status IN ('draft','published') ORDER BY created_at LIMIT 100`).all()).results || [];
    for (const r of rows) {
      const c = checks[`${type}:${r.id}`];
      if (r.status === "draft" && (!c || (c.v || 1) < RULES_V || c.updated_at !== (r.updated_at || r.created_at || ""))) out.push({ type, id: r.id });
      else if (r.status === "published" && (!c || (c.v || 1) < RULES_V || c.updated_at !== (r.updated_at || r.created_at || ""))) later.push({ type, id: r.id });
    }
  }
  return [...out, ...later];
}

export async function factCheckPending(env, { max = 1 } = {}) {
  if (!env.AI) return [];
  const todo = (await pendingChecks(env)).slice(0, max);
  const done = [];
  for (const t of todo) {
    try { const c = await factCheck(env, t.type, t.id); done.push({ ...t, verdict: c.verdict }); }
    catch (e) { done.push({ ...t, error: String(e && e.message || e).slice(0, 200) }); }
  }
  return done;
}
