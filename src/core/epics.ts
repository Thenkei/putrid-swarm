import { LANES } from './map';
import { THRESHOLDS } from '../house-layout';
import { RESOURCE_IDS, SECTOR_IDS, type GameState, type Inventory, type SectorId } from './types';

export const MOPED_RUN_SECONDS = 1.65;
/** From releasing the door to the moped reaching the outside lane. */
export const MOPED_EXIT_SECONDS = 0.8;
export const MOPED_BLAST_RADIUS = 4.25;
export const BLADE_REACH = .45;
export const BLADE_HALF_WIDTH = 1.75;
export const GARDEN_NIGHT = 3;
export const MOON_NIGHT = 6;
export const MOON_WAVE = 2;
export const FORMER_MOON_NIGHT = 5;

export function mopedImpact(sector: SectorId) {
  const cell = LANES[sector][2]!;
  return { x: cell.x + 0.5, y: cell.y + 0.5 };
}

/** The first tyre contact outside the threshold and the hedge where the ride ends. */
export function mopedPath(sector: SectorId) {
  const sill = THRESHOLDS[sector];
  const impact = mopedImpact(sector);
  const dx = impact.x - sill.gx, dy = impact.y - sill.gy;
  const clearance = 1.35 / Math.hypot(dx, dy);
  return [{ x: sill.gx + clearance * dx, y: sill.gy + clearance * dy }, impact] as const;
}

/** Unit vector along the cut. Used for the sight, the lead estimate and real contacts. */
export function mopedLane(sector: SectorId) {
  const [start, end] = mopedPath(sector);
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  return { start, end, length, ux: (end.x - start.x) / length, uy: (end.y - start.y) / length };
}

export function bladeContact(lane: ReturnType<typeof mopedLane>, x: number, y: number, from: number, to: number) {
  const dx = x - lane.start.x, dy = y - lane.start.y;
  const along = dx * lane.ux + dy * lane.uy;
  const side = lane.ux * dy - lane.uy * dx;
  if (along < from - BLADE_REACH || along > to + BLADE_REACH || Math.abs(side) > BLADE_HALF_WIDTH) return null;
  return side < 0 ? -1 : 1;
}

export function markEpic(state: GameState, key: string, value = 1): GameState {
  return { ...state, flags: { ...state.flags, ['epic.' + key]: value } };
}

export function epicFlag(state: GameState, key: string): number {
  const value = state.flags['epic.' + key];
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/** A wreck stays where the moped was aimed. Existing saves already record both flags. */
export function wreckSector(state: GameState): SectorId | undefined {
  return epicFlag(state, 'spent') ? SECTOR_IDS[epicFlag(state, 'lane') % SECTOR_IDS.length] : undefined;
}

export type PackTrail = 'woodland' | 'clothesline';

/** Earlier campaigns may already have made the choice on night five. */
export function moonResolvedNight(state: GameState): number {
  const recorded = epicFlag(state, 'moonResolvedNight');
  if (recorded) return recorded;
  return epicFlag(state, 'moonPact') || epicFlag(state, 'cub') || epicFlag(state, 'packExit') ? FORMER_MOON_NIGHT : 0;
}

/** Fresh tracks stay visible from the moonlit night's dawn until the next nightfall. */
export function packTrail(state: GameState): PackTrail | undefined {
  const resolved = moonResolvedNight(state);
  const night = resolved || MOON_NIGHT;
  if (!(state.day === night && state.phase === 'morning' || state.day === night + 1 && state.phase === 'day')) return;
  const pact = epicFlag(state, 'moonPact');
  // Saves from the old gate route only recorded who got away: they read as the two trails of today.
  if (pact === 1 || (!pact && epicFlag(state, 'cub'))) return 'woodland';
  if (pact === 2 || (!pact && epicFlag(state, 'packExit')) || (!resolved && state.lastNight?.night === MOON_NIGHT)) return 'clothesline';
}

/** Extra supplies that fit after a search. Round the combined load, never each find. */
export function mopedGain(before: Inventory, after: Inventory) {
  const from = mopedCargo(before).kept;
  const to = mopedCargo(after).kept;
  for (const id of RESOURCE_IDS) to[id] -= from[id];
  return to;
}

/** Preview the load that fits beside the moped without changing any goods on the road. */
export function mopedCargo(trunk: Inventory) {
  const kept = { ...trunk };
  const displaced = { ...trunk };
  for (const id of RESOURCE_IDS) {
    kept[id] = Math.floor(trunk[id] / 2);
    displaced[id] = trunk[id] - kept[id];
  }
  return { kept, displaced };
}

/** A moped occupies half the boot for the entire return trip, including late finds. */
export function unloadMoped(state: GameState, trunk: Inventory, parted: Inventory) {
  if (!epicFlag(state, 'loaded')) return { state, trunk, parted };
  const { kept, displaced } = mopedCargo(trunk);
  const left = { ...parted };
  for (const id of RESOURCE_IDS) left[id] += displaced[id];
  // The day is kept beside the flag: the mechanic only bills a moped that left before his last night.
  return { state: markEpic(markEpic(markEpic(state, 'loaded', 0), 'moped'), 'mopedDay', state.day), trunk: kept, parted: left };
}
