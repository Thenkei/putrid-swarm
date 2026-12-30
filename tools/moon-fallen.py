"""The two stragglers who stay on the ground of the full-moon wood (public/assets/sprites/epic_fallen.webp).

    python tools/moon-fallen.py

Needs the Python of tools/gait-inbetween.py (NumPy, Pillow, OpenCV contrib). The rescue ends on them and stays there,
the camera close: the cels their falls end on are painted for the yard and blur at that size. This sheet holds the last
key of each painting (art/raw/fall_en_brute_front.png, art/raw/thrown_shambler.png) FINE times finer, in the colours, at
the length and on the spot of the cel it takes over from, so nothing moves when it does.
"""
import importlib.util
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public/assets"
CELL_W, CELL_H = 224, 144  # the cell of the falls (src/render/mob-falls.json)
FINE, WIDE, HIGH, FEET = 2.5, 400, 200, 190  # `restingCel` in src/render/moon-hollow.ts
FALLEN = [("fall_en_brute_front", "mob_fall_brute", 13), ("thrown_shambler", "epic_thrown_shambler", 7)]


def tool(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), ROOT / f"tools/{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


gait = tool("gait-inbetween")


def bounds(cel):
    """Left, top, right and bottom of the solid ink."""
    ink = np.argwhere(cel[..., 3] > gait.SOLID)
    (top, left), (bottom, right) = ink.min(0), ink.max(0) + 1
    return left, top, right, bottom


def resting(painting, sheet, index):
    atlas = np.asarray(Image.open(ASSETS / f"sprites/{sheet}.webp").convert("RGBA")).astype(np.float32)
    row, column = divmod(index, atlas.shape[1] // CELL_W)
    last = atlas[row * CELL_H:(row + 1) * CELL_H, column * CELL_W:(column + 1) * CELL_W]
    left, top, right, bottom = bounds(last)
    key = gait.cut_keys(gait.RAW / f"{painting}.png", 4, 2)[0][7]
    key = gait.match_palette([key], [last[top:bottom, left:right]])[0]
    scale = (right - left) * FINE / key.shape[1]
    key[..., :3] *= key[..., 3:] / 255
    body = cv2.resize(key, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    x = round(WIDE / 2 + ((left + right) / 2 - CELL_W / 2) * FINE - body.shape[1] / 2)
    cel = np.zeros((HIGH, WIDE, 4), np.float32)
    cel[FEET - body.shape[0]:FEET, x:x + body.shape[1]] = body
    print(f"  {painting}: ×{scale:.3f}, {body.shape[1]}x{body.shape[0]} for {right - left}x{bottom - top}")
    return gait.unpremultiply(cel)


picture = Image.fromarray(np.concatenate([resting(*each) for each in FALLEN], axis=1), "RGBA")
path = ASSETS / "sprites/epic_fallen.webp"
picture.save(path, quality=88, method=6)
# The art processor keeps the entries it finds in the manifest: this one is written here, in its format.
listing = ASSETS / "manifest.json"
manifest = json.loads(listing.read_text())
manifest["epic_fallen"] = {"file": "sprites/epic_fallen.webp", "w": picture.width, "h": picture.height}
listing.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
print(f"✓ {path.name} {picture.width}x{picture.height} {path.stat().st_size} bytes")
