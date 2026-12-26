"""Musik + SFX sintetis untuk video perusahaan OnivLa. Membaca job.json (frames + segmen), menulis music.wav dan sfx.wav.
python3 audio.py <job.json> <out_dir>   lalu   python3 mix.py voice.mp3 music.wav sfx.wav --sfx-db -10"""
import numpy as np, wave, json, sys, os
JOB = json.load(open(sys.argv[1])); OUT = sys.argv[2] if len(sys.argv) > 2 else "."

SR = 48000
TOTAL_FRAMES = JOB['frames']
DUR = TOTAL_FRAMES / 30
N = int(DUR * SR)
rng = np.random.default_rng(7)
F = lambda f: f / 30
midi = lambda m: 440 * 2 ** ((m - 69) / 12)

def env(n, a=0.005, r=0.2):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / r)
def lp(x, cutoff):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X *= 1 / (1 + (f / cutoff) ** 4); return np.fft.irfft(X, len(x)).astype(np.float32)
def hp(x, cutoff):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X *= 1 - 1 / (1 + (f / cutoff) ** 4); return np.fft.irfft(X, len(x)).astype(np.float32)
def place(buf, sig, t0, gain=1.0):
    i = int(t0 * SR); j = min(N, i + len(sig))
    if 0 <= i < N and j > i: buf[i:j] += sig[: j - i] * gain
def noise(d): return rng.standard_normal(int(d * SR)).astype(np.float32)

# ---------------- instrumen ----------------
def gong_bell(f, d=0.6, bright=1.0):  # talempong-ish: gong kecil bernada (parsial tak harmonis)
    n = int(d * SR); t = np.arange(n) / SR
    s = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * k) for r, a, k in [(1, 1, 5), (2.02, 0.45 * bright, 9), (2.98, 0.25 * bright, 14), (4.1, 0.12 * bright, 20)])
    return (s * np.minimum(1, t / 0.002)).astype(np.float32)
def pluck(f, d=0.3, bright=0.5):
    n = int(d * SR); t = np.arange(n) / SR
    s = sum((bright ** k) * np.sin(2 * np.pi * f * (k + 1) * t) / (k + 1) for k in range(6))
    return (s * env(n, 0.003, d * 0.35)).astype(np.float32)
def kendang(kind):  # dung (rendah) / tak (tinggi)
    if kind == "dung":
        n = int(0.3 * SR); t = np.arange(n) / SR; f = 90 + 70 * np.exp(-t * 25)
        return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 11)).astype(np.float32)
    n = int(0.12 * SR); t = np.arange(n) / SR
    return hp((noise(0.12) * np.exp(-t * 45) * 0.6 + np.sin(2 * np.pi * 420 * t) * np.exp(-t * 30) * 0.6).astype(np.float32), 250)
def shaker(): n = int(0.07 * SR); t = np.arange(n) / SR; return hp(noise(0.07) * np.exp(-t * 60), 4000)

# ---------------- musik per tema ----------------
# pangan/kota: pentatonik mayor ceria (talempong + kendang), perilaku lama.
# tambang: pentatonik mayor dengan bedug rendah dan bas lebih dalam (tetap ceria). bank: tenang dan rapi, petikan seperti piano.
# digital: lebih cepat, hi-hat rapat dan arpeggio petik.
TEMA = JOB.get("tema", "pangan")
STYLE = {
    "pangan": dict(bpm=112, scale=[62, 64, 66, 69, 71, 74, 76, 78], bass=[50, 50, 47, 45], pad=(50, 57, 62, 66), lead="gong", drum=1.0, hat=2, boom=0),
    "tambang": dict(bpm=110, scale=[62, 64, 66, 69, 71, 74, 76, 78], bass=[38, 38, 41, 36], pad=(38, 45, 50, 53), lead="gong", drum=1.15, hat=1, boom=1),
    "bank": dict(bpm=108, scale=[62, 64, 66, 67, 69, 71, 73, 74], bass=[50, 47, 43, 45], pad=(43, 50, 55, 59), lead="pluck", drum=0.45, hat=2, boom=0),
    "digital": dict(bpm=124, scale=[64, 66, 68, 71, 73, 76, 78, 80], bass=[52, 52, 49, 47], pad=(52, 59, 64, 68), lead="pluck", drum=0.8, hat=4, boom=0),
}.get(TEMA if TEMA in ("tambang", "bank", "digital") else "pangan")
def boom():  # bedug rendah untuk tema tambang
    n = int(0.6 * SR); t = np.arange(n) / SR; f = 55 + 40 * np.exp(-t * 18)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 5)).astype(np.float32)
music = np.zeros(N, np.float32)
BPM = STYLE["bpm"]; beat = 60 / BPM
scale = STYLE["scale"]
melody = [0, 2, 4, 2, 3, 5, 4, 2, 1, 3, 2, 0, 1, 2, 4, 3]
bass = STYLE["bass"]
SEGS = JOB['segs']
MUSIC_END = F(SEGS[-1]['a'] + int(0.6 * (SEGS[-1]['b'] - SEGS[-1]['a'])))  # loop berhenti menjelang akhir penutup, lalu pad hangat
lead = (lambda f, d, br=1.0: gong_bell(f, d, br)) if STYLE["lead"] == "gong" else (lambda f, d, br=1.0: pluck(f, d * 1.4, 0.55 * br))
tt, k = 0.0, 0
while tt < MUSIC_END:
    for b in range(4):
        tb = tt + b * beat
        if tb >= MUSIC_END: break
        D = STYLE["drum"]
        place(music, kendang("dung" if b in (0, 2) else "tak"), tb, (0.55 if b in (0, 2) else 0.35) * D)
        place(music, kendang("tak"), tb + beat * 0.75, 0.18 * D)
        if STYLE["boom"] and b == 0: place(music, boom(), tb, 0.6)
        for h in range(STYLE["hat"]): place(music, shaker(), tb + h * beat / STYLE["hat"], 0.12 if STYLE["hat"] <= 2 else 0.09)
        place(music, pluck(midi(bass[(k // 4) % 4] - 12), 0.4, 0.35), tb, 0.4)
        place(music, lead(midi(scale[melody[(k * 4 + b) % 16]]), 0.45), tb, 0.16)
        place(music, lead(midi(scale[melody[(k * 4 + b + 5) % 16]] + 12), 0.25, 0.6), tb + beat / 2, 0.07)
    k += 1; tt += beat * 4
i0 = int((MUSIC_END - 0.06) * SR); music[i0:] *= np.linspace(1, 0, N - i0) ** 8
# akhir: pad hangat yang naik pelan
dn = N - int(MUSIC_END * SR); td = np.arange(dn) / SR
pad = sum(np.sin(2 * np.pi * midi(m) * td) for m in STYLE["pad"]) * np.minimum(1, td / 0.8) * 0.25
place(music, lp(pad.astype(np.float32), 900), MUSIC_END, 0.5)

# ---------------- sfx ----------------
sfx = np.zeros(N, np.float32)
def whoosh(d=0.5): n = int(d * SR); t = np.arange(n) / SR; return (lp(noise(d), 1500) * np.sin(np.pi * t / d) ** 2 * 0.6).astype(np.float32)
def pop():
    n = int(0.15 * SR); t = np.arange(n) / SR; f = 300 + 900 * t / 0.15
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 25)).astype(np.float32)
def scratch(d=0.25): n = int(d * SR); t = np.arange(n) / SR; return hp(lp(noise(d), 6000), 1500) * np.sin(np.pi * t / d) * 0.8
def ding(f=1568): n = int(0.9 * SR); t = np.arange(n) / SR; return (sum(np.sin(2 * np.pi * f * r * t) * np.exp(-t * kk) for r, kk in [(1, 5), (2.76, 9), (5.4, 14)]) * 0.35).astype(np.float32)
def boing():
    n = int(0.45 * SR); t = np.arange(n) / SR; f = 180 + 120 * np.sin(2 * np.pi * 9 * t) * np.exp(-t * 5)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6)).astype(np.float32)
def crowd(d):
    n = int(d * SR); t = np.arange(n) / SR
    s = lp(noise(d), 900) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.7 * t) ** 2)
    for _ in range(int(d * 4)):  # potongan "bla-bla" acak
        i = rng.integers(0, max(1, n - SR // 4)); m = int(0.18 * SR); tt_ = np.arange(m) / SR
        s[i:i + m] += np.sin(2 * np.pi * rng.uniform(140, 260) * tt_ * (1 + 0.1 * np.sin(2 * np.pi * 6 * tt_))) * np.sin(np.pi * tt_ / 0.18) * 0.35
    return (s * np.minimum(1, t / 0.3) * np.minimum(1, (d - t) / 0.4)).astype(np.float32)
def tick(): n = int(0.05 * SR); t = np.arange(n) / SR; return hp(noise(0.05) * np.exp(-t * 120), 2500) + np.sin(2 * np.pi * 2400 * t) * np.exp(-t * 80) * 0.4
def swish(): n = int(0.18 * SR); t = np.arange(n) / SR; return hp(noise(0.18), 2000) * np.sin(np.pi * t / 0.18) ** 2 * 0.5
def chime_up(): return np.concatenate([gong_bell(midi(m), 0.2) for m in (74, 78, 81, 86)]).astype(np.float32)
def big_bell(): # lonceng menara: dong panjang
    n = int(3.0 * SR); t = np.arange(n) / SR
    s = sum(a * np.sin(2 * np.pi * 196 * r * t) * np.exp(-t * kk) for r, a, kk in [(0.5, 0.6, 0.9), (1, 1, 1.2), (1.19, 0.5, 1.8), (1.5, 0.35, 2.2), (2.0, 0.3, 2.8), (2.67, 0.15, 3.5)])
    return (s * np.minimum(1, t / 0.004)).astype(np.float32)
def sting():
    n = int(1.6 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * 49 * t) * np.exp(-t * 2) + lp(noise(1.6), 700) * np.exp(-t * 7) * 0.6).astype(np.float32)

# ---------------- TABEL CUE (dari segmen) ----------------
# zona dunia per jenis adegan (selaras dengan zoneOf di web/story.js); jenis baru tidak boleh bikin crash
ZONE = {"hook": "A", "sejarah": "H" if JOB.get("tema", "pangan") == "tambang" else "A", "produk": "B", "ekspor": "C", "bursa": "D", "info": "D",
        "usaha": "D", "tambang": "F", "layanan": "G", "nama": "H", "peta": "H", "peringkat": "H",
        "penutup": "E" if JOB.get("tema", "pangan") == "pangan" else "A"}
if SEGS: place(sfx, sting(), 0.0, 0.45)  # hentakan di detik 0: pembuka langsung terasa, tidak pelan
for i, sg in enumerate(SEGS):
    a, b, k = sg["a"], sg["b"], sg["kind"]; L = b - a
    if i and ZONE.get(k, k) != ZONE.get(SEGS[i - 1]["kind"], SEGS[i - 1]["kind"]): place(sfx, whoosh(0.6), max(0, F(a) - 0.3), 0.6)
    if k == "hook": place(sfx, crowd(min(4.0, L / 30)), F(a), 0.3); place(sfx, ding(1568), F(a + 0.78 * L), 0.6)
    if k == "sejarah":
        for j in range(4): place(sfx, tick(), F(a + 0.4 * L) + j * 0.45, 0.5)
        place(sfx, ding(1175), F(a + 0.58 * L), 0.6)
    if k == "produk":
        for j, u in enumerate((0.33, 0.5, 0.67)): place(sfx, pop(), F(a + u * L), 0.8); place(sfx, ding(1046 * 2 ** (j * 4 / 12)), F(a + u * L), 0.45)
        place(sfx, boing(), F(a + 0.82 * L), 0.5)
    if k == "ekspor":
        place(sfx, big_bell(), F(a + 0.1 * L), 0.35)
        for j in range(len(sg.get("countries", [])[:3])): place(sfx, pop(), F(a + (0.35 + j * 0.12) * L), 0.8)
        place(sfx, chime_up(), F(a + 0.56 * L), 0.6)
    if k == "bursa":
        n = max(1, len("".join(ch for ch in str(JOB["company"].get("ticker", "")) if ch.isalnum())) or 4)
        st = max(5, round(0.06 * L))
        for j in range(n): place(sfx, ding(1046 * 2 ** (j * 3 / 12)), F(a + 0.62 * L + j * st), 0.6)
    if k == "info":
        place(sfx, pop(), F(a + 0.08 * L), 0.5)
        if sg.get("grow"):
            for u in (0.2, 0.3, 0.4): place(sfx, pop(), F(a + u * L), 0.6)
            place(sfx, chime_up(), F(a + 0.56 * L), 0.5)
    if k in ("tambang", "layanan"):  # ketukan selaras dengan web/story.js (khasBeats/revealU)
        if sg.get("board"):  # kata papan muncul satu per satu (saat diucapkan): pop + ding naik
            n = min(6, len(str(sg.get("text", "")).split()))
            us = sg.get("reveal") or [0.15 + j * min(0.1, 0.45 / max(1, n)) for j in range(n)]
            for j, u in enumerate(us): place(sfx, pop(), F(a + u * L), 0.7); place(sfx, ding(1046 * 2 ** (j * 2 / 12)), F(a + u * L), 0.35)
            place(sfx, chime_up(), F(a + 0.82 * L), 0.45)
        else:
            for j, u in enumerate(sg.get("keys") or (0.3, 0.55, 0.8)):
                place(sfx, pop(), F(a + u * L), 0.8); place(sfx, ding((784 if k == "tambang" else 1046) * 2 ** (j * 4 / 12)), F(a + u * L), 0.45)
            if k == "tambang": place(sfx, sting(), F(a + 0.3 * L), 0.25)  # dentum batu bara dibongkar
            place(sfx, boing(), F(a + 0.82 * L), 0.5)
    if k in ("nama", "peta", "peringkat", "usaha"):  # momen saat kata diucapkan (ev, selaras evFrames di web/story.js): pop + ding naik
        ev = sg.get("ev") or []
        for j, u in enumerate(ev): place(sfx, pop(), F(a + u * L), 0.7); place(sfx, ding(1046 * 2 ** (j * 3 / 12)), F(a + u * L), 0.4)
        if ev: place(sfx, chime_up(), F(a + ev[-1] * L) + 0.6, 0.4)
    if k == "penutup": place(sfx, sting(), MUSIC_END, 0.5)
    # motion graphic penanda bab (selaras subs.py): desir halus saat garis tergambar
    if i and L >= 75 and k in ("sejarah", "info", "layanan", "usaha", "nama", "produk", "ekspor", "bursa", "peta", "peringkat", "penutup", "tambang"):
        place(sfx, swish(), F(a) + 0.15, 0.4)

# episode khusus: bunyi tepat saat peristiwa di gambar (papan muncul, angka naik); yang sudah berbunyi lewat ev tidak diulang
EVF = [sg["a"] + u * (sg["b"] - sg["a"]) for sg in SEGS for u in (sg.get("ev") or [])]
P = JOB.get("peristiwa") or {}
if JOB.get("episode") == "badai-konten":
    e = lambda k: F(P[k])
    # badai: deru angin + hujan, mengecil saat kru datang, hilang saat disetujui, kembali di akhir
    T = np.arange(N) / SR; am = np.interp(T, [0, e("panggil"), e("c5"), e("setuju"), e("setuju") + 1, e("soal") + .1, DUR], [1, 1, .4, .32, 0, 0, 1])
    deru = lp(noise(DUR + 1)[:N], 420) * (0.75 + 0.25 * np.sin(2 * np.pi * 0.37 * T)); hj = hp(noise(DUR + 1)[:N], 3500) * 0.1
    sfx += ((deru / np.abs(deru).max() * 0.5 + hj * 0.5) * am * 0.55).astype(np.float32)
    ombakS = lp(noise(DUR + 1)[:N], 700) * np.sin(np.pi * T * 0.45) ** 2; sfx += (ombakS / np.abs(ombakS).max() * 0.12 * (1 - am)).astype(np.float32)
    def guntur():
        d = 1.8; t = np.arange(int(d * SR)) / SR; x = lp(noise(d), 160); return (x / np.abs(x).max() * np.exp(-t * 2.2) * np.minimum(1, t / 0.01)).astype(np.float32)
    place(sfx, guntur(), e("kerja") + .05, 1.0); place(sfx, guntur(), e("sendiri") + .4, 0.8)
    for k in ("k1", "k2", "k3", "k4", "k5"): place(sfx, swish(), e(k) - .15, 0.7); place(sfx, pop(), e(k) + .08, 0.7)
    for j in range(5): place(sfx, pop(), F(P["lima"] + 4 + j * 5), 0.8); place(sfx, ding(784 * 2 ** (j * 2 / 12)), F(P["lima"] + 4 + j * 5), 0.4)
    place(sfx, ding(1568), F(P["c1"] + 7), 0.6); place(sfx, chime_up(), F(P["c2"] + 6), 0.35)
    for j in range(4): place(sfx, scratch(), F(P["c3"] + 1 + j * 8), 0.45)
    place(sfx, pop(), F(P["c4"] + 22), 0.7); place(sfx, sting(), e("tandai"), 0.8); place(sfx, tick(), e("tandai"), 0.8)
    place(sfx, pop(), F(P["caption"] - 4), 0.8); place(sfx, ding(1318), F(P["caption"] - 4), 0.4)
    place(sfx, sting(), e("setuju"), 0.5); place(sfx, chime_up(), e("setuju") + .05, 0.7)
    place(sfx, big_bell(), e("nama"), 0.3); place(sfx, pop(), e("link"), 0.7); place(sfx, ding(1175), e("link"), 0.45)
    for k in ("q1", "q2"): place(sfx, boing(), e(k), 0.45)
    place(sfx, whoosh(0.9), e("soal"), 0.8); P = {}
if JOB.get("episode") == "khong-guan":
    e = lambda k: F(P[k])
    # kaleng berputar: gesekan putaran, angin + guntur saat perang, denting rantai, lalu biskuit menyembur
    T = np.arange(N) / SR; am = np.interp(T, [0, e("perang") - .1, e("perang") + .3, e("habis") + .4, e("pulang") + .6, DUR], [0, 0, 1, 1, 0, 0])
    deru = lp(noise(DUR + 1)[:N], 420) * (0.75 + 0.25 * np.sin(2 * np.pi * 0.37 * T)); hj = hp(noise(DUR + 1)[:N], 3500) * 0.1
    sfx += ((deru / np.abs(deru).max() * 0.5 + hj * 0.5) * am * 0.5).astype(np.float32)
    def guntur():
        d = 1.8; t = np.arange(int(d * SR)) / SR; x = lp(noise(d), 160); return (x / np.abs(x).max() * np.exp(-t * 2.2) * np.minimum(1, t / 0.01)).astype(np.float32)
    for k in ("jelas", "perang", "pulang", "rumah", "soal"): place(sfx, whoosh(0.6), e(k) - .15, 0.7)
    for k in ("kaleng", "pelukis", "ungsi", "tetap", "mesin"): place(sfx, swish(), e(k) - .1, 0.55)
    place(sfx, boing(), e("nggak"), 0.5)
    for j in range(2): place(sfx, pop(), F(P["dua"] + 2 + j * 6), 0.8); place(sfx, ding(1046 + 272 * j), F(P["dua"] + 2 + j * 6), 0.4)
    place(sfx, guntur(), e("perang") + .1, 1.0); place(sfx, guntur(), e("habis") + .05, 0.7); place(sfx, sting(), e("habis"), 0.5)
    for j in range(5): place(sfx, pop(), F(P["tetap"] + 9 + j * 5), 0.4)
    place(sfx, pop(), e("rusak"), 0.7); place(sfx, sting(), e("rusak"), 0.45)
    for j in range(9): place(sfx, tick(), F(P["rantai"] + 4 + j * 1.2), 0.4)
    for j in range(12): place(sfx, tick(), F(P["rantai"] + 18 + j * 4), 0.35)
    place(sfx, pop(), e("jadi"), 1.0); place(sfx, big_bell(), e("jadi"), 0.35); place(sfx, chime_up(), e("jadi") + .05, 0.6)
    for j in range(10): place(sfx, pop(), F(P["jadi"] + 5 + j * 3), 0.25)
    for k in ("q1", "q2"): place(sfx, pop(), e(k), 0.8); place(sfx, ding(1046 if k == "q1" else 1318), e(k), 0.4)
    P = {}
if JOB.get("episode") == "tempo":
    e = lambda k: F(P[k])
    # papan jatuh, cap majalah, lantai melesat naik, gembok, lalu lantai anjlok
    def dentum(d=0.7):
        t = np.arange(int(d * SR)) / SR; f = 48 + 95 * np.exp(-t * 22); return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6)).astype(np.float32)
    def luncur(f0, f1, d):  # nada meluncur naik atau turun
        t = np.arange(int(d * SR)) / SR; return (np.sin(2 * np.pi * np.cumsum(f0 * (f1 / f0) ** (t / d)) / SR) * np.sin(np.pi * t / d) ** 0.6 * 0.5).astype(np.float32)
    def klang(): return (sum(ding(f) for f in (523, 811, 1240)) * 0.6).astype(np.float32)
    for j in range(6): place(sfx, tick(), 0.15 + j * 0.36, 0.25)
    place(sfx, boing(), e("punya") + .3, 0.3); place(sfx, dentum(), e("rugi"), 1.0); place(sfx, sting(), e("rugi"), 0.4)
    place(sfx, whoosh(0.6), e("siapa") - .1, 0.5); place(sfx, swish(), e("tempo") - .2, 0.6); place(sfx, chime_up(), e("tempo"), 0.5)
    place(sfx, whoosh(0.6), e("majalah") - .25, 0.55)
    for k in ("dibredel", "kali"): place(sfx, dentum(0.4), e(k), 1.0); place(sfx, scratch(), e(k), 0.3)
    place(sfx, whoosh(0.7), e("pas") - .3, 0.55)
    for j in range(3): place(sfx, pop(), F(P["kabar"] + j * 9), 0.7)
    place(sfx, luncur(260, 1040, 0.75), e("loncat") - .05, 0.45); place(sfx, whoosh(0.8), e("loncat") - .1, 0.7); place(sfx, ding(1568), e("persen"), 0.6)
    place(sfx, pop(), e("sehari"), 0.8); place(sfx, ding(1318), e("sehari"), 0.4)
    place(sfx, luncur(420, 1400, 0.6), e("naik") - .15, 0.45); place(sfx, chime_up(), e("naik") + .3, 0.5)
    place(sfx, whoosh(0.9), e("tangan") - .3, 0.8); place(sfx, dentum(), e("kunci"), 1.0); place(sfx, klang(), e("kunci"), 0.6)
    for j in range(9): place(sfx, tick(), e("kunci") + .04 + j * .035, 0.4)
    for j in range(14): place(sfx, tick(), F(P["dua"] + 1 + j * 1.8), 0.5)
    place(sfx, tick(), e("buka"), 1.0); place(sfx, ding(988), e("buka"), 0.5); place(sfx, klang(), e("buka") + .2, 0.3)
    place(sfx, luncur(900, 160, 0.6), e("turun") - .05, 0.6); place(sfx, dentum(), e("turun") + .32, 0.9)
    place(sfx, whoosh(0.5), e("pucuk") - .2, 0.5); place(sfx, boing(), e("nyangkut"), 0.8)
    place(sfx, whoosh(0.7), e("sendiri") - .25, 0.6); place(sfx, pop(), e("nov"), 0.7); place(sfx, pop(), F(P["nov"] + 16), 0.7); place(sfx, chime_up(), e("sama"), 0.5)
    for j in range(3): place(sfx, pop(), F(P["orang"] - 2 + j * 4), 0.5)
    place(sfx, pop(), e("laporan"), 0.8); place(sfx, ding(1175), e("laporan"), 0.4); place(sfx, whoosh(0.8), e("soal"), 0.7); P = {}
if JOB.get("episode") == "transjakarta":
    e = lambda k: F(P[k])
    # satu bus melaju: polisi tidur, dengkur, tahun mundur, uang menumpuk, bus digotong, papan berputar
    def dentum(d=0.7):
        t = np.arange(int(d * SR)) / SR; f = 45 + 95 * np.exp(-t * 20); return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6)).astype(np.float32)
    def deru(d):
        t = np.arange(int(d * SR)) / SR; f = 62 + 7 * np.sin(2 * np.pi * 0.35 * t); s = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.5 * np.sin(4 * np.pi * np.cumsum(f) / SR); return ((s + 0.6 * lp(noise(d), 260)[: len(t)]) * np.minimum(1, t / 0.15) * np.minimum(1, (d - t) / 0.3) * 0.5).astype(np.float32)
    def dengkur(d=0.75):
        t = np.arange(int(d * SR)) / SR; return (lp(noise(d), 700)[: len(t)] * (0.55 + 0.45 * np.sin(2 * np.pi * 27 * t)) * np.sin(np.pi * t / d) ** 2 * 1.5).astype(np.float32)
    def klakson(d=0.4):
        t = np.arange(int(d * SR)) / SR; return lp((np.sign(np.sin(2 * np.pi * 370 * t)) + np.sign(np.sin(2 * np.pi * 466 * t))) * 0.2 * np.minimum(1, (d - t) / 0.1), 1800).astype(np.float32)
    place(sfx, deru(e("sejak")), 0.0, 0.16); place(sfx, dentum(), F(3), 1.0); place(sfx, boing(), F(5), 0.7); place(sfx, dentum(0.4), F(20), 0.6)
    place(sfx, dengkur(), F(52), 0.4); place(sfx, boing(), e("hilang") - .1, 0.6); place(sfx, sting(), e("hilang") - .05, 0.5)
    place(sfx, whoosh(0.7), e("jan") - .35, 0.5); place(sfx, pop(), e("jan") - .05, 0.8); place(sfx, chime_up(), e("naik"), 0.5)
    place(sfx, whoosh(1.0), e("sejak") - .2, 0.7)
    for j in range(20): place(sfx, tick(), F(P["sejak"] + j * 1.7), 0.45)
    place(sfx, ding(988), e("dua05") + .4, 0.4); place(sfx, whoosh(0.7), e("waktu") - .3, 0.45)
    for j in range(4): place(sfx, dentum(0.25), F(P["gaji"] + j * (P["ratus"] - P["gaji"]) / 4), 0.5)
    place(sfx, pop(), e("ratus") - .05, 0.7); place(sfx, whoosh(0.8), e("skrg") - .15, 0.55)
    for j in range(16): place(sfx, ding(523 * 2 ** (j / 12)), F(P["juta"] - 3 + j * 2), 0.22)
    place(sfx, pop(), e("juta") + .2, 0.7)
    for j in range(6): place(sfx, boing(), e("bangun") + j * .1, 0.25)
    place(sfx, whoosh(0.9), e("tarifnya") - .3, 0.5)
    for j in range(2): place(sfx, dengkur(), e("tidur") + .1 + j * .85, 0.45)
    place(sfx, whoosh(0.7), e("padahal") - .35, 0.5); place(sfx, pop(), e("padahal"), 0.7); place(sfx, swish(), e("tiga13") - .2, 0.6); place(sfx, dentum(), e("tiga13"), 1.0)
    place(sfx, whoosh(0.8), e("sisa") - .2, 0.6); place(sfx, dentum(0.5), e("sisa") + .35, 0.6); place(sfx, pop(), e("pemprov"), 0.8); place(sfx, dentum(0.5), e("pemprov") + .85, 0.6)
    for j in range(8): place(sfx, tick(), F(P["baru"] + j * 3.2), 0.6)
    place(sfx, sting(), e("belum") + .05, 0.5); place(sfx, pop(), e("usul") + .2, 0.8)
    place(sfx, whoosh(0.8), e("tenang") - .4, 0.5); place(sfx, ding(1318), e("tenang"), 0.35)
    for k in ("lansia", "cari"): place(sfx, pop(), e(k), 0.5)
    place(sfx, chime_up(), e("gratis"), 0.6); place(sfx, whoosh(0.9), e("lima") - .45, 0.55); place(sfx, ding(1568), e("lima"), 0.45)
    place(sfx, boing(), e("mahal"), 0.7); place(sfx, boing(), e("murah"), 0.7); place(sfx, klakson(), e("soal") - .35, 0.4); place(sfx, deru(DUR - e("soal") + .3), e("soal") - .3, 0.16); P = {}
if JOB.get("episode") == "durian":
    e = lambda k: F(P[k])
    # gerbang raksasa: sirene, pintu dibanting, durian melompat, cap, lalu alarm lagi
    def dentum(d=0.8):
        t = np.arange(int(d * SR)) / SR; f = 45 + 95 * np.exp(-t * 20); return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 5)).astype(np.float32)
    def sirene(d):
        t = np.arange(int(d * SR)) / SR; f = 640 + 190 * np.sin(2 * np.pi * 1.6 * t); return (np.tanh(2 * np.sin(2 * np.pi * np.cumsum(f) / SR)) * np.minimum(1, t / 0.1) * np.minimum(1, (d - t) / 0.25) * 0.4).astype(np.float32)
    def derit(d=0.6):
        t = np.arange(int(d * SR)) / SR; return (lp(noise(d), 500)[: len(t)] * (0.5 + 0.5 * np.sin(2 * np.pi * 19 * t)) * np.sin(np.pi * t / d) * 1.4).astype(np.float32)
    place(sfx, sirene(e("tolak")), 0.0, 0.16); place(sfx, derit(e("tolak") - 0.8), 0.8, 0.5); place(sfx, dentum(), e("tolak") + .05, 1.0); place(sfx, scratch(), e("tolak") + .07, 0.35)
    place(sfx, whoosh(0.7), e("siapa") - .2, 0.6); place(sfx, swish(), e("china") - .2, 0.6); place(sfx, big_bell(), e("china"), 0.45)
    place(sfx, whoosh(0.7), e("padahal") - .2, 0.5); place(sfx, derit(0.7), e("dibuka") - .2, 0.7); place(sfx, chime_up(), e("dibuka") + .2, 0.6)
    place(sfx, dentum(0.4), e("tgl") + .1, 0.7); place(sfx, ding(1175), e("tgl") + .1, 0.4)
    for j in range(8): place(sfx, boing(), e("segar") + j * .33, 0.2)
    place(sfx, pop(), e("boleh"), 0.8); place(sfx, chime_up(), e("boleh") + .03, 0.5)
    place(sfx, whoosh(0.8), e("syarat") - .45, 0.65)
    for j in range(9): place(sfx, ding(660 * 2 ** (j / 12)), F(P["ketahuan"] + j * 3.2), 0.28)
    place(sfx, whoosh(0.7), e("tgl") - .25, 0.55); place(sfx, dentum(0.35), e("tiap") + .2, 0.7)
    place(sfx, tick(), e("ktp") + .25, 1.0); place(sfx, ding(2093), e("ktp") + .27, 0.5)  # kamera foto
    tt = np.arange(int(0.5 * SR)) / SR; tl = (np.sign(np.sin(2 * np.pi * 370 * tt)) + np.sign(np.sin(2 * np.pi * 466 * tt))) * 0.2 * np.minimum(1, (0.5 - tt) / 0.1); place(sfx, lp(tl, 1800).astype(np.float32), e("bagus"), 0.45)  # klakson truk
    place(sfx, whoosh(0.6), e("ktp") - .25, 0.5); place(sfx, whoosh(0.6), e("satu") - .3, 0.5); place(sfx, whoosh(0.7), e("terus") - .25, 0.55)
    place(sfx, pop(), e("asal"), 0.7); place(sfx, pop(), e("ktp") + .07, 0.9); place(sfx, ding(1568), e("ktp") + .1, 0.5)
    place(sfx, boing(), e("satu"), 0.5); place(sfx, sting(), e("langgar"), 0.8); place(sfx, sirene(e("petani") + .9 - e("langgar")), e("langgar"), 0.17)
    place(sfx, whoosh(0.7), e("tutup") - .25, 0.6); place(sfx, derit(0.7), e("tutup") + .1, 0.6); place(sfx, dentum(), e("tutup2") + .07, 1.0)
    place(sfx, derit(0.6), e("terus") - .1, 0.5); place(sfx, chime_up(), e("terus") + .3, 0.4)
    for j in range(5): place(sfx, boing(), e("terus") + .3 + j * .33, 0.2)
    place(sfx, whoosh(0.8), e("disini") - .3, 0.65); place(sfx, pop(), e("disini"), 0.6)
    for j in range(5): place(sfx, ding(784 * 2 ** (j * 2 / 12)), e("mahal") + j * .11, 0.35)
    place(sfx, whoosh(0.7), e("kamu") - .25, 0.55); place(sfx, pop(), e("ekspor"), 0.8); place(sfx, pop(), e("makan"), 0.8); place(sfx, ding(1318), e("makan2"), 0.35)
    place(sfx, whoosh(0.8), e("soal"), 0.6); place(sfx, sirene(DUR - e("soal")), e("soal"), 0.14); P = {}
if JOB.get("episode") == "pintu-keluar-bursa":
    e = lambda k: F(P[k])
    # aula bursa: lampu berkedip, langkah antrean, kalender jatuh lalu mendorong, gembok, cap, lembar saham terbang
    def dentum(d=0.7):
        t = np.arange(int(d * SR)) / SR; f = 45 + 95 * np.exp(-t * 20); return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6)).astype(np.float32)
    def geser(d):  # kalender diseret
        t = np.arange(int(d * SR)) / SR; return (lp(noise(d), 420)[: len(t)] * (0.6 + 0.4 * np.sin(2 * np.pi * 11 * t)) * np.sin(np.pi * t / d) ** 0.5 * 1.3).astype(np.float32)
    def klang(): return (sum(ding(f) for f in (523, 811, 1240)) * 0.6).astype(np.float32)
    place(sfx, dentum(0.5), 0.0, 0.6); place(sfx, sting(), e("kel"), 0.45)
    for j in range(6): place(sfx, boing(), e("kel") + .05 + j * .06, 0.14)
    place(sfx, pop(), e("dua"), 0.8); place(sfx, ding(1046), e("dua"), 0.4); place(sfx, pop(), e("masuk"), 0.5)
    place(sfx, whoosh(0.8), e("dp") - .4, 0.5)
    for j in range(4): place(sfx, boing(), e("pamit") + j * .3, 0.18)
    place(sfx, whoosh(0.7), e("ipo") - .3, 0.5)
    for j in range(9): place(sfx, pop(), F(P["ipo"] + 12 + j * 3.4), 0.35)
    place(sfx, chime_up(), e("smb"), 0.4); place(sfx, whoosh(0.8), e("pad") - .15, 0.55)
    for j in range(24): place(sfx, pop(), F(P["pad"] + 8 + j * 1.9), 0.2)
    place(sfx, big_bell(), e("t23"), 0.35); place(sfx, whoosh(0.7), e("kok") - .35, 0.5); place(sfx, boing(), e("kok") + .05, 0.4)
    place(sfx, whoosh(0.5), F(P["d18"] + 8), 0.6); place(sfx, dentum(), F(P["d18"] + 22), 1.0); place(sfx, scratch(), F(P["d18"] + 22), 0.3)
    place(sfx, geser(1.5), e("bar") - .2, 0.5)
    for j in range(6): place(sfx, boing(), F(P["bar"] - 3 + j * 7), 0.3); place(sfx, swish(), F(P["bar"] - 1 + j * 7), 0.35)
    place(sfx, sting(), e("nov"), 0.6); place(sfx, whoosh(1.0), e("tuj") - .45, 0.75)
    for j in range(4): place(sfx, dentum(0.3), F(P["tuj"] - 2 + j * 4), 0.5)
    place(sfx, dentum(), F(P["pai"] + 5), 1.0); place(sfx, scratch(), F(P["pai"] + 5), 0.35)
    place(sfx, whoosh(0.8), e("seb") - .3, 0.55)
    for j in range(11): place(sfx, tick(), F(P["gem"] + 7 + j * 1.5), 0.6)
    place(sfx, klang(), F(P["gem"] + 8), 0.45); place(sfx, pop(), F(P["lim"] - 11), 0.7)
    for j in range(8): place(sfx, tick(), F(P["lim"] - 8 + j * 5), 0.4)
    place(sfx, whoosh(0.9), e("dan") - .4, 0.65); place(sfx, chime_up(), e("jaga") - .1, 0.35)
    for f0 in (P["siap"], P["tol"] + 4, P["bei"]): place(sfx, dentum(0.45), F(f0), 1.0); place(sfx, scratch(), F(f0), 0.25); place(sfx, swish(), F(f0 + 6), 0.4)
    place(sfx, whoosh(0.9), e("kal") - .3, 0.7); place(sfx, pop(), F(P["kal"] + 12), 0.5); place(sfx, whoosh(1.1), e("kb") - .1, 0.6); place(sfx, boing(), e("kamu"), 0.4)
    place(sfx, pop(), e("tls"), 0.8); place(sfx, ding(1318), e("tls"), 0.4); P = {}
for j, fr in enumerate(sorted(P.values())):
    if all(abs(fr - e) > 3 for e in EVF): place(sfx, pop(), F(fr), 0.7); place(sfx, ding(1046 * 2 ** (j * 2 / 12)), F(fr), 0.35)

def save(name, x):
    pcm = (np.clip(x / max(1e-6, np.abs(x).max()) * 0.9, -1, 1) * 32767).astype(np.int16)
    with wave.open(name, "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
save(os.path.join(OUT, "music.wav"), music); save(os.path.join(OUT, "sfx.wav"), sfx)
print("ok stems", f"{DUR:.2f}s")
