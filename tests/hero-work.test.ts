import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';
import { DEVICE_TYPE_IDS } from '../src/core/types';
import { deviceArt } from '../src/render/defenses';
import { deviceJoint, fastener, workPose } from '../src/render/hero-work';
import { BUILD_CONTACT, BUILD_SEAT, BUILD_SETTLED, WORK_CONTACT, WORK_SECONDS } from '../src/render/yard-work';

describe('Hugo at the worksite', () => {
  for (const oneArm of [false, true]) {
    it(`registers the steel face on both building cues and the repair sound, one arm = ${oneArm}`, () => {
      for (const height of [9, 17, 26, 34, 41]) {
        for (const [task, hit] of [['build', BUILD_CONTACT], ['build', BUILD_SEAT], ['repair', WORK_CONTACT]] as const) {
          const { origin, opacity, hand, tool } = workPose(task, hit, oneArm, height);
          expect(opacity).toBe(1);
          // The centre of the edge in the painted hammer is at (57,17).
          expect(hand[0] + 57*Math.cos(tool) - 17*Math.sin(tool)).toBeCloseTo(origin[0], 6);
          expect(hand[1] + 57*Math.sin(tool) + 17*Math.cos(tool)).toBeCloseTo(origin[1], 6);
          const before = workPose(task, hit-.07, oneArm, height);
          expect(before.hand[1] + 57*Math.sin(before.tool) + 17*Math.cos(before.tool)).toBeLessThan(origin[1]-20);
        }
      }
    });

    it(`plants both boots through the swing and is gone when the job ends, one arm = ${oneArm}`, () => {
      for (const [task, end] of [['build', BUILD_SETTLED], ['repair', WORK_SECONDS]] as const) {
        const at = (age: number) => workPose(task, age, oneArm, 24);
        expect(at(0).opacity).toBe(0);
        expect(at(end).opacity).toBe(0);
        for (let frame=0; frame<end*60; ++frame) expect(at(frame/60).origin).toEqual(at(0).origin);
      }
    });
  }

  it('meets the painted part on both cameras, even on a reversed or diagonal fence', async () => {
    for (const type of DEVICE_TYPE_IDS) for (const rot of [0,1] as const) {
      const facings = type === 'fence' ? [0,1,2,3] as const : [0,1] as const;
      for (const facing of facings) {
        const { key } = deviceArt(type, facing, 'resting', rot);
        const art = manifest[key as keyof typeof manifest];
        const [x,y] = fastener(type, facing, rot);
        const alpha = await sharp('public/assets/' + art.file).ensureAlpha().extractChannel(3).raw().toBuffer();
        const index = Math.floor(y * art.h / 200) * art.w + Math.floor(x * art.w / 200);
        expect(alpha[index], key + ' facing ' + facing).toBeGreaterThan(170);
        if (type === 'net' || type === 'log') expect(deviceJoint(type, facing, rot).x).toBeLessThan(-5);
      }
    }
  });
});
