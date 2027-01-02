#!/usr/bin/env python3
"""The man at the wicket on the third night, taken out of his painting and cut into what moves.

    python tools/wicket-man.py [--look <dir>]

`src/assets/epic-neighbour.webp` is the garden seen from the window, and he is a hundred pixels tall in it. His jacket
was painted on a piece of that garden 3.2 times as large, `art/raw/epic_neighbour_wicket.png`: he is cut from there,
twice as fine as the plate, and laid back on it. The plate itself is never touched: the study by day, the notebook and
the walk show it too. The bake

- cuts him along his ink into legs, jacket, head, arms and hands, each carried on a little under what lies over it, and
  gives his bonnet the brick red that tools/neighbour-wicket-patch.mjs gave it on the plate;
- turns his head by its own depth: what stands out of it, the nose first, slides further than what lies back. He looks
  down at the latch, over his shoulder, and his lids and his eyes go with it;
- hangs the arm he has on another of his paintings (`garden_neighbour_gestures.png`) from his rolled sleeve, for the
  hand he rests on the gate, in the light of this one;
- grows the garden back behind him, and takes off the plate what stirs in it.

`src/assets/wicket-man.webp` holds the pieces, and `src/render/wicket-man.json` says where each is in it and where it
was on the plate, in the plate's own pixels. `--look` also writes sheets to check by eye.
"""
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import Sheet, bled, look, published, regrown, run_in, smooth  # noqa: E402
from retouch import ASSETS, RAW, ROOT, area, ink, keyed, over, read, resized  # noqa: E402

LAYOUT = ROOT / "src/render/wicket-man.json"

# The large piece is 480 x 320 pixels of the plate, from this corner of it. Outlines below are pixels of the large piece.
CORNER, TIMES = (440, 215), 3.2
FINE = 2
H, W = 1024, 1536

HAT = [(832.2, 181), (830.8, 177), (831, 171), (833.5, 165), (837.5, 158), (842.5, 151.5), (849, 147.6), (853, 143.6), (858, 139.2), (864, 134.8), (870, 130.8), (875.5, 126.8), (881, 124), (886.5, 123.2),
       (891.5, 124.6), (896, 126.8), (901, 129.2), (905.8, 132.6), (909.8, 137.6), (912.4, 142.6), (914.8, 147.2), (918, 152.3), (920.6, 158), (922, 164), (922.6, 170), (923.6, 176), (924, 180), (922.8, 185.5),
       (921.8, 190), (920.3, 196), (918.3, 201.2), (914.8, 206), (910.4, 209)]
FACE = [(906.6, 212), (903.4, 215.6), (900.6, 219.2), (897, 223.2), (893.2, 226.8), (890, 231), (887.4, 235.2), (883.6, 240), (879, 243.6), (873.8, 246.5), (868, 249), (862, 249.3), (856.6, 247.6),
        (851.6, 244.4), (847.4, 240), (844, 235), (841, 229), (838.6, 222), (837.2, 214), (836.4, 206), (836, 200), (835, 197.3), (831, 199), (824.5, 200), (823.4, 195), (824.6, 189.6), (828, 186), (832, 185)]
HAND = [(908.4, 303), (908.6, 297), (907.2, 290.5), (905, 285), (903.8, 279.5), (904.8, 274), (906.2, 268), (906.8, 262), (906.2, 257), (907, 254), (909.4, 252.6), (912, 253.4), (914, 256.2), (915, 260),
        (915.6, 266), (915.8, 271), (916.4, 273.6), (918, 272), (920, 268.4), (923, 264), (926, 259.4), (928, 254.6), (930.4, 249.6), (933.2, 244.6), (935.8, 239.6), (937.8, 235.4), (940, 232.8), (942.8, 232),
        (945.4, 233), (946.6, 235.8), (945.6, 239.4), (943.6, 243.6), (941, 248), (938.6, 252.4), (936.6, 257.4), (935.4, 262.2), (937.6, 259.6), (940.6, 254.6), (943.6, 249.6), (946.6, 244.6), (950, 240),
        (952.6, 236), (955, 234), (957.8, 234), (960, 236.2), (960, 239.6), (958, 243.4), (955, 248), (952.4, 252.4), (950, 257), (947.4, 261.6), (945, 266.4), (947.4, 263.6), (950.4, 259), (953.4, 254),
        (956.4, 249.6), (959.6, 245.6), (962.4, 243.6), (965.2, 244), (966.6, 246.8), (966, 250.4), (963.6, 254.4), (960.6, 258.4), (958, 262.4), (955, 266.4), (952.6, 270.4), (950.8, 274.6), (952, 275.6),
        (954.6, 272), (957.6, 268.6), (960.6, 265), (963.6, 261.6), (966.4, 260), (969, 261.6), (969.6, 264.6), (968, 268), (965.4, 271), (962.4, 274.4), (959.4, 278), (956.4, 281.4), (954, 284.6), (952, 288.4),
        (950.4, 292.4), (948.4, 297.4), (946, 301.4), (942.4, 306), (938.4, 309), (934.4, 311), (932, 312.4)]
FOREARM = [(932, 312.4), (930.4, 315.4), (928.4, 320), (926, 324.4), (923.4, 329.4), (921, 335), (918.4, 340.4), (916, 345.4), (914, 350.4), (912, 355.4), (909.6, 360.4), (905, 368), (899, 374), (891, 377),
           (884, 374), (879, 367), (876.4, 359), (875.8, 350), (877, 341), (881, 332.4), (888, 327), (892, 323.2), (897.5, 318.8), (901.5, 313), (904.8, 307), (908.4, 303)]
# The same arm carried on into its sleeve, hand and all.
RAISED_ARM = [*HAND, *FOREARM[1:11], (908.6, 366), (900, 376), (890, 382), (880, 379), (872.6, 370), (870, 358), (871, 344), (876, 333), (884, 327.4), *FOREARM[20:]]
CUFF = [(889, 328.4), (889.8, 326), (888, 324.2), (884, 324), (879, 325.6), (871.5, 331), (864.4, 340), (859.8, 351), (858, 362), (860, 373), (865, 381), (872.5, 387.6), (880.6, 389.9), (887, 389), (893, 385.2),
        (899, 381), (904.2, 376.8), (908.2, 371.6), (910.4, 366), (911.4, 360.6), (910.6, 357.4), (908.6, 361.4), (906.6, 367), (902.4, 372.6), (896.4, 376.2), (889.6, 376.8), (883.6, 373.6), (879, 367),
        (876.4, 359), (875.8, 350), (877, 341), (881, 332.6), (885.4, 329)]
BACK = [(821, 191.6), (818.4, 190.8), (814, 193), (809.2, 196.6), (802.4, 205), (800, 206), (793, 208.4), (784.6, 211.4), (772, 216.4), (762, 220.6), (750.2, 227), (738.4, 235), (729.8, 242.8), (721, 253.6),
        (713, 264.4), (706.6, 275.4), (701, 284), (696.6, 293.4), (691, 304), (685.4, 313.2), (680.4, 320.6), (679, 329), (676.8, 338.8), (674.6, 343.2), (668.6, 349.4), (665.8, 354.8), (664.6, 364.6),
        (658.2, 373.4), (652.6, 381.4), (649.2, 389.4)]
HEM = [(646, 396.3), (648.4, 401.4), (654.2, 408.6), (662.8, 418), (671.4, 426), (683, 433.8), (696, 441.8), (707.4, 447.4), (718.8, 453), (730.4, 456.8), (742, 458.8), (757.7, 461.4), (773.4, 462), (781, 461),
       (785, 458.4)]
FRONT = [(806, 435.4), (808.7, 423.6), (810.9, 416.6), (813, 409.3), (815.9, 400.9), (818.7, 390.9), (821.6, 383.7), (825.2, 377), (828.9, 368), (833.8, 359.4)]
SLEEVE = [(837, 361), (841.4, 367), (847.2, 370.1), (849.9, 375.6), (854.4, 380), (860.3, 381.4), (867.2, 386), (870.5, 385), (874, 372), (877, 352), (878.5, 336), (880.5, 327), (881, 323.6),
          (880.9, 319.3), (880, 314.6), (877, 310.8), (872, 308.8), (870.4, 303.6), (869, 298.2), (869.2, 292), (867.6, 286.6), (865.3, 281.3), (865, 273.6), (863.7, 269), (860.2, 262), (864.4, 257.6),
          (864.8, 252), (862, 248), (859, 240), (856, 228), (854, 214), (852, 200), (847, 190), (838, 188), (830, 196)]
LEFT_LEG = [(649, 404.9), (642.6, 413.6), (640.4, 419.6), (637.2, 424.8), (635.4, 433.4), (634, 446.3), (634, 459.4), (635.4, 468), (638, 476.6), (641.6, 483.4), (641, 489), (640.4, 496.3), (642.4, 503.8),
            (646, 510.8), (646.7, 516.3), (645, 523), (641.6, 532), (640.6, 540.6), (640.6, 552), (639.4, 560), (636.4, 565.2), (635.6, 570.6), (636.7, 579), (637.6, 583), (631.4, 588.4), (628.9, 594),
            (629.3, 602.6), (625.5, 612), (621.3, 620.3), (617, 628.6), (614.7, 639), (613, 649), (611.3, 660.2), (606, 666), (603.8, 672), (601.6, 685.9), (604.9, 692.3), (608.3, 695.4), (608.8, 699),
            (607.2, 707.2), (604.7, 715.4), (603, 722), (598, 729.4), (595, 740.5), (593, 750.5), (592, 759), (599, 761.8), (610.7, 763.7), (616, 764.7), (626, 761), (633, 758.4)]
RIGHT_LEG = [(631.7, 764), (629.6, 770.7), (630, 779.6), (635.5, 783.4), (647.1, 787.7), (658.8, 789.7), (660.4, 784.6), (667, 786.9), (675.3, 791.9), (687, 797.7), (700.7, 799.7), (714, 799.4), (727.5, 797.7),
             (739.8, 794.2), (744.3, 788.4), (743.4, 780.4), (739.2, 771.7), (731, 767.1), (719.2, 765.4), (711.2, 763), (704.8, 757.4), (699.8, 751.5), (696.4, 747.4), (691.7, 743.4), (690, 737), (690, 732),
             (689.6, 730), (696.2, 726.6), (705.6, 719.8), (713.3, 711.2), (715.8, 702.6), (717.5, 692.6), (721.6, 681.2), (728.2, 669.5), (734.9, 659.5), (743.2, 646.2), (750.8, 632.7), (755, 620.9),
             (755.8, 611.5), (753.3, 602), (751.3, 590.5), (748.9, 574.9), (747.3, 560.6), (749.4, 547.9), (751.6, 533.6), (753.7, 523.6), (757.3, 510.9), (760.9, 496.6), (764.4, 483.7), (768, 473.7),
             (770.9, 463.7), (771.6, 460.6)]
LEANING_ARM = [(727, 392), (729, 394.6), (732.7, 399), (736.7, 407), (741, 414.7), (746, 422), (752.4, 429.9), (759.8, 437.1), (767, 444.3), (775.6, 451.4), (784.2, 459.3), (792.8, 466.6), (801.6, 470.9),
               (805, 474.3), (810.3, 477.7), (818, 478), (822.6, 473), (829, 470), (837.5, 470), (842.9, 472.2), (847, 477), (851.2, 482.6), (854.8, 487), (858.6, 491.7), (862.8, 488.6), (864, 486), (865, 487.3),
               (869, 490.2), (872.8, 488), (874, 486), (877, 486), (879, 481), (879.4, 476.4), (882.4, 477.2), (884.5, 472.2), (883.7, 466), (880.8, 458.4), (876.3, 452.6), (868.3, 447.5), (859.5, 441),
               (852, 437.2), (846, 438.8), (836, 441.6), (826, 445.2), (817.6, 447.2), (814, 446), (811.4, 442.8), (807.1, 437.1), (800.6, 429.6), (795, 422), (789.6, 414.6), (785.6, 407), (781, 397.4),
               (777, 387.6), (774, 381), (768.6, 372.6), (759, 369.4), (748, 371.6), (736, 377.4), (726.6, 383)]
HAND_ON_POST = [(806, 428), (892, 428), (892, 500), (806, 500)]
RIGHT_CUFF = [(712, 366), (718, 357), (730, 350), (742, 346), (754, 345), (764, 348), (771.5, 354), (773.6, 360), (774.5, 368), (776, 374), (774.6, 380), (771, 378), (767, 373), (761, 371), (752, 371.4),
              (742, 375), (733, 380), (726.6, 383.6), (727.6, 390), (731, 394.6), (727, 395), (721, 391), (718.4, 383), (716, 374)]
LEGS = [*LEFT_LEG, *RIGHT_LEG, (771.6, 440), (700, 425), (660, 398)]
JACKET = [*BACK, *HEM, *FRONT, *SLEEVE]
# Where his wrists turn, and which way his forearms go from there.
RAISED_WRIST, RAISED_AXIS = (919, 303), (-.43, .9)
LEANING_WRIST, LEANING_AXIS = (812, 460), (-.625, -.78)

# The lower edge of his bonnet, where his brow is in its shade.
BRIM = [(831, 178), (836, 177), (840, 174.5), (848, 173.2), (859, 172.2), (870.6, 171.4), (881, 173.2), (892, 178.2), (901, 184), (908.6, 190.6), (911.4, 197), (909.4, 203), (906.6, 209)]
# Each of his eyes: what shows of it between the lids, the middle and the half width of the iris, and where the lashes lie when it is shut.
EYES = [([(865.6, 188.4), (867.6, 186.2), (870.6, 185), (873.6, 185.6), (876, 187.6), (876.9, 190.6), (874, 192.8), (870.2, 192.6), (867.2, 191)], (871, 188.5), 2.9,
         [(865.2, 189.2), (868.2, 192), (871.6, 193.2), (875, 192.6), (877.2, 190.8)]),
        ([(892.2, 201.8), (893.6, 200), (896, 199.2), (899, 199.8), (900.6, 202.4), (899.2, 205.2), (895.8, 205), (893.4, 203.6)], (895.7, 201.6), 2.4,
         [(892, 202.2), (894, 204.4), (897, 205.6), (899.6, 205), (901, 203)])]
BROWS = [((876, 181), 11, 6.5), ((899, 196), 8, 5.5)]

# The middle of his skull in its bonnet, how far it leans to his left, and how far it goes to the back of it, to the far temple, up, and towards us.
SKULL, LEAN, SIZE = (877.5, 187), np.radians(11.4), (60, 49, 65, 46)
# What stands out of it: where, how wide and how far.
RELIEF = [((882, 209), 9, 13), ((868, 243), 13, 5), ((884, 165), 24, 3)]

# His right arm hanging, on the sheet of his gestures: rolled sleeve, and forearm with its hand.
HANGING = RAW / "garden_neighbour_gestures.png"
HANGING_CUFF = [(1127, 478), (1130, 467), (1136, 457), (1144, 453), (1156, 452.5), (1167, 457), (1176, 466), (1180, 476), (1180, 486), (1176, 496), (1170, 501.5), (1163, 501), (1167, 494), (1164, 484),
                (1155, 477), (1146, 474), (1138, 476), (1133, 482), (1132, 488), (1128, 484)]
HANGING_ARM = [(1146, 473), (1156, 476), (1165, 484), (1168, 493), (1164, 502), (1156, 512), (1151, 522), (1147, 532), (1145, 540), (1149, 550), (1152, 560), (1149, 568), (1149, 579), (1146, 585), (1139, 584),
               (1137, 576), (1137, 566), (1133, 572), (1131, 586), (1131, 594), (1125, 597), (1115, 594), (1106, 584), (1103, 570), (1105, 556), (1112, 545), (1117, 535), (1119, 522), (1124, 508), (1128, 492),
               (1132, 480), (1139, 474)]

# What stirs in the garden behind him, in pixels of the plate. Three of them roam the field beyond the hedge: each has
# its outline, the fork of its legs, and how far to its right the field lies bare.
ROAMERS = {
    "brown": ([(680.2, 172.2), (682, 170.8), (684.2, 170.6), (685.6, 172), (685.2, 174.2), (683.8, 175.4), (683.6, 177.6), (684.2, 180), (685.4, 182), (685.6, 184.4), (684, 184.6), (683, 182.6), (682.2, 181.4),
               (682.2, 184), (682, 187), (682, 191.4), (681.6, 192.2), (679.6, 192.2), (679.8, 189.6), (679.6, 187.4), (678.8, 185.6), (677.8, 187), (676.6, 189.6), (675.6, 191.8), (674, 192.2), (673.4, 191.4),
               (674.8, 189), (675.6, 186.6), (675.4, 184.4), (675.2, 182), (674.4, 183.4), (673.4, 184.8), (672, 184.6), (672.4, 182.6), (673.8, 180.4), (674.8, 177.6), (676, 175), (678, 173.4)], (678.8, 185.6), 22),
    "pale": ([(746.2, 176.6), (748, 175.6), (749.8, 176.6), (750.2, 178.4), (749.6, 180.4), (748.4, 182), (747, 182.6), (747.6, 184.6), (748.6, 187), (749.8, 189.8), (749.2, 191.2), (747.8, 190.8), (746.8, 188.4),
              (745.6, 186.4), (745.4, 188.4), (744.8, 190.6), (745.4, 193.4), (746, 196.6), (746.6, 199.2), (745.6, 199.8), (744, 199.4), (743.6, 196.6), (742.8, 193.4), (742, 191.6), (741.2, 193.4), (740, 196),
              (738.6, 198.6), (737.2, 199.8), (736, 199.2), (737, 197), (738.4, 194), (739.4, 191), (739.2, 188.8), (738.4, 187.6), (737.4, 189.6), (736.8, 191), (736, 190.4), (736.4, 187.6), (737.6, 185),
              (738.8, 182.6), (740.4, 179.8), (742.4, 177.8), (744.6, 177.2)], (742, 191.6), 26),
    "dark": ([(809, 173), (810.6, 172.6), (812.4, 173.2), (813, 175), (814, 176.6), (814.8, 179), (815, 182), (814.6, 183.4), (813.8, 182.6), (813.4, 180.4), (812.8, 180.8), (812.6, 183), (812.6, 186), (812.8, 188),
              (811, 188.2), (810.8, 185.6), (810.4, 182.8), (809.6, 184.6), (808.8, 186.4), (808, 188), (806.4, 188), (807.2, 186), (808, 183.4), (808, 181), (807.2, 179.8), (806.8, 181.8), (805.8, 182), (806, 179.4),
              (806.8, 177), (808.2, 175.6), (809, 174.6)], (810.5, 182.8), 17),
}
# The washing on its line. The towel is carried on under the sheet that hangs over it.
WASHING = {
    "towel": [(858, 199.8), (862, 200.2), (866, 202.2), (870, 203.6), (877, 205.4), (877, 237.6), (870.5, 237.4), (868.8, 238), (866, 236.8), (864, 235.8), (863.6, 232.4), (860.8, 232.6), (860, 235.2), (857.4, 233.8),
              (855.8, 232.8), (856.2, 225), (857, 215), (857.6, 206)],
    "sheet": [(872, 204.2), (874.6, 205.4), (878, 206), (884, 207.6), (890, 208.8), (896, 209.8), (903, 210.6), (907.4, 211.4), (907.2, 220), (907.4, 235), (907.8, 250), (908.4, 262), (908, 266), (905, 265.4),
              (902, 264.6), (897, 264.9), (890, 264.8), (886, 263.2), (882, 261.4), (878, 259.6), (874, 258.8), (870.2, 258.6), (870.8, 250), (871.6, 238), (872.4, 222), (872.8, 212)],
    "blue_shirt": [(911.4, 212.6), (914, 213), (920, 213.4), (926, 213.6), (929.4, 213.8), (929.8, 220), (930.4, 226), (929.6, 228.4), (928.2, 227.6), (927.8, 224), (928, 232), (928.6, 240), (929.2, 245.6),
                   (924, 245.6), (923.4, 243.4), (920.8, 245.8), (918.8, 244.6), (916.8, 243), (916.2, 246), (911.4, 245), (912, 236), (912.6, 226), (912, 222.6), (911, 228), (909.2, 227), (910, 219)],
    "pink_shirt": [(933, 213.4), (938, 214), (944, 214), (950, 213.6), (951, 216), (952, 222), (953, 226), (951.6, 228.4), (950.4, 226), (950.2, 235), (950.6, 245), (951.4, 252), (947.6, 253.6), (946.8, 250),
                   (945.6, 247.4), (945, 252.6), (939.4, 252.6), (938.4, 249.4), (938, 253), (933.4, 252.2), (934, 240), (934.6, 228), (933.4, 229.6), (931.2, 228), (931.8, 220)],
    "white_shirt": [(954.8, 213), (956.6, 212.4), (958.6, 213.8), (961, 214.9), (964.6, 215), (967.4, 213.2), (969.8, 211.4), (971.4, 210.8), (972.4, 215), (974, 223), (972.2, 224), (971.4, 221), (971.8, 229),
                    (973, 237), (971, 239.2), (969.4, 236.6), (968.8, 233.4), (967, 235.6), (963, 236.6), (960.4, 235.2), (959.8, 237.6), (959.2, 240.4), (956, 239), (956.2, 231), (956.8, 223), (955.6, 221.6),
                    (955, 227), (953.4, 225.6), (954.2, 218)],
}
HEDGE = [(932, 186, 990, 206), (976, 210, 992, 233), (912, 247, 932, 262)]
# The bough of the apple tree that stands out on the sky, and where it leaves the tree.
BOUGH = [(489, 121), (496, 112), (503, 104), (506, 97), (510, 86), (520, 82), (532, 78), (540, 80), (552, 77), (560, 80), (563, 90), (571, 94), (570, 103), (560, 108), (554, 112), (545, 110), (540, 120), (531, 122),
         (522, 115), (512, 113.5), (500, 122)]
BOUGH_ROOT = (488, 122)
# Sprays of leaves lower in the same tree, over others as thick, each with the twig it holds by.
SPRAYS = {
    "spray_1": ([(508, 158), (515, 151), (526, 155), (538, 159), (541, 176), (533, 185), (519, 187), (509, 181)], (503, 163)),
    "spray_2": ([(534, 188), (541, 181), (552, 183), (558, 196), (561, 208), (552, 215), (544, 207), (537, 200)], (531, 183)),
    "spray_3": ([(551, 168), (560, 161), (575, 161), (593, 162), (590, 173), (584, 182), (572, 184), (560, 185), (553, 179)], (545, 181)),
    "spray_4": ([(573, 192), (580, 185), (592, 180), (601, 184), (600, 197), (593, 205), (584, 209), (574, 206), (569, 199)], (588, 178)),
    "spray_5": ([(555, 213), (565, 208), (580, 209), (589, 218), (587, 231), (578, 240), (566, 238), (557, 229)], (553, 207)),
    "spray_6": ([(573, 240), (580, 233), (591, 234), (594, 246), (589, 257), (580, 254), (574, 249)], (583, 228)),
}
STREET_LAMP = (1056, 148)
MIST, MIST_CORNER = (170, 30), (680, 162)
MOUTH = (713, 287)


# ---------------------------------------------------------------- cutting

def inside(points, inset=1.2, soft=1.2, fine=3, shape=(H, W)):
    """The inside of an outline, its edge drawn in by `inset`: the outlines follow the outside of the ink, and the garden is beyond."""
    points = np.array(points, np.float32)
    left, top = np.floor(points.min(0) - 6).astype(int)
    right, bottom = np.ceil(points.max(0) + 6).astype(int)
    drawn = np.zeros(((bottom - top) * fine, (right - left) * fine), np.uint8)
    cv2.fillPoly(drawn, [np.round((points - (left, top)) * fine * 16).astype(np.int32)], 255, cv2.LINE_8, shift=4)
    deep = (cv2.distanceTransform(drawn, cv2.DIST_L2, 5) - cv2.distanceTransform(255 - drawn, cv2.DIST_L2, 5)) / fine
    cover = np.zeros(shape, np.float32)
    cover[top:bottom, left:right] = cv2.resize(np.clip((deep - inset) / soft + .5, 0, 1).astype(np.float32), (right - left, bottom - top), interpolation=cv2.INTER_AREA)
    return cover[..., None]


def along(point, axis):
    """How far each pixel is from a point, along an axis."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    return ((xx - point[0]) * axis[0] + (yy - point[1]) * axis[1])[..., None]


def showing(cover, *over_it):
    """Where the paint of a piece is its own: to the last of its ink, but not by what lies over it, whose ink is there too."""
    own = (cover > .02).astype(np.float32)
    for other in over_it:
        own = own * (1 - cv2.dilate(other[..., 0], np.ones((5, 5), np.uint8)))[..., None]
    return own


def to_lab(paint):
    return cv2.cvtColor((paint / 255).astype(np.float32), cv2.COLOR_BGR2Lab)


def from_lab(lab):
    return (cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2BGR).clip(0, 1) * 255).astype(np.float32)


def reddened(paint):
    """His bonnet is brown on the large piece. Each pixel of the knit moves from that brown to brick red as far as it is light, as on the plate."""
    lab = to_lab(paint)
    light = lab[..., :1]
    knit = inside([*HAT, *BRIM[::-1]], .2, 1.6) * (1 - smooth((light - 34) / 10))
    sure = knit[..., 0] > .98
    brick = .9 * np.array([np.cos(np.radians(27)), np.sin(np.radians(27))], np.float32)
    lab[..., 1:] += (brick - lab[sure][:, 1:].sum(0) / lab[sure][:, 0].sum()) * light
    return over(paint, from_lab(lab), knit)


def agreed(paint, plate):
    """The large piece brought to agree with the plate, where he was sharpened, and his face touched up. His tones are
    taken broadly first, from a few pixels round. Then four pixels of his together are made the one the plate has there:
    seen from afar he is the man of the plate, and closer he keeps the drawing of the large piece. His face takes only
    a part of it: at twice their size, the touches it was given show."""
    left, top = CORNER
    wide, high = round(W / TIMES), round(H / TIMES)
    him = lambda inset: resized(np.maximum.reduce([inside(shape, inset) for shape in ([*HAT, *FACE], RAISED_ARM, CUFF, JACKET, LEGS, LEANING_ARM)]), wide, high)
    apart = lambda picture, where: (plate[top:top + high, left:left + wide] - resized(picture, wide, high)) * where
    well_in, to_his_ink = him(2.5), him(0)
    broad = cv2.GaussianBlur(apart(paint, well_in), (0, 0), 2.6) / (cv2.GaussianBlur(well_in, (0, 0), 2.6)[..., None] + .02)
    paint = exact = (paint + resized(broad, W, H)).clip(0, 255)
    for _ in range(5):
        exact = (exact + resized(apart(exact, to_his_ink), W, H)).clip(0, 255)
    return over(exact, paint, .35 * inside([*BRIM, *FACE], 0, 24))


def pieces_of_him(paint):
    """Each piece with its paint, carried on a little under what lies over it, and its cover."""
    legs, jacket, head = inside(LEGS, .2), inside(JACKET, .2), inside([*HAT, *FACE], .4)
    arm, right_cuff = inside(LEANING_ARM, .3), inside(RIGHT_CUFF, .3)
    raised, cuff = inside(RAISED_ARM, -.2), inside(CUFF, .3)
    wrist, other_wrist = along(RAISED_WRIST, RAISED_AXIS), along(LEANING_WRIST, LEANING_AXIS)
    bare_arm, bare_raised = showing(arm, right_cuff), showing(raised, cuff)
    return {
        "legs": (bled(paint, showing(legs, jacket), 7), legs),
        "jacket": (bled(paint, showing(jacket, head, raised, cuff, bare_arm)), jacket),
        "arm": (bled(paint, bare_arm, 5), arm * smooth((other_wrist + 9) / 4)),
        "fist": (bled(paint, showing(arm), 4), arm * (1 - smooth((other_wrist + 1) / 12))),
        "right_cuff": (paint, right_cuff),
        "forearm": (bled(paint, bare_raised, 5), raised * smooth((wrist + 6) / 4)),
        "hand": (bled(paint, showing(raised), 3), raised * (1 - smooth((wrist - 2) / 11))),
        "cuff": (bled(paint, showing(cuff), 3), cuff),
    }


# ---------------------------------------------------------------- his head

def spot(middle, radius, soft=.5):
    turn = np.linspace(0, 2 * np.pi, 24, endpoint=False)
    return area((H, W), np.stack([middle[0] + radius * np.cos(turn), middle[1] + radius * np.sin(turn)], 1), soft)


def tone(paint, cover):
    return (paint * cover).sum((0, 1)) / cover.sum()


def gazing(paint, across, down):
    """His eyes turned aside: the iris slides under the lids, over the white that was beside it."""
    out = paint
    for opening, (x, y), wide, _ in EYES:
        shown = area((H, W), opening, .5)
        white = tone(paint, spot((x + wide * .9 + 1, y + wide * .8), 1.4)) * .9
        out = over(out, white, spot((x, y), wide + .7, .6) * shown)
        moved = np.float32([[1, 0, across * wide / 2.9], [0, 1, down * wide / 2.9]])
        out = over(out, cv2.warpAffine(paint, moved, (W, H), flags=cv2.INTER_CUBIC), cv2.warpAffine(spot((x, y), wide), moved, (W, H))[..., None] * shown)
    return out.clip(0, 255)


def lowered(paint, shut):
    """His lids, `shut` from 0 to 1: the skin from under the eye, in the shade of the brow, and the lashes along its edge."""
    out, rows = paint, np.arange(H, dtype=np.float32)[:, None, None]
    for opening, (x, _), _, lashes in EYES:
        heights = [y for _, y in opening]
        top, low = min(heights), max(heights)
        edge = top + (low - top) * shut
        shade = .76 - .14 * ((rows - top) / (low - top)).clip(0, 1)
        out = over(out, tone(paint, spot((x - .5, low + 2.6), 2.2, .8)) * shade, area((H, W), opening, .6) * np.clip((edge - rows) / 1.2 + .5, 0, 1))
        out = ink(out, [(across, min(y, edge + .3) if shut < 1 else y) for across, y in lashes], 1.1, (16, 20, 30), .85, .4)
    return out.clip(0, 255)


def hoping(paint, up):
    """His brows raised, and the skin over them with them."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    raised = sum(np.exp(-((xx - x) / wide) ** 2 / 2 - ((yy - y) / high) ** 2 / 2) for (x, y), wide, high in BROWS)
    return cv2.remap(paint, xx, yy + raised * up, cv2.INTER_CUBIC).clip(0, 255)


def turned_head(paint, cover, aside, down):
    """His head turned `aside` to his left and bent `down`, in degrees. Each point of it slides as far as it stands out:
    his nose most, the edge of the skull not at all. What turns away is pressed together there, as it is on a head."""
    across, up = np.array([np.cos(LEAN), np.sin(LEAN)], np.float32), np.array([np.sin(LEAN), -np.cos(LEAN)], np.float32)
    left, top, right, bottom = 790, 100, 960, 275
    yy, xx = np.mgrid[top:bottom, left:right].astype(np.float32)

    def on_head(x, y):
        return (x - SKULL[0]) * across[0] + (y - SKULL[1]) * across[1], -(x - SKULL[0]) * up[0] - (y - SKULL[1]) * up[1]

    def standing_out(u, v):
        back, temple, high, deep = SIZE
        skull = deep * np.sqrt(np.clip(1 - (u / np.where(u < 0, back, temple)) ** 2 - (v / high) ** 2, 0, 1))
        return skull + sum(far * np.exp(-((u - at[0]) ** 2 + (v - at[1]) ** 2) / (2 * size ** 2)) for at, size, far in ((on_head(*at), size, far) for at, size, far in RELIEF))

    u, v = on_head(xx, yy)
    from_u, from_v = u, v
    for _ in range(40):
        out = standing_out(from_u, from_v)
        from_u, from_v = (from_u + u - out * np.sin(np.radians(aside))) / 2, (from_v + v - out * np.sin(np.radians(down))) / 2
    x = (SKULL[0] + from_u * across[0] - from_v * up[0]).astype(np.float32)
    y = (SKULL[1] + from_u * across[1] - from_v * up[1]).astype(np.float32)
    head, where = np.zeros_like(paint), np.zeros_like(cover)
    head[top:bottom, left:right] = cv2.remap(paint, x, y, cv2.INTER_CUBIC).clip(0, 255)
    # Pressed together at its edge, the outline comes out in steps.
    edge = cv2.GaussianBlur(cv2.remap(cover, x, y, cv2.INTER_LINEAR), (0, 0), 1.6)
    where[top:bottom, left:right] = smooth((edge - .42) / .4)[..., None]
    return head, where


# The heads he has: how far aside and how far down, in degrees, then how far his eyes follow, his lids fall and his brows rise.
HEADS = {
    "head": (0, 0, 0, 0, 0),
    "head_blink": (0, 0, 0, 1, 0),
    "head_hope": (0, -4, 0, 0, 3),
    "head_down_1": (0, 6, 0, 0, 0),
    "head_down_2": (0, 12, 0, .5, 0),
    "head_down_3": (0, 18, 0, .85, 0),
    "head_down_4": (0, 24, 0, 1, 0),
    "head_down_5": (0, 30, 0, 1, 0),
    "head_aside_1": (10, 1, 1.4, .7, 0),
    "head_aside_2": (20, 2, 2.6, 0, 0),
    "head_aside_3": (30, 3, 2.8, 0, 1.5),
}


def heads_of_him(paint):
    cover = inside([*HAT, *FACE], .4)
    out = {}
    for name, (aside, down, gaze, shut, hope) in HEADS.items():
        face = hoping(paint, hope) if hope else paint
        face = gazing(face, gaze, gaze * .2) if gaze else face
        face = bled(lowered(face, shut) if shut else face, showing(cover), 4)
        out[name] = turned_head(face, cover, aside, down) if aside or down else (face, cover)
    return out


# ---------------------------------------------------------------- the arm he rests on the gate

# Where the elbow of that arm is on its sheet and on him, and how much larger he is here.
HANGING_ELBOW, ELBOW, LARGER = (1150, 468), (878, 360), 1.2


def relit(paint, cover, like):
    """Paint from another sheet in the light of this one: with the mean of what it should be `like`, in CIELAB, and no more spread. Ink stays ink."""
    solid = cv2.erode(cover[..., 0], cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))[..., None]
    lab, within = to_lab(paint), to_lab(bled(paint, solid, 4))
    # The magenta of its sheet is still in its rim, whose colour is that of what is just inside.
    sure = np.clip(cv2.GaussianBlur(solid, (0, 0), 1) * 1.2, 0, 1)[..., None]
    lab[..., 1:] = over(within[..., 1:], lab[..., 1:], sure)
    here = lab[cover[..., 0] > .95]
    out = (lab - here.mean(0)) * (like.std(0) / here.std(0)).clip(0, .7) + like.mean(0)
    dark = 1 - smooth((lab[..., :1] - 8) / 16)
    out[..., 1:] = over(out[..., 1:], 3, dark)
    out[..., 0] = np.maximum(out[..., 0], 4)
    return from_lab(out)


def hanging_arm(large):
    """The other drawing of an arm: his right one on his sheet of gestures, so it is turned over for his left. It is lit
    as the arm beside it is, and its cuff as both of his, with its folds drawn as sharp."""
    sheet, held = keyed(read(HANGING))
    move = np.float32([[-LARGER, 0, ELBOW[0] + LARGER * HANGING_ELBOW[0]], [0, LARGER, ELBOW[1] - LARGER * HANGING_ELBOW[1]]])
    out = {}
    for name, outline, others, sharper in (("resting_arm", HANGING_ARM, [LEANING_ARM], 0), ("resting_cuff", HANGING_CUFF, [RIGHT_CUFF, CUFF], 1.2)):
        cover = area(sheet.shape[:2], outline) * held
        paint = bled(relit(sheet, cover, np.concatenate([to_lab(large)[inside(other, 2)[..., 0] > .95] for other in others])), cover, 3)
        paint = paint + (paint - cv2.GaussianBlur(paint, (0, 0), 2.2)) * sharper
        out[name] = (cv2.warpAffine(paint, move, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(0, 255),
                     cv2.warpAffine(cover, move, (W, H), flags=cv2.INTER_CUBIC).clip(0, 1)[..., None])
    return out


# ---------------------------------------------------------------- the garden behind him

# Grass and path of the plate that nobody stands on: left, top, right, bottom.
LAWN = [(716, 336, 748, 362), (727, 312, 745, 345), (676, 366, 694, 440)]
# The bed of plants behind his head: the row it ends at, and how far on either side of him it is seen.
BED, BED_BESIDE = 272, 38


def beside(picture, known, across):
    """The picture `across` pixels further along, in the light it has here: what lies in bands goes on behind a thing as it does next to it."""
    size, move = (picture.shape[1], picture.shape[0]), np.float32([[1, 0, -across], [0, 1, 0]])
    sure = known.astype(np.float32)
    band = lambda seen: cv2.GaussianBlur(seen, (0, 0), 9, sigmaY=1)
    light = band(picture * sure[..., None]) / (band(sure)[..., None] + 1e-4)
    return cv2.warpAffine(picture, move, size) + light - cv2.warpAffine(light, move, size)


def garden_without_him(plate):
    """The garden grown back behind him, and where: a little beyond his ink, and not under the hand that never leaves its post."""
    him = np.maximum.reduce([inside(shape, -1) for shape in ([*HAT, *FACE], RAISED_ARM, CUFF, JACKET, LEGS, LEANING_ARM)])
    him = cv2.dilate(him, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))[..., None]
    left, top = CORNER
    wide, high = round(W / TIMES), round(H / TIMES)
    there, hole = np.zeros((2, *plate.shape[:2], 1), np.float32)
    there[top:top + high, left:left + wide] = resized(him, wide, high)
    hole[top:top + high, left:left + wide] = np.clip(resized(him * (1 - inside(HAND_ON_POST, 0, 8)), wide, high) * 1.6, 0, 1)
    known = cv2.dilate((there[..., 0] > .02).astype(np.uint8), np.ones((3, 3), np.uint8)) == 0
    lawn = regrown(plate, hole, LAWN, box=(612, 244, 756, 472), known=known, tone=5, block=15, seed=3)
    yy, xx = np.mgrid[0:plate.shape[0], 0:plate.shape[1]].astype(np.float32)[..., None]
    bed = over(beside(plate, known, -BED_BESIDE), beside(plate, known, BED_BESIDE), smooth((xx - 700) / 30))
    return over(lawn, bed, 1 - smooth((yy - BED) / 8)).clip(0, 255), hole


# ---------------------------------------------------------------- what stirs in the garden

def twice(picture):
    """Twice as large, so that four of its pixels together are the painted one again: laid back where it was, a piece of
    the plate is neither softer nor crisper than what is round it."""
    h, w = picture.shape[:2]
    fine = cv2.resize(picture, (w * FINE, h * FINE), interpolation=cv2.INTER_CUBIC)
    for _ in range(6):
        fine += cv2.resize(picture - cv2.resize(fine, (w, h), interpolation=cv2.INTER_AREA), (w * FINE, h * FINE), interpolation=cv2.INTER_CUBIC)
    return fine.clip(0, 255)


def lifted(name, fine, cover, sure=None):
    """A piece of the enlarged plate, as the sheet takes it: it keeps the rim it was painted with, or its paint is
    carried on from where it is `sure`."""
    ys, xs = np.nonzero(cover[..., 0])
    left, top = (max(0, int(v.min()) // FINE * FINE - 16) for v in (xs, ys))
    window = np.s_[top:int(ys.max()) + 17, left:int(xs.max()) + 17]
    return name, fine[window] if sure is None else bled(fine[window], sure[window], 4), cover[window], left // FINE, top // FINE, FINE


def on_plate(fine, points):
    return inside(np.array(points) * FINE, -.5, 1.4, shape=fine.shape[:2])


def roamers(fine):
    """Each of those who roam the field: its two legs, then the rest of it over them."""
    yy, xx = np.mgrid[0:fine.shape[0], 0:fine.shape[1]].astype(np.float32)[..., None] / FINE
    for name, (outline, (x, y), _) in ROAMERS.items():
        cover = on_plate(fine, outline)
        below = smooth((yy - y + 2.4) / 1.2)
        yield lifted(name, fine, cover * (1 - smooth((yy - y + .4) / 1.2)))
        yield lifted(f"{name}_left", fine, cover * below * (xx < x))
        yield lifted(f"{name}_right", fine, cover * below * (xx >= x))


def bare_field(plate):
    """The field without them, and where: woods, mist and grass lie across it in bands, so each place is given what is
    beside it on the same rows, in the light it has there."""
    hole, grown = np.zeros((*plate.shape[:2], 1), np.float32), plate.copy()
    for outline, _, across in ROAMERS.values():
        here = cv2.dilate(area(plate.shape[:2], outline, 1), np.ones((5, 5), np.uint8))[..., None]
        hole = np.maximum(hole, here)
        grown = over(grown, beside(plate, here[..., 0] < .02, across), here)
    return grown, hole


def sky_and_bough(plate):
    """The bough against the sky: what is less blue there than the sky about it. Its root stays painted."""
    blue = plate[..., 0]
    sky = cv2.GaussianBlur(cv2.morphologyEx(blue, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))), (0, 0), 4)
    leafy = smooth((sky - blue - 9) / 14)[..., None]
    yy, xx = np.mgrid[0:plate.shape[0], 0:plate.shape[1]].astype(np.float32)
    far = np.hypot(xx - BOUGH_ROOT[0], yy - BOUGH_ROOT[1])[..., None]
    shape = area(plate.shape[:2], BOUGH, 1.2)
    hole = cv2.dilate(leafy[..., 0], np.ones((3, 3), np.uint8))[..., None] * shape * smooth((far - 14) / 10)
    known = cv2.dilate((leafy[..., 0] > .1).astype(np.uint8), np.ones((3, 3), np.uint8)) == 0
    known[:73] = False
    left, top, right, bottom = box = (470, 70, 600, 126)
    grown = plate.copy()
    grown[top:bottom, left:right] = run_in(plate, hole, box, known, soft=1, reaches=(2, 4, 8, 16, 32))[1]
    return grown, np.maximum(cv2.GaussianBlur(hole, (0, 0), .8)[..., None], hole).clip(0, 1), leafy * shape, smooth((far - 5) / 12)


def sprays(fine):
    """Leaves that stir over others: each spray fades out round its edge, and well before the twig that holds it."""
    yy, xx = np.mgrid[0:fine.shape[0], 0:fine.shape[1]].astype(np.float32)[..., None] / FINE
    for name, (outline, (x, y)) in SPRAYS.items():
        cover = inside(np.array(outline) * FINE, 2, 6, shape=fine.shape[:2])
        yield lifted(name, fine, cover * smooth((np.hypot(xx - x, yy - y) - 5) / 9))


def hedge_behind(plate):
    """The hedge grown behind the washing, and where: not by the line, which stays painted with its pegs and what they hold."""
    there, hole = np.zeros((2, *plate.shape[:2]), np.float32)
    rows = np.arange(plate.shape[0], dtype=np.float32)[:, None]
    for outline in WASHING.values():
        cloth = cv2.dilate(area(plate.shape[:2], outline, 1), np.ones((3, 3), np.uint8))
        there = np.maximum(there, cloth)
        hole = np.maximum(hole, cloth * smooth((rows - np.argmax(cloth > .5, 0) - 1.5) / 2))
    known = cv2.dilate((there > .02).astype(np.uint8), np.ones((3, 3), np.uint8)) == 0
    return regrown(plate, hole[..., None], HEDGE, known=known, tone=6, block=12, seed=2, margin=14), hole[..., None]


def mist(plate):
    """A bank of the mist that lies on the field: it stands on the ground, and goes up in wisps that lean with the air."""
    wide, high = MIST
    across, down = np.meshgrid(np.linspace(-1, 1, wide, dtype=np.float32), np.linspace(0, 1, high, dtype=np.float32))
    rough = lambda seed, long, tall: cv2.GaussianBlur(np.random.default_rng(seed).random((high + 40, wide + 80)).astype(np.float32), (0, 0), long, sigmaY=tall)[20:-20, 40:-40]
    even = lambda noise: (noise - noise.min()) / np.ptp(noise)
    wisps = cv2.remap(even(rough(4, 6, 60)), np.float32(np.arange(wide))[None] + 9 * down, down * (high - 1), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    top = .62 - .5 * wisps ** 1.4
    stands = smooth((down - top) / .5) * (1 - smooth((down - .68) / .3))
    cover = stands * np.clip(1 - across ** 2, 0, 1) * (.45 + .55 * even(rough(6, 5, 1)))
    return np.full((high, wide, 3), plate[174:180, 770:800].mean((0, 1)) * 1.25, np.float32), cover[..., None], *MIST_CORNER


def breathed(plate):
    """What he breathes out in the cold: a wisp of that mist, paler, that opens from his mouth."""
    wide, high = 64, 44
    far, off = np.meshgrid(np.linspace(0, 1, wide, dtype=np.float32), np.linspace(-1, 1, high, dtype=np.float32))
    uneven = cv2.GaussianBlur(np.random.default_rng(9).random((high + 40, wide + 40)).astype(np.float32), (0, 0), 5)[20:-20, 20:-20]
    uneven = (uneven - uneven.min()) / np.ptp(uneven)
    plume = np.clip(1 - (off / (.28 + .72 * far)) ** 2, 0, 1) * smooth(far / .12) * (1 - smooth((far - .35) / .65))
    return np.full((high, wide, 3), plate[170:182, 770:790].mean((0, 1)) * 2.6, np.float32).clip(0, 200), (plume * (.3 + .7 * smooth(uneven * 1.3 - .2)))[..., None], MOUTH[0], MOUTH[1] - high // FINE // 2, FINE


def lamplight(plate):
    """What the street lamp lights, in its own colours: the game lays a little more of it over the plate as the flame rises."""
    warm = smooth((plate[..., 2:] - plate[..., :1] - 18) / 60)
    yy, xx = np.mgrid[0:plate.shape[0], 0:plate.shape[1]].astype(np.float32)
    near = np.clip(1 - np.hypot((xx - STREET_LAMP[0]) / 52, (yy - STREET_LAMP[1]) / 48), 0, 1)
    return plate, warm * smooth(near * 1.6)[..., None], 0, 0


def stirring(plate):
    """What is behind each thing that stirs in the garden, then the thing."""
    fine = twice(plate)
    fitted = lambda cover: resized(cover, fine.shape[1], fine.shape[0]).clip(0, 1)
    yield "field", *bare_field(plate), 0, 0
    yield from roamers(fine)
    yield "mist", *mist(plate)
    yield "breath", *breathed(plate)
    yield "lamplight", *lamplight(plate)
    grown, hole, bough, loose = sky_and_bough(plate)
    yield "sky", grown, hole, 0, 0
    yield lifted("bough", fine, fitted(bough * loose), fitted(bough))
    yield from sprays(fine)
    yield "hedge", *hedge_behind(plate), 0, 0
    under = on_plate(fine, WASHING["sheet"])
    for name, outline in WASHING.items():
        cover = on_plate(fine, outline)
        yield lifted(name, fine, cover, showing(cover, under) if name == "towel" else None)


# ---------------------------------------------------------------- the sheet

def baked():
    plate = read(ASSETS / "epic-neighbour.webp")
    paint = agreed(reddened(read(RAW / "epic_neighbour_wicket.png")), plate)
    him = {**pieces_of_him(paint), **heads_of_him(paint), **hanging_arm(paint)}
    sheet = Sheet(512)
    grown, hole = garden_without_him(plate)
    sheet.add("garden", grown, hole, 0, 0)
    for piece in stirring(plate):
        sheet.add(*piece)
    for name, (piece, cover) in him.items():
        sheet.add(name, resized(piece, W * FINE * 5 // 16, H * FINE * 5 // 16), resized(cover, W * FINE * 5 // 16, H * FINE * 5 // 16), *CORNER, FINE)
    return sheet


if __name__ == "__main__":
    sheet = baked()
    pixels, alpha, _ = published("wicket-man", sheet, LAYOUT, folder=ASSETS)
    if "--look" in sys.argv:
        look(sys.argv[sys.argv.index("--look") + 1], "wicket-sheet", over(np.full_like(pixels, (150, 60, 150)), pixels, alpha))
