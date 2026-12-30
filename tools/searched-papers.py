"""The torn paper a search leaves on the worktop, one for each place: a seed packet, a kraft label, a price tag, the band
of a cigar box, the corner of a letter, a stamped form, a leaflet.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/searched-papers.py

Writes src/assets/searched-papers.webp: seven cells side by side, in the order below, each at the scale of the plates.
src/scenes/searched.ts lays them down, and says where.

Each sheet is cut out of a painting of the same place seen from nearer (art/raw/search-views, art/raw/search), torn on
one side, laid on its surface, and given the tone and the light it has there. Its ink is that of the papers the plates
already have: firm on the sides turned towards us, thin on the far ones.
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, ROOT, area, ink, over, plated, quad, read, save, shifted, warped

VIEWS, SIZE, CELL = RAW / "search-views", (1536, 1024), (72, 44)
DARK, BROWN, FIBRE = np.float32((14, 20, 30)), np.float32((26, 46, 78)), np.float32((176, 212, 234))

# plate: where it lies. source, corners: the painting it is cut from, and the corners of the whole sheet there, clockwise
# from its upper left. flat: that sheet seen flat. keep: what is left of it, in shares of its size; a third figure tears
# the side that starts there. at: its middle on the plate; wide, turn: its size and its turn on the surface; low: how
# flat that surface is seen; tone: its bare paper there; lift: which way one corner has come off the surface.
PAPERS = {
    "shed": dict(plate=RAW / "plate_loc_shed.png", source=VIEWS / "shed.png", flat=(200, 300),
                 corners=[(862, 538), (963, 507), (1022, 656), (925, 710)],
                 keep=[(.02, .02), (.98, .02), (.98, .62, 1), (.02, .76)], at=(233, 551), wide=50, turn=-30, low=.42, tone=(140, 196, 238), lift=6),
    "garage": dict(plate=ROOT / "art/concepts/15-neighbor-garage-interior.png", source=RAW / "search/box-kraft.png", flat=(300, 200),
                   corners=[(110, 50), (203, 9), (328, 74), (232, 117)],
                   keep=[(.02, .05), (.97, .05, 1), (.80, .95), (.02, .95)], at=(293, 464), wide=58, turn=-20, low=.46, tone=(100, 156, 204), lift=5),
    "hardware": dict(plate=RAW / "plate_loc_hardware.png", source=VIEWS / "counter.png", flat=(200, 300),
                     corners=[(536, 730), (638, 686), (760, 819), (656, 873)],
                     keep=[(.035, .13), (.29, .015), (.68, .015), (.965, .13), (.97, .42, 1), (.03, .50)],
                     at=(676, 486), wide=46, turn=-70, low=.42, tone=(150, 205, 244), lift=5),
    "grocery": dict(plate=RAW / "plate_loc_grocery.png", source=RAW / "search/box-cigars.png", flat=(300, 160),
                    corners=[(47, 97), (195, 25), (268, 62), (125, 138)],
                    keep=[(.005, .04), (.76, .04, 1), (.62, .98), (.005, .98)], at=(370, 528), wide=70, turn=12, low=.44, tone=(100, 176, 232), lift=-5),
    "post": dict(plate=RAW / "plate_loc_post.png", source=VIEWS / "post.png", flat=(200, 300),
                 corners=[(1381, 609), (1467, 649), (1392, 777), (1309, 738)],
                 keep=[(.02, .015), (.985, .015), (.985, .53, 1), (.02, .30)], at=(406, 441), wide=40, turn=-14, low=.42, tone=(158, 206, 240), lift=6),
    "police": dict(plate=RAW / "plate_loc_police.png", source=VIEWS / "station.png", flat=(300, 200),
                   corners=[(137, 611), (313, 599), (225, 715), (54, 674)],
                   keep=[(.03, .30, 1), (.985, .47), (.985, .985), (.03, .985)], at=(194, 624), wide=52, turn=-24, low=.54, tone=(116, 156, 182), lift=5),
    "townhall": dict(plate=RAW / "plate_loc_townhall.png", source=VIEWS / "townhall.png", flat=(240, 170),
                     corners=[(771, 781), (850, 781), (850, 824), (771, 857)],
                     keep=[(.02, .03), (.97, .03, 1), (.86, .72, 1), (.02, .97)], at=(1158, 771), wide=48, turn=-34, low=.50, tone=(168, 214, 243), lift=-5),
}


def laying(at, low, wide, turn, w, h):
    """From the pixels of the flat sheet to the plate."""
    c, s, k = np.cos(np.radians(turn)), np.sin(np.radians(turn)), wide / w
    return np.array([[c * k, -s * k, at[0]], [s * k * low, c * k * low, at[1]], [0, 0, 1]]) @ np.array([[1, 0, -w / 2], [0, 1, -h / 2], [0, 0, 1]])


def torn(a, b, seed):
    """A side torn from `a` to `b`: the edge of the paper, and that of its print, which gives way a little further in."""
    rng, n = np.random.default_rng(seed), 13
    along = np.linspace(0, 1, n, endpoint=False)[:, None]
    side = (b - a) / np.hypot(*(b - a))
    walk = np.cumsum(rng.normal(0, 3.4, n))
    walk -= np.linspace(walk[0], walk[-1], n)
    edge = a + (b - a) * along + np.outer(walk + rng.normal(0, 2.6, n) * (along[:, 0] > 0), (-side[1], side[0]))
    return edge, edge + np.outer(np.abs(rng.normal(11, 4, n)), (-side[1], side[0]))


def light(plate):
    """How bright the surface is from place to place, without its grain and its ink: the sun falls on the sheet as well."""
    grey = plate.mean(2)
    return cv2.GaussianBlur(cv2.morphologyEx(grey, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)), (0, 0), 3)


def paper(plate, source, corners, flat, keep, at, wide, turn, low, tone, lift, seed=5):
    w, h = flat
    sheet = quad(read(source), corners, [(0, 0), (w, 0), (w, h), (0, h)], flat)
    outer, inner, sides = [], [], []
    for i, corner in enumerate(keep):
        a, b = np.float32(corner[:2]) * flat, np.float32(keep[(i + 1) % len(keep)][:2]) * flat
        edge, print_edge = torn(a, b, seed + i) if len(corner) > 2 else ([a], [a])
        sides.append((np.float32([*edge, b]), len(corner) > 2))
        outer.extend(edge)
        inner.extend(print_edge)
    pale = np.float32(tone) / np.median(sheet[sheet.mean(2) > np.percentile(sheet.mean(2), 55)], axis=0)
    sheet = over(FIBRE / pale, sheet, area((h, w), inner, .8)) * pale
    put = laying(at, low, wide, turn, w, h)
    on = lambda matrix, points: cv2.perspectiveTransform(np.float32(points)[None], matrix)[0]
    body = area(SIZE[::-1], on(put, outer), .35)
    sun = light(read(plate))
    paint = warped(sheet, put, SIZE) * (sun / np.median(sun[body[..., 0] > .5])).clip(.72, 1.12)[..., None]
    # Under the corner that has come up, the shadow runs out from the sheet.
    under = on(laying(np.float32(at) + (1.6, 1.5), low, wide, turn + lift, w, h), outer)
    cast = shifted(area(SIZE[::-1], under, .35), .6, .6, 1.1) * .66
    middle, line = on(put, outer).mean(0), np.zeros((*SIZE[::-1], 1), np.float32)
    for side, rough in sides:
        side = on(put, side)
        near = side[:, 1].mean() > middle[1]
        width, colour, strength = (1.7 if rough else 2.1, DARK, 1) if near else (1.3, BROWN, .8)
        paint, line = ink(paint, side, width, colour, strength, .35), ink(line, side, width, (1,), strength, .35)
    solid = np.maximum(body, line)
    alpha = np.maximum(solid, cast)
    return over(np.broadcast_to(DARK, paint.shape), paint, solid / np.maximum(alpha, 1e-3)), alpha


if __name__ == "__main__":
    cells = []
    for name, sheet in PAPERS.items():
        paint, alpha = paper(**sheet)
        thin = plated(alpha).clip(0, 1)
        l, t = (round(at / 1.2 - size / 2) for at, size in zip(sheet["at"], CELL))
        cell = np.dstack([plated(paint * alpha) / np.maximum(thin, 1e-2), thin])[t:t + CELL[1], l:l + CELL[0]]
        rim = max(cell[0, :, 3].max(), cell[-1, :, 3].max(), cell[:, 0, 3].max(), cell[:, -1, 3].max())
        print(f"{name}: {l},{t} on the plate, {rim:.2f} at the rim of its cell")
        cells.append(cell)
    strip = np.hstack(cells)
    save(ASSETS / "searched-papers.webp", strip[..., :3], 90, strip[..., 3:])
