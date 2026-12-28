import type { PuzzleLevel } from './difficulty';

export const COURSE = [
  { from: 8, to: 39, seconds: 2.5 },
  { from: 33, to: 65, seconds: 2.1 },
  { from: 59, to: 89, seconds: 1.8 },
] as const;

export const GATE_WINDOW = { opens: 0.58, closes: 0.88 } as const;

/** In the later rounds the first latch catches sooner. The second slides
 * away from the heifer, then the third comes towards her. The latch keeps
 * travelling when she slows. Even at a walk she can catch the second one. */
const LATCHES = {
  1: [
    { opens: .52, closes: .79, slide: 0 },
    { opens: .51, closes: .74, slide: .16 },
    { opens: .68, closes: .96, slide: -.18 },
  ],
  2: [
    { opens: .48, closes: .72, slide: 0 },
    { opens: .46, closes: .64, slide: .27 },
    { opens: .70, closes: .95, slide: -.31 },
  ],
} as const;

/** Position on this stretch of the course, in the same units as the marker.
 * The player sees and closes exactly the same band. */
export function gateBand(level: PuzzleLevel, index: number, elapsed: number) {
  if (!level) return { ...GATE_WINDOW, slide: 0 };
  const { opens, closes, slide } = LATCHES[level][index]!;
  const phase = Math.max(0, Math.min(1, elapsed / COURSE[index]!.seconds));
  return { opens: opens + phase * slide, closes: closes + phase * slide, slide: phase < 1 ? slide : 0 };
}

/** Once per gate Hugo can ease the heifer into a walk for one breath. */
export const BRAKE = { duration: 1.15, bonus: .5, speed: 0.38 } as const;

/** The bright middle third buys a longer breath on the next stretch only. */
export const SWEET_SPOT = 1 / 3;
export function gateCentre(progress: number, { opens, closes }: { opens: number; closes: number }): boolean {
  const inset = (closes - opens) * (1 - SWEET_SPOT) / 2;
  return progress >= opens + inset && progress <= closes - inset;
}

/** Integrate both parts of the frame where the breath runs out. */
export function courseStep(dt: number, left: number, held: boolean) {
  const slow = held ? Math.min(dt, left) : 0;
  return { elapsed: dt - slow * (1 - BRAKE.speed), left: left - slow };
}

export function gateResult(progress: number, band: { opens: number; closes: number } = GATE_WINDOW): 'early' | 'caught' | 'late' {
  if (progress < band.opens) return 'early';
  return progress <= band.closes ? 'caught' : 'late';
}
