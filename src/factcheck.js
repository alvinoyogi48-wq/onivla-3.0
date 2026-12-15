// Pemeriksa fakta (Workers AI): mencocokkan draft dengan sumbernya sebelum sampai ke admin.
// Bukti = teks halaman sumber draft (https, maks. 3) + profil perusahaan tertaut + deskripsi video tertaut.
// Hasil hanya catatan untuk admin; tidak mengubah draft.
import { cleanText, readSources } from "./util.js";
import { readSource } from "./sources.js";
import { askJson, unverifiedNumbers } from "./article.js";
import { logActivity } from "./kantor.js";

const CHECK_KEY = "_system/kantor-checks.json";
const YT = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([A-Za-z0-9_-]{11})/;

export async function readChecks(env) {
  try { const o = await env.MEDIA.get(CHECK_KEY); return o ? JSON.parse(await new Response(o.body).text()) : {}; } catch { return {}; }
}
const writeChecks = (env, c) => env.MEDIA.put(CHECK_KEY, JSON.stringify(c), { httpMetadata: { contentType: "application/json" } });

const COMPANY_TEXT = ["name", "description", "year", "founder", "founded_city", "headquarters", "products", "business_model", "story", "key_facts", "ticker", "parent", "brands"];
const profileText = (c) => COMPANY_TEXT.map((k) => (c[k] ? `${k}: ${c[k]}` : "")).filter(Boolean).join("\n");

/** Periksa satu draft. type: companies | insights. */
export async function factCheck(env, type, id) {
  if (!["companies", "insights"].includes(type)) throw Object.assign(new Error("Hanya profil perusahaan dan artikel yang bisa dicek fakta"), { status: 400 });
  const row = await env.DB.prepare(`SELECT * FROM ${type} WHERE id=?`).bind(id).first();
  if (!row) throw Object.assign(new Error("Data tidak ditemukan"), { status: 404 });

  const draft = type === "insights" ? [row.title, row.summary, row.body].filter(Boolean).join("\n\n") : profileText(row);
  const evidence = [], failed = [], read = [];
  let web = 0;
  for (const s of readSources(row.sources).slice(0, 4)) {
    const yt = YT.exec(s.url || "");
    if (yt) {
      const v = await env.DB.prepare("SELECT title, description FROM videos WHERE instr(url, ?) > 0 LIMIT 1").bind(yt[1]).first();
      if (v && v.description) { evidence.push(`VIDEO ONIVLA "${v.title}" — deskripsi:\n${v.description}`); read.push(s.url); }
      continue;
    }
    if (web >= 3) break;
    web++;
    try { const r = await readSource(s.url, 7000); evidence.push(`SUMBER ${r.title} — ${r.url}\n${r.text}`); read.push(s.url); }
    catch (e) { failed.push({ url: s.url, error: String(e && e.message || e).slice(0, 140) }); }
  }
  if (type === "insights" && row.company) {
    const c = await env.DB.prepare("SELECT * FROM companies WHERE lower(name)=lower(?) LIMIT 1").bind(row.company).first();
    if (c) evidence.push(`PROFIL PERUSAHAAN (OnivLa, bersumber):\n${profileText(c)}`);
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
  const checks = await readChecks(env);
  checks[`${type}:${id}`] = { ...result, at: new Date().toISOString(), updated_at: row.updated_at || row.created_at || "", sources_read: read.length, failed };
  // Simpan maks. 200 hasil terbaru.
  const keys = Object.keys(checks).sort((a, b) => String(checks[a].at).localeCompare(String(checks[b].at)));
  for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete checks[k];
  await writeChecks(env, checks);
  const title = row.name || row.title;
  await logActivity(env, "pemeriksa", `Cek fakta "${title}": ${result.verdict}${result.issues.length ? ` (${result.issues.length} temuan)` : ""}${result.numbers.length ? `, angka perlu dicek: ${result.numbers.join(", ")}` : ""}.`, { type, id });
  return checks[`${type}:${id}`];
}

/** Draft yang belum dicek (atau berubah sejak dicek), terlama dulu. */
export async function pendingChecks(env) {
  const checks = await readChecks(env);
  const out = [];
  for (const type of ["insights", "companies"]) {
    const rows = (await env.DB.prepare(`SELECT id, created_at, updated_at FROM ${type} WHERE status='draft' ORDER BY created_at LIMIT 50`).all()).results || [];
    for (const r of rows) { const c = checks[`${type}:${r.id}`]; if (!c || c.updated_at !== (r.updated_at || r.created_at || "")) out.push({ type, id: r.id }); }
  }
  return out;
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
