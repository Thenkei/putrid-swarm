import { describe, expect, it } from 'vitest';
import { blink, breath, lidsDown, nod, sway, swung } from '../src/render/alive';

const over = (seconds: number, step = 1 / 120): number[] => Array.from({ length: Math.round(seconds / step) + 1 }, (_, i) => i * step);

describe('a body that is alive', () => {
  it('sways a little all the time and never past its reach', () => {
    const seen = over(60).map(t => sway(t, .2, 3));
    expect(Math.max(...seen)).toBeGreaterThan(.7);
    expect(Math.min(...seen)).toBeLessThan(-.7);
    expect(Math.max(...seen.map(Math.abs))).toBeLessThanOrEqual(1);
  });

  it('breathes in and out again without a jerk, and rests between two breaths', () => {
    const seen = over(8).map(t => breath(t, 4));
    expect(Math.max(...seen)).toBeGreaterThan(.97);
    expect(Math.min(...seen)).toBe(0);
    for (let i = 1; i < seen.length; i++) expect(Math.abs(seen[i]! - seen[i - 1]!)).toBeLessThan(.02);
    expect(breath(3.8, 4)).toBe(0);
    expect(breath(1.6, 4)).toBeCloseTo(breath(5.6, 4), 9);
  });

  it('blinks once in every stretch of time, for a moment, and each at its own hour', () => {
    const shut = (seed: number): number[] => {
      const from: number[] = [];
      let was = false;
      for (const t of over(120)) {
        const is = blink(t, seed) > .9;
        if (is && !was) from.push(t);
        was = is;
      }
      return from;
    };
    const first = shut(1);
    // One in every four seconds, and now and then a second right after it.
    expect(first.length).toBeGreaterThanOrEqual(30);
    expect(first.length).toBeLessThan(45);
    expect(shut(2)).not.toEqual(first);
    expect(over(120).filter(t => blink(t, 1) > .9).length / (120 * 120)).toBeLessThan(.05);
    for (const t of over(120)) {
      expect(blink(t, 1)).toBeGreaterThanOrEqual(0);
      expect(blink(t, 1)).toBeLessThanOrEqual(1);
    }
  });

  it('shuts its eyes all the way, and opens them again all the way', () => {
    expect(lidsDown(0)).toBe(1);
    expect(lidsDown(-.1)).toBe(0);
    expect(lidsDown(.2)).toBe(0);
  });

  it('nods from just before the word it leans on until half a second after it', () => {
    expect(nod(-.11)).toBe(0);
    expect(nod(.05)).toBe(1);
    expect(nod(.51)).toBe(0);
  });

  it('settles after a knock, and does not move before it', () => {
    expect(swung(-1)).toBe(0);
    expect(swung(0)).toBe(0);
    const late = over(8).filter(t => t > 5).map(t => Math.abs(swung(t)));
    expect(Math.max(...over(1).map(t => Math.abs(swung(t))))).toBeGreaterThan(.6);
    expect(Math.max(...late)).toBeLessThan(.006);
  });
});
