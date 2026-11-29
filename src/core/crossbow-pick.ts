// The crossbow picked from the cameras: the player chooses on the feed whom the bolt is for, Hugo goes to that
// side's opening, looses it, and comes back. One bolt per trip. Should the one chosen be gone when he gets there,
// the bolt goes to the nearest infected that opening can still take, and only with nobody left does he bring it back.

import { boltTargets, COCK_LATCH, OPENINGS, SORTIE, sillOccupied, sillOf, type Opening } from './crossbow-night';
import { takesBolt, type BoltHit, type NightSim } from './night';
import type { SectorId } from './types';

/**
 * Seconds on the sill between the opening swinging wide and the bolt leaving: the crossbow shouldered at someone
 * already chosen. Turning it onto someone else takes as long again, so the feed shows the turn before the bolt.
 */
export const SHOULDER_SECONDS = 0.6;

type InSector = (x: number, y: number) => boolean;
type Lot = Pick<NightSim, 'enemies'>;

/** Who can be picked on that side: whatever a bolt can take there, and nothing else. */
export function pickable(sim: Lot, inSector: InSector): number[] {
  return boltTargets(sim, inSector);
}

/** The nearest of `ids` to that side's sill, the first to reach the door: the one offered first. */
export function firstPick(sim: Lot, ids: readonly number[], sector: SectorId): number | null {
  const sill = sillOf(sector);
  let best: { id: number; d: number } | null = null;
  for (const e of sim.enemies) {
    if (!ids.includes(e.id)) continue;
    const d = Math.hypot(e.x - sill.x, e.y - sill.y);
    if (!best || d < best.d) best = { id: e.id, d };
  }
  return best?.id ?? null;
}

/**
 * Who the bolt goes to when the one it was for is gone: the nearest to the sill of the infected that side's opening
 * can still take. Never a neighbour: two bolts are his count and the quiver holds three for the week, so a bolt only
 * goes into him when the player chose him. A bolt chosen for a neighbour is his or nobody's.
 */
export function standIn(sim: Lot, sector: SectorId, inSector: InSector, forNeighbour: boolean): number | null {
  if (forNeighbour) return null;
  const ids = pickable(sim, inSector).filter((id) => !sim.enemies.find((e) => e.id === id)?.def.boss);
  return firstPick(sim, ids, sector);
}

/** A figure as the feed draws it: feet at (x, y), `h` tall and `w` wide, in screen pixels. */
export interface SightBody {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The figure whose body holds the point, the nearest one in front when they overlap. */
function underPoint(point: { x: number; y: number }, bodies: readonly SightBody[]): number | null {
  let best: SightBody | null = null;
  for (const body of bodies) {
    if (Math.abs(point.x - body.x) > body.w / 2 || point.y > body.y || point.y < body.y - body.h) continue;
    if (!best || body.y > best.y) best = body;
  }
  return best?.id ?? null;
}

/** Who the pointer is on: the body under it, or else the nearest chest within `slack` pixels (figures are small on a camera). */
export function pickAt(point: { x: number; y: number }, bodies: readonly SightBody[], slack: number): number | null {
  const under = underPoint(point, bodies);
  if (under !== null) return under;
  let best: { id: number; d: number } | null = null;
  for (const body of bodies) {
    const d = Math.hypot(point.x - body.x, point.y - (body.y - body.h * 0.55));
    if (d <= slack && (!best || d < best.d)) best = { id: body.id, d };
  }
  return best?.id ?? null;
}

/**
 * The order ← → walk the marks in. Left to right as they stood when first offered, and kept so while they walk:
 * a crowd shuffling at a door does not reorder what the player is stepping through. Those who left drop out; a
 * newcomer goes in before the first one now standing to his right.
 */
export function pickOrder(previous: readonly number[], bodies: readonly SightBody[]): number[] {
  const x = new Map(bodies.map((b) => [b.id, b.x]));
  const order = previous.filter((id) => x.has(id));
  const fresh = bodies.filter((b) => !order.includes(b.id)).sort((a, b) => a.x - b.x || a.id - b.id);
  for (const body of fresh) {
    const at = order.findIndex((id) => x.get(id)! > body.x);
    order.splice(at < 0 ? order.length : at, 0, body.id);
  }
  return order;
}

/** The next one along `order` (1) or the one before (-1), wrapping round; the first or the last when none is held. */
export function cyclePick(order: readonly number[], current: number | null, step: 1 | -1): number | null {
  if (order.length === 0) return null;
  const at = current === null ? -1 : order.indexOf(current);
  if (at < 0) return (step === 1 ? order[0] : order[order.length - 1])!;
  return order[(at + step + order.length) % order.length]!;
}

const cockSeconds = (oneArm: boolean): number => (oneArm ? SORTIE.cockOneArm : SORTIE.cock);

/** Seconds the desk is left alone for one trip when nothing rushes him and the one chosen is still there. */
export function tripSeconds(opening: Opening, oneArm: boolean): number {
  const o = SORTIE[opening];
  return Math.max(o.reach + SHOULDER_SECONDS, cockSeconds(oneArm)) + o.back;
}

/** Seconds after he gets up at which the cocking sound starts, so that its latch lands as the bolt seats on the string. */
export const tripCockSoundAt = (oneArm: boolean): number => cockSeconds(oneArm) - COCK_LATCH[oneArm ? 'one' : 'two'];

export type TripPhase = 'going' | 'sill' | 'back' | 'done';
export type TripEvent = 'arrived' | 'retargeted' | 'shot' | 'gone' | 'pushed' | 'home';
/** What came of a trip: the bolt went in, nobody was left for it, or he was pushed back in first. */
export type TripOutcome = 'shot' | 'gone' | 'pushed';

/** One trip from the desk to an opening and back, for one bolt, on the simulation's clock. */
export class Trip {
  readonly opening: Opening;
  readonly started: number;
  phase: TripPhase = 'going';
  /** Simulation time at which the way out or the way back ends. */
  until: number;
  /** When the bolt is on the string: cocked on the way out, with the stirrup when he has one arm. */
  readonly cockedAt: number;
  /** Whom the bolt is for now: the one chosen, or the one he turned to when that one was gone. */
  target: number;
  /** The last turn onto someone else, and from whom, so the feed can carry its mark across. */
  turned: { readonly at: number; readonly from: number } | null = null;
  outcome: TripOutcome | null = null;
  hit: BoltHit | null = null;
  arrivedAt: number | null = null;
  shotAt: number | null = null;
  /** The one chosen is a neighbour: the bolt is his or nobody's. */
  private readonly forNeighbour: boolean;

  constructor(sim: Pick<NightSim, 'time' | 'enemies'>, readonly sector: SectorId, readonly chosen: number, oneArm: boolean, private readonly inSector: InSector) {
    this.started = sim.time;
    this.opening = OPENINGS[sector];
    this.until = this.started + SORTIE[this.opening].reach;
    this.cockedAt = this.started + cockSeconds(oneArm);
    this.target = chosen;
    this.forNeighbour = !!sim.enemies.find((e) => e.id === chosen)?.def.boss;
  }

  /** Away from the desk: from the moment he gets up until the bar or the shutter is back. */
  get away(): boolean {
    return this.phase !== 'done';
  }

  /** Seconds before the bolt is on the string (0 when it is). */
  cocking(time: number): number {
    return Math.max(0, this.cockedAt - time);
  }

  /** The one the bolt is for is still standing on that side, and can still take it. */
  stillThere(sim: Lot): boolean {
    const e = sim.enemies.find((enemy) => enemy.id === this.target);
    return !!e && takesBolt(e) && this.inSector(e.x, e.y);
  }

  /** When the bolt leaves if nothing changes: shouldered, cocked, and shouldered again after a turn. */
  private shootAt(arrived: number): number {
    const turnedAt = this.turned ? this.turned.at + SHOULDER_SECONDS : -Infinity;
    return Math.max(arrived + SHOULDER_SECONDS, this.cockedAt, turnedAt);
  }

  /** Seconds before he is back at the desk, as things stand now. */
  remaining(time: number): number {
    if (this.phase === 'done') return 0;
    if (this.phase === 'back') return Math.max(0, this.until - time);
    const arrived = this.phase === 'sill' ? (this.arrivedAt ?? time) : this.until;
    return Math.max(0, this.shootAt(arrived) - time) + SORTIE[this.opening].back;
  }

  /** Advances to the simulation's time; `shoot` is what a bolt into an id does (the scene's `CrossbowBolt.hit`). */
  tick(sim: Pick<NightSim, 'time' | 'enemies' | 'outcome' | 'crookedBar'>, shoot: (id: number) => BoltHit): TripEvent | null {
    // The night's clock is a sum of steps: a moment due on a step is reached on it, however late in the night.
    const time = sim.time + 1e-9;
    if (this.phase === 'done') return null;
    if (sim.outcome !== 'ongoing' && this.phase !== 'back') {
      this.phase = 'done';
      return 'home';
    }
    if (this.phase === 'back') {
      if (time < this.until) return null;
      this.phase = 'done';
      return 'home';
    }
    if (this.phase === 'going') {
      if (time < this.until) return null;
      this.phase = 'sill';
      this.arrivedAt = time;
      // Whether the one chosen is still there is looked at from the next step on, the opening heard swinging first.
      return this.push(sim) ?? 'arrived';
    }
    const pushed = this.push(sim);
    if (pushed) return pushed;
    const checked = this.check(sim);
    if (checked) return checked;
    if (time < this.shootAt(this.arrivedAt ?? time)) return null;
    const hit = shoot(this.target);
    if (hit === 'none') return this.headBack(time, 'gone');
    this.hit = hit;
    this.shotAt = time;
    return this.headBack(time, 'shot');
  }

  /** On the sill, the one the bolt is for gone: he turns to the stand-in, or heads back with the bolt. */
  private check(sim: Pick<NightSim, 'time' | 'enemies'>): TripEvent | null {
    if (this.stillThere(sim)) return null;
    const next = standIn(sim, this.sector, this.inSector, this.forNeighbour);
    if (next === null) return this.headBack(sim.time, 'gone');
    this.turned = { at: sim.time, from: this.target };
    this.target = next;
    return 'retargeted';
  }

  private headBack(time: number, outcome: TripOutcome): TripEvent {
    this.outcome ??= outcome;
    this.phase = 'back';
    this.until = time + SORTIE[this.opening].back;
    return outcome;
  }

  /** Somebody who can grab on the step of a door: shoved back through the doorway, the bar back crooked, the bolt kept. */
  private push(sim: Pick<NightSim, 'time' | 'enemies' | 'crookedBar'>): TripEvent | null {
    if (!sillOccupied(sim, this.sector)) return null;
    sim.crookedBar(this.sector, SORTIE.pushLoss);
    return this.headBack(sim.time, 'pushed');
  }
}
