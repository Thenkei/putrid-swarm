import { afterEach, expect, it, vi } from 'vitest';
import { GRID_H, GRID_W } from '../src/core/map';
import { yardFringe, YARD_OVERVIEW } from '../src/render/yard-depth';
import { fallingLeaves, leafDrift } from '../src/render/yard-leaves';
import * as wind from '../src/render/wind';

const mode = vi.hoisted(() => ({ reduced: false }));
vi.mock('../src/render/lighting', () => ({ calmMotion: () => mode.reduced }));
vi.mock('../src/engine/assets', () => ({ sprite: () => ({ img: {}, w: 200, h: 180 }) }));
afterEach(() => {
  mode.reduced = false;
  vi.restoreAllMocks();
});

const view = { x: 24, y: 30, w: 1280, h: 720, cx: GRID_W / 2, cy: GRID_H / 2, zoom: YARD_OVERVIEW };

function fringe(time: number, rot: 0 | 1) {
  const tips: number[] = [], leaves: number[][] = [];
  let at: number[] = [];
  const noop = () => {};
  const ctx = {
    globalAlpha: 1, save: noop, restore: noop, beginPath: noop, rect: noop, clip: noop, scale: noop,
    quadraticCurveTo: noop, moveTo: noop, lineTo: noop, stroke: noop, fill: () => leaves.push(at),
    translate: (x: number, y: number) => { at = [x, y]; },
    rotate: (angle: number) => { at.push(angle); }, drawImage: () => tips.push(at[2]!),
  };
  yardFringe(ctx as unknown as CanvasRenderingContext2D, { ...view, rot }, time);
  return { tips, leaves };
}

it('keeps the displacement earned in a gust when the air goes still', () => {
  vi.spyOn(wind, 'windAt').mockImplementation(time => Math.max(0, 1 - time / 2));
  const displacement = (age: number) => leafDrift(0, age, 11, 6, .25);
  expect(displacement(0)).toBe(0);
  expect(displacement(.5)).toBeCloseTo(.4375);
  expect(displacement(2)).toBeCloseTo(1);
  expect(displacement(4.5)).toBeCloseTo(1);
});

it('carries the same leaves in the other screen direction when turning the camera', () => {
  const front = fringe(6.7, 0), back = fringe(6.7, 1);
  expect(front.leaves.length).toBeGreaterThan(0);
  front.leaves.forEach(([x, y], i) => {
    expect(x! + back.leaves[i]![0]!).toBeCloseTo(view.w + 2 * view.x);
    expect(y).toBe(back.leaves[i]![1]);
  });
  const later = fringe(8.9, 0);
  expect(later.tips).not.toEqual(front.tips);
  expect(later.leaves).not.toEqual(front.leaves);
  expect(fringe(6.7, 0)).toEqual(front);
});

it.each([0, 1] as const)('holds all foreground stems and suppresses leaf falls with reduced motion, camera %i', rot => {
  mode.reduced = true;
  const start = fringe(2.1, rot);
  expect(start.tips).toHaveLength(5);
  expect(start.leaves).toHaveLength(0);
  expect(fringe(27.5, rot)).toEqual(start);
  expect([...fallingLeaves(9.42)]).toHaveLength(0);
});
