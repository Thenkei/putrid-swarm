"""What bursts in the grocery when a thrown record misses: the flour of the sacks, the glass of the door.

    python tools/records-burst.py [flour] [glass] [--sheet <dir>]

Needs Python with NumPy, Pillow and OpenCV. Writes, for `src/scenes/record-board.ts`:

- `src/assets/record-flour-cels.webp`: a puff of flour, painted cel by cel. Its billows are the two the painter made roll,
  thin and part in the smoke of the moped's explosion (`art/raw/blast_smoke.png`, tools/moped-blast.py), taken out of
  their column, brought to the colours of flour under the shop's lamp and laid round the blow. The grains that fly with
  them are those that lie under the painted sacks (`art/raw/search/record-flour.png`);
- `src/assets/record-flour-spill.webp`: what falls back on the tiles, the flour of the same table;
- `src/assets/record-glass-shards.webp`: pieces of the window's painting (`art/raw/search/record-window.png`), its sky and
  its reflections, with the bright and the bottle-green side of a cut edge;
- `src/assets/record-glass-crack.webp`: the star left in the panes. Each splinter takes the light its own way.

`--sheet` writes each of them on a dark ground, large, and ships nothing. Everything is drawn from fixed seeds.
"""
import importlib.util
import math
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SEARCH = ROOT / "art/raw/search"
OUT = ROOT / "src/assets"
# Everything is laid this many times larger than it ships.
FINE = 2


# ───────────────────────────── Tools of the trade ─────────────────────────────


def read(name):
    picture = cv2.imread(str(SEARCH / name))
    if picture is None:
        raise SystemExit(f"missing {SEARCH / name}")
    return cv2.cvtColor(picture, cv2.COLOR_BGR2RGB).astype(np.float32)


def light(a):
    return a @ np.float32([.299, .587, .114])


def step(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def over(under, top):
    """One layer on another. A layer of flour is (how lit, how thick) at each pixel."""
    a, b = top[..., 1], under[..., 1]
    thick = a + b * (1 - a)
    lit = np.divide(top[..., 0] * a + under[..., 0] * b * (1 - a), thick, out=np.zeros_like(a), where=thick > 1e-4)
    return np.dstack([lit, thick])


def ship(picture, width, height):
    """RGBA at its final size, from colours already multiplied by their opacity."""
    small = cv2.resize(picture, (width, height), interpolation=cv2.INTER_AREA)
    alpha = small[..., 3:]
    colour = np.divide(small[..., :3], alpha, out=np.zeros_like(small[..., :3]), where=alpha > 1e-3)
    return np.dstack([colour, alpha * 255]).round().clip(0, 255).astype(np.uint8)


# ───────────────────────────── The flour ─────────────────────────────

# A cel in units of the aisle (480 × 200, src/core/record-throw.ts), where the record strikes in it, and its pixels.
CEL_W, CEL_H, BLOW, UNIT = 116, 104, (62, 66), 2
COLUMNS = 4
# The instants painted, in seconds: record-board.ts shows each of them until the next.
INSTANTS = (.015, .05, .09, .14, .195, .26, .335, .42, .515, .615, .72, .83)
# From the shade of a billow to its crest, under the lamp.
FLOUR = [(0, (182, 143, 110)), (.3, (218, 186, 152)), (.62, (245, 226, 199)), (1, (255, 248, 230))]

# The two billows the painter follows from one frame of the smoke to the next: boxes in a frame of it, from the second.
CREST = [(151, 58, 346, 196), (182, 28, 369, 170), (168, 22, 366, 146), (155, 18, 362, 120), (171, 14, 358, 108), (200, 14, 354, 74), (228, 12, 334, 52)]
FLANK = [(33, 158, 306, 312), (44, 138, 252, 278), (43, 100, 273, 264), (42, 86, 282, 230), (60, 86, 273, 184), (68, 88, 262, 152), (100, 80, 178, 128)]
# How old a billow is when it takes the painter's next frame.
AGES = (0, .1, .21, .35, .5, .69, .83)
# From the back to the front: which billow, where it rolls to from the blow (units), how wide, how far it turns, whether
# it is mirrored, how much of the others' shade it is in, and how late it comes out.
CLOUD = [
    (CREST, 3, -36, 33, 14, False, .08, 0), (FLANK, -22, -28, 32, -16, True, .07, .01), (CREST, 22, -25, 28, 18, False, .08, .02),
    (FLANK, 33, -9, 22, 16, False, .08, .035), (CREST, -35, -13, 25, -20, True, .05, .02),
    (FLANK, -9, -22, 37, -8, False, .02, 0), (FLANK, 13, -14, 30, 12, True, .03, .01), (FLANK, -24, -1, 24, -18, False, .02, .03),
    (CREST, -12, 8, 21, -14, True, .03, .04), (FLANK, 1, -2, 30, 6, False, 0, 0), (CREST, 17, 4, 20, 14, False, .03, .04),
]


def smoke():
    """The painter's eight frames of smoke, off their ground, as (how lit, how thick)."""
    spec = importlib.util.spec_from_file_location("moped_blast", ROOT / "tools/moped-blast.py")
    blast = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(blast)
    frames = []
    for frame in blast.painted("smoke"):
        lit, thick = light(frame[..., :3]), frame[..., 3] / 255
        embers = (frame[..., 0] - frame[..., 2] > 58) & (thick > .05)
        if embers.any():
            around = cv2.dilate(embers.astype(np.uint8), np.ones((5, 5), np.uint8))
            lit = cv2.inpaint(lit.clip(0, 255).astype(np.uint8), around, 5, cv2.INPAINT_TELEA).astype(np.float32)
        low, high = np.percentile(lit[thick > .4], [3, 97])
        frames.append(np.dstack([(lit - low) / (high - low), thick]))
    return frames


def billow(frame, kind, age):
    """One of them out of its column, and its middle. Its edge is the painter's wherever it has one."""
    x0, y0, x1, y1 = kind[age]
    pad = round(.2 * (x1 - x0)) + 8
    left, top, right, bottom = max(0, x0 - pad), max(0, y0 - pad), min(frame.shape[1], x1 + pad), min(frame.shape[0], y1 + pad)
    part = frame[top:bottom, left:right].copy()
    y, x = np.mgrid[top:bottom, left:right].astype(np.float32)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    away = np.hypot((x - cx) / ((x1 - x0) * .53), (y - cy) / ((y1 - y0) * .54)) + .08 * (part[..., 0] - .5)
    # Inside the column it is cut short; once the smoke has parted it is whole, with nothing of its neighbours.
    part[..., 1] *= 1 - step(*((.78, 1.04) if age < 4 else (.94, 1.16)), away)
    if kind is CREST and age > 1:
        # The other one has come up in front of its foot by then.
        a, b, c, d = FLANK[age]
        part[..., 1] *= step(1.02, 1.3, np.hypot((x - (a + c) / 2) / ((c - a) / 2), (y - (b + d) / 2) / ((d - b) / 2)))
    if age > 3:
        # The painter's smoke thins into a veil. Flour thins into fewer and smaller clots, as white as before.
        full = np.percentile(part[..., 1][part[..., 1] > .1], 85)
        part = np.dstack([part[..., 0] + .16, step(.18, .92, part[..., 1] / full)])
    return part, (cx - left, cy - top)


def lay(canvas, part, middle, scale, turn, mirror, x, y, alpha, shade):
    a = math.radians(turn)
    turned = np.float32([[math.cos(a), -math.sin(a), (BLOW[0] + x) * UNIT * FINE], [math.sin(a), math.cos(a), (BLOW[1] + y) * UNIT * FINE], [0, 0, 1]])
    sized = np.float32([[-scale if mirror else scale, 0, 0], [0, scale, 0], [0, 0, 1]])
    place = (turned @ sized @ np.float32([[1, 0, -middle[0]], [0, 1, -middle[1]], [0, 0, 1]]))[:2]
    ink = np.dstack([part[..., 0] * part[..., 1], part[..., 1]])
    if scale < .6:
        ink = cv2.GaussianBlur(ink, (0, 0), .3 / scale)
    ink = cv2.warpAffine(ink, place, canvas.shape[1::-1], flags=cv2.INTER_LINEAR)
    thick = ink[..., 1].clip(0, 1)
    lit = np.divide(ink[..., 0], thick, out=np.zeros_like(thick), where=thick > 1e-3)
    return over(canvas, np.dstack([lit - shade, thick * alpha]))


def on_the_table(box):
    """How much flour covers each pixel of the table under the painted sacks: its wood has next to no blue, flour has."""
    left, top, right, bottom = box
    return np.clip((read("record-flour.png")[top:bottom, left:right, 2] - 94) / 93, 0, 1)


def grains():
    """The loose ones, one by one."""
    thick = on_the_table((30, 526, 700, 592))
    count, labels, stats, _ = cv2.connectedComponentsWithStats((thick > .35).astype(np.uint8))
    return [np.where(labels[y:y + h, x:x + w] == i, thick[y:y + h, x:x + w], 0)
            for i, (x, y, w, h, size) in enumerate(stats) if i and 5 <= size <= 46 and w < 14 and h < 11 and w < 2.2 * h]


def spray(canvas, t, loose, flights):
    """The grains thrown out ahead of the cloud. They slow down in the air, then drop."""
    height, width = canvas.shape[:2]
    for turn, speed, late, which, size in flights:
        age = t - late
        if age <= 0:
            continue
        x = math.cos(turn) * speed * age * (1 - .35 * age)
        y = math.sin(turn) * speed * age * (1 - .35 * age) + 230 * age * age
        alpha = min(1, age / .03) * (1 - step(.45, .85, age)) * (1 - step(24, 36, y))
        scale = size * FINE * UNIT / 3.4
        grain = cv2.resize(loose[which], None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC).clip(0, 1)
        h, w = grain.shape
        left, top = round((BLOW[0] + x) * UNIT * FINE - w / 2), round((BLOW[1] + y) * UNIT * FINE - h / 2)
        if alpha > .02 and left >= 0 and top >= 0 and left + w <= width and top + h <= height:
            under = canvas[top:top + h, left:left + w]
            canvas[top:top + h, left:left + w] = over(under, np.dstack([np.full_like(grain, .95), grain * alpha]))


def coloured(layer):
    lit = layer[..., 0].clip(0, 1)
    at = [k for k, _ in FLOUR]
    colour = np.dstack([np.interp(lit, at, [c[i] for _, c in FLOUR]) for i in range(3)]).astype(np.float32)
    return np.dstack([colour * layer[..., 1:], layer[..., 1]])


def flour():
    frames, loose, rng = smoke(), grains(), np.random.default_rng(5)
    flights = [(rng.uniform(-3, .2), rng.uniform(90, 270), rng.uniform(0, .03), int(rng.integers(len(loose))), rng.uniform(.9, 1.9)) for _ in range(90)]
    width, height = CEL_W * UNIT * FINE, CEL_H * UNIT * FINE
    y, x = np.mgrid[0:height, 0:width].astype(np.float32) / (UNIT * FINE)
    # The lamp hangs above, on the thrower's side.
    lamp = np.clip((BLOW[0] - x) * .003 + (BLOW[1] - y) * .0025, -.14, .14)
    cels = []
    for t in INSTANTS:
        canvas = np.zeros((height, width, 2), np.float32)
        spray(canvas, t, loose, flights)
        for kind, to_x, to_y, size, turn, mirror, shade, late in CLOUD:
            age = t - late
            if age <= 0:
                continue
            n = max(i for i, at in enumerate(AGES) if age >= at)
            part, middle = billow(frames[n + 1], kind, n)
            out = 1 - (1 - min(1, age / .42)) ** 3
            grown = (.2 + .8 * (1 - (1 - min(1, age / .36)) ** 2.4)) * (1 + .18 * max(0, age - .36))
            # The painter's own growth from frame to frame is kept: the size is that of the third.
            scale = size * grown * UNIT * FINE / (kind[2][2] - kind[2][0])
            canvas = lay(canvas, part, middle, scale, turn * (age / .4 - .6), mirror,
                         to_x * out * (1 + .35 * max(0, age - .42)), to_y * out, .96 * (1 - .7 * max(0, age - .5)), shade)
        canvas[..., 0] += lamp
        cels.append(ship(coloured(canvas), CEL_W * UNIT, CEL_H * UNIT))
    return np.vstack([np.hstack(cels[i:i + COLUMNS]) for i in range(0, len(cels), COLUMNS)])


def spill():
    """The long drift on the right of the table, seen as low as the tiles are."""
    box = (398, 526, 692, 566)
    thick = on_the_table(box)
    lit = .62 + .38 * np.clip((light(read("record-flour.png"))[box[1]:box[3], box[0]:box[2]] - 150) / 70, 0, 1)
    return ship(coloured(np.dstack([lit, thick])), 156, 24)


# ───────────────────────────── The glass ─────────────────────────────

SHARD, SHARD_UNIT, GLASS_FINE = 16, 3, 5
# The corners of each shard, in units from its middle, and where in the window it is taken.
SHARDS = [
    ([(-5.5, -3), (1, -6), (6, 1), (-1, 4)], (505, 148)), ([(-6, 2), (-1, -5), (5.5, -2), (2, 5)], (470, 95)),
    ([(-3, -6.5), (3, -2), (1, 6.5)], (548, 108)), ([(-6.5, -1), (5, -4), (3.5, 1.5), (-2, 3)], (330, 122)),
    ([(-2, -5), (4, -1), (-1, 5.5), (-4, 1)], (590, 84)), ([(-6, -2.5), (6, -1), (0, 3.5)], (372, 112)),
    ([(-4, -3.5), (3.5, -4.5), (4.5, 3), (-2, 4)], (262, 402)), ([(-2.5, -4), (3, 1), (-1.5, 4.5)], (440, 150)),
]
PALE, EDGE, GREEN, INK = np.float32([236, 246, 244]), np.float32([252, 255, 250]), np.float32([66, 104, 102]), np.float32([44, 58, 60])
# The aisle was painted at this many pixels a unit, and shows the window's street at its own size.
PAINTED = 1942 / 480


def stroke(mask, points, width):
    for a, b in zip(points, points[1:]):
        cv2.line(mask, tuple(np.int32(np.round(a)).tolist()), tuple(np.int32(np.round(b)).tolist()), 255, max(1, round(width)), cv2.LINE_AA)


def shard(window, corners, at):
    n, unit = SHARD * SHARD_UNIT * GLASS_FINE, SHARD_UNIT * GLASS_FINE
    points = np.float32(corners) * unit + n / 2
    inside = np.zeros((n, n), np.uint8)
    cv2.fillPoly(inside, [np.int32(points.round())], 255, cv2.LINE_AA)
    inside = inside.astype(np.float32) / 255
    scale = unit / PAINTED
    colour = cv2.warpAffine(window, np.float32([[scale, 0, n / 2 - at[0] * scale], [0, scale, n / 2 - at[1] * scale]]), (n, n), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    colour = colour + (PALE - colour) * .3
    alpha = inside * .82
    for a, b in zip(points, np.roll(points, -1, 0)):
        out = np.float32([b[1] - a[1], a[0] - b[0]]) / np.hypot(*(b - a))
        if out @ ((a + b) / 2 - n / 2) < 0:
            out = -out
        # The cut edge catches the light of the door on its upper side.
        facing = float(-out @ np.float32([.45, .9]))
        edge = np.zeros((n, n), np.uint8)
        stroke(edge, [a, b], (.5 if facing > 0 else .42) * unit)
        edge = edge.astype(np.float32) / 255 * np.clip(cv2.GaussianBlur(inside, (0, 0), 1) * 1.6, 0, 1) * (.55 + .45 * abs(facing))
        colour = colour + ((EDGE if facing > 0 else GREEN) - colour) * edge[..., None]
        alpha = np.maximum(alpha, edge)
    return ship(np.dstack([colour * alpha[..., None], alpha]), SHARD * SHARD_UNIT, SHARD * SHARD_UNIT)


CRACK, CRACK_UNIT = 84, 3


def crack(window):
    """Split from the blow outwards, a few of the splits joined, and the splinters between them a little askew."""
    rng = np.random.default_rng(11)
    unit = CRACK_UNIT * 3
    n = CRACK * unit
    middle = np.float32([n / 2, n / 2])
    splits = []
    for turn, reach in zip((-1.45, -.86, -.38, .12, .62, 1.12, 1.72, 2.35, 2.95, -2.55, -2), (30, 22, 35, 38, 24, 33, 28, 18, 24, 17, 25)):
        points, gone, turn = [middle], 0, turn + rng.uniform(-.1, .1)
        while gone < reach:
            gone = min(reach, gone + rng.uniform(4, 9))
            turn += rng.uniform(-.17, .17)
            points.append(middle + np.float32([math.cos(turn), math.sin(turn)]) * gone * unit)
        splits.append(points)
    lines = np.zeros((n, n), np.uint8)
    for points in splits:
        for i, (a, b) in enumerate(zip(points, points[1:])):
            stroke(lines, [a, b], (.76 - .34 * i / max(1, len(points) - 2)) * unit)

    def along(points, far):
        for a, b in zip(points, points[1:]):
            near, there = np.hypot(*(a - middle)) / unit, np.hypot(*(b - middle)) / unit
            if near <= far <= there:
                return a + (b - a) * (far - near) / (there - near)
        return None

    for far, share in ((4.6, 1), (10, .5), (18, .24)):
        for one, other in zip(splits, splits[1:] + splits[:1]):
            a, b = along(one, far * rng.uniform(.74, 1.3)), along(other, far * rng.uniform(.74, 1.3))
            if rng.random() < share and a is not None and b is not None:
                stroke(lines, [a, b], .38 * unit)
    line = lines.astype(np.float32) / 255
    # Splinters: what the splits have closed off. What shines on them is the reflection painted in the window's sky.
    count, labels = cv2.connectedComponents((lines < 60).astype(np.uint8), connectivity=4)
    # It lies across them, a little further along in each: that is what tells them apart.
    sky = light(cv2.GaussianBlur(window, (0, 0), 1.2))
    tint = np.zeros((n, n), np.float32)
    for i in range(1, count):
        if i != labels[2, 2]:
            left, top = int(rng.integers(424, 474)), int(rng.integers(66, 96))
            seen = cv2.resize(sky[top:top + 110, left:left + 110], (n, n), interpolation=cv2.INTER_CUBIC)
            tint = np.where(labels == i, .04 + .4 * step(150, 222, seen), tint)
    shade = np.roll(cv2.GaussianBlur(line, (0, 0), unit * .2), (round(unit * .55), round(unit * .4)), (0, 1)) * .8
    alpha = line + (1 - line) * np.maximum(tint, shade)
    colour = np.where((shade > tint)[..., None], INK, np.float32([240, 250, 250]))
    colour = colour + (EDGE - colour) * line[..., None]
    return ship(np.dstack([colour * alpha[..., None], alpha]).astype(np.float32), CRACK * CRACK_UNIT, CRACK * CRACK_UNIT)


def glass():
    window = read("record-window.png")
    return np.hstack([shard(window, *one) for one in SHARDS]), crack(window)


def main():
    args = sys.argv[1:]
    sheet = Path(args.pop(args.index("--sheet") + 1)) if "--sheet" in args else None
    names = [a for a in args if a != "--sheet"] or ["flour", "glass"]
    pictures = {}
    if "flour" in names:
        pictures |= {"record-flour-cels": flour(), "record-flour-spill": spill()}
    if "glass" in names:
        pictures |= dict(zip(("record-glass-shards", "record-glass-crack"), glass()))
    for name, picture in pictures.items():
        image = Image.fromarray(picture)
        if sheet:
            sheet.mkdir(parents=True, exist_ok=True)
            ground = Image.new("RGBA", image.size, (74, 48, 38, 255))
            ground.alpha_composite(image)
            ground.convert("RGB").resize((image.width * 2, image.height * 2), Image.LANCZOS).save(sheet / f"{name}.jpg", quality=92)
        else:
            path = OUT / f"{name}.webp"
            image.save(path, quality=84, method=6, alpha_quality=88)
            print(f"{path.relative_to(ROOT)}: {image.width}x{image.height}, {path.stat().st_size / 1024:.1f} kB")


if __name__ == "__main__":
    main()
