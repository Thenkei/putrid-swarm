import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { drawMobStride } from '../src/render/infected';
import gait from '../src/render/mob-gaits.json';
import { strideBeat, supportAt, waitingBeat } from '../src/render/mob-stride';

const actors = ['shambler', 'brute', 'runner', 'dog', 'boar', 'deer'] as const;
const mode = vi.hoisted(() => ({ reduced: false }));
const atlas = vi.hoisted(() => ({ img: { naturalWidth: 1536, naturalHeight: 608 } }));
vi.mock('../src/render/lighting', () => ({ calmMotion: () => mode.reduced }));
vi.mock('../src/engine/assets', () => ({ sprite: (key: string) => key.startsWith('mob_gait_') ? atlas : undefined }));

describe('weight on the painted stride', () => {
  it.each(actors)('registers the support against both views of the %s', async type => {
    const { columns, cellHeight, cellWidth, frames, inkHeight } = gait;
    const { data, info } = await sharp('public/assets/sprites/mob_gait_' + type + '.webp')
      .ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
    const pixels = Array.from({ length: cellWidth }, (_, x) => x);
    for (let i = 0; i < frames * 2; i++) {
      const offset = (i % columns) * cellWidth + Math.floor(i / columns) * cellHeight * info.width;
      const row = (y: number) => pixels.filter(x => data[offset + y * info.width + x]! >= 125);
      let bottom = cellHeight - 1;
      while (bottom > 0 && row(bottom).length < 3) bottom--;
      const sole = [...row(bottom), ...row(bottom - 1), ...row(bottom - 2)];
      const centre = Math.round(sole.reduce((a, x) => a + x, 0) / sole.length - cellWidth / 2);
      expect(supportAt(type, i, false)! * inkHeight).toBeCloseTo(centre);
      expect(supportAt(type, i, true)! * inkHeight).toBeCloseTo(-centre);
    }
  });

  it.each(actors)('keeps the %s continuous over the loop and rests in place', type => {
    const a = strideBeat(type, 0)!, b = strideBeat(type, 1 - 1e-8)!;
    expect(a.up).toBeCloseTo(b.up, 6);
    expect(a.lean).toBeCloseTo(b.lean, 6);
    expect(a.squash).toBeCloseTo(b.squash, 6);
    expect(waitingBeat(type, 0, .24).squash).toBe(1);
    expect(waitingBeat(type, 1.5, .24)).toEqual(waitingBeat(type, 1.5, .24));
    expect(waitingBeat(type, 1.5, .24)).not.toEqual(waitingBeat(type, 1.5, .89));
    const heights = Array.from({ length: 64 }, (_, i) => strideBeat(type, i / 64)!.up);
    const takeoffs = heights.filter((v, i) => v > 0 && heights[i - 1] === 0);
    expect(takeoffs.length).toBe(type === 'runner' ? 2 : type === 'shambler' || type === 'brute' ? 0 : 1);
  });

  it('lands the runner on the painted contacts before the knee compresses', () => {
    for (const phase of [.375, .875]) {
      expect(strideBeat('runner', phase - .125)!.up).toBeGreaterThan(.04);
      expect(strideBeat('runner', phase)!.up).toBe(0);
      expect(strideBeat('runner', phase + .08)!.squash).toBeLessThan(.95);
    }
  });

  it('holds a single planted pose in reduced motion and repeats the articulated run by distance', () => {
    function draw(phase: number) {
      const calls: unknown[][] = [];
      const ctx = new Proxy({}, { get: (_, key) => (...args: unknown[]) => calls.push([key, ...args]) });
      expect(drawMobStride(ctx as CanvasRenderingContext2D, 'runner', phase, 64)).toBe(true);
      return calls;
    }
    const sprint = draw(.25);
    expect(sprint).toEqual(draw(2.25));
    expect(sprint).not.toEqual(draw(.875));
    expect(sprint.filter(c => c[0] === 'drawImage')).toHaveLength(3);
    mode.reduced = true;
    expect(draw(.25)).toEqual(draw(.875));
    expect(draw(.25).filter(c => c[0] === 'drawImage')).toHaveLength(1);
  });
});
