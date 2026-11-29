import { epicFlag, markEpic } from './epics';
import type { GameState } from './types';

/** Reserving pulls the stove to the front door. `stoveByDoor` tells a tracked trip from an older save. */
export function reserveStove(state: GameState): GameState {
  return markEpic(markEpic(state, 'stove'), 'stoveByDoor');
}

/** Recorded when Hugo steps onto the doorstep with it on night 2, settled with that night at dawn. */
export function carryStoveOut(state: GameState): GameState {
  return markEpic(state, 'stoveCarried');
}

export type KitchenView = 'usual' | 'reserved' | 'waiting' | 'cold';

/** What the kitchen shows at the refuge: the stove is in the picture until it has really gone out. */
export function kitchenView(state: GameState): KitchenView | undefined {
  const reserved = epicFlag(state, 'stove') > 0;
  if (state.day === 2) return reserved ? 'reserved' : 'usual';
  if (state.day !== 3 || !reserved) return undefined;
  // Saves from before the trip was recorded only know the reservation: they keep their cold kitchen.
  return epicFlag(state, 'stoveCarried') || !epicFlag(state, 'stoveByDoor') ? 'cold' : 'waiting';
}
