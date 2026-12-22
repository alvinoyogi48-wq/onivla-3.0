# Panduan kerja OnivLa

## Video perusahaan ("konten kayak biasanya")
Pemilik menyukai gaya episode PIK 2 dan meminta semua video berikutnya dibuat seperti itu.

1. **Setiap klip menampilkan apa yang sedang diucapkan narasi.** Pecah narasi per kalimat atau frasa, lalu buat adegan khusus untuk isinya
   (contoh: "beraset 33 triliun" = tumpukan uang; "pabrik kaleng" = kaleng di ban berjalan; "membeli 80%" = grafik naik ke 80%).
2. **Jangan pakai pembuka templat** Alvino melambai di depan papan nama. Detik 0 langsung menampilkan isi kalimat pertama.
3. **Grafik seperti Fore Coffee dan PIK 2:** mesin 3D kartun di `video/`, bukan animasi UI. Tokoh besar dan dekat, lantai dan dinding bertekstur,
   bangunan punya detail (balkon, bingkai jendela, atap), langit terlihat.
4. **Garis tepi harus utuh.** Undakan tipis pada benda bulat membuat garis putus-putus; pakai satu badan halus dan lukis garisnya di tekstur.
5. Perubahan gambar jatuh tepat saat katanya diucapkan. Tidak ada gambar diam lebih dari sekitar 3 detik.
6. Bingkai terakhir sama dengan bingkai pertama supaya video mulus saat berulang.
7. Subtitle tidak boleh menimpa papan atau tulisan di adegan (`suby` per segmen).
8. Baju Alvino mengikuti tempat dan isi narasi (otomatis lewat `video/tools/baju.mjs`, atau `baju` per klip di `episode.json`); pembuka dan
   penutup memakai jaket hitam khasnya. Selain baju, jangan mengubah karakter Alvino (wajah, rambut, topi, bendera), jangan memberi label nama, jangan memakai logo merek, jangan mengarang data.
9. Periksa contoh gambar di ukuran penuh sebelum render, lalu cek hasil akhirnya sebelum dikirim.

Alur: profil bersumber -> naskah -> pemilik merekam di ElevenLabs -> adegan khusus -> contoh gambar -> render -> cek -> kirim.
Adegan khusus disimpan di `video/episode/<id perusahaan>/` dan dipakai otomatis oleh mesin (lewat chat maupun tombol "Buat sekarang"):
- `episode.json`: daftar klip; `mulai` dan `peristiwa.saat` berisi frasa yang diucapkan narasi, jadi waktunya mengikuti rekaman apa pun.
- `adegan.js`: isi dunianya. Fungsi yang wajib ada: lihat `video/web/episode-kosong.js`. Contoh lengkap: `video/episode/pantai-indah-kapuk-dua/`.
- Bila satu frasa tidak ada di narasi, mesin memakai adegan bawaan. Perusahaan tanpa folder episode juga memakai adegan bawaan.

## Aturan umum
- Tulis selalu "OnivLa". Balas dengan bahasa Indonesia santai.
- Minta persetujuan sebelum menggabungkan ke `main`, karena `main` langsung tayang.
