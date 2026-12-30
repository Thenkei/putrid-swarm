import { GRID_H, GRID_W } from '../core/map';
import { smoothstep } from '../core/math';
import type { Enemy } from '../core/night';
import type { EnemyTypeId } from '../core/types';
import { mobCycle } from './mob-cycles';

// The simulation brings the infected in on the outermost cell of the lot, and lets go of them there. On the picture that
// cell is open grass: the trees they are meant to come from stand a step further out. Here they take that step. Whoever
// comes in is painted pushing out from between the trunks, and has made the step good before he can meet the first trap;
// whoever goes back walks on until the trees have closed on him. Nothing in the simulation waits for any of it.

/** An infected as the cameras have him near the trees. */
export type Seen = Enemy & { readonly presence?: number };

/** Cells covered on the lot by the time he is where the simulation has him. Traps start two cells in. */
const CAUGHT_UP = 1.9;
/** Seconds for the branches to let him through. */
const OUT_OF_THE_DARK = 0.45;
/** Cells past the edge between which the trees take him back. */
const SWALLOWED = { from: 0.5, to: 2.1 } as const;
/** How fast someone who has been walking along the trees turns in between them. */
const TURN_IN = 5;
/** Longer without a picture than this, and nobody was filming. */
const BLINK = 0.25;

interface Outward { readonly x: number; readonly y: number }

/** Away from the lot, by the side he is on. */
function outward(e: { readonly x: number; readonly y: number }): Outward {
  const sides = [[e.x, -1, 0], [GRID_W - e.x, 1, 0], [e.y, 0, -1], [GRID_H - e.y, 0, 1]] as const;
  const [, x, y] = sides.reduce((nearest, side) => (side[0] < nearest[0] ? side : nearest));
  return { x, y };
}

/** One whole stride: made good, it leaves both feet exactly where the simulation's own count of the ground has them. */
export const stepOut = (type: EnemyTypeId): number => mobCycle(type)?.stride ?? 1;

/** How far behind himself someone still is who has covered `travel` cells. The most of it goes with his first steps. */
const behind = (type: EnemyTypeId, travel: number): number => stepOut(type) * Math.max(0, 1 - travel / CAUGHT_UP) ** 2;

interface Leaving {
  enemy: Seen;
  readonly out: Outward;
  /** Cells since the edge. */
  walked: number;
}

/** One for the whole desk: asked again for the same instant, by the next camera, it gives the same answer. */
export class Treeline {
  /** Where each one came in, and when he was first seen; null for whoever did not come out of the trees. */
  private readonly arrivals = new Map<number, Outward & { readonly at: number } | null>();
  private readonly leaving: Leaving[] = [];
  private time = -Infinity;

  /** He has got back to the edge of the lot. */
  leave(enemy: Readonly<Enemy>, still: boolean): void {
    const out = outward(enemy);
    this.leaving.push({ enemy: this.comeOut({ ...enemy }, still), out, walked: 0 });
  }

  /** Everyone at `time`, the ones in the trees included. */
  enemies(enemies: readonly Enemy[], time: number, still: boolean): readonly Seen[] {
    this.advance(time, still);
    let seen: Seen[] | undefined;
    enemies.forEach((enemy, index) => {
      if (!enemy.alive) return;
      const painted = this.comeOut(enemy, still);
      if (painted !== enemy) (seen ??= [...enemies])[index] = painted;
    });
    return this.leaving.length ? [...(seen ?? enemies), ...this.leaving.map(l => l.enemy)] : seen ?? enemies;
  }

  private comeOut(enemy: Enemy, still: boolean): Seen {
    let from = this.arrivals.get(enemy.id);
    if (from === undefined) {
      // A neighbour has an entrance of his own, and the wire in the hedge holds whoever it takes right where it is laid.
      from = enemy.def.boss || enemy.hedgeCatch || enemy.travel >= CAUGHT_UP ? null : { ...outward(enemy), at: this.time };
      this.arrivals.set(enemy.id, from);
    }
    if (!from) return enemy;
    const presence = smoothstep(0, OUT_OF_THE_DARK, this.time - from.at);
    const step = still ? 0 : behind(enemy.type, enemy.travel);
    if (presence >= 1 && step === 0) {
      this.arrivals.set(enemy.id, null);
      return enemy;
    }
    return {
      ...enemy, presence, x: enemy.x + from.x * step, y: enemy.y + from.y * step,
      ...(step > 0 && { travel: enemy.travel + stepOut(enemy.type) - step }),
    };
  }

  private advance(time: number, still: boolean): void {
    if (time === this.time) return;
    const dt = time - this.time;
    this.time = time;
    if (!(dt > 0 && dt < BLINK)) this.leaving.length = 0;
    for (const leaving of this.leaving) {
      const { enemy, out } = leaving, turn = 1 - Math.exp(-TURN_IN * dt);
      const fx = enemy.fx + (out.x - enemy.fx) * turn, fy = enemy.fy + (out.y - enemy.fy) * turn, length = Math.hypot(fx, fy) || 1;
      const step = enemy.moveSpeed * dt;
      leaving.walked += step;
      leaving.enemy = {
        ...enemy, fx: fx / length, fy: fy / length, presence: 1 - smoothstep(SWALLOWED.from, SWALLOWED.to, leaving.walked),
        ...(!still && { x: enemy.x + fx / length * step, y: enemy.y + fy / length * step, travel: enemy.travel + step }),
      };
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) if (!this.leaving[i]!.enemy.presence) this.leaving.splice(i, 1);
  }
}
