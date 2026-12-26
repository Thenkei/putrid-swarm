import { describe, expect, it } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { CHIEF_SEARCH_LIMIT, loseDaylight, newCampaign, prepareSearch, searchAttemptKey, searchTerms, travelTo, visitKeyFor } from '../src/core/game';
import { PUZZLE_CURVE, puzzleLevel } from '../src/core/difficulty';
import { Haul, SNAG_WIDTH } from '../src/core/haul';
import { PinLock } from '../src/core/pin-lock';
import { RING_CODES, RingLock } from '../src/core/ring-lock';
import { deserialize, serialize } from '../src/core/save';
import { spotRng } from '../src/core/scavenge';
import { Stack, stackCut } from '../src/core/stack';
import { searchOrigin, type SearchMove } from '../src/core/search-progress';
import { makeNoise, streetNoise } from '../src/core/street-noise';
import type { GameState, LocationId } from '../src/core/types';

const resume = (state: GameState) => deserialize(serialize(state))!;
function visit(id: LocationId, day = 1): GameState {
  const trip = travelTo({ ...newCampaign(11), day }, id, 60);
  if (!trip.ok) throw Error(trip.error.code);
  return { ...trip.value.state, encounter: null };
}
function prepare(state: GameState, index: number) {
  const result = prepareSearch(state, index);
  if (!result.ok) throw Error(result.error.code);
  return result.value;
}
function pay(state: GameState, spot: number, move: SearchMove): GameState {
  return { ...prepare(state, spot).paid, paidSearch: { attempt: searchAttemptKey(state), spot, hoursBefore: state.hoursLeft, move } };
}

describe('resuming a paid search', () => {
  it('only carries the longer brake between gates on a timed run', () => {
    const roundTrip = (move: SearchMove) => resume(pay(visit('grocery', 3), 6, move)).paidSearch?.move;
    for (const gates of [1, 2]) {
      const old = { kind: 'vachette', gates, untimed: false } as const;
      expect(roundTrip(old)).toEqual(old);
      expect(roundTrip({ ...old, steady: true })).toEqual({ ...old, steady: true });
    }
    for (const [gates, untimed] of [[0, false], [3, false], [1, true]] as const) {
      expect(roundTrip({ kind: 'vachette', gates, untimed, steady: true })).toBeUndefined();
    }
  });

  it('keeps aim and the route in progress, while accepting the older saves without them', () => {
    const roundTrip = (move: SearchMove) => resume(pay(visit(move.kind === 'directory' ? 'post' : 'grocery', 2), 5, move)).paidSearch?.move;
    for (const move of [
      { kind: 'directory', page: 'index' }, { kind: 'directory', page: 'address' },
      { kind: 'directory', page: 'index', path: [2, 1, 4] },
      { kind: 'records', album: 1, landed: false }, { kind: 'records', album: 2, landed: true },
      { kind: 'records', album: 0, landed: false, aim: { power: 64, loft: 85 } },
    ] as const) expect(roundTrip(move)).toEqual(move);
    for (const move of [
      { kind: 'directory', page: 'index', path: [2, 3] },
      { kind: 'directory', page: 'index', path: [2, 1, 2] },
      { kind: 'directory', page: 'address', path: [0] },
      { kind: 'records', album: 0, landed: false, aim: { power: 101, loft: 85 } },
      { kind: 'records', album: 1, landed: false, aim: { power: 100, loft: -1 } },
      { kind: 'records', album: 0, landed: false, rim: true },
      { kind: 'records', album: 1, landed: true, rim: true, aim: { power: 50, loft: 85 } },
    ] as const) expect(roundTrip(move)).toBeUndefined();
  });

  it('keeps the clatter of a rim shot through repeated reloads without charging again', () => {
    const room = visit('grocery', 2);
    const move = { kind: 'records', album: 2, landed: true, rim: true } as const;
    expect(resume(pay(room, 5, move)).paidSearch).toBeUndefined(); // no recorded noise to restore
    const before = makeNoise(room, 2);
    const paid = pay(before, 5, move);
    const saved = resume(resume(makeNoise(paid, 1)));
    expect(saved.paidSearch?.move).toEqual(move);
    expect(streetNoise(saved)).toBe(3);
    const { before: origin, heard } = searchOrigin(saved, saved.paidSearch!)!;
    expect(heard).toBe(1);
    expect(streetNoise(origin)).toBe(2);
    const result = prepare(origin, 5);
    expect(streetNoise(makeNoise(result.success.state, heard))).toBe(3);
    expect(result.success.loot).toEqual(prepare(before, 5).success.loot);
  });

  it('can finish the last allowed search at the police station, with no more time or allowance for another', () => {
    const room = visit('police', 3);
    const before = { ...room, flags: { ...room.flags, [visitKeyFor(room, 'police')]: CHIEF_SEARCH_LIMIT - 1 },
      hoursLeft: LOCATIONS.police.travelHours + .5 };
    // Barriers: one lifted off the pile.
    const pile = new Stack(spotRng(before.seed, 'police', 'barriers', searchAttemptKey(before)), PUZZLE_CURVE[puzzleLevel(before)].stack, stackCut('barriers'));
    const top = pile.pieces.length - 1;
    const paid = pay(before, 1, { kind: 'stack', lifted: [top] });
    const after = resume(resume(paid));
    expect(searchTerms(after, 1).ok).toBe(false);
    expect(after.paidSearch).toEqual(paid.paidSearch);
    expect(after.hoursLeft).toBe(LOCATIONS.police.travelHours);
    const { before: origin } = searchOrigin(after, after.paidSearch!)!;
    expect(searchAttemptKey(origin)).toBe(searchAttemptKey(before));
    const retry = prepare(origin, 1);
    expect(retry.paid).not.toHaveProperty('paidSearch');
    expect(retry.graded('clean')).toEqual(prepare(before, 1).graded('clean'));
    expect(retry.failure).toEqual(prepare(before, 1).failure);
  });

  it('accounts once for the third noise, even if it ended the visit', () => {
    const room = visit('garage', 2);
    const garage = { ...room.locations.garage, searched: [0,1,2,4,5,6] };
    const before = makeNoise({ ...room, locations: { ...room.locations, garage } }, 2);
    const paid = pay(before, 3, { kind: 'rummage', probed: [0,2,3,4,5], taken: [] });
    const saved = resume(makeNoise(paid, 1));
    expect(streetNoise(saved)).toBe(3);
    expect(searchTerms(saved, 3).ok).toBe(false);
    const { before: origin, heard } = searchOrigin(saved, saved.paidSearch!)!;
    expect(heard).toBe(1);
    expect(streetNoise(origin)).toBe(2);
    const result = prepare(origin, 3);
    expect(streetNoise(makeNoise(result.failure, heard))).toBe(4);
    expect(streetNoise(makeNoise(result.success.state, heard))).toBe(3);
    expect(result.success.loot).toEqual(prepare(before, 3).success.loot);
  });

  it('preserves fractional time at the return floor and the original deal across many turns', () => {
    const before = { ...visit('hardware'), hoursLeft: 1.26 };
    const detector = LOCATIONS.hardware.spots.findIndex(spot => spot.key === 'detector');
    const move = { kind: 'circuit', turns: 80, rotations: Array(9).fill(0) } as const;
    const saved = resume(loseDaylight(pay(before, detector, move), 2));
    expect(saved.hoursLeft).toBe(.75);
    expect(saved.paidSearch?.move).toEqual(move);
    expect(searchOrigin(saved, saved.paidSearch!)?.before.hoursLeft).toBe(1.26);
  });

  it('brings a pile back only as it can really have been left', () => {
    const before = visit('hardware');
    const deal = () => new Stack(spotRng(before.seed, 'hardware', 'timber', searchAttemptKey(before)), PUZZLE_CURVE[0].stack, stackCut('timber'));
    const saved = (lifted: unknown) => resume(pay(before, 0, { kind: 'stack', lifted } as SearchMove)).paidSearch?.move;
    // From the top down everything comes away; the marked pieces last, so the pile is not yet done.
    const pile = deal();
    const free = pile.pieces.map((_, i) => i).filter(i => pile.resting(i).length === 0);
    const pinned = pile.pieces.map((_, i) => i).filter(i => pile.resting(i).length > 0);
    expect(saved(free)).toEqual({ kind: 'stack', lifted: free });
    // Everything lifted from the top down: that search was over, not left halfway.
    const all = pile.pieces.map((_, i) => i).reverse();
    for (const lifted of [[], [free[0], free[0]], [pinned[0]], [-1], [pile.pieces.length], [1.5], ['0'], all, 'top', null]) expect(saved(lifted)).toBeUndefined();
  });

  it('brings a haul back where it can lie, and never halfway through a snag', () => {
    const before = visit('hardware');
    const { snags } = new Haul(spotRng(before.seed, 'hardware', 'meshrolls', searchAttemptKey(before)), PUZZLE_CURVE[0].haul);
    const saved = (position: unknown, pulls: unknown) => resume(pay(before, 1, { kind: 'haul', position, pulls } as SearchMove)).paidSearch?.move;
    const through = snags[0]!.at + SNAG_WIDTH;
    for (const position of [0, snags[0]!.at, through, 0.999]) expect(saved(position, 3)).toEqual({ kind: 'haul', position, pulls: 3 });
    for (const position of [snags[0]!.at + SNAG_WIDTH / 2, -0.1, 1, 2, '0', null]) expect(saved(position, 3)).toBeUndefined();
    for (const pulls of [0, -1, 1.5, '3', null]) expect(saved(through, pulls)).toBeUndefined();
  });

  it('brings a hand back out from under, with no more than it can have taken', () => {
    const before = visit('hardware');
    const counter = LOCATIONS.hardware.spots.findIndex(spot => spot.key === 'counter');
    const saved = (brought: unknown, trips: unknown) => resume(pay(before, counter, { kind: 'reach', brought, trips } as SearchMove)).paidSearch?.move;
    for (const [brought, trips] of [[0, 0], [0, 7], [1, 1], [1, 90]]) expect(saved(brought, trips)).toEqual({ kind: 'reach', brought, trips });
    // Both things out: that search was over. One out without a trip under: it never was.
    for (const [brought, trips] of [[2, 2], [1, 0], [-1, 3], [0, -1], [.5, 2], [1, 1.5], ['1', 2], [1, null]]) expect(saved(brought, trips)).toBeUndefined();
  });

  it('brings a howl back on the note it had got to, with the heads that had turned', () => {
    const before = visit('townhall', 6);
    const pa = LOCATIONS.townhall.spots.findIndex(spot => spot.key === 'pa');
    const saved = (dead: unknown, heads: unknown) => resume(pay(before, pa, { kind: 'howl', dead, heads } as SearchMove)).paidSearch?.move;
    for (const [dead, heads] of [[0, 0], [2, 4], [1, 3]]) expect(saved(dead, heads)).toEqual({ kind: 'howl', dead, heads });
    // The last note dead or the last head turned: that search was over.
    for (const [dead, heads] of [[3, 0], [0, 5], [-1, 0], [0, -1], [.5, 0], ['1', 0], [1, null]]) expect(saved(dead, heads)).toBeUndefined();
    // Saved when the PA was still a circuit to repair: the half hour stands, the mic is there to take.
    const former = { kind: 'circuit', turns: 2, rotations: Array(16).fill(0).fill(1, 0, 2) } as const;
    expect(resume(pay(before, pa, former)).paidSearch?.move).toEqual(former);
  });

  it('brings a catch back with what the hand had taken and the times it had closed on nothing', () => {
    const before = visit('shed');
    const toolwall = LOCATIONS.shed.spots.findIndex(spot => spot.key === 'toolwall');
    const saved = (move: object) => resume(pay(before, toolwall, { kind: 'timing', ...move } as SearchMove)).paidSearch?.move;
    for (const [caught, empty] of [[1, 0], [0, 1], [0, 2], [1, 2]]) expect(saved({ caught, empty })).toEqual({ kind: 'timing', caught, empty });
    // Both taken or the third hand on nothing: that search was over. Neither: it had not begun.
    for (const [caught, empty] of [[2, 0], [0, 3], [1, 3], [0, 0], [-1, 1], [.5, 1], ['1', 0], [1, null], [1, undefined]]) expect(saved({ caught, empty })).toBeUndefined();
    // Saved when one hand closed on nothing ended the search: the first thing was already taken.
    expect(saved({})).toEqual({ kind: 'timing', caught: 1, empty: 0 });
  });

  it('brings a ring padlock back on digits it can have been rolled to, the Mayor’s on her own code', () => {
    const spotOf = (id: 'grocery' | 'townhall', key: string) => {
      const before = visit(id, 6);
      const lock = new RingLock(spotRng(before.seed, id, key, searchAttemptKey(before)), PUZZLE_CURVE[puzzleLevel(before)].rings, RING_CODES[key]);
      const index = LOCATIONS[id].spots.findIndex(spot => spot.key === key);
      return { lock, saved: (move: unknown) => resume(pay(before, index, move as SearchMove)).paidSearch?.move };
    };
    for (const { lock, saved } of [spotOf('grocery', 'batteries'), spotOf('townhall', 'sideboard')]) {
      const [a, b, c] = lock.digits as [number, number, number];
      const digits = [(a + 1) % 10, b, (c + 9) % 10];
      for (const clicks of [2, 4, 12]) expect(saved({ kind: 'rings', digits, clicks })).toEqual({ kind: 'rings', digits, clicks });
      for (const patch of [{ clicks: 1 }, { clicks: 3 }, { clicks: '2' }, { digits: [a + 10, b, c] }, { digits: [-1, b, c] }, { digits: [a, b] }, { digits: `${a}${b}${c}` }, { digits: null }]) {
        expect(saved({ kind: 'rings', digits, clicks: 2, ...patch })).toBeUndefined();
      }
    }
  });

  it('brings a key lock back with its pins where they were left, and starts over a save from the self-turning rings', () => {
    const before = visit('hardware');
    const shelves = LOCATIONS.hardware.spots.findIndex(spot => spot.key === 'shelves');
    const lock = new PinLock(spotRng(before.seed, 'hardware', 'shelves', searchAttemptKey(before)), PUZZLE_CURVE[0].pins);
    const saved = (move: unknown) => resume(pay(before, shelves, move as SearchMove)).paidSearch?.move;
    const { tell } = PUZZLE_CURVE[0].pins, cut = lock.cuts[lock.order[1]!]!;
    for (const [held, height, pushes] of [[0, tell, 1], [1, tell, 1], [1, (tell + cut) / 2, 6]]) expect(saved({ kind: 'pins', held, height, pushes })).toEqual({ kind: 'pins', held, height, pushes });
    // Every pin held: that search was over. Level with the edge: it would have held.
    for (const [held, height, pushes] of [[3, tell, 3], [1, cut, 3], [1, 0, 3], [1, tell, 0], [-1, tell, 1], [1, '0.2', 3], [1, null, 3], [1, tell, 1.5]]) expect(saved({ kind: 'pins', held, height, pushes })).toBeUndefined();
    for (const rings of [1, 3]) expect(saved({ kind: 'padlock', rings })).toEqual({ kind: 'start' });
  });

  it('brings the scales back with what was on them, and starts over a save from when weights were printed', () => {
    const before = visit('garage');
    const storeroom = LOCATIONS.garage.spots.findIndex(spot => spot.key === 'storeroom');
    const saved = (move: unknown) => resume(pay(before, storeroom, move as SearchMove)).paidSearch?.move;
    const move = { kind: 'scale', pan: [1], known: [1, 0], weighings: 3 };
    expect(saved(move)).toEqual(move);
    for (const weight of [0, 3]) expect(saved({ kind: 'scale', weight })).toEqual({ kind: 'start' });
    for (const patch of [{ pan: [4] }, { pan: null }, { known: [] }, { known: '10' }, { pan: [], known: ['length'] }, { pan: [], known: ['0'] }, { weighings: 1 }, { weighings: 2.5 }, { pan: [0, 1, 2], known: [0, 1, 2] }]) {
      expect(saved({ ...move, ...patch })).toBeUndefined();
    }
  });

  it('rejects stale, impossible and malformed progress without a refund or collateral damage', () => {
    const before = visit('hardware');
    const paid = pay(before, 1, { kind: 'start' });
    const { paidSearch: saved, ...charged } = paid;
    for (const patch of [
      { attempt: searchAttemptKey(paid) }, { hoursBefore: paid.hoursLeft }, { spot: -1 }, { spot: 42 },
      { move: null }, { move: { kind: 'other' } }, { move: { kind: 'padlock', rings: 4 } },
      { move: { kind: 'scale', weight: 300 } }, { move: { kind: 'reveal', found: false } },
      { move: { kind: 'records', album: -1, landed: true } }, { move: { kind: 'vachette', gates: 5, untimed: true } },
      { move: { kind: 'rummage', probed: [0,0], taken: [] } }, { move: { kind: 'rummage', probed: [0,1,2,3,4,5], taken: [] } },
      { move: { kind: 'circuit', turns: 4, rotations: [0] } }, { move: { kind: 'circuit', turns: 2, rotations: Array(9).fill(1) } },
    ]) expect(resume({ ...paid, paidSearch: { ...saved, ...patch } } as GameState)).toEqual(resume(charged));
    expect(resume({ ...paid, where: 'home', outing: null })).not.toHaveProperty('paidSearch');
    expect(resume({ ...paid, locations: { ...paid.locations, hardware: { ...paid.locations.hardware, searched: [1] } } }))
      .not.toHaveProperty('paidSearch');
  });
});
