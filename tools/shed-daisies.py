"""The daisies laid on a string where the mower stood in its shed: thirteen of them and an empty loop, the same thirteen
gone brown, and the row once the fourteenth is in.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/shed-daisies.py

Writes src/assets/shed-daisies.webp, shed-daisies-faded.webp and shed-daisies-whole.webp, clear all round, two pixels for
one of the stage; src/scenes/flowers.ts lays them on the floor.

Every flower is one of the oxeye daisies of the dawn (dawn_wildlife), taken off its clump: its head, a stem of its own
length and a leaf here and there. The string is the one of the post office (search-views/post), and the scrap under it is
torn off the delivery slip of the parcels (find-dispatch). They lie in the perspective of the chalked rectangle of
plate_loc_shed, along its long side, clear of the tracks that show up there on Friday.
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, area, ink, laid, over, read, save, shifted, strand, warped

# The picture's corner and size on the stage, and how many of its pixels make one of the stage.
LEFT, TOP, WIDE, HIGH, FINE = 610, 436, 232, 142, 2
SIZE = (WIDE * FINE, HIGH * FINE)
SHAPE = SIZE[::-1]
DARK = (18, 27, 42)
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))

# The chalked rectangle, from its far corner to the right, the near and the left one, in pixels of the painting; the
# stage shows the middle band of it. Across the rectangle is one, along it is 3.2: a ring on that floor is then as flat
# as the lid of the barrel.
CHALK = [(838.3, 591.7), (1016.7, 639.3), (695, 903.3), (478.3, 838.3)]
FLOOR = np.array([[FINE, 0, -LEFT * FINE], [0, FINE, -TOP * FINE], [0, 0, 1]]) @ cv2.getPerspectiveTransform(
    np.float32([(0, 0), (1, 0), (1, 3.2), (0, 3.2)]), np.float32([(x / 1.2, y * 853 / 1024 - 66.5) for x, y in CHALK]))


def seen(across, along, up=0.):
    """A point of the floor in the picture, or one held `up` stage pixels over it."""
    x, y, w = FLOOR @ (across, along, 1.)
    return x / w, y / w - up * FINE


# How far across the rectangle the string runs, where its first loop is, at the far end, and how much further the next one.
STRING, FIRST, NEXT = .75, .15, .1
row = lambda i, across=0., along=0.: (STRING + across, FIRST + NEXT * i + along)

SHEET = cv2.imread(str(RAW / "dawn_wildlife.png"), cv2.IMREAD_UNCHANGED).astype(np.float32)
OPEN, CLOSING = SHEET[588:784, 672:896], SHEET[588:784, 448:672]
# Each open head: a line round it that leaves its stem out, its heart, and half its width.
HEADS = {
    "tall": ([(76, 40), (82, 28), (96, 24), (116, 23), (134, 28), (146, 44), (146, 54), (140, 59), (131.5, 62.3), (128.5, 66), (121, 69), (114, 67), (111.5, 62.5), (106, 64), (102, 68), (100, 62), (92, 60.7), (87, 60.3), (78, 54)], (111, 46.5), 32),
    "left": ([(45, 78), (48, 64), (60, 57), (73, 55), (83, 56), (84.5, 60.3), (92, 60.8), (96, 62.5), (102, 64), (102, 80), (96, 92), (86, 92), (80, 85), (77, 88), (76, 97), (56, 97), (46, 90)], (76, 76), 26),
    "right": ([(120, 76), (124, 68), (131.8, 62.8), (140, 60.2), (143, 57.5), (166, 59), (182, 72), (180, 92), (166, 97), (154, 100), (146, 96), (142, 92), (137, 90), (128, 91), (121, 84)], (151, 77), 28),
}
# Each closing one, seen from the side: a line round it, and its neck.
SHUT = {
    "tall": ([(93, 38), (104, 30), (118, 30), (140, 34), (139, 44), (131, 60), (121, 64), (111, 64), (102, 58), (94, 46)], (116, 61)),
    "left": ([(61, 66), (72, 60), (92, 57), (102, 66), (99, 86), (92, 94), (84, 94), (74, 85), (62, 76)], (89, 90)),
    "right": ([(133, 64), (140, 56), (158, 56), (169, 64), (162, 76), (155, 84), (144, 87), (136, 80)], (145, 84)),
}
# A leaf: a line round it, where it holds to the stem, and its tip.
LEAF = ([(54, 129), (57, 123), (62, 120), (64, 118.5), (68, 119), (70, 117), (74, 119), (78, 122.5), (79.5, 117.5), (83, 121), (86, 128), (89, 132), (86, 134.5), (82, 134), (77, 131), (73.5, 132), (70, 129.5), (66, 129), (62, 127.5), (57, 129)], (88, 133), (55, 128.5))
# The flowers from the far end of the row, the one that comes last first: the head, how far it is turned about its heart, how it leans, whether it is
# seen the other way round, and whether a leaf is left on its stem. Then those that close as they dry.
FLOWERS = [("tall", 10, -4, False, False), ("right", -20, 6, True, True), ("left", 15, -8, False, False), ("tall", -25, 5, True, False), ("right", 5, -6, False, True),
           ("left", -10, 8, True, False), ("tall", 22, 0, False, False), ("left", 0, -6, False, True), ("right", 18, 7, True, False), ("tall", -12, -7, False, False),
           ("left", 25, 4, True, True), ("right", -8, -3, False, False), ("tall", 6, 8, True, False), ("right", 14, -5, True, True)]
SIDEWAYS = {2, 5, 8, 11}


def turned(degrees):
    c, s = np.cos(np.radians(degrees)), np.sin(np.radians(degrees))
    return np.array([[c, -s], [s, c]])


def lifted(source, outline, matrix, point, spot):
    """What a painting shows inside an outline, taken through a matrix, `point` of it on the `spot`: its paint, and where it is."""
    alpha = source[..., 3:] / 255 * area(source.shape[:2], outline, .5)
    place = np.eye(3)
    place[:2, :2], place[:2, 2] = matrix, np.array(spot) - matrix @ np.array(point)
    out = warped(np.dstack([source[..., :3] * alpha, alpha]), place, SIZE, cv2.BORDER_CONSTANT)
    mask = out[..., 3:].clip(0, 1)
    return out[..., :3] / np.maximum(mask, 1e-3), mask


def wider(mask, by):
    fine = cv2.resize(mask, None, fx=4, fy=4, interpolation=cv2.INTER_LINEAR)
    fine = cv2.dilate(fine, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (round(by * 8) + 1,) * 2))
    return cv2.resize(fine, SIZE, interpolation=cv2.INTER_AREA)[..., None]


def thread(path, half, thick, body):
    """A strand ready to be laid `thick` wide: what is finer than a pixel there is melted first, or it would sparkle."""
    source, points = path
    pixel = body / thick
    return cv2.GaussianBlur(strand(source, points, half), (0, 0), sigmaX=.8 * pixel, sigmaY=1.6 * pixel)


CLUMP = over(np.float32([[(26, 40, 40)]]), OPEN[..., :3], OPEN[..., 3:] / 255)
STEM = thread((CLUMP, [(107, 68), (106.3, 80), (107.5, 95), (110, 110), (111.5, 125)]), 1.9, 5, 5.9)
TWINE = thread((read(RAW / "search-views/post.png"), [(48, 565), (88, 588), (130, 601), (170, 623), (189, 650)]), 5.4, 4.4, 14.5)
TWINE = TWINE.mean((0, 1)) + (TWINE - TWINE.mean((0, 1))) * 1.35
# The white of the petals and the string in the light of this floor.
SHADE = np.array([.72, .87, .95], np.float32)


# A petal by itself, the way it falls.
PETAL = [(89, 58.5), (91, 55), (97.5, 51), (102.5, 52), (102, 54.5), (98, 58), (95, 60), (91, 60.3)]


def dried(paint, how):
    """Green and white gone to ochre, by their own light and dark; what was yellow stays darker."""
    light = paint.mean(2, keepdims=True) / 255
    yellow = ease((paint[..., 2:3] - paint[..., :1]) / 255, .45, .7) * (paint[..., 2:3] > paint[..., 1:2])
    return over(np.array(how, np.float32) * light, paint * (.55, .5, .58), yellow)


def withered(name, seed):
    """An open head after three days: each petal shorter by its own measure, and brown at its tip."""
    outline, (hx, hy), half = HEADS[name]
    h, w = OPEN.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    x, y = (x - hx) / half, (y - hy) / half / .62
    away, way = np.hypot(x, y), np.arctan2(y, x)
    curl = 1.3 + .24 * np.sin(5 * way + seed) + .2 * np.sin(8 * way + 2.3 * seed)
    from_ = np.where(away < .38, 1, (.38 + (away - .38) * curl) / np.maximum(away, 1e-3))
    alpha = OPEN[..., 3:] * area((h, w), outline, .5)
    paint = dried(OPEN[..., :3], (120, 178, 224)) * (1 - .42 * ease(away * from_, .62, 1.02)[..., None])
    return cv2.remap(np.dstack([paint, alpha]), (hx + x * from_ * half).astype(np.float32), (hy + y * from_ * half * .62).astype(np.float32), cv2.INTER_LINEAR)


# The scrap: what is left of the slip, along the tear from its right side to its left one, in pixels of its painting.
TEAR = [(357, 112), (349, 127), (331, 132), (318, 149), (296, 152), (279, 167), (255, 166), (236, 181), (210, 176), (188, 190), (160, 186), (139, 201), (112, 196), (90, 210), (64, 206)]


def scrap():
    slip = cv2.imread(str(ASSETS / "find-dispatch.webp"), cv2.IMREAD_UNCHANGED).astype(np.float32)
    size = slip.shape[:2]
    paper = (slip[..., :3] * (1.36, 1.44, 1.36)).clip(0, 250)
    paper = ink(paper, TEAR, 5, (190, 224, 242))
    alpha = slip[..., 3:] / 255 * area(size, [(64, 30), (364, 30), *TEAR], .8)
    scale, turn = .275 / 300, turned(4)
    lay = np.eye(3)
    lay[:2, :2] = turn * scale
    lay[:2, 2] = np.array(row(4.7, -.022)) - lay[:2, :2] @ (64, 34)
    out = warped(np.dstack([paper * alpha, alpha]), FLOOR @ lay, SIZE, cv2.BORDER_CONSTANT)
    mask = out[..., 3:].clip(0, 1)
    return out[..., :3] / np.maximum(mask, 1e-3), mask


def flowers(kind):
    """Each flower of the row: its stem from the cut end to the neck, and the painted pieces on it, the head last."""
    rng = np.random.default_rng(11)
    loose, old, made = kind != "whole", kind == "faded", []
    everything = [(0, 0), (224, 0), (224, 196), (0, 196)]
    for i, (name, turn, lean, mirrored, leaf) in enumerate(FLOWERS):
        # The Mail Carrier lays them by eye. The last time, the whole row is put straight.
        a, b, c, d = rng.normal(0, 1, 4).clip(-1.6, 1.6)
        if loose and not i:
            continue
        far = .25 + (.018 if i % 2 else -.012)
        top, low = row(i, -far - .012 * a * loose, .012 * b * loose), row(i, .125 + .008 * c, (-.01 * b + .006 * d) * loose)
        neck, foot, middle = seen(*top, 1.6 if old else 3.4), seen(*low), seen(*row(i))
        sag = 1.2 + (2.4 + 1.6 * a) * old
        stem = [foot, middle, ((middle[0] + neck[0]) / 2, (middle[1] + neck[1]) / 2 + sag), neck]
        along = np.degrees(np.arctan2(neck[1] - middle[1], neck[0] - middle[0]))
        pieces = []
        if leaf:
            outline, base, tip = LEAF
            hold = np.array(middle) * .45 + np.array(neck) * .55
            own = np.degrees(np.arctan2(tip[1] - base[1], tip[0] - base[0]))
            green = np.dstack([dried(OPEN[..., :3], (130, 220, 262)), OPEN[..., 3:]]) if old else OPEN
            pieces.append(lifted(green, outline, turned(along + (28 if i % 4 else -24) - own) * (.5 if old else .62), base, hold))
        if old and i in SIDEWAYS:
            # Some close as they dry: those lie on their side, in line with their stem.
            outline, throat = SHUT[name]
            shut = np.dstack([dried(CLOSING[..., :3], (112, 170, 214)), CLOSING[..., 3:]])
            pieces.append(lifted(shut, outline, turned(along + 90 + lean) * .72, throat, neck))
        else:
            outline, heart, half = HEADS[name]
            size = 10.5 * FINE * (1 + .03 * d) / half
            shape = turned(lean) @ np.diag([size, size * (.56 + .02 * c)]) @ turned(turn) @ np.diag([-1 if mirrored else 1, 1 / .62])
            pieces.append(lifted(withered(name, i) if old else OPEN, everything if old else outline, shape, heart, (neck[0], neck[1] - 1.6)))
        made.append((i, stem, pieces))
    return made


def painted(picture, kind):
    """The row laid on a picture of the floor."""
    made, old = flowers(kind), kind == "faded"
    stalk = dried(STEM, (165, 285, 345)) if old else STEM
    line = [*(seen(*row(i, .006 * (-1) ** i)) for i, *_ in made), seen(*row(13.6, .015)), seen(*row(14.1, .045))]
    if kind == "whole":
        ends = [[line[0], seen(*row(-.45, .015)), seen(*row(-.8, .06)), seen(*row(-.9, .12))]]
    else:
        # The fourteenth loop, open on the floor.
        line.insert(0, seen(*row(.38)))
        ends = [[seen(*row(-.24 + .62 * np.cos(a), .078 * np.sin(a))) for a in np.linspace(0, 2 * np.pi, 17)],
                [line[0], seen(*row(.1, .06)), seen(*row(-.15, .125)), seen(*row(-.7, .16))]]
    loop = lambda i, side: [seen(*row(i, .012 + side * np.sin(a), .03 * np.cos(a))) for a in np.linspace(0, np.pi, 7)]
    string = lambda out, path, thick=4.4: laid(out, TWINE * SHADE, 14.5, path, thick)
    covers = lambda path, thick: laid(np.zeros((*SHAPE, 3), np.float32), np.full((4, 60, 3), 255, np.float32), .5, path, thick)[..., :1] / 255
    slip, flat = scrap()
    # The light comes from the window on the left: what lies there throws its shadow to the right.
    cast = np.maximum.reduce([covers(path, 4) for path in (line, *ends)])
    for _, stem, pieces in made:
        cast = np.maximum.reduce([cast, covers(stem, 5), *(mask for _, mask in pieces)])
    for dx, dy, soft in ((3.4, 2.6, 2.2), (1.6, 1.4, .8)):
        picture = over(picture, DARK, .5 * shifted(cast, dx, dy, soft))
    for i, stem, pieces in made:
        picture = string(picture, loop(i, -.026), 3.6)
        picture = laid(picture, stalk, 5.9, stem, 4.6 if old else 5)
        for paint, mask in pieces[:-1]:
            picture = over(over(picture, DARK, .9 * wider(mask, .8)), paint, mask)
    picture = over(picture, DARK, .55 * shifted(flat, 2.6, 2.4, 1.6))
    picture = over(over(picture, DARK, wider(flat, 1.1)), slip, flat)
    for path in (*ends, line):
        picture = string(picture, path)
    for i, *_ in made:
        picture = string(picture, loop(i, .03), 3.6)
    if old:
        rng = np.random.default_rng(5)
        petal = np.dstack([dried(OPEN[..., :3], (124, 182, 226)), OPEN[..., 3:]])
        for i in np.linspace(1.2, 13.6, 9):
            spot = seen(*row(i + .3 * rng.normal(), -.25 + .055 * rng.normal(1.6, 1) * rng.choice((-1, 1))))
            paint, mask = lifted(petal, PETAL, np.diag([.66, .4]) @ turned(rng.uniform(0, 360)), (96, 56), spot)
            picture = over(over(over(picture, DARK, .4 * shifted(mask, 1.2, 1.2, .8)), DARK, .8 * wider(mask, .7)), paint * SHADE, mask)
    for *_, pieces in made:
        paint, mask = pieces[-1]
        paint = (paint + .6 * (paint - cv2.GaussianBlur(paint, (0, 0), 1.))) * SHADE
        picture = over(picture, DARK, .45 * shifted(mask, 2.2, 3.2, 1.6))
        picture = over(over(picture, DARK, .95 * wider(mask, 1.2)), paint.clip(0, 255), mask)
    return picture


def main():
    for kind, name in (("fresh", "shed-daisies"), ("faded", "shed-daisies-faded"), ("whole", "shed-daisies-whole")):
        # Laid once on black and once on white: what differs is what still shows of the floor.
        black, white = (painted(np.full((*SHAPE, 3), ground, np.float32), kind) for ground in (0, 255))
        there = 1 - (white - black).mean(2, keepdims=True) / 255
        save(ASSETS / f"{name}.webp", black / np.maximum(there, 1e-3), 88, there)


if __name__ == "__main__":
    main()
