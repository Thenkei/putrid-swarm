"""What a painting is taken apart with, so that it can move: pieces cut out of it and packed in one sheet, what was
behind them grown again, a piece turned or bent before it is drawn, and the places the game reads.

A painting of the game is never changed. What moves is cut out of a copy of it, what it uncovers is a patch laid over
the painting, and the pieces lie over the patch: drawn where they were, they are the painting. What was behind a piece
is only ever seen as far as that piece moves, so it is grown from what is round it, never invented.

Imported by tools/news-desk.py and by the scripts that cut the living scenes. Pictures are float32 BGR arrays and masks
float32 with one channel, as in tools/retouch.py.
"""
import json
from pathlib import Path

import cv2
import numpy as np

from retouch import ROOT, area, over, save, sewn

SPRITES = ROOT / "public/assets/sprites"
MANIFEST = ROOT / "public/assets/manifest.json"


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def grey(picture):
    return picture.mean(2, keepdims=True)


# ---------------------------------------------------------------- pieces

class Sheet:
    """Pieces packed on shelves, each with where it was in the painting. A piece drawn here may be `fine` times as sharp as the painting."""

    def __init__(self, width):
        self.width, self.pieces, self.fine = width, [], {}

    def add(self, name, paint, cover, left, top, fine=1):
        solid = np.argwhere(cover[..., 0] > 1 / 255)
        (t, l), (b, r) = solid.min(0), solid.max(0) + 1
        if fine > 1:
            self.fine[name] = fine
            l, t = l // fine * fine, t // fine * fine
        self.pieces.append((name, paint[t:b, l:r], cover[t:b, l:r], left + int(l) // fine, top + int(t) // fine))

    def packed(self):
        x = y = tall = 0
        places = {}
        for piece in sorted(self.pieces, key=lambda p: -p[1].shape[0]):
            h, w = piece[1].shape[:2]
            if x + w + 2 > self.width:
                x, y, tall = 0, y + tall + 2, 0
            places[piece[0]] = (x, y)
            x, tall = x + w + 2, max(tall, h)
        sheet, alpha = np.zeros((y + tall, self.width, 3), np.float32), np.zeros((y + tall, self.width, 1), np.float32)
        layout = {}
        for name, paint, cover, left, top in self.pieces:
            x, y = places[name]
            h, w = paint.shape[:2]
            sheet[y:y + h, x:x + w], alpha[y:y + h, x:x + w] = paint, cover
            layout[name] = [x, y, w, h, left, top] + ([self.fine[name]] if name in self.fine else [])
        return sheet, alpha, layout


def put(canvas, piece, dx=0, dy=0):
    _, paint, cover, left, top = piece
    h, w = paint.shape[:2]
    y, x = top + dy, left + dx
    canvas[y:y + h, x:x + w] = over(canvas[y:y + h, x:x + w], paint, cover)


def bled(paint, cover, reach=6):
    """The paint of a piece carried on past its edge, so that its soft rim never shows the colour of what was behind it."""
    sure = (cover[..., 0] > .97).astype(np.float32)
    far = cv2.GaussianBlur(sure, (0, 0), reach) + 1e-5
    near = cv2.GaussianBlur(sure, (0, 0), reach / 4) + 1e-5
    run = lambda share, sigma: cv2.GaussianBlur(paint * sure[..., None], (0, 0), sigma) / share[..., None]
    closest = np.clip(near / .03, 0, 1)[..., None]
    beyond = run(near, reach / 4) * closest + run(far, reach) * (1 - closest)
    return over(beyond, paint, sure[..., None]).clip(0, 255).astype(np.float32)


# ---------------------------------------------------------------- a piece that moves before it is drawn

def warped(paint, cover, x, y):
    """A piece seen through a map: what each pixel shows is the paint at (`x`, `y`). Its edge keeps its own colour."""
    x, y = np.asarray(x, np.float32), np.asarray(y, np.float32)
    take = lambda picture: cv2.remap(picture, x, y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    held = take(cover if cover.ndim == 2 else cover[..., 0]).clip(0, 1)[..., None]
    shown = take(paint * cover) / np.maximum(held, 1e-3)
    return np.where(held > 1e-3, shown, 0).clip(0, 255).astype(np.float32), held.astype(np.float32)


def turned(paint, cover, pivot, degrees, scale=1., shift=(0, 0), stretch=1.):
    """A piece turned about a point, clockwise on the screen, in a picture of the same size. `stretch` is along its height."""
    h, w = cover.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    a = np.radians(degrees)
    dx, dy = xx - pivot[0] - shift[0], yy - pivot[1] - shift[1]
    return warped(paint, cover, pivot[0] + (np.cos(a) * dx + np.sin(a) * dy) / scale, pivot[1] + (-np.sin(a) * dx + np.cos(a) * dy) / (scale * stretch))


def rooted(shape, outline, root, fade, soft=1.6):
    """The mask of something that grows: whole at its tip, gone `fade` pixels short of its `root` (a height), so that no seam shows where it stays put."""
    rows = np.arange(shape[0], dtype=np.float32)[:, None, None]
    return (area(shape, outline, soft) * smooth((root - rows) / fade)).astype(np.float32)


# ---------------------------------------------------------------- what was behind

def run_in(picture, hole, box, known, soft=3, reaches=(3, 6, 12, 24, 48, 96)):
    """The tone round a `hole` run into it from all sides, coarse to fine, inside a `box` (left, top, right, bottom).

    `known` says where the painting may be asked. What comes back is the tone of the whole box, without its grain.
    """
    x0, y0, x1, y1 = box
    tone = cv2.GaussianBlur(picture, (0, 0), soft)
    gap = hole[y0:y1, x0:x1, 0] > .05
    known = known[y0:y1, x0:x1] & ~(cv2.dilate(gap.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
    sheet, weight = tone[y0:y1, x0:x1] * known[..., None], known.astype(np.float32)
    # Coarse to fine: each pass only fills what the finer ones could not reach.
    filled, done = np.zeros_like(sheet), np.zeros_like(weight)
    for reach in reaches:
        share = cv2.GaussianBlur(weight, (0, 0), reach)
        here = np.clip(share / .08, 0, 1) * (1 - done)
        filled += cv2.GaussianBlur(sheet, (0, 0), reach) / (share[..., None] + 1e-6) * here[..., None]
        done += here
    filled /= done[..., None] + 1e-6
    for _ in range(60):
        filled = np.where(known[..., None], tone[y0:y1, x0:x1], cv2.GaussianBlur(filled, (0, 0), 3))
    return tone, filled


def regrown(picture, hole, spots, box=None, known=None, tone=8, strength=1., block=26, seed=1, margin=90):
    """The painting with a `hole` grown over: the light runs in from what is round it, and the drawing (grass, gravel,
    bark, leaves) is sewn from the `spots` of the same painting (left, top, right, bottom), their own light taken off.

    `tone` is how large, in pixels, what counts as light is: small for a plain wall, large for deep grass.
    """
    h, w = picture.shape[:2]
    if box is None:
        ys, xs = np.nonzero(hole[..., 0] > .02)
        box = max(0, xs.min() - margin), max(0, ys.min() - margin), min(w, xs.max() + margin), min(h, ys.max() + margin)
    x0, y0, x1, y1 = (int(v) for v in box)
    _, light = run_in(picture, hole, (x0, y0, x1, y1), np.ones((h, w), bool) if known is None else known, soft=tone)
    drawing = picture - cv2.GaussianBlur(picture, (0, 0), tone)
    # Sewn on a level floor: `sewn` compares blocks, and the painting's own light would decide for it.
    grown = sewn(drawing + 128, spots, y1 - y0, x1 - x0, block=block, lap=max(5, block // 3), seed=seed) - 128
    soft = np.maximum(cv2.GaussianBlur(hole, (0, 0), 1.2)[..., None], hole)[y0:y1, x0:x1].clip(0, 1)
    out = picture.copy()
    out[y0:y1, x0:x1] = over(picture[y0:y1, x0:x1], light + grown * strength, soft)
    return out.clip(0, 255).astype(np.float32)


# ---------------------------------------------------------------- what the game reads

def published(name, sheet, layout, part=None, quality=88, folder=SPRITES, more=None):
    """Packs a sheet into `name`.webp and writes where its pieces are under `part` of the `layout` file. In the folder
    of the sprites it is also entered in the manifest, which every player downloads; what a page imports by itself
    belongs in src/assets instead."""
    pixels, alpha, places = sheet.packed()
    save(folder / f"{name}.webp", pixels, quality, alpha)
    known = json.loads(layout.read_text("utf8")) if layout.exists() else {}
    known.update({part: places} if part else places)
    known.update(more or {})
    layout.write_text(compact(known) + "\n", "utf8")
    if folder == SPRITES:
        text = MANIFEST.read_text("utf8")
        manifest = json.loads(text)
        manifest[name] = {"file": f"sprites/{name}.webp", "w": pixels.shape[1], "h": pixels.shape[0]}
        MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + text[len(text.rstrip()):], "utf8")
    return pixels, alpha, places


def compact(value, depth=0):
    """JSON with one piece to a line, as a person reads it."""
    if isinstance(value, dict) and value and (depth == 0 or any(isinstance(v, dict) for v in value.values()) or any(isinstance(v, list) for v in value.values())):
        pad = " " * (depth + 1)
        return "{\n" + ",\n".join(f"{pad}{json.dumps(k, ensure_ascii=False)}: {compact(v, depth + 1)}" for k, v in value.items()) + "\n" + " " * depth + "}"
    return json.dumps(value, ensure_ascii=False)


def look(folder, name, picture, scale=1):
    """A picture to check by eye."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    if scale != 1:
        picture = cv2.resize(picture, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)
    cv2.imwrite(str(folder / f"{name}.png"), picture.clip(0, 255).astype(np.uint8))
