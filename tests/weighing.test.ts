import { describe, expect, it } from 'vitest';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { createRng } from '../src/core/rng';
import { PAN_ROOM, SCALE_FUMBLE, Weighing } from '../src/core/weighing';

const deal = (seed: number, level: 0 | 1 | 2) => new Weighing(createRng(seed), PUZZLE_CURVE[level].scale);
const SEEDS = Array.from({ length: 300 }, (_, seed) => seed);

/** Weighs things one at a time and stops as soon as one already known makes up what is missing. Answers with the minutes lost. */
function sizeUp(scales: Weighing): number {
  let minutes = 0;
  const put = (index: number) => {
    const result = scales.move(index);
    minutes += scales.lastMinutes;
    return result;
  };
  for (let i = 0; i < scales.goods.length; i++) {
    expect(put(i)).toBe('light');
    const mate = [...scales.known].find(j => j !== i && scales.goods[j] === scales.missing);
    if (mate !== undefined) {
      expect(put(mate)).toBe('level');
      return minutes;
    }
    expect(put(i)).toBe('off');
  }
  throw new Error('no pair makes the weight');
}

describe('the scales', () => {
  it.each(PUZZLE_LEVELS)('deals things of their own weight, two of which are level, at level %i', level => {
    const shape = PUZZLE_CURVE[level].scale;
    for (const seed of SEEDS) {
      const { goods, target } = deal(seed, level);
      expect(goods).toHaveLength(shape.tags);
      expect(new Set(goods).size).toBe(shape.tags);
      expect(Math.min(...goods)).toBeGreaterThanOrEqual(1);
      expect(Math.max(...goods)).toBeLessThanOrEqual(shape.heaviest);
      const sums = goods.flatMap((a, i) => goods.slice(i + 1).map(b => a + b));
      expect(sums).toContain(target);
      // A first weighing never ends the search, and a blind second one can.
      expect(Math.max(...goods)).toBeLessThan(target);
      expect(Math.max(...sums)).toBeGreaterThan(target);
    }
  });

  it.each(PUZZLE_LEVELS)('never costs a careful hand a minute at level %i', level => {
    for (const seed of SEEDS) expect(sizeUp(deal(seed, level))).toBe(0);
  });

  it.each(PUZZLE_LEVELS)('pairs honest tickets, never the answer, and lets a reader finish early at level %i', level => {
    for (const seed of SEEDS) {
      const scales = deal(seed, level);
      const { goods, tags, target } = scales;
      const lots = new Set<string>();
      const readings = goods.map((_, i) => scales.preview(i, true));
      expect(readings.every(weight => weight === null)).toBe(true);
      for (const [i, tag] of tags.entries()) {
        if (tag) {
          expect(tag.other).not.toBe(i);
          expect(tags[tag.other]).toEqual({ letter: tag.letter, total: tag.total, other: i });
          expect(tag.total).toBe(goods[i]! + goods[tag.other]!);
          expect(tag.total).not.toBe(target);
          if (lots.has(tag.letter)) continue;
          lots.add(tag.letter);
        }
        expect(scales.move(i)).toBe('light');
        readings[i] = scales.load;
        if (tag) {
          readings[tag.other] = tag.total - scales.load;
          expect(scales.inferred(tag.other)).toBe(readings[tag.other]);
          expect(scales.preview(tag.other, true)).toBe(tag.total);
          expect(scales.known.has(tag.other)).toBe(false);
        }
        scales.move(i);
      }
      expect(lots.size).toBe(Math.floor(goods.length / 2));
      expect(readings).toEqual(goods);
      expect(scales.weighings).toBe(Math.ceil(goods.length / 2));
      const a = readings.findIndex((weight, i) => readings.some((other, j) => j !== i && weight! + other! === target));
      expect(scales.move(a)).toBe('light');
      const b = readings.findIndex((weight, i) => i !== a && weight === scales.missing);
      expect(scales.preview(b, true)).toBe(target);
      expect(scales.move(b)).toBe('level');
      expect(scales.weighings).toBeLessThan(scales.free);
    }
  });

  it('rebuilds calculated weights from a saved pan and leaves its actual weighings alone', () => {
    const scales = deal(17, 2);
    const i = scales.tags.findIndex(Boolean), mate = scales.tags[i]!.other;
    scales.move(mate);
    const restored = deal(17, 2);
    expect(restored.resume(scales.on, [...scales.known], scales.weighings)).toBe(true);
    expect(restored.tags).toEqual(scales.tags);
    expect(restored.inferred(i)).toBe(scales.goods[i]);
    expect(restored.preview(i, true)).toBe(scales.tags[i]!.total);
    expect(restored.known).toEqual(new Set([mate]));
    expect(restored.weighings).toBe(1);
    restored.move(mate);
    restored.move(i);
    expect(restored.inferred(i)).toBeNull();
    expect(restored.weighings).toBe(2);
  });

  it('lets a ticket predict a direct exchange on a full pan, never weighing all three together', () => {
    const pan = deal(4, 0);
    // The light member of lot A (1 kg) and another piece (4 kg) sit on the
    // pan. The other half of A is 7 kg. Replacing the first item makes 11.
    pan.move(4);
    pan.move(1);
    expect(pan.preview(0, true)).toBeNull();
    expect(pan.preview(0, true, 4)).toBe(pan.target);
    expect(pan.preview(3, true, 4)).toBeNull();
    expect(pan.known.has(0)).toBe(false);
    expect(pan.move(0, 4)).toBe('level');
    expect(pan.on).toEqual([0, 1]);
    expect(pan.weighings).toBe(3);
    expect(pan.known).toEqual(new Set([4, 1, 0]));
  });

  it('keeps the normal charge, save and overload rules on exchanges', () => {
    const pan = deal(4, 0);
    pan.resume([0, 4], [0, 1, 4], pan.free);
    expect(pan.move(0, 4)).toBe('full');
    expect(pan.move(2, 1)).toBe('full');
    expect(pan.weighings).toBe(pan.free);
    expect(pan.move(3, 0)).toBe('light');
    expect(pan.lastMinutes).toBe(SCALE_FUMBLE.minutesPerWeighing);
    expect(pan.on).toEqual([3, 4]);
    const restored = deal(4, 0);
    expect(restored.resume(pan.on, [...pan.known], pan.weighings)).toBe(true);
    expect(restored.load).toBe(pan.load);
    expect(restored.preview(0, true, 4)).toBeGreaterThan(restored.target);
    expect(restored.move(0, 4)).toBe('heavy');
    expect(restored.lastMinutes).toBe(SCALE_FUMBLE.minutesPerWeighing);
  });

  it.each(PUZZLE_LEVELS)('is not to be had by putting two things on and hoping, at level %i', level => {
    const results = SEEDS.map(seed => {
      const scales = deal(seed, level);
      scales.move(0);
      return scales.move(1);
    });
    const share = (result: string) => results.filter(r => r === result).length / results.length;
    expect(share('level')).toBeLessThan(0.25);
    expect(share('heavy')).toBeGreaterThan(0.15);
  });

  it.each(PUZZLE_LEVELS)('shows by eye which things are the heavier, but not what they weigh, at level %i', level => {
    let sure = 0;
    for (const seed of SEEDS) {
      const { goods, ranks, target } = deal(seed, level);
      expect([...ranks].sort((a, b) => a - b)).toEqual(goods.map((_, i) => i));
      goods.forEach((a, i) => goods.forEach((b, j) => { if (a > b) expect(ranks[i]!).toBeGreaterThan(ranks[j]!); }));
      // Whoever takes the weights for evenly spread and puts the best pair on at once.
      const guess = (i: number) => (ranks[i]! + 1) * (PUZZLE_CURVE[level].scale.heaviest + 1) / (goods.length + 1);
      const pairs = goods.flatMap((_, i) => goods.slice(i + 1).map((_, k) => [i, i + 1 + k] as const));
      const [i, j] = pairs.reduce((best, pair) => {
        const off = ([a, b]: readonly [number, number]) => Math.abs(guess(a) + guess(b) - target);
        return off(pair) < off(best) ? pair : best;
      });
      if (goods[i]! + goods[j]! === target) sure++;
    }
    expect(sure / SEEDS.length).toBeLessThan(0.5);
  });

  it('tells what a thing weighs once it has carried it, and holds two at most', () => {
    const scales = deal(4, 0);
    const byWeight = scales.goods.map((_, i) => i).sort((a, b) => scales.goods[a]! - scales.goods[b]!);
    const [light, next, third] = byWeight as [number, number, number];
    expect(scales.missing).toBe(scales.target);
    expect(scales.move(light)).toBe('light');
    expect(scales.known).toEqual(new Set([light]));
    expect(scales.missing).toBe(scales.target - scales.goods[light]!);
    expect(scales.goods[light]! + scales.goods[next]!).toBeLessThan(scales.target);
    expect(scales.move(next)).toBe('light');
    expect(scales.on).toHaveLength(PAN_ROOM);
    // No room: nothing is weighed, nothing is learnt, nothing is paid.
    expect(scales.move(third)).toBe('full');
    expect(scales.weighings).toBe(2);
    expect(scales.known.has(third)).toBe(false);
    expect(scales.move(light)).toBe('off');
    expect(scales.known.has(light)).toBe(true);
  });

  it('only predicts known loads and never reveals or bills a weighing by previewing it', () => {
    const scales = deal(6, 0);
    const order = scales.goods.map((_, i) => i).sort((a, b) => scales.goods[a]! - scales.goods[b]!);
    const [light, next, heavy] = [order[0]!, order[1]!, order.at(-1)!];
    expect(scales.preview(light)).toBeNull();
    expect(scales.weighings).toBe(0);
    scales.move(heavy);
    scales.move(heavy);
    scales.move(light);
    expect(scales.preview(light)).toBe(0);
    expect(scales.preview(heavy)).toBe(scales.goods[light]! + scales.goods[heavy]!);
    expect(scales.preview(next)).toBeNull();
    expect(scales.known.has(next)).toBe(false);
    expect(scales.weighings).toBe(2);
    scales.move(next);
    expect(scales.preview(heavy)).toBeNull();
    expect(scales.preview(light)).toBe(scales.goods[next]);
    expect(scales.on).toEqual([light, next]);
  });

  it('charges every weighing past those of the search, and never for taking one off', () => {
    const scales = deal(7, 1);
    for (let n = 1; n <= scales.free + 3; n++) {
      scales.move(0);
      expect(scales.lastMinutes).toBe(n > scales.free ? SCALE_FUMBLE.minutesPerWeighing : 0);
      expect(scales.move(0)).toBe('off');
      expect(scales.lastMinutes).toBe(0);
    }
  });

  it('comes back only as it can have been left', () => {
    const resume = (on: number[], known: number[], weighings: number) => deal(3, 0).resume(on, known, weighings);
    const { goods, target } = deal(3, 0);
    expect(resume([0], [0], 1)).toBe(true);
    expect(resume([], [0, 2], 5)).toBe(true);
    const pair = goods.flatMap((a, i) => goods.map((b, j) => [i, j, a + b] as const)).find(([i, j, sum]) => i < j && sum >= target)!;
    expect(resume([pair[0], pair[1]], [pair[0], pair[1]], 2)).toBe(false);
    for (const [on, known, weighings] of [[[], [], 0], [[1], [0], 1], [[0], [0], 0], [[0, 0], [0], 2], [[], [9], 1], [[], [-1], 1], [[], [0, 0], 2]] as [number[], number[], number][]) {
      expect(resume(on, known, weighings)).toBe(false);
    }
    const back = deal(3, 0);
    back.resume([pair[0], pair[1]], [pair[0], pair[1]], 2);
    expect([back.on, back.known.size, back.weighings]).toEqual([[], 0, 0]);
    back.resume([0], [0, 1], 4);
    expect([back.on, [...back.known], back.weighings, back.missing]).toEqual([[0], [0, 1], 4, target - goods[0]!]);
  });
});
