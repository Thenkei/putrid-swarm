"""The shed of the seventh dawn, with the morning in the garden behind it.

    python tools/shed-dawn.py [--sheet <dir>]

Needs Python with NumPy, Pillow and OpenCV with its contrib modules (`opencv-contrib-python`: the patch fill is
`cv2.xphoto`).

`art/raw/plate_finale_shed.png` was painted for a last scene that took place at night: a full moon over the garden, seen
past the open door. Every scene that shows it now is a morning, and the last one comes between two sunrises
(`plate_victory`, `plate_finale_dawn`). The night is only in that corner: the shed is lit by its bulb and by the mower's
own lamps, burning still at seven, and nothing of it is touched.

Nothing is drawn. The moon goes, the clouds beside it grown over its place, and every cloud, tree and board keeps its
drawing and is given another light: at each height the lilac, the rose and the gold of `plate_victory`, then the grey
mist of `plate_orchard`, the same garden painted at first light. What was darker than the sky stays darker than it, so
the edges of the leaves stay the painting's. Then the leaves, the bed and the pot get the day back, the orchard sinks a
little in the mist, and the sky is brightest low behind it, where the sun is about to come up.

It ships what it makes itself (`public/assets/plates/`, at the size the manifest already gives); the painting stays in
art/raw as its source, and as the reference other pictures were made from.

It also makes `src/assets/finale-dawn-neighbour.webp`, the corner of the neighbour's house beyond the fence, for the week
he was helped: he raises the lamp he kept on the back door all night. The house is that of his own painting
(`src/render/garden-window.webp`) in the same morning, its roof carried on past the top of it with its own tiles; what
grows in front of it, leaves, stakes and fence, stays in front. src/render/finale-dawn.ts lays it, at `HOUSE`.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PAINTING = "plate_finale_shed"
SHIPPED = (1280, 853)  # as every plate (tools/process-art.mjs)

night = cv2.cvtColor(cv2.imread(str(ROOT / f"art/raw/{PAINTING}.png")), cv2.COLOR_BGR2RGB).astype(np.float32)
HEIGHT, WIDTH = night.shape[:2]
YY, XX = np.mgrid[0:HEIGHT, 0:WIDTH].astype(np.float32)


# ───────────────────────────── Tools of the trade ─────────────────────────────


def blur(image, sigma):
    return cv2.GaussianBlur(image, (0, 0), sigma)


def step(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def light(image):
    return image @ np.float32([.299, .587, .114])


def area(outline, feather):
    mask = np.zeros((HEIGHT, WIDTH), np.uint8)
    cv2.fillPoly(mask, [np.int32(outline)], 255)
    return blur(mask.astype(np.float32) / 255, feather)


def blend(under, over, share):
    return under + (over - under) * share[..., None]


def blueness(image, low, high):
    """How much of a pixel is lit by the night: the share of blue its warm colours do not have, at any lightness."""
    return step(low, high, (image[..., 2] - image[..., 0]) / np.maximum(image[..., 2], 1))


def grow(image, hole, source, box):
    """The sky of `source` grown over `hole`, inside `box` (x, y, w, h): nothing else of the box can be copied."""
    x, y, w, h = box
    out = cv2.cvtColor(image.round().astype(np.uint8), cv2.COLOR_RGB2BGR)
    part = out[y:y + h, x:x + w]
    todo = hole[y:y + h, x:x + w]
    known = source[y:y + h, x:x + w] & ~todo
    lab = cv2.cvtColor(part, cv2.COLOR_BGR2Lab)
    lab[~known] = 0
    filled = np.zeros_like(lab)
    cv2.setRNGSeed(1)
    cv2.xphoto.inpaint(lab, known.astype(np.uint8) * 255, filled, cv2.xphoto.INPAINT_SHIFTMAP)
    # A pixel copied from outside the source comes out black: it is closed from what now stands around it.
    lost = todo & (cv2.dilate((filled.max(2) == 0).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
    part[todo & ~lost] = cv2.cvtColor(filled, cv2.COLOR_Lab2BGR)[todo & ~lost]
    if lost.any():
        part[:] = cv2.inpaint(part, lost.astype(np.uint8) * 255, 3, cv2.INPAINT_TELEA)
    return cv2.cvtColor(out, cv2.COLOR_BGR2RGB).astype(np.float32)


# ───────────────────────────── The places ─────────────────────────────

# The garden and its sky, as far as the roof and the door; a few pixels into them, for the blue on their edge.
ROOF = [(720, 0), (560, 50), (470, 74), (380, 108), (300, 138), (286, 142)]
DOOR = [(242, 120), (234, 250), (226, 420), (217, 560), (207, 760), (198, 905), (150, 905), (110, 915), (0, 930)]
GARDEN = area([(0, 0), *ROOF, *DOOR], 1.5)
ORCHARD = area([(0, 290), (60, 278), (150, 300), (236, 322), (224, 560), (0, 580)], 14)
BED = area([(0, 560), (218, 540), (206, 700), (200, 900), (0, 930)], 12)
CABBAGES = area([(0, 590), (216, 590), (206, 690), (0, 690)], 6)
GRASS = area([(0, 900), (130, 890), (210, 900), (420, 930), (760, 960), (1300, 960), (1536, 900), (1536, 1024), (0, 1024)], 22)
MOON = (177, 163)
SUN = (92, 318)  # below the tops of the orchard: its glow only

# By height, in the painting's rows: the open sky or the mist, the clouds or the trees in it, and the darkest of the drawing.
ROWS = [0, 70, 150, 230, 300, 370, 440, 520, 640, 1024]
OPEN = [(200, 184, 192), (224, 190, 184), (244, 196, 164), (253, 208, 146), (253, 212, 140), (226, 184, 150), (192, 166, 150), (174, 156, 146), (168, 152, 140), (168, 152, 136)]
VEILED = [(152, 132, 156), (178, 142, 154), (208, 148, 142), (230, 160, 126), (218, 158, 124), (168, 136, 128), (140, 122, 120), (124, 112, 110), (120, 108, 104), (118, 106, 98)]
DARK = [(58, 46, 54), (60, 46, 50), (70, 50, 50), (78, 56, 54), (74, 56, 54), (62, 50, 50), (52, 43, 43), (40, 33, 32), (36, 29, 25), (36, 29, 25)]


# The neighbour's house: how much smaller than in its painting, and where the top left of that painting falls in this one.
SCALE, CORNER = .4, (-66, 346)
BORDER, ROOM = 9, 270  # the black border along the top of it, and the rows its roof goes on for above it
# Cut out of the picture in pixels of the garden: whole pixels of the shipped plate too, which is 1.2 times smaller.
HOUSE = (0, 216, 240, 342)
LAMP = (333, 132)


def by_height(colours):
    return np.stack([np.interp(YY, ROWS, channel) for channel in np.float32(colours).T], -1).astype(np.float32)


# ───────────────────────────── The morning ─────────────────────────────


def without_moon():
    """The painting's night with the clouds closed over the moon and over the ring of light around it."""
    ring = np.hypot(XX - MOON[0], YY - MOON[1])
    sky = (blueness(night, .06, .26) > .9) & (light(night) > 62) & (YY < 300) & (XX < 240)
    grown = grow(night, ring < 40, sky, (56, 40, 184, 220))
    return blend(night, grown, 1 - step(35, 40, ring))


def morning(picture):
    """The blue of the night, pixel by pixel, in the colours of the hour."""
    tone, lit = light(picture), blueness(picture, .06, .26)
    # The halo is evened out first: in the sky a cloud is what is darker than the sky around it, not than the moon.
    sky = ((lit > .9) & (tone > 66) & (YY < 330)).astype(np.float32)
    around = blur(sky, 24)
    level = np.where(around > .02, blur(tone * sky, 24) / np.maximum(around, 1e-3), 95)
    low = step(290, 350, YY)
    middle, reach = level * (1 - low) + 68 * low, 22 + 20 * low
    colour = blend(by_height(VEILED), by_height(OPEN), step(-1, 1, (tone - middle) / reach))
    # Trunks and branches are darker than the mist by less than the leaves are than the sky.
    drawn = np.maximum(middle - reach, 8) * (1 - low) + 64 * low
    colour = blend(by_height(DARK), colour, np.clip(tone / drawn, 0, 1) ** 1.3)
    # In the orchard the grey between a leaf and the mist goes with the mist, or every leaf would be ringed with it.
    # Among the cabbages only the mist is blue enough: they keep their green.
    lit = np.maximum(lit, blueness(picture, -.4, .15) * ORCHARD)
    return blend(picture, colour, lit * (1 - CABBAGES) + blueness(picture, .24, .4) * CABBAGES)


def dawn():
    picture = without_moon()
    warm = step(4, 46, picture[..., 0] - picture[..., 2])
    out = morning(picture)
    # Their own colours, with the day on them.
    out = out * (1 + .95 * ORCHARD * warm + .34 * BED * (1 - ORCHARD))[..., None]
    out = out * (1 + (np.float32([1.07, 1.01, .88]) - 1) * np.maximum(ORCHARD, BED)[..., None])
    # The orchard stands back in the mist, its trunks more than its leaves.
    out = blend(out, by_height(VEILED) * 1.06, ORCHARD * (.16 - .06 * warm))
    glow = .34 * np.exp(-(((XX - SUN[0]) / 150) ** 2 + ((YY - SUN[1]) / 92) ** 2)) * (1 - .6 * warm)
    out = 255 - (255 - out) * (1 - glow[..., None] * np.float32([1, .8, .5]))
    out = blend(night, out, GARDEN)
    # The mist on the grass along the bottom was grey under the moon.
    tone = light(out)
    grey = (1 - step(-6, 26, out[..., 0] - out[..., 2])) * step(40, 90, tone) * GRASS
    return np.clip(blend(out, tone[..., None] * np.float32([1.14, 1.01, .9]) + np.float32([12, 7, 4]), grey), 0, 255)


# ───────────────────────────── The neighbour's house ─────────────────────────────


def house_corner():
    """His house out of its painting, on a sheet with room above it, and what of the sheet it covers."""
    painted = cv2.cvtColor(cv2.imread(str(ROOT / "src/render/garden-window.webp")), cv2.COLOR_BGR2RGB)[BORDER:504].astype(np.float32)
    h, w = painted.shape[0] + ROOM, painted.shape[1]
    sheet = np.zeros((h, w, 3), np.float32)
    sheet[ROOM:] = painted
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    eave = lambda x: 9 + (x - 318) * .2705  # the ends of the tiles, over the gutter

    def cut(*outline):
        mask = np.zeros((h, w), np.uint8)
        cv2.fillPoly(mask, [np.int32([(round(x), round(y - BORDER + ROOM)) for x, y in outline])], 255)
        return blur(mask.astype(np.float32) / 255, .7)

    def moved(image, dx, dy):
        return cv2.warpAffine(image, np.float32([[1, 0, dx], [0, 1, dy]]), (w, h))

    # Along the slope of the roof the sky shows between the tiles: only what is not blue there is roof.
    slope = blur(((xx > 540) & (yy - ROOM + BORDER < eave(xx) + 1)).astype(np.float32), 1)
    solid = 1 - slope * blueness(sheet, -.05, .12)
    out, covered = np.zeros_like(sheet), np.zeros((h, w), np.float32)

    def lay(image, mask):
        nonlocal out, covered
        out, covered = blend(out, image, mask), np.maximum(covered, mask)

    # One course of tiles, repeated along the eave, then row over row up the slope.
    tiles = solid * cut((420, eave(420) - 26), (654, eave(654) - 26), (668, 80), (690, 102), (690, 110), (560, eave(560) + 2), (420, eave(420) + 2))
    course, extent = np.zeros_like(sheet), np.zeros((h, w), np.float32)
    for n in range(4, -1, -1):
        step_left = (-128 * n, -128 * n * .2705)
        mask = moved(tiles, *step_left)
        course, extent = blend(course, moved(sheet, *step_left), mask), np.maximum(extent, mask)
    for n in range(15, -1, -1):
        up = (-27.3 * n, -21.6 * n)
        lay(moved(course, *up), moved(extent, *up))
    gutter = cut((330, eave(330) - 3), (560, eave(560) - 3), (560, eave(560) + 40), (330, eave(330) + 40))
    for n in (2, 1):
        step_left = (-200 * n, -200 * n * .2705)
        lay(moved(sheet, *step_left), moved(gutter, *step_left))
    lay(sheet, solid * cut((0, BORDER), (546, BORDER), (560, 16), (600, 30), (640, 58), (664, 80), (690, 104), (691, 124), (664, 129), (660, 150), (656, 260), (655, 504), (0, 504)))
    window = cut((274, 108), (500, 152), (502, 362), (272, 362))
    return out, covered, blur(window, 3)


def neighbour(garden):
    """The layer over `garden`: his house behind what stands in front of it, as colours and their share."""
    sheet, covered, window = house_corner()
    place = np.float32([[SCALE, 0, CORNER[0]], [0, SCALE, CORNER[1] - ROOM * SCALE]])
    down = lambda image: cv2.warpAffine(blur(image, .7), place, (WIDTH, HEIGHT), flags=cv2.INTER_LINEAR)
    share = down(covered)
    house = down(sheet * covered[..., None]) / np.maximum(share, .05)[..., None]
    window = down(window)
    # The wall was lit by his lamp in the dark. It has the sky's light now, and what was blue with night is grey.
    wall = blend(house * np.float32([1.46, 1.34, 1.2]) + np.float32([10, 7, 7]), light(house)[..., None] * np.float32([1.56, 1.36, 1.22]) + np.float32([9, 6, 5]), blueness(house, 0, .3))
    # The kitchen keeps its own, a little paler for the day outside.
    lamp = np.exp(-(((XX - CORNER[0] - SCALE * LAMP[0]) ** 2 + (YY - CORNER[1] - SCALE * (LAMP[1] - BORDER)) ** 2) / 450))
    kitchen = 255 - (255 - house * np.float32([1.2, 1.16, 1.1])) * (1 - lamp[..., None] * np.float32([.55, .42, .2]))
    house = blend(wall, kitchen, window)
    house = blend(house, by_height(VEILED) * 1.12, (.14 + .22 * step(430, 545, YY)) * (1 - .55 * window))
    # In front of it: the leaves that hang from the branch, then the stakes, the fence and what climbs it.
    leaves = area([(0, 0), (240, 0), (240, 216), (192, 262), (147, 268), (144, 311), (96, 313), (91, 293), (38, 293), (0, 282)], 1)
    fence = step(476, 482, YY)
    sky = blueness(night, .06, .26)
    behind = sky * leaves + (1 - leaves) * (1 - fence + fence * blueness(night, -.1, .14))
    # The edge of a leaf had some of the bright sky in it: that is taken back, or it would be ringed with it.
    bare = ((sky > .95) & (GARDEN > .95)).astype(np.float32)
    around = blur(garden * bare[..., None], 5) / np.maximum(blur(bare, 5), 1e-3)[..., None]
    rim = np.clip(2 * behind * (1 - behind), 0, 1) * np.maximum(leaves, fence)
    house = np.clip(house + (garden - around) * rim[..., None], 0, 255)
    return house, behind * share * GARDEN * (1 - step(532, 552, YY))


if __name__ == "__main__":
    garden = dawn()
    picture = Image.fromarray(garden.round().astype(np.uint8))
    house, share = neighbour(garden)
    if "--sheet" in sys.argv:
        folder = Path(sys.argv[sys.argv.index("--sheet") + 1])
        folder.mkdir(parents=True, exist_ok=True)
        picture.save(folder / "shed-dawn.png")
        Image.fromarray(blend(garden, house, share).round().astype(np.uint8)).save(folder / "shed-dawn-neighbour.png")
    out = ROOT / f"public/assets/plates/{PAINTING}.webp"
    picture.resize(SHIPPED, Image.LANCZOS).save(out, quality=84, method=6)
    print(f"{PAINTING} {SHIPPED[0]}x{SHIPPED[1]}, {out.stat().st_size / 1024:.0f} KB")
    x, y, w, h = HOUSE
    layer = np.dstack([house, share * 255])[y:y + h, x:x + w].round().astype(np.uint8)
    out = ROOT / "src/assets/finale-dawn-neighbour.webp"
    Image.fromarray(layer).save(out, quality=88, method=6)
    print(f"finale-dawn-neighbour {w}x{h}, {out.stat().st_size / 1024:.0f} KB, at {x / 1.2:g},{y / 1.2:g} {w / 1.2:g}x{h / 1.2:g} on the plate")
