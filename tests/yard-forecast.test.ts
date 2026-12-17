import { describe, expect, it } from 'vitest';
import { DEVICES } from '../src/core/data/devices';
import { newGame } from '../src/core/game';
import { idx } from '../src/core/map';
import { walkingDoor } from '../src/core/pathing';
import { SECTOR_IDS, type DeviceInstance, type DeviceTypeId } from '../src/core/types';
import { build, dismantle, repairAll, repairDevice } from '../src/core/yard';
import { coversRoute, yardForecast } from '../src/core/yard-forecast';

function piece(id: number, type: DeviceTypeId, x: number, y: number, broken = false): DeviceInstance {
  return { id, type, x, y, hp: broken ? 0 : DEVICES[type].maxHp, broken, facing: 0 };
}

function yard(...devices: DeviceInstance[]) {
  const game = newGame(11);
  return { ...game, yard: { ...game.yard, devices, nextDeviceId: 10 } };
}

describe('the yard work preview', () => {
  it('uses the same threshold for a change of destination as the walkers', () => {
    const fields = { portail: Float32Array.of(27, 28), grange: Float32Array.of(20, 20),
      arriere: Float32Array.of(35, 35), verger: Float32Array.of(26, 26) };
    expect(walkingDoor(fields, 'portail', 0)).toBe('portail');
    expect(walkingDoor(fields, 'portail', 1)).toBe('grange');
  });

  it('counts diagonal reach once per door but only direct footfall for a barrier', () => {
    const base = yardForecast([]);
    expect(base.traffic.has(idx(5, 2))).toBe(false);
    expect(coversRoute(piece(1, 'spikes', 5, 2), base)).toBe(true);
    expect(coversRoute(piece(1, 'barrier', 5, 2), base)).toBe(false);
    const preview = yardForecast([piece(1, 'spikes', 5, 2)], base);
    expect(preview.routes).toBe(base.routes);
    expect(preview.cover).toEqual({ portail: 0, grange: 0, arriere: 1, verger: 0 });
    expect(base.cover.arriere).toBe(0);
  });

  it('shows the trap a new palisade will bypass, then restores it on removal', () => {
    const game = yard(piece(1, 'spikes', 8, 3));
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
    const game = yard(piece(1, 'spikes', 8, 3, true), piece(2, 'fence', 7, 2, true));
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
