"""Bake the run and the prowl of the adult wolves of the sixth night into the sheets the game reads.

    python tools/pack-run.py --ref                     # art/raw/epic_wolf_ref.png, the reference attached to the key sheets
    python tools/pack-run.py [run|walk|settle ...] [--sheet DIR]  # public/assets/sprites/epic_wolf_{run,walk,settle}.webp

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

Two corrections follow the bake. What is left of the magenta ground in the fur (the tail tip went
purple) is taken out: the pull of each pixel toward magenta, in Lab, is held to what the older
paintings have. And each cycle is timed on its planted paws: a painted figure does not put its paw
where an even spacing would (the run's drive pose has it far behind), so each cel is given the share of
the stride its planted paw says it covers, and where one cel would have to stand for too long an
in-between is drawn by optical flow (kept only if it holds together). The body keeps its smooth path,
the cels keep their trunk on one line, and a planted paw changes place only within a cel. The run's
long stances also take four painted drawings of their own (art/raw/gait_epic_wolf_stance.png). The times
and the stride go to src/render/wolf-cycles.json, which src/render/moon-pack.ts reads.

`settle` bakes the stops: for each older pose, the two middle drawings of its row of
art/raw/gait_epic_wolf_settle.png, which goes from the prowl's contact cel to that pose, each sized and
placed between the walk cel and the older painting so the feet go from one to the other
(public/assets/sprites/epic_wolf_settle.webp, read by WOLF_SETTLE).
"""
import importlib.util
import json
import sys
from pathlib import Path

import cv2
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
            "target": "epic_wolf_run", "strip": "wolf_side",
            # Two more drawings of each stance, between the mid-stance and the drive (rows of art/raw/gait_epic_wolf_stance.png),
            # each laid after the cel it follows.
            "stance": {"sheet": gait.RAW / "gait_epic_wolf_stance.png", "after": [1, 9]},
            # The planted paw held on the ground by shearing the legs under an even pace (see shear_stances).
            "shear": True},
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
# Where the crouched painting has its trunk, in the units the game draws it in (printed by the bake): every cel's centre.
CENTRE = -5.4


def older_adults():
    pack = np.asarray(Image.open(PACK).convert("RGBA")).astype(np.float32)
    figures = []
    for i in range(3):
        cel = pack[:ADULT_CELL[1], i * ADULT_CELL[0]:(i + 1) * ADULT_CELL[0]]
        filled = np.argwhere(cel[..., 3] > gait.SOLID)
        (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
        figures.append(cel[top:bottom, left:right])
    return figures


THROWN_REF = ROOT / "art/raw/thrown_ref_shambler.png"


def write_reference():
    """The three adults on a plain white ground, side by side, as the cub's reference was made."""
    pack = Image.open(PACK).convert("RGBA").crop((0, 0, 3 * ADULT_CELL[0], ADULT_CELL[1]))
    ground = Image.new("RGB", pack.size, (255, 255, 255))
    ground.paste(pack, (0, 0), pack)
    ground.save(REF)
    print(f"✓ {REF.relative_to(ROOT)} {ground.width}x{ground.height}")
    # The stragglers of the full-moon night walk on the shambler's gait sheet, graded in the game; its held cel
    # (the one patrolCel stands them on) on magenta is the identity reference of their throw.
    layout = json.loads((ROOT / "src/render/mob-gaits.json").read_text())
    w, h, held = layout["cellWidth"], layout["cellHeight"], 5
    gait_sheet = Image.open(gait.SPRITES / "mob_gait_shambler.webp").convert("RGBA")
    cel = gait_sheet.crop((held % layout["columns"] * w, held // layout["columns"] * h, (held % layout["columns"] + 1) * w, (held // layout["columns"] + 1) * h))
    cel = cel.resize((w * 3, h * 3), Image.LANCZOS)
    magenta = Image.new("RGB", (cel.width + 240, cel.height + 120), (255, 0, 255))
    magenta.paste(cel, (120, 60), cel)
    magenta.save(THROWN_REF)
    print(f"✓ {THROWN_REF.relative_to(ROOT)} {magenta.width}x{magenta.height}")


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


# Magenta in Lab (a* +98, b* -60): the direction the keyed ground pulls a pixel's colour in.
SPILL = np.array([0.853, -0.522], np.float32)


def spill(rgba):
    lab = cv2.cvtColor(np.ascontiguousarray(rgba[..., :3]), cv2.COLOR_RGB2Lab).astype(np.float32)
    return (lab[..., 1:] - 128) @ SPILL, lab


def despill(cels, older):
    """Hold each pixel's pull toward magenta to the 99th percentile of the older paintings': the excess is the keyed
    ground still in the paint, taken out along that one direction so lightness and every other hue stay. In the
    cool greys of the fur the ground leaves a violet cast below that line (the tail tips): there the red of a*
    is held to what the older paintings' cool greys have (95th percentile), fading in as b* turns blue, and the blue
    of b* in reddish greys to what theirs have (5th percentile)."""
    pixels = [spill(f.astype(np.uint8)) + (f[..., 3] > 127,) for f in older]
    cap = max(float(np.percentile(pull[solid], 99)) for pull, _, solid in pixels)
    cool = np.concatenate([lab[..., 1][solid & (lab[..., 2] < 128)] - 128 for _, lab, solid in pixels])
    red = float(np.percentile(cool, 95))
    warm = np.concatenate([lab[..., 2][solid & (lab[..., 1] > 130)] - 128 for _, lab, solid in pixels])
    floor = float(np.percentile(warm, 5))
    out = []
    for cel in cels:
        pull, lab = spill(cel)
        lab[..., 1:] -= np.maximum(pull - cap, 0)[..., None] * SPILL
        blue = np.clip((128 - lab[..., 2]) / 3, 0, 1)
        lab[..., 1] -= blue * np.maximum(lab[..., 1] - 128 - red, 0)
        # And the other way round: where the fur leans red, it is no bluer than the older paintings' reddish greys.
        reddish = np.clip((lab[..., 1] - 128) / 4, 0, 1)
        lab[..., 2] += reddish * np.maximum(128 + floor - lab[..., 2], 0)
        rgb = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_Lab2RGB)
        out.append(np.dstack([rgb, cel[..., 3]]))
    return out, cap


def purple(cels):
    """Share of the painted pixels with a violet cast: red in a* while blue in b*."""
    labs = [spill(c)[1][c[..., 3] > 127] for c in cels]
    return float(np.mean(np.concatenate([(l[:, 1] > 133) & (l[:, 2] < 126) for l in labs])))


def planted_pairs(name, cels, pace):
    """(cel, toes there, toes in the next cel) for each paw that stays down from one cel to the next. A run's
    stances are the cels from the one reaching furthest forward to the last on the ground; a walk always has a
    paw down, and a paw is the same one if it lies where the pace would have carried it back."""
    spans = [contacts(c.astype(np.float32)) for c in cels]
    count, pairs = len(cels), []
    if name == "run":
        toes = [max(hi for _, hi in sp) if sp else None for sp in spans]
        start = next(i for i in range(count) if toes[i] is None)
        run = []
        for k in range(1, count + 1):
            i = (start + k) % count
            if toes[i] is not None:
                run.append(i)
                continue
            if len(run) >= 3:
                first = max(range(len(run)), key=lambda j: toes[run[j]])
                pairs += [(a, toes[a], toes[b]) for a, b in zip(run[first:], run[first + 1:])]
            run = []
        return pairs
    for k in range(count):
        for lo, hi in spans[k]:
            lo, hi = lo - pace, hi - pace
            best = max(spans[(k + 1) % count], key=lambda sp: min(hi, sp[1]) - max(lo, sp[0]), default=None)
            if best and min(hi, best[1]) - max(lo, best[0]) > 0.3 * min(hi - lo, best[1] - best[0]):
                pairs.append((k, hi + pace, best[1]))
    return pairs


# No cel is shown for less than this share of an even cel, nor, if an in-between can be drawn, for more than LONGEST.
SHORTEST, LONGEST = 0.3, 1.35


def premultiplied(cel):
    out = cel.astype(np.float32)
    out[..., :3] *= out[..., 3:] / 255
    return out


def timeline(name, cels, pace):
    """How long each cel is shown, in even cels: from one cel to the next, the way its planted paws went back over
    the pace (the mean of the two while both are down); cels with no paw down share what the stances leave."""
    count, steps = len(cels), {}
    for k, toe, toe_next in planted_pairs(name, cels, pace):
        steps.setdefault(k, []).append((toe - toe_next) / pace)
    spans = [max(SHORTEST, float(np.mean(steps[k]))) if k in steps else None for k in range(count)]
    free = [k for k in range(count) if spans[k] is None]
    if free:
        rest = max(SHORTEST * len(free), count - sum(v for v in spans if v is not None))
        for k in free:
            spans[k] = rest / len(free)
    return spans


def fill(cels, spans):
    """Cels and their times, with in-betweens where one cel would stand longer than LONGEST."""
    out, times, drawn = [], [], []
    for k, (cel, span) in enumerate(zip(cels, spans)):
        parts = max(1, int(np.ceil(span / LONGEST)))
        out.append(cel)
        if parts == 1:
            times.append(span)
            continue
        a, b = premultiplied(cel), premultiplied(cels[(k + 1) % len(cels)])
        ab, ba = gait.flow(a, b), gait.flow(b, a)
        # A flow that tears at the half way often holds nearer each painted end: try one and two more even splits,
        # then the quarters on either side of the middle, each in-between shown for its share of the span.
        made, splits = [], [[j / n for j in range(1, n)] for n in (parts, parts + 1, parts + 2)] + [[0.25, 0.75]]
        for split in splits:
            made = []
            for t in split:
                middle, whole, _ = gait.inbetween(a, b, ab, ba, t)
                if not whole:
                    made = []
                    break
                made.append(gait.unpremultiply(gait.ground(middle)))
            if made:
                break
        if made:
            out += made
            times += [span * (t1 - t0) for t0, t1 in zip([0, *split], [*split, 1])]
            drawn.append(f"{len(made)} after cel {k}")
        else:
            times.append(span)
            drawn.append(f"none after cel {k} (it stands {span:.1f} cels)")
    return out, times, drawn


def shear_legs(cel, amount):
    """The rows under the hips shifted back by up to `amount` bake pixels at the ground line, in proportion to
    their depth, with premultiplied sampling: the trunk, the arms and the head stay as painted."""
    if abs(amount) < 0.05:
        return cel
    rows = np.flatnonzero((cel[..., 3] > gait.SOLID).any(1))
    hips = int(rows[0] + 0.55 * (gait.GROUND - rows[0]))
    out = cel.astype(np.float32).copy()
    pm = premultiplied(cel)
    xs = np.arange(cel.shape[1], dtype=np.float32)
    for y in range(hips, cel.shape[0]):
        offset = amount * min(1.0, (y - hips) / max(1, gait.GROUND - hips))
        src = xs + offset
        row = np.stack([np.interp(src, xs, pm[y, :, c], left=0, right=0) for c in range(4)], -1)
        alpha = row[:, 3:4]
        out[y, :, :3] = np.where(alpha > 0, row[:, :3] * 255 / np.maximum(alpha, 1e-3), 0)
        out[y, :, 3] = alpha[:, 0]
    return np.clip(out, 0, 255).astype(np.uint8)


def shear_stances(name, cels, pace):
    """Each planted paw swept back under the body by exactly `pace` from one cel to the next (the crossing herd's
    way, tools/crossing-herd.mjs): the shear at the ground line grows along each stance by what the painting lacks
    of the pace, centred on the stance; a cel in the air beside one takes half. Measured again on the sheared cels
    until every step is within a pixel."""
    count, correction, shear = len(cels), {}, [0.0] * len(cels)
    pairs = {k: toe - toe_next for k, toe, toe_next in planted_pairs(name, cels, pace)}
    runs, run = [], []
    for k in range(count):
        if k in pairs:
            run.append(k)
        elif run:
            runs.append(run); run = []
    if run:
        runs.append(run)
    swept = cels
    for _ in range(4):
        shear = [0.0] * count
        stance = set()
        for run in runs:
            at, path = 0.0, [0.0]
            for k in run:
                at += pace - pairs[k] + correction.get(k, 0.0)
                path.append(at)
            centre = float(np.mean(path))
            for i, k in enumerate(run + [(run[-1] + 1) % count]):
                shear[k] = path[i] - centre
                stance.add(k)
        for k in range(count):
            if k not in stance:
                before, after = (k - 1) % count, (k + 1) % count
                shear[k] = ((shear[before] if before in stance else 0) + (shear[after] if after in stance else 0)) / 2
        swept = [shear_legs(c, a) for c, a in zip(cels, shear)]
        measured = {k: toe - toe_next for k, toe, toe_next in planted_pairs(name, swept, pace)}
        off = [k for k in pairs if k in measured and abs(measured[k] - pace) >= 1]
        if not off:
            break
        for k in off:
            correction[k] = correction.get(k, 0.0) + pace - measured[k]
    final = {k: toe - toe_next for k, toe, toe_next in planted_pairs(name, swept, pace)}
    steps = ", ".join(f"{final[k]:.0f}" if k in final else "-" for k in pairs)
    print(f"  legs sheared at the ground line by [{', '.join(f'{a:.0f}' for a in shear)}] bake px; steps now [{steps}] against {pace:.0f}")
    return swept


def lay(figures, target_area, width):
    """Figures painted on a sheet of their own, brought to the ink area of the cycle's cels, trunk on the centre line,
    lowest ink on the ground line."""
    scale = (target_area / np.mean([(f[..., 3] > gait.SOLID).sum() for f in figures])) ** 0.5
    return [gait.unpremultiply(gait.place(f, scale, gait.trunk_centre(f, False), 0, width)) for f in figures]


def with_stance(cels, stance, older, width):
    """The run's cels with the painted stance drawings laid in after the cels they follow."""
    figures, _ = gait.cut_keys(stance["sheet"], 2, 2)
    figures = gait.match_palette(figures, older)
    area = np.mean([(c[..., 3] > gait.SOLID).sum() for c in cels])
    laid = lay(figures, area, width)
    out = []
    for k, cel in enumerate(cels):
        out.append(cel)
        if k in stance["after"]:
            row = stance["after"].index(k)
            out += laid[2 * row:2 * row + 2]
    return out


def bake(name):
    cycle = CYCLES[name]
    # The bake reads the cel's height and ground line from its module at call time; its width is an argument.
    width, height = CEL_W * gait.SCALE, CEL_H * gait.SCALE
    gait.H, gait.GROUND = height, height - INSET * gait.SCALE
    older = older_adults()
    mids = cycle["mids"] if cycle["mids"] and cycle["mids"].exists() else None
    cels, keys, held = gait.bake(cycle["keys"], PHASES, list(range(8)), older, OLDER_SCALE, "trunk",
                                 airborne=cycle["airborne"], hold=bool(mids), frames=FRAMES, width=width, mids=mids)
    if cycle.get("stance") and cycle["stance"]["sheet"].exists():
        cels = with_stance(cels, cycle["stance"], older, width)
    before = purple(cels)
    cels, cap = despill(cels, older)
    keys, _ = despill([k.astype(np.uint8) for k in keys], older)
    print(f"  magenta pull held to {cap:.1f}: pixels pulled further {100 * before:.2f}% → {100 * purple(cels):.2f}% (older paintings {100 * purple([f.astype(np.uint8) for f in older]):.2f}%)")
    floats = [c.astype(np.float32) for c in cels]
    speed, seen = step_speed(floats) if name == "walk" else stance_speed(floats)
    spans = timeline(name, cels, speed)
    cels, times, drawn = fill(cels, spans)
    if cycle.get("shear"):
        # Every cel for as long as the next, the stances sheared to the even pace instead.
        times = [float(np.mean(times))] * len(cels)
        cels = shear_stances(name, cels, speed * times[0])
    print(f"  cels shown for {', '.join(f'{t:.2f}' for t in times)} even cels; in-betweens drawn: {'; '.join(drawn) or 'none needed'}")
    strip = Image.fromarray(np.concatenate(cels, axis=1), "RGBA")
    gait.OUT.mkdir(parents=True, exist_ok=True)
    strip.save(gait.OUT / f"{cycle['strip']}.png")
    count = len(cels)
    sheet = Image.new("RGBA", (COLUMNS * CEL_W, -(-count // COLUMNS) * CEL_H))
    for i in range(count):
        cel = strip.crop((i * width, 0, (i + 1) * width, height)).resize((CEL_W, CEL_H), Image.LANCZOS)
        sheet.paste(cel, (i % COLUMNS * CEL_W, i // COLUMNS * CEL_H))
    sheet.save(gait.SPRITES / f"{cycle['target']}.webp", quality=88, method=5)
    # The art processor keeps the entries it finds in the manifest: this one is written here, in its format.
    listing = gait.SPRITES.parent / "manifest.json"
    manifest = json.loads(listing.read_text())
    manifest[cycle["target"]] = {"file": f"sprites/{cycle['target']}.webp", "w": sheet.width, "h": sheet.height}
    listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))

    # Sheet pixels per cycle; the game turns them into the units it draws the older paintings in.
    stride = speed * sum(times) / gait.SCALE
    # Where each cel starts in the cycle, and the stride, for the game: written here, in their own entry.
    starts = np.r_[0, np.cumsum(times)[:-1]] / sum(times)
    listing = ROOT / "src/render/wolf-cycles.json"
    cycles = json.loads(listing.read_text()) if listing.exists() else {}
    cycles[name] = {"stride": round(stride * 0.3 / OLDER_SCALE, 1), "starts": [round(float(t), 4) for t in starts]}
    listing.write_text(json.dumps(cycles, indent=2) + "\n")
    # The crouched painting is the one the run takes over from: where its trunk stands, in the units the game draws it in.
    pack = np.asarray(Image.open(PACK).convert("RGBA")).astype(np.float32)
    crouched = pack[:ADULT_CELL[1], 2 * ADULT_CELL[0]:3 * ADULT_CELL[0]]
    trunk = -58 + gait.trunk_centre(crouched[np.flatnonzero((crouched[..., 3] > gait.SOLID).any(1))], False) * 0.3
    print(f"✓ wolf {name}: {len(keys)} painted figures, {count} cels" + (f"; leaning on a key at cel {', '.join(held)}" if held else ""))
    print(f"  on the ground per cel: {seen}")
    print(f"  planted paw moves back {speed:.1f} bake px per cel")
    print(f"  stride {stride:.0f} sheet px per cycle; sheet {sheet.width}x{sheet.height}, cel {CEL_W}x{CEL_H}, ground {CEL_H - INSET}")
    print(f"  crouched painting: trunk {trunk:.1f} units from its drawing origin; a sheet pixel is {0.3 / OLDER_SCALE:.2f} units, a cycle {stride * 0.3 / OLDER_SCALE:.0f}")
    return keys, cels


SETTLE = gait.RAW / "gait_epic_wolf_settle.png"
# The stops are taller than a cycle's cels: the first ends standing upright.
SETTLE_H = 288


def bake_settle():
    """From the prowl's first contact cel to each older pose, through the two middle drawings of its row of
    art/raw/gait_epic_wolf_settle.png. Each row is sized on its painted prowl against the walk cel, the painted end
    pose against the older painting; the middle drawings take the sizes and feet places between those two ends,
    so the paws go from where the walk put them to where the older painting has them."""
    width, height = CEL_W * gait.SCALE, SETTLE_H * gait.SCALE
    walk = np.asarray(Image.open(gait.OUT / "wolf_walk.png"))[:, :width]
    gait.H, gait.GROUND = height, height - INSET * gait.SCALE
    start = np.zeros((height, width, 4), np.uint8)
    start[height - walk.shape[0]:] = walk
    older = older_adults()
    figures, _ = gait.cut_keys(SETTLE, 4, 3)
    figures = gait.match_palette(figures, older)
    pack = np.asarray(Image.open(PACK).convert("RGBA")).astype(np.float32)
    area = lambda f: float((f[..., 3] > gait.SOLID).sum())
    # A point of an older cel, `x` source pixels from its left edge, in bake pixels of a cel drawn about the run's trunk.
    to_cel = lambda x: 2 * ((-58 + x * 0.3 - CENTRE) / (0.3 / OLDER_SCALE) + CEL_W / 2)
    rows, check = [], []
    for pose in range(3):
        row = figures[4 * pose:4 * pose + 4]
        cell = pack[:ADULT_CELL[1], pose * ADULT_CELL[0]:(pose + 1) * ADULT_CELL[0]]
        left = int(np.flatnonzero((cell[..., 3] > gait.SOLID).any(0)).min())
        # The two ends: the walk cel as drawn, the older painting at one bake pixel per source pixel.
        begin_scale = (area(start.astype(np.float32)) / area(row[0])) ** 0.5
        end_scale = (area(older[pose]) / area(row[3])) ** 0.5
        begin_feet = gait.feet_centre(start.astype(np.float32))
        end_feet = to_cel(left + gait.feet_centre(older[pose]))
        middle = []
        for j, t in ((1, 1 / 3), (2, 2 / 3)):
            scale = begin_scale + (end_scale - begin_scale) * t
            feet = begin_feet + (end_feet - begin_feet) * t
            middle.append(gait.unpremultiply(gait.place(row[j], scale, gait.feet_centre(row[j]) - (feet - width / 2) / scale, 0, width)))
        rows.append(middle)
        end = gait.unpremultiply(gait.place(older[pose], 1.0, gait.feet_centre(older[pose]) - (end_feet - width / 2), 0, width))
        check.append([start, *middle, end])
        print(f"  stop {pose}: painted prowl ×{begin_scale:.2f}, painted end ×{end_scale:.2f}; feet from {begin_feet:.0f} to {end_feet:.0f} bake px")
    cels, cap = despill([c for row in rows for c in row], older)
    sheet = Image.new("RGBA", (2 * CEL_W, 3 * SETTLE_H))
    for i, cel in enumerate(cels):
        small = Image.fromarray(cel, "RGBA").resize((CEL_W, SETTLE_H), Image.LANCZOS)
        sheet.paste(small, (i % 2 * CEL_W, i // 2 * SETTLE_H))
    sheet.save(gait.SPRITES / "epic_wolf_settle.webp", quality=88, method=5)
    listing = gait.SPRITES.parent / "manifest.json"
    manifest = json.loads(listing.read_text())
    manifest["epic_wolf_settle"] = {"file": "sprites/epic_wolf_settle.webp", "w": sheet.width, "h": sheet.height}
    listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    print(f"✓ wolf stops: 3 × 2 cels, sheet {sheet.width}x{sheet.height}, cel {CEL_W}x{SETTLE_H}, ground {SETTLE_H - INSET}")
    return check


def figures_of(path, box_list):
    """The ink of each box of a sheet, cropped to itself, as float RGBA."""
    image = np.asarray(Image.open(path).convert("RGBA")).astype(np.float32)
    out = []
    for left, top, right, bottom in box_list:
        cel = image[top:bottom, left:right]
        filled = np.argwhere(cel[..., 3] > gait.SOLID)
        (t, l), (b, r) = filled.min(0), filled.max(0) + 1
        out.append(cel[t:b, l:r])
    return out


def area(figure):
    return float((figure[..., 3] > gait.SOLID).sum())


def centroid(figure):
    ys, xs = np.nonzero(figure[..., 3] > gait.SOLID)
    return float(xs.mean()), float(ys.mean())


def write_sheet(cels, columns, key):
    """Cels side by side, `columns` to a row, into public/assets/sprites/<key>.webp and the manifest."""
    h, w = cels[0].shape[:2]
    rows = -(-len(cels) // columns)
    sheet = Image.new("RGBA", (columns * w, rows * h))
    for i, cel in enumerate(cels):
        sheet.paste(Image.fromarray(np.asarray(cel, np.uint8), "RGBA"), (i % columns * w, i // columns * h))
    sheet.save(gait.SPRITES / f"{key}.webp", quality=88, method=5)
    listing = gait.SPRITES.parent / "manifest.json"
    manifest = json.loads(listing.read_text())
    manifest[key] = {"file": f"sprites/{key}.webp", "w": sheet.width, "h": sheet.height}
    listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    print(f"✓ {key}: {len(cels)} cels, sheet {sheet.width}x{sheet.height}, cel {w}x{h}")


# The leap is laid out as the older paintings are: one source pixel of the pack sheet per pixel, its feet line where
# theirs is (491 in a 505-high cell), the cel widened by LEAP_MARGIN on each side for the stretched figures.
LEAP_MARGIN, LEAP_TOP = 128, 56
LEAP_W, LEAP_H = ADULT_CELL[0] + 2 * LEAP_MARGIN, 505 + LEAP_TOP


def bake_leap():
    """The parents' leap (art/raw/gait_epic_wolf_leap.png): its first seven drawings, sized and coloured after the
    older paintings and laid on the crouched one's trunk, then that older painting itself, which the leap ends on.
    The drawings with a paw down stand on the feet line; those in the air are laid with their middle at the height of
    the take-off and the touch-down drawings' middles, so the game's arc is the whole of the rise."""
    older = older_adults()
    figures, _ = gait.cut_keys(gait.RAW / "gait_epic_wolf_leap.png", 4, 2)
    figures = gait.match_palette(figures, older)
    gait.H, gait.GROUND = LEAP_H, 491 + LEAP_TOP
    scale = (area(older[2]) / area(figures[7])) ** 0.5
    pack = np.asarray(Image.open(PACK).convert("RGBA")).astype(np.float32)
    crouch = np.zeros((LEAP_H, LEAP_W, 4), np.float32)
    crouch[LEAP_TOP:LEAP_TOP + 505, LEAP_MARGIN:LEAP_MARGIN + ADULT_CELL[0]] = pack[:505, 2 * ADULT_CELL[0]:3 * ADULT_CELL[0]]
    trunk = LEAP_MARGIN + gait.trunk_centre(pack[:505, 2 * ADULT_CELL[0]:3 * ADULT_CELL[0]], False)
    placed = [gait.unpremultiply(gait.place(f, scale, gait.trunk_centre(f, False) - (trunk - LEAP_W / 2) / scale, 0, LEAP_W)) for f in figures[:7]]
    middle = lambda cel: centroid(cel.astype(np.float32))[1]
    level = (middle(placed[1]) + middle(placed[5])) / 2
    for k in (2, 3, 4):
        lift = middle(placed[k]) - level
        placed[k] = gait.unpremultiply(gait.place(figures[k], scale, gait.trunk_centre(figures[k], False) - (trunk - LEAP_W / 2) / scale, lift / scale, LEAP_W))
    cels, cap = despill(placed, older)
    cels.append(crouch.astype(np.uint8))
    write_sheet(cels, 4, "epic_wolf_leap")
    print(f"  painted ×{scale:.2f}; the flight drawings lifted to the take-off's middle; magenta pull held to {cap:.1f}")
    return cels


# The cub's own moves share the geometry of its run (CUB_RUN in src/render/moon-pack.ts).
CUB_CEL = (192, 152, 148)


def bake_cub():
    """The cub hiding and getting up, and its vault (art/raw/gait_epic_cub_moves.png): sized so its leaps have the
    ink of the run's cels, trunk on the centre line, lowest paw on the ground line."""
    width, height, ground = CUB_CEL
    run = figures_of(gait.SPRITES / "epic_cub_run.webp", [(i % 8 * width, i // 8 * height, (i % 8 + 1) * width, (i // 8 + 1) * height) for i in range(16)])
    older = figures_of(PACK, [(i * 384, 534, (i + 1) * 384, 756) for i in range(3)])
    figures, _ = gait.cut_keys(gait.RAW / "gait_epic_cub_moves.png", 4, 3)
    figures = gait.match_palette(figures, run)
    scale = (np.mean([area(c) for c in run]) / np.mean([area(f) for f in figures[7:]])) ** 0.5
    gait.H, gait.GROUND = height, ground
    cels = [gait.unpremultiply(gait.place(f, scale, gait.trunk_centre(f, True), 0, width)) for f in figures]
    cels, cap = despill(cels, older)
    write_sheet(cels, 4, "epic_cub_moves")
    print(f"  painted ×{scale:.3f}; magenta pull held to {cap:.1f}")
    return cels


# A straggler's throw shares the geometry of the painted falls (src/render/mob-falls.json): 224 × 144 cels, the feet
# line FALL_GROUND, at the pixel size of the gait sheet the stragglers walk on.
FALL_CEL = (224, 144)
FALL_GROUND = 140


def bake_thrown():
    """The straggler thrown on its back (art/raw/thrown_shambler.png), sized on the held cel of its walk, laid by
    its middle, the lowest ink on the feet line: the game carries it along its arc."""
    layout = json.loads((ROOT / "src/render/mob-gaits.json").read_text())
    w, h, columns = layout["cellWidth"], layout["cellHeight"], layout["columns"]
    walk = figures_of(gait.SPRITES / "mob_gait_shambler.webp", [(i % columns * w, i // columns * h, (i % columns + 1) * w, (i // columns + 1) * h) for i in range(layout["frames"])])
    figures, _ = gait.cut_keys(gait.RAW / "thrown_shambler.png", 4, 2)
    figures = gait.match_palette(figures, walk)
    scale = walk[5].shape[0] / figures[0].shape[0]
    gait.H, gait.GROUND = FALL_CEL[1], FALL_GROUND
    cels = [gait.unpremultiply(gait.place(f, scale, centroid(f)[0], 0, FALL_CEL[0])) for f in figures]
    cels, cap = despill(cels, walk)
    write_sheet(cels, 8, "epic_thrown_shambler")
    print(f"  painted ×{scale:.3f}; magenta pull held to {cap:.1f}")
    return cels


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
    for name in args or [*CYCLES, "settle", "leap", "cub", "thrown"]:
        if name in ("leap", "cub", "thrown"):
            cels = {"leap": bake_leap, "cub": bake_cub, "thrown": bake_thrown}[name]()
            if sheet_dir:
                sheet_dir.mkdir(parents=True, exist_ok=True)
                gait.contact_sheet([cels[i:i + 4] for i in range(0, len(cels), 4)], sheet_dir / f"wolf_{name}.png")
            continue
        if name == "settle":
            check = bake_settle()
            if sheet_dir:
                sheet_dir.mkdir(parents=True, exist_ok=True)
                gait.contact_sheet(check, sheet_dir / "wolf_settle.png")
            continue
        keys, cels = bake(name)
        if sheet_dir:
            sheet_dir.mkdir(parents=True, exist_ok=True)
            gait.contact_sheet([keys[:8], keys[8:], cels[:8], cels[8:]] if len(keys) > 8 else [keys, cels[:8], cels[8:]], sheet_dir / f"wolf_{name}.png")


if __name__ == "__main__":
    main()
