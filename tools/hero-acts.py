"""Hugo's gestures on the night of the full moon, painted between two of his standing poses.

The tin: he has walked up to the wagon (the up-right walk's halt leaves him standing, seen from a little behind),
turns to the can on its post at his right, crouches, slaps it, and comes back up turned toward the yard, standing
as the down-left walk's halt stands him, so that he sets off from that pose.

    python tools/hero-acts.py --guide   writes art/raw/tin_strike_guide.png, the sheet the painter fills in
                                        (`tin_strike` in tools/art-manifest.mjs), with the two standing poses
                                        already in its first and last cells
    python tools/hero-acts.py [--sheet <dir>]
                                        bakes `tin_strike` and its one-armed retouch into hero_tin and writes
                                        src/render/hero-acts.json

The painted keys are cut, coloured and sized like the walks (tools/hero-walk.py), each placed so that the middle of
its two boots stays where the standing pose has it: he turns on the spot. The first and last cels are the walks'
own standing cels, not the painter's copies, so the gesture starts and ends on exactly what the walk shows. Between
two keys an optical-flow in-between is kept where it holds together, as for the walks.
"""
import importlib.util
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("hero_walk", ROOT / "tools/hero-walk.py")
walk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(walk)
gait = walk.gait
cv2 = gait.cv2

RAW, OUT, SPRITES = walk.RAW, walk.OUT, walk.SPRITES
LAYOUT = ROOT / "src/render/hero-acts.json"
SCALE = walk.SCALE
CELL_W, CELL_H = walk.CELL_W, walk.CELL_H
GUIDE = RAW / "tin_strike_guide.png"
# The standing cel of a halt row (the last of its eight) and the halt row the tin's walk ends on.
STANDING = 7
# Where the painted figures stand in the guide's 384 by 512 cells, and how large: about as the walks are painted.
GUIDE_SCALE, GUIDE_FOOT = 0.62, 474
# The keys in order: the two standing poses and the six painted between them. Between two keys, how many
# in-betweens: more where the body travels far (the crouch, the turn back up), none across the strike itself,
# which reads as a strike only if the hand gets there at once.
TWEENS = [1, 1, 1, 0, 1, 1, 1]
VARIANTS = [
    ("tin", "tin_strike.png", "halt_up", "halt_left", "hero_departure", 0),
    ("tin_one_arm", "tin_strike_one_arm.png", "halt_up_one_arm", "halt_left_one_arm", "hero_departure_one_arm", 0),
]


def standing(strip):
    """The standing cel of a halt strip (two rows of eight cels at twice the atlas size), premultiplied as the
    gait functions want it."""
    art = np.asarray(Image.open(OUT / f"{strip}.png").convert("RGBA")).astype(np.float32)
    width = art.shape[1] // (2 * walk.HALT_CELS.__len__())
    cel = art[:, STANDING * width:(STANDING + 1) * width].copy()
    cel[..., :3] *= cel[..., 3:] / 255
    return cel


def guide():
    sheet = Image.new("RGB", (1536, 1024), (255, 0, 255))
    for cell, strip in ((0, "halt_up"), (7, "halt_left")):
        art = Image.open(OUT / f"{strip}.png").convert("RGBA")
        width = art.width // 16
        cel = art.crop((STANDING * width, 0, (STANDING + 1) * width, art.height))
        cel = cel.resize((round(cel.width * GUIDE_SCALE), round(cel.height * GUIDE_SCALE)), Image.LANCZOS)
        foot = walk.CELL_H * SCALE - walk.GROUND_INSET * SCALE
        x = (cell % 4) * 384 + 192 - cel.width // 2
        y = (cell // 4) * 512 + GUIDE_FOOT - round(foot * GUIDE_SCALE)
        sheet.paste(cel, (x, y), cel)
    sheet.save(GUIDE)
    print(f"✓ {GUIDE.relative_to(ROOT)}")


# ── Getting into the wagon ──────────────────────────────────────────────────────────────────────────────────────
# The boarding cel holds the car and him together, drawn by the game in place of the parked car (car-departure.ts):
# the car sprite at BOARD_K times its own size, its top left at BOARD_ORIGIN in a cel of BOARD_CEL.
CAR_SPRITE = SPRITES / "obj_car_front.webp"
CAR_HEIGHT, CAR_FOOT = 112, (0.50, 0.76)
BOARD_K = 1.5
BOARD_CEL = (600, 444)
BOARD_ORIGIN = (15, 18)
# Where he stops beside the wagon (hero-approach.ts, `tail`), from the parked car's centre, in tiles; his height
# on screen; the halt he stands on there: the up-right walk's, on its second row, standing.
BOARD_TAIL = (2.83 - 1.0, 1.22 - 1.5)
HERO_HEIGHT = 78
TW, TH = 64, 32
BOARD_HALT, BOARD_HALT_CEL = "halt_up", 15
# The piece of the cel the painter is shown, from the windscreen to past his back, and how it sits in a guide cell.
BOARD_CROP = (140, 50, 540, 410)
BOARD_GUIDE_SCALE = 0.92
BOARD_RAW = RAW / "car_board.png"
BOARD_GUIDE = RAW / "car_board_guide.png"
BOARD_GUIDE_ONE_ARM = RAW / "car_board_one_arm_guide.png"


def board_car():
    """The parked car as the boarding cel holds it, RGBA float."""
    car = Image.open(CAR_SPRITE).convert("RGBA")
    car = car.resize((round(car.width * BOARD_K), round(car.height * BOARD_K)), Image.LANCZOS)
    cel = Image.new("RGBA", BOARD_CEL)
    cel.paste(car, BOARD_ORIGIN, car)
    return np.asarray(cel).astype(np.float32)


def board_zoom():
    car = Image.open(CAR_SPRITE)
    return car.height * BOARD_K / CAR_HEIGHT


def board_foot():
    """Where his boots stand in the cel at the end of his walk."""
    car = Image.open(CAR_SPRITE)
    zoom = board_zoom()
    root = (BOARD_ORIGIN[0] + car.width * BOARD_K * CAR_FOOT[0], BOARD_ORIGIN[1] + car.height * BOARD_K * CAR_FOOT[1])
    dx, dy = BOARD_TAIL
    return root[0] + (dx - dy) * TW / 2 * zoom, root[1] + (dx + dy) * TH / 2 * zoom


def board_halt(one_arm, halt=BOARD_HALT):
    """His standing halt cel, drawn where and as large as the game draws it at the end of the walk (drawWalkCel):
    the up-right walk's, or (`halt_left`) the down-left one's he arrives on from the barn."""
    layout = json.loads(walk.LAYOUT.read_text())
    way = layout[halt.removeprefix("halt_")]
    strip = Image.open(OUT / f"{halt}{'_one_arm' if one_arm else ''}.png").convert("RGBA")
    width, height = strip.width // 16, strip.height
    cel = strip.crop((BOARD_HALT_CEL * width, 0, (BOARD_HALT_CEL + 1) * width, height))
    # The strips are at SCALE times the atlas, whose cel is CELL_W wide.
    scale = board_zoom() * HERO_HEIGHT / way["height"] / SCALE
    foot = board_foot()
    cel = cel.resize((round(cel.width * scale), round(cel.height * scale)), Image.LANCZOS)
    out = Image.new("RGBA", BOARD_CEL)
    out.paste(cel, (round(foot[0] - way["footX"] * SCALE * scale), round(foot[1] - way["footY"] * SCALE * scale)), cel)
    return np.asarray(out).astype(np.float32)


def over(top, bottom):
    """`top` laid over `bottom`, both straight RGBA float."""
    a, b = top[..., 3:] / 255, bottom[..., 3:] / 255
    alpha = a + b * (1 - a)
    rgb = np.divide(top[..., :3] * a + bottom[..., :3] * b * (1 - a), alpha, out=np.zeros_like(top[..., :3]), where=alpha > 1e-4)
    return np.dstack([rgb, alpha * 255])


# How a boarding guide sheet is laid out: columns, rows, cell size, and the scale of the cel's piece in a cell. The
# keys are eight cells of 384 by 512; a sheet of in-betweens has a key, the cell to paint and the next key in a row.
KEYS_SHEET = (4, 2, 384, 512, BOARD_GUIDE_SCALE)
MIDS_SHEET = (3, 2, 512, 512, 1.2)


def to_guide_cell(cel, sheet=KEYS_SHEET):
    """A boarding cel cropped and sized as a guide shows it, centred in a cell of magenta."""
    x0, y0, x1, y1 = BOARD_CROP
    piece = Image.fromarray(cel[y0:y1, x0:x1].clip(0, 255).astype(np.uint8), "RGBA")
    piece = piece.resize((round(piece.width * sheet[4]), round(piece.height * sheet[4])), Image.LANCZOS)
    cell = Image.new("RGB", sheet[2:4], (255, 0, 255))
    cell.paste(piece, board_guide_offset(sheet), piece)
    return cell


def board_guide_offset(sheet=KEYS_SHEET):
    x0, y0, x1, y1 = BOARD_CROP
    return (sheet[2] - round((x1 - x0) * sheet[4])) // 2, (sheet[3] - round((y1 - y0) * sheet[4])) // 2


# The red driver's door on the boarding cel: its outline, and the foot of its hinge, at the front. The car is seen
# from the front and its left side, so the door, hinged at its front edge, swings out toward the lower right: a
# point of it `a` pixels behind the hinge goes to a·(cos θ + sin θ) behind it and a·(1 − cos θ + sin θ)/2 lower
# (the ground's two axes run at a slope of a half on screen). Its outer, red face stays the one in view.
DOOR = [(291, 146), (343, 129), (358, 259), (270, 302), (276, 215)]
HINGE_X = 272
# How far open the door is at each key of the guide, in degrees (None: shut, as the car sprite has it).
BOARD_DOOR = [None, None, None, 40, 75, 75, 40, None]
DOORWAY = (52, 38, 30)


def swing(theta):
    """The affine map that opens the door by theta degrees about its hinge."""
    c, s = math.cos(math.radians(theta)), math.sin(math.radians(theta))
    k, m = c + s, 0.5 * (1 - c + s)
    return np.array([[k, 0, HINGE_X * (1 - k)], [m, 1, -m * HINGE_X]], np.float32)


def door_open(car, theta):
    """The parked car with its door swung open: where the door was, the dark of the doorway, for the painter to
    furnish; the door itself, warped about its hinge, in front."""
    mask = Image.new("L", BOARD_CEL)
    ImageDraw.Draw(mask).polygon(DOOR, fill=255)
    door_mask = np.asarray(mask).astype(np.float32) / 255
    shut = car.copy()
    shut[..., :3] = shut[..., :3] * (1 - door_mask[..., None]) + np.array(DOORWAY, np.float32) * door_mask[..., None]
    door = car * door_mask[..., None]
    swung = cv2.warpAffine(door, swing(theta), BOARD_CEL, flags=cv2.INTER_LINEAR)
    return over(swung, shut)


def board_guide():
    """The sheet the painter fills (`car_board`): the parked car in all eight cells, cut to the door and his place,
    its door open as far as BOARD_DOOR says, and in the first cell him standing as his walk leaves him."""
    car = board_car()
    sheet = Image.new("RGB", (1536, 1024), (255, 0, 255))
    for cell in range(8):
        cel = car if BOARD_DOOR[cell] is None else door_open(car, BOARD_DOOR[cell])
        if cell == 0:
            cel = over(board_halt(False), cel)
        sheet.paste(to_guide_cell(cel), ((cell % 4) * 384, (cell // 4) * 512))
    sheet.save(BOARD_GUIDE)
    print(f"✓ {BOARD_GUIDE.relative_to(ROOT)}")


def board_guide_one_arm():
    """The two-armed sheet, painted, with his one-armed halt in its first cell: the one-armed retouch is painted
    over it (`car_board_one_arm`)."""
    sheet = Image.open(BOARD_RAW).convert("RGB").resize((1536, 1024), Image.LANCZOS)
    sheet.paste(to_guide_cell(over(board_halt(True), board_car())), (0, 0))
    sheet.save(BOARD_GUIDE_ONE_ARM)
    print(f"✓ {BOARD_GUIDE_ONE_ARM.relative_to(ROOT)}")


# What may change between the parked car and a painted key: the door, the doorway, the window and him, from the
# windscreen pillar to past his back, from under the roof rack (above his head) to the bottom of the piece the
# painter is shown. Outside it every pixel is the car sprite's own.
BOARD_REACH = (150, 105, 540, 410)
BOARD_VARIANTS = [("board", BOARD_RAW, False), ("board_one_arm", RAW / "car_board_one_arm.png", True)]


def lab(rgb):
    return cv2.cvtColor(np.ascontiguousarray(rgb.astype(np.float32) / 255), cv2.COLOR_RGB2Lab)


def board_keys(path, sheet=KEYS_SHEET, cells=None):
    """The painted cells of a boarding sheet, keyed, each brought back into the cel's frame: placed as the guide
    placed the car, then moved and sized by what the painter's car drifted from the guide's."""
    cols, rows, cw, ch, scale = sheet
    image = Image.open(path).convert("RGB")
    if image.size != (cols * cw, rows * ch):
        image = image.resize((cols * cw, rows * ch), Image.LANCZOS)
    tmp = OUT / "_board_sheet.png"
    image.save(tmp)
    keyed = gait.keyed(tmp)
    tmp.unlink()
    car = board_car()
    guide_cell = np.asarray(to_guide_cell(car, sheet)).astype(np.float32)
    guide_alpha = np.zeros((ch, cw), np.float32)
    ox, oy = board_guide_offset(sheet)
    x0, y0, x1, y1 = BOARD_CROP
    # Cell → cel: the guide's placement undone.
    s = 1 / scale
    to_cel = np.array([[s, 0, x0 - ox * s], [0, s, y0 - oy * s], [0, 0, 1]], np.float64)
    piece_alpha = cv2.resize(car[y0:y1, x0:x1, 3], (round((x1 - x0) * scale), round((y1 - y0) * scale)))
    guide_alpha[oy:oy + piece_alpha.shape[0], ox:ox + piece_alpha.shape[1]] = piece_alpha
    # The car's own landmarks for the drift: the bonnet, the windscreen and the rack, left of the door and above him.
    hinge = (BOARD_REACH[0] - x0) * scale + ox
    mask = ((guide_alpha > 200) & (np.arange(cw)[None, :] < hinge)).astype(np.uint8)
    roof = round((95 - y0) * scale + oy)
    mask[:roof] = guide_alpha[:roof] > 200
    grey = lambda cell: cv2.GaussianBlur(cv2.cvtColor(np.ascontiguousarray(cell[..., :3]).astype(np.float32), cv2.COLOR_RGB2GRAY) / 255, (0, 0), 1.5)
    template = grey(guide_cell)
    keys = []
    for c in (range(cols * rows) if cells is None else cells):
        cell = keyed[(c // cols) * ch:(c // cols + 1) * ch, (c % cols) * cw:(c % cols + 1) * cw].copy()
        flat = cell[..., :3] * (cell[..., 3:] / 255) + 255 * np.array([1, 0, 1], np.float32) * (1 - cell[..., 3:] / 255)
        warp = np.eye(2, 3, dtype=np.float32)
        try:
            _, warp = cv2.findTransformECC(template, grey(flat), warp, cv2.MOTION_AFFINE,
                                           (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), mask, 5)
        except cv2.error as error:
            print(f"  cell {c}: the drift was not found ({error}); placed as painted")
        # warp maps guide cell coordinates to painted cell coordinates; the cel pixel p comes from cell(warp · to_cel⁻¹ · p).
        cell_from_cel = np.vstack([warp, [0, 0, 1]]) @ np.linalg.inv(to_cel)
        cel = cv2.warpAffine(cell, cell_from_cel[:2].astype(np.float32), BOARD_CEL, flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                             borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        drift = warp[:, 2] / scale
        print(f"  {path.name} cell {c}: the painted car drifted {drift[0]:+.1f}, {drift[1]:+.1f} px, sized ×{np.sqrt(abs(np.linalg.det(warp[:, :2]))):.3f}")
        keys.append(cel)
    return keys


def board_changed(cel, car):
    """Where a painted key differs from the parked car: him, the door and what the door uncovers. A soft mask,
    held inside BOARD_REACH, with the painter's small redrawings of rust and glass left out."""
    alpha, base = cel[..., 3] / 255, car[..., 3] / 255
    diff = np.linalg.norm(lab(cel[..., :3]) - lab(car[..., :3]), axis=2) * np.minimum(alpha, base)
    diff = cv2.GaussianBlur(diff, (0, 0), 2.5)
    changed = (diff > 16) | (np.abs(alpha - base) > 0.5)
    reach = np.zeros_like(changed)
    x0, y0, x1, y1 = BOARD_REACH
    reach[y0:y1, x0:x1] = True
    changed = (changed & reach).astype(np.uint8)
    changed = cv2.morphologyEx(changed, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(changed, connectivity=8)
    keep = np.zeros_like(changed)
    for label in range(1, count):
        if stats[label, cv2.CC_STAT_AREA] >= 900:
            keep[labels == label] = 1
    keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    keep = cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    return cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 2.0)


def match_to_car(cels, masks, car):
    """The painted keys brought to the car sprite's colours: one straight line per Lab channel, measured on what
    the painter kept of the car."""
    painted, sprite = [], []
    for cel, mask in zip(cels, masks):
        kept = (mask < 0.05) & (cel[..., 3] > 240) & (car[..., 3] > 240)
        painted.append(lab(cel[..., :3])[kept])
        sprite.append(lab(car[..., :3])[kept])
    painted, sprite = np.concatenate(painted), np.concatenate(sprite)
    gain = np.clip(sprite.std(0) / painted.std(0), 0.8, 1.25)
    shift = sprite.mean(0) - painted.mean(0) * gain
    out = []
    for cel in cels:
        rgb = cv2.cvtColor((lab(cel[..., :3]) * gain + shift).astype(np.float32), cv2.COLOR_Lab2RGB)
        out.append(np.dstack([np.clip(rgb * 255, 0, 255), cel[..., 3]]))
    return out


# Drawings painted between two keys too far apart for a flow: from a guide holding the two keys with the cell
# between them to fill (`python tools/hero-acts.py board-mids-guide`), the door drawn there as far open as
# halfway (None: shut). Each sheet has two rows: the key before each, its door, and whether he pivots there on
# both boots, so that the drawing is set halfway between the two keys' boots (see board_bake).
BOARD_MIDS = {
    "car_board_mid_a": [(0, None, True), (1, None, False)],
    "car_board_mid_b": [(3, 57, False), (6, 20, False)],
}


def board_feet(cel, mask):
    """The middle of his boots and the ground under them, in a boarding cel: the lowest band of what changed."""
    alpha = (cel[..., 3] / 255) * mask > 0.5
    rows = np.flatnonzero(alpha.any(1))
    bottom = int(rows.max())
    columns = np.flatnonzero(alpha[bottom - 30:bottom + 1].any(0))
    return float(columns.mean()), float(bottom)


def premultiplied(cel):
    return np.dstack([cel[..., :3] * cel[..., 3:] / 255, cel[..., 3]]).astype(np.float32)


def board_bake(raw, one_arm):
    car = board_car()
    car_p = premultiplied(car)
    suffix = "_one_arm" if one_arm else ""
    # The first key is his halt itself on the car; in the others what the painter changed is laid on the car,
    # through the soft mask (off the car's silhouette, him and the open door are all there is).
    keys = board_keys(raw)
    found = [(float(i), key) for i, key in enumerate(keys)]
    for sheet, rows in BOARD_MIDS.items():
        path = RAW / f"{sheet}{suffix}.png"
        if path.exists():
            found += [(i + 0.5, cel) for (i, _, _), cel in zip(rows, board_keys(path, MIDS_SHEET, cells=[1, 4]))]
    found.sort(key=lambda item: item[0])
    at = [position for position, _ in found]
    masks = [board_changed(cel, car) for _, cel in found]
    painted = match_to_car([cel for _, cel in found], masks, car)
    masks[0] = cv2.GaussianBlur(cv2.dilate((board_halt(one_arm)[..., 3] > 8).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32), (0, 0), 2)
    painted[0] = board_halt(one_arm)
    # A drawing of him pivoting on both boots stands halfway between the keys around it: the painter tends to draw
    # him already where the next key has him.
    shut = {i + 0.5 for rows in BOARD_MIDS.values() for i, _, pivot in rows if pivot}
    for k, position in enumerate(at):
        if position in shut and 0 < k < len(at) - 1:
            (xa, ya), (xb, yb), (x, y) = (board_feet(painted[j], masks[j]) for j in (k - 1, k + 1, k))
            shift = np.float32([[1, 0, (xa + xb) / 2 - x], [0, 1, (ya + yb) / 2 - y]])
            painted[k] = cv2.warpAffine(painted[k] * (masks[k][..., None] > 0.02), shift, BOARD_CEL, flags=cv2.INTER_LINEAR)
            masks[k] = cv2.warpAffine(masks[k], shift, BOARD_CEL, flags=cv2.INTER_LINEAR)
            print(f"  the drawing at {position} moved {shift[0, 2]:+.1f}, {shift[1, 2]:+.1f} px, between its two keys' boots")
    cels = [premultiplied(over(board_halt(one_arm), car))]
    cels += [premultiplied(cel) * m[..., None] + car_p * (1 - m[..., None]) for cel, m in zip(painted[1:], masks[1:])]
    Image.fromarray(np.concatenate([gait.unpremultiply(cel) for cel in cels[:1] + [c for c, k in zip(cels, at) if k == int(k)][1:]], axis=1),
                    "RGBA").save(OUT / f"board_keys{suffix}.png")
    # What moves, on its own: him, the door (the car's own door where the painter left it shut) and the doorway.
    # The in-betweens are drawn from these alone and laid on the car, so a wheel he uncovers stays a wheel.
    door = Image.new("L", BOARD_CEL)
    ImageDraw.Draw(door).polygon(DOOR, fill=255)
    door = np.asarray(door).astype(np.float32) / 255
    layers = [cel * np.maximum(m, door)[..., None] for cel, m in zip(cels, masks)]
    flows = walk.pair_flows(layers, [(i, i + 1) for i in range(len(layers) - 1)])
    out, held, positions = [], [], []
    for i in range(len(cels) - 1):
        out.append(cels[i])
        positions.append(at[i])
        # A whole gap between two painted keys gets one in-between; a gap halved by a painted drawing, none.
        if at[i + 1] - at[i] > 0.75:
            tween = walk.tween(layers, flows, i, i + 1, 0.5, held, f"{at[i]}+0.50")
            out.append(tween + car_p * (1 - tween[..., 3:] / 255))
            positions.append((at[i] + at[i + 1]) / 2)
    out.append(cels[-1])
    positions.append(at[-1])
    if held:
        print(f"  leaning on a key at {', '.join(held)}")
    return [gait.unpremultiply(cel) for cel in out], positions, masks


def board_mids_guide():
    """The sheets of drawings between two keys (BOARD_MIDS), from the baked keys (art/cels/hero/board_keys.png)."""
    for suffix in ("", "_one_arm"):
        strip_path = OUT / f"board_keys{suffix}.png"
        if not strip_path.exists():
            continue
        strip = np.asarray(Image.open(strip_path).convert("RGBA")).astype(np.float32)
        key = lambda i: strip[:, i * BOARD_CEL[0]:(i + 1) * BOARD_CEL[0]]
        car = board_car()
        cols, rows, cw, ch, _ = MIDS_SHEET
        for sheet_name, pairs in BOARD_MIDS.items():
            sheet = Image.new("RGB", (cols * cw, rows * ch), (255, 0, 255))
            for r, (i, theta, _) in enumerate(pairs):
                middle = car if theta is None else door_open(car, theta)
                for c, cel in enumerate((key(i), middle, key(i + 1))):
                    sheet.paste(to_guide_cell(cel, MIDS_SHEET), (c * cw, r * ch))
            path = RAW / f"{sheet_name}{suffix}_guide.png"
            sheet.save(path)
            print(f"✓ {path.relative_to(ROOT)}")


# From the barn he arrives walking down-left, facing the camera: before the boarding's first step toward the door,
# he turns round to it. The turn sheet holds, in its top row, his down-left halt at the car and the boarding's
# second key, the two cells between them to paint (`car_board_turn`); its bottom row is not read.
TURN_RAW = RAW / "car_board_turn.png"


def board_turn_guide():
    car = board_car()
    for suffix, one_arm in (("", False), ("_one_arm", True)):
        keys = OUT / f"board_keys{suffix}.png"
        if not keys.exists() or (one_arm and not TURN_RAW.exists()):
            continue
        strip = np.asarray(Image.open(keys).convert("RGBA")).astype(np.float32)
        step = strip[:, BOARD_CEL[0]:2 * BOARD_CEL[0]]
        if one_arm:
            sheet = Image.open(TURN_RAW).convert("RGB").resize((1536, 1024), Image.LANCZOS)
        else:
            sheet = Image.new("RGB", (1536, 1024), (255, 0, 255))
            for cell in range(8):
                sheet.paste(to_guide_cell(car), ((cell % 4) * 384, (cell // 4) * 512))
        sheet.paste(to_guide_cell(over(board_halt(one_arm, "halt_left"), car)), (0, 0))
        sheet.paste(to_guide_cell(step), (3 * 384, 0))
        path = RAW / f"car_board_turn{suffix}_guide.png"
        sheet.save(path)
        print(f"✓ {path.relative_to(ROOT)}")


def board_turn():
    """The turn's three cels, his halt and the two painted, laid on the car like the boarding's (hero_board_turn)."""
    car = board_car()
    car_p = premultiplied(car)
    strips = []
    for suffix, one_arm in (("", False), ("_one_arm", True)):
        raw = RAW / f"car_board_turn{suffix}.png"
        if not raw.exists():
            continue
        painted = board_keys(raw, KEYS_SHEET, cells=[1, 2])
        masks = [board_changed(cel, car) for cel in painted]
        painted = match_to_car(painted, masks, car)
        cels = [premultiplied(over(board_halt(one_arm, "halt_left"), car))]
        cels += [premultiplied(cel) * m[..., None] + car_p * (1 - m[..., None]) for cel, m in zip(painted, masks)]
        strips.append([gait.unpremultiply(cel) for cel in cels])
        Image.fromarray(np.concatenate(strips[-1], axis=1), "RGBA").save(OUT / f"act_board_turn{suffix}.png")
    if not strips:
        return
    atlas = Image.new("RGBA", (3 * BOARD_CEL[0], len(strips) * BOARD_CEL[1]))
    for v, cels in enumerate(strips):
        for i, cel in enumerate(cels):
            atlas.paste(Image.fromarray(cel, "RGBA"), (i * BOARD_CEL[0], v * BOARD_CEL[1]))
    atlas.save(SPRITES / "hero_board_turn.webp", quality=88, method=5)
    print(f"✓ hero_board_turn.webp {atlas.width}x{atlas.height}")
    listing = SPRITES.parent / "manifest.json"
    manifest = json.loads(listing.read_text())
    manifest["hero_board_turn"] = {"file": "sprites/hero_board_turn.webp", "w": atlas.width, "h": atlas.height}
    listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    acts = json.loads(LAYOUT.read_text())
    acts["boardTurn"] = {"cels": 3, "variants": len(strips)}
    LAYOUT.write_text(json.dumps(acts, indent=2) + "\n")
    print(f"✓ {LAYOUT.relative_to(ROOT)}")


def board(sheet_dir):
    rows, layout = [], {}
    strips = []
    for name, raw, one_arm in BOARD_VARIANTS:
        if not raw.exists():
            print(f"  {raw.relative_to(ROOT)} is missing: {name} left out")
            continue
        print(name)
        cels, at, masks = board_bake(raw, one_arm)
        Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"act_{name}.png")
        strips.append(cels)
        rows.append([c[::2, ::2] for c in cels])
        layout = {"cels": len(cels), "keys": [round(k, 3) for k in at], "cellWidth": BOARD_CEL[0], "cellHeight": BOARD_CEL[1],
                  "car": [BOARD_ORIGIN[0], BOARD_ORIGIN[1], BOARD_K, *Image.open(CAR_SPRITE).size]}
        if sheet_dir:
            sheet_dir.mkdir(parents=True, exist_ok=True)
            Image.fromarray(np.concatenate([(m * 255).astype(np.uint8) for m in masks], axis=1)).save(sheet_dir / f"{name}_masks.png")
    if not strips:
        return
    columns = 8
    per = -(-len(strips[0]) // columns)
    atlas = Image.new("RGBA", (columns * BOARD_CEL[0], per * len(strips) * BOARD_CEL[1]))
    for v, cels in enumerate(strips):
        for i, cel in enumerate(cels):
            atlas.paste(Image.fromarray(cel, "RGBA"), (i % columns * BOARD_CEL[0], (v * per + i // columns) * BOARD_CEL[1]))
    atlas.save(SPRITES / "hero_board.webp", quality=88, method=5)
    print(f"✓ hero_board.webp {atlas.width}x{atlas.height}")
    # Its entry in the asset list, read again just before it is written: other tools write that file too.
    listing = SPRITES.parent / "manifest.json"
    manifest = json.loads(listing.read_text())
    manifest["hero_board"] = {"file": "sprites/hero_board.webp", "w": atlas.width, "h": atlas.height}
    listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    acts = json.loads(LAYOUT.read_text())
    acts["board"] = {**layout, "columns": columns, "rowsPerVariant": per}
    LAYOUT.write_text(json.dumps(acts, indent=2) + "\n")
    print(f"✓ {LAYOUT.relative_to(ROOT)}")
    if sheet_dir:
        gait.contact_sheet(rows, sheet_dir / "hero_board.png")


# ── Out of the window ───────────────────────────────────────────────────────────────────────────────────────────
# Every outing in three he leaves by the upstairs window over the porch (hero-approach.ts): out onto the porch roof,
# down its slope, sitting on its edge, hanging from it, dropping onto the step, and off on the walk toward the
# camera. The window cel is a piece of the house sprite's own pixels (WIN_CROP, at WIN_S cel pixels to one), the
# landing at WIN_LANDING; drawn over the house, it holds him and nothing else.
HOUSE_SPRITE = SPRITES / "obj_house_front.webp"
HOUSE_PAINT_SCALE = 300 / 760
WIN_CROP = (132, 260, 372, 748)
WIN_S = 1.25
WIN_CEL = (round((WIN_CROP[2] - WIN_CROP[0]) * WIN_S), round((WIN_CROP[3] - WIN_CROP[1]) * WIN_S))
WIN_LANDING = (242, 723)
# The dark of the open window as the game draws it over the house (drawApproachWindow).
WIN_PANE = [(212, 280), (268, 287), (268, 361), (212, 354)]
# The front door under the porch, between its posts: the game nails boards across it as the house is barricaded,
# so a window cel must hold nothing of it but him. The sheet he hangs and lands in leaves it magenta.
WIN_DOOR = [(189, 528), (200, 498), (282, 494), (294, 520), (294, 672), (189, 662)]
# The painted keys, as fractions of the climb (the walk takes over at 1): out of the window, down the roof, sitting
# on its edge when his hands slap the tiles (0.41), hanging, the boots on the step (0.89), up into his walk.
WIN_OUT_AT = [0, .07, .14, .21, .28, .34, .38, .41]
WIN_DROP_AT = [.41, .50, .62, .76, .84, .89, .945, 1.0]
WIN_SHEET = (4, 2, 384, 512, 1 / WIN_S)
WIN_OUT, WIN_DROP = RAW / "window_out.png", RAW / "window_drop.png"
# The walk he sets off on, and its cel when he does (sampleApproach: the passing pose, a quarter of the stride).
WIN_WALK, WIN_WALK_CEL = "walk_down", 4


def win_door():
    """The door's place in a window cel, 0 or 1."""
    mask = Image.new("L", Image.open(HOUSE_SPRITE).size)
    ImageDraw.Draw(mask).polygon(WIN_DOOR, fill=255)
    return np.asarray(mask.crop(WIN_CROP).resize(WIN_CEL, Image.NEAREST)).astype(np.float32) / 255


def win_house(hole=False):
    """The piece of the house he climbs down, with the window open and dark, RGBA float in cel pixels; with
    `hole`, the door left out."""
    house = Image.open(HOUSE_SPRITE).convert("RGBA")
    pane = Image.new("RGBA", house.size)
    shade = np.zeros((house.height, house.width, 4), np.uint8)
    ys = np.arange(house.height, dtype=np.float32)[:, None]
    stops = [(280, (0x1c, 0x15, 0x0f)), (336, (0x2d, 0x21, 0x18)), (360, (0x50, 0x37, 0x26))]
    for c in range(3):
        shade[..., c] = np.interp(ys, [s for s, _ in stops], [rgb[c] for _, rgb in stops]).astype(np.uint8)
    shade[..., 3] = 255
    mask = Image.new("L", house.size)
    ImageDraw.Draw(mask).polygon(WIN_PANE, fill=255)
    pane.paste(Image.fromarray(shade, "RGBA"), (0, 0), mask)
    ImageDraw.Draw(pane).line(WIN_PANE + WIN_PANE[:1], fill=(0x38, 0x27, 0x1c, 255), width=4)
    house.alpha_composite(pane)
    piece = np.asarray(house.crop(WIN_CROP).resize(WIN_CEL, Image.LANCZOS)).astype(np.float32)
    if hole:
        piece = piece * (1 - win_door()[..., None])
    return piece


def win_place(img, scale, anchor, at):
    """`img` (RGBA, PIL) sized by `scale` and placed so that its pixel `anchor` lands on the house pixel `at`."""
    img = img.resize((max(1, round(img.width * scale * WIN_S)), max(1, round(img.height * scale * WIN_S))), Image.LANCZOS)
    out = Image.new("RGBA", WIN_CEL)
    x = (at[0] - WIN_CROP[0]) * WIN_S - anchor[0] * scale * WIN_S
    y = (at[1] - WIN_CROP[1]) * WIN_S - anchor[1] * scale * WIN_S
    out.paste(img, (round(x), round(y)), img)
    return np.asarray(out).astype(np.float32)


def win_walk(one_arm):
    """The cel of the walk he sets off on, where and as large as drawWalkCel draws it on the landing."""
    way = json.loads(walk.LAYOUT.read_text())["down"]
    strip = Image.open(OUT / f"{WIN_WALK}{'_one_arm' if one_arm else ''}.png").convert("RGBA")
    width = strip.width // 16
    cel = strip.crop((WIN_WALK_CEL * width, 0, (WIN_WALK_CEL + 1) * width, strip.height))
    k = HERO_HEIGHT / way["height"] / HOUSE_PAINT_SCALE / SCALE
    return win_place(cel, k, (way["footX"] * SCALE, way["footY"] * SCALE), WIN_LANDING)


def win_old(name, one_arm):
    """The older cels the climb was drawn with, placed as they were, for the painter's reference: sprawled under
    the window, crouched on the roof, sitting on the edge, hanging, landed."""
    departure = Image.open(SPRITES / f"hero_departure{'_one_arm' if one_arm else ''}.webp").convert("RGBA")
    raw = 1659 / departure.width
    tall = 402 if one_arm else 365
    feet = {4: (208, 371), 5: (217, 282), 7: (220, 353)} if not one_arm else {4: (225, 454), 5: (204, 362), 7: (215, 432)}

    def cell(frame):
        x0, y0 = round((frame % 4) * 1659 / 4), round((frame // 4) * 948 / 2)
        x1, y1 = round((frame % 4 + 1) * 1659 / 4), round((frame // 4 + 1) * 948 / 2)
        return departure.crop((round(x0 / raw), round(y0 / raw), round(x1 / raw), round(y1 / raw))), raw

    k = HERO_HEIGHT / tall / HOUSE_PAINT_SCALE
    if name in ("sprawled", "crouched", "landed"):
        frame, boots = {"sprawled": (4, 444), "crouched": (5, 465), "landed": (7, 723)}[name]
        img, r = cell(frame)
        fx, fy = feet[frame]
        return win_place(img, k * r * (.87 if frame == 4 else 1), (fx / r, fy / r), (WIN_LANDING[0], boots))
    hand_at = (WIN_LANDING[0] - 8 / HOUSE_PAINT_SCALE, 486)
    if name == "sitting":
        descent = Image.open(SPRITES / "hero_window_descent.webp").convert("RGBA")
        r = 1536 / descent.width
        top = 524 if one_arm else 0
        img = descent.crop((0, round(top / r), round(512 / r), round((top + 500) / r)))
        hx, hy, _ = WINDOW_GRIPS[1 if one_arm else 0][0]
        return win_place(img, .163 / HOUSE_PAINT_SCALE * r, (hx / r, (hy - top) / r), hand_at)
    # Hanging at arm's length: the tall cel of the older departure sheet.
    left, top = 830, 474 if one_arm else 424
    img = departure.crop((round(left / raw), round(top / raw), round((left + 414) / raw), round(948 / raw)))
    hx, hy, _ = WINDOW_GRIPS[1 if one_arm else 0][3]
    return win_place(img, .198 / HOUSE_PAINT_SCALE * raw, ((hx - left) / raw, (hy - top) / raw), hand_at)


# The landmarks on the load-bearing hand and the lowest boot of the older cels (hero-approach.ts, WINDOW_GRIPS).
WINDOW_GRIPS = [
    [[175, 278, 454], [677, 235, 469], [1198, 103, 511], [1003, 444, 896]],
    [[180, 790, 974], [678, 740, 978], [1198, 616, 1014], [1008, 490, 921]],
]


def win_cell(cel, sheet=WIN_SHEET):
    """A window cel as a guide cell shows it: the whole piece, centred in a cell of magenta."""
    piece = Image.fromarray(cel.clip(0, 255).astype(np.uint8), "RGBA")
    piece = piece.resize((round(piece.width * sheet[4]), round(piece.height * sheet[4])), Image.LANCZOS)
    cell = Image.new("RGB", sheet[2:4], (255, 0, 255))
    cell.paste(piece, win_offset(sheet), piece)
    return cell


def win_offset(sheet=WIN_SHEET):
    return (sheet[2] - round(WIN_CEL[0] * sheet[4])) // 2, (sheet[3] - round(WIN_CEL[1] * sheet[4])) // 2


def win_guide_out():
    """The sheet the painter fills (`window_out`): the porch in eight cells, the older poses in three of them for
    where he is and how large."""
    house = win_house()
    refs = {1: "sprawled", 4: "crouched", 7: "sitting"}
    sheet = Image.new("RGB", (1536, 1024), (255, 0, 255))
    for c in range(8):
        cel = over(win_old(refs[c], False), house) if c in refs else house
        sheet.paste(win_cell(cel), ((c % 4) * 384, (c // 4) * 512))
    path = RAW / "window_out_guide.png"
    sheet.save(path)
    print(f"✓ {path.relative_to(ROOT)}")


def win_guide_drop():
    """The second sheet (`window_drop`), from the baked first: sitting on the edge as painted, the older hang and
    landing for where he is, and the walk he sets off on, exactly, in the last cell. The one-armed sheet is the
    painted two-armed one with his one-armed sitting and walk cels in place."""
    house = win_house(hole=True)
    for suffix, one_arm in (("", False), ("_one_arm", True)):
        act = OUT / f"act_window{suffix}.png"
        if not act.exists():
            continue
        # His sitting key alone (each key is followed by its in-between in the baked strip), on the door's hole.
        strip = np.asarray(Image.open(act).convert("RGBA")).astype(np.float32)
        at = 2 * (len(WIN_OUT_AT) - 1)
        sitting = over(strip[:, at * WIN_CEL[0]:(at + 1) * WIN_CEL[0]], house)
        if one_arm:
            if not WIN_DROP.exists():
                continue
            sheet = Image.open(WIN_DROP).convert("RGB").resize((1536, 1024), Image.LANCZOS)
            cells = {0: sitting, 7: over(win_walk(True), house)}
        else:
            sheet = Image.new("RGB", (1536, 1024), (255, 0, 255))
            cells = {c: house for c in range(8)}
            cells.update({0: sitting, 3: over(win_old("hanging", False), house), 5: over(win_old("landed", False), house),
                          7: over(win_walk(False), house)})
        for c, cel in cells.items():
            sheet.paste(win_cell(cel), ((c % 4) * 384, (c // 4) * 512))
        path = RAW / f"window_drop{suffix}_guide.png"
        sheet.save(path)
        print(f"✓ {path.relative_to(ROOT)}")


def win_keys(path, house):
    """The painted cells of a window sheet, keyed and brought back onto the house: placed as the guide placed it,
    then moved and sized by what the painter's house drifted (measured on the walls either side of the porch)."""
    cols, rows, cw, ch, scale = WIN_SHEET
    image = Image.open(path).convert("RGB")
    if image.size != (cols * cw, rows * ch):
        image = image.resize((cols * cw, rows * ch), Image.LANCZOS)
    tmp = OUT / "_window_sheet.png"
    image.save(tmp)
    keyed = gait.keyed(tmp)
    tmp.unlink()
    guide_cell = np.asarray(win_cell(house)).astype(np.float32)
    ox, oy = win_offset()
    s = 1 / scale
    to_cel = np.array([[s, 0, -ox * s], [0, s, -oy * s], [0, 0, 1]], np.float64)
    mask = np.zeros((ch, cw), np.uint8)
    piece_w, piece_h = round(WIN_CEL[0] * scale), round(WIN_CEL[1] * scale)
    # The walls and shutters beside the porch, above the steps: he is never there.
    for a, b in ((0, 0.17), (0.8, 1.0)):
        mask[oy + 10:oy + round(piece_h * .78), ox + round(piece_w * a):ox + round(piece_w * b)] = 1
    grey = lambda cell: cv2.GaussianBlur(cv2.cvtColor(np.ascontiguousarray(cell[..., :3]).astype(np.float32), cv2.COLOR_RGB2GRAY) / 255, (0, 0), 1.5)
    template = grey(guide_cell)
    keys = []
    for c in range(cols * rows):
        cell = keyed[(c // cols) * ch:(c // cols + 1) * ch, (c % cols) * cw:(c % cols + 1) * cw].copy()
        flat = cell[..., :3] * (cell[..., 3:] / 255) + 255 * np.array([1, 0, 1], np.float32) * (1 - cell[..., 3:] / 255)
        warp = np.eye(2, 3, dtype=np.float32)
        try:
            _, warp = cv2.findTransformECC(template, grey(flat), warp, cv2.MOTION_AFFINE,
                                           (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), mask, 5)
        except cv2.error as error:
            print(f"  cell {c}: the drift was not found ({error}); placed as painted")
        cell_from_cel = np.vstack([warp, [0, 0, 1]]) @ np.linalg.inv(to_cel)
        keys.append(cv2.warpAffine(cell, cell_from_cel[:2].astype(np.float32), WIN_CEL, flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                                   borderMode=cv2.BORDER_CONSTANT, borderValue=0))
        drift = warp[:, 2] / scale
        print(f"  {path.name} cell {c}: the painted house drifted {drift[0]:+.1f}, {drift[1]:+.1f} px, sized ×{np.sqrt(abs(np.linalg.det(warp[:, :2]))):.3f}")
    return keys


def win_changed(cel, house, strict=False):
    """Where a painted key differs from the house: him. A soft mask without the painter's small redrawings; once
    the colours are matched to the house (`strict`), the thin slivers of tile and ivy he redrew around him are
    left out too, and the gaps between his limbs and body closed."""
    alpha = cel[..., 3] / 255
    diff = np.linalg.norm(lab(cel[..., :3]) - lab(house[..., :3]), axis=2) * alpha
    diff = cv2.GaussianBlur(diff, (0, 0), 2.0)
    changed = ((diff > (22 if strict else 18)) & (alpha > .5)).astype(np.uint8)
    opening = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)) if strict else np.ones((3, 3), np.uint8)
    changed = cv2.morphologyEx(changed, cv2.MORPH_OPEN, opening)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(changed, connectivity=8)
    keep = np.zeros_like(changed)
    if count > 1:
        # Him: the largest piece, and what lies close to it and is large enough to be a hand or a boot.
        biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        near = cv2.dilate((labels == biggest).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
        for label in range(1, count):
            if label == biggest or (stats[label, cv2.CC_STAT_AREA] >= 150 and near[labels == label].any()):
                keep[labels == label] = 1
    keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19) if strict else (13, 13)))
    if strict and keep.any():
        # Dark trousers and brown boots on the dark brown door differ from it only a little: what differs a little
        # and touches him, close beside him or under him (his legs hang), is him too. Not further: a barricade
        # nailed across the door must not be covered by the painter's door.
        weak = ((diff > 10) & (alpha > .5) & (win_door() < .5)).astype(np.uint8)
        below = cv2.dilate(keep, np.ones((71, 1), np.uint8), anchor=(0, 70))
        weak &= cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))) | (below & cv2.dilate(keep, np.ones((1, 15), np.uint8)))
        count, labels = cv2.connectedComponents(weak | keep, connectivity=8)
        touching = np.unique(labels[keep > 0])
        keep = np.isin(labels, touching[touching > 0]).astype(np.uint8)
        keep = cv2.morphologyEx(keep, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    # Holes inside him (a dark sleeve on a dark doorway) are him too.
    filled = keep.copy()
    contours, _ = cv2.findContours(keep, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(filled, contours, -1, 1, thickness=cv2.FILLED)
    filled = cv2.dilate(filled, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    return cv2.GaussianBlur(filled.astype(np.float32), (0, 0), 1.2)


def win_bake(one_arm):
    suffix = "_one_arm" if one_arm else ""
    house = win_house()
    out_path, drop_path = RAW / f"window_out{suffix}.png", RAW / f"window_drop{suffix}.png"
    painted = win_keys(out_path, house)
    at = list(WIN_OUT_AT)
    bases = [house] * len(painted)
    if drop_path.exists():
        # Painted with the door left magenta: there the keyed sheet holds him alone.
        holed = win_house(hole=True)
        painted += win_keys(drop_path, holed)[1:7]
        at += WIN_DROP_AT[1:7]
        bases += [holed] * 6
    painted = match_to_car(painted, [win_changed(cel, base) for cel, base in zip(painted, bases)], house)
    masks = [win_changed(cel, base, strict=True) for cel, base in zip(painted, bases)]
    if drop_path.exists():
        # He walks off in the walk's own colours: the painter's man, measured where he stands clear of the house (on
        # the magenta door, hanging and landing), is brought to them, and so is every key, him and not the house.
        cores = [cv2.erode((m > .5).astype(np.uint8), np.ones((9, 9), np.uint8)) for m in masks]
        clear = [np.dstack([cel[..., :3], 255.0 * core]) for cel, core in list(zip(painted, cores))[-4:]]
        (mean_to, std_to), (mean_from, std_from) = gait.lab_stats([win_walk(one_arm)]), gait.lab_stats(clear)
        gain = np.clip(std_to / std_from, 0.8, 1.25)
        for k, (cel, core) in enumerate(zip(painted, cores)):
            rgb = cv2.cvtColor(((lab(cel[..., :3]) - mean_from) * gain + mean_to).astype(np.float32), cv2.COLOR_Lab2RGB) * 255
            weight = cv2.GaussianBlur(core.astype(np.float32), (0, 0), 2.5)[..., None]
            painted[k] = np.dstack([np.clip(rgb, 0, 255) * weight + cel[..., :3] * (1 - weight), cel[..., 3]])
    # Each key alone, him on transparent: the painter's pixels through the mask.
    layers = [premultiplied(np.dstack([cel[..., :3], cel[..., 3] * m])) for cel, m in zip(painted, masks)]
    if drop_path.exists():
        layers.append(premultiplied(win_walk(one_arm)))
        at.append(WIN_DROP_AT[-1])
    Image.fromarray(np.concatenate([gait.unpremultiply(over_p(layer, premultiplied(house))) for layer in layers[:len(WIN_OUT_AT)]], axis=1),
                    "RGBA").save(OUT / f"window_keys{suffix}.png")
    flows = walk.pair_flows(layers, [(i, i + 1) for i in range(len(layers) - 1)])
    out, positions, held = [], [], []
    for i in range(len(layers) - 1):
        out.append(layers[i])
        positions.append(at[i])
        out.append(walk.tween(layers, flows, i, i + 1, 0.5, held, f"{at[i]}+0.50"))
        positions.append((at[i] + at[i + 1]) / 2)
    out.append(layers[-1])
    positions.append(at[-1])
    if held:
        print(f"  leaning on a key at {', '.join(held)}")
    return [gait.unpremultiply(cel) for cel in out], positions, masks


def over_p(top, bottom):
    """Premultiplied `top` over premultiplied `bottom`."""
    return top + bottom * (1 - top[..., 3:] / 255)


def win_lift(cel):
    """How high his lowest boot is above the step, in the game's units (hero-approach.ts, `lift`)."""
    rows = np.flatnonzero((cel[..., 3] > 128).sum(1) > 2)
    if not len(rows):
        return 0.0
    bottom = WIN_CROP[1] + (rows.max() + 1) / WIN_S
    return round(max(0.0, (WIN_LANDING[1] - bottom) * HOUSE_PAINT_SCALE), 1)


def window(sheet_dir):
    strips, layout = [], {}
    for name, one_arm in (("window", False), ("window_one_arm", True)):
        if not (RAW / f"{name.replace('window', 'window_out')}.png").exists():
            print(f"  {name}: not painted, left out")
            continue
        print(name)
        cels, at, masks = win_bake(one_arm)
        Image.fromarray(np.concatenate(cels, axis=1), "RGBA").save(OUT / f"act_{name}.png")
        strips.append(cels)
        layout = {"cels": len(cels), "at": [round(k, 4) for k in at], "lift": [win_lift(c) for c in cels],
                  "cellWidth": WIN_CEL[0], "cellHeight": WIN_CEL[1], "crop": [WIN_CROP[0], WIN_CROP[1], WIN_S],
                  "landing": list(WIN_LANDING)}
        if sheet_dir:
            sheet_dir.mkdir(parents=True, exist_ok=True)
            Image.fromarray(np.concatenate([(m * 255).astype(np.uint8) for m in masks], axis=1)).save(sheet_dir / f"{name}_masks.png")
    if not strips:
        return
    columns = 8
    per = -(-len(strips[0]) // columns)
    atlas = Image.new("RGBA", (columns * WIN_CEL[0], per * len(strips) * WIN_CEL[1]))
    for v, cels in enumerate(strips):
        for i, cel in enumerate(cels):
            atlas.paste(Image.fromarray(cel, "RGBA"), (i % columns * WIN_CEL[0], (v * per + i // columns) * WIN_CEL[1]))
    atlas.save(SPRITES / "hero_window.webp", quality=88, method=5)
    print(f"✓ hero_window.webp {atlas.width}x{atlas.height}")
    listing = SPRITES.parent / "manifest.json"
    manifest = json.loads(listing.read_text())
    manifest["hero_window"] = {"file": "sprites/hero_window.webp", "w": atlas.width, "h": atlas.height}
    listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    acts = json.loads(LAYOUT.read_text())
    acts["window"] = {**layout, "columns": columns, "rowsPerVariant": per, "variants": len(strips)}
    LAYOUT.write_text(json.dumps(acts, indent=2) + "\n")
    print(f"✓ {LAYOUT.relative_to(ROOT)}")


# ── Grabbed on the steps ────────────────────────────────────────────────────────────────────────────────────────
# On the night of the full moon a walker can seize him as he comes out of the front door (moon-pack.ts, 'attack'):
# he has just stopped on the landing, on the down-left walk's halt, and is pulled down and held there. The fall cel
# is the walk's cel widened to the left, where he falls, at the strips' size (SCALE times the atlas); its first cel
# is the halt's own, the rest painted on magenta from it.
FALL_HALT, FALL_HALT_CEL = "halt_left", 4
FALL_LEFT = 474
FALL_CEL = (FALL_LEFT + CELL_W * SCALE + 150, CELL_H * SCALE)
# The guide's cells and where the start cel's ground point sits in them, and at what size.
FALL_SHEET = (3, 2, 512, 512)
FALL_GUIDE_FOOT, FALL_GUIDE_SCALE = (370, 468), 0.48
# The keys in seconds after the grab: seized, toppling, down, on the ground, struggling, and back as he lies.
FALL_AT = [0, .1, .22, .36, .58, 1.1]
# The painter drew him larger as he is yanked off his feet than standing: those two keys are brought to his size.
FALL_SIZE = [1, .88, .9, 1, 1, 1]
FALL_RAW = RAW / "hero_fall.png"


def fall_start(one_arm):
    """The halt cel he is on when the hand closes, set in the wide fall cel, straight RGBA float."""
    strip = Image.open(OUT / f"{FALL_HALT}{'_one_arm' if one_arm else ''}.png").convert("RGBA")
    width = strip.width // 16
    cel = strip.crop((FALL_HALT_CEL * width, 0, (FALL_HALT_CEL + 1) * width, strip.height))
    out = Image.new("RGBA", FALL_CEL)
    out.paste(cel, (FALL_LEFT, 0), cel)
    return np.asarray(out).astype(np.float32)


def fall_foot():
    way = json.loads(walk.LAYOUT.read_text())["left"]
    return FALL_LEFT + way["footX"] * SCALE, way["footY"] * SCALE


def fall_cell_to_cel():
    """The affine map from a guide cell's pixels to the fall cel's."""
    s = 1 / FALL_GUIDE_SCALE
    fx, fy = fall_foot()
    return np.array([[s, 0, fx - FALL_GUIDE_FOOT[0] * s], [0, s, fy - FALL_GUIDE_FOOT[1] * s], [0, 0, 1]], np.float64)


def fall_guide():
    """The sheet the painter fills (`hero_fall`): the halt cel he is grabbed on in the first cell, the rest empty."""
    cols, rows, cw, ch = FALL_SHEET
    to_cell = np.linalg.inv(fall_cell_to_cel())
    # The one-armed sheet is the painted two-armed one with his one-armed halt in the first cell.
    for suffix, one_arm in (("", False), ("_one_arm", True)):
        if one_arm and not FALL_RAW.exists():
            continue
        sheet = Image.open(FALL_RAW).convert("RGB").resize((cols * cw, rows * ch), Image.LANCZOS) if one_arm \
            else Image.new("RGB", (cols * cw, rows * ch), (255, 0, 255))
        start = cv2.warpAffine(fall_start(one_arm), to_cell[:2].astype(np.float32), (cw, ch), flags=cv2.INTER_AREA)
        cell = Image.fromarray(start.clip(0, 255).astype(np.uint8), "RGBA")
        sheet.paste((255, 0, 255), (0, 0, cw, ch))
        sheet.paste(cell, (0, 0), cell)
        path = RAW / f"hero_fall{suffix}_guide.png"
        sheet.save(path)
        print(f"✓ {path.relative_to(ROOT)}")


def fall_keys(path, one_arm):
    """The painted cells, keyed, in the fall cel: placed as the guide placed the start, then moved by what the
    painter's copy of it drifted from the guide's."""
    cols, rows, cw, ch = FALL_SHEET
    image = Image.open(path).convert("RGB")
    if image.size != (cols * cw, rows * ch):
        image = image.resize((cols * cw, rows * ch), Image.LANCZOS)
    tmp = OUT / "_fall_sheet.png"
    image.save(tmp)
    keyed = gait.keyed(tmp)
    tmp.unlink()
    to_cell = np.linalg.inv(fall_cell_to_cel())
    guide = cv2.warpAffine(fall_start(one_arm), to_cell[:2].astype(np.float32), (cw, ch), flags=cv2.INTER_AREA)
    grey = lambda cell: cv2.GaussianBlur(cv2.cvtColor(np.ascontiguousarray(cell[..., :3] * (cell[..., 3:] / 255)).astype(np.float32), cv2.COLOR_RGB2GRAY) / 255, (0, 0), 1.5)
    mask = cv2.dilate((guide[..., 3] > 20).astype(np.uint8), np.ones((15, 15), np.uint8))
    warp = np.eye(2, 3, dtype=np.float32)
    try:
        _, warp = cv2.findTransformECC(grey(guide), grey(keyed[:ch, :cw]), warp, cv2.MOTION_AFFINE,
                                       (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), mask, 5)
    except cv2.error as error:
        print(f"  the drift was not found ({error}); placed as painted")
    print(f"  {path.name}: the painted start drifted {warp[0, 2]:+.1f}, {warp[1, 2]:+.1f} px, sized ×{np.sqrt(abs(np.linalg.det(warp[:, :2]))):.3f}")
    cell_from_cel = np.vstack([warp, [0, 0, 1]]) @ to_cell

    def boots(cell):
        """His lowest point and, along the bottom of him, the rightmost: where he stood is the right end of him."""
        solid = cell[..., 3] > 128
        rows = np.flatnonzero(solid.any(1))
        bottom = int(rows.max())
        band = solid[max(0, bottom - 70):bottom + 1].any(0)
        return float(np.flatnonzero(band).max()), float(bottom)

    anchor = boots(keyed[:ch, :cw])
    keys = []
    for c in range(len(FALL_AT)):
        cell = keyed[(c // cols) * ch:(c // cols + 1) * ch, (c % cols) * cw:(c % cols + 1) * cw]
        # The painter lets him wander in the cell; the hand that holds him holds his boots where he stood.
        x, y = boots(cell)
        k = 1 / FALL_SIZE[c]
        shift = np.array([[k, 0, x - anchor[0] * k], [0, k, y - anchor[1] * k], [0, 0, 1]], np.float64)
        if c:
            print(f"  cell {c}: his boots brought back {anchor[0] - x:+.0f}, {anchor[1] - y:+.0f} px")
        keys.append(cv2.warpAffine(cell, (shift @ cell_from_cel)[:2].astype(np.float32), FALL_CEL, flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                                   borderMode=cv2.BORDER_CONSTANT, borderValue=0))
    return keys


def fall(sheet_dir):
    strips, layout = [], {}
    for name, one_arm in (("fall", False), ("fall_one_arm", True)):
        raw = RAW / f"hero_{name}.png"
        if not raw.exists():
            print(f"  {raw.relative_to(ROOT)} is missing: {name} left out")
            continue
        print(name)
        start = fall_start(one_arm)
        keys = fall_keys(raw, one_arm)
        # Painted on magenta, he drifts in his darks: brought back to the walk's colours, as the tin is.
        keys = gait.match_palette(keys, [start])
        cels = [premultiplied(start)] + [premultiplied(k) for k in keys[1:]]
        # And at the end he sinks back from the struggle onto the cel he lay on.
        cels.append(cels[4])
        at = FALL_AT + [1.6]
        flows = walk.pair_flows(cels, [(i, i + 1) for i in range(len(cels) - 1)])
        out, positions, held = [], [], []
        for i in range(len(cels) - 1):
            out.append(cels[i])
            positions.append(at[i])
            out.append(walk.tween(cels, flows, i, i + 1, 0.5, held, f"{at[i]}+0.50"))
            positions.append((at[i] + at[i + 1]) / 2)
        out.append(cels[-1])
        positions.append(at[-1])
        if held:
            print(f"  leaning on a key at {', '.join(held)}")
        out = [gait.unpremultiply(cel) for cel in out]
        Image.fromarray(np.concatenate(out, axis=1), "RGBA").save(OUT / f"act_{name}.png")
        strips.append([Image.fromarray(c, "RGBA").resize((FALL_CEL[0] // SCALE, FALL_CEL[1] // SCALE), Image.LANCZOS) for c in out])
        fx, fy = fall_foot()
        layout = {"cels": len(out), "at": [round(k, 3) for k in positions], "cellWidth": FALL_CEL[0] // SCALE, "cellHeight": FALL_CEL[1] // SCALE,
                  "footX": round(fx / SCALE, 1), "footY": round(fy / SCALE, 1)}
        if sheet_dir:
            sheet_dir.mkdir(parents=True, exist_ok=True)
            gait.contact_sheet([[np.asarray(c) for c in strips[-1]]], sheet_dir / f"hero_{name}.png")
    if not strips:
        return
    columns = 8
    per = -(-len(strips[0]) // columns)
    w, h = strips[0][0].size
    atlas = Image.new("RGBA", (columns * w, per * len(strips) * h))
    for v, cels in enumerate(strips):
        for i, cel in enumerate(cels):
            atlas.paste(cel, (i % columns * w, (v * per + i // columns) * h))
    atlas.save(SPRITES / "hero_fall.webp", quality=88, method=5)
    print(f"✓ hero_fall.webp {atlas.width}x{atlas.height}")
    listing = SPRITES.parent / "manifest.json"
    manifest = json.loads(listing.read_text())
    manifest["hero_fall"] = {"file": "sprites/hero_fall.webp", "w": atlas.width, "h": atlas.height}
    listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    acts = json.loads(LAYOUT.read_text())
    acts["fall"] = {**layout, "columns": columns, "rowsPerVariant": per, "variants": len(strips)}
    LAYOUT.write_text(json.dumps(acts, indent=2) + "\n")
    print(f"✓ {LAYOUT.relative_to(ROOT)}")


def feet_middle(cel):
    found = walk.two_boots(cel)
    return float(np.mean([boot[0] for boot in found])), float(max(boot[1] for boot in found))


def main():
    args = sys.argv[1:]
    if "--guide" in args:
        guide()
        return
    if "board-turn-guide" in args:
        board_turn_guide()
        return
    if "board-turn" in args:
        board_turn()
        return
    if "board-guide" in args:
        board_guide()
        return
    if "board-guide-one-arm" in args:
        board_guide_one_arm()
        return
    if "board-mids-guide" in args:
        board_mids_guide()
        return
    if "fall-guide" in args:
        fall_guide()
        return
    if "window-guide-out" in args:
        win_guide_out()
        return
    if "window-guide-drop" in args:
        win_guide_drop()
        return
    sheet_dir = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
    if "window" in args:
        window(sheet_dir)
        return
    if "fall" in args:
        fall(sheet_dir)
        return
    if "board" in args:
        board(sheet_dir)
        return
    layout = json.loads(walk.LAYOUT.read_text())
    tall = layout["right"]["height"] * SCALE
    strips, rows, keys_out = [], [], {}
    for name, raw, first, last, older_name, older_row in VARIANTS:
        older = walk.older_walk(older_name, older_row)
        keys = walk.cut(RAW / raw)
        figures = gait.match_palette([key["figure"] for key in keys], older)
        start, end = standing(first), standing(last)
        anchor = feet_middle(gait.unpremultiply(start))
        cels = [start]
        for key, figure in zip(keys[1:7], figures[1:7]):
            # As tall as the walks: the painter keeps the guide's scale, so the standing copies give the size.
            scale = tall / float(np.median([k["figure"].shape[0] for k in (keys[0], keys[7])]))
            placed = gait.place(figure, scale, gait.trunk_centre(figure, False), key["lift"], across=gait.W)
            feet = feet_middle(gait.unpremultiply(placed))
            centre = gait.trunk_centre(figure, False) - (anchor[0] - feet[0]) / scale
            lift = key["lift"] - (anchor[1] - feet[1]) / scale
            cels.append(gait.place(figure, scale, centre, lift, across=gait.W))
        cels.append(end)
        flows = walk.pair_flows(cels, [(i, i + 1) for i in range(len(cels) - 1)])
        out, held, at = [], [], []
        for i, tweens in enumerate(TWEENS):
            out.append(cels[i])
            at.append(i)
            for n in range(tweens):
                t = (n + 1) / (tweens + 1)
                out.append(walk.tween(cels, flows, i, i + 1, t, held, f"{i}+{t:.2f}"))
                at.append(i + t)
        out.append(cels[-1])
        at.append(len(cels) - 1)
        out = [gait.unpremultiply(cel) for cel in out]
        Image.fromarray(np.concatenate(out, axis=1), "RGBA").save(OUT / f"act_{name}.png")
        strips.append(out)
        rows.append(out)
        keys_out = at
        print(f"✓ act_{name}: {len(out)} cels" + (f"; leaning on a key at {', '.join(held)}" if held else ""))
    columns = len(strips[0])
    atlas = Image.new("RGBA", (columns * CELL_W, len(strips) * CELL_H))
    for v, cels in enumerate(strips):
        for i, cel in enumerate(cels):
            atlas.paste(Image.fromarray(cel, "RGBA").resize((CELL_W, CELL_H), Image.LANCZOS), (i * CELL_W, v * CELL_H))
    atlas.save(SPRITES / "hero_tin.webp", quality=88, method=5)
    print(f"✓ hero_tin.webp {atlas.width}x{atlas.height}")
    acts = json.loads(LAYOUT.read_text()) if LAYOUT.exists() else {}
    acts["tin"] = {"cels": columns, "keys": [round(k, 3) for k in keys_out]}
    LAYOUT.write_text(json.dumps(acts, indent=2) + "\n")
    print(f"✓ {LAYOUT.relative_to(ROOT)}")
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        gait.contact_sheet(rows, sheet_dir / "hero_tin.png")


if __name__ == "__main__":
    main()
