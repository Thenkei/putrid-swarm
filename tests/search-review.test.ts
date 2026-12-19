import { describe, expect, it } from 'vitest';
import { CONCEAL_HOURS, LOCATIONS, SEARCH_HOURS } from '../src/core/data/locations';
import { markEpic } from '../src/core/epics';
import { gradeFinish } from '../src/core/finish';
import { arriveHome, concealSpot, leaveLocation, loseDaylight, newCampaign, prepareSearch, searchSpot, searchTerms, travelTo } from '../src/core/game';
import { repairSupplies } from '../src/core/repair-supplies';
import { deserialize, serialize } from '../src/core/save';
import type { Puzzle } from '../src/core/scavenge';
import { searchReview } from '../src/core/search-review';
import { makeNoise, NOISE_PER_LOST_SEARCH } from '../src/core/street-noise';
import { LOCATION_IDS, type GameState, type LocationId, type Result } from '../src/core/types';
import { scavengeFr } from '../src/i18n/scavenge-fr';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}
const trip = (id: LocationId = 'hardware', day = 1, hoursLeft = 3) =>
  unwrap(travelTo({ ...newCampaign(1), hoursLeft, day }, id, 60)).state;
const miss = (state: GameState, i = 0) => unwrap(prepareSearch(state, i)).failure;

describe('after a missed search', () => {
  it('charges only actual time and compares the three ways home without touching the save', () => {
    const before = trip();
    const after = loseDaylight(miss(before, 1), 4);
    const saved = serialize(after);
    const result = searchReview(before, after, 1, 'circuit')!;
    expect(result.spent * 60).toBeCloseTo(34);
    expect(result).toMatchObject({ noise: 1, lost: 0, canLeave: true, now: { margin: -4 },
      retry: { cost: SEARCH_HOURS, margin: -34 }, cover: { cost: CONCEAL_HOURS, margin: -19 } });
    expect(result.retry!.home).toBeCloseTo(unwrap(prepareSearch(after, 1)).paid.hoursLeft - LOCATIONS.hardware.travelHours);
    expect(serialize(after)).toBe(saved);
    expect(searchReview(before, deserialize(saved)!, 1, 'circuit')).toEqual(result);
    expect(after.rng).toBe(before.rng);
  });

  it('makes a real stash at the last quarter hour, without an extra search or a second cover', () => {
    const before = trip('hardware', 1, 2.25);
    const after = miss(before);
    const sheet = searchReview(before, after, 0, 'scale')!;
    expect(sheet.retry).toBeNull();
    expect(sheet.cover!.home).toBe(0);
    const hidden = concealSpot(after, 0);
    expect(hidden.locations.hardware.covered).toEqual([0]);
    expect(hidden.flags).toEqual(after.flags);
    expect(hidden.outing).toEqual(before.outing);
    expect(searchReview(before, hidden, 0, 'scale')).toMatchObject({ covered: true, cover: null });
    expect(unwrap(leaveLocation(hidden)).state.hoursLeft).toBe(0);
  });

  it('separates a missed search from street noise, including the last lost search', () => {
    const base = trip();
    const before = makeNoise({ ...base, locations: { ...base.locations,
      hardware: { ...base.locations.hardware, searched: [1,2,3,4,5] } } }, NOISE_PER_LOST_SEARCH - 1);
    expect(searchReview(before, miss(before), 0, 'scale')).toMatchObject({
      lost: 1, noise: 1, stop: 'noise', retry: null, canLeave: true, cover: { cost: CONCEAL_HOURS },
    });
    const room = trip('grocery', 2, 6);
    expect(searchReview(room, makeNoise(miss(room, 5), 2), 5, 'records')).toMatchObject({
      noise: 3, lost: 1, reduced: null, stop: null,
    });
  });

  it('keeps the Chief’s escort and never offers a shortcut past a disputed lot or fatal error', () => {
    const police = trip('police', 3, 10);
    const once = miss(police, 1);
    const twice = miss(once, 1);
    expect(searchReview(once, twice, 1, 'scale')).toMatchObject({ stop: 'escorted', canLeave: false, retry: null });
    const first = unwrap(searchSpot(trip('hardware', 1, 12), 0)).state;
    const home = unwrap(arriveHome(unwrap(leaveLocation(first)).state)).state;
    const dispute = unwrap(travelTo(home, 'hardware')).state;
    expect(dispute.encounter?.kind).toBe('dispute');
    expect(searchReview(dispute, miss(dispute, 1), 1, 'circuit')?.canLeave).toBe(false);
    const garage = trip('garage');
    expect(searchReview(garage, miss(garage, 5), 5, 'timing')).toBeNull();
  });

  it('accounts for the moped, odd quantities, load changes, and rounds the whole boot once', () => {
    const shop = markEpic(trip(), 'loaded');
    for (const wood of [0,1,2,3]) {
      const before = { ...shop, outing: { ...shop.outing!, trunk: { ...shop.outing!.trunk, wood } } };
      const after = miss(before);
      const n = Math.floor((5 + wood) / 2) - Math.floor(wood / 2);
      const plan = searchReview(before, after, 0, 'scale')!;
      expect(plan.reduced?.kept.wood).toBe(n);
      const need = { missing: { wood: 8 }, hours: .25, home: 3 };
      expect(repairSupplies(after, need)).toMatchObject({ low: n, high: n });
    }
  });

  it('agrees with actual graded retries, including shells, for every accessible lot in the village', () => {
    let checked = 0;
    for (const id of LOCATION_IDS) {
      const before = trip(id, 4, 12);
      const book: Readonly<Record<string, Puzzle>> = scavengeFr.spots[id];
      LOCATIONS[id].spots.forEach((spot, index) => {
        if (spot.fatalMiss || !searchTerms(before, index).ok) return;
        const kind = book[spot.key]!.kind;
        const after = miss(before, index);
        const plan = searchReview(before, after, index, kind)!;
        expect(plan.retry).not.toBeNull();
        const grade = gradeFinish(kind, { slipped: true, heard: 0 });
        const yields = unwrap(prepareSearch(after, index)).graded(grade);
        const variable = [...Object.values(spot.loot), spot.shells].some(r => r && r[0] !== r[1]);
        if (variable) {
          expect(grade).toBe('rough');
          expect(plan.reduced?.kept).toMatchObject(yields.loot);
          expect(plan.reduced?.shells).toBe(yields.shells ?? 0);
        } else expect(plan.reduced).toBeNull();
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(38);
  });
});
