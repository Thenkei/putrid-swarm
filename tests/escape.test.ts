import { expect, it } from 'vitest';
import { beforeEmptyTank, canLeave, CONVOY, convoyChannel, ESCAPE_ENDINGS, landing, moves, route, travelEstimate, type Move, type Route } from '../src/core/escape';
import { REACHABLE_ENDINGS, endingId, parseSeen, tallyOf } from '../src/core/endings';
import { newGame, startNight, travelTo } from '../src/core/game';
import { journey } from '../src/core/journey';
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

const start: Move[] = ['goodbye', 'load'];
const crew: Move[] = [...start, 'leonie', 'can'];
const band = { ...saturday, flags: { 'epic.neighbor': 1, 'epic.band.mix': 1 } };

it('separates the wait for the road from the drive for each seat and preserves legacy times', () => {
  for (const [hours, wait, arrival] of [[12, 70, 502], [11, 10, 502], [10, 0, 552], [9, 0, 612]] as const) {
    for (const log of [start, [...start, 'marcel'], [...start, 'leonie']] as const) {
      const r = route(hours, log, saturday)!;
      for (const move of moves(r)) {
        const after = route(hours, [...log, move], saturday)!;
        expect(travelEstimate(r, move, after)).toEqual(after.stop === 'boot' ? null : { minutes: 12 + wait, arrival, wait });
      }
    }
  }
  expect(travelEstimate(route(11, ['pack'], saturday)!, 'alone', route(11, ['pack', 'alone'], saturday)!))
    .toEqual({ minutes: 12, wait: 0, arrival: 492 });
});

it('does not disclose the faster road until the sign is inspected, even for an unaccompanied driver', () => {
  const state = { ...saturday, flags: { 'road:mail': 1 } };
  const log = [...start, 'alone'] as const;
  const fork = route(11, log, state)!;
  const checked = route(11, [...log, 'inspect'], state)!;
  for (const move of ['tracks', 'arrow'] as const) {
    expect(travelEstimate(fork, move, route(11, [...log, move], state)!)).toBeNull();
    const after = route(11, [...log, 'inspect', move], state)!;
    expect(travelEstimate(checked, move, after)).toMatchObject({ minutes: move === 'tracks' ? 22 : 50, arrival: after.minutes });
    expect(after.missedTurn).toBe(false);
  }
  expect(travelEstimate(fork, 'postal', route(11, [...log, 'postal'], state)!)).toMatchObject({ minutes: 8, arrival: 510 });
});

it('shows the correct bank even when the tank is dry, and only offers crossings the crew can make', () => {
  for (const minutes of [CONVOY - 1, CONVOY, CONVOY + 1]) {
    for (const rescued of [true,false]) for (const cutters of [true,false]) for (const can of [true,false]) {
      const r: Route = { stop:'crossing', minutes, rescued, cutters, can };
      const bank = minutes <= CONVOY ? 'ferry' : rescued ? 'skiff' : 'chain';
      expect(landing(r)).toBe(bank);
      const possible = !can ? [] : minutes <= CONVOY ? ['cross'] : rescued ? ['guide'] : cutters ? ['cut'] : [];
      expect(moves(r)).toEqual([...possible,'wait','return']);
    }
  }
});

it('rewinds a dry tank to the instant before leaving the station, including on an old journey', () => {
  const injured: GameState = { ...saturday, orchard: 'maimed' };
  const pump: Move[] = [...start,'leonie','cutters','tracks','rescue','brace','receipt'];
  const old: Move[] = ['pack','leonie','cutters','tracks','receipt'];
  for (const station of [pump,old]) {
    const log: Move[] = [...station,'rush','ledger','vouch','rail'];
    const r = route(9,log,injured)!;
    expect(r.can).toBe(false);
    const back = beforeEmptyTank(r,log)!;
    expect(back).toEqual(station);
    const restored = route(9,back,injured)!;
    expect(restored).toMatchObject({ stop:'station', ticket:true, passenger:'leonie', cutters:true });
    expect(restored.braced).toBe(station===pump ? true : undefined);
    expect(moves(restored)).toContain('fill');
    expect(beforeEmptyTank(restored,back)).toBeUndefined();
    expect(beforeEmptyTank(route(9,[...log,'wait'],injured)!,[...log,'wait'])).toBeUndefined();
    const refuelled: Move[] = [...station,'fill','vouch','rail'];
    expect(beforeEmptyTank(route(9,refuelled,injured)!,refuelled)).toBeUndefined();
  }
});

it('plays the rehearsal only on departure, respecting the off switch and old saves', () => {
  const first = leaving(crew);
  expect(journey(first, false)).toMatchObject({ station: 'rock', seconds: 6.5 });
  expect(journey({ ...first, flags: { 'fm:preset': 5 } }, false).station).toBe('off');
  expect(journey(leaving([...crew, 'tracks']), false).station).toBe('off');
  const old = leaving(['pack', 'alone', 'tracks']);
  expect(route(9, old.escape!, old)).toEqual(route(9, old.escape!));
  expect(route(9, old.escape!, old)?.stop).toBe('station');
});

it('replays the same traffic and keeps a late rescue useful even without cutters', () => {
  const log: Move[] = [...crew, 'tracks', 'rescue', 'rush', 'vouch', 'rail'];
  const restored = deserialize(serialize(leaving(log)))!;
  const crossing = route(9, restored.escape!, restored)!;
  expect(crossing).toEqual(route(9, log, saturday));
  expect(crossing).toMatchObject({ passenger: 'leonie', jam: true, rescued: true, cutters: false });
  expect(moves(crossing)).toEqual(['guide', 'wait', 'return']);
  expect(route(9, [...crew, 'tracks', 'leave'], saturday)?.passenger).toBeUndefined();
  expect(route(9, [...crew, 'tracks', 'siding'], saturday)).toBeNull();
  expect(route(9, [...crew, 'tracks', 'packAid'], saturday)).toBeNull();
  expect(route(9, [...crew, 'postal'], saturday)).toBeNull();
  expect(route(9, [...crew, 'tracks', 'leave', 'rush', 'pass', 'rail', 'guide'], saturday)).toBeNull();
  expect(route(9, [...log, 'guide', 'silence'], saturday)?.ending).toBe('survivors');
  expect(route(9, [...log, 'guide', 'silence', 'turn'], saturday)).toBeNull();
  expect(route(9, [...log, 'guide', 'silence', 'turn'], band)?.ending).toBe('sunday');
});

it('uses the week at the fork, forest, pump and checkpoint, including on reload', () => {
  const state: GameState = { ...saturday, orchard: 'maimed',
    flags: { 'road:mail': 1, 'epic.moonPact': 1 },
    people: { dealer: { met: 1, fought: true, standing: 'grudge' } } };
  const log: Move[] = [...start, 'leonie', 'cutters', 'postal', 'packAid'];
  const station = route(11, log, state)!;
  expect(moves(station)).toEqual(['receipt', 'brace', 'rush']);
  expect(route(11, [...log, 'fill'], state)).toBeNull();
  const road: Move[] = [...log, 'brace', 'fill'];
  const restored = deserialize(serialize({ ...state, hoursLeft: 11, phase: 'escape', escape: road }))!;
  expect(restored.escape).toEqual(road);
  expect(route(11, road, restored)?.minutes).toBe(station.minutes + 1 + 26 + 20);
  expect(route(11, log, { ...state, flags: { ...state.flags, 'epic.moonPact': 2 } })).toBeNull();
  expect(route(11, [...start, 'alone', 'tracks'], state)?.missedTurn).toBe(true);
  expect(route(11, [...start, 'alone', 'inspect', 'tracks'], state)?.missedTurn).toBe(false);
});

it('restores the pump and CB only after reaching each control, with no extra decision or time', () => {
  const approach = [...start, 'marcel', 'cutters', 'tracks'] as const;
  const station = [...approach, 'siding'] as const;
  const road = [...station, 'receipt', 'fill'] as const;
  const settings = { pressure: 5, dial: convoyChannel(saturday.seed) };
  function load(log: readonly Move[], maimed = false) {
    const saved = { ...leaving(log), ...(maimed && { orchard: 'maimed' as const }), escapeGear: settings };
    const state = deserialize(serialize(saved))!;
    expect(state.escape).toEqual(log);
    expect(route(state.hoursLeft, state.escape!, state)).toEqual(route(saved.hoursLeft, log, saved));
    return state.escapeGear;
  }
  expect(load(approach)).toBeUndefined();
  expect(load(station)).toEqual({ pressure: 5 });
  expect(load(station, true)).toBeUndefined();
  expect(load([...station, 'brace'], true)).toEqual({ pressure: 5 });
  expect(load([...station, 'rush'], true)).toBeUndefined();
  expect(load(road)).toEqual({ pressure: 5 });
  expect(load([...road, 'vouch'])).toEqual(settings);
  expect(load([...road, 'drop', 'stone'])).toEqual(settings);
  expect(load([...start, 'alone', 'tracks', 'leave', 'rush', 'pass'])).toEqual({ dial: settings.dial });
  expect(load(['pack', 'marcel', 'cutters', 'tracks'])).toEqual({ pressure: 5 });
});

it('discards broken equipment settings independently and never carries them into the yard', () => {
  const state = leaving([...start, 'leonie', 'cutters', 'tracks', 'rescue', 'rush', 'vouch']);
  const gear = (pressure: unknown, dial: unknown) =>
    deserialize(JSON.stringify({ ...state, escapeGear: { pressure, dial, other: 42 } }))?.escapeGear;
  for (const bad of [null, 0, '5', -1, 3.2, 9]) expect(gear(bad, 12)).toEqual({ dial: 12 });
  for (const bad of [null, 11, 14, '21', 17.5, 25]) expect(gear(8, bad)).toEqual({ pressure: 8 });
  expect(gear(0, 14)).toBeUndefined();
  expect(gear(1, 24)).toEqual({ pressure: 1, dial: 24 });
  expect(deserialize(serialize({ ...saturday, escapeGear: { pressure: 5, dial: 19 } }))).toEqual(saturday);
  expect(deserialize(JSON.stringify({ ...state, escape: ['fill'], escapeGear: { pressure: 5 } }))).toEqual(saturday);
  expect(Array.from({ length: 7 }, (_, seed) => convoyChannel(seed))).toEqual([16,17,18,19,20,21,22]);
});

it('can miss the ferry on an early departure and board at exactly 11 after a late one', () => {
  const slow = [...start, 'marcel', 'cutters', 'inspect', 'arrow', 'rescue', 'receipt', 'fill', 'ledger', 'vouch', 'rail'];
  expect(route(11, slow, { ...saturday, seed: 5 })!.minutes).toBeGreaterThan(CONVOY);
  const mail = { ...saturday, flags: { 'road:mail': 1 } };
  const fast = [...start, 'marcel', 'can', 'postal', 'siding', 'rush', 'vouch', 'rail'];
  expect(route(9, fast, mail)?.minutes).toBe(CONVOY);
  expect(route(9, [...fast, 'cross', 'silence'], band)).toBeNull();
  expect(route(9, [...fast, 'cross', 'silence'], mail)?.ending).toBe('cold');
});

it('lets every legal route finish, with five collectible endings and no moves after the credits', () => {
  const seen = new Set<string>();
  function visit(log: Move[]) {
    expect(log.length).toBeLessThan(19);
    const r = route(9, log, band)!;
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
  expect(tallyOf(parseSeen([...seen]), 'escape')).toEqual({ seen: 5, total: 5 });
  expect(REACHABLE_ENDINGS).toHaveLength(29);
  for (const id of ESCAPE_ENDINGS) expect(seen.has('escape.' + id)).toBe(true);
});
