// The ring padlock, opened by feel. Each of its three numbered rings has one deep notch that lets the shackle rise,
// and shallower ones that let it rise less. Hugo keeps pulling, rolls the rings a click at a time and watches how far
// it comes. Pulled hard with a ring anywhere but in its deep notch, the shackle jams.

import type { Rng } from './rng';

export const RINGS = 3;
export const RING_DIGITS = 10;
/** How far a ring in its deep notch lets the shackle rise. It opens with all three there. */
export const RING_RISE = 4;
export type RingWear = 'plain' | 'single' | 'paired';

export interface RingShape {
  /** How far it rises one click, then two clicks away from the deep notch. */
  readonly slope: readonly [number, number];
  /** How far it rises in each shallow notch. A click away from one, it always rises by 1. */
  readonly shallow: readonly number[];
}

/**
 * Rolling to and fro costs daylight. The way there is part of the search, with as much again as finding out which
 * way to go takes; every click after that is a minute.
 */
export const RING_FUMBLE = { spareClicks: 8, minutesPerClick: 1 } as const;

/** Locks whose owner chose the code for a reason, by spot. The Mayor's is the date her fairy lights are for. */
export const RING_CODES: Readonly<Record<string, readonly number[]>> = { sideboard: [1, 4, 7] };

/** Two notches this many clicks apart never run into one another. */
const APART = 3;
const around = (a: number, b: number): number => {
  const gap = Math.abs(a - b) % RING_DIGITS;
  return Math.min(gap, RING_DIGITS - gap);
};

function cut(rng: Rng, shape: RingShape, home: number): readonly number[] {
  const notches: number[] = [home];
  while (notches.length <= shape.shallow.length) {
    const open = Array.from({ length: RING_DIGITS }, (_, digit) => digit).filter(digit => notches.every(notch => around(digit, notch) >= APART));
    // Two shallow notches side by side can leave no room for a third: those are cut again.
    if (open.length) notches.push(rng.pick(open));
    else notches.length = 1;
  }
  return Array.from({ length: RING_DIGITS }, (_, digit) => Math.max(...notches.map((notch, i) => {
    const away = around(digit, notch);
    if (i === 0) return [RING_RISE, ...shape.slope][away] ?? 0;
    return [shape.shallow[i - 1]!, 1][away] ?? 0;
  })));
}

export class RingLock {
  /** The digit each ring shows on the mark. */
  readonly digits: number[];
  clicks = 0;
  /** Clicks that are part of the search. */
  readonly free: number;
  /** How far each ring lets the shackle rise, for each of its digits. */
  private readonly notches: readonly (readonly number[])[];

  /** `code` is where the deep notches are; anywhere, without one. */
  constructor(rng: Rng, shape: RingShape, code?: readonly number[]) {
    this.notches = Array.from({ length: RINGS }, (_, ring) => cut(rng, shape, code?.[ring] ?? rng.int(0, RING_DIGITS - 1)));
    // Every ring starts where the shackle does not move at all: what it does next is that ring's doing.
    this.digits = this.notches.map(rises => rng.pick(rises.flatMap((rise, digit) => rise === 0 ? [digit] : [])));
    this.free = RING_FUMBLE.spareClicks + this.digits.reduce((sum, digit, ring) => sum + around(digit, this.home(ring)), 0);
  }

  /** How far the shackle has risen, out of `RINGS * RING_RISE`. */
  get rise(): number {
    return this.digits.reduce((sum, _, ring) => sum + this.riseOf(ring), 0);
  }

  /** Whether every ring lets go a little. Short of that, the shackle is not worth a pull. */
  get gives(): boolean {
    return this.digits.every((_, ring) => this.riseOf(ring) > 0);
  }

  /** The rings that would jam it, first to last. */
  get jammed(): readonly number[] {
    return this.digits.flatMap((_, ring) => this.riseOf(ring) < RING_RISE ? [ring] : []);
  }

  /** Minutes of daylight the last click costs. */
  get toll(): number {
    return this.clicks > this.free ? RING_FUMBLE.minutesPerClick : 0;
  }

  riseOf(ring: number): number {
    return this.notches[ring]![this.digits[ring]!]!;
  }

  /** Under tension the next tooth can give a little before the wheel clicks over.
   * A false notch can feel just as promising from here as the real one. */
  yields(ring: number, by: -1 | 1): boolean {
    const next = (this.digits[ring]! + by + RING_DIGITS) % RING_DIGITS;
    return this.notches[ring]![next]! > this.riseOf(ring);
  }

  /** Rubbing away grime shows where the pawl has dragged across the brass.
   *  It scores either of the next two teeth at a local peak. Only the deep
   *  notch takes the returning stroke when the shackle closes again. */
  wear(ring: number, by: -1 | 1): RingWear {
    const height = (steps: number) => this.notches[ring]![(this.digits[ring]! + by * steps + RING_DIGITS) % RING_DIGITS]!;
    for (const step of [1, 2]) {
      const peak = height(step);
      if (peak > height(step - 1) && peak > height(step + 1)) return peak === RING_RISE ? 'paired' : 'single';
    }
    return 'plain';
  }

  /** The units digit of the owner's tally. Two known wheels suffice to work out the third. */
  get tally(): number {
    return this.digits.reduce((sum, _, ring) => sum + this.home(ring), 0) % RING_DIGITS;
  }

  /** The rider scored the wings across all three wheels while they turned
   * together. Match the heights and they are in step, even at a false notch.
   * Only the middle wheel's deep notch tells where to stop the whole bird. */
  feather(ring: number): number {
    return (this.digits[ring]! - this.home(ring) + this.home(1) + RING_DIGITS) % RING_DIGITS;
  }

  /** Rolls a ring one click, up or down. */
  roll(ring: number, by: 1 | -1): void {
    this.digits[ring] = (this.digits[ring]! + by + RING_DIGITS) % RING_DIGITS;
    this.clicks++;
  }

  /** Picks it up again as it was left. False if that many clicks cannot have left it so. */
  resume(digits: readonly number[], clicks: number): boolean {
    const least = digits.reduce((sum, digit, ring) => sum + around(digit, this.digits[ring]!), 0);
    // Going all the way round takes ten clicks, so any other way there is an even number longer.
    if (clicks < least || (clicks - least) % 2) return false;
    this.digits.splice(0, RINGS, ...digits);
    this.clicks = clicks;
    return true;
  }

  private home(ring: number): number {
    return this.notches[ring]!.indexOf(RING_RISE);
  }
}
