import json
import numpy as np
from scipy import ndimage
from PIL import Image
from px import Canvas, ramp, hexc, noise2, ridge
import sprites as S
from hero import mountains

W, H = 480, 300
MOON = (402, 52)
FIRE = (318, 262)  # base of the fire


def build():
    c = Canvas(W, H)
    v = np.clip(c.yy / 230, 0, 1) ** 1.3
    c.ramp_fill(np.ones((H, W), bool), v, ramp("#10131f", "#151a2a", "#1b2236", "#232c45", "#2d3854", "#384463"))
    # milky way: a soft diagonal band of dithered light
    band = np.abs((c.yy - 30) - (c.xx - 60) * .32) < 34
    nz = noise2(W, H, 14, 4, 3)
    c.dither_fill(band & (c.yy < 200), "#2a3350", np.clip(1 - np.abs((c.yy - 30) - (c.xx - 60) * .32) / 34, 0, 1) * nz * 1.1)
    rng = np.random.default_rng(3)
    for _ in range(420):
        x, y = int(rng.integers(0, W)), int(rng.integers(0, 210))
        b = rng.random()
        col = "#f4efe6" if b > .85 else "#b9c0d6" if b > .5 else "#6f7a98"
        c.px(x, y, col)
        if b > .975:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                c.px(x + dx, y + dy, "#8f99b8")
    # moon with halo and craters
    for rr, col, a in ((40, "#232c45", .6), (28, "#2c3755", .7), (19, "#3a4668", .6)):
        c.dither_fill(c.ellipse(*MOON, rr, rr), col, a)
    moon = c.ellipse(*MOON, 12, 12)
    mv = np.clip(.55 + (c.xx - MOON[0]) / 24 - (c.yy - MOON[1]) / 30, 0, .999)
    c.ramp_fill(moon, mv, ramp("#c9c4b0", "#e2dcc6", "#f3eedb", "#fffbea"))
    for (x, y, r) in ((398, 48, 2.2), (406, 57, 1.6), (395, 58, 1.3)):
        c.fill(c.ellipse(x, y, r, r) & moon, "#c2bca6")
    # mountains lit by the moon (right)
    xs = np.arange(W)
    def peaky(seed, base, amp, n):
        rng2 = np.random.default_rng(seed)
        r = np.full(W, float(base))
        for _ in range(n):
            p = rng2.uniform(-20, W + 20); h = rng2.uniform(.35, 1) * amp; wd = rng2.uniform(.55, 1.2)
            r = np.minimum(r, base - np.maximum(h - np.abs(xs - p) * wd, 0))
        return r + ridge(W, 0, 3, seed + 1, .7)
    mountains(c, peaky(51, 200, 50, 13), ("#232b42", "#2e3854", "#3d4a6c", None), 7, cap=("#5d6a8e", "#8c99bd"), haze=("#2f3a58", 190, 222), rim="#7d8bb2")
    mountains(c, peaky(57, 214, 30, 12), ("#1b2134", "#242c44", "#303b58", None), 9, haze=("#273150", 200, 230), rim="#5f6d94")
    # hills + treeline
    r2 = 222 + 5 * np.sin(xs / 33 + 2) + 3 * np.sin(xs / 11) + 2 * np.sin(xs / 61)
    hills = c.yy >= r2[None, :]
    c.fill(hills, "#171c2b")
    c.fill(c.inner_edge(hills, 0, -1), "#3c4766")
    rng = np.random.default_rng(8)
    for x in range(-4, W + 4, 3):
        if 190 < x < 262 or rng.random() < .3:
            continue
        h = int(rng.integers(10, 19))
        spr = S.pine(h, ("#10141f", "#151b28", "#1c2333", "#151515"), rim="#3f4b6e", seed=x + 7)
        c.paste(spr, x - spr.shape[1] // 2, int(r2[np.clip(x, 0, W - 1)]) - h + 4)
    # ground
    r3 = 240 + 2 * np.sin(xs / 23) + 2 * np.sin(xs / 7 + 1)
    ground = c.yy >= r3[None, :]
    c.ramp_fill(ground, np.clip((c.yy - 240) / 60, 0, 1) * .8 + (noise2(W, H, 8, 2, 2) - .5) * .3, ramp("#232a3a", "#1e2433", "#191e2b", "#151924"))
    c.fill(c.inner_edge(ground, 0, -1), "#39445e")
    # river with the moon's reflection
    yv = c.yy.astype(float)
    t = np.clip((yv - 236) / (H - 236), 0, 1)
    center = 228 + 20 * np.sin(t * 3) * t - 10 * t
    half = 2 + t ** 1.2 * 52
    river = (abs(c.xx - center) <= half) & (yv >= 236)
    c.ramp_fill(river, .2 + t * .7, ramp("#3a4a6a", "#2f3f5e", "#263453", "#1f2b46"))
    c.fill(ndimage.binary_dilation(river) & ~river & ground, "#4a5677")
    for _ in range(70):
        y = int(rng.integers(240, H)); tt = (y - 236) / (H - 236)
        cx = 228 + 20 * np.sin(tt * 3) * tt - 10 * tt; hw = 2 + tt ** 1.2 * 52
        x = int(cx + rng.uniform(-.7, .7) * hw)
        for k in range(int(1 + tt * 4)):
            if river[y, min(W - 1, x + k)]:
                c.px(x + k, y, "#c9d1e6" if rng.random() < .5 else "#7f8db0")
    # warm light pool around the camp (dithered falloff)
    d = np.hypot((c.xx - FIRE[0]) * .6, (c.yy - FIRE[1]) * 1.4)
    pool = ground & ~river & (d < 62)
    for rr, col, a in ((62, "#262632", .45), (48, "#2f2b34", .5), (34, "#3e3236", .55), (22, "#553b33", .6), (12, "#6e4830", .6)):
        c.dither_fill(pool & (d < rr), col, a)
    # tent, lit from inside
    tx, ty = 352, 266
    tent = c.poly([(tx - 22, ty), (tx, ty - 28), (tx + 22, ty)])
    tv = np.clip(.4 + (c.xx - tx) / -50 + (c.yy - ty + 28) / 60, 0, .999)
    c.ramp_fill(tent, tv, ramp("#8a4a1e", "#b8661f", "#e08f32", "#f3b257"))
    door = c.poly([(tx - 6, ty), (tx, ty - 17), (tx + 6, ty)])
    c.fill(door, "#ffd98a"); c.fill(c.poly([(tx - 3, ty), (tx, ty - 9), (tx + 3, ty)]), "#fff1c2")
    c.outline(tent, "#1a1410")
    c.dither_fill(c.ellipse(tx, ty + 2, 34, 5) & ground & ~tent, "#5c3b2a", .6)
    # logs + stones around the fire
    fx, fy = FIRE
    for (x, y) in ((fx - 7, fy + 1), (fx - 4, fy + 2), (fx + 4, fy + 2), (fx + 7, fy + 1)):
        c.fill(c.ellipse(x, y, 2, 1.4), "#6a6a78")
    for k in range(-6, 7):
        c.px(fx + k, fy - abs(k) // 4, "#5a3a22"); c.px(fx + k, fy + 1 - abs(k) // 5, "#3a2414")
    # Nug by the fire, lit from the left
    nug = S.nug("sit", night=True)
    c.paste(nug, fx - 46, fy - 30)
    c.dither_fill(c.ellipse(fx - 28, fy + 1, 13, 2.4) & ground, "#120f12", .6)
    # pines in the foreground corners
    for (x, base, h, sd) in ((14, 300, 70, 1), (46, 304, 52, 2), (468, 298, 72, 3), (440, 306, 50, 4), (120, 302, 34, 5)):
        spr = S.pine(h, ("#0e1119", "#141925", "#1b2132", "#120f0f"), rim="#4a5679", seed=sd)
        c.paste(spr, x - spr.shape[1] // 2, base - h)
    return c


def fire_frames():
    """3-frame campfire sprite sheet, 15x18 per frame."""
    fw, fh = 15, 18
    sheet = np.zeros((fh, fw * 3, 4), np.uint8)
    rng = np.random.default_rng(1)
    for f in range(3):
        yy, xx = np.mgrid[0:fh, 0:fw]
        sway = (f - 1) * .9
        shape = (np.abs(xx - 7 - sway * (1 - yy / fh) * 2) <= (yy / fh) ** 1.2 * 6.5 + .3) & (yy >= 2 + f % 2)
        tip = (np.abs(xx - 7 - sway * 2.5) <= 1) & (yy >= f) & (yy < 4)
        m = shape | tip
        v = (yy / fh) - np.abs(xx - 7) / 14
        cols = np.where(v > .62, 0, np.where(v > .45, 1, np.where(v > .28, 2, 3)))
        pal = np.stack([hexc("#fff3b0"), hexc("#ffd24a"), hexc("#ff9a2e"), hexc("#d4471f")])
        tile = np.zeros((fh, fw, 4), np.uint8)
        tile[..., :3] = pal[cols]; tile[..., 3] = m * 255
        for _ in range(2):  # sparks
            sx, sy = int(rng.integers(3, 12)), int(rng.integers(0, 5))
            tile[sy, sx] = (255, 214, 120, 255)
        sheet[:, f * fw:(f + 1) * fw] = tile
    return sheet


if __name__ == "__main__":
    c = build()
    c.save("/home/claude/site/pixel/night.png")
    c.save("/home/claude/site/pixel/night_3x.png", 3)
    Image.fromarray(fire_frames()).save("/home/claude/site/pixel/fire.png")
    json.dump({"fire": [FIRE[0] - 7, FIRE[1] - 17]}, open("/home/claude/site/pixel/night.json", "w"))
