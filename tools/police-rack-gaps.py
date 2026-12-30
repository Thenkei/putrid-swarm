"""The police station's rack once the crossbow is out of it: the place of each of its four parcels, empty.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/police-rack-gaps.py

Which parcel holds the crossbow depends on the run (`rackParcels`, src/core/crossbow-search.ts), so each of the four has
its gap. Writes them side by side, clear everywhere but in the gap, each frame the size of the picture it is laid on
(tools/police-rack-patch.mjs): src/assets/police-rack-gaps.webp for the room, src/assets/police-rack-close-gaps.webp for
the close view.

What a parcel hid is taken from the two paintings of that corner, which agree to a pixel: the floor and the leg of the
chair from the one without the rack (art/raw/police_rack_crop.png), in the shade the rack puts them in; the rail and the
posts from what is seen of them on each side, and the top of the board from the grain of its front (art/raw/police_rack.png).
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, area, ink, over, read, resized, save, sewn

RACK, FLOOR = read(RAW / "police_rack.png"), read(RAW / "police_rack_crop.png")
SHAPE = RACK.shape[:2]
YY, XX = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32)

# Everything below is in pixels of the large painting. Each parcel is traced outside of its ink, with the ends of its bow.
PARCELS = [
    [(656, 276), (675, 269), (716.5, 279), (716, 285), (713, 298), (704, 349), (703, 355), (698, 372), (692.5, 400), (682.5, 450), (672, 500), (662, 550), (652, 598), (651, 601), (638.5, 607), (598, 600.5), (594, 594),
     (602, 550), (612, 500), (622, 450), (632, 400), (636, 379), (638, 370), (637, 365), (641, 360), (640, 354), (640, 350), (645, 347), (645, 341), (642, 335), (646, 332), (647, 326)],
    [(726, 288), (745, 281), (786, 291), (785.5, 297), (774, 356), (772.5, 367), (768, 382), (762.5, 400), (752.5, 450), (742, 500), (731.5, 550), (721, 602), (719.5, 615), (706, 622), (664, 614), (659.5, 608),
     (661.5, 600), (672, 550), (682.5, 500), (693, 450), (703.5, 400), (707.5, 383), (705.5, 377), (711.5, 372), (710, 365), (710.5, 360), (715, 358), (715, 353), (713, 347), (717, 344), (717.5, 338)],
    [(795.5, 300), (814, 293.5), (855, 303), (854.5, 309), (843, 368), (841.5, 379), (837, 396), (832, 400), (821.5, 450), (811, 500), (801, 550), (790.5, 602), (788, 631), (773.5, 637.5), (732, 628.5), (726.5, 623),
     (732, 600), (742.5, 550), (753, 500), (763.5, 450), (774, 400), (775, 395), (773.5, 390), (779, 386), (777.5, 379), (777.5, 373), (782, 371), (782, 366), (780, 360), (784.5, 357), (785.5, 351)],
    [(864, 314), (883, 307.5), (924, 318), (923.5, 325), (912, 382), (911, 392), (906, 409), (905.5, 402), (895.5, 450), (885.5, 500), (874.5, 550), (864.5, 600), (858, 646), (843.5, 653), (803, 644), (795.5, 639.5),
     (803.5, 600), (814, 550), (824.5, 500), (834.5, 450), (844.5, 411), (842.5, 404.5), (848.5, 399), (847, 393), (847, 387), (851.5, 385), (851.5, 379), (849.5, 373), (853.5, 369), (854.5, 362)],
]
LEFT_POST = [(599, 345), (600, 338), (616, 331), (631.5, 334), (631.5, 556), (598, 578)]
RIGHT_POST = [(911, 392), (928, 384), (944, 387), (944, 672), (911, 672)]
BOARD = [(558, 603), (626, 557.5), (915, 619), (915, 640), (864, 705), (558, 640)]
# The rail where it is seen in full light, beside each parcel: from, to, and the heights of its two lines of ink there.
RAIL = [(628, 635, 356., 381.5), (699, 706, 367.3, 393.3), (767, 773, 379., 406.5), (836, 842, 392.3, 419.8), (903, 909, 405., 432.)]
# The board's front edge, and how much it drops over a pixel.
EDGE, DROP = (560., 603.), .2169

blur = lambda picture, size: cv2.GaussianBlur(picture, (0, 0), size)
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))
plane = lambda mask: (mask[..., None] if mask.ndim == 2 else mask).astype(np.float32)


def grown(mask, by):
    return plane(cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * by + 1, 2 * by + 1))))


parcels = [area(SHAPE, points, .5) for points in PARCELS]
depth = EDGE[1] + DROP * (XX - EDGE[0]) - YY  # how far behind the board's front edge, in pixels of the picture
back = 58.5 + .0055 * (XX - 660)  # the ink line of its far edge
board_mask, post_mask = area(SHAPE, BOARD, .5), area(SHAPE, LEFT_POST, .5)


def rail_between(n):
    """How far along the rail from one of its lit pieces to the next each place is, and how far down its height."""
    (a0, a1, top_a, low_a), (b0, b1, top_b, low_b) = RAIL[n:n + 2]
    along = (XX - (a0 + a1) / 2) / ((b0 + b1 - a0 - a1) / 2)
    top, low = top_a + (top_b - top_a) * along, low_a + (low_b - low_a) * along
    return along, (YY - top) / (low - top), low - top


def rail_mask(n):
    _, down, thick = rail_between(n)
    return plane(ease(down * thick, -1.6, -.4) * (1 - ease((down - 1) * thick, .4, 1.6)) * (XX > 620) * (XX < 912))


wood = np.clip(sum(rail_mask(n) for n in range(4)) + post_mask + board_mask + area(SHAPE, RIGHT_POST, .5), 0, 1)


def sunlit(picture):
    """How much of the window's light lies on each place of the floor: it is orange there, and a brown grey elsewhere."""
    return plane(np.clip((blur(picture[..., 2] - picture[..., 0], .8) - 66) / 64, 0, 1))


def floor(n):
    """The bare floor, in the shade it has where it is seen between the parcels.

    The rack stands in the way of the window: the further to its right, the less of its light is left on the floor.
    """
    spots = sunlit(FLOOR)
    left = spots * (1., .8, .5, .35)[n]
    seen = 1 - np.clip(grown(np.clip(sum(parcels), 0, 1), 2) + grown(wood, 3) + grown(plane(np.maximum(spots, sunlit(RACK)) > .3), 2), 0, 1)
    light = None
    for size in (40, 20, 10, 5):  # near what is seen, its own shade; further in, that of all of it
        known = plane(blur(seen, size))
        here = blur(RACK * seen, size) / np.maximum(blur(FLOOR * seen, size), 1e-3)
        light = here if light is None else over(light, here, np.clip(known * 5, 0, 1))
    shaded = FLOOR / (1 + spots * np.float32([.28, .67, .69])) * light
    return over(shaded, FLOOR * np.float32([.90, .84, .86]), left)


def rail(picture, n):
    """The rail goes on from the piece seen on the left of the parcel to the one on its right, along its own grain."""
    along, down, thick = rail_between(n)
    rows = np.arange(-.2, 1.2, .01, np.float32)

    def section(piece, slope):
        a, b, top, low = piece
        x, w = np.meshgrid(np.arange(a, b, .5, np.float32), rows)
        return cv2.remap(RACK, x, top + (low - top) * w + slope * (x - (a + b) / 2), cv2.INTER_CUBIC).mean(1)[:, None]

    slope = (RAIL[n + 1][2] - RAIL[n][2]) / (RAIL[n + 1][0] - RAIL[n][0])
    of = lambda piece: cv2.remap(section(piece, slope), np.zeros_like(down), (down - rows[0]) * 100, cv2.INTER_LINEAR)
    across = plane(np.clip(along, 0, 1))
    # The grain of the board's front, which stands in the same light, laid along the rail.
    grain = RACK.mean(2)
    grain = grain / blur(grain, 5)
    x = XX - 20 - 25 * n
    grain = cv2.remap(grain, x, EDGE[1] + DROP * (x - EDGE[0]) + 3 + down * thick * .8, cv2.INTER_CUBIC)
    paint = (of(RAIL[n]) * (1 - across) + of(RAIL[n + 1]) * across) * plane(1 + (grain - 1) * .55)
    return over(picture, paint, rail_mask(n))


def left_post(picture):
    """The foot of the left post: its front goes on from higher up, its side is the right post's, as dark as its own."""
    front = np.roll(RACK, 112, 0)
    side = np.roll(RACK, (-15, -313), (0, 1))
    here = (XX > 618) & (XX < 628) & (YY > 384) & (YY < 408)
    side = side * (RACK[here].mean(0) / side[here].mean(0))
    paint = over(front, side, plane(ease(XX, 614.5, 616.5)))
    return over(picture, paint, post_mask)


def wood_sheet(n):
    """A top for the board, sewn from the grain of its front: how much darker or lighter than the rest each place is."""
    x, v = np.meshgrid(np.arange(588, 842, dtype=np.float32), np.arange(5, 27, dtype=np.float32))
    front = cv2.remap(RACK, x, EDGE[1] + DROP * (x - EDGE[0]) + v, cv2.INTER_CUBIC)
    sheet = blur(sewn(front, [(0, 0, front.shape[1], front.shape[0])], 64, 100, block=20, lap=7, seed=3 + n), .5)
    sheet = 1 + (sheet / blur(sheet, 14) - 1) * .8
    left = PARCELS[n][15][0] - 8
    return cv2.remap(sheet, XX - left, 62 - depth, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


def board(picture, n):
    """The top of the board where the parcel stood: in the shade of the one to its left, but for the first, which had
    only the post beside it."""
    lit, shade, rim = np.float32([56, 130, 224]), np.float32([22, 41, 70]), np.float32([32, 70, 118])
    if n:
        dark = plane(ease(depth, 13.2, 17.6))
        rim = over(lit if n == 1 else rim, rim, plane(ease(XX, 670, 715)))
        tone = lit
    else:
        dark = plane(ease(depth, 45 + .25 * (XX - 615), 50 + .25 * (XX - 615)))
        tone, rim = over(np.float32([84, 154, 234]), lit, plane(ease(XX, 588, 650))), lit * .95
    tone = over(tone, shade, dark)
    tone = over(tone, rim, plane(ease(depth - back, -3.9, -2.7)))
    paint = np.clip(tone * wood_sheet(n), 0, 255)
    along = lambda x, deep: (x, EDGE[1] + DROP * (x - EDGE[0]) - deep)
    paint = ink(paint, [along(600, 46.5), along(920, 46.5)], 1.2, (12, 24, 42), .6)
    top = area(SHAPE, [(560, 603), (625.5, 558.5), (640, 561.5), (925, 622.3), (912, 635.5), (862, 668.5)], .5)
    out = over(picture, paint, top)
    if n == 0:  # its end goes on behind the post, lit along the edge as it is in front of it
        out = ink(out, [(594, 581.5), (604, 575), (613, 569)], 1.3, (150, 205, 246), .55, .7)
        out = ink(out, [(597, 577.6), (629, 556.4)], 1.5, (14, 22, 34), .9)
    far = lambda x: (x, EDGE[1] + DROP * (x - EDGE[0]) - 58.5 - .0055 * (x - 660))
    return ink(out, [far(630), far(911)], 1.6, (12, 20, 32), .95)


def empty(n):
    out = floor(n)
    if n == 0:
        out = left_post(out)
    return board(rail(out, n), n)


def gap(n):
    """Where the parcel was, and what it kept from the light on its right: a little of the rail and, for the first, the
    board up to its neighbour."""
    right = PARCELS[n][8][0]
    hole = grown(parcels[n], 3) + rail_mask(n) * plane((XX > right - 6) & (XX < right + 14))
    if n == 0:
        hole = hole + board_mask * plane(ease(XX, 632, 637) * (XX < 700) * (depth > 13) * (depth < 62))
    others = sum(parcels[k] for k in range(4) if k != n) + area(SHAPE, RIGHT_POST, .5)
    return blur(np.clip(hole, 0, 1), .7)[..., None] * (1 - np.clip(others, 0, 1))


def frames(size, left, top, width, height):
    """The four gaps, cut out of the painting brought to `size`: a picture and its transparency."""
    cut = lambda picture: resized(picture, *size)[top:top + height, left:left + width]
    parts = [(cut(empty(n)), cut(gap(n))) for n in range(4)]
    paint, clear = (np.hstack(part) for part in zip(*parts))
    # Where nothing is shown, what is next to it: the edge of the gap takes no foreign colour when the page scales it.
    spread = blur(paint * clear, 2) / np.maximum(blur(clear, 2), 1e-3)[..., None]
    return np.where(clear > .02, paint, np.where(blur(clear, 2)[..., None] > .01, spread, 60)), clear


if __name__ == "__main__":
    for name, place, quality in (("police-rack-gaps", ((420, 280), 146, 68, 122, 138), 90), ("police-rack-close-gaps", ((SHAPE[1], SHAPE[0]), 520, 240, 460, 520), 86)):
        paint, clear = frames(*place)
        save(ASSETS / f"{name}.webp", paint, quality, alpha=clear)
