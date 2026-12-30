#!/usr/bin/env python3
"""Bake the paintings for the search boards.

    python tools/search-props.py [name …]      writes src/assets/search/<name>.webp

Each painting in art/raw/search is keyed and fitted to the frame of the original stand-in.
Keep the stand-ins as framing templates and as fallbacks for missing paintings (docs/ART_SEARCH.md).

An object is outlined loosely by hand and grabCut finds its ink. Needs opencv-python, numpy and pillow.
"""

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageOps

from search_bag import BAG, layer_of
from search_locks import LOCKS
from search_traps import TRAPS

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
OUT = ROOT / "src/assets/search"


def paint(source):
    """A painting as RGB floats."""
    if not isinstance(source, str):
        return source
    path = ROOT / source if "/" in source else RAW / f"{source}.png"
    return np.asarray(Image.open(path).convert("RGB")).copy()


def cut(source, outline, loose=5, sure=7):
    """The object inside `outline` (source pixels) as RGBA, its edge found within `loose` px of the hand's."""
    return trim(found(paint(source), outline, loose, sure)[0])


def found(picture, outline, loose, sure):
    """The same with the frame it was found in: twice the size of the source, from that corner of it."""
    pts = np.array(outline, np.int32)
    x0, y0 = np.maximum(pts.min(0) - 14, 0)
    x1, y1 = np.minimum(pts.max(0) + 14, [picture.shape[1], picture.shape[0]])
    crop = picture[y0:y1, x0:x1]
    hand = np.zeros(crop.shape[:2], np.uint8)
    cv2.fillPoly(hand, [pts - [x0, y0]], 255)
    grow = cv2.dilate(hand, np.ones((loose, loose), np.uint8))
    core = cv2.erode(hand, np.ones((sure * 2 + 1, sure * 2 + 1), np.uint8))
    mask = np.where(core > 0, cv2.GC_FGD, np.where(hand > 0, cv2.GC_PR_FGD, np.where(grow > 0, cv2.GC_PR_BGD, cv2.GC_BGD))).astype(np.uint8)
    big = cv2.resize(crop, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    mask = cv2.resize(mask, None, fx=2, fy=2, interpolation=cv2.INTER_NEAREST)
    cv2.grabCut(cv2.cvtColor(big, cv2.COLOR_RGB2BGR), mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
    inside = np.isin(mask, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8)
    inside = cv2.morphologyEx(inside, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    inside = cv2.morphologyEx(inside, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(inside)
    inside = (labels == 1 + stats[1:, cv2.CC_STAT_AREA].argmax()).astype(np.float32)
    # The rim keeps the ink and drops the last pixel of whatever stood behind it.
    alpha = cv2.GaussianBlur(cv2.erode(inside, np.ones((3, 3), np.uint8)), (0, 0), 1.0)
    return np.dstack([big, (alpha * 255).astype(np.uint8)]), (x0, y0)


def trim(rgba, margin=2):
    ys, xs = np.nonzero(rgba[..., 3] > 8)
    return rgba[max(0, ys.min() - margin):ys.max() + margin + 1, max(0, xs.min() - margin):xs.max() + margin + 1]


def fit(rgba, width):
    height = round(rgba.shape[0] * width / rgba.shape[1])
    return np.asarray(Image.fromarray(rgba).resize((width, height), Image.LANCZOS))


def ground(source, box, size, shade=1.0, tint=None):
    """A piece of floor or bench, enlarged to lie under a board."""
    x, y, w, h = box
    crop = Image.fromarray(paint(source)[y:y + h, x:x + w]).resize(size, Image.LANCZOS)
    pixels = np.asarray(crop).astype(np.float32) * shade
    if tint is not None:
        grey = pixels.mean(2, keepdims=True)
        pixels = grey / 128 * np.array(tint, np.float32)
    return pixels.clip(0, 255).astype(np.uint8)


def unkeyed(picture):
    """Magenta to transparency, and its glow off the ink."""
    r, g, b = (picture[..., i].astype(np.float32) for i in range(3))
    key = np.minimum(r, b) - g
    alpha = 1 - np.clip((key - 40) / 110, 0, 1)
    rim = cv2.dilate((alpha < 1).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    spill = np.where(rim, np.maximum(key, 0), 0)
    return np.dstack([r - spill, g, b - spill, alpha * 255]).clip(0, 255).astype(np.uint8)


# ── A carton whose near corner is clear of the trolley's rail: its right half, mirrored, makes the left one.
def parcel():
    half = paint("plate_loc_post")[450:578, 452:526]
    mask = np.zeros(half.shape[:2], np.uint8)
    cv2.fillPoly(mask, [np.array([[0, 6], [18, 4], [69, 20], [69, 97], [0, 119]], np.int32)], 255, cv2.LINE_AA)
    left = half[:, ::-1].astype(np.float32)
    lid = np.zeros(half.shape[:2], np.uint8)
    cv2.fillPoly(lid, [np.array([[0, 6], [18, 4], [69, 20], [0, 42]], np.int32)], 1)
    left *= np.where(lid[:, ::-1, None] > 0, 1, .74)
    rgba = np.dstack([np.hstack([left.clip(0, 255).astype(np.uint8), half]), np.hstack([mask[:, ::-1], mask])])
    rgba = cv2.resize(rgba, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    colour = np.ascontiguousarray(rgba[..., :3])
    middle = 148
    def twine(*points):
        line = [np.array(points, np.int32)]
        cv2.polylines(colour, line, False, (52, 32, 16), 9, cv2.LINE_AA)
        cv2.polylines(colour, line, False, (226, 196, 138), 5, cv2.LINE_AA)
    twine((middle - 72, 220), (middle - 72, 60), (middle + 64, 24), )
    twine((middle + 72, 216), (middle + 72, 62), (middle - 66, 26))
    twine((12, 124), (middle, 168), (286, 122))
    return fit(trim(np.dstack([colour, rgba[..., 3]])), 200)


# ── The bicycle's front wheel, stood upright: tyre and rim from the quarter that neither fork nor mudguard
#    touches, folded round so that its ends meet, and the spokes drawn again.
def wheel():
    picture = paint("plate_loc_post")
    centre, across, down, size = (652.5, 853.5), 91.0, 102.5, 480
    grid = np.linspace(-1.04, 1.04, size, dtype=np.float32)
    u, v = np.meshgrid(grid, grid)
    radius, angle = np.hypot(u, v), np.degrees(np.arctan2(v, u)) + 180
    fold = np.abs((angle / 90) % 2 - 1) * 78 - 32
    face = cv2.remap(picture, (centre[0] + radius * np.cos(np.radians(fold)) * across).astype(np.float32),
                     (centre[1] + radius * np.sin(np.radians(fold)) * down).astype(np.float32), cv2.INTER_CUBIC)
    ring = np.clip((radius - .80) * 70, 0, 1) * np.clip((1.0 - radius) * 90, 0, 1)
    spokes = Image.new("RGBA", (size * 2, size * 2), (0, 0, 0, 0))
    drawn = np.asarray(spokes).copy()
    middle, hub, rim = size, 30, int(size / 1.04 * .815)
    for i in range(28):
        at, side = 2 * np.pi * i / 28, 1 if i % 2 else -1
        start = (int(middle + hub * np.cos(at + side * 1.25)), int(middle + hub * np.sin(at + side * 1.25)))
        end = (int(middle + rim * np.cos(at)), int(middle + rim * np.sin(at)))
        cv2.line(drawn, start, end, (30, 20, 12, 255), 7, cv2.LINE_AA)
        cv2.line(drawn, start, end, (196, 170, 128, 255), 3, cv2.LINE_AA)
    for reach, colour in ((44, (30, 20, 12, 255)), (38, (128, 100, 66, 255)), (24, (30, 20, 12, 255)), (19, (208, 176, 122, 255)), (8, (40, 28, 18, 255))):
        cv2.circle(drawn, (middle, middle), reach, colour, -1, cv2.LINE_AA)
    # The painting's tyre is too thin on the side it shows: this one is thick enough to be seen turning, by its tread.
    edge = size / 1.04
    for reach, thick, colour in ((.945, .112, (30, 20, 12)), (.945, .092, (66, 57, 50)), (.925, .02, (112, 99, 84))):
        cv2.circle(drawn, (middle, middle), round(edge * reach), (*colour, 255), round(edge * thick), cv2.LINE_AA)
    for i in range(60):
        a = 2 * np.pi * i / 60
        cv2.line(drawn, *(tuple(int(middle + edge * r * f(a)) for f in (np.cos, np.sin)) for r in (.962, .992)), (30, 20, 12, 255), 5, cv2.LINE_AA)
    drawn = np.asarray(Image.fromarray(drawn).resize((size, size), Image.LANCZOS)).astype(np.float32)
    inner = drawn[..., 3:] / 255
    ring *= np.clip((.89 - radius) * 90, 0, 1)
    colour = face * ring[..., None] + drawn[..., :3] * (1 - ring[..., None])
    return np.dstack([colour, np.maximum(ring, inner[..., 0]) * 255]).clip(0, 255).astype(np.uint8)


# ── The battery of the bench, from the close-up of the drawer: the face Hugo leans on is continued under his fingers.
def battery():
    source = ROOT / "art/raw/garage_drawer_crop.png"
    picture = np.asarray(Image.open(source).convert("RGB")).copy()
    yy, xx = np.mgrid[0:picture.shape[0], 0:picture.shape[1]]
    face = (xx > 540) & (xx < 640) & (yy > 236 - xx * .19) & (yy < 330)
    picture[face] = picture[np.minimum(yy + 36, picture.shape[0] - 1), xx - 78][face]
    return fit(cut(picture, [(348, 108), (384, 78), (398, 92), (505, 34), (520, 24), (530, 40), (555, 50), (570, 46), (590, 62), (622, 78), (620, 140), (614, 222),
                             (460, 308), (440, 300), (354, 252), (350, 140)], 3, 9), 220)


# ── The grocer's fridge from its shelves down, its side panel off. The hatch stays empty: the game draws the copper coil in it, and unrolls it.
def fridge():
    k = 6
    picture = Image.fromarray(paint(GROCER)[96:384, 618:840]).resize((222 * k, 288 * k), Image.LANCZOS)
    pen = ImageDraw.Draw(picture)
    at = lambda points: [((x - 618) * k, (y - 96) * k) for x, y in points]
    # What the panel hid. Its edges run the way the side of the fridge does.
    pen.polygon(at([(638, 236), (686, 250), (686, 327), (638, 311)]), fill=INK)
    pen.polygon(at([(640, 239), (684, 252), (684, 324), (640, 309)]), fill=(38, 28, 20))
    pen.line(at([(638, 236), (686, 250), (686, 327), (638, 311), (638, 236)]), fill=INK, width=2 * k, joint="curve")
    for x, y in ((641, 232), (683, 244.5), (641, 316), (683, 330)):
        pen.ellipse([*at([(x - 1.6, y - 1.6)])[0], *at([(x + 1.6, y + 1.6)])[0]], fill=(216, 200, 160), outline=INK, width=k // 2)
    source = paint(GROCER).copy()
    source[96:384, 618:840] = np.asarray(picture.resize((222, 288), Image.LANCZOS))
    # The door goes on past the edge of the scene, so it is cut straight there.
    return fit(cut(source, [(633, 100), (633, 337), (640, 347), (694, 365), (704, 370), (713, 364), (788, 336), (806, 327), (830, 339), (830, 100)], 3, 5), 340)


# ── The Mayor's PA: the hall it howls in, its amplifier, its microphone, and whoever is out in the street.
HALL = "plate_loc_townhall"


def unrolled(quad, size, shade=1.0):
    """A stretch of the hall's leaning wall laid straight, then repeated over the width, turned back on itself."""
    (w, h), width = size, 960
    warp = cv2.getPerspectiveTransform(np.float32(quad), np.float32([(0, 0), (w, 0), (w, h), (0, h)]))
    piece = cv2.warpPerspective(paint(HALL), warp, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    run = np.hstack([piece if i % 2 == 0 else piece[:, ::-1] for i in range(width // w + 1)])[:, :width]
    return run.astype(np.float32) * shade


def howl_room():
    """From the top: the street, the low wall that closes the hall on it, then the floor."""
    street = np.asarray(Image.fromarray(paint("plate_village_one_arm")[205:280, 700:1300]).resize((960, 120), Image.LANCZOS)).astype(np.float32)
    room = np.vstack([street[:100] * .62, unrolled([(205, 863), (405, 940), (378, 963), (178, 881)], (232, 24), .96),
                      unrolled([(262, 925), (404, 981), (404, 1006), (262, 950)], (170, 24), .62), ground(HALL, (415, 698, 300, 60), (960, 188), .62)])
    for y in (100, 124, 148):
        room[y - 1:y + 2] = INK
    # The wall's own shadow, on the boards.
    room[149:] *= np.clip(.55 + np.arange(room.shape[0] - 149) / 60, 0, 1)[:, None, None]
    return room.clip(0, 255).astype(np.uint8)


def amp():
    return fit(cut(HALL, [(107, 692), (110, 684), (120, 681), (192, 654), (204, 651), (216, 655), (262, 668), (276, 672), (277, 684), (275, 700), (275, 770), (277, 818),
                          (266, 826), (256, 827), (188, 853), (172, 857), (160, 852), (150, 846), (118, 830), (108, 822), (105, 800), (105, 740)], 3, 5), 230)


def mic():
    """Upright, its head on top: the scene leans it, and draws the lead that runs from its other end to the amplifier."""
    def draw(c, k):
        p = lambda points: [np.array([(x * k, y * k) for x, y in points], np.float32).round().astype(np.int32)]
        def shape(points, tone, ink=5):
            cv2.fillPoly(c, p(points), (*tone, 255), cv2.LINE_AA)
            cv2.polylines(c, p(points), True, (*INK, 255), round(ink * k), cv2.LINE_AA)
        shape([(24, 146), (36, 146), (35, 160), (25, 160)], (150, 146, 132))
        shape([(17, 50), (43, 50), (38, 148), (22, 148)], (58, 60, 58))
        cv2.fillPoly(c, p([(21, 56), (27, 56), (28, 142), (25, 142)]), (112, 114, 106, 255), cv2.LINE_AA)
        shape([(13, 40), (47, 40), (43, 56), (17, 56)], (92, 90, 82))
        # Live: that is the whole trouble.
        shape([(27, 74), (35, 74), (34.4, 92), (27.4, 92)], (206, 186, 142), 2.4)
        shape([(28, 75), (34.4, 75), (34, 82), (28.2, 82)], (176, 58, 42), 1.6)
        for reach, tone in ((24, INK), (20.6, (146, 142, 128))):
            cv2.circle(c, (30 * k, 26 * k), round(reach * k), (*tone, 255), -1, cv2.LINE_AA)
        mesh = np.zeros(c.shape[:2], np.uint8)
        cv2.circle(mesh, (30 * k, 26 * k), round(20 * k), 255, -1)
        lines = c.copy()
        for i in range(-60, 100, 5):
            for slope in (1, -1):
                cv2.line(lines, (round(i * k), 0), (round((i + slope * 52) * k), 52 * k), (74, 70, 60, 255), round(1.5 * k), cv2.LINE_AA)
        c[mesh > 0] = lines[mesh > 0]
        cv2.ellipse(c, (30 * k, 26 * k), (round(20.6 * k), round(5 * k)), 0, 0, 180, (*INK, 255), round(6 * k), cv2.LINE_AA)
        cv2.ellipse(c, (30 * k, 26 * k), (round(20.6 * k), round(5 * k)), 0, 0, 180, (186, 178, 154, 255), round(3 * k), cv2.LINE_AA)
        cv2.ellipse(c, (24 * k, 17 * k), (round(8 * k), round(5 * k)), -35, 0, 360, (226, 220, 196, 255), -1, cv2.LINE_AA)
        return rough(c, 53, 10)
    return drawn((60, 164), draw)


def street(side):
    """Five of them over the wall, in cells of the same size, so that each can turn on its own."""
    w, h = 155, 130
    strip = Image.new("RGBA", (w * 5, h))
    for i, (kind, column, size) in enumerate((("brute", 2, 1.12), ("shambler", 2, 1), ("runner", 0, 1.08), ("shambler", 1, 1.04), ("brute", 1, 1.06))):
        figure = trim(unkeyed(paint(f"gait_en_{kind}_{side}")[:512, column * 384:(column + 1) * 384]))
        figure = fit(figure, round(figure.shape[1] * 244 * size / figure.shape[0]))
        chest = np.nonzero(figure[:h, :, 3] > 128)[1]
        strip.alpha_composite(Image.fromarray(figure[:h - 4]), (max(0, round(w * (i + .5) - chest.mean())), 4)) if figure.shape[1] <= strip.width else None
    return np.asarray(strip)


# ── The wrench of the red tool cart, laid flat.
def wrench():
    rgba = cut("src/assets/garage-key-cart.webp", [
        (252, 168), (258, 163), (282, 178), (300, 172), (302, 160), (276, 152), (275, 146), (300, 140), (318, 146), (326, 162), (324, 172), (345, 180),
        (470, 218), (590, 262), (603, 268), (600, 284), (590, 296), (560, 290), (440, 246), (318, 200), (292, 212), (268, 208), (254, 194)], 5, 3)
    h, w = rgba.shape[:2]
    turn = cv2.getRotationMatrix2D((w / 2, h / 2), 19.6, 1)
    flat = cv2.warpAffine(rgba, turn + np.array([[0, 0, 60], [0, 0, 60]]), (w + 120, h + 120), flags=cv2.INTER_CUBIC)
    return fit(trim(flat), 676)


# ── No painting shows these from above or face on: they are drawn, in the paintings' own colours.
INK = (30, 21, 12)


def drawn(size, draw):
    """`draw(canvas, scale)` paints RGBA at four times the size."""
    canvas = np.zeros((size[1] * 4, size[0] * 4, 4), np.uint8)
    canvas = draw(canvas, 4)
    return np.asarray(Image.fromarray(canvas).resize(size, Image.LANCZOS))


def grain(shape, seed, strength):
    """Worn paint and dirt: soft blotches and fine scratches along the length."""
    rng = np.random.default_rng(seed)
    blotch = cv2.GaussianBlur(rng.normal(0, 1, shape).astype(np.float32), (0, 0), 14)
    lines = cv2.GaussianBlur(rng.normal(0, 1, shape).astype(np.float32), (0, 0), sigmaX=22, sigmaY=.9)
    return (blotch / blotch.std() * .6 + lines / lines.std() * .7)[..., None] * strength


def rough(canvas, seed, strength=9):
    colour = canvas[..., :3].astype(np.float32) + grain(canvas.shape[:2], seed, strength)
    return np.dstack([colour.clip(0, 255).astype(np.uint8), canvas[..., 3]])


# A crowd barrier lying on its back, 14 px to each unit of the pile (src/core/stack.ts): a bent tube, close-set bars, two feet.
def barrier():
    steel, light, bar = (150, 137, 116), (224, 212, 186), (122, 110, 92)
    def draw(c, k):
        def tube(points, thick, colour, shine):
            line = [np.array(points, np.float32) * k]
            for width, tint, off in ((thick + 4, INK, 0), (thick, colour, 0), (2, shine, -thick * .22)):
                cv2.polylines(c, [(line[0] + off * k).astype(np.int32)], False, (*tint, 255), int(width * k), cv2.LINE_AA)
        bend = lambda x, y, start: [(x + 32 * np.cos(a), y + 32 * np.sin(a)) for a in np.linspace(start, start + np.pi / 2, 10)]
        frame = [(14, 126), *bend(46, 42, np.pi), *bend(318, 42, 1.5 * np.pi), (350, 126)]
        # What shows between the bars lies in their shade: it is what tells the barrier on top from the one under it.
        cv2.fillPoly(c, [(np.array(frame) * k).astype(np.int32)], (*INK, 104), cv2.LINE_AA)
        for x in (72, 292):
            tube([(x, 126), (x, 144)], 9, steel, light)
            tube([(x - 20, 146), (x + 20, 146)], 8, steel, light)
        for i in range(1, 12):
            tube([(14 + 28 * i, 14), (14 + 28 * i, 124)], 5, bar, (184, 172, 148))
        # The eyes and hooks that chain it to the next.
        for y in (52, 98):
            cv2.circle(c, (7 * k, y * k), 6 * k, (*INK, 255), 4 * k, cv2.LINE_AA)
            tube([(350, y), (359, y), (359, y + 9)], 3, steel, light)
        tube([(14, 124), (350, 124)], 10, steel, light)
        tube(frame, 11, steel, light)
        return rough(c, 4, 14)
    return drawn((364, 154), draw)


# The casing a circuit is mended in, opened: 32 px of enamelled frame all round, a screw in each corner, the dark inside.
def casing():
    def draw(c, k):
        def slab(x0, y0, x1, y1, colour):
            cv2.rectangle(c, (x0 * k, y0 * k), (x1 * k, y1 * k), (*colour, 255), -1)
        slab(1, 1, 159, 159, INK)
        slab(4, 4, 156, 156, (104, 104, 88))
        slab(4, 4, 156, 8, (158, 156, 132))
        slab(4, 4, 8, 156, (140, 138, 116))
        slab(4, 150, 156, 156, (66, 66, 54))
        slab(26, 26, 134, 134, (72, 71, 58))
        slab(28, 28, 132, 132, INK)
        slab(31, 34, 132, 132, (26, 21, 15))
        for x in (17, 143):
            for y in (17, 143):
                cv2.circle(c, (x * k, y * k), 7 * k, (*INK, 255), -1, cv2.LINE_AA)
                cv2.circle(c, (x * k, y * k), 5 * k, (176, 166, 136, 255), -1, cv2.LINE_AA)
                cv2.line(c, ((x - 4) * k, (y + 2) * k), ((x + 4) * k, (y - 2) * k), (*INK, 255), 2 * k, cv2.LINE_AA)
        # Rust where the enamel has gone, along the edges first.
        rng = np.random.default_rng(31)
        worn = cv2.GaussianBlur(rng.normal(0, 1, c.shape[:2]).astype(np.float32), (0, 0), 7 * k / 4)
        frame = np.ones(c.shape[:2], bool)
        frame[28 * k:132 * k, 28 * k:132 * k] = False
        spots = frame & (worn / worn.std() > 1.35) & (c[..., 0] > 60)
        c[spots, :3] = (c[spots, :3] * .35 + np.array((128, 70, 34)) * .65).astype(np.uint8)
        return rough(c, 9, 9)
    return drawn((160, 160), draw)


# The barn scales: a tray of planks hung by its corners, and the cast-iron weights that face it.
def pan():
    oak = cv2.resize(paint(WOOD)[660:760, 340:740], (256 * 4, 52 * 4), interpolation=cv2.INTER_CUBIC).astype(np.float32)
    def draw(c, k):
        top, front = [(22, 3), (234, 3), (253, 28), (3, 28)], [(3, 28), (253, 28), (253, 48), (3, 48)]
        for outline, light in ((top, 1.24), (front, .8)):
            inside = np.zeros(c.shape[:2], np.uint8)
            cv2.fillPoly(inside, [np.array(outline, np.int32) * k], 1)
            c[inside > 0, :3] = (oak * light).clip(0, 255).astype(np.uint8)[inside > 0]
            c[inside > 0, 3] = 255
        ink = lambda points, thick: cv2.polylines(c, [np.array(points, np.int32) * k], False, (*INK, 255), thick * k, cv2.LINE_AA)
        for i in range(1, 7):
            ink([(22 + 212 * i // 7, 3), (3 + 250 * i // 7, 28)], 2)
        ink(top + top[:1], 3)
        ink(front + front[:1], 3)
        # An iron strap under each pair of ropes.
        for x in (14, 228):
            cv2.rectangle(c, (x * k, 28 * k), ((x + 14) * k, 48 * k), (*INK, 255), -1)
            cv2.rectangle(c, ((x + 2) * k, 30 * k), ((x + 12) * k, 46 * k), (96, 92, 84, 255), -1)
            cv2.circle(c, ((x + 7) * k, 38 * k), 3 * k, (*INK, 255), -1, cv2.LINE_AA)
        return rough(c, 31, 6)
    return drawn((256, 52), draw)


def weight():
    def draw(c, k):
        def iron(x, base, w, h):
            """One of them, by its foot: six-sided, narrower at the top, with its ring."""
            at = lambda points: np.array([(round((x + a * w) * k), round((base + b * h) * k)) for a, b in points], np.int32)
            ring = (round(x * k), round((base - h * 1.1) * k))
            for thick, tone in ((8, INK), (4, (104, 100, 96))):
                cv2.ellipse(c, ring, (round(w * .17 * k), round(h * .22 * k)), 0, 0, 360, (*tone, 255), thick * k // 2, cv2.LINE_AA)
            faces = (([(-.5, -.1), (-.24, 0), (-.2, -.86), (-.4, -.94)], (92, 90, 88)), ([(-.24, 0), (.24, 0), (.2, -.86), (-.2, -.86)], (70, 68, 68)),
                     ([(.24, 0), (.5, -.1), (.4, -.94), (.2, -.86)], (48, 46, 48)), ([(-.4, -.94), (-.2, -.86), (.2, -.86), (.4, -.94), (.2, -1.02), (-.2, -1.02)], (116, 112, 106)))
            for face, tone in faces:
                cv2.fillPoly(c, [at(face)], (*tone, 255), cv2.LINE_AA)
                cv2.polylines(c, [at(face)], True, (*INK, 255), 2 * k, cv2.LINE_AA)
        iron(33, 92, 50, 52)
        iron(88, 94, 36, 38)
        return rough(c, 32, 7)
    return trim(drawn((112, 98), draw))


# The election boards: row 0 is the sound one, bare; the five others carry the lists.
def boards():
    lists = [(130, 62, 50), (163, 128, 58), (74, 98, 122), (98, 116, 62), (146, 108, 84)]
    cloth = np.asarray(Image.fromarray(paint("plate_loc_townhall")[345:470, 215:320]).resize((175 * 4, 231 * 4), Image.BICUBIC))
    def panel(row):
        """One of them standing up, 175 by 308: a framed panel on its two legs."""
        def draw(c, k):
            rng = np.random.default_rng(12 + row)
            def plank(x0, y0, x1, y1):
                cv2.rectangle(c, (x0 * k, y0 * k), (x1 * k, y1 * k), (*INK, 255), -1)
                cv2.rectangle(c, ((x0 + 2) * k, (y0 + 2) * k), ((x1 - 2) * k, (y1 - 2) * k), (150, 104, 60, 255), -1)
                cv2.line(c, ((x0 + 4) * k, (y0 + 4) * k), ((x1 - 4 if y1 - y0 < 30 else x0 + 4) * k, (y0 + 4 if y1 - y0 < 30 else y1 - 4) * k), (196, 146, 90, 255), k)
            for x in (6, 153):
                plank(x, 220, x + 16, 306)
            c[2 * k:231 * k, 2 * k:173 * k, :3], c[2 * k:231 * k, 2 * k:173 * k, 3] = cloth[2 * k:231 * k, 2 * k:173 * k], 255
            for edge in ((0, 0, 175, 14), (0, 217, 175, 231), (0, 0, 14, 231), (161, 0, 175, 231)):
                plank(*edge)
            for x in (7, 168):
                for y in (7, 224):
                    cv2.circle(c, (x * k, y * k), 3 * k, (*INK, 255), -1, cv2.LINE_AA)
            if not row:
                return rough(c, 7, 7)
            tint, dark = lists[row - 1], tuple(int(v * .5) for v in lists[row - 1])
            turn = cv2.getRotationMatrix2D((87 * k, 116 * k), float(rng.uniform(-4, 4)), 1)
            at = lambda *pts: np.array([turn @ (x * k, y * k, 1) for x, y in pts]).astype(np.int32)
            fill = lambda pts, colour: cv2.fillPoly(c, [pts], (*colour, 255), cv2.LINE_AA)
            # A corner torn off some of them.
            sheet = at((28, 26), (147, 26), (147, 206), (28, 206)) if row % 2 else at((28, 26), (147, 26), (147, 172), (120, 206), (28, 206))
            fill(sheet, tint)
            fill(at((42, 160), (50, 122), (74, 108), (101, 108), (125, 122), (133, 160)), dark)
            head = tuple(int(v) for v in at((87, 82))[0])
            cv2.circle(c, head, 27 * k, (224, 192, 152, 255), -1, cv2.LINE_AA)
            cv2.ellipse(c, head, (27 * k, 27 * k), 0, 184, 356, (*dark, 255), -1, cv2.LINE_AA)
            cv2.circle(c, head, 27 * k, (*INK, 255), 3 * k, cv2.LINE_AA)
            fill(at((28, 160), (147, 160), (147, 172), (120, 196), (28, 196)) if row % 2 == 0 else at((28, 160), (147, 160), (147, 196), (28, 196)), (238, 226, 198))
            cv2.polylines(c, [at((42, 172), (104, 172))], False, (*dark, 255), 7 * k, cv2.LINE_AA)
            cv2.polylines(c, [at((42, 186), (92, 186))], False, (*dark, 255), 4 * k, cv2.LINE_AA)
            cv2.polylines(c, [sheet], True, (*INK, 255), 3 * k, cv2.LINE_AA)
            return rough(c, 7 + row, 7)
        return np.rot90(drawn((175, 308), draw))
    return np.vstack([panel(row) for row in range(6)])


# The trolley's wheel: a worn rubber tyre on five steel spokes.
def caster():
    def draw(c, k):
        middle = (120 * k, 120 * k)
        for reach, colour in ((118, INK), (114, (52, 46, 40)), (92, INK), (89, (150, 140, 122)), (78, INK)):
            cv2.circle(c, middle, reach * k, (*colour, 255), -1, cv2.LINE_AA)
        cv2.circle(c, middle, 103 * k, (78, 70, 60, 255), 3 * k, cv2.LINE_AA)
        cv2.circle(c, middle, 76 * k, (0, 0, 0, 0), -1)
        for i in range(5):
            a = 2 * np.pi * i / 5 - np.pi / 2
            end = (int(120 * k + 84 * k * np.cos(a)), int(120 * k + 84 * k * np.sin(a)))
            for thick, colour in ((24, INK), (19, (134, 124, 106)), (6, (196, 186, 162))):
                cv2.line(c, middle, end, (*colour, 255), thick * k, cv2.LINE_AA)
        for reach, colour in ((28, INK), (24, (158, 148, 128)), (13, INK), (10, (110, 72, 40))):
            cv2.circle(c, middle, reach * k, (*colour, 255), -1, cv2.LINE_AA)
        return rough(c, 9, 12)
    return drawn((240, 240), draw)


# ── What a catch is played with: the shed's tool wall, the postwoman's bicycle, the loose wheel of the trolley.
def tool_wall():
    warp = cv2.getPerspectiveTransform(np.float32([(325, 141), (661, 38), (661, 156), (325, 259)]), np.float32([(0, 0), (960, 0), (960, 336), (0, 336)]))
    return (cv2.warpPerspective(paint(SHED), warp, (960, 336), flags=cv2.INTER_CUBIC) * .58).clip(0, 255).astype(np.uint8)


def shears():
    """The outline painted on that wall, given its steel and its wood back."""
    k, (left, top, w, h) = 8, (614, 126, 52, 136)
    lean = np.float32([(left, top + 8), (left + w, top - 8), (left + w, top + h - 8), (left, top + h + 8)])
    warp = cv2.getPerspectiveTransform(lean, np.float32([(0, 0), (w * k, 0), (w * k, h * k), (0, h * k)]))
    flat = cv2.warpPerspective(paint(SHED), warp, (w * k, h * k), flags=cv2.INTER_CUBIC).astype(np.float32)
    mask = (cv2.GaussianBlur(flat, (0, 0), 5)[..., 0] > 150).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
    mask = (labels == 1 + stats[1:, cv2.CC_STAT_AREA].argmax()).astype(np.uint8)
    # Rounder towards the light, from the upper left.
    deep = np.minimum(cv2.distanceTransform(mask, cv2.DIST_L2, 5) / 16, 1)
    side = np.clip(.5 + cv2.GaussianBlur(cv2.Sobel(cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 9), cv2.CV_32F, 1, 0), (0, 0), 3) * 9, 0, 1)
    light = (.62 + .3 * deep + .42 * (side - .5))[..., None]
    wood = (np.arange(h * k) > 88 * k)[:, None, None]
    colour = np.where(wood, np.float32((176, 112, 58)), np.float32((158, 162, 156))) * light + grain((h * k, w * k), 21, 11)
    ink = cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    colour = np.where(mask[..., None] > 0, colour, np.float32(INK))
    out = np.dstack([colour.clip(0, 255), ink * 255]).astype(np.uint8)
    cv2.line(out, (0, 88 * k), (w * k, 88 * k), (*INK, 0), 1)
    band = (np.abs(np.arange(h * k) - 88 * k) < 7)[:, None] & (mask > 0)
    out[band] = (*INK, 255)
    middle = tuple(int(v) for v in np.argwhere(mask[45 * k:49 * k].any(0)).mean(0))
    for reach, tone in ((22, INK), (16, (196, 186, 150)), (6, INK)):
        cv2.circle(out, (middle[0], 47 * k), reach, (*tone, 255), -1, cv2.LINE_AA)
    return fit(trim(out), 100)


def tool_plank():
    """What the two tools hang from: an oak board with its nail hole and its two hooks."""
    oak = cv2.resize(paint(WOOD)[660:760, 340:740], (1200, 300), interpolation=cv2.INTER_CUBIC).astype(np.float32)
    def draw(c, k):
        w, h = 300 * k, 75 * k
        shape = np.array([(3, 5), (76, 2), (180, 4), (297, 3), (296, 38), (298, 70), (210, 73), (90, 71), (4, 72), (5, 40)], np.float32) * k
        cv2.fillPoly(c, [shape.astype(np.int32)], (*INK, 255), cv2.LINE_AA)
        inner = np.zeros((h, w), np.uint8)
        cv2.fillPoly(inner, [((shape - [150 * k, 37 * k]) * [.982, .93] + [150 * k, 37 * k]).astype(np.int32)], 1, cv2.LINE_AA)
        lit = cv2.resize(oak, (w, h), interpolation=cv2.INTER_CUBIC) * np.linspace(1.28, .86, h, dtype=np.float32)[:, None, None]
        c[inner > 0, :3] = lit.clip(0, 255).astype(np.uint8)[inner > 0]
        for x in (14, 286):
            for y in (14, 60):
                cv2.circle(c, (x * k, y * k), 4 * k, (*INK, 255), -1, cv2.LINE_AA)
                cv2.circle(c, (x * k - k, y * k - k), 2 * k, (170, 150, 116, 255), -1, cv2.LINE_AA)
        return c
    return drawn((300, 75), draw)


# Thin tubes over floorboards of the same brown: traced by hand, one piece at a time, with daylight between them.
CHAIR = [
    # The back and the long front leg, the seat, its underside, then the legs and bars from left to right.
    [(696.5, 447), (697, 438), (701, 432.5), (711, 429), (722, 424), (731, 421), (739, 421), (746, 424), (752, 431), (758, 442), (765, 456), (772, 469), (779, 482),
     (785, 494), (779, 494.5), (773, 490), (767, 478), (761, 466), (758.5, 458), (717, 479.5), (723, 488), (730, 502), (737, 517), (745, 533), (753, 550), (762, 569),
     (771, 588), (777.5, 605), (776.5, 611.5), (771, 613), (766.5, 609.5), (760, 596), (751, 575), (742, 556), (734, 536), (725, 517), (715, 497), (706, 477), (699, 460)],
    [(730, 504.5), (745, 497), (756, 490.5), (764, 490), (790, 495), (808, 500), (818, 501.5), (823, 506), (824, 512), (821, 517), (812, 522), (797, 529),
     (783, 535.5), (776, 538), (768, 537), (755, 533.5), (741, 529.5), (735, 517)],
    [(719, 509), (725, 509), (735, 529), (717.5, 523.5)],
    [(765, 477), (768, 476), (771, 483), (770, 492), (762, 491), (763, 483)],
    [(718, 500.5), (721, 503), (721, 509), (716, 527), (710, 548), (704, 570), (698.5, 590), (694, 592), (690.5, 590), (691, 586), (699, 560), (706, 535), (711, 519),
     (711, 513), (714, 511)],
    [(707, 558), (720, 551), (740, 542.5), (757, 534), (765, 535.5), (757, 541), (745, 547), (741, 549.5), (722, 559), (706, 566)],
    [(759, 536), (768, 536), (764, 549), (759, 563), (753, 566), (747, 567), (746, 561), (753, 556), (756, 545)],
    [(796, 530), (804, 525.5), (811, 540), (819, 556), (826, 570), (829, 577), (827, 580.5), (822, 581), (819, 578), (812, 563), (805, 549)],
    [(762, 572.5), (780, 564), (800, 554), (809, 549.5), (811, 555.5), (800, 560), (780, 570), (763, 580)],
]


def chair():
    k, (left, top, w, h) = 8, (684, 414, 152, 206)
    mask = np.zeros((h * k, w * k), np.uint8)
    for piece in CHAIR:
        cv2.fillPoly(mask, [((np.float32(piece) + .5 - [left, top]) * k).round().astype(np.int32)], 255)
    crop = Image.fromarray(paint("plate_loc_townhall")[top:top + h, left:left + w].astype(np.uint8)).resize((w * 2, h * 2), Image.LANCZOS)
    return fit(trim(np.dstack([np.asarray(crop), np.asarray(Image.fromarray(mask).resize((w * 2, h * 2), Image.LANCZOS))])), 180)


# The front of the bicycle stays as it was painted; its wheel is another picture, which turns behind the fork.
BIKE = {"at": (247, 701, 793, 278), "hub": (652.5, 853.5)}


def bike_room():
    picture = paint("plate_loc_post").copy()
    x, y = (round(v) for v in BIKE["hub"])
    # The floor where the wheel was, from farther along.
    patch = picture[y - 64:y + 160, x + 104:x + 328]
    hole = np.zeros((224, 224), np.uint8)
    cv2.ellipse(hole, (112, 112), (97, 105), 0, 0, 360, 255, -1)
    hole = cv2.GaussianBlur(hole, (0, 0), 1.5).astype(np.float32)[..., None] / 255
    area = picture[y - 112:y + 112, x - 112:x + 112]
    area[:] = (patch * .82 * hole + area * (1 - hole)).clip(0, 255).astype(picture.dtype)
    left, top, w, h = BIKE["at"]
    return np.asarray(Image.fromarray(picture[top:top + h, left:left + w].astype(np.uint8)).resize((960, 336), Image.LANCZOS))


def bike_fork():
    left, top, w, h = BIKE["at"]
    layer = np.zeros((h * 2, w * 2, 4), np.float32)
    parts = [
        # The far blade, the stay, the mudguard, then the near blade with its axle.
        ([(613, 756), (621, 760), (632, 784), (641, 804), (650, 820), (663, 837), (665, 845), (655, 842), (645, 829), (635, 812), (626, 790)], 2, 1),
        ([(550, 854), (600, 852), (640, 850), (645, 856), (600, 859), (550, 862)], 2, 1),
        ([(680, 744), (676, 738), (650, 737), (628, 740), (606, 747), (586, 758), (568, 778), (555, 805), (548, 838), (549, 866), (556, 894), (562, 890), (559, 862),
          (560, 836), (566, 808), (578, 786), (594, 768), (612, 757), (634, 750), (656, 748), (670, 752)], 3, 2),
        ([(596, 742), (611, 739), (614, 756), (620, 780), (629, 803), (638, 822), (650, 838), (664, 843), (668, 855), (662, 867), (648, 866), (638, 858), (630, 842),
          (619, 821), (610, 797), (603, 772), (598, 756)], 3, 2),
    ]
    for outline, loose, sure in parts:
        part, (x, y) = found(paint("plate_loc_post"), outline, loose, sure)
        x, y = (x - left) * 2, (y - top) * 2
        under = layer[y:y + part.shape[0], x:x + part.shape[1]]
        alpha = part[..., 3:].astype(np.float32) / 255
        under[..., :3] = part[..., :3] * alpha + under[..., :3] * (1 - alpha)
        under[..., 3:] = np.maximum(under[..., 3:], alpha * 255)
    return np.asarray(Image.fromarray(layer.clip(0, 255).astype(np.uint8)).resize((960, 336), Image.LANCZOS))


def caster_mount():
    """The corner of an overturned trolley, and the steel leg its wheel turns in. The hub is 250 across and 88 down, in a scene 480 wide."""
    def draw(c, k):
        p = lambda points: [np.array([(x * k * 2, y * k * 2) for x, y in points], np.float32).round().astype(np.int32)]
        def bar(points, thick, tone):
            for extra, colour in ((3.4, INK), (0, tone), (-thick * .62, tuple(min(255, int(v * 1.38)) for v in tone))):
                cv2.polylines(c, p(points if extra >= 0 else [(x - thick * .16, y - thick * .16) for x, y in points]), False, (*colour, 255), max(1, round((thick + extra) * k * 2)), cv2.LINE_AA)
        for x in (10, 32, 54, 76, 98):
            bar([(x, -8), (x + 5, 176)], 2.6, (118, 114, 104))
        for y in (34, 78, 122):
            bar([(-8, y - 3), (122, y + 4)], 2.6, (118, 114, 104))
        bar([(-8, 8), (124, 16)], 9, (128, 124, 112))
        bar([(-8, 152), (126, 158)], 9, (128, 124, 112))
        bar([(124, -10), (128, 178)], 13, (138, 134, 122))
        bar([(128, 76), (158, 78)], 15, (112, 106, 96))
        # The leg, then the swivel it turns on.
        leg = [(154, 56), (180, 60), (226, 72), (252, 72), (266, 80), (268, 92), (258, 103), (244, 105), (218, 98), (178, 98), (154, 98)]
        cv2.fillPoly(c, p([(203 + (x - 203) * 1.03, 82 + (y - 82) * 1.09) for x, y in leg]), (*INK, 255), cv2.LINE_AA)
        cv2.fillPoly(c, p(leg), (142, 136, 122, 255), cv2.LINE_AA)
        cv2.fillPoly(c, p([(160, 62), (182, 65), (226, 77), (250, 77), (250, 81), (222, 82), (180, 72), (160, 69)]), (190, 182, 160, 255), cv2.LINE_AA)
        for x, y, r in ((190, 84, 5), (212, 87, 4)):
            cv2.circle(c, (x * k * 2, y * k * 2), round(r * k * 2), (*INK, 255), -1, cv2.LINE_AA)
        cv2.rectangle(c, (149 * k * 2, 44 * k * 2), (167 * k * 2, 112 * k * 2), (*INK, 255), -1, cv2.LINE_AA)
        cv2.rectangle(c, (151 * k * 2, 46 * k * 2), (165 * k * 2, 110 * k * 2), (120, 112, 98, 255), -1, cv2.LINE_AA)
        cv2.rectangle(c, (153 * k * 2, 48 * k * 2), (156 * k * 2, 108 * k * 2), (184, 172, 146, 255), -1, cv2.LINE_AA)
        for reach, tone in ((13, INK), (11, (168, 158, 134)), (6, INK), (4.4, (196, 184, 150))):
            cv2.circle(c, (250 * k * 2, 88 * k * 2), round(reach * k * 2), (*tone, 255), -1, cv2.LINE_AA)
        return rough(c, 31, 12)
    return drawn((560, 336), draw)


def letter():
    """One of the letters lying around the bicycle, seen flat: stuck in the spokes, it turns with them."""
    def draw(c, k):
        p = lambda points: [np.array([(x * k, y * k) for x, y in points], np.float32).round().astype(np.int32)]
        cv2.fillPoly(c, p([(3, 5), (92, 2), (95, 58), (5, 62)]), (*INK, 255), cv2.LINE_AA)
        cv2.fillPoly(c, p([(6, 8), (89, 5), (92, 55), (8, 59)]), (232, 214, 178, 255), cv2.LINE_AA)
        cv2.fillPoly(c, p([(8, 59), (50, 30), (92, 55)]), (214, 192, 152, 255), cv2.LINE_AA)
        cv2.fillPoly(c, p([(6, 8), (89, 5), (50, 37)]), (242, 228, 196, 255), cv2.LINE_AA)
        for line in ([(6, 8), (50, 37), (89, 5)], [(8, 59), (42, 32)], [(92, 55), (57, 32)]):
            cv2.polylines(c, p(line), False, (*INK, 255), round(1.7 * k), cv2.LINE_AA)
        cv2.circle(c, (50 * k, 36 * k), round(6.5 * k), (*INK, 255), -1, cv2.LINE_AA)
        cv2.circle(c, (50 * k, 36 * k), round(5 * k), (168, 52, 38, 255), -1, cv2.LINE_AA)
        cv2.circle(c, (round(48.6 * k), round(34.6 * k)), round(2 * k), (214, 104, 78, 255), -1, cv2.LINE_AA)
        return rough(c, 41, 9)
    return drawn((98, 64), draw)


def wing_nut():
    """Brass, face on: the two wings a hand turns it by."""
    def draw(c, k):
        p = lambda points: [np.array([(x * k, y * k) for x, y in points], np.float32).round().astype(np.int32)]
        wing = [(36, 27), (24, 25), (16, 17), (12, 8), (5, 6), (2, 14), (4, 26), (12, 37), (24, 43), (36, 41)]
        for side in (wing, [(80 - x, y) for x, y in wing]):
            cv2.fillPoly(c, p(side), (*INK, 255), cv2.LINE_AA)
            middle = np.float32(side).mean(0)
            cv2.fillPoly(c, p([middle + (np.float32(q) - middle) * .8 for q in side]), (206, 158, 72, 255), cv2.LINE_AA)
            cv2.fillPoly(c, p([middle + (np.float32(q) - middle) * .42 - (1, 3) for q in side]), (238, 202, 122, 255), cv2.LINE_AA)
        for reach, tone in ((17, INK), (14.4, (196, 146, 62)), (10.5, (232, 194, 112)), (7, INK), (5, (92, 78, 58))):
            cv2.circle(c, (40 * k, 33 * k), round(reach * k), (*tone, 255), -1, cv2.LINE_AA)
        return rough(c, 43, 10)
    return drawn((80, 52), draw)


# ── What a rummage goes through: small things no painting shows from close enough.
class Sketch:
    """Ink and flat colour in a 128 by 112 frame, y down; `faces` gives the three visible sides of a box."""

    def __init__(self, canvas, k):
        self.c, self.k = canvas, k

    def pts(self, points):
        return np.array([(x * self.k, y * self.k) for x, y in points], np.float32).round().astype(np.int32)

    def fill(self, points, colour, ink=2.6):
        cv2.fillPoly(self.c, [self.pts(points)], (*colour, 255), cv2.LINE_AA)
        if ink:
            self.line([*points, points[0]], INK, ink)

    def line(self, points, colour=INK, width=2.6):
        cv2.polylines(self.c, [self.pts(points)], False, (*colour, 255), max(1, round(width * self.k)), cv2.LINE_AA)

    def oval(self, x, y, rx, ry, colour, ink=2.6):
        at, axes = (round(x * self.k), round(y * self.k)), (round(rx * self.k), round(ry * self.k))
        cv2.ellipse(self.c, at, axes, 0, 0, 360, (*colour, 255), -1, cv2.LINE_AA)
        if ink:
            cv2.ellipse(self.c, at, axes, 0, 0, 360, (*INK, 255), round(ink * self.k), cv2.LINE_AA)

    def box(self, w, d, h, colour, foot=(64, 104)):
        """Returns (left, right, top): each maps u, v in 0..1 to the frame, v from the top edge down."""
        x, y = foot
        x += (d - w) * .43
        right, left = (w * .87, -w * .42), (-d * .87, -d * .42)
        shade = lambda f: tuple(int(min(255, v * f)) for v in colour)
        sides = {
            "left": lambda u, v: (x + left[0] * (1 - u), y + left[1] * (1 - u) - h * (1 - v)),
            "right": lambda u, v: (x + right[0] * u, y + right[1] * u - h * (1 - v)),
            "top": lambda u, v: (x + right[0] * u + left[0] * v, y + right[1] * u + left[1] * v - h),
        }
        for name, light in (("left", .66), ("right", .9), ("top", 1.14)):
            side = sides[name]
            self.fill([side(0, 0), side(1, 0), side(1, 1), side(0, 1)], shade(light))
        for i in range(5):
            u = .08 + i * .09
            self.line([sides["left"](u, .55 + i * .06), sides["left"](u, .95)], shade(.45), 1)
        self.line([sides["right"](.04, .06), sides["right"](.96, .06)], shade(1.25), 1.1)
        return sides["left"], sides["right"], sides["top"]

    def patch(self, side, u0, v0, u1, v1, colour, ink=1.6):
        self.fill([side(u0, v0), side(u1, v0), side(u1, v1), side(u0, v1)], colour, ink)


def sketched(paint_it, size=(192, 168), strength=7):
    def draw(c, k):
        paint_it(Sketch(c, k * size[0] / 128))
        return rough(c, 21, strength)
    return trim(drawn(size, draw))


KRAFT, PAPER, STEEL, WOODEN = (186, 142, 92), (232, 216, 178), (142, 140, 126), (150, 104, 60)


def tin(q):
    q.fill([(26, 44), (102, 44), (102, 90), (90, 98), (64, 102), (38, 98), (26, 90)], (128, 60, 44))
    q.fill([(26, 60), (64, 70), (102, 60), (102, 78), (64, 88), (26, 78)], (214, 176, 108), 1.6)
    q.line([(34, 50), (34, 92)], (196, 120, 92), 3)
    q.oval(64, 42, 39, 13, (150, 146, 130)); q.oval(64, 38, 39, 13, (178, 172, 152)); q.oval(64, 38, 29, 9, (156, 150, 132), 1.4)


def jar(q):
    q.fill([(36, 38), (92, 38), (98, 50), (98, 96), (88, 104), (40, 104), (30, 96), (30, 50)], (150, 168, 146))
    q.fill([(34, 66), (94, 62), (94, 95), (86, 100), (42, 100), (34, 95)], (128, 92, 52), 1.4)
    rng = np.random.default_rng(3)
    for x, y in rng.uniform((38, 68), (90, 97), (46, 2)):
        q.oval(x, y, 2.6, 1.8, (176, 132, 74), .8)
    q.line([(40, 50), (40, 92)], (232, 240, 220), 3.4); q.line([(87, 54), (87, 70)], (206, 220, 198), 2)
    q.fill([(34, 24), (94, 24), (94, 38), (34, 38)], (168, 74, 52)); q.oval(64, 24, 30, 7, (192, 96, 68))


def cigars(q):
    left, right, top = q.box(76, 42, 24, WOODEN)
    q.patch(right, .28, .2, .72, .85, PAPER); q.patch(right, .4, .36, .6, .68, (156, 52, 40), 1.2)
    q.patch(top, .12, .15, .88, .85, (204, 162, 88), 1.4); q.patch(top, .3, .3, .7, .7, (156, 52, 40), 1.2)


def shoebox(q):
    q.box(74, 46, 32, (168, 164, 146))
    left, right, top = q.box(80, 50, 11, (196, 190, 168), (64, 82))
    q.line([right(.1, .5), right(.9, .5)], (120, 60, 48), 2)


def folder(q):
    q.fill([(18, 60), (74, 32), (114, 60), (56, 96)], (150, 96, 62)); q.fill([(18, 55), (74, 27), (114, 55), (56, 91)], (196, 138, 88))
    q.fill([(56, 91), (114, 55), (114, 60), (56, 96)], PAPER, 1.4); q.line([(38, 45), (80, 77)], (88, 30, 26), 3)
    q.fill([(68, 48), (84, 40), (94, 47), (78, 55)], PAPER, 1.3)


def metalbox(q):
    left, right, top = q.box(66, 48, 42, (112, 124, 112))
    for v in (.3, .72):
        q.line([left(0, v), left(1, v)], INK, 1.4); q.line([right(0, v), right(1, v)], INK, 1.4)
    q.patch(right, .38, .1, .62, .34, (176, 172, 150)); q.line([left(.32, .44), left(.38, .58), left(.62, .58), left(.68, .44)], (190, 186, 164), 2.6)


def can(q):
    left, right, top = q.box(40, 34, 62, (92, 108, 118))
    q.patch(right, .14, .3, .86, .74, (206, 164, 70)); q.line([right(.28, .52), right(.72, .52)], INK, 2)
    q.oval(*top(.72, .3), 8, 5, (176, 170, 150)); q.line([top(.2, .75), (top(.2, .75)[0], top(.2, .75)[1] - 10), (top(.55, .55)[0], top(.55, .55)[1] - 10), top(.55, .55)], INK, 3.6)


def carton(mark=None):
    def draw(q):
        left, right, top = q.box(62, 54, 46, (168, 124, 78) if mark != "greasy" else (140, 102, 66))
        q.patch(top, .0, .42, 1, .58, (214, 186, 132), 1.2); q.patch(left, .42, 0, .58, .3, (150, 126, 84), 1.2)
        if mark == "greasy":
            for u, v, r in ((.3, .6, 11), (.62, .35, 8), (.8, .75, 6)):
                q.oval(*right(u, v), r, r * .8, (84, 58, 36), 0)
            q.oval(*left(.6, .62), 9, 10, (66, 46, 30), 0)
        elif mark == "taped":
            for v in (.28, .66):
                q.patch(right, 0, v, 1, v + .17, (226, 206, 158), 1.2); q.patch(left, 0, v, 1, v + .17, (166, 146, 104), 1.2)
        elif mark == "fragile":
            q.patch(right, 0, .3, 1, .7, (176, 54, 40), 1.4)
            for u in (.24, .62):
                q.line([right(u, .62), right(u, .38), right(u - .07, .48)], PAPER, 2); q.line([right(u, .38), right(u + .07, .47)], PAPER, 2)
            q.patch(left, 0, .3, 1, .7, (122, 38, 30), 1.4)
        elif mark:
            q.patch(right, .14, .2, .86, .82, PAPER, 1.4); q.patch(right, .14, .2, .86, .46, mark, 1.2)
            q.line([right(.24, .58), right(.76, .58)], INK, 1.4); q.line([right(.24, .7), right(.62, .7)], INK, 1.4)
    return draw


def kraft(q):
    left, right, top = q.box(72, 48, 30, KRAFT)
    q.line([top(.5, 0), top(.5, 1)], (128, 92, 56), 1.6); q.patch(top, .56, .2, .9, .62, PAPER, 1.3)
    q.patch(top, .74, .28, .86, .46, (156, 60, 48), 1); q.line([right(0, .5), right(1, .5)], (132, 98, 60), 1.2)


def envelope(q):
    q.fill([(16, 58), (78, 28), (114, 58), (52, 96)], (150, 112, 66)); q.fill([(16, 52), (78, 22), (114, 52), (52, 90)], (216, 172, 106))
    q.line([(16, 52), (66, 60), (78, 22)], (138, 100, 58), 1.8); q.fill([(76, 56), (94, 47), (103, 54), (85, 64)], PAPER, 1.2)
    q.fill([(94, 40), (101, 37), (106, 41), (99, 45)], (74, 98, 122), 1)


def tube(q):
    q.fill([(22, 84), (92, 26), (110, 44), (42, 102)], (182, 138, 90)); q.line([(33, 80), (94, 31)], (222, 182, 130), 3)
    q.oval(32, 93, 12, 13, (206, 170, 120)); q.oval(32, 93, 7, 8, (74, 52, 34), 1.4); q.line([(58, 54), (76, 74)], INK, 1.2)
    q.fill([(66, 52), (80, 40), (92, 54), (78, 66)], PAPER, 1.3)


def bubbles(q):
    q.fill([(24, 28), (100, 22), (108, 94), (30, 102)], (170, 178, 164))
    for row in range(6):
        for col in range(7):
            q.oval(35 + col * 10.3 + row * .6 + (row % 2) * 4, 38 + row * 10.6 - col * .7, 3.8, 3.4, (206, 212, 196), 1)
    q.fill([(24, 28), (100, 22), (101, 32), (25, 38)], (150, 60, 46), 1.8)


def kraftbag(q):
    q.fill([(32, 34), (92, 30), (100, 100), (30, 104)], (176, 132, 82)); q.fill([(32, 34), (44, 44), (42, 104), (30, 104)], (126, 92, 56), 1.4)
    q.fill([(32, 34), (92, 30), (94, 44), (38, 49)], (200, 156, 102)); q.line([(56, 60), (60, 96)], (138, 102, 62), 1.4); q.line([(78, 56), (74, 92)], (138, 102, 62), 1.4)
    for x in (52, 72):
        q.fill([(x, 38), (x + 8, 37), (x + 8, 43), (x, 44)], (160, 158, 146), 1.1)


def evidence(q):
    q.fill([(26, 24), (102, 20), (106, 98), (28, 104)], (188, 190, 170)); q.fill([(38, 66), (62, 58), (92, 64), (96, 92), (44, 96)], (112, 104, 88), 0)
    q.fill([(26, 24), (102, 20), (103, 32), (26, 36)], (164, 58, 44)); q.fill([(42, 42), (90, 39), (91, 58), (43, 61)], (238, 230, 204), 1.4)
    q.line([(48, 48), (84, 46)], INK, 1.3); q.line([(48, 54), (72, 52)], INK, 1.3); q.line([(34, 44), (37, 94)], (232, 234, 216), 3)


def urn(q):
    left, right, top = q.box(56, 50, 52, (122, 132, 134))
    q.patch(top, .22, .44, .78, .56, INK, 1); q.patch(right, .2, .24, .8, .7, PAPER, 1.4); q.patch(right, .3, .36, .7, .5, (74, 98, 122), 1)
    q.oval(*left(.98, .22), 6, 7, (206, 166, 84), 1.6)


def badges(q):
    left, right, top = q.box(70, 50, 30, (160, 112, 64))
    for v in (.33, .66):
        q.line([left(0, v), left(1, v)], INK, 1.6); q.line([right(0, v), right(1, v)], INK, 1.6)
    for u, v, colour in ((.2, .3, (164, 58, 44)), (.45, .6, (74, 98, 122)), (.7, .28, (222, 184, 92)), (.76, .7, (98, 116, 62)), (.25, .78, (232, 216, 178))):
        q.oval(*top(u, v), 7, 5, colour, 1.4)


def cartons(q):
    """The two boxes of the till, on the tray they lie in."""
    left, right, top = q.box(84, 56, 10, WOODEN, (64, 106))
    q.patch(top, .06, .08, .94, .92, (74, 48, 30), 1.4)
    for colour, foot in (((164, 58, 44), (46, 92)), ((98, 116, 62), (80, 94))):
        left, right, top = q.box(30, 34, 28, colour, foot)
        q.patch(right, .12, .26, .88, .72, PAPER, 1.2); q.line([top(.5, 0), top(.5, 1)], INK, 1.2)


BOXES = {
    "tin": tin, "jar": jar, "cigars": cigars, "shoebox": shoebox, "folder": folder, "metalbox": metalbox, "can": can, "carton": carton(),
    "carton-greasy": carton("greasy"), "carton-taped": carton("taped"), "carton-fragile": carton("fragile"), "carton-blue": carton((74, 98, 122)),
    "carton-red": carton((156, 60, 48)), "carton-green": carton((98, 116, 62)), "kraft": kraft, "envelope": envelope, "tube": tube, "bubbles": bubbles,
    "kraftbag": kraftbag, "evidence": evidence, "urn": urn, "badges": badges, "cartons": cartons,
}


# ── Under the wreck, seen from the pit side: the picture of the fall, before it, without Hugo and with the car on its own.
LIFT = (205, 262, 620, 246)


def wreck_room():
    picture = paint("plate_lift_raised")
    floor = Image.fromarray(paint("plate_loc_hardware")[872:986, 826:1066]).resize((330, 130), Image.LANCZOS)
    def lay(patch, hole, at):
        nonlocal picture
        patch = np.asarray(patch)
        canvas = np.zeros_like(picture)
        x, y = at
        canvas[y:y + patch.shape[0], x:x + patch.shape[1]] = patch
        mask = np.zeros(picture.shape[:2], np.uint8)
        cv2.fillPoly(mask, [np.array(hole, np.int32)], 255)
        xs, ys, w, h = cv2.boundingRect(mask)
        picture = cv2.seamlessClone(canvas, picture, mask, (xs + w // 2, ys + h // 2), cv2.NORMAL_CLONE)
    # The planks right of Hugo go on behind him, then under the car: plain copies with soft edges, so that the
    # lamp's light on them is not smeared by the car's shadow.
    plate = paint("plate_lift_raised")
    wall = plate[300:404, 612:700]
    wall = np.vstack([wall[40:0:-1], wall])
    run = np.hstack([wall, wall[:, ::-1], wall])[:, :236]
    soft = np.zeros(picture.shape[:2], np.float32)
    soft[256:404, 396:616] = 1
    soft = cv2.GaussianBlur(soft, (0, 0), 5)[..., None]
    behind = picture.copy()
    behind[260:404, 388:624] = run
    picture = (picture * (1 - soft) + behind * soft).astype(np.uint8)
    lay(floor, [(392, 401), (700, 401), (700, 512), (392, 512)], (382, 392))
    x, y, w, h = LIFT
    return np.asarray(Image.fromarray(picture[y:y + h, x:x + w]).resize((960, round(960 * h / w)), Image.LANCZOS))


def crate():
    picture = paint("plate_lift_raised").copy()
    # Hugo's arm is across it: the slats beside his hand go on where it was.
    slats = picture[400:486, 617:655].copy()
    for left in (579, 541):
        picture[400:486, left:left + 38] = slats
    return fit(cut(picture, [(550, 412), (654, 410), (684, 412), (687, 420), (684, 468), (660, 474), (650, 482), (550, 482)], 3, 4), 260)


def wreck_car():
    rgba = cut("plate_lift_raised", [
        (336, 60), (520, 62), (640, 60), (720, 80), (720, 262), (716, 270), (660, 272), (650, 262), (640, 268),
        (620, 268), (606, 262), (560, 268), (556, 290), (540, 301), (520, 300), (508, 288), (502, 268), (440, 262), (436, 268), (416, 270), (392, 262),
        (380, 248), (376, 210), (352, 206), (338, 190)], 5, 4)
    # Only what hangs over the crates: the panel never shows more of it.
    scale = 960 / LIFT[2] / 2
    return trim(np.asarray(Image.fromarray(rgba[-260:]).resize((round(rgba.shape[1] * scale), round(260 * scale)), Image.LANCZOS)))


POST, SHED, GROCER, GARAGE = "plate_loc_post", "plate_loc_shed", "plate_loc_grocery", "plate_loc_garage_one_arm"
WOOD = "mechanic_plate_springs"
PROPS = {
    "parcel": parcel,
    "wheel": wheel,
    "wrench": wrench,
    "barrier": barrier,
    "casing": casing,
    "boards": boards,
    "caster": caster,
    "wreck-room": wreck_room,
    "wreck-car": wreck_car,
    "crate": crate,
    "butt": lambda: fit(cut(SHED, [(404, 622), (412, 608), (435, 597), (460, 592), (490, 596), (515, 607), (527, 620), (526, 640), (530, 660), (530, 700), (527, 740),
                                   (518, 775), (500, 790), (470, 798), (445, 794), (425, 782), (410, 768), (403, 740), (400, 700), (402, 660), (405, 640)]), 300),
    "rolls": lambda: fit(cut(SHED, [(1168, 470), (1172, 440), (1185, 420), (1200, 414), (1218, 412), (1225, 406), (1400, 440), (1425, 455), (1428, 480), (1424, 505),
                                    (1430, 520), (1430, 545), (1425, 562), (1412, 565), (1370, 558), (1220, 520), (1190, 512), (1180, 500), (1172, 490)]), 420),
    "reel": lambda: fit(cut("plate_loc_hardware", [(831, 369), (836, 363), (848, 359), (866, 357), (884, 358), (900, 363), (910, 370), (909, 377), (902, 383), (902, 431),
                                                   (909, 438), (908, 446), (897, 452), (880, 455), (860, 455), (848, 450), (845, 440), (844, 420), (840, 405), (839, 386),
                                                   (832, 376)], 3, 3), 170),
    "spools": lambda: fit(cut(POST, [(1161, 555), (1180, 547), (1200, 551), (1207, 560), (1207, 590), (1214, 590), (1226, 594), (1224, 550), (1236, 542), (1262, 538),
                                     (1290, 543), (1302, 552), (1298, 566), (1300, 590), (1298, 612), (1302, 624), (1290, 634), (1262, 638), (1230, 632), (1226, 636),
                                     (1200, 636), (1196, 622), (1176, 622), (1160, 616)]), 300),
    "pan": pan,
    "weight": weight,
    "sack": lambda: fit(cut(POST, [(700, 318), (712, 316), (728, 303), (745, 301), (765, 304), (790, 302), (797, 312), (786, 322), (792, 330), (805, 342), (814, 358),
                                   (818, 375), (815, 400), (820, 415), (828, 428), (815, 434), (780, 435), (762, 441), (740, 434), (710, 428), (690, 420), (671, 420),
                                   (680, 405), (690, 395), (684, 380), (688, 362), (700, 345), (712, 337), (703, 330)]), 220),
    "apples": lambda: fit(cut(GROCER, [(266, 739), (280, 735), (327, 703), (334, 700), (341, 703), (420, 725), (430, 730), (431, 755), (429, 772), (432, 795), (375, 832),
                                       (366, 830), (272, 799), (268, 795), (270, 770)]), 220),
    "tyres": lambda: fit(cut(GARAGE, [(1289, 100), (1296, 82), (1318, 73), (1345, 71), (1380, 76), (1402, 92), (1404, 120), (1402, 158), (1385, 173), (1350, 180),
                                      (1312, 176), (1291, 162), (1288, 130)]), 220),
    "rim": lambda: fit(cut(GARAGE, [(1401, 160), (1406, 138), (1422, 124), (1445, 121), (1468, 130), (1482, 150), (1484, 178), (1472, 197), (1445, 207), (1425, 204),
                                    (1408, 188)]), 200),
    "alternator": lambda: fit(cut(GARAGE, [(1273, 218), (1280, 204), (1300, 199), (1318, 205), (1334, 218), (1337, 234), (1334, 248), (1322, 256), (1304, 260), (1284, 252),
                                           (1276, 238)], 5, 5), 200),
    "muffler": lambda: fit(cut(GARAGE, [(1342, 236), (1358, 238), (1364, 233), (1380, 236), (1412, 248), (1418, 262), (1424, 266), (1422, 278), (1410, 280), (1402, 286),
                                        (1376, 278), (1358, 266), (1356, 256), (1344, 250)], 3, 3), 220),
    "battery": battery,
    "fridge": fridge,
    "tool-wall": tool_wall,
    "tool-plank": tool_plank,
    "held-shears": shears,
    "held-letter": letter,
    "held-nut": wing_nut,

    "bike-room": bike_room,
    "bike-fork": bike_fork,
    "caster-mount": caster_mount,
    "howl-room": howl_room,
    "amp": amp,
    "mic": mic,
    "street-away": lambda: street("back"),
    "street-turned": lambda: street("front"),
    "jerrycan": lambda: fit(cut("plate_lift_raised", [(245, 250), (250, 240), (262, 238), (276, 238), (283, 246), (287, 252), (287, 290), (246, 290)], 3, 3), 160),
    "ground-shed": lambda: ground(SHED, (528, 660, 470, 226), (960, 460), .8),
    "ground-hardware": lambda: ground("plate_loc_hardware", (772, 846, 288, 138), (960, 460), .72),
    "ground-grocery": lambda: ground(GROCER, (452, 590, 284, 136), (960, 460), .78),
    "ground-townhall": lambda: ground("plate_loc_townhall", (384, 700, 204, 98), (960, 460), .78),
    "ground-police": lambda: ground("plate_loc_police", (312, 860, 246, 118), (960, 460), .78),
    "ground-drawer": lambda: ground(WOOD, (120, 480, 1000, 480), (960, 460), .92, (112, 38, 28)),
    "ground-bench": lambda: ground(WOOD, (260, 620, 1100, 385), (960, 336), .74, (104, 100, 74)),
    "ground-counter": lambda: ground(WOOD, (300, 640, 1100, 385), (960, 336), .8),
}
PROPS |= {f"box-{name}": lambda draw=draw: sketched(draw) for name, draw in BOXES.items()}
PROPS |= TRAPS | LOCKS | BAG
# A folding chair of the meeting room, and the wrench of the bottom drawer hung by its ring.
PROPS["held-chair"] = chair
PROPS["held-wrench"] = lambda: fit(np.rot90(wrench(), 3).copy(), 74)

# Backgrounds fill their frame; everything else comes on magenta.
OPAQUE = {
    "record-aisle", "post-slip",
    "at-the-window", "first-find",
    "wreck-room", "howl-room", "tool-wall", "bike-room", "minitel", *(name for name in PROPS if name.startswith("ground-")),
    "record-rain", "record-polka", "record-midnight", "record-baskets", "record-flour", "record-window",
}


# Original frame width, height and ink rectangle (x, y, width, height). Re-running
# grabCut for each bake can move a pivot or change a frame by a pixel.
FRAMES = json.loads(Path(__file__).with_name("search-frames.json").read_text())


def painted_final(name):
    # Both layers of the bag come out of one picture: two could never be painted to fit.
    key = "bag" if name in BAG else name
    source = RAW / "search" / f"{key}.png"
    if not source.exists() and name in PROPS:
        return None
    w, h, left, top, width, height = FRAMES[key]
    picture = Image.open(source).convert("RGB")
    if name in OPAQUE:
        return np.asarray(ImageOps.fit(picture, (w, h), Image.LANCZOS))
    rgba = unkeyed(np.asarray(picture))
    # Each cell turns independently. Trimming the strip would move the cuts between cells.
    if name in {"boards", "street-away", "street-turned"}:
        return np.asarray(Image.fromarray(rgba).resize((w, h), Image.LANCZOS))
    frame = Image.new("RGBA", (w, h))
    frame.paste(Image.fromarray(trim(rgba, margin=0)).resize((width, height), Image.LANCZOS), (left, top))
    painted = np.asarray(frame)
    return layer_of(name, painted) if name in BAG else painted


OUT.mkdir(parents=True, exist_ok=True)
# Two of them are painted at night and shipped by day: tools/search-street.py writes the hardware store's window,
# tools/records-day.py the aisle of the grocery.
for name in sys.argv[1:] or sorted((FRAMES.keys() - {"bag", "at-the-window", "record-aisle"}) | BAG.keys()):
    final = painted_final(name)
    picture = PROPS[name]() if final is None else final
    path = OUT / f"{name}.webp"
    Image.fromarray(np.ascontiguousarray(picture)).save(path, quality=84, method=6, alpha_quality=90)
    print(f"{path.relative_to(ROOT)}: {picture.shape[1]}x{picture.shape[0]}, {path.stat().st_size // 1024} kB{" (final)" if final is not None else ""}")
