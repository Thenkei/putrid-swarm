import { describe, expect, it } from 'vitest';
import { COMBAT } from '../src/core/data/devices';
import { epicFlag, markEpic } from '../src/core/epics';
import { newGame } from '../src/core/game';
import { FLAME_DAZZLE_SECONDS, NightSim } from '../src/core/night';
import { deserialize, serialize } from '../src/core/save';
import { carryStoveOut, kitchenView, reserveStove } from '../src/core/stove';
import { PORCH_BURST_SECONDS, PORCH_RESIDUE_SECONDS, porchLights } from '../src/render/porch-flame';
import { cameraView, project } from '../src/render/projection';
import { sectorOf } from '../src/core/map';
import type { GameState } from '../src/core/types';

const STEP = 1 / 60;
const on = (day: number, state: GameState = newGame(21)): GameState => ({ ...state, day, phase: 'day', where: 'home' });

describe('the kitchen at the refuge', () => {
  it('keeps the stove in the picture all through day 2, reserved or not', () => {
    expect(kitchenView(on(2))).toBe('usual');
    expect(kitchenView(reserveStove(on(2)))).toBe('reserved');
  });

  it('shows the cold kitchen on day 3 only when the stove went out on the doorstep', () => {
    const reserved = reserveStove(on(2));
    expect(kitchenView(on(3, reserved))).toBe('waiting');
    expect(kitchenView(on(3, carryStoveOut(reserved)))).toBe('cold');
  });

  it('shows nothing on day 3 without a reservation, nor on any other day', () => {
    expect(kitchenView(on(3))).toBeUndefined();
    expect(kitchenView(on(4, carryStoveOut(reserveStove(on(2)))))).toBeUndefined();
  });

  it('keeps the cold kitchen of a save made before the trip was recorded', () => {
    const old = deserialize(serialize(markEpic(on(3), 'stove')))!;
    expect(kitchenView(old)).toBe('cold');
  });

  it('settles the trip with its night: a reloaded night 2 has the stove back by the door', () => {
    const out: GameState = { ...carryStoveOut(reserveStove(on(2))), phase: 'night' };
    const reloaded = deserialize(serialize(out))!;
    expect(epicFlag(reloaded, 'stoveCarried')).toBe(0);
    expect(kitchenView(reloaded)).toBe('reserved');
    const dawn = deserialize(serialize({ ...out, phase: 'morning' }))!;
    expect(kitchenView({ ...dawn, day: 3, phase: 'day' })).toBe('cold');
  });
});

describe('a burst of flame on the doorstep', () => {
  it('lights the yard as the plume arrives, then holds a short reflection at the contact', () => {
    const view = cameraView('portail', { x: 0, y: 0, w: 896, h: 420 }, 1.1);
    const contact = { x: 638, y: 130 };
    const burst = { aim: 638, wind: .5, contacts: [contact] };
    const sources = (age: number) => porchLights(view, { ...burst, age });
    expect(sources(.015).length).toBeLessThan(sources(.12).length);
    expect(sources(.06).some(light => light.lift === 14)).toBe(false);
    const reflected = sources(.15).find(light => light.lift === 14)!;
    const hit = project(view, reflected.gx, reflected.gy);
    expect(hit.x).toBeCloseTo(contact.x);
    expect(hit.y).toBeCloseTo(contact.y);
    expect(sources(PORCH_BURST_SECONDS + .09)).toHaveLength(2);
    expect(sources(PORCH_RESIDUE_SECONDS)).toEqual([]);
  });

  // Two nights from the same seed walk in step until one of them is caught in the burst.
  function twins() {
    const state = newGame(8);
    const sims = [0, 1].map(() => new NightSim(2, { ...state.yard, devices: [] }, state.seed)) as [NightSim, NightSim];
    while (!sims[0].enemies.some(e => e.action === 'walk')) for (const sim of sims) sim.step(STEP);
    const id = sims[0].enemies.find(e => e.action === 'walk')!.id;
    const [burnt, spared] = sims.map(sim => sim.enemies.find(e => e.id === id)!) as [NightSim['enemies'][number], NightSim['enemies'][number]];
    for (const walker of [burnt, spared]) walker.hp = 999;
    return { sims, burnt, spared };
  }
  const walk = (sims: readonly NightSim[], seconds: number) => {
    for (let t = 0; t < Math.round(seconds / STEP); t++) for (const sim of sims) sim.step(STEP);
  };

  it('slows those it catches the way the floodlight does, then lets them go', () => {
    const { sims, burnt, spared } = twins();
    const sector = sectorOf(Math.floor(burnt.x), Math.floor(burnt.y));
    expect(sims[0].epicStrike(sector, 'flame', new Set([burnt.id]))).toBe(1);
    expect(burnt.lit).toBe(false);
    const from = { burnt: burnt.travel, spared: spared.travel };
    walk(sims, 1);
    expect(spared.travel - from.spared).toBeGreaterThan(0.2);
    expect(burnt.travel - from.burnt).toBeCloseTo((spared.travel - from.spared) * COMBAT.litSpeedMultiplier, 5);
    walk(sims, FLAME_DAZZLE_SECONDS);
    expect(burnt.dazzledFor).toBe(0);
    const later = { burnt: burnt.travel, spared: spared.travel };
    walk(sims, 0.5);
    expect(burnt.travel - later.burnt).toBeCloseTo(spared.travel - later.spared, 5);
  });

  it('leaves the walkers outside the burst at their own pace', () => {
    const { sims, burnt, spared } = twins();
    const sector = sectorOf(Math.floor(burnt.x), Math.floor(burnt.y));
    expect(sims[0].epicStrike(sector, 'flame', new Set())).toBe(0);
    walk(sims, 1);
    expect(burnt.dazzledFor).toBeUndefined();
    expect(burnt.travel).toBeCloseTo(spared.travel, 5);
  });
});
