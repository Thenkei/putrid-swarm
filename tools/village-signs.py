"""What the week changes on the village map, each piece painted on the map's own painting and lifted off it.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/village-signs.py [NAME ...] [--look DIR]

  truck      Gérard's breakdown truck before the garage, and the marks it leaves when he is out on the road
  trail      the way of the mower out of its hut, through the hedge and onto the lane; crooked is its first stripe
  daisies    the flowers of tools/shed-daisies.py on the grass before that hut: fresh, faded, and the row made whole
  shop       the boards over the grocery's window, those of the station's (station), its emptied crates (crates)
  rack       the hardware store without its timber
  letters    the round of la Factrice all over the road, and three letters the wind still has
  chairs     the chairs of the hall brought out on the square
  beacon     what the blue light of the chief's car reaches
  home, police, hall, post    windows thrown open, and who leans there: the portraits, drawn again at that size
  gerard     the Gérard of the road, before his bench
  hour, minute, print         the hands of the clock and Hugo's soles, which the game turns as it lays them

Writes src/render/village-signs.webp and, for src/render/village-signs.ts, the place of each piece in village-signs.json.
With --look, nothing is written for the game: DIR gets the map with these signs on it (plate.png) and each of them at the
size it was painted (NAME-fine.png).
"""
import argparse
import json
from importlib import import_module

import cv2
import numpy as np
from PIL import Image

from retouch import RAW, ROOT, area, curve, over, plated, read

# Every sign is painted on the map's own painting, `FINE` pixels for one of its own, and taken down with it: its ink, its
# grain and its softness are then those of what stands next to it.
FINE = 8
PLATE = 1280 / 1536
FINER = 2  # pixels of a loose piece to one of the plate
SHEET = 512
MAP = read(RAW / "plate_map.png")
MATERIALS = read(RAW / "wagon_materials.png")
INK = (15, 18, 24)
LIGHT = (176, 226, 255)
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))
bgr = lambda r, g, b: np.array((b, g, r), np.float32)


class Paint:
    """A window of the map, `box` in the pixels of its painting, painted `FINE` times as large. It keeps what is laid and
    what still shows of the map through it apart, so that a sign can be lifted off the picture it was painted on."""

    def __init__(self, box, seed=1):
        self.left, self.top, self.wide, self.high = box
        self.size = self.wide * FINE, self.high * FINE
        self.rng = np.random.default_rng(seed)
        self.paint = np.zeros((self.size[1], self.size[0], 3), np.float32)
        self.through = np.ones_like(self.paint)

    def grid(self):
        """Where each column and each row of the window is on the map."""
        return (self.left + (np.arange(self.size[0], dtype=np.float32)[None, :, None] + .5) / FINE,
                self.top + (np.arange(self.size[1], dtype=np.float32)[:, None, None] + .5) / FINE)

    def fine(self, points):
        return (np.array(points, np.float64).reshape(-1, 2) - (self.left, self.top)) * FINE

    def mask(self, points, soft=.12):
        """The inside of an outline."""
        flat = np.zeros(self.size[::-1], np.uint8)
        cv2.fillPoly(flat, [np.round(self.fine(points) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
        return cv2.GaussianBlur(flat, (0, 0), max(soft * FINE, .5)).astype(np.float32)[..., None] / 255

    @staticmethod
    def touched(mask):
        """The part of the picture a mask reaches: nothing outside it needs working out."""
        rows, columns = np.flatnonzero(mask.any((1, 2))), np.flatnonzero(mask.any((0, 2)))
        return np.s_[rows[0]:rows[-1] + 1, columns[0]:columns[-1] + 1] if len(rows) else np.s_[:0, :0]

    def lay(self, paint, mask):
        at = self.touched(mask)
        paint = np.asarray(paint, np.float32)
        self.paint[at] = over(self.paint[at], paint[at] if paint.ndim == 3 else paint, mask[at])
        self.through[at] *= 1 - mask[at]

    def dim(self, mask, tone):
        """Shade laid as the painting lays it: what is under it keeps its drawing, in a darker and cooler light."""
        at = self.touched(mask)
        left = 1 - mask[at] * (1 - np.array(tone, np.float32))
        self.paint[at] *= left
        self.through[at] *= left

    def pen(self, points, width, colour=INK, ends=(.5, .5), strength=1., wobble=.1, smooth=False):
        """A line drawn by hand: not quite even, and thinner at both ends."""
        path = curve(points) if smooth else np.array(points, np.float64).reshape(-1, 2)
        along = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
        steps = max(3, int(along[-1] / .7))
        s = np.linspace(0, along[-1], steps)
        x, y = np.interp(s, along, path[:, 0]), np.interp(s, along, path[:, 1])
        knots = max(3, int(along[-1] / 5) + 2)
        drift = lambda size: np.interp(np.linspace(0, 1, steps), np.linspace(0, 1, knots), self.rng.normal(0, size, knots))
        t = s / max(along[-1], 1e-6)
        press = np.minimum(1, ends[0] + (1 - ends[0]) * t / .18) * np.minimum(1, ends[1] + (1 - ends[1]) * (1 - t) / .18)
        press = press * (1 + drift(.2))
        fine = self.fine(np.stack([x + drift(wobble), y + drift(wobble)], 1))
        self.dab(fine, width * FINE, lambda flat, spots: [
            cv2.line(flat, tuple(map(int, a)), tuple(map(int, b)), 255, max(1, round(float(width * w * FINE))), cv2.LINE_AA, 4) for a, b, w in zip(spots, spots[1:], press)], colour, strength)

    def dab(self, fine, reach, draw, colour, strength=1., soft=1.2):
        """Draws in the small window round these points only."""
        reach = int(reach) + 6
        (l, t), (r, b) = np.floor(fine.min(0)).astype(int) - reach, np.ceil(fine.max(0)).astype(int) + reach
        l, t, r, b = max(l, 0), max(t, 0), min(r, self.size[0]), min(b, self.size[1])
        if r <= l or b <= t:
            return
        flat = np.zeros((b - t, r - l), np.uint8)
        draw(flat, np.round((fine - (l, t)) * 16).astype(np.int32))
        mask = cv2.GaussianBlur(flat, (0, 0), soft).astype(np.float32)[..., None] / 255 * strength
        at = np.s_[t:b, l:r]
        self.paint[at] = over(self.paint[at], colour, mask)
        self.through[at] *= 1 - mask

    def blob(self, points, colour, strength=1.):
        """A small shape of one colour."""
        self.dab(self.fine(points), 0, lambda flat, spots: cv2.fillPoly(flat, [spots], 255, cv2.LINE_AA, 4), colour, strength)

    def stick(self, picture, matrix, tone=1., strength=1.):
        """Lays a cut-out (its last channel is where it is), `matrix` taking its pixels to the map's."""
        alpha = picture[..., 3:] / 255
        corners = np.array([(0, 0), (picture.shape[1], 0), (picture.shape[1], picture.shape[0]), (0, picture.shape[0])])
        spots = self.fine(corners @ np.array(matrix)[:, :2].T + np.array(matrix)[:, 2])
        (l, t), (r, b) = np.floor(spots.min(0)).astype(int), np.ceil(spots.max(0)).astype(int)
        l, t, r, b = max(l, 0), max(t, 0), min(r, self.size[0]), min(b, self.size[1])
        place = np.array(matrix, np.float64) * FINE
        place[:, 2] += -np.array((self.left, self.top)) * FINE - (l, t)
        flat = cv2.warpAffine(np.dstack([picture[..., :3] * alpha, alpha]).astype(np.float32), place, (r - l, b - t), flags=cv2.INTER_LINEAR)
        mask = flat[..., 3:].clip(0, 1) * strength
        at = np.s_[t:b, l:r]
        self.paint[at] = self.paint[at] * (1 - mask) + flat[..., :3] * tone * strength
        self.through[at] *= 1 - mask

    def skin(self, swatch, corners, source=None):
        """A piece of painted surface laid on a face, by its four corners: far left, far right, near right, near left.
        `source` is where it is taken, the four sides of a rectangle or the four corners of what was painted."""
        h, w = swatch.shape[:2]
        l, t, r, b = source if source is not None else (0, 0, w, h)
        around = (l, t, r, b) if np.ndim(l) else ((l, t), (r, t), (r, b), (l, b))
        matrix = cv2.getPerspectiveTransform(np.float32(around), np.float32(self.fine(corners)))
        return cv2.warpPerspective(cv2.GaussianBlur(swatch, (0, 0), .8), matrix, self.size, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

    def noise(self, grain, seed, across=1.):
        """Uneven all over, in spots `grain` of the map's pixels wide."""
        rng = np.random.default_rng(seed)
        small = rng.normal(0, 1, (int(self.high / grain) + 3, int(self.wide / grain / across) + 3)).astype(np.float32)
        return cv2.resize(small, self.size, interpolation=cv2.INTER_CUBIC)[..., None]

    def done(self):
        """What was laid and what shows through, at the size of the painting, with the painting's own grain on what is new."""
        paint, through = (cv2.resize(x, (self.wide, self.high), interpolation=cv2.INTER_AREA) for x in (self.paint, self.through))
        grain = cv2.GaussianBlur(np.random.default_rng(7).normal(0, 1, paint.shape[:2]).astype(np.float32), (0, 0), sigmaX=.75, sigmaY=.45)[..., None]
        return (paint * (1 + .075 * grain / grain.std() * .8)).clip(0, 255), through


class Solid:
    """Things with three measures seen as the map sees them: `along` and `across` on the ground, `up`, in metres."""

    def __init__(self, spot, scale, yaw, middle, sink=.33, far=18.):
        self.spot, self.scale, self.middle, self.far = np.array(spot, np.float64), scale, middle, far
        self.c, self.s = np.cos(np.radians(yaw)), np.sin(np.radians(yaw))
        self.sink, self.rise = sink, np.sqrt(1 - sink * sink)

    def __call__(self, *points):
        x, w, z = np.array(points, np.float64).reshape(-1, 3).T
        x, w = x - self.middle[0], w - self.middle[1]
        near = x * self.s - w * self.c
        k = self.scale / (1 - near / self.far)
        out = np.stack([self.spot[0] + k * (x * self.c + w * self.s), self.spot[1] + k * (near * self.sink - z * self.rise)], 1)
        return out if len(out) > 1 else out[0]

def piece(left, top, wide, high):
    """A piece of the map's own painting, as large as it is painted on here."""
    return cv2.resize(MAP[top:top + high, left:left + wide], (wide * FINE, high * FINE), interpolation=cv2.INTER_CUBIC)


def beside(p, points, flat=.45):
    """For each point of the window, how far it is along a path on the ground and how far to its right, in the map's
    pixels. `flat` is how much a circle on the ground is squashed."""
    path = curve(points) * (1, 1 / flat)
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
    even = np.arange(0, along[-1], 1.5)
    path = np.stack([np.interp(even, along, path[:, i]) for i in (0, 1)], 1)
    ahead = np.gradient(path, axis=0)
    ahead /= np.hypot(*ahead.T)[:, None]
    wide, high = p.wide * 2, p.high * 2
    y, x = np.mgrid[0:high, 0:wide].astype(np.float64)
    spots = np.stack([p.left + (x + .5) / 2, (p.top + (y + .5) / 2) / flat], -1).reshape(-1, 2)
    nearest = np.concatenate([((part[:, None] - path[None]) ** 2).sum(2).argmin(1) for part in np.array_split(spots, 40)])
    off, way = spots - path[nearest], ahead[nearest]
    s = even[nearest] + (off * way).sum(1)
    v = -(off[:, 0] * way[:, 1] - off[:, 1] * way[:, 0])
    return tuple(cv2.resize(field.reshape(high, wide).astype(np.float32), p.size, interpolation=cv2.INTER_CUBIC)[..., None] for field in (s, v))


def track(points, flat=.45):
    """The same path the other way: the point of the map `v` to the right of it, `s` along it."""
    path = curve(points) * (1, 1 / flat)
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]

    def spot(s, v=0.):
        x, y = np.interp(s, along, path[:, 0]), np.interp(s, along, path[:, 1])
        u, w = np.interp(s + 1, along, path[:, 0]) - np.interp(s - 1, along, path[:, 0]), np.interp(s + 1, along, path[:, 1]) - np.interp(s - 1, along, path[:, 1])
        long = np.hypot(u, w) + 1e-9
        return np.stack([x - v * w / long, (y + v * u / long) * flat], -1)
    return spot, along[-1]


def orange():
    """The red paint of the wagon's swatches in the truck's colour: its rust and its bare metal keep their own."""
    red = MATERIALS[344:678, 4:764]
    paint = ease(red[..., 2:3] / np.maximum(red[..., 1:2], 1), 2.1, 2.9)
    return over(red * (.95, 1., 1.02), red * (.95, 1.72, 1.09), paint).clip(0, 255)


# Downwards on a face, from nothing to one: what the shade of a panel is measured with.
DOWN = np.repeat(np.linspace(0, 1, 64, dtype=np.float32)[:, None, None], 64, 1).repeat(3, 2)


def tow_truck(p):
    """Gérard's breakdown truck in front of his bay: its hood towards the lane, its hoist over the rear. No painting
    shows it from above, so it is built out of planes in the map's perspective, after the one in the rain of
    art/raw/search-street/garage.png and the one of src/assets/week-clues.webp."""
    m = Solid((318, 555), 32, 38, (2.45, 1.))
    body, steel = orange(), MATERIALS[690:1010, 780:1500]
    side, front, top = np.float32((.78, .76, .8)), np.float32((1., 1., 1.03)), np.float32((1.5, 1.24, 1.1))
    seam, glow, chrome = bgr(92, 40, 20), bgr(255, 190, 122), bgr(188, 164, 136)
    turn = np.linspace(0, 2 * np.pi, 36)
    line = lambda points, width, *how, **more: p.pen(m(*points), width, *how, **more)
    lit = lambda points, width=.6, strength=.8, **more: p.pen(m(*points), width, glow, (.3, .3), strength, **more)
    arch = lambda x, r, a=0, b=180: [(x + r * np.cos(np.radians(t)), 0, .43 + r * np.sin(np.radians(t))) for t in np.linspace(a, b, 15)]
    uneven, wear = 1 + .05 * p.noise(5, 3) + .03 * p.noise(1.6, 4), p.noise(4.5, 5, 1.6) + .55 * p.noise(1.3, 6)

    def face(corners, tone, source=None, outline=None, paint=body, rust=0., shade=0.):
        """One plane: worn paint, two shades of it one under the other, and rust with the bare edge it leaves above it."""
        colour = p.skin(paint, m(*corners), source) * tone * uneven
        down = p.skin(DOWN, m(*corners))[..., :1] + .09 * p.noise(2.2, 8)
        colour = colour * (1 - shade * (.16 * ease(down, .3, .4) + .2 * ease(down, .68, .78)))
        if rust:
            eaten = lambda more: ease(wear + rust + 1.1 * down + more, 2., 2.12)
            colour = over(colour, glow * .92, .7 * eaten(.22))
            colour = over(colour, over(bgr(128, 66, 36), bgr(92, 48, 32), ease(p.noise(1.2, 9), 0, .4)) * np.mean(tone), eaten(0))
        p.lay(colour.clip(0, 255), p.mask(m(*(outline or corners))))

    # Where the light is kept out: on the ground to its left, and under it.
    ground = m((-.1, -.1, 0), (4.9, -.12, 0), (5.1, .1, 0), (5., 2., 0), (0, 2., 0))
    p.dim(p.mask(ground + (-9, 1.2), 1.4), (.84, .78, .78))
    p.dim(p.mask(ground + (-2, 1.2), .7), (.62, .54, .5))
    p.lay(bgr(33, 26, 23), p.mask(m((.2, .15, .14), (4.8, .1, .14), (4.85, 1.9, .14), (4.8, 1.9, .7), (4.75, .1, .7), (.2, .1, .7)), .5) * .95)

    # The deck, dark at the bottom, between its two side boxes.
    p.lay(bgr(58, 40, 30) * uneven, p.mask(m((0, .4, 1.), (2.6, .4, 1.), (2.6, 1.7, 1.), (0, 1.7, 1.))))
    face([(0, 1.6, 1.18), (2.6, 1.6, 1.18), (2.6, 1.6, .98), (0, 1.6, .98)], side * .72, (0, 0, 700, 200))
    face([(0, 2., 1.18), (2.6, 2., 1.18), (2.6, 1.6, 1.18), (0, 1.6, 1.18)], top, (0, 40, 460, 200))
    line([(0, 1.6, 1.18), (2.6, 1.6, 1.18)], .7, seam)
    line([(2.6, 2., 1.18), (0, 2., 1.18), (0, 1.6, 1.18), (0, 1.6, .98)], 1.4)
    # The winch.
    drum = [m(*[(1.72 + .22 * np.cos(t), w, 1.24 + .22 * np.sin(t)) for t in turn]) for w in (.7, 1.3)]
    hull = cv2.convexHull(np.float32(np.vstack(drum)))[:, 0]
    p.lay(bgr(104, 84, 70), p.mask(hull))
    for w in np.linspace(.78, 1.24, 6):
        line([(1.72 + .22 * np.cos(t), w, 1.24 + .22 * np.sin(t)) for t in turn[2:14]], .5, bgr(44, 32, 27), strength=.8)
    p.pen(np.vstack([hull, hull[:1]]), 1.1)
    # The two rails of the hoist up to its pulley, the far one first, and what holds them together.
    foot, tip, half = np.array((1.72, 1.2)), np.array((-.36, 2.92)), .1
    way = (tip - foot) / np.hypot(*(tip - foot))
    off = np.array((way[1], -way[0])) * half
    for w, at in ((1.36, 1.12), (.62, .88)):
        rail = [(foot[0] - off[0], w, foot[1] - off[1]), (tip[0] - off[0], at, tip[1] - off[1]), (tip[0] + off[0], at, tip[1] + off[1]), (foot[0] + off[0], w, foot[1] + off[1])]
        upper = [(rail[0][0], w + .16, rail[0][2]), (rail[1][0], at + .16, rail[1][2]), rail[1], rail[0]]
        face(rail, side * 1.1, (0, 40, 560, 160), rust=.35)
        face(upper, top, (0, 40, 560, 120))
        line([rail[3], rail[2]], 1.3, ends=(1, 1))
        line([upper[0], upper[1]], 1.2, ends=(1, 1))
        line([rail[0], rail[1]], .6, seam, ends=(1, 1))
        lit([(rail[0][0], w + .05, rail[0][2]), (rail[1][0], at + .05, rail[1][2])], .7, .85)
        if w > 1:
            for f in (.24, .5, .74):
                (x, z), a, b = foot + (tip - foot) * f, 1.36 - .24 * f, .62 + .26 * f
                line([(x, a, z), (x, b, z)], 2.5, ends=(1, 1))
                line([(x, a, z + .02), (x, b, z + .02)], 1.2, bgr(188, 90, 44), ends=(1, 1))
    # The mast behind the cab, and the cables it holds the hoist by.
    for w in (1.42, .58):
        post = [(2.16, w, 2.12), (2.29, w, 2.12), (2.29, w, 1.), (2.16, w, 1.)]
        face(post, side * 1.05, (200, 20, 420, 200))
        for a, b in ((0, 3), (1, 2)):
            line([post[a], post[b]], 1.1, ends=(1, 1))
        lit([(2.26, w, 2.06), (2.26, w, 1.05)], .5, .6)
    line([(2.22, .5, 2.12), (2.22, 1.5, 2.12)], 2.9, ends=(1, 1))
    line([(2.22, .5, 2.145), (2.22, 1.5, 2.145)], 1.4, bgr(214, 112, 58), ends=(1, 1))
    for w, at in ((1.3, 1.08), (.7, .92)):
        line([(2.22, w, 2.18), (tip[0] + .1, at, tip[1] + .1)], .95, ends=(1, 1))
        line([(2.22, w, 2.195), (tip[0] + .1, at, tip[1] + .115)], .35, bgr(196, 160, 118), ends=(1, 1), strength=.7)
    # What hangs from the pulley: the cable, the block and the hook.
    for w in (.92, 1.08):
        line([(tip[0] - .14, w, tip[1] - .05), (tip[0] - .14, w, 2.12)], .85, ends=(1, 1))
    wheel = lambda r, x, z, w: m(*[(x + r * np.cos(t), w, z + r * np.sin(t)) for t in turn])
    sheave = lambda r: wheel(r, tip[0] - .05, tip[1], .84)
    for r, colour in ((.24, INK), (.195, bgr(198, 94, 44)), (.1, bgr(74, 44, 30)), (.05, bgr(236, 188, 132))):
        p.lay(colour, p.mask(sheave(r)))
    p.pen(sheave(.165)[2:14], .7, glow, strength=.8)
    x, y = m((tip[0] - .14, 1., 2.1))
    at = lambda *points: [(x + u, y + v) for u, v in points]
    p.lay(INK, p.mask(at((-3.2, -1), (3.2, -1), (4., 6), (2.4, 9.2), (-2.4, 9.2), (-4., 6))))
    p.lay(bgr(158, 112, 70), p.mask(at((-2.2, .1), (2.2, .1), (3., 5.6), (1.6, 8.1), (-1.6, 8.1), (-3., 5.6))))
    p.lay(bgr(116, 78, 50), p.mask(at((-2.2, .1), (-.2, .1), (-.2, 8.1), (-1.6, 8.1), (-3., 5.6))) * .8)
    p.pen(at((1.4, .8), (2.1, 5.2)), .7, bgr(255, 220, 170), strength=.8)
    p.lay(bgr(52, 34, 26), p.mask(at(*[(1.2 * np.cos(t), 4.2 + 1.2 * np.sin(t)) for t in turn])))
    hook = at((0, 9), (.4, 12), (3., 14.6), (2.3, 18.2), (-1.2, 19.2), (-3.6, 16.8), (-3.4, 14.6))
    p.pen(hook, 3.1, ends=(1, .6), smooth=True, wobble=0)
    p.pen(hook, 1.5, bgr(172, 124, 80), ends=(1, .6), smooth=True, wobble=0)
    p.pen(np.array(hook[1:4]) + (.4, -.2), .6, bgr(255, 220, 170), strength=.8, smooth=True, wobble=0)

    # The near side box, with the wheel under its arch.
    face([(0, 0, 1.18), (2.42, 0, 1.18), (2.42, 0, .5), (0, 0, .5)], side, (300, 0, 764, 334),
         [(0, 0, 1.18), (2.42, 0, 1.18), (2.42, 0, .5), *arch(1.02, .56, 8, 172), (0, 0, .5)], rust=.42, shade=1)
    face([(0, .4, 1.18), (2.42, .4, 1.18), (2.42, 0, 1.18), (0, 0, 1.18)], top, (0, 30, 460, 170))
    line([(0, .4, 1.18), (2.42, .4, 1.18)], .8, seam)
    line([(0, .4, 1.18), (0, 0, 1.18), (0, 0, .5), (.44, 0, .5)], 1.6, ends=(1, .6))
    line([(0, 0, 1.17), (2.42, 0, 1.17)], .7, seam, ends=(1, 1))
    lit([(.04, .06, 1.18), (2.4, .06, 1.18)], .7, .85)
    line([(1.6, 0, .5), (2.42, 0, .5)], 1.5, ends=(1, 1))
    for u in (.34, 1.62, 1.98):
        line([(u, 0, 1.12), (u, 0, .56)], .7, seam)
        lit([(u + .04, 0, 1.1), (u + .04, 0, .66)], .4, .45)
    p.lay(bgr(196, 44, 28), p.mask(m((.05, 0, .92), (.14, 0, .92), (.14, 0, .76), (.05, 0, .76))))

    # The cab and the hood: the side in half shade, the front and what faces the sky in the light.
    flank = [(2.46, 0, 1.27), (3.62, 0, 1.27), (3.72, 0, 1.13), (4.5, 0, 1.08), (4.78, 0, 1.0), (4.86, 0, .86), (4.86, 0, .6), (4.62, 0, .52),
             *arch(4., .57, 8, 172), (2.46, 0, .5)]
    face([(2.46, 0, 1.27), (4.86, 0, 1.27), (4.86, 0, .48), (2.46, 0, .48)], side, (0, 0, 480, 334), flank, rust=.42, shade=1)
    face([(3.6, 2., 1.13), (4.8, 2., 1.02), (4.8, 1.68, 1.04), (3.6, 1.68, 1.15)], top * .96, (0, 30, 360, 170))
    face([(3.6, .3, 1.15), (4.8, .3, 1.04), (4.8, 0, 1.0), (3.6, 0, 1.12)], top * .94, (0, 30, 360, 170), rust=.1)
    face([(3.56, .3, 1.28), (4.72, .3, 1.16), (4.8, .3, 1.02), (3.56, .3, 1.12)], side * 1.02, (0, 0, 460, 150))
    face([(3.56, 1.7, 1.28), (4.74, 1.7, 1.16), (4.74, .3, 1.16), (3.56, .3, 1.28)], top, (0, 90, 420, 330), rust=.3)
    nose = [(4.86, .02, .98), (4.84, .3, 1.04), (4.8, .34, 1.15), (4.8, 1.66, 1.15), (4.84, 1.7, 1.04), (4.86, 1.98, .98), (4.86, 2., .6), (4.86, 0, .6)]
    face([(4.84, 0, 1.15), (4.84, 2., 1.15), (4.84, 2., .56), (4.84, 0, .56)], front, (0, 20, 460, 300), nose, rust=.2, shade=.5)
    line([(4.8, .3, 1.16), (4.8, 1.7, 1.16)], .7, seam, ends=(1, 1))
    lit([(4.76, .34, 1.17), (4.76, 1.66, 1.17)], .7, .9)
    plate = lambda x, y, high, low: p.mask(m((4.87, x, high), (4.87, y, high), (4.87, y, low), (4.87, x, low)))
    p.lay(INK, plate(.42, 1.58, 1.04, .68))
    p.lay(chrome * uneven, plate(.45, 1.55, 1.02, .7))
    p.lay(bgr(34, 27, 24), plate(.52, 1.48, .98, .74))
    for z in (.8, .86, .92):
        line([(4.88, .54, z), (4.88, 1.46, z)], .5, bgr(158, 134, 110), ends=(1, 1), strength=.9)
    for w in (.21, 1.79):
        eye = lambda r: m(*[(4.88, w + r * np.cos(t), .87 + r * np.sin(t)) for t in turn])
        for r, colour in ((.17, bgr(40, 26, 20)), (.13, chrome), (.1, bgr(250, 226, 176))):
            p.lay(colour, p.mask(eye(r)))
        p.lay(bgr(255, 250, 232), p.mask(eye(.045) + (.6, -.7)))
        p.lay(bgr(236, 146, 46), p.mask(m((4.88, w - .09, .67), (4.88, w + .09, .67), (4.88, w + .09, .62), (4.88, w - .09, .62))))
    bar = [(4.98, -.04, .6), (4.98, 2.04, .6), (4.98, 2.04, .4), (4.98, -.04, .4)]
    face(bar, np.float32((.96, 1., 1.06)), (80, 40, 420, 300), paint=steel, rust=.1, shade=1)
    face([(4.86, 2.04, .61), (4.98, 2.04, .61), (4.98, -.04, .61), (4.86, -.04, .61)], np.float32((1.24, 1.3, 1.36)), (80, 40, 420, 120), paint=steel)
    p.pen(m(bar[3], bar[0], bar[1], bar[2], bar[3]), 1.1, ends=(1, 1))
    lit([(4.98, .02, .585), (4.98, 1.98, .585)], .6, .8)
    line([(3.62, 0, 1.27), (3.72, 0, 1.13), (4.5, 0, 1.08), (4.78, 0, 1.0), (4.86, 0, .86), (4.86, 0, .62)], 1.1, ends=(.6, 1))
    line([(3.58, .3, 1.28), (4.7, .3, 1.17), (4.8, .3, 1.1), (4.84, .3, 1.02)], .9)
    line([(3.7, .3, 1.13), (4.8, .3, 1.03)], .6, seam)
    lit([(3.64, .35, 1.28), (4.7, .35, 1.17)], .8, .95)
    lit([(3.76, .06, 1.13), (4.5, .06, 1.09), (4.76, .08, 1.01)], .7, .85)
    line([(3.5, 1.72, 1.27), (4.72, 1.72, 1.16), (4.84, 1.76, 1.04), (4.86, 2., .98), (4.87, 2.02, .6)], 1.5, ends=(1, 1))
    line([(3.66, 1., 1.27), (4.78, 1., 1.16)], .6, seam, strength=.7)

    # The upper half of the cab.
    face([(2.48, .02, 1.95), (3.63, .02, 1.95), (3.63, .02, 1.26), (2.48, .02, 1.26)], side, (0, 0, 460, 200),
         [(2.48, .02, 1.26), (3.63, .02, 1.26), (3.36, .17, 1.84), (3.22, .19, 1.93), (2.62, .19, 1.95), (2.52, .17, 1.88)])
    face([(3.36, .17, 1.86), (3.36, 1.83, 1.86), (3.63, 1.98, 1.26), (3.63, .02, 1.26)], front, (0, 0, 460, 200))
    glass = [(3.62, .15, 1.31), (3.62, 1.85, 1.31), (3.38, 1.73, 1.8), (3.38, .27, 1.8)]
    pane = p.mask(m(*glass))
    p.lay(bgr(46, 41, 42) * uneven, pane)
    p.lay(bgr(118, 108, 112) * uneven, pane * p.mask(m((3.62, .15, 1.31), (3.62, .62, 1.31), (3.5, .8, 1.55), (3.46, .72, 1.63), (3.38, .84, 1.8), (3.38, .27, 1.8))))
    p.lay(bgr(206, 184, 168), pane * p.mask(m((3.6, .24, 1.34), (3.6, .4, 1.34), (3.4, .62, 1.77), (3.4, .46, 1.77))) * .8)
    p.lay(bgr(80, 74, 78), pane * p.mask(m((3.62, 1.36, 1.31), (3.62, 1.58, 1.31), (3.38, 1.68, 1.8), (3.38, 1.46, 1.8))))
    p.pen(m(*glass, glass[0]), .9, ends=(1, 1))
    wind = [(2.68, .03, 1.31), (3.5, .03, 1.31), (3.3, .14, 1.8), (2.7, .15, 1.82)]
    p.lay(bgr(36, 32, 32) * uneven, p.mask(m(*wind)))
    p.lay(bgr(86, 80, 82), p.mask(m((2.78, .03, 1.31), (2.98, .03, 1.31), (3.1, .14, 1.8), (2.92, .14, 1.8))) * .85)
    p.pen(m(*wind, wind[0]), .9, ends=(1, 1))
    line([(3.3, .03, 1.31), (3.16, .14, 1.8)], .8, bgr(198, 104, 52), ends=(1, 1))
    roof = [(2.5, .17, 1.9), (2.62, .16, 1.97), (3.22, .16, 1.96), (3.4, .16, 1.88), (3.42, 1., 1.9), (3.4, 1.84, 1.88), (3.24, 1.86, 1.98), (2.62, 1.86, 1.99), (2.5, 1.84, 1.92)]
    face([(2.5, 1.86, 1.97), (3.42, 1.86, 1.93), (3.42, .16, 1.93), (2.5, .16, 1.95)], top, (0, 90, 420, 330), roof, rust=.12)
    brim = [(3.24, .16, 1.955), (3.42, .16, 1.88), (3.44, 1., 1.9), (3.42, 1.84, 1.88), (3.26, 1.86, 1.975), (3.3, 1., 2.)]
    face([(3.24, 1.86, 1.98), (3.42, 1.86, 1.88), (3.42, .16, 1.88), (3.24, .16, 1.96)], front * 1.03, (0, 10, 460, 230), brim)
    lit([(2.66, .24, 1.99), (3.24, .24, 1.975)], .7, .9)
    lit([(3.27, .2, 1.96), (3.32, 1., 2.0), (3.28, 1.82, 1.975)], .7, .95)
    line([(2.46, 0, .5), (2.46, 0, 1.27), (2.51, .16, 1.9), (2.6, .16, 1.98), (2.7, .3, 2.0)], 1.4, ends=(1, .7))
    line([(2.51, 1.8, 1.92), (2.62, 1.88, 2.0), (3.24, 1.88, 1.99), (3.42, 1.86, 1.88), (3.64, 2., 1.27)], 1.5, ends=(1, 1))
    line([(2.62, .15, 1.96), (3.24, .15, 1.95), (3.42, .15, 1.87), (3.65, .01, 1.27)], 1., ends=(1, 1))
    line([(3.42, .16, 1.87), (3.44, 1., 1.89), (3.42, 1.84, 1.87)], .8, ends=(1, 1))
    lit([(3.36, .21, 1.78), (3.6, .08, 1.3)], .8, .95)
    line([(3.63, .05, 1.27), (3.64, 1., 1.285), (3.63, 1.95, 1.27)], .9, ends=(1, 1))
    # The door, its handle and the step.
    line([(2.62, 0, 1.24), (2.62, 0, .56)], .7, seam)
    line([(3.54, 0, 1.24), (3.52, 0, .98), (3.38, 0, .72), (3.32, 0, .54)], .7, seam)
    lit([(3.58, 0, 1.22), (3.56, 0, 1.0)], .4, .5)
    line([(2.5, 0, 1.265), (3.6, 0, 1.265)], .6, seam, ends=(1, 1))
    lit([(2.52, 0, 1.235), (3.56, 0, 1.235)], .5, .75)
    line([(2.74, -.02, 1.13), (2.96, -.02, 1.13)], 1.3, ends=(1, 1))
    line([(2.74, -.02, 1.145), (2.94, -.02, 1.145)], .5, LIGHT, ends=(1, 1))
    line([(2.46, 0, .5), (3.42, 0, .5)], 1.4, ends=(1, 1))
    line([(2.54, -.1, .36), (3.36, -.1, .36)], 1.5, ends=(1, 1))
    line([(2.56, -.1, .38), (3.34, -.1, .38)], .6, bgr(138, 108, 84), ends=(1, 1))
    # The wheels under their arches, grey with the dust of the lane.
    for x, r in ((1.02, .56), (4., .57)):
        p.lay(bgr(27, 21, 18), p.mask(m(*arch(x, r, -8, 188))) * .97)
        line(arch(x, r, 4, 176), 1.4, ends=(1, 1))
        lit([(a, b, c) for a, b, c in arch(x, r + .05, 20, 170)], .8, .9)
        tyre = lambda r, dx=0, w=-.04: p.mask(wheel(r, x + dx, .42, w))
        p.lay(INK, tyre(.45))
        p.lay(INK, tyre(.44, .03, .12))
        p.lay(bgr(56, 46, 42) * (uneven + .12 * p.noise(1.1, 12)), tyre(.41))
        p.lay(bgr(84, 70, 62), tyre(.39) * (1 - tyre(.41, -.04)) * .8)
        p.lay(bgr(30, 23, 20), tyre(.27))
        p.lay(bgr(116, 84, 62) * (uneven + .1 * p.noise(1.1, 13)), tyre(.24))
        p.lay(bgr(168, 124, 88), tyre(.235) * (1 - tyre(.235, -.05)))
        p.lay(bgr(58, 40, 32), tyre(.13))
        p.lay(bgr(168, 128, 92), tyre(.075))
    # The lamps on the roof.
    line([(2.92, .34, 2.03), (2.92, 1.66, 2.05)], 2.2, ends=(1, 1))
    line([(2.92, .36, 2.055), (2.92, 1.64, 2.075)], .7, bgr(140, 116, 96), ends=(1, 1))
    for w in (1.56, .48):
        x, y = m((2.92, w, 2.08))
        dome = [(x - 2.9, y + .6), (x - 2.8, y - 2.5), (x - 1.7, y - 4.6), (x, y - 5.2), (x + 1.7, y - 4.6), (x + 2.8, y - 2.5), (x + 2.9, y + .6)]
        p.lay(bgr(226, 122, 24), p.mask(dome))
        p.lay(bgr(255, 188, 66), p.mask([(x - .4, y + .2), (x - .3, y - 3.6), (x + 1., y - 4.2), (x + 2.2, y - 2.4), (x + 2.3, y + .2)]))
        p.lay(bgr(255, 240, 190), p.mask([(x + .6, y - 1.4), (x + .7, y - 3.3), (x + 1.7, y - 2.7), (x + 1.7, y - 1.4)]))
        p.pen(dome + dome[:1], 1.2, ends=(1, 1), wobble=0)
    # The mirrors.
    for w, out in ((2.24, 1), (-.26, -1)):
        line([(3.5, w - out * .26, 1.3), (3.5, w, 1.44)], .7, ends=(1, 1))
        x, y = m((3.5, w, 1.52))
        p.lay(INK, p.mask([(x - 2.4, y - 4), (x + 2.3, y - 4.4), (x + 2.3, y + 3.8), (x - 2.4, y + 4.2)]))
        p.lay(bgr(140, 122, 108), p.mask([(x - 1.5, y - 3.1), (x + 1.4, y - 3.4), (x + 1.4, y + 2.9), (x - 1.5, y + 3.3)]))
        p.pen([(x + .7, y - 2.8), (x + .7, y + 2.4)], .7, bgr(236, 210, 176), strength=.8)


GROUND = read(RAW / "tex_ground.png")[:627, 627:]
# Out of the hut, over the stripes, through the hedge beside the gate and away along the lane.
WAY = [(1123, 752), (1116, 770), (1102, 796), (1088, 822), (1076, 848), (1068, 874), (1061, 896), (1046, 914), (1016, 926), (974, 931), (930, 932)]
CROOKED = [(1123, 756), (1116, 770), (1101, 796), (1087, 818), (1083, 826)]


def ruts(p, points, last, rng, grass=lambda y: y < 902):
    """Two wheels and the deck of a mower over a lawn: grass laid flat and torn out, mud, and what was thrown aside."""
    s, v = beside(p, points)
    spot, _ = track(points)
    x, y = p.grid()
    v = v / (1 + (y - 760) * .0022)
    ragged = 1.5 * p.noise(5, 21) + 1.3 * p.noise(1.7, 22)
    here = ease(s, -3, 3) * (1 - ease(s + 5 * p.noise(4, 23), last - 26, last))
    lawn = ease(904 + 2.5 * p.noise(3, 24) - y, -2, 2)
    flat = ease(14.5 + ragged - np.abs(v), 0, 1.4) * here * lawn
    p.dim(flat * .9, (.62, .76, .78))
    # The grass it laid down, along its way.
    at = lambda a, b: spot(a, b * (1 + (spot(a)[1] - 760) * .0022))
    for _ in range(int(last * 1.5)):
        a, b = rng.uniform(0, last - 14), rng.uniform(-14, 14)
        if not grass(at(a, b)[1]):
            continue
        ends = at(a, b), at(a + rng.uniform(4, 9), b + rng.normal(0, 1.4))
        shade = (bgr(214, 176, 74), bgr(96, 78, 28), bgr(120, 86, 40), bgr(74, 58, 24))[rng.integers(4)]
        p.pen(ends, rng.uniform(.35, .75), shade, (.4, .2), strength=rng.uniform(.5, .9))
    # The mud under it, and the ruts of its wheels: the light comes from the right and leaves their right side dark.
    spots = (np.broadcast_to(field[..., 0] % 600, p.size[::-1]).astype(np.float32) for field in (x * 7, y * 10))
    swatch = cv2.remap(GROUND, *spots, cv2.INTER_LINEAR)
    earth = swatch * (.62, .6, .56) * (1 + .1 * p.noise(2.2, 25))
    torn = ease(p.noise(4.2, 26) + .7 * p.noise(1.8, 27) - .045 * np.abs(v), .55, .8) * ease(12 - np.abs(v), 0, 2) * here * lawn
    p.lay(earth * 1.04, torn * .92)
    for side in (-9.6, 9.6):
        t = (v - side + .5 * ragged) / 3.1
        inside = ease(1 - np.abs(t), 0, .3) * here
        lugs = ease(np.sin(s * 2 * np.pi / 4.6 + np.abs(t) * 1.4), .1, .7)
        tone = 1.14 - .52 * ease(t, -.2, .75) - .13 * lugs * ease(1 - np.abs(t), .1, .5)
        p.lay(earth * tone * (.84 + .16 * lawn), inside * (.8 + .15 * lawn))
        lip = ease(1 - np.abs((v - side + .5 * ragged + 3.8) / 1.), 0, .6) * here
        p.lay(np.minimum(earth * 1.7, 235), lip * (.5 + .25 * lawn) * ease(p.noise(2.6, 28), -.5, .3))
        for a in np.arange(2, last - 16, 9.):
            if rng.random() < .8:
                p.pen([at(a + i, side + 3. + rng.normal(0, .3)) for i in (0, 3.5, 7)], .75, bgr(48, 30, 20), (.2, .2), strength=.85 if grass(at(a, side)[1]) else .75)
    # Clods, each with its light and its shade, and the blades still standing along both edges.
    for _ in range(int(last * .26)):
        a, b = rng.uniform(0, last - 6), rng.choice((-1, 1)) * rng.uniform(4, 19)
        (cx, cy), r = at(a, b), rng.uniform(.4, 1.3)
        ring = lambda dx, dy, k: [(cx + dx + r * k * np.cos(t) * (1 + .3 * np.sin(3 * t + a)), cy + dy + .62 * r * k * np.sin(t) * (1 + .3 * np.cos(2 * t + b))) for t in np.linspace(0, 2 * np.pi, 12, endpoint=False)]
        p.blob(ring(-.35, .3, 1.35), bgr(44, 29, 20), .85)
        p.blob(ring(0, 0, 1.), bgr(118, 80, 50))
        p.blob(ring(.25 * r, -.25 * r, .55), bgr(170, 122, 78), .8)
    for _ in range(int(last * .9)):
        a, b = rng.uniform(0, last - 8), rng.choice((-1, 1)) * rng.uniform(12.5, 16.5)
        x0, y0 = at(a, b)
        if grass(y0) and not 850 < y0 < 890:
            up, lean = rng.uniform(1.8, 4.2), rng.normal(0, 1.5)
            p.pen([(x0, y0 + .4), (x0 + .3 * lean, y0 - .6 * up), (x0 + lean, y0 - up)], rng.uniform(.6, .95), (bgr(224, 186, 62), bgr(176, 142, 42), bgr(88, 72, 26))[rng.integers(3)], (1, .2))


def crooked(p):
    """The first stripe, the second day: across all the others, and left there."""
    ruts(p, CROOKED, track(CROOKED)[1], np.random.default_rng(31))


def stone(p, x, y, wide, high, turn, rng):
    """One of the stones of the low walls, on the ground."""
    c, q = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    block = np.array([(-.5, -.1), (-.36, -.46), (.3, -.5), (.5, -.2), (.46, .34), (.1, .5), (-.4, .4)]) + rng.normal(0, .05, (7, 2))
    lay = lambda points: np.array(points) * (wide, high) @ np.array([[c, q], [-q, c]]) + (x, y)
    p.blob(lay(block * 1.06) + (-1.7, 1.), bgr(46, 33, 26), .6)
    p.blob(lay(block), bgr(168, 114, 86))
    p.blob(lay([(-.42, -.1), (-.32, -.42), (.28, -.45), (.44, -.18), (.1, .06), (-.2, .02)]), bgr(224, 174, 138))
    p.pen(lay([(-.3, -.3), (.26, -.36)]), .5, bgr(250, 212, 172), strength=.8)
    p.pen(lay([(-.44, -.02), (-.2, .04), (.1, .08), (.44, -.14)]), .4, bgr(104, 66, 50), strength=.8)
    p.pen(lay([*block, block[0]]), .7, bgr(40, 29, 23), ends=(1, 1), wobble=.05)


def gap(p):
    """The hedge and the low wall broken open between the gate's post and the small one."""
    rng = np.random.default_rng(17)
    x, y = p.grid()
    left, right = 1044.5 + 1.3 * p.noise(3.2, 41) + 1.2 * p.noise(1.2, 42), 1087.5 + 1.5 * p.noise(3.4, 43) + 1.3 * p.noise(1.2, 44)
    # Under the hedge's top line, down to the foot of the wall.
    top, foot = 851.5 - (x - 1040) * .085 - 8, 897.5 - (x - 1040) * .07
    open_ = ease(x - left, -.3, .3) * ease(right - x, -.3, .3) * ease(y - top, -3.4, .2) * ease(foot + 1.4 * p.noise(2, 45) - y, -.6, .6)
    # What it hid: the end of the lawn's stripes, then the bare earth it grew out of.
    lawn = np.zeros_like(p.paint)
    l, t = 1036, 838
    part = piece(l - 54, t - 50, 60, 62)
    lawn[(t - p.top) * FINE:(t - p.top + 62) * FINE, (l - p.left) * FINE:(l - p.left + 60) * FINE] = part
    p.lay(lawn, open_)
    soil = ease(y - (877 - (x - 1040) * .07) + 1.7 * p.noise(3, 46) + 1.2 * p.noise(1.3, 47), -.8, .8) * open_
    p.lay(bgr(104, 72, 46) * (1 + .13 * p.noise(1.6, 48)), soil * .95)
    for _ in range(26):
        u, w = rng.uniform(1046, 1087), rng.uniform(878, 896)
        r = rng.uniform(.5, 1.2)
        p.blob([(u + r * np.cos(k), w + .6 * r * np.sin(k)) for k in np.linspace(0, 6.28, 7, endpoint=False)], (bgr(58, 38, 26), bgr(150, 106, 68), bgr(74, 50, 32))[rng.integers(3)], .85)
    return left, right, top, foot, rng


def torn(p, left, right, top, foot, rng):
    """Its two torn ends: dark inside, with broken branches, and leaves still on them; what fell lies on both sides."""
    x, y = p.grid()
    for edge, way in ((left, -1), (right, 1)):
        inner = ease(way * (x - edge) + 0., -.4, .2) * ease(4.6 + 1.5 * p.noise(1.8, 49) - way * (x - edge), 0, 1.6) * ease(y - top - 3.5, -1, 1) * ease(foot - 10 + p.noise(1.8, 50) - y, -1, 1)
        p.lay(bgr(34, 29, 17) * (1 + .3 * p.noise(1.1, 51)), inner * .9)
    for side, base, n in ((1, 1088.5, 13), (-1, 1043.5, 6)):
        for _ in range(n):
            w = rng.uniform(852, 880)
            u, long, drop = base + rng.uniform(-.5, 1.5) * side, rng.uniform(2.5, 7) * (1 if side > 0 else .6), rng.normal(1, 2.4)
            end = (u - side * long, w + drop)
            p.pen([(u + side * 2, w - .6), (u - side * long * .45, w + drop * .3), end], rng.uniform(1., 1.5), bgr(42, 28, 19), (1, .5))
            p.pen([(u + side * 2, w - .8), (u - side * long * .45, w + drop * .3 - .2), end], .5, bgr(150, 100, 58), (1, .8))
            p.pen([(u - side * long * .8, w + drop * .8), end], .6, bgr(236, 190, 130), (1, 1), wobble=0)
    leaf = lambda u, w, r, a, colour: p.blob([(u + r * np.cos(a + k) * (1 if i % 2 else .55), w + .75 * r * np.sin(a + k) * (1 if i % 2 else .55)) for i, k in enumerate(np.linspace(0, 6.28, 8, endpoint=False))], colour)
    for side, base, n in ((1, 1088, 58), (-1, 1043, 26)):
        for _ in range(n):
            w = rng.uniform(843, 884)
            high = w < 853
            colours = (bgr(238, 198, 44), bgr(214, 166, 30), bgr(160, 122, 30)) if high else (bgr(104, 92, 34), bgr(74, 66, 28), bgr(136, 114, 38), bgr(48, 42, 22))
            u = base + side * abs(rng.normal(0, 2.6)) - side * .8
            leaf(u + .3, w + .5, 1.7, rng.uniform(0, 6), bgr(26, 22, 14))
            leaf(u, w, rng.uniform(1.1, 1.8), rng.uniform(0, 6), colours[rng.integers(len(colours))])
    # Leaves and stones on the ground, on both sides of the way.
    for _ in range(34):
        u, w = rng.normal(1066, 17), rng.uniform(872, 912)
        if 1041 < u < 1100:
            leaf(u - .4, w + .4, 1.4, 0, bgr(48, 34, 22))
            leaf(u, w, rng.uniform(.8, 1.4), rng.uniform(0, 6), (bgr(236, 190, 46), bgr(190, 142, 36), bgr(122, 104, 38))[rng.integers(3)])
    for how in ((1083, 893, 11.5, 7.6, 8), (1090.5, 903.5, 10, 6.6, -20), (1076.5, 901.5, 6.4, 4.6, 30), (1043.5, 901, 9.4, 6.4, -14), (1036, 908, 6, 4.4, 20)):
        stone(p, *how, rng)


def open_door(p):
    """The hut left open: its dark, and the leaf swung out against the wood."""
    inside = [(1109.6, 702.6), (1134.6, 700.9), (1134.6, 750.6), (1109.6, 752.2)]
    _, y = p.grid()
    dark = p.mask(inside)
    p.lay(over(np.broadcast_to(bgr(25, 21, 17), p.paint.shape), bgr(50, 37, 27), ease(y, 716, 752)) * (1 + .1 * p.noise(1.8, 61)), dark)
    # Planks at the back, a shelf with its pots, a rake; the floor in what light comes in.
    for u in (1114.5, 1119.5, 1125, 1130):
        p.pen([(u, 706), (u, 741)], .5, bgr(58, 45, 33), strength=.7)
    p.blob([(1110, 745), (1127, 743.4), (1134.4, 750.4), (1110, 752)], bgr(98, 70, 48))
    p.blob([(1110.4, 748.4), (1118, 747.6), (1123, 751.2), (1110.4, 752)], bgr(176, 128, 84), .85)
    p.pen([(1110.4, 720.6), (1127, 719.4)], 1.2, bgr(104, 76, 50), (1, 1))
    for u, w, h in ((1113, 3, 4), (1117.4, 3.4, 5.4), (1122.4, 3, 3.4)):
        p.blob([(u - w / 2, 720), (u - w / 2, 720 - h), (u + w / 2, 720 - h), (u + w / 2, 720)], bgr(84, 58, 38))
        p.pen([(u + w / 2 - .5, 720 - h + .4), (u + w / 2 - .5, 719.4)], .5, bgr(150, 108, 70), strength=.8)
    p.pen([(1128.6, 746), (1130.6, 712)], .8, bgr(126, 92, 58), (1, 1))
    p.pen([(1128.2, 712.6), (1133.4, 711.8)], 1., bgr(112, 84, 58), (1, 1))
    p.pen([inside[3], inside[0], inside[1], inside[2]], 1.3, ends=(1, 1))
    # The leaf's shadow over the step, then the leaf, seen from its inner side: boards, two battens and a brace.
    p.dim(p.mask([(1134.6, 751), (1147.4, 757.4), (1134, 759.4), (1121, 754)], .6), (.7, .62, .58))
    leaf = [(1134.6, 700.8), (1147.6, 704.4), (1147.6, 757.6), (1134.6, 751)]
    boards = piece(1111, 722, 22, 28)
    p.lay((p.skin(boards, leaf) * (.74, .72, .72)).clip(0, 255), p.mask(leaf))
    on = lambda u, w: tuple(np.array(leaf[0]) * (1 - u) * (1 - w) + np.array(leaf[1]) * u * (1 - w) + np.array(leaf[2]) * u * w + np.array(leaf[3]) * (1 - u) * w)
    for u in (.34, .67):
        p.pen([on(u, .38), on(u, .98)], .7, bgr(44, 38, 22))
    p.blob([on(.14, .06), on(.86, .06), on(.86, .33), on(.14, .33)], bgr(40, 38, 32))
    p.blob([on(.14, .2), on(.86, .1), on(.86, .33), on(.14, .33)], bgr(82, 78, 62), .8)
    for a, b in (((.5, .06), (.5, .33)), ((.14, .195), (.86, .195))):
        p.pen([on(*a), on(*b)], 1., bgr(168, 150, 92), (1, 1))
    for a, b in (((.06, .46), (.94, .46)), ((.06, .9), (.94, .9)), ((.1, .86), (.9, .5))):
        p.pen([on(*a), on(*b)], 2.6, bgr(38, 32, 20), (1, 1))
        p.pen([on(*a), on(*b)], 1.7, bgr(146, 130, 78), (1, 1))
    p.pen([*leaf, leaf[0]], 1.3, ends=(1, 1))
    p.pen([on(.95, .02), on(.95, .985)], .7, bgr(240, 196, 128), (1, 1), strength=.9)


def trail(p):
    """The whole way, from the third day on: nobody has closed anything behind him."""
    ends = gap(p)
    ruts(p, WAY, track(WAY)[1], np.random.default_rng(31))
    torn(p, *ends)
    open_door(p)


def daisies(p, kind):
    """The flowers before the hut, on their string: thirteen and an empty loop, the same gone brown, then all fourteen."""
    old = import_module("shed-daisies")
    rng = np.random.default_rng(23)
    names = [name for name, *_ in old.FLOWERS]
    faded, whole = kind == "faded", kind == "whole"
    spot = lambda i: np.array((1147.5 - 5.15 * i, 757.6 + .78 * i + 1.1 * np.sin(i * .55)))
    stem, leaf = (bgr(136, 94, 46), bgr(112, 74, 38)) if faded else (bgr(116, 128, 48), bgr(84, 100, 36))
    first = 0 if whole else 1
    flowers = []
    for i in range(first, 14):
        a, b, c = rng.normal(0, 1, 3).clip(-1.5, 1.5) * (.4 if whole else 1)
        x, y = spot(i) + (.3 * a, .9 * b + (-1.2 if i % 2 else 1.1))
        flowers.append((i, x, y, a, b, c))
    # Their shade on the step and on the grass, the stems towards the lane, then the string and the heads over it.
    for i, x, y, a, b, c in flowers:
        p.dim(p.mask([(x - 4.4, y + .4), (x + 1.6, y - .6), (x + 1.4, y + 3.4), (x - 5.4, y + 10.2), (x - 7.4, y + 9.4)], .5), (.66, .6, .57))
    for i, x, y, a, b, c in flowers:
        end = (x - 3.6 - .7 * a, y + 9.4 + .8 * b)
        way = [(x, y + 1), (x - 1.2 + .4 * c, y + 5), end]
        p.pen(way, 1.5, bgr(34, 26, 16), (1, .8), smooth=True)
        p.pen(way, .75, stem, (1, .8), smooth=True)
        if i % 3 != 1:
            side = 1 if i % 2 else -1
            p.blob([(x - 1.6, y + 5.6), (x - 1.6 + 2.6 * side, y + 4.6), (x - 1.8 + 3.4 * side, y + 6.4), (x - 2., y + 6.8)], bgr(32, 26, 15))
            p.blob([(x - 1.5, y + 5.8), (x - 1.5 + 2.2 * side, y + 5.), (x - 1.7 + 2.8 * side, y + 6.2), (x - 1.9, y + 6.5)], leaf)
    line = [spot(i) + (0, .3 * np.sin(i * 2.9)) for i in np.arange(first, 14.6, .5)]
    if not whole:
        x, y = spot(0)
        line = [(x - 1.4, y + 1.2), (x + 1.6, y + 1.8), (x + 2.8, y), (x + 1, y - 1.5), (x - 1.8, y - .6), *line]
    p.pen(line, 1.3, bgr(38, 27, 18), (1, 1), smooth=True)
    p.pen(line, .65, bgr(206, 158, 92), (1, 1), smooth=True)
    for i, x, y, a, b, c in flowers:
        name = names[i]
        outline, (hx, hy), half = old.HEADS[name]
        head = old.withered(name, i) if faded else np.dstack([old.OPEN[..., :3], old.OPEN[..., 3:] * area(old.OPEN.shape[:2], outline, .5)])
        head = np.dstack([head[..., :3], head[..., 3:]])
        size, turn = (3.2 if faded else 3.75) * (1 + .05 * c) / half, np.radians(rng.uniform(-24, 24))
        mirror = -1 if i % 2 else 1
        rotate = np.array([[np.cos(turn), -np.sin(turn)], [np.sin(turn), np.cos(turn)]])
        shape = np.diag([size, size * .82]) @ rotate @ np.diag([mirror, 1 / .62 * .92])
        place = np.column_stack([shape, np.array((x, y)) - shape @ (hx, hy)])
        for dx, dy in ((-.5, .5), (.35, .45), (0, -.45), (-.45, -.1), (.5, 0)):
            shade = np.dstack([np.full_like(head[..., :3], 1.) * (18, 26, 40), head[..., 3:]])
            moved = place.copy()
            moved[:, 2] += (dx, dy)
            p.stick(shade, moved, strength=.8)
        p.stick(head, place, tone=np.float32((.86, .96, 1.02)) if not faded else np.float32((1.3, 1.42, 1.48)))
        p.blob([(x + 1.05 * np.cos(t), y + .85 * np.sin(t)) for t in np.linspace(0, 6.28, 10)], bgr(150, 92, 38) if faded else bgr(240, 172, 34))
    # The slip that came with them.
    note = [(1125.4, 769.6), (1134.6, 767.6), (1136.2, 773.4), (1126.8, 775.4)]
    p.dim(p.mask(np.array(note) + (-1.3, 1), .4), (.6, .54, .5))
    p.blob(note, bgr(236, 206, 152))
    p.pen([*note, note[0]], .6, bgr(58, 40, 27), (1, 1), wobble=.03)
    p.blob([(1132.2 + 1.2 * np.cos(t), 770.6 + 1. * np.sin(t)) for t in np.linspace(0, 6.28, 10)], bgr(168, 62, 40), .9)
    for k in (0, 1.6):
        p.pen([(1127.2, 771.2 + k), (1130.2, 770.5 + k)], .4, bgr(128, 88, 58), (1, 1))


# The grain of the wagon's planks, to be tinted like the boards the painting has over the grocery's door.
WOOD = MATERIALS[684:1022, 4:764]
WOOD = WOOD / WOOD.mean((0, 1))


def plank(p, a, b, thick, colour=(186, 117, 67), seed=1, cast=(-1.6, 2.6)):
    """A board nailed from `a` to `b`: its grain along it, a worn edge in the light, its shade on what it is nailed over."""
    rng = np.random.default_rng(seed)
    a, b = np.array(a, np.float64), np.array(b, np.float64)
    along = (b - a) / np.hypot(*(b - a))
    up = np.array((along[1], -along[0])) * thick / 2
    if up[1] > 0:
        up = -up
    skew = along * thick * rng.uniform(-.16, .16, 2)[:, None]
    corners = np.array([a + up + skew[0], b + up + skew[1], b - up - skew[1], a - up - skew[0]])
    at = lambda u, v: corners[0] * (1 - u) * (1 - v) + corners[1] * u * (1 - v) + corners[2] * u * v + corners[3] * (1 - u) * v
    p.dim(p.mask(corners + cast, .45), (.5, .44, .42))
    # A strip of the swatch as wide as the board is long, its cracks left whole.
    high = 118
    top = int(rng.integers(0, WOOD.shape[0] - high))
    long = min(760, np.hypot(*(b - a)) / thick * high * .62)
    left = int(rng.integers(0, max(1, 760 - long)))
    grain = p.skin(WOOD, corners, (left, top, left + long, top + high))
    grain = grain + .5 * (grain - cv2.GaussianBlur(grain, (0, 0), 1.6 * FINE / 4))
    p.lay((grain * bgr(*colour) * (1 + .07 * p.noise(3, seed + 70))).clip(0, 255), p.mask(corners))
    p.pen([at(.01, .84), at(.99, .84)], thick * .16, bgr(98, 60, 38), (1, 1), strength=.55)
    p.pen([at(.015, .12), at(.985, .12)], .8, bgr(240, 190, 130), (.6, .6), strength=.85)
    p.pen([*corners, corners[0]], 1.15, ends=(1, 1), wobble=.16)
    for u in (0, 1):
        step = thick * .42 / np.hypot(*(b - a))
        for v in (.3, .7):
            x, y = at(step + u * (1 - 2 * step) + rng.normal(0, step * .2), v)
            p.blob([(x + .75 * np.cos(t), y + .75 * np.sin(t)) for t in np.linspace(0, 6.28, 9)], bgr(38, 27, 22))
            p.blob([(x + .2 + .3 * np.cos(t), y - .25 + .3 * np.sin(t)) for t in np.linspace(0, 6.28, 7)], bgr(214, 180, 144))


def nailed_shop(p):
    """The grocery's window, nailed up."""
    plank(p, (1079, 485.5), (1231, 529.5), 10.5, (182, 113, 65), 3)
    plank(p, (1078, 511), (1232, 498.5), 10.5, (196, 126, 76), 8)
    plank(p, (1156, 486), (1230, 507), 8.5, (160, 100, 62), 12)


def nailed_station(p):
    """The station's entrance, nailed up."""
    plank(p, (778.5, 224), (824, 246.5), 8.2, (178, 114, 70), 5)
    plank(p, (777, 250), (823.5, 226), 8.2, (194, 128, 80), 9)
    plank(p, (779, 243.5), (822, 239.5), 7, (158, 104, 68), 15)


def emptied_rack(p):
    """The hardware store without its timber: the back of the stall, its floor, the rail the planks leaned on, and scraps."""
    x, y = p.grid()
    # What the planks hid, from the post on the left to the shelves on the right.
    was = p.mask([(688.4, 492), (691.2, 485), (703.4, 484.4), (704, 478.4), (727.6, 476.6), (731.4, 491.4), (740.6, 490.6), (744.6, 511.4), (750.8, 511.4),
                  (760.4, 559), (757, 563.4), (722, 568), (707, 567.8), (699.4, 565.2)], .3)
    foot = ease(y - (547 - (x - 700) * .055) + .5 * p.noise(2.5, 80), -.35, .35)
    p.lay(over(bgr(40, 32, 24), bgr(58, 45, 32), ease(y, 496, 546)) * (1 + .13 * p.noise(2.4, 81)), was * (1 - foot))
    for u in np.arange(691, 758, 6.4):
        w = 478.5 if u < 728 else 492
        p.pen([(u + (w - 478) * .12, w), (u + 4, 546.4 - (u - 700) * .055)], .75, bgr(23, 18, 14), (1, 1), strength=.8)
        p.pen([(u + 1.1 + (w - 478) * .12, w), (u + 5.1, 545.6 - (u - 700) * .055)], .4, bgr(92, 72, 50), (1, 1), strength=.55)
    # The paving goes on under them: two rows of it, from just below.
    left, top, wide, high = 694, 542, 74, 30
    paving = np.zeros_like(p.paint)
    a, b = (left - p.left) * FINE, (top - p.top) * FINE
    paving[b:b + high * FINE, a:a + wide * FINE] = cv2.resize(MAP[top + 19:top + 19 + high, left + 13:left + 13 + wide], (wide * FINE, high * FINE), interpolation=cv2.INTER_CUBIC)
    p.lay(paving, was * foot)
    p.dim(was * foot * ease(8.5 - (y - (547 - (x - 700) * .055)) + p.noise(3, 82), 0, 4), (.62, .56, .54))
    p.pen([(697, 547.4), (727, 545.6), (758, 543.8)], .9, bgr(24, 18, 15), (1, 1))
    # The post of the awning down to the floor, and the rail they leaned on, bare, on its two pegs.
    p.pen([(734.6, 490), (735.8, 546)], 4., ends=(1, 1))
    p.pen([(734.6, 490), (735.8, 545)], 2.6, bgr(134, 82, 44), (1, 1))
    p.pen([(735.5, 490), (736.7, 545)], .7, bgr(226, 150, 84), (1, 1), strength=.85)
    for u, w in ((698, 505.6), (741, 502.4)):
        p.pen([(u, w), (u + .6, w + 5)], 2.4, ends=(1, 1))
        p.pen([(u, w), (u + .6, w + 4.4)], 1.1, bgr(132, 88, 52), (1, 1))
    plank(p, (688.6, 505), (752.4, 500.6), 3.6, (150, 98, 58), 21, (-.6, 2.4))
    # Two offcuts, and the splinters of the others.
    plank(p, (693.4, 528), (703.2, 565.6), 5.4, (196, 124, 66), 22, (-3, .4))
    plank(p, (714, 563), (738.6, 558.6), 5.4, (176, 104, 54), 26, (-1.4, 1.6))
    rng = np.random.default_rng(83)
    for _ in range(16):
        u, w, turn = rng.uniform(704, 756), rng.uniform(551, 566), rng.uniform(0, np.pi)
        d = np.array((np.cos(turn), .5 * np.sin(turn))) * rng.uniform(.8, 2.1)
        p.pen([(u - d[0] - .3, w - d[1] + .4), (u + d[0] - .3, w + d[1] + .4)], .7, bgr(92, 62, 44), strength=.7)
        p.pen([(u - d[0], w - d[1]), (u + d[0], w + d[1])], .55, (bgr(238, 184, 110), bgr(206, 142, 78))[rng.integers(2)])


def emptied_crates(p):
    """The two crates of the grocery's stall once the fruit is gone."""
    inside = [(1165.7, 559.2), (1177.2, 541.8), (1201.4, 545.2), (1189.1, 563)]
    p.lay(bgr(66, 43, 29) * (1 + .12 * p.noise(1.6, 91)), p.mask(inside))
    p.blob([inside[1], inside[2], (1199.4, 551.2), (1178.6, 547.8)], bgr(112, 73, 44))
    p.pen([(1178.2, 544.6), (1200.4, 548)], .6, bgr(70, 45, 29), (1, 1), strength=.8)
    # The slats of its bottom, the light on them stopped by the side they stand against.
    far, near = np.array([(1179, 548), (1199.2, 551.4)]), np.array([(1168.4, 559.4), (1189.4, 562.8)])
    for i in range(5):
        a, b = i / 5 + .025, (i + 1) / 5 - .025
        slat = [far[0] + (far[1] - far[0]) * a, far[0] + (far[1] - far[0]) * b, near[0] + (near[1] - near[0]) * b, near[0] + (near[1] - near[0]) * a]
        p.blob(slat, bgr(176, 117, 68) * (1 - .1 * (i % 2)) if i < 3 else bgr(112, 74, 46))
        p.pen([slat[0], slat[3]], .4, bgr(232, 172, 106), (1, 1), strength=.8 if i < 3 else .3)
        p.pen([slat[1], slat[2]], .45, bgr(38, 26, 20), (1, 1))
    p.pen([(1179, 547.9), (1199.4, 551.3)], .7, bgr(34, 23, 18), (1, 1))
    p.pen([(1166.6, 558.8), (1177.6, 542.4)], 1.5, bgr(52, 33, 23), (1, 1), strength=.9)
    p.pen([(1166.2, 559.8), (1189, 563.5)], .7, bgr(46, 30, 22), (1, 1), strength=.9)
    # A few straws, and the wicker of the other one.
    rng = np.random.default_rng(92)
    for _ in range(7):
        u, w = rng.uniform(1172, 1192), rng.uniform(551, 560)
        p.pen([(u - 1.6, w + rng.normal(0, .5)), (u, w - .5), (u + 1.6, w + rng.normal(0, .5))], .45, bgr(238, 196, 104), smooth=True)
    for ring in ([(1135, 540.6), (1139.6, 539), (1140.4, 544.6), (1135.4, 545.2)], [(1139.6, 545), (1143.8, 539), (1146.4, 538.9), (1148.4, 547.6), (1139.8, 548)],
                 [(1152.4, 540), (1157.8, 540), (1158.2, 546.6), (1153, 546.8)]):
        p.lay(bgr(84, 58, 35) * (1 + .16 * p.noise(1.1, 93)), p.mask(ring, .3))
    p.pen([(1134.6, 545.4), (1148.8, 548)], .6, bgr(48, 32, 22), (1, 1))
    for u in (1137.4, 1141.6, 1145.4, 1155):
        p.pen([(u, 539.6), (u + .3, 546)], .45, bgr(126, 88, 52), strength=.75)


POST = read(RAW / "plate_loc_post.png")
# The envelopes on the floor of the post office, by their four corners there.
ENVELOPES = [[(201.7, 606.2), (231.4, 593.8), (253.4, 604.8), (224.5, 616.6)], [(185.9, 665.5), (205.2, 651), (231.4, 657.2), (210.7, 673.1)],
             [(165.2, 764.8), (210.7, 753.1), (221, 762.8), (174.8, 776.6)], [(361, 934.5), (414.8, 932.4), (415.5, 951.7), (361.7, 954.5)],
             [(519, 973.8), (551.4, 954.5), (583.1, 968.3), (551.4, 989)], [(849.3, 826.2), (894.8, 813.8), (908.6, 825.5), (861.7, 838.6)],
             [(892.1, 895.9), (917.6, 885.5), (956.2, 901.4), (934.1, 916.6)], [(776.9, 957.2), (827.2, 942.8), (839, 957.9), (788.6, 971.7)],
             [(997.6, 960), (1020.3, 946.2), (1060.3, 966.9), (1036.2, 978.6)], [(1149.3, 935.2), (1194.8, 920), (1210.7, 934.5), (1163.8, 950.3)]]


def envelope(which):
    """One of them cut out along its ink, and where its middle is."""
    corners = np.array(ENVELOPES[which])
    l, t = np.floor(corners.min(0)).astype(int) - 3
    r, b = np.ceil(corners.max(0)).astype(int) + 4
    middle = corners.mean(0)
    alpha = area((b - t, r - l), middle + (corners - middle) * 1.02 - (l, t), .5)
    return np.dstack([POST[t:b, l:r], alpha * 255]), corners - (l, t)


def letter(p, x, y, which, wide, turn, mirror):
    """A letter on the ground. They are larger than life, like the flowers and the fruit of this painting: an envelope
    has to be read as one from the whole map."""
    art, corners = envelope(which)
    middle = corners.mean(0)
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    # Turned on the ground, which is seen from low down, then set at its size.
    flat = np.diag([1, .55]) @ np.array([[c, -s], [s, c]]) @ np.diag([-1 if mirror else 1, 2.])
    shape = flat * wide / np.ptp((corners - middle) @ flat.T, axis=0)[0]
    rim = (corners - middle) @ shape.T
    p.dim(p.mask(rim * 1.04 + (x - 1.5, y + 1.1), .25), (.6, .5, .46))
    p.blob(rim * (1 + 2.5 / wide, 1 + 2.5 / np.ptp(rim[:, 1])) + (x, y), bgr(36, 25, 19))
    p.stick(art, np.column_stack([shape, np.array((x, y)) - shape @ middle]), tone=np.float32((1.08, 1.16, 1.2)))
    # The two edges of the flap, too fine to be left by the reduction, and the light on the far one.
    a, b, c_, d = rim + (x, y)
    heart = (a + b + c_ + d) / 4 + ((c_ + d) / 2 - (a + b) / 2) * .12
    p.pen([a, heart, b], .95, bgr(104, 66, 44), (1, 1), strength=.95, wobble=.03)
    p.pen([a, b], .5, bgr(255, 246, 222), (1, 1), strength=.8, wobble=.03)
    p.blob([heart + (.8 * np.cos(t), .65 * np.sin(t)) for t in np.linspace(0, 6.28, 9)], bgr(168, 50, 36))


# Where they lie: before the door, round the van and down the lane, never on a wall, a tree or the garage's roof.
STREWN = [(296, 289, 5, 0), (322, 297, 6, 4), (263, 301.5, 2, 12), (345, 286.5, 7, -8), (357, 302, 8, 0), (292, 307, 9, 6), (238, 296, 3, 8), (424, 294, 1, 0),
          (459, 293, 6, -12), (474, 275, 7, 10), (493, 295, 2, 0), (462, 314, 9, -6), (451, 335, 4, 0), (512, 283, 8, 16), (481, 338, 5, -24), (538, 292, 0, 0),
          (467, 357, 6, 8), (572, 288, 7, -14), (614, 304, 3, 10), (634, 326, 6, 0)]


# Those the wind still has: src/render/village-week.ts draws them there, over the shade each has on the ground.
FLYING = [(302, 292), (356, 270), (445, 269), (502, 295), (534, 257), (595, 271)]


def letters(p):
    """The round of the Mail Carrier, all over the ground before the post office."""
    rng = np.random.default_rng(101)
    for x, y in FLYING:
        p.dim(p.mask([(x - 4 + 6 * np.cos(t), y + 15 + 2 * np.sin(t)) for t in np.linspace(0, 6.28, 20)], .7), (.74, .66, .64))
    for x, y, which, turn in sorted(STREWN, key=lambda a: a[1]):
        letter(p, x, y, which, 15 + .022 * (y - 280) + rng.normal(0, .5), turn, rng.random() < .4)


def flying(p, which, corners):
    """A letter in the wind over the middle of its window."""
    art, around = envelope(which)
    middle = np.array((p.left + p.wide / 2, p.top + p.high / 2))
    corners = np.array(corners) + middle
    p.blob((corners - middle) * 1.12 + middle, bgr(40, 28, 21))
    p.lay((p.skin(art[..., :3], corners, around) * np.float32((1.12, 1.13, 1.12))).clip(0, 255), p.mask(corners, .05))
    a, b, c_, d = corners
    heart = corners.mean(0) + ((c_ + d) / 2 - (a + b) / 2) * .1
    p.lay(bgr(206, 160, 116), p.mask([d, c_, corners.mean(0) + ((c_ + d) - (a + b)) * .2], .3) * .55)
    p.pen([a, heart, b], .8, bgr(134, 88, 58), (1, 1), strength=.9, wobble=.03)
    p.pen([a, b], .6, bgr(255, 248, 226), (1, 1), strength=.9, wobble=.03)
    p.blob([heart + (.95 * np.cos(t), .85 * np.sin(t)) for t in np.linspace(0, 6.28, 9)], bgr(168, 50, 36))


def chair(p, x, y, yaw, red=1.):
    """A folding chair of the village hall, empty: the tube of its back runs down to its front feet, the other pair
    crosses it under the seat."""
    m = Solid((x, y), 25.5, yaw, (.22, .25), .3, 60)
    tube = lambda points, width=1.7: (p.pen(m(*points), width, ends=(1, 1), wobble=.04), p.pen(m(*points), width * .4, bgr(116, 92, 74), (1, 1), wobble=.04))
    for side in (.44, 0):
        tube([(side, .52, 0), (side, .06, .44)])
        tube([(side, -.03, 0), (side, .34, .5), (side, .5, .9)])
    vinyl = p.skin(MATERIALS[380:560, 40:560], m((0, .5, .9), (.44, .5, .9), (.44, .44, .56), (0, .44, .56)))
    back = m((.01, .5, .9), (.12, .515, .945), (.32, .515, .945), (.43, .5, .9), (.43, .43, .56), (.01, .43, .56))
    seat = m((-.01, .42, .47), (.45, .42, .47), (.46, -.02, .46), (.42, -.06, .455), (.02, -.06, .455), (-.02, -.02, .46))
    edge = m((-.02, -.02, .46), (.02, -.06, .455), (.42, -.06, .455), (.46, -.02, .46), (.46, -.02, .41), (.42, -.06, .405), (.02, -.06, .405), (-.02, -.02, .41))
    p.lay((vinyl * np.float32((.95, .92, .86)) * red).clip(0, 255), p.mask(back))
    p.pen([*back, back[0]], .95, ends=(1, 1), wobble=.05)
    p.pen(m((.05, .51, .89), (.39, .51, .89)), .6, bgr(250, 150, 108), (.6, .6), strength=.85, wobble=.04)
    p.blob(edge, bgr(112, 36, 26) * red)
    p.lay((p.skin(MATERIALS[380:560, 40:560], m((0, .42, .47), (.45, .42, .47), (.45, -.06, .46), (0, -.06, .46))) * np.float32((1.3, 1.28, 1.14)) * red).clip(0, 255), p.mask(seat))
    p.pen(np.vstack([edge[3:], edge[:1]]), .9, ends=(1, 1), wobble=.05)
    p.pen([*seat, seat[0]], .75, ends=(1, 1), wobble=.05)
    p.pen(m((.08, .3, .475), (.4, .3, .475)), .8, bgr(255, 176, 130), (.4, .4), strength=.7, wobble=.04)


def chairs(p):
    """The chairs of the hall, brought out on the square before its steps: one for each house."""
    rng = np.random.default_rng(111)
    row = [(1289 + 15.9 * i + rng.normal(0, .7), 283.4 + 2.35 * i + rng.normal(0, .5), 26.6 + rng.normal(0, 5)) for i in range(8)]
    row[5] = (row[5][0] - .4, row[5][1] + 2.2, 40)
    for x, y, yaw in row:
        m = Solid((x, y), 25.5, yaw, (.22, .25), .3, 60)
        feet = m((-.02, -.05, 0), (.46, -.05, 0), (.46, .52, 0), (-.02, .52, 0))
        p.dim(p.mask(feet + (-3.4, .3), .7), (.74, .64, .6))
    for x, y, yaw in row:
        chair(p, x, y, yaw, rng.uniform(.92, 1.06))


def portrait(name, hatch=9):
    """A neighbour's portrait with its hatching and its thin lines melted: at the size of a window only the masses of it
    are left, and its main lines are drawn again over them."""
    art = cv2.imread(str(ROOT / f"public/assets/sprites/{name}.webp"), cv2.IMREAD_UNCHANGED).astype(np.float32)
    solid = art[..., 3] > 200
    spread = cv2.GaussianBlur(np.dstack([art[..., :3] * solid[..., None], solid.astype(np.float32)]), (0, 0), 6)
    filled = np.where(solid[..., None], art[..., :3], spread[..., :3] / np.maximum(spread[..., 3:], 1e-3))
    return cv2.medianBlur(np.round(filled).clip(0, 255).astype(np.uint8), hatch).astype(np.float32), art[..., 3:] / 255


# How each of them is seen: what is kept of the portrait (its outline, in its own pixels), how many of these make one of
# the map's, the middle of its foot, its main lines, and what the forearms on the sill are dressed in.
SKIN = bgr(238, 168, 104)
PEOPLE = {
    "mail": dict(
        art="por_mail_alive", scale=11.8, foot=(118, 250),
        keep=[(24, 108), (28, 60), (50, 20), (90, 0), (122, 6), (140, 18), (165, 12), (176, 26), (170, 48), (182, 60), (188, 92), (174, 112), (170, 130), (146, 142), (148, 158), (170, 184),
              (194, 206), (208, 230), (210, 262), (26, 262), (24, 228), (40, 203), (76, 180), (88, 152), (60, 152), (28, 138)],
        lines=[(1., [(47, 97), (29, 82), (29, 58), (47, 26), (78, 6), (108, 3), (122, 8), (129, 21)]), (1., [(47, 97), (70, 62), (98, 55), (124, 38), (138, 32)]),
               (1., [(129, 21), (150, 15), (168, 17), (172, 28), (167, 42), (157, 49), (140, 34)]), (.8, [(97, 62), (90, 84), (97, 108), (100, 120), (118, 129), (146, 130), (166, 126), (172, 114), (167, 96), (171, 70)]),
               (.9, [(106, 60), (116, 54), (131, 56)]), (.8, [(147, 54), (157, 50)]), (.7, [(128, 100), (146, 102), (164, 95)]), (.6, [(160, 72), (161, 82), (148, 86)]),
               (.8, [(98, 126), (97, 152), (134, 200)]), (.8, [(144, 136), (142, 160), (158, 196)]), (.9, [(78, 168), (106, 214), (130, 202)])],
        dots=[(1.1, (123, 69)), (1., (153, 65))], light=[(.7, bgr(255, 214, 160), [(150, 24), (163, 24)])],
        sleeve=bgr(98, 100, 112), hand=SKIN, half=9.4),
    "mower": dict(
        art="por_mower_alive", scale=10.6, foot=(150, 292),
        keep=[(48, 90), (66, 40), (110, 8), (150, 0), (172, 26), (196, 44), (210, 62), (212, 78), (228, 90), (232, 118), (208, 140), (194, 160), (222, 192), (252, 206), (268, 230), (274, 304), (28, 304), (32, 236), (92, 198), (100, 170), (70, 146), (44, 112)],
        lines=[(1., [(98, 60), (112, 40), (140, 30), (168, 36), (188, 48)]), (1., [(98, 60), (116, 80), (118, 104)]), (.9, [(86, 118), (92, 106), (106, 106), (116, 118), (118, 134), (100, 134), (88, 122)]),
               (1., [(126, 132), (148, 146), (176, 144), (208, 132), (228, 120), (228, 104)]), (.8, [(200, 60), (208, 64), (206, 80), (182, 80)]), (.8, [(120, 138), (122, 176), (172, 236)]), (.8, [(194, 156), (192, 190), (180, 238)]),
               (.9, [(104, 172), (94, 196), (118, 244), (146, 218)]), (.9, [(196, 168), (222, 196), (230, 228), (206, 208), (182, 240)]), (.6, [(182, 244), (190, 300)])],
        shapes=[(bgr(40, 28, 24), [(172, 112), (178, 90), (196, 82), (214, 80), (226, 92), (208, 92), (190, 100)]), (bgr(48, 33, 26), [(130, 62), (140, 51), (166, 54), (172, 60), (148, 58)]), (bgr(48, 33, 26), [(180, 50), (190, 42), (194, 56), (184, 58)])],
        dots=[(.8, (156, 67))], light=[(.8, bgr(238, 226, 150), [(92, 198), (118, 240), (142, 216)]), (.7, bgr(255, 206, 150), [(130, 40), (164, 44)])],
        sleeve=SKIN, hand=bgr(160, 112, 58), half=12.2),
    "chief": dict(
        art="por_chief_alive", scale=13.8, foot=(160, 284),
        keep=[(38, 128), (40, 88), (90, 28), (150, 0), (196, 10), (212, 34), (208, 60), (230, 72), (224, 88), (222, 118), (240, 142), (232, 176), (212, 206), (250, 224), (278, 246), (284, 296), (28, 296), (28, 246), (46, 230), (92, 208), (92, 190), (62, 170), (58, 146)],
        lines=[(1.1, [(60, 140), (38, 122), (42, 88), (92, 27), (150, 3), (192, 10), (209, 32), (204, 56)]), (1.1, [(98, 92), (140, 88), (180, 70), (204, 72), (222, 84), (230, 72), (214, 60)]),
               (.9, [(84, 140), (90, 130), (106, 130), (116, 146), (118, 170), (104, 166), (88, 152)]), (1., [(120, 170), (140, 190), (190, 196), (222, 186), (232, 166)]), (.7, [(214, 100), (222, 118), (206, 132), (186, 130)]),
               (1., [(104, 196), (170, 262), (186, 228)]), (1., [(204, 226), (218, 258), (222, 210)]), (.9, [(100, 200), (110, 262)])],
        shapes=[(bgr(214, 164, 62), [(154, 22), (166, 12), (184, 18), (184, 40), (176, 52), (162, 42)]), (bgr(206, 156, 60), [(84, 122), (110, 94), (150, 68), (190, 54), (204, 60), (190, 62), (152, 76), (114, 102), (92, 124)]),
                (bgr(196, 186, 170), [(160, 164), (176, 142), (200, 130), (226, 134), (238, 146), (208, 148), (184, 162)]), (bgr(44, 34, 32), [(142, 100), (152, 88), (186, 96), (186, 104), (156, 98)]), (bgr(44, 34, 32), [(200, 98), (212, 88), (218, 96), (208, 102)])],
        dots=[(.9, (168, 107)), (.7, (208, 104))], light=[(.7, bgr(150, 140, 148), [(98, 44), (140, 16)])],
        sleeve=bgr(76, 68, 80), hand=SKIN, cuff=bgr(222, 172, 70), half=10.),
    "mayor": dict(
        art="por_mayor_alive", scale=11.6, foot=(200, 274),
        keep=[(82, 84), (90, 60), (116, 30), (160, 14), (186, 0), (206, 14), (228, 26), (234, 56), (244, 78), (248, 108), (226, 122), (222, 142), (252, 162), (288, 178), (300, 214), (302, 286), (100, 286), (98, 226), (96, 178), (120, 156), (160, 148), (110, 134), (84, 108)],
        lines=[(1., [(140, 142), (100, 128), (86, 102), (82, 80), (92, 62), (118, 30), (158, 18), (186, 3), (204, 12), (212, 26)]), (.9, [(182, 34), (168, 66), (166, 82)]), (.8, [(212, 26), (228, 28), (232, 56)]),
               (.9, [(172, 106), (188, 117), (224, 116), (244, 108), (240, 90), (240, 70)]), (.7, [(232, 60), (234, 70), (218, 74)]), (.8, [(204, 88), (220, 92), (236, 84)]), (.8, [(174, 120), (174, 142), (216, 178)]), (.8, [(222, 122), (222, 152), (236, 188)]),
               (.8, [(156, 154), (188, 214), (204, 244)]), (.9, [(120, 158), (160, 222), (172, 246)]), (.9, [(254, 164), (270, 214), (272, 244)])],
        shapes=[(bgr(172, 62, 50), [(206, 88), (222, 90), (238, 82), (236, 92), (222, 96)]), (bgr(92, 64, 48), [(184, 50), (200, 44), (212, 50), (198, 50)])],
        dots=[(1., (201, 59)), (.8, (228, 56))], light=[(1., bgr(255, 238, 188), [(150, 34), (112, 60), (100, 86)]), (.9, bgr(255, 238, 188), [(176, 22), (160, 52)])],
        sleeve=bgr(158, 66, 58), hand=SKIN, cuff=bgr(240, 214, 170), half=9.6),
}


def person(p, name, foot, slope, mirror=False):
    """One of them leaning at a window, forearms on the sill, whose edge goes through `foot`."""
    who = PEOPLE[name]
    paint, alpha = portrait(who["art"])
    k = 1 / who["scale"]
    way = np.array([(-k if mirror else k, 0, 0), (0, k, 0)], np.float64)
    way[:, 2] = np.array(foot) - way[:, :2] @ who["foot"]
    at = lambda points: np.array(points, np.float64).reshape(-1, 2) @ way[:, :2].T + way[:, 2]
    kept = area(paint.shape[:2], who["keep"], .8) * (alpha > .5)
    kept = cv2.GaussianBlur(kept.astype(np.float32), (0, 0), 1.2).reshape(*paint.shape[:2], 1)
    outline = cv2.dilate(kept, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(who["scale"] * 1.5) | 1,) * 2)).reshape(kept.shape)
    p.stick(np.dstack([np.full_like(paint, 1) * INK, outline * 255]), way)
    p.stick(np.dstack([paint, kept * 255]), way, tone=np.float32((1.06, 1.08, 1.08)))
    for colour, points in who.get("shapes", ()):
        p.blob(at(points), colour)
    for width, points in who["lines"]:
        p.pen(at(points), width, smooth=True, wobble=.03)
    for size, spot in who["dots"]:
        (x, y), = at(spot)
        p.blob([(x + size * .5 * np.cos(t), y + size * .55 * np.sin(t)) for t in np.linspace(0, 6.28, 9)], INK)
    for width, colour, points in who["light"]:
        p.pen(at(points), width, colour, smooth=True, wobble=.03, strength=.85)
    # The forearms, one over the other: they hide the foot of the portrait.
    half, side = who["half"], -1 if mirror else 1
    on = lambda points: [(foot[0] + side * u, foot[1] + side * u * slope - v) for u, v in points]
    for elbow, up in ((1, 1.6), (-1, 0)):
        limb = [(elbow * half, -.2), (elbow * (half + .5), up + 2.2), (elbow * (half - 1.6), up + 4.6), (-elbow * half * .2, up + 3.7), (-elbow * half * .24, up + .4), (elbow * half * .4, -.2)]
        fist = [(-elbow * half * .16, up + .2), (-elbow * half * .16, up + 3.8), (-elbow * half * .36, up + 3.9), (-elbow * half * .56, up + 2.7), (-elbow * half * .54, up + .8), (-elbow * half * .34, up)]
        for shape, colour in ((fist, who["hand"]), (limb, who["sleeve"])):
            p.blob(on(shape), colour)
            p.pen(on([shape[0], shape[-1]]), 1.6, colour * .62, (1, 1), strength=.8, wobble=.02)
            p.pen(on([*shape, shape[0]]), .85, ends=(1, 1), wobble=.03)
        p.pen(on([(elbow * (half - 2.2), up + 3.9), (0, up + 3.1)]), .6, np.minimum(who["sleeve"] * 1.45, 250), strength=.8, wobble=.02)
        if "cuff" in who:
            p.pen(on([(-elbow * half * .14, up + .9), (-elbow * half * .12, up + 3.2)]), 1., who["cuff"], (1, 1), wobble=.02)
    if name == "mail":
        # The parcel she is never without, on the sill beside her.
        for shape, colour in (([(3., -.4), (10.4, -.4), (10.4, 5.4), (3., 5.4)], bgr(204, 140, 76)), ([(3., 5.4), (10.4, 5.4), (9.6, 7.4), (4.2, 7.4)], bgr(244, 194, 124))):
            p.blob(on(shape), colour)
            p.pen(on([*shape, shape[0]]), .85, ends=(1, 1), wobble=.03)
        for line in ([(6.8, -.2), (6.8, 5.4), (7., 7.3)], [(3.2, 2.8), (10.2, 2.8)]):
            p.pen(on(line), .6, bgr(92, 56, 32), (1, 1), wobble=.03)
        p.pen(on([(3.6, 5.), (9.8, 5.)]), .5, bgr(246, 200, 136), strength=.7, wobble=.02)


# The lantern of the square: it stands in front of the second window of the village hall.
LANTERN = [(1415.6, 219), (1415.2, 214), (1417, 211.6), (1420, 212.6), (1420.4, 216.6), (1425.8, 222), (1424.4, 226), (1420.6, 234), (1420.6, 260), (1415.6, 260), (1415.6, 233), (1412.2, 225.4), (1410.8, 222.6), (1412, 219.8)]


def opened(p, hole, name, foot, slope):
    """The window thrown open where one of them leans: the dark of the room, and the shade he throws on the wall and the sill."""
    _, y = p.grid()
    top, low = min(b for _, b in hole), max(b for _, b in hole)
    room = p.mask(hole, .2)
    p.lay(over(np.broadcast_to(bgr(27, 23, 20), p.paint.shape), bgr(66, 46, 32), ease(y, top + 6, low)) * (1 + .1 * p.noise(1.8, 61)), room)
    if name == "mayor":
        # Its shutters were closed: they are folded back on the wall, and the light catches the side of the opening.
        (l, a), (r, b), *_ = hole
        p.lay(bgr(196, 118, 70) * (1 + .06 * p.noise(2, 62)), p.mask([hole[0], (l + 3, a + .4), (l + 3, low - 1.2), hole[3]], .15))
        for hinge, way in ((l - .4, -1), (r + .4, 1)):
            far = hinge + way * 9.8
            tip = lambda u, v: v + (u - l) * slope
            leaf = [(hinge, tip(hinge, a + .6)), (far, tip(far, a + .6)), (far, tip(far, low - 2.2)), (hinge, tip(hinge, low - 2.2))]
            p.dim(p.mask(np.array(leaf) + (-1.8, 1.4), .5), (.66, .6, .58))
            boards = piece(1376, 197, 8, 18)
            p.lay((p.skin(boards, leaf) * ((1.02, 1.04, 1.04) if way > 0 else (.9, .9, .9))).clip(0, 255), p.mask(leaf))
            for v in (.14, .82):
                u0, u1 = (hinge + way * .6, leaf[0][1] * (1 - v) + leaf[3][1] * v), (far - way * .6, leaf[1][1] * (1 - v) + leaf[2][1] * v)
                p.pen([u0, u1], 2.2, bgr(44, 42, 28), (1, 1))
                p.pen([u0, u1], 1.3, bgr(150, 140, 92), (1, 1))
            p.pen([(hinge + way * 4.9, leaf[0][1] + 1), (hinge + way * 4.9, leaf[3][1] - .6)], .6, bgr(52, 50, 34), (1, 1), strength=.8)
            p.pen([*leaf, leaf[0]], 1.1, ends=(1, 1))
    p.pen([*hole, hole[0]], .8, ends=(1, 1))
    who = PEOPLE[name]
    k = 1 / who["scale"]
    p.dim(p.mask((np.array(who["keep"]) - who["foot"]) * k + foot + (-2.6, 1.2), .5) * (1 - room), (.62, .56, .56))
    half = who["half"]
    p.dim(p.mask([(foot[0] + u, foot[1] + u * slope + v) for u, v in ((-half - 1.6, -2), (half - .6, -2), (half - .6, 1.7), (-half - 1.6, 1.9))], .4), (.56, .5, .48))


def behind(p, points):
    """What stands in front of the sign stays there."""
    front = p.mask(points, .15)
    p.paint *= 1 - front
    p.through = p.through * (1 - front) + front


def gerard(p, foot, mirror=False):
    """Gérard before his bench, whole: the figure he has on the road, his wrench in hand."""
    paint, alpha = portrait("road_mechanic", 5)
    k = 1 / 5.6
    way = np.array([(-k if mirror else k, 0, 0), (0, k, 0)], np.float64)
    way[:, 2] = np.array(foot) - way[:, :2] @ (78, 312)
    at = lambda points: np.array(points, np.float64).reshape(-1, 2) @ way[:, :2].T + way[:, 2]
    outline = cv2.dilate(alpha, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))).reshape(alpha.shape)
    p.stick(np.dstack([np.full_like(paint, 1) * INK, outline * 255]), way)
    p.stick(np.dstack([paint, alpha * 255]), way, tone=np.float32((1.06, 1.12, 1.16)))
    p.blob(at([(44, 160), (54, 160), (53, 214), (42, 206), (36, 222), (29, 206), (26, 188)]), bgr(212, 74, 48))
    p.blob(at([(63, 34), (74, 36), (92, 29), (95, 39), (84, 45), (68, 43)]), bgr(168, 156, 144))
    p.blob(at([(50, 20), (58, 8), (72, 4), (66, 14), (60, 26), (52, 32)]), bgr(112, 98, 90))
    p.pen(at([(133, 88), (144, 62)]), 1.5, bgr(206, 196, 184), (1, 1))
    for width, points in ((.8, [(62, 28), (66, 42), (80, 45), (94, 40), (95, 28)]), (.8, [(70, 13), (80, 14), (89, 12)]),
                          (.9, [(62, 50), (76, 68), (84, 62), (92, 70), (101, 54)]), (1., [(50, 60), (74, 90)]), (1., [(98, 64), (110, 86)]), (.9, [(66, 84), (110, 82)]), (.9, [(66, 84), (60, 120)]), (.8, [(110, 82), (118, 122)]),
                          (1., [(60, 130), (118, 132)]), (1., [(8, 98), (24, 104), (40, 114)]), (1., [(48, 66), (46, 110), (60, 122)]), (.9, [(40, 142), (52, 152), (62, 138)]), (.9, [(118, 92), (138, 92), (136, 116), (118, 112)]),
                          (1.1, [(92, 176), (84, 214), (60, 270)]), (.9, [(98, 180), (84, 244), (86, 280)]), (.8, [(16, 284), (50, 292)]), (.8, [(84, 284), (118, 290)])):
        p.pen(at(points), width, smooth=len(points) > 2, wobble=.03)
    p.pen(at([(66, 8), (78, 6)]), .7, bgr(255, 206, 150), wobble=.02, strength=.8)
    p.pen(at([(24, 74), (40, 66)]), .8, bgr(255, 224, 168), wobble=.02, strength=.8)
    p.pen(at([(112, 136), (118, 176), (116, 214)]), .7, bgr(150, 132, 122), smooth=True, wobble=.02, strength=.8)


# The roof of the truck and its windscreen, in front of his boots.
CAB = [(338, 491), (350, 492), (354, 493), (358, 496), (360, 498), (362, 502), (366, 512), (366, 522), (338, 522)]

# What is left on the ground of the garage when the truck is out: from where it stands to the lane.
OUT = [(300, 550), (352, 557), (404, 554), (456, 544), (510, 538), (554, 541), (582, 556), (597, 582), (606, 616)]


def tyre_marks(p):
    """The way the truck took: two strips of dried mud over the paving, broken where the stones are uneven."""
    s, v = beside(p, OUT, .36)
    _, last = track(OUT, .36)
    here = ease(s, 4, 26) * (1 - ease(s, last - 90, last - 6))
    worn = .3 + .7 * ease(p.noise(6, 121) + .8 * p.noise(1.7, 122), -1.3, -.2)
    ink_ = 1 - ease(plate_grey(p), 60, 104)
    for side in (-23, 23):
        t = (v - side) / 8.4
        inside = ease(1 - np.abs(t) + .1 * p.noise(1.6, 123), 0, .25) * here
        lugs = ease(np.sin(2 * np.pi * (s / 7.6 + .5 * np.abs(t))), -.5, .2)
        groove = ease(np.abs(t), .06, .16)
        p.dim(inside * worn * (.5 + .5 * lugs * groove) * (1 - .7 * ink_), (.4, .41, .45))
        lip = ease(1 - np.abs((v - side + 9.6) / 1.4), 0, .6) * here * ease(p.noise(2.6, 124), -.1, .6)
        p.lay(bgr(226, 180, 138), lip * .7 * (1 - ink_))


def plate_grey(p):
    """How light the map is under the window."""
    return cv2.cvtColor(cv2.resize(MAP[p.top:p.top + p.high, p.left:p.left + p.wide], p.size, interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2GRAY)[..., None]


def blue_light(p):
    """The beacon on the station's car: the painting itself in its light, strongest on the roof and on the wall behind it."""
    x, y = p.grid()
    lit = cv2.resize(MAP[p.top:p.top + p.high, p.left:p.left + p.wide], p.size, interpolation=cv2.INTER_CUBIC)
    grey = plate_grey(p)
    far = np.hypot(x - 863, (y - 237) * 1.12) + 2.2 * p.noise(9, 131)
    light = .8 * (1 - ease(far, 9, 29)) + .36 * (1 - ease(far, 27, 44)) + .27 * (1 - ease(far, 42, 61))
    # The body of the car keeps it off its own side and off the ground before it.
    light = light * (1 - .45 * ease(y - (252 + .1 * np.abs(x - 863)), 0, 9))
    blue = grey * bgr(66, 142, 255) / 150 + bgr(6, 26, 70) * light
    p.lay(over(lit, blue.clip(0, 255), .88), light.clip(0, .92))
    p.lay(bgr(40, 110, 235), .8 * np.exp(-((x - 863) ** 2 / 90 + (y - 236.5) ** 2 / 46)))
    p.lay(bgr(120, 200, 255), .95 * np.exp(-((x - 862.8) ** 2 / 26 + (y - 237.2) ** 2 / 11)))
    p.lay(bgr(236, 252, 255), np.exp(-((x - 862.6) ** 2 / 8 + (y - 237) ** 2 / 4)))


def hand(p, long, wide):
    """A hand of the clock, straight up from the middle of its window: worn paint, and a side that takes the light."""
    x, y = p.left + p.wide / 2, p.top + p.high / 2
    shape = [(-wide * .5, .9), (-wide * .34, 3.), (wide * .34, 3.), (wide * .5, .9), (wide * .58, -long * .55), (wide * .16, -long), (-wide * .16, -long), (-wide * .58, -long * .55)]
    shape = np.array(shape) + (x, y)
    p.blob(shape, bgr(34, 24, 19))
    p.pen([*shape, shape[0]], .35, bgr(26, 18, 15), (1, 1), wobble=.02)
    p.pen([(x + wide * .2, y + 1), (x + wide * .26, y - long * .55), (x + .06, y - long * .9)], .5, bgr(120, 84, 58), (.6, .4), strength=.8, wobble=.02)
    p.blob([(x + 1.5 * np.cos(t), y + 1.5 * np.sin(t)) for t in np.linspace(0, 6.28, 14)], bgr(30, 21, 17))


def sole(p, side):
    """A shoe's print seen from above, toe up: earth pressed darker, the sole well apart from the heel or nothing says
    which it is once laid, and a lip the light catches."""
    at = lambda points: [(p.left + p.wide / 2 + side * u, p.top + p.high / 2 + v) for u, v in points]
    front = [(-.5, -7.2), (1.1, -7.1), (2.6, -5.8), (3., -3.6), (2.5, -1.2), (1.9, .8), (-1.4, .9), (-1.9, -1.), (-2.6, -3.7), (-2.1, -5.9)]
    heel = [(1.9, 3.1), (2.1, 4.9), (1.3, 6.5), (0, 7.), (-1.3, 6.4), (-1.8, 4.9), (-1.5, 3.1)]
    worn = .8 + .2 * ease(p.noise(1.5, 140 + side) + .6 * p.noise(.6, 142), -1., .4)
    for part in (front, heel):
        p.lay(bgr(244, 204, 148), p.mask(at(np.array(part) + (.9 * side, -.5)), .16) * .7 * worn)
        p.lay(bgr(50, 28, 20), p.mask(at(part), .12) * worn)


SIGNS = {
    "truck": (tow_truck, (222, 418, 206, 176)),
    "crooked": (crooked, (1050, 744, 100, 100)),
    "trail": (trail, (912, 694, 248, 250)),
    **{f"daisies-{kind}": (lambda p, kind=kind: daisies(p, kind), (1068, 744, 90, 42)) for kind in ("fresh", "faded", "whole")},
    "shop": (nailed_shop, (1066, 466, 176, 80)),
    "station": (nailed_station, (764, 208, 72, 58)),
    "rack": (emptied_rack, (682, 472, 86, 102)),
    "crates": (emptied_crates, (1130, 534, 78, 36)),
    "letters": (letters, (226, 270, 414, 92)),
    "chairs": (chairs, (1274, 254, 152, 58)),
    "gerard": (lambda p: (gerard(p, (365, 499)), behind(p, CAB)), (342, 434, 48, 74)),
    "gerard-back": (lambda p: (gerard(p, (365, 499), True), behind(p, CAB)), (342, 434, 48, 74)),
    "marks": (tyre_marks, (288, 514, 336, 110)),
    "beacon": (blue_light, (800, 174, 128, 128)),
}
# Where each of them leans: the hole of the window, and the middle of the front edge of its sill.
WINDOWS = {
    "home-1": ("mower", [(882.4, 702.4), (895.6, 700.6), (895.6, 737), (882.4, 738.8)], (893.8, 740.8), -.13, (866, 692, 50, 62)),
    "home-2": ("mower", [(945.6, 691), (957.4, 689.4), (957.4, 725.6), (945.6, 727)], (956.2, 730), -.13, (929, 682, 50, 60)),
    "police-1": ("chief", [(737.4, 220), (747.6, 218.4), (747.6, 243), (737.4, 244.6)], (745, 246.4), -.14, (724, 210, 42, 46)),
    "hall-1": ("mayor", [(1366, 188), (1384.6, 190.2), (1384.6, 220.8), (1366, 218.8)], (1375.4, 221.6), .13, (1346, 178, 58, 56)),
    "hall-2": ("mayor", [(1398.4, 191.8), (1416.8, 194), (1416.8, 224.2), (1398.4, 222)], (1407.6, 225.2), .13, (1378, 182, 58, 56)),
    "post-1": ("mail", [(236.4, 235.4), (248.4, 233.4), (248.4, 253), (236.4, 254.6)], (244.8, 256.4), -.14, (224, 224, 42, 42)),
    "police-2": ("chief", [(843.6, 204), (852.2, 202.6), (852.2, 227), (843.6, 228.2)], (849.4, 230.8), -.14, (829, 194, 42, 46)),
}
for sign, (name, hole, foot, slope, box) in WINDOWS.items():
    front = LANTERN if sign == "hall-2" else ()
    SIGNS[sign] = (lambda p, hole=hole, name=name, foot=foot, slope=slope, front=front: (opened(p, hole, name, foot, slope), len(front) and behind(p, front)), box)
    for way in ("", "-back"):
        SIGNS[f"{name}-{sign[-1]}{way}"] = (lambda p, name=name, foot=foot, slope=slope, way=way, front=front: (person(p, name, foot, slope, bool(way)), len(front) and behind(p, front)), box)
# What the game turns as it lays it down: painted round the middle of its window, and kept twice as fine as the map.
WINGS = [(0, [(-8.2, -3), (5.2, -6), (8.2, 2.6), (-5.4, 6)]), (6, [(-6.8, -5.8), (6.8, -3.6), (7.4, 4.8), (-6, 3.2)]), (4, [(-8, 1), (4.4, -5.6), (8.2, -1.4), (-4, 5.4)])]
LOOSE = {
    "hour": (lambda p: hand(p, 11, 2.7), (0, 0, 6, 24)),
    "minute": (lambda p: hand(p, 16.4, 1.9), (0, 0, 6, 36)),
    "print-left": (lambda p: sole(p, -1), (0, 0, 8, 16)),
    "print-right": (lambda p: sole(p, 1), (0, 0, 8, 16)),
    **{f"letter-{i}": (lambda p, i=i: flying(p, *WINGS[i]), (0, 0, 24, 18)) for i in range(3)},
}
# Painted only to be looked at: the game lays the first of the two windows' figure at the second one, and la Maire is
# always turned towards the square.
DOUBLES = {"mower-2", "mower-2-back", "chief-2", "chief-2-back", "mayor-1", "mayor-2"}


def on_map(name, ground=MAP):
    """A sign on its painting, and how much of the painting it leaves."""
    draw, (left, top, wide, high) = SIGNS[name]
    p = Paint((left, top, wide, high))
    draw(p)
    paint, through = p.done()
    out, left_ = ground.copy(), np.ones_like(ground)
    spot = np.s_[top:top + high, left:left + wide]
    out[spot], left_[spot] = paint + ground[spot] * through, through
    return out, left_, p


def lifted(name, ground):
    """A sign off its painting, at the size of the plate: its paint, how much it covers, and where its corner goes."""
    out, through, _ = on_map(name)
    alpha = (1 - plated(through).min(2, keepdims=True)).clip(0, 1)
    alpha[alpha < .012] = 0
    rows, columns = np.flatnonzero(alpha.any((1, 2))), np.flatnonzero(alpha.any((0, 2)))
    spot = np.s_[rows[0]:rows[-1] + 1, columns[0]:columns[-1] + 1]
    paint = (plated(out) - ground * (1 - alpha))[spot] / np.maximum(alpha[spot], .02)
    return paint, alpha[spot], (int(columns[0]), int(rows[0]))


def loose(name):
    """A piece the game turns, its pivot in the middle: a little too sharp, since turning it softens it again."""
    draw, box = LOOSE[name]
    p = Paint(box)
    draw(p)
    size = round(box[2] * PLATE * FINER), round(box[3] * PLATE * FINER)
    paint, through = (cv2.resize(field, size, interpolation=cv2.INTER_AREA) for field in (p.paint, p.through))
    paint, through = (field + .8 * (field - cv2.GaussianBlur(field, (0, 0), 1)) for field in (paint, through))
    alpha = (1 - through.min(2, keepdims=True)).clip(0, 1)
    return paint / np.maximum(alpha, .02), alpha, (0, 0)


def main():
    ask = argparse.ArgumentParser()
    ask.add_argument("signs", nargs="*")
    ask.add_argument("--look")
    asked = ask.parse_args()
    if asked.look:
        ground = MAP
        for name in asked.signs or SIGNS:
            ground, _, p = on_map(name, ground)
            back = cv2.resize(MAP[p.top:p.top + p.high, p.left:p.left + p.wide], p.size, interpolation=cv2.INTER_CUBIC)
            cv2.imwrite(f"{asked.look}/{name}-fine.png", np.round(p.paint + back * p.through).clip(0, 255).astype(np.uint8))
        cv2.imwrite(f"{asked.look}/plate.png", np.round(plated(ground)).clip(0, 255).astype(np.uint8))
        return
    bare = plated(MAP)
    pieces = {name: lifted(name, bare) for name in SIGNS if name not in DOUBLES} | {name: loose(name) for name in LOOSE}
    # The tallest first, side by side.
    table, x, y, row = {}, 0, 0, 0
    for name in sorted(pieces, key=lambda name: -pieces[name][0].shape[0]):
        high, wide = pieces[name][0].shape[:2]
        if x + wide > SHEET:
            x, y, row = 0, y + row, 0
        table[name] = dict(x=x, y=y, w=wide, h=high, left=pieces[name][2][0], top=pieces[name][2][1])
        x, row = x + wide + 2, max(row, high + 2)
    sheet, cover = np.zeros((y + row, SHEET, 3), np.float32), np.zeros((y + row, SHEET, 1), np.float32)
    for name, at in table.items():
        spot = np.s_[at["y"]:at["y"] + at["h"], at["x"]:at["x"] + at["w"]]
        sheet[spot], cover[spot] = pieces[name][:2]
    # Without loss: at this size the heart of a daisy is two pixels, and compression would leave it grey.
    pixels = np.round(np.dstack([sheet[..., ::-1], cover * 255])).clip(0, 255).astype(np.uint8)
    Image.fromarray(pixels).save(ROOT / "src/render/village-signs.webp", lossless=True, quality=100, method=6)
    lines = ",\n".join(f'  "{name}": {json.dumps(table[name])}' for name in pieces)
    (ROOT / "src/render/village-signs.json").write_text("{\n" + lines + "\n}\n")


if __name__ == "__main__":
    main()
