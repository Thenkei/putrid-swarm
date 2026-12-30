import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/game';
import { GRID_H, GRID_W } from '../src/core/map';
import { NightSim, type Enemy } from '../src/core/night';
import { stepOut, Treeline, type Seen as Screened } from '../src/render/treeline';
import { layout, operate, type Tier } from './operator';
import { apart, Desk, FASTEST, FRAME, type Point } from './pictures';

const NOBODY = 0.02;
/** Cells between someone and the nearest edge of the lot; negative once he is out of it. */
const inside = ({ x, y }: Point) => Math.min(x, y, GRID_W - x, GRID_H - y);

/** The first of the night, on the very step that brings him in. */
function arrival(night = 1, seed = 3) {
  const sim = new NightSim(night, newGame(seed).yard, seed);
  while (!sim.enemies.length) sim.step(FRAME);
  return { sim, enemy: sim.enemies[0]! };
}

describe('coming out of the trees', () => {
  it('starts unseen, a step outside the lot, and catches up before the first trap', () => {
    const { sim, enemy } = arrival(), trees = new Treeline(), whole = stepOut(enemy.type);
    let last = trees.enemies([enemy], sim.time, false)[0]!;
    expect(last.presence).toBe(0);
    expect(inside(last)).toBeLessThan(-.2);
    let shownAt: number | undefined;
    const from = sim.time;
    while (inside(enemy) < 2.4) {
      sim.step(FRAME);
      const now = trees.enemies([enemy], sim.time, false)[0]!, ground = apart(now, last);
      if ((now.presence ?? 1) >= 1) shownAt ??= sim.time - from;
      // Quicker than he walks, never quicker than he could.
      expect(ground).toBeLessThan(enemy.def.speed * FRAME * 2.2);
      // And his feet count the ground he covers, give or take the whole stride he hands back at the end. A step taken
      // aslant is a little shorter than the two that make it up.
      const feet = now.travel - last.travel;
      expect(Math.abs(feet - whole * Math.round(feet / whole) - ground)).toBeLessThan(.008);
      last = now;
    }
    expect(shownAt).toBeLessThan(.5);
    // From here on he is painted exactly where he is, on the same foot.
    expect(trees.enemies([enemy], sim.time, false)[0]).toBe(enemy);
    expect(whole).toBeGreaterThan(.5);
  });

  it('hands over on the same foot', () => {
    const { enemy } = arrival(), trees = new Treeline();
    trees.enemies([enemy], 0, false);
    const nearly: Enemy = { ...enemy, travel: 1.8999 };
    const [seen] = trees.enemies([nearly], 1, false);
    expect((seen!.travel - nearly.travel) / stepOut(enemy.type)).toBeCloseTo(1, 4);
    expect(apart(seen!, nearly)).toBeLessThan(1e-4);
  });

  it('leaves alone whoever the hedge has caught, for good', () => {
    const { enemy } = arrival(), trees = new Treeline();
    const caught: Enemy = { ...enemy, stunnedFor: 1, hedgeCatch: { at: 0, sector: 'portail', kind: 'wire' } as unknown as NonNullable<Enemy['hedgeCatch']> };
    expect(trees.enemies([caught], 0, false)[0]).toBe(caught);
    const free: Enemy = { ...enemy, travel: .1 };
    expect(trees.enemies([free], 2, false)[0]).toBe(free);
  });

  it('only fades in with reduced motion', () => {
    const { enemy } = arrival(), trees = new Treeline();
    const [first] = trees.enemies([enemy], 0, true);
    expect(first!.presence).toBe(0);
    expect(apart(first!, enemy)).toBe(0);
    expect(trees.enemies([enemy], .2, true)[0]!.presence).toBeGreaterThan(.3);
  });
});

describe('going back into the trees', () => {
  it('walks on until they have closed on him', () => {
    const { enemy } = arrival(), trees = new Treeline();
    // Along the hedge, as someone does who has come down it to the lane.
    const back: Enemy = { ...enemy, travel: 30, fx: 1, fy: 0, moveSpeed: .85 };
    trees.enemies([back], 0, false);
    trees.leave(back, false);
    let last: Screened = back, frames = 0;
    for (let time = FRAME; ; time += FRAME) {
      const [now] = trees.enemies([], time, false);
      if (!now) break;
      expect(now.id).toBe(enemy.id);
      expect(now.presence).toBeLessThanOrEqual(last.presence ?? 1);
      expect(apart(now, last)).toBeLessThan(.02);
      last = now;
      if (++frames > 600) throw Error('He never goes');
    }
    expect(last.presence).toBeLessThan(NOBODY);
    expect(inside(last)).toBeLessThan(-1);
    // He has turned his back on the lot.
    expect(last.fy).toBeGreaterThan(.95);
    expect(frames * FRAME).toBeGreaterThan(1.5);
  });

  it('is the same on the four cameras of one instant', () => {
    const { enemy } = arrival(), trees = new Treeline();
    trees.enemies([enemy], 0, false);
    trees.leave({ ...enemy, travel: 30 }, false);
    const first = trees.enemies([], FRAME, false);
    for (let camera = 1; camera < 4; camera++) expect(trees.enemies([], FRAME, false)).toEqual(first);
  });
});

it.each([[2, 5], [3, 11], [5, 7]] as const)('nobody comes out of nowhere or goes there, night %i, seed %i', (night, seed) => {
  const sim = new NightSim(night, layout({ ...newGame(seed), day: night }, 3 as Tier).yard, seed), desk = new Desk(sim);
  let last = desk.picture(), came = 0, went = 0;
  const wrong: string[] = [];
  while (sim.outcome === 'ongoing' && sim.time < 300) {
    operate(sim);
    sim.step(FRAME);
    const now = desk.picture();
    for (const [id, at] of now) {
      const before = last.get(id), type = sim.enemies.find(e => e.id === id)?.type;
      const staged = sim.enemies.find(e => e.id === id && (e.def.boss || e.hedgeCatch));
      if (!before) {
        came++;
        if (at.presence > NOBODY && !staged) wrong.push(`#${id} ${type} came out of nowhere at ${sim.time.toFixed(2)} s`);
      } else if (apart(before, at) > FASTEST) wrong.push(`#${id} ${type} jumped ${apart(before, at).toFixed(2)} cells at ${sim.time.toFixed(2)} s`);
    }
    for (const [id, before] of last) {
      if (now.has(id)) continue;
      went++;
      if (before.presence > NOBODY) wrong.push(`#${id} vanished (${before.as}, ${before.presence.toFixed(2)}) at ${sim.time.toFixed(2)} s`);
    }
    last = now;
  }
  expect(came).toBeGreaterThan(15);
  expect(went).toBeGreaterThan(0);
  expect(wrong).toEqual([]);
}, 20_000);
