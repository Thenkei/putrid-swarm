import { describe, expect, it } from 'vitest';
import { cameraPriority, trapSignal } from '../src/core/camera-priority';
import { newGame } from '../src/core/game';
import { NightSim } from '../src/core/night';
import type { SectorId } from '../src/core/types';

type Camera = Parameters<typeof cameraPriority>[0][number];

function camera(sector: SectorId, status: Partial<Omit<Camera, 'sector' | 'threat'>> = {}, threat: Partial<Camera['threat']> = {}): Camera {
  return { sector, doorRatio: 1, dark: false, cue: false, ...status, threat: { count: 0, atDoor: 0, boss: null, bossAtDoor: false, breached: false, ...threat } };
}

describe('night camera priority', () => {
  it('offers a live shot before a larger passing crowd, but never from a dead camera', () => {
    const crowd = camera('grange', {}, { count: 15 });
    const shot = camera('portail', { cue: true }, { count: 2 });
    expect(cameraPriority([crowd, shot], 'grange')?.sector).toBe('portail');
    expect(cameraPriority([{...shot, dark: true}, crowd], 'grange')?.sector).toBe('grange');
  });

  it('checks an endangered door before a large crowd, and a breach under pressure first', () => {
    const crowd = camera('grange', { cue: true }, { count: 24, boss: 'mower' });
    const weak = camera('arriere', { doorRatio: 0.2 }, { count: 1, atDoor: 1 });
    const breach = camera('verger', { doorRatio: 0 }, { count: 1, breached: true });
    expect(cameraPriority([crowd, weak], 'portail')).toEqual({ sector: 'arriere', reason: 'critical' });
    expect(cameraPriority([crowd, breach, weak], 'portail')).toEqual({ sector: 'verger', reason: 'breached' });
  });

  it('uses audible pressure on a dead feed and ignores its hidden crowd and trap cue', () => {
    const dead = camera('verger', { dark: true, doorRatio: 0.1, cue: true }, { count: 20, boss: 'mower' });
    const live = camera('grange', {}, { count: 1 });
    expect(cameraPriority([dead, live], 'portail')?.sector).toBe('grange');
    expect(cameraPriority([{ ...dead, threat: { ...dead.threat, atDoor: 1 } }, live], 'portail')).toEqual({ sector: 'verger', reason: 'critical' });
  });

  it('holds the current feed on a tie and avoids jumping when nothing is happening', () => {
    const gate = camera('portail', {}, { count: 3 });
    const barn = camera('grange', {}, { count: 3 });
    expect(cameraPriority([gate, barn], 'grange')?.sector).toBe('grange');
    expect(cameraPriority([camera('portail'), camera('verger', { doorRatio: 0 }, { breached: true })], 'grange')).toBeNull();
  });
});

describe('the trap named by the alert', () => {
  function firstWave() {
    const game = newGame(11);
    const log = game.yard.devices.find(d => d.type === 'log')!;
    const lamps = Array.from({length: 6}, (_, i) => ({
      ...log, type: 'floodlight' as const, id: 50 + i, hp: 60, x: 7 + i, y: 18,
    }));
    const sim = new NightSim(1, {...game.yard, devices: [...lamps, {...log, id: 60}]}, game.seed);
    for (let i = 0; i < 1800 && !sim.opportunity(60).now; i++) sim.step(1 / 60);
    expect(sim.opportunity(60)).toMatchObject({now: true, targets: 2});
    return sim;
  }

  it('names the second-page log during its sweep, then an affordable light, without firing either', () => {
    const sim = firstWave();
    expect(trapSignal(sim, 'portail', new Set())).toMatchObject({
      slot: 6, device: {id: 60}, opportunity: {targets: 2},
    });
    const waiting = new Set([60]);
    expect(trapSignal(sim, 'portail', waiting)).toMatchObject({
      device: {type: 'floodlight'}, opportunity: {targets: 3},
    });
    expect(sim.devices.every(d => d.state === 'armed')).toBe(true);
    expect(sim.energy).toBe(100);
    sim.energy = 0;
    expect(trapSignal(sim, 'portail', waiting)).toBeNull();
    expect(trapSignal(sim, 'portail', new Set())?.device.id).toBe(60);
  });

  it('withdraws the signal when the picture cuts out, restoring only a still-live shot', () => {
    const sim = firstWave();
    sim.cameraLost = 'portail';
    expect(trapSignal(sim, 'portail', new Set())).toBeNull();
    expect(sim.trigger(60).ok).toBe(true);
    sim.cameraLost = null;
    expect(trapSignal(sim, 'portail', new Set())?.device.id).not.toBe(60);
  });

  it('lets the operator switch cameras and land the indicated shot without spending power', () => {
    const sim = firstWave();
    sim.act({ kind: 'look', sector: 'grange' });
    const shot = trapSignal(sim, 'portail', new Set())!;
    sim.act({ kind: 'look', sector: 'portail' });
    for (let i = 0; i < 24; i++) sim.step(1 / 60);
    expect(sim.report().triggers).toBe(0);
    sim.act({ kind: 'key', slot: shot.slot });
    expect(sim.report().traps[60]).toMatchObject({ fired: 1, hits: shot.opportunity.targets });
    expect(sim.energy).toBe(100);
  });
});
