"""Three photographs of the closing album, so that whoever spent the week with Gérard, the Mayor and the Chief knows them there.

- Gérard on his opening day: his own head, off his portrait and fifteen years younger. The grey of his hair and of his
  beard is brown again and his forehead smooth; he laughs, so his eyes are shut and his jaw comes down. His forearms and
  his belly are a leaner man's, and what they hid of the garage, of the truck and of the yard is lent by what is next to it.
- The Mayor and her ribbon: blond, on the drawing of her own hair, without her glasses, in the burgundy she still wears.
- The Chief and his pike: the moustache, the temples and the locks he has at his station, over a laugh a little wider.

What is laid on a photograph is printed as the rest of it: the same grain, and the same dots, one pixel in two each way,
in step with the sheet. The album has no larger original and is retouched where it is shipped: it is always taken again
as it was first brought in, and its six other photographs are left as they are.

python tools/band-album.py [the album as it was painted, when this is not a clone]
"""
import subprocess
import sys

import cv2
import numpy as np

from retouch import ASSETS, RAW, ROOT, _drawn, _fixed, area, curve, ink, keyed, over, read, save, warped

PAINTED = "a331f5c:src/assets/band-album.webp"
# Every point below is a pixel of its photograph, or of the painting a piece comes from.
WIDE, HIGH = 512, 341
SIZE = HIGH, WIDE
v, u = np.mgrid[:HIGH, :WIDE].astype(np.float32)
LUMA = np.float32((.114, .587, .299))
DARK_LINE = (5, 8, 12)


def painted():
    if len(sys.argv) > 1:
        return read(sys.argv[1])
    kept = subprocess.run(["git", "-C", str(ROOT), "show", PAINTED], check=True, capture_output=True).stdout
    return cv2.imdecode(np.frombuffer(kept, np.uint8), cv2.IMREAD_COLOR).astype(np.float32)


def step(value, low, high):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def dyed(picture, tones, dark, light):
    """Its drawing in another colour: `tones` are a few lightnesses and what they become, `dark` and `light` the colour at both ends."""
    lit = np.interp(picture @ LUMA, *tones).astype(np.float32)[..., None]
    at = np.clip(lit / 200, 0, 1)
    return lit * (np.float32(dark) * (1 - at) + np.float32(light) * at)


def stroke(picture, points, widths, colour, strength=1.):
    """A line of the brush, as wide along the way as `widths` says."""
    path = curve(points)
    line = np.zeros((*picture.shape[:2], 1), np.float32)
    for part in range(0, len(path) - 6, 6):
        wide = np.interp(part / (len(path) - 1), np.linspace(0, 1, len(widths)), widths)
        line = np.maximum(line, _drawn(line.shape[:2], .3, lambda m: cv2.polylines(
            m, [_fixed(path[part:part + 8])], False, 255, max(1, round(wide * 4)), cv2.LINE_AA, shift=4)))
    return over(picture, colour, line * strength)


def laughing(picture, lips, drop, below, reach):
    """The mouth opened under the line of its `lips`. What is under it comes down by `drop` pixels, and `reach` pixels
    lower by `below`, one value a column. Also: where the mouth is open, and how deep in it a pixel is, from 0 to 1."""
    down, along = np.mgrid[:picture.shape[0], :picture.shape[1]].astype(np.float32)
    path = curve(lips)
    left, right = path[0, 0], path[-1, 0]
    lip = np.interp(along[0], path[:, 0], path[:, 1]).astype(np.float32)
    ajar = drop * step(along[0], left, left + .42 * (right - left)) * (1 - step(along[0], right - .28 * (right - left), right))
    source = down
    for _ in range(30):
        far = np.clip((np.maximum(source, lip) - lip) / reach, 0, 1)
        source = down - np.where(source > lip, ajar * (1 - far) + below * far, 0)
    source = np.where(down >= lip + ajar, np.maximum(source, lip), down).astype(np.float32)
    mouth = np.clip(np.minimum(down - lip, lip + ajar - down) + .5, 0, 1) * (ajar > .4)
    return cv2.remap(picture, along, source, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), mouth[..., None], (down - lip) / np.maximum(ajar, 1)


def placed(piece, cover, at, to, scale, turn):
    """A piece turned about its point `at`, which lands on the point `to` of the photograph."""
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    x, y = np.broadcast_to(scale, 2)
    matrix = np.array([[c * x, -s * y, 0], [s * x, c * y, 0], [0, 0, 1]])
    matrix[:2, 2] = to - matrix[:2, :2] @ at
    cover = cover.reshape(*piece.shape[:2], 1).clip(0, 1)
    laid = warped(np.dstack([piece * cover, cover]), matrix, (WIDE, HIGH), cv2.BORDER_CONSTANT)
    mask = laid[..., 3:].clip(0, 1)
    return laid[..., :3] / np.maximum(mask, 1e-3), mask


# --- Gérard -----------------------------------------------------------------------------------------------------------
BROWN = (.48, .86, 1.47), (.54, .89, 1.39)


def younger():
    """The head and the neck of his portrait, in its own pixels, and what each covers."""
    paint, cover = keyed(read(RAW / "por_mechanic.png")[:, :760])
    shape = paint.shape[:2]
    y, x = np.mgrid[:shape[0], :shape[1]].astype(np.float32)
    # Skin is twice as colourful as his hair: that tells one from the other, strand by strand.
    colourful = cv2.GaussianBlur((paint[..., 2] - paint[..., 0]) / np.maximum(paint.max(2), 30), (0, 0), 1.1)
    face = area(shape, [(318, 184), (345, 168), (375, 164), (405, 166), (430, 180), (462, 205), (470, 240), (480, 262), (476, 276), (455, 268), (440, 262),
                        (410, 272), (385, 282), (372, 292), (366, 280), (330, 276), (318, 240), (300, 222), (300, 200)], 1.5)
    hair = (1 - step(colourful, .43, .56))[..., None] * (1 - face)
    smooth = np.dstack([cv2.medianBlur(np.round(channel).astype(np.uint8), 21) for channel in np.moveaxis(paint, -1, 0)]).astype(np.float32)
    forehead = area(shape, [(332, 186), (360, 173), (400, 172), (422, 181), (436, 191), (428, 199), (412, 195), (395, 197), (370, 197), (350, 197), (338, 204)], 3)
    paint = over(paint, smooth, .75 * forehead)
    paint = over(paint, dyed(paint, ([0, 30, 134, 200], [0, 11, 55, 92]), *BROWN), hair)
    # His eyes shut: the skin of the lid comes down over them, and the lashes close on it.
    for eye, lid, lashes, widest in (
            ([(355, 249), (361, 240), (372, 233), (386, 229), (397, 231), (404, 238), (396, 243), (380, 247), (366, 251)], 14,
             [(352, 250), (360, 244.5), (372, 240.5), (386, 239), (397, 240.5), (405, 244)], 4.6),
            ([(438, 235), (446, 224), (456, 223), (463, 232), (461, 237), (450, 236)], 10,
             [(439, 233), (446, 230), (454, 230), (461, 233.5), (465, 238)], 3.6)):
        paint = over(paint, np.roll(paint, lid, 0), area(shape, eye, 1.2))
        paint = stroke(paint, lashes, (1.5, .8 * widest, widest, .8 * widest, 1.5), DARK_LINE)
    for crease in ([(354, 249), (348, 252), (343, 257)], [(357, 247), (350, 247), (344, 249)]):
        paint = ink(paint, curve(crease), 1.5, DARK_LINE, soft=.4)
    # ... and his brows go up.
    lift = sum(high * np.exp(-((x - a) / wide) ** 2 - ((y - b) / tall) ** 2) for high, a, b, wide, tall in ((6, 398, 208, 26, 20), (3, 362, 206, 24, 18), (3.5, 452, 204, 14, 14)))
    paint = cv2.remap(paint, x, (y + lift).astype(np.float32), cv2.INTER_CUBIC)
    lips = [(391, 301), (402, 300), (414, 297), (427, 292), (440, 288), (452, 285.5), (464, 286.5), (476, 292)]
    opened, mouth, deep = laughing(np.dstack([paint, cover]), lips, 17, 17 * step(x[0], 335, 425), 46)
    paint, cover = opened[..., :3], opened[..., 3:].clip(0, 1)
    between = np.minimum.reduce([np.abs(x - tooth - (y - 290) * .12) for tooth in (411, 422, 434, 446, 457, 466)])
    teeth = (1 - step(deep, .34, .5)) * step(x, 398, 406) * (1 - step(x, 470, 475)) * (1 - .45 * np.exp(-(between / .8) ** 2))
    tongue = step(deep, .7, .86) * step(x, 408, 424) * (1 - step(x, 456, 472))
    inside = over(over(np.full_like(paint, (0, 3, 16)), (140, 206, 236), teeth[..., None]), (32, 66, 142), tongue[..., None])
    paint = over(paint, inside, mouth)
    rim = curve(lips)
    paint = ink(ink(paint, rim, 2.4, DARK_LINE), rim[80:-70] + (0, 17) * step(rim[80:-70, :1], 391, 427) * (1 - step(rim[80:-70, :1], 452, 476)), 2, DARK_LINE)
    head = cover * area(shape, [(200, 100), (540, 100), (540, 372), (500, 400), (462, 392), (452, 386), (400, 388), (350, 372), (321, 350), (319, 384),
                                (296, 384), (262, 345), (200, 320)], .6)
    # The neck broadens to its foot, as wide as the collar of the photograph.
    foot = step(y, 345, 400)
    broad = (x + foot * (22 * np.clip((457 - x) / 135, 0, 1.2) - 8 * np.clip((x - 322) / 135, 0, 1.2))).astype(np.float32)
    neck = cover * area(shape, [(321, 340), (480, 340), (470, 384), (458, 384), (458, 405), (456, 440), (452, 470), (448, 500), (436, 500), (400, 478),
                                (360, 452), (330, 425), (321, 418)], .5)
    return (paint, head), tuple(cv2.remap(part, broad, y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE) for part in (paint, neck))


# The outline of his body, down each side, and along his collar and across his chest.
LEFT = [(147.2, 128.3), (141.7, 137.5), (134.7, 140.8), (127.2, 144.2), (118, 150), (110.5, 155.8), (103.8, 165), (100.5, 171.7), (98.8, 183.3), (98.3, 195),
        (98, 210), (98.3, 225), (102, 233), (106.3, 243.3), (108.8, 256.7), (114.7, 270), (115.5, 272.5), (113, 281.7), (111, 290), (111.3, 296.7),
        (115.5, 305), (120.5, 310.8), (126, 313.3), (125.5, 319), (121.3, 325.8), (116.3, 327.5), (113, 335), (111.3, 342)]
RIGHT = [(307.2, 342), (307.7, 331.7), (306.3, 325), (302.5, 313.3), (301.3, 301.7), (305.5, 291.7), (306.7, 281.7), (305.5, 270), (304.7, 260.8), (313, 258.3),
         (326.3, 251.7), (336.3, 245.8), (340, 242.5), (341, 236.7), (343.8, 233.3), (345.8, 223.3), (343.8, 213.3), (338.8, 201.7), (334.7, 195),
         (328, 190.8), (320.5, 188.3), (316.3, 183.3), (310.5, 178.3), (303, 175), (297.2, 168.3), (293, 162.5), (288, 161.7), (285.5, 156.7),
         (278, 150.8), (268, 145.8), (257.2, 145), (248, 144.2), (238, 144.2), (229.7, 135.8), (219.7, 130)]
OPEN = [(217, 130), (217.5, 136), (219, 140), (223, 144), (226, 147), (220, 150), (210, 152), (200, 152), (191, 148.5), (186, 145.5), (180, 142), (174, 139),
        (168, 135), (162, 131.5), (156, 129.5), (151, 128)]


def gerard(photo, print_):
    behind = photo
    # What he hid, each place lent by another: how far away it is, and how soft the edge.
    for place, dx, dy, soft in (
            ([(122, 84), (156, 84), (164, 140), (128, 142)], -26, 14, 1.2),  # the garage, on both sides of his neck
            ([(196, 50), (212, 52), (226, 72), (226, 112), (196, 112)], 14, 4.3, 1.2),
            ([(196, 108), (226, 108), (222, 137), (196, 137)], 15, -16, 1.2),
            ([(284, 155), (294, 161), (306, 174.5), (312, 177), (300, 184)], 3, -14, .6),  # the wall over his shoulder
            ([(278, 240), (324, 240), (324, 263), (278, 263)], 17, 20, .8),  # the yard under his elbow, then beside his belly
            ([(278, 262), (308.5, 262), (309.5, 342), (278, 342)], 22, 0, .6),
            ([(306, 176.5), (324, 186), (336, 193), (348.5, 212), (349, 218.6), (306, 218.6)], 24, 0, .5),  # the side of the truck
            ([(96, 160), (133, 160), (133, 342), (108, 342), (108, 322), (118, 316), (108, 300), (108, 284), (112, 273), (105, 254), (96, 228)], -19, 0, .6)):
        behind = over(behind, cv2.remap(behind, u + np.float32(dx), v + np.float32(dy), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), area(SIZE, place, soft))
    shade = photo[222:238, 349:358].mean((0, 1))
    behind = over(behind, shade + .8 * print_, area(SIZE, [(317, 218.6), (349, 218.6), (348.5, 238), (342, 246.5), (330, 254), (324, 260.6), (319.6, 259.4),
                                                           (316.4, 254), (315, 246)], .9))
    # His body: the forearms thinner from top to bottom, the belly narrower.
    body = area(SIZE, LEFT + RIGHT + OPEN, .45)
    row = np.interp(v[:, 0], (0, 178, 249.4, HIGH), (0, 178, 262, HIGH)).astype(np.float32)[:, None]
    row = cv2.GaussianBlur(row, (1, 9), 0)
    lean = cv2.GaussianBlur(np.interp(row, (0, 150, 200, 240, 278, HIGH), (1, 1, .95, .93, .83, .83)).astype(np.float32), (1, 15), 0)
    slim = [cv2.remap(part, 210 + (u - 210) / lean, np.repeat(row, WIDE, 1), cv2.INTER_CUBIC) for part in (photo, body)]
    head, neck = [placed(*part, (390, 377), (182, 113), .39, -7) for part in younger()]
    for (paint, cover), new in ((neck, True), ((slim[0], slim[1][..., None].clip(0, 1)), False), (head, True)):
        # The light and the ink of the photograph are not those of the portrait.
        behind = over(behind, np.float32((14, 18, 26)) + paint * (1.13, .885, .865) + print_ if new else paint, cover)
    return behind


# --- The Mayor --------------------------------------------------------------------------------------------------------
HAIR = [(134.9, 126.5), (129.9, 124.4), (124.3, 121.6), (121, 117.4), (115.4, 114.8), (110.2, 110.8), (107.8, 105.6), (103.9, 101.2), (100.4, 94.6), (96.7, 87.8),
        (95, 80.8), (97.2, 74.4), (99, 70.6), (98.8, 65.2), (98.6, 58.6), (98, 52.6), (100.6, 48.4), (102, 46.6), (99, 42), (100.8, 38.4), (105.4, 41),
        (111, 40), (115.6, 35.6), (116.7, 31.4), (119.4, 26.4), (124.1, 21.1), (128.5, 16.6), (134.4, 12.6), (141.2, 9.2), (148, 6.4), (154.9, 4.4), (163, 5),
        (172, 6.4), (177, 10), (179.4, 16), (178.6, 19.4), (181.2, 15.4), (187.1, 13.4), (193.2, 15.4), (196.6, 18.6), (203.3, 21.6), (208.2, 25.4),
        (210.6, 31.6), (211.6, 38.4), (213.8, 51), (215.6, 55.4), (218.6, 55), (217.6, 48.4), (220.6, 52), (221, 58), (219.6, 62.2), (223.2, 69.4),
        (222.2, 77.6), (218.8, 86.8), (214.8, 92.6), (210.9, 97), (209.2, 102.4), (204.6, 107.7), (198, 113),
        # ... and back round her face
        (197.4, 103), (200.6, 98.4), (203.6, 92), (205.2, 85), (205, 80), (203.6, 70), (201.6, 63.5), (199.5, 59), (196.6, 55.5), (196.4, 50), (194.6, 46.4),
        (189.6, 40), (183.9, 31.8), (179.3, 28), (172.7, 26), (163.8, 26), (158.4, 27.4), (156.5, 31), (153.5, 37), (148.5, 46), (142, 53), (139.3, 58.6),
        (139.9, 65.2), (138, 74), (137.6, 83), (139.5, 91), (134.5, 90.4), (130, 90.4), (127, 94), (127.4, 99.5), (130.5, 104), (135, 106.4), (137, 104),
        (141.4, 101.4), (146.4, 109.7), (146.6, 116.3), (141.6, 124.4), (138, 126.4)]
EARRINGS = [(134.8, 106), (136.6, 101.6), (140.8, 101.6), (141, 105), (143.8, 108.4), (143.8, 113), (140.6, 115.6), (136.4, 115.4), (134, 112)], \
    [(204, 84), (208.6, 84), (208.8, 90), (210.4, 93), (209.8, 97.2), (205.4, 97.8), (203.6, 94)]
GLASSES = (
    ([(141, 55.2), (143.8, 52.4), (148.2, 51), (153.8, 50.4), (159.3, 50.6), (163.8, 51.9), (166.6, 54.1), (166.9, 58.6), (165.4, 63.6), (162.1, 68.6),
      (157.1, 71.3), (151.6, 72.1), (146.6, 70.8), (142.7, 66.9), (140.8, 61.9), (140.4, 58), (141, 55.2)], 3.4),
    ([(174.3, 51.9), (174.9, 48.6), (178.2, 45.4), (182.7, 43.3), (188.2, 42.4), (193.8, 42.8), (197.7, 45.2), (199.6, 49.7), (199.6, 54.7), (197.7, 59.1),
      (193.8, 61.9), (188.8, 63.2), (183.8, 61.9), (179.3, 58.6), (176, 55.2), (174.3, 51.9)], 3.4),
    ([(166.6, 53.6), (169.3, 52.2), (174, 52.1)], 4.4), ([(141, 59), (137.5, 58.5), (136, 61.5)], 3.6), ([(196.5, 44.5), (199, 43)], 4.4),
    ([(141.4, 69), (144, 72), (149, 74)], 3.2))  # the shadow they threw on her cheek


def mayor(photo, print_):
    frame = np.maximum.reduce([stroke(np.zeros((*SIZE, 1), np.float32), points, (wide, wide), 1) for points, wide in GLASSES])
    hole = (frame > .2).astype(np.uint8)
    skin = cv2.inpaint(np.round(photo).astype(np.uint8), hole, 3, cv2.INPAINT_TELEA) + .9 * print_
    photo = over(photo, skin, cv2.GaussianBlur(hole.astype(np.float32), (0, 0), .5)[..., None])
    # Sky and leaves show between her curls: they are greener than any hair.
    near = cv2.GaussianBlur(photo, (0, 0), .8)
    hair = area(SIZE, HAIR, .7) * (1 - step(near[..., 1] / np.maximum(near[..., 2], 1), .76, .88))[..., None]
    for ring in EARRINGS:
        hair = hair * (1 - area(SIZE, ring, .7))
    photo = over(photo, dyed(photo, ([0, 25, 45, 70, 95, 125, 160, 205, 255], [4, 34, 66, 104, 138, 172, 203, 232, 252]), (.45, .87, 1.465), (.64, .95, 1.235)), hair)
    # Where the glasses went into it, a few strands; and the brows they hid.
    light, dark, brow = [np.float32(colour) + .8 * print_ for colour in ((104, 160, 212), (24, 44, 78), (38, 60, 94))]
    for points, widths, colour, strength in (
            ([(188, 35), (194, 41), (198.5, 48), (202, 57), (205, 65)], (1.6, 2.4, 1.6), light, .8),
            ([(191.5, 35), (198, 41), (203, 49), (206, 58)], (1, 1.6, 1), light, .7),
            ([(189, 38.5), (194, 44), (197.6, 51), (200, 58)], (.8, 1.5, 1), dark, .85),
            ([(186.6, 36.5), (190.6, 42), (193.8, 47.5), (196, 53.5), (198.4, 59), (201.4, 64)], (1, 1.5, 1.3), dark, .95),
            ([(192, 37), (199, 44), (203.5, 53), (206, 61)], (.6, 1.1, .6), dark, .8),
            ([(143.5, 46), (140.5, 52), (138.6, 59), (138.4, 66)], (.8, 1.6, 1), dark, .75),
            ([(141.5, 46), (138, 52.5), (136.4, 59), (135.5, 67)], (1, 1.8, 1), light, .7),
            ([(162.6, 49.6), (158.4, 47.6), (153, 47), (148.4, 49), (144.6, 53.4)], (1.4, 2.3, 2, 1.4, .7), brow, .85),
            ([(174, 46.6), (177.4, 43), (182, 41), (186.6, 41.6), (190.6, 44.4)], (1.4, 2.2, 1.9, 1.3, .7), brow, .85)):
        photo = stroke(photo, points, widths, colour, strength)
    lips = area(SIZE, [(157.5, 83.6), (163, 81.2), (169, 77.4), (174, 75), (180, 74.2), (186, 74), (191, 74.6), (196, 74.2), (192.5, 77.6), (187, 80.4), (181, 82.6),
                       (174, 83.6), (166, 84)], .8)
    jacket = area(SIZE, [(60, 308), (66, 277), (66, 237), (70, 197), (78, 157), (90, 141), (104, 135), (140, 123), (150, 117), (205, 129), (240, 145), (250, 167),
                         (255, 217), (268, 247), (280, 277), (290, 307), (285, 330), (262, 330), (254, 308), (240, 300), (200, 301)], 1.5)
    # Her sash, her neck, and both her hands.
    for bare in ([(101.4, 136.6), (120, 133.4), (138.6, 128.4), (150, 132), (164.3, 143.4), (175.7, 157.7), (190, 174), (207, 192), (218.6, 210.6), (227, 230.6),
                  (234.3, 253.4), (240, 276), (212, 262), (198.6, 256.3), (195.7, 252), (188.6, 234.9), (180, 218.4), (170, 203.4), (160, 189), (150, 176.3),
                  (140, 163.4), (130, 149.9), (120, 140.6), (110, 137)],
                 [(147.5, 117), (155, 128), (160.5, 139), (170, 149), (182, 163), (206, 191), (217, 183), (217, 176), (209.5, 166), (202.5, 153), (194.5, 136), (194.5, 117)],
                 [(128, 250), (150, 254.5), (195, 257), (212, 257.5), (217, 263), (217, 269), (213, 270), (221, 286), (227, 297), (225, 301), (213, 304.5), (196, 304),
                  (190, 302), (181, 292), (174, 282.5), (150, 286.5), (130, 288), (110, 288.5), (110, 282), (116, 265), (122, 256)],
                 [(243, 283), (246, 273), (252, 266), (260, 262.5), (266, 264), (271, 270), (273.5, 279), (283, 283), (290, 292), (290, 307), (282, 309), (272, 313),
                  (262, 311), (252, 306), (240, 302)]):
        jacket = jacket * (1 - area(SIZE, bare))
    # Cloth is redder than what shows between, and less than the ribbon she cuts.
    near = cv2.GaussianBlur(photo, (0, 0), 1)
    red = near[..., 2] / np.maximum(near[..., 1], 1)
    jacket = jacket * (step(red, 1.5, 1.62) * (1 - step(red, 2.2, 2.5)))[..., None]
    return over(over(photo, photo * (.82, .72, .88), lips), photo * (1.12, .82, .96), jacket)


# --- The Chief --------------------------------------------------------------------------------------------------------
GREY = (.68, .93, 1.26), (.82, .96, 1.14)
MOUSTACHE = [(211.7, 170.3), (207.5, 171.6), (203.6, 176.5), (202.6, 181.7), (206, 186.6), (213.3, 189), (223.3, 189), (232, 185.6), (238.8, 181.6), (246.9, 177.4),
             (255, 175.8), (261.7, 174), (266.7, 176.4), (273.8, 178.4), (278.6, 183.2), (285, 186.8), (291.9, 186.8), (297.6, 183), (299.6, 176.7),
             (298.3, 170.8), (294.2, 169), (293.4, 172), (295, 175), (291.7, 178), (290, 173.3), (286.6, 164.6), (280.6, 155.9), (274.4, 150.8), (265, 149),
             (260, 150), (253.3, 148.9), (246.4, 150), (239.6, 151.7), (229.3, 157.6), (222.4, 164.5), (218.4, 172.8), (215.6, 176.6), (212.7, 177),
             (211.6, 174.6), (212.9, 171.7)]
# From his temple, over his ear and down his neck, without what shows between the locks.
LOCKS = [(167.5, 98.5), (168.6, 104), (169.4, 108), (168.6, 110.5), (170.2, 112.4), (170.6, 114.2), (172, 113.6), (172.6, 116), (172.8, 119), (171.6, 121), (171, 124),
         (168.4, 127), (168.8, 129.6), (167.4, 132.6), (167.8, 135), (169.4, 137.6), (169.2, 141), (168.4, 144), (169.4, 147), (170, 151), (170.2, 154),
         (172, 156), (170.4, 157.4), (167.8, 158.8), (165.4, 161.4), (163, 161.4), (161, 162.4), (159.8, 160.6), (158.6, 158), (156.2, 156), (156.6, 153),
         (153.6, 151.6), (151.2, 148.6), (151, 145), (150, 142.4), (148.4, 143.2), (146.4, 141), (142, 138.2), (136, 136), (131, 135), (124.6, 137.6),
         (121, 143), (119.8, 150), (120.4, 160), (122.6, 169), (127, 176.4), (132, 181), (138.6, 184.6), (144, 190), (145.4, 196), (144.6, 205), (142, 214),
         (136, 217), (133, 219.5), (129, 221.4), (125, 219), (122, 214), (122, 209.5), (120.6, 210), (117.5, 214.4), (114, 214.2), (110.8, 211), (109, 208.8),
         (104, 206.4), (100.6, 202), (101.6, 199.6), (104.4, 202), (108.6, 202.2), (112.6, 201.4), (114.4, 199.4), (111, 198.6), (109.5, 196.6), (103, 198.4),
         (97, 197), (92.6, 193), (92.6, 189), (96.4, 190), (99, 190.6), (102.6, 189.4), (105.6, 186.6), (104.8, 184.4), (97, 184.4), (92, 184), (89.5, 181),
         (86.6, 180.4), (85.2, 175.5), (86.6, 170), (91.5, 164.6), (97, 162), (99.6, 160), (101, 154.8), (98, 155.4), (97, 154), (92, 150.6), (90.8, 147.8),
         (92.6, 147.6), (96, 151), (101, 149.6), (106, 146), (109, 143.2), (104, 143.8), (99.4, 142.2), (97, 137.6), (98.4, 136.8), (103, 141.6), (109, 140),
         (115, 135.4), (117, 132.2), (111.8, 128.6), (113, 127.4), (121.7, 126.5), (130, 122), (138, 116), (146.5, 110), (153, 105), (160, 100)]


def chief(photo, print_):
    station = read(ASSETS / "chief-station.webp")[:512, :512]
    shape = station.shape[:2]
    y, x = np.mgrid[:shape[0], :shape[1]].astype(np.float32)
    near = cv2.GaussianBlur(station, (0, 0), .9)
    # Skin and lamplight are more colourful than his grey, and the ink is of every colour.
    his = np.maximum(1 - step((near[..., 2] - near[..., 0]) / np.maximum(near.max(2), 24), .56, .66), station.mean(2) < 48).astype(np.float32)[..., None]
    grey = dyed(station, ([0, 14, 205, 255], [14, 16, 198, 214]), *GREY)
    photo, mouth, deep = laughing(photo, [(212, 81.4), (216, 80), (221, 78.8), (227, 78.4), (233, 79), (238, 80.8), (242, 83)], 5, np.zeros(WIDE, np.float32), 40)
    teeth = (1 - step(deep, .36, .56)) * step(u, 212, 215) * (1 - step(u, 234, 238))
    tongue = step(deep, .7, .92) * step(u, 217, 222) * (1 - step(u, 231, 236))
    inside = over(over(np.full_like(photo, (9, 17, 33)), (166, 202, 234), teeth[..., None]), (52, 78, 146), tongue[..., None])
    photo = over(photo, inside + .6 * print_, mouth)
    # What stays of his black hair greys too, on both sides of his face.
    for place, soft, tones in (
            ([(162, 78), (169, 67), (179, 58), (182, 63), (183, 84), (180, 91), (176, 88), (172, 85), (167.8, 84), (163, 86), (162, 91), (163, 97), (166, 102),
              (171, 107), (175.6, 108), (175, 119), (172, 122), (167, 120), (162, 114), (159, 109), (157, 100), (156, 93), (153, 87), (159, 83)], 1, (38, 150)),
            ([(244, 61), (250, 62), (250, 68), (255, 70), (259, 78), (259, 91), (254.5, 90), (252, 80), (247.5, 71)], .8, (52, 160))):
        dark = (1 - step(photo @ LUMA, 100, 135))[..., None]
        photo = over(photo, dyed(photo, ([18, 128], tones), *GREY), area(SIZE, place, soft) * dark)
    before = photo
    locks = area(shape, LOCKS, .5) * his
    # The strands under his cap at the station are hidden: those next to them are laid a first time, higher, under the kepi.
    under = locks * area(shape, [(110, 95), (176, 95), (176, 140), (120, 140)], 1)
    for part, to in ((under, (161.4, 81.6)), (locks, (161.6, 87.4))):
        paint, cover = placed(grey, part, (122, 145), to, .48, -8)
        photo = over(photo, paint + print_, cover)
    ear = area(SIZE, [(163.1, 86.6), (167.8, 84.8), (172.6, 87.6), (177.3, 92.4), (180, 98), (178.8, 103.8), (175, 107), (170.3, 105.8), (165.6, 101), (162.9, 95.4), (162.4, 90.5)])
    kepi = area(SIZE, [(148, 51), (162.6, 77.4), (169, 68), (176, 60.5), (186, 52.2), (176, 39), (156, 39)])
    photo = over(photo, before, np.maximum(ear, kepi))
    # A laugh lifts both ends of the moustache, and his nose stays over it.
    raised = (y + (x - 262) ** 2 * .0044).astype(np.float32)
    paint, cover = [cv2.remap(part, x, raised, cv2.INTER_CUBIC) for part in (grey, area(shape, MOUSTACHE, .5) * his)]
    paint, cover = placed(paint, cover, (262, 152), (225.4, 66.4), (.57, .48), -1)
    nose = area(SIZE, [(212, 61), (232, 60.4), (231.4, 66.6), (226.4, 67.6), (222.4, 67), (216.6, 68.4), (212, 67.8)], .7)
    photo = over(photo, paint + print_, cover * (1 - nose))
    brow = np.float32((38, 44, 54)) + .8 * print_
    photo = stroke(photo, [(210, 52), (205, 50.2), (199.4, 50.8), (194.6, 54), (191.6, 59.6)], (1.5, 2.7, 2.9, 2.2, .9), brow, .9)
    return stroke(photo, [(223, 51.4), (227, 49.6), (232, 50.4), (236, 53.6), (238.6, 57)], (1.5, 2.5, 2.4, 1.7, .7), brow, .9)


album = painted()
rows, columns = np.mgrid[:album.shape[0], :album.shape[1]]
grain = cv2.GaussianBlur(np.random.default_rng(3).normal(0, 1, album.shape[:2]).astype(np.float32), (0, 0), .57)
dots = np.where(columns % 2, -1.4, 1.4) + np.where(rows % 2, -1.1, 1.1)
print_ = (grain / grain.std() * 5.5 + dots).astype(np.float32)[..., None]
for (left, top), retouched in (((512, 0), gerard), ((0, 683), mayor), ((1024, 341), chief)):
    place = np.s_[top:top + HIGH, left:left + WIDE]
    album[place] = retouched(album[place], print_[place])
# The quality it was first saved with: what is not retouched comes back closest to what it was.
save(ASSETS / "band-album.webp", album, 89)
