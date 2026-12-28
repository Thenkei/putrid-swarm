import { calmMotion } from './lighting';
import { hash2, smoothstep } from './noise';
import type { Rot } from './projection';

/** A gust travels across the lot in grid space. Nearby stems share its push and recover at
 * slightly different rates. Reversing the camera reverses the visible direction of travel. */
export function windAt(time: number, gx: number, gy: number, trait: number, rot: Rot): number {
  if (calmMotion()) return 0;
  const distance = gx * 0.32 + gy * 0.19;
  const front = 0.5 + 0.33 * Math.sin(time * 0.79 - distance) + 0.17 * Math.sin(time * 0.43 - distance * 0.71 + 2.4);
  // The travelling front passes through near-still intervals between gusts.
  const lull = smoothstep(-.78, .35, Math.sin(time * .39 - distance * .25));
  const gust = smoothstep(.22, .87, front) * (.09 + .91 * lull);
  const flutter = Math.sin(time * 3.1 - distance * 1.4 + trait * 2.8);
  const recovery = Math.sin(time * 1.68 - distance + trait * 0.9);
  const bend = gust * (0.73 + 0.24 * flutter) + .11 * recovery * (.18 + .82 * lull);
  return rot === 0 ? bend : -bend;
}

export const crownWind = (time: number, x: number, y: number, rot: Rot) =>
  windAt(time, x, y, hash2(x, y, 3), rot);
