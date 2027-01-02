#!/usr/bin/env python3
"""The branches he looks at while he saws: their apples, their leaves and their thin twigs cut loose, so that each stroke
shakes them.

    python tools/orchard-canopy.py [--look <dir>]

`art/raw/plate_orchard_canopy.png` is ink on a light sky. What hangs there is therefore all the ink beyond a cut across
its twig: `LOOSE` says where that cut is, and a point of what it cuts off. Behind it the sky is grown again, with the few
twigs that went on behind a leaf. A piece is taken off the sky it was painted on, its pale rim with it: laid back where
it was, it is the painting, and it can be moved over any other sky.

`public/assets/sprites/orchard_canopy.webp` holds the pieces, and for each what was behind it. In
`src/render/orchard-canopy.json`, `pieces` says where they are in the sheet and where they were on the plate, and `hung`
what each hangs by, what it hangs on, and where its weight is. `--look` writes pictures to check by eye.
"""
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import Sheet, look, published  # noqa: E402
from retouch import RAW, ROOT, ink, over, plated, read  # noqa: E402

PLATE = ROOT / "public/assets/plates/plate_orchard_canopy.webp"
LAYOUT = ROOT / "src/render/orchard-canopy.json"

# Everything below is in pixels of the plate, 1280 x 853.
# The tip of one leaf lies over the edge of the next.
TIP_OVER_LEAF = [(1221, 232), (1225, 238), (1228, 242), (1231, 245), (1231, 248), (1227, 246), (1224, 243), (1219, 242)]
# What hangs: a point of it, the cut it hangs by, and the lines that part it from what it touches. What hangs on another piece is named after it.
LOOSE = {
    # Under the right-hand branches.
    "twig_1": ((1126, 272), [(1128, 257), (1138, 259)]),
    "twig_1_apple": ((1122, 306), [(1122, 276.5), (1128, 276.5)], [(1105, 288.6), (1109, 286.4), (1114, 284.6)], [(1134, 285), (1137, 287.5), (1142, 289.5)]),
    "twig_2": ((1226, 205), [(1217, 190), (1227, 190)]),
    "twig_2_leaf": ((1233, 255), [(1227, 222), (1235, 222)], TIP_OVER_LEAF),
    "twig_3": ((1200, 330), [(1214, 311), (1219, 321)]),
    "twig_3_left": ((1170, 358), [(1189, 345), (1189, 355)]),
    "twig_3_down": ((1195, 380), [(1189, 356), (1198, 355)]),
    "twig_3_down_low": ((1170, 415), [(1186, 400), (1188, 409)]),
    "twig_3_down_low_leaf": ((1180, 457), [(1168, 434), (1176, 434)], [(1170, 448), (1170, 456)], [(1186, 469), (1193, 469), (1193, 465)]),
    "twig_4": ((1218, 340), [(1218, 329.5), (1226, 330.5)]),
    "twig_5": ((1170, 200), [(1155, 199), (1155, 207)]),
    "twig_6": ((1070, 497), [(1089, 486), (1089, 499)]),
    "twig_7": ((1102, 470), [(1094, 487), (1104, 487)], [(1131, 460), (1131, 470)], [(1109, 481), (1118, 479)]),
    "twig_8": ((1145, 475), [(1141, 483.5), (1150, 483.5)], [(1131, 460), (1131, 470)], [(1170, 448), (1170, 456)]),
    "twig_9": ((1215, 483), [(1199, 479), (1199, 491)]),
    "twig_10": ((1095, 580), [(1085, 606), (1096, 606)], [(1144, 537), (1144, 547)], [(1132, 540), (1140, 540)]),
    "leaf_1": ((1168, 290), [(1149.5, 264), (1153, 259.5)], [(1160, 264.6), (1166, 264.6), (1170.5, 268.6), (1176, 269.2)]),
    "leaf_2": ((1185, 228), [(1158.5, 228), (1161, 233)], [(1161, 233), (1165, 233)], TIP_OVER_LEAF),
    "leaf_3": ((1235, 385), [(1242, 369), (1251, 369)]),
    # In the middle.
    "twig_11": ((1025, 340), [(1010, 323.5), (1021, 323.5)]),
    "twig_12": ((972, 331), [(971, 319.5), (981, 321.5)]),
    "twig_13": ((1020, 270), [(1004, 264), (1004, 277)]),
    "twig_14": ((1008, 250), [(1001, 252), (1005, 264)], [(1010, 215), (1017, 222)]),
    "twig_15": ((870, 418), [(851, 407), (851, 422)]),
    "twig_15_up": ((895, 408), [(881, 414), (891, 416.5)]),
    "twig_15_down": ((873, 435), [(866, 423), (877, 424)]),
    "twig_15_end": ((905, 425), [(888.5, 416.5), (885, 426)]),
    "twig_16": ((815, 410), [(808, 401), (822, 402.5)], [(841.5, 415), (841.5, 425)]),
    "twig_16_down": ((803, 450), [(791, 436), (801, 436)]),
    "twig_17": ((769, 410), [(765, 401), (779, 401)]),
    "twig_18": ((845, 379), [(826, 380), (835, 385)], [(820, 365.5), (829, 364)], [(832, 366), (836, 370)]),
    "twig_19": ((824, 325), [(813, 311), (822, 311)], [(821, 336), (828, 337.5)]),
    "twig_19_leaf": ((842, 358), [(829, 341), (834, 336)], [(832, 366), (836, 370)]),
    "leaf_4": ((907, 285), [(892, 273), (903, 270)], [(920, 284), (920, 293)], [(907, 300.5), (914, 300.5)]),
    "leaf_5": ((880, 298), [(865, 285), (873, 286), (880, 288.5), (891, 286.5)], [(868.5, 289), (868.5, 297)]),
    "leaf_6": ((820, 350), [(813, 337), (819, 332)], [(811.5, 346), (811.5, 354)], [(821, 336), (828, 337.5)], [(820, 365.5), (829, 364)]),
    "leaf_7": ((812, 262), [(797, 250), (797, 259)]),
    # Over the trunk.
    "twig_20": ((670, 478), [(643, 474), (653, 464)], [(648.5, 446), (648.5, 456)]),
    "twig_20_end": ((710, 487), [(697, 478), (697, 489)]),
    "twig_21": ((628, 475), [(632, 461), (637, 470)], [(631, 517), (631, 525)]),
    "twig_21_left": ((600, 490), [(622, 478), (624, 488)]),
    "twig_21_down": ((635, 505), [(625, 493), (633, 493)], [(631, 517), (631, 525)]),
    "twig_22": ((760, 603), [(686, 592.5), (686, 602)]),
    "apple": ((667, 614), [(663, 601), (668, 601)], [(651, 605), (655, 604.4), (658, 603), (663, 602)], [(668, 601.4), (677, 602)]),
    "twig_23": ((620, 532), [(584, 535), (584, 546)], [(602, 552), (611, 552)], [(631, 517), (631, 525)]),
    "leaf_8": ((595, 430), [(597, 413.5), (604, 415), (609, 421)]),
    "leaf_9": ((485, 470), [(482, 449), (490, 449)], [(471, 450), (477, 460)], [(494.5, 456), (494.5, 465)]),
    "leaf_10": ((545, 475), [(526, 456), (526, 463)], [(530, 470), (534, 470.5), (535, 476), (535, 482)]),
    "leaf_11": ((518, 428), [(501.5, 426), (501.5, 431)], [(499, 431), (503, 430.5), (510, 433.6), (513, 435.2), (517, 436.8), (524, 437)], [(502, 425.5), (506, 424.2), (509, 422)]),
    # Falling: nothing holds it.
    "leaf_falling": ((920, 545),),
}
# The twigs that go on behind a leaf, and are not seen on the painting.
BEHIND = {"leaf_4": [(921, 287.5), (916, 292), (911.5, 301)], "leaf_5": [(867, 293), (872, 291.4)], "leaf_6": [(811, 350.4), (817, 348.5)],
          "leaf_9": [(472, 454.6), (480, 458), (489, 460), (496, 460.6)]}
TWIG = (38, 50, 74)
# A sky without a branch in it (left, top): what its clouds are brushed with is laid in the holes.
CLOUDS = 957, 378
# How far from its ink a piece has a pale rim, and what is too small to be anything but the broken tip of a twig near it.
RIM, CRUMB = 3, 45


def drawn(painting):
    """What is ink, bark, fruit or leaf: darker than any sky here, or yellower."""
    return (painting @ np.float32([.114, .587, .299]) < 118) | (painting[..., 0] < 112)


def nearest(mask):
    return cv2.distanceTransform(1 - mask.astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)


def taken_apart(marks):
    """The ink of each piece, by its name, and the ink that stays where it is."""
    shut = marks.astype(np.uint8)
    for _, *cuts in LOOSE.values():
        for cut in cuts:
            cv2.polylines(shut, [np.round(np.float32(cut)).astype(np.int32)], False, 0, 1, cv2.LINE_4)
    count, label, stats, _ = cv2.connectedComponentsWithStats(shut, connectivity=8)
    crumbs = {n: np.nonzero(label == n) for n in range(1, count) if stats[n, cv2.CC_STAT_AREA] < CRUMB}
    whole = np.where(np.isin(label, list(crumbs)), 0, label)
    parts = {}
    for name, ((x, y), *_) in LOOSE.items():
        near = whole[y - 4:y + 5, x - 4:x + 5]
        parts[name] = whole == np.bincount(near[near > 0]).argmax()
    still = (label > 0) & ~np.any(list(parts.values()), 0)
    rest = nearest((whole > 0) & still)
    # From the twig outwards: the last crumb of a tip is near no more than the one before it.
    for _ in range(3):
        far = {name: nearest(part) for name, part in parts.items()}
        for crumb in crumbs.values():
            name = min(far, key=lambda one: far[one][crumb].min())
            if far[name][crumb].min() < min(6, rest[crumb].min()):
                parts[name][crumb], still[crumb] = True, False
    return parts, still


def share(part, others, rim, lap):
    """How much of each pixel goes with a `part`: its ink and its pale rim, as far as what it touches, and `lap` pixels over that."""
    own = nearest(part)
    return (np.clip(rim + .5 - own, 0, 1) * np.clip(nearest(others) - own + lap, 0, 1))[..., None].astype(np.float32)


def open_sky(painting, marks):
    """The sky behind what is drawn on it: its light run in from all round, and the brushwork of a clear stretch of it."""
    clear = (nearest(marks) > RIM).astype(np.float32)
    light, done = np.zeros_like(painting), np.zeros_like(clear)
    for reach in (1.5, 3, 6, 12, 24, 48):
        near = cv2.GaussianBlur(clear, (0, 0), reach)
        here = np.clip(near / .1, 0, 1) * (1 - done)
        light += cv2.GaussianBlur(painting * clear[..., None], (0, 0), reach) / (near[..., None] + 1e-6) * here[..., None]
        done += here
    light /= done[..., None] + 1e-6
    x, y, w, h = *CLOUDS, 76, 76
    brushed = (painting - cv2.GaussianBlur(painting, (0, 0), 8))[y:y + h, x:x + w]
    # Turned over at each edge, a square of it goes on for ever without a seam.
    square = np.vstack([np.hstack([brushed, brushed[:, ::-1]]), np.hstack([brushed[::-1], brushed[::-1, ::-1]])])
    tall, wide = painting.shape[:2]
    return light + np.tile(square, (tall // (2 * h) + 1, wide // (2 * w) + 1, 1))[:tall, :wide]


def lifted(painting, under, region, solid):
    """What of the `painting` was laid over the picture `under` it, in a `region`: its paint, and how much it covers."""
    apart = painting - under
    cover = np.clip((np.abs(apart).max(2, keepdims=True) - 4) / 76, 0, 1)
    cover = np.maximum(cover, solid) * region
    paint = under + apart * region / np.maximum(cover, .06)
    return paint.clip(0, 255), cover


def filled(part):
    """A leaf or a fruit has no hole smaller than a bite: a light spot on it is its own."""
    mask = cv2.morphologyEx(part.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    count, label, stats, _ = cv2.connectedComponentsWithStats(1 - mask, connectivity=4)
    small = [n for n in range(1, count) if stats[n, cv2.CC_STAT_AREA] < 14]
    return mask.astype(bool) | np.isin(label, small)


def run_on(leaf, painting):
    """The `leaf` whose edge lies under the tip of another: whole, its own paint run on under it."""
    hull = cv2.convexHull(np.argwhere(leaf)[:, ::-1].astype(np.int32))
    under, inside = np.zeros(leaf.shape, np.uint8), np.zeros(leaf.shape, np.uint8)
    cv2.fillPoly(under, [np.round(np.float32(TIP_OVER_LEAF)).astype(np.int32)], 1)
    cv2.fillConvexPoly(inside, hull, 1)
    under = (cv2.dilate(under, np.ones((3, 3), np.uint8)) & inside).astype(bool) & ~leaf
    own = leaf.astype(np.float32)
    run = cv2.GaussianBlur(painting * own[..., None], (0, 0), 2) / (cv2.GaussianBlur(own, (0, 0), 2)[..., None] + 1e-5)
    return leaf | under, np.where(under[..., None], run, painting)


def hangs_on(name):
    """The piece another is named after."""
    return max((other for other in LOOSE if name.startswith(other + "_")), key=len, default=None)


def main():
    folder = Path(sys.argv[sys.argv.index("--look") + 1]) if "--look" in sys.argv else None
    # The ink is found on the painting itself, and what is cut is cut off the plate the game shows, so as to be no crisper than what is round it.
    marks, painting = drawn(plated(read(RAW / "plate_orchard_canopy.png"))), read(PLATE)
    parts, still = taken_apart(marks)
    loose = np.any(list(parts.values()), 0)
    behind = open_sky(painting, marks)
    for twig in BEHIND.values():
        behind = ink(behind, twig, 1.7, TWIG)
    hole = share(loose, still, RIM, .5)
    sheet, rest = Sheet(620), painting.copy()
    for name, part in parts.items():
        cover = np.minimum(hole, share(part, loose & ~part, RIM + 1, 1.5))
        rest = over(rest, behind, cover)
        sheet.add(f"{name}_behind", behind, cover, 0, 0)
    bare = rest.copy()
    hung = {}
    for name, part in parts.items():
        region, shown = share(part, still | (loose & ~part), RIM + 1, 1.5), painting
        solid = np.zeros_like(region)
        if "leaf" in name or "apple" in name:
            part = filled(part)
            if name == "twig_2_leaf":
                part, shown = run_on(part, painting)
            region = np.maximum(region, part[..., None])
            solid = cv2.GaussianBlur(cv2.erode(part.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32), (0, 0), .5)[..., None]
        paint, cover = lifted(shown, behind, region, solid)
        sheet.add(name, paint, cover, 0, 0)
        if name == "twig_1_apple":
            # Without the pale rim the sky gives it, to be laid over what is darker, or whiter, than that sky.
            sheet.add("apple_alone", paint, np.where(paint.mean(2, keepdims=True) < behind.mean(2, keepdims=True) - 20, cover, solid), 0, 0)
        rest = over(rest, paint, cover)
        mine = np.any([p for other, p in parts.items() if other == name or other.startswith(name + "_")], 0)
        ys, xs = np.nonzero(mine)
        cuts = LOOSE[name][1:]
        root = np.mean(np.float32([cuts[0][0], cuts[0][-1]]), 0) if cuts else np.float32([xs.mean(), ys.mean()])
        hung[name] = {"root": [round(float(v), 1) for v in root], "weight": [round(float(xs.mean() - root[0]), 1), round(float(ys.mean() - root[1]), 1)]}
        if hangs_on(name):
            hung[name]["on"] = hangs_on(name)
    pixels, alpha, _ = published("orchard_canopy", sheet, LAYOUT, "pieces", 90, more={"hung": hung})
    if folder:
        look(folder, "sheet", over(np.full_like(pixels, (200, 120, 200)), pixels, alpha), 2)
        look(folder, "bare", bare[165:690, 440:1280], 2.4)
        look(folder, "rest", rest[165:690, 440:1280], 2.4)
        print("at rest, from the painting:", np.abs(rest - painting).mean().round(3), np.abs(rest - painting).max().round(1))


if __name__ == "__main__":
    main()
