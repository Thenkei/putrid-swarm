// Whoever comes to the yard on foot by day: la Factrice on Monday or the Campeur once the stove has burned, up from the
// road to the mailbox, and Gérard beside the wagon when his own truck has broken down on the bend, by the barn's track.
// They wait there, and go back the way they came once they have been heard. The figure is painted by `gateCaller`
// (render/yard-visits.ts). Here it is only carried along that way.

import { GRID_H, GRID_W, MAILBOX, PARKED_CAR, roadCentre } from '../core/map';
import { clamp01, smoothstep } from '../core/math';
import { calmMotion } from '../engine/motion';
import { depthOf, project, type View } from './projection';
import type { Neighbour } from './roadside-people';
import { gateCaller, GAITS } from './yard-visits';

interface Spot { readonly x: number; readonly y: number }

/** Where they wait, on the grass beside the mailbox. */
export const AT_GATE: Spot = { x: MAILBOX.x + 1.8, y: MAILBOX.y + .6 };
/**
 * Where Gérard waits, against the side of the wagon. What he stands in front of is the wagon and not a cell a trap may
 * be on; and from the back of the house he is seen beside the chimney, where a step further on puts his head on top of it.
 */
export const BY_WAGON: Spot = { x: PARKED_CAR.x + PARKED_CAR.w + .1, y: PARKED_CAR.y + 1.8 };

/** Where he stands back to while Hugo gets in or out: clear of the door, the tins, and every way the wagon leaves by. */
const CLEAR_OF_WAGON: readonly [Spot, ...Spot[]] = [{ x: 20.6, y: 14.2 }, { x: 20.4, y: 15.6 }, { x: 19.2, y: 16.4 }];
/** The first of those places that Hugo has not laid a trap on. */
export const clearOfWagon = (traps: readonly Spot[]): Spot =>
  CLEAR_OF_WAGON.find(({ x, y }) => !traps.some(trap => Math.hypot(trap.x + .5 - x, trap.y + .5 - y) < 1)) ?? CLEAR_OF_WAGON[0];

/** Seconds they take to turn round. */
const TURN = .22;
/** They set off, and stop, at this part of their pace, which is whole that many cells away. */
const STARTING = { pace: .4, cells: .8 } as const;
/** La Factrice stands until she is that far, and runs from there on: cells. */
const RUNS = { from: .12, to: .3 } as const;
/** The last cells of the way, where the trees along the road close on them. */
const SWALLOWED = 2;
/** With the movements reduced nobody walks: they come and go where they stand, in this many seconds. */
const STILL_SECONDS = .4;
/** On a bend that runs straight up or down the screen, the ground is not made steeper than along a road. */
const STEEP = .5;
/** Seconds to step aside for whoever builds, and to be back. */
const ASIDE_SECONDS = .2;

type Way = readonly (Spot & { readonly walked: number })[];

/** From their place onto the middle of the road in one bend, then along it, with the cells walked at each point. */
function wayOut(from: Spot, bend: Spot, road: readonly Spot[]): Way {
  const joins = road[0]!, points: Spot[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t;
    points.push({ x: a * from.x + b * bend.x + c * joins.x, y: a * from.y + b * bend.y + c * joins.y });
  }
  points.push(...road.slice(1));
  let walked = 0;
  return points.map((spot, i) => {
    const before = points[i - 1] ?? spot;
    walked += Math.hypot(spot.x - before.x, spot.y - before.y);
    return { ...spot, walked };
  });
}

/** The first cells of a road past the edge of the lot. */
const beyond = (edge: number) => Array.from({ length: 10 }, (_, i) => edge + .6 + .4 * i);
const GATE_ROAD = beyond(GRID_H).map(y => ({ x: roadCentre('gate', y), y }));
const BARN_ROAD = beyond(GRID_W).map(x => ({ x, y: roadCentre('barn', x) }));
const FROM_GATE = wayOut(AT_GATE, { x: GATE_ROAD[0]!.x, y: AT_GATE.y + .75 }, GATE_ROAD);
const WAYS: Readonly<Record<Neighbour, Way>> = {
  mail: FROM_GATE, camper: FROM_GATE,
  // Along the wagon's side, clear of the tins on their stake.
  mechanic: wayOut(BY_WAGON, { x: BY_WAGON.x, y: BARN_ROAD[0]!.y }, BARN_ROAD),
};

function along(way: Way, walked: number): Spot {
  const next = Math.max(1, way.findIndex(point => point.walked >= walked));
  const from = way[next - 1]!, to = way[next]!, t = (walked - from.walked) / (to.walked - from.walked);
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
}

export interface VisitorPose extends Spot {
  /** 0 to 1: how much of them is seen. */
  readonly presence: number;
  /** 1 as they stand and wait, looking at the house; -1 with their back to it, on the way to the road. */
  readonly turned: number;
  /** 0 to 1: from standing to their full stride. */
  readonly stride: number;
  /** Cells gone over since they were first seen. */
  readonly trodden: number;
  /** The way they are going, in cells. */
  readonly ahead: Spot;
}

/** Whoever is on foot in the yard, as its picture shows them. */
export interface OnFoot {
  readonly who: Neighbour;
  pose(): VisitorPose;
}

/** Someone who stands and waits for as long as they are seen. */
export const waitingAt = (who: Neighbour, spot: Spot): OnFoot =>
  ({ who, pose: () => ({ ...spot, presence: 1, turned: 1, stride: 0, trodden: 0, ahead: { x: 0, y: 0 } }) });

export class GateVisitor implements OnFoot {
  private readonly way: Way;
  private readonly length: number;
  /** Cells between them and the place where they wait. */
  private walked: number;
  /** Cells gone over, there and back. */
  private trodden = 0;
  private leaving = false;
  /** 0 to 1: how far they have turned their back to the house. */
  private away = 0;
  /** 0 to 1: how far they have stepped aside. */
  private aside = 0;

  /** `waiting`: already there when the yard is first seen. Otherwise they come up from the road. */
  constructor(readonly who: Neighbour, waiting: boolean) {
    this.way = WAYS[who];
    this.length = this.way.at(-1)!.walked;
    this.walked = waiting ? 0 : this.length;
  }

  get gone(): boolean { return this.leaving && this.walked >= this.length; }

  leave(): void { this.leaving = true; }

  /** Back to the place where they wait, wherever they had got to. */
  stay(): void { this.leaving = false; }

  /** Moves them on, or out of the way of whoever builds. Returns how near the step is that has just come down, 0 without one. */
  advance(dt: number, building = false, still = calmMotion()): number {
    const stepped = still ? 1 : dt / ASIDE_SECONDS;
    this.aside = clamp01(this.aside + (building ? stepped : -stepped));
    const before = this.walked, { length } = this, { pace, step } = GAITS[this.who];
    const covered = dt * (still ? length / STILL_SECONDS : pace * (STARTING.pace + (1 - STARTING.pace) * clamp01(before / STARTING.cells)));
    this.walked = this.leaving ? Math.min(length, before + covered) : Math.max(0, before - covered);
    this.away = clamp01(this.away + (this.leaving ? dt : -dt) / TURN);
    const trodden = this.trodden;
    this.trodden += Math.abs(this.walked - before);
    return still || Math.floor(trodden / step) === Math.floor(this.trodden / step) ? 0 : 1 - this.walked / length;
  }

  pose(still = calmMotion()): VisitorPose {
    const { walked, way, length, trodden } = this, seen = 1 - this.aside;
    const near = along(way, Math.max(0, walked - .05)), far = along(way, Math.min(length, walked + .05)), sign = this.leaving ? 1 : -1;
    const ahead = { x: sign * (far.x - near.x), y: sign * (far.y - near.y) };
    if (still) return { ...along(way, 0), presence: seen * (1 - walked / length), turned: 1, stride: 0, trodden: 0, ahead };
    return {
      ...along(way, walked),
      presence: seen * (1 - smoothstep(length - SWALLOWED, length, walked)),
      turned: 1 - 2 * smoothstep(0, 1, this.away),
      // As she leaves, her running picture takes over while she is seen edge on.
      stride: this.who === 'mail' ? smoothstep(RUNS.from, RUNS.to, walked) : smoothstep(0, GAITS[this.who].step / 2, walked),
      trodden, ahead,
    };
  }
}

export function visitorDrawable(ctx: CanvasRenderingContext2D, view: View, visitor: OnFoot, time: number) {
  const { x, y, presence, turned, stride, trodden, ahead } = visitor.pose();
  return { depth: depthOf(view.rot, x, y), draw: () => {
    if (presence <= 0) return;
    const foot = project(view, x, y), next = project(view, x + ahead.x, y + ahead.y);
    const slope = (next.y - foot.y) / Math.max(1e-3, Math.abs(next.x - foot.x));
    ctx.save();
    ctx.globalAlpha *= presence;
    ctx.translate(foot.x, foot.y);
    // Seen edge on for an instant as they turn, never as thin as a line.
    ctx.scale((turned < 0 ? -1 : 1) * Math.max(.3, Math.abs(turned)), 1);
    ctx.translate(-foot.x, -foot.y);
    // Their feet are painted that much under the point `gateCaller` is given. A hand waves while the clock runs.
    gateCaller(ctx, view, { x: foot.x, y: foot.y - 8 * view.zoom }, visitor.who, calmMotion() ? 0 : time,
      { stride, trodden, slope: Math.max(-STEEP, Math.min(STEEP, slope)) });
    ctx.restore();
  } };
}
