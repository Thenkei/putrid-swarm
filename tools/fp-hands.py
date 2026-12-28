#!/usr/bin/env python3
"""The hero's own hands, seen through his eyes: painted gestures for the title desk and the CB set.

    python tools/fp-hands.py refs [sheet …]     guide pictures the painter repaints (art/raw/hands_ref_<sheet>.png)
    python tools/fp-hands.py [desk|radio|stove|shed] [--sheet <dir>]    bakes the painted keys into the gesture atlases

A gesture is a few keys painted on one sheet over a guide that holds the prop exactly where the game
has it (the mug and the joint on the desk, the knob and the microphone on the set), so the keys are
registered on the prop and not on the arm. Between two keys of a sheet the bake draws in-betweens
along the optical flow of their silhouettes (the functions of tools/gait-inbetween.py) and keeps only
those that hold together. The cels land in one atlas per scene (`desk_hands`, `radio_hands_cels`), and
`src/render/fp-hands.json` says, for every cel, where it is in its atlas and where its prop's anchor
is in it, at the scale of the stage.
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
CELS = ROOT / "art/cels/hands"
SPRITES = ROOT / "public/assets/sprites"
MANIFEST = ROOT / "public/assets/manifest.json"
LAYOUT = ROOT / "src/render/fp-hands.json"

_spec = importlib.util.spec_from_file_location("gait_inbetween", ROOT / "tools/gait-inbetween.py")
gait = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gait)

SHEET_W, SHEET_H = 1536, 1024
MAGENTA = (255, 0, 255)

# Sheet pixels per stage pixel. The desk's arms are painted at this scale in their cells.
DESK_SCALE = 1.4


def sprite(name):
    return Image.open(SPRITES / f"{name}.webp").convert("RGBA")


def prop(name, height, mirror=False, angle=0.0):
    """A sprite of the game at `height` sheet pixels, mirrored and turned (radians, clockwise) as the game draws it."""
    art = sprite(name)
    if mirror:
        art = art.transpose(Image.FLIP_LEFT_RIGHT)
    width = round(art.width * height / art.height)
    art = art.resize((width, height), Image.LANCZOS)
    if angle:
        art = art.rotate(-np.degrees(angle), resample=Image.BICUBIC, expand=True)
    return art


# Where each prop sits in every cell of its guide: centre (cell pixels) and the sprite drawn there.
GUIDES = {
    "hands_desk_mug_grasp": {
        "cols": 3, "rows": 1,
        "prop": lambda: prop("desk_mug", round(146 * DESK_SCALE), mirror=True),
        "centre": (150, 330),
    },
    "hands_desk_joint_grasp": {
        "cols": 3, "rows": 1,
        "prop": lambda: prop("desk_joint", round(86 * DESK_SCALE), angle=0.42),
        "centre": (190, 380),
    },
}


# A lift starts on the last key of its grasp: that painting is copied into the first cell of the lift's guide.
LIFTS = {
    "hands_desk_mug_lift": ("hands_desk_mug_grasp", 3, 2),
    "hands_desk_joint_lift": ("hands_desk_joint_grasp", 3, 2),
}


# A key painted between two others: a guide with the earlier key on the left, the later on the right, the
# middle cell empty (sheet, cell of a three-cell sheet).
MIDS = {
    "hands_desk_joint_mid": (("hands_desk_joint_grasp", 2), ("hands_desk_joint_lift", 1)),
    "hands_desk_joint_mid2": (("hands_desk_joint_mid", 1), ("hands_desk_joint_lift", 1)),
}


def write_mid_guide(name):
    width = SHEET_W // 3
    sheet = Image.new("RGB", (SHEET_W, SHEET_H), MAGENTA)
    for slot, (source, cell) in zip((0, 2), MIDS[name]):
        painted = Image.open(RAW / f"{source}.png").convert("RGB")
        sheet.paste(painted.crop((cell * width, 0, (cell + 1) * width, SHEET_H)), (slot * width, 0))
    out = RAW / f"hands_ref_{name.removeprefix('hands_')}.png"
    sheet.save(out)
    print("wrote", out.relative_to(ROOT))


def write_lift_guide(name):
    if name in MIDS:
        return write_mid_guide(name)
    source, cols, cell = LIFTS[name]
    painted = Image.open(RAW / f"{source}.png").convert("RGB")
    width = SHEET_W // cols
    sheet = Image.new("RGB", (SHEET_W, SHEET_H), MAGENTA)
    sheet.paste(painted.crop((cell * width, 0, (cell + 1) * width, SHEET_H)), (0, 0))
    out = RAW / f"hands_ref_{name.removeprefix('hands_')}.png"
    sheet.save(out)
    print("wrote", out.relative_to(ROOT))


# Sheet pixels per plate pixel of the CB set, for the hand on the knob and the hand taking the microphone.
DIAL_SCALE = 0.85
MIC_SCALE = 1.15
# The knob's turn in each key of the dial sheet (radians, clockwise): five holds through the turn, the
# fingers opening at its end, the hand turned back open, and the hand arriving.
DIAL_TURNS = [-0.4, -0.2, 0.0, 0.2, 0.4, 0.4, -0.4, 0.0]


def knob(turn):
    """The knob face as the set draws it: squeezed to 94 % of its width, then turned."""
    art = sprite("radio_tuning_knob")
    size = round(108 * DIAL_SCALE)
    art = art.resize((size, size), Image.LANCZOS).rotate(-np.degrees(turn), resample=Image.BICUBIC, expand=True)
    return art.resize((round(art.width * 0.94), art.height), Image.LANCZOS)


def hanging_mic():
    art = sprite("radio_parts_mic")
    height = round(252 * MIC_SCALE)
    return art.resize((round(art.width * height / art.height), height), Image.LANCZOS)


GUIDES.update({
    "hands_radio_dial": {
        "cols": 4, "rows": 2,
        "cells": [(lambda turn=turn: knob(turn), (140, 150)) for turn in DIAL_TURNS],
    },
    # The microphone hangs from its hook by the top of its sprite; the centre given is the sprite's.
    "hands_radio_mic_right": {
        "cols": 4, "rows": 1,
        "cells": [(hanging_mic, (150, 360))] * 3 + [None],
    },
    "hands_radio_mic_left": {
        "cols": 4, "rows": 1,
        "cells": [(hanging_mic, (234, 360))] * 3 + [None],
    },
})


def write_guide(name):
    if name in LIFTS or name in MIDS:
        return write_lift_guide(name)
    spec = GUIDES[name]
    sheet = Image.new("RGBA", (SHEET_W, SHEET_H), MAGENTA + (255,))
    cw, ch = SHEET_W // spec["cols"], SHEET_H // spec["rows"]
    cells = spec.get("cells") or [(spec["prop"], spec["centre"])] * (spec["cols"] * spec["rows"])
    for i, cell in enumerate(cells):
        if cell is None:
            continue
        make, (cx, cy) = cell
        art = make()
        r, c = divmod(i, spec["cols"])
        sheet.alpha_composite(art, (c * cw + round(cx - art.width / 2), r * ch + round(cy - art.height / 2)))
    out = RAW / f"hands_ref_{name.removeprefix('hands_')}.png"
    sheet.convert("RGB").save(out)
    print("wrote", out.relative_to(ROOT))


# ───────────────────────────── The shed's bench ─────────────────────────────

# In the shed the right hand takes the jump leads and the hammer off the bench. The guide holds, in plate
# pixels of the bench picture (1280 × 853), the thing where it lies, cut from the picture by its difference
# from the bare bench, and in the first cell the open hand the scene reaches in with (`drawArm`: 620 stage
# pixels tall, turned by its lean, its fingertips on the point it reaches for) at a zoom of 1.05.
SHED_ZOOM = 1.05
SHED_LEAN = -0.45
SHED_ARM = 620
# Sheet pixels per plate pixel, and where the fingertips are in a cell.
SHED_SCALE = 1.0
SHED_TIP = (200, 300)
# Where the fingers close (plate pixels), the rectangle of the picture the thing lies in (as `BENCH_ITEMS`
# in src/scenes/shed.ts), and where the open hand's fingertips are when it arrives, just past the grip.
SHED_TAKES = {
    "hammer": {"grip": (843, 528), "box": (628, 438, 344, 166),
               "outline": [(15, 25), (150, 20), (320, 95), (330, 150), (280, 156), (130, 112), (12, 112)]},
    "leads": {"grip": (525, 516), "box": (290, 416, 350, 228),
              "outline": [(90, 12), (250, 18), (342, 70), (338, 150), (322, 188), (240, 194), (200, 210), (36, 210),
                          (14, 170), (26, 136), (88, 118)]},
}
SHED_REACH = (-40, -85)


def bench_item(name):
    """The thing as the bench picture has it, on transparent, the size of the picture."""
    lying = np.asarray(Image.open(ROOT / "public/assets/plates/plate_shed_bench.webp").convert("RGB")).astype(np.float32)
    bare = np.asarray(Image.open(ROOT / "public/assets/plates/plate_shed_bench_bare.webp").convert("RGB")).astype(np.float32)
    x, y, w, h = SHED_TAKES[name]["box"]
    differs = (np.abs(lying - bare).mean(2) > 26).astype(np.uint8)
    # The bare bench is a repaint: it differs a little everywhere. Only what lies within the thing's outline
    # (drawn by eye, pixels of its rectangle) is taken.
    region = np.zeros_like(differs)
    cv2.fillPoly(region, [np.int32([(x + px, y + py) for px, py in SHED_TAKES[name]["outline"]])], 1)
    region &= differs
    region = cv2.morphologyEx(region, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    region = cv2.morphologyEx(region, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(region, connectivity=8)
    keep = np.zeros_like(region)
    for label in range(1, count):
        if stats[label, cv2.CC_STAT_AREA] > 600:
            keep[labels == label] = 1
    alpha = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 0.8) * 255
    return np.dstack([lying, alpha])


def shed_open_hand():
    """The open hand as `drawArm` lays it, on a canvas with its fingertips at the centre (sheet pixels)."""
    art = sprite("desk_hand_open")
    height = round(SHED_ARM / SHED_ZOOM * SHED_SCALE)
    width = round(art.width * height / art.height)
    art = art.resize((width, height), Image.LANCZOS)
    side = 2 * height
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.alpha_composite(art, (round(side / 2 - width * 0.5), round(side / 2 - height * 0.04)))
    return canvas.rotate(-np.degrees(SHED_LEAN), resample=Image.BICUBIC), (side // 2, side // 2)


def shed_cell_origin(name):
    """The plate pixel at the top left of a cell of this thing's sheet."""
    gx, gy = SHED_TAKES[name]["grip"]
    return (gx + SHED_REACH[0] - SHED_TIP[0] / SHED_SCALE, gy + SHED_REACH[1] - SHED_TIP[1] / SHED_SCALE)


def shed_item_layer(name, width, height):
    """The thing where it lies, at sheet scale, on a canvas of a cell's size."""
    ox, oy = shed_cell_origin(name)
    item = bench_item(name)
    scaled = cv2.resize(item, (round(item.shape[1] * SHED_SCALE), round(item.shape[0] * SHED_SCALE)), interpolation=cv2.INTER_AREA)
    layer = np.zeros((height, width, 4), np.float32)
    left, top = round(-ox * SHED_SCALE), round(-oy * SHED_SCALE)
    x0, y0 = max(0, left), max(0, top)
    x1, y1 = min(width, left + scaled.shape[1]), min(height, top + scaled.shape[0])
    layer[y0:y1, x0:x1] = scaled[y0 - top:y1 - top, x0 - left:x1 - left]
    return layer


def write_shed_guide(name):
    thing = name.removeprefix("hands_shed_take_")
    cw = SHEET_W // 3
    sheet = Image.new("RGBA", (SHEET_W, SHEET_H), MAGENTA + (255,))
    item = Image.fromarray(np.clip(shed_item_layer(thing, cw, SHEET_H), 0, 255).astype(np.uint8), "RGBA")
    hand, centre = shed_open_hand()
    for cell in (0, 1):
        sheet.alpha_composite(item, (cell * cw, 0))
    tip = (SHED_TIP[0] - centre[0], SHED_TIP[1] - centre[1])
    first = Image.new("RGBA", (cw, SHEET_H), (0, 0, 0, 0))
    first.alpha_composite(hand.crop((-tip[0], -tip[1], -tip[0] + cw, -tip[1] + SHEET_H)) if tip[0] <= 0 and tip[1] <= 0 else hand, (0, 0))
    sheet.alpha_composite(first, (0, 0))
    out = RAW / f"hands_ref_{name.removeprefix('hands_')}.png"
    sheet.convert("RGB").save(out)
    print("wrote", out.relative_to(ROOT))


# ───────────────────────────── Bake ─────────────────────────────

SOLID = gait.SOLID
_sheets = {}


# A painted arm may run past the edge of its cell (a sleeve reaching toward the lower right): a cell is cut
# this much wider on each side, and keeps the painted parts whose middle lies in it.
MARGIN = 120


def sheet_cell(name, index, cols, rows):
    """One cell of a painted sheet, keyed: float RGBA on transparent, `MARGIN` wider on the left and right than
    the cell, holding every painted part whose middle lies in the cell."""
    if name not in _sheets:
        _sheets[name] = gait.keyed(RAW / f"{name}.png")
    sheet = _sheets[name]
    cw, ch = SHEET_W // cols, SHEET_H // rows
    r, c = divmod(index, cols)
    padded = np.zeros((SHEET_H, SHEET_W + 2 * MARGIN, 4), np.float32)
    padded[:, MARGIN:MARGIN + SHEET_W] = sheet
    cell = padded[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw + 2 * MARGIN].copy()
    count, labels, stats, centroids = cv2.connectedComponentsWithStats((cell[..., 3] > SOLID).astype(np.uint8), connectivity=8)
    keep = np.zeros(cell.shape[:2], bool)
    for label in range(1, count):
        if MARGIN <= centroids[label][0] < MARGIN + cw and stats[label, cv2.CC_STAT_AREA] >= 30:
            keep |= labels == label
    cell[..., 3] *= cv2.dilate(keep.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    # A fingertip painted next to the magenta can come out pinkish: nothing here (skin, cloth, enamel, metal)
    # is both redder and bluer than it is green, so there blue is held under the green.
    r, g, b = cell[..., 0], cell[..., 1], cell[..., 2]
    cast = (b > g) & (r > g + 10)
    cell[..., 2] = np.where(cast, g - 0.25 * np.clip(r - g, 0, None), b).clip(0)
    cell[..., 0] = np.where(cast & (r > g + 40), np.minimum(r, g + 40 + 0.5 * (r - g - 40)), r)
    return cell


def prop_layer(spec_name, index, shape):
    """The guide's prop of one cell as float RGBA on a cell-sized canvas, and its centre."""
    spec = GUIDES[spec_name]
    cells = spec.get("cells") or [(spec["prop"], spec["centre"])] * (spec["cols"] * spec["rows"])
    make, (cx, cy) = cells[index]
    cx += MARGIN
    art = np.asarray(make()).astype(np.float32)
    layer = np.zeros(shape, np.float32)
    h, w = art.shape[:2]
    left, top = round(cx - w / 2), round(cy - h / 2)
    layer[top:top + h, left:left + w] = art
    return layer, (cx, cy)


def shift(img, dx, dy):
    return cv2.warpAffine(img, np.float32([[1, 0, dx], [0, 1, dy]]), (img.shape[1], img.shape[0]), flags=cv2.INTER_LINEAR, borderValue=0)


def align_to_prop(cell, prop, reach=14):
    """The offset that lays the painted prop of a cell over the guide's: the painter keeps it within a few pixels."""
    solid = prop[..., 3] > 220
    best, at = None, (0, 0)
    for dy in range(-reach, reach + 1, 2):
        for dx in range(-14, 15, 2):
            moved = shift(cell, dx, dy)
            diff = np.abs(moved[..., :3] - prop[..., :3]).mean(2)[solid]
            score = float(np.median(diff))
            if best is None or score < best:
                best, at = score, (dx, dy)
    # Refine to the pixel around the best even step.
    cx, cy = at
    for dy in range(cy - 1, cy + 2):
        for dx in range(cx - 1, cx + 2):
            diff = np.abs(shift(cell, dx, dy)[..., :3] - prop[..., :3]).mean(2)[solid]
            score = float(np.median(diff))
            if score < best:
                best, at = score, (dx, dy)
    return at, best


def hand_mask(cell, prop):
    """The painted hand and arm of a cell, told from the prop it holds: what differs from the guide's prop and
    belongs to the figure that reaches in from below."""
    alpha = cell[..., 3] > SOLID
    inside = prop[..., 3] > 30
    diff = np.abs(cell[..., :3] - prop[..., :3]).mean(2)
    different = alpha & (~inside | (diff > 48))
    # A thin rim of painted prop around the guide's is cut off before looking for what joins the arm.
    opened = cv2.morphologyEx(different.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(opened, connectivity=8)
    keep = np.zeros_like(opened)
    bottom = cell.shape[0] * 0.55
    for label in range(1, count):
        top, height = stats[label, cv2.CC_STAT_TOP], stats[label, cv2.CC_STAT_HEIGHT]
        if top + height > bottom and stats[label, cv2.CC_STAT_AREA] > 400:
            keep |= (labels == label).astype(np.uint8)
    # Fingertips are thin: grow back what the opening took, but only over paint that differs from the prop.
    grown = cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))) > 0
    mask = (grown & different) | (keep > 0)
    # Close small holes (hatching inside a finger that happens to match the prop).
    mask = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))) > 0
    return cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 0.8)


def over(top, bottom):
    """Straight-alpha float RGBA `top` over `bottom`."""
    ta, ba = top[..., 3:] / 255, bottom[..., 3:] / 255
    a = ta + ba * (1 - ta)
    rgb = np.divide(top[..., :3] * ta + bottom[..., :3] * ba * (1 - ta), a, out=np.zeros_like(top[..., :3]), where=a > 1e-4)
    return np.dstack([rgb, a * 255])


def with_prop(cell, guide_name, index, hidden=None):
    """A grasp key with the game's own prop in it: the guide's sprite, exactly, with the painted hand laid over it
    where the hand is in front. `hidden` (a mask in cell pixels) is where the prop is behind something of the scene."""
    prop, centre = prop_layer(guide_name, index, cell.shape)
    (dx, dy), score = align_to_prop(cell, prop)
    cell = shift(cell, dx, dy)
    mask = hand_mask(cell, prop)
    hand = cell.copy()
    hand[..., 3] *= mask
    if hidden is not None:
        prop = prop.copy()
        prop[..., 3] *= 1 - hidden
    print(f"   {guide_name}[{index}] prop moved by {dx},{dy} (median difference {score:.1f})")
    return over(hand, prop), hand, centre


def place_key(cel, anchor, scale, canvas, at):
    """The cel resized by `scale` with its `anchor` on the canvas point `at`; float RGBA, premultiplied for the flow."""
    h, w = cel.shape[:2]
    size = (max(1, round(w * scale)), max(1, round(h * scale)))
    pre = cel.copy()
    pre[..., :3] *= pre[..., 3:] / 255
    small = cv2.resize(pre, size, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    out = np.zeros((canvas[1], canvas[0], 4), np.float32)
    left, top = round(at[0] - anchor[0] * scale), round(at[1] - anchor[1] * scale)
    x0, y0 = max(0, left), max(0, top)
    x1, y1 = min(canvas[0], left + size[0]), min(canvas[1], top + size[1])
    out[y0:y1, x0:x1] = small[y0 - top:y1 - top, x0 - left:x1 - left]
    return np.clip(out, 0, 255)


def unpremultiply(cel):
    out = cel.copy()
    a = out[..., 3:] / 255
    out[..., :3] = np.divide(out[..., :3], a, out=np.zeros_like(out[..., :3]), where=a > 1e-3)
    return np.clip(out, 0, 255)


def chain(keys, between):
    """Placed keys and the in-betweens drawn between each pair: `between[i]` cels from key i to key i + 1.
    An in-between that does not hold together is replaced by the nearer key."""
    cels = [keys[0]]
    for i in range(len(keys) - 1):
        a, b = keys[i], keys[i + 1]
        n = between[i]
        if n:
            ab, ba = gait.flow(a, b), gait.flow(b, a)
            for k in range(1, n + 1):
                t = k / (n + 1)
                cel, ok, (kept, rip) = gait.inbetween(a, b, ab, ba, t)
                if not ok:
                    print(f"   in-between {i}->{i + 1} at {t:.2f} given up (kept {kept:.2f}, torn {rip:.3f}): nearer key stands")
                    cel = a if t < 0.5 else b
                cels.append(cel)
        cels.append(b)
    return cels


def bezier(p0, p1, p2, p3, n=16):
    return [tuple(float((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d) for a, b, c, d in zip(p0, p1, p2, p3))
            for t in np.linspace(0, 1, n)]


# The back rim of the ashtray hides the bottom of the resting mug: the outline of what of the mug can be
# seen, as `drawDesk` in src/scenes/desk.ts clips it (stage pixels).
MUG_RECT = (936, 378)
MUG_SEEN = ([MUG_RECT, (1100, 378), (1100, 513), (1087, 513)]
            + bezier((1087, 513), (1081, 513), (1084, 527), (1081, 529))
            + [(1073, 529)]
            + bezier((1073, 529), (1073, 522), (1073, 513), (1067, 513))
            + bezier((1067, 513), (1040, 513), (1000, 522), (1000, 538))
            + [(1000, 545), (936, 545)])
REST = {"mug": (1012, 451), "joint": (1128, 532)}


def mug_hidden(shape, centre):
    """Where, in a desk cell whose mug centre is `centre`, the ashtray hides the mug: outside its seen outline."""
    seen = Image.new("L", (shape[1], shape[0]), 0)
    rx, ry = REST["mug"]
    points = [(centre[0] + (x - rx) * DESK_SCALE, centre[1] + (y - ry) * DESK_SCALE) for x, y in MUG_SEEN]
    from PIL import ImageDraw
    ImageDraw.Draw(seen).polygon(points, fill=255)
    return 1 - cv2.GaussianBlur(np.asarray(seen, np.float32) / 255, (0, 0), 0.7)


def ember_of(cel, above):
    """The glowing tip of the joint in a cel, looked for above the row `above` (the ember is always higher than the
    fingers holding the joint, whose knuckles redden too): the centre of its hot orange, or None."""
    r, g, b, a = (cel[..., i] for i in range(4))
    hot = (a > 100) & (r > 225) & (g < 150) & (b < 80) & (r - g > 100)
    hot[max(0, int(above)):] = False
    if hot.sum() < 6:
        return None
    ys, xs = np.nonzero(hot)
    return [round(float(xs.mean()), 1), round(float(ys.mean()), 1)]


# Atlas pixels per stage pixel for the desk's hands. At the mouth they are drawn about twice as large.
DESK_OUT = 1.1
DESK_CANVAS = (700, 1000)
DESK_AT = (240, 330)
# The desk's keys. Grasp keys are cells of the grasp sheet; lift keys are cells of the lift sheet (its first cell
# is the grasp's last key, painted again: the grasp's own is used). Lift keys are brought back to the size of
# the grasp: what is nearer the eye is the game's scale to give. `anchor` is the prop's centre in the cell.
DESK = {
    "mug": {
        "grasp": "hands_desk_mug_grasp",
        "lift": [("hands_desk_mug_lift", 1, (135, 345), 1.0), ("hands_desk_mug_lift", 2, (143, 395), 0.88)],
        "between": {"grasp": [1, 1], "lift": [2, 2]},
    },
    "joint": {
        "grasp": "hands_desk_joint_grasp",
        # The joint turns upright in the fingers too far for a flow: the keys between are painted. These keys
        # are placed by the knitted cuff, which stays where the grasp's last key has it.
        "lift": [("hands_desk_joint_mid", 1, (170, 377), 1.0), ("hands_desk_joint_mid2", 1, (138, 384), 1.0),
                 ("hands_desk_joint_lift", 1, (152, 387), 1.0)],
        "between": {"grasp": [1, 1], "lift": [1, 0, 0]},
    },
}


def bake_desk(sheet_dir):
    k = DESK_OUT / DESK_SCALE
    gestures, cels = {}, []
    for item, spec in DESK.items():
        print(f"desk {item}")
        guide = spec["grasp"]
        grasp, travel, lifted = [], None, None
        for i in range(3):
            cell = sheet_cell(guide, i, 3, 1)
            cx, cy = GUIDES[guide]["centre"]
            # On the desk the ashtray's rim hides the foot of the mug; once lifted it does not.
            hidden = mug_hidden(cell.shape, (cx + MARGIN, cy)) if item == "mug" else None
            full, hand, centre = with_prop(cell, guide, i, hidden)
            grasp.append(place_key(full, centre, k, DESK_CANVAS, DESK_AT))
            if i == 0:
                travel = place_key(hand, centre, k, DESK_CANVAS, DESK_AT)
            if i == 2:
                whole = with_prop(cell, guide, i)[0] if hidden is not None else full
                lifted = place_key(whole, centre, k, DESK_CANVAS, DESK_AT)
        lift = [lifted] + [place_key(sheet_cell(name, i, 3, 1), (ax + MARGIN, ay), k * size, DESK_CANVAS, DESK_AT)
                           for name, i, (ax, ay), size in spec["lift"]]
        grasp_cels = chain(grasp, spec["between"]["grasp"])
        lift_cels = chain(lift, spec["between"]["lift"])
        base = len(cels)
        cels += [travel] + grasp_cels + lift_cels
        start = base + 1 + len(grasp_cels)
        gestures[item] = {
            "travel": base,
            "grasp": list(range(base + 1, start)),
            # The lift starts on the grasp's last key, with the whole mug: off the desk nothing hides it.
            "lift": list(range(start, start + len(lift_cels))),
        }
    joint = gestures["joint"]
    write_atlas("desk_hands", cels, DESK_AT, DESK_OUT, gestures, embers={*joint["grasp"], *joint["lift"]}, sheet_dir=sheet_dir)


def write_atlas(name, cels, at, scale, gestures, embers=(), sheet_dir=None):
    """Trims every cel to its paint, packs them in rows, writes the atlas and its layout."""
    pieces = []
    for cel in cels:
        straight = unpremultiply(cel)
        solid = np.argwhere(straight[..., 3] > 4)
        (top, left), (bottom, right) = solid.min(0), solid.max(0) + 1
        top, left = max(0, top - 2), max(0, left - 2)
        bottom, right = min(cel.shape[0], bottom + 2), min(cel.shape[1], right + 2)
        piece = straight[top:bottom, left:right]
        entry = {"ax": at[0] - int(left), "ay": at[1] - int(top)}
        # The hand: the middle of the top third of the paint, which is where the hand is on every arm here.
        rows = np.flatnonzero((piece[..., 3] > 127).any(1))
        upper = piece[rows[0]:rows[0] + max(1, (rows[-1] - rows[0]) // 3), :, 3] > 127
        ys, xs = np.nonzero(upper)
        entry["hx"], entry["hy"] = round(float(xs.mean()), 1), round(float(ys.mean() + rows[0]), 1)
        if len(pieces) in embers:
            found = ember_of(piece, entry["ay"] - 8)
            if found:
                entry["ember"] = found
        pieces.append((piece, entry))
    # Shelf packing, rows no wider than WIDTH.
    width = 2048
    x = y = row = 0
    for piece, entry in pieces:
        h, w = piece.shape[:2]
        if x + w > width:
            x, y, row = 0, y + row + 2, 0
        entry.update({"x": x, "y": y, "w": int(w), "h": int(h)})
        x += w + 2
        row = max(row, h)
    atlas = np.zeros((y + row, width, 4), np.uint8)
    for piece, entry in pieces:
        atlas[entry["y"]:entry["y"] + entry["h"], entry["x"]:entry["x"] + entry["w"]] = np.clip(piece, 0, 255).astype(np.uint8)
    used = max(e["x"] + e["w"] for _, e in pieces)
    atlas = atlas[:, :used]
    Image.fromarray(atlas, "RGBA").save(SPRITES / f"{name}.webp", quality=90, method=5)
    print(f"✓ {name}.webp {atlas.shape[1]}x{atlas.shape[0]}, {len(pieces)} cels")
    layout = json.loads(LAYOUT.read_text()) if LAYOUT.exists() else {}
    layout[name] = {"scale": scale, "cels": [{k: e[k] for k in ("x", "y", "w", "h", "ax", "ay", "hx", "hy", "ember") if k in e} for _, e in pieces], **gestures}
    LAYOUT.write_text(json.dumps(layout, indent=1) + "\n")
    # Read the manifest only now: other tools rewrite it too.
    manifest = json.loads(MANIFEST.read_text())
    manifest[name] = {"file": f"sprites/{name}.webp", "w": int(atlas.shape[1]), "h": int(atlas.shape[0])}
    MANIFEST.write_text(json.dumps(manifest, indent=2))
    print(f"✓ registered {name} in public/assets/manifest.json")
    CELS.mkdir(parents=True, exist_ok=True)
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        contact = Image.new("RGBA", (atlas.shape[1], atlas.shape[0]), (90, 70, 60, 255))
        contact.alpha_composite(Image.fromarray(atlas, "RGBA"))
        contact.save(sheet_dir / f"{name}.png")


# ───────────────────────────── The stove's key catch ─────────────────────────────

# The door of the stove scene is laid out in CSS percent of a 720 × 405 box; `tools/stove-catch-refs.mjs`
# captures its catch at twice that size into art/refs/stove-catch/. The guide is a square sheet of four
# cells, each the same region of the door around the catch: the open hand on the hanging key (the last frame
# of the reach), the key alone twice (the painter closes the fingers on it, then pulls it off its string and
# turns it up), and the first frame of the grip.
STOVE_REFS = ROOT / "art/refs/stove-catch"
STOVE_REGION = (300, 85, 320, 320)
STOVE_CELL = 512
STOVE_SCALE = STOVE_CELL / STOVE_REGION[2]
# Where the grip canvas's pivot is on the door at that first frame (CSS px), and its turn.
STOVE_GRIP = (0.499745 * 720, 0.50 * 405)


def stove_ref(name):
    """A reference capture cut to the region and scaled to a cell, RGB on magenta."""
    x, y, w, h = STOVE_REGION
    art = Image.open(STOVE_REFS / f"{name}.png").convert("RGB")
    return art.crop((2 * x, 2 * y, 2 * (x + w), 2 * (y + h))).resize((STOVE_CELL, STOVE_CELL), Image.LANCZOS)


def write_stove_guide():
    sheet = Image.new("RGB", (2 * STOVE_CELL, 2 * STOVE_CELL), MAGENTA)
    for i, name in enumerate(("open", "key", None, "grip")):
        if name:
            r, c = divmod(i, 2)
            sheet.paste(stove_ref(name), (c * STOVE_CELL, r * STOVE_CELL))
    out = RAW / "hands_ref_stove_catch.png"
    sheet.save(out)
    print("wrote", out.relative_to(ROOT))


def stove_cell(index):
    """A painted cell of the catch, keyed: float RGBA, the parts whose middle lies in the cell."""
    if "hands_stove_catch" not in _sheets:
        keyed = gait.keyed(RAW / "hands_stove_catch.png")
        # The painter may hand back a larger square than its guide.
        side = 2 * STOVE_CELL
        _sheets["hands_stove_catch"] = keyed if keyed.shape[0] == side else cv2.resize(keyed, (side, side), interpolation=cv2.INTER_AREA)
    sheet = _sheets["hands_stove_catch"]
    r, c = divmod(index, 2)
    cell = sheet[r * STOVE_CELL:(r + 1) * STOVE_CELL, c * STOVE_CELL:(c + 1) * STOVE_CELL].copy()
    count, labels, stats, _ = cv2.connectedComponentsWithStats((cell[..., 3] > SOLID).astype(np.uint8), connectivity=8)
    keep = np.zeros(cell.shape[:2], bool)
    for label in range(1, count):
        if stats[label, cv2.CC_STAT_AREA] >= 30:
            keep |= labels == label
    cell[..., 3] *= keep
    rr, g, b = cell[..., 0], cell[..., 1], cell[..., 2]
    cast = (b > g) & (rr > g + 10)
    cell[..., 2] = np.where(cast, g - 0.25 * np.clip(rr - g, 0, None), b).clip(0)
    return cell


def bake_stove(sheet_dir):
    """The two painted moments of the catch, placed on the door as the guide has them. The open hand before them
    and the grip after are the scene's own pictures."""
    print("stove catch")
    key = np.asarray(stove_ref("key").convert("RGBA")).astype(np.float32)
    # The capture's edge pixels are the key blended with magenta: taken apart again, so no pink fringe is left.
    mag = np.float32(MAGENTA)
    alpha = np.clip((np.abs(key[..., :3] - mag).sum(2) - 60) / 240, 0, 1)
    key[..., :3] = np.clip((key[..., :3] - (1 - alpha[..., None]) * mag) / np.maximum(alpha[..., None], 1e-3), 0, 255)
    key[..., 3] = alpha * 255
    pre = []
    closing = stove_cell(1)
    (dx, dy), score = align_to_prop(closing, key)
    closing = shift(closing, dx, dy)
    mask = hand_mask(closing, key)
    hand = closing.copy()
    hand[..., 3] *= mask
    print(f"   hands_stove_catch[1] key moved by {dx},{dy} (median difference {score:.1f})")
    # The fingers close on the key where it hangs: the scene's own key under them.
    pre.append(over(hand, key))
    pre.append(stove_cell(2))
    gx, gy = STOVE_GRIP
    at = (round((gx - STOVE_REGION[0]) * STOVE_SCALE), round((gy - STOVE_REGION[1]) * STOVE_SCALE))
    cels = []
    for cel in pre:
        p = cel.copy()
        p[..., :3] *= p[..., 3:] / 255
        cels.append(p)
    write_atlas("stove_catch", cels, at, STOVE_SCALE, {"door": [720, 405], "grip": [round(gx, 2), round(gy, 2)]}, sheet_dir=sheet_dir)


def bake_shed(sheet_dir):
    """The hand closing on the thing, then lifting it, as painted: the painter redraws the thing in the hand,
    so from the closing key on the bench is bare under it. The cel between is kept when it holds together."""
    cels, gestures = [], {}
    canvas = (700, 1000)
    at = (300, 420)
    for thing, spec in SHED_TAKES.items():
        name = f"hands_shed_take_{thing}"
        print("shed", thing)
        item = shed_item_layer(thing, SHEET_W // 3 + 2 * MARGIN, SHEET_H)
        prop = np.zeros_like(item)
        prop[:, MARGIN:] = item[:, :item.shape[1] - MARGIN]
        anchor = (SHED_TIP[0] - SHED_REACH[0] * SHED_SCALE + MARGIN, SHED_TIP[1] - SHED_REACH[1] * SHED_SCALE)
        closing = sheet_cell(name, 1, 3, 1)
        (dx, dy), score = align_to_prop(closing, prop)
        print(f"   {name}[1] thing moved by {dx},{dy} (median difference {score:.1f})")
        k = 1 / SHED_SCALE
        keys = [place_key(shift(sheet_cell(name, i, 3, 1), dx, dy), anchor, k, canvas, at) for i in (1, 2)]
        start = len(cels)
        cels.extend(chain(keys, [1]))
        gestures[thing] = {"grip": [spec["grip"][0], spec["grip"][1]], "reach": list(SHED_REACH), "close": start,
                           "lift": list(range(start + 1, len(cels)))}
    write_atlas("shed_hands_cels", cels, at, SHED_SCALE, gestures, sheet_dir=sheet_dir)


def main(argv):
    if argv and argv[0] == "refs":
        for name in argv[1:] or [*GUIDES, *LIFTS, *MIDS, "hands_stove_catch", *(f"hands_shed_take_{t}" for t in SHED_TAKES)]:
            if name == "hands_stove_catch":
                write_stove_guide()
            elif name.startswith("hands_shed_take_"):
                write_shed_guide(name)
            else:
                write_guide(name)
        return
    sheet_dir = Path(argv[argv.index("--sheet") + 1]) if "--sheet" in argv else None
    which = [a for a in argv if not a.startswith("--") and (sheet_dir is None or a != str(sheet_dir))] or ["desk", "radio", "stove", "shed"]
    if "desk" in which:
        bake_desk(sheet_dir)
    if "radio" in which:
        bake_radio(sheet_dir)
    if "stove" in which:
        bake_stove(sheet_dir)
    if "shed" in which:
        bake_shed(sheet_dir)


# Atlas pixels per plate pixel of the CB set; the set draws them times its camera's zoom.
RADIO_OUT = 1.0
RADIO_CANVAS = (620, 820)
RADIO_AT = (200, 230)


def bake_radio(sheet_dir):
    cels, gestures = [], {}

    def add(run):
        start = len(cels)
        cels.extend(run)
        return list(range(start, len(cels)))

    print("radio dial")
    k = RADIO_OUT / DIAL_SCALE
    keys = []
    for i in range(8):
        _, hand, centre = with_prop(sheet_cell("hands_radio_dial", i, 4, 2), "hands_radio_dial", i)
        # The set draws its own knob, turning: only the hand is kept.
        keys.append(place_key(hand, centre, k, RADIO_CANVAS, RADIO_AT))
    gestures["dial"] = {
        # Five holds through the turn of the knob, from turned left to turned right.
        "turn": add(chain(keys[0:5], [1, 1, 1, 1])),
        # Fingers off the rim at the end of a turn, the hand turned back open, the fingers on the rim again.
        "regrip": add(chain([keys[4], keys[5], keys[6], keys[0]], [1, 1, 1])),
        # The hand arriving beside the knob, then taking it at the middle of the turn.
        "arrive": add(chain([keys[7], keys[2]], [2])),
    }

    print("radio microphone")
    k = RADIO_OUT / MIC_SCALE
    guide = "hands_radio_mic_right"
    grasp = []
    for i in range(3):
        cell = sheet_cell(guide, i, 4, 1)
        if i < 2:
            full, hand, centre = with_prop(cell, guide, i)
            if i == 0:
                travel = place_key(hand, centre, k, RADIO_CANVAS, RADIO_AT)
        else:
            # Lifted off the hook: the painting keeps its own microphone, placed by where it holds it.
            prop, centre = prop_layer(guide, i, cell.shape)
            (dx, dy), score = align_to_prop(cell, prop, reach=40)
            print(f"   {guide}[{i}] microphone lifted by {-dy} (median difference {score:.1f})")
            full = shift(cell, dx, dy)
        grasp.append(place_key(full, centre, k, RADIO_CANVAS, RADIO_AT))
    gestures["mic"] = {"travel": add([travel])[0], "grasp": add(chain(grasp, [1, 1]))}
    write_atlas("radio_hands_cels", cels, RADIO_AT, RADIO_OUT, gestures, sheet_dir=sheet_dir)


if __name__ == "__main__":
    main(sys.argv[1:])
