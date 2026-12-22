// Dipakai bila video tidak punya adegan khusus. run.mjs menyalin berkas ini, atau video/episode/<id>/adegan.js, menjadi web/episode.js.
// Fungsi yang diekspor adegan khusus (S = klip, S.ep = kode klipnya, f = nomor frame):
export const zona = (S) => 'EP';                 // kode lokasi; pindah lokasi = kilat putih tipis
export const cahaya = (S, L) => L.day;           // L: day, retro, golden, night, server
export const bangun = (ctx, alat) => () => {};   // membangun dunia; mengembalikan fungsi pembaruan (W, f), keadaan ada di W.ep
export const keadaan = (S, f) => ({});
export const kamera = (S, f) => ({ pos: [0, 3, 12], look: [0, 2, 0], fov: 45, roll: 0, shadowAt: [0, 0, 0] });
export const tokoh = (S, f, T) => [];
export const efek = (S, f, T) => [];
export const lensa = (S, f) => ({ focus: 10, cinf: 0 });
