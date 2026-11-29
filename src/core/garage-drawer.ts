import { BOSS_NIGHT } from './data/locations';
import { epicFlag, markEpic } from './epics';
import { mechanicAtBench } from './mechanic-hours';
import type { GameState } from './types';

/** `epic.garageDrawerDay`: the day Hugo last pulled the workbench drawer open. Absent in older saves: shut. */
const OPENED_ON = 'garageDrawerDay';

/** The day the drawer was last pulled open, 0 when it never was. */
export const garageDrawerDay = (state: GameState): number => epicFlag(state, OPENED_ON);

/** Nobody pulls Gérard's drawer under his nose: Hugo is in the workshop, and the bench is unattended. */
export function canOpenGarageDrawer(state: GameState): boolean {
  return state.where === 'garage' && state.phase === 'day' && !mechanicAtBench(state);
}

/**
 * Gérard keeps his drawer shut and shuts it again every morning he is at his bench. It stays open for the rest of
 * the day it was pulled, and for good once it was pulled on his last day or later: nobody came back to shut it.
 */
export function garageDrawerOpen(state: GameState): boolean {
  if (mechanicAtBench(state)) return false;
  const opened = garageDrawerDay(state);
  return opened > 0 && (opened === state.day || opened >= BOSS_NIGHT.mechanic);
}

/** Pulls the drawer open: no daylight spent, no noise, nothing on the bill. Unchanged when it cannot be, or already is. */
export function openGarageDrawer(state: GameState): GameState {
  if (!canOpenGarageDrawer(state) || garageDrawerOpen(state)) return state;
  return markEpic(state, OPENED_ON, state.day);
}
