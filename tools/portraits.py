#!/usr/bin/env python3
"""The people met on the way (the Brocanteuse, the Camper, the roadblock committee, the van crew), each taken out of the
painting they are on and cut into what acts: a head on its neck, eyes, lids, brows, mouths, and what hangs from them.
src/render/portraits.ts puts them together again; at rest they are the portraits the game already shows. Somebody new is a
`Person` here, drawn with outlines in the pixels of their painting, and an entry in PEOPLE there.

    python tools/portraits.py [dealer] [camper] [guarded] [committee] [van]
"""
import json
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import Sheet, published, smooth  # noqa: E402
from retouch import ASSETS, RAW, ROOT, area, curve, ink, keyed, over, read  # noqa: E402

LAYOUT = ROOT / "src/render/portraits.json"
# How many times finer the pieces are than the portrait the game ships.
FINE = 1.5
# How far, in fine pixels, what lies lower is carried on under what lies over it.
UNDER = 18
# What is in the dark behind a neck, and in a mouth.
DARK, THROAT, TONGUE, TEETH = (13, 16, 18), (17, 20, 46), (44, 62, 158), (170, 222, 246)
# In how many steps a lid comes down, and a mouth goes as far as it can.
LIDS, STEPS = 4, 3


# ---------------------------------------------------------------- the painting

class Painting:
    """A portrait as fine as its pieces are, `fine` times the game's. `corner` and `step` say where the painter's own pixels are in it."""

    def __init__(self, paint, cover, corner, step, fine):
        self.paint, self.cover, self.corner, self.step, self.fine = paint, cover, corner, step, fine
        self.shape = cover.shape[:2]

    def at(self, points):
        return np.array([((x - self.corner[0]) / self.step[0], (y - self.corner[1]) / self.step[1]) for x, y in points], np.float32)

    def mask(self, outline, soft=.5):
        return area(self.shape, self.at(outline), soft)


def finer(picture, size, box):
    """The filter the portraits of the game are scaled with."""
    return np.dstack([np.asarray(Image.fromarray(band).resize(size, Image.LANCZOS, box=box)) for band in np.moveaxis(picture.astype(np.float32), -1, 0)])


def unfringed(paint, cover, reach=6):
    """Near the magenta, hair and ink took a violet cast, and here and there the green the painter answered it with:
    on that rim they go back to a warm grey as light as they were."""
    rim = cv2.GaussianBlur(cv2.dilate((cover[..., 0] < .9).astype(np.float32), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * reach + 1,) * 2)), (0, 0), 1)[..., None]
    b, g, r = np.moveaxis(paint, -1, 0)
    g = np.where(g > np.maximum(r, b), np.maximum(r, b), g)
    violet, warm = np.minimum(r, b) > g, np.clip(r - b, 0, None) / 2
    clean = np.dstack([np.where(violet, np.clip(g - warm, 0, None), b), g, np.where(violet, g + warm, r)])
    return over(paint, clean, rim)


def mended_group():
    """The painting of the two groups as the game has it: tools/committee-board.mjs mends it first."""
    code = "import { committeeBoard } from './tools/committee-board.mjs'; process.stdout.write(await committeeBoard('art/raw/por_group.png'));"
    png = subprocess.run(["node", "--input-type=module", "-e", code], cwd=ROOT, check=True, capture_output=True).stdout
    return cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR).astype(np.float32)


def painted(picture, box, size):
    """A figure on magenta: `box` is what the game's portrait shows of it (left, top, right, bottom), `size` that portrait's own."""
    paint, cover = keyed(picture)
    paint = unfringed(paint, cover)
    (left, top, right, bottom), (w, h) = box, size
    step = (right - left) / w / FINE, (bottom - top) / h / FINE
    wide, high = int(np.ceil(w * FINE)), int(np.ceil(h * FINE))
    seen = left, top, left + wide * step[0], top + high * step[1]
    held = finer(cover, (wide, high), seen).clip(0, 1).reshape(high, wide, 1)
    paint = finer(paint * cover, (wide, high), seen) / np.maximum(held, 1e-2)
    return Painting(paint.clip(0, 255).astype(np.float32), held.astype(np.float32), (left, top), step, FINE)


def shipped(path):
    """A figure of which nothing finer was kept than what the game shows."""
    pixels = np.asarray(Image.open(path).convert("RGBA")).astype(np.float32)
    return Painting(pixels[..., 2::-1].copy(), pixels[..., 3:] / 255, (0, 0), (1, 1), 1)


# ---------------------------------------------------------------- what was behind

def carried_on(paint, cover, known, reach):
    """What is `known` of a cloth, of hair, of a cheek, mirrored over its own edge for `reach` pixels: it goes on as it was going."""
    gone = (known < .02).astype(np.uint8)
    if gone.all():
        return paint
    far = cv2.distanceTransform(gone, cv2.DIST_L2, 5)
    even = cv2.GaussianBlur(far, (0, 0), 2.2)
    gx, gy = cv2.Sobel(even, cv2.CV_32F, 1, 0) / 8, cv2.Sobel(even, cv2.CV_32F, 0, 1) / 8
    size = np.maximum(np.hypot(gx, gy), 1e-3)
    yy, xx = np.mgrid[0:known.shape[0], 0:known.shape[1]].astype(np.float32)
    back = (2 * far + .5) * gone
    mx, my = (xx - gx / size * back).astype(np.float32), (yy - gy / size * back).astype(np.float32)
    inner = (known * (cover[..., 0] > .5)).astype(np.float32)
    # Close to its edge the known side is itself half of something else: it is weighed by how known it is.
    weigh = cv2.erode(inner, np.ones((3, 3), np.uint8)) + 1e-4
    take = lambda picture: cv2.remap(picture, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    mirrored = take(paint * weigh[..., None]) / np.maximum(take(weigh), 1e-4)[..., None]
    lacking = (take(weigh) < .3) | (far > reach)
    # Where the mirror finds nothing, the tone of what is nearest.
    near = cv2.GaussianBlur(paint * weigh[..., None], (0, 0), 5) / cv2.GaussianBlur(weigh, (0, 0), 5)[..., None]
    grown = np.where(lacking[..., None], near, mirrored)
    return np.where(gone[..., None] > 0, grown, paint).clip(0, 255).astype(np.float32)


def mended(paint, mask, reach=4):
    """A narrow thing taken off what it lay on: the drawing on both sides of it runs into its place."""
    hole = (cv2.dilate(mask, np.ones((3, 3), np.uint8)) > .03).astype(np.uint8)
    filled = cv2.inpaint(np.round(paint).clip(0, 255).astype(np.uint8), hole, reach, cv2.INPAINT_TELEA).astype(np.float32)
    grain = paint - cv2.GaussianBlur(paint, (0, 0), 1.6)
    rng = np.random.default_rng(3)
    rolled = np.roll(grain, tuple(rng.integers(9, 15, 2)), (0, 1)).clip(-7, 7)
    return np.where(hole[..., None] > 0, filled + rolled, paint).clip(0, 255).astype(np.float32)


# ---------------------------------------------------------------- a face

@dataclass(frozen=True)
class Eye:
    """An eye from its left corner to its right one, in the painter's pixels: where its lid folds, the lower side of its
    lashes, the upper side of its lower lid, the middle and the two radii of its iris, and how thick the lashes are.
    `skin` is a spot with the tone of the lid, for an eye so open that nearly nothing of it was painted."""
    crease: tuple
    upper: tuple
    lower: tuple
    iris: tuple
    lash: float = 5
    skin: tuple = ()


@dataclass(frozen=True)
class Brow:
    """A brow, taken off the skin: what it turns about, and how far it can go up and down from where it was painted, to the right, down and round."""
    outline: tuple
    at: tuple
    up: tuple
    down: tuple


@dataclass(frozen=True)
class Mouth:
    """Two lips from their left corner to the right one: the lower edge of the upper lip, and the upper edge of the lower one, which are
    the same line if they were painted shut. Nothing moves above `nose` and below `chin`, nor further than `cheeks` from the corners.
    Of each of its `shapes`: how far the left corner goes, the upper lip at a quarter, half and three quarters of the way, the lower lip
    there, and the right corner. `says` are those of a mouth that speaks: how far open each is (0 to 1) and how wide (-1 round to 1), then
    the same, or nothing for the mouth as it was painted."""
    upper: tuple
    lower: tuple
    nose: tuple
    chin: tuple
    cheeks: tuple
    shapes: dict
    says: dict = field(default_factory=dict)


@dataclass(frozen=True)
class Loose:
    """Something that comes late: it holds at `at`, on the head or on the body, and at `to` if its other end is held by the
    body. `stiff` is how much of the head's lean it takes: 1 for a knot, little for what hangs. `over` is where it lies on
    paint: all of it if that is not said, and nothing is behind the rest. Nothing is seen through what is `solid`."""
    outline: tuple
    at: tuple
    to: tuple = ()
    over: tuple | None = None
    on: str = "head"
    swing: float = 1
    stiff: float = 1
    solid: bool = False


@dataclass(frozen=True)
class Person:
    """Somebody in a painting, in the painter's pixels. The outlines are exact where they cross paint and wide where they
    cross nothing. Those of the `neck`, and of the inside of a collar seen behind it (`hollow`), go on under the head as
    far as it may uncover them. `nape` is the hair that falls behind the neck, and `shade` what else the head uncovers,
    which was never painted: outlines of the dark. Somebody in a group has a `figure`, exact where it crosses another, and
    a `foot` to lean on: without one it is the middle of the portrait's lower edge."""
    head: tuple
    pivot: tuple
    ball: tuple
    eyes: dict
    brows: dict
    mouth: Mouth
    neck: tuple = ()
    hollow: tuple = ()
    nape: tuple = ()
    shade: tuple = ()
    figure: tuple = ()
    foot: tuple = ()
    loose: dict = field(default_factory=dict)


def along(points, columns):
    line = curve(points) if len(points) > 2 else np.array(points)
    return np.interp(columns, line[:, 0], line[:, 1])


def eye_mask(shape, xs, top, low, soft=.45):
    outline = [*zip(xs, top), *zip(xs[::-1], low[::-1])]
    return area(shape, outline, soft)


def opened(painting, paint, eye):
    """An eye in its three parts: how much of the face its opening takes away, the white without its iris, and the whole iris."""
    upper, lower = painting.at(eye.upper), painting.at(eye.lower)
    xs = np.linspace(max(upper[0][0], lower[0][0]), min(upper[-1][0], lower[-1][0]), 60)
    hole = eye_mask(painting.shape, xs, along(upper, xs), along(lower, xs))
    inside = cv2.erode(hole, np.ones((2, 2), np.uint8))
    x, y = painting.at([eye.iris[:2]])[0]
    rx, ry = eye.iris[2] / painting.step[0], eye.iris[3] / painting.step[1]
    yy, xx = np.mgrid[0:painting.shape[0], 0:painting.shape[1]].astype(np.float32)
    far = np.hypot((xx + .5 - x) / rx, (yy + .5 - y) / ry)
    edge = lambda at: np.clip((at - far) * min(rx, ry) + .5, 0, 1)
    light = paint.mean(2)

    # The white runs in under the iris, and the lid throws its shade on it.
    pale = ((inside > .9) & (far > 1.2) & (light > 120)).astype(np.float32)
    share = cv2.GaussianBlur(pale, (0, 0), 4)[..., None]
    even = paint[pale > 0].mean(0) if pale.any() else np.array((214, 232, 240), np.float32)
    white = np.where(share > 1e-3, cv2.GaussianBlur(paint * pale[..., None], (0, 0), 4) / (share + 1e-5), even)
    white = white * (1 - .3 * np.exp(-np.clip(yy - along(upper, xx[0])[None], 0, None) / 1.6))[..., None]
    white = over(white, paint, (inside * (1 - edge(1.2)))[..., None])

    # What the lid hid of the iris is painted after what is seen of it.
    seen = inside * edge(.96)
    sample = paint[(seen > .9) & (light > 50) & (light < 170)]
    tone = np.median(sample, 0) if len(sample) > 4 else np.array((62, 84, 78), np.float32)
    iris = np.zeros_like(paint) + tone * (1 - .45 * np.clip((y + ry * .1 - yy) / ry, 0, 1))[..., None]
    iris = over(iris, (16, 18, 20), edge(.48)[..., None])
    iris = over(iris, (18, 22, 26), (1 - edge(.8))[..., None])
    return hole, white, (over(iris, paint, seen[..., None]), edge(1)[..., None])


def lidded(painting, paint, eye, shut):
    """The lid brought down over an eye, its own lashes with it: the skin above them stretches, and nothing of it is painted again."""
    crease, upper, lower = (painting.at(points) for points in (eye.crease, eye.upper, eye.lower))
    h, w = painting.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    x0, x1 = upper[0][0], upper[-1][0]
    columns = xx[0].clip(x0, x1)
    fold, top, low = along(crease, columns), along(upper, columns), along(lower, columns)
    lash = eye.lash / painting.step[1]
    edge = top + np.maximum(0, low - top) * shut
    skin = np.maximum(top - lash - fold, .5)
    stretched = np.maximum(edge - lash - fold, .5)
    my = np.where(yy > edge - lash, yy - (edge - top), fold + (yy - fold) * skin / stretched)
    drawn = cv2.remap(paint, xx, my.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    if eye.skin:
        x, y = painting.at([eye.skin])[0].astype(int)
        down = ((yy - fold) / stretched).clip(0, 1)[..., None]
        plain = paint[y - 2:y + 3, x - 2:x + 3].mean((0, 1)) * (.84 + .2 * np.sin(np.pi * down ** .8))
        bare = smooth((yy - fold) / 2.5) * smooth((edge - lash * .8 - yy) / 1.2)
        drawn = over(drawn, plain, bare[..., None])
    sides = smooth((xx - x0 + 1.5) / 2) * smooth((x1 + 1.5 - xx) / 2)
    held = np.clip(yy - fold + .5, 0, 1) * np.clip(edge + .8 - yy, 0, 1) * sides
    return drawn.clip(0, 255), held[..., None].astype(np.float32)


def browed(painting, paint, cover, brow):
    """A brow off the skin it lies on, and the skin without it. Laid where it was, it gives the painting back."""
    mask = painting.mask(brow.outline, .8)
    skin = mended(paint, mask)
    hair = np.clip((np.abs(paint - skin).max(2) - 8) / 24, 0, 1).astype(np.float32)
    hair = cv2.GaussianBlur(cv2.dilate(hair, np.ones((3, 3), np.uint8)), (0, 0), .6)[..., None]
    held = mask * cover * hair
    drawn = skin + (paint - skin) / np.maximum(held, .2)
    return (drawn.clip(0, 255), held), over(paint, skin, mask)


def between_lips(painting, xx, yy, ends, top, low, teeth, bared):
    """What an open mouth shows: its upper teeth, and the tongue in the dark under them. `teeth` are those that were painted and how far
    down they go, if any were."""
    unit, gap = 1 / painting.step[1], low - top
    middle = np.clip(1 - np.abs((xx - ends[0]) / (ends[1] - ends[0]) * 2 - 1), 0, 1)
    dark = np.zeros((*xx.shape, 3), np.float32) + np.float32(THROAT)
    tongue = smooth((yy - low + gap * .42) / (3 * unit)) * smooth((middle - .25) / .3) * smooth((gap - 7 * unit) / (5 * unit))
    dark = over(dark, np.zeros_like(dark) + np.float32(TONGUE), tongue[..., None])
    if teeth:
        white, edge = teeth
        held = np.clip((np.minimum(edge, low) - yy) / 1.4, 0, 1)
    else:
        edge = top + np.minimum(4.6 * unit, gap * .5)
        # The shade of the lip on them is brown: beside this skin, a grey is seen blue.
        white = np.float32(TEETH) * (1 - np.float32((.5, .36, .26)) * smooth(1 - (yy - top) / (2 * unit))[..., None])
        held = np.clip(edge - yy, 0, 1) * smooth((middle - .12) / .14)
    return over(dark, white, (held * bared)[..., None])


def lipped(painting, paint, mouth, shape, share=1):
    """A mouth, `share` of the way to a shape: the skin goes with the lips, less and less away from them."""
    upper, lower, nose, chin = (painting.at(points) for points in (mouth.upper, mouth.lower, mouth.nose, mouth.chin))
    left, rise, drop, right = shape
    wide, unit = upper[-1][0] - upper[0][0], 1 / painting.step[1]
    ends = []
    for x, (aside, down_), reach, inward in ((upper[0][0], left, mouth.cheeks[0], 1), (upper[-1][0], right, mouth.cheeks[1], -1)):
        aside, down_, reach = aside / painting.step[0] * share, down_ * unit * share, reach / painting.step[0]
        up_ = down_
        if aside * inward > reach * .6:
            # A corner that comes far in cannot take the cheek along: the middle of the mouth is kept, and skin is where the corner was.
            gone = np.linspace(x - 9 * inward * unit, x + aside, 24)[::inward]
            lips = eye_mask(painting.shape, gone, along(upper, gone) - 6 * unit, along(lower, gone) + 7 * unit, 1)
            paint = over(paint, mended(paint, lips, 9), lips)
            x, aside = x + aside, 0
            meet = (along(lower, x) - along(upper, x)) * .55
            up_, down_ = down_ + meet, down_ + meet - (along(lower, x) - along(upper, x))
        ends.append((x, aside, up_, down_, reach))
    (x0, dx0, up0, down0, near), (x1, dx1, up1, down1, far) = ends
    knots = np.linspace(x0, x1, 5)
    across = lambda x: np.interp(x, (x0, x1), (dx0, dx1))
    goes = lambda first, by, last: (lambda x: along(list(zip(knots, (first, *(np.array(by) * unit * share), last))), x))
    up, down = goes(up0, rise, up1), goes(down0, drop, down1)

    def gone(x, y):
        """How far a point of the painting has gone."""
        held = 1 - np.where(x < x0, smooth((x0 - x) / near), smooth((x - x1) / far))
        top, low = along(upper, x), along(lower, x)
        above, below = smooth((top - y) / (top - along(nose, x))), smooth((y - low) / (along(chin, x) - low))
        between = ((y - top) / np.maximum(low - top, 1e-3)).clip(0, 1)
        held = held * (1 - np.maximum(above, below))
        return across(x) * held, (up(x) * (1 - between) + down(x) * between) * held

    x_, y_ = int(upper[0][0] - near) - 1, int(min(nose[:, 1])) - 1
    yy, xx = np.mgrid[y_:int(max(chin[:, 1])) + 2, x_:int(upper[-1][0] + far) + 2].astype(np.float32)
    mx, my = xx, yy
    for _ in range(14):
        dx, dy = gone(mx, my)
        mx, my = xx - dx, yy - dy
    take = lambda x, y: cv2.remap(paint, x.astype(np.float32), y.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    shown = take(mx, my)
    xs = np.linspace(x0, x1, 80)
    px, tops, lows = xs + across(xs), along(upper, xs) + up(xs), along(lower, xs) + down(xs)
    if (lows - tops).max() > 1:
        top, low = np.interp(xx, px, tops), np.interp(xx, px, lows)
        inside = eye_mask(xx.shape, px - x_, tops - y_, np.maximum(lows, tops + .6) - y_, .4)
        # Lips that come together hide the teeth, and so does a mouth that closes.
        bared = smooth(((px[-1] - px[0]) / wide - .5) / .15) * np.clip((low - top - 1.5) / 4, 0, 1)
        open_already = (along(lower, xs) - along(upper, xs)).max() > 1
        teeth = (take(mx, yy - up(mx)), along(lower, mx) + up(mx)) if open_already else None
        shown = over(shown, between_lips(painting, xx, yy, (px[0], px[-1]), top, low, teeth, bared), inside)
    picture, held = paint.copy(), np.zeros((*paint.shape[:2], 1), np.float32)
    part = np.s_[y_:y_ + shown.shape[0], x_:x_ + shown.shape[1]]
    picture[part] = shown.clip(0, 255)
    edge = np.minimum.reduce([xx - xx[0, 0], xx[0, -1] - xx, yy - along(nose, xx), along(chin, xx) - yy])
    held[part] = np.clip(edge / 1.5, 0, 1)[..., None]
    return picture, held


# ---------------------------------------------------------------- somebody taken apart

class Finer(Sheet):
    """A sheet whose pieces are finer than the painting the game places them on."""

    def __init__(self, width, times):
        super().__init__(width)
        self.times = times

    def packed(self):
        sheet, alpha, places = super().packed()
        if self.times == 1:
            return sheet, alpha, places
        return sheet, alpha, {name: [x, y, w, h, round(left / self.times, 3), round(top / self.times, 3), self.times] for name, (x, y, w, h, left, top) in places.items()}


def strand(points):
    """The outline of something long and thin: the points of its middle, each with half its width there."""
    line = np.array(points, np.float64)
    way = np.gradient(line[:, :2], axis=0)
    across = np.stack([-way[:, 1], way[:, 0]], 1) / np.hypot(*way.T)[:, None] * line[:, 2:]
    return tuple(map(tuple, np.vstack([line[:, :2] + across, (line[:, :2] - across)[::-1]])))


def lifted(painting, paint, cover, part):
    """What hangs, taken off: its paint and cover, then the picture without it."""
    mask = painting.mask(part.outline, .6)
    gone = (mask > .02).astype(np.float32)
    laid = np.ones_like(cover) if part.over is None else painting.mask(part.over) if part.over else np.zeros_like(cover)
    behind = mended(paint, mask)
    # In the open all of it is the thing itself. Over something, what looks like what is behind it is what is behind it.
    differs = np.clip((np.abs(paint - behind).max(2) - 14) / 30, 0, 1).astype(np.float32)
    differs = cv2.GaussianBlur(cv2.morphologyEx(differs, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)), (0, 0), .5)[..., None]
    held = mask * cover * (1 if part.solid else over(np.ones_like(laid), differs, laid))
    # Where it holds on to something solid, that thing goes on under it a little: a joint that moves must not open.
    joint = cv2.dilate((cover * (mask < .02) > .9).astype(np.float32), np.ones((5, 5), np.uint8))[..., None]
    return (paint, held), over(paint, behind, gone * laid), cover * (1 - gone * (1 - laid) * (1 - joint))


def spread(known, steps=UNDER, anchor=(-1, -1)):
    """As far as something goes on under what lies over it."""
    return cv2.dilate(known, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (steps, steps)), anchor=anchor)[..., None]


def darkness(painting):
    return np.clip((95 - painting.paint @ np.float32([[.11], [.59], [.3]])) / 45, 0, 1)[..., 0]


def lit(painting, mask):
    """Close to what of it is not in the dark: an outline there is a line of ink, and not the edge of a shadow or of hair."""
    return cv2.dilate(cv2.erode(mask[..., 0] * (1 - darkness(painting)), np.ones((3, 3), np.uint8)), np.ones((9, 9), np.uint8))


def inked(painting, mask, reach, line_on=1, rim_on=1):
    """An outline with the line of ink round it, all of it, and a rim of what it is drawn on: a wider one where the picture
    is no finer than the game's, and its ink is soft. Only where something solid is painted inside: elsewhere the ink is not its own."""
    solid = cv2.erode(mask * painting.cover, np.ones((5, 5), np.uint8))
    line = cv2.dilate(solid, np.ones((5 + 2 * reach, 5 + 2 * reach), np.uint8)) * darkness(painting) * line_on
    rim = cv2.dilate(line, np.ones((3, 3) if painting.fine > 1 else (5, 5), np.uint8)) * rim_on
    return np.maximum(mask, cv2.GaussianBlur(np.maximum(line, rim), (0, 0), .6)[..., None])


def figure_of(painting, person):
    return inked(painting, painting.mask(person.figure), 1) if person.figure else np.ones_like(painting.cover)


# What a person is made of, from what lies over all the rest to what lies under it.
FROM_ABOVE = ("head", "body", "neck", "nape", "hollow")


def shared_out(painting, person, cover, own):
    """Whose each pixel is: the hair's behind the neck, the head's, the neck's, the inside of the collar's, or the body's."""
    regions = {"nape": painting.mask(person.nape) if person.nape else np.zeros_like(cover)}
    head = painting.mask(person.head)
    # Where a head ends because the person does, nothing of its edge is anybody else's.
    head = np.where((own < .98) & (head > .02), 1, head)
    # A jaw takes its ink with a rim of skin, and hair does not. Beside the neck, whatever is beyond it is the collar's.
    skin = np.maximum.reduce([np.zeros_like(cover), *(painting.mask(outline) for outline in (person.neck, person.hollow, *person.shade) if outline)])[..., 0]
    beyond = cv2.dilate(skin, np.ones((9, 9), np.uint8)) * (1 - skin)
    head = inked(painting, head, 2, (1 - beyond) * lit(painting, head), skin)
    regions["head"] = np.minimum(head, 1 - regions["nape"])
    left = 1 - regions["head"] - regions["nape"]
    for layer, outline in (("neck", person.neck), ("hollow", person.hollow)):
        regions[layer] = np.minimum(painting.mask(outline), left) if outline else np.zeros_like(left)
        left = left - regions[layer]
    regions["body"] = left
    # A sliver left between two outlines beside the head goes with it, as it lies over all the others.
    beside = cv2.dilate((regions["head"] * cover > .3).astype(np.uint8), np.ones((5, 5), np.uint8))
    for layer in ("neck", "hollow", "body"):
        _, marks, stats, _ = cv2.connectedComponentsWithStats((regions[layer] * cover > .3).astype(np.uint8)[..., 0])
        for i in np.nonzero(stats[:, cv2.CC_STAT_AREA] < .02 * stats[1:, cv2.CC_STAT_AREA].max(initial=0))[0]:
            if beside[marks == i].any():
                sliver = cv2.dilate((marks == i).astype(np.float32), np.ones((3, 3), np.uint8))[..., None] * regions[layer]
                regions[layer], regions["head"] = regions[layer] - sliver, regions["head"] + sliver
    # Inside the figure a pixel is all of one piece's, or its seam with the next would show.
    most = np.argmax([regions[layer] for layer in FROM_ABOVE], 0)
    return {layer: np.where(cover > .9, most == i, regions[layer]).astype(np.float32) for i, layer in enumerate(FROM_ABOVE)}


def faced(painting, person, paint, cover, add):
    """Cuts out what a face is made of, and returns it without its brows, and how much of it is left where its eyes were."""
    left = np.ones_like(cover)
    for side, brow in person.brows.items():
        piece, paint = browed(painting, paint, cover, brow)
        add(f"brow-{side}", *piece)
    for side, eye in person.eyes.items():
        hole, white, (iris, ring) = opened(painting, paint, eye)
        add(f"white-{side}", white, cv2.dilate(hole, np.ones((5, 5), np.uint8))[..., None])
        add(f"iris-{side}", iris, ring)
        for i in range(LIDS):
            add(f"lid-{side}-{i + 1}", *lidded(painting, paint, eye, (i + 1) / LIDS))
        left = left * (1 - hole)
    for what, shape in person.mouth.shapes.items():
        for i in range(STEPS):
            shown, held = lipped(painting, paint, person.mouth, shape, (i + 1) / STEPS)
            add(f"mouth-{what}-{i + 1}", shown, held * cover)
    for what, (_, _, *shape) in person.mouth.says.items():
        if shape:
            shown, held = lipped(painting, paint, person.mouth, shape)
            add(f"says-{what}", shown, held * cover)
    return paint, left


def taken_apart(painting, person, name, sheet, front):
    """Cuts a person into the pieces of a sheet. `front` is where somebody else stands before them."""
    paint = painting.paint
    own = figure_of(painting, person)
    cover = painting.cover * (1 - front) * own
    add = lambda piece, p, c: sheet.add(f"{name}-{piece}", p, c, 0, 0)
    for what, part in person.loose.items():
        piece, paint, cover = lifted(painting, paint, cover, part)
        add(what, *piece)
    paint, seen = faced(painting, person, paint, cover, add)

    # Whatever lies lower goes on a little under what lies over it.
    regions = shared_out(painting, person, cover, own)
    whole = cv2.erode(painting.cover, np.ones((3, 3), np.uint8))[..., None]
    shade = np.maximum.reduce([np.zeros_like(cover), *(painting.mask(outline) for outline in person.shade)]) * whole

    def layer(piece, beneath, hidden=front):
        known = regions[piece] * cover
        behind = spread(known, 2 * UNDER) * hidden * own
        # A neck is so narrow that the ink along the hair behind it would be mirrored with its skin.
        inside = cover * (1 - cv2.dilate(regions["nape"], np.ones((5, 5), np.uint8))[..., None]) if piece == "neck" else cover
        # Its edge fades over what lies lower, in the colours that are painted there: nothing shows at rest, and it moves smoothly.
        lower = sum((regions[other] for other in FROM_ABOVE[FROM_ABOVE.index(piece) + 1:]), np.zeros_like(cover)) * (cover > .9)
        edge = cv2.GaussianBlur(known, (0, 0), .7)[..., None] * lower
        grown = np.where(edge > .01, paint, carried_on(paint, inside, known[..., 0], UNDER))
        return grown, np.clip(known + np.maximum(np.maximum(beneath, behind) * whole, edge), 0, 1)

    grown, solid = layer("head", 0, 0)
    add("head", grown, solid * seen)
    grown, solid = layer("body", spread(regions["body"] * cover, UNDER // 3) * regions["head"] * (1 - shade))
    if person.figure:
        grown = over(ink(grown, painting.at([*person.figure, person.figure[0]]), 1.6 * painting.fine), grown, regions["body"] * cover)
    add("body", grown, solid)
    for piece, outline, above in (("neck", person.neck, regions["head"]), ("hollow", person.hollow, 1 - regions["body"])):
        beneath = spread(regions[piece] * cover) * regions["body"]
        if outline:
            beneath = np.maximum(beneath, painting.mask(outline) * above)
        grown, solid = layer(piece, beneath * (1 - shade))
        if piece == "neck" and outline:
            # Where the head hid its side, the ink that runs down it goes on.
            grown = over(grown, ink(grown, painting.at([*outline, outline[0]]), 1.6 * painting.fine), regions["head"])
        if piece == "hollow":
            grown, solid = over(np.zeros_like(paint) + np.float32(DARK), grown, solid), np.maximum(solid, shade)
        if solid.max() > .5:
            add(piece, grown, solid)
    if person.nape:
        # Hair goes on upwards, where it comes from, and not below its own ends.
        add("nape", *layer("nape", spread(regions["nape"] * cover, UNDER, (UNDER // 2, 0)) * (regions["head"] + regions["neck"])))


def built(painting, person, size):
    """What the game has to know of a person to move them, in pixels of their portrait."""
    at = lambda *points: [[round(float(v) / painting.fine, 2) for v in point] for point in painting.at(points)]
    (left, top), (x, y), (right, bottom) = at(*zip(person.ball[:3], person.ball[3:]))
    loose = {name: {"at": at(part.at)[0], **({"to": at(part.to)[0]} if part.to else {}), "on": part.on, "swing": part.swing, "stiff": part.stiff} for name, part in person.loose.items()}
    far = lambda by: [round(by[0] / painting.step[0] / painting.fine, 2), round(by[1] / painting.step[1] / painting.fine, 2), round(float(np.radians(by[2])), 3)]
    brows = {side: {"at": at(brow.at)[0], "up": far(brow.up), "down": far(brow.down)} for side, brow in person.brows.items()}
    return {"neck": at(person.pivot)[0], **({"nape": at(person.nape[0])[0]} if person.nape else {}), "across": [left, x, right], "down": [top, y, bottom], "foot": at(person.foot)[0] if person.foot else [size[0] / 2, size[1]], "brows": brows, "says": {what: list(how[:2]) for what, how in person.mouth.says.items()}, "loose": loose}


# ---------------------------------------------------------------- who they are

DEALER_JAW = ((481,408),(472,411),(463,412.3),(454,411.8),(445,410),(437,409.5),(431,411.5),(424,413.5),(415,416),(407,417),(399,416.5),(392,415.5),(384,416.5),(376,417),(368,416),(360,413.7),(352,409.5),(345,404.3),(339,397.5),(334,390.5))
DEALER = Person(
 head=((140,90),(560,90),(560,400),(487,404.5))+DEALER_JAW+((331.5,394),(331,404),(328.5,413),(324,418),(318,418.5),(312,414.5),(306,415.5),(300,417),(296,426),(292,440),(250,440),(140,440)),
 neck=((331,384),(331,404),(328,412),(326,417),(327.5,420.5),(334.5,426.5),(342.5,432.5),(350.5,438),(358.5,443),(367,448),(377,452.5),(387,457),(397,461.5),(407,465.5),(416.5,468.5),(426.5,471.5),(436,473),(446,473.5),(451,473.5),(452.5,470),(454,460),(456,450),(458,440),(460,434.5),(466,430),(473,422),(479,415),(486,404),(489,390),(440,388),(370,392)),
 hollow=((440,420),(460,433.5),(462,441),(465,450),(467,460),(467.5,468),(465,474),(458,476),(440,476)),
 shade=(((302.5,422),(300.5,412),(300,396),(310,380),(336,380),(336,432),(326,428),(316,424)),),
 pivot=(405,452), ball=(185,390,500,140,290,420),
 eyes={'left':Eye(crease=((382,296),(386,288),(392,281),(399,277),(406,275.5),(411,277.5),(416,285)),
        upper=((383,298),(387,293.5),(392,290.5),(398,288.5),(405,286.7),(411,286.2),(416,290)),
        lower=((383,299),(387,300.5),(392,300.3),(398,298.6),(405,296.3),(411,294.6),(416,291)), iris=(391,294,8.6,8.8), lash=5),
   'right':Eye(crease=((450,278),(453,272),(457,268.5),(461,267),(465,267.3),(468,269.5),(470,275)),
        upper=((450,282),(453,279.5),(457,278.4),(461,277.8),(465,277.6),(469,279.5)),
        lower=((450,283),(453,287),(457,290),(461,289),(465,287.8),(469,285)), iris=(454.7,284,5.8,6.8), lash=5)},
 brows={'left':Brow(((362,281),(366,270),(372,260),(380,252),(388,248.5),(396,250),(405,253),(414,255.5),(423,257.5),(427.5,262),(427.5,268),(423,272.5),(414,272),(405,269.5),(397,266.5),(390,264),(384,264.5),(379,270),(372,281),(366,283)),(371,270),up=(0,-7,-4),down=(1.5,1.5,9)),
        'right':Brow(((446,268),(446.5,258),(451,250),(457,243.5),(462,240.5),(467,241),(470.5,247),(468,252),(463,254),(458,260),(453,268)),(466,246),up=(0,-5,0),down=(-1,3,-6))},
 mouth=Mouth(upper=((413.5,357.5),(423,356.8),(433,357),(442,354.6),(452,351.2),(462,350),(470,349.4),(477,346.6),(483.5,342.5)),lower=((413.5,357.5),(423,356.8),(433,357),(442,354.6),(452,351.2),(462,350),(470,349.4),(477,346.6),(483.5,342.5)),
     nose=((370,334),(410,334),(430,332),(445,331.5),(475,330),(500,329)),chin=((370,394),(440,394),(500,386)),cheeks=(32,12),
     shapes={'smile':((-6,-9),(-1,2,1.5),(-1,2,1.5),(1.5,-4)),'stern':((4,11),(6,0,-1),(6,0,-1),(-1,6))},
     says={'shut':(0,0),'ajar':(.16,0,(2,0),(0,-.5,-.5),(1.5,4.5,4),(-.5,0)),'half':(.36,0,(3,0),(0,-1,-1),(3.5,8.5,8),(-1,0)),
           'open':(.6,0,(4,1),(0,-1.5,-1.5),(6,13,12),(-2,1)),'wide':(.92,0,(5,2),(0,-2.5,-2),(9,17,15),(-3,2)),
           'teeth':(.3,1,(-3,-2),(-1,-1.5,-1.5),(3,6.5,6),(1,-1.5)),'round':(.25,-1,(14,0),(-1,-2,-1.5),(4,6.5,5.5),(-7,1.5)),
           'ring':(.62,-1,(13,1),(-1,-2.5,-2),(7,13,11),(-7,2))}),
 loose={
  'chainNear':Loose(strand(((371.5,315,5),(372,330,5),(372,350,5),(372,370,5),(372.5,390,5),(372.5,410,5),(372,425,5),(371,438,5),(369.5,450,5),(366.5,463,5),(362.5,474,5),(358.5,485,5))),(371,311),(359,487)),
  'chainFar':Loose(strand(((502.8,314.5,2.6),(503.2,322,3.4),(504,331,4.2),(504.8,340,5),(506,355,5.5),(508,370,5.5),(509.5,385,5.5),(510.5,400,5.5),(510.5,415,5.5),(509.5,430,5.5),(507.5,445,5),(504.5,455,4.4),(502.5,463,3))),(502,312),(502,463),over=()),
  'tassel':Loose(strand(((264.5,400,4),(264.5,410,4.4),(263.5,422,5),(260.5,433,5),(261,445,5),(262.5,455,5),(263,461.5,4))),(264,397),(263,462),over=((240,380),(290,380),(290,420),(270,423),(262,422),(240,410))),
  'hoop':Loose(stiff=.3, outline=((319,381.5),(314.5,384),(311.5,390),(310.5,398),(311,406),(313.5,413),(319,418),(324.5,417.5),(329.5,413),(331.3,404),(331.3,397),(328.5,390),(325.3,390),(326.2,396),(325.6,404),(324,408.5),(321.5,410),(318.5,407),(317,401),(317.3,394),(319,388),(322,384.5),(321.5,382)),at=(319,383)),
  'knotLeft':Loose(((325,157),(330,150),(338,145.5),(352,144),(356,146.5),(366,146.5),(374,150.5),(380.5,158.5),(384.5,168),(387,176),(383,179.5),(372,179.5),(360,174.5),(353,166.5),(347,157.5),(339,152),(331,153),(327,159)),(384,176),over=((340,160.5),(352,161.5),(364,163),(376,165),(390,167),(390,190),(340,190)),swing=.5),
  'knotRight':Loose(((403.5,164),(406.5,150),(413.5,138),(425,130),(445,125.5),(458,120.5),(468,117.5),(470,121),(463,133),(459,146),(455,160),(447,171),(436,177),(424,179.5),(413,178),(408.5,171),(403.5,166)),(410,172),over=(),swing=.5),
  'curl':Loose(((466,227),(472,232),(479.5,235),(483,228),(478.5,219),(480,214.5),(487.5,220),(488.5,228),(483,236),(490,236),(498,245),(499,254),(495,262),(491,266),(498,270.5),(497,275),(490,274.5),(485,268.5),(481,266.5),(482,263),(488,259.5),(489,250),(485,244),(476,245),(468,242),(463,237)),(467,236),over=(),swing=.7),
 })


CAMPER = Person(
 head=((960,90),(1345,90),(1345,376),(1264,376),(1266.5,345),(1262.5,332),(1256.5,322.5),(1247,321.7),(1240.9,322),(1239.2,322),(1237.4,330),(1235.4,341.5),(1234.4,348),(1232.3,355),(1228,360.8),(1221,367),(1213,373),(1206,379.4),(1197.8,385.8),(1191.5,390.6),(1185,395),(1178,398.8),(1170.5,402.4),(1160,406),(1150,407.5),(1143,410),(1137.5,410.5),(1130,409.5),(1123.5,406.5),(1119,402.5),(1116,396.5),(1113.5,389.5),(1109,384),(1106,381),(1101,377.5),(1097,372.5),(1090,376),(960,376)),
 neck=((1110,392),(1111,404),(1119,407.5),(1124,410.5),(1130,412),(1136,413.5),(1141,415.5),(1147.5,417.5),(1155,419),(1162.5,419.6),(1170,419.8),(1176,420.5),(1182.5,420.5),(1190,420),(1196,421.5),(1200.5,424.5),(1202.5,428.5),(1204,433.5),(1210,431.5),(1215,432.5),(1215.2,430),(1216,426),(1219.5,422.5),(1226,420.5),(1232.5,420.5),(1237.5,422),(1238.6,405),(1239.9,385),(1240.3,375),(1240.8,360),(1240.9,335),(1240.5,304),(1215,330),(1195,362),(1160,384),(1130,384),(1114,384)),
 hollow=((1232,424),(1232,376),(1240,382),(1248,385),(1256,387.5),(1260,392),(1258,402),(1254,412),(1250,420),(1243,423)),
 shade=(((1103.5,382),(1166,384),(1166,404),(1150,408),(1137,410.5),(1124,408),(1111,403),(1105,399)),),
 nape=((1250,321),(1257,322),(1263,332),(1267,345),(1264.5,376),(1248,374),(1240.9,361),(1240.9,321)),
 pivot=(1195,425), ball=(990,1130,1320,115,260,410),
 eyes={'left':Eye(crease=((1078.5,271),(1080,266.5),(1083,261.6),(1087.3,257.3),(1092.7,254),(1098.2,252.9),(1103.6,255.5),(1107.3,259),(1110.5,265)),
        upper=((1080,276),(1080.5,271.8),(1081.8,266.8),(1085,263.2),(1090,261),(1095.5,260.2),(1100,260.7),(1104.5,263.2),(1108.2,266.8),(1110.2,269.8)),
        lower=((1080,277),(1083.6,280.2),(1087.3,280.9),(1091.4,280.2),(1095.5,278.9),(1100,277.3),(1105.5,274.5),(1110.2,271)), iris=(1086.2,273.4,5.6,7.6), lash=2.6, skin=(1082,254)),
   'right':Eye(crease=((1149.5,252),(1150.5,247),(1153,243.5),(1156,241.8),(1160.9,240.7),(1167.3,241),(1173.6,242.8),(1179,245.5),(1183,249.5)),
        upper=((1150,260),(1151.2,256),(1151.8,251.8),(1153.2,248.6),(1156.4,246.4),(1160.9,245.2),(1166.4,245.2),(1171.8,246.4),(1176.4,248.6),(1180,251.8),(1182.3,254)),
        lower=((1150,261),(1153.2,262.7),(1156.4,262.9),(1160.9,262.2),(1166.4,261.1),(1171.8,259.7),(1176.4,258.2),(1180,256.4),(1182.3,255)), iris=(1155.3,256.2,4.8,6.9), lash=2.6, skin=(1172,238))},
 brows={'left':Brow(((1063,258),(1065,249),(1072,243),(1081,237),(1088,232),(1093,227),(1097,221.5),(1102,221.5),(1105.5,227),(1105,236),(1099,243),(1091,248),(1082,253),(1074,254),(1070,260),(1066,262)),(1068,256),up=(0,-5,-5),down=(1,1.5,15)),
        'right':Brow(((1124.5,227),(1126,217),(1133,213.5),(1141,215.5),(1150,219.5),(1160,220.5),(1172,219.5),(1181,222),(1190,228),(1199,238),(1195,242),(1186,238),(1176,235),(1166,236),(1154,237),(1142,235),(1132,232)),(1190,236),up=(0,-6,3),down=(-1,1.5,-11))},
 mouth=Mouth(upper=((1107.5,348),(1117,342.5),(1126,339.5),(1137,337.5),(1150,333.5),(1163,329.5),(1175,325.5),(1184,321.5),(1191,319.5)),lower=((1107.5,348.5),(1112,350.5),(1117,354.5),(1123,355.5),(1130,354),(1140,351.5),(1150,349),(1160,346),(1170,342.5),(1178,337),(1184,330),(1191,320)),
     nose=((1085,322),(1110,322),(1130,321),(1142,314),(1160,309),(1220,302)),chin=((1085,386),(1140,388),(1220,370)),cheeks=(14,24),
     shapes={'smile':((-2,-6),(-1,0,-2),(1,3,1),(4,-7)),'stern':((3,5),(7,7,8),(-6,-7,-6),(-6,9))},
     says={'grin':(.3,1),'shut':(0,0,(2,1),(6,6.5,6.5),(-7.5,-8,-8),(-5,4)),'ajar':(.16,0,(4,0),(4.5,4.5,4.5),(-5,-5,-5),(-8,3)),
           'half':(.36,0,(6,0),(2.5,2.5,2.5),(-2.5,-2,-2.5),(-11,3)),'open':(.6,0,(8,0),(0,0,0),(1,4,1),(-14,3)),'wide':(.92,0,(8,1),(-1,-1,-1),(5,9.5,5),(-14,4)),
           'round':(.25,-1,(20,2),(3,2.5,2.5),(-5,-3.5,-5),(-27,10)),'ring':(.62,-1,(18,2),(1,1,1),(1,5,1),(-25,9))}),
 loose={'zip':Loose(((1205,452.5),(1204,460),(1205,468),(1204,480),(1203.2,490),(1204.7,493),(1221.5,493),(1223,490.5),(1221,470),(1219,452),(1212,449.5)),(1211.5,455),on='body')},
)

GUARDED = Person(
 head=((60,-10),(330,-10),(330,125),(290,150),(262.5,157),(264.5,142),(262.3,132),(258.8,123.3),(254,121.8),(250,122),(247.5,122),(244,121.5),(241.3,121),(241.3,130),(241.5,136),(240.8,141.3),(239.3,146),(236.3,149.5),(232.3,153),(227.3,156.6),(222.3,160.2),(216.3,163.2),(210.3,167.2),(205.3,170.3),(200.3,173.3),(196,175),(192,175.5),(187,175.2),(182,174),(178,171.8),(174,169.2),(170,164.2),(167,159.6),(164.5,155.6),(162.5,153),(155,152.6),(60,152.6)),
 neck=((186,174.4),(190,175),(194,175.3),(200,177),(206,178.2),(212,178.8),(219,179),(225,179.6),(229.6,181.2),(232.3,184.2),(234,187.8),(240,189.5),(242.6,189),(243.5,187),(245.7,185.2),(251.6,184.6),(251.9,175),(251.9,163),(251.7,158),(251,150),(250.3,140),(250,122),(250,112),(240,112),(228,140),(205,154),(190,160),(182,168)),
 hollow=((247,185.5),(247,160),(251,163.5),(255,164),(260,166),(264,169),(266,174),(266,180),(262,185),(253,186)),
 shade=(((163.5,155.3),(178,155.3),(192,165),(190,175),(182,172.5),(175,168),(169,162)),((238,108),(252,108),(252,124),(246,125),(238,123))),
 nape=((254,121.4),(259,123),(262.5,132),(265,142),(263,157),(254,157),(251,151),(250.3,140),(250,121.5)),
 pivot=(242,188), ball=(93,188,296,2,95,175),
 eyes={'left':Eye(crease=((146.3,97.5),(147.9,95.2),(150.4,93.4),(154.1,92.4),(157.9,92),(161,92.4),(163.4,93.8)),
        upper=((147.9,100),(148.6,98.8),(150.1,97.5),(152.3,96.3),(154.8,95.4),(157.3,94.9),(159.8,94.8),(162.3,95.2),(163.6,96)),
        lower=((147.9,100.6),(149.4,101.7),(151.6,101.9),(154.1,101.3),(156.6,100.2),(159.8,99.2),(162.3,98.3),(163.6,97.4)), iris=(160.3,96.4,3.5,3.7), lash=1.9, skin=(146,92.5)),
   'right':Eye(crease=((187.6,86),(188.3,84.4),(191,82.9),(195.4,82.2),(199.8,82.1),(204.1,82.5),(207.3,83.4),(208.6,85)),
        upper=((187.9,89.8),(188.5,88.4),(189.4,87.1),(191,86),(194.1,85),(197.9,84.7),(201.6,84.9),(204.8,85.2),(207.6,86.2)),
        lower=((187.9,90.2),(191,91),(194.8,91),(198.5,90.5),(201.6,89.9),(204.8,88.8),(207.6,86.8)), iris=(202.5,87.1,3.5,3.5), lash=1.9, skin=(212,84))},
 brows={'left':Brow(((137,94),(139,88),(145,84),(152,82.5),(159,82.5),(163,85),(166,90),(165.5,93),(160,91.5),(152,91),(145,92),(141,94.5)),(141,91),up=(0,-2.6,-9),down=(.5,.8,6)),
        'right':Brow(((169,83),(170.5,78.5),(177,77),(184,74.5),(191,71),(198,69.5),(206,70),(212,73.5),(214.5,78.5),(209,78.5),(203,76.5),(197,77.5),(190,81),(183,85),(176,86),(170.5,85.5)),(210,76),up=(0,-2.2,7),down=(-.6,.8,-4))},
 mouth=Mouth(upper=((166.5,145),(170,141.8),(175,139.6),(180,138.8),(186,138.1),(192,138.4),(198.5,138.6)),lower=((166.5,145),(170,141.8),(175,139.6),(180,138.8),(186,138.1),(192,138.4),(198.5,138.6)),
     nose=((150,128),(170,128),(185,125),(220,123)),chin=((150,161),(220,160)),cheeks=(8,15),
     shapes={'smile':((-1.5,-3.4),(0,1,.4),(0,1,.4),(3,-4.4)),'stern':((1.2,3),(.4,-1,0),(.4,-1,0),(-2.4,4.6))}),
 loose={'zip':Loose(((235.3,200),(234.4,210),(234,220.5),(235,224.6),(245,224.6),(246.8,221.5),(246.4,212),(245,200),(240,198)),(240,201.5),on='body')},
)

RAKE = Person(
 head=((330,205),(312,300),(312,345),(306.5,352),(302,360),(299.5,365.5),(297,369),(293.5,370.5),(292.3,378),(290.8,384.3),(286.8,390.6),(283,395.6),(276.8,396.6),(275.6,399),(272.6,404.3),(268,408.6),(262.8,411),(255.3,412.2),(249,415.2),(243.7,416),(238.3,415),(234.6,412.3),(231,411.3),(226,411.9),(219.6,411.2),(213.8,406.8),(209.3,404.2),(206,399.6),(204.3,395.4),(200,396.5),(193,394.2),(188,396),(160,384),(150,372),(150,326.5),(167,318),(181.5,310.8),(183,305),(186,298.5),(190,292),(194.8,285.8),(197.5,282),(197.5,205)),
 figure=((0,150),(330,150),(312,300),(312,345),(306.5,352),(302,360),(299.5,366),(297,372),(294,380),(292,400),(285,420),(285,428),(300,437),(320,449),(345,466),(365,492),(375,520),(380,560),(340,600),(300,700),(300,783),(222,783),(210.5,784.5),(209.5,793),(190,796),(0,880)),
 neck=((213,395),(214.5,406),(216.2,412.5),(219.3,420.5),(223.2,429),(228,435.5),(231.5,440.5),(234,445.5),(244,445.5),(246,442.5),(251,438.4),(261,432.6),(271,427),(276,422.5),(282,418),(293,402),(293,384),(288,382),(262,394),(243,398),(225,396)),
 pivot=(247,436), ball=(168,240,306,268,345,414), foot=(200,845),
 eyes={'left':Eye(crease=((204,336),(206.5,332),(210.5,328.8),(215,327.8),(219.5,328.4),(223,331),(225,335)),
        upper=((204,341),(205.8,337.5),(209,333.6),(213.7,331.6),(218.7,331.6),(222,333.9),(224.4,338)),
        lower=((204,342),(206.9,345),(211,346),(216,344.4),(221,341.9),(224.4,339)), iris=(220.4,337.5,3.7,4.5), lash=2.4, skin=(212,352)),
   'right':Eye(crease=((247.3,321),(249.5,317.4),(253,314.8),(257.5,314),(262.5,314.8),(266.5,317.5),(268.5,322)),
        upper=((247.6,326),(249.2,321.2),(252.5,318.3),(257.5,317.2),(262.5,318.2),(266,321),(268,325)),
        lower=((247.6,327),(250,330.6),(253.7,332.5),(258.7,332),(263.7,330.6),(266.9,328),(268,326)), iris=(263.7,325,3.7,4.6), lash=2.2, skin=(258,338))},
 brows={'left':Brow(((193,336),(193.5,326),(196,319),(204,316.5),(212,312.5),(217,308),(220.5,307),(224,311),(223,316.5),(217,321.5),(209,324),(202,326.5),(198,331),(197,336)),(197,326),up=(0,-3.6,-4),down=(1,0,16)),
        'right':Brow(((234,305),(234,299),(240,297.5),(248,298),(257,296.5),(263,297),(268,301),(272.5,309),(271.5,313),(267,311.5),(261,307),(254,309),(246,309.5),(239,308)),(270,310),up=(0,-4,3),down=(-1,1,-11))},
 mouth=Mouth(upper=((222,390),(228,386),(233,379.5),(240,375.5),(248,373.5),(256,373.5),(264,376),(271.5,377)),lower=((222,390),(228,386),(233,379.5),(240,375.5),(248,373.5),(256,373.5),(264,376),(271.5,377)),
     nose=((195,360),(228,363),(245,361.5),(262,356),(292,356)),chin=((195,405),(245,408),(292,402)),cheeks=(16,14),
     shapes={'smile':((-3,-8),(-1.5,1.5,-.5),(-1.5,1.5,-.5),(3,-6)),'stern':((1,3.5),(1,-1,1),(1,-1,1),(-1,4))}),
)

CHAIR_LEFT = ((340,486.2),(347.9,488),(353,488.4),(349.3,497),(345,504.8),(339.6,507.8),(327,514),(319.5,519),(299.5,525),(284.4,532.7),(271.8,541.6),(261.6,554.3),(254,569.5),(250,584.7),(247.7,597),(241.4,609.7),(240.8,621.3),(243.3,625.3),(239,650),(234,667),(227.6,686),(229,690.3),(226.4,705),(224,719.6),(218.4,732),(216.4,750),(218.4,760),(216.4,775.3),(224,788.3),(239.4,803.5),(260,812),(260,860))
CHAIR_RIGHT = ((566,860),(566.5,800),(571,798.5),(581,792),(585,785),(591,781.6),(600.8,776.3),(602,765),(605,740),(607,715),(608.5,695.3),(612,688),(613.6,680),(607.2,667),(606,655),(603.6,645),(598.8,635.5),(600,634),(601.2,622.5),(598.6,612),(588.4,601.7),(580.5,595),(572.7,590.9),(560,591.3),(552.5,588.8),(547.6,589),(543.6,577),(538.6,564.5),(531,551.7),(520.6,543.9),(505.3,536.4),(487.9,530),(470.4,521.3),(461,516.5),(458.5,511),(453,500),(452,490),(449.5,480),(450,468.5))
CHAIR_HAIR_RIGHT = ((456,466.5),(461.7,460),(464.6,453.8),(465.3,446.8),(472.2,439.7),(478.8,432.5),(484.5,422.2),(485.6,411.4),(484,402.3),(479,391.8),(472,386),(474,375),(470,362),(456,362),(452,345),(440,333),(432,322),(430,296))
CHAIR_HAIR_LEFT = ((380,296),(314,296),(314,340),(309,352),(304.5,358),(300,363),(296.3,370),(294.3,378),(294,390),(291.5,397),(286.4,399),(277.5,402),(278.8,405),(276,410),(272.9,417),(272,425.7),(273.3,436),(278.5,447.8),(289,453.6),(290.4,461),(296.2,470.2),(306,473.3),(311,472.7),(314.5,477.4),(326,480.7),(334.6,481))
CHAIR = Person(
 head=(*CHAIR_HAIR_RIGHT,*CHAIR_HAIR_LEFT,(339.5,485.6),(347.9,487.6),(356,485.6),(361.5,484),(362.6,470),(362.2,455),(361,441),(365,446),(370.7,451),(377.9,455.6),(385,458.3),(392,457),(400,455.3),(410,454.5),(420,453.6),(430,452.3),(438,450.5),(436.5,456),(435.6,460),(436.2,476.5),(442,478),(450,475),(451.5,468)),
 neck=((361.4,436),(362.4,461),(362.6,484),(363.1,492.1),(368,497),(374.4,503),(380.2,509.4),(387.3,515.8),(393.9,522),(400.7,527.4),(407.1,532.9),(413.6,537.9),(420.6,544.5),(427,551.1),(446.3,569),(446.3,543),(436.8,527),(434.5,515),(435.8,495),(436.4,476),(436,459),(438,448),(437,434),(410,436),(385,442),(372,434)),
 figure=(*CHAIR_HAIR_RIGHT,*CHAIR_HAIR_LEFT,*CHAIR_LEFT,*CHAIR_RIGHT),
 shade=(((346,436),(382,440),(384,484),(351,483)),((430,440),(452,436),(451,466),(434,471))),
 pivot=(402,500), ball=(273,405,485,303,385,480), foot=(405,845),
 eyes={'left':Eye(crease=((374.5,377),(377.9,370),(383.6,366.6),(390.7,365.6),(396.4,368),(400.6,374)),
        upper=((380.4,380.2),(382.6,378.7),(385.5,377.2),(389.6,376.2),(394.3,375.5),(398.6,375.6),(401.2,376.4)),
        lower=((380.4,381),(383,381.8),(386.5,381.4),(390.7,380.2),(395.7,378.7),(401.2,376.8)), iris=(387.4,378.2,3.2,3.6), lash=3.2),
   'right':Eye(crease=((424.6,373),(426.4,366.8),(430.7,364.5),(435,365.6),(438.6,369.4),(440.6,373.6)),
        upper=((428.6,376),(430.5,375.1),(433.6,374.7),(438.6,374.7),(441.4,375.8)),
        lower=((428.6,376.4),(431,377.2),(434.3,377.7),(438.6,378.7),(441.4,377.6)), iris=(431.9,376.3,2.6,3), lash=2.4)},
 brows={'left':Brow(((362,371),(363,363),(368,355),(374,349.5),(381,347.5),(390,350),(398,353),(403.5,355),(405.5,359),(404,363),(398,363.5),(390,361),(382,358),(377,358),(372,363),(367,371)),(366,365),up=(0,-5,-6),down=(1,1.5,7)),
        'right':Brow(((418,364),(419,356),(425,351),(432,348.5),(438,349),(439.5,352),(436,355),(430,358),(426,362),(424,366),(420,366)),(438,351),up=(0,-3.4,6),down=(-.5,1,-10))},
 mouth=Mouth(upper=((403.5,419.5),(406,417),(412,415.5),(418,412),(424,408.5),(431,409),(437,408),(441,410),(446,414)),lower=((403.5,419.5),(406,417),(412,415.5),(418,412),(424,408.5),(431,409),(437,408),(441,410),(446,414)),
     nose=((380,398),(410,397),(425,396.5),(455,395)),chin=((380,438),(425,439),(455,433)),cheeks=(20,7),
     shapes={'smile':((-3.5,-7.5),(-2,2,1.5),(-2,2,1.5),(1,-5)),'stern':((1,4),(1.5,-.8,-.5),(1.5,-.8,-.5),(0,3))}),
 loose={'ball':Loose(((361.9,446.6),(361.2,450.5),(358.6,453.6),(355,455),(351.2,454.8),(347.6,452.6),(345.5,449),(345.2,445),(347,441.4),(350,439),(353.4,438.2),(357,438.9),(360,441.1),(361.5,444)),(352.8,438.5),stiff=.3,swing=.8),
  'tin':Loose(((535,623.3),(533,625),(528.3,631.7),(524.7,641.7),(522.3,651.7),(521.2,661.7),(520.7,670),(518.7,671.7),(517.7,675.8),(518.7,680),(520,682.5),(518.7,685.8),(518.3,690),(519,695),(518.4,702),(517.3,710),(516,723.3),(514.5,740),(513.5,750),(511.7,756.7),(511,758.3),(511.7,763.3),(515.8,768.3),(523.3,773.3),(533.3,777.5),(545,780.8),(558.3,783),(571.7,783.3),(583.3,781.7),(593.3,777.5),(598.7,772.5),(600.3,768.3),(601.3,756.7),(603,743.3),(605,728.3),(607,713.3),(608.7,700),(609.7,693.3),(612.5,689.2),(613.7,684.2),(612.5,679.2),(609.2,674.2),(606.7,671.7),(606.2,668.3),(605.5,660),(604.2,651.7),(601.7,643.3),(598.7,637.5),(595.8,633.7),(594.2,635),(596.7,640),(598.8,646.7),(600,655),(600.3,663.3),(600.3,668),(596.7,665.8),(590,663.3),(580,661.2),(570,660),(560,659.7),(550,660.3),(540,662),(531.7,665),(528.7,666.7),(528.3,661.7),(528.7,653.3),(530,645),(532.5,636.7),(536.7,630),(538.3,625.8)),(566,630),on='body',swing=.4,solid=True)},
)

APRON = Person(
 head=((455,180),(640,180),(640,300),(625,340),(615.5,340.5),(613.6,347.4),(608.6,351.8),(600,353.2),(589.3,353),(578,353),(566.4,353.4),(553.3,353.6),(544.5,352),(539.2,348),(534.3,342),(530,340),(527,342),(524.5,345),(521.5,347),(518.4,349),(500,345),(470,345),(452,326),(430,326),(430,180)),
 nape=((470,345),(500,345),(518.4,349),(518.2,360),(518.4,372),(517.6,381),(495,381),(478,356.5)),
 figure=((420,150),(800,150),(800,860),(660,806),(600,799),(560,792),(520,780),(500,600),(480,560),(468,520),(459,512),(453,500),(449.5,480),(451,466),(452,445),(456,428),(464,414),(474,405),(487,402.5),(500,398),(505,384),(495,382),(470,360),(425,330)),
 neck=((518,346),(518.2,360),(518.6,372),(517.8,382),(521.5,382.4),(532.5,387.3),(548,395.6),(558,401.2),(567.5,405.5),(570.5,409.5),(574.5,416.5),(576,421.5),(580.5,423.5),(586.5,423.5),(591,431.5),(596.5,437),(603,442.6),(607.5,446.5),(603.2,437.5),(599.2,427.5),(596,420.5),(590.5,415.5),(584.3,408),(585.4,395),(586.4,384),(588.8,372.8),(589.8,363),(592.5,358),(598,354),(598,338),(570,336),(545,334),(532,324),(523,328)),
 shade=(((579,396),(578.5,408),(590,414.5),(596,414),(597,396)),),
 pivot=(555,402), ball=(449,580,615,196,275,352), foot=(640,845),
 eyes={'left':Eye(crease=((546.6,283),(549.3,276.6),(555,272.6),(562,271.2),(567,272.2),(570.4,277)),
        upper=((548.6,284.2),(550.8,282.8),(553.6,281.3),(559.3,279.6),(565,278.9),(570.6,279.9)),
        lower=((548.6,284.8),(551.5,285.8),(554.3,286),(560.7,285.2),(566.4,283.8),(570.6,281.6)), iris=(556.9,282.9,3.4,3.7), lash=3),
   'right':Eye(crease=((590.2,279),(591.4,273.8),(595.7,272.1),(599.3,273.5),(601.6,277.5)),
        upper=((591.4,280.6),(593.4,279.4),(596.4,278.8),(600.7,278.8),(603.2,280)),
        lower=((591.4,281.2),(593.4,283),(596,284.1),(599.3,284.5),(603.2,282.6)), iris=(594,281.4,2.6,3.2), lash=2.6)},
 brows={'left':Brow(((536,278),(538,270),(544,262),(551,257),(557,257),(565,260),(572,262.5),(576.5,264.5),(577.5,269),(573,273),(565,271.5),(558,267.5),(552,267.5),(547,271),(541,279)),(540,275),up=(0,-5,-6),down=(1,1.2,7)),
        'right':Brow(((586.5,271),(587.5,264),(593,259.5),(599,256.5),(602,257),(601,262),(596,265),(592,270),(589,273)),(601,259),up=(0,-3.2,5),down=(-.5,1,-10))},
 mouth=Mouth(upper=((574,325.5),(576,322),(582,320.5),(588,318.5),(593,316),(599,316.5),(604,316.2),(607,320),(608.5,322)),lower=((574,325.5),(576,322),(582,320.5),(588,318.5),(593,316),(599,316.5),(604,316.2),(607,320),(608.5,322)),
     nose=((550,304),(580,303.5),(600,302.5),(618,303)),chin=((550,344),(590,345),(618,341)),cheeks=(20,5),
     shapes={'smile':((-3.5,-7),(-2,1.6,1.2),(-2,1.6,1.2),(.6,-4)),'stern':((1,4),(1.5,-.6,-.5),(1.5,-.6,-.5),(0,2.4))}),
 loose={'hoop':Loose(((522.5,332),(526,335),(527.3,340),(526,345),(522.5,347.2),(518.8,346),(516.8,341.5),(517.3,336),(519.5,332.6)),(521.5,333),stiff=.3),
  'curlBack':Loose(((466,270),(450,270),(436,280),(436,320),(458,320),(459,300.5),(452,301),(446,295),(447,284),(456,278),(466,277.5)),(463,273.5),over=()),
  'curlFront':Loose(((604,258.5),(622,258.5),(633,275),(633,297),(618,297),(617,285),(612,269),(604,263)),(604,260.5),over=())},
)

DRIVER = Person(
 head=((940,200),(1150,200),(1150,372),(1136.5,371),(1130,375.6),(1121,375.6),(1113,377.6),(1103,379),(1092,379.8),(1080.7,380.6),(1069.3,381.9),(1059.3,381.4),(1050.3,379.9),(1042.8,376.8),(1036.8,370.8),(1033,363.3),(1031.3,360),(1027,364.6),(1020.5,365),(1015.3,362.4),(1014.6,364),(1013,372),(1011,382.2),(1004,376.5),(999.5,371.2),(995,370.5),(990,373),(985,380),(940,380)),
 neck=((1011.5,379.6),(1022,389),(1033,400.2),(1042,408.6),(1051,417.5),(1059.8,425.2),(1063.3,429),(1067.8,437.8),(1075,443.4),(1083.5,447.2),(1090.4,451.2),(1096.7,453.8),(1099,457.8),(1101.5,462.8),(1108.5,464.2),(1110,469.5),(1113.2,479.5),(1117.2,482.8),(1122.4,479),(1122.8,474.4),(1120.6,465),(1118.4,457.5),(1113.8,451.3),(1107.5,446),(1104.5,441.5),(1105.5,433),(1108.5,421),(1112,409),(1114.5,399),(1115.5,391),(1118.7,382.5),(1122,378),(1126,373),(1120,362),(1080,364),(1050,364),(1036,350),(1025,348),(1014.5,350),(1014,365),(1012.5,372)),
 figure=((780,180),(1160,180),(1160,440),(1172,452),(1186,470),(1196,488),(1203,505),(1209,530),(1212,600),(1212,793),(1150,797),(1100,818),(780,840)),
 shade=(((1106,412),(1102,424),(1099,441.5),(1106.5,445.5),(1116,447),(1122,412)),),
 pivot=(1072,428), ball=(968,1090,1140,221,300,380), foot=(1010,825),
 eyes={'left':Eye(crease=((1049.6,300),(1055,294.5),(1063.6,291.6),(1070.7,291.6),(1074.8,294.4)),
        upper=((1051,302.4),(1055,299.8),(1062,297),(1069.3,295.8),(1074.4,296.6)),
        lower=((1051,303),(1054,303.2),(1057.9,302.8),(1063.6,301.2),(1069.3,299.2),(1074.4,297.4)), iris=(1057.9,299.4,3.6,3.7), lash=2.8),
   'right':Eye(crease=((1101.9,289.4),(1105,286.6),(1110.7,285.5),(1115.7,286.2),(1118,288.6)),
        upper=((1102.5,291.2),(1105.7,289.3),(1110.7,288.6),(1115.2,289.2),(1117.4,290.6)),
        lower=((1102.5,291.8),(1104.4,293.6),(1107.2,294.6),(1110.7,294.9),(1115,293.5),(1117.4,291.4)), iris=(1104.5,291.9,2.9,3.3), lash=2.4)},
 brows={'left':Brow(((1035,301),(1037,291),(1042,282.5),(1050,278.5),(1060,279),(1069,282),(1078,281),(1085,279.5),(1087,284),(1086,291),(1079,295),(1070,295),(1061,293),(1053,293.5),(1046,295),(1042,301)),(1040,296),up=(0,-5,-4),down=(1,1.5,7)),
        'right':Brow(((1092,292),(1093,283),(1096,276),(1104,274.5),(1111,270.5),(1116,268),(1119,272),(1116,279),(1109,284),(1104,288),(1100,293)),(1117,273),up=(0,-3.4,5),down=(-1,1,-9))},
 mouth=Mouth(upper=((1077,352),(1083,348),(1085,343.5),(1092,340),(1099,336.5),(1106,334.5),(1113,332.5),(1120,334.5),(1127,340),(1130,341.5)),lower=((1077,352),(1083,348),(1085,343.5),(1092,340),(1099,336.5),(1106,334.5),(1113,332.5),(1120,334.5),(1127,340),(1130,341.5)),
     nose=((1050,321),(1085,321.5),(1100,318.5),(1110,318.5),(1140,321)),chin=((1050,371),(1140,369)),cheeks=(16,6),
     shapes={'smile':((-3,-8),(-1.5,1.5,0),(-1.5,1.5,0),(1.5,-5)),'stern':((1,3.5),(.6,-1,.4),(.6,-1,.4),(0,3))}),
 loose={
  'cablesLeft':Loose(((1036,549),(1034.4,556),(1030,568),(1024,584),(1019.6,596),(1016.4,608),(1008,609),(1006,612),(1006.8,618),(1004,632),(1000,652),(995.6,672),(995.2,675.6),(997.2,677),(996.8,686),(994,700),(991.2,720),(988.8,738),(989.2,743),(993,747),(1000,749),(1008,750.4),(1015,750),(1018,746),(1022,734),(1028,718),(1034,702),(1039,689),(1042.4,688),(1043.6,683),(1048,672),(1054,656),(1060,640),(1064.4,626),(1064,622),(1056,618),(1054.8,614),(1055.2,600),(1055.6,580),(1055.6,560),(1054.8,542),(1053.6,539.6),(1048,542),(1046,546),(1046.4,560),(1046,580),(1045.2,600),(1044.8,614.4),(1039,615),(1037.2,618),(1027.6,614),(1025.4,610.5),(1029.2,601),(1034.8,588.5),(1040.2,575),(1043,563),(1044,550),(1040,548)),(1047,545),on='body',swing=.34,solid=True),
  'cablesRight':Loose(((1057,537),(1060,533),(1062.4,534),(1065,542),(1072,556),(1080,574),(1086,592),(1090,610),(1091,613.6),(1098,616),(1099.6,620),(1099.2,627),(1100.4,640),(1103,660),(1106.4,680),(1106,684),(1104,686),(1105.6,700),(1108.4,720),(1111,740),(1112,750),(1108,754),(1100,756.4),(1090,756),(1087,753),(1082,744),(1075,730),(1068,716),(1062,702),(1059.6,697),(1057,696),(1053,686),(1050,677),(1050.4,670),(1054,658),(1055,653),(1058,652.4),(1061,660),(1068,676),(1075,686),(1079,694),(1082.4,684),(1081,682),(1079.6,670),(1077,650),(1074.4,630),(1072,624),(1071.2,619),(1075,616),(1081,614),(1080.4,608),(1078,596),(1073,582),(1067,568),(1061,554),(1057.6,542)),(1060,535),on='body',swing=.28,solid=True)},
)

CROWBAR = Person(
 head=((1172,262),(1390,262),(1390,440),(1352,440),(1346.8,434.4),(1343,440.4),(1332.5,445.4),(1322.5,447.6),(1313.6,448.2),(1302,447.9),(1290.7,447.2),(1280.5,445.4),(1272.8,442.4),(1266.8,437.8),(1262.5,432),(1258.8,428.5),(1257.2,437),(1236,440),(1212,444),(1200,458),(1172,455)),
 nape=((1200,458),(1212,444),(1236,440),(1257.2,437),(1257.2,450),(1256.2,463.5),(1250,464),(1245,462.5),(1232,461.5),(1222,462)),
 shade=(((1240,426),(1262,424),(1258.5,455),(1246,452)),),
 neck=((1256,468),(1257.3,472.5),(1264,476.8),(1273,483),(1281,491),(1287.6,500),(1293.2,509.2),(1297.3,518.7),(1304.5,523.5),(1312,526.2),(1322.3,527.8),(1322.3,524),(1320.4,519),(1313,518),(1310.2,512.5),(1309.5,506),(1310.4,499),(1312,489),(1314.5,480),(1317.8,468),(1320.5,455),(1324.8,448),(1330,443),(1320,434),(1290,433),(1272,428),(1262,418),(1257,422),(1257,440),(1256.5,455)),
 figure=((1160,240),(1510,240),(1510,830),(1230,830),(1206.5,809),(1199.5,801),(1199.5,792.5),(1205.5,782.7),(1196,766),(1187,748.2),(1181,733),(1178.4,715),(1179.4,690),(1179.4,665),(1178.4,652.5),(1178.4,630),(1177,610),(1176,592.5),(1179.5,574.5),(1184,549.5),(1191,532),(1199.7,519.5),(1200.5,510),(1199.7,496),(1195,488),(1185,470),(1172,452),(1160,440)),
 pivot=(1290,488), ball=(1183,1310,1347,283,365,446), foot=(1330,825),
 eyes={'left':Eye(crease=((1270,374.4),(1274.3,367.4),(1280.7,364.1),(1287.9,363.2),(1293.6,365.2),(1297,370.6)),
        upper=((1273.6,376),(1276.4,373.6),(1280.7,371.2),(1286.4,369.5),(1291.4,369.2),(1295.8,372)),
        lower=((1273.6,377.2),(1276.4,379.1),(1280.7,379.9),(1286.4,379.1),(1291.4,376.6),(1295.8,373)), iris=(1278,375,3.7,4.4), lash=3.2),
   'right':Eye(crease=((1318,364.4),(1320,359.8),(1324.3,357.2),(1328.6,357.8),(1332,360.2),(1334,363)),
        upper=((1318.8,365.4),(1320.2,363.4),(1322.6,362.3),(1326.4,361.6),(1330.7,361.9),(1333.6,363.9)),
        lower=((1318.8,366.8),(1321.4,369.2),(1325.7,369.8),(1330,368.6),(1333.6,365.4)), iris=(1321.1,366.4,2.9,4), lash=2.4)},
 brows={'left':Brow(((1270,359),(1270.5,351),(1276,350.5),(1284,352.5),(1293,353),(1302,353.5),(1304.5,357),(1303,362),(1295,363.5),(1285,362),(1276,361)),(1272,356),up=(0,-4,-5),down=(1,1,8)),
        'right':Brow(((1313.5,360),(1314.5,351),(1320,346),(1326,342),(1331,341),(1333.5,345),(1329,349),(1324,353),(1321,358),(1317.5,361)),(1332,344),up=(0,-3,5),down=(-.5,1,-9))},
 mouth=Mouth(upper=((1305,420),(1307,417.5),(1312,415.5),(1318,411.5),(1324,408),(1330,407),(1335,406.5),(1340,409.5)),lower=((1305,420),(1307,417.5),(1312,415.5),(1318,411.5),(1324,408),(1330,407),(1335,406.5),(1340,409.5)),
     nose=((1280,396),(1310,395.5),(1325,394),(1350,392)),chin=((1280,438),(1320,439),(1350,434)),cheeks=(18,5),
     shapes={'smile':((-3.5,-7.5),(-2,1.6,1.2),(-2,1.6,1.2),(.8,-4)),'stern':((1,4),(1.5,-.8,-.4),(1.5,-.8,-.4),(0,3))}),
 loose={'hoop':Loose(((1250.5,425),(1255,427.5),(1257,433.5),(1255.8,439),(1252,442),(1248.4,440.4),(1246.8,434.5),(1247.4,428)),(1250.6,426.5),stiff=.3)},
)

# The paintings they are cut out of: the part of each the game's portrait shows, its size, and who is in it from the back to the front.
PAINTINGS = {
 'dealer': ('por_rival', (11, 116, 678, 903), (305, 360), {'dealer': DEALER}),
 'camper': ('por_rival', (830, 117, 1512, 907), (311, 360), {'camper': CAMPER}),
 'guarded': ('camper-guarded', None, (415, 480), {'guarded': GUARDED}),
 'committee': ('por_group', (15, 193, 759, 840), (414, 360), {'rake': RAKE, 'apron': APRON, 'chair': CHAIR}),
 'van': ('por_group', (819, 218, 1488, 819), (401, 360), {'driver': DRIVER, 'crowbar': CROWBAR}),
}


def main():
    wanted = [name for name in PAINTINGS if name in sys.argv[1:]] or list(PAINTINGS)
    if not LAYOUT.exists():
        LAYOUT.write_text('{"people": {}}', "utf8")
    for name in wanted:
        source, box, size, people = PAINTINGS[name]
        if not box:
            painting = shipped(ASSETS / f"{source}.webp")
        else:
            painting = painted(mended_group() if source == "por_group" else read(RAW / f"{source}.png"), box, size)
        sheet, front = Finer(700, painting.fine), np.zeros_like(painting.cover)
        known = json.loads(LAYOUT.read_text("utf8"))["people"]
        for who, person in reversed(people.items()):
            taken_apart(painting, person, who, sheet, front)
            known[who] = built(painting, person, size)
            front = np.maximum(front, figure_of(painting, person)) if person.figure else front
        published(f"portrait-{name}", sheet, LAYOUT, part=name, folder=ASSETS, more={"people": known})


if __name__ == "__main__":
    main()
