#!/usr/bin/env python3
"""The mother and her cub of the full moon, cut into what moves, for src/render/moon-reunion.ts.

- The close shot (src/render/epic-moon-reunion.webp): the two heads, their ears, their lids, her thumb and the two breaths,
  and what was behind them. The heads are stiff; the fur they are rooted in is not cut, because no cut through fur stays
  hidden once it opens. The game draws it again from the painting, in cells that give, and what is written for it here
  is where to cut those cells and how far each of their corners follows a head or a breath.
- The cub of the hollow (epic_cub_moves.webp): in the two drawings where its ears are up, the near one and the cub
  without it; its lids; and the cells of its flank, its neck and its tail.

Laid back where it was, everything looks as it was painted: only the fur behind the two breaths is new, and a pixel or two
along the edges of the heads.

    python tools/moon-reunion.py [--look <dir>]
"""
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import SPRITES, Sheet, grey, look, published, regrown, smooth, turned, warped  # noqa: E402
from retouch import ROOT, area, curve, ink, over, read  # noqa: E402

PAINTING = ROOT / "src/render/epic-moon-reunion.webp"
CUB = SPRITES / "epic_cub_moves.webp"
LAYOUT = ROOT / "src/render/moon-reunion.json"
H, W = 672, 1440
SHAPE = (H, W)
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)


def soft(mask, sigma):
    out = cv2.GaussianBlur(np.ascontiguousarray(mask, np.float32), (0, 0), sigma)
    return out if out.ndim == 3 else out[..., None]


def grown(mask, pixels):
    size = 2 * pixels + 1
    return cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size))).reshape(H, W, 1)


def inside(points, softness=.6, shape=SHAPE):
    return area(shape, points, softness)


# ---------------------------------------------------------------- the close shot: outlines, in pixels of the painting

# Her head where something else is behind it, along the middle of its line of moonlight: from her nose up her muzzle and
# her brow to the crown, then the whole of her above and to the left, and back under the hair of her cheek.
MUZZLE = [(638, 322), (638.2, 305), (639.7, 298), (639.4, 288), (640, 281), (642.2, 275), (644.6, 269), (646.2, 262.5), (647.3, 256), (648.6, 250), (650.6, 245.6), (654, 242), (658, 239.8), (662, 239),
          (668, 238), (675, 235.5), (680, 230), (682.5, 222), (685, 216), (691, 211), (696, 204), (700, 196), (703, 189)]
CROWN = [(703, 180), (702, 168), (702, 155), (701, 144), (699.5, 134), (698.5, 118), (697, 104), (694.5, 92), (691, 80), (685, 66), (677, 50), (668, 34), (658, 20), (647, 6), (642, 0)]
JAW = [(430, 300), (452, 286), (470, 268), (488, 256), (499, 242), (508, 231), (520, 226.5), (533, 227.5), (545, 233), (552.5, 243), (557, 256), (559.5, 270), (561, 288), (566, 303),
       (573, 310.5), (582, 315), (590, 317), (600, 321.5), (612, 324.5), (625, 326), (633, 325)]
HER = [*MUZZLE, *CROWN, (0, 0), (0, 300), *JAW]
FAR_EAR = [(688, 92), (697, 88), (706, 85), (716, 79.5), (724, 75), (731, 72.5), (734.5, 75), (735.3, 82), (734, 90), (731, 98), (727.5, 107), (723, 118), (719, 127), (713, 136), (708, 143), (700, 147), (688, 140)]
NEAR_EAR = [(583, 104), (583.5, 92), (585, 82), (589, 71), (596, 58), (604, 46), (612, 35.5), (620, 26), (627, 20.5), (633, 19), (637, 22), (638.8, 29), (638.4, 42), (637.6, 53), (640, 63), (645, 73.5),
            (649.5, 84), (652, 95), (653.3, 106), (652.5, 116), (650, 130), (620, 132), (600, 126)]
# The cub where something else is behind it: its throat and chin, its nose, its crown, its ear.
CUB_FACE = [(638, 393), (637.5, 385), (634.5, 375), (630.5, 365), (624.5, 356), (620, 347), (619.6, 340), (621, 331), (621.6, 325), (626, 316), (632, 309), (639, 305.8), (646, 310.5), (656, 316), (664, 321.5),
            (669, 324.5), (675, 321.5), (681, 316.5), (692, 314.5), (706, 317), (720, 320), (732, 327.5), (741, 331.3), (749.5, 332.2), (751.5, 337), (754, 342)]
CUB_EAR = [(738, 343), (752, 342), (764, 346), (778, 349.5), (790, 351.5), (795.5, 353.5), (797.5, 357), (794, 363), (790, 370), (785, 376.5), (779, 383), (770, 388), (758, 391), (744, 392), (732, 386),
           (728, 372), (730, 354)]
CUB_NECK = [(790, 400), (800, 440), (620, 440), (622, 400)]
# Her thumb on his flank, from the back of her hand to the tip of its claw and back along its inner side.
THUMB = [(846, 372), (833, 375.6), (826, 377), (821, 378.6), (818.6, 382), (816, 386), (813, 390.5), (809.6, 395.4), (804.6, 399), (800, 400.2), (796.2, 401.3), (794, 403.4), (791.6, 406.5), (790.2, 411), (789, 415),
         (787.6, 420), (785.4, 425), (782, 428.8), (780, 431), (779.5, 434.5), (779.4, 440), (779, 446), (778.2, 451), (777.2, 457), (777.2, 462), (778.2, 467), (779.8, 472), (782.4, 476.2), (784.6, 476.2), (785.4, 471),
         (786.4, 466), (787.8, 460.5), (789.8, 456.4), (792, 456.9), (797, 457.6), (801.4, 454.8), (805.4, 449.8), (808, 443), (809, 437.5), (810, 431), (812, 425.5), (814, 420.4), (815.6, 418), (817.4, 421.8), (821, 422),
         (825, 420), (829, 418.4), (834, 411), (838, 402), (850, 396)]

# Where single hairs leave those outlines: round her crown, off her brow, her whiskers, and all round the cub.
CROWN_HAIRS = [(640, 0), (652, 0), (663, 7), (674, 20), (682, 34), (687, 52), (707, 52), (709, 58), (700, 68), (711, 71), (706, 83), (700, 90), (700, 136), (712, 140), (731, 136), (735, 146), (742, 148), (742, 152),
               (732, 156), (725, 160), (724, 170), (716, 176), (732, 173), (734, 179), (741, 189), (738, 193), (724, 188), (722, 194), (713, 196), (707, 192), (704, 186), (680, 186), (660, 60)]
BROW_HAIRS = [(688, 186), (706, 190), (709, 200), (705, 211), (694, 217), (688, 221), (688, 229), (687, 239), (676, 241), (664, 242), (658, 246), (650, 250), (646, 236), (676, 214)]
WHISKERS = [(566, 304), (592, 312), (592.5, 329), (586, 329), (587, 319), (583, 317), (576, 326), (570, 325.5), (572, 318), (566, 314)]
RUFF_HAIRS = [(430, 296), (448, 276), (486, 246), (504, 222), (540, 220), (566, 240), (572, 306), (556, 302), (548, 280), (541, 246), (530, 240), (528, 250), (518, 252), (510, 240), (504, 256), (494, 274), (480, 292),
              (462, 302), (440, 306)]
CUB_HAIRS = [(612, 326), (624, 322), (634, 390), (648, 396), (646, 412), (620, 414), (606, 400), (614, 388), (626, 390), (624, 372), (614, 358)]
CUB_TOP = [(668, 326), (674, 306), (692, 304), (708, 304), (728, 308), (740, 320), (746, 328), (758, 330), (774, 337), (782, 343), (796, 346), (804, 356), (796, 374), (786, 392), (768, 394), (770, 380), (790, 362), (780, 352), (740, 340), (700, 322)]


def strands(picture, where, over_by=9, full=34, width=17):
    """How much of each pixel is a hair: what is lighter than the middle tone round it."""
    tone = np.dstack([cv2.medianBlur(c, width) for c in cv2.split(picture.clip(0, 255).astype(np.uint8))]).astype(np.float32)
    return smooth((grey(picture) - grey(tone) - over_by) / (full - over_by)) * inside(where, 1)


# ---------------------------------------------------------------- the close shot: what is behind the heads

# The two breaths of the painting, generously.
HER_BREATH = [(474, 306), (478, 284), (492, 268), (512, 258), (536, 262), (550, 272), (562, 292), (568, 306), (582, 316), (600, 322), (616, 328), (620, 340), (614, 356), (598, 368), (572, 376), (540, 374),
              (512, 368), (492, 354), (478, 336)]
CUB_BREATH = [(645, 306), (640, 294), (644, 272), (650, 254), (662, 242), (678, 237), (690, 229), (704, 221), (714, 223), (720, 236), (729, 248), (740, 256), (745, 270), (741, 287), (731, 301), (716, 311),
              (700, 317), (684, 315), (672, 322), (660, 318)]

# The leaves that her brow, its hair and her far ear are painted over.
BESIDE_BROW = [(680, 54), (790, 54), (790, 232), (740, 232), (722, 222), (708, 204), (700, 222), (676, 232)]


def behind(painting, cut):
    """Her dark chest on both sides of her muzzle, without the breaths, and the leaves beside her brow: as far in under the two heads as they ever uncover."""
    columns, rows = XX[..., None], YY[..., None]
    edge = (grown(cut, 3) > .05).astype(np.float32)
    tone = grey(soft(painting, 2))[..., 0]
    dark = (edge[..., 0] == 0) & (tone < 60)
    shaded = (edge[..., 0] == 0) & (XX > 640) & (tone < 44) & (painting[..., 0] - painting[..., 2] < 14)
    fur = [(446, 300, 480, 392), (505, 366, 600, 390), (590, 336, 616, 386)]
    left = np.maximum(inside(HER_BREATH, 4), edge * (rows > 222) * (columns < 660))
    right = np.maximum(inside(CUB_BREATH, 4), edge * (rows > 206))
    chest = regrown(painting, left, fur, box=(462, 218, 664, 420), known=dark & (XX < 640), tone=6, strength=.7, block=18, seed=3)
    beside = regrown(painting, right, [(764, 292, 822, 334), *fur[:1]], box=(618, 200, 812, 410), known=shaded, tone=6, strength=.6, block=18, seed=5)
    # It is darkest close to her muzzle, where no moon gets in.
    beside = beside * (1 - .22 * inside([(636, 236), (676, 236), (668, 312), (636, 312)], 12))
    out = over(chest, beside, smooth((columns - 622) / 26))
    # What was sewn in brings a hair or a speck that the moon lights where it was taken, and not here.
    out = over(out, np.minimum(out, soft(out, 3) + 6), np.maximum(left, right))
    # The leaves and the line of light on her far shoulder, where the hair of her brow and her far ear lay on them.
    hair = edge * inside(BESIDE_BROW, 0)
    plain = (edge[..., 0] == 0) & (inside(BESIDE_BROW, 0)[..., 0] > .5) & (grey(painting)[..., 0] < 105)
    leaves = regrown(painting, hair, [(740, 112, 800, 168), (744, 150, 790, 205), (712, 44, 760, 68)], box=(676, 50, 800, 236), known=plain, tone=5, strength=.9, block=16, seed=2)
    return over(out, leaves, smooth((222 - rows) / 14) * inside(BESIDE_BROW, 3))


def outlines(painting):
    """The mattes of what is cut out along a free edge: the two heads and their ears, with every hair that leaves them."""
    solid = np.maximum.reduce([inside(a) for a in (HER, FAR_EAR, [*CUB_FACE, *CUB_NECK], CUB_EAR)])
    hairs = np.maximum.reduce([strands(painting, a) for a in (CROWN_HAIRS, BROW_HAIRS, WHISKERS, RUFF_HAIRS, CUB_HAIRS, CUB_TOP)])
    return np.maximum(solid, hairs)


# ---------------------------------------------------------------- the close shot: pieces

# How far each head goes as one stiff piece, in through the fur. On its free side the line runs outside of it: there its own outline cuts.
SKULL = [(546, 238), (541, 215), (541, 190), (548, 166), (560, 146), (578, 129), (600, 119), (628, 113), (655, 113), (680, 117), (698, 124), (706, 134), (770, 128), (770, 236), (690, 250), (654, 262), (646, 300), (644, 345),
         (560, 345), (545, 300), (538, 262)]
CUB_SKULL = [(590, 388), (634, 386), (660, 393), (690, 397), (720, 395), (735, 386), (737, 366), (741, 352), (757, 340), (750, 290), (660, 285), (600, 290), (590, 340)]
# The ears let go of the head along their root.
NEAR_ROOT = [(560, 98), (584, 108), (602, 116), (630, 121), (652, 122), (690, 118), (690, 0), (560, 0)]
FAR_ROOT = [(697, 60), (699, 90), (701, 112), (704, 130), (708, 150), (770, 150), (770, 50), (700, 50)]
CUB_ROOT = [(757, 326), (755, 338), (741, 345), (735, 354), (731, 372), (735, 398), (830, 400), (830, 326)]
# And her thumb of the back of her hand.
THUMB_ROOT = [(770, 360), (834, 360), (834, 384), (832, 398), (829, 408), (825, 420), (820, 430), (812, 470), (770, 490)]


def lifted(painting, under, matte, reach=.02):
    """The paint of a piece, such that laid over what is `under` it in the place it came from it is the painting again.

    Where that asks for a paint lighter than white or darker than black, the piece covers a little more. Of a picture
    that is itself cut out, both are given as they would be seen on black.
    """
    off = painting - under
    least = np.maximum(off / np.maximum(255 - under, 1), -off / np.maximum(under, 1)).max(2, keepdims=True)
    cover = np.where(matte > reach, np.maximum(matte, least), 0).clip(0, 1).astype(np.float32)
    paint = under + off / np.maximum(cover, 1e-3)
    return np.where(cover > 0, paint, 0).clip(0, 255).astype(np.float32), cover


# The nostril each breath comes from, and how its second drawing is turned on it and stretched upwards.
FROM = {"herBreath": ((604, 318), -11, 1.14), "cubBreath": ((646, 308), 12, .86)}


def again(paint, cover, nostril, degrees, stretch, seed):
    """A breath drawn a second time, so that nobody sees the same cloud twice: its curls hardly moved, or they look combed."""
    pull = [cv2.GaussianBlur(np.random.default_rng([seed, axis]).standard_normal(SHAPE).astype(np.float32), (0, 0), 13) for axis in (0, 1)]
    return turned(*warped(paint, cover, *(at + 2.5 * p / p.std() for at, p in zip((XX, YY), pull))), nostril, degrees, stretch=stretch)


def breaths(painting, ground, cut):
    """The two painted breaths lifted off her chest: a pale veil, thin enough that the fur behind is seen through it."""
    out = {}
    clear = (grown(cut, 4) < .05).astype(np.float32)
    for name, outline, tone in (("herBreath", HER_BREATH, (152, 158, 175)), ("cubBreath", CUB_BREATH, (154, 160, 177))):
        veil = np.float32(tone)
        thick = (((painting - ground) * (veil - ground)).sum(2, keepdims=True) / ((veil - ground) ** 2).sum(2, keepdims=True)).clip(0, 1) * clear
        # Under the heads it goes on as it is beside them.
        under = soft(thick, 6) / (soft(clear, 6) + 1e-3)
        out[name] = np.broadcast_to(veil, painting.shape).astype(np.float32), soft((thick + under * (1 - clear)) * inside(outline, 5), .8)
    return out


# Hairs of her nape that the moon lights, where her near ear stood before them: each from its root to its tip.
MOONLIT = [[(602, 2), (616, 20), (625, 38)], [(609, 0), (624, 21), (633, 46)], [(616, 2), (630, 22), (640, 50)], [(621, 10), (634, 30), (643, 58)], [(626, 14), (638, 36), (648, 60)],
           [(612, 12), (623, 30), (629, 50)], [(630, 26), (641, 48), (648, 72)], [(636, 40), (644, 60), (650, 84)]]


# What her near ear turns on, and how far back.
NEAR_TURNS = (624, 116), -9


def bared(ear):
    """Where the ear of the painting would show from behind her near ear as it goes back."""
    pivot, back = NEAR_TURNS
    shows = np.maximum.reduce([ear * (1 - turned(np.zeros((H, W, 3), np.float32), ear, pivot, back * k / 6)[1]) for k in range(1, 7)])
    return soft(grown((shows > .12).astype(np.float32), 3), 1.5)


def nape(painting):
    """The fur behind her near ear, as it is beside it, and the light that the moon puts on its last hairs."""
    ear = grown(inside(NEAR_EAR), 3)
    strokes = [(508, 14, 584, 86), (470, 20, 540, 84), (556, 4, 600, 40)]
    beside = (ear[..., 0] < .02) & (YY < 128) & (grey(soft(painting, 1.5))[..., 0] < 62)
    fur = regrown(painting, ear, strokes, box=(560, 0, 690, 140), known=beside, tone=5, strength=1., block=20, seed=4)
    lit = fur
    for i, hair in enumerate(MOONLIT):
        path = curve(hair)
        for k in range(0, len(path) - 1, 4):
            far = k / len(path)
            lit = ink(lit, path[k:k + 5], 1.5 - .9 * far, (232 - 30 * (i % 3), 186 - 24 * (i % 3), 156 - 22 * (i % 3)), (.85 - .45 * far) * smooth(k / 14 + .2), .3)
    return over(fur, lit, ear)


# The end of the cub's nose, which her own hides in the painting: seen as soon as she lifts her head.
CUB_NOSE = [(641, 305.6), (634, 307), (628, 310.5), (624, 315), (622.6, 320), (624, 324.5), (628, 327.5), (634, 326.5), (640, 322), (645.5, 319), (647.6, 314), (645, 309)]


def nosed(painting):
    """The cub's nose, whole."""
    hers = inside([(600, 322), (612, 325.5), (628, 327), (636, 325), (638.6, 319), (638.8, 300), (600, 300)], .8)
    muzzle = over(painting, regrown(painting, hers, [(640, 322, 662, 340), (646, 334, 672, 356)], box=(600, 296, 676, 360), known=(inside([*CUB_FACE, *CUB_NECK])[..., 0] > .9) & (YY > 326), tone=4, block=12, seed=6), hers)
    pad = over(muzzle, (17, 15, 15), inside(CUB_NOSE, .7))
    pad = over(pad, (62, 58, 60), inside([(629, 311.5), (634, 309.5), (639, 309), (637, 311), (631, 313.5), (627, 317)], 1.2) * .7)
    pad = ink(pad, curve([(627, 326), (626.6, 330), (627, 334)]), 1.1, (22, 20, 24), .8)
    edge = curve([(641, 306), (634, 307), (628, 310.4), (624, 315), (622.2, 320.4), (621.6, 327)])
    return over(painting, ink(pad, edge, 1.25, (214, 218, 226), .85), hers)


def mattes(painting):
    """How much of each pixel every piece covers: hard along what is free, run out into the fur where it holds."""
    her, far, near, cub, cub_ear = (inside(a) for a in (HER, FAR_EAR, NEAR_EAR, [*CUB_FACE, *CUB_NECK], CUB_EAR))
    hairs = np.maximum.reduce([strands(painting, a) for a in (CROWN_HAIRS, BROW_HAIRS, WHISKERS, RUFF_HAIRS)])
    down = np.maximum(strands(painting, CUB_HAIRS), strands(painting, CUB_TOP)) * (1 - inside(HER, 0))
    return {
        "her": np.maximum(her, hairs) * inside(SKULL, 4) * (1 - far),
        "cub": np.maximum(cub, down) * inside(CUB_SKULL, 4),
        "nearEar": near * inside(NEAR_ROOT, 4),
        "farEar": far * inside(FAR_ROOT, 2.5),
        "cubEar": np.maximum(cub_ear, strands(painting, CUB_TOP)) * inside(CUB_ROOT, 3),
    }


# ---------------------------------------------------------------- the fur that gives

# Fur has no edge between what moves and what does not: it gives. Each net cuts it into cells, and says at their corners
# how much of the head's move the fur follows there, and how much of the breathing. What is carried whole goes a little
# past the edge of the stiff piece. Her back is cut by the frame of the shot, and need not come to rest before it; the
# paws of the cub and her hand before him stay where they lie.
HER_CARRIED = [(534, 300), (534, 244), (529, 216), (529, 188), (537, 160), (551, 137), (572, 118), (596, 107), (628, 101), (655, 101), (682, 104), (704, 110), (712, 134), (712, 240), (660, 262), (650, 330),
               (600, 334), (560, 322)]
MANE = [(400, 330), (404, 200), (432, 84), (470, 8), (500, -40), (670, -40), (698, 20), (722, 62), (738, 140), (760, 300), (700, 380), (560, 380), (470, 350)]
CUB_CARRIED = [(626, 374), (628, 398), (660, 406), (690, 410), (722, 408), (738, 398), (738, 374)]
CUB_RUFF = [(564, 380), (566, 440), (600, 496), (690, 512), (770, 486), (796, 430), (786, 406), (752, 400), (740, 380)]
SHOULDER = [(0, 420), (0, 130), (140, 60), (212, 20), (262, -60), (396, -60), (416, 60), (412, 200), (392, 330), (330, 390), (200, 420)]
SHOULDER_RISES = [(0, 300), (0, 190), (170, 130), (232, 84), (300, 44), (344, 44), (350, 150), (334, 260), (282, 320)]
CUB_SIDE = [(478, 440), (480, 396), (512, 362), (620, 340), (790, 384), (800, 440), (770, 486), (650, 490), (584, 474), (540, 462)]
CUB_RISES = [(530, 420), (548, 396), (600, 388), (640, 404), (730, 414), (744, 438), (706, 452), (600, 446), (548, 434)]

# Cells are cut on a grid of this step, and are this many steps long at most. One that leans by less than this at its
# edges is laid straight instead, as the game does (SLIPS in src/render/moon-reunion.ts).
STEP, LARGEST, SLIPS = 8, 16, .3
ACROSS, DOWN = 2, 3

# The furthest each of them goes, from where it was painted: how far, and its turn in degrees. With it, how near to its
# place a cell must come to lie then: less near while the two of them still come together, for that goes by.
NOSES = (636, 320)
HER_GOES = [((-12, -8, 2.6), 1.1), ((2.5, 3.2, -1.3), .5), ((-1.6, -3.4, .3), .5), ((2.2, 2.6, -1.9), .5)]
CUB_GOES = [((2.5, 3.5, 1.6), 1.1), ((.9, 1.6, -1.6), .5), ((-2.9, -3.6, .8), .5), ((.5, .8, -2.2), .5)]
HER_RISE, CUB_RISE = (-.7, -2), (0, -1.3)
REACH = 16


def give(held, loose, shape=SHAPE, step=4):
    """1 where the fur is carried whole, 0 out of its reach, and between them as a skin pulled from one to the other."""
    size = shape[1] // step, shape[0] // step
    whole, free = (cv2.resize(inside(outline, 0, shape), size, interpolation=cv2.INTER_AREA) > .5 for outline in (held, loose))
    pull = whole.astype(np.float32)
    for _ in range(6000):
        pull = cv2.blur(pull, (3, 3), borderType=cv2.BORDER_REPLICATE)
        pull[whole], pull[~(free | whole)] = 1, 0
    return cv2.resize(smooth(pull), shape[::-1], interpolation=cv2.INTER_LINEAR)[..., None]


def carried(x, y, pivot, dx, dy, turn):
    """How far a stiff head takes each of these points."""
    angle = np.radians(turn)
    x, y = x - pivot[0], y - pivot[1]
    return np.stack([dx + np.cos(angle) * x - np.sin(angle) * y - x, dy + np.sin(angle) * x + np.cos(angle) * y - y])


def cheapest(gone, near, shown, still):
    """The cells that draw a patch of fur for the least work, as (row, column, rows, columns) of its grid.

    `gone` is how far the fur has gone at each knot of that grid, in each pose. One cell goes as one piece, and may be
    `near` pixels off where the fur should be. The work is what a browser without a graphics card takes, in
    microseconds: for the area, and much more for every row of a cell that lies on a slant, unless it is a small one.
    """
    tall, wide = shown.shape
    many = lambda mask: np.pad(mask.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    filled, moving = many(shown), many(np.abs(gone).max((0, 1)) > .1)
    within = lambda sums, h, w: sums[h:, w:] - sums[:-h, w:] - sums[h:, :-w] + sums[:-h, :-w]
    work, cut = {}, {}
    for h in range(1, tall + 1):
        for w in range(1, wide + 1):
            idle = (within(filled, h, w) == 0) | ((within(moving, h + 1, w + 1) == 0) & (not still))
            least = np.where(idle, 0, np.inf)
            if max(h, w) <= LARGEST:
                knot = lambda j, i: gone[:, :, j:tall - h + 1 + j, i:wide - w + 1 + i]
                a, b, c, d = knot(0, 0), knot(0, w), knot(h, 0), knot(h, w)
                mid, along, down = (a + b + c + d) / 4, (b + d - a - c) / 2, (c + d - a - b) / 2
                off = np.max([np.abs(knot(j, i) - mid - along * (i / w - .5) - down * (j / h - .5)).max(1)
                              for j in range(h + 1) for i in range(w + 1)], 0)
                slip = np.maximum(np.abs(along[:, 1]), np.abs(down[:, 0])) / 2
                slanted = slip > SLIPS
                price = 4 + .003 * h * w * STEP ** 2 + slanted.mean(0) * (4 if max(h, w) * STEP <= 28 else .6 * h * STEP)
                fits = (off + slip * ~slanted <= near[:, None, None]).all(0) | (h == w == 1)
                least = np.where(fits & ~idle, price, least)
            how = np.where(idle, 0, 1)[..., None] * (1, 0)
            for way, span in ((ACROSS, w), (DOWN, h)):
                for k in range(1, span):
                    both = work[h, k][:, :wide - w + 1] + work[h, w - k][:, k:] if way == ACROSS else work[k, w][:tall - h + 1] + work[h - k, w][k:]
                    how[both < least] = way, k
                    least = np.minimum(both, least)
            work[h, w], cut[h, w] = least, how

    def cells(j, i, h, w):
        way, k = map(int, cut[h, w][j, i])
        if way == ACROSS:
            return cells(j, i, h, k) + cells(j, i + k, h, w - k)
        if way == DOWN:
            return cells(j, i, k, w) + cells(j + k, i, h - k, w)
        return [(j, i, h, w)] * way
    return cells(0, 0, tall, wide)


def net(box, seen, goes, pivot=NOSES, follows=None, breathes=None, rise=(0, 0), still=False):
    """The cells of the fur `seen` in a box of the picture: where each is, its size, and in hundredths at its four corners
    how much it follows of the head and how much of the breathing. Where the fur never gives there are none, unless
    nothing else draws it (`still`)."""
    x0, y0, x1, y1 = box
    h, w = seen.shape[:2]
    x, y = np.meshgrid(np.arange(x0, x1 + 1, STEP, np.float32), np.arange(y0, y1 + 1, STEP, np.float32))
    share = lambda field: np.zeros_like(x) if field is None else field[y.clip(0, h - 1).astype(int), x.clip(0, w - 1).astype(int), 0]
    held, full = share(follows), share(breathes)
    gone = np.stack([carried(x, y, pivot, *move) * held + np.float32(rise)[:, None, None] * full for move, _ in goes])
    shown = np.array([[seen[max(j, 0):max(j + STEP, 0), max(i, 0):max(i + STEP, 0)].max(initial=0) > .02 for i in range(x0, x1, STEP)] for j in range(y0, y1, STEP)])
    at = lambda field, j, i, tall, wide: [round(100 * float(field[j + b, i + a])) for b in (0, tall) for a in (0, wide)]
    return [[x0 + i * STEP, y0 + j * STEP, wide * STEP, tall * STEP, *at(held, j, i, tall, wide), *at(full, j, i, tall, wide)]
            for j, i, tall, wide in cheapest(gone, np.float32([near for _, near in goes]), shown, still)]


# ---------------------------------------------------------------- lids

# An eye, from its outer corner to the inner one: the fold under the brow that its lid slides out of, the edge of that
# lid when it is open, and the edge it comes down to. `fur` is how far away the hair that the lid is covered with was
# taken, `lit` and `shade` its tones, `frown` the creases that go slack when the eye shuts.
FINE = 2
EYES = {
    "herLid": dict(box=(598, 184, 652, 244), steps=4,
                   fold=[(618.6, 203.5), (622.5, 205.5), (627, 210), (631, 214.5), (635, 218.5), (638, 222.5)],
                   up=[(619, 205.5), (621.6, 208), (624.6, 212.4), (628, 216.6), (631.4, 220.4), (634.6, 224)],
                   down=[(617.9, 206), (618, 211.4), (619.3, 216.6), (622.2, 221.4), (626.6, 225.6), (632.4, 228.4)],
                   lashes=[(.3, -1.5, 2.2), (.44, -1.5, 2.3), (.57, -1.2, 2.4), (.69, -.7, 2.5)], line=1.35,
                   fur=(13, -13), lit=(78, 86, 105), shade=(30, 31, 37),
                   frown=[([(611, 190), (615, 196), (617, 202), (621, 205), (620, 198), (617, 190)], .5), ([(629, 216), (641, 219), (641, 232), (632, 233), (627, 226)], .45)]),
    "cubLid": dict(box=(670, 322, 704, 354), steps=3,
                   fold=[(679, 332.4), (682.4, 330.4), (686.4, 329.6), (690.4, 330.6), (693.6, 334), (695.2, 338.6)],
                   up=[(679.4, 334.6), (682.6, 333.4), (686.4, 332.8), (690, 333.6), (692.6, 336.4), (694, 340)],
                   down=[(678.6, 335.4), (681.6, 339), (685.4, 341.6), (689.4, 342.8), (693, 343), (696.6, 344.6)],
                   lashes=[(.5, .5, 1.6), (.66, 1, 1.5), (.82, 1.4, 1.2)], line=.95,
                   fur=(0, 11), lit=(90, 84, 92), shade=(44, 42, 48), frown=[]),
}


def lid(painting, eye, share):
    """One eye with its lid `share` of the way down, `FINE` times as sharp as its painting: its paint, and how much of it is new."""
    x0, y0, x1, y1 = eye["box"]
    size = (x1 - x0) * FINE, (y1 - y0) * FINE
    here = lambda points: [((x - x0 + .5) * FINE - .5, (y - y0 + .5) * FINE - .5) for x, y in points]
    close = lambda dx=0, dy=0: cv2.resize(painting[y0 + dy:y1 + dy, x0 + dx:x1 + dx], size, interpolation=cv2.INTER_CUBIC)
    shape = size[::-1]
    fold, up, down = (curve(here(eye[k])) for k in ("fold", "up", "down"))
    edge = up + (down - up) * share
    shut = smooth(share)
    picture, skin = close(), close(*eye["fur"])
    drawing = skin - cv2.GaussianBlur(skin, (0, 0), 3 * FINE)
    # It is round over the eye: dark where it comes out of the fold and at both corners, lit along its middle.
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]].astype(np.float32)
    off = lambda path: np.stack([np.hypot(xx - x, yy - y) for x, y in path[::6]])
    from_fold, from_edge = off(fold), off(edge)
    across = (from_fold.min(0) / (from_fold.min(0) + from_edge.min(0) + 1e-3))[..., None]
    along = (from_edge.argmin(0) / (len(from_edge) - 1))[..., None]
    full = np.sin(np.pi * np.clip(.1 + .82 * across, 0, 1)) * np.sin(np.pi * np.clip(.1 + .82 * along, 0, 1)) ** .7
    skin = over(np.float32(eye["shade"]), np.float32(eye["lit"]), cv2.GaussianBlur(full.astype(np.float32), (0, 0), FINE)[..., None] * (.5 + .5 * shut)) + drawing * .8
    cover = area(shape, [*fold, *edge[::-1]], .5 * FINE)
    for outline, much in eye["frown"]:
        slack = area(shape, here(outline), 1.6 * FINE) * much * shut
        picture, cover = over(picture, np.float32(eye["lit"]) * .72 + drawing * .8, slack), np.maximum(cover, slack)
    out = over(picture, skin, area(shape, [*fold, *edge[::-1]], .35 * FINE))
    dark = (15, 15, 19)
    for k in range(0, len(edge) - 1, 5):
        # The line of the lashes is thin at both corners.
        at = k / (len(edge) - 1)
        out = ink(out, edge[k:k + 6], FINE * eye["line"] * (.35 + .65 * np.sin(np.pi * np.clip(at * .92 + .06, 0, 1))), dark, .92, .3 * FINE)
    for at, dx, dy in eye["lashes"]:
        x, y = edge[int(at * (len(edge) - 1))]
        out = ink(out, curve([(x, y), (x + dx * FINE * .6, y + dy * FINE * .4), (x + dx * FINE, y + dy * FINE)]), FINE * .4, dark, .6 * shut, .25 * FINE)
    return out.clip(0, 255), np.maximum(cover, np.clip(np.abs(out - close()).max(2, keepdims=True) / 24, 0, 1))


# ---------------------------------------------------------------- the cub of the hollow

# Its drawings are cels of 192 x 152, four to a row (CUB_MOVES in src/render/moon-pack.ts). What follows is in pixels
# of its own cel: 0 standing, 1 half risen, 2 low, 3 flat, 4 flat and bristling.
CEL = (152, 192)
# In the first two the near ear is up. Its outline runs outside of its ink where it stands before the sky, and along its
# front exactly where the forehead and the far ear begin. `root` is what it lets go of the head along, `behind` the line
# of the head that shows once it has gone back: from the nape over the skull, and up the far ear. `hair` is how far away,
# on its flank, the hairs drawn there were taken.
EARS = {
    "standing": dict(cel=0,
                     outline=[(125.4, 71.9), (123.6, 68.6), (121.8, 65.6), (120.8, 61.6), (120.5, 57.4), (120.9, 53.4), (121.9, 49.8), (123.8, 47.2), (126.4, 46), (128.9, 46.7), (131.5, 48.8), (133.2, 51.3), (134.4, 53.6),
                              (136.5, 55.8), (139, 57.9), (140.6, 60), (142, 62.8), (140.4, 64.4), (138.4, 67.8), (135.4, 70.8), (132.4, 72.8), (129.6, 74.2), (127.2, 73.8)],
                     root=[(112, 64.5), (123, 69.5), (127, 71.6), (131, 71.4), (134.6, 68.8), (137, 65.8), (139.4, 63), (143.4, 62), (150, 50), (150, 30), (112, 30)],
                     behind=[(120.5, 66.8), (124.5, 63.6), (128.5, 60.9), (132, 58.9), (134.9, 57.3), (135.4, 55.6), (135.9, 53.4)], hair=(-46, 30)),
    "rising": dict(cel=1,
                   outline=[(130, 87.6), (127.6, 84.6), (126, 82.8), (124.2, 79.8), (122.9, 76.8), (122.6, 73.4), (123, 69.2), (123.9, 65.2), (125.9, 61.9), (128.9, 61), (131.5, 61.6), (134, 63.8), (135.6, 66.4),
                            (137, 68.4), (139.8, 70), (141.8, 72), (143.4, 74.4), (144.4, 77), (142.6, 79), (140.6, 83), (137.6, 86.4), (134.2, 88.4), (131.4, 88.6)],
                   root=[(114, 78), (126, 83.5), (130, 85.8), (133.6, 85.4), (137, 82.8), (139.8, 79.4), (142, 77.2), (146, 76.2), (153, 64), (153, 44), (114, 44)],
                   behind=[(121.5, 79.6), (125.5, 77), (129.5, 74.8), (133.5, 72.9), (137.3, 71.5), (137.9, 69.8), (138.6, 67.6)], hair=(-33, 26)),
}


def cel(index):
    """One drawing of the cub: its paint, and how much of each pixel it covers."""
    sheet = cv2.imread(str(CUB), cv2.IMREAD_UNCHANGED).astype(np.float32)
    (h, w), (row, column) = CEL, divmod(index, 4)
    own = sheet[row * h:row * h + h, column * w:column * w + w]
    return own[..., :3], own[..., 3:] / 255


def drawn_in(paint, hole, known):
    """The colours round a `hole` drawn across it, as a skin is, from the `known` pixels beside it."""
    asked = known & (hole < .02)
    here, held = np.where(asked[..., None], paint, 0).astype(np.float32), asked.astype(np.float32)
    for _ in range(600):
        share = cv2.blur(held, (3, 3))
        ran = cv2.blur(here, (3, 3)) / np.maximum(share, 1e-6)[..., None]
        here, held = np.where(asked[..., None], paint, ran * (share > 1e-6)[..., None]).astype(np.float32), (share > 1e-6).astype(np.float32)
    return here


def without_ear(ear):
    """The cub as it would be without its near ear, and that ear, such that the two together are the drawing again."""
    paint, alpha = cel(ear["cel"])
    gone = inside(ear["outline"], .4, CEL)
    line = curve(ear["behind"])
    head = inside([*line, (160, line[-1][1]), (160, 110), (line[0][0], 110)], .45, CEL)
    # Neither the sky nor ink says what the fur is like.
    fur = drawn_in(paint, cv2.dilate(gone, np.ones((3, 3), np.uint8)), (alpha[..., 0] > .99) & (grey(paint)[..., 0] > 70))
    across, down = ear["hair"]
    fur += np.roll(paint - cv2.GaussianBlur(paint, (0, 0), 2), (-down, -across), (0, 1)) * gone
    fur = ink(fur, line, 1.3, (38, 42, 50), .95, .35)
    below = np.minimum(over(alpha, head, gone), alpha)
    body = over(paint, fur, gone)
    # Before the sky it is alone to be seen; before the head it lets go of it little by little.
    alone = (alpha - below) / np.maximum(1 - below, 1e-3)
    matte = np.where(below < .94, alone, gone * inside(ear["root"], 1.1, CEL))
    return (body, below), lifted(paint * alpha, body * below, matte)


# The five eyes, as those of the close shot.
CUB_EYES = [
    dict(fold=[(146.6, 74.4), (148.4, 72.2), (150.4, 70.8), (152.8, 70.2), (154.8, 71), (155.6, 74.6)], up=[(146.8, 75), (148.6, 73.1), (150.5, 71.8), (152.6, 71.3), (154, 72), (154.9, 75.4)],
         down=[(146.8, 75.2), (148.6, 76.4), (150.5, 77.1), (152.4, 77.3), (154, 77), (155.2, 76.2)]),
    dict(fold=[(148.4, 89), (150.2, 87.4), (152.4, 86), (154.6, 85.6), (156.4, 86.8), (157, 90.6)], up=[(148.6, 89.6), (150.6, 88.4), (152.6, 87.2), (154.4, 86.8), (155.8, 87.8), (156.2, 91.2)],
         down=[(148.6, 89.8), (150.2, 91.4), (152.2, 92.7), (154, 93.1), (155.4, 92.6), (156.4, 91.6)]),
    dict(fold=[(147.8, 108), (149.6, 106.2), (151.6, 104.8), (153.6, 104.3), (155.4, 105.4), (156.2, 109.6)], up=[(148, 108.6), (150, 107.2), (151.8, 106), (153.4, 105.5), (154.6, 106.4), (155.4, 110)],
         down=[(148.2, 108.8), (149.6, 110.4), (151.4, 111.6), (153, 112), (154.6, 111.7), (155.8, 110.8)]),
    dict(fold=[(149.2, 127.2), (151, 125.2), (153.2, 123.4), (155.6, 122.8), (157.6, 123.9), (158.8, 128)], up=[(149.4, 127.8), (151.4, 126.2), (153.4, 124.5), (155.4, 124), (156.8, 124.8), (158, 128.8)],
         down=[(149.6, 128), (151.2, 129.2), (153.2, 130), (155.2, 130.3), (157, 130.1), (158.4, 129.6)]),
    dict(fold=[(149.8, 127.2), (151.6, 125.3), (153.8, 123.9), (156, 122.7), (158.4, 122.9), (159.8, 128)], up=[(150, 127.8), (152, 126.3), (154, 125.2), (155.8, 123.9), (157.8, 124), (159, 128.8)],
         down=[(150.2, 128), (151.8, 129.3), (153.8, 130.2), (155.8, 130.5), (157.8, 130.2), (159.4, 129.6)]),
]
CUB_LID = dict(lashes=[], line=.7, fur=(-1, -5), lit=(122, 141, 160), shade=(70, 84, 102), frown=[])

# Where its flank rises and where that has run out, standing, half risen and low; then, standing, what its head carries
# whole and how far the neck gives, and the same of its tail.
CUB_BREATHING = {
    "standing": ([(74, 84), (112, 82), (112, 100), (78, 100)], [(62, 70), (118, 62), (124, 96), (120, 112), (84, 114), (66, 108)]),
    "rising": ([(72, 90), (112, 92), (110, 104), (74, 104)], [(56, 76), (124, 74), (126, 100), (112, 118), (96, 122), (86, 118), (60, 112)]),
    "low": ([(66, 110), (104, 110), (106, 126), (66, 126)], [(48, 84), (122, 88), (120, 120), (112, 134), (100, 144), (60, 146), (50, 134)]),
}
CUB_HEAD = [(120, 40), (120, 66), (125, 74), (129, 82), (133, 90), (141, 98), (180, 98), (180, 40)], [(98, 36), (98, 78), (104, 92), (114, 104), (128, 111), (142, 111), (150, 104), (184, 104), (184, 36)]
CUB_TAIL = [(6, 76), (34, 76), (34, 132), (6, 132)], [(4, 72), (63, 72), (62, 110), (52, 112), (45, 122), (40, 136), (4, 136)]


# What its head and its tail turn on, standing; then the furthest they go, which is once, when it looks back.
CUB_NAPE, CUB_RUMP = (124, 84), (60, 92)
CUB_LOOKS, CUB_BEATS, CUB_STANDS = [((0, 0, -8), .4), ((0, 0, 0), .3)], [((0, 0, 18), .4), ((0, 0, -8), .4)], [((0, 0, 0), .3)]
CUB_SWELL = (0, -1.5)


def cub_nets(bodies):
    """The cells of the cub of the hollow: each net draws the whole of it, for there is nothing under them."""
    low = np.maximum.reduce([cel(i)[1] for i in (2, 3, 4)])
    breathes = {name: give(*outlines, shape=CEL, step=1) for name, outlines in CUB_BREATHING.items()}
    return {
        "tail": net((0, 64, 64, 152), bodies["standing"][1], CUB_BEATS, CUB_RUMP, follows=give(*CUB_TAIL, shape=CEL, step=1), still=True),
        "standing": net((64, 0, 192, 152), bodies["standing"][1], CUB_LOOKS, CUB_NAPE, give(*CUB_HEAD, shape=CEL, step=1), breathes["standing"], CUB_SWELL, still=True),
        "rising": net((0, 0, 192, 152), bodies["rising"][1], CUB_STANDS, breathes=breathes["rising"], rise=CUB_SWELL, still=True),
        "low": net((0, 0, 192, 152), low, CUB_STANDS, breathes=breathes["low"], rise=CUB_SWELL, still=True),
    }


# ---------------------------------------------------------------- the sheets

# Where the ground behind the heads may lie over the painting: not on the fur that they are rooted in.
OPEN_GROUND = [(470, 300), (476, 274), (496, 258), (530, 250), (546, 236), (556, 222), (640, 222), (688, 200), (697, 150), (692, 100), (700, 66), (722, 58), (752, 58), (760, 120), (760, 236), (770, 330),
               (806, 340), (808, 374), (794, 392), (776, 394), (766, 384), (758, 360), (744, 352), (700, 372), (652, 380), (640, 396), (600, 384), (560, 384), (490, 372), (468, 330)]


# The dark between her thumb and her next finger.
BETWEEN = [(811, 424, 821, 446), (789, 458, 800, 468)]


def thumb(painting):
    """Her thumb, and the dark that it is lifted off. On the side it leaves it takes a pixel more with it: the light along its edge would stay behind."""
    own = np.maximum(inside(THUMB), inside([(x + 1.4, y + 1) for x, y in THUMB]))
    hole = soft(np.minimum(own, inside(THUMB_ROOT, 0)), .6)
    tone = soft(painting, 1.2)
    dark = (hole[..., 0] < .02) & (grey(tone)[..., 0] < 46) & (tone[..., 0] - tone[..., 2] > 6)
    ground = regrown(painting, hole, BETWEEN, box=(764, 370, 840, 484), known=dark, tone=3, strength=.8, block=8, seed=7)
    # What light there is comes in from the sides: it is a little darker right beside the thumb.
    patch = ground * .76, hole * inside(THUMB_ROOT, 2)
    return patch, lifted(painting, over(painting, *patch), own * inside(THUMB_ROOT, 3.2))


def taken_apart(painting):
    """Every piece with its paint, such that all of them at rest give the painting back, but for the fur that the two
    breaths hid."""
    cut = outlines(painting)
    ground = behind(painting, cut)
    matte = mattes(painting)
    free = np.maximum.reduce([matte[name] for name in ("her", "cub", "farEar", "cubEar")])
    rim = ((grown(free, 6) > .05) & (cv2.erode(cut, np.ones((25, 25), np.uint8)).reshape(H, W, 1) < .5)).astype(np.float32)
    shown = np.maximum.reduce([inside(HER_BREATH, 4), inside(CUB_BREATH, 4), soft(rim, 1.5)]) * inside(OPEN_GROUND, 2)
    pieces = {"ground": (ground, shown)}
    lying = over(painting, ground, shown)
    veils = breaths(painting, ground, cut)
    pieces.update(veils)
    for paint, cover in veils.values():
        lying = over(lying, paint, cover)
    whole = nosed(painting)
    pieces["nape"] = nape(painting), soft(grown(inside(NEAR_EAR), 3), 1) * inside(NEAR_ROOT, 4) * bared(matte["nearEar"])
    for name, picture in (("cub", whole), ("cubEar", painting), ("farEar", painting), ("her", painting)):
        pieces[name] = lifted(picture, lying, matte[name])
        lying = over(lying, *pieces[name])
    lying = over(lying, *pieces["nape"])
    pieces["nearEar"] = lifted(painting, lying, matte["nearEar"])
    pieces["underThumb"], pieces["thumb"] = thumb(painting)
    for name in ("nearEar", "underThumb", "thumb"):
        lying = over(lying, *pieces[name])
    return pieces, lying


def nets(pieces, ground):
    """The cells of the places where fur gives: her mane and what is behind her ear in it, her shoulder, and the cub from its neck to its flank.

    They go as far past the fur as it ever moves, for where it leaves its place what is painted there must not show; but
    not under what always hides them, the ground that was behind the heads and the stiff part of a head."""
    mane = np.maximum(inside(HER), strands(read(PAINTING), RUFF_HAIRS)) * (1 - np.maximum(ground[1], pieces["her"][1]))
    solid = lambda piece: (piece[1] > .99).astype(np.float32)
    within = lambda mask: cv2.erode(mask, np.ones((2 * REACH + 1, 2 * REACH + 1), np.uint8)).reshape(H, W, 1)
    reached = lambda mask, *over: grown((mask > .02).astype(np.float32), REACH) * (1 - np.maximum.reduce(over))
    everywhere = np.ones((H, W, 1), np.float32)
    carries = give(HER_CARRIED, MANE)
    return {
        "mane": net((400, 0, 784, 320), reached(mane, solid(ground), within(solid(pieces["her"]))), HER_GOES, follows=carries),
        "nape": net((576, 8, 664, 136), pieces["nape"][1], [(move, 3 * near) for move, near in HER_GOES], follows=carries),
        "shoulder": net((144, 0, 424, 424), everywhere, [((0, 0, 0), .6)], breathes=give(SHOULDER_RISES, SHOULDER), rise=HER_RISE),
        "ruff": net((464, 384, 800, 496), 1 - within(solid(pieces["cub"])), CUB_GOES, follows=give(CUB_CARRIED, CUB_RUFF), breathes=give(CUB_RISES, CUB_SIDE), rise=CUB_RISE),
    }


def split(piece, row, lap=3):
    """A piece in two at a row, its halves lying `lap` pixels over each other: a hollow one would fill a sheet with nothing."""
    paint, cover = piece
    rows = np.arange(cover.shape[0])[:, None, None]
    return (paint, cover * (rows < row + lap)), (paint, cover * (rows >= row))


def main():
    painting = read(PAINTING)
    pieces, rest = taken_apart(painting)
    sheet = Sheet(560)
    ground = pieces.pop("ground")
    leaves, chest = split(ground, 207)
    seconds = {f"{name}2": again(*pieces[name], *at, seed) for seed, (name, at) in enumerate(FROM.items())}
    for name, (paint, cover) in {"leaves": leaves, "chest": chest, **pieces, **seconds}.items():
        sheet.add(name, paint, cover, 0, 0)
    for name, eye in EYES.items():
        for step in range(1, eye["steps"] + 1):
            sheet.add(f"{name}{step}", *lid(painting, eye, step / eye["steps"]), *eye["box"][:2], fine=FINE)

    cub, bodies = Sheet(340), {}
    for name, ear in EARS.items():
        bodies[name], alone = without_ear(ear)
        cub.add(name, *bodies[name], 0, 0)
        cub.add(f"{name}Ear", *alone, 0, 0)
    for index, eye in enumerate(CUB_EYES):
        x, y = (int(least) - 3 for least in np.min([*eye["fold"], *eye["down"]], 0))
        eye = {**CUB_LID, **eye, "box": (x, y, x + 16, y + 14)}
        for name, share in (("half", .55), ("shut", 1)):
            cub.add(f"lid{index}{name}", *lid(cel(index)[0], eye, share), x, y, fine=FINE)
    published("epic_cub_alive", cub, LAYOUT, "cub")
    published("epic_pack_reunion", sheet, LAYOUT, "pieces", more={"nets": {**nets(pieces, ground), **cub_nets(bodies)}})
    if "--look" in sys.argv:
        folder = Path(sys.argv[sys.argv.index("--look") + 1])
        look(folder, "rest", rest[0:420, 440:820], 3)
        look(folder, "off", np.abs(rest - painting) * 12)


if __name__ == "__main__":
    main()
