import { expect, it } from 'vitest';
import { canLeave, CONVOY, ESCAPE_ENDINGS, moves, route, type Move } from '../src/core/escape';
import { REACHABLE_ENDINGS, endingId, parseSeen, tallyOf } from '../src/core/endings';
import { newGame, startNight, travelTo } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import type { GameState } from '../src/core/types';

const saturday: GameState = { ...newGame(3), day: 7, hoursLeft: 9 };
const leaving = (escape: readonly Move[]): GameState => ({ ...saturday, phase: 'escape', escape });

it('keeps the normal last night and the car available until the player commits', () => {
  expect(canLeave(saturday)).toBe(true);
  expect(canLeave({ ...saturday, day: 6 })).toBe(false);
  expect(canLeave({ ...saturday, hoursLeft: 8.75 })).toBe(false);
  expect(canLeave({ ...saturday, where: 'hardware' })).toBe(false);
  expect(startNight(saturday).ok).toBe(true);
  expect(startNight(leaving(['pack'])).ok).toBe(false);
  expect(travelTo(leaving(['pack']), 'hardware').ok).toBe(false);
});

it('carries a seat, gear, evidence and the exact clock across a mid-trip reload', () => {
  const log = ['pack', 'leonie', 'cutters', 'inspect', 'tracks', 'receipt', 'fill', 'ledger'] as const;
  const state = deserialize(serialize(leaving(log)))!;
  expect(state).toEqual(leaving(log));
  expect(route(state.hoursLeft, state.escape!)).toMatchObject({
    passenger: 'leonie', cutters: true, can: true, ticket: true, checked: true, inspected: true, minutes: 658,
  });
  const late = route(9, [...log, 'vouch', 'rail'])!;
  expect(moves(late)).toEqual(['cut', 'wait', 'return']);
  expect(route(9, [...log, 'drop'])?.passenger).toBeUndefined();
  expect(route(9, log.slice(0, -2))).toMatchObject({ can: false, cutters: true });
});

it('closes the ferry after 11 and requires both fuel and cutters at the ford', () => {
  const fast = ['pack', 'leonie', 'can', 'tracks', 'rush', 'vouch', 'rail'];
  const last = route(9, [...fast.slice(0, 4), 'receipt', ...fast.slice(4)])!;
  expect(last.minutes).toBe(CONVOY);
  expect(moves(last)).toContain('cross');
  expect(moves(route(9, [...fast.slice(0, 3), 'arrow', ...fast.slice(4)])!)).toEqual(['wait','return']);
  expect(moves(route(11, ['pack', 'marcel', 'cutters', 'tracks', 'rush', 'vouch', 'rail'])!)).toEqual(['wait','return']);
});

it('rejects forged shortcuts and recovers the yard from a broken route', () => {
  for (const log of [['silence'], ['pack','alone','can'], ['pack','alone','inspect','inspect'], ['pack',null]]) {
    expect(route(9, log)).toBeNull();
    expect(deserialize(JSON.stringify({ ...leaving([]), escape: log }))).toEqual(saturday);
  }
  expect(deserialize(serialize(saturday))).toEqual(saturday);
});

it('lets every legal route finish, with four collectible endings and no moves after the credits', () => {
  const seen = new Set<string>();
  function visit(log: Move[]) {
    expect(log.length).toBeLessThan(16);
    const r = route(9, log)!;
    const available = moves(r);
    if (!r.ending) {
      expect(available.length).toBeGreaterThan(0);
      for (const action of available) visit([...log, action]);
      return;
    }
    expect(available).toEqual([]);
    if (r.ending === 'cold') expect(r.passenger).toBe('marcel');
    if (r.ending === 'survivors') expect(r.passenger).not.toBe('marcel');
    seen.add(endingId('escape', r.ending));
  }
  visit([]);
  expect(tallyOf(parseSeen([...seen]), 'escape')).toEqual({ seen: 4, total: 4 });
  expect(REACHABLE_ENDINGS).toHaveLength(28);
  for (const id of ESCAPE_ENDINGS) expect(seen.has('escape.' + id)).toBe(true);
});
