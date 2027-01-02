import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEGREE, type Piece, type Sheet } from '../src/render/cutout';
import { drawGlow, drawMist, drawStems, windOn, type Stem } from '../src/render/living-plate';
import { recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ calm: false }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
beforeEach(() => { env.calm = false; });

const art = { img: { key: 'sheet' } } as unknown as Sheet;
const piece: Piece = [0, 0, 60, 90, 300, 500];
const tuft: Stem = { piece, root: [330, 590], lean: 4 * DEGREE };
const turns = (log: Log): number[] => log.filter(([name]) => name === 'rotate').map(([, turn]) => turn as number);
const minute = Array.from({ length: 60 * 60 }, (_, i) => i / 60);

describe('what grows on a painting', () => {
  it('leans with the gusts, never much further than it may, and without a jerk', () => {
    let before = windOn(tuft.root, 0);
    const seen = minute.map(t => {
      const wind = windOn(tuft.root, t);
      expect(Math.abs(wind - before)).toBeLessThan(.08);
      before = wind;
      return wind;
    });
    expect(Math.max(...seen)).toBeGreaterThan(.5);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1.15);
    expect(Math.min(...seen)).toBeGreaterThan(-.15);
  });

  it('is reached by a gust one after the other', () => {
    const peak = (x: number): number => minute.slice(0, 600).reduce((best, t) => (windOn([x, 500], t) > windOn([x, 500], best) ? t : best), 0);
    expect(peak(200)).not.toBeCloseTo(peak(900), 1);
  });

  it('follows the wind later when it is long and loose', () => {
    expect(windOn(tuft.root, 7, .5)).toBe(windOn(tuft.root, 6.5));
  });

  it('is turned about its root, and stands as it was painted for somebody who asked for less motion', () => {
    const { ctx, log, depth } = recorder();
    drawStems(ctx, art, [tuft, { ...tuft, lean: -2 * DEGREE }], 3.2);
    expect(depth()).toBe(0);
    const [stands, hangs] = turns(log) as [number, number];
    expect(stands).toBeCloseTo(windOn(tuft.root, 3.2) * 4 * DEGREE, 9);
    expect(Math.sign(hangs)).toBe(-Math.sign(stands));
    env.calm = true;
    const still = recorder();
    drawStems(still.ctx, art, [tuft], 3.2);
    expect(turns(still.log).map(Math.abs)).toEqual([0]);
  });
});

describe('a flame in a painting', () => {
  const lights = (t: number, calm = false): number => {
    const { ctx, log, depth } = recorder();
    drawGlow(ctx, art, piece, t, 5, .2, .9, calm);
    expect(depth()).toBe(0);
    expect(log).toContainEqual(['=globalCompositeOperation', 'lighter']);
    return log.find(([name]) => name === '=globalAlpha')![1] as number;
  };

  it('wavers between its two lights', () => {
    const seen = minute.map(t => lights(t));
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(.2);
    expect(Math.max(...seen)).toBeLessThanOrEqual(.9);
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(.35);
  });

  it('holds still in the middle of them with reduced motion', () => {
    expect(new Set(minute.slice(0, 90).map(t => lights(t, true)))).toEqual(new Set([.55]));
  });
});

describe('mist over a painting', () => {
  it('goes by without a beginning: one bank is gone when it starts again, and both together are always as thick', () => {
    const at = (t: number) => {
      const { ctx, log, depth } = recorder();
      drawMist(ctx, art, piece, t, 120, 20, 24);
      expect(depth()).toBe(0);
      const alphas = log.filter(([name]) => name === '=globalAlpha').map(([, a]) => a as number);
      const places = log.filter(([name]) => name === 'drawImage').map(call => [call[6], call[7]] as [number, number]);
      return { alphas, places };
    };
    for (const t of minute.filter((_, i) => i % 15 === 0)) {
      const { alphas, places } = at(t);
      expect(alphas[0]! + alphas[1]!).toBeCloseTo(1, 9);
      for (const [x, y] of places) {
        expect(Math.abs(x - 300)).toBeLessThanOrEqual(60);
        expect(Math.abs(y - 500)).toBeLessThanOrEqual(10);
      }
    }
  });
});
