import { markEpic } from './epics';
import { LOCATIONS } from './data/locations';
import { SIREN_SECTORS, sirenPackFor, type SirenSector } from './data/waves';
import { hasDaylight } from './stove';
import type { GameState } from './types';
import { spend } from './yard';

/**
 * The village siren fits in a box kept under the town hall's lectern. The notice under its lid says two things.
 * TEST: one cycle, the first Wednesday of the month at noon, on the clock's own cell: nobody is to stir. CALL: three
 * cycles, on a battery: everybody gathers at the foot of the siren. The infected keep their habits: the test is the
 * one noise of the village they do not go to, and the call the one they all go to. So Hugo does not run the test
 * again: he forces the selector onto the call and hangs the box on a post of his own yard, away from his door.
 *
 * That is why only the ones who walk turn (the animals never knew what a Wednesday was), why they come round to the
 * side it hangs on, and why it serves once: they gather on it, and by morning it lies in the grass.
 */
const SIREN_INDEX = LOCATIONS.townhall.spots.findIndex(spot => spot.key === 'siren');
/** The day the battery went in: the night of the call. Never cleared: one battery, one call. */
const SCHEDULED_NIGHT = 'siren:night';
/** The post it hangs on, as its rank in SIREN_SECTORS plus one. */
const APPROACH = 'siren:approach';
/** The selector has been forced off TEST. */
const ON_CALL = 'siren:call';
/** The first day it was hung: the night it may have spent on its post without a battery. */
const HUNG_DAY = 'siren:hung';
/** The Wednesday test was heard at noon. */
const NOON = 'siren:noon';
/** The Mayor has said, the day after, that she counted the three cycles. */
const HEARD = 'siren:heard';
/** Set by the night of the call when the Mayor is in the yard as it sounds (core/beats.ts SIREN_BEAT). */
export const SIREN_MAYOR_FLAG = 'siren:mayor';
export const SIREN_NIGHT_FLAG = SCHEDULED_NIGHT;

export const SIREN_COST = { battery: 1 } as const;

/** The town hall opens on day 4, a Wednesday (core/calendar.ts): the day of the test. */
export const SIREN_TEST_DAY = LOCATIONS.townhall.unlockDay;
/** The day runs from 07:00 to 19:00: noon is seven hours of daylight left, the hour the delivery slip turns up too. */
export const SIREN_TEST_HOURS_LEFT = 7;

/** The two gestures paid in daylight: the selector forced onto the call, the box hung on a post (or carried to the other). */
export type SirenStep = 'call' | 'hang';
export const SIREN_HOURS: Readonly<Record<SirenStep, number>> = { call: 0.25, hang: 0.5 };
export const SIREN_WORK_HOURS = SIREN_HOURS.call + SIREN_HOURS.hang;

/**
 * What only looks right, one beside each gesture, and why the notice says it is not. Running a test, to see: « Ne pas
 * se déranger », and they do not. Screwing it under his own gutter, where a town hall would: « au pied de la sirène »
 * would be his doormat. Each costs its daylight and nothing else (the test runs on the clock's cell), can be tried
 * once, and is offered for as long as the right gesture of the same point is not made.
 */
export type SirenWrongTurn = 'test' | 'gutter';
export const SIREN_WRONG_TURNS = ['test', 'gutter'] as const satisfies readonly SirenWrongTurn[];
const WRONG: Readonly<Record<SirenWrongTurn, { readonly hours: number; readonly instead: SirenStep }>> = {
  test: { hours: 0.25, instead: 'call' },
  gutter: { hours: 0.5, instead: 'hang' },
};
export const sirenWrongTurnHours = (turn: SirenWrongTurn): number => WRONG[turn].hours;

type Flags = Pick<GameState, 'flags'>;
const flag = (state: Flags, key: string): number => state.flags[key] ?? 0;
const withFlag = (state: GameState, key: string, value: number): GameState => ({ ...state, flags: { ...state.flags, [key]: value } });
const spendHours = (state: GameState, hours: number): GameState => ({ ...state, hoursLeft: Math.max(0, state.hoursLeft - hours) });

export function hasSiren(state: Pick<GameState, 'locations'>): boolean {
  return state.locations.townhall.searched.includes(SIREN_INDEX);
}

/** The night it called, once that night is over: from its dawn on it has called, and lies where they gathered. */
export function sirenCalled(state: Pick<GameState, 'day' | 'phase' | 'flags'>): boolean {
  const night = flag(state, SCHEDULED_NIGHT);
  return night > 0 && (state.day > night || (state.day === night && (state.phase === 'morning' || state.phase === 'held')));
}

/** Where the selector stands. */
export const sirenOnCall = (state: Flags): boolean => flag(state, ON_CALL) > 0;

/** The post it hangs on, if it was hung. */
export const sirenPole = (state: Flags): SirenSector | null => SIREN_SECTORS[flag(state, APPROACH) - 1] ?? null;

/** The box can be worked on at home, by day, until its battery is in: after that there is nothing left to set. */
export const canWorkSiren = (state: GameState): boolean =>
  state.phase === 'day' && state.where === 'home' && hasSiren(state) && !flag(state, SCHEDULED_NIGHT);

export const canSetSirenCall = (state: GameState): boolean => canWorkSiren(state) && !sirenOnCall(state);

/** Forced once, in daylight the day still has: otherwise the same state comes back. */
export function setSirenCall(state: GameState): GameState {
  return canSetSirenCall(state) && hasDaylight(state, SIREN_HOURS.call) ? spendHours(withFlag(state, ON_CALL, 1), SIREN_HOURS.call) : state;
}

/** It can go to either post, and from one to the other for as long as no battery is in it. */
export const canHangSiren = (state: GameState, sector: SirenSector): boolean =>
  canWorkSiren(state) && SIREN_SECTORS.includes(sector) && sirenPole(state) !== sector;

/** Hanging it, or carrying it to the other post, takes the same half hour. */
export function hangSiren(state: GameState, sector: SirenSector): GameState {
  if (!canHangSiren(state, sector) || !hasDaylight(state, SIREN_HOURS.hang)) return state;
  const hung = withFlag(state, APPROACH, SIREN_SECTORS.indexOf(sector) + 1);
  return spendHours(flag(state, HUNG_DAY) ? hung : withFlag(hung, HUNG_DAY, state.day), SIREN_HOURS.hang);
}

export const sirenStrayed = (state: Flags, turn: SirenWrongTurn): boolean => flag(state, 'siren:wrong.' + turn) > 0;

/** A wrong turn is open for as long as the gesture it stands in for, and once. */
export const canStraySiren = (state: GameState, turn: SirenWrongTurn): boolean =>
  !sirenStrayed(state, turn) && (WRONG[turn].instead === 'call' ? canSetSirenCall(state) : canWorkSiren(state) && sirenPole(state) === null);

/** Trying it takes its daylight and leaves the box as it was: no battery, no noise in the street, nobody moved. */
export function straySiren(state: GameState, turn: SirenWrongTurn): GameState {
  return canStraySiren(state, turn) && hasDaylight(state, WRONG[turn].hours)
    ? spendHours(withFlag(state, 'siren:wrong.' + turn, 1), WRONG[turn].hours) : state;
}

/** The daylight lost so far on what the lid said not to do. */
export const sirenStrayHours = (state: Flags): number =>
  SIREN_WRONG_TURNS.reduce((hours, turn) => hours + (sirenStrayed(state, turn) ? WRONG[turn].hours : 0), 0);

/** Set for the call and in its place: all that is missing is the battery. */
export const sirenReady = (state: Flags): boolean => sirenOnCall(state) && sirenPole(state) !== null;

/** There is no silent failure: a battery does not go into a box left on TEST, or left on the desk. */
export function canPlanSiren(state: GameState): boolean {
  return canWorkSiren(state) && sirenReady(state) && sirenPackFor(state.day) !== null;
}

export function sirenForNight(state: Pick<GameState, 'day' | 'flags'>): SirenSector | null {
  if (state.flags[SCHEDULED_NIGHT] !== state.day) return null;
  return sirenPole(state);
}

/** The battery goes in: the call is for tonight, from the post the box hangs on. Null when it cannot. */
export function scheduleSiren(state: GameState): GameState | null {
  if (!canPlanSiren(state)) return null;
  const stock = spend(state.inventory, SIREN_COST);
  if (!stock.ok) return null;
  return { ...state, inventory: stock.value, flags: { ...state.flags, [SCHEDULED_NIGHT]: state.day } };
}

/** The same, for a gesture of the box: the state comes back unchanged when it cannot be done. */
export const armSiren = (state: GameState): GameState => scheduleSiren(state) ?? state;

/** What the yard's list says under the box: on the desk as it came, being worked on, or set for tonight. */
export type SirenStage = 'desk' | 'works' | 'armed';
export function sirenStage(state: Pick<GameState, 'day' | 'flags'>): SirenStage {
  if (sirenForNight(state)) return 'armed';
  return sirenOnCall(state) || sirenPole(state) || sirenStrayHours(state) > 0 ? 'works' : 'desk';
}

/** The box is among the yard's things from the day it came home until the night it calls. */
export const sirenOnDesk = (state: GameState): boolean =>
  state.phase === 'day' && state.where === 'home' && hasSiren(state) && !sirenCalled(state);

/** Where it lies for the rest of the week, once it has called: at the foot of its post, trampled. */
export const sirenInGrass = (state: Pick<GameState, 'day' | 'phase' | 'flags'>): SirenSector | null =>
  sirenCalled(state) ? sirenPole(state) : null;

// ───────────────────────────── The Wednesday test ─────────────────────────────

/**
 * Day 4 at noon, wherever Hugo is: one cycle, once. It has no effect at all: no noise added to the street, nobody
 * moved. A day that ended before noon never hears it.
 */
export const sirenTestDue = (state: Pick<GameState, 'day' | 'phase' | 'hoursLeft' | 'flags'>): boolean =>
  state.phase === 'day' && state.day === SIREN_TEST_DAY && state.hoursLeft <= SIREN_TEST_HOURS_LEFT + 1e-9 && !flag(state, NOON);

export const sirenTestHeard = (state: Flags): boolean => flag(state, NOON) > 0;

/** Heard: the notebook takes it down on the page of the house (scenes/scene-evidence.ts `sirenNoon`). */
export function hearSirenTest(state: GameState): GameState {
  return sirenTestDue(state) ? markEpic(withFlag(state, NOON, 1), 'found.sirenNoon') : state;
}

/** The lead it leaves on the town hall's pin, from noon until the box is taken. */
export const sirenLead = (state: Pick<GameState, 'phase' | 'flags' | 'locations'>): boolean =>
  state.phase === 'day' && sirenTestHeard(state) && !hasSiren(state);

// ───────────────────────────── What the call leaves ─────────────────────────────

/**
 * At the dawn after a night: the box trampled at the foot of its post if it called, or, the first morning it spent
 * on a post with no battery in it, the work left undone. Nothing otherwise.
 */
export type SirenDawn = 'trampled' | 'idle';
export function sirenDawn(state: Pick<GameState, 'day' | 'phase' | 'flags'>): SirenDawn | null {
  if (state.phase !== 'morning') return null;
  if (flag(state, SCHEDULED_NIGHT) === state.day) return 'trampled';
  return flag(state, HUNG_DAY) === state.day && !flag(state, SCHEDULED_NIGHT) ? 'idle' : null;
}

/** The days the Mayor is still at the town hall after a call: she says nothing on her last day, whose note is long already. */
const MAYOR_REMARK_DAYS: readonly number[] = [5, 6];

/** The day after the call, at the town hall: she counted three cycles from there. Said once. */
export const mayorHeardCall = (state: Pick<GameState, 'day' | 'flags'>): boolean =>
  MAYOR_REMARK_DAYS.includes(state.day) && flag(state, SCHEDULED_NIGHT) === state.day - 1 && !flag(state, HEARD);

/** Recorded as she says it; the notebook takes it down under her name (scenes/scene-evidence.ts `sirenMayor`). */
export function recordMayorHeard(state: GameState): GameState {
  return mayorHeardCall(state) ? markEpic(withFlag(state, HEARD, 1), 'found.sirenMayor') : state;
}
