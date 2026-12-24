// Header keamanan. Nilai CSP harus identik dengan public/_headers (dicek oleh test).
export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; media-src 'self' https:; " +
  "font-src 'self'; frame-src https://www.youtube-nocookie.com; connect-src 'self'; object-src 'none'; " +
  "base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

// Alamat lain yang boleh memanggil /api/game/* (halaman gamenya diteruskan dari sini, lihat netlify-saham/).
export const SITUS_GAME = ["https://onivla-saham.netlify.app"];
export const asalGame = (request, url) => { const o = request.headers.get("origin"); return !o || o === url.origin || SITUS_GAME.includes(o); };
export function denganCors(request, res) {
  const o = request.headers.get("origin"), r = new Response(res.body, res);
  r.headers.append("vary", "Origin");
  if (SITUS_GAME.includes(o)) for (const [k, v] of [["access-control-allow-origin", o], ["access-control-allow-methods", "GET, POST"], ["access-control-allow-headers", "content-type, x-pemain"], ["access-control-max-age", "86400"], ["access-control-expose-headers", "retry-after"]]) r.headers.set(k, v);
  return r;
}

export const BASE_HEADERS = {
  "content-security-policy": CSP,
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "x-frame-options": "DENY",
};

export function withHeaders(res, extra = {}) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries({ ...BASE_HEADERS, ...extra })) if (!r.headers.has(k) || k in extra) r.headers.set(k, v);
  return r;
}
