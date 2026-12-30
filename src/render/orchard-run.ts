// The rabbit clapped away (scenes/orchard.ts): the leaps that take it off the flattened grass, over the cable and up
// the meadow behind the pole, into the mist under the trees. Everything is in pixels of the pole's painting, so the
// run is the same whatever the camera does. The tufts it lands behind are cut out of that very painting at these
// landings (tools/orchard-run-grass.py).

import RUN from './orchard-run.json';

export const RUN_LANDINGS = RUN.landings;
export const RUN_GRASS = RUN.grass;

/** How long it is seen for, once it has bolted. */
export const RUN_SECONDS = RUN_LANDINGS[RUN_LANDINGS.length - 1]!.at;

/** Rows of the painting: the air is clear below the first, and nothing is seen through the mist above the second. */
const MIST = { from: 186, to: 146 } as const;
/** The height of a leap on the flattened grass; the further ones follow the distance. */
const LEAP = 92;

export interface RunStep {
  /** The ground under it. */
  readonly x: number;
  readonly y: number;
  /** How far above that ground its paws are. */
  readonly hop: number;
  /** How large it is seen at that distance: 1 on the flattened grass. */
  readonly size: number;
  /** Which of its leaps this is, and how far through it, 0..1. */
  readonly leap: number;
  readonly phase: number;
  /** What the mist leaves of it. */
  readonly alpha: number;
  /** The row of the painting from which the tufts are in front of it: those further up are behind. */
  readonly tufts: number;
}

/** Ground nearer the horizon is further away. */
export const runSize = (y: number): number => (y - RUN.horizon) / (RUN_LANDINGS[0]!.y - RUN.horizon);

/** Where it is, this long after it bolted. Null once the mist has it. */
export function runAt(seconds: number): RunStep | null {
  if (seconds >= RUN_SECONDS) return null;
  const next = Math.max(1, RUN_LANDINGS.findIndex(landing => seconds < landing.at));
  const from = RUN_LANDINGS[next - 1]!;
  const to = RUN_LANDINGS[next]!;
  const phase = Math.max(0, (seconds - from.at) / (to.at - from.at));
  const y = from.y + (to.y - from.y) * phase;
  const size = runSize(y);
  const clear = Math.min(1, Math.max(0, (y - MIST.to) / (MIST.from - MIST.to)));
  return {
    x: from.x + (to.x - from.x) * phase,
    y,
    hop: 4 * phase * (1 - phase) * LEAP * size,
    size,
    leap: next - 1,
    phase,
    alpha: clear * clear * (3 - 2 * clear),
    tufts: y - RUN_GRASS.above * size,
  };
}

/** How far above the foot line of its cell a bounding cel's lowest paw is, in cell pixels. */
export const pawGap = (frame: number): number => RUN.paws[frame] ?? 0;
