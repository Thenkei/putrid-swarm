"""Bake the howl of the sixth night: the father of the pack throws his head back, the mother and the cub look up.

    python tools/pack-howl.py [--look DIR]    # public/assets/sprites/epic_wolf_howl.webp and src/render/pack-howl.json

No wolf of the game was painted howling, and none is painted here: the standing father and the sniffing mother of
epic_pack_art.webp and the standing cub of epic_cub_moves.webp are bent where a neck bends. A head cut out and turned
looks like a sticker, so nothing is cut at the neck. Every point of the painting turns by a share that grows along the
neck, from nothing at the shoulders to all of it at the skull: the nape folds and the throat draws out, in the strokes
that were painted there. What does not bend is a layer of its own, carried whole: the ears that are laid back, the locks
of the chest, hung again one over the other where the throat has grown longer, and the lower jaw, which leaves the upper
one along the painted line of the lips. Only the inside of the mouths, the closed lids and the ink of the open lips are
drawn. The white breath is the one painted between the noses in src/render/epic-moon-reunion.webp.

The shoulders, the belt and the legs stay where they were, so a cel stops a little below the last point that moves: the
game draws the rest of the figure from its painting (src/render/pack-howl.ts), and nothing shows at the join.
"""
import argparse
import sys

import cv2
import numpy as np
from PIL import Image

from cutouts import SPRITES, Sheet, look, published
from retouch import ROOT

LAYOUT = ROOT / "src/render/pack-howl.json"
NIGHT = (.14, .19, .26)


def ramp(start, end, value):
    t = np.clip((value - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def even(start, end, value):
    """A ramp with hardly any slope of its own in the middle, for a neck that has little room to fold in."""
    return .7 * np.clip((value - start) / (end - start), 0, 1) + .3 * ramp(start, end, value)


def turn(x, y, pivot, degrees):
    """Clockwise on the screen, in degrees."""
    a = np.radians(degrees)
    c, s, dx, dy = np.cos(a), np.sin(a), x - pivot[0], y - pivot[1]
    return pivot[0] + c * dx - s * dy, pivot[1] + s * dx + c * dy


def angle(x, y, centre):
    """Of a point seen from `centre`, from straight up, in degrees: what the folds of a neck are counted in."""
    return np.degrees(np.arctan2(x - centre[0], centre[1] - y))


def over(under, top):
    return under * (1 - top[..., 3:]) + top


def paint(colour, mask):
    return np.dstack([mask * c / 255 for c in colour] + [mask]).astype(np.float32)


def resized(picture, width, height):
    return np.dstack([np.asarray(Image.fromarray(np.ascontiguousarray(picture[..., c])).resize((width, height), Image.LANCZOS))
                      for c in range(picture.shape[2])])


def painted(name):
    """A sprite with its colours multiplied by its alpha, from 0 to 1."""
    picture = np.asarray(Image.open(SPRITES / f"{name}.webp").convert("RGBA")).astype(np.float32) / 255
    return np.dstack([picture[..., :3] * picture[..., 3:], picture[..., 3]])


class Figure:
    """One painted figure, `fine` times as fine as its sheet, in a `window` (left, top, right, bottom) of its own cel
    that leaves room for a head that rises. Points are in the pixels of that cel.

    `skull` and `neck` are the two places its neck turns about; `folds` gives the share of each turn to every point.
    """

    def __init__(self, sheet, corner, size, window, fine, skull, neck, folds):
        self.left, self.top, right, bottom = window
        self.fine, self.width, self.height = fine, right - self.left, bottom - self.top
        room = np.zeros((self.height, self.width, 4), np.float32)
        x0, y0, x1, y1 = max(0, self.left), max(0, self.top), min(size[0], right), min(size[1], bottom)
        room[y0 - self.top:y1 - self.top, x0 - self.left:x1 - self.left] = sheet[corner[1] + y0:corner[1] + y1, corner[0] + x0:corner[0] + x1]
        self.shape = self.height * fine, self.width * fine
        self.art = resized(room, self.shape[1], self.shape[0]).clip(0, 1)
        self.art[..., :3] = np.minimum(self.art[..., :3], self.art[..., 3:])
        self.row, self.column = np.mgrid[0:self.shape[0], 0:self.shape[1]].astype(np.float32)
        self.x, self.y = (self.column + .5) / fine - .5 + self.left, (self.row + .5) / fine - .5 + self.top
        self.skull, self.neck = skull, neck
        self.by_neck, self.by_skull = folds(self.x, self.y)

    def pixel(self, point):
        return (point[0] - self.left + .5) * self.fine - .5, (point[1] - self.top + .5) * self.fine - .5

    def read(self, field, point):
        column, row = (int(round(v)) for v in self.pixel(point))
        return float(field[row, column])

    def mask(self, outline, soft=.4):
        shape = np.zeros(self.shape, np.uint8)
        corners = np.round(np.array([self.pixel(p) for p in outline]) * 16).astype(np.int32)
        cv2.fillPoly(shape, [corners], 255, cv2.LINE_AA, shift=4)
        shape = shape.astype(np.float32) / 255
        return cv2.GaussianBlur(shape, (0, 0), soft * self.fine) if soft else shape

    def brushed(self, line, width, soft=.16):
        """One stroke through the points of `line`, thin at both ends."""
        stops, steps = np.array([self.pixel(p) for p in line]), np.linspace(0, len(line) - 1, 33)
        path = np.round(np.stack([np.interp(steps, np.arange(len(line)), stops[:, i]) for i in (0, 1)], 1) * 16).astype(int)
        stroke = np.zeros(self.shape, np.uint8)
        for i in range(32):
            press = width * self.fine * max(.2, np.sin(np.pi * (i + .5) / 32) ** .8)
            cv2.line(stroke, tuple(path[i].tolist()), tuple(path[i + 1].tolist()), 255, max(1, int(round(press))), cv2.LINE_AA, 4)
        return cv2.GaussianBlur(stroke.astype(np.float32) / 255, (0, 0), soft * self.fine)

    def shifted(self, picture, dx, dy):
        matrix = np.float32([[1, 0, dx * self.fine], [0, 1, dy * self.fine]])
        return cv2.warpAffine(picture, matrix, self.shape[::-1], flags=cv2.INTER_CUBIC).clip(0, 1)

    def sent(self, picture, x, y, side=None):
        """The picture once each of its points has gone to (`x`, `y`). Where a point comes from is not known, only
        where it goes, so the way back is sown from every point and the gaps between the seeds are smoothed over."""
        here = cv2.dilate((picture[..., 3] > .003).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
        if side is not None:
            here &= side
        column, row = self.pixel((x[here], y[here]))
        left, top = np.floor(column).astype(np.int64), np.floor(row).astype(np.int64)
        sown = np.zeros((3, self.shape[0] * self.shape[1]))
        for dx in (0, 1):
            for dy in (0, 1):
                c, r = left + dx, top + dy
                held = (c >= 0) & (c < self.shape[1]) & (r >= 0) & (r < self.shape[0])
                share = ((1 - np.abs(column - c)) * (1 - np.abs(row - r)))[held].astype(np.float64)
                spot = (r * self.shape[1] + c)[held]
                for i, value in enumerate((1, self.column[here][held], self.row[here][held])):
                    sown[i] += np.bincount(spot, share * value, sown.shape[1])
        weight, from_x, from_y = (field.reshape(self.shape).astype(np.float32) for field in sown)
        near_weight, near_x, near_y = (cv2.GaussianBlur(field, (0, 0), 1.3) for field in (weight, from_x, from_y))
        thin = weight < .2
        back = [np.where(thin, near / np.maximum(near_weight, 1e-6), own / np.maximum(weight, 1e-6)) for near, own in ((near_x, from_x), (near_y, from_y))]
        for field in back:
            field[near_weight < 1e-3] = -99
        return cv2.remap(picture, *back, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=0).clip(0, 1)

    def trunk(self, x, y, pose):
        """What the body itself does under the neck. Most of them only bend their neck."""
        return x, y

    def bent(self, x, y, by_neck, by_skull, pose):
        x, y = turn(x, y, self.skull, by_skull * pose["head"])
        return self.trunk(*turn(x, y, self.neck, by_neck * pose["neck"]), pose)

    def coarse(self, picture):
        """Back at the grain of the painting: (left, top, paint, cover) as a sheet takes them."""
        small = resized(picture, self.width, self.height).clip(0, 1)
        # The sheets have a haze round their figures that nobody sees, and that would be paid for in every cel.
        cover = np.where(small[..., 3:] < .03, 0, small[..., 3:])
        return (small[..., 2::-1] / np.maximum(cover, 1 / 255)).clip(0, 1) * 255, cover


class Jaw:
    """A mouth that opens: where the jaw hangs, the painted line of the lips seen from above (`upper`) and from below
    (`lower`), both from the corner to the front, how far back the jaw pulls the cheek and how far down the throat."""

    def __init__(self, figure, hinge, upper, lower, front, fade, pull, drop, ink):
        self.figure, self.hinge, self.upper, self.lower, self.front = figure, hinge, upper, lower, front
        self.fade, self.ink = fade, ink
        corner = upper[0][0], (upper[0][1] + lower[0][1]) / 2
        # Round the corner the share runs from none above it to all below it, so the cheek stretches and never tears.
        dx, dy = figure.x - corner[0], figure.y - corner[1]
        behind = np.degrees(np.arctan2(dy * np.cos(np.radians(170)) - dx * np.sin(np.radians(170)), dx * np.cos(np.radians(170)) + dy * np.sin(np.radians(170))))
        below = .5 + (ramp(-75, 75, -behind) - .5) * ramp(0, fade, np.hypot(dx, dy))
        self.share = below * ramp(*pull, figure.x) * (1 - ramp(*drop, figure.y))

    def moved(self, pose):
        return turn(self.figure.x, self.figure.y, self.hinge, self.share * pose["jaw"])

    def at(self, point, low, pose):
        """Where a point of the lips goes; `low` says on which of the two it is."""
        figure = self.figure
        near_corner = point[0] < self.upper[0][0] + self.fade
        share = figure.read(self.share, (point[0], point[1] + (.5 if low else -.5))) if near_corner else float(low)
        x, y = turn(*(np.float32(v) for v in point), self.hinge, share * pose["jaw"])
        x, y = figure.bent(x, y, figure.read(figure.by_neck, point), figure.read(figure.by_skull, point), pose)
        return float(x), float(y)

    def opened(self, art, pose, inside):
        """The figure with its jaw down: what is `inside` the mouth, then the two parts of the head over it."""
        figure, far = self.figure, self.figure.left + self.figure.width
        deep = figure.top + figure.height
        x, y = figure.bent(*self.moved(pose), figure.by_neck, figure.by_skull, pose)
        corner = self.upper[0]
        over_lip, under_lip = self.front
        cut = figure.mask(self.upper + [over_lip, (far, over_lip[1] - 5), (far, deep), corner], 0) * ramp(corner[0] - .8, corner[0] + 1.2, figure.x)
        low = figure.mask(self.lower + [under_lip, (far, under_lip[1]), (far, deep), corner], 0) * ramp(corner[0] - self.fade * 1.3, corner[0], figure.x)
        out = over(inside, figure.sent(art * (1 - cut)[..., None], x, y, cut < .98))
        out = over(out, figure.sent(art * low[..., None], x, y, low > 0))
        for lip, side in ((self.upper, False), (self.lower, True)):
            out = self.inked(out, [self.at((px, py + (.2 if side else -.2)), side, pose) for px, py in lip])
        return out

    def inked(self, picture, line):
        width, colour, strength = self.ink
        wet = (self.figure.brushed(line, width) * strength)[..., None]
        return np.dstack([picture[..., :3] * (1 - wet) + np.array(colour) / 255 * wet * picture[..., 3:], picture[..., 3]])

    def hollow(self, pose):
        """The opening between the lips: its front edge is set back, as the far lip is."""
        above = [self.at((x, y - .5), False, pose) for x, y in self.upper]
        below = [self.at((x, y + .5), True, pose) for x, y in self.lower]
        first, last, middle = np.array(above[-1]), np.array(below[-1]), len(above) // 2 - 1
        back = (np.array(above[middle]) + np.array(below[middle])) / 2
        edge = [tuple((1 - t) ** 2 * first + 2 * t * (1 - t) * back + t * t * last) for t in np.linspace(0, 1, 16)[1:-1]]
        return self.figure.mask(above + edge + below[::-1], .2), np.array(self.at(self.upper[0], False, pose)), (first + last) / 2


def laid_back(figure, art, outline, root, degrees, thinner, pose, loose=None):
    """An ear turned about its `root` and a little narrower, as one laid back is. A `loose` ear has no edge at its foot:
    it bends there, between two places along its own length, and its fur runs on into the fur of the head."""
    along = (figure.x - root[0]) * .34 - (figure.y - root[1]) * .94
    across = (figure.x - root[0]) * .94 + (figure.y - root[1]) * .34
    across = across * (1 - thinner * min(1, abs(degrees) / 50) * ramp(-2, 10, along))
    x, y = root[0] + along * .34 + across * .94, root[1] - along * .94 + across * .34
    x, y = turn(x, y, root, degrees * (ramp(*loose, along) if loose else 1))
    shape = figure.mask(outline, .5)
    if loose:
        shape = shape * ramp(loose[0] - 5, loose[0] + 1, along)
    return figure.sent(art * shape[..., None], *figure.bent(x, y, 1, 1, pose))


def lids(figure, art, ball, fur, rim, shade=.9):
    """The fur beside the eye drawn over the `ball`, and the lashes, one dark line along `rim` (its height at each x)."""
    out = over(art, figure.shifted(art, *fur) * figure.mask(ball, .5)[..., None])
    middle, height, half = rim
    line = np.clip(1.25 - np.abs(figure.y - height(figure.x - middle)) / .85, 0, 1) * np.clip(2.2 - np.abs(figure.x - middle) / half, 0, 1)
    out[..., :3] *= (1 - shade * line)[..., None]
    return out


# ---------------------------------------------------------------- the father: pixels of the first cel of epic_pack_art

class Father(Figure):
    """He howls from the belt up: his chest fills, his shoulders rise, his back leans away from the moon."""

    BELT = 185, 218
    NEAR_EAR = [(200, 41), (203, 33), (213, 18), (222, 5), (226, 5), (228.5, 12), (229.5, 28), (230, 34), (225, 42), (216, 48), (207, 48)]
    FAR_EAR = [(228, 30), (236, 21), (246, 10), (250, 12), (248, 24), (246, 33), (238, 32)]
    UNDER_NEAR_EAR = [(199.5, 39), (203, 32), (212, 17), (222, 3), (228, 3), (230, 12), (231, 32), (224, 35), (216, 38), (207, 41)]
    EYE = [(238.6, 50.5), (241, 46.6), (245, 44.6), (249, 45.4), (251.6, 49.5), (251.4, 53.6), (247.5, 55.6), (243, 55.2), (240, 53.4)]
    # The locks of his chest, each with its root: the four the moon lights, two bright ones inside them, two of plain fur.
    LOCKS = {
        "collar": ([(245.3, 92.5), (249.2, 92), (252, 98), (254.5, 104.5), (258, 114), (252, 110.5), (247.4, 106), (245, 99)], (247, 95)),
        "breast": ([(243.5, 108.5), (248, 107.5), (252, 113.5), (256, 120), (261.5, 127.5), (263.5, 132.5), (257, 129.8), (251, 126), (246.8, 118.5)], (246, 110)),
        "side": ([(248, 126.5), (252, 126), (258, 131.5), (263, 141), (265.5, 151), (265, 161), (261, 153), (256, 145.5), (252, 139.5), (249, 133)], (250, 129)),
        "low": ([(249.5, 139), (254.5, 143), (258, 152), (258, 163), (255, 172.5), (252.6, 167), (251, 155), (249, 147)], (251, 141)),
        "shine": ([(234.5, 117), (238, 116.5), (242.5, 123), (246, 131), (248, 139), (244, 136.5), (240.5, 129), (236.5, 123)], (236, 118)),
        "glint": ([(239.5, 109), (242, 109.5), (246.5, 117), (245, 119), (241.5, 115)], (240.5, 110)),
        "fold": ([(222, 112), (226, 110), (232, 116), (236, 124), (238, 133), (233, 129), (228, 124), (224, 119)], (225, 113)),
        "tuft": ([(216, 111), (221, 110.5), (225, 116), (226.5, 124), (222, 121), (218, 117)], (219, 112)),
    }
    # Plain fur hung down the throat under the jaw: lock, where it is rooted, size, how far it is turned to hang, how lit.
    THROAT = [("fold", (236, 106), .95, 14, .95), ("tuft", (232, 101), 1., 12, .95), ("fold", (240, 99), .85, 16, .9),
              ("tuft", (237, 93), .95, 16, .9), ("fold", (242, 92), .7, 22, .85)]
    # The lit locks from the chest up, each over the one below it; `added` ones only hang where the throat has grown longer.
    LIT = [("low", (251, 141), 1., 0, 1., False), ("side", (250, 129), 1., 0, 1., False), ("breast", (248, 119), .92, -4, .9, True),
           ("breast", (246.5, 109), 1., 0, 1., False), ("collar", (248, 102), 1., -3, .92, True), ("shine", (236, 118), 1., 0, 1., False),
           ("glint", (240.5, 110), 1., 0, 1., False), ("collar", (247.5, 94), 1., 0, 1., False)]

    def __init__(self):
        folds = lambda x, y: (ramp(-58.5, -46, angle(x, y, (458, 302))), ramp(-52, -41.5, angle(x, y, (458, 302))))
        super().__init__(painted("epic_pack_art"), (0, 0), (384, 505), (-4, -44, 320, 228), 3, (216, 76), (196, 112), folds)
        self.jaw = Jaw(self, (236, 75), front=((289, 68.7), (287.5, 74)), fade=9, pull=(226, 242), drop=(93, 106), ink=(1., (30, 24, 24), .85),
                       upper=[(254.6, 77.6), (256, 75.7), (259, 74.2), (264, 72.9), (270, 73.4), (274, 73.2), (277, 71.9), (281, 70), (285, 68.5), (287.2, 67.9)],
                       lower=[(254.6, 79), (257, 79.5), (260, 77.9), (263.5, 76.3), (267, 75.9), (272, 76.4), (275.5, 76.3), (279, 74.6), (282, 74), (285.2, 73.7)])
        self.locks = {name: self.mask(outline, .3) for name, (outline, _) in self.LOCKS.items()}
        self.ruff = self.mask([(241.5, 99), (244, 92.5), (251, 90), (262, 108), (272, 130), (272, 180), (246, 176), (249, 150), (249, 136), (246, 122)], 1.2)
        self.tips = self.mask([(251.5, 86), (300, 86), (300, 200), (253, 178), (254.5, 160), (253.5, 145), (254, 130), (252.5, 118), (250.5, 104)], .9) * ramp(90, 97, self.y)

    def trunk(self, x, y, pose):
        full = np.exp(-(((x - 206) / 46) ** 2 + ((y - 150) / 40) ** 2)) * pose["chest"]
        size, phase = pose["ripple"]
        throat = np.exp(-(((x - 240) / 14) ** 2 + ((y - 108) / 26) ** 2)) * size
        x, y = x + full * (x - 196) * .5 + throat * np.sin((y / 17 + phase) * 2 * np.pi), y + full * (y - 165) * .3
        above = ramp(222, 140, y)
        return turn(x, y - pose["shoulders"] * above, self.BELT, pose["lean"] * above)

    def rooted(self, point, pose):
        """Where a root goes, and how far the fur is turned there."""
        neck, skull = self.read(self.by_neck, point), self.read(self.by_skull, point)
        x, y = self.bent(*(np.float32(v) for v in point), neck, skull, pose)
        return (float(x), float(y)), skull * pose["head"] + neck * pose["neck"] + pose["lean"] * float(ramp(222, 140, point[1]))

    def hung(self, art, name, point, size, turned, follows, lit, pose):
        """One lock carried whole to a new root. Hair hangs: it `follows` only a share of the turn of what it grows on."""
        (x, y), degrees = self.rooted(point, pose)
        a = np.radians(degrees * follows + turned)
        matrix = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]) * size
        shift = np.array(self.pixel((x, y))) - matrix @ np.array(self.pixel(self.LOCKS[name][1]))
        lock = cv2.warpAffine(art * self.locks[name][..., None], np.float32(np.c_[matrix, shift]), self.shape[::-1], flags=cv2.INTER_CUBIC).clip(0, 1)
        return lock * np.float32([lit, lit, lit, 1])

    def earless(self, art):
        """His head without its ears, closed where the near one hid it: plain fur from under it, then the lit edge of the brow."""
        art = art * (1 - self.mask(self.UNDER_NEAR_EAR)[..., None]) * (1 - self.mask(self.FAR_EAR)[..., None])
        plain = self.mask([(199, 36), (204, 31.5), (214, 30.2), (226, 29.5), (231.5, 30), (232.5, 40), (224, 45), (208, 47), (199, 43)], .8)
        edge = self.mask([(203, 33), (206, 29), (214, 28), (231.5, 28), (232, 34.5), (222, 35), (210, 36)], .7)
        art, brow = over(art, self.shifted(art, -4, -13) * plain[..., None]), self.shifted(art, -24, 1.5)
        return over(art, brow * edge[..., None])

    def eye(self, shut):
        """His eye, half shut on the breath he draws and shut from there on."""
        if not shut:
            return self.art
        rim = 54.2 if shut == 1 else 46.2 + 8 * shut
        lid = [(x, min(y, rim)) for x, y in self.EYE] if shut < 1 else self.EYE
        return lids(self, self.art, lid, (13, 3), (245.4, lambda x: rim - (.046 if shut == 1 else .02) * x * x + .05 * x * (shut == 1), 3.4))

    def mouth(self, pose):
        jaw = self.jaw
        hole, back, front = jaw.hollow(pose)
        at = lambda points: [jaw.at(p, True, pose) for p in points]
        way = front - back
        light = np.clip(((self.x - back[0]) * way[0] + (self.y - back[1]) * way[1]) / (way @ way), 0, 1)[..., None]
        dim = np.dstack([.5 + .5 * light] * 3 + [np.ones_like(light)])
        out = np.dstack([(np.array([.062, .030, .036]) + np.array([.100, .038, .044]) * light) * hole[..., None], hole]).astype(np.float32)
        tongue = at([(254, 80), (262, 78.8), (270, 77.9), (277, 76.8), (280.5, 75.4), (279.6, 73.4), (275, 71.9), (269, 71.6), (263, 72.6), (257, 75)])
        ridge = at([(259, 75.5), (264, 73.5), (270, 72.5), (276, 73), (275.6, 74), (269.5, 73.9), (264, 75), (259, 76.8)])
        out = over(out, paint((112, 52, 54), self.mask(tongue, .45) * hole) * dim)
        out = over(out, paint((166, 100, 96), self.mask(ridge, .55) * hole * .45) * dim)
        for (x, y), (tip_x, tip_y), wide, low in (((278.6, 76.4), (279.6, 71), 2.5, True), ((274.3, 77.3), (274.5, 75.2), 1.9, True),
                                                 ((279, 71.2), (278.2, 75.4), 2.2, False), ((274.2, 72.9), (274.1, 74.8), 1.7, False)):
            half = (x + tip_x) / 2, (y + tip_y) / 2
            tooth = [(x - wide / 2, y), (half[0] - wide * .34, half[1]), (tip_x, tip_y), (half[0] + wide * .34, half[1]), (x + wide / 2, y)]
            out = over(out, paint((190, 181, 162), self.mask([jaw.at(p, low, pose) for p in tooth], .2)))
        return out

    def posed(self, pose):
        pose = {**STANDING, **pose}
        back = np.clip(-(pose["head"] + pose["neck"]) / 48, 0, 1)
        art = self.eye(pose["shut"])
        # Where the lit locks were painted the fur goes dark and loses its tips, since the locks are hung again over it.
        dusk, head = (self.ruff * .72 * back)[..., None], self.earless(art)
        head = np.dstack([head[..., :3] * (1 - dusk) + np.array([.165, .160, .175]) * head[..., 3:] * dusk, head[..., 3]]) * (1 - self.tips * min(1, back * 2))[..., None]
        out = laid_back(self, art, self.FAR_EAR, (238, 32), pose["ears"] * .8, .15, pose)
        if pose["jaw"]:
            out = over(out, self.jaw.opened(head, pose, self.mouth(pose)))
        else:
            out = over(out, self.sent(head, *self.bent(self.x, self.y, self.by_neck, self.by_skull, pose)))
        if back:
            for name, point, size, turned, lit in self.THROAT:
                out = over(out, self.hung(art, name, point, size, turned, .15, lit, pose) * min(1, back * 1.5))
            for (name, point, size, turned, lit, added), shaken in zip(self.LIT, pose["shaken"]):
                out = over(out, self.hung(art, name, point, size, turned + shaken, .55, lit, pose) * min(1, back * (1.5 if added else 3)))
        return over(out, laid_back(self, art, self.NEAR_EAR, (221, 38), pose["ears"], .24, pose, (-7, 3)))


# Turns are in degrees, clockwise: a head thrown back has a negative one. `chest` and `shoulders` are the breath he holds.
# From one cel of the rise to the next his muzzle goes by much the same step, or his head would jump on its way up.
STANDING = dict(head=0, neck=0, jaw=0, lean=0, chest=0, shoulders=0, ears=0, shut=0, ripple=(0, 0), shaken=[0] * 8)
FATHER = {
    "spent": dict(head=5, neck=4, lean=1.5, chest=-.03, shoulders=-1.5, ears=-4, shut=.35),
    "breath": dict(head=10, neck=6, lean=2.5, chest=.24, shoulders=7, ears=-8, shut=.2),
    "rise1": dict(head=3.5, neck=2.2, lean=1.3, chest=.24, shoulders=7, ears=-9, shut=.45),
    "rise2": dict(head=-5, neck=-3.7, lean=-.5, chest=.22, shoulders=6.6, ears=-11.5, shut=.75),
    "rise3": dict(head=-13.5, neck=-9.3, lean=-2.6, chest=.18, shoulders=5.6, ears=-15, shut=1),
    "rise4": dict(head=-20.5, neck=-14, jaw=5, lean=-4.7, chest=.15, shoulders=4.8, ears=-19, shut=1),
    "rise5": dict(head=-26, neck=-18, jaw=11, lean=-6.7, chest=.13, shoulders=4, ears=-23, shut=1),
    # The first two hold the note, the last two are the loudest of it: each pair is one pose whose throat and locks tremble.
    "howl1": dict(head=-30, neck=-22, jaw=17, lean=-8.5, chest=.11, shoulders=3, ears=-26, shut=1, ripple=(1.3, .2), shaken=[3, -3, 5, -4, 6, -3, 3, -5]),
    "howl2": dict(head=-30.6, neck=-22.2, jaw=18.5, lean=-8.6, chest=.10, shoulders=3, ears=-27, shut=1, ripple=(1.5, .7), shaken=[-3, 4, -5, 5, -6, 4, -4, 5]),
    "howl3": dict(head=-33, neck=-24, jaw=26, lean=-9.5, chest=.06, shoulders=3, ears=-28, shut=1, ripple=(1.6, .55), shaken=[-4, 5, -7, 6, -8, 5, -5, 7]),
    "howl4": dict(head=-32.4, neck=-23.7, jaw=24, lean=-9.3, chest=.05, shoulders=2.6, ears=-27, shut=1, ripple=(1.6, .05), shaken=[5, -5, 8, -7, 7, -6, 5, -8]),
}


# ---------------------------------------------------------------- the mother: pixels of the second cel of epic_pack_art

class Mother(Figure):
    """She has her nose down to the cub, and raises her head. Her mane closes up along the whole of her back."""

    EYE = [(285, 182.5), (289.5, 180.8), (295, 181.2), (298.8, 184.5), (298.6, 189), (296, 192.6), (292, 191.8), (288, 188)]

    def __init__(self):
        super().__init__(painted("epic_pack_art"), (384, 0), (384, 505), (146, 10, 360, 242), 3, (266, 172), (226, 168), self.folds)

    @staticmethod
    def folds(x, y):
        # The locks under her throat hang from the chest: they do not follow all of it.
        place, held = angle(x, y, (251.6, 248)), 1 - .6 * ramp(199, 211, y) * (1 - ramp(252, 262, x))
        return even(-33, 10, place) * held, even(-27, 14, place) * held

    def posed(self, pose):
        art = self.art
        if pose["shut"]:
            art = lids(self, art, self.EYE, (-2, -11), (291.5, lambda x: 189.6 + .62 * x - .03 * x * x, 3.6))
        return self.sent(art, *self.bent(self.x, self.y, self.by_neck, self.by_skull, pose))


# She raises her eyes to him, then, as his voice grows, her nose goes up too: she blinks on the way.
MOTHER = {
    "raise1": dict(head=-10, neck=-6, shut=0),
    "raise2": dict(head=-23, neck=-14, shut=0),
    "raise3": dict(head=-34, neck=-22, shut=0),
    "blink": dict(head=-38, neck=-25, shut=1),
    "raise4": dict(head=-42, neck=-28, shut=0),
}


# ---------------------------------------------------------------- the cub: pixels of the first cel of epic_cub_moves

class Cub(Figure):
    """It looks up at him, then tries, all of it thrown into a small round mouth."""

    NEAR_EAR = [(122, 68), (122, 58), (123.5, 50), (127, 47.5), (131, 50), (137, 55), (142, 60.5), (141.5, 69), (136, 73), (130, 75), (125, 71)]
    EYE = [(145.6, 74.6), (148.5, 72.2), (151.5, 70.8), (154, 71.4), (155.6, 74), (155.2, 77.5), (152, 78.3), (148.5, 77.2)]

    def __init__(self):
        folds = lambda x, y: (even(-46, -22, angle(x, y, (150, 128))), even(-38, -15, angle(x, y, (150, 128))))
        super().__init__(painted("epic_cub_moves"), (0, 0), (192, 152), (90, 8, 184, 120), 6, (132, 84), (122, 94), folds)
        self.jaw = Jaw(self, (142, 83.5), front=((168, 86), (166, 88)), fade=6, pull=(136, 147), drop=(94, 102), ink=(.55, (52, 34, 32), .8),
                       upper=[(152.3, 86.6), (155, 86.5), (158, 87), (161, 87.2), (163.5, 86.9), (166.2, 85.6)],
                       lower=[(152.3, 87.6), (155, 88), (158, 88.8), (161, 88.9), (163.6, 88.2), (165, 87.4)])

    def mouth(self, pose):
        hole, _, _ = self.jaw.hollow(pose)
        tongue = [self.jaw.at(p, True, pose) for p in ((153, 88.4), (158, 89), (162, 88.6), (163, 87.2), (160, 86.4), (156, 86.4))]
        return over(paint((34, 15, 18), hole), paint((132, 66, 66), self.mask(tongue, .4) * hole))

    def posed(self, pose):
        art = self.art
        if pose["shut"]:
            art = lids(self, art, self.EYE, (-1, 9), (150.9, lambda x: 76.6 - .045 * x * x + .04 * x, 2.9))
        ear = self.mask(self.NEAR_EAR, .3)[..., None]
        nape = self.shifted(art, 9, -15) * self.mask([(121, 62), (126, 58), (136, 60), (142, 66), (138, 76), (128, 77), (122, 72)], .8)[..., None]
        head = over(over(np.zeros_like(art), art * (1 - ear)), nape * ear)
        if pose["jaw"]:
            out = self.jaw.opened(head, pose, self.mouth(pose))
        else:
            out = self.sent(head, *self.bent(self.x, self.y, self.by_neck, self.by_skull, pose))
        return over(out, laid_back(self, art, self.NEAR_EAR, (131, 72), pose["ears"], .2, pose, (-3, 6)))


CUB = {
    "look1": dict(head=-13, neck=-5, jaw=0, ears=0, shut=0),
    "look2": dict(head=-26, neck=-10, jaw=0, ears=-4, shut=0),
    "try1": dict(head=-38, neck=-15, jaw=0, ears=-8, shut=1),
    "try2": dict(head=-45, neck=-17, jaw=13, ears=-10, shut=1),
    "try3": dict(head=-43, neck=-17, jaw=10, ears=-7, shut=1),
}


# ---------------------------------------------------------------- the breath: pixels of epic-moon-reunion.webp

WISPS = {
    "wisp1": [(486, 300), (494, 280), (512, 274), (534, 290), (556, 300), (574, 312), (592, 322), (600, 338), (594, 354), (572, 364), (540, 362), (512, 350), (494, 330)],
    "wisp2": [(652, 300), (662, 276), (672, 246), (692, 238), (716, 238), (742, 262), (750, 284), (738, 296), (714, 297), (692, 295), (676, 300), (668, 311), (656, 311)],
}


def wisp(painting, outline, scale=.72):
    """One of the two breaths painted there, lifted off the dark fur behind it: only how thick it is, in moonlight."""
    # Softer than it was painted: the whiskers seen through it are not breath.
    soft, ground = cv2.GaussianBlur(painting, (0, 0), 2.6), np.float32(outline)
    thick = ramp(.13, .44, soft)
    shape = np.zeros(painting.shape, np.uint8)
    cv2.fillPoly(shape, [np.round(ground).astype(np.int32)], 255)
    thick = thick * ramp(.2, .9, cv2.GaussianBlur(shape.astype(np.float32) / 255, (0, 0), 7))
    (left, top), (right, bottom) = ground.min(0).astype(int) - 12, ground.max(0).astype(int) + 12
    small = cv2.resize(thick[top:bottom, left:right], None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)[..., None]
    return np.ones((*small.shape[:2], 3), np.float32) * np.float32([242, 232, 220]), np.where(small < .02, 0, small).astype(np.float32)


def bake():
    sheet = Sheet(1150)
    for figure, cels in ((Father(), FATHER), (Mother(), MOTHER), (Cub(), CUB)):
        for name, pose in cels.items():
            sheet.add(name, *figure.coarse(figure.posed(pose)), figure.left, figure.top)
            print(name, "%d x %d" % sheet.pieces[-1][1].shape[1::-1])
    reunion = np.asarray(Image.open(ROOT / "src/render/epic-moon-reunion.webp").convert("L")).astype(np.float32) / 255
    for name, outline in WISPS.items():
        sheet.add(name, *wisp(reunion, outline), 0, 0)
    return sheet


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--look", help="a folder for the sheet on the colour of the night, to check by eye")
    folder = options.parse_args().look
    pixels, alpha, _ = published("epic_wolf_howl", bake(), LAYOUT, quality=85)
    print("epic_wolf_howl %d x %d, %d KB" % (*pixels.shape[1::-1], (SPRITES / "epic_wolf_howl.webp").stat().st_size // 1024))
    if folder:
        look(folder, "epic_wolf_howl", pixels * alpha + np.array(NIGHT[::-1]) * 255 * (1 - alpha), 2)


if __name__ == "__main__":
    sys.exit(main())
