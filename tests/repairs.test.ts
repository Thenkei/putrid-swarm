import { describe, expect, it } from 'vitest';
import { BARRICADE, DEVICES, HOUSE_MAX_HP } from '../src/core/data/devices';
import { newCampaign, startNextDay } from '../src/core/game';
import { ENTRIES } from '../src/core/map';
import { auditRoutes } from '../src/core/pathing';
import { healthAt, repairEstimate, repairPlan, repairSites, repairStep, type RepairKey } from '../src/core/repairs';
import { DEVICE_TYPE_IDS, RESOURCE_IDS, SECTOR_IDS, type GameState, type Result } from '../src/core/types';
import { build, fenceCells, repairAll, repairBarricade, repairDevice, repairHouse } from '../src/core/yard';

function unwrap<T>(result: Result<T, unknown>) {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}
function damaged(): GameState {
  const state = structuredClone(newCampaign(47));
  const devices = DEVICE_TYPE_IDS.map((type, i) => ({
    type, x: i + 2, y: 16, id: i + 1, facing: 0 as const, builtDay: 1,
    broken: i !== 1, hp: i === 1 ? DEVICES[type].maxHp - 1 : 0,
  }));
  return { ...state, day: 2, inventory: { wood: 30, scrap: 25, springs: 10, wire: 10, battery: 5 },
    yard: { ...state.yard, houseHp: 97, devices, nextDeviceId: devices.length + 1,
      barricades: { portail: { level: 0, hp: 0 }, arriere: { level: 1, hp: 268 },
        grange: { level: 1, hp: 7 }, verger: { level: 0, hp: 159 } } } };
}

describe('repair survey', () => {
  it('lists only damaged sites, starting with full breaches and wrecks', () => {
    expect(repairSites(newCampaign(1).yard)).toEqual([]);
    const base = damaged();
    const sites = repairSites(base.yard);
    expect(sites).toHaveLength(12);
    expect(sites[0]!.key).toBe('portail');
    expect(sites.map(s => s.type).filter(Boolean).sort()).toEqual([...DEVICE_TYPE_IDS].sort());
    expect(sites.find(s => s.key === 2)).toMatchObject({ hp: DEVICES[DEVICE_TYPE_IDS[1]].maxHp - 1 });
  });
  it('quotes the real cost and duration of a click for all four doors, house and all seven defenses', () => {
    const base = damaged();
    for (const site of repairSites(base.yard)) {
      const after = unwrap(repairStep(base, site.key));
      expect(after.hoursLeft).toBeCloseTo(base.hoursLeft - site.hours);
      for (const id of RESOURCE_IDS) expect(base.inventory[id] - after.inventory[id]).toBe(site.cost[id] ?? 0);
      expect(healthAt(after.yard, site.key)).toBeGreaterThan(site.hp);
      expect(healthAt(after.yard, site.key)).toBeLessThanOrEqual(site.max);
    }
  });
  it('does the same work as manual clicks, including partial last planks and house patches', () => {
    const base = damaged();
    const list: RepairKey[] = ['portail', 2, 'arriere', 'portail', 'house'];
    const copy = structuredClone(base);
    const preview = unwrap(repairPlan(base, list));
    let manual = unwrap(repairBarricade(base, 'portail'));
    manual = unwrap(repairDevice(manual, 2));
    manual = unwrap(repairBarricade(manual, 'arriere'));
    manual = unwrap(repairBarricade(manual, 'portail'));
    manual = unwrap(repairHouse(manual));
    expect(preview).toEqual(manual);
    expect(base).toEqual(copy);
    expect(preview.yard.houseHp).toBe(HOUSE_MAX_HP);
    expect(preview.yard.barricades.arriere).toEqual({ level: 1, hp: BARRICADE.maxHp[1] });
    expect(preview.yard.barricades.portail.hp).toBe(80);
    expect(repairSites(preview.yard)).toHaveLength(9);
    expect(unwrap(repairPlan(base, list.filter(step => step !== 2))).yard.devices).toEqual(base.yard.devices);
    expect(unwrap(repairPlan(base, []))).toBe(base);
  });
  it('budgets an entire yard with partial last planks and still-working defenses for the map and notebook', () => {
    const base = damaged();
    const bill = repairEstimate(base.yard);
    const plan = repairPlan(base, [
      ...Array<RepairKey>(4).fill('portail'), 'arriere', ...Array<RepairKey>(7).fill('grange'), 'verger', 'house',
      ...base.yard.devices.map(d => d.id),
    ]);
    const result = unwrap(plan);
    expect(bill.hours).toBeCloseTo(base.hoursLeft - result.hoursLeft);
    for (const id of RESOURCE_IDS) expect(bill.cost[id] ?? 0).toBe(base.inventory[id] - result.inventory[id]);
    expect(unwrap(repairPlan(base, bill.actions))).toEqual(result);
    expect(repairEstimate(result.yard)).toEqual({ hours: 0, cost: {}, blocked: 0, actions: [] });
  });
  it('can give the last plank to a door instead of the oldest fence without spending on a refused plan', () => {
    const base = damaged();
    const state = { ...base, inventory: { ...base.inventory, wood: 1 } };
    expect(unwrap(repairPlan(state, ['verger'])).yard.barricades.verger.hp).toBe(160);
    expect(repairPlan(state, [1, 'verger'])).toMatchObject({ ok: false, error: { code: 'cannot_afford', missing: { wood: 1 } } });
    expect(healthAt(state.yard, 1)).toBe(0);
    expect(state.inventory.wood).toBe(1);
    expect(repairPlan(state, ['verger', 'verger'])).toMatchObject({ ok: false, error: { code: 'nothing_to_repair' } });
  });
  it('refuses late work and cannot spend during a chapter or before the morning is accepted', () => {
    const base = damaged();
    expect(repairPlan({ ...base, hoursLeft: .49 }, ['portail', 'arriere'])).toMatchObject({ ok: false, error: { code: 'no_time' } });
    expect(unwrap(repairPlan({ ...base, hoursLeft: .5 }, ['portail', 'arriere'])).hoursLeft).toBe(0);
    const morning = { ...base, phase: 'morning' as const, day: 1, hoursLeft: 0 };
    expect(repairPlan(morning, ['house'])).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
    expect(unwrap(repairPlan(startNextDay(morning), ['house'])).yard.houseHp).toBe(100);
    expect(morning.yard.houseHp).toBe(97);
    expect(repairPlan({ ...base, where: 'garage' }, ['house'])).toMatchObject({ ok: false, error: { code: 'not_home' } });
  });
  it('rejects closing the last gap, manually and in both batches, but still fixes other pieces', () => {
    const base = damaged();
    let state: GameState = { ...base, inventory: { ...base.inventory, wood: 50 }, yard: { ...base.yard, devices: [] } };
    for (let x = 7; x <= 14; x++) for (let y = 7; y <= 14; y++) {
      if (x !== 7 && x !== 14 && y !== 7 && y !== 14) continue;
      if (x === 14 && y === 12) continue;
      const result = build(state, 'fence', x, y);
      if (result.ok) state = result.value;
    }
    const gap = state.yard.devices.find(d => d.x === 7 && d.y === 10)!;
    const breakAt = (id: number) => {
      state = { ...state, yard: { ...state.yard,
        devices: state.yard.devices.map(d => d.id === id ? { ...d, hp: 0, broken: true } : d) } };
    };
    breakAt(gap.id);
    state = unwrap(build(state, 'fence', 14, 12));
    state = unwrap(build(state, 'spikes', 5, 16));
    const spikes = state.yard.devices.at(-1)!;
    breakAt(spikes.id);
    const blocked = { ok: false, error: { code: 'seals_routes', sectors: SECTOR_IDS } };
    expect(repairDevice(state, gap.id)).toEqual(blocked);
    expect(repairPlan(state, [spikes.id, gap.id])).toEqual(blocked);
    const batch = unwrap(repairAll(state));
    expect(batch.left).toBe(1);
    expect(repairEstimate(state.yard).blocked).toBe(1);
    expect(batch.state).toEqual(unwrap(repairDevice(state, spikes.id)));
    expect(auditRoutes(fenceCells(batch.state.yard.devices), ENTRIES).sealed).toEqual([]);
  });
});
