"""What is behind the door of the last bus (src/assets/escape-valley.webp, third panel) once its two leaves slide apart.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/escape-bus-inside.py

Writes src/assets/escape-bus-inside.webp, which `lastBus` (src/render/escape-film.ts) lays in the opening, behind the
leaves. It has the density of the sheet, so that it is neither softer nor crisper than the bus round it once both are
enlarged to the screen, and it stops at the bus's own outline.

Nothing is drawn but the ink. The panes of the shut door already show what is behind it: the lit ceiling, a far window
between its two posts, the wall below. That is the base, carried on between the two panes, so that the bus is the same
one open as shut. The lamp, the wooden seats, the bar in front of them and the pole come from the windows beside it. The
steps are the worn sill of the barn (baker-threshold.webp) and the partition is the foot of the bedroom door
(epic-vhs-room.webp), both painted under a lamp of the same orange, brought down to the dark of that wall.
"""
import cv2
import numpy as np

from retouch import ASSETS, area, ink, laid, over, quad, read, resized, save, sewn, strand

# The opening in the sheet (`DOORWAY` in escape-film.ts), and how many pixels of this work go to one of the painting.
LEFT, TOP, WIDE, HIGH = 150, 642, 76, 194
FINE = 4
SHAPE = (HIGH * FINE, WIDE * FINE)
SIZE = SHAPE[::-1]
INK = (10, 15, 24)
YY, XX = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32) / FINE

# Everything below is in pixels of the sheet, from the corner of the opening. First the inside of its painted outline,
# whose upper corners are round.
OUTLINE = [(1.6, 193.4), (1.6, 6.5), (2.8, 3.4), (5.4, 1.6), (8.5, 1.1), (65.5, 1.1), (69.3, 1.9), (72, 3.6), (73.4, 6.5), (73.4, 193.4)]
# The clean columns of the two panes, clear of their rubber, and the rows where the rail of each leaf crosses them.
PANES, RAILS = ((10, 28), (48, 66)), (78, 128)
# Each step, from the lowest: its worn edge, how deep its top is seen, how far in from the jambs it starts, and how much
# of the lamp comes down to it. Then the floor of the bus, on the same terms.
STEPS = [(186., 6.5, 2.8, .4), (166.5, 5.5, 4.8, .62), (148., 4.6, 6.6, .84), (131., 9., 8.2, 1.)]
# The barn's sill in its own painting, at some places along it: its back edge, its worn edge and its foot; and the
# stretch of it each step is made of.
SILL = {60: (238, 272, 325), 180: (224, 258, 311), 300: (213, 245.5, 297), 320: (211, 243.5, 294), 420: (201, 232.5, 280), 520: (189.5, 219.5, 267)}
STRETCHES = [(60, 300), (180, 420), (320, 520), (300, 420)]

blur = lambda picture, size: cv2.GaussianBlur(picture, (0, 0), size)
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))
plane = lambda mask: mask[..., None].astype(np.float32)
at = lambda points: [(x * FINE, y * FINE) for x, y in points]
zone = lambda points, soft=1.2: area(SHAPE, at(points), soft)


def line(picture, points, width, strength=.8):
    return ink(picture, at(points), width * FINE, INK, strength, soft=1.5)


def piece(sheet, x, y, w, h, wide=None, high=None):
    """A piece of a painting, brought to this work or stretched to a size of its own."""
    return resized(sheet[y:y + h, x:x + w], round((wide or w) * FINE), round((high or h) * FINE))


def put(picture, paint, x, y, mask=1.):
    """Lay a piece with its corner at (x, y); the jamb cuts what goes past it."""
    x, y = round(x * FINE), round(y * FINE)
    h, w = min(paint.shape[0], SHAPE[0] - y), min(paint.shape[1], SHAPE[1] - x)
    picture = picture.copy()
    picture[y:y + h, x:x + w] = over(picture[y:y + h, x:x + w], paint[:h, :w], np.broadcast_to(mask, (*paint.shape[:2], 1))[:h, :w])
    return picture


def dusky(paint, light, warm):
    """Wood away from the lamp: less light, and its colour drawn to the violet brown of the bus's own dark but for a share `warm`."""
    lab = cv2.cvtColor((paint / 255).clip(0, 1).astype(np.float32), cv2.COLOR_BGR2LAB)
    red, yellow = lab[..., 1:2], lab[..., 2:]
    lab = np.concatenate([lab[..., :1] * light, over(6 + red * .35, red * 1.15 + 3, warm), over(5 + yellow * .22, yellow * .94, warm)], 2)
    return cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_LAB2BGR).clip(0, 1) * 255


def far_side(sheet):
    """The far window and the wall under it, as the panes show them."""
    door = sheet[TOP:TOP + HIGH, LEFT:LEFT + WIDE].copy()
    # The rail of each leaf goes away with it: under it, the wall is what it is beside it.
    for y in range(*RAILS):
        for a, b in PANES:
            row = door[y, a:b]
            door[y, a:b] = row[np.argsort(row.sum(1))[2:9]].mean(0)
    (a, b), (c, d) = PANES
    beside = lambda x: door[:, x - 1:x + 2].mean(1, keepdims=True)
    door[:, b:c] = over(beside(b - 2), beside(c + 1), ((np.arange(b, c) - b + .5) / (c - b))[None, :, None])
    door[:, :a], door[:, d:] = beside(a + 1), beside(d - 2)
    # The mottling of the lit glass, which what was carried on lacks.
    glass = resized(sewn(sheet, [(240, 677, 274, 700), (286, 677, 330, 700), (490, 678, 530, 698)], HIGH, WIDE, block=16, lap=6, seed=4), *SIZE)
    return resized(door, *SIZE) * (1 + .75 * (glass / blur(glass, 4 * FINE) - 1))


def ceiling(picture, sheet):
    """It comes nearer than the panes let see, up to the lintel, and its lamp is over the steps."""
    lit = np.zeros_like(picture)
    lit[:28 * FINE] = piece(sheet, 409, 646, 32, 8, WIDE, 28)
    picture = over(picture, lit, plane(ease(YY, 27, 17)))
    lamp = piece(sheet, 409, 641, 33, 6, 37, 6)
    h, w = lamp.shape[:2]
    edge = np.minimum(ease(np.arange(w), 0, 9), ease(np.arange(w), w, w - 9))[None] * np.minimum(ease(np.arange(h), 0, 5), ease(np.arange(h), h, h - 9))[:, None]
    picture = put(picture, lamp, 31, 10.5, plane(edge))
    glow = np.exp(-((XX - 49) / 30) ** 2 - ((YY - 14) / 13) ** 2)
    return picture * (1 + plane(glow) * np.array((.10, .22, .26)))


def seats(picture, sheet, room):
    """The first seats, seen over their wooden partition and the bar on top of it."""
    x, y = 306, 696
    backs = piece(sheet, x, y, 36, 24)
    outline = [(309.6, 720), (311.5, 711), (314, 704.5), (316.5, 703), (319, 700.8), (322.5, 700.4), (325, 699), (329, 698.2), (333, 698), (336.4, 700), (337.4, 704.5),
               (336.6, 711), (334.5, 720)]
    picture = put(picture, backs, 46, 63, area(backs.shape[:2], [((a - x) * FINE, (b - y) * FINE) for a, b in outline], 1.4))
    foot = STEPS[-1][0] - 3
    boards = [(44, 86), (WIDE, 86), (WIDE, foot), (44, foot)]
    wood = quad(room, [(1164, 336), (1374, 332), (1378, 600), (1160, 600)], at(boards), SIZE)
    picture = over(picture, wood * (.95, .86, .84) * (1.04 - .6 * plane(ease(YY, 90, foot))), zone(boards))
    picture = put(picture, piece(sheet, 199, 722, 11, 7, 34, 6.4), 43, 81.5)
    return line(line(picture, [(43.6, 88), (WIDE, 88)], .9), [(43.8, 83), (44, foot)], .9)


def steps(picture, barn):
    wood = lambda source, target: quad(barn, source, at(target), SIZE)
    # The two sides of the well, in the dark.
    picture = picture * (1 - .45 * zone([(0, 128), (WIDE, 128), (WIDE, HIGH), (0, HIGH)]))
    for n in range(len(STEPS) - 1, -1, -1):
        edge, deep, l, lamp = STEPS[n]
        far = STEPS[n + 1][2] if n + 1 < len(STEPS) else l + 2.4
        r, back = WIDE - 1 - l, edge - deep
        a, b = STRETCHES[n]
        (back_a, worn_a, foot_a), (back_b, worn_b, foot_b) = SILL[a], SILL[b]
        # The front of the step, down to the top of the one before it, or to the sill of the door.
        down = STEPS[n - 1][0] - STEPS[n - 1][1] if n else HIGH
        front = [(l, edge), (r, edge), (r, down), (l, down)]
        fall = plane(ease(YY, down + 3, edge - 1))
        face = wood([(a, worn_a), (b, worn_b), (b, foot_b), (a, foot_a)], front)
        picture = over(picture, dusky(face, .46 * (.55 + .45 * lamp) * (.6 + .5 * fall), .25 * lamp * fall), zone(front))
        top = [(far, back), (WIDE - 1 - far, back), (r, edge), (l, edge)]
        worn = plane(ease(YY, back, edge - .8))
        flat = wood([(a, back_a), (b, back_b), (b, worn_b + 1.5), (a, worn_a + 1.5)], top)
        picture = over(picture, dusky(flat, (.42 + .46 * worn) * (.35 + .65 * lamp), .45 + .5 * worn * lamp), zone(top))
        picture = line(picture, [(l, edge + 1.1), (r, edge + 1.1)], .8)
        picture = line(picture, [(far, back), (WIDE - 1 - far, back)], .9)
        for x, f in ((l, far), (r, WIDE - 1 - far)):
            picture = line(picture, [(f, back), (x, edge), (x, down)], .8)
    return picture


def rail(picture, sheet, points, thick, lamp=1.):
    """The upright between two of the bus's windows, laid again as what one holds on to."""
    lit = blur(strand(sheet, [(445, 676.5), (445.05, 685), (445, 696)], 4), 1.2)
    picture = ink(picture, at(points), (thick + 1.9) * FINE, INK, .85, soft=1.6)
    return laid(picture, lit * lamp, 2.2, at(points), thick * FINE)


def main():
    sheet, barn, room = (read(ASSETS / name) for name in ("escape-valley.webp", "baker-threshold.webp", "epic-vhs-room.webp"))
    picture = steps(seats(ceiling(far_side(sheet), sheet), sheet, room), barn)
    picture = rail(picture, sheet, [(26, 4.5), (26, 72), (26, 123)], 2.1)
    picture = rail(picture, sheet, [(-1, 174), (2.4, 160), (6.2, 134), (9.6, 110), (12.5, 101), (18, 98.5), (25.5, 98)], 1.6, .92)
    # The jambs and the lintel keep a little of the light, and the rubber runs round them.
    inwards = np.minimum(np.minimum(XX - 1, WIDE - 2 - XX), YY)
    picture = picture * (.72 + .28 * plane(ease(inwards, 1, 6)))
    picture = line(picture, OUTLINE, 1.6, .95)
    opening = np.maximum(zone(OUTLINE), ink(np.zeros((*SHAPE, 3), np.float32), at(OUTLINE), 1.4 * FINE, (1, 1, 1), soft=1.5)[..., :1])
    save(ASSETS / "escape-bus-inside.webp", resized(picture, WIDE, HIGH), 92, resized(opening, WIDE, HIGH))


if __name__ == "__main__":
    main()
