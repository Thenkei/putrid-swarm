import { describe, expect, it } from 'vitest';
import { streakOf, tiles, whipIn, whipOut } from '../src/render/whip';

const W = 1280, SIDE = 0.2;

describe('a turn of the head between two pictures', () => {
  it('leaves from rest, crosses the cut at full speed and comes to rest', () => {
    expect(whipOut(-1, W)).toBeCloseTo(0);
    expect(whipOut(1, W)).toBe(-W);
    expect(whipIn(0, W)).toBe(W);
    expect(whipIn(2, W)).toBe(0);
    let last = 0, speed = 0;
    for (let frame = 1; frame <= 12; frame++) {
      const at = whipOut(frame / 12, W), step = last - at;
      expect(step).toBeGreaterThan(speed);
      [last, speed] = [at, step];
    }
    // The next picture comes in as fast as this one left.
    expect(whipIn(0, W) - whipIn(1 / 12, W)).toBeCloseTo(speed);
  });

  it('smears over what goes by while the shutter is open', () => {
    expect(streakOf(0, W, SIDE)).toBe(0);
    for (const done of [.25, .5, .9]) {
      const step = Math.abs(whipOut(done + .5 / 12, W) - whipOut(done - .5 / 12, W));
      expect(streakOf(whipOut(done, W), W, SIDE)).toBeCloseTo(step, 6);
    }
  });

  it('covers the whole frame wherever the picture is, each copy the mirror of the next', () => {
    for (let offset = -1.4 * W; offset <= 1.4 * W; offset += 37) {
      const across = tiles(offset, W);
      expect(across[0]!.x).toBeLessThanOrEqual(0);
      expect(across.at(-1)!.x + W).toBeGreaterThanOrEqual(W);
      across.slice(1).forEach((tile, i) => {
        expect(tile.x - across[i]!.x).toBeCloseTo(W);
        expect(tile.mirrored).toBe(!across[i]!.mirrored);
      });
      // The picture itself is never the mirrored one.
      for (const tile of across) if (Math.abs(tile.x - offset) < 1e-6) expect(tile.mirrored).toBe(false);
    }
  });
});
