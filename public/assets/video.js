/* Halaman video /originals/:id: pemutar YouTube (privacy-enhanced) dimuat hanya saat tombol putar ditekan,
   thumbnail resolusi tinggi bila tersedia, dan tombol Bagikan. Tanpa JavaScript tautan "putar" membuka YouTube. */
(() => {
  "use strict";
  const { h } = window.OnivLa;

  const box = document.querySelector(".vplayer[data-yt]");
  if (box) {
    const id = box.dataset.yt;
    const play = box.querySelector(".vplay");
    play.addEventListener("click", (e) => {
      if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
      e.preventDefault();
      box.classList.add("playing");
      box.replaceChildren(h("iframe", {
        src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`,
        title: box.dataset.title || "Video OnivLa Originals",
        allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin",
      }));
    });
  }

  // Thumbnail YouTube 1280px (maxresdefault) hanya dipakai bila benar-benar ada (YouTube membalas gambar 120px bila tidak).
  const img = document.querySelector(".vplayer img[data-hi]");
  if (img) {
    const hi = new Image();
    // Shorts (data-portrait): hanya dipakai bila gambarnya benar-benar potret; placeholder YouTube berukuran 120×90.
    hi.onload = () => { if (img.dataset.portrait ? hi.naturalHeight > hi.naturalWidth && hi.naturalWidth >= 180 : hi.naturalWidth > 200) img.src = hi.src; };
    hi.src = img.dataset.hi;
  }

  const share = document.getElementById("share");
  if (share && (navigator.share || navigator.clipboard)) {
    share.hidden = false;
    share.addEventListener("click", async () => {
      const data = { title: document.title, url: location.href.split("?")[0] };
      try {
        if (navigator.share) await navigator.share(data);
        else { await navigator.clipboard.writeText(data.url); share.textContent = "Tautan disalin ✓"; setTimeout(() => { share.textContent = "Bagikan"; }, 2500); }
      } catch { /* dibatalkan pengguna */ }
    });
  }
})();
