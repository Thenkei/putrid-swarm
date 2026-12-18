import { describe, expect, it } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { CHIEF_SEARCH_LIMIT, loseDaylight, newCampaign, prepareSearch, searchAttemptKey, searchTerms, travelTo, visitKeyFor } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import { searchOrigin, type SearchMove } from '../src/core/search-progress';
import { makeNoise, streetNoise } from '../src/core/street-noise';
import type { GameState, LocationId } from '../src/core/types';

const resume = (state: GameState) => deserialize(serialize(state))!;
function visit(id: LocationId, day = 1): GameState {
  const trip = travelTo({ ...newCampaign(11), day }, id, 60);
  if (!trip.ok) throw Error(trip.error.code);
  return { ...trip.value.state, encounter: null };
}
function prepare(state: GameState, index: number) {
  const result = prepareSearch(state, index);
  if (!result.ok) throw Error(result.error.code);
  return result.value;
}
function pay(state: GameState, spot: number, move: SearchMove): GameState {
  return { ...prepare(state, spot).paid, paidSearch: { attempt: searchAttemptKey(state), spot, hoursBefore: state.hoursLeft, move } };
}

describe('resuming a paid search', () => {
  it('can finish the last allowed search at the police station, with no more time or allowance for another', () => {
    const room = visit('police', 3);
    const before = { ...room, flags: { ...room.flags, [visitKeyFor(room, 'police')]: CHIEF_SEARCH_LIMIT - 1 },
      hoursLeft: LOCATIONS.police.travelHours + .5 };
    const paid = pay(before, 1, { kind: 'scale', weight: 0 });
    const after = resume(resume(paid));
    expect(searchTerms(after, 1).ok).toBe(false);
    expect(after.paidSearch).toEqual(paid.paidSearch);
    expect(after.hoursLeft).toBe(LOCATIONS.police.travelHours);
    const { before: origin } = searchOrigin(after, after.paidSearch!)!;
    expect(searchAttemptKey(origin)).toBe(searchAttemptKey(before));
    const retry = prepare(origin, 1);
    expect(retry.paid).not.toHaveProperty('paidSearch');
    expect(retry.graded('clean')).toEqual(prepare(before, 1).graded('clean'));
    expect(retry.failure).toEqual(prepare(before, 1).failure);
  });

  it('accounts once for the third noise, even if it ended the visit', () => {
    const room = visit('garage', 2);
    const garage = { ...room.locations.garage, searched: [0,1,2,4,5,6] };
    const before = makeNoise({ ...room, locations: { ...room.locations, garage } }, 2);
    const paid = pay(before, 3, { kind: 'rummage', probed: [0,2,3,4,5], taken: [] });
    const saved = resume(makeNoise(paid, 1));
    expect(streetNoise(saved)).toBe(3);
    expect(searchTerms(saved, 3).ok).toBe(false);
    const { before: origin, heard } = searchOrigin(saved, saved.paidSearch!)!;
    expect(heard).toBe(1);
    expect(streetNoise(origin)).toBe(2);
    const result = prepare(origin, 3);
    expect(streetNoise(makeNoise(result.failure, heard))).toBe(4);
    expect(streetNoise(makeNoise(result.success.state, heard))).toBe(3);
    expect(result.success.loot).toEqual(prepare(before, 3).success.loot);
  });

  it('preserves fractional time at the return floor and the original deal across many turns', () => {
    const before = { ...visit('hardware'), hoursLeft: 1.26 };
    const move = { kind: 'circuit', turns: 80, rotations: Array(9).fill(0) } as const;
    const saved = resume(loseDaylight(pay(before, 1, move), 2));
    expect(saved.hoursLeft).toBe(.75);
    expect(saved.paidSearch?.move).toEqual(move);
    expect(searchOrigin(saved, saved.paidSearch!)?.before.hoursLeft).toBe(1.26);
  });

  it('rejects stale, impossible and malformed progress without a refund or collateral damage', () => {
    const before = visit('hardware');
    const paid = pay(before, 1, { kind: 'start' });
    const { paidSearch: saved, ...charged } = paid;
    for (const patch of [
      { attempt: searchAttemptKey(paid) }, { hoursBefore: paid.hoursLeft }, { spot: -1 }, { spot: 42 },
      { move: null }, { move: { kind: 'other' } }, { move: { kind: 'padlock', rings: 4 } },
      { move: { kind: 'scale', weight: 300 } }, { move: { kind: 'reveal', found: false } },
      { move: { kind: 'records', album: -1, landed: true } }, { move: { kind: 'vachette', gates: 5, untimed: true } },
      { move: { kind: 'rummage', probed: [0,0], taken: [] } }, { move: { kind: 'rummage', probed: [0,1,2,3,4,5], taken: [] } },
      { move: { kind: 'circuit', turns: 4, rotations: [0] } }, { move: { kind: 'circuit', turns: 2, rotations: Array(9).fill(1) } },
    ]) expect(resume({ ...paid, paidSearch: { ...saved, ...patch } } as GameState)).toEqual(resume(charged));
    expect(resume({ ...paid, where: 'home', outing: null })).not.toHaveProperty('paidSearch');
    expect(resume({ ...paid, locations: { ...paid.locations, hardware: { ...paid.locations.hardware, searched: [1] } } }))
      .not.toHaveProperty('paidSearch');
  });
});
