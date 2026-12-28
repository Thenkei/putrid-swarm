import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';
import layout from '../src/render/vhs-hero.json';
import { VHS_HERO_MOVES, VHS_SHOT_HOLD, vhsHeroCel, vhsHeroMount } from '../src/render/vhs-hero';
import { fallCel, recoilFrame } from '../src/render/mob-falls';

vi.mock('../src/engine/assets', () => ({ sprite: () => undefined }));
const { VHS_RECOIL_SECONDS, vhsFallStart } = await import('../src/render/vhs-impacts');

const resting = { sinceShot: Infinity, sinceBurst: Infinity };
const frame = 1 / 60;
// He crosses a lane in a fifth of a second (5 lanes a second in the scene).
const travel = 5 * frame;

describe('the hero of the NUIT IV tape', () => {
  for (const oneArm of [false, true]) {
    const arm = layout.arms[oneArm ? 1 : 0]!;
    const label = oneArm ? 'one-armed' : 'two-armed';

    it(`stands on each lane's older standing cel (${label})`, () => {
      for (const lane of [-1, 0, 1]) expect(vhsHeroCel(oneArm, lane, 0, 1, resting, false)).toBe(arm.idle[lane + 1]);
    });

    it(`shows the step on the first frame after a key press, either way (${label})`, () => {
      for (const [from, heading] of [[-1, 1], [0, -1], [0, 1], [1, -1]] as const) {
        const cel = vhsHeroCel(oneArm, from + heading * travel, heading, 0, resting, false);
        expect(cel, `leaving ${from} heading ${heading}`).not.toBe(arm.idle[from + 1]);
        // And not the painted frame that is almost the standing one: the second cel away from the lane at least.
        const pair = from + (heading > 0 ? 1 : 0);
        const steps = arm.steps[pair]!;
        const away = heading > 0 ? steps.indexOf(cel) : steps.length - 1 - steps.indexOf(cel);
        expect(away).toBeGreaterThanOrEqual(1);
      }
    });

    it(`walks each step cel by cel, the same cels backwards the other way (${label})`, () => {
      const sweep = (heading: number) => {
        const seen: number[] = [];
        for (let i = 0; i <= 240; i++) {
          const position = heading > 0 ? -1 + i / 120 : 1 - i / 120;
          const cel = vhsHeroCel(oneArm, position, i === 240 ? 0 : heading, 0, resting, false);
          if (seen.at(-1) !== cel) seen.push(cel);
        }
        return seen;
      };
      const order = [...arm.steps[0]!, ...arm.steps[1]!.slice(1)];
      // The painted cels in order, each once, from one end to the other. Running a frame ahead may pass over a cel
      // that is nearly the standing one, never over two in a row.
      for (const [seen, full] of [[sweep(1), order], [sweep(-1), [...order].reverse()]] as const) {
        expect(seen[0]).toBe(full[0]);
        expect(seen.at(-1)).toBe(full.at(-1));
        const places = seen.map(cel => full.indexOf(cel));
        for (let i = 1; i < places.length; i++) expect(places[i]! - places[i - 1]!).toBeGreaterThanOrEqual(1), expect(places[i]! - places[i - 1]!).toBeLessThanOrEqual(2);
        for (const lane of [0, 1, 2]) expect(seen).toContain(arm.idle[lane]);
      }
    });

    it(`raises the gun, kicks on each round and lowers it after the burst (${label})`, () => {
      const [raise, shot, recover] = arm.fire[1]!;
      const gun = (sinceShot: number, sinceBurst = sinceShot) => vhsHeroCel(oneArm, 0, 0, 1, { sinceShot, sinceBurst }, false);
      expect(gun(0)).toBe(raise);
      expect(gun(frame)).toBe(shot);
      expect(gun(VHS_SHOT_HOLD + frame)).toBe(recover);
      // The next round of a held burst kicks straight from the recovery.
      expect(gun(0, .115)).toBe(shot);
      expect(gun(.16)).toBe(raise);
      expect(gun(.25)).toBe(arm.idle[1]);
      // A step that ends in the middle of a burst comes back to the gun through the raised cel.
      expect(vhsHeroCel(oneArm, 0, 0, 0, { sinceShot: .03, sinceBurst: .5 }, false)).toBe(raise);
      // Reduced motion: no recoil, the gun held raised while firing.
      expect(vhsHeroCel(oneArm, 0, 0, 1, { sinceShot: .02, sinceBurst: .3 }, true)).toBe(raise);
      expect(vhsHeroCel(oneArm, -.6, 1, 0, resting, true)).toBe(arm.idle[0]);
    });
  }

  it('ships an atlas that holds every cel the layout names, with a muzzle on each', async () => {
    const entry = (manifest as Record<string, { file: string; w: number; h: number } | undefined>)[VHS_HERO_MOVES];
    expect(entry).toBeDefined();
    const { width, height, hasAlpha } = await sharp('public/assets/' + entry!.file).metadata();
    expect([width, height, hasAlpha]).toEqual([entry!.w, entry!.h, true]);
    const cels = layout.mounts.length;
    expect(width).toBe(layout.columns * layout.cellWidth);
    expect(height).toBe(Math.ceil(cels / layout.columns) * layout.cellHeight);
    const named = layout.arms.flatMap(arm => [...arm.idle, ...arm.steps.flat(), ...arm.fire.flat()]);
    expect(Math.max(...named)).toBe(cels - 1);
    for (let cel = 0; cel < cels; cel++) {
      const [mx, my, px, py, angle] = vhsHeroMount(cel);
      for (const v of [mx, my, px, py]) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1);
      // The gun points somewhere up the street, never down toward the camera.
      expect(angle).toBeLessThan(0);
      expect(angle).toBeGreaterThan(-Math.PI);
    }
  });
});

describe('the walkers of the tape', () => {
  it('go down from the cel their reel shows, without jumping back to the blow', () => {
    for (const type of ['runner', 'brute'] as const) {
      for (const age of [0, .05, .1, .2, .3]) {
        const reeling = recoilFrame(type, age / VHS_RECOIL_SECONDS);
        expect(fallCel(type, true, vhsFallStart(type, age))!.frame, `${type} at ${age}`).toBe(reeling);
      }
      expect(vhsFallStart(type, 5)).toBe(0);
    }
  });
});
