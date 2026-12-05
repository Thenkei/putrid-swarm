"""Bake the painted moves the yard's devices force on the infected.

    python tools/infected-moves.py [move ...] [--sheet DIR]

Needs the Python of tools/gait-inbetween.py (NumPy, Pillow, OpenCV contrib), whose keying, cutting, palette
matching and optical-flow in-betweens it reuses.

Moves:
  chief   The Chief caught in a floodlight (`move_boss_chief_<posture>_<view>`): his walk sheet repainted above the
          belt, legs kept, once shading his eyes with the shield hanging (`exposed`) and once halfway (`raise`).
          Each key is laid on the key of his walk it was painted over by its legs and boots, so that the three
          postures stand on the same strides, and the cycle is filled at the phases of his walk
          (`keys` in src/render/mob-cycles/chief.json). Writes mob_gait_chief_<posture>, laid out like his walk atlas.

Writes the cels at twice their size to art/cels/moves/, the atlases to public/assets/sprites/ with their entries in
public/assets/manifest.json, and what the game reads of them to src/render/infected-moves.json.
`--sheet DIR` saves a contact sheet per move to look it over.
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
OUT = ROOT / "art/cels/moves"
SPRITES = ROOT / "public/assets/sprites"
MANIFEST = ROOT / "public/assets/manifest.json"
LAYOUT = ROOT / "src/render/infected-moves.json"
GAITS = json.loads((ROOT / "src/render/mob-gaits.json").read_text())

_spec = importlib.util.spec_from_file_location("gait_inbetween", ROOT / "tools/gait-inbetween.py")
gait = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gait)

VIEWS = ("front", "back")


def overlap(a, b):
    return float(np.minimum(a, b).sum() / max(np.maximum(a, b).sum(), 1.0))


def lay(figure, scale, left, top, width=gait.W, height=gait.H):
    """A straight-alpha figure resized and laid, premultiplied, on an empty cel at an integer place."""
    premultiplied = figure.copy()
    premultiplied[..., :3] *= premultiplied[..., 3:] / 255
    size = (max(1, round(figure.shape[1] * scale)), max(1, round(figure.shape[0] * scale)))
    small = cv2.resize(premultiplied, size, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    cel = np.zeros((height, width, 4), np.float32)
    x0, y0 = max(0, left), max(0, top)
    x1, y1 = min(width, left + size[0]), min(height, top + size[1])
    if x1 <= x0 or y1 <= y0:
        return cel
    cel[y0:y1, x0:x1] = small[y0 - top:y1 - top, x0 - left:x1 - left]
    return np.clip(cel, 0, 255)


def search(score, around, reach, step):
    """The best integer offset by `score` within `reach` of `around`, coarse then fine."""
    best = max(((score(around[0] + dx, around[1] + dy), (around[0] + dx, around[1] + dy))
                for dx in range(-reach[0], reach[0] + 1, step) for dy in range(-reach[1], reach[1] + 1, step)))[1]
    if step > 1:
        best = max(((score(best[0] + dx, best[1] + dy), (best[0] + dx, best[1] + dy))
                    for dx in range(-step, step + 1) for dy in range(-step, step + 1)))[1]
    return best


def premultiplied(cel):
    out = cel.astype(np.float32)
    out[..., :3] *= out[..., 3:] / 255
    return out


def fill(cels, phases, frames, order=None):
    """The cels of a cycle from its placed keys (premultiplied), as gait-inbetween.bake fills them."""
    count = len(cels)
    order = order or list(range(count))
    flows = [(gait.flow(cels[i], cels[(i + 1) % count]), gait.flow(cels[(i + 1) % count], cels[i])) for i in range(count)]
    out, held = [], []
    for frame in range(frames):
        phase = frame / frames
        after = next((i for i, at in enumerate(phases) if at > phase), count)
        i = after - 1
        start, end = phases[i], phases[after] if after < count else 1.0
        t = (phase - start) / (end - start)
        a, b = cels[i], cels[(i + 1) % count]
        if t < 0.02 or t > 0.98:
            out.append(a if t < 0.5 else b)
            continue
        cel, whole, (kept, rip) = gait.inbetween(a, b, *flows[i], t)
        if not whole:
            held.append(f"{frame} (keys {order[i]}→{order[(i + 1) % count]}, limbs ×{kept:.2f}, torn {rip:.3f})")
            cel = gait.nudge(a, b, *flows[i], t)
        out.append(gait.ground(cel))
    return out, held


def atlas(name, views, width, height):
    """Lays two views of 16 cels (at twice the size) out like a gait atlas and writes it with its manifest entry."""
    frames, columns = GAITS["frames"], GAITS["columns"]
    rows = (2 * frames + columns - 1) // columns
    sheet = Image.new("RGBA", (columns * width, rows * height))
    for v, cels in enumerate(views):
        for i, cel in enumerate(cels):
            index = v * frames + i
            small = Image.fromarray(cel, "RGBA").resize((width, height), Image.LANCZOS)
            sheet.paste(small, (index % columns * width, index // columns * height))
    sheet.save(SPRITES / f"{name}.webp", quality=88, method=6)
    manifest = json.loads(MANIFEST.read_text())
    manifest[name] = {"file": f"sprites/{name}.webp", "w": sheet.width, "h": sheet.height}
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    print(f"✓ {name}: {sheet.width}x{sheet.height}")


def contact(rows, path):
    gait.contact_sheet(rows, path)


# ───────────────────────────── The Chief in the light ─────────────────────────────

CHIEF_POSTURES = ("raise", "exposed")


def cells(path, cols, rows, grid=None):
    """The figures of a sheet as gait-inbetween.cut_keys cuts them, with where each crop sits on the sheet, and the
    grid of cells it was cut along (`grid` cuts another sheet along the same lines)."""
    sheet = gait.keyed(path)
    if grid is None:
        solid = sheet[..., 3] > gait.SOLID
        height, width = solid.shape
        xs = [0] + [gait.find_cut(solid.sum(0), width * c / cols, width * 0.1) for c in range(1, cols)] + [width]
        ys = [0] + [gait.find_cut(solid.sum(1), height * r / rows, height * 0.12) for r in range(1, rows)] + [height]
        grid = (xs, ys)
    xs, ys = grid
    out = []
    for r in range(rows):
        for c in range(cols):
            cell = sheet[ys[r]:ys[r + 1], xs[c]:xs[c + 1]].copy()
            cell[..., 3] *= gait.main_figure(cell[..., 3])
            filled = np.argwhere(cell[..., 3] > gait.SOLID)
            (top, left), (bottom, right) = filled.min(0), filled.max(0) + 1
            out.append((cell[top:bottom, left:right], xs[c] + left, ys[r] + top))
    return out, grid


def boots(cel, share=0.13):
    """The alpha of the lowest rows of the ink: the boots on the ground."""
    rows = np.flatnonzero((cel[..., 3] > gait.SOLID).any(1))
    top = rows.max() - round(share * (rows.max() - rows.min()))
    out = np.zeros_like(cel[..., 3])
    out[top:rows.max() + 1] = cel[top:rows.max() + 1, :, 3]
    return out, top


def chief(sheet_dir):
    profile = json.loads((ROOT / "src/render/mob-cycles/chief.json").read_text())
    phases = profile["keys"]
    order = list(range(len(phases)))
    rows = {posture: [] for posture in CHIEF_POSTURES}
    baked = {posture: [] for posture in CHIEF_POSTURES}
    for view in VIEWS:
        older, older_scale = gait.older_poses("boss_chief", view)
        # His walk as gait-inbetween bakes it: where each key of its sheet lands on its cel is where the same spot
        # of a repainted sheet lands, the painter having kept the legs in place.
        walk_sheet = RAW / f"gait_boss_chief_{view}.png"
        walk, grid = cells(walk_sheet, 4, 2)
        walk_keys = gait.match_palette([k for k, _, _ in walk], older)
        area = np.mean([(k[..., 3] > gait.SOLID).sum() for k in walk_keys])
        wanted = np.mean([(f[..., 3] > gait.SOLID).sum() for f in older]) * older_scale ** 2
        scale = gait.SCALE * (wanted / area) ** 0.5
        _, placed, _ = gait.bake(walk_sheet, phases, order, older, older_scale, "trunk")
        placed = [premultiplied(cel) for cel in placed]
        origins = []
        for key, (crop, x0, y0) in zip(walk_keys, walk):
            centre = gait.trunk_centre(key, False)
            size = (round(crop.shape[1] * scale), round(crop.shape[0] * scale))
            # gait.place: the trunk on the centre line, the lowest ink on the ground line.
            origins.append((gait.W / 2 - centre * scale - x0 * scale, gait.GROUND - size[1] - y0 * scale))
        for posture in CHIEF_POSTURES:
            source = RAW / f"move_boss_chief_{posture}_{view}.png"
            if not source.exists():
                print(f"- chief {posture} {view}: no sheet at {source.relative_to(ROOT)}")
                return
            painted, _ = cells(source, 4, 2, grid)
            # Coloured after the walk's own keys, so that his coat does not change when the light catches him.
            keys = gait.match_palette([k for k, _, _ in painted], walk_keys)
            cels, moved = [], []
            for key, (_, x0, y0), walk_cel, (ox, oy) in zip(keys, painted, placed, origins):
                start = (round(ox + x0 * scale), round(oy + y0 * scale))
                low, top = boots(walk_cel)

                def score(x, y, key=key, low=low, top=top):
                    cel = lay(key, scale, x, y)
                    band = np.zeros_like(cel[..., 3])
                    band[top:] = cel[top:, :, 3]
                    return overlap(band, low)

                x, y = search(score, start, (6, 4), 1)
                cels.append(lay(key, scale, x, y))
                moved.append((x - start[0], y - start[1], round(score(x, y), 2)))
            print(f"  chief {posture} {view}: keys laid on the walk's boots (shift, boot overlap) {moved}")
            out, held = fill(cels, phases, GAITS["frames"], order)
            if held:
                print(f"  chief {posture} {view}: leaning on a key at cel {', '.join(held)}")
            out = [gait.unpremultiply(cel) for cel in out]
            OUT.mkdir(parents=True, exist_ok=True)
            Image.fromarray(np.concatenate(out, axis=1), "RGBA").save(OUT / f"chief_{posture}_{view}.png")
            baked[posture].append(out)
            rows[posture] += [[gait.unpremultiply(c) for c in placed], [gait.unpremultiply(c) for c in cels], out[:8], out[8:]]
    for posture in CHIEF_POSTURES:
        atlas(f"mob_gait_chief_{posture}", baked[posture], GAITS["cellWidth"], GAITS["cellHeight"])
        if sheet_dir:
            contact(rows[posture], sheet_dir / f"chief_{posture}.png")
    write_layout({"chief": {"postures": list(CHIEF_POSTURES)}})


# ───────────────────────────── The deer's vault ─────────────────────────────

# The vault starts on the gallop cel whose hind feet have just landed far under the belly and ends on the one whose
# forefeet land: the gallop runs into the first and out of the second (src/render/infected-moves.ts).
VAULT_FROM, VAULT_TO = 6, 0
GUIDE_CELL = (384, 512)
GUIDE_GROUND = 480
GUIDE_SCALE = 1.5  # a baked cel is twice the atlas size: on the guide, three times


def gait_cel(kind, view, index):
    """A cel of a character's baked gait strip (art/cels/gait), at twice the atlas size, straight RGBA floats."""
    strip = np.asarray(Image.open(ROOT / f"art/cels/gait/{kind}_{view}.png").convert("RGBA")).astype(np.float32)
    width = strip.shape[1] // GAITS["frames"]
    return strip[:, index * width:(index + 1) * width].copy()


def guide_sheet(path, kept, scale=GUIDE_SCALE):
    """A 4x2 sheet on magenta with the cels of `kept` ({frame: cel}) standing on its ground row, the rest empty."""
    cw, ch = GUIDE_CELL
    sheet = np.zeros((2 * ch, 4 * cw, 3), np.float32)
    sheet[...] = (255, 0, 255)
    for frame, cel in kept.items():
        r, c = divmod(frame, 4)
        ys, xs = np.nonzero(cel[..., 3] > gait.SOLID)
        crop = cel[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        crop = cv2.resize(premultiplied(crop), (round(crop.shape[1] * scale), round(crop.shape[0] * scale)), interpolation=cv2.INTER_CUBIC)
        crop = np.clip(gait.unpremultiply(crop).astype(np.float32), 0, 255)
        left = c * cw + (cw - crop.shape[1]) // 2
        top = r * ch + GUIDE_GROUND - crop.shape[0]
        alpha = crop[..., 3:] / 255
        region = sheet[top:top + crop.shape[0], left:left + crop.shape[1]]
        region[...] = crop[..., :3] * alpha + region * (1 - alpha)
    Image.fromarray(sheet.astype(np.uint8), "RGB").save(path)
    print(f"✓ {path.relative_to(ROOT)}")


# ───────────────────────────── Crawling under a log ─────────────────────────────

CRAWLERS = ("runner", "dog")
# The cel of the run the crawler goes down from and gets back up into.
CRAWL_RUN_CEL = 0
# The older crawl paintings (defense_crawl): cells of 216x148, rows runner front, runner back, dog front, dog back,
# columns kneel, crawlLeft, crawlGather, crawlRight; a standing height there is 128 pixels.
CRAWL_SHEET_CELL = (216, 148)
CRAWL_SHEET_HEIGHT = 128
CRAWL_GUIDE_SCALE = 1.1


def older_crawl(kind, view, column=1):
    """An older crawl painting, at the scale of a baked gait cel (twice the atlas, a standing height of 2 x inkHeight)."""
    sheet = np.asarray(Image.open(SPRITES / "defense_crawl.webp").convert("RGBA")).astype(np.float32)
    cw, ch = CRAWL_SHEET_CELL
    row = (2 if kind == "dog" else 0) + (0 if view == "front" else 1)
    cel = sheet[row * ch:(row + 1) * ch, column * cw:(column + 1) * cw]
    factor = gait.SCALE * GAITS["inkHeight"] / CRAWL_SHEET_HEIGHT
    big = cv2.resize(premultiplied(cel), (round(cw * factor), round(ch * factor)), interpolation=cv2.INTER_CUBIC)
    return gait.unpremultiply(big).astype(np.float32)


# Midpoint of the supporting limbs in the older crawl painting the cycle starts from (column 1 of CRAWL_CONTACTS in
# src/render/infected.ts), in its 216x148 cell: the game stands that point on the ground, not the lowest ink.
CRAWL_CONTACT = {("runner", "front"): (107, 132), ("runner", "back"): (97, 124), ("dog", "front"): (112, 129), ("dog", "back"): (102, 116)}


def crawl_mount(kind, view, wide):
    """How far to move a crawl cel (in standing heights, as `crawlMount` in infected.ts) so that the supporting limbs
    of the older painting, laid as the bake lays it, stand on the ground point rather than its lowest ink."""
    full = older_crawl(kind, view)
    ys, xs = np.nonzero(full[..., 3] > gait.SOLID)
    factor = gait.SCALE * GAITS["inkHeight"] / CRAWL_SHEET_HEIGHT
    x, y = CRAWL_CONTACT[(kind, view)]
    left = round((wide - (xs.max() - xs.min() + 1)) / 2)
    at_x, at_y = left + x * factor - xs.min(), gait.GROUND - (ys.max() + 1 - y * factor)
    unit = gait.SCALE * GAITS["inkHeight"]
    return [round((wide / 2 - at_x) / unit, 4), round((gait.GROUND - at_y) / unit, 4)]


def guides():
    for view in VIEWS:
        guide_sheet(RAW / f"move_guide_deer_vault_{view}.png", {0: gait_cel("deer", view, VAULT_FROM), 7: gait_cel("deer", view, VAULT_TO)})
        for kind in CRAWLERS:
            crawl, run = older_crawl(kind, view), gait_cel(kind, view, CRAWL_RUN_CEL)
            # A crawler is long and low: it goes on the guide smaller than a leaping deer.
            guide_sheet(RAW / f"move_guide_{kind}_crawl_{view}.png", {0: crawl}, CRAWL_GUIDE_SCALE)
            guide_sheet(RAW / f"move_guide_{kind}_duck_{view}.png", {0: run, 3: crawl, 4: crawl, 7: run}, CRAWL_GUIDE_SCALE)
        for kind in FLINCHERS:
            guide_sheet(RAW / f"move_guide_{kind}_flinch_{view}.png", {0: gait_cel(kind, view, FLINCH_FROM[0]), 4: gait_cel(kind, view, FLINCH_FROM[1])})
        guide_sheet(RAW / f"move_guide_shambler_file_{view}.png", {0: gait_cel("shambler", view, 0), 4: gait_cel("shambler", view, 0)})
        for kind in STRUGGLERS:
            # A dog, a boar or a deer is long: smaller on the guide so that it fits its cell.
            guide_sheet(RAW / f"move_guide_{kind}_struggle_{view}.png", {0: gait_cel(kind, view, 0)},
                        CRAWL_GUIDE_SCALE if kind in ("dog", "boar", "deer") else GUIDE_SCALE)


def vault(sheet_dir):
    """The deer's leap: the two gallop cels of the guide kept as they are, the six painted keys between them coloured
    like them, sized like them, centred on their mass and set on the ground (the game carries the leap's arc), and
    one in-between drawn along the flow between each two keys: 15 cels, key k on cel 2k (the 16th repeats the last)."""
    views, rows = [], []
    for view in VIEWS:
        source = RAW / f"move_en_deer_vault_{view}.png"
        if not source.exists():
            print(f"- deer vault {view}: no sheet at {source.relative_to(ROOT)}")
            return
        painted, _ = cells(source, 4, 2)
        first, last = gait_cel("deer", view, VAULT_FROM), gait_cel("deer", view, VAULT_TO)
        crop = lambda cel: cel[np.ix_(*(np.flatnonzero((cel[..., 3] > gait.SOLID).any(axis)) for axis in (1, 0)))]
        ends = [crop(first), crop(last)]
        ink = lambda figure: float((figure[..., 3] > gait.SOLID).sum())
        scale = ((ink(ends[0]) + ink(ends[1])) / (ink(painted[0][0]) + ink(painted[7][0]))) ** 0.5
        keys = gait.match_palette([k for k, _, _ in painted[1:7]], ends)
        cels = [premultiplied(first)]
        for key in keys:
            centre = gait.trunk_centre(key, True)
            cels.append(gait.place(key, scale, centre))
        cels.append(premultiplied(last))
        out, held = [], []
        for k in range(7):
            a, b = cels[k], cels[k + 1]
            ab, ba = gait.flow(a, b), gait.flow(b, a)
            cel, whole, (kept, rip) = gait.inbetween(a, b, ab, ba, 0.5)
            if not whole:
                held.append(f"{k}→{k + 1} (limbs ×{kept:.2f}, torn {rip:.3f})")
                cel = gait.nudge(a, b, ab, ba, 0.5)
            out += [a, gait.ground(cel)]
        out += [cels[7], cels[7]]
        print(f"✓ deer vault {view}: scale ×{scale:.3f}" + (f"; leaning on a key between keys {', '.join(held)}" if held else ""))
        out = [gait.unpremultiply(cel) for cel in out]
        OUT.mkdir(parents=True, exist_ok=True)
        Image.fromarray(np.concatenate(out, axis=1), "RGBA").save(OUT / f"deer_vault_{view}.png")
        views.append(out)
        rows += [out[:8], out[8:]]
    atlas("mob_vault_deer", views, GAITS["cellWidth"], GAITS["cellHeight"])
    if sheet_dir:
        contact(rows, sheet_dir / "deer_vault.png")
    write_layout({"vault": {"from": VAULT_FROM / GAITS["frames"], "to": VAULT_TO / GAITS["frames"], "keys": 8}})


# Cels of a crawler's atlas, per view: going down (keys 1-4 of the duck sheet and one in-between per gap), the crawl
# cycle (8 keys, one in-between each), getting up (keys 5-8 of the duck sheet). Each view takes CRAWL_SLOTS cels.
CRAWL_DOWN, CRAWL_CYCLE, CRAWL_UP, CRAWL_SLOTS = 7, 16, 7, 32


def ground_cel(figure, left, width):
    """A straight-alpha figure laid premultiplied on an empty cel `width` wide, its left edge at `left`, its lowest
    ink on the ground line."""
    return lay(figure, 1.0, round(left), gait.GROUND - figure.shape[0], width, gait.H)


def ink_crop(cel):
    ys, xs = np.nonzero(cel[..., 3] > gait.SOLID)
    return cel[ys.min():ys.max() + 1, xs.min():xs.max() + 1], xs.min()


def resized(figure, scale):
    small = cv2.resize(premultiplied(figure), (max(1, round(figure.shape[1] * scale)), max(1, round(figure.shape[0] * scale))),
                       interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    return gait.unpremultiply(small).astype(np.float32)


def run_between(keys):
    """Each key, then the in-between halfway to the next (the last key alone): premultiplied cels."""
    out, held = [], []
    for k in range(len(keys) - 1):
        a, b = keys[k], keys[k + 1]
        ab, ba = gait.flow(a, b), gait.flow(b, a)
        cel, whole, (kept, rip) = gait.inbetween(a, b, ab, ba, 0.5)
        if not whole:
            held.append(f"{k}→{k + 1} (limbs ×{kept:.2f}, torn {rip:.3f})")
            cel = gait.nudge(a, b, ab, ba, 0.5)
        out += [a, gait.ground(cel)]
    return out + [keys[-1]], held


def crawl(sheet_dir):
    wide = GAITS["strikeCellWidth"] * gait.SCALE
    mounts = {}
    for kind in CRAWLERS:
        views, rows = [], []
        for view in VIEWS:
            cycle_path, duck_path = RAW / f"move_en_{kind}_crawl_{view}.png", RAW / f"move_en_{kind}_duck_{view}.png"
            if not cycle_path.exists() or not duck_path.exists():
                print(f"- {kind} crawl {view}: no sheets")
                return
            older, _ = ink_crop(older_crawl(kind, view))
            run, run_left = ink_crop(gait_cel(kind, view, CRAWL_RUN_CEL))
            # The run cel keeps its place on the ground line of a gait cel, centred in the wider cel.
            run_at = (wide - gait.W) / 2 + run_left
            ink = lambda figure: float((figure[..., 3] > gait.SOLID).sum())
            # The older crawl painting stands centred on the cel; the run cel where its gait atlas has it.
            older_at = (wide - older.shape[1]) / 2
            placed = []
            for path, kept in ((cycle_path, {0: (older, older_at)}), (duck_path, {0: (run, run_at), 3: (older, older_at), 4: (older, older_at), 7: (run, run_at)})):
                painted, grid = cells(path, 4, 2)
                rel = [x - grid[0][i % 4] for i, (_, x, _) in enumerate(painted)]
                scale = (sum(ink(f) for f, _ in kept.values()) / sum(ink(painted[i][0]) for i in kept)) ** 0.5
                # Where a painted key goes: shifted as the finished frames of its row were, between the nearest two.
                shift = {i: at - rel[i] * scale for i, (_, at) in kept.items()}
                keys = gait.match_palette([f for f, _, _ in painted], [f for f, _ in kept.values()])
                out = []
                for i in range(8):
                    if i in kept:
                        out.append(ground_cel(kept[i][0], kept[i][1], wide))
                        continue
                    row = [k for k in shift if k // 4 == i // 4] or list(shift)
                    before = max((k for k in row if k < i), default=min(row))
                    after = min((k for k in row if k > i), default=max(row))
                    t = 0 if after == before else (i - before) / (after - before)
                    out.append(ground_cel(resized(keys[i], scale), shift[before] + (shift[after] - shift[before]) * t + 0, wide))
                placed.append(out)
            cycle_keys, duck_keys = placed
            loop, held_cycle = run_between(cycle_keys + [cycle_keys[0]])
            down, held_down = run_between(duck_keys[:4])
            up, held_up = run_between(duck_keys[4:])
            cels = down + loop[:-1] + up
            assert len(cels) == CRAWL_DOWN + CRAWL_CYCLE + CRAWL_UP, len(cels)
            held = held_down + held_cycle + held_up
            print(f"✓ {kind} crawl {view}" + (f"; leaning on a key between keys {', '.join(held)}" if held else ""))
            cels = [gait.unpremultiply(cel) for cel in cels]
            OUT.mkdir(parents=True, exist_ok=True)
            Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"{kind}_crawl_{view}.png")
            views.append(cels)
            rows += [cels[:CRAWL_DOWN], cels[CRAWL_DOWN:CRAWL_DOWN + 8], cels[CRAWL_DOWN + 8:CRAWL_DOWN + 16], cels[CRAWL_DOWN + 16:]]
        width, height, columns = GAITS["strikeCellWidth"], GAITS["cellHeight"], 8
        sheet = Image.new("RGBA", (columns * width, 2 * CRAWL_SLOTS // columns * height))
        for v, cels in enumerate(views):
            for i, cel in enumerate(cels):
                index = v * CRAWL_SLOTS + i
                sheet.paste(Image.fromarray(cel, "RGBA").resize((width, height), Image.LANCZOS), (index % columns * width, index // columns * height))
        name = f"mob_crawl_{kind}"
        sheet.save(SPRITES / f"{name}.webp", quality=88, method=6)
        manifest = json.loads(MANIFEST.read_text())
        manifest[name] = {"file": f"sprites/{name}.webp", "w": sheet.width, "h": sheet.height}
        MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
        print(f"✓ {name}: {sheet.width}x{sheet.height}")
        if sheet_dir:
            contact(rows, sheet_dir / f"{kind}_crawl.png")
        mounts[kind] = {view: crawl_mount(kind, view, wide) for view in VIEWS}
    write_layout({"crawl": {"mount": mounts}})


STRUGGLERS = ("shambler", "runner", "brute", "dog", "boar", "deer")


def struggle(sheet_dir):
    """Per view: the walk cel the net caught it on, the key it stops short on, then the struggle loop (keys 3-8 and
    one in-between per gap, the last leading back into key 3), laid out like a gait atlas."""
    frames = GAITS["frames"]
    for kind in STRUGGLERS:
        views, rows = [], []
        for view in VIEWS:
            path = RAW / f"move_en_{kind}_struggle_{view}.png"
            if not path.exists():
                print(f"- {kind} struggle {view}: no sheet")
                return
            painted, grid = cells(path, 4, 2)
            walk = gait_cel(kind, view, 0)
            kept, kept_left = ink_crop(walk)
            scale = (float((kept[..., 3] > gait.SOLID).sum()) / float((painted[0][0][..., 3] > gait.SOLID).sum())) ** 0.5
            rel = [x - grid[0][i % 4] for i, (_, x, _) in enumerate(painted)]
            shift = kept_left - rel[0] * scale
            keys = gait.match_palette([f for f, _, _ in painted[1:]], [kept])
            placed = [ground_cel(resized(key, scale), shift + rel[i] * scale, gait.W) for i, key in enumerate(keys, start=1)]
            loop, held = run_between(placed[1:] + [placed[1]])
            cels = [premultiplied(walk), placed[0]] + loop[:-1]
            print(f"✓ {kind} struggle {view}" + (f"; leaning on a key between keys {', '.join(held)}" if held else ""))
            cels = [gait.unpremultiply(cel) for cel in cels]
            OUT.mkdir(parents=True, exist_ok=True)
            Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"{kind}_struggle_{view}.png")
            views.append(cels + [np.zeros_like(cels[0])] * (frames - len(cels)))
            rows += [cels[:7], cels[7:]]
        atlas(f"mob_struggle_{kind}", views, GAITS["cellWidth"], GAITS["cellHeight"])
        if sheet_dir:
            contact(rows, sheet_dir / f"{kind}_struggle.png")


# ───────────────────────────── Flinching from a floodlight ─────────────────────────────

FLINCHERS = ("shambler", "runner", "brute")
# The walk cels a flinch starts from, one per foot forward; each row of the sheet holds one and its three keys.
FLINCH_FROM = (0, 8)
FLINCH_KEYS = 3


def held_rows(kind, view, path, froms):
    """A 4x2 sheet whose rows each start on a walk cel (`froms`) kept as it is: per row, that cel and its three
    painted keys, scaled and shifted as the walk cel was on the sheet, standing on the ground. Premultiplied cels."""
    painted, grid = cells(path, 4, 2)
    cels = []
    for r, index in enumerate(froms):
        walk = gait_cel(kind, view, index)
        kept, kept_left = ink_crop(walk)
        row = painted[4 * r:4 * r + 4]
        scale = (float((kept[..., 3] > gait.SOLID).sum()) / float((row[0][0][..., 3] > gait.SOLID).sum())) ** 0.5
        rel = [x - grid[0][i] for i, (_, x, _) in enumerate(row)]
        shift = kept_left - rel[0] * scale
        keys = gait.match_palette([f for f, _, _ in row[1:]], [kept])
        cels.append(premultiplied(walk))
        for i, key in enumerate(keys, start=1):
            cels.append(ground_cel(resized(key, scale), shift + rel[i] * scale, gait.W))
    return cels


def shield_file(sheet_dir):
    """The shamblers of the Chief's file: per view, the walk's first cel and the three keys of their brace, then
    that cel again and the three keys of their turn (profile, three-quarters away, square on)."""
    views, rows = [], []
    for view in VIEWS:
        path = RAW / f"move_en_shambler_file_{view}.png"
        if not path.exists():
            print(f"- shambler file {view}: no sheet")
            return
        cels = [gait.unpremultiply(cel) for cel in held_rows("shambler", view, path, (0, 0))]
        print(f"✓ shambler file {view}")
        OUT.mkdir(parents=True, exist_ok=True)
        Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"shambler_file_{view}.png")
        views.append(cels + [np.zeros_like(cels[0])] * (GAITS["frames"] - len(cels)))
        rows += [cels[:4], cels[4:]]
    atlas("mob_file_shambler", views, GAITS["cellWidth"], GAITS["cellHeight"])
    if sheet_dir:
        contact(rows, sheet_dir / "shambler_file.png")


def flinch(sheet_dir):
    frames = GAITS["frames"]
    for kind in FLINCHERS:
        views, rows = [], []
        for view in VIEWS:
            path = RAW / f"move_en_{kind}_flinch_{view}.png"
            if not path.exists():
                print(f"- {kind} flinch {view}: no sheet")
                return
            cels = held_rows(kind, view, path, FLINCH_FROM)
            print(f"✓ {kind} flinch {view}")
            cels = [gait.unpremultiply(cel) for cel in cels]
            OUT.mkdir(parents=True, exist_ok=True)
            Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"{kind}_flinch_{view}.png")
            views.append(cels + [np.zeros_like(cels[0])] * (frames - len(cels)))
            rows += [cels[:4], cels[4:]]
        atlas(f"mob_flinch_{kind}", views, GAITS["cellWidth"], GAITS["cellHeight"])
        if sheet_dir:
            contact(rows, sheet_dir / f"{kind}_flinch.png")
    write_layout({"flinch": {"from": [i / frames for i in FLINCH_FROM], "keys": FLINCH_KEYS}})


def write_layout(entries):
    layout = json.loads(LAYOUT.read_text()) if LAYOUT.exists() else {}
    layout.update(entries)
    LAYOUT.write_text(json.dumps(layout, indent=2) + "\n")


MOVES = {"chief": chief, "vault": vault, "crawl": crawl, "flinch": flinch, "struggle": struggle, "file": shield_file}


def main():
    args = sys.argv[1:]
    sheet_dir = None
    if "--sheet" in args:
        at = args.index("--sheet")
        sheet_dir = Path(args[at + 1])
        sheet_dir.mkdir(parents=True, exist_ok=True)
        del args[at:at + 2]
    if args[:1] == ["guides"]:
        guides()
        return
    for name in args or MOVES:
        MOVES[name](sheet_dir)


if __name__ == "__main__":
    main()
