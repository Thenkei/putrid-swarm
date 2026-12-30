"""The orchard gate once Hugo has shut it: the sixth photograph of the week (src/assets/week-clues.webp) made again.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/week-gate.py

Writes src/assets/week-gate-shut.webp, which src/scenes/week.css lays over that photograph.

The open gate shows its front at a slant: a stile at each end, planks of uneven heights, one of them yellow with lichen,
and two rails. Shut, the same front faces us. Its wood is the kennel's fence in the photograph before, planks and rail,
painted by the same hand and seen from the front, brought to the shade the open gate is in; the lichen, the moss and the
lit edges of the rails are its own. It hangs from the same hinges, and stands behind the latch post and the grass at its
foot. Outside it and the shade it throws on the mud, the photograph stays the painting to the pixel. Every number is
read off the 512 x 384 cell.
"""
import cv2
import numpy as np

from retouch import ASSETS, area, ink, laid, over, read, save, sewn, shifted, strand, warped

CLUES = read(ASSETS / "week-clues.webp")
CELL = CLUES[768:1152, 512:1024]
SHAPE = CELL.shape[:2]
SIZE = SHAPE[::-1]
DARK = (12, 17, 24)
PALE = (168, 196, 216)
# The gate laid flat, from the latch to the hinges, in the measures the photograph has at the hinges; and where it
# stands shut. It goes away from us towards the latch: the path ends at its horizon, 97 pixels down.
LONG, HIGH = 420, 262
FLAT = HIGH, LONG
SHUT = [(80, 57), (421, 44), (421, 306), (80, 248)]
# Kennel wood in the light, without its nails: planks, then rail.
FENCE = [(761, 741, 824, 768), (838, 741, 888, 768), (908, 710, 947, 768), (975, 708, 1012, 768)]
RAIL = [(929, 632, 1022, 680)]
LICHEN = [(512 + 386, 768 + 114, 512 + 405, 768 + 218)]
# The upper face of the open gate's lower rail, short of its two ends.
LEDGE = [(313, 198.3), (342, 206.5), (374, 217), (395, 223.5)]
# Each plank: where it begins, its top, its foot, its shade, and the gap it leaves before the next.
PLANKS = [(0, 0, 262, 33, 2.2), (45, 27, 249, 36, 1.2), (93, 20, 246, 32, 2.8), (139, 24, 252, 38, 1.2), (190, 15, 248, 34, 1.6),
          (236, 20, 253, 37, 3.0), (284, 11, 249, 33, 1.2), (333, 6, 254, 43, 1.4), (379, 0, 262, 31, 0)]
YELLOW = 7
RAILS = [(20, 381, 32, 70), (17, 380, 184, 225)]
# What stays in front of it: the latch post, the hinges, and the grass that is green or lit inside these two places.
POST = [(56, 0), (60, 18), (84.5, 20), (85.5, 80), (85, 262), (56, 262)]
HINGES = [[(414, 78), (423, 76), (428, 81), (428, 108), (416, 108), (414, 105), (409, 104), (408, 89), (413, 87)],
          [(415, 226), (420, 225), (428, 227), (428, 248), (423, 252), (421, 257), (416, 256), (408, 252), (408, 233), (414, 233)]]
GRASS = [[(82, 184), (112, 196), (140, 224), (146, 262), (82, 270)], [(344, 262), (372, 258), (412, 268), (424, 310), (318, 312), (318, 284)]]
RNG = np.random.default_rng(4)


def lab(paint):
    return cv2.cvtColor((paint / 255).clip(0, 1).astype(np.float32), cv2.COLOR_BGR2LAB)


def paint(colours):
    return cv2.cvtColor(colours.astype(np.float32), cv2.COLOR_LAB2BGR).clip(0, 1) * 255


def even(spots, blur):
    """The painting with the light and the shade that fall across these spots taken out: only the wood is left to sew."""
    out = CLUES.copy()
    for left, top, right, bottom in spots:
        wood = lab(CLUES[top:bottom, left:right])
        wood[..., 0] += np.median(wood[..., 0]) - cv2.GaussianBlur(wood[..., 0], (0, 0), blur)
        wood[..., 0] = np.minimum(wood[..., 0], 58)
        out[top:bottom, left:right] = paint(wood)
    return out


def toned(wood, mean, spread):
    own = lab(wood)
    centre = own.reshape(-1, 3).mean(0)
    return (own - centre) * np.float32(spread) + np.float32(mean)


def noise(shape, along, across):
    """Soft spots from -1 to 1, as long and as wide as asked."""
    field = cv2.GaussianBlur(RNG.normal(size=shape).astype(np.float32), (0, 0), sigmaX=across, sigmaY=along)
    return field / np.abs(field).max()


def ragged(start, end, step, by):
    """Places from one end of a sawn edge to the other, none quite in line."""
    along = np.linspace(start, end, max(2, round(abs(end - start) / step)))
    return along, RNG.uniform(-by, by, len(along))


def lit(picture, points, width):
    """An edge the low sun catches, in dabs."""
    p = np.array(points, np.float32)
    for a, b in zip(p, p[1:]):
        parts = max(1, round(float(np.hypot(*(b - a))) / 4))
        for i in range(parts):
            if RNG.random() > .12:
                picture = ink(picture, [a + (b - a) * i / parts, a + (b - a) * (i + 1) / parts], width * RNG.uniform(.6, 1.15), PALE, RNG.uniform(.55, .95), .35)
    return picture


def flat_gate():
    """The gate seen square on: its paint, and where there is wood."""
    gate, wood = np.zeros((*FLAT, 3), np.float32), np.zeros((*FLAT, 1), np.float32)
    fence, lichen, rail = even(FENCE, 7), even(LICHEN, 9), even(RAIL, 12)
    streaks = noise(FLAT, 46, .9) * 13 + noise(FLAT, 18, 7) * 7
    moss = np.clip((noise(FLAT, 9, 2.2) * 1.2 + (np.arange(HIGH, dtype=np.float32)[:, None] - 243) / 14) * 1.8, 0, 1)
    ends = [p[0] for p in PLANKS[1:]] + [LONG]
    for i, ((left, top, foot, shade, gap), right) in enumerate(zip(PLANKS, ends)):
        wide = right - left
        yellow = toned(sewn(lichen, LICHEN, HIGH, wide, 17, 6, 40 + i, 200), (shade if i == YELLOW else 33, 15, 35), (1.05, 1, 1))
        face = yellow if i == YELLOW else toned(sewn(fence, FENCE, HIGH, wide, 26, 9, 10 + i, 700), (shade + 1, 12.5, 20.5), (1.08, 1.1, 1.1))
        face[..., 0] += streaks[:, left:right]
        if i not in (0, YELLOW, len(PLANKS) - 1):
            face = over(face, yellow - (0, 8, 4), moss[:, left:right, None] * .8)
        sheet = np.zeros_like(gate)
        sheet[:, left:right] = paint(face)
        near, far = left + .4, right - gap
        ys, dx = ragged(top + 5, foot, 22, .7)
        crown = [(near, top + 5), (near + 2.6, top + 1.2), (left + wide * .5, top + RNG.uniform(0, 1.6)), (far - 3, top + RNG.uniform(.4, 2)), (far, top + 5)]
        feet = [(far, foot + RNG.uniform(-1, 1)), (left + wide * .55, foot + RNG.uniform(-2.5, 1)), (near, foot + RNG.uniform(-1, 1))]
        mask = area(FLAT, [*crown, *zip(far + dx[1:-1], ys[1:-1]), *feet, *zip((near + dx)[-2:0:-1], ys[-2:0:-1])], .35)
        for _ in range(3):
            x, y = left + wide * RNG.uniform(.2, .85), RNG.uniform(top + 8, foot - 60)
            xs = x + np.cumsum(RNG.uniform(-1, 1, 6))
            sheet = ink(sheet, list(zip(xs, y + np.linspace(0, RNG.uniform(26, 90), 6))), RNG.uniform(.7, 1.3), DARK, .7, .35)
        sheet = ink(sheet, [(near + .3, top + 5), (near + .3, foot)], 1.3, DARK, .6, .4)
        sheet = lit(sheet, crown, 2.1)
        gate, wood = over(gate, sheet, mask), np.maximum(wood, mask)
    for i, (left, right, top, foot) in enumerate(RAILS):
        face = toned(sewn(rail, RAIL, foot - top + 4, right - left, 38, 12, 30 + i, 700), (37, 15, 24.5), (1.05, 1, 1))
        # The lichen has crept along it from the yellow plank.
        gold = np.clip((np.linspace(-.35, 1, right - left) + noise(face.shape[:2], 3, 9) * .7) * 1.1, 0, 1)[..., None]
        face += gold * (3, 1, 9)
        sheet = np.zeros_like(gate)
        sheet[top - 2:foot + 2, left:right] = paint(face)
        xs, up = ragged(left, right, 30, .7)
        _, down = ragged(left, right, 30, 1.)
        mask = area(FLAT, [*zip(xs, top + up), *zip(xs[::-1], foot + down)], .35)
        gate = over(gate, DARK, np.clip(shifted(mask, -1, 6, 2.4) * .8, 0, 1) * wood)
        sheet = ink(sheet, list(zip(xs, foot - 1 + down[::-1])), 2, DARK, .75, .5)
        for end in left + .6, right - .6:
            sheet = ink(sheet, [(end, top), (end, foot)], 1.6, DARK, .85, .4)
        gate, wood = over(gate, sheet, mask), np.maximum(wood, mask)
        # The lower rail is seen from above: along it goes the pale upper face the open gate shows.
        gate = laid(gate, strand(CELL, LEDGE, 6), 7.5, [*zip(xs, top + 2.6 + up)], 7.5, mask) if i else lit(gate, [*zip(xs, top + .8 + up)], 1.7)
        for (begin, *_), end in zip(PLANKS[1:-1], ends[1:-1]):
            x, y = (begin + end) / 2 + RNG.uniform(-5, 5), top + (foot - top) * RNG.uniform(.4, .65)
            gate = ink(gate, [(x, y), (x + .5, y + .4)], RNG.uniform(2.6, 4.4), DARK, .95, .4)
            gate = ink(gate, [(x - 1, y + 2), (x + .6, y + 2.1)], .9, PALE, .5, .3)
    return gate, wood


def main():
    gate, wood = flat_gate()
    stand = cv2.getPerspectiveTransform(np.float32([(0, 0), (LONG, 0), (LONG, HIGH), (0, HIGH)]), np.float32(SHUT))
    shut = warped(np.dstack([gate * wood, wood]), stand, SIZE, cv2.BORDER_CONSTANT)
    wood = shut[..., 3:].clip(0, 1)
    gate = shut[..., :3] / np.maximum(wood, 1e-3)
    # As crisp as the paint round it; past its edge there is nothing to be sharper than.
    soft, whole = (cv2.GaussianBlur(p, (0, 0), .9) for p in (shut[..., :3], shut[..., 3:]))
    gate += (gate - soft / np.maximum(whole[..., None], 1e-3)) * .45 * (wood > .98)

    # Behind it, where the open gate stood, the orchard goes on in its shade: what a gap lets through.
    behind = CELL.copy()
    behind[:, 285:426] = CELL[:, 285:144:-1]
    out = over(CELL, behind * .4, area(SHAPE, [(80, 80), (292, 74), (421, 62), (421, 296), (80, 240)], .6))
    # Its shade on the mud, towards us and to the left, then the gate, the grass before it, the post and the hinges.
    shade = np.clip(shifted(wood, -9, 13, 6) * .62 + shifted(wood, -2, 4, 2) * .4, 0, .78)
    out = over(over(out, DARK, shade), gate, wood)
    own = lab(CELL)
    green = np.clip((own[..., 2] - 26) / 12, 0, 1) * np.clip((14 - own[..., 1]) / 8, 0, 1) * np.clip((own[..., 0] - 24) / 14, 0, 1)
    blades = cv2.GaussianBlur(green, (0, 0), .6)[..., None] * np.maximum(*[area(SHAPE, p, 2.5) for p in GRASS])
    out = over(out, over(CELL, DARK, shade * .3), blades)
    held = np.maximum.reduce([area(SHAPE, POST, .5), *[area(SHAPE, p, .6) for p in HINGES]])
    save(ASSETS / "week-gate-shut.webp", over(out, CELL, held), 84)


if __name__ == "__main__":
    main()
