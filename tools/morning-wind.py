#!/usr/bin/env python3
"""The garden of the morning after, cut into what a wind moves.

    python tools/morning-wind.py [--look <dir>]

`plate_morning_base` is the garden behind the report that is read after each night, and `morning_strip` what the Mower
leaves of its tall grass from his night on. Neither is painted again nor changed. A plant that is only cut out and turned
shows twice, once where it is painted and once where it goes, so what moves is taken apart instead:

- each blade the light catches is lifted off the dark floor between the others, which runs in under it with a grass of
  its own: a blade that leaves uncovers more grass, not a smear;
- the blades are shared out between tufts: from the feet listed below one goes up along the light, and a blade belongs to
  the foot it is reached from first. Where two tufts meet, both fade, and one laid over the other they are whole again;
- twigs, leaves and flowers are drawn round, and how far what is behind shows through their edge is read in the colours.

What is lifted, laid back where it was, is the painting to the last shade. The pieces are in two sheets of
`public/assets/sprites/`: `morning_wind` for every morning, and `morning_wind_tall` for the grass that the strip takes
away. `src/render/morning-wind.json` says where each piece is in its sheet and on the painting, where it holds (`roots`),
and which ones stand so near a thing the night may have left that they must not move over it (`beside`). `--look` also
writes pictures to check by eye: the painting put together again, and what is under the pieces.
"""
import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import MANIFEST, Sheet, look, published, smooth  # noqa: E402
from retouch import ROOT, area, over, read, sewn  # noqa: E402

PLATES = ROOT / "public/assets/plates"
LAYOUT = ROOT / "src/render/morning-wind.json"
H, W = 853, 1280
# The rows and columns of the plate that the slow push into it ever shows.
SEEN = 0, 70, 1250, 780
# What a night may leave in this painting, each thing a layer with its own place on it.
THINGS = ["hooves", "net", "horn", "lamp", "barrier", "gate", "strip", "machine", "paws", "lectern", "one_arm"]

# ---------------------------------------------------------------- the tall grass, on plate_morning_base

# The field, short of the fence and of the plants at its foot, and the way the Mower takes through it.
FIELD = [(395, 645), (440, 645), (474, 634), (492, 620), (506, 604), (526, 594), (538, 577), (546, 579), (550, 592), (566, 590), (577, 570), (586, 574), (590, 582), (604, 568), (604, 520), (612, 502), (644, 490), (690, 478), (740, 454), (800, 444), (850, 444), (900, 480), (930, 500), (1000, 500), (1060, 480), (1140, 540), (1150, 600), (1130, 690), (1080, 696), (1000, 700), (940, 760), (900, 780), (860, 772), (830, 790), (440, 790), (395, 720)]
LAWN = [(470, 810), (496, 776), (560, 700), (590, 664), (622, 622), (660, 577), (700, 527), (745, 480), (790, 430), (806, 405), (905, 405), (900, 440), (880, 470), (850, 492), (820, 505), (780, 550), (745, 590), (716, 630), (680, 680), (640, 725), (600, 776), (575, 810)]
# A plant with dark leaves in the middle of the tall grass: the strip takes it away.
PLANT = [(540, 800), (545, 750), (572, 742), (600, 756), (606, 800)]
# The feet of the tufts: from x to x, at y. First those of every morning.
FEET = [
    (602, 622, 545), (628, 648, 546), (654, 672, 540), (660, 676, 520),
    (520, 532, 646), (537, 549, 646), (552, 563, 652), (566, 580, 648), (527, 539, 688), (547, 557, 692),
    (396, 428, 667), (432, 466, 665), (452, 478, 706), (486, 512, 700), (470, 498, 742),
    (758, 772, 696), (774, 792, 676), (799, 812, 674), (820, 832, 674), (836, 852, 674), (862, 882, 674), (905, 934, 694),
    (806, 824, 746), (832, 850, 750), (856, 876, 748), (876, 898, 744), (812, 836, 612), (846, 866, 622), (870, 896, 612),
    (700, 712, 780), (716, 732, 778), (740, 760, 778), (700, 724, 742), (734, 760, 738), (770, 792, 722),
    (940, 960, 690), (968, 990, 690), (1000, 1016, 690), (1024, 1044, 700), (1052, 1070, 694), (1078, 1096, 690), (1104, 1122, 688),
    (900, 910, 624), (924, 944, 630), (952, 972, 628), (978, 1000, 626), (1008, 1028, 634), (1036, 1056, 628), (1064, 1084, 634), (1092, 1112, 630), (1118, 1136, 640),
]
# Then along the strip, once it is mown.
MOWN = [
    (590, 603, 644), (560, 570, 682), (506, 530, 722), (612, 630, 600), (640, 656, 566), (684, 700, 500),
    (686, 699, 700), (701, 709, 696), (715, 723, 692), (730, 742, 700), (745, 755, 700), (764, 780, 606), (784, 806, 608),
    (632, 646, 782), (655, 665, 784), (672, 684, 784), (668, 690, 738),
]
# And where it will be, before.
TALL = [
    (584, 600, 652), (604, 620, 654), (630, 646, 640), (646, 662, 676), (668, 684, 684), (700, 712, 694), (716, 728, 692), (732, 744, 702), (746, 756, 700),
    (562, 576, 690), (580, 598, 700), (602, 620, 704), (624, 642, 716), (650, 672, 722), (676, 698, 722), (668, 690, 640), (692, 712, 650),
    (518, 540, 752), (546, 562, 744), (568, 588, 740), (610, 622, 766), (630, 644, 784), (650, 662, 784), (668, 684, 784), (500, 518, 776), (474, 494, 776),
    (700, 716, 594), (720, 740, 600), (744, 762, 566), (766, 782, 600), (784, 806, 604), (784, 804, 560), (808, 830, 558), (640, 656, 596), (664, 688, 598), (612, 632, 594), (580, 600, 600),
    (690, 712, 548), (716, 738, 544), (680, 700, 510), (704, 724, 508), (734, 756, 520), (760, 784, 524), (790, 812, 514), (816, 838, 520), (700, 720, 480), (736, 756, 486), (766, 786, 484), (796, 818, 482), (824, 846, 480),
]
# How far up the light a tuft is followed: it has wholly let go at the second.
REACH = 50, 60
# How much of its height a tuft is held by: down there a blade hardly goes aside, and the next tufts hide it. It is not cut out.
HELD = .22
# Even, dark grass of the same painting: what shows between two blades that lean apart is drawn from there.
EVEN = [(566, 556, 652, 596), (640, 574, 706, 606)]


def strokes(picture):
    """How much of each pixel is a stroke of light, 0 to 1, and not the dark floor round it."""
    tone = cv2.cvtColor(picture / 255, cv2.COLOR_BGR2Lab)
    light = tone[..., 0] + .5 * tone[..., 2]
    floor = cv2.erode(cv2.GaussianBlur(light, (0, 0), .8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    stands = light - cv2.GaussianBlur(floor, (0, 0), 6)
    crest = cv2.GaussianBlur(cv2.dilate(stands, np.ones((3, 3))), (0, 0), .8)
    return smooth((stands / np.maximum(crest, 1) - .35) / .45) * smooth((crest - 9) / 9)


def flowers(picture, where):
    """The white, yellow and pink heads in the grass, whole."""
    hue, full, bright = np.moveaxis(cv2.cvtColor(picture.clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2HSV).astype(np.float32), 2, 0)
    heads = (bright > 165) & (full < 118) | (bright > 165) & (full > 150) & (hue > 19) & (hue < 30) | ((hue > 160) | (hue < 8)) & (bright > 120) & (full > 50)
    count, petals, sizes, _ = cv2.connectedComponentsWithStats((heads & where).astype(np.uint8), connectivity=8)
    petals = np.isin(petals, [i for i in range(1, count) if sizes[i, cv2.CC_STAT_AREA] >= 5]).astype(np.uint8)
    return cv2.GaussianBlur(cv2.dilate(petals, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))).astype(np.float32), (0, 0), .7)


def rimmed(picture, lifted, light=False):
    """What is lifted, with the dark line drawn round it, and the `light` one too where there is one: left behind, they would show where the piece has been."""
    near = cv2.GaussianBlur(cv2.dilate((lifted > .5).astype(np.float32), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))), (0, 0), .6)
    off = (run(picture, near < .1 if light else lifted < .1, (2, 3.5, 6, 12, 24)) - picture).mean(2)
    return np.maximum(lifted, smooth(((np.abs(off) if light else off) - 10) / 16) * smooth((near - .2) / .6)).astype(np.float32)


def climbed(light, feet, shut):
    """From the feet up along the strokes of `light`: how far each pixel is, and which foot it is reached from first. Nothing goes into what is `shut`."""
    x0, y0, x1, y1 = 380, 420, 1180, 800
    light, shut = light[y0:y1, x0:x1], shut[y0:y1, x0:x1]
    h, w = light.shape
    at = np.arange(h * w).reshape(h, w)
    price = .35 + 6 * (1 - light) ** 2 + 1000 * shut
    starts, ends, costs = [], [], []
    # A blade grows up: to come down it costs twice as much.
    for dy, dx, steep in ((-1, 0, 1), (-1, 1, 1), (-1, -1, 1), (0, 1, 1.3), (0, -1, 1.3), (1, 0, 2.2), (1, 1, 1.9), (1, -1, 1.9)):
        a = at[max(0, -dy):h - max(0, dy), max(0, -dx):w - max(0, dx)]
        b = at[max(0, dy):h - max(0, -dy), max(0, dx):w - max(0, -dx)]
        starts.append(a.ravel()), ends.append(b.ravel()), costs.append(price.ravel()[b.ravel()] * np.hypot(dx, dy) * steep)
    ways = coo_matrix((np.concatenate(costs), (np.concatenate(starts), np.concatenate(ends))), shape=(h * w, h * w)).tocsr()
    owner = {at[y - y0, x - x0]: n for n, (left, right, y) in feet.items() for x in range(left, right + 1)}
    far, _, source = dijkstra(ways, directed=True, indices=list(owner), min_only=True, return_predecessors=True, limit=90)
    lot = np.full(h * w, -1)
    lot[list(owner)] = list(owner.values())
    length, lots = np.full((H, W), 1e9, np.float32), np.full((H, W), -1)
    length[y0:y1, x0:x1] = far.reshape(h, w)
    lots[y0:y1, x0:x1] = np.where(source >= 0, lot[source], -1).reshape(h, w)
    return length, lots


def shared_out(picture, field, feet, held, whole):
    """What is lifted of the field, 0 to 1, and the tuft each pixel goes to. `held` is how much others have of it, and where they hold a part only, `whole` is how much there is to lift."""
    light = strokes(picture) * field
    length, lots = climbed(light, feet, held > .9)
    lifted = light * smooth((REACH[1] - length) / (REACH[1] - REACH[0]))
    heads = flowers(picture, field > .3) * (length < REACH[1])
    # The head of a flower is one thing: it goes whole to the tuft that has most of it.
    count, bunch = cv2.connectedComponents(cv2.dilate((heads > .3).astype(np.uint8), np.ones((5, 5), np.uint8)), connectivity=8)
    for n in range(1, count):
        here = (bunch == n) & (heads > .2) & (lots >= 0)
        if here.any():
            lots[here] = np.bincount(lots[here]).argmax()
    lifted = np.maximum(lifted, np.where(lots >= 0, heads, 0))
    rows = np.arange(H)[:, None]
    for n, (_, _, foot) in feet.items():
        mine = lots == n
        stands = np.flatnonzero((mine & (lifted > .3)).any(1))
        held_at = foot - HELD * max(0, foot - stands.min()) if stands.size else foot
        lifted[mine] *= np.broadcast_to(smooth((held_at + 5 - rows) / 5), (H, W))[mine]
        # A speck far from everything else of its tuft is no blade: it stays on the floor.
        count, bits, sizes, _ = cv2.connectedComponentsWithStats((mine & (lifted > .12)).astype(np.uint8), connectivity=8)
        specks = [i for i in range(1, count) if sizes[i, cv2.CC_STAT_AREA] < 16]
        lifted[np.isin(bits, specks) & mine] = 0
        lifted[mine & (cv2.dilate((bits > 0).astype(np.uint8), np.ones((3, 3), np.uint8)) == 0)] = 0
        lots[mine & (rows > held_at + 5)] = -1
    # The dark line round a blade goes with that blade, whichever foot is nearer.
    _, (ys, xs) = distance_transform_edt(lifted < .5, return_indices=True)
    lined = rimmed(picture, lifted)
    lifted, lots = lined, np.where(lined > lifted + .02, lots[ys, xs], lots)
    halved = (held > .03) & (held <= .9) & (whole > held)
    _, (ys, xs) = distance_transform_edt(lots < 0, return_indices=True)
    lifted, lots = np.where(halved, whole, lifted), np.where(halved, lots[ys, xs], lots)
    lifted = 1 - (1 - np.minimum(lifted, .996)) / (1 - np.minimum(held, .99))
    lifted[(lifted < .03) | (held > .9) | (lots < 0)] = 0
    return lifted.astype(np.float32), np.where(held > .9, -1, lots)


def tufts(picture, field, feet, held, whole):
    """The cover of each tuft of a field (see `shared_out`)."""
    lifted, lots = shared_out(picture, field, feet, held, whole)
    spread = cv2.GaussianBlur((lots >= 0).astype(np.float32), (0, 0), .9) + 1e-6
    covers = {}
    for n in sorted(np.unique(lots[lifted > .1]), key=lambda n: feet[n][2]):
        share = np.clip(cv2.GaussianBlur((lots == n).astype(np.float32), (0, 0), .9) / spread, 0, 1)
        # Two halves laid one over the other let a quarter through: the shares are of what is let through.
        cover = np.where(lifted > 0, 1 - (1 - np.minimum(lifted, .996)) ** share, 0)
        if (cover > .3).sum() > 30:
            covers[int(n)] = cover.astype(np.float32)
    return covers


# ---------------------------------------------------------------- taken apart

def run(picture, known, reaches):
    """The colours of what is `known` carried on into the rest: the nearest first, and farther away only what is still empty."""
    weight = known.astype(np.float32)
    out, done = np.zeros_like(picture), np.zeros_like(weight)
    for reach in reaches:
        share = cv2.GaussianBlur(weight, (0, 0), reach)
        here = np.clip(share / .1, 0, 1) * (1 - done)
        out += cv2.GaussianBlur(picture * weight[..., None], (0, 0), reach) / (share[..., None] + 1e-6) * here[..., None]
        done += here
    return out / (done[..., None] + 1e-6)


def grain(plate):
    """The drawing of even, dark grass without its light, as large as the plate. What is lit in it is held back: this is what stands in the shade."""
    drawn = plate - cv2.GaussianBlur(plate, (0, 0), 5)
    half = sewn(drawn + 128, EVEN, 380, 450, block=30, lap=9, seed=3, tries=260) - 128
    half = np.where(half > 0, half * .45, half * .9)
    out = np.zeros_like(plate)
    out[420:800, 380:1280] = np.hstack([half, half[:, ::-1]])
    return out


def stepped(cover, steps=8):
    """A cover in a few steps: they are enough for an edge, and weigh half as much as all of them."""
    return np.round(cover * steps) / steps


class Cut:
    """A piece of a painting, no larger than it is: where it was, what it covers, its paint, and where it holds. A tuft is `alike` its neighbours: what they have in common is of one colour."""

    def __init__(self, cover, root, alike=False):
        # The paint makes up for what the steps of the cover are off.
        cover = stepped(cover)
        ys, xs = np.nonzero(cover > 0)
        self.box = np.s_[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        self.left, self.top, self.cover, self.root = int(xs.min()), int(ys.min()), cover[self.box][..., None].astype(np.float32), root
        self.alike, self.paint = alike, None


class Parted:
    """A painting taken apart: the cuts, from the lowest to the topmost, and the floor under them. Laid back, they are the painting."""

    def __init__(self, picture, cuts, drawing=None, fixed=()):
        """`fixed` are cuts that are painted already, and keep their paint."""
        self.picture, self.cuts, self.fixed = picture, cuts, set(fixed)
        self.seen = np.ones((H, W, 1), np.float32)
        for name in reversed(cuts):
            cut = cuts[name]
            if name not in self.fixed:
                cut.paint = self.painted(cut)
            self.seen[cut.box] *= 1 - cut.cover
        self.floor = self.under(drawing)
        # The floor may not make up for much of what is off: it would show there once the piece has gone. It takes what the paint of the cuts cannot.
        low, high = self.floor - 9, self.floor + 9
        self.settle(1, 1)
        self.floor = self.floor.clip(low, high)
        for _ in range(3):
            self.settle(0, 1)
        self.settle(1, 0)

    def painted(self, cut):
        """The paint of a cut, carried on over its soft rim and under what lies over it: that is not its own colour."""
        picture, above = self.picture[cut.box], self.seen[cut.box]
        sure = (cut.cover > .8) & (cut.alike | (above > .9))
        if not sure.any():
            return picture.copy()
        return np.where(sure, picture, run(picture, sure[..., 0], (.9, 1.6, 3, 6, 12)))

    def under(self, drawing):
        """Through a soft rim the floor is half seen already, and it is never taken for lighter than the painting was there. Farther in, it is what is round it."""
        lifted = 1 - self.seen
        blades = np.zeros_like(self.picture)
        for cut in self.cuts.values():
            blades[cut.box] = over(blades[cut.box], cut.paint, cut.cover)
        through = np.minimum(((self.picture - blades) / np.maximum(self.seen, .2)).clip(0, 255), self.picture + 6)
        floor = run(through, (lifted[..., 0] <= .3) * self.seen[..., 0] ** 2, (1.2, 2, 3.5, 6, 12, 24))
        if drawing is not None:
            floor = .6 * cv2.GaussianBlur(floor, (0, 0), 1.5) + .4 * floor + drawing
        return np.where(lifted > 0, over(through, floor.clip(0, 255), smooth(lifted / .3)), self.picture).astype(np.float32)

    def laid(self):
        out = self.floor.copy()
        for cut in self.cuts.values():
            out[cut.box] = over(out[cut.box], cut.paint, cut.cover)
        return out

    def settle(self, floor, paint):
        """What is still off from the painting goes to the floor and to the paint of the cuts, by as much as one sees of each."""
        left = self.picture - self.laid()
        above, weights = np.ones((H, W, 1), np.float32), {}
        for name in reversed(self.cuts):
            cut = self.cuts[name]
            if name not in self.fixed:
                weights[name] = cut.cover * above[cut.box]
            above[cut.box] = above[cut.box] * (1 - cut.cover)
        whole = floor * above ** 2
        for name, weight in weights.items():
            whole[self.cuts[name].box] += paint * weight ** 2
        share = left / np.maximum(whole, 1e-3)
        if floor:
            # Under what hides it all but wholly, the floor cannot make up for anything.
            self.floor = np.where(self.seen < 1, self.floor + share * above * (above > .2), self.picture).clip(0, 255).astype(np.float32)
        if paint:
            for name, weight in weights.items():
                cut = self.cuts[name]
                cut.paint = (cut.paint + share[cut.box] * weight).clip(0, 255).astype(np.float32)


# ---------------------------------------------------------------- what hangs and what stands alone, on the same painting

# The end of the oak's bough, all dark before the pale valley. It turns about the place where it leaves the limb.
BOUGH = (112, 82), [(110, 60), (212, 60), (212, 100), (207, 112), (172, 120), (150, 106), (136, 102), (118, 100), (110, 88)]
# Its lower twig, which goes on behind two of its leaves, and its leaves: where each holds, and a line drawn at large round it.
BOUGH_TWIG = [(151, 91.5), (157, 92.5), (165, 92.5), (172, 94), (182, 95)]
BOUGH_LEAVES = {
    "leaf-n": ((128.5, 88.5), [(120, 88), (136, 88), (137, 101), (120, 101)]),
    "leaf-o": ((166, 81), [(161, 79.5), (171.5, 79.5), (175, 86), (174, 90.5), (170, 92.5), (166, 97.5), (164.5, 96.5), (163, 101), (153, 105), (152, 94), (156.5, 88), (161, 88)]),
    "leaf-p": ((171, 96), [(164.5, 96.5), (176, 96), (181, 101), (181, 109), (177, 110.5), (172, 118), (167, 110.5), (163, 110), (163, 102)]),
    "leaf-q": ((177.5, 87), [(176, 60), (212, 60), (212, 100), (207, 112), (184, 112), (178.5, 104), (177.5, 97), (177.5, 84)]),
}
# The twigs of the trunk and their leaves, those of the ivy on the fence, and the yellow ones over it: where each holds, and a line close round it.
LEAVES = {
    "twig-a": ((40.5, 149.5), [[(39, 148), (47, 146.5), (52, 145.5), (47, 144), (46, 142.5), (51, 143.5), (57, 144.5), (60, 144), (62, 142.5), (61, 139), (61, 135), (63.5, 132), (67.5, 132.5), (70, 131), (74, 132.5), (76, 136.5), (73.5, 140), (71.5, 142.5), (67, 143.5), (72, 144), (77, 145), (79, 146), (77.5, 148), (72, 148.5), (69.5, 147.5), (66.5, 146.5), (60, 146.5), (54, 148), (48, 150), (43, 151), (39, 151.5)]]),
    "leaf-a": ((62, 145), [[(57, 148.5), (59, 146), (62, 144.5), (65.5, 145.5), (66, 148.5), (68, 150.5), (67, 155), (64, 156.5), (61.5, 159), (59, 156.5), (57, 153)]]),
    "leaf-b": ((78, 146), [[(75, 145.5), (79.5, 141), (82, 142.5), (86.5, 141), (89, 143.5), (87, 146), (84.5, 147), (88.5, 149.5), (90.5, 154), (88.5, 157.5), (84, 154), (81.5, 150.5), (80, 156.5), (77.5, 155.5), (74.5, 151.5), (74, 147.5)]]),
    "leaf-c": ((41.5, 177), [[(39.5, 166), (44, 161), (50.5, 161), (53, 164), (55.5, 166), (54, 169), (51, 169), (54, 172.5), (52, 174.5), (49, 172), (48.5, 177), (46, 179), (43.5, 175.5), (42.5, 179), (39.5, 178), (38.5, 173)]]),
    "twig-b": ((42, 180), [[(41, 179), (44, 179), (50, 182), (55.5, 183.5), (55.5, 182), (51.5, 180), (56, 176.5), (60, 176), (62.5, 177.5), (66.5, 178), (65.5, 181), (60, 182), (58.5, 184), (60, 186), (56, 186.5), (52, 189.5), (46, 191), (42, 192.5), (41, 190.5), (46, 188), (52, 186), (53, 185), (47.5, 183), (43, 181.5)]]),
    "leaf-d": ((58.5, 185), [[(57, 184.5), (62, 183), (66, 183.5), (70, 182.5), (72, 186), (74, 193.5), (71, 193.5), (66.5, 190.5), (65, 188.5), (63.5, 194), (61, 194.5), (58, 191.5)]]),
    "leaf-f": ((41, 195), [[(40, 196), (44, 193), (48, 194), (50.5, 197.5), (52.5, 201), (53, 204.5), (49.5, 204), (47, 206.5), (44, 205.5), (41, 202.5), (39.5, 198)]]),
    "leaf-e": ((42, 190.5), [[(29.5, 193), (32.5, 188.5), (38, 187.5), (42.5, 189), (41.5, 194), (38, 196.5), (33, 197), (28.5, 197)]]),
    "leaf-g": ((21, 188), [[(21.5, 187), (25, 185.5), (29, 187.5), (29.5, 190.5), (27.5, 192.5), (23, 192), (20, 190)]]),
    "leaf-h": ((27, 199), [[(23.5, 203.5), (26.5, 200), (29.5, 199), (32, 202), (31, 206.5), (29, 209.5), (25.5, 207)]]),
    "leaf-i": ((48, 218), [[(45, 212), (48, 208), (52, 207), (55, 206), (56, 208), (59, 206.5), (60.5, 213), (60.5, 216.5), (57.5, 219.5), (53, 219), (49, 220), (45.5, 217)]]),
    "leaf-k": ((61, 223.5), [[(59.5, 225), (65, 224.5), (70, 225.5), (72.5, 229), (75, 234), (74, 239.5), (72, 240.5), (67, 237), (64.5, 233), (63, 237.5), (59.5, 234.5), (57, 229)]]),
    "leaf-j": ((64, 222), [[(63.5, 217), (66, 214.5), (69, 217), (69, 213.5), (71.5, 211.5), (75, 212.5), (77.5, 214), (75, 217), (79, 217.5), (82.5, 221), (81.5, 224.5), (77, 225.5), (72, 224.5), (68, 226), (64, 223.5)]]),
    "leaf-l": ((40, 227), [[(29.5, 232), (36, 227.5), (41.5, 230.5), (40.5, 238), (36, 242.5), (33, 245.5), (28.5, 243.5), (28, 237)]]),
    "leaf-m": ((47, 226), [[(40.5, 236), (43.5, 228.5), (50, 229.5), (53.5, 231.5), (56, 238), (53.5, 241.5), (52.5, 247), (48.5, 253), (45, 248.5), (41.5, 243.5)]]),
    "ivy-e": ((13, 563), [[(2, 566.5), (4.5, 562.5), (11, 563), (13, 559), (19, 557.5), (28.5, 562.5), (22.5, 564.5), (25.5, 570.5), (26, 578), (19, 575), (14, 569), (10.5, 574.5), (5.5, 580), (2.5, 575.5)]]),
    "ivy-d": ((30.5, 533.5), [[(22, 529), (26.5, 527.5), (31, 530), (31, 526.5), (35.5, 525.5), (41.5, 528), (40.5, 533.5), (44, 540), (38.5, 537.5), (36.5, 542), (33, 546), (30.5, 541.5), (25.5, 545.5), (20, 548), (15, 548), (17.5, 541), (22, 536.5), (29, 534), (24, 532)]]),
    "ivy-c": ((46.5, 548), [[(32, 544), (39.5, 543.5), (44, 545.5), (46, 548), (50, 544.5), (56.5, 544), (59, 547.5), (54.5, 549.5), (57.5, 553), (59.5, 557), (59, 564.5), (54, 562), (50, 559), (47.5, 563), (42.5, 568), (38, 563.5), (37, 557), (33, 557), (28.5, 559), (31, 553), (33.5, 549.5)]]),
    "ivy-a": ((48, 526), [[(43, 504), (46.5, 505.5), (50.5, 511), (53, 506), (62, 504), (60, 510), (56, 515), (60, 518), (57.5, 521), (53, 522), (50, 525.5), (47.5, 525.5), (44, 522), (40, 517.5), (43.5, 516.5), (42, 513), (40.5, 509.5)]]),
    "ivy-b": ((54.5, 531.5), [[(54.5, 526), (58, 525), (62, 527), (63, 529), (64, 523.5), (67.5, 521), (73, 519.5), (82.5, 521), (78.5, 524), (74.5, 528), (77, 529.5), (81, 533), (84.5, 542), (80, 541), (76, 541.5), (71, 537.5), (68, 537), (66.5, 541), (62.5, 546.5), (60, 542.5), (57, 537.5), (58, 533), (55.5, 531)]]),
    "ivy-k": ((102, 580), [[(104, 580), (109.5, 573), (114, 572.5), (114.5, 577.5), (117.5, 585.5), (109.5, 584.5)]]),
    "ivy-i": ((96, 559), [[(84.5, 554), (87.5, 550.5), (90.5, 546.5), (94.5, 547), (97, 552), (96, 557), (93, 559), (88, 557)]]),
    "ivy-j": ((95.5, 560), [[(84.5, 562.5), (89.5, 560), (96, 560.5), (93, 570), (90, 567.5), (85.5, 565.5)]]),
    "ivy-h": ((97, 560.5), [[(96, 562.5), (99.5, 560), (104, 560), (107.5, 563), (107.5, 568), (104, 571.5), (100, 567), (97.5, 565)]]),
    "ivy-g": ((97.5, 559.5), [[(100.5, 557.5), (103.5, 552), (108, 549.5), (108, 553.5), (114, 552.5), (120, 557), (113, 561), (106.5, 560), (103.5, 559.5)]]),
    "bush-c": ((92, 446), [[(93, 445), (96.5, 441.5), (103.5, 440.5), (106.5, 445), (111, 449.5), (109, 453), (105.5, 451.5), (104, 449), (99, 448.5), (94.5, 446.5)]]),
    "bush-d": ((89, 446), [[(84, 441.5), (85.5, 437), (89, 436), (92, 439), (91.5, 443), (89, 445), (86, 444.5)]]),
    "bush-a": ((88.5, 447), [[(74, 446), (78, 444.5), (83, 444.5), (87, 447), (85.5, 451.5), (81.5, 456), (75.5, 458.5), (73.5, 456), (74, 451.5), (76.5, 449.5)]]),
    "bush-b": ((89.5, 447), [[(86, 451.5), (88, 447), (91, 446), (94.5, 447), (99, 452), (98.5, 457), (96, 461), (94, 459.5), (91.5, 456.5), (88, 457), (86.5, 455)]]),
    "sprig-a": ((104, 439), [[(103.5, 440.5), (112, 436), (120.5, 433), (120.5, 429.5), (125.5, 429), (126.5, 431.5), (129.5, 437), (129, 442), (124.5, 440.5), (121.5, 435), (113.5, 437), (104.5, 441.5)], [(129.5, 431), (131, 429.5), (135, 425), (144.5, 423.5), (139.5, 428), (134.5, 430), (136, 434), (138.5, 439), (136, 439.5), (133, 437), (131.5, 432)], [(137, 430.5), (142, 431), (142, 434), (138, 433)]]),
    "sprig-b": ((109, 432.5), [[(109, 431.5), (111, 424.5), (109, 420.5), (111.5, 420), (113.5, 422.5), (118.5, 423.5), (118, 425), (113.5, 424.5), (110.5, 431.5)], [(112, 414), (115, 413.5), (116.5, 411), (118, 414), (121, 416), (121, 418), (116.5, 418), (114.5, 420), (113, 417)], [(118.5, 412), (123.5, 409), (124, 410.5), (120, 414)]]),
    "sprig-c": ((51, 424), [[(50, 424), (55, 412.5), (57, 411), (58.5, 410), (62, 408.5), (67.5, 411), (65.5, 413.5), (60.5, 412.5), (57, 412.5), (52, 424)], [(56, 405.5), (58, 404), (59, 406.5), (58, 411), (56.5, 409)], [(62, 405.5), (63, 403), (67, 400), (68, 401.5), (65.5, 404.5), (63, 406)]]),
}
# The foxgloves by the stones on the right, the same way.
FOXGLOVES = {
    "fox-a": ((1141, 650), [[(1142, 589), (1143.5, 591), (1143, 594.5), (1143.5, 597.5), (1145, 600), (1145.5, 603.5), (1145.5, 609.5), (1145.5, 615.5), (1145.5, 620.5), (1145, 631), (1142.5, 632), (1140, 630), (1137.5, 631), (1134, 631), (1133.5, 626), (1135, 623), (1133.5, 618.5), (1135, 616), (1137, 613), (1135.5, 611), (1137, 608), (1138.5, 606), (1137.5, 604.5), (1138.5, 600), (1141, 598), (1140.5, 595), (1141.5, 591)]]),
    "fox-b": ((1183, 722), [[(1167, 611.5), (1168.5, 611.5), (1170, 614.5), (1171.5, 618.5), (1172.5, 621), (1173, 623.5), (1174.5, 627), (1174, 630), (1177, 631), (1178, 633.5), (1177, 636), (1179.5, 639.5), (1179.5, 643), (1178, 644.5), (1181, 648), (1182.5, 650.5), (1182.5, 653), (1184.5, 657), (1183.5, 661), (1181.5, 662.5), (1179.5, 662), (1176.5, 657), (1172.5, 655.5), (1166, 654.5), (1165.5, 651), (1167, 648), (1165.5, 645.5), (1167.5, 643), (1171, 642), (1169.5, 641), (1166, 638.5), (1166, 636), (1167.5, 635), (1166, 633.5), (1166, 631), (1167.5, 629.5), (1169.5, 628), (1166.5, 627.5), (1166.5, 625), (1168, 623.5), (1167, 622), (1168, 620.5), (1169.5, 619.5), (1167.5, 615.5)], [(1170, 659), (1172.5, 659.5), (1175.5, 657), (1176.5, 661), (1176, 665), (1172.5, 668), (1170, 667.5), (1168, 664.5), (1167.5, 662)], [(1171, 672), (1174.5, 671.5), (1178, 674), (1178, 677.5), (1176, 681), (1169, 680.5), (1169, 679.5), (1169.5, 676)], [(1171, 687.5), (1173.5, 683.5), (1176, 683), (1178, 686), (1177, 689.5), (1175, 690.5), (1173, 688.5)], [(1178.5, 661), (1180, 661), (1181.5, 681), (1183.5, 702.5), (1184, 720), (1182, 720), (1181, 702.5), (1180, 681)]]),
    "fox-c": ((1198, 705), [[(1190, 588), (1191.5, 588.5), (1192, 592), (1193, 594.5), (1194.5, 596), (1194, 598), (1195.5, 601), (1197, 603.5), (1196.5, 606), (1197.5, 608.5), (1198, 611), (1199, 614), (1198.5, 616), (1200, 618), (1200, 621), (1199.5, 624.5), (1200.5, 628.5), (1200, 631), (1202, 634.5), (1202.5, 639.5), (1202, 646), (1200, 646.5), (1197, 645.5), (1195.5, 640.5), (1195, 645.5), (1194.5, 649.5), (1190, 650.5), (1188, 648.5), (1186, 646), (1187, 643.5), (1188, 642.5), (1190, 641), (1188, 638.5), (1187, 635.5), (1189.5, 634), (1187.5, 632), (1187, 629.5), (1187, 626), (1188, 622), (1187, 618), (1187, 615.5), (1189.5, 614), (1188, 612), (1188, 608.5), (1190, 607), (1189, 604.5), (1189.5, 602.5), (1188.5, 601), (1190, 599), (1189.5, 595.5), (1190, 591)], [(1198.5, 653), (1200, 650.5), (1203, 651), (1205, 656), (1203.5, 659.5), (1201, 660.5), (1198.5, 658.5), (1197.5, 657)], [(1190, 659.5), (1192, 658), (1194.5, 659), (1196, 661.5), (1197.5, 663.5), (1197, 667), (1194.5, 670), (1191, 667.5), (1189, 665)], [(1194.5, 647), (1196.5, 647), (1197, 657), (1199.5, 662), (1197, 662), (1195.5, 657)], [(1197, 656), (1198.5, 656), (1199.5, 681), (1200, 699.5), (1198.5, 699.5), (1198, 681)]]),
    "fox-e": ((1168, 738), [[(1153.5, 661), (1155.5, 664), (1156, 667), (1157.5, 667), (1157, 669), (1159.5, 672), (1160, 674), (1161.5, 675.5), (1162.5, 678.5), (1162.5, 682.5), (1165, 685), (1164.5, 688.5), (1162.5, 689.5), (1167, 692), (1167, 693.5), (1166, 694), (1169, 697), (1169.5, 699.5), (1170, 706), (1171, 708.5), (1172, 712.5), (1171, 717), (1168.5, 716), (1167, 713.5), (1166, 709.5), (1163.5, 706), (1162.5, 711), (1162, 712.5), (1159.5, 713.5), (1155, 711), (1155, 709), (1157, 707), (1160, 706), (1159.5, 702.5), (1157, 702), (1152.5, 699.5), (1153, 697), (1155, 696), (1157, 691.5), (1159, 691), (1159.5, 689.5), (1156, 690), (1152.5, 686), (1152.5, 685), (1155, 682), (1153, 678.5), (1154.5, 677), (1154, 673.5), (1152, 672.5), (1154, 671.5), (1154, 668.5), (1155, 667), (1153, 662.5)], [(1163.5, 706), (1166, 706), (1167, 717.5), (1169, 737.5), (1167.5, 738), (1165, 719.5)]]),
}
# The white umbels by the gate: where each holds, a line at large round each of its heads, and the middle of its stems.
UMBELS = {
    "umbel-a": ((427, 786), [[(394, 720), (396, 712), (408, 705), (420, 707), (420, 713), (400, 721)], [(420, 707), (421, 701), (433, 698), (443, 702), (442, 707), (437, 709), (431, 708)], [(421, 717), (424, 710), (433, 707), (443, 708), (444, 703), (452, 703), (461, 710), (460, 715), (456, 715), (458, 723), (452, 724), (440, 719)], [(415, 729), (417, 722), (424, 719), (438, 720), (446, 727), (444, 732), (436, 731), (425, 728), (419, 731)]],
                [[(427, 786), (427, 768), (429, 755), (431, 750), (432, 739), (430, 734), (428.5, 728)], [(432.5, 739), (437, 735), (439, 728)], [(427, 767), (424, 760), (421, 750), (418.5, 738), (416, 729), (412, 720), (408, 716)], [(431, 722), (430.5, 713)], [(442, 726), (444, 717)]]),
    "umbel-b": ((446, 786), [[(458, 726), (461, 720), (469, 719), (478, 723), (485, 735), (480, 737), (470, 730)], [(448, 752), (450, 747), (460, 747), (470, 757), (469, 762), (462, 760), (456, 757)]],
                [[(446, 786), (450, 770), (455, 760), (457, 756), (458.5, 749), (463, 741), (469, 735), (473, 730)]]),
}

# The crow on the fence, above its legs, which stay where they are: where it stands, and a line close round it. Its head
# turns on its neck, and the line round it is drawn at large.
CROW = (273.5, 160), [(256.2, 160.7), (258, 159), (261, 157.6), (262.5, 156.5), (263.5, 154.5), (265.5, 151.5), (267.5, 148.5), (269.5, 146), (272, 144.8), (273.8, 144), (274.6, 142), (275.2, 140), (276.5, 138.5), (278.5, 137.5), (280.5, 137.8), (282.5, 139), (284, 140.2), (285.8, 141), (287, 142.2), (286.6, 143.3), (285, 143.5), (283, 143.6), (282.2, 144.5), (282.4, 146.5), (283, 148.5), (283, 150.5), (282.3, 153), (281, 155), (279, 157), (277, 158.8), (275.8, 159.8), (273.5, 159.8), (270, 160), (267, 160.3), (264.5, 160.6), (262, 162.2), (259.5, 163.6), (257, 164.9), (255.6, 164.5), (255.8, 163.3), (258, 162.3), (259.8, 161), (258.5, 160.7), (257, 161.2)]
CROW_HEAD = (277.5, 146.5), [(268, 130), (292, 130), (292, 145), (283, 145), (279, 146.5), (273, 144.5), (268, 142)]
CROW_NECK = [(268, 130), (292, 130), (292, 146), (282.5, 146), (281.5, 143.5), (279, 143.5), (273, 141.5), (268, 139)]


def windowed(lines, margin=34):
    """The part of the plate round some lines, and the lines in it."""
    xs, ys = [x for line in lines for x, _ in line], [y for line in lines for _, y in line]
    x0, y0 = int(max(0, min(xs) - margin)), int(max(0, min(ys) - margin))
    return np.s_[y0:int(max(ys) + margin), x0:int(max(xs) + margin)], [[(x - x0, y - y0) for x, y in line] for line in lines]


def torn(part, line):
    """What a close line holds. Its edge is as far as the colours say, where what is behind has another."""
    shape = area(part.shape[:2], line, .1)[..., 0] > .5
    inside = distance_transform_edt(shape) - distance_transform_edt(~shape)
    inside = np.where(inside > 0, inside - .5, inside + .5)
    behind, own = run(part, inside < -1.9, (1.2, 2, 3.5, 6, 12, 24)), run(part, inside > min(1.1, inside.max() * .6), (.8, 1.4, 2.5, 5, 10))
    apart = own - behind
    size = (apart ** 2).sum(2)
    by_colour, by_line = np.clip(((part - behind) * apart).sum(2) / np.maximum(size, 1), 0, 1), smooth((inside + .8) / 1.6)
    sure = smooth((np.sqrt(size) - 14) / 22)
    cover = np.where(inside > 1.3, 1, np.where(inside < -1.7, 0, by_line * (1 - sure) + by_colour * sure))
    return np.where(inside <= 0, cover * smooth((inside + 2.1) / 1.1), cover)


def drawn_round(picture, lines):
    box, near = windowed(lines)
    out = np.zeros((H, W), np.float32)
    out[box] = rimmed(picture[box], np.max([torn(picture[box], line) for line in near], 0).astype(np.float32), light=True)
    return out


def dark(picture, outline, black=27, pale=44):
    """What is dark before the pale valley, within a line drawn at large."""
    box, (points,) = windowed([outline])
    part = picture[box]
    light = cv2.cvtColor(part / 255, cv2.COLOR_BGR2Lab)[..., 0]
    near = cv2.dilate((light < pale).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    behind, own = run(part, ~near, (1.2, 2, 3.5, 6, 12, 24)), run(part, light < black, (.8, 1.4, 2.5, 5, 10))
    apart = own - behind
    cover = smooth((np.clip(((part - behind) * apart).sum(2) / np.maximum((apart ** 2).sum(2), 1), 0, 1) - .06) / .88)
    # The bark has lights of its own: a hole as small as that is no hole.
    cover = np.maximum(cover, cv2.morphologyEx(cover, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)))
    out = np.zeros((H, W), np.float32)
    out[box] = cover * area(part.shape[:2], points, .1)[..., 0]
    return out


def stalks(lines, soft=.6):
    drawn = np.zeros((H, W), np.uint8)
    for line in lines:
        cv2.polylines(drawn, [np.round(np.array(line) * 16).astype(np.int32)], False, 255, 2, cv2.LINE_AA, 4)
    return cv2.GaussianBlur(drawn.astype(np.float32) / 255, (0, 0), soft)


def stemmed(picture, heads, stems):
    """White heads on their stems, lifted off the dark grass behind them."""
    light = np.maximum(strokes(picture), flowers(picture, np.ones((H, W), bool)))
    cover = np.max([light * area((H, W), head, 1)[..., 0] for head in heads], 0)
    return rimmed(picture, np.maximum(cover, stalks(stems)).clip(0, 1))


def bough(picture):
    """The end of the bough, and its leaves over it. Where a leaf holds, the twig goes on under it."""
    root, outline = BOUGH
    whole = dark(picture, outline)
    # A glimpse of the valley between two leaves goes with them.
    count, holes, sizes, _ = cv2.connectedComponentsWithStats((whole < .5).astype(np.uint8), connectivity=4)
    small = np.isin(holes, [i for i in range(1, count) if sizes[i, cv2.CC_STAT_AREA] < 90])
    whole = np.where(cv2.dilate(small.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0, 1, whole)
    rows, columns = np.mgrid[0:H, 0:W].astype(np.float32)
    wood, leaves = whole * smooth((columns - 109) / 8), {}
    box = np.s_[:160, :250]
    for name, (at, line) in BOUGH_LEAVES.items():
        mine = area((H, W), line, .8)[..., 0]
        leaf = whole * mine
        leaf[box] = rimmed(picture[box], leaf[box], light=True) * (1 - whole * (1 - mine))[box]
        leaves[name] = Cut(shown(leaf), at)
        wood = wood * (1 - mine * smooth((np.hypot(columns - at[0], rows - at[1]) - 4) / 2))
    wood = np.maximum(wood, whole * stalks([BOUGH_TWIG], .4))
    return {"bough": Cut(shown(wood), root)} | leaves


def crow(picture):
    """The crow without its head, and its head over it: the neck goes on under the head."""
    (stands, line), (turns, head) = CROW, CROW_HEAD
    whole, above, neck = drawn_round(picture, [line]), area((H, W), head, 1.2)[..., 0], area((H, W), CROW_NECK, 1)[..., 0]
    return {"crow": Cut(whole * (1 - neck), stands), "crow-head": Cut(whole * above, turns)}


# ---------------------------------------------------------------- the two states of the garden

def layer(name):
    """What a night left: its paint and its cover on a picture as large as the plate."""
    place = json.loads(MANIFEST.read_text("utf8"))[f"morning_{name}"]
    piece = np.array(Image.open(ROOT / "public/assets" / place["file"]).convert("RGBA")).astype(np.float32)
    paint, cover = np.zeros((H, W, 3), np.float32), np.zeros((H, W, 1), np.float32)
    x, y = place["x"], place["y"]
    h, w = min(piece.shape[0], H - y), min(piece.shape[1], W - x)
    paint[y:y + h, x:x + w], cover[y:y + h, x:x + w] = piece[:h, :w, 2::-1], piece[:h, :w, 3:] / 255
    return paint, cover


def shown(cover):
    """A cover without what the push into the painting never shows."""
    out = np.zeros_like(cover)
    x0, y0, x1, y1 = SEEN
    out[y0:y1, x0:x1] = cover[y0:y1, x0:x1]
    return out


def stand(covers, feet, prefix):
    return {f"{prefix}-{n}": Cut(shown(cover), ((feet[n][0] + feet[n][1]) / 2, feet[n][2]), alike=True) for n, cover in covers.items()}


def ordered(stems):
    """What stands, from the farthest to the nearest, as the game draws it."""
    return dict(sorted(stems.items(), key=lambda item: item[1].root[1]))


def garden(plate, strip_paint, strip):
    """The garden once its grass is mown, and the garden before, each taken apart. They share every cut that the strip leaves alone."""
    mown = over(plate, strip_paint, strip)
    flowering = {name: Cut(shown(drawn_round(plate, lines)), root) for name, (root, lines) in FOXGLOVES.items()}
    flowering |= {name: Cut(shown(stemmed(plate, heads, stems)), root) for name, (root, heads, stems) in UMBELS.items()}
    hung = bough(plate) | {name: Cut(shown(drawn_round(plate, lines)), root) for name, (root, lines) in LEAVES.items()} | crow(plate)
    held = covered(flowering)
    field = area((H, W), FIELD, 1.5)[..., 0]
    lawn, plant = area((H, W), LAWN, 1)[..., 0], area((H, W), PLANT, 1)[..., 0]
    both, along, there = dict(enumerate(FEET)), dict(enumerate(MOWN, 100)), dict(enumerate(TALL, 200))
    short = tufts(mown, field * (1 - lawn), both | along, held, held)
    near = cv2.dilate((strip[..., 0] > .01).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    always = stand({n: cover for n, cover in short.items() if n in both and not ((cover > 0) & near).any()}, both, "tuft")
    beside = stand({n: cover for n, cover in short.items() if f"tuft-{n}" not in always}, both | along, "mown")
    left = {n: foot for n, foot in both.items() if f"tuft-{n}" not in always}
    tall = stand(tufts(plate, field * (1 - plant), left | there, covered(flowering | always), covered(flowering | always | beside)), both | there, "tall")
    drawing = grain(plate)
    after = Parted(mown, ordered(flowering | always | beside) | hung, drawing)
    before = Parted(plate, ordered(flowering | always | tall) | hung, drawing, fixed=[*flowering, *always, *hung])
    # Away from the strip the two floors are one.
    own = np.maximum(strip[..., 0], np.maximum(covered(beside), covered(tall))) > 0
    own = cv2.dilate(own.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    before.floor = np.where(own[..., None], before.floor, after.floor)
    return after, before, list(hung), own


def covered(cuts):
    """How much of each pixel some cuts have, one over the other."""
    open_ = np.ones((H, W), np.float32)
    for cut in cuts.values():
        open_[cut.box] *= 1 - cut.cover[..., 0]
    return 1 - open_


# ---------------------------------------------------------------- the mist in the valley and the light on the puddles

# The valley, and what stands in front of it: the post, its camera, the cables, the fence. Of the plants and of the oak,
# which are only drawn round at large, what stands in front is what is dark or golden.
VALLEY = [(62, 40), (500, 40), (500, 84), (400, 124), (330, 150), (262, 182), (200, 222), (150, 252), (118, 262), (60, 252), (56, 200)]
IN_FRONT = [
    [(101, 112), (109, 109.5), (118.5, 113.5), (117.5, 128), (119, 131), (121, 137), (121, 143), (117, 150), (115.5, 180), (113.5, 215), (111, 290), (92, 290), (95, 215), (97.5, 175), (98.5, 138), (98, 130), (101, 129)],
    [(120, 147), (119.5, 139), (122.5, 134), (126.5, 127.5), (141, 126), (173, 150), (170.5, 155), (166, 161.5), (163, 161.5), (159.5, 170), (148, 172), (137, 163.5), (134, 166), (129, 162)],
    [(108, 268), (118, 257), (124, 252), (124, 244), (131, 241), (132, 247), (136, 245), (136.5, 235), (141, 233), (149, 235.5), (150, 240), (158, 235), (162, 232.5), (162, 224.5), (169, 221.5), (172.5, 223.5), (173, 227.5), (179, 224), (179.5, 211.5), (184, 209.5), (186, 212.5), (186, 220), (194, 213.5), (192.5, 199), (198, 195.5), (205.5, 197), (206, 206), (216, 200), (215.5, 193), (222, 189), (227, 191), (228, 196), (233, 192.5), (232.5, 185), (240, 182), (243.5, 183.5), (244, 187), (254, 178.5), (252.5, 168), (260, 163.5), (265.5, 166.5), (266, 172), (271, 169.5), (270.5, 162.5), (280.5, 160.5), (281.5, 165), (283, 164.5), (283, 160.5), (289, 158), (291, 160), (292.5, 162), (293, 157), (300, 153.5), (302, 155), (303, 156), (313, 148.5), (311.5, 138.5), (318, 135.5), (324, 136.5), (324.5, 144), (329, 141), (334, 140), (334.5, 136), (340, 132), (350, 132), (362, 125), (380, 120), (392, 115), (401.5, 110.5), (401, 100.5), (407, 98.5), (413.5, 100), (414, 108), (424.5, 102.5), (424, 96), (430, 94), (434.5, 95), (435, 99.5), (438, 97.5), (438, 94), (444, 91.5), (447, 96), (448, 90.5), (454, 88), (456, 90), (475, 80), (474, 40), (520, 40), (520, 300), (108, 300)],
]
CABLES = [[(114, 152), (104, 159), (97.5, 168), (95.5, 178), (96.5, 190), (99, 196), (97, 205), (96, 212)], [(114, 170), (118, 175), (124, 177), (130, 173.5), (133.5, 167), (134.5, 161)]]
LEAFY = [
    [(168, 178), (188, 162), (206, 163), (232, 144), (246, 152), (246, 196), (200, 222), (176, 226), (166, 200)],
    [(310, 126), (318, 108), (340, 110), (340, 88), (384, 88), (384, 104), (398, 104), (398, 120), (360, 150), (330, 152), (330, 136), (310, 134)],
    [(40, 40), (310, 40), (310, 90), (215, 90), (215, 100), (120, 104), (100, 104), (92, 130), (94, 262), (40, 262)],
]
# Round each puddle, at large.
PUDDLES = {
    "a": [(143, 640), (210, 640), (210, 654), (178, 664), (158, 668), (143, 674)],
    "b": [(98, 676), (162, 676), (164, 692), (140, 706), (104, 722), (98, 712)],
    "c": [(28, 706), (92, 706), (92, 724), (64, 732), (54, 744), (28, 746)],
    "d": [(-2, 738), (32, 738), (32, 760), (4, 778), (-2, 778)],
}


def noise(high, wide, seed, long, tall):
    """Soft spots, `long` and `tall` pixels large, that go round: the two ends are one."""
    far, up = np.meshgrid(np.fft.fftfreq(wide), np.fft.fftfreq(high))
    spots = np.fft.ifft2(np.fft.fft2(np.random.default_rng(seed).standard_normal((high, wide))) * np.exp(-2 * np.pi ** 2 * ((far * long) ** 2 + (up * tall) ** 2))).real
    return (spots / spots.std()).astype(np.float32)


def valley(floor):
    """What is seen of the valley, once what moves before it is away."""
    light, _, yellow = np.moveaxis(cv2.cvtColor(floor / 255, cv2.COLOR_BGR2Lab), -1, 0)
    leafy = np.max([area((H, W), line, 1)[..., 0] for line in LEAFY], 0) * np.maximum(smooth((42 - light) / 8), smooth((yellow - 27) / 7))
    leafy = cv2.dilate(cv2.morphologyEx(leafy.astype(np.float32), cv2.MORPH_CLOSE, np.ones((3, 3))), np.ones((3, 3)))
    front = np.maximum.reduce([leafy, stalks(CABLES, 1) * 1.6, *(area((H, W), line, 1)[..., 0] for line in IN_FRONT)]).clip(0, 1)
    return shown(area((H, W), VALLEY, 7)[..., 0] * (1 - cv2.GaussianBlur(front.astype(np.float32), (0, 0), .8)))


def bank(wide=192, tall=72):
    """A bank of mist that can follow itself for ever: soft heaps, longer than they are high, lighter than the painted mist in some places and darker in others, so that the valley stays as light as it is."""
    heaps = sum(noise(tall, wide, seed, 2.6 * size, size) * share for seed, size, share in ((7, 8, .8), (8, 3.8, .5), (9, 1.8, .22)))[..., None]
    rows = np.arange(tall, dtype=np.float32)[:, None, None]
    tone = np.where(heaps > 0, np.float32((184, 201, 220)), np.float32((98, 97, 104)))
    cover = (np.abs(heaps) * np.where(heaps > 0, .34, .24)).clip(0, .8) * smooth(rows / 16) * smooth((tall - 1 - rows) / 16)
    return tone.astype(np.float32), stepped(cover, 40).astype(np.float32)


def puddles(plate):
    """The water that shows the sky, puddle by puddle, without the wet stones round it."""
    light, _, yellow = np.moveaxis(cv2.cvtColor(plate / 255, cv2.COLOR_BGR2Lab), -1, 0)
    wet, out = smooth((light - 50) / 10) * smooth((13 - yellow) / 7), {}
    for name, line in PUDDLES.items():
        pool = shown(wet * area((H, W), line, 1)[..., 0]).astype(np.float32)
        _, parts, sizes, _ = cv2.connectedComponentsWithStats((pool > .5).astype(np.uint8), connectivity=8)
        whole = np.isin(parts, np.flatnonzero(sizes[:, cv2.CC_STAT_AREA] >= 14)) & (parts > 0)
        out[f"gleam-{name}"] = pool * cv2.dilate(whole.astype(np.uint8), np.ones((3, 3), np.uint8))
    return out


def ripples():
    """Light on water in three steps: as one goes over into the next, it runs."""
    rows, columns = np.mgrid[0:H, 0:W].astype(np.float32)
    wave = 2 * np.pi * (rows + .16 * columns + 1.5 * noise(H, W, 5, 9, 3.2)) / 5.2
    return [smooth((np.cos(wave - 2 * np.pi * step / 3) - .1) / .85) for step in range(3)]


# ---------------------------------------------------------------- the sheets

def add_floor(sheet, name, parted, where, wide=128):
    """What lies under the pieces, in columns: what is empty between them is left out."""
    under = (cv2.dilate((parted.seen[..., 0] < 1).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & where
    for n, x in enumerate(range(0, W, wide)):
        part = np.zeros((H, W, 1), np.float32)
        part[:, x:x + wide, 0] = under[:, x:x + wide]
        if part.any():
            sheet.add(f"{name}-{n}", parted.floor, part, 0, 0)


def add_cuts(sheet, cuts, standing=(), tall=32):
    """What is `standing` bows, and goes into the sheet in bands, from the foot up. Each has a row of the one below it: between two that only touch, a hair of the floor would show."""
    for name, cut in cuts.items():
        if name not in standing:
            sheet.add(name, cut.paint, cut.cover, cut.left, cut.top)
            continue
        high = cut.cover.shape[0]
        edges = np.linspace(high, 0, max(1, round(high / tall)) + 1).round().astype(int).tolist()
        for band, (low, top) in enumerate(zip(edges, edges[1:])):
            part = np.s_[top:min(high, low + 1)]
            if cut.cover[part].any():
                sheet.add(f"{name}.{band}", cut.paint[part], cut.cover[part], cut.left, cut.top + top)


def kept_still(cuts, things, left, right, up, down):
    """For each thing of a night, what would move over it if it went that many pixels aside."""
    out = {}
    for name, cut in cuts.items():
        whole = np.zeros((H, W), np.uint8)
        whole[cut.box] = cut.cover[..., 0] > .1
        reach = cv2.dilate(whole, np.ones((up + down + 1, left + right + 1), np.uint8), anchor=(right, down)) > 0
        for thing, there in things.items():
            if (reach & there).any():
                out.setdefault(f"morning_{thing}", []).append(name)
    return out


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument("--look", metavar="DIR")
    folder = options.parse_args().look
    plate = read(PLATES / "plate_morning_base.webp")
    strip_paint, strip = layer("strip")
    after, before, hung, own = garden(plate, strip_paint, strip)
    for name, state in (("mown", after), ("tall", before)):
        off = np.abs(state.laid() - state.picture).max(2)
        print(name, len(state.cuts), "cuts, at rest off by", off[state.seen[..., 0] < 1].mean().round(2), "in the mean and at worst", off.max().round(1))
        if folder:
            look(folder, f"{name}-laid", state.laid())
            look(folder, f"{name}-floor", state.floor)
    sheet, tall = Sheet(1024), Sheet(1024)
    add_floor(sheet, "floor", after, ~own)
    add_floor(sheet, "floor-mown", after, own)
    add_floor(tall, "floor-tall", before, own)
    standing = {name for name in after.cuts | before.cuts if name not in hung}
    add_cuts(sheet, after.cuts, standing)
    sheet.add("air", np.zeros_like(plate), stepped(valley(after.floor))[..., None], 0, 0)
    sheet.pieces.append(("bank", *bank(), 0, 0))
    pools = puddles(plate)
    for step, light in enumerate(ripples()):
        for name, pool in pools.items():
            sheet.add(f"{name}-{step}", np.full_like(plate, (222, 236, 246)), stepped(pool * light)[..., None], 0, 0)
    add_cuts(tall, {name: cut for name, cut in before.cuts.items() if name not in after.cuts}, standing)
    every = after.cuts | before.cuts
    roots = {name: [round(float(v), 1) for v in cut.root] for name, cut in every.items()}
    things = {name: layer(name)[1][..., 0] > .02 for name in THINGS if name != "strip"}
    # What stands bows to the right; what hangs goes a little every way.
    beside = kept_still({name: cut for name, cut in every.items() if name not in hung}, things, 1, 16, 0, 8)
    for thing, names in kept_still({name: every[name] for name in hung}, things, 4, 4, 4, 4).items():
        beside.setdefault(thing, []).extend(names)
    for thing, names in kept_still({name: Cut(pool, (0, 0)) for name, pool in pools.items()}, things, 0, 0, 0, 0).items():
        beside.setdefault(thing, []).extend(names)
    published("morning_wind", sheet, LAYOUT, "pieces", 90)
    published("morning_wind_tall", tall, LAYOUT, "tall", 90, more={"roots": roots, "beside": beside})


if __name__ == "__main__":
    main()
