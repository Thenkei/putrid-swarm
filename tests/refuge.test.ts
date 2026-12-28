import { describe, expect, it } from 'vitest';
import { displaced, MonitorMemory } from '../src/core/afterimage';
import { NIGHT_LEAD_IN } from '../src/core/data/waves';
import { concludeNight, newGame, startNextDay } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { doorWear, markRefuge, refugeWear } from '../src/core/refuge';
import { deserialize, serialize } from '../src/core/save';
import { SECTOR_IDS, type Result } from '../src/core/types';
import { repairBarricade, repairHouse } from '../src/core/yard';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) throw Error(JSON.stringify(result.error));
  return result.value;
}

describe('what a repair leaves behind', () => {
  it('keeps only the marks earned at each door across dawn, repairs and a save', () => {
    const initial = newGame(42);
    const yard = { ...initial.yard, devices: [], barricades: {
      ...initial.yard.barricades, portail: { level: 0 as const, hp: 3 },
    } };
    const evening = { ...initial, phase: 'night' as const, yard };
    const sim = new NightSim(1, yard, evening.seed);
    while (sim.outcome === 'ongoing' && sim.time < 300) sim.step(1 / 60);
    const dawn = concludeNight(evening, sim);
    expect(dawn.phase).toBe('morning');
    expect(refugeWear(dawn).day).toBe(2);
    expect(doorWear(dawn.flags, 'portail')).toEqual({ hits: 1, breached: true });
    expect(doorWear(dawn.flags, 'verger')).toEqual({ hits: 0, breached: false });
    expect(concludeNight(dawn, sim)).toBe(dawn);
    const day = startNextDay(dawn);
    const repaired = unwrap(repairHouse(unwrap(repairBarricade(day, 'portail'))));
    const saved = deserialize(serialize(repaired))!;
    expect(saved.yard.barricades.portail.hp).toBeGreaterThan(0);
    expect(saved.yard.houseHp).toBeGreaterThan(day.yard.houseHp);
    expect(refugeWear(saved)).toEqual(refugeWear(day));
    expect(refugeWear(saved).damage).toBeGreaterThan(0);
    expect(evening.flags).toEqual({});
    expect(refugeWear(newGame(42)).damage).toBe(0);
  });

  it('does not count the same open door twice, or turn a scratch into a breach', () => {
    const s = newGame(21);
    const report = new NightSim(1, s.yard, 21).report();
    const flags = { 'breached:grange': 1, 'scuffs:grange': 1 };
    const next = markRefuge(flags, { ...s.yard, barricades: { ...s.yard.barricades,
      grange: { hp: 0, level: 0 }, arriere: { hp: 114, level: 0 } } },
      { ...report, night: 2, barricadeDamage: { ...report.barricadeDamage, arriere: 46 } });
    expect(doorWear(next, 'grange')).toEqual({ hits: 1, breached: true });
    expect(doorWear(next, 'arriere')).toEqual({ hits: 1, breached: false });
  });
});

describe('the empty monitors', () => {
  it('keeps the first camera through a switch and the same frame through a pause', () => {
    const monitor = new MonitorMemory(5);
    expect(monitor.update(6.2, 'arriere', true)).toBe('knock');
    expect(monitor.update(6.2, 'verger', true)).toBeUndefined();
    expect(monitor.update(7.1, 'verger', true)).toBe('knock');
    expect(monitor.on('verger')).toBeUndefined();
    expect(monitor.on('arriere')?.kind).toBe('visitor');
    expect(monitor.update(7.2, 'verger', false)).toBe('end');
    monitor.update(7.3, 'arriere', true);
    expect(monitor.active).toBe(false);
  });

  it('keeps motion off a reduced-motion feed and ends the exposure before the first arrival', () => {
    const monitor = new MonitorMemory(3);
    expect(monitor.update(2.9, 'grange', true)).toBe('breath');
    expect(monitor.update(5.6, 'grange', true)).toBe('breath');
    expect(displaced(monitor.on('grange'), true)).toBe(0);
    expect(displaced(monitor.on('grange'), false)).toBe(1);
    expect(monitor.update(8, 'grange', true)).toBe('end');
    expect(displaced(monitor.on('grange'), false)).toBe(0);
  });

  it('never masks an outage and shows the same face on two opposite channels only on the last night', () => {
    const counts = [];
    for (let day = 1; day <= 7; day++) {
      const monitor = new MonitorMemory(day);
      let max = 0;
      for (let t = 0; t < NIGHT_LEAD_IN; t += .1) {
        monitor.update(t, 'grange', true);
        const channels = SECTOR_IDS.filter(id => monitor.on(id));
        if (day === 7 && channels.length) expect(channels).toEqual(['grange', 'verger']);
        max = Math.max(max, channels.length);
      }
      expect(monitor.active).toBe(false);
      counts.push(max);
    }
    expect(counts).toEqual([0, 0, 1, 0, 1, 0, 2]);
  });
});
