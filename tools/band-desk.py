"""What Hugo tells of his desk, on the painting of his desk: the three rehearsals he crossed out, the Saturday his friend
ringed three times, and the back of the photograph that lies there face down.

- Saturday: the painted ring is one turn of a felt pen. The same stroke, lifted off the painting, is laid round it twice
  more, a little too wide and then a little too tall, as a hand does that goes on without lifting the pen.
- The rehearsals: a word too small to be read, a week apart from the next, and Hugo's cross over each. The ink is broken
  by the grain of the paper and thins where the pen lands and leaves.
- The back of the photograph is held in the hand, six times larger than the desk shows it: the Post's slip gives the
  paper, and the desk what is on it, a pale border, a thin line, and what the glue of an album left in the corners.

The desk has no larger original and is retouched where it is shipped: it is always taken again as it was first brought in.

python tools/band-desk.py [the desk as it was painted, when this is not a clone]
"""
import subprocess
import sys

import cv2
import numpy as np

from retouch import ASSETS, ROOT, _drawn, _fixed, curve, laid, over, read, resized, save, strand

PAINTED = "a331f5c:src/assets/band-desk.webp"


def painted():
    if len(sys.argv) > 1:
        return read(sys.argv[1])
    kept = subprocess.run(["git", "-C", str(ROOT), "show", PAINTED], check=True, capture_output=True).stdout
    return cv2.imdecode(np.frombuffer(kept, np.uint8), cv2.IMREAD_COLOR).astype(np.float32)


desk = painted()
high, wide = desk.shape[:2]

# --- Saturday ---------------------------------------------------------------------------------------------------------
MIDDLE = (732.5, 109.8)


def painted_ring():
    """The middle of the painted stroke all the way round, but for the place where its two ends cross."""
    out = np.linspace(6, 28, 89, dtype=np.float32)[None]
    for turn in np.radians(np.arange(250, 560, 15)):
        seen = cv2.remap(desk, MIDDLE[0] + out * np.float32(np.cos(turn)), MIDDLE[1] + out * np.float32(np.sin(turn)), cv2.INTER_LINEAR)[0]
        red = np.clip(seen[:, 2] - seen[:, 1] - 70, 0, None)
        far = (red * out[0]).sum() / red.sum()
        yield MIDDLE[0] + far * np.cos(turn), MIDDLE[1] + far * np.sin(turn)


def round_again():
    """Two turns more without lifting the pen: the first too wide, the next too tall."""
    for turn in np.linspace(0, 2.12, 54):
        angle, on = np.radians(205 + 360 * turn), np.clip(turn - .55, 0, 1)
        lean, x, y = np.radians(-12 + 52 * on), (20.4 - 2.6 * on) * np.cos(angle), (15.2 - .4 * on) * np.sin(angle)
        yield 730.6 + 2.2 * on + x * np.cos(lean) - y * np.sin(lean), 111.4 - 2.4 * on + x * np.sin(lean) + y * np.cos(lean)


desk = laid(desk, strand(desk, list(painted_ring()), 4), 4.4, list(round_again()), 3.1)

# --- The rehearsals ---------------------------------------------------------------------------------------------------
PEN = (42, 34, 38)
grain = cv2.GaussianBlur(np.random.default_rng(4).normal(0, 1, (high, wide)).astype(np.float32), (0, 0), .7)[..., None]


def pen(picture, points, width, strength):
    """A stroke of his pen, thinner where it lands and where it leaves."""
    path = curve(points)
    line = np.zeros((high, wide, 1), np.float32)
    for part in range(0, len(path) - 6, 6):
        at = part / (len(path) - 1)
        thick = width * (.55 + .45 * min(1, at / .16, (1 - at) / .3))
        line = np.maximum(line, _drawn((high, wide), .32, lambda m: cv2.polylines(
            m, [_fixed(path[part:part + 8])], False, 255, max(1, round(thick * 4)), cv2.LINE_AA, shift=4)))
    return over(picture, PEN, line * np.clip(strength + .13 * grain, 0, 1))


# Only the look of a word: a capital, five letters.
WORD = [(-9, 1.6), (-8.6, -2.6), (-6.9, -2.4), (-7.4, -.4), (-8.4, -.2), (-6.4, 1.6), (-5.2, .1), (-4.4, 1.5), (-3, -.2), (-2.6, 3.4),
        (-1.7, -.1), (-.4, .7), (.4, 1.6), (1.6, -2.4), (2, 1.5), (3.4, .1), (4.4, 1.6), (5.6, -.1), (6.4, 1.5), (8.8, .7)]
# The same evening of three weeks, in a column the scene's star leaves clear: the middle of the cell, and how its cross was struck.
for (x, y), lean, slip in (((636.8, 57), .5, 0), ((634.6, 86.4), -.8, .9), ((632.4, 114.8), 1, -.6)):
    desk = pen(desk, [(x + dx, y - 1.2 + dy * .9 - dx * .05) for dx, dy in WORD], .8, .74)
    desk = pen(desk, [(x - 9.4 + slip, y - 9 + lean), (x - 1.4, y - 1.9), (x + 8.6 + slip, y + 9.6 - lean)], 1.75, .94)
    desk = pen(desk, [(x + 9, y - 10 - lean), (x + 1.9, y - .9), (x - 9.2 - slip, y + 8.6 + lean)], 1.7, .94)

save(ASSETS / "band-desk.webp", desk, 92)

# --- The back of the photograph ---------------------------------------------------------------------------------------
BACK, IN = (900, 612), 27
sheet = resized(read(ASSETS / "paper-delivery-slip.webp")[222:800, :845], *BACK)
grain = sheet / cv2.GaussianBlur(sheet, (0, 0), 12)
# A photograph's paper is paler than the Post's, and evenly lit.
sheet = (over(cv2.GaussianBlur(sheet, (0, 0), 60), (176, 218, 243), .72) * grain ** 1.25).clip(0, 255)
GLUE, STAIN = np.float32((.56, .74, .87)), np.float32((.5, .66, .8))
v, u = np.mgrid[:BACK[1], :BACK[0]].astype(np.float32)


def blots(seed):
    """Paper that drinks unevenly: large patches, and smaller and smaller ones over them."""
    patches = 0
    for size, strength in ((40, 1.), (17, .62), (7, .36), (3, .2)):
        coarse = np.random.default_rng(seed + size).normal(0, 1, (BACK[1] // size + 9, BACK[0] // size + 9)).astype(np.float32)
        patches = patches + strength * cv2.resize(cv2.GaussianBlur(coarse, (0, 0), 1), BACK, interpolation=cv2.INTER_CUBIC)
    return patches


drunk, dried = blots(3), blots(40)
from_edge = np.minimum(np.minimum(u, BACK[0] - 1 - u), np.minimum(v, BACK[1] - 1 - v)) - .5 * drunk
inside = np.clip(from_edge - IN + .5, 0, 1)
for x, y, across, down in ((IN, IN, 205, 128), (BACK[0] - IN, IN, 150, 150), (BACK[0] - IN, BACK[1] - IN, 190, 118), (IN, BACK[1] - IN, 172, 140)):
    left = 1 - np.abs(u - x) / across - np.abs(v - y) / down + .3 * drunk
    held = np.clip(left / .09, 0, 1) * (.72 + .24 * dried).clip(.3, 1) * inside
    # Darkest where it dried last.
    rim = np.exp(-((left - .05) / .05) ** 2) * (.5 + .5 * dried).clip(0, 1) * inside
    sheet = sheet * (1 - held[..., None] * (1 - GLUE)) * (1 - .55 * rim[..., None] * (1 - STAIN))
line = np.exp(-((from_edge - IN) / .9) ** 2) * (.4 + .75 * dried).clip(0, .9)
sheet = sheet * (1 - line[..., None] * (1 - STAIN)) * (1 - .2 * np.exp(-from_edge.clip(0) / 7))[..., None]
save(ASSETS / "band-photo-back.webp", sheet, 84)
