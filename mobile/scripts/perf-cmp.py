# Lab only: pixel comparison of the screens shot with one variant against another (python3 perf-cmp.py DIR A B [C ...]):
# for every screen the number of pixels that differ (any channel, and by more than 32), the status bar and the gesture bar cut away,
# and a picture of the differences (red on white, the screen of A faint underneath).
import sys, os
import numpy as np
from PIL import Image

out, a = sys.argv[1], sys.argv[2]
for b in sys.argv[3:]:
    for screen in ("accounts", "operations", "categories", "statistics"):
        fa, fb = (os.path.join(out, f"cmp-{v}-{screen}.png") for v in (a, b))
        if not (os.path.exists(fa) and os.path.exists(fb)):
            print(f"cmp {a} vs {b} {screen}: missing"); continue
        x = np.asarray(Image.open(fa).convert("RGB")).astype(int)
        y = np.asarray(Image.open(fb).convert("RGB")).astype(int)
        h = min(x.shape[0], y.shape[0]); w = min(x.shape[1], y.shape[1])
        top, bottom = int(h * 0.05), int(h * 0.985)
        x, y = x[top:bottom, :w], y[top:bottom, :w]
        d = np.abs(x - y).max(axis=2)
        n_any, n_strong, total = int((d > 0).sum()), int((d > 32).sum()), d.size
        print(f"cmp {a} vs {b} {screen}: differ {n_any} of {total} ({100 * n_any / total:.3f}%), by more than 32: {n_strong} ({100 * n_strong / total:.3f}%)")
        img = (255 - (255 - x) // 6).astype(np.uint8)
        img[d > 0] = (255, 120, 120); img[d > 32] = (200, 0, 0)
        Image.fromarray(img).save(os.path.join(out, f"cmpdiff-{a}-vs-{b}-{screen}.png"))
