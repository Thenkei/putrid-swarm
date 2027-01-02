#!/usr/bin/env python3
"""The newsreader on Hugo's set, taken out of her painting and cut into what moves.

    python tools/news-desk.py [anchor] [report] [studio] [--look <dir>]

`art/raw/plate_news.png` is one flat picture: the presenter, her studio, the report over her shoulder, two blank
banners, and the lines of the screen painted over the lot. Nothing of it is painted again. The bake

- takes the screen's lines off, so that the game can draw its own on a picture that moves;
- cuts her out of the blue, her head off her shoulders along the jaw, her eyes, brows and nose off her face, two loose
  curls and her earrings off her hair, and grows skin, neck and hair where each of them was;
- lays her own painted lips along other outlines for the shapes of speech, her jaw going with them, and lowers her own
  lashes over her eyes for the blinks;
- uncovers the corner of the report she was sitting in front of, and cuts what stirs in it.

`public/assets/sprites/news_anchor.webp` holds her pieces, `news_report.webp` the hospital and `news_studio.webp` the
cloth behind her. `src/render/newscast.json` says where each piece is in its sheet and where it was in the painting, in
the painting's own pixels: drawn there, they are the painting. `--look` also writes sheets to check by eye.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from retouch import RAW, ROOT, area, curve, ink, over, read, save, sewn  # noqa: E402

SPRITES = ROOT / "public/assets/sprites"
MANIFEST = ROOT / "public/assets/manifest.json"
LAYOUT = ROOT / "src/render/newscast.json"

# The ink of this painting, BGR.
INK = np.array((17, 16, 19), np.float32)
H, W = 1024, 1536


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def grey(picture):
    return picture.mean(2, keepdims=True)


# ---------------------------------------------------------------- the painting without the screen's lines

def descanned(picture, lift=30, edge=.2, across=8, along=5, period=16 / 3):
    """The screen's lines are a wave of 16/3 rows over the paint: measured round each pixel where the paint is even, and taken off.

    In logarithms the lines are as deep in a light as in a shadow. What is steeper than a line is drawing, and is not listened to.
    """
    log = np.log(picture + lift)
    window = np.ones((17, 1), np.float32)
    window[0] = window[-1] = .5
    even = cv2.filter2D(log, -1, window / window.sum(), borderType=cv2.BORDER_REFLECT)
    rest = log - even
    flat = np.exp(-(np.abs(rest).max(axis=2) / edge) ** 4)
    slope = np.abs(cv2.Sobel(cv2.GaussianBlur(even, (0, 0), 1.2), cv2.CV_32F, 0, 1)).max(axis=2)
    flat *= np.exp(-(slope / .22) ** 2)
    weight = cv2.GaussianBlur(flat, (0, 0), sigmaX=across, sigmaY=along) + 1e-3
    trust = np.clip(weight / .12, 0, 1)
    rows, out = np.arange(len(picture), dtype=np.float32)[:, None], log.copy()
    for harmonic in (1, 2):
        angle = 2 * np.pi * harmonic / period * rows
        for channel in range(3):
            wave = 0
            for base in (np.cos(angle), np.sin(angle)):
                heard = cv2.GaussianBlur((rest[..., channel] * flat * base).astype(np.float32), (0, 0), sigmaX=across, sigmaY=along)
                wave = wave + heard / weight * 2 * base
            out[..., channel] -= wave * trust
    return np.clip(np.exp(out) - lift, 0, 255).astype(np.float32)


# ---------------------------------------------------------------- her, out of the blue

# The outside of her sleeve's ink where the report is behind her and the blue says nothing.
SLEEVE = [(690, 522), (700, 525.2), (712, 528.8), (722, 531), (740, 535.8), (760, 541), (771, 541.6), (777, 545.5), (781.5, 554), (785.5, 565), (790.5, 580),
          (797, 600), (802, 620), (806, 640), (808.8, 655), (810, 668), (811.2, 680), (815, 690), (819.6, 699), (820.4, 714), (820, 730), (823.5, 743),
          (830, 760), (843, 776.5), (849.5, 795), (853, 809)]
DESK = 806


def cut_out(picture):
    """Her paint without the studio's blue on its edges, and how much of each pixel she covers."""
    blue = picture[..., 0] - picture[..., 2]
    studio = (cv2.GaussianBlur(blue, (0, 0), 1.2) > 24).astype(np.uint8)
    studio[:, 712:] = studio[DESK:] = 0
    count, label, stats, _ = cv2.connectedComponentsWithStats(studio, connectivity=4)
    for i in range(1, count):
        if stats[i, cv2.CC_STAT_AREA] < 14:
            studio[label == i] = 0
    core = cv2.erode(studio, np.ones((3, 3), np.uint8))
    core = np.where(cv2.dilate(core, np.ones((3, 3), np.uint8)) > 0, core, studio).astype(np.float32)

    def round_here(values):
        # The studio's own colour beside each pixel: near by where there is enough of it, else from further off.
        flat = values.reshape(H, W, -1) * core[..., None]
        near, far = (cv2.GaussianBlur(core, (0, 0), s) + 1e-5 for s in (4, 30))
        one, two = (cv2.GaussianBlur(flat, (0, 0), s).reshape(H, W, -1) / w[..., None] for s, w in ((4, near), (30, far)))
        sure = np.clip(near / .03, 0, 1)[..., None]
        return one * sure + two * (1 - sure)

    local = round_here(blue)[..., 0]
    cover = 1 - np.clip((blue - 7) / np.maximum(local * .8 - 7, 8), 0, 1)
    cover = np.clip((cover - .3) / .55, 0, 1)
    cover = np.where(cv2.dilate(studio, np.ones((5, 5), np.uint8)) > 0, cover, 1)
    beside = np.zeros((H, W), np.float32)
    beside[:, 712:] = 1
    sleeve = area((H, W), [(600, 809), (600, 500), (690, 500), *SLEEVE], 0)[..., 0]
    cover = cover * (1 - beside) + sleeve * beside
    cover[DESK:] = 0
    count, label, stats, _ = cv2.connectedComponentsWithStats((cover > .5).astype(np.uint8), connectivity=8)
    her = label == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
    cover = (cover * cv2.dilate(her.astype(np.uint8), np.ones((5, 5), np.uint8))).astype(np.float32)[..., None]
    paint = np.where(cover > .04, (picture - (1 - cover) * round_here(picture)) / np.maximum(cover, .25), picture)
    paint = np.where(beside[..., None] > 0, picture, paint).clip(0, 255).astype(np.float32)
    rim = cv2.erode(cover, np.ones((3, 3), np.uint8)) < .98
    paint[..., 0] = np.where(rim, np.minimum(paint[..., 0], np.maximum(paint[..., 1], paint[..., 2]) + 8), paint[..., 0])
    return paint, cover


# The edge of her face along the jaw: skin above it, ink below.
JAW = [(349.5, 342), (353, 358), (358.5, 377), (364, 394), (372, 408), (385, 417.5), (400, 427.5), (415, 437), (430, 445.5), (445, 452.5), (460, 455.8), (480, 456.5),
       (495, 454), (508, 446.5), (522, 435), (541, 416), (552, 400), (559, 380), (562, 362)]
JAW_INK = 5.4
# Two curls that hang free, each from where it leaves the hair.
CURLS = {
    "curlLeft": dict(pivot=(293, 408), top=408, inside=[(262, 404), (302, 404), (301.5, 419), (297, 440), (303, 458), (314, 464), (304, 492), (258, 492), (258, 440), (272, 414)]),
    "curlRight": dict(pivot=(601, 402), top=402, inside=[(587, 398), (626, 398), (626, 470), (566, 470), (566, 452), (588, 442), (592, 424)]),
}
HOOPS = {
    "hoopLeft": dict(pivot=(334.5, 357), top=362, inside=[(318, 360), (330.5, 357.5), (336, 362), (343, 360), (356, 366), (356, 398), (347, 408), (327, 408), (318, 396)]),
    "hoopRight": dict(pivot=(570.5, 355), top=357, inside=[(569, 356), (577, 355), (588, 368), (588, 396), (576, 405), (564, 402), (560.3, 392), (560.3, 380), (565, 384), (574, 372)]),
}


def jaw_cut(beyond=JAW_INK):
    """Just outside the ink of her jaw, `beyond` pixels from the skin: what is above it is her head."""
    edge = curve(JAW)
    along = np.gradient(edge, axis=0)
    out = edge + np.stack([-along[:, 1], along[:, 0]], 1) / np.hypot(*along.T)[:, None] * beyond
    first, last = (np.argmin(np.hypot(*(out - p).T)) for p in ((373.5, 413), (527, 437)))
    return [(0, 0), (0, 500), (200, 500), (262, 495), (300, 490), (315, 478), (330, 462), (345, 449), (356, 443.5), (366, 441), (372, 440), (371.5, 425),
            *map(tuple, out[first:last + 1]), (533, 433), (541, 437), (562, 463), (570, 472), (600, 478), (700, 480), (700, 0)]


# ---------------------------------------------------------------- her face without its features

def healed(picture, hole, box, grain_from):
    """Skin over a `hole`: the tone runs in from all round it, and the grain is that of a cheek."""
    x0, y0, x1, y1 = box
    tone = cv2.GaussianBlur(picture, (0, 0), 3)
    gap = hole[y0:y1, x0:x1, 0] > .05
    # Only plain skin is asked: not the hair beside it, nor a stroke of ink.
    plain = cv2.erode(((picture[..., 2] > 196) & (picture[..., 2] - picture[..., 0] > 105)).astype(np.uint8), np.ones((7, 7), np.uint8))[y0:y1, x0:x1] > 0
    known = plain & ~(cv2.dilate(gap.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
    sheet, weight = tone[y0:y1, x0:x1] * known[..., None], known.astype(np.float32)
    # Coarse to fine: each pass only fills what the finer ones could not reach.
    filled, done = np.zeros_like(sheet), np.zeros_like(weight)
    for reach in (3, 6, 12, 24, 48, 96):
        share = cv2.GaussianBlur(weight, (0, 0), reach)
        here = np.clip(share / .08, 0, 1) * (1 - done)
        filled += cv2.GaussianBlur(sheet, (0, 0), reach) / (share[..., None] + 1e-6) * here[..., None]
        done += here
    filled /= done[..., None] + 1e-6
    for _ in range(60):
        filled = np.where(known[..., None], tone[y0:y1, x0:x1], cv2.GaussianBlur(filled, (0, 0), 3))
    left, top, right, bottom = grain_from
    grain = (picture - tone)[top:bottom, left:right]
    grain = np.hstack([grain, grain[:, ::-1]])
    grain = np.vstack([grain, grain[::-1]])
    grain = np.tile(grain, (-(-(y1 - y0) // len(grain)), -(-(x1 - x0) // grain.shape[1]), 1))[:y1 - y0, :x1 - x0]
    soft = np.maximum(cv2.GaussianBlur(hole, (0, 0), 1.2)[..., None], hole)[y0:y1, x0:x1].clip(0, 1)
    out = picture.copy()
    out[y0:y1, x0:x1] = over(picture[y0:y1, x0:x1], filled + grain * .9, soft)
    return out


def strokes(shape, lines, width):
    sheet = np.zeros(shape[:2], np.uint8)
    for line in lines:
        cv2.polylines(sheet, [np.round(curve(line) * 16).astype(np.int32)], False, 255, width, cv2.LINE_AA, shift=4)
    return (sheet > 20).astype(np.float32)[..., None]


# ---- her lips, as four lines from one corner to the other
LIP_LEFT, LIP_RIGHT = 435.5, 513.
UPPER_OUT = [(435.5, 383), (438, 381), (441, 378.5), (445, 374), (450, 368), (455, 363.5), (460, 360), (464, 358.6), (467, 358.2), (471, 359.6), (475, 361), (479, 361.6),
             (484, 360.6), (488, 358.8), (491, 358.2), (495, 359.6), (499, 362.8), (503, 367.6), (506.5, 373), (509, 378), (511, 380.5), (513, 382)]
UPPER_IN = [(435.5, 383), (441, 381.3), (446, 379.6), (451, 377.6), (455, 375), (460, 371.8), (465, 370.2), (470, 370), (478, 370.4), (486, 370), (491, 370), (495, 372),
            (499, 375.6), (503, 378.6), (507, 380.2), (510, 381), (513, 382)]
LOWER_IN = [(435.5, 383), (440, 383.8), (450, 384), (460, 383.8), (468, 383.6), (473, 385.2), (478, 386), (484, 385.2), (490, 384.2), (497, 384.4), (503, 383.8), (509, 383), (513, 382)]
LOWER_OUT = [(435.5, 383), (440, 384.6), (444, 388), (448, 392), (452, 396), (456, 398.8), (461, 400.2), (470, 400.8), (480, 401), (490, 400.6), (496, 399), (500, 396), (504, 391),
             (507, 387), (510, 383.6), (513, 382)]
UNDER_LIP = [[(457, 404.5), (470, 403), (485, 402.5), (496, 400)], [(462, 407), (470, 405.5), (488, 405.5), (492, 407)],
             [(448, 424), (451, 420), (454, 417), (460, 411.5), (466, 408.5), (478, 407), (489, 409), (496, 414.5)]]
# ---- her eyes: where the white shows, the upper line first, from the corner by the nose outwards
EYES = {
    "Left": dict(
        upper=[(440.5, 267), (433, 263.2), (428, 259.6), (422, 255.6), (416, 253.4), (410, 253), (404, 255), (399, 258.6), (395, 261.6), (390, 266)],
        lower=[(440.5, 267.4), (434, 268.2), (428, 269), (422, 270.6), (415, 272.4), (408, 273.2), (401, 272.6), (395, 270.4), (390, 267.2)],
        iris=(412.6, 260.4), light=(410, 258.3),
        # All that goes when the lid comes down: the white, the painted upper lash line and its lashes.
        lid=[(443, 269.5), (434, 269.6), (428, 270), (415, 273), (405, 273.6), (397, 272), (391, 270), (384, 268.6), (374, 267), (367, 264), (369, 259.5), (372, 254.5), (378, 250),
             (387, 247), (395, 248), (402, 250.4), (412, 249.2), (424, 249.4), (431, 252.4), (437, 259), (442, 264)],
        band=[(442, 268.5), (433, 264), (428, 260.3), (422, 256.2), (416, 254.4), (404, 255.8), (399, 259.2), (395, 262.2), (389, 267), (385, 268.4), (374, 267), (367, 264), (369, 259.5),
              (372, 254.5), (378, 250), (387, 247), (395, 249.4), (402, 250.8), (412, 250.4), (422, 250.8), (430, 254.4), (437, 261)],
        box=(364, 243, 463, 294), hair=[(404, 205), (404, 210), (396, 222), (388.5, 231), (383.5, 238.5), (377, 247.5), (370, 257), (361, 269), (350, 269), (350, 205)]),
    "Right": dict(
        upper=[(499, 267), (505, 262.6), (510, 259.4), (515, 256.4), (520, 253.2), (526, 252.2), (532, 253.8), (537, 257.6), (541, 261), (545.5, 266)],
        lower=[(499, 267.6), (506, 268.2), (512, 269.4), (518, 270.8), (524, 272), (531, 272), (537, 271), (542, 269), (545.5, 266.4)],
        iris=(524.8, 259.8), light=(520.7, 258),
        lid=[(497, 269.4), (506, 269.4), (512, 270.4), (524, 273), (532, 273), (540, 271.6), (546, 269.4), (552, 267.6), (560, 265.6), (564, 262.5), (562, 257), (558, 252), (551, 248.6),
             (543, 246.4), (536, 249.6), (528, 249.6), (519, 249.6), (512, 251.6), (507, 256), (501, 263)],
        band=[(497.5, 268.5), (505, 263.4), (510, 260.2), (515, 257.2), (520, 254.4), (532, 254.8), (537, 258.4), (541, 261.8), (546, 267), (551, 267.8), (560, 265.6), (564, 262.5),
              (562, 257), (558, 252), (551, 248.6), (543, 247), (536, 250.2), (526, 250), (518, 250.4), (511, 253), (506, 258), (500, 264)],
        box=(482, 243, 569, 294), hair=[(556, 205), (561, 222), (564, 232), (566.6, 240), (567.8, 250), (569, 262), (571.5, 280), (574, 296), (580, 296), (580, 236)]),
}
BROWS = {
    "Left": dict(inside=[(383, 226), (396, 226), (430, 230), (449, 231), (456, 230), (458, 222), (464, 223), (465, 236), (459, 246.4), (450, 247.4), (440, 246.8), (420, 245.3),
                         (405, 242.4), (391, 238.6), (383, 240.2)], pivot=(392, 234)),
    "Right": dict(inside=[(490, 231), (498, 230), (505, 231), (520, 227.5), (543, 219.6), (553, 225), (566.5, 242), (564, 245), (553, 236.4), (547, 234), (540, 235.4), (520, 242.6),
                          (510, 246), (500, 247.4), (492.5, 247), (489.5, 240)], pivot=(556, 232)),
}
NOSE = [(434, 322), (446, 313), (458, 296), (464, 284), (480, 272), (489, 272), (493, 288), (490, 300), (500, 312), (512, 320), (513, 334), (504, 343), (491, 344.6), (470, 344.6), (446, 342), (435, 334)]
CHEEK = (400, 300, 432, 345)


def faceless(picture):
    """Her face with nothing on it but its light: what shows at the edges of a feature that moves."""
    shape = (H, W)
    mouth = np.maximum(area(shape, np.vstack([curve(UPPER_OUT), curve(LOWER_OUT)[::-1]]), 0), strokes(shape, UNDER_LIP, 6))
    mouth = np.maximum(mouth, strokes(shape, [UPPER_OUT, LOWER_OUT], 5))
    skin = healed(picture, cv2.dilate(mouth, np.ones((3, 3), np.uint8))[..., None], (396, 340, 548, 446), CHEEK)
    nose = area(shape, NOSE, 1)
    philtrum = area(shape, [(472, 344), (487, 344), (488, 358), (471, 358)], 1)
    brows = np.maximum(*(cv2.dilate(area(shape, b["inside"], 1), np.ones((5, 5), np.uint8))[..., None] for b in BROWS.values()))
    brows = brows * (1 - np.maximum(*(area(shape, e["hair"], 0) for e in EYES.values())))
    eyes = np.maximum(*(area(shape, [(e["box"][0] + 3, 240), (e["box"][2] - 3, 240), (e["box"][2] - 3, 291), (e["box"][0] + 3, 291)], 1)
                        * (1 - cv2.dilate(area(shape, e["hair"], 0), np.ones((5, 5), np.uint8))[..., None]) for e in EYES.values()))
    bridge = area(shape, [(456, 228), (497, 228), (500, 262), (492, 292), (468, 292), (452, 262)], 1)
    hole = np.maximum.reduce([nose, philtrum, brows, eyes, bridge])
    return skin, healed(skin, hole, (360, 205, 580, 362), CHEEK)


# ---------------------------------------------------------------- speech

MOUTH_BOX = (380, 340, 572, 486)
FINE = 4
ACROSS = np.linspace(0, 1, 801)

# Each shape of the mouth: how wide (1 is the painted mouth), how round, and where the four lines of the lips pass in the
# middle (rows of the painting). `jaw` is how far her chin has come down, `open` how much of the width the lips part on.
# `teeth`, `low` and `tongue` are what is seen inside. The letters are those of the track tools/news-lips.py writes.
SHAPES = {
    # Shut: at rest, and pressed for m, b and p.
    "a": dict(wide=.97, corner=380.2, top=362.6, upper=376.6, lower=378.2, chin=394.6, jaw=-5),
    "b": dict(wide=.95, corner=379.6, top=364.6, upper=375.6, lower=376.9, chin=390.4, jaw=-5.5),
    # f and v, the lip under the teeth; s, z, t, d and n, the teeth nearly met; ch and j, the lips pushed out.
    "c": dict(wide=.95, corner=380.2, top=361.8, upper=370.6, lower=379, chin=392.6, jaw=-4.5),
    "d": dict(wide=1.02, corner=381, top=361.4, upper=370.5, lower=383.4, chin=397.5, jaw=-2.5, low=3.6, round=.35),
    "e": dict(wide=.76, corner=381.6, top=359.4, upper=368.6, lower=386, chin=403, jaw=-.5, low=5.6, round=.8, n=2.4, open=.86),
    # l, the tongue behind the teeth.
    "f": dict(wide=1., corner=381.8, top=361.2, upper=370, lower=389.5, chin=404, jaw=3, tongue=1.35, round=.45),
    # Neither wide nor round, from parted to a cry.
    "g": dict(wide=.97, corner=380.8, top=362.2, upper=373.4, lower=380.8, chin=396.6, jaw=-3, round=.3),
    "h": dict(wide=.98, corner=381.4, top=361.8, upper=371, lower=385, chin=400.4, jaw=-.5, round=.3),
    "i": dict(wide=.99, corner=381.8, top=361.4, upper=370.2, lower=389, chin=404, jaw=3, round=.45, tongue=.4),
    "j": dict(wide=1., corner=382, top=360.8, upper=369.4, lower=393.4, chin=408, jaw=7, round=.55, tongue=.7),
    "k": dict(wide=1., corner=382.4, top=360, upper=368.6, lower=399, chin=413, jaw=11.5, round=.65, n=1.95, tongue=.8),
    # Wide: i, é, è, in.
    "l": dict(wide=1.08, corner=380.4, top=362.8, upper=372.2, lower=381.8, chin=395.8, jaw=-3, round=.3),
    "m": dict(wide=1.1, corner=380.8, top=362.4, upper=371, lower=384.6, chin=398.6, jaw=-1.5, round=.3, low=1.6),
    "n": dict(wide=1.06, corner=381.4, top=361.6, upper=370, lower=388.6, chin=403, jaw=2, round=.4, tongue=.3),
    "o": dict(wide=1.05, corner=381.8, top=361, upper=369.4, lower=393, chin=407.4, jaw=6.5, round=.5, tongue=.65),
    # Round: ou and u, o and eu, o open, an.
    "p": dict(wide=.66, corner=380.8, top=360.6, upper=374.6, lower=380.6, chin=399.4, jaw=-1, round=.9, n=2.1, teeth=0, open=.7),
    "q": dict(wide=.64, corner=381.6, top=360.2, upper=372.8, lower=385, chin=403, jaw=1.5, round=.9, n=2.1, teeth=0, open=.74),
    "r": dict(wide=.74, corner=382, top=360.2, upper=371, lower=388.8, chin=405.6, jaw=4, round=.9, n=2.1, teeth=.75, open=.84),
    "s": dict(wide=.8, corner=382.4, top=360, upper=369.6, lower=393.4, chin=409.4, jaw=8, round=.9, n=2.1, tongue=.5, open=.9),
    "t": dict(wide=.89, corner=382.6, top=360, upper=368.8, lower=398, chin=413, jaw=11.5, round=.8, n=2.1, tongue=.7, open=.95),
}
TEETH = [(450, 377.5), (453.5, 378.6), (457.5, 379.2), (462, 379.6), (467, 380.3), (472, 380.5), (477.3, 380), (482.5, 380.5), (487.5, 380.2), (492, 379.4), (496.5, 378.8), (500, 377.6)]
TEETH_MIDDLE = 476.8


class Mouth:
    """Her lower face, from under the nose to the ink of the chin, for any shape of the lips."""

    def __init__(self, picture, skin, head):
        self.picture, self.skin, self.head = picture, skin, head
        span = LIP_RIGHT - LIP_LEFT
        self.top, self.upper, self.lower, self.chin = (np.interp(ACROSS, (curve(l)[:, 0] - LIP_LEFT) / span, curve(l)[:, 1]) for l in (UPPER_OUT, UPPER_IN, LOWER_IN, LOWER_OUT))
        self.corners = np.interp(ACROSS, [0, 1], [383., 382.])
        x0, y0, x1, y1 = MOUTH_BOX
        yy, xx = np.mgrid[0:(y1 - y0) * FINE, 0:(x1 - x0) * FINE].astype(np.float32)
        self.xx, self.yy = (xx + .5) / FINE - .5 + x0, (yy + .5) / FINE - .5 + y0
        # The strokes under the lip, as how much ink there is: they go down with it.
        ink = ((grey(skin) - grey(picture)) / (grey(skin) - INK.mean() + 1e-3)).clip(0, 1)
        here = np.zeros((H, W, 1), np.float32)
        here[401:424, 446:502] = 1
        here *= np.arange(H)[:, None, None] > np.interp(np.arange(W), LIP_LEFT + ACROSS * span, self.chin)[None, :, None] + .3
        self.strokes = ((ink - .06) / .9).clip(0, 1) * here

    def seen(self, source, x, y):
        out = cv2.remap(source, x.astype(np.float32), y.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        return out if out.ndim == 3 else out[..., None]

    def drawn(self, wide, corner, top, upper, lower, chin, jaw, n=1.8, round=0., open=1., teeth=1., low=0., tongue=0.):
        xx, yy, picture = self.xx, self.yy, self.picture
        half, mid = (LIP_RIGHT - LIP_LEFT) / 2 * wide, (LIP_LEFT + LIP_RIGHT) / 2
        left, right = mid - half, mid + half
        part = (1 - np.minimum(np.abs(2 * ACROSS - 1) / open, 1) ** n) ** (1 / n)
        arch = (1 - round) * np.clip((self.corners - self.upper) / 12.3, 0, 1.03) + round * part
        # The outlines keep their own drawing, only flatter or deeper; a round mouth's are rounder too.
        rim = 1 - np.abs(2 * ACROSS - 1) ** 2.3
        pout = .5 * max(0, round - .6) / .4
        up = (self.corners - self.top) / 20.9 * (1 - pout) + rim * pout
        down = (self.chin - self.corners) / 18.5 * (1 - pout) + rim * pout
        top_line, chin_line = corner - up * (corner - top), corner + down * (chin - corner)
        upper_line, lower_line = corner - (corner - upper) * arch, corner + (lower - corner) * part
        # However wide the mouth opens, there is lip all the way to its corners.
        upper_line = np.maximum(upper_line, top_line + .5 * (self.upper - self.top))
        lower_line = np.minimum(lower_line, chin_line - .45 * (self.chin - self.lower))
        gap = 1.5 * np.sin(np.pi * ACROSS).clip(0, 1) ** .5 + .5 * (1 - np.abs(2 * ACROSS - 1) ** 6)
        middle = (upper_line + lower_line) / 2
        upper_line, lower_line = np.minimum(upper_line, middle - gap / 2), np.maximum(lower_line, middle + gap / 2)
        top_line, chin_line = np.minimum(top_line, upper_line), np.maximum(chin_line, lower_line)

        across = (xx - left) / (right - left)
        inside = (across >= 0) & (across <= 1)
        at = lambda line: np.interp(across, ACROSS, line).astype(np.float32)
        between = lambda a, b: (np.clip((yy - a) * FINE + .5, 0, 1) * np.clip((b - yy) * FINE + .5, 0, 1) * inside)[..., None].astype(np.float32)
        t, u, l, c = map(at, (top_line, upper_line, lower_line, chin_line))
        t0, u0, l0, c0 = map(at, (self.top, self.upper, self.lower, self.chin))
        x = LIP_LEFT + across * (LIP_RIGHT - LIP_LEFT)

        # The chin comes down, and the cheeks with it, less and less towards the ears.
        drop = jaw * smooth((yy - 386) / 30) * smooth((xx - 384) / 46) * smooth((560 - xx) / 42)
        face = self.seen(self.skin, xx, yy - drop)
        line = self.seen(self.strokes, (xx - mid) / (.45 + .55 * wide) + mid, yy - (chin - 401)).clip(0, 1) * (1 - .35 * smooth((jaw - 3) / 8))
        face = over(face, INK, line)
        v = np.clip((yy - l) / np.maximum(c - l, .5), 0, 1)
        face = over(face, self.seen(picture, x, l0 + .6 + (c0 - l0 - 1) * v), between(l - .3, c))
        face = over(face, self.inside(u, upper_line, lower_line, lower, left, right, mid, wide, teeth, low, tongue), between(u, l))
        v = np.clip((yy - t) / np.maximum(u - t, .5), 0, 1)
        face = over(face, self.seen(picture, x, t0 + (u0 - t0) * v), between(t, u + .3))
        for end in (left, right):
            away = np.hypot((xx - end) / 1.9, (yy - corner) / 1.25)
            face = over(face, INK, np.clip((1.25 - away) * 2, 0, 1)[..., None])
        # Cut along the jaw, and melted into the cheeks and under the nose.
        edge = self.seen(self.head, xx, yy - drop).clip(0, 1)[..., 0]
        edge = edge * smooth((xx - 383) / 15) * smooth((569 - xx) / 15) * smooth((yy - 343) / 7)
        size = (MOUTH_BOX[2] - MOUTH_BOX[0], MOUTH_BOX[3] - MOUTH_BOX[1])
        return cv2.resize(face, size, interpolation=cv2.INTER_AREA).clip(0, 255), cv2.resize(edge, size, interpolation=cv2.INTER_AREA)[..., None]

    def inside(self, u, upper_line, lower_line, lower, left, right, mid, wide, teeth, low, tongue):
        xx, yy = self.xx, self.yy
        hole = np.full((*xx.shape, 3), INK, np.float32)
        row = 1 - smooth((np.abs(xx - TEETH_MIDDLE) - 19 * min(1, wide ** .5)) / 5)
        if tongue:
            high = lower - (lower_line - upper_line).max() * .42 * tongue
            bulge = np.clip(1 - ((xx - mid) / ((right - left) * .31)) ** 2, 0, 1) ** .5
            shape = np.clip((yy - (lower + 2 - (lower + 2 - high) * bulge)) / 1.2, 0, 1) * (bulge > 0)
            tone = np.array((66, 58, 128), np.float32) * (1.12 - .5 * np.clip((yy - high) / 12, 0, 1))[..., None]
            furrow = np.exp(-((xx - mid) / 1.3) ** 2) * np.clip((yy - high - 1) / 4, 0, 1) * .35
            hole = over(hole, over(tone, INK, furrow[..., None]), shape[..., None])
        if teeth:
            # The upper row is part of her skull: it is where it was painted, whatever the lips do.
            bite = np.interp(xx, *curve(TEETH).T)
            shape = np.clip((bite - yy) / .5 + .5, 0, 1) * np.clip((yy - u - 1.7) / .9, 0, 1) * row * teeth
            tone = np.array((196, 212, 234), np.float32) * (1 - .16 * smooth((u + 6 - yy) / 5))[..., None]
            for x, depth in ((477.3, .5), (468.2, .28), (486.4, .28), (460.6, .22), (494, .22)):
                tone = tone * (1 - (np.exp(-((xx - x) / .55) ** 2) * depth)[..., None])
            tone = over(tone, (96, 110, 140), smooth((np.abs(xx - TEETH_MIDDLE) - 9) / 14)[..., None] * .42)
            hole = over(hole, tone, shape[..., None])
        if low:
            shape = np.clip((yy - (lower - low + 1.6 * ((xx - TEETH_MIDDLE) / 18) ** 2)) / .5 + .5, 0, 1) * (1 - smooth((np.abs(xx - TEETH_MIDDLE) - 15 * min(1, wide ** .5)) / 5))
            tone = np.full_like(hole, (150, 168, 196))
            for x in (466.5, 471.8, 477, 482.2, 487.5):
                tone = tone * (1 - (np.exp(-((xx - x) / .5) ** 2) * .3)[..., None])
            hole = over(hole, tone, shape[..., None])
        return hole


# ---------------------------------------------------------------- her eyes

# How far down each lid is, and where she looks: down and to the sides in pixels of the painting.
LIDS = {"wide": -.16, "open": 0., "low": .3, "half": .62}
LOOKS = {"At": (0, 0), "Aside": (5.4, .2), "Off": (-5.2, .2), "Down": (.4, 3.4)}


def eye(picture, blank, side, look, lid):
    """One eye with its lid part of the way down (1 is shut): her own lashes, moved, over a white and an iris made whole."""
    e = EYES[side]
    x0, y0, x1, y1 = e["box"]
    fine = 6
    yy, xx = np.mgrid[0:(y1 - y0) * fine, 0:(x1 - x0) * fine].astype(np.float32)
    xx, yy = (xx + .5) / fine - .5 + x0, (yy + .5) / fine - .5 + y0
    seen = lambda source, x, y: cv2.remap(source, x.astype(np.float32), y.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    row = lambda line: np.interp(xx, *(lambda c: c[np.argsort(c[:, 0])])(curve(line)).T)
    upper, lower = row(e["upper"]), row(e["lower"])
    ends = sorted((e["upper"][0][0], e["upper"][-1][0]))
    among = smooth((xx - ends[0] + 2) / 4) * smooth((ends[1] + 2 - xx) / 4)
    # The lower lid comes up a little to meet the other.
    meet = lower - 1.1 * max(0, lid)
    edge = upper + (meet - upper) * lid * .97 if lid >= 0 else upper + lid * (lower - upper)
    fall = (edge - upper) * among

    # Without the eye: the crease, the shadow by the nose, the lower lashes and the strokes under it stay.
    gone = area((H, W), e["lid"], .5)
    socket = over(picture, blank, gone)
    out = seen(socket, xx, yy)
    # A lid that is down is skin in its own shadow.
    if lid > 0:
        shade = smooth((yy - (upper - 3)) / 3) * np.clip((edge - yy) / 1.5, 0, 1) * among
        out = out * (1 - shade[..., None] * np.array((.2, .17, .1), np.float32))

    # The ball: its white, darker under the lid, and the iris.
    if lid < 1:
        white = np.array((168, 186, 217), np.float32) * (1.04 - .34 * np.exp(-np.clip(yy - edge, 0, None) / 2.6) - .22 * smooth((np.abs(xx - sum(ends) / 2) - 15) / 11))[..., None]
        cx, cy = e["iris"][0] + LOOKS[look][0], e["iris"][1] + LOOKS[look][1]
        away = np.hypot(xx - cx, yy - cy)
        iris = np.full_like(out, INK)
        brown = np.array((44, 58, 92), np.float32) * (.55 + .75 * smooth((yy - cy + 4) / 11))[..., None]
        iris = over(iris, brown, np.clip((8.5 - away) * 2, 0, 1)[..., None])
        iris = over(iris, INK, np.clip((4.9 - np.hypot(xx - cx, (yy - cy + .3))) * 2, 0, 1)[..., None])
        iris = over(iris, INK, smooth((cy - 1.5 - yy) / 4)[..., None])
        light = np.hypot(xx - e["light"][0] - LOOKS[look][0], (yy - e["light"][1] - LOOKS[look][1]) * .92)
        iris = over(iris, (214, 232, 246), np.clip((2.15 - light) * 2, 0, 1)[..., None])
        ball = over(white, iris, np.clip((10.7 - away) * 2, 0, 1)[..., None])
        opening = np.clip((yy - edge) * 2 + .5, 0, 1) * np.clip((meet + .3 - yy) * 2 + .5, 0, 1) * ((xx > ends[0]) & (xx < ends[1]))
        out = over(out, ball, opening[..., None].astype(np.float32))

    # Her lash line comes down with the lid, thinner as it closes, and the lashes with it.
    band = area((H, W), e["band"], .4)
    ink = ((grey(blank) - grey(picture)) / np.maximum(grey(blank) - INK.mean(), 1)).clip(0, 1) * band
    thin = 1 - .5 * max(0, lid)
    y = upper + (yy - edge) / thin
    lash = seen(((ink - .1) / .8).clip(0, 1), xx, np.where(yy <= edge + .8, np.minimum(y, upper + .6), y))
    if lid > 0:
        # What stood up above the lid's outer corner lies down.
        lash = lash * (1 - smooth((lid - .25) / .5) * smooth((edge - 7.5 * thin - yy) / 2))
    out = over(out, INK, lash[..., None].clip(0, 1))
    if lid >= 1:
        bow = np.clip(1 - np.abs((yy - edge + .4) / (2.3 * (.45 + .55 * np.sin(np.pi * np.clip((xx - ends[0]) / (ends[1] - ends[0]), 0, 1))) + .2)) ** 3, 0, 1) * ((xx > ends[0] - .5) & (xx < ends[1] + .5))
        out = over(out, INK, bow[..., None].astype(np.float32))

    size = (x1 - x0, y1 - y0)
    out = cv2.resize(out, size, interpolation=cv2.INTER_AREA).clip(0, 255)
    ry, rx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    soft = smooth((ry - y0 + .5) / 5) * smooth((y1 - .5 - ry) / 6) * smooth((rx - x0 + .5) / 5) * smooth((x1 - .5 - rx) / 5)
    hair = cv2.GaussianBlur(cv2.dilate(area((H, W), e["hair"], 0), np.ones((3, 3), np.uint8)), (0, 0), 1)[y0:y1, x0:x1]
    return out, (soft * (1 - hair))[..., None].astype(np.float32)


# ---------------------------------------------------------------- the pieces

class Sheet:
    """Pieces packed on shelves, each with where it was in the painting. A piece drawn here may be `fine` times as sharp as the painting."""

    def __init__(self, width):
        self.width, self.pieces, self.fine = width, [], {}

    def add(self, name, paint, cover, left, top, fine=1):
        solid = np.argwhere(cover[..., 0] > 1 / 255)
        (t, l), (b, r) = solid.min(0), solid.max(0) + 1
        if fine > 1:
            self.fine[name] = fine
            l, t = l // fine * fine, t // fine * fine
        self.pieces.append((name, paint[t:b, l:r], cover[t:b, l:r], left + int(l) // fine, top + int(t) // fine))

    def packed(self):
        x = y = tall = 0
        places = {}
        for piece in sorted(self.pieces, key=lambda p: -p[1].shape[0]):
            h, w = piece[1].shape[:2]
            if x + w + 2 > self.width:
                x, y, tall = 0, y + tall + 2, 0
            places[piece[0]] = (x, y)
            x, tall = x + w + 2, max(tall, h)
        sheet, alpha = np.zeros((y + tall, self.width, 3), np.float32), np.zeros((y + tall, self.width, 1), np.float32)
        layout = {}
        for name, paint, cover, left, top in self.pieces:
            x, y = places[name]
            h, w = paint.shape[:2]
            sheet[y:y + h, x:x + w], alpha[y:y + h, x:x + w] = paint, cover
            layout[name] = [x, y, w, h, left, top] + ([self.fine[name]] if name in self.fine else [])
        return sheet, alpha, layout


def put(canvas, piece, dx=0, dy=0):
    _, paint, cover, left, top = piece
    h, w = paint.shape[:2]
    y, x = top + dy, left + dx
    canvas[y:y + h, x:x + w] = over(canvas[y:y + h, x:x + w], paint, cover)


# ---------------------------------------------------------------- the report over her shoulder

REPORT = (722, 116, 1507, 706)
TAPE = [(1063, 586), (1100, 581), (1140, 575), (1200, 566.3), (1240, 560.6), (1290, 555.4), (1340, 550), (1372, 546.4), (1440, 541), (1440, 543.6), (1380, 549.4), (1377, 560),
        (1340, 564.2), (1290, 571.6), (1240, 578), (1200, 582.6), (1140, 590.6), (1100, 596.6), (1063, 601)]
# Who stands behind the glass, their backs to it, and the two posts of the door in front of them.
PEOPLE = {
    "visitor": [(1219, 470), (1240, 470), (1241, 500), (1240, 549), (1220, 549), (1217, 512)],
    "doctor": [(1239, 464), (1262, 464), (1268, 484), (1280, 500), (1280, 520), (1264, 520), (1264, 553), (1240, 553), (1238, 505)],
    "patient": [(1278, 470), (1292, 470), (1295, 490), (1295, 556), (1278, 556), (1275.6, 512), (1275.6, 500)],
}
POSTS = [(1262.6, 436, 1270.6, 560), (1295, 434, 1301.6, 556)]
GLASS = [[(1174, 419), (1206, 415), (1206, 432), (1174, 434)], [(1212, 414), (1261, 410), (1261, 428), (1212, 432)], [(1266, 410), (1295, 408), (1295, 426), (1266, 428)],
         [(1301, 407), (1319, 406), (1319, 425), (1301, 426)], [(1175, 447), (1205, 444), (1205, 513), (1175, 513)], [(1212, 440), (1264, 437), (1264, 561), (1212, 566)],
         [(1270, 440), (1295, 438), (1295, 556), (1270, 560)], [(1301, 439), (1319, 438), (1319, 512), (1301, 512)]]
LAMP = [(1216, 396), (1230, 393), (1252, 392.4), (1260, 396), (1246, 400), (1226, 400)]


def uncovered(picture):
    """The corner of the report her shoulder was in front of: the tail of the van, its wheel, and the ground with its leaves."""
    out = picture.copy()
    ground = sewn(picture, [(858, 664, 1010, 704)], 110, 112, block=24, lap=8, seed=4)
    out[598:708, 716:828] = ground * np.linspace(.84, 1, 110)[:, None, None]
    grain = (picture - cv2.GaussianBlur(picture, (0, 0), 2.5))[520:538, 872:932]
    grain = np.tile(np.vstack([grain, grain[::-1]]), (2, 2, 1))[:62, :112]
    fills = [
        ([(716, 528), (828, 532), (828, 584), (716, 582)], (148, 150, 176)),
        ([(716, 560), (828, 563), (828, 584), (716, 582)], (128, 128, 150)),
        ([(716, 537), (828, 540.5), (828, 553.5), (716, 550.5)], (112, 62, 44)),
        ([(716, 582), (828, 583.5), (828, 604), (716, 603)], (36, 31, 33)),
    ]
    for points, colour in fills:
        out = over(out, colour, area((H, W), points, .5))
    out[526:588, 716:828] += grain
    for line, width in (([(741, 520), (740, 552), (738, 581)], 1.1), ([(774, 520), (773.6, 552), (773, 581)], 1.1), ([(716, 551), (828, 554)], 1.), ([(716, 582), (828, 583.5)], 2.)):
        out = ink(out, line, width, INK)
    disc = lambda r, cx=752, cy=585: area((H, W), [(cx + r * np.cos(a), cy + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 40)[:-1]], .5)
    arch = disc(23) * (np.arange(H) < 584)[:, None, None]
    out = over(out, INK, arch.astype(np.float32))
    for radius, colour in ((19, (38, 35, 37)), (11.5, (88, 82, 86)), (9.5, (52, 48, 50)), (3.5, (104, 98, 102))):
        out = over(out, colour, disc(radius))
    # The end of the barrier, whose foot she sat on.
    for line, width in (([(812.5, 566), (812.5, 646)], 7), ([(823, 648), (810, 677)], 7)):
        out = ink(out, line, width, INK)
    for line, width in (([(812.5, 564), (812.5, 645)], 4), ([(823, 647), (810.6, 675)], 4)):
        out = ink(out, line, width, (176, 172, 190))
    hid = cv2.dilate(area((H, W), [(600, 809), (600, 500), (690, 500), *SLEEVE], 0), np.ones((7, 7), np.uint8))
    return over(picture, out, cv2.GaussianBlur(hid, (0, 0), .8)[..., None])


def somebody(tall, hand):
    """A patient in a hospital gown, seen against the light: `tall` painted pixels from head to heel, one `hand` up on the glass or none."""
    wide, high = 80 * FINE, 132 * FINE
    shape = np.zeros((high, wide), np.uint8)
    at = lambda x, y: (40 * FINE + x * tall * FINE, 124 * FINE + (y - 1) * tall * FINE)
    fixed = lambda points: np.round(np.array([at(x, y) for x, y in points]) * 16).astype(np.int32)

    def limb(points, widths):
        for (a, b), (wa, wb) in zip(zip(points, points[1:]), zip(widths, widths[1:])):
            for t in np.linspace(0, 1, 90):
                centre = fixed([(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)])[0]
                cv2.circle(shape, tuple(map(int, centre)), round((wa + (wb - wa) * t) * tall * FINE * 8), 255, -1, cv2.LINE_AA, 4)

    def cloth(points):
        cv2.fillPoly(shape, [fixed(points)], 255, cv2.LINE_AA, 4)

    # The head hangs to one side, hair on end; the shoulder on that side is the lower.
    cv2.ellipse(shape, cv2.RotatedRect(at(.034, .078), (.083 * tall * FINE, .118 * tall * FINE), 19), 255, -1, cv2.LINE_AA)
    rng, lean = np.random.default_rng(5), np.radians(19)
    for angle in np.radians(np.linspace(188, 352, 21)):
        skull = np.array((.0415 * np.cos(angle), .059 * np.sin(angle)))
        turned = np.array((skull[0] * np.cos(lean) - skull[1] * np.sin(lean), skull[0] * np.sin(lean) + skull[1] * np.cos(lean)))
        out, slant = 1.16 + .24 * rng.random(), (rng.random() - .5) * .014
        limb([(.034 + turned[0] * .9, .078 + turned[1] * .9), (.034 + turned[0] * out + slant, .078 + turned[1] * out)], [.017, .003])
    limb([(.022, .125), (.006, .175)], [.044, .056])
    cloth([(-.028, .15), (-.096, .176), (-.126, .214), (-.153, .302), (-.104, .322), (-.09, .28), (-.082, .42), (-.094, .54), (-.116, .664), (-.07, .681), (-.022, .67), (.03, .684), (.08, .672),
           (.112, .66), (.09, .54), (.078, .42), (.086, .29), (.096, .24), (.088, .192), (.046, .158)])
    limb([(-.05, .655), (-.046, .79), (-.056, .95), (-.084, .986)], [.054, .046, .027, .026])
    limb([(.05, .655), (.043, .79), (.058, .95), (.094, .986)], [.054, .046, .027, .026])
    limb([(-.125, .29), (-.141, .385), (-.136, .505)], [.042, .035, .023])
    limb([(-.136, .505), (-.131, .56)], [.032, .014])
    if hand:
        cloth([(.07, .18), (.112, .206), (.168, .262), (.146, .318), (.084, .29)])
        limb([(.135, .282), (.186, .318), (.182, .18)], [.042, .038, .022])
        limb([(.182, .168), (.18, .15)], [.036, .044])
        for root, tip in (((.165, .15), (.139, .116)), ((.17, .14), (.162, .083)), ((.179, .137), (.182, .072)), ((.188, .139), (.202, .08)), ((.196, .147), (.221, .1))):
            limb([root, tip], [.0135, .009])
    else:
        cloth([(.07, .18), (.108, .206), (.15, .296), (.104, .318), (.084, .29)])
        limb([(.125, .285), (.139, .385), (.134, .505)], [.042, .035, .023])
        limb([(.134, .505), (.129, .562)], [.032, .014])
    body = smooth((cv2.GaussianBlur(shape.astype(np.float32) / 255, (0, 0), 1.5) - .3) / .4)
    # The light behind throws the shape on the floor, towards us.
    rows, columns = np.mgrid[0:high, 0:wide].astype(np.float32)
    x, y = at(0, .995)
    floor = smooth(1.25 - np.hypot((columns - x) / (.2 * tall * FINE), (rows - y) / (.024 * tall * FINE))) * .55
    return np.maximum(body, floor)[..., None].astype(np.float32)


def report(picture):
    """The hospital with nobody in its doorway and the van's lamps off, and everything that stirs in front of it."""
    sheet = Sheet(REPORT[2] - REPORT[0])
    whole = uncovered(picture)
    left, top, right, bottom = REPORT
    blank = whole.copy()
    warm = whole[..., 2:] - whole[..., :1]
    red, green, blue = whole[..., 2], whole[..., 1], whole[..., 0]

    # ---- the lamps of the van: what they throw is one colour too many
    rows, columns = np.mgrid[0:H, 0:W].astype(np.float32)
    near = lambda x, y, rx, ry: smooth(1.25 - np.hypot((columns - x) / rx, (rows - y) / ry))
    for name, reach, bar, dull in (
        ("red", near(776, 456, 62, 52), [(761, 455), (797, 456), (798, 467), (760, 466)], (40, 36, 92)),
        ("blue", near(828, 458, 58, 50), [(818, 457), (843, 459), (846, 467), (818, 466)], (104, 52, 34)),
    ):
        # Lit by a lamp a thing is that lamp's colour; without it, it is as dark as its darkest channel, in the grey of the dusk.
        if name == "red":
            lit = np.clip((red - green - 20) / 45, 0, 1) * (1 - np.clip((green - blue - 10) / 25, 0, 1))
        else:
            lit = np.clip((blue - red - 24) / 45, 0, 1)
        calm = over(whole, whole.min(axis=2, keepdims=True) * np.array((1.12, 1, 1.06), np.float32) + 4, cv2.GaussianBlur(lit, (0, 0), 1.2)[..., None])
        calm = over(calm, np.array(dull, np.float32) * (.8 + .4 * (rows[..., None] < 460)), area((H, W), bar, .6))
        sheet.add(name, whole, (reach * (rows > 404))[..., None].astype(np.float32), 0, 0)
        blank = over(blank, calm, reach[..., None].astype(np.float32))

    # ---- the doorway, empty
    empty = blank.copy()
    floor, base = whole[542:552, 1213:1220].mean((0, 1)), whole[520:537, 1213:1217].mean((0, 1))
    for x0, x1, high in ((1212, 1265, whole[452:464, 1222:1258].mean((0, 1))), (1269, 1297, whole[456:470, 1273:1292].mean((0, 1)))):
        here = np.where(rows[..., None] < 516, high * (1 - .1 * smooth((rows[..., None] - 470) / 46)), np.where(rows[..., None] < 540, base, floor))
        here = cv2.GaussianBlur(here.astype(np.float32), (0, 0), 1.4)
        inside = ((columns >= x0) & (columns < x1) & (rows >= 464) & (rows < 557)).astype(np.float32)
        someone = np.maximum.reduce([area((H, W), p, 2) for p in PEOPLE.values()])
        empty = over(empty, here, cv2.GaussianBlur(inside, (0, 0), .6)[..., None] * someone)
    for x0, y0, x1, y1 in POSTS:
        post = area((H, W), [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], .4)
        empty = over(empty, whole, post)
        sheet.add(f"post{x0:.0f}", whole, post * (rows > 462)[..., None], 0, 0)
    # The doctor is whole behind the post: his coat runs on from one side of it to the other.
    coat = whole.copy()
    for row in range(484, 533):
        coat[row, 1261:1274] = whole[row, 1248:1261][::-1]
    for name, outline in PEOPLE.items():
        shape = area((H, W), outline, .8) * (1 - smooth((warm - 84) / 40))
        if name == "doctor":
            shape = np.maximum(shape, area((H, W), [(1259, 482), (1266, 484.5), (1273, 491), (1273, 508), (1266, 532), (1259, 532)], .6))
        firm = cv2.morphologyEx((shape[..., 0] > .5).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        count, label, stats, _ = cv2.connectedComponentsWithStats(firm, connectivity=4)
        body = cv2.dilate((label == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])).astype(np.uint8), np.ones((3, 3), np.uint8))
        sheet.add(name, coat if name == "doctor" else whole, shape * body[..., None], 0, 0)
    # One who faces the glass, once the light has failed: a shape against it, no more. Farther in, then with a hand on the pane.
    for name, tall, x, feet, hand in (("far", 79, 1233, 549, False), ("near", 106, 1235, 562, True)):
        shape = somebody(tall, hand)
        sheet.add(name, np.full((*shape.shape[:2], 3), INK + (8, 5, 8), np.float32), shape, x - 40, feet - 124, FINE)
    # Its lights failing: the panes and the lamp go dark together.
    panes = np.maximum.reduce([area((H, W), g, .8) for g in GLASS])
    spill = near(1244, 480, 150, 120)[..., None] * .34
    dark = np.maximum(np.maximum(panes * .86, area((H, W), LAMP, .8) * .8), spill)
    sheet.add("dark", np.full_like(whole, (30, 21, 17)), dark.astype(np.float32), 0, 0)
    # A lit window on the first floor that will not stay lit.
    pane = area((H, W), [(913, 443), (936, 441), (936, 483), (913, 484)], .6)
    sheet.add("window", np.full_like(whole, (62, 47, 42)), pane * smooth((warm - 40) / 50) * .92, 0, 0)

    # ---- the tape across the yard, and the branch above it
    sheet.add("tape", whole, area((H, W), TAPE, .5), 0, 0)
    tree = np.maximum(smooth((warm[..., 0] - 42) / 34), smooth((66 - whole.mean(2)) / 26))
    tree = tree * area((H, W), [(700, 100), (1004, 100), (1004, 170), (930, 168), (872, 236), (842, 300), (800, 356), (700, 356)], 6)[..., 0]
    sheet.add("branch", whole, tree[..., None].astype(np.float32) * (rows > top + 1)[..., None] * (columns > left + 1)[..., None], 0, 0)

    for i, (name, paint, cover, x, y) in enumerate(sheet.pieces):
        if name in sheet.fine:
            continue
        ry, rx = np.mgrid[y:y + cover.shape[0], x:x + cover.shape[1]]
        sheet.pieces[i] = (name, paint, cover * ((rx >= left) & (rx < right) & (ry >= top) & (ry < bottom))[..., None], x, y)
    sheet.pieces.append(("yard", empty[top:bottom, left:right], np.ones((bottom - top, right - left, 1), np.float32), left, top))
    return sheet


# ---------------------------------------------------------------- the wall behind her

# The hill village as the report shows it over the hospital's roof.
SKYLINE = [(790, 300), (820, 294), (830, 291), (836, 283), (838, 288), (846, 283), (850, 287), (855, 280), (858, 284), (866, 277), (872, 273), (882, 270), (887, 274), (895, 267), (902, 271), (906, 268),
           (912, 272), (913, 266), (924, 267), (932, 263), (934.6, 259), (937, 263), (944, 265), (944, 252), (946.6, 250), (949.5, 233), (952.4, 250), (955, 252), (955, 268), (960, 268),
           (968, 264), (970, 267), (976, 267), (980, 262), (986, 261), (998, 262), (1006, 261), (1012, 264), (1017, 262), (1024, 267), (1032, 267), (1036, 272), (1037, 256), (1039, 248),
           (1041, 257), (1045, 245), (1048, 258), (1050, 260), (1051, 276), (1060, 273), (1064, 275), (1090, 268), (1130, 276)]

LIGHTS = [(877, 281), (889, 287), (895, 287), (916, 277), (933, 272), (943, 267), (950, 257), (963, 280), (985, 275), (998, 271), (1010, 271), (1029, 276)]


def waves(seed, shape, size, turn=.6):
    """Broad strokes of a brush: noise drawn out along one direction."""
    rng = np.random.default_rng(seed)
    noise = cv2.GaussianBlur(rng.standard_normal(shape).astype(np.float32), (0, 0), sigmaX=size * 2.4, sigmaY=size)
    h, w = shape
    out = cv2.warpAffine(noise, cv2.getRotationMatrix2D((w / 2, h / 2), np.degrees(turn), 1), (w, h), borderMode=cv2.BORDER_REFLECT)
    return (out - out.mean()) / out.std()


def studio(picture, width=1216, height=880):
    """Her backdrop in the painting's two blues and its grain: the valley at night, the same hill as in the report."""
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    dusk = smooth(y / height * 1.5)[..., None]
    wall = np.array((112, 68, 52), np.float32) * (1 - dusk) + np.array((176, 116, 88), np.float32) * dusk
    dabs = smooth(waves(3, (height, width), 34) * 1.5 + waves(5, (height, width), 5) * .32 + .2)[..., None]
    wall = wall * (.86 + .18 * dabs)

    def ridge(base, high, seed):
        rng = np.random.default_rng(seed)
        return [(-10, height + 10), *curve([(t * width, base - high * v) for t, v in zip(np.linspace(-.05, 1.05, 9), rng.random(9))]), (width + 10, height + 10)]

    wall = over(wall, wall * .84, area((height, width), ridge(480, 170, 12), 2.2))
    place = lambda px, py: ((px - 830) * 4.6 - 60, (py - 233) * 3.7 + 330)
    hill = [place(*point) for point in SKYLINE]
    wall = over(wall, np.array((116, 72, 56), np.float32) * (.9 + .2 * dabs), area((height, width), [(-10, height + 10), (-10, hill[0][1] + 20), *hill, (width + 10, hill[-1][1]), (width + 10, height + 10)], 1.5))
    for px, py in LIGHTS:
        glow = np.exp(-(((x - place(px, py)[0]) / 5) ** 2 + ((y - place(px, py)[1]) / 4) ** 2))[..., None]
        wall = over(wall, (150, 206, 236), (glow * .8).astype(np.float32))
    wall = over(wall, np.array((96, 59, 47), np.float32) * (.88 + .24 * dabs), area((height, width), ridge(720, 110, 23), 2.2))
    grain = (picture - cv2.GaussianBlur(picture, (0, 0), 2))[716:804, 900:1240]
    grain = np.tile(np.vstack([grain, grain[::-1]]), (6, 4, 1))[:height, :width]
    light = 1.14 - .5 * smooth(np.hypot((x / width - .5) / .74, (y / height - .46) / .82) * 1.05 - .14)
    return (wall * light[..., None] + grain * .9).clip(0, 255)


def anchor(picture):
    """Her, in pieces."""
    paint, cover = cut_out(picture)
    head = area((H, W), jaw_cut(), .5) * cover
    # Between her skin and the cut there is ink and nothing else: no sliver of neck leaves with her chin.
    below = (1 - area((H, W), jaw_cut(1.8), .5)) * head * (np.arange(W) > 374)[None, :, None] * (np.arange(W) < 530)[None, :, None]
    own = over(paint, INK, below.astype(np.float32))
    skin, blank = faceless(own)
    sheet = Sheet(1280)

    # ---- her shoulders: where her head was, the shadow of it
    body = cover * (1 - area((H, W), jaw_cut(), .5))
    under = area((H, W), [(364, 446), (364, 404), (390, 404), (420, 424), (470, 436), (512, 424), (529, 408), (530, 446), (526, 470), (376, 470)], .5)
    under = under * (1 - body)
    shoulders = over(paint, INK, under / np.maximum(body + under, 1e-3))
    sheet.add("body", shoulders[396:DESK], (body + under)[396:DESK], 0, 396)

    # ---- what hangs: lifted off, and black hair where it lay on hair
    bare, bare_cover = blank.copy(), head.copy()
    for name, curl in CURLS.items():
        inside = area((H, W), curl["inside"], .5)
        rows = np.arange(H, dtype=np.float32)[:, None, None]
        piece = head * inside * smooth((rows - curl["top"] + 4) / 8)
        sheet.add(name, paint, piece, 0, 0)
        bare_cover = bare_cover * (1 - inside * smooth((rows - curl["top"] - 2) / 6))
    for name, hoop in HOOPS.items():
        inside = area((H, W), hoop["inside"], .4)
        gold = smooth((paint[..., 2:] - 62) / 60) * inside
        sheet.add(name, paint, gold, 0, 0)
        bare = over(bare, INK + 4, cv2.dilate(inside * (paint[..., 2:] > 40), np.ones((3, 3), np.uint8))[..., None].clip(0, 1) * inside)

    # ---- her face: the chin is the mouth's business
    mouth = Mouth(own, skin, head)
    x0, y0, x1, y1 = MOUTH_BOX
    shut, _ = mouth.drawn(**SHAPES["a"])
    always = np.minimum.reduce([mouth.drawn(**shape)[1] for shape in SHAPES.values()])
    chin = np.zeros((H, W, 1), np.float32)
    chin[y0:y1, x0:x1] = np.maximum(always, (mouth.drawn(**SHAPES["k"])[1] > .99) * 1.)
    chin[:410] = 0
    bare_cover = bare_cover * (1 - chin * smooth((np.arange(H, dtype=np.float32)[:, None, None] - 412) / 10))
    sheet.add("head", bare, bare_cover, 0, 0)
    for letter, shape in SHAPES.items():
        sheet.add(f"mouth-{letter}", *mouth.drawn(**shape), x0, y0)

    nose = cv2.GaussianBlur(area((H, W), NOSE, 0), (0, 0), 2.2)[..., None]
    nose = smooth(nose * 1.5 - .1) * (np.arange(H)[:, None, None] < 348)
    sheet.add("nose", paint, nose.astype(np.float32), 0, 0)
    for side, brow in BROWS.items():
        hair = ((grey(blank) - grey(paint)) / np.maximum(grey(blank) - INK.mean(), 1)).clip(0, 1)
        sheet.add(f"brow{side}", np.full_like(paint, INK), ((hair - .12) / .74).clip(0, 1) * area((H, W), brow["inside"], .6), 0, 0)
    for side in EYES:
        x, y = EYES[side]["box"][:2]
        for look_name in LOOKS:
            for lid_name, lid in LIDS.items():
                if (lid_name == "wide" and look_name != "At") or (lid_name == "open" and look_name == "Down"):
                    continue
                sheet.add(f"eye{side}{look_name}-{lid_name}", *eye(paint, blank, side, look_name, lid), x, y)
        sheet.add(f"eye{side}-shut", *eye(paint, blank, side, "At", 1.), x, y)

    return sheet


PIVOTS = {name: list(part["pivot"]) for name, part in {**CURLS, **HOOPS, "browLeft": BROWS["Left"], "browRight": BROWS["Right"]}.items()}


def bake(part, look):
    """One of the three pictures: its size, and where its pieces are in it."""
    picture = descanned(descanned(read(RAW / "plate_news.png")))
    if part == "studio":
        pixels, alpha, places = studio(picture), None, None
    else:
        sheet = {"anchor": anchor, "report": report}[part](picture)
        pixels, alpha, places = sheet.packed()
    save(SPRITES / f"news_{part}.webp", pixels, {"anchor": 90, "report": 86, "studio": 74}[part], alpha)
    if look:
        look.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(look / f"{part}.png"), (pixels if alpha is None else over(np.full_like(pixels, (150, 110, 90)), pixels, alpha)).clip(0, 255).astype(np.uint8))
        if part == "anchor":
            sheets(look, sheet, picture)
    return part, pixels.shape, places


def main():
    args = sys.argv[1:]
    look = Path(args[args.index("--look") + 1]) if "--look" in args else None
    parts = [part for part in ("anchor", "report", "studio") if part in args] or ["anchor", "report", "studio"]
    with ProcessPoolExecutor(len(parts)) as pool:
        baked = list(pool.map(bake, parts, [look] * len(parts)))
    layout = json.loads(LAYOUT.read_text("utf8")) if LAYOUT.exists() else {}
    layout["pivots"] = PIVOTS
    layout.update({part: places for part, _, places in baked if places})
    LAYOUT.write_text(json.dumps(layout, indent=1) + "\n", "utf8")
    text = MANIFEST.read_text("utf8")
    manifest = json.loads(text)
    for part, (height, width, _), _ in baked:
        manifest[f"news_{part}"] = {"file": f"sprites/news_{part}.webp", "w": width, "h": height}
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + text[len(text.rstrip()):], "utf8")


def sheets(look, sheet, picture):
    """What to check by eye: every mouth and every eye on her face, and her put back together beside the painting."""
    pieces = {p[0]: p for p in sheet.pieces}
    write = lambda name, image: cv2.imwrite(str(look / f"{name}.png"), image.clip(0, 255).astype(np.uint8))

    def whole(mouth="h", eyes="At-open", brow=(0, 0), face=(0, 0), head=(0, 0)):
        out = np.full((H, W, 3), (110, 75, 62), np.float32)
        put(out, pieces["body"])
        put(out, pieces["head"], *head)
        put(out, pieces[f"mouth-{mouth}"], face[0] + head[0], face[1] + head[1])
        put(out, pieces["nose"], face[0] + head[0], face[1] + head[1])
        for side in EYES:
            put(out, pieces[f"eye{side}{eyes}"], face[0] + head[0], face[1] + head[1])
            put(out, pieces[f"brow{side}"], face[0] + head[0] + brow[0], face[1] + head[1] + brow[1])
        for name in (*CURLS, *HOOPS):
            put(out, pieces[name], *head)
        return out

    write("whole", np.hstack([picture[:820, 180:720], whole()[:820, 180:720], whole("k", "At-wide", (0, -4), (3, 1), (0, -3))[:820, 180:720]]))

    def grid(cells, wide):
        cells = [cv2.resize(c, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC) for c in cells]
        cells += [np.zeros_like(cells[0])] * (-len(cells) % wide)
        return np.vstack([np.hstack(cells[i:i + wide]) for i in range(0, len(cells), wide)])

    write("mouths", grid([whole(letter)[300:490, 372:580] for letter in SHAPES], 5))
    names = [p[len("eyeLeft"):] for p in pieces if p.startswith("eyeLeft")]
    write("eyes", grid([whole("a", name)[205:300, 355:585] for name in names], 3))


if __name__ == "__main__":
    main()
