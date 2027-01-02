#!/usr/bin/env python3
"""What moves in the close-ups of Gérard, of the Chief, and of what stands behind the garage's shutter, cut out of their paintings.

    python tools/close-ups.py [mechanic] [mechanic-bill] [chief] [shutter] [--look <dir>]

Three pages show large faces and large hands, each on one flat painting: `src/assets/mechanic-workshop.webp`,
`src/assets/chief-station.webp` and `src/assets/garage-shutter.webp`. Nothing of them is painted again. The bake

- cuts what moves along its own line of ink (a palm, a head, a hook and its chains, a whistle, an arm, fingers) and
  fills what was behind it with what the same painting shows beside it;
- lowers each eyelid by its own skin, its lashes carried down with it, slides the irises in their eyes, and pushes a
  brow, a cheek or a moustache as a muscle would;
- drops Gérard's jaw under his moustache by as much as each sound of his line asks for.

`src/assets/mechanic-alive.webp` (his palm), `mechanic-bill-alive.webp` (his jaw and his pencil), `chief-alive.webp` and
`shutter-alive.webp` hold the pieces, and `src/render/close-ups.json` says where each one is in its sheet and where it was
in its painting, in that painting's own pixels: drawn there, they are the painting. The shutter's are kept twice as large,
since you bend down to look at them. `--look` also writes pictures to check by eye.
"""
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import Sheet, bled, look, published, run_in, smooth  # noqa: E402
from retouch import ASSETS, ROOT, area, curve, ink, over, read  # noqa: E402

LAYOUT = ROOT / "src/render/close-ups.json"

# The ink of these paintings, BGR.
INK = np.array((10, 12, 16), np.float32)


# ---------------------------------------------------------------- what was behind

def mended(picture, hole, box, ask=None, only=None, deep=999, half=3, seed=1, rounds=5):
    """The `hole` filled with what the painting shows round it, inside a `box` (left, top, right, bottom).

    Every small square that touches the hole is matched with the square of the painting that looks most like it, and the
    squares vote for what lies in the hole. On a small copy the hole is closed from its edge inwards, so that what is
    large (the bar of a window, a fold) goes on across it; then it is carried up, and what is fine follows. `ask` says
    where squares may come from, `only` which part of the hole is wanted, and `deep` how far in from its edge it will
    ever be seen: nothing is looked for beyond.
    """
    x0, y0, x1, y1 = box
    hole = hole.reshape(*hole.shape[:2], 1)
    whole, gap = picture[y0:y1, x0:x1].astype(np.float32), hole[y0:y1, x0:x1, 0] > .02
    free = ~gap if ask is None else ask[y0:y1, x0:x1] & ~gap
    part = np.ones_like(gap) if only is None else only[y0:y1, x0:x1]
    rng = np.random.default_rng(seed)
    square = np.stack(np.meshgrid(np.arange(-half, half + 1), np.arange(-half, half + 1), indexing="ij"), -1).reshape(-1, 2)
    kernel = np.ones((2 * half + 1,) * 2, np.uint8)
    whole_squares = lambda free: cv2.erode(free.astype(np.uint8), kernel, borderValue=0).astype(bool)
    steps, seen = [(whole, gap, free, part, deep)], deep
    while min(gap.shape) > 80 and min(seen, cv2.distanceTransform(gap.astype(np.uint8), cv2.DIST_L2, 3).max()) > 4:
        size = gap.shape[1] // 2, gap.shape[0] // 2
        share = cv2.resize(1 - gap.astype(np.float32), size, interpolation=cv2.INTER_AREA)
        whole = cv2.resize(whole * ~gap[..., None], size, interpolation=cv2.INTER_AREA) / np.maximum(share, 1e-3)[..., None]
        free = cv2.resize(free.astype(np.float32), size, interpolation=cv2.INTER_AREA) > .99
        part = cv2.resize(part.astype(np.float32), size, interpolation=cv2.INTER_AREA) > .1
        gap, seen = share < .5, seen / 2
        if whole_squares(free).sum() < 300:
            break
        steps.append((whole, gap, free, part, seen))
    found = None
    for whole, gap, free, part, seen in reversed(steps):
        full = whole is steps[0][0]
        # A frame round the small picture, so that a square may hang over its border.
        framed = lambda v, **how: np.pad(v, ((half, half), (half, half)) + ((0, 0),) * (v.ndim - 2), **how)
        border = framed(np.ones(gap.shape, bool))
        whole, gap, free, part = framed(whole, mode="edge"), framed(gap), framed(free), framed(part)
        h, w = gap.shape
        into = cv2.distanceTransform(gap.astype(np.uint8), cv2.DIST_L2, 3)
        shown = gap & (into <= seen + 1) & part
        source = whole_squares(free)
        target = cv2.dilate(shown.astype(np.uint8), kernel).astype(bool) & border & (~gap | shown)
        (ty, tx), (gy, gx) = np.nonzero(target), np.nonzero(shown)
        places, every = np.flatnonzero(source), np.arange(len(ty))
        nth = np.full((h, w), -1, np.int64)
        nth[ty, tx] = every
        beside, here = square[:, 0] * w + square[:, 1], ty * w + tx
        known = np.where(border & ~gap, 1., 0.).astype(np.float32)
        pixels, now = whole.reshape(-1, 3), whole.copy()

        def vote(index, best, cost, y, x, sharp=8.):
            """What the squares `index`, laid as `best` says, make of some pixels. A good match weighs far more than a poor one, or the hole would go soft."""
            held, laid = np.zeros(len(ty), np.float32), np.zeros(len(ty), np.int64)
            held[index], laid[index] = np.exp(-cost / max(np.percentile(cost, 50), 1e-3)) + 1e-6, best
            total, paint = np.zeros(len(y), np.float32), np.zeros((len(y), 3), np.float32)
            for (dy, dx), step in zip(square, beside):
                n = nth[np.clip(y - dy, 0, h - 1), np.clip(x - dx, 0, w - 1)]
                share = np.where(n >= 0, held[n], 0) * np.exp(-(dy * dy + dx * dx) / sharp)
                paint += pixels[np.where(share > 0, laid[n] + step, 0)] * share[:, None]
                total += share
            return paint / np.maximum(total, 1e-9)[:, None], total > 0

        # What is near the edge of the hole is known best.
        trust = np.where(shown, .9 ** np.minimum(into, 30), known).astype(np.float32)
        if found is None:
            bank = pixels[places[:, None] + beside].reshape(len(places), -1)
            bank_squared = bank ** 2

            def nearest(index, trust):
                weight = np.repeat(trust.reshape(-1)[here[index][:, None] + beside], 3, 1) + 1e-6
                weight /= weight.sum(1, keepdims=True)
                wanted = now.reshape(-1, 3)[here[index][:, None] + beside].reshape(len(index), -1)
                away = (weight * wanted ** 2).sum(1)[:, None] - 2 * (weight * wanted) @ bank.T + weight @ bank_squared.T
                pick = away.argmin(1)
                return places[pick], np.maximum(away[np.arange(len(index)), pick], 0) * 3

            # From the edge inwards, each ring matched on what is already there.
            sure, done, best = known.copy(), ~shown, np.zeros(len(ty), np.int64)
            while not done.all():
                ring = cv2.dilate((done & (sure > 0)).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & ~done
                if not ring.any():
                    break
                index = nth[ring & target]
                best[index], cost = nearest(index, sure)
                y, x = np.nonzero(ring)
                colours, reached = vote(index, best[index], cost, y, x, 2.)
                now[y[reached], x[reached]] = colours[reached]
                sure[ring] = .8 * .85 ** into[ring]
                done |= ring
            for _ in range(rounds):
                best, cost = nearest(every, trust)
                now[gy, gx] = vote(every, best, cost, gy, gx)[0]
        else:
            old, old_h, old_w = found
            up = old[np.minimum((ty - half) // 2 + half, old_h - 1), np.minimum((tx - half) // 2 + half, old_w - 1)]
            by = np.clip((up[:, 0] - half) * 2 + (ty - half) % 2 + half, 0, h - 1)
            bx = np.clip((up[:, 1] - half) * 2 + (tx - half) % 2 + half, 0, w - 1)
            best = by * w + bx
            lost = ~source.reshape(-1)[best]
            best[lost] = places[np.searchsorted(places, best[lost]).clip(0, len(places) - 1)]
            now[gy, gx] = vote(every, best, np.ones(len(ty), np.float32), gy, gx)[0]
            weight = trust.reshape(-1)[here[:, None] + beside] + 1e-6
            weight /= weight.sum(1, keepdims=True)
            for turn in range(rounds):
                wanted = now.reshape(-1, 3)[here[:, None] + beside]
                away = lambda place, index: (((pixels[place[:, None] + beside] - wanted[index]) ** 2).sum(2) * weight[index]).sum(1)
                cost = away(best, slice(None))

                def offer(y, x, real):
                    real = real & (y >= 0) & (y < h) & (x >= 0) & (x < w)
                    place = np.clip(y, 0, h - 1) * w + np.clip(x, 0, w - 1)
                    index = np.nonzero(real & source.reshape(-1)[place] & (place != best))[0]
                    offered = away(place[index], index)
                    better = offered < cost[index]
                    best[index[better]], cost[index[better]] = place[index[better]], offered[better]

                # What suits a square suits its neighbours, one step further; and some luck.
                for step in (4, 2, 1, 1):
                    for dy, dx in ((0, step), (0, -step), (step, 0), (-step, 0)):
                        n = nth[np.clip(ty + dy, 0, h - 1), np.clip(tx + dx, 0, w - 1)]
                        offer(best[n] // w - dy, best[n] % w - dx, n >= 0)
                wide = max(h, w) // 3
                while wide >= 1:
                    offer(best // w + rng.integers(-wide, wide + 1, len(ty)), best % w + rng.integers(-wide, wide + 1, len(ty)), True)
                    wide //= 2
                now[gy, gx] = vote(every, best, cost, gy, gx, .8 if full and turn == rounds - 1 else 8.)[0]
        grid = np.stack(np.meshgrid(np.arange(h), np.arange(w), indexing="ij"), -1)
        grid[ty, tx, 0], grid[ty, tx, 1] = best // w, best % w
        found = grid, h, w
    wanted = hole if only is None else hole * only[..., None]
    soft = np.maximum(cv2.GaussianBlur(wanted, (0, 0), .7)[..., None], wanted > .02)[y0:y1, x0:x1].clip(0, 1)
    out = picture.copy()
    out[y0:y1, x0:x1] = over(picture[y0:y1, x0:x1], now[half:-half, half:-half], soft)
    return out.clip(0, 255).astype(np.float32)


def patched(picture, hole, places):
    """A painting without what fills the `hole`, mended place by place."""
    shape, out = picture.shape[:2], picture
    for nth, (only, ask, deep, half) in enumerate(places):
        (left, top), (right, bottom) = np.min([*only, *ask], 0), np.max([*only, *ask], 0)
        box = [int(v) for v in (max(0, left - 4), max(0, top - 4), min(shape[1], right + 4), min(shape[0], bottom + 4))]
        out = mended(out, hole, box, inside(shape, ask) & (hole < .02), inside(shape, only), deep, half, seed=nth + 2)
    return out


def carried_on(room, picture, dx, dy, where, hidden):
    """What is `hidden` inside the outline `where` drawn as the painting has it `dx`, `dy` before: a bar, a hem, a plank goes on."""
    return over(room, np.roll(picture, (dy, dx), (0, 1)), area(room.shape[:2], where, .7) * (hidden > .02)[..., None])


# ---------------------------------------------------------------- outlines

def inked(picture, points, reach=4):
    """A closed outline given by eye, brought onto the line of ink the painting has there, and out to where that ink ends."""
    p = np.array(points, np.float64)
    path = curve(np.vstack([p, p[:1]]))
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
    at = np.linspace(0, along[-1], int(along[-1]), endpoint=False)
    path = np.stack([np.interp(at, along, path[:, 0]), np.interp(at, along, path[:, 1])], 1)

    def eased(v, sigma):
        r = int(sigma * 4) + 1
        k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * sigma * sigma))
        return np.convolve(np.pad(v, r, mode="wrap"), k / k.sum(), "valid")

    step = np.roll(path, -2, 0) - np.roll(path, 2, 0)
    step = np.stack([eased(step[:, 0], 3), eased(step[:, 1], 3)], 1)
    step /= np.hypot(*step.T)[:, None] + 1e-9
    out = np.stack([step[:, 1], -step[:, 0]], 1)
    if (path[:, 0] * np.roll(path[:, 1], -1) - np.roll(path[:, 0], -1) * path[:, 1]).sum() < 0:
        out = -out
    tone = cv2.GaussianBlur(picture, (0, 0), .7).mean(2)
    # An outline counts from the edges of the pixels, a picture from their middles.
    see = lambda d: cv2.remap(tone, *((path[:, i][:, None] + out[:, i][:, None] * d - .5).astype(np.float32) for i in (0, 1)),
                              cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    off = np.arange(-reach, reach + .01, .25)
    cost = np.vstack([see(off[None]) / 255 + .25 * (off / reach) ** 2] * 3)
    total, back = cost.copy(), np.zeros(cost.shape, np.int64)
    for i in range(1, len(cost)):
        p = total[i - 1]
        ways = np.stack([np.r_[np.inf, p[:-1]] + .03, p, np.r_[p[1:], np.inf] + .03])
        pick = ways.argmin(0)
        back[i], total[i] = pick - 1, total[i] + ways[pick, np.arange(len(off))]
    j, way = int(total[-1].argmin()), []
    for i in range(len(cost) - 1, -1, -1):
        way.append(j)
        j += back[i, j]
    ridge = eased(off[np.array(way[::-1])[len(path):2 * len(path)]], 1.2)
    far = np.arange(0, 3.01, .25)
    tones = see(ridge[:, None] + far[None])
    half = (tones[:, :1] + tones.max(1, keepdims=True)) / 2
    ends = np.where((tones > half).any(1), far[(tones > half).argmax(1)], 1.5).clip(.8, 1.7)
    return path + out * (ridge + eased(ends, 2.5))[:, None]


def union(shape, *outlines, grow=0):
    """All of several outlines, `grow` pixels larger."""
    mask = np.zeros(shape, np.float32)
    for outline in outlines:
        mask = np.maximum(mask, area(shape, outline, 0)[..., 0])
    return cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1,) * 2)) if grow else mask


def inside(shape, *outlines):
    return union(shape, *outlines) > .5


def block(left, top, right, bottom):
    return [(left, top), (right, top), (right, bottom), (left, bottom)]


def parted(picture, room, pieces, rim=3.4, one_skin=False):
    """What is behind, and each of the `pieces` (its paint and its cover, from the back to the front), cut so that laid
    over one another they are the painting again.

    A line of ink fades into what it was painted over, and the painter left some light along it: as far as `rim` pixels
    from its edge a piece keeps of each pixel as much as tells it from what is behind, in the colour that gives the
    painting back. What moves far takes less of it, for the light that suited one place is a halo in another: `rim` is
    one for all, or one for each. The fingers of a hand are of `one_skin`: each may have at its edge the colour of the
    next, and they take nothing but ink from round them, and leave the stones where they lie.
    """
    under, covers, round_ = room, [], []
    for nth, ((paint, cover), rim) in enumerate(zip(pieces, np.broadcast_to(rim, len(pieces)).tolist())):
        away = lambda cover: cv2.distanceTransform((cover[..., 0] <= .5).astype(np.uint8), cv2.DIST_L2, 5)
        clear = np.ones(picture.shape[:2], bool)
        for _, before in pieces[nth + 1:]:
            clear &= away(before) > 2.5
        near = lambda reach: np.clip((reach - away(cover)) / 1.8, 0, 1) * clear
        inked_by = ((picture - under) * (INK - under)).sum(2) / np.maximum(((INK - under) ** 2).sum(2), 900)
        unlike = smooth((cv2.GaussianBlur(np.abs(picture - under).mean(2), (0, 0), 1.3) - 6) / 24) * (not one_skin)
        covers.append(np.maximum(cover[..., 0], np.maximum(np.clip((inked_by - .12) / .76, 0, 1), unlike) * near(rim))[..., None])
        round_.append(near(3.4)[..., None] * (rim < 3.4))
        under = over(under, paint, cover)
    room = over(picture, room, smooth(np.max([*covers, *round_], 0) / .1))
    under, cut = room, []
    for nth, ((paint, _), cover) in enumerate(zip(pieces, covers)):
        edge = (cover > .05) & (cover < .99) & (np.max([np.zeros_like(cover), *covers[nth + 1:]], 0) < (.9 if one_skin else .02))
        own = ((picture - (1 - cover) * under) / np.maximum(cover, .05)).clip(0, 255)
        paint = np.where(edge, own, bled(paint, cover)).astype(np.float32)
        under = over(under, paint, cover)
        cut.append((paint, cover))
    return room, cut


# ---------------------------------------------------------------- faces

FINE = 8
# How far down each picture of a lid is, and how far aside each picture of an iris.
LIDS = (.34, .68, 1)
LOOKS = (.5, 1)


class Detail:
    """A small part of a painting, taken eight times as large to be worked on, then taken down again."""

    def __init__(self, picture, left, top, right, bottom):
        self.left, self.top, self.size = left, top, (right - left, bottom - top)
        self.paint = cv2.resize(picture[top:bottom, left:right], None, fx=FINE, fy=FINE, interpolation=cv2.INTER_CUBIC)
        h, w = self.paint.shape[:2]
        # Where each of its pixels is on the painting, counted from the edges of the pixels as an outline is.
        self.x, self.y = np.meshgrid((np.arange(w) + .5) / FINE + left, (np.arange(h) + .5) / FINE + top)

    def height(self, points):
        """A line drawn across it, from left to right: how high it runs over each column."""
        line = curve(points)
        return np.interp(self.x[0], line[:, 0], line[:, 1])[None]

    def taken(self, x, y, paint=None):
        """Its paint, each pixel fetched from another place of the painting."""
        return cv2.remap(self.paint if paint is None else paint, ((x - self.left) * FINE - .5).astype(np.float32), ((y - self.top) * FINE - .5).astype(np.float32),
                         cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    def down(self, picture):
        out = cv2.resize(picture.astype(np.float32), self.size, interpolation=cv2.INTER_AREA)
        return out if out.ndim == 3 else out[..., None]

    def add(self, sheet, name, paint, cover):
        cover = self.down(cover).clip(0, 1)
        # The paint is taken down with its cover, or its rim would show what the detail had round it.
        sheet.add(name, self.down(paint).clip(0, 255), cover, self.left, self.top)


def between(y, over_, under, soft=.35):
    """1 between two lines, `soft` pixels wide at each."""
    return smooth((y - over_) / soft + .5) * smooth((under - y) / soft + .5)


def lowered(detail, fold, lash, rest, down, thick=2.3, flesh=None):
    """A lid `down` of the way: its own skin drawn out from its `fold`, its lashes carried to where the eye ends (`rest`).

    A lid of which the open eye shows only a thread has no skin to draw out: `flesh` says what the skin beside it is
    like (a patch of it, and where the shadow of the brow falls on the lid), and the lid is painted in that tone.
    """
    fold, lash, rest = detail.height(fold), detail.height(lash), detail.height(rest)
    fall = np.maximum(rest - lash, 0) * down
    thick = np.minimum(thick, .6 + 8 * np.maximum(lash - fold, 0))
    y = detail.y
    skin = fold + (y - fold) * (lash - fold) / np.maximum(lash + fall - fold, .5)
    paint = detail.taken(detail.x, np.where(y < fold, y, np.where(y < lash + fall, skin, y - fall)))
    if flesh:
        (left, top, right, bottom), (lit, dark) = flesh
        beside = ((detail.x > left) & (detail.x < right) & (detail.y > top) & (detail.y < bottom))
        at, wide = (y - fold) / np.maximum(lash + fall - fold, .5), dark - lit
        away = smooth((detail.x - lit) / wide)
        grain = cv2.GaussianBlur(np.random.default_rng(3).standard_normal(y.shape).astype(np.float32), (0, 0), .7 * FINE)
        round_ = np.interp(at, (0, .25, .5, .8, 1), (.84, 1, 1.03, .98, .82)) * (1 + .03 * grain / grain.std())
        # The painter shades flesh in brown, with strokes that go round with it, and leaves a small light where it is fullest.
        strokes = smooth(1 - np.abs((lash + fall - y) / 2.1 % 1 - .5) / .32) * away ** 2
        light = smooth(1 - np.hypot((detail.x - lit) / (.34 * wide), (at - .42) / .32))
        painted = np.median(detail.paint[beside], 0) * round_[..., None] * (1 - away[..., None] * (.42, .4, .34) - .2 * strokes[..., None])
        painted = over(painted, np.float32((164, 206, 252)), .42 * light[..., None])
        paint = over(paint, painted, (between(y, fold + .7, lash + fall + .2, .9) * smooth(fall / 2.5))[..., None])
    return paint, between(y, fold - .5, lash + fall + thick) * (fall > .02)


def pushed(picture, box, dx, dy):
    """Part of a painting pushed about, as skin is by the muscle under it: `dx`, `dy` say by how much, pixel by pixel."""
    left, top, right, bottom = box
    yy, xx = np.mgrid[top:bottom, left:right].astype(np.float32)
    return cv2.remap(picture, xx - dx.astype(np.float32), yy - dy.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def grid(box):
    left, top, right, bottom = box
    yy, xx = np.mgrid[top:bottom, left:right].astype(np.float32)
    return xx + .5, yy + .5


def slid(detail, over_, under, knots):
    """An eye looking aside: what lies between its lids carried along them. `knots` says what each column shows: the
    iris keeps its width, the white beside it is drawn out or closed up."""
    over_, under = detail.height(over_), detail.height(under)
    x = np.interp(detail.x[0], *np.array(knots, np.float64).T)[None]
    high = lambda line: np.interp(x[0], detail.x[0], line[0])[None]
    at = (detail.y - over_) / np.maximum(under - over_, .4)
    y = high(over_) + at * np.maximum(high(under) - high(over_), .4)
    ends = knots[0][0], knots[-1][0]
    return detail.taken(np.broadcast_to(x, detail.x.shape), y), between(detail.y, over_, under, .5) * between(detail.x, *ends, .5)


def eyes_of(sheet, picture, eyes, glance, name="{}"):
    """For each eye, its lids on their way down, then its iris on its way aside where there is a `glance`."""
    for eye, (box, thick, fold, lash, rest, *flesh) in eyes.items():
        detail = Detail(picture, *box)
        for nth, down in enumerate(LIDS):
            detail.add(sheet, f"{name.format(eye)}.lid.{nth}", *lowered(detail, fold, lash, rest, down, thick, *flesh))
        if eye not in glance:
            continue
        over_, under, knots = glance[eye]
        for nth, go in enumerate(LOOKS):
            detail.add(sheet, f"{name.format(eye)}.look.{nth}", *slid(detail, over_, under, knots(go)))


def edges(x, y, box, ease):
    """1 inside a box, eased to 0 at its sides."""
    left, top, right, bottom = box
    return smooth((x - left) / ease) * smooth((right - x) / ease) * smooth((y - top) / ease) * smooth((bottom - y) / ease)


# ---------------------------------------------------------------- Gérard, "Bougez pas."

# Outlines on the first cell of the workshop (690 x 460), as read off it enlarged.
HAND = [(163, 186), (166, 168), (174, 159), (184, 158), (194, 164), (198, 182), (198, 205), (204, 222), (207, 240), (210, 236), (208, 205), (206, 180),
        (209, 150), (213, 128), (222, 120), (233, 121), (241, 130), (242, 160), (241, 178), (244, 178), (248, 150), (250, 118), (257, 104), (268, 102),
        (277, 107), (282, 125), (280, 150), (277, 175), (274, 200), (270, 218), (277, 200), (286, 172), (290, 150), (295, 132), (304, 125), (313, 126),
        (321, 134), (323, 155), (318, 180), (311, 205), (305, 222), (305, 250), (312, 272), (318, 276), (330, 262), (345, 250), (365, 246), (378, 250),
        (383, 262), (377, 278), (362, 290), (346, 300), (334, 318), (318, 334), (300, 348), (270, 355), (245, 360), (225, 361), (205, 353), (195, 342),
        (187, 322), (183, 300), (180, 270), (172, 245), (167, 222)]
# Hair and beard have no line of ink round them: this one runs just outside their last curls.
HEAD = [(349, -3), (372, -5), (398, -4), (410, 4), (419, 13), (426, 25), (434, 27), (439, 34), (441, 41), (448, 38), (455, 43), (460, 53), (458, 61), (456, 68),
        (457, 76), (464, 85), (470, 98), (473, 112), (478, 122), (484, 136), (491, 151), (491, 166), (484, 175), (471, 182), (454, 187), (440, 185), (420, 182),
        (395, 180), (372, 172), (357, 166), (353, 180), (348, 187), (340, 184), (328, 181), (317, 173), (306, 162), (298, 152), (289, 149), (284, 139), (281, 124),
        (283, 112), (281, 104), (276, 99), (280, 93), (272, 91), (268, 83), (270, 76), (280, 72), (284, 63), (290, 59), (288, 50), (291, 42), (299, 41), (304, 37),
        (314, 33), (319, 24), (328, 16), (341, 11), (347, 6)]
# His shoulder passes behind his hand.
SHOULDER = [(182, 281), (195, 275), (214, 262), (238, 246), (262, 232), (286, 221), (305, 216)]
BODY = [(455, 202), (470, 208), (486, 217), (500, 224), (512, 234), (528, 238), (548, 250), (566, 264), (574, 280), (580, 300), (590, 320), (598, 336),
        (612, 344), (622, 357), (636, 358), (648, 366), (652, 374), (661, 382), (661, 404), (662, 420), (668, 440), (672, 452), (172, 443), (158, 434),
        (143, 418), (131, 404), (133, 393), (134, 372), (124, 358), (127, 338), (140, 320), (150, 298), (172, 286), *SHOULDER, (318, 210), (334, 208),
        (338, 198), (352, 194), (354, 170), (448, 182)]
# The line along his forearm is painted up to his hand; behind it, it bends into his wrist.
WRIST_LINE = [(264.5, 366.5), (273, 358.5), (279, 353.5), (284, 346), (287, 336)]
FOREARM = [(183, 312), (200, 288), (240, 282), (275, 300), (288, 326), *WRIST_LINE[::-1], (259.5, 372), (254, 379), (240, 420), (180, 420), (160, 380), (165, 340)]
SHIRT = [(308, 216), (318, 212), (336, 209), (350, 222), (385, 250), (430, 290), (440, 330), (380, 330), (330, 452), (172, 441), (131, 404), (124, 358), (150, 298), (180, 283)]
UNDER_BEARD = [(418, 168), (446, 176), (456, 182), (456.5, 189.5), (446, 190), (436, 187.5), (424, 187), (414, 184)]
NECK = [(354, 150), (460, 150), (456, 200), (440, 240), (390, 236), (360, 205), (352, 185)]
TEMPLE = [(283, 60), (350, 60), (358, 160), (352, 186), (324, 180), (308, 172), (298, 158), (283, 140)]
HOOK = [(21, 134), (37, 134), (37, 165), (38, 200), (38, 250), (38, 275), (42, 276), (48, 272), (47, 240), (47, 200), (48, 175), (43, 163), (43, 146), (67, 146),
        (68, 165), (67, 180), (66, 196), (66, 212), (65, 225), (66, 240), (65, 262), (62, 272), (69, 280), (70, 300), (62, 308), (58, 322), (48, 335), (46, 350),
        (56, 356), (66, 350), (66, 335), (70, 322), (78, 320), (79, 332), (82, 350), (78, 368), (66, 380), (50, 386), (34, 380), (23, 366), (20, 350), (24, 332),
        (34, 318), (42, 312), (30, 306), (22, 296), (22, 270), (20, 250), (20, 200), (19, 150)]
LOOPS = [(78, 148), (92, 138), (95, 160), (97, 180), (103, 202), (112, 224), (124, 242), (132, 245), (138, 234), (146, 216), (153, 200), (158, 188), (168, 184),
         (168, 206), (160, 222), (157, 235), (150, 250), (149, 268), (143, 285), (135, 300), (124, 312), (100, 314), (90, 304), (80, 288), (73, 270), (68, 250),
         (66, 232), (66, 205), (74, 214), (78, 230), (82, 250), (90, 268), (96, 284), (104, 294), (118, 296), (128, 290), (134, 278), (138, 264), (128, 262),
         (114, 260), (104, 248), (94, 230), (84, 205), (78, 180)]
# What the hook and the chains hang from: it stays as it is painted, behind the tops of both.
PULLEY = [(10, 100), (110, 100), (110, 149), (82, 152), (81, 158), (64, 158), (63, 152), (37, 152), (36, 140), (10, 140)]
# He leans on his bench: from here down nothing of him moves but his hand.
CHEST = 250
# What is behind him, place by place: where it is, what it is made of, and how deep the movements look into it.
WALL = [(112, 60), (130, 60), (130, 190), (330, 190), (330, 440), (100, 440), (100, 400), (0, 400), (0, 162), (112, 162)]
WINDOW = [(133, 24), (225, 0), (300, 0), (300, 172), (133, 172)]
ROOM = [
    ([(0, 100), (132, 100), (132, 186), (150, 189), (300, 189), (300, 440), (0, 440)], WALL, 44, 3),
    ([(120, 0), (318, 0), (318, 171), (120, 171)], WINDOW, 60, 4),
    ([(300, 120), (356, 150), (356, 216), (300, 222)], [(316, 176), (340, 184), (350, 186), (334, 206), (310, 214), *WALL], 30, 3),
    ([(318, 0), (500, 0), (500, 210), (440, 210), (440, 60), (318, 60)], [(424, 0), (465, 0), (469, 118), (489, 121), (490, 214), (472, 206), (470, 184), (489, 166), (482, 136), (470, 108), (458, 74), (460, 58), (440, 38)], 14, 3),
    ([(488, 128), (500, 128), (500, 190), (488, 190)], [(484, 120), (560, 120), (560, 214), (484, 214)], 14, 3),
    ([(440, 190), (552, 190), (552, 262), (440, 262)], [(470, 140), (622, 130), (622, 215), (540, 222), (540, 246), (470, 214)], 14, 3),
    ([(546, 240), (690, 240), (690, 452), (546, 452)], [(540, 226), (690, 226), (690, 449), (540, 449)], 14, 3),
]


def workshop(cell):
    painting = read(ASSETS / "mechanic-workshop.webp")
    left, top = cell % 3 * 690, cell // 3 * 460
    return painting[top:top + 460, left:left + 690]


def behind_gerard(picture, man, hung):
    """The workshop without him and without its hook and chains, as far in as either of them moves."""
    return barred(patched(picture, np.maximum(man, hung), ROOM), man, picture)


def barred(room, man, picture):
    """What he hides of the window's bars, of its sill and of the poster: each goes on as it is painted higher up, or further along."""
    lay = lambda room, dx, dy, where: carried_on(room, picture, dx, dy, where, man)
    for down in (32, 64, 96):
        for left, right in ((215, 224), (263.5, 272)):
            room = lay(room, 0, down, block(left, 62 + down, right, min(171, 94 + down)))
    for down in (16, 32, 48):
        room = lay(room, 0, down, block(304, down, 327, 16 + down))
    for along in (26, 52):
        room = lay(room, along, 2 * along // 26, [(222 + along, 104.5 + along * .08), (248 + along, 106.5 + along * .08), (248 + along, 114 + along * .08), (222 + along, 112 + along * .08)])
    for along in range(20, 180, 20):
        room = lay(room, along, along // 20, block(143 + along, 169 + along / 20, 163 + along, 190 + along / 20))
    # The poster's margin, then the corner that his moustache hides.
    return lay(lay(room, 0, 39, block(466, 91, 477, 118)), -7, 0, block(469, 112, 477, 124))


def man(picture, hand, head):
    """His body, whole under his hand and under his beard, and his head, whole behind his fingers."""
    shape = picture.shape[:2]
    bare = hand < .02
    below = inside(shape, [*SHOULDER, (345, 196), (480, 200), (480, 450), (172, 443), (140, 420), (120, 360), (150, 300)])
    arm, shirt = inside(shape, FOREARM), inside(shape, SHIRT)
    cloth = shirt & (cv2.dilate(arm.astype(np.uint8), np.ones((5, 5), np.uint8)) == 0)
    body = mended(picture, hand, (120, 190, 480, 450), arm & bare, arm, deep=34, seed=5)
    body = mended(body, hand * ~arm, (120, 190, 480, 450), cloth & bare, below & ~arm, deep=40, half=4, seed=6)
    body = ink(body, curve(SHOULDER), 2.4, INK)
    body = over(body, ink(body, curve(WRIST_LINE), 2.2, INK), hand[..., None])
    body = mended(body, head, (330, 150, 500, 260), inside(shape, NECK) & (head < .02), inside(shape, NECK), deep=14, seed=7)
    body = over(body, INK, .9 * area(shape, UNDER_BEARD, 1.2) * (head > .02)[..., None])
    face = mended(picture, hand, (265, 50, 370, 200), inside(shape, TEMPLE) & bare, inside(shape, TEMPLE), deep=40, seed=5)
    return body, face


# His near eye, then the far one: the fold over the lid, the top of the lashes, where they come down to, and the foot of them.
EYES = {
    "near": ((370, 60, 412, 98), 2.3,
             [(374.5, 86), (376, 80), (379, 75), (383, 71), (388, 69), (393, 68), (397, 68.6), (401, 71.5), (404, 76), (406, 80)],
             [(374.5, 88), (377.5, 86.6), (380, 84), (383, 82), (385, 80.3), (388, 78.9), (391, 77.8), (394, 77.1), (397, 77), (400, 77.7), (402, 79), (404, 80.7), (406, 81.5)],
             [(374.5, 88), (377.5, 87.2), (381, 86.4), (385, 86), (389, 85.4), (393, 84.5), (397, 83.3), (401, 81.9), (404, 80.9), (406, 81.5)]),
    "far": ((428, 58, 458, 84), 2.,
            [(432, 69.5), (434, 67.5), (437, 65), (440, 64.3), (444, 65.2), (447, 67.5), (449, 70), (451, 73.5), (453, 77)],
            [(432, 71), (435.5, 72.3), (438, 71.9), (441, 71.6), (444, 71.9), (447, 72.8), (450, 73.9), (452, 75.6), (453, 77)],
            [(432, 71), (435.5, 73.2), (438, 75.6), (441, 76.8), (444, 77), (447, 76.9), (450, 76.6), (452, 76.6), (453, 77)]),
}
# The eye between its lashes and its lower lid, and how far its iris goes towards the hoist.
GLANCE = {
    "near": ([(376, 86.5), (380, 85), (383, 83.4), (385, 82), (388, 80.9), (391, 79.9), (394, 79.3), (397, 79.1), (400, 79.6), (402, 80.4), (404, 81)],
             [(376, 88), (381, 86.9), (385, 86.3), (388, 85.4), (391, 84.9), (394, 84.1), (398, 82.9), (402, 81.7), (404, 81.2)],
             lambda go: [(376, 376), (378, 378), (385.5 - 4.4 * go, 385.5), (393.3 - 4.4 * go, 393.3), (401.5, 401.5), (404, 404)]),
    "far": ([(434, 72.5), (436, 73), (438, 72.8), (441, 72.6), (444, 73), (447, 74), (450, 75.3), (452, 76.6)],
            [(434, 73.5), (436, 75), (438, 76.6), (441, 77.3), (444, 77.5), (447, 77.3), (450, 77), (452, 77)],
            lambda go: [(435, 435), (437, 437 + 2.4 * go), (443.6 - 2.4 * go, 443.6), (447.3, 447.3), (452, 452)]),
}
BROWS = (.25, .5, .75, 1)


def gerard_face(sheet, picture):
    """What his face does on the first picture: it blinks, looks at the hoist, raises the near brow."""
    eyes_of(sheet, picture, EYES, GLANCE)
    box = 350, 32, 424, 84
    x, y = grid(box)
    line = lambda points: np.interp(x[0], *curve(points).T)[None]
    top = line([(350, 74), (361, 70), (364, 62), (370, 56), (378, 53), (390, 55), (400, 57), (412, 58), (424, 62)])
    foot = line([(350, 82), (361, 77), (365, 70), (372, 65), (380, 62.5), (390, 63), (400, 65), (411, 65), (424, 68)])
    lift = np.where(y < top, smooth(1 - (top - y) / 18), np.where(y > foot, smooth(1 - (y - foot) / 7), 1))
    lift *= smooth((x - 352) / 16) * smooth((422 - x) / 18)
    cover = smooth((x - box[0]) / 5) * smooth((box[2] - x) / 5) * smooth((y - box[1]) / 5) * smooth((box[3] - y) / 5)
    for nth, up in enumerate(BROWS):
        sheet.add(f"brow.{nth}", pushed(picture, box, 0 * lift, -3.2 * up * lift), cover[..., None] * (lift > .004)[..., None], *box[:2])


def gerard_stops(sheet, folder):
    picture = workshop(0)
    shape = picture.shape[:2]
    hand, head, body = inked(picture, HAND), curve([*HEAD, HEAD[0]]), inked(picture, BODY, 3)
    moving = union(shape, hand, head, body, grow=2), union(shape, HOOK, LOOPS, grow=3)
    trunk, face = man(picture, union(shape, hand, grow=1), union(shape, head, grow=1))
    room, pieces = parted(picture, over(behind_gerard(picture, *moving), picture, area(shape, PULLEY, 1.2)), [
        (picture, area(shape, LOOPS, 1)), (picture, area(shape, HOOK, 1)),
        (trunk, area(shape, body, .5)), (face, area(shape, head, .9)), (picture, area(shape, hand, .45))], rim=(3.4, 3.4, 3.4, 3.4, 1.5))

    # Below his chest he stays as he is painted, and is whole under his hand.
    row = np.arange(shape[0])[:, None]
    paint, cut = pieces[2]
    room = np.where(row[..., None] < CHEST - 2, room, over(room, paint, cut))
    pieces[2] = paint, cut * (row < CHEST)[..., None]

    # The patch: as far round what moves as it takes, and no deeper than his hand, his shoulders and his head ever leave bare.
    palm = union(shape, hand, grow=2)
    edge = moving[0] * (np.maximum(palm, 1 - cv2.erode(moving[0], np.ones((19, 19), np.uint8))) > .5)
    edge = np.where(row < CHEST - 2, edge, palm) * (cv2.erode(palm, np.ones((75, 75), np.uint8)) < .5)
    cover = cv2.dilate(np.maximum(edge, moving[1]), np.ones((3, 3), np.uint8))
    sheet.add("room", room, cv2.GaussianBlur(cover, (0, 0), .8)[..., None], 0, 0)
    for name, (paint, cut) in zip(("loops", "hook", "body", "head", "hand"), pieces):
        sheet.add(name, paint, cut, 0, 0)
    gerard_face(sheet, picture)
    if folder:
        look(folder, "room", room, 2)
        look(folder, "body", trunk, 2)
        look(folder, "face", face, 2)


# ---------------------------------------------------------------- Gérard, the bill

# Outlines on the last cell of the workshop (690 x 460).
LOWER_FACE = [(138, -3), (138, 8), (135, 19), (143, 31), (144, 38), (150, 40), (150, 48), (153, 53), (159, 55), (165, 62), (165, 68), (174, 76), (180, 84), (190, 84),
              (194, 88), (194, 94), (199, 104), (204, 109), (209, 114), (215, 120), (225, 128), (232, 131), (242, 130), (250, 131), (259, 134), (270, 136), (274, 133),
              (279, 131), (287, 131), (292, 128), (294, 121), (299, 114), (304, 112), (302, 104), (305, 96), (307, 89), (314, 83), (324, 80), (330, 78), (332, 69),
              (335, 63), (331, 58), (332, 51), (340, 48), (346, 43), (348, 31), (355, 23), (362, 13), (364, 6), (372, -3)]
ARM = [(-6, 259), (20, 259), (40, 260), (60, 260), (78, 259), (84, 257), (95, 250), (106, 242), (118, 231), (130, 219), (139, 209), (146, 203), (155, 200), (162, 200),
       (168, 200), (160, 190), (152, 180), (145, 170), (138, 161), (133, 154), (128, 147), (127, 143), (131, 139), (137, 137), (141, 138), (146, 145), (150, 148),
       (157, 153), (164, 163), (172, 174), (183, 188), (195, 203), (207, 215), (212, 219), (220, 223), (231, 228), (238, 231), (246, 231), (256, 234), (264, 241),
       (268, 250), (267, 260), (265, 273), (268, 288), (268, 302), (267, 311), (272, 322), (278, 338), (284, 352), (286, 356), (282, 355), (276, 350), (264, 339),
       (255, 329), (250, 321), (247, 317), (244, 318), (244, 330), (241, 338), (236, 344), (229, 347), (224, 345), (218, 343), (217, 347), (213, 354), (205, 359),
       (196, 360), (188, 359), (184, 358), (182, 364), (176, 371), (168, 374), (158, 375), (148, 374), (140, 371), (134, 371), (130, 375), (122, 379), (112, 381),
       (100, 379), (90, 375), (78, 372), (60, 373), (40, 376), (20, 378), (-6, 381)]
# The far edge of the bill, from behind his fingers on.
BILL_EDGE = [(236, 332.5), (245, 331), (275, 325.5), (300, 321)]
# What is behind his beard and behind his arm, place by place, as for the first picture.
BEHIND_BEARD = [
    ([(120, 0), (200, 0), (212, 126), (120, 126)], [(128, 0), (165, 0), (222, 138), (200, 166), (150, 150), (126, 60)], 11, 3),
    ([(190, 96), (252, 110), (252, 148), (190, 148)], [(170, 96), (250, 126), (262, 176), (176, 176)], 12, 3),
    ([(240, 110), (300, 110), (300, 150), (240, 150)], [(215, 128), (300, 128), (300, 186), (190, 190)], 12, 3),
    ([(286, 52), (342, 46), (342, 140), (286, 140)], [(296, 50), (398, 50), (398, 178), (296, 178)], 12, 3),
    ([(326, 0), (384, 0), (384, 58), (326, 58)], [(340, 0), (440, 0), (440, 78), (340, 78)], 12, 3),
]
BEHIND_ARM = [
    ([(0, 190), (132, 190), (132, 275), (0, 275)], [(0, 130), (156, 130), (156, 262), (0, 262)], 10, 3),
    ([(133, 128), (152, 128), (152, 141), (147, 141.5), (134, 137.5)], [(137, 121), (150, 132), (152, 139), (136, 133)], 99, 2),
    ([(122, 130), (134, 137.5), (147, 141.5), (164, 148), (192, 180), (192, 190), (154, 190), (124, 184)],
     [(126, 150), (138, 163), (150, 179), (154, 185), (128, 181), (125, 165), (149, 143), (160, 149), (174, 161), (185, 174), (189, 184), (187, 185), (175, 172), (160, 155)], 16, 3),
    ([(100, 190), (192, 184), (192, 236), (160, 236), (124, 262), (84, 262)],
     [(117, 190), (160, 196), (160, 199), (148, 199), (140, 204), (133, 211), (126, 218), (118, 226), (110, 234), (100, 243), (60, 250), (60, 228), (100, 226), (110, 224), (117, 214)], 16, 3),
    ([(190, 184), (250, 200), (262, 250), (186, 236)], [(190, 190), (262, 190), (262, 240), (200, 240)], 10, 3),
    ([(212, 214), (284, 214), *BILL_EDGE[::-1], (238, 332)], [(214, 196), (350, 196), (350, 311), *BILL_EDGE[::-1], (214, 329)], 12, 3),
    ([(170, 344), *BILL_EDGE, (300, 384), (170, 384)], [(176, 346), *BILL_EDGE, (420, 300), (420, 410), (176, 410)], 10, 3),
    ([(0, 360), (186, 350), (186, 396), (0, 396)], [(0, 364), (190, 364), (190, 430), (0, 430)], 10, 3),
]
# The folds of his shirt run out under the end of his pencil.
FOLDS = [([(129, 136), (133, 141.5), (136, 147)], 1.8), ([(133, 141.5), (137, 149), (139.5, 155)], .9), ([(125, 141), (128.5, 147), (131, 153.5)], .9)]
# The line of his mouth, drawn on along his cheek, and his jaw: all that is under it.
MOUTH_LINE = [(150, -34), (172, -16), (190, -1), (203, 10), (216, 20), (231, 31), (238, 36.5), (246, 42), (256, 48.5), (266, 53.5), (277, 57.5), (288, 61.5), (298, 65.5), (307, 69.5)]
JAW = [*MOUTH_LINE, (309, 74), (309, 81), (313, 90), (330, 150), (120, 150), (120, -34)]
# Where his jaw hinges.
JOINT = np.array((90., -15.))
# For each of the mouths of his line: how far it opens, and where along the line.
BILL_MOUTHS = {"g": (.1, (230, 300)), "q": (.24, (243, 282)), "d": (.2, (230, 300)), "h": (.33, (230, 300)), "i": (.5, (230, 302)), "j": (.72, (230, 304))}


def speaking(detail, cover, room, opens, across):
    """His jaw hung from its joint and dropped: the beard goes with it, his cheek is drawn out, his moustache gives a little."""
    x, y = detail.x, detail.y
    line = curve(MOUTH_LINE)
    high = lambda x: np.interp(x, line[:, 0], line[:, 1])
    starts, ends = across
    parts = lambda x: smooth((x - starts) / 26) * (1 - .8 * smooth((x - ends + 22) / 32))

    def dropped(x, y):
        """How far the jaw carries a point of it: all the way under the open lips, by and by down the cheek."""
        share = smooth(((y - high(x)) * .89 + 14 * parts(x)) / 14) * opens / 17.5
        return -share * (y - JOINT[1]), share * (x - JOINT[0])

    # Where each point comes from, found by half steps: where his lips meet again, whole ones would jump to and fro.
    sx, sy = x, y
    for _ in range(24):
        dx, dy = dropped(sx, sy)
        sx, sy = (sx + x - dx) / 2, (sy + y - dy) / 2
    lift = 1.9 * opens * smooth(1 - np.abs(high(x) - 6 - y) / 24) * smooth((x - 236) / 26) * smooth((322 - x) / 26)
    jaw = np.zeros(x.shape, np.float32)
    cv2.fillPoly(jaw, [np.round((np.array(JAW) - (detail.left, detail.top - .9)) * FINE).astype(np.int32)], 1)
    belongs = lambda x, y: detail.taken(x, y, jaw) > .5
    over_lip, under_lip = ~belongs(x, y + lift), belongs(sx, sy)
    wide = cv2.resize(room[detail.top:detail.top + detail.size[1], detail.left:detail.left + detail.size[0]], x.shape[::-1], interpolation=cv2.INTER_CUBIC)
    hair = cv2.resize(cover[detail.top:detail.top + detail.size[1], detail.left:detail.left + detail.size[0]], x.shape[::-1], interpolation=cv2.INTER_CUBIC)
    throat = (~over_lip & ~under_lip & (sy < high(sx) + 1.5) & (x > starts - 8) & (sx < 309))[..., None]
    out = over(wide, INK + (16, 14, 34) * smooth((y - high(x) - 2.4) / 5)[..., None], throat.astype(np.float32))
    out = over(out, detail.taken(sx, sy), (detail.taken(sx, sy, hair).clip(0, 1) * under_lip)[..., None])
    out = over(out, detail.taken(x, y + lift), (detail.taken(x, y + lift, hair).clip(0, 1) * over_lip)[..., None])
    moved = ((np.hypot(x - sx, y - sy) > .12) | (lift > .12)) & (cv2.dilate(np.maximum(hair, detail.taken(sx, sy, hair)), np.ones((FINE * 2 + 1,) * 2, np.uint8)) > .1)
    return out, cv2.GaussianBlur(moved.astype(np.float32), (0, 0), FINE * .8)


def gerard_bills(sheet, folder):
    picture = workshop(5)
    shape = picture.shape[:2]
    face, arm = curve([*LOWER_FACE, LOWER_FACE[0]]), inked(picture, ARM, 3)
    room = patched(picture, union(shape, face, grow=3), BEHIND_BEARD)
    gone = union(shape, arm, grow=2)
    room = patched(room, gone, BEHIND_ARM)
    # The hem of his overalls goes on behind his pencil, as it comes from either side.
    room = carried_on(room, picture, 30, 3, block(150, 183, 172, 203), gone)
    room = carried_on(room, picture, -32, -3, block(172, 183, 202, 203), gone)
    for line, width in (*FOLDS, (BILL_EDGE, 1.2)):
        room = over(room, ink(room, curve(line), width, INK, .8), (gone > .02)[..., None])
    room, pieces = parted(picture, room, [(picture, area(shape, face, .9)), (picture, area(shape, arm, .5))])
    for name, outline, (paint, cut) in zip(("head", "arm"), (face, arm), pieces):
        gone = union(shape, outline, grow=4)
        bare = gone * (cv2.erode(gone, np.ones((29, 29), np.uint8)) < .5)
        # Where his arm comes into the picture, the painting goes on under it.
        bare[240:400, :12] = 0
        bare[:5] = 0
        sheet.add(f"behind.{name}", room, cv2.GaussianBlur(bare, (0, 0), .8)[..., None], 0, 0)
        sheet.add(name, paint, cut, 0, 0)
    (paint, cut), _ = pieces
    detail = Detail(paint, 140, 0, 345, 150)
    for letter, (opens, across) in BILL_MOUTHS.items():
        detail.add(sheet, f"mouth.{letter}", *speaking(detail, cut[..., 0], room, opens, across))
    if folder:
        look(folder, "bill-room", room, 2)


# ---------------------------------------------------------------- the Chief, his welcome

def station(cell):
    painting = read(ASSETS / "chief-station.webp")
    left, top = cell % 3 * 512, cell // 3 * 512
    return painting[top:top + 512, left:left + 512]


# Outlines on the first cell of the station (512 x 512).
CAP_AND_FACE = [(155, 18), (164, 16), (171, 13), (180, 6), (193, 2), (211, 0), (222, 2), (238, 6), (249, 9), (254, 15), (258, 23), (263, 28), (271, 34), (275, 40),
                (276, 51), (276, 60), (274, 69), (282, 73), (290, 78), (296, 85), (297, 92), (292, 99), (285, 106), (281, 108), (284, 113), (281, 119), (277, 121),
                (277, 127), (279, 134), (283, 139), (285, 148), (283, 155), (285, 160), (289, 167), (292, 171), (296, 170), (299, 173), (300, 178), (296, 184),
                (290, 187), (285, 188), (284, 199), (283, 203), (286, 208), (285, 213), (280, 220), (274, 223), (264, 224), (252, 225), (241, 224), (230, 221),
                (219, 218), (207, 217), (193, 215), (180, 212), (171, 206), (166, 199), (163, 190), (161, 184), (159, 188), (154, 190), (147, 191), (147, 201),
                (147, 215), (144, 218), (139, 221), (135, 221), (132, 218), (129, 221), (124, 217), (121, 212), (117, 215), (112, 214), (110, 210), (106, 207),
                (102, 202), (100, 198), (95, 193), (92, 187), (90, 183), (86, 177), (84, 171), (87, 167), (92, 164), (85, 163), (75, 159), (68, 152), (62, 143),
                (60, 134), (61, 126), (67, 118), (73, 107), (74, 98), (78, 88), (87, 81), (97, 74), (105, 64), (114, 57), (122, 49), (130, 37), (139, 26)]
WHISTLE = [(297, 410), (301, 409), (302, 413), (309, 414), (309, 410), (312, 412), (313, 420), (315, 421), (316, 425), (321, 425), (326, 429), (330, 435), (332, 443),
           (333, 461), (335, 471), (338, 488), (318, 490), (314, 491), (310, 490), (308, 484), (306, 468), (303, 454), (299, 453), (293, 449), (290, 444), (290, 438),
           (292, 431), (297, 426), (301, 425), (299, 419), (297, 414)]
CHAIN = [(446, 284), (446, 304), (446, 320), (445, 352), (444, 364), (441, 380), (437, 404), (434, 420), (431, 434), (427, 452), (424, 468), (420, 482), (417, 496),
         (414, 514), (425, 514), (428, 500), (431, 492), (434, 477), (437, 464), (441, 446), (444, 430), (448, 414), (452, 392), (453, 375), (454, 360), (457, 340),
         (457, 318), (457, 304), (456, 284)]
# His collar goes on a little way under his curls, in their shade.
UNDER_CURLS = [(131.5, 225), (133, 219.5), (137, 215.5), (145.5, 214.5), (146, 221), (141, 227), (134, 228)]
# What the whistle and the chain hang from: it stays as it is painted, behind the tops of both.
RING, THUMB = block(284, 394, 326, 415), block(400, 268, 472, 309)
# What is behind his head, his whistle and the chain of his watch, place by place.
BEHIND_CHIEF = [
    ([(50, 60), (98, 60), (98, 168), (50, 168)], [(0, 40), (98, 40), (98, 235), (0, 235)], 11, 3),
    ([(76, 160), (150, 160), (150, 232), (76, 232)], [(60, 168), (126, 196), (146, 218), (146, 250), (60, 236)], 11, 3),
    ([(90, 10), (150, 10), (150, 80), (90, 80)], [(78, 0), (160, 0), (160, 30), (100, 80), (78, 92)], 11, 3),
    ([(150, -2), (300, -2), (300, 76), (250, 76), (244, 30), (150, 30)], [(140, 0), (330, 0), (330, 80), (276, 80), (270, 34), (150, 24)], 11, 3),
    ([(268, 76), (312, 76), (312, 232), (268, 232)], [(276, 60), (345, 60), (345, 232), (286, 232)], 11, 3),
    ([(146, 182), (166, 182), (240, 206), (264, 222), (262, 238), (146, 238)], [(147, 192), (166, 205), (185, 216), (240, 227), (262, 228), (262, 246), (200, 246), (147, 220)], 8, 3),
    ([(280, 400), (350, 400), (350, 500), (280, 500)], [(256, 400), (376, 420), (376, 512), (256, 512)], 11, 3),
    ([(430, 280), (470, 280), (470, 350), (430, 350)], [(430, 286), (480, 300), (480, 350), (430, 350)], 9, 3),
    ([(405, 350), (470, 350), (470, 512), (405, 512)], [(396, 350), (480, 350), (480, 512), (396, 512)], 9, 3),
]
# As for Gérard: a painted box, how thick the lashes are, the fold, the lashes, and where they come down to. His lids are
# a thread under his brows: then comes a patch of the skin beside them, and from where to where it goes into the shade.
CHIEF_EYES = {
    "near": ((194, 106, 234, 132), 2.2,
             [(199, 121.2), (202, 118), (205, 115), (208, 113.2), (211, 112.3), (214, 112), (217, 112.6), (220, 113.5), (223, 114.3), (225, 115.5), (227, 118), (229, 125)],
             [(199, 124), (201, 122), (203, 120.2), (205, 118.4), (207, 117.2), (209, 116.4), (211, 115.8), (213, 115.4), (216, 115.1), (219, 115.2), (222, 115.4), (224, 116), (226, 118), (228, 124.8)],
             [(199, 124), (202, 124.6), (204, 125.2), (206, 125.9), (209, 126.5), (212, 126.8), (215, 126.6), (219, 126), (222, 125.9), (225, 125.6), (228, 124.8)],
             ((199, 110, 206, 114), (209, 229))),
    "far": ((252, 112, 280, 134), 1.9,
            [(257, 120.2), (259, 119.6), (262, 118.4), (264, 117.8), (266, 117.4), (268, 117.4), (270, 118), (272, 119.4), (273.5, 121), (274.6, 126)],
            [(257, 121.4), (259, 120.9), (261, 119.9), (263, 119.3), (265, 119), (267, 119.2), (269, 119.8), (271, 121), (272.6, 122.4), (274.2, 127)],
            [(257, 121.8), (259, 123.8), (261, 125.6), (263, 127), (264.5, 127.9), (266, 127.9), (268, 127.6), (270, 127.5), (272, 127.2), (274.2, 127)],
            ((272, 115, 276, 119), (267, 254))),
}
# His irises go to the watch. The white that they leave is the white of the other side, turned round.
CHIEF_GLANCE = {
    "near": ([(203, 122), (205, 120.8), (207, 119.5), (209, 118.5), (212, 117.6), (216, 117.2), (219, 117.3), (222, 118), (224, 119.2), (225.5, 121.5), (226.3, 124.5)],
             [(203, 124.6), (205, 125.4), (207, 126.2), (210, 127), (213, 127.2), (216, 126.8), (219, 126.4), (222, 126.3), (225, 126), (226.3, 125.2)],
             lambda go: [(203.2, 203.2), (204.4, 203.8), (204.8, 224.5), (206.6 + 7.4 * go, 217.8), (207 + 7.4 * go, 207), (216.9 + 7.4 * go, 216.9), (226.2, 226.2)]),
    "far": ([(256.5, 120.6), (259, 121), (262, 120.9), (265, 120.8), (267, 121), (269, 122.2), (270.5, 124), (271.4, 126.3)],
            [(256.5, 122), (259, 124.5), (261, 126.3), (263, 127.8), (264.5, 128.7), (266, 128.6), (268, 128.2), (270, 128), (271.4, 127)],
            lambda go: [(256.5, 256.5), (258.4, 258.2), (258.8, 269.6), (258.7 + 4.2 * go, 266.4), (259.1 + 4.2 * go, 258.9), (265.7 + 4.2 * go, 265.7), (271.3, 271.3)]),
}
HUFFS = (.34, .67, 1)


def chief_welcomes(sheet, folder):
    picture = station(0)
    shape = picture.shape[:2]
    face, whistle = inked(picture, CAP_AND_FACE, 3), inked(picture, WHISTLE, 1)
    outlines = {"head": face, "whistle": whistle, "chain": curve([*CHAIN, CHAIN[0]])}
    room = patched(picture, union(shape, *outlines.values(), grow=4), BEHIND_CHIEF)
    # The frame on the wall goes on behind the peak of his cap as it is painted above it.
    room = carried_on(room, picture, 0, 32, block(287, 74, 303, 106), union(shape, face, grow=4))
    room = over(room, INK, .9 * area(shape, UNDER_CURLS, .8) * (union(shape, face, grow=2) > .02)[..., None])
    for fixed in (RING, THUMB):
        room = over(room, picture, area(shape, fixed, 1))
    room, pieces = parted(picture, room, [(picture, area(shape, outline, .6)) for outline in outlines.values()])
    for (name, outline), (paint, cut) in zip(outlines.items(), pieces):
        gone = union(shape, outline, grow=4)
        bare = gone * (cv2.erode(gone, np.ones((29, 29), np.uint8)) < .5)
        sheet.add(f"behind.{name}", room, cv2.GaussianBlur(bare, (0, 0), .8)[..., None], 0, 0)
        sheet.add(name, paint, cut, 0, 0)
    eyes_of(sheet, picture, CHIEF_EYES, CHIEF_GLANCE)
    box = 194, 138, 310, 200
    x, y = grid(box)
    lift = edges(x, y, box, 12) * smooth((y - 147) / 16)
    for nth, up in enumerate(HUFFS):
        sheet.add(f"huff.{nth}", pushed(picture, box, .05 * (x - 255) * up * lift, -3.4 * up * lift), (lift > .01)[..., None] * edges(x, y, box, 4)[..., None], *box[:2])
    if folder:
        look(folder, "chief-room", room, 2)


# ---------------------------------------------------------------- the Chief, the door

# Outlines on the last cell of the station (512 x 512): his hand and his cuff, then his sleeve. Each goes on a little
# under what covers it: the cuff in the sleeve, the sleeve in the shoulder.
POINTING = [(349, 187), (352, 185), (355, 184), (358, 183), (361, 184), (364, 183), (366, 182), (370, 181), (373, 180), (377, 178), (382, 176), (387, 174), (392, 173),
            (397, 171), (401, 170), (405, 170), (409, 170.5), (416, 169), (421, 168), (427, 166.5), (433, 165), (438, 163.5), (441.5, 162.5), (444, 163), (445.5, 165),
            (445.5, 167.5), (444, 170.5), (441.5, 173.5), (438.5, 175), (434, 176.5), (428, 178.5), (424, 180), (420, 182), (417.5, 184), (419.5, 185.5), (421, 188),
            (422.5, 191.5), (423, 195), (422, 199.5), (420, 202.5), (418.5, 204.5), (420, 207), (420.5, 210), (420.5, 213.5), (418.5, 216), (416, 218), (413, 218.5),
            (410, 216.5), (407, 216), (404.5, 218.5), (402, 219), (399.5, 218.5), (395, 219), (392, 218), (390, 215.5), (386, 216), (382, 215), (379.5, 213.5), (377, 212.5),
            (376, 215), (376, 219.5), (375.5, 223.5), (374, 226), (370, 229), (367, 231), (365.5, 232)]
IN_SLEEVE = [(359, 235), (357, 224), (356, 214), (353, 205), (350, 198), (346, 192), (342, 188)]
SLEEVE = [(233, 219), (237, 217.5), (241, 215.5), (244.5, 213.5), (248.5, 212.5), (253, 213), (256.5, 214.5), (258, 213), (261, 211), (265.5, 208.5), (270.5, 207.5),
          (276, 208), (277.5, 207), (281, 205), (286, 203), (290, 202), (295, 203), (297, 202), (302, 199.5), (309.5, 196.5), (314, 195), (320, 193), (326, 191),
          (332, 189), (338, 186.5), (344.5, 186), (348.5, 187), (351, 188.5), (354.5, 191), (358, 195), (361.5, 201), (364.5, 207), (365.5, 213.5), (366, 221),
          (365.5, 228), (365, 232), (364, 238), (362.5, 243), (356.5, 246), (350.5, 248.5), (344.5, 251.5), (335, 257), (326, 262), (317, 266.5), (308, 270.5),
          (300.5, 275), (293, 279.5), (285, 286.5), (278, 292), (270, 298), (263, 304), (258, 309)]
IN_SHOULDER = [(246, 311), (243, 296), (241, 284), (240, 272), (239, 262), (237, 250), (232, 240), (227, 231), (222, 224), (224, 218)]
# The line where the sleeve is sewn on, down to the armpit, and the cloth on this side of it.
SEAM = [(223, 216.5), (231, 219.6), (238, 224.4), (243, 231), (246.8, 239.4), (250, 249), (252, 257.6), (252.5, 265), (252.1, 273.4), (251.6, 281), (253.5, 288),
        (255.4, 296.5), (257.2, 303), (259.5, 309.6), (261, 314), (262, 322)]
SHOULDER_SIDE = [*SEAM, (244, 322), (240, 308), (238, 296), (236, 282), (236, 264), (232, 250), (226, 238), (218, 229), (213, 221), (214, 216)]
# The cord from the whistle to where it is lost in the dark of his sleeve: its middle, and the knot on it.
CORD = [(202.5, 187.1), (205.6, 187.4), (208.1, 188.5), (210.2, 190.1), (212, 193), (213.5, 196.6), (214.1, 200.8), (214.5, 204), (215.2, 207), (215.7, 211), (216.3, 215),
        (216.7, 219.1), (217.2, 227.4), (217.7, 238), (218.1, 250), (218, 259.3), (217.6, 269.3), (216.7, 277.3), (215.2, 286.3), (213.2, 293.3), (210.7, 298.3), (207.7, 302.3),
        (204.7, 304.8), (202, 305.5), (199, 305), (195.7, 303), (192.2, 299.3), (188.7, 294.3), (185.7, 288.3), (183.2, 282.3), (181.2, 277.3), (180, 272.8), (179.2, 270.3)]
# What of it goes on behind his wrist, and the wrist and the cuff that hide it.
CORD_ON = [(182.2, 280), (181.2, 277.3), (180, 272.8), (178.6, 267), (177.4, 261.5)]
WRIST = [(191, 250), (189.5, 255), (187.5, 259.5), (185, 263), (181.5, 265.8), (178.5, 268), (176.5, 270.5), (176, 273), (178.5, 277), (180, 281), (180.8, 285), (180.3, 288.5),
         (178.3, 293), (176, 297.5), (170, 291), (160, 282), (160, 250)]
BEHIND_CORD = [
    ([(204, 188), (226, 188), (226, 222), (204, 222)], [(203, 196), (240, 184), (240, 224), (207, 224)], 9, 3),
    ([(204, 218), (232, 218), (232, 300), (204, 300)], [(194, 222), (238, 222), (238, 306), (194, 306)], 9, 3),
    ([(186, 292), (224, 284), (224, 318), (186, 318)], [(178, 262), (232, 262), (232, 324), (178, 324)], 9, 3),
]
# On this side it hangs in the dark of his sleeve.
IN_THE_DARK = [(174, 266), (186, 266), (193, 292), (193, 304), (180, 300)]
# Over his arm and under it, and the sunny place beyond the door. Between them everything stands upright.
BEYOND_ARM = [
    ([(214, 190), (306, 190), (306, 240), (214, 240)], [(222, 150), (306, 150), (306, 212), (222, 218)], 14, 3),
    ([(250, 262), (312, 262), (312, 330), (250, 330)], [(262, 262), (322, 262), (322, 430), (262, 430)], 14, 3),
    ([(420, 150), (460, 150), (460, 190), (420, 190)], [(424, 138), (500, 138), (500, 220), (424, 220)], 99, 3),
    ([(394, 150), (421, 150), (421, 188), (428, 188), (428, 236), (394, 236)], [(396, 142), (423, 142), (424, 172), (500, 178), (500, 234), (396, 234)], 99, 3),
]
POST, LEAF = (304, 186, 352, 276), (350, 170, 396, 250)
# His cheek: where it is fullest, and how far round that it is stretched.
CHEEK, ROUND = (124, 184), (42, 32)
PUFFS = (.3, .6, .85, 1)
# He looks at the door from under his brows: of the far eye there is hardly more than the white.
DOOR_EYES = {
    "near": ((114, 128, 146, 150), 1.9,
             [(119.5, 141), (121, 139.5), (123, 137.2), (125.3, 135.6), (128, 134.5), (131, 134.2), (134.5, 134.4), (137, 135.2), (139.6, 138)],
             [(119.5, 142.2), (121, 141.6), (123, 139.9), (125.7, 138), (128.4, 136.6), (131, 135.8), (133.8, 135.3), (136, 135.6), (138, 136.9), (139.8, 140)],
             [(119.5, 142.2), (121, 142.2), (123.8, 142.1), (125.7, 142.4), (129.5, 142.8), (133.8, 142.5), (136, 142.3), (138, 141.7), (139.8, 140.6)],
             ((119, 132.5, 125, 135), (126, 141))),
    "far": ((154, 130, 172, 146), 1.3,
            [(158.5, 135.4), (160, 135.2), (162, 135.3), (164, 136.2), (166, 138)],
            [(158.5, 136.2), (160, 136), (162, 136.2), (164, 137), (166, 139.6)],
            [(158.5, 136.4), (160, 137.4), (162, 138.8), (164, 140), (166, 140.9)],
            ((154.5, 140, 157.5, 144.5), (167, 158))),
}


def chief_blows(sheet, folder):
    picture = station(5)
    shape = picture.shape[:2]
    hand, sleeve = inked(picture, [*POINTING, *IN_SLEEVE], 2), inked(picture, [*SLEEVE, *IN_SHOULDER], 2)
    cord = cv2.GaussianBlur(ink(np.zeros((*shape, 3), np.float32), curve(CORD), 6, (1, 1, 1), soft=0), (0, 0), .4)[..., :1]
    knot = union(shape, [(210, 202.5), (217, 201.5), (217.5, 204.5), (211, 206.5)])[..., None]
    # It hangs from where it has come out of the whistle: what is above stays as it is painted.
    cord = np.maximum(cord, knot) * smooth((np.arange(shape[0]) - 190) / 4)[:, None, None]

    gone = cv2.dilate(cord, np.ones((5, 5), np.uint8))
    bare = patched(picture, gone, BEHIND_CORD)
    _, dark = run_in(picture, gone[..., None], (0, 0, *shape[::-1]), picture.mean(2) < 45)
    bare = over(bare, dark, area(shape, IN_THE_DARK, 1.5) * (gone > .02)[..., None])
    arm = union(shape, hand, sleeve, grow=3)
    room = patched(bare, arm, BEYOND_ARM)
    for box, down in ((POST, 84), (LEAF, 80)):
        room = carried_on(room, bare, 0, down, block(*box), arm)
    # Each goes on, under what covers it, as it is where it comes out.
    behind_wrist = ink(np.zeros((*shape, 3), np.float32), curve(CORD_ON), 5, (1, 1, 1))[..., :1]
    hanging = over(picture, ink(np.tile(INK, (*shape, 1)), curve(CORD_ON), 2.4, (34, 60, 96)), area(shape, block(170, 250, 190, 279), 1.5) * (behind_wrist > .02))
    cuff = over(picture, np.roll(picture, (3, -8), (0, 1)), union(shape, sleeve)[..., None])
    room, pieces = parted(picture, room, [
        (cuff, area(shape, hand, .5)), (bare, area(shape, sleeve, .5)), (bare, area(shape, SHOULDER_SIDE, .6)),
        (hanging, np.maximum(cord, behind_wrist)), (picture, area(shape, WRIST, .5))], rim=1.7)
    sheet.add("behind.pointing", room, cv2.GaussianBlur(arm, (0, 0), .8)[..., None], 0, 0)
    sheet.add("behind.cord", room, cv2.GaussianBlur(cv2.dilate(cord, np.ones((7, 7), np.uint8)), (0, 0), .8)[..., None], 0, 0)
    for name, (paint, cut) in zip(("pointing", "sleeve", "shoulder", "cord", "wrist"), pieces):
        sheet.add(name, paint, cut, 0, 0)

    box = 76, 144, 168, 216
    x, y = grid(box)
    ax, ay = (x - CHEEK[0]) / ROUND[0], (y - CHEEK[1]) / ROUND[1]
    far = np.hypot(ax, ay)
    swell = (1 - np.clip(far, 0, 1) ** 2) ** 2 * smooth((160 - x) / 14)
    for nth, full in enumerate(PUFFS):
        taut = pushed(picture, box, 16 * ax * swell * full, 18 * ay * swell * full)
        red = (swell * full)[..., None]
        taut = taut * (1 - red * (.2, .11, -.02)) + 26 * red * smooth(1 - np.hypot(x - 112, y - 173) / 13)[..., None]
        sheet.add(f"cheek.{nth}", taut.clip(0, 255), (smooth((1 - far) / .12) * smooth((160 - x) / 6))[..., None], *box[:2])
    eyes_of(sheet, picture, DOOR_EYES, {}, "door.{}")
    if folder:
        look(folder, "door-room", room, 2)


# ---------------------------------------------------------------- what stands behind the shutter

# Outlines on the shutter's painting (1254 x 1254), its lower half: each hand as far as the foot of its fingers, then the
# fingers themselves, from left to right.
HANDS = {
    "left": ([(430, 1114), (466, 1114), (468, 1118), (472, 1123.5), (475, 1127), (480.5, 1131.5), (486, 1134.5), (491, 1137.5), (494, 1140.5), (491, 1143.5), (486, 1143.5),
              (482, 1146), (477, 1146.5), (473, 1145.5), (469, 1147), (463, 1146.5), (459, 1145.5), (455, 1145), (450, 1143.5), (447, 1142.8), (440, 1145), (433, 1145),
              (426, 1142), (423, 1135), (424, 1127), (427, 1119)], [
        [(464, 1138), (462, 1142.5), (459.5, 1146.5), (455, 1150.5), (452, 1154), (451, 1158), (450.7, 1163), (449.7, 1167), (447, 1168.5), (445, 1167.2), (444.2, 1164),
         (444.3, 1158), (445, 1153), (446.5, 1148.5), (448.5, 1146), (452, 1144), (456, 1141.5), (460, 1139)],
        [(465.5, 1136.5), (468.5, 1139.5), (471, 1144), (472.3, 1148), (472.3, 1153), (473.2, 1159), (474.3, 1165), (473.7, 1169), (471.3, 1171.5), (468.5, 1171.3), (466.3, 1169),
         (465, 1165), (464.4, 1160), (463.4, 1154), (462.5, 1149), (461.3, 1144), (462.3, 1140)],
        [(477, 1135), (480, 1136.7), (483.5, 1139.7), (487, 1142.8), (489, 1146), (490.2, 1150.5), (491.5, 1156), (492.4, 1161), (492.8, 1166), (491.8, 1169.8), (489, 1170.8),
         (486.6, 1170.2), (485, 1167.5), (483.8, 1162), (482.8, 1157), (481.8, 1152), (480, 1148), (477, 1145), (475, 1141), (475, 1137)],
        [(486, 1134.5), (489, 1135), (491.5, 1138), (495.5, 1139.9), (499, 1140.2), (501.2, 1141.7), (503, 1145), (505.5, 1149), (508.5, 1152), (511, 1156), (512, 1159),
         (510, 1160.5), (508.4, 1162), (508, 1165), (505.8, 1165.5), (503.4, 1163.8), (501.8, 1160), (500.2, 1155), (498.3, 1151), (496, 1147.3), (492, 1144.5), (488, 1142), (485.5, 1138)]]),
    "right": ([(574, 1111), (600, 1111), (604, 1116), (608, 1119.8), (611.5, 1122.5), (614, 1125.5), (620, 1127.5), (627, 1130), (633, 1133.5), (637, 1135.5), (638, 1139), (634, 1140.5),
               (630, 1139.5), (626, 1141), (621, 1141), (616, 1140), (612, 1142), (607, 1142.5), (602, 1143.5), (597, 1143), (593, 1141.5), (590, 1139.5), (588, 1137), (583, 1137.5),
               (578, 1138.5), (570, 1138), (564, 1136), (562, 1130), (564, 1124), (569, 1118)], [
        [(596, 1134.5), (597.5, 1139), (596.5, 1142.3), (593.5, 1144), (593, 1147), (593.3, 1151), (593, 1155), (591, 1157.8), (588.5, 1157.8), (586.5, 1156), (585.3, 1152),
         (584.7, 1147.5), (585, 1143), (586.3, 1139.5), (588.5, 1136.8), (592, 1134.5)],
        [(604, 1129.5), (608.5, 1130.5), (611, 1134), (613.5, 1138), (615, 1142), (616, 1147), (617.2, 1152), (617.9, 1157.5), (617, 1161.3), (614.7, 1162.7), (612.3, 1161.6),
         (610.5, 1158.5), (609.2, 1154), (608, 1149), (606.5, 1145), (603.5, 1141.5), (601.5, 1136.5), (601.5, 1132)],
        [(616, 1129), (619, 1130.5), (622.5, 1134.3), (626, 1136.3), (628.5, 1138.7), (630, 1143), (631.3, 1148), (632.3, 1153), (632.7, 1157.5), (631.6, 1160.8), (629.2, 1161.6),
         (626.8, 1160), (625.2, 1156), (624, 1151), (622.8, 1147), (620.5, 1144), (617, 1141), (614.5, 1137), (613.8, 1132)],
        [(627, 1131), (630, 1132.5), (633.5, 1135.7), (637, 1138), (639, 1142), (640.7, 1146.7), (642.2, 1150.5), (643, 1155), (642.5, 1158.3), (640, 1158.9), (637.3, 1157.2),
         (636.2, 1153), (635, 1148), (633, 1144), (630.3, 1140), (627.5, 1137), (625.5, 1134)],
        [(636, 1135), (639, 1135), (641.5, 1138), (643, 1142), (645.2, 1145.5), (645.7, 1150), (645.6, 1153.5), (643.6, 1156), (641.8, 1154), (640.6, 1149), (639, 1144.5), (637, 1140.5), (635.3, 1137.5)]]),
}
# Where each finger leaves the hand, where it bends, and where it touches the ground.
FINGERS = {
    "left": [[(460, 1141), (450.6, 1146.6), (447, 1167)], [(466.3, 1140), (468.4, 1148), (469.6, 1170)], [(477, 1141.6), (485, 1148), (490.6, 1169.4)], [(490, 1138), (500, 1142.3), (507, 1164.4)]],
    "right": [[(594, 1138.7), (587.7, 1144.4), (589, 1157.3)], [(607, 1136), (610.6, 1141.6), (615, 1161)], [(618.4, 1134.4), (625.6, 1141), (630, 1161)],
              [(627, 1133), (634, 1140), (640.6, 1157.3)], [(634, 1134.4), (640, 1137.3), (645, 1153.7)]],
}
# What they keep the light from, round them.
SHADED = {
    "left": [(418, 1111), (474, 1111), (488, 1128), (504, 1136), (518, 1150), (520, 1163), (508, 1171), (496, 1174), (474, 1175), (458, 1172), (440, 1172), (430, 1160), (416, 1148)],
    "right": [(556, 1107), (606, 1107), (618, 1122), (640, 1130), (650, 1144), (651, 1158), (644, 1163), (622, 1165), (606, 1163), (594, 1161), (578, 1158), (560, 1146), (553, 1138)],
}
# The lower edge of the shutter, and as much of the steel over their heads as is ever drawn again.
STEEL = [(330, 1115), (450, 1113.6), (500, 1112.6), (560, 1111.4), (600, 1110.2), (680, 1108.6), (760, 1107.6)]
OVER_HANDS = block(402, 1104, 662, 1120)
# Behind them, from the top down: the night under the shutter, gravel in its shade, then gravel in the light.
GROUND = [
    ([(400, 1104), (530, 1104), (530, 1137), (400, 1139)], [(370, 1116), (553, 1113), (553, 1134), (370, 1139)], 99, 3),
    ([(400, 1139), (530, 1137), (530, 1149), (460, 1152), (400, 1151)], [(370, 1136), (553, 1132), (553, 1152), (370, 1156)], 99, 3),
    ([(400, 1151), (460, 1152), (530, 1149), (530, 1180), (400, 1180)], [(470, 1145), (553, 1143), (690, 1141), (690, 1192), (560, 1192), (548, 1203), (548, 1232), (520, 1232), (520, 1200), (470, 1186)], 99, 3),
    ([(545, 1100), (660, 1100), (660, 1131), (545, 1134)], [(524, 1114), (712, 1109.5), (712, 1129), (524, 1135)], 99, 3),
    ([(545, 1134), (660, 1131), (660, 1146), (600, 1149), (545, 1148)], [(524, 1132), (712, 1127), (712, 1149), (524, 1152)], 99, 3),
    ([(545, 1148), (600, 1149), (660, 1146), (660, 1172), (545, 1172)], [(470, 1145), (553, 1143), (690, 1141), (690, 1192), (560, 1192), (548, 1203), (548, 1232), (520, 1232), (520, 1200), (470, 1186)], 99, 3),
]
# The second hand goes out of sight, and the ground it stood on is seen whole: it is laid in one piece, from where the
# same light falls on the same gravel further left, and this far from there.
SECOND_GROUND, FROM_LEFT = [(540, 1134), (670, 1130), (670, 1180), (540, 1180)], (245, -6)
# In shade this deep the gravel cannot be told any more.
DEEP = .4
# How far before and behind where a finger rests its nail ploughs the gravel.
PLOUGHED = (7.6, -7)


def shaded(picture, room, hands, around):
    """How much of the light of the ground the hands take, as a cover of ink. What is fine in it is the gravel's own, but
    for the deepest of it, which has no gravel left: there it is as dark as it is painted."""
    free = (hands < .02)[..., None].astype(np.float32)
    away = room - INK
    lost, light = ((room - picture) * away).sum(2, keepdims=True) * free, (away ** 2).sum(2, keepdims=True) * free
    near, far = (cv2.GaussianBlur(lost, (0, 0), size) / np.maximum(cv2.GaussianBlur(light, (0, 0), size), 1) for size in (1.6, 6))
    known = smooth(cv2.GaussianBlur(free, (0, 0), 1.6) / .3)
    share = (known * near + (1 - known) * far).clip(0, .85)
    share = (share * smooth((share - .08) / .2))[..., None] * around
    painted = ((room - picture) / np.maximum(away, 8)).max(2, keepdims=True).clip(0, .97) * free
    return np.where(share > DEEP, np.maximum(share, painted), share)


def stamped(picture, hole, only, by):
    """The `hole`, in one part of the painting, filled with what lies `by` so far from it, which takes its tone from what it is laid beside."""
    laid = cv2.warpAffine(picture, np.float32([[1, 0, by[0]], [0, 1, by[1]]]), picture.shape[1::-1], borderMode=cv2.BORDER_REPLICATE)
    hole = (hole.reshape(*hole.shape[:2], 1) * only).astype(np.float32)
    ys, xs = np.nonzero(hole[..., 0] > .02)
    box = xs.min() - 14, ys.min() - 14, xs.max() + 15, ys.max() + 15
    _, tone = run_in(picture - laid + 128, hole, box, hole[..., 0] < .02, soft=4)
    toned = laid.copy()
    toned[box[1]:box[3], box[0]:box[2]] += tone - 128
    return over(picture, toned.clip(0, 255), np.maximum(cv2.GaussianBlur(hole, (0, 0), 1.2)[..., None], hole).clip(0, 1))


def waved(rng, across, size):
    """Chance as a hand has it, -1 to 1: one value for each column, and none far from the next."""
    line = cv2.GaussianBlur(rng.standard_normal((1, across)).astype(np.float32), (0, 0), size)
    return line / np.abs(line).max()


def doubled(sheet, name, paint, cover, left, top):
    """A piece kept twice as large as it was painted: when you bend down the painting is shown at that size."""
    twice = lambda picture: cv2.resize(picture, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    held = twice(cover).clip(0, 1)[..., None]
    sheet.add(name, np.where(held > 1e-3, twice(paint * cover) / np.maximum(held, 1e-3), 0).clip(0, 255), held, left, top, 2)


def ploughed(ground, root, tip, seed):
    """What a nail leaves in the gravel: a shallow groove as wide as the nail, darker than what lies round it and the more
    so near the hand, and the small stones it pushed aside."""
    rng = np.random.default_rng(seed)
    (ux, uy), (tx, ty) = np.subtract(tip, root) / np.hypot(*np.subtract(tip, root)), tip
    first, last = ((tx + ux * far, ty + uy * far) for far in PLOUGHED)
    left, right = int(min(first[0], last[0])) - 7, int(max(first[0], last[0])) + 8
    detail = Detail(ground, left, int(last[1]) - 4, right, int(first[1]) + 5)
    long = PLOUGHED[0] - PLOUGHED[1]
    at, off = (detail.x - last[0]) * ux + (detail.y - last[1]) * uy, (detail.x - last[0]) * uy - (detail.y - last[1]) * ux
    nth = (at / long * 199).clip(0, 199).astype(int)
    off = off - .7 * waved(rng, 200, 30)[0][nth]
    half = (1.75 + .6 * waved(rng, 200, 11)[0][nth]) * smooth((long + .5 - at) / 5) ** .7
    grain = cv2.GaussianBlur(rng.standard_normal(detail.x.shape).astype(np.float32), (0, 0), 9)
    grain = smooth(.5 + .5 * grain / grain.std())
    deep = smooth((half - np.abs(off)) / 1.3 + .4) * smooth(at / 2) * (.35 + .65 * smooth((long - at) / 9))
    # The lamp of the yard is low on the right: that wall of the groove is the dark one.
    wall = smooth(1 - np.abs(off + .8 * half) / .7) * deep
    paint = np.broadcast_to(np.float32((30, 34, 42)), (*detail.x.shape, 3))
    cover = np.maximum(deep * (.55 + .3 * grain), .85 * wall)
    gravel = detail.paint.reshape(-1, 3)
    gravel = gravel[np.argsort(gravel.mean(1))][int(.6 * len(gravel)):int(.93 * len(gravel))]
    for _ in range(8):
        s, side, size = rng.uniform(.5, long - .5), rng.choice((-1, 1)), rng.uniform(.7, 1.3)
        aside = side * rng.uniform(2.3, 3.4) * (1 - .3 * s / long)
        x, y = last[0] + ux * s + uy * aside, last[1] + uy * s - ux * aside
        stone = lambda down: smooth(1.5 * (1.3 - np.hypot((detail.x - x) / (1.4 * size), (detail.y - y - down) / size)))
        colour = gravel[rng.integers(len(gravel))]
        paint, cover = over(paint, INK, .6 * stone(.6)[..., None]), np.maximum(cover, .6 * stone(.6))
        paint, cover = over(paint, colour, stone(0)[..., None]), np.maximum(cover, .8 * stone(0))
    return detail, paint, cover


def lay_steel(sheet, name, picture, edge, where, left, top):
    """The steel itself, down to just below its `edge`, to be laid over whatever goes back behind it."""
    shape = picture.shape[:2]
    (first, _), (last, _) = edge[0], edge[-1]
    below = area(shape, [(x - left, y - top + .8) for x, y in [*edge, (last, 1e4), (first, 1e4)]], .4)
    doubled(sheet, name, picture, (1 - below) * area(shape, [(x - left, y - top) for x, y in where], 0), left, top)


def hands_claw(sheet, folder):
    painting = read(ASSETS / "garage-shutter.webp")
    left, top, right, bottom = 290, 1080, 760, 1254
    picture = painting[top:bottom, left:right]
    shape = picture.shape[:2]
    here = lambda points: [(x - left, y - top) for x, y in points]
    closed = lambda outline: curve(here([*outline, outline[0]]))
    under_steel = area(shape, here([*STEEL, (760, 1254), (330, 1254)]), .4)
    hole = lambda outlines, grow=0: union(shape, *outlines, grow=grow) * (under_steel[..., 0] > .5)
    places = [(here(only), here(ask), deep, half) for only, ask, deep, half in GROUND]
    # The ground without them, to tell their shade from the gravel it falls on; then the same gravel out of their shade.
    second = area(shape, here(SECOND_GROUND), 2)
    mend = lambda ground, gone: stamped(patched(ground, gone, places), gone, second, FROM_LEFT)
    bare = mend(picture, hole([here(around) for around in SHADED.values()]))
    shade = np.max([shaded(picture, bare, hole([closed(outline) for outline in (palm, *fingers)], 1), area(shape, here(SHADED[side]), 2.5))
                    for side, (palm, fingers) in HANDS.items()], 0)
    # In deep shade nothing is left of the gravel: it is mended there as it is under the hands.
    hands = np.maximum(hole([closed(outline) for palm, fingers in HANDS.values() for outline in (palm, *fingers)], 2), (shade[..., 0] > DEEP) * 1.)
    lit = np.where(hands[..., None] > .02, picture, ((picture - shade * INK) / (1 - shade)).clip(0, 255))
    room = mend(lit, hands)
    # Where the shade ends nobody has drawn a line: the edge goes up and down as it does between the hands.
    x, y = grid((0, 0, right - left, bottom - top))
    edge = np.interp(x[0], *np.array(here([(400, 1151), (460, 1152), (545, 1148), (600, 1149), (660, 1146)])).T)[None]
    rough = pushed(room, (0, 0, right - left, bottom - top), 0 * x, 2.2 * waved(np.random.default_rng(4), x.shape[1], 4) * smooth(1 - np.abs(y - edge) / 9))
    room = over(room, rough, cv2.GaussianBlur(hands, (0, 0), 1.5)[..., None])
    if folder:
        look(folder, "gravel", np.vstack([bare, room, np.repeat(shade * 255, 3, 2)]), 4)
    for nth, (side, (palm, fingers)) in enumerate(HANDS.items()):
        dark = shade * area(shape, here(block(*((400, 1080, 536, 1200) if side == "left" else (536, 1080, 680, 1200)))), 0)
        covers = [area(shape, closed(palm), .9) * under_steel]
        for outline, (root, joint, tip) in zip(fingers, FINGERS[side]):
            (rx, ry), (jx, jy), (tx, ty) = here([root, joint, tip])
            whole = area(shape, closed(outline), .5)
            along = lambda ax, ay, bx, by, x0, y0: ((x - x0) * (bx - ax) + (y - y0) * (by - ay)) / np.hypot(bx - ax, by - ay)
            first, last = along(rx, ry, jx, jy, rx, ry), along(jx, jy, tx, ty, jx, jy)
            covers += [whole * smooth((first + 3) / 4)[..., None] * smooth((4.5 - last) / 3)[..., None], whole * smooth((last + 3) / 3)[..., None]]
        # Their shade is ink, and what the painter put in it where it is deep.
        held = hole([closed(outline) for outline in (palm, *fingers)], 1)[..., None]
        ink_of = np.where((dark > .25) & (held < .5), ((picture - (1 - dark) * room) / np.maximum(dark, .25)).clip(0, 255), INK).astype(np.float32)
        _, pieces = parted(picture, over(room, ink_of, dark), [(picture, cover) for cover in covers], rim=1.7, one_skin=True)
        gone = np.maximum(union(shape, *(closed(outline) for outline in (palm, *fingers)), grow=3), smooth(dark[..., 0] / .03)) * under_steel[..., 0]
        doubled(sheet, f"ground.{side}", room, cv2.GaussianBlur(gone, (0, 0), .8)[..., None] * under_steel, left, top)
        doubled(sheet, f"{side}.shade", ink_of, dark, left, top)
        names = ["palm", *(f"{n}.{part}" for n in range(len(fingers)) for part in ("root", "tip"))]
        for name, (paint, cut) in zip(names, pieces):
            doubled(sheet, f"{side}.{name}", paint, cut, left, top)
        for n, (_, joint, tip) in enumerate(FINGERS[side]):
            detail, paint, cover = ploughed(room, *here([joint, tip]), 10 * nth + n)
            detail.left, detail.top = detail.left + left, detail.top + top
            detail.add(sheet, f"{side}.{n}.furrow", paint, cover)
    lay_steel(sheet, "over.hands", over(picture, room, under_steel), STEEL, OVER_HANDS, left, top)
    return {"fingers": FINGERS}


# His boot on the upper half of the painting, down to the lower lip of its sole: what is black under that is its shade.
BOOT = [(546.6, 484), (518.5, 485), (517.3, 488.5), (516.6, 491), (517, 494), (517.6, 497), (516.5, 499.5), (514.5, 502.5), (512.7, 505), (511.3, 508), (509.8, 509.5), (506.5, 511.2),
        (503.6, 513.8), (501.8, 517), (500.9, 520.5), (500.3, 523.5), (499.7, 526), (501.5, 528), (505, 528.3), (510, 528.5), (515, 529), (520, 529.7), (526, 530.4), (532, 530.3),
        (536.5, 528.6), (538.9, 526), (539.6, 523.4), (542.5, 523.4), (545.5, 522.4), (547.6, 521), (548.2, 518), (548, 512), (547.6, 506), (547, 500.5), (545.8, 497), (546.6, 493), (546.8, 488)]
# The lower edge of the shutter over his boots.
STEEL_OVER_BOOTS = [(470, 485.4), (490, 484.8), (520, 483.9), (548, 483.3), (560, 483.1), (640, 480.8)]
OVER_BOOT = block(492, 478, 572, 490)
# The dark goes on behind it: under its sole, and under the steel.
UNDER_STEEL = [(504, 480), (552, 480), (552, 486), (520, 487), (504, 487.3)]
SOLE = [(480, 526), (499.7, 526.3), (501.5, 528), (505, 528.3), (510, 528.5), (515, 529), (520, 529.7), (526, 530.4), (532, 530.3), (536.5, 528.6), (541, 526), (560, 526)]
UNDER_SOLE = [(499.4, 527), (500.4, 521), (506, 519), (520, 520.5), (534, 521), (541, 518), (540, 525), (536, 529.5), (528, 531), (514, 530), (504, 529.5)]
BEHIND_BOOT = [
    ([(496, 482), (526, 482), (526, 514), (496, 514)], [(496, 489), (513, 489), (513, 496), (508, 503), (504, 508), (496, 511)], 8, 2),
    ([(494, 508), (526, 508), (526, 534), (494, 534)], [(484, 511), (499, 511), (498, 524), (496, 526), (484, 527)], 8, 2),
]


def boot_taps(sheet, folder):
    painting = read(ASSETS / "garage-shutter.webp")
    left, top, right, bottom = 470, 470, 640, 550
    picture = painting[top:bottom, left:right]
    shape = picture.shape[:2]
    here = lambda points: [(x - left, y - top) for x, y in points]
    boot = curve(here([*BOOT, BOOT[0]]))
    stays = area(shape, here([*SOLE, (560, 560), (480, 560)]), .4)
    room = patched(picture, union(shape, boot, grow=1) * (stays[..., 0] < .5), [(here(only), here(ask), deep, half) for only, ask, deep, half in BEHIND_BOOT])
    room = over(room, INK, np.maximum(area(shape, here(UNDER_SOLE), .8) * (1 - stays), area(shape, here(UNDER_STEEL), .6)))
    room, [(paint, cut)] = parted(picture, room, [(picture, area(shape, boot, .6))])
    gone = union(shape, boot, grow=3)
    # It is seen no further in than the toe rises, and not at all where the heel stays.
    bare = gone * (cv2.erode(gone, np.ones((19, 19), np.uint8)) < .5)
    bare[:, 538 - left:] = 0
    bare[:485 - top] = 0
    doubled(sheet, "behind.boot", room, cv2.GaussianBlur(bare, (0, 0), .8)[..., None], left, top)
    doubled(sheet, "boot", paint, cut, left, top)
    lay_steel(sheet, "over.boot", picture, STEEL_OVER_BOOTS, OVER_BOOT, left, top)
    if folder:
        look(folder, "boot-room", room, 8)


PAGES = {"mechanic": (gerard_stops,), "mechanic-bill": (gerard_bills,), "chief": (chief_welcomes, chief_blows), "shutter": (hands_claw, boot_taps)}


def main(*asked):
    folder = None
    if "--look" in asked:
        at = asked.index("--look")
        folder, asked = Path(asked[at + 1]), asked[:at] + asked[at + 2:]
    for page in asked or PAGES:
        sheet, more = Sheet(1024), {}
        for cut in PAGES[page]:
            more.update(cut(sheet, folder) or {})
        pixels, _, _ = published(f"{page}-alive", sheet, LAYOUT, page, 88, ASSETS, more)
        if folder:
            look(folder, f"{page}-alive", pixels)


if __name__ == "__main__":
    main(*sys.argv[1:])
