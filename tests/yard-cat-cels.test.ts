import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import moves from '../src/render/yard-cat.json';
import { CAT_LANDS_AT, CAT_SETTLES_AT, sampleYardCat } from '../src/render/yard-cat';

async function rgba(name: string) {
  const { data, info } = await sharp(`public/assets/sprites/${name}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

const { cellW, cellH, pawX, pawY, columns, olderCelW } = moves;
const OLD_H = olderCelW * 2 / 3;
const total = Object.values(moves.sequences).flat().reduce((a, b) => Math.max(a, b), 0) + 1;

describe('the yard cat painted cel by cel', () => {
  it('holds the older paintings untouched, at their own registration', async () => {
    const painted = await rgba(moves.sprite), older = await rgba('yard_cat');
    // An older cel sits in a painted one with its paws (7/8 down, centred) on the painted paw point.
    const dx = pawX - olderCelW / 2, dy = pawY - OLD_H * 7 / 8;
    for (let cel = 0; cel < 8; cel++) {
      let diff = 0, ink = 0;
      for (let y = 0; y < OLD_H; y += 2) for (let x = 0; x < olderCelW; x += 2) {
        const o = ((Math.floor(cel / 4) * OLD_H + y) * older.width + cel % 4 * olderCelW + x) * 4;
        const p = ((Math.floor(cel / columns) * cellH + y + dy) * painted.width + cel % columns * cellW + x + dx) * 4;
        if (older.data[o + 3]! < 200) continue;
        ink++;
        diff += Math.abs(older.data[o]! - painted.data[p]!) + Math.abs(older.data[o + 1]! - painted.data[p + 1]!) + Math.abs(painted.data[p + 3]! - 255);
      }
      expect(ink).toBeGreaterThan(300);
      expect(diff / ink).toBeLessThan(12);
    }
  });

  it('starts on the sleeping cat and ends on the sitting one, the pictures shown before and after', () => {
    // The still departure shows those two moments (src/scenes/travel.ts).
    expect(sampleYardCat(-1).frame).toBe(0);
    expect(sampleYardCat(CAT_SETTLES_AT).frame).toBe(7);
    expect(sampleYardCat(CAT_SETTLES_AT + 3).frame).toBe(7);
  });

  it('plays the gallop in order, one stride cel at a time, into the braking cel', () => {
    const run = moves.sequences.run, braking = moves.sequences.sit[0]!;
    let last = -1, steps = 0;
    for (let t = CAT_LANDS_AT + .13; t < CAT_SETTLES_AT; t += 1 / 240) {
      const { frame } = sampleYardCat(t);
      expect(frame).toBeLessThan(total);
      const at = run.indexOf(frame);
      if (at < 0) break;
      if (last >= 0 && at !== last) {
        expect(at).toBe((last + 1) % run.length);
        steps++;
      }
      last = at;
    }
    expect(steps).toBeGreaterThanOrEqual(16);
    expect(run[last]).toBe(braking);
  });

  it('stands every cel shown on a surface on its paws', async () => {
    const painted = await rgba(moves.sprite);
    const lowest = (frame: number) => {
      for (let y = cellH - 1; y >= 0; y--) for (let x = 0; x < cellW; x++) {
        const i = ((Math.floor(frame / columns) * cellH + y) * painted.width + frame % columns * cellW + x) * 4;
        if (painted.data[i + 3]! > 128) return y;
      }
      return -1;
    };
    const airborne = new Set(moves.sequences.run.filter(f => f !== moves.sequences.sit[0]));
    for (let t = -.5; t < CAT_SETTLES_AT + .5; t += 1 / 60) {
      const cat = sampleYardCat(t);
      if (cat.lift !== cat.shadow.lift || airborne.has(cat.frame)) continue;
      // The touch-down stands on its forepaws; nothing floats or sinks more than a few pixels.
      expect(Math.abs(lowest(cat.frame) - pawY)).toBeLessThanOrEqual(5);
    }
  });
});
