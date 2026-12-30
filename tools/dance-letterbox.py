"""The Mower's letterbox from near, before his shed (src/scenes/dance-letterbox.ts), made out of the game's own paintings.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/dance-letterbox.py

Writes to src/assets `letterbox-view.webp`, the box with its slot open and what is behind it, and what the scene lays on
it: `letterbox-flap.webp` and `letterbox-flap-up.webp`, the flap shut and lifted; `letterbox-corner.webp`, what the metal
kept of the ticket (hall-ticket.webp, tools/dance-hall.py); `letterbox-chalk.webp`, how the paint of the door takes chalk.

Nothing is painted anew. The box is the enamelled front of the relay set (plate_radio_set), its khaki turned to green
where it is not rust: its top is the lid, the bronze frame of its window the mouth of the slot, its clean metal, sewn, the
door and the flap. The lock and the hinges of the door are those of the letterbox among the week's photographs, those of
the flap the siren's box's. The plate is the blue of a padlock and the white of a dial, both enamel. Behind, out of focus:
the wall, the barrel, the pots and the lane of the road block, turned over so that their light comes from the left as it
does on the metal, the paving of the police yard, the timber of the shed's post, and Hugo's own letterbox from his yard.

The letters under the paint spell nothing, on purpose: the game never says the Mower's name.
"""
import cv2
import numpy as np
from PIL import Image

from retouch import ASSETS, INK, RAW, area, curve, ink, moved, over, quad, read, resized, save, sewn, shifted

SET = read(RAW / "plate_radio_set.png")
CLUES = read(ASSETS / "week-clues.webp")
SIREN = read(RAW / "siren-box.png")
RING = read(RAW / "search/ring-lock-dark.png")
DIAL = read(RAW / "search/scale-dial.png")
STREET = read(RAW / "plate_roadblock.png")[:, ::-1].copy()      # turned over: its light then comes from the left, as on the metal
STONES = read(RAW / "search/ground-police.png")
POST = read(RAW / "plate_shed_post.png")
YARD = read(RAW / "obj_props2.png")

VIEW = (1680, 714)
SHAPE = VIEW[::-1]
YY, XX = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32)
GREEN = (80, 106, 62)

# Where things are in the view.
CX = 690
BACK, EDGE, LIP, FOOT = 30, 136, 160, 650       # the lid: its far edge, its near one, the foot of its lip; the foot of the box
L, R = CX - 380, CX + 380                       # the front
LL, LR = CX - 406, CX + 406                     # the lid's near edge, wider than the front
BL, BR = CX - 340, CX + 340                     # and its far one
DL, DT, DR, DB = CX - 350, 184, CX + 350, 624   # the door
FL, FT, FR, FB = CX - 262, 232, CX + 262, 316   # the flap, shut
LIGHT = (150, 204, 194)                         # a worn edge of the green in the light


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def green(p, hold=(.27, .37)):
    """The khaki of the set turned to the green of the Mower; its rust and its bare edges keep their colour."""
    b, g, r = p[..., 0:1], p[..., 1:2], p[..., 2:3]
    light = .114 * b + .587 * g + .299 * r
    tr, tg, tb = GREEN
    tint = np.array([tb, tg, tr], np.float32) / (.114 * tb + .587 * tg + .299 * tr)
    return over(light * tint, p, step((r - g) / np.maximum(r, 1), *hold))


def even(p, reach=60):
    """The lamp of the shed taken off: every part of the piece as light as the rest."""
    light = p.mean(2)
    return p * (light.mean() / cv2.GaussianBlur(light, (0, 0), reach))[..., None]


def paint(width, height, seed):
    """A sheet of the set's cleanest metal."""
    return green(even(sewn(SET, ((955, 372, 1300, 588), (990, 560, 1232, 735)), height, width, 92, 26, seed, 900), 90))


def along(points, every):
    p = np.array(points, np.float64)
    far = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    s = np.linspace(0, far[-1], max(3, int(far[-1] / every)))
    return s, np.interp(s, far, p[:, 0]), np.interp(s, far, p[:, 1])


def hand(points, amount=.6, reach=60, seed=1):
    """A line as a hand draws it: never quite straight."""
    rng = np.random.default_rng(seed)
    s, x, y = along(points, 8)
    knots = max(3, int(s[-1] / reach))
    stray = lambda: np.interp(s, np.linspace(0, s[-1], knots), rng.normal(0, amount, knots))
    return list(zip(x + stray(), y + stray()))


def worn(picture, points, width=2, colour=LIGHT, strength=.8, least=.2, reach=22, seed=1):
    """An edge that catches the light: uneven, here and there rubbed out."""
    rng = np.random.default_rng(seed)
    s, x, y = along(points, 3)
    knots = max(3, int(s[-1] / reach))
    force = least + (1 - least) * np.clip(np.interp(s, np.linspace(0, s[-1], knots), rng.random(knots)) * 1.5 - .15, 0, 1)
    line = np.zeros(picture.shape[:2], np.float32)
    at = [(int(round(u * 16)), int(round(v * 16))) for u, v in zip(x, y)]
    for a, b, f in zip(at, at[1:], force):
        cv2.line(line, a, b, float(f), max(1, round(width)), cv2.LINE_AA, shift=4)
    return over(picture, colour, np.clip(cv2.GaussianBlur(line, (0, 0), .5), 0, 1)[..., None] * strength)


def rounded(l, t, r, b, q):
    a = np.radians(np.linspace(0, 90, 7))
    corner = lambda cx, cy, turn: [(cx + q * np.cos(v + turn), cy - q * np.sin(v + turn)) for v in a]
    return [*corner(r - q, t + q, 0), *corner(l + q, t + q, np.pi / 2), *corner(l + q, b - q, np.pi), *corner(r - q, b - q, 3 * np.pi / 2), (r, t + q)]


def placed(out, piece, mask, left, top, k=1., light=1., shadow=None):
    """A piece of a painting set down at (left, top), its shadow (dx, dy, softness, strength) under it."""
    put = [[k, 0, left], [0, k, top]]
    art, cut = moved(piece, put, VIEW), np.clip(moved(mask, put, VIEW), 0, 1)
    if shadow:
        *fall, strength = shadow
        out = out * (1 - strength * shifted(cut, *fall))
    return over(out, art * light, cut)


# ---- what is behind it

# The wall of the shed, its barrel and its pots, along the outside of their ink, in the painting of the street.
WALL = [(1170, 440), (1536, 440), (1536, 900), (1484, 900), (1478, 838), (1470, 800), (1458, 797), (1444, 790), (1440, 776), (1420, 777), (1417, 770), (1409, 752),
        (1403, 733), (1396, 730), (1384, 724), (1377, 712), (1371, 702), (1375, 694), (1369, 682), (1364, 677), (1372, 666), (1368, 659), (1360, 655), (1349, 660), (1344, 656),
        (1334, 660), (1324, 661), (1312, 657), (1308, 645), (1303, 633), (1296, 634), (1287, 632), (1281, 614), (1278, 600), (1272, 596), (1262, 600), (1246, 605), (1224, 607),
        (1202, 604), (1170, 604)]


def wall():
    """The shed under its window, and its outline. A car hid the foot of the barrel: its own staves, a little lower."""
    shape = STREET.shape[:2]
    out = STREET
    foot = area(shape, [(1190, 552), (1218, 556), (1240, 580), (1256, 578), (1272, 574), (1270, 590), (1262, 599), (1246, 604), (1224, 606), (1202, 603), (1194, 596)], .8)
    seen = area(shape, [(1222, 550), (1280, 550), (1280, 572), (1252, 582), (1232, 584), (1222, 576)], 2)
    out = over(out, np.roll(out, 34, 0) * .82, foot * (1 - seen))
    out = ink(out, [(1194, 590), (1204, 596), (1224, 599), (1246, 597), (1262, 592), (1270, 585)], 1.2, (30, 40, 60), .7)
    out = ink(out, [(1192, 572), (1194, 596), (1202, 603), (1224, 606.5), (1246, 604.5), (1262, 599.5), (1270, 590), (1273, 574)], 1.6, INK, .9)
    put = [[2, 0, 1070 - 1205 * 2], [0, 2, -470 * 2]]
    return moved(out, put, VIEW), np.clip(moved(area(shape, WALL, .7), put, VIEW), 0, 1)


# On the paving stones a centimetre goes this far along the wall, and away from it.
ALONG, AWAY = np.array([3.24, 2.50]), np.array([4.65, -1.52])


def closed(points):
    return curve([*points, points[0]])


# Shoes seen from above, the left one, toe forward: (across, forward) in centimetres, the sole and the heel.
HIS = (closed([(-.6, 29), (-3.6, 27.4), (-5.4, 22.6), (-5.2, 17.4), (-3.9, 12.2), (-3.4, 10.6), (.2, 10.2), (3.4, 10.8), (3.9, 14.6), (4.6, 20), (4.2, 25), (2.4, 28.2)]),
       closed([(-3.5, 7.6), (0, 8), (3.4, 7.6), (3.7, 4), (2.6, .9), (0, 0), (-2.7, .9), (-3.8, 4)]))
HERS = (closed([(.9, 24), (-1.3, 21.8), (-3.8, 17.4), (-4.1, 13.6), (-3, 9.6), (-2.2, 8), (.2, 7.7), (2.2, 8.2), (2.7, 11.6), (3.6, 15.4), (3.2, 19.6), (2.1, 22.6)]),
        closed([(-1.9, 4.2), (0, 4.6), (1.9, 4.2), (2, 1.6), (1.2, .1), (-1.2, .1), (-2, 1.6)]))


def chalk(out, points, pen, strength, seed):
    """A line of chalk: it takes on what stands up of the stone, and misses the rest."""
    light = out.mean(2)
    grain = light - cv2.GaussianBlur(light, (0, 0), 5)
    rng = np.random.default_rng(seed)
    grain = grain / grain.std() + cv2.GaussianBlur(rng.normal(0, 1, SHAPE).astype(np.float32), (0, 0), .9) * 1.6
    line = ink(np.zeros((*SHAPE, 1), np.float32), hand(points, .7, 26, seed), pen, (1,), 1, 1.1)
    return over(out, (214, 232, 240), line * (.30 + .70 * step(grain, -1.1, .5))[..., None] * strength)


def dancers(out):
    """The two pairs of shoes he drew to learn the steps, hers, and his, which he has nearly worn away: on two stones, face to face."""
    def pair(shoe, at, turn, ahead, strength, seed):
        nonlocal out
        for side in (-1, 1):
            splay = turn - side * .12
            for part in shoe:
                spot = [np.array(at) + k_across * ALONG + k_away * AWAY for k_across, k_away in
                        [(side * -u * np.cos(splay) + (v - 13) * np.sin(splay) + side * 7.6 * np.cos(turn) + ahead[side > 0] * np.sin(turn),
                          side * u * np.sin(splay) + (v - 13) * np.cos(splay) - side * 7.6 * np.sin(turn) + ahead[side > 0] * np.cos(turn)) for u, v in part]]
                out = chalk(out, spot, 6, strength, seed)
                seed += 1
    pair(HIS, HIS_AT, 0, (4, -4), .52, 3)
    pair(HERS, HERS_AT, np.pi, (0, 0), 1, 23)
    return out


HIS_AT, HERS_AT = (1190, 482), (1352, 424)


def stones():
    """The paving under the window, turned so that its joints run along the wall."""
    k, turn = 1.45, np.radians(20)
    c, s = np.cos(turn) * k, np.sin(turn) * k
    put = [[c, -s, 778], [s, c, 78]]
    return moved(STONES, put, VIEW) * np.array([1.18, 1.16, 1.12]), np.clip(moved(np.ones((*STONES.shape[:2], 1), np.float32), put, VIEW), 0, 1)


def own_box(out, x, y, k):
    """Hugo's letterbox, as it stands in his yard: the foot of its post at (x, y)."""
    piece = YARD[670:1200, 800:1040]
    pink = (np.abs(piece - np.array([255, 0, 255])).sum(2) < 190).astype(np.uint8)
    cut = 1 - cv2.dilate(cv2.morphologyEx(pink, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), np.ones((3, 3), np.uint8)).astype(np.float32)[..., None]
    rows, columns = np.where(cut[..., 0] > .5)
    foot = columns[rows > rows.max() - 30].mean(), rows.max()
    return placed(out, piece, cut, x - foot[0] * k, y - foot[1] * k, k, np.array([1., 1.02, 1.05]), (8, 3, 4, .45))


def lane():
    """The lane, with the field and the gate. Whoever stood in it is behind the box; under the box, the dust of the shed's door."""
    k = 1.25
    out = moved(STREET, [[k, 0, -215 * k], [0, k, -60 * k]], VIEW)
    dust = np.zeros_like(out)
    dust[560:, 380:1220] = POST[826:826 + SHAPE[0] - 560, 100:940] * np.array([1.22, 1.06, .98])
    out = over(out, dust, step(XX + 26 * np.sin(YY / 17) + 14 * np.sin(YY / 7), 400, 520)[..., None] * step(YY, 590, 640)[..., None])
    return own_box(out, 150, 440, .36)


def behind(far=2.2, near=1.0):
    """All that stands behind the box, out of focus: the farther, the softer."""
    soft = lambda p, by: cv2.GaussianBlur(p, (0, 0), by)
    shed, cut = wall()
    floor, there = stones()
    floor = dancers(floor)
    floor = floor * (1 - .5 * shifted(cut, 8, 14, 9))
    floor = over(soft(floor, near * 1.5), soft(floor, near), step(YY, 300, 560)[..., None])
    # The paving ends in the dust, under the box.
    edge = [(1040, 150), (1010, 560), (962, 628), (930, 650), (905, 690), (880, 740)]
    there = there * area(SHAPE, [*hand(edge, 5, 24, 5), (1700, 740), (1700, 100)], 2)
    left = lane()
    left = left * (1 - .5 * shifted(there, -7, 5, 5))
    left = over(soft(left, far), soft(left, near), step(YY, 600, 690)[..., None])
    right = over(over(left, floor, soft(there, near)[..., None]), soft(shed, far * .8), soft(cut, far * .5)[..., None])
    return over(left, right, step(XX, 930, 1010)[..., None] * step(YY, 60, 0)[..., None] + step(XX, 800, 860)[..., None] * step(YY, 0, 60)[..., None])


def post(out, wide=172):
    """What the box stands on: the timber of the shed's own post, out of its lamplight."""
    k, left = wide / 354, CX - wide / 2
    timber = moved(POST * np.array([1.16, .97, .84]), [[k, 0, left - 612 * k], [0, k, FOOT - 4]], VIEW)
    cut = area(SHAPE, [(left, FOOT - 30), (left + wide, FOOT - 30), (left + wide + 1, SHAPE[0] + 4), (left - 1, SHAPE[0] + 4)], .6)
    out = out * (1 - .35 * shifted(cut, 26, 10, 14))
    out = over(out, timber * (1 - .62 * step(YY, FOOT + 46, FOOT))[..., None] * (1.12 - .34 * step(XX, left, left + wide))[..., None], cut)
    for x in (left, left + wide):
        out = ink(out, hand([(x, FOOT - 8), (x, SHAPE[0] + 4)], .6, 40, int(x)), 2.8, INK, .95, .5)
    return out


# ---- the box

def slot(out):
    """The frame of the set's window, made longer and lower."""
    pad = 12
    window = SET[387 - pad:545 + pad, 493 - pad:926 + pad]
    window = window[np.r_[0:58, len(window) - 60:len(window)]]
    window = np.hstack([window[:, :250], window[:, 166:]])
    h, w = window.shape[:2]
    bronze = area((h, w), rounded(pad - 2, pad - 2, w - pad + 2, h - pad + 2, 16), .8)
    return placed(out, over(green(window), window, bronze), area((h, w), rounded(7, 7, w - 7, h - 7, 16), 2.6), CX - w / 2, 226 - pad)


def flap_hinge(out, x, y):
    piece = SIREN[418:474, 362:458]
    cut = area(piece.shape, [(7, 8), (12, 6), (80, 5.5), (86, 8), (86.5, 29), (88, 33), (87, 47), (84, 49), (10, 50), (6, 48), (5, 34), (6.5, 30)], .6)
    return placed(out, piece, cut, x, y, 1, 1.05, (4, 6, 3.4, .55))


def door_hinge(out, x, y):
    piece = CLUES[286:350, 570:596]
    cut = area(piece.shape, [(6, 5), (18, 4), (20, 6), (20, 58), (18, 61), (7, 61), (5, 58)], .5)
    return placed(out, green(piece * np.array([.80, .98, 1.02]), (.10, .24)), cut, x, y, 1.12, 1.05, (4, 5, 2.4, .55))


def lock(out, x, y, k=1.28):
    piece, cx, cy = CLUES[335:383, 752:806], 26.3, 23.8
    turn = np.radians(np.linspace(0, 360, 60))
    cut = area(piece.shape, list(zip(cx + 18.2 * np.cos(turn), cy + 18 * np.sin(turn))), .5)
    return placed(out, piece, cut, x - cx * k, y - cy * k, k, np.array([.96, 1., 1.04]), (4, 6, 3, .6))


def sunlit(out):
    """The sun that comes through the leaves onto the paving comes onto the box as well, less where he wrote."""
    light = cv2.GaussianBlur(STONES.mean(2), (0, 0), 1.6)
    spots = moved(step(light, 128, 158)[..., None].astype(np.float32), [[1.9, 0, 230], [0, 1.9, 120]], VIEW)
    front = area(SHAPE, [(L + 4, LIP + 24), (R - 4, LIP + 24), (R - 4, FOOT - 6), (L + 4, FOOT - 6)], 3)
    word = np.exp(-(((XX - CX - 20) / 190) ** 2 + ((YY - 440) / 62) ** 2) ** 2)
    spots = cv2.GaussianBlur(np.clip(spots, 0, 1), (0, 0), 1)[..., None] * front * (.8 - .55 * word[..., None])
    return out * (1 + spots * (np.array([.92, 1.12, 1.24]) * 1.30 - 1))


LEAF = [(138, 2.5), (143, 6), (150, 8), (156, 9), (161, 11), (162.6, 9.6), (164, 13), (169.5, 14.8), (175, 13), (179, 8.6), (181, 5.4), (182.5, 6), (183.5, 8.4), (189, 6), (195, 4.4), (202, 2.4),
        (203, 4), (200, 8), (201, 12), (198.6, 15.4), (194, 20.6), (201, 21), (209.4, 21), (210.6, 23.6), (216, 25), (221, 28.4), (228.6, 30.4), (226, 32), (221, 32.4), (218, 35),
        (212.6, 35), (210.6, 38.6), (204, 38), (199, 37.6), (201, 42), (203, 46.6), (207.4, 51.6), (204, 53), (196, 52), (189, 50.6), (185, 50), (182.6, 53), (180, 57.6), (178, 57.6),
        (176.6, 51), (173, 46), (170.5, 41.4), (167, 43), (163.6, 46.2), (156, 49), (152, 51.6), (150.4, 50.6), (150, 46), (146, 44), (139, 42.6), (135.6, 41), (139, 38), (144, 34.6),
        (147.6, 31), (155, 29), (155.4, 26.4), (150, 23.6), (147, 19), (146.8, 14), (142, 9), (137.6, 4)]


def fallen(out):
    """A leaf that has just come down on the lid."""
    k, turn = 1.12, np.radians(-9)
    c, s = np.cos(turn) * k, np.sin(turn) * k
    put = [[c, -s, 872 - 182 * c + 29 * s], [s * .86, c * .86, 84 - 182 * s * .86 - 29 * c * .86]]
    cut = np.clip(moved(area(STONES.shape[:2], LEAF, .5), put, VIEW), 0, 1)
    out = out * (1 - .55 * shifted(cut, 5, 6, 2.6) * (YY < EDGE)[..., None])
    return over(out, moved(STONES, put, VIEW) * np.array([1.02, 1.12, 1.12]), cut)


def box(out):
    """The box without its flap, laid on the view behind it."""
    wide = R - L
    front = paint(wide, FOOT - LIP, 7)
    front[:79] = over(front[:79], green(SET[305:384, 476:476 + wide]), step(np.arange(79), 78, 44)[:, None, None])
    front[-30:] = over(front[-30:], green(even(SET[738:768, 480:480 + wide])), step(np.arange(30), 0, 10)[:, None, None])
    sheet = np.zeros_like(out)
    sheet[LIP:FOOT, L:R] = front
    body = area(SHAPE, [(L, LIP - 4), (R, LIP - 4), (R - 1, FOOT - 8), (R - 9, FOOT), (L + 9, FOOT), (L + 1, FOOT - 8)], .5)
    out = over(out, sheet * (1.18 - .34 * step(XX, L, R) - .18 * step(YY, 460, FOOT))[..., None], body)
    # The door: its groove is dark on the side of the light, and lit on the other.
    groove = np.array(hand(rounded(DL, DT, DR, DB, 9), .7, 60, 4))
    out = ink(out, groove, 3.4, (18, 24, 22), .92, .5)
    turns = (groove[:, 1] > DB - 14) | (groove[:, 0] > DR - 14) & (groove[:, 1] > DT + 12)
    out = worn(out, groove[turns] + np.where(groove[turns] > (DR - 14, DB - 14), 3.1, 0), least=.1, reach=26, seed=8)
    beside = (groove[:, 0] < DL + 12) & (groove[:, 1] > DT + 20) & (groove[:, 1] < DB - 10)
    out = worn(out, groove[beside] + (3.3, 0), strength=.5, least=.1, seed=9)
    out = out * (1 - .60 * area(SHAPE, [(L - 10, LIP - 10), (R + 10, LIP - 10), (R + 10, LIP + 27), (L + 26, LIP + 27), (L - 10, LIP + 14)], 5) * body)
    # The lid and its lip.
    wide = LR - LL
    lid = np.zeros_like(out)
    lid[BACK:EDGE + 1, LL:LR] = green(even(SET[181:293, 478:478 + wide], 70))[-(EDGE + 1 - BACK):]
    out = over(out, lid * (1.46 - .26 * step(XX, LL, LR))[..., None] + 6, area(SHAPE, [(BL, BACK), (BR, BACK), (LR, EDGE), (LL, EDGE)], .5))
    lid[EDGE:LIP, LL:LR] = green(SET[291:291 + LIP - EDGE, 478:478 + wide])
    out = over(out, lid * (1.14 - .20 * step(XX, LL, LR))[..., None], area(SHAPE, [(LL, EDGE), (LR, EDGE), (LR, LIP - 5), (LR - 5, LIP), (LL + 5, LIP), (LL, LIP - 5)], .5))
    for i, line in enumerate(([(LL, EDGE), (BL, BACK), (BR, BACK), (LR, EDGE)],
                              [(LL, EDGE), (LL, LIP - 5), (LL + 5, LIP), (LR - 5, LIP), (LR, LIP - 5), (LR, EDGE)],
                              [(L, LIP), (L + 1, FOOT - 8), (L + 9, FOOT), (R - 9, FOOT), (R - 1, FOOT - 8), (R, LIP)])):
        out = ink(out, hand(line, .6, 70, 20 + i), 3.2, INK, .96, .5)
    out = worn(out, hand([(L + 3.6, LIP + 34), (L + 4.6, FOOT - 12)], .5, 60, 30), strength=.85, seed=3)
    out = worn(out, [(LL + 3, EDGE - 3), (BL + 3, BACK + 3)], colour=(170, 214, 214), least=.3, seed=5)
    out = slot(out)
    for x in (FL + 62, FR - 158):
        out = flap_hinge(out, x, FT - 48)
    for y in (DT + 60, FOOT - 154):
        out = door_hinge(out, DL - 14, y)
    return lock(out, DR - 52, 430)


# ---- his name, his number

ARC = lambda cx, cy, rx, ry, a, b, n=14: [(cx + rx * np.cos(t), cy - ry * np.sin(t)) for t in np.radians(np.linspace(a, b, n))]
STROKES = {
    "M": (.86, [[(0, 1), (0, 0), (.43, .62), (.86, 0), (.86, 1)]]),
    "E": (.56, [[(.56, 0), (0, 0), (0, 1), (.56, 1)], [(0, .48), (.44, .48)]]),
    "R": (.62, [[(0, 1), (0, 0), (.3, 0), *ARC(.33, .25, .26, .25, 90, -90), (0, .5)], [(.3, .5), (.62, 1)]]),
    "L": (.52, [[(0, 0), (0, 1), (.52, 1)]]),
    "I": (.0, [[(0, 0), (0, 1)]]),
    "N": (.66, [[(0, 1), (0, 0), (.66, 1), (.66, 0)]]),
    "D": (.64, [[(0, 0), (0, 1), (.2, 1), *ARC(.22, .5, .42, .5, -90, 90), (0, 0)]]),
    "O": (.70, [ARC(.35, .5, .35, .5, 0, 360, 30)]),
    "U": (.62, [[(0, 0), (0, .68), *ARC(.31, .68, .31, .32, 180, 360), (.62, 0)]]),
    "T": (.60, [[(0, 0), (.6, 0)], [(.3, 0), (.3, 1)]]),
}


def letters(text, top, size, pen, gap, wear, seed):
    """Raised letters under a coat too many: what is left of their strokes."""
    rng = np.random.default_rng(seed)
    wide = sum(STROKES[c][0] * size + gap for c in text) - gap
    out, x = np.zeros((*SHAPE, 1), np.float32), CX - wide / 2
    for c in text:
        width, strokes = STROKES[c]
        dy, lean = rng.normal(0, .7), rng.normal(0, .012)
        for s in strokes:
            out = ink(out, [(x + (u + lean * (1 - v)) * size, top + dy + v * size) for u, v in s], pen, (1,), 1, .9)
        x += width * size + gap
    coat = cv2.GaussianBlur(rng.normal(0, 1, SHAPE).astype(np.float32), (0, 0), 7)
    return out * step(coat / coat.std(), wear - .35, wear + .55)[..., None]


def raised(out, mask):
    """A relief under the paint: lit where it turns to the light, dark on its other side."""
    soft = cv2.GaussianBlur(mask, (0, 0), .9)
    slope = ((cv2.Sobel(soft, cv2.CV_32F, 1, 0) * .62 + cv2.Sobel(soft, cv2.CV_32F, 0, 1) * .78) / 2.4)[..., None]
    out = out * (1 + .10 * soft[..., None]) * (1 - .20 * shifted(mask, 3, 4, 2.2) * (1 - soft[..., None]))
    out = over(out, (160, 214, 196), np.clip(slope * 1.5, 0, .85))
    return over(out, (18, 26, 22), np.clip(-slope * 1.9, 0, .9))


def flap(text="LTIRNUEDLM", wear=-.1, seed=11):
    """The flap, shut: the picture and its outline, in the view."""
    w, h, q = FR - FL, FB - FT, 11
    out = np.zeros((*SHAPE, 3), np.float32)
    out[FT:FB, FL:FR] = over(paint(w, h, 23), green(even(SET[291:291 + h, 700:700 + w])), step(np.arange(h), 60, 26)[:, None, None])
    out = out * (1.36 - .30 * step(XX, FL, FR) - .12 * step(YY, FT + 20, FB))[..., None]
    out = raised(out, letters(text, FT + 24, 40, 7, 13, wear, seed))
    # Its foot is rolled, to be taken with a finger.
    out = worn(out, [(FL + q, FB - 4), (FR - q, FB - 4)], 3, (150, 208, 196), .9, .3, 20, 31)
    out = ink(out, hand([(FL + 6, FB - 9), (FR - 6, FB - 9)], .4, 60, 32), 1.6, (24, 34, 28), .65, .6)
    out = worn(out, [(FL + 3.4, FT + 6), (FL + 3.4, FB - q)], reach=18, seed=33)
    line = [(FL, FT), (FR, FT), (FR, FB - q), (FR - 3, FB - 4), (FR - q, FB), (FL + q, FB), (FL + 3, FB - 4), (FL, FB - q), (FL, FT)]
    out = ink(out, line, 3, INK, .95, .5)
    return out, area(SHAPE, [(x + (1.6 if x > CX else -1.6), y + (1.6 if y > FT + 20 else -1.6)) for x, y in line[:-1]], .4)


def number(out, left, top, w=92, h=66, seed=3):
    """« 12 » in enamel: the blue of a painted lock, the white of the enamel dial of a pair of scales, the iron of the set where it is chipped."""
    k = 4                                       # worked on larger, then taken down
    big = lambda p: resized(p, w * k, h * k)
    f = lambda points: [(x * k, y * k) for x, y in points]
    blue = big(sewn(RING, [(26, 80, 112, 120), (26, 118, 78, 166), (26, 166, 112, 218)], h, w, 24, 8, seed, 500) * np.array([1.05, .92, .78]))
    white = big(sewn(DIAL, [(200, 165, 420, 240)], h, w, 30, 10, seed, 500))
    m = np.zeros((h * k, w * k, 1), np.float32)
    pen = lambda m, points, width: ink(m, f(points), width * k, (1,), 1, 1.6)
    t, b, one, two = 15, h - 15, w * .335, w * .655
    for points, width in [(rounded(5.5, 5.5, w - 5.5, h - 5.5, 6), 1.7),
                          ([(one - 9, t + 8.5), (one - 1, t + 1.5), (one + .6, t + 1.5), (one + .6, b)], 6.6), ([(one - 8, b - 1), (one + 9, b - 1)], 3.6),
                          (curve([(two - 10.5, t + 10), (two - 7.5, t + 3.8), (two, t + 1.6), (two + 7.6, t + 4.6), (two + 9, t + 11.5), (two + 5, t + 19), (two - 4, t + 27), (two - 10.5, b - 2.6)]), 6.2),
                          ([(two - 12, b - 2.4), (two + 11.5, b - 2.4)], 5.4)]:
        m = pen(m, points, width)
    rng = np.random.default_rng(seed)
    grain = lambda reach: (lambda g: g / g.std())(cv2.GaussianBlur(rng.normal(0, 1, (h * k, w * k)).astype(np.float32), (0, 0), reach))
    m = m * (1 - .7 * step(grain(5), 1.5, 2.1)[..., None])
    p = over(blue, white, m)
    # The sky on it.
    gy, gx = np.mgrid[0:h * k, 0:w * k].astype(np.float32) / k
    across = gx + gy * .9
    p = p + (30 * np.exp(-((across - 34) / 11) ** 2) + 15 * np.exp(-((across - 56) / 5) ** 2))[..., None] * np.array([1.05, 1., .92])
    # Chipped at two corners, down to the iron.
    near = lambda x, y, reach: np.exp(-(np.hypot(gx - x, gy - y) / reach) ** 2)
    chip = step(grain(9) * .34 + 1.5 * near(w - 4, h - 5, 15) + 1.3 * near(2, 6, 10), .86, .98)[..., None]
    rust = big(sewn(SET, [(1040, 706, 1300, 742)], h, w, 24, 8, 5, 400)).mean(2, keepdims=True) * np.array([.42, .58, .92])
    p = over(p, (222, 232, 236), np.clip(cv2.GaussianBlur(chip, (0, 0), 1.3 * k)[..., None] * 1.8, 0, 1) * .55)
    p = over(p, rust * .8, chip)
    p = ink(p, f([(8, h - 2.6), (w - 8, h - 2.6), (w - 2.8, h - 8), (w - 2.8, 8)]), 2.2 * k, (40, 30, 22), .6, 2)
    p = ink(p, f([(3, h - 9), (3, 8), (8, 3), (w - 9, 3)]), 1.6 * k, (236, 226, 206), .55, 2)
    p = ink(p, f(rounded(1.5, 1.5, w - 1.5, h - 1.5, 7)), 2.4 * k, INK, .95, 1.6)
    return placed(out, resized(p, w, h), resized(area(p.shape, f(rounded(.6, .6, w - .6, h - .6, 8)), 1.6), w, h), left, top, 1, 1, (3, 5, 3, .6))


def lifted(shut):
    """The flap up, seen from above it: its face to the sky, its rolled foot towards us."""
    reach, out_by = 32, 11
    near = [(FL - out_by, FT + reach), (FR + out_by, FT + reach)]
    art = quad(shut * 1.30 + 6, [(FL, FT), (FR, FT), (FR, FB - 6), (FL, FB - 6)], [(FL, FT), (FR, FT), near[1], near[0]], VIEW)
    cut = area(SHAPE, [(FL, FT), (FR, FT), near[1], (near[1][0], near[1][1] + 5), (near[1][0] - 5, near[1][1] + 9), (near[0][0] + 5, near[1][1] + 9), (near[0][0], near[0][1] + 5), near[0]], .5)
    # The roll of its foot, from its lit back to its shaded underside.
    along_ = np.clip((YY - near[0][1]) / 9, 0, 1)[..., None]
    roll = over(np.zeros_like(art) + np.array(LIGHT) * .92, np.array([44, 66, 52.]), along_)
    grain = (paint(VIEW[0], 12, 41).mean(2, keepdims=True) / 80)
    roll[FT + reach - 1:FT + reach + 11] *= np.clip(grain, .55, 1.35)
    art = over(art, roll, (YY > near[0][1] - .5)[..., None] * 1.)
    art = ink(art, hand([near[0], near[1]], .4, 60, 41), 1.4, (30, 44, 36), .6, .5)
    line = [(FL, FT), near[0], (near[0][0], near[0][1] + 5), (near[0][0] + 5, near[0][1] + 9), (near[1][0] - 5, near[1][1] + 9), (near[1][0], near[1][1] + 5), near[1], (FR, FT), (FL, FT)]
    return ink(art, line, 3, INK, .95, .5), cut


def torn():
    """The corner of the ticket that stayed on the metal: its flower, its frame, and the white of the paper where it tore."""
    ticket = np.asarray(Image.open(ASSETS / "hall-ticket.webp").convert("RGB")).astype(np.float32)[..., ::-1]
    shape = ticket.shape[:2]
    rng = np.random.default_rng(12)
    rip = [(700, 330), (742, 318), (762, 286), (800, 292), (822, 262), (858, 274), (884, 246), (922, 252), (960, 226)]
    s, x, y = along(rip, 7)
    rip = list(zip(x + rng.normal(0, 3, len(s)), y + rng.normal(0, 4, len(s))))
    low = [(958, 474), (900, 476), (820, 474), (752, 478), (738, 452), (716, 430), (722, 398), (704, 372)]
    s, x, y = along([low[3], *low[4:], rip[0]], 7)
    side = list(zip(x + rng.normal(0, 3, len(s)), y + rng.normal(0, 3, len(s))))
    whole = area(shape, [*rip, *low[:4], *side], .8)
    back = lambda points, dx, dy: [(px + dx + rng.normal(0, 2), py + dy + rng.normal(0, 2)) for px, py in points]
    printed = area(shape, [*back(rip, 2, 11), *low[:4], *back(side, 11, -1)], 1)
    paper = over(np.array([206, 214, 238.]) * (ticket.mean(2, keepdims=True) / ticket.mean()), ticket, printed)
    return paper, whole


def caught(paper, whole):
    """That corner where it hangs, on the rim of the slot, its torn edge still in the mouth."""
    k, turn = .49, np.radians(7)
    c, s = np.cos(turn) * k, np.sin(turn) * k
    put = [[c, -s, 880 - 830 * c + 360 * s], [s, c, 334 - 830 * s - 360 * c]]
    return moved(paper, put, VIEW), np.clip(moved(whole, put, VIEW), 0, 1)


# ---- what the scene lays on the view, each with the shadow it casts on what is under it

def piece(name, art, cut, shade, crop):
    l, t, r, b = crop
    art, cut, shade = (part[t:b, l:r] for part in (art, cut, shade))
    alpha = cut + shade * (1 - cut)
    save(ASSETS / f"letterbox-{name}.webp", art * cut / np.maximum(alpha, 1e-3), 88, alpha)


if __name__ == "__main__":
    view = fallen(sunlit(number(box(post(behind())), DL + 22, 352)))
    save(ASSETS / "letterbox-view.webp", view, 86)
    shut, cut = flap()
    piece("flap", shut, cut, .55 * shifted(cut, 5, 9, 5), (FL - 12, FT - 6, FR + 28, FB + 28))
    up, cut = lifted(shut)
    fall = area(SHAPE, [(FL - 4, FT), (FR + 26, FT), (FR + 30, FB + 18), (FL + 12, FB + 18)], 9)
    mouth = area(SHAPE, [(FL, FT), (FR + 10, FT), (FR + 10, FT + 62), (FL, FT + 62)], 6)
    piece("flap-up", up, cut, 1 - (1 - .42 * fall) * (1 - .5 * mouth), (FL - 28, FT - 6, FR + 60, FB + 48))
    scrap, cut = caught(*torn())
    piece("corner", scrap, cut, .5 * shifted(cut, 5, 7, 4), (800, 262, 972, 420))
    # How the metal takes the chalk, where he wrote: what stands up of its paint.
    l, t, r, b = 430, 370, 950, 510
    light = view.mean(2)
    grain = (light - cv2.GaussianBlur(light, (0, 0), 5))[t:b, l:r]
    grain = grain / grain.std() + cv2.GaussianBlur(np.random.default_rng(4).normal(0, 1, grain.shape).astype(np.float32), (0, 0), .9) * 1.6
    # In sixteen steps: the file is half as heavy, and nobody sees them.
    save(ASSETS / "letterbox-chalk.webp", np.full((b - t, r - l, 3), 255.), 80, np.round((.30 + .70 * step(grain, -1.1, .5)) * 15)[..., None] / 15)
