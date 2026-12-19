import { describe, expect, it } from 'vitest';
import { DEVICES } from '../src/core/data/devices';
import { NIGHT_LEAD_IN } from '../src/core/data/waves';
import { concludeNight, newGame, startNight } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import type { DeviceTypeId } from '../src/core/types';

function watch(...devices: DeviceTypeId[]) {
  const group = { sector: 'portail', type: 'shambler', approach: 'file', count: 1, every: 1, delay: 0 } as const;
  const game = newGame(11);
  const yard = { ...game.yard, devices: devices.map((type, i) => ({
    id: i + 1, type, facing: 0 as const, x: 10 + i, y: 17, hp: DEVICES[type].maxHp, broken: false,
  })) };
  const sim = new NightSim({ breath: 0, hold: 0, dawn: 55, waves: [{ groups: [group] }] }, yard, 5);
  const step = (frames: number) => {
    for (let i = 0; i < frames; i++) sim.step(1 / 60);
  };
  sim.time = NIGHT_LEAD_IN;
  step(1);
  const enemy = sim.enemies[0]!;
  return { sim, game: { ...game, yard }, enemy, step };
}

describe('sustained trap results', () => {
  it('counts an arrival after the barrier rose once, even while the boards take repeated blows', () => {
    const { sim, enemy, step } = watch('barrier');
    Object.assign(enemy, { x: 10.5, y: 19.8 });
    expect(sim.trigger(1).ok).toBe(true);
    const before = sim.report().traps[1];
    expect(before).toMatchObject({ fired: 1, hits: 0, contacts: 0 });
    step(180);
    expect(enemy.gripTarget).toBe(1);
    expect(sim.report().traps[1]).toMatchObject({ hits: 0, contacts: 1, kills: 0 });
    expect(sim.device(1)?.activation?.contacts).toEqual(new Set([enemy.id]));
    expect(before?.contacts).toBe(0);
  });

  it('does not count an infected past the barrier, even if it is in range at release', () => {
    const { sim, enemy, step } = watch('barrier');
    Object.assign(enemy, { x: 10.5, y: 16.4 });
    sim.trigger(1);
    step(450);
    expect(sim.report().traps[1]).toMatchObject({ fired: 1, hits: 1, contacts: 0 });
  });

  it('credits only the horn followed, after restraint ends, never the number within earshot', () => {
    const { sim, enemy, step } = watch('horn', 'horn');
    Object.assign(enemy, { x: 10.5, y: 19.5, nettedFor: 1 });
    sim.trigger(1);
    sim.trigger(2);
    step(35);
    expect(sim.report().traps[2]).toMatchObject({ hits: 1, contacts: 0 });
    step(90);
    expect(enemy.lureDevice).toBe(2);
    expect(sim.report().traps[1]?.contacts).toBe(0);
    expect(sim.report().traps[2]?.contacts).toBe(1);
  });

  it('does not count overlapping beams or re-entry twice, and starts afresh on the next use', () => {
    const { sim, enemy, step } = watch('floodlight', 'floodlight');
    Object.assign(enemy, { x: 10.5, y: 18.5, stunnedFor: 30 });
    sim.trigger(1);
    step(1);
    sim.trigger(2);
    step(15);
    expect(sim.report().traps[2]?.contacts).toBe(0);
    enemy.x = 5;
    step(1);
    expect(enemy.lit).toBe(false);
    enemy.x = 10.5;
    step(1);
    expect(sim.report().traps[1]?.contacts).toBe(1);
    step(960);
    expect(sim.trigger(2).ok).toBe(true);
    step(1);
    expect(sim.report().traps[2]).toMatchObject({ fired: 2, contacts: 1 });
    expect(sim.device(2)?.activation?.contacts?.size).toBe(1);
  });

  it('saves only counts, preserves old records and rejects a malformed contact count', () => {
    const { sim, enemy, game, step } = watch('floodlight');
    enemy.x = 10.5;
    enemy.y = 18.5;
    sim.trigger(1);
    step(20);
    const night = startNight(game);
    if (!night.ok) throw Error('night unavailable');
    const morning = concludeNight(night.value, sim);
    const text = serialize(morning);
    expect(text).not.toContain('"activation"');
    const restored = deserialize(text)!;
    expect(restored.lastNight!.traps[1]).toEqual({ fired: 1, hits: 1, contacts: 1, kills: 0 });
    for (const contacts of [undefined, -1, 0.1, '4']) {
      const legacy = { ...morning, lastNight: { ...morning.lastNight, traps: { 1: { fired: 1, hits: 1, kills: 0, contacts } } } };
      expect(deserialize(JSON.stringify(legacy))?.lastNight?.traps[1]).toEqual({ fired: 1, hits: 1, kills: 0 });
    }
  });
});
