import { describe, expect, it } from 'vitest';
import { concludeNight, newGame, startNight } from '../src/core/game';
import { ENTRIES } from '../src/core/map';
import { NightSim, NIGHT_STEP } from '../src/core/night';
import { validCorridor } from '../src/core/night-tracks';
import { deserialize, serialize } from '../src/core/save';
import type { SectorId } from '../src/core/types';

function advance(sim: NightSim, seconds: number) {
  for (let i = 0; i < Math.round(seconds / NIGHT_STEP); i++) sim.step(NIGHT_STEP);
  return sim.drainEvents();
}

function wave(shells: number, count = 2) {
  const started = startNight({ ...newGame(11), shells });
  if (!started.ok) throw Error(started.error.code);
  const state = started.value;
  const group = { sector: 'portail', type: 'shambler', count, every: 0, delay: 0 } as const;
  const plan = { breath: 0, hold: 0, dawn: 35, waves: [{ groups: [group] }] };
  const sim = new NightSim(plan, { ...state.yard, devices: [] }, 11, null, null, null, null, null, shells);
  advance(sim, 12.1);
  expect(sim.enemies.length).toBe(count);
  const actors = [...sim.enemies];
  const atDoor = (index: number, target: SectorId, offset = 0) => {
    const { x, y } = ENTRIES[target];
    sim.barricades[target].hp = 0;
    Object.assign(actors[index]!, { target, x: x + .5, y: y + .5 + offset, stunnedFor: offset ? 6 : 0 });
  };
  return { sim, state, atDoor };
}

describe('the corridor behind the monitors', () => {
  it('follows entry order across doors, even if the first camera is dark, and keeps past reports still', () => {
    const { sim, atDoor } = wave(2);
    sim.cameraLost = 'verger';
    atDoor(1, 'verger');
    advance(sim, .1);
    expect(sim.camera).not.toBe('verger');
    expect(sim.corridorStatus).toMatchObject({ phase: 'down', sector: 'verger', spent: 0, waiting: 1 });
    atDoor(0, 'grange');
    advance(sim, .2);
    const before = sim.report();
    expect(before.corridor).toEqual([
      { index: 1, damage: before.houseDamage, result: 'inside' },
      { index: 0, damage: 0, result: 'inside' },
    ]);
    advance(sim, 2.4);
    expect(sim.corridorStatus).toMatchObject({ phase: 'pump', sector: 'grange', spent: 1, waiting: 1, short: 0 });
    expect(sim.corridorStatus!.shotIn).toBeGreaterThan(0);
    expect(sim.report().corridor!.map(e => e.result)).toEqual(['shot', 'inside']);
    advance(sim, 1);
    expect(sim.shells).toBe(0);
    expect(sim.corridorStatus).toMatchObject({ phase: 'back', sector: 'grange', spent: 2, waiting: 0, short: 0 });
    expect(sim.corridorStatus!.returnIn).toBeGreaterThan(0);
    expect(advance(sim, 2)).toContainEqual({ type: 'desk_return', spent: 2 });
    expect(sim.corridorStatus).toBeNull();
    expect(before.corridor!.every(e => e.result === 'inside')).toBe(true);
    expect(validCorridor(sim.report())).toBe(true);
  });

  it('does not count down while someone is at the threshold and resets the count on a new sortie', () => {
    const { sim, atDoor } = wave(4, 3);
    atDoor(0, 'portail');
    atDoor(1, 'portail', 2);
    atDoor(2, 'portail', 3);
    advance(sim, 2.8);
    expect(sim.deskReturnIn).toBe(Infinity);
    expect(sim.corridorStatus).toMatchObject({ phase: 'watch', returnIn: null, spent: 1, waiting: 0 });
    atDoor(1, 'portail');
    advance(sim, 1);
    expect(sim.corridorStatus?.spent).toBe(2);
    atDoor(2, 'portail', 6);
    advance(sim, 2);
    expect(sim.corridorStatus).toBeNull();
    atDoor(2, 'portail');
    // Once the yard has been clear for two seconds he cuts his rest short.
    advance(sim, .1);
    expect(sim.intrudersInside).toBe(1);
    advance(sim, 2);
    expect(sim.corridorStatus).toMatchObject({ phase: 'down', spent: 0, waiting: 1 });
  });

  it('warns before the last shot, then assigns the loss to the right intruder', () => {
    const { sim, state, atDoor } = wave(1);
    atDoor(0, 'portail');
    atDoor(1, 'grange');
    advance(sim, .2);
    expect(sim.deskReturnIn).toBe(Infinity);
    expect(sim.corridorStatus).toMatchObject({ short: 1, returnIn: null, waiting: 2 });
    advance(sim, 2.6);
    expect(sim.corridorStatus).toMatchObject({ short: 1, returnIn: null, shotIn: null, spent: 1, sector: 'grange' });
    advance(sim, 1);
    expect(sim.corridorStatus).toBeNull();
    const end = concludeNight(state, sim);
    expect(end.shells).toBe(0);
    const entries = end.lastNight!.corridor!;
    expect(entries.map(e => e.result)).toEqual(['shot', 'dry']);
    expect(entries.reduce((sum, e) => sum + e.damage, 0)).toBe(state.yard.houseHp);
    expect(deserialize(serialize(end))?.lastNight?.corridor).toEqual(entries);
  });

  it('records an empty gun without a shot and discards corrupt inserts without losing the night', () => {
    const { sim, state, atDoor } = wave(0, 1);
    atDoor(0, 'portail');
    advance(sim, 1);
    const end = concludeNight(state, sim), report = end.lastNight!, entry = report.corridor![0]!;
    expect(entry).toEqual({ index: 0, damage: state.yard.houseHp, result: 'dry' });
    expect(validCorridor(report)).toBe(true);
    for (const corridor of [undefined, [], [null], [entry, entry], [{ ...entry, index: 3 }],
      [{ ...entry, result: 'shot' }], [{ ...entry, result: 'inside' }], [{ ...entry, damage: -1 }]]) {
      const loaded = deserialize(JSON.stringify({ ...end, lastNight: { ...report, corridor } }));
      expect(loaded?.lastNight?.tracks).toEqual(report.tracks);
      expect(loaded?.lastNight?.corridor).toBeUndefined();
    }
  });
});
