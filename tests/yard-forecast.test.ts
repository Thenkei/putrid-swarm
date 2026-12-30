import { describe, expect, it } from 'vitest';
import { DEVICES } from '../src/core/data/devices';
import { newGame } from '../src/core/game';
import { ENTRIES, SPAWN_CELLS, idx } from '../src/core/map';
import { NightSim } from '../src/core/night';
import { walkingDoor } from '../src/core/pathing';
import { SECTOR_IDS, type DeviceInstance, type DeviceTypeId } from '../src/core/types';
import { build, dismantle, repairAll, repairDevice } from '../src/core/yard';
import { YardDrill } from '../src/core/yard-drill';
import { approachFrom, coversRoute, routeCoverage, yardForecast } from '../src/core/yard-forecast';

function piece(id: number, type: DeviceTypeId, x: number, y: number, broken = false): DeviceInstance {
  return { id, type, x, y, hp: broken ? 0 : DEVICES[type].maxHp, broken, facing: 0 };
}

function yard(...devices: DeviceInstance[]) {
  const game = newGame(11);
  return { ...game, yard: { ...game.yard, devices, nextDeviceId: 10 } };
}

describe('trails from a reported hedge', () => {
  it('shows all the doors the night can actually select, including both flanks', () => {
    const { yard } = newGame(11);
    const sim = new NightSim(7, yard, 73);
    for (const sector of SECTOR_IDS) {
      for (const type of ['shambler', 'runner', 'dog', 'brute', 'deer', 'boar'] as const) {
        const path = approachFrom(yard, { sector, type });
        const targets = new Set(Array.from({ length: 64 }, () => sim['spawn'](type, sector, false).target));
        expect(new Set(path.doors)).toEqual(targets);
        const key = ({ x, y }: { x: number; y: number }) => idx(x, y);
        expect(new Set(path.routes.map(route => key(route.at(-1)!)))).toEqual(new Set(path.doors.map(door => key(ENTRIES[door]))));
        for (const route of path.routes) expect(SPAWN_CELLS[sector]).toContainEqual(route[0]);
        for (const { x, y } of SPAWN_CELLS[sector]) expect(path.traffic.has(idx(x, y))).toBe(true);
      }
    }
  });

  it('redirects prowlers even before a new trap can catch them, and releases the flank when broken', () => {
    const game = newGame(11);
    const trail = { sector: 'grange', type: 'dog' } as const;
    const before = approachFrom(game.yard, trail);
    expect(before.doors).toEqual(['arriere', 'verger']);
    const built = build(game, 'spikes', 10, 5);
    if (!built.ok) throw Error(built.error.code);
    const next = approachFrom(built.value.yard, trail);
    expect(next.doors).toEqual(['verger']);
    expect(next.routes).not.toEqual(before.routes);
    const damaged = { ...built.value.yard, devices: [...game.yard.devices, piece(12, 'spikes', 10, 5, true)] };
    expect(approachFrom(damaged, trail)).toEqual(before);
    const fixed = repairDevice({ ...game, yard: damaged }, 12);
    if (!fixed.ok) throw Error(fixed.error.code);
    expect(approachFrom(fixed.value.yard, trail)).toEqual(next);
  });

  it('distinguishes costly crossings from a walking detour and counts each trap once', () => {
    const fence = Array.from({ length: 14 }, (_, i) => piece(i + 1, 'fence', 3 + i, 7));
    const game = yard(...fence, piece(15, 'spikes', 11, 5), piece(16, 'spikes', 11, 4, true));
    const trail = (type: 'shambler' | 'boar' | 'deer') => approachFrom(game.yard, { sector: 'arriere', type });
    expect(trail('shambler').traffic.has(idx(11, 7))).toBe(false);
    for (const type of ['boar', 'deer'] as const) {
      const path = trail(type);
      expect(path.traffic.has(idx(11, 7))).toBe(true);
      expect(path.cover).toBe(1);
    }
  });
});

describe('the yard work preview', () => {
  it('uses the same threshold for a change of destination as the walkers', () => {
    const fields = { portail: Float32Array.of(27, 28), grange: Float32Array.of(20, 20),
      arriere: Float32Array.of(35, 35), verger: Float32Array.of(26, 26) };
    expect(walkingDoor(fields, 'portail', 0)).toBe('portail');
    expect(walkingDoor(fields, 'portail', 1)).toBe('grange');
  });

  it('does not count a horn sealed behind a palisade until a way opens back up', () => {
    const horn = piece(1, 'horn', 6, 10);
    const walls = [piece(2,'fence',5,10),piece(3,'fence',7,10),piece(4,'fence',6,9),piece(5,'fence',6,11)];
    const sealed = yardForecast([horn, ...walls]);
    expect(routeCoverage(horn, sealed)).toBe('blocked');
    expect(routeCoverage(horn, sealed.byDoor.grange)).toBe('distant');
    expect(new YardDrill(yard(horn,...walls).yard, 'portail').blockedHorns.has(horn.id)).toBe(true);
    expect(sealed.cover).toEqual({portail:0,grange:0,arriere:0,verger:0});
    const trail = {sector:'portail',type:'shambler',approach:'file'} as const;
    expect(approachFrom(yard(horn,...walls).yard, trail).cover).toBe(0);
    const open = [horn, ...walls.slice(0,3)];
    expect(yardForecast(open, sealed).cover.portail).toBe(1);
    expect(approachFrom(yard(...open).yard, trail).cover).toBe(1);
  });

  it('requires a direct step on spikes and barriers, even beside a diagonal', () => {
    const base = yardForecast([]);
    // A walker steps from (5,1) to (6,2), grazing the corner of (5,2).
    expect(base.diagonals.has(idx(5, 1))).toBe(true);
    expect(base.traffic.has(idx(5, 2))).toBe(false);
    expect(coversRoute(piece(1, 'net', 5, 2), base)).toBe(true);
    for (const type of ['spikes', 'barrier'] as const) {
      expect(coversRoute(piece(1, type, 5, 2), base)).toBe(false);
      expect(coversRoute(piece(1, type, 6, 2), base)).toBe(true);
    }
    // Two paths cross the same board. That still counts as a single defense.
    expect(base.byDoor.arriere.traffic.get(idx(7, 3))).toBeGreaterThan(1);
    const preview = yardForecast([piece(1, 'spikes', 5, 2), piece(2, 'spikes', 7, 3)], base);
    expect(preview.routes).toBe(base.routes);
    expect(preview.cover).toEqual({ portail: 0, grange: 0, arriere: 1, verger: 0 });
    expect(base.cover.arriere).toBe(0);
  });

  it('shows the trap a new palisade will bypass, then restores it on removal', () => {
    const game = yard(piece(1, 'spikes', 7, 3));
    const base = yardForecast(game.yard.devices);
    const placed = build(game, 'fence', 7, 2);
    if (!placed.ok) throw Error(placed.error.code);
    const after = yardForecast(placed.value.yard.devices, base);
    expect([base.cover.arriere, after.cover.arriere]).toEqual([1, 0]);
    expect(after.routes).not.toEqual(base.routes);
    const removed = dismantle(placed.value, 10);
    if (!removed.ok) throw Error(removed.error.code);
    expect(yardForecast(removed.value.yard.devices, after)).toEqual(base);
  });

  it('does not count a broken trap or divert a route around a broken fence', () => {
    const game = yard(piece(1, 'spikes', 7, 3, true), piece(2, 'fence', 7, 2, true));
    const base = yardForecast(game.yard.devices);
    expect(base).toEqual(yardForecast([]));
    const repair = repairDevice(game, 1);
    if (!repair.ok) throw Error(repair.error.code);
    const first = yardForecast(repair.value.yard.devices, base);
    expect(first.cover.arriere).toBe(1);
    const rest = repairAll(repair.value);
    if (!rest.ok) throw Error(rest.error.code);
    const last = yardForecast(rest.value.state.yard.devices, first);
    expect(last.cover.arriere).toBe(0);
    expect(last.routes).not.toEqual(first.routes);
  });

  it('attributes every step to exactly one door even when paths overlap', () => {
    const f = yardForecast([piece(1, 'horn', 10, 6), piece(2, 'fence', 7, 2)]);
    expect(Object.values(f.cover).filter(n => n === 1).length).toBeGreaterThanOrEqual(3);
    for (const [cell, traffic] of f.traffic) {
      expect(SECTOR_IDS.reduce((sum, id) => sum + (f.byDoor[id].traffic.get(cell) ?? 0), 0)).toBe(traffic);
    }
  });
});
