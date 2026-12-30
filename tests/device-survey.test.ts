import { describe, expect, it } from 'vitest';
import { DEVICES } from '../src/core/data/devices';
import { concludeNight, newGame, startNight } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { trackCell } from '../src/core/night-tracks';
import { deserialize, serialize } from '../src/core/save';
import type { DeviceTypeId, Result } from '../src/core/types';
import { build, deviceTrace, dismantle, moveDevice, wasSilent } from '../src/core/yard';

function value<T>(result: Result<T, unknown>) {
  if (!result.ok) throw Error(JSON.stringify(result.error));
  return result.value;
}
const home = newGame(11);
const log = home.yard.devices.find(d => d.type === 'log')!;
function watch(type: DeviceTypeId) {
  const group = { sector: 'portail', type: 'shambler', approach: 'file', count: 1, every: 1.65, delay: 0 } as const;
  const device = { ...log, type, hp: DEVICES[type].maxHp };
  return new NightSim({ breath: 0, hold: 0, dawn: 55, waves: [{ groups: [group] }] },
    { ...home.yard, devices: [device] }, 0);
}

describe('what a trap saw', () => {
  it.each([0, 1])('keeps the largest usable group and its footprints after %i empty swings', fired => {
    const night = value(startNight(home));
    const sim = new NightSim(1, night.yard, 5);
    if (fired) expect(sim.trigger(log.id).ok).toBe(true);
    let best = 0;
    for (let i = 0; i < 36000 && sim.outcome === 'ongoing'; i++) {
      if (!sim.awayFromDesk) best = Math.max(best, sim.opportunity(log.id).targets);
      sim.step(1 / 60);
    }
    const morning = concludeNight(night, sim);
    const report = morning.lastNight!;
    expect(best).toBeGreaterThan(1);
    const counters = { fired, hits: 0, kills: 0 };
    const restored = deserialize(serialize(morning))!;
    expect(restored.lastNight!.traps).toEqual(report.traps);
    expect(wasSilent(restored, log)).toBe(fired === 0);
    expect(report.traps[log.id]).toMatchObject({ ...counters, sighting: { reason: 'manual', targets: best } });
    const { track, step } = deviceTrace(restored, log)!;
    const cell = trackCell(track.cells[step]!);
    expect(Math.hypot(cell.x - log.x, cell.y - log.y)).toBeLessThanOrEqual(DEVICES.log.reach + Math.SQRT1_2);
    const sighting = report.traps[log.id]!.sighting!;
    const read = (seen: unknown) => deserialize(JSON.stringify({ ...morning, lastNight: { ...report,
      traps: { [log.id]: { ...counters, sighting: seen } } } }))?.lastNight?.traps[log.id];
    expect(read({ ...sighting, trace: { ...sighting.trace, step: 9999 } })?.sighting).toEqual({ reason: 'manual', targets: best });
    if (fired) expect(read({ ...sighting, reason: 'away' })).toEqual(counters);
    for (const seen of [undefined, { ...sighting, targets: -1 }, { ...sighting, reason: 'bad' }]) {
      expect(read(seen)).toEqual(counters);
    }
  });

  it('counts only usable moments after rearming and discards the witness on the next release', () => {
    const sim = watch('log');
    expect(sim.trigger(log.id).ok).toBe(true);
    sim.cameraLost = 'portail';
    for (let i = 0; i < 1800 && !sim.opportunity(log.id).targets; i++) sim.step(1 / 60);
    sim.step(1 / 60);
    sim.cameraLost = null;
    sim.step(1 / 60, true);
    expect(sim.report().traps[log.id]?.sighting).toBeUndefined();
    sim.step(1 / 60);
    expect(sim.report().traps[log.id]?.sighting).toMatchObject({ targets: 1, reason: 'manual' });
    expect(sim.trigger(log.id).ok).toBe(true);
    expect(sim.report().traps[log.id]?.sighting).toBeUndefined();
  });

  it.each([['net', 'threshold'], ['horn', 'power'], ['log', 'away']] as const)(
    'explains an idle %s without claiming there were no targets', (type, reason) => {
      const sim = watch(type);
      sim.energy = 0;
      for (let i = 0; i < 1300; i++) sim.step(1 / 60, reason === 'away');
      expect(sim.report().traps[log.id]).toMatchObject({ fired: 0, sighting: { targets: 1, reason } });
    });

  it('prefers a usable opportunity and clears the note on an actual trigger', () => {
    const sim = watch('log');
    for (let i = 0; i < 1800 && !sim.opportunity(log.id).targets; i++) sim.step(1 / 60, true);
    sim.step(1 / 60, true);
    expect(sim.report().traps[log.id]?.sighting?.reason).toBe('away');
    sim.step(1 / 60);
    const before = sim.report().traps[log.id]!;
    expect(before.sighting?.reason).toBe('manual');
    expect(sim.trigger(log.id).ok).toBe(true);
    for (let i = 0; i < 800; i++) sim.step(1 / 60);
    expect(sim.report().traps[log.id]?.sighting).toBeUndefined();
    expect(before.sighting?.reason).toBe('manual');
  });
});

describe('moving a defense', () => {
  const at = { x: 7, y: 14 };
  it('keeps fresh work free, in place in the shortcut order, even while turning', () => {
    const laid = value(build(home, 'log', 6, 14));
    const id = laid.yard.devices.at(-1)!.id;
    const move = value(moveDevice(laid, id, at, 1));
    expect(move.state.inventory).toBe(laid.inventory);
    expect(move.state.hoursLeft).toBe(laid.hoursLeft);
    expect(move.state.yard.nextDeviceId).toBe(laid.yard.nextDeviceId);
    expect(move.target).toMatchObject({ ...at, id, facing: 1 });
  });
  it('pays exactly the manual salvage and rebuild bill after a night', () => {
    const next = { ...home, day: 2 };
    const manual = value(build(value(dismantle(next, log.id)), log.type, at.x, at.y, log.facing));
    const moved = value(moveDevice(next, log.id, at));
    expect(moved.state).toEqual(manual);
    expect(moved.target.id).toBe(next.yard.nextDeviceId);
    expect(moved.state.hoursLeft).toBeLessThan(next.hoursLeft);
  });
  it('never salvages on an invalid, unaffordable or late rebuild', () => {
    const next = { ...home, day: 2 };
    const original = serialize(next);
    for (const cell of [log, home.yard.devices[0]!, { x: 11, y: 11 }, { x: 4.1, y: 10 }]) {
      expect(moveDevice(next, log.id, cell).ok).toBe(false);
    }
    expect(moveDevice({ ...next, hoursLeft: .3 }, log.id, at)).toMatchObject({ error: { code: 'no_time' } });
    expect(moveDevice({ ...next, inventory: { ...next.inventory, wood: 0 } }, log.id, at))
      .toMatchObject({ error: { code: 'cannot_afford' } });
    expect(serialize(next)).toEqual(original);
  });
});
