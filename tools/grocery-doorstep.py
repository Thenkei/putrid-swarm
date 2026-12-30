"""The family on the grocery's doorstep: the couple and the boy met as they come out, whole, on the pavement of the shop.

Their portrait (art/raw/por_family.png) stops at the shins, and was laid as a bust over the inside of the shop. All of
this picture is painted already:

- the street is the grocery's corner of art/concepts/08-town-supply-run.png, the town Hugo drives into: its open door,
  its windows and the bicycle against the rail. Hugo and his cart are taken off the road, which is sewn from the road
  round them;
- their legs are those of art/raw/finale_family.png, the same three seen from behind on the last morning. Each leg is
  joined to its own below the knee, in the cloth of the portrait. Its boot is turned towards us: the seam of the heel
  goes out of sight and the toe comes down;
- the sun of that street comes from the right, the light of the portrait from the left: they are turned round. Each
  throws a shadow along the ground as the rail and the trees there do.

python tools/grocery-doorstep.py [--sheet <dir>]
"""
import sys

import cv2
import numpy as np

from retouch import ASSETS, INK, RAW, ROOT, area, keyed, over, read, save, sewn

WIDE, HIGH = 1254, 1640
yy, xx = np.mgrid[:HIGH, :WIDE].astype(np.float32)


def ease(value, start, end):
    t = np.clip((value - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def to_lab(picture):
    return cv2.cvtColor((picture / 255).astype(np.float32).clip(0, 1), cv2.COLOR_BGR2LAB)


def to_bgr(lab):
    return cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_LAB2BGR).clip(0, 1) * 255


def browned(picture, much, darker):
    """What the magenta left on strings and laces goes back to their brown."""
    lab = to_lab(picture)
    much = np.clip((lab[..., 1] * much - lab[..., 2]) / 8, 0, 1) * (lab[..., 1] > 8)
    for k, brown in enumerate((lab[..., 0] * darker, lab[..., 1] * .35, lab[..., 1] * .5 + 5)):
        lab[..., k] += (brown - lab[..., k]) * much
    return to_bgr(lab)


def lay(under, sheet, where=1.):
    """Lay a sheet over another, both with their paint already multiplied by what it covers."""
    under *= 1 - sheet[..., 3:] * where
    under += sheet * where


# --- Their legs ---------------------------------------------------------------------------------------------------------
paint, cover = keyed(read(RAW / "finale_family.png"))
lab = to_lab(browned(paint, .75, .55))
# The last evening leaves the cloth: the olive of the portrait, and none of the gold along its edges.
lab[..., 0] = (lab[..., 0] - 55.6) * .98 + 53.2
lab[..., 0] = np.minimum(lab[..., 0], 64 + (lab[..., 0] - 64) * .35)
behind, held = to_bgr(lab * np.float32((1, .8, .815))), cover

# In that painting: his right leg, her left one, and the boy's two, on each side of the line between them.
HIS = [(324, 915), (323, 938), (326, 955), (329, 975), (331, 995), (332, 1003), (325, 1013), (318, 1024), (316, 1030), (319, 1038),
       (326, 1048), (320, 1054), (322, 1064), (326, 1072), (323, 1084), (326, 1091), (333, 1097), (331, 1103), (328, 1108), (331, 1114),
       (328, 1121), (324, 1132), (321, 1144), (320, 1153), (317, 1158), (316, 1171), (321, 1177), (340, 1183), (470, 1183), (470, 915)]
HERS = [(893, 915), (898, 940), (902, 960), (902, 980), (899, 1000), (904, 1015), (909, 1035), (907, 1045), (899, 1055), (897, 1062),
        (900, 1070), (894, 1080), (884, 1086), (884, 1095), (885, 1110), (885, 1122), (887, 1135), (888, 1150), (890, 1160), (890, 1173),
        (882, 1180), (860, 1183), (760, 1183), (760, 915)]
BETWEEN = [(607, 890), (607.5, 940), (605.5, 975), (606, 985), (605, 1010), (604.5, 1022), (600.5, 1036), (602, 1050), (602, 1183)]
# For each: the row where it is joined and its two edges there; which side the boot points to; where the shaft of the
# boot ends in front, and where the seam of the heel is.
LEGS = {
    "his": (HIS, 972, (329, 433), 1, 396, 339),
    "hers": (HERS, 996, (787, 899), -1, 830, 866),
    "boy left": ([(500, 890), *BETWEEN, (500, 1183)], 955, (534, 606), -1, 548, 573),
    "boy right": ([(700, 890), *BETWEEN, (700, 1183)], 955, (606, 682), 1, 657, 629),
}
JOIN = 1214


def leg(name, onto, middle, scale, flip=False):
    """A leg under the one of the portrait whose edges are `onto` at the join, coming to its own size and `middle` below."""
    outline, join, edges, tip, shaft, seam = LEGS[name]
    cut = held * area(behind.shape, outline)
    sheet = np.dstack([behind * cut, cut])
    if flip:
        sheet, tip = sheet[:, ::-1], -tip
        edges, shaft, seam = [WIDE - 1 - at for at in edges[::-1]], WIDE - 1 - shaft, WIDE - 1 - seam
    y = join + (yy - JOIN) / scale
    down = ease(yy, JOIN, JOIN + 80)
    fits = (onto[1] - onto[0]) / (edges[1] - edges[0])
    x = sum(edges) / 2 + (xx - sum(onto) / 2 - (middle - sum(onto) / 2) * down) / (fits + (scale - fits) * down)
    boot = ease(y, 1077, 1092)
    x = x - np.clip((seam - x) * tip, 0, None) * boot * 2.4 * tip
    toe = np.clip((x - shaft) * tip, 0, None) * boot
    x, y = x + toe * .14 * tip, y - .45 * toe * toe / (toe + 8)
    drawn = cv2.remap(sheet, x.astype(np.float32), y.astype(np.float32), cv2.INTER_CUBIC).clip(0, 255)
    drawn[..., 3] = drawn[..., 3].clip(0, 1)
    # Its ink again, where the piece was cut and drawn out.
    line = cv2.GaussianBlur(cv2.dilate(drawn[..., 3], np.ones((5, 5), np.uint8)), (0, 0), .8)[..., None]
    inked = np.dstack([np.float32(INK) * line, line])
    lay(inked, drawn)
    return inked


paint, cover = keyed(read(RAW / "por_family.png"))
paint[620:1000, 985:1125] = browned(paint[620:1000, 985:1125], .9, .8)
portrait = np.vstack([np.dstack([paint * cover, cover]), np.zeros((HIGH - WIDE, WIDE, 4), np.float32)])
family = np.zeros((HIGH, WIDE, 4), np.float32)
for name, onto, middle, scale, flip in (("hers", (872, 992), 938, 1.24, True), ("his", (199, 312), 262, 1.30, True),
                                        ("hers", (777, 924), 850, 1.31, False), ("his", (262, 420), 346, 1.38, False),
                                        ("boy left", (479, 599), 540, 1.52, False), ("boy right", (611, 727), 668, 1.52, False)):
    lay(family, leg(name, onto, middle, scale, flip), ease(yy, JOIN - 12, JOIN - 6)[..., None])
lay(family, portrait, 1 - ease(yy, JOIN - 7, JOIN + 7)[..., None])

# --- The street ---------------------------------------------------------------------------------------------------------
town = read(ROOT / "art/concepts/08-town-supply-run.png")
GONE = [(790, 470), (836, 455), (905, 458), (918, 478), (912, 440), (912, 404), (968, 402), (1002, 425), (1030, 440), (1050, 482), (1046, 530),
        (1044, 572), (1064, 608), (1070, 640), (1058, 660), (1000, 668), (930, 674), (870, 668), (790, 662)]
ROAD, (left, top, right, bottom) = [(834, 392, 916, 462), (850, 672, 960, 702), (1054, 500, 1080, 596)], (780, 396, 1080, 690)
sheet = np.zeros_like(town)
sheet[top:bottom, left:right] = sewn(town, ROAD, bottom - top, right - left, block=24, lap=9, seed=3, tries=900)


def light(picture, where):
    """How a surface is lit from one place to the next, without its stones."""
    return cv2.GaussianBlur(picture * where, (0, 0), 45) / np.maximum(cv2.GaussianBlur(where, (0, 0), 45), 1e-7)[..., None]


seen, laid = np.zeros((2, *town.shape[:2], 1), np.float32)
seen[top:bottom + 10, 834:right - 5] = 1
laid[top:bottom, left:right] = 1
sheet *= light(town, seen * (1 - area(town.shape, GONE, .1))) / np.maximum(light(sheet, laid), 1)
town = over(town, sheet.clip(0, 255), area(town.shape, GONE, 2.2))

# The chimney in front of the pavement would show above what is told as a box standing on it. Behind it goes the kerb from
# three slabs farther along, and where a bush grows there, from the next slab.
CHIMNEY = [(1148, 816), (1214, 791), (1228, 791), (1302, 813), (1302, 847), (1292, 854), (1292, 941), (1159, 941), (1159, 853), (1148, 850)]
BUSH = [(1262, 846), (1294, 852), (1294, 912), (1262, 912)]
for slabs, hidden in ((3, CHIMNEY), (1, BUSH)):
    along = cv2.warpAffine(town, np.float32([[1, 0, -54 * slabs], [0, 1, -12 * slabs]]), town.shape[1::-1], borderMode=cv2.BORDER_REFLECT)
    town = over(town, along, area(town.shape, hidden, 1))

OUT, CORNER, ACROSS = (1600, 900), (836, 440), 836
grow = OUT[0] / ACROSS
# The foot of the stage is dark under what is told: the last rows, beyond the painting, are its own turned over.
piece = np.vstack([town, town[::-1]])[CORNER[1]:CORNER[1] + 472, CORNER[0]:CORNER[0] + ACROSS]
street = cv2.warpAffine(piece, np.float32([[grow, 0, 0], [0, grow, 0]]), OUT, flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
# Drawn out, its ink is drawn thin again: each pixel goes further from what is round it, never past it.
crisp = street + .8 * (street - cv2.GaussianBlur(street, (0, 0), 1.7))
street = np.clip(crisp, cv2.erode(street, np.ones((3, 3))), cv2.dilate(street, np.ones((3, 3))))

# --- The family in the street ---------------------------------------------------------------------------------------------
SMALL = .333
PLACE = np.float32([[SMALL, 0, 190 - 134 * SMALL], [0, SMALL, 579 - 1502 * SMALL]])


def placed(sheet):
    # Taken down through a blur, or its hatching would break up.
    return cv2.warpAffine(cv2.GaussianBlur(sheet[:, ::-1], (0, 0), .42 / SMALL), PLACE, OUT, flags=cv2.INTER_CUBIC).clip(0, 255)


THREE = {
    "boy": ([(505, 465), (725, 465), (800, 880), (800, 1236), (752, 1640), (460, 1640), (440, 1236), (440, 880)], 1545),
    "father": ([(0, 0), (640, 0), (600, 470), (505, 465), (440, 880), (440, 1236), (462, 1640), (0, 1640)], 1500),
    "mother": ([(1254, 0), (640, 0), (640, 465), (725, 465), (800, 880), (800, 1236), (752, 1640), (1254, 1640)], 1455),
}
rows = np.mgrid[:OUT[1], :OUT[0]][0]
shadow, dim, lit = np.zeros((3, OUT[1], OUT[0]), np.float32)
for outline, sole in THREE.values():
    one = placed(np.dstack([family[..., 3:] * area(family.shape, outline)] * 3))[..., 0].clip(0, 1)
    ground = sole * SMALL + PLACE[1, 2] - 3
    # The rail's own shadow gives the slant: .83 of its height to the left, .15 towards us. A body is as deep as it is wide.
    cast = cv2.warpAffine(one, np.float32([[1, .83, -.83 * ground], [0, -.15, 1.15 * ground]]), OUT)
    cast = cv2.dilate(cast, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 13)))
    under = cv2.GaussianBlur((one * (rows > ground - 9)).astype(np.float32), (0, 0), 5)
    shadow = np.maximum(shadow, np.maximum(cast, under))
    aside = [cv2.GaussianBlur(cv2.warpAffine(one, np.float32([[1, 0, dx], [0, 1, 0]]), OUT), (0, 0), 6) for dx in (15, -11)]
    dim, lit = np.maximum(dim, one * (1 - aside[0])), np.maximum(lit, one * (1 - aside[1]))
# Where the trees keep the sun off already, nobody's shadow is seen.
sunny = ease(cv2.GaussianBlur(street, (0, 0), 3).mean(2), 118, 148)
street *= 1 - cv2.GaussianBlur(shadow.clip(0, 1) * sunny, (0, 0), 1.2)[..., None] * (1 - np.float32((.72, .6, .57)))

people = placed(family)
people[..., :3] *= (1 - .3 * dim[..., None] * (1 - np.float32((.8, .6, .55)))) * (1 + .1 * lit[..., None] * np.float32((.6, .9, 1.1)))
# Smaller than they were painted, they are given the ink of the street: round them, and in their folds.
line = cv2.GaussianBlur(cv2.dilate(people[..., 3], cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))), (0, 0), .6)[..., None].clip(0, 1)
folds = cv2.erode(people[..., :3], np.ones((3, 3)))
people[..., :3] += (folds - people[..., :3]) * .22
picture = over(street, INK, line * .9)
picture = picture * (1 - people[..., 3:].clip(0, 1)) + people[..., :3]

if "--sheet" in sys.argv:
    where = sys.argv[sys.argv.index("--sheet") + 1]
    cv2.imwrite(f"{where}/doorstep.png", picture.clip(0, 255).astype(np.uint8))
    cv2.imwrite(f"{where}/family.png", (family[..., :3] + np.float32((140, 170, 190)) * (1 - family[..., 3:])).clip(0, 255).astype(np.uint8))
else:
    save(ASSETS / "grocery-doorstep.webp", picture, 84)
