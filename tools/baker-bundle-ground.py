"""What sets the baker's bundle down in the lane, in front of the gate (src/assets/baker-gate.webp).

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/baker-bundle-ground.py

Writes src/assets/baker-bundle-ground.webp, two pictures one above the other, which src/scenes/baker-morning.ts lays on
the lane at its own density: the first under the bundle, the shade it keeps against the ground and its reflection where
there is water; the second over it, the mud its lower logs have sunk into, their own shade near it, and dead leaves.

The bundle (baker-kindling.webp) is painted three quarters on: its lowest edge climbs away to the right, and the shade
has to follow it. Nothing is drawn: the mud and the leaves are the lane's own, taken from a few steps away.
"""
import cv2
import numpy as np

from retouch import ASSETS, area, over, read, resized, save, shifted

# The work is twice the measures the scene is laid out in (720 x 405). Points below are pixels of the work.
SIZE = 1440, 810
SHAPE = SIZE[::-1]
BUNDLE = 286, 178, 616, 438
# What is written: this piece of it, at the density of the painted lane.
LEFT, TOP, WIDE, HIGH = 240, 440, 720, 310
YY, XX = np.mgrid[0:SIZE[1], 0:SIZE[0]].astype(np.float32)
DARK = (14, 18, 27)

# The puddle in front of its left end, inside its shore.
WATER = [(230, 666), (262, 662), (292, 657), (330, 659), (352, 662), (386, 658), (406, 662), (440, 665), (461, 669), (471, 676),
         (476, 685), (471, 692), (454, 699), (430, 705), (412, 714), (398, 722), (370, 727), (340, 726), (310, 725), (280, 726),
         (255, 720), (230, 710)]
# Where the logs rest, from the left: the ground under each of them, which its reflection starts from.
FOOTING = [(286, 552), (346, 562), (420, 612), (560, 580), (750, 512), (902, 474)]
LEAVES = {
    "oak": [(857, 678), (863, 673), (870, 669), (878, 668), (876, 666), (873, 664), (874, 661), (880, 660), (888, 659), (893, 661),
            (901, 661.5), (906, 659), (904, 656.5), (901, 654), (904, 651), (912, 649.5), (921, 650), (928, 653), (935, 652.5),
            (934, 649), (938, 647), (944, 646.5), (950, 649), (954, 652), (960, 651), (965, 654), (967, 659), (973, 664), (968, 663),
            (960, 660), (953, 660), (947, 665), (941, 668), (938, 674), (932, 680), (926, 684), (917, 688), (909, 688), (910, 684),
            (913, 680), (909, 680), (905, 684), (899, 688), (891, 691), (883, 690.5), (886, 686), (891, 682), (885, 682), (878, 685),
            (872, 686), (864, 682)],
    "russet": [(580, 430), (582, 426), (586, 425), (589, 427), (593, 425), (593, 421), (597, 420.5), (602, 422), (607, 420), (611, 417),
               (616, 417), (619, 420), (621, 424), (626, 426), (632, 425), (639, 426), (645, 428), (649, 431), (646, 434), (641, 436),
               (643, 438), (644, 440), (637, 440), (630, 440), (625, 438), (622, 441), (619, 443), (615, 442), (610, 440), (607, 437),
               (603, 435), (600, 437), (597, 439), (590, 439), (584, 436), (582, 433)],
    "pale": [(485, 756), (490, 754), (497, 752), (499, 749), (501, 745), (505, 742), (510, 744), (517, 739), (521, 742), (528, 739),
             (537, 740), (539, 742), (535, 747), (541, 746), (550, 747), (558, 745), (568, 745), (566, 749), (565, 754), (560, 756),
             (552, 758), (557, 762), (552, 766), (543, 767), (535, 766), (531, 764), (529, 768), (526, 770), (520, 767), (515, 762),
             (511, 758), (505, 758), (500, 760), (495, 764), (488, 763), (485, 760)],
}


class Layer:
    """Paint on nothing: its colour, and how much of it there is."""

    def __init__(self):
        self.paint, self.there = np.zeros((*SHAPE, 3), np.float32), np.zeros((*SHAPE, 1), np.float32)

    def lay(self, paint, mask):
        there = mask + self.there * (1 - mask)
        self.paint = (np.asarray(paint, np.float32) * mask + self.paint * self.there * (1 - mask)) / np.maximum(there, 1e-4)
        self.there = there


def leaf(lane, name, at, turn, size, light, flipped=False):
    """One of the lane's leaves, elsewhere: its paint and where it is."""
    points = np.float32(LEAVES[name])
    middle, k, c, s = points.mean(0), size * (-1 if flipped else 1), np.cos(np.radians(turn)), np.sin(np.radians(turn))
    matrix = np.float32([[k * c, -size * s, 0], [k * s, size * c, 0]])
    matrix[:, 2] = np.float32(at) - matrix[:, :2] @ middle
    mask = area(SHAPE, points, .5)
    paint = cv2.warpAffine(lane * light, matrix, SIZE, flags=cv2.INTER_CUBIC)
    return paint, cv2.warpAffine(mask, matrix, SIZE, flags=cv2.INTER_LINEAR)[..., None]


def main():
    lane = resized(read(ASSETS / "baker-gate.webp"), *SIZE)
    kindling = cv2.imread(str(ASSETS / "baker-kindling.webp"), cv2.IMREAD_UNCHANGED).astype(np.float32)
    x, y, w, h = BUNDLE
    kindling = resized(np.dstack([kindling[..., :3] * kindling[..., 3:] / 255, kindling[..., 3] / 255]), w, h)
    wood, body = np.zeros((*SHAPE, 3), np.float32), np.zeros((*SHAPE, 1), np.float32)
    body[y:y + h, x:x + w] = kindling[..., 3:].clip(0, 1)
    wood[y:y + h, x:x + w] = kindling[..., :3] / np.maximum(body[y:y + h, x:x + w], 1e-3)
    # The lowest point of the bundle in each column, and its shape there, without the frayed threads of the cloth.
    columns = np.arange(x + 3, x + w - 8)
    edge = np.array([np.max(np.where(body[:, i, 0] > .5)[0]) for i in columns], np.float32)
    edge = np.interp(np.arange(SIZE[0]), columns, cv2.GaussianBlur(edge[None], (0, 0), 3)[0])[None]
    along = ((XX > x + 4) & (XX < x + w - 10)).astype(np.float32)
    water = area(SHAPE, WATER, 1.6)

    under = Layer()
    # The shade: deep where a log touches, open towards us and to the left, away from the morning sun.
    rest = np.array(FOOTING, np.float32)
    pool = area(SHAPE, [*(rest - (0, 14)), *(rest[::-1] + ((-12, 12), (-24, 30), (-26, 36), (-34, 22), (-24, 40), (-14, 30)))], 10)
    gap = area(SHAPE, [(288, 520), (345, 545), (424, 606), (404, 624), (352, 612), (300, 588), (280, 562)], 6)
    shade = np.maximum.reduce([pool * .68, gap * .84, shifted(body, -9, 16, 8) * .74, shifted(body, -3, 7, 3) * .9])
    shade *= (YY > np.interp(XX[0], *rest.T)[None] - 60)[..., None]
    under.lay(DARK, shade * (1 - water * .8))
    # The puddle gives back what stands over it, a little darker and shaken.
    foot = np.interp(XX, *rest.T).astype(np.float32)
    seen_x, seen_y = XX + 1.4 * np.sin(YY * .62) + .8 * np.sin(YY * .23 + XX * .05), 2 * foot - YY
    mirror = lambda picture: cv2.remap(picture, seen_x, seen_y, cv2.INTER_LINEAR)
    back = cv2.GaussianBlur(mirror(body), (0, 0), 1.1)[..., None]
    under.lay(cv2.GaussianBlur(mirror(wood), (0, 0), .9) * .56 + np.array([26, 18, 16]), back * water * .86)

    front = Layer()
    # The wood darkens down to the ground.
    rise = edge - YY
    front.lay(DARK, (np.clip(1 - rise / 30, 0, 1) ** 2 * (rise > -3) * .6 * along)[..., None] * body)
    # Mud over its foot: the lane as it is painted there, its lip uneven, dark where the wood goes in.
    rng = np.random.default_rng(6)
    rough = lambda grain: (lambda n: n / np.abs(n).max())(cv2.GaussianBlur(rng.standard_normal((1, SIZE[0])).astype(np.float32), (0, 0), grain)[0])
    lip = 5.4 + 3.6 * rough(9) + 1.8 * rough(3)
    lip += 9 * np.exp(-((np.arange(SIZE[0]) - 424) / 26) ** 2)
    sunk = np.interp(np.arange(SIZE[0]), [330, 392, 870, 893], [0, 1, 1, .2])
    into = rise - (lip * sunk)[None]
    mud = cv2.GaussianBlur(((into < 0) & (rise > -9)).astype(np.float32) * along, (0, 0), .8)[..., None] * (sunk[None] > .02)[..., None]
    near = np.clip(1 + into / 11, 0, 1)[..., None]
    front.lay(DARK, cv2.GaussianBlur(((into >= 0) & (into < 3)).astype(np.float32), (0, 0), 1.)[..., None] * body * .75 * (sunk[None] > .02)[..., None])
    front.lay(over(np.roll(lane, -10, 0), DARK, shade * .62 + .14 * near), mud * np.clip(1 + (rise + 9) / 12, 0, 1)[..., None])
    for name, at, turn, size, light, flipped in (
            ("oak", (371, 604), 9, .78, .84, True), ("pale", (640, 556), -17, .84, .86, False), ("russet", (812, 492), -13, .9, 1.02, True)):
        paint, mask = leaf(lane, name, at, turn, size, light, flipped)
        front.lay(DARK, shifted(mask, -1, 4, 2.4) * .62)
        front.lay(paint, mask)

    box = np.s_[TOP:TOP + HIGH, LEFT:LEFT + WIDE]
    size = round(WIDE * 850 / SIZE[0]), round(HIGH * 850 / SIZE[0])
    parts = [resized(np.dstack([part.paint[box] * part.there[box], part.there[box]]), *size) for part in (under, front)]
    sheet = np.vstack(parts)
    there = sheet[..., 3:].clip(0, 1)
    save(ASSETS / "baker-bundle-ground.webp", sheet[..., :3] / np.maximum(there, 1e-3), 84, there)


if __name__ == "__main__":
    main()
