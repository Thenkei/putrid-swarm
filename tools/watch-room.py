#!/usr/bin/env python3
"""The room Hugo watches the night from, taken apart so that it is on watch too.

    python tools/watch-room.py [--look <dir>]

`plate_control_room.webp` and its twin with one arm are flat: a man in front of four screens, and somebody outside
behind the boards of the window. The bake lifts off what moves, in both pictures, with the paint it has there, and grows
back what each piece hid: the lane behind the walkers on the big screen, the grass under the boar. It paints only what
the pictures never showed, a few pixels of it, in their colours: the face of the one who looks round, whoever crosses
the back garden, and Hugo's eye shut.

`public/assets/sprites/watch_room_life.webp` holds the pieces, `two.` and `one.` by the picture they come from, and
`src/render/watch-room-life.json` says where each is in the sheet and where it was, in pixels of the paintings (1280 by
853). Drawn there, over the painting, they are the painting. `--look` also writes pictures to check by eye.
"""
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import Sheet, bled, look, published, run_in  # noqa: E402
from retouch import ROOT, area, ink, over, read, sewn  # noqa: E402

LAYOUT = ROOT / "src/render/watch-room-life.json"
ROOMS = {"two": "plate_control_room", "one": "plate_control_room_one_arm"}
H, W = 853, 1280
SHAPE = (H, W)
# The darkest ink of the screens and their palest light, BGR.
NIGHT = np.array((38, 34, 14), np.float32)
PHOSPHOR = np.array((198, 204, 160), np.float32)


# ---------------------------------------------------------------- what was behind

def spread(mask, pixels):
    size = 2 * int(np.ceil(pixels)) + 1
    return cv2.dilate(mask[..., 0], cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size)))[..., None]


def blurred(picture, soft):
    out = cv2.GaussianBlur(picture, (0, 0), soft)
    return out if out.ndim == 3 else out[..., None]


def solid(mask):
    return (mask > .3).astype(np.float32)


def across(picture, hole, slope, known, soft=1.3):
    """The `picture` with its `hole` filled by what is on either side of it at the same height: a lane, a fence and a
    sky change slowly along a row, and fast from one row to the next. `slope` is how far a level line drops a pixel."""
    free = (hole[..., 0] < .02) & known
    share = cv2.GaussianBlur(free.astype(np.float32), (0, 0), soft) + 1e-4
    tone = cv2.GaussianBlur(picture * free[..., None], (0, 0), soft) / share[..., None]
    out = picture.copy()
    for y, x in np.argwhere(hole[..., 0] >= .02):
        ends = []
        for step in (-1, 1):
            for away in range(1, 90):
                u, v = x + step * away, int(round(y + step * away * slope))
                if not (0 <= u < W and 0 <= v < H):
                    break
                if free[v, u]:
                    ends.append((away, tone[v, u]))
                    break
        if ends:
            out[y, x] = ends[0][1] if len(ends) == 1 else (ends[0][1] * ends[1][0] + ends[1][1] * ends[0][0]) / (ends[0][0] + ends[1][0])
    return np.where(hole > .02, cv2.GaussianBlur(out, (0, 0), 1.2), picture)


def carried(picture, hole, soft=.7):
    """The `picture` with its `hole` filled by the nearest pixel outside it: enough for the two or three that a small
    movement uncovers along an outline."""
    gap = (hole[..., 0] > .02).astype(np.uint8)
    _, label = cv2.distanceTransformWithLabels(gap, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    place = np.zeros((label.max() + 1, 2), np.int64)
    ys, xs = np.nonzero(gap == 0)
    place[label[ys, xs]] = np.stack([ys, xs], 1)
    near = place[label]
    out = picture[near[..., 0], near[..., 1]]
    return np.where(hole > .02, cv2.GaussianBlur(out, (0, 0), soft), picture)


def rim(cover, out, into):
    """The band along an outline, `out` pixels outside it and `into` it: all that a small movement uncovers."""
    return spread(cover, out) * (1 - (cv2.distanceTransform((cover[..., 0] > .5).astype(np.uint8), cv2.DIST_L2, 5) > into)[..., None])


def drawing(picture, spots, box, block, seed, fine=2.2):
    """The strokes of a painting without its light, sewn from `spots` of it to fill a `box`."""
    x0, y0, x1, y1 = box
    out = np.zeros_like(picture)
    out[y0:y1, x0:x1] = sewn(picture - cv2.GaussianBlur(picture, (0, 0), fine) + 128, spots, y1 - y0, x1 - x0, block=block, lap=max(3, block // 2), seed=seed, tries=260) - 128
    return out


def lifted(picture, behind, cover):
    """The paint of a piece that covers this much of each pixel: laid over what was `behind` it, it is the `picture` again."""
    return (behind + (picture - behind) / np.maximum(cover, .02)).clip(0, 255).astype(np.float32)


def darker(picture, behind, ink, where):
    """How much of the `ink` lies over what is `behind`: a shadow, or the line that a figure is drawn round with."""
    deep = ((behind - picture) / np.maximum(behind - ink, 6)).mean(2, keepdims=True)
    return (deep.clip(0, 1) * where).astype(np.float32)


def breath_of(picture, behind, where):
    """The least that must lie over what is `behind` for the `picture` to come back `where` no piece is: a veil of the
    painting's own grain, a few hundredths thick, that the game lets go as soon as the pieces move."""
    asked = np.where(picture > behind, (picture - behind) / (256 - behind), (behind - picture) / (behind + 1)).max(2, keepdims=True)
    return ((asked * 1.5).clip(0, 1) * where).astype(np.float32)


def tinted(picture, glass):
    """The one colour a screen has for each tone: what is mixed or guessed on its glass is put back into it. The cover
    of the paint does not matter."""
    tone = picture.mean(2)
    weight = cv2.GaussianBlur(np.histogram(tone[glass], 256, (0, 256))[0].astype(np.float32)[None], (0, 0), 5) + 1e-3
    scale = np.dstack([cv2.GaussianBlur(np.histogram(tone[glass], 256, (0, 256), weights=channel[glass])[0].astype(np.float32)[None], (0, 0), 5) / weight for channel in np.moveaxis(picture, -1, 0)])[0]
    return lambda paint, cover=None: scale[np.round(paint.mean(2)).clip(0, 255).astype(int)].astype(np.float32)


def inner(paint, cover):
    """The paint of a soft edge: its own, but for the last thin part of it, which takes the colour of the piece beside it."""
    return over(bled(paint, cover, 3), paint, ((cover - .25) / .3).clip(0, 1))


def twice(picture, most):
    """A `picture` at twice its size, for what is drawn larger as it comes nearer: its lines stay as clean as those round
    it. Seen at its own size again, it has not changed."""
    grown = lambda small: cv2.resize(small, (2 * W, 2 * H), interpolation=cv2.INTER_CUBIC).reshape(2 * H, 2 * W, -1)
    shrunk = lambda large_: cv2.resize(large_, (W, H), interpolation=cv2.INTER_AREA).reshape(H, W, -1)
    out = grown(picture)
    for _ in range(2):
        out = (out + grown(picture - shrunk(out))).clip(0, most)
    return out


class Layers:
    """Pieces taken off a picture in the order they are laid back: each makes the picture whole over those before it."""

    def __init__(self, sheet, who, picture, behind, edge=bled):
        """`edge` gives the paint of a soft edge, where the picture is a mixture, from the paint and the cover of a piece."""
        self.sheet, self.who, self.picture, self.now, self.edge = sheet, who, picture, behind, edge

    def lay(self, name, cover, hidden=None, unseen=None, fades=1., nears=False):
        """`hidden` is the paint of what the picture does not show of this piece, `unseen` where that is. It is gone
        where it `fades`, into the same paint under it. One that `nears` is kept at twice its size."""
        paint = lifted(self.picture, self.now, cover)
        paint = over(self.edge(paint, cover), paint, ((cover - .8) / .2).clip(0, 1))
        if hidden is not None:
            paint, cover = over(paint, hidden, unseen), np.maximum(cover, unseen)
        cover = cover * fades
        if nears:
            self.sheet.add(f"{self.who}.{name}", twice(paint, 255), twice(cover, 1), 0, 0, fine=2)
        else:
            self.sheet.add(f"{self.who}.{name}", paint, cover, 0, 0)
        self.now = over(self.now, paint, cover)

    def veil(self, name, where):
        """What is left between the pieces and the picture."""
        cover = breath_of(self.picture, self.now, where)
        self.sheet.add(f"{self.who}.{name}", lifted(self.picture, self.now, cover), cover, 0, 0)


# ---------------------------------------------------------------- the big screen

TUBE = [(664.6, 257.4), (667.4, 255.6), (700, 261.6), (740, 269.4), (780, 277), (805.4, 281.8), (808, 285), (805.4, 322), (801.8, 388), (799.4, 395.6), (794, 396.8), (775, 394.2),
        (750, 390.6), (720, 385.4), (690, 379), (661, 371.4), (657.6, 367.6), (659.6, 330)]
WALKERS = {
    "left": dict(hem=324.4, crotch=740.4, legs=(735.4, 745.8), outline=[
        (741, 304.4), (743.4, 304.4), (744.6, 306), (744.4, 308.2), (743.4, 309.8), (746, 311), (747.2, 313), (748, 316), (748.6, 319), (749, 323), (749, 326.6), (747.6, 327.4),
        (746.4, 326.4), (746.2, 322.6), (745.6, 319), (745, 322), (745.2, 328), (745, 334), (744.8, 339), (745.6, 341.4), (744.6, 343.2), (742, 343.6), (741.2, 341.4), (741.4, 337),
        (741.2, 332), (740.4, 327), (739.8, 329), (739.4, 333), (739, 338), (739, 341), (738, 342.8), (735.6, 343.6), (734.6, 342.8), (735.8, 340), (735.8, 335), (736, 329),
        (735.6, 324), (736, 319), (735.6, 321), (735.2, 324), (733.6, 324.8), (732.4, 323.4), (732.9, 320), (734.4, 316.4), (735.8, 313.4), (737.4, 311), (740.6, 309.8), (740.4, 307.6),
        (740, 305.8)], shade=[(724, 336), (740, 337.5), (748, 340), (748, 345.5), (733, 345.5), (724, 343)]),
    "middle": dict(hem=321, crotch=759.6, legs=(755.2, 763.2), outline=[
        (759.4, 304.4), (761.4, 304.6), (762.4, 306), (762.2, 308), (761.6, 309.6), (764, 311), (765, 313.4), (765.4, 316.4), (764, 317), (762.8, 318), (762.8, 321), (762.6, 327),
        (762.6, 332), (762.8, 337), (762, 338.8), (760, 338.6), (759.8, 334), (759.4, 328), (758.8, 331), (758, 336), (758, 338.4), (755.4, 338.8), (755, 336), (755.6, 330), (755.6, 324),
        (756, 319), (755.4, 320), (754.8, 322.4), (753.2, 322.6), (752.6, 321), (753.6, 318.4), (754.6, 315), (755.4, 311.6), (757.4, 309.8), (759.4, 309), (758.6, 307), (758.6, 305.4)],
        shade=[(753, 335.8), (764, 336), (765, 341), (753, 341)]),
    "right": dict(hem=327.4, crotch=767.4, legs=(763.1, 772.5), outline=[
        (767.4, 310.2), (769.4, 310.4), (770.4, 312), (770, 314.6), (770.6, 315.6), (772.6, 316.6), (773.8, 319), (774.4, 322.4), (774.8, 326), (775.2, 328.8), (773.8, 329.8),
        (772.6, 328.8), (772.8, 325), (772, 321), (771.4, 324), (771.6, 329), (771.4, 335), (771.6, 341), (772.4, 344.4), (771.8, 346), (769.8, 346), (769, 342), (768.8, 336), (768.4, 331),
        (767.4, 329), (766.4, 332), (765.8, 337), (765.6, 342), (765, 345.6), (762.6, 346), (762, 344.6), (763.4, 341), (763.4, 335), (763.8, 329), (764, 324), (763.4, 326.4),
        (762.4, 327.4), (760.8, 327), (760.8, 325), (762.6, 321.6), (763.4, 318.4), (764.6, 316), (766.6, 315.4), (766.6, 313.2), (766.2, 311.6)],
        shade=[(760, 341), (777, 341), (777, 348), (760, 348)]),
}
NECKS = {"left": 309.6, "middle": 309, "right": 315.4}
# Between the first two the lane shows as it is.
CLEAR = [(749.6, 322), (752.6, 322), (752, 335), (749.6, 337)]
STANDING = [(751.4, 346.6), (754.6, 346.8), (757, 348.6), (758.2, 351.4), (757.8, 354.6), (756.4, 357.4), (756.4, 358.6), (760, 361), (763, 363.6), (764.4, 368), (765.6, 374), (766.4, 381),
            (766.2, 387.6), (765, 391), (762.6, 390.6), (762, 386), (761, 380), (760, 384), (759.4, 390), (759.2, 395), (741.6, 392.4), (742, 386), (742.2, 379), (741, 383), (740, 388),
            (737.2, 388.4), (735, 386), (735, 381), (737.2, 375), (738.8, 368), (740.4, 362.6), (744.6, 360), (748.2, 358), (748, 356), (747, 353), (747.2, 349.8), (749, 347.4)]
# Below the hair, where the collar shuts round his neck.
NAPE = 358.4


def rows():
    return np.arange(H, dtype=np.float32)[:, None, None]


def columns():
    return np.arange(W, dtype=np.float32)[None, :, None]


def above(height, soft=1.):
    return ((height - rows()) / soft + .5).clip(0, 1)


# What the one in front of him hides of the walker in the middle: his arm on that side is the other one, seen in a mirror.
MIRROR = 759.6
ARM = [(756.6, 310.6), (754.6, 312.4), (754.2, 315), (753.2, 318.4), (752.2, 321), (752.8, 323), (755, 323), (755.8, 320.4), (756.6, 318)]


def moved_by(picture, dx):
    out = cv2.warpAffine(picture, np.float32([[1, 0, dx], [0, 1, 0]]), picture.shape[1::-1], flags=cv2.INTER_LINEAR)
    return out if out.ndim == 3 else out[..., None]


def moved_down(picture, dy):
    out = cv2.warpAffine(picture, np.float32([[1, 0, 0], [0, 1, dy]]), picture.shape[1::-1], flags=cv2.INTER_LINEAR)
    return out if out.ndim == 3 else out[..., None]


def mirrored(picture, axis):
    matrix = np.float32([[-1, 0, 2 * axis - 1], [0, 1, 0]])
    out = cv2.warpAffine(picture, matrix, (W, H), flags=cv2.INTER_LINEAR)
    return out if out.ndim == 3 else out[..., None]


# The one who stands there, as he looks round to the camera: his face, his ear, and what is dark in it, on the painting.
# He is ten pixels wide: this is painted four times as large, then made as soft as the rest of him.
LARGE = 4
CORNER = 740, 342
TURNS = (
    dict(slides=-.3, face=[(748.2, 350.2), (749.4, 350.4), (749.7, 352.4), (749.9, 355), (749.9, 357.2), (748.9, 357.6), (747.9, 356.4), (747.3, 354.4), (747.3, 352)], ear=(751.2, 353.8), dark=[]),
    dict(slides=-.4, face=[(748.4, 349.4), (750.2, 349.6), (751, 351), (751.2, 353), (751.4, 355), (751, 357.2), (750, 358.2), (748.2, 357.9), (747.3, 357), (747.2, 355.9), (746.9, 355.1), (746.3, 354.3), (746.7, 352.9), (746.7, 351.2), (747.3, 350)],
         ear=(752.9, 353.8), dark=[((748, 352.5), .95, .6), ((747.7, 355.9), .7, .25)]),
    dict(slides=.1, face=[(748.2, 350.5), (749.4, 350.9), (751.2, 350.3), (752.7, 350.9), (753.4, 352.6), (753.2, 354.8), (752.4, 356.8), (751.1, 358.3), (749.7, 358.4), (748.4, 357.4), (747.6, 355.6), (747.2, 353.4), (747.4, 351.6)],
         ear=(755, 353.8), dark=[((749, 352.9), 1.05, .75), ((751.8, 352.9), 1.1, .78), ((750.3, 356.5), .95, .34), ((752.9, 355.4), .5, 1.5)]),
)


def large(points):
    return [((x - CORNER[0]) * LARGE, (y - CORNER[1]) * LARGE) for x, y in points]


def looking_round(head, cover, tint, sheet, who):
    """Three pictures of his head on its way round: the painted hair, and on it a face as pale as those of the lane."""
    wide, high = 24, 20
    size = high * LARGE, wide * LARGE
    grown = lambda picture, slides: moved_by(cv2.resize(picture[CORNER[1]:CORNER[1] + high, CORNER[0]:CORNER[0] + wide], size[::-1], interpolation=cv2.INTER_CUBIC), slides * LARGE)
    round_spot = lambda centre, rx, ry, soft: area(size, large([(centre[0] + rx * np.cos(a), centre[1] + ry * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 24, endpoint=False)]), soft * LARGE)
    down = np.linspace(0, 1, size[0], dtype=np.float32)[:, None, None]
    for nth, turn in enumerate(TURNS, 1):
        hair, held = grown(bled(head, cover), turn["slides"]), grown(cover, turn["slides"]).clip(0, 1)
        face = area(size, large(turn["face"]), .22 * LARGE)
        # His skin takes the light of the camera: most on the brow, least under the cheek that is turned away.
        away = np.linspace(1.16, .5, size[1], dtype=np.float32)[None, :, None]
        paint = over(hair, NIGHT * 1.5, area(size, large([(x + (x - 750.4) * .16, y + (y - 353.8) * .1) for x, y in turn["face"]]), .3 * LARGE) * .7)
        paint = over(paint, np.float32((222, 221, 178)) * (away * (1.3 - .62 * down)).clip(.35, 1.14), face)
        paint = over(paint, (132, 134, 96), round_spot(turn["ear"], .6, 1.1, .25) * .65)
        for centre, rx, ry in turn["dark"]:
            paint = over(paint, NIGHT * 1.6, round_spot(centre, rx, ry, .22) * .85)
        whole = np.maximum(held, face)
        soft = lambda picture: blurred(picture, .34 * LARGE)
        whole, paint = soft(whole), soft(paint)
        half = lambda picture: cv2.resize(picture, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
        sheet.add(f"{who}.manTurn{nth}", tint(half(paint)), half(whole)[..., None], *CORNER, fine=LARGE // 2)


def tube(picture, sheet, who):
    """The lane with nobody in it, the three who come down it, and the one who stands there with his back to us."""
    glass = area(SHAPE, TUBE, .4)
    bodies = {name: area(SHAPE, walker["outline"], .3) for name, walker in WALKERS.items()}
    man = area(SHAPE, STANDING, .35) * glass
    shades = {name: solid(area(SHAPE, walker["shade"], .5)) for name, walker in WALKERS.items()}
    hole = np.maximum.reduce([spread(solid(np.maximum.reduce([*bodies.values(), man])), 2.5), *shades.values()]) * (area(SHAPE, CLEAR, 0) < .5) * (glass > .9)
    lane = across(picture, hole, .2, glass[..., 0] > .9)
    strokes = drawing(picture, [(690, 352, 732, 384), (704, 343, 730, 358), (770, 352, 786, 386)], (700, 292, 800, 396), 9, 5)
    lane = (lane + strokes * .75 * ((lane.mean(2, keepdims=True) - 48) / 90).clip(0, 1.1)).clip(0, 255)
    soft = np.maximum(blurred(hole, .7), hole).clip(0, 1) * glass
    sheet.add(f"{who}.lane", lane, soft, 0, 0)

    tint = tinted(picture, glass[..., 0] > .9)
    layers = Layers(sheet, who, picture, over(picture, lane, soft), tint)
    everybody = np.maximum.reduce([*bodies.values(), man])
    for name, walker in WALKERS.items():
        layers.lay(f"{name}Shade", darker(picture, lane, NIGHT, area(SHAPE, walker["shade"], 1) * (1 - everybody)))

    bare = layers.now
    for name in ("middle", "left", "right"):
        walker, neck = WALKERS[name], NECKS[name]
        others = spread(solid(np.maximum.reduce([body for other, body in bodies.items() if other != name])), 1)
        # The ink he is drawn round with goes with him.
        line = darker(picture, bare, NIGHT, blurred(spread(solid(bodies[name]), 1.2), .5) * (1 - others))
        mine = np.maximum(bodies[name], line)
        hidden = unseen = None
        if name == "middle":
            seen = mine * (1 - spread(solid(bodies["right"]), 1))
            arm = mirrored(area(SHAPE, ARM, .3), MIRROR)
            known = blurred(picture * solid(seen), 1.1) / np.maximum(blurred(solid(seen), 1.1), .02)
            hidden = tint(over(known, mirrored(picture, MIRROR), arm))
            unseen = np.maximum(bodies[name], arm) * (1 - seen)
            mine = seen
        part = lambda where: dict(hidden=hidden, unseen=unseen * where) if name == "middle" else {}
        # The hands hang lower than the jacket, and go with it.
        between = (columns() + .5 - walker["legs"][0]).clip(0, 1) * (walker["legs"][1] + .5 - columns()).clip(0, 1)
        between = np.maximum(between, 1 - above(walker["hem"] + 7))
        for side, here in (("Left", (walker["crotch"] + .7 - columns()).clip(0, 1)), ("Right", (columns() + 1.7 - walker["crotch"]).clip(0, 1))):
            legs = (1 - above(walker["hem"] - 2)) * here * between
            layers.lay(name + side, mine * legs, nears=True, **part(legs))
        trunk = np.maximum(above(walker["hem"]), 1 - between) * (1 - above(neck - 1.2))
        layers.lay(name, mine * trunk, nears=True, **part(trunk))
        layers.lay(f"{name}Head", mine * above(neck), nears=True)

    line = darker(picture, bare, NIGHT, blurred(spread(solid(man), 1.2), .5) * glass)
    mine = np.maximum(man, line)
    layers.lay("man", mine * (1 - above(NAPE - 1.5)))
    layers.lay("manHead", mine * above(NAPE))
    looking_round(picture, mine * above(NAPE), tint, sheet, who)
    layers.veil("laneVeil", (soft > .004).astype(np.float32))


# ---------------------------------------------------------------- outside, behind the boards

# The night between the boards, inside the ink they are drawn with: the two panes on the right, then the two on the left.
PANES = {
    "right": [(303.6, 237.4), (320, 230.9), (340, 222.9), (360, 216), (375, 211.8), (385.4, 209.9), (385.4, 245.8), (377, 248.6), (360, 253.9), (340, 259.8), (320, 265.2), (303.6, 269.4)],
    "lowerRight": [(303.6, 321.6), (320, 315.9), (340, 309.1), (360, 302.3), (374, 297.9), (373.4, 305.4), (357, 311.4), (340, 318.2), (330, 321.6), (320, 326), (310, 329.8), (303.6, 332.8)],
    "left": [(217.8, 277), (230, 272), (240, 267.8), (250, 264), (260, 260.4), (270, 256.8), (278.4, 254.2), (278.4, 276), (270, 279.2), (260, 282.2), (250, 285.4), (240, 288.8), (230, 291.6), (220, 294.6), (217.8, 295.2)],
    "lowerLeft": [(231.6, 346.4), (240, 343.4), (250, 340), (260, 336.8), (270, 333.4), (277.4, 331), (277.4, 338.6), (270, 341.6), (260, 345.6), (250, 349.6), (240, 353.4), (231.6, 356.6)],
}
PROWLER = [(338, 232.4), (338.6, 230), (340.4, 228), (343, 227.4), (346, 228), (348.4, 229.8), (349.4, 232.4), (349.7, 236), (349.2, 239.4), (348.2, 242), (347.8, 243.8), (348.5, 246.6), (349.1, 250.6),
           (350, 254.4), (350.6, 257.4), (346.6, 258.6), (346, 257.4), (344.2, 254.4), (342.6, 256.4), (341.4, 259.8), (336, 261.6), (328, 264), (321, 266), (320.4, 263), (321.4, 257.6), (322.8, 253),
           (323.4, 250.4), (322, 251.6), (319.4, 255.6), (316.8, 260.2), (315, 265), (314.4, 267.8), (310.2, 269), (310.2, 264.6), (311.2, 259.6), (312.8, 255.4), (315.4, 251.2), (318, 247.8),
           (321, 243.8), (323.4, 240.6), (325.4, 238.6), (328.6, 237.2), (332.4, 236.2), (335.4, 234.8), (337.4, 234.6)]
PROWLER_HEAD = [(338, 232.4), (338.6, 230), (340.4, 228), (343, 227.4), (346, 228), (348.4, 229.8), (349.4, 232.4), (349.7, 236), (349.2, 239.4), (348, 242.4), (346, 245.4), (342.6, 246), (339.4, 244), (337.6, 240.6), (337, 236.6)]
# What the board under him hides: his hand, the rest of his coat, his other sleeve.
PROWLER_BELOW = [[(310.2, 266), (309.4, 272), (310, 277), (313.4, 277.4), (314.6, 272), (315, 265)], [(320.4, 262), (319.6, 280), (343, 276), (341.6, 258)], [(346.2, 256), (347, 272), (351.6, 271), (350.4, 255)]]
# His legs, longer than the gap that shows them.
PROWLER_LEGS = {"prowlerLegLeft": [(318.8, 300), (323.8, 300), (322, 313), (321.6, 322), (320.8, 330), (319, 343), (311.4, 343), (313.4, 330), (316.4, 321), (317.6, 313)],
                "prowlerLegRight": [(334.4, 295), (341.2, 295), (341.4, 308), (341.2, 319), (342.4, 334), (336.8, 334), (336.8, 319), (335.4, 308)]}


def pushed_out(outline, by):
    """An outline moved outwards on all sides: what passes behind a gap reaches the ink of the boards, not the last of the sky."""
    points = np.array(outline, np.float64)
    along = np.roll(points, -1, 0) - np.roll(points, 1, 0)
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    away = np.stack([along[:, 1], -along[:, 0]], 1)
    turns = np.sum(points[:, 0] * np.roll(points[:, 1], -1) - np.roll(points[:, 0], -1) * points[:, 1])
    return np.round(points + away * by * np.sign(turns), 1).tolist()


def window(picture, sheet, who):
    """The one outside, taken out of the evening behind the boards: whole, because he is seen through other gaps than his own."""
    pane, lower = (area(SHAPE, PANES[name], .3) for name in ("right", "lowerRight"))
    body, head = area(SHAPE, PROWLER, .35), area(SHAPE, PROWLER_HEAD, .35)
    hole = spread(solid(body), 1.6) * (pane > .9)
    evening = across(picture, hole, -.27, pane[..., 0] > .9, 1.5)
    soft = np.maximum(blurred(hole, .6), hole).clip(0, 1) * pane
    sheet.add(f"{who}.evening", evening, soft, 0, 0)
    layers = Layers(sheet, who, picture, over(picture, evening, soft))
    nearest_of = lambda where: carried(picture, 1 - solid(where), .5)
    coat = body * (1 - spread(solid(head), 1))
    below = np.maximum.reduce([area(SHAPE, outline, .4) for outline in PROWLER_BELOW]) * (1 - pane)
    collar = head * body * (1 - above(238, 4))
    # Well above the ink of the board, which is not his.
    cloth = coat * moved_down(pane, -3)
    hidden = over(nearest_of(cloth), nearest_of(cloth * (1 - above(243, 1))), collar)
    layers.lay("prowler", body * (1 - head) * pane, hidden, np.maximum(below, collar))
    layers.lay("prowlerHead", head)
    layers.veil("eveningVeil", (soft > .004).astype(np.float32))

    zones = {name: area(SHAPE, outline, .5) for name, outline in PROWLER_LEGS.items()}
    hole = spread(solid(np.maximum.reduce(list(zones.values()))), 1) * (lower > .9)
    ditch = across(picture, hole, -.34, lower[..., 0] > .9, 1.3)
    soft = np.maximum(blurred(hole, .6), hole).clip(0, 1) * lower
    sheet.add(f"{who}.ditch", ditch, soft, 0, 0)
    layers = Layers(sheet, who, picture, over(picture, ditch, soft))
    for name, zone in zones.items():
        layers.lay(name, zone * 0, np.float32((56, 38, 25)), zone * .8)
    layers.veil("ditchVeil", (soft > .004).astype(np.float32))


# ---------------------------------------------------------------- Hugo

# His head and his neck, a pixel outside the last of his hair; how far his neck goes down behind the collar; and what of
# the head is solid, the wall showing between the strands everywhere else.
HEAD = [(545, 342), (541, 334), (537.4, 327.6), (537.6, 323.4), (533, 319.4), (531.6, 313), (531.8, 305.4), (534.6, 302.4), (530.4, 299.4), (528.8, 294), (532, 291.4), (536.6, 293.8), (538.4, 292.6),
        (536.6, 289.6), (536, 284), (539.6, 279.4), (541.2, 277.8), (540, 273), (541.2, 268), (546, 267), (548.6, 271), (553, 270), (557.4, 269.6), (555.6, 265.6), (557.8, 260), (563, 256), (570, 253),
        (576, 251.8), (581.6, 253.6), (586, 250.8), (591, 248), (597, 247.6), (602.6, 249.8), (606, 251.4), (607.6, 250.6), (606, 247), (610, 244.8), (615.6, 246.8), (618.8, 251.6), (620, 253.6),
        (624, 251.6), (626, 251.6), (624, 248.6), (627, 245.8), (631.8, 247.6), (635, 252.6), (636, 257.4), (637, 259.6), (639, 256.4), (643, 256), (645.4, 260.6), (646.6, 264), (649, 260.6), (653, 262),
        (655, 268), (656.8, 274), (656.4, 277), (659.4, 277.6), (659.2, 281.8), (656.4, 284.6), (657.4, 289), (656.8, 295), (653.4, 300.8), (650.8, 300.6), (650.4, 303.6), (645, 303.4), (643.6, 302.6),
        (644.6, 304.4), (647.4, 306.4), (648, 310), (645.6, 314), (642.4, 316.6), (643.4, 322), (646, 328), (647.8, 332), (646.4, 336.4), (641, 338.2), (639.4, 341.4), (637, 344.6), (634.6, 348.4),
        (635.4, 351.6), (633.4, 355.8), (635.2, 360), (633.8, 364.8), (629.6, 368.6), (624, 369.8), (618, 369.2), (612, 367.4), (606, 366.4), (601, 370), (598, 373)]
NECK = {"two": [(598, 376), (592, 370), (580, 358), (566, 346), (552, 340)], "one": [(596, 378), (590, 378), (584, 370), (574, 358), (560, 348)]}
SKULL = [(596, 258), (612, 258), (628, 259), (638, 266), (642.4, 284), (641, 300), (644.4, 309), (640, 316), (643, 326), (645.6, 332), (641, 336.4), (637.4, 341), (633.6, 347), (633.6, 352), (631, 356),
         (633, 361), (630, 366), (622, 368), (612, 366), (604, 364), (598, 371), (588, 368), (572, 350), (560, 342), (552, 334), (546, 322), (547, 308), (549, 292), (556, 280), (566, 272), (584, 262)]
# Where a lock of hair crosses the edge of the screen's case, as dark as it is.
LOCK = [(640, 266.8), (650, 266.8), (652, 290), (643, 292)]
# His hair where the light of the lamp is on it: what is darker than this is all his.
HAIR = np.array((58, 48, 56), np.float32)
BLACK = np.array((18, 15, 20), np.float32)
CUFF = [(602, 472.2), (607, 474.2), (612, 473.4), (615, 472.4), (620, 474.8), (626, 473.8), (633, 472.6), (638.4, 474.8), (643.4, 481), (647, 489), (648, 497), (647.8, 506), (646.4, 514), (642, 519.4),
        (634, 522.4), (628.4, 523.6)]
SEAT = [(570, 537.4), (566, 544), (568.6, 560), (566.6, 590), (563, 600), (483, 600), (483.4, 580), (483, 540), (482.4, 521), (480.4, 509), (475.6, 499), (467.6, 491.6), (456, 487.6), (440, 483)]
JACKET = {
    "two": [(516, 341.6), (518.4, 338.4), (525, 335.4), (530, 330.6), (535, 328), (541, 328.8), (549, 331.4), (558, 334.6), (566, 338.8), (573, 343.4), (580, 350), (586, 357), (592, 364), (598, 371),
            (604, 378.4), (609, 385), (614.4, 390.6), (618.6, 396), (617, 400.4), (612.6, 401), (612.8, 405), (612.4, 410), (610.8, 415), (609.8, 421), (608.8, 429), (606.4, 437), (603.4, 444.4), (601, 450),
            (601.6, 456), (601.4, 463), (599.6, 469), (598.4, 472.6), *CUFF, (622, 531), (612, 536.4), (600, 539.4), (594, 538.4), (588, 536), *SEAT, (425, 478), (411.6, 473.6), (410, 472.4), (416, 458),
            (420.2, 449), (417.4, 443.6), (417, 436), (418.6, 424), (421.2, 414), (427, 406.4), (436.4, 400.2), (442.4, 395.4), (448.6, 385.6), (455, 375.4), (462.8, 364.4), (471, 356), (480.4, 350.6),
            (492, 346.6), (503, 343.6), (511, 341.2)],
    "one": [(514.6, 342.6), (516.6, 338.8), (521, 337), (526, 333), (530.6, 329.4), (536, 329.2), (543, 331.4), (553, 335.4), (563, 341), (572, 347.6), (579, 354.6), (585.4, 362.4), (590, 370.4),
            (593, 378.6), (594, 388), (593.4, 397), (592.6, 400), (594, 410), (595, 420), (595.2, 432), (594.2, 445), (593.8, 458), (594.8, 470), (594.4, 472.8), *CUFF, (620, 531), (612, 535.8),
            (600, 538.4), (592, 535.6), *SEAT, (439.6, 482.6), (444.6, 465), (449.6, 447.4), (454.6, 429.4), (460.6, 412.4), (467.6, 398), (475.6, 385), (485.8, 372), (496, 360.8), (507, 351), (513.6, 346.6)],
}
# The part of the room he moves in: all of it above the back of his chair, which is in front of him and never moves.
IN_HIS_CHAIR = [(380, 200), (760, 200), (760, 640), (483.4, 640), (483.2, 540), (482.6, 521), (480.6, 509), (475.8, 499), (467.8, 491.4), (456.2, 487), (440, 482.4), (425, 477.6), (411.6, 473), (380, 462)]
# He bends at this height: below it he sits still, and the jacket is the painted one.
WAIST = 540
# The finger that taps, rooted at its first joint: on the mouse, or beside the red button for the hand he has left. It is
# lifted off what is below it: what is `over` it says nothing of what it hides.
FINGER = {
    "two": dict(root=661, along=5, outline=[(658, 412), (666.2, 411.6), (669.2, 414), (673.8, 418), (676.6, 422), (679.5, 426.3), (679, 428.4), (676.6, 429.2), (673.4, 428), (671, 425.2), (669.4, 421.6), (666.4, 420.4), (664, 418.2), (658, 417.8)],
                over=[(650, 400), (696, 400), (696, 436), (677, 436), (675.4, 430), (668, 420), (650, 414)]),
    "one": dict(root=690, along=6, outline=[(687, 465.8), (693.4, 465.2), (700, 463.2), (703.6, 462.7), (707.6, 465), (711.8, 469), (714.5, 472.4), (714, 475), (711.2, 475.7), (708.4, 474.4), (705, 472), (702.6, 471), (699, 472), (695, 473.2), (687, 474.6)],
                over=[(680, 450), (724, 450), (724, 474), (714, 474), (704, 468), (680, 470)]),
}
LID = [(633.4, 318), (635.4, 316.4), (638, 315.8), (639.5, 316.8), (639.4, 320.4), (638.2, 322.4), (636.4, 323), (634.6, 321.6)]
# What the big screen lights: his face, the edge of his collar and of his sleeve, his hands, and the desk before it.
LIT = {"head": [(620, 278), (660, 260), (660, 372), (606, 372), (612, 340)], "jacket": [(570, 340), (622, 380), (622, 470), (580, 476), (586, 440), (600, 400)],
       "desk": [(594, 470), (650, 470), (652, 402), (690, 402), (724, 430), (724, 452), (694, 452), (660, 500), (690, 498), (692, 524), (640, 524), (600, 500)]}


def plumb(picture, hole, lean, known):
    """The `picture` with its `hole` filled by what is above and below it: the edge of a case goes on behind a head.
    `lean` is how far that edge goes to the right for each pixel down."""
    free = (hole[..., 0] < .02) & known
    out = picture.copy()
    for y, x in np.argwhere((hole[..., 0] >= .02) & known):
        ends = []
        for step in (-1, 1):
            for away in range(1, 120):
                v, u = y + step * away, x + step * away * lean
                left = int(np.floor(u))
                if not (0 <= left < W - 1 and 0 <= v < H):
                    break
                if free[v, left]:
                    ends.append((away, picture[v, left] * (1 - u + left) + picture[v, left + 1] * (u - left)))
                    break
        if ends:
            out[y, x] = ends[0][1] if len(ends) == 1 else (ends[0][1] * ends[1][0] + ends[1][1] * ends[0][0]) / (ends[0][0] + ends[1][0])
    return np.where(hole > .02, cv2.GaussianBlur(out, (0, 0), .5), picture)


def behind_him(picture, hole):
    """The wall in the light of the lamp, which is smooth; the edge of the screen's case, straight; and the nearest pixel
    for the rest, where he never goes far."""
    case = 647.6 - (rows() - 240) * .0786
    # The wall goes down to the desk between his chin and the screen, and to his shoulders behind him.
    wall = ((case - 3 - columns()) / 2 + .5).clip(0, 1) * np.where(columns() > 630, above(371, 4), above(346, 10))
    left, top, right, bottom = box = 470, 215, 690, 400
    _, light = run_in(picture, hole, box, wall[..., 0] > .99, soft=1.5, reaches=(2, 4, 8, 16, 32, 64))
    lit = picture.copy()
    lit[top:bottom, left:right] = light
    out = over(carried(picture, hole), lit, wall * hole)
    beside = np.broadcast_to((columns() > case - 8) & (rows() > 225) & (rows() < 420), (H, W, 1))[..., 0]
    return over(out, plumb(picture, hole, -.0786, beside), ((columns() - case + 4) / 1.5 + .5).clip(0, 1) * above(372, 6) * hole)


def inked(picture, behind, shape, reach=1.7):
    """A figure drawn round with a line: whole inside it, and at its edge as much of it as there is ink."""
    inside = blurred((cv2.distanceTransform((shape[..., 0] > .5).astype(np.uint8), cv2.DIST_L2, 5) > reach).astype(np.float32), .4)
    return np.maximum(inside, darker(picture, behind, BLACK, spread(solid(shape), 1)))


def lights(picture, zone):
    """How much of the light on each pixel comes from the screen: the lamp gives everything a colour it has not."""
    cold = ((picture[..., :2].min(2) - picture[..., 2] - 2) / 34).clip(0, 1)[..., None]
    return (blurred(cold, .5) * zone).astype(np.float32)


def shut(picture, sheet, who):
    """His eye shut, painted four times as large: a lid in the light of the screen, and the lashes under it."""
    left, top, wide, high = 628, 310, 16, 18
    size = high * LARGE, wide * LARGE
    at = lambda points: [((x - left) * LARGE, (y - top) * LARGE) for x, y in points]
    lid = area(size, at(LID), .3 * LARGE)
    across_it = np.linspace(0, 1, size[1], dtype=np.float32)[None, :, None]
    paint = np.broadcast_to(np.float32((138, 144, 150)) * (1.16 - .5 * across_it), (*size, 3)).copy()
    lash = at([(633.6, 320.4), (634.8, 322.2), (636.6, 323), (638.8, 322.2)])
    paint = ink(paint, lash, 1.3 * LARGE, (22, 20, 24), .95, .25 * LARGE)
    lid = np.maximum(lid, ink(np.zeros((*size, 3), np.float32), lash, 1.3 * LARGE, (1, 1, 1), .95, .25 * LARGE)[..., :1])
    half = lambda picture: cv2.resize(blurred(picture, .24 * LARGE), None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
    sheet.add(f"{who}.lid", half(paint), half(lid)[..., None], left, top, fine=LARGE // 2)


def watcher(picture, sheet, who):
    """Hugo, above the waist: his head, his jacket over it, the finger that taps, and the light of the screen on them."""
    zone, jacket = area(SHAPE, HEAD + NECK[who], .4), area(SHAPE, JACKET[who], .5)
    cut = solid(jacket)
    room = behind_him(picture, solid(np.maximum(spread(solid(zone), 2), spread(cut, 1.5))))
    free = zone * (1 - cut)
    # The grain of the wall is not hair.
    strands = ((darker(picture, room, HAIR, free) - .1) / .9).clip(0, 1)
    head = np.maximum.reduce([area(SHAPE, SKULL, .6), strands, area(SHAPE, LOCK, .5) * ((134 - picture.mean(2, keepdims=True)) / 14).clip(0, 1)]) * free
    # Against his neck the collar is whole as far as it was drawn.
    body = np.maximum(inked(picture, room, cut), jacket * ((columns() - 546) / 4).clip(0, 1) * above(374, 4))
    # He leans away from his chair: cut a little short of its ink, he never lies over it, and what he leaves there is his
    # own jacket, as it is painted. The wall behind him stops before that.
    off_the_chair = lambda by: 1 - spread(solid(1 - area(SHAPE, IN_HIS_CHAIR, 0)), by)
    # His sleeve is still where his wrist lies on the desk, and so is all of him below the waist.
    moves = (1 - ((columns() - 598) / 34).clip(0, 1) * (1 - above(470, 6))) * above(WAIST + 4, 12) * blurred(off_the_chair(1), .5)

    # He only ever leans to the screen: of his jacket, the back alone uncovers anything.
    behind = rim(cut, 1.8, 7) * (columns() < 540) * above(482, 1)
    behind = np.maximum(behind, rim((head > .05).astype(np.float32), 1.6, 9) * (1 - cut * (columns() > 540)))
    soft = np.maximum(blurred(behind, .6), behind).clip(0, 1)
    sheet.add(f"{who}.room", room, soft * (columns() >= 524), 0, 0)
    sheet.add(f"{who}.roomBehind", room, soft * (columns() < 524) * blurred(off_the_chair(3), .5), 0, 0)

    layers = Layers(sheet, who, picture, over(picture, room, soft), inner)
    layers.lay("head", head, carried(picture, 1 - solid(head * (1 - spread(cut, 1.5))), .6), spread(solid(head), 7) * cut)
    layers.lay("jacket", body, fades=moves)
    shut(picture, sheet, who)

    finger = FINGER[who]
    tip, free = area(SHAPE, finger["outline"], .35), ((columns() + .5 - finger["root"]) / finger["along"]).clip(0, 2)
    under = carried(picture, np.maximum(spread(solid(tip), 1.5), solid(area(SHAPE, finger["over"], 0))), 1.3)
    sheet.add(f"{who}.underFinger", under, (tip * 1.5).clip(0, 1) * (free - 1).clip(0, 1), 0, 0)
    drawn = ink(bled(picture, tip), finger["outline"][1:-1], 1.3, BLACK, .8, .4)
    sheet.add(f"{who}.finger", drawn, tip * free.clip(0, 1), 0, 0)

    for name, over_it in (("head", head), ("jacket", body * moves), ("desk", 1 - np.maximum(solid(head), body * moves))):
        cold = lights(picture, area(SHAPE, LIT[name], 2) * over_it)
        # What is left of a colour without the screen: less of it, and only what the lamp gives.
        bare = picture.mean(2, keepdims=True) * np.float32((.36, .47, .68))
        sheet.add(f"{who}.{name}Dim", bare, cold * .9, 0, 0)
        sheet.add(f"{who}.{name}Lit", np.broadcast_to(np.float32((228, 240, 205)), picture.shape), cold * .62, 0, 0)


# ---------------------------------------------------------------- what hangs in the room, and the light of the recorder

# The leaves that hold by a thread, each with the point it hangs from: the game turns them about it.
LEAVES = {
    "leafLarge": [(199, 202.6), (196, 203.4), (192.8, 206), (190.8, 210), (190.8, 215), (192.2, 219.4), (195, 222.4), (197.6, 220.2), (199, 218.6), (199.8, 222), (200.2, 227), (201.6, 230.4), (203.8, 230),
                  (206.2, 233.4), (207.8, 237), (209.4, 242), (211, 238), (212.6, 232), (213.8, 225), (214, 219.8), (217, 221.6), (216, 216), (214, 211), (212, 206.4), (208.4, 203), (203.6, 201.8)],
    "leafHooked": [(198, 251.6), (202, 250), (206, 249.8), (210, 252.2), (209.8, 255), (211.8, 258.6), (212.8, 262), (213, 268.6), (210.4, 265.4), (208.4, 262.8), (205, 262), (202.4, 259.2), (200.4, 257), (199.6, 260.4), (197.4, 258)],
    "leafLow": [(198.6, 261.2), (201.6, 262.8), (205, 265.4), (205.6, 271), (204.4, 279), (200.8, 276), (197.4, 273.6), (195.4, 269.8), (196, 266)],
    "leafLast": [(177.4, 335.8), (180.4, 338.4), (183.2, 342.6), (184.2, 348.8), (182.8, 352), (182.6, 357), (181.4, 360.4), (180.2, 366.4), (177.4, 367.4), (177, 361), (175.4, 354), (173.8, 348), (173.4, 343), (174.8, 338.6)],
    "leafGreen": [(175.6, 333), (170, 331.8), (165.6, 333.8), (162.4, 337.6), (161.2, 343), (160.8, 352.2), (164.6, 351.8), (167.6, 349), (171, 345.6), (174.6, 341.4), (176.6, 337.6)],
}
# A key and its tag on their ring, without the shadow they throw on the boards.
KEY = [(828.6, 82.6), (832, 84), (837, 87.4), (841.4, 93), (842.8, 99.6), (841.4, 106), (838, 111), (833.6, 114), (832.8, 121), (832, 128), (828.6, 132), (823.4, 133.4), (821.8, 140), (819.8, 147), (818.4, 154), (818, 159),
       (814.6, 163.4), (812, 163), (810, 158.6), (812.4, 152), (813.2, 144), (813.6, 136), (813.4, 131.6), (809.6, 128), (808, 123), (809.4, 115.6), (811.6, 110.4), (815.4, 107), (813.4, 100), (814.2, 93), (817.6, 87), (822.8, 83.2)]
INSIDE_RING = [(827.6, 88.4), (833, 89.4), (837.6, 94), (838.8, 99.6), (837.4, 105), (834, 108.6), (829, 110), (823.4, 109.2), (819.6, 105.4), (818, 99.6), (819.4, 93.4), (823.4, 89.2)]
TAG = [(834, 106.6), (841, 108), (846, 112), (849.4, 118.6), (852, 128), (854.6, 138), (857, 149), (855.8, 155.6), (851, 159.6), (843, 161.8), (837, 161.8), (832.4, 157.6), (830, 150), (828, 141), (826, 133), (824, 120), (829, 110)]
RECORDER = (1068.3, 382.6)


def hung(picture, sheet, who, name, shapes, hidden=None, unseen=None):
    """What hangs by one point: its `shapes` with the ink they are drawn round with, in the order they are laid, and under
    them as much of the wall as they cover. The first may go on behind the others, with its `hidden` paint."""
    whole = np.maximum.reduce(list(shapes.values()))
    wall = carried(picture, spread(solid(whole), 1.6), .5)
    line = darker(picture, wall, BLACK, spread(solid(whole), 1.1))
    gap = (1.5 * np.maximum(whole, line)).clip(0, 1)
    sheet.add(f"{who}.{name}Gap", wall, gap, 0, 0)
    layers = Layers(sheet, who, picture, over(picture, wall, gap), inner)
    left = np.ones_like(whole)
    covers = {}
    for piece, shape in reversed(shapes.items()):
        covers[piece] = np.maximum(shape, line * spread(solid(shape), 1.1)) * left
        left = left * (1 - solid(covers[piece]))
    for piece in shapes:
        layers.lay(piece, covers[piece], hidden, unseen)
        hidden = unseen = None


def trifles(picture, sheet, who):
    for name, outline in LEAVES.items():
        hung(picture, sheet, who, name, {name: area(SHAPE, outline, .4)})
    # The head of the key is in front of the tag: behind it the tag goes on.
    tag, key = area(SHAPE, TAG, .4), area(SHAPE, KEY, .4) * (1 - area(SHAPE, INSIDE_RING, .4))
    seen = tag * (1 - spread(solid(key), 1.6))
    hung(picture, sheet, who, "keys", {"tag": tag, "key": key}, carried(picture, 1 - solid(seen), .6), tag * spread(solid(key), 1.6))

    # The same spot with the lamp out: the dark glass of it, and the metal round it without its red.
    x, y = RECORDER
    away = np.sqrt((columns() + .5 - x) ** 2 + (rows() + .5 - y) ** 2)
    metal = picture.copy()
    metal[..., 2] = np.minimum(picture[..., 2], picture[..., 1] * 1.28 + 8)
    glass = np.float32((26, 24, 62)) * (1.25 - .05 * away) + np.float32((60, 56, 84)) * np.exp(-((columns() - x + 3) ** 2 + (rows() - y + 3.4) ** 2) / 3)
    glass = over(glass, np.float32((14, 12, 30)), ((away - 7.4) / 1.2).clip(0, 1))
    sheet.add(f"{who}.recorderOut", over(metal, glass, (9.4 - away).clip(0, 1)), ((23 - away) / 7).clip(0, 1), 0, 0)


# ---------------------------------------------------------------- what every screen shares

GATE = [(931, 70.6), (934.4, 69.2), (970, 73.6), (1010, 79), (1046, 84.4), (1051, 86.2), (1052.6, 90), (1051, 130), (1048.4, 176), (1046.6, 180.6), (1042, 182.4), (1022, 180.2),
        (1020.8, 179.4), (952.4, 167.8), (940, 166), (931.6, 163), (928.4, 157), (926.8, 118), (928.6, 78)]
ORCHARD = [(919.6, 223.4), (922.6, 220.2), (950, 223.8), (985, 229.4), (1020, 235), (1039, 238.4), (1042.6, 241), (1043, 246), (1041.4, 285), (1039.4, 311.4), (1036.6, 314),
           (1030, 313.9), (1017, 312.4), (949.4, 301.6), (936, 299.2), (923.6, 295.2), (919.6, 289), (918.2, 262)]
GARDEN = [(915.4, 351), (918.4, 347.8), (950, 350.4), (985, 355), (1020, 360.8), (1038, 363.8), (1043, 366.4), (1044.4, 371), (1042.8, 410), (1040.6, 443), (1038.6, 446.4), (1033, 446.8),
          (1016.4, 445), (946.6, 433.2), (932, 430.6), (919.4, 427), (915.4, 421), (914.2, 385)]

# ---------------------------------------------------------------- the three small ones

BOAR = [(965.6, 153.8), (966.4, 151.4), (968.4, 149), (970, 146.4), (970.6, 143.6), (971.4, 141), (972.6, 138.4), (973.2, 136.6), (972, 134), (971.4, 131.4), (972, 130), (973.8, 130), (975.4, 132),
        (976.8, 133.6), (979.6, 132.2), (983.4, 129.6), (988, 127), (992.6, 125.2), (996.4, 124), (1000.4, 123.7), (1003.8, 125.4), (1008, 128), (1011.8, 129.5), (1016, 129.3), (1020.4, 130.6),
        (1024.6, 133.1), (1028.6, 136.7), (1031.6, 140.4), (1033.5, 144), (1034.9, 147.6), (1036.2, 150), (1038.6, 150.2), (1039.6, 151.4), (1037.4, 152.8), (1034.4, 151.8), (1033, 150), (1032.8, 152),
        (1034, 156), (1036.2, 159.6), (1036.6, 163.4), (1035.4, 167), (1031.6, 166.6), (1031.4, 163), (1028.4, 160), (1024, 157.8), (1021.4, 157.4), (1022.4, 161), (1020.6, 163), (1016, 161), (1013.6, 157.6),
        (1013, 154.2), (1008, 154), (1003, 153), (1002.6, 160), (1001, 164), (998.6, 163.6), (998.4, 159), (996.6, 155.6), (993.6, 154.4), (990.4, 156), (987, 160), (984.4, 162), (982.6, 160.4),
        (985.4, 156.4), (988.4, 152.2), (987, 151.2), (983, 153.8), (978, 156), (975, 158.2), (970.6, 158.8), (967.4, 157.4)]
AT_ITS_SNOUT = [(962, 156.4), (967.2, 157.2), (970.6, 158.6), (975, 158), (978.2, 155.8), (983.4, 153.6), (986, 156), (982, 164), (962, 164)]
# Where the two in the orchard are dark against the evening, each with the shadow at his feet, and where their heads are.
STRAYS = {
    "strayLeft": [(966.5, 256), (972.8, 256), (973.4, 262), (974.6, 272.8), (970.8, 273.6), (971, 280), (978, 283), (977, 287), (966, 285.6), (958.4, 284), (959, 271.6), (958.4, 267), (961, 262), (966, 260)],
    "strayRight": [(991.4, 261), (997.8, 261), (1000, 267), (1002.8, 278.8), (1000, 280), (1000.4, 284), (1005, 286), (1004, 290), (984, 289), (985, 285.4), (988.6, 283), (988.8, 279.4), (986, 278.8), (987, 270), (990.4, 266)],
}

HEADS = {"strayLeft": ((969.7, 259.6), 1.8, 2.1), "strayRight": ((994.8, 264.6), 2, 2.3)}


def oval(shape, centre, wide, high, soft):
    return area(shape, [(centre[0] + wide * np.cos(a), centre[1] + high * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 24, endpoint=False)], soft)


def gate(picture, sheet, who):
    """The boar, whose head turns about its neck while its feet stay in the mud."""
    glass = area(SHAPE, GATE, .4)
    boar = area(SHAPE, BOAR, .35)
    planted = ((160 - rows()) / 9).clip(0, 1)
    band = rim(boar, 1.6, 4) * planted
    band = np.maximum(band, spread(area(SHAPE, [(964, 153), (970, 146), (977, 150), (984, 153), (976, 158.6), (968, 159)], 0), 1) * spread(boar, 1.6))
    soft = np.maximum(blurred(band, .6), band).clip(0, 1) * glass
    # As it lifts its head to listen, all the mud under its snout is seen.
    lifts = spread(boar, 1.6) * ((984 - columns()) / 3).clip(0, 1) * glass
    # The shade at its snout is on the mud, and stays there.
    shade = area(SHAPE, AT_ITS_SNOUT, .4) * (1 - boar)
    soft = np.maximum(soft, lifts) * (1 - shade)
    mud = across(picture, spread(solid(boar), 2), .145, glass[..., 0] > .9)
    yard = over(carried(picture, np.maximum(spread(solid(boar), 1.6), band), .6), mud, blurred(lifts, 1))
    sheet.add(f"{who}.yard", yard, soft, 0, 0)
    layers = Layers(sheet, who, picture, over(picture, yard, soft), tinted(picture, glass[..., 0] > .9))
    line = darker(picture, layers.now, NIGHT, blurred(spread(solid(boar), 1.4), .5) * (1 - boar) * (1 - shade))
    whole = np.maximum(boar, line)
    neck = ((columns() + (rows() - 140) * .25 - 983) / 9).clip(0, 1)
    layers.lay("boar", whole * planted * ((columns() - 977) / 4).clip(0, 1))
    layers.lay("boarHead", whole * (1 - neck) * (1 - area(SHAPE, [(981, 164), (984.6, 156), (988, 151.6), (1000, 151), (1000, 166)], .5)))
    layers.veil("yardVeil", (soft > .004).astype(np.float32))


# The wood at the end of the orchard: the height of its foot where it comes out from behind the first trunk, how far it
# drops a pixel, and how high its tallest trees are.
WOOD = dict(at=(941, 270.6), slope=.135, high=10.5)


def wooded(picture, field, hole):
    """The wood goes on behind the two, where no row of the painting can tell its trees: those at one end of it stand
    again at the other, forty-five pixels away."""
    (x0, y0), slope, high = WOOD["at"], WOOD["slope"], WOOD["high"]
    tall = y0 + (columns() - x0) * slope - rows()
    shown = (tall > 0) & (tall < high) & (columns() > x0) & (columns() < 1020) & (hole < .02)
    ink = np.percentile(picture[shown[..., 0]], 14, axis=0).astype(np.float32)
    for left, away in ((955, 45), (983, -45)):
        there = cv2.warpAffine(picture, np.float32([[1, 0, -away], [0, 1, -away * slope]]), (W, H), flags=cv2.INTER_CUBIC)
        here = (columns() > left) & (columns() < left + 22)
        sky = np.median(there[(here & (tall > high) & (tall < high + 1.5))[..., 0]], axis=0).astype(np.float32)
        trees = darker(there, np.broadcast_to(sky, there.shape), ink, (here & (tall > 0) & (tall < high)).astype(np.float32))
        field = over(field, ink, trees * blurred(hole, .6))
    return field


def orchard(picture, sheet, who):
    """The two among the trees: nothing but the dark that they take from the evening behind them."""
    glass = area(SHAPE, ORCHARD, .4)
    zones = {name: area(SHAPE, outline, .6) for name, outline in STRAYS.items()}
    hole = spread(solid(np.maximum.reduce(list(zones.values()))), 1)
    bare = across(picture, hole, .13, glass[..., 0] > .9, 1.6)
    field = wooded(picture, bare, hole)
    soft = np.maximum(blurred(hole, .8), hole).clip(0, 1)
    sheet.add(f"{who}.field", field, soft, 0, 0)
    layers = Layers(sheet, who, picture, over(picture, field, soft), tinted(picture, glass[..., 0] > .9))
    for name, zone in zones.items():
        ink = np.percentile(picture[zone[..., 0] > .5], 4, axis=0).astype(np.float32)
        # Against the field without its wood: a dark tree behind him would be taken for a hole in his coat.
        layers.lay(name, np.maximum(darker(picture, bare, ink, zone), oval(SHAPE, *HEADS[name], .35)))
    layers.veil("fieldVeil", (soft > .004).astype(np.float32))


# Who crosses the garden, seen from the side on his way to the left, in pixels of the painting from the ground under him.
# Two pictures of him walking, and one as he stops and looks: his outline, what the camera lights of it, and his eyes.
STEPS = (
    dict(legs=[[(-1.6, -13), (1.2, -13), (-1, -6.6), (-2.4, 0), (-5, 0), (-3.8, -1.2), (-3.6, -6.6)], [(.2, -13), (3, -13), (3, -6.6), (5.6, -.4), (3.4, .2), (1.2, -5.8)]],
         arm=[(-1.6, -21.6), (.4, -21), (-1.6, -16), (-4.2, -11.6), (-5.6, -11.6), (-3.8, -16.6)]),
    dict(legs=[[(-1.6, -13), (1.6, -13), (1, -6.6), (1.4, 0), (-1.8, 0), (-.8, -1.4), (-1.4, -6.6)], [(.4, -13), (2.8, -13), (1.6, -7), (4.8, -3.6), (3.6, -2.2), (-.6, -6)]],
         arm=[(-1.4, -21.6), (.6, -21), (0, -16), (-1.6, -10.8), (-3, -11), (-2.2, -16.4)]),
    dict(legs=[[(-1.8, -13), (1.2, -13), (.2, -6.6), (.2, 0), (-2.8, 0), (-1.8, -1.4), (-2, -6.6)], [(.2, -13), (2.8, -13), (2.6, -6.6), (3.4, 0), (1, 0), (.6, -6)]],
         arm=[(-1.8, -21.6), (.2, -21), (-1, -16), (-2.2, -10.6), (-3.6, -10.8), (-2.8, -16.4)]),
)
TRUNK = [(-3, -23.4), (-1.2, -24.6), (1.4, -24.4), (3.2, -22.2), (3.8, -18.4), (3.2, -12), (-1.8, -12), (-2.2, -16), (-3, -20)]


# The creases of his coat, and its hem.
FOLDS = ([(2.6, -21), (1.2, -18.6), (1.8, -15.6)], [(3, -17), (1.6, -15), (1, -13)], [(-1.9, -12.4), (.8, -11.9), (3.1, -12.4)])


def passer_by(tint, sheet):
    """He is only ever drawn where he is paler than the garden, so the poles and the trellis stay in front of him."""
    size, left, up, large = (34 * LARGE, 20 * LARGE), 10, 31, LARGE
    at = lambda points: [((x + left) * large, (y + up) * large) for x, y in points]
    dot = lambda x, y, rx, ry: oval(size, ((x + left) * large, (y + up) * large), rx * large, ry * large, .2 * large)
    for nth, step in enumerate(STEPS, 1):
        looks = nth == len(STEPS)
        far, near = (area(size, at(leg), .25 * large) for leg in reversed(step["legs"]))
        trunk, arm = area(size, at(TRUNK), .3 * large), area(size, at(step["arm"]), .25 * large)
        head = dot(-3 if looks else -3.4, -25.3, 1.95 if looks else 1.7, 2.3)
        # His left side is towards the house and its light; what is in front of a part of him throws a shade on it.
        paint = np.full((*size, 3), 74, np.float32)
        for mask, tone in ((far, 70), (near, 92), (trunk, 84), (head, 104), (arm, 96)):
            lit = mask * (1 - np.roll(mask, (round(.9 * large), round(.9 * large)), (0, 1)))
            paint = paint * (1 - .45 * blurred(np.roll(mask, round(.8 * large), 1), .3 * large))
            paint = over(over(paint, np.full(3, tone, np.float32), mask), np.full(3, tone + 46, np.float32), blurred(lit, .15 * large) * mask)
        for fold in FOLDS:
            paint = ink(paint, at(fold), .55 * large, (48, 48, 48), .7, .2 * large)
        whole = np.maximum.reduce([far, near, trunk, head, arm])
        half = lambda picture: cv2.resize(blurred(picture, .26 * large), None, fx=2 / large, fy=2 / large, interpolation=cv2.INTER_AREA)
        paint = tint(half(paint))
        if looks:
            # Eyes give back the light of a camera at night.
            paint = over(paint, PHOSPHOR * 1.16, half(np.maximum(dot(-4, -25.6, .7, .62), dot(-2, -25.6, .7, .62)))[..., None])
        sheet.add(f"passer{nth}", paint, half(whole)[..., None], -left, -up, fine=2)


LINE = 3
# A tile of lines as large as the largest glass, with the slope that the screens have between them: laid straight, it costs
# the game a third less than the same lines made to lean there.
LINES, LINES_SLOPE = (152, 154), .165
# Larger than a screen needs: the game takes another part of it for each picture, and no seam crosses the snow.
SNOW = 100, 130
SHADE = 48


def signal(sheet):
    """Snow, the lines of a tube and the bar that rolls down it, in the light of the screens, and the shade of a lamp that
    burns low, darkest where the lamp is: tiles, laid by the game."""
    rng = np.random.default_rng(11)
    high, wide = SNOW
    # A grain of snow is as long as the beam is slow: wider than it is high. A few tones of it are enough, and weigh less.
    grain = cv2.GaussianBlur(rng.random((high, wide)).astype(np.float32), (0, 0), sigmaX=.9, sigmaY=.35, borderType=cv2.BORDER_REFLECT)
    grain = np.round(((grain - grain.mean()) / grain.std() * .3 + .38).clip(0, 1) * 6) / 6
    sheet.pieces.append(("snow", np.broadcast_to(PHOSPHOR, (high, wide, 3)), grain[..., None], 0, 0))
    down, across_it = np.mgrid[:LINES[0], :LINES[1]].astype(np.float32)
    dark = .5 + .5 * np.cos(2 * np.pi * (down - across_it * LINES_SLOPE) / LINE)
    sheet.pieces.append(("lines", np.broadcast_to(NIGHT * .6, (*LINES, 3)), dark[..., None], 0, 0))
    rows = np.arange(30, dtype=np.float32)
    bar = np.exp(-((rows - 17) / 6.5) ** 2) * (.72 + .28 * np.cos(2 * np.pi * rows / LINE))
    sheet.pieces.append(("bar", np.broadcast_to(PHOSPHOR, (30, 8, 3)), np.tile(bar[:, None], (1, 8))[..., None].astype(np.float32), 0, 0))
    down, across_it = np.mgrid[:SHADE, :SHADE].astype(np.float32) + .5
    away = (np.hypot(across_it - SHADE / 2, down - SHADE / 2) / (SHADE / 2 - .5)).clip(0, 1)
    shade = np.interp(away, (0, .3, .55, .8, 1), (1, .86, .55, .17, 0))[..., None].astype(np.float32)
    sheet.pieces.append(("shade", np.broadcast_to(np.float32((2, 14, 42)), (SHADE, SHADE, 3)), shade, 0, 0))


def main():
    args = sys.argv[1:]
    folder = Path(args[args.index("--look") + 1]) if "--look" in args else None
    sheet = Sheet(1024)
    for who, plate in ROOMS.items():
        picture = read(ROOT / f"public/assets/plates/{plate}.webp")
        tube(picture, sheet, who)
        gate(picture, sheet, who)
        orchard(picture, sheet, who)
        window(picture, sheet, who)
        watcher(picture, sheet, who)
        trifles(picture, sheet, who)
    dark = area(SHAPE, GARDEN, .4)[..., 0] > .9
    passer_by(tinted(read(ROOT / f"public/assets/plates/{ROOMS['two']}.webp"), dark), sheet)
    signal(sheet)
    pixels, alpha, _ = published("watch_room_life", sheet, LAYOUT, "pieces", more={"glass": {"tube": TUBE, "gate": GATE, "orchard": ORCHARD, "garden": GARDEN},
                                                                                         "panes": {name: pushed_out(outline, .7) for name, outline in PANES.items()}})
    if folder:
        look(folder, "sheet", over(np.full_like(pixels, (90, 60, 120)), pixels, alpha))


if __name__ == "__main__":
    main()
