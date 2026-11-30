"""Tiny pixel-art engine: palette ramps, ordered dithering, shaded shapes, sprites."""
import numpy as np
from PIL import Image
from scipy import ndimage

BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 + 1 / 32


def hexc(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.uint8)


def ramp(*hs):
    return np.stack([hexc(h) for h in hs])


class Canvas:
    def __init__(s, w, h, bg="#000000"):
        s.w, s.h = w, h
        s.a = np.zeros((h, w, 3), np.uint8)
        s.a[:] = hexc(bg)
        s.yy, s.xx = np.mgrid[0:h, 0:w]
        s.bay = BAYER[s.yy % 4, s.xx % 4]

    # value field v in [0,1] -> color on ramp with ordered dithering
    def ramp_fill(s, mask, v, r, dither=True):
        n = len(r) - 1
        v = np.clip(v, 0, 1) * n
        i = np.floor(v).astype(int)
        f = v - i
        i = np.clip(i, 0, n)
        j = np.clip(i + 1, 0, n)
        pick = np.where(dither & (f > s.bay), j, i) if dither else np.where(f > .5, j, i)
        col = r[pick]
        s.a[mask] = col[mask]

    def fill(s, mask, color):
        s.a[mask] = hexc(color) if isinstance(color, str) else color

    def dither_fill(s, mask, color, amount):
        """Fill a fraction `amount` (scalar or field) of mask pixels using the Bayer pattern."""
        m = mask & (np.broadcast_to(amount, mask.shape) > s.bay)
        s.fill(m, color)

    def blend(s, mask, color, t):
        c = hexc(color).astype(float)
        t = np.broadcast_to(t, mask.shape)[mask][:, None]
        s.a[mask] = (s.a[mask] * (1 - t) + c * t).astype(np.uint8)

    def px(s, x, y, color):
        if 0 <= x < s.w and 0 <= y < s.h:
            s.a[y, x] = hexc(color) if isinstance(color, str) else color

    def poly(s, pts):
        from matplotlib.path import Path
        p = Path(pts)
        pts2 = np.stack([s.xx.ravel() + .5, s.yy.ravel() + .5], 1)
        return p.contains_points(pts2).reshape(s.h, s.w)

    def ellipse(s, cx, cy, rx, ry):
        return ((s.xx + .5 - cx) / rx) ** 2 + ((s.yy + .5 - cy) / ry) ** 2 <= 1

    def outline(s, mask, color, sides="all"):
        """Paint the 1px outer border of mask."""
        d = ndimage.binary_dilation(mask, structure=np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]])) & ~mask
        s.fill(d, color)

    def inner_edge(s, mask, dx, dy):
        """Pixels of mask whose neighbour at (dx,dy) is outside the mask."""
        sh = np.zeros_like(mask)
        ys = slice(max(dy, 0), s.h + min(dy, 0)); yd = slice(max(-dy, 0), s.h + min(-dy, 0))
        xs = slice(max(dx, 0), s.w + min(dx, 0)); xd = slice(max(-dx, 0), s.w + min(-dx, 0))
        sh[yd, xd] = mask[ys, xs]
        return mask & ~sh

    def paste(s, spr, x, y):
        """spr: RGBA uint8 array."""
        h, w = spr.shape[:2]
        x0, y0 = max(0, x), max(0, y)
        x1, y1 = min(s.w, x + w), min(s.h, y + h)
        if x1 <= x0 or y1 <= y0:
            return
        sub = spr[y0 - y:y1 - y, x0 - x:x1 - x]
        m = sub[..., 3] > 127
        region = s.a[y0:y1, x0:x1]
        region[m] = sub[..., :3][m]

    def save(s, path, scale=1):
        im = Image.fromarray(s.a)
        if scale > 1:
            im = im.resize((s.w * scale, s.h * scale), Image.NEAREST)
        im.save(path, optimize=True)
        return im


def noise2(w, h, scale, seed=0, octaves=3):
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        sc = max(1, int(scale / (2 ** o)))
        g = rng.random((h // sc + 2, w // sc + 2))
        up = ndimage.zoom(g, sc, order=1)[:h, :w]
        out += up * amp
        tot += amp
        amp *= .5
    return out / tot


def ridge(w, base, amp, seed, rough=.55, peaks=None):
    """1D midpoint-displacement ridge line (y per column)."""
    rng = np.random.default_rng(seed)
    n = 1
    while n < w:
        n *= 2
    pts = np.zeros(n + 1)
    pts[0], pts[-1] = rng.uniform(-1, 1), rng.uniform(-1, 1)
    step, a = n, 1.0
    while step > 1:
        half = step // 2
        for i in range(half, n, step):
            pts[i] = (pts[i - half] + pts[i + half]) / 2 + rng.uniform(-a, a)
        a *= rough
        step = half
    r = base + pts[:w] * amp
    if peaks:
        xs = np.arange(w)
        for px_, py_, wd in peaks:
            r = np.minimum(r, py_ + np.abs(xs - px_) * (wd))
    return r
