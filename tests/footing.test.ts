import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/game';
import { ENTRIES } from '../src/core/map';
import { NightSim, type Enemy } from '../src/core/night';
import { build } from '../src/core/yard';
import { doorStance } from '../src/house-layout';
import { Footing, standing } from '../src/render/footing';
import { layout, operate, type Tier } from './operator';
import { apart, Desk, FASTEST, FRAME, type Point } from './pictures';

/** A villager at work on the gate, with a log hanging over him. */
function atTheGate(night: number, seed: number) {
  const game = newGame(seed);
  const stocked = { ...game, hoursLeft: 12, inventory: { wood: 60, scrap: 60, wire: 60, battery: 60, springs: 60 }, yard: { ...game.yard, devices: [] } };
  const yard = [[10, 14], [9, 14], [11, 14]].map(([x, y]) => build(stocked, 'log', x!, y!)).find(result => result.ok);
  if (!yard?.ok) throw Error('No room for a log at the gate');
  const sim = new NightSim(night, yard.value.yard, seed);
  const log = sim.devices[0]!;
  for (let i = 0; i < 60 * 90; i++) {
    sim.step(FRAME);
    sim.drainEvents();
    const enemy = sim.enemies.find(e => e.alive && !e.def.boss && e.action === 'attack' && e.target === 'portail'
      && Math.hypot(e.x - log.x - .5, e.y - log.y - .5) < 1.6);
    if (enemy) return { sim, log, enemy };
  }
  throw Error('Nobody reached the gate');
}

describe('a blow taken on the doorstep', () => {
  it.each([['falls', 1, 1], ['falls', 3, 7], ['gets up again', 1, 42], ['gets up again', 3, 1]] as const)(
    'throws whoever %s from where he stood, night %i, seed %i', (end, night, seed) => {
      const { sim, log, enemy } = atTheGate(night, seed);
      if (end === 'gets up again') enemy.hp = 999;
      const desk = new Desk(sim);
      const doorstep = desk.picture().get(enemy.id)!;
      expect(doorstep.threshold).toBe('portail');
      // The painted step is a long one: this is what used to be lost at once.
      expect(apart(doorstep, enemy)).toBeGreaterThan(1);
      expect(sim.trigger(log.id).ok).toBe(true);
      let last: Point = doorstep, farthest = 0;
      for (let i = 0; i < 45; i++) {
        sim.step(FRAME);
        const now = desk.picture().get(enemy.id);
        if (!now) throw Error(`Not on the picture ${i} frames after the release`);
        expect(apart(last, now)).toBeLessThan(FASTEST);
        farthest = Math.max(farthest, apart(doorstep, now));
        last = now;
      }
      expect(farthest).toBeGreaterThan(1.2);
      if (end === 'falls') {
        // Still, and where the simulation left the body: the stain is there too.
        const body = desk.fallen.find(b => b.id === enemy.id)!;
        expect(apart(last, body)).toBeLessThan(.01);
      }
    });
});

it('never cuts from one place to another in a whole night at the doors', () => {
  const night = 6, seed = 7;
  const sim = new NightSim(night, layout({ ...newGame(seed), day: night }, night as Tier).yard, seed);
  const desk = new Desk(sim);
  let last = desk.picture(), blows = 0;
  const cuts: string[] = [];
  while (sim.outcome === 'ongoing' && sim.time < 420) {
    operate(sim);
    sim.step(FRAME);
    const now = desk.picture();
    for (const [id, at] of now) {
      const before = last.get(id);
      if (!before) continue;
      if (at.as === 'lying' && before.as === 'standing') blows++;
      if (apart(before, at) > FASTEST) cuts.push(`#${id} ${apart(before, at).toFixed(2)} cells at ${sim.time.toFixed(2)} s`);
    }
    last = now;
  }
  expect(blows).toBeGreaterThan(30);
  expect(cuts).toEqual([]);
}, 20_000);

describe('the step onto a doorstep', () => {
  const enemy = () => atTheGate(1, 1).enemy;

  it('is left alone while he walks up to the door and works on it', () => {
    const { sim, enemy: at } = atTheGate(1, 1);
    const footing = new Footing();
    for (let i = 0; i < 120 && at.alive; i++) {
      sim.step(FRAME);
      const [seen] = footing.enemies([at], sim.time);
      expect(standing(seen!)).toEqual(doorStance(at));
    }
  });

  it('runs out where he now is, without going past it', () => {
    const footing = new Footing(), at = enemy();
    const doorstep = standing(footing.enemies([at], 0)[0]!);
    const pinned: Enemy = { ...at, crawlDepth: 1, action: 'idle' };
    let left = apart(doorstep, pinned);
    for (let i = 1; i <= 45; i++) {
      const now = apart(standing(footing.enemies([pinned], i * FRAME)[0]!), pinned);
      expect(now).toBeLessThanOrEqual(left + 1e-9);
      left = now;
    }
    expect(left).toBe(0);
    // Nothing is left on him, not even a copy.
    expect(footing.enemies([pinned], 46 * FRAME)[0]).toBe(pinned);
  });

  it('is the same on the four cameras of one instant', () => {
    const footing = new Footing(), at = enemy();
    footing.enemies([at], 0);
    const pinned: Enemy = { ...at, crawlDepth: 1, action: 'idle' };
    const first = footing.enemies([pinned], FRAME);
    expect(standing(first[0]!)).not.toEqual(doorStance(pinned));
    for (let camera = 1; camera < 4; camera++) expect(footing.enemies([pinned], FRAME)).toEqual(first);
  });

  it('is forgotten once nobody has been filming for a while', () => {
    const footing = new Footing(), at = enemy();
    footing.enemies([at], 0);
    const pinned: Enemy = { ...at, crawlDepth: 1, action: 'idle' };
    expect(footing.enemies([pinned], 3)[0]).toBe(pinned);
  });

  it('holds for someone shoved off his work for an instant', () => {
    const at = enemy(), entry = ENTRIES.portail;
    const shoved: Enemy = { ...at, x: entry.x + .5, y: entry.y + .5 + 1.34 };
    expect(doorStance(shoved).threshold).toBe('portail');
    expect(doorStance({ ...shoved, y: entry.y + .5 + 1.6 }).threshold).toBeUndefined();
  });
});

describe('turning back from a door', () => {
  it('takes him off the boards with his first stride, and his feet know it', () => {
    const { enemy } = atTheGate(1, 1), footing = new Footing();
    let last = standing(footing.enemies([enemy], 0)[0]!);
    const step = apart(last, enemy);
    expect(step).toBeGreaterThan(1);
    const back: Enemy = { ...enemy, ebb: true, action: 'walk', gripTarget: null, blowRecovery: 0 };
    const pace = back.def.speed * FRAME;
    let walked = 0;
    for (let i = 1; walked < 4; i++) {
      Object.assign(back, { y: back.y + pace, travel: back.travel + pace });
      walked += pace;
      const now = standing(footing.enemies([{ ...back }], i * FRAME)[0]!), ground = apart(now, last);
      // He makes the step good on top of his own walk, and covers all of it on foot.
      expect(ground).toBeGreaterThan(pace * .99);
      expect(ground).toBeLessThan(pace * (1.1 + step));
      expect(now.travel - last.travel).toBeCloseTo(ground, 6);
      last = now;
    }
    expect(apart(last, back)).toBeLessThan(step * .04);
  });
});
