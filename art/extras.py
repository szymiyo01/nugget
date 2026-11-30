import numpy as np
from scipy import ndimage
from PIL import Image
from px import Canvas, ramp, hexc, noise2, ridge
import sprites as S
from hero import mountains, clouds

KEY = np.array([255, 0, 255], np.uint8)


def rgba(c):
    a = np.dstack([c.a, np.full((c.h, c.w), 255, np.uint8)])
    a[(c.a == KEY).all(-1), 3] = 0
    return a


def panel():
    """Story panel backdrop, 220x220: riverside at golden hour, open in the middle for the product card."""
    W, H = 220, 220
    c = Canvas(W, H)
    sun = (150, 92)
    d = np.hypot(c.xx - sun[0], (c.yy - sun[1]) * 1.4)
    c.ramp_fill(np.ones((H, W), bool), np.clip(c.yy / 120, 0, 1) ** 1.5 * .7 + np.clip(1 - d / 120, 0, 1) ** 2 * .5,
                ramp("#f6ecd8", "#f5e0bd", "#f4d09c", "#f1bd7c"))
    c.dither_fill(c.ellipse(*sun, 26, 26), "#f8d99a", .7)
    c.fill(c.ellipse(*sun, 9, 9), "#ffeaa8"); c.fill(c.ellipse(sun[0] - 1, sun[1] - 1, 6, 6), "#fff4cc")
    clouds(c, [(36, 34, 46, 18, 2), (170, 24, 40, 14, 4)], ("#e9b98a", "#f2cfa4", "#f8e4c6", "#fff8ea"))
    xs = np.arange(W)
    r = np.full(W, 112.0)
    rng = np.random.default_rng(3)
    for _ in range(7):
        p = rng.uniform(-10, W + 10); h = rng.uniform(10, 28)
        r = np.minimum(r, 112 - np.maximum(h - np.abs(xs - p) * .8, 0))
    mountains(c, r + ridge(W, 0, 2, 5, .7), ("#b495a2", "#cda6a8", "#e3bdae", None), 4, cap=("#e6d0cf", "#fde8d6"), haze=("#f1d2b6", 100, 120), rim="#f9dcc0")
    r2 = 118 + 3 * np.sin(xs / 17) + 2 * np.sin(xs / 6)
    hills = c.yy >= r2[None, :]
    c.ramp_fill(hills, np.clip((c.yy - 118) / 30, 0, 1) * .7, ramp("#c79a5a", "#a98a4e", "#8e7c47"))
    c.fill(c.inner_edge(hills, 0, -1), "#efc46e")
    for x in range(-2, W + 2, 3):
        if rng.random() < .3: continue
        h = int(rng.integers(7, 13))
        c.paste(S.pine(h, ("#4a5236", "#5d6441", "#76764a", "#4a3a26"), rim="#e7b765", seed=x + 50), x - 3, int(r2[np.clip(x, 0, W - 1)]) - h + 3)
    # river across the foreground
    top = 150 + 3 * np.sin(xs / 21)
    bot = 182 + 4 * np.sin(xs / 29 + 1)
    river = (c.yy >= top[None, :]) & (c.yy <= bot[None, :])
    bank1 = (c.yy > r2[None, :] + 8) & (c.yy < top[None, :])
    bank2 = c.yy > bot[None, :]
    c.ramp_fill(bank1, np.clip((c.yy - 128) / 24, 0, 1) * .6 + (noise2(W, H, 6, 1, 2) - .5) * .3, ramp("#d8b766", "#c4a556", "#ab9248"))
    c.ramp_fill(river, (c.yy - top[None, :]) / 34, ramp("#cfd8c8", "#a9c0bb", "#87a7a8", "#6a8f95"))
    c.fill(c.inner_edge(river, 0, -1), "#efe4c0")
    c.ramp_fill(bank2, .3 + (noise2(W, H, 6, 9, 2) - .5) * .4, ramp("#c4a556", "#ab9248", "#917c3d"))
    c.fill(c.inner_edge(bank2, 0, -1), "#e7cf94")
    for _ in range(60):
        x = int(rng.integers(0, W)); y = int(rng.integers(152, 182))
        if river[y, x]:
            for k in range(int(rng.integers(1, 5))):
                if river[y, min(W - 1, x + k)]: c.px(x + k, y, "#fff4cf")
    # sluice box with gold on the near bank, rocks, reeds
    for (x, y, w, h, sd) in ((22, 176, 14, 8, 1), (178, 172, 16, 9, 2), (100, 196, 12, 7, 3)):
        c.dither_fill(c.ellipse(x - 2, y + h - 1, w * .7, 2), "#6c5a32", .6)
        c.paste(S.rock(w, h, ("#6e6457", "#958a78", "#bdb09a", "#e3d6bd"), seed=sd), x - w // 2, y)
    sx, sy = 130, 188
    for k in range(26):
        yk = sy - k // 4
        c.px(sx + k, yk, "#8c6a46"); c.px(sx + k, yk + 1, "#6b4a2e"); c.px(sx + k, yk + 2, "#57391f")
        if k % 5 == 2: c.px(sx + k, yk - 1, "#3b2a1c")
    for k in (4, 9, 13, 18, 22):
        c.px(sx + k, sy - k // 4, "#ffd34d")
    for x in (10, 14, 200, 204, 207):
        for dy in range(7): c.px(x, 160 - dy, "#6f6a3a")
        c.px(x, 153, "#8a5a32"); c.px(x, 152, "#8a5a32")
    for (x, base, h, sd) in ((4, 150, 40, 1), (214, 146, 44, 2)):
        c.paste(S.pine(h, ("#3d4a2e", "#56643c", "#7d8748", "#4a3420"), rim="#f0c56c", seed=sd), x - h // 3, base - h)
    return c


def band():
    """Mine track strip, 480x60, transparent sky. Carts are animated separately."""
    W, H = 480, 60
    c = Canvas(W, H, "#ff00ff")
    xs = np.arange(W)
    g = 30 + 2 * np.sin(xs / 19) + 1.5 * np.sin(xs / 7)
    ground = c.yy >= g[None, :]
    c.ramp_fill(ground, np.clip((c.yy - 30) / 30, 0, 1) * .7 + (noise2(W, H, 6, 2, 2) - .5) * .35, ramp("#c4a556", "#ab9248", "#917c3d", "#7a6834"))
    c.fill(c.inner_edge(ground, 0, -1), "#d9c070")
    rng = np.random.default_rng(2)
    for _ in range(120):
        x = int(rng.integers(0, W)); y = int(g[x]) - 1
        for dy in range(int(rng.integers(1, 4))): c.px(x + (dy % 2), y - dy, "#8a7a3c" if dy < 2 else "#c9b060")
    # ballast + rails
    c.fill((c.yy >= 46) & (c.yy <= 51), "#8f8370")
    c.dither_fill((c.yy >= 46) & (c.yy <= 51), "#6f6556", .4)
    for x in range(2, W, 7):
        c.fill((c.xx >= x) & (c.xx <= x + 3) & (c.yy >= 47) & (c.yy <= 50), "#6b4a2e")
        c.fill((c.xx >= x) & (c.xx <= x + 3) & (c.yy == 47), "#8c6a46")
    c.fill(c.yy == 46, "#b9b9c0"); c.fill(c.yy == 45, "#e2e2e6")
    # mine entrance on the left
    hill = c.ellipse(24, 46, 40, 34) & (c.yy < 46)
    c.ramp_fill(hill, np.clip((c.yy - 12) / 34, 0, 1) * .6 + (c.xx < 20) * .2, ramp("#a08a64", "#8a7556", "#6e5c44"))
    c.fill(c.inner_edge(hill, 0, -1), "#c9b38a")
    hole = c.ellipse(26, 46, 11, 14) & (c.yy < 46)
    c.fill(hole, "#1e160f")
    c.fill(((c.xx == 14) | (c.xx == 15) | (c.xx == 37) | (c.xx == 38)) & (c.yy >= 30) & (c.yy < 46), "#6b4a2e")
    c.fill((c.yy >= 29) & (c.yy <= 31) & (c.xx >= 12) & (c.xx <= 40), "#8c6a46")
    c.fill((c.yy == 29) & (c.xx >= 12) & (c.xx <= 40), "#a07c52")
    c.px(26, 34, "#ffd27a"); c.px(26, 35, "#f0a63a")  # lantern
    # nugget pile at the right end
    pile = c.ellipse(452, 45, 22, 10) & (c.yy < 45)
    for (x, y) in zip(*np.where(pile.T)):
        pass
    sh = S._shade_blob(pile[30:45, 430:475], light=(.6, -.8))
    c.paste(sh, 430, 30)
    for (x, y) in ((440, 37), (448, 35), (458, 36), (452, 40), (466, 41)):
        c.px(x, y, "#fff6cf")
    return c


if __name__ == "__main__":
    p = panel(); p.save("/home/claude/site/pixel/panel.png"); p.save("/home/claude/site/pixel/panel_4x.png", 4)
    b = band(); Image.fromarray(rgba(b)).save("/home/claude/site/pixel/band.png")
    Image.fromarray(rgba(b)).resize((1440, 180), Image.NEAREST).save("/home/claude/site/pixel/band_3x.png")
    Image.fromarray(S.cart()).save("/home/claude/site/pixel/cart.png")
    Image.fromarray(S.nug("pan")).save("/home/claude/site/pixel/nug_pan.png")
