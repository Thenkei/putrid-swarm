"""The tufts the orchard's rabbit lands behind when it is clapped away.

    python tools/orchard-run-grass.py

Its run up the meadow (src/render/orchard-run.json) is drawn over the painting of the pole, whose grass would all be
behind it. At each landing the blades standing in front of its feet are cut out of that same painting, as shipped, on
their own ink: whole at the foot of the tuft, blade by blade at its top. Laid back where they were cut they do not
show; over the rabbit, it sinks into the grass and comes out of it. Written with their place on the painting in the
same file, and with how far above the foot line of its cell each bounding cel has its paws: the painter drew some of
them in the air, and a paw has to touch the ground to go into the grass.
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PLATE = ROOT / "public/assets/plates/plate_orchard_pole.webp"
MANIFEST = ROOT / "public/assets/manifest.json"
RUN = ROOT / "src/render/orchard-run.json"
CELS = ROOT / "src/render/orchard-cels.json"
KEY = "orchard_run_grass"
# Of a rabbit as near as the flattened grass, in pixels of the painting: how far a tuft goes either side of its feet,
# above them and below them. Further landings follow the distance.
SIDE, ABOVE, BELOW = 150, 74, 12


def smooth(v):
    v = np.clip(v, 0, 1)
    return v * v * (3 - 2 * v)


def tuft(rgb, x, y, size):
    """The matte of the blades in front of a landing, over the whole painting."""
    h, w = rgb.shape[:2]
    side, above, below = SIDE * size, max(5, ABOVE * size), max(2, BELOW * size)
    rows, cols = np.mgrid[0:h, 0:w].astype(np.float32)
    light = cv2.cvtColor(rgb, cv2.COLOR_RGB2Lab)[..., 0].astype(np.float32)
    near = cv2.GaussianBlur(light, (0, 0), 2 + 7 * size)
    spread = np.sqrt(cv2.GaussianBlur((light - near) ** 2, (0, 0), 4 + 14 * size)) + 1e-3
    blade = np.clip((light - near) / spread, -1.5, 1.5) / 1.5  # lit blades stand out of the dark between them
    foot = np.clip((rows - (y - above)) / (above * 0.8), 0, 1)
    matte = smooth((foot + blade * 0.55 * (1 - np.abs(2 * foot - 1)) - 0.3) / 0.4)
    matte *= smooth((side - np.abs(cols - x)) / (side * 0.35)) * (rows <= y + below)
    return matte


def paws():
    """The empty rows between each bounding cel's lowest paw and the foot line of its cell."""
    cels = json.loads(CELS.read_text())["bound"]
    atlas = np.asarray(Image.open(ROOT / "public/assets/sprites" / f"{cels['sprite']}.webp").convert("RGBA"))[..., 3]
    w, h = cels["cellW"], cels["cellH"]
    rows = []
    for i in range(cels["frames"]):
        cell = atlas[i // cels["columns"] * h:][:h, i % cels["columns"] * w:][:, :w]
        rows.append(cels["footY"] - 1 - int(np.nonzero((cell > 127).sum(1) >= 4)[0].max()))
    return rows


def main():
    run = json.loads(RUN.read_text())
    rgb = np.asarray(Image.open(PLATE).convert("RGB"))
    first = run["landings"][0]["y"] - run["horizon"]
    matte = np.zeros(rgb.shape[:2], np.float32)
    for landing in run["landings"][1:]:
        size = (landing["y"] - run["horizon"]) / first
        matte = np.maximum(matte, tuft(rgb, landing["x"], landing["y"], size))
    # The cable lies on the grass: it is leapt over, never in front.
    r, g, b = (rgb[..., i].astype(np.int32) for i in range(3))
    cable = ((r - b > 95) & (r - g > 45)).astype(np.uint8)
    cable = cv2.morphologyEx(cable, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    matte *= 1 - np.clip(cv2.GaussianBlur(cv2.dilate(cable, np.ones((9, 9), np.uint8)).astype(np.float32), (0, 0), 2), 0, 1)
    alpha = np.round(matte * 255).astype(np.uint8)
    ys, xs = np.nonzero(alpha > 3)
    left, top, right, bottom = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    cut = np.dstack([rgb, alpha])[top:bottom, left:right].copy()
    cut[cut[..., 3] <= 3] = 0
    image = Image.fromarray(cut, "RGBA")
    out = ROOT / "public/assets/sprites" / f"{KEY}.webp"
    image.save(out, quality=88, method=6)
    manifest = json.loads(MANIFEST.read_text())
    manifest[KEY] = {"file": f"sprites/{KEY}.webp", "w": image.width, "h": image.height}
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    text = RUN.read_text()
    tail = text.index('"grass"')
    RUN.write_text(text[:tail] + f'"grass": {{ "sprite": "{KEY}", "left": {left}, "top": {top}, "above": {ABOVE} }},\n  "paws": {paws()}\n}}\n')
    print(f"✓ {KEY}.webp {image.width}x{image.height} at {left},{top}, {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
