"""What the day leaves on the grass of the yard, and the birds that lift off it: painted out of the game's own pictures.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/yard-signs.py [--sheet DIR]

  shutters  a row of steps in the mud, both feet side by side where it stops
  mower     a strip of short grass, and the furrow where the blade went into the ground
  birds     black feathers, with a few leaves and twigs from the branches they left
  tyres     the ruts of twin wheels
  crowd     the lawn trodden down to the earth, one step over another
  moon      a wolf's prints with their claws, and further on two pairs of soles in step, wet and lit from above
  bridge    a red pennant of the convoy on its broken staff, held down by a bramble

Nothing here is a flat shape. The earth is the lane's own swatch (art/raw/tex_ground.png) worked in relief: what is
pressed into it is a hollow, lit from where the light comes in the yard's paintings, with its ink on the dark side. The
tufts standing round it are those of the lawn's swatch. The short grass is the strip of art/raw/plate_morning_mown.png,
the feathers are the long ones of the owl's wing (art/raw/night_owl_flight.png) without their bars, the pennant is cut
from the sheet of art/raw/moon_laundry.png, its staff from the planks of art/raw/wagon_materials.png, and the leaves,
twigs and bramble are the garden's (art/raw/yard_scatter.png, yard_flora.png).

Each sign is painted twice as it lies on the ground of the yard, first with the house beyond it, then turned half a circle
with the house before it, so that the light and whatever stands up keep their side. The other two approaches are the
mirror of these (`groundSign`, src/render/yard-visits.ts).

The birds are the wood pigeon of art/raw/village_wildlife.png in black, its wings taken off and set at each moment of a beat.

Writes public/assets/sprites/yard_signs.webp and yard_flock.webp, and their entries in the manifest.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
SPRITES = ROOT / "public/assets/sprites"
LISTING = ROOT / "public/assets/manifest.json"

# One picture, in pixels of the yard at its own size. It is worked FINE times larger than it ships.
W, H = 172, 96
DENSITY, FINE = 2.25, 4
K = DENSITY * FINE
CELL_X, CELL_Y = 32, 16  # half a cell of the ground on the screen (render/projection.ts)

INK = np.array([30, 19, 13], np.float32)
SILVER = np.array([190, 205, 214], np.float32)
# On the picture: from the left and from behind.
LIGHT = np.array([-.62, -.42, .66]) / np.linalg.norm([-.62, -.42, .66])


# --- small tools ---------------------------------------------------------------------------------------------------

def read(name, mode="RGB"):
    return np.asarray(Image.open(RAW / name).convert(mode)).astype(np.float32)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return (t * t * (3 - 2 * t)).astype(np.float32)


def over(under, colour, a):
    a = a[..., None]
    return under * (1 - a) + np.asarray(colour, np.float32) * a


def lay(picture, colour, a):
    """Lay a colour, or another picture, over an RGBA picture whose alpha goes from 0 to 1, in place."""
    a = np.clip(a, 0, 1)[..., None]
    under = picture[..., 3:]
    out = a + under * (1 - a)
    mixed = (np.asarray(colour, np.float32) * a + picture[..., :3] * under * (1 - a)) / np.maximum(out, 1e-4)
    picture[..., :3] = np.where(out > 1e-4, mixed, picture[..., :3])
    picture[..., 3:] = out


def resized(picture, size):
    """An RGBA picture at another size, without the colour of what is clear leaking into its rim."""
    flat = np.dstack([picture[..., :3] * picture[..., 3:], picture[..., 3]]).astype(np.float32)
    flat = cv2.resize(flat, size, interpolation=cv2.INTER_AREA if size[0] < picture.shape[1] else cv2.INTER_CUBIC)
    a = np.clip(flat[..., 3:], 0, 1)
    return np.dstack([np.where(a > .004, flat[..., :3] / np.maximum(a, .004), 0).clip(0, 255), a])


def turned(picture, matrix, shape):
    """An RGBA picture through an affine move, onto a clear one of that shape."""
    flat = np.dstack([picture[..., :3] * picture[..., 3:], picture[..., 3]]).astype(np.float32)
    flat = cv2.warpAffine(flat, np.float32(matrix), (shape[1], shape[0]), flags=cv2.INTER_AREA)
    a = np.clip(flat[..., 3:], 0, 1)
    return np.dstack([np.where(a > .004, flat[..., :3] / np.maximum(a, .004), 0).clip(0, 255), a])


def curve(points, n=12):
    """The points of a smooth closed outline through these ones."""
    p, out = np.array(points, np.float32), []
    for i in range(len(p)):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % len(p)], p[(i + 2) % len(p)]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


def noise(u, v, freq, seed):
    """Three octaves of the same uneven ground whichever way it is seen, 0 to 1."""
    grid, out, amp, total = np.random.default_rng(seed).random((64, 64)).astype(np.float32), 0, 1., 0.
    for _ in range(3):
        at = ((u * freq + 31) % 62).astype(np.float32), ((v * freq + 29) % 62).astype(np.float32)
        out, total = out + amp * cv2.remap(grid, *at, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), total + amp
        amp, freq = amp * .5, freq * 2.03
    return out / total


# --- the ground ----------------------------------------------------------------------------------------------------

SWATCH = read("tex_ground.png")
GRASS, DIRT = SWATCH[:627, :627], SWATCH[:627, 627:]


class Ground:
    """One picture of the ground: where each of its pixels lies, `u` cells from the hedge toward the house and `v`
    cells across, and what has been done to the earth there."""

    def __init__(self, view):
        ys, xs = np.mgrid[0:round(H * K), 0:round(W * K)].astype(np.float32)
        x, y = ((xs + .5) / K - W / 2) / CELL_X, ((ys + .5) / K - H / 2) / CELL_Y
        self.side = 1 if view == 0 else -1
        self.u, self.v = self.side * (x - y) / 2, self.side * (x + y) / 2
        self.shape = xs.shape
        self.height, self.pressed, self.ink = (np.zeros(self.shape, np.float32) for _ in range(3))
        self.halo = np.full(self.shape, 9, np.float32)

    def at(self, u, v):
        """A point of the ground, in pixels of the work."""
        u, v = u * self.side, v * self.side
        return ((u + v) * CELL_X + W / 2) * K, ((v - u) * CELL_Y + H / 2) * K

    def near(self, u, v, reach):
        """The part of the picture within `reach` cells of a point."""
        x, y = self.at(u, v)
        rx, ry = reach * CELL_X * 1.5 * K, reach * CELL_Y * 1.5 * K
        return np.s_[max(0, int(y - ry)):max(0, int(y + ry)), max(0, int(x - rx)):max(0, int(x + rx))]

    def uneven(self, freq, seed):
        return noise(self.u, self.v, freq, seed)


FIELD = 420  # pixels to a cell in the distance fields of the shapes


def field(polygons, size=1.3):
    """How far each point is from the edge of a shape one cell long, negative inside, or outside its hollows."""
    n = int(size * FIELD)
    mask = np.zeros((n, n), np.uint8)
    for p in polygons:
        cv2.fillPoly(mask, [np.round((np.array(p) + size / 2) * FIELD * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    mask = (mask > 127).astype(np.uint8)
    away = cv2.distanceTransform(1 - mask, cv2.DIST_L2, 5) - cv2.distanceTransform(mask, cv2.DIST_L2, 5)
    return (away / FIELD).astype(np.float32), size


def oval(x, y, rx, ry, turn):
    t = np.linspace(0, 2 * np.pi, 40)
    c, s = np.cos(turn), np.sin(turn)
    return np.stack([rx * np.cos(t), ry * np.sin(t)], 1) @ np.array([[c, s], [-s, c]]) + (x, y)


# A left sole and its heel from above, the toe up. A wolf's forefoot: the pad, four toes, the claws clear of them.
SOLE = field([
    curve([(-.02, -.5), (.09, -.47), (.17, -.36), (.185, -.22), (.15, -.06), (.115, .06), (-.09, .07), (-.145, -.06), (-.17, -.22), (-.14, -.39)]),
    curve([(.10, .15), (.115, .30), (.085, .44), (0, .49), (-.085, .44), (-.105, .30), (-.09, .15)])])
PAW = field([
    curve([(0, .04), (.12, .08), (.22, .22), (.18, .35), (.08, .34), (0, .31), (-.08, .34), (-.18, .35), (-.22, .22), (-.12, .08)]),
    oval(-.285, .02, .080, .125, -.42), oval(-.108, -.17, .082, .135, -.12), oval(.108, -.17, .082, .135, .12), oval(.285, .02, .080, .125, .42),
    *(np.array([(x - .026, y), (x + .026, y), (x + lean, y - .11)]) for x, y, lean in
      [(-.365, -.165, -.035), (-.13, -.37, -.012), (.13, -.37, .012), (.365, -.165, .035)])])
FOOT = field([curve([(0, -.40), (.20, -.36), (.38, -.16), (.36, .12), (.24, .36), (0, .38), (-.24, .36), (-.36, .12), (-.38, -.16), (-.20, -.36)])])


def press(g, shape, u, v, turn=0., size=.45, flip=False, deep=1., tread=0., ragged=.02, around=None):
    """Presses a shape into the earth, over whatever is there already. Its lip follows it, or the outline `around` it."""
    distance, room = shape
    part = g.near(u, v, .8 * size)
    du, dv = (g.u[part] - u) / size, (g.v[part] - v) / size
    c, s = np.cos(turn), np.sin(turn)
    along, across = du * c + dv * s, dv * c - du * s
    if flip:
        across = -across
    spots = ((across + room / 2) * FIELD).astype(np.float32), ((room / 2 - along) * FIELD).astype(np.float32)
    how = dict(borderMode=cv2.BORDER_CONSTANT, borderValue=room)
    d = cv2.remap(distance, *spots, cv2.INTER_LINEAR, **how) * size
    d = d + (noise(g.u[part], g.v[part], 13, int(abs(u * 977 + v * 331)) % 9973) - .5) * ragged
    out = cv2.remap(around[0], *spots, cv2.INTER_LINEAR, **how) * size if around else d
    inside = smooth(.012, -.022, d)
    # The mud that stood between the lugs, wiped away here and there.
    bars = smooth(.35, .85, .5 + .5 * np.cos(along * 2 * np.pi * 7.5 + np.abs(across) * 11)) * smooth(-.012, -.035, d)
    bars *= tread * smooth(.38, .62, noise(g.u[part], g.v[part], 5, int(abs(u * 577 + v * 733)) % 9973))
    rim = np.exp(-((out - .026) / .024) ** 2) * (1 - inside)
    g.height[part] = g.height[part] * (1 - inside) + deep * (inside * (.016 * bars - .045) + .018 * rim)
    g.pressed[part] = np.maximum(g.pressed[part] * (1 - .3 * inside), inside * deep)
    g.ink[part] = np.maximum(g.ink[part] * (1 - inside), np.exp(-(d / .0085) ** 2) * deep)
    g.halo = np.minimum(g.halo, np.hypot((g.u - u) * .78, g.v - v) - .5 * size)


def lit(g):
    """How the relief of the earth takes the light: 1 where it is flat."""
    soft = cv2.GaussianBlur(g.height, (0, 0), 1.2)
    # The ground runs away from the eye: a pixel down the picture is twice the way of one across it.
    nx = -cv2.Sobel(soft, cv2.CV_32F, 1, 0, ksize=3) / 8 * K * CELL_X * np.sqrt(2)
    ny = -cv2.Sobel(soft, cv2.CV_32F, 0, 1, ksize=3) / 8 * K * CELL_Y * np.sqrt(2)
    return (nx * LIGHT[0] + ny * LIGHT[1] + LIGHT[2]) / np.sqrt(nx * nx + ny * ny + 1) / LIGHT[2]


def earth(g, edge, at, wet=0., depth=.42, shore=.05):
    """The bare earth inside `edge` (cells, negative inside), as an RGBA picture, and the light on it."""
    swatch = cv2.remap(DIRT, (at[0] + g.u * 92).astype(np.float32), (at[1] + g.v * 92).astype(np.float32), cv2.INTER_CUBIC,
                       borderMode=cv2.BORDER_REFLECT_101).clip(0, 255)
    # Under the turf it is browner than on the lane, and darker where it is wet.
    colour = (swatch.mean(2, keepdims=True) * .22 + swatch * .78) * np.array([.68, .655, .61], np.float32)
    colour *= (1 - .25 * np.broadcast_to(wet, g.shape))[..., None]
    g.height += (g.uneven(8, 11) - .5) * .022 - .02 * smooth(.05, -.12, edge)
    light = lit(g)
    colour *= np.clip(.30 + .70 * light, .42, 1.6)[..., None] * (1 - depth * g.pressed)[..., None]
    colour = over(colour, INK, np.clip(g.ink * (.20 + 1.7 * np.clip(1.05 - light, 0, 1)), 0, .9))
    colour = over(colour, colour * 1.22 + np.array([34, 22, 8]), np.clip((light - 1.10) * 1.9, 0, .6))
    colour *= (1 - .25 * np.exp(-((edge + .02) / shore) ** 2))[..., None]
    return np.dstack([colour, smooth(.045, -.075, edge)]).astype(np.float32), light


# --- what stands or lies on it -----------------------------------------------------------------------------------------

def lawn_tufts():
    """The six tufts painted in the lawn's own swatch, lifted off it."""
    back = cv2.GaussianBlur(cv2.medianBlur(GRASS.astype(np.uint8), 81).astype(np.float32), (0, 0), 6)
    for x0, y0, x1, y1 in [(70, 48, 170, 104), (452, 70, 540, 128), (52, 232, 136, 282), (370, 292, 468, 350), (76, 424, 158, 480), (474, 484, 548, 530)]:
        off = np.abs((GRASS - back)[y0:y1, x0:x1]) @ np.array([1, 1, .5], np.float32)
        a = cv2.morphologyEx(np.clip((off - 14) / 26, 0, 1).astype(np.float32), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        yield np.dstack([GRASS[y0:y1, x0:x1], cv2.GaussianBlur(a, (0, 0), .6)])


TUFTS = list(lawn_tufts())


def stand(picture, art, x, y, width, mirror=False, shade=1.):
    """Stands a painted piece on a point of the work, `width` pixels of the yard wide."""
    w = round(width * K)
    small = resized(art[:, ::-1] if mirror else art, (w, max(1, round(art.shape[0] * w / art.shape[1]))))
    h = small.shape[0]
    x0, y0 = round(x - w / 2), round(y - h)
    X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(picture.shape[1], x0 + w), min(picture.shape[0], y0 + h)
    if X1 > X0 and Y1 > Y0:
        part = small[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]
        lay(picture[Y0:Y1, X0:X1], part[..., :3] * shade, part[..., 3])


def fringe(picture, edge, seed, count, near=(-.03, .10), width=(8., 15.), light=None):
    """The lawn's tufts round the bare earth, the nearest over the farthest."""
    rng, found = np.random.default_rng(seed), []
    for _ in range(60000):
        if len(found) == count:
            break
        x, y = rng.integers(8 * K, edge.shape[1] - 8 * K), rng.integers(8 * K, edge.shape[0])
        if near[0] < edge[y, x] < near[1] and all((x - a) ** 2 + ((y - b) * 1.7) ** 2 > (3.4 * K) ** 2 for a, b in found):
            found.append((x, y))
    for x, y in sorted(found, key=lambda p: p[1]):
        tuft, wide, mirror, shade = TUFTS[rng.integers(6)], rng.uniform(*width), rng.random() < .5, rng.uniform(.74, 1.02)
        if light is not None and rng.random() < .55:
            tuft = np.dstack([over(tuft[..., :3], light, np.full(tuft.shape[:2], .26, np.float32)), tuft[..., 3]])
        stand(picture, tuft, x, y + K, wide, mirror, shade)


def crumbs(picture, edge, seed, count, reach=(-.1, .22), size=(.7, 1.9)):
    """Earth thrown out of the hollows, each crumb with its light and its shade."""
    rng = np.random.default_rng(seed)
    for _ in range(20000):
        if not count:
            break
        x, y = int(rng.integers(20, edge.shape[1] - 20)), int(rng.integers(20, edge.shape[0] - 20))
        if not reach[0] < edge[y, x] < reach[1]:
            continue
        count -= 1
        r = rng.uniform(*size) * K * .5
        q, turn, part = r * rng.uniform(.55, .8), rng.uniform(0, 180), np.s_[y - 20:y + 20, x - 20:x + 20]
        for dx, dy, k, colour, a in ((r * .25, q * .4, 1.18, INK, .8), (0, 0, .92, (88, 56, 33), 1), (-r * .2, -q * .28, .52, (142, 98, 60), .85)):
            blob = np.zeros((40, 40), np.uint8)
            cv2.ellipse(blob, (int((20 + dx) * 8), int((20 + dy) * 8)), (int(r * k * 8), int(q * k * 8)), turn, 0, 360, 255, -1, cv2.LINE_AA, 3)
            lay(picture[part], colour, blob.astype(np.float32) / 255 * a)


# --- the signs -------------------------------------------------------------------------------------------------------

def shutters(view):
    g = Ground(view)
    way = lambda u: .12 * np.sin(u * 1.9 + .5)
    for u, v, turn, left in [(-1.20, -.16, .10, 0), (-.81, .15, -.16, 1), (-.42, -.17, .13, 0), (-.03, .16, -.10, 1),
                             (.35, -.16, .16, 0), (.68, .17, -.12, 1), (.74, -.16, .05, 0)]:
        press(g, SOLE, u, v + way(u), turn, .46, not left, tread=1)
    edge = g.halo - .07 + (g.uneven(2.6, 5) - .5) * .46 + (g.uneven(10, 6) - .5) * .19
    picture, _ = earth(g, edge, (300, 300), wet=.5 * smooth(.02, -.2, g.halo))
    crumbs(picture, edge, 4, 26)
    fringe(picture, edge, 8, 28)
    return picture


def crowd(view):
    g, rng = Ground(view), np.random.default_rng(12)
    for i in range(50):
        u = -1.5 + 3 * ((i * .618) % 1)
        press(g, SOLE, u, rng.uniform(-.80, .80) * (1 - .16 * abs(u)), rng.normal(0, .34), .44, bool(i % 2), .45 + .55 * i / 49, tread=.8)
    # Wide in its middle and giving out toward both ends, where the grass still holds.
    across = np.abs(g.v + .12 * np.sin(g.u * 1.7)) - .84 + .20 * g.u ** 2
    edge = np.maximum(across, np.abs(g.u) - 1.6) + (g.uneven(1.9, 15) - .5) * .85 + (g.uneven(8, 16) - .5) * .30
    picture, _ = earth(g, edge, (260, 330), wet=.15, depth=.34, shore=.06)
    crumbs(picture, edge, 5, 60, (-.5, .2))
    fringe(picture, edge, 9, 48, (-.04, .12))
    fringe(picture, -edge, 10, 6, (.18, .7), (7, 10))
    return picture


def tyres(view):
    g = Ground(view)
    sway = .13 * np.sin(g.u * .95 + .3)
    edge = np.full(g.shape, 9, np.float32)
    for side in (-.58, .58):
        edge = np.minimum(edge, np.abs(g.v - side - sway) - .27)
        for twin in (-.125, .125):
            seed = int(100 + side * 10 + twin * 100)
            across = (g.v - side - sway - twin) / .108
            d = np.abs(across) * .108 - .108 + (g.uneven(7, seed) - .5) * .06
            inside = smooth(.014, -.03, d)
            # Lugs in chevrons, clear here and smeared there.
            lug = smooth(-.1, .55, np.cos((g.u * 5.2 - np.abs(across) * .55) * 2 * np.pi)) * smooth(-.004, -.035, d)
            lug *= smooth(.30, .56, g.uneven(2.1, seed + 40))
            g.height += inside * (.030 * lug - .036) + .010 * np.exp(-((d - .024) / .022) ** 2)
            g.pressed = np.maximum(g.pressed, inside * (.80 - .72 * lug))
            g.ink = np.maximum(g.ink, np.exp(-(d / .010) ** 2) * .45)
    # They sink in and come out little by little.
    ends = np.abs(g.u) - 1.44 + (g.uneven(3, 67) - .5) * .9
    edge = np.maximum(edge, ends) + (g.uneven(2.4, 65) - .5) * .40 + (g.uneven(10, 66) - .5) * .22
    picture, _ = earth(g, edge, (280, 310), wet=.1, depth=.30)
    crumbs(picture, edge, 7, 46, (-.06, .18))
    fringe(picture, edge, 12, 60, (-.03, .10), (7, 13))
    return picture


def moon(view):
    g = Ground(view)
    line = lambda u: .16 * np.sin(u * 1.5 + 1)
    for u, v, turn, k in [(-1.26, -.24, .10, 1), (-.78, .20, -.10, .94), (-.26, -.24, .06, 1), (.24, .20, -.12, .94)]:
        press(g, PAW, u, v + line(u), turn, .60 * k, ragged=.010, around=FOOT)
    trodden = g.halo
    for u, v, turn, left in [(.88, -.42, .02, 0), (.84, .14, -.03, 0), (1.28, -.17, .03, 1), (1.24, .38, 0, 1)]:
        press(g, SOLE, u, v, turn, .42, not left, .8, tread=1)
    edge = np.minimum(trodden, g.halo + .02) - .04 + (g.uneven(2.8, 45) - .5) * .42 + (g.uneven(10, 46) - .5) * .18
    picture, light = earth(g, edge, (330, 300), wet=.5)
    # The moon takes the lips of the prints and the water that has begun to stand in them.
    shine = np.clip((light - 1.08) * 1.7, 0, .5) * (1 - .6 * g.pressed)
    picture[..., :3] = over(picture[..., :3], SILVER, shine)
    crumbs(picture, edge, 6, 18)
    fringe(picture, edge, 11, 30, light=SILVER)
    return picture


# The two sides of the mown strip on its plate, from the far end to the near one: (row, left, right).
MOWN = np.float32([(566, 936, 1012), (600, 902, 985), (650, 853, 944), (700, 806, 900), (750, 758, 857), (800, 710, 815), (850, 664, 784), (900, 618, 752)])


def mower(view):
    g = Ground(view)
    plate = read("plate_morning_mown.png")
    sway = .07 * np.sin(g.u * 1.5 + 1)
    side = np.abs(g.v - sway) - .43 + (g.uneven(3, 74) - .5) * .16
    ragged = (g.uneven(11, 71) - .5) * .15 + (g.uneven(26, 72) - .5) * .08
    # The mower came and went: the strip thins out at both ends.
    thin = smooth(1.62, .95, np.abs(g.u) + (g.uneven(2.6, 73) - .5) * .8)
    strip = np.maximum(side + ragged, (np.abs(g.u) - 1.42) + ragged)
    # The clipped grass of the plate, laid straight and set down again along the strip.
    t = np.clip((g.u * g.side + 1.6) / 3.2, 0, 1)
    row = MOWN[-1, 0] + (MOWN[0, 0] - MOWN[-1, 0]) * t
    left, right = (np.interp(row.ravel(), MOWN[:, 0], MOWN[:, i]).reshape(row.shape) for i in (1, 2))
    c = .5 + .42 * np.clip((g.v - sway) / .5 * g.side, -1, 1)
    grass = cv2.remap(cv2.GaussianBlur(plate, (0, 0), .7), (left + (right - left) * c).astype(np.float32), row.astype(np.float32), cv2.INTER_CUBIC).clip(0, 255)
    grass = grass * np.array([1.17, 1.13, .90], np.float32)
    # It lies lower than the lawn: the uncut side keeps it in the shade.
    below = cv2.warpAffine((strip > 0).astype(np.float32), np.float32([[1, 0, .9 * K], [0, 1, 1.4 * K]]), g.shape[::-1], borderValue=1)
    grass *= (1 - .42 * cv2.GaussianBlur(below, (0, 0), .7 * K))[..., None]
    picture = np.dstack([grass, smooth(.04, -.06, strip) * thin * .86]).astype(np.float32)

    # Where the blade went into the ground: one bite after the other, each deep in front and shallow behind.
    across = (g.v - sway - .03) / .20
    gash = np.maximum(np.abs(across) * .20 - .20, np.abs(g.u + .05) - .86) + (g.uneven(3.1, 75) - .5) * .34 + (g.uneven(9, 77) - .5) * .16
    inside = smooth(.03, -.08, gash)
    bite = (g.u * 3.1 + .62 * across ** 2 + (g.uneven(1.6, 78) - .5) * .9) % 1
    edges = np.exp(-(np.minimum(bite, 1 - bite) / .045) ** 2)
    g.height += inside * (-.022 - .062 * (1 - bite) ** 1.6) + .024 * np.exp(-((gash - .05) / .045) ** 2) + (g.uneven(17, 76) - .5) * .045 * inside
    g.pressed, g.ink = inside * (.15 + .35 * (1 - bite)), inside * edges * .75
    soil, _ = earth(g, gash, (330, 280), wet=.25, depth=.40)
    lay(picture, soil[..., :3], soil[..., 3])
    # The earth went out on one side.
    crumbs(picture, np.where(across > -.4, gash, 9), 14, 34, (-.02, .34), (.9, 3.4))
    crumbs(picture, gash, 17, 14, (-.3, .16), (.8, 2.2))

    # What it cut lies along the strip.
    rng = np.random.default_rng(15)
    straw = [np.dstack([over(a[..., :3] * 1.14, (218, 196, 104), np.full(a.shape[:2], .34, np.float32)), a[..., 3]]) for a in TUFTS]
    room = round(8 * K)
    for _ in range(170):
        u = rng.uniform(-1.42, 1.42)
        x, y = (int(p) - room for p in g.at(u, .07 * np.sin(u * 1.5 + 1) + rng.choice([-1, 1]) * rng.normal(.41, .11)))
        if min(x, y) < 0 or x + 2 * room > g.shape[1] or y + 2 * room > g.shape[0]:
            continue
        blade, size, turn = straw[rng.integers(6)], rng.uniform(3.6, 6.8) * K / 100, rng.uniform(0, 2 * np.pi)
        h, w = blade.shape[:2]
        c, n = np.cos(turn) * size, np.sin(turn) * size
        # Lying down: squashed the way the ground is.
        flat = turned(blade, [[c, -n, room - (c * w - n * h) / 2], [n * .55, c * .55, room - (n * w + c * h) / 2 * .55]], (2 * room, 2 * room))
        shade = cv2.warpAffine(flat[..., 3], np.float32([[1, 0, .35 * K], [0, 1, .5 * K]]), (2 * room, 2 * room))
        part = picture[y:y + 2 * room, x:x + 2 * room]
        lay(part, INK, shade * .36)
        lay(part, flat[..., :3] * rng.uniform(.82, 1.10), flat[..., 3])
    fringe(picture, np.where(thin > .35, strip, 9), 16, 34, (-.01, .10), (7, 13))
    return picture


# --- the feathers ------------------------------------------------------------------------------------------------------

# Four long feathers of the owl's wing, each between its own shaft and the next one, from the coverts to the tip.
OWL = [([(1013, 400), (1017, 440), (1018.5, 480), (1018, 505), (1017, 530), (1014, 555), (1012, 572)],
        [(1028, 400), (1038, 440), (1044, 470), (1049, 500), (1050, 520), (1046, 542), (1030, 574)]),
       ([(1030, 405), (1040, 450), (1048, 490), (1055, 530), (1060, 562), (1064, 576)],
        [(1045, 405), (1063, 445), (1077, 480), (1087, 510), (1090, 535), (1080, 573)]),
       ([(357, 1030), (358, 1060), (358, 1090), (356, 1120), (353, 1150), (351, 1166)],
        [(380, 1030), (388, 1060), (391, 1090), (390, 1112), (384, 1138), (368, 1163)]),
       ([(336, 1040), (332, 1070), (324, 1100), (314, 1130), (302, 1155), (298, 1165)],
        [(358, 1040), (357, 1080), (351, 1112), (341, 1137), (326, 1153), (308, 1167)])]
FEATHER = 330  # from the quill to the tip, in pixels of the work on it


def even(points, n):
    p = np.array(points, np.float32)
    walked = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    return np.stack([np.interp(np.linspace(0, walked[-1], n), walked, p[:, i]) for i in (0, 1)], 1)


def barbs(owl, i):
    """The painted feather laid straight, down it from the coverts, across it from the shaft: its barbs without its bars."""
    a, b = even(OWL[i][0], 220), even(OWL[i][1], 220)
    t = np.linspace(.04, .96, 72)[None, :, None]
    where = (a[:, None] * (1 - t) + b[:, None] * t).astype(np.float32)
    flat = cv2.remap(owl, where[..., 0], where[..., 1], cv2.INTER_CUBIC)
    return np.clip(flat / np.maximum(cv2.GaussianBlur(flat, (0, 0), 5), 8), .55, 1.6)


def feather(paint, seed, bend, wide):
    """One feather of a black bird, its tip up, in the barbs of the owl's."""
    h, w = FEATHER + 60, 200
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    s = (h - 30 - ys) / FEATHER  # 0 at the quill, 1 at the tip
    up = np.clip(s, 0, 1)
    t = (xs - w / 2) / FEATHER - bend * (up ** 2 - .45 * up)
    body = np.sin(np.pi * np.clip((s - .20) / .80, 0, .999) ** .72) ** .62
    left, right = wide * .62 * body, wide * body
    # Loose near the quill, and parted once or twice further up.
    loose = cv2.GaussianBlur(np.random.default_rng(seed).random((1, 90)).astype(np.float32), (0, 0), .8)[0]
    loose = np.interp(up.ravel(), np.linspace(0, 1, 90), loose).reshape(s.shape) - .5
    inside = np.where(t < 0, left + t, right - t) + loose * .05 * smooth(.62, .24, s)
    for split in (.62, .80)[:1 + seed % 2]:
        inside = np.where((t > .02) & (np.abs(s - split - .9 * np.abs(t)) < .010 * smooth(.015, .09, t)), -1, inside)
    out = np.clip(np.where(t < 0, -t / np.maximum(left, 1e-3), t / np.maximum(right, 1e-3)), 0, 1)
    grain = cv2.remap(paint, (out * 71).astype(np.float32), (np.clip((s - .1) / .9, 0, 1) * 219).astype(np.float32), cv2.INTER_CUBIC)
    tone = 44 * grain ** 1.3 * np.where(t < 0, .82, 1) * (1.05 - .45 * out) + 9 * (.5 + .5 * np.sin((s - np.abs(t) * 1.15) * 2 * np.pi * 46))
    sheen = np.exp(-((s - .66) / .2) ** 2 - ((t - .035) / .035) ** 2)
    colour = np.dstack([tone * .92 + 26 * sheen + 6, tone * .93 + 32 * sheen + 5, tone * 1.04 + 46 * sheen + 6])
    colour = over(colour, (16, 12, 12), .75 * np.exp(-(inside / .0045) ** 2))
    colour = over(colour, (112, 112, 122), .35 * np.exp(-((inside - .012) / .006) ** 2) * (t > 0))
    picture = np.dstack([colour, smooth(-.002, .006, inside) * smooth(.185, .215, s) * (s < 1)]).astype(np.float32)
    # The shaft, pale at the quill, and the down where the vane begins.
    thick = .0095 * (1 - .75 * up) + .0012
    ends = smooth(-.016, -.004, s) * smooth(.985, .9, s)
    lay(picture, (24, 17, 14), smooth(thick * 2.1, thick * 1.1, np.abs(t)) * ends * .8)
    lay(picture, over(np.full((h, w, 3), (206, 188, 156), np.float32), (120, 112, 112), smooth(.12, .6, s)), smooth(thick, thick * .45, np.abs(t)) * ends)
    lay(picture, (92, 86, 86), smooth(.055, .01, np.abs(t) + loose * .03) * smooth(.12, .18, s) * smooth(.34, .22, s) * .55)
    return picture


def lie(picture, g, art, u, v, length, turn, squash=.58, shade=1., reach=1.):
    """Lays a painted thing down on the ground: `length` pixels of the yard long, `turn` from the way up the screen."""
    h, w = art.shape[:2]
    k, room = length * K / max(h, w), round((length * .6 + 4) * K)
    x, y = (round(p) - room for p in g.at(u, v))
    c, n = np.cos(turn) * k, np.sin(turn) * k
    flat = turned(art, [[c, -n, room - (c * w - n * h) / 2], [n * squash, c * squash, room - (n * w + c * h) / 2 * squash]], (2 * room, 2 * room))
    X0, Y0, X1, Y1 = max(0, x), max(0, y), min(g.shape[1], x + 2 * room), min(g.shape[0], y + 2 * room)
    cut = np.s_[Y0 - y:Y1 - y, X0 - x:X1 - x]
    under = cv2.GaussianBlur(cv2.warpAffine(flat[..., 3], np.float32([[1, 0, .9 * reach * K], [0, 1, .9 * reach * K]]), (2 * room, 2 * room)), (0, 0), .35 * K)
    lay(picture[Y0:Y1, X0:X1], (20, 16, 8), under[cut] * .5)
    lay(picture[Y0:Y1, X0:X1], flat[cut][..., :3] * shade, flat[cut][..., 3])


# The oak leaves and the twig of the garden sheet: x, y, width, height.
LITTER = [(177, 674, 180, 120), (23, 721, 201, 114), (294, 779, 177, 102), (346, 698, 120, 81), (178, 796, 128, 90)]


def cut(sheet, box):
    x, y, w, h = box
    piece = sheet[y:y + h, x:x + w]
    return np.dstack([piece[..., :3], piece[..., 3] / 255]).astype(np.float32)


def birds(view):
    g, picture = Ground(view), np.zeros((round(H * K), round(W * K), 4), np.float32)
    owl = read("night_owl_flight.png") @ np.array([.3, .59, .11], np.float32)
    plumes = [feather(barbs(owl, i), i, bend, wide) for i, (bend, wide) in enumerate([(.26, .175), (-.22, .165), (.34, .155), (.16, .19)])]
    garden = read("yard_scatter.png", "RGBA")
    half = np.pi if view else 0
    # Leaves and twigs came down with them: the branches they left are breaking.
    for i, u, v, length, turn in [(4, .72, -.62, 11, .5), (0, -.92, -.34, 9, 2.2), (4, -.38, .66, 10, -1.2), (2, .98, .40, 8.5, .9), (3, .05, -.70, 7, -.6)]:
        lie(picture, g, cut(garden, LITTER[i]), u, v, length, turn + half, .72, .94, .7)
    # They all left by the same side: most of what they lost points that way.
    laid = [(0, -1.16, .22, 24, .95), (1, -.62, -.16, 28, 1.30), (2, -.60, .50, 21, .60), (3, -.14, -.52, 25, 1.75), (0, -.04, .16, 29, .85),
            (1, .36, .62, 23, 1.45), (2, .44, -.22, 27, .35), (3, .84, .24, 24, 1.10), (1, 1.24, -.10, 22, .70)]
    for i, u, v, length, turn in sorted(laid, key=lambda f: g.at(f[1], f[2])[1]):
        lie(picture, g, plumes[i], u, v, length, turn + half, .74)
    # The down that came off with them.
    for i, u, v, length, turn in [(3, -.40, .12, 9, .2), (0, .16, -.16, 10, 2.6), (3, .62, .40, 8, -1), (1, -.94, -.06, 9, 1.1)]:
        down = plumes[i].copy()
        down[..., :3] = down[..., :3] * .55 + np.array([96, 94, 96])
        lie(picture, g, down, u, v, length, turn + half, .66, 1, .5)
    # A blade or two of the lawn over them.
    rng = np.random.default_rng(21)
    for _ in range(16):
        x, y = g.at(rng.uniform(-1.25, 1.25), rng.uniform(-.62, .62))
        stand(picture, TUFTS[rng.integers(6)], x, y, rng.uniform(6.5, 10.5), rng.random() < .5, rng.uniform(.74, .98))
    return picture


# --- the pennant ---------------------------------------------------------------------------------------------------------

def dyed(tone, dark, plain, bright):
    """The folds of a cloth, 0 in their hollow and 1 on their crest, in the colour it was dyed."""
    low, high = np.clip(tone * 2, 0, 1)[..., None], np.clip(tone * 2 - 1, 0, 1)[..., None]
    dark, plain, bright = (np.array(c, np.float32) for c in (dark, plain, bright))
    return dark + (plain - dark) * low + (bright - plain) * high


def pennant(view):
    """The pennant on its staff as it would hang from it, the cloth to the right. Seen from the other side it is turned
    half a circle: its folds are taken the other way round, so that the light on them stays where it was."""
    h, w = 900, 960
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    picture = np.zeros((h, w, 4), np.float32)
    staff, top, hoist, fly = 110, 120, 370, 760

    # The staff: a planed branch, broken where the vehicle caught it.
    wood = read("wagon_materials.png")
    planks = wood[wood.shape[0] // 2 + 40:, 40:wood.shape[1] // 2 - 40]
    bow = staff + 7 * np.sin(ys / 170)
    round_ = np.clip((xs - bow) / 21, -1, 1)
    splinters = 820 + 34 * np.sin(xs * .33) + 20 * np.sin(xs * .81 + 1)
    inside = np.minimum(21 - np.abs(xs - bow), np.minimum(ys - 40, splinters - ys))
    grain = cv2.remap(planks, (60 + ys * .55).astype(np.float32), (90 + round_ * 34).astype(np.float32), cv2.INTER_CUBIC)
    lamp = round_ if view else -round_
    grain = dyed(np.clip((grain.mean(2) - 20) / 150, 0, 1), (64, 42, 27), (128, 89, 55), (190, 146, 94))
    wooden = grain * (.86 + .34 * lamp - .18 * round_ ** 2)[..., None]
    wooden = over(wooden, (226, 190, 132), smooth(splinters - 52, splinters - 14, ys) * .75)
    wooden = over(wooden, INK, np.exp(-(inside / 5.5) ** 2) * .92)
    lay(picture, wooden, smooth(-3, 2, inside))

    # The cloth, from the washing line: long folds across it, their hem drawn in where they are deep.
    sheet = read("moon_laundry.png")
    s = (xs - staff - 6) / (fly - staff)
    along = np.clip(s, 0, 1)
    middle = top + hoist / 2 + 34 * np.sin(along * 5.4 + .5) - 14
    half = hoist / 2 * (1 - along) ** .86 * (1 + .075 * np.sin(along * 21 + .6)) + 7 * (1 - along) + 5
    t = (ys - middle) / np.maximum(half, 1)
    where = 90 + 890 * (1 - along if view else along)
    cloth = cv2.GaussianBlur(sheet, (0, 0), 1.6).mean(2)
    folds = cv2.remap(cloth, where.astype(np.float32), (1010 + t * half * .95).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    weave = cv2.remap(sheet.mean(2) - cloth, where.astype(np.float32), (1010 + (ys - middle) * .95).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    tone = np.clip((folds - 108) / 74, 0, 1) ** 1.15
    red = dyed(tone, (74, 16, 18), (170, 38, 30), (222, 84, 58))
    pale = dyed(tone, (112, 92, 76), (188, 168, 134), (232, 216, 180))
    band = smooth(.112, .125, s) * smooth(.224, .211, s)
    colour = red * (1 - band[..., None]) + pale * band[..., None] + weave[..., None] * .9
    inside = np.minimum(half - np.abs(ys - middle), np.minimum(xs - staff + 16, fly - xs))
    # A hem all round with its stitches, the mud it fell in, and what the brambles tore.
    colour = over(colour, colour * .62, np.exp(-((inside - 19) / 3.2) ** 2) * (.45 + .4 * (np.sin((xs + ys * .4) * .42) > 0)))
    mud = noise(xs / 190, ys / 190, 1.5, 31)
    colour = over(colour, (92, 58, 34), smooth(.55, .74, mud) * .62 * smooth(.15, .6, along + .35 * np.abs(t)))
    for x, side, deep in ((476, 1, 74), (596, -1, 46)):
        within = half - side * (ys - middle)
        inside = np.minimum(inside, np.abs(xs - x - 9 * np.sin(within * .07)) + 9 * (within / deep - 1))
    colour = over(colour, INK, np.exp(-(np.maximum(inside, 0) / 6.5) ** 2) * .94)
    lay(picture, colour, smooth(-2, 3, inside))
    # Two ties hold it.
    for y in (top + 22, top + hoist - 26):
        tie = 1 - np.maximum(np.abs(xs - staff - 2) / 30, np.abs(ys - y + (xs - staff) * .14) / 9)
        lay(picture, over(np.full((h, w, 3), (204, 178, 128), np.float32), INK, np.exp(-(tie / .30) ** 2)), smooth(0, .12, tie))
    return picture


def bridge(view):
    g, picture = Ground(view), np.zeros((round(H * K), round(W * K), 4), np.float32)
    garden = read("yard_flora.png", "RGBA")
    bramble = cut(garden, (21, 449, 393, 321))
    turn = .62 + (np.pi if view else 0)
    around = [(-.50, .66, 38, 0), (.92, -.02, 34, 1), (.30, .84, 26, 1)]
    behind = lambda p: g.at(p[0], p[1])[1] < g.at(0, 0)[1]
    for spot in filter(behind, around):
        x, y = g.at(spot[0], spot[1])
        stand(picture, bramble, x, y + 12 * K, spot[2], bool(spot[3]))
    lie(picture, g, pennant(view), .02, .04, 66, turn, .60)
    for spot in around:
        if not behind(spot):
            x, y = g.at(spot[0], spot[1])
            stand(picture, bramble, x, y + 12 * K, spot[2], bool(spot[3]))
    rng = np.random.default_rng(23)
    for _ in range(12):
        x, y = g.at(rng.uniform(-1, 1), rng.uniform(-.9, .9))
        stand(picture, TUFTS[rng.integers(6)], x, y, rng.uniform(7, 11), rng.random() < .5, rng.uniform(.74, .98))
    return picture


# --- the birds --------------------------------------------------------------------------------------------------------------

BIRD, BEATS = (86, 97), 10  # one picture of the flock's sheet, and how many make one beat of the wings


def flock():
    """A crow in place of the pigeon, facing left, at each moment of a beat: the wings go up, come level, and go down."""
    sheet = read("village_wildlife.png", "RGBA")
    size = 4  # it is worked four times larger than the sheet it comes from
    grey = sheet[..., :3] @ np.array([.3, .59, .11], np.float32)

    def part(outline, x0, y0, w, h):
        """A piece of the painted pigeon, its feathers in black."""
        box = np.s_[y0:y0 + h, x0:x0 + w]
        tone, a = (cv2.resize(p, None, fx=size, fy=size, interpolation=cv2.INTER_CUBIC) for p in (grey[box], sheet[box][..., 3] / 255))
        mask = np.zeros(tone.shape, np.uint8)
        cv2.fillPoly(mask, [np.int32((curve(outline, 6) - (x0, y0)) * size)], 255, cv2.LINE_AA)
        a = np.clip(a, 0, 1) * cv2.GaussianBlur(mask.astype(np.float32) / 255, (0, 0), 1.2)
        lines = np.clip(tone / np.maximum(cv2.GaussianBlur(tone, (0, 0), 3.4 * size), 12), .4, 1.6)
        shine = np.clip(np.linspace(1.15, .35, tone.shape[0], dtype=np.float32)[:, None], 0, 1)
        black = 30 * lines ** 1.6 * (.75 + .55 * shine)
        return np.dstack([black * .94 + 4, black * .97 + 5, black * 1.16 + 9, a]).astype(np.float32)

    body = part([(427, 595), (433, 583), (441, 577), (449, 578), (456, 583), (464, 587), (474, 590), (486, 596), (497, 603), (512, 606), (524, 608), (529, 617),
                 (520, 626), (506, 628), (495, 623), (490, 614), (478, 613), (466, 613), (453, 607), (445, 597), (438, 592)], 384, 512, 192, 128)
    near = part([(461, 590), (469, 577), (477, 562), (489, 550), (499, 538), (505, 522), (510, 513), (522, 513), (532, 528), (532, 550), (526, 570), (514, 590),
                 (500, 602), (486, 597), (472, 594)], 384, 512, 192, 128)
    far = part([(459, 587), (448, 570), (445, 552), (442, 530), (449, 525), (463, 528), (474, 541), (480, 556), (476, 572), (470, 587)], 384, 512, 192, 128)
    # The wings brought down are those of the pigeon beside it, which is painted larger.
    k = .72
    near_low = part([(657, 538), (668, 531), (690, 533), (707, 541), (717, 553), (722, 575), (715, 597), (692, 616), (662, 627), (634, 627), (630, 614),
                     (645, 596), (653, 578), (664, 563)], 576, 512, 192, 128)
    far_low = part([(652, 548), (636, 555), (612, 570), (585, 580), (584, 600), (604, 602), (630, 597), (652, 588), (660, 570)], 576, 512, 192, 128)

    x0, y0, w, h = 404, 508, 134, 151
    frames = []
    for i in range(BEATS):
        lift = np.cos(2 * np.pi * i / BEATS)
        # Pulled down hard, brought up folded.
        tall = max(.16, abs(np.sin(lift * 1.15)) / np.sin(1.15)) * (1 if i <= BEATS / 2 else .93)
        high = lift > 0
        frame = np.zeros((h * size, w * size, 4), np.float32)

        def draw(piece, scale, from_, onto, shade=1., wide=1.):
            m = [[scale * wide, 0, (onto[0] - x0) * size - scale * wide * from_[0] * size], [0, scale * tall, (onto[1] - y0) * size - scale * tall * from_[1] * size]]
            got = turned(piece, m, frame.shape[:2])
            lay(frame, got[..., :3] * shade, got[..., 3])

        whole = [[1, 0, (384 - x0) * size], [0, 1, (512 - y0) * size]]
        if high:
            draw(far, 1, (464 - 384, 586 - 512), (464, 586), .72)
        else:
            draw(far_low, k, (654 - 576, 552 - 512), (459, 592), .72, .35 + .65 * tall)
        settled = turned(body, whole, frame.shape[:2])
        lay(frame, settled[..., :3], settled[..., 3])
        if high:
            draw(near, 1, (470 - 384, 594 - 512), (470, 594))
        else:
            draw(near_low, k, (676 - 576, 536 - 512), (472, 590))
        # An ink line round it, a bead of light in its eye.
        a = frame[..., 3]
        rim = np.clip(cv2.dilate(a, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))), 0, 1)
        under = np.dstack([np.full((*a.shape, 3), (11, 9, 12), np.float32), rim])
        lay(under, frame[..., :3], a)
        cv2.circle(under, (round((441.4 - x0) * size), round((584 - y0) * size)), 4, (150, 156, 166, 1), -1, cv2.LINE_AA)
        frames.append(resized(under, BIRD))
    return np.hstack(frames)


# --- the files ----------------------------------------------------------------------------------------------------------------

SIGNS = (shutters, mower, birds, tyres, crowd, moon, bridge)  # in the order of the days, as in yard-visits.ts


def shipped(picture):
    """At the size it is drawn from."""
    return resized(picture, (round(W * DENSITY), round(H * DENSITY)))


def main():
    made = {
        "yard_signs": np.vstack([np.hstack([shipped(sign(view)) for sign in SIGNS]) for view in (0, 1)]),
        "yard_flock": flock(),
    }
    listing = json.loads(LISTING.read_text())
    for key, picture in made.items():
        whole = np.dstack([picture[..., :3], picture[..., 3] * 255]).clip(0, 255).round().astype(np.uint8)
        Image.fromarray(whole, "RGBA").save(SPRITES / f"{key}.webp", quality=88, method=6)
        listing[key] = {"file": f"sprites/{key}.webp", "w": whole.shape[1], "h": whole.shape[0]}
        print(f"{key}.webp {whole.shape[1]}x{whole.shape[0]}, {(SPRITES / f'{key}.webp').stat().st_size // 1024} KB")
    LISTING.write_text(json.dumps(listing, indent=2, ensure_ascii=False))
    if "--sheet" in sys.argv:
        folder = Path(sys.argv[sys.argv.index("--sheet") + 1])
        folder.mkdir(parents=True, exist_ok=True)
        for key, picture in made.items():
            lawn = np.full((*picture.shape[:2], 3), GRASS.mean((0, 1)), np.float32)
            Image.fromarray(over(lawn, picture[..., :3], picture[..., 3]).clip(0, 255).astype(np.uint8)).save(folder / f"{key}.png")


if __name__ == "__main__":
    main()
