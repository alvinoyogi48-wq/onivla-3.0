# Diambil dari WinkLore/ricksclips-style-shorts (MIT License, (c) 2026 WinkLore), tanpa perubahan logika.
"""smooth_camera.py — the smooth-camera test.

Measures the CAMERA (the global motion of the picture, found with optical flow on the background)
frame by frame, and checks it moves like the reference style:
  - every camera move is ONE "bell": it speeds up, peaks once, slows down (never a constant crawl, never stop-go);
  - no shakes: the picture never jerks back and forth;
  - no sudden zooms, except at most one 1-frame accent on a real impact per shot;
  - never dead: the longest stretch with no camera motion at all is <= 13 frames
    (the reference rests with a slow push of +0.07 to +0.13 % zoom per frame, it is never frozen).

  python smooth_camera.py <video.mp4> [--verbose]
Exit code 1 if it fails, so it can block a render. Needs: opencv-python, numpy.
Numbers measured on reference hooks (px at 1080 width): still 9-17 % of frames, longest dead rest 13 f,
1 speed peak per move, shake p90 0.3-2.5 px/f^2 inside slow moves.
"""
import sys
import numpy as np, cv2

a = sys.argv[1:]
if not a: print(__doc__); sys.exit(2)
cap = cv2.VideoCapture(a[0]); fps = cap.get(cv2.CAP_PROP_FPS) or 30
ok, fr = cap.read()
if not ok: print("cannot read", a[0]); sys.exit(2)
SW = 540; K = 1080 / SW          # measure on a 540-wide copy, report in px at 1080 width


def grey(f):
    g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY); h, w = g.shape
    return cv2.resize(g, (SW, int(h * SW / w)), interpolation=cv2.INTER_AREA)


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
                    h = prev.shape[0]; c = np.array([SW / 2, h / 2, 1.0])
                    d = M @ c - c[:2]
                    t = (float(d[0]) * K, float(d[1]) * K); z = (float(np.hypot(M[0, 0], M[1, 0])) - 1) * 100
    T.append(t); Z.append(z); CUT.append(cut); prev = cur

T = np.array(T); Z = np.array(Z); CUT = np.array(CUT); n = len(T)
# camera "speed" = translation of the centre + zoom expressed as px at the frame edge
speed = np.hypot(T[:, 0], T[:, 1]) + np.abs(Z) / 100 * 540
dead = speed < 0.3
runs, i = [], 0
while i < n:
    if dead[i] and not CUT[i]:
        j = i
        while j + 1 < n and dead[j + 1] and not CUT[j + 1]: j += 1
        runs.append((j - i + 1, i + 1)); i = j + 1
    else: i += 1
longest = max(runs)[0] if runs else 0

# shakes: the motion direction flips with a strong acceleration (back-and-forth jitter)
shakes = []
for k in range(1, n - 1):
    if CUT[k] or CUT[k + 1]: continue
    v0, v1 = T[k - 1], T[k]
    acc = float(np.hypot(*(v1 - v0)))
    if acc > 4.0 and np.dot(v0, v1) < 0 and min(np.hypot(*v0), np.hypot(*v1)) > 1.0: shakes.append(k + 1)
# sudden zooms: the zoom RATE jumps by > 0.9 %/frame from one frame to the next (a smooth push changes it gradually)
jumps = [k + 1 for k in range(1, n) if abs(Z[k] - Z[k - 1]) > 0.9 and not CUT[k] and not CUT[k - 1]]
# a 1-frame accent shows as a jump in and a jump out on consecutive frames
accents = [k for k in jumps if k + 1 in jumps and k - 1 not in jumps]
jumps = [k for k in jumps if not any(a_ <= k <= a_ + 2 for a_ in accents[:1])]   # in, out, back
zoom_bad = jumps                                                  # one accent allowed per shot

# moves: segments with speed > 1.5 px/f; count the speed peaks inside each (bell = 1 peak)
sp = speed.copy()
for a_ in accents[:1]: sp[a_ - 1:a_ + 2] = (sp[max(0, a_ - 2)] + sp[min(n - 1, a_ + 1)]) / 2   # the accent is not a second peak
sm = np.convolve(sp, np.ones(9) / 9, mode="same")   # smooth out measurement noise before counting peaks
moving = sm > 1.5; moves, i = [], 0
while i < n:
    if moving[i]:
        j = i
        while j + 1 < n and moving[j + 1]: j += 1
        if j - i >= 8:
            seg = sm[i:j + 1]; top = seg.max()
            peaks = sum(1 for q in range(1, len(seg) - 1) if seg[q] >= seg[q - 1] and seg[q] > seg[q + 1] and seg[q] > 0.6 * top)
            moves.append((i + 1, j + 1, peaks))
        i = j + 1
    else: i += 1
multi = [m for m in moves if m[2] > 1]

still_pct = 100 * float((speed < 1.5).mean())
print(f"{a[0]}: {n + 1} frames · still {still_pct:.0f} % (reference 9-17 %) · longest dead rest {longest} f (max 13)")
print(f"  moves: " + (", ".join(f"f{s}-{e} ({p} peak{'s' if p > 1 else ''})" for s, e, p in moves) or "none"))
print(f"  shakes: {len(shakes)} {shakes[:12]} · sudden zooms: {len(zoom_bad)} {zoom_bad[:12]} · accents used: {min(1, len(accents))}")
if "--verbose" in a:
    for k in range(n): print(k + 1, f"tx {T[k,0]:.2f} ty {T[k,1]:.2f} zoom {Z[k]:.3f}%", "CUT" if CUT[k] else "")
fails = []
if shakes: fails.append(f"{len(shakes)} shakes")
if zoom_bad: fails.append(f"{len(zoom_bad)} sudden zooms")
if longest > 13: fails.append(f"dead camera for {longest} f")
if multi: fails.append(f"{len(multi)} moves with more than one speed peak (stop-go): make each move one bell")
print("PASS" if not fails else "FAIL: " + "; ".join(fails))
sys.exit(1 if fails else 0)
