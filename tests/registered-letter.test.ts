import { expect, it } from 'vitest';
import { concludeNight, newGame } from '../src/core/game';
import { BOSS } from '../src/core/data/enemies';
import { LOG_CONTACT_SECONDS, NightSim } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import { sectorOf } from '../src/core/map';
import { THRESHOLDS } from '../src/house-layout';
import { layout, operate } from './operator';

it.each([false, true])('plays the night-five delivery with the gate log fired = %s', (fireAtPostman) => {
  const state = { ...layout(newGame(42), 5), day: 5, phase: 'night' as const };
  // Keep the gate clear and put one manual trap beside the doorstep.
  const log = { id: state.yard.nextDeviceId, type: 'log' as const, facing: 0 as const, x: 10, y: 15, hp: 130, broken: false };
  const yard = { ...state.yard, devices: [...state.yard.devices.filter(d => sectorOf(d.x, d.y) !== 'portail'), log], nextDeviceId: log.id + 1 };
  const sim = new NightSim(5, yard, state.seed);
  const stages: string[] = [];
  let waitedAt = 0;
  let elapsed = 0;
  let resumed = false;
  for (let tick = 0; tick < 180 * 60 && sim.outcome === 'ongoing'; tick++) {
    // Defend the other approaches while the postman has the gate.
    for (const device of sim.devices) {
      if (device.id !== log.id && sim.opportunity(device.id).now) sim.trigger(device.id);
    }
    if (sim.waveIndex < 3 || stages.includes('delivered') || stages.includes('missed')) operate(sim);
    sim.step(1 / 60);
    expect(sim.moonAge).toBeNull();
    for (const event of sim.drainEvents()) {
      if (event.type === 'log_release' && fireAtPostman && stages.at(-1) === 'waiting') {
        expect(event.sweeps.map(s => s.before.type)).toEqual(expect.arrayContaining(['mail', 'shambler']));
      }
      if (event.type !== 'registered_letter') continue;
      stages.push(event.stage);
      if (event.stage === 'delivered' || event.stage === 'missed') {
        const sill = THRESHOLDS.portail;
        expect(Math.hypot(event.from.x - sill.gx, event.from.y - sill.gy)).toBeLessThan(1);
        if (event.stage === 'delivered') expect(event.from.offer).toBe(1);
        else expect(event.showAt).toBeCloseTo(event.at + LOG_CONTACT_SECONDS, 8);
      }
      if (event.stage === 'waiting') {
        waitedAt = sim.time;
        expect(sim.report().letterDelivered).toBeUndefined();
        if (fireAtPostman) expect(sim.trigger(log.id).ok).toBe(true);
      } else {
        elapsed = sim.time - waitedAt;
      }
    }
    resumed ||= sim.enemies.some(e => e.type === 'mail' && e.target === 'grange');
  }
  expect(stages).toEqual(['knock', 'knock', 'waiting', fireAtPostman ? 'missed' : 'delivered']);
  if (!fireAtPostman) expect(elapsed).toBeCloseTo(BOSS.mail.signatureSeconds, 1);
  expect(resumed).toBe(true);
  const morning = concludeNight({ ...state, yard }, sim);
  expect(morning.phase).toBe('morning');
  expect(deserialize(serialize(morning))?.lastNight?.letterDelivered).toBe(fireAtPostman ? undefined : true);
});

/** Night 5 with automatic stakes on the gate doorstep, where she stands to wait, and nothing else at the gate. */
function nightWithGateStakes() {
  const state = { ...layout(newGame(42), 5), day: 5, phase: 'night' as const };
  const stakes = { id: state.yard.nextDeviceId, type: 'spikes' as const, facing: 0 as const, x: 10, y: 14, hp: 90, broken: false };
  const yard = { ...state.yard, devices: [...state.yard.devices.filter(d => sectorOf(d.x, d.y) !== 'portail'), stakes], nextDeviceId: stakes.id + 1 };
  return { state, yard, stakes, sim: new NightSim(5, yard, state.seed) };
}

it.each([false, true])('holds the automatic stakes of the gate while she waits, order given = %s', (order) => {
  const { state, yard, stakes, sim } = nightWithGateStakes();
  const stages: string[] = [];
  let byItself = 0;
  let byItselfWhileWaiting = 0;
  let onOrder = 0;
  let keyedWhileWaiting = false;
  for (let tick = 0; tick < 180 * 60 && sim.outcome === 'ongoing'; tick++) {
    operate(sim);
    const waitingBefore = stages.at(-1) === 'waiting';
    sim.step(1 / 60);
    for (const event of sim.drainEvents()) {
      if (event.type === 'trigger' && event.deviceId === stakes.id) {
        if (!event.auto) onOrder++;
        else if (waitingBefore) byItselfWhileWaiting++;
        else byItself++;
      }
      if (event.type !== 'registered_letter') continue;
      stages.push(event.stage);
      // Her call asks for the signature: it stops with the letter under the door, not before, not if it is lost.
      expect(sim.bossCalls('mail')).toBe(event.stage !== 'delivered');
      if (event.stage === 'waiting') {
        // She stands on them: before this rule they went off by themselves and the letter fell in the mud.
        const her = sim.enemies.find(e => e.type === 'mail');
        expect(Math.hypot((her?.x ?? 0) - 10.5, (her?.y ?? 0) - 14.5)).toBeLessThan(1.05);
        // The stakes have a key on the gate camera for as long as she waits.
        expect(sim.manualDevicesIn('portail').at(-1)?.id).toBe(stakes.id);
        expect(sim.takesOrder(stakes.id)).toBe(true);
        keyedWhileWaiting = true;
      }
    }
    if (stages.at(-1) !== 'waiting') {
      expect(sim.manualDevicesIn('portail').some(d => d.id === stakes.id)).toBe(false);
      expect(sim.takesOrder(stakes.id)).toBe(false);
      // Before and after her six seconds they are automatic again, and refuse the desk.
      if (tick % 600 === 0) expect(sim.trigger(stakes.id)).toMatchObject({ ok: false, error: 'automatic' });
    } else if (order && sim.device(stakes.id)?.state === 'armed') {
      // They went off under her on the way in: the order waits for them to re-arm, like any trap.
      expect(sim.trigger(stakes.id).ok).toBe(true);
    }
  }
  expect(keyedWhileWaiting).toBe(true);
  expect(stages).toEqual(['knock', 'knock', 'waiting', order ? 'missed' : 'delivered']);
  expect(byItselfWhileWaiting).toBe(0);
  expect(onOrder).toBe(order ? 1 : 0);
  expect(byItself).toBeGreaterThan(0);
  expect(sim.report().letterDelivered).toBe(order ? undefined : true);
  // The six seconds of held stakes do not cost the night.
  expect(concludeNight({ ...state, yard }, sim).phase).toBe('morning');
});

it('lets every other neighbour call all night, and her too on a night without a letter', () => {
  const sim = new NightSim(5, layout(newGame(42), 5).yard, 42);
  for (const boss of ['mower', 'mechanic', 'mail', 'chief', 'mayor'] as const) expect(sim.bossCalls(boss)).toBe(true);
});
