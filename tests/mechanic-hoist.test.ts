import { expect, it } from 'vitest';
import { DEVICES, isTrap } from '../src/core/data/devices';
import { BOSS } from '../src/core/data/enemies';
import { newGame } from '../src/core/game';
import { NightSim, hoistAge, type Enemy } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import { doorFoot } from '../src/house-layout';
import { layout } from './operator';

const STEP = 1 / 60;

function approach() {
  const state = layout(newGame(11), 3);
  const sim = new NightSim(4, state.yard, state.seed);
  // His wave, on the yard as it stood at dusk: what the waves before it broke or left behind stays out of it.
  while ((sim.waveIndex < 3 || sim.awayFromDesk) && sim.outcome === 'ongoing') sim.step(STEP);
  for (const d of sim.devices) Object.assign(d, { hp: DEVICES[d.type].maxHp, state: isTrap(d.type) ? 'armed' : 'passive', timer: 0 });
  for (const e of sim.enemies) e.alive = false;
  // The other doors hold whatever comes, so Hugo stays at the desk for the barn.
  for (const door of ['portail', 'arriere', 'verger'] as const) sim.barricades[door].hp = 1e6;
  sim.drainEvents();
  const log = sim.manualDevicesIn('grange').find(d => d.type === 'log')!;
  return { sim, log, state };
}

/** The walkers under the log go down, as the spikes by the barn door take them on his real approach. */
function clearWalkers(sim: NightSim, log: { x: number; y: number }): void {
  for (const e of sim.enemies) if (e.alive && !e.def.boss && Math.hypot(e.x - log.x - 0.5, e.y - log.y - 0.5) <= DEVICES.log.reach + 1) e.alive = false;
}

function until(sim: NightSim, ready: (e: Enemy) => boolean): Enemy {
  while (sim.time < sim.dawnAt && sim.outcome === 'ongoing') {
    sim.step(STEP);
    const mechanic = sim.enemies.find(e => e.type === 'mechanic');
    if (mechanic && ready(mechanic)) return mechanic;
  }
  throw Error('The mechanic never reached the expected pose.');
}

it('catches the real grange approach after the chain falls silent and records the attacked sector', () => {
  const { sim, log, state } = approach();
  const mechanic = until(sim, e => hoistAge(e) !== null);
  const pullAt = sim.time;
  expect(sim.drainEvents().filter(e => e.type === 'telegraph' && e.kind === 'hoist')).toHaveLength(1);
  // The group cue is valid on this approach. The walkers are cleared during the rattle.
  expect(sim.opportunity(log.id)).toMatchObject({ now: true, group: true });
  expect(sim.opportunity(log.id).targets).toBeGreaterThanOrEqual(2);
  clearWalkers(sim, log);
  until(sim, e => (hoistAge(e) ?? 0) >= BOSS.mechanic.chainSeconds - 0.05);
  expect(sim.opportunity(log.id)).toEqual({ targets: 1, now: false });
  until(sim, e => (hoistAge(e) ?? 0) >= BOSS.mechanic.chainSeconds + 0.2);
  expect(sim.time - pullAt).toBeLessThan(mechanic.def.windupSeconds);
  expect(sim.opportunity(log.id)).toEqual({ targets: 1, now: true });
  sim.act({ kind: 'look', sector: 'grange' });
  sim.act({ kind: 'key', slot: sim.manualDevicesIn('grange').indexOf(log) });
  const events = sim.drainEvents();
  expect(events.filter(e => e.type === 'interrupt')).toHaveLength(1);
  expect(events.some(e => e.type === 'log_release' && e.sweeps.some(sweep => sweep.before.id === mechanic.id))).toBe(true);
  expect(hoistAge(mechanic)).toBeNull();
  expect(mechanic.stunnedFor).toBeGreaterThan(0);
  const report = sim.report();
  expect(report.mechanicStoppedAt).toBe('grange');
  expect(deserialize(serialize({ ...state, lastNight: report }))?.lastNight?.mechanicStoppedAt).toBe('grange');
  for (const bad of [{ ...report, mechanicStoppedAt: 'garage' }, { ...report, night: 3 }]) {
    expect(deserialize(JSON.stringify({ ...state, lastNight: bad }))?.lastNight?.mechanicStoppedAt).toBeUndefined();
  }
});

it('lets the operator interrupt early during the rattle before the solitary cue lights', () => {
  const { sim, log } = approach();
  until(sim, e => (hoistAge(e) ?? 0) >= 0.25);
  clearWalkers(sim, log);
  expect(sim.opportunity(log.id)).toEqual({ targets: 1, now: false });
  expect(sim.trigger(log.id).ok).toBe(true);
  expect(sim.report().mechanicStoppedAt).toBe('grange');
});

it('records the attacked sector when spikes stop the armed hoist, as the log does', () => {
  const { sim, state } = approach();
  const mechanic = until(sim, e => (hoistAge(e) ?? 0) >= 0.25);
  sim.drainEvents();
  // Spikes re-armed under his boots go off by themselves on the next step.
  const spikes = sim.devices.find(d => d.type === 'spikes')!;
  const foot = doorFoot(mechanic);
  Object.assign(spikes, { x: Math.floor(foot.x), y: Math.floor(foot.y), state: 'armed', hp: DEVICES.spikes.maxHp });
  sim.step(STEP);
  expect(spikes.state).toBe('active');
  expect(sim.drainEvents().filter(e => e.type === 'interrupt')).toHaveLength(1);
  expect(hoistAge(mechanic)).toBeNull();
  const report = sim.report();
  expect(report.mechanicStoppedAt).toBe('grange');
  expect(deserialize(serialize({ ...state, lastNight: report }))?.lastNight?.mechanicStoppedAt).toBe('grange');
});

it('records nothing when spikes go off under a mechanic who is only walking', () => {
  const { sim } = approach();
  const mechanic = until(sim, e => e.action === 'walk');
  const spikes = sim.devices.find(d => d.type === 'spikes')!;
  Object.assign(spikes, { x: Math.floor(mechanic.x), y: Math.floor(mechanic.y), state: 'armed' });
  sim.step(STEP);
  expect(spikes.state).toBe('active');
  expect(sim.report().mechanicStoppedAt).toBeUndefined();
});

it.each(['walking', 'missed', 'landed'] as const)('does not write an invoice for a %s swing', when => {
  const { sim, log } = approach();
  if (when === 'walking') {
    until(sim, e => e.action === 'walk' && Math.hypot(e.x - log.x - 0.5, e.y - log.y - 0.5) < 1.8);
  } else if (when === 'missed') {
    until(sim, e => hoistAge(e) !== null);
  } else until(sim, e => e.blowRecovery > 0 && e.action === 'attack');
  const device = when === 'missed' ? sim.manualDevicesIn('portail').find(d => d.type === 'log')! : log;
  // Whatever the night did to it, the timber is up and whole for the swing.
  Object.assign(device, { state: 'armed', hp: DEVICES.log.maxHp, timer: 0 });
  expect(sim.trigger(device.id).ok).toBe(true);
  expect(sim.report().mechanicStoppedAt).toBeUndefined();
});
