"""Bake Hugo's painted walks (art/raw/gait_hero_{right,left}*.png) into the 16-cel cycles he walks on.

    python tools/hero-walk.py [--sheet DIR]

Same pipeline as tools/gait-inbetween.py, whose functions it borrows: key the magenta out, cut the
eight keys, bring them to the size and the palette of the four walking cels of his departure sheet,
then draw an in-between between each pair of keys by optical flow, kept only when it holds together.

Two things differ from the infected. He walks down-right or down-left in three-quarter view, so the
boot that reaches forward is also lower in the picture: standing every key on its lowest boot would
lift him at each contact. The keys keep instead the height they were painted at on the sheet's own
baseline, which puts the low point on the weight-down keys and the high point on the push-off. And a
one-armed sheet is a retouch of the two-armed one: it is placed with the two-armed keys' scale and
registration, so the legs of both runs land on the same pixels and the arm is the only thing that changes.

Writes art/cels/hero/walk_<way>[_one_arm].png (strips at twice the atlas size), the atlas
public/assets/sprites/hero_walk.webp (eight columns; two rows per walk: right, right one-armed, left,
left one-armed) and src/render/hero-walk.json, what src/render/hero-approach.ts draws them with: the
cel size and, for each way, the point on the ground under him, his standing height and the painted step.
"""
import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("gait_inbetween", ROOT / "tools/gait-inbetween.py")
gait = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gait)

RAW = ROOT / "art/raw"
OUT = ROOT / "art/cels/hero"
SPRITES = ROOT / "public/assets/sprites"
LAYOUT = ROOT / "src/render/hero-walk.json"
SCALE = gait.SCALE
CELL_W, CELL_H, GROUND_INSET = 288, 352, 22
FRAMES, COLUMNS = 16, 8
# Contact, weight-down, passing, push-off, for one leg then the other: a quarter of a step each.
PHASES = [i / 8 for i in range(8)]
# Name, painted keys, the departure sheet they are sized and coloured after and its row, which way he walks.
# A two-armed walk comes before its one-armed retouch, which takes its places.
VARIANTS = [("walk_right", "gait_hero_right.png", "hero_departure", 0, "right"),
            ("walk_right_one_arm", "gait_hero_right_one_arm.png", "hero_departure_one_arm", 0, "right"),
            ("walk_left", "gait_hero_left.png", "hero_departure_left", 0, "left"),
            ("walk_left_one_arm", "gait_hero_left_one_arm.png", "hero_departure_left", 1, "left")]

# The borrowed functions read the cel geometry from their module: give them this one.
gait.W, gait.H = CELL_W * SCALE, CELL_H * SCALE
gait.GROUND = gait.H - GROUND_INSET * SCALE


def cut(path):
    """The eight keys of a sheet, each with where its crop sits on the sheet and the bottom of its painted row."""
    sheet = gait.keyed(path)
    solid = sheet[..., 3] > gait.SOLID
    height, width = solid.shape
    xs = [0] + [gait.find_cut(solid.sum(0), width * c / 4, width * 0.1) for c in range(1, 4)] + [width]
    ys = [0] + [gait.find_cut(solid.sum(1), height / 2, height * 0.12)] + [height]
    keys = []
    for r in range(2):
        row = []
        for c in range(4):
            cell = sheet[ys[r]:ys[r + 1], xs[c]:xs[c + 1]].copy()
            cell[..., 3] *= gait.main_figure(cell[..., 3])
            filled = np.argwhere(cell[..., 3] > gait.SOLID)
            (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
            row.append({"figure": cell[top:bottom, left:right], "x": xs[c] + left, "bottom": ys[r] + bottom})
        # The row is painted on one baseline, which its lowest boot stands on.
        base = max(key["bottom"] for key in row)
        for key in row:
            key["lift"] = base - key["bottom"]
        keys += row
    return keys


def older_walk(name, row_index):
    """The four walking cels of a row of a departure sheet, cut to their figures, at atlas scale."""
    art = np.asarray(Image.open(SPRITES / f"{name}.webp").convert("RGBA")).astype(np.float32)
    half = art.shape[0] // 2
    # The two-armed right sheet's hanging pose reaches up into the walking row: stop above its fists.
    row = art[:round(art.shape[0] * 418 / 948)] if name == "hero_departure" else art[row_index * half:(row_index + 1) * half]
    figures = []
    for c in range(4):
        cell = row[:, round(c * art.shape[1] / 4):round((c + 1) * art.shape[1] / 4)].copy()
        cell[..., 3] *= gait.main_figure(cell[..., 3])
        filled = np.argwhere(cell[..., 3] > gait.SOLID)
        (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
        figures.append(cell[top:bottom, left:right])
    return figures


def lowest(cel, columns=None):
    rows = np.flatnonzero((cel[..., 3] > 127).any(1) if columns is None else (cel[:, columns, 3] > 127).any(1))
    return int(rows.max())


def boots(cel):
    """Columns and bottoms of the two separate blobs of the lowest fifth of a cel: the two boots, left to right."""
    alpha = cel[..., 3] > 127
    rows = np.flatnonzero(alpha.any(1))
    band = alpha.copy()
    band[:rows.max() - round(0.2 * (rows.max() - rows.min()))] = False
    columns = np.flatnonzero(band.any(0))
    gaps = np.flatnonzero(np.diff(columns) > 2)
    groups = np.split(columns, gaps + 1)
    groups = sorted(groups, key=len, reverse=True)[:2]
    found = [(float(g.mean()), lowest(cel, g)) for g in groups]
    return sorted(found)


def bake(keys, scale, centres, lifts):
    cels = [gait.place(key["figure"], scale, centre, lift, across=gait.W) for key, centre, lift in zip(keys, centres, lifts)]
    count = len(cels)
    flows = [(gait.flow(cels[i], cels[(i + 1) % count]), gait.flow(cels[(i + 1) % count], cels[i])) for i in range(count)]
    out, held = [], []
    for frame in range(FRAMES):
        phase = frame / FRAMES
        after = next((i for i, at in enumerate(PHASES) if at > phase), count)
        i = after - 1
        end = PHASES[after] if after < count else 1.0
        t = (phase - PHASES[i]) / (end - PHASES[i])
        a, b = cels[i], cels[(i + 1) % count]
        if t < 0.02 or t > 0.98:
            out.append(a if t < 0.5 else b)
            continue
        cel, whole, (kept, rip) = gait.inbetween(a, b, *flows[i], t)
        if not whole:
            held.append(f"{frame} (keys {i}→{(i + 1) % count}, limbs ×{kept:.2f}, torn {rip:.3f})")
            cel = gait.nudge(a, b, *flows[i], t)
        # No gait.ground() here: the in-between of two keys painted at different heights stays between them.
        out.append(cel)
    return [gait.unpremultiply(cel) for cel in out], [gait.unpremultiply(cel) for cel in cels], held


def main():
    args = sys.argv[1:]
    sheet_dir = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
    OUT.mkdir(parents=True, exist_ok=True)
    reference = None
    strips, rows = [], []
    layout = {"frames": FRAMES, "columns": COLUMNS, "cellWidth": CELL_W, "cellHeight": CELL_H}
    for name, raw, older_name, older_row, way in VARIANTS:
        keys = cut(RAW / raw)
        older = older_walk(older_name, older_row)
        figures = gait.match_palette([key["figure"] for key in keys], older)
        for key, figure in zip(keys, figures):
            key["figure"] = figure
        if not name.endswith("_one_arm"):
            height = float(np.median([key["figure"].shape[0] for key in keys]))
            if reference is None:
                # Sized so that his body covers as much paint as in the departure sheet, one sheet pixel per atlas pixel.
                area = np.mean([(key["figure"][..., 3] > gait.SOLID).sum() for key in keys])
                wanted = np.mean([(figure[..., 3] > gait.SOLID).sum() for figure in older])
                scale = SCALE * (wanted / area) ** 0.5
            else:
                # The other way is the same man: as tall as the first walk, whatever size the older sheet drew him at
                # (the left-hand departure sheet paints him a tenth taller, and the game evens that out).
                scale = reference["tall"] / height
            # Registered on the trunk, as the infected are, and held at the height the key was painted at.
            reference = {
                "scale": scale,
                "tall": height * scale,
                "trunk": [key["x"] + gait.trunk_centre(key["figure"], False) for key in keys],
                "bottom": [key["bottom"] + key["lift"] for key in keys],
            }
        # A retouch keeps the two-armed keys' places on the sheet: their trunk and their row baseline.
        centres = [trunk - key["x"] for trunk, key in zip(reference["trunk"], keys)]
        lifts = [base - key["bottom"] for base, key in zip(reference["bottom"], keys)]
        cels, placed, held = bake(keys, reference["scale"], centres, lifts)
        Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"{name}.png")
        strips.append(cels)
        rows += [placed, cels[:FRAMES // 2], cels[FRAMES // 2:]]
        print(f"✓ {name}: 8 keys, {FRAMES} cels" + (f"; leaning on a key at cel {', '.join(held)}" if held else ""))
        if not name.endswith("_one_arm"):
            # The ground under him is where his standing boot is at the two passing keys (2 and 6). His height is
            # measured on them too; the step is how far the boots are apart at the two contacts (0 and 4).
            passing = [boots(placed[i]) for i in (2, 6)]
            stance = [max(found, key=lambda boot: boot[1]) for found in passing]
            tops = [int(np.flatnonzero((placed[i][..., 3] > 127).any(1)).min()) for i in (2, 6)]
            contacts = [boots(placed[i]) for i in (0, 4)]
            if any(len(found) != 2 for found in contacts):
                raise ValueError("a contact key does not show two separate boots")
            # Left to right: rear to front down-right, front to rear down-left; the game only needs its length.
            steps = [(abs(b[0] - a[0]), abs(b[1] - a[1])) for a, b in contacts]
            foot = (np.mean([s[0] for s in stance]) / SCALE, np.mean([s[1] for s in stance]) / SCALE)
            layout[way] = {
                "footX": round(float(foot[0]), 1), "footY": round(float(foot[1]), 1),
                "height": round(float(np.mean([foot[1] - top / SCALE for top in tops])), 1),
                "step": [round(float(np.mean([s[0] for s in steps])) / SCALE, 1), round(float(np.mean([s[1] for s in steps])) / SCALE, 1)],
            }
            print("  ", way, layout[way])
    atlas = Image.new("RGBA", (COLUMNS * CELL_W, 2 * len(strips) * CELL_H))
    for v, cels in enumerate(strips):
        for i, cel in enumerate(cels):
            small = Image.fromarray(cel, "RGBA").resize((CELL_W, CELL_H), Image.LANCZOS)
            atlas.paste(small, (i % COLUMNS * CELL_W, (2 * v + i // COLUMNS) * CELL_H))
    atlas.save(SPRITES / "hero_walk.webp", quality=88, method=5)
    LAYOUT.write_text(json.dumps(layout, indent=2) + "\n")
    print(f"✓ hero_walk.webp {atlas.width}x{atlas.height}; {LAYOUT.relative_to(ROOT)}")
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        gait.contact_sheet(rows, sheet_dir / "hero_walk.png")


if __name__ == "__main__":
    main()
