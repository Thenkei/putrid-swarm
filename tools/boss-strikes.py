"""Bake the bosses' painted blows on a door or a board, which start and end on the pictures the game shows around them.

    python tools/boss-strikes.py guides            # art/raw/strike_edit_boss_<type>_<view>.png, what each sheet is painted over
    python tools/boss-strikes.py mids              # art/raw/strike_mid_edit_*, two baked keys a drawing is painted between
    python tools/boss-strikes.py [type ...] [--sheet DIR]

A boss's blow is not a loop of its own: the Mechanic's comes out of his wind-up on the hoist and ends leaning on it,
la Maire's out of her megaphone raised and ends standing at her lectern, the Mower's ends on the stand he jams in,
the Chief rams from his stance and comes back to it, the Factrice knocks with the parcel thrust out as she always
has. Those pictures are the older paintings (and, for the Mechanic, his `x` painting with the hoist overlay at full
pull, drawn by `node tools/boss-strike-anchors.mjs` into art/refs/strike-anchors/). `guides` lays them on a magenta
sheet of eight cells, at the place and scale the game draws them relative to one another (`ANCHORS`: which cell
holds which picture), the other cells left empty; the `strike_boss_*` entries of tools/art-manifest.mjs have the
painter fill those (`edit:`). The bake keys the painted sheet, brings it to the palette of those pictures, sizes and
places the whole sheet once so that its anchor cells cover the pictures as the game draws them, puts the pictures
themselves in those cells, and fills the 16 cels of the blow with the optical-flow in-betweens of
tools/gait-inbetween.py, each key at its phase (`strike.keys` in src/render/mob-cycles/<type>.json, or in
src/render/mower-gait.json for the Mower). The cels are laid out like the commons' blows (`strikeCellWidth` of
src/render/mob-gaits.json): strips at twice the atlas size in art/cels/gait/<type>_strike_<view>.png, which
`pnpm art:process --only mob_gait_<type>` packs into mob_strike_<type>; the Mower, who has no gait profile, has his
atlas written here (mob_strike_mower and its manifest entry).

Needs the Python of tools/gait-inbetween.py (NumPy, Pillow, OpenCV).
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
ANCHOR_DIR = ROOT / "art" / "refs" / "strike-anchors"
SPRITES = ROOT / "public" / "assets" / "sprites"
MANIFEST = ROOT / "public" / "assets" / "manifest.json"
PROFILES = ROOT / "src" / "render" / "mob-cycles"
MOWER = ROOT / "src" / "render" / "mower-gait.json"


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / "tools" / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


gait = load("gait_inbetween", "gait-inbetween.py")
recoils = load("mob_recoils", "mob-recoils.py")
LAYOUT = gait.LAYOUT
SCALE = gait.SCALE
WIDTH, HEIGHT = LAYOUT["strikeCellWidth"] * SCALE, LAYOUT["cellHeight"] * SCALE
GROUND = HEIGHT - LAYOUT["groundInset"] * SCALE
FRAMES = LAYOUT["frames"]
TYPES = ("mower", "mechanic", "mail", "chief", "mayor")
# Which cell of the sheet (0 to 7) holds which older picture: `hoist` is the Mechanic's wind-up as the game ends it.
ANCHORS = {
    "mower": {7: "p"},
    "mechanic": {0: "hoist", 7: "p"},
    "mail": {3: "x"},
    "chief": {0: "p", 7: "p"},
    "mayor": {0: "x", 7: "p"},
}
# The side each painting faces before the game mirrors it (+1 right): where the blow reaches, so the guide leaves room.
FACES_RIGHT_FRONT = {"mechanic", "chief"}
HOIST_MARGIN = 100  # MARGIN of tools/boss-strike-anchors.mjs
# Where two keys are too far apart for a flow to draw what lies between (the Chief's shield crossing his body to
# the door and back), the drawing between key n and the next is painted too: `mids` writes the guides
# (art/raw/strike_mid_edit_<key>_<view>_<n>.png), the `strike_boss_*_mid<n>` entries of the manifest paint them.
MIDS = {
    "chief": {"front": [3, 5], "back": [3, 5, 6]},
}
# The guide: a 1536x1024 sheet of 4x2 cells, the standing figure GUIDE_HEIGHT tall, its ground BASELINE px above
# the bottom of its cell, its centre moved back from the cell's centre by LEAD px, away from where it strikes.
SHEET_W, SHEET_H, GUIDE_HEIGHT, BASELINE, LEAD = 1536, 1024, 220, 52, 42


def key(kind):
    return f"boss_{kind}"


def profile(kind):
    if kind == "mower":
        return json.loads(MOWER.read_text())["strike"]
    return json.loads((PROFILES / f"{kind}.json").read_text())["strike"]


def reference_height(kind, view):
    """The height the game divides a boss's older paintings by (its `a` painting): one standing height."""
    return Image.open(SPRITES / f"{key(kind)}_{view}_a.webp").height


def anchor(kind, view, name):
    """An older picture as straight RGBA floats, with the column of its centre and the row of its ground: the game
    stands a painting on the middle of its bottom edge."""
    if name == "hoist":
        image = np.asarray(Image.open(ANCHOR_DIR / f"mechanic_{view}_hoist.png").convert("RGBA")).astype(np.float32)
        return image, image.shape[1] / 2, image.shape[0] - HOIST_MARGIN
    image = np.asarray(Image.open(SPRITES / f"{key(kind)}_{view}_{name}.webp").convert("RGBA")).astype(np.float32)
    return image, image.shape[1] / 2, image.shape[0]


def forward(kind, view):
    return 1 if view == "back" or kind in FACES_RIGHT_FRONT else -1


def guides():
    for kind in TYPES:
        for view in ("front", "back"):
            scale = GUIDE_HEIGHT / reference_height(kind, view)
            sheet = np.zeros((SHEET_H, SHEET_W, 4), np.float32)
            cw, ch = SHEET_W // 4, SHEET_H // 2
            for cell, name in ANCHORS[kind].items():
                image, centre, ground = anchor(kind, view, name)
                small = recoils.resized(image, scale)
                x = round(cell % 4 * cw + cw / 2 - forward(kind, view) * LEAD - centre * scale)
                y = round((cell // 4 + 1) * ch - BASELINE - ground * scale)
                recoils.paste(sheet, small, x, y)
            alpha = sheet[..., 3:] / 255
            rgb = sheet[..., :3] * alpha + np.array([255, 0, 255], np.float32) * (1 - alpha)
            path = RAW / f"strike_edit_{key(kind)}_{view}.png"
            Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB").save(path)
            print(f"✓ {path.relative_to(ROOT)}")


def target(kind, view, name):
    """An older picture in a blow cel, straight RGBA at twice the atlas size, where the game draws it: its centre
    on the cel's centre line, its ground on the cel's ground line, at the size of the standing height."""
    image, centre, ground = anchor(kind, view, name)
    scale = SCALE * LAYOUT["inkHeight"] / reference_height(kind, view)
    small = recoils.resized(image, scale)
    cel = np.zeros((HEIGHT, WIDTH, 4), np.float32)
    recoils.paste(cel, small, round(WIDTH / 2 - centre * scale), round(GROUND - ground * scale))
    return cel


def cells(path, cols, rows):
    """The figures of a sheet of cols x rows cells, cut at the gaps between them, each with where its ink sits in
    its cell of the grid: where a figure sits in its cell is its motion."""
    sheet = gait.keyed(path)
    height, width = sheet.shape[:2]
    solid = sheet[..., 3] > gait.SOLID
    xs = [0] + [gait.find_cut(solid.sum(0), width * c / cols, width * 0.1) for c in range(1, cols)] + [width]
    ys = [0] + [gait.find_cut(solid.sum(1), height * r / rows, height * 0.12) for r in range(1, rows)] + [height]
    out = []
    for r in range(rows):
        for c in range(cols):
            cell = sheet[ys[r]:ys[r + 1], xs[c]:xs[c + 1]].copy()
            count, labels, stats, _ = cv2.connectedComponentsWithStats((cell[..., 3] > gait.SOLID).astype(np.uint8), connectivity=8)
            if count <= 1:
                raise ValueError(f"{path.name}: cell {r * cols + c + 1} is empty")
            largest = stats[1:, cv2.CC_STAT_AREA].max()
            keep = np.isin(labels, [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] >= 0.01 * largest])
            cell[..., 3] *= cv2.dilate(keep.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
            x0, y0, x1, y1 = recoils.ink_box(cell)
            out.append((cell[y0:y1, x0:x1], xs[c] + x0 - c * width / cols, ys[r] + y0 - r * height / rows))
    return out


def crop(cel):
    x0, y0, x1, y1 = recoils.ink_box(cel)
    return cel[y0:y1, x0:x1]


def register(sheet, cols, rows, anchors):
    """The figures of a painted sheet laid in blow cels: its palette brought to that of the anchor cels (the pictures
    some of its cells repeat), the whole sheet sized and placed once so that those cells cover them best, the anchor
    pictures themselves in their cells, and every other figure set down on the ground line, which the painter's
    baseline wanders from, from cell to cell and from one row to the next. Returns the cels, the scale and the drops."""
    keys = cells(sheet, cols, rows)
    exact = [crop(cel) for cel in anchors.values()]
    crops = gait.match_palette([k[0] for k in keys], exact)
    area = lambda c: float((c[..., 3] > gait.SOLID).sum())
    scale = float(np.mean([np.sqrt(area(e) / area(crops[cell])) for cell, e in zip(anchors, exact)]))
    figures = [recoils.resized(c, scale) for c in crops]
    offsets = [(k[1] * scale, k[2] * scale) for k in keys]

    def laid(i, x, y):
        cel = np.zeros((HEIGHT, WIDTH, 4), np.float32)
        recoils.paste(cel, figures[i], round(x + offsets[i][0]), round(y + offsets[i][1]))
        return cel

    first = next(iter(anchors))
    box = recoils.ink_box(anchors[first])
    start = (round(box[0] - offsets[first][0]), round(box[3] - figures[first].shape[0] - offsets[first][1]))
    score = lambda x, y: sum(recoils.overlap(laid(cell, x, y)[..., 3], cel[..., 3]) for cell, cel in anchors.items())
    origin = recoils.search(score, start, (60, 24), 4)
    out, drops = [], []
    for i in range(len(keys)):
        if i in anchors:
            out.append(anchors[i])
            continue
        cel = laid(i, *origin)
        rows_inked = np.flatnonzero((cel[..., 3] > 160).sum(1) >= 3)
        drop = GROUND - 1 - int(rows_inked.max())
        out.append(np.roll(cel, drop, axis=0))
        drops.append(drop)
    return out, scale, drops


def sheet_of(kind, view):
    """The painted sheet, or its retouch (`strike_fix_*`) when one was painted over it."""
    fix = RAW / f"strike_fix_{key(kind)}_{view}.png"
    return fix if fix.exists() else RAW / f"strike_{key(kind)}_{view}.png"


def keys_view(kind, view):
    """The keys of a blow in its cels, and the phase of each: the sheet's eight, and each drawing painted between two
    of them (`MIDS`, art/raw/strike_<key>_<view>_mid<n>.png, between key n and the next) at the phase halfway."""
    sheet = sheet_of(kind, view)
    if not sheet.exists():
        return None
    keys, scale, drops = register(sheet, 4, 2, {cell: target(kind, view, name) for cell, name in ANCHORS[kind].items()})
    phases = list(profile(kind)["keys"])
    labels = [str(i + 1) for i in range(len(keys))]
    for n in sorted(MIDS.get(kind, {}).get(view, ()), reverse=True):
        path = RAW / f"strike_{key(kind)}_{view}_mid{n}.png"
        if not path.exists():
            continue
        after = n % len(keys)
        # A second drawing of the same gap (`…_mid<n>b`, painted after the first) splits it in thirds.
        drawings = [path] + [extra for extra in [RAW / f"strike_{key(kind)}_{view}_mid{n}b.png"] if extra.exists()]
        mids = [register(d, 3, 1, {0: keys[n - 1], 2: keys[after]})[0][1] for d in drawings]
        end = phases[after] if after else phases[0] + 1
        for j, mid in reversed(list(enumerate(mids))):
            keys.insert(n, mid)
            phases.insert(n, (phases[n - 1] + (end - phases[n - 1]) * (j + 1) / (len(mids) + 1)) % 1)
            labels.insert(n, f"{n}+{j + 1}/{len(mids) + 1}")
    for label, cel in zip(labels, keys):
        alpha = cel[..., 3] > gait.SOLID
        if alpha[:, :2].any() or alpha[:, -2:].any() or alpha[:2].any():
            raise ValueError(f"{kind} {view}: key {label} leaves its {WIDTH}x{HEIGHT} cel")
    return keys, phases, labels, scale, drops


def bake_view(kind, view):
    found = keys_view(kind, view)
    if found is None:
        return None
    keys, phases, labels, scale, drops = found
    premultiplied = []
    for cel in keys:
        cel = cel.copy()
        cel[..., :3] *= cel[..., 3:] / 255
        premultiplied.append(cel)
    count = len(premultiplied)
    flows = [(gait.flow(premultiplied[i], premultiplied[(i + 1) % count]), gait.flow(premultiplied[(i + 1) % count], premultiplied[i]))
             for i in range(count)]
    out, held = [], []
    for frame in range(FRAMES):
        phase = frame / FRAMES
        after = next((i for i, at in enumerate(phases) if at > phase + 1e-9), count)
        i = (after - 1) % count
        start_at = phases[i] if after > 0 else phases[-1] - 1
        end_at = phases[after] if after < count else phases[0] + 1
        t = (phase - start_at) / (end_at - start_at)
        a, b = premultiplied[i], premultiplied[(i + 1) % count]
        if t < 0.02 or t > 0.98:
            out.append(a if t < 0.5 else b)
            continue
        cel, whole, (kept, rip) = gait.inbetween(a, b, *flows[i], t)
        if not whole:
            held.append(f"{frame} (keys {labels[i]}→{labels[(i + 1) % count]}, limbs ×{kept:.2f}, torn {rip:.3f})")
            cel = gait.nudge(a, b, *flows[i], t)
        out.append(gait.ground(cel))
    return [gait.unpremultiply(c) for c in out], [gait.unpremultiply(c) for c in premultiplied], scale, drops, held


def mid_guides():
    """For each drawing to be painted between two keys (`MIDS`): those two keys on a strip of three cells, at the
    place and size they have relative to each other, the middle cell empty."""
    for kind, views in MIDS.items():
        for view, pairs in views.items():
            found = keys_view(kind, view)
            if found is None:
                continue
            keys, labels = found[0], found[2]
            for n in pairs:
                a, b = keys[labels.index(str(n))], keys[labels.index(str(n % 8 + 1))]
                x0, y0, x1, y1 = recoils.ink_box(np.maximum(a, b))
                x0, x1 = max(0, x0 - 24), min(WIDTH, x1 + 24)
                y0 = max(0, y0 - 24)
                w, h = x1 - x0, GROUND - y0
                scale = min(440 / w, 700 / h)
                sheet = np.zeros((SHEET_H, SHEET_W, 4), np.float32)
                for cell, cel in ((0, a), (2, b)):
                    small = recoils.resized(cel[y0:GROUND, x0:x1], scale)
                    recoils.paste(sheet, small, round(cell * SHEET_W / 3 + (SHEET_W / 3 - small.shape[1]) / 2), SHEET_H - 160 - small.shape[0])
                alpha = sheet[..., 3:] / 255
                rgb = sheet[..., :3] * alpha + np.array([255, 0, 255], np.float32) * (1 - alpha)
                path = RAW / f"strike_mid_edit_{key(kind)}_{view}_{n}.png"
                Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB").save(path)
                print(f"✓ {path.relative_to(ROOT)}")


def pack_mower(strips):
    """The Mower's blow atlas, laid out as tools/mob-gaits.mjs lays the others: front then back, eight columns."""
    w, h, columns = LAYOUT["strikeCellWidth"], LAYOUT["cellHeight"], LAYOUT["columns"]
    rows = (2 * FRAMES + columns - 1) // columns
    atlas = Image.new("RGBA", (columns * w, rows * h))
    for bank, strip in enumerate(strips):
        image = Image.fromarray(np.concatenate(strip, axis=1), "RGBA").resize((FRAMES * w, h), Image.LANCZOS)
        for frame in range(FRAMES):
            index = bank * FRAMES + frame
            atlas.paste(image.crop((frame * w, 0, (frame + 1) * w, h)), (index % columns * w, index // columns * h))
    name = "mob_strike_mower"
    atlas.save(SPRITES / f"{name}.webp", quality=87, method=5)
    manifest = json.loads(MANIFEST.read_text())
    manifest[name] = {"file": f"sprites/{name}.webp", "w": atlas.width, "h": atlas.height}
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    print(f"✓ {name}")


def main():
    args = sys.argv[1:]
    if args[:1] == ["guides"]:
        guides()
        return
    if args[:1] == ["mids"]:
        mid_guides()
        return
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = Path(args[at + 1])
        sheet_dir.mkdir(parents=True, exist_ok=True)
        del args[at:at + 2]
    for kind in args or TYPES:
        strips, rows = [], []
        for view in ("front", "back"):
            baked = bake_view(kind, view)
            if baked is None:
                print(f"· {kind} {view}: no painted sheet")
                break
            cels, keys, scale, drops, held = baked
            Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(gait.OUT / f"{kind}_strike_{view}.png")
            strips.append(cels)
            rows += [keys, cels[:FRAMES // 2], cels[FRAMES // 2:]]
            print(f"✓ {kind} {view}: sheet ×{scale:.3f}, keys set down by {drops} px"
                  + (f"; leaning on a key at cel {', '.join(held)}" if held else ""))
        if len(strips) == 2 and kind == "mower":
            pack_mower(strips)
        if sheet_dir and rows:
            gait.contact_sheet(rows, sheet_dir / f"{kind}_strike.png")


if __name__ == "__main__":
    main()
