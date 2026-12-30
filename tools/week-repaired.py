"""What Hugo mended in an event of the week, shown mended: two photographs of src/assets/week-clues.webp made again.

    uv run --with numpy --with scipy --with opencv-contrib-python-headless python tools/week-repaired.py [--sheet DIR]

  tow   Gérard's engine with its belt back on: the loose belt is taken out of the painting, and its own rubber is laid
        again in the groove of the wheel, down to the small pulley, and back up behind the rim
  fuse  the box of the kennel gate with its wire joined: both sprays of copper and the lower wire are taken out, and that
        wire is laid again from its clamp into the sleeve of the upper one

Nothing is drawn. What the belt and the wire used to hide is grown from the same painting, patch by patch (`grow`), and
what is laid again is the painted strip itself, unrolled along the line it followed and rolled out along the new one
(`lay`). Outside those places the cells stay the painting to the pixel. Every number below is read off a 512x384 cell.

Writes src/assets/week-repaired.webp, one cell beside the other in the order of CELLS, which src/scenes/week.css lays over the photograph.
The third event he sets right, the orchard gate, has a picture and a script of its own (tools/week-gate.py).
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator, griddata

ROOT = Path(__file__).resolve().parents[1]
CLUES = ROOT / "src/assets/week-clues.webp"
OUT = ROOT / "src/assets/week-repaired.webp"
W, H = 512, 384
CELLS = {"tow": 2, "fuse": 3}


# --- small tools ---------------------------------------------------------------------------------------------------

def region(*polygons, grown=0):
    mask = np.zeros((H, W), np.uint8)
    for points in polygons:
        cv2.fillPoly(mask, [np.round(np.array(points, np.float32) * 16).astype(np.int32)], 255, cv2.LINE_8, 4)
    if grown:
        mask = cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grown + 1, 2 * grown + 1)))
    return mask > 0


def grow(picture, hole, source, size, near):
    """Fills a hole with patches of the picture taken from `source`, the clearest edges first (after Criminisi, Pérez and
    Toyama, 2004). `near` keeps them close to where they go, so that scale and light stay those of the place."""
    r = size // 2
    out, hole = picture.copy(), hole.copy()
    whole = cv2.erode((source & ~hole).astype(np.uint8), np.ones((size, size), np.uint8), borderType=cv2.BORDER_CONSTANT, borderValue=0) > 0
    known = cv2.cvtColor(np.where(hole[..., None], 0, picture).astype(np.float32) / 255, cv2.COLOR_BGR2Lab)
    lab, trust = known.copy(), (~hole).astype(np.float32)
    while hole.any():
        front = hole & (cv2.dilate((~hole).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
        ys, xs = np.nonzero(front)
        light = lab[..., 0]
        even = cv2.blur(np.where(hole, 0, light), (5, 5)) / np.maximum(cv2.blur((~hole).astype(np.float32), (5, 5)), 1e-3)
        light = np.where(hole, even, light)
        gx, gy = cv2.Sobel(light, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(light, cv2.CV_32F, 0, 1, ksize=3)
        nx, ny = cv2.Sobel(hole.astype(np.float32), cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(hole.astype(np.float32), cv2.CV_32F, 0, 1, ksize=3)
        edge = np.abs(-gy * nx + gx * ny) / (np.hypot(nx, ny) + 1e-6) / 100 + .02
        sure = cv2.blur(trust, (size, size))
        i = np.argmax((sure * edge)[ys, xs])
        y, x = ys[i], xs[i]
        y0, y1, x0, x1 = max(0, y - r), min(H, y + r + 1), max(0, x - r), min(W, x + r + 1)
        unknown = hole[y0:y1, x0:x1].copy()
        score = cv2.matchTemplate(known, lab[y0:y1, x0:x1], cv2.TM_SQDIFF, mask=np.repeat((~unknown).astype(np.float32)[..., None], 3, 2))
        yy, xx = np.mgrid[0:score.shape[0], 0:score.shape[1]]
        score = score * (1 + near * np.hypot(yy - y0, xx - x0) / 100)
        score[~whole[y - y0:H - (y1 - y) + 1, x - x0:W - (x1 - x) + 1]] = np.inf
        sy, sx = np.unravel_index(np.argmin(score), score.shape)
        at, taken = np.s_[y0:y1, x0:x1], np.s_[sy:sy + y1 - y0, sx:sx + x1 - x0]
        out[at][unknown] = picture[taken][unknown]
        lab[at][unknown] = known[taken][unknown]
        trust[at][unknown] = sure[y, x]
        hole[at] = False
    return out


def along(points, n, spline=PchipInterpolator):
    """A smooth line through the points: n places spread evenly on it, and its normal at each."""
    p = np.array(points, np.float64)
    walked = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    line = spline(walked, p)
    u = np.linspace(0, walked[-1], n)
    t = line(u, 1)
    t /= np.hypot(*t.T)[:, None]
    return line(u), np.stack([-t[:, 1], t[:, 0]], 1)


def at(line, fractions):
    """The places of a sampled line at fractions 0 to 1 of it."""
    k = np.linspace(0, 1, len(line))
    return np.stack([np.interp(fractions, k, line[:, i]) for i in (0, 1)], 1)


def lay(picture, old, new, beyond=0.0, across=60):
    """The strip painted between the two lines of `old`, rolled out between the two lines of `new`: a function that brings
    any map of the picture over, and what the strip covers. `beyond` takes a little of the ink past its second line."""
    t = np.linspace(0, 1 + beyond, across)[None, :, None]
    a, b = (first[:, None] + (second - first)[:, None] * t for first, second in (old, new))
    gx, gy = np.meshgrid(np.arange(W), np.arange(H))
    where = np.nan_to_num(griddata(b.reshape(-1, 2), a.reshape(-1, 2), (gx, gy), method="linear"), nan=-1).astype(np.float32)
    # Only the strip itself: where the lines turn, the net of points also spans the hollow beside them.
    covered = np.zeros((H, W), np.uint8)
    cv2.fillPoly(covered, [np.round(np.r_[b[:, 0], b[::-1, -1]] * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    return lambda source: cv2.remap(source, where[..., 0], where[..., 1], cv2.INTER_CUBIC).astype(np.float32), covered.astype(np.float32) / 255


def over(under, paint, alpha):
    return under * (1 - alpha[..., None]) + paint * alpha[..., None]


def softened(alpha):
    return cv2.GaussianBlur(alpha, (3, 3), .6) * (alpha > 0)


# --- Gérard's engine -------------------------------------------------------------------------------------------------

# The loose belt as painted: over the wheel and down the left, then the run that sags on the right and its loop.
BAND = [(90,283),(91,270),(92,262),(94,250),(96,240),(99,230),(102,221),(106,212),(111,204),(116,197),(122,190),(129,184.5),(137,179.5),(145,176),
        (152,173.5),(160,172.3),(168,172),(176,173),(184,175),(192,177),(200,179),(200,202),(196,184),(188,183.5),(180,183.5),(172,185),(165,187.5),
        (158,191),(151,195.5),(145,201),(139,208),(134,215),(130,223),(126,233),(123,244),(121,256),(120,268),(118,285),(116.5,297),(115.5,310),
        (115,327),(113,327),(110,325),(106,322),(103,320),(97,321),(95,305),(92,293)]
SAG = [(188,176.5),(200,178.5),(210,181.5),(220,185.5),(230,191),(240,198),(250,206),(260,214),(270,222),(280,231),(290,241),(298,250),(304,261),
       (308,273),(310.5,287),(311,300),(309.5,312),(305.5,324),(299.5,334),(292,342.5),(284,350),(276,356),(268,360.5),(260,360),(252,358.5),
       (245,358),(239,355),(235,348.5),(233,340),(232.5,332),(233.5,325),(237,315),(243,304),(247,297),(250,288),(252,279),(253,272),(252,262),
       (250.5,250),(248,240),(246,230),(240,224),(232,219),(225,215),(215,211),(205,207),(200,203),(196,199),(190,190)]
LOOP_EDGE = [(271,250),(276,247),(281,252),(284,262),(287,275),(289,290),(288,303),(285,314),(280,325),(274,334),(267,341),(259,345),(256,350),
             (253.5,342),(253,332),(255,322),(260,312),(265,302),(269,292),(273,280),(274.5,268),(273,258)]
LOOP_INSIDE = [(278,253),(281,255),(284,264),(287,276),(288,290),(287,303),(284,313),(279,323),(273,332),(266,339),(259,342),(257,338),(257,331),
               (259,323),(264,313),(269,303),(273,293),(277,281),(278,268)]
# The face of the big wheel, the grooves behind it, and the small pulley with what stands before it.
WHEEL = [(196,202),(204,203),(210,206),(215.5,211),(220,218.5),(223,227),(225,237),(226,248),(226,260),(225,272),(222.5,284),(218.5,295),(212,305),
         (204,312.5),(196,317),(188,318),(178,317),(168,311),(160,300),(155,285),(153,268),(154,250),(158,234),(165,220),(175,208),(186,202.5)]
GROOVES = [(186,198.5),(178,197.5),(168,199),(158,205),(150,213),(140,219),(133,228),(128,244),(126,262),(127,280),(132,297),(142,311),(156,317.5),
           (172,319),(188,318)]
PULLEY = [(186,356),(188,349),(191.5,343),(197,338.5),(203,336.2),(210,336.3),(216,339),(221,344.5),(224,351.5),(225.5,360),(225.5,384),(186,384)]
WING = [(0,318),(60,330),(100,341),(131,349),(147,353),(156,358),(163,366),(168,374),(172,384),(0,384)]
BRACKET = [(60,322),(97,322),(103,320),(107,323),(112,326),(113.5,330),(113.5,345),(60,340)]
# What the engine may be mended with: its own recesses, pipes and castings, not the bodywork, the filter or the tool box.
ENGINE = [(0,168),(60,160),(120,158),(190,150),(196,146),(290,150),(300,175),(345,190),(368,215),(366,245),(340,276),(325,300),(318,332),(300,343),
          (270,352),(232,364),(226,345),(170,335),(150,345),(118,332),(100,316),(95,300),(88,285),(70,276),(38,262),(0,225)]
RIGHT = [(196,150),(345,150),(345,384),(196,384)]
LEFT = [(60,205),(108,205),(130,212),(150,250),(150,345),(60,345)]
# The two edges of the band, from the top of the wheel down the left: the far one, and the near one with the light on it.
BAND_FAR = [(190,176.6),(184,174.8),(176,172.9),(168,172),(160,172.3),(152,173.5),(145,176),(137,179.5),(129,184.5),(122,190),(116,197),(111,204),
            (106,212),(102,221),(99,230),(96,240),(94,250),(92,262),(91,270),(90,283)]
BAND_NEAR = [(195,184),(188,183.5),(180,183.5),(172,185),(165,187.5),(158,191),(151,195.5),(145,201),(139,208),(134,215),(130,223),(126,233),
             (123,244),(121,256),(120,268),(118.3,285)]
# The inner side of the loop, where it climbs on the right.
INSIDE = ([(283,262),(286.5,275),(288,290),(287,303),(284,314)], [(304,262),(308.3,274),(311,288),(311,300),(309.3,312)])


def engine(cell):
    wheel = region(WHEEL)
    belt = (region(BAND, SAG, grown=1) | region(LOOP_EDGE)) & ~region(LOOP_INSIDE) & ~wheel
    spare = region(ENGINE) & ~region(WHEEL + GROOVES) & ~belt
    rust = (cell[..., 2].astype(int) - cell[..., 0] > 62).astype(np.uint8)
    rust = cv2.dilate(cv2.morphologyEx(rust, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)), np.ones((3, 3), np.uint8)) > 0
    # Each side on its own, the rust of the pipes left out of both, then the top between them.
    bare = cell.copy()
    for side, size in ((region(RIGHT), 9), (region(LEFT), 7)):
        part = grow(cell, belt & side, spare & ~rust, size, 1.2)
        bare[belt & side] = part[belt & side]
    bare = grow(bare, belt & ~region(RIGHT) & ~region(LEFT), spare, 7, 1.2).astype(np.float32)
    # The hollow between the wheel and the dynamo is deeper than what it was grown from.
    hollow = cv2.GaussianBlur((region([(104,200),(150,196),(140,232),(112,236)]) & belt).astype(np.float32), (0, 0), 2.5)
    bare *= (1 - .5 * hollow * belt)[..., None]

    # The wheel leans a little, its top to the right of its foot. The belt goes round the left of it, up against the rim,
    # and leaves it where its slope is that of the line to the small pulley.
    turn = np.radians(np.linspace(-90, 38, 260))
    arc = np.stack([190.3 - 38.3 * np.cos(turn) - 6 * np.sin(turn), 260 + 58.6 * np.sin(turn)], 1)
    near = np.r_[arc, arc[-1] + (np.array([187.5, 372.0]) - arc[-1]) * np.linspace(0, 1, 200)[1:, None]]
    slope = np.gradient(near, axis=0)
    slope /= np.hypot(*slope.T)[:, None]
    # The rubber stands a little proud of the metal at the back.
    far = near + (-27.0, -2.6) - 2.2 * np.stack([slope[:, 1], -slope[:, 0]], 1) * np.sign(slope[200, 1])
    walked = np.r_[0, np.cumsum(np.hypot(*np.diff(near, axis=0).T))]
    side = np.interp(260, arc[:, 1], walked[:260])
    # Round the wheel it keeps the light it had there. Down the straight run, the darker end of it, there and back.
    run = np.clip((walked - side) / (walked[-1] - side), 0, 1)
    taken = np.where(walked <= side, .8 * walked / side, .8 + .195 * (1 - np.abs(1 - 2 * run)))
    old = at(along(BAND_NEAR, 400)[0], taken), at(along(BAND_FAR, 400)[0], taken)

    clear = (~wheel & ~region(WING, BRACKET)).astype(np.float32)
    rows = np.arange(H, dtype=np.float32)[:, None, None]
    down = np.linspace(262, 362, 160)
    # Behind first: its inner side, in the shade of the rim, back up from the small pulley.
    bring, covered = lay(cell, tuple(along(edge, 160)[0] for edge in INSIDE),
                         (np.stack([np.full(160, 198.5), down - 2], 1), np.stack([226 - .8 * (down - 262) / 100, down], 1)))
    out = over(bare, bring(cell) * (.62 + .22 * np.clip((rows - 300) / 50, 0, 1)), softened(covered * clear * ~region(PULLEY)))
    bring, covered = lay(cell, old, (near, far), beyond=.045)
    alpha = softened(covered * clear)
    # Past its far edge it takes ink, not the rusty pipe the painting has behind it there.
    rubber = np.where(region(BAND)[..., None], cell, np.uint8((14, 12, 14)))
    # It darkens the engine just behind it, then goes down into the shade under the wheel as the rest does.
    shade = .5 * cv2.GaussianBlur(cv2.warpAffine(alpha, np.float32([[1, 0, -4], [0, 1, 2]]), (W, H)), (0, 0), 3)
    out *= (1 - shade * clear)[..., None]
    return over(out, bring(rubber) * (1 - .3 * np.clip((rows - 285) / 80, 0, 1)), alpha)


# --- The box of the kennel gate ----------------------------------------------------------------------------------------

LOWER_WIRE = [(204,170),(212,168),(216,154),(238,154),(240,170),(230,182),(222,192),(217,204),(216,216),(219,232),(223,246),(222,262),(214,276),
              (207,279),(194,279),(199,270),(202,258),(199,244),(195,230),(194,212),(196,196),(200,182)]
COPPER = [(166,215),(174,214),(192,228),(192,240),(172,244),(165,228)]
# The sleeve at the end of the upper wire, down to the lip the wire goes into.
SLEEVE = [(152,196),(162,199),(168,202),(175,213.5),(170.5,216),(166,220),(163.5,225.5),(152,206)]
UPPER_WIRE = [(172,96),(186,96),(182,124),(166,152),(161,176),(164,200),(176,216),(166,230),(148,204),(146,170),(158,140)]
PANEL = [(143,108),(166,122),(186,100),(200,118),(240,124),(246,150),(240,176),(224,196),(218,230),(216,276),(196,276),(184,274),(150,276),(150,232),(150,212)]
CLAMP = 279
JOINED = [(163.5,212),(166.8,219.5),(172.5,228.5),(181.5,237),(193,245.5),(203,255),(207.6,266),(203.5,274.3),(200.3,278.4)]


def gate_box(cell):
    sleeve = region(SLEEVE)
    hole = region(LOWER_WIRE, COPPER) & ~sleeve
    b, g, r = (cell[..., i].astype(int) for i in range(3))
    red = (r - g > 45) & (r > 70) & region([(190,168),(226,168),(226,279),(190,279)])
    _, parts, sizes, _ = cv2.connectedComponentsWithStats(red.astype(np.uint8), connectivity=8)
    red = cv2.morphologyEx((parts == 1 + np.argmax(sizes[1:, 4])).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    bare = grow(cell, hole, region(PANEL) & ~region(UPPER_WIRE, grown=2) & ~hole, 9, .3).astype(np.float32)

    # The middle of the lower wire, row by row, and the same length of it along the line that joins the two.
    rows = np.arange(182, CLAMP)
    middle = cv2.GaussianBlur(np.array([np.nonzero(red[y])[0].mean() for y in rows], np.float32).reshape(-1, 1), (1, 9), 2).ravel()
    old, old_normal = along(np.stack([middle, rows], 1), 300, CubicSpline)
    new, normal = along(JOINED, 300, CubicSpline)
    length = lambda line: np.hypot(*np.diff(line, axis=0).T).sum()
    kept = np.linspace(1 - min(1, length(new) / length(old)), 1, 300)
    old, old_normal = at(old, kept), at(old_normal, kept)
    bring, covered = lay(cell, (old - 9 * old_normal, old + 9 * old_normal), (new - 9 * normal, new + 9 * normal), across=41)
    solid = cv2.GaussianBlur(cv2.dilate(red, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))).astype(np.float32), (3, 3), .7)
    alpha = np.clip(bring(solid), 0, 1) * (covered > 0)
    # It stands off the panel like the others: its shadow falls to the right and below.
    shade = .62 * cv2.GaussianBlur(cv2.warpAffine(alpha, np.float32([[1, 0, 5], [0, 1, 4]]), (W, H)), (0, 0), 2.6)
    shade[CLAMP:] = 0
    out = over(bare * (1 - shade)[..., None], bring(cell), alpha * ~sleeve)
    out[sleeve] = cell[sleeve]
    out[CLAMP:] = cell[CLAMP:]
    return out


def main():
    clues = cv2.imread(str(CLUES))
    if clues is None or clues.shape[:2] != (4 * H, 2 * W):
        sys.exit(f"{CLUES} is not the sheet of eight {W}x{H} photographs these numbers were read from")
    before = [clues[i // 2 * H:(i // 2 + 1) * H, i % 2 * W:(i % 2 + 1) * W] for i in CELLS.values()]
    after = [np.clip(np.round(mend(cell)), 0, 255).astype(np.uint8) for mend, cell in zip((engine, gate_box), before)]
    cv2.imwrite(str(OUT), np.hstack(after), [cv2.IMWRITE_WEBP_QUALITY, 90])
    print(f"{OUT.relative_to(ROOT)}: {', '.join(CELLS)}, {OUT.stat().st_size // 1024} KB")
    if "--sheet" in sys.argv:
        folder = Path(sys.argv[sys.argv.index("--sheet") + 1])
        folder.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(folder / "week-repaired.png"), np.vstack([np.hstack(before), np.hstack(after)]))


if __name__ == "__main__":
    main()
