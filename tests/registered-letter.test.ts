import { expect, it } from 'vitest';
import { concludeNight, newGame } from '../src/core/game';
import { STOVE_BURSTS } from '../src/core/stove';
import { BOSS } from '../src/core/data/enemies';
import { LOG_CONTACT_SECONDS, NightSim } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import { sectorOf } from '../src/core/map';
import { THRESHOLDS } from '../src/house-layout';
import { layout, operate, playStoveNight } from './operator';
import { DEVICES } from '../src/core/data/devices';
import { letterAtDawn } from '../src/core/registered-letter';
import type { DeviceTypeId, SectorId } from '../src/core/types';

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
  let refusingBlows = 0;
  for (let tick = 0; tick < 180 * 60 && sim.outcome === 'ongoing'; tick++) {
    // With no gate defences except the log, save the bottle for the migration.
    if (sim.waveIndex === sim.waveCount) {
      playStoveNight(sim, true, STOVE_BURSTS);
      break;
    }
    // The log is called « would land on her » for as long as she waits, and never outside her wait.
    if (stages.at(-1) !== 'waiting') expect(sim.reachesCarrier(log.id)).toBe(false);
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
      if (event.type === 'trigger' && event.refused) {
        // The blow that refuses is told apart from every other: no praise is said over it (scenes/night.ts).
        expect(event).toMatchObject({ deviceId: log.id, auto: false });
        refusingBlows++;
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
        expect(sim.report().letterRefused).toBeUndefined();
        // Villagers stand under the log with her: the desk's cue would say to fire. The key says what the blow would do instead.
        expect(sim.opportunity(log.id).now).toBe(true);
        expect(sim.reachesCarrier(log.id)).toBe(true);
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
  // A refusal is in the night's report too, and through a save: the morning has something to show for it.
  expect(refusingBlows).toBe(fireAtPostman ? 1 : 0);
  expect(deserialize(serialize(morning))?.lastNight?.letterRefused).toBe(fireAtPostman ? true : undefined);
  expect(letterAtDawn(deserialize(serialize(morning))!)).toBe(fireAtPostman ? 'refused' : 'delivered');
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

/**
 * Night 5 with the gate cleared, the automatic stakes on its doorstep, and `more` beside them. Nothing is fired by
 * hand before she waits, so the battery is whole when she does; `atWait` is the desk's one gesture during her wait.
 */
function waitAtGate(more: readonly { type: DeviceTypeId; x: number; y: number }[], atWait: (sim: NightSim, ids: readonly number[]) => void = () => {}) {
  const state = { ...layout(newGame(42), 5), day: 5, phase: 'night' as const };
  let next = state.yard.nextDeviceId;
  const added = [{ type: 'spikes' as const, x: 10, y: 14 }, ...more].map(d => ({ ...d, id: next++, facing: 0 as const, hp: DEVICES[d.type].maxHp, broken: false }));
  const yard = { ...state.yard, devices: [...state.yard.devices.filter(d => sectorOf(d.x, d.y) !== 'portail'), ...added], nextDeviceId: next };
  const sim = new NightSim(5, yard, state.seed);
  const ids = added.map(d => d.id);
  const stages: string[] = [];
  const refusing: number[] = [];
  let doorAtWait = 0;
  let doorLost = 0;
  let waitedAt = 0;
  let waited = 0;
  for (let tick = 0; tick < 180 * 60 && sim.outcome === 'ongoing'; tick++) {
    const waiting = stages.at(-1) === 'waiting';
    // Outside her wait no trap is said to land on her.
    if (!waiting) for (const id of ids) expect(sim.reachesCarrier(id)).toBe(false);
    if (stages.length > 3) operate(sim);
    sim.step(1 / 60);
    for (const event of sim.drainEvents()) {
      if (event.type === 'trigger' && event.refused) refusing.push(event.deviceId);
      if (event.type !== 'registered_letter') continue;
      stages.push(event.stage);
      if (event.stage === 'waiting') {
        doorAtWait = sim.barricades.portail.hp;
        waitedAt = sim.time;
        atWait(sim, ids);
      } else if (event.stage !== 'knock') {
        doorLost = doorAtWait - sim.barricades.portail.hp;
        waited = sim.time - waitedAt;
      }
    }
  }
  return { sim, ids, stages, refusing, doorLost, waited };
}

it('says which traps would land on her while she waits: those that hurt and reach her, and no other', () => {
  const reach: Record<string, boolean> = {};
  const { stages } = waitAtGate([
    { type: 'spikes', x: 10, y: 17 }, { type: 'log', x: 9, y: 15 }, { type: 'horn', x: 11, y: 17 },
    { type: 'barrier', x: 10, y: 16 }, { type: 'net', x: 11, y: 15 }, { type: 'floodlight', x: 12, y: 16 },
  ], (sim, ids) => {
    const [doorstep, lane, log, horn, barrier, net, floodlight] = ids as [number, number, number, number, number, number, number];
    Object.assign(reach, {
      doorstep: sim.reachesCarrier(doorstep), lane: sim.reachesCarrier(lane), log: sim.reachesCarrier(log), horn: sim.reachesCarrier(horn),
      barrier: sim.reachesCarrier(barrier), net: sim.reachesCarrier(net), floodlight: sim.reachesCarrier(floodlight), nothing: sim.reachesCarrier(-1),
    });
    // Held or not, every one of them still answers the desk: the key says what the blow would do, and denies nothing.
    for (const id of [doorstep, lane, log, horn, barrier, net, floodlight]) expect(sim.takesOrder(id)).toBe(true);
  });
  // The stakes she stands on and the log beside the door; not the stakes three cells down the lane, nor anything that hurts nobody.
  expect(reach).toEqual({ doorstep: true, lane: false, log: true, horn: false, barrier: false, net: false, floodlight: false, nothing: false });
  expect(stages.at(-1)).toBe('delivered');
});

it.each([false, true])('previews the blade at the signature without deciding for the player, release = %s', launch => {
  const { sim, stages } = waitAtGate([], night => {
    const risk = (id: SectorId) => {
      const shot = night.previewMoped(id);
      let slice = shot.next();
      while (!slice.done) slice = shot.next();
      return slice.value.risksLetter;
    };
    expect(risk('grange')).toBe(false);
    expect(risk('portail')).toBe(true);
    expect(night.report().letterRefused).toBeUndefined();
    if (launch) expect(night.launchMoped('portail')).toBe(true);
  });
  expect(stages.at(-1)).toBe(launch ? 'missed' : 'delivered');
  expect(!!sim.report().letterRefused).toBe(launch);
});

it('lets the stakes down the lane be ordered onto the others without refusing the letter', () => {
  let ordered = false;
  const { sim, stages, refusing } = waitAtGate([{ type: 'spikes', x: 10, y: 17 }], (night, ids) => {
    expect(night.device(ids[1]!)?.state).toBe('armed');
    ordered = night.trigger(ids[1]!).ok;
  });
  expect(ordered).toBe(true);
  expect(refusing).toEqual([]);
  expect(stages).toEqual(['knock', 'knock', 'waiting', 'delivered']);
  expect(sim.report()).toMatchObject({ letterDelivered: true });
  expect(sim.report().letterRefused).toBeUndefined();
});

it('lets one blast of the horn keep the gate door for her six seconds: the villagers leave it, she does not turn', () => {
  // What the notebook says of the back of the slip (« Un klaxon, non. ») is this: the horn is no gesture against her.
  const quiet = waitAtGate([{ type: 'horn', x: 11, y: 17 }]);
  let blown = false;
  const horn = waitAtGate([{ type: 'horn', x: 11, y: 17 }], (night, ids) => { blown = night.trigger(ids[1]!).ok; });
  expect(blown).toBe(true);
  expect(DEVICES.horn.activeSeconds).toBeGreaterThanOrEqual(BOSS.mail.signatureSeconds);
  for (const night of [quiet, horn]) {
    expect(night.stages).toEqual(['knock', 'knock', 'waiting', 'delivered']);
    expect(night.waited).toBeCloseTo(BOSS.mail.signatureSeconds, 1);
    expect(night.refusing).toEqual([]);
  }
  // Hands off, the door pays for the wait; with the blast it takes nothing while she stands there.
  expect(quiet.doorLost).toBeGreaterThan(0);
  expect(horn.doorLost).toBe(0);
});
