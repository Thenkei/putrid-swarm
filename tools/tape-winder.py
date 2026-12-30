"""The jammed cassette of the television corner: its shell, the hub that turns, the pencil, the table under them.

All of it is painted already. art/raw/epic_vhs_tape.png shows this very cassette lying on the recorder: its face is laid
straight, and what the painting hides is made out of what it shows. The bridge between the windows cuts both hubs in
half: the windows are drawn out towards it, and each reel is completed by its own visible half turned round. The label
gets a blank middle, sewn from its own paper, and is made narrower: the scene writes on it. The hub is built again,
round, from the cells of the left one, so that it can turn. The table is that of the same painting, seen from above, and
the pencil the one of the garage drawer.

python tools/tape-winder.py
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, ROOT, area, ink, moved, over, quad, read, resized, save, sewn, shifted

# Laid out on a sheet where the face of the cassette is 1427 x 675 pixels, then taken to the frame of the scene
# (vhs-winder.svg, 1000 x 500 units), FINE pixels a unit: SCALE times smaller, the column MIDDLE in its middle, the row
# TOP twenty units down.
WIDE, HIGH, FINE = 1600, 860, 1.5
SCALE, MIDDLE, TOP = .8906, 776, 44
CORNERS = [(543, 353), (1146, 287), (1287, 528), (622, 601)]
FACE = [(86.4, 54.4), (1513.6, 54.4), (1513.6, 729.6), (86.4, 729.6)]
DARK = np.float32((10, 13, 18))
yy, xx = np.mgrid[:HIGH, :WIDE].astype(np.float32)


def ease(value, start, end):
    t = np.clip((value - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def bent(picture, x, y):
    return cv2.remap(picture, x.astype(np.float32), y.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


painting = read(RAW / "epic_vhs_tape.png")
flat = moved(painting, cv2.getPerspectiveTransform(np.float32(CORNERS), np.float32(FACE)), (WIDE, HIGH)).clip(0, 255)
# At night the window is blue; the cassette is freed by day.
cold = np.maximum(flat[..., :1] - flat[..., 1:].max(2, keepdims=True), 0)
flat = flat - cold * np.float32((.34, .06, -.12))

# --- The hub, unrolled: five cells of the left one, three times round, each third from the middle of a cell to the
# middle of another. Its circles, a little uneven in the painting, are drawn true: where each stands at a few angles.
HUB, HUB_SIZE = 104, 232
ANGLES = [90, 110, 130, 160, 180, 200, 230, 260]
HOLE, RING, RIM = [.25, .26, .27, .29, .30, .30, .315, .32], [.65, .68, .70, .717, .717, .71, .71, .67], [1.01, 1, 1.01, 1.01, 1, .99, 1, 1]
FIRST, LAST = 121.6, 241.4


def hub():
    v, u = (np.mgrid[:HUB_SIZE, :HUB_SIZE].astype(np.float32) + .5 - HUB_SIZE / 2) / HUB
    r, turn = np.hypot(u, v), np.degrees(np.arctan2(v, u)) % 120

    def cells(turn):
        a = FIRST + turn * (LAST - FIRST) / 120
        hole, ring, rim = (np.interp(a, ANGLES, k) for k in (HOLE, RING, RIM))
        far = np.where(r < .3, r / .3 * hole, np.where(r < .7, hole + (r - .3) / .4 * (ring - hole), ring + (r - .7) / .3 * (rim - ring)))
        return bent(flat, 555 + far * np.cos(np.radians(a)) * 139, 449 + far * np.sin(np.radians(a)) * 104)
    out = over(cells(turn), cells(turn - 120), .5 * ease(turn, 115, 120)[..., None])
    out = over(out, cells(turn + 120), .5 * (1 - ease(turn, 0, 5))[..., None])
    # The hole goes down into the dark.
    out = over(DARK, out, (.12 + .88 * ease(r, .10, .31))[..., None])
    return out, (1 - ease(r, 1.0, 1.02))[..., None]


wheel, wheel_solid = hub()

# --- The label comes off: the plain plastic of the bridge under it, and the grain of the shell above and below.
label_there = flat[180:650, 600:1080].copy()
for (l, t, r, b), spots in (((612, 218, 1072, 616), [(577, 250, 606, 600), (1077, 250, 1105, 600)]),
                            ((612, 194, 1072, 222), [(560, 132, 1100, 196)]), ((612, 612, 1072, 640), [(560, 640, 1100, 700)])):
    lining = np.zeros_like(flat)
    lining[t - 8:b + 8, l - 8:r + 8] = sewn(flat, spots, b - t + 16, r - l + 16, seed=3, tries=160)
    flat = over(flat, lining, area((HIGH, WIDE), [(l, t), (r, t), (r, b), (l, b)], 2.5))

# --- The windows are drawn out towards the bridge, whose own columns close up; above and below nothing moves.
here, there = np.float32([(0, 0), (480, 480), (624, 554), (646, 576), (800, 800), (954, 1082), (976, 1104), (1120, 1180), (1600, 1600)]).T
band = (ease(yy, 214, 224) * (1 - ease(yy, 604, 614)))[..., None]
shell = over(flat, bent(flat, np.interp(xx, here, there), yy), band)

# A reel: its middle on the sheet; in the painting its middle and its half widths, the side it shows, how far from its
# axis the bridge ends, and how far the window goes up and down, in radii of the hub.
REELS = [(394, 418, 555, 449, 139, 104, -1, .13, 1.72, 1.26), (1206, 418, 1099, 450, 107, 100, 1, .27, 1.72, 1.26)]
PANES = [[(196, 252), (606, 252), (621, 266), (621, 570), (606, 586), (214, 586), (192, 570), (168, 500), (160, 430), (164, 350), (178, 290)],
         [(994, 252), (1404, 252), (1422, 290), (1438, 350), (1442, 430), (1434, 500), (1410, 570), (1388, 586), (994, 586), (979, 570), (979, 266)]]


def wound(px, py, cx, cy, rx, ry, side, bridge, up, down):
    u, v = (xx - px) / HUB, (yy - py) / HUB
    r = np.hypot(u, v)

    def half(sign):
        a = np.arctan2(sign * v, sign * side * u)
        a = np.where(np.abs(a) > np.pi / 2, np.sign(a) * np.pi / 2, a)
        a *= 1 - np.arcsin(np.clip(bridge / np.maximum(r, bridge), 0, 1)) / (np.pi / 2)
        a = np.clip(a, -np.arcsin(up / np.maximum(r, up)), np.arcsin(down / np.maximum(r, down)))
        return bent(flat, cx + side * r * np.cos(a) * rx, cy + r * np.sin(a) * ry)
    # The two halves melt into each other over a wide angle: the sheen of a reel has no edge.
    return over(half(-1), half(1), ease(side * u / np.maximum(r, .05), -.7, .7)[..., None])


for reel, points in zip(REELS, PANES):
    pane = area((HIGH, WIDE), points, .8)
    deep = cv2.distanceTransform((pane[..., 0] > .5).astype(np.uint8), cv2.DIST_L2, 5)
    # Sunk in the shell: its edge keeps the light off it, the one above more than the others.
    shade = (.4 + .6 * ease(deep, 0, 13)) * (.45 + .55 * ease(yy, 250, 288))
    shell = over(shell, wound(*reel) * shade[..., None], pane)


def placed(picture, solid, x, y):
    """A small picture, its middle on a point of the sheet."""
    h, w = picture.shape[:2]
    to = np.float32([[1, 0, x - w / 2], [0, 1, y - h / 2]])
    return moved(picture, to, (WIDE, HIGH)), moved(solid, to, (WIDE, HIGH)).clip(0, 1)


# Both hubs stand a little out of their reel. The left one stays there; the scene turns the other over its own shadow.
for x, y in ((394, 418), (1206, 418)):
    picture, solid = placed(wheel, wheel_solid, x, y)
    shell *= 1 - .62 * shifted(solid, 5, 7, 6)
    if x < 800:
        shell = over(shell, picture, solid)

# --- The label: a blank middle sewn from the paper left clear between its lines; then 150 columns go, and its two ends
# meet.
CLOSED, JOIN = 150, 178
h, w = label_there.shape[:2]
clean = [(96, 62, 400, 92), (96, 131, 400, 160), (90, 206, 400, 235), (84, 272, 160, 340), (335, 272, 400, 340)]
fresh = sewn(label_there, clean, h, w, seed=5, tries=160)
# The light on the paper, as those clear parts have it: broad, and carried over what was written.
seen = np.max([area((h, w), [(l, t), (r, t), (r, b), (l, b)], 0) for l, t, r, b in clean], 0)
broad = lambda picture: cv2.GaussianBlur(picture * seen, (0, 0), 45) / cv2.GaussianBlur(seen, (0, 0), 45)[..., None]
fresh *= broad(label_there) / cv2.GaussianBlur(fresh, (0, 0), 45)
blank = over(label_there, fresh, area((h, w), [(84, 84), (240, 70), (410, 84), (414, 250), (404, 404), (240, 410), (84, 402), (76, 250)], 7))
join = ease(np.arange(w - CLOSED, dtype=np.float32), JOIN - 12, JOIN + 12)[None, :, None]
blank = over(blank[:, :w - CLOSED], blank[:, CLOSED:], join)
# What is paper there, and not the dark shell round it.
light = cv2.GaussianBlur(blank, (0, 0), 1.2)
body = ((light[..., 2] > 92) & (light[..., 2] > light[..., 0] * 1.35)).astype(np.uint8)
count, parts, stats, _ = cv2.connectedComponentsWithStats(body)
body = cv2.morphologyEx((parts == 1 + stats[1:, cv2.CC_STAT_AREA].argmax()).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
outline = max(cv2.findContours(body, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)
label, solid = placed(blank, area(body.shape, outline[:, 0], 1), 801, 415)
shell *= 1 - .75 * shifted(solid, 4, 6, 5)
shell = over(shell, label, solid)

# --- What stands out of the table: the face, and the two sides turned to us, the near one drawn in a little.
NEAR, FOOT = 745, .6
OUTLINE = [(100, 49), (300, 47.5), (800, 46), (1300, 44), (1495, 43.5), (1510, 47), (1521, 57), (1525, 72), (1524, 110), (1521, 180), (1519, 260),
           (1518, 420), (1517.5, 600), (1518, 700), (1516, 716), (1510, 730), (1495, 752), (1480, 775), (1465, 800), (1453, 815), (1440, 823),
           (1200, 827.5), (900, 831), (600, 835), (300, 838), (80, 841), (60, 838), (48, 828), (42, 815), (39, 795), (37, 720), (36, 600), (34, 500),
           (33, 400), (31, 320), (27, 262), (28, 230), (33, 198), (42, 165), (52, 135), (62, 105), (72, 80), (79, 65), (88, 54)]
rim = [(x, y if y < NEAR else NEAR + (y - NEAR) * FOOT) for x, y in OUTLINE]
shell = bent(shell, xx, np.where(yy < NEAR, yy, NEAR + (yy - NEAR) / FOOT))
shell = ink(shell, rim + rim[:1], 2.2, DARK, .8, .8)
solid = area((HIGH, WIDE), rim, .7)
under = np.maximum(.9 * shifted(solid, 3, 9, 7), .62 * shifted(solid, 16, 24, 20))
size = round(1000 * FINE), round(500 * FINE)
to = np.float32([[SCALE, 0, size[0] / 2 - SCALE * MIDDLE], [0, SCALE, 20 * FINE - SCALE * TOP]])
veil = moved(solid + under * (1 - solid), to, size).clip(0, 1)
paint = moved(shell * solid + DARK * .4 * under * (1 - solid), to, size) / np.maximum(veil, 1e-2)
save(ASSETS / "tape-shell.webp", paint, 84, veil)

# --- The hub alone, as large as it stands on the shell, in the cooler light of its side.
side = round(HUB_SIZE * SCALE)
veil = resized(wheel_solid, side, side).clip(0, 1)
save(ASSETS / "tape-hub.webp", resized(wheel * wheel_solid, side, side) * np.float32((1.12, .97, .87)) / np.maximum(veil, 1e-2), 86, veil)

# --- The pencil, leaning out of the hub: how its middle line runs in the drawer, and where it goes, in units from the
# middle of the hub. Its point is lost in the dark of the hole.
drawer = read(ROOT / "src/assets/garage-drawer-notebook.webp")
PENCIL = [(1241.5, 335), (1240, 342), (1240.5, 355), (1240.5, 380), (1241, 389), (1246, 410), (1250, 428), (1256, 452), (1262, 478), (1265, 494), (1269, 510),
          (1271, 520), (1274, 528), (1278, 532.5), (1284, 533.5), (1291, 531), (1296, 527), (1298.5, 522), (1297.5, 512), (1295.5, 504), (1293.5, 490), (1290, 478),
          (1287.5, 470), (1284, 454), (1280, 438), (1276, 420), (1271, 400), (1267, 382), (1262, 375), (1256, 362), (1249, 349), (1244.5, 337)]
SMALL, STOUT, LEAN = 4, 1.35, 212
root, along = np.float32((1254, 384)), np.degrees(np.arctan2(195, 44))
frame = (-142, -100, 164, 122)
fine = FINE * SMALL
a, k = np.radians(LEAN - along), STOUT * SMALL
grip = 8 * np.float32((np.cos(np.radians(LEAN)), np.sin(np.radians(LEAN)))) - np.float32(frame[:2])
turned = np.float32([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]) * k
to = np.hstack([turned, (grip * fine - turned @ root)[:, None]])
size = round(frame[2] * fine), round(frame[3] * fine)
solid = area(size[::-1], np.float32(PENCIL) @ turned.T + to[:, 2], 1.5)
v, u = np.mgrid[:size[1], :size[0]].astype(np.float32) / fine
away = (u + frame[0]) * np.cos(np.radians(LEAN)) + (v + frame[1]) * np.sin(np.radians(LEAN))
pencil = moved(drawer, to, size)
pencil = ink(pencil, np.vstack([np.float32(PENCIL), PENCIL[:1]]) @ turned.T + to[:, 2], 1.9 * SMALL, DARK, .85, 1.5)
pencil = over(DARK, pencil, (.25 + .75 * ease(away, 6, 24))[..., None])
solid = solid * ease(away, 2, 13)[..., None]
size = round(frame[2] * FINE), round(frame[3] * FINE)
veil = resized(solid, *size).clip(0, 1)
save(ASSETS / "tape-pencil.webp", resized(pencil * solid, *size) / np.maximum(veil, 1e-2), 88, veil)

# --- The table: three boards of the one in the painting, seen from above.
W, H, GAP = 1280, 512, 172
wood = quad(painting, [(0, 893), (1536, 872), (1536, 948), (0, 1004)], [(0, 0), (1536, 0), (1536, GAP + 16), (0, GAP + 16)], (1536, GAP + 16))
low = cv2.GaussianBlur(cv2.copyMakeBorder(wood, 90, 90, 90, 90, cv2.BORDER_REFLECT), (0, 0), 60)[90:-90, 90:-90]
wood = (wood / low * np.float32((24, 58, 112))).clip(0, 255)
table = np.zeros((H, W, 3), np.float32)
# Its one knot shows once.
for i, board in enumerate((wood[:, :1170], wood[:, 256:], wood[::-1, 1150:60:-1])):
    board, top = resized(board, W, GAP + 16), i * GAP - 2
    rows = slice(max(top, 0), min(top + GAP + 16, H))
    table[rows] = board[rows.start - top:rows.stop - top]
    if i:
        table = ink(table, [(-9, top + 1), (320, top), (900, top + 2), (W + 9, top + 1)], 3.4, DARK, .92, .8)
        table = ink(table, [(-9, top + 4), (320, top + 3), (900, top + 5), (W + 9, top + 4)], 1.3, (70, 130, 196), .5, .8)
v, u = np.mgrid[:H, :W].astype(np.float32) / H
lamp = np.exp(-((u - .55) ** 2 / .9 + (v - .1) ** 2 / .55))[..., None]
table *= .42 + np.float32((.34, .46, .54)) * lamp
save(ASSETS / "tape-table.webp", table, 74)

spots = [(round((x - MIDDLE) * SCALE / FINE + 500, 1), round((y - TOP) * SCALE / FINE + 20, 1)) for x, y in ((394, 418), (1206, 418), (801, 415), (0, 113))]
print("left hub, right hub, label, line of the door, in units:", spots, "- hub", round(side / FINE, 1), "across, pencil", frame)
