"""What the pictures made out of older paintings share: an outline as a mask, a sheet of texture sewn from a painting's
own, a line of its ink, and a strand (a cable, a wire, a rod) lifted off a painting and laid along another path.

Imported by tools/siren-box.py, tools/kitchen-rod.py, tools/dance-letterbox.py, tools/find-till.py,
tools/find-trolley.py, tools/police-rack-gaps.py, tools/shed-daisies.py, tools/yard-parcel.py, tools/tape-winder.py,
tools/garage-key-brass.py, tools/garage-lock.py, tools/band-desk.py, tools/band-album.py, tools/grocery-doorstep.py,
tools/till-boxes.py, tools/shed-chain.py, tools/desk-plank.py, tools/village-signs.py, tools/stash-ribbon.py,
tools/meeting-marks.py, tools/news-desk.py and the six tools/searched-*.py. Pictures are float32 BGR arrays, masks
float32 with one channel, points pixels of the picture they are on.
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/raw"
ASSETS = ROOT / "src/assets"
INK = (18, 22, 28)


def read(path):
    picture = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if picture is None:
        raise SystemExit(f"missing painting: {path}")
    return picture.astype(np.float32)


def keyed(painting):
    """What was painted on magenta: its paint, and how much of each pixel it covers."""
    magenta = np.minimum(painting[..., 0], painting[..., 2]) - painting[..., 1]
    cover = 1 - np.clip((magenta - 26) / 205, 0, 1)[..., None]
    paint = (painting - (1 - cover) * (255, 0, 255)) / np.maximum(cover, .08)
    spill = np.clip(np.minimum(paint[..., 0], paint[..., 2]) - paint[..., 1] - 10, 0, None)
    paint[..., 0] -= spill
    paint[..., 2] -= spill
    return paint.clip(0, 255), cover


def save(path, picture, quality=82, alpha=None):
    pixels = np.round(picture).clip(0, 255).astype(np.uint8)[..., ::-1]
    if alpha is not None:
        pixels = np.dstack([pixels, np.round(alpha[..., 0] * 255).clip(0, 255).astype(np.uint8)])
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(pixels).save(path, quality=quality, method=6, exact=alpha is None)
    print(f"{path.relative_to(ROOT)} {pixels.shape[1]}x{pixels.shape[0]} {path.stat().st_size // 1024} KB")


def resized(picture, width, height):
    out = cv2.resize(picture, (width, height), interpolation=cv2.INTER_AREA if width < picture.shape[1] else cv2.INTER_CUBIC)
    return out if out.ndim == 3 else out[..., None]


def plated(picture):
    """A painting as the plates of the game are, 1280 pixels wide, by the filter tools/process-art.mjs scales them with:
    a piece laid back on its own plate is neither softer nor crisper than what is round it."""
    size = 1280, round(picture.shape[0] * 1280 / picture.shape[1])
    return np.dstack([np.asarray(Image.fromarray(channel).resize(size, Image.LANCZOS)) for channel in np.moveaxis(picture, -1, 0)])


def moved(picture, matrix, size):
    """A picture or a mask taken through a 2 x 3 (affine) or 3 x 3 (perspective) matrix."""
    matrix = np.float32(matrix)
    warp = cv2.warpAffine if matrix.shape[0] == 2 else cv2.warpPerspective
    out = warp(picture, matrix, size, flags=cv2.INTER_AREA if abs(matrix[0, 0]) < 1 else cv2.INTER_CUBIC)
    return out if out.ndim == 3 else out[..., None]


def quad(picture, source, target, size):
    return moved(picture, cv2.getPerspectiveTransform(np.float32(source), np.float32(target)), size)


def warped(picture, matrix, size, beyond=cv2.BORDER_REFLECT):
    """Laid in perspective three times as large, then taken down: the grain does not break up in the distance."""
    fine = np.diag([3., 3., 1.])
    fine[:2, 2] = 1
    big = cv2.warpPerspective(picture, (fine @ matrix).astype(np.float64), (size[0] * 3, size[1] * 3), flags=cv2.INTER_CUBIC, borderMode=beyond)
    return cv2.resize(big, size, interpolation=cv2.INTER_AREA)


def lying(path, ground, spot, wide, turn, size):
    """A paper lying flat, its middle on the `spot`: its paint, and where it is. `ground` goes from the plane's measures to the picture."""
    sheet = cv2.imread(str(path), cv2.IMREAD_UNCHANGED).astype(np.float32)
    h, w = sheet.shape[:2]
    alpha = sheet[..., 3:] / 255 if sheet.shape[2] == 4 else np.ones((h, w, 1), np.float32)
    c, s, scale = np.cos(np.radians(turn)), np.sin(np.radians(turn)), wide / w
    place = np.array([[c, s, 0], [s, -c, 0], [0, 0, 1]]) @ np.diag([scale, scale, 1]) @ np.array([[1, 0, -w / 2], [0, 1, -h / 2], [0, 0, 1]])
    place[:2, 2] += spot
    out = warped(np.dstack([sheet[..., :3] * alpha, alpha]), ground @ place, size, cv2.BORDER_CONSTANT)
    mask = out[..., 3:].clip(0, 1)
    return out[..., :3] / np.maximum(mask, 1e-3), mask


def _drawn(shape, soft, draw):
    # Four times as fine, then taken down: the edge falls between two pixels where the outline does.
    fine = np.zeros((shape[0] * 4, shape[1] * 4), np.uint8)
    draw(fine)
    if soft:
        fine = cv2.GaussianBlur(fine, (0, 0), soft * 4)
    return cv2.resize(fine, (shape[1], shape[0]), interpolation=cv2.INTER_AREA).astype(np.float32)[..., None] / 255


def _fixed(points):
    return np.round(np.array(points, np.float32) * 4 * 16).astype(np.int32)


def area(shape, points, soft=.6):
    """The inside of a closed outline, its edge `soft` pixels wide."""
    return _drawn(shape, soft, lambda m: cv2.fillPoly(m, [_fixed(points)], 255, cv2.LINE_AA, shift=4))


def over(picture, paint, mask):
    return picture * (1 - mask) + np.asarray(paint, np.float32) * mask


def ink(picture, points, width, colour=INK, strength=1., soft=.45):
    line = _drawn(picture.shape[:2], soft, lambda m: cv2.polylines(m, [_fixed(points)], False, 255, max(1, round(width * 4)), cv2.LINE_AA, shift=4))
    return over(picture, colour, line * strength)


def shifted(mask, dx, dy, blur):
    """A shape's shadow: the shape moved away from the light, and softened."""
    h, w = mask.shape[:2]
    return cv2.GaussianBlur(cv2.warpAffine(mask, np.float32([[1, 0, dx], [0, 1, dy]]), (w, h)), (0, 0), blur)[..., None]


def sewn(picture, spots, height, width, block=26, lap=9, seed=1, tries=700):
    """A sheet of texture sewn from square blocks of the painting, taken inside the `spots` (left, top, right, bottom).

    Each block is the one that best agrees with its neighbours, cut along the line where it differs least from them.
    A place just used is dearer: the same patch of rust is not seen twice side by side.
    """
    rng = np.random.default_rng(seed)
    corners = np.concatenate([np.stack(np.meshgrid(np.arange(t, b - block + 1), np.arange(l, r - block + 1), indexing="ij"), -1).reshape(-1, 2)
                              for l, t, r, b in spots])
    step, taken = block - lap, []
    out = np.zeros((height + block, width + block, 3), np.float32)

    def cut(error):
        cost = error.copy()
        for y in range(1, len(cost)):
            above = np.pad(cost[y - 1], 1, constant_values=np.inf)
            cost[y] += np.minimum(np.minimum(above[:-2], above[1:-1]), above[2:])
        keep, x = np.zeros_like(error), int(cost[-1].argmin())
        for y in range(len(cost) - 1, -1, -1):
            keep[y, x + 1:], keep[y, x] = 1, .5
            if y:
                low = max(0, x - 1)
                x = low + int(cost[y - 1, low:x + 2].argmin())
        return keep

    for top in range(0, height, step):
        for left in range(0, width, step):
            old, best = out[top:top + block, left:left + block], None
            for y, x in corners[rng.integers(0, len(corners), tries)]:
                new = picture[y:y + block, x:x + block]
                error = 0.
                if left:
                    error += ((new[:, :lap] - old[:, :lap]) ** 2).sum()
                if top:
                    error += ((new[:lap] - old[:lap]) ** 2).sum()
                error *= 1 + 6 * sum(abs(y - v) < block * .7 and abs(x - u) < block * .7 for v, u in taken[-24:])
                if best is None or error < best[0]:
                    best = (error, new, y, x)
            _, new, y, x = best
            taken.append((y, x))
            keep = np.ones((block, block), np.float32)
            if left:
                keep[:, :lap] *= cut(((new[:, :lap] - old[:, :lap]) ** 2).sum(2))
            if top:
                keep[:lap] *= cut(((new[:lap] - old[:lap]) ** 2).sum(2).T).T
            out[top:top + block, left:left + block] = over(old, new, keep[..., None])
    return out[:height, :width]


def curve(points):
    """A smooth line through every point (Catmull-Rom)."""
    p = np.array(points, np.float64)
    ends = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    u = np.linspace(0, 1, 60, endpoint=False)[:, None]
    parts = [.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u ** 2 + (3 * b - a - 3 * c + d) * u ** 3)
             for a, b, c, d in zip(ends, ends[1:], ends[2:], ends[3:])]
    return np.vstack([*parts, p[-1:]])


def _walked(points, step):
    path = curve(points)
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
    s = np.arange(0, along[-1], step)
    x, y = np.interp(s, along, path[:, 0]), np.interp(s, along, path[:, 1])
    tx, ty = np.gradient(x), np.gradient(y)
    size = np.hypot(tx, ty) + 1e-9
    return s, x, y, tx / size, ty / size


def strand(picture, points, half):
    """What the painting shows `half` pixels to each side of a line, laid straight: half a pixel a column, a quarter of one a row."""
    _, x, y, tx, ty = _walked(points, .5)
    across = np.arange(-half, half + .01, .25)[:, None]
    return cv2.remap(picture, (x - across * ty).astype(np.float32), (y + across * tx).astype(np.float32), cv2.INTER_CUBIC)


def laid(picture, strip, body, points, thick, where=None, shade=None):
    """A strand laid along another path, `thick` pixels wide; `body` is how wide it is in its strip, and ink is what lies beyond.

    The side it was lit on stays up, and it is turned end for end whenever it runs out, so that no join shows. `where`
    keeps it inside a mask; `shade` is what it throws its shadow on.
    """
    h, w = picture.shape[:2]
    s, x, y, tx, ty = _walked(points, .5)
    reach = thick / 2 + 2
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    far, nearest = np.full((h, w), 1e9, np.float32), np.zeros((h, w), np.int32)
    for i in range(0, len(s), 2):
        l, r = max(0, int(x[i] - reach)), min(w, int(x[i] + reach) + 2)
        t, b = max(0, int(y[i] - reach)), min(h, int(y[i] + reach) + 2)
        if r <= l or b <= t:
            continue
        away = (xx[t:b, l:r] - x[i]) ** 2 + (yy[t:b, l:r] - y[i]) ** 2
        closer = away < far[t:b, l:r]
        far[t:b, l:r][closer] = away[closer]
        nearest[t:b, l:r][closer] = i
    lit = np.where(tx >= 0, 1, -1)[nearest]
    across = ((yy - y[nearest]) * tx[nearest] - (xx - x[nearest]) * ty[nearest]) * lit
    long = strip.shape[1]
    u = (s[nearest] * 2 * body / thick) % (2 * long - 2)
    u = np.where(u >= long, 2 * long - 2 - u, u)
    v = across / thick * body * 4 + (strip.shape[0] - 1) / 2
    paint = cv2.remap(strip, u.astype(np.float32), v.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=INK)
    mask = np.clip(thick / 2 + .5 - np.sqrt(far), 0, 1)[..., None]
    if where is not None:
        mask = mask * where
    if shade is not None:
        picture = picture * (1 - .6 * shifted(mask, 3, 6, 3.2) * shade)
    return over(picture, paint, mask)
