export const COURSE = [
  { from: 8, to: 39, seconds: 2.5 },
  { from: 33, to: 65, seconds: 2.1 },
  { from: 59, to: 89, seconds: 1.8 },
] as const;

export const GATE_WINDOW = { opens: 0.58, closes: 0.88 } as const;

/** Once per gate Hugo can ease the heifer into a walk for one breath. */
export const BRAKE = { duration: 1.15, speed: 0.38 } as const;

/** Integrate both parts of the frame where the breath runs out. */
export function courseStep(dt: number, left: number, held: boolean) {
  const slow = held ? Math.min(dt, left) : 0;
  return { elapsed: dt - slow * (1 - BRAKE.speed), left: left - slow };
}

export function gateResult(progress: number): 'early' | 'caught' | 'late' {
  if (progress < GATE_WINDOW.opens) return 'early';
  return progress <= GATE_WINDOW.closes ? 'caught' : 'late';
}
