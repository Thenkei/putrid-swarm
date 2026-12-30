#!/usr/bin/env python3
"""Gives the lane of the encore a second neighbour, out of its own painting.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/finale-lane-house.py [--sheet <file>]

plate_finale_run is tiled with its own mirror image behind the mower, so its gabled house used to face itself at every
other joint. The painting has a low house as well, cut by its right edge. Here it is whole, and stands where the gabled
one does: its front turned over, carried past the edge the way the lane already joins there, and closed by its near end
as it is painted. Nothing is drawn: the three pieces are cut from art/raw/plate_finale_run.png, at the place and scale they have in it.

Writes src/assets/finale-lane-house.webp, laid over the mirrored tile only; its place on the plate is LANE_HOUSE in
src/render/finale-dawn.ts. --sheet lays the joint out beside the old one, to look at.
"""
import argparse
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'art/raw/plate_finale_run.png'
OUT = ROOT / 'src/assets/finale-lane-house.webp'

# Everything below is in pixels of the source, 1536 wide; the plate ships at 1280.
PLATE = 1280
# The part of it that is worked on, and the box the patch is cut to. Keep in step with LANE_HOUSE in finale-dawn.ts.
WORK = (700, 800)
BOX = (0, 126, 594, 780)
# The near corner of the low house in the painting, and where its two corners go.
CORNER = 1135
LEFT, RIGHT = 38, 544
# How far the patch reaches past its cuts, and over how much it goes out.
REACH, FEATHER = 9, 3


def inside(*points):
    mask = np.zeros((WORK[1], WORK[0]), np.uint8)
    cv2.fillPoly(mask, [np.array(points, np.int32)], 255)
    return mask


def moved(source, column):
    """The columns of the painting that `column` gives for each of ours; past its edge it is mirrored, as in the lane."""
    x = column(np.arange(WORK[0]))
    x = np.where(x >= source.shape[1], 2 * source.shape[1] - 1 - x, x)
    return source[:WORK[1], np.clip(x, 0, source.shape[1] - 1)]


def build(source):
    # The painting as it is, but for the gabled house, its gate and what is in front of them.
    own = source[:WORK[1], :WORK[0]]
    own_mask = 255 - inside((36, 752), (36, 640), (34, 470), (34, 432), (44, 420), (44, 404), (20, 402), (20, 384), (60, 352),
                            (196, 186), (212, 180), (330, 222), (340, 150), (402, 150), (402, 250), (440, 310), (552, 404), (552, 424),
                            (548, 470), (548, 570), (566, 600), (566, 640), (548, 640), (548, 752))
    # The front turned over, short of the street lamp. At the foot of the wall a flower lies across the painting's edge.
    edge = RIGHT - (source.shape[1] - 1 - CORNER)
    front = moved(source, lambda x: RIGHT - x + CORNER)
    front_mask = inside((edge - 30, 0), (RIGHT + 10, 0), (RIGHT + 10, 350), (RIGHT + 22, 356), (RIGHT + 24, WORK[1]), (edge + 16, WORK[1]),
                        (edge + 16, 660), (edge - 30, 640))
    # The other end: the near one as it is painted, up to its window, above the gutter up to the chimney.
    end = moved(source, lambda x: x - LEFT + CORNER)
    end_mask = inside((LEFT - 10, 230), (LEFT - 10, 350), (LEFT - 22, 356), (LEFT - 22, 760), (LEFT + 142, 760), (LEFT + 142, 662), (LEFT + 104, 636),
                      (LEFT + 104, 462), (LEFT + 210, 462), (LEFT + 210, 300), (LEFT + 150, 230))
    pieces, masks = [own, front, end], [own_mask, front_mask, end_mask]
    if not np.logical_or.reduce(masks).all():
        raise SystemExit('a piece of the lane is left bare between the cuts')

    # The cuts follow what is painted, and the light is evened across them without softening the ink.
    finder = cv2.detail_GraphCutSeamFinder('COST_COLOR_GRAD')
    cuts = finder.find([p.astype(np.float32) / 255 for p in pieces], [(0, 0)] * 3, [cv2.UMat(m) for m in masks])
    cuts = [c.get() for c in cuts]
    blender = cv2.detail_MultiBandBlender()
    blender.setNumBands(3)
    blender.prepare((0, 0, *WORK))
    for piece, cut in zip(pieces, cuts):
        blender.feed(cv2.UMat(piece.astype(np.int16)), cut, (0, 0))
    lane = np.clip(blender.blend(None, None)[0], 0, 255).astype(np.uint8)

    reach = cv2.dilate(255 - cuts[0], cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * REACH + 1,) * 2))
    alpha = cv2.GaussianBlur(reach, (0, 0), FEATHER)
    return lane, alpha


def sheet(source, patch, file):
    """The old joint, then the new one, as they pass behind the mower."""
    plate = Image.fromarray(cv2.cvtColor(source, cv2.COLOR_BGR2RGB)).resize((PLATE, round(PLATE * source.shape[0] / source.shape[1])), Image.LANCZOS)
    laid = plate.copy()
    laid.paste(patch, tuple(round(v * PLATE / source.shape[1]) for v in BOX[:2]), patch)
    both = Image.new('RGB', (PLATE, 2 * plate.height + 8))
    for row, left in enumerate((plate, laid)):
        y = row * (plate.height + 8)
        both.paste(left.transpose(Image.FLIP_LEFT_RIGHT).crop((PLATE // 2, 0, PLATE, plate.height)), (0, y))
        both.paste(plate.crop((0, 0, PLATE // 2, plate.height)), (PLATE // 2, y))
    both.save(file, quality=90)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--sheet')
    args = parser.parse_args()
    source = cv2.imread(str(SOURCE))
    lane, alpha = build(source)
    x0, y0, x1, y1 = BOX
    if max(alpha[:, x0].max(), alpha[y0].max(), alpha[:, x1 - 1].max(), alpha[y1 - 1].max()) > 3:
        raise SystemExit('the patch reaches the edge of its box: widen BOX')
    scale = PLATE / source.shape[1]
    size = (round((x1 - x0) * scale), round((y1 - y0) * scale))
    patch = Image.fromarray(np.dstack([cv2.cvtColor(lane, cv2.COLOR_BGR2RGB), alpha])[y0:y1, x0:x1]).resize(size, Image.LANCZOS)
    patch.save(OUT, quality=88, method=6)
    print(f'{OUT.relative_to(ROOT)}: {size[0]}x{size[1]} at {round(x0 * scale)},{round(y0 * scale)} of the plate, {OUT.stat().st_size // 1024} kB')
    if args.sheet:
        sheet(source, patch, args.sheet)


if __name__ == '__main__':
    main()
