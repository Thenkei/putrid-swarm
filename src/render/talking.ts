// The mouth of whoever is speaking with their face on screen. What their recording does to it is read beforehand
// (tools/lips.py, src/render/lips.json); here it is followed, letter after letter, on the clock of what is heard.

import { HeardClock } from '../engine/heard-clock';
import { nod } from './alive';
import LIPS from './lips.json';

interface Track {
  readonly seconds: number;
  /** One letter for every frame of television: a shape of `MOUTHS`. */
  readonly mouth: string;
  /** The syllables that are leaned on: when, and how hard (0 to 1). */
  readonly beats: readonly (readonly number[])[];
}
const TRACKS = LIPS.lines as Readonly<Record<string, Track>>;

/** How far each shape of a mouth is open (0 to 1), and how wide it is (-1 round, 1 wide). `a` is at rest, `b` pressed shut, `c` the lip under the teeth. */
export const MOUTHS: Readonly<Record<string, readonly [open: number, wide: number]>> = {
  a: [0, 0], b: [0, 0], c: [.1, .1], d: [.18, .2], e: [.2, -.7], f: [.36, .1],
  g: [.1, 0], h: [.3, 0], i: [.5, 0], j: [.7, 0], k: [.95, 0],
  l: [.1, 1], m: [.3, 1], n: [.5, 1], o: [.72, 1],
  p: [.08, -1], q: [.22, -1], r: [.42, -1], s: [.65, -1], t: [.92, -1],
};
export const SHUT = 'a';

/** For a face painted with fewer mouths than there are letters: the nearest it has, by how far and how wide they are open. */
export function nearestMouth(letter: string, has: Readonly<Record<string, readonly [open: number, wide: number]>>): string {
  const [open, wide] = MOUTHS[letter] ?? MOUTHS[SHUT]!;
  let nearest = '', least = Infinity;
  for (const [name, [o, w]] of Object.entries(has)) {
    // How far a mouth opens is seen before how wide it is.
    const away = Math.abs(o - open) + Math.abs(w - wide) * .22;
    if (away < least) [nearest, least] = [name, away];
  }
  return nearest;
}

/** Whether the lips of this line are known. */
export const lipsOf = (line: string): boolean => Object.hasOwn(TRACKS, line);

/** The mouth `at` seconds into a line: at rest before it, after it, and for a line whose lips nobody has read. */
export const mouthAt = (line: string, at: number): string =>
  (at < 0 ? SHUT : TRACKS[line]?.mouth[Math.floor(at * LIPS.fps + 1e-6)] ?? SHUT);

/** 0 to 1: how much they lean on the syllable they are at. */
export const leanAt = (line: string, at: number): number =>
  Math.min(1, (TRACKS[line]?.beats ?? []).reduce((sum, [when = 0, force = 0]) => sum + nod(at - when) * force * force, 0));

/**
 * A line that somebody on screen is saying. Their lips go with what is heard, and by themselves when nothing can be:
 * the sound is off, or not let through by the browser yet. A line that is cut short shuts their mouth with it.
 */
export class Speech {
  private clock: HeardClock | null = null;
  private line = '';
  private seconds = 0;
  private heard = false;

  /** They begin a line. `seconds` is what `say` returned: with 0 the line was dropped, and they do not open their mouth. */
  begin(line: string, seconds: number): void {
    this.line = line;
    this.seconds = TRACKS[line]?.seconds ?? seconds;
    this.heard = false;
    this.clock = seconds > 0 ? new HeardClock() : null;
  }

  /** They are interrupted. */
  end(): void { this.clock = null; }

  /** One frame of `dt` seconds. `heard` is `audio.voiceTime` of `saying`. */
  step(dt: number, heard: number | null): void {
    if (!this.clock) return;
    if (this.heard && heard === null) return this.end();
    this.heard ||= heard !== null;
    if (this.clock.step(dt, heard) >= this.seconds) this.end();
  }

  /** The line they are in the middle of, or null. */
  get saying(): string | null { return this.clock && this.line; }
  get mouth(): string { return this.clock ? mouthAt(this.line, this.clock.time) : SHUT; }
  get lean(): number { return this.clock ? leanAt(this.line, this.clock.time) : 0; }
}
