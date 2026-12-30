"""The drawers left pulled out and empty where they were searched: the seed drawer of the mower's shed, one of the
garage's tool chest, one of the police desk, one of the town hall's sideboard.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/searched-drawer.py

Writes src/assets/searched-<name>.webp, clear all round, at the scale of the plate; src/scenes/searched.ts slides each
out of its cabinet.

All of it is the plates' own paint. The front is the closed drawer that stands there, a little larger as it is nearer.
The side and the inner wall are those of the drawer that is already open under the shed's workbench, in the colours of
the seed cabinet; elsewhere they are the cabinet's own flank or panel, in the shade.
"""
import numpy as np

from retouch import ASSETS, RAW, area, ink, over, plated, quad, read, save, shifted

DARK = np.float32((14, 20, 30))
ease = lambda value, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((value - a) / (b - a), 0, 1))

# For each: its plate; what is kept of it as the game has it, 1280 pixels wide (left, top, right, bottom); the hole,
# along the ink round the closed drawer (top left, top right, bottom right, bottom left); how far the drawer comes, in
# the line of the cabinet's side, and how much nearer that makes it look. Then its paint, each piece from the front to
# the back, top first: the inner wall and how deep it goes, the outer side, their light; the three edges that catch the
# light, on the side, on the wall and on the front, and how thick they are; the bottom, if it is seen.
DRAWERS = {
    "drawer": dict(
        plate=RAW / "plate_loc_shed.png", kept=(764, 296, 860, 372),
        hole=[(953, 361.6), (999.4, 371), (999.4, 404.4), (953, 395)], out=(-27, 17), nearer=1.07,
        wall=[(521, 541), (455, 520), (455, 540), (500, 560)], deep=33, wall_light=(.80, .78, .86),
        side=[(412, 584), (358, 568), (358, 604), (412, 622)], side_light=(.62, .46, .50),
        edges=[(66, 118, 178), (72, 138, 208), (104, 176, 238)], thick=1, floor=None),
    "toolchest": dict(
        plate=RAW.parent / "concepts/15-neighbor-garage-interior.png", kept=(968, 340, 1096, 424),
        hole=[(1201.5, 420.5), (1298, 454), (1298, 475), (1201.5, 441)], out=(-29, 15), nearer=1.05,
        wall=[(1312, 424), (1342, 409), (1342, 425), (1312, 440)], deep=20, wall_light=(.80, .80, .84),
        side=[(1311, 440), (1343, 424), (1343, 444), (1311, 460)], side_light=(.74, .74, .78),
        edges=[(70, 84, 190), (78, 92, 196), (196, 206, 216)], thick=.7, floor=.42),
    "desk": dict(
        plate=RAW / "plate_loc_police.png", kept=(364, 336, 446, 412),
        hole=[(444, 431.5), (491, 412.5), (491, 441), (444, 461.5)], out=(29, 13), nearer=1.06,
        wall=[(412, 436), (384, 427), (384, 452), (412, 461)], deep=27, wall_light=(.74, .74, .74),
        side=[(382, 446), (350, 436), (350, 464), (382, 474)], side_light=(.80, .80, .82),
        edges=[(124, 160, 172), (112, 146, 158), (140, 178, 190)], thick=.75, floor=.40),
    "sideboard": dict(
        plate=RAW / "plate_loc_townhall.png", kept=(742, 266, 892, 346),
        hole=[(934.5, 330.5), (1041.5, 360.5), (1041.5, 379), (934.5, 357)], out=(-29, 16), nearer=1.05,
        wall=[(1014, 404), (1014, 440), (992, 436), (992, 400)], deep=22, wall_light=(.86, .84, .86),
        side=[(988, 404), (988, 440), (966, 436), (966, 400)], side_light=(.66, .60, .62),
        edges=[(66, 122, 190), (72, 132, 200), (96, 166, 230)], thick=1, floor=.40),
}


def pulled(plate, kept, hole, out, nearer, wall, deep, wall_light, side, side_light, edges, thick, floor):
    shape, size = plate.shape[:2], plate.shape[1::-1]
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]].astype(np.float32)
    hole, out = np.float32(hole), np.float32(out)
    front = hole[0] + out + (hole - hole[0]) * nearer
    # It comes out towards the left or the right; the wall seen from inside is on that side, the outer one opposite.
    s = 1 if out[0] < 0 else -1
    a, b, c = (0, 1, 2) if s > 0 else (1, 0, 3)

    # The hole first: nothing but shade.
    dark = area(shape, hole, .4)
    picture = over(plate, DARK, dark)

    # The inner face of the wall, lit at its rim and darker the further down it goes, then the shade under the rail.
    inner = [front[a] + (1.5 * s, .5), hole[a] + (0, 1), hole[a] + (0, deep), front[a] + (1.5 * s, deep + 1)]
    paint = quad(plate, wall, inner, size) * np.float32(wall_light)
    rim = front[a][1] + (xx - front[a][0]) * (hole[a][1] - front[a][1]) / (hole[a][0] - front[a][0])
    paint = paint * (1 - .62 * ease(yy - rim, 2, 17 * deep / 33))[..., None]
    opening = area(shape, [front[0], hole[0], hole[1], front[1]], .4)
    bottom = DARK
    if floor:
        bottom = quad(plate, side, [front[0], hole[0], hole[1], front[1]], size) * np.float32(side_light) * floor
    picture = over(picture, bottom, opening)
    picture = over(picture, paint, opening * area(shape, inner, .4))

    # The outer face of the other side, in the shade.
    outer = np.float32([front[b] + (-s, 2), hole[b] + (0, 1.5), hole[c] + (0, -1.5), front[c] + (-s, -2.4)])
    paint = quad(plate, side, outer, size) * np.float32(side_light)
    solid = area(shape, outer, .4)
    # What it all leaves on what is below: the light comes from the left, higher up.
    cast = np.maximum(shifted(area(shape, [front[3], front[2], hole[2], hole[3]], .4), 9, 9, 1.6), shifted(solid, 7, 8, 1.6))
    slope = (hole[2][1] - hole[3][1]) / (hole[2][0] - hole[3][0])
    below = ease(yy - (hole[2][1] + (xx - hole[2][0]) * slope), 0, 1.5)[..., None]
    cast = cast * np.maximum(below, dark) * .7
    picture = over(picture, DARK, cast)
    picture = over(picture, paint, solid)
    picture = ink(picture, [outer[0], outer[1]], 2.4 * thick, edges[0], .9)
    picture = ink(picture, [outer[0] + (0, -1.6), outer[1] + (0, -1.6)], 1.2, DARK, .85)
    picture = ink(picture, [outer[0] + (0, 2), outer[1] + (0, 2)], 1, DARK, .5)
    picture = ink(picture, [outer[3], outer[2]], 1.8, DARK, .95)
    picture = ink(picture, [outer[1], outer[2]], 1.6, DARK, .9)

    # The wall's rim, then the front with its handle, and its thickness seen from above.
    picture = ink(picture, [front[a] + (1.5 * s, 1), hole[a] + (0, 1)], 2.6 * thick, edges[1], .95)
    picture = ink(picture, [front[a] + (.5 * s, -.8), hole[a] + (-.4 * s, -.8)], 1.5, DARK, .95)
    picture = ink(picture, [hole[0], hole[1]], 1.8, DARK, .95)
    picture = over(picture, quad(plate, hole, front, size), area(shape, front, .4))
    picture = ink(picture, [*front, front[0]], 1.8, DARK, .95)
    picture = ink(picture, [front[0] + (1.8, 2), front[1] + (-1.6, 2)], 1.9 * thick, edges[2], .95)

    lids = [front[a] + (0, -1.6), hole[a] + (0, -1.6), hole[b] + (.8 * s, 0), front[b]]
    shape_of_it = np.maximum.reduce([area(shape, front + np.sign(front - front.mean(0)) * .9, .4), area(shape, lids, .4), dark,
                                     area(shape, outer + np.float32([(0, -2.4), (s, -2.4), (s, 1), (0, 1)]), .4)])
    alpha = np.maximum(shape_of_it, cast)
    # Where only the shadow lies, the picture is the shadow alone: the plate shows through it.
    paint = over(np.broadcast_to(DARK, picture.shape), picture, shape_of_it / np.maximum(alpha, 1e-3))
    l, t, r, b = kept
    veil = plated(alpha).clip(0, 1)
    return (plated(paint * alpha) / np.maximum(veil, 1e-2))[t:b, l:r], veil[t:b, l:r]


for name, drawer in DRAWERS.items():
    picture, veil = pulled(read(drawer.pop("plate")), **drawer)
    edge = max(veil[0].max(), veil[-1].max(), veil[:, 0].max(), veil[:, -1].max())
    print(f"{name}: at {drawer['kept'][:2]} on the plate, {edge:.2f} at the rim of its picture")
    save(ASSETS / f"searched-{name}.webp", picture, 90, veil)
