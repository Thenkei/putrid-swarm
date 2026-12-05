import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import moves from '../src/render/dawn-hare.json';
import { gateHare } from '../src/render/sunrise';

async function rgba(name: string) {
  const { data, info } = await sharp(`public/assets/sprites/${name}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width };
}

const { bound, rise } = moves.sequences;

describe('the dawn hare painted cel by cel', () => {
  it('holds the four older paintings untouched, on the same feet', async () => {
    const painted = await rgba(moves.sprite), older = await rgba('dawn_wildlife');
    const { olderCelW: w, olderCelH: h, cellW, cellH, columns, footX, footY } = moves;
    // An older cel stands on (112, 174), the painted ones on (footX, footY).
    const dx = footX - 112, dy = footY - 174;
    for (let cel = 0; cel < 4; cel++) {
      let diff = 0, ink = 0;
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
        const o = (y * older.width + cel * w + x) * 4;
        const p = ((Math.floor(cel / columns) * cellH + y + dy) * painted.width + cel % columns * cellW + x + dx) * 4;
        if (older.data[o + 3]! < 200) continue;
        ink++;
        diff += Math.abs(older.data[o]! - painted.data[p]!) + Math.abs(older.data[o + 1]! - painted.data[p + 1]!) + Math.abs(painted.data[p + 3]! - 255);
      }
      expect(ink).toBeGreaterThan(300);
      expect(diff / ink).toBeLessThan(12);
    }
  });

  it('bounds through every painted cel in order, from the gather back to it', () => {
    let last = -1, seen = 0;
    for (let t = 4.36; t < 5.33; t += 1 / 120) {
      const at = bound.indexOf(gateHare(t, false)!.pose);
      expect(at).toBeGreaterThanOrEqual(0);
      if (at !== last && last >= 0) {
        expect(at).toBe(last + 1 === bound.length - 1 ? 0 : last + 1);
        seen++;
      }
      last = at;
    }
    expect(seen).toBeGreaterThanOrEqual(4);
  });

  it('sits up and crouches again through the painted halfway cel, and gathers before it bounds away', () => {
    const poses = new Set<number>();
    for (let t = 1.98; t < 4.35; t += 1 / 60) poses.add(gateHare(t, false)!.pose);
    expect([...poses]).toEqual(expect.arrayContaining([0, rise[1], 1, rise[4]]));
    expect(gateHare(4.3, false)!.pose).toBe(rise[4]);
    // The still morning shows the older sitting picture.
    expect(gateHare(0, true)!.pose).toBe(1);
  });
});
