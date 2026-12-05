"""Bake the painted falls of the common infected into the atlases the game reads.

    python tools/mob-falls.py refs             # art/raw/fall_ref_<key>_<view>.png, the strips the sheets are painted from
    python tools/mob-falls.py ends             # art/raw/fall_edit_<key>_<view>.png, the sheets whose last keys are repainted
    python tools/mob-falls.py [type ...] [--sheet DIR]

Needs the Python of tools/gait-inbetween.py (NumPy, Pillow, OpenCV contrib), whose keying, cutting,
palette matching and optical-flow in-betweens it reuses.

A fall is painted as eight keys in one picture (`fall_<key>_<view>` in tools/art-manifest.mjs), from the
recoil of the older `hit` painting down to the older `dead` one. The first and the last cel are those two
paintings, untouched, so that a live figure that is struck, and a body that has come to rest, look exactly
as they did; the six keys between them are the new paintings, brought to the scale and the palette of the
older ones, and between two keys an in-between is drawn along the optical flow of their silhouettes.

The cels have the geometry of a cell of the pose atlas (`defense_mob_poses`: 224x144, two standing heights
across, the ground on its bottom rows), so the game draws them where it drew the older poses. Each key
stands on that ground; across the fall its centre goes from where the `hit` painting has it to where the
`dead` one has it, at the pace the body goes down. The game moves a resting body onto its ground point
(RESTING_CENTRES in src/render/infected.ts) by the same share, which each cel records as its `prone`.

Writes art/cels/fall/<type>_<view>.png (the cels side by side), public/assets/sprites/mob_fall_<type>.webp
(front cels on the first row, back cels on the second), its entry in public/assets/manifest.json, and the
timing in src/render/mob-falls.json. `--sheet DIR` saves a contact sheet per character to look the fall over.
"""
import importlib.util
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
OUT = ROOT / "art/cels/fall"
SPRITES = ROOT / "public/assets/sprites"
LAYOUT = ROOT / "src/render/mob-falls.json"

_spec = importlib.util.spec_from_file_location("gait_inbetween", ROOT / "tools/gait-inbetween.py")
gait = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gait)

# The pose atlas: one row per character (ART in src/render/infected.ts), its clips in front/back pairs.
CELL_W, CELL_H = 224, 144
CLIPS = ["walk", "run", "grip", "hit", "fall", "dead"]
ROWS = {"shambler": 0, "runner": 1, "brute": 2, "dog": 3, "boar": 4, "deer": 5,
        "mower": 6, "mechanic": 7, "mail": 8, "chief": 9, "mayor": 10}
BOSSES = {"mower", "mechanic", "mail", "chief", "mayor"}


def art_key(kind):
    """The character's name in tools/art-manifest.mjs."""
    return f"{'boss' if kind in BOSSES else 'en'}_{kind}"
# Where each painted key falls in the fall, from the blow (0) to the body at rest (1): the recoil and the stagger
# are held, the drop is quick, the impact and the settling are short. Key 0 and key 7 are the older paintings.
KEYS = [0, 0.13, 0.27, 0.40, 0.52, 0.66, 0.80, 1.0]
KEYS_BEFORE_MORPH = [0, 0.11, 0.22, 0.33, 0.43, 0.53, 0.63, 1.0]
# How far down each key is, from standing (0) to lying (1), as the sheet is briefed: reel, buckle, drop, catch,
# collapse, impact. It sets the key's place between the two older paintings, its scale between theirs, and the
# share of the resting registration the game gives it. (Measured from the paintings it would not hold: seen from
# behind, a body lying away from the camera is hardly lower on the screen than a standing one.)
PRONE = [0, 0.04, 0.14, 0.35, 0.58, 0.8, 0.95, 1]
FRAMES = 14
# The bake works at twice the atlas size, as the gaits do, so the flow has pixels to follow.
SCALE = gait.SCALE
W, H = CELL_W * SCALE, CELL_H * SCALE
GROUND = 143 * SCALE  # just under the lowest painted row of the older poses


def cell_bounds(sheet, cols, rows):
    solid = sheet[..., 3] > gait.SOLID
    height, width = solid.shape
    xs = [0] + [gait.find_cut(solid.sum(0), width * c / cols, width * 0.1) for c in range(1, cols)] + [width]
    ys = [0] + [gait.find_cut(solid.sum(1), height * r / rows, height * 0.12) for r in range(1, rows)] + [height]
    return xs, ys


def cut_cells(path, cols, rows):
    """The keys of a sheet, cut as tools/gait-inbetween.py cuts them, but keeping every sizeable part of a cell:
    in a fall, a dropped parcel, a shield or a mower rolling on lies well apart from the body."""
    sheet = gait.keyed(path)
    xs, ys = cell_bounds(sheet, cols, rows)
    keys = []
    for r in range(rows):
        for c in range(cols):
            cell = sheet[ys[r]:ys[r + 1], xs[c]:xs[c + 1]].copy()
            count, labels, stats, _ = cv2.connectedComponentsWithStats((cell[..., 3] > gait.SOLID).astype(np.uint8), connectivity=8)
            largest = stats[1:, cv2.CC_STAT_AREA].max()
            keep = np.isin(labels, [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] >= 0.01 * largest])
            cell[..., 3] *= cv2.dilate(keep.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
            keys.append(crop(cell))
    return keys


def poses():
    return np.asarray(Image.open(SPRITES / "defense_mob_poses.webp").convert("RGBA")).astype(np.float32)


def older(atlas, kind, clip, view):
    column = CLIPS.index(clip) * 2 + (0 if view == "front" else 1)
    row = ROWS[kind]
    return atlas[row * CELL_H:(row + 1) * CELL_H, column * CELL_W:(column + 1) * CELL_W].copy()


def crop(figure):
    filled = np.argwhere(figure[..., 3] > gait.SOLID)
    (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
    return figure[top:bottom, left:right]


def centroid(figure):
    alpha = np.where(figure[..., 3] >= 128, figure[..., 3], 0)
    ys, xs = np.mgrid[:alpha.shape[0], :alpha.shape[1]]
    return float((xs * alpha).sum() / alpha.sum()), float((ys * alpha).sum() / alpha.sum())


def solid_area(figure):
    return float((figure[..., 3] > gait.SOLID).sum())


def refs():
    """The three older paintings of a fall side by side on magenta, three times their size: what the painter
    starts from, goes through and must end on."""
    atlas = poses()
    for kind, row in ROWS.items():
        key = art_key(kind)
        for view in ("front", "back"):
            strip = Image.new("RGB", (3 * CELL_W * 3 + 2 * 120 + 160, CELL_H * 3 + 160), (255, 0, 255))
            for i, clip in enumerate(("hit", "fall", "dead")):
                cel = Image.fromarray(older(atlas, kind, clip, view).astype(np.uint8), "RGBA")
                cel = cel.resize((CELL_W * 3, CELL_H * 3), Image.LANCZOS)
                strip.paste(cel, (80 + i * (CELL_W * 3 + 120), 80), cel)
            path = RAW / f"fall_ref_{key}_{view}.png"
            strip.save(path)
            print(f"✓ {path.relative_to(ROOT)}")


# Sheets whose last keys were painted toward a resting pose of their own, the machine elsewhere than in the older
# `dead` painting: those keys are repainted over an edit of the sheet (art/raw/fall_end_<key>_<view>.png) that
# keeps frames 1 to 4, holds the older resting painting itself in frame 8 at the sheet's scale, and leaves 5 to 7
# empty for the painter.
RETOUCHED = (4, 5, 6)
ENDS = {"mower": ("front", "back"), "mechanic": ("front", "back"), "mayor": ("back",)}


def ends():
    """Writes art/raw/fall_edit_<key>_<view>.png, the picture the retouch edits."""
    atlas = poses()
    for kind, views in ENDS.items():
        key = art_key(kind)
        for view in views:
            source = RAW / f"fall_{key}_{view}.png"
            sheet = gait.keyed(source)
            xs, ys = cell_bounds(sheet, 4, 2)
            picture = Image.open(source).convert("RGB")
            for index in RETOUCHED + (7,):
                r, c = divmod(index, 4)
                picture.paste((255, 0, 255), (xs[c], ys[r], xs[c + 1], ys[r + 1]))
            # Frame 8 becomes the older resting painting, as large as the sheet painted its own last pose and
            # standing where that pose stood, so the painter sees the very ending at the scale of the strip.
            r, c = divmod(7, 4)
            last = sheet[ys[r]:ys[r + 1], xs[c]:xs[c + 1]]
            dead = crop(older(atlas, kind, "dead", view))
            scale = float(np.sqrt(solid_area(crop(last)) / solid_area(dead)))
            image = Image.fromarray(dead.astype(np.uint8), "RGBA")
            image = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
            rows = np.nonzero((last[..., 3] > gait.SOLID).any(1))[0]
            x = xs[c] + centroid(last)[0] - centroid(np.asarray(image).astype(np.float32))[0]
            picture.paste(image, (round(x), ys[r] + int(rows[-1]) + 1 - image.height), image)
            path = RAW / f"fall_edit_{key}_{view}.png"
            picture.save(path)
            print(f"✓ {path.relative_to(ROOT)}")


def place_at(figure, scale, x, bottom):
    """A cropped figure on a pose-atlas cel at bake size, premultiplied: its centroid on column `x`, its lowest ink
    on row `bottom`. (The `place` of tools/gait-inbetween.py is made for the narrower, taller gait cels.)"""
    height, width = figure.shape[:2]
    size = (max(1, round(width * scale)), max(1, round(height * scale)))
    premultiplied = figure.copy()
    premultiplied[..., :3] *= premultiplied[..., 3:] / 255
    small = cv2.resize(premultiplied, size, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    left, top = round(x - centroid(figure)[0] * scale), bottom - size[1]
    # A boss and his machine at full stretch can be wider than the way between the two older paintings allows:
    # such a key is moved in just enough to stay on its cel.
    left = min(max(left, 2), W - 2 - size[0])
    if left < 2 or top < 2:
        raise ValueError(f"a key is {size[0]}x{size[1]} at {left},{top}: it leaves its {W}x{H} cel")
    cel = np.zeros((H, W, 4), np.float32)
    cel[top:top + size[1], left:left + size[0]] = small
    return np.clip(cel, 0, 255)


# Where a key and the next differ too much for any in-between to hold (a machine that ends up somewhere else, or an
# older resting painting drawn larger than the sheet), the in-betweens of that stretch are a cross-dissolve along the
# flow instead: each key half travels toward the other while it fades into it, so nothing pops. By character and
# view, the stretches it applies to (index of the key they start from).
MORPH = {"mower": {"front": [6], "back": [6]}, "mechanic": {"front": [6], "back": [6]}, "mayor": {"front": [6], "back": [6]}}


def morph(a, b, ab, ba, t):
    to_a = -(1 - t) * t * ab + t * t * ba
    to_b = (1 - t) * (1 - t) * ab - t * (1 - t) * ba
    return specks(gait.tidy(firm((1 - t) * gait.warp(a, to_a) + t * gait.warp(b, to_b))))


def specks(cel):
    """tidy only sees solid ink; a dissolve also strews faint crumbs in the open air, which this drops."""
    count, labels, stats, _ = cv2.connectedComponentsWithStats((cel[..., 3] > 4).astype(np.uint8), connectivity=8)
    if count > 2:
        largest = stats[1:, cv2.CC_STAT_AREA].max()
        for label in range(1, count):
            if stats[label, cv2.CC_STAT_AREA] < 0.01 * largest:
                cel[labels == label] = 0
    return cel


def firm(cel):
    """A dissolve leaves both halves half transparent, a body that seems to hover over its own contact with the ground:
    a steeper alpha curve than crispen's makes the arriving half solid and fades the leaving one out sooner."""
    alpha = cel[..., 3:] / 255
    crisp = np.clip((alpha - 0.4) * 2.5 + 0.5, 0, 1)
    cel[..., :3] *= np.divide(crisp, alpha, out=np.zeros_like(alpha), where=alpha > 1e-3)
    cel[..., 3:] = crisp * 255
    return cel


def grounded(cel):
    """Between two keys on the ground, a warp can leave the thin rim of a wheel or a boot a few pixels up: set it back down."""
    rows = np.flatnonzero((cel[..., 3] > 160).sum(1) >= 3 * SCALE)
    drop = GROUND - 1 - int(rows.max()) if len(rows) else 0
    return np.roll(cel, drop, axis=0) if 0 < drop < 8 * SCALE else cel


def bake_view(kind, view, atlas):
    key = art_key(kind)
    sheet = RAW / f"fall_{key}_{view}.png"
    if not sheet.exists():
        return None
    hit, fall, dead = (older(atlas, kind, clip, view) for clip in ("hit", "fall", "dead"))
    painted = cut_cells(sheet, 4, 2)
    retouch = RAW / f"fall_end_{key}_{view}.png"
    retouched = view in ENDS.get(kind, ()) and retouch.exists()
    if retouched:
        # The edit repaints its kept frames too, in the same hand: all its keys come from it, so that no key of the
        # older sheet stands next to one of the retouch.
        painted = cut_cells(retouch, 4, 2)
    painted = gait.match_palette(painted, [crop(hit), crop(fall), crop(dead)])
    # The scale comes from the two keys that repeat an older painting, the first and the last. The older paintings
    # do not always agree with the sheet on how big a lying body is next to a standing one: the scale then goes
    # from the one to the other as the body goes down, so that neither end of the fall jumps in size.
    ratios = [solid_area(crop(old)) / solid_area(new) for old, new in ((hit, painted[0]), (dead, painted[7]))]
    upright, flat = (SCALE * float(np.sqrt(ratio)) for ratio in ratios)
    mismatch = max(ratios) / min(ratios)
    start, end = centroid(hit)[0] * SCALE, centroid(dead)[0] * SCALE
    cels = []
    for i, share in enumerate(PRONE):
        if i == 0 or i == 7:
            cel = cv2.resize(hit if i == 0 else dead, (W, H), interpolation=cv2.INTER_CUBIC)
            cel[..., :3] *= cel[..., 3:] / 255
            cels.append(np.clip(cel, 0, 255))
            continue
        scale = upright * (flat / upright) ** share
        cels.append(place_at(crop(painted[i]), scale, start + (end - start) * share, GROUND))
    prone = PRONE
    flows = [(gait.flow(cels[i], cels[i + 1]), gait.flow(cels[i + 1], cels[i])) for i in range(7)]
    out, shares, held = [], [], []
    # A dissolve needs a few cels to read as a settling rather than a flicker: the keys before it come quicker.
    # A retouched ending already leads into the resting painting: its last stretch is an ordinary in-between.
    morphing = () if retouched else MORPH.get(kind, {}).get(view, ())
    keys = KEYS_BEFORE_MORPH if list(morphing) == [6] else KEYS
    for frame in range(FRAMES):
        phase = frame / (FRAMES - 1)
        i = min(6, next(i for i in range(8) if keys[i + 1] >= phase) if phase < 1 else 6)
        t = (phase - keys[i]) / (keys[i + 1] - keys[i])
        shares.append(round(prone[i] + (prone[i + 1] - prone[i]) * t, 4))
        if t < 0.02 or t > 0.98:
            out.append(cels[i] if t < 0.5 else cels[i + 1])
            continue
        if i in morphing:
            out.append(grounded(morph(cels[i], cels[i + 1], *flows[i], t)))
            continue
        cel, whole, (kept, rip) = gait.inbetween(cels[i], cels[i + 1], *flows[i], t)
        if not whole:
            held.append(f"{frame} (keys {i}→{i + 1}, limbs ×{kept:.2f}, torn {rip:.3f})")
            cel = gait.nudge(cels[i], cels[i + 1], *flows[i], t)
        out.append(grounded(cel))
    small = [cv2.resize(gait.unpremultiply(cel), (CELL_W, CELL_H), interpolation=cv2.INTER_AREA) for cel in out]
    # The first and the last cel are the older paintings to the pixel, not a round trip through the bake.
    small[0], small[-1] = hit.astype(np.uint8), dead.astype(np.uint8)
    keys = [gait.unpremultiply(cel) for cel in cels]
    note = f"scale ×{upright / SCALE:.2f} standing, ×{flat / SCALE:.2f} lying" + (f" (they disagree by ×{mismatch:.2f} in area)" if mismatch > 1.25 else "")
    return small, keys, shares, held, note


def main():
    args = sys.argv[1:]
    if args[:1] == ["refs"]:
        refs()
        return
    if args[:1] == ["ends"]:
        ends()
        return
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = Path(args[at + 1])
        sheet_dir.mkdir(parents=True, exist_ok=True)
        del args[at:at + 2]
    OUT.mkdir(parents=True, exist_ok=True)
    atlas = poses()
    layout = json.loads(LAYOUT.read_text()) if LAYOUT.exists() else {}
    layout.update({"cellWidth": CELL_W, "cellHeight": CELL_H, "frames": FRAMES})
    types = dict(layout.get("types", {}))
    listing = SPRITES.parent / "manifest.json"
    for kind in ROWS:
        if args and kind not in args:
            continue
        views, rows = {}, []
        for view in ("front", "back"):
            baked = bake_view(kind, view, atlas)
            if baked is None:
                print(f"- {kind} {view}: no painted fall at art/raw/fall_{art_key(kind)}_{view}.png")
                break
            cels, keys, shares, held, note = baked
            views[view] = (cels, shares)
            Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"{kind}_{view}.png")
            rows += [[cv2.resize(k, (CELL_W, CELL_H), interpolation=cv2.INTER_AREA) for k in keys], cels]
            print(f"✓ {kind} {view}: {note}" + (f"; leaning on a key at cel {', '.join(held)}" if held else ""))
        if len(views) < 2:
            continue
        sheet = np.concatenate([np.concatenate(views[view][0], axis=1) for view in ("front", "back")], axis=0)
        name = f"mob_fall_{kind}"
        image = Image.fromarray(sheet, "RGBA")
        image.save(SPRITES / f"{name}.webp", quality=90, method=5)
        # `seconds` (how long the fall lasts in the game) is set by hand in the layout and kept.
        types[kind] = {**types.get(kind, {}), "prone": {view: views[view][1] for view in ("front", "back")}}
        # The art processor keeps the entries it finds in the manifest: this one is written here, in its format,
        # and nothing else in the file is touched.
        manifest = json.loads(listing.read_text())
        manifest[name] = {"file": f"sprites/{name}.webp", "w": image.width, "h": image.height}
        listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
        if sheet_dir:
            gait.contact_sheet(rows, sheet_dir / f"{kind}.png")
    layout["types"] = {kind: types[kind] for kind in ROWS if kind in types}
    # One line per character, so a re-bake reads as a small diff.
    entries = [f'    "{kind}": {json.dumps(entry)}' for kind, entry in layout["types"].items()]
    head = {key: value for key, value in layout.items() if key != "types"}
    LAYOUT.write_text(json.dumps(head, indent=2)[:-2] + ',\n  "types": {\n' + ",\n".join(entries) + "\n  }\n}\n")


if __name__ == "__main__":
    main()
