#!/usr/bin/env python3
"""The fingers of Hugo's bitten hand, cut apart so that they can move without him.

    python tools/orchard-hand.py [--look <dir>]

`orchard_arm_bitten.webp` and `orchard_arm_tied.webp` are the same arm painted twice, without the rope and with it: the
fingers are cut from both, along the same lines. Where two fingers touch, the line between them was painted once. It
stays with the one in front, and the one behind is carried on a little way under it, for when it is drawn back.

`public/assets/sprites/orchard_hand.webp` holds the fingers of each arm, and the hole they leave in it. In
`src/render/orchard-hand.json`, `pieces` says where they are in the sheet and where they were on the arm: laid there in
the hole, they are the arm. `squares` says which squares of a finger hold any paint. `--look` writes pictures to check
by eye.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import SPRITES, Sheet, bled, look, published, smooth  # noqa: E402
from retouch import ROOT, area, curve, ink, over  # noqa: E402

LAYOUT = ROOT / "src/render/orchard-hand.json"
# The side of the squares a finger is bent by.
CELL = 15
# The line of this painting, BGR.
INK = (12, 10, 26)

# Everything below is in pixels of orchard_arm_bitten, 210 x 640.
# The lines between the fingers, down to where the skin is one again.
INDEX_MIDDLE = [(120.8, 18), (119.2, 21.5), (118.2, 25), (117.7, 30), (117.4, 37), (115, 41), (113, 50), (113, 62)]
MIDDLE_RING = [(80, 44), (81.4, 48.3), (82.5, 49.6), (82.6, 55), (83.1, 58.5), (83.6, 62), (83.7, 71), (82.9, 76), (82, 79.5)]
RING_LITTLE = [(63, 72), (64.7, 77), (65.7, 82), (66.3, 87), (66.2, 91.5), (65.2, 96), (63.6, 100.5), (61.6, 105)]
# Each finger: what parts it from the others, closed well outside the arm; where it grows out of the hand, and which way it points.
FINGERS = {
    "index": (INDEX_MIDDLE + [(113, 96), (152, 96), (172, 40), (172, -4), (126, -4)], (129, 76), (-1.5, -52)),
    "middle": (INDEX_MIDDLE[::-1] + [(118, 6), (84, 6), (80, 24), *MIDDLE_RING, (82, 96), (113, 96)], (98, 76), (-6, -48)),
    "ring": (MIDDLE_RING[::-1] + [(70, 44), (56, 60), *RING_LITTLE, (64, 110), (82, 110)], (78, 80), (-4, -25)),
    "little": (RING_LITTLE[::-1] + [(40, 72), (40, 124), (64, 124)], (59, 103), (-5, -25)),
    "thumb": ([(170, 96), (170, 106), (169.5, 112), (169, 118), (168.5, 124), (167, 132), (186, 160), (214, 150), (214, 60), (176, 60)], (174, 126), (16, -33)),
}
# Which lies over which, where two of them touch.
IN_FRONT = {"middle": "index", "ring": "middle", "little": "ring"}
# How far below the place it grows from a finger melts into the hand.
MELTS = 11
# What is behind another finger and is only seen when one of them moves: the end of the middle one, and the far side of the two small ones.
TIP = [(116, 16.5), (119.5, 19.6), (122.6, 23.4), (124.2, 27.6), (123.6, 32), (121, 35.3), (116.5, 37.4)]
UNDER = {"ring": MIDDLE_RING + [(88, 79.5), (91, 70), (90, 58), (88, 50)], "little": RING_LITTLE + [(68, 105), (72, 96), (72, 84), (70, 77)]}
# The tied arm, from the bitten one.
TIED = np.float32([[1.0064, .0014, -6.04], [-.0016, .9995, .22]])


class Arm:
    """One of the two paintings, and its fingers: each the paint of a whole arm, and how much of it the finger covers."""

    def __init__(self, name, place):
        arm = np.asarray(Image.open(SPRITES / f"{name}.webp").convert("RGBA")).astype(np.float32)
        self.cover, self.place = arm[..., 3:] / 255, place
        # Past its rim the arm has no colour of its own, and a sheet is packed better when the colour goes on.
        self.paint = np.where(self.cover > .02, arm[..., 2::-1], bled(arm[..., 2::-1], self.cover, 3))
        self.shape = self.cover.shape[:2]
        self.yy, self.xx = np.mgrid[0:self.shape[0], 0:self.shape[1]].astype(np.float32)[..., None]

    def at(self, points):
        return np.float32(points) @ self.place[:, :2].T + self.place[:, 2]

    def along(self, finger):
        """How far out of the hand each pixel is, the way the finger points."""
        _, root, way = FINGERS[finger]
        (x, y), (dx, dy) = self.at([root])[0], np.float32(way) / np.hypot(*way)
        return (self.xx - x) * dx + (self.yy - y) * dy

    def seen(self, finger):
        """What is seen of a finger, gone in the hand it grows from."""
        return area(self.shape, self.at(FINGERS[finger][0]), .4) * smooth(self.along(finger) / MELTS + 1)

    def outline(self, finger):
        return area(self.shape, self.at(FINGERS[finger][0]), .4)

    def finger(self, name):
        """A finger and, where it lies under another or under the hand, a little more of the painting: no gap shows between the two."""
        own = self.outline(name)
        over_it = self.outline(IN_FRONT[name]) if name in IN_FRONT else 1 - sum(self.outline(finger) for finger in FINGERS) if name == "thumb" else 0
        near = np.clip(own + cv2.dilate(own * self.cover, np.ones((5, 5), np.uint8))[..., None] * over_it, 0, 1)
        paint, cover = self.paint, self.cover * near * (self.along(name) > -MELTS)
        if name == "middle":
            tip = curve(self.at(TIP))
            shade = np.full_like(paint, paint[28:34, int(self.at([(116, 30)])[0][0])].mean(0) * .8)
            hidden = area(self.shape, tip, .45) * (1 - near)
            return over(paint, ink(shade, tip, 2.6, INK), hidden), cover + hidden
        if name in UNDER:
            sure = (own > .9) & (self.cover > .97)
            hidden = area(self.shape, self.at(UNDER[name]), .6) * (1 - near)
            return over(paint, bled(paint, sure.astype(np.float32), 4), hidden), cover + self.cover * hidden
        return paint, cover


def squares(alpha, places):
    """For each row of squares of a finger, the first and the last that hold any paint."""
    found = {}
    for name, (x, y, w, h, *_) in places.items():
        if not name.endswith("hole"):
            held = [np.nonzero(alpha[y + top:min(y + h, y + top + CELL + 1), x:x + w, 0].max(0) > 1 / 255)[0] for top in range(0, h, CELL)]
            found[name] = [[int(row.min()) // CELL, int(row.max()) // CELL] for row in held]
    return found


def main():
    folder = Path(sys.argv[sys.argv.index("--look") + 1]) if "--look" in sys.argv else None
    sheet = Sheet(330)
    for name, arm in {"bitten": Arm("orchard_arm_bitten", np.float32([[1, 0, 0], [0, 1, 0]])), "tied": Arm("orchard_arm_tied", TIED)}.items():
        hole = np.clip(sum(arm.seen(finger) for finger in FINGERS), 0, 1)
        sheet.add(f"{name}_hole", np.zeros_like(arm.paint), np.where(arm.cover > 0, hole, 0), 0, 0)
        laid, laid_cover = arm.paint * arm.cover * (1 - hole), arm.cover * (1 - hole)
        for finger in FINGERS:
            paint, cover = arm.finger(finger)
            sheet.add(f"{name}_{finger}", paint, cover, 0, 0)
            # Each goes in under what is already there: the one in front first.
            laid, laid_cover = laid + paint * cover * (1 - laid_cover), laid_cover + cover * (1 - laid_cover)
            if folder:
                look(folder, f"{name}-{finger}", over(np.full_like(paint, (200, 150, 120)), paint, cover)[:165], 5)
        if folder:
            apart = np.abs(laid - arm.paint * arm.cover).max(2)
            print(name, "laid back, from the arm:", apart[:165].mean().round(3), apart.max().round(1), np.abs(laid_cover - arm.cover).max().round(3))
            look(folder, f"{name}-hand", np.hstack([over(np.full_like(arm.paint, (200, 150, 120)), *bare)[:165] for bare in
                                                    [(arm.paint, arm.cover * (1 - hole)), (laid / np.maximum(laid_cover, 1e-3), laid_cover)]]), 5)
    _, alpha, places = sheet.packed()
    published("orchard_hand", sheet, LAYOUT, "pieces", 90, more={"cell": CELL, "squares": squares(alpha, places)})


if __name__ == "__main__":
    main()
