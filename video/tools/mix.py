#!/usr/bin/env python3
"""Mix suara + musik + SFX dengan level terkunci:
   musik = 50 % (−6 dB) dari gated RMS suara, SFX = 50 % dengan puncak dibatasi 0.7 × puncak suara.
   python3 mix.py voice.wav music.wav sfx.wav [--out mix_raw.wav] [--music-db -6] [--sfx-db -6]
Suara tidak diubah sama sekali. Tidak ada ducking/kompresi; hanya satu gain linier + limiter puncak di akhir."""
import sys, subprocess, numpy as np, wave
SR = 48000
def load(p):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()
def gated_rms(x, win=0.4, gate_db=-40):
    n = int(win * SR); k = len(x) // n
    if k == 0: return float(np.sqrt(np.mean(x ** 2)) + 1e-9)
    b = x[: k * n].reshape(k, n); r = np.sqrt(np.mean(b ** 2, 1)); top = r.max()
    keep = r[r > top * 10 ** (gate_db / 20)]
    return float(np.sqrt(np.mean(keep ** 2)) + 1e-9)
db = lambda x: 20 * np.log10(max(x, 1e-9))
args = [a for a in sys.argv[1:] if not a.startswith("--")]
opt = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
out = opt("--out", "mix_raw.wav"); mdb = float(opt("--music-db", -6)); sdb = float(opt("--sfx-db", -6))
for v in (out, opt("--music-db", None), opt("--sfx-db", None)):
    if v in args: args.remove(v)
v, m, s = (load(p) for p in args[:3])
N = max(len(v), len(m), len(s))
pad = lambda x: np.pad(x, (0, N - len(x)))
v, m, s = pad(v), pad(m), pad(s)
rv = gated_rms(v); vpk = np.abs(v).max()
m *= rv * 10 ** (mdb / 20) / gated_rms(m)
s *= rv * 10 ** (sdb / 20) / gated_rms(s)
cap = 0.7 * vpk
if np.abs(s).max() > cap: s = np.clip(s / cap, -1.5, 1.5); s = np.tanh(s) / np.tanh(1.0) * cap  # soft cap on SFX peaks only
mix = v + m + s
pk = np.abs(mix).max()
if pk > 0.98: mix *= 0.98 / pk
print(f"voice gated RMS {db(rv):6.1f} dBFS | music {db(gated_rms(m)) - db(rv):+5.1f} dB vs voice | sfx {db(gated_rms(s)) - db(rv):+5.1f} dB vs voice | sfx peak {np.abs(s).max() / vpk:.2f}x voice peak")
pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
with wave.open(out, "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print("ok", out, f"{N / SR:.2f}s")
