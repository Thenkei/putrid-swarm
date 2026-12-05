"""Draw the cel between each two pedal cels of the tape's postman, so his legs turn on eight cels instead of four.

    python tools/vhs-postman.py [--sheet DIR]

His four cels (epic_vhs_postman_0..3, a quarter of a pedal turn each) keep the bicycle, the satchel and the rider's
body in place: only the legs, the pedals and the cranks move. Between each two of them the cel half-way is drawn
along the optical flow of their silhouettes with the functions of tools/gait-inbetween.py, at twice the size so the
flow has pixels to follow, and kept only if it holds together (no limb lost, nothing torn); otherwise the tool says
so and writes nothing. Writes public/assets/sprites/epic_vhs_postman_<a><b>.webp (between cel a and cel b) and their
manifest entries; the game plays 0, 01, 1, 12, 2, 23, 3, 30 (VHS_CYCLIST_CELS in src/render/vhs-road-props.ts).
"""
import importlib.util
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("gait_inbetween", ROOT / "tools/gait-inbetween.py")
gait = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gait)

SPRITES = ROOT / "public/assets/sprites"
LISTING = ROOT / "public/assets/manifest.json"
SCALE = gait.SCALE


def load(i):
    cel = np.asarray(Image.open(SPRITES / f"epic_vhs_postman_{i}.webp").convert("RGBA")).astype(np.float32)
    big = cv2.resize(cel, (cel.shape[1] * SCALE, cel.shape[0] * SCALE), interpolation=cv2.INTER_CUBIC)
    big[..., 3] = np.clip(big[..., 3], 0, 255)
    big[..., :3] = np.clip(big[..., :3], 0, 255) * big[..., 3:] / 255
    return big


def main():
    args = sys.argv[1:]
    sheet_dir = Path(args[args.index("--sheet") + 1]) if "--sheet" in args else None
    cels = [load(i) for i in range(4)]
    height, width = cels[0].shape[0] // SCALE, cels[0].shape[1] // SCALE
    made, failed = {}, []
    for a in range(4):
        b = (a + 1) % 4
        ab, ba = gait.flow(cels[a], cels[b]), gait.flow(cels[b], cels[a])
        cel, whole, (kept, rip) = gait.inbetween(cels[a], cels[b], ab, ba, 0.5)
        if not whole:
            failed.append(f"{a}{b} (limbs ×{kept:.2f}, torn {rip:.3f})")
            continue
        small = cv2.resize(gait.unpremultiply(cel).astype(np.float32), (width, height), interpolation=cv2.INTER_AREA)
        made[f"{a}{b}"] = np.clip(small, 0, 255).astype(np.uint8)
    if failed:
        raise SystemExit("✗ an in-between fell apart: " + ", ".join(failed))
    listing = json.loads(LISTING.read_text())
    for name, cel in made.items():
        key = f"epic_vhs_postman_{name}"
        Image.fromarray(cel, "RGBA").save(SPRITES / f"{key}.webp", quality=90, method=5)
        listing[key] = {"file": f"sprites/{key}.webp", "w": width, "h": height}
        print(f"✓ {key}.webp {width}x{height}")
    LISTING.write_text(json.dumps(listing, indent=2, ensure_ascii=False))
    if sheet_dir:
        sheet_dir.mkdir(parents=True, exist_ok=True)
        order = [np.asarray(Image.open(SPRITES / f"epic_vhs_postman_{n}.webp").convert("RGBA")) for n in
                 ("0", "01", "1", "12", "2", "23", "3", "30")]
        gait.contact_sheet([order], sheet_dir / "vhs_postman.png")


if __name__ == "__main__":
    main()
