"""What closes the four places of the village until their day, and what is pinned there, for the map of the village.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/map-fronts.py

  police    the lift barrier: its post, and its pole twice, lit as it lies and lit as it stands
  townhall  the election boards, one a candidate
  post      the shutter of the door, and the box it rolls into
  grocery   the side door from both faces, the doorway behind it, and the crate that holds it open, full and emptied
  papers    the notice of each place, and the poster of the dance, with and without its pink ticket

Their surfaces are cut from the paintings of the game. The pole and its post are the planks of the yard's barrier
(art/raw/dev_barrier.png). The boards are those of the village hall (plate_loc_townhall.png), under the candidates of its
pile (search/boards.png). The shutter is the garage's on the map itself (plate_map.png), in the green of the post office.
The side door is the one seen from inside the grocery, as is the crate (plate_loc_grocery.png), and the jars behind it are
those of the shop window. The poster is the handbill of the hall (src/assets/hall-poster.webp, hall-ticket.webp) and the
notices are written on its folded paper (paper-bread-bag.webp).

They are redrawn at the size of the map: a line of ink of its weight round them, the light from the upper right, as the
cones, the cars and the clock tower have it, and shadows of its colour on what is to their left. What stands nearer to us
than they do (the parcel at the post office, the fountain) is lifted from the map, to be laid back over them.

Writes public/assets/sprites/map_fronts.webp, its entry in the manifest, and where each piece is in it
(src/render/map-fronts.json: its box on the sheet, and the point of it that src/render/village-access.ts lays down).
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
ASSETS = ROOT / "src/assets"
MANIFEST = ROOT / "public/assets/manifest.json"
TABLE = ROOT / "src/render/map-fronts.json"

# Pixels of the sheet to one of the map (plate_map, 1280 wide). It is worked FINE times larger than it ships.
DENSITY, FINE = 2, 4
K = DENSITY * FINE
# How soft the painting of the map itself is, in its own pixels: a sharper piece would look laid on it.
SOFT = .28

INK = np.array([24, 15, 9], np.float32)
SHADOW = np.array([30, 28, 38], np.float32)  # what darkens the ground of the map to the left of its things


def read(path, mode="RGB"):
    return np.asarray(Image.open(path).convert(mode)).astype(np.float32)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return (t * t * (3 - 2 * t)).astype(np.float32)


def noise(x, y, size, seed):
    """Uneven from 0 to 1, in patches of about `size`."""
    grid, out, amp, total = np.random.default_rng(seed).random((64, 64)).astype(np.float32), 0, 1., 0.
    for _ in range(3):
        at = ((x / size + 31) % 62).astype(np.float32), ((y / size + 29) % 62).astype(np.float32)
        out, total = out + amp * cv2.remap(grid, *at, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), total + amp
        amp, size = amp * .5, size / 2.03
    return out / total


def heavier(picture, n):
    """The same drawing with its lines `n` pixels wider: they must survive being made so much smaller."""
    return cv2.erode(picture, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n + 1, n + 1)))


def tint(picture, dark, plain, bright, low=20, high=205):
    """The lights and darks of a surface, in other colours."""
    t = np.clip((picture @ np.array([.3, .59, .11], np.float32) - low) / (high - low), 0, 1)[..., None] * 2
    dark, plain, bright = (np.array(c, np.float32) for c in (dark, plain, bright))
    return dark + (plain - dark) * np.minimum(t, 1) + (bright - plain) * np.clip(t - 1, 0, 1)


class Page:
    """One piece, K pixels to a pixel of the map. Its origin is the point the game lays on the map."""

    def __init__(self, left, top, right, bottom):
        self.left, self.top = left, top
        self.shape = round((bottom - top) * K), round((right - left) * K)
        ys, xs = np.mgrid[0:self.shape[0], 0:self.shape[1]].astype(np.float32)
        self.x, self.y = (xs + .5) / K + left, (ys + .5) / K + top
        self.paint, self.soft = np.zeros((*self.shape, 4), np.float32), SOFT

    def at(self, points):
        return np.float32((np.array(points, np.float32) - (self.left, self.top)) * K)

    def lay(self, colour, a):
        """A colour, or a picture as large as the page, over what is there."""
        a = np.clip(a, 0, 1)[..., None]
        under = self.paint[..., 3:]
        out = a + under * (1 - a)
        mixed = (np.asarray(colour, np.float32) * a + self.paint[..., :3] * under * (1 - a)) / np.maximum(out, 1e-4)
        self.paint[..., :3] = np.where(out > 1e-4, mixed, self.paint[..., :3])
        self.paint[..., 3:] = out

    def fill(self, colour, inside):
        """The same within a shape, `inside` as `within` gives it."""
        self.lay(colour, np.clip(inside * K / 1.5 + .5, 0, 1))

    def shade(self, colour, a):
        """A colour over what is already painted, and nowhere else."""
        a = np.clip(a, 0, 1)[..., None]
        self.paint[..., :3] = self.paint[..., :3] * (1 - a) + np.asarray(colour, np.float32) * a

    def within(self, points, uneven=.10, seed=1):
        """How far inside a shape each point is, in pixels of the map, its outline drawn by hand."""
        mask = np.zeros(self.shape, np.uint8)
        cv2.fillPoly(mask, [np.round(self.at(points) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
        mask = (mask > 127).astype(np.uint8)
        pad = cv2.copyMakeBorder(mask, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=0)
        d = cv2.distanceTransform(pad, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - pad, cv2.DIST_L2, 5)
        return d[1:-1, 1:-1] / K + (noise(self.x, self.y, 2.2, seed) - .5) * 2 * uneven

    def warp(self, picture, quad, corners=None):
        """A picture set on four corners of the page, clockwise from its top left (or from `corners` of it)."""
        h, w = picture.shape[:2]
        corners = corners or [(0, 0), (w, 0), (w, h), (0, h)]
        m = cv2.getPerspectiveTransform(np.float32(corners), self.at(quad))
        return cv2.warpPerspective(picture, m, self.shape[::-1], flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)

    def ink(self, points, width=1., seed=1, a=.94, colour=INK, taper=0.):
        """A line of the pen: it swells, thins and strays a little as it goes, and may lift at its ends."""
        p = self.at(points)
        walked = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        n = max(2, int(walked[-1] / 1.5))
        s = np.linspace(0, walked[-1], n)
        x, y = (np.interp(s, walked, p[:, i]) for i in (0, 1))
        rng = np.random.default_rng(seed)
        ragged = lambda size: np.interp(s, np.linspace(0, walked[-1], max(2, int(walked[-1] / (size * K)) + 2)),
                                        rng.uniform(-1, 1, max(2, int(walked[-1] / (size * K)) + 2)))
        x, y = x + ragged(4) * .13 * K, y + ragged(4) * .13 * K
        r = width / 2 * K * (1 + .24 * ragged(3))
        if taper:
            r = r * np.clip(np.minimum(s, walked[-1] - s) / (taper * K) + .25, 0, 1)
        mask = np.zeros(self.shape, np.uint8)
        for i in range(n):
            cv2.circle(mask, (int(x[i] * 16), int(y[i] * 16)), max(1, int(r[i] * 16)), 255, -1, cv2.LINE_AA, 4)
        self.lay(colour, mask.astype(np.float32) / 255 * a)

    def outline(self, inside, width=1., a=.95):
        """The ink round a shape."""
        self.lay(INK, np.clip((width / 2 - np.abs(inside + .1)) * K / 1.5, 0, 1) * a)


def face(picture, quad, w, h):
    """A painted face seen straight, `w` by `h` pixels: `quad` its corners on the painting, clockwise from the top left."""
    m = cv2.getPerspectiveTransform(np.float32(quad), np.float32([(0, 0), (w, 0), (w, h), (0, h)]))
    return cv2.warpPerspective(picture, m, (round(w), round(h)), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(0, 255)


# --- the police: the lift barrier ------------------------------------------------------------------------------------

YARD = read(RAW / "dev_barrier.png")
# The red and the white of the yard's planks, between their bolts and their edges.
RED = [[(239, 803), (287, 795), (263, 850), (237, 855)], [(374, 782), (431, 772), (409, 826), (351, 836)],
       [(348, 859), (405, 849), (381, 901), (324, 911)], [(323, 934), (384, 923), (359, 978), (299, 992)]]
WHITE = [[(303, 793), (360, 784), (338, 838), (278, 848)], [(277, 871), (333, 861), (308, 913), (251, 924)],
         [(262, 945), (310, 936), (285, 996), (246, 1003)], [(398, 920), (444, 911), (421, 966), (373, 976)]]
POLE, BAND, LEAN = (-5, 104), 9.1, 2.5


def pole(raised):
    """Its axis lies along x and its hinge is the origin. Down, the light is above it; up, on what was its under side."""
    p = Page(-16, -9, 108, 9)
    x0, x1 = POLE
    thick = 8.0 - 1.6 * (p.x - x0) / (x1 - x0)
    v = p.y / (thick / 2)
    inside = np.minimum(thick / 2 - np.abs(p.y), np.minimum(p.x - x0, x1 - p.x)) + (noise(p.x, p.y, 3, 4) - .5) * .35
    body = np.clip(inside * K / 1.5 + .5, 0, 1)
    across = p.x + v * LEAN / 2
    for i in range(int((x1 - x0) / BAND) + 1):
        edges = x0 + i * BAND, x0 + (i + 1) * BAND
        cuts = (RED, WHITE)[i % 2]
        plank = face(heavier(YARD, 2), cuts[(i // 2) % 4], 72, 60)
        plank = plank[::-1] if i % 4 > 1 else plank
        # As fresh as the cones of the yard, which the same sun lights.
        plank = plank * ((1.10, 1.16, 1.24) if i % 2 else (1.14, .92, .80)) + (4 if i % 2 else 8)
        quad = [(edges[0] + LEAN / 2, -4.4), (edges[1] + LEAN / 2, -4.4), (edges[1] - LEAN / 2, 4.4), (edges[0] - LEAN / 2, 4.4)]
        # The paint was laid by hand, and has chipped along its edges.
        ragged = (noise(p.x, p.y, 1.6, 30 + i) - .5) * .7
        p.lay(p.warp(plank, quad), body * smooth(-.12, .12, np.minimum(across - edges[0], edges[1] - across) + ragged))
    p.paint[..., :3] = p.paint[..., :3].clip(0, 250)
    side = -v if raised else v
    p.shade(INK, smooth(.15, 1.05, side) * .62)
    p.shade((255, 238, 200), smooth(-.40, -.75, side) * .60)
    p.outline(inside)
    # Its foot is held in an iron shoe, which carries the counterweight.
    for box, tone in (([(-13, -4.5), (-6.2, -4.9), (-6.0, 4.9), (-12.7, 4.5)], (96, 88, 82)), ([(-6.2, -4.1), (4.4, -4.2), (4.4, 4.2), (-6.2, 4.1)], (120, 108, 96))):
        inside = p.within(box, .12, 7)
        rust = smooth(.52, .72, noise(p.x, p.y, 3.4, 12))
        p.fill(tone, inside)
        p.shade((150, 82, 42), (inside > 0) * rust * .55)
        low = (-p.y if raised else p.y) / 5
        p.shade(INK, (inside > 0) * smooth(.0, 1.1, low) * .6)
        p.shade((236, 214, 178), (inside > 0) * smooth(-.55, -.85, low) * .5)
        p.outline(inside)
    hub = np.hypot(p.x, p.y)
    p.lay(INK, smooth(3.1, 2.8, hub))
    p.lay((134, 118, 98), smooth(2.2, 1.95, hub))
    p.lay((240, 214, 160), smooth(1.0, .5, np.hypot(p.x - .6, p.y - (.6 if raised else -.6))))
    return p


MAP, PLATE = read(RAW / "plate_map.png"), read(ROOT / "public/assets/plates/plate_map.webp")
MAP_PIXEL = MAP.shape[1] / 1280  # the painting is larger than the plate made from it


def grass(x, y, w, h):
    """A tuft of the map itself, lifted off the ground it grows on."""
    x, y, w, h = (round(n * MAP_PIXEL) for n in (x, y, w, h))
    tuft = MAP[y:y + h, x:x + w]
    light = tuft @ np.array([.3, .59, .11], np.float32)
    a = np.maximum(smooth(34, 58, tuft[..., 1] - tuft[..., 2]), smooth(118, 84, light))
    return np.dstack([tuft, a])


def plant(p, tuft, x, y, w):
    """Stands a tuft of grass on a point of the page."""
    h = tuft.shape[0] * w / tuft.shape[1]
    got = p.warp(np.dstack([tuft[..., :3], tuft[..., 3] * 255]), [(x - w / 2, y - h), (x + w / 2, y - h), (x + w / 2, y), (x - w / 2, y)])
    # Its blades end one by one, not where it was cut.
    ragged = (noise(p.x, p.y / 3, 1.1, 40) - .5) * 1.6
    there = smooth(0, .8, w / 2 - np.abs(p.x - x) + ragged * .5) * smooth(0, 1.2, y - p.y + ragged) * (p.y > y - h + .1)
    p.lay(got[..., :3], got[..., 3] / 255 * there)


def post():
    p = Page(-14, -10, 14, 25)
    red = heavier(YARD, 2)
    grain = np.rot90(np.hstack([face(red, RED[i], 72, 60) for i in (1, 3, 2)]))
    # What it takes from the light of the pillar beside it, and its foot of stone.
    p.lay(SHADOW, smooth(-.2, .5, p.within([(-13, 17.5), (-4, 16.5), (5, 20.5), (-5, 22)], .4, 3)) * .50)
    foot = p.within([(-7.4, 16.4), (6.0, 17.2), (6.4, 20.6), (-7.0, 20.2)], .25, 5)
    p.fill((206, 166, 134), foot)
    p.shade(INK, smooth(1.2, -.6, p.x + 5.2) * .45 * (foot > 0))
    p.outline(foot)
    left = p.within([(-6.6, -5.2), (-3.9, -4.4), (-3.9, 18.4), (-6.6, 17.8)], .10, 8)
    front = p.within([(-3.9, -4.4), (4.4, -5.0), (4.4, 18.0), (-3.9, 18.4)], .10, 9)
    both = np.maximum(left, front)
    p.fill(p.warp(grain, [(-6.6, -5), (4.4, -5), (4.4, 18.4), (-6.6, 18.4)]), both)
    p.shade(INK, (left > 0) * .52 + (front > 0) * (.10 + .30 * smooth(9, 18, p.y)))
    p.shade((255, 214, 160), (front > 0) * smooth(2.6, 3.6, p.x) * .42)
    rust = smooth(.56, .74, noise(p.x, p.y / 1.8, 2.6, 21)) * (both > 0)
    p.shade((112, 58, 30), rust * .55)
    p.outline(both)
    p.ink([(-3.9, -4.2), (-3.9, 18.2)], .7, 4)
    cap = p.within([(-7.6, -5.0), (-6.0, -7.8), (4.2, -8.4), (5.4, -5.6), (5.2, -4.0), (-7.4, -3.4)], .15, 6)
    p.fill((214, 176, 128), cap)
    p.shade(INK, (cap > 0) * smooth(-5.8, -4.6, p.y + p.x * .05) * .42)
    p.outline(cap)
    # The grass that grew against the pillar has not moved.
    tuft = grass(627, 247, 10, 16)
    plant(p, tuft, 6.2, 22.6, 9)
    plant(p, tuft[:, ::-1], -7.2, 22, 7)
    return p


def pole_shadow():
    """On the gravel, from the foot of the post: the code draws it shorter as the pole goes up."""
    p = Page(-2, -4, 108, 4)
    inside = np.minimum(1.5 - np.abs(p.y), np.minimum(p.x, 104 - p.x)) + (noise(p.x, p.y, 2.0, 17) - .5) * 1.3
    p.lay(SHADOW, smooth(-.15, .25, inside) * (.68 - .16 * p.x / 104))
    return p


# --- the post office: the shutter ------------------------------------------------------------------------------------

# Its door on the map is this wide, and this high to the box the shutter rolls into.
DOOR = 18.8, 38.6
# The map already has a shutter: the garage's. The same slats at the same size, in the olive green of the village.
GARAGE = [(207.6, 413.2), (297.4, 402.0), (296.4, 448.6), (207.6, 461.2)]
OLIVE = (38, 34, 22), (112, 114, 74), (176, 168, 114)
WOOD = (92, 56, 30), (198, 146, 92), (246, 208, 152)


def curtain():
    """Seen straight: the code slants it with the wall, and slides it up behind its box."""
    p = Page(-1, -1, 20, 41)
    w, h = DOOR
    slats = face(MAP, GARAGE, 90 / MAP_PIXEL * K, 47 / MAP_PIXEL * K)
    top = round(5.6 / MAP_PIXEL * K)  # the highest are in the shade of the garage's own lintel
    left = round(26 * K)
    slats = slats[top:, left:left + round(w * K)]
    painted = p.warp(slats, [(0, 0), (w, 0), (w, h), (0, h)])
    inside = p.within([(0, 0), (w, 0), (w, h), (0, h)], .05, 2)
    p.fill(tint(painted, *OLIVE, 45, 215), inside)
    # The postman's name, scratched off down to the wood.
    ragged = (noise(p.x, p.y * 2.2, 2.2, 9) - .5) * 5
    bare = smooth(-.2, .5, np.minimum(5.4 - np.abs(p.x - 9.6), 1.9 - np.abs(p.y - 28.6)) + ragged * .55)
    p.shade(tint(painted, *WOOD, 45, 215), bare * .95 * (inside > 0))
    for i, (x, y, u, v) in enumerate(((3.6, 27.4, 9.4, 28.6), (6.4, 30.0, 14.6, 28.4), (8.6, 27.2, 15.6, 27.8), (4.4, 29.6, 10.8, 30.2))):
        p.ink([(x, y), (u, v)], .45, 60 + i, .8, np.array([246, 214, 160], np.float32), taper=1.4)
    # The rails hold it at both ends, and the stone on its right keeps the light off its edge.
    p.shade(INK, smooth(1.5, .3, p.x) * .45 + smooth(w - 1.7, w - .4, p.x) * .35)
    p.outline(inside, .9)
    p.ink([(6.6, h - 2.6), (12.2, h - 2.6)], 1.1, 5, .9)
    p.ink([(7.2, h - 3.1), (11.6, h - 3.1)], .55, 6, .9, np.array([240, 200, 130], np.float32))
    return p


def box():
    """The box under the lintel, as the wall has it: always there, it hides the top of the shutter."""
    p = Page(-3, -7, 22, 9)
    w = DOOR[0]
    lid = p.within([(-.4, .0), (w + .4, -4.4), (w + .4, .6), (-.4, 4.9)], .10, 3)
    wood = p.warp(face(MAP, GARAGE, 240, 120)[96:], [(-1, 0), (w + 1, -4.4), (w + 1, .6), (-1, 5)])
    # Its shadow on the slats.
    p.lay(SHADOW, smooth(0, .4, p.within([(0, 2), (w, -2), (w, 2.8), (0, 7.0)], .2, 4)) * .55)
    p.fill(tint(wood, *OLIVE, 45, 215), lid)
    slope = p.y + .229 * p.x
    p.shade(INK, (lid > 0) * (smooth(3.0, 4.6, slope) * .45 + smooth(1.6, .2, slope) * .40))
    p.outline(lid)
    return p


def lifted(points):
    """What the map has in front of a piece, to be laid back over it: its points and its place are those of the map."""
    xs, ys = zip(*points)
    p = Page(int(min(xs)) - 1, int(min(ys)) - 1, int(max(xs)) + 2, int(max(ys)) + 2)
    h, w = PLATE.shape[:2]
    there = p.warp(PLATE, [(0, 0), (w, 0), (w, h), (0, h)])
    p.lay(there, smooth(-.3, .06, p.within(points, 0)))
    p.soft = 0  # it already is
    return p


# --- the village hall: the election boards ---------------------------------------------------------------------------

HALL = read(RAW / "plate_loc_townhall.png")[:, ::-1]  # turned round, to lie as the hall does on the map
POSTERS = read(RAW / "search/boards.png")
# The candidates lie on their side in their pile. Corners from the foot of the head side, the row of each first.
CANDIDATES = {
    "blue": [(60, 1351), (45, 1111), (417, 1103), (425, 1343)], "red": [(65, 651), (43, 416), (402, 399), (427, 638)],
    "yellow": [(62, 1002), (47, 760), (412, 745), (425, 991)], "green": [(62, 1702), (47, 1459), (412, 1446), (425, 1696)],
}
PAVING = .13  # how the paving before the steps goes down to the right


def board(candidate, lean, seed):
    """On its two legs, its origin between its feet. `lean` is how far its top strays, as it was put down in a hurry."""
    p = Page(-30, -37, 20, 8)
    w, h, foot = 29, 26.5, 5.4
    on = lambda x, y: (x + lean * -y / (h + foot), y + PAVING * x)  # y from the ground up
    mirror = HALL.shape[1]
    old = lambda x, y: (mirror - x, y)
    whole = face(heavier(HALL, 2), [old(330, 316), old(181, 357), old(229, 582), old(376, 531)], 155, 236)
    whole = np.vstack([whole[:66], whole[-76:]])  # as low as it is wide: a poster hides the seam

    # The sun is on its right: a low shadow runs to its left, from its feet.
    p.lay(SHADOW, smooth(-.3, .3, p.within([on(w / 2 - 1, .4), on(-w / 2 + 1, -.6), on(-w / 2 - 10, .6), on(-w / 2 - 9, 2.6), on(w / 2 - 9, 3.8)], .5, seed)) * .56)
    for side in (1, -1):
        # The one behind is in the shade.
        for x, shaded in ((side * 8.6 - 1.4, .34), (side * 11.2, 0)):
            leg = p.within([on(x - 1.2, -9), on(x + 1.2, -9), on(x + 1.2, .4), on(x - 1.2, .2)], .1, seed + 3)
            p.fill((186, 118, 58), leg)
            p.shade(INK, (leg > 0) * (smooth(.3, -.8, p.x - x) * .4 + shaded + .25 * smooth(-3.5, -6, p.y - PAVING * p.x)))
            p.outline(leg, .9)
    corners = [on(-w / 2, -h - foot), on(w / 2, -h - foot), on(w / 2, -foot), on(-w / 2, -foot)]
    inside = p.within(corners, .12, seed + 1)
    p.fill(p.warp(whole, corners), inside)
    # Its wood is out in the sun, warmer than under the hall's window.
    p.shade((255, 206, 140), (inside > 0) * .10)
    p.outline(inside)

    sheet = face(heavier(POSTERS, 2), CANDIDATES[candidate], 150, 214)
    # So small, the half of a face the printer gave them would be a mask: each gets one, and what tells it from the next.
    ys, xs = np.mgrid[0:214, 0:150].astype(np.float32)
    def daub(x, y, wide, high, colour, a=1.):
        spot = smooth(1.12, .9, np.hypot((xs - x) / wide, (ys - y) / high))[..., None] * a
        sheet[:] = sheet * (1 - spot) + np.array(colour, np.float32) * spot
    dark = (52, 34, 24)
    if candidate == "green":  # the mayor herself: "Vote for me"
        for x, y in ((50, 70), (52, 54), (64, 43), (80, 42), (94, 50), (99, 68)):
            daub(x, y, 13, 12, (176, 166, 150))
    daub(75, 73, 27, 24, (184, 130, 88))
    if candidate == "red":
        daub(75, 88, 23, 13, dark)
    for x in (63, 87):
        daub(x, 70, 5, 3.4, dark, .8)
    if candidate == "blue":
        daub(75, 84, 17, 4, dark)
    else:
        daub(75, 87, 9, 2.6, (150, 74, 52) if candidate == "red" else dark, .8)
    if candidate == "yellow":
        daub(72, 49, 37, 11, dark)
    pw, top = 16.6, -h - foot + 2.6
    ph = h - 5.0
    tilt = .03 * (1 if seed % 2 else -1)
    turn = lambda x, y: on(x * np.cos(tilt) - y * np.sin(tilt), top + ph / 2 + x * np.sin(tilt) + y * np.cos(tilt))
    corners = [turn(-pw / 2, -ph / 2), turn(pw / 2, -ph / 2), turn(pw / 2, ph / 2), turn(-pw / 2, ph / 2)]
    inside = p.within(corners, .22, seed + 5)
    p.lay(SHADOW, smooth(-.9, .2, np.roll(np.roll(inside, -int(.7 * K), 1), int(.5 * K), 0)) * .45)
    p.fill(np.minimum(p.warp(sheet, corners) * 1.32 + 6, (252, 228, 184)), inside)
    p.outline(inside, .7, .85)
    return p


# --- the grocery: the side door, and what props it open --------------------------------------------------------------

SHOP = read(RAW / "plate_loc_grocery.png")
LEAF = 12.3, 58.2  # the door, seen straight
WALL = .128  # how the front of the grocery goes down to the right


def planks(bolt):
    """The door as it is painted from inside, with its bolt or, for the street, without."""
    door = face(heavier(SHOP, 1), [(1474, 163), (1514.6, 168), (1514.6, 346), (1474, 340)], 123, 582)
    return door if bolt else np.vstack([door[:205], door[325:], door[204:84:-1]])


def leaf(inner):
    """Hung on its left edge, straight up and down: the code swings it. `inner` is the face seen once it is open."""
    p = Page(-2, -2, 15, 61)
    w, h = LEAF
    corners = [(0, 0), (w, 0), (w, h), (0, h)]
    inside = p.within(corners, .10, 14)
    p.fill((p.warp(planks(inner), corners) * 1.16).clip(0, 250), inside)
    p.shade((255, 222, 150), (inside > 0) * (.16 if inner else .06))
    if not inner:
        # Two straps of iron, a knob, and the shade of the awning.
        for y in (8.5, 47):
            strap = p.within([(-.4, y - 1.0), (8.6, y - .7), (9.6, y), (8.6, y + .7), (-.4, y + 1.0)], .1, 15)
            p.fill((104, 84, 66), strap)
            p.outline(strap, .75, .9)
        p.lay(INK, smooth(1.6, 1.3, np.hypot(p.x - 10.4, p.y - 32)))
        p.lay((214, 160, 84), smooth(.95, .7, np.hypot(p.x - 10.5, p.y - 31.9)))
        p.shade(INK, (inside > 0) * smooth(6, 1, p.y) * .42)
    p.shade(INK, (inside > 0) * smooth(h - 7, h, p.y) * .34)
    p.outline(inside)
    return p


def doorway():
    """Its frame and what is seen through it, where they are on the map: the end of the front wall, under the awning."""
    p = Page(880, 390, 905, 463)
    down = lambda x, y: (x, y + WALL * (x - 886))
    outer = [down(884.0, 394.4), down(900.6, 394.4), down(900.6, 457.4), down(884.0, 457.0)]
    hole = [down(886.2, 397.4), down(898.5, 397.4), down(898.5, 456.0), down(886.2, 455.6)]
    frame, gap = p.within(outer, .14, 5), p.within(hole, .08, 6)
    timber = face(heavier(SHOP, 1), [(1461, 166), (1472, 168), (1472, 338), (1461, 334)], 60, 600)
    p.fill(p.warp(np.hstack([timber] * 3), outer) * .92, frame)
    below = p.y - WALL * (p.x - 886)
    p.shade(INK, (frame > 0) * (smooth(401, 395, below) * .40 + smooth(885.6, 884.4, p.x) * .30))
    p.shade((255, 214, 150), (frame > 0) * smooth(899.4, 900.2, p.x) * .30)

    dark = np.array([40, 27, 20], np.float32)
    p.shade(dark, gap > 0)
    # The shelves are those of the window, further in.
    x, y, w, h = (round(n * MAP_PIXEL) for n in (972, 402, 13, 34))
    p.shade((p.warp(MAP[y:y + h, x:x + w], [down(887, 407), down(900, 407), down(900, 441), down(887, 441)]) * .62), smooth(0, .5, gap) * smooth(406.5, 409, below) * smooth(441, 438, below) * .85)
    p.shade(dark, (gap > 0) * smooth(404, 396, below) * .8)
    # The sun comes in as far as the edge of the floor, and lights the thickness of the wall on the left.
    floor = p.within([down(886.4, 451.4), down(893.4, 447.6), down(898.6, 449.6), down(898.6, 456), down(886.4, 455.8)], .3, 7)
    p.shade((150, 94, 54), (gap > 0) * smooth(-.2, .3, floor))
    p.shade((226, 158, 88), (gap > 0) * smooth(-.2, .3, floor) * smooth(451.6, 453.4, below - .3 * (p.x - 890)))
    side = p.within([down(886.2, 397.4), down(888.3, 396.4), down(888.3, 451.6), down(886.2, 455.6)], .08, 8)
    p.shade((206, 142, 82), smooth(-.1, .2, side) * (gap > 0) * (1 - .55 * smooth(404, 397, below)))
    p.ink([down(888.4, 398.4), down(888.4, 451.2), down(886.4, 455.0)], .7, 9)
    # The bell hangs there, tied up in a checked tea towel, its corners sticking out of the knot.
    cloth = p.within([(890.6, 397.6), (892.6, 399.0), (894.4, 397.9), (893.9, 400.0), (895.6, 402.2), (895.0, 404.6), (892.6, 405.4), (890.2, 404.0), (889.8, 401.6), (891.4, 399.8)], .15, 10)
    p.fill((206, 172, 128), cloth)
    check = np.maximum(smooth(.42, .22, np.abs((p.x - 892.6) % 1.9 - .95)), smooth(.42, .22, np.abs((below - 400.6) % 1.9 - .95)))
    p.shade((168, 52, 38), (cloth > 0) * check * .8)
    p.shade(INK, (cloth > 0) * (smooth(892.6, 890.2, p.x) * .42 + smooth(400.4, 399.0, p.y) * .3))
    p.outline(cloth, .7, .9)
    p.ink([(891.3, 399.9), (894.0, 400.0)], .7, 11)
    p.outline(gap, .9)
    p.outline(frame)
    return p


# The crate of apples and its three faces: front, side and opening, on the painting and as the map would have them.
FRONT = [(267, 742), (373.5, 776), (374.5, 831), (267, 798)]
SIDE = [(375, 776), (431, 731), (431, 791), (375.5, 830)]
APPLES = [(303, 750, 10.5), (324, 742, 14), (350, 742, 13), (374.5, 752, 13.5), (351, 763, 14)]


def crate(full):
    """Its origin is the corner nearest to us, on the ground."""
    p = Page(-28, -20, 11, 5)
    a, b, tall = np.array([-13.6, -2.2]), np.array([6.8, -4.0]), np.array([0, -8.6])  # its front, its side, its height
    o = np.zeros(2)
    p.lay(SHADOW, smooth(-.4, .3, p.within([o + (1, .8), a + (0, .6), a + (-8.5, -.4), a + b + (-8, .2), a + b], .5, 2)) * .58)
    wood = heavier(SHOP, 3)
    for quad, to, k in ((FRONT, [a + tall, o + tall, o, a], 1.14), (SIDE, [o + tall, b + tall, b, o], 1.34)):
        inside = p.within(to, .10, 3)
        p.fill((p.warp(face(wood, quad, 220, 112), to) * k).clip(0, 252), inside)
        p.outline(inside, .9)
    top = [a + tall, a + b + tall, b + tall, o + tall]
    inside = p.within(top, .10, 4)
    p.fill((58, 36, 22), inside)
    # The two far walls from within, the left one in the sun.
    p.shade((166, 104, 58), smooth(-.1, .3, p.within([top[0], top[1], top[1] + (0, 3.4), top[0] + (0, 2.4)], .1, 5)) * (inside > 0))
    p.shade((104, 64, 38), smooth(-.1, .3, p.within([top[1], top[2], top[2] + (0, 2.2), top[1] + (0, 3.0)], .1, 6)) * (inside > 0))
    if full:
        for i, (x, y) in enumerate(((-9.2, -11.9), (-4.6, -13.2), (.4, -12.9), (-6.6, -10.4), (-1.2, -10.7), (3.2, -11.7))):
            u, v, r = APPLES[(i * 2 + 1) % 5]
            apple = p.warp(heavier(SHOP, 1)[int(v - r):int(v + r), int(u - r):int(u + r)], [(x - 2.5, y - 2.4), (x + 2.5, y - 2.4), (x + 2.5, y + 2.4), (x - 2.5, y + 2.4)])
            d = 2.35 - np.hypot(p.x - x, (p.y - y) * 1.04)
            p.fill((apple * 1.16).clip(0, 252), d)
            p.outline(d, .8, .9)
        # The near edges of the crate come back over them.
        for quad, to in ((FRONT, [a + tall, o + tall, o, a]), (SIDE, [o + tall, b + tall, b, o])):
            rim = p.within(to, .10, 3) > 0
            p.lay((p.warp(face(wood, quad, 220, 112), to) * 1.12).clip(0, 252), rim)
            p.outline(p.within(to, .10, 3), .9)
    # The light catches the top of its boards.
    for u, v in ((a + tall, o + tall), (o + tall, b + tall)):
        p.ink([u + (.4, .15), v + (-.2, .15)], .75, 7, .85, np.array([255, 224, 158], np.float32))
    if not full:
        for u, v in ((a + tall, a + b + tall), (a + b + tall, b + tall)):
            p.ink([u, v], .9, 8)
    return p


# --- what is pinned there --------------------------------------------------------------------------------------------

SHEET = read(ASSETS / "paper-bread-bag.webp")  # folded in four, as they come out of a pocket
RED_INK, BLUE_INK, PEN = (np.array(c, np.float32) for c in ((168, 44, 30), (52, 70, 112), (62, 44, 34)))


def pinned(p, w, h, paper, seed, curl=1.8):
    """A sheet from a point under its pin, its lower left corner curling off the wall, and the pin."""
    corners = [(-w / 2, -1.8), (w / 2, -2.1), (w / 2 + .2, h - 1.9), (-w / 2 + curl, h - 1.6), (-w / 2 - .1, h - 1.8 - curl)]
    inside = p.within(corners, .16, seed)
    p.lay(SHADOW, smooth(-.8, .3, p.within([(x - 1.1, y + .8) for x, y in corners], .2, seed + 1)) * .50)
    x, y, u, v = (int(n) for n in (SHEET.shape[1] * .05, SHEET.shape[0] * .05, SHEET.shape[1] * .95, SHEET.shape[0] * .95))
    texture = p.warp(SHEET[y:v, x:u], [corners[0], corners[1], corners[2], (-w / 2, h - 1.7)])
    p.fill(tint(texture, *paper, 120, 215), inside)
    return inside


def finish(p, inside, w, h, curl=1.8, pin=(196, 58, 40)):
    fold = p.within([(-w / 2 + curl, h - 1.6), (-w / 2 - .1, h - 1.8 - curl), (-w / 2 + curl * .95, h - 1.8 - curl * .85)], .05, 2)
    p.fill((236, 206, 156), fold)
    p.outline(fold, .55, .8)
    p.outline(inside, .8, .92)
    p.lay(SHADOW, smooth(1.5, .9, np.hypot(p.x + .7, p.y - .6)) * .6)
    p.lay(INK, smooth(1.55, 1.3, np.hypot(p.x, p.y)))
    p.lay(pin, smooth(1.1, .9, np.hypot(p.x, p.y)))
    p.lay((255, 226, 190), smooth(.55, .25, np.hypot(p.x - .3, p.y + .35)))
    return p


def scribble(p, x, y, length, seed, colour=PEN, width=.62, a=.9):
    """A line of writing nobody reads from the street."""
    rng = np.random.default_rng(seed)
    n = max(3, int(length / .55))
    p.ink([(x + length * i / n, y + (rng.random() - .5) * width * 1.5) for i in range(n + 1)], width, seed, a, colour, taper=.3)


def capitals(p, x, y, width, tall, letters, seed, colour=PEN):
    """A word in print, just as little."""
    step = width / len(letters)
    for i, letter in enumerate(letters):
        u, v = (p.x - x - step * (i + .5)) / (step * .42), (p.y - y - tall / 2) / (tall / 2)
        hole = {"H": np.minimum(.34 - np.abs(u), np.abs(v) - .30), "B": np.minimum(.30 - np.abs(u), .24 - np.abs(np.abs(v) - .45)),
                "D": np.minimum(.32 - np.abs(u), .50 - np.abs(v)), "E": np.minimum(u + .2, .22 - np.abs(np.abs(v) - .42))}[letter]
        body = np.minimum(np.minimum(1 - np.abs(u), 1 - np.abs(v)), -hole)
        p.shade(colour, smooth(-.12, .12, body + (noise(p.x, p.y, .7, seed + i) - .5) * .5) * .95)


def notice(kind):
    p = Page(-10, -5, 10, 17)
    cream = (196, 150, 98), (244, 218, 168), (255, 240, 206)
    if kind == "post":  # a printed form, its band in the yellow of the post office
        w, h = 12.4, 14
        inside = pinned(p, w, h, cream, 3)
        p.shade((236, 168, 40), (inside > .5) * smooth(-.1, .2, 1.9 - np.abs(p.y - 3.4)) * .95)
        capitals(p, -4.4, 2.3, 8.8, 2.3, "EDHBE", 5)
        for i, (y, n) in enumerate(((6.9, 8.0), (8.5, 6.2))):
            scribble(p, -4.2, y, n, 6 + i)
        scribble(p, -3.4, 10.4, 6.4, 9, RED_INK, .9)
    elif kind == "grocery":  # a corner of wrapping paper, and an apple for those who read badly
        w, h = 10.6, 13
        inside = pinned(p, w, h, ((150, 96, 52), (226, 178, 118), (248, 212, 156)), 8)
        for i, (y, n) in enumerate(((2.8, 7.2), (4.8, 6.2))):
            scribble(p, -3.6, y, n, 20 + i, PEN, .8)
        scribble(p, -3.5, 7.4, 3.0, 23, PEN, .7)
        apple = np.hypot((p.x - 1.7) / 1.08, p.y - 8.3)
        p.shade(RED_INK, smooth(2.35, 2.05, apple) * .95)
        p.shade((240, 140, 96), smooth(1.0, .5, np.hypot(p.x - 2.5, p.y - 7.6)) * .8)
        p.ink([(1.7, 6.4), (2.3, 5.2)], .6, 24)
    elif kind == "police":  # tomorrow's rules, and the one that counts
        w, h = 13, 15
        inside = pinned(p, w, h, cream, 12)
        p.shade(BLUE_INK, (inside > .5) * smooth(-.2, .2, 1.1 - np.abs(p.y - 2.5)) * .85)
        two = [(-3.9, 6.3), (-3.3, 5.2), (-2.1, 4.9), (-1.0, 5.7), (-1.2, 7.0), (-3.0, 8.6), (-4.1, 9.9), (-.6, 9.8)]
        p.ink(two, 1.25, 30, .95, RED_INK)
        for i, (y, n) in enumerate(((5.8, 4.2), (7.6, 4.6), (9.4, 3.4))):
            scribble(p, .8, y, n, 31 + i)
        scribble(p, -4.0, 11.5, 7.6, 35)
    else:  # the committee's, with the colours of the hall
        w, h = 12.6, 14
        inside = pinned(p, w, h, cream, 16)
        for x, colour in ((-3.4, BLUE_INK), (3.4, RED_INK)):
            p.shade(colour, (inside > .5) * smooth(-.15, .15, 1.6 - np.abs(p.x - x)) * smooth(-.15, .15, .9 - np.abs(p.y - 2.5)) * .9)
        scribble(p, -4.2, 5.6, 8.2, 41, PEN, 1.1)
        for i, (y, n) in enumerate(((7.6, 7.2), (9.4, 5.2))):
            scribble(p, -4.0, y, n, 42 + i)
    return finish(p, inside, w, h)


def poster(ticket):
    """The dance, from its own top left corner: the orange handbill of the hall, printed for a wall at the size of the map."""
    p = Page(-4, -7, 26, 25)
    w, h = 16, 20.5
    if ticket:
        # Slipped behind it, one end out in the sun. A colder pink than its own, or it would be lost on the orange wall.
        ends = [(9.6, 3.6), (20.4, -2.2), (23.6, 4.0), (12.8, 9.8)]
        pink = p.within(ends, .12, 4)
        p.lay(SHADOW, smooth(-.7, .3, p.within([(x - 1, y + .9) for x, y in ends], .1, 4)) * .5)
        paper = read(ASSETS / "hall-ticket.webp")[40:440, 300:740]
        p.fill(tint(p.warp(paper, ends), (150, 56, 78), (244, 134, 160), (255, 186, 198), 130, 216), pink)
        # It was folded in two to be hidden there: beyond the fold it catches the sun, before it goes back to the wall.
        along, across = .881 * (p.x - 9.6) - .473 * (p.y - 3.6), .473 * (p.x - 9.6) + .881 * (p.y - 3.6)
        fold = along - 9.6 + (noise(p.x, p.y, 2, 8) - .5) * .5
        p.shade((160, 54, 80), (pink > 0) * np.maximum(smooth(4.0, 6.8, across) * .28, smooth(-2.8, -.1, fold) * (fold < 0) * .32))
        p.shade((255, 226, 226), (pink > 0) * smooth(1.8, .2, fold) * (fold >= 0) * .60)
        p.shade((178, 44, 70), smooth(.40, .14, np.abs(pink - 1.25)) * .62)
        p.outline(pink, .75, .9)
    corners = [(0, 0), (w, 0), (w, h), (0, h)]
    inside = p.within(corners, .18, 6)
    p.lay(SHADOW, smooth(-.7, .3, p.within([(x - 1.1, y + .9) for x, y in corners], .2, 6)) * .55)
    bill = read(ASSETS / "hall-poster.webp")
    bh, bw = bill.shape[:2]
    p.fill(tint(p.warp(bill[int(bh * .62):], corners), (150, 78, 22), (236, 150, 44), (255, 196, 92), 90, 185), inside)
    # Its engraving, nearer than on the handbill: the drums before the curtain, or it would be one brown line.
    print_ = bill[int(bh * .447):int(bh * .597), int(bw * .413):int(bw * .713)]
    dark = 1 - smooth(78, 128, cv2.GaussianBlur(print_ @ np.array([.3, .59, .11], np.float32), (0, 0), 3))
    red = np.array([122, 28, 16], np.float32)
    got = p.warp(np.dstack([dark * 255] * 3), [(1.6, 7.6), (w - 1.6, 7.6), (w - 1.6, 16.2), (1.6, 16.2)])[..., 0] / 255
    p.shade(red, got * (np.abs(p.x - w / 2) < w / 2 - 1.6) * (np.abs(p.y - 11.9) < 4.3) * .94)
    # Two words in thick type above it, that nobody can read from the street.
    capitals(p, 2.3, 1.9, w - 4.6, 2.2, "HBDHE", 50, red)
    capitals(p, 4.6, 4.9, w - 9.2, 2.2, "BHD", 60, red)
    scribble(p, 3.0, 18.2, w - 6.2, 53, red, .9)
    p.outline(inside, .85, .92)
    for x, y in ((1.3, 1.2), (w - 1.3, 1.2)):
        p.lay(INK, smooth(.8, .55, np.hypot(p.x - x, p.y - y)) * .9)
    return p


# --- the sheet -------------------------------------------------------------------------------------------------------

def shipped(p):
    """At the size it is drawn from, as soft as the painting it is laid on."""
    flat = np.dstack([p.paint[..., :3] * p.paint[..., 3:], p.paint[..., 3]]).astype(np.float32)
    if p.soft:
        flat = cv2.GaussianBlur(flat, (0, 0), p.soft * K, borderType=cv2.BORDER_CONSTANT)
    flat = cv2.resize(flat, (p.shape[1] // FINE, p.shape[0] // FINE), interpolation=cv2.INTER_AREA)
    a = np.clip(flat[..., 3:], 0, 1)
    return np.dstack([np.where(a > .004, flat[..., :3] / np.maximum(a, .004), 0).clip(0, 255), a])


def pieces():
    return {
        "post": post(), "poleDown": pole(False), "poleUp": pole(True), "poleShadow": pole_shadow(),
        "curtain": curtain(), "box": box(),
        "parcel": lifted([(219, 226.6), (221.6, 226.9), (223.4, 228.2), (224.9, 229.7), (224.9, 233), (219, 233)]),
        "blue": board("blue", -1.6, 1), "red": board("red", 1.8, 2), "yellow": board("yellow", -2.2, 3), "green": board("green", 2.4, 4),
        "fountain": lifted([(1034.3, 199.4), (1036.4, 199.4), (1036.9, 204.6), (1040.6, 205.4), (1040.6, 207.6), (1038.6, 209.4), (1039.2, 214), (1041, 216),
                            (1046, 216.6), (1049.4, 218.6), (1049.2, 221.6), (1046.6, 223.6), (1046, 225.2), (1041.5, 226.4), (1031, 226.4), (1026, 225.4),
                            (1023.6, 223.4), (1022, 220.4), (1022, 218.6), (1024, 216.9), (1031, 215.8), (1031.8, 214), (1031.8, 209.4), (1030, 207.6), (1030.4, 205.2), (1034, 204.6)]),
        "doorway": doorway(), "leaf": leaf(False), "leafInside": leaf(True), "apples": crate(True), "emptied": crate(False),
        "postNotice": notice("post"), "groceryNotice": notice("grocery"), "policeNotice": notice("police"), "townhallNotice": notice("townhall"),
        "dance": poster(False), "danceTicket": poster(True),
    }


def main():
    wide, gap = 512, 2
    cells = []
    for name, p in pieces().items():
        art = shipped(p)
        ys, xs = np.nonzero(art[..., 3] > .012)
        x, y, u, v = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
        cells.append((name, art[y:v, x:u], p.left + x / DENSITY, p.top + y / DENSITY))
    # On shelves, the tallest first.
    table, placed, x, y, tall = {}, [], gap, gap, 0
    for name, art, left, top in sorted(cells, key=lambda cell: -cell[1].shape[0]):
        h, w = art.shape[:2]
        if x + w + gap > wide:
            x, y, tall = gap, y + tall + gap, 0
        placed.append((x, y, art))
        table[name] = {"x": x, "y": y, "w": w, "h": h, "left": float(left), "top": float(top)}
        x, tall = x + w + gap, max(tall, h)
    sheet = np.zeros((y + tall + gap, wide, 4), np.float32)
    for x, y, art in placed:
        sheet[y:y + art.shape[0], x:x + art.shape[1]] = np.dstack([art[..., :3], art[..., 3] * 255])
    image = Image.fromarray(np.rint(sheet).clip(0, 255).astype(np.uint8), "RGBA")
    image.save(ROOT / "public/assets/sprites/map_fronts.webp", quality=92, method=6)
    TABLE.write_text(json.dumps(table, indent=2) + "\n")
    # The art processor keeps the entries it finds in the manifest: this one is written here, in its format.
    manifest = json.loads(MANIFEST.read_text())
    manifest["map_fronts"] = {"file": "sprites/map_fronts.webp", "w": image.width, "h": image.height}
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    print(f"map_fronts {image.width}x{image.height}, {(ROOT / 'public/assets/sprites/map_fronts.webp').stat().st_size // 1024} kB, {len(table)} pieces")


if __name__ == "__main__":
    main()
