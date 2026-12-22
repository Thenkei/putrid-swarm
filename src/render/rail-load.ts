import { smoothstep } from './noise';

// Fraction of the crossing, shared by the drawings, rail and sound even on
// the slower one-handed route.
export const GRIP = .16, ASTRIDE = .48, LET_GO = .68, TOUCHDOWN = .82;
export const RAIL_HEIGHT = 29;

/** Vertical travel at the top of the rail, in unzoomed pixels. A short
 * impulse from the palm precedes the full seated load. Once unloaded, the
 * rail rings down about its resting position independently of the boots. */
export function railSink(progress: number): number {
  if (progress <= GRIP || progress >= 1) return 0;
  const palm = .85 * smoothstep(GRIP, .215, progress) * (1 - smoothstep(.215, .32, progress));
  const weight = 2.8 * smoothstep(GRIP, ASTRIDE, progress) * (1 - smoothstep(.52, LET_GO, progress));
  const release = Math.max(0, progress - LET_GO);
  return palm + weight - 1.65 * Math.sin(38 * release) * Math.exp(-10 * release) * (1 - smoothstep(.88, 1, progress));
}
