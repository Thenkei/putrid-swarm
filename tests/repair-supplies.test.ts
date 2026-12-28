import { describe, expect, it } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { markEpic } from '../src/core/epics';
import { arriveHome, leaveLocation, newGame, searchSpot, travelTo } from '../src/core/game';
import { VICE_ATTEMPT_DAY } from '../src/core/garage-vice';
import { repairNeed, repairSupplies } from '../src/core/repair-supplies';
import { makeNoise } from '../src/core/street-noise';
import type { Cost, GameState, LocationId, Result } from '../src/core/types';
import { reachableNotes } from '../src/scenes/outing-notes';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}
const trip = (s: GameState, place: LocationId) => unwrap(travelTo(s, place)).state;
const need = (missing: Cost) => ({ missing, hours: .5, home: 3 });
const game = newGame(1);
const home: GameState = { ...game, inventory: { ...game.inventory, wood: 0, scrap: 0 },
  yard: { ...game.yard, houseHp: 84 },
  locations: { ...game.locations, shed: { ...game.locations.shed, searched: [2, 4] } } };

describe('materials for the repair survey', () => {
  it('finds a complete haul at one address without rolling the campaign or disclosing a future lot', () => {
    const before = structuredClone(home);
    expect(repairNeed(home)).toMatchObject({ missing: { wood: 4, scrap: 2 }, hours: 1 });
    const advice = repairSupplies(home);
    expect(advice).toMatchObject({ place: 'hardware', spots: [0, 3], low: 6, high: 6 });
    expect(reachableNotes(home).find(n => n.tag === 'supplies')).toMatchObject({ place: 'hardware' });
    expect(home).toEqual(before);
    expect(repairSupplies({ ...home, rng: 99 })).toEqual(advice);
    expect(repairSupplies(game)).toBeNull();
  });

  it('allows the exact deadline, preferring the nearer partial haul if the entire trip would cost the repair window', () => {
    expect(repairSupplies({ ...home, hoursLeft: 3.5 })).toMatchObject({ home: 1, place: 'hardware' });
    expect(repairSupplies({ ...home, hoursLeft: 3.25 })).toMatchObject({ place: 'shed', spots: [0] });
    expect(repairSupplies({ ...home, hoursLeft: .75 })).toBeNull();
    const shop = trip(home, 'hardware');
    expect(repairSupplies({ ...shop, hoursLeft: 2.75, outing: { ...shop.outing!, yardMinutes: 90 } }))
      .toMatchObject({ spots: [0], home: 1.5 });
    expect(repairSupplies(makeNoise(shop, 100))).toBeNull();
  });

  it('omits hidden parcels, the garage lift and disputed goods', () => {
    const shed = trip(game, 'shed');
    expect(repairSupplies(shed, need({ battery: 1 }))).toBeNull();
    const directory = LOCATIONS.post.spots.findIndex(spot => spot.key === 'minitel');
    const post = { ...shed.locations.post, searched: [directory] };
    expect(repairSupplies({ ...shed, locations: { ...shed.locations, post } }, need({ battery: 1 }))?.spots).toEqual([5]);
    const garage = trip(game, 'garage');
    const emptied = { ...garage.locations.garage, searched: [0,1,2,3,4] };
    expect(repairSupplies({ ...garage, locations: { ...garage.locations, garage: emptied } }, need({ springs: 1 }))).toBeNull();
    const first = unwrap(searchSpot(trip(game, 'hardware'), 0)).state;
    const back = trip(unwrap(arriveHome(unwrap(leaveLocation(first)).state)).state, 'hardware');
    expect(back.encounter).toMatchObject({ kind: 'dispute', spot: 2 });
    expect(repairSupplies(back, need({ springs: 1 }))).toBeNull();
  });

  it('uses the wire receipt even after noise ends searches and never advertises the emptied bin', () => {
    const hardware = { ...game.locations.hardware, searched: [2], looted: [2] };
    const start: GameState = { ...game, hoursLeft: 1.5, springReceipt: 'left', locations: { ...game.locations, hardware, shed: { ...game.locations.shed, searched: [1,3] } } };
    expect(repairSupplies(start, need({ wire: 2 }))).toMatchObject({ place: 'hardware', spots: [2], high: 1 });
    const shop = makeNoise(trip(start, 'hardware'), 100);
    expect(repairSupplies(shop, need({ wire: 2 }))).toMatchObject({ spots: [2], high: 1, home: 0 });
    expect(repairSupplies(shop, need({ springs: 1 }))).toBeNull();
    expect(repairSupplies({ ...shop, springReceipt: 'held' }, need({ wire: 1 }))).toBeNull();
  });

  it('allows the opened vice at closing time without counting its missing battery', () => {
    const start = { ...game, day: 2, hoursLeft: 1, flags: { [VICE_ATTEMPT_DAY]: 1, 'met:mechanic:2': 1 } };
    expect(repairSupplies(start, need({ springs: 3 }))).toMatchObject({ place: 'garage', spots: [0], low: 3 });
    const garage = trip(start, 'garage');
    expect(repairSupplies(garage, need({ battery: 1 }))).toBeNull();
    expect(repairSupplies(garage, need({ springs: 4 }))).toMatchObject({ spots: [0], low: 3, high: 4 });
  });

  it('rounds combined moped loads, then agrees with actual delivery after a changed cargo', () => {
    const shop = markEpic(trip(home, 'hardware'), 'loaded');
    const packed = (battery: number) => ({ ...shop, outing: { ...shop.outing!, trunk: { ...shop.outing!.trunk, wood: 7, scrap: 4, battery } } });
    expect(repairSupplies(packed(0), need({ battery: 1 }))).toBeNull();
    expect(repairSupplies(packed(1), need({ battery: 1 }))?.spots).toEqual([4]);
    expect(repairNeed(packed(1)).missing).toEqual({ wood: 1 });
    const road = { ...packed(1), where: 'road' as const, hoursLeft: 1.5 };
    const delivered = unwrap(arriveHome(road)).state;
    expect(delivered.inventory.wood).toBe(3);
    expect(repairNeed(road)).toEqual(repairNeed(delivered));
  });
});
