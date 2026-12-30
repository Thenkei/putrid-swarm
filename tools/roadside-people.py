"""The people Hugo meets on foot, on the road and at his gate: cut whole and alive from paintings the game already has.

    python tools/roadside-people.py [--sheet DIR]

They used to be flat shapes in one colour with a portrait laid on top. Each now comes from a painting:

  road_mail_run      her 16-cel run (art/cels/gait/mail_front.png), where she is infected, brought back to life: warm
                     skin, eyes that look where she runs, no scratch nor stain, her cloth in her portrait's colours
  road_mail          her full figure before the infection, from art/concepts/06-neighbors-before-after.png
  road_mechanic      his, from the same sheet
  road_camper        the figure he has at the broken sill (src/assets/camper-sill-figure.webp), two fingers up, without
                     the hand he had on the sill: his forearm is a picture of its own, so that he can wave
  road_camper_arm    that forearm, from his portrait (art/raw/por_rival.png), a sheet folded in four in the fist
  road_bicycle       the letter carrier's bicycle without its rider, from the tape (art/raw/epic_vhs_cyclist_base.png);
                     the spokes of its front wheel are left out: the game draws them turning
  road_ferryman      the man held by the fallen pine: the cook's bust (src/assets/escape-passengers.webp) in an orange
                     oilskin, under the capped head of the breakdown men's portrait (art/raw/por_group.png), in the
                     mist and the light of the wood he is painted into (src/assets/escape-valley.webp)
  road_ferryman_arm  his hands and their shade: one closed on the branch that came down across his chest, the other,
                     which the cook raises, brought down on the trunk

Writes public/assets/sprites/road_*.webp and their manifest entries. Where the feet stand is in the manifest; where an
arm turns is in src/render/roadside-people.ts, in the pictures' own pixels as this tool prints them.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SPRITES = ROOT / "public/assets/sprites"
LISTING = ROOT / "public/assets/manifest.json"
INK = np.array([26, 18, 14], np.float32)


# --- small tools ---------------------------------------------------------------------------------------------------

def read(path, mode="RGB"):
    return np.asarray(Image.open(ROOT / path).convert(mode)).astype(np.float32)


def to_lab(rgb):
    return cv2.cvtColor(np.ascontiguousarray((rgb / 255).clip(0, 1).astype(np.float32)), cv2.COLOR_RGB2Lab)


def to_rgb(lab):
    return np.clip(cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_Lab2RGB) * 255, 0, 255)


def cover(shape, points, width=0.0, closed=True, fine=4):
    """How much of each pixel a polygon covers, or a line of that width along it."""
    mask = np.zeros((shape[0] * fine, shape[1] * fine), np.uint8)
    pts = [np.round(np.array(points, np.float32) * fine).astype(np.int32)]
    if width:
        cv2.polylines(mask, pts, closed, 255, max(1, int(width * fine)), cv2.LINE_AA)
    else:
        cv2.fillPoly(mask, pts, 255)
    return cv2.resize(mask, (shape[1], shape[0]), interpolation=cv2.INTER_AREA).astype(np.float32) / 255


def covers(shape, polygons, **how):
    return np.maximum.reduce([cover(shape, p, **how) for p in polygons])


def lay(picture, colour, alpha):
    """Lay a colour (or another picture) over an RGBA picture, in place."""
    a = alpha[..., None]
    under = picture[..., 3:] / 255
    out = a + under * (1 - a)
    mixed = (np.asarray(colour, np.float32) * a + picture[..., :3] * under * (1 - a)) / np.maximum(out, 1e-4)
    picture[..., :3] = np.where(out > 0, mixed, picture[..., :3])
    picture[..., 3:] = out * 255


def scaled(picture, k):
    """An RGBA picture at another size, without the colour of its transparent pixels leaking into its rim."""
    flat = np.dstack([picture[..., :3] * picture[..., 3:] / 255, picture[..., 3]]).astype(np.float32)
    flat = cv2.resize(flat, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    flat[..., :3] = np.where(flat[..., 3:] > 0, flat[..., :3] * 255 / np.maximum(flat[..., 3:], 1), 0)
    return flat


def trimmed(picture):
    ys, xs = np.where(picture[..., 3] > 10)
    box = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    return picture[box[1]:box[3], box[0]:box[2]], box


# --- her run, alive again --------------------------------------------------------------------------------------------

CEL_W, CEL_H, CELS = 384, 304, 16
# Where her head, her parcel and her swinging fist are on each cel, from where they are on the first: found by matching
# the first cel's in the others, and checked by eye on a sheet.
HEAD = [(0, 0), (6, -17), (8, -6), (8, -6), (4, 10), (1, 1), (4, -2), (5, -6),
        (-1, 3), (4, -11), (5, -2), (6, -4), (2, 14), (0, 8), (-1, -4), (-7, -12)]
PARCEL = [(0, 0), (1, -21), (2, -18), (3, -16), (2, 3), (1, 0), (8, 1), (-4, -4),
          (-1, -3), (3, -19), (6, -12), (3, -13), (3, 4), (-1, -1), (6, -2), (-4, -10)]
FIST = [(0, 0), (12, -5), (9, 1), (15, -3), (8, 7), (7, 0), (-3, -6), (7, -7),
        (0, 2), (8, -10), (10, -4), (12, -1), (6, 13), (5, 7), (-2, -4), (-4, -9)]
FACE = [(131, 86), (150, 82), (163, 89), (175, 91), (176, 107), (170, 109), (171, 118), (175, 127), (169, 136),
        (160, 128), (152, 120), (143, 123), (136, 113), (131, 100)]
CHEEK = [(147, 99), (158, 95), (165, 99), (161, 112), (150, 116), (146, 108)]
FINGERS = [[(109, 155), (132, 159), (133, 180), (112, 180)], [(142, 157), (159, 153), (159, 167), (145, 174)]]
FOREARM = [(230, 122), (247, 114), (265, 144), (262, 162), (238, 158), (240, 140)]
EYES = [(138.6, 97.4), (150.2, 96.2)]
# Lab colours of the infected cels, and what each becomes on the living woman of the concept sheet.
WARDROBE = np.array([
    [45, 8, 4, 42, 3, 1], [31, 7, 2, 28, 3, 0], [58, 8, 8, 54, 3, 4], [11, 4, 1, 10, 3, 2], [4, 1, 0, 4, 1, 1],  # cloth
    [51, 18, 17, 42, 9, 11], [34, 13, 15, 30, 8, 9], [21, 9, 8, 18, 5, 6], [62, 18, 20, 54, 9, 14],  # trousers
    [54, 24, 32, 50, 18, 33], [62, 24, 36, 57, 18, 36], [36, 20, 24, 31, 13, 20],  # satchel
    [42, 34, 34, 32, 15, 23], [34, 28, 26, 25, 12, 17], [50, 40, 38, 38, 18, 28],  # hair
    [70, 14, 36, 66, 12, 34], [82, 8, 30, 80, 7, 29], [88, 2, 20, 88, 3, 21], [76, 4, 31, 78, 5, 27],  # parcel, letters
    [70, 10, 48, 72, 12, 44]], np.float32)


def dress(lab):
    """Move every colour by the shift of the wardrobe entries it is close to."""
    flat = lab.reshape(-1, 3)
    source, shift = WARDROBE[:, :3], WARDROBE[:, 3:] - WARDROBE[:, :3]
    weight = np.array([.8, 1.25, 1], np.float32)
    out = np.empty_like(flat)
    for i in range(0, len(flat), 60000):
        part = flat[i:i + 60000]
        far = (((part[:, None] - source[None]) * weight) ** 2).sum(2)
        near = np.exp(-(far - far.min(1, keepdims=True)) / (2 * 7.0 ** 2))
        out[i:i + 60000] = part + near / near.sum(1, keepdims=True) @ shift
    return out.reshape(lab.shape)


def alive(cel, i):
    def zone(polygons, offset):
        mask = np.zeros((CEL_H, CEL_W), np.uint8)
        for p in polygons:
            cv2.fillPoly(mask, [np.array([[x + offset[0], y + offset[1]] for x, y in p], np.int32)], 1)
        return mask > 0

    alpha, rgb = cel[..., 3], cel[..., :3].copy()
    solid = alpha > 40
    ys, xs = np.mgrid[0:CEL_H, 0:CEL_W]
    head, cheek = zone([FACE], HEAD[i]), zone([CHEEK], HEAD[i])
    fist, fingers = zone([FOREARM], FIST[i]), zone(FINGERS, PARCEL[i])

    # The scratches on her cheek and arm and the stains on her cuffs, painted over from around them.
    lab = to_lab(rgb)
    light, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    red = (a > 21) & (a > b * .8) & (light > 30) & solid
    hurt = (red & (cheek | fist)) | (red & (ys > 190) & (a > 27) & (b < a * 1.05))
    hurt = cv2.dilate(hurt.astype(np.uint8), np.ones((3, 3), np.uint8))
    rgb = cv2.inpaint(rgb.astype(np.uint8), hurt, 4, cv2.INPAINT_TELEA).astype(np.float32)
    lab = to_lab(rgb)
    light, a, b = lab[..., 0], lab[..., 1], lab[..., 2]

    # Skin and shirt have the same green cream: her skin is told by its place, and by her ankles' lower on.
    pale = (light > 34) & (a < 17) & (b > 9) & (b < 44) & solid
    skin = pale & (head | fist | (fingers & (a <= 9.5)))
    skin |= pale & (ys > 205) & (a < 9) & (b > 16)
    soft = cv2.GaussianBlur(skin.astype(np.float32), (0, 0), .8)[..., None]
    lit = np.clip(light / 72, .5, 1.05)
    warm = np.dstack([np.clip(light * 1.02 + 1.5, 0, 100), a * .45 + 15.5 * np.maximum(lit, .55), b * .72 + 14 * np.minimum(lit, 1)])
    done = dress(lab) * (1 - soft) + warm * soft

    # The in-betweens lean to mauve: every picture's cloth is brought to the same blue.
    cloth = np.exp(-(((done[..., 1] - 3) / 5) ** 2 + ((done[..., 2] - 1) / 7) ** 2)) * solid
    cloth *= (done[..., 0] > 18) & (done[..., 0] < 66)
    top = cloth * (ys < 150)
    for k, blue in ((1, 2.6), (2, -.6)):
        done[..., k] += cloth * (blue - (top * done[..., k]).sum() / top.sum())
    out = to_rgb(done)

    # Her blank eyes get irises, turned to where she runs.
    chroma = np.hypot(lab[..., 1], lab[..., 2])
    for ex, ey in EYES:
        px, py = ex + HEAD[i][0], ey + HEAD[i][1]
        near = np.exp(-((xs - px) ** 2 + (ys - py) ** 2) / (2 * 2.6 ** 2)) * (np.hypot(xs - px, ys - py) < 6)
        white = np.clip((lab[..., 0] - 70) / 25, 0, 1) * np.clip((26 - chroma) / 14, 0, 1) * near
        x, y = (white * xs).sum() / white.sum(), (white * ys).sum() / white.sum()
        ball = np.clip((lab[..., 0] - 74) / 14, 0, 1) * np.clip((24 - chroma) / 10, 0, 1) * (np.hypot(xs - x, ys - y) < 5)
        out += (np.array([228, 208, 184]) - out) * (ball * .45)[..., None]
        iris = np.clip(1.75 - np.hypot(xs - (x - .5), (ys - (y + .15)) * .92), 0, 1)
        out += (np.array([40, 24, 17]) - out) * iris[..., None]
    return np.dstack([out, alpha])


def mail_run():
    strip = read("art/cels/gait/mail_front.png", "RGBA")
    cels = [alive(strip[:, i * CEL_W:(i + 1) * CEL_W], i) for i in range(CELS)]
    seen = np.maximum.reduce([c[..., 3] for c in cels]) > 10
    ys, xs = np.where(seen)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    # The cels are laid under one ground point: the middle of the cel they were painted in, at the lowest sole.
    foot = (CEL_W / 2 - x0) / (x1 - x0)
    return np.concatenate([c[y0:y1, x0:x1] for c in cels], 1), {"cels": CELS, "foot": (foot, 1.0)}


# --- the two neighbours of the concept sheet -------------------------------------------------------------------------

NEIGHBOURS = {
    "road_mail": dict(
        box=(1130, 55, 1430, 530), gaps=[(122, 365)], floor=406, boots=[
            [(57, 394), (55, 400), (53, 407), (50, 411), (47, 417), (43, 424), (41, 430), (40, 434), (37, 439), (35, 444),
             (34, 449), (35, 453), (38, 457), (43, 459), (50, 460), (60, 460), (67, 460), (70, 458), (71.5, 453), (71, 447),
             (69.5, 443), (69, 438), (69, 430), (70.5, 421), (72, 415), (75, 410), (79, 404), (80, 396)],
            [(141, 399), (141, 412), (140.5, 418), (138.5, 420.5), (140, 424), (137.5, 429), (136, 436), (135.5, 441),
             (134.5, 443), (134.5, 449), (137, 451), (143, 451.5), (151, 451.5), (160, 451), (170, 452), (180, 452.5),
             (190, 452), (200, 451), (204, 449), (204.5, 445), (202, 441), (201, 437), (198, 434.5), (190, 434), (184, 433.5),
             (180, 431.5), (176.5, 428), (172, 424), (169, 420), (168, 415), (169, 408), (167, 402), (168, 398)]]),
    "road_mechanic": dict(
        box=(588, 45, 832, 530), gaps=[(72, 186), (106, 390)], floor=430, boots=[
            [(30, 426), (31, 434), (33, 440), (35, 443.5), (30, 446), (26, 449), (24, 453), (23.5, 458), (21, 461), (21, 467),
             (25, 469.5), (33, 470.5), (45, 472), (56, 471.5), (63, 469.5), (68, 469), (70, 466), (76, 465), (79, 462),
             (78.5, 452), (81, 451), (83, 447), (84, 436), (90, 432), (93, 426)],
            [(129, 426), (128.5, 434), (127.5, 440), (128, 444), (129.5, 446), (129.5, 456), (131, 459), (140, 459.5),
             (150, 459.5), (160, 460), (170, 462), (185, 463), (200, 462), (210, 459), (213.5, 456), (214.5, 452),
             (211.5, 449), (210, 444), (207, 440.5), (200, 438.5), (190, 439), (185, 437), (182, 434), (184, 431.5),
             (183, 426)]]),
}
NEIGHBOUR_HEIGHT = 320


def neighbour(name):
    """Cut one out of the paper he is drawn on. His boots stand in drawn grass: they follow a line traced by hand."""
    who = NEIGHBOURS[name]
    x0, y0, x1, y1 = who["box"]
    crop = read("art/concepts/06-neighbors-before-after.png")[y0:y1, x0:x1]
    h, w = crop.shape[:2]
    square = np.ones((3, 3), np.uint8)
    lab = to_lab(crop)
    sheet = np.median(np.concatenate([lab[:12].reshape(-1, 3), lab[:, :8].reshape(-1, 3)]), 0)
    off = np.sqrt((((lab - sheet) * np.array([1, 1.4, 1.4])) ** 2).sum(2))
    count, label, _, _ = cv2.connectedComponentsWithStats((cv2.GaussianBlur(off, (0, 0), 1) < 11).astype(np.uint8), connectivity=4)
    outside = set(np.unique(np.concatenate([label[0], label[-1], label[:, 0], label[:, -1]])))
    outside |= {label[y, x] for x, y in who["gaps"]}
    paper = np.isin(label, list(outside - {0}))
    # The paper is not one colour: what is behind each pixel is the paper near it.
    known = cv2.GaussianBlur(paper.astype(np.float32), (0, 0), 9)
    near = np.dstack([cv2.GaussianBlur(crop[..., k] * paper, (0, 0), 9) / np.maximum(known, 1e-3) for k in range(3)])
    near = np.where(known[..., None] > .02, near, np.median(crop[paper], 0))
    away = np.linalg.norm(crop - near, axis=2)
    for _ in range(3):
        paper |= (cv2.dilate(paper.astype(np.uint8), square) > 0) & (away < 62)
    span = np.linalg.norm(near - INK, axis=2)
    alpha = np.ones((h, w), np.float32)
    alpha[paper] = 0
    rim = (cv2.dilate(paper.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & ~paper
    alpha[rim] = np.clip(away[rim] / (span[rim] * .72), 0, 1)
    lip = paper & (cv2.dilate((~paper).astype(np.uint8), square) > 0)
    alpha[lip] = np.clip(away[lip] / span[lip], 0, 1) * .9
    bare = (crop - (1 - alpha[..., None]) * near) / np.maximum(alpha[..., None], .15)
    rgb = np.where((alpha < 1)[..., None], np.clip(bare, 0, 255), crop)

    boots, floor = covers((h, w), who["boots"], fine=8), who["floor"]
    alpha[floor:] = boots[floor:]
    # The rim of a boot takes the ink just inside it, never the grass or the paper behind.
    inner = cv2.erode((boots > .98).astype(np.uint8), square) > 0
    _, nearest = cv2.distanceTransformWithLabels((~inner).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    table = np.zeros((nearest.max() + 1, 3), np.float32)
    table[nearest[inner]] = crop[inner]
    rgb[floor:] = np.where(inner[floor:, :, None], crop[floor:], table[nearest[floor:]] * .8)

    count, label, stats, _ = cv2.connectedComponentsWithStats((alpha > .35).astype(np.uint8), connectivity=8)
    body = label == 1 + int(np.argmax(stats[1:, 4]))
    alpha *= cv2.dilate(body.astype(np.uint8), square)
    figure, box = trimmed(np.dstack([rgb, alpha * 255]))
    feet = [np.mean([x for x, _ in boot]) - box[0] for boot in who["boots"]]
    k = NEIGHBOUR_HEIGHT / figure.shape[0]
    return scaled(figure, k), {"foot": (float(np.mean(feet)) / figure.shape[1], .985)}


# --- the camper ------------------------------------------------------------------------------------------------------

# Room left of his figure and above it, for the arm.
CAMPER_ROOM = (30, 0)
CAMPER_ELBOW = (14.5, 85)
CAMPER_ARM = [
    (838, 806), (836, 822), (846, 840), (862, 866), (872, 877), (900, 885), (960, 898), (1030, 900), (1070, 890), (1094, 872),
    (1122, 856), (1138, 846), (1141, 836), (1118, 816), (1108, 801), (1140, 796), (1168, 784), (1190, 768), (1212, 764),
    (1222, 746), (1229, 728), (1226, 712), (1229, 694), (1222, 672), (1206, 652), (1196, 649), (1150, 659), (1128, 666),
    (1118, 684), (1106, 722), (1098, 742), (1092, 728), (1080, 722), (1060, 734), (1036, 742), (1014, 760), (985, 762),
    (955, 770), (918, 778), (880, 792), (852, 798)]
CAMPER_HAND = CAMPER_ARM[14:31] + [(1096, 744), (1100, 780)]


def camper():
    sill = read("src/assets/camper-sill-figure.webp", "RGBA")
    h, w = sill.shape[0] + CAMPER_ROOM[1], sill.shape[1] + CAMPER_ROOM[0]
    at = lambda points: [(x + CAMPER_ROOM[0], y + CAMPER_ROOM[1]) for x, y in points]
    body = np.zeros((h, w, 4), np.float32)
    body[CAMPER_ROOM[1]:, CAMPER_ROOM[0]:] = sill
    held = body.copy()
    # The hand he had on the sill goes: the raised arm is laid over that elbow.
    body[..., 3] *= 1 - cover((h, w), at([(5, 60), (14.5, 60), (15, 70), (14, 80), (12.5, 92), (5, 93)]))
    # Two fingers up from the hand he holds against him.
    for (x0, y0), (x1, y1) in [((58.8, 98), (55.4, 87.2)), ((62.4, 97), (62.6, 85.4))]:
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        for line, width, colour, strength in [
            ([(x0, y0), (x1, y1)], 4.9, (52, 26, 16), 1), ([(x0, y0), (x1, y1)], 3.2, (203, 130, 84), 1),
            ([(x0 - .7, y0), (x1 - .7, y1 + .4)], 1, (232, 166, 114), .75),
            ([(mx - 1.2, my - .6), (mx + 1.4, my - .9)], .6, (120, 66, 42), .6)]:
            lay(body, colour, cover((h, w), at(line), width=width, closed=False, fine=8) * strength)
    held[..., 3] *= cover((h, w), at([(54.6, 99), (57, 95.6), (60, 94), (64, 95), (68, 98), (70, 103), (69, 109), (55, 109)]))
    lay(body, held[..., :3], held[..., 3] / 255)
    # His eyes had been left blank, as only the dead have them here.
    for x, y in [(53.1, 20.9), (61.7, 20.5)]:
        lay(body, (46, 28, 20), cover((h, w), at([(x + 1.15 * np.cos(t), y + 1.35 * np.sin(t)) for t in np.linspace(0, 6.28, 16)]), fine=8))
    return body, {"foot": ((CAMPER_ROOM[0] + 38) / w, .972), "joint": at([CAMPER_ELBOW])[0]}


def camper_arm():
    """The forearm of his portrait turned up about the elbow, at twice the size of his figure."""
    portrait = read("art/raw/por_rival.png")
    spill = np.clip(np.minimum(portrait[..., 0], portrait[..., 2]) - portrait[..., 1] - 24, 0, None)[..., None]
    portrait = np.where(spill > 30, INK, portrait - spill * np.array([.9, 0, .9], np.float32))
    z = 4
    size, joint = (74 * z, 44 * z), np.array([22. * z, 66. * z])
    k = .128 * z
    elbow, wrist = np.array([866., 846.]), np.array([1165., 722.])
    turn = np.deg2rad(-97) - np.arctan2(*(wrist - elbow)[::-1])
    c, s = np.cos(turn) * k, np.sin(turn) * k
    move = np.float32([[c, -s, joint[0] - (c * elbow[0] - s * elbow[1])], [s, c, joint[1] - (s * elbow[0] + c * elbow[1])]])
    small = cv2.GaussianBlur(portrait, (0, 0), .85 / k)

    def part(points):
        return (cv2.warpAffine(small, move, size[::-1], flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE),
                cv2.warpAffine(cover(portrait.shape[:2], points, fine=2), move, size[::-1]))

    arm = np.zeros((*size, 4), np.float32)
    lay(arm, *part(CAMPER_ARM))
    hx, hy = move @ np.array([1165, 690, 1.])
    at = lambda points: [(hx + x * z, hy + y * z) for x, y in points]
    sheet = [(-6.6, 3.2), (-9.6, -16.5), (4.6, -19.6), (8.2, .8)]
    lay(arm, (44, 27, 18), cover(size, at(sheet), width=1.5 * z))
    lay(arm, np.linspace(248, 226, size[1])[None, :, None] * np.array([1, .955, .85]), cover(size, at(sheet)))
    lay(arm, (204, 184, 146), cover(size, at([(-1.8, -18.1), (.6, 2), (8.2, .8), (4.6, -19.6)])) * .5)
    for line, strength in (([(-2.2, -18), (1, 2.2)], .9), ([(-8.2, -7.2), (6.2, -10.4)], .75)):
        lay(arm, (146, 118, 84), cover(size, at(line), width=.5 * z, closed=False) * strength)
    # What he drew on it: a steel shutter, and a pair of boots under it.
    for line in ([(-7.4, -14.6), (-3.8, -15.4)], [(-7, -12.6), (-3.4, -13.4)], [(-6.7, -10.6), (-3, -11.4)],
                 [(-5.9, -8.9), (-5.2, -8.6)], [(-3.8, -9.3), (-3.1, -9)]):
        lay(arm, (70, 52, 58), cover(size, at(line), width=.75 * z, closed=False) * .85)
    lay(arm, *part(CAMPER_HAND))
    return scaled(arm, 2 / z), {"joint": tuple(joint * 2 / z)}


# --- her bicycle -----------------------------------------------------------------------------------------------------

RIDER = [  # What of the first frame is not the bicycle: her, her satchel, her legs, her hands on the grips.
    [(60, 0), (512, 0), (512, 168), (440, 166), (412, 166), (395, 176), (380, 179), (368, 186), (345, 190), (300, 184),
     (290, 184), (272, 187), (266, 188), (262, 190), (231, 196), (222, 195), (218, 200), (219, 209), (226, 213), (262, 210),
     (272, 205), (300, 204), (300, 330), (290, 350), (272, 378), (262, 381), (253, 381), (258, 372), (258, 364), (246, 361),
     (222, 360), (218, 366), (221, 373), (232, 377), (236, 380), (210, 383), (200, 381), (199, 368), (203, 358), (206, 345),
     (209, 339), (210.5, 330), (208, 318), (205, 305), (201, 288), (197, 272), (192, 268), (184, 268), (178, 271), (165, 269),
     (158, 262), (150, 263), (136, 262), (118, 257), (100, 250), (60, 240)],
    [(231, 441), (238, 440), (256, 438), (262, 452), (258, 470), (231, 470)],
    [(410, 160), (440, 160), (440, 203), (412, 202), (409, 199), (412, 184)],
    [(232, 186), (263, 184), (264, 212), (232, 212)],
    [(362, 166), (414, 166), (412, 179), (401, 181.5), (392, 183.5), (383, 187), (376, 191.5), (371, 196), (364, 190)]]
HUB, RIM = (401.5, 404), (57, 81)
BICYCLE_SCALE = .75


def bicycle():
    frame = read("art/raw/epic_vhs_cyclist_base.png")[:512, :512]
    shape = frame.shape[:2]
    ys, xs = np.mgrid[0:512, 0:512]
    oval = lambda x, y, rx, ry: np.clip((1 - np.hypot((xs - x) / rx, (ys - y) / ry)) * min(rx, ry) + .5, 0, 1).astype(np.float32)
    pink = np.minimum(frame[..., 0], frame[..., 2]) - frame[..., 1]
    alpha = np.clip(1 - (pink - 30) / 60, 0, 1)
    rgb = np.clip(frame - np.clip(pink, 0, None)[..., None] * np.array([.92, 0, .92]), 0, 255)
    alpha *= 1 - covers(shape, RIDER)
    # In the front hoop only the fork, the stay and the hub stay: its spokes are drawn turning by the game.
    kept = np.maximum(covers(shape, [
        [(352, 318), (366, 318), (378, 345), (393, 385), (410, 392), (412, 410), (392, 418), (383, 404), (372, 372), (360, 340)],
        [(318, 398), (392, 398), (392, 411), (318, 411)]]), oval(403, 407, 17, 18))
    alpha *= 1 - oval(*HUB, *RIM) * (1 - kept)
    # The seat tube goes on behind her boot: it is the same tube, further down.
    down = np.float32([[1, 0, 14.5], [0, 1, 45]])
    tube = cv2.warpAffine(cover(shape, [(190, 284), (203, 282), (211, 331), (198, 334)]) * alpha.astype(np.float32), down, (512, 512))
    tube *= alpha < .6
    rgb = rgb * (1 - tube[..., None]) + cv2.warpAffine(rgb.astype(np.float32), down, (512, 512)) * tube[..., None]
    bike = np.dstack([rgb, np.maximum(alpha, tube) * 255]).astype(np.float32)
    # The saddle she sat on, and the two grips her hands were on.
    grain = cv2.GaussianBlur(np.random.default_rng(7).normal(0, 1, shape).astype(np.float32), (0, 0), 1.1) * 26
    leather = np.dstack([104 + grain, 60 + grain * .7, 42 + grain * .55]) * np.clip(1.38 - (ys - 250) / 24 * .95, .42, 1.35)[..., None]
    saddle = [(150, 262), (152, 254), (162, 249.5), (180, 250), (200, 254.5), (221, 256), (228, 260), (221, 265), (205, 266.5),
              (193, 271), (172, 274), (157, 271)]
    lay(bike, leather.clip(0, 255), cover(shape, saddle))
    lay(bike, (20, 14, 13), cover(shape, saddle, width=2.2))
    post = [(187, 270), (194, 270), (199, 288), (192, 288)]
    lay(bike, (120, 112, 112), cover(shape, post) * .95)
    lay(bike, (20, 14, 13), cover(shape, post, width=1.6) * .9)
    for grip, shine in (
        ([(224, 198), (264, 190.5), (267, 205.5), (229, 211)], [(228, 201), (262, 194), (262.6, 196.6), (228.6, 203.6)]),
        ([(409, 183), (433, 180), (437, 184), (436, 193), (411, 198.5)], [(412, 186), (433, 183), (433.5, 185.4), (412.5, 188.6)])):
        lay(bike, (47, 40, 41), cover(shape, grip))
        lay(bike, (112, 100, 98), cover(shape, shine) * .8)
        lay(bike, (18, 12, 12), cover(shape, grip, width=2.2))
    bike, box = trimmed(bike)
    k = BICYCLE_SCALE
    return scaled(bike, k), {"foot": (.5, .97), "hub": ((HUB[0] - box[0]) * k, (HUB[1] - box[1]) * k), "rim": (RIM[0] * k, RIM[1] * k)}


# --- the ferryman under the pine -------------------------------------------------------------------------------------

COOK_TOP = 628  # The cook is the lower left quarter of the passengers' sheet.
COOK_ARM = [(4, 1022), (18, 975), (44, 922), (78, 880), (101, 850), (102, 800), (118, 764), (150, 749), (214, 757), (226, 790),
            (217, 822), (168, 866), (142, 905), (120, 958), (114, 984), (126, 1000), (142, 1022), (150, 1050), (126, 1070),
            (60, 1074), (18, 1060)]
CAPPED = [(967, 312), (969, 292), (987, 260), (1014, 239), (1050, 220), (1064, 218), (1100, 224), (1120, 228), (1134, 242),
          (1135, 258), (1142, 262), (1147, 276), (1147, 316), (1138, 330), (1139, 364), (1131, 377), (1120, 384), (1116, 398),
          (1108, 414), (1060, 418), (1034, 404), (1016, 390), (1012, 377), (985, 378), (966, 350)]
# In the film of the pines he is turned over, each of his pixels this much of one of the film's, with the fist that held
# the drumsticks where the branch leaves the trunk. Both pictures are the same piece of that film, two pixels to one.
FERRYMAN_SCALE, HOLDING, BRANCH = .13, (430, 1150 - COOK_TOP), (653, 402.5)
ELBOW, LOWERED = (100, 1030 - COOK_TOP), 120
FERRYMAN_BOX, FERRYMAN_DENSITY = (620, 326, 92, 102), 2
# The wood in front of him, in the film's pixels. The film draws it again over his bust: PINE in src/render/escape-film.ts.
PINE = [(712, 401), (690, 403.1), (672, 404.9), (664, 405.2), (657, 401), (645, 390.8), (633, 380.4), (624, 372.7),
        (618, 367.5), (618, 378.7), (623, 383), (634, 393.8), (641, 400.6), (645.6, 406), (644.5, 409.6), (637, 411.2),
        (622, 412.6), (618, 413), (618, 430), (712, 430)]
BARK = np.array([46, 38, 32], np.float32)


def in_the_wood(layer):
    """A layer of the cook in the light of the wood: no black and no colour stronger than the mist leaves at that
    distance, brighter on the side of the clearing, and the sky on what faces up."""
    lab = to_lab(layer[..., :3])
    clearing = np.interp(np.linspace(0, 1, lab.shape[1]), [0, .16, .42, .75, 1], [1.1, 1.12, 1.03, .86, .74])
    light = np.clip((lab[..., 0] - 7) / 77, 0, 1) * clearing[None]
    lab[..., 0] = 17 + 59 * np.clip(light, 0, 1) ** 1.06
    lab[..., 1] = lab[..., 1] * .79 + .6
    lab[..., 2] *= .7
    rgb, alpha = to_rgb(lab), layer[..., 3] / 255
    above = np.zeros_like(alpha)
    above[8:] = cv2.GaussianBlur(alpha, (0, 0), 3)[:-8]
    sky = cv2.GaussianBlur(np.clip(alpha - above, 0, 1), (0, 0), 2.2) * alpha
    rgb = rgb + (np.array([188, 177, 170]) - rgb) * (np.clip(sky * 1.5, 0, 1) * .45)[..., None]
    return np.dstack([rgb, layer[..., 3]]).astype(np.float32)


def behind_the_pine(layer, lowered=0):
    """A layer of the cook where he stands in the film, as soft as its painting; `lowered`: degrees about his elbow."""
    x, y, w, h = FERRYMAN_BOX
    k, d = FERRYMAN_SCALE, FERRYMAN_DENSITY
    turn = np.vstack([cv2.getRotationMatrix2D(ELBOW, -lowered, 1), [0, 0, 1]])
    place = np.array([[-k, 0, BRANCH[0] + k * HOLDING[0] - x], [0, k, BRANCH[1] - k * HOLDING[1] - y]]) * d
    flat = np.dstack([layer[..., :3] * layer[..., 3:] / 255, layer[..., 3]]).astype(np.float32)
    flat = cv2.warpAffine(cv2.GaussianBlur(flat, (0, 0), .27 / k), place @ turn, (w * d, h * d), flags=cv2.INTER_CUBIC).clip(0, 255)
    flat[..., :3] = np.where(flat[..., 3:] > 0, flat[..., :3] * 255 / np.maximum(flat[..., 3:], 1), 0)
    return flat.clip(0, 255)


def ferryman():
    """Returns his bust, and his hands with the shade they throw on the coat and on the bark."""
    cook = read("src/assets/escape-passengers.webp", "RGBA")[COOK_TOP:1254, :627]
    shape = cook.shape[:2]
    at = lambda points: [(x, y - COOK_TOP) for x, y in points]
    rgb, alpha = cook[..., :3], cook[..., 3] / 255
    # The drumsticks he holds go, then his head.
    sticks = covers(shape, [at(p) for p in (
        [(484, 950), (500, 946), (512, 956), (541, 962), (541, 985), (462, 1122), (424, 1112)],
        [(394, 1180), (424, 1180), (424, 1256), (368, 1256), (368, 1236)])])
    half = cv2.resize(rgb, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA).clip(0, 255).astype(np.uint8)
    hole = (cv2.resize(sticks, half.shape[1::-1]) > .02).astype(np.uint8)
    filled = cv2.resize(cv2.inpaint(half, hole, 5, cv2.INPAINT_TELEA), shape[::-1], interpolation=cv2.INTER_CUBIC)
    soft = cv2.GaussianBlur(sticks, (0, 0), 1.2)[..., None]
    rgb = rgb * (1 - soft) + filled.astype(np.float32) * soft
    alpha = alpha * (1 - cover(shape, at([
        (188, 612), (446, 612), (446, 860), (414, 872), (409, 900), (398, 925), (312, 925), (298, 905), (291, 882), (270, 880),
        (236, 815), (227, 792), (226, 750), (196, 748)])))
    # White cotton becomes an oilskin: its orange deepens with every fold. Bare skin is told from it by its colour.
    lab = to_lab(rgb)
    light = lab[..., 0]
    near = cv2.GaussianBlur(covers(shape, [at(COOK_ARM), at([
        (380, 1100), (470, 1090), (500, 1150), (600, 1120), (612, 1190), (606, 1256), (440, 1256), (380, 1200)])]), (0, 0), 2)
    bare = np.clip((cv2.GaussianBlur(np.hypot(lab[..., 1], lab[..., 2]), (0, 0), 2.2) - 20) / 6, 0, 1)
    bare = (bare * bare * (3 - 2 * bare) * near)[..., None]
    t = np.clip((light - 12) / 72, 0, 1)[..., None]
    dark, mid, lit = np.array([44, 27, 20]), np.array([132, 78, 46]), np.array([186, 128, 82])
    oilskin = np.where(t < .62, dark + (mid - dark) * (t / .62), mid + (lit - mid) * ((t - .62) / .38))
    line = np.clip((14 - light) / 10, 0, 1)[..., None]
    oilskin = oilskin * (1 - line) + rgb * line
    # The band that shines in a car's lights.
    band = cover(shape, at([(258, 1040), (452, 1046), (448, 1078), (250, 1072)]))[..., None] * .8
    oilskin += (np.array([214, 200, 170]) * np.clip(light / 88, .3, 1.05)[..., None] - oilskin) * band
    body = np.dstack([oilskin * (1 - bare) + rgb * bare, alpha * 255]).astype(np.float32)
    # The raised forearm is a layer of its own, and the shoulder ends at its sleeve.
    arm = body.copy()
    arm[..., 3] *= cover(shape, at(COOK_ARM))
    body[..., 3] *= cover(shape, at([
        (114, 943), (121, 972), (133, 1002), (139, 1030), (137, 1058), (134, 1078), (146, 1092), (151, 1130), (160, 1254),
        (640, 1254), (640, 600), (114, 600)])) * (1 - cover(shape, at([
            (90, 700), (236, 700), (236, 800), (222, 838), (176, 872), (150, 912), (128, 938), (110, 944), (90, 944)])))

    # The capped man's head: his cap darker, his hair and moustache gone grey.
    group = read("art/raw/por_group.png")
    pink = np.minimum(group[..., 0], group[..., 2]) - group[..., 1]
    head = cover(group.shape[:2], CAPPED, fine=2) * (1 - np.clip((pink - 40) / 60, 0, 1))
    lab = to_lab(group - np.clip(pink, 0, None)[..., None] * np.array([.9, 0, .9]) * (pink > 30)[..., None])
    cap = cover(group.shape[:2], [
        (966, 312), (969, 292), (987, 260), (1014, 239), (1050, 218), (1100, 222), (1136, 238), (1136, 262), (1120, 268),
        (1104, 252), (1092, 246), (1066, 252), (1036, 270), (1018, 284), (998, 300), (980, 322)], fine=2)[..., None]
    lab = lab * (1 - cap) + (lab * np.array([.62, .12, .12]) + np.array([2, 0, -5])) * cap
    hair = cover(group.shape[:2], [
        (966, 340), (980, 318), (1010, 286), (1026, 284), (1036, 322), (1042, 350), (1070, 356), (1076, 322), (1092, 314),
        (1130, 322), (1138, 344), (1138, 378), (1040, 380), (1012, 380), (980, 378)], fine=2)
    hair = hair * np.clip((42 - lab[..., 0]) / 22, 0, 1) * np.clip((26 - np.hypot(lab[..., 1], lab[..., 2])) / 14, 0, 1)
    lab[..., 0] += hair * 26
    lab[..., 1:] *= (1 - hair * .6)[..., None]
    k, tilt, chin, neck = 1.27, np.deg2rad(-4), (1068, 382), (353, 884 - COOK_TOP)
    c, s = np.cos(tilt) * k, np.sin(tilt) * k
    move = np.float32([[c, -s, neck[0] - (c * chin[0] - s * chin[1])], [s, c, neck[1] - (s * chin[0] + c * chin[1])]])
    face = cv2.warpAffine(to_rgb(lab).astype(np.float32), move, shape[::-1], flags=cv2.INTER_CUBIC)
    head = cv2.warpAffine(head.astype(np.float32), move, shape[::-1])
    # The collar stays in front of his neck, over the dark of the coat's inside.
    collar = cover(shape, at([(262, 880), (290, 874), (300, 888), (318, 912), (332, 934), (410, 934), (414, 905), (416, 874),
                              (440, 884), (470, 1000), (250, 1000)]))
    collar[:905 - COOK_TOP] = 0
    inside = cover(shape, at([(286, 880), (414, 860), (416, 934), (300, 934)]))
    man = np.zeros_like(body)
    lay(man, (92, 56, 40), inside)
    lay(man, face, head)
    lay(man, body[..., :3], body[..., 3] / 255 * np.maximum(collar, 1 - np.maximum(head, inside)))

    fist = man.copy()
    fist[..., 3] *= cover(shape, at([(386, 1108), (400, 1098), (440, 1096), (470, 1108), (480, 1133), (482, 1168), (470, 1200),
                                     (440, 1208), (400, 1194), (384, 1168)]))
    bust = behind_the_pine(in_the_wood(man))
    hands = [behind_the_pine(in_the_wood(fist)), behind_the_pine(in_the_wood(arm), LOWERED)]

    # What the wood and his own arms keep from the light.
    x, y, w, h = FERRYMAN_BOX
    d = FERRYMAN_DENSITY
    dim = lambda mask, down, left, spread: cv2.GaussianBlur(
        cv2.warpAffine(mask, np.float32([[1, 0, -left * d], [0, 1, down * d]]), mask.shape[::-1]), (0, 0), spread * d)
    wood = cv2.GaussianBlur(cover((h * d, w * d), [((px - x) * d, (py - y) * d) for px, py in PINE]), (0, 0), .4 * d)
    film_y, film_x = np.mgrid[0:h * d, 0:w * d] / d + np.array([y, x])[:, None, None]
    bark = np.interp(film_x[0], [622, 637, 652, 664, 690, 712], [412.6, 411.2, 409.5, 405.2, 403.1, 401])[None]
    held = np.maximum(np.clip(1 - (bark - film_y) / 20, 0, 1) ** 2 * .55, dim(wood, 2.4, 0, 1.1) * (film_y < bark - 4) * .45)
    bust[..., :3] += (BARK - bust[..., :3]) * held[..., None]
    arms = np.maximum(hands[0][..., 3], hands[1][..., 3]) / 255
    shade = np.maximum(dim(arms, 2.6, 1.6, 1.7) * .62, dim(arms, 1.1, 0, .6) * .55) * np.maximum(wood, bust[..., 3] / 255)
    front = np.zeros_like(bust)
    lay(front, BARK, shade)
    for hand in hands:
        lay(front, hand[..., :3], hand[..., 3] / 255)
    return (bust, {}), (front, {})


# --- writing ---------------------------------------------------------------------------------------------------------

def main():
    args = sys.argv[1:]
    sheet_dir = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
    bust, forearm = ferryman()
    made = {
        "road_mail_run": mail_run(), "road_mail": neighbour("road_mail"), "road_mechanic": neighbour("road_mechanic"),
        "road_camper": camper(), "road_camper_arm": camper_arm(), "road_bicycle": bicycle(),
        "road_ferryman": bust, "road_ferryman_arm": forearm,
    }
    listing = json.loads(LISTING.read_text())
    for key, (picture, facts) in made.items():
        picture = picture.clip(0, 255).astype(np.uint8)
        Image.fromarray(picture, "RGBA").save(SPRITES / f"{key}.webp", quality=90, method=6)
        height, width = picture.shape[:2]
        listing[key] = {"file": f"sprites/{key}.webp", "w": width, "h": height}
        if "foot" in facts:
            listing[key] |= {"footX": round(float(facts["foot"][0]), 4), "footY": round(float(facts["foot"][1]), 4)}
        rest = {k: tuple(round(float(n), 1) for n in v) for k, v in facts.items() if k not in ("foot", "cels")}
        print(f"✓ {key}.webp {width}x{height} {rest or ''}")
    LISTING.write_text(json.dumps(listing, indent=2, ensure_ascii=False))
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        for ground, colour in (("grass", (104, 92, 58)), ("night", (38, 42, 40))):
            wide = max(p.shape[1] for p, _ in made.values())
            board = Image.new("RGBA", (wide, sum(p.shape[0] + 8 for p, _ in made.values())), (*colour, 255))
            y = 0
            for picture, _ in made.values():
                board.alpha_composite(Image.fromarray(picture.clip(0, 255).astype(np.uint8), "RGBA"), (0, y))
                y += picture.shape[0] + 8
            board.convert("RGB").save(sheet_dir / f"roadside-people-{ground}.png")


if __name__ == "__main__":
    main()
