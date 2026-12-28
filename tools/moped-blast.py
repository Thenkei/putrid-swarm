"""The moped's explosion, painted cel by cel: the flash swells into a fireball, the fire sinks into its smoke,
and the smoke rises and thins.

    python tools/moped-blast.py guide fire     # art/raw/blast_guide_fire.png: the flash and the fireball, cells between
    python tools/moped-blast.py guide smoke    # art/raw/blast_guide_smoke.png: the last painted fire cel, cells after it
    python tools/moped-blast.py [--sheet <dir>]  # bakes both sheets into src/render/epic-moped-blast-cels.webp

The older blast was three paintings (src/render/epic-moped-blast.webp: flash, fire, smoke, and the scorch) faded into
one another while they grew. The flash and the fireball are the keys of a sheet of eight frames (`blast_fire`, an
`edit:` entry over the guide above), laid on one ground point at the size the game showed them at, and the painter
fills the frames between, ending on a column of smoke; a second sheet (`blast_smoke`) starts on that last frame and
lets the smoke rise and thin away, so it is painted once the first is. The bake keys both sheets, takes each painted frame back to the guide's place by the drift
the painter gave the kept frames, brings it to the palette of the older paintings, puts the older paintings back
untouched, and writes the fifteen cels and their registration (src/render/moped-blast.json).
"""
import importlib.util
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("defense_breaks", ROOT / "tools/defense-breaks.py")
breaks = importlib.util.module_from_spec(spec)
spec.loader.exec_module(breaks)
gait = breaks.gait

RAW = ROOT / "art/raw"
OLD = ROOT / "src/render/epic-moped-blast.webp"
OUT = ROOT / "src/render/epic-moped-blast-cels.webp"
LAYOUT = ROOT / "src/render/moped-blast.json"

CELL_W, CELL_H = 384, 512
COLS, ROWS = 4, 2
FOOT = (160, 472)           # where every frame stands on the ground in a guide cell
OLD_CEL = 384
OLD_FEET = [(188, 346), (177, 352), (128, 354)]   # blastFeet in src/render/moped.ts
# The size each older painting had on screen at its height, relative to the fireball (moped.ts: .42–.74, .49–.88, .55–.76).
OLD_SCALE = [0.68, 1.0, 0.8]
OUT_SCALE = 0.5             # the baked cels, against the guide

SHEETS = {
    # name: {cell index: older cel}, and for the smoke the last fire frame it starts on
    "fire": {0: 0, 3: 1},
    # The older smoke painting is smaller than the column the fire ends on: the smoke is painted from that column alone.
    "smoke": {},
}


def older(cel):
    sheet = np.asarray(Image.open(OLD).convert("RGBA")).astype(np.float32)
    return sheet[(cel // 2) * OLD_CEL:(cel // 2 + 1) * OLD_CEL, (cel % 2) * OLD_CEL:(cel % 2 + 1) * OLD_CEL].copy()


def older_cell(cel):
    k = OLD_SCALE[cel]
    fx, fy = OLD_FEET[cel]
    m = np.array([[k, 0, FOOT[0] - k * fx], [0, k, FOOT[1] - k * fy]])
    return breaks.warp(older(cel), m, (CELL_W, CELL_H))


def cut(sheet):
    return [sheet[(i // COLS) * CELL_H:(i // COLS + 1) * CELL_H, (i % COLS) * CELL_W:(i % COLS + 1) * CELL_W].copy() for i in range(COLS * ROWS)]


def key_smoke(path, size):
    """The sheet with its magenta taken out as a backdrop seen through the smoke, not as a colour to cut.

    The painter lays thin smoke over the magenta, which tints it pink. Where a pixel is the smoke's colour mixed
    with the backdrop, min(r, b) - g grows with the share of backdrop (it is nil on any grey, brown or flame
    colour), so that share is the pixel's transparency, and taking the backdrop's part out gives back its grey."""
    image = Image.open(path).convert("RGB")
    if image.size != size:
        image = image.resize(size, Image.LANCZOS)
    rgb = np.asarray(image).astype(np.float32)
    border = np.concatenate([rgb[:8].reshape(-1, 3), rgb[-8:].reshape(-1, 3), rgb[:, :8].reshape(-1, 3), rgb[:, -8:].reshape(-1, 3)])
    backdrop = np.median(border, axis=0)
    reach = min(backdrop[0], backdrop[2]) - backdrop[1]
    share = np.clip((np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]) / reach, 0, 1)
    alpha = 1 - share
    # Specks of near backdrop are dropped; the faintest wisp keeps a fifth of its ink.
    alpha = np.where(alpha < 0.06, 0, alpha)
    colour = np.divide(rgb - share[..., None] * backdrop, alpha[..., None], out=np.zeros_like(rgb), where=alpha[..., None] > 1e-3)
    return np.dstack([np.clip(colour, 0, 255), alpha * 255]).astype(np.float32)


def unpink(figure):
    """The painter's thin smoke keeps a mauve cast after the backdrop is taken out. Smoke and flame lean toward
    yellow (b* above a* in Lab); where a pixel leans toward magenta instead, its red is brought down to the warm
    grey of the older paintings."""
    lab = cv2.cvtColor(np.ascontiguousarray(figure[..., :3] / 255), cv2.COLOR_RGB2Lab)
    a, b = lab[..., 1], lab[..., 2]
    pink = a > b * 0.6 + 2
    lab[..., 1] = np.where(pink, np.clip(b, 0, None) * 0.6 + 2, a)
    lab[..., 2] = np.where(pink, np.maximum(b, 6), b)
    rgb = cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2RGB)
    return np.dstack([np.clip(rgb * 255, 0, 255), figure[..., 3]]).astype(np.float32)


def painted(name):
    return [unpink(breaks.clean(c, 30)) for c in cut(key_smoke(RAW / f"blast_{name}.png", (COLS * CELL_W, ROWS * CELL_H)))]


def guide_cells(name, fire_cels=None):
    cells = [np.zeros((CELL_H, CELL_W, 4), np.float32) for _ in range(COLS * ROWS)]
    for i, cel in SHEETS[name].items():
        cells[i] = older_cell(cel)
    if name == "smoke":
        cells[0] = fire_cels[-1] if fire_cels is not None else register("fire")[-1]
    return cells


def guide(name):
    breaks.on_magenta(breaks.sheet(guide_cells(name), COLS, CELL_W, CELL_H)).save(RAW / f"blast_guide_{name}.png")
    print(f"✓ blast_guide_{name}.png")


def register(name, fire_cels=None):
    """The cels of one sheet in guide cell space: kept frames as laid in the guide, new ones moved by the painter's drift."""
    cells = painted(name)
    guides = guide_cells(name, fire_cels)
    kept = sorted(SHEETS[name]) + ([0] if name == "smoke" else [])
    kept = sorted(set(kept))
    fits = {i: breaks.fit(cells[i], guides[i]) for i in kept}
    for i, (k, t) in fits.items():
        print(f"  {name} kept {i + 1}: painter's scale ×{1 / k:.3f}, drift {np.round(t, 1).tolist()}")
    source = gait.lab_stats([cells[i] for i in kept])
    target = gait.lab_stats([guides[i] for i in kept])
    out = []
    for i, cell in enumerate(cells):
        if i in kept:
            out.append(guides[i])
            continue
        before = [k for k in kept if k < i]
        after = [k for k in kept if k > i]
        if before and after:
            b, a = before[-1], after[0]
            w = (i - b) / (a - b)
            k = fits[b][0] * (1 - w) + fits[a][0] * w
            t = fits[b][1] * (1 - w) + fits[a][1] * w
        else:
            k, t = fits[(before or after)[-1 if before else 0]]
        m = np.array([[k, 0, t[0]], [0, k, t[1]]])
        out.append(breaks.warp(breaks.recolour(cell, source, target), m, (CELL_W, CELL_H)))
    return out


def bake(sheet_dir):
    fire = register("fire")
    smoke = register("smoke", fire)
    cels = fire + smoke[1:]
    w, h = round(CELL_W * OUT_SCALE), round(CELL_H * OUT_SCALE)
    small = [breaks.warp(c, np.array([[OUT_SCALE, 0, 0], [0, OUT_SCALE, 0]]), (w, h)) for c in cels]
    columns = 5
    rows = math.ceil(len(small) / columns)
    atlas = np.zeros((rows * h, columns * w, 4), np.float32)
    for i, cel in enumerate(small):
        atlas[(i // columns) * h:(i // columns + 1) * h, (i % columns) * w:(i % columns + 1) * w] = cel
    Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), "RGBA").save(OUT, quality=88, method=5)
    print(f"✓ {OUT.relative_to(ROOT)} {columns * w}x{rows * h}")
    # A cel's width on screen against the fireball's: the older fire painting's 384 pixels fill `fireWidth` of it.
    LAYOUT.write_text(json.dumps({
        "frames": len(small), "columns": columns, "cellW": w, "cellH": h,
        "footX": FOOT[0] * OUT_SCALE, "footY": FOOT[1] * OUT_SCALE,
        "fireCel": OLD_CEL * OUT_SCALE,
    }, indent=2) + "\n")
    print(f"✓ {LAYOUT.relative_to(ROOT)}")
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        gait.contact_sheet([[np.clip(c, 0, 255).astype(np.uint8) for c in small[:8]], [np.clip(c, 0, 255).astype(np.uint8) for c in small[8:]] + [np.zeros_like(small[0], dtype=np.uint8)]], sheet_dir / "moped_blast.png")


if __name__ == "__main__":
    args = sys.argv[1:]
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = Path(args[at + 1])
        del args[at:at + 2]
    if args and args[0] == "guide":
        guide(args[1])
    else:
        bake(sheet_dir)
