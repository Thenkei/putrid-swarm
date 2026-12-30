import { LastSteps } from '../src/core/last-steps';
import type { NightSim, SimEvent } from '../src/core/night';
import { doorStance } from '../src/house-layout';
import { crossingPose, setOut, shotDown, throughTheDoor, type Crossing } from '../src/render/door-crossing';
import { Footing, standing } from '../src/render/footing';
import type { Fallen } from '../src/render/infected';
import { LogReactions } from '../src/render/log-sweep';
import { Treeline } from '../src/render/treeline';

export const FRAME = 1 / 60;
/** The farthest a body thrown by a log goes between two pictures. A cut at a door is worth one to two whole cells. */
export const FASTEST = 0.55;

export interface Point { readonly x: number; readonly y: number }
export const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export interface Seen extends Point {
  readonly threshold?: string;
  readonly as: 'standing' | 'lying' | 'going in';
  /** What the trees or the dark of the house let through of him. */
  readonly presence: number;
  /** The ground his feet have covered. */
  readonly travel?: number;
}

/** What the desk does with a night (scenes/night.ts), down to the point where each of the infected is painted. */
export class Desk {
  private readonly reactions = new LogReactions();
  private readonly footing = new Footing();
  private readonly treeline = new Treeline();
  private readonly waiting: SimEvent[] = [];
  readonly fallen: Fallen[] = [];
  readonly crossings: Crossing[] = [];
  private last: number;
  private ending?: { readonly crowd: LastSteps; t: number };

  constructor(private readonly sim: NightSim) { this.last = sim.time; }

  /** The night is settled and the cameras are still on: the picture `dt` later. */
  after(dt: number): Map<number, Seen> {
    this.ending ??= { crowd: new LastSteps(this.sim, this.sim.outcome === 'overrun'), t: 0 };
    this.ending.t += dt;
    this.waiting.push(...this.ending.crowd.step(dt));
    return this.picture();
  }

  /** Where everybody is on the picture of this instant, by id. */
  picture(): Map<number, Seen> {
    const now = this.sim.time + (this.ending?.t ?? 0);
    for (const crossing of this.crossings) crossing.age += now - this.last;
    this.last = now;
    this.waiting.push(...this.sim.drainEvents());
    for (const event of this.waiting.splice(0)) {
      const showAt = 'showAt' in event ? event.showAt : undefined;
      if (showAt !== undefined && showAt > now) this.waiting.push(event);
      else if (event.type === 'log_release') this.reactions.release(event.contactAt, event.sweeps, now);
      else if (event.type === 'crossed') this.crossings.push(setOut(event.enemy, event.sector));
      else if (event.type === 'left') this.treeline.leave(event.enemy, false);
      else if (event.type === 'house_shot') {
        const caught = this.crossings.findIndex(crossing => crossing.id === event.enemyId);
        const body = caught >= 0 && shotDown(this.crossings[caught]!, false);
        if (body) this.fallen.push(body), this.crossings.splice(caught, 1);
      } else if (event.type === 'enemy_dead') {
        if (showAt === undefined) this.reactions.cancel(event.id);
        const { x, y, fx, fy, crawlDepth, threshold } = doorStance(event.pose);
        this.fallen.push({ id: event.id, type: event.enemy, x, y, fx, fy, crawlDepth, age: 0, ...(threshold && { threshold }) });
      }
    }
    for (let i = this.crossings.length - 1; i >= 0; i--) if (throughTheDoor(this.crossings[i]!, false)) this.crossings.splice(i, 1);
    this.reactions.advance(now);
    const seen = new Map<number, Seen>();
    for (const e of this.footing.enemies(this.treeline.enemies(this.reactions.enemies(this.sim.enemies, now), now, false), now)) {
      if (!e.alive) continue;
      const { x, y, travel, threshold } = standing(e), { presence = 1 } = e as { presence?: number };
      seen.set(e.id, { x, y, travel, presence, as: 'standing', ...(threshold && { threshold }) });
    }
    for (const { id, x, y, threshold } of this.footing.bodies(this.reactions.bodies(this.fallen, now), now)) {
      seen.set(id, { x, y, presence: 1, as: 'lying', ...(threshold && { threshold }) });
    }
    for (const { id, x, y, threshold, presence } of this.footing.bodies(this.crossings.map(crossing => crossingPose(crossing, false)), now)) {
      seen.set(id, { x, y, threshold, presence, as: 'going in' });
    }
    return seen;
  }
}
