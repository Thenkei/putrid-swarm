import { epicFlag, markEpic } from './epics';
import type { GameState } from './types';

/** What is left in the butane bottle: the bursts the lance has on the doorstep. */
export const STOVE_BURSTS = 8;

/** The magazine page and the cook's drawing are in Hugo's pocket: the kitchen has a question to answer. */
export const hasStoveIdea = (state: GameState): boolean => epicFlag(state, 'menu') > 0;

/**
 * The page shows a tank, a hose and a lance. The tank is the bottle in the stove's flank and stays where
 * it is; the hose has to be freed and the oven's burner rail unscrewed before the stove can be pulled out.
 */
export type LancePart = 'hose' | 'rail';
const PART_FLAG: Readonly<Record<LancePart, string>> = { hose: 'stoveHose', rail: 'stoveRail' };

export const hasLancePart = (state: GameState, part: LancePart): boolean => epicFlag(state, PART_FLAG[part]) > 0;

/** Taking a part needs the idea first, and nothing is taken apart twice. */
export function takeLancePart(state: GameState, part: LancePart): GameState {
  return hasStoveIdea(state) && !hasLancePart(state, part) ? markEpic(state, PART_FLAG[part]) : state;
}

/** What the lance still lacks, in the order the page shows it. */
export function missingLanceParts(state: GameState): readonly LancePart[] {
  return (['hose', 'rail'] as const).filter(part => !hasLancePart(state, part));
}

export const stoveReserved = (state: GameState): boolean => epicFlag(state, 'stove') > 0;

/** The stove can be pulled to the door once both parts are off it. A stove reserved by an older save stays reserved. */
export const canReserveStove = (state: GameState): boolean =>
  hasStoveIdea(state) && !stoveReserved(state) && missingLanceParts(state).length === 0;

/** Reserving pulls the stove to the front door. `stoveByDoor` tells a tracked trip from an older save. */
export function reserveStove(state: GameState): GameState {
  return markEpic(markEpic(state, 'stove'), 'stoveByDoor');
}

/** Recorded when Hugo steps onto the doorstep with it on night 2, settled with that night at dawn. */
export function carryStoveOut(state: GameState): GameState {
  return markEpic(state, 'stoveCarried');
}

/** Recorded at the first burst, settled with that night at dawn: from then on he has burnt some of them. */
export function fireStove(state: GameState): GameState {
  return markEpic(state, 'stoveFired');
}

/**
 * Day 5 or later, in the notebook: he said on day 2 that burning them suited him, he did burn some, and
 * this morning the baker asked after his wife. The two sentences are only set side by side.
 */
export const stoveEcho = (state: GameState): boolean =>
  epicFlag(state, 'stoveFired') > 0 && epicFlag(state, 'bakerWife') > 0;

export type KitchenView = 'usual' | 'reserved' | 'waiting' | 'cold';

/** What the kitchen shows at the refuge: the stove is in the picture until it has really gone out. */
export function kitchenView(state: GameState): KitchenView | undefined {
  const reserved = stoveReserved(state);
  if (state.day === 2) return reserved ? 'reserved' : 'usual';
  if (state.day !== 3 || !reserved) return undefined;
  // Saves from before the trip was recorded only know the reservation: they keep their cold kitchen.
  return epicFlag(state, 'stoveCarried') || !epicFlag(state, 'stoveByDoor') ? 'cold' : 'waiting';
}
