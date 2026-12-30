"""The timber rack of the hardware shop once the two marked lengths are gone: where the pale pair stood in front, the
plank on its left is seen whole, and two darker ones lean behind in the shade of the rack.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/searched-timber.py

Writes src/assets/searched-timber.webp, clear all round, at the scale of the plate; src/scenes/searched.ts lays it over
the pair. The rail in front of it is left out: it stays the painted one.

The planks are cut from others of the same plate (plate_loc_hardware), and lean as those next to them do. The first of
the two behind is the one whose head already showed above the pair.
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, area, ink, over, plated, quad, read, save, shifted

PLATE = read(RAW / "plate_loc_hardware.png")
SHAPE, SIZE = PLATE.shape[:2], PLATE.shape[1::-1]
# What is kept of the plate as the game has it, 1280 pixels wide: left, top, right, bottom.
KEPT = (434, 106, 518, 384)
DARK = np.float32((14, 19, 28))
LEAN = .167

# Where the pair stood, above the rail and under it: from the face of the plank on its left to the ink of those on its right.
LEFT = [(151, 524.6), (160, 526.6), (180, 530), (200, 533.6), (220, 537), (240, 540.2), (260, 543.2), (280, 546.2), (300, 549.6), (320, 553), (341, 557)]
LEFT_UNDER = [(357.4, 561.6), (380, 564.8), (400, 567.6), (420, 571.2), (440, 575.6), (455, 578.4)]
ABOVE = [*((x, y) for y, x in LEFT), (580, 331.4), (595.6, 324), (593, 303), (590, 285), (587.4, 265), (584, 245), (581, 226),
         (578.4, 212), (575, 190), (572, 170), (570, 160), (566.8, 141), (564, 137.4), (547.5, 141), (545.8, 130.2), (533.4, 134.6), (533.4, 144), (528, 146)]
UNDER = [*((x, y) for y, x in LEFT_UNDER), (580.6, 454.6), (597, 449.2), (606, 451.4), (614.8, 446.6), (613.4, 440), (610.4, 420),
         (607, 400), (604, 380), (601, 360), (598.4, 344), (567, 355.4)]

yy, xx = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32)
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))
gap = np.maximum(area(SHAPE, ABOVE, .3), area(SHAPE, UNDER, .3))
at = lambda x, y, down: (x + (down - y) * LEAN, down)


def plank(picture, left, right, shade, above, under, shadow=.85, head=True):
    """A plank from its head to the floor: its corners `left` and `right`, how lit it is, and the paint of its two lengths."""
    whole = [left, right, at(*right, 462), at(*left, 464)]
    mask, shade = area(SHAPE, whole, .4), np.float32(shade)
    picture = over(picture, DARK, shadow * shifted(mask, 3, 1, .9))
    picture = over(picture, quad(PLATE, above, [left, right, at(*right, 350), at(*left, 350)], SIZE) * shade, mask)
    lower = quad(PLATE, under, [at(*left, 336), at(*right, 336), at(*right, 464), at(*left, 464)], SIZE) * shade
    picture = over(picture, lower, mask * ease(yy, 341, 343)[..., None])
    if head:
        picture = ink(picture, [(left[0] + .8, left[1] + 1.6), (right[0] - .8, right[1] + 1.6)], 1.3, np.float32((110, 170, 225)) * shade, .8)
        picture = ink(picture, [left, right], 1.5, DARK, .92)
    picture = ink(picture, [left, at(*left, 464)], 1.5 if head else 0, DARK, .92 if head else 0)
    return ink(picture, [right, at(*right, 462)], 1.6, DARK, .95)


# The back of the rack: its boards, as they show higher up, then nothing but shade.
back = cv2.warpAffine(PLATE, np.float32([[1, 0, 15], [0, 1, 33]]), SIZE, flags=cv2.INTER_CUBIC)
deep = ease(yy, 143, 166)[..., None]
bare = over(PLATE, back * (1 - deep) + DARK * deep, gap)
bare = plank(bare, (558.6, 177), (567.6, 174.6), (.42, .45, .49), [(663, 90), (671, 89), (697, 275), (689, 277)], [(604, 352), (611, 350), (625, 436), (617, 439)])
bare = plank(bare, (533.6, 134.6), (545.6, 131), (.62, .64, .68), [(641, 86), (656, 84), (684, 282), (669, 288)], [(617, 356), (631, 351), (645, 432), (631, 437)])
# The one on the left, as wide all the way down as it is at its head.
bare = plank(bare, (520, 138), (533.6, 136), (1, 1, 1), [(590, 196), (601, 193), (621, 312), (610, 316)], [(617, 356), (629, 351), (643, 432), (631, 437)], head=False)
# The rail leaves its shade on them, as it does on those next to them.
rail = yy - 357 + (xx - 561) * .355
bare = over(bare, bare * np.float32((.50, .53, .60)), (ease(yy, 343, 344) * (1 - ease(rail, 11, 13)))[..., None])
out = over(PLATE, bare, gap)
# The ink of what stands on the right stays where it is, but not that of the pair.
rim = gap * (1 - cv2.warpAffine(gap, np.float32([[1, 0, -1.8], [0, 1, 0]]), SIZE)[..., None]) * ease(yy, 152, 158)[..., None]
out = out * (1 - rim) + np.minimum(out, PLATE) * rim

l, t, r, b = KEPT
save(ASSETS / "searched-timber.webp", plated(out)[t:b, l:r], 90, plated(gap)[t:b, l:r].clip(0, 1))
