// The pump shotgun's shells: twenty-eight when a run starts, a few more found by day, spent in the house at night.
// One blast puts one of them down in the corridor, and nobody who gets in is left unshot: with none left, whoever
// is in the house takes it (core/night.ts). Twenty were enough while those who got in during his breath cost the
// house alone. Since nobody waits on the doorstep of an open door any more, a door that gives way late costs ten to
// twenty in a night: the count was kept, so that a breach is paid for.
// `pnpm balance --shells --start n` weighs another count.

import { BOSS_NIGHT } from './data/locations';
import type { GameState, LocationId } from './types';

export const SHELLS = {
  /** What the shotgun has when the smoke clears. */
  start: 28,
  /** From here the desk marks the count and Hugo says so, once: a quarter of the start, about what a bad late night fires. */
  low: 7,
} as const;

/** The count a run stands at. A save written before shells existed has what a new run starts with. */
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

// ───────────── What the shells leave behind ─────────────
// Written as they are fired and taken, read by the trail that leads to them (core/shell-trail.ts).

const FIRED = 'shells:fired';
const BOX_VISIT = 'shells:boxVisit';
const LOCKER_DAY = 'shells:lockerDay';
const LOCKER_COUNT = 'shells:lockerCount';

/** The flags once a night has fired: the first night the gun spoke is kept, for the hulls it left in the corridor. */
export const withGunFired = (flags: GameState['flags'], night: number, fired: number): GameState['flags'] =>
  fired > 0 && !flags[FIRED] ? { ...flags, [FIRED]: night } : flags;

/** The first night the gun fired, 0 if it never has. A save from before this was kept only knows of last night. */
export const gunFirstFired = (state: Pick<GameState, 'flags' | 'lastNight'>): number =>
  state.flags[FIRED] ?? ((state.lastNight?.shellsFired ?? 0) > 0 ? state.lastNight!.night : 0);

/**
 * The flags once `shells` have left a place. The box from under the hardware shop's till is entered in its sales
 * book by Hugo himself, so the visit is kept. At the station they are counted only while the Chief keeps it: what is
 * taken once he is gone is nobody's to note. Gérard's own count goes on his slip (core/mechanic-invoice.ts).
 */
export function withShellsTaken(flags: GameState['flags'], place: LocationId, day: number, visits: number, shells: number): GameState['flags'] {
  if (shells <= 0) return flags;
  if (place === 'hardware') return { ...flags, [BOX_VISIT]: visits };
  if (place === 'police' && day <= BOSS_NIGHT.chief) return { ...flags, [LOCKER_DAY]: day, [LOCKER_COUNT]: shells };
  return flags;
}

/** The visit to the hardware shop on which the box was taken and entered in the book; undefined while it is not. */
export const boxTakenVisit = (state: Pick<GameState, 'flags'>): number | undefined => state.flags[BOX_VISIT];

/** What left the station's locker under the Chief's eye: how many, and the day. Null when nothing did. */
export function lockerShellsTaken(state: Pick<GameState, 'flags'>): { readonly day: number; readonly shells: number } | null {
  const day = state.flags[LOCKER_DAY] ?? 0;
  return day > 0 ? { day, shells: state.flags[LOCKER_COUNT] ?? 0 } : null;
}
