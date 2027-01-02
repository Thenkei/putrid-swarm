"""What the village comes out of at the last dawn (src/render/finale-dawn.ts): the mist of the valley, which swells behind
the garden's fence, rolls over the garden and passes us.

Nobody is cut out here. The two paintings of that garden line up to the pixel, and the mist goes between them: behind it
the garden is full. What is published is the mist, where it may be, and the shape of what stands before the valley (the
fence, the post with the camera, the crow), which the game fills with either painting. Behind that fence the two differ
and the fence does not, which cuts it out picket by picket; the rest was outlined by eye. Every number is a pixel of the
paintings as they ship, 1280 x 853.

    python tools/finale-dawn-ranks.py
"""
import cv2
import numpy as np

from cutouts import Sheet, bled, grey, published, regrown, rooted, smooth
from retouch import ROOT, area, read

LAYOUT = ROOT / "src/render/finale-dawn.json"
PLATES = ROOT / "public/assets/plates"
SHAPE = 853, 1280

# ---------------------------------------------------------------- what stands before the valley

# The tips of the fence, from the left edge to the corner of the house.
FENCE = [(0, 330), (15, 318), (32, 308), (50, 296), (67, 277), (85, 283), (117, 258), (145, 242), (172, 229), (197, 214), (220, 204), (240, 193), (262, 181), (287, 177), (316, 164), (345, 154), (372, 144), (400, 136), (430, 124), (460, 112), (467, 108), (478, 112), (484, 118), (505, 120), (520, 108), (535, 95), (552, 100), (566, 130), (590, 124), (597, 120), (625, 126), (650, 126), (672, 128), (697, 133), (720, 135), (740, 135)]
# The post with the camera and the lamp.
POST = [(99, 113), (107, 110), (117, 113), (117.5, 128), (122, 130), (124, 126), (133, 127), (168, 145), (173, 151), (169, 160), (160, 171), (150, 168), (135, 161), (138, 171), (133, 177), (118, 177), (117, 200), (122, 196), (128, 192), (140, 188), (150, 190), (154, 197), (160, 203), (166, 208), (171, 214), (176, 219), (172, 224), (164, 227), (155, 233), (146, 231), (140, 224), (134, 222), (141, 212), (146, 204), (143, 197), (134, 196), (124, 203), (118, 213), (117, 228), (112, 230), (110, 420), (88, 420), (93, 300), (95, 213), (97, 135)]
# The top of the slope they stand on, in the second painting: the two valleys are the same above it.
RIDGE = [(0, 262), (40, 200), (56, 184), (75, 186), (95, 182), (121, 173), (160, 166), (183, 161), (210, 160), (233, 155), (267, 148), (308, 138), (346, 130), (375, 128), (417, 123), (458, 113), (480, 114), (500, 108), (540, 103), (560, 96), (583, 87), (625, 82), (667, 73), (700, 66), (740, 60)]
# The bushes that stand higher than that.
BUSHES = [[(333, 128), (345, 118), (362, 117), (376, 126), (388, 140), (392, 160), (372, 176), (336, 176)],
          [(506, 150), (508, 118), (516, 98), (530, 88), (546, 88), (560, 100), (572, 120), (576, 150)],
          [(672, 126), (668, 104), (676, 84), (690, 66), (740, 60), (740, 140)]]
# The corner of the house, and the hats of those who will stand before it.
CORNER, HATS = 724, 250


def before_the_valley(quiet, crowd):
    """What hides the mist of the valley, as deep as that mist goes behind it."""
    shape = lambda points, soft=.8: area(SHAPE, points, soft)
    under = lambda line, by, soft: shape([(x, y + by) for x, y in line] + [(740, 853), (0, 853)], soft)
    apart = np.abs(cv2.GaussianBlur(quiet, (0, 0), .9) - cv2.GaussianBlur(crowd, (0, 0), .9)).max(2)
    same = cv2.morphologyEx(1 - smooth((cv2.GaussianBlur(apart, (0, 0), .8) - 16) / 16), cv2.MORPH_CLOSE, np.ones((3, 3)))
    leaf = np.maximum(smooth((quiet[..., 1:].mean(2, keepdims=True) - quiet[..., :1] - 62) / 26), smooth((92 - grey(quiet)) / 22))
    bushes = np.maximum.reduce([shape(points, 2) for points in BUSHES]) * leaf
    front = np.maximum.reduce([under(FENCE, 0, 1), shape(POST), same[..., None] * under(RIDGE, 3, 1.2), bushes])
    # Crumbs of the slope that are the same in both by chance.
    _, parts, sizes, _ = cv2.connectedComponentsWithStats((front[..., 0] > .3).astype(np.uint8), connectivity=8)
    whole = cv2.dilate(np.isin(parts, np.flatnonzero(sizes[:, cv2.CC_STAT_AREA] > 400)[1:]).astype(np.uint8), np.ones((3, 3)))
    return front * whole[..., None] * (1 - under(FENCE, 52, 3)) * area(SHAPE, [(28, 0), (728, 0), (728, 400), (28, 400)], 3)


def grounds():
    """Where mist may be: behind the fence, as far as the far hills, and in the garden, but not on the house above the hats. The two lap over at the fence."""
    fence = lambda by: [(x, y + by) for x, y in FENCE]
    valley = area(SHAPE, [(34, 200), (52, 150), (84, 112), (200, 92), (300, 88), (420, 76), (520, 62), (600, 44), (732, 30), *fence(36)[:3:-1]], 10)
    house = area(SHAPE, [(CORNER, 0), (CORNER, 853), (1280, 853), (1280, 0)], 4) * area(SHAPE, [(0, 0), (0, HATS), (1280, HATS), (1280, 0)], 14)
    garden = area(SHAPE, [*fence(12), (740, 0), (1280, 0), (1280, 853), (0, 853)], 10) * (1 - house)
    return valley, np.pad(garden[:, 30:-30], ((0, 0), (30, 30), (0, 0)), mode="edge")


# ---------------------------------------------------------------- the mist

# Mist is soft all over: it is drawn large, and kept at a quarter of that.
WIDE, TALL, KEPT = 800, 272, 4
SHADE, LIT = np.float32([118, 132, 158]), np.float32([164, 205, 240])


def drift(across, down, seed, octaves=4):
    """Smooth noise from -1 to 1, lying down: the widest of it is `across` by `down` pixels."""
    dice, out, strength, total = np.random.default_rng(seed), np.zeros((TALL, WIDE), np.float32), 1., 0
    for octave in range(octaves):
        cell = across / 2 ** octave, down / 2 ** octave
        grid = dice.random((int(TALL / cell[1]) + 3, int(WIDE / cell[0]) + 3)).astype(np.float32) - .5
        wide = cv2.resize(grid, None, fx=cell[0], fy=cell[1], interpolation=cv2.INTER_CUBIC)[:TALL, :WIDE]
        out, total, strength = out + strength * wide, total + strength * .5, strength * .55
    return out / total


def bank(seed, swells, thick):
    """A bank of mist lying on the ground: `swells` long low swells run into one another, ragged at both ends, lit from
    above by a low sun. A `thick` of 1 hides what is behind it; less, and it comes apart in streaks."""
    dice = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:TALL, 0:WIDE].astype(np.float32)
    x = xx + drift(190, 70, seed + 50) * 46 + drift(60, 22, seed + 60) * 14
    y = yy + drift(190, 70, seed + 70) * 20 + drift(60, 22, seed + 80) * 7
    clear, height = np.ones((TALL, WIDE), np.float32), np.zeros((TALL, WIDE), np.float32)
    for _ in range(swells):
        along = dice.uniform(-1, 1)
        across, down = WIDE * (.5 + .31 * along), TALL * (.46 + .1 * along ** 2 + dice.uniform(-.13, .13))
        size = TALL * dice.uniform(.15, .27) * (1 - .4 * abs(along))
        away = np.hypot((x - across) / 3., y - down) / size
        clear *= 1 - .72 * smooth((1.25 - away) / 1.15)
        height = np.maximum(height, np.sqrt(np.clip(1 - away ** 2, 0, 1)) * size)
    rim = np.minimum.reduce([xx / (WIDE * .2), (WIDE - 1 - xx) / (WIDE * .2), yy / (TALL * .2), (TALL - 1 - yy) / (TALL * .24)])
    streaks = smooth(.5 + 1.1 * drift(260, 26, seed + 90))
    mist = (1 - clear) * smooth(rim) * (thick + (1 - thick) * streaks)
    height = cv2.GaussianBlur(height.astype(np.float32), (0, 0), 11)
    left, up = cv2.Sobel(height, cv2.CV_32F, 1, 0) / 8, cv2.Sobel(height, cv2.CV_32F, 0, 1) / 8
    light = cv2.GaussianBlur(np.clip(.45 + .55 * (left * .4 + up * .9), 0, 1), (0, 0), 5) * .8 + .2 * (1 - yy / TALL)
    small = lambda picture: cv2.resize(picture, (WIDE // KEPT, TALL // KEPT), interpolation=cv2.INTER_AREA)
    return small(SHADE + (LIT - SHADE) * light[..., None]), small(mist.clip(0, 1))[..., None]


# ---------------------------------------------------------------- what the wind still moves

# The end of the oak's lowest bough, over the sky; and what hangs at the end of its two twigs.
BOUGH = [(134, 79), (143, 75), (141, 66), (147, 60), (157, 61), (160, 52), (168, 48), (184, 56), (182, 70), (177, 70), (178, 67), (190, 66), (202, 74), (198, 86), (188, 88), (184, 92), (170, 92), (158, 97), (146, 94), (134, 89)]
LEAVES = {"leaf_near": [(150, 92), (158, 86), (163, 82), (172, 82), (179, 92), (178, 98), (181, 108), (172, 119), (164, 112), (152, 105)],
          "leaf_far": [(179, 87), (185, 82), (190, 84), (203, 86), (207, 103), (196, 104), (191, 113), (185, 110), (176, 101), (176, 94)]}
# Two foxgloves in the near corner.
SPIKES = {"spike_far": ([(1202.5, 658), (1206, 658), (1209, 667), (1210.5, 675), (1212, 679), (1215, 683), (1217, 690), (1217, 699), (1217.5, 704), (1217, 711), (1212, 713), (1211, 718), (1207, 724), (1201, 724), (1198.5, 716), (1199, 708), (1199, 699), (1199, 690), (1199, 681), (1200.5, 675), (1201, 667)], 726, 12),
          "spike_near": ([(1183, 685), (1185.5, 685), (1188, 693), (1190.5, 698), (1191, 703), (1195, 706), (1195, 718), (1197.5, 723), (1199, 728), (1197, 732), (1200, 734), (1202, 740), (1201, 743), (1204, 748), (1204, 752), (1200, 758), (1192, 758), (1186, 762), (1180, 760), (1180.5, 751), (1179, 746), (1180, 735), (1180, 727), (1179, 722), (1180, 716), (1180, 710), (1180.5, 703), (1181, 697)], 760, 16)}
LAWN = [(960, 700, 1016, 760)]


def banded(picture, known):
    """What level bands of sky and hills are behind a hole: each row carried on from its own two sides, near to far."""
    filled, done = np.zeros_like(picture), np.zeros((*known.shape, 1), np.float32)
    for reach in (2, 5, 12, 30, 70):
        run = lambda what: cv2.GaussianBlur(what, (0, 0), sigmaX=reach, sigmaY=.7).reshape(*known.shape, -1)
        share = run(known)
        here = np.clip(share / .1, 0, 1) * (1 - done)
        filled += run(picture * known[..., None]) / (share + 1e-6) * here
        done += here
    return filled / (done + 1e-6)


def hanging(sheet, crowd):
    """The bough, its leaves, and the sky and the hills that were behind."""
    shape = lambda points: area(SHAPE, points, 1.2)
    hole = np.maximum.reduce([shape(BOUGH), *map(shape, LEAVES.values())])
    dark = cv2.dilate((grey(crowd)[..., 0] < 150).astype(np.uint8), np.ones((3, 3)))
    sky = banded(crowd, np.where((hole[..., 0] > .02) & (dark > 0), 0, 1).astype(np.float32))
    # Whatever is darker than the sky that would be there is the oak.
    wood = smooth((grey(sky) - grey(crowd) - 10) / 30)
    behind = cv2.GaussianBlur(cv2.dilate(wood * (hole > .5), np.ones((7, 7))), (0, 0), 1)[..., None]
    # The bough goes on from the one that stays: the sky begins further out than it does.
    sheet.add("sky", sky, behind * smooth((np.arange(SHAPE[1], dtype=np.float32) - 141) / 5)[None, :, None], 0, 0)
    for name, points in (("bough", BOUGH), *LEAVES.items()):
        cover = wood * shape(points)
        sheet.add(name, bled(crowd, cover, 3), cover, 0, 0)


def standing(sheet, crowd):
    """The two foxgloves, and the grass behind them."""
    covers = {name: rooted(SHAPE, outline, root, fade, 1) for name, (outline, root, fade) in SPIKES.items()}
    whole = np.maximum.reduce([area(SHAPE, outline, .8) for outline, _, _ in SPIKES.values()])
    hole = cv2.GaussianBlur(cv2.dilate(whole, np.ones((5, 5))), (0, 0), .8)[..., None]
    blue, green, red = np.moveaxis(cv2.GaussianBlur(crowd, (0, 0), 1), 2, 0)
    # The light of the grass is asked of the grass: not of the petals, the shield or the dark leaves round it.
    lawn = regrown(crowd, hole, LAWN, known=(green - blue > 30) & (red - green < 22) & (green > 62), strength=.7, margin=30)
    wide = np.maximum.reduce([cv2.GaussianBlur(cv2.dilate(cover, np.ones((3, 3))), (0, 0), .8)[..., None] for cover in covers.values()])
    sheet.add("grass", lawn, wide, 0, 0)
    for name, cover in covers.items():
        sheet.add(name, crowd, cover, 0, 0)


def bake():
    mist = Sheet(520)
    for number in range(4):
        mist.add(f"bank_{number}", *bank(21 + number, 22, .92), 0, 0)
    for number in range(4):
        mist.add(f"wisp_{number}", *bank(41 + number, 9, .2), 0, 0)
    for name, ground in zip(("valley", "garden"), grounds()):
        small = cv2.resize(ground, (SHAPE[1] // 5, -(-SHAPE[0] // 5)), interpolation=cv2.INTER_AREA)[..., None]
        mist.add(name, np.full((*small.shape[:2], 3), 40, np.float32), small, 0, 0)
    published("finale_dawn_mist", mist, LAYOUT, part="mist", quality=86)

    quiet, crowd = read(PLATES / "plate_victory.webp"), read(PLATES / "plate_finale_dawn.webp")
    before, front = Sheet(740), before_the_valley(quiet, crowd)
    for number, left in enumerate(range(0, 740, 74)):
        # Each laps over the next, so that no line shows between two.
        cover = front[:, left:left + 76]
        before.add(f"before_{number}", np.full((*cover.shape[:2], 3), 40, np.float32), cover, left, 0)
    published("finale_dawn_before", before, LAYOUT, part="before", quality=40)

    wind = Sheet(200)
    hanging(wind, crowd)
    standing(wind, crowd)
    published("finale_dawn_wind", wind, LAYOUT, part="wind", quality=90)


if __name__ == "__main__":
    bake()
