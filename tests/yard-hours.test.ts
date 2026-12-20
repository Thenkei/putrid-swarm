import { expect, it } from 'vitest';
import { chooseCrossing } from '../src/core/crossing';
import { signInYard } from '../src/core/day-signs';
import { arriveHome, leaveLocation, newCampaign, travelTo } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, Result } from '../src/core/types';

function unwrap<T>(value: Result<T, unknown>) {
  if (!value.ok) throw Error(JSON.stringify(value.error));
  return value.value;
}

function returnTrip(shop: GameState) {
  const road = unwrap(leaveLocation({ ...shop, encounter: null, outing: { ...shop.outing!, major: true } })).state;
  expect(road.flags['yard.lastReturn']).toBe(shop.flags['yard.lastReturn']);
  return unwrap(arriveHome(deserialize(serialize(road))!)).state;
}

it('keeps the missed sign after unloading, taking a second trip and reloading', () => {
  const yard = { ...newCampaign(3), day: 4, hoursLeft: 7.25 };
  const visit = unwrap(travelTo(yard, 'garage')).state;
  expect(visit.flags['yard.departedMinutes']).toBe(705);
  const home = returnTrip({ ...visit, hoursLeft: 5.25 });
  expect(home.flags).toMatchObject({ 'yard.signAway': 4, 'yard.lastReturn': 4 });
  expect(home.flags['yard.departedMinutes']).toBeUndefined();
  const second = returnTrip(unwrap(travelTo(home, 'garage')).state);
  const saved = deserialize(serialize(second))!;
  expect(signInYard(saved)?.away).toBe(true);
  expect(signInYard({ ...saved, day: 5, hoursLeft: 1 })?.away).toBe(false);
});

it('only marks the sign when the trip actually spans the change of hour', () => {
  const yard = { ...newCampaign(3), day: 4, hoursLeft: 7.25 };
  const visit = unwrap(travelTo(yard, 'garage')).state;
  const early = returnTrip(visit);
  expect(early.flags['yard.signAway']).toBeUndefined();
  expect(signInYard({ ...early, hoursLeft: 4 })?.away).toBe(false);
  const just = returnTrip({ ...visit, hoursLeft: 5.5 });
  expect(signInYard(just)?.away).toBe(true);
  const late = returnTrip(unwrap(travelTo({ ...yard, hoursLeft: 5 }, 'garage')).state);
  expect(signInYard(late)?.away).toBe(false);
  const { 'yard.departedMinutes': _old, ...flags } = visit.flags;
  const legacy = returnTrip({ ...visit, flags, hoursLeft: 5.5 });
  expect(signInYard(legacy)?.away).toBe(false);
});

it('counts waiting for the herd as time spent away', () => {
  const yard = { ...newCampaign(11), day: 2 };
  const visit = chooseCrossing(yard, 'hardware', 'wait')!.state;
  expect(visit.flags['yard.departedMinutes']).toBe(420);
  const home = returnTrip(visit);
  expect(home.flags).toMatchObject({ 'yard.lastReturn': 2, 'monday.returned': 1 });
  expect(home.flags['yard.signAway']).toBeUndefined();
});
