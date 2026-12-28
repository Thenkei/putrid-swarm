"""Bake a character's painted gait keys into registered cels, drawing the in-betweens.

    python tools/gait-inbetween.py [type ...] [--sheet DIR]

Needs Python with NumPy, Pillow and OpenCV; the contrib build (opencv-contrib-python-headless)
for DeepFlow, which follows fast limbs better than the DIS flow of the plain build.

For each character with painted keys (art/raw/gait_<key>_<view>.png, one whole cycle per
picture, see GAITS in tools/art-manifest.mjs) and a `keys` timing in its profile
(src/render/mob-cycles/<type>.json: the phase of the cycle each painted key sits on), this
keys the magenta out, cuts the cells, brings every figure to the scale of the character's
other paintings, stands them on one ground line and one trunk line, then fills the cycle:
a cel that falls on a key is the painting itself, one that falls between two keys is drawn
from both by optical flow. The flow is guided by the distance to the silhouette as much as
by the paint, since a limb crossing flat colour gives the paint nothing to hold on to, and
where the two warped paintings still disagree the nearer one is kept whole rather than
ghosted over the other. An in-between that lost paint or came out in threads (one leg
passing in front of the other is more than a flow can follow) is given up: the nearer key
stands in for it, leaning a little toward the next.

A profile's `strike` is the same for the blow of those who lay hands on a board
(art/raw/strike_<key>_<view>.png), and for the lunge of the animals: registered on the planted
feet (an animal's hind feet), then set so that the hands or the muzzle of the `contact` key
reach where the older gripping pose has them.

Writes art/cels/gait/<type>_<view>.png (and <type>_strike_<view>.png), a strip of the cycle's cels at twice the atlas
size; `pnpm art:process --only mob_gaits` lays those strips into the runtime atlas.
`--sheet DIR` also saves a contact sheet per character there, to look the cycle over.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
OUT = ROOT / "art/cels/gait"
PAIRS = ROOT / "art/refs/gait-pairs"
SPRITES = ROOT / "public/assets/sprites"
PROFILES = ROOT / "src/render/mob-cycles"
LAYOUT = json.loads((ROOT / "src/render/mob-gaits.json").read_text())
BOSSES = {"mechanic", "mail", "chief", "mayor"}
ANIMALS = {"dog", "boar", "deer"}
WHEELED = {"mechanic", "mayor"}
# The row of each character in the pose atlas (ART[].row in src/render/infected.ts).
POSE_ROWS = {"shambler": 0, "runner": 1, "brute": 2, "dog": 3, "boar": 4, "deer": 5}
# The cub's bound: the phase of each painted key, the order they are read in, and how many pixels of a cel
# one pixel of its committed paintings becomes.
CUB = {"keys": [0, 0.17, 0.34, 0.5, 0.67, 0.84], "order": [0, 1, 2, 3, 4, 5], "scale": 0.5, "frames": 16}
SCALE = 2  # the cels are baked at twice the atlas size, so the flow has pixels to follow
W, H = LAYOUT["cellWidth"] * SCALE, LAYOUT["cellHeight"] * SCALE
GROUND = H - LAYOUT["groundInset"] * SCALE
SOLID = 40


def keyed(path):
    """RGBA float array with the magenta removed and its spill pulled out, as tools/process-art.mjs does."""
    rgb = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    m = np.minimum(r, b) - g
    alpha = np.clip(1 - (m - 46) / (120 - 46), 0, 1)
    spill = np.where(m > 46, m * 0.85, 0)
    r, b = np.clip(r - spill, 0, 255), np.clip(b - spill, 0, 255)
    # The last pixels before the background keep a violet cast that the key leaves alone: on that rim
    # only, red and blue are held to the green, so an outline never glows against the night.
    rim = cv2.erode((alpha > 0.98).astype(np.uint8), np.ones((7, 7), np.uint8)) == 0
    cast = rim & (np.minimum(r, b) > g)
    r, b = np.where(cast, np.minimum(r, g + (r - b).clip(0)), r), np.where(cast, np.minimum(b, g + (b - r).clip(0)), b)
    return np.dstack([r, g, b, alpha * 255])


def find_cut(counts, expected, window):
    lo, hi = max(1, round(expected - window)), min(len(counts) - 2, round(expected + window))
    best, start = None, None
    for i in range(lo, hi + 2):
        empty = i <= hi and counts[i] <= 1
        if empty and start is None:
            start = i
        if not empty and start is not None:
            if best is None or i - start > best[1] - best[0]:
                best = (start, i)
            start = None
    if best:
        return (best[0] + best[1] - 1) // 2
    return lo + int(np.argmin(counts[lo:hi + 1]))


def main_figure(alpha):
    """The mask of the figure: its largest connected part and whatever lies close to it (a dropped letter, a tine)."""
    count, labels, stats, _ = cv2.connectedComponentsWithStats((alpha > SOLID).astype(np.uint8), connectivity=8)
    if count <= 1:
        raise ValueError("empty cell")
    largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    body = (labels == largest).astype(np.uint8)
    near = cv2.dilate(body, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
    keep = np.zeros_like(body)
    for label in range(1, count):
        part = labels == label
        if label == largest or (stats[label, cv2.CC_STAT_AREA] >= 30 and near[part].any()):
            keep |= part.astype(np.uint8)
    return cv2.dilate(keep, np.ones((5, 5), np.uint8)) > 0


def cut_keys(path, cols, rows):
    sheet = keyed(path)
    solid = sheet[..., 3] > SOLID
    height, width = solid.shape
    xs = [0] + [find_cut(solid.sum(0), width * c / cols, width * 0.1) for c in range(1, cols)] + [width]
    ys = [0] + [find_cut(solid.sum(1), height * r / rows, height * 0.12) for r in range(1, rows)] + [height]
    keys, lifts = [], []
    for r in range(rows):
        bottoms = []
        for c in range(cols):
            cell = sheet[ys[r]:ys[r + 1], xs[c]:xs[c + 1]].copy()
            cell[..., 3] *= main_figure(cell[..., 3])
            filled = np.argwhere(cell[..., 3] > SOLID)
            (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
            keys.append(cell[top:bottom, left:right])
            bottoms.append(ys[r] + bottom)
        # The row is painted on one baseline: a figure that ends above the lowest one is off the ground.
        lifts += [max(bottoms) - bottom for bottom in bottoms]
    return keys, lifts


def pair_sheets(key, view, count):
    """One picture per pair of consecutive keys, the earlier on the left: what the painter of an in-between is shown.
    Written to art/refs/gait-pairs/<key>_<view>_<n>.png, n counting from 1."""
    keys, lifts = cut_keys(RAW / f"gait_{key}_{view}.png", count // 2, 2)
    PAIRS.mkdir(parents=True, exist_ok=True)
    for n in range(count):
        sheet = np.zeros((1024, 1536, 4), np.float32)
        sheet[...] = (255, 0, 255, 255)
        for side, i in enumerate((n, (n + 1) % count)):
            figure, (height, width) = keys[i], keys[i].shape[:2]
            left, top = 384 + side * 768 - width // 2, 900 - height - round(lifts[i])
            alpha = figure[..., 3:] / 255
            sheet[top:top + height, left:left + width, :3] = figure[..., :3] * alpha + sheet[top:top + height, left:left + width, :3] * (1 - alpha)
        Image.fromarray(sheet[..., :3].astype(np.uint8), "RGB").save(PAIRS / f"{key}_{view}_{n + 1}.png")


def trunk_centre(figure, animal):
    alpha = figure[..., 3]
    height = alpha.shape[0]
    band = alpha if animal else alpha[round(height * 0.3):round(height * 0.7)]
    weight = np.where(band > SOLID, band, 0).sum(0)
    return float((weight * np.arange(len(weight))).sum() / max(1.0, weight.sum()))


def older_poses(key, view):
    """The character's three older paintings, and what brings them to atlas scale: the new keys are sized and coloured after them."""
    figures = [np.asarray(Image.open(SPRITES / f"{key}_{view}_{pose}.webp").convert("RGBA")).astype(np.float32) for pose in "apb"]
    return figures, LAYOUT["inkHeight"] / figures[0].shape[0]


def lab_stats(figures):
    """Mean and spread of each Lab channel over the painted pixels of a set of RGBA figures."""
    pixels = np.concatenate([
        cv2.cvtColor(np.ascontiguousarray(f[..., :3].astype(np.float32) / 255), cv2.COLOR_RGB2Lab)[f[..., 3] > 200] for f in figures
    ])
    return pixels.mean(0), pixels.std(0)


def match_palette(keys, older):
    """Bring the keys back to the palette of the character's older poses: a sheet painted on magenta drifts
    toward it in its darks, and the walk must not change colour when the figure stops to strike.
    One straight line per Lab channel, so hatching and shading stay."""
    (mean_to, std_to), (mean_from, std_from) = lab_stats(older), lab_stats(keys)
    gain = np.clip(std_to / std_from, 0.8, 1.25)
    out = []
    for figure in keys:
        lab = cv2.cvtColor(np.ascontiguousarray(figure[..., :3] / 255), cv2.COLOR_RGB2Lab)
        lab = (lab - mean_from) * gain + mean_to
        rgb = cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2RGB)
        out.append(np.dstack([np.clip(rgb * 255, 0, 255), figure[..., 3]]).astype(np.float32))
    return out


def overlap_centres(keys):
    """For a figure pushing a machine: the column of each key that lays its silhouette best over the first one's.
    The machine is most of the paint and does not change, so it is what ends up registered."""
    def profile(figure):
        return (figure[..., 3] > SOLID).sum(0).astype(np.float32)
    first = profile(keys[0])
    centre = trunk_centre(keys[0], True)
    centres = [centre]
    for figure in keys[1:]:
        column = profile(figure)
        best, shift = -1.0, 0
        for d in range(-len(first) // 3, len(first) // 3):
            a = first[max(0, d):len(first) + min(0, d) if d < 0 else len(first)]
            b = column[max(0, -d):]
            n = min(len(a), len(b))
            score = float(np.minimum(a[:n], b[:n]).sum())
            if score > best:
                best, shift = score, d
        centres.append(centre - shift)
    return centres


def place(figure, scale, centre, lift=0.0, across=W):
    """The figure on a cel `across` wide: premultiplied float RGBA, its `centre` column on the centre line, lowest ink `lift` above the ground line."""
    height, width = figure.shape[:2]
    size = (max(1, round(width * scale)), max(1, round(height * scale)))
    premultiplied = figure.copy()
    premultiplied[..., :3] *= premultiplied[..., 3:] / 255
    small = cv2.resize(premultiplied, size, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    left, top = round(across / 2 - centre * scale), GROUND - size[1] - round(lift * scale)
    if left < 2 or left + size[0] > across - 2 or top < 2:
        raise ValueError(f"a key is {size[0]}x{size[1]} at {left},{top}: it leaves its {across}x{H} cel")
    cel = np.zeros((H, across, 4), np.float32)
    cel[top:top + size[1], left:left + size[0]] = small
    return np.clip(cel, 0, 255)


def guide(cel):
    """What the flow reads: the distance to the outline, inside and out, with the paint's own tones over it."""
    alpha = cel[..., 3]
    inside = (alpha > 127).astype(np.uint8)
    field = cv2.distanceTransform(inside, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - inside, cv2.DIST_L2, 5)
    reach = 26.0 * SCALE / 2
    shape = np.clip(0.5 + field / (2 * reach), 0, 1)
    luma = (cel[..., :3] @ np.array([0.299, 0.587, 0.114], np.float32)) / 255
    return np.clip((0.62 * shape + 0.38 * luma * (alpha / 255)) * 255, 0, 255).astype(np.uint8)


# DeepFlow matches before it refines, so a boot that travels further than its own width is still found;
# the plain OpenCV build only has DIS, which loses it more often.
if hasattr(cv2, "optflow"):
    _deep = cv2.optflow.createOptFlow_DeepFlow()

    def flow(a, b):
        return _deep.calc(guide(a), guide(b), None)
else:
    _dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    _dis.setFinestScale(0)
    _dis.setPatchSize(12)
    _dis.setPatchStride(3)
    _dis.setGradientDescentIterations(40)
    _dis.setVariationalRefinementIterations(8)

    def flow(a, b):
        return cv2.GaussianBlur(_dis.calc(guide(a), guide(b), None), (0, 0), 2.2)


_grids = {}


def _grid(field):
    """The pixel coordinates of a cel the size of this field: gait cels and the wider cels of a blow share the code."""
    height, width = field.shape[:2]
    if (height, width) not in _grids:
        _grids[height, width] = np.dstack(np.meshgrid(np.arange(width, dtype=np.float32), np.arange(height, dtype=np.float32)))
    return _grids[height, width]


def warp(cel, field):
    at = _grid(field) + field
    return cv2.remap(cel, at[..., 0], at[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)


def torn(field):
    """Where a warp folds or stretches its painting past recognition: more than twice, or less than half, its size."""
    at = _grid(field) + field
    xy, xx = np.gradient(at[..., 0])
    yy, yx = np.gradient(at[..., 1])
    area = xx * yy - xy * yx
    stretch = np.sqrt(np.maximum(xx * xx + xy * xy, yx * yx + yy * yy))
    return (area < 0.45) | (area > 2.2) | (stretch > 2.0)


def crispen(cel):
    """Averaging softens the outline: bring the edge back to the crispness of a painting."""
    alpha = cel[..., 3:] / 255
    crisp = np.clip((alpha - 0.5) * 1.6 + 0.5, 0, 1)
    cel[..., :3] *= np.divide(crisp, alpha, out=np.zeros_like(alpha), where=alpha > 1e-3)
    cel[..., 3:] = crisp * 255
    return cel


def tidy(cel):
    """Drop the crumbs a warp tears off: anything small that is not joined to the figure."""
    count, labels, stats, _ = cv2.connectedComponentsWithStats((cel[..., 3] > SOLID).astype(np.uint8), connectivity=8)
    if count > 2:
        largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        for label in range(1, count):
            if label != largest and stats[label, cv2.CC_STAT_AREA] < 0.04 * stats[largest, cv2.CC_STAT_AREA]:
                cel[labels == label] = 0
    return cel


_core = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (4 * SCALE + 1, 4 * SCALE + 1))


def core(cel):
    """The painted area that is thick enough to be a body or a limb. A leg drawn out into a thread
    keeps some area and loses all of this."""
    return float(cv2.erode((cel[..., 3] > 127).astype(np.uint8), _core).sum())


def thread(cel):
    """Length of the longest thin strand of the figure. Fur tips and fingers are short; a leg stretched
    between where it was and where it is going is a long one."""
    solid = (cel[..., 3] > 127).astype(np.uint8)
    thick = cv2.dilate(cv2.morphologyEx(solid, cv2.MORPH_OPEN, _core), np.ones((2 * SCALE + 1, 2 * SCALE + 1), np.uint8))
    count, _, stats, _ = cv2.connectedComponentsWithStats(cv2.subtract(solid, thick), connectivity=8)
    return max((max(stats[i, cv2.CC_STAT_WIDTH], stats[i, cv2.CC_STAT_HEIGHT]) for i in range(1, count)), default=0)


def sound(cel, expected, field, strand):
    """Whether a warped cel holds together: it kept its limbs, grew no strand that its keys do not have,
    and little of it was torn in the making."""
    solid = cel[..., 3] > 127
    kept = core(cel) / max(1.0, expected)
    rip = (torn(field) & solid).sum() / max(1, solid.sum())
    return CORE_LOW < kept < CORE_HIGH and rip < TORN_SLACK and thread(cel) <= strand + STRAND_SLACK, (kept, rip)


def inbetween(a, b, ab, ba, t):
    """The cel a fraction `t` of the way from key `a` to key `b`, and whether it holds together."""
    # Flows from the in-between back to each key, from the two measured between the keys.
    to_a = -(1 - t) * t * ab + t * t * ba
    to_b = (1 - t) * (1 - t) * ab - t * (1 - t) * ba
    from_a, from_b = warp(a, to_a), warp(b, to_b)
    # Where the two agree they are mixed; where they do not, the nearer painting stands alone, so a
    # limb is never drawn twice at half strength.
    gap = np.abs(from_a - from_b).max(axis=2) / 255
    gap = cv2.GaussianBlur(cv2.dilate(gap, np.ones((5, 5), np.uint8)), (0, 0), 2.0)
    pick = np.clip((gap - 0.10) / 0.22, 0, 1)[..., None]
    nearer = from_a if t < 0.5 else from_b
    mixed = (1 - t) * from_a + t * from_b
    out = tidy(crispen(mixed * (1 - pick) + nearer * pick))
    return out, *sound(out, (1 - t) * core(a) + t * core(b), to_a if t < 0.5 else to_b, max(thread(a), thread(b)))


def nudge(a, b, ab, ba, t):
    """One painting leaning a little toward the next: what stands in for an in-between that fell apart."""
    lean = 0.3
    source, field = (a, -lean * t * ab) if t < 0.5 else (b, -lean * (1 - t) * ba)
    out = tidy(crispen(warp(source, field)))
    return out if sound(out, core(source), field, thread(source))[0] else source


CORE_LOW, CORE_HIGH = 0.94, 1.08
TORN_SLACK = 0.03
STRAND_SLACK = 3 * SCALE


def ground(cel):
    """An in-between of two grounded keys stands on the ground too: a warp may leave it a pixel or two above."""
    rows = np.flatnonzero((cel[..., 3] > 160).sum(1) >= 3)
    drop = GROUND - 1 - int(rows.max()) if len(rows) else 0
    return np.roll(cel, drop, axis=0) if 0 < drop < 12 * SCALE else cel


def unpremultiply(cel):
    alpha = cel[..., 3:]
    rgb = np.divide(cel[..., :3] * 255, alpha, out=np.zeros_like(cel[..., :3]), where=alpha > 0.5)
    return np.clip(np.dstack([rgb, alpha]), 0, 255).astype(np.uint8)


def feet_centre(figure):
    """Column the planted feet stand around: the weight of the lowest sixth of the figure."""
    alpha = figure[..., 3]
    band = alpha[round(alpha.shape[0] * 0.84):]
    weight = np.where(band > SOLID, band, 0).sum(0)
    return float((weight * np.arange(len(weight))).sum() / max(1.0, weight.sum()))


def hind_centre(figure, forward):
    """Column of the planted hind feet of a lunging animal: the rear end of what stands on the ground."""
    alpha = figure[..., 3]
    columns = np.flatnonzero((alpha[round(alpha.shape[0] * 0.9):] > SOLID).any(0))
    return float(columns.max() if forward < 0 else columns.min())


def reach(cel, forward):
    """How far the hands get: the furthest painted column of the upper three quarters of a cel, on the side it faces."""
    rows = np.flatnonzero((cel[..., 3] > 127).any(1))
    upper = cel[rows.min():rows.min() + round(0.75 * (rows.max() - rows.min())), :, 3] > 127
    columns = np.flatnonzero(upper.any(0))
    return int(columns.max() if forward > 0 else columns.min())


def bake(sheet, phases, order, older, older_scale, register="trunk", airborne=0, hold=False, frames=LAYOUT["frames"], cols=None, reach_to=None,
         width=W, mids=None):
    """The cels of one cycle. `mids` is a second sheet holding the drawing between each key and the next (a sprint's);
    `width` the width of the cel, wider than a gait's for a blow."""
    cols = cols or len(phases) // 2
    keys, lifts = cut_keys(sheet, cols, 2)
    keys, lifts = [keys[i] for i in order], [lifts[i] for i in order]
    inked = lambda figures: np.mean([(figure[..., 3] > SOLID).sum() for figure in figures])
    area = inked(keys)
    sizes = [1.0] * len(keys)
    if mids:
        # Painted in pictures of their own, the in-betweens are brought to the size of the keys, then take their
        # places between them: each halfway from its key to the next, in phase as in the drawing.
        count = len(keys)
        if isinstance(mids, list):
            # One picture per in-between, each painted from its two keys: it is sized after them and leaves the
            # ground as much as they do, a picture of one figure having no baseline to measure a lift from.
            between = [cut_keys(path, 1, 1)[0][0] for path in mids]
            between = [between[i] for i in order]
            mid_sizes = [((inked([keys[i]]) + inked([keys[(i + 1) % count]])) / 2 / inked([between[i]])) ** 0.5 for i in range(count)]
            between_lifts = [(lifts[i] + lifts[(i + 1) % count]) / 2 / mid_sizes[i] for i in range(count)]
        else:
            between, between_lifts = cut_keys(mids, cols, 2)
            between, between_lifts = [between[i] for i in order], [between_lifts[i] for i in order]
            mid_sizes = [(area / inked(between)) ** 0.5] * count
        ends = [*phases[1:], 1.0]
        keys = [figure for pair in zip(keys, between) for figure in pair]
        lifts = [lift for pair in zip(lifts, between_lifts) for lift in pair]
        sizes = [size for mid in mid_sizes for size in (1.0, mid)]
        phases = [at for pair in zip(phases, [(a + b) / 2 for a, b in zip(phases, ends)]) for at in pair]
        order = [label for i in order for label in (i, f"{i}½")]
    keys = match_palette(keys, older)
    wanted = np.mean([(figure[..., 3] > SOLID).sum() for figure in older]) * older_scale ** 2
    scale = SCALE * (wanted / area) ** 0.5
    centres = overlap_centres(keys) if register == "overlap" else [feet_centre(figure) for figure in keys] if register == "feet" \
        else [hind_centre(figure, reach_to[1]) for figure in keys] if register == "hind" \
        else [trunk_centre(figure, register == "mass") for figure in keys]
    if reach_to:
        # A blow is registered on its planted feet, then moved as one so that the hands of one key (`at`) arrive
        # where the older painting of that moment has them: on the board, which the game places from that painting.
        at, forward, column = reach_to
        shift = reach(keys[at], forward) - (column - width / 2) / scale - centres[at]
        # A long animal at full stretch reaches further than a gait cel is wide: it then goes as far as the cel lets it.
        half = (width / 2 - 3 * SCALE) / scale
        low = max(figure.shape[1] - half - centre for figure, centre in zip(keys, centres))
        high = min(half - centre for centre in centres)
        if low > high:
            # No single place holds every key: each then gives the least it has to, and the feet slide by that much.
            moved = [centre + (low + high) / 2 for centre in centres]
            held = [min(max(centre, figure.shape[1] - half), half) for figure, centre in zip(keys, moved)]
            slide = max(abs(a - b) for a, b in zip(moved, held)) * scale / SCALE
            print(f"  {sheet.name}: too long for one cel at full stretch, the planted feet slide by up to {slide:.0f} atlas px")
            centres = held
        else:
            if not low <= shift <= high:
                print(f"  {sheet.name}: the reach stops {abs(shift - min(max(shift, low), high)) * scale / SCALE:.0f} atlas px short of the older pose")
            centres = [centre + min(max(shift, low), high) for centre in centres]
    # Only a sprint leaves the ground in its painting; a walker always has a boot down, and the gallops
    # are lifted by the game. A few pixels of difference between two grounded figures is the painter's hand.
    tall = max(figure.shape[0] for figure in keys)
    # `airborne` is the share of the painted lift that is kept: the game raises a sprinter in its flight too.
    lifts = [airborne * lift if lift > 0.04 * tall else 0 for lift in lifts]
    cels = [place(figure, scale * size, centre, lift, width) for figure, centre, lift, size in zip(keys, centres, lifts, sizes)]
    count = len(cels)
    # A sprint's keys are a whole stride apart, legs exchanged: nothing can be drawn between them, and at
    # that pace nothing needs to be. Such a cycle (`hold`) shows each key for the cels nearest to it.
    flows = [None if hold else (flow(cels[i], cels[(i + 1) % count]), flow(cels[(i + 1) % count], cels[i])) for i in range(count)]
    out, held = [], []
    for frame in range(frames):
        phase = frame / frames
        after = next((i for i, at in enumerate(phases) if at > phase), count)
        i = after - 1
        start, end = phases[i], phases[after] if after < count else 1.0
        t = (phase - start) / (end - start)
        a, b = cels[i], cels[(i + 1) % count]
        if hold or t < 0.02 or t > 0.98:
            out.append(a if t < 0.5 else b)
            continue
        cel, whole, (kept, rip) = inbetween(a, b, *flows[i], t)
        if not whole:
            held.append(f"{frame} (keys {order[i]}→{order[(i + 1) % count]}, limbs ×{kept:.2f}, torn {rip:.3f})")
            cel = nudge(a, b, *flows[i], t)
        out.append(ground(cel))
    return [unpremultiply(cel) for cel in out], [unpremultiply(cel) for cel in cels], held


def contact_sheet(rows, path):
    """Rows of cels over a mid-grey ground, so pale ink and dark ink both show."""
    height = sum(row[0].shape[0] for row in rows)
    width = max(sum(cel.shape[1] for cel in row) for row in rows)
    sheet = Image.new("RGB", (width, height), (104, 110, 104))
    y = 0
    for row in rows:
        x = 0
        for cel in row:
            image = Image.fromarray(cel, "RGBA")
            sheet.paste(image, (x, y), image)
            x += cel.shape[1]
        y += row[0].shape[0]
    sheet.save(path)


def main():
    args = sys.argv[1:]
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = Path(args[at + 1])
        sheet_dir.mkdir(parents=True, exist_ok=True)
        del args[at:at + 2]
    OUT.mkdir(parents=True, exist_ok=True)
    flags = {arg for arg in args if arg.startswith("--")}
    args = [arg for arg in args if not arg.startswith("--")]

    def report(name, cels, keys, held):
        print(f"✓ {name}: {len(keys)} keys, {len(cels)} cels" + (f"; leaning on a key at cel {', '.join(held)}" if held else ""))

    for profile_path in sorted(PROFILES.glob("*.json")):
        kind = profile_path.stem
        if args and kind not in args:
            continue
        profile = json.loads(profile_path.read_text())
        phases = profile.get("keys")
        if not phases:
            continue
        key = f"{'boss' if kind in BOSSES else 'en'}_{kind}"
        register = "mass" if kind in ANIMALS else "overlap" if kind in WHEELED else "trunk"
        rows = []
        for view in ("front", "back"):
            source = RAW / f"gait_{key}_{view}.png"
            if not source.exists():
                print(f"- {kind} {view}: no painted keys at {source.relative_to(ROOT)}")
                break
            # A sheet with one figure put right afterwards is read in its retouched form.
            retouch = RAW / f"gait_{key}_{view}_retouch.png"
            source = retouch if retouch.exists() else source
            # A view may list its keys in another order than they were painted in (`order`), or drop one.
            order = profile.get("order", {}).get(view, list(range(len(phases))))
            # A sprint's in-betweens: one picture each when they are all there, else the sheet that holds the eight.
            singles = [RAW / f"gait_{key}_{view}_mid{n + 1}.png" for n in range(len(phases))]
            between = singles if all(path.exists() for path in singles) else RAW / f"gait_{key}_{view}_mid.png"
            if not profile.get("mids") or not (isinstance(between, list) or between.exists()):
                between = None
            if "--pairs" in flags and profile.get("mids"):
                pair_sheets(key, view, len(phases))
            cels, keys, held = bake(source, phases, order, *older_poses(key, view), register, profile.get("airborne", 0), profile.get("hold", False),
                                    mids=between)
            Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"{kind}_{view}.png")
            rows += [keys, cels[:len(cels) // 2], cels[len(cels) // 2:]]
            report(f"{kind} {view}", cels, keys, held)
        if sheet_dir and rows:
            contact_sheet(rows, sheet_dir / f"{kind}.png")
        # A boss's blow starts and ends on the pictures around it: tools/boss-strikes.py bakes it.
        strike = profile.get("strike") if kind not in BOSSES else None
        rows = []
        for view in ("front", "back") if strike else ():
            source = RAW / f"strike_{key}_{view}.png"
            if not source.exists():
                print(f"- {kind} {view}: no painted blow at {source.relative_to(ROOT)}")
                break
            # Where the hands of the older gripping pose reach, in a cel of this size: the pose atlas holds
            # two standing heights across each of its cells, around the same ground point.
            poses = np.asarray(Image.open(SPRITES / "defense_mob_poses.webp").convert("RGBA")).astype(np.float32)
            cell_w, cell_h = poses.shape[1] // 12, poses.shape[0] // 11
            column = 2 * 2 + (0 if view == "front" else 1)
            grip = poses[POSE_ROWS[kind] * cell_h:(POSE_ROWS[kind] + 1) * cell_h, column * cell_w:(column + 1) * cell_w]
            forward = -1 if view == "front" else 1
            per_height = SCALE * LAYOUT["inkHeight"] / (cell_w / 2)
            # A blow has wider cels than a gait: an animal at full stretch is longer than it is tall.
            wide = LAYOUT["strikeCellWidth"] * SCALE
            hands = wide / 2 + (reach(grip, forward) - cell_w / 2) * per_height
            cels, keys, held = bake(source, strike["keys"], strike["order"], *older_poses(key, view), "hind" if kind in ANIMALS else "feet",
                                    cols=4, reach_to=(strike["order"].index(strike["contact"]), forward, hands), width=wide)
            Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"{kind}_strike_{view}.png")
            rows += [keys, cels[:len(cels) // 2], cels[len(cels) // 2:]]
            report(f"{kind} {view} blow", cels, keys, held)
        if sheet_dir and rows:
            contact_sheet(rows, sheet_dir / f"{kind}_strike.png")

    if not args or "cub" in args:
        # The cub of the sixth night, seen from the side: sized and coloured after its three committed cels,
        # and laid straight into the sheet the game reads (see CUB_RUN in src/render/moon-pack.ts).
        pack = np.asarray(Image.open(SPRITES / "epic_pack_art.webp").convert("RGBA")).astype(np.float32)
        older = []
        for i in range(3):
            cel = pack[534:756, i * 384:(i + 1) * 384]
            filled = np.argwhere(cel[..., 3] > SOLID)
            (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
            older.append(cel[top:bottom, left:right])
        cels, keys, held = bake(RAW / "gait_epic_cub.png", CUB["keys"], CUB["order"], older, CUB["scale"], "mass", frames=CUB["frames"])
        # The magenta left in the fur (a violet rim on the tail) comes out as in the adults' bake, tools/pack-run.py.
        import importlib.util
        spec = importlib.util.spec_from_file_location("pack_run", ROOT / "tools/pack-run.py")
        pack_run = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(pack_run)
        cels, _ = pack_run.despill(cels, older)
        strip = Image.fromarray(np.concatenate(cels, axis=1), "RGBA")
        strip.save(OUT / "cub_side.png")
        columns = CUB["frames"] // 2
        sheet = Image.new("RGBA", (columns * W // SCALE, 2 * H // SCALE))
        for i in range(CUB["frames"]):
            cel = strip.crop((i * W, 0, (i + 1) * W, H)).resize((W // SCALE, H // SCALE), Image.LANCZOS)
            sheet.paste(cel, (i % columns * W // SCALE, i // columns * H // SCALE))
        sheet.save(SPRITES / "epic_cub_run.webp", quality=88, method=5)
        # The art processor keeps the entries it finds in the manifest: this one is written here, in its format.
        listing = SPRITES.parent / "manifest.json"
        manifest = json.loads(listing.read_text())
        manifest["epic_cub_run"] = {"file": "sprites/epic_cub_run.webp", "w": sheet.width, "h": sheet.height}
        listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
        report("cub", cels, keys, held)
        if sheet_dir:
            contact_sheet([keys, cels[:len(cels) // 2], cels[len(cels) // 2:]], sheet_dir / "cub.png")


if __name__ == "__main__":
    main()
