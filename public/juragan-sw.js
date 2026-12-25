// Juragan Saham tanpa internet. Halaman dan kode selalu diambil dari internet dulu; simpanan hanya dipakai kalau internet putus.
// API (papan peringkat, Bursa Pemain) sengaja tidak pernah disimpan. Dirakit oleh scripts/build-game.mjs.
const NAMA = "juragan-c1ad9ed5", INTI = ["/juragan","/juragan-aset/game.css?v=d00cb22f","/juragan-aset/game.js?v=9a49c409"], GAMBAR = ["/juragan-aset/gambar/alvino-bingung-1.webp","/juragan-aset/gambar/alvino-bingung-2.webp","/juragan-aset/gambar/alvino-bingung-3.webp","/juragan-aset/gambar/alvino-bingung.webp","/juragan-aset/gambar/alvino-diam-1.webp","/juragan-aset/gambar/alvino-diam-2.webp","/juragan-aset/gambar/alvino-diam-3.webp","/juragan-aset/gambar/alvino-diam.webp","/juragan-aset/gambar/alvino-hp-1.webp","/juragan-aset/gambar/alvino-hp-2.webp","/juragan-aset/gambar/alvino-hp-3.webp","/juragan-aset/gambar/alvino-hp.webp","/juragan-aset/gambar/alvino-kerja-1.webp","/juragan-aset/gambar/alvino-kerja-2.webp","/juragan-aset/gambar/alvino-kerja-3.webp","/juragan-aset/gambar/alvino-kerja.webp","/juragan-aset/gambar/alvino-lemas-1.webp","/juragan-aset/gambar/alvino-lemas-2.webp","/juragan-aset/gambar/alvino-lemas-3.webp","/juragan-aset/gambar/alvino-lemas.webp","/juragan-aset/gambar/alvino-naik-1.webp","/juragan-aset/gambar/alvino-naik-2.webp","/juragan-aset/gambar/alvino-naik-3.webp","/juragan-aset/gambar/alvino-naik.webp","/juragan-aset/gambar/alvino-tunjuk-1.webp","/juragan-aset/gambar/alvino-tunjuk-2.webp","/juragan-aset/gambar/alvino-tunjuk-3.webp","/juragan-aset/gambar/alvino-tunjuk.webp","/juragan-aset/gambar/alvino-turun-1.webp","/juragan-aset/gambar/alvino-turun-2.webp","/juragan-aset/gambar/alvino-turun-3.webp","/juragan-aset/gambar/alvino-turun.webp","/juragan-aset/gambar/alvino-uang-1.webp","/juragan-aset/gambar/alvino-uang-2.webp","/juragan-aset/gambar/alvino-uang-3.webp","/juragan-aset/gambar/alvino-uang.webp","/juragan-aset/gambar/barang-heli.webp","/juragan-aset/gambar/barang-jam.webp","/juragan-aset/gambar/barang-jet.webp","/juragan-aset/gambar/barang-keluarga.webp","/juragan-aset/gambar/barang-kiriman.webp","/juragan-aset/gambar/barang-koper.webp","/juragan-aset/gambar/barang-motor.webp","/juragan-aset/gambar/barang-pulau.webp","/juragan-aset/gambar/barang-roket.webp","/juragan-aset/gambar/barang-rumah.webp","/juragan-aset/gambar/barang-sport.webp","/juragan-aset/gambar/barang-tv.webp","/juragan-aset/gambar/barang-yacht.webp","/juragan-aset/gambar/kantor-0a.webp","/juragan-aset/gambar/kantor-0b.webp","/juragan-aset/gambar/kantor-1a.webp","/juragan-aset/gambar/kantor-1b.webp","/juragan-aset/gambar/kantor-2a.webp","/juragan-aset/gambar/kantor-2b.webp","/juragan-aset/gambar/kantor-3a.webp","/juragan-aset/gambar/kantor-3b.webp","/juragan-aset/gambar/kantor-4a.webp","/juragan-aset/gambar/kantor-4b.webp","/juragan-aset/gambar/kantor-5a.webp","/juragan-aset/gambar/kantor-5b.webp","/juragan-aset/gambar/kantor-6a.webp","/juragan-aset/gambar/kantor-6b.webp","/juragan-aset/gambar/kantor-7a.webp","/juragan-aset/gambar/kantor-7b.webp","/juragan-aset/gambar/latar-energi1.webp","/juragan-aset/gambar/latar-energi2.webp","/juragan-aset/gambar/latar-gaya1.webp","/juragan-aset/gambar/latar-gaya2.webp","/juragan-aset/gambar/latar-infra1.webp","/juragan-aset/gambar/latar-infra2.webp","/juragan-aset/gambar/latar-jalan.webp","/juragan-aset/gambar/latar-logistik1.webp","/juragan-aset/gambar/latar-logistik2.webp","/juragan-aset/gambar/latar-pabrik1.webp","/juragan-aset/gambar/latar-pabrik2.webp","/juragan-aset/gambar/latar-pangan1.webp","/juragan-aset/gambar/latar-pangan2.webp","/juragan-aset/gambar/latar-properti1.webp","/juragan-aset/gambar/latar-properti2.webp","/juragan-aset/gambar/latar-sehat1.webp","/juragan-aset/gambar/latar-sehat2.webp","/juragan-aset/gambar/latar-tambang1.webp","/juragan-aset/gambar/latar-tambang2.webp","/juragan-aset/gambar/latar-teknologi1.webp","/juragan-aset/gambar/latar-teknologi2.webp","/juragan-aset/gambar/latar-uang1.webp","/juragan-aset/gambar/latar-uang2.webp"];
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
