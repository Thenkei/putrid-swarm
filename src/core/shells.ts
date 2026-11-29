// The pump shotgun's shells: twenty when a run starts, a few more found by day, spent in the house at night.
// One blast puts one of them down in the corridor. Nothing refills them by itself. With none left, whoever gets in
// takes the house (core/night.ts).

import type { GameState } from './types';

export const SHELLS = {
  /** What the shotgun has when the smoke clears. */
  start: 20,
  /** From here the desk marks the count and Hugo says so, once: a quarter of the start, under what a bad late night fires. */
  low: 5,
} as const;

/** The count a run stands at. A save written before shells existed has the twenty it started with. */
export const shellsOf = (state: Pick<GameState, 'shells'>): number => state.shells ?? SHELLS.start;

/** What the desk shows: plenty, few, the last one, none. */
export type ShellStage = 'plenty' | 'low' | 'last' | 'empty';

export function shellStage(shells: number): ShellStage {
  if (shells <= 0) return 'empty';
  if (shells === 1) return 'last';
  return shells <= SHELLS.low ? 'low' : 'plenty';
}

/** The run once `fired` shells are gone; never below none. */
export const afterFiring = <T extends Pick<GameState, 'shells'>>(state: T, fired: number): T =>
  fired > 0 ? { ...state, shells: Math.max(0, shellsOf(state) - fired) } : state;

/** The run with `found` more at the refuge. */
export const withShellsFound = <T extends Pick<GameState, 'shells'>>(state: T, found: number): T =>
  found > 0 ? { ...state, shells: shellsOf(state) + found } : state;

/** What Hugo says as he gets back to the desk: the last shell gone, few left (once a night), or the usual. */
export function deskReturnRemark(left: number, lowSaidTonight: boolean): 'last' | 'low' | 'victory' {
  if (left <= 0) return 'last';
  return left <= SHELLS.low && !lowSaidTonight ? 'low' : 'victory';
}
