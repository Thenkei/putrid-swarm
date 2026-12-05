"""Bake the run of the adult wolves of the sixth night into the sheet the game reads.

    python tools/pack-run.py --ref          # art/raw/epic_wolf_ref.png, the reference attached to the key sheets
    python tools/pack-run.py [--sheet DIR]  # public/assets/sprites/epic_wolf_run.webp

The pack's two parents share one painting (the top row of public/assets/sprites/epic_pack_art.webp:
standing, sniffing, crouched to spring), so they share one run. Its sixteen painted figures
(art/raw/gait_epic_wolf.png for the keys, art/raw/gait_epic_wolf_mid.png for the frames between them,
see tools/art-manifest.mjs) go through the bake of tools/gait-inbetween.py, sized and coloured after
the three older paintings, on a cel large enough for a grown wolf at the resolution of those paintings.

The tool also measures how far the body travels over one cycle while a paw is planted, so that
`WOLF_RUN.stride` in src/render/moon-pack.ts can drive the cels by the distance covered: at that
rate the planted paw stays where it touched down.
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
KEYS = gait.RAW / "gait_epic_wolf.png"
MIDS = gait.RAW / "gait_epic_wolf_mid.png"
TARGET = gait.SPRITES / "epic_wolf_run.webp"
# The adults stand in the top row of the pack sheet, one 384 × 534 cell each, feet on row 491.
ADULT_CELL = (384, 534)
# A sprint's eight keys, as the runner's (src/render/mob-cycles/runner.json); the painted in-betweens fall halfway.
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


def planted_speed(cels):
    """Pixels the body moves forward per cel while a paw is on the ground. A painted sprint does not keep
    a planted paw still from one figure to the next, so this is measured over each whole stance: from the
    cel where the toes reach furthest forward to the last cel still touching the ground, the toes' way back
    divided by the cels it took."""
    rows = slice(gait.GROUND - 3 * gait.SCALE, gait.GROUND)
    toes = []
    for cel in cels:
        columns = np.flatnonzero((cel[rows, :, 3] > 127).any(0))
        toes.append(int(columns.max()) if len(columns) >= 4 else None)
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
                stances.append(((toes[run[first]] - toes[run[-1]]) / (len(run) - 1 - first), run[first:]))
        run = []
    return float(np.mean([speed for speed, _ in stances])) if stances else 0.0, stances, toes


def bake():
    # The bake reads the cel's height and ground line from its module at call time; its width is an argument.
    width, height = CEL_W * gait.SCALE, CEL_H * gait.SCALE
    gait.H, gait.GROUND = height, height - INSET * gait.SCALE
    older = older_adults()
    mids = MIDS if MIDS.exists() else None
    cels, keys, held = gait.bake(KEYS, PHASES, list(range(8)), older, OLDER_SCALE, "trunk",
                                 airborne=0.5, hold=bool(mids), frames=FRAMES, width=width, mids=mids)
    strip = Image.fromarray(np.concatenate(cels, axis=1), "RGBA")
    gait.OUT.mkdir(parents=True, exist_ok=True)
    strip.save(gait.OUT / "wolf_side.png")
    sheet = Image.new("RGBA", (COLUMNS * CEL_W, FRAMES // COLUMNS * CEL_H))
    for i in range(FRAMES):
        cel = strip.crop((i * width, 0, (i + 1) * width, height)).resize((CEL_W, CEL_H), Image.LANCZOS)
        sheet.paste(cel, (i % COLUMNS * CEL_W, i // COLUMNS * CEL_H))
    sheet.save(TARGET, quality=88, method=5)
    # The art processor keeps the entries it finds in the manifest: this one is written here, in its format.
    listing = gait.SPRITES.parent / "manifest.json"
    manifest = json.loads(listing.read_text())
    manifest["epic_wolf_run"] = {"file": "sprites/epic_wolf_run.webp", "w": sheet.width, "h": sheet.height}
    listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))

    speed, stances, toes = planted_speed([c.astype(np.float32) for c in cels])
    # Sheet pixels per cycle; the game turns them into the units it draws the older paintings in.
    stride = speed * FRAMES / gait.SCALE
    # The crouched painting is the one the run takes over from: where its trunk stands, in the units the game draws it in.
    pack = np.asarray(Image.open(PACK).convert("RGBA")).astype(np.float32)
    crouched = pack[:ADULT_CELL[1], 2 * ADULT_CELL[0]:3 * ADULT_CELL[0]]
    trunk = -58 + gait.trunk_centre(crouched[np.flatnonzero((crouched[..., 3] > gait.SOLID).any(1))], False) * 0.3
    print(f"✓ wolf: {len(keys)} painted figures, {len(cels)} cels" + (f"; leaning on a key at cel {', '.join(held)}" if held else ""))
    print(f"  toes on the ground per cel: {', '.join('-' if t is None else str(t) for t in toes)}")
    print(f"  planted paw moves back {speed:.1f} bake px per cel (stances {', '.join(f'{v:.0f} over cels {c}' for v, c in stances)})")
    print(f"  stride {stride:.0f} sheet px per cycle; sheet {sheet.width}x{sheet.height}, cel {CEL_W}x{CEL_H}, ground {CEL_H - INSET}")
    print(f"  crouched painting: trunk {trunk:.1f} units from its drawing origin; a sheet pixel is {0.3 / OLDER_SCALE:.2f} units, a cycle {stride * 0.3 / OLDER_SCALE:.0f}")
    return keys, cels


def main():
    args = sys.argv[1:]
    if "--ref" in args:
        write_reference()
        return
    sheet_dir = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
    keys, cels = bake()
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        gait.contact_sheet([keys[:8], keys[8:], cels[:8], cels[8:]], sheet_dir / "wolf.png")


if __name__ == "__main__":
    main()
