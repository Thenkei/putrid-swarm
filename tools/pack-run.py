"""Bake the run and the prowl of the adult wolves of the sixth night into the sheets the game reads.

    python tools/pack-run.py --ref                     # art/raw/epic_wolf_ref.png, the reference attached to the key sheets
    python tools/pack-run.py [run|walk ...] [--sheet DIR]  # public/assets/sprites/epic_wolf_run.webp, epic_wolf_walk.webp

The pack's two parents share one painting (the top row of public/assets/sprites/epic_pack_art.webp:
standing, sniffing, crouched to spring), so they share one run. Its sixteen painted figures
(art/raw/gait_epic_wolf.png for the keys, art/raw/gait_epic_wolf_mid.png for the frames between them,
see tools/art-manifest.mjs) go through the bake of tools/gait-inbetween.py, sized and coloured after
the three older paintings, on a cel large enough for a grown wolf at the resolution of those paintings.

The tool also measures how far the body travels over one cycle while a paw is planted, so that
`WOLF_RUN.stride` in src/render/moon-pack.ts can drive the cels by the distance covered: at that
rate the planted paw stays where it touched down.

Slower than a run they prowl: eight painted walk keys (art/raw/gait_epic_wolf_walk.png), whose
in-betweens the bake draws by optical flow as it does for the walkers of the yard; `WOLF_WALK.stride`
is measured the same way.
"""
import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("gait_inbetween", ROOT / "tools/gait-inbetween.py")
gait = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gait)

PACK = gait.SPRITES / "epic_pack_art.webp"
REF = gait.RAW / "epic_wolf_ref.png"
# Each cycle: its painted keys, the painted frames between them if any, how much of a painted flight is kept,
# the sheet it is laid into and the strip kept beside the other gaits.
CYCLES = {
    "run": {"keys": gait.RAW / "gait_epic_wolf.png", "mids": gait.RAW / "gait_epic_wolf_mid.png", "airborne": 0.5,
            "target": "epic_wolf_run", "strip": "wolf_side"},
    "walk": {"keys": gait.RAW / "gait_epic_wolf_walk.png", "mids": None, "airborne": 0,
             "target": "epic_wolf_walk", "strip": "wolf_walk"},
}
# The adults stand in the top row of the pack sheet, one 384 × 534 cell each, feet on row 491.
ADULT_CELL = (384, 534)
# Eight keys, evenly spaced, as the runner's (src/render/mob-cycles/runner.json); painted in-betweens fall halfway.
PHASES = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]
FRAMES, COLUMNS = 16, 8
# One pixel of the older paintings becomes half a pixel of a sheet cel, as for the cub.
OLDER_SCALE = 0.5
# The cel, in sheet pixels: room for a grown wolf at full stretch.
CEL_W, CEL_H, INSET = 320, 224, 4


def older_adults():
    pack = np.asarray(Image.open(PACK).convert("RGBA")).astype(np.float32)
    figures = []
    for i in range(3):
        cel = pack[:ADULT_CELL[1], i * ADULT_CELL[0]:(i + 1) * ADULT_CELL[0]]
        filled = np.argwhere(cel[..., 3] > gait.SOLID)
        (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
        figures.append(cel[top:bottom, left:right])
    return figures


def write_reference():
    """The three adults on a plain white ground, side by side, as the cub's reference was made."""
    pack = Image.open(PACK).convert("RGBA").crop((0, 0, 3 * ADULT_CELL[0], ADULT_CELL[1]))
    ground = Image.new("RGB", pack.size, (255, 255, 255))
    ground.paste(pack, (0, 0), pack)
    ground.save(REF)
    print(f"✓ {REF.relative_to(ROOT)} {ground.width}x{ground.height}")


def contacts(cel):
    """The spans of ink resting on the ground line, one per paw down."""
    columns = np.flatnonzero((cel[gait.GROUND - 3 * gait.SCALE:gait.GROUND, :, 3] > 127).any(0))
    if len(columns) < 4:
        return []
    breaks = np.flatnonzero(np.diff(columns) > 3 * gait.SCALE)
    return [(int(a[0]), int(a[-1])) for a in np.split(columns, breaks + 1) if len(a) >= 4]


def stance_speed(cels):
    """Pixels the body moves forward per cel while a paw is on the ground. A painted sprint does not keep
    a planted paw still from one figure to the next, so this is measured over each whole stance: from the
    cel where the toes reach furthest forward to the last cel still touching the ground, the toes' way back
    divided by the cels it took."""
    toes = [max(hi for _, hi in spans) if spans else None for spans in map(contacts, cels)]
    count, stances = len(cels), []
    start = next(i for i in range(count) if toes[i] is None)
    run = []
    for k in range(1, count + 1):
        i = (start + k) % count
        if toes[i] is not None:
            run.append(i)
            continue
        if len(run) >= 3:
            first = max(range(len(run)), key=lambda j: toes[run[j]])
            if len(run) - 1 - first >= 2:
                stances.append((toes[run[first]] - toes[run[-1]]) / (len(run) - 1 - first))
        run = []
    return float(np.mean(stances)) if stances else 0.0, toes


def step_speed(cels):
    """The same for a walk, which always has a paw down. Its painted paws creep back unevenly from one figure
    to the next, but its footprints are a step apart: while both paws are down, the toes of the one in front
    are a step ahead of the other's. Two steps make a cycle."""
    spans = [contacts(cel) for cel in cels]
    steps = [spans_[-1][1] - spans_[0][1] for spans_ in spans if len(spans_) >= 2]
    return 2 * float(np.median(steps)) / len(cels) if steps else 0.0, steps


def bake(name):
    cycle = CYCLES[name]
    # The bake reads the cel's height and ground line from its module at call time; its width is an argument.
    width, height = CEL_W * gait.SCALE, CEL_H * gait.SCALE
    gait.H, gait.GROUND = height, height - INSET * gait.SCALE
    older = older_adults()
    mids = cycle["mids"] if cycle["mids"] and cycle["mids"].exists() else None
    cels, keys, held = gait.bake(cycle["keys"], PHASES, list(range(8)), older, OLDER_SCALE, "trunk",
                                 airborne=cycle["airborne"], hold=bool(mids), frames=FRAMES, width=width, mids=mids)
    strip = Image.fromarray(np.concatenate(cels, axis=1), "RGBA")
    gait.OUT.mkdir(parents=True, exist_ok=True)
    strip.save(gait.OUT / f"{cycle['strip']}.png")
    sheet = Image.new("RGBA", (COLUMNS * CEL_W, FRAMES // COLUMNS * CEL_H))
    for i in range(FRAMES):
        cel = strip.crop((i * width, 0, (i + 1) * width, height)).resize((CEL_W, CEL_H), Image.LANCZOS)
        sheet.paste(cel, (i % COLUMNS * CEL_W, i // COLUMNS * CEL_H))
    sheet.save(gait.SPRITES / f"{cycle['target']}.webp", quality=88, method=5)
    # The art processor keeps the entries it finds in the manifest: this one is written here, in its format.
    listing = gait.SPRITES.parent / "manifest.json"
    manifest = json.loads(listing.read_text())
    manifest[cycle["target"]] = {"file": f"sprites/{cycle['target']}.webp", "w": sheet.width, "h": sheet.height}
    listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))

    floats = [c.astype(np.float32) for c in cels]
    speed, seen = step_speed(floats) if name == "walk" else stance_speed(floats)
    # Sheet pixels per cycle; the game turns them into the units it draws the older paintings in.
    stride = speed * FRAMES / gait.SCALE
    # The crouched painting is the one the run takes over from: where its trunk stands, in the units the game draws it in.
    pack = np.asarray(Image.open(PACK).convert("RGBA")).astype(np.float32)
    crouched = pack[:ADULT_CELL[1], 2 * ADULT_CELL[0]:3 * ADULT_CELL[0]]
    trunk = -58 + gait.trunk_centre(crouched[np.flatnonzero((crouched[..., 3] > gait.SOLID).any(1))], False) * 0.3
    print(f"✓ wolf {name}: {len(keys)} painted figures, {len(cels)} cels" + (f"; leaning on a key at cel {', '.join(held)}" if held else ""))
    print(f"  on the ground per cel: {seen}")
    print(f"  planted paw moves back {speed:.1f} bake px per cel")
    print(f"  stride {stride:.0f} sheet px per cycle; sheet {sheet.width}x{sheet.height}, cel {CEL_W}x{CEL_H}, ground {CEL_H - INSET}")
    print(f"  crouched painting: trunk {trunk:.1f} units from its drawing origin; a sheet pixel is {0.3 / OLDER_SCALE:.2f} units, a cycle {stride * 0.3 / OLDER_SCALE:.0f}")
    return keys, cels


def main():
    args = sys.argv[1:]
    if "--ref" in args:
        write_reference()
        return
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = Path(args[at + 1])
        del args[at:at + 2]
    for name in args or list(CYCLES):
        keys, cels = bake(name)
        if sheet_dir:
            sheet_dir.mkdir(parents=True, exist_ok=True)
            gait.contact_sheet([keys[:8], keys[8:], cels[:8], cels[8:]] if len(keys) > 8 else [keys, cels[:8], cels[8:]], sheet_dir / f"wolf_{name}.png")


if __name__ == "__main__":
    main()
