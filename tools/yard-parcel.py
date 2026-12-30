"""The parcel by the letterbox, in the yard: the painted parcel of the searches, in the shape the yard sees one.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/yard-parcel.py

Writes src/assets/yard-parcel.webp, FINE pixels for one of the yard's, which src/render/mailbox-paper.ts draws in the
same frame. The parcel is painted in art/raw/search/parcel.png, seen from higher up: its three faces are laid each on
its own, with their string. The label comes from the kraft one next to it, box-kraft.png. The shadow is the yard's.
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, area, ink, over, quad, read, resized, save

# The frame, in pixels of the yard from the middle of the parcel, and the parcel in it: its lid, then the ground.
LEFT, TOP, WIDE, HIGH = -18, -13, 36, 28
A, B, C, D, E, F, G = (-16, -5), (-2, -11), (16, -5), (2, 1), (-16, 7), (2, 13), (16, 7)
LABEL = [(-14.6, -2.6), (-7.9, -.4), (-7.9, 5.4), (-14.6, 3.2)]
# Painted three times as large as it is kept.
FINE, WORK = 4, 12
SHAPE = (HIGH * WORK, WIDE * WORK)
DARK, EDGE = np.float32((16, 24, 38)), np.float32((150, 208, 250))
# Each face: its corners in the painting, where they go, and its light, which is that of the letterbox beside it.
FACES = [
    ([(13, 73), (177, 120), (177, 300), (13, 249)], [A, D, F, E], (1.0, .92, .88)),
    ([(180, 120), (330, 74), (330, 246), (180, 300)], [D, C, G, F], (.66, .60, .60)),
    ([(11, 72), (172, 16), (332, 70), (178, 119)], [A, B, C, D], (1.18, 1.10, 1.0)),
]
at = lambda points: (np.float32(points) - (LEFT, TOP)) * WORK
face = lambda picture, source, target, light: quad(picture, source, at(target), SHAPE[::-1]) * np.float32(light)

# The far corner of the lid is folded in: its paper is carried on up to where the corner would be.
box = np.pad(read(RAW / "search/parcel.png"), ((20, 0), (0, 0), (0, 0)))
clear = (box[..., 2] > 150) & (box[..., 0] > 150) & (box[..., 1] < 90)
clear[:20] = True
clear = cv2.dilate(clear.astype(np.uint8), np.ones((9, 9))) > 0
for y in range(62, -1, -1):
    box[y, 91:250] = np.where(clear[y, 91:250, None], box[y + 17, 91:250], box[y, 91:250])

box, out = cv2.GaussianBlur(box, (0, 0), .6), np.zeros((*SHAPE, 3), np.float32) + DARK
for source, target, light in FACES:
    out = over(out, face(box, source, target, light), area(SHAPE, at(target), .8))
label = face(read(RAW / "search/box-kraft.png"), [(164, 68), (229, 37), (283, 65), (218, 97)], LABEL, (1.02, 1.03, 1.03))
out = over(out, label, area(SHAPE, at(LABEL), .8))
for fold in ((A, D, F), (D, C)):
    out = ink(out, at(fold), .42 * WORK, DARK, .85, 1.5)
# The two edges of the lid that are turned to us catch the light.
for edge in (((-15.2, -5.55), (1.7, .05)), ((2.3, .05), (15.2, -5.55))):
    out = ink(out, at(edge), .45 * WORK, EDGE, .7, 1.5)
rim = at([A, B, C, G, F, E, A])
line = ink(np.zeros((*SHAPE, 1), np.float32), rim, .66 * WORK, (1,), 1, 1.5)
out, solid = over(out, DARK, line * .97), np.maximum(area(SHAPE, rim, 1), line)
size = WIDE * FINE, HIGH * FINE
veil = resized(solid, *size).clip(0, 1)
save(ASSETS / "yard-parcel.webp", resized(out * solid, *size) / np.maximum(veil, 1e-2), 88, veil)
