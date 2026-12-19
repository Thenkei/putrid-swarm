import { describe, expect, it } from 'vitest';
import { concludeNight, newCampaign, startNextDay } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { trackCell } from '../src/core/night-tracks';
import { deserialize, serialize } from '../src/core/save';
import type { DeviceInstance, GameState, NightReport } from '../src/core/types';
import { brokenAtDawn, deviceLoss, deviceTrace, silentTraps } from '../src/core/yard';

// The boar must cross the log before it can hit the fence. The first
// broken device on the work list was already out of order before dusk.
function play() {
  const start = newCampaign(11);
  const piece = (id: number, x: number, y: number, type: 'log' | 'fence'): DeviceInstance =>
    ({ id, type, x, y, facing: 0, hp: 1, broken: false });
  const devices = [
    { ...piece(1, 5, 5, 'fence'), broken: true, hp: 0 },
    ...Array.from({ length: 9 }, (_, i) => piece(30 + i, 6 + i, 18, 'fence')),
    piece(41, 10, 19, 'log'),
  ];
  const yard = { ...start.yard, devices, nextDeviceId: 42 };
  const group = { sector: 'portail', type: 'boar', approach: 'file', count: 1, every: 1.65, delay: 0 } as const;
  const sim = new NightSim({ breath: 0, hold: 0, dawn: 55, waves: [{ groups: [group] }] }, yard, 0);
  let first: NightReport | undefined;
  for (let i = 0; i < 5000 && sim.outcome === 'ongoing'; i++) {
    sim.step(1 / 60);
    if (!first && sim.drainEvents().some(e => e.type === 'device_broken')) first = sim.report();
  }
  return { first, dawn: concludeNight({ ...start, yard, phase: 'night' }, sim) };
}

const { first, dawn } = play();
const report = dawn.lastNight!;
const losses = report.deviceLosses!;
const reload = (patch: Record<string, unknown> = {}) =>
  deserialize(JSON.stringify({ ...dawn, lastNight: { ...report, ...patch } }))!;
const ids = (state: GameState) => brokenAtDawn(state).map(d => d.id);

describe('the devices on the morning sheet', () => {
  it('keeps the first failure snapshot, then orders the new losses by impact', () => {
    expect(first?.deviceLosses).toHaveLength(1);
    expect(report.devicesBroken).toBe(2);
    expect(losses).toMatchObject([
      { deviceId: 41, enemy: 'boar', cause: 'trample' },
      { deviceId: 34, enemy: 'boar', cause: 'attack' },
    ]);
    const restored = deserialize(serialize(dawn))!;
    expect(ids(restored)).toEqual([41, 34]);
    expect(silentTraps(restored)).toEqual([]);
    const log = brokenAtDawn(restored)[0]!;
    const mark = deviceTrace(restored, log)!;
    expect(mark.track.type).toBe('boar');
    expect(trackCell(mark.track.cells[mark.step]!)).toEqual({ x: log.x, y: log.y });
    const day = startNextDay(restored);
    expect(ids(day)).toEqual([]);
    expect(deviceTrace(day, log)).toEqual(mark);
    expect(deviceLoss(day, log)).toEqual(losses[0]);
  });

  it('only links a legacy count if it identifies the entire set of broken pieces', () => {
    const old = reload({ deviceLosses: undefined });
    expect(ids(old)).toEqual([]);
    expect(old.lastNight?.devicesBroken).toBe(2);
    expect(ids({ ...old, yard: { ...old.yard, devices: old.yard.devices.slice(1) } })).toEqual([34, 41]);
  });

  it('drops ambiguous or invalid references without dropping the morning', () => {
    for (const deviceLosses of [null, [], [losses[0]], [losses[0], losses[0]], ...[
      { cause: 'rain' }, { enemy: 'wolf' }, { deviceId: -1 },
    ].map(patch => [{ ...losses[0], ...patch }, losses[1]])]) {
      const morning = reload({ deviceLosses });
      expect(morning.lastNight?.deviceLosses).toBeUndefined();
      expect(ids(morning)).toEqual([]);
      expect(morning.lastNight?.devicesBroken).toBe(2);
    }
  });

  it('loses only the footprints when the track or its step cannot be trusted', () => {
    for (const morning of [
      reload({ tracks: undefined }),
      reload({ tracks: [{ ...report.tracks![0], type: 'runner' }] }),
      reload({ deviceLosses: [{ ...losses[0], trace: { index: 0, step: 9999 } }, losses[1]] }),
    ]) {
      const log = brokenAtDawn(morning)[0]!;
      expect(deviceLoss(morning, log)).toEqual({ deviceId: 41, enemy: 'boar', cause: 'trample' });
      expect(deviceTrace(morning, log)).toBeUndefined();
    }
  });
});
