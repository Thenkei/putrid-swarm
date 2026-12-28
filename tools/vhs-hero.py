"""Bake the painted moves of the hero of the NUIT IV tape (art/raw/vhs_hero_*.png) into epic_vhs_hero_moves.

    python tools/vhs-hero.py refs            # the guide sheets the painter fills (art/raw/vhs_hero_ref_*.png)
    python tools/vhs-hero.py [--sheet DIR]   # bake

The tape's hero stands in three lanes, each painted in its own atlas (epic_vhs_hero, _center, _left: left, centre and
right lane, two-armed on the top row, one-armed below). Their first cel, standing ready, is the picture every move
here starts and ends on, untouched.

- A lane change is one move painted between the standing cels of two neighbouring lanes: a quick side step with the
  turn of the gun from one lane's aim to the other's. A guide sheet holds the first lane's standing cel in its first
  cell and the next lane's in its last, at 4/3 of the atlas scale (one sheet pixel per pixel the cell is painted at),
  and the painter fills the six cells between them (`vhs_hero_step_<pair>[_one_arm]`). Stepping the other way plays
  the same move backwards: a side step reversed is the side step the other way, leading with the other boot.
- Each lane has a burst painted from its standing cel with the boots kept where they stand (`vhs_hero_fire_<lane>`,
  two-armed on the top row, one-armed below): the gun raised and braced, the shot with its recoil, the recovery.

The painted sheet gives back its two standing cels, a little moved or resized: what brings them onto the older cels
(scale and offset, by matching their silhouettes) is applied to the painted cells too, so each lands on the cel
grid where the standing cels are. The cels are coloured after the older ones. The muzzle and the ejection port of
each cel are found from the older standing cel's by following the gun: its dark steel is matched, turned and moved,
around the older muzzle (`mounts` in src/render/vhs-hero.json, fractions of the cel like FACINGS in the scene).

Writes public/assets/sprites/epic_vhs_hero_moves.webp (and its manifest entry), src/render/vhs-hero.json and, with
--sheet, contact sheets of the bake.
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
LISTING = ROOT / "public/assets/manifest.json"
LAYOUT = ROOT / "src/render/vhs-hero.json"
CELL_W, CELL_H = 288, 384
GUIDE = 4 / 3  # a guide cell is 384x512: four columns and two rows of a 1536x1024 sheet
LANES = ["epic_vhs_hero", "epic_vhs_hero_center", "epic_vhs_hero_left"]
LANE_NAMES = ["left", "centre", "right"]
ARMS = ["", "_one_arm"]
MAGENTA = (255, 0, 255)


def older(lane, arm, pose=0):
    """An older cel of a lane, RGBA uint8, CELL_W x CELL_H."""
    art = Image.open(SPRITES / f"{LANES[lane]}.webp").convert("RGBA")
    row = ARMS.index(arm)
    return art.crop((pose * CELL_W, row * CELL_H, (pose + 1) * CELL_W, (row + 1) * CELL_H))


def guide_sheet(cells):
    """A 4x2 sheet on magenta with the given older cels (index → RGBA cel) enlarged into their cells."""
    sheet = Image.new("RGBA", (1536, 1024), MAGENTA + (255,))
    for index, cel in cells.items():
        big = cel.resize((round(CELL_W * GUIDE), round(CELL_H * GUIDE)), Image.LANCZOS)
        sheet.alpha_composite(big, (index % 4 * 384, index // 4 * 512))
    return sheet.convert("RGB")


def refs():
    for pair, (a, b) in {"lc": (0, 1), "cr": (1, 2)}.items():
        for arm in ARMS:
            path = RAW / f"vhs_hero_ref_step_{pair}{arm}.png"
            guide_sheet({0: older(a, arm), 7: older(b, arm)}).save(path)
            print(f"✓ {path.relative_to(ROOT)}")
    for lane, name in enumerate(LANE_NAMES):
        path = RAW / f"vhs_hero_ref_fire_{name}.png"
        guide_sheet({0: older(lane, ""), 4: older(lane, "_one_arm")}).save(path)
        print(f"✓ {path.relative_to(ROOT)}")


# The muzzle (where the flash starts) and the ejection port of each older standing cel, as fractions of the cel,
# and the direction the gun points on screen: FACINGS in src/scenes/vhs-arcade.ts, pose 0.
OLDER_MOUNTS = [(.916, .340, .763, .398, -.331), (.672, .074, .664, .189, -1.51), (.076, .087, .298, .193, -2.58)]
# The flash starts a little inside the painted tip of the barrel, as on the older cels.
MUZZLE_INSET = 4.5
HEAD_X = 0.0
# Which way the gun points in each painted frame (2 to 7) of a lane change, looked up on the sheets: the search for its
# tip starts from it. The painted turn does not keep an even pace (from the left lane the gun comes upright at once).
UP, RIGHT, LEFT = -1.51, -.331, -2.58
GUN_AIMS = {
    "lc": [RIGHT, -.5, UP, UP, UP, UP],
    "lc_one_arm": [RIGHT, -.6, UP, UP, UP, UP],
    "cr": [UP, -1.75, -2.2, -2.4, LEFT, LEFT],
    "cr_one_arm": [UP, -1.6, -2.2, -2.4, LEFT, LEFT],
}
# Painted sheets that came back wrong in a few frames and were retouched: the retouch is read in their place.
FIXES = {"vhs_hero_step_cr": "vhs_hero_step_cr_fix", "vhs_hero_step_cr_one_arm": "vhs_hero_step_cr_one_arm_fix",
         "vhs_hero_fire_right": "vhs_hero_fire_right_fix"}


def painted(name):
    fixed = RAW / f"{FIXES.get(name, '')}.png"
    return fixed if name in FIXES and fixed.exists() else RAW / f"{name}.png"


def as_float(cel):
    return np.asarray(cel.convert("RGBA")).astype(np.float32)


def keys(path):
    """The eight figures of a 4x2 sheet, each cut to its figure, with the corner of its crop inside its cell."""
    sheet = gait.keyed(path)
    height, width = sheet.shape[:2]
    cw, ch = width / 4, height / 2
    out = []
    for r in range(2):
        for c in range(4):
            x0, y0 = round(c * cw), round(r * ch)
            cell = sheet[y0:round((r + 1) * ch), x0:round((c + 1) * cw)].copy()
            cell[..., 3] *= gait.main_figure(cell[..., 3])
            filled = np.argwhere(cell[..., 3] > gait.SOLID)
            (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
            out.append({"figure": cell[top:bottom, left:right], "x": float(left), "y": float(top)})
    return out


def ink_box(alpha):
    rows, cols = np.flatnonzero((alpha > gait.SOLID).any(1)), np.flatnonzero((alpha > gait.SOLID).any(0))
    return rows.min(), rows.max() + 1, cols.min(), cols.max() + 1


def put(figure, scale, x, y):
    """The figure on an empty cel, scaled, its crop's corner at (x, y): premultiplied float RGBA, and what it lost at the edges."""
    pre = figure.copy()
    pre[..., :3] *= pre[..., 3:] / 255
    matrix = np.float32([[scale, 0, x], [0, scale, y]])
    cel = cv2.warpAffine(pre, matrix, (CELL_W, CELL_H), flags=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC, borderValue=0)
    big = cv2.warpAffine(pre[..., 3], np.float32([[scale, 0, x + CELL_W], [0, scale, y + CELL_H]]), (3 * CELL_W, 3 * CELL_H), borderValue=0)
    lost = float(big.sum() - big[CELL_H:2 * CELL_H, CELL_W:2 * CELL_W].sum()) / max(1.0, float(big.sum()))
    return np.clip(cel, 0, 255), lost


def calibrate(key, cel):
    """Scale and offset that lay a painted copy of an older cel back onto it: the scale from their heights, the offset
    by the best overlap of their silhouettes."""
    target = cel[..., 3] / 255
    t0, t1, _, _ = ink_box(cel[..., 3])
    f0, f1, _, _ = ink_box(key["figure"][..., 3])
    scale = (t1 - t0) / (f1 - f0)
    placed, _ = put(key["figure"], scale, 0, 0)
    a0, a1, b0, b1 = ink_box(placed[..., 3])
    c0, c1, d0, d1 = ink_box(cel[..., 3])
    dx0, dy0 = (d0 + d1 - b0 - b1) / 2, c1 - a1
    best = (-1.0, dx0, dy0)
    for dx in np.arange(dx0 - 10, dx0 + 10.5, 1):
        for dy in np.arange(dy0 - 6, dy0 + 6.5, 1):
            moved, _ = put(key["figure"], scale, dx, dy)
            score = float(np.minimum(moved[..., 3] / 255, target).sum() / np.maximum(moved[..., 3] / 255, target).sum())
            if score > best[0]:
                best = (score, dx, dy)
    score, dx, dy = best
    # Atlas = sheet-in-cell × scale + offset.
    return scale, dx - key["x"] * scale, dy - key["y"] * scale, score


def boots(cel):
    """Centre column and bottom row of the paint in the lowest tenth of a cel: where its boots stand."""
    alpha = cel[..., 3] > 127
    rows = np.flatnonzero(alpha.any(1))
    low = alpha[rows.max() - round(0.1 * (rows.max() - rows.min())):]
    return float(np.flatnonzero(low.any(0)).mean()), int(rows.max())


def muzzle(cel, angle, near=None, radius=None, avoid_head=False):
    """The tip of the gun: the paint farthest along the direction it points, back by MUZZLE_INSET, and the direction of
    the barrel there. `near` and `radius` keep the search around where the gun should be."""
    alpha = cel[..., 3] > 127
    ys, xs = np.nonzero(alpha)
    if near is not None:
        keep = (xs - near[0]) ** 2 + (ys - near[1]) ** 2 < radius ** 2
        xs, ys = xs[keep], ys[keep]
    if avoid_head:
        # Pointing straight ahead the gun stands beside his head, as high: keep to the gun's side of it (the head
        # of the older centre cel, where every cel near that aim has it).
        keep = xs > HEAD_X + 18
        xs, ys = xs[keep], ys[keep]
    for _ in range(3):
        d = np.array([math.cos(angle), math.sin(angle)])
        reach = xs * d[0] + ys * d[1]
        tip = reach >= reach.max() - 3
        tx, ty = float(xs[tip].mean()), float(ys[tip].mean())
        around = (xs - tx) ** 2 + (ys - ty) ** 2 < 28 ** 2
        px, py = xs[around] - xs[around].mean(), ys[around] - ys[around].mean()
        values, vectors = np.linalg.eigh(np.array([[px @ px, px @ py], [px @ py, py @ py]]))
        axis = vectors[:, 1]
        if axis @ np.array([tx - xs[around].mean(), ty - ys[around].mean()]) < 0:
            axis = -axis
        # Only follow the barrel where it is clearly a barrel; a blob keeps the guess.
        if values[1] > 4 * max(values[0], 1e-3):
            angle = math.atan2(axis[1], axis[0])
    d = np.array([math.cos(angle), math.sin(angle)])
    return tx - MUZZLE_INSET * d[0], ty - MUZZLE_INSET * d[1], angle


def port(mx, my, angle, lane):
    """The ejection port: where it sits from the muzzle on that lane's older cel, turned with the gun."""
    ox, oy, qx, qy, a = OLDER_MOUNTS[lane]
    vx, vy = (qx - ox) * CELL_W, (qy - oy) * CELL_H
    turn = angle - a
    return mx + vx * math.cos(turn) - vy * math.sin(turn), my + vx * math.sin(turn) + vy * math.cos(turn)


def mount(mx, my, angle, lane):
    px, py = port(mx, my, angle, lane)
    return [round(mx / CELL_W, 3), round(my / CELL_H, 3), round(px / CELL_W, 3), round(py / CELL_H, 3), round(angle, 3)]


def older_mount(lane):
    ox, oy, qx, qy, a = OLDER_MOUNTS[lane]
    return [ox, oy, qx, qy, a]


def bake_sheet(name, references, register_boots):
    """The painted cels of a sheet on the atlas grid. `references` maps a key index to (older cel, lane) for the keys
    that are copies of older cels; each row is laid down by its own reference. With `register_boots` the boots of
    every key are brought onto those of its row's reference: a burst is fired standing where he stood."""
    found = keys(painted(name))
    rows = {}
    for index, (cel, lane) in references.items():
        cel = as_float(cel)
        scale, ox, oy, score = calibrate(found[index], cel)
        rows[index // 4] = (scale, ox, oy, cel)
        print(f"  {name} key {index + 1}: ×{scale:.3f}, overlap {score:.2f} with the older cel")
    figures = gait.match_palette([key["figure"] for key in found], [as_float(c) for c, _ in references.values()])
    cels = []
    for index, (key, figure) in enumerate(zip(found, figures)):
        scale, ox, oy, reference = rows[index // 4]
        x, y = key["x"] * scale + ox, key["y"] * scale + oy
        if register_boots:
            placed, _ = put(figure, scale, x, y)
            (bx, by), (rx, ry) = boots(placed), boots(reference)
            x, y = x + rx - bx, y + ry - by
        cel, lost = put(figure, scale, x, y)
        if lost > .002:
            print(f"  ! {name} key {index + 1} loses {lost:.1%} of its paint at the edge of the cel")
        cels.append(gait.unpremultiply(cel))
    return cels


def spacing(cels):
    """Where along the way from one lane to the next each cel of a step is shown, 0 to 1: in proportion to how much
    the picture changes from the cel before, so that leaving a lane either way shows a change at once (the painted
    step settles slowly into the next lane, and played backwards would otherwise stand still for its first frames)."""
    change = []
    for a, b in zip(cels, cels[1:]):
        # The silhouettes only (two paintings of one pose never match stroke for stroke), the second laid where it
        # best covers the first: the pose changing, not the cel moving.
        fa, fb = a[..., 3].astype(np.float32), b[..., 3].astype(np.float32)
        change.append(min(float(np.abs(fa - np.roll(fb, (dy, dx), (0, 1))).mean())
                          for dx in range(-10, 11, 2) for dy in range(-6, 7, 2)))
    change = np.array(change)
    change = change + 0.1 * change.mean()
    at = np.concatenate([[0], np.cumsum(change)]) / change.sum()
    return [round(float(v), 3) for v in at]


def main():
    args = sys.argv[1:]
    if args[:1] == ["refs"]:
        refs()
        return
    sheet_dir = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
    global HEAD_X
    centre = np.asarray(older(1, ""))[..., 3] > 127
    top = np.flatnonzero(centre.any(1)).min()
    HEAD_X = float(np.nonzero(centre[top:top + 30])[1].mean())
    columns = 8
    atlas_cels, mounts, arms, review = [], [], [], []

    def add(cel, at):
        atlas_cels.append(cel)
        mounts.append(at)
        return len(atlas_cels) - 1

    # A burst sheet holds both runs, one per row, each laid down by its own standing cel.
    fired = [bake_sheet(f"vhs_hero_fire_{name}", {0: (older(lane, ""), lane), 4: (older(lane, "_one_arm"), lane)}, True)
             for lane, name in enumerate(LANE_NAMES)]
    for arm in ARMS:
        standing = [np.asarray(older(lane, arm)) for lane in range(3)]
        idle = [add(standing[lane], older_mount(lane)) for lane in range(3)]
        steps, step_at = [], []
        for pair, (a, b) in {"lc": (0, 1), "cr": (1, 2)}.items():
            name = f"vhs_hero_step_{pair}{arm}"
            cels = bake_sheet(name, {0: (older(a, arm), a), 7: (older(b, arm), b)}, False)
            row = [idle[a]]
            for i in range(1, 7):
                guess = GUN_AIMS[pair + arm][i - 1]
                mx, my, aim = muzzle(cels[i], guess, avoid_head=abs(math.cos(guess)) < .2)
                row.append(add(cels[i], mount(mx, my, aim, a if i < 4 else b)))
            row.append(idle[b])
            steps.append(row)
            step_at.append(spacing([atlas_cels[i] for i in row]))
            review.append([atlas_cels[i] for i in row])
        fire = []
        for lane, lane_name in enumerate(LANE_NAMES):
            r = ARMS.index(arm)
            cels = fired[lane]
            ox, oy = OLDER_MOUNTS[lane][0] * CELL_W, OLDER_MOUNTS[lane][1] * CELL_H
            row = []
            for i in range(1, 4):
                mx, my, aim = muzzle(cels[4 * r + i], OLDER_MOUNTS[lane][4], near=(ox, oy), radius=80,
                                     avoid_head=lane == 1)
                row.append(add(cels[4 * r + i], mount(mx, my, aim, lane)))
            fire.append(row)
            review.append([atlas_cels[idle[lane]]] + [atlas_cels[i] for i in row])
        arms.append({"idle": idle, "steps": steps, "stepAt": step_at, "fire": fire})
        print(f"  steps{arm or ' two arms'}: shown at {step_at}")

    rows = math.ceil(len(atlas_cels) / columns)
    atlas = Image.new("RGBA", (columns * CELL_W, rows * CELL_H))
    for i, cel in enumerate(atlas_cels):
        atlas.paste(Image.fromarray(cel, "RGBA"), (i % columns * CELL_W, i // columns * CELL_H))
    name = "epic_vhs_hero_moves"
    atlas.save(SPRITES / f"{name}.webp", quality=90, method=5)
    listing = json.loads(LISTING.read_text())
    listing[name] = {"file": f"sprites/{name}.webp", "w": atlas.width, "h": atlas.height}
    LISTING.write_text(json.dumps(listing, indent=2, ensure_ascii=False))
    print(f"✓ {name}.webp {atlas.width}x{atlas.height}, {len(atlas_cels)} cels")
    # One line per run and per cel, so a re-bake reads as a small diff.
    head = json.dumps({"cellWidth": CELL_W, "cellHeight": CELL_H, "columns": columns}, indent=2)[:-2]
    arm_lines = ",\n".join(f"    {json.dumps(arm)}" for arm in arms)
    mount_lines = ",\n".join(f"    {json.dumps(m)}" for m in mounts)
    LAYOUT.write_text(head + f',\n  "arms": [\n{arm_lines}\n  ],\n  "mounts": [\n{mount_lines}\n  ]\n}}\n')
    print(f"✓ {LAYOUT.relative_to(ROOT)}")
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        marked = []
        for row_cels in review:
            out = []
            for cel in row_cels:
                index = next(i for i, c in enumerate(atlas_cels) if c is cel)
                image = cel.copy()
                mx, my, px, py, angle = mounts[index]
                x, y = round(mx * CELL_W), round(my * CELL_H)
                cv2.circle(image, (x, y), 5, (255, 255, 0, 255), 2)
                cv2.line(image, (x, y), (round(x + 24 * math.cos(angle)), round(y + 24 * math.sin(angle))), (255, 255, 0, 255), 2)
                cv2.circle(image, (round(px * CELL_W), round(py * CELL_H)), 4, (0, 255, 255, 255), 2)
                out.append(image)
            marked.append(out)
        gait.contact_sheet(marked, sheet_dir / "vhs_hero_moves.png")
        print(f"✓ {sheet_dir / 'vhs_hero_moves.png'}")


if __name__ == "__main__":
    main()
