import { sprite } from '../engine/assets';
import { smoothstep, hash2 } from './noise';
import { drawPlate } from '../scenes/common';

export const LIFT_FALL = .85;
export const LIFT_IMPACT = 1.18;
export const LIFT_RECAP = 2.8;

/** The three photographs follow each other in a third of a second: none of them can wait to be decoded. */
export const LIFT_ART = ['plate_lift_raised', 'plate_lift_fall', 'plate_lift_end', 'fx_dust'] as const;

/** Drive all three photographs and the floor-level dust from the same impact clock. */
export function drawLiftEnding(ctx: CanvasRenderingContext2D, time: number, oneArm: boolean, still: boolean): void {
  if (still) {
    drawPlate(ctx, 'plate_lift_end');
    return;
  }
  if (time < LIFT_FALL) {
    drawPlate(ctx, 'plate_lift_raised', { zoom: 1 + .026 * smoothstep(0, LIFT_FALL, time), focusX: .59 });
    return;
  }
  if (time < LIFT_IMPACT) {
    const fall = (time - LIFT_FALL) / (LIFT_IMPACT - LIFT_FALL);
    ctx.save();
    ctx.translate(0, 9 * fall ** 2);
    drawPlate(ctx, 'plate_lift_fall', oneArm
      ? { zoom: 1.78 + .09 * fall ** 2, focusX: 1, focusY: 0 }
      : { zoom: 1.05 + .075 * fall ** 2, focusX: .59, focusY: .51 });
    ctx.restore();
    return;
  }
  const age = time - LIFT_IMPACT;
  const recoil = Math.sin(age * 37) * Math.exp(-age * 13);
  ctx.save();
  ctx.translate(recoil * 5, recoil * 12);
  const plate = drawPlate(ctx, 'plate_lift_end', { zoom: 1 + .035 * (1 - smoothstep(.1, 1.35, age)), focusX: .58 });
  const dust = sprite('fx_dust');
  if (plate && dust && age < 1.35) {
    // The rear strata are faint. The closest part of the cloud spreads along the concrete.
    for (let i = 0; i < 10; i++) {
      const t = age - i * .027;
      if (t <= 0) continue;
      const x = plate.x + plate.w * (.24 + hash2(i, 0, 46) * .55) + (i % 2 ? -1 : 1) * t * (38 + 18 * i);
      const y = plate.y + plate.h * (.86 + hash2(i, 1, 46) * .065) - t * (15 + i * 2);
      const wide = 58 + i * 11 + t * 94;
      ctx.globalAlpha = smoothstep(0, .13, t) * (1 - smoothstep(.40, 1.34, age)) * .37;
      ctx.drawImage(dust.img, x - wide / 2, y - wide * .24, wide, wide * .38);
    }
  }
  ctx.restore();
}
