"""Bake Hugo's painted walks (art/raw/gait_hero_*.png) and the steps he stops on (art/raw/halt_hero_*.png).

    python tools/hero-walk.py [--sheet DIR]

Same pipeline as tools/gait-inbetween.py, whose functions it borrows: key the magenta out, cut the
eight keys, bring them to the size and the palette of the walking cels of his departure sheets,
then draw an in-between between each pair of keys by optical flow, kept only when it holds together.

What differs from the infected:
- He walks three ways, down-right, down-left and down toward the camera, so the boot that reaches
  forward is also lower in the picture: standing every key on its lowest boot would lift him at each
  contact. The keys keep instead the height they were painted at on the sheet's own baseline.
- A one-armed sheet is a retouch of the two-armed one: it is placed with the two-armed keys' scale and
  registration, so the legs of both runs land on the same pixels and the arm is the only thing that
  changes. A retouch that went wrong on one key can take that key from a later retouch (`patch`).
- The three walks start on the same leg, his right one coming down: the game changes from one to the
  next where the path turns, and the stride must carry on rather than swap feet. The down-left sheet
  was painted from the other leg, so its two rows are swapped.
- A halt sheet keeps the contact key of each row of its walk and paints after it the weight taken on
  the leading boot, the trailing leg brought up and the man standing. Its keys are placed so that the
  planted boot stays where the walk puts it: the first three on the walk's own contact, weight-down and
  passing keys (the game spends the last quarter of a stride on them, as on those), the last one where
  the passing key left it (he stands still while the other boot comes down).

Writes art/cels/hero/{walk,halt}_<way>[_one_arm].png (strips at twice the atlas size), the atlases
public/assets/sprites/hero_walk.webp and hero_halt.webp (eight columns; two rows per sheet, in the order
of VARIANTS) and src/render/hero-walk.json, what src/render/hero-approach.ts draws them with: the cel size
and, for each way, the point on the ground under him, his standing height and the painted step.
"""
import importlib.util
import json
import math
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
# A halt row: contact, weight-down and passing with an in-between after each (the last quarter of a stride),
# then two in-betweens while the other boot comes down beside the planted one, then standing.
HALT_CELS = [(0, 0), (0, .5), (1, 0), (1, .5), (2, 0), (2, 1 / 3), (2, 2 / 3), (3, 0)]
# Name, painted keys, the departure sheet they are sized and coloured after and its row, which way he walks,
# the halt sheet, and keys taken from a later retouch. A two-armed walk comes before its one-armed retouch.
VARIANTS = [
    ("right", "gait_hero_right.png", "hero_departure", 0, "right", "halt_hero_right.png", None),
    ("right_one_arm", "gait_hero_right_one_arm.png", "hero_departure_one_arm", 0, "right", "halt_hero_right_one_arm.png", None),
    ("left", "gait_hero_left.png", "hero_departure_left", 0, "left", "halt_hero_left.png", None),
    # Its first retouch left the hand that went with the missing arm in front of his belt on one key.
    ("left_one_arm", "gait_hero_left_one_arm.png", "hero_departure_left", 1, "left", "halt_hero_left_one_arm.png",
     ("gait_hero_left_one_arm_fix.png", [4])),
    ("down", "gait_hero_down.png", "hero_departure_left", 0, "down", "halt_hero_down.png", None),
    ("down_one_arm", "gait_hero_down_one_arm.png", "hero_departure_left", 1, "down", "halt_hero_down_one_arm.png", None),
    # Seen from a little behind, the painter gave both rows the same half stride: the legs, alike in their dark
    # trousers, still hand over at every contact, and the step is measured from the leading boot all the same.
    ("up", "gait_hero_up_right.png", "hero_departure", 0, "up", "halt_hero_up_right.png", None),
    ("up_one_arm", "gait_hero_up_right_one_arm.png", "hero_departure_one_arm", 0, "up", "halt_hero_up_right_one_arm.png", None),
    # Up the picture to the left: asked for, the painter turned him back to the right. The two-armed sheets are
    # the up-right ones turned over (see MIRRORED), the one-armed ones a retouch of those that takes the right arm.
    ("up_left", "gait_hero_up_left.png", "hero_departure", 0, "up_left", "halt_hero_up_left.png", None),
    ("up_left_one_arm", "gait_hero_up_left_one_arm.png", "hero_departure_one_arm", 0, "up_left", "halt_hero_up_left_one_arm.png", None),
]
# Sheets made by turning another over, left for right, written by `hero-walk.py --mirror` before the one-armed
# retouches are painted from them. With both arms he is the same on either side but for a patch on one sleeve.
MIRRORED = {"gait_hero_up_left.png": "gait_hero_up_right.png", "halt_hero_up_left.png": "halt_hero_up_right.png"}
# The key each sheet's cycle starts from: the contact of his right leg (see the docstring).
LEAD = {"right": 0, "left": 4, "down": 0, "up": 0, "up_left": 0}
# The ways that walk toward the screen-right, whose leading boot is the right-hand one.
RIGHTWARD = ("right", "up")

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


def two_boots(cel):
    """The two boots of a figure seen from the front, left to right, where their blobs touch: the deepest point
    of the paint is the leading boot, and the run of columns around it that comes nearly as low is all of it;
    the trailing boot is the deepest paint beside that run."""
    alpha = cel[..., 3] > 127
    edge = np.array([np.flatnonzero(column).max() if column.any() else -1 for column in alpha.T])
    deepest, centre = int(edge.max()), int(np.argmax(edge))
    # A boot is at most so wide, which also parts two boots standing side by side.
    reach = (edge >= deepest - 40 * SCALE) & (np.abs(np.arange(len(edge)) - centre) <= 28 * SCALE)
    low = high = centre
    while low > 0 and reach[low - 1]:
        low -= 1
    while high < len(edge) - 1 and reach[high + 1]:
        high += 1
    front = np.arange(low, high + 1)
    front = front[edge[front] >= deepest - 10 * SCALE]
    rest = edge.copy()
    rest[max(0, low - 3):high + 4] = -1
    second, at = int(rest.max()), int(np.argmax(rest))
    beside = np.flatnonzero(rest >= second - 10 * SCALE)
    beside = beside[np.abs(beside - at) <= 30 * SCALE]
    return sorted([(float(front.mean()), deepest), (float(beside.mean()), second)])


def planted(cel, way, rule, near=None):
    """The boot carrying his weight: the leading one at a contact or weight-down key, the lower one at a passing
    key, or the one nearest a place it was already planted on."""
    found = two_boots(cel) if way == "down" else boots(cel)
    if near is not None:
        return min(found, key=lambda boot: math.hypot(boot[0] - near[0], boot[1] - near[1]))
    if rule == "front" and way != "down":
        return found[-1] if way in RIGHTWARD else found[0]
    return max(found, key=lambda boot: boot[1])


def pair_flows(cels, links):
    return {link: (gait.flow(cels[link[0]], cels[link[1]]), gait.flow(cels[link[1]], cels[link[0]])) for link in links}


def tween(cels, flows, i, j, t, held, label):
    if t == 0:
        return cels[i]
    cel, whole, (kept, rip) = gait.inbetween(cels[i], cels[j], *flows[(i, j)], t)
    if not whole:
        held.append(f"{label} (keys {i}→{j}, limbs ×{kept:.2f}, torn {rip:.3f})")
        cel = gait.nudge(cels[i], cels[j], *flows[(i, j)], t)
    # No gait.ground() here: the in-between of two keys painted at different heights stays between them.
    return cel


def bake(keys, scale, centres, lifts):
    cels = [gait.place(key["figure"], scale, centre, lift, across=gait.W) for key, centre, lift in zip(keys, centres, lifts)]
    count = len(cels)
    flows = pair_flows(cels, [(i, (i + 1) % count) for i in range(count)])
    out, held = [], []
    for frame in range(FRAMES):
        phase = frame / FRAMES
        after = next((i for i, at in enumerate(PHASES) if at > phase), count)
        i = after - 1
        end = PHASES[after] if after < count else 1.0
        t = (phase - PHASES[i]) / (end - PHASES[i])
        if t > 0.98:
            out.append(cels[(i + 1) % count])
            continue
        out.append(tween(cels, flows, i, (i + 1) % count, 0 if t < 0.02 else t, held, str(frame)))
    return [gait.unpremultiply(cel) for cel in out], [gait.unpremultiply(cel) for cel in cels], held


def bake_halt(keys, scale, centres, lifts):
    cels = [gait.place(key["figure"], scale, centre, lift, across=gait.W) for key, centre, lift in zip(keys, centres, lifts)]
    flows = pair_flows(cels, [(0, 1), (1, 2), (2, 3)])
    held = []
    out = [tween(cels, flows, k, k + 1, t, held, f"halt {n}") if t else cels[k] for n, (k, t) in enumerate(HALT_CELS)]
    return [gait.unpremultiply(cel) for cel in out], [gait.unpremultiply(cel) for cel in cels], held


def register_halt(keys, scale, walk, way):
    """Centres and lifts that put each halt key's planted boot where the walk has it (see the docstring)."""
    centres = [gait.trunk_centre(key["figure"], False) for key in keys]
    lifts = [key["lift"] for key in keys]
    targets = [planted(walk[0], way, "front"), planted(walk[1], way, "front"), planted(walk[2], way, "low"), None]
    for k in range(4):
        cel = gait.unpremultiply(gait.place(keys[k]["figure"], scale, centres[k], lifts[k], across=gait.W))
        boot = planted(cel, way, "front" if k < 2 else "low", near=targets[k - 1] if k == 3 else None)
        target = targets[k] if k < 3 else targets[2]
        # Move the key by what lies between its planted boot and the walk's: right is a smaller centre, down a smaller lift.
        centres[k] -= (target[0] - boot[0]) / scale
        lifts[k] -= (target[1] - boot[1]) / scale
        if k == 2:
            targets[2] = target
    return centres, lifts


def patched(keys, patch):
    if not patch:
        return keys
    raw, indices = patch
    better = cut(RAW / raw)
    for i in indices:
        keys[i] = better[i]
    return keys


def mirror():
    """Each cell turned over in its place, so that the keys keep their order along the rows."""
    for made, source in MIRRORED.items():
        sheet = Image.open(RAW / source)
        out = Image.new(sheet.mode, sheet.size)
        quarter = sheet.width // 4
        for c in range(4):
            out.paste(sheet.crop((c * quarter, 0, (c + 1) * quarter, sheet.height)).transpose(Image.FLIP_LEFT_RIGHT), (c * quarter, 0))
        out.save(RAW / made)
        print(f"✓ art/raw/{made}, {source} turned over")


def main():
    args = sys.argv[1:]
    if "--mirror" in args:
        mirror()
        return
    sheet_dir = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
    OUT.mkdir(parents=True, exist_ok=True)
    tall = None
    reference = {}
    walks, halts, rows = [], [], []
    layout = {"frames": FRAMES, "columns": COLUMNS, "cellWidth": CELL_W, "cellHeight": CELL_H, "haltFrames": len(HALT_CELS)}
    for name, raw, older_name, older_row, way, halt_raw, patch in VARIANTS:
        one_arm = name.endswith("_one_arm")
        older = older_walk(older_name, older_row)
        lead = LEAD[way]
        keys = patched(cut(RAW / raw), patch)
        keys = keys[lead:] + keys[:lead]
        # The halt sheet's rows start on the sheet's own contacts: the one of the cycle's first key comes first.
        halt_keys = cut(RAW / halt_raw)
        halt_keys = halt_keys[lead:] + halt_keys[:lead]
        figures = gait.match_palette([key["figure"] for key in keys + halt_keys], older)
        for key, figure in zip(keys + halt_keys, figures):
            key["figure"] = figure
        if not one_arm:
            height = float(np.median([key["figure"].shape[0] for key in keys]))
            if tall is None:
                # Sized so that his body covers as much paint as in the departure sheet, one sheet pixel per atlas pixel.
                area = np.mean([(key["figure"][..., 3] > gait.SOLID).sum() for key in keys])
                wanted = np.mean([(figure[..., 3] > gait.SOLID).sum() for figure in older])
                scale = SCALE * (wanted / area) ** 0.5
                tall = height * scale
            else:
                # Every way is the same man, as tall as the first walk, whatever size the older sheet drew him at
                # (the left-hand departure sheet paints him a tenth taller, and the game evens that out).
                scale = tall / height
            # Registered on the trunk, as the infected are, and held at the height the key was painted at.
            reference = {
                "scale": scale,
                "trunk": [key["x"] + gait.trunk_centre(key["figure"], False) for key in keys],
                "bottom": [key["bottom"] + key["lift"] for key in keys],
            }
        scale = reference["scale"]
        # A retouch keeps the two-armed keys' places on the sheet: their trunk and their row baseline.
        centres = [trunk - key["x"] for trunk, key in zip(reference["trunk"], keys)]
        lifts = [base - key["bottom"] for base, key in zip(reference["bottom"], keys)]
        cels, placed, held = bake(keys, scale, centres, lifts)
        Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"walk_{name}.png")
        walks.append(cels)
        rows += [placed, cels[:FRAMES // 2], cels[FRAMES // 2:]]
        print(f"✓ walk_{name}: 8 keys, {FRAMES} cels" + (f"; leaning on a key at cel {', '.join(held)}" if held else ""))

        # Each halt is placed on its own walk's keys: a retouch can shift a figure a little in its cell (the
        # one-armed up-left halt by a dozen pixels), and the planted boot must stay where this walk puts it.
        halt_places = [register_halt(halt_keys[4 * r:4 * r + 4], scale, placed[4 * r:4 * r + 3], way) for r in range(2)]
        for r in range(2):
            h_centres, h_lifts = halt_places[r]
            h_cels, h_placed, h_held = bake_halt(halt_keys[4 * r:4 * r + 4], scale, h_centres, h_lifts)
            halts.append(h_cels)
            rows += [h_cels]
            # How far the planted boot strays over the halt, in atlas pixels: it should not.
            track = [planted(h_placed[0], way, "front"), planted(h_placed[1], way, "front"), planted(h_placed[2], way, "low")]
            track.append(planted(h_placed[3], way, "low", near=track[2]))
            walk_track = [planted(placed[4 * r], way, "front"), planted(placed[4 * r + 1], way, "front"), planted(placed[4 * r + 2], way, "low")]
            stray = max(math.hypot(a[0] - b[0], a[1] - b[1]) for a, b in zip(track, walk_track + [walk_track[2]])) / SCALE
            print(f"  halt row {r}: planted boot within {stray:.1f} px of the walk's" + (f"; leaning at {', '.join(h_held)}" if h_held else ""))
        Image.fromarray(np.concatenate(halts[-2] + halts[-1], axis=1), "RGBA").save(OUT / f"halt_{name}.png")

        if not one_arm:
            # The ground under him is where his standing boot is at the two passing keys (2 and 6). His height is
            # measured on them too.
            passing = [boots(placed[i]) for i in (2, 6)]
            stance = [max(found, key=lambda boot: boot[1]) for found in passing]
            tops = [int(np.flatnonzero((placed[i][..., 3] > 127).any(1)).min()) for i in (2, 6)]
            # The step is how far a planted boot goes back through the cel between two contacts: the leading boot
            # of key 0 to the same boot, trailing, at key 4, and the other way round. Against it the game moves him.
            contacts = [(two_boots if way == "down" else boots)(placed[i]) for i in (0, 4)]
            if any(len(found) != 2 for found in contacts):
                raise ValueError("a contact key does not show two separate boots")
            (a0, b0), (a4, b4) = contacts
            if way == "down":
                # Seen from the front the legs keep their sides: left boot with left boot.
                pairs = [(a0, a4), (b4, b0)]
            else:
                # From three-quarters they cross behind each other: the leading boot is the one ahead of the walk.
                front = (lambda pair: pair[1]) if way in RIGHTWARD else (lambda pair: pair[0])
                back = (lambda pair: pair[0]) if way in RIGHTWARD else (lambda pair: pair[1])
                pairs = [(front((a0, b0)), back((a4, b4))), (front((a4, b4)), back((a0, b0)))]
            step = [float(np.mean([later[i] - first[i] for first, later in pairs])) / SCALE for i in (0, 1)]
            foot = (np.mean([s[0] for s in stance]) / SCALE, np.mean([s[1] for s in stance]) / SCALE)
            layout[way] = {
                "footX": round(float(foot[0]), 1), "footY": round(float(foot[1]), 1),
                "height": round(float(np.mean([foot[1] - top / SCALE for top in tops])), 1),
                "step": [round(step[0], 1), round(step[1], 1)],
            }
            print("  ", way, layout[way], f"heading {math.degrees(math.atan2(-step[1], -step[0])):.0f}°")

    for strips, name in ((walks, "hero_walk"), (halts, "hero_halt")):
        per_row = COLUMNS
        rows_per_strip = math.ceil(len(strips[0]) / per_row)
        atlas = Image.new("RGBA", (COLUMNS * CELL_W, rows_per_strip * len(strips) * CELL_H))
        for v, cels in enumerate(strips):
            for i, cel in enumerate(cels):
                small = Image.fromarray(cel, "RGBA").resize((CELL_W, CELL_H), Image.LANCZOS)
                atlas.paste(small, (i % per_row * CELL_W, (rows_per_strip * v + i // per_row) * CELL_H))
        atlas.save(SPRITES / f"{name}.webp", quality=88, method=5)
        print(f"✓ {name}.webp {atlas.width}x{atlas.height}")
    LAYOUT.write_text(json.dumps(layout, indent=2) + "\n")
    print(f"✓ {LAYOUT.relative_to(ROOT)}")
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        gait.contact_sheet(rows, sheet_dir / "hero_walk.png")


if __name__ == "__main__":
    main()
