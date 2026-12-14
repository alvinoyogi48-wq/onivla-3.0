// Utilitas umum: respons JSON, sanitasi, validasi URL, sumber referensi.
import { BASE_HEADERS } from "./security.js";

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...BASE_HEADERS, ...extra },
  });
}
export function fail(message, status = 400, extra = {}) {
  return json({ ok: false, error: message }, status, extra);
}

export function cleanText(v, max = 3000) {
  if (typeof v === "number" && Number.isFinite(v)) v = String(v);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export function slug(v) {
  return cleanText(v, 100).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
}

// Path media lokal hasil unggahan Admin Studio (disimpan relatif agar tahan ganti domain).
export const MEDIA_KEY_RE = /^(images|videos)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|avif|mp4|webm|mov)$/;
const LOCAL_MEDIA_RE = new RegExp("^/media/" + MEDIA_KEY_RE.source.slice(1));

/** "" untuk kosong, null untuk tidak valid, selain itu string URL aman (hanya https atau /media/...). */
export function validUrl(v) {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") return null;
  v = v.trim();
  if (!v) return "";
  if (LOCAL_MEDIA_RE.test(v)) return v;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.username || u.password) return null;
    const s = u.toString();
    return s.length > 2000 ? null : s;
  } catch { return null; }
}

/** Terima array [{title,url}] atau teks baris "Judul | https://..." dan kembalikan {list,error}. */
export function parseSources(input) {
  if (input === undefined || input === null || input === "") return { list: [] };
  let items = input;
  if (typeof input === "string") {
    const t = input.trim();
    if (t.startsWith("[")) { try { items = JSON.parse(t); } catch { return { error: "Format sumber tidak valid" }; } }
    else items = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
      const i = line.lastIndexOf("|");
      return i === -1 ? { title: "", url: line } : { title: line.slice(0, i).trim(), url: line.slice(i + 1).trim() };
    });
  }
  if (!Array.isArray(items)) return { error: "Sumber harus berupa daftar" };
  if (items.length > 12) return { error: "Maksimal 12 sumber" };
  const list = [];
  for (const it of items) {
    const url = validUrl(it && it.url);
    if (!url || url.startsWith("/media/")) return { error: `URL sumber tidak valid (harus https): ${cleanText(it && it.url, 80)}` };
    let title = cleanText(it && it.title, 160);
    if (!title) title = new URL(url).hostname.replace(/^www\./, "");
    list.push({ title, url });
  }
  return { list };
}
/** Hostname dari URL http(s) yang valid, selain itu "" (untuk data lama yang bukan URL). */
export function hostOf(u) {
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.hostname.replace(/^www\./, "") : ""; } catch { return ""; }
}
export function readSources(str) {
  if (!str) return [];
  try {
    const a = JSON.parse(str);
    return Array.isArray(a) ? a.filter((x) => x && typeof x.url === "string" && hostOf(x.url)).map((x) => ({ title: String(x.title || "") || hostOf(x.url), url: x.url })) : [];
  } catch { return []; }
}

export const STATUSES = ["draft", "published", "archived"];
export function normStatus(v) { return STATUSES.includes(v) ? v : null; }

export function validDate(v) {
  if (!v) return "";
  const s = cleanText(v, 40);
  return /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
}
export function toBool(v) { return v === true || v === 1 || v === "1" || v === "true" || v === "on"; }
export function escapeLike(s) { return s.replace(/[\\%_]/g, (c) => "\\" + c); }
export function today() { return new Date().toISOString().slice(0, 10); }

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
