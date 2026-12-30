#!/usr/bin/env python3
"""The close-ups of the village hall (src/scenes/dance-hall.ts), all cut from its one painting, src/assets/band-hall.webp.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/dance-hall.py [part ...]

Everything goes to src/assets.

    desk     hall-desk.webp, hall-fader.webp   the mixing desk with its three slots free, and the cap of a fader
    cleared  hall-cleared.webp                 what the lamp rack hides, laid over the painting once it is in the wagon
    wall     hall-wall.webp                    the wall behind the poster, laid over the painting while it is in the hand
    lamps    hall-lamps.webp, hall-lamp-*.webp the rack from near, its four lamps out, and the light each one adds to it
    papers   hall-poster.webp, hall-poster-back.webp, hall-complaint.webp, hall-folded.webp, hall-ticket.webp,
             hall-stub.webp, hall-corner.webp, hall-print.webp, hall-crayon.webp
                                               what is pinned to the wall, on the sheets of the other papers of the game
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'src' / 'assets'
RNG = np.random.default_rng(2009)


def read(name):
    return np.asarray(Image.open(ASSETS / f'{name}.webp').convert('RGB')).astype(np.float32)


def write(name, picture, quality=86):
    picture = np.clip(picture, 0, 255).astype(np.uint8)
    Image.fromarray(picture).save(ASSETS / f'{name}.webp', quality=quality, method=6)
    print(name, picture.shape[1], picture.shape[0], (ASSETS / f'{name}.webp').stat().st_size // 1024, 'kB')


def crisp(picture, scale):
    """Enlarge a piece of the painting: its drawing stays sharp, its flat parts keep the painting's own grain."""
    h, w = (round(n * scale) for n in picture.shape[:2])
    picture = cv2.bilateralFilter(np.clip(picture, 0, 255).astype(np.uint8), 5, 16, 1.1).astype(np.float32)
    big = np.clip(cv2.resize(picture, (w, h), interpolation=cv2.INTER_LANCZOS4), 0, 255).astype(np.uint8)
    drawn = cv2.bilateralFilter(big, 0, 14, 1.4)
    for _ in range(3):
        grey = cv2.cvtColor(drawn, cv2.COLOR_RGB2GRAY)
        eigen = cv2.cornerEigenValsAndVecs(grey, 5, 3).reshape(h, w, 3, 2)
        x, y = eigen[:, :, 1, 0], eigen[:, :, 1, 1]
        soft = cv2.GaussianBlur(grey.astype(np.float32), (0, 0), 1.1)
        across = (x * x * cv2.Sobel(soft, cv2.CV_32F, 2, 0) + 2 * x * y * cv2.Sobel(soft, cv2.CV_32F, 1, 1)
                  + y * y * cv2.Sobel(soft, cv2.CV_32F, 0, 2))
        shocked = np.where((across < 0)[..., None], cv2.dilate(drawn, None), cv2.erode(drawn, None))
        drawn = ((drawn.astype(np.uint16) + shocked) // 2).astype(np.uint8)
    lines = np.sqrt(np.maximum(cv2.cornerEigenValsAndVecs(cv2.cvtColor(big, cv2.COLOR_RGB2GRAY).astype(np.float32), 5, 3)[:, :, 0], 0))
    low, high = np.percentile(lines, (45, 88))
    line = .75 * cv2.GaussianBlur(np.clip((lines - low) / (high - low), 0, 1), (0, 0), 1.5)[..., None]
    big = big.astype(np.float32)
    grain = big + .6 * (big - cv2.GaussianBlur(big, (0, 0), 1.6))
    return np.clip(grain * (1 - line) + drawn * line, 0, 255).astype(np.float32)


def filled(shape, outline, feather=0.):
    """A soft mask of an outline, 0 to 1, drawn at four times its size."""
    big = np.zeros((shape[0] * 4, shape[1] * 4), np.uint8)
    cv2.fillPoly(big, [np.round(np.asarray(outline, np.float32) * 4).astype(np.int32)], 255)
    mask = cv2.resize(big, (shape[1], shape[0]), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    return cv2.GaussianBlur(mask, (0, 0), feather) if feather else mask


def lay(under, over, mask):
    return under * (1 - mask[..., None]) + over * mask[..., None]


def cover(picture, outline, offset, grow=5, feather=2.):
    """Hide what an outline holds under what the painting shows `offset` pixels away."""
    mask = cv2.dilate(filled(picture.shape, outline), np.ones((2 * grow + 1,) * 2))
    away = cv2.warpAffine(picture, np.float32([[1, 0, -offset[0]], [0, 1, -offset[1]]]), picture.shape[1::-1], borderMode=cv2.BORDER_REPLICATE)
    return lay(picture, away, cv2.GaussianBlur(mask, (0, 0), feather))


# --- The desk --------------------------------------------------------------------------------------------------------
# Everything below is in pixels of the close-up: twice those of the painting, from this corner of it.
DESK = (0, 575, 840, 357)
# Where each slot starts and ends on the panel.
SLOTS = {'F': ((404, 460), (566, 632)), 'I': ((605, 412), (766, 560)), 'J': ((664, 400), (822, 548)),
         'K': ((720, 386), (876, 532)), 'L': ((774, 372), (926, 520)), 'M': ((822, 364), (974, 508))}
CAPS = {'F': [(500, 579), (506, 564), (541, 552), (548, 560), (557, 577), (575, 595), (575, 613), (538, 626), (517, 606)],
        'I': [(669, 474), (678, 456), (709, 448), (716, 460), (725, 471), (741, 484), (741, 506), (704, 515), (687, 501), (671, 482)],
        'K': [(815, 483), (820, 470), (850, 460), (857, 469), (865, 484), (883, 497), (883, 518), (855, 526), (836, 513), (816, 494)],
        'M': [(882, 428), (889, 413), (916, 404), (922, 415), (929, 427), (950, 441), (950, 461), (925, 468), (900, 451), (884, 438)]}
# Where the slot is under the middle of a cap, from level 0 to level 5 (src/scenes/hall-desk.ts moves it between the two).
TRAVEL = {'F': ((542, 606), (434, 492)), 'I': ((744, 540), (633, 438)), 'M': ((953, 488), (849, 390))}
MIX = (3, 2, 4)  # src/core/band.ts
CAP = (490, 543, 100)  # the square cut about the nearest cap; the slot is under its middle at (538, 602)
# The middle of each strip of tape.
TAPES = ((377, 424), (577, 378), (793, 330))
# Along the strip of tape, where the panel's own marks run.
ALONG = np.float32([.977, -.213])


def desk():
    x, y, w, h = DESK
    picture = crisp(read('band-hall')[y:y + h, x:x + w], 2)
    whole = picture.copy()
    # The caps are lifted off; a shadow goes with each.
    shade = lambda cap: cap + [(cap[-3][0] + 44, cap[-3][1] + 10)]
    picture = cover(picture, shade(CAPS['K']), (-72, -68), 8)
    picture = cover(picture, shade(CAPS['M']), (-134, -9), 8)
    picture = cover(picture, shade(CAPS['I']), (64, -72), 8)
    picture = cover(picture, shade(CAPS['F']), (-85, -90), 9)
    # Two slots were painted broken in the middle. They take the whole one beside them.
    for slot in 'IJ':
        picture = slotted(picture, SLOTS['K'], SLOTS[slot])
    # The needles rest at the left of their dials: the scene moves its own.
    for x0, y0, x1, y1 in ((271, 131, 317, 162), (463, 108, 502, 137), (629, 87, 665, 116)):
        line = np.zeros(picture.shape[:2], np.uint8)
        cv2.line(line, (x0, y0), (x1, y1), 255, 6, cv2.LINE_AA)
        picture = cv2.inpaint(np.clip(picture, 0, 255).astype(np.uint8), (line > 40).astype(np.uint8), 5, cv2.INPAINT_TELEA).astype(np.float32)
        picture += (cv2.GaussianBlur(line, (0, 0), 1) / 255.)[..., None] * RNG.normal(0, 5, picture.shape[:2])[..., None]
    # A white cap goes on the slot the second red one is taken from: three reds stand apart, a hand wide between them.
    white, onto = CAPS['I'], np.float32([[1, 0, 145], [0, 1, 11]])
    moved = [(x + 145, y + 11) for x, y in white]
    picture = picture * (1 - .6 * filled(picture.shape, [(x + 9, y + 12) for x, y in moved], 4)[..., None])
    picture = lay(picture, cv2.warpAffine(whole, onto, picture.shape[1::-1]), filled(picture.shape, moved, .5))
    # The names of the instruments go on tape above the three slots; what is written on it is the page's.
    paper = read('paper-delivery-slip')[90:190, 760:1100]
    paper = cv2.GaussianBlur(paper, (0, 0), 6) + 2.6 * (paper - cv2.GaussianBlur(paper, (0, 0), 6))
    paper = (paper * .55 + np.float32([222, 190, 146]) * .45) * .97
    for x, y in TAPES:
        picture = stuck(picture, [(x - 62, y - 3), (x + 50, y - 27), (x + 66, y + 7), (x - 46, y + 31)], paper)
    for slot, level in zip('FIM', MIX):
        picture = crayoned(picture, groove(slot, level))
    # One cap serves the three slots: the nearest one, with the shadow it throws on the panel.
    x, y, side = CAP
    outline = np.float32(CAPS['F'])
    cap = filled(whole.shape, outline, .6)
    shadow = .62 * filled(whole.shape, outline + (10, 13), 4.5) * (1 - cap)
    cut = np.dstack([whole * cap[..., None] / np.maximum(cap + shadow, 1e-3)[..., None], (cap + shadow) * 255])[y:y + side, x:x + side]
    write('hall-desk', picture, 82)
    write('hall-fader', cut, 90)
    return picture, cut


def groove(slot, level):
    """Where the line across the top of a cap is seen when the cap stands at a level."""
    start, end = (np.float32(point) for point in TRAVEL[slot])
    return start + (end - start) * level / 5 + np.float32([0, -21])


def slotted(picture, shown, wanted):
    """Cut one slot of the panel on the model of another."""
    across = 11 * ALONG
    ends = lambda slot: np.float32([slot[0], slot[1], slot[0] + across])
    turned = cv2.warpAffine(picture, cv2.getAffineTransform(ends(np.float32(shown)), ends(np.float32(wanted))), picture.shape[1::-1], flags=cv2.INTER_CUBIC)
    (x0, y0), (x1, y1) = wanted
    band = [(x0 - 11, y0 - 1), (x0 + 9, y0 - 5), (x1 + 11, y1), (x1 - 9, y1 + 5)]
    return lay(picture, np.clip(turned, 0, 255), filled(picture.shape, band, 1.4))


def ragged(outline, by=1.1, step=7):
    """An outline that a hand tore: a corner every few pixels, a little off the straight line."""
    points = []
    for a, b in zip(np.float32(outline), np.roll(np.float32(outline), -1, 0)):
        n = max(1, int(np.hypot(*(b - a)) / step))
        points += [a + (b - a) * i / n + RNG.normal(0, by, 2) * (i > 0) for i in range(n)]
    return points


def stuck(picture, corners, paper):
    """A strip of paper tape pressed on the panel, inked and shaded as the rest of it is."""
    torn = ragged(corners)
    shadow = filled(picture.shape, [(x + 3, y + 4) for x, y in torn], 2.2)
    picture = picture * (1 - .55 * shadow[..., None])
    h, w = paper.shape[:2]
    onto = cv2.getPerspectiveTransform(np.float32([(0, 0), (w, 0), (w, h), (0, h)]), np.float32(corners))
    tape = np.clip(cv2.warpPerspective(paper, onto, picture.shape[1::-1], borderMode=cv2.BORDER_REPLICATE), 0, 255)
    # The relief of what lies under the tape shows through it a little.
    under = cv2.cvtColor(np.clip(picture, 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    tape = tape * (1 + .16 * (cv2.GaussianBlur(under, (0, 0), 1.2) - cv2.GaussianBlur(under, (0, 0), 7))[..., None] / 60)
    picture = lay(picture, tape, filled(picture.shape, torn))
    ink = np.zeros(picture.shape[:2], np.uint8)
    cv2.polylines(ink, [np.round(np.float32(torn) * 8).astype(np.int32)], True, 255, 2, cv2.LINE_AA, 3)
    return lay(picture, np.full_like(picture, (30, 18, 12)), cv2.GaussianBlur(ink, (0, 0), .6).astype(np.float32) / 255 * .95)


def crayoned(picture, middle, left=-60, right=37):
    """A stroke of grease pencil across a slot: it catches on the grain of the panel."""
    direction = ALONG / np.linalg.norm(ALONG)
    stroke = np.zeros(picture.shape[:2], np.uint8)
    steps = np.linspace(left, right, 24)
    path = [np.float32(middle) + direction * t + np.float32([0, RNG.normal(0, .5) - .0016 * t * t]) for t in steps]
    cv2.polylines(stroke, [np.round(np.float32(path) * 8).astype(np.int32)], False, 255, 5, cv2.LINE_AA, 3)
    grain = cv2.GaussianBlur(RNG.random(picture.shape[:2]).astype(np.float32), (0, 0), .8)
    grain = np.clip((grain - grain.mean()) / grain.std() * .32 + .84, .15, 1)
    return lay(picture, np.full_like(picture, (250, 226, 168)), cv2.GaussianBlur(stroke, (0, 0), .7).astype(np.float32) / 255 * grain)


# --- The hall once the lamps are in the wagon ------------------------------------------------------------------------
# In pixels of the painting. The rack with its cables, what stands beside it, and the part of the floor worked on.
RACK = [(1078, 474), (1300, 482), (1304, 520), (1300, 545), (1322, 575), (1334, 640), (1326, 760), (1330, 830), (1318, 850), (1300, 870),
        (1235, 900), (1228, 945), (1172, 945), (1168, 890), (1190, 868), (1160, 845), (1060, 850), (1048, 880), (996, 880), (996, 800), (1062, 775)]
CHAIR = [(940, 500), (1056, 500), (1060, 596), (940, 596)]
SUNLIT = [(660, 530), (884, 530), (892, 690), (962, 806), (660, 806)]
CASES = [(1312, 500), (1420, 500), (1420, 1020), (1270, 1020), (1264, 950), (1300, 870), (1318, 800)]
FLOOR = (660, 530, 740, 480)
PATCH = (1040, 470, 300, 312)


def cleared():
    hall = read('band-hall')
    x, y, w, h = FLOOR
    floor = hall[y:y + h, x:x + w]
    rack, chair, cases, sunlit = (filled(floor.shape, np.float32(outline) - (x, y)) > .5 for outline in (RACK, CHAIR, CASES, SUNLIT))
    hidden = cv2.dilate((rack | chair | cases).astype(np.uint8), np.ones((5, 5)))
    # The light on the boards and the boards themselves are filled apart: the light spreads in from around the hole, the
    # boards are cut from the rest of the floor, whatever shines on it there.
    seen = (hidden == 0).astype(np.float32)
    lit = lambda spread: cv2.GaussianBlur(floor * seen[..., None], (0, 0), spread) / np.maximum(cv2.GaussianBlur(seen, (0, 0), spread), 1e-4)[..., None]
    around = lit(11)
    light = np.where(hidden[..., None] > 0, lit(60), around)
    for spread in (40, 20, 10, 5):
        for _ in range(160 // spread * 4):
            light = np.where(hidden[..., None] > 0, cv2.GaussianBlur(light, (0, 0), spread), around)
    boards = np.clip(128 + floor - around, 0, 255).astype(np.uint8)
    hidden[sunlit] = 1
    # From the left to the right: what has just been laid serves for the next length.
    columns = np.arange(w)[None, :] + x
    for edge in (1130, 1200, 1270, x + w):
        laid = np.zeros_like(boards)
        cv2.xphoto.inpaint(cv2.cvtColor(boards, cv2.COLOR_RGB2Lab), np.where(hidden > 0, 0, 255).astype(np.uint8), laid, cv2.xphoto.INPAINT_SHIFTMAP)
        now = (hidden > 0) & (columns < edge)
        boards[now] = cv2.cvtColor(laid, cv2.COLOR_Lab2RGB)[now]
        hidden[now] = 0
    room = hall.copy()
    mask = cv2.GaussianBlur(cv2.dilate(rack.astype(np.uint8), np.ones((5, 5))).astype(np.float32), (0, 0), 1.2)
    room[y:y + h, x:x + w] = lay(floor, light + boards - 128., mask)

    def shift(outline, dx, dy, feather=1., gain=1., of=None):
        nonlocal room
        away = np.roll(room if of is None else of, (-dy, -dx), (0, 1)) * gain
        room = lay(room, away, filled(room.shape, outline, feather))

    def ink(a, b, width):
        nonlocal room
        line = np.zeros(room.shape[:2], np.uint8)
        cv2.line(line, *(tuple(round(n * 8) for n in point) for point in (a, b)), 255, width, cv2.LINE_AA, 3)
        room = lay(room, np.full_like(room, (38, 20, 10)), cv2.GaussianBlur(line, (0, 0), .55).astype(np.float32) / 255 * .9)

    # Behind it: the last boards of the floor, the foot of the stage, the leaf of the door, the lane outside and the end of the cloth.
    shift([(1072, 527), (1330, 527), (1330, 562), (1072, 562)], -14, 34, 1.5)
    shift([(1146, 509), (1216, 509), (1216, 532), (1146, 532)], 0, 32)
    shift([(1078, 470), (1157, 470), (1157, 529), (1078, 529)], -198, 0, 1.2, .8, hall)
    shift([(1155, 476), (1214, 476), (1214, 509), (1155, 519)], 0, -46, .8, .97, hall)
    shift([(1213, 478), (1290, 478), (1290, 499), (1213, 499)], 0, -20, 1, .99, hall)
    shift([(1213, 498), (1290, 498), (1290, 517), (1213, 517)], 0, -20, 1, .98)
    shift([(1213, 516), (1290, 516), (1290, 531), (1213, 531)], 0, -20, 1, .97)
    shift([(1288, 498), (1307, 498), (1307, 533), (1288, 533)], -24, 0)
    shift([(1279, 479), (1307, 479), (1307, 519), (1296, 516), (1284, 513), (1279, 496)], 28, 1, .7, .96, hall)
    # The sill of the door, and the ink under each foot.
    sill = filled(room.shape, [(1212, 517), (1307, 530), (1307, 541), (1212, 527)], .7)
    grain = cv2.GaussianBlur(np.random.default_rng(4).normal(0, 1, room.shape[:2]).astype(np.float32), (0, 0), sigmaX=5, sigmaY=.7)
    room = lay(room, np.float32((150, 98, 54)) + 11 * (grain / grain.std())[..., None], sill)
    for a, b, width in (((1212, 517), (1307, 530), 1), ((1212, 527.5), (1307, 541), 2), ((1155, 519.5), (1213, 509.5), 2),
                        ((1279, 487), (1283, 512), 1), ((1283, 513), (1307, 519), 1)):
        ink(a, b, width)
    x, y, w, h = PATCH
    write('hall-cleared', room[y:y + h, x:x + w], 90)
    return room


# --- The wall behind the poster ---------------------------------------------------------------------------------------
# In pixels of the painting: the poster's corners, the patch laid over it once it is in the hand, and its print.
POSTER = [(1355, 170), (1455, 146), (1456, 326), (1357, 333)]
WALL = (1340, 128, 132, 224)
PRINT = (1350, 196, 112, 84)


def wall():
    hall = read('band-hall')
    x, y, w, h = 1240, 60, 296, 330
    near = hall[y:y + h, x:x + w]
    away = lambda *outline: filled(near.shape, np.float32(outline) - (x, y)) > .5
    behind = cv2.dilate(away((1351, 164), (1459, 139), (1460, 331), (1353, 338)).astype(np.uint8), np.ones((5, 5)))
    # What is not plaster: the beam and its bulbs, the door, the raffle wheel and the painted foot of the wall.
    # Nor does the bare stone on the right serve twice.
    other = away((1240, 60), (1430, 60), (1300, 130), (1240, 140)) | away((1240, 196), (1332, 190), (1332, 390), (1240, 390)) \
        | away((1345, 60), (1380, 60), (1380, 100), (1345, 100)) | away((1410, 350), (1536, 340), (1536, 390), (1410, 390)) \
        | away((1455, 85), (1536, 60), (1536, 345), (1474, 345), (1476, 170))
    seen = (behind == 0).astype(np.float32)
    around = cv2.GaussianBlur(near * seen[..., None], (0, 0), 16) / np.maximum(cv2.GaussianBlur(seen, (0, 0), 16), 1e-4)[..., None]
    light = np.where(behind[..., None] > 0, cv2.GaussianBlur(near * seen[..., None], (0, 0), 50) / np.maximum(cv2.GaussianBlur(seen, (0, 0), 50), 1e-4)[..., None], around)
    for spread in (30, 15, 8):
        for _ in range(16):
            light = np.where(behind[..., None] > 0, cv2.GaussianBlur(light, (0, 0), spread), around)
    plaster = np.clip(128 + near - around, 0, 255).astype(np.uint8)
    laid = np.zeros_like(plaster)
    cv2.xphoto.inpaint(cv2.cvtColor(plaster, cv2.COLOR_RGB2Lab), np.where((behind > 0) | other, 0, 255).astype(np.uint8), laid, cv2.xphoto.INPAINT_SHIFTMAP)
    # Its drawing only: the colour is the wall's own, around the hole.
    bare = light + laid[..., :1].astype(np.float32) - 128.
    # It kept its colour under the paper, and the dust a line of its edge; the four nails are still in it.
    corners = np.float32(POSTER) - (x, y)
    shape = filled(near.shape, corners, 1.2)
    bare = bare * (1 + .1 * shape[..., None])
    edge = np.clip(shape - filled(near.shape, corners + np.sign(corners.mean(0) - corners) * 2.2, 1.2), 0, 1)
    bare = bare * (1 - .3 * edge[..., None])
    room = lay(near, bare, cv2.GaussianBlur(cv2.dilate(behind, np.ones((3, 3))).astype(np.float32), (0, 0), 1.1))
    for u, v in ((1360, 170), (1451, 149), (1360, 326), (1451, 319)):
        room = lay(room, np.full_like(room, (44, 26, 16)), filled(room.shape, [(u - x + 1.7 * np.cos(a), v - y + 1.7 * np.sin(a)) for a in np.linspace(0, 6.28, 9)], .5) * .9)
    left, top, w, h = WALL
    write('hall-wall', room[top - y:top - y + h, left - x:left - x + w], 88)
    return room


# --- The lamps -------------------------------------------------------------------------------------------------------
LAMPS = (801, 462, 729, 310)
# In pixels of the close-up: the middle of each lens, its two radii, its light.
LENSES = {'red': ((656, 182), (50, 62), (255, 62, 34)), 'green': ((832, 200), (54, 66), (86, 232, 112)),
          'yellow': ((632, 436), (50, 64), (255, 196, 40)), 'blue': ((810, 468), (54, 68), (72, 158, 255))}


def lamps():
    x, y, w, h = LAMPS
    rack = crisp(read('band-hall')[y:y + h, x:x + w], 2)
    rows, columns = np.mgrid[:h * 2, :w * 2].astype(np.float32)
    shone = {}
    for name, ((cx, cy), (rx, ry), colour) in LENSES.items():
        away = np.hypot((columns - cx) / rx, (rows - cy) / ry)
        lens = np.clip((1 - away) * 14, 0, 1)
        grey = cv2.cvtColor(rack.astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
        facets = np.clip(grey / cv2.GaussianBlur(grey, (0, 0), 9), .45, 1.5)[..., None]
        colour = np.float32(colour)
        core = np.exp(-(away / .5) ** 2)[..., None]
        glass = lens[..., None] * facets * (colour * (.72 + .5 * core) + 235 * core ** 2 * .8)
        # What the light falls on is the painting itself, seen in that light: the tubes and the bodies about it, then
        # the boards in front of the stand, where the lamps look.
        distance = np.hypot(columns - cx, rows - cy)
        towards = np.clip(.62 + .38 * (.8 * (rows - cy) - .6 * (columns - cx)) / np.maximum(distance, 1), 0, 1)
        near = 1.15 * np.exp(-np.maximum(distance - rx, 0) / 95) * towards
        pool = 1.5 * np.exp(-((columns - cx + 330) / 210) ** 2 - ((rows - 330 - .52 * cy) / 105) ** 2) * (rows > 150)
        air = .2 * np.exp(-np.maximum(distance - rx, 0) / 60)
        lit = (rack * (near + pool)[..., None] * colour / 200 + colour * air[..., None]) * (1 - lens[..., None]) + glass
        shone[name] = np.clip(lit - 3, 0, 255)
    # The lamps are out: the painting shows them half awake.
    for (cx, cy), (rx, ry), _ in LENSES.values():
        away = np.hypot((columns - cx) / rx, (rows - cy) / ry)
        lens = np.clip((1 - away) * 14, 0, 1)[..., None]
        dull = cv2.GaussianBlur(rack, (0, 0), 7)
        rack = rack * (1 - lens) + lens * np.minimum(rack, dull * 1.25) * .62
    write('hall-lamps', rack, 82)
    for name, light in shone.items():
        write(f'hall-lamp-{name}', light, 80)
    return rack, shone


# --- What is held in the hand ----------------------------------------------------------------------------------------
def torn(width, height, by, step, margin=3):
    """The outline of a sheet whose edges have lived."""
    m = margin
    return filled((height, width), ragged([(m, m), (width - m, m), (width - m, height - m), (m, height - m)], by, step), .5)


def aged(paper, width, height, tone, relief=1.):
    """A painted sheet at another size and in another colour, with its creases and stains."""
    paper = cv2.resize(paper, (width, height), interpolation=cv2.INTER_CUBIC)
    grey = cv2.cvtColor(np.clip(paper, 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    wide = cv2.GaussianBlur(grey, (0, 0), 1.2)
    light = 1 + relief * ((wide - wide.mean()) / 255 * 1.5 + (grey - wide) / 255 * 1.2)
    return np.clip(np.float32(tone) * np.clip(light, .3, 1.35)[..., None], 0, 255)


def browned(sheet, mask, spread=26, depth=.34):
    """Paper browns from its edges in."""
    edge = 1 - cv2.GaussianBlur(cv2.copyMakeBorder(mask, 60, 60, 60, 60, cv2.BORDER_CONSTANT), (0, 0), spread)[60:-60, 60:-60]
    return sheet * (1 - np.clip(edge * depth * 1.6, 0, .7)[..., None] * np.float32([.55, .8, 1.]))


def pinned(sheet, at, radius):
    """A brass drawing pin, lit from the upper left like the hall."""
    rows, columns = np.mgrid[:sheet.shape[0], :sheet.shape[1]].astype(np.float32)
    x, y = at
    shadow = np.exp(-(((columns - x - radius * .7) / (radius * 1.25)) ** 2 + ((rows - y - radius * .9) / (radius * 1.1)) ** 2) ** 1.6)
    sheet = sheet * (1 - .62 * shadow[..., None])
    away = np.hypot(columns - x, rows - y) / radius
    head = np.clip((1 - away) * radius, 0, 1)
    shine = np.exp(-(((columns - x + radius * .3) / (radius * .42)) ** 2 + ((rows - y + radius * .36) / (radius * .36)) ** 2))
    brass = np.float32([176, 122, 46]) * np.clip(1.05 - .5 * away - .25 * (columns - x + rows - y) / radius / 1.5, .3, 1.3)[..., None] + 120 * shine[..., None]
    rim = np.clip(1 - np.abs(away - .94) * radius / 1.4, 0, 1)
    brass = brass * (1 - .8 * rim[..., None])
    return lay(sheet, np.clip(brass, 0, 255), head)


def papers():
    hall = read('band-hall')
    slip, bag = read('paper-delivery-slip'), read('paper-bread-bag')
    # The poster itself, taken off its wall and squared up: its colour, its light and its creases, on the grain of a sheet
    # seen from nearer.
    width, height = 720, 960
    flat = cv2.getPerspectiveTransform((np.float32(POSTER) - np.float32((1340, 130))) * 4, np.float32([(0, 0), (width, 0), (width, height), (0, height)]))
    near = cv2.resize(hall[130:350, 1340:1470], None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC)
    near = np.clip(cv2.warpPerspective(near, flat, (width, height), borderMode=cv2.BORDER_REPLICATE), 0, 255)
    grey = near.mean(2)
    creases = cv2.GaussianBlur(grey, (0, 0), 2.6) / cv2.GaussianBlur(grey, (0, 0), 30) - 1
    nails = ((35, 17), (690, 15), (23, 935), (685, 927))
    rows, columns = np.mgrid[:height, :width]
    for x, y in nails:
        creases *= 1 - np.exp(-((columns - x) ** 2 + (rows - y) ** 2) / 34. ** 2)
    border = np.minimum.reduce([columns, width - columns, rows, height - rows]).astype(np.float32)
    creases *= np.clip(border / 40, 0, 1)
    # The clean end of the slip: its stain is not the poster's.
    grain = aged(slip[:, :600], width, height, (255, 255, 255), 1.7)
    grain = grain / grain.mean() * 1.09
    grey = near.mean() / 255
    colour = (near.mean((0, 1)) * .5 + cv2.GaussianBlur(near, (0, 0), 60) * .5) * .74 + np.float32([262, 212, 128]) * grey * .3
    poster = np.clip(colour * (1 + .45 * creases)[..., None] * grain, 0, 255)
    # The nails stay in the wall.
    for x, y in nails:
        poster = lay(poster, np.full_like(poster, (60, 30, 12)), filled(poster.shape, [(x + 4.5 * np.cos(a), y + 4 * np.sin(a)) for a in np.linspace(0, 6.28, 9)], .8) * .9)
    mask = torn(width, height, 1.5, 22)
    poster = browned(poster, mask)
    # Its back: the same sheet the other way round, never printed, paler.
    back = poster[:, ::-1] * .42 + np.float32([238, 214, 158]) * .54 * (poster[:, ::-1].mean(2) / poster.mean())[..., None]
    write('hall-poster-back', np.dstack([back, mask[:, ::-1] * 255]), 84)
    # Its front carries the stage as a one-colour print: the painting's own drawing, cut in a block and inked.
    stage = crisp(hall[226:446, 556:1122], 632 / 566)
    tone = cv2.cvtColor(stage.astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    drawn = np.clip((cv2.GaussianBlur(tone, (0, 0), 9) - tone + 5) / 21, 0, 1)
    dark = np.clip((84 - cv2.GaussianBlur(tone, (0, 0), 1)) / 34, 0, 1) * .8
    h, w = tone.shape
    block = filled((h, w), ragged([(3, 4), (w - 4, 3), (w - 3, h - 4), (4, h - 3)], 1., 13), .5)
    line = block - filled((h, w), ragged([(8, 9), (w - 9, 8), (w - 8, h - 9), (9, h - 8)], .8, 13), .5)
    ink = np.maximum(np.maximum(drawn, dark) * block, np.clip(line, 0, 1)) * np.clip(RNG.normal(.86, .12, tone.shape), .45, 1)
    x, y = (width - w) // 2, 330
    printed = np.zeros((height, width), np.float32)
    printed[y:y + h, x:x + w] = ink
    red = np.float32([118, 34, 22])
    write('hall-poster', np.dstack([poster * (1 - printed[..., None] * (1 - red / 255) * .94), mask * 255]), 84)
    # The same print on the poster of the wall, at twice the size of the painting.
    x, y, w, h = PRINT
    up = cv2.getPerspectiveTransform(np.float32([(0, 0), (width, 0), (width, height), (0, height)]), (np.float32(POSTER) - np.float32((x, y))) * 2)
    small = cv2.warpPerspective(cv2.GaussianBlur(printed, (0, 0), 1.6), up, (w * 2, h * 2), flags=cv2.INTER_AREA)
    write('hall-print', np.dstack([np.full((h * 2, w * 2, 3), red), np.clip(small * 1.1, 0, 1) * 215]), 84)

    # The complaint: a ruled sheet that was folded in four, opened again.
    width, height = 960, 640
    sheet = aged(cv2.rotate(bag, cv2.ROTATE_90_CLOCKWISE), width, height, (233, 216, 170), 1.15)
    for y in range(118, height - 30, 47):
        row = np.zeros((height, width), np.float32)
        row[y:y + 2, 26:-26] = .34
        sheet = lay(sheet, np.full_like(sheet, (104, 112, 128)), cv2.GaussianBlur(row, (0, 0), .7) * np.clip(RNG.normal(.8, .25, row.shape), 0, 1))
    mask = torn(width, height, .9, 26)
    write('hall-complaint', np.dstack([browned(sheet, mask, 34, .4), mask * 255]), 84)
    # Folded again, as it hangs behind the poster: two leaves a little out of line, under a drawing pin.
    fold = np.zeros((250, 340, 4), np.float32)
    leaf = aged(cv2.rotate(bag, cv2.ROTATE_90_CLOCKWISE)[80:420, 60:560], 340, 250, (233, 216, 170), 1.15)
    for outline, tone in (([(22, 26), (322, 14), (330, 222), (30, 234)], .8), ([(14, 20), (316, 12), (322, 216), (18, 226)], 1.)):
        shape = filled(fold.shape, ragged(outline, .8, 24), .5)
        shade = .5 * filled(fold.shape, np.float32(outline) + (5, 7), 5) * (1 - shape)
        side = browned(leaf * tone, shape, 16, .36)
        alpha = shape + shade * (1 - fold[..., 3])
        fold[..., :3] = fold[..., :3] * (1 - shape[..., None]) * (1 - shade[..., None]) + side * shape[..., None]
        fold[..., 3] = np.maximum(fold[..., 3], alpha)
    # The crease along its left side catches the light.
    fold[..., :3] *= (1 + .22 * np.exp(-((np.arange(340) - 24) / 6.) ** 2))[None, :, None]
    fold[..., :3] = pinned(fold[..., :3], (172, 34), 11)
    write('hall-folded', np.dstack([fold[..., :3], np.clip(fold[..., 3], 0, 1) * 255]), 88)

    # The pink ticket off its roll: printed frame, a row of holes along the stub, and the flower he drew in the margin.
    width, height = 960, 480
    pink = aged(cv2.flip(slip, 1), width, height, (238, 168, 158), 1.2)
    lines = np.zeros((height, width), np.float32)
    for inset, thick in ((20, 3), (28, 1)):
        box = np.zeros((height, width), np.uint8)
        cv2.rectangle(box, (inset, inset), (width - inset, height - inset), 255, thick, cv2.LINE_AA)
        lines = np.maximum(lines, box / 255.)
    pink = lay(pink, np.full_like(pink, (132, 44, 44)), cv2.GaussianBlur(lines, (0, 0), .6) * np.clip(RNG.normal(.78, .2, lines.shape), 0, 1))
    flower = np.zeros((height, width), np.uint8)
    middle = np.float32([832, 356])
    for petal in range(14):
        a = 2 * np.pi * petal / 14 + RNG.normal(0, .05)
        out, side = np.float32([np.cos(a), np.sin(a)]), np.float32([-np.sin(a), np.cos(a)])
        far, wide = 62 + RNG.normal(0, 3.5), 9.5 + RNG.normal(0, 1)
        for again in range(2):
            turn = np.linspace(-.05, 1.04, 22)
            path = [middle + out * (19 + (far - 19) * max(0, np.sin(np.pi * t)) ** .8) - side * wide * np.cos(np.pi * t) * (.45 + .55 * np.sin(np.pi * t)) + RNG.normal(0, .5, 2) for t in turn]
            cv2.polylines(flower, [np.round(np.float32(path) * 8).astype(np.int32)], False, 235 - 90 * again, 1, cv2.LINE_AA, 3)
    for turn in (0, .5):
        ring = [middle + (17 + RNG.normal(0, .7)) * np.float32([np.cos(a + turn), np.sin(a + turn)]) for a in np.linspace(0, 6.6, 26)]
        cv2.polylines(flower, [np.round(np.float32(ring) * 8).astype(np.int32)], False, 230, 1, cv2.LINE_AA, 3)
    for hatch in range(-12, 13, 5):
        reach = np.sqrt(max(0, 15 ** 2 - hatch ** 2))
        ends = [middle + (hatch - reach * .5, -reach * .8), middle + (hatch + reach * .5, reach * .8)]
        cv2.polylines(flower, [np.round(np.float32(ends) * 8).astype(np.int32)], False, 170, 1, cv2.LINE_AA, 3)
    grain = np.clip(RNG.normal(.8, .22, (height, width)), 0, 1)
    pink = lay(pink, np.full_like(pink, (66, 50, 56)), np.clip(cv2.GaussianBlur(flower, (0, 0), .8).astype(np.float32) / 255 * 1.5, 0, 1) * grain)
    mask = torn(width, height, .8, 30)
    holes = np.zeros((height * 4, width * 4), np.uint8)
    for y in range(12, height, 19):
        cv2.circle(holes, (122 * 4, y * 4), 13, 255, -1, cv2.LINE_AA)
        cv2.circle(holes, (1 * 4, y * 4), 26, 255, -1, cv2.LINE_AA)
    mask *= 1 - cv2.resize(holes, (width, height), interpolation=cv2.INTER_AREA) / 255.
    pink = browned(pink, torn(width, height, .8, 30), 24, .3)
    write('hall-ticket', np.dstack([pink, mask * 255]), 84)
    # Folded in two on the complaint, under its own pin, and the corner of it that shows from behind the poster on the wall.
    half = cv2.resize(np.clip(np.dstack([pink, mask * 255])[:, :500], 0, 255), (250, 240), interpolation=cv2.INTER_AREA)
    half[..., :3] *= (1 - .3 * np.exp(-((np.arange(250)[::-1] - 2) / 9.) ** 2) + .16 * np.exp(-((np.arange(250)[::-1] - 16) / 8.) ** 2))[None, :, None]
    half[..., :3] = pinned(half[..., :3], (150, 40), 11)
    write('hall-stub', half, 86)
    corner = np.zeros((44, 72, 4), np.float32)
    outline = [(5, 0), (66, 0), (58, 13), (30, 37)]
    shape, shade = filled(corner.shape, outline, .5), .5 * filled(corner.shape, np.float32(outline) + (3, 4), 2.2)
    line = np.zeros(corner.shape[:2], np.uint8)
    cv2.polylines(line, [np.round(np.float32(outline) * 8).astype(np.int32)], True, 255, 2, cv2.LINE_AA, 3)
    corner[..., :3] = lay(pink[300:344, 300:372] * .94, np.full((44, 72, 3), 24., np.float32), cv2.GaussianBlur(line, (0, 0), .5) / 255.) * shape[..., None]
    corner[..., 3] = np.maximum(shape, shade * (1 - shape)) * 255
    write('hall-corner', corner, 88)
    # A dab of wax crayon, one for each lamp on the back of the poster: only where the wax caught, its colour is the page's.
    width, height = 176, 84
    dab = np.zeros((height, width), np.uint8)
    path = [(13 + 10.6 * i + RNG.normal(0, 1.6), (66 if i % 2 else 17) + RNG.normal(0, 3.4)) for i in range(15)]
    cv2.polylines(dab, [np.round(np.float32(path) * 8).astype(np.int32)], False, 255, 9, cv2.LINE_AA, 3)
    tooth = cv2.GaussianBlur(RNG.random((height, width)).astype(np.float32), (0, 0), .9)
    tooth = (tooth - tooth.min()) / (tooth.max() - tooth.min())
    wax = cv2.GaussianBlur(dab, (0, 0), 1.3).astype(np.float32) / 255 * np.clip((tooth - .26) * 4, .12, 1)
    write('hall-crayon', np.dstack([np.full((height, width, 3), 255.), wax * 255]), 80)


PARTS = {'desk': desk, 'cleared': cleared, 'wall': wall, 'lamps': lamps, 'papers': papers}

if __name__ == '__main__':
    for part in sys.argv[1:] or PARTS:
        # A part built alone is the one built with the others.
        RNG = np.random.default_rng(2009)
        PARTS[part]()
