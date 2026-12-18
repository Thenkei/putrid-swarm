import { BOSS_NIGHT } from './data/locations';
import { epicFlag, markEpic } from './epics';
import { mechanicWhereabouts } from './mechanic-hours';
import type { Cost, GameState } from './types';

/** Only parts handed over with a garage bill belong on the mechanic's invoice. */
export function recordMechanicGift(flags: GameState['flags'], gift: Cost): GameState['flags'] {
  return {
    ...flags,
    bills: (flags.bills ?? 0) + 1,
    'bills:springs': (flags['bills:springs'] ?? 0) + (gift.springs ?? 0),
    'bills:scrap': (flags['bills:scrap'] ?? 0) + (gift.scrap ?? 0),
  };
}

/**
 * A lot taken while Gérard is at his bench goes on the same slip. Out with the tow truck or gone for good, nobody counts.
 * The shells of his locker he counts one by one, and names: they get a row of their own, beside the lot they came with.
 */
export function recordMechanicSearch(flags: GameState['flags'], day: number, hoursLeft: number, shells = 0): GameState['flags'] {
  if (mechanicWhereabouts(day, hoursLeft, flags) !== 'bench') return flags;
  return {
    ...flags,
    'bills:supplies': (flags['bills:supplies'] ?? 0) + 1,
    ...(shells > 0 && { 'bills:shells': (flags['bills:shells'] ?? 0) + shells }),
  };
}

/** The shells Gérard counted off his own locker. Kept apart from the slip's other rows, which earlier saves and tests read whole. */
export const mechanicShellsBilled = (state: Pick<GameState, 'flags'>): number => state.flags['bills:shells'] ?? 0;

/** Holds the day he told it. Earlier saves hold 1: told, on a day nobody kept. */
const MOPED_MISSED = 'mechanic:mopedMissed';
const MOPED_ASKED_ROUND = 'mechanic:mopedAskedRound';
const MOPED_ANSWERS = 'mechanic:mopedAnswers';

/** What Gérard has to answer when Hugo asks about the moped. One more takes a line in both languages. */
export const MOPED_ANSWER_COUNT = 2;

/** Back at his bench after the moped left, Gérard says it is gone, once. He does not know who took it. */
export function mechanicMissesMoped(state: GameState): boolean {
  return epicFlag(state, 'moped') > 0 && !state.flags[MOPED_MISSED];
}

export function recordMopedMissed(flags: GameState['flags'], day: number): GameState['flags'] {
  return { ...flags, [MOPED_MISSED]: Math.max(1, day) };
}

/** A later morning than the one he told it, he says where he has asked, once. Asked on the first visit of a day only. */
export function mechanicAskedRound(state: GameState): boolean {
  const told = state.flags[MOPED_MISSED] ?? 0;
  // The 1 of an earlier save is below any day he can be told on: the moped cannot leave before day 2.
  return epicFlag(state, 'moped') > 0 && told > 0 && state.day > told && !state.flags[MOPED_ASKED_ROUND];
}

export function recordMopedAskedRound(flags: GameState['flags']): GameState['flags'] {
  return { ...flags, [MOPED_ASKED_ROUND]: 1 };
}

/** The answers Hugo has not heard yet, in order: none before Gérard has told it, none after the last. */
export function mopedAnswersLeft(state: GameState): readonly number[] {
  if (!epicFlag(state, 'moped') || !state.flags[MOPED_MISSED]) return [];
  const heard = Math.max(0, state.flags[MOPED_ANSWERS] ?? 0);
  return Array.from({ length: Math.max(0, MOPED_ANSWER_COUNT - heard) }, (_, index) => heard + index);
}

/** One more answer heard. It is counted across visits and days, so that he never says the same one twice. */
export function recordMopedAnswer(state: GameState): GameState {
  if (mopedAnswersLeft(state).length === 0) return state;
  return { ...state, flags: { ...state.flags, [MOPED_ANSWERS]: (state.flags[MOPED_ANSWERS] ?? 0) + 1 } };
}

export function mechanicInvoice(state: GameState) {
  const springs = state.flags['bills:springs'] ?? 0;
  const scrap = state.flags['bills:scrap'] ?? 0;
  // Earlier saves counted bills but discarded their contents. Each known bill is one
  // spring or a pair of scrap pieces. An older bill must keep its missing description.
  const unitemized = Math.max(0, (state.flags.bills ?? 0) - springs - scrap / 2);
  // Lots searched in front of him. Earlier saves searched his garage without being counted.
  const supplies = state.flags['bills:supplies'] ?? 0;
  // The pink copy survives even if the battery later leaves the boot.
  return { springs, scrap, unitemized, supplies, ...(state.flags['road:battery'] && { battery: 1 }) };
}

/** Gérard never saw his moped leave. He bills it because he finds it at Hugo's on his night, if it left his garage by then. */
function mopedOwed(state: GameState, night: number): boolean {
  if (!epicFlag(state, 'moped')) return false;
  // Earlier saves kept the moped without the day it was taken.
  const taken = epicFlag(state, 'mopedDay');
  return taken === 0 || taken <= night;
}

/** Whether Gérard has anything to count against Hugo on his night: a part handed over, a lot taken, or the moped. */
export function mechanicOwed(state: GameState): boolean {
  const { springs, scrap, unitemized, supplies, battery = 0 } = mechanicInvoice(state);
  return springs + scrap + unitemized + supplies + battery > 0 || mopedOwed(state, BOSS_NIGHT.mechanic);
}

/** He has been asking round the village. At the start of his night he comes to Hugo's door, and that is where he finds it. */
export function mechanicKnocks(state: GameState): boolean {
  return mopedOwed(state, BOSS_NIGHT.mechanic);
}

/** How the moped stood when he came to the door: whole in the yard, or already a wreck by the hedge. */
export type MopedFound = 'whole' | 'wreck';
const FOUND_WHOLE = 1;
const FOUND_WRECK = 2;

/** Nightfall on his night fixes what he saw, so a ride later that same night does not rewrite his slip. */
export function recordMopedAtDoor(state: GameState): GameState {
  if (state.day !== BOSS_NIGHT.mechanic || !mechanicKnocks(state)) return state;
  return markEpic(state, 'mopedFound', epicFlag(state, 'spent') ? FOUND_WRECK : FOUND_WHOLE);
}

function mopedFound(state: GameState, night: number): MopedFound | null {
  if (!mopedOwed(state, night)) return null;
  const seen = epicFlag(state, 'mopedFound');
  // Saves from before his visit was recorded read the yard as it stands when the slip is drawn.
  const wreck = seen ? seen === FOUND_WRECK : epicFlag(state, 'spent') > 0;
  return wreck ? 'wreck' : 'whole';
}

export function pinnedInvoice(state: GameState) {
  const report = state.lastNight;
  const night = BOSS_NIGHT.mechanic;
  if (!report?.survived || report.night !== night || !report.mechanicStoppedAt) return null;
  const atDawn = state.phase === 'morning' && state.day === night;
  const nextDay = state.phase === 'day' && state.day === night + 1;
  if (!atDawn && !nextDay) return null;
  if (!mechanicOwed(state)) return null;
  const shells = mechanicShellsBilled(state);
  // The shells' row is on the slip only when he counted some: a slip without them reads as it always did.
  return { ...mechanicInvoice(state), ...(shells > 0 && { shells }), moped: mopedFound(state, night), sector: report.mechanicStoppedAt };
}
