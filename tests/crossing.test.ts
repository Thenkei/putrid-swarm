import { expect, it } from 'vitest';
import { chooseCrossing, crossingSearches, HERD_DAWN_HOURS, HERD_DUSK_HOURS, HERD_WAIT_HOURS, herdHour, shouldPlayCrossing } from '../src/core/crossing';
import { DAY_HOURS, LOCATIONS } from '../src/core/data/locations';
import { arriveHome, leaveLocation, newGame } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import type { Result } from '../src/core/types';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

it('only interrupts an eligible day-two or later outbound trip with daylight for either route', () => {
  const start = newGame(12);
  expect(shouldPlayCrossing(start, 'hardware')).toBe(false);
  const dayTwo = { ...start, day: 2 };
  expect(shouldPlayCrossing(dayTwo, 'police')).toBe(false);
  expect(shouldPlayCrossing(dayTwo, 'garage')).toBe(false);
  expect(shouldPlayCrossing({ ...dayTwo, hoursLeft: 1.75 }, 'grocery')).toBe(false);
  expect(shouldPlayCrossing({ ...dayTwo, hoursLeft: 2 }, 'grocery')).toBe(true);
  expect(crossingSearches({ ...dayTwo, hoursLeft: 1.75 }, 'grocery', 'wait')).toBeNull();
  const tight = { ...dayTwo, hoursLeft: 2 };
  expect(crossingSearches(tight, 'grocery', 'wait')).toBe(0);
  expect(crossingSearches(tight, 'grocery', 'garage')).toBe(2);
});

it('only crosses at the two ends of the day and waits for the next one otherwise', () => {
  const dayTwo = { ...newGame(12), day: 2 };
  expect(herdHour(DAY_HOURS)).toBe('dawn');
  expect(herdHour(DAY_HOURS - HERD_DAWN_HOURS)).toBe('dawn');
  expect(herdHour(DAY_HOURS - HERD_DAWN_HOURS - 0.25)).toBeNull();
  expect(herdHour(HERD_DUSK_HOURS + 0.25)).toBeNull();
  expect(herdHour(HERD_DUSK_HOURS)).toBe('dusk');
  expect(shouldPlayCrossing({ ...dayTwo, hoursLeft: DAY_HOURS - HERD_DAWN_HOURS }, 'grocery')).toBe(true);
  const midday = { ...dayTwo, hoursLeft: 8 };
  expect(shouldPlayCrossing(midday, 'grocery')).toBe(false);
  expect(chooseCrossing(midday, 'grocery', 'wait')).toBeNull();
  // A morning lost to something else leaves the herd for the evening, or for the next dawn.
  expect(shouldPlayCrossing({ ...midday, hoursLeft: HERD_DUSK_HOURS }, 'grocery')).toBe(true);
  expect(shouldPlayCrossing({ ...midday, day: 3, hoursLeft: DAY_HOURS }, 'grocery')).toBe(true);
});

it('commits the selected route once and keeps its result on reload', () => {
  const start = { ...newGame(12), day: 2 };
  const wait = chooseCrossing(start, 'grocery', 'wait')!;
  expect(wait.state.where).toBe('grocery');
  expect(wait.state.hoursLeft).toBe(start.hoursLeft - HERD_WAIT_HOURS - LOCATIONS.grocery.travelHours);
  expect(wait.state.outing?.quiet).toBe(false);
  const detour = chooseCrossing(start, 'grocery', 'garage')!;
  expect(detour.state.where).toBe('garage');
  expect(detour.state.hoursLeft).toBe(start.hoursLeft - LOCATIONS.garage.travelHours);
  expect(detour.state.locations.grocery.visits).toBe(0);
  const reloaded = deserialize(serialize(detour.state))!;
  expect(reloaded.outing?.quiet).toBe(false);
  const home = unwrap(arriveHome(unwrap(leaveLocation(reloaded)).state)).state;
  expect(shouldPlayCrossing(home, 'grocery')).toBe(false);
  expect(chooseCrossing(home, 'grocery', 'wait')).toBeNull();
});
