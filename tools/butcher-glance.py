"""The butcher looking over his shoulder, for the wood of the full moon (public/assets/sprites/mob_glance_brute.webp).

    uv run --with numpy --with pillow python tools/butcher-glance.py

His walk (mob_gait_brute) is painted from behind and from the front, with nothing between the two. This one cel, in the
cell of that walk, is his back with both feet under him and the head of a front cel come round over the shoulder: the
shirt goes back over the jaw along its own collar, with a line of ink where they meet.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / "public/assets"
WIDE, HIGH, COLUMNS = 192, 152, 8  # src/render/mob-gaits.json
BACK, FACE = 20, 4  # the face is painted looking left: it is turned over
# In the cell: the collar of the back, from left to right, then the head to take from the cel turned over.
COLLAR = [(96.5, 44.2), (100, 44), (104, 44.6), (108, 46.6), (112, 48.8), (116, 51.2), (119, 53)]
HEAD = [(96.5, 36), (103, 34), (113, 34), (121.5, 38), (122, 43), (119, 46.5), (118.5, 51), (117, 58), (110, 61), (101, 60), (99, 50), (97, 46)]
RISEN = (1, -4)  # he draws himself up to look
INK = np.array([.18, .09, .05])


def inside(corners):
    """How much of each pixel of the cell is within an outline."""
    fine = Image.new("L", (WIDE * 8, HIGH * 8))
    ImageDraw.Draw(fine).polygon([(x * 8, y * 8) for x, y in corners], fill=255)
    return np.asarray(fine.resize((WIDE, HIGH), Image.BOX))[..., None] / 255


def glance():
    walk = Image.open(ASSETS / "sprites/mob_gait_brute.webp").convert("RGBA")

    def cel(index):
        left, top = index % COLUMNS * WIDE, index // COLUMNS * HIGH
        return np.asarray(walk.crop((left, top, left + WIDE, top + HIGH))) / 255

    back, face = cel(BACK), cel(FACE)[:, ::-1]
    above = [(90, 20), (126, 20), (126, COLLAR[-1][1]), *COLLAR[::-1], (90, COLLAR[0][1])]
    shirt = back[..., 3:] * (1 - inside(above))
    head = np.roll(face * np.concatenate([np.ones((HIGH, WIDE, 3)), inside(HEAD)], 2), RISEN[::-1], (0, 1))
    behind = head[..., 3:] * (1 - shirt)
    alpha = shirt + behind
    paint = (back[..., :3] * shirt + head[..., :3] * behind) / np.maximum(alpha, 1e-6)
    seam = .62 * inside([(x, y - .2) for x, y in COLLAR] + [(x, y + 1) for x, y in COLLAR[::-1]]) * (head[..., 3:] > .3)
    paint = paint * (1 - seam) + INK * seam
    return Image.fromarray(np.round(np.dstack([paint, alpha]).clip(0, 1) * 255).astype(np.uint8), "RGBA")


picture = glance()
path = ASSETS / "sprites/mob_glance_brute.webp"
picture.save(path, quality=90, method=6)
# The art processor keeps the entries it finds in the manifest: this one is written here, in its format.
listing = ASSETS / "manifest.json"
manifest = json.loads(listing.read_text())
manifest["mob_glance_brute"] = {"file": "sprites/mob_glance_brute.webp", "w": WIDE, "h": HIGH}
listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
print(f"✓ {path.name} {WIDE}x{HIGH} {path.stat().st_size} bytes")
