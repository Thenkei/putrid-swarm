// The hero's own hands at the title desk and on the CB set are painted key by key (tools/fp-hands.py).
// These read the shipped atlases: the hand that closes on the mug holds the very mug the desk shows,
// where it rests, and the hand on the knob goes round its turn and back without a jump.
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import HANDS from '../src/render/fp-hands.json';
import manifest from '../public/assets/manifest.json';

interface Cel { x: number; y: number; w: number; h: number; ax: number; ay: number }
interface Raw { data: Uint8Array; width: number; height: number }

async function raw(file: string, transform?: (s: sharp.Sharp) => sharp.Sharp): Promise<Raw> {
  const image = sharp('public/assets/' + file).ensureAlpha();
  const { data, info } = await (transform ? transform(image) : image).raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

const px = (img: Raw, x: number, y: number): number[] => {
  const i = 4 * (y * img.width + x);
  return [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!, img.data[i + 3]!];
};

const ATLASES = {
  desk_hands: HANDS.desk_hands,
  radio_hands_cels: HANDS.radio_hands_cels,
  stove_catch: HANDS.stove_catch,
  shed_hands_cels: HANDS.shed_hands_cels,
} as const;

/** Every cel index a layout's gestures name: numbers anywhere in it but the places (`grip`, `reach`, `door`). */
function indices(value: unknown, key = ''): number[] {
  if (['grip', 'reach', 'door', 'scale', 'cels'].includes(key)) return [];
  if (typeof value === 'number') return [value];
  if (Array.isArray(value)) return value.flatMap((v) => indices(v));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => indices(v, k));
  return [];
}

describe('first-person hand atlases', () => {
  it.each(Object.keys(ATLASES))('%s: every cel lies in its atlas and every gesture names real cels', (name) => {
    const layout = ATLASES[name as keyof typeof ATLASES] as unknown as Record<string, unknown> & { cels: Cel[] };
    const entry = (manifest as Record<string, { w: number; h: number }>)[name]!;
    expect(entry).toBeDefined();
    for (const cel of layout.cels) {
      expect(cel.x + cel.w).toBeLessThanOrEqual(entry.w);
      expect(cel.y + cel.h).toBeLessThanOrEqual(entry.h);
    }
    for (const n of indices(layout)) {
      expect(Number.isInteger(n) && n >= 0).toBe(true);
      expect(n).toBeLessThan(layout.cels.length);
    }
  });

  it('the fingers close on the mug the desk shows, standing where it rests', async () => {
    const atlas = await raw('sprites/desk_hands.webp');
    const scale = HANDS.desk_hands.scale;
    // The desk draws the mug 146 stage pixels tall, mirrored so its handle faces the hand.
    const height = Math.round(146 * scale);
    const width = Math.round((184 / 183) * height);
    const mug = await raw('sprites/desk_mug.webp', (s) => s.resize(width, height).flop());
    for (const index of HANDS.desk_hands.mug.grasp) {
      const cel = HANDS.desk_hands.cels[index] as Cel;
      let sum = 0;
      let count = 0;
      // The cup, away from the handle the fingers go through.
      for (let y = Math.round(height * 0.25); y < height * 0.75; y += 2) {
        for (let x = Math.round(width * 0.15); x < width * 0.55; x += 2) {
          const want = px(mug, x, y);
          const cx = cel.x + cel.ax - width / 2 + x;
          const cy = cel.y + cel.ay - height / 2 + y;
          const got = px(atlas, Math.round(cx), Math.round(cy));
          if (want[3]! < 250 || got[3]! < 250) continue;
          sum += (Math.abs(want[0]! - got[0]!) + Math.abs(want[1]! - got[1]!) + Math.abs(want[2]! - got[2]!)) / 3;
          count++;
        }
      }
      expect(count).toBeGreaterThan(500);
      expect(sum / count).toBeLessThan(14);
    }
  });

  it('the hand on the knob goes round without a jump: a turn ends where taking the knob again starts, and back', () => {
    const { turn, regrip, arrive } = HANDS.radio_hands_cels.dial;
    // The same painting, not one alike: a cel drawn twice would differ by its in-betweens.
    expect(regrip[0]).toBeDefined();
    const cels = HANDS.radio_hands_cels.cels;
    const same = (a: number, b: number): boolean => JSON.stringify({ ...cels[a], x: 0, y: 0 }) === JSON.stringify({ ...cels[b], x: 0, y: 0 });
    expect(same(turn[turn.length - 1]!, regrip[0]!)).toBe(true);
    expect(same(regrip[regrip.length - 1]!, turn[0]!)).toBe(true);
    // The hand arriving ends holding the knob at the middle of a turn.
    expect(same(arrive[arrive.length - 1]!, turn[Math.floor(turn.length / 2)]!)).toBe(true);
  });

  it('the shed takes close where the thing lies: the bench picture and the bare bench differ around the grip', async () => {
    const lying = await raw('plates/plate_shed_bench.webp');
    const bare = await raw('plates/plate_shed_bench_bare.webp');
    for (const what of ['leads', 'hammer'] as const) {
      const [gx, gy] = HANDS.shed_hands_cels[what].grip as [number, number];
      let differs = 0;
      for (let y = gy - 10; y <= gy + 10; y += 2) {
        for (let x = gx - 10; x <= gx + 10; x += 2) {
          const a = px(lying, x, y), b = px(bare, x, y);
          if (Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!) + Math.abs(a[2]! - b[2]!) > 90) differs++;
        }
      }
      // Most of the little square around the grip is the thing, not the bench under it.
      expect(differs).toBeGreaterThan(60);
      expect(HANDS.shed_hands_cels[what].lift.length).toBeGreaterThan(0);
    }
  });

  it('the stove catch is two cels between the open hand and the grip', () => {
    expect(HANDS.stove_catch.cels).toHaveLength(2);
    expect(HANDS.stove_catch.door).toEqual([720, 405]);
  });
});
