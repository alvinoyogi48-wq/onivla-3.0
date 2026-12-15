// Autentikasi satu admin: Bearer ADMIN_TOKEN atau cookie sesi HttpOnly bertanda-tangan (HMAC).
// Percobaan gagal dibatasi per IP lewat tabel D1 auth_attempts.
const enc = new TextEncoder();
const SESSION_SECONDS = 8 * 3600;
/** "Ingat HP ini": 30 hari. Semua sesi otomatis batal bila ADMIN_TOKEN diganti (tanda tangan memakai token). */
export const REMEMBER_SECONDS = 30 * 86400;
const WINDOW_SECONDS = 15 * 60;
const MAX_FAILURES = 8;

export const MIN_TOKEN_LENGTH = 24;
export function secretConfigured(env) {
  return typeof env.ADMIN_TOKEN === "string" && env.ADMIN_TOKEN.length >= MIN_TOKEN_LENGTH;
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}
function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Bandingkan token tanpa membocorkan panjang (keduanya di-HMAC ke 32 byte). */
export async function tokenMatches(input, secret) {
  const [x, y] = await Promise.all([hmac("onivla-compare", String(input)), hmac("onivla-compare", secret)]);
  return equalBytes(x, y);
}

export function cookieName(url) { return url.protocol === "https:" ? "__Host-onivla_session" : "onivla_session"; }

export async function makeSessionValue(env, now = Date.now(), seconds = SESSION_SECONDS) {
  const exp = Math.floor(now / 1000) + seconds;
  const sig = b64u(await hmac(env.ADMIN_TOKEN, `session:${exp}`));
  return { value: `${exp}.${sig}`, maxAge: seconds };
}
async function sessionValid(env, value, now = Date.now()) {
  const m = /^(\d{9,12})\.([A-Za-z0-9_-]{43})$/.exec(value || "");
  if (!m || Number(m[1]) < Math.floor(now / 1000)) return false;
  const expected = b64u(await hmac(env.ADMIN_TOKEN, `session:${m[1]}`));
  return equalBytes(enc.encode(expected), enc.encode(m[2]));
}

function readCookie(request, name) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return "";
}

export function sessionCookie(url, value, maxAge) {
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `${cookieName(url)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export function clientIp(request) { return request.headers.get("cf-connecting-ip") || "unknown"; }

export async function isLimited(env, ip) {
  try {
    const row = await env.DB.prepare("SELECT count, window_start FROM auth_attempts WHERE key = ?").bind(ip).first();
    const now = Math.floor(Date.now() / 1000);
    return !!row && now - row.window_start <= WINDOW_SECONDS && row.count >= MAX_FAILURES;
  } catch (e) { console.error("auth rate-limit read failed", e); return false; }
}
export async function recordFailure(env, ip) {
  try {
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare(
      `INSERT INTO auth_attempts (key, count, window_start) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN ? - window_start > ? THEN 1 ELSE count + 1 END,
         window_start = CASE WHEN ? - window_start > ? THEN ? ELSE window_start END`
    ).bind(ip, now, now, WINDOW_SECONDS, now, WINDOW_SECONDS, now).run();
  } catch (e) { console.error("auth rate-limit write failed", e); }
}
export async function clearFailures(env, ip) {
  try { await env.DB.prepare("DELETE FROM auth_attempts WHERE key = ?").bind(ip).run(); } catch (e) { console.error(e); }
}

/**
 * Hasil: { ok, via, badBearer }.
 * Untuk cookie pada metode mengubah data, wajib Origin yang sama (perlindungan CSRF).
 */
export async function authenticate(request, env, url) {
  if (!secretConfigured(env)) return { ok: false };
  const header = request.headers.get("authorization") || "";
  if (header.startsWith("Bearer ")) {
    const ok = await tokenMatches(header.slice(7), env.ADMIN_TOKEN);
    return ok ? { ok: true, via: "bearer" } : { ok: false, badBearer: true };
  }
  const cookie = readCookie(request, cookieName(url));
  if (cookie && (await sessionValid(env, cookie))) {
    const method = request.method.toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      const origin = request.headers.get("origin");
      if (!origin || origin !== url.origin) return { ok: false, csrf: true };
    }
    return { ok: true, via: "cookie" };
  }
  return { ok: false };
}
