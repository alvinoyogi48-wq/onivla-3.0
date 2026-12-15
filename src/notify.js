// Kirim laporan mingguan Kantor AI ke WhatsApp pemilik lewat CallMeBot (gratis, hanya ke nomor sendiri).
// Nomor dan kunci API disimpan sebagai secret Cloudflare (WA_PHONE, WA_APIKEY) — tidak pernah di kode/GitHub.
import { json, fail } from "./util.js";
import { readJson, writeJson, logActivity, IDEAS_KEY } from "./kantor.js";

const REPORT_KEY = "_system/kantor-report.json";
const WA_KEY = "_system/kantor-wa.json";
const fmt = (n) => Number(n || 0).toLocaleString("id-ID");

export const waConfigured = (env) => !!(env.WA_PHONE && env.WA_APIKEY);

/** Teks WhatsApp dari laporan terakhir (format *tebal* WhatsApp, ringkas untuk HP). */
export function reportMessage(report, ideas, siteUrl, auto = null, scripts = null) {
  const n = report.numbers, lines = [`*Laporan mingguan OnivLa*`, `${n.period.from} s.d. ${n.period.to}`, ""];
  if (n.site) lines.push(`• Pengunjung situs: ${fmt(n.site.views7)} (minggu lalu ${fmt(n.site.prev7)})`);
  if (n.youtube) lines.push(`• Views YouTube: ${fmt(n.youtube.total_views)} (${n.youtube.videos} video terbaru, ${n.youtube.new_this_week} baru minggu ini)`);
  const c = n.content || {};
  if (c.companies) lines.push(`• Terbit: ${c.companies.published} profil, ${c.videos.published} video, ${c.insights.published} artikel`);
  lines.push(`• Menunggu persetujuan: ${report.pending} draft`);
  const fresh = ((ideas && ideas.ideas) || []).filter((x) => x.status === "baru");
  if (fresh.length) lines.push(`• Ide konten baru: ${fresh.length} (${fresh.slice(0, 3).map((x) => x.company).join(", ")})`);
  const ok = scripts && Array.isArray(scripts.items) ? scripts.items.filter((x) => !x.error) : [];
  if (ok.length) lines.push(`• Naskah siap dari Bagong: ${ok.map((x) => x.title).join("; ")}`);
  if (auto && auto.added && auto.added.length) lines.push(`• Riset otomatis hari ini: ${auto.added.map((x) => x.name).join(", ")} (dikerjakan Pragos 09.17 WIB)`);
  const tips = (report.advice && report.advice.tips) || [];
  if (tips.length) lines.push("", "*Saran Giman*", ...tips.map((t, i) => `${i + 1}. ${t}`));
  const base = String(siteUrl || "").replace(/\/+$/, "");
  if (base) lines.push("", `Buka Kantor AI: ${base}/admin`);
  return lines.join("\n").slice(0, 1500);
}

/** Kirim satu pesan. Tidak pernah membocorkan nomor/kunci ke log atau galat. */
export async function sendWhatsApp(env, text) {
  if (!waConfigured(env)) throw Object.assign(new Error("WhatsApp belum diatur: tambahkan secret WA_PHONE dan WA_APIKEY di Cloudflare"), { status: 400 });
  const phone = String(env.WA_PHONE).replace(/[^\d+]/g, "");
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(String(env.WA_APIKEY).trim())}`;
  let ok = false, info = "";
  try {
    const r = await fetch(url, { headers: { "user-agent": "OnivLa-Kantor/1.0" }, signal: AbortSignal.timeout(20000) });
    const body = (await r.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    ok = r.ok && !/error|invalid|not\s+(?:valid|allowed|found)|wrong/i.test(body);
    info = ok ? "terkirim" : `CallMeBot menjawab HTTP ${r.status}: ${body.slice(0, 160)}`;
  } catch (e) { info = `CallMeBot tidak bisa dihubungi (${String(e && e.message || e).slice(0, 80)})`; }
  const secret = [phone, String(env.WA_APIKEY).trim()].filter(Boolean);
  for (const s of secret) info = info.split(s).join("•••");
  const status = { at: new Date().toISOString(), ok, info };
  await writeJson(env, WA_KEY, status);
  if (!ok) throw Object.assign(new Error(info), { status: 502 });
  return status;
}

/** Kirim laporan terakhir (dipanggil cron Senin setelah laporan + ide disusun, atau dari tombol admin). */
export async function sendWeeklyWhatsApp(env, { trigger = "cron", now = Date.now() } = {}) {
  const rep = (await readJson(env, REPORT_KEY, { latest: null })).latest;
  if (!rep) throw Object.assign(new Error("Belum ada laporan; susun laporan dulu"), { status: 409 });
  const st = await readJson(env, "_system/kantor-settings.json", {});
  const auto = st.last_auto && Math.abs(now - Date.parse(st.last_auto.at)) < 12 * 3600e3 ? st.last_auto : null;
  const scripts = st.last_scripts && Math.abs(now - Date.parse(st.last_scripts.at)) < 12 * 3600e3 ? st.last_scripts : null;
  const text = reportMessage(rep, await readJson(env, IDEAS_KEY, { ideas: [] }), env.SITE_URL, auto, scripts);
  const r = await sendWhatsApp(env, text);
  await logActivity(env, "perencana", `Laporan mingguan dikirim ke WhatsApp${trigger === "admin" ? " (diminta admin)" : ""}.`);
  return { ...r, text };
}

export const waStatus = async (env) => ({ configured: waConfigured(env), last: await readJson(env, WA_KEY, null) });

/** POST /api/admin/kantor/whatsapp {test?:true} */
export async function whatsappAdmin(request, env) {
  if (request.method !== "POST") return fail("Method not allowed", 405);
  let b; try { b = await request.json(); } catch { b = {}; }
  try {
    if (b && b.test) return json({ ok: true, data: await sendWhatsApp(env, "Tes dari Kantor AI OnivLa ✅\nWhatsApp sudah tersambung. Laporan mingguan akan dikirim tiap Senin pukul 08.17 WIB.") });
    return json({ ok: true, data: await sendWeeklyWhatsApp(env, { trigger: "admin" }) });
  } catch (e) { return json({ ok: false, error: String(e && e.message || e).slice(0, 300) }, (e && e.status) || 502); }
}
