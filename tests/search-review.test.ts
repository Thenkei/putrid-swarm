import { describe, expect, it } from 'vitest';
import { CONCEAL_HOURS, LOCATIONS, SEARCH_HOURS } from '../src/core/data/locations';
import { markEpic } from '../src/core/epics';
import { gradeFinish } from '../src/core/finish';
import { arriveHome, concealSpot, leaveLocation, loseDaylight, newCampaign, prepareSearch, searchSpot, searchTerms, travelTo } from '../src/core/game';
import { repairSupplies } from '../src/core/repair-supplies';
import { deserialize, serialize } from '../src/core/save';
import type { Puzzle } from '../src/core/scavenge';
import { distractAfterMiss, searchReview } from '../src/core/search-review';
import { divertedAt, LURE_MINUTES, makeNoise, NOISE_PER_LOST_SEARCH, searchesLostToNoise, streetNoise } from '../src/core/street-noise';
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

  it('can buy back one lost search without undoing the slip, rolling loot or erasing noise', () => {
    const base = trip('hardware', 1, 10);
    const before = makeNoise(base, 2);
    const after = miss(before);
    const saved = serialize(after);
    const bill = searchReview(before, after, 0, 'scale')!;
    expect(bill.lure?.cost).toBe(LURE_MINUTES / 60);
    expect(serialize(after)).toBe(saved);
    const distracted = deserialize(serialize(distractAfterMiss(before, after, 0)!))!;
    const updated = searchReview(before, distracted, 0, 'scale')!;
    expect(updated).toMatchObject({ lure: null, lost: 0, noise: 1, street: 3, divertedAt: 3 });
    expect(updated.now.home).toBeCloseTo(bill.lure!.home);
    expect(updated.spent * 60).toBeCloseTo(40);
    expect(distracted.rng).toBe(before.rng);
    expect(distracted.locations).toEqual(after.locations);
    expect(unwrap(prepareSearch(distracted, 0)).slipped).toBe(true);
    expect(distractAfterMiss(before, distracted, 0)).toBeNull();
    const next = makeNoise(distracted, 2);
    const second = miss(next);
    expect(streetNoise(second)).toBe(6);
    expect(searchesLostToNoise(second, 'hardware')).toBe(1);
    expect(searchReview(next, second, 0, 'scale')).toMatchObject({ lure: null, lost: 1 });
    const home = unwrap(arriveHome(unwrap(leaveLocation(distracted)).state)).state;
    const later = unwrap(travelTo(home, 'hardware')).state;
    expect(divertedAt(later)).toBe(0);
    expect(streetNoise(later)).toBe(0);
  });

  it('only offers a useful search, including the last possible half hour and the return drive', () => {
    const room = trip();
    const before = makeNoise({ ...room, locations: { ...room.locations,
      hardware: { ...room.locations.hardware, searched: [1,2,3,4,5] } } }, 2);
    const after = { ...miss(before), hoursLeft: LOCATIONS.hardware.travelHours + SEARCH_HOURS + LURE_MINUTES / 60 };
    expect(searchReview(before, after, 0, 'scale')).toMatchObject({ retry: null, stop: 'noise' });
    const last = distractAfterMiss(before, after, 0)!;
    expect(searchReview(before, last, 0, 'scale')!.retry?.home).toBeCloseTo(0);
    expect(distractAfterMiss(before, loseDaylight(after, 1), 0)).toBeNull();
    const full = makeNoise(room, 2);
    expect(distractAfterMiss(full, miss(full), 0)).toBeNull();
    const police = makeNoise(trip('police', 3, 10), 2);
    const restored = distractAfterMiss(police, miss(police, 1), 1)!;
    expect(searchTerms(restored, 1).ok).toBe(true);
    expect(searchReview(restored, miss(restored, 1), 1, 'scale')?.stop).toBe('escorted');
    const once = makeNoise(miss(trip('police', 3, 10), 1), 1);
    expect(distractAfterMiss(once, miss(once, 1), 1)).toBeNull();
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
