// Service worker Admin Studio (aplikasi OnivLa Studio di layar utama).
// Sengaja TIDAK menyimpan data admin di cache: semua permintaan langsung ke server.
// Hanya menampilkan pesan offline bila halaman admin dibuka tanpa internet.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OnivLa Studio</title><body style="background:#101010;color:#eee;font:16px system-ui;padding:32px"><h1>Tidak ada internet</h1><p>OnivLa Studio butuh koneksi. Sambungkan internet lalu buka ulang aplikasi.</p></body></html>',
    { headers: { "content-type": "text/html; charset=utf-8" } })));
});
