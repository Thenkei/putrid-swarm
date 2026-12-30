import { daylightAfter, hasDaylight } from './calendar';
import { LOCATIONS } from './data/locations';
import { MIGRATION_NIGHT } from './data/waves';
import { epicFlag, markEpic } from './epics';
import type { GameState } from './types';

/** What is left in the butane bottle: the bursts the lance has on the doorstep. */
export const STOVE_BURSTS = 8;

export const snackOpen = (day: number): boolean => day >= LOCATIONS.grocery.unlockDay && day <= MIGRATION_NIGHT;

/** The magazine page and the cook's drawing are in Hugo's pocket: the kitchen has a question to answer. */
export const hasStoveIdea = (state: GameState): boolean => epicFlag(state, 'menu') > 0;

/**
 * The page shows a tank, a hose and a lance, and the kitchen is taken apart for them one gesture at a time,
 * each of which changes the room. The stove is pulled off its wall to the door; the butane bottle is strapped
 * on top of it; the curtain rod comes off the window; a burner is unscrewed and wired to the end of the rod;
 * the oven dial is set where the cook's drawing says it spits. Then the whole thing is pushed out on the porch,
 * and the kitchen has no stove left in it.
 */
export type RigStep = 'pull' | 'bottle' | 'rod' | 'burner' | 'dial';
export const RIG_STEPS = ['pull', 'bottle', 'rod', 'burner', 'dial'] as const satisfies readonly RigStep[];
const STEP_FLAG: Readonly<Record<RigStep, string>> = { pull: 'stovePulled', bottle: 'stoveBottle', rod: 'stoveRod', burner: 'stoveLance', dial: 'stoveSet' };
/** What a gesture needs first: a burner is no use without the tube it goes on, nor a setting without a lance to try it on. */
const NEEDS: Readonly<Record<RigStep, readonly RigStep[]>> = { pull: [], bottle: ['pull'], rod: ['bottle'], burner: ['bottle', 'rod'], dial: ['burner'] };
/**
 * The daylight each gesture takes: two hours in all, taken from the yard. Pushing the finished thing out is free.
 * A day that runs out leaves the work where it is, in front of the door, and the night finds it there.
 */
export const RIG_HOURS: Readonly<Record<RigStep, number>> = { pull: 0.5, bottle: 0.5, rod: 0.25, burner: 0.5, dial: 0.25 };
export const RIG_TOTAL_HOURS = RIG_STEPS.reduce((hours, step) => hours + RIG_HOURS[step], 0);

/**
 * What the kitchen holds that looks like one of the three things of the page and is not. Each stands in for one
 * gesture and is offered beside it; each says what is wrong with it to whoever reads before acting; each costs
 * its daylight and gives nothing. The town gas tap in the wall for a tank; the arm of the wall lamp, the swan
 * neck of the sink and a wooden spoon for a tube; the dial wide open, or on its first notch, for a setting.
 */
export type WrongTurn = 'mains' | 'lamp' | 'tap' | 'spoon' | 'full' | 'low';
export const WRONG_TURNS = ['mains', 'lamp', 'tap', 'spoon', 'full', 'low'] as const satisfies readonly WrongTurn[];
const WRONG: Readonly<Record<WrongTurn, { readonly hours: number; readonly instead: RigStep }>> = {
  mains: { hours: 0.5, instead: 'bottle' },
  lamp: { hours: 0.5, instead: 'rod' },
  tap: { hours: 0.75, instead: 'rod' },
  spoon: { hours: 0.25, instead: 'rod' },
  full: { hours: 0.25, instead: 'dial' },
  low: { hours: 0.25, instead: 'dial' },
};
export const wrongTurnHours = (turn: WrongTurn): number => WRONG[turn].hours;

export const stoveReserved = (state: GameState): boolean => epicFlag(state, 'stove') > 0;

/** Once pushed out, the stove stays on the front porch for the rest of the week: every picture of the yard has it. */
export const stoveOnPorch = stoveReserved;

export const rigDone = (state: GameState, step: RigStep): boolean => epicFlag(state, STEP_FLAG[step]) > 0;

export { hasDaylight };
const spend = (state: GameState, hours: number): GameState => ({ ...state, hoursLeft: daylightAfter(state, hours) });

/** A gesture is open once Hugo has the idea and what it needs, and until the stove has gone out. */
export const canRig = (state: GameState, step: RigStep): boolean =>
  hasStoveIdea(state) && !stoveReserved(state) && !rigDone(state, step) && NEEDS[step].every(need => rigDone(state, need));

/** Nothing is taken apart twice, out of order, or in daylight the day no longer has: the same state comes back. */
export function rig(state: GameState, step: RigStep): GameState {
  return canRig(state, step) && hasDaylight(state, RIG_HOURS[step]) ? spend(markEpic(state, STEP_FLAG[step]), RIG_HOURS[step]) : state;
}

export const strayed = (state: GameState, turn: WrongTurn): boolean => epicFlag(state, 'stoveWrong.' + turn) > 0;

/** A wrong turn is open for as long as the gesture it stands in for, and once. */
export const canStray = (state: GameState, turn: WrongTurn): boolean => !strayed(state, turn) && canRig(state, WRONG[turn].instead);

/** Trying it takes its daylight and leaves the kitchen as it was. */
export function stray(state: GameState, turn: WrongTurn): GameState {
  return canStray(state, turn) && hasDaylight(state, WRONG[turn].hours) ? spend(markEpic(state, 'stoveWrong.' + turn), WRONG[turn].hours) : state;
}

/** The daylight lost so far on what was not it. */
export const strayHours = (state: GameState): number =>
  WRONG_TURNS.reduce((hours, turn) => hours + (strayed(state, turn) ? WRONG[turn].hours : 0), 0);

/** How far the kitchen has been taken apart, which is also the picture it shows. */
export type KitchenStage = 'untouched' | 'pulled' | 'bottle' | 'rod' | 'lance' | 'gone';
export function kitchenStage(state: GameState): KitchenStage {
  if (stoveReserved(state)) return 'gone';
  if (rigDone(state, 'burner')) return 'lance';
  if (rigDone(state, 'rod')) return 'rod';
  if (rigDone(state, 'bottle')) return 'bottle';
  return rigDone(state, 'pull') ? 'pulled' : 'untouched';
}

/** The stove can go out on the porch once the lance is on it and the dial set. A stove reserved by an older save stays reserved. */
export const canReserveStove = (state: GameState): boolean =>
  hasStoveIdea(state) && !stoveReserved(state) && rigDone(state, 'dial');

/** Daylight still needed on the shortest route, excluding time already spent
 * on false leads. Moving to the porch is a separate, free decision. */
export function kitchenWork(state: GameState) {
  if (!hasStoveIdea(state) || kitchenView(state) !== 'usual') return null;
  const unfinished = RIG_STEPS.filter(step => !rigDone(state, step));
  const porch = canReserveStove(state);
  const left = porch ? 0 : unfinished.reduce((sum, step) => sum + RIG_HOURS[step], 0);
  const next = unfinished.find(step => canRig(state, step));
  if (!porch && !next) return null;
  const cost = !porch && next ? RIG_HOURS[next] : 0;
  return { left, porch, cost, done: RIG_STEPS.length - unfinished.length,
    canAdvance: hasDaylight(state, cost), canFinish: hasDaylight(state, left) };
}

/** Reserving pushes the stove out on the porch for the night. `stoveByDoor` tells a tracked trip from an older save. */
export function reserveStove(state: GameState): GameState {
  return markEpic(markEpic(state, 'stove'), 'stoveByDoor');
}

/** Recorded when Hugo steps onto the doorstep with it during a night, settled with that night at dawn. */
export function carryStoveOut(state: GameState): GameState {
  return epicFlag(state, 'stoveCarried') ? state : markEpic(state, 'stoveCarried', state.day);
}

// Old saves have only the boolean stoveFired, back when it could only happen on night two.
export const firstBurn = (s: GameState): number => epicFlag(s, 'burnNight') || (epicFlag(s, 'stoveFired') ? 2 : 0);
export const stoveReady = (s: GameState): boolean => stoveReserved(s)
  && (!firstBurn(s) || (!!epicFlag(s, 'spare') && !epicFlag(s, 'spareSpent')));

export const camperWarning = (s: GameState): boolean => s.phase === 'day' && s.where === 'home'
  && !!firstBurn(s) && s.day === firstBurn(s) + 1 && s.day <= MIGRATION_NIGHT && !epicFlag(s, 'grillTalk');

export type Trade = 'wire' | 'work';
export const tradeHours = (trade: Trade): number => trade === 'wire' ? .5 : 1.5;
export const spareOffered = (s: GameState): boolean => firstBurn(s) > 0 && firstBurn(s) < s.day
  && s.day <= MIGRATION_NIGHT && !epicFlag(s, 'spare');

export function tradeSpare(s: GameState, trade: Trade): GameState {
  const trip = s.outing;
  if (!spareOffered(s) || s.phase !== 'day' || s.where !== 'grocery' || trip?.to !== 'grocery'
    || s.encounter || !hasDaylight(s, tradeHours(trade) + LOCATIONS.grocery.travelHours)
    || (trade === 'wire' && !trip.trunk.wire)) return s;
  const trunk = trade === 'wire' ? { ...trip.trunk, wire: trip.trunk.wire - 1 } : trip.trunk;
  const parted = trade === 'wire' ? { ...trip.parted, wire: trip.parted.wire + 1 } : trip.parted;
  return markEpic({ ...s, hoursLeft: s.hoursLeft - tradeHours(trade),
    flags: { ...s.flags, ['rival:dealer:' + s.day]: 1 },
    outing: { ...trip, trunk, parted, quiet: false } }, 'spare', s.day);
}

/** Opening the gas commits the whole bottle, even if Hugo retreats early. */
export function fireStove(state: GameState): GameState {
  if (!stoveReady(state)) return state;
  return firstBurn(state)
    ? markEpic(state, 'spareSpent', state.day)
    : markEpic(markEpic(state, 'stoveFired'), 'burnNight', state.day);
}

/**
 * Day 5 or later, in the notebook: he said that burning them suited him, he did burn some, and
 * the baker asked after his wife. The two sentences are only set side by side.
 */
export const stoveEcho = (state: GameState): boolean =>
  epicFlag(state, 'stoveFired') > 0 && epicFlag(state, 'bakerWife') > 0;

export type KitchenView = 'usual' | 'reserved' | 'waiting' | 'cold';

/** The project can span several days. A replacement brings the porch back into play. */
export function kitchenView(state: GameState): KitchenView | undefined {
  const reserved = stoveReserved(state);
  if (state.day === 2) return reserved ? 'reserved' : 'usual';
  if (state.day < 2) return undefined;
  if (!reserved) return state.day <= MIGRATION_NIGHT || hasStoveIdea(state) ? 'usual' : undefined;
  if (epicFlag(state, 'spare') && !epicFlag(state, 'spareSpent')) return 'waiting';
  return firstBurn(state) || epicFlag(state, 'stoveCarried') || !epicFlag(state, 'stoveByDoor') ? 'cold' : 'waiting';
}

/**
 * Back at the lock, his hand from one side of the keyhole to the other (-1 to 1), `seconds` after the key came up.
 * It is a tremor, not a pendulum: a slow sway with a faster one riding on it, so no two passes in front of the hole
 * last the same. Calm motion keeps the plain sway.
 */
export const keySway = (seconds: number, calm: boolean): number =>
  calm ? Math.sin(seconds * 1.7 - Math.PI / 2) : 0.74 * Math.sin(seconds * 3 - Math.PI / 2) + 0.26 * Math.sin(seconds * 6.9 + 1.2);
/** How close to the hole counts as in front of it, on the same scale. */
export const keyTolerance = (calm: boolean): number => (calm ? 0.46 : 0.34);
/** Seconds the key takes to come up out of his pocket before the first pass. */
export const keyFumble = (calm: boolean): number => (calm ? 0.28 : 0.71);
/** Seconds he has to get the key in once one of them is on the porch. */
export const keyDeadline = (calm: boolean): number => (calm ? 8 : 4.6);
