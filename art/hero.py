import numpy as np
from scipy import ndimage
from px import Canvas, ramp, hexc, noise2, ridge, BAYER
import sprites as S

W, H = 480, 620
SUN = (420, 198)


def clouds(c, specs, pal):
    """Flat-bottomed cumulus. pal: (shade_deep, shade, body, lit)."""
    for (x, y, w, h, seed) in specs:
        rng = np.random.default_rng(seed)
        m = np.zeros((c.h, c.w), bool)
        for i in range(9):
            bx = x + rng.uniform(-w * .45, w * .45)
            r = rng.uniform(.35, .6) * h * (1.4 - abs(bx - x) / w)
            m |= c.ellipse(bx, y - r * .5, r * 1.5, r)
        m &= c.yy <= y + 1
        top = c.inner_edge(m, 0, -1)
        v = (y - c.yy) / h  # 0 bottom -> 1 top
        lit = (c.xx - x) / w  # sun on the right
        val = np.clip(.15 + v * .75 + lit * .25, 0, .999)
        c.ramp_fill(m, val, ramp(*pal))
        c.fill(top & (c.xx > x - w * .2), pal[3])


def mountains(c, r, pal, crease_seed, cap=None, haze=None, rim=None):
    """Body below ridge r. Lit faces look toward the sun (right); creases run down from peaks."""
    body = c.yy >= r[None, :]
    depth = c.yy - r[None, :]
    nz = noise2(c.w, c.h, 6, crease_seed, 2)
    d = np.clip((2 + depth * .9 + (nz - .5) * 8).astype(int), 1, 60)
    xs = c.xx
    left = r[np.clip(xs - d, 0, c.w - 1)]
    right = r[np.clip(xs + d, 0, c.w - 1)]
    lit = left < right - .5  # the peak is to the left, so this face points right, toward the sun
    dark, mid, light, hi = pal
    c.fill(body, dark)
    c.dither_fill(body & lit, mid, .55)
    c.fill(body & lit & (depth < 18 + nz * 20), mid)
    c.dither_fill(body & lit & (depth < 10 + nz * 10), light, .7)
    if cap:
        capm = body & (depth < 4 + nz * 7) & (r[None, :] < np.percentile(r, 22))
        c.fill(capm & lit, cap[1]); c.fill(capm & ~lit, cap[0])
    if rim:
        c.fill(c.inner_edge(body, 0, -1) & lit, rim)
    if haze:
        col, y0, y1 = haze
        t = np.clip((c.yy - y0) / (y1 - y0), 0, 1)
        c.dither_fill(body, col, t * .85)


def build():
    c = Canvas(W, H)
    # ---------- sky: pale cream at the top (headline sits here), warming toward the sun ----------
    sky = ramp("#f7f1e4", "#f6ead4", "#f6e2c0", "#f5d6a6", "#f3c78a", "#f0b671")
    dist = np.hypot((c.xx - SUN[0]) * .7, (c.yy - SUN[1]) * 1.3)
    v = np.clip(c.yy / 250, 0, 1) ** 1.6 * .75 + np.clip(1 - dist / 260, 0, 1) ** 2 * .55
    c.ramp_fill(np.ones((H, W), bool), v, sky)
    # sun halo rings (stepped, like pixel art light)
    for rr, col, a in ((64, "#f5cf8e", .5), (44, "#f7d898", .7), (30, "#f9e2a8", .85)):
        m = c.ellipse(SUN[0], SUN[1], rr, rr)
        c.dither_fill(m, col, a)
    sun = c.ellipse(SUN[0], SUN[1], 15, 15)
    c.fill(sun, "#ffe9a6")
    c.fill(c.ellipse(SUN[0] - 2, SUN[1] - 2, 11, 11), "#fff3c8")
    c.fill(c.inner_edge(sun, 1, 1) & sun, "#ffd27a")
    # clouds away from the headline
    clouds(c, [(34, 78, 74, 30, 3), (452, 62, 70, 28, 5), (318, 172, 40, 12, 8), (140, 186, 46, 11, 11), (472, 160, 40, 16, 13), (8, 150, 34, 12, 17)],
           ("#e9b98a", "#f2cfa4", "#f8e4c6", "#fff8ea"))
    # birds
    for (x, y) in ((30, 122), (42, 116), (440, 112), (452, 118)):
        for dx, dy in ((-2, -1), (-1, 0), (0, 0), (1, -1), (2, -1), (-3, -1), (3, -2)):
            c.px(x + dx, y + dy + (1 if abs(dx) == 3 else 0), "#6b4f3a")

    # ---------- far range: lavender, sunlit faces, light caps ----------
    xs = np.arange(W)
    def peaky(seed, base, amp, n):
        rng = np.random.default_rng(seed)
        r = np.full(W, float(base))
        for _ in range(n):
            px_ = rng.uniform(-20, W + 20); h = rng.uniform(.35, 1) * amp; wd = rng.uniform(.55, 1.25)
            prof = h - np.abs(xs - px_) * wd
            r = np.minimum(r, base - np.maximum(prof, 0))
        r += (ridge(W, 0, 3.5, seed + 1, .7) )
        return r
    r1 = peaky(21, 228, 32, 14)
    mountains(c, r1, ("#b495a2", "#cda6a8", "#e3bdae", None), 2, cap=("#e6d0cf", "#fde8d6"), haze=("#f1d2b6", 222, 256), rim="#f9dcc0")
    r1b = peaky(33, 240, 20, 12)
    mountains(c, r1b, ("#9a8297", "#b8939b", "#d4aaa2", None), 5, haze=("#efcfb2", 222, 258), rim="#f5cfa9")
    # sun dips behind the range: redraw the part of the sun above the ridge only (it is already behind)
    # mist band
    c.dither_fill((c.yy > 232) & (c.yy < 258), "#f3d9bd", np.clip(1 - abs(c.yy - 246) / 14, 0, 1) * .8)

    # ---------- mid hills with forest, rim-lit by the low sun ----------
    r2 = 246 + 6 * np.sin(xs / 37 + 1) + 4 * np.sin(xs / 13) + 3 * np.sin(xs / 71 + 3)
    hills = c.yy >= r2[None, :]
    hv = np.clip((c.yy - r2[None, :]) / 40, 0, 1)
    c.ramp_fill(hills, .25 + hv * .6, ramp("#c79a5a", "#a98a4e", "#8e7c47", "#73693d"))
    c.fill(c.inner_edge(hills, 0, -1), "#efc46e")
    # treeline on the hills (silhouette pines, rim light on the sun side)
    rng = np.random.default_rng(4)
    for x in range(-4, W + 4, 3):
        if 196 < x < 284 and rng.random() < .75:  # keep a gap where the river comes from
            continue
        if rng.random() < .25:
            continue
        h = int(rng.integers(9, 17))
        spr = S.pine(h, ("#4a5236", "#5d6441", "#76764a", "#4a3a26"), rim="#e7b765", seed=x)
        c.paste(spr, x - spr.shape[1] // 2, int(r2[np.clip(x, 0, W - 1)]) - h + 3)

    for x in range(-4, W + 4, 4):
        if 200 < x < 280 or rng.random() < .35:
            continue
        h = int(rng.integers(14, 22))
        spr = S.pine(h, ("#3f472f", "#525a39", "#6c6c42", "#43341f"), rim="#f0c36a", seed=x + 999)
        c.paste(spr, x - spr.shape[1] // 2, int(r2[np.clip(x, 0, W - 1)]) - h + 10)
    # ---------- meadow ----------
    r3 = 268 + 3 * np.sin(xs / 29) + 2 * np.sin(xs / 9 + 1)
    meadow = c.yy >= r3[None, :]
    mv = np.clip((c.yy - r3[None, :]) / 220, 0, 1)
    nz = noise2(W, H, 10, 7, 3)
    c.ramp_fill(meadow, .15 + mv * .55 + (nz - .5) * .35, ramp("#d8b766", "#c4a556", "#ab9248", "#917c3d", "#776634"))
    c.fill(c.inner_edge(meadow, 0, -1), "#ecc978")
    strips = (np.sin(np.maximum(c.yy - 268, 0) ** 1.15 * .55 + noise2(W, H, 30, 3, 2) * 4) > .55) & meadow
    c.dither_fill(strips, "#9d8a45", .35)

    # ---------- river, from the gap in the trees toward the viewer ----------
    yv = c.yy.astype(float)
    t = np.clip((yv - 262) / (H - 262), 0, 1)
    center = 240 + 46 * np.sin(t * 5.2 + .3) * t ** .8 - 8 * t
    half = 3 + t ** 1.35 * 70
    river = (abs(c.xx - center) <= half) & (yv >= 262)
    c.ramp_fill(river, .15 + t * .65 + (c.xx - center) / np.maximum(half, 1) * .08, ramp("#cfd8c8", "#a9c0bb", "#87a7a8", "#6a8f95", "#557b84"))
    bank = ndimage.binary_dilation(river, iterations=2) & ~river & meadow
    c.fill(bank, "#e7cf94")
    c.fill(ndimage.binary_dilation(river) & ~river & meadow & (c.xx < center), "#9c7f45")
    # sparkles: short horizontal streaks catching the sun
    rng = np.random.default_rng(9)
    for _ in range(140):
        y = int(rng.integers(266, H)); tt = (y - 262) / (H - 262)
        cx = 240 + 46 * np.sin(tt * 5.2 + .3) * tt ** .8 - 8 * tt; hw = 3 + tt ** 1.35 * 70
        x = int(cx + rng.uniform(-.85, .85) * hw); L = int(1 + tt * rng.integers(1, 6))
        for k in range(L):
            if river[y, min(W - 1, x + k)]:
                c.px(x + k, y, "#fff4cf" if rng.random() < .6 else "#e9eedb")

    # ---------- foreground sides (visible beside the product window) ----------
    shadow = "#6c5a32"
    def cast(x, y, w, h):
        m = c.ellipse(x, y, w, h)
        c.dither_fill(m & meadow & ~river, shadow, .55)
    pines = [(14, 330, 54, 1), (44, 344, 40, 2), (-6, 372, 62, 3), (30, 404, 46, 4), (8, 452, 58, 5),
             (468, 320, 56, 6), (440, 338, 42, 7), (486, 366, 64, 8), (452, 404, 48, 9), (472, 456, 60, 10),
             (20, 520, 64, 11), (50, 560, 50, 12), (-4, 610, 76, 13), (458, 528, 62, 14), (436, 574, 48, 15), (482, 616, 80, 16)]
    for (x, base, h, sd) in sorted(pines, key=lambda p: p[1]):
        cast(x - h * .35, base + 1, h * .5, 4)  # long shadow toward the left, away from the sun
        spr = S.pine(h, ("#3d4a2e", "#56643c", "#7d8748", "#4a3420"), rim="#f0c56c", seed=sd)
        c.paste(spr, x - spr.shape[1] // 2, base - h)
    for (x, y, w, h, sd) in ((66, 312, 16, 9, 1), (408, 300, 18, 10, 2), (58, 488, 22, 12, 3), (424, 492, 20, 11, 4), (100, 290, 10, 6, 5), (382, 288, 11, 6, 6), (40, 590, 24, 13, 7), (440, 600, 22, 12, 8)):
        cast(x + w * .1, y + h - 1, w * .8, 2.5)
        spr = S.rock(w, h, ("#6e6457", "#958a78", "#bdb09a", "#e3d6bd"), seed=sd)
        c.paste(spr, x - w // 2, y)
    # grass tufts and flowers
    rng = np.random.default_rng(12)
    for _ in range(260):
        x = int(rng.integers(0, W)); y = int(rng.integers(272, H))
        if river[y, x] or not meadow[y, x] or (60 < x < 420 and y > 282):
            continue
        k = rng.random()
        if k < .12:
            c.px(x, y, ["#f6e7c0", "#e98a6b", "#f0c94c", "#c9a3e0"][int(rng.integers(0, 4))])
        else:
            for dy in range(int(rng.integers(2, 4))):
                c.px(x + (dy % 2) * (1 if k > .5 else -1), y - dy, "#d9c070" if dy == 2 else "#8a7a3c")
    # reeds where the river enters the meadow
    for x in (226, 230, 233, 251, 255):
        for dy in range(6):
            c.px(x, 266 - dy, "#6f6a3a")
        c.px(x, 260, "#8a5a32"); c.px(x, 259, "#8a5a32")
    return c


if __name__ == "__main__":
    c = build()
    c.save("/home/claude/site/pixel/hero.png")
    c.save("/home/claude/site/pixel/hero_3x.png", 3)
    import sprites as S2
    from PIL import Image
    Image.fromarray(S2.nug("pan")).save("/home/claude/site/pixel/nug_pan.png")
    Image.fromarray(S2.nug("pan")).resize((36 * 8, 36 * 8), Image.NEAREST).save("/home/claude/site/pixel/nug_8x.png")
