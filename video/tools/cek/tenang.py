#!/usr/bin/env python3
"""tenang.py — pemeriksaan gerak untuk gaya OnivLa yang tenang (pengganti patokan Shorts cepat di pratinjau admin).

Cara ukurnya sama dengan smooth_camera.py dan still_frame.py (WinkLore/ricksclips-style-shorts, MIT), tetapi patokannya
untuk video yang sengaja tenang: kamera bergerak pelan dan halus, tanpa potongan tiap setengah detik.

  python3 tenang.py kamera <video.mp4> [--job job.json] [--teks subs.ass.teks.json]   -> Kamera halus (momen letupan & animasi teks disengaja dikecualikan): goyangan, zoom mendadak, kamera diam total, gerak jalan-berhenti
  python3 tenang.py gerak  <video.mp4>   -> Gerak gambar: bagian yang benar-benar mati (gambar hampir tidak berubah)

Yang dianggap masalah (keluar dengan kode 1):
  kamera: goyangan bolak-balik (sama seperti aslinya); zoom mendadak > 0,9 %/frame (sama); kamera diam total > 20 frame
          (aslinya 13; layar polos memang sedikit titik ukur); gerak jalan-berhenti = puncak kecepatan kedua yang
          lembahnya turun >= 15 % dari puncak (riak kecil dari tokoh bergoyang/lampu berkedip tidak dihitung).
  gerak:  2 detik berturut-turut dengan perubahan gambar < 1,6 (gambar hampir mati), atau 3 detik pertama rata-rata < 2,0
          (pembuka harus terasa bergerak). Patokan Shorts cepat (median 12 di 3 detik pertama) tidak dipakai.
Baris terakhir: LOLOS atau PERLU PERBAIKAN: <alasan>.
"""
import subprocess, sys
import numpy as np


def acara(job):
    """Frame yang sengaja "meletup" (bukan gerak kamera): pergantian adegan + kilat putih, dan saat nama/ikon/papan muncul.
    Sama seperti --freeze di still_frame.py: momen yang disengaja dikecualikan dari penilaian kamera."""
    import json
    if not job: return set()
    try: segs = json.load(open(job, encoding="utf-8")).get("segs", [])
    except Exception: return set()
    E = set()
    for s in segs:
        a, b = int(s["a"]), int(s["b"]); E.update(range(a - 2, a + 11))
        us = list(s.get("ev") or []) + (list(s.get("reveal") or []) if s.get("board") else []) + (list(s.get("keys") or []) if s.get("kind") in ("tambang", "layanan") else [])
        if s.get("kind") == "produk": us += [0.33, 0.5, 0.67]
        if s.get("kind") == "ekspor": us += [0.55, 0.62, 0.68, 0.74, 0.8, 0.86, 0.92]  # bola dunia muncul (u 0,55) lalu titik negara satu per satu (story.js)
        for u in us: f = int(round(a + float(u) * (b - a))); E.update(range(f - 4, f + 21))
    return E


def teks(path):
    """Frame animasi teks besar (judul pembuka meletup, kata kinetik) dari subs.py: gerak teks, bukan gerak kamera."""
    import json
    try: return {f for a, b in json.load(open(path)) for f in range(int(a * 30) - 1, int(b * 30) + 3)}
    except Exception: return set()


def kamera(v, job=None, tk=None):
    import cv2
    cap = cv2.VideoCapture(v); ok, fr = cap.read()
    if not ok: print("tidak bisa dibaca:", v); sys.exit(2)
    SW = 540; K = 1080 / SW
    grey = lambda f: cv2.resize(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (SW, int(f.shape[0] * SW / f.shape[1])), interpolation=cv2.INTER_AREA)
    prev = grey(fr); T, Z, CUT = [], [], []
    while True:
        ok, fr = cap.read()
        if not ok: break
        cur = grey(fr); t = (0.0, 0.0); z = 0.0; cut = float(np.abs(cur.astype(np.float32) - prev).mean()) > 30
        if not cut:
            pts = cv2.goodFeaturesToTrack(prev, 600, 0.01, 7)
            if pts is not None and len(pts) > 20:
                nx, st, _ = cv2.calcOpticalFlowPyrLK(prev, cur, pts, None, winSize=(21, 21), maxLevel=3)
                m = st.ravel() == 1
                if m.sum() > 20:
                    M, _ = cv2.estimateAffinePartial2D(pts[m], nx[m], method=cv2.RANSAC, ransacReprojThreshold=1.0)
                    if M is not None:
                        c = np.array([SW / 2, prev.shape[0] / 2, 1.0]); d = M @ c - c[:2]
                        t = (float(d[0]) * K, float(d[1]) * K); z = (float(np.hypot(M[0, 0], M[1, 0])) - 1) * 100
        T.append(t); Z.append(z); CUT.append(cut); prev = cur
    T = np.array(T); Z = np.array(Z); CUT = np.array(CUT); n = len(T)
    E = acara(job) | (teks(tk) if tk else set()); ex = np.array([(k + 1) in E for k in range(n)], bool)  # T[k] = gerak dari frame k ke k+1
    speed = np.hypot(T[:, 0], T[:, 1]) + np.abs(Z) / 100 * 540
    if ex.any() and not ex.all():  # di momen letupan, kecepatan kamera diisi garis lurus dari sebelum ke sesudahnya
        ok_i = np.where(~ex)[0]; speed = speed.copy(); speed[ex] = np.interp(np.where(ex)[0], ok_i, speed[ok_i])
    dead, longest, i = speed < 0.3, 0, 0
    while i < n:
        if dead[i] and not CUT[i]:
            j = i
            while j + 1 < n and dead[j + 1] and not CUT[j + 1]: j += 1
            longest = max(longest, j - i + 1); i = j + 1
        else: i += 1
    shakes = [k + 1 for k in range(1, n - 1) if not (CUT[k] or CUT[k + 1] or ex[k]) and float(np.hypot(*(T[k] - T[k - 1]))) > 4.0
              and np.dot(T[k - 1], T[k]) < 0 and min(np.hypot(*T[k - 1]), np.hypot(*T[k])) > 1.0]
    zooms = [k + 1 for k in range(1, n) if abs(Z[k] - Z[k - 1]) > 0.9 and not CUT[k] and not CUT[k - 1] and not ex[k] and not ex[k - 1]]
    # dihaluskan 15 frame (0,5 dtk): gerak kamera gaya tenang berlangsung 4-10 dtk; letupan/ikon singkat di layar bukan gerak kamera
    sm = np.convolve(speed, np.ones(15) / 15, mode="same")
    stopgo, i = [], 0
    while i < n:
        if sm[i] > 1.0:
            j = i
            while j + 1 < n and sm[j + 1] > 1.0: j += 1
            seg = sm[i:j + 1]
            if len(seg) >= 9:
                top = seg.max(); mx = [q for q in range(1, len(seg) - 1) if seg[q] >= seg[q - 1] and seg[q] > seg[q + 1] and seg[q] > 0.6 * top]
                # puncak berikutnya baru dihitung terpisah bila lembah di antaranya turun >= 15 % dari puncak gerakan (prominence)
                peaks, last = (1, mx[0]) if mx else (0, None)
                for q in mx[1:]:
                    if min(seg[last], seg[q]) - seg[last:q + 1].min() >= 0.15 * top: peaks += 1; last = q
                    elif seg[q] > seg[last]: last = q
                if peaks > 1: stopgo.append((i + 1, j + 1, peaks))
            i = j + 1
        else: i += 1
    still = 100 * float((speed < 1.5).mean())
    print(f"{v}: {n + 1} frame · diam {still:.0f} % · kamera diam total terlama {longest} f (maks. 20)")
    print(f"  goyangan: {len(shakes)} {shakes[:10]} · zoom mendadak: {len(zooms)} {zooms[:10]} · jalan-berhenti: {stopgo[:6]}")
    fails = []
    if shakes: fails.append(f"{len(shakes)} goyangan")
    if zooms: fails.append(f"{len(zooms)} zoom mendadak")
    if longest > 20: fails.append(f"kamera diam total {longest} frame")
    if stopgo: fails.append(f"{len(stopgo)} gerak jalan-berhenti")
    print("LOLOS" if not fails else "PERLU PERBAIKAN: " + "; ".join(fails))
    return 1 if fails else 0


def gerak(v):
    FPS, W, H = 15, 135, 240
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", v, "-vf", f"fps={FPS},scale={W}:{H},format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
    F = np.frombuffer(b, np.uint8).reshape(-1, H, W).astype(np.float32)
    d = np.minimum(np.abs(F[1:] - F[:-1]).mean(axis=(1, 2)), 30.0)
    win = [float(d[i:i + FPS].mean()) for i in range(0, len(d) - FPS + 1, FPS)]
    mati, run = [], 0
    for i, x in enumerate(win):
        run = run + 1 if x < 1.6 else 0
        if run == 2: mati.append(i - 1)
    awal = float(np.mean(win[:3])) if win else 0.0
    print(f"{v}: per detik " + " ".join(f"{i}:{x:.1f}" for i, x in enumerate(win)))
    print(f"  3 detik pertama rata-rata {awal:.1f} (min. 2,0) · bagian mati (2 dtk < 1,6): {mati}")
    fails = []
    if mati: fails.append(f"{len(mati)} bagian gambar mati (detik {', '.join(str(x) for x in mati[:5])})")
    if awal < 2.0: fails.append("pembuka kurang bergerak")
    print("LOLOS" if not fails else "PERLU PERBAIKAN: " + "; ".join(fails))
    return 1 if fails else 0


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("kamera", "gerak"): print(__doc__); sys.exit(2)
    job = sys.argv[sys.argv.index("--job") + 1] if "--job" in sys.argv else None
    tk = sys.argv[sys.argv.index("--teks") + 1] if "--teks" in sys.argv else None
    sys.exit(kamera(sys.argv[2], job, tk) if sys.argv[1] == "kamera" else gerak(sys.argv[2]))
