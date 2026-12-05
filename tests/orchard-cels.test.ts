import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';
import layout from '../src/render/orchard-cels.json';

// The orchard's painted cels (tools/orchard-cels.py): what the scene relies on when it picks a cel.

type Entry = { sprite: string; columns: number; frames: number; cellW: number; cellH: number };
const SETS = layout as unknown as Record<string, Entry>;
const listing = manifest as unknown as Record<string, { file: string; w: number; h: number }>;

const rgba = async (file: string, size?: { width: number; height: number }) => {
  const image = sharp(`public/assets/${file}`).ensureAlpha();
  const resized = size ? image.resize(size.width, size.height, { fit: 'fill' }) : image;
  return resized.raw().toBuffer({ resolveWithObject: true });
};

/** One cel of a set, as RGBA bytes. */
const cel = async (set: string, frame: number) => {
  const entry = SETS[set]!;
  const { data, info } = await rgba(listing[entry.sprite]!.file);
  const left = (frame % entry.columns) * entry.cellW;
  const top = Math.floor(frame / entry.columns) * entry.cellH;
  const out = new Uint8Array(entry.cellW * entry.cellH * 4);
  for (let y = 0; y < entry.cellH; y++) out.set(data.subarray(((top + y) * info.width + left) * 4, ((top + y) * info.width + left + entry.cellW) * 4), y * entry.cellW * 4);
  return out;
};

/** Mean colour difference over the pixels both pictures paint. */
const meanDiff = (a: Uint8Array, b: Uint8Array) => {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3]! < 200 || b[i + 3]! < 200) continue;
    sum += Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
    n++;
  }
  return { diff: sum / 3 / Math.max(1, n), n };
};

describe('the orchard cels', () => {
  it('lays every set out in the atlas the layout describes', () => {
    for (const [name, entry] of Object.entries(SETS)) {
      const art = listing[entry.sprite];
      expect(art, name).toBeDefined();
      expect(art!.w, name).toBe(entry.columns * entry.cellW);
      expect(art!.h, name).toBe(Math.ceil(entry.frames / entry.columns) * entry.cellH);
    }
  });

  it('pulls the knot from the very bitten arm the scene shows before it', async () => {
    for (const [set, frame, older] of [['tie', 0, 'orchard_arm_bitten']] as const) {
      const entry = SETS[set]!;
      const painted = await cel(set, frame);
      const { data } = await rgba(listing[older]!.file, { width: entry.cellW, height: entry.cellH });
      const { diff, n } = meanDiff(painted, data);
      expect(n, set).toBeGreaterThan(entry.cellW * entry.cellH * 0.3);
      // Resampling alone leaves about 8 here; another painting of the same arm (the tied one) is near 37.
      expect(diff, set).toBeLessThan(15);
    }
  });

  it('splits the guard arm into an arm without the rabbit and the rabbit alone, which together are the older painting', async () => {
    const entry = SETS.guard!;
    const [arm, rabbit] = await Promise.all([cel('guard', 0), cel('guard', 1)]);
    const { data: older } = await rgba(listing.orchard_arm_guard!.file, { width: entry.cellW, height: entry.cellH });
    // Laid one over the other as the scene draws them while the rabbit hangs on: the older painting.
    const together = new Uint8Array(arm.length);
    let rabbitPixels = 0;
    let bareUnderRabbit = 0;
    for (let i = 0; i < arm.length; i += 4) {
      const ra = rabbit[i + 3]! / 255;
      const aa = arm[i + 3]! / 255;
      const out = ra + aa * (1 - ra);
      for (let c = 0; c < 3; c++) together[i + c] = out > 0 ? (rabbit[i + c]! * ra + arm[i + c]! * aa * (1 - ra)) / out : 0;
      together[i + 3] = out * 255;
      if (rabbit[i + 3]! > 200) {
        rabbitPixels++;
        if (arm[i + 3]! < 60) bareUnderRabbit++;
      }
    }
    expect(meanDiff(together, older).diff).toBeLessThan(6);
    // Torn off, it leaves no rabbit behind: most of where it was is empty on the arm layer.
    expect(rabbitPixels).toBeGreaterThan(20000);
    expect(bareUnderRabbit / rabbitPixels).toBeGreaterThan(0.6);
  });
});
