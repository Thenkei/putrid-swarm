import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';
import { CELS } from '../src/render/orchard-cels';
import { RUN_GRASS, RUN_LANDINGS, RUN_SECONDS, pawGap, runAt, runSize } from '../src/render/orchard-run';

// The rabbit clapped away runs up the meadow of the pole's painting (src/render/orchard-run.ts) and into the mist.

const listing = manifest as unknown as Record<string, { file: string; w: number; h: number }>;
const moments = Array.from({ length: Math.floor(RUN_SECONDS * 60) }, (_, i) => i / 60);
const rgba = async (file: string) => {
  const { data, info } = await sharp(`public/assets/${file}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { at: (x: number, y: number) => data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4), w: info.width, h: info.height };
};

describe('the rabbit clapped away', () => {
  it('leaves from where it sat, at its size, and is gone at the end of its last leap', () => {
    expect(runAt(0)).toMatchObject({ x: 563, y: 606, hop: 0, size: 1, leap: 0, phase: 0, alpha: 1 });
    expect(runAt(RUN_SECONDS)).toBeNull();
    expect(runAt(RUN_SECONDS + 1)).toBeNull();
  });

  it('is off the ground between two landings, and on it at each of them', () => {
    for (const { x, y, at } of RUN_LANDINGS.slice(0, -1)) {
      const landed = runAt(at)!;
      expect(landed.x).toBeCloseTo(x);
      expect(landed.y).toBeCloseTo(y);
      expect(landed.hop).toBeCloseTo(0);
    }
    for (const [i, { at }] of RUN_LANDINGS.slice(1).entries()) {
      const from = RUN_LANDINGS[i]!;
      const over = runAt((from.at + at) / 2)!;
      expect(over.hop).toBeCloseTo(92 * over.size);
      expect(over.leap).toBe(i);
    }
  });

  it('goes further and smaller without ever jumping from one place to another', () => {
    const steps = moments.map((t) => runAt(t)!);
    for (const [i, step] of steps.slice(1).entries()) {
      const before = steps[i]!;
      expect(step.y).toBeLessThan(before.y);
      expect(step.size).toBeLessThan(before.size);
      expect(Math.hypot(step.x - before.x, step.y - before.y)).toBeLessThan(20);
    }
  });

  it('never dissolves in the open: it is whole until the mist under the trees, and unseen before it stops', () => {
    // The trunks and the mist between them begin at row 180 of the painting.
    for (const t of moments) if (runAt(t)!.y >= 190) expect(runAt(t)!.alpha, `${t} s`).toBe(1);
    expect(runAt(RUN_SECONDS - 0.001)!.alpha).toBeLessThan(0.01);
    expect(runSize(RUN_LANDINGS[RUN_LANDINGS.length - 1]!.y)).toBeLessThan(0.12);
  });

  it('lands behind blades that are the painting itself', async () => {
    const entry = listing[RUN_GRASS.sprite]!;
    const [grass, plate] = await Promise.all([rgba(entry.file), rgba(listing.plate_orchard_pole!.file)]);
    expect([grass.w, grass.h]).toEqual([entry.w, entry.h]);
    expect(RUN_GRASS.left + grass.w).toBeLessThanOrEqual(plate.w);
    expect(RUN_GRASS.top + grass.h).toBeLessThanOrEqual(plate.h);
    let diff = 0;
    let solid = 0;
    for (let y = 0; y < grass.h; y++) for (let x = 0; x < grass.w; x++) {
      const blade = grass.at(x, y);
      if (blade[3]! < 220) continue;
      const under = plate.at(RUN_GRASS.left + x, RUN_GRASS.top + y);
      for (let c = 0; c < 3; c++) diff += Math.abs(blade[c]! - under[c]!) / 3;
      solid++;
    }
    // Laid back over the painting they cannot be told from it; there is something of them, and mostly gaps.
    expect(diff / solid).toBeLessThan(6);
    expect(solid / (grass.w * grass.h)).toBeGreaterThan(0.05);
    expect(solid / (grass.w * grass.h)).toBeLessThan(0.6);
  });

  it('knows how far each bounding cel was painted above the ground', async () => {
    const { frames, columns, cellW, cellH, sprite, footY = 0 } = CELS.bound;
    const atlas = await rgba(listing[sprite]!.file);
    for (let frame = 0; frame < frames; frame++) {
      const [left, top] = [(frame % columns) * cellW, Math.floor(frame / columns) * cellH];
      let paws = 0;
      for (let y = 0; y < cellH; y++) for (let x = 0; x < cellW; x++) if (atlas.at(left + x, top + y)[3]! > 127) paws = y;
      expect(Math.abs(footY - paws - 1 - pawGap(frame)), `cel ${frame}`).toBeLessThanOrEqual(3);
    }
  });
});
