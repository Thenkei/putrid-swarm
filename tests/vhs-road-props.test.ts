import { beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';
import { drawVhsRoadProp, VHS_CYCLIST_CELS } from '../src/render/vhs-road-props';

interface Art { img: { key: string }; w: number; h: number }
const loaded = vi.hoisted(() => new Map<string, Art>());
vi.mock('../src/engine/assets', () => ({ sprite: (key: string) => loaded.get(key) }));

const load = (key: string, w: number, h: number) => loaded.set(key, { img: { key }, w, h });
function canvas() {
  const calls: unknown[][] = [];
  const ctx = { drawImage: (...args: unknown[]) => { calls.push(args); } } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('the road props of the NUIT IV tape', () => {
  beforeEach(() => loaded.clear());

  it('draws the old postman from the road contact, one cel per eighth of a pedal turn', () => {
    VHS_CYCLIST_CELS.forEach(key => load(key, 233, 256));
    for (const [phase, cel] of [[0, 0], [.13, 1], [.26, 2], [.5, 4], [.63, 5], [.99, 7], [1.26, 2]] as const) {
      const { ctx, calls } = canvas();
      expect(drawVhsRoadProp(ctx, 'mail', 400, 300, 128, phase)).toBe(true);
      const [img, left, top, width, height] = calls[0] as [{ key: string }, number, number, number, number];
      expect(img.key).toBe(VHS_CYCLIST_CELS[cel]);
      // The same size and place as the cel he replaces: 245 of its 256 rows, tyres on the road, centred on the lane.
      expect(height).toBeCloseTo(128 * 245 / 256);
      expect(top + height).toBeCloseTo(300);
      expect(left + width / 2).toBeCloseTo(400);
      expect(width / height).toBeCloseTo(233 / 256);
    }
  });

  it('keeps the painted quarter on screen when an in-between is missing', () => {
    VHS_CYCLIST_CELS.filter((_, i) => i % 2 === 0).forEach(key => load(key, 233, 256));
    const { ctx, calls } = canvas();
    expect(drawVhsRoadProp(ctx, 'mail', 400, 300, 128, .4)).toBe(true);
    expect((calls[0]![0] as { key: string }).key).toBe('epic_vhs_postman_1');
  });

  it('leaves the lane empty rather than let anyone else ride in his place', () => {
    load('epic_vhs_road_props', 768, 512);
    load('boss_mail_front', 215, 240);
    const { ctx, calls } = canvas();
    expect(drawVhsRoadProp(ctx, 'mail', 400, 300, 128, 0)).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('still cuts the cart from the props sheet', () => {
    load('epic_vhs_road_props', 768, 512);
    const { ctx, calls } = canvas();
    expect(drawVhsRoadProp(ctx, 'cart', 400, 300, 100, 0)).toBe(true);
    expect(calls[0]!.slice(1, 5)).toEqual([516, 4, 248, 182]);
    expect(drawVhsRoadProp(canvas().ctx, 'cart', 400, 300, 100, 0)).toBe(true);
    loaded.clear();
    expect(drawVhsRoadProp(ctx, 'cart', 400, 300, 100, 0)).toBe(false);
  });

  it('ships eight cels of one size, so the bicycle does not jump between them', async () => {
    const cels = VHS_CYCLIST_CELS.map(key => (manifest as Record<string, { file: string; w: number; h: number } | undefined>)[key]);
    for (const cel of cels) {
      expect(cel).toBeDefined();
      const { width, height, hasAlpha } = await sharp('public/assets/' + cel!.file).metadata();
      expect([width, height, hasAlpha]).toEqual([cels[0]!.w, cels[0]!.h, true]);
      expect([cel!.w, cel!.h]).toEqual([width, height]);
    }
  });
});
