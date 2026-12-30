"""The steering lock of Gérard's moped, seen close while a key is tried (src/scenes/garage-lock.ts, .garage-ignition).

The barrel stands out of the frame towards the left, where the key comes from. Its side is the painted steel of
art/raw/search/pin-driver.png, its face the machined ring of held-nut.png, the core that turns in it the brass of
ring-part.png: the set the keys' own brass is from (tools/garage-key-brass.py). The frame is the red enamel of
art/raw/wagon_materials.png in the moped's orange, its screw that of pin-lock-steel.png.

Writes src/assets/garage-lock-frame.webp, garage-lock-barrel.webp, which the shadow of the key passes under, and
garage-lock-core.webp, seen from the front: the page lays it in the ring and turns it with the key.

python tools/garage-lock.py
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, area, ink, over, read, resized, save, shifted

# Composed twice as large as it ships. The slot is at (X, Y); what is round on the frame is seen half as wide as high.
W, H = 1200, 600
X, Y, SEEN = 784, 300, .5
FACE, CORE, FOOT = 124, 68, 158
LONG, THICK = 112, 18
CORNER = 1064
DARK = (10, 16, 26)
rows, cols = np.mgrid[0:H, 0:W].astype(np.float32)


def arc(x, radius, start=0, end=360):
    """A round thing on the lock's axis, or a part of its outline: degrees from the right, downwards."""
    t = np.radians(np.linspace(start, end, 160))
    return np.stack([x + SEEN * radius * np.cos(t), Y + radius * np.sin(t)], -1)


def drum(x, radius, long):
    """The outline of a round thing and of its side, `long` pixels to the right."""
    return np.vstack([arc(x, radius, 90, 270), arc(x + long, radius, -90, 90)])


def taken(picture, x, y):
    return cv2.remap(picture, x.astype(np.float32), y.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


def along(picture, x, radius, box, scale):
    """The side of a drum: what a painted cylinder shows between the top and the bottom of a `box`, bent round it."""
    left, top, bottom = box
    across = ((rows - Y) / radius).clip(-1, 1)
    behind = cols - x - SEEN * radius * np.sqrt(1 - across ** 2)
    return taken(picture, left + behind * scale, (top + bottom) / 2 + across * (bottom - top) / 2)


def steel(paint):
    """The nut is brass, the lock is not."""
    grey = paint @ np.float32([.2, .5, .3])
    return grey[..., None] * np.float32([.8, .93, 1.0]) * 1.1


# --- the frame: the side the lock is on, turned to the key, and past its corner the one turned to us, less lit ---
panel = read(RAW / "wagon_materials.png")[344:678, 3:765]
side, front = resized(panel, CORNER, H), resized(panel[:, :150], round(150 * H / 334 * .9), H)
frame = np.zeros((H, W, 3), np.float32)
frame[:, :CORNER], frame[:, CORNER:] = side, front[:, :W - CORNER]
blue, green, red = np.moveaxis(frame, -1, 0)
enamel = np.clip((red - 1.75 * green - 20) / 50, 0, 1)[..., None]
frame = over(frame, frame * np.float32([.62, 1.03, 1.1]), enamel)
light = 1.16 - .34 * cols / W - .3 * rows / H
light = np.where(cols < CORNER, light + .16 * np.exp(-((cols - CORNER) / 13) ** 2), light * .74)
frame *= light[..., None]
frame = ink(frame, [(CORNER + 3, -4), (CORNER + 3, H + 4)], 3, DARK, .55, 1.2)

screw = read(RAW / "search/pin-lock-steel.png")
u, v = (cols - 1136) / 2.1, (rows - 92) / 2.1
head = np.clip((15.4 - np.hypot(u, v)) * 2.1, 0, 1)[..., None]
frame *= 1 - .5 * shifted(head, 5, 8, 4)
frame = over(frame, taken(screw, 40.8 + u, 46.8 + v) * .86, head)

# --- the shadow of the lock, away from the lamp ---
foot = area((H, W), drum(X + LONG, FOOT, THICK), .6)
thrown = np.max([shifted(foot, 84 * k, 60 * k, 5 + 7 * k) for k in np.linspace(.1, 1, 7)], axis=0)
frame *= 1 - .62 * thrown * (cols < CORNER)[..., None]

# --- the barrel: its foot, its side, its face ---
driver = np.rot90(read(RAW / "search/pin-driver.png"), -1).copy()
lock = np.zeros((H, W, 3), np.float32)
lock = over(lock, along(driver, X + LONG, FOOT, (170, 8, 304), 1.) * .5, foot)
plate = area((H, W), arc(X + LONG, FOOT), .6)
flat = taken(driver, 180 + (cols - X - LONG) * .9 + 80, 165 + (rows - Y) * .55)
lock = over(lock, flat * (.8 - .2 * (rows - Y) / FOOT)[..., None], plate)
lock = ink(lock, arc(X + LONG, FOOT - 7, 95, 300), 4, (196, 220, 236), .8, .8)
lock = ink(lock, arc(X + LONG, FOOT - 7, -60, 95), 3, DARK, .5, .8)
lock = ink(lock, arc(X + LONG, FOOT), 4.5, DARK, 1, .6)
lock = ink(lock, np.vstack([drum(X + LONG, FOOT, THICK), arc(X + LONG, FOOT, 90, 91)]), 6.5, DARK, 1, .6)
near = area((H, W), drum(X, FACE, LONG), .6)
lock *= 1 - .6 * shifted(near, 16, 14, 7) * plate
lock = over(lock, along(driver, X, FACE, (42, 14, 298), 1.02) * .94, near)
# Just behind the edge of its face, turned away from the lamp.
lock *= 1 - .45 * shifted(area((H, W), arc(X + 7, FACE - 3), .6), 0, 0, 4) * near
face = area((H, W), arc(X, FACE), .6)
nut = read(RAW / "search/held-nut.png")
u, v = (cols - X) / (SEEN * 117), (rows - Y) / 117
ring = steel(taken(nut, 174.3 + u * 60.5, 115 + v * 54))
lock = over(lock, ring, face)
lock = ink(lock, arc(X, FACE), 4, DARK, 1, .6)
lock = over(lock, (6, 9, 14), area((H, W), arc(X, CORE + 7), .8))
lock = ink(lock, np.vstack([drum(X, FACE, LONG), arc(X, FACE, 90, 91)]), 6.5, DARK, 1, .6)
solid = np.maximum(area((H, W), drum(X + LONG, FOOT + 3, THICK), .6), area((H, W), drum(X, FACE + 3, LONG), .6))

# --- the core, from the front, upright: brass darker than the keys', and the slot worn bright at its edges ---
S = 2 * CORE + 16
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) - S / 2 + .5
core = cv2.remap(read(RAW / "search/ring-part.png"), 246 + xx * .5, 176 + yy * .62, cv2.INTER_CUBIC) * .74


def disc(radius):
    t = np.radians(np.linspace(0, 360, 160))
    return np.stack([S / 2 + radius * np.cos(t), S / 2 + radius * np.sin(t)], -1)


def slot(wide, high):
    c = S / 2
    return [(c - wide, c - high), (c + wide, c - high), (c + wide, c + high), (c - wide, c + high)]


core = ink(core, disc(CORE - 5), 3, (150, 196, 226), .55, .8)
core = over(core, (150, 204, 236), area((S, S), slot(18, 49), 1.2) * .8)
core = over(core, DARK, area((S, S), slot(15, 46), .7))
core = over(core, (4, 6, 9), area((S, S), slot(11, 43), 1.4))
core = ink(core, disc(CORE), 4, DARK, 1, .6)
round_core = area((S, S), disc(CORE + 1), .7)

if __name__ == "__main__":
    save(ASSETS / "garage-lock-frame.webp", resized(frame, W // 2, H // 2), 84)
    left, right, top, bottom = 712, 1000, 132, 468
    cut = resized(np.dstack([lock * solid, solid])[top:bottom, left:right], (right - left) // 2, (bottom - top) // 2)
    save(ASSETS / "garage-lock-barrel.webp", cut[..., :3] / np.maximum(cut[..., 3:], 1e-3), 88, cut[..., 3:])
    small = resized(np.dstack([core * round_core, round_core]), S // 2, S // 2)
    save(ASSETS / "garage-lock-core.webp", small[..., :3] / np.maximum(small[..., 3:], 1e-3), 90, small[..., 3:])
