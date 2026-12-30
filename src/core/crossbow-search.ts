// The search for the crossbow: three bolts and half a seal number in the canvas case at the garage, the other half in the
// Chief's register, and four sealed parcels on a rack at the police station, one of which holds it.

import { boltsLeft, caseOpened, hasCrossbow, takeCrossbow } from './crossbow';
import { BOSS_NIGHT, LOCATIONS } from './data/locations';
import { LAST_NIGHT } from './data/waves';
import { CHIEF_SEARCH_LIMIT, neighborStatus, searchStop, visitKeyFor } from './game';
import { mechanicAtBench } from './mechanic-hours';
import { createRng } from './rng';
import type { GameState } from './types';

/** Breaking a seal under the Chief's eye takes as long as any search. */
export const SEAL_HOURS = 0.5;
/** The station opens on day 3; the Chief keeps it until his night. */
export const RACK_FIRST_DAY = LOCATIONS.police.unlockDay;
/** After this many wrong seals the Chief locks the rack in the cell, for as long as he is alive. */
export const WRONG_SEALS_TO_BACKROOM = 2;
/** What Gérard has to say about the case, in order. One more takes a line in both languages. */
export const CASE_ANSWER_COUNT = 2;

export type ParcelContent = 'crossbow' | 'rod' | 'cue' | 'umbrella';
export interface Parcel { readonly number: number; readonly content: ParcelContent }

const DECOYS: readonly Exclude<ParcelContent, 'crossbow'>[] = ['rod', 'cue', 'umbrella'];
// Mixed into the seed so that the seal is drawn apart from the moped's model and the relay's dials.
const SALT = 0x5ea1ed;

const BROKEN = 'crossbow:broken';
const WRONG = 'crossbow:wrong';
const TAKEN_DAY = 'crossbow:takenDay';
const TAKEN_VISIT = 'crossbow:takenVisit';
const MISSED = 'crossbow:missed';
const REGISTER_READ = 'crossbow:registerRead';
const CASE_ANSWERS = 'mechanic:caseAnswers';

/** A digit from 1 to 9, other than those given. */
function digit(rng: ReturnType<typeof createRng>, ...not: number[]): number {
  const left = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => !not.includes(d));
  return rng.pick(left);
}

/**
 * The four parcels, by number. Neither half of the seal identifies the right one alone: one decoy shares its last
 * digit (the receipt's half), one its first digit (the register's half), and the fourth shares neither.
 */
export function rackParcels(seed: number): readonly Parcel[] {
  const rng = createRng((seed ^ SALT) >>> 0);
  const tens = digit(rng), units = digit(rng);
  const sameUnits = digit(rng, tens) * 10 + units;
  const sameTens = tens * 10 + digit(rng, units);
  const neither = digit(rng, tens) * 10 + digit(rng, units);
  const decoys = [...DECOYS];
  for (let i = decoys.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [decoys[i], decoys[j]] = [decoys[j]!, decoys[i]!];
  }
  const parcels: Parcel[] = [
    { number: tens * 10 + units, content: 'crossbow' },
    { number: sameUnits, content: decoys[0]! },
    { number: sameTens, content: decoys[1]! },
    { number: neither, content: decoys[2]! },
  ];
  return parcels.sort((a, b) => a.number - b.number);
}

/** The number on the crossbow's seal. */
export const sealNumber = (seed: number): number => rackParcels(seed).find(p => p.content === 'crossbow')!.number;
/** What the pink receipt at the bottom of the case still shows: the last digit. */
export const receiptDigit = (seed: number): number => sealNumber(seed) % 10;
/** What the register shows of it, under an ink blot: the first digit. */
export const registerDigit = (seed: number): number => Math.floor(sealNumber(seed) / 10);

/** Whether the Chief is alive to keep his station today. */
const chiefKeeps = (day: number): boolean => neighborStatus('chief', day) === 'alive';

/** What breaking a seal costs today: half an hour while the Chief keeps the station, nothing once nobody is at the desk. */
export const sealHours = (state: Pick<GameState, 'day'>): number => (chiefKeeps(state.day) ? SEAL_HOURS : 0);

export const wrongSeals = (state: Pick<GameState, 'flags'>): number => state.flags[WRONG] ?? 0;
export const brokenSeals = (state: Pick<GameState, 'flags'>): number => state.flags[BROKEN] ?? 0;
export const parcelBroken = (state: Pick<GameState, 'flags'>, index: number): boolean => (brokenSeals(state) & (1 << index)) !== 0;
/** The place on the rack that stands empty: the crossbow's, once it is out of its seal. The decoys stay on it, opened or not. */
export function emptyPlace(state: Pick<GameState, 'flags' | 'seed'>): number | null {
  const place = rackParcels(state.seed).findIndex(parcel => parcel.content === 'crossbow');
  return parcelBroken(state, place) ? place : null;
}
/** How many of the four seals nobody has broken. */
export const sealsLeft = (state: Pick<GameState, 'flags'>): number => [0, 1, 2, 3].filter(index => !parcelBroken(state, index)).length;
/** The day the crossbow came out of its seal, 0 if it has not. */
export const crossbowTakenDay = (state: Pick<GameState, 'flags'>): number => state.flags[TAKEN_DAY] ?? 0;

/** Where the rack stands: on the floor, locked in the cell while the Chief lives, or in the open cell once he is gone. */
export type RackPlace = 'floor' | 'locked' | 'backroom';

export function rackPlace(state: Pick<GameState, 'flags' | 'day'>): RackPlace {
  if (wrongSeals(state) < WRONG_SEALS_TO_BACKROOM) return 'floor';
  return chiefKeeps(state.day) ? 'locked' : 'backroom';
}

/** The rack is at the station from its first day to the last morning. */
export function rackVisible(state: GameState): boolean {
  return state.phase === 'day' && state.where === 'police' && state.day >= RACK_FIRST_DAY && state.day <= LAST_NIGHT && rackPlace(state) !== 'locked';
}

export type SealRefusal = 'unavailable' | 'broken' | 'escorted' | 'no_time' | 'busy';

/** Why this seal cannot be broken now, or null when it can. */
export function sealRefusal(state: GameState, index: number): SealRefusal | null {
  if (!rackVisible(state) || index < 0 || index >= 4) return 'unavailable';
  if (parcelBroken(state, index)) return 'broken';
  const encounter = state.encounter;
  if (encounter?.kind === 'dispute' && (encounter.stage === 'game' || encounter.stage === 'price' || encounter.stage === 'fight')) return 'busy';
  if (chiefKeeps(state.day) && searchStop(state, LOCATIONS.police) === 'escorted') return 'escorted';
  if (state.hoursLeft + 1e-9 < sealHours(state) + LOCATIONS.police.travelHours) return 'no_time';
  return null;
}

/**
 * What breaking a seal did. `wrong` names what was in the parcel; under the Chief's eye it ends the visit, the first
 * time with his warning (`warned`), the second with the rack locked in the cell (`backroom`).
 */
export type SealOutcome =
  | { readonly result: 'crossbow'; readonly state: GameState; readonly parcel: Parcel }
  | { readonly result: 'wrong'; readonly state: GameState; readonly parcel: Parcel; readonly chief: 'warned' | 'backroom' | null }
  | { readonly result: 'refused'; readonly state: GameState; readonly reason: SealRefusal };

export function breakSeal(state: GameState, index: number): SealOutcome {
  const reason = sealRefusal(state, index);
  if (reason) return { result: 'refused', state, reason };
  const parcel = rackParcels(state.seed)[index]!;
  const watched = chiefKeeps(state.day);
  const visitKey = visitKeyFor(state, 'police');
  const searches = state.flags[visitKey] ?? 0;
  const flags = {
    ...state.flags,
    [BROKEN]: brokenSeals(state) | (1 << index),
    // Under his eye a seal is one of his two searches; a wrong one is the last of the visit.
    ...(watched ? { [visitKey]: parcel.content === 'crossbow' ? searches + 1 : Math.max(searches + 1, CHIEF_SEARCH_LIMIT) } : {}),
  };
  const paid: GameState = { ...state, hoursLeft: state.hoursLeft - sealHours(state), flags };
  if (parcel.content === 'crossbow') {
    const taken = takeCrossbow(paid);
    return {
      result: 'crossbow', parcel,
      state: { ...taken, flags: { ...taken.flags, [TAKEN_DAY]: state.day, [TAKEN_VISIT]: state.locations.police.visits } },
    };
  }
  if (!watched) return { result: 'wrong', parcel, state: paid, chief: null };
  const wrong = wrongSeals(state) + 1;
  return {
    result: 'wrong', parcel,
    state: { ...paid, flags: { ...paid.flags, [WRONG]: wrong } },
    chief: wrong >= WRONG_SEALS_TO_BACKROOM ? 'backroom' : 'warned',
  };
}

/** The register lies on the counter from the station's first day; nobody minds it being read. */
export function registerReadable(state: GameState): boolean {
  return state.phase === 'day' && state.where === 'police' && state.day >= RACK_FIRST_DAY && state.day <= LAST_NIGHT;
}

export const registerRead = (state: Pick<GameState, 'flags'>): boolean => (state.flags[REGISTER_READ] ?? 0) > 0;

export function readRegister(state: GameState): GameState {
  if (!registerReadable(state) || registerRead(state)) return state;
  return { ...state, flags: { ...state.flags, [REGISTER_READ]: state.day } };
}

/** At the first visit after the seal was broken, he finds it gone and says so, once. He was alive when it was taken. */
export function chiefMissesSeal(state: GameState): boolean {
  const taken = crossbowTakenDay(state);
  return hasCrossbow(state) && taken > 0 && taken <= BOSS_NIGHT.chief && !state.flags[MISSED] && chiefKeeps(state.day) &&
    state.where === 'police' && state.locations.police.visits > (state.flags[TAKEN_VISIT] ?? 0);
}

export function recordSealMissed(state: GameState): GameState {
  return chiefMissesSeal(state) ? { ...state, flags: { ...state.flags, [MISSED]: state.day } } : state;
}

/** On a later day than he noticed it, the missing seal has its line in the register. */
export function registerNotesMissingSeal(state: Pick<GameState, 'flags' | 'day'>): boolean {
  const missed = state.flags[MISSED] ?? 0;
  return missed > 0 && state.day > missed;
}

/** The answers Gérard still has about the case, in order: only once it is opened, only at his bench, never twice. */
export function caseAnswersLeft(state: GameState): readonly number[] {
  if (!caseOpened(state) || !mechanicAtBench(state)) return [];
  const heard = Math.max(0, state.flags[CASE_ANSWERS] ?? 0);
  return Array.from({ length: Math.max(0, CASE_ANSWER_COUNT - heard) }, (_, index) => heard + index);
}

export function recordCaseAnswer(state: GameState): GameState {
  if (caseAnswersLeft(state).length === 0) return state;
  return { ...state, flags: { ...state.flags, [CASE_ANSWERS]: (state.flags[CASE_ANSWERS] ?? 0) + 1 } };
}

/**
 * What the equipment chip says: the bolts alone, the crossbow and what is left of its bolts, the crossbow before the
 * case was ever opened (`crossbowOnly`: none yet, rather than none left), or nothing yet.
 */
export type CrossbowChip = { readonly kind: 'bolts' | 'crossbow' | 'crossbowOnly'; readonly bolts: number } | null;

export function crossbowChip(state: Pick<GameState, 'locations' | 'flags'>): CrossbowChip {
  if (hasCrossbow(state)) return { kind: caseOpened(state) ? 'crossbow' : 'crossbowOnly', bolts: boltsLeft(state) };
  return caseOpened(state) ? { kind: 'bolts', bolts: boltsLeft(state) } : null;
}
