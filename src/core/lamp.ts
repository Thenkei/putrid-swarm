import { epicFlag, GARDEN_NIGHT, markEpic } from './epics';
import { hasDaylight } from './stove';
import type { GameState } from './types';

/**
 * Day 3, the window of the study. The cook's print shows Hugo's ashtray, its burn and a bit of the frame, and not the
 * lamp beside it: from across the street he sees that corner of the sill and nothing else. So what he will see is
 * not the lamp but what it lights. The one right gesture moves nothing: the shade is turned down onto the ashtray
 * and tried against the print. It takes a quarter of an hour of daylight, like a gesture of the kitchen the day before.
 */
export const LAMP_HOURS = 0.25;

/**
 * What only looks like a signal, one on each side of the right gesture. Too much: the lamp stood in the middle of
 * the pane, which he would see, and so would the whole lane. Too little: waving the curtain, which works, but late;
 * that is the night's own rule without the lamp, learnt here for a quarter of an hour. Each costs its daylight,
 * changes nothing, can be tried once, and says why it was wrong.
 */
export type LampWrongTurn = 'window' | 'curtain';
export const LAMP_WRONG_TURNS = ['window', 'curtain'] as const satisfies readonly LampWrongTurn[];
const WRONG_HOURS: Readonly<Record<LampWrongTurn, number>> = { window: 0.25, curtain: 0.25 };
export const lampWrongTurnHours = (turn: LampWrongTurn): number => WRONG_HOURS[turn];

/** The cook's print of the ashtray is in Hugo's pocket: the window has a question to answer. */
export const hasWindowPrint = (state: GameState): boolean => epicFlag(state, 'photo') > 0;

/** The shade is down on the ashtray. A save that set the lamp when it was free keeps it set. */
export const lampSet = (state: GameState): boolean => epicFlag(state, 'lamp') > 0;

/** The sill before the print, with it, and once the lamp lights the ashtray. */
export type WindowStage = 'before' | 'print' | 'set';
export const windowStage = (state: GameState): WindowStage =>
  lampSet(state) ? 'set' : hasWindowPrint(state) ? 'print' : 'before';

const spend = (state: GameState, hours: number): GameState => ({ ...state, hoursLeft: Math.max(0, state.hoursLeft - hours) });

/** The gesture is open on the day of the gardens, print in hand, until it is made. */
export const canSetLamp = (state: GameState): boolean =>
  state.day === GARDEN_NIGHT && hasWindowPrint(state) && !lampSet(state);

/** The time check shared by the yard, the dusk reminder and the action. */
export const canTrySignal = (state: GameState): boolean => canSetLamp(state) && hasDaylight(state, LAMP_HOURS);

/** Nothing is set twice, without the print, or in daylight the day no longer has: the same state comes back. */
export function setLamp(state: GameState): GameState {
  return canTrySignal(state) ? spend(markEpic(state, 'lamp'), LAMP_HOURS) : state;
}

export const lampStrayed = (state: GameState, turn: LampWrongTurn): boolean => epicFlag(state, 'lampWrong.' + turn) > 0;

/** A wrong turn is open for as long as the right gesture, and once. */
export const canStrayLamp = (state: GameState, turn: LampWrongTurn): boolean => !lampStrayed(state, turn) && canSetLamp(state);

/** Trying it takes its daylight and leaves the sill as it was. */
export function strayLamp(state: GameState, turn: LampWrongTurn): GameState {
  return canStrayLamp(state, turn) && hasDaylight(state, WRONG_HOURS[turn]) ? spend(markEpic(state, 'lampWrong.' + turn), WRONG_HOURS[turn]) : state;
}

/** The daylight lost so far on what was not it. */
export const lampStrayHours = (state: GameState): number =>
  LAMP_WRONG_TURNS.reduce((hours, turn) => hours + (lampStrayed(state, turn) ? WRONG_HOURS[turn] : 0), 0);

/** Hugo has looked at the cold ashtray on the sill (the notebook's `coldAshtray`): the cook did not come by. */
export const coldAshtraySeen = (state: GameState): boolean => epicFlag(state, 'found.coldAshtray') > 0;

/**
 * The lead of day 3: the cold ashtray says the cook must be at his counter, so the grocery's pin remembers the
 * snack for the day, as it did on day 2 for the fry cone, until the print is taken. Without a look at the sill the
 * pin says nothing, and the print can be found all the same.
 */
export const ashtrayLead = (state: GameState): boolean =>
  state.day === GARDEN_NIGHT && coldAshtraySeen(state) && !hasWindowPrint(state);

/** Whether the plaque on the house still has something to ask: the ashtray to look at, or the print to answer. */
export const windowCalls = (state: GameState): boolean =>
  canTrySignal(state) || (windowStage(state) === 'before' && !coldAshtraySeen(state));

/** The night of the gardens, the print brought home and the lamp never set: the work left undone is said once. */
export const lampLeftUnset = (state: GameState): boolean => hasWindowPrint(state) && !lampSet(state);

/**
 * Night 7: the man across the street got home on night 3 guided by the lamp, and his three flashes are that
 * signal the other way round.
 */
export const lampAnswered = (state: GameState): boolean => lampSet(state) && epicFlag(state, 'neighbor') > 0;
