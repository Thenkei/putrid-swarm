"""The frosted pane of the kitchen door, on the night they come to push it, taken apart so that those behind it can move.

They are painted as such a glass shows somebody: a shade, an outline gone soft, and the strokes of the relief over it.
Cut out as they are, they would carry those strokes along with them, and the pane would slide on itself. So it is taken
apart into what it is made of: the light of the night with nobody in it, the relief, healed where somebody had marked
it, and for each of them how far every point is from his outline, and his shade, carried on behind whoever hides him.
src/render/kitchen-glass.ts looks through the relief again, and sees them where they have got to. Only the features of the
small face are drawn here: it was painted too far from the glass to have any, and it comes up to it.

One set serves the six night paintings of the kitchen: they have the same door and the same people behind it. In three
of them a gas bottle stands before the pane, and its outline is kept too. So are the outlines of what a blow on the door
shakes at the other end of the room, the things on their hooks and the lid of the stove: the page cuts them out of the
painting it shows, and lays them over the wall that is behind them.

    python3 tools/kitchen-glass.py [folder]

It writes src/assets/kitchen-glass.webp and src/render/kitchen-glass.json, and with a folder, pictures to look at.
"""
import sys
from pathlib import Path

import cv2
import numpy as np

from cutouts import Sheet, look, published, regrown, smooth
from retouch import ROOT, area, curve, over, read, sewn

ASSETS = ROOT / "src/assets"
# The box of the pane on the paintings of the kitchen, in their pixels, and how far under it a body is carried on.
X, Y, W, H = 968, 8, 172, 218
UNDER, ASIDE = 40, 20

# Everything below is traced on src/assets/epic-kitchen.webp, 1280 by 540.
PANE = [(972.2, 27.2), (1000, 23.9), (1136.3, 14.2), (1136.6, 222.3), (971.2, 222.3)]
OUTLINES = {
    "small": [(1036, 104.4), (1042, 105.8), (1046.6, 109.6), (1049, 115.4), (1049.8, 122), (1050, 128.4), (1049, 133.2), (1046, 135.6), (1042.4, 135.4),
              (1040.6, 138), (1041, 141), (1046.4, 144), (1052.4, 147.4), (1055.4, 153), (1057, 163), (1058.4, 180), (1058.6, 200), (1057, 262), (1014, 262),
              (1013.4, 200), (1013.6, 180), (1015, 163), (1016.6, 153), (1019.6, 147.4), (1025.6, 144), (1030.8, 141.4), (1031, 139),
              (1028.6, 138.6), (1024.6, 138.2), (1022, 135), (1021.6, 129), (1022, 122), (1022.8, 115.4), (1025.2, 109.6), (1030, 105.8)],
    "right": [(1110, 93), (1119, 95), (1125, 102), (1127, 112), (1124, 122), (1121, 127), (1130, 132), (1142, 138), (1150, 150), (1150, 262),
              (1092, 262), (1091, 200), (1092, 160), (1094, 140), (1101, 131), (1103, 126), (1098.5, 119), (1097, 110), (1099, 101), (1104, 95)],
    "left": [(998, 85), (1007, 88), (1013.5, 95), (1016, 105), (1015.5, 113), (1012, 121), (1007, 127), (1009, 132), (1019, 138), (1029, 146),
             (1036, 160), (1038, 180), (1040, 262), (955, 262), (955, 133), (968, 128), (982, 126), (985, 121), (980.5, 115), (977.5, 107),
             (979, 97), (985, 89)],
    "highSleeve": [(1112, 79), (1120, 72), (1127, 74), (1131, 79.5), (1138, 84), (1152, 96), (1156, 140), (1122, 140), (1118, 108), (1114.5, 95),
                   (1111, 86)],
    "big": [(1061, 74), (1072, 76.5), (1079.5, 84), (1082.5, 95), (1082, 106), (1078.5, 115), (1076.5, 121), (1084, 127), (1096, 132), (1105, 139),
            (1111, 150), (1114, 166), (1115.5, 184), (1118, 202), (1118, 214), (1115, 228), (1113, 262), (1014, 262), (1012, 228), (1010, 214),
            (1011, 202), (1015.5, 184), (1018.5, 166), (1021.5, 150), (1028.5, 138), (1043, 128), (1048, 120), (1046, 114), (1041.5, 106), (1040, 95),
            (1042.5, 84), (1050, 76.5)],
    "lowSleeve": [(983, 197), (999, 197), (1000, 206), (997, 214), (994, 262), (966, 262), (969, 214), (975, 204)],
    "highHand": [(1082, 64.6), (1083.5, 62.6), (1086, 62.2), (1089, 63.1), (1093, 65), (1096, 65.4), (1097.4, 62.5), (1097.2, 59.5), (1096, 56),
                 (1094, 53), (1091.3, 48.8), (1089, 44.2), (1087.2, 40), (1087.3, 37.6), (1089, 36.6), (1090.6, 37.8), (1092.6, 42), (1095, 46),
                 (1097, 49), (1099, 51.4), (1100.6, 51.2), (1101, 49.4), (1099.2, 43), (1097.6, 37), (1096.6, 32), (1097.4, 30), (1099.3, 29.6),
                 (1100.8, 31.2), (1101.8, 36), (1103.1, 41), (1104.6, 46), (1106, 48.8), (1107.6, 49), (1108.6, 47.5), (1108.5, 43), (1107.6, 38),
                 (1106.7, 33.5), (1107.4, 31.2), (1109, 30.6), (1110.6, 32), (1111.3, 37.5), (1112, 44), (1112.3, 48.5), (1113.6, 50), (1115.6, 50),
                 (1117.2, 47.6), (1118.4, 43.6), (1119, 39.8), (1120.2, 38), (1121.6, 38.2), (1122.1, 40.5), (1121.7, 45), (1120.7, 49.2),
                 (1119.9, 52.4), (1120.2, 58), (1120.3, 64), (1119.8, 69), (1119.4, 74), (1118, 80), (1111.5, 80), (1108.6, 76.8), (1105, 75.3),
                 (1100.5, 75.1), (1097.5, 73.8), (1094.5, 71.8), (1091, 69.7), (1087, 68.4), (1083.6, 67.2)],
    "lowHand": [(979, 162.4), (980.4, 163.6), (982, 167.5), (984, 171.5), (985.6, 173.8), (987.6, 173.4), (988.3, 170.5), (988, 165), (987.2, 159),
                (987.2, 155.6), (988.6, 154.4), (990.4, 155.4), (991.2, 160), (991.8, 166), (992.7, 170), (993.9, 170.8), (995.2, 168.4),
                (996.2, 163), (996.8, 157), (997.3, 153), (998.8, 151.4), (1000.6, 152.6), (1000.9, 157), (1000.6, 164), (1000.2, 169),
                (1000.5, 173), (1001.3, 175.6), (1002.6, 173), (1004.2, 168.6), (1006, 163.6), (1007.3, 159.4), (1009, 157.4), (1010.4, 158.8),
                (1010.2, 163), (1008.3, 168.4), (1006.2, 173.2), (1004, 177.6), (1002.2, 181.6), (1001.5, 185), (1003.5, 186.6), (1007, 186.2),
                (1010.6, 184.9), (1013.2, 184.2), (1014.2, 185.5), (1012.6, 188.2), (1010, 190.8), (1008, 193.4), (1004.6, 194.8), (1001.4, 195.6),
                (999.8, 198), (998.6, 201.5), (983.6, 201.5), (984.3, 196), (984.2, 190), (983.7, 184), (983.1, 178), (981.8, 173.4), (979.8, 169),
                (978.2, 165.2)],
}
# The night between the big one's arms and his sides: without it, pressed on the glass, he is a jar.
GAPS = {"big": [[(1097.5, 167), (1099.5, 180), (1102.5, 196), (1104.5, 210), (1103, 226), (1102, 262), (1094, 262), (1095, 226), (1096, 206), (1097, 185)],
                [(1030.5, 167), (1028, 180), (1025, 196), (1023, 210), (1024.5, 226), (1026, 262), (1033, 262), (1032, 226), (1031.5, 206), (1031, 185)]]}
# The small face under its hair, for when it comes close enough to the glass to have one. It was painted too far from it:
# this is the tone of the heads beside it, its brow and its left cheek turned to the lamp of the kitchen, and hollows.
FACE = [(1036, 110), (1040.8, 111), (1043.8, 114.2), (1044.6, 118.8), (1044.2, 123.4), (1042.8, 127.8), (1040.2, 131.6), (1036, 134), (1031.8, 131.6),
        (1029.2, 127.8), (1027.8, 123.4), (1027.4, 118.8), (1028.2, 114.2), (1031.2, 111)]
SKIN = (78, 86, 104)
# x, y, half its width, half its height, how far it is turned, its colour, and how much of it there is.
FEATURES = [(1033.4, 116, 7, 3.6, 0, (88, 95, 112), .9), (1030.6, 126, 2.8, 3, 0, (86, 93, 110), .8), (1044.6, 121, 3, 11, 0, (58, 65, 82), .9),
            (1031.8, 121, 2.5, 1.7, .12, (52, 58, 74), 1), (1040.2, 121, 2.5, 1.7, -.12, (50, 56, 72), 1), (1036.2, 126.4, 1.6, 1.3, 0, (68, 75, 92), .6),
            (1036, 130, 2.2, 1, 0, (62, 64, 80), .8), (1035, 110.6, 10, 2.8, .1, (50, 57, 72), 1)]
# Down to which row it is hair that makes the outline of a head.
CHINS = {"small": 118, "right": 118, "left": 116, "big": 112}
# From the farthest to the nearest: who hides whom.
CROWD = ("small", "right", "left", "highSleeve", "big", "lowSleeve")
HANDS = ("highHand", "lowHand")
# Where the night comes through violet, between the two heads on the left.
VIOLET = [(1007, 126), (1014, 121), (1024, 124), (1027, 131), (1027, 138), (1019, 135)]
# The gap between the two others is painted so small that its strokes follow their necks: they would stay there without them.
GAP = [(1083, 102), (1092, 100), (1097, 104), (1098, 118), (1101, 126), (1098, 131), (1088, 128), (1079, 122), (1081, 112)]

# What stands before the pane on epic-kitchen-night-rig-bottle.webp, and within a pixel on the two plates after it: the
# bottle, its collar, its tap and the hose. The glass is seen again through the collar.
BOTTLE = [(1032, 140.5), (1031.6, 111.4), (1028.6, 109.6), (1027.8, 106), (1030.6, 102.2), (1036, 99.6), (1047, 98.2), (1060, 97.8), (1075, 98.2),
          (1086, 99.6), (1091, 102.2), (1093.6, 106), (1092.6, 109.8), (1089.6, 111.6), (1089.8, 140.5), (1094, 142.3), (1100.4, 146.6), (1105.4, 152),
          (1108.8, 158), (1110.3, 165), (1110.6, 186.2), (1112.8, 187), (1113.6, 191), (1113.5, 204.6), (1110.8, 208.2), (1110.4, 230), (1012.6, 230),
          (1012.6, 216.4), (1010, 216), (1009.5, 212), (1010.3, 205), (1009.7, 196), (1009.1, 190), (1009.7, 187), (1012, 185), (1012, 162),
          (1013.4, 156.6), (1016.2, 151.6), (1020.2, 147), (1025.8, 143)]
COLLAR = [(1043.7, 112.4), (1078.4, 112.4), (1078.4, 138.2), (1070, 137.6), (1050, 137.8), (1043.7, 138.8)]
TAP = [(1056, 112.2), (1061, 111.8), (1067, 112.8), (1069.7, 116), (1068.7, 119.6), (1066.8, 121), (1072, 121), (1075, 121.8), (1080, 122.3),
       (1084, 121.3), (1090, 121), (1092.8, 122.8), (1093, 130.2), (1089, 131.8), (1079, 131.8), (1073, 132.2), (1070.8, 133), (1071.8, 139),
       (1051.2, 139), (1052.2, 134), (1049.7, 130), (1049.5, 124.4), (1051.3, 121.3), (1055.8, 121.3), (1056.6, 119.9), (1054.3, 118), (1054.3, 114.4)]
HOSE = [(1090, 122.6), (1098, 123), (1104.3, 125), (1110.4, 129), (1116.4, 134.6), (1121.5, 140.7), (1125, 147.3), (1127.6, 154), (1128.8, 161),
        (1129, 170), (1128, 180), (1126.2, 190), (1124.8, 200), (1123.8, 210), (1125, 220), (1127.2, 230), (1118.6, 230), (1116.6, 220), (1115.9, 210),
        (1116.6, 200), (1118, 190), (1119.7, 180), (1120.7, 170), (1120.4, 161), (1119, 153.4), (1116.6, 148), (1112.6, 142), (1107.6, 136.6),
        (1102.8, 133), (1098, 131.5), (1090, 132)]

# What hangs by the shelf, from the one against the wall to the one before it, and the lid of the stove, well clear of the
# rim of the pan that hides its foot.
ROOM = (690, 84, 860, 226)
HUNG = {
    "board": [(806, 112), (805.4, 105), (808, 101.5), (812, 100.2), (817, 100.5), (820.2, 102.8), (821.6, 107), (821.3, 113), (820.8, 121), (821, 127),
              (824, 129.3), (830, 129.8), (836, 129.8), (840.8, 132.3), (843, 137), (843, 150), (843.3, 170), (843, 190), (842.6, 205), (840.8, 209.7),
              (837, 211.6), (820, 212.2), (800, 212.2), (786, 212), (784.2, 190), (784.2, 160), (784, 140), (785.3, 134.3), (789, 131.3), (796, 130.7),
              (802, 129.8), (805.3, 127.3), (806.2, 122)],
    "colander": [(730.2, 101), (729.8, 106), (729.8, 120.5), (726.6, 123.4), (725.4, 127), (719.3, 129.8), (712.8, 135.8), (706.7, 142.3), (704.7, 148),
                 (704.2, 155), (704.7, 160), (706.7, 164.7), (710.7, 168.3), (713.8, 172.3), (718.8, 175.8), (723.7, 177.8), (724.7, 182.3), (727.8, 185.4),
                 (731.5, 186), (735.7, 184.4), (738.4, 180.8), (739.4, 176.8), (744.3, 174.8), (750.3, 170.3), (754.8, 164.8), (757.4, 158.2), (758.5, 151),
                 (758, 143.8), (755.9, 137.7), (752.3, 132.6), (747.3, 128.2), (741.2, 125.2), (740.3, 121), (740.3, 106), (739.3, 101), (735, 99.6)],
    "pan": [(768.3, 111), (769.8, 108.7), (774, 107.7), (778.2, 109.2), (780.3, 113), (780.3, 140), (779.9, 157.6), (781.2, 163.6), (787.2, 166.7),
            (792.3, 171.3), (796.4, 177.3), (799, 184), (799.5, 191), (798.5, 198.2), (795.4, 205.3), (790.8, 210.9), (785.2, 214.9), (779.1, 217.2),
            (772, 217), (764.8, 215.1), (757.7, 211.7), (751.6, 206.6), (747.5, 200.2), (745.8, 193), (746, 186), (748.1, 179.3), (752.2, 173.7),
            (758.3, 169.1), (763.8, 166.2), (767.2, 162.3), (768.3, 156), (767.9, 140)],
}
LID_ROOM = (48, 140, 240, 290)
LID = [(56.6, 175), (57.6, 160), (59.4, 153.6), (63.6, 150), (70, 148.4), (100, 147.9), (150, 148.3), (190, 149.3), (215, 151.3), (221.4, 154.4),
       (225.1, 161), (226.2, 175), (228.6, 205), (231, 235), (231.6, 243.5), (228, 243), (215, 241.5), (195, 240.5), (177, 242.5), (165, 245.5),
       (157.4, 251.5), (158, 259), (159.5, 270), (160, 274.2), (140, 275.8), (110, 277.2), (82, 278), (70, 278.4), (63.6, 274.4), (60, 265), (59, 240), (57, 200)]
# Bare wall about the hooks, to grow what is behind them from.
WALL = [(743, 108, 767, 124), (788, 106, 804, 128), (712, 192, 742, 212), (824, 106, 842, 126)]

# Clean strokes, one side or the other of the pane, to heal the relief with; and quiet ones, for where the hair was.
CLEAN = [(974, 32, 1042, 70), (1018, 28, 1074, 72), (974, 68, 1032, 84)], [(1076, 180, 1134, 220), (1024, 158, 1086, 220), (1034, 136, 1078, 188)]
QUIET = [(1018, 32, 1074, 74), (974, 70, 1024, 86)]
# The strength of a stroke over the bare night, and over the darkest of them: the relief takes its light from behind.
STROKE, IN_THE_DARK = 15.5, 9.3
# What a level of the sheet is worth. A distance is kept at half size for a body, whole for a hand, which is finer.
FAR, LEVELS, HAND_FAR, HAND_LEVELS, RELIEF = 12, 5, 9, 12, 22


def on_pane(points):
    return [(x - X, y - Y) for x, y in points]


def inside(outline, gaps=(), sharp=4):
    """How far every point is within an outline, in pixels of the painting, negative out of it: on the pane and round it."""
    drawn = np.zeros(((H + UNDER) * sharp, (W + 2 * ASIDE) * sharp), np.uint8)
    for closed, level in [(outline, 255), *((gap, 0) for gap in gaps)]:
        points = np.array(closed, np.float64) - (X - ASIDE, Y)
        line = curve(np.vstack([points[-2:], points, points[:3]]))[120:120 + 60 * len(points)]
        cv2.fillPoly(drawn, [np.round(line * sharp * 16 - 8).astype(np.int32)], level, cv2.LINE_8, shift=4)
    within, without = (cv2.distanceTransform(mask, cv2.DIST_L2, cv2.DIST_MASK_PRECISE) for mask in (drawn, 255 - drawn))
    distance = np.where(drawn > 0, within - .5, .5 - without) / sharp
    return distance.reshape(H + UNDER, sharp, W + 2 * ASIDE, sharp).mean((1, 3)).astype(np.float32)


def tousled(distance, chin, seed, by=1.5):
    """Hair: pressed on the glass, a head drawn in one clean line would look like a hood."""
    rough = cv2.GaussianBlur(np.random.default_rng(seed).normal(size=distance.shape).astype(np.float32), (0, 0), 1.7)
    rows = np.arange(len(distance), dtype=np.float32)[:, None] + Y
    return distance + rough / rough.std() * by * .6 * (1 - smooth((rows - chin + 16) / 12))


def seen(distance):
    return distance[:H, ASIDE:ASIDE + W]


def round_about(mask):
    return cv2.copyMakeBorder(mask, 0, UNDER, ASIDE, ASIDE, cv2.BORDER_CONSTANT, value=0)


def step(distance, soft):
    return smooth(.5 + distance / (2 * soft))


def band(distance, outer, inner):
    return step(distance + outer, 1.5) * (1 - step(distance - inner, 1.5))


def spread(picture, known, reaches):
    """What is known of a picture carried over the rest of it, from the widest reach to the narrowest."""
    out = None
    for reach in reaches:
        weight = cv2.GaussianBlur(known, (0, 0), reach, borderType=cv2.BORDER_REFLECT)[..., None]
        blurred = cv2.GaussianBlur(picture * known[..., None], (0, 0), reach, borderType=cv2.BORDER_REFLECT) / (weight + 1e-5)
        near = np.clip(weight * 5, 0, 1)
        out = blurred if out is None else blurred * near + out * (1 - near)
    return out


def night(tone, shapes, whole):
    """The light behind the pane with nobody in it. It is only seen above their heads, and it falls a little towards the ground."""
    rows = np.arange(H, dtype=np.float32)[:, None] + Y
    clear = whole * (1 - np.maximum.reduce([step(seen(d) + (3 if name in HANDS else 6), 3) for name, d in shapes.items()])) * (rows < 120)
    light = spread(tone, clear, (60, 26, 10))
    falls = smooth((rows - 104) / 96)[..., None]
    light = light * (1 - .27 * falls) * (1 - np.array([0, .015, .03], np.float32) * falls)
    violet = area((H, W), on_pane(VIOLET), 1.5)[..., 0] * whole
    there = np.clip(cv2.GaussianBlur(violet, (0, 0), 5) * 2.1, 0, 1)[..., None]
    return light * (1 - there) + spread(tone, np.maximum(violet, 1e-3), (16, 7, 3)) * there


def marks(shapes):
    """Where somebody can still be told in the strokes: the hands, the small face, and the hair of the others, which is also given back."""
    rows = np.arange(H)[:, None] + Y

    def hair(wider):
        heads = (("big", 6, 7, 134), ("left", 5, 6, 126 + 2 * wider), ("highSleeve", 4, 4, 100))
        return np.maximum.reduce([band(seen(shapes[name]), outer + wider, inner + (1 + (name != "highSleeve")) * wider) * (rows < chin) for name, outer, inner, chin in heads])

    flat = [step(seen(shapes[name]) + 4.5, 1.5) for name in HANDS] + [step(seen(shapes["small"]) + 2, 1.5) * (rows < 134), area((H, W), on_pane(GAP), 1)[..., 0]]
    return np.clip(cv2.GaussianBlur(np.maximum.reduce([hair(0), *flat]), (0, 0), 1), 0, 1), np.clip(hair(1), 0, 1)


def healed(relief, marked, hair):
    strokes = relief * 20 + 128
    cloth = [sewn(strokes, [(a - X, b - Y, c - X, d - Y) for a, b, c, d in spots], H, W, block=20, lap=7, seed=seed)
             for spots, seed in ((CLEAN[0], 3), (CLEAN[1], 5), (QUIET, 9))]
    down = smooth((np.arange(H, dtype=np.float32)[:, None, None] + Y - 96) / 50)
    new, quiet = (cloth[0] * (1 - down) + cloth[1] * down - 128) / 20, (cloth[2] - 128) / 20 * .85
    new = new * (1 - hair[..., None]) + quiet * hair[..., None]
    return relief * (1 - marked[..., None]) + new * marked[..., None]


def shade(name, painting, tone, shapes, whole):
    """What a body does to the light, as it is painted where nobody hides it, carried on behind those who do."""
    bare = name == "small"
    own = step(seen(shapes[name]) - (3 if bare else 5), 2.5) * whole
    for other in CROWD[CROWD.index(name) + 1:]:
        own = own * (1 - step(seen(shapes[other]) + (2 if bare else 4), 3))
    for hand in HANDS:
        own = own * (1 - step(seen(shapes[hand]) + 4, 2))
    sure = round_about(cv2.GaussianBlur(own, (0, 0), 1.2))[..., None]
    painted = np.dstack([round_about((cv2.GaussianBlur(painting, (0, 0), 1.1) if bare else tone)[..., c]) for c in range(3)])
    return spread(painted, round_about(own), (60, 24, 10, 5)) * (1 - sure) + painted * sure


def face():
    """The features of the small face, as soft as they come through the glass: hollows, no eyes."""
    rows, columns = np.mgrid[0:H + UNDER, 0:W + 2 * ASIDE].astype(np.float32)
    out = np.broadcast_to(np.array(SKIN[::-1], np.float32), (H + UNDER, W + 2 * ASIDE, 3))
    for x, y, wide, tall, turned, rgb, much in FEATURES:
        across, down, c, s = columns + X - ASIDE - x, rows + Y - y, np.cos(turned), np.sin(turned)
        there = much * np.exp(-((c * across + s * down) / wide) ** 2 - ((c * down - s * across) / tall) ** 2)[..., None]
        out = out * (1 - there) + np.array(rgb[::-1], np.float32) * there
    return out


def skin(name, painting, shapes):
    """A hand as it is painted, its own relief with it: pressed flat, it is what the glass shows best."""
    painted, core = cv2.copyMakeBorder(painting, 0, UNDER, ASIDE, ASIDE, cv2.BORDER_REPLICATE), (shapes[name] > .9).astype(np.float32)
    return spread(painted, core, (8, 3, 1.2)) * (1 - core[..., None]) + painted * core[..., None]


def bottle():
    shape = (H, W)
    solid = area(shape, on_pane(BOTTLE), .5) * (1 - area(shape, on_pane(COLLAR), .5))
    return np.maximum.reduce([solid, area(shape, on_pane(TAP), .5), area(shape, on_pane(HOSE), .5)])[..., 0]


def hung(painting):
    """What hangs on the wall, each as a mask, and the wall behind: it is only ever seen along their edges."""
    left, top, right, bottom = ROOM
    wall, shape = painting[top:bottom, left:right], (bottom - top, right - left)
    masks = {name: area(shape, [(x - left, y - top) for x, y in outline], .6) for name, outline in HUNG.items()}
    covered = np.maximum.reduce(list(masks.values()))
    hole = smooth(cv2.GaussianBlur(cv2.dilate(covered, np.ones((7, 7), np.uint8)), (0, 0), 1) * 1.6)[..., None]
    bare = regrown(wall, hole, [(a - left, b - top, c - left, d - top) for a, b, c, d in WALL], block=14)
    # The rail and its hooks stay as they are: up there nothing moves.
    below = smooth((np.arange(shape[0], dtype=np.float32)[:, None, None] + top - 104) / 5)
    return masks, bare, np.clip(cv2.GaussianBlur(cv2.dilate(covered, np.ones((3, 3), np.uint8)), (0, 0), .8), 0, 1)[..., None] * below


def lid(painting):
    """The lid as a mask, and the dark slit that opens under its foot when it jumps."""
    left, top, right, bottom = LID_ROOM
    shape = (bottom - top, right - left)
    mask = area(shape, [(x - left, y - top) for x, y in LID], .6)
    rows, columns = np.mgrid[top:bottom, left:right].astype(np.float32)
    foot = np.interp(columns, [60, 82, 110, 140, 164], [278.4, 278, 277.2, 275.8, 274]).astype(np.float32)
    dark = np.broadcast_to(np.median(painting[279:281, 110:158], (0, 1)) * .55, (*shape, 3))
    return mask, dark, (mask[..., 0] * smooth((rows - foot + 9) / 3) * (columns < 162))[..., None]


def grey(mask):
    return np.repeat(mask[..., None], 3, 2).astype(np.float32)


def add(sheet, name, picture, left, top, fine=None):
    """Opaque whatever it holds: what a page reads back out of a picture that lets light through is no longer exact."""
    if fine:
        sheet.fine[name] = fine
    sheet.pieces.append((name, np.clip(picture, 0, 255), np.ones((*picture.shape[:2], 1), np.float32), left, top))


def boxed(distance, far, even):
    rows, columns = np.nonzero(distance > -far)
    left, right, top, bottom = int(columns.min()), int(columns.max()) + 1, int(rows.min()), int(rows.max()) + 1
    if even:
        left, top = left // 2 * 2, top // 2 * 2
        right, bottom = left + (right - left) // 2 * 2, top + (bottom - top) // 2 * 2
    return slice(top, bottom), slice(left, right)


def main():
    kitchen = read(ASSETS / "epic-kitchen.webp")
    painting = kitchen[Y:Y + H, X:X + W]
    tone = cv2.GaussianBlur(cv2.medianBlur(np.round(painting).astype(np.uint8), 7).astype(np.float32), (0, 0), 1.6)
    shapes = {name: inside(outline, GAPS.get(name, ())) for name, outline in OUTLINES.items()}
    pane = area((H, W), on_pane(PANE), .9)[..., 0]
    whole = cv2.erode((pane > .99).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32)

    light = night(tone, shapes, whole)
    bare = light - np.array([50, 45, 42], np.float32)
    stopped = np.clip(((light - tone) * bare).sum(2) / (bare * bare).sum(2), 0, 1)
    relief = (painting - tone) / (STROKE - (STROKE - IN_THE_DARK) * smooth(stopped / .85))[..., None]
    marked, hair = marks(shapes)
    clean = healed(relief, marked, hair)

    sheet = Sheet(700)
    add(sheet, "relief", 128 + clean * RELIEF, X, Y)
    add(sheet, "marked", grey(marked * 255), X, Y)
    add(sheet, "pane", grey(pane * 255), X, Y)
    add(sheet, "bottle", grey(bottle() * 255), X, Y)
    add(sheet, "light", cv2.resize(light, (W // 4, H // 4), interpolation=cv2.INTER_AREA), X, Y, .25)
    for name in CROWD:
        box = boxed(shapes[name], FAR, True)
        left, top = X - ASIDE + box[1].start, Y + box[0].start
        half = lambda a: cv2.resize(a[box], None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
        outline = tousled(shapes[name], CHINS[name], CROWD.index(name)) if name in CHINS else shapes[name]
        add(sheet, name, grey((half(outline) + FAR) * LEVELS), left, top, .5)
        add(sheet, name + "Shade", half(shade(name, painting, tone, shapes, whole)), left, top, .5)
    fine = {name: (shapes[name], skin(name, painting, shapes)) for name in HANDS} | {"face": (inside(FACE), face())}
    for name, (distance, seen_as) in fine.items():
        box = boxed(distance, HAND_FAR, False)
        left, top = X - ASIDE + box[1].start, Y + box[0].start
        add(sheet, name, grey((distance[box] + HAND_FAR) * HAND_LEVELS), left, top)
        add(sheet, name + "Shade", seen_as[box], left, top)
    masks, wall, shown = hung(kitchen)
    for name, mask in masks.items():
        sheet.add(name, np.full((*mask.shape[:2], 3), 255, np.float32), mask, ROOM[0], ROOM[1])
    sheet.add("wall", wall, shown, ROOM[0], ROOM[1])
    mask, dark, foot = lid(kitchen)
    sheet.add("lid", np.full((*mask.shape[:2], 3), 255, np.float32), mask, LID_ROOM[0], LID_ROOM[1])
    sheet.add("underLid", dark, foot, LID_ROOM[0], LID_ROOM[1])
    pixels, _, _ = published("kitchen-glass", sheet, ROOT / "src/render/kitchen-glass.json", quality=92, folder=ASSETS)

    if len(sys.argv) > 1:
        folder = Path(sys.argv[1])
        look(folder, "glass-sheet", pixels, 3)
        look(folder, "glass-empty", painting * (1 - pane[..., None]) + (light + clean * STROKE) * pane[..., None], 5)
        left, top, right, bottom = ROOM
        look(folder, "room-wall", np.hstack([kitchen[top:bottom, left:right], over(kitchen[top:bottom, left:right], wall, shown)]), 5)
        left, top, right, bottom = LID_ROOM
        look(folder, "room-lid", np.hstack([kitchen[top:bottom, left:right], over(kitchen[top:bottom, left:right] * (1 - .6 * mask), dark, foot)]), 4)
        look(folder, "glass-bottle", read(ASSETS / "epic-kitchen-night-rig-bottle.webp")[Y:Y + H, X:X + W] * (1 - .7 * bottle()[..., None]), 5)


if __name__ == "__main__":
    main()
