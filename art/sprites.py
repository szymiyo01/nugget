"""Hand-built pixel sprites: Nug (the gold nugget mascot), pines, rocks, carts."""
import numpy as np
from scipy import ndimage
from px import hexc, BAYER

GOLD = [hexc(h) for h in ("#7a4a06", "#b9740a", "#e39b12", "#f6c232", "#ffe07a", "#fff6cf")]
OUT = hexc("#3a2610")


def _shade_blob(mask, light=(0.7, -0.75), ramp=GOLD, spec=True, rim=None):
    """Shade a filled mask like a lumpy 3D object lit from `light` (dx, dy)."""
    h, w = mask.shape
    dist = ndimage.distance_transform_edt(mask)
    yy, xx = np.mgrid[0:h, 0:w]
    cy, cx = ndimage.center_of_mass(mask)
    ry = max(1, (mask.any(1).sum()) / 2); rx = max(1, (mask.any(0).sum()) / 2)
    nx = (xx - cx) / rx; ny = (yy - cy) / ry
    bulge = np.clip(dist / max(1, dist.max()), 0, 1) ** .6
    v = .45 + .42 * (nx * light[0] + ny * light[1]) + .25 * bulge
    # facets: a few flat planes, like a real nugget
    v += .08 * np.sign(np.sin(xx * .9 + yy * 1.7)) * (bulge > .35)
    v = np.clip(v, 0, .999)
    n = len(ramp) - 1
    t = v * n
    i = np.floor(t).astype(int); f = t - i
    bay = BAYER[yy % 4, xx % 4]
    i = np.where(f > bay, np.minimum(i + 1, n), i)
    out = np.zeros((h, w, 4), np.uint8)
    rgb = np.stack(ramp)[i]
    out[..., :3] = rgb; out[..., 3] = mask * 255
    if rim is not None:
        # coloured rim light on the side facing a second light (e.g. campfire)
        edge = mask & ~ndimage.binary_erosion(mask)
        side = (nx * rim[0] + ny * rim[1]) > .2
        out[edge & side, :3] = hexc(rim[2])
    if spec:
        sy, sx = int(cy - ry * .45), int(cx + rx * .35)
        for dy, dx in ((0, 0), (0, 1), (1, 0), (-1, 1)):
            if 0 <= sy + dy < h and 0 <= sx + dx < w and mask[sy + dy, sx + dx]:
                out[sy + dy, sx + dx, :3] = hexc("#ffffff")
    return out


def nug(pose="pan", night=False):
    """Nug, 36x36. pose: 'pan' (holding a gold pan), 'sit' (by the fire)."""
    W, H = 36, 36
    yy, xx = np.mgrid[0:H, 0:W]
    cx, cy = 18, 14
    ang = np.arctan2(yy - cy, xx - cx)
    r = 11 + 1.1 * np.sin(ang * 3 + .9) + .7 * np.sin(ang * 5 + 2.4) + .5 * np.sin(ang * 7)
    body = np.hypot(xx - cx, (yy - cy) * 1.05) <= r
    light, ramp, rim = (0.6, -0.8), GOLD, None
    if night:
        ramp = [hexc(h) for h in ("#2a1d1a", "#4f3420", "#7b5222", "#a8742a", "#d79a3a", "#f3c46a")]
        light, rim = (-0.9, -0.1), (-1, .05, "#ffd27a")
    spr = _shade_blob(body, light=light, ramp=ramp, spec=not night, rim=rim)
    edge = ndimage.binary_dilation(body) & ~body
    spr[edge, :3] = OUT; spr[edge, 3] = 255
    def P(x, y, c):
        spr[y, x, :3] = hexc(c); spr[y, x, 3] = 255
    # eyes
    for x in (13, 21):
        for dy in range(3):
            P(x, 11 + dy, "#2b1a0b"); P(x + 1, 11 + dy, "#2b1a0b")
        P(x + 1, 11, "#ffffff")
    # cheeks + smile
    for x in (10, 11, 24, 25):
        P(x, 15, "#f0894a" if not night else "#c46a3a")
    for (x, y) in ((15, 16), (16, 17), (17, 17), (18, 17), (19, 17), (20, 16)):
        P(x, y, "#2b1a0b")
    # legs
    for x in (14, 21):
        for y in range(25, 30):
            P(x, y, "#3a2610"); P(x + 1, y, "#3a2610")
        for dx in (-1, 0, 1, 2):
            P(x + dx, 30, "#3a2610")
    if pose == "pan":
        pan = (((xx - 18) / 16.5) ** 2 + ((yy - 27.5) / 3.6) ** 2) <= 1
        inner = (((xx - 18) / 13.5) ** 2 + ((yy - 27) / 2.1) ** 2) <= 1
        spr[pan, :3] = hexc("#6d5a46"); spr[pan, 3] = 255
        spr[pan & (yy >= 29), :3] = hexc("#4e3f31")
        spr[inner, :3] = hexc("#a48d6c")
        spr[inner & (yy <= 26), :3] = hexc("#c2ab86")
        pe = ndimage.binary_dilation(pan) & ~pan
        spr[pe, :3] = OUT; spr[pe, 3] = 255
        for (x, y, c) in ((12, 27, "#ffd34d"), (13, 26, "#fff2a8"), (17, 27, "#f2ae1c"), (18, 26, "#ffd34d"), (22, 27, "#ffe07a"), (23, 26, "#e39b12"), (15, 28, "#e39b12")):
            P(x, y, c)
        # arms: from the body sides down to the pan rim
        for (x, y) in ((6, 18), (5, 19), (4, 20), (4, 21), (3, 22), (3, 23), (3, 24), (29, 18), (30, 19), (31, 20), (31, 21), (32, 22), (32, 23), (32, 24)):
            P(x, y, "#3a2610")
    else:
        for (x, y) in ((7, 19), (6, 20), (6, 21), (7, 22), (28, 19), (29, 20), (29, 21), (28, 22)):
            P(x, y, "#3a2610")
    return spr


def pine(h, palette, rim=None, seed=0):
    """A shaded pine tree sprite of height h. palette: (dark, mid, light, trunk). rim: colour lit from the right."""
    rng = np.random.default_rng(abs(int(seed)))
    w = int(h * .62) | 1
    W = w + 2
    yy, xx = np.mgrid[0:h, 0:W]
    cx = W // 2
    trunk_h = max(2, h // 8)
    crown = np.zeros((h, W), bool)
    tiers = max(3, h // 7)
    top = 0
    for t in range(tiers):
        y0 = int(top + t * (h - trunk_h) / tiers * .78)
        y1 = int(y0 + (h - trunk_h) / tiers * 1.55)
        half = (t + 1.2) / tiers * w / 2
        for y in range(y0, min(y1, h - trunk_h)):
            k = (y - y0) / max(1, y1 - y0)
            hw = half * (.25 + .75 * k) + rng.uniform(-.6, .6)
            crown[y, max(0, int(cx - hw)):min(W, int(cx + hw) + 1)] = True
    crown[0, cx] = True
    trunk = (yy >= h - trunk_h - 1) & (abs(xx - cx) <= max(0, h // 26)) & ~crown
    out = np.zeros((h, W, 4), np.uint8)
    dark, mid, light, tr = [hexc(c) for c in palette]
    nx = (xx - cx) / (w / 2)
    v = .35 + .55 * nx + .15 * rng.random((h, W))
    bay = BAYER[yy % 4, xx % 4]
    col = np.where((v > .62)[..., None], light, np.where(((v > .3) | ((v > .2) & (bay < .5)))[..., None], mid, dark))
    out[crown, :3] = col[crown]; out[crown, 3] = 255
    # tier undersides shadow
    under = crown & ~np.roll(crown, -1, axis=0)
    out[under & (xx < cx + 2), :3] = dark
    if rim:
        edge = crown & ~np.roll(crown, -1, axis=1)
        out[edge & (xx >= cx), :3] = hexc(rim)
    out[trunk, :3] = tr; out[trunk, 3] = 255
    return out


def rock(w, h, palette, seed=0):
    """Rounded rock lit from the top right. palette: (dark, mid, light, highlight)."""
    rng = np.random.default_rng(abs(int(seed)))
    yy, xx = np.mgrid[0:h, 0:w]
    ang = np.arctan2(yy - h * .75, xx - w / 2)
    r = 1 + .12 * np.sin(ang * 4 + rng.uniform(0, 6))
    m = (((xx + .5 - w / 2) / (w / 2)) ** 2 + ((yy + .5 - h * .85) / (h * .85)) ** 2) <= r
    m[int(h * .85):] &= (yy[int(h * .85):] < h)
    out = np.zeros((h, w, 4), np.uint8)
    pal = [hexc(c) for c in palette]
    v = .5 + .35 * (xx - w / 2) / (w / 2) - .45 * (yy - h / 2) / (h / 2)
    bay = BAYER[yy % 4, xx % 4]
    idx = np.clip((v * 3 + bay - .5).astype(int), 0, 3)
    out[..., :3] = np.stack(pal)[idx]
    out[..., 3] = m * 255
    edge = m & ~ndimage.binary_erosion(m)
    out[edge & (yy > h * .5), :3] = pal[0]
    return out


def cart(full=True):
    """Mine cart with nuggets, 26x18."""
    W, H = 26, 18
    out = np.zeros((H, W, 4), np.uint8)
    def P(x, y, c):
        if 0 <= x < W and 0 <= y < H:
            out[y, x, :3] = hexc(c); out[y, x, 3] = 255
    # nugget pile
    if full:
        yy, xx = np.mgrid[0:H, 0:W]
        pile = (((xx - 13) / 10.5) ** 2 + ((yy - 7.5) / 4.2) ** 2 <= 1) & (yy <= 8)
        sh = _shade_blob(pile, light=(.6, -.8))
        for (x, y) in zip(*np.where(pile.T)):
            out[y, x] = sh[y, x]
        for (x, y) in ((6, 5), (10, 4), (15, 3), (19, 5), (12, 6), (17, 6)):
            P(x, y - 1, "#fff6cf")
        for (x, y) in ((8, 6), (13, 5), (18, 7), (11, 7), (21, 7)):
            P(x, y, "#b9740a")
    # body
    for y in range(8, 14):
        inset = (y - 8) // 3
        for x in range(2 + inset, 24 - inset):
            c = "#6b4a2e" if y < 10 else "#57391f"
            if x in (2 + inset, 23 - inset) or y == 13:
                c = "#2e1e12"
            if y == 8:
                c = "#8c6a46"
            if (x - 2) % 7 == 0 and 8 < y < 13:
                c = "#3b2a1c"
            P(x, y, c)
    for x in range(1, 25):
        P(x, 8, "#a07c52" if x not in (1, 24) else "#2e1e12")
    # bolts
    for x in (5, 20):
        P(x, 10, "#c9a46a")
    # wheels
    for cx in (7, 18):
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                if dx * dx + dy * dy <= 5:
                    P(cx + dx, 15 + dy, "#2a2a2e" if dx * dx + dy * dy > 1 else "#77777e")
        P(cx, 15, "#b5b5bb")
    return out
