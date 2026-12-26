import { describe, expect, it } from 'vitest';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { RINGS, RING_DIGITS, RING_FUMBLE, RING_RISE, RingLock, type RingShape } from '../src/core/ring-lock';
import { createRng } from '../src/core/rng';

const SEEDS = Array.from({ length: 400 }, (_, seed) => seed);
const shapeOf = (level: typeof PUZZLE_LEVELS[number]): RingShape => PUZZLE_CURVE[level].rings;
const deal = (seed: number, shape: RingShape, code?: readonly number[]) => new RingLock(createRng(seed), shape, code);

/** What a ring lets the shackle do on each of its digits, felt by rolling it all the way round. */
function felt(lock: RingLock, ring: number): number[] {
  const rises: number[] = [];
  for (let click = 0; click < RING_DIGITS; click++) {
    rises[lock.digits[ring]!] = lock.riseOf(ring);
    lock.roll(ring, 1);
  }
  return rises;
}
const peaks = (rises: readonly number[]) => rises.filter((rise, digit) => rise > rises.at(digit - 1)! && rise > rises[(digit + 1) % RING_DIGITS]!);

/** Rolls each ring one way, and stops where `enough` says so. */
function open(lock: RingLock, ways: readonly (1 | -1)[], enough: (lock: RingLock, ring: number) => boolean): number {
  let minutes = 0;
  ways.forEach((way, ring) => {
    while (!enough(lock, ring)) {
      lock.roll(ring, way);
      minutes += lock.toll;
    }
  });
  return minutes;
}
const deep = (lock: RingLock, ring: number) => lock.riseOf(ring) === RING_RISE;
const waysOf = (seed: number) => Array.from({ length: RINGS }, (_, ring) => (seed >> ring & 1 ? 1 : -1) as 1 | -1);

describe('the ring padlock', () => {
  it.each(PUZZLE_LEVELS)('cuts one deep notch a ring and shallower ones apart from it, at level %i', level => {
    const shape = shapeOf(level);
    for (const seed of SEEDS) {
      const lock = deal(seed, shape);
      expect(lock.rise).toBe(0);
      expect(lock.jammed).toEqual([0, 1, 2]);
      for (let ring = 0; ring < RINGS; ring++) {
        expect(peaks(felt(lock, ring)).sort()).toEqual([...shape.shallow, RING_RISE].sort());
      }
      // Ten clicks bring a ring back where it was.
      expect(lock.rise).toBe(0);
    }
  });

  it('opens on the three deep notches and names the rings that would jam it', () => {
    const lock = deal(3, shapeOf(0), [1, 4, 7]);
    open(lock, [1, 1, 1], (each, ring) => each.digits[ring] === [1, 4, 7][ring]);
    expect(lock.digits).toEqual([1, 4, 7]);
    expect(lock.rise).toBe(RINGS * RING_RISE);
    expect(lock.jammed).toEqual([]);
    lock.roll(1, -1);
    expect(lock.jammed).toEqual([1]);
    expect(lock.rise).toBeLessThan(RINGS * RING_RISE);
  });

  it('is worth a pull only once every ring gives, home or not', () => {
    for (const seed of SEEDS) {
      const lock = deal(seed, shapeOf(0));
      for (let ring = 0; ring < RINGS; ring++) {
        expect(lock.gives).toBe(false);
        open(lock, waysOf(seed).map((way, each) => each === ring ? way : 1), (each, at) => at !== ring || each.riseOf(at) > 0);
      }
      expect(lock.gives).toBe(true);
      expect(lock.jammed.length).toBeGreaterThan(0);
    }
  });

  it('rolls past nine to nought, and back', () => {
    const lock = deal(8, shapeOf(0));
    const [first] = lock.digits;
    for (let click = 0; click < RING_DIGITS; click++) lock.roll(0, -1);
    expect(lock.digits[0]).toBe(first);
    expect(lock.digits.every(digit => digit >= 0 && digit < RING_DIGITS)).toBe(true);
    expect(lock.clicks).toBe(RING_DIGITS);
  });

  it.each(PUZZLE_LEVELS)('shows local contact wear in both directions without rolling the wheel at level %i', level => {
    for (const seed of SEEDS.slice(0, 24)) {
      const lock = deal(seed, shapeOf(level));
      for (let ring = 0; ring < RINGS; ring++) {
        const rises = felt(lock, ring);
        for (let i = 0; i < RING_DIGITS; i++) {
          const before = [...lock.digits, lock.clicks, lock.rise];
          for (const by of [-1, 1] as const) {
            const at = (offset: number) => rises[(lock.digits[ring]! + by * offset + RING_DIGITS) % RING_DIGITS]!;
            const top = [1, 2].find(step => at(step) > at(step - 1) && at(step) > at(step + 1));
            const mark = lock.wear(ring, by);
            expect(mark).toBe(top === undefined ? 'plain' : at(top) === RING_RISE ? 'paired' : 'single');
          }
          expect([...lock.digits, lock.clicks, lock.rise]).toEqual(before);
          lock.roll(ring, 1);
        }
      }
    }
  });

  it.each(PUZZLE_LEVELS)('feels only the next click under tension, and lets the owner’s tally identify the last wheel at level %i', level => {
    let misleading = 0;
    for (const seed of SEEDS.slice(0, 40)) {
      const lock = deal(seed, shapeOf(level));
      const note = lock.tally;
      const known = lock.digits.map((_, ring) => {
        const rises = felt(lock, ring);
        for (let i = 0; i < RING_DIGITS; i++) {
          const digit = lock.digits[ring]!, before = lock.clicks;
          for (const by of [-1, 1] as const) {
            const next = rises[(digit + by + RING_DIGITS) % RING_DIGITS]!;
            expect(lock.yields(ring, by)).toBe(next > rises[digit]!);
            if (next > rises[digit]! && next < RING_RISE) misleading++;
          }
          expect(lock.clicks).toBe(before);
          lock.roll(ring, 1);
        }
        return rises.indexOf(RING_RISE);
      });
      expect(lock.tally).toBe(note);
      expect((note - known[0]! - known[1]! + 2 * RING_DIGITS) % RING_DIGITS).toBe(known[2]);
    }
    expect(misleading).toBeGreaterThan(0);
  });

  it.each(PUZZLE_LEVELS)('costs next to nothing to whoever keeps going until the full rise, at level %i', level => {
    const minutes = SEEDS.map(seed => {
      const lock = deal(seed, shapeOf(level));
      const spent = open(lock, waysOf(seed), deep);
      expect(lock.jammed).toEqual([]);
      return spent;
    });
    expect(minutes.reduce((a, b) => a + b) / SEEDS.length).toBeLessThan(2);
    // The shorter way round every time is free, whatever the ring.
    for (const seed of SEEDS) {
      const twin = deal(seed, shapeOf(level));
      const shorter = twin.digits.map((digit, ring) => (felt(twin, ring).indexOf(RING_RISE) - digit + RING_DIGITS) % RING_DIGITS <= RING_DIGITS / 2 ? 1 : -1);
      expect(open(deal(seed, shapeOf(level)), shorter, deep)).toBe(0);
    }
  });

  it('joins the swallow at every matching offset, but unlocks only at the deep notch', () => {
    const lock = deal(6, shapeOf(2), [9, 0, 3]);
    open(lock, [1, 1, 1], deep);
    for (let turn = 0; turn < RING_DIGITS; turn++) {
      expect(lock.feather(0)).toBe(lock.feather(1));
      expect(lock.feather(2)).toBe(lock.feather(1));
      expect(lock.jammed.length).toBe(turn === 0 ? 0 : RINGS);
      lock.roll(0, 1);
      expect(lock.feather(0)).not.toBe(lock.feather(1));
      lock.roll(1, 1);
      expect(lock.feather(2)).not.toBe(lock.feather(1));
      lock.roll(2, 1);
    }
  });

  it.each(PUZZLE_LEVELS)('can match the wings after feeling just the middle ring at level %i', level => {
    for (const seed of SEEDS) {
      const lock = deal(seed, shapeOf(level));
      while (!deep(lock, 1)) lock.roll(1, 1);
      const saved = deal(seed, shapeOf(level));
      expect(saved.resume(lock.digits, lock.clicks)).toBe(true);
      for (const ring of [0, 2]) {
        expect(saved.feather(ring)).toBe(lock.feather(ring));
        const ahead = (saved.feather(1) - saved.feather(ring) + RING_DIGITS) % RING_DIGITS;
        const way = ahead <= RING_DIGITS / 2 ? 1 : -1;
        for (let i = 0; i < Math.min(ahead, RING_DIGITS - ahead); i++) saved.roll(ring, way);
      }
      expect(saved.jammed).toEqual([]);
      expect(saved.toll).toBe(0);
    }
  });

  it.each(PUZZLE_LEVELS)('jams for whoever stops at the first notch that gives, at level %i', level => {
    const opened = SEEDS.filter(seed => {
      const lock = deal(seed, shapeOf(level));
      open(lock, waysOf(seed), (each, ring) => each.riseOf(ring) >= Math.min(...shapeOf(level).shallow));
      return !lock.jammed.length;
    });
    expect(opened.length / SEEDS.length).toBeLessThan(.25);
  });

  it('starts counting minutes past what it takes to find the way', () => {
    const lock = deal(5, shapeOf(0));
    expect(lock.free).toBeGreaterThanOrEqual(RING_FUMBLE.spareClicks + RINGS * 2);
    for (let click = 0; click < lock.free; click++) {
      lock.roll(0, click % 2 ? 1 : -1);
      expect(lock.toll).toBe(0);
    }
    lock.roll(0, 1);
    expect(lock.toll).toBe(RING_FUMBLE.minutesPerClick);
  });

  it('is picked up as it was left, if it can have been left so', () => {
    const lock = deal(6, shapeOf(1)), [a, b, c] = lock.digits as [number, number, number];
    const next = (a + 1) % RING_DIGITS;
    expect(deal(6, shapeOf(1)).resume([next, b, c], 1)).toBe(true);
    expect(deal(6, shapeOf(1)).resume([next, b, c], 9)).toBe(true);
    for (const clicks of [0, 2, 8]) expect(deal(6, shapeOf(1)).resume([next, b, c], clicks)).toBe(false);
    const back = deal(6, shapeOf(1));
    back.resume([next, b, c], 3);
    expect(back).toMatchObject({ digits: [next, b, c], clicks: 3 });
  });
});
