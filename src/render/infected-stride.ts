import { smoothstep } from '../core/math';
import type { Enemy } from '../core/night';
import { mobCycle } from './mob-cycles';
import { hash2 } from './noise';

/** Shared by the painted gait, the microphone and the actor's stature. */
export function infectedTrait(id: number): number {
  const a = Math.sin(id * 12.9898 + 9.127) * 43758.5453;
  return a - Math.floor(a);
}

const pulse = (t: number, start: number, peak: number, end: number) =>
  smoothstep(start, peak, t) * (1 - smoothstep(peak, end, t));

// The shambler drags a boot, the runner pitches ahead of the hips and the
// brute puts more weight through the knee but rarely loses balance.
const gaits = {
  shambler: { drag: .035, hunch: .060, knee: .029, trip: 1, interval: 6 },
  runner:   { drag: .016, hunch: .043, knee: .019, trip: .68, interval: 8 },
  brute:    { drag: .023, hunch: .034, knee: .043, trip: .54, interval: 9 },
};

/** All offsets are relative to the painted stride. Distance alone runs the
 * motion, so a held frame or a different camera gives exactly the same pose. */
export function infectedStride(e: Enemy) {
  const { id, type } = e;
  const profile = mobCycle(type);
  const cycle = profile ? e.travel / profile.stride + infectedTrait(id) : 0;
  const phase = cycle % 1;
  if ((type !== 'shambler' && type !== 'runner' && type !== 'brute') ||
      !e.alive || e.action !== 'walk' || e.crawlDepth > 0 || e.hitFlash > 0 || e.blowRecovery > 0 ||
      e.nettedFor > 0 || e.stunnedFor > 0 || e.waitFor || (e.fileRank && e.shielded) ||
      e.lureDevice !== null || (e.burst && e.burst.stage !== 'ready')) {
    return { phase, lean: 0, dip: 0, drive: 0, twist: 0, stumble: 0 };
  }

  const gait = gaits[type];
  const wounded = smoothstep(0, .85, 1 - e.hp / e.def.hp);
  const carriage = hash2(id, 0, 31);
  const limp = hash2(id, 1, 31);
  // Measure from the weaker leg. The runner lands on frames 6 and 14.
  const steps = 2 * cycle + (type === 'runner' ? .25 : 0) - (limp < .5 ? 0 : 1);
  const pair = Math.floor(steps / 2);
  const beat = steps - 2 * pair;
  const t = beat % 1;
  const weight = beat < 1 ? .45 + Math.abs(limp - .5) + .55 * wounded : .21;
  const load = weight * pulse(t, 0, type === 'brute' ? .24 : .16, .64);

  // One toe catch in the interior of a block of strides. The other boot
  // takes the weight on its normal beat, then the shoulders rock back.
  const block = Math.floor(pair / gait.interval);
  const trip = 1 + Math.floor(hash2(id, block, 72) * (gait.interval - 2));
  const age = steps - 2 * (block * gait.interval + trip);
  const force = gait.trip * (.78 + .22 * wounded);
  const stumble = force * pulse(age, .32, .94, 1.46);
  const catchWeight = force * pulse(age, 1, 1.17, 1.6);
  const recover = force * pulse(age, 1.18, 1.54, 2);

  // Delay only the swing. Both ends of every step retain their exact
  // distance, even during a stumble. The runner also keeps the loop seam.
  const swing = pulse(t, type === 'runner' ? .25 : .08, .55, .96);
  const delay = gait.drag * swing * (weight + .39 * stumble);
  const hunch = gait.hunch * (2 * carriage - .68 + .52 * wounded);
  return {
    phase: phase - delay,
    lean: hunch + .039 * load + .097 * stumble - .048 * recover,
    dip: gait.knee * load + .041 * catchWeight,
    drive: swing * (.011 * weight + .019 * stumble - .017 * recover),
    twist: -.95 * hunch - .10 * load - .15 * stumble + .23 * catchWeight + .07 * recover,
    stumble,
  };
}
