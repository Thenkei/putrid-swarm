import { CONCEAL_HOURS, LOCATIONS, SEARCH_HOURS, type SearchSpot } from './data/locations';
import { epicFlag, mopedGain } from './epics';
import { NO_STOCK } from './encounters';
import { gradeFinish, hasSlipped } from './finish';
import { concealableSpots, returnMargin, searchStop, searchTerms, visitSearchesLeft } from './game';
import { GARAGE_WORKBENCH, hasViceLeftovers } from './garage-vice';
import { repairNeed } from './repair-supplies';
import type { Puzzle } from './scavenge';
import { divertedAt, LURE_MINUTES, lureKey, searchesLostToNoise, streetNoise } from './street-noise';
import { RESOURCE_IDS, type GameState } from './types';
import { gain } from './yard';

/** A second success on a graded lot always yields the bottom of its range.
 * Fixed lots and story objects have no quality penalty to announce. */
export function reducedHaul(state: GameState, spot: SearchSpot, kind: Puzzle['kind']) {
  if (!state.outing || gradeFinish(kind, { slipped: true, heard: 0 }) !== 'rough') return null;
  const variable = (range?: readonly [number, number]) => range && range[0] !== range[1];
  if (!variable(spot.shells) && !RESOURCE_IDS.some(id => variable(spot.loot[id]))) return null;
  const loot = { ...NO_STOCK };
  for (const id of RESOURCE_IDS) loot[id] = spot.loot[id]?.[0] ?? 0;
  const before = state.outing.trunk;
  const loaded = !!epicFlag(state, 'loaded');
  const kept = loaded ? mopedGain(before, gain(before, loot)) : loot;
  return { kept, shells: spot.shells?.[0] ?? 0, loaded };
}

/** Only offer the clock for a slot lost on this miss, and only if the
 * additional search and the drive back will actually fit before night. */
export function distractAfterMiss(before: GameState, state: GameState, index: number): GameState | null {
  const { where } = state;
  if (state.phase !== 'day' || where === 'home' || where === 'road' || state.outing?.to !== where ||
      before.where !== where || lureKey(before, where) !== lureKey(state, where) || state.paidSearch ||
      divertedAt(state) || !hasSlipped(state, where, index) || LOCATIONS[where].spots[index]?.fatalMiss ||
      searchesLostToNoise(state, where) <= searchesLostToNoise(before, where)) return null;
  const next = { ...state, hoursLeft: state.hoursLeft - LURE_MINUTES / 60,
    flags: { ...state.flags, [lureKey(state, where)]: streetNoise(state) } };
  if (!searchTerms(next, index).ok) return null;
  const location = LOCATIONS[where];
  const slots = visitSearchesLeft(next, location);
  const free = hasViceLeftovers(next, where, GARAGE_WORKBENCH) && searchTerms(next, GARAGE_WORKBENCH).ok;
  return next.hoursLeft + 1e-9 >= location.travelHours + (slots - Number(free)) * SEARCH_HOURS ? next : null;
}

/** A decision after a real miss, based on the saved state. Do not spend,
 * search, roll loot or settle an encounter in a preview. */
export function searchReview(before: GameState, state: GameState, index: number, kind: Puzzle['kind']) {
  const { where } = state;
  if (state.phase !== 'day' || where === 'home' || where === 'road' || state.outing?.to !== where ||
      !hasSlipped(state, where, index)) return null;
  const location = LOCATIONS[where];
  const spot = location.spots[index];
  if (!spot || spot.fatalMiss) return null;
  const terms = searchTerms(state, index);
  const stop = searchStop(state, location);
  const need = repairNeed(state);
  const option = (cost: number) => {
    const home = Math.max(0, need.home - cost);
    return { cost, home, margin: returnMargin(state, state.hoursLeft - cost), enoughTime: home + 1e-9 >= need.hours };
  };
  return {
    spent: before.hoursLeft - state.hoursLeft,
    noise: streetNoise(state) - streetNoise(before),
    street: streetNoise(state),
    divertedAt: divertedAt(state),
    lure: distractAfterMiss(before, state, index) ? option(LURE_MINUTES / 60) : null,
    lost: searchesLostToNoise(state, where) - searchesLostToNoise(before, where),
    stop,
    retry: terms.ok ? option(terms.value.searchHours) : null,
    reduced: terms.ok ? reducedHaul(state, spot, kind) : null,
    cover: concealableSpots(state).includes(index) ? option(CONCEAL_HOURS) : null,
    covered: state.locations[where].covered.includes(index),
    // A rival's claim must be shown on the room's Leave button. Likewise,
    // the Chief speaks before showing Hugo out, even after a failed search.
    canLeave: !state.encounter && stop !== 'escorted',
    now: option(0),
    target: state.outing.yardMinutes,
  };
}
export type SearchReview = NonNullable<ReturnType<typeof searchReview>>;
