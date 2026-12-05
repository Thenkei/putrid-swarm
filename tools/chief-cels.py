"""The Chief's cutscenes, painted cel by cel: his signal at the gate and the stragglers turning to it, the straggler
at the hedge, the whistle going into Hugo's pocket, the lamp at the station window.

    python tools/chief-cels.py guides           # art/raw/chief_guide_<name>.png, what the painter repaints
    python tools/chief-cels.py pocket-pairs     # guides for the pocket's drawings between two keys (after `chief_pocket`)
    python tools/chief-cels.py [signal turn pocket hedge station] [--sheet <dir>]   # bakes (all by default)

Each movement starts from a guide: the older pictures it must start and end on, laid in their cells at the size and
place the scene draws them, the cells between them left empty. The painter fills the empty cells over that guide
(`chief_<name>` entries with `edit:` in tools/art-manifest.mjs). The bake puts the older pictures back untouched,
takes each new cell back to the guide's place by the drift the painter gave the kept cells, brings it to the older
pictures' palette, and writes the gate's cels as `kind: 'atlas'` sources (art/raw/chief_signal_atlas.png and
chief_turn_atlas.png; ship them with `node tools/process-art.mjs --only chief_signal_atlas,chief_turn_atlas`) and the
close-ups straight into src/assets/, loaded with their scenes. The layout goes to src/render/chief-cels.json.
"""
import importlib.util
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def _load(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / "tools" / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


gait = _load("gait_inbetween", "gait-inbetween.py")
orchard = _load("orchard_cels", "orchard-cels.py")

RAW = ROOT / "art/raw"
SPRITES = ROOT / "public/assets/sprites"
LAYOUT = ROOT / "src/render/chief-cels.json"
sprite, resized, over, on_magenta, sheet, cut = orchard.sprite, orchard.resized, orchard.over, orchard.on_magenta, orchard.sheet, orchard.cut


def polygon_mask(points, shape, offset=(0, 0)):
    """An anti-aliased polygon as a float mask (0..1), drawn at 4x and brought down, as a canvas clip is."""
    h, w = shape
    big = np.zeros((h * 4, w * 4), np.uint8)
    pts = np.array([[(x + offset[0]) * 4, (y + offset[1]) * 4] for x, y in points], np.int32)
    cv2.fillPoly(big, [pts], 255)
    return cv2.resize(big, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255


def clipped(figure, mask):
    out = figure.copy()
    out[..., 3] *= mask
    return out


# ───────────────────────────── The signal at the gate ─────────────────────────────
#
# src/render/chief-entrance.ts draws, in the gate camera's own units: the watch pose at (560, 134), the reaching
# painting at (518, 134), and `plantedSignal` (the raised palm over the watch pose's legs) at (560, 126).

WATCH_AT, REACH_AT, RAISED_AT = (560, 134), (518, 134), (560, 126)
# plantedSignal's two clips, in the raised painting's pixels: the watch pose's leg (drawn at +3, +9) and the rest.
LEG = [(110, 140), (155, 138), (185, 153), (185, 260), (112, 260), (99, 196)]
UPPER = [(0, 0), (228, 0), (228, 145), (154, 148), (116, 149), (104, 197), (100, 260), (0, 260)]
# The scene area a cel covers, and how large the guide draws it.
SIGNAL_BOX = (530, 112, 830, 412)
SIGNAL_CELL = 512


def planted(upper, upper_at, watch):
    """A painting's upper body over the watch pose's planted leg, as plantedSignal composes it, in scene units:
    an RGBA canvas covering SIGNAL_BOX at 1:1."""
    x0, y0, x1, y1 = SIGNAL_BOX
    canvas = np.zeros((y1 - y0, x1 - x0, 4), np.float32)
    # The clips are measured on the raised painting at (560, 126); another painting uses the same scene places.
    ux, uy = RAISED_AT[0] - x0, RAISED_AT[1] - y0
    leg = over(np.zeros_like(canvas), watch, ux + 3, uy + 9)
    leg = clipped(leg, polygon_mask(LEG, canvas.shape[:2], (ux + 3, uy + 9)))
    body = over(np.zeros_like(canvas), upper, upper_at[0] - x0, upper_at[1] - y0)
    body = clipped(body, polygon_mask(UPPER, canvas.shape[:2], (ux, uy)))
    return over(leg, body, 0, 0)


def laid(figure, at):
    x0, y0, x1, y1 = SIGNAL_BOX
    return over(np.zeros((y1 - y0, x1 - x0, 4), np.float32), figure, at[0] - x0, at[1] - y0)


def signal_keys():
    """The pictures the signal starts on, passes through and ends on, at 1:1 over SIGNAL_BOX."""
    watch, reach, raised = sprite("chief_watch_pose_front"), sprite("boss_chief_front_a"), sprite("boss_chief_front")
    return laid(watch, WATCH_AT), planted(reach, REACH_AT, watch), planted(raised, RAISED_AT, watch)


SIGNAL_CELLS = ["watch", None, None, "reach", None, "raised"]


def signal_guide():
    keys = dict(zip(("watch", "reach", "raised"), signal_keys()))
    size = SIGNAL_CELL
    cells = []
    for name in SIGNAL_CELLS:
        cell = np.zeros((size, size, 4), np.float32)
        if name:
            cell = resized(keys[name], size, size)
        cells.append(cell)
    on_magenta(sheet(cells, 3, 2, size, size)).save(RAW / "chief_guide_signal.png")
    print("✓ chief_guide_signal.png")


# ───────────────────────────── A straggler turning to the whistle ─────────────────────────────
#
# The file at the gate walks on the shambler's front cels (patrolCel in src/render/epic-night-light.ts), mirrored to
# face either way, and stands on cel 5. The turn goes from that cel, facing screen left, to its mirror.

TURN_CELL, TURN_SCALE, TURN_GROUND = 512, 1.6, 480
STAND = 5


def shambler_stand():
    strip = np.asarray(Image.open(ROOT / "art/cels/gait/shambler_front.png").convert("RGBA")).astype(np.float32)
    w = strip.shape[1] // 16
    return strip[:, STAND * w:(STAND + 1) * w]


def turn_cell(cel, mirror):
    """A gait cel (twice atlas size) in a guide cell: its centre on the cell's centre line, its ground on TURN_GROUND."""
    if mirror:
        cel = cel[:, ::-1]
    h, w = cel.shape[:2]
    ground = h - gait.LAYOUT["groundInset"] * gait.SCALE
    big = resized(cel, w * TURN_SCALE, h * TURN_SCALE)
    cell = np.zeros((TURN_CELL, TURN_CELL, 4), np.float32)
    return over(cell, big, round(TURN_CELL / 2 - w * TURN_SCALE / 2), round(TURN_GROUND - ground * TURN_SCALE))


def turn_guide():
    stand = shambler_stand()
    blank = np.zeros((TURN_CELL, TURN_CELL, 4), np.float32)
    cells = [turn_cell(stand, False), blank, blank.copy(), turn_cell(stand, True)]
    on_magenta(sheet(cells, 2, 2, TURN_CELL, TURN_CELL)).save(RAW / "chief_guide_turn.png")
    print("✓ chief_guide_turn.png")


# ───────────────────────────── The whistle into the pocket ─────────────────────────────
#
# src/assets/chief-whistle-pocket.webp holds two panels, one above the other: the whistle lifted, then tucked.

POCKET = ROOT / "src/assets/chief-whistle-pocket.webp"
POCKET_OUT = ROOT / "src/assets/chief-whistle-pocket-cels.webp"  # loaded with the scene, not with the sprites
POCKET_GUIDE = (768, 384)  # each panel in a 768x512 cell of the 1536x1024 guide, between flat bands


def pocket_panels():
    art = np.asarray(Image.open(POCKET).convert("RGB")).astype(np.float32)
    half = art.shape[0] // 2
    return art[:half], art[half:]


def write_pocket_guide(panels, path):
    """Four panels in a 2x2 guide between magenta bands, None for a flat grey panel to paint."""
    pw, ph = POCKET_GUIDE
    guide = np.full((1024, 1536, 3), 255, np.float32)
    guide[..., 1] = 0
    band = (512 - ph) // 2
    for i, panel in enumerate(panels):
        x, y = (i % 2) * pw, (i // 2) * 512 + band
        guide[y:y + ph, x:x + pw] = 128 if panel is None else cv2.resize(panel, (pw, ph), interpolation=cv2.INTER_AREA)
    Image.fromarray(np.clip(guide, 0, 255).astype(np.uint8), "RGB").save(path)
    print("✓", path.name)


def pocket_guide():
    lifted, tucked = pocket_panels()
    write_pocket_guide((lifted, None, None, tucked), RAW / "chief_guide_pocket.png")


# ───────────────────────────── A straggler at the hedge ─────────────────────────────
#
# src/assets/chief-hedge-turn.webp: three cels side by side, walking in profile, the head turned, standing facing
# the viewer, drawn 65 px tall in src/scenes/chief-whistle.ts. The painter adds two between the last two.

HEDGE = ROOT / "src/assets/chief-hedge-turn.webp"
HEDGE_OUT = ROOT / "src/assets/chief-hedge-turn-cels.webp"
HEDGE_SCALE = 1.6


def hedge_cels():
    strip = np.asarray(Image.open(HEDGE).convert("RGBA")).astype(np.float32)
    w = strip.shape[1] // 3
    return [strip[:, i * w:(i + 1) * w] for i in range(3)]


def hedge_cell(cel):
    cell = np.zeros((512, 512, 4), np.float32)
    if cel is None:
        return cell
    h, w = cel.shape[:2]
    big = resized(cel, w * HEDGE_SCALE, h * HEDGE_SCALE)
    return over(cell, big, round(256 - w * HEDGE_SCALE / 2), round(512 - 40 - h * HEDGE_SCALE))


def hedge_guide():
    older = hedge_cels()
    cells = [hedge_cell(older[1] if i == 0 else older[2] if i == 3 else None) for i in range(4)]
    on_magenta(sheet(cells, 2, 2, 512, 512)).save(RAW / "chief_guide_hedge.png")
    print("✓ chief_guide_hedge.png")


# ───────────────────────────── The lamp at the station window ─────────────────────────────
#
# src/assets/chief-station.webp: six 512 x 512 cels, 3 x 2. The reflection (cel 3) and the lamp turned on it
# (cel 4) are cut under a glare in src/scenes/chief-station.ts; the painter draws two between them.

STATION = ROOT / "src/assets/chief-station.webp"
STATION_OUT = ROOT / "src/assets/chief-station-glare.webp"


def station_cels():
    art = np.asarray(Image.open(STATION).convert("RGB")).astype(np.float32)
    h, w = art.shape[0] // 2, art.shape[1] // 3
    return [art[(i // 3) * h:(i // 3 + 1) * h, (i % 3) * w:(i % 3 + 1) * w] for i in range(6)]


def station_guide():
    cels = station_cels()
    grey = np.full_like(cels[0], 128)
    guide = np.concatenate([np.concatenate([cels[3], grey], 1), np.concatenate([grey, cels[4]], 1)], 0)
    Image.fromarray(guide.astype(np.uint8), "RGB").save(RAW / "chief_guide_station.png")
    print("✓ chief_guide_station.png")


def guides():
    signal_guide()
    turn_guide()
    pocket_guide()
    hedge_guide()
    station_guide()


# ───────────────────────────── Baking ─────────────────────────────

def painted_cells(name, cols, rows, cw, ch):
    """The painted sheet keyed, at the size of its guide, cut into its cells, each cell's figure alone."""
    image = Image.open(RAW / f"{name}.png").convert("RGB")
    if image.size != (cols * cw, rows * ch):
        image = image.resize((cols * cw, rows * ch), Image.LANCZOS)
    keyed = orchard.key_rgb(np.asarray(image))
    return [orchard.isolate(c) for c in cut(keyed, cols, rows, cw, ch)]


def drift(guide_cells, cells, kept):
    """The painter's scale and offset, from the kept cells: a painted point p belongs at scale * p + offset."""
    scales, pairs = [], []
    for i in kept:
        (g_at, g_size), (p_at, p_size) = orchard.anchors(guide_cells[i], False), orchard.anchors(cells[i], False)
        scales.append(g_size / p_size)
        pairs.append((g_at, p_at))
    scale = float(np.mean(scales))
    offset = np.mean([g - scale * p for g, p in pairs], axis=0)
    return scale, offset


def settle(cel, reference, rows, reach=6):
    """The integer shift that lays the cel's ink in `rows` (a slice of scene rows) best over the reference's:
    what the painter moved of something that must not move (planted boots, the shield's foot)."""
    a = (reference[rows, :, 3] > 127).astype(np.float32)
    best, shift = None, (0, 0)
    for dy in range(-reach, reach + 1):
        for dx in range(-reach, reach + 1):
            b = (np.roll(np.roll(cel, dy, 0), dx, 1)[rows, :, 3] > 127).astype(np.float32)
            score = float((a * b).sum() / max(1.0, np.maximum(a, b).sum()))
            if best is None or score > best:
                best, shift = score, (dx, dy)
    return shift, best


def bake_signal(contact):
    x0, y0, x1, y1 = SIGNAL_BOX
    bw, bh = x1 - x0, y1 - y0
    watch, reach, raised = signal_keys()
    keys = {"watch": watch, "reach": reach, "raised": raised}
    kept = [i for i, n in enumerate(SIGNAL_CELLS) if n]
    size = SIGNAL_CELL
    guide_cells = [resized(keys[n], size, size) if n else None for n in SIGNAL_CELLS]
    cells = painted_cells("chief_signal", 3, 2, size, size)
    scale, offset = drift(guide_cells, cells, kept)
    print(f"  signal: painter's scale ×{1 / scale:.3f}, drift {offset.round(1).tolist()}")
    source = gait.lab_stats([cells[i] for i in kept])
    target = gait.lab_stats([keys[n] for n in keys])
    down = bw / size
    cels = []
    for i, name in enumerate(SIGNAL_CELLS):
        if name:
            cels.append(keys[name])
            continue
        # Painted cell -> guide cell -> scene units, in one affine map.
        s = scale * down
        m = np.array([[s, 0, offset[0] * down], [0, s, offset[1] * down]], np.float32)
        cel = orchard.affine(orchard.recolour(cells[i], source, target), m, (bw, bh))
        # The boots and the foot of the shield stand where the keys have them.
        (dx, dy), fit = settle(cel, raised, slice(395 - 60 - y0, bh))
        cel = np.roll(np.roll(cel, dy, 0), dx, 1)
        print(f"    cel {i}: boots settled by {dx:+d},{dy:+d} (overlap {fit:.2f})")
        cels.append(cel)
    atlas = np.concatenate(cels, axis=1)
    Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), "RGBA").save(RAW / "chief_signal_atlas.png")
    print("✓ chief_signal_atlas.png", atlas.shape[1], "x", atlas.shape[0])
    if contact:
        contact_sheet(cels, contact / "chief_signal.png")
    return {"frames": len(cels), "cellW": bw, "cellH": bh, "x": x0, "y": y0}


def bake_turn(contact):
    stand = shambler_stand()
    h, w = stand.shape[:2]
    guide_cells = [turn_cell(stand, False), None, None, turn_cell(stand, True)]
    cells = painted_cells("chief_turn", 2, 2, TURN_CELL, TURN_CELL)
    scale, offset = drift(guide_cells, cells, [0, 3])
    print(f"  turn: painter's scale ×{1 / scale:.3f}, drift {offset.round(1).tolist()}")
    source = gait.lab_stats([cells[0], cells[3]])
    target = gait.lab_stats([stand])
    # Guide cell -> gait cel at twice atlas size (turn_cell's placement undone).
    ground = h - gait.LAYOUT["groundInset"] * gait.SCALE
    left, top = round(TURN_CELL / 2 - w * TURN_SCALE / 2), round(TURN_GROUND - ground * TURN_SCALE)
    cels = []
    for i in (1, 2):
        s = scale / TURN_SCALE
        m = np.array([[s, 0, (offset[0] - left) / TURN_SCALE], [0, s, (offset[1] - top) / TURN_SCALE]], np.float32)
        cel = orchard.affine(orchard.recolour(cells[i], source, target), m, (w, h))
        # Its lowest boot on the stand's ground line.
        rows = np.flatnonzero((cel[..., 3] > 160).sum(1) >= 3)
        cel = np.roll(cel, ground - 1 - int(rows.max()), axis=0)
        cels.append(cel)
    # At atlas size, as the gait atlas the patrol walks on.
    small = [resized(c, w / gait.SCALE, h / gait.SCALE) for c in [stand] + cels]
    atlas = np.concatenate(small[1:], axis=1)
    Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), "RGBA").save(RAW / "chief_turn_atlas.png")
    print("✓ chief_turn_atlas.png", atlas.shape[1], "x", atlas.shape[0])
    if contact:
        mirror = [c[:, ::-1] for c in small]
        contact_sheet(small + [mirror[0]], contact / "chief_turn.png", scale=3)
    return {"frames": len(cels), "cellW": small[0].shape[1], "cellH": small[0].shape[0]}


POCKET_FRAME = (960, 480)  # the shot's canvas in src/scenes/chief-whistle.ts
# Where the hand, the whistle, the strap and the pocket's mouth move, on the 1200 x 600 panels: inside it the
# painted keys are used, outside it the older panels themselves, so the grass, the cloth and the sleeve stay put.
POCKET_ACTION = [(205, 40), (1000, 0), (1000, 300), (930, 470), (560, 470), (230, 450), (205, 250)]
POCKET_BETWEEN = 2  # drawings by optical flow between two painted keys


def guide_panels(name):
    """The four panels of a painted 2x2 pocket sheet, at the older panels' 1200 x 600."""
    gw, gh = POCKET_GUIDE
    band = (512 - gh) // 2
    image = Image.open(RAW / f"{name}.png").convert("RGB")
    if image.size != (1536, 1024):
        image = image.resize((1536, 1024), Image.LANCZOS)
    art = np.asarray(image).astype(np.float32)
    panels = []
    for i in range(4):
        x, y = (i % 2) * gw, (i // 2) * 512 + band
        panels.append(cv2.resize(art[y:y + gh, x:x + gw], (1200, 600), interpolation=cv2.INTER_CUBIC))
    return panels


def register_panel(moving, fixed, action):
    """`moving` laid on `fixed` by the affine map measured outside the action (what must not move)."""
    ph, pw = fixed.shape[:2]
    a = cv2.cvtColor(fixed.astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    b = cv2.cvtColor(moving.astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    warp = np.eye(2, 3, dtype=np.float32)
    criteria = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-5)
    _, warp = cv2.findTransformECC(a, b, warp, cv2.MOTION_AFFINE, criteria, ((1 - action) > .5).astype(np.uint8), 5)
    laid = cv2.warpAffine(moving, warp, (pw, ph), flags=cv2.INTER_CUBIC + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return laid, warp


def painted_key(name, cell, kept, action):
    """Cell `cell` of a painted pocket sheet registered on the true picture of kept cell `kept` = (index, picture),
    with the painter's colour drift (its copy of that kept cell against the true one) taken out."""
    panels = guide_panels(name)
    index, truth = kept
    laid, warp = register_panel(panels[cell], truth, action)
    print(f"  {name} panel {cell + 1}: registered by {np.round(warp, 3).tolist()}")
    return match_colours(laid, panels[index], truth, action)


def pocket_first_keys():
    """The first sheet's two keys between the older panels: P2 laid on the lifted panel, P3 on the tucked one."""
    lifted, tucked = pocket_panels()
    action = polygon_mask(POCKET_ACTION, lifted.shape[:2])
    p2 = painted_key("chief_pocket", 1, (0, lifted), action)
    p3 = painted_key("chief_pocket", 2, (3, tucked), action)
    return lifted, p2, p3, tucked, action


def pocket_keys():
    """Every key at the panels' 1200 x 600: the older panels, the first sheet's two keys, and the drawing between
    each of the first two gaps (`chief_pocket_a`, `chief_pocket_b`), painted from guides of their neighbours."""
    lifted, p2, p3, tucked, action = pocket_first_keys()
    a = painted_key("chief_pocket_a", 1, (0, lifted), action)
    b = painted_key("chief_pocket_b", 1, (0, p2), action)
    # The first sheet's P2 sank the whistle deeper than the drawings on either side of it: it is left out, and the
    # strap's fold up into the fingers, between B and P3, has a drawing of its own (`chief_pocket_c`).
    # The whistle's drop from A into B has one more (`chief_pocket_d`).
    keys = [lifted, a]
    if (RAW / "chief_pocket_d.png").exists():
        keys.append(painted_key("chief_pocket_d", 1, (0, a), action))
    keys.append(b)
    if (RAW / "chief_pocket_c.png").exists():
        keys.append(painted_key("chief_pocket_c", 1, (0, b), action))
    keys += [p3, tucked]
    return keys, action


def pocket_pair_guides():
    """Guides for a drawing between two keys: [earlier, grey, later, the one after]."""
    lifted, p2, p3, tucked, action = pocket_first_keys()
    for name, panels in (("a", (lifted, None, p2, p3)), ("b", (p2, None, p3, tucked))):
        write_pocket_guide(panels, RAW / f"chief_guide_pocket_{name}.png")
    if (RAW / "chief_pocket_b.png").exists():
        b = painted_key("chief_pocket_b", 1, (0, p2), action)
        write_pocket_guide((b, None, p3, tucked), RAW / "chief_guide_pocket_c.png")
        if (RAW / "chief_pocket_a.png").exists():
            a = painted_key("chief_pocket_a", 1, (0, lifted), action)
            write_pocket_guide((a, None, b, p3), RAW / "chief_guide_pocket_d.png")


def match_colours(image, painted_ref, true_ref, mask):
    """Takes the painter's drift in colour (measured between its copy of a kept panel and the panel) out of `image`."""
    pick = mask > .5
    to_lab = lambda im: cv2.cvtColor(np.ascontiguousarray(im / 255).astype(np.float32), cv2.COLOR_RGB2Lab)
    src, dst = to_lab(painted_ref)[pick], to_lab(true_ref)[pick]
    gain = np.clip(dst.std(0) / src.std(0), .8, 1.25)
    lab = (to_lab(image) - src.mean(0)) * gain + dst.mean(0)
    return np.clip(cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2RGB) * 255, 0, 255)


def frame_flow(a, b):
    ga = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2GRAY)
    gb = cv2.cvtColor(b.astype(np.uint8), cv2.COLOR_RGB2GRAY)
    return cv2.optflow.createOptFlow_DeepFlow().calc(ga, gb, None) if hasattr(cv2, "optflow") else \
        cv2.calcOpticalFlowFarneback(ga, gb, None, .5, 4, 25, 5, 7, 1.5, 0)


def frame_between(a, b, ab, ba, t):
    """A whole frame `t` of the way from `a` to `b` along their flows, as gait-inbetween draws a figure's."""
    to_a = -(1 - t) * t * ab + t * t * ba
    to_b = (1 - t) * (1 - t) * ab - t * (1 - t) * ba
    from_a, from_b = gait.warp(a, to_a), gait.warp(b, to_b)
    # Where the two disagree the nearer key stands alone, so a strap or a mouthpiece is never drawn twice at half strength.
    gap = np.abs(from_a - from_b).max(axis=2) / 255
    gap = cv2.GaussianBlur(cv2.dilate(gap, np.ones((5, 5), np.uint8)), (0, 0), 3.0)
    pick = np.clip((gap - .12) / .2, 0, 1)[..., None]
    nearer = from_a if t < .5 else from_b
    return ((1 - t) * from_a + t * from_b) * (1 - pick) + nearer * pick


def bake_pocket(contact):
    keys, action = pocket_keys()
    frames, at = [], []
    for k in range(len(keys) - 1):
        a, b = keys[k], keys[k + 1]
        ab, ba = frame_flow(a, b), frame_flow(b, a)
        for j in range(POCKET_BETWEEN + 1):
            t = j / (POCKET_BETWEEN + 1)
            frames.append(a if j == 0 else frame_between(a, b, ab, ba, t))
            at.append(k + t)
    frames.append(keys[-1])
    at.append(len(keys) - 1)
    lifted, tucked = keys[0], keys[-1]
    m = cv2.GaussianBlur(action, (0, 0), 14)[..., None]
    out = []
    for frame, k in zip(frames, at):
        # Outside the action the older panels are mixed by how far the movement is: the cloth does not shimmer.
        u = k / (len(keys) - 1)
        rest = (1 - u) * lifted + u * tucked
        whole = frame * m + rest * (1 - m) if 0 < k < len(keys) - 1 else frame
        out.append(cv2.resize(whole, POCKET_FRAME, interpolation=cv2.INTER_AREA))
    columns = 5
    rows = -(-len(out) // columns)
    fw, fh = POCKET_FRAME
    atlas = np.zeros((rows * fh, columns * fw, 3), np.float32)
    for i, f in enumerate(out):
        atlas[(i // columns) * fh:(i // columns + 1) * fh, (i % columns) * fw:(i % columns + 1) * fw] = f
    Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), "RGB").save(POCKET_OUT, quality=84, method=6)
    print("✓", POCKET_OUT.relative_to(ROOT), atlas.shape[1], "x", atlas.shape[0], f"({len(out)} frames)")
    if contact:
        contact.mkdir(parents=True, exist_ok=True)
        for i, f in enumerate(out):
            Image.fromarray(np.clip(f, 0, 255).astype(np.uint8)).save(contact / f"pocket_{i:02d}.png")
    return {"frames": len(out), "columns": columns, "cellW": fw, "cellH": fh, "keys": [i * (POCKET_BETWEEN + 1) for i in range(len(keys))]}


def contact_sheet(cels, path, scale=1, background=(96, 104, 112)):
    h, w = cels[0].shape[:2]
    out = np.zeros((h, len(cels) * (w + 6), 3), np.float32)
    out[...] = background
    for i, cel in enumerate(cels):
        a = cel[..., 3:] / 255
        x = i * (w + 6)
        out[:, x:x + w] = cel[..., :3] * a + out[:, x:x + w] * (1 - a)
    image = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGB")
    if scale != 1:
        image = image.resize((image.width * scale, image.height * scale), Image.NEAREST)
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path)
    print("  contact sheet", path)


def bake_hedge(contact):
    older = hedge_cels()
    h, w = older[0].shape[:2]
    guide_cells = [hedge_cell(older[1]), None, None, hedge_cell(older[2])]
    cells = painted_cells("chief_hedge", 2, 2, 512, 512)
    scale, offset = drift(guide_cells, cells, [0, 3])
    print(f"  hedge: painter's scale ×{1 / scale:.3f}, drift {offset.round(1).tolist()}")
    # Each new cel is toned on its own to the two older cels it lies between: the painter lit the face and the
    # jacket of the turning figure, which at its size would flash between two dark silhouettes.
    target = gait.lab_stats(older[1:])
    left, top = round(256 - w * HEDGE_SCALE / 2), round(512 - 40 - h * HEDGE_SCALE)
    ground = int(np.flatnonzero((older[2][..., 3] > 160).sum(1) >= 2).max())
    new = []
    for i in (1, 2):
        s = scale / HEDGE_SCALE
        m = np.array([[s, 0, (offset[0] - left) / HEDGE_SCALE], [0, s, (offset[1] - top) / HEDGE_SCALE]], np.float32)
        cel = orchard.affine(orchard.recolour(cells[i], gait.lab_stats([cells[i]]), target), m, (w, h))
        rows = np.flatnonzero((cel[..., 3] > 160).sum(1) >= 2)
        cel = np.roll(cel, ground - int(rows.max()), axis=0)
        new.append(cel)
    cels = [older[0], older[1], *new, older[2]]
    strip = np.concatenate(cels, axis=1)
    Image.fromarray(np.clip(strip, 0, 255).astype(np.uint8), "RGBA").save(HEDGE_OUT, quality=92, method=6)
    print("✓", HEDGE_OUT.relative_to(ROOT), strip.shape[1], "x", strip.shape[0])
    if contact:
        contact_sheet(cels, contact / "chief_hedge.png", scale=2, background=(214, 190, 140))
    return {"frames": len(cels), "cellW": w, "cellH": h}


def bake_station(contact):
    cels = station_cels()
    reflection, glare = cels[3], cels[4]
    size = reflection.shape[1]
    image = Image.open(RAW / "chief_station_glare.png").convert("RGB")
    if image.size != (2 * size, 2 * size):
        image = image.resize((2 * size, 2 * size), Image.LANCZOS)
    art = np.asarray(image).astype(np.float32)
    panels = [art[(i // 2) * size:(i // 2 + 1) * size, (i % 2) * size:(i % 2 + 1) * size] for i in range(4)]
    # What the lamp and the reflection change; everything else is the same in both paintings.
    differs = (np.abs(reflection - glare).max(-1) > 40).astype(np.uint8)
    differs = cv2.morphologyEx(differs, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    action = cv2.dilate(differs, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))).astype(np.float32)
    mask = cv2.GaussianBlur(action, (0, 0), 9)[..., None]
    new = []
    for i, truth in ((1, reflection), (2, glare)):
        laid, warp = register_panel(panels[i], truth, action)
        print(f"  station panel {i + 1}: registered by {np.round(warp, 3).tolist()}")
        # The painter's colour drift, measured on its copies of the two older paintings.
        both = np.concatenate([panels[0], panels[3]], 1), np.concatenate([reflection, glare], 1)
        tone = match_colours(laid, both[0], both[1], np.ones(both[0].shape[:2], np.float32))
        new.append(tone * mask + reflection * (1 - mask))
    strip = np.concatenate(new, axis=1)
    Image.fromarray(np.clip(strip, 0, 255).astype(np.uint8), "RGB").save(STATION_OUT, quality=88, method=6)
    print("✓", STATION_OUT.relative_to(ROOT), strip.shape[1], "x", strip.shape[0])
    if contact:
        contact.mkdir(parents=True, exist_ok=True)
        row = np.concatenate([reflection, *new, glare], 1)
        Image.fromarray(np.clip(row, 0, 255).astype(np.uint8)).resize((4 * 256, 256)).save(contact / "chief_station.png")
    return {"frames": len(new), "cellW": size, "cellH": size}


BAKES = {"signal": bake_signal, "turn": bake_turn, "pocket": bake_pocket, "hedge": bake_hedge, "station": bake_station}


def bake(names, contact):
    layout = json.loads(LAYOUT.read_text()) if LAYOUT.exists() else {}
    for name in names:
        layout[name] = BAKES[name](contact)
    LAYOUT.write_text(json.dumps(layout, indent=2) + "\n")
    print("✓", LAYOUT.relative_to(ROOT))


if __name__ == "__main__":
    args = [a for i, a in enumerate(sys.argv[1:]) if a != "--sheet" and (i == 0 or sys.argv[i] != "--sheet")]
    contact = Path(sys.argv[sys.argv.index("--sheet") + 1]) if "--sheet" in sys.argv else None
    if args[:1] == ["guides"]:
        guides()
    elif args[:1] == ["pocket-pairs"]:
        pocket_pair_guides()
    else:
        names = args or list(BAKES)
        unknown = [n for n in names if n not in BAKES]
        if unknown:
            raise SystemExit(f"unknown bake {', '.join(unknown)}: {', '.join(BAKES)}")
        bake(names, contact)
