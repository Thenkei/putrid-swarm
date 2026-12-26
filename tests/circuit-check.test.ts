import { expect, it } from 'vitest';
import { circuitCheck, instrumentFor, planCircuit, refit, setContact, validContacts } from '../src/core/circuit-plan';
import { PUZZLE_CURVE } from '../src/core/difficulty';
import { newCampaign, prepareSearch, searchAttemptKey, travelTo } from '../src/core/game';
import { createRng } from '../src/core/rng';
import { deserialize, serialize } from '../src/core/save';
import { circuitStep, circuitTiles, PORTS, traceCircuit } from '../src/core/scavenge';

it('leaves the early boards and unknown instruments alone', () => {
  for (const key of ['detector', 'radios', 'siren']) expect(instrumentFor(key, 3)).toBeNull();
  expect(instrumentFor('spare', 4)).toBeNull();
});

it('distinguishes an old paid board, a new deal and an impossible contact on reload', () => {
  const trip = travelTo({ ...newCampaign(11), day: 6 }, 'hardware', 60);
  if (!trip.ok) throw Error(trip.error.code);
  const room = { ...trip.value.state, encounter: null };
  const search = prepareSearch(room, 5);
  if (!search.ok) throw Error(search.error.code);
  const old = { kind: 'circuit', turns: 4, rotations: Array<number>(16).fill(0) } as const;
  const restore = (contacts?: number[]) => deserialize(serialize({
    ...search.value.paid, paidSearch: {
      attempt: searchAttemptKey(room), spot: 5, hoursBefore: room.hoursLeft,
      move: contacts ? { ...old, contacts } : old,
    },
  }))?.paidSearch?.move;
  expect(restore()).toEqual(old);
  expect(restore([])).toEqual({ ...old, contacts: [] });
  for (const corrupt of [[0], [1, 1], [16], [-1], [2, 4, 5]]) expect(restore(corrupt)).toBeUndefined();
});

it('can read each instrument directly from every viable route, including shortcuts', () => {
  let routes = 0;
  const counts = new Set<number>();
  for (let seed = 0; seed < 180; seed++) {
    const board = circuitTiles(createRng(seed), PUZZLE_CURVE[2].circuit);
    const walk = (path: number[]): void => {
      const plan = planCircuit(board, path, 0);
      if (plan.state === 'open') {
        for (const port of PORTS) {
          const next = circuitStep(path.at(-1)!, port, 4);
          if (next !== null && !path.includes(next)) walk([...path, next]);
        }
      }
      if (plan.state !== 'complete') return;
      routes++;
      const wired = { ...board, tiles: board.tiles.slice() };
      refit(wired, plan.rotations);
      const current = [...traceCircuit(wired).lit];
      expect(current).toEqual(path);
      for (const key of ['detector', 'radios', 'siren'] as const) {
        const part = circuitCheck(key, current);
        const pads = current.filter(cell => part.pads.includes(cell));
        expect(pads.length).toBe(key === 'detector' ? 2 : 3);
        if (part.kind === 'detector') {
          const lit = current.slice(0, part.cut + 1);
          expect(pads.filter(cell => lit.includes(cell))).toEqual(part.answer);
        } else if (part.kind === 'radios') {
          expect([pads[0], pads.at(-1)]).toEqual(part.answer);
        } else {
          counts.add(part.steps);
          expect(part.answer).toEqual([current.at(-1 - part.steps)]);
          expect(pads).not.toContain(current.at(-1));
        }
        let contacts: readonly number[] = [];
        for (const cell of part.answer) {
          contacts = setContact(part, contacts, cell);
          expect(validContacts(wired, key, contacts)).toBe(true);
          expect(validContacts(board, key, contacts)).toBe(false);
        }
        expect(contacts).toEqual(part.answer);
        expect(setContact(part, contacts, contacts[0]!)).toEqual([]);
        expect(validContacts(wired, key, [current.find(cell => !pads.includes(cell))!])).toBe(false);
      }
    };
    walk([board.inlet * 4]);
  }
  expect(routes).toBeGreaterThan(180);
  expect(counts.size).toBeGreaterThanOrEqual(5);
});

it('lets the player unclip a reversed charger before testing', () => {
  const part = circuitCheck('radios', [4, 5, 6, 7]);
  const [first, last] = part.answer;
  const reversed = setContact(part, [last!], first!);
  expect(reversed).toEqual([last, first]);
  expect(setContact(part, reversed, last!)).toEqual([]);
  expect(setContact(part, reversed, first!)).toEqual([last]);
});
