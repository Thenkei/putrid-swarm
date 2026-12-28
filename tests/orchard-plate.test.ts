import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';

// The tool against the apple tree, in pixels of the 1536x1024 raw picture. Nothing outside may differ
// from the first pass: the walk-in aims at the painted rabbit and cross-fades to the pole plate.
const TOOL = { x0: 70, y0: 430, x1: 260, y1: 740 };

const pixels = (file: string) => sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });

describe('the wide plate of the orchard', () => {
  it('is the first pass to the pixel everywhere but around the saw', async () => {
    const [base, shipped] = await Promise.all([pixels('art/raw/plate_orchard_base.png'), pixels('art/raw/plate_orchard.png')]);
    expect(shipped.info).toMatchObject({ width: base.info.width, height: base.info.height, channels: 3 });
    const { width, height } = base.info;
    let outside = 0;
    let inside = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 3;
        if (base.data[i] === shipped.data[i] && base.data[i + 1] === shipped.data[i + 1] && base.data[i + 2] === shipped.data[i + 2]) continue;
        if (x >= TOOL.x0 && x < TOOL.x1 && y >= TOOL.y0 && y < TOOL.y1) inside++;
        else outside++;
      }
    }
    expect(outside).toBe(0);
    // The lopper did leave: a patch that changed nothing would pass the line above.
    expect(inside).toBeGreaterThan(20_000);
  });

  it('keeps the size the scene lays its shots on', () => {
    expect(manifest.plate_orchard).toEqual({ file: 'plates/plate_orchard.webp', w: 1280, h: 853 });
  });
});
