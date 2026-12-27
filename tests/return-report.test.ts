import { describe, expect, it } from 'vitest';
import { NO_STOCK } from '../src/core/encounters';
import { markEpic } from '../src/core/epics';
import { arriveHome, leaveLocation, newCampaign, newGame, travelTo } from '../src/core/game';
import { repairEstimate, repairPlan } from '../src/core/repairs';
import { returnReport } from '../src/core/return-report';
import { serialize, deserialize } from '../src/core/save';
import { shellsOf } from '../src/core/shells';
import type { GameState, Result } from '../src/core/types';
import { affordableDevices, build } from '../src/core/yard';

function unwrap<T>(value: Result<T, unknown>) {
  if (!value.ok) throw Error(JSON.stringify(value.error));
  return value.value;
}
const reload = (game: GameState) => deserialize(serialize(game))!;
const room = unwrap(travelTo({ ...newCampaign(11), day: 2 }, 'garage', 120)).state;
const trip = { ...room.outing!, trunk: { wood: 5, scrap: 3, wire: 1, springs: 1, battery: 1 },
  parted: { ...NO_STOCK, scrap: 2 }, shells: 3, major: true };
const loaded = { ...room, encounter: null, outing: trip };
const road = unwrap(leaveLocation(loaded)).state;
const stopped = { ...road, outing: { ...trip, returnStop: { seconds: 4.2, metres: 18.3 } } };

describe('reading the boot before unloading', () => {
  it.each([false,true])('predicts the same stock as unloading exactly once, moped %s', bike => {
    const start = bike ? markEpic(stopped, 'loaded') : stopped;
    const before = serialize(start);
    const report = returnReport(start)!;
    expect(serialize(start)).toBe(before);
    expect(report.brought).toEqual(bike ? { wood: 2, scrap: 1, wire: 0, springs: 0, battery: 0 } : trip.trunk);
    expect(report.displaced).toEqual(bike ? { wood: 3, scrap: 2, wire: 1, springs: 1, battery: 1 } : undefined);
    expect(report.lost).toEqual(trip.parted);
    expect(report.shells).toBe(shellsOf(room) + 3);
    const next = reload(reload(start));
    expect(next.outing).toEqual(start.outing);
    expect(next.inventory).toEqual(room.inventory);
    expect(returnReport(next)).toEqual(report);
    const home = unwrap(arriveHome(next)).state;
    expect(home.inventory).toEqual(report.stock);
    expect(shellsOf(home)).toBe(report.shells);
    expect(home.hoursLeft).toBe(start.hoursLeft);
    expect(home.outing).toBeNull();
    expect(arriveHome(home).ok).toBe(false);
    expect(returnReport(home)).toBeUndefined();
  });

  it('budgets materials and daylight for work before suggesting another defense', () => {
    const start = { ...stopped, inventory: NO_STOCK, hoursLeft: .75,
      yard: { ...stopped.yard, houseHp: 88 } };
    const plan = returnReport(start)!;
    expect(plan.unlocked.map(site => site.key)).toEqual(['house']);
    expect(returnReport({ ...start, hoursLeft: .49 })?.unlocked).toEqual([]);
    expect(returnReport({ ...start, inventory: trip.trunk })?.unlocked).toEqual([]);
    expect(plan.buildable).toContain('log');
    expect(plan.repairs?.after).toEqual({ hours: .25, buildable: ['fence'] });
    const home = unwrap(arriveHome(start)).state;
    const repaired = unwrap(repairPlan(home, repairEstimate(home.yard).actions));
    expect(plan.repairs?.after?.buildable).toEqual(affordableDevices(repaired.inventory, NO_STOCK, repaired.hoursLeft));
    const short = { ...markEpic(start,'loaded'), hoursLeft: .25, yard: { ...start.yard, houseHp: 70 } };
    expect(returnReport(short)?.repairs).toMatchObject({ missing: { wood: 2, scrap: 1 }, late: .75, after: null });
  });

  it('accounts for a trap the returning wagon will hit without breaking it early', () => {
    const site = unwrap(build(newCampaign(11), 'log', 17, 11));
    const before = { ...stopped, yard: site.yard };
    const report = returnReport(before)!;
    expect(before.yard.devices.at(-1)?.broken).toBe(false);
    const home = unwrap(arriveHome(before)).state;
    expect(home.yard.devices.at(-1)?.broken).toBe(true);
    expect(report.repairs?.hours).toBe(repairEstimate(home.yard).hours);
    expect(report.repairs?.hours).toBeGreaterThan(0);
  });

  it.each(['stranger', 'grudge', 'owes'] as const)('remembers only a real change when driving away from a %s', standing => {
    const visit = unwrap(travelTo({ ...newGame(1), totals: { kills: 0, triggers: 0, searches: 1 } }, 'hardware')).state;
    if (visit.encounter?.kind !== 'dispute') throw Error('missing rival');
    const rival = visit.encounter.rival;
    const departure = unwrap(leaveLocation({ ...visit, people: { [rival]: { met: 2, standing, fought: false } } }));
    const saved = reload(departure.state);
    expect(saved.outing?.returnFavor).toEqual(standing === 'owes' ? undefined : departure.forfeit?.standing);
    expect(saved.people[rival]?.met).toBe(3);
    expect(saved.people[rival]?.standing).toBe(standing === 'grudge' ? 'stranger' : 'owes');
    const corrupt = { ...saved, outing: { ...saved.outing!, returnFavor: { rival, before: 'owes', after: 'grudge' } as const } };
    expect(reload(corrupt).outing).not.toHaveProperty('returnFavor');
  });

  it('discards stale and malformed parked views while preserving the trip and pending roadblocks', () => {
    for (const invalid of [{ seconds: -1, metres: 7 }, { seconds: 91, metres: 7 }, { seconds: 3, metres: 1e9 }]) {
      const after = reload({ ...road, outing: { ...trip, returnStop: invalid } });
      expect(after.outing).toEqual(trip);
    }
    expect(reload({ ...loaded, outing: stopped.outing }).outing).not.toHaveProperty('returnStop');
    const blocked = unwrap(leaveLocation({ ...loaded, outing: { ...trip, major: false } })).state;
    expect(blocked.encounter?.kind).toBe('ambush');
    const after = reload({ ...blocked, outing: stopped.outing });
    expect(after.outing).not.toHaveProperty('returnStop');
    expect(after.encounter).toEqual(blocked.encounter);
    expect(returnReport(after)).toBeUndefined();
  });
});
