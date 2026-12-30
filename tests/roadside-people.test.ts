import { describe, expect, it } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { roadMotion } from '../src/core/journey';
import { ROAD_PX_PER_METRE } from '../src/render/wagon-wake';
import { carrierPose, DASH, TO_WINDOW, type CarrierPose } from '../src/render/roadside-people';

const SLOPE = .5, FRAME = 1 / 60;
const apart = (a: CarrierPose, b: CarrierPose) => Math.hypot(a.x - b.x, a.y - b.y);

/** Her, picture by picture, from five seconds before the wagon stands still. */
const approach = Array.from({ length: 5 * 60 + 1 }, (_, i) => carrierPose(SLOPE, { left: Math.max(0, 5 - i * FRAME) }));
/** Her again, from the moment Hugo stops for her. */
const called = Array.from({ length: 2 * 60 + 1 }, (_, i) => carrierPose(SLOPE, { left: 0, called: i * FRAME }));

describe('the letter carrier beside the road', () => {
  it('waits by her bicycle, runs along the verge and is standing where she waits before the wagon is', () => {
    expect(approach[0]).toMatchObject({ x: DASH.length, running: 0, covered: 0 });
    expect(approach.some(p => p.running === 1)).toBe(true);
    const last = approach.at(-1)!;
    expect(last.x).toBe(0);
    expect(Math.abs(last.y)).toBe(0);
    expect(last.running).toBe(0);
    expect(approach.at(-10)!.x).toBe(0);
  });

  it('never jumps, and her legs go by the ground she covers', () => {
    for (const film of [approach, called]) {
      film.slice(1).forEach((pose, i) => {
        const before = film[i]!;
        expect(apart(pose, before)).toBeLessThan(6);
        expect(pose.covered - before.covered).toBeCloseTo(apart(pose, before), 5);
      });
    }
  });

  it('stays ahead of the wagon that brakes behind her', () => {
    approach.forEach((pose, i) => {
      const { remaining } = roadMotion(Math.max(0, 5 - i * FRAME), true);
      // She waits 231 pixels ahead of where the wagon stops, and x runs back toward it.
      expect(231 + remaining * ROAD_PX_PER_METRE - pose.x).toBeGreaterThan(60);
    });
  });

  it('starts for the window from where she stood, and has stopped running before she knocks', () => {
    expect(apart(called[0]!, approach.at(-1)!)).toBe(0);
    expect(called.at(-1)).toMatchObject({ x: -TO_WINDOW.x, y: TO_WINDOW.y, running: 0, lean: 0 });
    for (const at of TO_WINDOW.knocks) expect(carrierPose(SLOPE, { left: 0, called: at })).toMatchObject({ running: 0, lean: 1 });
    // A save taken while she talks finds her there.
    expect(carrierPose(SLOPE, { left: 0, called: Infinity })).toMatchObject({ x: -TO_WINDOW.x, running: 0, lean: 0 });
  });
});

it('every painted neighbour stands on the ground by the feet of the painting', () => {
  const art: Record<string, { w: number; h: number; footX?: number; footY?: number }> = manifest;
  for (const key of ['road_mail', 'road_mechanic', 'road_camper', 'road_mail_run', 'road_bicycle']) {
    const { footX, footY } = art[key]!;
    expect(footX, key).toBeGreaterThan(.2);
    expect(footX, key).toBeLessThan(.8);
    expect(footY, key).toBeGreaterThan(.95);
  }
  expect(art['road_mail_run']!.w % 16).toBe(0);
  for (const key of ['road_camper_arm', 'road_ferryman', 'road_ferryman_arm']) expect(art[key], key).toBeDefined();
});
