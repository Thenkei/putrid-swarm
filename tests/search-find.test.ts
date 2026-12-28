import { describe, expect, it } from 'vitest';
import { LOCATIONS } from '../src/core/data/locations';
import { epicFlag, markEpic, mopedGain } from '../src/core/epics';
import { newGame, travelTo } from '../src/core/game';
import { practiceFind, searchFind } from '../src/core/search-find';
import type { Cost, GameState } from '../src/core/types';
import { gain } from '../src/core/yard';

const trip = travelTo(newGame(11), 'hardware');
if (!trip.ok) throw new Error('hardware shop unreachable');
const shop = trip.value.state;
const broken = { ...shop, inventory: { ...shop.inventory, wood: 0 }, yard: { ...shop.yard, houseHp: 84 } };

function collect(state: GameState, cost: Cost, shells = 0) {
  const boot = state.outing!;
  const trunk = gain(boot.trunk, cost);
  const next = { ...state, outing: { ...boot, trunk, shells: (boot.shells ?? 0) + shells } };
  const kept = epicFlag(state, 'loaded') ? mopedGain(boot.trunk, trunk) : cost;
  return { next, find: searchFind(state, next, kept, shells) };
}

describe('what Hugo recognises in the boot', () => {
  it('favours a needed part over a larger lot and recognises the exact repair deadline', () => {
    const before = { ...broken, hoursLeft: LOCATIONS.hardware.travelHours + 1 };
    const start = collect(before, { wood: 2, scrap: 5 });
    expect(start.find).toEqual({ item: 'wood', thought: 'short' });
    expect(collect(start.next, { wood: 2 }).find?.thought).toBe('repairs');
    expect(collect({ ...start.next, hoursLeft: before.hoursLeft - 1 / 60 }, { wood: 2 }).find?.thought).toBe('late');
    expect(collect(shop, { wood: 2, scrap: 5 }).find).toEqual({ item: 'scrap' });
  });

  it('credits the pair beside the moped only when the second half reaches the boot', () => {
    const loaded = markEpic({ ...broken, inventory: { ...broken.inventory, wood: 3 } }, 'loaded');
    const odd = collect(loaded, { wood: 1 });
    expect(odd.find).toBeNull();
    expect(collect(odd.next, { wood: 1 }).find).toEqual({ item: 'wood', thought: 'repairs' });
    expect(collect(loaded, { wood: 1, springs: 2 }).find).toEqual({ item: 'springs' });
  });

  it('counts battery stock and shells already stowed on this trip', () => {
    const empty = { ...shop, inventory: { ...shop.inventory, battery: 0 }, shells: 0 };
    const first = collect(empty, { battery: 1, springs: 3 });
    expect(first.find).toEqual({ item: 'battery', thought: 'battery' });
    expect(collect(first.next, { battery: 1, springs: 3 }).find).toEqual({ item: 'springs' });
    const rounds = collect(first.next, { scrap: 4 }, 2);
    expect(rounds.find).toEqual({ item: 'shells', thought: 'shells' });
    expect(collect(rounds.next, { scrap: 4 }, 2).find).toEqual({ item: 'scrap' });
  });

  it('never invents practice cargo, including a split box with a rounded-down item', () => {
    expect(practiceFind({ key: 'test', x: 0, y: 0, loot: { wire: [1, 1], springs: [2, 4] } }, false)).toBe('springs');
    expect(practiceFind(LOCATIONS.hardware.spots[5]!, true)).toBeUndefined();
    expect(practiceFind(LOCATIONS.hardware.spots[4]!, true)).toBe('shells');
  });
});
