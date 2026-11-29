# Cuts rec.mp4 into 20 ms frames, finds the three taps (touch ring at the tab), tracks the lilac "New operation"
# button in the lower right (bbox per frame) and writes strips: frames 0/50/100/200/400 ms after each tap.
import sys, os, subprocess, glob, json
import numpy as np
from PIL import Image

W, H, FPS = 540, 1200, 50
OFFS = [0, 50, 100, 200, 400]

def frames(path):
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", f"fps={FPS},scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    a = np.frombuffer(p.stdout, np.uint8)
    n = a.size // (W * H * 3)
    return a[: n * W * H * 3].reshape(n, H, W, 3)

def fab_box(f):
    # lilac container (about 237,208,240) in the lower part above the tab bar; tolerance for other themes
    reg = f[int(H * .62):int(H * .90)].astype(int)
    m = (abs(reg[..., 0] - 237) < 14) & (abs(reg[..., 1] - 208) < 14) & (abs(reg[..., 2] - 240) < 14)
    ys, xs = np.nonzero(m)
    if xs.size < 150: return None
    return [int(xs.min()), int(xs.max()), int(ys.min() + H * .62), int(ys.max() + H * .62)]

def main(T, n, r, p_ops, p_cat):
    F = frames(os.path.join(T, "rec.mp4"))
    if len(F) < 10:
        print(f"b{n} r{r}: video too short ({len(F)} frames)"); return
    px, py = [int(v) for v in p_ops.split()[:2]]
    cx, cy = [int(v) for v in p_cat.split()[:2]]
    sx, sy = W / 1080.0, H / 2400.0
    # taps: tab positions in 1080x2400 screen pixels -> video pixels; screen may differ, scale by the real size
    size = subprocess.run(["adb", "shell", "wm", "size"], capture_output=True, text=True).stdout.split()[-1]
    sw, sh = [int(v) for v in size.split("x")]
    sx, sy = W / sw, H / sh
    pts = [(px, py), (cx, cy), (px, py)]
    # tap = first frame where the ring appears around the tap point (frame differs from 100 ms before)
    taps, start = [], 0
    for (x, y) in pts:
        X, Y = int(x * sx), int(y * sy); a, b = max(X - 40, 0), max(Y - 40, 0)
        found = None
        for i in range(max(start, 5), len(F)):
            d = np.abs(F[i, b:Y + 40, a:X + 40].astype(int) - F[i - 5, b:Y + 40, a:X + 40].astype(int)).mean()
            if d > 6: found = i; break
        if found is None: print(f"b{n} r{r}: tap not found for {x},{y}"); break
        taps.append(found); start = found + 100   # at least 2 s to the next tap
    rows = []
    for k, t in enumerate(taps):
        name = ["ops-first", "cat-first", "ops-again"][k]
        strip, boxes = [], []
        for o in OFFS:
            i = min(t + o // (1000 // FPS), len(F) - 1)
            strip.append(F[i][int(H * .45):])
            boxes.append(fab_box(F[i]))
        Image.fromarray(np.concatenate(strip, axis=1)).save(os.path.join(T, f"strip-{name}.png"))
        # per-frame track over 0..600 ms
        track = [fab_box(F[min(t + j, len(F) - 1)]) for j in range(0, 31)]
        rows.append({"step": name, "tapFrame": t, "boxes@0/50/100/200/400": boxes, "track20ms": track})
    json.dump(rows, open(os.path.join(T, "fab.json"), "w"))
    for row in rows:
        print(f"b{n} r{r} {row['step']}: " + " | ".join("-" if b is None else f"x{b[0]}-{b[1]} w{b[1]-b[0]+1} y{b[2]}-{b[3]}" for b in row["boxes@0/50/100/200/400"]))

def table(out):
    res = {}
    for jf in sorted(glob.glob(os.path.join(out, "b*-r*", "fab.json"))):
        d = os.path.basename(os.path.dirname(jf)); n = d.split("-")[0][1:]
        for row in json.load(open(jf)):
            tr = [b for b in row["track20ms"] if b]
            ws = {b[1] - b[0] for b in tr}; ys = {(b[2], b[3]) for b in tr}; xs = {b[0] for b in tr}
            none = sum(1 for b in row["track20ms"] if not b)
            moved = (max(ws) - min(ws) > 4) if ws else None
            shifted = (max(xs) - min(xs) > 4) if xs else None
            vshift = (max(a for a, _ in ys) - min(a for a, _ in ys) > 4) if ys else None
            res.setdefault((n, row["step"]), []).append((moved, shifted, vshift, none))
    print("build step : per repeat (width changes / x shifts / y shifts / frames without button in 0-600 ms)")
    for (n, s), v in sorted(res.items(), key=lambda kv: (int(kv[0][0]), kv[0][1])):
        print(n, s, ":", "; ".join(f"w{'Y' if a else 'n'} x{'Y' if b else 'n'} y{'Y' if c else 'n'} gap{g}" for a, b, c, g in v))

if sys.argv[1] == "--table": table(sys.argv[2])
else: main(*sys.argv[1:6])
