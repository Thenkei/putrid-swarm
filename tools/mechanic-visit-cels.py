"""The Mechanic's visit card, painted moving: guides for the painter, then the cels the scene plays.

    python tools/mechanic-visit-cels.py plates-in        # art/raw/mechanic_visit_<pose>.png, the cels the plates are retouched from
    python tools/mechanic-visit-cels.py guides           # art/raw/mechanic_guide_<move>.png, what each sheet is painted over
    python tools/mechanic-visit-cels.py [--sheet <dir>]  # bakes the painted sheets into src/assets/mechanic-workshop-moves.webp

src/assets/mechanic-workshop.webp holds the card's six paintings (3 x 2 cels of 690 x 460): the raised palm, the
chain dragged, the chain taut, the spring given, the scrap given, the pencil on the invoice. The scene used to
switch them and warp a strip of each to fake the movement in between. Here the movement is painted.

Each move is a sheet of 3 x 3 panels (`mechanic_move_<move>` entries in tools/art-manifest.mjs, `edit:` on a guide).
A guide holds the older painting the move ends on in its last panel (and the one it starts from in its first, for
the chain), and in the panels between a plate: the same painting with what moves taken out, so the painter only
adds the chain, the arm or the hand. For the chain the plate is made here, by filling each picture's chain from the
other picture (the two share their background to a third of a pixel); for the arm it is a retouch of the painting
(`mechanic_plate_<pose>`), laid back through a soft mask so every other pixel stays.

The bake lays each panel back onto the plate it was painted over (an affine map measured on what does not move),
brings it to the painting's colours, keeps only what the painter added (where the panel differs from the plate,
inside the polygon the move can reach), and composes it at full size on the full-size plate. The older paintings
are not baked: the scene shows them from the older sheet, so each move starts and ends exactly on them.

Writes src/assets/mechanic-workshop-moves.webp (one row of cels per move) and src/render/mechanic-visit-cels.json
(for each move, its row and how long each cel stands).
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
PAINTING = ROOT / "src/assets/mechanic-workshop.webp"
OUT = ROOT / "src/assets/mechanic-workshop-moves.webp"
LAYOUT = ROOT / "src/render/mechanic-visit-cels.json"
W, H = 690, 460
POSES = ["stop", "drag", "taut", "springs", "scrap", "invoice"]
MAGENTA = np.array([255, 0, 255], np.float32)
# The paintings a plate is retouched from (`mechanic_plate_<plate>` edits art/raw/mechanic_visit_<pose>.png).
PLATED = {"taut": "chain", "springs": "springs", "scrap": "scrap", "invoice": "invoice"}


def painting():
    art = np.asarray(Image.open(PAINTING).convert("RGB")).astype(np.float32)
    return {name: art[(i // 3) * H:(i // 3 + 1) * H, (i % 3) * W:(i % 3 + 1) * W].copy() for i, name in enumerate(POSES)}


def save(image, path):
    Image.fromarray(np.clip(image, 0, 255).astype(np.uint8), "RGB").save(path)
    print("✓", path.relative_to(ROOT) if path.is_relative_to(ROOT) else path)


def stroke_mask(polylines, polygons, width):
    """Thick polylines and filled polygons, as a 0..1 mask of the cel."""
    mask = np.zeros((H, W), np.uint8)
    for line in polylines:
        cv2.polylines(mask, [np.array(line, np.int32)], False, 255, width, cv2.LINE_AA)
    for poly in polygons:
        cv2.fillPoly(mask, [np.array(poly, np.int32)], 255, cv2.LINE_AA)
    return mask.astype(np.float32) / 255


def soft(mask, grow, blur):
    m = (mask > .5).astype(np.uint8)
    if grow > 0:
        m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1, 2 * grow + 1)))
    m = m.astype(np.float32)
    return cv2.GaussianBlur(m, (0, 0), blur) if blur > 0 else m


# ───────────────────────────── The chain ─────────────────────────────
#
# Where the two strands and the lower block are in the dragged and the taut painting (cel pixels). Above y 160 the
# strands go into the upper pulley, which does not move: those stubs stay as painted.
DRAG_CHAIN = (
    [[(296, 160), (305, 215), (330, 250), (360, 280), (390, 310), (400, 330)],
     [(362, 160), (372, 185), (395, 225), (425, 252), (465, 275), (492, 302)]],
    [[(362, 335), (392, 304), (470, 298), (508, 314), (504, 372), (472, 412), (420, 425), (382, 418), (362, 390)]],
)
TAUT_CHAIN = (
    [[(319, 160), (319, 412)], [(372, 160), (372, 408)]],
    [[(274, 460), (282, 418), (318, 399), (382, 397), (424, 412), (434, 460)]],
)
CHAIN_WIDTH = 30


def chain_masks():
    return stroke_mask(*DRAG_CHAIN, CHAIN_WIDTH), stroke_mask(*TAUT_CHAIN, CHAIN_WIDTH)


# ───────────────────────────── What each move is ─────────────────────────────
#
# grid: the sheet's panels. crop: the part of the cel each panel shows (x0, y0, x1, y1), 3:2. first/last: the older
# painting in the first/last panel (None: painted). plate: the picture the panels between are painted over.
# action: the polygon the move can reach (cel pixels); only there can a painted panel change the cel. times: when
# each cel of the move starts, in seconds from the start of the move; the older painting it ends on follows at `end`.
# mids: a second sheet (`mechanic_mid_<move>`) draws the moment between each two keys, painted from those two alone.
MOVES = {
    "chain": dict(grid=(3, 3), crop=(100, 80, 670, 460), first="drag", last="taut", plate="chain",
                  action=[(268, 140), (414, 140), (540, 262), (540, 440), (476, 460), (230, 460), (246, 330)]),
    "springs": dict(grid=(2, 2), crop=(0, 0, 690, 460), first=None, last="springs", plate="springs", mids=True,
                    sleeve=[(0, 0), (250, 0), (225, 100), (130, 134), (0, 150)],
                    action=[(0, 0), (215, 0), (262, 132), (440, 160), (470, 460), (0, 460)]),
    "scrap": dict(grid=(2, 2), crop=(0, 0, 690, 460), first=None, last="scrap", plate="scrap", mids=True,
                  sleeve=[(0, 0), (250, 0), (225, 100), (130, 134), (0, 150)],
                  action=[(0, 0), (215, 0), (262, 150), (360, 190), (372, 380), (300, 460), (0, 460)]),
    "invoice": dict(grid=(2, 2), crop=(0, 100, 540, 460), first=None, last="invoice", plate="invoice", mids=True,
                    action=[(0, 118), (152, 112), (246, 196), (326, 296), (334, 384), (200, 404), (0, 414)]),
}
GUIDE = (1536, 1024)
MID_GRID = (3, 3)  # three rows of [key, drawing between, next key]
GREY = 128.0


def lab(image):
    return cv2.cvtColor(np.ascontiguousarray(np.clip(image, 0, 255) / 255).astype(np.float32), cv2.COLOR_RGB2Lab)


def match_colours(image, painted, true, pick):
    """Takes the painter's drift in colour, measured between `painted` and `true` where `pick`, out of `image`."""
    pick = pick > .5
    src, dst = lab(painted)[pick], lab(true)[pick]
    gain = np.clip(dst.std(0) / np.maximum(src.std(0), 1e-3), .85, 1.18)
    out = (lab(image) - src.mean(0)) * gain + dst.mean(0)
    return np.clip(cv2.cvtColor(out.astype(np.float32), cv2.COLOR_Lab2RGB) * 255, 0, 255)


def register(moving, fixed, still):
    """`moving` laid on `fixed` by the affine map measured where `still` (what does not move)."""
    a = cv2.cvtColor(np.clip(fixed, 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    b = cv2.cvtColor(np.clip(moving, 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    warp = np.eye(2, 3, dtype=np.float32)
    criteria = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-5)
    try:
        _, warp = cv2.findTransformECC(a, b, warp, cv2.MOTION_AFFINE, criteria, (still > .5).astype(np.uint8), 5)
    except cv2.error:
        print("  ! registration failed, panel left where it was painted")
    h, w = fixed.shape[:2]
    return cv2.warpAffine(moving, warp, (w, h), flags=cv2.INTER_CUBIC + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE), warp


def changed(a, b, threshold, within, close=7, grow=3, blur=1.5, least=60):
    """Where `a` differs from `b` (colour distance in Lab), inside `within`, as a soft mask without specks."""
    d = np.linalg.norm(lab(a) - lab(b), axis=2)
    d = cv2.GaussianBlur(d, (0, 0), 1.2)
    m = ((d > threshold) & (within > .5)).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close, close)))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    keep = np.zeros(count, bool)
    keep[1:] = stats[1:, cv2.CC_STAT_AREA] >= least
    m = keep[labels].astype(np.float32)
    return soft(m, grow, blur) * soft(within, 0, 0)


def polygon(points):
    return stroke_mask([], [points], 1)


def filled(image, hole, donor, donor_busy):
    """`image` with `hole` filled from `donor` where the donor shows the wall, and inpainted where it does not."""
    take = soft(hole, 4, 0) * (1 - soft(donor_busy, 2, 0))
    left = (soft(hole, 4, 0) - take) > .5
    out = image * (1 - take[..., None]) + donor * take[..., None]
    if left.any():
        out = cv2.inpaint(np.clip(out, 0, 255).astype(np.uint8), left.astype(np.uint8) * 255, 9, cv2.INPAINT_TELEA).astype(np.float32)
    edge = soft(hole, 6, 3)[..., None]
    return image * (1 - edge) + out * edge


def plate(name):
    """The painting a move is painted over, with what moves taken out: the retouch `mechanic_plate_<name>` laid on the
    older painting where it changed it, inside the move's reach. Falls back on filling the chain from its twin."""
    cels = painting()
    pose = next(p for p, n in PLATED.items() if n == name)
    key = cels[pose]
    reach = soft(polygon(MOVES[name]["action"]), 10, 0)
    path = RAW / f"mechanic_plate_{name}.png"
    if not path.exists():
        drag_m, taut_m = chain_masks()
        print(f"  ! {path.name} missing: chain filled from its twin")
        return filled(key, taut_m, cels["drag"], drag_m)
    retouch = cv2.resize(np.asarray(Image.open(path).convert("RGB")).astype(np.float32), (W, H), interpolation=cv2.INTER_AREA)
    still = 1 - reach
    retouch, _ = register(retouch, key, still)
    retouch = match_colours(retouch, retouch, key, still)
    m = changed(retouch, key, 9, reach, close=11, grow=7, blur=3, least=200)[..., None]
    return key * (1 - m) + retouch * m


# ───────────────────────────── Guides ─────────────────────────────

def panel_box(grid, i):
    """Where panel `i` sits on a sheet of `grid` (cols, rows): a 3:2 panel inside its cell, between magenta bands."""
    cols, rows = grid
    cw, ch = GUIDE[0] / cols, GUIDE[1] / rows
    pw = round(cw * .94)
    ph = round(pw * 2 / 3)
    x = round((i % cols) * cw + (cw - pw) / 2)
    y = round((i // cols) * ch + (ch - ph) / 2)
    return x, y, pw, ph


def cropped(image, move):
    x0, y0, x1, y1 = MOVES[move]["crop"]
    return image[y0:y1, x0:x1]


def guide_panels(move):
    spec = MOVES[move]
    cels = painting()
    base = plate(spec["plate"])
    count = spec["grid"][0] * spec["grid"][1]
    panels = [base] * count
    if spec["first"]:
        panels[0] = cels[spec["first"]]
    panels[-1] = cels[spec["last"]]
    return panels, base


def write_sheet(panels, grid, move, path):
    sheet = np.zeros((GUIDE[1], GUIDE[0], 3), np.float32) + MAGENTA
    for i, panel in enumerate(panels):
        x, y, pw, ph = panel_box(grid, i)
        sheet[y:y + ph, x:x + pw] = cv2.resize(cropped(panel, move), (pw, ph), interpolation=cv2.INTER_AREA)
    save(sheet, path)


def write_guide(move):
    panels, _ = guide_panels(move)
    write_sheet(panels, MOVES[move]["grid"], move, RAW / f"mechanic_guide_{move}.png")


def write_mid_guide(move):
    """Each row: a painted key, the plate, the next key. The painter draws the moment halfway between, in the middle."""
    cels = painting()
    keys, base = painted_keys(move)
    keys = keys + [cels[MOVES[move]["last"]]]
    panels = []
    for k in range(3):
        panels += [keys[k], base, keys[k + 1]]
    write_sheet(panels, MID_GRID, move, RAW / f"mechanic_guide_{move}_mid.png")


def write_last_guide(move):
    """The drawing between the last painted key and the painting, painted again from those two alone:
    [last key, plate, painting, painting] (`mechanic_last_<move>`), where the 3 x 3 sheet's came out off the path."""
    cels = painting()
    keys, base = painted_keys(move)
    end = cels[MOVES[move]["last"]]
    write_sheet([keys[-1], base, end, end], (2, 2), move, RAW / f"mechanic_guide_{move}_last.png")


# ───────────────────────────── Bake ─────────────────────────────

def painted_panels(name, grid, move):
    """Every panel of the painted sheet `name`, back at the size of the move's crop."""
    image = Image.open(RAW / f"{name}.png").convert("RGB")
    if image.size != GUIDE:
        image = image.resize(GUIDE, Image.LANCZOS)
    art = np.asarray(image).astype(np.float32)
    x0, y0, x1, y1 = MOVES[move]["crop"]
    out = []
    for i in range(grid[0] * grid[1]):
        x, y, pw, ph = panel_box(grid, i)
        # Two pixels in from each edge, so the magenta band never bleeds into the panel; the registration then
        # takes the panel back to its exact size.
        out.append(cv2.resize(art[y + 2:y + ph - 2, x + 2:x + pw - 2], (x1 - x0, y1 - y0), interpolation=cv2.INTER_CUBIC))
    return out


def crispen(image, amount=.45):
    """The panels are drawn a little smaller than the cel: bring their line back to the painting's crispness."""
    blur = cv2.GaussianBlur(image, (0, 0), 1.1)
    return np.clip(image + amount * (image - blur), 0, 255)


def keyed_cel(move, panel, base, label, threshold=14, sharpen=.45):
    """One painted panel as a whole cel: what the painter added to the plate, laid on the full-size plate."""
    x0, y0, x1, y1 = MOVES[move]["crop"]
    reach = polygon(MOVES[move]["action"])
    ref = base[y0:y1, x0:x1]
    reach_c = reach[y0:y1, x0:x1]
    still = 1 - soft(reach_c, 12, 0)
    laid, warp = register(panel, ref, still)
    laid = match_colours(laid, laid, ref, still)
    laid = crispen(laid, sharpen)
    m = changed(laid, ref, threshold, reach_c)
    print(f"  {move} {label}: drift {warp[0, 2]:+.1f},{warp[1, 2]:+.1f} scale {warp[0, 0]:.3f}, painted {m.mean():.3f}")
    cel = base.copy()
    cel[y0:y1, x0:x1] = ref * (1 - m[..., None]) + laid * m[..., None]
    return cel


def painted_keys(move):
    """The painted panels of a move's sheet, each as a whole cel, and the plate they were painted over."""
    spec = MOVES[move]
    _, base = guide_panels(move)
    # A retouch of the sheet (`mechanic_move_<move>_fix`) is read in its place when there is one.
    name = f"mechanic_move_{move}_fix" if (RAW / f"mechanic_move_{move}_fix.png").exists() else f"mechanic_move_{move}"
    panels = painted_panels(name, spec["grid"], move)
    first = 1 if spec["first"] else 0
    return [keyed_cel(move, panels[i], base, f"panel {i + 1}") for i in range(first, len(panels) - 1)], base


def bake_move(move, contact):
    spec = MOVES[move]
    cels = painting()
    keys, base = painted_keys(move)
    out = []
    if spec["first"]:
        # Outside the chain's reach the background goes from the one painting to the other along the move.
        start, end = cels[spec["first"]], cels[spec["last"]]
        rim = soft(polygon(spec["action"]), 10, 6)[..., None]
        for k, cel in enumerate(keys):
            t = (k + 1) / (len(keys) + 1)
            out.append(cel * rim + ((1 - t) * start + t * end) * (1 - rim))
    else:
        mid_sheet = RAW / f"mechanic_mid_{move}.png"
        mids = [None] * len(keys)
        if spec.get("mids") and mid_sheet.exists():
            panels = painted_panels(mid_sheet.stem, MID_GRID, move)
            # A drawing between two others is thinner in the sheet than the keys: sharpen it a little more.
            mids = [keyed_cel(move, panels[3 * k + 1], base, f"mid {k + 1}", sharpen=.7) for k in range(len(keys))]
            last = RAW / f"mechanic_last_{move}.png"
            if last.exists():
                mids[-1] = keyed_cel(move, painted_panels(last.stem, (2, 2), move)[1], base, "last mid")
                if spec.get("sleeve"):
                    # Drawn again, the rolled sleeve comes back big and low; the last key's, higher, stays.
                    m = soft(polygon(spec["sleeve"]), 0, 9)[..., None]
                    mids[-1] = mids[-1] * (1 - m) + keys[-1] * m
        elif spec.get("mids"):
            print(f"  - {move}: no drawings between the keys yet")
        for key, mid in zip(keys, mids):
            out.append(key)
            if mid is not None:
                out.append(mid)
    if contact:
        contact.mkdir(parents=True, exist_ok=True)
        for i, cel in enumerate(out):
            save(cel, contact / f"{move}_{i:02d}.png")
    return out


def bake(contact):
    rows = {}
    for move in MOVES:
        if not (RAW / f"mechanic_move_{move}.png").exists():
            print(f"  - {move}: no painted sheet yet")
            continue
        rows[move] = bake_move(move, contact)
    if not rows:
        return
    columns = max(len(r) for r in rows.values())
    atlas = np.zeros((len(rows) * H, columns * W, 3), np.float32)
    layout = {"cellW": W, "cellH": H, "moves": {}}
    for r, (move, cels) in enumerate(rows.items()):
        for c, cel in enumerate(cels):
            atlas[r * H:(r + 1) * H, c * W:(c + 1) * W] = cel
        layout["moves"][move] = {"row": r, "cels": len(cels), "times": TIMES[move], "end": ENDS[move]}
        assert len(TIMES[move]) == len(cels), f"{move}: {len(cels)} cels for {len(TIMES[move])} times"
    Image.fromarray(np.clip(atlas, 0, 255).astype(np.uint8), "RGB").save(OUT, "WEBP", quality=80, method=6)
    print("✓", OUT.relative_to(ROOT), f"{atlas.shape[1]}x{atlas.shape[0]}", f"{OUT.stat().st_size // 1024} KB")
    LAYOUT.write_text(json.dumps(layout, indent=2) + "\n")
    print("✓", LAYOUT.relative_to(ROOT))


# When each cel of a move starts, in seconds from the start of the move; the older painting follows at the end
# (the chain: from CHAIN_START, the taut painting at 1.08 s, CHAIN_STILL + CHAIN_SETTLE in the scene; the gifts:
# from the hand-over, the painting at .79 s; the pencil: from the pencil going down, the painting at .55 s).
TIMES = {
    "chain": [.10, .22, .34, .46, .58, .72, .90],
    "springs": [0, .14, .27, .40, .53, .66],
    "scrap": [0, .14, .27, .40, .53, .66],
    "invoice": [0, .09, .18, .27, .36, .45],
}
ENDS = {"chain": 1.08, "springs": .79, "scrap": .79, "invoice": .55}


def main():
    args = sys.argv[1:]
    if args and args[0] == "plates-in":
        cels = painting()
        for pose in PLATED:
            big = cv2.resize(cels[pose], (1536, 1024), interpolation=cv2.INTER_LANCZOS4)
            save(big, RAW / f"mechanic_visit_{pose}.png")
        return
    if args and args[0] == "plates":
        out = Path(args[1])
        out.mkdir(parents=True, exist_ok=True)
        for name in PLATED.values():
            save(plate(name), out / f"plate_{name}.png")
        return
    if args and args[0] == "guides":
        for move in (args[1:] or MOVES):
            write_guide(move)
        return
    if args and args[0] == "last-guides":
        for move in args[1:]:
            write_last_guide(move)
        return
    if args and args[0] == "mid-guides":
        for move in (args[1:] or [m for m in MOVES if MOVES[m].get("mids")]):
            write_mid_guide(move)
        return
    contact = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
    bake(contact)


if __name__ == "__main__":
    main()
