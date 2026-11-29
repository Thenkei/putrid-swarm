import { expect, it } from 'vitest';
import { newGame, prepareSearch, retryChapter, searchSpot, settleShed, startNextDay, startNight, travelTo } from '../src/core/game';
import { markEpic, unloadMoped } from '../src/core/epics';
import { mechanicInvoice, mechanicKnocks, mechanicOwed, pinnedInvoice, recordMechanicGift, recordMechanicSearch, recordMopedAtDoor } from '../src/core/mechanic-invoice';
import { NightSim } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import type { GameState, SectorId } from '../src/core/types';
import { discoveredEvidence } from '../src/scenes/scene-evidence';

function dawn(sector: SectorId = 'verger'): GameState {
  const state = newGame(4);
  const report = new NightSim(4, state.yard, state.seed).report();
  const flags = recordMechanicGift(recordMechanicGift({}, { scrap: 2 }), { springs: 1 });
  return { ...state, flags, phase: 'morning', day: 4, shed: 'waiting',
    lastNight: { ...report, survived: true, mechanicStoppedAt: sector } };
}

it('keeps the invoice on the stopped door through a shed death, replay and day-five save', () => {
  const state = dawn();
  const bill = { sector: 'verger', springs: 1, scrap: 2, unitemized: 0, supplies: 0, moped: null };
  expect(pinnedInvoice(state)).toEqual(bill);
  expect(startNextDay(state)).toBe(state);
  const death = settleShed(state, { ending: 'bitten', learned: [], hours: 1 });
  if (!death.ok) throw new Error('shed did not open');
  expect(pinnedInvoice(death.value)).toBeNull();
  const again = retryChapter(death.value);
  if (!again.ok) throw new Error('shed could not be replayed');
  expect(pinnedInvoice(again.value.state)).toEqual(bill);
  const day = settleShed(again.value.state, { ending: 'freed', learned: [], hours: 1 });
  if (!day.ok) throw new Error('shed did not close');
  const saved = deserialize(serialize(day.value))!;
  expect(saved.day).toBe(5);
  expect(pinnedInvoice(saved)).toEqual(bill);
  expect(saved.inventory).toEqual(state.inventory);
  expect(pinnedInvoice({ ...saved, day: 6 })).toBeNull();
});

it('requires a survived fourth night, a stopped strike and a garage bill', () => {
  const state = dawn('arriere');
  const { mechanicStoppedAt: _sector, ...withoutStop } = state.lastNight!;
  expect(pinnedInvoice({ ...state, lastNight: null })).toBeNull();
  expect(pinnedInvoice({ ...state, flags: {} })).toBeNull();
  expect(pinnedInvoice({ ...state, lastNight: { ...withoutStop, bossDefeated: 'mechanic' } })).toBeNull();
  expect(pinnedInvoice({ ...state, lastNight: { ...state.lastNight!, survived: false } })).toBeNull();
  expect(pinnedInvoice({ ...state, lastNight: { ...state.lastNight!, night: 3 } })).toBeNull();
  expect(pinnedInvoice({ ...state, phase: 'night' })).toBeNull();
});

it('retains unreadable old slips without turning them into parts', () => {
  const state = dawn('grange');
  const flags = recordMechanicGift({ bills: 2 }, { springs: 1 });
  expect(pinnedInvoice({ ...state, flags })).toEqual({ sector: 'grange', springs: 1, scrap: 0, unitemized: 2, supplies: 0, moped: null });
});

it('bills the moped only when it left the garage in time for him to find it at the door', () => {
  const state = dawn();
  const trunk = { ...state.inventory };
  const home = (day: number) => unloadMoped(markEpic({ ...state, day }, 'loaded'), trunk, trunk).state;
  expect(pinnedInvoice({ ...home(3), day: 4 })?.moped).toBe('whole');
  expect(pinnedInvoice({ ...home(4), day: 4 })?.moped).toBe('whole');
  expect(pinnedInvoice({ ...home(5), phase: 'day', day: 5 })?.moped).toBeNull();
  // Earlier saves kept the moped without its day.
  expect(pinnedInvoice(markEpic(state, 'moped'))?.moped).toBe('whole');
  expect(pinnedInvoice(markEpic({ ...state, flags: {} }, 'moped'))).toEqual(
    { sector: 'verger', springs: 0, scrap: 0, unitemized: 0, supplies: 0, moped: 'whole' });
});

it('writes the moped row from what he saw at the door at nightfall: whole in the yard, or in pieces', () => {
  const state = dawn();
  const trunk = { ...state.inventory };
  const evening = { ...unloadMoped(markEpic({ ...state, day: 3 }, 'loaded'), trunk, trunk).state, phase: 'day' as const, day: 4, where: 'home' as const };
  const row = (night: GameState) => pinnedInvoice({ ...night, phase: 'morning' })?.moped;
  const nightfall = (day: GameState) => {
    const night = startNight(day);
    if (!night.ok) throw new Error('night did not start');
    return night.value;
  };
  // Still whole when he knocks. Sent down the lane later that night, it stays the moped he saw.
  const seenWhole = nightfall(evening);
  expect(row(seenWhole)).toBe('whole');
  expect(row(markEpic(seenWhole, 'spent'))).toBe('whole');
  expect(row(deserialize(serialize(markEpic(seenWhole, 'spent')))!)).toBe('whole');
  // Used up on an earlier night: what he finds at the door is the wreck.
  expect(row(nightfall(markEpic(evening, 'spent')))).toBe('wreck');
  // A night reloaded after the ride starts over with the wreck already by the hedge.
  expect(row(nightfall({ ...markEpic(seenWhole, 'spent'), phase: 'day' }))).toBe('wreck');
  // Saves from before his visit was recorded read the yard as it stands.
  expect(row(markEpic(evening, 'spent'))).toBe('wreck');
  expect(row(evening)).toBe('whole');
  // Nothing is recorded on another night, or for a moped he has no reason to come about.
  expect(recordMopedAtDoor({ ...evening, day: 3 })).toEqual({ ...evening, day: 3 });
  const never = { ...state, phase: 'day' as const, where: 'home' as const, flags: {} };
  expect(recordMopedAtDoor(never)).toBe(never);
});

it('knows when Gérard has nothing to count: no part handed over and no moped taken by his night', () => {
  const state = dawn();
  expect(mechanicOwed(state)).toBe(true);
  const never = { ...state, flags: {} };
  expect(mechanicOwed(never)).toBe(false);
  expect(pinnedInvoice(never)).toBeNull();
  // Old slips whose contents were lost still count as a bill.
  expect(mechanicOwed({ ...state, flags: { bills: 1 } })).toBe(true);
  expect(mechanicOwed(markEpic(never, 'moped'))).toBe(true);
  const trunk = { ...state.inventory };
  const later = unloadMoped(markEpic({ ...never, day: 5 }, 'loaded'), trunk, trunk).state;
  expect(mechanicOwed(later)).toBe(false);
});

it('puts every lot searched in front of Gérard on his account, and none once the garage stands empty', () => {
  const visit = travelTo(newGame(7), 'garage');
  if (!visit.ok) throw new Error('garage is closed');
  const attempt = prepareSearch(visit.value.state, 1);
  if (!attempt.ok) throw new Error('locker cannot be searched');
  // Paying for the attempt or missing it takes nothing off his shelves.
  expect(mechanicInvoice(attempt.value.paid).supplies).toBe(0);
  expect(mechanicInvoice(attempt.value.failure).supplies).toBe(0);
  const once = attempt.value.graded('clean').state;
  expect(mechanicInvoice(once).supplies).toBe(1);
  const twice = searchSpot(once, 3);
  if (!twice.ok) throw new Error('shelves cannot be searched');
  expect(mechanicInvoice(deserialize(serialize(twice.value.state))!).supplies).toBe(2);
  // The same lot gives the same loot and costs the same daylight as anywhere else.
  expect(once.hoursLeft).toBe(attempt.value.paid.hoursLeft);
  expect(once.outing!.trunk.scrap).toBeGreaterThanOrEqual(3);

  const empty = travelTo({ ...newGame(7), day: 5 }, 'garage');
  if (!empty.ok) throw new Error('garage is closed');
  const later = searchSpot(empty.value.state, 1);
  if (!later.ok) throw new Error('locker cannot be searched');
  expect(mechanicInvoice(later.value.state).supplies).toBe(0);
  const elsewhere = travelTo(newGame(7), 'hardware');
  if (!elsewhere.ok) throw new Error('hardware is closed');
  const shop = searchSpot(elsewhere.value.state, 0);
  if (!shop.ok) throw new Error('hardware cannot be searched');
  expect(mechanicInvoice(shop.value.state).supplies).toBe(0);
});

it('bills a player who only searched: the lots are a row on the pinned slip', () => {
  const state = dawn();
  const searched = { ...state, flags: recordMechanicSearch(recordMechanicSearch({}, 2, 12), 4, 5.5) };
  expect(mechanicOwed(searched)).toBe(true);
  expect(pinnedInvoice(searched)).toEqual({ sector: 'verger', springs: 0, scrap: 0, unitemized: 0, supplies: 2, moped: null });
  // A save from before the count kept its gifts and reads no lots.
  expect(pinnedInvoice(state)?.supplies).toBe(0);
  expect(recordMechanicSearch({}, 5, 12)).toEqual({});
  // From 14 h he is on the road: the lot is not pencilled.
  expect(recordMechanicSearch({}, 2, 5)).toEqual({});
});

it('brings Gérard to the door on his night only for a moped that left his garage by then', () => {
  const state = { ...newGame(4), day: 4 };
  const trunk = { ...state.inventory };
  const home = (day: number) => unloadMoped(markEpic({ ...state, day }, 'loaded'), trunk, trunk).state;
  expect(mechanicKnocks(state)).toBe(false);
  expect(mechanicKnocks(home(2))).toBe(true);
  expect(mechanicKnocks(home(4))).toBe(true);
  expect(mechanicKnocks(home(5))).toBe(false);
  // Sent down the lane on night three or still parked, the moped is owed either way.
  expect(mechanicKnocks(markEpic(home(3), 'spent'))).toBe(true);
  // The key in hand, or the moped strapped in the boot at the garage, has not left yet.
  expect(mechanicKnocks(markEpic(markEpic(state, 'garageKey'), 'loaded'))).toBe(false);
  // Earlier saves kept the moped without its day.
  expect(mechanicKnocks(markEpic(state, 'moped'))).toBe(true);
});

it('leaves the player to work out who is at the door: the notebook names nobody', () => {
  const [knock] = discoveredEvidence(markEpic(newGame(4), 'found.knock'));
  expect(knock!.page).toBe('vhs');
  expect(knock!.text).toContain('du plat de la main');
  expect(knock!.text).not.toMatch(/Gérard|Dépanneur|mob/i);
});
