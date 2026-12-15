// Definisi konten (companies, videos, insights), validasi, dan pemeta respons publik.
import { cleanText, validUrl, hostOf, parseSources, readSources, normStatus, validDate, toBool, today } from "./util.js";
import { SECTORS, SECTOR_BY_SLUG, OWNERSHIP, splitList } from "./sectors.js";

// Kolom dari migrasi 0004. Bila migrasi belum dijalankan, kolom ini dilewati agar situs tetap berjalan.
export const V4_FIELDS = new Set(["ticker", "sector", "ownership", "parent", "brands"]);
// Kolom dari migrasi 0006 (videos). Sama: dilewati bila migrasinya belum dijalankan.
export const TIKTOK_FIELDS = new Set(["tiktok_url"]);
/** Tautan video TikTok (https, domain tiktok.com) atau "" ; null bila tidak valid. */
export function tiktokUrl(raw) {
  const s = cleanText(raw, 500);
  if (!s) return "";
  const u = validUrl(s);
  if (!u || !/^(?:www\.|m\.|vm\.|vt\.)?tiktok\.com$/i.test(hostOf(u))) return null;
  return u;
}

// [tipe, panjang maksimum, wajib]
export const SPECS = {
  companies: {
    table: "companies",
    fields: {
      name: ["text", 120, true], category: ["text", 80, true], description: ["text", 2000, true],
      initial: ["text", 3], year: ["text", 20], founder: ["text", 120], products: ["text", 500],
      logo_url: ["url"], cover_url: ["url"], country: ["text", 100], founded_city: ["text", 120],
      headquarters: ["text", 160], website: ["url"], story: ["text", 8000], key_facts: ["text", 2000],
      business_model: ["text", 1500], sources: ["sources"], featured: ["bool"],
      ticker: ["ticker"], sector: ["enum", SECTORS.map((x) => x.slug)], ownership: ["enum", Object.keys(OWNERSHIP)],
      parent: ["text", 120], brands: ["text", 1000],
    },
    publishRule: (v) => (v.sources ? null : "Perusahaan yang dipublikasikan wajib punya minimal satu sumber referensi (https)"),
    orderPublic: "name COLLATE NOCASE ASC",
    orderAdmin: "name COLLATE NOCASE ASC",
  },
  videos: {
    table: "videos",
    fields: {
      title: ["text", 180, true], company: ["text", 120], category: ["text", 80], description: ["text", 1500],
      url: ["url"], thumbnail_url: ["url"], duration: ["text", 30], published_at: ["date"], featured: ["bool"],
      tiktok_url: ["tiktok"],
    },
    publishRule: (v) => (v.url ? null : "Video yang dipublikasikan wajib punya URL"),
    orderPublic: "COALESCE(NULLIF(published_at,''), created_at) DESC, created_at DESC",
    orderAdmin: "created_at DESC",
  },
  insights: {
    table: "insights",
    fields: {
      title: ["text", 180, true], summary: ["text", 400], body: ["text", 20000, true], category: ["text", 80],
      company: ["text", 120], cover_url: ["url"], source: ["url"], sources: ["sources"], published_at: ["date"],
    },
    publishRule: (v) => (v.sources || v.source ? null : "Insight yang dipublikasikan wajib punya minimal satu sumber referensi (https)"),
    orderPublic: "COALESCE(NULLIF(published_at,''), created_at) DESC, created_at DESC",
    orderAdmin: "created_at DESC",
  },
};

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * Gabungkan input dengan data lama (jika ada), validasi, dan hasilkan nilai siap simpan.
 * Field yang tidak dikirim dipertahankan (PUT dan PATCH berperilaku sama).
 */
export function buildRecord(type, input, existing) {
  const spec = SPECS[type];
  const values = {};
  const errors = [];
  for (const [name, [kind, max, required]] of Object.entries(spec.fields)) {
    if (!has(input, name)) {
      values[name] = existing ? existing[name] ?? (kind === "bool" ? 0 : "") : kind === "bool" ? 0 : "";
      continue;
    }
    const raw = input[name];
    if (kind === "text") values[name] = cleanText(raw, max);
    else if (kind === "url") {
      const u = validUrl(raw);
      if (u === null) errors.push(`${name}: URL tidak valid (wajib https)`);
      values[name] = u || "";
    } else if (kind === "tiktok") {
      const u = tiktokUrl(raw);
      if (u === null) errors.push(`${name}: gunakan tautan TikTok https (mis. https://www.tiktok.com/@akun/video/…)`);
      values[name] = u || "";
    } else if (kind === "date") {
      const d = validDate(raw);
      if (d === null) errors.push(`${name}: gunakan format YYYY-MM-DD`);
      values[name] = d || "";
    } else if (kind === "bool") values[name] = toBool(raw) ? 1 : 0;
    else if (kind === "ticker") {
      const t = cleanText(raw, 10).toUpperCase().replace(/\.JK$/, "");
      if (t && !/^[A-Z]{4}$/.test(t)) errors.push(`${name}: kode saham BEI terdiri dari 4 huruf (mis. BBCA)`);
      values[name] = /^[A-Z]{4}$/.test(t) ? t : "";
    } else if (kind === "enum") {
      const v = cleanText(raw, 60).toLowerCase();
      if (v && !max.includes(v)) errors.push(`${name}: nilai "${v}" tidak dikenal`);
      values[name] = max.includes(v) ? v : "";
    } else if (kind === "sources") {
      const r = parseSources(raw);
      if (r.error) errors.push(`${name}: ${r.error}`);
      values[name] = r.list && r.list.length ? JSON.stringify(r.list) : "";
    }
  }
  for (const [name, [, , required]] of Object.entries(spec.fields)) if (required && !values[name]) errors.push(`${name} wajib diisi`);

  let status = existing ? existing.status : "draft";
  if (has(input, "status")) {
    const s = normStatus(input.status);
    if (!s) errors.push("status harus draft, published, atau archived");
    else status = s;
  }
  if (status === "published" && !errors.length) {
    const rule = spec.publishRule(values);
    if (rule) errors.push(rule);
    if (!values.published_at && "published_at" in spec.fields) values.published_at = today();
  }
  return { values, status, errors };
}

// `cols` = kolom yang benar-benar ada di database (lihat V4_FIELDS).
export async function insertRecord(env, type, id, rec, cols) {
  const names = cols || Object.keys(SPECS[type].fields);
  const sql = `INSERT INTO ${SPECS[type].table} (id,${names.join(",")},status) VALUES (?,${names.map(() => "?").join(",")},?)`;
  await env.DB.prepare(sql).bind(id, ...names.map((n) => rec.values[n]), rec.status).run();
}
export async function updateRecord(env, type, id, rec, cols) {
  const names = cols || Object.keys(SPECS[type].fields);
  const sql = `UPDATE ${SPECS[type].table} SET ${names.map((n) => `${n}=?`).join(",")},status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`;
  return env.DB.prepare(sql).bind(...names.map((n) => rec.values[n]), rec.status, id).run();
}

// ---------- pemeta publik ----------
export function mapCompany(r) {
  return {
    id: r.id, name: r.name, category: r.category, description: r.description, initial: r.initial || "",
    year: r.year || "", founder: r.founder || "", products: r.products || "", logo_url: r.logo_url || "",
    cover_url: r.cover_url || "", country: r.country || "", founded_city: r.founded_city || "",
    headquarters: r.headquarters || "", website: r.website || "", story: r.story || "", key_facts: r.key_facts || "",
    business_model: r.business_model || "", sources: readSources(r.sources), featured: !!r.featured,
    ticker: r.ticker || "", sector: SECTOR_BY_SLUG[r.sector] ? r.sector : "", sector_name: SECTOR_BY_SLUG[r.sector]?.name || "",
    ownership: OWNERSHIP[r.ownership] ? r.ownership : "", ownership_label: OWNERSHIP[r.ownership] || "",
    parent: r.parent || "", brands: splitList(r.brands),
    created_at: r.created_at, updated_at: r.updated_at,
  };
}
/** YouTube Shorts (vertikal 9:16) dikenali dari bentuk tautannya: youtube.com/shorts/<id>. */
export const isShorts = (u) => /^https:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/[A-Za-z0-9_-]{11}/i.test(u || "");
export function mapVideo(r) {
  return {
    vertical: isShorts(r.url),
    id: r.id, title: r.title, company: r.company || "", category: r.category || "", description: r.description || "",
    url: r.url || "", thumbnail_url: r.thumbnail_url || "", duration: r.duration || "", featured: !!r.featured,
    tiktok_url: r.tiktok_url || "",
    published_at: r.published_at, created_at: r.created_at, updated_at: r.updated_at,
  };
}
export function allSources(r) {
  const list = readSources(r.sources);
  const src = r.source && hostOf(r.source) ? r.source : "";
  if (src && !list.some((s) => s.url === src)) list.unshift({ title: hostOf(src), url: src });
  return list;
}
/** Perkiraan waktu baca: ~200 kata per menit (pembaca umum, teks nonfiksi berbahasa Indonesia). */
export function readingStats(body) {
  const words = String(body || "").replace(/^\s*(##|-)\s+/gm, "").split(/\s+/).filter(Boolean).length;
  return { words, minutes: Math.max(1, Math.round(words / 200)) };
}

export function mapInsight(r, full = false) {
  const body = r.body || "";
  const rs = readingStats(body);
  const out = {
    reading_minutes: rs.minutes, word_count: rs.words,
    id: r.id, title: r.title, summary: r.summary || "", source: r.source && hostOf(r.source) ? r.source : "", sources: allSources(r),
    category: r.category || "", company: r.company || "", cover_url: r.cover_url || "",
    published_at: r.published_at, created_at: r.created_at, updated_at: r.updated_at || "",
  };
  if (full) out.body = body;
  else { out.body = body.slice(0, 600); out.truncated = body.length > 600; }
  return out;
}
