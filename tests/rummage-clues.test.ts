import { describe, expect, it } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { PUZZLE_CURVE, PUZZLE_LEVELS, puzzleLevel } from '../src/core/difficulty';
import { newCampaign, prepareSearch, searchAttemptKey, travelTo } from '../src/core/game';
import { createRng } from '../src/core/rng';
import { probeCost, relatedMarks, Rummage, rummageLimit, rummageSpent } from '../src/core/rummage';
import { deserialize, serialize } from '../src/core/save';
import { searchOrigin } from '../src/core/search-progress';
import { makeNoise, rummageNoise, streetNoise } from '../src/core/street-noise';

describe.each(PUZZLE_LEVELS)('rummage, level %i', level => {
  const shape = PUZZLE_CURVE[level].rummage;

  it('stamps truthful, repeatable clues on the existing deal without drawing another random number', () => {
    const pairs = new Set<number>();
    for (let seed = 0; seed < 100; seed++) {
      const rng = createRng(seed);
      const pile = new Rummage(rng, shape);
      const before = rng.state();
      const useful = pile.order.filter(item => pile.reveal(item).good);
      const labels = pile.marks('parcels')!;
      const seals = pile.marks('locker')!;
      expect(rng.state()).toBe(before);
      expect(pile.marks('parcels')).toEqual(labels);
      expect(pile.marks('locker')).toEqual(seals);
      expect(pile.marks('bench')).toBeUndefined();
      const serials = labels.codes.map(Number);
      const first = Math.min(...serials);
      expect([...serials].sort()).toEqual([0, 1, 2, 3, 4, 5].map(i => first + i));
      const [a, b] = useful.map(item => serials[item]!);
      expect(Math.abs(a! - b!)).toBe(1);
      pairs.add(Math.min(a!, b!) - first);
      expect([...seals.codes].sort()).toEqual(['A', 'A', 'A', 'Z', 'Z', 'Z']);
      expect(useful.map(item => seals.codes[item]).sort()).toEqual(['A', 'Z']);
    }
    expect(pairs.size).toBe(5);
  });

  it('lets a matching thread or two different booth and round marks identify the real pair', () => {
    const sizes = new Set<string>(), election = new Set<string>();
    for (let seed = 0; seed < 100; seed++) {
      const rng = createRng(seed);
      const pile = new Rummage(rng, shape);
      const before = rng.state();
      const useful = pile.order.filter(item => pile.reveal(item).good);
      for (const spot of ['shelves', 'leaflets']) {
        const { codes, kind } = pile.marks(spot)!;
        const [a, b] = useful.map(item => codes[item]!) as [string, string];
        expect(relatedMarks(kind, a, b)).toBe(true);
        for (const i of pile.order) {
          expect(pile.order.filter(j => i !== j && relatedMarks(kind, codes[i]!, codes[j]!)))
            .toHaveLength(spot === 'shelves' ? 1 : 2);
        }
        if (spot === 'shelves') {
          expect([...codes].sort()).toEqual(['M10','M10','M6','M6','M8','M8']);
          expect(a).toBe(b);
          sizes.add(a);
        } else {
          expect([...codes].sort()).toEqual(['A1','A2','B1','B2','C1','C2']);
          expect(a[0]).not.toBe(b[0]);
          expect(a[1]).not.toBe(b[1]);
          election.add([a, b].sort().join());
        }
        expect(pile.marks(spot)!.codes).toEqual(codes);
      }
      expect(rng.state()).toBe(before);
    }
    expect(sizes.size).toBe(3);
    expect(election.size).toBe(6);
  });

  it('can muffle a loud first test exactly once, never a later one or a retest', () => {
    const pile = new Rummage(createRng(7), shape);
    expect(pile.cost(0, true)).toBe(1);
    pile.probe(0, true);
    pile.probe(0, false);
    expect(pile.noiseUsed).toBe(1);
    expect(pile.muffled).toBe(0);
    pile.probe(1, true);
    expect(pile.noiseUsed).toBe(1 + pile.cost(1));
    expect(pile.checks).toEqual([0, 1]);
    const ordinary = new Rummage(createRng(7), shape);
    ordinary.probe(5, true);
    ordinary.probe(0, true);
    expect(ordinary.muffled).toBeUndefined();
    expect(ordinary.noiseUsed).toBe(1 + shape.loudCost);
  });
});

function resume(spot: 'bench' | 'parcels' | 'locker', day: number, probed: number[], muffled?: number, limit?: 4) {
  const where = spot === 'bench' ? 'shed' : spot === 'locker' ? 'police' : 'post';
  const visit = travelTo({ ...newCampaign(11), day }, where, 60);
  if (!visit.ok) throw Error(visit.error.code);
  const state = makeNoise({ ...visit.value.state, encounter: null }, 1);
  const index = LOCATIONS[where].spots.findIndex(place => place.key === spot);
  const attempt = prepareSearch(state, index);
  if (!attempt.ok) throw Error(attempt.error.code);
  const shape = PUZZLE_CURVE[puzzleLevel(state)].rummage;
  const heard = rummageSpent(probed, shape, muffled) >= shape.noise - 1 ? 1 : 0;
  const move = { kind: 'rummage' as const, probed, taken: [], ...(muffled !== undefined && { muffled }), ...(limit && { limit }) };
  const entry = { spot: index, hoursBefore: state.hoursLeft, attempt: searchAttemptKey(state), move };
  return deserialize(serialize({ ...makeNoise(attempt.value.paid, heard), paidSearch: entry }))!;
}

it('restores discounted noise on either side of the street threshold and accepts old undiscounted saves', () => {
  for (const [day, quiet, loud] of [[1, [1, 2, 3, 4], [1, 2, 3, 4, 5]], [6, [0, 2, 3], [0, 2, 3, 4]]] as const) {
    for (const [probed, muffled, expected] of [[quiet, quiet[0], 0], [loud, loud[0], 1], [quiet, undefined, 1]] as const) {
      const saved = resume('bench', day, [...probed], muffled);
      expect(streetNoise(saved)).toBe(1 + expected);
      const origin = searchOrigin(saved, saved.paidSearch!)!;
      expect(origin.heard).toBe(expected);
      expect(streetNoise(origin.before)).toBe(1);
    }
  }
});

it('refuses to discount a quiet test, another room, a later test or a box that was never tried', () => {
  for (const [probed, muffled] of [[[2], 2], [[2, 0], 0], [[0], 1], [[], 0]] as const) {
    expect(resume('bench', 1, [...probed], muffled).paidSearch).toBeUndefined();
  }
  expect(resume('parcels', 5, [0], 0).paidSearch).toBeUndefined();
});

it('shortens only fresh level 2 marked searches, leaving the street threshold at four', () => {
  for (const spot of ['bench', 'shelves', 'leaflets', 'locker', 'parcels']) {
    for (const level of PUZZLE_LEVELS) {
      const shape = PUZZLE_CURVE[level].rummage;
      const pile = new Rummage(createRng(7), shape, rummageLimit(spot, level));
      if (level !== 2 || !['parcels', 'locker'].includes(spot)) {
        expect(pile.budget).toBe(shape.noise);
        continue;
      }
      expect(pile.budget).toBe(4);
      pile.probe(0);
      expect(pile.noiseLeft).toBe(1);
      expect(rummageNoise(pile.noiseUsed, shape.noise)).toBe(0);
      pile.probe(1);
      expect(pile.noiseLeft).toBe(0);
      expect(rummageNoise(pile.noiseUsed, shape.noise)).toBe(1);
      expect(pile.probe(2)).toBeNull();
    }
  }
});

it('restores either allowance across the street threshold, without granting a fifth test to new deals', () => {
  for (const spot of ['locker', 'parcels'] as const) {
    for (const day of [6, 7]) {
      for (const points of [3, 4, 5]) {
        const checks = [1, 2, 3, 4, 5].slice(0, points);
        const legacy = resume(spot, day, checks);
        expect(legacy.paidSearch?.move).toEqual({ kind: 'rummage', probed: checks, taken: [] });
        const fresh = resume(spot, day, checks, undefined, 4);
        if (points > 4) expect(fresh.paidSearch).toBeUndefined();
        else {
          expect(fresh.paidSearch?.move).toEqual({ kind: 'rummage', probed: checks, taken: [], limit: 4 });
          expect(searchOrigin(fresh, fresh.paidSearch!)!.heard).toBe(points === 4 ? 1 : 0);
        }
      }
    }
  }
  expect(resume('parcels', 5, [1], undefined, 4).paidSearch).toBeUndefined();
  expect(resume('bench', 6, [1], undefined, 4).paidSearch).toBeUndefined();
});

// Each group contains one prize. Probe the quietest candidates, saving the last for inference.
function locate(group: number[], test: (item: number) => boolean): number {
  const cost = (i: number) => probeCost(i, PUZZLE_CURVE[2].rummage);
  const order = [...group].sort((a, b) => cost(a) - cost(b));
  return order.slice(0, -1).find(test) ?? order.at(-1)!;
}

function* permutations(items: number[]): Generator<number[]> {
  if (!items.length) yield [];
  for (const i of items) {
    for (const rest of permutations(items.filter(j => i !== j))) yield [i, ...rest];
  }
}

it('solves every serial order and parity, and every division of seals, without guessing', () => {
  let parcels = 0, cases = 0, mostParcels = 0, mostBags = 0;
  const price = (i: number) => probeCost(i, PUZZLE_CURVE[2].rummage);
  for (const order of permutations([0, 1, 2, 3, 4, 5])) {
    // Both possible starting parities and every consecutive pair in this order.
    for (const parity of [0, 1]) for (let first = 0; first < 5; first++) {
      const good = order.slice(first, first + 2);
      let spent = 0;
      const test = (i: number) => { spent += price(i); return good.includes(i); };
      const even = locate(order.filter((_, n) => n % 2 === parity), test);
      const other = locate(order.filter((_, n) => Math.abs(n - order.indexOf(even)) === 1), test);
      if (even === other || !good.includes(even) || !good.includes(other)) throw Error('Wrong parcel pair');
      mostParcels = Math.max(mostParcels, spent);
      parcels++;
    }
    // Order within each seal is immaterial. Cover each partition once, with all nine possible pairs.
    const a = order.slice(0, 3), b = order.slice(3);
    if ([a, b].some(group => group.some((i, n) => n && i < group[n - 1]!))) continue;
    for (const one of a) for (const two of b) {
      let spent = 0;
      const test = (i: number) => { spent += price(i); return i === one || i === two; };
      expect([locate(a, test), locate(b, test)]).toEqual([one, two]);
      mostBags = Math.max(mostBags, spent);
      cases++;
    }
  }
  expect({ parcels, cases, mostParcels, mostBags }).toEqual({ parcels: 7200, cases: 180, mostParcels: 3, mostBags: 4 });
});
