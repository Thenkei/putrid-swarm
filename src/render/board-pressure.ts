import { smoothstep } from './noise';
import type { Enemy, NightSim } from '../core/night';
import { commonWalker } from './infected-reaction';

/** Force in yard coordinates. The hands stay braced a little longer than
 * the peak of a pull, so staggered shoulders can carry each other's load. */
export interface BoardLoad {
  x: number; y: number;
  hands: number;
  braceX: number; braceY: number;
}

/** When the route turns alongside a fence, a sleeve or shoulder can
 * glance off it. This isn't a strike. It never writes damage or a grip. */
export function brushFence(e: Enemy, devices: NightSim['devices']) {
  if (!commonWalker(e.type) || e.action !== 'walk' || e.crawlDepth > 0 || e.shielded || e.lureDevice !== null ||
      !e.alive || e.stunnedFor > 0 || e.nettedFor > 0 || e.hitFlash > 0 || e.gripTarget !== null) return;
  let best: { id: number; x: number; y: number; force: number } | undefined;
  for (const d of devices) {
    if (d.type !== 'fence' || d.hp <= 0 || d.state === 'broken') continue;
    const dx = d.x + .5 - e.x, dy = d.y + .5 - e.y;
    const r2 = dx * dx + dy * dy;
    if (r2 > 1.65) continue;
    // Project on the rail's normal, including both diagonal placements.
    const nx = d.facing === 0 ? 0 : d.facing === 1 ? 1 : Math.SQRT1_2;
    const ny = d.facing === 0 ? 1 : d.facing === 1 ? 0 : d.facing === 2 ? Math.SQRT1_2 : -Math.SQRT1_2;
    const across = dx * nx + dy * ny;
    const parallel = Math.abs(e.fx * ny - e.fy * nx);
    const force = smoothstep(.5, .96, parallel) * (1 - smoothstep(.37, 1.65, r2)) *
      smoothstep(.1, .48, Math.abs(across)) * e.def.size;
    if (force <= (best?.force ?? .01)) continue;
    const direction = Math.sign(across);
    best = { id: d.id, x: direction * nx, y: direction * ny, force };
  }
  return best;
}

/** A spring attached to one real fence or jamb, shared by every camera.
 * Lone grips use their painted timing. A crowd loads the same plank until
 * the hands slip away, even if they let go on different simulation ticks. */
export class BoardPressure {
  private togetherAt = -Infinity;
  private vx = 0;
  private vy = 0;
  private ready = true;
  x = 0;
  y = 0;
  coupling = 0;
  fleckAt = -Infinity;
  fleckX = 0;
  fleckY = 0;

  update(time: number, dt: number, load: BoardLoad | undefined, previousX: number, previousY: number): boolean {
    const together = load && load.hands >= 2;
    if (together) this.togetherAt = time;
    const age = time - this.togetherAt;
    if (age >= .48) {
      this.vx = this.vy = 0;
      this.coupling = 0;
      this.ready = true;
      return false;
    }
    if (dt === 0) {
      this.x = previousX;
      this.y = previousY;
      return true;
    }

    // Sum the forces before limiting their length. Attackers on opposite
    // faces cancel, including the weight borne between their strongest tugs.
    const fx = load ? load.x + (together ? load.braceX : 0) : 0;
    const fy = load ? load.y + (together ? load.braceY : 0) : 0;
    const divisor = Math.max(1, Math.hypot(fx,fy) / (together ? 1.58 : 1.3));
    const tx = fx / divisor, ty = fy / divisor;

    // Exact damped response to a held force. A long render step, a paused
    // monitor or an extra thumbnail draw cannot build up spring energy.
    const drag = 13, rate = 21;
    const decay = Math.exp(-drag * dt);
    const c = decay * Math.cos(rate * dt), s = decay * Math.sin(rate * dt) / rate;
    const k = drag * drag + rate * rate;
    const dx = previousX - tx, dy = previousY - ty;
    // Fade back into lone-grip timing once. Applying the entire envelope at
    // every frame would shorten a recoil on a fast display.
    const fade = 1 - smoothstep(.18, .48, age);
    const settle = age <= .18 ? 1 : fade / (1 - smoothstep(.18, .48, age - dt));
    this.coupling = .21 * fade;
    this.x = tx + ((c + drag*s) * dx + s * this.vx) * settle;
    this.y = ty + ((c + drag*s) * dy + s * this.vy) * settle;
    this.vx = ((c - drag*s) * this.vx - k * s * dx) * settle;
    this.vy = ((c - drag*s) * this.vy - k * s * dy) * settle;
    const strain = Math.hypot(this.x,this.y);
    if (strain > 1.68) {
      this.x *= 1.68 / strain;
      this.y *= 1.68 / strain;
    }
    // Shed a few fibres on a fresh overload, never on every damage tick.
    if (strain < .78) this.ready = true;
    if (together && this.ready && strain > 1.32 && time - this.fleckAt > .75) {
      this.ready = false;
      this.fleckAt = time;
      this.fleckX = this.x;
      this.fleckY = this.y;
    }
    return true;
  }
}
