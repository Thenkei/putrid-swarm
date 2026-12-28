"""Bake the bosses' painted acts other than their blows: the stop each makes in the close-up of his arrival, from the
walk cel he arrives on to the picture he then holds, the loops they hold (the Mower revving, la Maire's speech), and
the moves between two of their older pictures (la Maire's rise, the Mechanic's haul, the Mower's jam, the Chief's
whistle, the Factrice's steps into and out of her knocks).

    python tools/boss-acts.py guides               # art/raw/act_edit_<act>_boss_<type>_<view>.png, what each sheet is painted over
    python tools/boss-acts.py [act ...] [--sheet DIR]

Each act is laid out and baked as tools/boss-strikes.py lays out and bakes a blow (whose functions this reuses): a
sheet of eight keys painted over a guide that holds the pictures the act starts or ends on (`ACTS`: which cell holds
which picture), registered once on those pictures, filled to 16 cels by the optical-flow in-betweens of
tools/gait-inbetween.py, in cels as wide as a blow's (`strikeCellWidth` of src/render/mob-gaits.json). A stop's keys
run from its first cel to its last; a loop's go round. The pictures are where and as the game draws them: a walk cel
(the first of the walk, which the staged arrival ends on), an older painting, the Mechanic's hoist hauled up (drawn by
tools/boss-strike-anchors.mjs), the Factrice's registered letter held out (likewise). A painted act is drawn on the
ground line of a blow, three pixels of zoom below that of a walk cel: the walk cels are laid that much higher. The
atlas is `mob_<act>_<type>` (front bank then back bank, a view not painted left empty), written here with its
manifest entry, and src/render/boss-acts.json says which views each has.
"""

import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / "tools" / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


strikes = load("boss_strikes", "boss-strikes.py")
gait, recoils = strikes.gait, strikes.recoils
RAW, SPRITES, MANIFEST, ANCHOR_DIR = strikes.RAW, strikes.SPRITES, strikes.MANIFEST, strikes.ANCHOR_DIR
WIDTH, HEIGHT, GROUND, FRAMES, SCALE, LAYOUT = strikes.WIDTH, strikes.HEIGHT, strikes.GROUND, strikes.FRAMES, strikes.SCALE, strikes.LAYOUT
STANDING = SCALE * LAYOUT["inkHeight"]
ACTS_JSON = ROOT / "src" / "render" / "boss-acts.json"
MOWER = json.loads(strikes.MOWER.read_text())
# `height` of each boss in ART of src/render/infected.ts: the three pixels of zoom between a walk cel's ground and a
# blow cel's, in standing heights.
ART_HEIGHT = {"mower": MOWER["renderHeight"], "mechanic": 92, "mail": 76, "chief": 86, "mayor": 96}
# Their `row` in the shared pose atlas defense_mob_poses (CLIPS of src/render/infected.ts, front then back of each),
# whose cels are two standing heights wide and stand on their bottom edge.
POSE_ROW = {"mower": 6, "mechanic": 7, "mail": 8, "chief": 9}
CLIPS = ["walk", "run", "grip", "hit", "fall", "dead"]
# Which views the close-up of an arrival shows (the Mower always comes in on the gate's camera from behind).
BOTH = ("front", "back")
ACTS = {
    "brace": {"loop": False, "kinds": {
        "mower": {"views": ("back",), "anchors": {0: "walk", 7: "p"}},
        "mechanic": {"views": BOTH, "anchors": {0: "walk", 7: "hoist"}},
        "mail": {"views": BOTH, "anchors": {0: "walk", 7: "registered"}},
        "mayor": {"views": BOTH, "anchors": {0: "walk", 7: "x"}, "cart": True},
    }},
    "rev": {"loop": True, "kinds": {"mower": {"views": BOTH, "anchors": {0: "p"}}}},
    "speech": {"loop": True, "kinds": {"mayor": {"views": BOTH, "anchors": {0: "x"}, "cart": True}}},
    # La Maire rising from her stand to her megaphone raised, which her speech and her wind-up before a blow start on.
    "rise": {"loop": False, "kinds": {"mayor": {"views": BOTH, "anchors": {0: "p", 7: "x"}, "cart": True}}},
    # The Mechanic hauling his load up from his stand (his wind-up), the Mower recovering from his jam.
    "haul": {"loop": False, "kinds": {"mechanic": {"views": BOTH, "anchors": {0: "p", 7: "hoist"}}}},
    "jam": {"loop": False, "kinds": {"mower": {"views": BOTH, "anchors": {0: "clip:hit", 7: "p"}}}},
    # The Chief's whistle, from the watch he checks before it to his stand, through the picture that blows it.
    "whistle": {"loop": False, "kinds": {"chief": {"views": BOTH, "anchors": {0: "watch", 4: "x", 7: "p"}}}},
    # The Factrice running into her first knock, out of her last, and holding her hand out for the signature.
    "settle": {"loop": False, "kinds": {"mail": {"views": BOTH, "anchors": {0: "walk", 7: "strike:first"}}}},
    "depart": {"loop": False, "kinds": {"mail": {"views": BOTH, "anchors": {0: "strike:last", 7: "walk"}}}},
    "offer": {"loop": False, "kinds": {"mail": {"views": BOTH, "anchors": {0: "strike:last", 7: "clip:grip"}}}},
}
# `cart`: the painter drew la Maire's cart larger in some keys than in others; it does not change, so each key is
# sized and placed on the cart of the picture it starts or ends on (the band of ink above the ground, CART_BAND of a
# standing height deep: wheels and the foot of the lectern).
CART_BAND = 0.22


def phases(act):
    return [i / 8 for i in range(8)] if ACTS[act]["loop"] else [i * (FRAMES - 1) / FRAMES / 7 for i in range(8)]


def picture(kind, view, name):
    """An anchor picture as straight RGBA floats, its scale to the act's cels, the column of its centre, the row of its
    ground, and how far above the cel's ground line it stands (a walk cel's ground being above a blow's)."""
    if name == "walk":
        lift = 3 / ART_HEIGHT[kind] * STANDING
        if kind == "mower":
            strip = np.asarray(Image.open(gait.OUT / f"mower_walk_{view}.png").convert("RGBA")).astype(np.float32)
            w = strip.shape[1] // MOWER["cycleFrames"]
            k = w / MOWER["cellWidth"]  # the strips are drawn larger than mower-gait.json's units
            return strip[:, :w], STANDING / (MOWER["standingHeight"] * k), w / 2, strip.shape[0] - MOWER["groundPadding"] * k, lift
        strip = np.asarray(Image.open(gait.OUT / f"{kind}_{view}.png").convert("RGBA")).astype(np.float32)
        w = strip.shape[1] // FRAMES
        return strip[:, :w], 1.0, w / 2, strip.shape[0] - LAYOUT["groundInset"] * SCALE, lift
    if name.startswith("strike:"):
        # A cel of the boss's painted blow, which has the acts' own layout.
        strip = np.asarray(Image.open(gait.OUT / f"{kind}_strike_{view}.png").convert("RGBA")).astype(np.float32)
        w = strip.shape[1] // FRAMES
        index = 0 if name == "strike:first" else FRAMES - 1
        return strip[:, index * w:(index + 1) * w], 1.0, w / 2, GROUND, 0.0
    if name.startswith("clip:"):
        atlas = np.asarray(Image.open(SPRITES / "defense_mob_poses.webp").convert("RGBA")).astype(np.float32)
        cw, ch = atlas.shape[1] // (2 * len(CLIPS)), atlas.shape[0] // 11
        column = 2 * CLIPS.index(name[5:]) + (0 if view == "front" else 1)
        cel = atlas[POSE_ROW[kind] * ch:(POSE_ROW[kind] + 1) * ch, column * cw:(column + 1) * cw]
        return cel, STANDING / (cw / 2), cw / 2, ch, 0.0
    if name == "watch":
        image = np.asarray(Image.open(SPRITES / f"chief_watch_pose_{view}.webp").convert("RGBA")).astype(np.float32)
        return image, STANDING / strikes.reference_height(kind, view), image.shape[1] / 2, image.shape[0], 0.0
    if name == "registered":
        image = np.asarray(Image.open(ANCHOR_DIR / f"mail_{view}_registered.png").convert("RGBA")).astype(np.float32)
        meta = json.loads((ANCHOR_DIR / f"mail_{view}_registered.json").read_text())
        return image, STANDING / meta["standing"], meta["x"], meta["y"], 0.0
    image, centre, ground = strikes.anchor(kind, view, name)
    return image, STANDING / strikes.reference_height(kind, view), centre, ground, 0.0


def target(kind, view, name):
    image, scale, centre, ground, lift = picture(kind, view, name)
    small = recoils.resized(image, scale)
    cel = np.zeros((HEIGHT, WIDTH, 4), np.float32)
    recoils.paste(cel, small, round(WIDTH / 2 - centre * scale), round(GROUND - lift - ground * scale))
    return cel


def sheet_name(act, kind, view):
    return f"act_{act}_boss_{kind}_{view}"


def guides():
    """The anchor cels on a 4x2 magenta sheet at guide size, which is the cels' own: each centre moved back from its
    cell's centre, each ground line BASELINE above its cell's foot, as the blows' guides are."""
    cw, ch = strikes.SHEET_W // 4, strikes.SHEET_H // 2
    for act, spec in ACTS.items():
        for kind, entry in spec["kinds"].items():
            for view in entry["views"]:
                sheet = np.zeros((strikes.SHEET_H, strikes.SHEET_W, 4), np.float32)
                lead = 0 if spec["loop"] else strikes.forward(kind, view) * strikes.LEAD
                for cell, name in entry["anchors"].items():
                    cel = target(kind, view, name)
                    x0, y0, x1, y1 = recoils.ink_box(cel)
                    x = round(cell % 4 * cw + cw / 2 - lead - (WIDTH / 2 - x0))
                    y = round((cell // 4 + 1) * ch - strikes.BASELINE - (GROUND - y0))
                    recoils.paste(sheet, cel[y0:y1, x0:x1], x, y)
                alpha = sheet[..., 3:] / 255
                rgb = sheet[..., :3] * alpha + np.array([255, 0, 255], np.float32) * (1 - alpha)
                path = RAW / f"act_edit_{act}_boss_{kind}_{view}.png"
                Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB").save(path)
                print(f"✓ {path.relative_to(ROOT)}")


def band(cel):
    """Width, centre column and lowest row of the ink in the cart's band of a cel."""
    alpha = cel[..., 3] > 160
    rows = np.flatnonzero(alpha.sum(1) >= 3)
    bottom = int(rows.max())
    cols = np.flatnonzero(alpha[bottom - int(CART_BAND * STANDING):bottom + 1].any(0))
    return cols.max() - cols.min() + 1, (cols.max() + cols.min()) / 2, bottom


def on_cart(cel, reference):
    """The key sized and moved so that its cart lies on the reference's."""
    width, centre, bottom = band(cel)
    ref_width, ref_centre, ref_bottom = band(reference)
    scale = ref_width / width
    x0, y0, x1, y1 = recoils.ink_box(cel)
    small = recoils.resized(cel[y0:y1, x0:x1], scale)
    out = np.zeros_like(cel)
    recoils.paste(out, small, round(ref_centre - (centre - x0) * scale), round(ref_bottom + 1 - (bottom + 1 - y0) * scale))
    return out


def bake_view(act, kind, view):
    sheet = RAW / f"{sheet_name(act, kind, view)}.png"
    if not sheet.exists():
        return None
    entry = ACTS[act]["kinds"][kind]
    anchors = {cell: target(kind, view, name) for cell, name in entry["anchors"].items()}
    keys, scale, drops = strikes.register(sheet, 4, 2, anchors)
    if entry.get("cart"):
        # Each key on the cart of the anchor it is nearer to in the act.
        cells = sorted(anchors)
        keys = [cel if i in anchors else on_cart(cel, anchors[min(cells, key=lambda c: min(abs(c - i), 8 - abs(c - i)))])
                for i, cel in enumerate(keys)]
    for i, cel in enumerate(keys):
        alpha = cel[..., 3] > gait.SOLID
        if alpha[:, :2].any() or alpha[:, -2:].any() or alpha[:2].any():
            raise ValueError(f"{act} {kind} {view}: key {i + 1} leaves its {WIDTH}x{HEIGHT} cel")
    premultiplied = []
    for cel in keys:
        cel = cel.copy()
        cel[..., :3] *= cel[..., 3:] / 255
        premultiplied.append(cel)
    at = phases(act)
    count = len(premultiplied)
    flows = [(gait.flow(premultiplied[i], premultiplied[(i + 1) % count]), gait.flow(premultiplied[(i + 1) % count], premultiplied[i]))
             for i in range(count)]
    out, held = [], []
    for frame in range(FRAMES):
        phase = frame / FRAMES
        after = next((i for i, p in enumerate(at) if p > phase + 1e-9), count)
        i = (after - 1) % count
        end_at = at[after] if after < count else at[0] + 1
        t = (phase - at[i]) / (end_at - at[i])
        a, b = premultiplied[i], premultiplied[(i + 1) % count]
        if t < 0.02 or t > 0.98:
            out.append(a if t < 0.5 else b)
            continue
        cel, whole, (kept, rip) = gait.inbetween(a, b, *flows[i], t)
        if not whole:
            held.append(f"{frame} (keys {i + 1}→{(i + 1) % count + 1}, limbs ×{kept:.2f}, torn {rip:.3f})")
            cel = gait.nudge(a, b, *flows[i], t)
        out.append(gait.ground(cel))
    return [gait.unpremultiply(c) for c in out], [gait.unpremultiply(c) for c in premultiplied], scale, drops, held


def pack(act, kind, strips):
    w, h, columns = LAYOUT["strikeCellWidth"], LAYOUT["cellHeight"], LAYOUT["columns"]
    atlas = Image.new("RGBA", (columns * w, (2 * FRAMES + columns - 1) // columns * h))
    for bank, view in enumerate(("front", "back")):
        if view not in strips:
            continue
        image = Image.fromarray(np.concatenate(strips[view], axis=1), "RGBA").resize((FRAMES * w, h), Image.LANCZOS)
        for frame in range(FRAMES):
            index = bank * FRAMES + frame
            atlas.paste(image.crop((frame * w, 0, (frame + 1) * w, h)), (index % columns * w, index // columns * h))
    name = f"mob_{act}_{kind}"
    atlas.save(SPRITES / f"{name}.webp", quality=87, method=5)
    manifest = json.loads(MANIFEST.read_text())
    manifest[name] = {"file": f"sprites/{name}.webp", "w": atlas.width, "h": atlas.height}
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    table = json.loads(ACTS_JSON.read_text()) if ACTS_JSON.exists() else {}
    table.setdefault(act, {"loop": ACTS[act]["loop"], "types": {}})["types"][kind] = sorted(strips, key=("front", "back").index)
    ACTS_JSON.write_text(json.dumps(table, indent=2) + "\n")
    print(f"✓ {name} ({', '.join(strips)})")


def main():
    args = sys.argv[1:]
    if args[:1] == ["guides"]:
        guides()
        return
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = Path(args[at + 1])
        sheet_dir.mkdir(parents=True, exist_ok=True)
        del args[at:at + 2]
    for act in args or ACTS:
        for kind, entry in ACTS[act]["kinds"].items():
            strips, rows = {}, []
            for view in entry["views"]:
                baked = bake_view(act, kind, view)
                if baked is None:
                    print(f"· {act} {kind} {view}: no painted sheet")
                    continue
                cels, keys, scale, drops, held = baked
                Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(gait.OUT / f"{kind}_{act}_{view}.png")
                strips[view] = cels
                rows += [keys, cels[:FRAMES // 2], cels[FRAMES // 2:]]
                print(f"✓ {act} {kind} {view}: sheet ×{scale:.3f}, keys set down by {drops} px"
                      + (f"; leaning on a key at cel {', '.join(held)}" if held else ""))
            if strips:
                pack(act, kind, strips)
            if sheet_dir and rows:
                gait.contact_sheet(rows, sheet_dir / f"{kind}_{act}.png")


if __name__ == "__main__":
    main()
