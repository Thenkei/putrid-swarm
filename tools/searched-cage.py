"""The parcel cage of the post office once it was searched: its left half empty, and its padlock left hanging open.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/searched-cage.py [--sheet out.png]

Writes src/assets/searched-cage.webp, laid back on the plate by src/scenes/searched.ts.

The frame of the door, its hinges and the side of the cage stay as they were painted. Behind the mesh there are only the
shelves now, in their own wood (the lids of the parcels that stood on them), and the dark of the cage; the mesh is drawn
again over it where it ran, in the brown it has over the dark in the other half. The padlock keeps its paint: its case
comes down off the short leg of the shackle and swings from the long one.
"""
import sys

import cv2
import numpy as np
from PIL import Image

from retouch import ASSETS, RAW, area, curve, ink, over, plated, quad, read, save, shifted

PLATE = read(RAW / "plate_loc_post.png")
SHAPE, SIZE = PLATE.shape[:2], PLATE.shape[1::-1]
# What is kept of the plate as the game has it, 1280 pixels wide: left, top, right, bottom.
KEPT = (948, 148, 1062, 410)
yy, xx = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32)
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))
DARK = np.float32((17, 17, 22))

# The door opening, from the side of the cage to its middle post. Each line is given by its height at both ends.
LEFT, RIGHT = 1163., 1240.
line = lambda a, b: lambda x: a + (x - LEFT) * (b - a) / (RIGHT - LEFT)
TOP, SHELF, BAR, LOW, FOOT = line(193, 212), line(262.5, 286), line(328, 345), line(337.5, 356), line(459, 481.5)
# In the lower half a parcel stood against the side of the cage, a little further to the left.
SIDE = 1159.4
band = lambda a, b, soft=.5, start=LEFT: area(SHAPE, [(start, a(start)), (RIGHT, a(RIGHT)), (RIGHT, b(RIGHT)), (start, b(start))], soft)
raised = lambda edge, by: lambda x: edge(x) - by

# The back of the cage: the dark there is under the shelf, a little warmer where the light comes in from above.
deep = PLATE * 0 + DARK
rng = np.random.default_rng(4)
mottle = cv2.GaussianBlur(rng.normal(0, 1, SHAPE).astype(np.float32), (0, 0), 3.2)[..., None] * 9
out = PLATE.copy()
inside = np.maximum(band(TOP, BAR), band(LOW, FOOT))
inside = np.maximum(inside, band(lambda x: 394 + (x - LEFT) * .28, FOOT, .5, SIDE))
glow = np.maximum(1 - ease(yy - TOP(xx), 8, 70), .55 * (1 - ease(yy - LOW(xx), 0, 60)))[..., None]
back = deep + mottle * .4 + glow * np.float32((14, 20, 30))
# The planks of the back wall, and the post at the corner.
back = over(back, np.float32((38, 42, 54)), area(SHAPE, [(1150, 170), (1171.5, 170), (1171.5, 490), (1150, 490)], .5))
back = ink(back, [(1171.8, 170), (1171.8, 490)], 1.4, (9, 9, 12), .95, .5)
for x in (1190, 1209, 1227):
    back = ink(back, [(x, 180), (x, 480)], 1.2, (9, 9, 12), .8, .6)
    back = ink(back, [(x + 1.6, 180), (x + 1.6, 480)], .8, (40, 46, 58), .45, .6)
out = over(out, back, inside)


def boards(front, depth, light):
    """A shelf seen from above: the lid of a parcel, turned to run with it, darker towards the back."""
    lid = [(1262, 262), (1307, 258), (1307, 276), (1264, 271)]
    near, far = front, raised(front, depth)
    shelf = quad(PLATE, lid, [(LEFT, far(LEFT)), (RIGHT + 40, far(RIGHT + 40)), (RIGHT + 40, near(RIGHT + 40)), (LEFT, near(LEFT))], SIZE)
    worn = shelf.mean(2, keepdims=True).clip(0)
    # A brown wood, a little of the red of the parcels left in it.
    shelf = (worn / max(1., float(worn[band(far, near)[..., 0] > .5].mean()))) ** .8 * np.float32((58, 82, 116)) * light
    return shelf * (.42 + .58 * ease(yy - far(xx), 0, depth)[..., None])


for front, depth, light in ((SHELF, 13, .92), (BAR, 15, 1.12), (FOOT, 21, 1.02)):
    where = band(raised(front, depth), front, .5, SIDE if front is FOOT else LEFT)
    out = over(out, boards(front, depth, light), where)
    out = ink(out, [(LEFT, front(LEFT) - depth), (RIGHT, front(RIGHT) - depth)], 1.2, DARK, .8)
# The edge of the shelf, in the light, and what is dark under it.
out = over(out, np.float32((50, 78, 122)), band(SHELF, raised(SHELF, -2.8), .4))
out = ink(out, [(LEFT, SHELF(LEFT)), (RIGHT, SHELF(RIGHT))], .8, (92, 134, 184), .75, .4)
out = ink(out, [(LEFT, SHELF(LEFT) + 3.6), (RIGHT, SHELF(RIGHT) + 3.6)], 1.3, DARK, .95)
# A scrap of kraft paper and a length of string: something stood here.
for front, x, turn in ((BAR, 1196, 1), (FOOT, 1213, -1)):
    y = front(x) - 7
    scrap = [(x - 7, y - 1), (x + 2, y - 3.4), (x + 8, y + .4), (x + 4 * turn, y + 3.2), (x - 4, y + 3)]
    out = out * (1 - .5 * shifted(area(SHAPE, scrap, .4), 1.5, 1.6, .8))
    out = over(out, np.float32((84, 128, 172)), area(SHAPE, scrap, .4))
    out = ink(out, [*scrap, scrap[0]], .9, DARK, .75, .4)
out = over(PLATE, out, inside)

# The mesh runs as before: seven wires down, the others along the slope of the door.
WIRE, SHEEN = np.float32((64, 80, 108)), np.float32((112, 136, 172))
mesh = out
for k, x in enumerate((1173.4, 1183.2, 1193, 1202.6, 1212.4, 1222.2, 1232.2)):
    sway = .5 * np.sin(k * 2.1)
    for a, b in ((TOP, BAR), (LOW, FOOT)):
        run = [(x + sway * np.sin(y / 17), y) for y in np.linspace(a(x), b(x), 12)]
        mesh = ink(mesh, [(u + 1.2, v) for u, v in run], 1.3, DARK, .8, .3)
        mesh = ink(mesh, run, 1.3, WIRE, 1, .28)
        # The light catches a wire here and there, not all along.
        mesh = ink(mesh, [(u - .3, v) for u, v in run[k % 4:k % 4 + 5]], .7, SHEEN, .7, .3)
for a, b, first, count in ((TOP, BAR, 12.4, 10), (LOW, FOOT, 9.6, 9)):
    for k in range(count):
        at = first + k * 13.1
        run = [(x, a(x) + at + (b(x) - a(x) - (b(LEFT) - a(LEFT))) * at / 130 + .5 * np.sin(x / 9 + k)) for x in np.linspace(SIDE - 2, RIGHT, 12)]
        if run[0][1] > b(LEFT) - 3:
            continue
        mesh = ink(mesh, [(u, v + 1.2) for u, v in run], 1.3, DARK, .8, .3)
        mesh = ink(mesh, run, 1.3, WIRE, 1, .28)
        mesh = ink(mesh, [(u, v - .3) for u, v in run[(k * 5) % 7:(k * 5) % 7 + 5]], .7, SHEEN, .75, .3)
out = over(PLATE, mesh, inside)

# The padlock comes off the door: the posts go on behind it, taken from just below.
FALL = 54
gone = area(SHAPE, [(1236, 334), (1250, 334), (1266, 352), (1267, 392), (1236, 396)], 1)
behind = cv2.warpAffine(out, np.float32([[1, 0, 0], [0, 1, -FALL]]), SIZE)
bare = out.copy()
posts = area(SHAPE, [(1240.6, 330), (1261, 330), (1261, 400), (1240.6, 400)], .5)
bare = over(bare, behind, gone * posts)
# Beside the posts: the bar of the shelf on the left, the mesh of the other half on the right.
right = cv2.warpAffine(out, np.float32([[1, 0, 0], [0, 1, -26.6]]), SIZE)
bare = over(bare, right, gone * area(SHAPE, [(1261, 366), (1270, 366), (1270, 400), (1261, 400)], .5))
left = cv2.warpAffine(out, np.float32([[1, 0, 9.8], [0, 1, 2.9]]), SIZE)
bare = over(bare, left, gone * area(SHAPE, [(1230, 332), (1240.6, 332), (1240.6, 400), (1230, 400)], .5))
# The plate it hung from is whole again.
plate = area(SHAPE, [(1251.5, 331.6), (1269, 334.4), (1269, 371.5), (1251.5, 368.6)], .5)
steel = quad(PLATE, [(1262.4, 336), (1268, 337), (1268, 368), (1262.4, 367)], [(1251.5, 331.6), (1269, 334.4), (1269, 371.5), (1251.5, 368.6)], SIZE)
bare = over(bare, steel, plate * gone)
bare = ink(bare, [(1251.5, 333), (1251.5, 368.6), (1268.6, 371.4)], 1.1, DARK, .8)
out = bare

# The ring of the hasp, over the plate: the padlock's shackle goes through it.
RING = (1250.6, 343.4)
out = ink(out, [(1250.4, 339), (1254, 337.4), (1257, 340.4), (1256, 344.6)], 3.4, DARK, .9)
out = ink(out, [(1250.6, 339), (1254, 337.6), (1256.8, 340.4), (1255.8, 344.4)], 1.7, (128, 146, 158), .95)

# The case, lifted off the painting whole, with its top and its right side.
CASE = [(1238.6, 361), (1241, 359.6), (1264, 363.4), (1265, 366), (1264.4, 384.4), (1260.4, 387.6), (1238.4, 381.8)]
DROP, LEAN = 9.5, 7
turn = cv2.getRotationMatrix2D(RING, LEAN, 1)
drop = turn @ np.float32([[1, 0, 0], [0, 1, DROP], [0, 0, 1]])
place = lambda points: [tuple(p) for p in cv2.transform(np.float32([points]), turn.astype(np.float32))[0]]
case = cv2.warpAffine(PLATE, drop.astype(np.float32), SIZE, flags=cv2.INTER_CUBIC)
held = cv2.warpAffine(area(SHAPE, CASE, .5), drop.astype(np.float32), SIZE)[..., None]
# The shackle: its short leg ends in the air, the long one goes down into the case.
arch = [(1243.2, 360), (1243.4, 352), (1246, 345.4), (1250.8, 342.6), (1255.8, 345.6), (1258.4, 352.4), (1258.8, 372.6)]
arch = place(arch)
shade = np.maximum(held, area(SHAPE, [*arch, *[(x + 3, y) for x, y in arch[::-1]]], .5))
out = out * (1 - .55 * shifted(shade, 3.4, 4.2, 1.6))
bend = [tuple(p) for p in curve(arch)[::6]] + [arch[-1]]
out = ink(out, bend, 4.6, DARK, .97, .4)
out = ink(out, bend, 2.7, (150, 158, 168), 1, .4)
out = ink(out, [(x - .5, y - .4) for x, y in bend], 1.1, (226, 232, 238), .9, .4)
# The cut end of the short leg, with the notch the bolt went into.
end = arch[0]
out = ink(out, [(end[0] - 1.6, end[1] + .4), (end[0] + 1.6, end[1] + .8)], 1.5, DARK, .95, .4)
out = ink(out, [(end[0] + .4, end[1] - 3.4), (end[0] + 1.8, end[1] - 3.2)], 1.2, DARK, .9, .4)
out = over(out, case, held)
# The hole the short leg came out of.
hole = place([(1243.4, 361.4 + DROP)])[0]
out = ink(out, [(hole[0] - 1.4, hole[1]), (hole[0] + 1.5, hole[1] + .4)], 2, DARK, .95, .4)

whole = plated(out)
l, t, r, b = KEPT
piece = whole[t:b, l:r]
# Only what changed is laid back, its edge soft.
moved = np.abs(piece - plated(PLATE)[t:b, l:r]).max(2)
veil = cv2.dilate((moved > 3).astype(np.float32), np.ones((3, 3), np.uint8))
veil = cv2.GaussianBlur(veil, (0, 0), .7)[..., None].clip(0, 1)
veil[0], veil[-1], veil[:, 0], veil[:, -1] = 0, 0, 0, 0
save(ASSETS / "searched-cage.webp", piece, 88, veil)

if "--sheet" in sys.argv:
    k = 5
    was = plated(PLATE)[t - 6:b + 6, l - 14:r + 14]
    now = plated(PLATE).copy()
    now[t:b, l:r] = over(now[t:b, l:r], piece, veil)
    pair = np.hstack([was, now[t - 6:b + 6, l - 14:r + 14]]).clip(0, 255).astype(np.uint8)[..., ::-1]
    sheet = Image.fromarray(pair)
    sheet.resize((sheet.width * k, sheet.height * k), Image.LANCZOS).save(sys.argv[sys.argv.index("--sheet") + 1])
