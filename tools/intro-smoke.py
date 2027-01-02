#!/usr/bin/env python3
"""Hugo breathing out his smoke in front of the set that is still on: his painting, cut into what moves in that shot.

    python tools/intro-smoke.py [--look <dir>]

`plate_smoke` is one flat picture and stays one. This takes it apart, in its own pixels (1280 x 853):

- the glass: the newsreader painted on it is taken away, and what is left is a pane (its rim, its haze, the smoke that
  hangs before it, as thin and as thick as it was painted) for the game to lay over the live bulletin;
- his face: his own lids are drawn down over his eyes, his own irises slid to the set, his jaw let down, his brows lifted
  and drawn together;
- the breath at his lips, the thread of the ember and the one of the ashtray are lifted off the wall, and the wall, his
  cheek and the haze are grown again where they were;
- what was behind his arm is grown as far as the arm moves.

The large pieces (his head, his chest, his arm, the billows) are the painting itself. Only their masks are kept here:
the game cuts them out of the plate along them, so they weigh nothing and cannot differ from it.

`public/assets/sprites/intro_smoke.webp` is the sheet and `src/render/intro-smoke.json` says where everything is.
`--look` also writes pictures to check by eye.
"""
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cutouts import Sheet, grey, look, published, run_in, smooth  # noqa: E402
from retouch import ROOT, area, ink, over, read, sewn  # noqa: E402

PLATE = ROOT / "public/assets/plates/plate_smoke.webp"
LAYOUT = ROOT / "src/render/intro-smoke.json"
H, W = 853, 1280
SHAPE = (H, W)
ROWS, COLUMNS = np.mgrid[0:H, 0:W].astype(np.float32)
INK = np.array((7, 10, 13), np.float32)


def soften(picture, sigma):
    return cv2.GaussianBlur(picture, (0, 0), sigma)


def along(values, points):
    """A line given by a few of its points, read at every one of `values`."""
    return np.interp(values, *np.array(points, np.float32).T).astype(np.float32)


def outline(points, soft=.6):
    return area(SHAPE, points, soft)[..., 0]


def channel(mask):
    return mask[..., None].astype(np.float32)


# ---------------------------------------------------------------- the glass

# The picture on the tube: its left side bulges, its foot is level, its top is lost in the smoke.
GLASS = [(661.5, 305), (658, 325), (655, 345), (652.5, 370), (651.6, 392), (651.6, 415), (652.4, 435), (653.6, 452), (656, 461), (661, 466),
         (700, 467.6), (760, 468.6), (820, 469), (880, 468.6), (914, 467.6), (922, 464), (925, 452), (927, 430), (928, 400), (928, 370), (927, 340), (924, 305)]
# Where the painted newsreader was: nothing of it may be kept.
HER = [(684, 330), (690, 318), (703, 311), (742, 307), (764, 320), (776, 340), (779, 372), (780, 392), (792, 402), (806, 418), (800, 430),
       (640, 470), (640, 440), (652, 436), (660, 418), (680, 404), (688, 392), (682, 380), (682, 360), (682, 345)]
# The lower edge of the wisp over the top of the glass, and the upper edge of the curl along its foot.
WISP = [(650, 302), (655, 309), (664, 313.5), (672, 319.5), (690, 325), (706, 325.5), (722, 321), (736, 314), (752, 313), (768, 319), (790, 324), (930, 324)]
CURL = [(645, 458), (660, 460), (668, 458), (674, 450), (680, 444), (688, 440), (700, 437.5), (712, 438.5), (722, 441.5), (729, 443), (735, 438),
        (741, 431), (748, 426), (756, 423), (766, 420.5), (780, 418.5), (930, 418)]
# How far to the left the smoke from the right comes over the picture, down the glass.
VEIL = [(300, 742), (318, 744), (335, 742), (350, 740), (365, 742), (380, 748), (395, 760), (410, 774), (425, 786)]
VEIL_WIDE = 46
# The bulletin on the glass: its left side, its width, its foot. Farther right the smoke lets nothing through.
SCREEN = dict(left=638, wide=218, bottom=467.5)
# The colour a dark room and a dusty glass lay over any picture, and how much of it.
HAZE, HAZE_LEVEL = np.array((100, 82, 88), np.float32), .47
DARK_BLUE = np.array((121, 94, 90), np.float32)


def smoke_on_glass(plate):
    """How thick the painted smoke is before the glass, and its own colour, without the picture that showed through it."""
    light, tone = soften(plate, .7).mean(2), soften(plate, 1.6)
    warm = (tone[..., 2] - tone[..., 0]) / (tone.mean(2) + 1)
    her, above = outline(HER, 2), smooth((along(COLUMNS, WISP) - ROWS) / 6 + .6)
    # Beside her the glass is blue and the smoke is not.
    beside = np.clip((warm + .27) / .57, 0, 1)
    curl = smooth((ROWS - along(COLUMNS, CURL)) / 4 + .4)
    # Over her, the veil is drawn with the strokes of the smoke a little farther on.
    next_to = np.roll(plate, -VEIL_WIDE, 1)
    strokes = (next_to - soften(next_to, 5)).mean(2) * .02 + (soften(next_to, 2.2) - soften(next_to, 11)).mean(2) * .016
    near = np.clip((COLUMNS - along(ROWS, VEIL)) / VEIL_WIDE, 0, 1)
    veil = np.clip(near ** 1.25 * 1.06 + strokes * np.clip(near * 3.2, 0, 1) * (1 - near ** 3) * (ROWS < 400), 0, 1)
    thick = beside * (1 - her) + np.maximum(veil, curl * np.clip(.42 + .011 * (light - 112), 0, 1)) * her
    thick = thick * (1 - above) + above
    # The foot of the glass shows through, as far as the bulletin goes.
    foot = smooth((ROWS - 441) / 8) * smooth((COLUMNS - 780) / 30)
    thick = np.clip(thick * (1 - .2 * foot * np.clip((150 - light) / 40, 0, 1)), 0, 1)
    thick = np.maximum(thick, smooth((COLUMNS - SCREEN["left"] - SCREEN["wide"] * .86) / (SCREEN["wide"] * .12)))

    there = np.maximum(channel(thick), .3)
    smoke = np.where(channel(thick) > .3, (plate - (1 - channel(thick)) * DARK_BLUE) / there, plate).clip((84, 88, 100), (210, 220, 240))
    gone = soften(her * (1 - curl) * (1 - above), 2)
    known = ((her < .02) & (thick > .7) & (outline(GLASS) > .5)) | ((her > .5) & (curl > .95) & (thick > .75))
    left, top, right, bottom = box = (640, 296, 860, 480)
    _, grown = run_in(plate, channel(gone > .02), box, known, soft=3)
    place = np.s_[top:bottom, left:right]
    smoke[place] = over(smoke[place], grown + (next_to - soften(next_to, 9))[place] * .9 + 4, channel(gone)[place])
    return thick, np.where(channel(above > .99) > 0, plate, smoke)


def add_glass(sheet, plate):
    """The pane laid over the bulletin, and a second sheet of the same smoke that slides before the first."""
    thick, smoke = smoke_on_glass(plate)
    glass = outline(GLASS, .9)
    # Two sheets, each of which lets through the root of what the painting does.
    half = 1 - np.sqrt(1 - thick)
    dark = .45 * (1 - smooth((soften(glass, 6) - .42) / .5))
    clear = (1 - HAZE_LEVEL) * (1 - dark)
    paint = HAZE * channel(HAZE_LEVEL * (1 - dark))
    shown, cover = paint * channel(1 - half) + smoke * channel(half), 1 - clear * (1 - half)
    cover = 1 - glass * (1 - cover)
    shown = plate * channel(1 - glass) + shown * channel(glass)
    left, top, right, bottom = round(SCREEN["left"]) - 2, 304, SCREEN["left"] + SCREEN["wide"] + 6, 471
    place = np.s_[top:bottom, left:right]
    sheet.add("pane", (shown / np.maximum(channel(cover), .02))[place].clip(0, 255), channel(cover)[place], left, top)
    # It is gone before its own edge, and never comes over the wood.
    inner = smooth((soften(glass, 5) - .5) / .4) * smooth((ROWS - 322) / 12) * smooth((864 - COLUMNS) / 22)
    sheet.add("veil", smoke[place], channel(half * inner)[place], left, top)


# ---------------------------------------------------------------- his eyes

FINE = 6


def enlarged(picture, box):
    left, top, right, bottom = box
    return cv2.resize(picture[top:bottom, left:right], None, fx=FINE, fy=FINE, interpolation=cv2.INTER_CUBIC)


def reduced(fine, box):
    return cv2.resize(fine, (box[2] - box[0], box[3] - box[1]), interpolation=cv2.INTER_AREA)


def fine_grid(box):
    """Where each pixel of an enlarged box is on the painting."""
    left, top, right, bottom = box
    x, y = ((np.arange((b - a) * FINE) + .5) / FINE + a - .5 for a, b in ((left, right), (top, bottom)))
    return np.meshgrid(x.astype(np.float32), y.astype(np.float32))


def taken(fine, box, x, y):
    """An enlarged box seen through a map: what each pixel shows is the painting at (`x`, `y`)."""
    at = lambda v, start: ((v - start + .5) * FINE - .5).astype(np.float32)
    return cv2.remap(fine, at(x, box[0]), at(y, box[1]), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


# The edge of each upper lid, the line under the eye, the fold over the lid, and how thick the lashes are when it is shut.
# Then his gaze: the iris and the opening it is seen through, how far it slides to the set, where the white ends on its
# left and begins on its right, and how much lower the eye is on that side. The far eye is seen edge on: it slides less.
NEAR_EYE = dict(
    box=(366, 172, 432, 210),
    lid=[(374, 195.6), (378, 194.4), (383, 193), (388, 191.9), (394, 191.2), (401, 191), (408, 191.2), (413, 191.9), (418, 193.2), (421, 194.8), (423.5, 196.4)],
    under=[(374, 196.4), (378, 197.1), (384, 198.2), (390, 198.9), (397, 199.4), (404, 199.7), (411, 199.6), (416, 199), (420, 198), (423.5, 197)],
    fold=[(366, 186), (378, 186), (386, 184.8), (392, 182.4), (398, 181.4), (408, 181.3), (416, 182), (419, 184), (421, 188), (424, 190), (432, 190)],
    shut=1.9,
    opening=[(388.1, 196.1), (389.1, 195.1), (390.9, 194.3), (394, 193.7), (399.5, 193.3), (406.5, 193.3), (411, 193.5), (414, 194.7), (417, 196.5), (419, 198.3), (414.5, 198.9),
             (407.5, 199.1), (399.5, 199), (393.5, 198.5), (390.1, 197.8)],
    iris=[(391.1, 192.3), (391, 194.5), (391.4, 196.5), (392.5, 198.5), (394.5, 199.7), (403.9, 199.7), (404.4, 198.5), (405.1, 196.1), (405.7, 193.7), (405.9, 192.3)],
    slides=(8.5, 0), whites=(391.4, 405.3), tilt=0)
FAR_EYE = dict(
    box=(458, 190, 494, 228),
    lid=[(465, 203.6), (468, 204.8), (473, 205.6), (479, 209), (483, 213), (487, 218.4)],
    under=[(465, 209), (470, 212.6), (475, 215.9), (480.5, 218.9), (484, 220.6), (487, 221.2)],
    fold=[(458, 200), (466, 200.5), (470, 199), (476, 199.5), (482, 203), (486, 210), (490, 217)],
    shut=2.,
    opening=[(470.1, 210.1), (473.5, 210.1), (477.5, 212.1), (479.7, 214.1), (480.7, 217.3), (478.8, 216.7), (476.5, 216), (474.1, 215.5), (471.9, 214.1), (470.4, 212.3)],
    iris=[(470.7, 209.5), (473.5, 209.1), (476.5, 210.9), (477.2, 212.9), (476.8, 216.1), (474.9, 216.5), (472.5, 215.1), (470.9, 212.9)],
    slides=(2.4, 1.2), whites=(471.2, 476.9), tilt=3.1)
# A piece of his cheek with nothing drawn on it: its grain is laid over the skin of a lid that comes down.
CHEEK = (372, 211, 438, 239)


def lid_skin(picture, skin, x, above, there, drawn_out):
    """The skin of a lid, drawn out over the eye: what was grain in it has become streaks. They are smoothed away beside its
    strokes of ink, and the grain of his cheek, at its own size, comes down with the edge (`above`: pixels over it)."""
    plain = smooth((grey(skin)[..., 0] - 92) / 26) * there
    smoothed = cv2.GaussianBlur(np.dstack([skin * channel(plain), plain]), (0, 0), sigmaX=3.2 * FINE, sigmaY=.8 * FINE)
    grain = enlarged(picture - soften(picture, 2.2), CHEEK)
    skin_again = smoothed[..., :3] / np.maximum(smoothed[..., 3:], .02) + taken(grain, CHEEK, x - x.min() + CHEEK[0], CHEEK[3] - above)
    return over(skin, skin_again, channel(plain * drawn_out))


def eye_shut(picture, form, shut):
    """One of his eyes, its lid down by `shut` of the way, from as he was painted to closed, with the skin that is on it."""
    box = form["box"]
    (x, y), fine = fine_grid(box), enlarged(picture, box)
    lid, under, fold = (along(x, form[part]) for part in ("lid", "under", "fold"))
    first, last = form["lid"][0][0], form["lid"][-1][0]
    between = ((x > first) & (x < last)).astype(np.float32)
    edge = lid + (under - lid + .3) * shut
    from_fold = fold + (y - fold) * np.maximum(lid - .4 - fold, .5) / np.maximum(edge - fold, .5)
    skin = taken(fine, box, x, np.where(y < fold, y, from_fold))
    skin = lid_skin(picture, skin, x, edge - y, (y > fold) * (y < edge + 1) * between, smooth(shut * 2))
    # It turns out of the light as it comes down.
    skin = skin * channel(1 - .1 * shut * smooth((y - fold) / np.maximum(edge - fold, 1)))
    out = over(fine, skin, channel(np.clip((edge - y) * FINE * .5 + .5, 0, 1) * (y > fold - 1) * between))
    thick = form["shut"] * np.clip(np.minimum((x - first + 1) / 7, (last + 1 - x) / 4), 0, 1)
    out = over(out, INK, channel(np.clip((thick * .5 - np.abs(y - edge)) * FINE * .5 + .5, 0, 1) * (x > first - 1) * (x < last + 1)))
    return reduced(out, box)


def eye_turned(picture, form, by):
    """One of his eyes, `by` of the way from where he was painted looking to the set. The iris goes over the white as it
    was painted, and the white that it leaves behind is that same one, turned over."""
    box = form["box"]
    left, top, right, bottom = box
    (x, y), fine = fine_grid(box), enlarged(picture, box)
    dx, dy = (by * far for far in form["slides"])

    def traced(points):
        on_fine = [((px - left + .5) * FINE - .5, (py - top + .5) * FINE - .5) for px, py in points]
        return area(((bottom - top) * FINE, (right - left) * FINE), on_fine, .3 * FINE)[..., 0]

    opening, iris = traced(form["opening"]), traced([(px + dx, py + dy) for px, py in form["iris"]])
    ends, begins = form["whites"]
    out = over(fine, taken(fine, box, ends + dx + begins - x, y + form["tilt"]), channel(opening * np.clip((ends + dx + 2 - x) * 2, 0, 1)))
    return reduced(over(out, taken(fine, box, x - dx, y - dy), channel(iris * opening)), box)


# ---------------------------------------------------------------- his brows and his jaw

def bent(picture, box, rise, open_by=0.):
    """A box of his face seen through a map that moves it down by `rise` pixels, wherever it says so. Where his lips are
    `open_by` pixels apart, the dark of his mouth is between them."""
    (x, y), fine = fine_grid(box), enlarged(picture, box)
    out = taken(fine, box, x, y - rise(x, y))
    if open_by:
        line, apart = along(x, LIPS), open_by * parted(x)
        out = over(out, (12, 14, 22), channel(np.clip((y - line) * 3 + 1.6, 0, 1) * np.clip((line + apart - y) * 2.5 + .5, 0, 1) * np.clip(apart * 3, 0, 1)))
    return reduced(out, box)


BROWS = (360, 146, 500, 206)
# The lower edge of each brow.
NEAR_BROW = [(360, 182), (369, 180.6), (375, 177.2), (380, 175.4), (385, 173.2), (390, 171.6), (400, 171.8), (405, 173.1), (410, 174.6), (415, 175.9), (420, 176.8), (425, 178.6),
             (430, 180.2), (435, 181.6), (441, 180), (450, 178)]
FAR_BROW = [(450, 190), (461, 189), (465, 189.3), (470, 190.8), (475, 192.6), (480, 194.2), (485, 195.4), (488, 197), (500, 205)]
JAW = (396, 250, 500, 356)
# Where his lips meet, under the teeth that show: these stay with the upper lip.
LIPS = [(396, 264), (425, 263.6), (429, 262.6), (434, 261.3), (440, 260.1), (446, 260), (450, 261.1), (455, 262.3), (460, 262.9), (464, 263.6), (468, 265.6), (472, 268.6), (478, 277), (500, 290)]


def parted(x):
    """How much his lips come apart: neither at the corner of his mouth, nor in front, where the smoke runs over them."""
    return smooth((x - 424) / 22) * (1 - smooth((x - 463) / 9))


def brows(by):
    """Both brows `by` pixels lower (less than 0: higher), each in one piece: what gives is the skin over and under them."""
    def rise(x, y):
        under = lambda brow: np.clip(1 - (y - along(x, brow) - .4) / 5.4, 0, 1)
        near = smooth((x - 360) / 16) * smooth((450 - x) / 16) * smooth((y - 148) / 12) * under(NEAR_BROW)
        far = smooth((x - 448) / 10) * smooth((499 - x) / 8) * smooth((y - 162) / 14) * under(FAR_BROW)
        return by * np.maximum(near, far * .9)
    return rise


def jaw(by):
    """His jaw `by` pixels lower. It turns about the joint by his ear: the chin goes down, the cheek is drawn after it."""
    def rise(x, y):
        line = along(x, LIPS)
        reach = smooth((x - 396) / 50) * smooth((500 - x) / 10)
        drawn = (1 - smooth((x - 424) / 22)) * smooth((y - line) / 34) + smooth((x - 463) / 9) * smooth((y - line + 6) / 12)
        # Inside the black under his beard nobody sees it stop.
        stops = smooth((along(x, [(396, 334), (420, 344), (440, 350), (470, 347), (488, 340), (500, 336)]) - y) / 14)
        return by * (parted(x) * np.clip((y - line) * FINE, 0, 1) + reach * drawn) * stops
    return rise


def add_face(sheet, clean):
    """Every state of his face beside the painted one, each only where it differs from it."""
    def add(name, state, box):
        # Against the painting enlarged and reduced as the state was: that alone changes every sharp edge a little.
        differs = np.abs(state - reduced(enlarged(clean, box), box)).max(2)
        cover = soften(cv2.dilate((differs > 4).astype(np.float32), np.ones((3, 3), np.float32)), .8)
        edge = np.zeros_like(cover)
        edge[1:-1, 1:-1] = 1
        sheet.add(name, state, channel(cover * edge).clip(0, 1), *box[:2])
    for side, form in (("near", NEAR_EYE), ("far", FAR_EYE)):
        for i in range(1, LIDS + 1):
            add(f"{side}Lid{i}", eye_shut(clean, form, i / LIDS), form["box"])
        for i in range(1, LOOKS + 1):
            add(f"{side}Look{i}", eye_turned(clean, form, i / LOOKS), form["box"])
    for i in range(1, JAWS + 1):
        add(f"jaw{i}", bent(clean, JAW, jaw(i * JAW_STEP), i * JAW_STEP), JAW)
    for name, by in BROW_STATES.items():
        add(name, bent(clean, BROWS, brows(by)), BROWS)


LIDS, LOOKS = 7, 3
JAWS, JAW_STEP = 3, .9
BROW_STATES = {"browsUp1": -1.1, "browsUp2": -2.2, "browsDown1": 1.}


# ---------------------------------------------------------------- what he breathes out, and the wall behind it

BREATH = [(462, 257.5), (470, 256.5), (480, 255), (489, 253), (499, 252), (506, 249.5), (516, 247), (527, 248), (534, 241), (545, 238), (551, 238), (552, 228),
          (560, 216), (570, 210), (584, 206), (600, 201), (624, 198), (660, 200), (690, 226), (700, 260), (690, 294), (660, 304), (630, 307), (604, 306),
          (580, 300), (562, 309), (550, 306), (540, 302), (530, 296), (520, 292), (503, 292), (493, 289), (484, 282.5), (476, 275), (469, 268.5), (462, 264.5)]
# The thread that rises from the ember and is lost in the cloud.
THREAD = [(512, 378), (503, 374), (501, 362), (506, 354), (514, 350), (514, 342), (520, 335), (532, 331), (533, 322), (540, 313), (550, 309), (560, 307), (564, 299),
          (572, 290), (588, 286), (606, 290), (608, 312), (598, 320), (585, 326), (584, 333), (586, 341), (582, 352), (572, 361), (552, 363), (540, 358), (538, 366),
          (534, 374), (529, 379), (524, 372), (517, 371)]
SMOKE = np.array((150, 177, 212), np.float32)


def behind_breath(plate):
    """The wall, and his cheek, where the breath and the thread of the ember hid them; and the room as far as it is uncovered."""
    hole = np.maximum(outline(BREATH, 1.5), outline(THREAD, 1.5))
    left, top, right, bottom = box = (486, 200, 700, 400)
    # Plain wall: neither the shade of his hair, nor the haze of the cloud, nor his hand.
    wall = (hole < .02) & (COLUMNS > 501) & (COLUMNS < 606) & (ROWS > 108) & (ROWS < 420)
    wall &= ~((COLUMNS < 534) & (ROWS < 252)) & ~((COLUMNS > 573) & (ROWS < 215)) & ~((COLUMNS < 560) & (ROWS > 352))
    _, light = run_in(plate, channel(hole), box, wall, soft=7)
    # Its scratches, but none so black that it would be known again, and some of them the other way round.
    drawing = plate - soften(plate, 7)
    drawing = np.where(drawing < 0, 11 * np.tanh(drawing / 11), drawing)
    both = np.concatenate([drawing, drawing[:, ::-1]], 1) + 128
    spots = [(536, 112, 576, 214), (536, 216, 552, 236), (2 * W - 576, 112, 2 * W - 536, 214)]
    grown = plate.copy()
    grown[top:bottom, left:right] = light + sewn(both, spots, bottom - top, right - left, block=26, lap=10, seed=3, tries=1400) - 128

    grown = over(grown, (12, 14, 14), area(SHAPE, [(489, 238), (499.5, 238), (499, 252), (497, 259), (494, 266), (490, 269)], .7))
    edge = [(492, 246), (490.5, 254), (488.6, 262), (487, 270), (486.6, 277), (487.5, 284)]
    cheek = area(SHAPE, [(460, 240), *edge, (486, 290), (460, 290)], .5)
    pores = np.zeros_like(plate)
    pores[235:295, 456:496] = sewn(plate - soften(plate, 7) + 128, [(340, 215, 392, 250)], 60, 40, block=20, lap=7, seed=2) - 128
    grown = over(grown, np.array((60, 116, 203), np.float32) + pores, cheek)
    grown = ink(grown, edge, 2.6, (14, 16, 18))
    # The corner of his lips, and apart from it the fold of his cheek.
    grown = ink(grown, [(462, 261.6), (466.5, 263), (469, 264.8)], 1.2, (20, 26, 44), .8)
    grown = ink(grown, [(473.5, 270), (477, 275.5), (478.6, 280)], 1.4, (20, 24, 40), .85)
    grown = over(plate, grown, channel(np.maximum(soften(hole, 1.2), hole)))
    # In the room, the far end of the painted breath stays: the cloud never goes far enough to uncover it.
    return grown, over(plate, grown, channel(smooth((640 - COLUMNS) / 36))), hole


def lifted(plate, behind, hole, smoke=SMOKE):
    """Smoke taken off what it was painted on: how much of it there is at each pixel, and its own colour."""
    toward = smoke - behind
    thick = ((plate - behind) * toward).sum(2) / np.maximum((toward ** 2).sum(2), 400)
    return np.clip((thick - .05) / .95, 0, 1) * smooth(soften(hole, .8) * 1.5 - .1)


def own_colour(plate, behind, thick, low=(92, 104, 120)):
    return ((plate - channel(1 - thick) * behind) / np.maximum(channel(thick), .25)).clip(low, (235, 240, 250))


# The breath as it was painted: where its middle is and half its height, from his lips to where the cloud takes it.
CONE = [(461, 261, 2), (470, 263, 6), (480, 266, 11), (490, 269, 15), (505, 270, 18), (520, 269, 20), (540, 268, 25), (560, 264, 34), (580, 260, 44), (600, 258, 52), (652, 256, 64)]
# It leaves his lips at `speed` pixels a second and is half as fast `slack` pixels farther. A second of it is `stretch` columns of the strip it is unrolled on.
FLOW = dict(speed=150, slack=300, stretch=130, high=144, beyond=1.35)


def since_lips(far):
    """Seconds the smoke has taken to come `far` pixels from his lips."""
    return (far + far ** 2 / (2 * FLOW["slack"])) / FLOW["speed"]


def unrolled(colour, thick, clear=500, lap=26):
    """The breath laid straight, by how long ago it left his lips: a strip that runs out of his mouth and never ends.

    It is the painted breath from where it is `clear` of his face, then the same smoke turned over and joined to itself,
    until it meets its own beginning. What is drawn across that join finds the first columns once more at the end.
    """
    far = np.linspace(0, CONE[-1][0] - CONE[0][0], 2000)
    wide = int(since_lips(far[-1]) * FLOW["stretch"])
    x = CONE[0][0] + np.interp((np.arange(wide) + .5) / FLOW["stretch"], since_lips(far), far).astype(np.float32)
    middle, half = along(x, [(a, b) for a, b, _ in CONE]), along(x, [(a, c) for a, _, c in CONE])
    v = ((np.arange(FLOW["high"]) + .5) / FLOW["high"] * 2 - 1)[:, None] * FLOW["beyond"]
    # No trace of the wall, and at the two sides of the strip the smoke ends in its own strokes.
    light = grey(colour)[..., 0]
    strokes = (soften(light, .8) - soften(light, 5)) / 40 + (soften(thick, 1.5) - soften(thick, 8)) * .7
    thick = np.clip((thick - .1) / .9, 0, 1)
    at = lambda picture: cv2.remap(picture.astype(np.float32), np.broadcast_to(x, (FLOW["high"], wide)).astype(np.float32), (middle + v * half).astype(np.float32), cv2.INTER_LINEAR)
    side = 1 - np.abs(v) / FLOW["beyond"]
    painted = at(np.dstack([colour * channel(thick), thick * 255])) * channel(smooth((side + at(strokes) * .5) / .36 - .1) * smooth(side / .08))
    start = int(np.searchsorted(x, clear))
    painted = painted[:, start:]
    ease = smooth(np.linspace(0, 1, lap))[None, :, None]
    strip = painted
    for part in (painted[::-1, lap:], painted[:, lap // 2:], painted[::-1]):
        strip = np.concatenate([strip[:, :-lap], strip[:, -lap:] * (1 - ease) + part[:, :lap] * ease, part[:, lap:]], 1)
    strip[:, :lap] = strip[:, -lap:] * (1 - ease) + strip[:, :lap] * ease
    strip = np.roll(strip[:, :-lap], start, 1)
    length = strip.shape[1]
    strip = np.concatenate([strip, strip[:, :8]], 1)
    cover = strip[..., 3:] / 255
    return strip[..., :3] / np.maximum(cover, .02), cover, length


def add_breath(sheet, plate, clean, hole):
    """What leaves his lips, and the thread of the ember, each on nothing."""
    thick = lifted(plate, clean, hole)
    # Over his cheek the smoke is what has more blue in it than skin has.
    skin = smooth((490 - COLUMNS) / 4)
    thick = thick * (1 - skin) + np.clip((plate[..., 0] - 62) / 96, 0, 1) * skin * outline(BREATH, .8)
    colour = own_colour(plate, clean, thick)
    colour = np.where(channel(skin) > .2, np.maximum(colour, (140, 160, 188)), colour)
    # The thread passes under the breath: it is the breath's above this line.
    of_thread = outline(THREAD, 1.5) * smooth((ROWS - along(COLUMNS, [(500, 292), (560, 305), (575, 303), (600, 304), (644, 306)])) / 8 + .5)
    strip, cover, length = unrolled(colour, thick * (1 - of_thread))
    sheet.pieces.append(("breath", strip, cover, 0, 0))
    thread = thick * of_thread * smooth((610 - COLUMNS) / 26)
    sheet.add("thread", colour, channel(np.where(thread > .012, thread, 0)), 0, 0)
    return length


# The thread of the ashtray, from where it clears the desk to where the cloud takes it.
ASH_THREAD = [(1017, 566), (1013, 548), (1018, 533), (1033, 522), (1040, 512), (1034, 503), (1025, 492), (1023, 476), (1028, 463), (1040, 457), (1050, 452),
              (1047, 440), (1049, 428), (1056, 417), (1070, 409), (1085, 402), (1112, 398), (1112, 410), (1096, 416), (1086, 424), (1082, 436), (1088, 448),
              (1087, 462), (1081, 474), (1085, 488), (1086, 505), (1082, 524), (1074, 524), (1068, 514), (1067, 528), (1058, 540), (1053, 552), (1054, 566)]


def behind_ash_thread(plate, hole):
    """The haze over the desk runs in from all round the thread. The planks of the desk run level: each row of them is
    carried across from its two sides."""
    left, top, right, bottom = box = (1000, 386, 1124, 572)
    mug = (COLUMNS > 1087) & (ROWS > 474)
    _, haze = run_in(plate, channel(hole), box, (hole < .02) & ~mug & (ROWS < 536), soft=2.5)
    planks = cv2.GaussianBlur(plate, (0, 0), sigmaX=4, sigmaY=.8)
    for y in range(526, 569):
        hidden = np.nonzero(hole[y] > .02)[0]
        first, last = hidden[0] - 3, hidden[-1] + 3
        share = ((np.arange(first, last + 1) - first) / (last - first))[:, None]
        planks[y, first:last + 1] = planks[y, first] * (1 - share) + planks[y, last] * share
    grown = plate.copy()
    place = np.s_[top:bottom, left:right]
    grown[place] = over(haze, planks[place], channel(smooth((ROWS[place] - 526) / 12)))
    grown[place] += sewn(plate - soften(plate, 6) + 128, [(1092, 430, 1122, 474), (1004, 425, 1046, 452)], bottom - top, right - left, block=22, lap=8, seed=3) - 128
    return over(plate, grown, channel(hole))


def add_ash_thread(sheet, plate):
    hole = outline(ASH_THREAD, 2)
    behind = behind_ash_thread(plate, hole)
    thick = lifted(plate, behind, hole, np.array((128, 158, 196), np.float32))
    # It holds to the desk at its foot and is gone into the haze at its top.
    held = smooth((568 - ROWS) / 16) * smooth((ROWS - 400) / 18)
    thick = thick * held
    sheet.add("ashThread", own_colour(plate, behind, thick, (70, 84, 100)), channel(np.where(thick > .012, thick, 0)), 0, 0)
    return over(plate, behind, channel(held))


# ---------------------------------------------------------------- his arm

# The joint, the hand, the cuff, the sleeve to the foot of the picture: down the middle of the ink on the right, down the outside of it on the left.
ARM = [(511, 376), (517, 370.5), (524, 372), (530.5, 378.5), (534.5, 387), (544, 397), (554.5, 409), (562.5, 418.3), (574, 417.6), (590, 418.2), (602.5, 419.2), (608, 422),
       (617, 432), (629, 445.5), (640, 455), (646, 459), (652, 463.5), (655.8, 472), (656, 485), (656.6, 500), (658.8, 515), (661.8, 530), (664.8, 545), (666.2, 556),
       (670.8, 563.5), (675.8, 573), (680.5, 582), (684.6, 590), (689, 595), (700, 596), (711, 601), (721, 608), (727, 616), (730, 628), (734, 641.5), (742, 647),
       (751, 653), (759, 660), (760, 672), (763, 685), (771, 690), (781, 696), (787, 704), (794, 722), (799, 740), (800, 750), (797, 766), (797, 800), (722, 800),
       (719, 788), (714, 776), (710, 770), (705.7, 764), (701.7, 758), (697.7, 752), (690.7, 746), (684, 742.5), (676, 740.5), (668, 738.5), (664.7, 734), (659, 728),
       (652.7, 722), (648.7, 716), (643.7, 710), (639.7, 704), (634.7, 698), (630.7, 692), (628, 686), (625, 680), (622, 674), (619, 668), (616.7, 662), (614, 656),
       (612.5, 650), (613, 644), (611.3, 638), (610.5, 632), (613, 626), (616.3, 620), (619, 614), (622.3, 608), (622, 602), (617.7, 596), (609.7, 590), (603.7, 584),
       (595.7, 578), (590.7, 572), (586.7, 566), (582.7, 560), (580.3, 554), (577, 548), (574.5, 542), (574.5, 535.5), (570, 537.5), (564, 537.5), (558.5, 534),
       (556.5, 528), (556.5, 520), (556, 512), (555, 503), (552.5, 498.5), (546, 503.5), (537, 504.3), (532, 502.3), (529.7, 498), (529.7, 490), (535, 478), (540, 467),
       (542.5, 461.5), (541.7, 455), (541.7, 449.5), (533.5, 449.5), (527.5, 442.5), (526.5, 435.5), (534, 430.5), (544, 426.5), (541, 423.5),
       (533, 414.5), (524, 404.5), (515, 394.5), (510.5, 388), (509.5, 381)]
ARM_REACH = 16
# Down the middle of the arm: on its left is his jacket, whose own strokes touch the outline.
ARM_MIDDLE = [(380, 522), (425, 560), (470, 596), (560, 625), (600, 652), (700, 690), (800, 765)]
# The joint and the end of his first finger: behind these there is nothing but wall.
OVER_WALL = [(505, 368), (530, 368), (566, 412), (562, 440), (546, 459), (528, 459), (516, 440), (516, 410)]
# The tip of his third finger is over the facing of his jacket, whose strokes run down and a little to the right.
OVER_FACING = [(556, 522), (571, 522), (576, 536), (568, 543), (559, 539)]


def arm_mask(plate):
    """His arm as far as the outside of its ink, which is not as wide everywhere."""
    inside = outline(ARM, .55)
    def within(pixels):
        disc = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * pixels + 1,) * 2)
        return soften(cv2.dilate((inside > .5).astype(np.float32), disc), .8)
    near = np.where(COLUMNS < along(ROWS, ARM_MIDDLE), within(1), within(4))
    black = np.clip((52 - soften(plate, .5).mean(2)) / 20, 0, 1)
    return np.maximum(inside, black * near)


def folded_under(picture, shape, reach):
    """What a shape uncovers when it moves by less than `reach`: whatever is beside its outline, folded back under it.
    With it, where it is to be laid."""
    inside = cv2.dilate((shape > .04).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    depth, label = cv2.distanceTransformWithLabels(inside.astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    outside = np.argwhere(~inside)
    owner = np.zeros(label.max() + 1, np.int64)
    owner[label[~inside]] = np.arange(len(outside))
    edge = outside[owner[label]].astype(np.float32)
    # Neighbours do not fold about the same point: their folds are evened out, or its lines would come back as hair.
    edge = np.where(channel(inside) > 0, soften(edge, 2), edge)
    folded = cv2.remap(picture, 2 * edge[..., 1] - COLUMNS, 2 * edge[..., 0] - ROWS, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    # The farther in, the less sure: its lines are let go of.
    return over(folded, soften(folded, 2.5), channel(smooth(depth / reach))), channel(inside * smooth((reach + 5 - depth) / 5))


def behind_arm(picture, arm):
    folded, there = folded_under(picture, arm, ARM_REACH)
    # The collar stands close by, and would be folded back on the wall: the wall a little higher up is taken instead.
    folded = over(folded, np.roll(picture, (52, -24), (0, 1)), area(SHAPE, OVER_WALL, 2))
    folded = over(folded, np.roll(folded, (-22, -10), (0, 1)), area(SHAPE, OVER_FACING, 2))
    return over(picture, folded, there)


# The tips of two leaves that hang over his hair. What his head is cut out of must not have them, or they would go with it.
TIPS = [[(264, 112), (264.5, 118), (264, 125), (263, 130), (260, 134.5), (259.5, 137), (264, 136), (267, 132.5), (269, 127), (271, 121), (274, 112)],
        [(209, 168), (210, 174), (210, 181), (208.5, 185.5), (205, 189.5), (205.5, 191), (210.5, 189), (213, 185), (215, 180), (218.5, 174), (220, 168)]]


def without_tips(picture):
    for tip in TIPS:
        picture = over(picture, *folded_under(picture, outline(tip, .6), 8))
    return picture


# ---------------------------------------------------------------- the pieces that are the painting itself

# His head with a hand's breadth of what is round it, which goes along with it; and under his jaw, the neck, which does not.
HEAD = [(492, 352), (501, 330), (500, 300), (499, 268), (508, 260), (526, 258), (533, 242), (547, 230), (550, 200), (545, 160), (544, 130), (530, 106), (506, 98),
        (499, 90), (490, 70), (470, 60), (445, 60), (432, 58), (420, 47), (395, 45), (370, 51), (350, 63), (333, 75), (320, 91), (300, 93), (285, 105), (274, 121),
        (262, 128), (252, 111), (242, 116), (242, 140), (238, 151), (220, 158), (211, 176), (207, 196), (209, 216), (203, 234), (204, 262), (212, 285), (222, 306),
        (236, 327), (254, 347), (276, 358), (300, 356), (340, 360), (420, 372), (455, 366)]
NECK = [(290, 400), (300, 352), (303, 330), (306, 302), (311, 284), (326, 280), (330, 296), (334, 312), (345, 318.5), (360, 324), (380, 329), (400, 336), (420, 344.5),
        (440, 349), (460, 346.5), (474, 341.5), (486, 334), (496, 328), (520, 340), (520, 400)]
CHEST = [(26, 600), (32, 578), (40, 545), (50, 505), (68, 476), (88, 448), (113, 428), (153, 407), (198, 388), (220, 376), (236, 350), (262, 347), (288, 347),
         (296, 312), (330, 300), (440, 322), (453, 346), (452, 372), (472, 391), (506, 419), (538, 439), (544, 470), (562, 490), (592, 512), (627, 545), (652, 600)]
# Locks that hang free of his head, each with a strip of the wall round it: it comes in from `root` (a place across for every height), in `wide` pixels.
LOCKS = {
    "lockFront": dict(inside=[(474, 116), (500, 104), (530, 110), (545, 132), (547, 165), (550, 200), (547, 230), (532, 242), (525, 257), (505, 258), (494, 246), (497, 215), (496, 170), (486, 140)],
                      root=[(100, 478), (130, 484), (160, 496), (200, 498), (258, 497)], wide=14),
    "lockBack": dict(inside=[(300, 160), (262, 128), (252, 111), (242, 116), (242, 140), (238, 151), (220, 158), (211, 176), (207, 196), (209, 216), (203, 234), (204, 262), (212, 285), (222, 306),
                             (236, 327), (254, 347), (272, 354), (284, 330), (280, 280), (290, 220)],
                     root=[(110, 262), (150, 268), (200, 268), (260, 262), (350, 276)], wide=-26),
}
# Leaves of the plant, each from its stalk.
LEAVES = {
    "leafLow": [(244, 75), (250, 66), (262, 65), (273, 72), (279, 90), (278, 105), (273, 122), (269, 132), (264, 137.5), (258, 138), (260, 129), (260, 118), (256, 108), (248, 95)],
    "leafMiddle": [(183, 135), (191, 126), (203, 121), (212, 122), (219, 136), (223, 155), (221, 172), (217, 181), (211, 191), (203, 193), (206, 183), (206, 175), (200, 165), (191, 152), (184, 145)],
    "leafHigh": [(80, 86), (88, 81), (100, 84), (106, 86), (116, 80), (126, 83), (131, 94), (127, 108), (116, 124), (109, 142), (104, 141), (98, 118), (86, 104)],
}
# The cloud: all of it that is free of the lamp and of the woodwork, then its billows, the farthest first.
CLOUD = [(604, 128), (622, 122), (640, 100), (672, 90), (706, 92), (728, 104), (752, 92), (790, 50), (800, -30), (1054, -30), (1070, 40), (1058, 100), (1062, 160), (1090, 196),
         (1170, 210), (1206, 250), (1208, 330), (1200, 392), (1120, 408), (1030, 396), (985, 376), (944, 384), (932, 438), (902, 446), (850, 434), (808, 420), (782, 404),
         (774, 380), (770, 350), (758, 326), (740, 316), (700, 314), (664, 304), (640, 308), (604, 312), (572, 308), (560, 262), (560, 236), (600, 206), (650, 200), (600, 180), (586, 158)]
BILLOWS = {
    "billowH": [(1002, 150), (985, 110), (1000, 70), (1040, 52), (1070, 56), (1080, 80), (1078, 130), (1080, 165), (1060, 176), (1020, 172)],
    "billowG": [(918, 110), (914, 76), (926, 50), (950, 34), (985, 28), (1010, 40), (1004, 80), (986, 120), (960, 140), (935, 130)],
    "billowE": [(752, 112), (748, 84), (770, 58), (806, 42), (850, 44), (880, 60), (890, 90), (870, 112), (820, 118), (780, 120)],
    "billowC": [(584, 160), (582, 140), (596, 126), (622, 126), (640, 100), (676, 86), (712, 92), (742, 104), (770, 110), (776, 140), (748, 170), (716, 190), (676, 192), (640, 182), (606, 178)],
    "billowF": [(842, 140), (850, 116), (884, 102), (924, 106), (950, 124), (944, 150), (908, 166), (866, 168)],
    "billowI": [(960, 210), (975, 186), (1010, 170), (1040, 172), (1064, 190), (1060, 222), (1020, 236), (978, 236)],
    "billowK": [(1030, 300), (1020, 262), (1036, 226), (1064, 198), (1104, 182), (1150, 188), (1188, 204), (1204, 232), (1196, 262), (1150, 276), (1090, 284)],
    "billowL": [(980, 344), (984, 306), (1010, 276), (1050, 260), (1096, 262), (1136, 284), (1154, 318), (1140, 350), (1080, 360), (1020, 362)],
    "billowM": [(806, 432), (816, 404), (852, 384), (880, 350), (886, 306), (910, 296), (936, 318), (944, 352), (926, 392), (900, 424), (850, 440)],
    "billowN": [(784, 350), (792, 326), (816, 312), (850, 318), (868, 346), (858, 382), (826, 394), (798, 382)],
    "billowJ": [(868, 330), (872, 286), (892, 246), (930, 226), (974, 226), (1002, 246), (1004, 286), (980, 320), (940, 344), (896, 350)],
    "billowD": [(744, 226), (752, 186), (776, 154), (816, 136), (858, 142), (888, 168), (896, 210), (880, 250), (840, 268), (796, 262), (764, 250)],
    "billowB": [(648, 284), (660, 254), (690, 228), (724, 224), (756, 240), (764, 268), (744, 292), (700, 302), (664, 300)],
    "billowA": [(556, 262), (566, 232), (592, 212), (628, 203), (662, 212), (684, 234), (690, 262), (668, 284), (628, 294), (588, 292)],
}


def add_masks(sheet, cut, plate):
    """The masks the game cuts the painting along. What is soft is kept small; the arm has a hard edge and is not."""
    def add(name, mask, small=4):
        mask = np.where(mask > .01, mask, 0)
        rows, columns = np.nonzero(mask)
        left, top = (int(v) // small * small for v in (columns.min(), rows.min()))
        right, bottom = (-(-(int(v) + 1) // small) * small for v in (columns.max(), rows.max()))
        mask = np.pad(mask, ((0, small), (0, small)))[top:bottom, left:right]
        little = cv2.resize(mask, None, fx=1 / small, fy=1 / small, interpolation=cv2.INTER_AREA) if small > 1 else mask
        sheet.pieces.append((name, np.zeros((*little.shape, 3), np.float32), channel(little), left, top))
        if small > 1:
            sheet.fine[name] = 1 / small
        cut.pieces.append((name, np.zeros((bottom - top, right - left, 3), np.float32), channel(mask), left, top))

    add("chest", smooth((outline(CHEST, 4) - .1) / .7) * smooth((586 - ROWS) / 60))
    add("head", smooth((outline(HEAD, 4) - .1) / .7) * (1 - outline(NECK, 1.6)), 2)
    for name, lock in LOCKS.items():
        add(name, smooth((outline(lock["inside"], 2.5) - .1) / .7) * smooth((COLUMNS - along(ROWS, lock["root"])) / lock["wide"]), 2)
    add("arm", arm_mask(plate), 1)
    for name, leaf in LEAVES.items():
        add(name, smooth((outline(leaf, 1.6) - .1) / .7), 2)
    # Where the breath no longer comes, the cloud ends in strokes and not in a curve.
    light = grey(plate)[..., 0]
    strokes = (soften(light, 1.2) - soften(light, 9)) / 30 * smooth((660 - COLUMNS) / 60)
    add("cloud", smooth((outline(CLOUD, 9) + strokes * .6 - .35) / .6) * (outline(CLOUD, 9) > .04))
    for name, billow in BILLOWS.items():
        add(name, smooth((outline(billow, 10) + strokes * .6 - .12) / .76) * (outline(billow, 10) > .03))


def add_lamp(sheet, plate):
    """The light the lamp throws on its shade and on the smoke, to be laid over it again as light: soft, so kept small."""
    far = np.hypot((COLUMNS - 1198) / 190, (ROWS - 150) / 150)
    bulb = soften(plate * channel(smooth(1 - far) * smooth((grey(plate)[..., 0] - 90) / 90)), 3)
    rows, columns = np.nonzero(bulb.max(2) > 6)
    left, top, right, bottom = (int(v) // 4 * 4 for v in (columns.min(), rows.min(), columns.max() + 4, rows.max() + 4))
    little = cv2.resize(bulb[top:bottom, left:right], None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA)
    strength = little.max(2, keepdims=True) / 255
    sheet.pieces.append(("lamp", little / np.maximum(strength, 1e-3), strength, left, top))
    sheet.fine["lamp"] = .25


# ----------------------------------------------------------------

def patch(sheet, name, picture, plate):
    """Where a grown picture differs from the painting, to be laid over it once."""
    differs = np.abs(picture - plate).max(2)
    cover = soften(cv2.dilate((differs > 1.5).astype(np.float32), np.ones((3, 3), np.float32)), .8)
    count, label, stats, _ = cv2.connectedComponentsWithStats((cover > .02).astype(np.uint8))
    large = np.isin(label, [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] > 60])
    sheet.add(name, picture, channel(cover * large), 0, 0)


def main():
    plate = read(PLATE)
    sheet, cut = Sheet(1024), Sheet(1280)
    wall, room, hole = behind_breath(plate)
    patch(sheet, "wall", room, plate)
    patch(sheet, "tips", without_tips(plate), plate)
    patch(sheet, "haze", add_ash_thread(sheet, plate), plate)
    behind = behind_arm(room, arm_mask(plate))
    patch(sheet, "underArm", behind, room)
    add_glass(sheet, behind)
    length = add_breath(sheet, plate, wall, hole)
    add_face(sheet, wall)
    add_lamp(sheet, plate)
    add_masks(sheet, cut, plate)
    _, alpha, places = cut.packed()
    pixels, cover, _ = published("intro_smoke", sheet, LAYOUT, part="pieces", quality=88,
                                 more={"cut": places, "cutSize": [alpha.shape[1], alpha.shape[0]], "screen": [SCREEN["left"], SCREEN["bottom"], SCREEN["wide"]],
                                       "cone": [list(point) for point in CONE], "flow": {**FLOW, "length": length}})
    if "--look" in sys.argv:
        folder = sys.argv[sys.argv.index("--look") + 1]
        look(folder, "sheet", over(np.full_like(pixels, 128), pixels, cover))
        look(folder, "clean", behind)


if __name__ == "__main__":
    main()
