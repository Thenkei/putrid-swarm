"""The people of a lost night, cut out of the painting so that they can rush at the chair (src/render/finale-desk.ts).

The painting changes with the nights: the Mower, the mechanic and the postwoman are laid over the three people they
stand for (finale_desk_mower, _mechanic, _mail). So what is published here is mostly shapes without paint: the game
fills them with the painting of its own night, and a figure at rest is that painting to the pixel. Only what no
painting has is painted: a jaw that opens, and the room behind a hand that has moved.

The outlines were read by eye on the painting, then drawn to the darkest line within reach of them: a figure is cut
along the middle of its own ink. Every number is a pixel of the painting as the game ships it, 1280 x 853.

    python tools/finale-desk.py
"""
import json

import cv2
import numpy as np

from cutouts import MANIFEST, Sheet, compact, published, run_in, smooth
from retouch import RAW, ROOT, area, over, read, sewn

LAYOUT = ROOT / "src/render/finale-desk.json"
SHAPE = 853, 1280
RAWS = 1.2  # Pixels of the raw painting to one of the game's.

# ---------------------------------------------------------------- outlines

# The woman with the scarf: she is in front of everybody.
WOMAN_HEAD = [(700, 452), (690, 438), (686, 432), (684, 420), (683, 400), (683, 385), (688, 376), (697, 363), (710, 352), (727, 346), (735, 338), (743, 330), (750, 327), (757, 320), (765, 315), (775, 310), (787, 309), (800, 310), (811, 315), (822, 322), (835, 328), (850, 338), (863, 348), (871, 360), (877, 373), (879, 388), (879, 393), (880, 400), (900, 412), (918, 425), (922, 440), (915, 452), (905, 457), (897, 452), (894, 462), (895.5, 472), (893, 481), (887, 484), (885, 486), (887, 498), (885, 518), (881, 530), (878, 540), (870, 548), (859, 554), (848, 556), (835, 555), (822, 550), (808, 545), (799, 540), (791, 530), (782, 520), (779, 524), (774, 533), (768, 533), (758, 527), (750, 516), (743, 508), (735, 500), (728, 500), (712, 492), (706, 480), (703, 465), (700, 455)]
WOMAN_TAILS = [(704, 458), (701, 470), (692, 468), (684, 462), (676, 458), (668, 459), (660, 466), (650, 474), (640, 476), (632, 474), (626, 482), (623, 490), (628, 499), (638, 497), (637, 504), (634, 515), (632, 526), (620, 518), (614, 508), (613, 494), (615, 480), (623, 472), (625, 466), (616, 462), (604, 462), (592, 466), (585, 472), (582, 477), (586, 464), (596, 457), (610, 453), (622, 452), (632, 454), (644, 455), (655, 453), (656, 449), (648, 440), (642, 433), (628, 431), (618, 431), (610, 433), (605, 438), (600, 448), (599, 440), (603, 432), (611, 422), (622, 417), (632, 417), (640, 422), (648, 427), (657, 430), (663, 431), (668, 425), (674, 422), (680, 424), (685, 430), (692, 432), (700, 445)]
WOMAN_BODY = [(880, 440), (912, 455), (925.6, 449.6), (934, 446), (943, 444), (951.7, 442.6), (960, 444), (969, 446), (980, 442.6), (988.7, 443.5), (1001.7, 446), (1010, 450.7), (1018, 456), (1020, 462), (1028, 462.6), (1033, 466), (1040, 468), (1062, 520), (1104, 573), (1113.7, 580), (1112.6, 586.5), (1108, 595), (1097, 608), (1086.5, 616), (1084, 622), (1071, 626.7), (1060, 629), (1046, 632), (1040, 638.5), (1050, 644.5), (1059.5, 653.6), (1071.4, 651.7), (1088, 647.6), (1102.4, 648.8), (1115.5, 649.3), (1119.3, 650.7), (1115.5, 652.9), (1107, 656.4), (1099.5, 661.9), (1109.5, 664.8), (1119, 673), (1125, 686), (1132, 704), (1126, 705.7), (1115.5, 714.8), (1110.7, 720), (1107, 705), (1101, 691), (1095, 677.9), (1091.7, 670.7), (1083, 674), (1069, 679), (1054.8, 680.7), (1049, 681), (1062, 691), (1076, 694.5), (1090.5, 700.5), (1102.4, 710), (1114, 723), (1128.6, 727.9), (1142.9, 736), (1157, 748), (1156, 756), (1149, 762), (1151, 776), (1151, 812), (690, 812), (700, 775), (725, 745), (710, 720), (700, 680), (680, 660), (640, 655), (600, 665), (575, 690), (556, 708), (550, 709), (548, 703), (552, 690), (565, 673), (578, 662), (577, 653), (569, 637), (570, 620), (580, 608), (600, 600), (617, 594), (631, 589), (625, 584), (622, 575), (621, 567), (620, 559), (626, 555), (633, 550), (640, 541), (650, 529), (659, 517), (667, 507), (672, 500), (680, 492), (690, 488), (700, 487), (712, 491), (728, 499), (770, 470)]
WOMAN_HAND = [(1040, 440), (1044, 428), (1057, 415), (1060, 405), (1070, 398), (1087, 392), (1100, 392), (1108, 400), (1109, 410), (1105, 420), (1097, 428), (1090, 432), (1086, 444), (1083, 457), (1080, 468), (1080, 477), (1085, 482), (1094, 484), (1102, 479), (1109, 468), (1115, 456), (1120, 446), (1130, 437), (1147, 431), (1163, 426), (1173, 428), (1183, 436), (1197, 444), (1202, 455), (1198, 465), (1187, 471), (1172, 466.5), (1160, 466), (1150, 470), (1144, 477), (1139, 486), (1133, 496), (1130, 500), (1140, 506), (1153, 502), (1173, 499), (1190, 502), (1207, 509), (1220, 519), (1230, 530), (1230, 540), (1222, 547), (1207, 547), (1197, 543), (1187, 537), (1173, 537), (1156, 538), (1160, 546), (1169, 554), (1182, 566), (1191, 582), (1197, 600), (1200, 613), (1195, 623), (1183, 624), (1175, 617), (1170, 603), (1162, 590), (1152, 578), (1143, 573), (1130, 573), (1117, 578), (1100, 580), (1080, 577), (1067, 582), (1053, 590), (1037, 593), (1025, 597), (1015, 610), (1003, 623), (987, 629), (975, 627), (966, 621), (965, 612), (970, 603), (980, 593), (986, 580), (997, 570), (1008, 561), (1018, 549), (1026, 533), (1032, 516), (1036, 500), (1038, 485), (1040, 470), (1040, 455)]
WOMAN_REACH = [(556, 708), (575, 690), (600, 665), (640, 655), (680, 660), (700, 680), (710, 720), (725, 745), (700, 775), (715, 793), (727, 797), (747, 817), (763, 833), (768, 860), (600, 860), (560, 846), (540, 815), (530, 812), (515, 825), (505, 840), (497, 860), (455, 860), (466, 842), (474, 822), (484, 806), (497, 795), (510, 788), (500, 781), (492, 772), (497, 757), (505, 740), (517, 727), (533, 713), (550, 708)]

# The man with braces, and the Mower who stands where he stood from the second night on.
BRACES_HEAD = [(271, 267), (276, 264), (284, 255), (291, 250), (299, 239), (304, 230), (312, 222), (330, 219), (346, 220), (358, 223), (366, 227), (377, 231), (385, 235), (385, 242), (391, 250), (390, 262), (388, 270), (392, 278), (394, 288), (389, 298), (387, 312), (385, 324), (381, 338), (376, 346), (370, 349), (362, 350), (352, 347), (342, 348), (330, 342), (322, 336), (314, 328), (310, 326), (300, 322), (292, 310), (290, 302), (283, 300), (274, 290), (270, 280)]
BRACES_BODY = [(300, 300), (290, 308), (280, 310), (273, 316), (268, 325), (262, 332), (254, 341), (248, 348), (239, 358), (235, 361), (244, 370), (234, 376), (226, 380), (224, 390), (234, 390), (221, 398), (214, 408), (206, 416), (201, 427), (218, 427), (203, 439), (209, 452), (205, 466), (211, 486), (240, 500), (262, 496), (276, 505), (290, 540), (285, 546), (278, 544), (273, 570), (273, 592), (282, 614), (291, 629), (360, 640), (433, 625), (438, 592), (446, 568), (465, 546), (474, 520), (479, 503), (484, 486), (488, 466), (478, 438), (474, 431), (464, 424), (450, 421), (436, 421), (428, 406), (434, 390), (440, 370), (436, 358), (449, 361), (459, 376), (468, 353), (471, 364), (473, 366), (484, 378), (496, 392), (502, 401), (500, 410), (498, 434), (492, 447), (500, 452), (505, 444), (512, 429), (522, 431), (526, 438), (534, 445), (537, 454), (542, 463), (547, 464), (549, 458), (544, 440), (550, 438), (556, 446), (562, 454), (566, 452), (562, 439), (566, 437), (561, 424), (556, 418), (544, 414), (532, 400), (526, 392), (520, 380), (512, 364), (506, 346), (500, 330), (492, 318), (485, 310), (478, 303), (483, 292), (464, 291), (458, 283), (440, 283), (432, 275), (424, 269), (406, 265), (394, 269), (385, 290)]
BRACES_HAND = [(210, 458), (203, 467), (209, 486), (205, 493), (195, 493), (184, 497), (176, 503), (171, 511), (172, 517), (180, 520), (195, 516), (180, 526), (165, 534), (154, 542), (146, 553), (147, 560), (155, 562), (166, 558), (173, 550), (177, 551), (172, 562), (165, 573), (164, 581), (170, 586), (178, 582), (182, 573), (189, 562), (197, 552), (208, 546), (221, 538), (239, 539), (252, 535), (265, 533), (278, 530), (284, 540), (293, 545), (304, 547), (311, 541), (310, 533), (303, 526), (296, 517), (286, 516), (278, 512), (273, 503), (265, 494), (256, 488), (254, 479), (254, 468), (256, 450)]
MOWER_HEAD = [(309, 328), (299, 324), (289, 313), (285, 304), (285.6, 299.4), (279, 303), (272, 306), (265.5, 304), (262, 297), (260, 293), (261, 287), (258, 281.7), (255, 278), (257, 271.7), (261, 269.4), (262, 260.5), (263, 254), (270, 250.5), (271, 243), (273, 237), (285.5, 235), (284.5, 228), (289, 219), (301, 216), (304.4, 210), (314.4, 207.5), (324.4, 211), (332, 211), (339, 208), (346.7, 206), (353, 210.7), (356, 218), (365.5, 216), (372, 218.5), (381, 220), (385, 229), (391, 233), (396, 246), (398, 258), (390, 262), (393.3, 269), (395.5, 277.8), (394.4, 293.3), (391, 297.8), (390, 311), (387.8, 324.4), (382, 337.8), (373, 346.7), (362, 350), (356.7, 348.3), (343, 344), (330, 336), (319, 326)]
MOWER_BODY = [(300, 318), (289, 313), (283, 310.5), (268, 309.4), (254.4, 315), (246.7, 326), (239, 339.4), (222, 348), (219, 355), (214.4, 364), (214, 370.5), (219, 368), (229, 377), (216.7, 388), (216.7, 394), (222, 392), (215.5, 401.7), (206.7, 410.5), (204.4, 417), (212, 411.7), (211, 421.7), (207.8, 430.5), (209, 441.7), (211.4, 454.8), (203.8, 463), (199, 470), (199.8, 481), (203.8, 486), (215, 500), (262, 500), (280, 505), (290, 540), (285, 546), (278, 544), (273, 570), (273, 592), (282, 614), (291, 629), (360, 640), (433, 625), (438, 592), (446, 568), (465, 546), (478, 520), (483, 497), (485, 470), (490, 472), (491, 464), (482, 451), (473.3, 433), (466.7, 415.5), (457.8, 404.4), (442, 403), (436, 400), (443, 391), (441, 385), (434, 389), (451, 371), (446.7, 367.8), (437, 380), (436, 362), (451, 360), (464.4, 360), (471, 354.4), (480, 366.7), (491, 377.8), (499, 391), (495.5, 395.5), (496.7, 403), (503, 411), (507.8, 415.5), (504.4, 429), (506.7, 440), (503, 451), (503, 461), (509, 462), (513, 453), (515.5, 442), (524.4, 444.4), (536.7, 446.7), (537.8, 460), (540, 467.8), (545.5, 467.8), (549, 460), (552, 453), (555.5, 462), (562, 460), (563, 450), (563, 437.8), (559, 426.7), (549, 415.5), (536.7, 404.4), (533.3, 395.5), (530, 384.4), (524.4, 384.4), (522, 373), (517.8, 355.5), (511, 337.8), (502, 324.4), (495.5, 309), (482, 304.4), (483, 299), (477.8, 290), (463, 290), (451, 286.7), (440, 279), (429, 272), (417.8, 267.8), (409, 269), (396.7, 272), (385, 290)]
MOWER_HAND = [(208.6, 440), (211.4, 454.8), (203.8, 463), (199, 470), (199.8, 481), (203.8, 486), (201.4, 487), (187, 488), (175, 495), (172.4, 503.6), (175, 510.7), (184.8, 514.3), (172.9, 517.9), (161, 526), (150, 538), (142, 550), (140.7, 557), (146.7, 563), (156, 563), (163.3, 559.5), (163.3, 564.3), (161, 573.8), (160, 580), (164, 585), (170.5, 586), (176.5, 582), (180, 577), (181, 569), (187, 559.5), (195.5, 550), (201.4, 551.7), (211, 548.8), (220.5, 544), (227.6, 541.7), (237, 544), (246.7, 551), (256, 554.8), (259.8, 564), (265.7, 578.6), (272.9, 588), (284.8, 595), (294.3, 592.9), (299.5, 583), (299, 575), (294.3, 566.7), (287, 554.8), (282.4, 540.5), (278.8, 522.6), (287, 519), (301.4, 525), (313, 523.8), (320, 517.9), (320.5, 512), (313.3, 502), (300, 494), (287, 491.7), (272.9, 488), (278.8, 476), (278.8, 469), (272.9, 457), (277.6, 447.6), (278, 436)]

# The bearded man. The mechanic, from the fourth night on, has his pose to the pixel.
BEARD_HEAD = [(613, 184), (614, 165), (624, 143), (636, 128), (654, 122), (674, 124), (689, 132), (704, 145), (713, 160), (718, 178), (715, 195), (704, 208), (691, 216), (674, 215), (656, 210), (648, 204), (643, 206), (634, 202), (631, 193), (622, 197), (615, 191)]
BEARD_BODY = [(690, 200), (717, 186), (739, 186), (756, 195), (774, 210), (789, 226), (806, 232), (814, 245), (830, 265), (843, 273), (841, 289), (817, 286), (798, 291), (778, 295), (767, 282), (765, 310), (766, 332), (735, 345), (700, 360), (683, 390), (660, 400), (640, 404), (600, 406), (582, 400), (585, 372), (600, 362), (625, 363), (620, 345), (612, 330), (560, 320), (556, 300), (560, 289), (572, 269), (582, 259), (585, 244), (600, 221), (613, 210), (628, 206), (650, 200)]
BEARD_HAND = [(566, 300), (590, 290), (612, 298), (618, 312), (611, 322), (610, 328), (622, 338), (636, 345), (643, 355), (638, 361), (625, 363), (600, 360), (585, 360), (572, 362), (560, 378), (549, 384), (543, 380), (546, 372), (556, 362), (561, 352), (556, 352), (543, 358), (531, 364), (525, 360), (528, 352), (538, 342), (553, 336), (564, 331), (560, 326), (548, 330), (538, 328), (536, 320), (547, 310), (560, 308)]

# The young woman at the door post, and the postwoman of the last nights.
YOUNG_HEAD = [(829, 298), (835, 290), (838, 283), (840, 272), (842, 260), (848, 251), (857, 248), (855, 240), (857, 231), (866, 226), (870, 217), (880, 212), (890, 208), (902, 203), (910, 200), (920, 197), (930, 199), (940, 200.5), (950, 204), (960, 208), (970, 212), (980, 217), (986, 226), (984, 235), (993, 243), (1000, 252), (1008, 262), (1008, 270), (995, 268), (985, 272), (972, 274), (962, 282), (957, 292), (945, 296), (930, 294.5), (915, 291), (905, 289), (895, 291), (880, 296), (870, 297), (861, 303), (853, 313), (841, 318), (834, 311), (838, 303)]
YOUNG_BODY = [(910, 280), (889, 293), (871, 296), (862, 301), (856, 313), (852, 330), (855, 341), (864, 348), (872, 358), (880, 380), (884, 402), (905, 420), (925, 445), (940, 452), (1010, 456), (1023, 456), (1025, 440), (1024, 400), (1023, 380), (1030, 378), (1032.5, 370), (1033.7, 357.5), (1040, 355), (1046, 365), (1050, 372), (1056, 370), (1055, 357.5), (1051, 347.5), (1057.5, 347.5), (1066, 353.7), (1070, 357.5), (1074.5, 355), (1070, 345), (1063.7, 337.5), (1055, 334), (1045, 335), (1040, 327.5), (1036, 317.5), (1028.7, 315), (1022.5, 305), (1015, 290), (1005, 280), (992.5, 271), (975, 272.5), (955, 280)]
POST_HEAD = [(831, 283.8), (834.8, 272), (844, 264.8), (846.7, 255), (850, 248), (848.6, 236), (850, 222), (856, 210), (865.7, 198), (877.6, 188.6), (887, 183), (908.6, 183), (925, 183), (932.4, 189.8), (938, 199), (949, 201.7), (956, 206.4), (955, 214.8), (963, 213.6), (972.9, 211), (980, 219.5), (983.6, 231.4), (982.4, 242), (974, 250), (968, 262), (962, 270), (959.8, 279), (953.8, 289.8), (942, 293.8), (927.6, 293.8), (913, 291), (903.8, 286), (894, 288.6), (877.6, 289.8), (868, 288.6), (858.6, 291), (851, 290.5), (844, 286), (834.8, 287)]
POST_BODY = [(910, 278), (890, 291), (871, 291), (851, 293), (844, 305), (839.5, 321.9), (842, 333), (852, 340), (862, 348), (872, 358), (880, 380), (884, 402), (905, 420), (925, 445), (940, 452), (1010, 456), (1022, 456), (1023, 440), (1021, 412), (1025, 388), (1022, 376), (1027.6, 377.9), (1032, 377.9), (1034, 367), (1034.8, 352), (1041, 350), (1045.5, 360), (1049, 372), (1053.8, 370.7), (1055, 362), (1053, 347), (1056, 347), (1064.5, 350.5), (1071.7, 355), (1074, 351.7), (1065.7, 338.6), (1056, 336), (1047.9, 333), (1039.5, 326.7), (1037, 314.8), (1035, 302.9), (1031, 289.8), (1025, 279), (1020.5, 267), (1013, 255), (1003.8, 245.7), (984.8, 247), (975, 252), (955, 275)]

# The old woman with curls, squeezed between the man with braces and the bearded one.
CURLS_HEAD = [(440, 215), (442, 207), (447, 200), (452, 191), (459, 181), (475, 180), (480, 173), (492, 171), (503, 174), (520, 179), (526, 190), (535, 196), (534, 208), (530, 215), (527, 222), (524, 232), (516, 242), (508, 247), (498, 250), (487, 246), (478, 238), (470, 230), (462, 231), (452, 230), (445, 222)]
CURLS_BODY = [(490, 235), (527, 215), (535, 204), (545, 201), (555, 202), (570, 209), (578, 219), (588, 233), (579, 245), (580, 255), (577, 268), (566, 275), (566, 284), (556, 290), (560, 303), (540, 312), (530, 324), (505, 330), (490, 310), (483, 292), (464, 289), (458, 282), (440, 282), (432, 274), (424, 264), (425, 252), (431, 243), (443, 237), (456, 231)]

# The knee of the man with braces: it stays where it is, in front of his own arm.
KNEE = [(440, 412), (486, 412), (494, 470), (500, 560), (440, 560)]

# Those behind, in the night.
NEAR_FENCE = [(444, 190), (444, 173), (451, 166), (451, 145), (452, 139), (457, 133), (464, 130.6), (473, 131), (480, 136), (484, 143), (486, 148), (489, 149), (491, 139), (496, 129), (504, 124), (512, 122.4), (522, 125), (529, 130), (534, 136), (536, 142), (539, 147), (539, 154), (537, 160), (542, 164), (551, 163), (548, 151), (545, 135), (541, 125), (536, 122), (534, 125), (530, 128), (527.6, 122), (527, 117), (526.4, 110), (530, 105), (534, 100), (539, 96), (545, 94.4), (550, 96.6), (556, 97.4), (560, 102), (561.6, 108), (565, 113), (566, 121), (563.6, 124), (561, 122), (558, 117), (555, 119), (552, 123), (554, 131), (558, 138), (565, 146), (566, 160), (566, 205), (540, 205), (500, 190), (470, 190)]
DARK_BROWS = [(561, 154), (561.6, 150), (566, 148), (567, 141), (569, 134), (576, 128), (585, 123), (594, 124), (603, 129), (609, 137), (611, 139), (619, 125), (623, 121), (619, 115), (620, 110), (625, 108), (625, 102), (627, 94), (630, 92), (632, 95), (631, 103), (636, 104), (638, 98), (642, 94.4), (647, 95), (647, 99), (643, 102), (640, 109), (641, 115), (648, 113.4), (653, 116), (652, 120), (644, 121), (638, 120), (631, 123), (625, 135), (620, 151), (617, 163), (614, 171), (616, 210), (600, 222), (590, 235), (580, 220), (572, 206), (563, 200), (562, 164)]
CAPPED = [(767, 168), (766.7, 161.7), (771.7, 152.5), (783, 146.7), (798, 143), (808, 145), (818, 151.7), (825, 160), (826, 168), (824, 175), (821, 176.7), (821.7, 185), (820, 191.7), (815, 198), (811, 202.5), (816.7, 205), (831.7, 213), (838, 215), (846.7, 216.7), (855, 218), (861, 225), (861.7, 231), (856.7, 230), (853, 225), (846.7, 225), (845, 231), (845, 237.5), (841.7, 239), (845, 250), (840, 270), (815, 250), (806, 232), (789, 226), (780, 214), (776, 201.7), (773, 193), (768, 188), (766.7, 181.7), (767.5, 176.7)]
APRON = [(893, 123), (900, 118), (902, 110), (904, 103), (912, 95), (924, 91), (934, 89), (944, 94), (954, 98), (962, 105), (963, 112), (958, 118), (958, 128), (952, 136), (952, 144), (955, 152), (951, 158), (960, 161), (970, 170), (968, 188), (963, 205), (960, 212), (945, 206), (920, 201), (900, 207), (880, 215), (868, 224), (857, 219), (840, 214), (833, 205), (820, 203), (822, 192), (835, 181), (844, 172), (852, 163), (860, 153), (872, 146), (880, 143), (875, 136), (873, 122), (871, 110), (866, 107), (861, 103), (854, 103), (853, 99.6), (860, 99), (866, 100), (864, 90), (863, 85), (866, 82.4), (869, 85), (871, 93), (874, 93), (876, 86), (879, 83.6), (882.4, 85), (882, 89), (879, 93), (879, 100), (885, 99.6), (889.6, 102), (889.6, 107), (887, 106), (882, 107), (881, 112), (883, 120), (888, 132), (893, 143), (896, 138), (892, 130)]
LONG_ARM = [(963, 210), (962, 198), (966, 188), (968, 178), (976, 171), (982, 166), (984.4, 154), (984, 144), (982, 132), (986, 125), (994, 121), (1001, 125), (1000, 130), (997, 136), (1000, 139), (1003, 136), (1005, 126), (1010, 117), (1018, 110), (1026, 111), (1029, 115), (1027, 119), (1018, 123), (1017, 132), (1021, 132), (1026, 126), (1034, 121.6), (1043, 121.6), (1048, 128), (1046, 133), (1038, 134.4), (1032, 137), (1030, 141), (1038, 141), (1048, 143), (1054, 150), (1057, 157), (1054, 161), (1048, 159), (1042, 153), (1034, 153), (1030, 155), (1025, 162), (1016, 167), (1008, 168), (1002, 174), (996, 180), (992, 190), (989, 200), (989, 210), (987, 222), (984, 232), (972, 224)]

GLASS = [(13, 303), (20, 302), (45, 302), (70, 304), (90, 308), (105, 313), (114, 318), (119, 325), (119, 345), (118, 365), (117, 385), (115, 400), (112, 410), (105, 415), (85, 418), (60, 420), (35, 420), (12, 418), (5, 412), (5, 400), (6, 380), (8, 350), (10, 325)]
BLANKETS = [(1180, 386), (1280, 360), (1280, 506), (1180, 506)]
LAMP = [(268, 96), (280, 92), (300, 92), (312, 98), (312, 130), (310, 150), (304, 162), (292, 170), (279, 170), (268, 162), (262, 150), (263, 120)]

# Where a mouth is: the middle of the upper teeth's edge, which way the chin drops, how far apart the teeth are; from
# there across the face, the middle and half the width of the mouth, then of the jaw. Last, how far up the cheeks give.
MOUTHS = {
    "woman": ((838, 485), (.33, .944), 29, (-4, 23), (-8, 54), 24),
    "braces": ((354, 302), (.335, .942), 20.5, (0, 13), (-7, 36), 15),
    "mower": ((352, 302), (.335, .942), 19.5, (0, 13), (-7, 36), 15),
    "beard": ((683, 171.5), (.326, .945), 15, (0, 10), (-6, 37), 11),
    "mechanic": ((683, 171.5), (.326, .945), 15, (0, 10), (-6, 37), 11),
    "young": ((936, 262), (.355, .935), 15.5, (0, 10), (-7, 27), 11),
    "mail": ((936, 262), (.355, .935), 15.5, (0, 10), (-7, 27), 11),
    "curls": ((488, 222), (.46, .888), 14, (0, 10), (-1, 21), 9),
}


# ---------------------------------------------------------------- a cut along the ink

def laid_over(*layers):
    """The raw painting with the layers of a night over it."""
    picture = read(RAW / "plate_finale_desk_base.png")
    for name in layers:
        layer = cv2.imread(str(RAW / f"{name}.png"), cv2.IMREAD_UNCHANGED).astype(np.float32)
        picture = over(picture, layer[..., :3], layer[..., 3:] / 255)
    return picture


def inked(picture, points, reach=4., step=.5, fine=.25):
    """The closed outline `points` taken to the darkest line within `reach` pixels of it, and smooth along the way."""
    light = cv2.GaussianBlur(picture @ np.float32([.114, .587, .299]), (0, 0), .7) / 255
    p = np.vstack([points, points[:1]]).astype(np.float64)
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    s = np.arange(0, along[-1], step)
    line = np.stack([np.interp(s, along, p[:, 0]), np.interp(s, along, p[:, 1])], 1)
    # Which way is out is asked of a rounder line: at a sharp corner it would turn on itself.
    k = np.exp(-.5 * (np.arange(-12, 13) * step / 2.2) ** 2)
    ring = np.vstack([line[-12:], line, line[:12]])
    even = np.stack([np.convolve(ring[:, i], k / k.sum(), "valid") for i in (0, 1)], 1)
    tangent = np.roll(even, -1, 0) - np.roll(even, 1, 0)
    tangent /= np.hypot(*tangent.T)[:, None] + 1e-9
    normal = np.stack([-tangent[:, 1], tangent[:, 0]], 1)
    off = np.arange(-reach, reach + fine / 2, fine)
    at = (line[:, None] + normal[:, None] * off[None, :, None]) * RAWS + (RAWS - 1) / 2
    cost = cv2.remap(light, *np.moveaxis(at.astype(np.float32), -1, 0), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    cost = np.tile(cost + .25 * (off / reach) ** 2, (2, 1))  # Twice round, so that it closes on itself.
    best, came = cost.copy(), np.zeros(cost.shape, np.int32)
    steps = np.arange(-2, 3)
    for i in range(1, len(cost)):
        before = np.pad(best[i - 1], 2, constant_values=np.inf)
        ways = np.stack([before[2 + d:2 + d + len(off)] + .06 * abs(d) for d in steps])
        pick = ways.argmin(0)
        best[i] += ways[pick, np.arange(len(off))]
        came[i] = steps[pick]
    path, j = np.zeros(len(cost), int), int(best[-1].argmin())
    for i in range(len(cost) - 1, -1, -1):
        path[i] = j
        j = int(np.clip(j + came[i][j], 0, len(off) - 1))
    half = len(line) // 2
    return line + normal * off[np.roll(path[half:half + len(line)], half)][:, None]


def figure(picture, points, reach=4., soft=.9):
    """The mask of what an outline holds, with its ink."""
    return (area(SHAPE, inked(picture, points, reach) + .4, soft) * 1.6).clip(0, 1)


def box(left, top, right, bottom, soft=0):
    return area(SHAPE, [(left, top), (right, top), (right, bottom), (left, bottom)], soft)


def strands(picture, head, zone, dark, light):
    """The hairs that stand out of a head against what is behind it, as far as they hold to it."""
    shine = np.clip((picture @ np.float32([.114, .587, .299]) - dark) / (light - dark), 0, 1) * zone[..., 0]
    _, parts = cv2.connectedComponents(((shine > .3) | (head[..., 0] > .5)).astype(np.uint8), connectivity=8)
    held = np.isin(parts, np.unique(parts[(head[..., 0] > .5) & (parts > 0)]))
    return (shine * cv2.dilate(held.astype(np.uint8), np.ones((3, 3), np.uint8)))[..., None]


def without_wall(picture, mask, zone):
    """Dark curls against a lit wall: what is as warm as the boards between them is let go."""
    warm = picture[..., 2] - picture[..., 0]
    return mask * (1 - zone * smooth((warm - 62) / 40)[..., None])


# ---------------------------------------------------------------- the room behind them

def grained(picture, hole, slant=0., band=40, blend=.5):
    """A `hole` in boards filled along their grain: what is just above it and just below it, run on into it and met
    halfway. `slant` is how many pixels to the right the grain goes for each one down."""
    h, w = hole.shape[:2]
    lean = np.float32([[1, -slant, 0], [0, 1, 0]])
    flat = cv2.warpAffine(picture, lean, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    gap = cv2.warpAffine(hole[..., 0], lean, (w, h), borderMode=cv2.BORDER_REPLICATE) > .04
    rows, columns = np.arange(h)[:, None], np.broadcast_to(np.arange(w), (h, w))

    def nearest(gap):
        """For each pixel, the last one above it that is no hole, and how many there are in a row up to that one."""
        last = np.maximum.accumulate(np.where(gap, -1, rows), 0)
        run = rows - np.maximum.accumulate(np.where(gap, rows, -1), 0)
        return last, np.minimum(np.where(last < 0, 1, run[np.maximum(last, 0), columns]), band)

    # To and fro over the same few pixels, as far as they go.
    fold = lambda away, run: run - 1 - np.abs((away - 1) % np.maximum(2 * run - 2, 1) - (run - 1))
    above, high = nearest(gap)
    below, low = nearest(gap[::-1])
    below, low = h - 1 - below[::-1], low[::-1]
    up = np.clip(above - fold(rows - above, high), 0, h - 1)
    down = np.clip(below + fold(below - rows, low), 0, h - 1)
    share = np.clip(((rows - above) / np.maximum(below - above, 1) - .5) / blend + .5, 0, 1)
    share = np.where(above < 0, 1, np.where(below >= h, 0, share))[..., None]
    filled = np.where(gap[..., None], flat[up, columns] * (1 - share) + flat[down, columns] * share, flat).astype(np.float32)
    return cv2.warpAffine(filled, np.float32([[1, slant, 0], [0, 1, 0]]), (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT).clip(0, 255)


def wider(mask, by):
    size = 2 * by + 1
    return cv2.dilate(mask[..., 0] if mask.ndim == 3 else mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size)))[..., None]


def narrower(mask, by):
    return cv2.erode(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * by + 1, 2 * by + 1)))[..., None]


def grain(painting, spots, tone, at=(0, 0), size=120, seed=3):
    """What is drawn on a cloth or a sky, without its light: a sheet sewn from `spots` of it, laid `at` a place and mirrored beyond it."""
    drawing = painting - cv2.GaussianBlur(painting, (0, 0), tone)
    swatch = sewn(drawing + 128, spots, size, size, block=9, lap=4, seed=seed, tries=150)[:size, :size] - 128
    (left, top), (h, w) = at, SHAPE
    return np.pad(swatch, ((top, h - top - size), (left, w - left - size), (0, 0)), mode="symmetric")


def toned(painting, hole, known, drawing, zone, tone=6, strength=.9):
    """A `hole` filled, inside a `zone`, with the tone of the `known` painting round it and a `drawing` of its own."""
    left, top, right, bottom = zone
    _, light = run_in(painting, hole, zone, known, soft=tone)
    out = painting.copy()
    out[top:bottom, left:right] = over(out[top:bottom, left:right], light + drawing[top:bottom, left:right] * strength, wider(hole, 1)[top:bottom, left:right])
    return out.clip(0, 255)


def dusk(painting, hole, zone, cloth):
    """What is behind somebody in the dark of the door, in `cloth`. Its tone is only taken from what is dark round him:
    never from his skin or his shirt."""
    return toned(painting, hole, cv2.dilate(painting.max(2), np.ones((5, 5))) < 92, cloth, zone, strength=.6)


# ---------------------------------------------------------------- a jaw that opens

def dropping(mouth):
    """How far each point of a face follows its chin, 0 to 1: nothing above the upper teeth, all of it from the lower ones
    down, and less and less towards the ears, where the jaw is hung."""
    (x0, y0), (ax, ay), gap, (middle, wide), (centre, jaw), cheeks = mouth

    def follows(x, y):
        down, across = (x - x0) * ax + (y - y0) * ay, (x - x0) * ay - (y - y0) * ax
        skin = smooth((np.abs(across - middle) - wide * .85) / (wide * .55))
        share = np.clip(down / gap, 0, 1) * (1 - skin) + smooth((down + cheeks) / (gap + 2 * cheeks)) * skin
        away = np.abs(across - centre) / jaw
        return share * (1 - .8 * smooth((away - .5) / .55)) * (1 - smooth((away - 1.08) / .25))

    return follows


def opened(picture, follows, mouth, by):
    """A face, or its mask, with the chin `by` pixels lower than it was painted."""
    (x0, y0), (ax, ay), _, _, (_, jaw), _ = mouth
    left, top, size = int(x0 - jaw * 2), int(y0 - jaw * 1.6), int(jaw * 4)
    yy, xx = np.mgrid[top:top + size, left:left + size].astype(np.float32)
    x, y = xx, yy
    for _ in range(14):
        drop = by * follows(x, y)
        x, y = xx - drop * ax, yy - drop * ay
    out = picture.copy()
    moved = cv2.remap(picture, x.astype(np.float32), y.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    out[top:top + size, left:left + size] = moved if moved.ndim == 3 else moved[..., None]
    return out


def jaw_ground(follows, mouth):
    """Where a jaw is drawn anew: everything that may move, and a soft edge where nothing does."""
    yy, xx = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32)
    (x0, y0), (ax, ay), gap, _, (centre, jaw), cheeks = mouth
    down, across = (xx - x0) * ax + (yy - y0) * ay, (xx - x0) * ay - (yy - y0) * ax
    return (smooth((down + cheeks + 1) / 4) * (1 - smooth((np.abs(across - centre) / jaw - 1.3) / .12)) * (down < gap * 3.6))[..., None].astype(np.float32)


class Person:
    """Somebody cut out of the painting of a night: a head, a jaw in several openings, a body with the neck the jaw uncovers."""

    def __init__(self, name, raw, painting, head, body, openings, hair=None, hands=(), reach=4.):
        self.name, self.painting, mouth = name, painting, MOUTHS[name]
        follows = dropping(mouth)
        whole = figure(raw, head, reach)
        ground = jaw_ground(follows, mouth)
        shut = opened(whole, follows, mouth, min(openings)).clip(0, 1)
        with_hair = whole if hair is None else hair(painting, whole)
        self.head = with_hair * (1 - ground) + np.minimum(with_hair, shut) * ground
        self.jaw = whole * ground
        self.jaws = [(by, opened(painting, follows, mouth, by).clip(0, 255), opened(whole, follows, mouth, by).clip(0, 1) * ground) for by in openings]
        # There is always one of them over the mouth: the head has nothing there, but for the seam.
        self.head = self.head * (1 - narrower(ground, 3))
        # Under the chin there is a neck: it is run up from what shows of it.
        face = (wider(whole, 3)[..., 0] > .02)
        kept = cv2.erode(whole[..., 0], cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))[..., None]
        self.body = figure(raw, body, reach)
        bare = wider(whole, 2) * ground * self.body * (1 - cv2.erode(shut[..., 0], np.ones((7, 7), np.uint8))[..., None]).clip(0, 1)
        self.body = self.body * (1 - kept)
        self.neck = grained(painting, face.astype(np.float32)[..., None], mouth[1][0] / mouth[1][1], 12), bare
        for hand in hands:
            self.body = self.body * (1 - hand)


# ---------------------------------------------------------------- what each of them uncovers

def white_hair(painting, head):
    """The woman's hair flies out of her scarf on all sides, over darker things."""
    left = strands(painting, head, np.maximum(box(640, 352, 702, 421, 1.5), box(694, 326, 742, 357, 1.5)), 70, 130)
    right = strands(painting, head, np.maximum(box(876, 368, 940, 448, 1.5), box(880, 446, 930, 502, 1.5)), 135, 190)
    return np.maximum.reduce([head, left, right])


def room_of_the_woman(painting, hand, body, young):
    """The boards, the blankets and the stool behind her raised hand, and the floor behind the ribbon of her apron."""
    coat = box(1074, 330, 1165, 424)
    unknown = np.maximum.reduce([wider(hand, 4), wider(body, 3), wider(young, 3), coat])
    upright = grained(painting, np.maximum(unknown, area(SHAPE, BLANKETS, 1)), 0, 60)
    # Left of the coat no board shows: the one right of it is laid there, the other way round.
    upright[:, 1072:1088] = upright[:, 1103:1087:-1]
    stool = grained(painting, unknown, -.19, 40)
    lying = np.swapaxes(grained(np.swapaxes(painting, 0, 1), np.swapaxes(unknown, 0, 1), 0, 60), 0, 1)
    room = over(over(upright, stool, box(1206, 400, 1280, 853, 1)), lying, box(1030, 697, 1280, 853, 1))
    return room, wider(hand, 3) * box(1034, 380, 1280, 660, 2), wider(body * box(1052, 624, 1140, 742), 3)


def room_of_the_ribbon(painting, tails, woman, cloth):
    """What the ends of her scarf hide: dark cloth, then the crosspiece of the broken door running into her shadow, then its boards."""
    hole = wider(tails, 4)
    dark = dusk(painting, hole, (560, 396, 716, 520), cloth)
    unknown = np.maximum(hole, woman)
    beam = np.swapaxes(grained(np.swapaxes(painting, 0, 1), np.swapaxes(np.maximum(unknown, box(640, 380, 760, 560)), 0, 1), .3, 44), 0, 1)
    lit, shaded = painting[500:508, 596:610].mean((0, 1)), painting[510:520, 640:650].mean((0, 1))
    beam = beam * (1 + (shaded / lit - 1) * smooth((np.arange(SHAPE[1], dtype=np.float32) - 612) / 30)[None, :, None])
    low = area(SHAPE, [(540, 495), (560, 501), (612, 519), (646, 530), (700, 548), (700, 640), (540, 640)], 1)
    boards = grained(painting, np.maximum(unknown, 1 - low), -.42, 30)
    room = over(dark, beam, area(SHAPE, [(540, 472), (560, 478), (612, 493), (646, 502), (700, 516), (700, 640), (540, 640)], 1))
    return over(room, boards, low), wider(tails, 3) * box(0, 0, 690, 853, 2)


def room_of_the_braces(painting, hands, bodies):
    """The boards and the cables behind his right hand, as far as the door frame. What is right of that is his trousers."""
    loose = area(SHAPE, [(164, 424), (194, 424), (188, 472), (172, 494), (162, 484)], 0)
    desk = box(40, 556, 212, 853)
    unknown = np.maximum.reduce([wider(m, 4) for m in (*hands, *bodies)] + [loose, desk])
    boards, cables = grained(painting, unknown, .035, 60), grained(painting, unknown, -.17, 40)
    shown = np.maximum.reduce([wider(hand, 3) for hand in hands])
    return over(boards, cables, box(0, 0, 188, 853, 2)), shown * box(0, 436, 274, 853, 1)


def snow(painting, glass, seed):
    """The glass of the dead tube with its grain thrown about, and its own light left where it was."""
    left, top, right, bottom = 0, 290, 126, 430
    light = cv2.GaussianBlur(painting, (0, 0), 9)
    thrown = sewn(painting - light + 128, [(16, 312, 110, 408)], bottom - top, right - left, block=24, lap=8, seed=seed, tries=60)[:bottom - top, :right - left] - 128
    out = painting.copy()
    out[top:bottom, left:right] = light[top:bottom, left:right] + thrown
    return out.clip(0, 255), glass


def dead_lamp(painting):
    """The same lamp with nothing but a red thread in it."""
    grey = painting @ np.float32([.114, .587, .299])
    glass = grey[..., None] * np.float32([.30, .34, .40]) * .62
    thread = np.exp(-((np.mgrid[0:SHAPE[0], 0:SHAPE[1]][1] - 289) / 4.) ** 2) * smooth((grey - 205) / 40)
    return (glass + thread[..., None] * np.float32([10, 60, 150])).clip(0, 255), area(SHAPE, LAMP, 1.4)


# ---------------------------------------------------------------- both sheets

def cheapest_cut(ink):
    """The row to cut a box of ink in two at, and how many pixels the two boxes have between them once they are tight."""
    some, wide = ink.any(1), ink.shape[1]
    first, last = np.where(some, ink.argmax(1), wide), np.where(some, wide - ink[:, ::-1].argmax(1), 0)
    widths = lambda first, last: (np.maximum.accumulate(last) - np.minimum.accumulate(first)).clip(0)
    above, below = widths(first, last)[:-1], widths(first[::-1], last[::-1])[::-1][1:]
    rows = np.arange(1, len(ink))
    pixels = above * rows + below * (len(ink) - rows)
    return pixels.min(), rows[pixels.argmin()]


def boxed(ink, dear, top=0, left=0):
    """The boxes (top, bottom, left, right) that hold some ink at the least cost: the game pays for the empty corners of
    a box as for the rest of it, and for one box more as for `dear` pixels more."""
    rows, columns = np.flatnonzero(ink.any(1)), np.flatnonzero(ink.any(0))
    if not len(rows):
        return []
    ink, top, left = ink[rows[0]:rows[-1] + 1, columns[0]:columns[-1] + 1], top + rows[0], left + columns[0]
    height, width = ink.shape
    (across, row), (along, column) = (cheapest_cut(side) if len(side) > 1 else (ink.size, 0) for side in (ink, ink.T))
    if ink.size - min(across, along) < dear:
        return [(int(top), int(top) + height, int(left), int(left) + width)]
    if across < along:
        return boxed(ink[:row], dear, top, left) + boxed(ink[row:], dear, top + row, left)
    return boxed(ink[:, :column], dear, top, left) + boxed(ink[:, column:], dear, top, left + column)


def laid(sheet, name, paint, cover, dear=2500):
    """Puts a piece in a sheet, cut into boxes."""
    for number, (top, bottom, left, right) in enumerate(boxed(cover[..., 0] > 1 / 255, dear)):
        # Each laps over the next, so that no line shows between two.
        part = slice(top, bottom + 2), slice(left, right + 2)
        sheet.add(f"{name}#{number}", paint[part], cover[part], left, top)


def largest_inside(solid):
    """The largest box (left, top, width, height) with nothing but ink in it."""
    best, tall = (0, (0, 0, 0, 0)), np.zeros(solid.shape[1] + 1, int)
    for y, row in enumerate(solid):
        tall[:-1] = np.where(row, tall[:-1] + 1, 0)
        open_since = []  # (left, height) of the boxes that end on this row and may still get wider.
        for x, height in enumerate(tall):
            left = x
            while open_since and open_since[-1][1] >= height:
                left, high = open_since.pop()
                best = max(best, (high * (x - left), (left, y + 1 - high, x - left, high)))
            open_since.append((left, height))
    return best[1]


def solid_in(mask, boxes, step=4):
    """The largest boxes inside a shape, one after the other, well clear of its edge: the game paints nothing behind them."""
    sure = cv2.resize((narrower(mask, 3)[..., 0] > .999).astype(np.uint8), None, fx=1 / step, fy=1 / step, interpolation=cv2.INTER_AREA) > 0
    sure = cv2.erode(sure.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    for _ in range(boxes):
        left, top, width, height = largest_inside(sure)
        sure[top:top + height, left:left + width] = False
        yield [int(v) * step for v in (left, top, width, height)]


def gathered(solid):
    """The boxes of a piece put back under its one name, in the file the game reads, and what is `solid` of the nearest ones."""
    layout = json.loads(LAYOUT.read_text("utf8"))
    layout.pop("solid", None)
    for part, places in layout.items():
        together = {}
        for name, place in places.items():
            together.setdefault(name.split("#")[0], []).append(place)
        layout[part] = together
    layout["solid"] = {name: list(solid_in(mask, boxes)) for name, (mask, boxes) in solid.items()}
    LAYOUT.write_text(compact(layout) + "\n", "utf8")


def bake():
    nights = {"first": (), "mower": ("finale_desk_mower",), "mechanic": ("finale_desk_mower", "finale_desk_mechanic"),
              "mail": ("finale_desk_mower", "finale_desk_mechanic", "finale_desk_mail")}
    raw = {night: laid_over(*layers) for night, layers in nights.items()}
    plate = {night: shipped(*layers) for night, layers in nights.items()}
    hands = {"woman": figure(raw["first"], WOMAN_HAND, 2.), "braces": figure(raw["first"], BRACES_HAND), "mower": figure(raw["mower"], MOWER_HAND),
             "beard": figure(raw["first"], BEARD_HAND, 3.), "mechanic": figure(raw["mechanic"], BEARD_HAND, 3.)}
    # A hand is laid over its own wrist: the arm goes on under it for a while.
    under = {"woman": hands["woman"], "braces": hands["braces"] * box(0, 484, 1280, 853, 3), "mower": hands["mower"] * box(0, 478, 1280, 853, 3),
             "beard": hands["beard"] * box(0, 312, 1280, 853, 2), "mechanic": hands["mechanic"] * box(0, 312, 1280, 853, 2)}
    curls = lambda zone: lambda painting, head: without_wall(painting, head, area(SHAPE, zone, 2))
    people = [
        Person("woman", raw["first"], plate["first"], WOMAN_HEAD, WOMAN_BODY, (-20, -16, -12, -8, -4, 4, 8, 12, 16, 20), white_hair, [under["woman"]]),
        Person("braces", raw["first"], plate["first"], BRACES_HEAD, BRACES_BODY, (-12, -8, -4, 4, 8), curls([(262, 250), (292, 250), (290, 300), (262, 304)]), [under["braces"]]),
        Person("mower", raw["mower"], plate["mower"], MOWER_HEAD, MOWER_BODY, (-12, -8, -4, 4, 8), curls([(250, 200), (352, 200), (350, 222), (300, 232), (284, 258), (284, 310), (250, 310)]), [under["mower"]]),
        Person("beard", raw["first"], plate["first"], BEARD_HEAD, BEARD_BODY, (-8, -4, 4, 7), None, [under["beard"]]),
        Person("mechanic", raw["mechanic"], plate["mechanic"], BEARD_HEAD, BEARD_BODY, (-8, -4, 4, 7), None, [under["mechanic"]]),
        Person("young", raw["first"], plate["first"], YOUNG_HEAD, YOUNG_BODY, (-8, -4, 4, 7)),
        Person("mail", raw["mail"], plate["mail"], POST_HEAD, POST_BODY, (-8, -4, 4, 7)),
        Person("curls", raw["first"], plate["first"], CURLS_HEAD, CURLS_BODY, (-7, 4)),
    ]
    first, by_name = plate["first"], {person.name: person for person in people}

    shapes, paint = Sheet(1280), Sheet(1024)
    flat = np.full((*SHAPE, 3), 40, np.float32)
    keep = lambda name, mask: laid(shapes, name, flat, mask)
    patch = lambda name, picture, cover: laid(paint, name, picture, cover)
    for person in people:
        keep(f"{person.name}_body", person.body * fading(person.name))
        keep(f"{person.name}_head", person.head)
        keep(f"{person.name}_jaw", person.jaw)
        patch(f"{person.name}_neck", *person.neck)
        for by, picture, cover in person.jaws:
            patch(f"{person.name}_jaw_{by}", picture, cover)
    for name, hand in hands.items():
        keep(f"{name}_hand", hand)
    keep("woman_tails", figure(raw["first"], WOMAN_TAILS, 3.))
    keep("woman_reach", figure(raw["first"], WOMAN_REACH, 3.))
    for name, outline in (("fence", NEAR_FENCE), ("brows", DARK_BROWS), ("capped", CAPPED), ("apron", APRON), ("arm", LONG_ARM)):
        keep(name, figure(raw["first"], outline, 2.))

    cloth = grain(first, [(577, 403, 618, 413), (562, 457, 580, 473)], 6, at=(440, 290), size=190)
    young = figure(raw["first"], YOUNG_BODY)
    room, by_hand, by_ribbon = room_of_the_woman(first, hands["woman"], figure(raw["first"], WOMAN_BODY), young)
    patch("room_hand", room, by_hand * (1 - narrower(hands["woman"], 24)))
    patch("room_ribbon", room, by_ribbon)
    patch("room_braces", *room_of_the_braces(first, (hands["braces"], hands["mower"]), (figure(raw["first"], BRACES_BODY), figure(raw["mower"], MOWER_BODY), figure(raw["first"], BRACES_HEAD))))
    woman = np.maximum(wider(figure(raw["first"], WOMAN_BODY), 3), wider(by_name["woman"].head, 4))
    patch("room_tails", *room_of_the_ribbon(first, figure(raw["first"], WOMAN_TAILS, 3.), woman, cloth))
    for name, night in (("braces", "first"), ("mower", "mower")):
        whole = figure(raw[night], BRACES_BODY if name == "braces" else MOWER_BODY)
        arm = whole * box(464, 250, 600, 480)
        patch(f"{name}_arm_room", dusk(plate[night], wider(whole, 3), (440, 290, 620, 520), cloth), wider(arm * (1 - area(SHAPE, KNEE, 1)), 2))
        lap = under[name] * whole * box(262, 480, 340, 620, 2)
        patch(f"{name}_lap", dusk(plate[night], wider(hands[name], 4), (230, 460, 370, 640), cloth), wider(lap, 2))
    for name, night in (("beard", "first"), ("mechanic", "mechanic")):
        patch(f"{name}_room", dusk(plate[night], wider(hands[name], 4), (510, 290, 660, 410), cloth), wider(under[name], 2))
    arm = figure(raw["first"], LONG_ARM, 2.)
    night = toned(first, wider(arm, 4), first[..., 0] > first[..., 2] + 12, grain(first, [(958, 96, 986, 112)], 4, at=(950, 100)), (950, 90, 1040, 250), tone=4, strength=.7)
    jamb = over(night, grained(first, wider(arm, 3), .065, 30), area(SHAPE, [(1019, 0), (1280, 0), (1280, 300), (1038, 300)], 1))
    patch("arm_room", jamb, wider(arm, 2) * box(0, 0, 1280, 206, 4))
    knit = (by_name["woman"].body[..., 0] > .9) & (cv2.dilate(first.max(2), np.ones((5, 5))) < 130)
    sleeve = toned(first, wider(under["woman"], 2), knit, grain(first, [(905, 470, 975, 592)], 8, at=(960, 480)), (900, 440, 1120, 640), tone=8, strength=.7)
    patch("woman_sleeve", sleeve, wider(under["woman"], 1) * figure(raw["first"], WOMAN_BODY) * box(962, 0, 1068, 853, 8))
    glass = area(SHAPE, GLASS, 1.2)
    for seed in range(1, 4):
        patch(f"snow_{seed}", *snow(first, glass, seed))
    patch("dead_lamp", *dead_lamp(first))
    published("finale_desk_shapes", shapes, LAYOUT, part="shapes", quality=40)
    published("finale_desk_paint", paint, LAYOUT, part="paint", quality=88)
    solid = {f"{person.name}_body": (person.body * fading(person.name), 5) for person in people}
    solid |= {f"{name}_head": (by_name[name].head, boxes) for name, boxes in (("woman", 5), ("braces", 2), ("mower", 2))}
    gathered({**solid, "woman_hand": (hands["woman"], 3)})


def fading(name):
    """He stands behind the broken door: his legs are left in the painting, and nothing shows where he is cut."""
    if name not in ("braces", "mower"):
        return 1
    rows = np.arange(SHAPE[0], dtype=np.float32)[:, None, None]
    return smooth((606 - rows) / 56)


def shipped(*layers):
    """The painting of a night as the game has it, so that what is laid on it has been through the same press."""
    picture = read(ROOT / "public/assets/plates/plate_finale_desk_base.webp")
    places = json.loads(MANIFEST.read_text("utf8"))
    for name in layers:
        layer = cv2.imread(str(ROOT / f"public/assets/plates/{name}.webp"), cv2.IMREAD_UNCHANGED).astype(np.float32)
        x, y, (h, w) = places[name]["x"], places[name]["y"], layer.shape[:2]
        picture[y:y + h, x:x + w] = over(picture[y:y + h, x:x + w], layer[..., :3], layer[..., 3:] / 255)
    return picture


if __name__ == "__main__":
    bake()
