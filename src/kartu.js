// Kartu Facebook OnivLa: postingan gambar bergaya kartu berita (judul besar + penjelas + sumber) dari konten yang
// SUDAH TERBIT di OnivLa (profil perusahaan dan artikel). Agen menyusun teks kartu dari bahan itu saja; angka yang tidak
// ada di bahan ditandai dan kartu tidak bisa diposting sebelum teksnya dibetulkan. Semua kartu masuk antrean dan baru
// tayang setelah admin menekan "Posting ke Facebook" (gambar digambar di browser admin, lihat public/assets/kartu.js).
// Token Halaman hanya dari secret Cloudflare FB_PAGE_ID + FB_PAGE_TOKEN; tidak pernah di kode atau di data.
import { cleanText, hostOf, readSources } from "./util.js";
import { askJson, unverifiedNumbers } from "./article.js";
import { readJson, writeJson, logActivity } from "./kantor.js";

export const KARTU_KEY = "_system/fb-kartu.json";
export const KARTU_SET_KEY = "_system/fb-kartu-settings.json";
export const REVIEW_MS = 24 * 3600e3; // masa tinjau sebelum boleh diposting otomatis
const GAP_MS = 20 * 3600e3; // maks. 1 posting otomatis per hari
export const readKartuSettings = async (env) => ({ auto: true, ...(await readJson(env, KARTU_SET_KEY, {})) });
const FB_VERSION = "v23.0";
const MAX_ITEMS = 60;

export const temaKartu = (category) => {
  const c = String(category || "");
  if (/makan|minum|pangan|kuliner|ritel|retail|minimarket|supermarket|konsumen|consumer|rokok|tembakau|bumbu|susu/i.test(c)) return "pangan";
  if (/tambang|mining|batu ?bara|coal|energi|energy|minyak|\bgas\b|migas|nikel|mineral|emas|logam|listrik|pembangkit/i.test(c)) return "tambang";
  if (/bank|perbankan|keuangan|finansial|asuransi|pembiayaan|sekuritas|leasing/i.test(c)) return "bank";
  if (/teknologi|digital|internet|aplikasi|e-?commerce|telekomunikasi|startup|platform|fintech/i.test(c)) return "digital";
  return "kota";
};
const fixBrand = (s) => String(s || "").replace(/\bonivla\b/gi, "OnivLa");
const shortName = (n) => cleanText(String(n || "").replace(/^PT\.?\s+/i, "").replace(/\s+Tbk\.?$/i, "").replace(/\s*\(Persero\)/i, ""), 60);
const sourceLabel = (list) => {
  const names = list.map((s) => /wikipedia\.org$/.test(hostOf(s.url)) ? "Wikipedia" : hostOf(s.url) || cleanText(s.title, 40)).filter(Boolean);
  return [...new Set(names)].slice(0, 3).join(", ");
};
const parseSources = (raw) => readSources(raw).filter((s) => /^https:\/\//.test(s.url));
const upper = (s) => String(s || "").toUpperCase().replace(/\bONI[V]LA\b/g, "OnivLa");

export const LIMIT = { judul: 26, sub: 70, penjelas: 160, caption: 700 };
/** Batas panjang dan angka karangan: angka di teks kartu harus ada di bahan. */
const STOP = new Set(("dan di ke dari yang untuk dengan ini itu kini jadi menjadi para sang pt tbk the of " +
  "ganti nama dulu baru kisah sejak punya milik pemilik induk anak usaha perusahaan grup asal awal berawal sekarang lama").split(" ")); // kata netral
const kata = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s-]/g, " ").split(/[\s-]+/).filter((w) => w.length > 2 && !STOP.has(w));
/** Kata judul/subjudul kartu yang tidak ada di bahan (mis. "BERTUMBUH"): kartu tidak diposting otomatis sebelum dibetulkan. */
export function foreignWords(item) {
  const have = new Set(kata(item.material || ""));
  // singkatan nama perusahaan (Bank Central Asia → BCA) dan kode saham boleh dipakai di judul
  for (const n of [item.company, ...(String(item.material || "").match(/^Perusahaan: (.+)$/m) || []).slice(1)]) {
    const w = String(n || "").replace(/^PT\.?\s+/i, "").replace(/\s+Tbk\.?$/i, "").split(/\s+/).filter(Boolean);
    if (w.length > 1) have.add(w.map((x) => x[0]).join("").toLowerCase());
  }
  if (item.ticker) have.add(String(item.ticker).toLowerCase());
  const stem = (w) => w.replace(/(nya|kan|an|i)$/, "");
  const haveStem = new Set([...have].map(stem));
  return [...new Set(kata(`${item.judul} ${item.sub}`))].filter((w) => !have.has(w) && !haveStem.has(stem(w)));
}
export function checkText(item) {
  const text = [item.judul, item.sub, item.penjelas, item.caption].join("\n");
  return { unverified: unverifiedNumbers(text, item.material || ""), long: Object.entries(LIMIT).filter(([k, n]) => String(item[k] || "").length > n).map(([k]) => k), asing: item.material ? foreignWords(item) : [] };
}

async function material(env, kind, ref) {
  if (kind === "company") {
    const c = await env.DB.prepare("SELECT id, name, category, ticker, year, description, key_facts, story, sources, status FROM companies WHERE id=?").bind(ref).first();
    if (!c || c.status !== "published") throw Object.assign(new Error("Profil perusahaan tidak ditemukan atau belum terbit"), { status: 404 });
    const src = parseSources(c.sources);
    return { company: c.name, ticker: c.ticker || "", category: c.category || "", path: `/companies/${encodeURIComponent(c.id)}`, sources: src,
      text: [["Perusahaan", c.name], ["Kode saham", c.ticker], ["Kategori", c.category], ["Tahun berdiri", c.year], ["Ringkasan", c.description], ["Fakta kunci", c.key_facts], ["Kisah", cleanText(c.story, 3000)]]
        .filter(([, x]) => cleanText(String(x ?? ""), 10)).map(([k, x]) => `${k}: ${cleanText(String(x), 3000)}`).join("\n") };
  }
  if (kind === "insight") {
    const a = await env.DB.prepare("SELECT * FROM insights WHERE id=?").bind(ref).first();
    if (!a || a.status !== "published") throw Object.assign(new Error("Artikel tidak ditemukan atau belum terbit"), { status: 404 });
    const src = [...parseSources(a.sources), ...String(a.source || "").split(/\s+/).filter((u) => /^https:\/\//.test(u) && hostOf(u)).map((url) => ({ url, title: "" }))];
    return { company: a.company || "", ticker: "", category: a.category || "", path: `/insights/${encodeURIComponent(a.id)}`, sources: src,
      text: `Judul artikel: ${a.title}\n${a.company ? "Perusahaan: " + a.company + "\n" : ""}Isi: ${cleanText(a.body, 4000)}` };
  }
  throw Object.assign(new Error("Jenis bahan tidak dikenal"), { status: 400 });
}

const SYSTEM = `Kamu Admin sosmed OnivLa, situs kisah perusahaan Indonesia. Tulis teks KARTU BERITA untuk Halaman Facebook OnivLa
HANYA dari BAHAN yang diberikan. Jangan menambah fakta, angka, tahun, atau nama yang tidak ada di bahan. Bahasa Indonesia baku yang ringkas.
- judul: 2-4 kata, sangat singkat dan kuat (maks 26 huruf), tanpa titik. Contoh: "ADARO KINI ALAMTRI". Pakai kata yang ADA di bahan
  (nama, produk, fakta); jangan kata penilaian yang tidak ada di bahan seperti "bertumbuh", "sukses", "hebat", "melesat".
- sub: satu kalimat pendek yang menjelaskan judul (maks 70 huruf), tanpa titik di akhir.
- penjelas: 1-2 kalimat fakta pendukung (maks 160 huruf).
- caption: 2-3 kalimat untuk teks postingan Facebook (maks 600 huruf), boleh satu pertanyaan ajakan diskusi di akhir. Tanpa tagar.
Jangan memberi saran jual/beli saham. Tulis nama brand sebagai "OnivLa".`;
const SCHEMA = { type: "object", properties: { judul: { type: "string" }, sub: { type: "string" }, penjelas: { type: "string" }, caption: { type: "string" } }, required: ["judul", "sub", "penjelas", "caption"] };

/** Susun satu kartu (masuk antrean) dari profil/artikel terbit. */
export async function draftCard(env, { kind, ref }, now = Date.now()) {
  kind = kind === "insight" ? "insight" : "company"; ref = cleanText(String(ref || ""), 120);
  const m = await material(env, kind, ref);
  let j = null, err = "";
  try { j = await askJson(env, SYSTEM, `BAHAN:\n${m.text}`, { max: 900, temperature: 0.4, schema: SCHEMA }); } catch (e) { err = String(e && e.message || e).slice(0, 160); }
  const firstFact = String(m.text.match(/Fakta kunci: ([^\n]+)/)?.[1] || "").split(/(?<=\.)\s/)[0];
  const item = {
    id: `k-${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`, kind, ref, at: new Date(now).toISOString(), ready_at: new Date(now + REVIEW_MS).toISOString(), state: "antre",
    company: m.company, ticker: /^[A-Z]{4}$/.test(m.ticker) ? m.ticker : "", category: m.category, tema: temaKartu(m.category),
    judul: upper(cleanText(fixBrand(j?.judul || shortName(m.company)), 40)),
    sub: upper(cleanText(fixBrand(j?.sub || firstFact.replace(/\.$/, "")), 120)),
    penjelas: cleanText(fixBrand(j?.penjelas || ""), 240),
    caption: cleanText(fixBrand(j?.caption || ""), 900),
    sumber: sourceLabel(m.sources), sources: m.sources.slice(0, 3), path: m.path, material: m.text, ...(err ? { ai_error: err } : {}),
  };
  Object.assign(item, checkText(item));
  const all = await readJson(env, KARTU_KEY, []);
  all.unshift(item); await writeJson(env, KARTU_KEY, all.slice(0, MAX_ITEMS));
  await logActivity(env, "sosmed", `Kartu Facebook disiapkan: "${item.judul}" (${m.company || kind}).`).catch(() => {});
  return item;
}

/** Cron harian: satu kartu baru dari profil terbit yang belum pernah dibuatkan kartu (antrean tak lebih dari 5). */
export async function autoCards(env, { now = Date.now() } = {}) {
  if (!env.DB) return null;
  const all = await readJson(env, KARTU_KEY, []);
  if (all.filter((x) => x.state === "antre").length >= 5) return null;
  const done = new Set(all.map((x) => `${x.kind}:${x.ref}`));
  const cos = (await env.DB.prepare("SELECT id FROM companies WHERE status='published' ORDER BY updated_at DESC").all().catch(() => env.DB.prepare("SELECT id FROM companies WHERE status='published'").all())).results || [];
  const pick = cos.find((c) => !done.has(`company:${c.id}`));
  return pick ? draftCard(env, { kind: "company", ref: pick.id }, now) : null;
}

/** Teks postingan: caption + sumber + tautan OnivLa + tagar. */
export function postCaption(item, site) {
  const tags = ["#OnivLa", "#BisnisIndonesia", item.ticker && `#${item.ticker}`].filter(Boolean).join(" ");
  return [item.caption, item.sources && item.sources.length ? `Sumber: ${item.sources.map((s) => s.url).join(" · ")}` : "",
    site ? `Selengkapnya di OnivLa: ${site}${item.path}` : "", tags].filter(Boolean).join("\n\n").slice(0, 2000);
}

/** Unggah gambar kartu (JPEG) ke Halaman Facebook sebagai foto + caption. */
export async function postPhoto(env, jpeg, caption, f = fetch) {
  if (!env.FB_PAGE_ID || !env.FB_PAGE_TOKEN) throw Object.assign(new Error("Secret Cloudflare FB_PAGE_ID / FB_PAGE_TOKEN belum dipasang"), { status: 503 });
  const fd = new FormData();
  fd.append("source", new Blob([jpeg], { type: "image/jpeg" }), "kartu-onivla.jpg");
  fd.append("caption", caption); fd.append("published", "true"); fd.append("access_token", env.FB_PAGE_TOKEN);
  const r = await f(`https://graph.facebook.com/${FB_VERSION}/${encodeURIComponent(env.FB_PAGE_ID)}/photos`, { method: "POST", body: fd, signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error || !(j.post_id || j.id)) throw Object.assign(new Error(`Facebook menolak: ${(j.error && (j.error.error_user_msg || j.error.message)) || "HTTP " + r.status}`), { status: 502 });
  return String(j.post_id || j.id);
}

/** Kartu berikutnya yang boleh diposting otomatis: antre, tidak ditahan, lolos cek angka/panjang, lewat masa tinjau, dan
 * belum ada posting dalam 20 jam terakhir. Hasil {item} atau {item:null, reason}. */
export function nextAuto(all, settings, now = Date.now()) {
  if (!settings.auto) return { item: null, reason: "posting otomatis dimatikan" };
  const last = all.filter((x) => x.state === "terposting" && x.posted_at).map((x) => Date.parse(x.posted_at)).sort((a, b) => b - a)[0];
  if (last && now - last < GAP_MS) return { item: null, reason: "sudah ada posting dalam 20 jam terakhir" };
  const ok = all.filter((x) => x.state === "antre" && !x.hold && !(x.unverified || []).length && !(x.long || []).length && !(x.asing || []).length && x.judul && x.sub && x.caption
    && now >= Date.parse(x.ready_at || new Date(Date.parse(x.at) + REVIEW_MS).toISOString()));
  return ok.length ? { item: ok[ok.length - 1] } : { item: null, reason: "tidak ada kartu yang lolos masa tinjau 24 jam dan cek angka" };
}

/** /api/admin/facebook/kartu/next dan /done — dipakai GitHub Actions (token admin) untuk posting otomatis. */
export async function kartuAuto(request, env, path, now = Date.now()) {
  try {
    if (request.method !== "POST") throw Object.assign(new Error("Method not allowed"), { status: 405 });
    let b; try { b = await request.json(); } catch { b = {}; }
    const all = await readJson(env, KARTU_KEY, []);
    if (path.endsWith("/next")) {
      const r = nextAuto(all, await readKartuSettings(env), now);
      const site = String(env.SITE_URL || "").replace(/\/+$/, "");
      return json200(r.item ? { item: { ...view(r.item), post_caption: postCaption(r.item, site) } } : { item: null, reason: r.reason });
    }
    const it = all.find((x) => x.id === cleanText(String(b.id || ""), 40));
    if (!it) throw Object.assign(new Error("Kartu tidak ditemukan"), { status: 404 });
    if (it.state !== "antre") throw Object.assign(new Error(`Kartu berstatus ${it.state}`), { status: 409 });
    if (b.post_id && /^[0-9_]{3,64}$/.test(String(b.post_id))) {
      Object.assign(it, { state: "terposting", post_id: String(b.post_id), posted_at: new Date(now).toISOString(), by: "otomatis", error: "" });
      await logActivity(env, "sosmed", `Kartu "${it.judul}" diposting otomatis ke Facebook.`).catch(() => {});
    } else if (b.error) Object.assign(it, { state: "gagal", error: cleanText(String(b.error), 240) });
    else throw Object.assign(new Error("post_id atau error wajib"), { status: 400 });
    await writeJson(env, KARTU_KEY, all);
    return json200({ item: view(it) });
  } catch (e) { return new Response(JSON.stringify({ ok: false, error: String(e && e.message || e).slice(0, 300) }), { status: (e && e.status) || 500, headers: { "content-type": "application/json; charset=utf-8" } }); }
}

const PUBLIC_FIELDS = ["id", "kind", "ref", "at", "state", "company", "ticker", "category", "tema", "judul", "sub", "penjelas", "caption", "sumber", "unverified", "long", "post_id", "posted_at", "error", "ai_error", "ready_at", "hold", "by", "asing"];
const view = (x) => Object.fromEntries(PUBLIC_FIELDS.filter((k) => x[k] !== undefined).map((k) => [k, x[k]]));

/** /api/admin/facebook/kartu — GET daftar; POST {buat:{kind,ref}} | {id, action: simpan|buang|posting, ...}. */
export async function kartuAdmin(request, env, f = fetch) {
  try {
    const site = String(env.SITE_URL || "").replace(/\/+$/, "");
    if (request.method === "POST") {
      let b; try { b = await request.json(); } catch { b = {}; }
      if (b.buat) return json200({ item: view(await draftCard(env, b.buat)) });
      if (typeof b.auto === "boolean") { const st = await readKartuSettings(env); st.auto = b.auto; await writeJson(env, KARTU_SET_KEY, st); return json200({ settings: st }); }
      const all = await readJson(env, KARTU_KEY, []), it = all.find((x) => x.id === cleanText(String(b.id || ""), 40));
      if (!it) throw Object.assign(new Error("Kartu tidak ditemukan"), { status: 404 });
      if (it.state === "terposting") throw Object.assign(new Error("Kartu ini sudah diposting"), { status: 409 });
      if (it.state === "gagal" && b.action !== "buang" && b.action !== "lepas") it.state = "antre"; // dicoba lagi manual
      if (b.action === "simpan" || b.action === "posting") {
        for (const k of ["judul", "sub", "penjelas", "caption"]) if (typeof b[k] === "string") it[k] = cleanText(fixBrand(b[k]), k === "caption" ? 900 : 240);
        it.judul = upper(it.judul); it.sub = upper(it.sub);
        Object.assign(it, checkText(it));
      }
      if (b.action === "buang") it.state = "dibuang";
      if (b.action === "tahan") it.hold = true;
      if (b.action === "lepas") { it.hold = false; if (it.state === "gagal") it.state = "antre"; }
      if (b.action === "posting") {
        if (it.unverified.length) throw Object.assign(new Error(`Angka belum terverifikasi di teks kartu: ${it.unverified.join(", ")}. Betulkan dulu.`), { status: 422 });
        if (it.long.length) throw Object.assign(new Error(`Teks terlalu panjang: ${it.long.join(", ")}`), { status: 422 });
        const m = String(b.image || "").match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
        if (!m) throw Object.assign(new Error("Gambar kartu tidak terbaca"), { status: 400 });
        const jpeg = Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0));
        if (jpeg.length < 5000 || jpeg.length > 4e6) throw Object.assign(new Error("Ukuran gambar kartu tidak wajar"), { status: 400 });
        try { it.post_id = await postPhoto(env, jpeg, postCaption(it, site), f); it.state = "terposting"; it.posted_at = new Date().toISOString(); it.error = ""; }
        catch (e) { it.error = String(e.message).slice(0, 240); await writeJson(env, KARTU_KEY, all); throw e; }
        await logActivity(env, "sosmed", `Kartu "${it.judul}" diposting ke Facebook.`).catch(() => {});
      }
      if (!["simpan", "buang", "posting", "tahan", "lepas"].includes(b.action)) throw Object.assign(new Error("Aksi tidak dikenal"), { status: 400 });
      await writeJson(env, KARTU_KEY, all);
      return json200({ item: view(it) });
    }
    if (request.method !== "GET") throw Object.assign(new Error("Method not allowed"), { status: 405 });
    const all = await readJson(env, KARTU_KEY, []);
    const cos = env.DB ? ((await env.DB.prepare("SELECT id, name FROM companies WHERE status='published' ORDER BY name").all()).results || []) : [];
    return json200({ items: all.filter((x) => x.state !== "dibuang").slice(0, 20).map(view), settings: await readKartuSettings(env), next: nextAuto(all, await readKartuSettings(env)).reason || "", configured: !!(env.FB_PAGE_ID && env.FB_PAGE_TOKEN), companies: cos, site, page_url: env.FB_PAGE_ID ? `https://www.facebook.com/${env.FB_PAGE_ID}` : "" });
  } catch (e) { return new Response(JSON.stringify({ ok: false, error: String(e && e.message || e).slice(0, 300) }), { status: (e && e.status) || 500, headers: { "content-type": "application/json; charset=utf-8" } }); }
}
const json200 = (data) => new Response(JSON.stringify({ ok: true, data }), { headers: { "content-type": "application/json; charset=utf-8" } });
