"""What comes down over Hugo's hand in the reach (src/scenes/reach-board.ts), and the hand itself.

Every piece is drawn where it stands when it is down, in the coordinates of the board; the board moves it.
"""

from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from search_paint import DENSITY, Easel, INK, bar

ROOT = Path(__file__).resolve().parents[1]
STEEL, BRASS, BRONZE = (150, 146, 130), (186, 138, 66), (142, 98, 54)
GREEN, RUBBER, CREAM = (98, 110, 84), (112, 36, 32), (222, 204, 164)

# x, y, width, height of each piece on the board.
BOXES = {
    "trap-stamp": (14, -8, 280, 170), "trap-stamp-head": (146, -62, 140, 168),
    "trap-vice": (-2, -8, 296, 170), "trap-vice-jaw": (144, -62, 144, 168),
    "trap-bin": (48, 112, 252, 54), "trap-bin-lid": (56, 66, 242, 34),
    "trap-till": (8, 2, 176, 160), "trap-till-drawer": (64, 106, 234, 48),
    "trap-bunk": (56, 58, 240, 60), "trap-bunk-wall": (0, 0, 72, 168),
}


def bed(q, top, front, light=1.0, paint="green", tint=GREEN):
    """The plate everything stands on: a sliver of its upper face, then its edge."""
    q.shape([(44, top), (280, top), (290, front), (32, front)], paint, tint, 1.12 * light)
    q.shape(bar(32, front, 290, front + 12), paint, tint, .78 * light)
    q.hatch(bar(34, front + 2, 288, front + 11), gap=3.4, length=5)
    for x in (42, 280):
        q.bolt(x, front + 6, 2.3)


def stamp():
    q = Easel(BOXES["trap-stamp"], 11)
    # Its lead, going off the desk.
    q.ink([(52, 150), (36, 156), (14, 158)], 4.6)
    q.ink([(52, 149.4), (36, 155.4), (14, 157.4)], 2.4, (74, 62, 52))
    bed(q, 132, 146)
    q.shape([(150, 134), (268, 134), (275, 143), (145, 143)], "red", (86, 30, 28))
    q.shape(bar(156, 135.4, 264, 141), "red", RUBBER, .8, .5)
    q.shape([(46, -8), (244, -8), (244, 8), (108, 18), (96, 30), (46, 30)], "green", GREEN, .92)
    q.hatch([(98, 6), (244, 2), (244, 8), (108, 18)], gap=2.8, length=6)
    q.shape([(48, 6), (90, 6), (95, 136), (41, 136)], "green", GREEN)
    q.round([(48, 6), (90, 6), (95, 136), (41, 136)], strength=.42, bright=.3)
    q.hatch([(78, 8), (90, 8), (95, 134), (79, 134)], gap=2.4)
    q.shape(bar(53, 48, 83, 70), "red", BRASS, 1.06, .9)
    q.ink([(58, 56), (78, 56)], .9); q.ink([(58, 62), (72, 62)], .9)
    for x, y in ((55.5, 50.5), (80.5, 50.5), (55.5, 67.5), (80.5, 67.5)):
        q.bolt(x, y, 1.3)
    q.shape(bar(200, -8, 232, 22), "red", STEEL)
    q.round(bar(200, -8, 232, 22))
    q.shape(bar(196, 16, 236, 24), "red", BRASS)
    q.round(bar(196, 16, 236, 24))
    for x in (48, 88):
        q.bolt(x, 128, 2.2)
    return q.done()


def stamp_head():
    q = Easel(BOXES["trap-stamp-head"], 12)
    q.shape(bar(210, -62, 222, 62), "red", STEEL, 1.05)
    q.round(bar(210, -62, 222, 62))
    q.shape([(200, 58), (232, 58), (238, 69), (194, 69)], "red", BRASS)
    q.round([(200, 58), (232, 58), (238, 69), (194, 69)])
    q.shape([(158, 68), (274, 68), (281, 76), (281, 91), (151, 91), (151, 76)], "wood", None, .92)
    q.hatch([(236, 70), (274, 70), (280, 77), (280, 90), (236, 90)], gap=2.8, length=8)
    q.ink([(153, 77), (279, 77)], .7)
    q.shape(bar(155, 91, 277, 103), "red", RUBBER)
    q.hatch(bar(156, 95, 276, 103), angle=88, gap=3, length=5)
    return q.done()


def vice():
    q = Easel(BOXES["trap-vice"], 21)
    # The hose of the compressor, and its gauge.
    for width, colour in ((8.4, INK), (5.4, (150, 82, 36)), (1.4, (206, 138, 74))):
        q.ink([(-2, 40), (12, 44), (28, 38), (44, 40)], width, colour, .05)
    q.shape([(40, -8), (248, -8), (248, 9), (122, 20), (106, 28), (99, 44), (40, 44)], "red")
    q.hatch([(110, 6), (248, 3), (248, 9), (122, 20), (108, 28)], gap=2.6, length=7)
    q.shape([(40, 8), (96, 8), (100, 136), (38, 136)], "red")
    q.round([(40, 8), (96, 8), (100, 136), (38, 136)], strength=.34, bright=.28)
    q.hatch([(80, 10), (96, 10), (100, 134), (82, 134)], gap=2.4)
    q.shape([(44, 130), (280, 130), (290, 146), (32, 146)], "red", None, 1.1)
    q.shape(bar(32, 146, 290, 158), "red", None, .74)
    q.hatch(bar(34, 148, 288, 157), gap=3.4, length=5)
    # The lower jaw.
    q.shape([(146, 134), (276, 134), (282, 143), (140, 143)], "red", STEEL, .9)
    for x in range(150, 276, 6):
        q.ink([(x, 135), (x - 1.4, 142)], .8)
    q.disc(68, 62, 16, "red", BRASS)
    q.disc(68, 62, 12.4, "red", (232, 220, 188), 1.06, .8)
    for a in np.radians((210, 180, 150, 120, 90, 60, 30, 0, -30)):
        q.ink([(68 + 9 * np.cos(a), 62 - 9 * np.sin(a)), (68 + 11 * np.cos(a), 62 - 11 * np.sin(a))], .8, wobble=.02)
    q.ink([(64, 67), (76, 54)], 1.5, (150, 40, 30), .02)
    q.disc(68, 62, 2.2, "red", BRASS, 1, .6)
    q.shape(bar(192, -8, 240, 24), "red", STEEL, .95)
    q.round(bar(192, -8, 240, 24), strength=.4)
    for x in (205, 227):
        q.ink([(x, -8), (x, 24)], 1)
    for x in (48, 92):
        q.bolt(x, 126, 2.6)
    for x in (42, 280):
        q.bolt(x, 152, 2.3)
    return q.done()


def vice_jaw():
    q = Easel(BOXES["trap-vice-jaw"], 22)
    q.shape(bar(206, -62, 226, 64), "red", STEEL, 1.02)
    q.round(bar(206, -62, 226, 64))
    for y in range(-62, 62, 6):
        q.ink([(206, y + 4), (226, y)], 1, wobble=.08)
    q.shape([(196, 58), (236, 58), (242, 68), (190, 68)], "red", (120, 116, 102))
    q.shape([(154, 66), (278, 66), (284, 74), (284, 95), (148, 95), (148, 74)], "red", STEEL)
    q.hatch([(232, 68), (278, 68), (283, 75), (283, 94), (232, 94)], gap=2.6, length=9)
    q.ink([(150, 75), (282, 75)], .7)
    teeth = [(148, 95)]
    for x in np.arange(148, 284, 8.5):
        teeth += [(x + 4.25, 103), (x + 8.5, 95)]
    q.shape(teeth, "red", (116, 112, 98), rim=False)
    for x in (166, 266):
        q.bolt(x, 85, 3)
    return q.done()


def bin_front():
    q = Easel(BOXES["trap-bin"], 31)
    q.shape(bar(56, 118, 292, 162), "red")
    for y in (133, 148):
        q.ink([(56, y), (292, y)], 1)
        q.dim(q.mask(bar(57, y + .8, 291, y + 2)), -.2)
    q.hatch(bar(57, 119, 291, 126), gap=3.2, length=6)
    q.hatch(bar(230, 120, 291, 161), gap=3, length=8)
    q.shape(bar(52, 114, 296, 121), "red", None, 1.18)
    for x in (56, 278):
        q.shape(bar(x, 116, x + 14, 162), "red", STEEL, .92)
        for y in (124, 140, 156):
            q.bolt(x + 7, y, 2)
    return q.done()


def bin_lid():
    q = Easel(BOXES["trap-bin-lid"], 32)
    q.shape(bar(246, 71, 260, 80), "red", BRASS)
    q.round(bar(246, 71, 260, 80))
    q.shape([(66, 80), (292, 79), (292, 94), (66, 95)], "red")
    q.ink([(68, 88), (290, 87)], .7)
    q.hatch(bar(68, 88, 290, 94), gap=2.8, length=5)
    q.shape(bar(270, 77, 294, 96), "red", STEEL)
    for y in (81, 92):
        q.bolt(282, y, 1.8)
    # The thumb of somebody who did not count.
    q.dim(q.mask([(253 + 9 * np.cos(a), 87 + 4.4 * np.sin(a)) for a in np.linspace(0, 6.28, 18)]), .3)
    for r in (7, 5, 3):
        ring = [(253 + r * np.cos(a), 87 + r * .5 * np.sin(a)) for a in np.linspace(0, 6.28, 18)]
        q.ink(ring, .9, (92, 34, 62), .05)
    q.disc(68, 87, 9, "red", STEEL)
    q.disc(68, 87, 3.4, "red", (100, 94, 82), 1, .8)
    return q.done()


def till():
    q = Easel(BOXES["trap-till"], 41)
    # The flag that comes up with every sale, or none.
    q.shape(bar(62, 8, 66, 24), "red", STEEL, 1, .8)
    q.shape(bar(44, 4, 84, 17), "red", CREAM, 1.08)
    q.ink([(50, 10.5), (78, 10.5)], 1.6, (142, 44, 34))
    body = [(20, 114), (20, 40), (26, 28), (38, 22), (88, 22), (100, 28), (108, 44), (120, 64), (138, 82), (160, 92), (168, 100), (168, 114)]
    for i, (x, y) in enumerate(((112, 42), (120, 55), (131, 67), (144, 77), (157, 84))):
        q.ink([(x, y + 6), (x + 7, y - 5)], 2.4)
        q.disc(x + 8, y - 7, 5, "red", CREAM if i % 2 else (206, 176, 120))
    q.shape(body, "red", BRONZE)
    q.hatch([(20, 84), (120, 64), (168, 100), (168, 114), (20, 114)], gap=2.6, length=9)
    inner = [(30, 106), (30, 44), (36, 34), (84, 34), (94, 44), (106, 68), (126, 88), (148, 100), (148, 106)]
    q.ink([*inner, inner[0]], .9)
    q.ink([(x + 1.6, y + 1.6) for x, y in inner[1:5]], .7, (214, 168, 104))
    q.shape(bar(12, 112, 176, 158), "red", BRONZE, .92)
    q.shape(bar(10, 108, 178, 116), "red", BRONZE, 1.16)
    q.shape(bar(10, 152, 180, 160), "red", BRONZE, .8)
    q.shape(bar(22, 123, 150, 146), "red", BRONZE, .8, .8)
    q.hatch(bar(100, 118, 175, 150), gap=2.8, length=8)
    # What it runs into: the mouth the drawer goes home to.
    q.shape(bar(164, 118, 177, 150), "red", (40, 26, 18), 1, .9, rim=False)
    # The crank, on this side.
    q.disc(62, 78, 13, "red", BRASS)
    q.disc(62, 78, 5, "red", BRONZE, .8, .8)
    q.ink([(62, 78), (62, 104)], 6.4); q.ink([(62, 78), (62, 104)], 3.6, (196, 158, 96))
    q.shape(bar(55, 100, 69, 112), "wood", (92, 58, 38))
    return q.done()


def till_drawer():
    q = Easel(BOXES["trap-till-drawer"], 42)
    q.shape(bar(68, 122, 278, 148), "wood", None, .78)
    q.hatch(bar(70, 134, 276, 147), gap=2.8, length=8)
    q.shape(bar(66, 118, 278, 124), "wood", None, 1.08)
    q.shape(bar(274, 110, 288, 152), "red", BRONZE, 1.05)
    q.round(bar(274, 110, 288, 152), strength=.3)
    q.disc(291, 131, 5.4, "red", BRASS)
    return q.done()


def bunk():
    q = Easel(BOXES["trap-bunk"], 51)
    q.shape([(72, 70), (78, 65), (280, 65), (287, 70), (290, 90), (68, 90)], "green", (164, 146, 120))
    for x in range(82, 286, 13):
        q.ink([(x, 66), (x + (x - 178) * .02, 89)], 1.1, (104, 84, 68), .1)
    q.hatch(bar(70, 80, 288, 90), gap=3, length=6)
    q.shape(bar(64, 90, 292, 101), "red", (118, 116, 106))
    q.hatch(bar(66, 95, 290, 101), gap=2.8, length=5)
    for x in range(84, 286, 28):
        q.bolt(x, 95.5, 1.9)
    fold = [(86, 62), (160, 62), (164, 74), (160, 92), (164, 108), (152, 113), (140, 106), (128, 114), (114, 107), (100, 113), (88, 106), (84, 84)]
    q.shape(fold, "green", (134, 96, 64))
    for points in ([(100, 64), (98, 88), (102, 110)], [(118, 64), (122, 86), (115, 105)], [(140, 64), (136, 86), (141, 104)], [(152, 66), (155, 90), (152, 110)]):
        q.ink(points, .9)
    q.hatch(bar(140, 64, 162, 108), gap=2.6, length=7)
    q.ink([(280, 90), (284, 82), (290, 86), (288, 94)], 2)
    return q.done()


def bunk_wall():
    q = Easel(BOXES["trap-bunk-wall"], 52)
    q.shape([(-6, -6), (60, -6), (62, 50), (59, 108), (61, 174), (-6, 174)], "green", (112, 92, 74), .92)
    q.shape([(-6, 116), (60, 116), (61, 174), (-6, 174)], "green", (82, 88, 72), .86, .8)
    q.hatch([(34, -6), (60, -6), (61, 174), (34, 174)], gap=2.8, length=10)
    for points in ([(8, -6), (14, 18), (9, 30), (18, 46)], [(44, 62), (38, 76), (42, 90)], [(12, 130), (20, 142), (16, 156)]):
        q.ink(points, .8, (52, 38, 28))
    # Days counted off by whoever was in here.
    for i, x in enumerate((16, 20, 24, 28)):
        q.ink([(x, 64), (x + (i % 2), 78)], 1.1, (196, 176, 140))
    q.ink([(13, 76), (32, 66)], 1.1, (196, 176, 140))
    q.shape([(48, 82), (62, 82), (62, 108), (48, 108)], "red", (118, 116, 106))
    for y in (87, 103):
        q.bolt(54, y, 2)
    q.disc(66, 95, 5, "red", STEEL)
    return q.done()


# ── Hugo's right hand, from the sheet where he picks up his joint: open, then closed on something.
def hand(phase):
    """The tip of the closing fingers comes to a fixed place: see `HAND` in reach-board.ts."""
    left, tip, above = {
        "open": (110, (209, 391), [(110, 446), (149, 446), (160, 440), (176, 446), (190, 430), (200, 396), (206, 387), (216, 384), (232, 385), (246, 393), (262, 402), (290, 420), (530, 420)]),
        "shut": (622, (691, 397), [(622, 440), (664, 424), (669, 406), (675, 399), (685, 396), (692, 397), (697, 394), (708, 388), (725, 384), (742, 387), (760, 396), (780, 414), (1030, 420)]),
    }[phase]
    sheet = np.asarray(Image.open(ROOT / "art/raw/hands_desk_joint_grasp.png").convert("RGB"))
    picture = sheet[300:900, left:left + 400].copy()
    r, g, b = (picture[..., i].astype(np.float32) for i in range(3))
    key = np.minimum(r, b) - g
    alpha = 1 - np.clip((key - 40) / 110, 0, 1)
    rim = cv2.dilate((alpha < 1).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    spill = np.where(rim, np.maximum(key, 0), 0)
    # Everything above the fingers is the joint.
    gone = np.zeros(alpha.shape, np.uint8)
    cv2.fillPoly(gone, [np.array([(0, 0), *((x - left, y - 300) for x, y in above), (400, 0)], np.int32)], 1)
    alpha = np.where(gone > 0, 0, alpha)
    rgba = np.dstack([r - spill, g, b - spill, alpha * 255]).clip(0, 255).astype(np.uint8)
    # Leaning in from the lower right, brought to the board's size around the fingertips.
    scale, size = DENSITY / 2.95, (round(224 * DENSITY), round(158 * DENSITY))
    turn = cv2.getRotationMatrix2D((tip[0] - left, tip[1] - 300), 37, scale)
    turn[:, 2] += np.array([14 * DENSITY, 30 * DENSITY]) - (tip[0] - left, tip[1] - 300)
    premultiplied = rgba.astype(np.float32) * np.dstack([rgba[..., 3:] / 255] * 3 + [np.ones_like(rgba[..., 3:])])
    out = cv2.warpAffine(premultiplied, turn, size, flags=cv2.INTER_AREA)
    solid = np.maximum(out[..., 3:] / 255, 1e-3)
    return np.dstack([out[..., :3] / solid, out[..., 3:]]).clip(0, 255).astype(np.uint8)


TRAPS = {
    "trap-stamp": stamp, "trap-stamp-head": stamp_head, "trap-vice": vice, "trap-vice-jaw": vice_jaw, "trap-bin": bin_front, "trap-bin-lid": bin_lid,
    "trap-till": till, "trap-till-drawer": till_drawer, "trap-bunk": bunk, "trap-bunk-wall": bunk_wall, "hand-open": lambda: hand("open"), "hand-shut": lambda: hand("shut"),
}
