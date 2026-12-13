import { RESOURCE_IDS, type Cost } from '../../core/types';

const limit = (x: number, max: number) => Math.min(max, Math.max(-max, x));
const approach = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt);

/** All displacements are local to the wagon. The road owns distance, arrival and camera timing. */
export class Suspension {
  private readonly load: number;
  private speed: number;
  private lateral = 0;
  private rate = 0;
  private pitch = 0;
  private tilt = 0;
  lane = 1.03;
  heading = 0;
  steering = 0;

  constructor(loot: Cost | undefined, speed: number) {
    this.load = Math.min(1, RESOURCE_IDS.reduce((n, k) => n + (loot?.[k] ?? 0), 0) / 10);
    this.speed = speed;
  }

  update(dt: number, distance: number, speed: number, steer: number, turn: number) {
    const load = this.load;
    // Critically damped lateral motion. Settle at the requested offset without
    // overshooting the verge, even on a full reversal at low frame rates.
    if (dt > 0) {
      const target = 1.03 + steer * 1.52;
      const k = 8.6 - 1.5 * load;
      const error = this.lane - target;
      const v = this.lateral + k * error;
      const decay = Math.exp(-k * dt);
      this.lane = target + (error + v * dt) * decay;
      this.lateral = (this.lateral - k * v * dt) * decay;
      const old = this.heading;
      this.heading = approach(old, limit(-Math.atan2(this.lateral, Math.max(6, speed)), .19), 13, dt);
      this.rate = approach(this.rate, (this.heading - old) / dt, 10, dt);
      this.steering = approach(this.steering, limit(turn * 2.7 + .28 * this.rate, .25), 16, dt);
      this.tilt = approach(this.tilt, limit(-this.rate * (.078 + load * .028), .057), 8 - load, dt);
      this.pitch = approach(this.pitch, limit(.0027 * (speed - this.speed) / dt, .036), 8, dt);
      this.speed = speed;
    }
    // Both axles run over the same ripples, separated by the 2.89 m wheelbase.
    const ripple = (s: number) => .007 * Math.sin(s * 3.5) + .012 * Math.sin(s * 1.1) + .003 * Math.sin(s * 8);
    const front = ripple(distance + 1.46), rear = ripple(distance - 1.43);
    const jolt = (front - rear) * Math.min(1, speed / 9);
    return {
      roll: this.tilt + limit(-turn * speed * .134, .044),
      pitch: this.pitch + .25 * jolt + load * .006,
      bounce: .5 * (front + rear) - load * .023,
      rack: .24 * jolt,
      brake: Math.max(0, -this.pitch / .036),
    };
  }
}
