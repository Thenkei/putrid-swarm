"""The two paintings of the grocery's records, by day.

    python tools/records-day.py [aisle] [crate] [--sheet <dir>]

Needs Python with NumPy, Pillow and OpenCV.

The crate of records (`art/raw/plate_records.png`, beside the search) and the aisle they are thrown in
(`art/raw/search/record-aisle.png`) were painted at night: a blue street behind the panes of the door, a lamp lit on it,
its blue on the tiles. The grocery is only ever searched by day, and the window the record breaks
(`art/raw/search/record-window.png`, the same hand) shows that street in the sun. Nothing is drawn here:

- behind the panes stands the street of that window, its tree, its houses and its sky, as far off as the door is;
- what the night adds to a surface is told from the surface's own colour (`light_of_the_night`) and the day is put in its
  place, brush stroke for brush stroke: the shine on the tiles, the door and its frame, the wall, the wire of the baskets;
- the edge of each pane keeps the thin line of light it was painted with, and a little of the day comes over the bars.

The lamp and the shelves it warms are left alone, and so is the sleeve in the crate: it is the picture of a night.

It ships `src/assets/search/record-aisle.webp` and `public/assets/plates/plate_records.webp` itself, at the sizes
tools/search-props.py and tools/process-art.mjs would. `--sheet` writes before and after side by side, and ships nothing.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
AISLE = (ROOT / "src/assets/search/record-aisle.webp", (1200, 500), 84)
CRATE = (ROOT / "public/assets/plates/plate_records.webp", (640, 960), 80)

# The night on what is indoors: no red at all, measured on both sides of the shine on the tiles. And the day that takes its place.
NIGHT, DAY = np.float32([0, .45, 1]), np.float32([1, .94, .8])


# ───────────────────────────── Tools of the trade ─────────────────────────────


def read(path):
    picture = cv2.imread(str(RAW / path))
    if picture is None:
        raise SystemExit(f"missing {RAW / path}")
    return cv2.cvtColor(picture, cv2.COLOR_BGR2RGB).astype(np.float32)


def blur(a, sigma):
    return cv2.GaussianBlur(a, (0, 0), sigma)


def step(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def light(a):
    return a @ np.float32([.299, .587, .114])


def mix(a, b, t):
    return a + (b - a) * (t[..., None] if t.ndim == 2 else t)


def area(shape, *outlines, feather=1.2):
    mask = np.zeros(shape[:2], np.uint8)
    for outline in outlines:
        cv2.fillPoly(mask, [np.int32(outline)], 255)
    return blur(mask.astype(np.float32) / 255, feather)


def panes(shape, boxes, feather):
    """Boxes (left, top, right, bottom) in halves of a pixel, their edges `feather` wide."""
    mask = np.zeros((shape[0] * 2, shape[1] * 2), np.uint8)
    for left, top, right, bottom in boxes:
        mask[round(top * 2):round(bottom * 2), round(left * 2):round(right * 2)] = 255
    return blur(cv2.resize(mask, shape[1::-1], interpolation=cv2.INTER_AREA).astype(np.float32) / 255, feather)


def light_of_the_night(picture, own):
    """How much of it falls on each pixel. `own`: how much blue the surface has for its red once the night is off it."""
    return np.maximum(picture[..., 2] - own * picture[..., 0], 0)


def by_day(picture, own, lit, shine):
    """The surface without the night, `lit` times lighter, and as much of the day on it, `shine` times as strong."""
    night = light_of_the_night(picture, own)[..., None]
    return np.maximum(picture - night * NIGHT, 0) * np.float32(lit) + night * DAY * shine


def rims(picture, boxes, reach):
    """The thin bright lines along the panes, where the light catches the edge of the wood."""
    level = light(picture)
    along = panes(picture.shape, boxes, .4) * (1 - panes(picture.shape, [(l + reach, t + reach, r - reach, b - reach) for l, t, r, b in boxes], .4))
    return step(12, 60, level - blur(level, 5)) * along


# ───────────────────────────── The street ─────────────────────────────

SLANT = .95  # of the reflection in the window's glass: pixels to the right for each one up


def street_behind(shape, window, size, at, rail, higher):
    """The street of the window, `size` times its size and its top left corner `at`. The panes above the `rail` of the
    door show more sky than the window does: they have the same street moved `higher` along the slant of the reflection,
    which goes on across them, and what does not meet is behind the rail."""
    height, width = shape
    street = np.zeros((height, width, 3), np.float32)
    for top, bottom, up in ((0, rail, higher), (rail, height, 0)):
        place = np.float32([[size, 0, at[0] + SLANT * up], [0, size, at[1] - up]])
        street[top:bottom] = cv2.warpAffine(window, place, (width, height), flags=cv2.INTER_CUBIC if size == 1 else cv2.INTER_LINEAR)[top:bottom]
    return street


# ───────────────────────────── The aisle ─────────────────────────────

# In pixels of the painting. The door's three columns of panes, and the four of the light over it.
OVER_DOOR = [(1628, 12, 1699, 91.5), (1708, 12, 1768, 91.5), (1777, 12, 1837, 91.5), (1845, 12, 1903.5, 91.5)]
DOOR = [(left, top, right, bottom) for top, bottom in ((132.5, 249.5), (259, 359), (367.5, 493.5)) for left, right in ((1628, 1699), (1708.5, 1767.5), (1778, 1902))]
HANDLE = [(1887, 407), (1890, 404), (1904, 405), (1904, 419), (1891, 419), (1887, 415)]


def aisle():
    painting, window = read("search/record-aisle.png"), read("search/record-window.png")
    height, width = shape = painting.shape[:2]
    x = np.arange(width, dtype=np.float32)[None].repeat(height, 0)

    # Tiles, then the door in its frame, then the shelves next to it: the nearer to the door, the more of the day they have.
    day = mix(painting, by_day(painting, .43, (1.3, 1.28, 1.22), .74), area(shape, [(0, 664), (width, 664), (width, height), (0, height)]) * step(1300, 1640, x))
    day = mix(day, by_day(painting, 1.02, (1.22, 1.24, 1.2), .72), area(shape, [(1581, 0), (width, 0), (width, 666), (1581, 666)]))
    day = mix(day, by_day(painting, .66, (1.16, 1.15, 1.12), .8), area(shape, [(620, 0), (1581, 0), (1581, 664), (620, 664)]) * step(760, 1500, x))

    street = street_behind(shape, window, 1, (1248, -4), 112, 40)
    glass = panes(shape, OVER_DOOR + DOOR, .6) * (1 - area(shape, HANDLE, feather=.7))
    day = day + blur(street * glass[..., None], 7) * .16 * (1 - glass[..., None]) * area(shape, [(1581, 0), (width, 0), (width, 520), (1581, 520)], feather=4)[..., None]
    day = mix(day, street, glass)
    return painting, mix(day, np.full_like(day, 255) * np.float32([1, .97, .86]), rims(painting, OVER_DOOR + DOOR, 3.5) * .55 * glass)


# ───────────────────────────── The crate ─────────────────────────────


# In pixels of the painting, whose door is out of focus. What stands behind the crate, down to the edge of its sleeves.
BEHIND = [(400, 0), (1024, 0), (1024, 930), (838, 778), (832, 741), (822, 740), (820, 723), (806, 711), (796, 711), (778, 660), (775, 635), (765, 605),
          (760, 560), (752, 535), (742, 521), (729, 519), (727, 499), (712, 489), (684, 489), (641, 424), (637, 388), (628, 384), (622, 367), (610, 367),
          (607, 345), (583, 331), (540, 331), (525, 326), (470, 310), (400, 301)]
DOORWAY = [(637, 0), (1003, 0), (1003, 688), (637, 688)]
WALL = [(1003, 0), (1024, 0), (1024, 690), (1003, 690)]
BASKETS = [(806, 440), (814, 398), (830, 392), (926, 392), (948, 440), (1004, 456), (1003, 700), (985, 704), (880, 710), (806, 690), (822, 560)]
CRATE_EDGE = [(836, 776), (1024, 928), (1024, 962), (846, 814)]
SHADE = [(500, 0), (630, 0), (636, 38), (655, 46), (668, 58), (680, 72), (690, 87), (698, 100), (702, 109), (701, 115), (694, 120), (680, 125), (640, 131), (500, 131)]
LATCH = [(937, 324), (980, 321), (980, 336), (939, 335)]
# What the lamp lights in front of them, and the shoulder of its shade, which the door lit from outside.
JUG = [(520, 244), (628, 240), (636, 262), (646, 264), (653, 278), (651, 292), (643, 314), (638, 322), (638, 364), (520, 364)]
GOOSE = [(400, 254), (455, 262), (468, 236), (478, 196), (492, 172), (512, 166), (530, 171), (548, 184), (542, 193), (516, 197), (509, 214), (509, 238), (538, 240),
         (538, 334), (400, 334)]
SHOULDER = [(608, 0), (630, 0), (636, 38), (655, 46), (668, 58), (680, 72), (690, 87), (698, 100), (698, 106), (684, 96), (668, 80), (648, 64), (622, 48), (606, 40)]
CRATE_DOOR = [(684, 0, 717, 19.5), (684, 36, 717, 196), (684, 203, 717, 371), (746, 0, 816, 13), (822, 0, 879, 13), (886, 0, 947, 11.5),
              (766.5, 67.5, 819, 195.5), (827, 66, 945, 197), (766.5, 203, 819, 364.5), (827, 203, 945, 367)]
FURTHER, BLURRED = .8, 1.7


def crate():
    painting, window = read("plate_records.png"), read("search/record-window.png")
    height, width = shape = painting.shape[:2]
    x = np.arange(width, dtype=np.float32)[None].repeat(height, 0)
    behind, before = area(shape, BEHIND, feather=.8), area(shape, SHADE, JUG, GOOSE, feather=.8)
    floor = [(700, 688), (width, 688), (width, 940), (700, 940)]

    day = mix(painting, by_day(painting, .56, (1.1, 1.1, 1.08), .7), behind * step(400, 600, x) * (1 - before))
    day = mix(day, by_day(painting, 1.02, (1.42, 1.54, 1.38), .8), behind * area(shape, DOORWAY, feather=1.6) * (1 - before))
    day = mix(day, by_day(painting, .4, (1.3, 1.26, 1.2), .6), area(shape, LATCH, feather=1.2))
    day = mix(day, by_day(painting, .86, (1.4, 1.36, 1.26), 1), behind * area(shape, BASKETS, feather=3))
    day = mix(day, by_day(painting, .66, (1.62, 1.6, 1.5), .8), behind * area(shape, WALL, feather=2))
    day = mix(day, by_day(painting, .5, (1.4, 1.36, 1.28), .9), behind * area(shape, floor, feather=3))
    day = mix(day, by_day(painting, .42, (1.06, 1.04, 1), .7), area(shape, CRATE_EDGE, feather=1))
    day = mix(day, by_day(painting, .8, (1.05, 1.05, 1), .7), area(shape, SHOULDER, feather=.8))

    street = blur(street_behind(shape, blur(window, .6), FURTHER, (422.4, -28), 26, 24), BLURRED)
    glass = panes(shape, CRATE_DOOR, 1.6) * (1 - area(shape, SHADE, LATCH, feather=.8))
    day = day + blur(street * glass[..., None], 11) * .2 * ((1 - glass) * (1 - before) * behind)[..., None]
    return painting, mix(day, street, glass)


def main():
    args = sys.argv[1:]
    sheet = Path(args.pop(args.index("--sheet") + 1)) if "--sheet" in args else None
    names = [a for a in args if a != "--sheet"] or ["aisle", "crate"]
    for name in names:
        make, (path, size, quality) = {"aisle": (aisle, AISLE), "crate": (crate, CRATE)}[name]
        before, after = make()
        if sheet:
            sheet.mkdir(parents=True, exist_ok=True)
            Image.fromarray(np.hstack([before, after]).round().clip(0, 255).astype(np.uint8)).save(sheet / f"{name}.png")
        else:
            ImageOps.fit(Image.fromarray(after.round().clip(0, 255).astype(np.uint8)), size, Image.LANCZOS).save(path, quality=quality, method=6)
            print(f"{path.relative_to(ROOT)}: {size[0]}x{size[1]}, {path.stat().st_size // 1024} kB")


if __name__ == "__main__":
    main()
