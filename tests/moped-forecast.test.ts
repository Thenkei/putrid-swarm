import { describe, expect, it } from 'vitest';
import { newCampaign, newGame } from '../src/core/game';
import { NIGHT_STEP, NightSim, type MopedForecast } from '../src/core/night';
import { SECTOR_IDS, type SectorId } from '../src/core/types';

const advance = (sim: NightSim, frames: number) => {
  for (let frame = 0; frame < frames; frame++) sim.step(NIGHT_STEP);
};

function finish(preview: Generator<void, MopedForecast>) {
  let batch = preview.next();
  while (!batch.done) batch = preview.next();
  return batch.value;
}

function firstGroup(seconds: number) {
  const sim = new NightSim(1, newGame(11).yard, 11);
  advance(sim, Math.round(seconds / NIGHT_STEP));
  return sim;
}

describe('the release lever', () => {
  it.each([[18.6, 3, 0], [19.1, 1, 2]])('at %s s only counts people the moped will actually reach', (time, hits, stakes) => {
    const sim = firstGroup(time);
    const group = sim.enemies.map(e => e.id);
    expect(group).toHaveLength(3);
    const forecast = finish(sim.previewMoped('portail'));
    expect(forecast.targets).toHaveLength(hits);
    expect(forecast.traps).toEqual(Array(stakes).fill('spikes'));
    expect(sim.launchMoped('portail')).toBe(true);
    advance(sim, 155);
    const actual = sim.mopedPass!.hits.map(hit => group[hit.index]);
    expect(forecast.targets).toEqual(actual);
    expect(sim.report().tracks!.filter(t => t.finish === 'spikes')).toHaveLength(stakes);
  });

  it('finishes from the instant sampled, even if the live yard changes mid-calculation', () => {
    const sim = firstGroup(18.6);
    const early = sim.previewMoped('portail');
    expect(early.next().done).toBe(false);
    advance(sim, 30);
    expect(sim.mopedTargets('portail')).toBe(1);
    expect(finish(early).targets).toHaveLength(3);
    expect(sim.mopedRide).toBeNull();
    expect(sim.report().autoTriggers).toBe(0);
  });

  it('keeps new arrivals and dark feeds out of the advice', () => {
    const sim = firstGroup(11.9);
    expect(sim.mopedTargets('portail')).toBe(0);
    advance(sim, 7 * 60);
    sim.cameraLost = 'portail';
    expect(finish(sim.previewMoped('portail'))).toEqual({targets:[], traps:[], risksLetter:false});
    // A neighbouring camera cannot leak a walker still on the dark feed.
    sim.enemies.splice(1);
    Object.assign(sim.enemies[0]!, { x: 8.5, y: 12.5, target: 'portail' });
    sim.cameraLost = null;
    expect(sim.mopedTargets('portail')).toBe(1);
    sim.cameraLost = 'verger';
    expect(sim.mopedTargets('portail')).toBe(0);
  });

  it('honours the queued log without firing it or charging the player', () => {
    const yard = newGame(11).yard;
    const log = yard.devices.find(d => d.type === 'log')!;
    const sim = new NightSim(1, { ...yard, devices: [log] }, 11, null, { crossSeconds: .4, queueLimit: 3 });
    advance(sim, 13 * 60);
    Object.assign(sim.enemies[0]!, { x: log.x + .5, y: log.y + .5, stunnedFor: 4 });
    expect(sim.mopedTargets('portail')).toBe(1);
    expect(sim.act({kind:'look',sector:'portail'})).toBe('done');
    expect(sim.act({kind:'fire',deviceId:log.id})).toBe('waiting');
    const before = structuredClone([sim.handView(), sim.devices, sim.energy]);
    expect(finish(sim.previewMoped('portail'))).toEqual({targets:[], traps:['log'], risksLetter:false});
    expect([sim.handView(), sim.devices, sim.energy]).toEqual(before);
    sim.launchMoped('portail');
    advance(sim, 150);
    expect(sim.report().tracks![0]!.finish).toBe('log');
    // Only the next arrival, invisible when we made the forecast, takes the blast.
    expect(sim.mopedPass!.hits.map(h => h.index)).toEqual([1]);
  });

  it('never counts reinforcements that have yet to answer a speech', () => {
    const plan = { breath: 4, hold: 15, dawn: 30, waves: [{ groups: [
      { sector: 'arriere' as const, type: 'mayor' as const, count: 1, delay: 0, every: 0 },
    ] }] };
    const sim = new NightSim(plan, newGame(11).yard, 11);
    for (let i = 0; i < 30 * 60 && !sim.enemies.length; i++) sim.step(NIGHT_STEP);
    const mayor = sim.enemies[0]!;
    Object.assign(mayor.boss!, {phase:'speech',timer:.05,speechTarget:'portail'});
    expect(sim.mopedTargets('portail')).toBe(0);
    expect(sim.enemies).toHaveLength(1);
    advance(sim, 6);
    expect(sim.enemies).toHaveLength(4);
  });

  it.each([2, 5, 6, 7])('leaves the entire night %s unchanged, including subsequent arrivals and events', day => {
    const game = { ...newCampaign(17), day };
    const make = () => new NightSim(day, game.yard, game.seed, null, null, null, null, null, 28, game);
    const sim = make(), control = make();
    let samples = 0;
    for (let i = 0; i < 14400 && sim.outcome === 'ongoing'; i++) {
      if (i % 180 === 0 && sim.enemies.length && !sim.awayFromDesk) {
        const sector: SectorId = SECTOR_IDS[samples++ % 4]!;
        finish(sim.previewMoped(sector));
      }
      sim.step(NIGHT_STEP);
      control.step(NIGHT_STEP);
    }
    expect(samples).toBeGreaterThan(8);
    expect(sim.outcome).not.toBe('ongoing');
    expect(sim.drainEvents()).toEqual(control.drainEvents());
    expect(sim.report()).toEqual(control.report());
    expect(sim.devices).toEqual(control.devices);
    expect(sim.barricades).toEqual(control.barricades);
  });
});
