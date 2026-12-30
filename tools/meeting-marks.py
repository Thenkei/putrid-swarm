"""What the dealer has about her at a meeting (src/scenes/meeting-gestures.ts): three washers on the lid of her biscuit tin,
the tag she takes out of her bag, and the plaster on her cheek once it came to blows.

They were outlines filled with one colour, laid on a painted portrait. They are painted already:

- a washer is the collar of the wing nut in art/raw/search/held-nut.png, its brass turned to worn steel;
- the tag is the card of the price tags in art/raw/search-views/counter.png, on a bit of string;
- the plaster is that same card, pinker and softer.

Each is drawn flat and upright. The scene lays it on the lid, in the bag and on the cheek.

python tools/meeting-marks.py [--sheet <dir>]
"""
import sys

import cv2
import numpy as np

from retouch import ASSETS, RAW, area, curve, ink, keyed, over, read, save, sewn, shifted

DARK = (20, 28, 40)


def steel(picture):
    """Brass as light as it was, in the grey of a washer. Its deepest scratches keep some rust."""
    light = picture @ np.float32((.114, .587, .299))
    grey = np.dstack([np.interp(light, [0, 70, 150, 225, 255], c) for c in ([18, 58, 112, 178, 214], [21, 67, 130, 204, 236], [26, 80, 150, 224, 250])])
    rust = np.clip((96 - light) / 60, 0, 1) * np.clip((light - 26) / 30, 0, 1)
    return over(grey, picture * (.86, .92, 1.1), .55 * rust[..., None])


def oval(cx, cy, rx, ry, n=90):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return np.stack([cx + rx * np.cos(t), cy + ry * np.sin(t)], 1)


def washer():
    """Seen from above. The scene squashes it by half on the lid: what must stay a pixel wide there is twice as high here."""
    paint, _ = keyed(read(RAW / "search/held-nut.png"))
    w, h, cx, cy = 240, 268, 120, 124
    # The collar's own face, brought to a true circle.
    face = cv2.warpAffine(paint, np.float32([[92 / 64.5, 0, cx - 172.6 * 92 / 64.5], [0, 92 / 60, cy - 113 * 92 / 60]]), (w, h), flags=cv2.INTER_CUBIC)
    # In the yellow light of the painting.
    face = steel(face) * (.88, .97, 1.03)
    shape = (h, w)
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    # Its flat side catches the lamp on the left and at the back, as the lid's rim does.
    lamp = np.clip(-((xx - cx) * .6 + (yy - cy)) / 104, 0, 1)[..., None] ** 1.5
    face = over(face * 1.08, (182, 226, 250), .8 * lamp)
    whole = np.maximum(area(shape, oval(cx, cy, 101, 108), 1), area(shape, oval(cx, cy + 26, 101, 108), 1))
    hole = area(shape, oval(cx, cy + 13, 35, 27), 1)
    picture = np.zeros((h, w, 3), np.float32) + DARK
    # Its thickness, below it and at the back of the hole.
    picture = over(picture, (58, 76, 92), area(shape, oval(cx, cy + 24, 90, 90), 1))
    picture = over(picture, DARK, area(shape, oval(cx, cy + 8, 92, 94), 1))
    picture = over(picture, face, area(shape, oval(cx, cy, 90, 89), 1))
    picture = over(picture, DARK, area(shape, oval(cx, cy + 5, 45, 45), 1))
    return picture, whole * (1 - hole)


def card(height, width, tone, grain, seed):
    tags = read(RAW / "search-views/counter.png")
    sheet = sewn(tags, [(636, 806, 718, 838)], height, width, block=24, lap=10, seed=seed, tries=400)
    return (1 - grain + grain * sheet / cv2.GaussianBlur(sheet, (0, 0), 18)) * np.float32(tone)


def tag():
    h, w = 208, 150
    shape = (h, w)
    outline = [(14, 66), (15, 48), (40, 22), (62, 21), (128, 20), (132, 23), (133, 96), (131.6, 196), (128, 199), (70, 200.4), (17, 199), (13.6, 195)]
    body = area(shape, outline, 1)
    picture = card(h, w, (142, 204, 242), .55, 4)
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    # Worn darker along its edges and where it was held.
    inner = cv2.GaussianBlur(body, (0, 0), 9)[..., None]
    picture = picture * (.68 + .34 * np.clip(inner * 1.5 - .5, 0, 1)) * (1 - .1 * np.clip((yy - 90) / 110, 0, 1)[..., None])
    hole, ring = area(shape, oval(41, 48, 7.4, 7.4), 1), area(shape, oval(41, 48, 13.6, 13.4), 1.2)
    picture = over(picture, picture * (.62, .72, .84), ring)
    picture = ink(picture, oval(41, 48, 13.6, 13.4)[[*range(90), 0]], 2, DARK, .7, .8)
    picture = over(picture, DARK, hole)
    # A name, three lines and what it comes to, in a quick hand that says nothing more.
    for points, width in (([(38, 88), (44, 78), (48, 90), (55, 80), (59, 91), (66, 82), (71, 90), (79, 84), (86, 90), (98, 86)], 3.4),
                          ([(38, 112), (56, 109), (74, 112), (92, 108), (112, 111)], 3), ([(38, 131), (52, 128), (66, 131), (84, 128)], 3),
                          ([(38, 150), (58, 153), (78, 149), (104, 151)], 3), ([(66, 172), (72, 164), (77, 175), (84, 165), (90, 174), (98, 168), (108, 170)], 3.8), ([(38, 187), (74, 184), (112, 186)], 2.4)):
        picture = ink(picture, curve(points), width, (54, 44, 48), .86, .8)
    line = ink(np.zeros((h, w, 3), np.float32), [*outline, outline[0]], 6.6, (1, 1, 1), 1, .8)[..., :1]
    picture, edge = over(picture, DARK, line), np.maximum(body, line)
    # The string it hangs from.
    string = curve([(41, 47), (34, 30), (38, 14), (52, 8), (60, 14), (50, 26), (43, 44)])
    cover = np.maximum(edge, ink(np.zeros((h, w, 3), np.float32), string, 8, (1, 1, 1), 1, 1)[..., :1])
    picture = ink(ink(picture, string, 8, DARK, 1, 1), string, 3.6, (120, 168, 204), 1, .9)
    return picture, cover


def plaster():
    h, w = 76, 192
    shape = (h, w)
    outline = [(16, 38), (18, 22), (30, 13), (96, 11.4), (164, 13), (174, 21), (177, 38), (173, 55), (163, 63), (98, 64.6), (30, 63), (19, 54)]
    body = area(shape, outline, 1)
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    # Pinker than the skin under it, lit from the brow, and thinner towards its ends.
    picture = card(h, w, (138, 184, 238), .4, 9) * (1.08 - .3 * (yy / h))[..., None]
    pad = area(shape, [(66, 12), (126, 12), (126, 64), (66, 64)], 2)
    picture = over(picture, picture * (1.1, 1.08, 1.05), pad)
    for x in (66, 126):
        picture = ink(picture, curve([(x, 12), (x + 2, 38), (x - 1, 64)]), 2.6, (74, 100, 146), .8, .9)
    for x in (32, 42, 52, 140, 150, 160):
        for y in (27, 38, 49):
            picture = over(picture, (84, 112, 158), .7 * area(shape, oval(x + (y % 3), y, 1.9, 1.9, 20), .8))
    edge = area(shape, [(98 + (x - 98) * 1.045, 38 + (y - 38) * 1.13) for x, y in outline], 1.2)
    return over(np.zeros((h, w, 3), np.float32) + (30, 44, 70), picture, body), edge


for name, (picture, cover), wide in (("tin-washer", washer(), 72), ("dealer-tag", tag(), 112), ("dealer-plaster", plaster(), 96)):
    size = wide, round(wide * picture.shape[0] / picture.shape[1])
    alpha = cv2.resize(cover, size, interpolation=cv2.INTER_AREA)[..., None]
    picture = cv2.resize(picture * cover, size, interpolation=cv2.INTER_AREA) / np.maximum(alpha, .04)
    if "--sheet" in sys.argv:
        cv2.imwrite(f"{sys.argv[sys.argv.index('--sheet') + 1]}/{name}.png", np.dstack([picture.clip(0, 255), alpha * 255]).astype(np.uint8))
    else:
        save(ASSETS / f"{name}.webp", picture, 86, alpha)
