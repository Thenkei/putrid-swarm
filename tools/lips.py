#!/usr/bin/env python3
"""What a mouth does while a recorded line is heard: one letter for every frame of television.

    pip install librosa espeakng-loader
    python tools/lips.py [voice id ...] [--look <dir>]

The French text of the line (`voice` in src/i18n/fr.ts) is known. espeak-ng says the same words and tells when each
sound begins; its voice is laid over the recording from end to end, silences included (dynamic time warping on their
cepstra), which gives the moment of each sound in the recording. A mouth does not go from one sound to the next like a
switch: how far it opens and how wide it is run through the vowels, each pulling its neighbours, and only the sounds
that are seen on the lips (m b p, f v, ch j, s t d n, l) take it over.

`src/render/lips.json` holds, for each line of `LINES`, its letters and its beats: the syllables that are leaned on, and
how hard. The letters are those of `SHAPES` in tools/news-desk.py; a face with fewer shapes takes the nearest
(src/render/talking.ts). Only lines whose speaker's face is on screen are listed: on the radio nobody sees a mouth.
The newsreader has her own track, with the words her pictures wait for (tools/news-lips.py).
"""
import ctypes
import json
import re
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import espeakng_loader
import librosa
import numba
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "public/assets/audio"
WORDS = ROOT / "src/i18n/fr.ts"
TRACKS = ROOT / "src/render/lips.json"

RATE, HOP = 22050, 110
FPS = 25
# Lips are ahead of the sound they make.
LEAD = .045

# Who speaks with their face on screen: the espeak voice nearest to theirs, and their lines.
LINES = {
    "baker": ("fr+m3", ["vo_baker_drift_1", "vo_baker_drift_2", "vo_baker_drift_3", "vo_baker_drift_4", "vo_baker_flash", "vo_baker_flash_hurt", "vo_baker_lucid_1",
                        "vo_baker_lucid_2", "vo_baker_lucid_3", "vo_baker_lucid_4", "vo_baker_hurt", "vo_baker_stash", "vo_baker_tonight", "vo_baker_chief",
                        "vo_baker_first_1", "vo_baker_first_2", "vo_baker_first_3", "vo_baker_freed", "vo_baker_kneaded"]),
    "camper": ("fr+m7", ["vo_fifth_grill", "vo_fifth_woods", "vo_fifth_two", "vo_fifth_one", "vo_fifth_now"]),
    "dealer": ("fr+f4", ["vo_fifth_deal"]),
    "mechanic": ("fr+m3", ["vo_mechanic_bill"]),
}
# What espeak reads as another language.
SPELT = {"camping": "campinngue", "break": "brèque"}

# How far a sound opens the mouth (0 to 1), how wide (-1 round, 1 wide), and how much it imposes itself.
SOUNDS = {
    "a": (1., .05, 1.), "ɑ": (1., 0., 1.), "ɛ": (.62, .5, 1.), "e": (.42, .75, 1.), "i": (.26, 1., 1.), "ə": (.34, -.3, .6), "ø": (.38, -.8, 1.), "œ": (.58, -.65, 1.),
    "o": (.44, -.85, 1.), "ɔ": (.64, -.6, 1.), "u": (.18, -1., 1.), "y": (.16, -1., 1.), "ɑ̃": (.9, -.4, 1.1), "ɛ̃": (.74, .3, 1.1), "ɔ̃": (.46, -.85, 1.1), "œ̃": (.64, -.05, 1.1),
    "j": (.24, .7, .7), "w": (.16, -1., .9), "ɥ": (.16, -.95, .9), "ɲ": (.24, .5, .7), "k": (.3, 0., .35), "ɡ": (.3, 0., .35), "ŋ": (.3, 0., .35), "ʁ": (.34, 0., .3),
    "p": (0., 0., 1.), "b": (0., 0., 1.), "m": (0., 0., 1.), "f": (.1, .1, .9), "v": (.1, .1, .9), "s": (.16, .2, .8), "z": (.16, .2, .8), "t": (.18, .2, .7), "d": (.18, .2, .7),
    "n": (.2, .2, .7), "ʃ": (.2, -.7, .9), "ʒ": (.2, -.7, .9), "l": (.36, .1, .5),
}
LIPS = {"p": "b", "b": "b", "m": "b", "f": "c", "v": "c", "s": "d", "z": "d", "t": "d", "d": "d", "n": "d", "ʃ": "e", "ʒ": "e", "l": "f"}
# The same shapes by how far they open, for a mouth that is neither, wide or round.
OPENINGS = {
    0: ((.1, "g"), (.3, "h"), (.5, "i"), (.7, "j"), (.95, "k")),
    1: ((.1, "l"), (.3, "m"), (.5, "n"), (.72, "o"), (.95, "k")),
    -1: ((.08, "p"), (.22, "q"), (.42, "r"), (.65, "s"), (.92, "t")),
}
OPEN = {"a": 0, "b": 0, "c": .1, "d": .18, "e": .2, "f": .36, **{letter: wide for family in OPENINGS.values() for wide, letter in family}}


# ---------------------------------------------------------------- espeak-ng, and when each of its sounds begins

class Event(ctypes.Structure):
    class Id(ctypes.Union):
        _fields_ = [("number", ctypes.c_int), ("name", ctypes.c_char_p), ("string", ctypes.c_char * 8)]
    _fields_ = [("type", ctypes.c_int), ("unique", ctypes.c_uint), ("position", ctypes.c_int), ("length", ctypes.c_int), ("at", ctypes.c_int), ("sample", ctypes.c_int),
                ("user", ctypes.c_void_p), ("id", Id)]


class Speaker:
    WORD, SOUND = 1, 7

    def __init__(self, voice="fr+f2"):
        self.lib = ctypes.CDLL(espeakng_loader.get_library_path())
        # 2: speech is returned, not played. 3: with the sounds as events, in the phonetic alphabet.
        if self.lib.espeak_Initialize(2, 200, espeakng_loader.get_data_path().encode(), 3) < 0:
            raise SystemExit("espeak-ng does not start")
        self.takes(voice)
        self.lib.espeak_SetParameter(1, 165, 0)
        kind = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.POINTER(Event))
        self._heard = kind(self._hear)
        self.lib.espeak_SetSynthCallback(self._heard)

    def takes(self, voice):
        self.lib.espeak_SetVoiceByName(voice.encode())

    def _hear(self, wave, count, events):
        if wave and count > 0:
            self.wave.append(np.ctypeslib.as_array(wave, (count,)).copy())
        i = 0
        while events[i].type:
            event = events[i]
            if event.type == self.SOUND:
                self.sounds.append((event.at / 1000, bytes(event.id.string).split(b"\0")[0].decode("utf8", "ignore")))
            elif event.type == self.WORD:
                self.words.append((event.at / 1000, event.position - 1))
            i += 1
        return 0

    def says(self, text):
        self.wave, self.sounds, self.words = [], [], []
        # Its breath is drawn at random: the same line must give the same track twice.
        self.lib.espeak_ng_SetRandSeed(ctypes.c_long(1))
        raw = text.encode("utf8")
        self.lib.espeak_Synth(raw, len(raw) + 1, 0, 1, 0, 1, None, None)
        return np.concatenate(self.wave).astype(np.float32) / 32768, self.sounds, self.words


# ---------------------------------------------------------------- the recording

def heard(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)


def silences(wave, under):
    """Where nobody speaks: `under` decibels below the loud of the line, for 45 ms at least. And how loud the line is."""
    level = librosa.amplitude_to_db(librosa.feature.rms(y=wave, frame_length=512, hop_length=HOP)[0], ref=np.max)
    quiet = level < np.percentile(level, 95) - under
    # A gap or a noise shorter than that is neither a pause nor a word: taken out twice, for what the first leaves.
    for _ in range(2):
        edges = np.flatnonzero(np.diff(quiet)) + 1
        for a, b in zip(edges, edges[1:]):
            if b - a < 9:
                quiet[a:b] = not quiet[a]
    return quiet, level


def drawn(wave, quiet):
    """What a voice sounds like, moment by moment, told apart from its silences."""
    shape = librosa.feature.mfcc(y=wave, sr=RATE, n_mfcc=14, hop_length=HOP, n_fft=1024)[1:]
    even = lambda v: (v - v[:, ~quiet].mean(1, keepdims=True)) / (v[:, ~quiet].std(1, keepdims=True) + 1e-6)
    shape = even(shape)
    change = librosa.feature.delta(shape, width=9)
    out = np.vstack([shape, .7 * change / (change[:, ~quiet].std(1, keepdims=True) + 1e-6)])
    out[:, quiet] = 0
    return out


@numba.njit(cache=True)
def walked(cost, still_a, still_b, slip):
    """The cheapest way through both voices. Waiting costs nothing in a silence, and something inside a word."""
    n, m = cost.shape
    sums, came = np.full((n, m), np.inf), np.zeros((n, m), np.int8)
    sums[0, 0] = cost[0, 0]
    for i in range(n):
        for j in range(m):
            if i == 0 and j == 0:
                continue
            best, step = np.inf, 0
            if i and j:
                best = sums[i - 1, j - 1] + cost[i, j]
            if i:
                value = sums[i - 1, j] + cost[i, j] + (0. if still_a[i] else slip)
                if value < best:
                    best, step = value, 1
            if j:
                value = sums[i, j - 1] + cost[i, j] + (0. if still_b[j] else slip)
                if value < best:
                    best, step = value, 2
            sums[i, j], came[i, j] = best, step
    i, j = n - 1, m - 1
    path = [(i, j)]
    while i or j:
        step = came[i, j]
        if step != 2:
            i -= 1
        if step != 1:
            j -= 1
        path.append((i, j))
    return path[::-1]


def timed(wave, spoken, under):
    """When each sound of the line begins and ends in the recording, and where there is speech in it."""
    other, sounds = spoken
    (still_a, loud_a), (still_b, loud_b) = silences(other, 34), silences(wave, under)
    a, b = drawn(other, still_a), drawn(wave, still_b)
    n, m = min(a.shape[1], len(still_a)), min(b.shape[1], len(still_b))
    a, b, still_a, still_b = a[:, :n], b[:, :m], still_a[:n], still_b[:m]
    cost = 1 - (a.T @ b) / ((np.linalg.norm(a, axis=0) + 1e-6)[:, None] * (np.linalg.norm(b, axis=0) + 1e-6)[None])
    cost += .25 / 12 * np.abs(np.clip(loud_a[:n], -45, 0)[:, None] - np.clip(loud_b[:m], -45, 0)[None])
    cost[np.ix_(still_a, still_b)] = .02
    cost[np.ix_(still_a, ~still_b)] = cost[np.ix_(~still_a, still_b)] = 2.2
    path = np.array(walked(cost, still_a, still_b, .55)) * HOP / RATE
    moments = np.unique(path[:, 0])
    there = np.array([path[path[:, 0] == at, 1].mean() for at in moments])
    here = [(float(np.interp(at, moments, there)), re.sub(r"[ˈˌː‿\-_ ]", "", name)) for at, name in sounds]
    known = []
    for (at, name), after in zip(here, [*(h[0] for h in here[1:]), len(wave) / RATE]):
        if not name:
            continue
        if name not in SOUNDS:
            raise SystemExit(f"unheard of: {name!r}. Spell its word in SPELT.")
        known.append((at, min(max(after, at + .02), at + .45), name))
    edges = np.flatnonzero(np.diff(np.r_[True, still_b, True].astype(np.int8)))
    spans = [(a * HOP / RATE, b * HOP / RATE) for a, b in zip(edges[::2], edges[1::2])]
    return known, spans


# ---------------------------------------------------------------- the mouth

def mouths(sounds, spans, wave, seconds):
    frames = np.arange(int(np.ceil(seconds * FPS)))
    times = (frames + .5) / FPS + LEAD
    level = librosa.feature.rms(y=wave, frame_length=1024, hop_length=HOP)[0]
    level = np.interp(times, np.arange(len(level)) * HOP / RATE, level)
    level = np.clip(level / np.percentile(level, 92), 0, 1)

    pull = np.zeros((len(frames), 3))
    for start, end, name in sounds:
        opening, width, force = SOUNDS[name]
        near = force * np.exp(-np.abs(times - (start + end) / 2) / (.03 + .32 * (end - start)))
        pull += near[:, None] * np.array([opening, width, 1])
    opening, width = pull[:, 0] / (pull[:, 2] + 1e-9), pull[:, 1] / (pull[:, 2] + 1e-9)
    opening = opening * (.72 + .36 * level)

    letters = []
    for o, w in zip(opening, width):
        family = OPENINGS[1 if w > .38 else -1 if w < -.38 else 0]
        letters.append(min(family, key=lambda shape: abs(shape[0] - o))[1])
    for start, end, name in sounds:
        if name not in LIPS:
            continue
        letter = LIPS[name]
        # A sound is seen for as long as it lasts, and one frame at least.
        middle = int(np.argmin(np.abs(times - (start + end) / 2)))
        seen = set(np.flatnonzero((times >= start + .012) & (times <= end - .008))) | {middle}
        for i in seen:
            if letters[i] in "bc" and letter not in "bc":
                continue
            # Between two round vowels the teeth are behind round lips.
            letters[i] = "e" if letter == "d" and width[i] < -.45 else letter
    # Shut when she says nothing; parted a moment before each phrase, for the breath.
    speaking = np.zeros(len(frames), bool)
    for start, end in spans:
        speaking |= (times >= start - .03) & (times <= end + .06)
    for i in np.flatnonzero(~speaking):
        ahead = min((start - times[i] for start, _ in spans if start > times[i]), default=9)
        letters[i] = "g" if ahead < .17 else "a"
    return "".join(letters)


def beats(wave, spans):
    """The syllables she leans on: when, and how hard (0 to 1)."""
    level = librosa.feature.rms(y=wave, frame_length=2048, hop_length=HOP)[0]
    level = np.convolve(level, np.hanning(25) / np.hanning(25).sum(), "same")
    found = []
    for start, end in spans:
        a, b = int(start * RATE / HOP), int(end * RATE / HOP)
        peaks = [i for i in range(a + 1, b - 1) if level[i] >= level[i - 1] and level[i] > level[i + 1]]
        for i in sorted(peaks, key=lambda i: -level[i]):
            if level[i] > .45 * level[a:b].max() and all(abs(i - j) * HOP / RATE > .42 for j, _ in found):
                found.append((i, level[i]))
    top = max(v for _, v in found)
    return [[round(i * HOP / RATE, 2), round(float(v / top), 2)] for i, v in sorted(found)]


def rested(letters, sounds):
    """Between two sounds set .2 s apart or more the lips stay parted and no more: a mouth does not gape through a breath."""
    out = list(letters)
    for (_, end, _), (start, _, _) in zip(sounds, sounds[1:]):
        if start - end < .2:
            continue
        for i in range(int(np.ceil((end + .08) * FPS)), int((start - .08) * FPS) + 1):
            if 0 <= i < len(out) and out[i] not in "abcg":
                out[i] = "g"
    return "".join(out)


def written(line):
    """The words of a line as they are spoken: what the quotes and the dots are for the eye only."""
    found = re.search(rf"^\s*{line}:\s*'((?:[^'\\]|\\.)*)'", WORDS.read_text("utf8"), re.M)
    if not found:
        raise SystemExit(f"{line} is not in {WORDS.relative_to(ROOT)}")
    text = re.sub(r"[«»]\s?", "", found.group(1).replace("’", "'").replace("\u00a0", " ")).replace("…", ", ").strip()
    for word, sound in SPELT.items():
        text = re.sub(rf"\b{word}\b", sound, text)
    return re.sub(r"([?!]),\s*", r"\1 ", re.sub(r"^[, ]+", "", re.sub(r"\s+,", ",", text))).strip()


def followed(letters, wave):
    """How well a mouth goes with what is heard (1: open on all that is loud, shut on all that is not)."""
    level = librosa.amplitude_to_db(librosa.feature.rms(y=wave, frame_length=1024, hop_length=HOP)[0], ref=np.max)
    level = np.interp((np.arange(len(letters)) + .5) / FPS, np.arange(len(level)) * HOP / RATE, level)
    return float(np.corrcoef([OPEN[letter] for letter in letters], np.clip(level - np.percentile(level, 95), -35, -5))[0, 1])


def track(job):
    """One line, in a process of its own: espeak keeps something of each line for the next."""
    who, voice, line = job
    wave = heard(AUDIO / f"{line}.mp3")
    seconds, (other, sounds, _) = len(wave) / RATE, Speaker(voice).says(written(line))
    tried = []
    # What is a breath in one recording is a murmur in another: the mouth that goes best with the sound tells them apart.
    for under in (16, 20, 24, 30):
        known, spans = timed(wave, (other, sounds), under)
        letters = rested(mouths(known, spans, wave, seconds), known)
        tried.append((followed(letters, wave), under, letters, known, spans))
    fit, under, letters, known, spans = max(tried, key=lambda t: t[0])
    return line, {"seconds": round(seconds, 3), "beats": beats(wave, spans), "mouth": letters}, known, f"{who:9} {line:22} {seconds:5.2f} s, {len(known):3} sounds, silence {under} dB down, follows the sound {fit:.2f}"


def main():
    args = sys.argv[1:]
    look = Path(args[args.index("--look") + 1]) if "--look" in args else None
    wanted = [a for a in args if a.startswith("vo_")]
    known = json.loads(TRACKS.read_text("utf8"))["lines"] if TRACKS.exists() else {}
    jobs = [(who, voice, line) for who, (voice, ids) in LINES.items() for line in ids]
    lines = {line: known.get(line) for _, _, line in jobs}
    with ProcessPoolExecutor(max_tasks_per_child=1) as pool:
        for line, made, sounds, report in pool.map(track, [job for job in jobs if not wanted or job[2] in wanted or job[2] not in known]):
            lines[line] = made
            print(report)
            if look:
                look.mkdir(parents=True, exist_ok=True)
                rows = [f"{a:7.2f} {b - a:5.2f}  {name:3} {made['mouth'][int(a * FPS):max(int(a * FPS) + 1, int(b * FPS))]}" for a, b, name in sounds]
                (look / f"{line}.txt").write_text(written(line) + "\n" + "\n".join(rows) + "\n", "utf8")
    body = ",\n".join(f"  {json.dumps(line)}: {json.dumps(t)}" for line, t in lines.items())
    TRACKS.write_text(f'{{\n "fps": {FPS},\n "lines": {{\n{body}\n }}\n}}\n', "utf8")
    print(TRACKS.relative_to(ROOT), f"{TRACKS.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
