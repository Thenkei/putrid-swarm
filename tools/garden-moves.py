"""The garden escort, painted cel by cel: the neighbour's run, his crouches and the moves between them, and the
prowlers turning at the ends of their rounds.

    python tools/garden-moves.py guides            # art/raw/garden_guide_<name>.png, what the painter repaints
    python tools/garden-moves.py [--sheet <dir>]   # bakes the painted sheets

Guides lay the pictures a movement must start and end on in their cells, at one size and on one ground line, with
the cells between them left empty; the painter fills those (`edit:` entries in tools/art-manifest.mjs).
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
spec = importlib.util.spec_from_file_location("gait_inbetween", ROOT / "tools/gait-inbetween.py")
gait = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gait)

RAW = ROOT / "art/raw"
MAGENTA = (255, 0, 255)


def rgba(path):
    return np.asarray(Image.open(path).convert("RGBA")).astype(np.float32)


def resized(figure, w, h):
    """Straight-alpha resize, premultiplied in between so the outline does not pick up the colour behind it."""
    pre = figure.copy()
    pre[..., :3] *= pre[..., 3:] / 255
    small = cv2.resize(pre, (max(1, round(w)), max(1, round(h))), interpolation=cv2.INTER_AREA if h < figure.shape[0] else cv2.INTER_CUBIC)
    a = small[..., 3:]
    small[..., :3] = np.divide(small[..., :3], a / 255, out=np.zeros_like(small[..., :3]), where=a > 1e-3)
    return np.clip(small, 0, 255)


def over(base, figure, left, top):
    """Lays a straight-alpha figure on a straight-alpha canvas at integer `left, top`, clipped."""
    h, w = figure.shape[:2]
    H, W = base.shape[:2]
    x0, y0, x1, y1 = max(0, left), max(0, top), min(W, left + w), min(H, top + h)
    if x1 <= x0 or y1 <= y0:
        return base
    f = figure[y0 - top:y1 - top, x0 - left:x1 - left]
    b = base[y0:y1, x0:x1]
    fa, ba = f[..., 3:] / 255, b[..., 3:] / 255
    oa = fa + ba * (1 - fa)
    rgb = np.divide(f[..., :3] * fa + b[..., :3] * ba * (1 - fa), oa, out=np.zeros_like(f[..., :3]), where=oa > 1e-4)
    base[y0:y1, x0:x1] = np.dstack([rgb, oa * 255])
    return base


def on_magenta(canvas):
    a = canvas[..., 3:] / 255
    rgb = canvas[..., :3] * a + np.array(MAGENTA, np.float32) * (1 - a)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")


def grid(cells, cols, rows, cw, ch):
    out = np.zeros((rows * ch, cols * cw, 4), np.float32)
    for i, cell in enumerate(cells):
        out[(i // cols) * ch:(i // cols + 1) * ch, (i % cols) * cw:(i % cols + 1) * cw] = cell
    return out


# ───────────────────────────── The prowlers' turn ─────────────────────────────
#
# They walk the lane on the shambler's front gait (patrolCel in src/render/epic-night-light.ts), mirrored to face
# either way, and stand on its cel 5 at the ends of their rounds. The turn goes from that cel, facing screen left,
# round through facing the camera, to its mirror.

TURN_CELL, TURN_SCALE, TURN_GROUND = 512, 1.6, 480
STAND = 5


def shambler_stand():
    strip = rgba(ROOT / "art/cels/gait/shambler_front.png")
    w = strip.shape[1] // gait.LAYOUT["frames"]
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
    on_magenta(grid(cells, 2, 2, TURN_CELL, TURN_CELL)).save(RAW / "garden_guide_turn.png")
    print("✓ garden_guide_turn.png")


def guide_drift(painted, kept):
    """How the painter moved a kept cell: the shift and scale that lay its painted figure over the guide's."""
    def box(cell):
        filled = np.argwhere(cell[..., 3] > gait.SOLID)
        (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
        return top, left, bottom, right
    pt, pl, pb, pr = box(painted)
    kt, kl, kb, kr = box(kept)
    scale = (kb - kt) / max(1, pb - pt)
    # Feet on the guide's ground, middle on its middle.
    return scale, (kl + kr) / 2 - (pl + pr) / 2 * scale, kb - pb * scale


def bake_turn():
    """The two painted turning cels, at the size and place of the gait cels, coloured like them."""
    stand = shambler_stand()
    painted = gait.keyed(RAW / "garden_prowler_turn.png")
    size = painted.shape[0] // 2
    cells = [painted[(i // 2) * size:(i // 2 + 1) * size, (i % 2) * size:(i % 2 + 1) * size].copy() for i in range(4)]
    for cell in cells:
        cell[..., 3] *= gait.main_figure(cell[..., 3])
    guide = [turn_cell(stand, False), None, None, turn_cell(stand, True)]
    # The painter redraws the whole sheet: the drift it gave the two kept cells is taken out of the two new ones.
    drifts = [guide_drift(resized(cells[i], TURN_CELL, TURN_CELL), guide[i]) for i in (0, 3)]
    scale, dx, dy = (np.mean([d[k] for d in drifts]) for k in range(3))
    h, w = stand.shape[:2]
    ground = h - gait.LAYOUT["groundInset"] * gait.SCALE
    out = []
    for i in (1, 2):
        cell = resized(cells[i], TURN_CELL, TURN_CELL)
        # Into guide space, then back to the gait cel: the inverse of turn_cell.
        cell = resized(cell, TURN_CELL * scale, TURN_CELL * scale)
        canvas = over(np.zeros((TURN_CELL, TURN_CELL, 4), np.float32), cell, round(dx), round(dy))
        small = resized(canvas, TURN_CELL / TURN_SCALE, TURN_CELL / TURN_SCALE)
        cel = over(np.zeros((h, w, 4), np.float32), small, round(w / 2 - TURN_CELL / TURN_SCALE / 2), round(ground - TURN_GROUND / TURN_SCALE))
        out.append(cel)
    out = gait.match_palette(out, [stand])
    # At atlas size, as the shambler's gait atlas holds its cels.
    cw, ch = gait.LAYOUT["cellWidth"], gait.LAYOUT["cellHeight"]
    atlas = np.zeros((ch, cw * len(out), 4), np.float32)
    for i, cel in enumerate(out):
        atlas[:, i * cw:(i + 1) * cw] = resized(cel, cw, ch)
    Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), "RGBA").save(ROOT / "src/render/garden-prowler-turn.webp", quality=90, method=5)
    print(f"✓ src/render/garden-prowler-turn.webp: {len(out)} turning cels (painter's drift x{scale:.3f} {dx:+.1f} {dy:+.1f})")
    return [stand, *out, stand[:, ::-1]]


# ───────────────────────────── The neighbour's run ─────────────────────────────
#
# Eight keys of a stooped, hurrying stride in profile, facing right (gait_neighbour_run), baked on the registration
# of his older cels (src/render/neighbour-cels.json: a square cel, his body on the `anchor` column, his boots on the
# `feet` row) at twice their size. Every key is registered on its trunk, so the body goes on at an even pace; the
# boot he stands on is measured on each key, and the phase each key sits at is the distance that boot has gone back
# by then: drawn by the distance he covers, a planted boot holds its place on the path through the whole stance.

NEIGHBOUR = json.loads((ROOT / "src/render/neighbour-cels.json").read_text())
CEL, ANCHOR, FEET = NEIGHBOUR["cel"], NEIGHBOUR["anchor"], NEIGHBOUR["feet"]
BAKE = 2
RUN_FRAMES = 16


def use_neighbour_cel():
    gait.W = gait.H = CEL * BAKE
    gait.GROUND = FEET * BAKE


def cut_sheet(path, cols, rows):
    """The figures of a sheet in reading order, each trimmed to its paint."""
    sheet = gait.keyed(path)
    solid = sheet[..., 3] > gait.SOLID
    height, width = solid.shape
    xs = [0] + [gait.find_cut(solid.sum(0), width * c / cols, width * 0.1) for c in range(1, cols)] + [width]
    ys = [0] + [gait.find_cut(solid.sum(1), height * r / rows, height * 0.12) for r in range(1, rows)] + [height]
    figures = []
    for r in range(rows):
        for c in range(cols):
            cell = sheet[ys[r]:ys[r + 1], xs[c]:xs[c + 1]].copy()
            cell[..., 3] *= gait.main_figure(cell[..., 3])
            filled = np.argwhere(cell[..., 3] > gait.SOLID)
            (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
            figures.append(cell[top:bottom, left:right])
    return figures


def older_walk():
    """The three walking cels of his older sheet, trimmed: what the new keys are coloured after."""
    art = rgba(ROOT / "src/render/epic-neighbour.webp")
    figures = []
    for i in range(3):
        cell = art[:CEL, i * CEL:(i + 1) * CEL]
        filled = np.argwhere(cell[..., 3] > gait.SOLID)
        (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
        figures.append(cell[top:bottom, left:right])
    return figures


def to_lab(figure):
    return cv2.cvtColor(np.ascontiguousarray(figure[..., :3] / 255).astype(np.float32), cv2.COLOR_RGB2Lab)


def trouser_weight(figure, lab):
    """How much each pixel is his trousers: dark, not warm (boots, skin, the red of his neckerchief), below his
    jacket's hem (the top 45 % of a figure is bonnet, face and jacket in every pose he takes)."""
    height = figure.shape[0]
    rows = (np.arange(height) >= 0.45 * height)[:, None]
    dark = np.clip((62 - lab[..., 0]) / 6, 0, 1)
    cool = np.clip((6 - lab[..., 2]) / 4, 0, 1) * np.clip((22 - lab[..., 1]) / 4, 0, 1)
    return dark * cool * rows * (figure[..., 3] > 200)


def trouser_tone(figures):
    pixels = np.concatenate([to_lab(f)[trouser_weight(f, to_lab(f)) > 0.5] for f in figures])
    return pixels.mean(0), pixels.std(0)


def hold_trousers(figures, older):
    """Painted from the sheet, his trousers come back purple: they are taken to the dark slate of his older cels,
    mean and spread of each Lab channel, by one straight line per channel so their hatching stays."""
    (mean_to, std_to), (mean_from, std_from) = trouser_tone(older), trouser_tone(figures)
    gain = np.clip(std_to / std_from, 0.5, 1.5)
    out = []
    for figure in figures:
        lab = to_lab(figure)
        weight = trouser_weight(figure, lab)[..., None]
        moved = (lab - mean_from) * gain + mean_to
        lab = lab * (1 - weight) + moved * weight
        rgb = cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2RGB)
        out.append(np.dstack([np.clip(rgb * 255, 0, 255), figure[..., 3]]).astype(np.float32))
    print(f"  trousers Lab {np.round(mean_from, 1)} → {np.round(trouser_tone(out)[0], 1)} (older cels {np.round(mean_to, 1)})")
    return out


def raw_run_keys():
    return cut_sheet(RAW / "gait_neighbour_run.png", 4, 2)


def old_settle():
    """His older half crouch (the fourth pose of art/raw/epic_neighbour_walk.png): what his crouches are painted over."""
    return cut_sheet(RAW / "epic_neighbour_walk.png", 3, 2)[3]


def laid(figure, cw, ch, height, ground, centre=None, mirror=False):
    """A figure in a guide cell: `height` tall, its lowest paint on `ground`, its `centre` column (its trunk by
    default) on the cell's middle."""
    if mirror:
        figure = figure[:, ::-1]
    centre = gait.trunk_centre(figure, False) if centre is None else centre
    scale = height / figure.shape[0]
    big = resized(figure, figure.shape[1] * scale, height)
    return over(np.zeros((ch, cw, 4), np.float32), big, round(cw / 2 - centre * scale), round(ground - height))


# The run's keys stand in 512-pixel guide cells at this size; their painted in-betweens are read back the same way.
PAIR_CELL, PAIR_HEIGHT, PAIR_GROUND = 512, 420, 490
# The pairs of keys too far apart for a flow: each gets an in-between painted between them.
RUN_MIDS = [(0, 1), (1, 2), (4, 5), (5, 6)]
# Where the first round left the body still far from the next drawing, or a flow tore, a second round is painted between
# the two baked cels around the gap (named by their labels in neighbour-moves.json), over a guide that stands both on
# the boot he is planted on: the painter keeps that boot where it is and draws the body between. The in-between is then
# set at the phase halfway between them, its boot where the even pace puts it.
RUN_MIDS2 = {"12_2": ("mid 12", "key 2"), "23": ("key 2", "key 3"), "56_6": ("mid 56", "key 6"), "67": ("key 6", "key 7")}
BOOT_ZOOM = 1.6


def planted_at(data, phase):
    """Column of the planted boot from the anchor at a phase of the run, as neighbour-moves.ts computes it."""
    run = data["run"]
    cycle = sum(run["step"])
    half = run["step"][0] / cycle
    return run["contacts"][0] - phase * cycle if phase < half else run["contacts"][1] - (phase - half) * cycle


def boot_cell(cel, boot):
    """A baked cel (at its shipped size) in a guide cell, its planted boot on the middle column."""
    big = resized(cel, CEL * BOOT_ZOOM, CEL * BOOT_ZOOM)
    return over(np.zeros((PAIR_CELL, PAIR_CELL, 4), np.float32), big, round(PAIR_CELL / 2 - (ANCHOR + boot) * BOOT_ZOOM), round(PAIR_GROUND - FEET * BOOT_ZOOM))


def boot_guides():
    data = json.loads(MOVES.read_text())
    atlas = rgba(ROOT / "src/render/neighbour-moves.webp")
    run = data["run"]
    cel_of = lambda i: atlas[(i // COLUMNS) * CEL:(i // COLUMNS + 1) * CEL, (i % COLUMNS) * CEL:(i % COLUMNS + 1) * CEL]
    blank = np.zeros((PAIR_CELL, PAIR_CELL, 4), np.float32)
    for name, (a, b) in RUN_MIDS2.items():
        ia, ib = run["labels"].index(a), run["labels"].index(b)
        cells = [boot_cell(cel_of(run["cels"][i]), planted_at(data, run["phases"][i])) for i in (ia, ib)]
        # The middle cell already holds the boot he stands on, taken from the first drawing: he is painted onto it.
        middle = blank.copy()
        half_w, tall = round(26 * BOOT_ZOOM), round(22 * BOOT_ZOOM)
        box = (slice(PAIR_GROUND - tall, PAIR_GROUND + 4), slice(PAIR_CELL // 2 - half_w, PAIR_CELL // 2 + half_w))
        middle[box] = cells[0][box]
        middle[..., 3] *= gait.main_figure(middle[..., 3]) if (middle[..., 3] > gait.SOLID).any() else 1
        on_magenta(grid([cells[0], middle, cells[1]], 3, 1, PAIR_CELL, PAIR_CELL)).save(RAW / f"garden_guide_run_{name}.png")
    print("✓ garden_guide_run_{" + ",".join(RUN_MIDS2) + "}.png")


def run_guides():
    keys = raw_run_keys()
    height = PAIR_HEIGHT / np.median([k.shape[0] for k in keys])
    blank = np.zeros((PAIR_CELL, PAIR_CELL, 4), np.float32)
    for a, b in RUN_MIDS:
        cells = [laid(keys[i], PAIR_CELL, PAIR_CELL, keys[i].shape[0] * height, PAIR_GROUND) if i is not None else blank for i in (a, None, b)]
        on_magenta(grid(cells, 3, 1, PAIR_CELL, PAIR_CELL)).save(RAW / f"garden_guide_run_{a}{b}.png")
    # The bolt: from his first key, facing right, round to the mirror of the fifth, running the other way.
    cells = [laid(keys[0], PAIR_CELL, PAIR_CELL, keys[0].shape[0] * height, PAIR_GROUND), blank, blank.copy(),
             laid(keys[4], PAIR_CELL, PAIR_CELL, keys[4].shape[0] * height, PAIR_GROUND, mirror=True)]
    on_magenta(grid(cells, 2, 2, PAIR_CELL, PAIR_CELL)).save(RAW / "garden_guide_spin.png")
    # His crouches, all over the same half crouch so that his boots stay where they are.
    settle = old_settle()
    cw, ch = 384, 341
    cells = [laid(settle, cw, ch, 240, 322, centre=settle.shape[1] / 2) for _ in range(12)]
    on_magenta(grid(cells, 4, 3, cw, ch)).save(RAW / "garden_guide_crouch.png")
    # Giving ground: a shuffle step backwards from the half crouch and back into it.
    cw, ch = 384, 512
    cells = [laid(settle, cw, ch, 330, 480, centre=settle.shape[1] / 2) if i in (0, 3) else np.zeros((ch, cw, 4), np.float32) for i in range(4)]
    on_magenta(grid(cells, 4, 1, cw, ch)).save(RAW / "garden_guide_back.png")
    print("✓ garden_guide_run_*.png, garden_guide_spin.png, garden_guide_crouch.png, garden_guide_back.png")


def boots(cel, band=0.13):
    """Centre column and lowest row of each boot standing in the lowest `band` of a cel's figure, left to right."""
    alpha = cel[..., 3] > 127
    rows = np.flatnonzero(alpha.any(1))
    top, bottom = rows.min(), rows.max()
    low = alpha.copy()
    low[:bottom - round(band * (bottom - top))] = False
    count, labels, stats, centroids = cv2.connectedComponentsWithStats(low.astype(np.uint8), connectivity=8)
    found = [(float(centroids[i][0]), int(stats[i, cv2.CC_STAT_TOP] + stats[i, cv2.CC_STAT_HEIGHT] - 1), int(stats[i, cv2.CC_STAT_AREA]))
             for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] > 40 * BAKE]
    return sorted(found)


def stance(cel, rule, near=None):
    """The boot he stands on: the front or rear one at a contact, else the one on the ground nearest `near`."""
    found = boots(cel)
    if rule == "front":
        return found[-1][0]
    if rule == "rear":
        return found[0][0]
    grounded = [b for b in found if b[1] >= max(f[1] for f in found) - 6 * BAKE]
    return min(grounded, key=lambda b: abs(b[0] - near))[0]


def in_guide(cell, painted_kept, guide_kept):
    """A cell the painter filled, brought back to its guide by the drift it gave the kept cells."""
    drifts = [guide_drift(p, g) for p, g in zip(painted_kept, guide_kept)]
    scale, dx, dy = (float(np.mean([d[i] for d in drifts])) for i in range(3))
    h, w = guide_kept[0].shape[:2]
    cell = resized(cell, cell.shape[1] * scale, cell.shape[0] * scale)
    return over(np.zeros((h, w, 4), np.float32), cell, round(dx), round(dy))


def placed_from_guide(cell, painted_kept, guide_kept, k, centre, ground_guide, headroom=0):
    """A filled cell brought back to its guide (`in_guide`), then into a cel: `k` cel pixels per guide pixel, the
    guide cell's middle on the anchor, its `ground_guide` row on the feet row. `headroom` cel rows are added on top."""
    canvas = in_guide(cell, painted_kept, guide_kept)
    h, w = canvas.shape[:2]
    big = resized(canvas, w * k, h * k)
    size, extra = CEL * BAKE, headroom * BAKE
    out = over(np.zeros((size + extra, size, 4), np.float32), big, round(size / 2 - centre * k), round(gait.GROUND + extra - ground_guide * k))
    return out


def cells_of(path, cols, rows, like=None):
    """The cells of a painted guide sheet, keyed, each with its figure alone, in reading order. The painter does not
    always hand back the size it was given (it letterboxes a wide guide): each cell is read in its own coordinates,
    and the kept cells tell how those lie over the guide's (`placed_from_guide`)."""
    sheet = gait.keyed(path)
    cw, ch = sheet.shape[1] // cols, sheet.shape[0] // rows
    out = []
    for i in range(cols * rows):
        cell = sheet[(i // cols) * ch:(i // cols + 1) * ch, (i % cols) * cw:(i % cols + 1) * cw].copy()
        if (cell[..., 3] > gait.SOLID).any():
            cell[..., 3] *= gait.main_figure(cell[..., 3])
        out.append(cell)
    return out


def guide_cells(path, cols, rows):
    """The same cut of an unpainted guide, magenta keyed out."""
    return cells_of(path, cols, rows)


def premultiplied(cel):
    out = cel.astype(np.float32).copy()
    out[..., :3] *= out[..., 3:] / 255
    return out


def shifted(cel, dx):
    """A premultiplied cel moved `dx` pixels across (fractions by resampling)."""
    m = np.float32([[1, 0, dx], [0, 1, 0]])
    return cv2.warpAffine(cel, m, (cel.shape[1], cel.shape[0]), flags=cv2.INTER_LINEAR, borderValue=0)


def tidy_colour(cels, older):
    """Palette and trousers of a set of cels brought to his older paintings, on their figures alone."""
    out = []
    for cel in cels:
        filled = np.argwhere(cel[..., 3] > gait.SOLID)
        (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
        out.append((cel, top, left, bottom, right))
    figures = [c[top:bottom, left:right] for c, top, left, bottom, right in out]
    figures = hold_trousers(gait.match_palette(figures, older), older)
    result = []
    for (cel, top, left, bottom, right), figure in zip(out, figures):
        fresh = np.zeros_like(cel)
        fresh[top:bottom, left:right] = figure
        result.append(fresh)
    return result


def unpre(cel):
    return gait.unpremultiply(cel).astype(np.float32)


def flow_mid(a, b, t=0.5):
    """The flow in-between of two premultiplied cels, and whether it held together."""
    cel, whole, _ = gait.inbetween(a, b, gait.flow(a, b), gait.flow(b, a), t)
    return cel, whole


def lowest_boot(cel, near):
    found = boots(cel)
    ground = max(b[1] for b in found)
    return min((b for b in found if b[1] >= ground - 6 * BAKE), key=lambda b: abs(b[0] - near))[0]


# ── His arm up under the washing: the run's cels in a grid, repainted with the arm raised and the rest kept, so the
# lifting run stands on exactly the legs of the run.
LIFT_CELL, LIFT_COLS, LIFT_ZOOM, LIFT_GROUND = 384, 4, 1.0, 372


def lift_guide():
    # The run's painted drawings, as the bake lays them out, at the cel's size.
    cels = [resized(unpre(cel), CEL, CEL) for _, cel, _ in bake_run()["run"]]
    rows = math.ceil(len(cels) / LIFT_COLS)
    cells = []
    for cel in cels:
        big = resized(cel, CEL * LIFT_ZOOM, CEL * LIFT_ZOOM)
        cells.append(over(np.zeros((LIFT_CELL, LIFT_CELL, 4), np.float32), big, round(LIFT_CELL / 2 - ANCHOR * LIFT_ZOOM), round(LIFT_GROUND - FEET * LIFT_ZOOM)))
    cells += [np.zeros((LIFT_CELL, LIFT_CELL, 4), np.float32)] * (rows * LIFT_COLS - len(cells))
    on_magenta(grid(cells, LIFT_COLS, rows, LIFT_CELL, LIFT_CELL)).save(RAW / "garden_guide_lift.png")
    print(f"✓ garden_guide_lift.png: {len(cels)} cels, {LIFT_COLS}x{rows}")


def lower_body(cell):
    """The cell with only its figure's lower half: what a retouch of the arm leaves where it was."""
    out = cell.copy()
    rows = np.flatnonzero((cell[..., 3] > gait.SOLID).any(1))
    if len(rows):
        out[:round(rows.min() + 0.55 * (rows.max() - rows.min()))] = 0
    return out


# His raised arm reaches above the run's cel: the lifting run has its own atlas, its cels this many rows taller.
LIFT_HEADROOM = 72
LIFT_OUT = ROOT / "src/render/neighbour-lift.webp"


def fit_legs(cel, ref):
    """The lifting cel scaled about his feet and slid along the ground until its legs lie on the run cel's: the painter
    does not keep his size, and the legs are what must not change between the run and the lift."""
    extra = LIFT_HEADROOM * BAKE
    band = slice(gait.GROUND - 120 * BAKE, gait.GROUND)
    want = (unpre(ref)[band, :, 3] > 127)[::2, ::2]
    best = (-1.0, 1.0, 0)
    size = CEL * BAKE
    for s in np.arange(0.92, 1.32, 0.01):
        big = resized(unpre(cel), size * s, (size + extra) * s)
        x0, y0 = round(size / 2 - size / 2 * s), round(gait.GROUND + extra - (gait.GROUND + extra) * s)
        placed = over(np.zeros((size + extra, size, 4), np.float32), big, x0, y0)
        legs = placed[extra:][band, :, 3] > 127
        for dx in range(-24, 25, 2):
            got = np.roll(legs, dx, axis=1)[::2, ::2]
            score = (got & want).sum() / max(1, (got | want).sum())
            if score > best[0]:
                best = (score, s, dx)
    score, s, dx = best
    big = resized(unpre(cel), size * s, (size + extra) * s)
    placed = over(np.zeros((size + extra, size, 4), np.float32), big, round(size / 2 - size / 2 * s) + dx, round(gait.GROUND + extra - (gait.GROUND + extra) * s))
    return premultiplied(placed), score, s, dx


def bake_lift(run, older):
    """The lifting run, cel for cel with the run, on cels LIFT_HEADROOM rows taller, and the palm of each."""
    path = RAW / "garden_neighbour_lift.png"
    if not path.exists():
        return None
    rows = math.ceil(len(run) / LIFT_COLS)
    painted = cells_of(path, LIFT_COLS, rows)
    guide = cells_of(RAW / "garden_guide_lift.png", LIFT_COLS, rows)
    cels, palms, fits = [], [], []
    for i, (_, run_cel, _) in enumerate(run):
        cel = placed_from_guide(painted[i], [lower_body(painted[i])], [lower_body(guide[i])], BAKE / LIFT_ZOOM, LIFT_CELL / 2, LIFT_GROUND, LIFT_HEADROOM)
        cel = premultiplied(tidy_colour([cel], older)[0])
        cel, score, s, dx = fit_legs(cel, run_cel)
        cel = gait.ground(cel) if cel.shape[0] == CEL * BAKE else cel
        fits.append(f"{s:.2f}/{dx:+d}/{score:.2f}")
        cels.append(cel)
        # The palm he holds the washing up with: the highest paint of the cel.
        alpha = unpre(cel)[..., 3] > 127
        top = int(np.flatnonzero(alpha.any(1)).min())
        xs = np.flatnonzero(alpha[top:top + 4 * BAKE].any(0))
        palms.append([round((float(xs.mean()) - CEL * BAKE / 2) / BAKE, 1), round((gait.GROUND + LIFT_HEADROOM * BAKE - top) / BAKE, 1)])
    print("  lift legs fitted (scale/shift/overlap): " + " ".join(fits))
    print("  lift palms (ahead, above): " + " ".join(f"{a:+.0f},{b:.0f}" for a, b in palms))
    return cels, palms


def write_lift(cels):
    rows_out = math.ceil(len(cels) / COLUMNS)
    tall = CEL + LIFT_HEADROOM
    sheet = Image.new("RGBA", (COLUMNS * CEL, rows_out * tall))
    for i, cel in enumerate(cels):
        small = Image.fromarray(np.clip(unpre(cel), 0, 255).astype(np.uint8), "RGBA").resize((CEL, tall), Image.LANCZOS)
        sheet.paste(small, (i % COLUMNS * CEL, i // COLUMNS * tall))
    sheet.save(LIFT_OUT, quality=90, alpha_quality=95, method=5)
    print(f"✓ {LIFT_OUT.relative_to(ROOT)} {sheet.width}x{sheet.height}")


# ── The run as the game draws it: its body exactly on the simulation's point at every frame, so the cel is chosen
# from the distance he has covered and his body never moves to suit a cel. `SLOTS` even cels cover the stride; each is
# the painted drawing nearest its phase with the legs below his hips sheared (the crossing herd's way,
# tools/crossing-herd.mjs, and the wolves', tools/pack-run.py) until the boot he stands on lies where the even pace
# puts it at that phase: trunk, arms and head stay as painted.
SLOTS = 24


def shear_legs(pm, amount, hips, ground):
    """A premultiplied cel with the rows under `hips` shifted back by up to `amount` bake pixels at `ground`, in
    proportion to their depth."""
    if abs(amount) < 0.05:
        return pm
    out = pm.copy()
    xs = np.arange(pm.shape[1], dtype=np.float32)
    for y in range(hips, pm.shape[0]):
        src = xs + amount * min(1.0, (y - hips) / max(1, ground - hips))
        for c in range(4):
            out[y, :, c] = np.interp(src, xs, pm[y, :, c], left=0, right=0)
    return out


def hips_of(pm, ground):
    rows = np.flatnonzero((pm[..., 3] > gait.SOLID).any(1))
    return int(rows[0] + 0.55 * (ground - rows[0]))


def run_slots(run, steps, cycle, contact):
    """For each even phase j / SLOTS: the painted drawing it comes from, its shear, and the sheared cel."""
    halfway = steps[0] / cycle
    slots, report = [], []
    for j in range(SLOTS):
        e = j / SLOTS
        half = 0 if e < halfway else 1
        same = [k for k, (p, _, _) in enumerate(run) if (p < halfway) == (half == 0)]
        k = min(same, key=lambda k: abs(run[k][0] - e))
        target = contact[half] - (e * cycle - (0 if half == 0 else steps[0]))
        cel = run[k][1]
        hips = hips_of(cel, gait.GROUND)
        amount = (e - run[k][0]) * cycle
        for _ in range(5):
            swept = shear_legs(cel, amount, hips, gait.GROUND)
            off = lowest_boot(unpre(swept), target) - target
            if abs(off) < BAKE:
                break
            amount += off
        slots.append({"phase": e, "source": k, "shear": amount, "hips": hips, "cel": swept, "off": off})
        report.append(f"{run[k][2]}{amount / BAKE:+.0f}")
    print(f"✓ run in {SLOTS} even cels (drawing and leg shear, cel px): " + " ".join(report))
    print("  planted boot against the even pace after the shear, cel px: " + " ".join(f"{s['off'] / BAKE:+.1f}" for s in slots))
    return slots


def bake_run():
    """The painted run: its 16 drawings in order of phase, each measured on the boot he stands on."""
    use_neighbour_cel()
    older = older_walk()
    size = CEL * BAKE
    # ── The run's keys, on their trunk.
    raw_keys = raw_run_keys()
    keys = hold_trousers(gait.match_palette(raw_keys, older), older)
    scale = (NEIGHBOUR["stand"] * BAKE) / float(np.median([k.shape[0] for k in keys]))
    key_cels = [gait.place(k, scale, gait.trunk_centre(k, False), across=size) for k in keys]
    count = len(key_cels)
    straight = [unpre(c) for c in key_cels]
    planted = {}
    for half, (first, last) in enumerate(((0, 4), (4, count))):
        x = stance(straight[first], "front")
        track = [x]
        for i in range(first + 1, last):
            x = stance(straight[i], "ground", near=x)
            track.append(x)
        track.append(stance(straight[last % count], "rear"))
        planted[half] = track
    steps = [track[0] - track[-1] for track in planted.values()]
    cycle = sum(steps)
    contact = [planted[0][0], planted[1][0]]

    def phase_of(x, half):
        return ((0 if half == 0 else steps[0]) + contact[half] - x) / cycle

    run = [(phase_of(planted[0 if i < 4 else 1][i if i < 4 else i - 4], 0 if i < 4 else 1), key_cels[i], f"key {i}") for i in range(count)]
    # ── The painted in-betweens: each from its guide, measured on the boot it stands on.
    guide_k = scale / (PAIR_HEIGHT / float(np.median([k.shape[0] for k in raw_keys])))
    for a, b in RUN_MIDS:
        name = f"{a}{b}"
        path = RAW / f"gait_neighbour_run_mid{name}.png"
        if not path.exists():
            continue
        painted = cells_of(path, 3, 1)
        guide = guide_cells(RAW / f"garden_guide_run_{name}.png", 3, 1)
        mid = placed_from_guide(painted[1], [painted[0], painted[2]], [guide[0], guide[2]], guide_k, PAIR_CELL / 2, PAIR_GROUND)
        mid = tidy_colour([mid], older)[0]
        mid = gait.ground(premultiplied(mid))
        half = 0 if a < 4 else 1
        pa, pb = run[a][0], run[b % count][0] if b % count else 1.0
        expected = contact[half] - ((pa + pb) / 2 * cycle - (0 if half == 0 else steps[0]))
        x = lowest_boot(unpre(mid), expected)
        phase = phase_of(x, half)
        if not pa < phase < pb:
            print(f"  mid {a}{b}: its planted boot puts it at phase {phase:.3f}, outside {pa:.3f}–{pb:.3f}: left out")
            continue
        run.append((phase, mid, f"mid {name}"))
    run.sort(key=lambda r: r[0])
    # The second round, on the boot it was painted on.
    for name, (la, lb) in RUN_MIDS2.items():
        path = RAW / f"gait_neighbour_run_mid{name}.png"
        labels = [label for _, _, label in run]
        if not path.exists() or la not in labels or lb not in labels:
            continue
        pa, pb = run[labels.index(la)][0], run[labels.index(lb)][0]
        phase = (pa + pb) / 2
        half = 0 if phase < steps[0] / cycle else 1
        boot = (contact[half] - (phase * cycle - (0 if half == 0 else steps[0]))) / BAKE - CEL / 2
        painted = cells_of(path, 3, 1)
        guide = guide_cells(RAW / f"garden_guide_run_{name}.png", 3, 1)
        mid = placed_from_guide(painted[1], [painted[0], painted[2]], [guide[0], guide[2]], BAKE / BOOT_ZOOM,
                                PAIR_CELL / 2 - (ANCHOR + boot) * BOOT_ZOOM + ANCHOR * BOOT_ZOOM, PAIR_GROUND)
        mid = gait.ground(premultiplied(tidy_colour([mid], older)[0]))
        found = (lowest_boot(unpre(mid), (boot + CEL / 2) * BAKE) / BAKE - CEL / 2)
        if abs(found - boot) > 6:
            print(f"  mid {name}: its planted boot is {found - boot:+.1f} cel px from where it stands: left out")
            continue
        # The last few pixels are taken up by setting it a touch along the stride, the boot exactly in place.
        phase += (boot - found) / cycle
        print(f"  mid {name}: at phase {phase:.3f}")
        run.append((phase, mid, f"mid {name}"))
    run.sort(key=lambda r: r[0])
    # ── Flow in-betweens where two drawings are still far apart, kept only if the planted boot holds in them.
    filled = []
    for i, (phase, cel, label) in enumerate(run):
        filled.append((phase, cel, label))
        nxt_phase, nxt, nlabel = run[(i + 1) % len(run)]
        end = nxt_phase if i + 1 < len(run) else 1.0
        if (end - phase) * cycle / BAKE < 14:
            continue
        mid, whole = flow_mid(cel, nxt)
        t_phase = (phase + end) / 2
        half = 0 if t_phase < steps[0] / cycle else 1
        expected = contact[half] - (t_phase * cycle - (0 if half == 0 else steps[0]))
        x = lowest_boot(unpre(mid), expected)
        if whole and abs(x - expected) <= 3 * BAKE:
            filled.append((t_phase, gait.ground(mid), f"flow {label}/{nlabel}"))
        else:
            print(f"  no flow between {label} and {nlabel}: " + ("it tore" if not whole else f"its boot is {abs(x - expected) / BAKE:.0f} px off"))
    run = filled
    print(f"✓ run: {len(run)} cels; steps {steps[0] / BAKE:.1f} and {steps[1] / BAKE:.1f} cel px; "
          + " ".join(f"{label}@{p:.3f}" for p, _, label in run))
    # Where the boot he stands on is on each cel against where the even pace puts it.
    strays = []
    for phase, cel, _ in run:
        half = 0 if phase < steps[0] / cycle else 1
        expected = contact[half] - (phase * cycle - (0 if half == 0 else steps[0]))
        strays.append((lowest_boot(unpre(cel), expected) - expected) / BAKE)
    print("  planted boot against the even pace, cel px: " + " ".join(f"{s:+.0f}" for s in strays))
    return {"run": run, "steps": steps, "cycle": cycle, "contact": contact, "older": older, "size": size, "guide_k": guide_k}


def bake_all():
    made = bake_run()
    run, steps, cycle, contact, older, size, guide_k = (made[k] for k in ("run", "steps", "cycle", "contact", "older", "size", "guide_k"))
    slots = run_slots(run, steps, cycle, contact)
    # ── His crouches, all over one half crouch: sized by his bonnet against the run, registered on their boots.
    crouch = cells_of(RAW / "garden_neighbour_crouch.png", 4, 3)
    hub_figure = crouch[0]
    # As tall as his older half crouch, which tools/neighbour-cels.mjs sized against the walk by his bonnet and boot.
    hub_rows = np.flatnonzero((hub_figure[..., 3] > gait.SOLID).any(1))
    k = (FEET - NEIGHBOUR["walk"]["tops"][3]) * BAKE / (hub_rows.max() - hub_rows.min() + 1)
    hub_boots = None
    crouch_cels = []
    for cell in crouch:
        filled_ = np.argwhere(cell[..., 3] > gait.SOLID)
        bottom = filled_[:, 0].max()
        cel = over(np.zeros((size, size, 4), np.float32), resized(cell, cell.shape[1] * k, cell.shape[0] * k), 0, round(gait.GROUND - bottom * k))
        # Every crouch stands its boots where the half crouch has them; the first sets them on the anchor.
        found = boots(cel)
        middle = (found[0][0] + found[-1][0]) / 2
        if hub_boots is None:
            hub_boots = size / 2
        dx = hub_boots - middle
        crouch_cels.append(shifted(premultiplied(cel), dx))
    crouch_cels = [premultiplied(c) for c in tidy_colour([unpre(c) for c in crouch_cels], older)]
    hub = crouch_cels[0]
    hub_found = boots(unpre(hub))
    hub_feet = [hub_found[0][0], hub_found[-1][0]]
    names = ["hub", "listen1", "listen", "kneel", "lookL1", "lookL", "saluteL1", "saluteL", "lookR", "saluteR", "saluteR_ear", "kneel1"]
    crouch_by = dict(zip(names, crouch_cels))

    # ── Rise and stops, by flow, each in the frame of the picture it is drawn over.
    # Both on his body's column, where the game draws every cel: he sets off from the run's even cel whose planted boot
    # is nearest the crouch's front boot, and stops from whichever cel he is on.
    start = min(range(SLOTS), key=lambda j: abs((contact[0] - j / SLOTS * cycle) - hub_feet[1]) if j / SLOTS < steps[0] / cycle else 1e9)
    def between(a, b):
        """The flow in-between of two cels; one that tears at the half way often holds nearer one end
        (tools/pack-run.py): the first that holds, or None."""
        ab, ba = gait.flow(a, b), gait.flow(b, a)
        for t in (0.5, 0.4, 0.6, 0.3, 0.7, 0.25, 0.75):
            mid, whole, _ = gait.inbetween(a, b, ab, ba, t)
            if whole:
                return gait.ground(mid)
        return None

    rise = between(hub, slots[start]["cel"])
    if rise is None:
        print("  rise: the flow tore, the half crouch stands for it")
        rise = hub
    sinks, torn = [], 0
    for slot in slots:
        sink = between(slot["cel"], hub)
        sinks.append(sink if sink is not None else slot["cel"])
        torn += sink is None
    print(f"  run sets off on even cel {start}; stop in-betweens: {SLOTS - torn} drawn, {torn} torn (the run cel stands for them)")

    # ── The spin he bolts on: from the first key round to the mirror of the fifth.
    painted = cells_of(RAW / "garden_neighbour_spin.png", 2, 2, RAW / "garden_guide_spin.png")
    guide = guide_cells(RAW / "garden_guide_spin.png", 2, 2)
    spin = [placed_from_guide(painted[i], [painted[0], painted[3]], [guide[0], guide[3]], guide_k, PAIR_CELL / 2, PAIR_GROUND) for i in (1, 2)]
    spin = [gait.ground(premultiplied(c)) for c in tidy_colour(spin, older)]

    # ── Giving ground: a shuffle step back from the half crouch to the half crouch, one boot planted at a time.
    back_path = RAW / "garden_neighbour_back.png"
    back = {"cels": [hub], "phases": [0.0], "step": 0.0}
    if back_path.exists():
        painted = cells_of(back_path, 4, 1)
        # Sized so that its first cell, the half crouch again, is as tall as the crouch's own.
        hub_rows = np.flatnonzero((hub[..., 3] > 127).any(1))
        first = np.argwhere(painted[0][..., 3] > gait.SOLID)[:, 0]
        kb = (hub_rows.max() - hub_rows.min() + 1) / (first.max() - first.min() + 1)
        shuffle = []
        for cell in painted[1:3]:
            bottom = np.argwhere(cell[..., 3] > gait.SOLID)[:, 0].max()
            cel = over(np.zeros((size, size, 4), np.float32), resized(cell, cell.shape[1] * kb, cell.shape[0] * kb), 0, round(gait.GROUND - bottom * kb))
            found = boots(cel)
            shuffle.append((cel, found))
        # b1 keeps the front boot where the crouch had it, b2 keeps b1's rear boot, the crouch after keeps b2's.
        (c1, f1), (c2, f2) = shuffle
        d1 = hub_feet[1] - f1[-1][0]
        d2 = (f1[0][0] + d1) - f2[0][0]
        step = (f2[0][0] + d2) - hub_feet[0]
        step = -step
        cels = [hub, shifted(premultiplied(c1), d1), shifted(premultiplied(c2), d2)]
        cels = [cels[0]] + [premultiplied(c) for c in tidy_colour([unpre(c) for c in cels[1:]], older)]
        # Drawn with the body at `origin - phase * step`: each in-between is moved back onto the crouch's body line.
        # Each is shown over a third of the step, and drawn back where its boots belong whatever that third's body.
        phases = [0.0, 1 / 3, 2 / 3]
        cels = [cels[0]] + [shifted(c, p * step) for c, p in zip(cels[1:], phases[1:])]
        back = {"cels": cels, "phases": phases, "step": step / BAKE}
        print(f"  back step {step / BAKE:.1f} cel px, phases " + " ".join(f"{p:.2f}" for p in phases))

    # ── One atlas.
    atlas, index = [], {}

    def add(cel, name=None):
        atlas.append(unpre(cel))
        if name:
            index[name] = len(atlas) - 1
        return len(atlas) - 1
    run_idx = [add(slot["cel"]) for slot in slots]
    lift = bake_lift(run, older)
    lift_data = {"headroom": LIFT_HEADROOM, "palms": None}
    if lift:
        # Cel j of neighbour-lift.webp is even run cel j with his arm up: the same drawing, sheared the same.
        extra = LIFT_HEADROOM * BAKE
        write_lift([shear_legs(lift[0][s["source"]], s["shear"], s["hips"] + extra, gait.GROUND + extra) for s in slots])
        lift_data["palms"] = [lift[1][s["source"]] for s in slots]
    pose_idx = {name: add(cel) for name, cel in crouch_by.items()}
    # The salute toward a window ahead came out with its hand at the ear: the raised hand before it stands for it.
    poses = {
        "hub": pose_idx["hub"], "listen1": pose_idx["listen1"], "listen": pose_idx["listen"],
        "kneel1": pose_idx["kneel1"], "kneel": pose_idx["kneel"],
        "lookL1": pose_idx["lookL1"], "lookL": pose_idx["lookL"], "saluteL1": pose_idx["saluteL1"], "saluteL": pose_idx["saluteL"],
        "lookR": pose_idx["lookR"], "saluteR1": pose_idx["saluteR"], "saluteR": pose_idx["saluteR"],
    }
    rise_idx = add(rise)
    sink_idx = [add(c) for c in sinks]
    spin_idx = [add(c) for c in spin]
    back_idx = [poses["hub"]] + [add(c) for c in back["cels"][1:]]
    tops = []
    for cel in atlas:
        rows = np.flatnonzero((cel[..., 3] > 127).any(1))
        tops.append(int(rows.min() // BAKE) if len(rows) else CEL)
    write_atlas(atlas, ROOT / "src/render/neighbour-moves.webp")
    data = {
        "how": "Written by tools/garden-moves.py: never edit by hand. Cels are squares of neighbour-cels.json's `cel` in "
               "neighbour-moves.webp, `columns` to a row, on its anchor and feet; lengths are cel pixels. run: one stride facing "
               "right in even cels, each the painted drawing nearest its phase with the legs sheared below the hips so the boot he "
               "stands on lies where the even pace puts it; step is how far his body goes from one contact to the next, contacts the "
               "column of the leading boot at phase 0 and at the second contact, start the cel he sets off on. hub: his half crouch and its two boots, every crouch registered on them. stop: for each run cel the "
               "in-between that sinks him into the half crouch on the same body column. lift: neighbour-lift.webp, cel for cel "
               "with the run, `headroom` rows taller, and the palm of each. "
               "back: a shuffle step back from the half crouch, the body at `-phase * step`.",
        "columns": COLUMNS,
        "run": {"cels": run_idx, "phases": [round(s["phase"], 4) for s in slots], "step": [round(s / BAKE, 2) for s in steps],
                "contacts": [round((x - size / 2) / BAKE, 2) for x in contact], "start": start,
                "drawings": [run[s["source"]][2] for s in slots], "shears": [round(s["shear"] / BAKE, 1) for s in slots]},
        "lift": lift_data,
        "hub": {"feet": [round((x - size / 2) / BAKE, 2) for x in hub_feet]},
        "poses": poses,
        "rise": rise_idx,
        "stop": {"sinks": sink_idx},
        "spin": spin_idx,
        "back": {"cels": back_idx, "phases": [round(p, 4) for p in back["phases"]], "step": round(back["step"], 2)},
        "tops": tops,
    }
    MOVES.write_text(json.dumps(data, indent=2) + "\n")
    print(f"✓ {MOVES.relative_to(ROOT)}")
    return atlas, data


MOVES = ROOT / "src/render/neighbour-moves.json"
COLUMNS = 8


def write_atlas(cels, path):
    """Cels baked at twice their size, brought down to the cel and laid out COLUMNS to a row."""
    rows = math.ceil(len(cels) / COLUMNS)
    atlas = Image.new("RGBA", (COLUMNS * CEL, rows * CEL))
    for i, cel in enumerate(cels):
        small = Image.fromarray(np.clip(cel, 0, 255).astype(np.uint8), "RGBA").resize((CEL, CEL), Image.LANCZOS)
        atlas.paste(small, (i % COLUMNS * CEL, i // COLUMNS * CEL))
    atlas.save(path, quality=90, alpha_quality=95, method=5)
    print(f"✓ {path.relative_to(ROOT)} {atlas.width}x{atlas.height}")


def main():
    args = sys.argv[1:]
    if args[:1] == ["guides"]:
        turn_guide()
        run_guides()
        return
    if args[:1] == ["boot-guides"]:
        boot_guides()
        return
    if args[:1] == ["lift-guide"]:
        lift_guide()
        return
    sheet_dir = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
    turn = bake_turn() if "--no-turn" not in args else None
    atlas, data = bake_all()
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        if turn:
            gait.contact_sheet([[np.clip(c, 0, 255).astype(np.uint8) for c in turn]], sheet_dir / "prowler_turn.png")
        cels = [np.clip(c, 0, 255).astype(np.uint8) for c in atlas]
        gait.contact_sheet([cels[i:i + COLUMNS] + [np.zeros_like(cels[0])] * max(0, i + COLUMNS - len(cels)) for i in range(0, len(cels), COLUMNS)], sheet_dir / "neighbour_moves.png")


if __name__ == "__main__":
    main()
