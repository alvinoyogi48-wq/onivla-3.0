# Diambil dari WinkLore/ricksclips-style-shorts (MIT License, (c) 2026 WinkLore), tanpa perubahan logika.
"""still_frame.py — the still-frame meter.

Scores how much the picture changes, every 1 s and every 0.5 s (mean grey difference between
consecutive frames, sampled at 15 fps on a 135x240 copy). In the reference style something moves
every half second; a dead stretch kills retention, above all in the first 3 seconds.

  python still_frame.py ref <folder_with_reference_mp4s>   -> measures the first 8 s of each reference short
                                                         and saves the thresholds to still_frame_ref.json
  python still_frame.py <your_video.mp4> [from-to seconds] [--freeze "f0-f1,..."]
                                                       -> table per second / half second, LOW marks, FAILS count

Without your own reference folder it uses the numbers measured on 29 reference hooks:
  per 1 s: p10 5.27, median 12.23 · per 0.5 s: p10 4.17, median 12.04
Rule: every window >= p10; in the first 3 s every window >= the median.
--freeze exempts frames you froze ON PURPOSE (e.g. a 6-frame hold on an impact), in 30 fps frames.

WARNING (this is the mistake the tutorial shows): never "fix" a low score with camera shakes or sudden
zooms. That passes this test and makes the video worse. The motion must come from the acting.
Always run smooth_camera.py together with this check.
Needs: ffmpeg on PATH, numpy.
"""
import json, os, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
FPS, W, H, CAP = 15, 135, 240, 30.0
DEFAULT = {"videos": 29, "p10_1s": 5.27, "med_1s": 12.23, "p10_05s": 4.17, "med_05s": 12.04}


def frames(v, t0=0.0, t1=None):
    cmd = ["ffmpeg", "-v", "error", "-ss", str(t0)] + (["-t", str(t1 - t0)] if t1 else []) + \
          ["-i", v, "-vf", f"fps={FPS},scale={W}:{H},format=gray", "-f", "rawvideo", "-"]
    b = subprocess.run(cmd, capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(-1, H, W).astype(np.float32)


def diffs(F):
    d = np.abs(F[1:] - F[:-1]).mean(axis=(1, 2))
    return np.minimum(d, CAP), int((d > CAP).sum())     # hard cuts are counted apart and capped


def windows(d, n):
    return [float(d[i:i + n].mean()) for i in range(0, len(d) - n + 1, n)]


def ref(folder):
    vs = sorted(f for f in os.listdir(folder) if f.lower().endswith(".mp4"))
    s1, s05 = [], []
    for v in vs:
        d, _ = diffs(frames(os.path.join(folder, v), 0, 8.1))
        s1 += windows(d, FPS); s05 += windows(d, FPS // 2)
    R = {"videos": len(vs), "p10_1s": round(float(np.percentile(s1, 10)), 2), "med_1s": round(float(np.median(s1)), 2),
         "p10_05s": round(float(np.percentile(s05, 10)), 2), "med_05s": round(float(np.median(s05)), 2)}
    json.dump(R, open(os.path.join(HERE, "still_frame_ref.json"), "w"), indent=1)
    print(json.dumps(R))


def measure(v, args):
    p = os.path.join(HERE, "still_frame_ref.json")
    R = json.load(open(p)) if os.path.exists(p) else DEFAULT
    t0, t1 = 0.0, None
    if args and "-" in args[0] and not args[0].startswith("--"):
        a, b = args[0].split("-"); t0, t1 = float(a), float(b)
    frz = []
    if "--freeze" in args:
        for r in args[args.index("--freeze") + 1].split(","):
            a, b = r.split("-"); frz.append((int(a) / 30.0, int(b) / 30.0))
    d, cuts = diffs(frames(v, t0, t1))
    print(f"{os.path.basename(v)} · cuts {cuts} · reference ({R['videos']} videos): 1 s p10 {R['p10_1s']} med {R['med_1s']} · 0.5 s p10 {R['p10_05s']} med {R['med_05s']}")
    bad = 0
    for name, n, p10, med in (("1 s  ", FPS, R["p10_1s"], R["med_1s"]), ("0.5 s", FPS // 2, R["p10_05s"], R["med_05s"])):
        row = []
        for i, x in enumerate(windows(d, n)):
            ta = t0 + i * n / FPS; tb = ta + n / FPS
            ex = any(ta < e1 and tb > e0 and (min(tb, e1) - max(ta, e0)) >= 0.5 * (tb - ta) for e0, e1 in frz)
            lim = med if ta < 3.0 else p10
            tag = "" if x >= lim or ex else ("<MED" if ta < 3.0 else "LOW")
            bad += bool(tag)
            row.append(f"{ta:.1f}:{x:.1f}{tag}{'(frozen)' if ex else ''}")
        print(f"  {name}: " + " ".join(row))
    print(f"FAILS {bad}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    if len(sys.argv) < 2: print(__doc__); sys.exit(2)
    if sys.argv[1] == "ref": ref(sys.argv[2])
    else: measure(sys.argv[1], sys.argv[2:])
