import { describe, expect, it } from 'vitest';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { PIN, PIN_FUMBLE, PinLock, type PinShape } from '../src/core/pin-lock';
import { createRng } from '../src/core/rng';

const SEEDS = Array.from({ length: 300 }, (_, seed) => seed);
const shapeOf = (level: typeof PUZZLE_LEVELS[number]): PinShape => PUZZLE_CURVE[level].pins;
const deal = (seed: number, level: typeof PUZZLE_LEVELS[number] = 0) => new PinLock(createRng(seed), shapeOf(level));
/** The game never hands over more than this at once, however slow the machine. */
const SLOWEST_FRAME = 1 / 20;
/** Seconds the pinched pin needs before its cut is level. */
const toEdge = (lock: PinLock): number => (lock.cuts[lock.pinched!]! - lock.heights[lock.pinched!]!) / PIN.stiff;

/** Opens it pin by pin, each pushed for as long as `hold` says. Answers with what the last push did. */
function pick(lock: PinLock, hold: (lock: PinLock) => number): { readonly minutes: number; readonly last: readonly string[] } {
  let minutes = 0;
  for (;;) {
    lock.push(lock.pinched!);
    minutes += lock.toll;
    const events = [...lock.update(hold(lock)), ...lock.release()];
    if (events.includes('open') || events.includes('snapped')) return { minutes, last: events };
  }
}

describe('the key lock', () => {
  it('pinches every pin once, and one at a time gives itself away', () => {
    for (const level of PUZZLE_LEVELS) for (const seed of SEEDS) {
      const lock = deal(seed, level), { pins, tell } = shapeOf(level);
      expect([...lock.order].sort()).toEqual(Array.from({ length: pins }, (_, pin) => pin));
      expect(lock.heights.filter(height => height === tell)).toHaveLength(1);
      expect(lock.heights[lock.pinched!]).toBe(tell);
      for (const cut of lock.cuts) {
        expect(cut).toBeGreaterThan(tell);
        // There is always somewhere past the edge to push it too far.
        expect(cut + shapeOf(level).play).toBeLessThan(1);
      }
    }
  });

  it('springs a loose pin back, keeps the pinched one where it was pushed, and holds it once level', () => {
    const lock = deal(4), pinched = lock.pinched!, loose = lock.order[1]!;
    lock.push(loose);
    expect(lock.update(.4)).toEqual(['top']);
    expect(lock.release()).toEqual([]);
    lock.update(.4);
    expect(lock.heights[loose]).toBe(0);
    expect(lock.held).toBe(0);

    const near = toEdge(lock) - .1;
    lock.push(pinched);
    expect(lock.update(near)).toEqual([]);
    expect(lock.release()).toEqual([]);
    const left = lock.heights[pinched]!;
    lock.update(2);
    expect(lock.heights[pinched]).toBe(left);
    lock.push(pinched);
    expect(lock.update(.15)).toEqual(['level']);
    expect(lock.release()).toEqual(['set']);
    expect(lock.holds(pinched)).toBe(true);
    expect(lock.heights[pinched]).toBe(lock.cuts[pinched]);
    expect(lock.pinched).toBe(loose);
    // One that holds has nothing left to push, and is no push.
    expect(lock.push(pinched)).toBe(false);
    expect(lock.pushes).toBe(3);
  });

  it.each(PUZZLE_LEVELS)('lets the wire feel each spring without lifting or disturbing a partially set lock at level %i', level => {
    for (const seed of SEEDS.slice(0, 32)) {
      const lock = deal(seed, level);
      lock.push(lock.pinched!);
      lock.update(0.25);
      lock.release();
      const restored = deal(seed, level);
      expect(restored.resume(0, lock.heights[lock.pinched!]!, lock.pushes)).toBe(true);
      for (const next of lock.order) {
        const heights = [...restored.heights];
        const contacts = heights.map((_, pin) => restored.contact(pin));
        expect(contacts.filter(value => value === 'binding')).toEqual(['binding']);
        expect(contacts.filter(value => value === 'set')).toHaveLength(restored.held);
        expect(contacts[next]).toBe('binding');
        expect(restored.heights).toEqual(heights);
        expect(restored.pushes).toBe(restored.held + 1);
        restored.push(next);
        expect(restored.brace()).toBe(true);
        restored.lift(restored.cuts[next]! - restored.heights[next]! + 0.02);
        expect(restored.release()).toContain('set');
      }
    }
  });

  it.each(PUZZLE_LEVELS)('lets a hand guide the wire and stop at the edge for one push per pin at level %i', level => {
    const lock = deal(17, level);
    for (const pin of lock.order) {
      expect(lock.push(pin)).toBe(true);
      lock.update(0.1);
      const gap = lock.cuts[pin]! - lock.heights[pin]!;
      expect(lock.lift(gap / 2)).toEqual([]);
      const at = lock.heights[pin]!;
      expect(lock.update(5)).toEqual([]);
      expect(lock.heights[pin]).toBe(at);
      expect(lock.lift(gap / 2 + 0.01)).toEqual(['level']);
      expect(lock.update(2)).toEqual([]);
      expect(lock.release()).toContain('set');
      expect(lock.holds(pin)).toBe(true);
    }
    expect(lock.pushes).toBe(lock.order.length);
    expect(lock.pinched).toBeUndefined();
  });

  it('lets loose pins fall, resumes timing on a fresh grip, and snaps on a single overlong stroke', () => {
    const lock = deal(13);
    const binding = lock.pinched!, loose = lock.order[1]!;
    expect(lock.lift(1)).toEqual([]);
    lock.push(loose);
    expect(lock.lift(0.1)).toEqual(['top']);
    expect(lock.release()).toEqual([]);
    lock.push(binding);
    lock.lift(0.1);
    lock.update(1);
    expect(lock.heights[loose]).toBe(0);
    lock.release();
    lock.push(binding);
    const height = lock.heights[binding]!;
    lock.update(0.1);
    expect(lock.heights[binding]).toBeGreaterThan(height);
    expect(lock.lift(2)).toEqual(['level', 'snapped']);
    expect(lock.release()).toEqual([]);
    expect(lock.push(binding)).toBe(false);
  });

  it.each(PUZZLE_LEVELS)('braces a rising pin without setting it, charging a second push or stopping a loose one at level %i', level => {
    const lock = deal(12, level);
    const [pin, loose] = lock.order as readonly [number, number];
    expect(lock.brace()).toBe(false);
    lock.push(loose);
    expect(lock.brace()).toBe(false);
    expect(lock.update(.4)).toContain('top');
    lock.release();
    lock.push(pin);
    lock.update(toEdge(lock) / 2);
    const height = lock.heights[pin]!;
    expect(lock.brace()).toBe(true);
    expect(lock.update(10)).toEqual([]);
    expect(lock.heights[pin]).toBe(height);
    expect(lock.held).toBe(0);
    expect(lock.lift(lock.cuts[pin]! - height + .02)).toEqual(['level']);
    expect(lock.release()).toEqual(['set']);
    expect(lock.pushes).toBe(2);
    lock.push(loose);
    expect(lock.update(4)).toEqual(['level', 'snapped']);
  });

  it('snaps the wire on whoever keeps pushing, and is over', () => {
    const lock = deal(9);
    lock.push(lock.pinched!);
    expect(lock.update(10)).toEqual(['level', 'snapped']);
    expect(lock.release()).toEqual([]);
    expect(lock.push(lock.pinched!)).toBe(false);
    expect(lock.update(1)).toEqual([]);
    expect(lock.held).toBe(0);
  });

  it.each(PUZZLE_LEVELS)('opens for a hand that comes near and finishes in small pushes on the slowest frames, for free, at level %i', level => {
    for (const seed of SEEDS) {
      const lock = deal(seed, level);
      // Up to two frames short of the edge, then two frames past it: neither depends on a quick hand.
      const { minutes, last } = pick(lock, each => {
        const frames = Math.floor(toEdge(each) / SLOWEST_FRAME);
        return (frames > 2 ? frames - 2 : frames + 1) * SLOWEST_FRAME;
      });
      expect(last).toContain('open');
      expect(minutes).toBe(0);
    }
  });

  it('leaves less room past the edge as the week goes on, never less than a reaction shy of a guess', () => {
    const room = PUZZLE_LEVELS.map(level => shapeOf(level).play / PIN.stiff);
    expect([...room].sort((a, b) => b - a)).toEqual(room);
    expect(Math.min(...room)).toBeGreaterThan(.2);
    expect(PUZZLE_LEVELS.map(level => shapeOf(level).pins)).toEqual([3, 4, 5]);
  });

  it('charges whoever tries the pins one after the other, not whoever looks', () => {
    const middle = (lock: PinLock) => toEdge(lock) + shapeOf(2).play / PIN.stiff / 2;
    const looks = SEEDS.map(seed => pick(deal(seed, 2), middle).minutes);
    expect(Math.max(...looks)).toBe(0);
    const tries = SEEDS.map(seed => {
      const lock = deal(seed, 2);
      let minutes = 0;
      while (lock.pinched !== undefined) {
        for (const pin of lock.cuts.keys()) {
          if (lock.holds(pin) || pin === lock.pinched) continue;
          lock.push(pin);
          minutes += lock.toll;
          lock.update(.2);
          lock.release();
        }
        lock.push(lock.pinched);
        minutes += lock.toll;
        lock.update(middle(lock));
        lock.release();
      }
      return minutes;
    });
    expect(Math.min(...tries)).toBeGreaterThanOrEqual(PIN_FUMBLE.minutesPerPush);
  });

  it('does not depend on the frame rate', () => {
    const heights = [1 / 20, 1 / 60, 1 / 144].map(frame => {
      const lock = deal(12, 1);
      lock.push(lock.pinched!);
      for (let time = 0; time < .5 - 1e-9; time += frame) lock.update(Math.min(frame, .5 - time));
      return lock.heights[lock.pinched!]!;
    });
    for (const height of heights) expect(height).toBeCloseTo(heights[0]!, 9);
  });

  it('is picked up as it was left, short of holding', () => {
    const before = deal(7, 1);
    before.push(before.pinched!);
    before.update(toEdge(before) + .1);
    before.release();
    const [first, second] = before.order as readonly [number, number];
    const back = deal(7, 1);
    expect(back.resume(1, .3, 5)).toBe(true);
    expect(back).toMatchObject({ held: 1, pushes: 5, pinched: second });
    expect(back.heights[first]).toBe(back.cuts[first]);
    expect(back.heights[second]).toBe(.3);
    expect(back.heights.filter(height => height === 0)).toHaveLength(2);
    for (const [held, height, pushes] of [[1, before.cuts[second]!, 5], [1, shapeOf(1).tell / 2, 5], [1, .3, 0], [4, .3, 5]] as const) {
      expect(deal(7, 1).resume(held, height, pushes)).toBe(false);
    }
  });
});
