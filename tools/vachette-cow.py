"""The heifer of la Vachette (the fairground course behind the grocery) on painted cels.

    python tools/vachette-cow.py ref               # art/raw/vachette_cow_ref.png: her older painting on magenta
    python tools/vachette-cow.py guide             # art/raw/vachette_cow_<walk|walk_mid|halt>_guide.png
    python tools/vachette-cow.py [--sheet DIR]     # bake art/cels/vachette/cow.png and src/render/vachette-cow.json

Needs Python with NumPy, Pillow and OpenCV (it keys and cuts with the functions of tools/gait-inbetween.py).

Her older painting (art/raw/vachette_cow.png, the `vachette_cow` atlas) is one trotting pose that the course
slid across the arena. `ref` lays it on magenta for the painter: `gait_vachette_cow` is a walk painted after it.
Painted from scratch, that walk keeps the legs nearer the viewer in one spread stance and steps with the far
ones only, and its hooves do not go back under the body; it is kept for its first key's body alone.

`guide` lays that body, cut at the belly, in the cells of three sheets and draws her legs as plain strokes where a
walk puts them (`LEGS`): the walk's eight keys, the eight moments between them, and her halts (below). The
`gait_vachette_cow_walk`, `gait_vachette_cow_walk_mid` and `vachette_cow_halt` entries have the painter repaint
the legs along the strokes. Every cel is then a painting: the moments between two keys are too far apart for an
optical-flow in-between, a far leg folding through a near one.

A cow walks in the lateral sequence (near hind, near fore, far hind, far fore), each hoof on the ground for two
thirds of the cycle. A planted hoof goes back under the body at an even pace, so the walk's 16 cels move the
body by even steps. The bake keys and cuts the three sheets, colours them like the older painting, sizes them to
it, registers them on the trunk (the band between the crest and the belly, legs left out) and on one ground
line, then measures from each walk cel to the next how far back the hooves on the ground go (`steps`, in pixels
of a cel): `src/scenes/scavenge.ts` moves her by exactly that much from one cel to the next, so a planted hoof
never slides.

She halts from the cels where only one leg is in the air and it has just lifted (0, 4, 8 and 12): that leg comes
down under its hip or shoulder in two cels (`halt`: the moment between, then her standing), the three others
staying where they are planted. She sets off by the same two cels backwards. The bake checks that the planted
hooves of each halt hold still on the walk cel it leaves.

It writes the cels (a grid of 4 by 6 of 450 x 300, the 16 walk cels then the 4 halfway and the 4 standing cels;
the `vachette_cow_cels` atlas, `node tools/process-art.mjs --only vachette_cow_cels`) and their registration.
"""
import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
OLDER = RAW / "vachette_cow.png"
OUT = ROOT / "art/cels/vachette"
LAYOUT = ROOT / "src/render/vachette-cow.json"

spec = importlib.util.spec_from_file_location("gait_inbetween", ROOT / "tools/gait-inbetween.py")
gi = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gi)

# The older painting is shipped 450 pixels wide (the `vachette_cow` atlas) and the arena draws it 23 % of its
# width. A cel is as large as that picture, the figure the size it was, its hooves on the row the older hooves
# stood on. The bake works at twice that size and the cels are brought down at the end.
ATLAS_W, ATLAS_H = 450, 300
SCALE = 2
W, H = ATLAS_W * SCALE, ATLAS_H * SCALE
WALK = 16
ENTRIES = (0, 4, 8, 12)
COLUMNS = 4

# The guides, in pixels of the first painted key (about 360 by 216, its ground at its foot). Each leg turns about
# a pivot inside the body (hip or shoulder): two segments meeting at a hock bent back or a knee bent forward.
LEGS = (  # (name, pivot x, pivot y, upper length, lower length, joint bends forward, phase at touch-down, near)
    ("far fore", 210, 88, 80, 58, True, 0.75, False),
    ("far hind", 88, 70, 92, 64, False, 0.5, False),
    ("near fore", 200, 88, 80, 58, True, 0.25, True),
    ("near hind", 80, 70, 92, 64, False, 0.0, True),
)
STANCE = 0.65  # share of the cycle a hoof is on the ground
REACH = 50     # how far a planted hoof goes either side of the middle of its stance
LIFT = 24      # how high a hoof swings
BELLY = 128    # where the guide cuts the body
CELL = (384, 512)


def older():
    """The older painting as float RGBA, cut to its figure, the factor that brings it to atlas size, and its ground."""
    figure = np.asarray(Image.open(OLDER).convert("RGBA")).astype(np.float32)
    filled = np.argwhere(figure[..., 3] > gi.SOLID)
    (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
    return figure[top:bottom, left:right], ATLAS_W / figure.shape[1], bottom / figure.shape[0]


def ref():
    """Her older painting over flat magenta, at the size it was painted: what the painter is shown."""
    figure = np.asarray(Image.open(OLDER).convert("RGBA")).astype(np.float32)
    alpha = figure[..., 3:] / 255
    sheet = figure[..., :3] * alpha + np.array([255, 0, 255], np.float32) * (1 - alpha)
    Image.fromarray(sheet.astype(np.uint8), "RGB").save(RAW / "vachette_cow_ref.png")
    print("vachette-cow: wrote art/raw/vachette_cow_ref.png")


def walk_hoof(leg, phase):
    """Where a leg's hoof is at a phase of the walk, in pixels of the key, and how high: planted or swinging."""
    _, px, _, _, _, _, down, _ = leg
    p = (phase - down) % 1.0
    middle = px - 6
    if p < STANCE:
        return middle + REACH * (1 - 2 * p / STANCE), 0.0
    s = (p - STANCE) / (1 - STANCE)
    return middle - REACH + 2 * REACH * (3 * s * s - 2 * s ** 3), LIFT * np.sin(np.pi * s) ** 1.2


def walk_pose(phase):
    return [walk_hoof(leg, phase) for leg in LEGS]


def halt_pose(entry, t):
    """From the walk cel `entry`, the leg in the air coming down under its pivot (`t` of the way), the others planted."""
    pose = walk_pose(entry / WALK)
    for i, (leg, (x, lift)) in enumerate(zip(LEGS, pose)):
        if lift > 0:
            target = leg[1] - 6
            pose[i] = (x + (target - x) * t, lift * (1 - t) + (7 if 0 < t < 1 else 0))
    return pose


def leg_points(leg, hoof, ground):
    """Pivot, joint and hoof of a leg reaching a hoof position."""
    _, px, py, upper, lower, forward, _, _ = leg
    hx, lift = hoof
    hy = ground - 4 - lift
    dx, dy = hx - px, hy - py
    length = np.hypot(dx, dy)
    reach = min(length, upper + lower - 0.5)
    along = (upper ** 2 - lower ** 2 + reach ** 2) / (2 * reach)
    out = np.sqrt(max(0.0, upper ** 2 - along ** 2))
    ux, uy = dx / length, dy / length
    nx, ny = -uy, ux
    if nx < 0:
        nx, ny = -nx, -ny
    side = 1 if forward else -1
    return (px, py), (px + ux * along + side * nx * out, py + uy * along + side * ny * out), (hx, hy)


def draw_guide(poses, name):
    """Eight cells of the first painted key's body, cut at the belly, with the legs of each pose as strokes."""
    keys, _ = gi.cut_keys(RAW / "gait_vachette_cow.png", 4, 2)
    body = keys[0].copy()
    height, width = body.shape[:2]
    body[BELLY:, :, 3] = 0
    flank = body.copy()
    flank[104:, :, 3] = 0
    sheet = Image.new("RGB", (1536, 1024), (255, 0, 255))
    for k, pose in enumerate(poses):
        left = (k % 4) * CELL[0] + (CELL[0] - width) // 2
        top = (k // 4) * CELL[1] + 150
        layer = Image.new("RGBA", sheet.size, (0, 0, 0, 0))
        draw = ImageDraw.Draw(layer)

        def stroke(i):
            leg = LEGS[i]
            points = [(left + x, top + y) for x, y in leg_points(leg, pose[i], height)]
            fill, line = ((214, 182, 136), (58, 36, 22)) if leg[7] else ((120, 78, 48), (40, 24, 14))
            draw.line(points, fill=line, width=17, joint="curve")
            draw.line(points, fill=fill, width=11, joint="curve")
            hx, hy = points[-1]
            draw.polygon([(hx - 9, hy - 6), (hx + 10, hy - 6), (hx + 13, hy + 4), (hx - 9, hy + 4)], fill=(52, 34, 26), outline=(20, 12, 8))
        stroke(0)
        stroke(1)
        layer.alpha_composite(Image.fromarray(body.astype(np.uint8), "RGBA"), (left, top))
        stroke(2)
        stroke(3)
        # The near legs come out of the flank: the body is laid back over their tops.
        layer.alpha_composite(Image.fromarray(flank.astype(np.uint8), "RGBA"), (left, top))
        sheet.paste(layer, (0, 0), layer)
    sheet.save(RAW / f"vachette_cow_{name}_guide.png")
    print(f"vachette-cow: wrote art/raw/vachette_cow_{name}_guide.png")


def guide():
    draw_guide([walk_pose(2 * k / WALK) for k in range(8)], "walk")
    draw_guide([walk_pose((2 * k + 1) / WALK) for k in range(8)], "walk_mid")
    draw_guide([halt_pose(entry, 0.5) for entry in ENTRIES] + [halt_pose(entry, 1.0) for entry in ENTRIES], "halt")


def trunk_band(figure):
    """The rows of the back and the flank: below the ragged crest, above the belly, where no leg is."""
    rows = np.flatnonzero((figure[..., 3] > gi.SOLID).any(1))
    top, bottom = rows.min(), rows.max()
    return figure[top + round(0.15 * (bottom - top)):top + round(0.5 * (bottom - top)), :, 3] > gi.SOLID


def trunk_centres(keys):
    """The column of each key that lays its trunk best over the first key's: the body then holds still on the
    cel while the legs swing under it. The head and the tail are a small part of that band."""
    first = trunk_band(keys[0]).sum(0).astype(np.float32)
    columns = np.flatnonzero(first)
    centre = (columns.min() + columns.max() + 1) / 2
    centres = []
    for figure in keys:
        profile = trunk_band(figure).sum(0).astype(np.float32)
        best, shift = -1.0, 0
        for d in range(-len(first) // 4, len(first) // 4):
            a = first[max(0, d):]
            b = profile[max(0, -d):]
            n = min(len(a), len(b))
            score = float(np.minimum(a[:n], b[:n]).sum())
            if score > best:
                best, shift = score, d
        centres.append(centre - shift)
    return centres


# Every cell of the guides holds the same body, but the painter repaints it each time: the patches of her coat and
# the mottling on her hip move a little from one cel to the next and the coat boils. Above the legs (the guides
# draw them from under the flank), every cel takes the body of the first, faded into its own over a band.
LOCK = (0.38, 0.47)  # of the figure's height from the top of the first cel: all the first's above, all its own below
# The head hangs lower than the flank, ahead of the forelegs: there the first cel's reaches further down, so no
# face is ever made of two.
HEAD = (0.76, 0.80, 0.56, 0.64)  # from and to of the figure's width, then the band of its height as LOCK


def lock_body(cels):
    master = cels[0]
    alpha = master[..., 3] > gi.SOLID
    rows, columns = np.flatnonzero(alpha.any(1)), np.flatnonzero(alpha.any(0))
    top, left, width = rows.min(), columns.min(), columns.max() - columns.min()
    height = gi.GROUND - top
    y = np.arange(H, dtype=np.float32)[:, None]
    x = np.arange(W, dtype=np.float32)[None, :]
    band = lambda lo, hi: np.clip((top + hi * height - y) / ((hi - lo) * height), 0, 1)
    ahead = np.clip((x - left - HEAD[0] * width) / ((HEAD[1] - HEAD[0]) * width), 0, 1)
    weight = np.maximum(band(*LOCK), band(*HEAD[2:]) * ahead)[..., None]
    # Premultiplied, so the outline of one fades into the other's without a halo.
    return [master * weight + cel * (1 - weight) for cel in cels]


def contacts(cel):
    """The columns where a cel touches the ground: opaque ink on the last rows above the ground line."""
    return (cel[gi.GROUND - 6 * SCALE:gi.GROUND, :, 3] > 160).any(0)


def sweep(a, b, window=40 * SCALE):
    """How far back the hooves on the ground go from cel `a` to cel `b`, in pixels of the bake, and the share of
    the contacts that shift agrees on. Three hooves are down at a time, so most of them agree."""
    ca, cb = contacts(a), contacts(b)
    best, shift = -1, 0
    for d in range(-window, window // 4):
        score = int((ca[max(0, -d):W - max(0, d)] & cb[max(0, d):W - max(0, -d)]).sum())
        if score > best or (score == best and abs(d) < abs(shift)):
            best, shift = score, d
    return -shift, best / max(1, min(ca.sum(), cb.sum()))


def bake():
    older_figure, atlas_scale, ground_at = older()
    gi.H, gi.GROUND = H, round(H * ground_at)
    keys = gi.cut_keys(RAW / "gait_vachette_cow_walk.png", 4, 2)[0]
    mids = gi.cut_keys(RAW / "gait_vachette_cow_walk_mid.png", 4, 2)[0]
    halts = gi.cut_keys(RAW / "vachette_cow_halt.png", 4, 2)[0]
    # Each sheet came out a little warmer or cooler than the others: each is brought to the older painting's
    # palette on its own, or the walk would flicker between its keys and the moments between them.
    keys, mids, halts = (gi.match_palette(sheet, [older_figure]) for sheet in (keys, mids, halts))
    walk = [figure for pair in zip(keys, mids) for figure in pair]
    figures = walk + halts
    inked = lambda figure: float((figure[..., 3] > gi.SOLID).sum())
    # Sized after the older painting by ink area: the same body at the same scale.
    wanted = inked(older_figure) * (atlas_scale * SCALE) ** 2
    scale = (wanted / np.mean([inked(figure) for figure in figures[:WALK]])) ** 0.5
    cels = lock_body([gi.place(figure, scale, centre, 0, W) for figure, centre in zip(figures, trunk_centres(figures))])
    steps, agree = zip(*(sweep(cels[i], cels[(i + 1) % WALK]) for i in range(WALK)))
    print(f"vachette-cow: hoof travel per walk cel (bake px) {list(steps)}, contacts agreeing {[round(a, 2) for a in agree]}")
    for n, entry in enumerate(ENTRIES):
        held = [sweep(cels[entry], cels[WALK + n]), sweep(cels[WALK + n], cels[WALK + 4 + n])]
        print(f"  halt from cel {entry}: planted hooves move {[s for s, _ in held]} px (agreeing {[round(a, 2) for _, a in held]})")
    return [gi.unpremultiply(cel) for cel in cels], list(steps)


def write(cels, steps, sheet_dir=None):
    OUT.mkdir(parents=True, exist_ok=True)
    rows = -(-len(cels) // COLUMNS)
    grid = Image.new("RGBA", (COLUMNS * ATLAS_W, rows * ATLAS_H))
    for i, cel in enumerate(cels):
        small = Image.fromarray(cel, "RGBA").resize((ATLAS_W, ATLAS_H), Image.LANCZOS)
        grid.paste(small, (i % COLUMNS * ATLAS_W, i // COLUMNS * ATLAS_H))
    grid.save(OUT / "cow.png")
    layout = {
        "cel": {"w": ATLAS_W, "h": ATLAS_H}, "columns": COLUMNS, "rows": rows, "walk": WALK,
        # The body's travel from each walk cel to the next with the planted hooves held, in pixels of a cel.
        "steps": [round(step / SCALE, 2) for step in steps],
        # Each walk cel she can halt from, and the cels of the halt: halfway, then standing.
        "halts": [{"from": entry, "cels": [WALK + n, WALK + len(ENTRIES) + n]} for n, entry in enumerate(ENTRIES)],
    }
    LAYOUT.write_text(json.dumps(layout, indent=2) + "\n")
    print(f"vachette-cow: wrote art/cels/vachette/cow.png and {LAYOUT.relative_to(ROOT)}; stride {sum(layout['steps']):.1f} px of a cel")
    if sheet_dir:
        gi.contact_sheet([cels[:8], cels[8:16], cels[16:20] + cels[20:24]], sheet_dir / "vachette_cow.png")


if __name__ == "__main__":
    args = sys.argv[1:]
    sheet = None
    if "--sheet" in args:
        sheet = Path(args[args.index("--sheet") + 1])
        sheet.mkdir(parents=True, exist_ok=True)
    if args[:1] == ["ref"]:
        ref()
    elif args[:1] == ["guide"]:
        guide()
    else:
        cels, steps = bake()
        write(cels, steps, sheet)
