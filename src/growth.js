// Pertumbuhan otomatis OnivLa:
//  1) Terbit otomatis: draft buatan karyawan AI yang LOLOS semua cek Tedy (fakta + format, belum diubah sejak dicek)
//     terbit sendiri 24 jam setelah lolos, kecuali ditahan Alvino di Kotak Persetujuan.
//  2) Artikel dari profil: Bagong menulis 1 draft artikel per hari dari profil terbit yang belum punya artikel; Tedy langsung mengecek.
//  3) Periset 2 nama per hari; antrean diisi ulang otomatis bila kurang.
// Draft buatan manual dan item yang bermasalah TIDAK pernah terbit sendiri.
import { json, fail } from "./util.js";
import { readJson, writeJson, logActivity, deskOf } from "./kantor.js";
import { readChecks, factCheck } from "./factcheck.js";
import { RULES_V, rowIssues } from "./mutu.js";
import { buildRecord, updateRecord } from "./content.js";
import { draftCompanyArticle } from "./article.js";

export const HOLD_KEY = "_system/auto-publish-hold.json";
export const AUTO_DELAY_MS = 24 * 3600e3;
const LOG_KEY = "_system/kantor-log.json";
const AI_MAKERS = new Set(["periset", "penulis"]);
const ts = (s) => Date.parse(String(s || "").replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(s || "")) ? "" : "Z")) || 0;

/** Pembuat item = catatan PERTAMA yang menautkannya (selain Tedy). */
export function makers(log) {
  const m = new Map();
  for (const e of log) if (e.ref && deskOf(e.agent) !== "pemeriksa") { const k = `${e.ref.type}:${e.ref.id}`; if (!m.has(k)) m.set(k, deskOf(e.agent)); }
  return m;
}

/** Status terbit otomatis untuk satu draft: {state, at?, reason}. state: siap|tunggu|ditahan|tidak. */
export function autoState(type, row, check, maker, held, enabled = true) {
  if (!["companies", "insights"].includes(type)) return { state: "tidak", reason: "video tidak ikut terbit otomatis" };
  if (!enabled) return { state: "tidak", reason: "terbit otomatis dimatikan" };
  if (!AI_MAKERS.has(maker)) return { state: "tidak", reason: "draft manual: terbitkan sendiri" };
  if (!check) return { state: "tidak", reason: "belum dicek Tedy" };
  if (check.updated_at !== (row.updated_at || row.created_at || "")) return { state: "tidak", reason: "diubah sejak dicek; menunggu cek ulang" };
  if ((check.v || 1) < RULES_V) return { state: "tidak", reason: "menunggu cek ulang dengan aturan terbaru" };
  if (check.verdict !== "lolos" || (check.format || []).length) return { state: "tidak", reason: `Tedy: ${check.verdict}` };
  if (held) return { state: "ditahan", reason: "ditahan Alvino" };
  const at = new Date(Math.max(ts(row.created_at), ts(check.at)) + AUTO_DELAY_MS).toISOString();
  return { state: "tunggu", at, reason: "lolos semua cek" };
}

export const readHolds = (env) => readJson(env, HOLD_KEY, {});

/** Jalankan tiap jam: terbitkan maks. `max` draft yang sudah 24 jam lolos. cols = {companies, insights} kolom tulis. */
export async function autoPublish(env, { now = Date.now(), max = 3, cols = {}, enabled } = {}) {
  if (enabled === false) return [];
  const [log, checks, holds] = await Promise.all([readJson(env, LOG_KEY, []), readChecks(env), readHolds(env)]);
  const made = makers(log), out = [];
  for (const type of ["companies", "insights"]) {
    const rows = (await env.DB.prepare(`SELECT * FROM ${type} WHERE status='draft' ORDER BY created_at ASC LIMIT 200`).all()).results || [];
    for (const row of rows) {
      if (out.length >= max) return out;
      const key = `${type}:${row.id}`;
      const st = autoState(type, row, checks[key], made.get(key), !!holds[key]);
      if (st.state !== "tunggu" || ts(st.at) > now) continue;
      // Pemeriksaan terakhir: konten lain bisa saja terbit selama masa tunggu 24 jam dan membuat draft ini jadi kembar.
      const late = await rowIssues(env, type, row);
      if (late.length) {
        checks[key] = { ...checks[key], verdict: "perlu dicek", format: late };
        await writeJson(env, "_system/kantor-checks.json", checks);
        await logActivity(env, "pemeriksa", `Batal terbit otomatis "${row.name || row.title}": ${late.join(" ")}`, { type, id: row.id });
        continue;
      }
      const rec = buildRecord(type, { status: "published" }, row);
      const title = type === "companies" ? row.name : row.title;
      if (rec.errors.length) { out.push({ key, title, error: rec.errors[0] }); continue; }
      await updateRecord(env, type, row.id, rec, cols[type]);
      await logActivity(env, "pemeriksa", `Terbit otomatis "${title}": lolos cek fakta dan format, 24 jam tanpa ditahan.`, { type, id: row.id }, { auto_publish: true });
      out.push({ key, title, ok: true });
    }
  }
  return out;
}

/** Bagong: 1 draft artikel per hari dari profil terbit yang belum punya artikel (draft/terbit/arsip dihitung). */
export async function autoArticles(env, { max = 1 } = {}) {
  if (!env.AI) return [];
  const rows = (await env.DB.prepare(`SELECT c.id, c.name FROM companies c WHERE c.status='published'
    AND NOT EXISTS (SELECT 1 FROM insights i WHERE lower(i.company)=lower(c.name) AND i.status!='archived') ORDER BY c.updated_at DESC, c.id LIMIT 10`).all()).results || [];
  const tried = await readJson(env, "_system/auto-articles.json", {});
  const out = [];
  for (const c of rows) {
    if (out.length >= max) break;
    if (tried[c.id] && tried[c.id].fails >= 2) continue; // profil terlalu tipis / gagal 2x: lewati
    try {
      const a = await draftCompanyArticle(env, c.id);
      await logActivity(env, "penulis", `Draft artikel "${a.title}" dari profil ${a.company}.`, { type: "insights", id: a.id }, { unverified: a.unverified });
      try { await factCheck(env, "insights", a.id); } catch (e) { console.warn("cek artikel", e && e.message); }
      out.push({ company: c.name, id: a.id, title: a.title });
    } catch (e) {
      tried[c.id] = { fails: ((tried[c.id] && tried[c.id].fails) || 0) + 1, error: String(e && e.message || e).slice(0, 200) };
      await writeJson(env, "_system/auto-articles.json", tried);
      await logActivity(env, "penulis", `Artikel dari profil ${c.name} gagal: ${tried[c.id].error}`);
      out.push({ company: c.name, error: tried[c.id].error });
    }
  }
  return out;
}

/** POST /api/admin/kantor/hold {type, id, hold:boolean} — tahan / lepas terbit otomatis satu draft. */
export async function holdAdmin(request, env) {
  if (request.method !== "POST") return fail("Method not allowed", 405);
  let b; try { b = await request.json(); } catch { return fail("Invalid JSON"); }
  const type = String(b && b.type || ""), id = String(b && b.id || "");
  if (!["companies", "insights"].includes(type) || !id) return fail("type/id tidak valid", 422);
  const holds = await readHolds(env), key = `${type}:${id}`;
  if (b.hold) holds[key] = new Date().toISOString(); else delete holds[key];
  await writeJson(env, HOLD_KEY, holds);
  return json({ ok: true, data: { key, held: !!holds[key] } });
}
