#!/usr/bin/env python3
"""What moves of the baker of the shed: his face when he is himself, his jaw when he is not, his padlock, and his water.

    python tools/baker-face.py [--look <dir>]

The scene shows him as flat sprites. Nothing of them is painted again. Himself (`shed_baker_lucid.webp`), he speaks:
the bake

- lifts his head off his shoulders, and with it his jaw and his neck, in one piece: the scene draws the neck in rows, each
  a little less turned than the one above it, so that it stretches where skin does and no joint is seen;
- lays his own lower lip, chin and cheeks along other outlines for the shapes of speech, the dark of a mouth behind
  them: one jaw for each, neck and all. His moustache is lifted off to lie over it;
- makes his brown eye whole, for it to look about and blink. The blind one is never touched;
- gives him back the eye he has, on three cels where it was painted like the other one: he looks up from his dough with
  two that see, and gets up, himself, with two that do not;
- cuts his two brows and the loose ends of his hair;
- opens his lips on the cels where he says his last line, standing and walking away (`shed_baker_cels.webp`);
- draws his jaw up, for the words he mumbles away with himself (`shed_baker_drift.webp` and the cels of its loop): his
  mouth hangs open there, and only what moves of it is cut.

The beast (`shed_baker_feral.webp`, and the two cels where he puts his hand down) snarls: his jaw is pulled down from
between his two rows of teeth, and the pull is lost in his neck, so that there is no edge to it. His padlock is lifted off
the plate of the post, over what the game's own picture of the open one shows behind it, for his chain to knock it.

The bowl Hugo holds out (`shed_hands_bowl.webp`) is painted full. The water is lifted out of it, to go down as he drinks.
What it hid is the wall and the floor of the same bowl painted empty (`src/assets/baker-bowl.webp`), in the light of this
one: the two were not painted in the same sun.

`public/assets/sprites/shed_baker_face.webp` holds the pieces. `src/render/baker-face.json` says where each is in the
sheet and where it was on its painting, in that painting's own pixels: drawn there, they are the painting. It also says
how loud his snarl is, for his jaw to go with it.
`--look` also writes sheets to check by eye.
"""
import json
import subprocess
import sys
from functools import cache
from pathlib import Path
from typing import NamedTuple

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import SPRITES, Sheet, bled, grey, look, published, run_in, smooth  # noqa: E402
from retouch import ROOT, area, curve, ink, over  # noqa: E402

LAYOUT = ROOT / "src/render/baker-face.json"
CELS = ROOT / "src/render/shed-baker.json"
PLATES = ROOT / "public/assets/plates"
AUDIO = ROOT / "public/assets/audio"
NAME = "shed_baker_face"

# The ink of these paintings, BGR.
INK = np.array((14, 12, 18), np.float32)


@cache
def painted(name):
    """A sprite: its paint, run on past its edge, and how much of each pixel it covers."""
    pixels = np.asarray(Image.open(SPRITES / f"{name}.webp").convert("RGBA")).astype(np.float32)
    paint, cover = pixels[..., 2::-1], pixels[..., 3:] / 255
    return np.where(cover > .02, paint, bled(paint, cover)).astype(np.float32), cover


def grid(box, fine):
    """The middle of every pixel of a `box` (left, top, right, bottom) drawn `fine` times as large."""
    x0, y0, x1, y1 = box
    yy, xx = np.mgrid[0:(y1 - y0) * fine, 0:(x1 - x0) * fine].astype(np.float32)
    return (xx + .5) / fine - .5 + x0, (yy + .5) / fine - .5 + y0


def seen(source, x, y):
    out = cv2.remap(source, np.asarray(x, np.float32), np.asarray(y, np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return out if out.ndim == 3 else out[..., None]


def within(picture, box):
    return picture[box[1]:box[3], box[0]:box[2]]


def reduced(picture, box):
    out = cv2.resize(picture, (box[2] - box[0], box[3] - box[1]), interpolation=cv2.INTER_AREA)
    return out if out.ndim == 3 else out[..., None]


# ---------------------------------------------------------------- his head, off his shoulders

# Around his head and neck, from the jaw down inside the straps: wider than what his shoulders let through.
HEAD = [(120, -2), (314, -2), (314, 110), (286.4, 110), (285.4, 123.6), (290, 130), (295, 139), (297, 160), (292, 190), (198, 190), (191, 172), (186.4, 157), (184.6, 142), (184.6, 130),
        (186.4, 126.2), (183.6, 124.6), (172, 127), (120, 127)]
# Where his jaw and his neck are drawn by themselves from, all the way across.
JAW_TOP = 130
# What his shoulders let through: bounded by the shade beside his neck on one side, by plain skin on the others.
NECK = [(187, 100), (187.2, 126), (187.2, 139), (190.4, 150), (196.4, 160.5), (205, 170), (217, 178), (240, 183), (262, 180), (277, 171), (284, 160), (287, 148), (287.4, 136), (286.4, 128.4),
        (284.4, 124.4), (286, 100)]
# His shoulders, down to a little under the first row of his trunk the scene draws by itself (TRUNK in src/render/baker-face.ts).
SHOULDERS = (118, 253)
# Behind his jaw, where his neck goes on: seen only when his head moves off it.
NAPE_LEFT = [(180, 128.6), (184, 127.2), (200, 127.2), (204, 150), (184, 150)]
NAPE_RIGHT = [(272, 117), (284, 124.4), (288, 128), (290, 150), (272, 150)]

# The loose hair on each side of his head: every lock of it, from where it leaves his scalp (`root`) to its tips.
HAIR = {"hairLeft": [
    dict(inside=[(177, 26), (164, 24), (157, 33), (148, 46), (138, 48), (136, 74), (146, 79), (160, 73), (172, 75), (179, 62), (176, 46), (179, 34)], root=(181, 52), tip=(146, 62)),
    dict(inside=[(172, 69), (160, 67), (146, 73), (138, 76), (138, 104), (154, 108), (161, 106), (163, 96), (164, 86), (170, 80), (176, 79)], root=(174, 84), tip=(146, 92)),
], "hairRight": [
    dict(inside=[(248, 15), (258, 2), (276, 10), (292, 14), (302, 28), (302, 36), (286, 41), (272, 45), (262, 36)], root=(262, 30), tip=(292, 26)),
    dict(inside=[(272, 41), (284, 37), (300, 32), (308, 38), (308, 72), (302, 102), (286, 104), (290.6, 90), (292, 70), (289, 58), (282, 53)], root=(276, 50), tip=(304, 62)),
]}


def lifted(cover, piece):
    """What is left of a figure under a piece cut from it, so that the two together are as solid as they were: soft edges included."""
    return np.where(piece > .999, 0, 1 - (1 - cover) / np.maximum(1 - cover * piece, 1e-3) * (cover < 1)).clip(0, 1) * (cover > 0)


def hair(cover):
    """His loose hair, and his head without it."""
    yy, xx = np.mgrid[0:cover.shape[0], 0:cover.shape[1]].astype(np.float32)
    bare, pieces = cover, {}
    for side, locks in HAIR.items():
        loose = np.zeros_like(cover)
        for lock in locks:
            (rx, ry), (tx, ty) = lock["root"], lock["tip"]
            along = ((xx - rx) * (tx - rx) + (yy - ry) * (ty - ry)) / np.hypot(tx - rx, ty - ry) ** 2
            loose = np.maximum(loose, area(cover.shape, lock["inside"], .8) * smooth((along - .1) / .4)[..., None])
        pieces[side] = cover * loose
        bare = lifted(bare, loose)
    return bare.astype(np.float32), pieces


def shoulders(paint, cover):
    """His body from the collar down to his belly, open where his neck comes through."""
    top, bottom = SHOULDERS
    kept = cover * (1 - area(cover.shape, NECK, 2.2)) * (1 - area(cover.shape, [(0, -2), (471, -2), (471, 116), (286, 116), (286, 124), (187, 125), (0, 125)], .5))
    kept[bottom:] = 0
    return paint, kept.astype(np.float32)


def nape(paint, cover):
    """What is behind his jaw: the shade of his collar on one side, the top of his shoulder on the other, each under its line."""
    shape = cover.shape
    left, right = (area(shape, side, .6) for side in (NAPE_LEFT, NAPE_RIGHT))
    out = over(np.full_like(paint, paint[132:138, 184:188].mean((0, 1))), paint[131:137, 286:291].mean((0, 1)), np.repeat(right, 3, 2))
    out = ink(out, [(184, 127.4), (203, 127.4)], 2.2, INK)
    out = ink(out, [(271, 117), (284, 125), (288, 128.6)], 2.2, INK)
    return out, np.maximum(left, right)


# ---------------------------------------------------------------- his brown eye

EYE_BOX = (186, 58, 224, 94)
# The crease over the lid, the line of the lashes where it meets the white, and the lower lid.
CREASE = [(190, 82), (192.4, 77), (194.4, 73.4), (196.6, 70.6), (199.2, 68), (202, 66), (205, 64.8), (208, 64.6), (211, 66.2), (213.6, 69), (216, 72), (219, 75.6)]
LASHES = [(190, 86), (194.6, 80.6), (196, 77.2), (197.5, 74.4), (199.5, 71.8), (202, 70.3), (204, 69.8), (206, 69.3), (208, 69.5), (210, 70.7), (212, 72.6), (213.8, 74.2), (219, 78)]
LOWER = [(190, 86), (194.6, 80.6), (196.4, 79.6), (198, 79.9), (201, 80.2), (204, 80), (207, 79.4), (209, 78.2), (211, 76.3), (213.8, 74.2), (219, 78)]
IRIS, IRIS_WIDE = (204.45, 74.55), 5.1
# Away with himself his eyes are shut (`shed_baker_drift.webp`): that face laid over this one, and his lid on it, from its crease to its line.
DRIFT_TO_LUCID = np.float32([[.87891073, -.44271214, 84.87946264], [.44271214, .87891073, -70.75074839]])
SHUT_CREASE = [(190, 78), (196, 75.6), (197.4, 70), (200, 65.6), (204, 62.4), (208, 61.4), (211.6, 63), (214, 66), (219, 68)]
SHUT_LINE = [(190, 78), (196, 75.8), (200, 73.2), (204, 71.2), (208, 69), (212, 67.2), (214, 66.4), (219, 66)]
# Where he looks, in pixels of the painting, and how much of that his lid follows.
LOOKS = {"At": (0, 0, 0), "Down": (-.4, 3., .3), "Held": (2.6, 2.3, .2), "Aside": (-3.4, .5, 0), "Away": (3.3, -.4, 0), "Up": (1.7, -2.1, -.12)}
LIDS = {"open": 0., "low": .36, "half": .68}


def eye(paint, asleep, look_at, lid):
    """His brown eye looking somewhere, its lid part of the way down (1 is shut): the skin of his own shut lid over an iris made whole."""
    fine = 6
    xx, yy = grid(EYE_BOX, fine)
    row = lambda line: np.interp(xx, *np.array(curve(line)).T).astype(np.float32)
    crease, lashes, lower = row(CREASE), row(LASHES), row(LOWER)
    dx, dy, follows = LOOKS[look_at]
    down = min(1, lid + follows * (1 - lid))
    among = smooth((xx - 193.5) / 3) * smooth((215.5 - xx) / 3)
    meet = lower - .6 * max(0, down)
    edge = np.where(down >= 0, lashes + (meet - lashes) * down, lashes + (lashes - crease) * down)
    edge = lashes + (edge - lashes) * among
    out = seen(paint, xx, yy)

    if lid < 1 and (look_at != "At" or lid):
        # The ball: white, darker under the lid and in its corners, and the iris taken from the painting.
        white = np.array((164, 200, 232), np.float32) * (1 - .45 * np.exp(-np.clip(yy - edge, 0, None) / 1.5) - .3 * smooth((np.abs(xx - 205) - 5) / 5))[..., None]
        away = np.hypot(xx - IRIS[0] - dx, yy - IRIS[1] - dy)
        # The top of the painted iris is under his lashes: there it is as its foot is.
        foot = seen(paint, xx - dx, 2 * (IRIS[1] + dy) - yy - dy)
        iris = over(seen(paint, xx - dx, yy - dy), foot, smooth((IRIS[1] + dy - 2.2 - yy) / 1.2)[..., None])
        iris = iris * (1 - .35 * np.exp(-np.clip(yy - edge, 0, None) / 1.5))[..., None]
        ball = over(white, iris, np.clip((IRIS_WIDE - away) * 1.6, 0, 1)[..., None])
        opening = np.clip((yy - edge) * 1.6 + .5, 0, 1) * np.clip((lower - yy) * 1.4 + .5, 0, 1) * ((xx > 195.4) & (xx < 213.6))
        out = over(out, ball, opening[..., None].astype(np.float32))

    if abs(down) > .01:
        # What shows of the lid is its lower part: the rest is still folded under the crease.
        shows = np.clip((edge - crease) / np.maximum(meet - crease, 1), .2, 1)
        v = 1 - np.clip((edge - yy) / np.maximum(edge - crease, .5), 0, 1) * shows
        skin = seen(asleep, xx, row(SHUT_CREASE) + v * (row(SHUT_LINE) - 1.4 - row(SHUT_CREASE)))
        skin = skin * (1 - .25 * (1 - smooth((yy - crease) / 2.5)))[..., None]
        out = over(out, skin, (np.clip((edge - yy) * 1.6 + .5, 0, 1) * smooth((yy - crease + .6) / 1.6) * among)[..., None].astype(np.float32))
        # His lashes go with its edge, a little thinner as it shuts.
        thin = 1 - .25 * max(0, down)
        line = ((118 - seen(paint, xx, lashes + (yy - edge) / thin).mean(2)) / 92).clip(0, 1) * np.clip(2.7 * thin - np.abs(yy - edge + 1.3 * thin), 0, 1)
        out = over(out, INK, (line * among)[..., None].astype(np.float32))
    x0, y0, x1, y1 = EYE_BOX
    rx, ry = grid(EYE_BOX, 1)
    soft = smooth((rx - x0 + .5) / 5) * smooth((x1 - .5 - rx) / 5) * smooth((ry - y0 + .5) / 4) * smooth((y1 - .5 - ry) / 5)
    return reduced(out, EYE_BOX).clip(0, 255), soft[..., None].astype(np.float32)


# ---------------------------------------------------------------- the lower part of his face, in each painting

class Jaw(NamedTuple):
    """The lower part of his face in a painting. His head hangs to one side, and his jaw opens along it."""
    box: tuple          # what is drawn again: left, top, right, bottom
    at: tuple           # the middle of his lips
    across: tuple       # which way is across his face…
    down: tuple         # …and down it
    lips: list          # the line his lips meet on, from one end of the moustache to the other
    sides: tuple        # how far to the left and right of his lips the jaw comes down: all of it, then none
    reach: float        # how far down the skin follows
    size: float = 1.    # how large his face is, beside the lucid one
    behind: float = 4.  # how far up the dark of his mouth goes, where a moustache lies over it
    aside: float = 0.   # how far along them from there they part: the painted line is not always centred under his nose


SEATED = Jaw(box=(186, 84, 288, 172), at=(236., 108.6), across=(.967, -.254), down=(.254, .967), sides=((-16, -42), (18, 44)), reach=54, aside=-1.8,
             lips=[(196, 117), (203, 115.6), (208, 115.2), (214, 114), (222, 112.3), (230, 109.8), (236, 108.6), (244, 105.6), (252, 102.5), (258, 100.5), (264, 98.5), (272, 96)])
# Up, his face bowed: with his hand on his heart, then walking away. Each in the pixels of a cel of src/render/shed-baker.json.
STANDING = Jaw(box=(100, 84, 156, 126), at=(127., 101.8), across=(.947, -.32), down=(.32, .947), sides=((-9, -23), (9, 19)), reach=22, size=.52, behind=.3,
               lips=[(104, 105), (112, 104.4), (118, 104.8), (124, 103.2), (128, 101.6), (134, 99.4), (139, 95.6), (147, 89), (152, 86)])
WALKING = Jaw(box=(112, 78, 166, 120), at=(139., 95.6), across=(.959, -.284), down=(.284, .959), sides=((-9, -21), (9, 18.5)), reach=22, size=.52, behind=.3,
              lips=[(112, 97), (118, 96), (124, 95.5), (130, 96.2), (136, 96.4), (141, 95), (146, 92.4), (151, 89.6), (156, 86), (162, 81)])


def on_face(jaw, x, y):
    """A place of the painting as how far across his face it is from the middle of his lips, and how far down it."""
    dx, dy = np.asarray(x) - jaw.at[0], np.asarray(y) - jaw.at[1]
    return dx * jaw.across[0] + dy * jaw.across[1], dx * jaw.down[0] + dy * jaw.down[1]


# ---------------------------------------------------------------- his brows and his moustache

BROWS = {
    "browLeft": [(210.6, 42), (213.4, 44.4), (214.4, 48.6), (213.4, 53), (207, 58.6), (198.6, 62.4), (192.4, 66), (189, 71), (187, 76.4), (184.4, 76), (184, 69), (187.4, 62), (193, 57.6), (199.6, 54), (204.4, 48.6), (207.4, 44)],
    "browRight": [(224.6, 43.4), (226.4, 41), (229.4, 41), (233.6, 43.4), (240, 46), (248, 45.2), (255.4, 46.2), (260.6, 50), (264, 56.4), (260.6, 56.4), (254.4, 52.6), (246, 53), (238, 52.8), (231, 50.6), (226.4, 47.6)],
}
MOUSTACHE = [(199.4, 112), (203, 110.8), (205, 106.4), (208.4, 101.4), (213, 98.6), (218, 97.6), (222, 97.4), (227, 98.6), (231.6, 98.4), (235.4, 96), (238.4, 92.4), (242, 90), (246, 89.2), (252, 90.4), (258, 92.8),
             (263, 95.2), (265.4, 93.4), (267.4, 90.4), (269, 91.6), (267, 96), (267, 100.4), (264, 103), (262.4, 106.4), (257.4, 107), (252.4, 104.6), (246, 106), (241.4, 107.6), (237, 109.8), (232, 110.6), (226, 112.2),
             (221, 113.8), (216, 115.2), (212, 117.4), (207.6, 117), (203, 115.2)]


def rimmed(mask):
    """A mask with a little of the skin round it, more than was healed behind it: laid back where it was, nothing shows."""
    return cv2.GaussianBlur(cv2.dilate(mask.astype(np.float32), np.ones((5, 5), np.uint8)), (0, 0), .9)[..., None]


def moustache(shape):
    """The two halves of his moustache, and the edge of his lip under it. Over his mouth each ends with its own hair: with a rim of skin there, it would hide how he opens it."""
    u, v = (place[..., None] for place in on_face(SEATED, *np.meshgrid(np.arange(shape[1]), np.arange(shape[0]))))
    whole, over_mouth = area(shape, MOUSTACHE, .5), smooth((25 - np.abs(u)) / 5) * smooth((v + 5) / 2)
    halves = {}
    for name, side in (("moustacheLeft", -1), ("moustacheRight", 1)):
        half = whole * smooth((u * side + 2) / 3)
        halves[name] = (rimmed(half) * (1 - over_mouth) + half * over_mouth).astype(np.float32)
    return halves, (rimmed(whole) * over_mouth * (1 - whole)).astype(np.float32)


def healed(paint, hole):
    """The skin under a brow: what is round it, run in."""
    flat = cv2.inpaint(paint.clip(0, 255).astype(np.uint8), (hole[..., 0] > .02).astype(np.uint8), 4, cv2.INPAINT_TELEA).astype(np.float32)
    return over(paint, cv2.GaussianBlur(flat, (0, 0), .7), np.clip(hole * 1.5, 0, 1))


def shaved(paint):
    """His face without the two ends of his moustache: the tone of his cheeks, and a little of their grain. Its middle hardly moves, and stays."""
    shape = paint.shape
    u, _ = on_face(SEATED, *np.meshgrid(np.arange(shape[1]), np.arange(shape[0])))
    hole = cv2.dilate(area(shape, MOUSTACHE, .5), np.ones((3, 3), np.uint8))[..., None] * smooth((np.abs(u) - 9) / 5)[..., None]
    # Only plain skin is asked: not the ink of his cheeks, nor the pink of his lip.
    plain = (paint[..., 2] > 150) & (paint[..., 2] - paint[..., 0] > 60) & (paint[..., 1] > 104)
    plain = cv2.erode(plain.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    x0, y0, x1, y1 = 184, 78, 288, 140
    _, tone = run_in(paint, hole.astype(np.float32), (x0, y0, x1, y1), plain, soft=1.5, reaches=(2, 4, 8, 16))
    grain = (paint - cv2.GaussianBlur(paint, (0, 0), 3))[118:140, 222:256]
    grain = np.tile(np.vstack([np.hstack([grain, grain[:, ::-1]]), np.hstack([grain, grain[:, ::-1]])[::-1]]), (2, 2, 1))[:y1 - y0, :x1 - x0]
    out = paint.copy()
    out[y0:y1, x0:x1] = over(paint[y0:y1, x0:x1], tone + grain * .5, hole[y0:y1, x0:x1])
    return out.clip(0, 255).astype(np.float32)


# ---------------------------------------------------------------- his mouth

# Each shape: how many pixels his lower lip comes down, half how wide the lips part, how square the opening is (`n`), and
# how much they are drawn together (`purse`). The letters are those of src/render/lips.json. The line they meet on goes up
# on one side, as in a smile: a mouth that opens along much of it is a grin, whatever he says.
SHAPES = {
    "a": dict(drop=0),
    "b": dict(drop=-.9),
    "c": dict(drop=2.1, half=9.5, n=2.6, purse=.04),
    "h": dict(drop=4.2, half=10, n=2.4, purse=.03),
    "i": dict(drop=6, half=10.5, n=2.3, purse=.03),
    "j": dict(drop=7.6, half=11, n=2.3, purse=.03),
    "k": dict(drop=9, half=11.5, n=2.3, purse=.04),
    "m": dict(drop=3.8, half=12, n=2.6, purse=-.03),
    "n": dict(drop=5.5, half=12.5, n=2.5, purse=-.02),
    "q": dict(drop=4.3, half=6.8, n=2.2, purse=.26),
    "r": dict(drop=6, half=7.8, n=2.2, purse=.22),
    "s": dict(drop=7.6, half=8.8, n=2.2, purse=.18),
}
# The few that can be seen of a face so bowed. It is half as large, and opens further for its size, or nobody would see it
# speak. Its cheeks are up: these are narrow, or it would laugh.
BOWED = {
    "h": dict(drop=2.4, half=5, n=2.2, purse=.04),
    "j": dict(drop=4, half=5, n=2.1, purse=.06),
    "r": dict(drop=3, half=3.7, n=2.1, purse=.2),
}


def mouth(jaw, paint, drop, half=18., n=2.4, purse=0.):
    """His lower face with his lower lip `drop` pixels down: lip, chin and cheeks follow, less and less towards the neck and the ears."""
    fine, size = 4, jaw.size
    u, v = on_face(jaw, *grid(jaw.box, fine))
    line = np.interp(u, *on_face(jaw, *np.array(curve(jaw.lips)).T)).astype(np.float32)
    at = lambda u, v: seen(paint, jaw.at[0] + u * jaw.across[0] + v * jaw.down[0], jaw.at[1] + u * jaw.across[1] + v * jaw.down[1])
    across = np.abs(u - jaw.aside) / half
    part = np.clip(1 - across ** n, 0, 1) ** (1 / n)
    # Under the lip the whole jaw comes down, further out than the lips part.
    (left, far_left), (right, far_right) = jaw.sides
    comes = smooth((u - far_left) / (left - far_left)) * smooth((far_right - u) / (far_right - right))
    y = v.copy()
    for _ in range(14):
        near = np.clip(1 - (y - line) / (9 * size), 0, 1)
        y = v - drop * (part * near + comes * (1 - near)) * (1 - smooth((y - line) / jaw.reach)) * (v > line)
    x = u + u * purse * np.exp(-((y - line - 5 * size) / (11 * size)) ** 2) * smooth((38 * size - np.abs(u)) / (16 * size))
    below = v > line + max(drop, 0) * part
    face = at(x, np.where(below, np.maximum(y, line), v))
    if drop > 0:
        edge = line + drop * part
        dark = np.full((*u.shape, 3), INK, np.float32)
        # His tongue, low and far back in the dark.
        tongue = np.clip(1 - (across / .62) ** 2, 0, 1) ** .5 * smooth((drop - 3) / 4)
        rise = smooth((v - (line + drop * (1 - .42 * tongue))) / 1.6) * (tongue > 0)
        dark = over(dark, np.array((56, 56, 122), np.float32), (rise * .85)[..., None])
        opening = np.clip((edge - v) * 1.5 + .5, 0, 1) * np.clip((v - line + jaw.behind) * 2, 0, 1) * (across < 1)
        face = over(face, dark, opening[..., None].astype(np.float32))
        # His lower lip all along the opening, wet and lit on top, and a line between it and the dark.
        under, full = (v - edge) / size, 4.2 * np.clip(1 - across ** 3, 0, 1) ** .5 * min(1, .55 + drop / size / 9)
        lip = np.array((112, 142, 208), np.float32) * (1.1 - .32 * smooth(under / 3.4))[..., None]
        face = over(face, lip, (np.clip(under + .6, 0, 1) * np.clip(full - under + .4, 0, 1) * .8)[..., None].astype(np.float32))
        rim = np.clip(1. - np.abs(under - .1), 0, 1) * (across < 1) * .6
        face = over(face, np.array((34, 40, 80), np.float32), rim[..., None].astype(np.float32))
    return reduced(face, jaw.box).clip(0, 255), fading(jaw.box, top=9, soft=7)


def fading(box, top, soft):
    """1 inside a box, going to nothing on its edges: over `soft` pixels, and from `top` pixels down."""
    (x0, y0, x1, y1), (x, y) = box, grid(box, 1)
    return (smooth((x - x0 + .5) / soft) * smooth((x1 - .5 - x) / soft) * smooth((y - y0 - top) / (soft - 1)) * smooth((y1 - .5 - y) / (soft + 1)))[..., None].astype(np.float32)


# ---------------------------------------------------------------- what he mumbles

class Hanging(NamedTuple):
    """The mouth of a man away with himself, hanging open: its two edges, from the corner that hangs to the other."""
    top: list  # under his moustache
    lip: list  # along his lower lip


# In `shed_baker_drift.webp`, then in the cels of its loop.
HANGING = {
    "drift": Hanging([(210.5, 106.5), (208, 98), (208, 89.5), (212, 85.8), (216, 83), (220, 81.5), (226, 82), (234.3, 87.2)], [(210.5, 106.5), (213, 101), (216, 98), (220, 95), (226, 91), (234.3, 87.2)]),
    33: Hanging([(195.5, 120), (195.8, 115), (198, 111.6), (203, 108), (210, 107.5), (215.3, 111.4)], [(195.5, 120), (200, 118.8), (205, 116.6), (210, 113.2), (215.3, 111.4)]),
    34: Hanging([(193.5, 118), (193.6, 113), (195, 109), (199, 105.5), (204, 102.5), (210, 103.5), (214.5, 106.6)], [(193.5, 118), (199, 116.2), (204, 114), (210, 110), (214.5, 106.6)]),
    35: Hanging([(187, 82.5), (185, 76), (186, 69.5), (188.4, 65), (194, 62.1), (200.7, 61), (210.1, 66)], [(187, 82.5), (190.7, 77.1), (194, 72.7), (199.6, 68.8), (205, 67.2), (210.1, 66)]),
    36: Hanging([(190.7, 90.6), (188.5, 83), (189, 76.9), (193.1, 71.3), (200.7, 69.7), (208.4, 71.3), (212, 73.7)], [(190.7, 90.6), (193.4, 84.1), (197.3, 80.8), (201.8, 76.9), (207.9, 75.2), (212, 73.7)]),
    37: Hanging([(187.7, 89.1), (185, 82), (185.4, 73.9), (189.7, 70), (197.4, 68.9), (204.1, 69.8), (209.1, 71.6)], [(187.7, 89.1), (190.2, 83.3), (194.1, 78.3), (199.7, 74.7), (205.2, 73.1), (209.1, 71.6)]),
    38: Hanging([(186, 90), (183, 83), (182.2, 75.8), (186.9, 71.3), (191.3, 67.8), (198, 68.6), (206.3, 71.4)], [(186, 90), (188.6, 84.7), (191.3, 80.2), (196.3, 76.9), (202.4, 73.6), (206.3, 71.4)]),
    39: Hanging([(184.8, 92.8), (182.2, 86), (181.8, 79.1), (184, 76.5), (188.4, 70.8), (194.6, 70.8), (205.1, 74.2)], [(184.8, 92.8), (187.3, 87.4), (189.6, 83), (195.7, 79.7), (201.2, 75.8), (205.1, 74.2)]),
}
# How much of it he shuts, a step at a time, and how far down his chin and his cheeks follow.
SHUTS, FOLLOWS = (.3, .57, .84), 34.


def mumbling(paint, hanging, share):
    """His lower lip drawn up over a `share` of his open mouth, with what hangs from it. Only what moved covers anything: the rest is the painting."""
    fine, middle = 4, np.add(hanging.lip[0], hanging.lip[-1]) / 2
    left, top, right, bottom = *np.floor(middle - (30, 26)).astype(int), *np.ceil(middle + (40, 46)).astype(int)
    box = int(left), int(top), int(right), int(bottom)
    corner, wide = np.array(hanging.lip[0]), np.hypot(*np.subtract(hanging.lip[-1], hanging.lip[0]))
    across = np.subtract(hanging.lip[-1], corner) / wide
    down = np.array((-across[1], across[0]))
    along = lambda edge: np.array([((place - corner) @ across, (place - corner) @ down) for place in np.array(edge)])
    edge, lip = along(hanging.top), along(hanging.lip)
    # How far up each part of his lip can go: to the highest the edge over it goes, and nowhere at the corners.
    steps = np.linspace(0, wide, 80)
    spans = [(a, b) if a[0] <= b[0] else (b, a) for a, b in zip(edge, edge[1:])]
    highest = np.array([min((np.interp(at, *zip(a, b)) for a, b in spans if a[0] <= at <= b[0]), default=0.) for at in steps])
    open_by = np.clip(np.interp(steps, *lip.T) - highest, 0, None).astype(np.float32)
    open_by = cv2.GaussianBlur(open_by[None], (0, 0), 3)[0] * np.clip(np.minimum(steps, wide - steps) / 4, 0, 1) ** .6
    xx, yy = grid(box, fine)
    u, v = (xx - corner[0]) * across[0] + (yy - corner[1]) * across[1], (xx - corner[0]) * down[0] + (yy - corner[1]) * down[1]
    line, rise = np.interp(u, *lip.T), np.interp(u, steps, open_by, left=0, right=0) * share
    y = v.copy()
    for _ in range(18):
        y = v + rise * (1 - smooth((y - line - 3) / FOLLOWS))
    y = np.where(v >= line - rise, np.maximum(y, line), v)
    face = seen(paint, corner[0] + u * across[0] + y * down[0], corner[1] + u * across[1] + y * down[1])
    moved = np.clip((y - v) * 4, 0, 1)[..., None].astype(np.float32)
    cover = reduced(moved, box)
    return (reduced(face * moved, box) / np.maximum(cover, 1e-3)).clip(0, 255), cover, box


# ---------------------------------------------------------------- the beast on his chain

class Bite(NamedTuple):
    """The mouth of the beast in a painting of him, his teeth clenched."""
    line: list        # where his two rows of teeth meet
    ends: tuple       # the corners of his mouth
    size: float = 1.  # how large his face is, beside the older painting


# Crouched (`shed_baker_feral.webp`), then on the two cels he pulls with: his hand on its way to the floor, and on it.
BITES = {
    "feral": Bite([(226, 142), (234, 139.5), (240, 137.6), (250, 136.8), (262, 136.8), (275, 138), (281, 140), (288, 143)], (232, 283)),
    27: Bite([(172, 117), (179, 115), (184, 113.6), (192, 112.8), (200, 112.4), (208, 112.8), (214, 113.6), (220, 115.5), (226, 118)], (181.5, 219), .826),
    26: Bite([(160, 116), (168, 114.6), (174, 113.8), (182, 113.2), (190, 113), (198, 113.2), (204, 113.6), (210, 115), (216, 117)], (170, 207.5), .826),
}
# How far his jaw can drop, in pixels of the older painting, in how many steps, and how far down the skin follows. Any further is his lunge.
GAPE, WIDER, SLACK = 8., 4, 46.


def snarling(paint, bite, share):
    """His jaw dropped by a `share` of all it can, between his two rows of teeth."""
    (left, right), fine = bite.ends, 4
    drop, reach, top = GAPE * share * bite.size, SLACK * bite.size, int(min(y for _, y in bite.line)) - 6
    box = int(left) - 8, top, int(right) + 9, int(top + drop + reach) + 14
    xx, yy = grid(box, fine)
    line = np.interp(xx, *np.array(curve(bite.line)).T).astype(np.float32)
    gap = drop * np.clip(1 - ((xx - (left + right) / 2) / ((right - left) / 2)) ** 2, 0, 1) ** .55
    y = yy.copy()
    for _ in range(14):
        y = yy - gap * (1 - smooth((y - line - 6 * bite.size) / reach))
    face = seen(paint, xx, np.where(yy > line + gap, np.maximum(y, line), yy))
    deep = np.clip((yy - line) / np.maximum(gap, .01), 0, 1)[..., None]
    dark = np.array((9, 11, 24), np.float32) * (1 - deep) + np.array((18, 24, 62), np.float32) * deep
    opening = np.clip((yy - line) * 1.5 + .5, 0, 1) * np.clip((line + gap - yy) * 1.5 + .5, 0, 1) * (gap > .3)
    return reduced(over(face, dark, opening[..., None].astype(np.float32)), box).clip(0, 255), fading(box, top=0, soft=5), box


def loudness(names, rate=22050, every=25):
    """How loud a sound is, 25 times a second, 0 to 1. Of several recordings, the loudest at each moment: nothing tells the scene which one is heard."""
    loud = np.zeros(0)
    for name in names:
        heard = subprocess.run(["ffmpeg", "-v", "error", "-i", str(AUDIO / f"{name}.mp3"), "-ac", "1", "-ar", str(rate), "-f", "f32le", "-"], capture_output=True, check=True).stdout
        wave = np.frombuffer(heard, np.float32)
        wave = np.pad(wave, (0, -len(wave) % (rate // every))).reshape(-1, rate // every)
        level = np.sqrt((wave ** 2).mean(1))
        level = np.convolve(level / level.max(), (.25, .5, .25), "same")
        loud = np.maximum(np.pad(loud, (0, max(0, len(level) - len(loud)))), np.pad(level, (0, max(0, len(loud) - len(level)))))
    return [round(float(level), 2) for level in loud]


# The body of his padlock on the post, in pixels of `plate_shed_post.webp`, and how far round it its line and its shade go.
LOCK, LOCK_RIM = [(707, 287.2), (717.2, 276.2), (810.3, 258.8), (813.2, 261.2), (834.7, 340), (824.7, 351.3), (732, 370.5), (728.8, 366.7)], 2.8
# The wood and the chain behind it: the first picture of `src/render/shed-padlock.webp` (tools/shed-padlock.mjs), and where it goes.
LOCK_PLACE = (695, 245, 855, 385)


def padlock(sheet):
    """His padlock off the post, and what it hid."""
    plate = np.asarray(Image.open(PLATES / "plate_shed_post.webp").convert("RGB"))[..., ::-1].astype(np.float32)
    bare = np.asarray(Image.open(ROOT / "src/render/shed-padlock.webp").convert("RGB"))[..., ::-1].astype(np.float32)
    x0, y0, x1, y1 = LOCK_PLACE
    fine = 4
    inside = cv2.fillPoly(np.zeros(((y1 - y0) * fine, (x1 - x0) * fine), np.uint8), [np.round((np.array(LOCK) - (x0, y0)) * fine).astype(np.int32)], 1)
    beyond = cv2.distanceTransform(1 - inside, cv2.DIST_L2, 5) / fine
    body = reduced(np.clip(LOCK_RIM + .5 - beyond, 0, 1).astype(np.float32), LOCK_PLACE)
    sheet.add("lockPlace", bare[:y1 - y0, :x1 - x0], body, x0, y0)
    sheet.add("lock", within(plate, LOCK_PLACE), body, x0, y0)


# ---------------------------------------------------------------- the bowl of water

# The line of the water along the far wall, and the ink along the near rim, in pixels of `shed_hands_bowl.webp`.
WATERLINE = [(17, 64), (21, 58), (25.6, 53), (28, 50.7), (31, 48.3), (35, 45.8), (40, 43.3), (45, 41.1), (50, 39.2), (55, 37.6), (60, 36), (70, 33.4), (80, 31.4), (90, 29.8), (100, 28.7), (110, 27.8), (120, 27.2),
             (130, 26.9), (140, 26.9), (150, 27.3), (160, 28), (170, 29.2), (180, 31), (190, 33), (200, 36), (205, 38), (210, 40.4), (215, 43.6), (219, 46.8), (222, 49.4), (227, 54), (232, 60)]
NEAR_RIM = [(14.5, 40), (15.5, 45), (18, 48.5), (22, 51.5), (26, 54), (30, 56), (36, 58.2), (42, 60), (50, 62), (60, 64.5), (70, 66.3), (80, 67.6), (90, 68.4), (100, 68.8), (110, 69), (120, 69), (130, 69), (140, 68.8),
            (150, 68), (160, 67), (170, 65.5), (180, 63.5), (190, 60.8), (200, 57.6), (210, 54), (216, 51.2), (222, 48.8), (226, 46), (229, 43), (230.5, 40)]
# The inside of that bowl, and of the same one painted empty (`src/assets/baker-bowl.webp`): an ellipse, its middle and its two half-widths.
INSIDE, INSIDE_EMPTY = (122.5, 38.5, 108., 30.5), (170., 59., 154.3, 49.)
# How thick the near rim is, which hides more of the water as it goes down.
RIM = 9


def under(points, box, fine=8):
    """How far every pixel of a `box` is under a line that goes on level at both ends, in pixels: less than 0 over it."""
    path, (x0, y0, x1, y1) = curve(points), box
    path = np.vstack([(x0 - 99, path[0][1]), path, (x1 + 99, path[-1][1]), (x1 + 99, y1 + 99), (x0 - 99, y1 + 99)])
    below = cv2.fillPoly(np.zeros(((y1 - y0) * fine, (x1 - x0) * fine), np.uint8), [np.round((path + .5 - (x0, y0)) * fine).astype(np.int32)], 1)
    return reduced((cv2.distanceTransform(below, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - below, cv2.DIST_L2, 5)) / fine, box)[..., 0]


def light(paint, known, spread):
    """The light of a painting without its drawing, asked only where it is `known`."""
    return np.maximum(cv2.GaussianBlur(paint * known[..., None], (0, 0), spread) / np.maximum(cv2.GaussianBlur(known, (0, 0), spread), 1e-4)[..., None], 1)


def drained(paint, u, v, deep):
    """The wall and the floor that the water hides, each pixel so `deep` under its line: drawn as in the bowl painted empty, in the light of the one in his hand."""
    x, y, w, h = INSIDE_EMPTY
    empty = np.asarray(Image.open(ROOT / "src/assets/baker-bowl.webp").convert("RGB"))[..., ::-1].astype(np.float32)
    empty = cv2.bilateralFilter(cv2.remap(empty, x + u * w, y + v * h, cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE), 5, 14, 2.2)
    inside = (np.hypot(u, v) < .96).astype(np.float32)
    lit = light(empty, inside, 7)
    drawing = .55 * grey(empty) / grey(lit) + .45 * empty / lit
    # The sun of the sill lies on one side of that bowl, and not on this one: only what both sides share is its shape.
    shade = grey(light(empty, inside, 5))
    shade = (shade + shade[:, ::-1]) / 2
    shade /= np.median(shade[(inside > 0) & (deep > 0)])
    dry = inside * (deep < -1.2)
    unstained = dry * (grey(paint) > grey(light(paint, dry, 6)) * .93)[..., 0] > 0
    _, tone = run_in(paint, (deep > -1).astype(np.float32)[..., None], (0, 0, *paint.shape[1::-1]), unstained)
    return tone * (1 + (drawing - 1) * smooth((deep + .5) / 3)[..., None]) * (1 + (shade - 1) * .8 * smooth((deep - .5) / 9)[..., None])


def bowl(sheet):
    """The water of the bowl Hugo holds out, what it hides, and the near rim, which lies over both."""
    paint, cover = painted("shed_hands_bowl")
    box = 0, 0, paint.shape[1], 90
    paint, cover = within(paint, box), within(cover, box)
    deep, near = under(WATERLINE, box), under(NEAR_RIM, box)
    x, y = grid(box, 1)
    u, v = (x - INSIDE[0]) / INSIDE[2], (y - INSIDE[1]) / INSIDE[3]
    inside = np.clip(.9 - near, 0, 1) * (np.hypot(u, v) < 1)
    sheet.add("bowlBare", drained(paint, u, v, deep).clip(0, 255), (smooth((deep + 3.2) / 1.6) * inside)[..., None], 0, 0)
    water = np.clip(deep + 1.8, 0, 1)
    # It goes on a little behind the rim: lowered, it still reaches it.
    sheet.add("bowlWater", bled(paint, (water * (near < -1.6))[..., None]), (water * np.clip(2.5 - near, 0, 1))[..., None], 0, 0)
    sheet.add("bowlRim", paint, (np.clip(near + 1.4, 0, 1) * np.clip(RIM + 1 - near, 0, 1))[..., None] * cover, 0, 0)


# ---------------------------------------------------------------- the sheet

# His brows, eyes, nose and cheeks, which go a little further than his skull when he turns.
FACE = [(184, 50), (194, 39), (212, 34), (230, 33), (252, 34), (266, 45), (270, 60), (271, 78), (270, 91), (262, 97.5), (246, 98.5), (234, 103), (218, 105.5), (206, 106), (195, 98), (185, 84), (182, 66)]


def himself(sheet):
    """Everything of the lucid painting that moves, added to the sheet."""
    paint, cover = painted("shed_baker_lucid")
    shape = cover.shape
    rows = np.broadcast_to(np.arange(shape[0])[:, None, None], shape)
    asleep = cv2.warpAffine(painted("shed_baker_drift")[0], DRIFT_TO_LUCID, shape[1::-1], flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    bare, loose = hair(cover)
    brows = {name: area(shape, inside, .5) for name, inside in BROWS.items()}
    skin = healed(shaved(paint), np.maximum(*brows.values()))
    sheet.add("nape", *nape(paint, cover), 0, 0)
    head = bare * area(shape, HEAD, .6)
    # It goes on a little under his jaw, which starts there.
    sheet.add("head", skin, head * (rows < JAW_TOP + 3), 0, 0)
    for name, piece in loose.items():
        sheet.add(name, paint, piece, 0, 0)
    sheet.add("shoulders", *shoulders(paint, cover), 0, 0)
    sheet.add("face", skin, area(shape, FACE, 4), 0, 0)
    for name, brow in brows.items():
        sheet.add(name, paint, rimmed(brow), 0, 0)
    halves, lipped = moustache(shape)
    for name, half in halves.items():
        sheet.add(name, paint, half, 0, 0)
    lipped = over(skin, paint, lipped)
    for letter, lips in SHAPES.items():
        lower, soft = mouth(SEATED, lipped, **lips)
        jaw, part = skin.copy(), (rows >= JAW_TOP).astype(np.float32)
        within(jaw, SEATED.box)[:] = over(within(skin, SEATED.box), lower, soft)
        within(part, SEATED.box)[:] = np.maximum(within(part, SEATED.box), soft)
        sheet.add(f"mouth-{letter}", jaw, head * part, 0, 0)
    for look_at in LOOKS:
        for lid, down in LIDS.items():
            sheet.add(f"eye-{look_at}-{lid}", *eye(paint, asleep, look_at, down), *EYE_BOX[:2])
    sheet.add("eye-shut", *eye(paint, asleep, "At", 1.), *EYE_BOX[:2])


def cel(n):
    """One cel of his painted movements: its paint and its cover."""
    baker = json.loads(CELS.read_text())
    x, y, w, h = baker["cels"][n][:4]
    return [layer[y:y + h, x:x + w] for layer in painted(baker["sprite"])]


def followed(jaw, paint, other):
    """The same face in another painting of him: looked for there by its own drawing, from its eyes to its chin."""
    x0, y0, x1, y1 = jaw.box[0], jaw.box[1] - 24, jaw.box[2], jaw.box[3]
    here, there = (cv2.cvtColor(picture.clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY) for picture in (paint, other))
    face = here[y0:y1, x0:x1]
    _, _, _, (x, y) = cv2.minMaxLoc(cv2.matchTemplate(there, face, cv2.TM_CCOEFF_NORMED))
    until = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6)
    _, found = cv2.findTransformECC(face, there, np.float32([[1, 0, x], [0, 1, y]]), cv2.MOTION_EUCLIDEAN, until, None, 3)
    turned, moved = found[:, :2], found[:, 2] - found[:, :2] @ (x0, y0)
    to = lambda place: tuple(turned @ place + moved)
    dx, dy = np.round(np.subtract(to(jaw.at), jaw.at)).astype(int)
    box = (jaw.box[0] + dx, jaw.box[1] + dy, jaw.box[2] + dx, jaw.box[3] + dy)
    return jaw._replace(box=tuple(int(edge) for edge in box), at=to(jaw.at), across=tuple(turned @ jaw.across), down=tuple(turned @ jaw.down), lips=[to(place) for place in jaw.lips])


def bowed(sheet):
    """The mouths of his last line, said standing and walking away: a set for each cel it may be said on, in the pixels of that cel."""
    played = json.loads(CELS.read_text())["sequences"]
    up = played["rise"]["frames"][-1]["cel"]
    away = [frame["cel"] for frame in played["walk"]["frames"]]
    # He sets off from the pose he stood in: after that first cel, the face is the one he walks with.
    for n, like, jaw in [(up, up, STANDING), (away[0], up, STANDING)] + [(n, away[2], WALKING) for n in away[1:]]:
        paint, cover = cel(n)
        his = followed(jaw, cel(like)[0], paint)
        for letter, lips in BOWED.items():
            lower, soft = mouth(his, paint, **lips)
            sheet.add(f"bowed-{n}-{letter}", lower, soft * within(cover, his.box), *his.box[:2])


# His two eyes on a cel that has them right, in its pixels: the middle of each, and how far it is taken from there. And
# where the cels that have one of them wrong are to have it.
RIGHT, EYES = 74, {"brown": ((145.6, 46.6), (9.5, 8)), "blind": ((175.5, 40.1), (13, 9.4))}
WRONG = {5: ("brown", (129.4, 46)), 72: ("blind", (191.6, 40.2)), 73: ("blind", (179.3, 38.8))}


def mended(sheet):
    """The eye he should have, for the cels where it was painted like the other one."""
    for n, (eye, (to_x, to_y)) in WRONG.items():
        (x, y), (wide, tall) = EYES[eye]
        box = (round(to_x) - 16, round(to_y) - 12, round(to_x) + 17, round(to_y) + 13)
        across, down = grid(box, 1)
        across, down = across - to_x, down - to_y
        soft = 1 - smooth((np.hypot(across / wide, down / tall) - .68) / .32)
        sheet.add(f"mended-{n}", seen(cel(RIGHT)[0], x + across, y + down), soft[..., None] * within(cel(n)[1], box), *box[:2])


def away(sheet):
    """His jaw as he mumbles, for each painting he may mumble in."""
    for name, hanging in HANGING.items():
        paint, cover = painted("shed_baker_drift") if name == "drift" else cel(name)
        for step, share in enumerate(SHUTS, 1):
            jaw, moved, box = mumbling(paint, hanging, share)
            sheet.add(f"mumble-{name}-{step}", jaw, moved * within(cover, box), *box[:2])


def beast(sheet):
    """His jaw as he snarls, for each painting he may snarl in."""
    for name, bite in BITES.items():
        paint, cover = painted("shed_baker_feral") if name == "feral" else cel(name)
        for step in range(1, WIDER + 1):
            jaw, soft, box = snarling(paint, bite, step / WIDER)
            sheet.add(f"snarl-{name}-{step}", jaw, soft * within(cover, box), *box[:2])


def main():
    sheet = Sheet(512)
    himself(sheet)
    bowed(sheet)
    mended(sheet)
    away(sheet)
    beast(sheet)
    padlock(sheet)
    bowl(sheet)
    pixels, alpha, _ = published(NAME, sheet, LAYOUT, part="pieces", quality=90, more={"snarl": loudness(["snarl_1", "snarl_2", "snarl_3"])})
    if "--look" in sys.argv:
        look(sys.argv[sys.argv.index("--look") + 1], "sheet", over(np.full_like(pixels, (40, 66, 104)), pixels, alpha), 2)


if __name__ == "__main__":
    main()
