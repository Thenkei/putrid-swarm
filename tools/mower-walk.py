"""Bake the Mower's painted walk and charge into the cels of his gait atlas.

    python tools/mower-walk.py refs          # the guide sheets the keys are repainted over
    python tools/mower-walk.py [--sheet DIR] # the cycles

The Mower pushes his reel mower through every step, so his keys are not painted from a blank sheet: drawn that
way, the boot he stands on stays where it was beside the mower from one key to the next, travels with him and
slides. `refs` lays every other cel of his cycles as the atlas holds them on a sheet, four by two on magenta
(art/raw/gait_ref_boss_mower[_charge]_<view>.png); the painter redraws the legs over it and keeps the shoes, the
mower, the arms and the head where they are (`gait_boss_mower[_charge]_<view>` in tools/art-manifest.mjs). The
guides were first cut from his older cycles, one painting whose legs were bent along authored boot tracks, so
the boots the painter keeps are on those tracks: one boot planted from contact to toe-off, going back across the
cel at the speed the yard goes by, along the 2:1 lane the game walks him on.

The keys are then baked with the functions of tools/gait-inbetween.py: magenta keyed out, each key taken back from
its cell to the cel it was laid out from (and nudged onto the guide's mower where the painter moved it), coloured
like his older paintings, in-betweens drawn by optical flow and kept only when they hold together. Each key sits
on an even cel; the cel between two keys is drawn.

Last, the planted boots are measured on the finished cels: each sole is found near where the guide's track put
it, and its slide on screen at zoom 1 is printed per stance. The soles go to `tracks` in
src/render/mower-gait.json, which tests/infected-registration.test.ts measures on the shipped atlas.

Writes art/cels/gait/mower_<walk|charge>_<view>.png (strips of 16 cels at twice the atlas size), which
tools/mower-gait.mjs lays into public/assets/sprites/boss_mower_gait.webp (`pnpm art:process --only boss_mower_gait`).
`--sheet DIR` also saves a contact sheet per cycle (keys, then cels, planted soles ringed).
"""
import importlib.util
import json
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
OUT = ROOT / "art/cels/gait"
SPRITES = ROOT / "public/assets/sprites"
LAYOUT_PATH = ROOT / "src/render/mower-gait.json"
LAYOUT = json.loads(LAYOUT_PATH.read_text())
SCALE = gait.SCALE
FRAMES, COLUMNS = LAYOUT["cycleFrames"], LAYOUT["columns"]
KEYS = 8
CW, CH = round(LAYOUT["cellWidth"] * LAYOUT["atlasScale"]), round(LAYOUT["cellHeight"] * LAYOUT["atlasScale"])
# One pixel of the layout's cells (in which the older paintings stand) is this many pixels of a baked cel.
BAKE = LAYOUT["atlasScale"] * SCALE
W, H = CW * SCALE, CH * SCALE
# The borrowed functions read the cel geometry from their module: give them this one.
gait.W, gait.H = W, H
gait.GROUND = H - round(LAYOUT["groundPadding"] * BAKE)
# Screen pixels at zoom 1 per pixel of a baked cel.
SCREEN = LAYOUT["renderHeight"] / (LAYOUT["standingHeight"] * BAKE)

# A guide sheet: 1536x1024, four cells of 384x512 across and two down, each holding an atlas cel this much larger,
# centred across its cell and standing GUIDE_FOOT above its foot.
GUIDE_SCALE, GUIDE_CELL, GUIDE_FOOT = 1.75, (384, 512), 40
GUIDE_SIZE = (round(CW * GUIDE_SCALE), round(CH * GUIDE_SCALE))

# Where his boots stand, as the older cycles authored them (and so the guides, and the painter who kept their
# shoes): the sole of each leg at rest, in the layout's cell pixels, the share of the cycle it is planted, and the
# way it goes back across the cel, a 2:1 lane on screen (he faces the lower left in front, the upper right behind).
TRACKS = {
    "front": {"homes": [(200, 239), (173, 254)], "back": (1, -0.5)},
    "back": {"homes": [(149.5, 245), (100.5, 264)], "back": (-1, 0.5)},
}
SUPPORT = {"walk": 0.56, "charge": 0.47}
STRIDE = {"walk": "walkStride", "charge": "chargeStride"}


def stance(view, gaitname, leg, frame):
    """Where a leg's sole is planted at a cel, in baked pixels, or None while it swings."""
    phase = (frame / FRAMES + leg * 0.5) % 1
    support = SUPPORT[gaitname]
    if phase > support:
        return None
    # The planted sole goes back at world speed: the stride, in grid cells, is 32 screen pixels each across.
    distance = LAYOUT[STRIDE[gaitname]] * 32 * LAYOUT["standingHeight"] / LAYOUT["renderHeight"]
    offset = (phase - 0.5 * support) * distance
    (x, y), (bx, by) = TRACKS[view]["homes"][leg], TRACKS[view]["back"]
    return np.array([(x + bx * offset) * BAKE, (y + by * offset) * BAKE])


def guides():
    """The sheets the keys are repainted over: every other cel of each cycle of the atlas as it stands, four by two
    on magenta, each in the same place in its cell, so that the painter keeps the mower still and the planted shoe
    where the cycle has it."""
    atlas = Image.open(SPRITES / "boss_mower_gait.webp").convert("RGBA")
    for bank, gaitname in enumerate(("walk", "charge")):
        for v, view in enumerate(("front", "back")):
            sheet = Image.new("RGBA", (1536, 1024), (255, 0, 255, 255))
            for k in range(KEYS):
                index = (2 * bank + v) * FRAMES + 2 * k
                cel = atlas.crop((index % COLUMNS * CW, index // COLUMNS * CH, (index % COLUMNS + 1) * CW, (index // COLUMNS + 1) * CH))
                sheet.alpha_composite(cel.resize(GUIDE_SIZE, Image.LANCZOS), guide_origin(k))
            name = f"gait_ref_{sheet_name(gaitname, view)}.png"
            sheet.convert("RGB").save(RAW / name)
            print(f"✓ art/raw/{name}")


def guide_origin(k):
    return (k % 4 * GUIDE_CELL[0] + (GUIDE_CELL[0] - GUIDE_SIZE[0]) // 2, k // 4 * GUIDE_CELL[1] + GUIDE_CELL[1] - GUIDE_SIZE[1] - GUIDE_FOOT)


def sheet_name(gaitname, view):
    return f"boss_mower{'_charge' if gaitname == 'charge' else ''}_{view}"


def older_mower(view):
    """The older standing painting's mower as a mask on a baked cel, where the layout stands that painting."""
    figure = np.asarray(Image.open(SPRITES / f"boss_mower_{view}_a.webp").convert("RGBA"))
    polygons = MOWER[view]
    if figure.shape[1] != polygons["width"] or figure.shape[0] != LAYOUT["standingHeight"]:
        raise ValueError(f"boss_mower_{view}_a changed size: update the mower outline in MOWER")
    left = (LAYOUT["cellWidth"] - polygons["width"]) / 2 * BAKE
    top = (LAYOUT["cellHeight"] - LAYOUT["standingHeight"] - LAYOUT["groundPadding"]) * BAKE
    mask = np.zeros((H, W), np.uint8)
    for polygon in polygons["outline"]:
        points = np.array([[left + x * BAKE, top + y * BAKE] for x, y in polygon])
        cv2.fillPoly(mask, [np.round(points * 8).astype(np.int32)], 1, shift=3)
    return mask > 0


# The mower of the older standing paintings (boss_mower_<view>_a), in their own pixels: what the keys are held on.
MOWER = {
    "front": {"width": 280, "outline": [
        [[0, 251], [0, 185], [26, 181], [73, 103], [76, 86], [101, 86], [105, 90], [131, 90],
         [135, 84], [148, 82], [161, 88], [165, 102], [155, 109], [138, 109], [128, 101],
         [103, 101], [91, 109], [86, 109], [36, 196], [93, 196], [101, 189], [125, 189], [125, 251]],
    ]},
    "back": {"width": 225, "outline": [
        [[114, 99], [137, 97], [145, 91], [157, 91], [164, 99], [164, 109], [194, 154],
         [225, 149], [225, 209], [129, 209], [123, 191], [122, 173], [125, 159], [132, 152], [136, 151],
         [130, 144], [120, 128], [113, 114]],
    ]},
}


def from_guide(sheet, k):
    """Key k of a repainted sheet, taken back to the baked cel its guide was laid out from (float RGBA, straight)."""
    x, y = guide_origin(k)
    cell = sheet[k // 4 * GUIDE_CELL[1]:(k // 4 + 1) * GUIDE_CELL[1], k % 4 * GUIDE_CELL[0]:(k % 4 + 1) * GUIDE_CELL[0]].copy()
    cell[..., 3] *= gait.main_figure(cell[..., 3])
    # The cel's box on the guide reaches a little past its cell on either side: that margin is empty.
    box = np.zeros((GUIDE_SIZE[1], GUIDE_SIZE[0], 4), np.float32)
    cx, cy = x - k % 4 * GUIDE_CELL[0], y - k // 4 * GUIDE_CELL[1]
    sx0, sy0 = max(0, cx), max(0, cy)
    sx1, sy1 = min(GUIDE_CELL[0], cx + GUIDE_SIZE[0]), min(GUIDE_CELL[1], cy + GUIDE_SIZE[1])
    box[sy0 - cy:sy1 - cy, sx0 - cx:sx1 - cx] = cell[sy0:sy1, sx0:sx1]
    premultiplied = box.copy()
    premultiplied[..., :3] *= premultiplied[..., 3:] / 255
    cel = cv2.resize(premultiplied, (W, H), interpolation=cv2.INTER_CUBIC)
    return straight(np.clip(cel, 0, 255))


def straight(cel):
    alpha = cel[..., 3:]
    rgb = np.divide(cel[..., :3] * 255, alpha, out=np.zeros_like(cel[..., :3]), where=alpha > 0.5)
    return np.dstack([np.clip(rgb, 0, 255), alpha]).astype(np.float32)


def shift(cel, dx, dy):
    matrix = np.float32([[1, 0, dx], [0, 1, dy]])
    premultiplied = cel.copy()
    premultiplied[..., :3] *= premultiplied[..., 3:] / 255
    moved = cv2.warpAffine(premultiplied, matrix, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    return straight(moved)


def onto_mower(cel, guide, mower):
    """How far the painter moved the mower of a key off the guide's: the shift that lays its outline back on it."""
    region = cv2.dilate(mower.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
    a = np.where(region, cel[..., 3] / 255, 0).astype(np.float32)
    b = np.where(region, guide[..., 3] / 255, 0).astype(np.float32)
    (dx, dy), _ = cv2.phaseCorrelate(a, b)
    return -dx, -dy


def sole_near(cel, expected, reach=14 * SCALE):
    """The painted sole nearest a planted boot's track: the bottom edge of the ink closest to where it should be."""
    alpha = cel[..., 3] > 127
    edge = alpha & ~np.roll(alpha, -1, axis=0)
    x0, y0 = expected
    ys, xs = np.nonzero(edge)
    near = (np.abs(xs - x0) <= reach) & (np.abs(ys - y0) <= reach)
    if not near.any():
        return None
    xs, ys = xs[near], ys[near]
    i = int(np.argmin(np.hypot(xs - x0, ys - y0)))
    return np.array([float(xs[i]), float(ys[i])])


def bake_cycle(gaitname, view, older):
    name = sheet_name(gaitname, view)
    sheet, guide = gait.keyed(RAW / f"gait_{name}.png"), gait.keyed(RAW / f"gait_ref_{name}.png")
    mower = older_mower(view)
    keys, moved = [], []
    for k in range(KEYS):
        cel, reference = from_guide(sheet, k), from_guide(guide, k)
        dx, dy = onto_mower(cel, reference, mower)
        # A painter's slip of a pixel or two is left alone: phase correlation on two drawings is not finer than that.
        if np.hypot(dx, dy) > 1.5 * SCALE:
            cel = shift(cel, dx, dy)
        moved.append((dx / SCALE, dy / SCALE))
        keys.append(cel)
    keys = gait.match_palette(keys, older)
    premultiplied = []
    for cel in keys:
        cel = cel.copy()
        cel[..., :3] *= cel[..., 3:] / 255
        premultiplied.append(np.clip(cel, 0, 255))
    flows = [(gait.flow(premultiplied[i], premultiplied[(i + 1) % KEYS]), gait.flow(premultiplied[(i + 1) % KEYS], premultiplied[i])) for i in range(KEYS)]
    out, held = [], []
    for frame in range(FRAMES):
        i, t = divmod(frame * KEYS / FRAMES, 1)
        i = int(i)
        if t < 0.02:
            out.append(premultiplied[i])
            continue
        cel, whole, (kept, rip) = gait.inbetween(premultiplied[i], premultiplied[(i + 1) % KEYS], *flows[i], t)
        if not whole:
            held.append(f"{frame} (keys {i}→{(i + 1) % KEYS}, limbs ×{kept:.2f}, torn {rip:.3f})")
            cel = gait.nudge(premultiplied[i], premultiplied[(i + 1) % KEYS], *flows[i], t)
        out.append(cel)
    cels = [gait.unpremultiply(cel) for cel in out]
    return cels, [gait.unpremultiply(cel) for cel in premultiplied], held, moved


def measure(cels, gaitname, view):
    """Each planted boot's sole, cel by cel through its stance, and how far it slides on screen at zoom 1."""
    # Over one cel the figure travels stride / FRAMES along the lane: the screen offset of cel f is f times that.
    stride = LAYOUT[STRIDE[gaitname]] * 32 * LAYOUT["standingHeight"] / LAYOUT["renderHeight"] * BAKE
    bx, by = TRACKS[view]["back"]
    tracks, report = [], []
    for leg in range(2):
        start = next(f for f in range(FRAMES) if stance(view, gaitname, leg, f) is not None and stance(view, gaitname, leg, f - 1) is None)
        points, screen = [], []
        f = start
        while stance(view, gaitname, leg, f % FRAMES) is not None:
            sole = sole_near(cels[f % FRAMES].astype(np.float32), stance(view, gaitname, leg, f % FRAMES))
            if sole is None:
                raise ValueError(f"{gaitname} {view}: no painted sole near the track of leg {leg} at cel {f % FRAMES}")
            points.append(sole)
            # The figure moves forward, against the way the boot goes back: add that travel back to the sole.
            screen.append(sole + (f - start) * stride / FRAMES * np.array([-bx, -by]))
            f += 1
        screen = np.array(screen) * SCREEN
        slide = np.hypot(*(screen - screen.mean(0)).T).max()
        tracks.append({"from": start, "points": [[round(float(x) / SCALE, 1), round(float(y) / SCALE, 1)] for x, y in points]})
        report.append(f"leg {leg}: cels {start}–{(f - 1) % FRAMES}, slide ≤ {slide:.2f} px")
    return tracks, report


def main():
    args = sys.argv[1:]
    if args[:1] == ["refs"]:
        guides()
        return
    sheet_dir = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
    OUT.mkdir(parents=True, exist_ok=True)
    tracks = {}
    for gaitname in ("walk", "charge"):
        for view in ("front", "back"):
            older = [np.asarray(Image.open(SPRITES / f"boss_mower_{view}_{pose}.webp").convert("RGBA")).astype(np.float32) for pose in "apb"]
            cels, keys, held, moved = bake_cycle(gaitname, view, older)
            Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"mower_{gaitname}_{view}.png")
            found, report = measure(cels, gaitname, view)
            tracks.setdefault(gaitname, {})[view] = found
            print(f"✓ {gaitname} {view}: {KEYS} keys, {FRAMES} cels" + (f"; leaning on a key at cel {', '.join(held)}" if held else ""))
            print("   mower moved back onto the guide by " + ", ".join(f"({dx:+.1f},{dy:+.1f})" for dx, dy in moved) + " atlas px")
            for line in report:
                print("   " + line)
            if sheet_dir:
                sheet_dir.mkdir(parents=True, exist_ok=True)
                ringed = []
                for f, cel in enumerate(cels):
                    cel = cel.copy()
                    for track in found:
                        i = (f - track["from"]) % FRAMES
                        if i < len(track["points"]):
                            x, y = (np.array(track["points"][i]) * SCALE).round().astype(int)
                            cv2.circle(cel, (int(x), int(y)), 7, (0, 255, 0, 255), 2)
                    ringed.append(cel)
                gait.contact_sheet([keys, ringed[:FRAMES // 2], ringed[FRAMES // 2:]], sheet_dir / f"mower_{gaitname}_{view}.png")
    layout = json.loads(LAYOUT_PATH.read_text())
    layout["tracks"] = tracks
    LAYOUT_PATH.write_text(json.dumps(layout, indent=2) + "\n")
    print(f"✓ {LAYOUT_PATH.relative_to(ROOT)}: boot tracks")


if __name__ == "__main__":
    main()
