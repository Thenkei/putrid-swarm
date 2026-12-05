"""Bake the finale's rider playing on his mower: a cycle painted key by key, locked to the beat of the song.

    python tools/finale-strum.py plate-ref       # the rider sprite on magenta, for the empty mower to be painted from
    python tools/finale-strum.py guide           # the rider alone, eight times, for the keys to be painted over
    python tools/finale-strum.py [--sheet DIR]   # the bake

The song is played on one still painting (`finale_mower_rider`, and `finale_mower_rider_one_arm` once the left arm
is gone). Its rider is now taken off the machine and played as a cycle over it:

`plate-ref` lays the rider sprite on a magenta square (art/raw/finale_strum_plate_ref.png); `finale_mower_bare`
is its retouch with the man taken off, the seat, the steering wheel and the footplate painted where he hid them.
`guide` registers that retouch on the sprite, finds the rider as what changed, and lays him alone, eight times,
on a 4x2 magenta sheet (art/raw/finale_strum_guide.png, and art/raw/finale_strum_guide_one_arm.png from the
one-armed painting). `finale_strum` and `finale_strum_one_arm` repaint those sheets into eight keys of two beats
of playing; the one-armed sheet is a retouch of the two-armed keys, so both play the same movement.

The bake keys the sheets, sizes and places each key on the rider of the sprite by its planted boots and legs,
brings it to the sprite's palette, draws the cel between two keys by optical flow with the functions of
tools/gait-inbetween.py (the nearer key, leaning, where the flow does not hold), and writes one atlas,
art/raw/finale_strum.png: the empty mower (the sprite outside the rider, the retouch only where he was), then
the two rows of cels, each cel laid over the mower at the place given in src/render/finale-strum.json.
`node tools/process-art.mjs --only finale_strum` ships it. `--sheet DIR` saves a contact sheet of the cycle.
"""
import importlib.util
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("gait_inbetween", ROOT / "tools/gait-inbetween.py")
gait = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gait)

RAW = ROOT / "art/raw"
SPRITES = ROOT / "public/assets/sprites"
LAYOUT_PATH = ROOT / "src/render/finale-strum.json"
VARIANTS = (("", "finale_mower_rider"), ("_one_arm", "finale_mower_rider_one_arm"))
MAGENTA = np.array([255, 0, 255], np.float32)
# The plate reference: the sprite this much larger, centred on a 1024 square.
PLATE_SCALE = 1.55
# The guide: 4x2 cells of 384x512 on 1536x1024, the rider this much larger than on the sprite, boots on GUIDE_FOOT.
GUIDE_SCALE = 1.05
CELL_W, CELL_H = 384, 512
GUIDE_FOOT = 488


def sprite(name):
    return np.asarray(Image.open(SPRITES / f"{name}.webp").convert("RGBA")).astype(np.float32)


def over_magenta(rgba):
    alpha = rgba[..., 3:] / 255
    return rgba[..., :3] * alpha + MAGENTA * (1 - alpha)


def plate_ref():
    for suffix, name in VARIANTS:
        rider = sprite(name)
        h, w = rider.shape[:2]
        big = cv2.resize(rider, (round(w * PLATE_SCALE), round(h * PLATE_SCALE)), interpolation=cv2.INTER_CUBIC)
        canvas = np.zeros((1024, 1024, 3), np.float32)
        canvas[...] = MAGENTA
        top, left = (1024 - big.shape[0]) // 2, (1024 - big.shape[1]) // 2
        canvas[top:top + big.shape[0], left:left + big.shape[1]] = over_magenta(np.clip(big, 0, 255))
        Image.fromarray(canvas.astype(np.uint8), "RGB").save(RAW / f"finale_strum_plate_ref{suffix}.png")
        print(f"✓ art/raw/finale_strum_plate_ref{suffix}.png")


def register(moving, fixed):
    """The similarity (2x3) taking `moving` onto `fixed`, both RGBA, from SIFT matches on their paint, refined by ECC."""
    def gray(rgba):
        return cv2.cvtColor(np.clip(over_magenta(rgba) * (rgba[..., 3:] > 40), 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
    sift = cv2.SIFT_create(6000)
    a, b = gray(moving), gray(fixed)
    ka, da = sift.detectAndCompute(a, (moving[..., 3] > 40).astype(np.uint8))
    kb, db = sift.detectAndCompute(b, (fixed[..., 3] > 40).astype(np.uint8))
    matches = cv2.BFMatcher().knnMatch(da, db, k=2)
    good = [m for m, n in matches if m.distance < 0.72 * n.distance]
    src = np.float32([ka[m.queryIdx].pt for m in good])
    dst = np.float32([kb[m.trainIdx].pt for m in good])
    matrix, inliers = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=2.0, maxIters=20000)
    return matrix, int(inliers.sum()), len(good)


def warp_to(rgba, matrix, shape):
    premultiplied = rgba.copy()
    premultiplied[..., :3] *= premultiplied[..., 3:] / 255
    out = cv2.warpAffine(premultiplied, matrix, (shape[1], shape[0]), flags=cv2.INTER_AREA if abs(matrix[0, 0]) < 1 else cv2.INTER_CUBIC, borderValue=0)
    return gait.unpremultiply(out).astype(np.float32)


def rider_of():
    """The two-armed sprite, the empty mower and the man alone, both registered on it."""
    painting = sprite("finale_mower_rider")
    placed = []
    for raw in ("finale_mower_bare", "finale_rider_alone"):
        picture = gait.keyed(RAW / f"{raw}.png")
        matrix, inliers, matched = register(picture, painting)
        placed.append(warp_to(picture, matrix, painting.shape))
        print(f"  {raw}: registered on {inliers} of {matched} matches, scale {np.hypot(*matrix[0, :2]):.3f}")
    return painting, *placed


def guide_frame(alone):
    """Where the guide's figure comes from on the sprite: (left, top, right, bottom) of the man alone."""
    ys, xs = np.nonzero(alone[..., 3] > gait.SOLID)
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def guide_cell(i, size):
    """Top-left of the figure in cell i of the guide sheet, for a figure of `size` (w, h) at guide scale."""
    w, h = size
    return (i % 4) * CELL_W + (CELL_W - w) // 2, (i // 4) * CELL_H + GUIDE_FOOT - h


def write_guide():
    _, _, alone = rider_of()
    left, top, right, bottom = guide_frame(alone)
    figure = alone[top:bottom, left:right]
    big = np.clip(cv2.resize(figure, None, fx=GUIDE_SCALE, fy=GUIDE_SCALE, interpolation=cv2.INTER_CUBIC), 0, 255)
    sheet = np.zeros((1024, 1536, 3), np.float32)
    sheet[...] = MAGENTA
    h, w = big.shape[:2]
    for i in range(8):
        x0, y0 = guide_cell(i, (w, h))
        if x0 < (i % 4) * CELL_W + 8 or y0 < (i // 4) * CELL_H + 8:
            raise ValueError(f"the rider ({w}x{h}) does not fit a {CELL_W}x{CELL_H} cell")
        alpha = big[..., 3:] / 255
        sheet[y0:y0 + h, x0:x0 + w] = big[..., :3] * alpha + sheet[y0:y0 + h, x0:x0 + w] * (1 - alpha)
    out = RAW / "finale_strum_guide.png"
    Image.fromarray(sheet.astype(np.uint8), "RGB").save(out)
    print(f"✓ {out.relative_to(ROOT)}: rider {right - left}x{bottom - top} at {left},{top} on the sprite, {w}x{h} in each cell")


KEYS, FRAMES, BEATS = 8, 16, 2
# Rows of the guide cell around the soles, on which each key is laid back onto the guide's boots.
BOOTS = slice(GUIDE_FOOT - 72, GUIDE_FOOT + 8)
# Room around the sprite for a head thrown further back than the painting's.
MARGIN = 48


def cells(path):
    sheet = gait.keyed(path)
    if sheet.shape[:2] != (2 * CELL_H, 4 * CELL_W):
        raise ValueError(f"{path.name} is {sheet.shape[1]}x{sheet.shape[0]}: its cells were read off a 1536x1024 guide")
    out = []
    for i in range(KEYS):
        x0, y0 = (i % 4) * CELL_W, (i // 4) * CELL_H
        cell = sheet[y0:y0 + CELL_H, x0:x0 + CELL_W].copy()
        cell[..., 3] *= gait.main_figure(cell[..., 3])
        out.append(cell)
    return out


def on_boots(cell, guide):
    """The key moved onto the guide's boots (sub-pixel, translation only): the painter keeps them to a pixel or so."""
    def ink(c):
        gray = cv2.cvtColor(np.clip(c[..., :3], 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
        return np.ascontiguousarray((gray * c[..., 3] / 255)[BOOTS])
    warp = np.eye(2, 3, dtype=np.float32)
    criteria = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-5)
    _, warp = cv2.findTransformECC(ink(guide), ink(cell), warp, cv2.MOTION_TRANSLATION, criteria, None, 5)
    moved = cv2.warpAffine(premultiply(cell), warp, (CELL_W, CELL_H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderValue=0)
    return gait.unpremultiply(moved).astype(np.float32), (float(warp[0, 2]), float(warp[1, 2]))


def premultiply(rgba):
    out = rgba.astype(np.float32).copy()
    out[..., :3] *= out[..., 3:] / 255
    return out


def lab_match(moving, fixed, where):
    """`moving` (RGB float) brought to the Lab mean and spread of `fixed` over `where`: one line per channel."""
    lab = lambda rgb: cv2.cvtColor(np.ascontiguousarray(np.clip(rgb, 0, 255).astype(np.float32) / 255), cv2.COLOR_RGB2Lab)
    a, b = lab(moving), lab(fixed)
    gain = np.clip(b[where].std(0) / a[where].std(0), 0.8, 1.25)
    out = cv2.cvtColor(((a - a[where].mean(0)) * gain + b[where].mean(0)).astype(np.float32), cv2.COLOR_Lab2RGB)
    return np.clip(out * 255, 0, 255)


def empty_mower(painting, bare, alone):
    """The sprite with the man taken off: its own pixels, and the retouch only where he stood."""
    seen = (alone[..., 3] > gait.SOLID).astype(np.uint8)
    region = cv2.dilate(seen, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    both = (painting[..., 3] > 200) & (bare[..., 3] > 200) & (cv2.dilate(region, np.ones((31, 31), np.uint8)) > 0) & (region == 0)
    plate = bare.copy()
    plate[..., :3] = lab_match(bare[..., :3], painting[..., :3], both)
    blend = cv2.GaussianBlur(region.astype(np.float32), (0, 0), 2.0)[..., None]
    out = premultiply(painting) * (1 - blend) + premultiply(plate) * blend
    return gait.unpremultiply(out)


def to_sprite(cel, frame):
    """A cel of the guide's cell frame laid on the sprite's, with MARGIN pixels around it."""
    left, top, cx0, cy0 = frame
    s = GUIDE_SCALE
    matrix = np.float32([[1 / s, 0, left - cx0 / s + MARGIN], [0, 1 / s, top - cy0 / s + MARGIN]])
    return cv2.warpAffine(cel, matrix, (SPRITE_W + 2 * MARGIN, SPRITE_H + 2 * MARGIN), flags=cv2.INTER_AREA, borderValue=0)


SPRITE_W, SPRITE_H = 0, 0


def cycle(path, guide, older, frame, lock=None):
    """The FRAMES cels of one sheet in the guide's cell frame (premultiplied), its keys, and the cels kept whole."""
    keys, shifts = zip(*(on_boots(cell, guide) for cell in cells(path)))
    print(f"  {path.name}: keys moved onto the boots by up to {max(np.hypot(*s) for s in shifts):.1f} px")
    keys = gait.match_palette(list(keys), [older])
    keys = [premultiply(key) for key in keys]
    if lock is not None:
        keys = [lock_boots(key, lock) for key in keys]
    flows = [(gait.flow(keys[i], keys[(i + 1) % KEYS]), gait.flow(keys[(i + 1) % KEYS], keys[i])) for i in range(KEYS)]
    out, held = [], []
    step = FRAMES // KEYS
    for f in range(FRAMES):
        i, t = divmod(f, step)
        t /= step
        a, b = keys[i], keys[(i + 1) % KEYS]
        if t == 0:
            out.append(a)
            continue
        cel, whole, (kept, rip) = gait.inbetween(a, b, *flows[i], t)
        if not whole:
            held.append(f"{f} (keys {i}→{(i + 1) % KEYS}, limbs ×{kept:.2f}, torn {rip:.3f})")
            cel = gait.nudge(a, b, *flows[i], t)
        out.append(cel)
    return out, keys, held


def lock_boots(key, boots):
    """The boots of one key on every key: what stands on the footplate does not boil from cel to cel."""
    rows = np.clip((np.arange(CELL_H, dtype=np.float32) - (GUIDE_FOOT - 34)) / 8, 0, 1)[:, None, None]
    keep = boots[..., 3:] > 1
    out = key * (1 - rows * keep) + boots * rows * keep
    return out


def bake(sheet_dir):
    global SPRITE_H, SPRITE_W
    painting, bare, alone = rider_of()
    SPRITE_H, SPRITE_W = painting.shape[:2]
    left, top, right, bottom = guide_frame(alone)
    gw, gh = round((right - left) * GUIDE_SCALE), round((bottom - top) * GUIDE_SCALE)
    frame = (left, top, *guide_cell(0, (gw, gh)))
    guide = cells(RAW / "finale_strum_guide.png")[0]
    # The palette the keys are brought to: the sprite's own rider, off the edge of his silhouette.
    inner = cv2.erode((alone[..., 3] > 200).astype(np.uint8), np.ones((5, 5), np.uint8))
    older = painting.copy()
    older[..., 3] = inner * 255.0
    rows, keysets, report = [], [], []
    lock = None
    for suffix, _ in VARIANTS:
        out, keys, held = cycle(RAW / f"finale_strum{suffix}.png", guide, older, frame, lock)
        if lock is None:
            lock = keys[0]
        rows.append([gait.unpremultiply(to_sprite(cel, frame)) for cel in out])
        keysets.append([gait.unpremultiply(key) for key in keys])
        print(f"  finale_strum{suffix}: {FRAMES} cels, {len(held)} in-betweens given up: {', '.join(held) or 'none'}")
    # One box for every cel, in sprite pixels.
    union = np.zeros(rows[0][0].shape[:2], bool)
    for row in rows:
        for cel in row:
            union |= cel[..., 3] > 2
    ys, xs = np.nonzero(union)
    x0, y0, x1, y1 = xs.min() - 2, ys.min() - 2, xs.max() + 3, ys.max() + 3
    cw, ch = x1 - x0, y1 - y0
    mower = empty_mower(painting, bare, alone)
    columns = FRAMES // 2
    atlas = np.zeros((SPRITE_H + 2 * len(rows) * ch, max(SPRITE_W, columns * cw), 4), np.uint8)
    atlas[:SPRITE_H, :SPRITE_W] = mower
    for r, row in enumerate(rows):
        for i, cel in enumerate(row):
            ax, ay = (i % columns) * cw, SPRITE_H + (2 * r + i // columns) * ch
            atlas[ay:ay + ch, ax:ax + cw] = cel[y0:y1, x0:x1]
    Image.fromarray(atlas, "RGBA").save(RAW / "finale_strum_atlas.png")
    layout = {
        "width": int(atlas.shape[1]),
        "mower": {"w": SPRITE_W, "h": SPRITE_H},
        "cel": {"x": int(x0) - MARGIN, "y": int(y0) - MARGIN, "w": int(cw), "h": int(ch), "top": SPRITE_H, "columns": columns},
        "frames": FRAMES,
        "beats": BEATS,
        "keys": KEYS,
        "variants": ["two", "one"],
    }
    LAYOUT_PATH.write_text(json.dumps(layout, indent=2) + "\n")
    print(f"✓ art/raw/finale_strum_atlas.png {atlas.shape[1]}x{atlas.shape[0]}, cel {cw}x{ch} at {x0 - MARGIN},{y0 - MARGIN} on the sprite")
    print(f"✓ {LAYOUT_PATH.relative_to(ROOT)}")
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        for r, row in enumerate(rows):
            framed = []
            for cel in row:
                canvas = np.zeros_like(cel)
                canvas[MARGIN:MARGIN + SPRITE_H, MARGIN:MARGIN + SPRITE_W] = mower
                a = cel[..., 3:] / 255.0
                canvas = (cel * a + canvas * (1 - a)).astype(np.uint8)
                canvas[..., 3] = np.maximum(cel[..., 3], canvas[..., 3])
                framed.append(canvas[y0:y1 + 40, x0 - 20:x1 + 20])
            gait.contact_sheet([framed[:columns], framed[columns:]], sheet_dir / f"finale_strum{VARIANTS[r][0]}.png")
            for i, cel in enumerate(framed):
                Image.fromarray(cel, "RGBA").save(sheet_dir / f"cel{VARIANTS[r][0]}_{i:02d}.png")


if __name__ == "__main__":
    args = sys.argv[1:]
    if args[:1] == ["plate-ref"]:
        plate_ref()
    elif args[:1] == ["guide"]:
        write_guide()
    else:
        bake(Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None)
