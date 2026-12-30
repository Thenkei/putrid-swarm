"""The display boards of the town hall once two of them are gone: the two easels in front stand empty, and the third board,
the window, its sill and the wall show through them.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/searched-boards.py

Writes src/assets/searched-boards.webp, clear all round, at the scale of the plate; src/scenes/searched.ts lays it in the
opening of the front easel, which keeps its own painted frame.

All of it is the plate's own paint (plate_loc_townhall). The front easel is the only one seen whole: the two behind are
that one again, in their own perspective, taken on from the corners that show above it. The window and the wall go on to
the left as they do to the right of it, one pane further between two boards, two panes further between the next two.
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, area, moved, over, plated, read, save, shifted

PLATE = read(RAW / "plate_loc_townhall.png")
SHAPE, SIZE = PLATE.shape[:2], PLATE.shape[1::-1]
# What is kept of the plate as the game has it, 1280 pixels wide: left, top, right, bottom.
KEPT = (156, 268, 310, 480)
# What the paint of a lit board becomes in the shade of the next one: warmer, never grey.
SHADE = np.float32((.60, .63, .70))

# Where the ink runs round the opening of an easel's frame: top left, top right, bottom right, bottom left.
FRONT = [(193, 364.5), (324.6, 326.8), (365.3, 523.7), (232.4, 569.2)]
SECOND = [(158, 346), (296, 302), (336, 507.5), (186, 561)]
THIRD = [(125, 344), (264.5, 286.5), (300, 515), (160, 566)]
through = lambda to: cv2.getPerspectiveTransform(np.float32(FRONT), np.float32(to))
# Round the frame itself, with the top of its legs.
OUTER = [(179, 356), (184, 351), (326, 312.5), (333, 316), (378.5, 531), (393, 598), (384, 601), (368.5, 538), (243, 583), (228, 584)]

yy, xx = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32)
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))
shaded = lambda picture, how: picture * (1 - np.asarray(how, np.float32) * (1 - SHADE))
opening = area(SHAPE, FRONT, .3)
frame = area(SHAPE, OUTER, .5) * (1 - area(SHAPE, [(194.4, 366), (323.4, 329), (364, 522.4), (233.4, 567.4)], .5))


def easel(picture, corners, shade, board=None):
    """One of those behind: its panel if it still has it, the shadow of its frame on what is further back, and its frame."""
    matrix, size = through(corners), SIZE
    wood, paint = moved(frame, matrix, size).clip(0, 1), moved(PLATE, matrix, size)
    if board is not None:
        picture = over(picture, shaded(paint, board), moved(opening, matrix, size).clip(0, 1))
    picture = shaded(picture, 1.1 * shifted(wood, -7, 5, 1.1))
    return over(picture, shaded(paint, shade), wood)


def further(panes):
    """The window, its sill and the wall as they are so many panes to the right, brought where the boards hid them."""
    return cv2.warpAffine(PLATE, np.float32([[1, 0, -46 * panes], [0, 1, 21.6 * panes]]), SIZE, flags=cv2.INTER_CUBIC)


along = lambda a, b: a[0] + (yy - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
right = ease(xx - along(SECOND[1], SECOND[2]), 1, 4)[..., None]
behind = further(2) * (1 - right) + further(1) * right
# Under the sill the boards keep the sun off the wall, and the floor at its foot is darker still.
low = ease(yy - 404 - (346 - xx) * .47, -1, 1.5)[..., None]
behind = over(behind, shaded(np.minimum(behind, (74, 122, 186)), .45), low)
floor = moved(PLATE, [[1, 0, -40], [0, 1, 18]], SIZE)
behind = over(behind, floor * .55, ease(yy - 508 - (372 - xx) * .5, -1.5, 1.5)[..., None])

out = easel(over(PLATE, behind, opening), THIRD, .75, .5)
out = easel(out, SECOND, .3)
# The rail and the stile in front keep the light off what is close behind them.
down = yy - FRONT[0][1] - (xx - FRONT[0][0]) * (FRONT[1][1] - FRONT[0][1]) / (FRONT[1][0] - FRONT[0][0])
out = shaded(out, .9 * (1 - ease(down, 9.5, 12.5))[..., None])
out = shaded(out, .5 * (1 - ease(xx - along(FRONT[0], FRONT[3]), 3, 6))[..., None])
# The ink of the frame in front stays where it is.
rim = opening - area(SHAPE, [(196, 368), (322, 331.6), (362.4, 521.4), (235, 565.4)], .3)
out = out * (1 - rim) + np.minimum(out, PLATE) * rim

l, t, r, b = KEPT
save(ASSETS / "searched-boards.webp", plated(out)[t:b, l:r], 90, plated(opening)[t:b, l:r].clip(0, 1))
