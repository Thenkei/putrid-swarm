"""The baker of the shed, painted moving: guides for the painter, then the cels the scene plays.

    python tools/shed-baker.py guides          # art/raw/shed_guide_<sheet>.png, what each sheet is painted over
    python tools/shed-baker.py [--sheet DIR]   # bake every painted sheet into the atlas the scene reads

Needs the Python of tools/gait-inbetween.py (NumPy, Pillow, OpenCV contrib), whose keying, palette
matching and optical-flow in-betweens it reuses.

The scene (src/scenes/shed.ts) used to cross-fade eight separate paintings of the man chained to the post.
Each painted sheet here (`shed_move_*` in tools/art-manifest.mjs) is an edit of a guide: a row of cells on
magenta where some cells hold those older paintings, at the size and on the floor line the scene draws them
at, and the empty cells are painted by the painter as the moments between them. The bake reads the sheet back,
finds where the painter left each older painting (an edit may shift or rescale the whole picture a little),
takes the whole sheet back to the scene's frame with that, puts the older paintings themselves in their
cells, untouched, so a sequence starts and ends exactly on what the scene showed before and after it, and
draws optical-flow in-betweens between neighbouring keys where they hold together.

Every cel is laid in the "seat frame" of the scene: stage units, with the point under the man (`SPOT.seat`)
at 0,0, at the scale where a sitting pose is SEATED (400) units tall. Each cel is stored trimmed, with the
offset of its top-left corner in that frame and where its shackle is (the end of the chain).

Writes public/assets/sprites/shed_baker_cels.webp (and its entry in public/assets/manifest.json) and
src/render/shed-baker.json: for each sequence, its cels and their place.
"""
import importlib.util
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
SPRITES = ROOT / "public/assets/sprites"

_spec = importlib.util.spec_from_file_location("gait_inbetween", ROOT / "tools/gait-inbetween.py")
gait = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gait)
# These figures are drawn about twice as large as a gait's: a flow between two keys tears a little more of them
# before it stops reading as the same body.
gait.TORN_SLACK = 0.06

SEATED = 400
SHEET_W, SHEET_H = 1536, 1024
# The older paintings: sprite name, and how tall the scene draws each, in SEATED units.
OLDER = {
    "feral": "shed_baker_feral", "drift": "shed_baker_drift", "lucid": "shed_baker_lucid", "lunge": "shed_baker_lunge",
    "drink": "shed_baker_more_drink", "knead": "shed_baker_more_knead", "slump": "shed_baker_more_slump", "stand": "shed_baker_more_stand",
}
# Standing, he is this many times as tall as sitting. The older standing painting was drawn at 1.12, which made a
# small man of him the moment he got up.
STANDING = 1.45
HEIGHT = {pose: SEATED * (STANDING if pose == "stand" else 1) for pose in OLDER}

# Each sheet: its grid, the guide scale (guide pixels per stage unit), and per row the cells (an older pose, or None
# for a cell the painter fills).
SHEETS = {
    "shed_move_rise": {"cols": 5, "rows": 1, "s": 0.85, "cells": [["lucid", None, None, None, "stand"]]},
    "shed_move_walk": {"cols": 5, "rows": 1, "s": 0.85, "cells": [["stand", None, None, None, None]]},
    "shed_move_lunge": {"cols": 4, "rows": 2, "s": 0.9, "cells": [["feral", None, None, "lunge"], ["lunge", None, None, "feral"]]},
    "shed_move_surge": {"cols": 4, "rows": 1, "s": 0.9, "cells": [["lucid", None, None, "lunge"]]},
    "shed_move_loops": {"cols": 4, "rows": 2, "s": 0.9, "cells": [["drift", None, None, None], ["drink", None, None, None]]},
    "shed_move_wall": {"cols": 4, "rows": 2, "s": 0.9, "cells": [["feral", None, None, None], ["slump", None, None, None]]},
    "shed_move_tween_a": {"cols": 3, "rows": 2, "s": 1.0, "cells": [["feral", None, "drift"], ["drift", None, "lucid"]]},
    "shed_move_tween_b": {"cols": 3, "rows": 2, "s": 1.0, "cells": [["lucid", None, "drink"], ["drift", None, "drink"]]},
    "shed_move_tween_c": {"cols": 3, "rows": 2, "s": 1.0, "cells": [["knead", None, "lucid"], ["knead", None, "drift"]]},
    "shed_move_tween_d": {"cols": 3, "rows": 2, "s": 1.0, "cells": [["lucid", None, "slump"], ["slump", None, "drink"]]},
}


def older(pose):
    """An older painting, as float RGBA."""
    return np.asarray(Image.open(SPRITES / f"{OLDER[pose]}.webp").convert("RGBA")).astype(np.float32)


def grid(sheet):
    spec = SHEETS[sheet]
    cw, ch = SHEET_W / spec["cols"], SHEET_H / spec["rows"]
    return cw, ch


def floor_line(sheet, row):
    """The guide's floor line in a row: near the bottom of the row, a margin left under the feet."""
    _, ch = grid(sheet)
    return round((row + 1) * ch - (70 if SHEETS[sheet]["rows"] == 1 else 40))


def cell_anchor(sheet, row, col):
    """Where the point under him lies in a cell of the guide."""
    cw, _ = grid(sheet)
    return (col + 0.5) * cw, floor_line(sheet, row)


def place_older(canvas, pose, anchor, scale):
    """Lays an older painting on an RGB canvas the way the scene draws it: bottom-centred on `anchor`, HEIGHT tall."""
    figure = older(pose)
    height = HEIGHT[pose] * scale
    k = height / figure.shape[0]
    size = (max(1, round(figure.shape[1] * k)), max(1, round(height)))
    small = cv2.resize(figure, size, interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
    left, top = round(anchor[0] - size[0] / 2), round(anchor[1] - size[1])
    alpha = small[..., 3:] / 255
    region = canvas[top:top + size[1], left:left + size[0]]
    region[...] = small[..., :3] * alpha + region * (1 - alpha)


def guides():
    for sheet, spec in SHEETS.items():
        canvas = np.zeros((SHEET_H, SHEET_W, 3), np.float32)
        canvas[...] = (255, 0, 255)
        for row, cells in enumerate(spec["cells"]):
            for col, pose in enumerate(cells):
                if pose:
                    place_older(canvas, pose, cell_anchor(sheet, row, col), spec["s"])
        out = RAW / f"shed_guide_{sheet[len('shed_move_'):]}.png"
        Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), "RGB").save(out)
        print(f"guide {out.relative_to(ROOT)}")


# ───────────────────────────── The bake ─────────────────────────────

LAYOUT = ROOT / "src/render/shed-baker.json"
ATLAS = "shed_baker_cels"
# What each painted row becomes: the sequence's name, its resolution (pixels per stage unit; the older sitting
# paintings have about 1.4), whether its frames go round (`cycle`: the frame the loop starts on), whether its chain
# is drawn, and the first column it uses.
ROWS = {
    # Getting up ends on the painter's own standing figure, not the older one, which was drawn too small. He moves too far
    # between some of its keys: the in-betweens that follow those (`torn`) pinch his head to half its width, or leave a
    # piece of him beside it. They are not played, and only keep their place in the atlas, for the other cels to keep theirs.
    ("shed_move_rise", 0): {"name": "rise", "p": 1.0, "keep": [0], "torn": [0, 2, 3]},
    # The walk sets off from that same standing figure, the last key of the rise, and goes round its four keys.
    ("shed_move_walk", 0): {"name": "walk", "p": 1.0, "cycle": 1, "chain": False, "lead": ("shed_move_rise", 0, 4)},
    ("shed_move_lunge", 0): {"name": "lunge", "p": 1.0},
    ("shed_move_lunge", 1): {"name": "recoil", "p": 1.0},
    ("shed_move_surge", 0): {"name": "surge", "p": 1.0},
    ("shed_move_loops", 0): {"name": "drift_loop", "p": 1.2, "cycle": 0},
    ("shed_move_loops", 1): {"name": "drink_loop", "p": 1.2, "cycle": 0},
    ("shed_move_wall", 0): {"name": "shock", "p": 0.5, "cycle": 0, "chain": False},
    ("shed_move_wall", 1): {"name": "collapse", "p": 0.5, "chain": False},
    ("shed_move_tween_a", 0): {"name": "feral_drift", "p": 1.0},
    ("shed_move_tween_a", 1): {"name": "drift_lucid", "p": 1.0},
    ("shed_move_tween_b", 0): {"name": "lucid_drink", "p": 1.0},
    ("shed_move_tween_b", 1): {"name": "drift_drink", "p": 1.0},
    ("shed_move_tween_c", 0): {"name": "knead_lucid", "p": 1.0},
    ("shed_move_tween_c", 1): {"name": "knead_drift", "p": 1.0},
    ("shed_move_tween_d", 0): {"name": "lucid_slump", "p": 1.0},
    ("shed_move_tween_d", 1): {"name": "slump_drink", "p": 1.0},
}
# Where the shackle is in each older painting, as fractions of the sprite (SHACKLE in src/scenes/shed.ts); the
# standing painting's is the open one lying on the floor.
SHACKLE = {
    "feral": (0.83, 0.79), "drift": (0.66, 0.88), "lucid": (0.64, 0.92), "lunge": (0.8, 0.86),
    "drink": (0.66, 0.9), "knead": (0.66, 0.88), "slump": (0.68, 0.9), "stand": (0.86, 0.97),
}
# Getting up, the shackle slips off his foot in the first painted key and lies on the floor from the second: from there
# the chain ends at its ring, to the right of his right clog, where the painter had it lying (seat-frame units).
SHACKLE_ON_FLOOR = {"rise": (2, (132.0, -60.0))}
PAD = 10  # stage units around the figures of a sequence
# The open shackle he leaves on the floor, as wide as the one on his ankle, hung from its ring.
SHACKLE_PROP = {"sheet": "shed_move_shackle", "width": 88}


def shackle_prop():
    """The prop: trimmed, `p` 1, and the offset of its top-left corner from its ring (the top of its ink, in the middle)."""
    path = RAW / f"{SHACKLE_PROP['sheet']}.png"
    if not path.exists():
        return None
    figure = gait.keyed(path)
    figure[..., 3] *= gait.main_figure(figure[..., 3])
    filled = np.argwhere(figure[..., 3] > gait.SOLID)
    (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
    figure = figure[top:bottom, left:right]
    k = SHACKLE_PROP["width"] / figure.shape[1]
    small = cv2.resize(premultiplied(figure), (SHACKLE_PROP["width"], max(1, round(figure.shape[0] * k))), interpolation=cv2.INTER_AREA)
    ring = np.flatnonzero(small[:6, :, 3].max(0) > 60)
    ring_x = float(ring.mean()) if len(ring) else small.shape[1] / 2
    return gait.unpremultiply(small), -ring_x, 0.0


# Retouches read in place of a sheet when they are there.
RETOUCH = {"shed_move_rise": "shed_move_rise_fix"}


# The key leaves the backdrop on his outline as a plum grey, beside a warm hut; and his hair is so thin that it shows
# there well inside. The head is in the top of every pose, his plum trousers never are.
RIM, HAIR, HEAD = 4, 14, 0.3


def plain_edges(figure):
    """The sheet with that cast brought back to a warm grey of the same light (see holdRim in tools/process-art.mjs)."""
    red, green, blue, alpha = (figure[..., i] for i in range(4))
    solid = (alpha > gait.SOLID).astype(np.uint8)
    deep = np.full(solid.shape, RIM, np.float32)
    count, _, stats, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    for x, y, w, h, area in stats[1:count]:
        if area > 8000:
            deep[y:y + round(h * HEAD), x:x + w] = HAIR
    inside = cv2.distanceTransform(cv2.copyMakeBorder(solid, 1, 1, 1, 1, cv2.BORDER_CONSTANT), cv2.DIST_L2, 5)[1:-1, 1:-1]
    warmth = red - blue
    rosy = (inside < deep) & (red > green) & (blue > green - 10) & ((warmth < 70) | (blue >= green))
    half = np.maximum(warmth, 0) / 2
    figure[..., 0] = np.where(rosy, green + half, red)
    figure[..., 2] = np.where(rosy, np.maximum(green - half, 0), blue)
    return figure


def keyed_sheet(sheet):
    path = RAW / f"{RETOUCH.get(sheet, sheet)}.png"
    if not (path.exists()):
        path = RAW / f"{sheet}.png"
    if not path.exists():
        return None
    figure = plain_edges(gait.keyed(path))
    if figure.shape[:2] != (SHEET_H, SHEET_W):
        figure = cv2.resize(figure, (SHEET_W, SHEET_H), interpolation=cv2.INTER_AREA)
    return figure


def guide_alpha(sheet):
    """The alpha of the older paintings as the guide lays them out."""
    spec = SHEETS[sheet]
    canvas = np.zeros((SHEET_H, SHEET_W), np.float32)
    for row, cells in enumerate(spec["cells"]):
        for col, pose in enumerate(cells):
            if not pose:
                continue
            figure = older(pose)
            height = HEIGHT[pose] * spec["s"]
            k = height / figure.shape[0]
            size = (max(1, round(figure.shape[1] * k)), max(1, round(height)))
            small = cv2.resize(figure[..., 3], size, interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
            ax, ay = cell_anchor(sheet, row, col)
            left, top = round(ax - size[0] / 2), round(ay - size[1])
            canvas[top:top + size[1], left:left + size[0]] = np.maximum(canvas[top:top + size[1], left:left + size[0]], small)
    return canvas


def cell_box(sheet, row, col):
    cw, ch = grid(sheet)
    return round(col * cw), round(row * ch), round((col + 1) * cw), round((row + 1) * ch)


def moments(alpha):
    mask = (alpha > 127).astype(np.float32)
    area = float(mask.sum())
    if area < 50:
        return None
    ys, xs = np.nonzero(mask)
    return area, float(xs.mean()), float(ys.mean())


def register_row(painted, ghost, sheet, row):
    """The transform that takes this row of the painted sheet back onto the guide: from where the painter left the
    older paintings of the row (their area and their centre). Prints how well they then lie over the guide."""
    spec = SHEETS[sheet]
    pairs = []
    for col, pose in enumerate(spec["cells"][row]):
        if not pose:
            continue
        x0, y0, x1, y1 = cell_box(sheet, row, col)
        cut = painted[y0:y1, x0:x1, 3].copy()
        cut *= gait.main_figure(cut)
        a, b = moments(cut), moments(ghost[y0:y1, x0:x1])
        if a and b:
            pairs.append((a, b, (x0, y0)))
    if not pairs:
        return np.float32([[1, 0, 0], [0, 1, 0]]), 1.0
    k = float(np.mean([np.sqrt(a[0] / b[0]) for a, b, _ in pairs]))
    tx = float(np.mean([b[1] - a[1] / k for a, b, _ in pairs]))
    ty = float(np.mean([b[2] - a[2] / k for a, b, _ in pairs]))
    # The offsets are within the cells; the cells are the same in both pictures, so the cell origin goes through 1/k too.
    ox = float(np.mean([o[0] - o[0] / k for _, _, o in pairs]))
    oy = float(np.mean([o[1] - o[1] / k for _, _, o in pairs]))
    return np.float32([[1 / k, 0, tx + ox], [0, 1 / k, ty + oy]]), k


def premultiplied(figure):
    out = figure.copy()
    out[..., :3] *= out[..., 3:] / 255
    return out


def frame_of(figure, k, anchor):
    """Stage-unit box of a figure drawn `k` pixels per unit with its base point at `anchor`."""
    ax, ay = anchor
    h, w = figure.shape[:2]
    return -ax / k, -ay / k, (w - ax) / k, (h - ay) / k


def lay(figure, k, anchor, p, box):
    """A figure on the sequence's canvas (premultiplied float RGBA), `p` pixels per unit, the canvas covering `box`."""
    left, top, right, bottom = box
    canvas = np.zeros((round((bottom - top) * p), round((right - left) * p), 4), np.float32)
    scale = p / k
    m = np.float32([[scale, 0, (-left) * p - anchor[0] * scale], [0, scale, (-top) * p - anchor[1] * scale]])
    return cv2.warpAffine(premultiplied(figure), m, (canvas.shape[1], canvas.shape[0]), flags=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC,
                          borderMode=cv2.BORDER_CONSTANT, borderValue=0).clip(0, 255)


def sample(field, x, y):
    h, w = field.shape[:2]
    xi, yi = int(np.clip(round(x), 0, w - 1)), int(np.clip(round(y), 0, h - 1))
    return field[yi, xi]


def row_keys(sheet, row, painted, ghost, keep=None):
    """The keys of a painted row in the guide's frame: (figure RGBA, px per unit, anchor, older pose or None).
    A cell of an older painting becomes that painting unless `keep` leaves it out; then the painter's own is used."""
    spec = SHEETS[sheet]
    m, k = register_row(painted, ghost, sheet, row)
    on_guide = cv2.warpAffine(premultiplied(painted), m, (SHEET_W, SHEET_H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=0).clip(0, 255)
    alpha = on_guide[..., 3:]
    on_guide[..., :3] = np.divide(on_guide[..., :3] * 255, alpha, out=np.zeros_like(on_guide[..., :3]), where=alpha > 0.5)
    keys = []  # (figure RGBA, px per unit, anchor, older pose or None)
    for col, pose in enumerate(spec["cells"][row]):
        if pose and (keep is None or col in keep):
            figure = older(pose)
            keys.append((figure, figure.shape[0] / HEIGHT[pose], (figure.shape[1] / 2, figure.shape[0]), pose))
            continue
        x0, y0, x1, y1 = cell_box(sheet, row, col)
        cut = on_guide[y0:y1, x0:x1].copy()
        cut[..., 3] *= gait.main_figure(cut[..., 3])
        filled = np.argwhere(cut[..., 3] > gait.SOLID)
        (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
        ax, ay = cell_anchor(sheet, row, col)
        keys.append((cut[top:bottom, left:right], spec["s"], (ax - x0 - left, ay - y0 - top), None))
    return keys, k


_painted, _ghosts = {}, {}


def sheet_data(sheet):
    if sheet not in _painted:
        _painted[sheet] = keyed_sheet(sheet)
        _ghosts[sheet] = guide_alpha(sheet)
    return _painted[sheet], _ghosts[sheet]


def bake_row(sheet, row):
    spec, out = SHEETS[sheet], ROWS[(sheet, row)]
    p = out["p"]
    painted, ghost = sheet_data(sheet)
    keys, k = row_keys(sheet, row, painted, ghost, out.get("keep"))
    if "lead" in out:
        lead_sheet, lead_row, lead_col = out["lead"]
        lead_keys, _ = row_keys(lead_sheet, lead_row, *sheet_data(lead_sheet), ROWS[(lead_sheet, lead_row)].get("keep"))
        keys = [lead_keys[lead_col]] + keys[1:]
    # The painted keys take the colours of the older paintings of the sheet.
    olders = [older(pose) for pose in {pose for cells in spec["cells"] for pose in cells if pose}]
    painted_keys = [i for i, key in enumerate(keys) if key[3] is None]
    matched = gait.match_palette([keys[i][0] for i in painted_keys], olders)
    for i, figure in zip(painted_keys, matched):
        keys[i] = (figure, *keys[i][1:])
    boxes = [frame_of(f, kk, a) for f, kk, a, _ in keys]
    box = (min(b[0] for b in boxes) - PAD, min(b[1] for b in boxes) - PAD, max(b[2] for b in boxes) + PAD, max(b[3] for b in boxes) + PAD)
    cels = [lay(f, kk, a, p, box) for f, kk, a, _ in keys]
    # Shackles: an older painting's from the table, a painted key's followed along the flow from the nearest older one.
    shackle = [None] * len(keys)
    for i, (f, kk, a, pose) in enumerate(keys):
        if pose:
            fx, fy = SHACKLE[pose]
            shackle[i] = ((fx * f.shape[1] - a[0]) / kk, (fy * f.shape[0] - a[1]) / kk)
    olds = [j for j in range(len(keys)) if keys[j][3]]
    for i in painted_keys:
        if not olds:
            shackle[i] = (0.0, 0.0)
            continue
        j = min(olds, key=lambda j: abs(j - i))
        field = gait.flow(cels[j], cels[i])
        sx, sy = (shackle[j][0] - box[0]) * p, (shackle[j][1] - box[1]) * p
        d = sample(field, sx, sy)
        shackle[i] = (float(sx + d[0]) / p + box[0], float(sy + d[1]) / p + box[1])
    if out["name"] in SHACKLE_ON_FLOOR:
        floor_from, rest = SHACKLE_ON_FLOOR[out["name"]]
        for i in range(floor_from, len(keys)):
            shackle[i] = rest
    # The frames: every key, and between two neighbours (and from the last back to the first of a cycle) an in-between.
    cycle = out.get("cycle")
    pairs = list(range(len(keys) - 1)) + ([len(keys) - 1] if cycle is not None else [])
    frames, held = [], []
    for i in range(len(keys)):
        frames.append(("key", i, cels[i], shackle[i]))
        if i not in pairs:
            continue
        j = cycle if i == len(keys) - 1 else i + 1
        a, b = cels[i], cels[j]
        ab, ba = gait.flow(a, b), gait.flow(b, a)
        cel, ok, measure = gait.inbetween(a, b, ab, ba, 0.5)
        if not ok:
            held.append(f"{i}-{j} {measure[0]:.2f}/{measure[1]:.3f}")
            cel = gait.nudge(a, b, ab, ba, 0.5)
        mid = ((shackle[i][0] + shackle[j][0]) / 2, (shackle[i][1] + shackle[j][1]) / 2)
        frames.append(("mid", i, cel, mid))
    note = f"registered at {k:.3f}" + (f"; in-betweens leaning on a key: {', '.join(held)}" if held else "")
    return {"box": box, "p": p, "frames": frames, "keys": keys, "cycle": cycle, "chain": out.get("chain", True)}, note


def trim(cel):
    filled = np.argwhere(cel[..., 3] > 2)
    if not len(filled):
        return cel[:1, :1], 0, 0
    (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
    return cel[top:bottom, left:right], left, top


def pack(images, width=4096, gap=2):
    """Shelf packing: where each image goes, and the atlas size."""
    order = sorted(range(len(images)), key=lambda i: -images[i].shape[0])
    places, x, y, shelf = [None] * len(images), 0, 0, 0
    for i in order:
        h, w = images[i].shape[:2]
        if x + w > width:
            x, y, shelf = 0, y + shelf + gap, 0
        places[i] = (x, y)
        x, shelf = x + w + gap, max(shelf, h)
    return places, width, y + shelf


def bake(sheet_dir=None):
    sequences, cels, contact = {}, [], []
    for (sheet, row), out in ROWS.items():
        if not (RAW / f"{sheet}.png").exists():
            print(f"- {out['name']}: {sheet} is not painted yet")
            continue
        baked, note = bake_row(sheet, row)
        box, p = baked["box"], baked["p"]
        frames = []
        for kind, i, cel, shackle in baked["frames"]:
            pose = baked["keys"][i][3] if kind == "key" else None
            entry = {"shackle": [round(shackle[0], 1), round(shackle[1], 1)]}
            if pose:
                # An older painting is drawn as it always was, from its own sprite.
                entry["pose"] = pose
            else:
                image, left, top = trim(gait.unpremultiply(cel))
                entry["cel"] = len(cels)
                cels.append((image, round(box[0] + left / p, 2), round(box[1] + top / p, 2), p))
            if kind == "mid":
                entry["mid"] = True
                if i in out.get("torn", ()):
                    continue
            frames.append(entry)
        extra = {}
        if baked["cycle"] is not None:
            extra["cycle"] = 2 * baked["cycle"]
        if not baked["chain"]:
            extra["chain"] = False
        if out["name"] in SHACKLE_ON_FLOOR:
            # From this frame on the shackle lies on the floor, a prop of its own, where `shackle` says.
            extra["dropped"] = [frame["shackle"] for frame in frames].index(list(SHACKLE_ON_FLOOR[out["name"]][1]))
        sequences[out["name"]] = {"frames": frames, **extra}
        contact.append([gait.unpremultiply(cel) for _, _, cel, _ in baked["frames"]])
        print(f"✓ {out['name']}: {len(frames)} frames, {note}")
    props = {}
    prop = shackle_prop()
    if prop is not None:
        props["shackle"] = len(cels)
        cels.append((prop[0], round(prop[1], 2), prop[2], 1.0))
    if not cels:
        return
    places, width, height = pack([c[0] for c in cels])
    atlas = np.zeros((height, width, 4), np.uint8)
    entries = []
    for (image, ox, oy, p), (x, y) in zip(cels, places):
        h, w = image.shape[:2]
        atlas[y:y + h, x:x + w] = image
        entries.append([x, y, w, h, ox, oy, p])
    Image.fromarray(atlas, "RGBA").save(SPRITES / f"{ATLAS}.webp", quality=88, method=5)
    listing = SPRITES.parent / "manifest.json"
    manifest = json.loads(listing.read_text())
    manifest[ATLAS] = {"file": f"sprites/{ATLAS}.webp", "w": width, "h": height}
    listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    # One line per cel and per sequence, so a re-bake reads as a small diff.
    lines = ['{', f'  "sprite": "{ATLAS}",', '  "standing": ' + json.dumps(STANDING) + ',', '  "cels": [']
    lines.append(",\n".join(f"    {json.dumps(e)}" for e in entries))
    lines += ['  ],', f'  "props": {json.dumps(props)},', '  "sequences": {']
    lines.append(",\n".join(f'    "{name}": {json.dumps(seq)}' for name, seq in sequences.items()))
    lines += ['  }', '}']
    LAYOUT.write_text("\n".join(lines) + "\n")
    print(f"atlas {width}x{height}, {len(cels)} cels")
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        rows = contact
        widest = max(sum(c.shape[1] for c in r) for r in rows)
        tall = sum(max(c.shape[0] for c in r) for r in rows)
        board = np.zeros((tall, widest, 4), np.uint8)
        board[...] = (90, 90, 90, 255)
        y = 0
        for r in rows:
            x = 0
            for c in r:
                a = c[..., 3:] / 255
                region = board[y:y + c.shape[0], x:x + c.shape[1]]
                region[..., :3] = (c[..., :3] * a + region[..., :3] * (1 - a)).astype(np.uint8)
                x += c.shape[1]
            y += max(c.shape[0] for c in r)
        Image.fromarray(board[..., :3], "RGB").save(sheet_dir / "shed-baker.png")
        print(f"contact sheet {sheet_dir / 'shed-baker.png'}")


if __name__ == "__main__":
    args = sys.argv[1:]
    if args[:1] == ["guides"]:
        guides()
    else:
        sheet_dir = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
        bake(sheet_dir)
