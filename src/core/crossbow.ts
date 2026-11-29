import { LOCATIONS } from './data/locations';
import type { GameState } from './types';

const CASE_INDEX = LOCATIONS.garage.spots.findIndex(spot => spot.key === 'crossbow');

/** What the canvas case at the garage held: three bolts, for the whole week. */
export const QUIVER = 3;

const SHOT = 'crossbow:shot';
const FOUND = 'crossbow:found';
const felled = (kind: string) => `crossbow:felled:${kind}`;
const planted = (kind: string) => `crossbow:hits:${kind}`;

/** The case at the garage has been opened: the bolts are Hugo's. Earlier saves opened it under the old rules and hold the same three. */
export function caseOpened(state: Pick<GameState, 'locations'>): boolean {
  return state.locations.garage.searched.includes(CASE_INDEX);
}

/** Bolts Hugo still holds: three once the case is opened, one less for each one shot. None before. */
export function boltsLeft(state: Pick<GameState, 'locations' | 'flags'>): number {
  return caseOpened(state) ? Math.max(0, QUIVER - (state.flags[SHOT] ?? 0)) : 0;
}

/** The crossbow is out of its kraft and in Hugo's hands. */
export function hasCrossbow(state: Pick<GameState, 'flags'>): boolean {
  return (state.flags[FOUND] ?? 0) > 0;
}

/** There is something to shoot with tonight. */
export function crossbowReady(state: Pick<GameState, 'locations' | 'flags'>): boolean {
  return hasCrossbow(state) && boltsLeft(state) > 0;
}

/** The crossbow comes out of its seal. */
export function takeCrossbow(state: GameState): GameState {
  return hasCrossbow(state) ? state : { ...state, flags: { ...state.flags, [FOUND]: 1 } };
}

/** One bolt less. None comes back. */
export function spendBolt(state: GameState): GameState {
  if (boltsLeft(state) === 0) return state;
  return { ...state, flags: { ...state.flags, [SHOT]: (state.flags[SHOT] ?? 0) + 1 } };
}

/** Which neighbour a bolt felled, and on which night: the Chef's report counts them. */
export function recordBoltKill(state: GameState, enemyKind: string, night: number): GameState {
  return { ...state, flags: { ...state.flags, [felled(enemyKind)]: night } };
}

/** The night a bolt felled this neighbour, or 0. */
export function boltFelled(state: Pick<GameState, 'flags'>, enemyKind: string): number {
  return state.flags[felled(enemyKind)] ?? 0;
}

/** How many bolts went into this neighbour on his night (each comes once), felled or not: the Chef's report counts them. */
export function recordBoltHits(state: GameState, enemyKind: string, hits: number): GameState {
  if (hits <= 0) return state;
  return { ...state, flags: { ...state.flags, [planted(enemyKind)]: hits } };
}

/** The bolts that went into this neighbour on his night, or 0. */
export function boltsIn(state: Pick<GameState, 'flags'>, enemyKind: string): number {
  return state.flags[planted(enemyKind)] ?? 0;
}
