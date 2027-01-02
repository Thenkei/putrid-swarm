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
import json
import re
import sys
from pathlib import Path

import librosa
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lips import FPS, HOP, RATE, ROOT, SOUNDS, Speaker, beats, heard, mouths  # noqa: E402

VOICE = ROOT / "public/assets/audio/vo_broadcast.mp3"
WORDS = ROOT / "src/i18n/fr.ts"
TRACK = ROOT / "src/render/newscast-voice.json"
# Where the newsreader breathes inside a sentence.
BREATHS = ("premier cas,", "patient zéro »,", "chez soi,")
# What the pictures wait for: the first letters of each word, as the text has them.
CUES = {"programmes": "programmes", "towns": "plusieurs communes", "first": "premier cas", "zero": "patient zéro", "origin": "origine", "home": "rester chez", "doors": "portes",
        "shutters": "volets", "nobody": "personne", "neighbour": "voisin"}

# ---------------------------------------------------------------- her recording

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
    wave, speaker = heard(VOICE), Speaker()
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
