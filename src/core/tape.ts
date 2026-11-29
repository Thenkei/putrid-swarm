import { epicFlag } from './epics';
import type { GameState } from './types';

/** The sleeve lies beside the tape on night four only if Hugo pocketed it at the post office. */
export function sleeveKept(state: GameState): boolean {
  return epicFlag(state, 'vhs') > 0;
}

/** Looking at the sleeve on the parcel is enough to remember the face printed on it. */
export function sleeveSeen(state: GameState): boolean {
  return sleeveKept(state) || ((epicFlag(state, 'notes.vhs') | epicFlag(state, 'examined.vhs')) & 2) > 0;
}
