#!/usr/bin/env python3
"""What the newsreader's mouth does, read off her recording: one letter for every frame of television.

    pip install librosa espeakng-loader
    python tools/news-lips.py [--look <dir>]

The French text (`intro.broadcast` in src/i18n/fr.ts) is known, and so are the pauses in `vo_broadcast.mp3`. Between two
pauses, espeak-ng says the same words and tells when each sound begins; its voice is then laid over hers (dynamic time
warping on their cepstra), which gives the moment of each sound in the recording. A mouth does not go from one sound to
the next like a switch: how far it opens and how wide it is run through the vowels, each pulling its neighbours, and
only the sounds that are seen on the lips (m b p, f v, ch j, s t d n, l) take it over.

The letters are the shapes of tools/news-desk.py (`SHAPES`). `src/render/newscast-voice.json` also gives when each sentence
starts and ends, the words the pictures wait for, and the beats: the syllables she leans on.
"""
import ctypes
import json
import re
import subprocess
import sys
from pathlib import Path

import espeakng_loader
import librosa
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
VOICE = ROOT / "public/assets/audio/vo_broadcast.mp3"
WORDS = ROOT / "src/i18n/fr.ts"
TRACK = ROOT / "src/render/newscast-voice.json"

RATE, HOP = 22050, 110
FPS = 25
# Lips are ahead of the sound they make.
LEAD = .045
# Where the newsreader breathes inside a sentence.
BREATHS = ("premier cas,", "patient zéro »,", "chez soi,")
# What the pictures wait for: the first letters of each word, as the text has them.
CUES = {"programmes": "programmes", "towns": "plusieurs communes", "first": "premier cas", "zero": "patient zéro", "origin": "origine", "home": "rester chez", "doors": "portes",
        "shutters": "volets", "nobody": "personne", "neighbour": "voisin"}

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


# ---------------------------------------------------------------- espeak-ng, and when each of its sounds begins

class Event(ctypes.Structure):
    class Id(ctypes.Union):
        _fields_ = [("number", ctypes.c_int), ("name", ctypes.c_char_p), ("string", ctypes.c_char * 8)]
    _fields_ = [("type", ctypes.c_int), ("unique", ctypes.c_uint), ("position", ctypes.c_int), ("length", ctypes.c_int), ("at", ctypes.c_int), ("sample", ctypes.c_int),
                ("user", ctypes.c_void_p), ("id", Id)]


class Speaker:
    WORD, SOUND = 1, 7

    def __init__(self):
        self.lib = ctypes.CDLL(espeakng_loader.get_library_path())
        # 2: speech is returned, not played. 3: with the sounds as events, in the phonetic alphabet.
        if self.lib.espeak_Initialize(2, 200, espeakng_loader.get_data_path().encode(), 3) < 0:
            raise SystemExit("espeak-ng does not start")
        self.lib.espeak_SetVoiceByName(b"fr+f2")
        self.lib.espeak_SetParameter(1, 165, 0)
        kind = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.POINTER(Event))
        self._heard = kind(self._hear)
        self.lib.espeak_SetSynthCallback(self._heard)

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
        raw = text.encode("utf8")
        self.lib.espeak_Synth(raw, len(raw) + 1, 0, 1, 0, 1, None, None)
        return np.concatenate(self.wave).astype(np.float32) / 32768, self.sounds, self.words


# ---------------------------------------------------------------- her recording

def heard():
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(VOICE), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)


def phrases(wave, count):
    """Where she speaks between her `count` - 1 longest pauses."""
    loud = librosa.amplitude_to_db(librosa.feature.rms(y=wave, frame_length=512, hop_length=HOP)[0], ref=np.max) > -38
    spans, start = [], None
    for i, on in enumerate([*loud, False]):
        if on and start is None:
            start = i
        elif not on and start is not None:
            spans.append([start, i])
            start = None
    while len(spans) > count:
        gaps = [b[0] - a[1] for a, b in zip(spans, spans[1:])]
        i = int(np.argmin(gaps))
        spans[i:i + 2] = [[spans[i][0], spans[i + 1][1]]]
    return [(a * HOP / RATE, b * HOP / RATE) for a, b in spans]


def cepstra(wave):
    shape = librosa.feature.mfcc(y=wave, sr=RATE, n_mfcc=14, hop_length=HOP, n_fft=1024)[1:]
    shape = np.vstack([shape, librosa.feature.delta(shape, width=9)])
    return (shape - shape.mean(1, keepdims=True)) / (shape.std(1, keepdims=True) + 1e-6)


def timed(wave, span, speaker, text):
    """When each sound and each word of a phrase begins in her recording."""
    other, sounds, words = speaker.says(text)
    voiced = np.flatnonzero(np.abs(other) > .01)
    first, last = voiced[0] / RATE, voiced[-1] / RATE
    here = wave[int(span[0] * RATE):int(span[1] * RATE)]
    _, path = librosa.sequence.dtw(cepstra(other[voiced[0]:voiced[-1]]), cepstra(here), metric="cosine", step_sizes_sigma=np.array([[1, 1], [1, 2], [2, 1]]), weights_mul=np.array([1., 1.4, 1.4]))
    path = path[::-1] * HOP / RATE
    hers = lambda at: span[0] + float(np.interp(at - first, path[:, 0], path[:, 1]))
    known = []
    for at, name in sounds:
        name = re.sub(r"[ˈˌː‿\-_ ]", "", name)
        if name and at < last:
            known.append([hers(at), name])
    return known, [(hers(at), position) for at, position in words]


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


def main():
    text = re.search(r"broadcast:\s*'((?:[^'\\]|\\.)*)'", WORDS.read_text("utf8")).group(1).replace("’", "'")
    sentences = re.findall(r"\S[^.!?]*[.!?]+", text)
    parts = []
    for i, sentence in enumerate(sentences):
        rest = sentence
        for breath in BREATHS:
            if breath in rest:
                cut = rest.index(breath) + len(breath)
                parts.append((i, rest[:cut].strip()))
                rest = rest[cut:]
        parts.append((i, rest.strip()))
    wave, speaker = heard(), Speaker()
    spans = phrases(wave, len(parts))
    sounds, cues = [], {}
    for (_, part), span in zip(parts, spans):
        plain = re.sub(r"[«»]\s?", "", part)
        known, words = timed(wave, span, speaker, plain)
        for (at, name), after in zip(known, [*(k[0] for k in known[1:]), span[1]]):
            unknown = name not in SOUNDS
            if unknown:
                print("unheard of:", repr(name))
                continue
            sounds.append((at, max(after, at + .02), name))
        for cue, start in CUES.items():
            if start in plain:
                at = plain.index(start)
                cues[cue] = round(min(words, key=lambda w: abs(w[1] - at))[0], 2)
    seconds = len(wave) / RATE
    times = [[round(min(s[0] for (i, _), s in zip(parts, spans) if i == n), 2), round(max(s[1] for (i, _), s in zip(parts, spans) if i == n), 2)] for n in range(len(sentences))]
    track = {"seconds": round(seconds, 3), "fps": FPS, "sentences": times, "cues": cues, "beats": beats(wave, spans), "mouth": mouths(sounds, spans, wave, seconds)}
    TRACK.write_text("{\n" + ",\n".join(f' "{key}": {json.dumps(value)}' for key, value in track.items()) + "\n}\n", "utf8")
    print(TRACK.relative_to(ROOT), f"{len(track['mouth'])} frames, {len(sounds)} sounds")
    if "--look" in sys.argv:
        look = Path(sys.argv[sys.argv.index("--look") + 1])
        look.mkdir(parents=True, exist_ok=True)
        lines = [f"{a:7.2f} {b - a:5.2f}  {name:3} {track['mouth'][int(a * FPS):max(int(a * FPS) + 1, int(b * FPS))]}" for a, b, name in sounds]
        (look / "lips.txt").write_text("\n".join(lines) + "\n", "utf8")


if __name__ == "__main__":
    main()
