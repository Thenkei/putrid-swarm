"""The carton on top of the postal cart, cut open: the inside of the box, and its two flaps.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/searched-parcel.py

Writes src/assets/searched-parcel.webp: at the top the inside of the box, at the scale of the plate, with the shade its
near flap leaves on it; then the two flaps seen flat, twice as large, their crease along the upper edge.
src/scenes/searched.ts swings them round that crease.

All of it is the carton's own paint (plate_loc_post): the shade of its left face, the half light of its right one, and
that one again in the light of the lid.
"""
import numpy as np

from retouch import ASSETS, RAW, area, ink, over, plated, quad, read, save, shifted

PLATE = read(RAW / "plate_loc_post.png")
SHAPE, SIZE = PLATE.shape[:2], PLATE.shape[1::-1]
# What is kept of the plate as the game has it, 1280 pixels wide: left, top, right, bottom.
KEPT = (346, 298, 454, 370)
# A flap, and the clear margin round it that keeps its slanting edges soft.
W, H, MARGIN = 104, 60, 2
DARK, EDGE = np.float32((16, 22, 32)), np.float32((120, 182, 236))

# The lid, along its ink: left, back, right and front corners. How far down the paint of a face is taken, and where the
# near flap comes to rest.
L, B, R, F = np.float32([(421.3, 376.3), (475.7, 362.5), (536.3, 382.5), (483.8, 398)])
DOWN, REST = np.float32((0, 34)), np.float32((-19.2, 29.1))
yy, xx = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32)
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))
along = lambda a, b: a[1] + (xx - a[0]) * (b[1] - a[1]) / (b[0] - a[0])

# Two inner walls, each in the light its side of the box has outside, darker the further down.
lid = area(SHAPE, [L, B, R, F], .4)
left = quad(PLATE, [F, R, R + DOWN, F + DOWN], [L, B, B + DOWN, L + DOWN], SIZE) * np.float32((.74, .76, .80))
right = quad(PLATE, [L, F, F + DOWN, L + DOWN], [B, R, R + DOWN, B + DOWN], SIZE) * np.float32((.86, .88, .90))
inside = np.where((xx < B[0])[..., None], left * (1 - .74 * ease(yy - along(L, B), 1, 25))[..., None],
                  right * (1 - .80 * ease(yy - along(B, R), 1, 23))[..., None])
out = ink(over(PLATE, inside, lid), [B, B + (0, 36)], 1.6, DARK, .9)
# The thickness of the cardboard on the rim in front.
out = ink(out, [F + (0, -2), R + (-.5, -2)], 1.8, EDGE, .95)
out = ink(out, [F + (0, -3.6), R + (0, -3.6)], 1.1, DARK, .8)
out = over(PLATE, out, lid)
out = ink(out, [L, B, R], 2, DARK, .95)
out = ink(out, [L, F, R], 1.7, DARK, .9)
box = area(SHAPE, [L + (-1, 0), B + (0, -1), R + (1, 0), F + (0, 1)], .5)
# The near flap keeps the light off the face it hangs in front of.
face = area(SHAPE, [L + (1, 1), F + (-1, 1), F + (-1, 60), L + (1, 47)], .5)
cast = shifted(area(SHAPE, [L, F, F + REST, L + REST], .4), 5, 7, 1.6) * face * .55
veil = np.maximum(box, cast)
paint = over(np.broadcast_to(DARK, out.shape), out, box / np.maximum(veil, 1e-3))
l, t, r, b = KEPT
thin = plated(veil).clip(0, 1)
top = np.dstack([plated(paint * veil) / np.maximum(thin, 1e-2), thin])[t:b, l:r]


def flap(source, shade, crease):
    """One flap seen flat: `shade` its light, `crease` how dark it gets towards the fold."""
    paint = quad(PLATE, source, [(0, 0), (W, 0), (W, H), (0, H)], (W, H)) * np.float32(shade)
    down = np.mgrid[0:H, 0:W][0].astype(np.float32)[..., None] / H
    paint = paint * (1 - crease * (1 - ease(down, 0, .5)))
    # Its free edge, cut with a knife, shows the thickness of the cardboard.
    paint = ink(paint, [(3, H - 5.5), (W - 3, H - 5.5)], 3.4, EDGE, .85, .8)
    paint = ink(paint, [(2, 1.5), (W - 2, 1.5)], 3, DARK, .8, .8)
    paint = ink(paint, [(2, 0), (2, H - 2), (W - 2, H - 2), (W - 2, 0)], 4, DARK, .96, .8)
    whole = np.dstack([paint, np.ones((H, W, 1), np.float32)])
    return np.pad(whole, ((MARGIN, MARGIN), (MARGIN, MARGIN), (0, 0)), mode="edge") * np.pad(np.ones((H, W, 1), np.float32), ((MARGIN, MARGIN), (MARGIN, MARGIN), (0, 0))) ** np.float32((0, 0, 0, 1))


lit = np.float32((1.42, 1.39, 1.25))
near = flap([(534, 410), (534, 446), (487, 458), (487, 424)], lit, .2)
far = flap([L + (2, 3), F + (-3, 3), F + (-3, 33), L + (2, 33)], (1.12, 1.10, 1.08), .3)
sheet = np.vstack([top, near, far])
save(ASSETS / "searched-parcel.webp", sheet[..., :3], 90, sheet[..., 3:])
