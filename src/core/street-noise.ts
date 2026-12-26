// What the street hears during one visit to a town location. Noise only lasts for that visit: it is
// keyed like the visit's search counter, so a new visit (or a new day) starts quiet and saves keep it.
//
// Two rules the callers rely on:
// - A sound cannot be unmade. Noise made inside a puzzle is added to the live state the moment it is
//   heard, so backing out of the panel (its back button or Escape) keeps it, exactly like finishing
//   or failing the attempt would; a later attempt is prepared from that state and carries it.
// - Hiding a stash (`concealSpot` in core/game.ts) is quiet work, not a search: it makes no noise,
//   costs no search, and stays possible after noise (or the Chief) has ended searching on the visit.

import type { GameState, LocationId } from './types';

/** Every this much noise costs the visit one search. */
export const NOISE_PER_LOST_SEARCH = 3;

/** Wind a clock in the alley once per visit. Keep the actual sound count for grades and saves. */
export const LURE_MINUTES = 10;

export const noiseLosses = (noise: number, diverted = false) =>
  Math.max(0, Math.floor(noise / NOISE_PER_LOST_SEARCH) - (diverted ? 1 : 0));

/** A failed attempt (a slip, a clatter, a curse) is always heard. */
export const FAILED_ATTEMPT_NOISE = 1;

/**
 * Where a records throw lands when it misses, by decoy position: the first decoy muffles it (flour
 * sacks), the second breaks glass (a shop window). Pairs with the thud and the shatter in the panel.
 */
export const RECORD_DECOY_NOISE = [0, 2] as const;

/** Striking the wire diverts the shopper, but the clatter carries outside. */
export const RECORD_RIM_NOISE = 1;

/** A rummage that spends all but this much of its noise budget is heard from the road. */
const RUMMAGE_HEARD_WITHIN = 1;
const RUMMAGE_HEARD_NOISE = 1;

/**
 * The street noise a rummage has made once `used` of its `budget` is spent. The budget is the level's
 * (`PUZZLE_CURVE[level].rummage.noise`), so the threshold moves with it.
 */
export const rummageNoise = (used: number, budget: number): number =>
  (budget - used <= RUMMAGE_HEARD_WITHIN ? RUMMAGE_HEARD_NOISE : 0);

export const noiseKey = (state: GameState, id: LocationId): string => `noise:${id}:${state.day}:${state.locations[id].visits}`;

export const lureKey = (state: GameState, id: LocationId) => 'lure:' + noiseKey(state, id);

/** Sound count when the clock rang. The next noise brings the street back. */
export function divertedAt(state: GameState): number {
  if (state.where === 'home' || state.where === 'road') return 0;
  return state.flags[lureKey(state, state.where)] ?? 0;
}

/** Noise made so far on the current visit; nothing is heard at home or on the road. */
export function streetNoise(state: GameState): number {
  if (state.where === 'home' || state.where === 'road') return 0;
  return state.flags[noiseKey(state, state.where)] ?? 0;
}

/** Adds noise to the current visit. Outside a location, or for no noise, the state is returned as is. */
export function makeNoise(state: GameState, amount: number): GameState {
  if (amount <= 0 || state.where === 'home' || state.where === 'road') return state;
  return { ...state, flags: { ...state.flags, [noiseKey(state, state.where)]: streetNoise(state) + amount } };
}

/** Searches the current visit at `id` has lost to noise. Any other location is on a later, quiet visit. */
export function searchesLostToNoise(state: GameState, id: LocationId): number {
  return state.where === id ? noiseLosses(streetNoise(state), !!divertedAt(state)) : 0;
}
