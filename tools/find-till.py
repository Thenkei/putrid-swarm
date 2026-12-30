"""The foot of the grocery's till, as Hugo leans over it, and the two papers slid under it.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/find-till.py

Writes src/assets/find-till.webp, then src/assets/find-till-bill.webp and src/assets/find-till-print.webp: each paper as
it lies there, with its shadow, clear everywhere else and the size of the picture, so that src/scenes/epic-finds.ts lays
it on without a measure and takes it away when Hugo has it in his hands.

In the room the counter is a few dozen pixels wide: enlarged to a whole screen it was a blur. The same corner is laid out
again from the sharp paintings of the project: a till (search-views/counter), brought to the grey of this shop's, its
right end finished with its left one; planks seen from above (stack-planks) put in the till's own perspective; the worn
edge and the red boards of the snack's counter, which is this one (find-snack); the bell of the station's desk
(crossbow_unsealed). What is beyond the counter is the room itself (plate_loc_grocery), out of focus.
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, area, ink, lying, moved, over, quad, read, resized, save, sewn, shifted, warped

W, H = 1280, 640
SHAPE, SIZE = (H, W), (W, H)
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
blur = lambda picture, size: cv2.GaussianBlur(picture, (0, 0), size)
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))
plane = lambda mask: (mask[..., None] if mask.ndim == 2 else mask).astype(np.float32)

# The till is painted 384 pixels wide: where its pixels go in the picture. Its lines run to two points of one horizon,
# and what lies on the counter follows them. A unit is a pixel at the near corner of the till's foot.
CLOSER, LEFT, UP = 1.45, -20, -334.6
seen = lambda points: [(x * CLOSER + LEFT, y * CLOSER + UP) for x, y in points]
(RIGHT_X, HORIZON), (LEFT_X, _), CORNER, (EYE, _) = seen([(1800, 80), (-1051, 80), (211, 552), (192, 80)])


def ground():
    """From the counter's own measures (along the till's front, then back along its side) to the picture."""
    far = np.sqrt((RIGHT_X - EYE) * (EYE - LEFT_X))
    along, back = (np.array([x, HORIZON, 1]) / np.hypot((x - EYE) / far, 1) for x in (RIGHT_X, LEFT_X))
    return np.stack([along, back, far * np.array([*CORNER, 1])], 1)


GROUND = ground()


def at(u, v, down=0.):
    x, y, w = GROUND @ np.array([u, v, 1.])
    x, y = x / w, y / w
    return x, y + down * (y - HORIZON) / (CORNER[1] - HORIZON)


# The counter's top: how far it goes to the right, back and in front of the till.
END, BACK, FRONT = 1300., 560., -450.


def top():
    wood = read(RAW / "stack-planks.png")
    like = read(RAW / "find-snack.png")[700:806, 830:1140]
    lab, ours = (cv2.cvtColor(p / 255, cv2.COLOR_BGR2LAB) for p in (wood, like))
    mean, spread = lab.mean((0, 1)), lab.std((0, 1))
    lab = (lab - mean) / spread
    lab[..., 1:] = lab[..., 1:].clip(-1.1, 1.6)  # an old coat of blue on two of the planks
    wood = cv2.cvtColor((lab * (ours.std((0, 1)) * (1.05, .8, .8)) + ours.mean((0, 1))).astype(np.float32), cv2.COLOR_LAB2BGR).clip(0, 1) * 255
    scale = (BACK - FRONT) / wood.shape[0]
    return warped(wood, GROUND @ np.array([[scale, 0, END - wood.shape[1] * scale], [0, -scale, BACK], [0, 0, 1]]), SIZE)


# Where two boards of the snack's front meet, and how many units one of its pixels is worth along ours, and down it.
SEAMS = [54, 134.5, 213, 265, 323, 382, 485, 564, 647, 688, 762, 806, 855, 883, 1005, 1090, 1166, 1254, 1361, 1480]
WIDE, TALL = 1.25, 1.2


def front():
    """The worn edge of the counter and its red boards, which the painting shows for sixty pixels: each is sewn on downwards from its own paint."""
    snack = read(RAW / "find-snack.png")
    seams = [round(x) for x in SEAMS]
    left, right = seams[0] + 3, seams[-1] + 3
    boards = np.zeros((300, right - left, 3), np.float32)
    for n, (a, b) in enumerate(zip(seams, seams[1:])):
        a, b = a + 3, b - 2
        boards[:, a - left:b - left] = sewn(snack, [(a, 860, b, 921)], len(boards), b - a, block=min(24, b - a), seed=n + 3, tries=400)
        boards[:, b - left:b + 5 - left] = resized(snack[862:920, b:b + 5], 5, len(boards))
    seam = ease(np.arange(64.), 60, 44)[:, None, None]
    boards[:64] = over(boards[:64], snack[857:921, left:right], seam)
    # The top of the edge is still the flat of the counter: it goes over the planks as far as the ridge, eight pixels down.
    face = np.vstack([snack[806:857, left:right], boards])
    long, deep = face.shape[1], face.shape[0] - 8
    source = [(0, 8), (long, 8), (long, 8 + deep), (0, 8 + deep)]
    start = END - long * WIDE
    target = [at(start, FRONT), at(END, FRONT), at(END, FRONT, deep * TALL), at(start, FRONT, deep * TALL)]
    return warped(face, cv2.getPerspectiveTransform(np.float32(source), np.float32(target)), SIZE)


# The till along the outside of its ink, in pixels of its painting; its right end is what the finished one has.
TILL = [(0, 200), (0, 475), (8, 480), (60, 500), (100, 512), (120, 517.5), (170, 539), (198, 550), (211, 553.5), (240, 546), (300, 528.5), (340, 515.5),
        (384, 504), (408, 497), (409, 440), (411, 418), (408, 413.5), (400, 411.5), (384, 408.5), (370, 403), (366.5, 398), (366, 380), (364.5, 360), (362, 340),
        (357, 322), (350, 304), (340, 287.5), (330, 274.5), (318, 262), (300, 246), (288, 236), (282, 226), (278, 212), (277, 200)]
HANDLE = [(10, 505), (12, 495), (17, 486), (25, 480), (40, 475), (55, 474), (70, 476), (80, 472.5), (86, 471), (92, 473), (98, 490), (98.5, 500), (92, 507), (80, 509.5),
          (66, 515), (50, 522), (38, 526.5), (25, 525.5), (16, 519), (11, 512)]
KEYS = [(209, 266), (232, 262), (255, 259), (277, 257), (233, 292), (257, 288), (279, 286), (303, 282), (266, 321), (291, 318), (315, 314), (276, 355), (301, 350), (326, 346),
        (285, 390), (310, 385), (334, 380)]
KNOB = [(299, 490), (300, 480), (305, 473), (312, 470), (320, 472), (328, 479), (331, 489), (329, 498), (322, 504), (314, 503), (305, 500)]


def till():
    brass = read(RAW / "search-views/counter.png")[:640, :384]
    wide = np.zeros((640, 430, 3), np.float32)
    wide[:, :384] = brass
    # The painting stops a little before the till does: its front goes on along its own lines, then ends on the post of its other side.
    size, on = wide.shape[:2], 28
    wide = over(wide, moved(wide, [[1, 0, on], [0, 1, -.263 * on]], size[::-1]), plane(ease(XX[:640, :430], 377, 380)))
    post = quad(wide, [(210, 484), (238, 477), (238, 547), (210, 554)], [(409, 430.5), (384, 437), (384, 505), (409, 497.5)], size[::-1])
    wide = over(wide, post, area(size, [(410, 432), (389, 437.5), (389, 503.5), (410, 498)], 1.2))
    # Brass in its painting, grey iron in this shop: only the keys, the knob and the wood of the handle keep their colour.
    lab = cv2.cvtColor(wide / 255, cv2.COLOR_BGR2LAB)
    light = lab[..., :1]
    grey = np.concatenate([light * .9 + 4, 3.8 + lab[..., 1:2] * .13, 7. + lab[..., 2:3] * .2], 2)
    kept = area(size, HANDLE, 1.5)
    for x, y in KEYS:
        kept = np.maximum(kept, .75 * area(size, [(x + 12.5 * np.cos(a), y + 12.5 * np.sin(a)) for a in np.linspace(0, 6.28, 20)], 1.5))
    kept = np.maximum(kept, .8 * area(size, KNOB, 1.2))
    iron = cv2.cvtColor(over(grey, lab, kept).astype(np.float32), cv2.COLOR_LAB2BGR).clip(0, 1) * 255
    iron = ink(iron, TILL[13:21], 2.)
    place = [[CLOSER, 0, LEFT], [0, CLOSER, UP]]
    picture = moved(iron, place, SIZE)
    picture = (picture + .5 * (picture - blur(picture, 1.3))).clip(0, 255)
    return picture, np.maximum(area(SHAPE, seen(TILL), .55), area(SHAPE, seen(HANDLE), .55))


def beyond():
    """The shop past the counter: the room as it is painted, brought as near as the till and left out of focus."""
    room = read(RAW / "plate_loc_grocery.png")
    # The far end of the counter there, just past its edge, and here; then a point of the shelves behind the till.
    here = cv2.getAffineTransform(np.float32([(522, 402), (628, 439), (444, 322)]), np.float32([at(END, BACK), at(END, FRONT), (455, -70)]))
    return blur(moved(room, here, SIZE), 7)


def bell():
    """The bell of the station's desk: the painting cuts it a little on the left, where it is what it is on the right."""
    desk = read(RAW / "crossbow_unsealed.png")[290:520, :240]
    axis, wide = 76.5, 60
    whole = np.hstack([np.zeros((230, wide, 3), np.float32), desk])
    turned = whole[:, ::-1]
    turned = moved(turned, [[1, 0, 2 * (axis + wide) - (whole.shape[1] - 1)], [0, 1, 0]], (whole.shape[1], 230))
    whole = over(whole, turned, plane(ease(np.arange(whole.shape[1], dtype=np.float32), wide + 16, wide + 4)[None] * np.ones((230, 1), np.float32)))
    half = [(76, 27), (88, 27), (98, 29), (101.5, 34), (99.5, 40), (91, 43.5), (85, 45), (86, 52), (90, 56), (96, 61), (99, 65.5), (112, 68), (128, 74.5), (143, 86), (154, 102), (161, 117), (164, 128),
            (170, 133), (173.5, 142), (180, 150), (190, 159), (194, 170), (191, 180), (178, 190), (155, 198), (125, 203), (95, 205.5), (76, 206)]
    outline = [(x + wide, y) for x, y in half] + [(2 * axis - x + wide, y) for x, y in half[::-1]]
    small = .70
    x, y = at(840, 40)
    place = [[small, 0, x - (axis + wide) * small], [0, small, y - 190 * small]]
    return moved(whole, place, SIZE), area(SHAPE, [(a * small + place[0][2], b * small + place[1][2]) for a, b in outline], .55)


# The two papers: where the middle of each lies on the counter, how wide it is there, and how far it is turned.
PAPERS = {"bill": ("find-sum", (34, -74), 225, 18), "print": ("find-photo", (396, -56), 225, -14)}


def paper(name):
    """A paper lying on the counter: its paint, and where it is."""
    source, spot, wide, turn = PAPERS[name]
    paint, mask = lying(ASSETS / f"{source}.webp", GROUND, spot, wide, turn, SIZE)
    return paint * (.93, 1.04, 1.15), mask


def shade():
    """What the till and the bell take from the counter's light, which comes in from the right."""
    cast = lambda points, soft: blur(area(SHAPE, points, 1), soft)[..., None]
    side = cast([at(425, 0), at(180, -34), at(-250, -34), at(-250, 480), at(0, 490)], 15)
    foot = cast([at(-6, 490), at(-6, -5), at(428, -5), at(428, 30), at(20, 490)], 3)
    x, y = at(840, 40)
    ring = lambda dx, dy, rx, ry: [(x + dx + rx * np.cos(a), y - 18 + dy + ry * np.sin(a)) for a in np.linspace(0, 6.28, 40)]
    near, under = cast(ring(-26, 4, 88, 27), 8), cast(ring(-3, 3, 83, 27), 2.5)
    return (1 - .44 * side) * (1 - .55 * foot) * (1 - .38 * near) * (1 - .45 * under)


def main():
    counter = [at(-700, BACK), at(END, BACK), at(END, FRONT), at(END, FRONT, 700), (-900, 1400)]
    face = area(SHAPE, [at(-400, FRONT), at(END, FRONT), at(END, FRONT, 700), at(-400, FRONT, 700)], .6)
    picture = over(beyond() * .76, over(top(), front(), face), area(SHAPE, counter, .6))
    picture = ink(picture, counter[:3], 2.2)
    dark = shade()
    light = plane(1.13 - .37 * ease(np.hypot((XX - 760) / 900, (YY - 400) / 520), .1, 1.25))
    machine, before = till()
    picture = over(over(picture * dark, *bell()), machine, before)
    save(ASSETS / "find-till.webp", picture * light, 84)
    for name in PAPERS:
        paint, mask = paper(name)
        shadow = (1 - mask) * np.maximum(.55 * shifted(mask, -2, 3, 2), .3 * shifted(mask, -5, 6, 5))
        there = mask + shadow
        save(ASSETS / f"find-till-{name}.webp", paint * dark * light * mask / np.maximum(there, 1e-3), 86, there * (1 - before))


if __name__ == "__main__":
    main()
