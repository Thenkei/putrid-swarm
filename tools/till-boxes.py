"""The two boxes in the hardware shop's till, and the cartridges on their own (src/scenes/till-drawer.ts).

They were flat drawings lying in a painted drawer. All of this is painted already:

- the box is the open carton of art/raw/search/box-cartons.png, in its green, and in the red of its cartridges for the
  16 gauge. The green one holds green cartridges, two of them in sight: the two or three it is told to hold;
- once found it is empty, its cartridges beside it: the inside of the tray is painted where they lay;
- its label is drawn larger, on the paper of the price tags of art/raw/search-views/counter.png. The gauge is set on it
  as text by the scene;
- a cartridge on its own is one of the two in Hugo's palm in art/raw/search/first-find.png.

python tools/till-boxes.py [--sheet <dir>]
"""
import sys

import cv2
import numpy as np

from retouch import ASSETS, RAW, area, ink, keyed, over, read, save, sewn

# Worked on four times as large as it was painted, shipped half as large again.
K = 4
DARK = (12, 20, 32)
at = lambda *points: [(x * K, y * K) for x, y in points]


def lab(picture):
    return cv2.cvtColor((picture / 255).astype(np.float32).clip(0, 1), cv2.COLOR_BGR2LAB)


def bgr(picture):
    return cv2.cvtColor(picture.astype(np.float32), cv2.COLOR_LAB2BGR).clip(0, 1) * 255


def ramp(value, start, end):
    t = np.clip((value - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def larger(picture):
    return cv2.resize(picture, None, fx=K, fy=K, interpolation=cv2.INTER_LANCZOS4)


def greened(picture, hull):
    """The red hull of a cartridge in the green of the other gauge."""
    colours = lab(picture)
    colours[..., 1] *= 1 - 1.56 * hull[..., 0]
    colours[..., 2] *= 1 - .52 * hull[..., 0]
    return bgr(colours)


# --- The carton ------------------------------------------------------------------------------------------------------------
painting = read(RAW / "search/box-cartons.png")
paint, cover = keyed(painting)
sheet = larger(np.dstack([paint * cover, cover * 255]))
cover = sheet[..., 3:].clip(0, 255) / 255
box = (sheet[..., :3] / np.maximum(cover, .04)).clip(0, 255)
crisp = box + .8 * (box - cv2.GaussianBlur(box, (0, 0), 3))
box = np.clip(crisp, cv2.erode(box, np.ones((7, 7))), cv2.dilate(box, np.ones((7, 7))))
H, W = box.shape[:2]
yy, xx = (np.mgrid[:H, :W] / K).astype(np.float32)
# The ink round the drawing keeps nothing of the magenta it was painted on.
rim = cv2.GaussianBlur(1 - cv2.erode((cover[..., 0] > .97).astype(np.float32), np.ones((9, 9))), (0, 0), 3)[..., None]
box = over(box, DARK, rim * (box.max(2, keepdims=True) < 90))

SHELLS = [(41, 122), (39, 102), (46, 91), (43, 60), (52, 45), (72, 41), (82, 45), (83, 36), (97, 27), (112, 32), (112, 22), (126, 15),
          (143, 18), (162, 27), (142, 40), (121, 50), (124, 59), (150, 75), (188, 100), (187, 121), (160, 149), (127, 162), (106, 152), (60, 128)]
# The two in front, and the red of their hulls between two rings of brass.
NEAR = [(41, 122), (39, 102), (46, 91), (43, 60), (52, 45), (71, 42.5), (80, 47.5), (122, 68), (151, 84), (176, 93), (187, 110), (183, 124),
        (166, 141), (156, 150), (127, 162), (106, 152), (60, 128)]
HULLS = [[(59, 121), (57, 112), (61, 101), (69, 94.5), (80, 94.5), (133, 119), (121, 121), (113, 130), (108, 140), (107, 151), (58, 123)],
         [(57, 81), (56, 74), (60, 61), (68, 51), (77, 49), (151, 86), (142, 91), (138, 100), (135, 111), (134, 119), (57, 83)]]
every, near = area(box.shape, at(*SHELLS)), area(box.shape, at(*NEAR), 2)
hulls = np.maximum(*(area(box.shape, at(*hull), 2) for hull in HULLS))

# The tray without its cartridges: the inside of its far side, its bottom, and the dark under the sleeve.
LEFT, UNDER, MOUTH, FRONT = (10, 101.4), (122, 53.4), (189, 99), (121, 163)
grain = sewn(box, [(296 * K, 96 * K, 324 * K, 114 * K)], H, W, block=56, lap=20, tries=40)
grain -= cv2.GaussianBlur(grain, (0, 0), 14)
deep = ramp((xx - 60) * .75 - (yy - 100) * .35, -30, 62)[..., None]
wall = area(box.shape, at(LEFT, UNDER, (122, 92), (10, 140)), 1)
tray = np.float32((44, 72, 108)) * (1 - .45 * wall) + grain * .3
tray *= 1 - .74 * deep
tray = ink(tray, at((10, 141), (66, 117), (122, 93)), 3.4, DARK, .85, .8)
for k in range(8):
    x, y = 26 + 9 * k + k % 3, 141 - 4 * k
    tray = ink(tray, at((x, y), (x + 9 + 4 * (k % 3), y + 5 + 2 * (k % 3))), 1.4, DARK, .5, .8)
hollow = area(box.shape, at(LEFT, UNDER, MOUTH, (187, 121), (160, 149), FRONT), .8)
emptied = over(box, tray, hollow)
# Its far edge, worn pale like the others, and the ink that ends the drawing there and along the sleeve.
for points, width, colour, soft in (([(4, 100.4), (120, 50.4)], 19, DARK, 1), ([(11, 100.9), (40, 88.3), (75, 73.1), (121, 53.2)], 5, (112, 158, 204), 1),
                                    ([(118, 50.6), (142, 38), (167, 26)], 17, DARK, 1), ([(122, 51.5), (142, 41), (166, 29)], 4, (112, 158, 204), 1),
                                    ([(121, 54), (150, 74.5), (188, 100)], 7, DARK, 1.4)):
    emptied = ink(emptied, at(*points), width, colour, .95, soft)
gone = area(box.shape, at((0, 0), (168, 0), (168, 23.5), (142, 35.8), (119, 48.5), (6, 98), (0, 98)), 1)
shown = cover * (1 - gone)

# --- The label, larger ----------------------------------------------------------------------------------------------------
tags = read(RAW / "search-views/counter.png")
paper = sewn(tags, [(636, 806, 718, 838)], 190, 240, block=24, lap=10, tries=500)
paper = (.45 + .55 * paper / cv2.GaussianBlur(paper, (0, 0), 16)) * np.float32((116, 166, 216))
# The face of the sleeve, and the label's corners on it.
CORNER, ALONG, DOWN = np.float32((190, 100)), np.float32((101, -39.5)), np.float32((0, 70))
on = lambda u, v: tuple(CORNER + u * ALONG + v * DOWN)
corners = [on(.09, .14), on(.93, .14), on(.93, .87), on(.09, .87)]
lies = cv2.getPerspectiveTransform(np.float32([(0, 0), (240, 0), (240, 190), (0, 190)]), np.float32(at(*corners)))
label = cv2.warpPerspective(paper, lies, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
face = area(box.shape, at(*corners), .8)


def labelled(picture):
    # Its shade on the card, its own edge in ink, and the printed line within.
    picture = over(picture, picture * .5, cv2.GaussianBlur(face, (0, 0), 5)[..., None])
    picture = over(picture, label * (1 - .16 * ramp(xx, 200, 285)[..., None]), face)
    picture = ink(picture, at(*corners, corners[0]), 4.5, DARK, .95, .8)
    line = [on(.135, .215), on(.885, .215), on(.885, .795), on(.135, .795)]
    return ink(picture, at(*line, line[0]), 2, (38, 62, 96), .7, .8)


# --- The two gauges --------------------------------------------------------------------------------------------------------
colours = lab(box)
# Green by its hue: its worn edges stay pale, and what is brown stays so.
card = ramp(.42 * colours[..., 2] - colours[..., 1], -2, 3) * ramp(colours[..., 0], 6, 18) * (1 - every[..., 0])


def carded(picture, red):
    """The card of the box, redder or greener than it was painted."""
    c = lab(picture)
    if red:
        c += (np.dstack([c[..., 0] * .86, 27 + c[..., 1], 8 + .78 * c[..., 2]]) - c) * card[..., None]
    else:
        c += np.float32((0, -8, -6)) * card[..., None]
    return bgr(c)


PICTURES = {
    "till-box-16": (labelled(carded(box, True)), cover),
    "till-box-12": (labelled(carded(over(emptied, greened(box, hulls), near), False)), np.maximum(shown, cover * near)),
    "till-box-12-empty": (labelled(carded(emptied, False)), shown),
}

# --- A cartridge on its own -------------------------------------------------------------------------------------------------
palm = read(RAW / "search/first-find.png")
ROUND = [(1160, 713), (1160, 700), (1165, 689), (1174, 681), (1186, 675.5), (1200, 674), (1212, 678), (1222, 688), (1273, 753), (1281, 760),
         (1288, 772), (1297, 776), (1302.5, 787), (1302, 800), (1294, 816), (1281, 828), (1266, 834.5), (1252, 834), (1242, 829), (1237, 818),
         (1236.5, 809), (1226, 797), (1221, 787), (1220, 784)]
HULL = [*ROUND[:9], (1262, 752), (1251, 755), (1238, 762), (1228, 773), (1223, 786), (1220, 790)]
alone = area(palm.shape, ROUND, .7)
one = greened(palm, area(palm.shape, HULL, .7))
turn = cv2.getRotationMatrix2D((1231, 754), -39, 1)
turn[:, 2] += (48 - 1231, 104 - 754)
sheet = cv2.warpAffine(np.dstack([one * alone, alone * 255]), turn, (96, 208), flags=cv2.INTER_CUBIC).clip(0, 255)
PICTURES["till-round"] = (sheet[..., :3] / np.maximum(sheet[..., 3:] / 255, .04), sheet[..., 3:] / 255)

for name, (picture, alpha) in PICTURES.items():
    if name != "till-round":
        size = W * 3 // (2 * K), H * 3 // (2 * K)
        alpha_ = cv2.resize(alpha, size, interpolation=cv2.INTER_AREA)[..., None]
        picture = cv2.resize(picture * alpha, size, interpolation=cv2.INTER_AREA) / np.maximum(alpha_, .04)
        alpha = alpha_
    if "--sheet" in sys.argv:
        where = sys.argv[sys.argv.index("--sheet") + 1]
        cv2.imwrite(f"{where}/{name}.png", (picture * alpha + np.float32((40, 58, 84)) * (1 - alpha)).clip(0, 255).astype(np.uint8))
    else:
        save(ASSETS / f"{name}.webp", picture.clip(0, 255), 84, alpha)
