#!/usr/bin/env python3
"""The rabbit hanging by its teeth from Hugo's sleeve, taken apart so that it can fight.

    python tools/orchard-fight.py [--look <dir>]

The second cel of `public/assets/sprites/orchard_cels_guard.webp` is one picture: the animal, its jaws on the wound, and
the scraps of cloth under them. Nothing of it is painted again. The bake

- cuts off it what is moved by itself: both ears, the tail, the hind legs and the foot folded against them, the foreleg
  that holds the sleeve;
- grows what they hid out of its own coat: the top of its skull, its rump, its belly and its chest, the shin behind the
  folded foot, the leg the far foot hangs from;
- leaves the cloth round the wound to the arm;
- narrows its eye and shuts it, drawing the skin of its brow down over the ball.

The first cel, the arm without it, was painted torn. The bake also mends that sleeve out of its own cloth, for the moment
before the teeth are in it.

`public/assets/sprites/orchard_fight.webp` holds the pieces. `src/render/orchard-fight.json` says where each is in the
sheet and where it was on the cel, in the cel's own pixels: drawn there, they are the cel. It also says which squares of
a bent piece hold any paint. `--look` writes pictures to check by eye.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import SPRITES, Sheet, look, published, run_in, smooth  # noqa: E402
from retouch import ROOT, curve, ink, over, sewn  # noqa: E402

LAYOUT = ROOT / "src/render/orchard-fight.json"
W, H = 527, 640
# The line of this painting, BGR.
INK = (10, 14, 20)
# The side of the squares a piece is bent by.
CELL = 20

# Everything below is in pixels of the cel, 527 x 640. An outline is closed. Its root, where there is one, is the side
# that grows out of the trunk: no line was painted there, and the piece melts away.
NEAR_EAR = [(183, 207), (177, 205), (172, 203), (167, 200.8), (160, 201), (150, 201), (140, 201), (125, 199), (105, 186), (85, 172), (50, 158), (40, 118),
            (100, 118), (150, 128), (171, 144.5), (177, 148.5), (183, 153), (189, 158.5), (194, 162), (199.5, 167.5), (204.5, 173), (209, 179)]
NEAR_EAR_ROOT = [(209, 179), (208, 190), (203, 199), (196, 208), (190, 210), (183, 207)]
FAR_EAR = [(246, 166), (241, 172.5), (238, 173.2), (234, 171), (229, 169), (226, 171.3), (221, 169.3), (218, 172.6), (214, 170.4), (209, 173.5), (204.5, 173),
           (199.5, 167.5), (194, 162), (189, 158.5), (183, 153), (177, 148.5), (171, 144.5), (150, 125), (120, 110), (120, 80), (200, 80), (246, 140)]
TAIL = [(31, 372), (33.5, 375), (36, 381), (39, 388), (43, 394), (48, 400), (52, 405), (55, 412), (58, 424), (20, 426), (-4, 410), (-4, 338), (24, 338), (27, 348),
        (28.6, 358), (29.8, 366)]
SHIN = [(68.5, 369), (63.5, 378), (56, 380), (51, 385.5), (48.5, 392), (48.5, 399), (51.5, 406), (54, 415), (56, 425), (55, 435), (53, 445), (50, 452),
        (44, 460), (38, 469), (32, 478), (30, 500), (40, 522), (66, 522), (84, 508), (84, 480), (80, 470), (88, 460), (100, 455), (96, 440), (91, 426),
        (88, 416), (86.5, 409), (89, 402), (95, 396), (104, 391), (113, 384), (121, 373), (126, 362), (106, 352), (88, 353)]
SHIN_ROOT = [(121, 373), (126, 362), (106, 352), (88, 353)]
SOLE = [(64, 452), (64, 445), (68, 441), (74, 434.3), (82, 429.3), (92, 423.5), (100, 418.5), (110, 411.3), (116, 406.5), (120, 400), (125, 394.5),
        (131, 390.3), (137, 388.5), (142.5, 391), (146.5, 397), (148, 408), (146, 418), (142, 425), (141, 433), (137.5, 439), (133, 442), (122, 445.4),
        (113, 448.3), (105, 451.5), (97, 456), (88, 461), (80, 467), (77, 472), (68, 470), (62, 462)]
SOLE_ROOT = [(77, 472), (68, 470), (62, 462), (64, 452)]
FAR_FOOT = [(103.5, 451.8), (113, 448.3), (122, 445.4), (133, 442), (134.6, 437.5), (137.5, 441), (138, 455), (137, 464), (132, 470), (127, 476.5),
            (122, 476), (119, 478), (114, 476), (108, 468.5), (104, 461)]
FORELEG = [(149, 284), (147.5, 292), (146, 300), (147.5, 306), (145, 313), (148, 318), (147, 325), (151, 330), (155, 334), (160, 340), (166, 338.5),
           (172, 341), (177, 342), (184, 340), (190, 337.4), (196, 334.8), (203, 333.6), (204, 337), (203, 352), (212, 372), (262, 372), (262, 336),
           (256, 326), (254.5, 318), (249, 313), (243, 311), (236, 310.6), (230, 309.6), (225, 307.5), (220, 304.3), (214, 302.8), (206, 305), (199, 303),
           (193, 299.4), (185, 297.3), (178, 298), (172, 294), (163, 288)]
FORELEG_ROOT = [(178, 298), (172, 294), (163, 288), (149, 284)]
# The cloth that was painted with the animal: under its jaws, and past its brow.
WOUND = [(224, 307.5), (228, 302), (233, 297), (238, 293), (243, 290.4), (250, 288), (258, 286.2), (264, 285), (268, 288), (275, 300), (276, 318), (262, 322),
         (254.5, 318), (249, 313), (243, 311), (236, 310.6), (230, 309.6)]
SLEEVE = [(290, 212), (292, 220), (293.5, 228), (297, 234), (302, 239), (305.5, 245), (312, 245), (312, 212)]
# Strokes of speed beside the animal, and the last threads of the cuts: they are nobody's.
LOOSE = [[(160, 396), (158, 391), (174, 368), (183, 366), (183, 376), (168, 394)], [(187, 358), (186.5, 352), (192, 344), (197.4, 337.6), (202, 336), (202, 344), (194, 357)],
         [(132, 480), (131, 470), (137, 455), (146, 450), (146, 462), (138, 478)], [(199, 331), (207, 328), (207, 343), (197, 341)],
         [(165, 139), (171, 143), (185, 153), (203, 170), (205, 176), (198, 170), (180, 155)], [(85.5, 408), (88.5, 411), (92.5, 427), (89, 428)]]
# The edge of its brow over the ball of its eye, and the rim of the skin under the ball. They close between its corners.
BROW = [(217, 228.5), (224, 227.6), (231, 225.6), (238, 223.9), (245, 224.6), (251, 229), (255, 236), (259, 242), (264, 246)]
UNDER = [(217, 232), (226, 238), (231, 243), (237, 246.3), (243, 246.8), (249, 245), (255, 245.4), (264, 247)]
CORNERS = (221, 258)
# The two sides of the sleeve as they ran before it was torn, and what the cloth of two folds lower is laid over.
SIDES = [[(291, 195), (281, 215), (268, 238), (256, 258), (239, 281), (220, 301), (210, 313), (193, 335), (185, 350), (176, 369), (166, 390), (157, 415), (152, 436),
          (139, 462), (126, 496), (112, 518), (98, 540)],
         [(408, 215), (405, 250), (402, 285), (393, 310), (381, 340), (378, 365), (370, 395), (358, 420), (346, 447), (342, 470), (335, 500), (322, 520), (321, 545)]]
TORN = [(300, 236), (318, 238), (338, 248), (356, 268), (362, 292), (356, 318), (344, 342), (328, 362), (310, 370), (292, 372), (270, 369), (256, 374), (238, 374), (226, 362),
        (206, 356), (179, 359), (190, 331), (207, 309), (236, 277), (253, 254), (262, 238)]


# ---------------------------------------------------------------- the tools

def mask(outline, soft=.5, grow=0.):
    """The inside of an outline, carried `grow` pixels past it, or short of it."""
    fine = np.zeros((H * 4, W * 4), np.uint8)
    cv2.fillPoly(fine, [np.round(np.array(outline, np.float32) * 64).astype(np.int32)], 255, cv2.LINE_AA, shift=4)
    if grow:
        brush = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(abs(grow) * 8) | 1,) * 2)
        fine = (cv2.dilate if grow > 0 else cv2.erode)(fine, brush)
    if soft:
        fine = cv2.GaussianBlur(fine, (0, 0), soft * 4)
    return cv2.resize(fine, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32)[..., None] / 255


def away(points):
    """How far each pixel is from a line."""
    drawn = np.full((H, W), 255, np.uint8)
    cv2.polylines(drawn, [np.round(np.array(points, np.float32) * 16).astype(np.int32)], False, 0, 1, cv2.LINE_8, shift=4)
    return cv2.distanceTransform(drawn, cv2.DIST_L2, 5)[..., None]


def line(picture, points, width=1.9):
    return ink(picture, curve(points), width, INK)


def alone(cover):
    """The largest thing of a cut, without the crumbs round it."""
    _, labels, stats, _ = cv2.connectedComponentsWithStats((cover[..., 0] > .12).astype(np.uint8), connectivity=8)
    largest = labels == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
    return cover * cv2.dilate(largest.astype(np.uint8), np.ones((3, 3), np.uint8))[..., None]


def limb(outline, root, fade):
    """A limb as it lies over the trunk: whole, and gone at its root."""
    return mask(outline) * smooth(away(root) / fade)


def hidden(outline, root, fade, rim=.6):
    """Where what is under a limb may be painted again: only where the limb hides it altogether."""
    return mask(outline, .5, -rim) * smooth((away(root) - fade * .85) / (fade * .35))


def unspilt(paint, cover):
    """Its outline without the magenta it was cut out of: nearest the edge, what is redder and bluer than green is ink."""
    rim = 1 - cv2.erode(cover, np.ones((13, 13), np.uint8))[..., None]
    spill = np.clip(np.minimum(paint[..., 0], paint[..., 2]) - paint[..., 1] - 4, 0, None)[..., None] * smooth(rim * 3)
    return (paint - spill * np.float32((1, .2, .8))).clip(0, 255).astype(np.float32)


class Rabbit:
    """The cel, and the pieces cut out of it: each the paint of a whole cel, and how much of it the piece covers."""

    def __init__(self):
        cel = np.asarray(Image.open(SPRITES / "orchard_cels_guard.webp").convert("RGBA")).astype(np.float32)[:, W:]
        self.cover = cel[..., 3:] / 255
        self.paint = unspilt(cel[..., 2::-1], self.cover)
        self.yy, self.xx = np.mgrid[0:H, 0:W].astype(np.float32)[..., None]

    def coat(self, dx, dy):
        """Its own fur, from `dx`, `dy` away."""
        return cv2.warpAffine(self.paint, np.float32([[1, 0, -dx], [0, 1, -dy]]), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

    def trunk(self):
        limbs = [NEAR_EAR, FAR_EAR, TAIL, SHIN, SOLE, FAR_FOOT, WOUND, SLEEVE, FORELEG, *LOOSE]
        paint, cover = self.paint, self.cover * np.prod([1 - mask(outline) for outline in limbs], axis=0)
        skull = [(206.5, 172.5), (203, 179), (199, 185.5), (194.5, 191.5), (189.5, 197), (183.5, 201), (176, 204), (169, 206.5)]
        rump = [(47, 396.5), (53, 404), (61, 409.5), (70, 411.5), (79, 409.5), (86, 405.5), (92, 400.5), (98, 395), (104, 390), (110, 382)]
        belly = [(150, 391), (145, 393.4), (139, 396.5), (131, 401.5), (122, 408), (112, 414)]
        chest = [(224, 303.5), (217, 311), (209, 321.5), (202, 331), (197, 337.5)]
        brown = np.zeros_like(paint)
        brown[270:410, 130:250] = sewn(paint, [(139, 338, 172, 384)], 140, 120, block=16, lap=6, seed=3)
        for where, fur, edge, width, rest in [
            (hidden(NEAR_EAR, NEAR_EAR_ROOT, 10), self.coat(30, 2) * .96, skull, 1.7, [(172, 214), (199, 214), (214, 200), (216, 178)]),
            # Its underside is in the shade.
            (hidden(SHIN, SHIN_ROOT, 22, .4), self.coat(4, -36) * (1 - .45 * smooth((self.yy - 384) / 26)), rump, 2.,
             [(118, 384), (130, 372), (126, 346), (66, 346), (36, 380)]),
            (mask(SOLE, .5, -.4), self.coat(14, -30) * .8, belly, 1.9, [(106, 417), (99, 418), (99, 404), (112, 390), (128, 378), (150, 376)]),
            (hidden(FORELEG, FORELEG_ROOT, 15), brown * (1 - .55 * smooth((self.xx - 160) / 42)), chest, 2.,
             [(190, 343), (160, 344), (142, 330), (142, 280), (176, 280), (206, 296)]),
        ]:
            paint = over(paint, line(fur, edge, width), where)
            cover = np.maximum(cover, mask(edge + rest, .45))
        return paint, alone(cover)

    def far_ear(self):
        """Its root goes on behind the near ear and the skull."""
        root = [(171, 145), (175, 151), (181.5, 160.5), (189, 171), (197, 181), (206, 188), (222, 189), (236, 184), (240, 172), (236, 166), (222, 166), (206, 160),
                (192, 154), (180, 146)]
        known = (mask(FAR_EAR, 0, -2.5) > .9) & (self.cover > .97)
        box = (120, 80, 260, 200)
        _, tone = run_in(self.paint, 1 - known.astype(np.float32), box, known[..., 0], soft=1.2)
        skin = np.zeros_like(self.paint)
        skin[box[1]:box[3], box[0]:box[2]] = tone
        hair = self.coat(-6, -16)
        skin = (skin + (hair - cv2.GaussianBlur(hair, (0, 0), 5)) * .6) * (1 - .5 * smooth((self.yy - 160) / 22))
        paint = over(self.paint, line(skin, root[:5]), mask(root, .4) * (1 - mask(FAR_EAR, .4, .3)))
        return paint, np.maximum(self.cover * mask(FAR_EAR, .5, 1.2), mask(root, .45))

    def near_ear(self):
        return self.paint, alone(self.cover * limb(NEAR_EAR, NEAR_EAR_ROOT, 10))

    def tail(self):
        """Behind the rump, which hides its root."""
        return self.paint, alone(self.cover * mask([(33, 364), (40, 366), (46, 376), (50, 386), (51, 396), (52, 405), (54.5, 412), (55, 420), *TAIL[9:]]))

    def shin(self):
        """With the side of it that the folded foot hides."""
        side = [(87.3, 412), (88.4, 422), (88.2, 432), (86.6, 442), (84, 452), (81, 461), (78.6, 470), (77.2, 478)]
        behind = hidden(SOLE, SOLE_ROOT, 12, .4)
        skin = self.coat(-4, -26) * (1 - .18 * smooth((self.xx - 72) / 16))
        whole = mask(side + [(86, 486), (86, 508), (66, 524), (30, 524), (20, 470), (44, 440), (40, 380), (68, 350), (130, 350), (124, 374), (113, 386), (104, 392),
                             (95, 397), (89, 403)], .45)
        cover = self.cover * mask(SHIN) * (1 - mask(SOLE) * (1 - whole)) * np.maximum(whole, 1 - mask([(84, 408), (120, 408), (120, 480), (76, 480)], .4))
        return over(self.paint, line(skin, side), behind), alone(np.maximum(cover, behind * whole) * smooth(away(SHIN_ROOT) / 22))

    def sole(self):
        return self.paint, alone(self.cover * limb(SOLE, SOLE_ROOT, 12))

    def far_foot(self):
        """With the leg it hangs from, in the shade of the belly."""
        left, right = [(104.5, 452), (104.5, 444), (105, 434), (105, 424), (106, 413), (108, 400)], [(120, 396), (128, 404), (132, 416), (134.5, 428), (136, 440)]
        leg = line(line(self.coat(30, -74) * np.float32((.78, .8, .84)), left, 1.7), right, 1.7)
        cover = np.maximum(self.cover * mask(FAR_FOOT, .5, .8), mask(left + right + [(133, 443), (122, 446.4), (113, 449.3)], .45))
        return over(self.paint, leg, 1 - smooth((away([(103, 452), (113, 448.3), (122, 445.4), (134, 441.5)]) - .5) / 3) * mask(FAR_FOOT, .5, .5)), alone(cover)

    def foreleg(self):
        """With the cloth its claws are in."""
        return self.paint, self.cover * limb(FORELEG, FORELEG_ROOT, 15)

    def cloth(self, outline):
        """A little further than it is seen, for the jaws to slide over."""
        return self.paint, self.cover * mask(outline, .5, 1.6)

    def lids(self, down, up):
        """Its eye narrowed: the skin of its brow drawn `down` over the ball, and the skin under it drawn `up`, in pixels, each
        with its own lines and its own edge. Drawn four times as fine as the cel."""
        y, x = (np.mgrid[0:H * 4, 0:W * 4].astype(np.float32) + .5) / 4 - .5
        brow, under = (cv2.GaussianBlur(np.interp(x[0], *np.float32(curve(edge)).T)[None], (0, 0), 5) for edge in (BROW, UNDER))
        between = np.clip((x[:1] - CORNERS[0]) / (CORNERS[1] - CORNERS[0]), 0, 1)
        closing = np.sin(np.pi * between).clip(0) ** .8
        rim = under - up * closing
        edge = np.minimum(brow + down * closing, rim)
        top, foot = brow - 30, under + 16
        above = top + (brow - top) * (y - top) / (edge - top)
        below = under + (foot - under) * (y - rim) / (foot - rim)
        skin = cv2.remap(self.paint, x, np.where((y > top) & (y < edge), above, np.where((y > rim) & (y < foot), below, y)).astype(np.float32), cv2.INTER_CUBIC)
        closing = closing[..., None]
        # The ball is in the shade of its brow.
        shade = ((y >= edge) & (y <= rim))[..., None] * np.exp(-np.abs(y - edge) / 3.2)[..., None] * smooth(closing * 3)
        skin = skin * (1 - shade * np.float32((.45, .4, .33)))
        lash = np.exp(-(np.clip(np.abs(y - edge) - .5 - .6 * closing[..., 0], 0, None) / .45) ** 2)[..., None] * smooth(closing * 4)
        cover = smooth(closing * 6) * smooth((y - top) / 10)[..., None] * smooth((foot - y) / 6)[..., None]
        taken = lambda picture: cv2.resize(picture.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA).reshape(H, W, -1)
        return taken(over(skin, INK, lash)), taken(cover) * self.cover

    def pieces(self):
        """In the order they are drawn."""
        return {
            "wound": self.cloth(WOUND), "sleeve": self.cloth(SLEEVE), "farEar": self.far_ear(), "tail": self.tail(), "farFoot": self.far_foot(),
            "trunk": self.trunk(), "eyeNarrowed": self.lids(8.5, 2), "eyeShut": self.lids(16, 5), "shin": self.shin(), "sole": self.sole(), "nearEar": self.near_ear(),
            "foreleg": self.foreleg(),
        }


def unbitten():
    """The sleeve without its tear: its own cloth from two folds lower, carried up between its two sides."""
    arm = np.asarray(Image.open(SPRITES / "orchard_cels_guard.webp").convert("RGBA")).astype(np.float32)[:, :W]
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    lower = 365 + (y - 232) * 1.05
    left, right = ([np.interp(row, *np.float32(curve(side)).T[::-1]) for row in (y, lower)] for side in SIDES)
    across = left[1] + (x - left[0]) * (right[1] - left[1]) / (right[0] - left[0])
    cloth = cv2.remap(arm, across.astype(np.float32), lower, cv2.INTER_CUBIC)
    return cloth[..., 2::-1], mask(TORN, 2.2) * (cloth[..., 3:] / 255).clip(0, 1)


def squares(alpha, places, bent=("trunk", "nearEar", "farEar", "foreleg")):
    """For each row of squares of a piece that is bent, the first and the last that hold any paint."""
    found = {}
    for name in bent:
        x, y, w, h = places[name][:4]
        piece = alpha[y:y + h, x:x + w, 0] > 1 / 255
        rows = []
        for top in range(0, h, CELL):
            held = np.nonzero(piece[top:top + CELL + 1].any(0))[0]
            rows.append([int(held.min()) // CELL, int(held.max()) // CELL])
        found[name] = rows
    return found


def main():
    rabbit = Rabbit()
    pieces = rabbit.pieces()
    sheet = Sheet(300)
    for name, (paint, cover) in [*pieces.items(), ("unbitten", unbitten())]:
        sheet.add(name, paint, cover, 0, 0)
    _, alpha, places = sheet.packed()
    published("orchard_fight", sheet, LAYOUT, "pieces", 90, more={"cell": CELL, "squares": squares(alpha, places)})
    if "--look" in sys.argv:
        folder = sys.argv[sys.argv.index("--look") + 1]
        ground = np.full((H, W, 3), (160, 140, 120), np.float32)
        for name, (paint, cover) in pieces.items():
            look(folder, name, over(ground, paint, cover)[80:540, :330], 3)
        laid = ground
        for name, (paint, cover) in pieces.items():
            if not name.startswith("eye"):
                laid = over(laid, paint, cover)
        look(folder, "together", laid[80:540, :330], 3)
        look(folder, "difference", np.abs(laid - over(ground, rabbit.paint, rabbit.cover))[80:540, :330] * 4, 3)


if __name__ == "__main__":
    main()
