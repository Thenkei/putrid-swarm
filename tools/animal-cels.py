"""Painted cels for the small animals of the yard: the cat of the departure, the night owl and the dawn hare.

    python tools/animal-cels.py guides <animal> [sheet …]   # art/raw/<animal>_guide_<sheet>.png, what the painter repaints
    python tools/animal-cels.py [<animal> …] [--sheet <dir>]  # bakes the painted sheets into public/assets/sprites/<animal>_moves.webp

`<animal>` is `yard_cat`, `night_owl` or `dawn_wildlife` (the hare at the gate). Each had a few paintings that the code squashed, tilted, toggled or swapped
to act a movement. Each movement between them is painted over a guide: the older paintings it starts and ends on,
laid two to three times their size in their cells at their own registration (the cat's and the hare's feet on one
line, the owl's breast in flight and its talons on the perch), the cells between left empty (`<animal>_<sheet>` entries with `edit:`
in tools/art-manifest.mjs). The bake keys each sheet, puts the older paintings back untouched, takes each new cell
back to the guide's place by the drift and the scale the painter gave the kept cells (moved further by `fixes` where
a figure was painted off its line), colours it like the older paintings, and lays every cel in one atlas of
same-size cels with its registration in src/render/<yard-cat|night-owl|dawn-hare>.json: the older paintings first, under their
own numbers, then the new ones; `sequences` lists, for each sheet, the atlas cel of each of its cells.
"""
import importlib.util
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("orchard_cels", ROOT / "tools/orchard-cels.py")
orchard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(orchard)
gait = orchard.gait

RAW = ROOT / "art/raw"
SPRITES = ROOT / "public/assets/sprites"
MANIFEST = ROOT / "public/assets/manifest.json"


def placed(picture, size, at, point):
    """A picture laid on a transparent cel of `size` (w, h) so that its pixel `point` lands on the cel's `at`, at
    a whole-pixel offset so it is not resampled."""
    cel = np.zeros((size[1], size[0], 4), np.float32)
    return orchard.over(cel, picture, round(at[0] - point[0]), round(at[1] - point[1]))


# ───────────────────────────── The yard cat ─────────────────────────────
#
# The older atlas: four by two cels of 192x128, the paws on row 112 (7/8 of the height), centred. The new cels are
# taller and wider so a reaching or bounding cat is not cut; an older painting sits in one at a whole-pixel offset.

CAT_OLD = (192, 128)


def cat_olds():
    art = orchard.sprite("yard_cat")
    w, h = CAT_OLD
    return [placed(art[(i // 4) * h:(i // 4 + 1) * h, (i % 4) * w:(i % 4 + 1) * w], (240, 176), (120, 140), (96, 112))
            for i in range(8)]


CAT = {
    "olds": cat_olds,
    "cel": (240, 176),
    "anchor": (120, 140),  # the paws
    "guide_y": 360,        # where the anchor lies in a guide cell
    "layout": ROOT / "src/render/yard-cat.json",
    "extra": {"pawX": 120, "pawY": 140, "olderCelW": CAT_OLD[0]},
    # What each guide holds: ("old", n) an older painting, (sheet, n) the cel baked from cell n of another sheet,
    # None a cell to paint.
    "sheets": {
        "wake": {"grid": (3, 2, 512, 512), "scale": 3, "cells": [("old", 0), None, ("old", 1), None, None, ("old", 2)]},
        "spring": {"grid": (3, 2, 512, 512), "scale": 3, "cells": [("old", 2), None, ("old", 3), None, None, ("old", 4)]},
        "land": {"grid": (3, 2, 512, 512), "scale": 3, "cells": [("old", 4), None, None, None, ("old", 3), None]},
        "run": {"grid": (4, 2, 384, 512), "scale": 2.4, "cells": [("old", 4)] + [None] * 7},
        # The painter redrew the run cel of the sit sheet in a pose of its own: only the sitting cat registers it.
        "sit": {"grid": (3, 2, 512, 512), "scale": 3, "cells": [("run", 2), None, None, None, None, ("old", 7)], "register": [5]},
        # The drawing between two keys too far apart, one pair a row: lying to sitting up, sitting up to the
        # stretch, standing to sitting down, and the gather to the take-off.
        "mid_a": {"grid": (3, 2, 512, 512), "scale": 3, "cells": [("wake", 2), None, ("wake", 3), ("wake", 3), None, ("wake", 4)]},
        "mid_b": {"grid": (3, 2, 512, 512), "scale": 3, "cells": [("sit", 2), None, ("sit", 3), ("spring", 3), None, ("spring", 4)]},
    },
    # Where the painter set a figure off the paw line (in cel pixels, measured on the baked cels): standing cels
    # whose paws float or sink, the touch-down drawn below the line, the run drawn a little above it.
    "fixes": {
        "wake": {3: (0, 3), 4: (0, 4)},
        "spring": {3: (0, 6), 4: (0, 2)},
        "land": {2: (0, -14)},
        "run": {i: (0, 4) for i in range(1, 8)},
        "sit": {1: (0, 3), 2: (0, 3)},
    },
}


# ───────────────────────────── The night owl ─────────────────────────────
#
# `night_owl` perches 26.5 x 40 units, its talons 12.5 units from its left and 34.2 down (src/render/night-owl.ts);
# `night_owl_flight` holds four 256x234 cels drawn `width` units wide about their breast (BREAST there), 14 units over
# the perch. The atlas is at the scale the flight lands at (60 units wide): flying cels on the breast, standing ones
# on the talons, 14 units under it.

OWL_UNIT = 256 / 60
OWL_BREAST = [(.46, .60), (.46, .49), (.45, .44), (.46, .43)]
OWL_CEL, OWL_AT = (288, 288), (144, 150)
OWL_FEET = (144, round(150 + 14 * OWL_UNIT))


def owl_olds():
    flight = orchard.sprite("night_owl_flight")
    w, h = flight.shape[1] // 2, flight.shape[0] // 2
    olds = [placed(flight[(i // 2) * h:(i // 2 + 1) * h, (i % 2) * w:(i % 2 + 1) * w], OWL_CEL, OWL_AT,
                   (OWL_BREAST[i][0] * w, OWL_BREAST[i][1] * h)) for i in range(4)]
    perched = orchard.sprite("night_owl")
    pw, ph = 26.5 * OWL_UNIT, 40 * OWL_UNIT
    olds.append(placed(orchard.resized(perched, pw, ph), OWL_CEL, OWL_FEET, (12.5 * OWL_UNIT, 34.2 * OWL_UNIT)))
    return olds


OWL = {
    "olds": owl_olds,
    "cel": OWL_CEL,
    "anchor": OWL_AT,
    "guide_y": 256,
    "centred": True,
    "layout": ROOT / "src/render/night-owl.json",
    "extra": {"breastX": OWL_AT[0], "breastY": OWL_AT[1], "feetY": OWL_FEET[1], "unit": OWL_UNIT, "landingWidth": 60},
    # ("old", 0..3) the flight cels, ("old", 4) the perched owl.
    "sheets": {
        "land": {"grid": (3, 2, 512, 512), "scale": 1.75, "cells": [("old", 0), None, None, None, None, ("old", 4)]},
        "takeoff": {"grid": (3, 2, 512, 512), "scale": 1.75, "cells": [("old", 4), None, None, None, None, ("old", 0)]},
        "call": {"grid": (2, 2, 512, 512), "scale": 1.75, "cells": [("old", 4), None, None, None]},
        # The wingbeat between its four paintings: up, level, fanned down, low, and the upstroke back.
        "beat_a": {"grid": (3, 2, 512, 512), "scale": 1.75, "cells": [("old", 0), None, ("old", 3), ("old", 3), None, ("old", 1)]},
        "beat_b": {"grid": (3, 2, 512, 512), "scale": 1.75, "cells": [("old", 1), None, ("old", 2), ("old", 2), None, ("old", 0)]},
    },
    # The touch-down and the half-folded wings were painted with the talons under the perch; the first lean of the
    # take-off a step to the right of where the owl stands.
    "fixes": {"land": {1: (0, -22), 2: (0, -22)}, "takeoff": {1: (-22, 0)}},
}

# ───────────────────────────── The dawn hare ─────────────────────────────
#
# `dawn_wildlife` holds four 224x196 cels a row; the hare's (top row: crouched, sitting up, gathered, stretched out)
# stand on their feet at (112, 174) (dawnCel in src/render/sunrise.ts). The new cels are a little larger so a bounding
# hare is not cut; an older painting sits in one at a whole-pixel offset.

HARE_OLD = (224, 196)


def hare_olds():
    art = orchard.sprite("dawn_wildlife")
    w, h = HARE_OLD
    return [placed(art[0:h, i * w:(i + 1) * w], (256, 208), (128, 186), (112, 174)) for i in range(4)]


HARE = {
    "olds": hare_olds,
    "cel": (256, 208),
    "anchor": (128, 186),  # the feet
    "guide_y": 420,
    "layout": ROOT / "src/render/dawn-hare.json",
    "extra": {"footX": 128, "footY": 186, "olderCelW": HARE_OLD[0], "olderCelH": HARE_OLD[1]},
    # ("old", 0) crouched, 1 sitting up, 2 gathered, 3 stretched out.
    "sheets": {
        # One bound, from the gather back into it: the push-off, the stretch, the reach, the forefeet landing.
        "bound": {"grid": (3, 2, 512, 512), "scale": 2.5, "cells": [("old", 2), None, ("old", 3), None, None, ("old", 2)]},
        # Sitting up out of the crouch, and the gather out of the crouch into the first bound.
        "rise": {"grid": (3, 2, 512, 512), "scale": 2.5, "cells": [("old", 0), None, ("old", 1), ("old", 0), None, ("old", 2)]},
    },
    "fixes": {},
}

ANIMALS = {"yard_cat": CAT, "night_owl": OWL, "dawn_wildlife": HARE}


# ───────────────────────────── Guides ─────────────────────────────

def guide_box(animal, cw, k):
    """Where a cel lies in a guide cell: left, top, and its size at the guide's scale `k`."""
    (w, h), (ax, ay) = animal["cel"], animal["anchor"]
    return round(cw / 2 - ax * k), round(animal["guide_y"] - ay * k), round(w * k), round(h * k)


def to_guide(animal, cel, cw, ch, k):
    left, top, w, h = guide_box(animal, cw, k)
    return orchard.over(np.zeros((ch, cw, 4), np.float32), orchard.resized(cel, w, h), left, top)


def from_guide(animal, cell, cw, k):
    """The inverse of to_guide: the part of a guide cell a cel covers, at the cel's size."""
    left, top, w, h = guide_box(animal, cw, k)
    canvas = orchard.over(np.zeros((h, w, 4), np.float32), cell, -left, -top)
    return orchard.resized(canvas, *animal["cel"])


def source_cel(animal, ref, baked):
    kind, n = ref
    if kind == "old":
        return animal["olds"]()[n]
    if kind not in baked:
        raise SystemExit(f"the {kind} sheet must be baked before this guide")
    return baked[kind][n]


def guides(name, sheets, baked=None):
    animal = ANIMALS[name]
    for sheet_name in sheets:
        spec = animal["sheets"][sheet_name]
        cols, rows, cw, ch = spec["grid"]
        cells = [to_guide(animal, source_cel(animal, ref, baked or {}), cw, ch, spec["scale"]) if ref
                 else np.zeros((ch, cw, 4), np.float32) for ref in spec["cells"]]
        orchard.on_magenta(orchard.sheet(cells, cols, rows, cw, ch)).save(RAW / f"{name}_guide_{sheet_name}.png")
        print(f"✓ {name}_guide_{sheet_name}.png")


# ───────────────────────────── Baking ─────────────────────────────

def painted_cells(name, sheet_name, grid):
    cols, rows, cw, ch = grid
    image = Image.open(RAW / f"{name}_{sheet_name}.png").convert("RGB").resize((cols * cw, rows * ch), Image.LANCZOS)
    return [orchard.isolate(c) for c in orchard.cut(orchard.key_rgb(np.asarray(image)), cols, rows, cw, ch)]


def register(name, sheet_name, baked):
    """The new cels of one sheet: each painted cell taken back to the guide by the scale and drift the painter gave
    the kept cells, coloured like the older paintings, at the cels' size. Kept cells are None (they stay as they were)."""
    animal = ANIMALS[name]
    spec = animal["sheets"][sheet_name]
    cols, rows, cw, ch = spec["grid"]
    k, refs, centred = spec["scale"], spec["cells"], animal.get("centred", False)
    cells = painted_cells(name, sheet_name, spec["grid"])
    kept = [i for i, ref in enumerate(refs) if ref]
    guide = {i: to_guide(animal, source_cel(animal, refs[i], baked), cw, ch, k) for i in kept}
    on = spec.get("register", kept)
    scales, pairs = [], []
    for i in on:
        (g_at, g_size), (p_at, p_size) = orchard.anchors(guide[i], centred), orchard.anchors(cells[i], centred)
        scales.append(g_size / p_size)
        pairs.append((g_at, p_at))
    scale = float(np.mean(scales))
    offset = np.mean([g - scale * p for g, p in pairs], axis=0)
    print(f"  {sheet_name}: painter's scale ×{1 / scale:.3f} ({', '.join(f'{1 / s:.3f}' for s in scales)}), drift {offset.round(1).tolist()}")
    source = gait.lab_stats([cells[i] for i in on])
    target = gait.lab_stats([guide[i] for i in on])
    fixes = animal["fixes"].get(sheet_name, {})
    out = []
    for i, cell in enumerate(cells):
        if i in kept:
            out.append(None)
            continue
        at, _ = orchard.anchors(cell, centred)
        to = scale * at + offset + np.array(fixes.get(i, (0, 0))) * k
        moved = orchard.transform(orchard.recolour(cell, source, target), scale, at, to)
        out.append(from_guide(animal, moved, cw, k))
    return out


def bake(name, sheet_dir=None):
    animal = ANIMALS[name]
    atlas = list(animal["olds"]())  # the older paintings keep their numbers
    sequences, baked = {}, {}
    for sheet_name, spec in animal["sheets"].items():
        if not (RAW / f"{name}_{sheet_name}.png").exists():
            print(f"  {sheet_name}: not painted yet, skipped")
            continue
        order = []
        for ref, cel in zip(spec["cells"], register(name, sheet_name, baked)):
            if ref:
                order.append(ref[1] if ref[0] == "old" else sequences[ref[0]][ref[1]])
            else:
                order.append(len(atlas))
                atlas.append(cel)
        sequences[sheet_name] = order
        baked[sheet_name] = [atlas[i] for i in order]
    (w, h), columns = animal["cel"], 8
    rows = math.ceil(len(atlas) / columns)
    sheet_ = np.zeros((rows * h, columns * w, 4), np.float32)
    for i, cel in enumerate(atlas):
        sheet_[(i // columns) * h:(i // columns + 1) * h, (i % columns) * w:(i % columns + 1) * w] = cel
    image = Image.fromarray(np.clip(sheet_, 0, 255).astype(np.uint8), "RGBA")
    key = f"{name}_moves"
    image.save(SPRITES / f"{key}.webp", quality=90, method=5)
    # The art processor keeps the entries it finds in the manifest: this one is written here, in its format.
    manifest = json.loads(MANIFEST.read_text())
    manifest[key] = {"file": f"sprites/{key}.webp", "w": image.width, "h": image.height}
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    print(f"✓ {key}.webp {image.width}x{image.height}, {len(atlas)} cels")
    layout = {"sprite": key, "columns": columns, "cellW": w, "cellH": h, **animal["extra"], "sequences": sequences}
    animal["layout"].write_text(json.dumps(layout, indent=2) + "\n")
    print(f"✓ {animal['layout'].relative_to(ROOT)}")
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        gait.contact_sheet([[np.clip(atlas[i], 0, 255).astype(np.uint8) for i in order] for order in sequences.values()],
                           sheet_dir / f"{key}.png")
        print(f"✓ {sheet_dir / f'{key}.png'}")
    return baked


if __name__ == "__main__":
    args = sys.argv[1:]
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = Path(args[at + 1])
        del args[at:at + 2]
    if args and args[0] == "guides":
        name = args[1]
        sheets = args[2:] or list(ANIMALS[name]["sheets"])
        later = any(ref and ref[0] != "old" for s in sheets for ref in ANIMALS[name]["sheets"][s]["cells"])
        guides(name, sheets, bake(name) if later else None)
    else:
        for name in [a for a in args if a != "bake"] or list(ANIMALS):
            bake(name, sheet_dir)
