"""The leaves that come down in the wood of the full moon (src/assets/night-leaves.webp).

    uv run --with numpy --with pillow --with opencv-python-headless python tools/night-leaves.py

Three oak leaves of the yard's litter (art/raw/yard_scatter.png), cut on their own ink. Each is cupped as a dry leaf is
and rolled once about its rib: a row of the sheet is one leaf, a cel one step of its roll, so that it is never seen as a
flat piece that narrows. The moon is above them. Their colours are taken down to the ones the leaves have in the painting
of the wood (src/assets/moon-hollow.webp), the undersides paler.
"""
import cv2
import numpy as np

from retouch import ASSETS, RAW, save

# A point on each leaf, in the pixels of the sheet: the red one, the orange one, the small brown one.
LEAVES = [(120, 775), (265, 728), (408, 738)]
CELS, WIDE, HIGH = 24, 40, 26  # as src/scenes/atmosphere.ts reads them
FINE = 5
LONG = WIDE - 4
CUP, ARCH, PITCH = .95, .16, .3
MOON = np.array([.12, -.72, .68])


def cut(sheet, spot):
    """A leaf alone, its rib laid level and `LONG` × `FINE` pixels long: its paint, and where it is."""
    parts, labels = cv2.connectedComponents((sheet[..., 3] > 96).astype(np.uint8))
    leaf = (labels == labels[spot[1], spot[0]]).astype(np.uint8)
    leaf = cv2.dilate(leaf, np.ones((3, 3), np.uint8))
    ys, xs = np.nonzero(leaf)
    points = np.stack([xs, ys], 1).astype(np.float32)
    middle = points.mean(0)
    axis = np.linalg.eigh(np.cov((points - middle).T))[1][:, 1]
    along = (points - middle) @ axis
    scale = LONG * FINE / (along.max() - along.min())
    turn = np.array([[axis[0], axis[1]], [-axis[1], axis[0]]]) * scale
    size = (LONG * FINE, LONG * FINE)
    # The middle of its length, not of its paint, goes to the middle of the piece.
    middle = middle + axis * (along.max() + along.min()) / 2
    place = np.hstack([turn, (np.array(size)[:, None] / 2 - turn @ middle[:, None])])
    alpha = sheet[..., 3:].astype(np.float32) / 255 * leaf[..., None]
    out = cv2.warpAffine(np.dstack([sheet[..., :3] * alpha, alpha]).astype(np.float32), place, size, flags=cv2.INTER_AREA)
    return out[..., :3] / np.maximum(out[..., 3:], 1e-3), out[..., 3]


def night(paint):
    """The hues of the wood's own leaves: a dim russet, an ochre, a brown. In BGR."""
    grey = paint @ np.array([.072, .715, .213], np.float32)
    return (grey[..., None] + (paint - grey[..., None]) * .46) * np.array([.7, .72, .74], np.float32)


def rolled(paint, alpha, angle):
    """One step of the roll: the leaf cupped across its rib and arched along it, seen from the front."""
    ys, xs = np.nonzero(alpha > .5)
    half = LONG * FINE / 2
    u, v = (xs + .5) / half - 1, (ys + .5) / half - 1
    z = CUP * v * v + ARCH * u * u - .1
    normal = np.stack([-2 * ARCH * u, -2 * CUP * v, np.ones_like(u)], 1)
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    c, s, cp, sp = np.cos(angle), np.sin(angle), np.cos(PITCH * np.sin(angle)), np.sin(PITCH * np.sin(angle))
    turn = np.array([[cp, 0, sp], [0, 1, 0], [-sp, 0, cp]]) @ np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    spots, normal = np.stack([u, v, z], 1) @ turn.T, normal @ turn.T
    under = normal[:, 2] < 0
    facing = np.where(under[:, None], -normal, normal)
    light = .58 + .5 * np.clip(facing @ MOON, 0, 1)
    colour = paint[ys, xs]
    pale = colour.mean(1, keepdims=True) * np.array([1.08, 1.04, 1.])
    colour = np.where(under[:, None], colour * .62 + pale * .44, colour) * light[:, None]
    # The edge turned up to the sky takes a little of it.
    colour += (np.clip(-facing[:, 1], 0, 1) ** 3 * 46)[:, None] * np.array([1., .9, .76])
    high, wide = HIGH * FINE, WIDE * FINE
    column = np.round(spots[:, 0] * half + wide / 2 - .5).astype(int)
    row = np.round(spots[:, 1] * half + high / 2 - .5).astype(int)
    seen = (column >= 0) & (column < wide) & (row >= 0) & (row < high)
    order = np.argsort(spots[seen, 2], kind="stable")
    out = np.zeros((high, wide, 4), np.float32)
    out[row[seen][order], column[seen][order]] = np.hstack([colour[seen][order], np.ones((seen.sum(), 1))])
    # Foreshortened paint leaves no holes: what is between two of its points takes theirs.
    solid = cv2.morphologyEx(out[..., 3], cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    near = cv2.blur(out, (3, 3))
    hole = (solid > 0) & (out[..., 3] == 0)
    out[hole] = near[hole] / np.maximum(near[hole][:, 3:], 1e-3)
    return cv2.resize(out, (WIDE, HIGH), interpolation=cv2.INTER_AREA)


if __name__ == "__main__":
    litter = cv2.imread(str(RAW / "yard_scatter.png"), cv2.IMREAD_UNCHANGED).astype(np.float32)
    rows = []
    for spot in LEAVES:
        paint, alpha = cut(litter, spot)
        rows.append(np.hstack([rolled(night(paint), alpha, 2 * np.pi * cel / CELS) for cel in range(CELS)]))
    sheet = np.vstack(rows)
    mask = sheet[..., 3:].clip(0, 1)
    save(ASSETS / "night-leaves.webp", sheet[..., :3] / np.maximum(mask, 1e-3), alpha=mask)
