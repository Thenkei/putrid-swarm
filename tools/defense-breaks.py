"""Painted passages between the damage states of the door barricade and the fences.

    python tools/defense-breaks.py guides             # art/raw/break_guide_<name>.png, what the painter fills
    python tools/defense-breaks.py [--sheet <dir>]    # bakes art/raw/break_<name>.png into public/assets/sprites/

A door and a fence are painted in a few states (resting, armed, triggered, broken). Each strip here is one movement
through some of them: the door cracking under blows, its metal sheet torn off, its collapse; a fence cracking and
falling flat. The guide lays the older paintings in their cells, registered on one another the way the game draws
them (`defenseMount` in src/render/defense-mounts.ts, read through tsx), with empty cells between them; the
`break_<name>` entries of tools/art-manifest.mjs (`edit:` on the guide) have the painter fill those cells.

The bake keys each painted sheet, takes the new cells back to the guide's place by the drift the painter gave the
kept cells, brings them to the palette of the older paintings, and lays every cel in the pixel space of the strip's
first painting with a margin around it (the planks fly out of the painting's box). The kept cells are the older
paintings themselves, warped into that space when their mount differs, so each passage starts and ends exactly on
the picture the game shows before and after it. It writes one atlas per strip (`break_<name>`) and the layout,
src/render/defense-breaks.json, which `drawDefense` reads.
"""
import importlib.util
import json
import math
import subprocess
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
LAYOUT = ROOT / "src/render/defense-breaks.json"
MAGENTA = np.array((255, 0, 255), np.float32)
SOLID = gait.SOLID

R, A, T, B = "resting", "armed", "triggered", "broken"
CRACK_FALL = [R, None, None, T, None, None, None, B]

# name: (angle, rot, poses per cell, grid cols, rows, cell w, cell h, seconds per cel)
STRIPS = {
    "door_crack": ("barricade", 0, [R, None, None, None, None, T], 3, 2, 512, 512, 0.075),
    "door_strip": ("barricade", 0, [A, None, None, None, None, T], 3, 2, 512, 512, 0.075),
    "door_fall": ("barricade", 0, [T, None, None, None, None, None, None, B], 4, 2, 384, 512, 0.085),
    "fence_front": ("fence", 0, CRACK_FALL, 4, 2, 384, 512, 0.08),
    "fence_back": ("fence", 1, CRACK_FALL, 4, 2, 384, 512, 0.08),
    "fence_flat_front": ("flat", 0, CRACK_FALL, 4, 2, 384, 512, 0.08),
    "fence_flat_back": ("flat", 1, CRACK_FALL, 4, 2, 384, 512, 0.08),
    "fence_deep_front": ("deep", 0, CRACK_FALL, 4, 2, 384, 512, 0.08),
    "fence_deep_back": ("deep", 1, CRACK_FALL, 4, 2, 384, 512, 0.08),
}
FILL = 0.84   # how much of a cell the union of the kept paintings may take
PAD = 0.14    # margin around the strip's first painting in the baked cels, as a share of its size


def sprite_key(angle, pose, rot):
    """deviceArt's choice of painting, for a fence or the door."""
    if angle == "barricade":
        return f"dev_barricade_{pose}"
    if angle == "fence":
        return f"dev_{'back_' if rot else ''}fence_{pose}"
    if rot:
        return f"dev_back_{angle}_{'resting' if angle == 'deep' and pose == A else pose}"
    return f"fence_diag_{angle}{ {B: '_broken', T: '_hurt'}.get(pose, '') }"


_mounts = {}


def mount(angle, pose, rot):
    """defenseMount from the game's own source; the door's paintings share one frame."""
    if angle == "barricade":
        return {"h": 200, "foot": [0.5, 0.905]}
    key = (angle, pose, rot)
    if key not in _mounts:
        script = (f"import {{ defenseMount }} from './src/render/defense-mounts.ts';"
                  f"console.log(JSON.stringify(defenseMount('{angle}', '{pose}', {rot})))")
        out = subprocess.run([str(ROOT / "node_modules/.bin/tsx"), "-e", script], cwd=ROOT, capture_output=True, text=True, check=True)
        _mounts[key] = json.loads(out.stdout)
    return _mounts[key]


def paint_matrix(m, w, h):
    """defensePaintMatrix, from sprite pixels to unzoomed pixels about the mount, as a 3x3 matrix."""
    width = m["h"] * w / h
    fit = m.get("fit") or {}
    shear = width * fit.get("shearY", 0)
    height = m["h"] * fit.get("scaleY", 1)
    fx, fy = m["foot"]
    return np.array([[width / w, 0, -width * fx], [shear / w, height / h, -shear * fx - height * fy], [0, 0, 1]], np.float64)


def sprite(name):
    return np.asarray(Image.open(SPRITES / f"{name}.webp").convert("RGBA")).astype(np.float32)


def warp(figure, matrix, size):
    """A straight-alpha figure through a 2x3 or 3x3 matrix onto a transparent canvas of `size` (w, h)."""
    pre = figure.copy()
    pre[..., :3] *= pre[..., 3:] / 255
    m = np.asarray(matrix, np.float64)[:2]
    interp = cv2.INTER_AREA if abs(np.linalg.det(m[:, :2])) < 1 else cv2.INTER_CUBIC
    out = cv2.warpAffine(pre, m, size, flags=interp | 0, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    out = np.clip(out, 0, None)
    a = np.clip(out[..., 3:], 0, 255)
    out[..., :3] = np.divide(out[..., :3], a / 255, out=np.zeros_like(out[..., :3]), where=a > 1e-3)
    out[..., 3:] = a
    return np.clip(out, 0, 255)


def on_magenta(canvas):
    a = canvas[..., 3:] / 255
    return Image.fromarray(np.clip(canvas[..., :3] * a + MAGENTA * (1 - a), 0, 255).astype(np.uint8), "RGB")


class Strip:
    """One strip: its kept paintings, the space its cels are baked in, and the guide's place for that space."""

    def __init__(self, name):
        self.name = name
        self.angle, self.rot, self.poses, self.cols, self.rows, self.cw, self.ch, self.seconds = STRIPS[name]
        first = self.poses[0]
        self.space_key = sprite_key(self.angle, first, self.rot)
        base = sprite(self.space_key)
        self.h, self.w = base.shape[:2]
        to_mount = paint_matrix(mount(self.angle, first, self.rot), self.w, self.h)
        self.kept = {}
        for i, pose in enumerate(self.poses):
            if pose is None:
                continue
            key = sprite_key(self.angle, pose, self.rot)
            art = sprite(key)
            # A point of this painting, in the pixels of the first one.
            q = np.linalg.inv(to_mount) @ paint_matrix(mount(self.angle, pose, self.rot), art.shape[1], art.shape[0])
            self.kept[i] = (pose, key, art, q)
        # Union of the kept paintings in space pixels, and the baked cel's box around the first painting.
        boxes = []
        for _, _, art, q in self.kept.values():
            corners = q @ np.array([[0, art.shape[1], 0, art.shape[1]], [0, 0, art.shape[0], art.shape[0]], [1, 1, 1, 1]])
            boxes.append((corners[0].min(), corners[1].min(), corners[0].max(), corners[1].max()))
        ux0, uy0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
        ux1, uy1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
        # A fence seen end-on is a sliver: its planks fall well to either side of it.
        px, py = (PAD * self.w if self.w > self.h / 2 else 0.28 * self.h), PAD * self.h
        self.box = (math.floor(min(0, ux0) - px), math.floor(min(0, uy0) - py), math.ceil(max(self.w, ux1) + px), math.ceil(max(self.h, uy1) + py * 0.5))
        bw, bh = self.box[2] - self.box[0], self.box[3] - self.box[1]
        # The guide shows the union of the paintings large in each cell, standing near its bottom.
        self.scale = min(FILL * self.cw / (ux1 - ux0), FILL * self.ch / (uy1 - uy0))
        self.guide_at = np.array([self.cw / 2 - self.scale * (ux0 + ux1) / 2, self.ch * 0.95 - self.scale * uy1])
        self.cel_size = (bw, bh)

    def guide_matrix(self):
        """Space pixels to guide cell pixels."""
        return np.array([[self.scale, 0, self.guide_at[0]], [0, self.scale, self.guide_at[1]], [0, 0, 1]])

    def cel_matrix(self):
        """Space pixels to baked cel pixels."""
        return np.array([[1, 0, -self.box[0]], [0, 1, -self.box[1]], [0, 0, 1]], np.float64)

    def guide_cells(self):
        cells = []
        for i in range(len(self.poses)):
            if i in self.kept:
                _, _, art, q = self.kept[i]
                cells.append(warp(art, self.guide_matrix() @ q, (self.cw, self.ch)))
            else:
                cells.append(np.zeros((self.ch, self.cw, 4), np.float32))
        return cells


def sheet(cells, cols, cw, ch):
    rows = math.ceil(len(cells) / cols)
    out = np.zeros((rows * ch, cols * cw, 4), np.float32)
    for i, cell in enumerate(cells):
        out[(i // cols) * ch:(i // cols + 1) * ch, (i % cols) * cw:(i % cols + 1) * cw] = cell
    return out


def guides(names):
    for name in names:
        s = Strip(name)
        on_magenta(sheet(s.guide_cells(), s.cols, s.cw, s.ch)).save(RAW / f"break_guide_{name}.png")
        print(f"✓ break_guide_{name}.png  ×{s.scale:.2f}, cel {s.cel_size}")


# ───────────────────────────── Baking ─────────────────────────────

def key_rgb(path, size):
    image = Image.open(path).convert("RGB")
    if image.size != size:
        image = image.resize(size, Image.LANCZOS)
    tmp = np.asarray(image).astype(np.float32)
    r, g, b = tmp[..., 0], tmp[..., 1], tmp[..., 2]
    m = np.minimum(r, b) - g
    alpha = np.clip(1 - (m - 46) / (120 - 46), 0, 1)
    spill = np.where(m > 46, m * 0.85, 0)
    r, b = np.clip(r - spill, 0, 255), np.clip(b - spill, 0, 255)
    rim = cv2.erode((alpha > 0.98).astype(np.uint8), np.ones((7, 7), np.uint8)) == 0
    cast = rim & (np.minimum(r, b) > g)
    r, b = np.where(cast, np.minimum(r, g + (r - b).clip(0)), r), np.where(cast, np.minimum(b, g + (b - r).clip(0)), b)
    return np.dstack([r, g, b, alpha * 255])


def clean(cell, min_area):
    """Drops specks the painter left: parts smaller than `min_area` pixels."""
    solid = (cell[..., 3] > SOLID).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
    keep = np.zeros_like(solid)
    for label in range(1, count):
        if stats[label, cv2.CC_STAT_AREA] >= min_area:
            keep[labels == label] = 1
    keep = cv2.dilate(keep, np.ones((3, 3), np.uint8))
    out = cell.copy()
    out[..., 3] *= keep
    return out


def box_of(cell):
    ys, xs = np.nonzero(cell[..., 3] > 128)
    return np.array([xs.min(), ys.min(), xs.max() + 1, ys.max() + 1], np.float64)


def fit(painted, guide):
    """Scale and shift taking a painted kept cell onto the guide's: bounding boxes first, then ECC on the alpha."""
    p, g = box_of(painted), box_of(guide)
    s = ((g[2] - g[0]) / (p[2] - p[0]) + (g[3] - g[1]) / (p[3] - p[1])) / 2
    t = (g[:2] + g[2:]) / 2 - s * (p[:2] + p[2:]) / 2
    warp_m = np.array([[s, 0, t[0]], [0, s, t[1]]], np.float32)
    src = cv2.GaussianBlur(painted[..., 3] / 255, (0, 0), 2).astype(np.float32)
    dst = cv2.GaussianBlur(guide[..., 3] / 255, (0, 0), 2).astype(np.float32)
    try:
        # Warp maps guide coordinates into the painted cell for ECC; start from the inverse of the box fit.
        inv = np.array([[1 / s, 0, -t[0] / s], [0, 1 / s, -t[1] / s]], np.float32)
        _, inv = cv2.findTransformECC(dst, src, inv, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), None, 5)
        full = np.vstack([inv, [0, 0, 1]]).astype(np.float64)
        fwd = np.linalg.inv(full)
        sx = math.hypot(fwd[0, 0], fwd[1, 0]); sy = math.hypot(fwd[0, 1], fwd[1, 1])
        if abs(sx / s - 1) < 0.08 and abs(sy / s - 1) < 0.08 and abs(fwd[0, 1]) < 0.05 * sx and abs(fwd[1, 0]) < 0.05 * sx:
            # Keep it a similarity: one scale, the shift that ECC found.
            k = (sx + sy) / 2
            centre = np.array([guide.shape[1] / 2, guide.shape[0] / 2])
            src_centre = (np.linalg.inv(fwd) @ np.array([*centre, 1]))[:2]
            return k, centre - k * src_centre
    except cv2.error:
        pass
    return s, t


def bake_strip(name):
    s = Strip(name)
    path = RAW / f"break_{name}.png"
    painted = key_rgb(path, (s.cols * s.cw, s.rows * s.ch))
    cells = [painted[(i // s.cols) * s.ch:(i // s.cols + 1) * s.ch, (i % s.cols) * s.cw:(i % s.cols + 1) * s.cw].copy() for i in range(len(s.poses))]
    cells = [clean(c, 40) for c in cells]
    guide = s.guide_cells()
    fits = {i: fit(cells[i], guide[i]) for i in s.kept}
    for i, (k, t) in fits.items():
        print(f"  {name} kept {i + 1}: painter's scale ×{1 / k:.3f}, drift {np.round(t, 1).tolist()}")
    source = gait.lab_stats([cells[i] for i in s.kept])
    target = gait.lab_stats([guide[i] for i in s.kept])
    kept_idx = sorted(s.kept)
    to_cel = s.cel_matrix() @ np.linalg.inv(s.guide_matrix())
    cels = []
    for i, cell in enumerate(cells):
        if i in s.kept:
            _, _, art, q = s.kept[i]
            cels.append(warp(art, s.cel_matrix() @ q, s.cel_size))
            continue
        # The drift of the kept cells on either side of this one, weighed by how near each is.
        before = max(k for k in kept_idx if k < i)
        after = min(k for k in kept_idx if k > i)
        w = (i - before) / (after - before)
        (k0, t0), (k1, t1) = fits[before], fits[after]
        k, t = k0 * (1 - w) + k1 * w, t0 * (1 - w) + t1 * w
        onto_guide = np.array([[k, 0, t[0]], [0, k, t[1]], [0, 0, 1]])
        cels.append(warp(recolour(cell, source, target), to_cel @ onto_guide, s.cel_size))
    return s, cels


def recolour(figure, source, target):
    (mean_from, std_from), (mean_to, std_to) = source, target
    gain = np.clip(std_to / std_from, 0.8, 1.25)
    lab = cv2.cvtColor(np.ascontiguousarray(figure[..., :3] / 255), cv2.COLOR_RGB2Lab)
    lab = (lab - mean_from) * gain + mean_to
    rgb = cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2RGB)
    return np.dstack([np.clip(rgb * 255, 0, 255), figure[..., 3]]).astype(np.float32)


def write_atlas(name, cels, columns):
    h, w = cels[0].shape[:2]
    rows = math.ceil(len(cels) / columns)
    atlas = np.zeros((rows * h, columns * w, 4), np.float32)
    for i, cel in enumerate(cels):
        atlas[(i // columns) * h:(i // columns + 1) * h, (i % columns) * w:(i % columns + 1) * w] = cel
    image = Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), "RGBA")
    key = f"break_{name}"
    image.save(SPRITES / f"{key}.webp", quality=90, method=5)
    # The art processor keeps the entries it finds in the manifest: this one is written here, in its format.
    manifest = json.loads(MANIFEST.read_text())
    manifest[key] = {"file": f"sprites/{key}.webp", "w": image.width, "h": image.height}
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    print(f"✓ {key}.webp {image.width}x{image.height}")
    return key


def bake(names, sheet_dir):
    layout = json.loads(LAYOUT.read_text()) if LAYOUT.exists() else {}
    shown = []
    for name in names:
        if not (RAW / f"break_{name}.png").exists():
            print(f"  {name}: not painted yet, skipped")
            continue
        s, cels = bake_strip(name)
        columns = min(len(cels), 4)
        key = write_atlas(name, cels, columns)
        x0, y0, x1, y1 = s.box
        layout[name] = {
            "sprite": key, "columns": columns, "frames": len(cels), "cellW": s.cel_size[0], "cellH": s.cel_size[1],
            # The cel's box in the 200-square painting units of its first painting.
            "space": s.poses[0], "left": round(x0 * 200 / s.w, 3), "top": round(y0 * 200 / s.h, 3),
            "width": round((x1 - x0) * 200 / s.w, 3), "height": round((y1 - y0) * 200 / s.h, 3),
            "keys": [sprite_key(s.angle, p, s.rot) if p else None for p in s.poses], "seconds": s.seconds,
        }
        shown.append([np.clip(c, 0, 255).astype(np.uint8) for c in cels])
    LAYOUT.write_text(json.dumps(layout, indent=2) + "\n")
    print(f"✓ {LAYOUT.relative_to(ROOT)}")
    if sheet_dir and shown:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        rows = []
        for row in shown:
            top = max(c.shape[0] for c in row)
            rows.append([np.pad(c, ((0, top - c.shape[0]), (0, 0), (0, 0))) for c in row])
        width = max(sum(c.shape[1] for c in r) for r in rows)
        rows = [r + [np.zeros((r[0].shape[0], width - sum(c.shape[1] for c in r), 4), np.uint8)] if sum(c.shape[1] for c in r) < width else r for r in rows]
        gait.contact_sheet(rows, sheet_dir / "defense_breaks.png")


if __name__ == "__main__":
    args = sys.argv[1:]
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = Path(args[at + 1])
        del args[at:at + 2]
    command = args[0] if args and args[0] in ("guides", "bake") else "bake"
    names = [a for a in args if a in STRIPS] or list(STRIPS)
    if command == "guides":
        guides(names)
    else:
        bake(names, sheet_dir)
