import { describe, expect, it } from 'vitest';
import { nailGives, PILE_SECONDS, stackGoes, WEIGHT_SECONDS, weightDrops, type Placed } from '../src/scenes/catch-falls';

/** How long a lost board stays up before its report (`MISSED_SECONDS` in src/scenes/scavenge.ts). */
const SEEN = 0.9;
const frames = (seconds: number): number[] => Array.from({ length: Math.round(seconds * 60) + 1 }, (_, i) => i / 60);

describe('the tool board off its nail', () => {
  it.each([-14, 9])('falls from where it hung, ever faster, turning the way it leaned (%s°)', turn => {
    const from: Placed = { x: 210, y: 40, turn };
    expect(nailGives(from, 0)).toEqual(from);
    const falls = frames(SEEN).map(since => nailGives(from, since));
    const steps = falls.slice(1).map((at, i) => at.y - falls[i]!.y);
    steps.slice(1).forEach((step, i) => expect(step).toBeGreaterThan(steps[i]!));
    for (const at of falls.slice(1)) expect(Math.sign(at.turn - turn)).toBe(Math.sign(turn));
    // The picture is 200 high: it is out of it well before the report.
    expect(nailGives(from, 0.5).y).toBeGreaterThan(200);
  });
});

describe('the chairs coming apart', () => {
  const STACK = 176, CHAIRS = 4;
  /** Four chairs, one on the other, leaning a little more the higher they are. */
  const standing = (up: number, side: number): Placed => ({ x: STACK + side * up * 3, y: 163 - up * 9, turn: side * (2 + up) });

  it.each([1, -1] as const)('starts from the leaning stack and ends flat on the ground, on side %s', side => {
    for (let up = 0; up < CHAIRS; up++) {
      const from = standing(up, side);
      const start = stackGoes(from, up, side, STACK, 0);
      expect(start.x).toBeCloseTo(from.x);
      expect(start.y).toBeCloseTo(from.y);
      expect(start.turn).toBeCloseTo(from.turn);
      const down = stackGoes(from, up, side, STACK, SEEN);
      expect(down).toEqual(stackGoes(from, up, side, STACK, SEEN + 1));
      expect(Math.sign(down.x - STACK)).toBe(side);
      expect(Math.sign(down.turn)).toBe(side);
      expect(Math.abs(down.turn)).toBeGreaterThan(75);
    }
  });

  it('throws the highest farthest, and no chair onto another', () => {
    const lying = Array.from({ length: CHAIRS }, (_, up) => stackGoes(standing(up, 1), up, 1, STACK, SEEN).x);
    lying.slice(1).forEach((x, i) => expect(x - lying[i]!).toBeGreaterThan(15));
  });

  it('never jumps: from one picture to the next no chair moves farther than a fall can carry it', () => {
    for (let up = 0; up < CHAIRS; up++) {
      const from = standing(up, 1);
      const path = frames(SEEN).map(since => stackGoes(from, up, 1, STACK, since));
      path.slice(1).forEach((at, i) => {
        const before = path[i]!;
        expect(Math.hypot(at.x - before.x, at.y - before.y)).toBeLessThan(16);
        expect(Math.abs(at.turn - before.turn)).toBeLessThan(14);
      });
    }
  });

  it('is all down and still before the report covers it', () => {
    expect(PILE_SECONDS.first + PILE_SECONDS.each * (CHAIRS - 1) + PILE_SECONDS.bounce).toBeLessThan(SEEN);
  });
});

describe('what a broken line was holding up', () => {
  it('gathers speed until something stops it', () => {
    const falls = frames(WEIGHT_SECONDS).filter(since => since < WEIGHT_SECONDS).map(weightDrops);
    expect(falls[0]).toBe(0);
    const steps = falls.slice(1).map((down, i) => down - falls[i]!);
    steps.slice(1).forEach((step, i) => expect(step).toBeGreaterThan(steps[i]!));
    expect(weightDrops(WEIGHT_SECONDS)).toBe(1);
  });

  it('never goes through what stops it, rocks a little, and is still before the report', () => {
    const after = frames(SEEN).filter(since => since >= WEIGHT_SECONDS).map(weightDrops);
    expect(Math.max(...after)).toBeLessThanOrEqual(1);
    expect(Math.min(...after)).toBeGreaterThan(0.9);
    expect(Math.min(...after)).toBeLessThan(0.98);
    expect(weightDrops(SEEN)).toBeGreaterThan(0.999);
  });
});
