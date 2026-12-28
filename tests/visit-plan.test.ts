import { describe, expect, it } from 'vitest';
import { chooseCrossing, crossingBudget } from '../src/core/crossing';
import { DAY_HOURS, HARDWARE_SPRING_BIN, LOCATIONS, SEARCH_HOURS } from '../src/core/data/locations';
import { mopedCargo, mopedGain } from '../src/core/epics';
import { GARAGE_WORKBENCH, VICE_ATTEMPT_DAY } from '../src/core/garage-vice';
import {
  arriveHome, clockLabel, concealSpot, daylightMinutes, leaveLocation, loseDaylight, newGame, planVisit,
  returnMargin, searchSpot, takeSpringReceipt, travelTo, visitBudget,
} from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, Result } from '../src/core/types';

function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

describe('planning the daylight left for the yard', () => {
  const base = newGame(11);
  const home = { ...base, hoursLeft: 3 };

  it('predicts the real return after the mower’s tour, including the last partial hour', () => {
    for (const hoursLeft of [1, 1.1, 1.25, 1.75, 2.95, 12]) {
      const state = { ...base, hoursLeft };
      const there = unwrap(travelTo(state, 'shed')).state;
      const { limit } = visitBudget(state, LOCATIONS.shed);
      for (let count = 0; count <= limit; count++) {
        const { paid, hoursAfterReturn } = visitBudget(state, LOCATIONS.shed, count);
        let at = there;
        for (let i = 0; i < count; i++) at = unwrap(searchSpot(at, i)).state;
        expect(paid).toBe(count);
        expect(unwrap(leaveLocation(at)).state.hoursLeft).toBeCloseTo(hoursAfterReturn, 6);
      }
    }
  });

  it('the target survives a reload, a cover and an extra paid search without forbidding them', () => {
    const planned = visitBudget(home, LOCATIONS.hardware, 1);
    expect(planned).toMatchObject({ paid: 1, limit: 3, hoursAfterReturn: 1 });
    const direct = unwrap(travelTo(home, 'hardware')).state;
    const saved = unwrap(travelTo(home, 'hardware', 60)).state;
    expect(saved.rng).toBe(direct.rng);
    expect(returnMargin(direct)).toBeNull();
    expect(returnMargin(saved)).toBe(30);
    const there = deserialize(serialize(saved))!;
    const early = unwrap(searchSpot(there, 0)).state;
    expect(returnMargin(early)).toBe(0);
    const covered = concealSpot(early, 1);
    expect(returnMargin(covered)).toBe(-15);
    const late = unwrap(searchSpot(covered, 2)).state;
    expect(returnMargin(late)).toBe(-45);
    expect(returnMargin(loseDaylight(late, 4))).toBe(-49);
    const road = unwrap(leaveLocation(late)).state;
    expect(road.hoursLeft).toBeCloseTo(.25);
    expect(returnMargin(road)).toBeNull();
    const back = unwrap(arriveHome(road)).state;
    expect(back.outing).toBeNull();
    expect(returnMargin(back)).toBeNull();
  });

  it('keeps the minute printed on the map even after a half-minute repair cost', () => {
    const state = { ...base, hoursLeft: 3.375 };
    const plan = visitBudget(state, LOCATIONS.hardware, 1);
    const target = daylightMinutes(plan.hoursAfterReturn);
    expect(clockLabel(target / 60)).toBe(clockLabel(plan.hoursAfterReturn));
    const there = unwrap(travelTo(state, 'hardware', target)).state;
    expect(returnMargin(there, there.hoursLeft - SEARCH_HOURS)).toBe(0);
  });

  it('keeps the original deadline on the herd detour, or loses the half-hour when waiting', () => {
    const today = { ...base, day: 2, hoursLeft: 3 };
    const target = 60;
    expect(crossingBudget(today, 'hardware', 'wait', target)).toEqual({ searches: 0, earliest: 1, late: false });
    expect(crossingBudget(today, 'hardware', 'wait', 90)?.late).toBe(true);
    expect(crossingBudget(today, 'hardware', 'garage', target)?.searches).toBe(2);
    const waited = chooseCrossing(today, 'hardware', 'wait', target)!.state;
    const detour = chooseCrossing(today, 'hardware', 'garage', target)!.state;
    expect(returnMargin(waited)).toBe(0);
    expect(returnMargin(detour)).toBe(60);
    expect(returnMargin(waited, waited.hoursLeft - SEARCH_HOURS)).toBe(-30);
  });

  it('counts only visible lots and respects both the police limit and daylight', () => {
    const station = LOCATIONS.police;
    expect(visitBudget({ ...base, day: 3 }, station, 99).paid).toBe(2);
    expect(visitBudget({ ...base, day: 7 }, station).paid).toBe(station.spots.length);
    expect(visitBudget(home, LOCATIONS.shed).spots.some(s => s.requiresDirectory)).toBe(false);
    expect(visitBudget(home, LOCATIONS.hardware, 0).spots).toEqual([]);
    expect(visitBudget(home, LOCATIONS.hardware, -2).paid).toBe(0);
    const plain = unwrap(travelTo(home, 'hardware')).state;
    for (const yardMinutes of [-1, 3.2, DAY_HOURS * 60 + 1]) {
      const restored = deserialize(serialize({ ...plain, outing: { ...plain.outing!, yardMinutes } }));
      expect(restored?.outing?.yardMinutes).toBeUndefined();
    }
  });

  it('anticipates the opened vice on the very first return without taking the battery or charging daylight', () => {
    const day = { ...base, day: 2, hoursLeft: 1, flags: { [VICE_ATTEMPT_DAY]: 1 } };
    expect(visitBudget(day, LOCATIONS.garage)).toMatchObject({ limit: 0, pickup: 'springs', spots: [] });
    expect(planVisit(day, LOCATIONS.garage)).toEqual({ searches: 1, hoursAfterReturn: 0 });
    const there = unwrap(travelTo(day, 'garage')).state;
    const found = unwrap(searchSpot(there, GARAGE_WORKBENCH));
    expect(found.loot.springs).toBeGreaterThan(0);
    expect(found.loot.battery).toBeUndefined();
    expect(found.state.hoursLeft).toBe(there.hoursLeft);
    expect(visitBudget({ ...day, day: 1 }, LOCATIONS.garage).pickup).toBeNull();
    const protectedVice = { ...day, locations: { ...day.locations, garage: { ...day.locations.garage, covered: [GARAGE_WORKBENCH] } } };
    expect(visitBudget(protectedVice, LOCATIONS.garage).pickup).toBeNull();
    expect(day.flags).toEqual({ [VICE_ATTEMPT_DAY]: 1 });
  });

  it('a receipt offers its wire even when no paid search fits, once only', () => {
    const day: GameState = { ...base, hoursLeft: 1.5, springReceipt: 'left', locations: { ...base.locations,
      hardware: { ...base.locations.hardware, searched: [HARDWARE_SPRING_BIN], looted: [HARDWARE_SPRING_BIN] },
    } };
    expect(visitBudget(day, LOCATIONS.hardware)).toMatchObject({ limit: 0, pickup: 'wire', spots: [] });
    expect(planVisit(day, LOCATIONS.hardware).searches).toBe(0);
    const there = unwrap(travelTo(day, 'hardware')).state;
    const taken = takeSpringReceipt(there);
    expect(taken.outing!.trunk.wire).toBe(there.outing!.trunk.wire + 1);
    expect(taken.hoursLeft).toBe(there.hoursLeft);
    expect(visitBudget({ ...day, springReceipt: taken.springReceipt }, LOCATIONS.hardware).pickup).toBeNull();
  });

  it('uses the combined trunk for moped gains, including the second half of an odd pair', () => {
    const before = { ...base.inventory, springs: 1, battery: 0 };
    const after = { ...before, springs: 4, battery: 1 };
    const gain = mopedGain(before, after);
    expect(gain).toMatchObject({ springs: 2, battery: 0, wire: 0 });
    expect(mopedCargo(after).kept.springs).toBe(mopedCargo(before).kept.springs + gain.springs);
    expect(after.springs).toBe(4);
  });
});
