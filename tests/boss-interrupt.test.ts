import { describe, expect, it } from 'vitest';
import { DEVICES } from '../src/core/data/devices';
import { BOSS } from '../src/core/data/enemies';
import { BOSS_NIGHT } from '../src/core/data/locations';
import { newGame } from '../src/core/game';
import { NightSim, hoistAge, type Enemy } from '../src/core/night';
import type { DeviceTypeId } from '../src/core/types';
import { doorFoot } from '../src/house-layout';
import { layout, operate } from './operator';

const STEP = 1 / 60;
/** One rule for both neighbours: whichever trap strikes, by hand or by itself, cuts the gesture in progress. */
const STRIKING_TRAPS = ['log', 'spikes', 'net'] as const satisfies readonly DeviceTypeId[];

function sim(night: number): NightSim {
  const state = layout(newGame(11), 3);
  return new NightSim(night, state.yard, state.seed);
}

function until(night: NightSim, type: 'mayor' | 'mechanic', ready: (e: Enemy) => boolean, defend = false): Enemy {
  while (night.time < night.dawnAt && night.outcome === 'ongoing') {
    if (defend) operate(night);
    night.step(STEP);
    const boss = night.enemies.find(e => e.type === type);
    if (boss && ready(boss)) return boss;
  }
  throw Error(`${type} never reached the expected pose.`);
}

/** Brings an armed trap of `type` under `e` and lets it go: the log from the desk, the others by themselves. */
function strike(night: NightSim, type: DeviceTypeId, e: Enemy): void {
  const trap = night.devices.find(d => d.type === type && d.state !== 'broken')!;
  const at = type === 'spikes' ? doorFoot(e) : e;
  Object.assign(trap, { x: Math.floor(at.x), y: Math.floor(at.y), state: 'armed', hp: DEVICES[type].maxHp });
  if (type === 'log') expect(night.trigger(trap.id).ok).toBe(true);
  else night.step(STEP);
  expect(trap.state).toBe('active');
}

function speaking(): { night: NightSim; mayor: Enemy } {
  const night = sim(BOSS_NIGHT.mayor);
  const mayor = until(night, 'mayor', e => e.boss?.phase === 'speech', true);
  night.drainEvents();
  return { night, mayor };
}

describe('what cuts the Mayor’s speech', () => {
  it('lets a speech nobody cuts bring its reinforcements to another sector', () => {
    const { night, mayor } = speaking();
    const before = new Set(night.enemies.map(e => e.id));
    const target = mayor.boss!.speechTarget;
    until(night, 'mayor', e => e.boss?.phase !== 'speech');
    const events = night.drainEvents();
    expect(events.filter(e => e.type === 'interrupt')).toHaveLength(0);
    expect(events.filter(e => e.type === 'reinforcements')).toEqual([{ type: 'reinforcements', sector: target }]);
    const sent = Object.values(BOSS.mayor.reinforcements).reduce((sum, count) => sum + count, 0);
    // Counted by who is new in the yard: others may fall or get in while she talks.
    expect(night.enemies.filter(e => !before.has(e.id)).length).toBeGreaterThanOrEqual(sent);
  });

  it.each(STRIKING_TRAPS)('is cut by the %s: no reinforcements, and the next speech comes sooner', type => {
    const { night, mayor } = speaking();
    strike(night, type, mayor);
    expect(mayor.boss!.phase).toBe('advance');
    expect(mayor.boss!.ability).toBeCloseTo(BOSS.mayor.speechEvery * 0.7, 1);
    expect(night.drainEvents().filter(e => e.type === 'interrupt')).toHaveLength(1);
    // The speech would have ended within its wind-up: nothing comes of it.
    for (let t = 0; t < mayor.def.windupSeconds + 0.5; t += STEP) night.step(STEP);
    expect(night.drainEvents().some(e => e.type === 'reinforcements')).toBe(false);
  });

  it('is not cut by a trap that strikes her while she is only walking', () => {
    const night = sim(BOSS_NIGHT.mayor);
    const mayor = until(night, 'mayor', e => e.boss?.phase === 'advance', true);
    night.drainEvents();
    const ability = mayor.boss!.ability;
    strike(night, 'spikes', mayor);
    expect(night.drainEvents().some(e => e.type === 'interrupt')).toBe(false);
    expect(mayor.boss!.ability).toBeLessThanOrEqual(ability);
  });
});

describe('what stops Gérard’s armed hoist', () => {
  it.each(STRIKING_TRAPS)('is the same rule: the %s stops it and the slip stays on that door', type => {
    const night = sim(BOSS_NIGHT.mechanic);
    // At the desk, to fire the log by hand.
    const mechanic = until(night, 'mechanic', e => (hoistAge(e) ?? 0) >= 0.25 && !night.awayFromDesk);
    night.drainEvents();
    strike(night, type, mechanic);
    expect(night.drainEvents().filter(e => e.type === 'interrupt')).toHaveLength(1);
    expect(hoistAge(mechanic)).toBeNull();
    expect(night.report().mechanicStoppedAt).toBe('grange');
  });
});
