"""The morning garden with its yard whole, and each wreck of the night as a layer laid over it.

    python tools/morning-yard.py [--sheet <dir>]

Needs Python with NumPy, Pillow and OpenCV with its contrib modules (`opencv-contrib-python`: the patch fill is
`cv2.xphoto`). Run it after tools/week-traces.mjs, which takes the week out of the same painting.

The painting behind the morning report was made with a night gone wrong in it: the gate smashed, its planks in the
lane, a net torn off its arch, the horn cart on its side, a barrier raised, a lamp burning on the camera's post, and
hooves in through the gate. Nothing of that is there on the morning of a night that was held. This takes it all out
of `art/raw/plate_morning_base.png` and hands each thing back as a layer, the painting's own pixels, which
src/core/pictures.ts lays over the garden when the yard has it.

Nothing is drawn: the gate is made of its own planks, straps and posts. The four planks still nailed to the leaf
that stands are straightened, the wood under the straps bridged from above and below, and laid again as two whole
leaves along the line of the fence; the straps are cut out, brought to that line, and turned round for the other
post, which gets its height back. The lawn under the cart and the lane under the prints are those of
`plate_victory`, the same garden painted a week later, brought to this morning's light spot by spot. Where that
painting has the same wreck, the ground beside it is grown over the place.

It ships what it makes itself (`public/assets/plates/`, and their entries in the manifest): the base replaces the
one of week-traces.mjs, which stays in art/raw as this tool's source.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
PLATES = ROOT / "public/assets/plates"
MANIFEST = ROOT / "public/assets/manifest.json"
BASE = "plate_morning_base"
SHIPPED_WIDTH = 1280  # as every plate (tools/process-art.mjs)
FINE = 4  # what is rebuilt is drawn at four times the size, then brought down


def load(name):
    return cv2.imread(str(RAW / f"{name}.png")).astype(np.float32)


PAINTING, LATER = load(BASE), load("plate_victory")
HEIGHT, WIDTH = PAINTING.shape[:2]
YY, XX = np.mgrid[0:HEIGHT, 0:WIDTH].astype(np.float32)


# ───────────────────────────── Tools of the trade ─────────────────────────────


def blur(image, sigma):
    return cv2.GaussianBlur(image, (0, 0), sigma)


def grown(mask, pixels):
    return cv2.dilate(mask, np.ones((pixels, pixels), np.uint8))


def zone(*outlines):
    """Outlines on the painting as a mask of 0 and 255."""
    mask = np.zeros((HEIGHT, WIDTH), np.uint8)
    for outline in outlines:
        cv2.fillPoly(mask, [np.array(outline, np.float32).round().astype(np.int32)], 255)
    return mask


def to_lab(image):
    return cv2.cvtColor(image.astype(np.float32) / 255, cv2.COLOR_BGR2Lab)


def to_bgr(lab):
    return np.clip(cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2BGR) * 255, 0, 255)


def through(onto, laid, mask, feather):
    m = blur(mask.astype(np.float32) / 255, feather)[..., None]
    return onto * (1 - m) + laid * m


def relit(picture, like, where, reach):
    """`picture` in the light of `like`: its tone and contrast at each spot are those `like` has around there, both measured over `where`."""
    a, b, w = to_lab(picture), to_lab(like), where.astype(np.float32) / 255
    around = blur(w, reach)[..., None] + 1e-4
    mean = lambda x: blur(x * w[..., None], reach) / around
    mean_a, mean_b = mean(a), mean(b)
    spread = lambda x, m: np.sqrt(np.maximum(mean(x * x) - m * m, .5))
    return to_bgr((a - mean_a) * np.clip(spread(b, mean_b) / spread(a, mean_a), .55, 1.35) + mean_b)


def grow(image, hole, source, box):
    """The ground of `source` grown over `hole`, inside `box` (x, y, w, h): nothing else of the box can be copied."""
    x, y, w, h = box
    out = image.round().astype(np.uint8)
    part = out[y:y + h, x:x + w]
    inside, usable = hole[y:y + h, x:x + w] > 0, source[y:y + h, x:x + w] > 0
    todo = inside
    for _ in range(4):
        known = (usable | inside) & ~todo
        lab = cv2.cvtColor(part, cv2.COLOR_BGR2Lab)
        lab[~known] = 0
        filled = np.zeros_like(lab)
        cv2.setRNGSeed(1)
        cv2.xphoto.inpaint(lab, known.astype(np.uint8) * 255, filled, cv2.xphoto.INPAINT_SHIFTMAP)
        # A pixel copied from outside the source comes out black: it is grown again from what now stands around it.
        lost = todo & (grown((filled.max(2) == 0).astype(np.uint8), 3) > 0)
        kept = todo & ~lost
        part[kept] = cv2.cvtColor(filled, cv2.COLOR_Lab2BGR)[kept]
        todo = lost
        if not lost.any():
            break
    if todo.any():
        part[:] = cv2.inpaint(part, todo.astype(np.uint8) * 255, 3, cv2.INPAINT_TELEA)
    return out.astype(np.float32)


class Bench:
    """A part of the painting enlarged, on which cut pieces are laid by their corners, in the painting's own coordinates."""

    def __init__(self, picture, box):
        self.x, self.y, self.w, self.h = box
        self.size = (self.w * FINE, self.h * FINE)
        self.wood = self.enlarge(PAINTING)
        self.work = self.enlarge(picture)

    def enlarge(self, picture):
        return cv2.resize(picture[self.y:self.y + self.h, self.x:self.x + self.w], self.size, interpolation=cv2.INTER_CUBIC)

    def at(self, corners):
        return np.float32([((x - self.x) * FINE, (y - self.y) * FINE) for x, y in corners])

    def cut(self, corners, w, h):
        """A four-cornered piece of the painting, straightened (corners clockwise from the top left)."""
        m = cv2.getPerspectiveTransform(self.at(corners), np.float32([(0, 0), (w, 0), (w, h), (0, h)]))
        return cv2.warpPerspective(self.wood, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    def lay(self, piece, corners, alpha=None):
        h, w = piece.shape[:2]
        alpha = np.ones((h, w), np.float32) if alpha is None else alpha
        m = cv2.getPerspectiveTransform(np.float32([(0, 0), (w, 0), (w, h), (0, h)]), self.at(corners))
        a = cv2.warpPerspective(alpha, m, self.size)[..., None]
        self.work = self.work * (1 - a) + cv2.warpPerspective(piece * alpha[..., None], m, self.size)

    def shape(self, outline, soft=1.2):
        mask = np.zeros(self.size[::-1], np.uint8)
        cv2.fillPoly(mask, [self.at(outline).round().astype(np.int32)], 255, cv2.LINE_AA)
        return blur(mask.astype(np.float32) / 255, soft)

    def move(self, mask, affine):
        """What `mask` cuts out of the painting, laid where `affine` (in the painting's coordinates) sends it."""
        frame = np.array([[1 / FINE, 0, self.x], [0, 1 / FINE, self.y], [0, 0, 1]], np.float64)
        m = (np.linalg.inv(frame) @ np.vstack([affine, [0, 0, 1]]) @ frame)[:2]
        a = cv2.warpAffine(mask, m, self.size)[..., None]
        self.work = self.work * (1 - a) + cv2.warpAffine(self.wood * mask[..., None], m, self.size)

    def grid(self):
        yy, xx = np.mgrid[0:self.size[1], 0:self.size[0]].astype(np.float32)
        return xx / FINE + self.x, yy / FINE + self.y

    def onto(self, picture):
        out = picture.copy()
        out[self.y:self.y + self.h, self.x:self.x + self.w] = cv2.resize(self.work, (self.w, self.h), interpolation=cv2.INTER_AREA)
        return out.clip(0, 255)


# ───────────────────────────── The ground ─────────────────────────────

CART = zone(
    [(158, 420), (180, 412), (258, 410), (278, 428), (300, 456), (320, 478), (326, 514), (300, 524), (262, 534), (238, 548), (200, 548), (188, 522), (160, 512), (156, 470)],
    # its cable, in two loops
    [(300, 484), (330, 498), (352, 480), (374, 484), (390, 504), (380, 526), (330, 540), (300, 544), (250, 572), (238, 552), (256, 536), (300, 522), (318, 516), (300, 508)],
    [(238, 540), (330, 530), (372, 546), (384, 538), (384, 518), (412, 512), (420, 536), (402, 546), (400, 560), (376, 572), (330, 562), (262, 574), (238, 564)])
LAWN = zone([(138, 380), (240, 430), (330, 470), (420, 486), (470, 494), (460, 520), (452, 560), (420, 600), (392, 585), (300, 575), (284, 572), (200, 572), (150, 540), (140, 500)])

# The print at the foot of the gate goes with none of the layers: a whole gate stands on it.
UNDER_THE_GATE = zone([(296, 735), (340, 732), (344, 762), (310, 766), (296, 758)])
HOOVES_IN_THE_LANE = zone(
    [(294, 768), (335, 766), (338, 800), (296, 802)], [(238, 806), (284, 804), (284, 862), (236, 862)], [(166, 858), (220, 856), (220, 900), (166, 900)],
    [(104, 916), (150, 914), (150, 962), (102, 962)], [(40, 970), (88, 968), (88, 1008), (40, 1008)])
HOOVES_BETWEEN_THE_BEDS = zone(
    [(502, 466), (530, 462), (535, 506), (505, 510)], [(536, 488), (560, 476), (566, 512), (536, 514)], [(528, 426), (562, 424), (562, 452), (528, 452)],
    [(574, 398), (604, 398), (604, 428), (574, 428)], [(606, 376), (636, 376), (636, 404), (606, 404)])
PLANKS_IN_THE_LANE = zone([(180, 784), (262, 770), (274, 778), (270, 792), (196, 824), (180, 812)], [(30, 898), (124, 874), (134, 884), (130, 904), (44, 930), (30, 920)])
LANE = zone([(0, 890), (100, 820), (200, 740), (290, 738), (410, 770), (400, 800), (340, 860), (260, 930), (200, 980), (170, 1024), (0, 1024)])
PATH = zone([(500, 470), (560, 440), (640, 385), (700, 372), (712, 376), (660, 410), (620, 440), (590, 475), (560, 500), (540, 510), (520, 520), (470, 520)])


def ground(picture):
    """The lawn, the lane and the path of the week after, in this morning's light."""
    wrecks = grown(np.maximum.reduce([CART, UNDER_THE_GATE, HOOVES_IN_THE_LANE, HOOVES_BETWEEN_THE_BEDS, PLANKS_IN_THE_LANE]), 5)
    for hole, around, reach in [(CART, LAWN, 40), (UNDER_THE_GATE | HOOVES_IN_THE_LANE | PLANKS_IN_THE_LANE, LANE, 40), (HOOVES_BETWEEN_THE_BEDS, PATH, 30)]:
        picture = through(picture, relit(LATER, PAINTING, around & ~wrecks, reach), grown(hole, 3), 1.6)
    return picture


# ───────────────────────────── The net ─────────────────────────────

NET = zone([(534, 328), (700, 250), (780, 190), (812, 184), (842, 190), (866, 214), (874, 244), (872, 300), (856, 316), (846, 322), (838, 300), (836, 276), (822, 262), (812, 300), (780, 306),
            (778, 352), (746, 360), (726, 366), (718, 384), (690, 384), (640, 374), (612, 372), (560, 364), (534, 362)])
GRASS_BY_THE_CAR = zone([(470, 318), (520, 296), (560, 300), (612, 290), (646, 268), (676, 246), (700, 238), (760, 236), (812, 300), (790, 340), (770, 392), (745, 392), (716, 384), (700, 372), (560, 362), (470, 330)])
HEDGE = zone([(652, 150), (770, 140), (870, 150), (872, 240), (760, 236), (700, 240), (676, 244), (664, 190)])
# Flowers that would be recognised if they came back every few steps.
ONE_OF_A_KIND = zone([(668, 234), (712, 234), (712, 258), (668, 258)], [(508, 336), (566, 336), (566, 372), (508, 372)], [(774, 296), (800, 296), (800, 345), (770, 345)])


def without_net(picture):
    return grow(picture, NET, (GRASS_BY_THE_CAR | HEDGE) & ~ONE_OF_A_KIND, (440, 120, 450, 290))


# ───────────────────────────── The barrier ─────────────────────────────

ARM = zone([(455, 522), (468, 501), (498, 503), (604, 599), (606, 622), (596, 634), (588, 634), (574, 624), (456, 533)])
TALL_GRASS = zone([(420, 486), (456, 500), (458, 534), (500, 574), (530, 524), (560, 533), (640, 555), (700, 570), (690, 580), (640, 572), (618, 574), (604, 574), (584, 584), (586, 622), (553, 600),
                   (552, 582), (531, 582), (530, 648), (512, 640), (490, 612), (470, 604), (478, 560), (440, 545), (410, 530)])
# Where the arm was, and the fence it hid.
FENCE_BEHIND_ARM = zone([(455, 522), (468, 501), (498, 503), (604, 599), (606, 622), (601.5, 650), (585.6, 650), (584, 624), (576.5, 627), (565, 632), (565, 618), (553.5, 604), (553.5, 640), (532, 640),
                         (531, 584), (456, 533)])


def without_barrier(picture):
    ground_grown = grow(picture, ARM, TALL_GRASS, (390, 450, 320, 210))
    bench = Bench(ground_grown, (430, 480, 220, 220))
    # The post the arm lay on: its own wood carried up, under the lit end of the next pale.
    post = bench.cut([(532.6, 602), (552.8, 602), (552.8, 642), (532.6, 642)], 80, 160)
    end = bench.cut([(624.6, 580.6), (639.6, 580.4), (639.6, 592), (624.6, 592)], 80, 48)
    fading = np.repeat(np.clip((40 - np.arange(48)) / 22, 0, 1)[:, None].astype(np.float32), 80, 1)
    bench.lay(post[::-1], [(532.6, 581), (552.8, 579.5), (552.8, 611), (532.6, 611)])
    bench.lay(end, [(532, 578.2), (553.4, 576.8), (553.4, 589), (532, 590.4)], fading)
    # The short pale beside it, and the two faces of the post that carried the pivot.
    bench.lay(post[20:110, 30:66], [(566.4, 609), (575.4, 606), (575.4, 625.6), (566.4, 629.8)])
    bench.lay(end[:, 4:-4], [(566, 606.6), (575.8, 603.8), (575.8, 612), (566, 614.8)], fading[:, 4:-4])
    far = bench.cut([(600.8, 640), (614.4, 634), (614.4, 668), (600.8, 674)], 56, 150)
    near = bench.cut([(586.2, 640), (600.8, 637), (600.8, 674), (586.2, 677)], 60, 150)
    bench.lay(far[::-1], [(600.8, 589), (610.5, 586.5), (610.5, 634), (600.8, 641)])
    bench.lay(near[::-1], [(585.8, 585.5), (601, 588.6), (601, 640), (586.2, 642)])
    for x, top, foot in [(566.2, 607, 629.6), (575.6, 604, 625.4)]:
        (a, b) = bench.at([(x, top), (x, foot)]).round().astype(int).tolist()
        cv2.line(bench.work, a, b, (18, 24, 34), 3, cv2.LINE_AA)
    return through(picture, bench.onto(ground_grown), grown(FENCE_BEHIND_ARM, 3), .8)


# ───────────────────────────── The lamp ─────────────────────────────

LAMP = zone([(135.5, 238), (146, 234), (154, 226), (168, 222), (180, 226), (185, 233), (189, 243), (213, 253), (215, 259), (202, 267), (200, 276), (194, 282), (178, 283), (170, 278), (158, 278), (150, 262),
             (147, 262), (147, 276), (140, 293), (133, 293), (133.5, 262)])
CLAMP = zone([(113, 241), (137, 241), (135, 293), (131.5, 293), (128, 280), (128, 254), (113, 254)])
LIT_POST = zone([(116, 258), (136, 258), (133, 330), (130, 420), (126, 480), (114, 480), (114, 330)])
BULB = (186, 272)


def without_lamp(picture):
    """Its place taken by the mist beyond the camera, and its light by the colours the post and the fence have above and beside it."""
    lab = to_lab(picture)
    hole = grown(LAMP, 3)
    # A stretch of the same mist, in the tone of the mist around the lamp less the yellow the lamp gives it.
    far = np.roll(lab, (104, -92), axis=(0, 1))
    ring = ((grown(LAMP, 25) > 0) & (hole == 0) & (YY < 282 - (XX - 150) * .36) & (XX > 138) & (lab[..., 0] > 45)).astype(np.float32)
    tone = blur(lab * ring[..., None], 16) / (blur(ring, 16)[..., None] + 1e-6)
    tone[..., 2] = np.minimum(tone[..., 2], 9.5)
    picture = through(picture, to_bgr(tone + far - blur(far, 26)), hole, 1.2)
    # The pale whose head the bulb hid takes its neighbour's.
    bench = Bench(picture, (140, 230, 100, 100))
    head = bench.shape([(163.4, 281.5), (174, 278.6), (180.4, 281.6), (180.4, 290), (163.4, 290)], 1.6)
    bench.move(head, cv2.getAffineTransform(np.float32([(163.4, 279.5), (180.4, 279.5), (163.4, 292)]), np.float32([(194.4, 267.4), (208, 267.4), (194.4, 279)])))
    picture = bench.onto(picture)
    # The post under the clamp, from the wood above it.
    wood = np.roll(picture, (26, -1), axis=(0, 1))
    wood[267:294] = np.roll(picture, (53, -2), axis=(0, 1))[267:294]
    lab = to_lab(through(picture, wood, CLAMP, 1))
    # The side of the post it lit.
    lit = np.clip((lab[..., 2] - 13) / 16, 0, 1) * np.clip((lab[..., 1] - 6) / 7, 0, 1) * blur(LIT_POST.astype(np.float32) / 255, 1.5)
    lit = np.clip(blur(lit, .7) * 1.25, 0, 1)[..., None]
    unlit = np.dstack([17 + (lab[..., 0] - 17) * .33, 5 + (lab[..., 1] - 5) * .2, 7 + (lab[..., 2] - 7) * .2])
    lab = lab * (1 - lit) + unlit * lit
    # Its halo on the mist and the fence.
    halo = np.exp(-(np.hypot((XX - BULB[0]) * .95, YY - BULB[1]) / 52) ** 2) * np.clip((YY - 236) / 40, 0, 1)
    lab[..., 2] -= np.maximum(lab[..., 2] - 7, 0) * .72 * halo
    lab[..., 1] -= np.maximum(lab[..., 1] - 4, 0) * .4 * halo
    lab[..., 0] -= np.maximum(lab[..., 0] - 34, 0) * .34 * halo
    # Only as far as its light reached: the rest of the picture stays the painting to the pixel.
    return through(picture, to_bgr(lab), zone([(104, 226), (320, 226), (320, 400), (136, 400), (130, 484), (110, 484)]), 3)


# ───────────────────────────── The gate ─────────────────────────────

SLOPE = .167  # the line of the fence, on which a whole gate stands
SAG = .2434  # the slope of the straps on the leaf that hangs
LEFT_HINGE, RIGHT_HINGE = 189.6, 420.5
FOOT = lambda x: 719.5 + (x - 188) * SLOPE
PLANK_W, PLANK_H = 23 * FINE, 143 * FINE
# The four planks still nailed to the leaf that stands, and for each the rows its two straps cross once it is
# straight, with how far down the wood from above gives way to the wood from below.
PLANKS = [
    ([(192.2, 581), (214.8, 576.5), (203.2, 721), (186.2, 718)], [(44, 140, .16), (392, 486, .8)]),
    ([(214.6, 578.5), (236.8, 576), (221.6, 727.5), (203.4, 721.5)], [(56, 158, .2), (396, 498, .6)]),
    ([(236.6, 577), (259.4, 574.5), (238.6, 730), (221.8, 727)], [(76, 172, .3), (404, 498, .5)]),
    ([(260, 573.5), (283.8, 574), (255.4, 735.5), (238.8, 730)], [(90, 192, .35), (408, 498, .5)]),
]
# Each leaf: from where to where, its planks (which one, turned round or not) and how much taller each is cut.
LEAVES = [
    (189, 303.5, [(0, False), (1, False), (2, False), (3, False), (1, True)], [-1, 1.5, 0, 2, -.5]),
    (305, 421, [(3, True), (2, True), (0, False), (3, False), (2, False)], [0, 1.5, -1, 1, -.5]),
]
STRAPS = [
    ([(173.6, 592.6), (189.6, 590), (190.6, 597.5), (256, 612.6), (261.8, 617.5), (261.8, 624), (256.6, 628.4), (250, 627.4), (190, 613.6), (189.4, 618), (174, 617.6)], (189.6, 604), 606),
    ([(172.6, 679), (184.6, 677.6), (185.4, 682.8), (246, 697.8), (250.2, 703.6), (249.6, 709.6), (245, 712.4), (238, 711.4), (185.4, 697.6), (185, 701.4), (172.6, 700.8)], (185, 690), 690.5),
]
STRAP_END = [(247, 610.4), (256, 612.6), (261.8, 617.5), (261.8, 624), (256.6, 628.4), (247, 626.4)]
RAISED = 93  # how much of the right post is gone


def bridged(board, top, foot, turn):
    """The wood behind a strap: the grain above and below it carried across, one giving way to the other around `turn`."""
    out, rows = board.copy(), foot - top
    span = min(.5, 2 * turn, 2 * (1 - turn))
    for i in range(rows):
        t = np.clip((i / rows - turn + span / 2) / span, 0, 1)
        below = foot + rows - i
        out[top + i] = board[max(0, top - 1 - i)] * (1 - t) + board[below if below < len(board) else max(0, 2 * len(board) - 2 - below)] * t
    return out


def hang(bench, outline, hinge, to, mirrored=False):
    """A strap taken off the hanging leaf and laid from the hinge `to`, along the line of the fence."""
    side = -1 if mirrored else 1
    turn = SLOPE * side - SAG
    bench.move(bench.shape(outline), np.array([[side, 0, to[0] - side * hinge[0]], [turn, 1, to[1] - hinge[1] - turn * hinge[0]]], np.float64))


def with_whole_gate(picture):
    # The lawn where the tops of the leaning planks rose, and the lane where the end of one lay.
    picture = grow(picture, zone([(187, 602), (188, 574), (236, 570), (262, 568), (290, 570), (303, 586), (312, 604), (330, 622)]),
                   zone([(190, 520), (240, 520), (300, 540), (420, 560), (440, 600), (420, 614), (395, 640), (350, 612), (312, 590), (296, 566), (262, 562), (196, 566)]), (180, 500, 280, 150))
    picture = grow(picture, zone([(336, 738), (352, 744), (372, 742), (424, 744), (424, 762), (380, 768), (338, 764)]),
                   zone([(200, 742), (290, 742), (336, 744), (338, 766), (420, 772), (380, 800), (330, 840), (240, 880), (180, 820), (270, 760)]), (170, 720, 280, 180))
    bench = Bench(picture, (130, 530, 420, 260))
    before = bench.work
    xx, yy = bench.grid()
    # The shade at the foot of the leaves, before they stand.
    below = yy - FOOT(xx)
    shade = .42 * np.exp(-np.maximum(below, 0) / 6) * np.clip((xx - 186) / 6, 0, 1) * np.clip((424 - xx) / 6, 0, 1) * (below > -8)
    bench.work = bench.work * (1 - blur(shade, 2)[..., None])

    planks = []
    for corners, straps in PLANKS:
        board = bench.cut(corners, PLANK_W, PLANK_H)
        for strap in straps:
            board = bridged(board, *strap)
        planks.append(board)
    # Weeds stand before the foot of the first one: its wood is carried down to the ground.
    planks[0][470:] = planks[0][470 - (PLANK_H - 470):470][::-1]
    planks[0][-8:] = planks[1][-8:]
    for x0, x1, order, taller in LEAVES:
        step = (x1 - x0) / len(order)
        for i, ((n, turned), more) in enumerate(zip(order, taller)):
            left, right = x0 + i * step, x0 + (i + 1) * step
            bench.lay(planks[n][:, ::-1] if turned else planks[n],
                      [(left, FOOT(left) - 141 - more), (right, FOOT(right) - 141 - more), (right, FOOT(right)), (left, FOOT(left))])
    right_post(bench, before, xx, yy)
    whole_neighbour(bench)
    down = (RIGHT_HINGE - LEFT_HINGE) * SLOPE
    for outline, hinge, y in STRAPS:
        hang(bench, outline, hinge, (LEFT_HINGE, y))
        hang(bench, outline, hinge, (RIGHT_HINGE, y + down), mirrored=True)
    # The bolt that holds the two leaves together: the round end of a strap, both ways.
    for mirrored in (True, False):
        hang(bench, STRAP_END, (247, 618.4), (304.4, 655), mirrored)
    return bench.onto(picture)


def right_post(bench, before, xx, yy):
    """The stub of the right post as tall again as the left one: its own head raised, on the wood of the tall post at the left."""
    grain = bench.cut([(138.6, 556), (158.6, 556), (158.6, 668), (138.6, 668)], 30 * FINE, 110 * FINE)

    def like(piece, corners):
        # One ramp of light for the three channels: scaled apart, the dark of a crack would turn blue.
        there, own = bench.cut(corners, 20 * FINE, 40 * FINE).reshape(-1, 3), piece.mean(2)
        light = (own - own.mean()) * np.clip(there.mean(1).std() / own.std(), .6, 1.3) / there.mean() + 1
        return (there.mean(0) * np.maximum(light, .12)[..., None]).clip(0, 255)

    bench.lay(like(grain[:, ::-1], [(454, 718), (465, 712), (463, 752), (452, 758)]), [(450.6, 712 - RAISED), (469.6, 703 - RAISED), (467.6, 745), (449.4, 752)])
    bench.lay(like(grain, [(428, 722), (447, 725), (446, 760), (425, 758)]), [(424.2, 707.4 - RAISED), (451, 712.4 - RAISED), (449.4, 752), (421.4, 748)])
    # The foot of the stub comes back under the new wood along the grain, not along a line.
    uneven = np.interp(xx[0], np.arange(415, 475, 1.4), np.random.default_rng(7).uniform(-9, 9, 43))[None]
    foot = (np.clip((yy - 733 - uneven) / 5, 0, 1) * ((xx > 416) & (xx < 472)))[..., None]
    bench.work = bench.work * (1 - foot) + before * foot
    head = bench.shape([(423.6, 705), (446, 694.4), (470.4, 701.4), (470, 712), (452, 722), (424, 716)]) * (1 - np.clip((yy - 709 - (xx - 424) * .12 - uneven * .3) / 6, 0, 1))
    bench.move(head, np.array([[1, 0, 0], [0, 1, -RAISED]], np.float64))


def whole_neighbour(bench):
    """The fence post beside it, split at the neck when the gate went: its wood carried up to its head."""
    front = bench.cut([(473, 667), (498.6, 671), (498.2, 706), (471.4, 702)], 100, 140)
    side = bench.cut([(499.4, 671), (513.4, 664), (512.6, 700), (498.6, 706)], 56, 140)
    head = bench.cut([(480.4, 625), (494.4, 617), (515, 621), (500.4, 629.4)], 100, 40)
    leaf = bench.shape([(503, 652), (508, 645), (521, 644), (521, 658), (509, 660)], .8) * (to_lab(bench.wood)[..., 2] > 24)
    bench.lay(side[::-1], [(500.4, 629.4), (515, 621), (514, 660), (499.4, 668)])
    bench.lay(front[::-1], [(473.4, 625.6), (500.4, 629.4), (499.4, 668), (473, 664)])
    bench.lay(head, [(473.4, 625.6), (489.6, 616.8), (515, 621), (500.4, 629.6)])
    bench.move(blur(leaf.astype(np.float32), .8), np.eye(2, 3))


# ───────────────────────────── The base and its layers ─────────────────────────────

HOOVES = HOOVES_IN_THE_LANE | HOOVES_BETWEEN_THE_BEDS


def frame(x, y, w, h):
    return zone([(x, y), (x + w, y), (x + w, y + h), (x, y + h)])


# What each layer puts back, and the part of the painting it may touch, less what the ones before it have taken: no two
# of them share any, so each can be laid without the others. The rules are src/core/pictures.ts's.
LAYERS = {
    "morning_hooves": grown(HOOVES, 9),
    "morning_barrier": grown(FENCE_BEHIND_ARM, 9),
    "morning_lamp": frame(100, 216, 230, 180) | frame(100, 390, 36, 102),
    "morning_net": frame(520, 170, 370, 230),
    "morning_horn": frame(140, 400, 300, 166),
    "morning_gate": frame(24, 566, 506, 374),
}


def cover(base, wanted, allowed):
    """How much of `wanted` is laid at each pixel so that the garden is `wanted` again: whole wherever the two differ, nothing beyond."""
    differs = ((np.abs(base - wanted).max(2) > 3.5) & (allowed > 0)).astype(np.uint8) * 255
    differs = cv2.morphologyEx(differs, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    whole = cv2.morphologyEx(differs, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    return np.clip(blur(grown(whole, 5).astype(np.float32), 1.5) * 2, 0, 255)


def ship(name, image, manifest, alpha=None):
    size = (SHIPPED_WIDTH, round(HEIGHT * SHIPPED_WIDTH / WIDTH))
    rgb = Image.fromarray(image.clip(0, 255).round().astype(np.uint8)[..., ::-1]).resize(size, Image.LANCZOS)
    file = f"plates/{name}.webp"
    if alpha is None:
        rgb.save(ROOT / "public/assets" / file, quality=84, method=6)
        manifest[name] = {"file": file, "w": size[0], "h": size[1]}
        return rgb
    rgb.putalpha(Image.fromarray(alpha.round().astype(np.uint8)).resize(size, Image.LANCZOS))
    left, top, right, bottom = rgb.getchannel("A").point(lambda a: 255 if a > 2 else 0).getbbox()
    cut = rgb.crop((left, top, right, bottom))
    cut.save(ROOT / "public/assets" / file, quality=88, alpha_quality=100, method=6)
    manifest[name] = {"file": file, "w": cut.width, "h": cut.height, "x": left, "y": top}
    return cut


def main():
    with_ground = ground(PAINTING)
    base = with_whole_gate(without_lamp(without_barrier(without_net(with_ground))))
    # The broken gate goes back over a lane without its prints: they have a layer of their own.
    no_hooves = through(PAINTING, with_ground, grown(HOOVES | UNDER_THE_GATE, 3), 1.6)
    listed = MANIFEST.read_text()
    manifest = json.loads(listed)
    sheet = {"base": ship(BASE, base, manifest)}
    taken = np.zeros((HEIGHT, WIDTH), np.uint8)
    for name, ground_of in LAYERS.items():
        wanted = PAINTING if name == "morning_hooves" else no_hooves
        alpha = cover(base, wanted, ground_of & ~grown(taken, 9))
        taken |= (alpha > 0).astype(np.uint8) * 255
        sheet[name] = ship(name, wanted, manifest, alpha)
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n" * listed.endswith("\n"))
    for name in sheet:
        file = PLATES / f"{BASE if name == 'base' else name}.webp"
        print(f"{file.name}: {sheet[name].width}x{sheet[name].height}, {file.stat().st_size / 1024:.0f} KB")
    if "--sheet" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--sheet") + 1])
        out.mkdir(parents=True, exist_ok=True)
        whole = sheet.pop("base").copy()
        whole.save(out / "morning-yard-base.png")
        for name, layer in sheet.items():
            place = manifest[name]
            whole.paste(layer, (place["x"], place["y"]), layer)
        whole.save(out / "morning-yard-everything.png")


if __name__ == "__main__":
    main()
