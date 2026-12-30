"""The parcels' trolley of the post office, as Hugo leans over it, and the two papers lying on its largest parcel.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/find-trolley.py

Writes src/assets/find-trolley.webp, then src/assets/find-trolley-slip.webp and src/assets/find-trolley-sleeve.webp: each
paper as it lies there, with its shadow, clear everywhere else and the size of the picture, as tools/find-till.py does.

In the room this parcel is a hundred pixels wide: enlarged to a whole screen it was a blur. The same corner is laid out
again from the sharp paintings of the project: the parcel is the taped carton of the search (search/box-carton), each of
its faces put in the perspective of someone leaning over it, between two others (search/parcel, search/box-kraft); the
red rail is the one of the grocery's trolley (search-views/grocery). Behind them stands the room itself (plate_loc_post),
brought as near and left out of focus: the rail and the bar are laid where that painting has them.
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, area, ink, laid, lying, moved, over, read, save, shifted, strand, warped

W, H = 1280, 640
SHAPE, SIZE = (H, W), (W, H)
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
blur = lambda picture, size: cv2.GaussianBlur(picture, (0, 0), size)
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))
plane = lambda mask: (mask[..., None] if mask.ndim == 2 else mask).astype(np.float32)

# Everything is measured from the middle of the large parcel's lid, in pixels of the picture there: across, away from
# Hugo, and up. He looks down on it as the cartons were painted, from close enough for its sides to draw together.
DOWN, FAR, MIDDLE = np.radians(28.5), 2100., (545, 324)
TURN, LONG, WIDE, TALL = 46, 556, 463, 363


def seen(point):
    across, away, up = point
    deep = 1 + (away * np.cos(DOWN) - up * np.sin(DOWN)) / FAR
    return MIDDLE[0] + across / deep, MIDDLE[1] - (away * np.sin(DOWN) + up * np.cos(DOWN)) / deep


def sides(turn):
    """The two ways the sides of a parcel run: along the one on the left, towards Hugo, then along the one on the right, away from him."""
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    return np.array([c, -s, 0]), np.array([s, c, 0])


# The corners of each carton in its painting, turned over so that its dark side is on the left as in this room: the lid's
# (left, far, right, near), then the feet of the left, the near and the right one.
CARTON = [(11, 80), (154, 9), (313, 90), (171, 157), (12, 210), (175, 288), (314, 216)]
KRAFT = [(11, 73), (137, 9), (325, 100), (198, 158), (12, 160), (201, 255), (327, 190)]
STRING = [(10, 48), (165, -3), (332, 48), (167, 99), (11, 229), (167, 285), (332, 230)]
# The room's cardboard is a little redder than theirs, and its lids stand out more from the sides.
CARDBOARD = (.97, .93, .98)


def parcel(name, corners, lid, turn, long, wide, tall, about=False):
    """A painted carton set down on the trolley: its paint, and where it is. `about` turns its lid end for end."""
    source = read(RAW / f"search/{name}.png")[:, ::-1]
    key = np.minimum(source[..., 0], source[..., 2]) - source[..., 1]
    source = np.dstack([source, 255 * (1 - ease(key, 25, 110))])
    p, q = (side * size / 2 for side, size in zip(sides(turn), (long, wide)))
    middle, foot = np.array(lid, float), np.array([0, 0, -tall])
    left, far, right, near = (seen(middle + v) for v in (-p - q, -p + q, p + q, p - q))
    under = [seen(middle + v + foot) for v in (-p - q, p - q, p + q)]
    # Three planes that meet at the near corner: each face is laid beyond its own outer edges, where the painted outline is.
    on = lambda a, b: tuple(np.array(a) + (np.array(a) - np.array(b)) * 4)
    lids = corners[:4] if not about else [*corners[2:4], *corners[:2]]
    faces = [(1., lids, (left, far, right, near), [on(left, near), left, near, right, on(right, near), (W * 3, -H * 3), (-W * 3, -H * 3)]),
             (.84, [corners[0], corners[3], corners[5], corners[4]], (left, near, under[1], under[0]), [on(left, near), near, on(under[1], near), (-W * 3, H * 4)]),
             (.85, [corners[3], corners[2], corners[6], corners[5]], (near, right, under[2], under[1]), [near, on(right, near), (W * 4, H * 4), on(under[1], near)])]
    out = np.zeros((H, W, 4), np.float32)
    for lit, own, here, where in faces:
        face = warped(source, cv2.getPerspectiveTransform(np.float32(own), np.float32(here)), SIZE, cv2.BORDER_CONSTANT)
        out = over(out, face * (*np.array(CARDBOARD) * lit, 1), area(SHAPE, where, .5))
    paint, there = out[..., :3], out[..., 3:] / 255
    paint = (paint + .4 * (paint - blur(paint, 1.6))).clip(0, 255)
    if about:
        # Past the far edges of a lid turned about, the painting goes on with its other two faces: the lid stops at a line of ink.
        centre = np.mean([left, near, far, right], 0)
        edge = [centre + (np.array(corner) - centre) * 1.02 for corner in (left, far, right)]
        there = ink(there * area(SHAPE, [*edge, (W * 3, H * 4), (-W * 3, H * 4)], .5), edge, 8, 1.)
        paint = ink(paint, edge, 8)
    # The outline drawn round a carton made to be looked at small is twice too thick here: its outer half goes.
    return paint, plane(ease(blur(there, 2.6), .72, .98))


# The room's painting: where the left corner of its own parcel's lid is, and how much nearer it is brought.
CORNER, NEARER = (422, 377), 6.3
LEFT = seen(-sum(side * size / 2 for side, size in zip(sides(TURN), (LONG, WIDE))))
room = lambda x, y: ((x - CORNER[0]) * NEARER + LEFT[0], (y - CORNER[1]) * NEARER + LEFT[1])
RAIL = [room(*p) for p in [(545, 440), (545, 402), (545.2, 375), (546, 358), (548.5, 346), (553.5, 338.5), (561, 335.5), (570, 336.8), (580, 339.7), (600, 346), (620, 352.5)]]
BAR = [room(*p) for p in [(530, 399), (545, 404), (560, 409), (580, 416), (600, 423), (620, 429.5)]]


def behind():
    """The counter's drawers and the floor out of focus, then the trolley's end."""
    x, y = room(0, 0)
    plate = read(RAW / "plate_loc_post.png")
    # Its own rail would show as a halo round the sharp one: the drawers are closed over it first.
    own = np.zeros(plate.shape[:2], np.uint8)
    for line in (RAIL, BAR):
        cv2.polylines(own, [np.int32([((a - x) / NEARER, (b - y) / NEARER) for a, b in line])], False, 255, 15)
    plate = cv2.inpaint(plate.astype(np.uint8), own, 4, cv2.INPAINT_TELEA).astype(np.float32)
    picture = blur(moved(plate, [[NEARER, 0, x], [0, NEARER, y]], SIZE), 6.5) * .8
    post = strand(read(RAW / "search-views/grocery.png"), [(1515.2, 612), (1515.6, 560), (1516.4, 500), (1516.8, 430)], 14)
    # Lit from the window on the right: the post on that side, what lies flat from above.
    out = laid(picture, post[::-1], 22.5, BAR, 44)
    out = laid(out, post, 22.5, RAIL, 54)
    out = laid(out, post[::-1], 22.5, RAIL, 54, plane(ease(XX, 1000, 1070) * (YY < 200)))
    return blur(out, .9)


# The two papers: where the middle of each lies on the lid (along its left side, then along its right one), how wide it is,
# how far it is turned, and how much light it takes: the slip is of the parcel's own brown, and must not sink into it.
PAPERS = {"slip": ("find-dispatch", (48, -91), 250, 85, 1.16), "sleeve": ("epic-vhs-sleeve", (-6, 92), 250, 98, 1.05)}


def ground():
    p, q = sides(TURN)
    corners = [(-200, -200), (200, -200), (200, 200), (-200, 200)]
    return cv2.getPerspectiveTransform(np.float32(corners), np.float32([seen(p * u + q * v) for u, v in corners]))


def main():
    picture = behind()
    # Each parcel in turn takes a little light from what it stands against; the one on the left is in the shade of the large one.
    for grade, *made in ((.86, "parcel", STRING, (606, -56, -300), 46, 394, 402, 334, True),
                         (.98, "box-carton", CARTON, (0, 0, 0), TURN, LONG, WIDE, TALL),
                         (.8, "box-kraft", KRAFT, (-470, -250, -235), 43, 520, 400, 230)):
        paint, there = parcel(*made)
        picture = over(picture * (1 - .4 * shifted(there, -8, 5, 11)), paint * grade, there)
    light = plane(1.13 - .37 * ease(np.hypot((XX - 600) / 900, (YY - 320) / 520), .1, 1.25))
    save(ASSETS / "find-trolley.webp", picture * light, 84)
    for name, (source, spot, wide, turn, grade) in PAPERS.items():
        paint, mask = lying(ASSETS / f"{source}.webp", ground(), spot, wide, turn, SIZE)
        shadow = (1 - mask) * np.maximum(.55 * shifted(mask, -2, 3, 2), .3 * shifted(mask, -5, 6, 5))
        there = mask + shadow
        save(ASSETS / f"find-trolley-{name}.webp", paint * grade * light * mask / np.maximum(there, 1e-3), 86, there)


if __name__ == "__main__":
    main()
