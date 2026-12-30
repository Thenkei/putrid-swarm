"""The town hall siren's box in each state the game shows it in, all made out of its one painting (art/raw/siren-box.png).

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/siren-box.py

On the desk (src/assets/siren-box.webp is the painting as it is): `siren-box-call.webp`, the selector on its other mark.
On a post, one set for the gate and one for the orchard: `siren-<post>.webp`, `siren-<post>-call.webp`, and
`siren-<post>-armed.webp` with the battery in its bay. There the red button is gone from the box: it is on the desk, at
the other end of its wire. In the circuit game: `search-views/townhall.siren.webp`, the box as it is found.

Nothing is painted anew. The handle of the selector is lifted off its disc, turned over about the plate's own leaning
axis and lit again from the same side; the floor of the emptied compartment is sewn from the metal of the lid; its cable
is a strand of the coil that was there; the battery is one of the shed's (plate_shed_shelf), its label the one of the
search boards. The orchard is its own fence (plate_orchard_fence), whose post it hangs on; the gate post is the shed's
timber (plate_shed_post), in front of the lane (plate_drive_road), as soft as the wall behind the desk. The wire that
holds the bracket to either post is the fence's.

The box stands at the same place and the same size on both posts: src/scenes/refuge-room.ts moves the outlines of its
things with one rule (`onPost`).
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, area, ink, laid, moved, over, quad, read, resized, save, sewn, shifted, strand

BOX = read(RAW / "siren-box.png")
FENCE = read(RAW / "plate_orchard_fence.png")
SHAPE = BOX.shape[:2]
SIZE = SHAPE[::-1]

# The box, its horn and its strap, along the outside of their ink; then the hollow of the strap.
OUTLINE = [
    (297, 448), (283, 441), (273, 426), (270, 407), (273, 340), (277, 270), (281, 205), (284, 172), (290, 156), (301, 143), (318, 134), (350, 131),
    (400, 130), (432, 129), (438, 127), (474, 127), (481, 130), (600, 128), (700, 126), (800, 125), (900, 124), (960, 123), (967, 120), (1003, 120),
    (1010, 123), (1040, 122), (1057, 127), (1069, 138), (1075, 155), (1073, 190), (1062, 300), (1055, 390), (1062, 418), (1070, 444), (1080, 451),
    (1090, 466), (1102, 490), (1114, 511), (1118, 505), (1128, 501), (1146, 500), (1160, 504), (1168, 512), (1178, 513), (1180, 521), (1187, 521),
    (1230, 501), (1300, 460), (1350, 418), (1374, 394), (1389, 383), (1403, 380), (1416, 384), (1430, 399), (1444, 434), (1453, 470), (1460, 520),
    (1465, 580), (1464, 640), (1458, 684), (1448, 722), (1438, 745), (1426, 756), (1412, 756), (1400, 749), (1389, 739), (1350, 713), (1300, 690),
    (1250, 671), (1212, 662), (1197, 661), (1196, 670), (1190, 678), (1181, 681), (1172, 692), (1161, 697), (1153, 698), (1150, 740), (1146, 765),
    (1138, 777), (1124, 785), (1050, 789), (918, 795), (925, 816), (923, 828), (914, 831), (800, 838), (772, 838), (761, 835), (754, 825), (744, 796),
    (700, 798), (600, 805), (500, 811), (400, 817), (345, 820), (329, 818), (314, 807), (302, 793), (290, 765), (280, 741), (277, 729), (268, 727),
    (250, 718), (225, 709), (201, 694), (185, 675), (173, 646), (169, 620), (172, 582), (181, 560), (200, 541), (221, 528), (241, 522), (245, 516),
    (252, 514), (249, 498), (251, 478), (262, 468), (268, 459), (280, 452),
]
HOLLOW = [(199, 598), (207, 581), (222, 567), (241, 558), (250, 561), (251, 585), (250, 612), (262, 652), (236, 643), (214, 626), (203, 613)]
CUT = area(SHAPE, OUTLINE, .4) * (1 - area(SHAPE, HOLLOW, .4))

# The selector: its piece of the painting, worked on four times as large, and its disc.
FINE, KNOB = 4, (325, 480, 230, 190)
DISC = (437.5, 575.5, 62.0, 46.5)


def on_call():
    """The selector of the box with its handle on the other mark."""
    left, top, width, height = KNOB
    shape, size = (height * FINE, width * FINE), (width * FINE, height * FINE)
    fine = lambda points: [((x - left + .5) * FINE - .5, (y - top + .5) * FINE - .5) for x, y in points]
    inside = lambda points, soft: area(shape, fine(points), soft)

    def rim(start, end, out=1., steps=40):
        cx, cy, rx, ry = DISC
        a = np.radians(np.linspace(start, end, steps))
        return list(zip(cx + rx * out * np.cos(a), cy - ry * out * np.sin(a)))

    piece = resized(BOX[top:top + height, left:left + width], *size)
    disc = inside(rim(0, 360, .985, 120), 1.2)
    handle = inside([(380.5, 528), (383, 526), (390, 525), (401, 527), (414, 530.5), (430, 536), (447, 545), (462, 557), (472, 569), (479.5, 583),
                     (482.5, 611), (470, 617.5), (446.5, 623), (430, 604), (408, 575), (389, 552), (385, 549), (382.5, 541)], 1.4)
    # What the handle hid of the disc: the dark of its two bare halves spreads under it, with the grain of the bare one.
    hidden = inside([(376, 522), (404, 522), (418, 527), (434, 532), (450, 541), (466, 554), (477, 567), (485, 583), (487, 612), (470, 621),
                     (445, 627), (426, 606), (404, 577), (384, 554), (376, 548)], .1)
    known = (inside(rim(0, 360, .93, 120), 1.2) > .9) * (hidden < .02) * 1.
    spread = cv2.GaussianBlur(piece * known, (0, 0), 11 * FINE) / np.maximum(cv2.GaussianBlur(known.astype(np.float32), (0, 0), 11 * FINE)[..., None], 1e-4)
    bare = BOX[578:600, 384:404]
    grain = cv2.GaussianBlur(np.random.default_rng(4).normal(0, 1, (height, width)).astype(np.float32), (0, 0), .8, sigmaY=.5)
    grain = (grain / grain.std())[..., None] * (bare - cv2.GaussianBlur(bare, (0, 0), 2)).reshape(-1, 3).std(0) * .33
    under = resized(resized(spread, width, height) + grain, *size)
    out = over(piece, under, cv2.GaussianBlur(((hidden > .02) & (disc > .5)).astype(np.float32), (0, 0), 3)[..., None])
    # And of the brass its tip hung over.
    for spot, dx, dy in [([(378, 531), (380, 524), (390, 521), (404, 521), (410, 528), (404, 534), (392, 543), (385, 552), (379, 548)], 27, -1),
                         ([(398, 519), (430, 519), (432, 527), (416, 531), (400, 536)], 0, 14)]:
        brass = cv2.warpAffine(piece, np.float32([[1, 0, dx * FINE], [0, 1, dy * FINE]]), size, borderMode=cv2.BORDER_REFLECT)
        out = over(out, brass, inside(spot, 2.7) * (1 - disc))
    # The rim goes on where the handle crossed it: ink outside, a lit edge inside that dies toward the back.
    for start, end, first, last, thick, at in [(152, 122, (24, 30, 36), (22, 28, 34), 1.4, 1.022), (122, 100, (22, 28, 34), (24, 32, 40), .8, 1.012),
                                               (148, 118, (180, 196, 208), (38, 50, 64), .8, .996), (275, 319, (150, 162, 172), (44, 74, 112), .75, .984)]:
        arc = fine(rim(start, end, at, 24))
        for i in range(23):
            t = i / 22
            out = ink(out, arc[i:i + 2], thick * FINE, np.array(first) * (1 - t) + np.array(last) * t, soft=.9)
    # The handle, turned over about the axis of the plate, which leans to the left as it goes back.
    lean, nudge = 23 / 157, 4.5
    turn = lambda points: [(2 * (424 + (y - 495) * lean) - x + nudge, y) for x, y in points]
    flip = np.float32([[-1, 2 * lean, (2 * (424 - 495 * lean) + nudge + 2 * lean * top - 2 * left) * FINE + FINE], [0, 1, 0]])
    turned, shape_turned = moved(piece, flip, size), moved(handle, flip, size)
    line = lambda points: ink(np.zeros((*shape, 1), np.float32), fine(turn(points)), 1.7 * FINE, (1,), soft=2.2)
    # The light has not moved: the edge that caught it is now away from it, and the other way about.
    away = line([(386, 530), (399, 539), (412, 549), (424, 561), (436, 574), (449, 592)])
    toward = line([(405, 529), (420, 535), (440, 546), (456, 559), (468, 572), (477, 583)])
    turned = over(turned, turned * np.array([.42, .5, .6]), away)
    turned = over(turned, np.minimum(turned * np.array([2.2, 1.75, 1.45]) + 34, 235), toward)
    turned = turned * (1 - .22 * inside(turn([(384, 531), (449, 593), (447, 621), (387, 549)]), 3))
    out = out * (1 - .5 * shifted(shape_turned, 9 * FINE, 5 * FINE, 3.2 * FINE) * disc)
    out = over(out, turned, shape_turned)
    box = BOX.copy()
    box[top:top + height, left:left + width] = resized(out, width, height)
    return box


def without_button(box):
    """The middle compartment once the red button and its coil are out of it."""
    out = box.copy()
    yy, xx = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32)
    # The wall behind, from what is seen of it on either side of the red cap.
    seen = [(556, 456, 652, 493), (748, 456, 812, 492)]
    wall = np.zeros_like(box)
    wall[446:506, 540:840] = sewn(BOX, seen, 60, 300, 22, 8, 5, 900)
    wall *= BOX[456:492, 748:812].mean((0, 1)) / wall[446:506, 540:840].mean((0, 1))
    hidden = area(SHAPE, [(556, 494), (630, 488), (640, 460), (760, 460), (770, 486), (812, 490), (820, 540), (540, 540)], 4)
    out = over(out, wall, hidden * area(SHAPE, [(545, 440), (818, 440), (813, 499), (552, 505)], .8))
    # The floor, sewn from the metal of the lid and of the panel, at the tone of the corner of it that was seen.
    sheet = sewn(BOX, [(300, 205, 343, 395), (1012, 165, 1046, 292), (296, 495, 336, 560)], 200, 330, 26, 9, 3, 900)
    floor = np.zeros_like(box)
    floor[490:690, 540:870] = sheet * BOX[508:545, 806:822].mean((0, 1)) / sheet.mean((0, 1))
    # In the shade of the panel on its left, of the wall behind it and of the rim in front.
    left, right = 549 + (yy - 504) * 28.5 / 167, 813 + (yy - 498) * 45 / 165.5
    near = lambda far, strength, reach: strength * np.exp(-np.clip(far, 0, None) / reach)
    shade = 1 - near(xx - left, .62, 17) - near(yy - 502, .22, 9) - near(671 - (xx - 577) * .027 - yy, .30, 8) - near(right - xx, .22, 8)
    shade *= .80 + .16 * np.clip((xx - 560) / 260, 0, 1)
    floor *= np.clip(shade, .18, 1.1)[..., None]
    bare = area(SHAPE, [(800, 498), (813, 498), (858, 663.5), (846, 663.5)], 5) * area(SHAPE, [(790, 490), (900, 490), (900, 612), (790, 560)], 6)
    out = over(out, floor, area(SHAPE, [(549, 504), (813, 498), (858, 663.5), (577.5, 671)], .8) * (1 - bare))
    for line, width, colour, strength in [([(553, 504.5), (813, 498.5)], 1.6, (18, 26, 34), .75), ([(556, 502.6), (811, 497)], .9, (70, 108, 142), .5),
                                          ([(577, 671.4), (859, 663.6)], 2.4, (14, 20, 26), .85), ([(549.5, 505), (577.5, 671)], 2.2, (12, 18, 24), .8)]:
        out = ink(out, line, width, colour, strength, .4)
    return out


BAY = [(838, 480), (841, 472), (849, 469.5), (1022, 464.5), (1036, 466), (1044, 473), (1107, 628), (1106, 637), (1096, 642), (905, 648), (893, 645), (884, 632),
       (874, 598), (863, 560), (851, 522), (843, 500)]


def with_battery(box):
    """A battery in the bay, seen from as high as the bay is, on the two wires that waited for it."""
    shelf, boards = read(RAW / "plate_shed_shelf.png"), read(RAW / "search/battery.png")
    inside, yy = area(SHAPE, BAY, .7), np.mgrid[0:SHAPE[0], 0:SHAPE[1]][0].astype(np.float32)
    # The red wire leaves the wall it ran to.
    out = over(box, np.roll(BOX, (-34, -9), (0, 1)) * .8, area(SHAPE, [(864, 540), (892, 540), (892, 566), (866, 566)], 1.6))
    out = out * (1 - .62 * area(SHAPE, [(872, 516), (1030, 512), (1062, 650), (900, 655)], 9))
    # Its lid, as black as those of the shed: front left, front right, back right, back left.
    fl, fr, br, bl = lid = [(906, 590), (1041, 585), (1019, 519), (885, 523)]
    low_l, low_r, low_b = (908, 646), (1044, 641), (887, 577)
    lead = np.zeros_like(box)
    lead[505:595, 870:1050] = sewn(BOX, [(905, 566, 1010, 636)], 90, 180, 24, 8, 2, 500).mean(2, keepdims=True) * np.array([.80, .88, .95]) + 8
    lead *= (.78 + .5 * np.clip((yy - 516) / 74, 0, 1))[..., None]
    top = area(SHAPE, lid)
    out = over(out, lead, top)
    label = [(944, 580), (1000, 578), (985, 541), (934, 543)]
    paper = quad(boards, [(143, 97), (178, 117), (238, 87), (205, 70)], label, SIZE) * (.72 + .22 * np.clip((yy - 541) / 40, 0, 1))[..., None]
    out = ink(over(out, paper * np.array([.92, .95, .97]), area(SHAPE, label, .5)), label + label[:1], .8, (24, 30, 38), .7)
    # Its front, from the lid's edge down to the rim of the bay. The painting is turned over: the box is seen from its left.
    case = quad(shelf, [(1471, 758), (1282, 753), (1284, 832), (1470, 836)], [fl, fr, low_r, low_l], SIZE)
    out = over(out, case * np.array([.80, .77, .74]), area(SHAPE, [fl, fr, low_r, low_l], .5))
    out = over(out, (24, 26, 30), area(SHAPE, [bl, fl, low_l, low_b], .5))
    for line, width, colour, strength in [((fl, fr), 1.1, (150, 168, 184), .85), ((bl, fl), 1., (120, 138, 152), .7), ((bl, br), 1.6, (12, 15, 18), .9),
                                          ((br, fr), 1.6, (12, 15, 18), .9), ((fl, low_l), 1.4, (14, 17, 20), .9), ((fr, low_r), 1.6, (12, 15, 18), .9)]:
        out = ink(out, line, width, colour, strength)
    # Its posts as they are painted: they do not stretch with the lid.
    for post, x, y in [([(1424, 744), (1431, 741), (1430, 722), (1437, 719.5), (1450, 719.5), (1455, 723), (1456, 740), (1464, 743), (1465, 747), (1452, 752.5), (1435, 753), (1424, 749)], 926, 556),
                       ([(1297, 742), (1304, 739), (1303, 723), (1310, 719.5), (1322, 719.5), (1328, 723), (1328, 739), (1337, 742), (1338, 746), (1328, 750), (1310, 751), (1298, 747)], 1010, 551)]:
        k, middle = .80, sum(p[0] for p in post) / len(post)
        put = np.float32([[-k, 0, x + k * middle], [0, k, y - k * 748]])
        shape = area(SHAPE, [(put[0, 0] * u + put[0, 2], k * v + put[1, 2]) for u, v in post], .5)
        out = over(out * (1 - .5 * shifted(shape, 5, 3, 3) * top), cv2.warpAffine(shelf, put, SIZE, flags=cv2.INTER_AREA) * .85, shape)
    out = over(box, out, np.maximum(inside, area(SHAPE, [(860, 548), (872, 548), (872, 566), (862, 566)], 1.2)))
    for wire, path in [([(904.5, 523), (903.5, 533), (899, 543), (890, 551.5), (878, 555.8), (867, 557)], [(904, 517), (902.5, 527), (904, 537), (910, 545), (919, 549)]),
                       ([(990, 521), (991.3, 531), (996, 541), (1004, 549.5), (1015, 554.6), (1027, 556.6)], [(990.5, 516), (990, 526), (993, 536), (999, 543), (1006, 546)])]:
        out = laid(out, strand(BOX, wire, 6.5), 11.2, path, 8.6, inside, inside)
    return out


# The view of a post, and where the foot of the bracket stands in it.
VIEW, BOX_AT, FOOT = (1536, 816), .72, (740, 745)
PLACE = np.float32([[BOX_AT, 0, FOOT[0] - 833 * BOX_AT], [0, BOX_AT, FOOT[1] - 836 * BOX_AT]])
CABLE = strand(BOX, [(626, 648), (640, 652.3), (660, 656.3), (680, 658.3), (700, 659.2), (720, 658.8), (740, 657.2), (760, 653.6), (784, 646)], 6.5)
WIRE = strand(FENCE, [(626, 685.5), (640, 683), (655, 678.5), (670, 672.5), (684, 665), (697, 656.5), (707, 650)], 4)
# The cable, from the wall of the bay over the rim of the box, then away to the left: the house is there.
RUN = [(852, 612), (818, 622), (770, 612), (716, 622), (676, 650), (652, 668), (640, 690)]


def hung(box, behind, post, light, run, ties):
    """The box on a post: `behind` is the view with the post in it, `post` where that post is."""
    art, cut = moved(box, PLACE, VIEW), moved(CUT, PLACE, VIEW)
    out = behind * (1 - .62 * shifted(cut, 6, 22, 12) * post) * (1 - .4 * shifted(cut, 2, 5, 4) * post)
    out = over(out, art * np.array(light) + 3, cut)
    place = lambda points: [(x * BOX_AT + PLACE[0, 2], y * BOX_AT + PLACE[1, 2]) for x, y in points]
    out = laid(out, CABLE, 11.2, place(RUN + run), 8.2, shade=cut)
    held = np.maximum(post, cut)
    for tie in ties:
        out = laid(out, WIRE, 11.2, tie, 6.2, held, held)
    return out


def orchard():
    """The post of the orchard fence: the view, the post in it, and how the box is lit there."""
    k, left, top = VIEW[0] / 950, 232, 204
    view = moved(FENCE, [[k, 0, -left * k], [0, k, -top * k]], VIEW)
    edge = [(672, 200), (668, 280), (652, 350), (645, 420), (640, 480), (632, 550), (625, 620), (616, 690), (612, 720), (752, 720), (756, 660), (758, 600),
            (762, 540), (765, 480), (772, 420), (775, 360), (780, 300), (788, 240), (793, 195)]
    post = area(VIEW[::-1], [((x - left) * k, (y - top) * k) for x, y in edge], 1.5)
    run = [(622, 740), (580, 800), (490, 852), (340, 884), (150, 890), (-60, 872), (-340, 830)]
    ties = [[(706, 721), (699, 737), (683, 752), (660, 763), (636, 770), (617, 774)], [(778, 718), (788, 735), (804, 746), (822, 752), (842, 753), (857, 750)]]
    return view, post, (1.10, 1.07, 1.09), run, ties


def gate():
    """The gate post and the lane. The lane is turned over, so that the horn faces it."""
    k, top = 2.95, 172
    view = cv2.GaussianBlur(moved(read(RAW / "plate_drive_road.png")[:, ::-1], [[k, 0, 0], [0, k, -top * k]], VIEW), (0, 0), 3.4)
    timber = read(RAW / "plate_shed_post.png") * np.array([1.16, .97, .84]) + 4      # out of the lamplight of the shed
    q, cap = .68, 92
    left, right = FOOT[0] - 178 * q, FOOT[0] + 176 * q
    wood = moved(timber, [[q, 0, left - 612 * q], [0, q, cap]], VIEW)
    # Under the box, another length of it: its broad face turned over, so that the same knot is not seen twice.
    timber[:, 657:964] = timber[:, 657:964][:, ::-1].copy()
    wood[600:] = moved(timber, [[q, 0, left - 612 * q], [0, q, 712 - 42 * q]], VIEW)[600:]
    crown = [(left, cap + 9), (left + 5, cap + 1), (left + 38, cap + 4), (left + 96, cap), (left + 150, cap + 3), (left + 205, cap - 1), (right - 6, cap + 3), (right, cap + 11)]
    post = area(VIEW[::-1], [*crown, (right - .5, cap + 90), (right + .5, cap + 200), (right, VIEW[1] + 4), (left, VIEW[1] + 4), (left + .5, cap + 160), (left - .5, cap + 60)], .9)
    # The sawn end: worn pale along its edge, over its ink.
    wood = ink(wood, [(x, y + 4.5) for x, y in crown[1:-1]], 2.4, (150, 182, 204), .55, .8)
    view = over(view, wood, post)
    view = ink(view, crown, 2.6, strength=.9)
    run = [(626, 738), (590, 796), (520, 846), (400, 880), (210, 896), (-20, 880), (-340, 826)]
    ties = [[(706, 721), (699, 737), (681, 751), (655, 760), (left + 14, 765), (left - 1, 764)], [(778, 718), (788, 736), (806, 748), (830, 755), (right - 14, 757), (right + 1, 755)]]
    return view, post, (1.10, 1.08, 1.07), run, ties


def found():
    """The strip beside the circuit game: the box under the lectern, on the piece its caption tells, the test calendar and the two brass contacts."""
    width, height, left, wide, first = 304, 851, 598, 462, 104
    k = 2 * width / wide
    strip = np.zeros((2 * height, 2 * width, 3), np.float32)
    # Above the lid, the dark planks that are beside it; below, more of the table's own grain.
    planks = resized(BOX[112:420, 1082:1082 + 400], 2 * width, round(308 * 2 * width / 400))
    strip[:2 * first + 60] = planks[-(2 * first + 60):] * .8
    y = round(2 * first)
    shown = resized(BOX[112:930, left:left + wide], 2 * width, round(818 * k))
    lid = area((shown.shape[0], shown.shape[1]), [((x - left) * k, (v - 112) * k) for x, v in
                                                  [(560, 128.4), (700, 126), (800, 125), (900, 124), (960, 123), (967, 120), (1003, 120), (1010, 123), (1040, 122), (1100, 122), (1100, 960), (560, 960)]], .8)
    strip[y:y + shown.shape[0]] = over(strip[y:y + shown.shape[0]], shown, lid)
    rest = 2 * height - y - shown.shape[0] + 40
    grain = resized(sewn(BOX, [(700, 838, 1108, 930), (0, 636, 160, 744)], round(rest / k) + 90, wide + 4, 58, 16, 7, 500), round((wide + 4) * k), round((round(rest / k) + 90) * k))
    # The pencil is Hugo's: it is not under the lectern.
    from_y = y + round((840 - 112) * k)
    fade = np.clip((np.arange(2 * height) - from_y) / 26, 0, 1)[:, None, None].astype(np.float32)
    ground = np.zeros_like(strip)
    ground[from_y:] = grain[:2 * height - from_y, :2 * width]
    bracket = area(strip.shape[:2], [((x - left) * k, (v - 112) * k + y) for x, v in [(742, 780), (925, 780), (927, 829), (914, 833), (800, 841), (770, 841), (758, 836), (748, 815)]], 1.6)
    strip = over(strip, ground, fade * (1 - bracket))
    return resized(strip * np.array([1.04, 1.07, 1.10]), width, height)


if __name__ == "__main__":
    call = on_call()
    crop = lambda picture: resized(picture[110:926], 1280, 680)
    save(ASSETS / "siren-box-call.webp", crop(call), 90)
    states = {"": without_button(BOX), "-call": without_button(call)}
    states["-armed"] = with_battery(states["-call"])
    for name, place in (("gate", gate()), ("orchard", orchard())):
        for state, box in states.items():
            save(ASSETS / f"siren-{name}{state}.webp", hung(box, *place), 80)
    save(ASSETS / "search-views/townhall.siren.webp", found(), 82)
