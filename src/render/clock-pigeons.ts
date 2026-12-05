import { clamp01, smoothstep } from './noise';
import type { Point } from './projection';
import { drawAnimal } from './life-art';

// Feet along the two roof slopes in the map illustration, in stage pixels from each anchor.
const PERCHES = [
  { from: [17, -8], to: [-33, 12], delay: .10, lift: 56 },
  { from: [8, -13], to: [-24, 15], delay: .27, lift: 48 },
  { from: [-1, -17], to: [-16, 7], delay: .42, lift: 51 },
  { from: [-10, -21], to: [-8, 10], delay: .57, lift: 43 },
  { from: [-20, -25], to: [0, 3], delay: .73, lift: 47 },
  { from: [-29, -29], to: [8, 6], delay: .90, lift: 39 },
] as const;

/** The bell scatters the flock, which climbs, crosses the square, then brakes onto the roof. */
export function drawClockPigeons(ctx: CanvasRenderingContext2D, source: Point, destination: Point, age: number, still: boolean): void {
  for (const [i, bird] of PERCHES.entries()) {
    const airborne = age - bird.delay;
    const progress = still ? Number(age >= 0) : clamp01(airborne / (3.15 - i * .04));
    const stride = smoothstep(0, 1, progress);
    const arc = progress > 0 && progress < 1 ? Math.sin(Math.PI * progress ** .7) : 0;
    const x0 = source.x + bird.from[0];
    const y0 = source.y + bird.from[1];
    const x1 = destination.x + bird.to[0];
    const y1 = destination.y + bird.to[1];
    const x = x0 + (x1 - x0) * stride + (i - 2.5) * 5 * arc;
    const y = y0 + (y1 - y0) * stride - bird.lift * arc;
    let pose = 0;
    if (arc > 0) {
      const glide = progress >= .43 + (i % 3) * .03 && progress < .63 + (i % 2) * .07;
      if (progress < .065 || progress > .88) pose = 1;
      else if (glide) pose = 3;
      else pose = Math.floor(airborne * (10 + i * .33)) % 2 === 0 ? 2 : 3;
    }
    drawAnimal(ctx, 4, pose, Math.round(x), Math.round(y), 23 + i % 3 * 2);
  }
}
