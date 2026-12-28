import { describe, expect, it } from 'vitest';
import { BLADE_HALF_WIDTH, mopedLane } from '../src/core/epics';
import { ENEMIES } from '../src/core/data/enemies';
import { newGame } from '../src/core/game';
import { NightSim } from '../src/core/night';
import { mopedTally, trackCell, validPass } from '../src/core/night-tracks';
import { deserialize, serialize } from '../src/core/save';
import { SECTOR_IDS } from '../src/core/types';

function setup(withHorn = false) {
  const state = newGame(11);
  const horn = { ...state.yard.devices[0]!, type: 'horn' as const, id: 101, x: 14, y: 14 };
  const sim = new NightSim(1, { ...state.yard, devices: withHorn ? [horn] : [] }, state.seed);
  while (sim.enemies.length < 3) sim.step(1 / 60);
  return sim;
}

function ride() {
  const sim = setup();
  // One falls near the door, one takes both hits, one walks out of the smoke.
  const places = [[10.5, 14.5, 50], [10.5, 18.5, 130], [13.5, 19.5, 250]] as const;
  places.forEach(([x, y, hp], i) => Object.assign(sim.enemies[i]!, { x, y, hp, stunnedFor: 6 }));
  expect(sim.mopedTargets('portail')).toBe(3);
  expect(sim.launchMoped('portail')).toBe(true);
  for (let i = 0; i < 145; i++) sim.step(1 / 60);
  expect(sim.report().moped).toBeUndefined();
  for (let i = 0; i < 6; i++) sim.step(1 / 60);
  return sim;
}

describe('the line of the moped', () => {
  it.each(SECTOR_IDS)('estimates blade-only contacts by the %s door and respects the lateral edge', sector => {
    const sim = setup();
    const { start, ux, uy } = mopedLane(sector);
    const inside = BLADE_HALF_WIDTH - .01;
    [inside, -inside, BLADE_HALF_WIDTH + .01].forEach((side, i) => Object.assign(sim.enemies[i]!, {
      x: start.x + .6 * ux - side * uy, y: start.y + .6 * uy + side * ux, stunnedFor: 5, hp: 50,
    }));
    expect(sim.mopedTargets(sector)).toBe(2);
    expect(sim.launchMoped(sector)).toBe(true);
    for (let i = 0; i < 160; i++) sim.step(1 / 60);
    expect(sim.report().moped?.hits.map(hit => [hit.index, hit.by])).toEqual([[0, 'blades'], [1, 'blades']]);
  });

  it('predicts a crossing with the real runner speed, a net and a horn pulling him past the lane', () => {
    const sim = setup(true);
    const e = sim.enemies[0]!;
    sim.enemies.splice(1);
    Object.assign(e, { type: 'runner', def: ENEMIES.runner, x: 7.5, y: 14.5, action: 'walk', fx: 1, fy: 0, moveSpeed: ENEMIES.runner.speed });
    expect(sim.mopedTargets('portail')).toBe(1);
    e.nettedFor = 3;
    expect(sim.mopedTargets('portail')).toBe(0);
    Object.assign(e, { x: 10.5, nettedFor: 0 });
    expect(sim.mopedTargets('portail')).toBe(1);
    expect(sim.trigger(101).ok).toBe(true);
    expect(sim.mopedTargets('portail')).toBe(0);
    sim.launchMoped('portail');
    for (let i = 0; i < 160; i++) sim.step(1 / 60);
    expect(sim.mopedPass?.hits).toEqual([]);
  });

  it('anchors both strikes to real steps, counts the same person once and preserves a survivor’s trail', () => {
    const sim = ride();
    const report = sim.report();
    expect(mopedTally(report.moped!)).toEqual({ touched: 3, down: 2 });
    expect(report.moped!.hits.map(h => [h.index, h.by, h.fatal])).toEqual([
      [0, 'blades', true], [1, 'blades', false], [1, 'blast', true], [2, 'blast', false],
    ]);
    const survivor = report.moped!.hits[3]!;
    const walker = sim.enemies.find(e => e.alive)!;
    walker.x += 2;
    sim.step(1 / 60);
    const later = sim.report();
    const cells = later.tracks![survivor.index]!.cells;
    expect(cells.length).toBeGreaterThan(survivor.step + 1);
    expect(trackCell(cells[survivor.step]!)).toEqual({ x: 13, y: 19 });
    expect(validPass(later.moped, later.tracks)).toBe(true);
    const saved = { ...newGame(11), lastNight: later };
    expect(deserialize(serialize(saved))?.lastNight?.moped).toEqual(report.moped);
  });

  it('drops bad impact data without discarding the other traces or the save', () => {
    const report = ride().report();
    const pass = report.moped!;
    const first = pass.hits[0]!;
    for (const bad of [null, { ...first, step: 9999 }, { ...first, index: -1 }, { ...first, by: 'fire' }, first]) {
      const moped = { ...pass, hits: [...pass.hits, bad] };
      const loaded = deserialize(JSON.stringify({ ...newGame(11), lastNight: { ...report, moped } }));
      expect(loaded?.lastNight?.tracks).toEqual(report.tracks);
      expect(loaded?.lastNight?.moped).toBeUndefined();
    }
  });

  it('distinguishes a miss from an earlier spent moped or an old save', () => {
    const state = newGame(11);
    const sim = new NightSim(1, state.yard, state.seed);
    const before = sim.report();
    sim.launchMoped('verger');
    for (let i = 0; i < 160; i++) sim.step(1 / 60);
    expect(deserialize(serialize({ ...state, lastNight: before }))?.lastNight?.moped).toBeUndefined();
    expect(deserialize(serialize({ ...state, lastNight: sim.report() }))?.lastNight?.moped)
      .toEqual({ sector: 'verger', hits: [] });
  });
});
