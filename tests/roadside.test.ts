import { expect, it } from 'vitest';
import { beatSteps, withBeatSeen } from '../src/core/beats';
import { chooseCrossing, shouldPlayCrossing } from '../src/core/crossing';
import { markEpic } from '../src/core/epics';
import { newGame, retryChapter, routeBudget, travelTo } from '../src/core/game';
import { mechanicInvoice, mechanicOwed } from '../src/core/mechanic-invoice';
import { atShutter, hearTip, honkTwice, passBy, roadStop, shutterMeeting, walkRound } from '../src/core/roadside';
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

it('Gérard remembers opening the shutter only after both honks, even when he also found his moped', () => {
  const heard = hearTip(leave(4, 8), 'camper');
  const arrival = garage(heard);
  const recalls = (s: GameState) => beatSteps(s, 'arrival:mechanic').flatMap(step => step.more?.map(line => line.text) ?? []);
  expect(recalls(heard)).toEqual([]);
  expect(recalls(walkRound(arrival))).toEqual([]);
  const taken = deserialize(serialize(walkRound(honkTwice(arrival))))!;
  expect(recalls(taken)).toEqual(['beat.arrival.mechanic.battery']);
  const both = markEpic(taken, 'moped');
  expect(recalls(both)).toEqual(['beat.arrival.mechanic.if', 'beat.arrival.mechanic.battery']);
  expect(recalls(withBeatSeen(both, 'arrival:mechanic'))).toEqual([]);
});

it('keeps the original deadline even after hearing a cheaper or more expensive suggestion', () => {
  const day = hearTip(leave(2, 8), 'mail');
  const before = serialize(day);
  // 11:00 departure for the shed, incl. a fifteen-minute tour, promised back by 12:15.
  const target = 405;
  expect(routeBudget(day, 'shed', target)).toEqual({ searches: 1, late: false, earliest: 7.25 });
  expect(routeBudget(day, 'grocery', target)).toEqual({ searches: 0, late: true, earliest: 6.5 });
  expect(routeBudget(day, 'garage', 360)).toEqual({ searches: 2, late: false, earliest: 7 });
  expect(serialize(day)).toBe(before);
});

it('takes the farm track to the same signal, saves the choice, and never gives the battery twice', () => {
  const start = hearTip(leave(4, 12), 'camper');
  const trip = chooseCrossing(start, 'hardware', 'garage', 600)!;
  const stopped = deserialize(serialize(trip.state))!;
  expect(atShutter(stopped)).toBe(true);
  expect(stopped.outing?.yardMinutes).toBe(600);
  expect(shutterMeeting(stopped)).toEqual(trip.meeting);
  expect(stopped.flags['road:crossing']).toBe(1);
  expect(stopped.hoursLeft).toBe(11.5);
  expect(stopped.locations.garage.visits).toBe(1);
  expect(stopped.rng).toEqual(garage(start).rng);
  const taken = deserialize(serialize(honkTwice(stopped)))!;
  expect(atShutter(taken)).toBe(true);
  expect(shutterMeeting(taken)).toEqual(trip.meeting);
  expect(atShutter(walkRound(taken))).toBe(false);
  expect(taken.outing?.trunk.battery).toBe(1);
  expect(taken.outing?.yardMinutes).toBe(600);
  expect(honkTwice(taken)).toBe(taken);
  expect(mechanicInvoice(taken)).toEqual({ ...mechanicInvoice(stopped), battery: 1 });
  expect(mechanicOwed({ ...taken, flags: { 'road:battery': 1 } })).toBe(true);
  expect(atShutter(garage({ ...start, flags: taken.flags }))).toBe(false);
});

it('respects walking round, a declined invitation and saves already inside the garage', () => {
  const start = leave(4, 8);
  const heard = hearTip(start, 'camper');
  const inShop = deserialize(serialize(walkRound(garage(heard))))!;
  expect(atShutter(inShop)).toBe(false);
  expect(honkTwice(inShop)).toBe(inShop);
  expect(inShop.outing?.trunk.battery).toBe(0);
  expect(roadStop({ ...start, flags: inShop.flags }, 'garage')).toBe('shutter');
  expect(atShutter(chooseCrossing(passBy(leave(4, 12), 'camper'), 'hardware', 'garage')!.state)).toBe(false);
  expect(atShutter(garage({ ...heard, day: 5 }))).toBe(false);
  const old = garage(start);
  expect(atShutter({ ...old, flags: heard.flags })).toBe(false);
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
