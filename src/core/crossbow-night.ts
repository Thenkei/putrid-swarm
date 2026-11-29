// The crossbow at night: Hugo leaves the desk for the opening that faces the camera on screen,
// shoots from it, and comes back. The night runs on meanwhile, on the stove's rule.
// What a trip does with the target picked on the camera is `src/core/crossbow-pick.ts`.

import { boltsLeft, QUIVER, spendBolt } from './crossbow';
import { ENTRIES } from './map';
import { canGrab, GRAB_REACH, porchTraffic } from './moon-pack';
import { takesBolt, type BoltHit, type NightSim } from './night';
import type { GameState, NeighborId, SectorId } from './types';
import { DOOR_REACH, THRESHOLDS } from '../house-layout';

/** How Hugo gets out on each side of the house. */
export type Opening = 'door' | 'window';

/**
 * Read off the two painted faces (`obj_house_front`, `obj_house_back`): a front door with its porch, and a
 * back door under a little roof, open on the gate and back cameras. The barn side has only the cart
 * doors, too heavy to hold ajar, so he goes up to the window over the barn roof; the orchard side has
 * the glazed double window behind its shutters.
 */
export const OPENINGS: Readonly<Record<SectorId, Opening>> = { portail: 'door', grange: 'window', arriere: 'door', verger: 'window' };

/**
 * Seconds. A door is quick to open and to bar again, but it can be rushed. A window cannot be rushed,
 * but its shutter has to be unnailed and nailed back.
 */
export const SORTIE = {
  door: { reach: 2.5, back: 2.5 },
  window: { reach: 3.5, back: 4 },
  /** Cocking the bolt from the moment he gets up, with two hands, and with one (the stirrup under the boot). */
  cock: 2.2,
  cockOneArm: 3.4,
  /** What a door loses when Hugo is pushed back in and the bar goes back crooked. */
  pushLoss: 30,
} as const;

/** How the caption speaks of a neighbour a bolt has marked: la Factrice and la Maire are women. */
export const neighbourPronoun = (boss: NeighborId): 'he' | 'she' => (boss === 'mail' || boss === 'mayor' ? 'she' : 'he');

/** What Hugo says at the opening: recorded lines, their subtitle under `voice` in the strings. */
export const CROSSBOW_LINES = {
  first: 'vo_crossbow_first',
  /** One take per bolt: each is heard once a week. */
  count: ['vo_crossbow_count_1', 'vo_crossbow_count_2', 'vo_crossbow_count_3'],
  neighbour: { he: 'vo_crossbow_neighbour_he', she: 'vo_crossbow_neighbour_she' },
  refused: { breached: 'vo_crossbow_refused_breached', threshold: 'vo_crossbow_refused_threshold', cub: 'vo_crossbow_refused_cub' },
} as const;

/** The line said as the `shot`-th bolt of the week leaves (1 to 3). */
export const countLine = (shot: number) => CROSSBOW_LINES.count[Math.max(0, Math.min(CROSSBOW_LINES.count.length - 1, shot - 1))]!;

/** The line said over a neighbour the bolt has marked or felled. */
export const neighbourLine = (boss: NeighborId) => CROSSBOW_LINES.neighbour[neighbourPronoun(boss)];

type VoiceId = (typeof CROSSBOW_LINES.count)[number] | (typeof CROSSBOW_LINES.neighbour)[keyof typeof CROSSBOW_LINES.neighbour];

/** What is heard and read when a bolt goes in: the count, said aloud; then the line over a neighbour, said or only read. */
export interface BoltWords {
  readonly count: VoiceId;
  /** Said after the count: only over the bolt that gives a neighbour his count while he has still to finish. */
  readonly neighbour: VoiceId | null;
  /** Read after the count, never said: the first bolt in a neighbour, who walks on with it. */
  readonly planted: 'he' | 'she' | null;
}

/** The words for the `shot`-th bolt of the week, given what it did and to whom. */
export function boltWords(hit: BoltHit, boss: NeighborId | null | undefined, shot: number): BoltWords {
  const count = countLine(shot);
  if (!boss) return { count, neighbour: null, planted: null };
  if (hit === 'planted') return { count, neighbour: null, planted: neighbourPronoun(boss) };
  // Felled at once, his gesture done already: « il finit d’abord » would be untrue, so only the count.
  if (hit === 'marked') return { count, neighbour: neighbourLine(boss), planted: null };
  return { count, neighbour: null, planted: null };
}

/** Whether that hit put a bolt in a neighbour, who keeps it to the end of his night. */
export const boltInNeighbour = (hit: BoltHit): boolean => hit === 'planted' || hit === 'marked' || hit === 'felled';

/** What Hugo says when he will not open: only the refusals that have something to say about the side he looked at. */
export function refusalLine(refusal: SortieRefusal) {
  return refusal === 'breached' || refusal === 'threshold' || refusal === 'cub' ? CROSSBOW_LINES.refused[refusal] : null;
}

/**
 * Seconds from the start of a cocking recording to its latch click (measured on the processed takes), so
 * the scene can start it and have the click land as the bolt goes on the string.
 */
export const COCK_LATCH = { two: 1.38, one: 2.97 } as const;

/** Why Hugo cannot go out to shoot right now. */
export type SortieRefusal = 'bolts' | 'breached' | 'threshold' | 'away' | 'cub' | 'over';

type SimView = Pick<NightSim, 'outcome' | 'awayFromDesk' | 'moonAge' | 'barricades' | 'enemies'>;

/** The painted sill of a door, where an infected within reach can grab whoever stands on it. */
export const sillOf = (sector: SectorId) => ({ x: THRESHOLDS[sector].gx, y: THRESHOLDS[sector].gy });

/** Somebody who can grab is on the doorstep of that side, or at the door itself. A window is out of their reach. */
export function sillOccupied(sim: Pick<NightSim, 'enemies'>, sector: SectorId): boolean {
  if (OPENINGS[sector] !== 'door') return false;
  if (porchTraffic(sim.enemies, sillOf(sector)) === 'occupied') return true;
  const entry = ENTRIES[sector];
  return sim.enemies.some((e) => canGrab(e) && Math.hypot(e.x - entry.x - 0.5, e.y - entry.y - 0.5) <= DOOR_REACH + GRAB_REACH / 2);
}

/** Null when Hugo may go out on this side with what he holds; otherwise why not. */
export function sortieRefusal(sim: SimView, sector: SectorId, bolts: number, pageOpen = false): SortieRefusal | null {
  if (sim.outcome !== 'ongoing') return 'over';
  if (bolts <= 0) return 'bolts';
  if (sim.awayFromDesk || pageOpen) return 'away';
  // The little one and his parents are no target: nobody opens anything while he runs.
  if (sim.moonAge !== null) return 'cub';
  if (sim.barricades[sector].hp <= 0) return 'breached';
  if (sillOccupied(sim, sector)) return 'threshold';
  return null;
}

/** The living things on that side a bolt can be loosed at: only entries of the simulation, never a neighbour who already has his count. */
export function boltTargets(sim: Pick<NightSim, 'enemies'>, inSector: (x: number, y: number) => boolean): number[] {
  return sim.enemies.filter((e) => takesBolt(e) && inSector(e.x, e.y)).map((e) => e.id);
}

/**
 * A night lost and played again starts from its evening, as the moped's release does: what was shot
 * that night stays shot. The bolts left in `lost` are carried onto `evening`.
 */
export function keepBoltsShot(evening: GameState, lost: GameState): GameState {
  let state = evening;
  const left = boltsLeft(lost);
  for (let n = 0; n < QUIVER && boltsLeft(state) > left; n++) state = spendBolt(state);
  return state;
}
