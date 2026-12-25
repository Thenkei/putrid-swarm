"""Shapes cut out of the paintings' own surfaces: worn paint, wood and steel, shaded, hatched and inked.

Used by tools/search-props.py for the things no painting shows. Everything is measured in view units, the ones
the boards draw in (480 across); a picture holds `DENSITY` pixels per unit.
"""

from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DENSITY = 2.5
FINE = 2  # drawn at twice the size, then brought down
INK = (30, 21, 12)

# Where each surface is taken from: a painting, and a stretch of it with nothing standing on it.
SWATCHES = {
    "red": ("src/assets/garage-key-cart.webp", (690, 545, 120, 115)),
    "green": ("art/raw/garage_drawer_closed.png", (508, 578, 100, 84)),
    "wood": ("art/raw/mechanic_plate_springs.png", (300, 640, 1000, 340)),
    "jute": ("art/raw/plate_loc_post.png", (748, 350, 58, 70)),
}


@lru_cache
def swatch(name):
    path, (x, y, w, h) = SWATCHES[name]
    return np.asarray(Image.open(ROOT / path).convert("RGB").crop((x, y, x + w, y + h)).resize((w * FINE, h * FINE), Image.LANCZOS)).astype(np.float32)


def surface(name, height, width, tint=None, seed=0):
    """That surface, large enough, turned back on itself where it ends."""
    tile = swatch(name)
    if tint is not None:
        # The same wear on another paint: the rust keeps its own colour.
        grey = tile.mean(2, keepdims=True)
        rust = np.clip((tile[..., :1] - tile[..., 2:] * 1.9 - 24) / 40, 0, 1) if name != "red" else 0
        tile = (grey / grey.mean() * np.array(tint, np.float32)) * (1 - rust) + tile * rust
    rng = np.random.default_rng(seed)
    h, w = tile.shape[:2]
    ys = np.abs((np.arange(height) + rng.integers(0, 2 * h)) % (2 * h) - h + .5).astype(int).clip(0, h - 1)
    xs = np.abs((np.arange(width) + rng.integers(0, 2 * w)) % (2 * w) - w + .5).astype(int).clip(0, w - 1)
    return tile[ys][:, xs]


class Easel:
    """A picture of `box` (x, y, width, height in view units), drawn in the coordinates of the whole view."""

    def __init__(self, box, seed=1):
        self.x, self.y, width, height = box
        self.k = DENSITY * FINE
        self.size = (round(width * DENSITY), round(height * DENSITY))
        self.h, self.w = self.size[1] * FINE, self.size[0] * FINE
        self.rgb = np.zeros((self.h, self.w, 3), np.float32)
        self.alpha = np.zeros((self.h, self.w), np.float32)
        self.rng = np.random.default_rng(seed)

    def pts(self, points):
        return ((np.array(points, np.float64) - (self.x, self.y)) * self.k * 16).round().astype(np.int32)

    def stroke(self, flat, a, b, width):
        cv2.line(flat, *(tuple(int(v) for v in self.pts(p)) for p in (a, b)), 255, max(1, round(width * self.k)), cv2.LINE_AA, 4)

    def mask(self, points):
        flat = np.zeros((self.h, self.w), np.uint8)
        cv2.fillPoly(flat, [self.pts(points)], 255, cv2.LINE_AA, 4)
        return flat.astype(np.float32) / 255

    @staticmethod
    def where(mask):
        """The part of the picture a mask touches: nothing outside it needs working out."""
        ys, xs = np.flatnonzero(mask.any(1)), np.flatnonzero(mask.any(0))
        return (slice(ys[0], ys[-1] + 1), slice(xs[0], xs[-1] + 1)) if len(ys) else (slice(0), slice(0))

    def lay(self, colour, mask):
        at = self.where(mask)
        m, colour = mask[at][..., None], np.asarray(colour, np.float32)
        self.rgb[at] = self.rgb[at] * (1 - m) + (colour[at] if colour.ndim == 3 else colour) * m
        self.alpha[at] = np.maximum(self.alpha[at], mask[at])

    def dim(self, mask, amount):
        """Shadow (or light, below 0) laid over what is there."""
        at = self.where(mask)
        shade = np.array((26, 14, 10) if amount > 0 else (255, 236, 196), np.float32)
        m = (mask[at] * abs(amount))[..., None]
        self.rgb[at] = self.rgb[at] * (1 - m) + shade * m

    def shape(self, points, paint, tint=None, light=1.0, ink=1.0, rim=True):
        """A flat piece: its surface, a lit upper edge, a darker foot, and its outline."""
        inside = self.mask(points)
        at = self.where(inside)
        colour = np.zeros_like(self.rgb)
        colour[at] = surface(paint, at[0].stop - at[0].start, at[1].stop - at[1].start, tint, int(self.rng.integers(1 << 30))) * light
        self.lay(colour, inside)
        if rim:
            up, down = np.roll(inside, round(1.1 * self.k), 0), np.roll(inside, -round(1.4 * self.k), 0)
            self.dim(np.clip(inside - up, 0, 1), -.34)
            self.dim(np.clip(inside - down, 0, 1), .34)
        if ink:
            self.ink([*points, points[0]], ink)
        return inside

    def round(self, points, axis="x", strength=.5, bright=.38):
        """Rolls a shape: dark at both sides, a light a third of the way across."""
        inside = self.mask(points)
        ys, xs = np.nonzero(inside > .5)
        at, lo, hi = (np.arange(self.w), xs.min(), xs.max()) if axis == "x" else (np.arange(self.h), ys.min(), ys.max())
        u = np.clip((at - lo) / max(1, hi - lo), 0, 1)
        dark = np.clip(np.abs(u - bright) * 1.5 - .25, 0, 1) * strength
        lit = np.exp(-((u - bright) / .09) ** 2) * .34 * strength / .5
        field = (lambda v: np.broadcast_to(v[None, :], inside.shape)) if axis == "x" else (lambda v: np.broadcast_to(v[:, None], inside.shape))
        self.dim(inside * field(dark), 1)
        self.dim(inside * field(lit), -1)

    def ink(self, points, width=1.0, colour=INK, wobble=.16):
        """A pen line: not quite straight, not quite even."""
        path = []
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            steps = max(2, int(np.hypot(x1 - x0, y1 - y0) / 7) + 1)
            for t in np.linspace(0, 1, steps, endpoint=False):
                path.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t))
        path.append(points[-1])
        path = np.array(path) + self.rng.normal(0, wobble, (len(path), 2))
        flat = np.zeros((self.h, self.w), np.uint8)
        for a, b in zip(path, path[1:]):
            self.stroke(flat, a, b, width * self.rng.uniform(.82, 1.16))
        self.lay(colour, flat.astype(np.float32) / 255)

    def hatch(self, points, angle=62, gap=2.3, length=9, weight=.42, density=.8):
        """Short pen strokes inside a shape, the way the paintings darken a side."""
        inside = self.mask(points)
        box = np.array(points)
        (x0, y0), (x1, y1) = box.min(0), box.max(0)
        d = np.array([np.cos(np.radians(angle)), -np.sin(np.radians(angle))])
        flat = np.zeros((self.h, self.w), np.uint8)
        for x in np.arange(x0 - (y1 - y0), x1 + (y1 - y0), gap):
            for y in np.arange(y0, y1 + length, length * .8):
                if self.rng.random() > density:
                    continue
                a = np.array([x, y]) + self.rng.normal(0, .5, 2)
                b = a + d * length * self.rng.uniform(.5, 1)
                self.stroke(flat, a, b, weight)
        self.dim(flat.astype(np.float32) / 255 * inside, .62)

    def disc(self, x, y, r, paint, tint=None, light=1.0, ink=1.0):
        ring = [(x + r * np.cos(a), y + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 28, endpoint=False)]
        self.shape(ring, paint, tint, light, 0)
        self.dim(self.mask([(px * .55 + (x - r * .3) * .45, py * .55 + (y - r * .35) * .45) for px, py in ring]), -.22)
        if ink:
            self.ink([*ring, ring[0]], ink, wobble=.05)

    def bolt(self, x, y, r=2.6, tint=(150, 132, 104)):
        self.disc(x, y, r, "red", tint, 1, .8)
        self.ink([(x - r * .5, y + r * .3), (x + r * .5, y - r * .3)], .6, wobble=.02)

    def done(self):
        rgba = np.dstack([self.rgb, self.alpha * 255]).clip(0, 255).astype(np.uint8)
        return np.asarray(Image.fromarray(rgba).resize(self.size, Image.LANCZOS))


def bar(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
