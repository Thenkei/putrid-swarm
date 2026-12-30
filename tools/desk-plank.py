"""The board nailed across the window of Hugo's desk once the house has been hit (drawWatchRoom, in src/render/refuge.ts).

It was drawn in flat strokes, over painted boards. It is now made of two of those boards, taken from the original of the
plate (art/concepts/12-surveillance-room.png): the highest one, which nothing hides, and for its other end the end of the
one below, turned half round. The ivy hangs in front of it, and it throws its shadow on the wood only: behind the panes
there is nothing but the night.

It is laid where the desk's plate shows it, and taken down by the same filter: the two views of Hugo at his desk, with
both his arms and with one, are the same picture there.

python tools/desk-plank.py    # src/render/desk-plank.webp; CROP is where it lies, in pixels of the plate
"""
import cv2
import numpy as np
from PIL import Image

from retouch import ROOT, area, ink, over, quad, read, save, shifted

CROP = (176, 96, 452, 330)
LONG, WIDE, JOIN = 326, 41, 70
# Corners of the two boards in the painting: over the grain from the left, then the end, then back.
HIGHEST = [(281, 111), (538.6, 20), (538.6, 58), (281, 159)]
BELOW = [(441, 135.4), (542, 97), (542, 145.6), (441, 184)]
# From behind the ivy to the upright beside the lamp. The first corner is the high one on the left.
NAILED = [(256, 128), (521, 293), (499, 329), (234, 164)]

painting = read(ROOT / "art/concepts/12-surveillance-room.png")
high, wide = painting.shape[:2]


def straight(corners, long):
    return quad(painting, corners, [(0, 0), (long, 0), (long, WIDE), (0, WIDE)], (long, WIDE))


# The lamp lights the lower edge of every board: here the edge that faces it is the high one.
board = straight(HIGHEST, LONG)[::-1]
end = straight(BELOW, 108)[::-1, ::-1]
seam = np.clip((JOIN + 9 - np.arange(LONG)) / 18, 0, 1)[None, :, None]
board[:, :108] = over(board[:, :108], end * (board[:, JOIN:108].mean((0, 1)) / end[:, JOIN - 20:].mean((0, 1))), seam[:, :108])

place = cv2.getPerspectiveTransform(np.float32([(0, 0), (LONG, 0), (LONG, WIDE), (0, WIDE)]), np.float32(NAILED))
paint = cv2.warpPerspective(board, place, (wide, high), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
cover = area((high, wide), NAILED, .5)

# The nearer the lamp, the lighter and the warmer; and paler than the others: it is the last one nailed.
v, u = np.mgrid[:high, :wide].astype(np.float32)
near = np.clip((u - NAILED[0][0]) / (NAILED[1][0] - NAILED[0][0]), 0, 1)[..., None]
paint = paint * (np.float32((1.04, 1.16, 1.2)) + np.float32((.1, .42, .62)) * near)
for a, b in zip(NAILED, [*NAILED[1:], NAILED[0]]):
    paint = ink(paint, [a, b], 3.4, soft=.5)

hue = cv2.cvtColor(painting.astype(np.uint8), cv2.COLOR_BGR2HSV)
night = (painting[..., 0] > painting[..., 2] + 4).astype(np.float32)
night = cv2.GaussianBlur(cv2.morphologyEx(night, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), (0, 0), .7)[..., None]
leaves = ((hue[..., 0] > 15) & (hue[..., 0] < 40) & (hue[..., 1] > 95) & (hue[..., 2] > 62)).astype(np.uint8)
leaves[:, 292:] = 0
leaves = cv2.morphologyEx(leaves, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
ivy = cv2.GaussianBlur(cv2.dilate(leaves, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))).astype(np.float32), (0, 0), .6)[..., None]

# The pane is broken behind it, on the side the figure outside leaves free. The cracks are on the glass, and nowhere else.
CRACKS = [[(440, 267), (438, 279), (436, 291), (441, 309)], [(440, 267), (447, 281), (453, 291), (465, 296)], [(436, 290), (445, 292), (452, 290)],
          [(440, 267), (443, 226), (447, 206), (445, 194), (450, 178)], [(440, 267), (454, 212), (465, 193)]]
broken = np.zeros((high, wide, 1), np.float32)
for crack in CRACKS:
    broken = np.maximum(broken, ink(np.zeros((high, wide, 1), np.float32), crack, 1.1, (1,), .8, .4))
broken = broken * night

shade = shifted(cover, -4, 8, 1.6) * .6 * (1 - night)
under = np.maximum(shade, broken)
alpha = (cover + under * (1 - cover)) * (1 - ivy)
picture = (paint * cover + np.float32((236, 214, 186)) * broken * (1 - cover)) / np.maximum(cover + under * (1 - cover), 1e-3)

left, top, right, bottom = CROP
size = 1280, round(high * 1280 / wide)
small = np.dstack([np.asarray(Image.fromarray(layer.astype(np.float32)).resize(size, Image.LANCZOS))
                   for layer in (*np.moveaxis(picture * alpha, -1, 0), alpha[..., 0])])[top:bottom, left:right]
alpha = small[..., 3:].clip(0, 1)
save(ROOT / "src/render/desk-plank.webp", small[..., :3] / np.maximum(alpha, 1e-3), 90, alpha)
