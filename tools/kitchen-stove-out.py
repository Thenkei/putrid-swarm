"""The stove going out by the kitchen door: what src/scenes/stove-out.ts moves over the two paintings of the room.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/kitchen-stove-out.py

  epic-kitchen-rig.webp    the stove with its bottle, its belts and its lance, cut out of epic-kitchen-rig-lance.webp along
                           its own ink line, with the shade it stands in
  epic-kitchen-porch.webp  what the door opens on: the lane by the river (src/assets/escape-river.webp), whose horizon is
                           as high as the kitchen's, in the grey daylight of the kitchen's window

Nothing is drawn. Every number is a pixel of the kitchen's paintings (1280 x 540); BOX and DOORWAY are where the two
pictures lie on them, and src/scenes/stove-out.ts has them too.
"""
import cv2
import numpy as np

from retouch import ASSETS, area, ink, over, quad, read, save, shifted

ROOM = read(ASSETS / "epic-kitchen-rig-lance.webp")
SHAPE = ROOM.shape[:2]
BOX = 798, 88, 1182, 494
DOORWAY = 941, 0, 1167, 448
LANE = read(ASSETS / "escape-river.webp")[471:, 836:]

BODY = [(947.5, 264.9), (950.4, 262.3), (961, 252.8), (969.2, 243.6), (1016, 243.8), (1118.5, 243.6), (1122.6, 247), (1123.6, 262), (1123.4, 278), (1125.8, 278.8), (1123.2, 283),
        (1123.4, 450.5), (1117.8, 461.6), (1112.2, 474), (1109.6, 480.8), (1105.2, 485), (1100, 487.4), (1091.6, 487), (1089.4, 484.8), (1027, 482.8), (985.6, 481.5), (957.6, 480.1),
        (950.6, 478.7), (947.6, 475), (946, 469.4), (945.4, 278.7), (947.4, 274.6), (946.2, 269.5)]
BANDS = [[(947, 331.6), (944, 332.6), (941.4, 336), (942.8, 340.4), (947, 344.4)], [(1122, 328.6), (1123.6, 327.6), (1127.2, 330.4), (1127.2, 335.6), (1122, 341)],
         [(947, 354.6), (944.6, 355.4), (940.6, 359), (940.3, 376.6), (943.6, 380.3), (947, 381)], [(1122, 351.6), (1125.8, 349.6), (1127.5, 351.2), (1127.4, 370.3), (1122, 375.6)],
         [(947, 381.8), (944.4, 382.6), (940.3, 386), (942.1, 391.4), (947, 395)], [(1122, 376), (1124.4, 377.4), (1126.6, 379.4), (1126.3, 385), (1122, 389)]]
BOTTLE = [(1034.2, 138), (1034.2, 107), (1031, 104.6), (1029.6, 100.8), (1030.6, 97.3), (1038, 94.1), (1050, 92.5), (1064.5, 92.1), (1079, 92.5), (1091, 93.8), (1097.7, 96.8), (1099.7, 100.8),
          (1098.4, 105), (1095.5, 107.4), (1095.5, 138), (1100.2, 138.9), (1106.9, 143.3), (1111.5, 149.3), (1114.2, 156.6), (1114.9, 164), (1114.8, 185.6), (1116.2, 186), (1117.2, 189), (1117, 205.6), (1114.6, 207),
          (1114.6, 235.4), (1115, 253), (1017, 253), (1016, 241), (1014.1, 232.4), (1014.1, 217), (1012.6, 216.3), (1011.2, 213.4), (1012.4, 210), (1012.4, 195.5), (1011.4, 190.3), (1012.1, 186.7), (1014.1, 185.4),
          (1014.1, 169), (1014.7, 158.6), (1016.7, 151.2), (1021.4, 145.2), (1028.1, 140.6)]
# Between the posts of the bottle's collar, on each side of the tap, one sees through.
OPENINGS = [[(1047, 108.4), (1083.8, 108.4), (1083.8, 118.4), (1079, 117.8), (1071.9, 117.2), (1071.2, 116.4), (1073.7, 114.4), (1073.7, 111), (1071.8, 109.8), (1059, 109.8), (1057.5, 112),
             (1058.2, 115.6), (1060, 116.8), (1059.4, 118.4), (1055, 118.5), (1053.1, 123.2), (1054.2, 128.1), (1057.4, 129.5), (1056.3, 132), (1052.6, 132.6), (1047, 134.4)],
            [(1078.9, 128.4), (1083.8, 128), (1083.8, 134.2), (1079.2, 133.4), (1075.8, 132), (1075.3, 129.8)]]
RING = [(802.1, 260.6), (803.8, 258), (808.6, 256.2), (814.8, 254), (820.6, 252.9), (828.6, 253.1), (837, 254), (842.6, 256.2), (847.4, 252.8), (848.8, 249.4), (854, 248.6), (867.6, 249), (870, 251),
        (870, 260.4), (868.8, 262.8), (866.6, 263.4), (850.2, 263.1), (847, 261), (846.9, 268.6), (844.7, 272), (840.4, 274.7), (835, 276.5), (823.4, 277.6), (812.8, 276.5), (806.4, 273.7), (802.6, 269.8)]
ROD = [(868, 251.2), (900, 251.3), (955, 251.9), (1000, 252.4), (1110, 252.9), (1158, 253), (1158, 262.2), (1100, 262.6), (1000, 262), (955, 260.9), (900, 260.5), (868, 260.3)]
KNOB = (1166.4, 258.2), 9.9
HOSE = [(1096, 124), (1101, 124.1), (1105.3, 124.6), (1109.6, 125.9), (1113.2, 127.9), (1117.2, 130.9), (1120.4, 134.4), (1123.4, 138.8), (1125.7, 143.7), (1127.2, 149), (1127.9, 154.8), (1128, 164), (1127.2, 171), (1126.2, 177.1),
        (1124.3, 190.3), (1123.2, 203.4), (1123.1, 209.4), (1123.7, 215.3), (1125, 221.3), (1127.1, 227.1), (1129.4, 233.2), (1132.4, 239.1), (1135.8, 244), (1139.6, 248.4), (1144, 252.6)]
LOOP = [(1150.3, 251.6), (1150.4, 260), (1149.9, 266), (1148.6, 271.8), (1146.6, 276.2), (1143.6, 279.6), (1139.5, 280.4), (1134.4, 278.4), (1131, 275.4), (1128.2, 271.6), (1125.8, 267.6), (1123.4, 262.6)]


def line(points, width):
    return ink(np.zeros((*SHAPE, 1), np.float32), points, width, 1., 1., .35)


def rig():
    """The stove, and the shade under it: what goes out."""
    knob = [(KNOB[0][0] + KNOB[1] * np.cos(t), KNOB[0][1] + KNOB[1] * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 40, endpoint=False)]
    parts = [area(SHAPE, points, .35) for points in (BODY, *BANDS, BOTTLE, RING, ROD, knob)]
    whole = np.maximum.reduce(parts)
    for opening in OPENINGS:
        whole = np.minimum(whole, 1 - area(SHAPE, opening, .35))
    whole = np.maximum.reduce([whole, line(HOSE, 7.6), line(LOOP, 8.2)])
    # Half a pixel inside its ink: none of the door it was painted against goes out with it.
    whole = np.clip(whole * 2.2 - 1.2, 0, 1)
    base = area(SHAPE, [(946, 462), (1122, 436), (1125, 452), (1106, 487), (952, 481)], 1)
    shade = np.clip(shifted(base, 3, 3, 4) * .62, 0, 1) * (1 - whole)
    alpha = whole + shade
    paint = (ROOM * whole + np.float32((16, 22, 32)) * shade) / np.maximum(alpha, 1e-3)
    left, top, right, bottom = BOX
    save(ASSETS / "epic-kitchen-rig.webp", paint[top:bottom, left:right], 88, alpha[top:bottom, left:right])


def porch():
    left, top, right, bottom = DOORWAY
    wide, high = right - left, bottom - top
    lab = cv2.cvtColor(LANE[:high, 598:598 + wide] / 255, cv2.COLOR_BGR2LAB)
    lab = (lab - (45, 14, 30)) * np.float32((.84, .8, .8)) + (61, 5, 13)
    view = cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_LAB2BGR).clip(0, 1) * 255
    # The sill is the foot of the door itself, trodden and in the shade; the jamb shades the edge of the view.
    empty = read(ASSETS / "epic-kitchen-empty.webp")
    sill = quad(empty * (.5, .52, .58), [(968, 404), (1136, 413), (1136, 427), (968, 418)], [(0, 419), (wide, 437), (wide, 450), (0, 432)], (wide, high))
    view = over(view, sill, area((high, wide), [(-2, 419), (wide + 2, 437), (wide + 2, high + 2), (-2, high + 2)], .5))
    view = ink(view, [(0, 418.4), (wide, 436.4)], 1.6, (14, 18, 24), .8)
    view = over(view, (22, 24, 28), area((high, wide), [(wide - 6, -2), (wide + 2, -2), (wide + 2, high + 2), (wide - 6, high + 2)], 1.6) * .8)
    save(ASSETS / "epic-kitchen-porch.webp", view, 82)


if __name__ == "__main__":
    rig()
    porch()
