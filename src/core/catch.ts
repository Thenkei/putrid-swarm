// The catch: something swings or turns, with two things to take from it as it goes by, each inside its own band.

import type { Rng } from './rng';
import type { CatchMotion } from './scavenge';

/** Things to take in every one of these searches. */
export const CATCHES = 2;
/** The first grab at nothing is forgiven, the next one costs daylight, and the last ends the attempt. */
export const CATCH_FUMBLE = { free: 1, minutesPerGrab: 5, last: 3 } as const;

/** Clear track left between the two bands so the second never sits where the first one was. */
const CATCH_GAP = 0.08;
const FIRST = [15, 35] as const;
/** Furthest left edge for the second band, so even mirrored the widest band stays well off the stop. */
const LAST = 72;
/** Half-sweeps per second: the needle crosses the whole track in about 1.6 s. */
export const NEEDLE_PACE = 0.62;
/** Holding one's breath slows the first second of the approach. Letting go makes the grab. */
export const STEADY_SECONDS = 1;
const STEADY_PACE = 0.4;
/** Time for the eye to catch the leading edge before the dot crosses it. */
const APPROACH = 0.15;

/**
 * Where the two bands of a timing puzzle sit, left edges in [0, 1], for bands `width` of the track wide.
 * Both come from the attempt's RNG, and half the time the pair is mirrored, so neither the first nor
 * the second catch can be learnt.
 */
export function catchBands(rng: Rng, width: number): readonly [number, number] {
  const first = rng.int(FIRST[0], FIRST[1]) / 100;
  const second = rng.int(Math.round((first + width + CATCH_GAP) * 100), LAST) / 100;
  if (!rng.chance(0.5)) return [first, second];
  return [1 - first - width, 1 - second - width];
}

export type Grab = 'caught' | 'early' | 'late';

export const inBand = (position: number, start: number, width: number): boolean => position >= start && position <= start + width;

/** Signed distance to the nearest edge. On a wheel the shortest way may pass through the top of the turn. */
export function catchGap(position: number, start: number, width: number, motion: CatchMotion): number {
  if (inBand(position, start, width)) return 0;
  if (motion === 'swing') return (position < start ? start : start + width) - position;
  const forward = aheadOnTurn(position, start), back = aheadOnTurn(start + width, position);
  return forward < back ? forward : -back;
}

/** The same side of the band can be early or late depending on the direction of travel. */
export function catchResult(phase: number, position: number, start: number, width: number, motion: CatchMotion): Grab {
  if (inBand(position, start, width)) return 'caught';
  const gap = catchGap(position, start, width, motion);
  return (motion === 'spin' || phase < 1) === (gap > 0) ? 'early' : 'late';
}

/** Share of a turn from one place on a wheel round to another, the way it turns. */
const aheadOnTurn = (from: number, to: number): number => (((to - from) % 1) + 1) % 1;

/**
 * The needle's place on the track, in [0, 1], at `phase` in [0, 2): out on the first half, back on the
 * second, slowing at each end the way what hangs does. A wheel never comes back: it makes a whole turn
 * on each half, at the pace a pendulum crosses its track.
 */
export function needleAt(phase: number, motion: CatchMotion): number {
  if (motion === 'spin') return phase % 1;
  return (1 - Math.cos((1 - Math.abs(phase - 1)) * Math.PI)) / 2;
}

export class Catch {
  readonly bands: readonly [number, number];
  private phase: number;
  private taken = 0;
  private missed = 0;
  private breath = 0;

  constructor(rng: Rng, readonly width: number, readonly motion: CatchMotion) {
    this.bands = catchBands(rng, width);
    this.phase = rng.next() * 2;
  }

  get caught(): number { return this.taken; }
  /** Grabs at nothing. */
  get empty(): number { return this.missed; }
  get position(): number { return needleAt(this.phase, this.motion); }
  get done(): boolean { return this.taken === CATCHES; }
  get over(): boolean { return this.missed === CATCH_FUMBLE.last; }
  /** The highlight and the grab use precisely the same edges, whichever way the thing travels. */
  get withinReach(): boolean { return !this.done && !this.over && inBand(this.position, this.bands[this.taken]!, this.width); }
  /** Which edge is about to be crossed, accounting for the breath ending mid-approach. */
  get entering(): 'start' | 'end' | null {
    if (this.done || this.over || this.withinReach) return null;
    const start = this.bands[this.taken]!;
    if (!inBand(needleAt(this.phaseAfter(APPROACH) % 2, this.motion), start, this.width)) return null;
    return this.motion === 'spin' || this.position < start ? 'start' : 'end';
  }
  get breathLeft(): number { return this.breath / STEADY_SECONDS; }
  steady(): void { this.breath = STEADY_SECONDS; }
  relax(): void { this.breath = 0; }
  /** Minutes of daylight the last grab at nothing cost. The one that ends the attempt has already lost it all. */
  get toll(): number { return this.missed > CATCH_FUMBLE.free && !this.over ? CATCH_FUMBLE.minutesPerGrab : 0; }

  private phaseAfter(dt: number): number {
    const slowed = Math.min(dt, this.breath);
    return this.phase + (dt - slowed + slowed * STEADY_PACE) * NEEDLE_PACE;
  }

  /** Goes on turning or swinging. True when it comes round: a pendulum at either end, a wheel once a turn. */
  update(dt: number): boolean {
    const before = Math.floor(this.phase);
    this.phase = this.phaseAfter(dt);
    this.breath = Math.max(0, this.breath - dt);
    const round = Math.floor(this.phase) !== before;
    this.phase %= 2;
    return round;
  }

  /** Takes what is within the band now, if anything is. */
  grab(): Grab {
    this.relax();
    const result = catchResult(this.phase, this.position, this.bands[this.taken]!, this.width, this.motion);
    if (result === 'caught') this.taken++;
    else this.missed++;
    return result;
  }

  /** Back to a saved attempt. False if no attempt still being played can stand there. */
  resume(caught: number, empty: number): boolean {
    if (caught + empty === 0 || caught >= CATCHES || empty >= CATCH_FUMBLE.last) return false;
    this.taken = caught;
    this.missed = empty;
    return true;
  }
}
