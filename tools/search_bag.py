"""Hugo's bag, for tools/search-props.py: its back and its front apart, so that what is taken goes down between them."""

import numpy as np
from PIL import Image, ImageDraw

from search_paint import Easel, bar

BAG_BOX = (0, 0, 104, 152)
CLOTH, LINING, LEATHER = (134, 138, 94), (92, 88, 60), (128, 78, 44)


def curve(points, steps=9):
    """A smooth line through these points."""
    p = np.array([points[0], *points, points[-1]], float)
    t = np.linspace(0, 1, steps, endpoint=False)[:, None]
    parts = [((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3) / 2
             for a, b, c, d in zip(p, p[1:], p[2:], p[3:])]
    return [tuple(q) for q in np.vstack([*parts, p[-1:]])]


def strap(q, points, width, light=1.0):
    """A leather strap along that line, stitched down both sides."""
    line = np.array(curve(points))
    way = np.gradient(line, axis=0)
    side = np.stack([-way[:, 1], way[:, 0]], 1) / np.linalg.norm(way, axis=1, keepdims=True) * width / 2
    q.shape([*map(tuple, line + side), *map(tuple, (line - side)[::-1])], "red", LEATHER, light, .9)
    for off in (.55, -.55):
        for a, b in zip((line + side * off)[::2], (line + side * off)[1::2]):
            q.ink([tuple(a), tuple(b)], .5, (226, 190, 132), .02)


RIM = [(6, 45), (22, 53), (52, 58), (82, 53), (98, 45)]


def bag_back():
    q = Easel(BAG_BOX, 81)
    strap(q, [(32, 42), (32, 20), (40, 7), (52, 4), (64, 7), (72, 20), (72, 42)], 6.5, .86)
    mouth = [*curve([(6, 45), (22, 37), (52, 33), (82, 37), (98, 45)]), *curve(RIM[::-1])]
    q.shape(mouth, "jute", LINING, .74, 1.1, rim=False)
    q.dim(q.mask([*curve([(10, 47), (24, 41), (52, 38), (80, 41), (94, 47)]), *curve(RIM[::-1])]), .66)
    return q.done()


def bag_front():
    q = Easel(BAG_BOX, 82)
    body = [*curve(RIM), (96, 84), (93, 138), (88, 147), (16, 147), (11, 138), (8, 84)]
    q.shape(body, "jute", CLOTH, 1.04, 1.2)
    q.round(body, "x", .46, .4)
    q.hatch([(9, 60), (20, 62), (23, 146), (15, 146), (11, 138)], gap=2.6, length=9)
    q.hatch([(84, 60), (96, 56), (93, 138), (88, 146), (80, 146)], gap=2.2, length=9)
    # The hem, then the leather foot it stands on.
    for a, b in zip(curve([(x, y + 6) for x, y in RIM])[::2], curve([(x, y + 6) for x, y in RIM])[1::2]):
        q.ink([a, b], .8, (228, 214, 164), .03)
    q.shape([(9.6, 122), (94.2, 122), (93, 138), (88, 147), (16, 147), (11, 138)], "red", LEATHER, 1.0, 1)
    q.ink([(12, 126), (92, 126)], .6, (226, 190, 132), .1)
    # A flat pocket, buckled.
    q.shape([(30, 84), (74, 84), (73, 116), (31, 116)], "jute", CLOTH, .96, .9)
    q.shape([(28, 80), (76, 80), (75, 95), (52, 101), (29, 95)], "jute", CLOTH, 1.12, .9)
    q.shape(bar(48.5, 90, 55.5, 108), "red", LEATHER, 1.05, .8)
    q.shape(bar(47, 98, 57, 105), "red", (196, 158, 84), 1.1, .8)
    strap(q, [(30, 55), (31, 66), (39, 75), (52, 78), (65, 75), (73, 66), (74, 55)], 6.5, 1.04)
    return q.done()


BAG = {"bag-back": bag_back, "bag-front": bag_front}


def whole_bag():
    return np.asarray(Image.alpha_composite(Image.fromarray(bag_back()), Image.fromarray(bag_front())))


def layer_of(name, bag):
    """One of the two layers of a bag painted whole: its picture is cut along the near edge of the mouth."""
    h, w = bag.shape[:2]
    k = w / (BAG_BOX[2] - BAG_BOX[0])
    near = Image.new("L", (w * 4, h * 4))
    ImageDraw.Draw(near).polygon([(0, RIM[0][1] * k * 4), *((x * k * 4, y * k * 4) for x, y in curve(RIM)), (w * 4, RIM[-1][1] * k * 4), (w * 4, h * 4), (0, h * 4)], fill=255)
    share = np.asarray(near.resize((w, h), Image.LANCZOS)) / 255
    layer = bag.copy()
    layer[..., 3] = bag[..., 3] * (share if name == "bag-front" else 1 - share)
    return layer
