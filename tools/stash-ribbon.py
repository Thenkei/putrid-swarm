"""The strip of blue cloth on a hidden lot, tied and torn (src/scenes/stash.css).

They were two flat drawings laid on painted rooms. The bow is painted already: it is the knot in the tall woman's apron
strings (art/raw/por_group.png). Its paint, its folds and its ink are kept, its cloth goes from hemp to blue, and it is
made to fill the small square it is shown in: from 18 pixels on the map to 78 on the thing itself.

- tied: both ends are shortened between their folds and their fray, and spread. The far loop was painted open on the
  black of her back: the inside of the cloth is laid in it;
- torn: the same knot once somebody has been through it. The near loop is ripped open, a stub is left of the far one,
  and the ends hang as long as they were painted, in a blue that has lost its light.

python tools/stash-ribbon.py [--sheet <dir>]
"""
import sys

import cv2
import numpy as np

from retouch import ASSETS, RAW, area, ink, over, read, save, shifted

# Worked on eight times as large as it was painted, shipped twice as large.
K, LEFT, TOP, WIDE, HIGH = 8, 624, 612, 120, 144
EDGE = 1.5
INK = np.float32((36, 24, 15))
#            how light the hemp was, and the blue it becomes
BLUES = [(0, (30, 20, 12)), (.24, (98, 62, 24)), (.45, (160, 116, 50)), (.66, (212, 170, 96)), (.84, (236, 208, 146)), (1, (250, 238, 204))]

painting = read(RAW / "por_group.png")[TOP:TOP + HIGH, LEFT:LEFT + WIDE]
big = cv2.resize(painting, None, fx=K, fy=K, interpolation=cv2.INTER_LANCZOS4).clip(0, 255)
at = lambda points: [((x - LEFT) * K, (y - TOP) * K) for x, y in points]
light = big @ np.float32((.114, .587, .299))
magenta = np.minimum(big[..., 0], big[..., 2]) - big[..., 1]
_, pieces = cv2.connectedComponents(((light > 74) & (magenta < 40)).astype(np.uint8), connectivity=4)


def ball(radius):
    n = 2 * round(radius * K) + 1
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))


def piece(x, y, within=None):
    """The cloth found at a point of the painting, with the folds drawn inside it."""
    cloth = (pieces == pieces[round((y - TOP) * K), round((x - LEFT) * K)]).astype(np.uint8) * 255
    if within is not None:
        cloth = np.minimum(cloth, (area(big.shape, at(within), 0)[..., 0] * 255).astype(np.uint8))
    cloth = cv2.morphologyEx(cloth, cv2.MORPH_CLOSE, ball(1.3))
    outlines, _ = cv2.findContours(cloth, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cloth = cv2.drawContours(np.zeros_like(cloth), [max(outlines, key=cv2.contourArea)], -1, 255, cv2.FILLED)
    return cv2.GaussianBlur(cloth.astype(np.float32) / 255, (0, 0), 3)[..., None]


def dyed(picture, light, dull=0.):
    """Hemp turned blue by how light it was. The rust of the tin that ran on it is taken for the cloth round it."""
    rust = cv2.GaussianBlur(np.clip((picture[..., 2] - picture[..., 0] - 58) / 34, 0, 1), (0, 0), 4)
    cloth = (light > 84) * (1 - rust)
    mean = cv2.GaussianBlur(light * cloth, (0, 0), 34) / np.maximum(cv2.GaussianBlur(cloth.astype(np.float32), (0, 0), 34), .02)
    value = np.clip((light * (1 - rust) + mean * rust) / 204, 0, 1)
    if dull:
        value = value * (1 - .2 * dull)
    stops, blues = zip(*BLUES)
    blue = np.dstack([np.interp(value, stops, [c[i] for c in blues]) for i in range(3)]).astype(np.float32)
    return over(blue, (blue @ np.float32((.114, .587, .299)))[..., None] * np.float32((1.06, 1, .9)), .42 * dull) if dull else blue


def shortened(root, axis, plain, less, turn):
    """The way back from an end drawn in by `less` pixels in its `plain` middle, between its folds and its fray, and swung by
    `turn` degrees round its root, to the end as it was painted."""
    axis = np.float32(axis) / np.hypot(*axis)
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    start, end = plain

    def path(x, y):
        x, y = x - root[0], y - root[1]
        x, y = c * x + s * y, c * y - s * x
        along, across = x * axis[0] + y * axis[1], x * axis[1] - y * axis[0]
        along = np.where(along > 0, np.interp(along, [0, start, end - less, end - less + 60], [0, start, end, end + 60]), along)
        return root[0] + along * axis[0] + across * axis[1], root[1] + along * axis[1] - across * axis[0]
    return path


right_end = lambda less, turn: shortened((689, 646), (.402, .916), (20, 56), less, turn)
long_end = lambda less, turn: shortened((682, 648), (.05, .999), (14, 78), less, turn)


def cloth(mask, path=None, within=None, dull=0.):
    """A piece of the knot in blue, moved by its path or left where it was painted, whole or cut `within` an outline."""
    picture, lit = big, light
    if path:
        y, x = np.mgrid[:mask.shape[0], :mask.shape[1]].astype(np.float32) / K
        from_x, from_y = path(x + LEFT, y + TOP)
        lines = ((from_x - LEFT) * K).astype(np.float32), ((from_y - TOP) * K).astype(np.float32)
        mask, picture, lit = (cv2.remap(p, *lines, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for p in (mask, picture, lit))
        mask = mask[..., None]
    return mask if within is None else mask * area(big.shape, at(within), 1), dyed(picture, lit, dull)


def bow(*pieces):
    """The pieces laid one over the other, each inside its own line of ink: the paint, and how much of each pixel it covers."""
    # The ends come out of the dark under the knot.
    under = [(674, 638), (689, 638), (695, 650), (693, 657), (687, 655), (681, 658), (675.4, 657), (674, 648)]
    paint, cover = np.zeros_like(big) + INK, area(big.shape, at(under), 1.4)
    for mask, blue in pieces:
        grown = cv2.GaussianBlur(cv2.dilate(mask, ball(EDGE)), (0, 0), 2.4)[..., None]
        # Each throws a little shade on what it is laid over.
        paint = paint * (1 - .5 * shifted(mask, 4, 12, 9))
        paint = over(over(paint, INK, grown), blue, mask)
        cover = np.maximum(cover, grown)
    # What is seen through a fold is dark, as it was painted, and not the room behind.
    outline, _ = cv2.findContours((cover[..., 0] > .5).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    whole = cv2.drawContours(np.zeros(cover.shape[:2], np.uint8), outline, -1, 1, cv2.FILLED)[..., None]
    return over(paint, INK, whole * (1 - cover)), np.maximum(cover, whole)


CENTRE = [(675.4, 646), (688, 646), (692.4, 672), (695, 690), (697, 708), (698.4, 720), (699.2, 728), (700.2, 732.4), (697, 735), (694.4, 741.6), (691.2, 744.4),
          (688, 742.4), (683.6, 736), (679, 736.4), (677, 741.4), (674.8, 741.6), (674.2, 730), (675.6, 716), (676.1, 700), (676.1, 680)]
# Without the strap that goes on round her back.
FAR = [(685, 633.6), (690, 632.4), (698, 631.6), (705, 633), (722, 645), (722, 668), (700, 668), (685, 641)]
knot, near, far = piece(680, 635), piece(655, 668), piece(706, 639, FAR)
centre, right = piece(684, 704, CENTRE), piece(706, 684)


def inside():
    """The inside of the far loop, which her back showed through: the plain cloth of the long end, in the shade of the band before it."""
    hollow = [(690, 640), (700, 641.6), (707, 644.6), (713.4, 649), (716, 651.4), (714, 658), (711.6, 662), (706, 661.4), (699, 655), (692, 647)]
    mask, blue = cloth(area(big.shape, at(hollow), 2))
    _, blue = cloth(mask, lambda x, y: (686 + (y - 651) * .8, 703 + (x - 690) * .85))
    depth = np.clip((np.arange(big.shape[1], dtype=np.float32) / K + LEFT - 690) / 25, 0, 1)[None, :, None]
    blue = blue * (.3 + .3 * depth)
    for x, y in ((715, 650), (714.6, 652.6), (714, 655.2), (713, 657.8), (711.6, 660.2)):
        blue = ink(blue, at([(x, y), (x - 5, y - 2.4), (x - 9 - (y * 7) % 3, y - 5)]), 5, INK, .7, 1.4)
    return mask, blue


# Where the cloth gave way, thread by thread.
RIPPED = [(640, 620), (680, 620), (680, 652), (674.8, 653), (673.6, 659.6), (672.2, 654.4), (670.4, 663), (668.8, 657), (666.8, 661), (664.8, 673.4),
          (663, 665), (660.6, 669), (659.4, 661), (657.8, 663.6), (655.6, 659.6), (653.4, 667), (651.4, 677.6), (650.2, 668.4), (647.4, 671), (646, 662), (640, 658)]
STUB = [(680, 624), (694, 624), (697.6, 631.4), (701, 634.6), (697.4, 636), (702.6, 639), (697, 640.2), (699.4, 645), (694, 642.6), (690, 645), (680, 645)]
tied = bow(cloth(right, right_end(20, -7)), cloth(centre, long_end(42, 6)), inside(), cloth(far), cloth(near), cloth(knot))
torn = bow(cloth(far, within=STUB, dull=1), cloth(right, right_end(10, 9), dull=1), cloth(centre, long_end(22, 4), dull=1),
           cloth(near, within=RIPPED, dull=1), cloth(knot, dull=1))


def shipped(name, picture):
    paint, cover = picture
    ys, xs = np.where(cover[..., 0] > .02)
    # Kept on whole pixels of the picture it is taken down to.
    n = K // 2
    l, t, r, b = xs.min() // n - 1, ys.min() // n - 1, xs.max() // n + 2, ys.max() // n + 2
    paint, cover = (p[t * n:b * n, l * n:r * n] for p in (paint, cover))
    size = r - l, b - t
    alpha = cv2.resize(cover, size, interpolation=cv2.INTER_AREA)[..., None]
    paint = cv2.resize(paint * cover, size, interpolation=cv2.INTER_AREA) / np.maximum(alpha, .04)
    if "--sheet" in sys.argv:
        where = sys.argv[sys.argv.index("--sheet") + 1]
        cv2.imwrite(f"{where}/{name}.png", np.dstack([paint.clip(0, 255), alpha * 255]).astype(np.uint8))
        print(name, size)
    else:
        save(ASSETS / f"{name}.webp", paint, 88, alpha)


shipped("stash-ribbon", tied)
shipped("stash-ribbon-torn", torn)
