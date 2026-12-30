"""The orchard's painted cels: the rabbit's turn, leap, bound, tumble and chewing, and Hugo's hands.

    python tools/orchard-cels.py guides        # art/raw/orchard_guide_<name>.png, what the painter repaints
    python tools/orchard-cels.py rabbit-layer  # splits the guard arm into the bare arm and the rabbit on it
    python tools/orchard-cels.py [--sheet <dir>]  # bakes the painted sheets into public/assets/sprites/orchard_cels_*.webp

Each animation starts from a guide: the older paintings it must start and end on, laid in their cells at the size
and place the scene draws them, the cells between them left empty. The painter fills the empty cells over that
guide (`orchard_<name>` entries with `edit:` in tools/art-manifest.mjs), which keeps the scale and the ground line.
The bake keys each painted cell, puts the older paintings back untouched in their own cells (so a sequence starts
and ends exactly on the picture shown before and after it), takes each new cell back to the guide's place by the
drift the painter gave the kept cells around it, brings it to the palette of the older paintings, and writes one
strip per animation with its registration in src/render/orchard-cels.json. The rabbit that hangs on the arm and
tumbles off it, painted pink and green on another day, is given the colours of the one that turned round and leapt.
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
SPRITES = ROOT / "public/assets/sprites"
MANIFEST = ROOT / "public/assets/manifest.json"
LAYOUT = ROOT / "src/render/orchard-cels.json"
MAGENTA = (255, 0, 255)
SOLID = gait.SOLID

STAGE_W, STAGE_H = 1280, 720
CX = STAGE_W / 2


def sprite(name):
    """A shipped sprite as straight RGBA float."""
    return np.asarray(Image.open(SPRITES / f"{name}.webp").convert("RGBA")).astype(np.float32)


def resized(figure, w, h):
    pre = figure.copy()
    pre[..., :3] *= pre[..., 3:] / 255
    small = cv2.resize(pre, (max(1, round(w)), max(1, round(h))), interpolation=cv2.INTER_AREA if h < figure.shape[0] else cv2.INTER_CUBIC)
    a = small[..., 3:]
    small[..., :3] = np.divide(small[..., :3], a / 255, out=np.zeros_like(small[..., :3]), where=a > 1e-3)
    return np.clip(small, 0, 255)


def over(base, figure, left, top):
    """Lays a straight-alpha figure on a straight-alpha canvas at integer pixel `left, top`, clipped."""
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


def affine(figure, matrix, size):
    """The figure through a 2x3 matrix onto a transparent canvas of `size` (w, h), premultiplied for clean edges."""
    pre = figure.copy()
    pre[..., :3] *= pre[..., 3:] / 255
    out = cv2.warpAffine(pre, matrix, size, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    a = out[..., 3:]
    out[..., :3] = np.divide(out[..., :3], a / 255, out=np.zeros_like(out[..., :3]), where=a > 1e-3)
    return out


def on_magenta(canvas):
    a = canvas[..., 3:] / 255
    rgb = canvas[..., :3] * a + np.array(MAGENTA, np.float32) * (1 - a)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")


# ───────────────────────────── What each guide holds ─────────────────────────────
#
# A rabbit pose: (sprite, height in plate units, x offset, squash) as src/scenes/orchard.ts draws it, feet on the
# ground point, or None for a cell to paint.

REVEAL = [
    ("orchard_rabbit_more_ears", 172, 0, 1), None,
    ("orchard_rabbit_more_side", 174, 6, 1), None,
    None, ("orchard_rabbit_infected", 182, 0, 1),
    None, ("orchard_rabbit_more_snarl", 135, 0, 1.12),
]
CHEW = [("orchard_rabbit_back", 166, 0, 1), None, None, None]
BOUND = [("orchard_rabbit_back", 166, 0, 1), None, None, ("orchard_rabbit_bolt", 157, 0, 1), None, None, None, None]
# The leap at the camera: every pose at one height, centred (drawAttack draws them so, ay .5).
LEAP = [("orchard_rabbit_more_snarl", 1.12), None, ("orchard_rabbit_more_leap", 1), None, ("orchard_rabbit_lunge", 1), None]

GUIDES = {
    # name: (cols, rows, cell w, cell h, pixels per plate unit)
    "turn": (4, 2, 384, 512, 2.0),
    "chew": (2, 2, 512, 512, 2.4),
    "bound": (4, 2, 384, 512, 1.8),
    "leap": (3, 2, 512, 512, None),
}
GROUND_INSET = 56
LEAP_HEIGHT = 330


def rabbit_cell(pose, cw, ch, scale):
    cell = np.zeros((ch, cw, 4), np.float32)
    if pose is None:
        return cell
    name, height, dx, squash = pose
    art = sprite(name)
    h = height * scale
    w = art.shape[1] / art.shape[0] * height * scale * squash
    fig = resized(art, w, h)
    return over(cell, fig, round(cw / 2 + dx * scale - w / 2), round(ch - GROUND_INSET - h))


def leap_cell(pose, cw, ch):
    cell = np.zeros((ch, cw, 4), np.float32)
    if pose is None:
        return cell
    name, squash = pose
    art = sprite(name)
    h = LEAP_HEIGHT
    w = art.shape[1] / art.shape[0] * h * squash
    fig = resized(art, w, h)
    return over(cell, fig, round(cw / 2 - w / 2), round(ch / 2 - h / 2))


def sheet(cells, cols, rows, cw, ch):
    out = np.zeros((rows * ch, cols * cw, 4), np.float32)
    for i, cell in enumerate(cells):
        out[(i // cols) * ch:(i // cols + 1) * ch, (i % cols) * cw:(i % cols + 1) * cw] = cell
    return out


def rabbit_guides():
    for name, poses in (("turn", REVEAL), ("chew", CHEW), ("bound", BOUND)):
        cols, rows, cw, ch, scale = GUIDES[name]
        cells = [rabbit_cell(p, cw, ch, scale) for p in poses]
        on_magenta(sheet(cells, cols, rows, cw, ch)).save(RAW / f"orchard_guide_{name}.png")
        print(f"✓ orchard_guide_{name}.png")
    cols, rows, cw, ch, _ = GUIDES["leap"]
    on_magenta(sheet([leap_cell(p, cw, ch) for p in LEAP], cols, rows, cw, ch)).save(RAW / "orchard_guide_leap.png")
    print("✓ orchard_guide_leap.png")


# ───────────────────────────── The hands ─────────────────────────────

def smooth(t):
    c = min(1.0, max(0.0, t))
    return c * c * (3 - 2 * c)


CLAP_READY, CLAP_CONTACT, CLAP_SECONDS = 0.19, 0.30, 0.76
# The moments of the clap that are painted: rising, raised, swinging in, palms together, sprung apart, dropping.
CLAP_KEYS = [0.12, 0.19, 0.25, 0.30, 0.40, 0.52]


def clap_pose(t):
    """drawClap in src/scenes/orchard.ts before this bake: where each fingertip is and how the forearm leans."""
    lift = smooth(t / CLAP_READY)
    strike = smooth((t - CLAP_READY) / (CLAP_CONTACT - CLAP_READY))
    rebound = smooth((t - CLAP_CONTACT - 0.05) / 0.12)
    lower = smooth((t - CLAP_CONTACT - 0.08) / (CLAP_SECONDS - CLAP_CONTACT - 0.08))
    gap = 175 + 32 * lift - 184 * strike + 74 * rebound + 90 * lower
    y = 738 - 278 * lift - 38 * strike + 12 * rebound + 312 * lower
    lean = 0.38 - 0.35 * strike + 0.28 * rebound
    return gap, y, lean


def arm_matrix(art_w, art_h, tip, height, lean, mirror, contact=(0.5, 0.04), travel=0.0):
    """drawArm in src/scenes/atmosphere.ts, as a matrix from sprite pixels to the stage."""
    s = height / art_h
    c, n = math.cos(lean), math.sin(lean)
    fx = -1 if mirror else 1
    # sprite pixel (u, v) -> local (fx * (u*s - w*cx), v*s - h*cy + travel) -> rotate -> + tip
    w = art_w * s
    ox, oy = -w * contact[0], -height * contact[1] + travel
    a, b = fx * s, 0.0
    d, e = 0.0, s
    # local = [a 0; 0 e] [u v] + [fx*ox, oy]
    tx, ty = fx * ox, oy
    m = np.array([[c * a, -n * e, c * tx - n * ty + tip[0]], [n * a, c * e, n * tx + c * ty + tip[1]]], np.float32)
    return m


def clap_frame(t, art, size=(STAGE_W, STAGE_H + 200)):
    gap, y, lean = clap_pose(t)
    h, w = art.shape[:2]
    canvas = np.zeros((size[1], size[0], 4), np.float32)
    left = affine(art, arm_matrix(w, h, (CX - gap, y + 4), 590, lean, True), size)
    right = affine(art, arm_matrix(w, h, (CX + gap, y), 590, -lean, False), size)
    over(canvas, left, 0, 0)
    over(canvas, right, 0, 0)
    return canvas


CLAP_WINDOW = (290, 420, 990, 770)  # the part of the stage the keys are painted in: x0, y0, x1, y1
CLAP_CELL = 512


def clap_guide():
    art = sprite("orchard_clap")
    x0, y0, x1, y1 = CLAP_WINDOW
    scale = CLAP_CELL / (x1 - x0)
    wh = round((y1 - y0) * scale)
    cells = []
    for t in CLAP_KEYS:
        # Below the stage edge the sleeve goes on: the painter is shown it too.
        frame = clap_frame(t, art)[y0:y1, x0:x1]
        small = resized(frame, CLAP_CELL, wh)
        cell = np.zeros((CLAP_CELL, CLAP_CELL, 4), np.float32)
        over(cell, small, 0, (CLAP_CELL - wh) // 2)
        cells.append(cell)
    on_magenta(sheet(cells, 3, 2, CLAP_CELL, CLAP_CELL)).save(RAW / "orchard_guide_clap.png")
    print("✓ orchard_guide_clap.png", f"window scale {scale:.3f}")


def arm_guides():
    # The reach: a relaxed hand opening to the hand of the title desk, then closing on a grip.
    hand = sprite("desk_hand_open")
    cw, ch, height = 384, 1024, 900
    w = hand.shape[1] / hand.shape[0] * height
    cells = [np.zeros((ch, cw, 4), np.float32) for _ in range(4)]
    over(cells[2], resized(hand, w, height), round(cw / 2 - w / 2), round(ch - 40 - height))
    on_magenta(sheet(cells, 4, 1, cw, ch)).save(RAW / "orchard_guide_reach.png")
    print("✓ orchard_guide_reach.png")
    # The knot: the bitten arm, two turns of rope going on, the tied arm. Laid as the scene lays them, bottom centre.
    bitten, tied = sprite("orchard_arm_bitten"), sprite("orchard_arm_tied")
    cells = [np.zeros((ch, cw, 4), np.float32) for _ in range(4)]
    for i, art in ((0, bitten), (3, tied)):
        w = art.shape[1] / art.shape[0] * height
        over(cells[i], resized(art, w, height), round(cw / 2 - w / 2), round(ch - 40 - height))
    on_magenta(sheet(cells, 4, 1, cw, ch)).save(RAW / "orchard_guide_tie.png")
    print("✓ orchard_guide_tie.png")
    # The guard arm alone, to take the rabbit off.
    guard = sprite("orchard_arm_guard")
    canvas = np.zeros((1024, 1024, 4), np.float32)
    gw = guard.shape[1] / guard.shape[0] * 900
    over(canvas, resized(guard, gw, 900), round(512 - gw / 2), 62)
    on_magenta(canvas).save(RAW / "orchard_guide_guard.png")
    print("✓ orchard_guide_guard.png")


def guides():
    rabbit_guides()
    clap_guide()
    arm_guides()


# ───────────────────────────── Baking ─────────────────────────────

def key_rgb(rgb):
    """gait-inbetween's key, on an array: the magenta removed and its spill pulled out of the edges."""
    rgb = rgb.astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    m = np.minimum(r, b) - g
    alpha = np.clip(1 - (m - 46) / (120 - 46), 0, 1)
    spill = np.where(m > 46, m * 0.85, 0)
    r, b = np.clip(r - spill, 0, 255), np.clip(b - spill, 0, 255)
    rim = cv2.erode((alpha > 0.98).astype(np.uint8), np.ones((7, 7), np.uint8)) == 0
    cast = rim & (np.minimum(r, b) > g)
    r, b = np.where(cast, np.minimum(r, g + (r - b).clip(0)), r), np.where(cast, np.minimum(b, g + (b - r).clip(0)), b)
    return np.dstack([r, g, b, alpha * 255])


def painted(name, size):
    """A painted sheet keyed, at the size of its guide (the painter does not always keep the canvas size)."""
    image = Image.open(RAW / f"orchard_{name}.png").convert("RGB")
    if image.size != size:
        image = image.resize(size, Image.LANCZOS)
    return key_rgb(np.asarray(image))


def guide_keyed(name):
    return key_rgb(np.asarray(Image.open(RAW / f"orchard_guide_{name}.png").convert("RGB")))


def cut(sheet_, cols, rows, cw, ch):
    return [sheet_[(i // cols) * ch:(i // cols + 1) * ch, (i % cols) * cw:(i % cols + 1) * cw].copy() for i in range(cols * rows)]


def isolate(cell):
    """The cell's figure alone: its largest part and what lies close to it."""
    out = cell.copy()
    out[..., 3] *= gait.main_figure(out[..., 3])
    return out


def anchors(cell, centred):
    """Where a figure stands: the alpha-weighted centre column and its lowest ink row (or its centre row), and its size."""
    alpha = np.where(cell[..., 3] > SOLID, cell[..., 3], 0).astype(np.float64)
    ys, xs = np.nonzero(alpha)
    weight = alpha[ys, xs]
    cx = float((xs * weight).sum() / weight.sum())
    cy = float((ys * weight).sum() / weight.sum()) if centred else float(ys.max())
    return np.array([cx, cy]), math.sqrt(float((alpha > 0).sum()))


def lab_of(figures):
    return gait.lab_stats(figures)


def recolour(figure, source, target):
    """One straight line per Lab channel, taking the painter's colours (`source` stats) to the older paintings' (`target`)."""
    (mean_from, std_from), (mean_to, std_to) = source, target
    gain = np.clip(std_to / std_from, 0.8, 1.25)
    lab = cv2.cvtColor(np.ascontiguousarray(figure[..., :3] / 255), cv2.COLOR_RGB2Lab)
    lab = (lab - mean_from) * gain + mean_to
    rgb = cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2RGB)
    return np.dstack([np.clip(rgb * 255, 0, 255), figure[..., 3]]).astype(np.float32)


def transform(figure, scale, pivot, to):
    """The figure scaled by `scale` about its point `pivot`, which lands on `to`, on a canvas of its own size."""
    h, w = figure.shape[:2]
    m = np.array([[scale, 0, to[0] - scale * pivot[0]], [0, scale, to[1] - scale * pivot[1]]], np.float32)
    return affine(figure, m, (w, h))


def register(name, kept, guide_cells, out_scale=1.0, centred=False, fixes=None):
    """The cels of one rabbit sheet at the guide's place and size: the older paintings as laid in the guide, the new
    cells scaled and moved by the drift the painter gave the kept cells, coloured like the older paintings."""
    cols, rows, cw, ch = SHEETS[name]["grid"]
    sheet_ = painted(SHEETS[name].get("raw", name), (cols * cw, rows * ch))
    cells = [isolate(c) for c in cut(sheet_, cols, rows, cw, ch)]
    guide = [isolate(c) if i in kept else None for i, c in enumerate(guide_cells)]
    scales, shifts = [], []
    for i in kept:
        (g_at, g_size), (p_at, p_size) = anchors(guide[i], centred), anchors(cells[i], centred)
        scales.append(g_size / p_size)
        shifts.append((g_at, p_at))
    scale = float(np.mean(scales))
    # Where a painted point lands: to = scale * (p - p_ref) + g_ref, averaged over the kept cells.
    offset = np.mean([g - scale * p for g, p in shifts], axis=0)
    print(f"  {name}: painter's scale ×{1 / scale:.3f} (kept cells {', '.join(f'{1 / s:.3f}' for s in scales)}), drift {offset.round(1).tolist()}")
    source = lab_of([cells[i] for i in kept])
    target = lab_of([guide_cells[i] for i in kept])
    cels = []
    for i, cell in enumerate(cells):
        if i in kept:
            cel = guide_cells[i]
        else:
            fix = (fixes or {}).get(i, {})
            s = scale * fix.get("scale", 1.0)
            at, _ = anchors(cell, centred)
            to = scale * at + offset + np.array(fix.get("shift", (0, 0)))
            cel = transform(recolour(cell, source, target), s, at, to)
        if out_scale != 1.0:
            cel = resized(cel, cw * out_scale, ch * out_scale)
        cels.append(cel)
    return cels


SHEETS = {
    "turn": {"grid": (4, 2, 384, 512), "kept": [0, 2, 5, 7]},
    "chew": {"grid": (2, 2, 512, 512), "kept": [0]},
    "bound": {"grid": (4, 2, 384, 512), "kept": [0, 3]},
    "leap": {"grid": (3, 2, 512, 512), "kept": [0, 2, 4], "centred": True, "out": 1.4},
    "tumble": {"grid": (3, 2, 512, 512), "kept": [0], "centred": True},
}


def rabbit_cels():
    out = {}
    for name, spec in SHEETS.items():
        cols, rows, cw, ch = spec["grid"]
        extra = {}
        if name == "leap":
            guide_cells = [leap_cell(p, cw, ch) for p in LEAP]
        elif name == "tumble":
            first, extra = tumble_first()
            guide_cells = [first] + [np.zeros_like(first) for _ in range(5)]
        else:
            poses = {"turn": REVEAL, "chew": CHEW, "bound": BOUND}[name]
            guide_cells = [rabbit_cell(p, cw, ch, GUIDES[name][4]) for p in poses]
        cels = register(name, spec["kept"], guide_cells, spec.get("out", 1.0), spec.get("centred", False), spec.get("fixes"))
        k = spec.get("out", 1.0)
        entry = {"frames": len(cels), "cellW": round(cw * k), "cellH": round(ch * k), **extra}
        if name == "tumble":
            entry.update({"centreX": cw // 2, "centreY": ch // 2})
        elif name == "leap":
            entry.update({"centreX": round(cw * k / 2), "centreY": round(ch * k / 2), "height": round(LEAP_HEIGHT * k)})
        else:
            entry.update({"footX": round(cw * k / 2), "footY": round((ch - GROUND_INSET) * k), "unit": GUIDES[name][4] * k})
        out[name] = (cels, entry)
    return out


GUARD_HEIGHT, GUARD_TOP = 900, 62


def guard_split():
    """The guard arm as two layers: the arm with the bite and no rabbit, and the rabbit alone, both exactly as the
    older painting has them. The painter's bare arm is used only where the rabbit was, so the arm does not change
    when the rabbit is torn off it. Written to art/raw/orchard_guard_split.png (bare arm left, rabbit right)."""
    guard = sprite("orchard_arm_guard")
    gw = guard.shape[1] / guard.shape[0] * GUARD_HEIGHT
    left = round(512 - gw / 2)
    laid = over(np.zeros((1024, 1024, 4), np.float32), resized(guard, gw, GUARD_HEIGHT), left, GUARD_TOP)
    bare = painted("arm_guard_bare", (1024, 1024))
    # The rabbit is where the older painting differs from the bare arm (or has ink where the bare arm has none).
    diff = np.abs(laid[..., :3] - bare[..., :3]).mean(-1) * (laid[..., 3] / 255)
    differs = ((diff > 38) | ((laid[..., 3] > 128) & (bare[..., 3] < 60))).astype(np.uint8)
    differs = cv2.morphologyEx(differs, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(differs, connectivity=8)
    largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    body = (labels == largest).astype(np.uint8)
    body = cv2.morphologyEx(body, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
    filled = body.copy()
    contours, _ = cv2.findContours(body, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(filled, contours, -1, 1, cv2.FILLED)
    # The drops falling under it go with it.
    near = cv2.dilate(filled, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (161, 161)))
    touching = cv2.dilate(filled, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61)))
    for label in range(1, count):
        part = labels == label
        if label == largest:
            continue
        # Its muzzle, pressed into the sleeve, and the drops falling under it go with it.
        if (touching[part].any() and stats[label, cv2.CC_STAT_AREA] >= 30) or (near[part].any() and (bare[..., 3][part] < 60).mean() > 0.5):
            filled[part] = 1
    filled = cv2.morphologyEx(filled, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))
    mask = cv2.GaussianBlur(cv2.dilate(filled, np.ones((7, 7), np.uint8)).astype(np.float32), (0, 0), 2.5)
    mask = np.clip(mask * 1.4, 0, 1)
    arm = laid.copy()
    m = mask[..., None]
    arm[..., :3] = bare[..., :3] * m + laid[..., :3] * (1 - m)
    arm[..., 3] = bare[..., 3] * mask + laid[..., 3] * (1 - mask)
    rabbit = laid.copy()
    rabbit[..., 3] *= mask
    # Back to the older sprite's own box, so the arm draws where it always has.
    box = (left, GUARD_TOP, left + round(gw), GUARD_TOP + GUARD_HEIGHT)
    size = (guard.shape[1], guard.shape[0])
    layers = [resized(layer[box[1]:box[3], box[0]:box[2]], *size) for layer in (arm, rabbit)]
    out = np.concatenate(layers, axis=1)
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA").save(RAW / "orchard_guard_split.png")
    print("✓ orchard_guard_split.png")
    return layers


# ───────────────────────────── One animal ─────────────────────────────

# Lightness bands the fur is compared by, and the browns of the rot and of the bare skin of the rabbit that turns
# round and leaps, by lightness: (L, a, b).
BANDS = [0, 12, 24, 36, 48, 60, 70, 78, 84, 89, 100]
ROT = ([0, 15, 36, 50, 65, 80], [4, 9, 13, 15, 12, 7], [6, 18, 25, 29, 28, 25])
SKIN = ([0, 100], [8, 13], [8, 44])


def ramp(x, start, end):
    return np.clip((x - start) / (end - start), 0, 1)


def to_lab(figure):
    return cv2.cvtColor(np.ascontiguousarray(figure[..., :3] / 255).astype(np.float32), cv2.COLOR_RGB2Lab)


def bare_flesh(lab, alpha):
    """What is not fur on the rabbit of the guard arm: its salmon skin (ears, pads, nose), and its green rot. 0..1 each."""
    light, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    ink = alpha > 200
    # Blood is redder still at the same lightness: it is left alone.
    skin = ramp(a, 14, 20) * ramp(b, 10, 16) * (1 - ramp(a - 0.6 * light, 10, 16)) * (1 - ramp(b - a, 14, 20)) * ink
    green = (((a < 3) & (b > 18) & (light < 62)) | ((a < 10) & (b - 1.5 * a > 22) & (light < 80))) & (light > 12) & ink
    # The rot is one patch on its cheek, pale boils included: wherever there is a good deal of green around.
    patch = ramp(cv2.GaussianBlur(green.astype(np.float32), (0, 0), 11), 0.025, 0.08)
    rot = patch * ramp(b, 14, 20) * (1 - ramp(a, 18, 26)) * (1 - ramp(light, 78, 86)) * ink
    return [cv2.GaussianBlur(part.astype(np.float32), (0, 0), 0.8) for part in (skin, rot)]


def fur_colours(figures):
    """The middle colour of the fur in each lightness band, over a set of figures."""
    fur = []
    for figure in figures:
        lab = to_lab(figure)
        skin, rot = bare_flesh(lab, figure[..., 3])
        fur.append(lab[(figure[..., 3] > 200) & (skin < 0.05) & (rot < 0.05) & (lab[..., 1] < 16)])
    fur = np.concatenate(fur)
    return np.array([np.median(fur[(fur[:, 0] >= low) & (fur[:, 0] < high)], 0) for low, high in zip(BANDS[:-1], BANDS[1:])])


def one_coat(figure, worn, older):
    """The figure with its fur taken from the colours it was painted in (`worn`) to the older paintings' (`older`), its
    skin and its rot to their browns. The blood and the scraps of sleeve in its teeth and claws keep theirs."""
    lab = to_lab(figure)
    light, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    skin, rot = bare_flesh(lab, figure[..., 3])
    cloth = ramp(b - 0.9 * a, 22, 32) * ramp(b, 36, 46) * (1 - rot)
    fur = (1 - skin) * (1 - rot) * (1 - cloth)
    a = a + fur * np.interp(light, worn[:, 0], older[:, 1] - worn[:, 1])
    b = b + fur * np.interp(light, worn[:, 0], older[:, 2] - worn[:, 2])
    for part, (at, reds, yellows) in ((skin, SKIN), (rot, ROT)):
        a = a * (1 - part) + part * np.interp(light, at, reds)
        b = b * (1 - part) + part * np.interp(light, at, yellows)
    light = light * (1 - 0.16 * skin - 0.1 * rot)
    rgb = cv2.cvtColor(np.dstack([light, a, b]).astype(np.float32), cv2.COLOR_Lab2RGB)
    return np.dstack([np.clip(rgb * 255, 0, 255), figure[..., 3]]).astype(np.float32)


TUMBLE_CELL, TUMBLE_HEIGHT = 512, 380


def guard_layers():
    split = np.asarray(Image.open(RAW / "orchard_guard_split.png").convert("RGBA")).astype(np.float32)
    w = split.shape[1] // 2
    return split[:, :w], split[:, w:]


def rabbit_box(rabbit):
    ys, xs = np.nonzero(rabbit[..., 3] > SOLID)
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def tumble_first():
    """The rabbit as it hangs on the arm, cut to its box and laid in the first cell of the tumble, and where it is."""
    _, rabbit = guard_layers()
    x0, y0, x1, y1 = rabbit_box(rabbit)
    k = TUMBLE_HEIGHT / (y1 - y0)
    fig = resized(rabbit[y0:y1, x0:x1], (x1 - x0) * k, TUMBLE_HEIGHT)
    cell = np.zeros((TUMBLE_CELL, TUMBLE_CELL, 4), np.float32)
    left, top = round(TUMBLE_CELL / 2 - fig.shape[1] / 2), round(TUMBLE_CELL / 2 - fig.shape[0] / 2)
    over(cell, fig, left, top)
    # A point of the guard sprite (u, v) is at (left + (u - x0) * k, top + (v - y0) * k) in the cell.
    return cell, {"guardBox": [x0, y0, x1, y1], "cellScale": k, "cellLeft": left, "cellTop": top}


def tumble_guide():
    cell, _ = tumble_first()
    cells = [cell] + [np.zeros_like(cell) for _ in range(5)]
    on_magenta(sheet(cells, 3, 2, TUMBLE_CELL, TUMBLE_CELL)).save(RAW / "orchard_guide_tumble.png")
    print("✓ orchard_guide_tumble.png")


CLAP_ROWS_KEPT = 330  # how much of each painted frame, up from the cut of the sleeves, a clap cel holds


def clap_cels():
    """The six clap keys, each pair of forearms cut on the straight line the painter cut the sleeves on.
    The painter drew the hands of the raised key palm out with the thumbs outward: each of those hands is
    turned over on itself, which gives the thumbs toward the middle, as in the rebound key."""
    sheet_ = painted("clap_keys", (1536, 1024))
    solid = (sheet_[..., 3] > SOLID).astype(np.uint8)
    count, labels, stats, centroids = cv2.connectedComponentsWithStats(solid, connectivity=8)
    frames = {i: [] for i in range(6)}
    for label in range(1, count):
        if stats[label, cv2.CC_STAT_AREA] < 1500:
            continue
        cx, cy = centroids[label]
        frames[int(cy // 512) * 3 + int(cx // 512)].append(label)
    cels = []
    for i in range(6):
        row = i // 3
        parts = frames[i]
        if not parts:
            raise ValueError(f"clap key {i + 1} is empty")
        cut_y = max(stats[p, cv2.CC_STAT_TOP] + stats[p, cv2.CC_STAT_HEIGHT] for p in parts)
        cel = np.zeros((CLAP_ROWS_KEPT, 512, 4), np.float32)
        for p in parts:
            x, y, w, h = (int(stats[p, k]) for k in (cv2.CC_STAT_LEFT, cv2.CC_STAT_TOP, cv2.CC_STAT_WIDTH, cv2.CC_STAT_HEIGHT))
            piece = sheet_[y:y + h, x:x + w].copy()
            piece[..., 3] *= cv2.dilate((labels[y:y + h, x:x + w] == p).astype(np.uint8), np.ones((3, 3), np.uint8))
            if i == 1:
                piece = piece[:, ::-1].copy()
            over(cel, piece, x - (i % 3) * 512, y - (cut_y - CLAP_ROWS_KEPT))
        cels.append(cel)
        print(f"  clap key {i + 1}: {len(parts)} part(s), cut at {cut_y - row * 512}")
    return cels


REACH_CELL, REACH_HEIGHT, REACH_FLOOR = (384, 1024), 900, 40


def arm_box(name, cell=REACH_CELL, height=REACH_HEIGHT):
    art = sprite(name)
    w = art.shape[1] / art.shape[0] * height
    left, top = round(cell[0] / 2 - w / 2), round(cell[1] - REACH_FLOOR - height)
    return art, (left, top, left + round(w), top + height)


def drift(painted_cell, guide_cell):
    """How far the painter moved a kept figure: the shift that lays its outline best on the guide's."""
    a = (painted_cell[..., 3] > 127).astype(np.float32)
    b = (guide_cell[..., 3] > 127).astype(np.float32)
    (dx, dy), _ = cv2.phaseCorrelate(a, b)
    return dx, dy


def shifted(cell, dx, dy):
    m = np.array([[1, 0, dx], [0, 1, dy]], np.float32)
    return affine(cell, m, (cell.shape[1], cell.shape[0]))


def feather(mask, grow, blur):
    mask = cv2.dilate(mask.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow, grow))).astype(np.float32)
    return np.clip(cv2.GaussianBlur(mask, (0, 0), blur) * 1.5, 0, 1)


def reach_cels():
    """The reaching hand: relaxed, opening, open (the title desk's hand, untouched), gripping. Only the hand and
    wrist come from the new painting; the cuff and the sleeve stay the older painting's, so the arm does not
    flicker as the fingers move."""
    art, (x0, y0, x1, y1) = arm_box("desk_hand_open")
    cells = cut(painted("reach", (1536, 1024)), 4, 1, *REACH_CELL)
    guide = cut(guide_keyed("reach"), 4, 1, *REACH_CELL)
    dx, dy = drift(cells[2], guide[2])
    print(f"  reach: drift {dx:.1f}, {dy:.1f}")
    original = resized(art, x1 - x0, y1 - y0)
    # The cuff starts where the skin ends: below the fingers, the first row whose ink turns from skin to brown knit.
    opaque = original[..., 3] > 200
    red = np.where(opaque, original[..., 0], 0).sum(1) / np.maximum(1, opaque.sum(1))
    start = int(0.15 * (y1 - y0))
    cuff = start + int(np.argmax(red[start:] < 165))
    print(f"  reach: cuff at {cuff / (y1 - y0):.3f} of the arm")
    seam = np.clip((cuff + 6 - np.arange(y1 - y0)) / 12, 0, 1)[:, None]  # 1 above the cuff, 0 below
    cels = []
    for i, cell in enumerate(cells):
        if i == 2:
            cels.append(original)
            continue
        hand = shifted(isolate(cell), dx, dy)[y0:y1, x0:x1]
        cel = original.copy()
        # The new wrist is not quite as wide as the old one: the two are blended over the whole wrist, so the
        # outline narrows gradually instead of stepping at the cuff.
        ramp = np.clip((cuff - 4 - np.arange(y1 - y0)) / 46, 0, 1)[:, None]
        a_h, a_o = hand[..., 3:] * ramp[..., None], original[..., 3:] * (1 - ramp[..., None])
        cel[..., 3] = np.clip(a_h[..., 0] + a_o[..., 0], 0, 255)
        cel[..., :3] = np.divide(hand[..., :3] * a_h + original[..., :3] * a_o, a_h + a_o, out=np.zeros_like(hand[..., :3]), where=(a_h + a_o) > 1e-3)
        cels.append(cel)
    return cels, {"contactX": 0.5, "contactY": 0.04}


def tie_cels():
    """The tourniquet going on: the bitten arm (untouched), the rope once round, three turns knotted. Only the rope
    comes from the new painting, laid over the older bitten arm, so the infection drawn into the arm still fits."""
    art, (x0, y0, x1, y1) = arm_box("orchard_arm_bitten")
    cells = cut(painted("tie", (1536, 1024)), 4, 1, *REACH_CELL)
    guide = cut(guide_keyed("tie"), 4, 1, *REACH_CELL)
    dx, dy = drift(cells[0], guide[0])
    print(f"  tie: drift {dx:.1f}, {dy:.1f}")
    base = shifted(isolate(cells[0]), dx, dy)
    original = resized(art, x1 - x0, y1 - y0)
    cels = [original]
    for i in (1, 2):
        rope = shifted(isolate(cells[i]), dx, dy)
        diff = np.abs(rope[..., :3] - base[..., :3]).mean(-1)
        new_ink = (rope[..., 3] > 128) & ((diff > 45) | (base[..., 3] < 60))
        new_ink[: int(REACH_CELL[1] * 0.55)] = False  # the rope goes on below the bite, nowhere above
        new_ink = cv2.morphologyEx(new_ink.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        count, labels, stats, _ = cv2.connectedComponentsWithStats(new_ink, connectivity=8)
        keep = np.zeros_like(new_ink)
        for label in range(1, count):
            if stats[label, cv2.CC_STAT_AREA] > 400:
                keep[labels == label] = 1
        keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
        # The coils are close in tone to the sleeve: across the arm, every row the rope crosses is taken whole.
        rows = np.nonzero(keep.sum(1) >= 6)[0]
        band = keep.copy()
        band[rows.min():rows.max() + 1] = 1
        band &= (rope[..., 3] > 60)
        print(f"  tie {i + 1}: rope rows {rows.min()}–{rows.max()}")
        mask = feather(band, 5, 1.5)[y0:y1, x0:x1]
        layer = rope[y0:y1, x0:x1].copy()
        layer[..., 3] *= mask
        cels.append(over(original.copy(), layer, 0, 0))
    return cels


def write_atlas(name, cels, columns):
    """Cels of one size laid out in rows of `columns`, as public/assets/sprites/orchard_cels_<name>.webp, and its manifest entry."""
    h, w = cels[0].shape[:2]
    rows = math.ceil(len(cels) / columns)
    atlas = np.zeros((rows * h, columns * w, 4), np.float32)
    for i, cel in enumerate(cels):
        atlas[(i // columns) * h:(i // columns + 1) * h, (i % columns) * w:(i % columns + 1) * w] = cel
    image = Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), "RGBA")
    key = f"orchard_cels_{name}"
    image.save(SPRITES / f"{key}.webp", quality=90, method=5)
    # The art processor keeps the entries it finds in the manifest: this one is written here, in its format.
    manifest = json.loads(MANIFEST.read_text())
    manifest[key] = {"file": f"sprites/{key}.webp", "w": image.width, "h": image.height}
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    print(f"✓ {key}.webp {image.width}x{image.height}")
    return {"sprite": key, "columns": columns}


def contact(cels_by_name, path):
    rows = []
    for cels in cels_by_name:
        row = [np.clip(c, 0, 255).astype(np.uint8) for c in cels]
        top = max(c.shape[0] for c in row)
        rows.append([np.pad(c, ((0, top - c.shape[0]), (0, 0), (0, 0))) for c in row])
    gait.contact_sheet(rows, path)


def bake(sheet_dir):
    layout = json.loads(LAYOUT.read_text()) if LAYOUT.exists() else {}
    shown = []
    rabbits = rabbit_cels()
    arm, rabbit = guard_layers()
    worn = fur_colours([rabbit])
    older = fur_colours([rabbits["turn"][0][5], rabbits["leap"][0][4]])
    rabbit = one_coat(rabbit, worn, older)
    rabbits["tumble"][0][:] = [one_coat(cel, worn, older) for cel in rabbits["tumble"][0]]
    for name, (cels, entry) in rabbits.items():
        entry.update(write_atlas(name, cels, min(len(cels), 4)))
        layout[name] = entry
        shown.append(cels)
    clap = clap_cels()
    layout["clap"] = {"frames": len(clap), "cellW": 512, "cellH": CLAP_ROWS_KEPT, "keys": CLAP_KEYS, **write_atlas("clap", clap, 3)}
    shown.append(clap)
    reach, contact_point = reach_cels()
    layout["reach"] = {"frames": len(reach), "cellW": reach[0].shape[1], "cellH": reach[0].shape[0], **contact_point, **write_atlas("reach", reach, 4)}
    shown.append(reach)
    tie = tie_cels()
    layout["tie"] = {"frames": len(tie), "cellW": tie[0].shape[1], "cellH": tie[0].shape[0], **write_atlas("tie", tie, 3)}
    shown.append(tie)
    layout["guard"] = {"frames": 2, "cellW": arm.shape[1], "cellH": arm.shape[0], **write_atlas("guard", [arm, rabbit], 2)}
    shown.append([arm, rabbit])
    LAYOUT.write_text(json.dumps(layout, indent=2) + "\n")
    print(f"✓ {LAYOUT.relative_to(ROOT)}")
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        contact(shown, sheet_dir / "orchard_cels.png")


if __name__ == "__main__":
    args = sys.argv[1:]
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = Path(args[at + 1])
        del args[at:at + 2]
    command = args[0] if args else "bake"
    if command == "guides":
        guides()
    elif command == "guard":
        guard_split()
        tumble_guide()
    elif command == "bake":
        bake(sheet_dir)
    else:
        raise SystemExit(f"unknown command {command}")
