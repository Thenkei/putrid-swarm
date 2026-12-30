import { expect, it } from 'vitest';
import { COW_TOP_SPEED, COW_WIDTH, cowBolts } from '../src/render/vachette-cow';

const FRAME = 1 / 60;
const flight = (from: number, seconds: number) => Array.from({ length: Math.round(seconds / FRAME) + 1 }, (_, i) => cowBolts(from, i * FRAME));

it('balks at the gate, turns round, then gallops back faster and faster, never by a jump', () => {
  const frames = flight(40, .9);
  expect(frames[0]).toMatchObject({ x: 40, turned: false, lift: 0 });
  const turn = frames.findIndex(({ turned }) => turned);
  expect(turn * FRAME).toBeGreaterThan(.1);
  expect(turn * FRAME).toBeLessThan(.2);
  expect(frames.slice(turn).every(({ turned }) => turned)).toBe(true);
  frames.forEach(({ x, lift, pitch, cel }, i) => {
    expect(cel).toBeGreaterThanOrEqual(0);
    expect(cel).toBeLessThan(24);
    expect(lift).toBeGreaterThanOrEqual(0);
    expect(Math.abs(pitch)).toBeLessThan(8);
    const before = frames[i - 1];
    if (!before) return;
    expect(Math.abs(x - before.x)).toBeLessThan(3);
    if (i > turn) expect(before.x).toBeGreaterThan(x);
  });
  const speed = (frames.at(-2)!.x - frames.at(-1)!.x) / FRAME;
  expect(speed).toBeGreaterThan(5 * COW_TOP_SPEED);
});

it('is out of the arena while the lost board is still up, from the first gate', () => {
  expect(cowBolts(36, .85).x).toBeLessThan(-COW_WIDTH / 2);
});
