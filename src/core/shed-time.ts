import type { GameState } from './types';

// Keep the clock independent of the chapter reducer (which itself uses week and calendar).
export const SHED_TIME = {
  night: 4,
  maxHours: 4.5,
  stashHours: 0.5,
  digHours: 0.5,
} as const;

/** Leave every outcome possible, including digging after learning about the van.
 * The reserve is never debited. Only the time actually spent in the shed is paid. */
export const SHED_RESERVE = SHED_TIME.maxHours + SHED_TIME.stashHours + SHED_TIME.digHours;

export function shedInYard(state: Partial<Pick<GameState, 'day' | 'phase' | 'where' | 'shed'>>): boolean {
  return state.phase === 'day' && state.day === SHED_TIME.night + 1 && state.where === 'home' && state.shed === 'waiting';
}
