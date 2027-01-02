import { describe, expect, it } from 'vitest';
import recordings from '../public/assets/audio/manifest.json';
import { fr } from '../src/i18n/fr';
import LIPS from '../src/render/lips.json';
import { MOUTHS, SHUT, Speech, leanAt, lipsOf, mouthAt, nearestMouth } from '../src/render/talking';

const LINE = 'vo_baker_stash';
const SECONDS = LIPS.lines[LINE].seconds;
const FRAME = 1 / 60;
const words = fr.voice as Readonly<Record<string, string>>;
const voices = recordings as Readonly<Record<string, { readonly seconds: number }>>;
const spoken = (mouth: string): number => [...mouth].filter(letter => (MOUTHS[letter]?.[0] ?? 0) > .25).length;

describe('the lips of every line whose speaker is on screen', () => {
  it('are known for the whole of its recording, and for no line that has none', () => {
    for (const [line, track] of Object.entries(LIPS.lines)) {
      expect(words[line], line).toBeTruthy();
      expect(track.seconds, line).toBeCloseTo(voices[line]!.seconds, 1);
      expect(track.mouth, line).toHaveLength(Math.ceil(track.seconds * LIPS.fps));
    }
  });

  it('are shapes that a mouth can take, and open to speak', () => {
    for (const [line, { mouth }] of Object.entries(LIPS.lines)) {
      expect([...new Set(mouth)].filter(letter => !MOUTHS[letter]), line).toEqual([]);
      expect(spoken(mouth) / mouth.length, line).toBeGreaterThan(.2);
      // Nobody ends a line with their mouth wide open.
      expect(MOUTHS[mouth.at(-1)!]![0], line).toBeLessThan(.4);
    }
  });

  it('lean on some of its syllables, all of them inside the recording', () => {
    for (const [line, { beats, seconds }] of Object.entries(LIPS.lines)) {
      expect(beats.length, line).toBeGreaterThan(0);
      for (const [when, force] of beats as number[][]) {
        expect(when! >= 0 && when! <= seconds, `${line} at ${when}`).toBe(true);
        expect(force! > 0 && force! <= 1, `${line}: ${force}`).toBe(true);
      }
      expect(Math.max(...Array.from({ length: 200 }, (_, i) => leanAt(line, i * seconds / 200)))).toBeLessThanOrEqual(1);
    }
  });

  it('are at rest before it, after it, and for a line nobody has read', () => {
    for (const at of [-1, -.001, SECONDS + .05, 99]) expect(mouthAt(LINE, at)).toBe(SHUT);
    expect(mouthAt('vo_nobody', .5)).toBe(SHUT);
    expect(leanAt('vo_nobody', .5)).toBe(0);
    expect(lipsOf(LINE)).toBe(true);
    for (const line of ['vo_nobody', 'toString']) expect(lipsOf(line)).toBe(false);
  });
});

describe('a face with few mouths', () => {
  const has = { shut: [0, 0], ajar: [.3, .3], open: [.8, 0], round: [.5, -1] } as const;

  it('takes the nearest to the one it should have', () => {
    expect(nearestMouth('a', has)).toBe('shut');
    expect(nearestMouth('k', has)).toBe('open');
    expect(nearestMouth('s', has)).toBe('round');
    expect(nearestMouth('m', has)).toBe('ajar');
  });

  it('has one for every letter, and keeps shut on one it does not know', () => {
    for (const letter of Object.keys(MOUTHS)) expect(Object.keys(has)).toContain(nearestMouth(letter, has));
    expect(nearestMouth('?', has)).toBe('shut');
  });
});

describe('somebody saying a line', () => {
  /** Plays it, hearing `heard(t)` of it at each frame: the mouths that were seen, and how long they spoke. */
  function played(heard: (t: number) => number | null, seconds = SECONDS, length = SECONDS + 1) {
    const speech = new Speech();
    speech.begin(LINE, seconds);
    const mouths: string[] = [];
    let talked = 0;
    for (let t = 0; t < length; t += FRAME) {
      speech.step(FRAME, heard(t));
      mouths.push(speech.mouth);
      if (speech.saying) talked = t;
    }
    return { mouths, talked, speech };
  }

  it('moves their lips with what is heard', () => {
    // The sound starts a quarter of a second late, as it does when the browser is busy.
    const { mouths } = played(t => (t < .25 ? 0 : t - .25));
    const right = mouths.filter((mouth, i) => i * FRAME > .6 && i * FRAME < SECONDS && mouth === mouthAt(LINE, i * FRAME - .25)).length;
    expect(right / ((SECONDS - .6) / FRAME)).toBeGreaterThan(.85);
  });

  it('moves them all the same with the sound off, and stops at the end of the line', () => {
    const { mouths, talked, speech } = played(() => null);
    expect(new Set(mouths).size).toBeGreaterThan(8);
    expect(talked).toBeCloseTo(SECONDS, 1);
    expect(speech.saying).toBeNull();
    expect(speech.mouth).toBe(SHUT);
  });

  it('shuts their mouth when the line is cut short', () => {
    const { talked, speech } = played(t => (t < 1 ? t : null));
    expect(talked).toBeLessThan(1.1);
    expect(speech.mouth).toBe(SHUT);
    expect(speech.lean).toBe(0);
  });

  it('ends with a recording that stays at its last instant', () => {
    expect(played(t => Math.min(t, SECONDS)).speech.saying).toBeNull();
  });

  it('keeps it shut for a line that was dropped', () => {
    const { mouths, speech } = played(() => null, 0);
    expect(new Set(mouths)).toEqual(new Set([SHUT]));
    expect(speech.saying).toBeNull();
  });

  it('says who is speaking until they are interrupted', () => {
    const speech = new Speech();
    expect(speech.saying).toBeNull();
    speech.begin(LINE, SECONDS);
    speech.step(FRAME, null);
    expect(speech.saying).toBe(LINE);
    speech.end();
    expect(speech.saying).toBeNull();
  });
});
