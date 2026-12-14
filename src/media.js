// Media R2: unggah (dengan verifikasi magic bytes), sajikan (Range + ETag), daftar, hapus.
import { json, fail, MEDIA_KEY_RE } from "./util.js";
import { BASE_HEADERS } from "./security.js";

export const LIMITS = { image: 8 * 1024 * 1024, video: 25 * 1024 * 1024 };
const MULTIPART_OVERHEAD = 512 * 1024;

const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };
const MIME_BY_EXT = Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m]));

/** Tentukan tipe dari isi file (bukan dari header klien). */
export function sniff(b) {
  const ascii = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (brand === "avif" || brand === "avis") return "image/avif";
    if (brand === "qt  ") return "video/quicktime";
    // HEIC/HEIF (foto kamera ponsel) memakai kotak "ftyp" juga — jangan dikira MP4.
    if (/^(hei[cmsx]|hev[cmsx]|mif1|msf1)$/.test(brand)) return null;
    return "video/mp4";
  }
  return null;
}

export async function uploadMedia(request, env, url) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > LIMITS.video + MULTIPART_OVERHEAD) return fail(`Berkas terlalu besar. Maksimum gambar ${LIMITS.image / 1048576} MB, video ${LIMITS.video / 1048576} MB`, 413);
  let form;
  try { form = await request.formData(); } catch { return fail("Form unggahan tidak valid"); }
  const file = form.get("file");
  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") return fail("Field file wajib diisi");
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const type = sniff(head);
  if (!type) return fail("Tipe berkas tidak diizinkan (JPEG, PNG, WebP, AVIF, MP4, WebM, MOV)", 415);
  const isVideo = type.startsWith("video/");
  const max = isVideo ? LIMITS.video : LIMITS.image;
  if (file.size > max) return fail(`Berkas terlalu besar. Maksimum ${max / 1048576} MB untuk ${isVideo ? "video" : "gambar"}`, 413);
  const key = `${isVideo ? "videos" : "images"}/${crypto.randomUUID()}.${EXT[type]}`;
  await env.MEDIA.put(key, file, { httpMetadata: { contentType: type, cacheControl: "public, max-age=31536000, immutable" } });
  return json({ ok: true, key, path: `/media/${key}`, url: `${url.origin}/media/${key}`, content_type: type, size: file.size }, 201);
}

export async function serveMedia(request, env, key) {
  if (!MEDIA_KEY_RE.test(key)) return fail("Media tidak valid", 400);
  const head = await env.MEDIA.head(key);
  if (!head) return fail("Media tidak ditemukan", 404);
  const ext = key.split(".").pop();
  const base = {
    ...BASE_HEADERS,
    "content-type": MIME_BY_EXT[ext] || "application/octet-stream",
    "cache-control": "public, max-age=31536000, immutable",
    "accept-ranges": "bytes",
    etag: head.httpEtag,
    "cross-origin-resource-policy": "same-origin",
  };
  const inm = request.headers.get("if-none-match") || "";
  if (inm && (inm.trim() === "*" || inm.split(",").some((t) => t.trim().replace(/^W\//, "") === head.httpEtag))) return new Response(null, { status: 304, headers: base });

  const size = head.size;
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (m && (m[1] || m[2])) {
    let start, end;
    if (!m[1]) { start = Math.max(0, size - Number(m[2])); end = size - 1; }
    else { start = Number(m[1]); end = m[2] ? Math.min(size - 1, Number(m[2])) : size - 1; }
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${size}` } });
    const obj = await env.MEDIA.get(key, { range: { offset: start, length: end - start + 1 } });
    if (!obj) return fail("Media tidak ditemukan", 404);
    return new Response(request.method === "HEAD" ? null : obj.body, {
      status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) },
    });
  }
  if (request.method === "HEAD") return new Response(null, { headers: { ...base, "content-length": String(size) } });
  const obj = await env.MEDIA.get(key);
  if (!obj) return fail("Media tidak ditemukan", 404);
  return new Response(obj.body, { headers: { ...base, "content-length": String(size) } });
}

export async function listMedia(env, url) {
  const prefix = url.searchParams.get("prefix") === "videos/" ? "videos/" : "images/";
  const cursor = url.searchParams.get("cursor") || undefined;
  const res = await env.MEDIA.list({ prefix, limit: 60, cursor });
  return json({
    ok: true,
    data: res.objects.map((o) => ({ key: o.key, path: `/media/${o.key}`, size: o.size, uploaded: o.uploaded })),
    cursor: res.truncated ? res.cursor : null,
  });
}

/** Hapus media; tolak bila masih dipakai konten kecuali ?force=1. */
export async function deleteMedia(env, key, force) {
  if (!MEDIA_KEY_RE.test(key)) return fail("Media tidak valid", 400);
  if (!force) {
    const like = `%${key}%`;
    const used = await env.DB.prepare(
      `SELECT 'companies' AS t, id FROM companies WHERE logo_url LIKE ?1 OR cover_url LIKE ?1
       UNION ALL SELECT 'videos', id FROM videos WHERE url LIKE ?1 OR thumbnail_url LIKE ?1
       UNION ALL SELECT 'insights', id FROM insights WHERE cover_url LIKE ?1 OR body LIKE ?1 LIMIT 5`
    ).bind(like).all();
    if ((used.results || []).length) return json({ ok: false, error: "Media masih dipakai konten", used_by: used.results }, 409);
  }
  await env.MEDIA.delete(key);
  return json({ ok: true });
}
