"""The light chain between the big one and the captive's ankle, in the garden shed (src/scenes/shed.ts).

It was drawn link by link in flat strokes, beside the painted chain it hangs from. Its links are two links of that very
chain (art/raw/plate_shed_post.png), so that they have its rust, its ink and its light:

- one seen from its side: the last of the painted chain. Another link lies in its left half, so its right half is
  mirrored;
- one seen edge on, whole.

python tools/shed-chain.py    # src/render/shed-chain.webp: the first in 56 x 32 pixels, the second under it in 56 x 16
"""
import cv2
import numpy as np

from retouch import RAW, ROOT, area, curve, read, resized, save

# Pixels of the picture for one of the painting. The scene draws it at half its size, and the plate at .83 of the
# painting's: a link of the light chain is nearly six times smaller than those of the big one.
SCALE = .287
SIDE = {
    "outer": [(118, 582), (128, 579.6), (140, 579.4), (152, 581.2), (164, 585), (178, 590), (192, 595.4), (204, 601.8), (214, 608.8), (222.5, 618), (228, 628.5), (230.4, 640),
              (229, 650.5), (224, 660), (215, 667.6), (203, 673.2), (189, 677.6), (174, 680), (158, 680.4), (144, 678), (130, 674.6), (118, 671)],
    "hole": [(120, 612), (134, 610.6), (148, 612), (160, 616.4), (172, 620.8), (184, 628), (195.6, 636.6), (193, 641), (182, 645.4), (168, 647.6), (152, 646), (136, 642.6), (120, 640)],
    "middle": (140, 629.4), "turn": 8,
}
EDGE = {
    "outer": [(263.8, 473), (265, 465), (269, 458.4), (275.5, 455), (286, 454.2), (302, 453.8), (320, 454.2), (340, 455.4), (358, 457.4), (374, 460), (388, 463.6), (397, 467.6),
              (403, 474), (405.4, 482), (403, 487.6), (394, 489.4), (380, 488.6), (362, 486.4), (344, 484.8), (326, 483.8), (306, 483.4), (290, 484.8), (279, 488.6), (273, 489.8),
              (267, 484.6), (264.2, 479)],
    "middle": (334.6, 471.6), "turn": 3.4,
}


def cut(painting, link, width, height):
    """A link laid level, its middle in the middle, its colours multiplied by what it covers."""
    closed = lambda points: curve([*points, points[0]])
    mask = area(painting.shape[:2], closed(link["outer"]), .5)
    if "hole" in link:
        mask *= 1 - area(painting.shape[:2], closed(link["hole"]), .5)
    level = cv2.getRotationMatrix2D(link["middle"], link["turn"], 1)
    level[:, 2] += np.array([width / 2, height / 2]) - link["middle"]
    return cv2.warpAffine(np.dstack([painting * mask, mask]), level, (width, height), flags=cv2.INTER_CUBIC).clip(0, 255)


painting = read(RAW / "plate_shed_post.png")
size = round(56 / SCALE)
side = cut(painting, SIDE, size, round(32 / SCALE))
side[:, :size // 2] = side[:, ::-1][:, :size // 2]
edge = cut(painting, EDGE, size, round(16 / SCALE))
sheet = np.vstack([resized(side, 56, 32), resized(edge, 56, 16)])
alpha = sheet[..., 3:].clip(0, 1)
save(ROOT / "src/render/shed-chain.webp", sheet[..., :3] / np.maximum(alpha, 1e-3), 92, alpha)
