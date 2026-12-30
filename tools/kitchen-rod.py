"""The kitchen once the curtain rod is down, by day and at night: the one state of the work that had no painting.

    uv run --with numpy --with pillow --with opencv-contrib-python-headless python tools/kitchen-rod.py

Writes src/assets/epic-kitchen-rig-rod.webp and src/assets/epic-kitchen-night-rig-rod.webp, between the painting where
the bottle is strapped on the stove and the one where the lance lies across it (art/raw/epic-kitchen-rig-bottle.png and
art/raw/epic-kitchen-rig-lance.png, and their night twins; the two of a pair agree to a third of a pixel). It is the
first one, with the bare window and the lace on the chair taken from the second. The rod is the bar of the lance, where
the lance will lie, without its burner and its hose: what they hid of it is its own iron, further along. The night
painting never showed its ball end: it is the day's, brought to the iron of the night.
"""
import numpy as np

from retouch import ASSETS, RAW, area, ink, over, read, resized, save, shifted

# The rows of the large painting the game shows, and the size it ships them at.
ROWS, SHIPPED = (188, 836), (1280, 540)
# What the curtain covered, with the catch of the left casement that came out from under it; the seat, and the lace on it.
WINDOW = [(471, 322), (604, 330), (700, 338), (706, 352), (690, 380), (672, 412), (660, 424), (471, 424)]
CHAIR = [(884, 716), (886, 702), (904, 690), (926, 680), (940, 668), (966, 663), (992, 664), (1008, 672), (1028, 676), (1056, 690), (1062, 704), (1070, 718), (1069, 738),
         (1000, 750), (977, 754), (968, 764), (955, 764), (943, 752), (915, 744), (888, 728)]
# The rod, from its open end to its ball; the bar's iron is clean between the wire of the burner and the hose.
ENDS, BALL = (1019, 1387), (1400., 497.2, 11.6)
CLEAN = {"": (1046, 1342), "-night": (1016, 1330)}
# The upper and the lower edge of the bar at the left end, and how much each drops over a pixel.
EDGES = {"": ((490.2, .0066), (500.7, .0072)), "-night": ((487.3, .0110), (498.8, .0086))}
STOVE_TOP = [(1137, 498), (1160, 480), (1345, 480), (1348, 492), (1332, 518), (1137, 518)]


def bar(lance, night):
    """The iron of the bar along the whole rod, and its shape."""
    height, width = lance.shape[:2]
    first, last = CLEAN[night]
    (top, top_drop), (low, low_drop) = EDGES[night]
    at_top, at_low = (lambda x: top + (x - 1019) * top_drop), (lambda x: low + (x - 1019) * low_drop)
    out = lance.copy()
    span = last - first
    for x in range(ENDS[0] - 2, ENDS[1] + 3):
        if first <= x <= last:
            continue
        # Back and forth over the clean length: no join shows.
        u = (x - first) % (2 * span)
        source = first + (u if u <= span else 2 * span - u)
        drop = at_top(x) - at_top(source)
        rows = np.arange(480, 512)
        out[rows, x] = np.stack([np.interp(rows - drop, np.arange(height), lance[:, source, c]) for c in range(3)], -1)
    edge = [(x, at_top(x)) for x in (ENDS[0] + 1, ENDS[1])] + [(x, at_low(x)) for x in (ENDS[1], ENDS[0] + 1)]
    return out, area(lance.shape[:2], [(ENDS[0], at_top(1019) + 2), *edge, (ENDS[0], at_low(1019) - 2)], .35), at_top, at_low


def rod_down(night=""):
    before, after = (read(RAW / f"epic-kitchen{night}-rig-{state}.png") for state in ("bottle", "lance"))
    shape = before.shape[:2]
    out = over(before, after, area(shape, WINDOW, 1.5))
    out = over(out, after, area(shape, CHAIR, 1.5))
    iron, body, at_top, at_low = bar(after, night)
    # The ball and its collar, from the day's painting: the hose hides them on their left at night.
    x, y, r = BALL
    turns = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    ball = area(shape, [(x + r * np.cos(a), y + r * np.sin(a)) for a in turns], .35)
    neck = area(shape, [(1384, 491.5), (1392, 490.5), (1392, 504.5), (1384, 503.5)], .35)
    day = read(RAW / "epic-kitchen-rig-lance.png")
    if night:
        # The same iron under the other light: its darkest and its brightest, one onto the other.
        clean = [picture[489:501, 1100:1130].reshape(-1, 3) for picture in (day, after)]
        low, high = (np.stack([np.percentile(c, q, axis=0) for c in clean]) for q in (10, 90))
        day = (day - low[0]) / (high[0] - low[0]) * (high[1] - low[1]) + low[1]
        day = np.clip(day, 4, None)
    end = np.maximum(ball, neck)
    lying = np.maximum(body, end)
    out = out * (1 - .5 * shifted(lying, 1.5, 5, 2.2) * area(shape, STOVE_TOP, 1))
    out = over(out, iron, body)
    out = over(out, day, end)
    # Its open end, and the ring where the ball is screwed on.
    left, right = ENDS
    out = ink(out, [(left + .4, at_top(left) + 1.6), (left - .2, (at_top(left) + at_low(left)) / 2), (left + .4, at_low(left) - 1.6)], 1.3)
    return ink(out, [(right - 2.2, at_top(right) + .2), (right - 2.2, at_low(right) - .2)], 1.2, strength=.85)


if __name__ == "__main__":
    for night in ("", "-night"):
        save(ASSETS / f"epic-kitchen{night}-rig-rod.webp", resized(rod_down(night)[slice(*ROWS)], *SHIPPED), 88)
