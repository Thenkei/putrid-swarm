"""Bake the painted hit reactions of the bosses: a blow that does not bring one down.

    python tools/mob-recoils.py refs               # art/raw/recoil_ref_<key>_<view>.png, the stand each sheet is painted from
    python tools/mob-recoils.py [type ...] [--sheet DIR]

A boss walks on cels of his own walk atlas (mob_gait_<type>, or boss_mower_gait for the Mower), so his recoil is
painted from, and laid out like, the cel he stands on at rest: the sheet (art/raw/recoil_<key>_<view>.png, eight
keys from that stand back to it) is keyed, palette-matched to the stand, scaled and placed so that its first key
covers the stand, and its feet and wheels on the stand's ground. The first and last cels of the atlas are the
stand itself; the game draws the live walk cel there, so that the reaction leaves the stride and returns to it.

Needs the Python of tools/gait-inbetween.py (NumPy, Pillow, OpenCV), whose keying, cutting and palette matching
it reuses.
"""

import importlib.util
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "art" / "raw"
SPRITES = ROOT / "public" / "assets" / "sprites"
MANIFEST = ROOT / "public" / "assets" / "manifest.json"
LAYOUT = ROOT / "src" / "render" / "mob-recoils.json"


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / "tools" / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


gait = load("gait_inbetween", "gait-inbetween.py")
GAITS = json.loads((ROOT / "src" / "render" / "mob-gaits.json").read_text())
MOWER = json.loads((ROOT / "src" / "render" / "mower-gait.json").read_text())

FRAMES = 8
TYPES = ("mower", "mechanic", "mail", "chief", "mayor")


def geometry(kind):
    """The cel size of a boss's walk, which his recoil shares so that it is drawn with the same registration."""
    if kind == "mower":
        return round(MOWER["cellWidth"] * MOWER["atlasScale"]), round(MOWER["cellHeight"] * MOWER["atlasScale"])
    return GAITS["cellWidth"], GAITS["cellHeight"]


def stand(kind, view):
    """The cel a boss stands on at rest (the one reduced motion shows), straight RGBA floats."""
    width, height = geometry(kind)
    if kind == "mower":
        atlas, index, columns = SPRITES / "boss_mower_gait.webp", 4 * MOWER["cycleFrames"] + (0 if view == "front" else 1), MOWER["columns"]
    else:
        atlas, index, columns = SPRITES / f"mob_gait_{kind}.webp", (0 if view == "front" else GAITS["frames"]), GAITS["columns"]
    image = np.asarray(Image.open(atlas).convert("RGBA")).astype(np.float32)
    x, y = index % columns * width, index // columns * height
    return image[y:y + height, x:x + width].copy()


def key(kind):
    return f"boss_{kind}"


def ink_box(cel, solid=None):
    alpha = cel[..., 3] > (gait.SOLID if solid is None else solid)
    ys, xs = np.nonzero(alpha)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def centroid_x(cel):
    alpha = cel[..., 3]
    return float((np.arange(cel.shape[1])[None, :] * alpha).sum() / alpha.sum())


def refs():
    """Each stand at four times its size on magenta: the first and last pose the painter must match."""
    for kind in TYPES:
        for view in ("front", "back"):
            cel = stand(kind, view)
            image = Image.fromarray(cel.astype(np.uint8), "RGBA")
            image = image.resize((image.width * 4, image.height * 4), Image.LANCZOS)
            strip = Image.new("RGB", (image.width + 240, image.height + 240), (255, 0, 255))
            strip.paste(image, (120, 120), image)
            path = RAW / f"recoil_ref_{key(kind)}_{view}.png"
            strip.save(path)
            print(f"✓ {path.relative_to(ROOT)}")


def cells(path):
    """The eight keys of a sheet, cut at the gaps between figures, each with where its ink sits relative to its
    cell of the 4x2 grid: where a figure sits in its cell is its motion, the machine it leaves standing included."""
    sheet = gait.keyed(path)
    height, width = sheet.shape[:2]
    solid = sheet[..., 3] > gait.SOLID
    xs = [0] + [gait.find_cut(solid.sum(0), width * c / 4, width * 0.1) for c in range(1, 4)] + [width]
    ys = [0, gait.find_cut(solid.sum(1), height / 2, height * 0.12), height]
    out = []
    for r in range(2):
        for c in range(4):
            cell = sheet[ys[r]:ys[r + 1], xs[c]:xs[c + 1]].copy()
            count, labels, stats, _ = cv2.connectedComponentsWithStats((cell[..., 3] > gait.SOLID).astype(np.uint8), connectivity=8)
            largest = stats[1:, cv2.CC_STAT_AREA].max()
            keep = np.isin(labels, [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] >= 0.01 * largest])
            cell[..., 3] *= cv2.dilate(keep.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
            x0, y0, x1, y1 = ink_box(cell)
            out.append((cell[y0:y1, x0:x1], xs[c] + x0 - c * width / 4, ys[r] + y0 - r * height / 2))
    return out


def overlap(a, b):
    return float(np.minimum(a, b).sum() / max(np.maximum(a, b).sum(), 1))


def search(score, around, reach, step):
    """The best integer offset by `score` within `reach` of `around`, coarse then fine."""
    best = max(((score(around[0] + dx, around[1] + dy), (around[0] + dx, around[1] + dy))
                for dx in range(-reach[0], reach[0] + 1, step) for dy in range(-reach[1], reach[1] + 1, step)))[1]
    if step > 1:
        best = max(((score(best[0] + dx, best[1] + dy), (best[0] + dx, best[1] + dy))
                    for dx in range(-step, step + 1) for dy in range(-step, step + 1)))[1]
    return best


def resized(figure, scale):
    """A straight-alpha figure resized through premultiplied colour, so its rim does not darken."""
    premultiplied = figure.copy()
    premultiplied[..., :3] *= premultiplied[..., 3:] / 255
    size = (max(1, round(figure.shape[1] * scale)), max(1, round(figure.shape[0] * scale)))
    small = cv2.resize(premultiplied, size, interpolation=cv2.INTER_AREA)
    alpha = small[..., 3:] / 255
    small[..., :3] = np.divide(small[..., :3], alpha, out=np.zeros_like(small[..., :3]), where=alpha > 1e-3)
    return small


def paste(canvas, figure, x, y):
    """Lays a straight-alpha figure on a straight-alpha canvas at integer (x, y), clipped to the canvas."""
    height, width = canvas.shape[:2]
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(width, x + figure.shape[1]), min(height, y + figure.shape[0])
    if x1 <= x0 or y1 <= y0:
        return
    canvas[y0:y1, x0:x1] = figure[y0 - y:y1 - y, x0 - x:x1 - x]


def band(cel, bottom, depth):
    """The alpha of the lowest rows of a cel: feet, wheels and the foot of a machine, what must not slide."""
    out = np.zeros_like(cel[..., 3])
    out[bottom - depth:bottom] = cel[bottom - depth:bottom, :, 3]
    return out


def bake_view(kind, view):
    sheet = RAW / f"recoil_{key(kind)}_{view}.png"
    if not sheet.exists():
        return None
    width, height = geometry(kind)
    rest = stand(kind, view)
    keys = cells(sheet)
    rest_box = ink_box(rest)
    rest_crop = rest[rest_box[1]:rest_box[3], rest_box[0]:rest_box[2]]
    crops = gait.match_palette([k[0] for k in keys], [rest_crop])
    area = lambda c: float((c[..., 3] > gait.SOLID).sum())
    scale = float(np.sqrt(area(rest_crop) / ((area(crops[0]) + area(crops[-1])) / 2)))
    figures = [resized(c, scale) for c in crops]
    offsets = [(k[1] * scale, k[2] * scale) for k in keys]

    def laid(i, x, y):
        cel = np.zeros((height, width, 4), np.float32)
        paste(cel, figures[i], round(x + offsets[i][0]), round(y + offsets[i][1]))
        return cel

    # One placement for the whole sheet: the painter keeps his machine where it is from cell to cell, so the keys
    # keep their places relative to one another. It is the one that lays the first and the last key, which repeat
    # the stand, best over the stand's whole silhouette.
    start = (round(rest_box[0] - offsets[0][0]), round(rest_box[3] - figures[0].shape[0] - offsets[0][1]))
    whole = lambda x, y: overlap(laid(0, x, y)[..., 3], rest[..., 3]) + overlap(laid(FRAMES - 1, x, y)[..., 3], rest[..., 3])
    origin = search(whole, start, (40, 16), 4)
    # Then, key by key, a small search lays the lowest rows (boots, wheels, the foot of a machine) back on the
    # stand's: the painter does not hold them to the pixel.
    depth = max(6, (rest_box[3] - rest_box[1]) // 4)
    low = band(rest, rest_box[3], depth)
    cels, shifts = [rest], []
    for i in range(1, FRAMES - 1):
        x, y = search(lambda x, y: overlap(band(laid(i, x, y), rest_box[3], depth), low), origin, (4, 3), 1)
        cels.append(laid(i, x, y))
        shifts.append((x - origin[0], y - origin[1]))
    cels.append(rest)
    return cels, scale, shifts


def save(types, sheet_dir):
    manifest = json.loads(MANIFEST.read_text())
    layout = json.loads(LAYOUT.read_text()) if LAYOUT.exists() else {}
    entries = dict(layout.get("types", {}))
    for kind in types:
        views = {}
        for view in ("front", "back"):
            baked = bake_view(kind, view)
            if baked is None:
                print(f"· {kind} {view}: no sheet")
                break
            views[view] = baked
            print(f"✓ {kind} {view}: scale ×{baked[1]:.3f}, keys laid back by {baked[2]}")
        if len(views) < 2:
            continue
        width, height = geometry(kind)
        atlas = np.zeros((2 * height, FRAMES * width, 4), np.float32)
        for row, view in enumerate(("front", "back")):
            for i, cel in enumerate(views[view][0]):
                atlas[row * height:(row + 1) * height, i * width:(i + 1) * width] = cel
        name = f"mob_recoil_{kind}"
        Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), "RGBA").save(SPRITES / f"{name}.webp", quality=90, method=6)
        manifest[name] = {"file": f"sprites/{name}.webp", "w": FRAMES * width, "h": 2 * height}
        entries[kind] = {"cellWidth": width, "cellHeight": height}
        if sheet_dir:
            board = Image.new("RGBA", (FRAMES * width, 2 * height), (60, 74, 58, 255))
            board.alpha_composite(Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), "RGBA"))
            board.convert("RGB").resize((FRAMES * width * 2, 4 * height), Image.NEAREST).save(Path(sheet_dir) / f"recoil-{kind}.png")
    MANIFEST.write_text(json.dumps(manifest, indent=2))
    # The first and last cels are the stand: the game draws the live walk cel there. Each threshold ends a cel.
    layout = {"frames": FRAMES, "until": layout.get("until", [0.07, 0.2, 0.33, 0.46, 0.6, 0.73, 0.86]), "types": entries}
    LAYOUT.write_text(json.dumps(layout, indent=2) + "\n")


def main():
    args = sys.argv[1:]
    if args[:1] == ["refs"]:
        refs()
        return
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = args[at + 1]
        del args[at:at + 2]
        Path(sheet_dir).mkdir(parents=True, exist_ok=True)
    save(args or TYPES, sheet_dir)


if __name__ == "__main__":
    main()
