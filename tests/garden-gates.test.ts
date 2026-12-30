import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { GARDENS, GATE_SECONDS } from '../src/core/garden-escort';
import { CELL, feedX, feedY, gateBeat, GATES, gateStand } from '../src/render/garden-gates';

/** Every picture of the beat the escort gives a gate, at `rate` frames a second. */
const beat = (still: boolean, rate = 60) =>
  Array.from({ length: Math.ceil(GATE_SECONDS * rate) }, (_, i) => gateBeat(i / rate, still));

describe('a gate of the neighbour’s gardens', () => {
  it('is the painting itself when he reaches it, and again before the camera cuts', () => {
    for (const still of [false, true]) for (const rate of [30, 60, 144]) {
      const frames = beat(still, rate);
      expect(frames[0]!.shown).toBe(0);
      expect(frames[0]!.him).toBe(1);
      expect(frames.at(-1)!.shown).toBe(0);
      // Nobody is left on the lane, nor in front of a shut leaf.
      expect(frames.at(-1)!.him).toBe(0);
    }
  });

  it('stands wide open while he goes in, and comes home only on a man who is past its posts', () => {
    const frames = beat(false, 240);
    for (const { open, through, inside } of frames) {
      if (through > 0 && !inside) expect(open).toBe(1);
      if (open < .6 && inside) expect(through).toBe(1);
    }
    // His raised hand has its moment at the open gate before he goes.
    expect(frames.filter(({ open, through }) => open === 1 && through === 0).length / 240).toBeGreaterThan(.1);
  });

  it('never jumps: neither the leaf nor the man goes further in a frame than a brisk hand and a brisk step', () => {
    const frames = beat(false);
    for (const [i, now] of frames.entries()) {
      const before = frames[i - 1] ?? now;
      expect(Math.abs(now.open - before.open)).toBeLessThan(.13);
      expect(Math.abs(now.through - before.through)).toBeLessThan(.13);
    }
  });

  it('does not swing with reduced motion: the open gate comes up under his hand and goes with him, where he stands', () => {
    const frames = beat(true);
    for (const { open, through } of frames) expect([open, through]).toEqual([1, 0]);
    expect(Math.max(...frames.map(({ shown }) => shown))).toBe(1);
    for (const { shown, him } of frames) expect(shown).toBeLessThanOrEqual(him);
  });

  it('takes him from his own point on the lane to between the posts of each garden', () => {
    const lane: [number, number] = [842, 295];
    expect(GATES).toHaveLength(GARDENS.length);
    for (const [garden, { jambs: [left, right] }] of GATES.entries()) {
      expect(gateStand(garden, lane, 0)).toEqual({ x: 842, y: 295, scale: 1 });
      const { x, y } = gateStand(garden, lane, 1);
      expect(x).toBeGreaterThan(feedX(left) + 12);
      expect(x).toBeLessThan(feedX(right) - 12);
      expect(y).toBeLessThan(270);
    }
  });
});

describe('the leaves cut from the cameras’ paintings', () => {
  interface Picture { data: Uint8Array; width: number; height: number }
  let sheet: Picture, cameras: Picture;
  const load = async (file: string): Promise<Picture> => {
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  };
  beforeAll(async () => {
    [sheet, cameras] = await Promise.all([load('src/render/garden-gates.webp'), load('src/render/garden-cameras.webp')]);
  });
  const pixel = ({ data, width }: Picture, x: number, y: number) => data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4);

  it('lie on the same pixels as the painting, and what is behind them hides every one of these pixels', () => {
    expect([sheet.width, sheet.height]).toEqual([CELL.w * 2 * GATES.length, CELL.h]);
    const rows = cameras.height / GATES.length;
    for (const [garden, gate] of GATES.entries()) {
      let painted = 0, off = 0, bare = 0;
      for (let y = 0; y < CELL.h; y++) for (let x = 0; x < CELL.w; x++) {
        const leaf = pixel(sheet, garden * 2 * CELL.w + x, y);
        if (leaf[3]! < 250) continue;
        painted++;
        const under = pixel(cameras, gate.x + x, garden * rows + gate.y + y);
        off += (Math.abs(leaf[0]! - under[0]!) + Math.abs(leaf[1]! - under[1]!) + Math.abs(leaf[2]! - under[2]!)) / 3;
        if (pixel(sheet, (garden * 2 + 1) * CELL.w + x, y)[3]! < 128) bare++;
      }
      expect(painted).toBeGreaterThan(3000);
      expect(off / painted).toBeLessThan(6);
      expect(bare / painted).toBeLessThan(.02);
      // It hangs from its hinge, inside the posts, and nothing of it is above or below its cell.
      expect(gate.hinge).toBeLessThanOrEqual(gate.x + CELL.w);
      expect(feedY(gate.y + CELL.h)).toBeGreaterThan(feedY(gate.inside[1]));
    }
  });
});
