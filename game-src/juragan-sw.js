// Juragan Saham tanpa internet. Halaman dan kode selalu diambil dari internet dulu; simpanan hanya dipakai kalau internet putus.
// API (papan peringkat, Bursa Pemain) sengaja tidak pernah disimpan. Dirakit oleh scripts/build-game.mjs.
const NAMA = "juragan-__VERSI__", INTI = __INTI__, GAMBAR = __GAMBAR__;
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(NAMA).then((c) => c.addAll(INTI))); });
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  const c = await caches.open(NAMA);
  // Gambar dari versi sebelumnya dipindah supaya tidak diunduh ulang.
  for (const k of await caches.keys()) if (k.startsWith("juragan-") && k !== NAMA) {
    const l = await caches.open(k);
    for (const r of await l.keys()) if (GAMBAR.includes(new URL(r.url).pathname) && !(await c.match(r))) { const x = await l.match(r); if (x) await c.put(r, x); }
    await caches.delete(k);
  }
  await self.clients.claim();
})()));
self.addEventListener("message", (e) => { if (e.data === "simpan-gambar") e.waitUntil((async () => { const c = await caches.open(NAMA); for (const u of GAMBAR) if (!(await c.match(u))) await c.add(u).catch(() => {}); })()); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const halaman = e.request.mode === "navigate";
  if (halaman ? u.pathname !== "/juragan" : !/^\/(juragan-aset|assets)\//.test(u.pathname)) return;
  const kunci = halaman ? "/juragan" : e.request;
  e.respondWith((async () => {
    const c = await caches.open(NAMA), ada = await c.match(kunci);
    if (ada && !halaman && /^\/juragan-aset\/gambar\//.test(u.pathname)) return ada;
    try { const r = await fetch(e.request); if (r.ok && !r.redirected) e.waitUntil(c.put(kunci, r.clone())); return r; }
    catch (x) { if (ada) return ada; throw x; }
  })());
});
