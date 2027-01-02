#!/usr/bin/env python3
"""The sun of the seven rooms of the village, taken off their floors, walls and benches, and the panes of their windows.

    python tools/room-sun.py [room ...] [--look <dir>]

The rooms were painted in the sun of the morning: it lies in patches, with the shadows of leaves in them. So that it can
tremble, go out behind a cloud, turn to gold and be gone by evening, the bake makes, for each painting,

- the same floor, wall or bench without it. Its tone is that of the shade painted round the patch, and its drawing is
  sewn from the same shade, led by the joints and cracks that still show in the sun. Where the sun leaves no shade to
  sew from, the drawing seen in it is kept and only the light is taken off;
- the shape of the sun, carried on behind what stands before it, so that it can slide, and the light it gives as if it
  lay all over that surface;
- how far one is from the edge of what stands there: near it nothing moves, or the light would spill over the ink;
- the glass of the window, without bars, frame or sill, nor anything that hangs or stands before it, and in the town
  hall what shows of it through the boards once they are emptied.

`public/assets/sprites/<painting>_sun.webp` holds them, and `src/render/room-sun.json` says where each is in its sheet
and where it was in the painting. The one-armed garage has the garage's sun: both were painted on the same lines.
`--look` also writes each room with its sun out, and its panes, to check by eye. A room takes up to a minute.
"""
import sys
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import Sheet, look, published, smooth  # noqa: E402
from retouch import RAW, ROOT, area, ink, plated, read  # noqa: E402

LAYOUT = ROOT / "src/render/room-sun.json"
SIZE = (853, 1280)
GREY = (.114, .587, .299)
# Blue things are in the sun where they are no longer blue.
WARMTH = (-1, 0, 1)
# How far the sun is carried on behind what stands before it, and over how many pixels it stops moving near an edge.
BEHIND, CALM = 14, 3.5
# How dark a drawing may be, in hundredths, where no stroke of ink can be.
FAINT = -8
# How many pixels of the painting one pixel of a light without drawing stands for.
COARSE = 4


# ---------------------------------------------------------------- masks

def blurred(a, sigma):
    return cv2.GaussianBlur(a, (0, 0), sigma).reshape(a.shape)


def disc(n):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * n + 1, 2 * n + 1))


def fat(mask, n):
    return cv2.dilate(mask.astype(np.uint8), disc(n)) > 0


def thin(mask, n):
    return cv2.erode(mask.astype(np.uint8), disc(n)) > 0


def drawn(outlines, soft=0.):
    """How much of each pixel of a plate is inside one of the `outlines`."""
    cover = np.zeros(SIZE, np.float32)
    for points in outlines:
        cover = np.maximum(cover, area(SIZE, points, soft)[..., 0])
    return cover


def inside(outlines):
    return drawn(outlines) > .5


def box(left, top, right, bottom):
    return [(left, top), (right, top), (right, bottom), (left, bottom)]


# ---------------------------------------------------------------- the drawing of the shade, sewn into what the sun covered

def spread(values, known, reaches):
    """What is known, run into what is not: from near by where there is enough of it, else from further off."""
    out, done = np.zeros_like(values), np.zeros(known.shape, np.float32)
    for reach in reaches:
        share = blurred(known, reach)
        here = np.clip(share / .15, 0, 1) * (1 - done)
        out += blurred(values * known[..., None], reach) / (share[..., None] + 1e-6) * here[..., None]
        done += here
    return out / (done[..., None] + 1e-6)


class Cloth:
    """One size of the sewing: each pixel of the hole takes after a place of the shade, the one whose surroundings look
    most like its own. Neighbours try each other's places shifted by as much, so that whole strokes are laid."""

    def __init__(self, drawing, hole, source, lead, trust, rng, half):
        self.h, self.w = hole.shape
        self.drawing, self.hole, self.source, self.rng, self.half = drawing, hole, source, rng, half
        side = np.ones((2 * half + 1, 2 * half + 1), np.uint8)
        framed = lambda mask: np.pad(mask[half:-half, half:-half], half) > 0
        self.usable = framed(cv2.erode((source & ~hole).astype(np.uint8), side, borderValue=0))
        self.ty, self.tx = np.nonzero(framed(cv2.dilate(hole.astype(np.uint8), side)))
        self.sy, self.sx = np.nonzero(self.usable)
        self.dy, self.dx = (v.ravel() for v in np.mgrid[-half:half + 1, -half:half + 1])
        around = (self.ty * self.w + self.tx)[:, None] + self.dy * self.w + self.dx
        self.around, self.flat = around, drawing.reshape(-1, drawing.shape[2])
        self.lead, self.trust = lead.reshape(-1, drawing.shape[2])[around], trust.ravel()[around]
        self.weight = 1 + 2. * (~hole).ravel()[around]
        self.used, self.usual = np.zeros((self.h, self.w), np.float32), None

    def unlike(self, sel, y, x):
        shown = self.flat[(y * self.w + x)[:, None] + self.dy * self.w + self.dx]
        return (((shown - self.now[sel]) ** 2).sum(2) * self.weight[sel]).sum(1) + (((shown - self.lead[sel]) ** 2).sum(2) * self.trust[sel]).sum(1)

    def cost(self, sel, y, x):
        # A place that serves too often would show as a pattern: it grows dear.
        return self.unlike(sel, y, x) + (0 if self.usual is None else .5 * self.usual * self.used[y, x])

    def try_on(self, y, x, can):
        can &= (y >= 0) & (y < self.h) & (x >= 0) & (x < self.w)
        y, x = np.where(can, y, self.y), np.where(can, x, self.x)
        sel = np.nonzero(can & self.usable[y, x])[0]
        if not len(sel):
            return
        cost = self.cost(sel, y[sel], x[sel])
        better = cost < self.best[sel]
        kept = sel[better]
        self.best[kept], self.y[kept], self.x[kept] = cost[better], y[kept], x[kept]

    def chosen(self, reach):
        n, rng = len(self.ty), self.rng
        index = -np.ones((self.h, self.w), np.int64)
        index[self.ty, self.tx] = np.arange(n)
        for step in (8, 4, 2, 1, 1):
            for dy, dx in ((0, step), (0, -step), (step, 0), (-step, 0)):
                near = index[np.clip(self.ty + dy, 0, self.h - 1), np.clip(self.tx + dx, 0, self.w - 1)]
                can = near >= 0
                self.try_on(np.where(can, self.y[near] - dy, self.y), np.where(can, self.x[near] - dx, self.x), can)
            far = reach
            while far >= 2:
                self.try_on(self.y + rng.integers(-far, far + 1, n), self.x + rng.integers(-far, far + 1, n), np.ones(n, bool))
                far //= 3

    def laid(self, sharp):
        """The places chosen, laid over each other: the better one fits, the more it counts."""
        fit = np.exp(-self.plain / (.15 * self.usual)).astype(np.float32) + 1e-9
        fall = np.exp(-(self.dy ** 2 + self.dx ** 2) / (2 * (.45 if sharp else self.half * .55) ** 2)).astype(np.float32)
        total, weight = np.zeros((self.flat.shape[1], self.h * self.w)), np.zeros(self.h * self.w)
        for k, share in enumerate(fall):
            if share < 1e-3:
                continue
            paint, to = self.flat[self.y * self.w + self.x + self.dy[k] * self.w + self.dx[k]], self.around[:, k]
            weight += np.bincount(to, fit * share, self.h * self.w)
            for c, sums in enumerate(total):
                sums += np.bincount(to, paint[:, c] * fit * share, self.h * self.w)
        new = (total / (weight + 1e-12)).T.reshape(self.drawing.shape).astype(np.float32)
        if not sharp:
            # Laying one over the other dulls the strokes: they get back the strength they have in the shade.
            new *= np.clip(self.drawing[self.source & ~self.hole].std(0) / (new[self.hole].std(0) + 1e-3), 1, 1.5)
        return np.where(self.hole[..., None], new, self.drawing)

    def sewn(self, start, rounds, reach, last):
        if not len(self.ty) or not len(self.sy):
            return start
        n, rng, whole = len(self.ty), self.rng, np.arange(len(self.ty))
        pick = rng.integers(0, len(self.sy), n)
        for _ in range(4):
            other = rng.integers(0, len(self.sy), n)
            far = lambda k: np.hypot(self.sy[k] - self.ty, self.sx[k] - self.tx)
            pick = np.where(far(other) < far(pick), other, pick)
        self.y, self.x = self.sy[pick].copy(), self.sx[pick].copy()
        for nth in range(rounds):
            self.now = start.reshape(-1, self.flat.shape[1])[self.around]
            self.best = self.cost(whole, self.y, self.x)
            self.chosen(reach)
            self.plain = self.unlike(whole, self.y, self.x)
            self.usual = float(np.median(self.plain)) + 1e-3
            often = np.bincount(self.y * self.w + self.x, minlength=self.h * self.w).reshape(self.h, self.w).astype(np.float32)
            self.used = np.maximum(0, blurred(often, 2.) - 1.1)
            start = self.laid(last and nth == rounds - 1)
        return start


def sewn_in(drawing, hole, source, lead, trust, half=4, reach=120, rounds=5):
    """The `drawing` of the `source` sewn into the `hole`, coarse to fine: the small sizes say where the joints go, the
    full one brings the grain. `lead` is what can still be read in the hole, and `trust` how much it counts."""
    rng, now = np.random.default_rng(1), None
    for size in (4, 2, 1):
        h, w = hole.shape[0] // size, hole.shape[1] // size
        small = (lambda a: cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)) if size > 1 else (lambda a: a)
        gap, known, paint = small(hole.astype(np.float32)) > .02, small(source.astype(np.float32)) > .98, small(drawing)
        begun = small(lead) if now is None else cv2.resize(now, (w, h), interpolation=cv2.INTER_CUBIC)
        cloth = Cloth(paint, gap, known, small(lead), small(trust), rng, half)
        now = cloth.sewn(np.where(gap[..., None], begun, paint).astype(np.float32), rounds, max(8, reach // size), size == 1)
    return now


# ---------------------------------------------------------------- the sun taken off

@dataclass(frozen=True)
class Sunny:
    """A surface the sun falls on, and what is known of it in the shade. Outlines are in pixels of the plates."""
    on: tuple                # the surface, as far as the sun goes on it
    less: tuple = ()         # what stands on it
    leaves: tuple = ()       # where leaves or grass lie in the sun: they keep their own colour
    grain: tuple = ()        # more of the same stuff in the shade, for its drawing
    tone: tuple = ()         # the same surface in the shade, for its tone, where what is round the sun is not it
    over: float = 1.25       # in the sun is what is this many times lighter than the shade round it
    sun: float = 0.          # or, where the shade is too far off, what is lighter than this
    seen: tuple = GREY       # as seen through these shares of blue, green and red
    rim: int = 3             # how wide a patch glows
    ink: float = .6          # below this share of the shade it is a stroke of ink, and is left as it is
    ink_everywhere: bool = False  # not only along the edge of the surface
    own: bool = False        # the drawing seen in the sun is kept
    plain: bool = False      # too small for a drawing: the tone alone
    past: int = 3            # how far beyond its outline the sun is followed, to the next stroke of ink
    lines: tuple = ()        # a strip of fine lines drawn in the sun
    redrawn: tuple = ()      # strokes the sun had eaten: points, width, colour
    leaf_blue: float = .55   # a leaf has less than this share of the blue of the sunny ground
    leaf_shade: float = .88  # and this share of its light once the sun is off it


def shade_round(light, known, over, rounds=6):
    """The light of the shade, run under the patches: what is `over` times lighter than it is not shade."""
    shade = known.copy()
    for _ in range(rounds):
        level = spread(light[..., None], shade.astype(np.float32), (14, 28, 56, 112))[..., 0]
        shade = known & (light < level * over)
    return level


def found(paint, zone, floor, standing, strip):
    """Where the sun lies: what is lit, what is to be painted again, and the surface with the pixels the outline had missed."""
    light, seen = blurred(paint @ np.float32(GREY), .6), paint @ np.float32(zone.seen)
    level = shade_round(light, floor, 1.16)
    lit = blurred(seen, .6) > zone.sun if zone.sun else light / np.maximum(level, 1) > zone.over
    lit = cv2.morphologyEx((lit & ~standing).astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0
    dry = floor & ~fat(lit, zone.rim)
    inky = light < (zone.ink * np.median(light[dry]) if dry.any() else 60)
    bright = seen > (zone.sun * .86 if zone.sun else level * (1 + (zone.over - 1) * .6))
    bright &= (paint @ np.float32(GREY) > .8 * np.median(light[floor])) & ~standing
    runs = lit & floor
    for _ in range(zone.past):
        runs |= cv2.dilate(runs.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & bright
    runs |= strip
    floor = floor | ((runs | (fat(runs & ~floor, 1) & ~inky)) & ~standing)
    lit = (lit & floor) | runs
    hole = fat(lit, zone.rim) & floor
    hole &= ~(inky & (zone.ink_everywhere | ~thin(floor, 4)) & ~runs)
    return light, lit, hole, floor, inky


def never_lighter(new, paint, tone):
    """No lighter than the painting, or the light given back on top would not make it again. Only the blue, which the rim
    of a patch has lost, may stay a little above it: without it that rim would be left behind as an olive line."""
    room = np.float32([26, 1, 1])
    new = np.maximum(np.maximum(new, np.minimum(paint, tone * .36)), 0) + 1
    share = np.minimum(1, (paint + room) / new)
    least = share[..., 1:].min(2, keepdims=True)
    new = new * np.minimum(share, least / np.float32([1, .93, .93])) - 1
    return np.clip(np.minimum(new, paint + np.float32([26, 0, 0])), 0, 255)


def sun_off(picture, zone):
    """The picture with the sun off one surface, what was painted again, and the leaves that lay there."""
    standing = inside(zone.less)
    surface, other = inside(zone.on) & ~standing, inside(zone.grain + zone.tone) & ~standing
    ys, xs = np.nonzero(surface | other)
    window = np.s_[max(0, ys.min() - 14):ys.max() + 14, max(0, xs.min() - 14):xs.max() + 14]
    paint, other, strip = picture[window], other[window], inside(zone.lines)[window] & surface[window]
    near_leaves = inside(zone.leaves)[window]
    light, lit, hole, floor, inky = found(paint, zone, surface[window], standing[window], strip)

    wet = fat(hole, 1)
    dry = floor & ~wet & ~inky
    level = shade_round(light, other, 1.16) if other.any() else np.full_like(light, np.inf)
    source = (floor & ~wet) | (other & (light / np.maximum(level, 1) < 1.22) & ~wet)
    if zone.leaves:
        source &= ~fat(near_leaves, 1)
    same = inside(zone.tone)[window] & ~fat(lit, 1) if zone.tone else dry & ~near_leaves
    reaches = (5, 9, 16, 32, 64, 128)
    tone = spread(paint, same.astype(np.float32), reaches)
    elsewhere = spread(paint, (source & ~floor).astype(np.float32), reaches) if (source & ~floor).any() else tone

    sunlit, leaf = thin(lit, 1), np.zeros_like(lit)
    if zone.leaves:
        leaf = near_leaves & (paint[..., 0] < zone.leaf_blue * np.median(paint[..., 0][sunlit])) & (paint[..., 2] > 1.5 * paint[..., 0])
        sunlit &= ~fat(leaf, 2)
    full = spread(paint, sunlit.astype(np.float32), (4,) + (8, 16, 32, 64, 128))
    # Drawing is how much darker or lighter than its tone each pixel is, in hundredths: the same in the sun and in the shade.
    drawing = 100 * (np.log(paint + 1) - np.log(np.where(floor[..., None], tone, elsewhere) + 1))
    in_sun = 100 * (np.log(paint + 1) - np.log(full + 1))
    strength = min(2.5, drawing[source].std() / (in_sun[sunlit].std() + 1e-3))
    kept = (thin(lit, 2) | strip) & floor if zone.own else np.zeros_like(lit)
    drawing = np.where(kept[..., None], np.minimum(in_sun @ np.float32(GREY) * min(1.4, strength), 10)[..., None], drawing)
    new = tone
    if not zone.plain:
        lead = np.where(sunlit[..., None], in_sun * strength, 0).astype(np.float32)
        sewn = sewn_in(drawing.astype(np.float32), hole & ~kept, source | thin(kept, 1), lead, sunlit.astype(np.float32) * .15)
        if zone.own:
            # Only a rim is sewn here, along what stands in the sun: the ink of its outline would run on as whiskers.
            sewn = np.where(kept[..., None], sewn, np.maximum(sewn, FAINT))
        new = np.exp(np.log(tone + 1) + sewn / 100) - 1
    for points, width, colour in zone.redrawn:
        new = ink(new, [(x - window[1].start, y - window[0].start) for x, y in points], width, colour)
    if zone.leaves:
        # The edge a leaf shares with the sunny ground gives back the share of it that was ground.
        ground = np.clip((paint[..., 0] - 52) / (full[..., 0] - 52), 0, 1)[..., None] ** 1.2
        leaf = fat(leaf, 1)
        new = np.where(leaf[..., None], paint * (zone.leaf_shade * (1 - ground) + ground * np.minimum(1, (tone + 1) / (full + 1))), new)
    out, holes, leaves = picture.copy(), np.zeros(SIZE, bool), np.zeros(SIZE, bool)
    out[window][hole] = never_lighter(new, paint, tone)[hole]
    holes[window], leaves[window] = hole, leaf
    return out, holes, leaves


# ---------------------------------------------------------------- the rooms: where the sun falls, in pixels of their plates

def upright(left, right, top, bottom):
    return box(left, top, right, bottom)


def across(*ends):
    """A bar of a window that runs across it: (x, top, bottom) at places along it."""
    return [(x, t) for x, t, _ in ends] + [(x, b) for x, _, b in reversed(ends)]


@dataclass(frozen=True)
class Room:
    patches: dict              # the surfaces the sun falls on; those that touch make one patch
    slides: tuple              # the patches the sun goes across as the day passes: the others only change colour
    panes: dict                # outlines of the glass, of its bars, and of what else is before it


# In pixels of plate_loc_townhall. The easels on the left stand before the window, the lectern on the sunny floor.
HALL_FLOOR = [(321, 417.5), (405, 382.5), (402, 413), (430, 422), (430, 536), (418, 540), (418, 552), (300, 512), (262, 500), (328, 500), (312, 440)]
HALL_WALL = [(294.5, 342), (322, 329.5), (346, 318), (352, 318), (353, 330), (356, 346), (383, 335), (383, 380), (384, 384), (311, 420)]
EASEL_LEG = [(303, 443), (314, 440.5), (330.5, 498), (319, 502)]
TOWNHALL = Room(
    patches={
        "floor": (
            Sunny(on=(HALL_FLOOR,), less=(EASEL_LEG, [(300, 535), (335, 518), (372, 528), (345, 552)]),
                  grain=([(470, 352), (520, 352), (575, 400), (560, 470), (528, 500), (528, 420), (552, 408), (552, 395), (470, 375)],)),
            Sunny(on=([(295, 451.5), (303.5, 448), (306, 457), (311, 476), (315.5, 494), (303.5, 488), (298.5, 468)],), grain=(HALL_FLOOR,), past=0)),
        "wall": (Sunny(on=(HALL_WALL,)),),
        "sill": (Sunny(on=([(286, 318), (299, 311.5), (320, 302), (341, 290.5), (353, 293), (362.5, 295.7), (367, 297.5), (362, 300.5), (351, 305),
                            (346, 307.5), (337, 313), (330, 318), (322, 321), (311, 327.5), (301, 332), (291, 336)],), grain=(HALL_WALL,), sun=185),),
        "reveal": (Sunny(on=([(345.5, 60), (362.5, 60), (362.5, 295.3), (345.5, 291)],), grain=([(364, 70), (383, 80), (383, 290), (364, 290)],),
                         sun=155, rim=4, past=0),)},
    slides=("floor", "wall", "reveal"),
    panes={"glass": (
        [[(187.5, 131.7), (319, 67.6), (319, 275.2), (293.5, 287.6), (284, 297), (281, 285), (278, 271), (276, 263.5), (273, 261.5), (268, 262), (257.5, 265),
          (255.5, 251), (254, 244.5), (252, 242), (248, 241.5), (240, 244), (228.5, 247.5), (226, 234), (224.5, 229), (222.5, 227), (218, 227), (208, 230.5),
          (201.5, 232.5), (200, 222), (199, 217.5), (197, 215.5), (193, 215.5), (187.5, 217)]],
        [upright(210.3, 218.6, 60, 310), upright(245.9, 254.8, 60, 310), upright(284.7, 293.6, 60, 310), across((187, 185.2, 193.6), (319, 121.5, 130.3)),
         across((220, 228.6, 236.8), (319, 181, 189.5)), across((250, 262, 271.5), (319, 228.5, 237)), box(214, 224, 224, 232)])})

# Where the picture of the emptied boards is laid (src/scenes/searched.ts), and the two gaps between the bars of its frame.
BOARDS_AT = (156, 268)
THROUGH_BOARDS = ([(238, 280), (251, 277), (257, 300), (264, 345), (270, 375), (275, 408), (257, 408), (250.5, 370), (246.5, 335), (241, 312), (238, 300)],
                  [(260.5, 276), (270, 274), (276, 300), (282, 335), (289, 365), (298, 408), (285.5, 408), (277.5, 360), (270.5, 325), (265.5, 300)])

# In pixels of plate_loc_garage and of its one-armed twin. The line painted on the floor keeps its own colour, the kerb its
# lines; the court under the shutter and the trees behind the wagon's back window are outside, and go with the window.
GARAGE_SHADE = [(420, 520), (545, 520), (545, 600), (520, 620), (470, 600), (440, 590)]
GARAGE_FLOOR = [(262.3, 519), (300, 519), (345, 530), (385, 552), (405, 590), (430, 592), (440, 602), (455, 610), (470, 612), (490, 622), (505, 640),
                (497, 654), (489, 667), (478, 679), (465, 690), (455, 699), (468, 704), (490, 713), (482, 717.5), (470, 712), (458, 721), (440, 714.5),
                (400, 700.5), (372, 689.5), (366, 698), (358, 685), (345, 664), (336, 650), (333, 648), (343.5, 624), (350, 623), (352, 618.5), (382, 608.5),
                (385, 602), (385, 597), (362, 592), (345, 592), (320, 598), (300, 606.5), (300, 600.5), (295, 596), (262.3, 586)]
KERB = [(341, 653.5), (380, 668.5), (420, 684.5), (447, 695.5), (470, 704.5), (476, 712), (468, 713), (455, 722), (440, 716.5), (400, 701), (367, 687), (355, 672)]
GARAGE = Room(
    patches={
        "floor": (
            Sunny(on=(GARAGE_FLOOR,), less=([(421, 606), (440, 588), (470, 566), (480, 574), (452, 596), (431, 612)],), grain=(GARAGE_SHADE,), sun=163,
                  own=True, ink_everywhere=True, ink=.62, lines=(KERB,)),
            Sunny(on=([(322.5, 631), (328, 626), (334, 625), (341, 624.5), (333, 644.5)],), tone=(GARAGE_SHADE,), sun=163, past=0, plain=True),
            Sunny(on=([(367, 700), (372, 690), (400, 701.5), (440, 715.5), (458, 722), (480, 732), (505, 742), (530, 752), (552, 762), (575, 770), (600, 780),
                       (610, 792), (340, 792), (340, 771), (345, 768), (368, 758), (378, 750), (377.5, 735), (371.5, 729), (370, 722)],),
                  leaves=(box(375, 740, 420, 764), box(425, 716, 492, 752), box(478, 726, 548, 792), box(548, 765, 612, 792)), leaf_shade=.72, leaf_blue=.7,
                  grain=(GARAGE_FLOOR,), sun=150, own=True, ink_everywhere=True, ink=.62, lines=(KERB,))),
        "sill": (Sunny(on=([(82, 227), (100, 217.5), (125, 206), (150, 192), (180, 177.5), (210, 162), (235, 148.5), (245, 147), (249.5, 148.5), (230, 158.5),
                            (200, 174), (170, 190), (140, 206), (110, 222), (82, 238.5)],), grain=(GARAGE_FLOOR,), sun=170, own=True, rim=2),)},
    slides=("floor",),
    panes={
        "glass": ([[(82.1, 132), (228.3, 55.3), (228.3, 133.6), (82.1, 213.6)]],
                  [upright(115, 120.3, 50, 220), upright(154.3, 160, 50, 220), upright(192.4, 198, 50, 220), across((80, 170.4, 176.6), (230, 90.1, 95.5))]),
        "court": ([[(23.5, 471.5), (241.8, 559.5), (241.8, 576.5), (200, 560.5), (192, 559.5), (184, 561.5), (176, 566.5), (158, 561.5), (150, 561.5), (130, 565.5),
                   (110, 570.5), (90, 579), (68, 590), (23.5, 590)]], []),
        "wagon": ([[(277, 660.5), (308.5, 648.5), (326.5, 678.5)]], [])})

# In pixels of plate_loc_shed and plate_loc_shed_mower, drawn on the same lines but for the mower and the chalk round it.
SHED_FLOOR = [(207, 697), (221, 696), (232, 689), (232, 668), (262, 653), (298, 645), (303, 638), (333, 642), (333, 661), (358, 672), (385, 669), (412, 664),
              (432, 653), (440, 636), (470, 628), (560, 628), (575, 660), (575, 800), (470, 798), (455, 794.5), (430, 788), (400, 780), (360, 769.5), (348, 767),
              (330, 762.5), (297, 754), (262, 744.5), (235, 736), (207, 728)]
FALLEN_LEAF = [(222, 713), (253, 713), (253, 732), (221, 732)]
MOWER = [(467, 670), (472, 654), (482, 645), (488, 640), (488, 626), (578, 626), (578, 735), (497, 708), (484, 704), (473, 693), (468, 681)]
CHALK = [(390, 699.5), (400, 692), (410, 685), (420, 677.5), (430, 670.5), (440, 663), (445, 659.5), (452, 654.5), (460, 649), (470, 643.5), (480, 634.5),
         (490, 626), (502, 618), (516, 618), (500, 630), (490, 637), (480, 644.5), (470, 652), (460, 659.5), (450, 667), (440, 672.5), (430, 681), (420, 689),
         (408, 696.5), (420, 701), (440, 706.5), (450, 710), (470, 715), (490, 720.5), (510, 726.5), (576, 747), (576, 757), (510, 735), (490, 729), (470, 723),
         (450, 718), (440, 714.5), (420, 709), (412, 706), (400, 703.5), (390, 701)]
CHALK_ROUND_MOWER = [(399.5, 707.5), (410, 699), (420, 690), (430, 682), (440, 673), (450, 665), (460, 655.5), (470, 647), (480, 638), (487, 632), (487, 641),
                     (480, 647), (470, 656), (460, 665), (450, 673.5), (440, 682), (430, 690.5), (420, 699.5), (414, 704), (420, 706), (430, 708.5), (440, 711),
                     (450, 713.5), (470, 720), (490, 725), (520, 734), (576, 750), (576, 760), (520, 743), (490, 735), (470, 729), (450, 724), (440, 720),
                     (430, 717.5), (420, 714), (410, 711)]
BENCH_LEFT = [(143, 452.5), (160, 444), (175, 436), (195, 425), (207, 421), (208, 410), (226, 408), (226, 428), (240, 433), (240, 442), (228, 444), (227, 450),
              (235, 455), (261, 463), (263, 466), (228, 485.5), (224.5, 487), (205, 481), (194, 477.5), (165, 469.5), (141, 461.5)]
BENCH_RIGHT = [(276, 391), (300, 378), (340, 372), (362, 372), (366, 377), (371, 380), (371, 388), (388, 392), (395, 396.5), (381, 404.5), (337, 420.5),
               (301, 440), (301, 416), (304, 412), (304, 403), (293, 400), (281, 396)]
SHED_SILL = [(66, 388), (72, 383), (85, 377), (100, 374), (104, 379), (112, 383), (130, 384), (143, 381), (146, 372), (148, 357), (160, 350), (187, 340),
             (190, 348), (200, 350), (212, 349), (217, 345), (219, 335), (221, 331), (236, 324.5), (258, 328.5), (265, 332), (235, 343.5), (210, 355.5),
             (185, 366), (160, 377), (125, 388), (100, 397.5), (72, 407), (66, 404)]
BARREL = [(339.5, 532), (350, 537), (372, 542), (400, 543), (400, 640), (380, 645), (352, 643), (343, 633), (339.5, 612), (337.5, 590), (337.5, 563), (342, 562),
          (342, 553), (338.5, 551), (338.5, 540)]
LID = [(343, 513), (347, 505), (352, 500), (365, 497), (378, 500), (376, 507), (380, 512), (392, 514), (400, 514), (395, 526), (375, 538), (356, 533.5),
       (343, 527.5), (339, 519)]
LID_RIBS = (([(361.5, 520), (367, 516.5), (378, 510.8)], 1.1, (64, 58, 54)), ([(383, 524), (387.8, 513)], 1.1, (64, 58, 54)),
            ([(362.5, 502.5), (378, 506.5)], 1., (70, 64, 60)), ([(345.5, 508), (348, 512.5), (353, 517.5), (361, 521.5)], 1., (66, 60, 56)))


def shed(with_mower):
    on_the_floor = [Sunny(on=([(207, 712), (228, 712), (228, 727), (207, 727)],), grain=(SHED_FLOOR,), leaves=(FALLEN_LEAF,), over=1.33)]
    if with_mower:
        on_the_floor.insert(0, Sunny(on=(SHED_FLOOR,), less=(FALLEN_LEAF, MOWER, CHALK_ROUND_MOWER), over=1.33))
    else:
        on_the_floor.insert(0, Sunny(on=(SHED_FLOOR,), less=(FALLEN_LEAF, CHALK), over=1.33))
        on_the_floor.append(Sunny(on=(CHALK,), sun=214, rim=2, past=0, own=True, tone=(
            [(425, 674), (440, 663), (445, 660), (450, 666), (440, 672.5), (430, 681)], [(425, 703), (470, 715), (470, 722), (425, 710)])))
    return Room(
        patches={
            "floor": tuple(on_the_floor),
            "bench": (Sunny(on=(BENCH_LEFT,), grain=(BENCH_RIGHT,)), Sunny(on=(BENCH_RIGHT,), grain=(BENCH_LEFT,))),
            "barrel": (
                Sunny(on=(BARREL,), past=0, seen=WARMTH, sun=50),
                Sunny(on=(LID,), past=0, seen=WARMTH, sun=58, rim=2, plain=True, redrawn=LID_RIBS)),
            "sill": (Sunny(on=(SHED_SILL,), grain=(BENCH_LEFT, BENCH_RIGHT), sun=185,
                           leaves=(box(76, 383, 108, 401), box(150, 358, 173, 373), box(164, 347, 192, 365), box(223, 325, 252, 342), box(55, 380, 78, 404)),
                           tone=([(195, 350.5), (213, 350.5), (206, 354), (196, 354)], [(158, 348.5), (186, 341), (187, 346), (160, 351)],
                                 [(126, 383), (143, 382), (130, 386)], [(98, 375), (104, 378), (106, 382), (98, 379)])),),
            "reveal": (
                Sunny(on=([(237, 118), (253.5, 118), (253.5, 326), (250, 326.5), (237, 322)],), sun=136, own=True, tone=(
                    [(237, 118), (253, 118), (253, 138)], [(238, 167), (253, 188), (253, 199), (238, 179)], [(238, 236), (253, 256), (253, 268), (238, 248)])),
                Sunny(on=([(260, 130), (267.5, 118), (267.5, 329), (260, 329)],), over=1.15))},
        slides=("floor", "bench", "reveal"),
        panes={"glass": (
            [[(46, 302), (46, 178), (51, 169), (58, 157), (67, 143), (77, 130), (88, 119), (108, 111.5), (140, 103.3), (155.4, 97.8), (167, 92.8), (226.3, 72.5),
              (226.3, 313.5), (224, 315), (222, 330), (184, 329.3), (166.5, 334.7), (166, 338), (155.4, 338.5), (145.5, 343.3), (142, 333), (138, 331), (99, 335.5),
              (95.3, 343), (95.3, 349), (98, 355), (100, 358.8), (70, 369.3), (60, 373), (46, 372)]],
            [upright(100.3, 107.9, 90, 290), upright(155.4, 166.5, 80, 345), across((60, 216, 225), (107.9, 199.3, 208.6), (155.4, 184.6, 192.2),
             (166.5, 180.2, 188.8), (228, 160.6, 168.8)), across((40, 292.4, 301), (100, 275.8, 284), (155.4, 257, 264.6), (166.5, 253.6, 261.4),
             (228, 233.8, 241.6)), upright(226.3, 230.5, 72, 313)], (BUNCH, LAVENDER_POT))})


# Before the shed's window: the jug's flowers, the pot of lavender, and the boxes the ivy hangs in.
BUNCH = [(74, 312), (72, 306), (75, 302), (80, 300), (84, 296), (82, 292), (86, 287), (91, 281), (97, 280.5), (101, 279.5), (106, 283), (108, 284), (110, 279),
         (115, 273.5), (122, 270), (130, 270.5), (138, 272.5), (141.5, 279), (142, 284), (147, 283), (152, 280.8), (157, 282.5), (161, 286), (164.5, 288),
         (163, 292), (167, 294), (170.5, 299), (171.5, 306), (168, 311), (169, 315), (166, 319), (160, 323.5), (156, 320), (151, 322.5), (150, 333), (145, 333.5),
         (140, 331), (120, 334), (104, 334), (95, 336), (87, 338), (86, 332), (91, 329), (83, 329), (77, 325), (74.5, 318)]
LAVENDER_POT = [(181.5, 309), (184, 306.5), (221, 306.5), (224, 309), (223, 321), (219, 350), (190, 350), (183, 321)]
LAVENDER = [(170, 302), (169, 284), (175, 266), (186, 260), (196, 250), (206, 254), (214, 252), (228, 266), (228, 312), (181, 312)]
IVY = ((95, 106, 131, 143), (127, 118, 152, 144), (111, 132, 145, 167), (128, 98, 151, 133), (149, 98, 187, 136), (158, 80, 190, 102), (196, 70, 230, 106),
       (221, 80, 240, 112), (44, 100, 124, 192), (44, 186, 112, 239), (44, 230, 86, 263), (44, 250, 66, 282), (40, 292, 66, 314), (40, 300, 58, 376), (50, 328, 72, 376))

# In pixels of plate_loc_hardware. The jug of dried flowers stands before the window, the workbench on the sunny floor.
HARDWARE = Room(
    patches={
        "floor": (Sunny(on=([(597, 388.5), (625, 388.5), (641, 386), (655, 390.5), (672, 392.5), (690, 390), (704, 382), (712, 378.5), (745, 378.5), (757, 371),
                             (765, 372), (802.3, 378), (802.3, 470), (790, 480), (735, 482), (712, 476), (680, 489), (640, 500), (600, 500), (585, 480),
                             (585, 421), (596.5, 412), (596.5, 402), (590, 395)],), over=1.3),),
        "reveal": (Sunny(on=([(717, 60), (739, 45), (739, 170), (736.5, 171), (735, 175), (731, 179), (727, 182.5), (725.5, 187), (728, 196), (733, 202),
                              (739, 207), (739, 226), (722, 234.5), (717, 236)],), grain=([(706, 75), (715, 75), (715, 230), (706, 230)],), sun=165),),
        "sill": (Sunny(on=([(719.5, 237.5), (738, 229), (749, 230), (750, 239), (753, 245.5), (763, 249.5), (776, 249), (784, 244), (787, 238), (793, 237),
                            (850, 251), (888, 262), (888, 272), (880, 277), (858, 276.5), (850, 275), (838, 271.5), (828, 271), (817, 268), (812, 265),
                            (800, 261.5), (791, 261), (778, 257.5), (770, 255), (760, 251.5), (740, 247.5), (732, 244.5), (720, 242.5)],),
                       grain=([(737, 249), (760, 256), (789, 263), (789, 271), (760, 264), (737, 258)],
                              [(795, 265), (815, 271), (836, 274), (836, 282), (815, 280), (795, 274)]), sun=182, own=True, rim=2,
                       tone=([(797, 258), (810, 248), (814, 249), (802, 259)], [(841, 272), (855, 260), (860, 262), (846, 273)],
                             [(722, 246), (740, 250), (760, 254), (790, 262), (790, 266), (722, 250)])),)},
    slides=("floor", "reveal"),
    panes={"glass": (
        [[(752.8, 40.3), (887.9, 76.5), (888.3, 162), (889.5, 164.5), (888.3, 167), (888.3, 198), (889.3, 200), (888.3, 202), (888.3, 246.8), (855.8, 237.8),
          (848.5, 236.3), (808.8, 226.5), (801.5, 223.3), (790, 220.3), (791.3, 213), (789, 208), (784.5, 205.5), (787, 204.8), (796, 203), (797, 199),
          (801.3, 195), (801.3, 190), (798.8, 187), (798, 181), (791, 174.3), (789, 174), (789.3, 167), (785, 161), (778, 158.2), (770, 160), (765.5, 164),
          (763.3, 170.5), (752.8, 170)], [(781.5, 209.5), (786, 208.8), (788, 212), (787.5, 218), (785.5, 220), (781.5, 218.5)]],
        [upright(801.5, 808.8, 30, 260), upright(848.5, 855.8, 30, 260),
         across((750, 91.5, 97.8), (801.5, 103.5, 110.6), (855.8, 119, 126.3), (890, 127.3, 136.2)),
         across((750, 147.4, 154.2), (801.5, 160.2, 168), (855.8, 175.8, 182.6), (890, 184.3, 191.2))])})

# In pixels of plate_loc_grocery. The sun reaches the floor in three places, between the counter and the shelves.
GROCERY = Room(
    patches={
        "floor": (Sunny(on=([(300, 575.5), (340, 561), (380, 545), (420, 528.5), (450, 516.5), (470, 512), (545, 520), (545, 545), (535, 560), (505, 575),
                             (470, 590), (440, 606), (400, 618), (375, 618), (361, 612), (361, 609), (349, 606), (330, 599.5), (316, 594.5), (306, 590.5),
                             (296, 586.5), (290, 583.5)],), over=1.28),),
        "aisle": (Sunny(on=([(592, 309), (600, 305), (604, 310), (616, 309), (617, 302), (630, 298), (645, 301), (655, 300), (667, 299), (678, 299), (690, 298),
                             (712, 292), (742, 296), (742, 310), (722, 318.5), (700, 327.5), (682, 335), (668, 340), (640, 340), (612, 330), (594, 316)],),
                        grain=([(742, 300), (775, 300), (775, 290), (742, 290)], [(580, 312), (600, 318), (640, 345), (640, 350), (580, 350)]), over=1.28,
                        leaves=(box(598, 300, 622, 312), box(620, 290, 646, 302), box(648, 300, 664, 310), box(678, 296, 696, 308))),),
        "stall": (Sunny(on=([(894.5, 378), (930, 378), (958, 386), (960, 393), (980, 397), (1000, 402), (1040, 410), (1040, 427), (1010, 437), (990, 443),
                             (986, 443.5), (983, 442), (979, 447), (972, 454), (968, 462), (930, 462), (894.5, 452)],), over=1.28),),
        "reveal": (Sunny(on=([(844.5, 22), (866, 22), (866, 134), (856, 143), (852, 146.5), (845, 148.5)],), sun=172,
                         grain=([(846, 16), (866, 16), (866, 30), (846, 26)], [(817, 60), (842, 60), (842, 78), (828, 80), (817, 90)],
                                [(820, 97), (842, 97), (842, 117), (828, 118), (820, 125)]),
                         tone=([(845, 54), (866, 32), (866, 40), (845, 61)], [(845, 90), (866, 68), (866, 76), (845, 97)],
                               [(845, 125), (866, 103), (866, 111), (845, 131)])),),
        "sill": (Sunny(on=([(846, 149.5), (852, 147.5), (868, 141.5), (879, 146), (912, 154), (945, 163.5), (970, 170.5), (969, 178), (965, 183), (961.5, 188.5),
                            (953, 184), (945, 182.5), (930, 178), (915, 174), (908, 170.5), (891, 165.5), (884, 162.5), (875, 160), (862, 156), (852, 153)],),
                       grain=([(832, 153), (860, 160), (890, 169), (918, 177), (950, 186), (950, 196), (918, 188), (890, 180), (860, 171), (832, 164)],),
                       tone=([(863, 153.5), (880, 147.5), (884, 149), (868, 157)], [(893, 162.5), (911, 153.5), (915, 155), (897, 165)],
                             [(923, 171.5), (940, 162.5), (944, 164), (927, 174)]), sun=175, own=True, rim=2),)},
    slides=("floor", "aisle", "stall", "reveal"),
    panes={"glass": ([[(880.3, 20.2), (1003, 54.2), (1003, 155.5), (987, 161.5), (979.3, 159.5), (880.3, 134)]],
                     [upright(907.8, 912.8, 10, 170), upright(939.5, 947.3, 10, 170), upright(974, 979.3, 10, 170), across((878, 53.4, 58.2), (1005, 90, 95)),
                      across((878, 92.2, 97.7), (1005, 130, 134.5))])})

# In pixels of plate_loc_post. Before the counter the sun falls on both sides of the front tyre, and between the spokes.
POST_FLOOR = [(600, 368), (620, 368.5), (640, 368.5), (655, 367), (672, 365), (688, 362.5), (693, 357), (700, 352), (735, 347), (752, 353), (765, 354), (790, 358),
              (800, 366), (795, 375), (775, 388), (762, 397), (745, 402), (735, 409), (726, 416), (716, 414.5), (705, 419.5), (692, 426.5), (680, 433.5),
              (670, 439), (660, 444.5), (651, 449.5), (640, 455), (610, 455), (595, 440), (606, 428), (606, 415), (615, 400), (615, 388), (600, 378)]
ROUND_TYRE = [(600, 655), (608, 662.5), (614.5, 672), (619, 683), (622.5, 695), (624.7, 707), (625, 718), (623.5, 731), (620, 743), (614.5, 754), (607, 765),
              (598, 775), (589, 784), (580, 792), (640, 792), (668, 783), (690, 768), (715, 752), (733, 738), (742, 728), (740, 715), (725, 706), (719, 701),
              (707, 690), (704, 684), (706, 682), (716, 676), (714, 664), (690, 650), (640, 648)]
BY_COUNTER = [(560, 436), (600, 436), (650, 440), (650, 449), (647, 451), (640, 455), (634, 459), (628, 463), (622, 466.5), (618, 469), (616.3, 474), (616.3, 480),
              (619, 484), (623.5, 486.5), (624, 490), (627.5, 492), (627.5, 497), (612, 494), (596, 491), (580, 496.5), (560, 490)]
POST = Room(
    patches={
        "floor": (Sunny(on=(POST_FLOOR,), over=1.3), Sunny(on=(BY_COUNTER,), over=1.24, grain=(POST_FLOOR, ROUND_TYRE))),
        "street": (Sunny(on=(ROUND_TYRE,), over=1.3),),
        "spokes": (
            Sunny(on=([(552, 692), (560, 682), (604, 682), (609, 703), (610, 716), (609, 728), (605, 741), (598, 754), (589, 765), (578, 773), (566, 779),
                       (552, 781), (540, 781), (525, 777), (512, 769), (500, 757), (520, 745), (538, 730), (545, 724), (556, 716), (557, 705), (553, 698)],),
                  over=1.3, own=True, rim=1, ink_everywhere=True, ink=.75, grain=(ROUND_TYRE,)),
            Sunny(on=([(389, 622), (396, 636), (401, 652), (410, 655), (418, 655.5), (428, 654), (436, 650.5), (443, 645.5), (449, 639.5), (453, 634), (458, 626),
                       (462, 620), (440, 612), (400, 612)],), over=1.24, past=0, grain=(BY_COUNTER, POST_FLOOR))),
        "racks": (Sunny(on=([(205, 447), (216, 436), (240, 427.5), (262, 419), (274.5, 414.5), (274.5, 443), (270, 447), (269, 456), (262, 468), (252, 468),
                             (251, 462), (222, 455.5), (205, 463)], [(284, 411), (289.3, 409.5), (289.3, 439), (284, 441)]), over=1.3, grain=(POST_FLOOR,)),),
        "reveal": (Sunny(on=([(632.5, 26), (655.5, 26), (655.5, 160), (650, 164), (632.5, 169.5)],), sun=150, own=True, ink_everywhere=True, ink=.8, tone=(
            [(634, 62), (655, 48), (655, 58), (634, 72)], [(634, 100), (648, 95), (655, 106), (655, 111), (634, 126)])),),
        "sill": (Sunny(on=([(628.5, 169.5), (645, 167), (657, 163.5), (663, 160.5), (690, 169), (700, 174), (720, 177.5), (735, 182), (752, 188), (775, 193),
                            (800, 200), (820, 205), (838, 210), (855, 217.5), (855, 231), (820, 222), (785, 212.5), (750, 203.5), (735, 199.5), (715, 194.5),
                            (694, 188.5), (660, 179.5), (628.5, 171.5)],), sun=175, own=True, rim=2,
                       leaves=(box(651, 163, 663, 173), box(664, 162, 692, 178), box(688, 171, 736, 187), box(783, 200, 803, 211), box(805, 199, 822, 214),
                               box(823, 205, 855, 226)),
                       grain=([(632, 176), (660, 184), (690, 192), (690, 199), (660, 191), (632, 183)], [(702, 196), (732, 204), (732, 212), (702, 204)]),
                       tone=([(745, 199), (752, 193), (762, 195), (752, 202)], [(790, 198), (812, 205), (808, 209), (795, 203)])),)},
    slides=("floor", "street", "racks", "reveal"),
    panes={"glass": (
        [[(666.7, 0), (715.3, 14), (759, 25.5), (772.4, 30), (813.3, 43.5), (855, 65), (855, 204), (666.7, 155)]],
        [upright(715.3, 720.7, 0, 210), upright(759, 772.4, 0, 210), upright(813.3, 818.7, 0, 210),
         across((664, 47.2, 52.2), (715.3, 57.7, 63.3), (759, 67.4, 72.9), (772.4, 72.1, 77.9), (855, 90.7, 95.7)),
         across((664, 99, 104.4), (715.3, 111.7, 116.3), (759, 121.7, 126.9), (772.4, 126.4, 131.1), (813.3, 134.8, 140.2), (855, 145, 150))])})

# In pixels of plate_loc_police. The cell has a window of its own; the sun by the post on the left comes in at the door.
POLICE_FLOOR = [(440, 466), (475, 462), (540, 464), (575, 472), (612, 481), (602, 488.5), (590, 495.5), (581, 502), (579, 508), (579.3, 514), (585.5, 522),
                (586.5, 545), (565, 541), (520, 540), (480, 530), (462, 527), (458, 523), (444, 520), (441, 505), (434, 497), (430, 488)]
RUG = [(500, 674), (530, 659.5), (541, 661.5), (560, 666), (570, 668.3), (600, 675.3), (620, 680.3), (640, 685.3), (660, 690), (690, 698), (690, 720), (500, 720)]
POLICE = Room(
    patches={
        "cell": (Sunny(on=([(905, 350), (930, 340), (955, 330), (985, 331), (1040, 342), (1051, 350), (1051, 396), (1010, 407), (985, 409), (965, 410), (945, 403),
                            (928, 400), (918, 405), (908, 418), (893, 430), (880, 438), (860, 434), (840, 430), (820, 424), (840, 411), (862, 397), (880, 386.5),
                            (880, 372)],), over=1.3, own=True, ink_everywhere=True, rim=2),),
        "ledge": (Sunny(on=([(998, 150), (1009, 145.5), (1025, 148), (1048.8, 152.5), (1048.5, 159), (1030, 156.5), (1015, 153.5)],), sun=150, own=True,
                        plain=True, rim=2),),
        "counter": (Sunny(on=([(540, 598), (560, 603), (575, 612), (586, 616), (586, 628), (584, 634), (584, 648), (592, 656), (598, 662.5), (620, 668.5),
                               (645, 675), (668, 682), (690, 687), (690, 699), (675, 696), (655, 690), (630, 683.5), (600, 676.5), (580, 671.5), (560, 667),
                               (545, 663.5), (530, 659), (518, 655), (506, 645), (508, 632), (520, 620), (533, 608)],), less=(RUG,), sun=168, own=True,
                          ink_everywhere=True, ink=.68, grain=(POLICE_FLOOR,)),),
        "floor": (Sunny(on=(POLICE_FLOOR,), over=1.3),),
        "door": (Sunny(on=([(182, 695), (200, 697), (240, 702), (270, 718), (288, 733), (320, 742), (345, 748), (360, 770), (385, 786), (400, 792), (182, 792),
                            (182, 752), (188, 750), (192, 745), (192, 738), (189, 733), (182, 732)],),
                       less=(box(295, 715, 322, 734), [(184, 781), (191, 773), (199, 779), (199, 793), (184, 793)],
                             [(201, 788), (209, 782), (217, 787), (217, 793), (201, 793)]),
                       leaves=(box(197, 729, 226, 749), box(243, 771, 269, 792), [(182, 749), (232, 749), (245, 765), (262, 780), (262, 793), (182, 793)]),
                       over=1.3, grain=(POLICE_FLOOR,)),),
        "reveal": (
            Sunny(on=([(327.8, 100), (334.7, 100), (334.7, 221), (332, 221), (327.8, 210)],), sun=145, own=True, tone=(
                [(328, 112), (334.7, 121), (334.7, 130), (328, 122)], [(328, 162), (334.7, 168), (334.7, 180), (328, 172)])),
            Sunny(on=([(339.3, 62), (348.8, 55), (348.8, 228.5), (339.3, 221)],), sun=178, own=True, tone=(
                [(339.3, 62), (348.8, 56), (348.8, 105), (339.3, 97)], [(340, 124), (348.8, 134), (348.8, 147), (340, 134)],
                [(340, 170), (348.8, 180), (348.8, 192), (340, 182)]))),
        "sill": (Sunny(on=([(223.5, 259.5), (235, 255), (260, 246), (290, 234), (305, 226), (322, 218.5), (335, 223), (345, 227), (344, 230), (339, 235), (330, 240),
                            (316, 245), (309, 247.5), (295, 252), (283, 259), (271, 264.5), (250, 272), (235, 279), (223.5, 283)],), sun=175, own=True, rim=2,
                       grain=(POLICE_FLOOR,), tone=([(262, 262), (270, 247), (276, 246), (276, 262)], [(300, 245), (296, 238), (302, 236), (312, 245)],
                                                    [(240, 270), (228, 262), (233, 259), (246, 270)])),)},
    slides=("cell", "counter", "floor", "door", "reveal"),
    panes={
        "glass": ([[(195, 123.1), (310.6, 75), (310.6, 208.8), (222, 248), (216.3, 246.5), (195, 238.5)]],
                  [upright(216.3, 222, 70, 255), upright(246.3, 256, 70, 255), upright(281.9, 287.5, 70, 255), across((193, 158.3, 166.4), (312, 110.8, 118.2)),
                   across((193, 210.6, 216.8), (312, 160, 167.5))]),
        "cell": ([[(1013.2, 96.5), (1048.5, 102), (1048.7, 149.5), (1013, 142.9)]],
                 [upright(1021, 1026.5, 90, 155), upright(1035.3, 1040.8, 90, 155), across((1012, 120.3, 127.6), (1050, 127, 134.2))])})

ROOMS = {"townhall": TOWNHALL, "garage": GARAGE, "shed": shed(False), "shed_mower": shed(True), "hardware": HARDWARE, "grocery": GROCERY, "post": POST, "police": POLICE}


# ---------------------------------------------------------------- the panes

def pane(outlines, bars, others=()):
    cover = drawn(outlines, .6)
    for points in (*bars, *others):
        cover = cover * (1 - area(SIZE, points, .6)[..., 0])
    return cover


def with_lit_edges(cover, picture, where=1.):
    """The same panes with the edges of the bars that take the light of the street: they go dark when it does."""
    bright = smooth((picture @ np.float32(GREY) - 105) / 60)
    return np.maximum(cover, blurred(fat(cover > .5, 2).astype(np.float32), .6) * bright * where)


def unhidden(cover, picture):
    """The shed's panes without the ivy and the lavender, which are too fine to be outlined: they are told by their colours."""
    blue, green, red = (blurred(picture[..., c], .5) for c in range(3))
    light = .114 * blue + .587 * green + .299 * red
    # The ivy and its ink hold next to no blue, and the haze over the village always does.
    cover = cover * (1 - drawn([box(*b) for b in IVY]).round() * (1 - smooth((blue - 58) / 32)))
    # The sprigs are the only purple there is.
    cover = cover * (1 - drawn([LAVENDER], .6) * np.maximum(1 - smooth((green - blue - 20) / 24), 1 - smooth((light - 75) / 25)))
    # Crumbs narrower than the tooth of a leaf are its veins, not the village.
    _, labels, stats, _ = cv2.connectedComponentsWithStats((cover > .35).astype(np.uint8), connectivity=4)
    whole = stats[:, cv2.CC_STAT_AREA] >= 14
    whole[0] = False
    return cover * cv2.dilate(whole[labels].astype(np.uint8), np.ones((3, 3)))


def seen_through_boards():
    """What shows of the window and of its sunny sill through the frame of the emptied boards, which tools/searched-boards.py
    painted in the same morning. The rest of that picture is in the shade already."""
    trace = cv2.imread(str(ROOT / "src/assets/searched-boards.webp"))
    picture = np.zeros((*SIZE, 3), np.float32)
    left, top = BOARDS_AT
    picture[top:top + trace.shape[0], left:left + trace.shape[1]] = trace
    return drawn(THROUGH_BOARDS, .6) * smooth((picture @ np.float32(GREY) - 130) / 45)


# ---------------------------------------------------------------- the sheet

def carried_on(values, known, reach):
    """Each pixel out of what is `known` takes the value of the nearest that is, up to `reach` pixels away."""
    far, labels = cv2.distanceTransformWithLabels((~known).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    at = np.zeros(labels.max() + 1, np.float32)
    at[labels[known]] = values[known]
    return at[labels] * (far <= reach)


def shape_of_sun(picture, shade, ground, leaves):
    """Where the sun lies, as a shape: whole under the leaves fallen in it, and carried on a little behind what stands
    before it."""
    light = lambda a: a @ np.float32(GREY)
    gain = np.log((light(picture) + 9) / (light(shade) + 9))
    full = np.percentile(gain[gain > .12], 60)
    shape = smooth((gain / full - .45) / .45).astype(np.float32)
    bare = ~fat(leaves, 2)
    shape = np.where(bare, shape, spread(shape[..., None], (bare & ground).astype(np.float32), (2, 4, 8, 16))[..., 0])
    return blurred(carried_on(shape, thin(ground, 2), BEHIND), .4)


def run_everywhere(light, shape):
    """The light the sun puts on a surface, as if it lay all over it: run smoothly on from where it was painted in full.
    It has no drawing in it, so it is kept COARSE times smaller than the painting."""
    sure = cv2.erode(shape, disc(2))[..., None]
    filled, done = np.zeros_like(light), np.zeros_like(sure)
    for reach in (4, 9, 18, 40):
        share = blurred(sure, reach)
        here = np.clip(share / .15, 0, 1) * (1 - done)
        filled += blurred(light * sure, reach) / (share + 1e-4) * here
        done += here
    down, right = (-n % COARSE for n in sure.shape[:2])
    filled = np.pad(filled, ((0, down), (0, right), (0, 0)), "edge")
    return cv2.resize(filled, None, fx=1 / COARSE, fy=1 / COARSE, interpolation=cv2.INTER_AREA)


def levels(mask, n):
    """A mask in `n` steps: no one sees them, and the sheet is half as heavy."""
    return np.round(mask * n) / n


def add_mask(sheet, name, mask, window=np.s_[:, :]):
    top, left = window[0].start or 0, window[1].start or 0
    mask = mask[window][..., None].astype(np.float32)
    sheet.add(name, np.full(mask.shape[:2] + (3,), 255, np.float32), mask, left, top)


def patch(sheet, name, picture, zones, slides):
    shade, holes, leaves = picture, np.zeros(SIZE, bool), np.zeros(SIZE, bool)
    for zone in zones:
        one, hole, leaf = sun_off(picture, zone)
        shade = np.where(hole[..., None], one, shade)
        holes |= hole
        leaves |= leaf
    ground = inside([points for zone in zones for points in zone.on]) & ~inside([points for zone in zones for points in zone.less])
    ys, xs = np.nonzero(holes)
    top, left = (max(0, int(v.min()) - BEHIND) for v in (ys, xs))
    window = np.s_[top:int(ys.max()) + BEHIND, left:int(xs.max()) + BEHIND]
    sheet.add(f"{name}-shade", shade[window], blurred(fat(holes, 1).astype(np.float32), .6)[window][..., None], left, top)
    bare = ground & ~fat(leaves, 1)
    inwards = np.pad(bare, 1)
    inwards = cv2.distanceTransform(inwards.astype(np.uint8), cv2.DIST_L2, 5)[1:-1, 1:-1]
    add_mask(sheet, f"{name}-ground", levels(np.clip(inwards / CALM, 0, 1), 7), window)
    if slides:
        shape = shape_of_sun(picture, shade, ground, leaves)
        add_mask(sheet, f"{name}-sun", levels(shape, 7), window)
        everywhere = run_everywhere(np.maximum(picture - shade, 0)[window], (shape * thin(bare, 2))[window])
        sheet.add(f"{name}-light", everywhere, np.ones(everywhere.shape[:2] + (1,), np.float32), left, top)
        sheet.fine[f"{name}-light"] = 1 / COARSE
    return shade, holes


def bake(name, folder):
    room = ROOMS[name]
    original = RAW / f"plate_loc_{name}.png" if name != "garage" else ROOT / "art/concepts/15-neighbor-garage-interior.png"
    picture = plated(read(original)).clip(0, 255)
    sheet, out = Sheet(512), picture.copy()
    for part, zones in room.patches.items():
        shade, holes = patch(sheet, part, picture, zones, part in room.slides)
        out[holes] = shade[holes]
    for part, (outlines, bars, *others) in room.panes.items():
        cover = pane(outlines, bars, *others)
        if name.startswith("shed"):
            cover = with_lit_edges(unhidden(cover, picture), picture, drawn(bars, .6))
        else:
            cover = with_lit_edges(cover, picture)
        add_mask(sheet, part, levels(cover, 15))
        out = np.where((cover > .5)[..., None] & bool(folder), out * .6 + np.float32([255, 90, 160]) * .4, out)
    if name == "townhall":
        add_mask(sheet, "boards-seen", levels(seen_through_boards(), 15))
    published(f"{name}_sun", sheet, LAYOUT, part=name, quality=86)
    if folder:
        look(folder, name, np.hstack([picture[66:787], out[66:787]]))


if __name__ == "__main__":
    words = sys.argv[1:]
    where = words.index("--look") if "--look" in words else len(words)
    for chosen in [w for w in words[:where] if w in ROOMS] or ROOMS:
        bake(chosen, words[where + 1] if where + 1 < len(words) else None)
