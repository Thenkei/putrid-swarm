import { epicFlag, markEpic } from './epics';
import type { GameState } from './types';

/** What is left in the butane bottle: the bursts the lance has on the doorstep. */
export const STOVE_BURSTS = 8;

/** The magazine page and the cook's drawing are in Hugo's pocket: the kitchen has a question to answer. */
export const hasStoveIdea = (state: GameState): boolean => epicFlag(state, 'menu') > 0;

/**
 * The page shows a tank, a hose and a lance, and the kitchen is taken apart for them one gesture at a time,
 * each of which changes the room. The stove is pulled off its wall to the door; the butane bottle is strapped
 * on top of it; the curtain rod comes off the window; a burner is unscrewed and wired to the end of the rod.
 * Then the whole thing is pushed out on the porch, and the kitchen has no stove left in it.
 */
export type RigStep = 'pull' | 'bottle' | 'rod' | 'burner';
export const RIG_STEPS = ['pull', 'bottle', 'rod', 'burner'] as const satisfies readonly RigStep[];
const STEP_FLAG: Readonly<Record<RigStep, string>> = { pull: 'stovePulled', bottle: 'stoveBottle', rod: 'stoveRod', burner: 'stoveLance' };
/** What a gesture needs first: a burner is no use without the tube it goes on. */
const NEEDS: Readonly<Record<RigStep, readonly RigStep[]>> = { pull: [], bottle: ['pull'], rod: ['bottle'], burner: ['bottle', 'rod'] };

export const stoveReserved = (state: GameState): boolean => epicFlag(state, 'stove') > 0;

/** Once pushed out, the stove stays on the front porch for the rest of the week: every picture of the yard has it. */
export const stoveOnPorch = stoveReserved;

export const rigDone = (state: GameState, step: RigStep): boolean => epicFlag(state, STEP_FLAG[step]) > 0;

/** A gesture is open once Hugo has the idea and what it needs, and until the stove has gone out. */
export const canRig = (state: GameState, step: RigStep): boolean =>
  hasStoveIdea(state) && !stoveReserved(state) && !rigDone(state, step) && NEEDS[step].every(need => rigDone(state, need));

/** Nothing is taken apart twice, nor out of order: the same state comes back. */
export function rig(state: GameState, step: RigStep): GameState {
  return canRig(state, step) ? markEpic(state, STEP_FLAG[step]) : state;
}

/** How far the kitchen has been taken apart, which is also the picture it shows. */
export type KitchenStage = 'untouched' | 'pulled' | 'bottle' | 'lance' | 'gone';
export function kitchenStage(state: GameState): KitchenStage {
  if (stoveReserved(state)) return 'gone';
  if (rigDone(state, 'burner')) return 'lance';
  if (rigDone(state, 'bottle')) return 'bottle';
  return rigDone(state, 'pull') ? 'pulled' : 'untouched';
}

/** The stove can go out on the porch once the lance is on it. A stove reserved by an older save stays reserved. */
export const canReserveStove = (state: GameState): boolean =>
  hasStoveIdea(state) && !stoveReserved(state) && rigDone(state, 'burner');

/** Reserving pushes the stove out on the porch for the night. `stoveByDoor` tells a tracked trip from an older save. */
export function reserveStove(state: GameState): GameState {
  return markEpic(markEpic(state, 'stove'), 'stoveByDoor');
}

/** Recorded when Hugo steps onto the doorstep with it on night 2, settled with that night at dawn. */
export function carryStoveOut(state: GameState): GameState {
  return markEpic(state, 'stoveCarried');
}

/** Recorded at the first burst, settled with that night at dawn: from then on he has burnt some of them. */
export function fireStove(state: GameState): GameState {
  return markEpic(state, 'stoveFired');
}

/**
 * Day 5 or later, in the notebook: he said on day 2 that burning them suited him, he did burn some, and
 * this morning the baker asked after his wife. The two sentences are only set side by side.
 */
export const stoveEcho = (state: GameState): boolean =>
  epicFlag(state, 'stoveFired') > 0 && epicFlag(state, 'bakerWife') > 0;

export type KitchenView = 'usual' | 'reserved' | 'waiting' | 'cold';

/** What the kitchen says at the refuge: on day 3, whether the stove on the porch was ever fired up or only waited there. */
export function kitchenView(state: GameState): KitchenView | undefined {
  const reserved = stoveReserved(state);
  if (state.day === 2) return reserved ? 'reserved' : 'usual';
  if (state.day !== 3 || !reserved) return undefined;
  // Saves from before the trip was recorded only know the reservation: they keep their cold kitchen.
  return epicFlag(state, 'stoveCarried') || !epicFlag(state, 'stoveByDoor') ? 'cold' : 'waiting';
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
