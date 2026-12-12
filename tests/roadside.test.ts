import { expect, it } from 'vitest';
import { shouldPlayCrossing } from '../src/core/crossing';
import { newGame, retryChapter, travelTo } from '../src/core/game';
import { hearTip, honkTwice, roadStop } from '../src/core/roadside';
import { deserialize, serialize } from '../src/core/save';
import type { GameState } from '../src/core/types';

const leave = (day: number, hoursLeft: number) => ({ ...newGame(33), day, hoursLeft });
function garage(state: GameState) {
  const trip = travelTo(state, 'garage');
  if (!trip.ok) throw new Error(trip.error.code);
  return trip.value.state;
}

it('the tip leaves both time and the herd intact, and a driver can stay on course', () => {
  const start = leave(2, 12);
  expect(roadStop(start, 'shed')).toBe('mail');
  const heard = hearTip(start, 'mail');
  expect(heard.hoursLeft).toBe(start.hoursLeft);
  expect(heard.rng).toBe(start.rng);
  expect(shouldPlayCrossing(heard, 'grocery')).toBe(true);
  expect(roadStop(heard, 'shed')).toBeNull();
  expect(garage(heard).locations.grocery.visits).toBe(0);
  expect(roadStop(leave(2, 1), 'shed')).toBeNull();
});

it('a deferred promise can be collected once before two and rides home in the boot', () => {
  const start = leave(4, 5.75);
  expect(roadStop(start, 'hardware')).toBe('camper');
  const heard = hearTip(start, 'camper');
  expect(heard.people.camper?.met).toBe(1);
  expect(hearTip(heard, 'camper')).toBe(heard);
  expect(roadStop(heard, 'hardware')).toBeNull();
  expect(roadStop(heard, 'garage')).toBe('shutter');
  const arrival = garage(heard);
  const gift = honkTwice(arrival);
  expect(gift.hoursLeft).toBe(5.25);
  expect(gift.inventory).toEqual(arrival.inventory);
  expect(gift.outing!.trunk.battery).toBe(arrival.outing!.trunk.battery + 1);
  expect(honkTwice(gift)).toBe(gift);
  expect(roadStop({ ...heard, flags: gift.flags }, 'garage')).toBeNull();
});

it('arriving at two is safe until the signal, then the ending survives a reload', () => {
  const arrival = garage(hearTip(leave(4, 5.5), 'camper'));
  expect(arrival.phase).toBe('day');
  const lost = honkTwice(arrival);
  expect(lost).toMatchObject({ phase: 'lost', fate: 'horn', outing: null });
  const loaded = deserialize(serialize(lost))!;
  expect(loaded.fate).toBe('horn');
  expect(loaded.where).toBe('garage');
  expect(retryChapter(loaded).ok).toBe(false);
  expect(deserialize(serialize({ ...lost, day: 3 }))?.fate).toBeNull();
});
