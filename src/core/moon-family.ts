import { epicFlag } from './epics';
import type { GameState, LocationId } from './types';

/** The family of the sixth night fetches its food at the grocery from the day it opens. */
export const FAMILY_FIRST_DAY = 2;
/** After the fourth day they are no longer met in the village. */
export const FAMILY_LAST_DAY = 4;
/** Their three bicycles have passed Hugo's fence by the dawn that follows that night. */
export const FAMILY_TYRES_NIGHT = 4;

/** Crossed once, coming out with food, on the first visit of those days. Saves without the flag have not met them. */
export function familyAtGrocery(state: GameState, location: LocationId): boolean {
  return location === 'grocery' && state.phase === 'day'
    && state.day >= FAMILY_FIRST_DAY && state.day <= FAMILY_LAST_DAY && !epicFlag(state, 'familySeen');
}

/** Tyre tracks are a morning's find, whether or not Hugo ever met the people who left them. */
export const familyTyres = (night: number): boolean => night === FAMILY_TYRES_NIGHT;
