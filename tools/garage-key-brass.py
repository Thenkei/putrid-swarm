"""The brass the garage's keys are cut from: src/scenes/garage-key-art.ts cuts it along each key's own outline.

It is that of a painted lock pin, art/raw/search/pin-key.png, laid on its side so that its light falls from above: once
as wide as the bow, once as thin as the blade, whose strokes are finer.

The ring they are threaded on is the steel rod of the painted shackle, art/raw/search/ring-shackle.png, bent round; it
hangs from a screw of the nickel lock, art/raw/search/ring-lock-nickel.png.

python tools/garage-key-brass.py
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, area, curve, ink, over, read, save

# The drawing of a key is 180 x 65 units; three pixels a unit.
WIDE, HIGH, FINE = 180, 65, 3
# The pin between its two ends, inside its ink, turned a quarter: its lit side is on top.
pin = np.rot90(read(RAW / "search/pin-key.png")[42:398, 16:120], -1).copy()


def cut(part, box):
    """A length of the pin laid over a box of the drawing (left, top, right, bottom, in units)."""
    l, t, r, b = (round(v * FINE) for v in box)
    out = np.zeros((HIGH * FINE, WIDE * FINE, 3), np.float32)
    out[t:b, l:r] = cv2.resize(pin[:, part[0]:part[1]], (r - l, b - t), interpolation=cv2.INTER_CUBIC if b - t > len(pin) else cv2.INTER_AREA)
    return out


bow, blade = cut((112, 228), (4, 5, 64, 58)), cut((0, 356), (48, 20, 170, 47))
x = (np.arange(WIDE * FINE, dtype=np.float32) + .5)[None, :, None] / FINE
brass = over(bow, blade, np.clip((x - 53) / 8, 0, 1))
# Clear enough to stand out from the rubbing it is laid on.
save(ASSETS / "garage-key-brass.webp", 255 * (brass.clip(0, 255) / 255) ** .84 * np.float32((1.0, 1.04, 1.06)), 86)

# The ring's own box is a little wider than high: it is seen from slightly above.
W, H, WIRE = 204, 180, 17
rod = read(RAW / "search/ring-shackle.png")
yy, xx = np.mgrid[:H, :W].astype(np.float32)
rx, ry = (W - WIRE) / 2 - 1, (H - WIRE) / 2 - 1
across, down = (xx + .5 - W / 2) / rx, (yy + .5 - H / 2) / ry
turn = np.arctan2(across, -down)
off = (np.hypot(across, down) - 1) * np.hypot(rx * np.sin(turn), ry * np.cos(turn)) / (WIRE / 2)
along = 325 + turn / np.pi * 225


def bent(side):
    """The rod with the edge its light falls on turned outwards (1) or inwards (-1)."""
    return cv2.remap(rod, along, 26.5 - side * off * 19.3, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


# The light comes from above all the way round.
ring = over(bent(-1), bent(1), np.clip(.5 + 1.2 * np.cos(turn), 0, 1)[..., None])
# Two turns of one wire: the line between them, and the end of the outer one.
split = [(W / 2 + (rx + 1.4) * np.sin(a), H / 2 - (ry + 1.4) * np.cos(a)) for a in np.linspace(.8, 5.6, 60)]
ring = ink(ring, curve(split), 1.7, (22, 24, 30), .8, .8)
ring = ink(ring, [(W / 2 + (rx + k) * np.sin(.8), H / 2 - (ry + k) * np.cos(.8)) for k in (1, WIRE / 2 - 1)], 1.8, (22, 24, 30), .9, .7)
save(ASSETS / "garage-key-ring.webp", ring, 84, np.clip((1 - np.abs(off)) * WIRE / 2 + .5, 0, 1)[..., None])

screw = cv2.resize(read(RAW / "search/ring-lock-nickel.png")[217:249, 34:66], (48, 48), interpolation=cv2.INTER_CUBIC)
save(ASSETS / "garage-key-nail.webp", screw, 84, area((48, 48), [(23.6 + 21.4 * np.cos(a), 23 + 21.4 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 48)], .8))
