"""The padlocks of the searches: the ring ones Hugo feels open (src/scenes/ring-board.ts), and the key ones seen
through the window a shopkeeper cuts in their side (src/scenes/pin-board.ts).

Drawn where they stand on the board, in its coordinates; the board draws what turns or slides over them.
"""

import numpy as np

from search_paint import Easel, bar

STEEL, DARK_STEEL, BRASS, PALE_BRASS = (150, 146, 130), (112, 110, 100), (186, 138, 66), (206, 164, 92)
RUST, NICKEL, ANTITHEFT, CUT_FACE = (142, 88, 52), (176, 174, 160), (58, 62, 60), (150, 52, 40)
POST_YELLOW = (198, 152, 54)

RING_BOX, RING_SHACKLE_BOX, RING_PART_BOX = (4, 68, 318, 100), (28, 22, 262, 112), (0, 0, 80, 72)
PIN_BOX, PIN_SHACKLE_BOX, PIN_KEY_BOX, PIN_DRIVER_BOX = (72, 2, 268, 164), (4, 24, 90, 120), (0, 0, 18, 64), (0, 0, 18, 26)
# The rings' windows, the line their digit is read on, and the edge the pins' cuts are brought to.
WINDOWS, MARK_Y, EDGE_Y = (47, 131, 215), 120, 84


def rounded(x0, y0, x1, y1, r):
    corners = ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180))
    return [(x + r * np.cos(np.radians(start + turn)), y + r * np.sin(np.radians(start + turn))) for x, y, start in corners for turn in (0, 22, 45, 68, 90)]


def bow(x0, x1, top, foot, thick, r, short=None):
    """A shackle standing on its two legs, the right one shorter if told so."""
    short = foot if short is None else short
    def side(inset):
        q = r - inset
        left = [(x0 + inset + q - q * np.cos(a), top + inset + q - q * np.sin(a)) for a in np.linspace(0, np.pi / 2, 8)]
        right = [(x1 - inset - q + q * np.sin(a), top + inset + q - q * np.cos(a)) for a in np.linspace(0, np.pi / 2, 8)]
        return [(x0 + inset, foot), *left, *right, (x1 - inset, short)]
    return [*side(0), *side(thick)[::-1]]


def swallow(q, x, y, size):
    """The rider's bird, scratched with the point of something."""
    lines = (
        [(-1, -.5), (-.45, -.42), (0, .02), (.36, -.5), (.98, -.86)], [(-.98, -.42), (-.42, -.2), (-.1, .2), (.22, .52), (.72, .98)],
        [(.98, -.82), (.46, -.32), (.28, .08), (.44, .4), (.72, .98)], [(-.1, .2), (.02, .5), (-.12, .94)], [(-.14, .92), (.14, .56), (.22, .52)], [(0, .02), (.28, .08)],
    )
    for points in lines:
        at = [(x + px * size, y + py * size) for px, py in points]
        q.ink([(px + .5, py + .6) for px, py in at], .6, (236, 206, 140), .05)
        q.ink(at, .95, (58, 36, 18), .08)


def cockade(q, x, y, r):
    for size, tint in ((1, (142, 44, 38)), (.68, (222, 212, 188)), (.36, (52, 66, 96))):
        q.disc(x, y, r * size, "red", tint, 1.05, .7)


def ring_lock(tint, seed, emblem=None, light=1.0):
    q = Easel(RING_BOX, seed)
    body = rounded(6, 72, 318, 166, 12)
    q.shape(body, "red", tint, light)
    q.hatch([(8, 146), (316, 146), (312, 164), (12, 164)], gap=2.8, length=7)
    q.hatch([(299, 78), (316, 78), (316, 160), (299, 160)], gap=2.5, length=8)
    # Struck around the edge, the way cheap ones are.
    q.ink(rounded(10, 76, 314, 162, 9) + rounded(10, 76, 314, 162, 9)[:1], .6)
    for i, x in enumerate(WINDOWS):
        q.shape(bar(x - 2, 82, x + 82, 158), "red", (34, 26, 20), .8, .8, rim=False)
    # The mark: a brass point on either side, on the line the digits are read on.
    for x, way in ((44, 1), (298, -1)):
        q.shape([(x, MARK_Y), (x - 11 * way, MARK_Y - 6), (x - 11 * way, MARK_Y + 6)], "red", PALE_BRASS, 1.15, .8)
    if emblem == "swallow":
        swallow(q, 21, 98, 10.5)
    elif emblem == "cockade":
        cockade(q, 21, 97, 9)
    else:
        q.bolt(21, 92, 3)
    for x, y in ((21, 148), (307, 88), (307, 152)):
        q.bolt(x, y, 2.6)
    return q


def rusted(q):
    """Runs of rust under every rivet and along the foot."""
    for x, y, width, height in ((14, 96, 14, 46), (300, 92, 12, 52), (60, 158, 60, 8), (170, 158, 90, 8), (120, 72, 40, 9)):
        spots = q.mask([(x + width * (.5 + .5 * np.cos(a)) + q.rng.normal(0, 1.2), y + height * (.5 + .5 * np.sin(a)) + q.rng.normal(0, 1.2)) for a in np.linspace(0, 6.28, 15)])
        grain = q.rng.random((q.h // 6 + 1, q.w // 6 + 1)).repeat(6, 0).repeat(6, 1)[:q.h, :q.w]
        q.lay((118, 58, 26), spots * (grain > .42) * .5)
    return q


def ring_shackle():
    q = Easel(RING_SHACKLE_BOX, 62)
    # Its long leg stays in the body when it opens, and the rest swings round on it.
    u = bow(34, 284, 28, 132, 13, 30, short=88)
    q.shape(u, "red", STEEL, 1.02)
    q.hatch([(40, 33), (280, 33), (280, 41), (44, 41)], gap=2.7, length=5)
    q.hatch(bar(40, 58, 47, 110), gap=2.4, length=5)
    # What comes out of the body as it rises: twelve strokes, one in four filled with brass (`RISE` in ring-board.ts).
    for k in range(1, 13):
        y = 60 + 2 * k
        if k % 4:
            q.ink([(277, y), (283, y)], .6, wobble=.02)
        else:
            q.ink([(272, y), (283.6, y)], 1.7, (66, 38, 14), .02)
            q.ink([(272.6, y), (283, y)], .9, (232, 186, 96), .02)
    return q.done()


def ring_part():
    """One ring seen from the front, without its digits or its milling: the board draws those, and rolls them."""
    q = Easel(RING_PART_BOX, 63)
    q.shape(bar(0, 0, 80, 72), "red", BRASS, 1.04, .9, rim=False)
    q.shape(bar(9, 0, 71, 72), "red", PALE_BRASS, 1.06, .7, rim=False)
    q.round(bar(0, 0, 80, 72), "y", .78, .44)
    q.dim(q.mask(bar(0, 0, 80, 7)), .42)
    q.dim(q.mask(bar(0, 65, 80, 72)), .5)
    return q.done()


def pin_lock(tint, seed, light=1.0):
    q = Easel(PIN_BOX, seed)
    body = rounded(74, 4, 336, 164, 14)
    q.shape(body, "red", tint, light)
    q.hatch([(76, 142), (96, 142), (96, 162), (80, 162)], gap=2.6, length=7)
    q.hatch(bar(77, 20, 94, 150), gap=2.6, length=9)
    # The window: the shell painted red where it was sawn through, as display locks are.
    q.shape(bar(98, 11, 338, EDGE_Y), "red", CUT_FACE, 1, 1, rim=False)
    q.hatch(bar(99, 12, 337, EDGE_Y - 1), angle=45, gap=5.5, length=15, weight=.38, density=.95)
    # The barrel: a band of brass, then the way in for the key.
    q.shape(bar(98, EDGE_Y, 338, 105), "red", PALE_BRASS, 1.04, 1)
    q.shape(bar(106, 104, 338, 157), "red", (32, 24, 20), .72, .9, rim=False)
    q.shape(bar(98, 104, 108, 160), "red", PALE_BRASS, .92, .9)
    q.shape(bar(98, 156, 338, 162), "red", PALE_BRASS, .86, .9)
    q.dim(q.mask(bar(107, 104, 338, 111)), .5)
    for x, y in ((86, 18), (86, 150)):
        q.bolt(x, y, 3)
    return q.done()


def pin_shackle():
    q = Easel(PIN_SHACKLE_BOX, 72)
    u = [(y, x) for x, y in bow(38, 130, 10, 92, 14, 40)]
    q.shape(u, "red", STEEL, 1.02)
    q.hatch([(12, 104), (92, 114), (92, 130), (40, 130), (18, 118)], gap=2.6, length=7)
    return q.done()


def pin_key():
    """The longest of the brass pins, its tip down: the board cuts each one off at its own length."""
    q = Easel(PIN_KEY_BOX, 75)
    body = [(1, 0), (17, 0), (17, 53), (11.5, 63), (6.5, 63), (1, 53)]
    q.shape(body, "red", PALE_BRASS, 1.08)
    q.round(body, "x", .8, .36)
    q.ink([(1.5, 53), (16.5, 53)], .6, wobble=.03)
    return q.done()


def pin_driver():
    q = Easel(PIN_DRIVER_BOX, 76)
    body = bar(1, 1, 17, 25)
    q.shape(body, "red", STEEL, 1.16)
    q.round(body, "x", .8, .36)
    for y in (8, 18):
        q.ink([(1.5, y), (16.5, y)], .6, wobble=.03)
    return q.done()


LOCKS = {
    "ring-lock-rust": lambda: rusted(ring_lock(RUST, 61, light=.96)).done(),
    "ring-lock-brass": lambda: ring_lock(BRASS, 64, "swallow").done(),
    "ring-lock-dark": lambda: ring_lock(ANTITHEFT, 65, light=1.1).done(),
    "ring-lock-nickel": lambda: ring_lock(NICKEL, 66, "cockade").done(),
    "ring-shackle": ring_shackle, "ring-part": ring_part,
    "pin-lock-steel": lambda: pin_lock(DARK_STEEL, 71), "pin-lock-brass": lambda: pin_lock(BRASS, 73), "pin-lock-yellow": lambda: pin_lock(POST_YELLOW, 74),
    "pin-shackle": pin_shackle, "pin-key": pin_key, "pin-driver": pin_driver,
}
