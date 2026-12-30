import { describe, expect, it } from 'vitest';
import { LastSteps } from '../src/core/last-steps';
import { DEVICES } from '../src/core/data/devices';
import { newGame } from '../src/core/game';
import { ENTRIES, idx, isStaticBlocked } from '../src/core/map';
import { NightSim, type Enemy, type SimEvent } from '../src/core/night';
import { SECTOR_IDS } from '../src/core/types';
import { layout, type Tier } from './operator';
import { apart, Desk, FASTEST, FRAME } from './pictures';

/** A night whose doors are held up by hand until the light comes on whoever is still about. */
function untilDawn(night: number, seed: number, tier: Tier, crowd = 24): NightSim {
  const sim = new NightSim(night, layout({ ...newGame(seed), day: night }, tier).yard, seed);
  while (sim.outcome === 'ongoing') {
    sim.houseHp = 100;
    for (const sector of SECTOR_IDS) sim.barricades[sector].hp = Math.max(sim.barricades[sector].hp, 200);
    sim.step(FRAME);
    const alive = sim.enemies.filter(e => e.alive);
    for (const e of alive.slice(0, Math.max(0, alive.length - crowd))) e.alive = false;
  }
  expect(sim.outcome).toBe('survived');
  expect(sim.enemies.some(e => e.alive)).toBe(true);
  sim.drainEvents();
  return sim;
}

const alive = (sim: NightSim) => sim.enemies.filter(e => e.alive);
const books = (sim: NightSim) => JSON.stringify([sim.time, sim.houseHp, sim.report(), sim.toYard(newGame(1).yard), sim.barricades]);
const atWork: readonly Enemy['action'][] = ['attack', 'windup', 'charge', 'rev', 'jam', 'speech'];
const shutOf = (sim: NightSim) => new Set(sim.devices.filter(d => d.state !== 'broken' && DEVICES[d.type].blocks).map(d => idx(d.x, d.y)));

describe.each([[2, 7, 0], [3, 5, 2], [4, 42, 0], [5, 3, 3], [6, 9, 1]] as const)('the light coming on night %i, seed %i, yard %i', (night, seed, tier) => {
  it('sends everyone back to the trees, and changes nothing the morning will read', () => {
    const sim = untilDawn(night, seed, tier), before = books(sim), left = alive(sim).length, shut = shutOf(sim);
    const crowd = new LastSteps(sim, false), gone: SimEvent[] = [];
    for (let i = 0; i < 60 * 40; i++) {
      const where = new Map(alive(sim).map(e => [e.id, { x: e.x, y: e.y }]));
      gone.push(...crowd.step(FRAME));
      for (const e of alive(sim)) {
        const cell = idx(Math.floor(e.x), Math.floor(e.y));
        expect(isStaticBlocked(Math.floor(e.x), Math.floor(e.y)), `#${e.id} ${e.type} in the scenery`).toBe(false);
        if (!e.def.jumps) expect(shut.has(cell), `#${e.id} ${e.type} in a palisade`).toBe(false);
        // Nobody bolts: his pace, and what the others shove him by.
        expect(apart(e, where.get(e.id)!)).toBeLessThan(.2);
        // Two seconds on, nobody has his hands on anything.
        if (i > 150 && !e.nettedFor && !e.stunnedFor) expect(atWork).not.toContain(e.action);
      }
    }
    expect(gone.every(event => event.type === 'left')).toBe(true);
    // The rest are shut in by the yard's own palisades, and wait there.
    expect(gone.length + alive(sim).length).toBe(left);
    expect(gone.length).toBeGreaterThanOrEqual(left * .8);
    expect(books(sim)).toBe(before);
  }, 20_000);

  it('loses nobody on the picture', () => {
    const sim = untilDawn(night, seed, tier), desk = new Desk(sim);
    let last = desk.picture();
    const wrong: string[] = [];
    for (let i = 0; i < 60 * 8; i++) {
      const now = desk.after(FRAME);
      for (const [id, at] of now) {
        const before = last.get(id);
        if (!before || apart(before, at) > FASTEST / 2) wrong.push(`#${id} ${before ? `jumped ${apart(before, at).toFixed(2)} cells` : 'came out of nowhere'} ${(i * FRAME).toFixed(2)} s after dawn`);
      }
      for (const [id, before] of last) if (!now.has(id) && before.presence > .02) wrong.push(`#${id} vanished ${(i * FRAME).toFixed(2)} s after dawn`);
      last = now;
    }
    expect(wrong).toEqual([]);
  }, 20_000);
});

describe('the house falling', () => {
  /** The gate gives way with people still on their way up. */
  function untilLost(night: number, seed: number): NightSim {
    const sim = new NightSim(night, newGame(seed).yard, seed);
    const onTheWay = () => alive(sim).filter(e => e.target === 'portail' && e.action === 'walk').length;
    while (onTheWay() < 3) {
      sim.houseHp = 100;
      for (const sector of SECTOR_IDS) sim.barricades[sector].hp = 200;
      sim.step(FRAME);
    }
    sim.barricades.portail.hp = 0;
    sim.houseHp = 0;
    while (sim.outcome === 'ongoing') sim.step(FRAME);
    expect(sim.outcome).toBe('overrun');
    sim.drainEvents();
    return sim;
  }

  it.each([[4, 42], [5, 8]] as const)('lets those on their way go on, and in, night %i, seed %i', (night, seed) => {
    const sim = untilLost(night, seed), before = books(sim), crowd = new LastSteps(sim, true);
    const walkers = alive(sim).filter(e => e.target === 'portail' && e.action === 'walk');
    const far = (e: Enemy) => apart(e, { x: ENTRIES.portail.x + .5, y: ENTRIES.portail.y + .5 }), start = new Map(walkers.map(e => [e.id, far(e)]));
    const gone: SimEvent[] = [];
    for (let i = 0; i < 180; i++) gone.push(...crowd.step(FRAME));
    const inside = new Set(gone.map(event => event.type === 'crossed' && event.sector === 'portail' ? event.enemy.id : undefined));
    for (const e of walkers) expect(inside.has(e.id) || far(e) < start.get(e.id)! - 1).toBe(true);
    for (let i = 0; i < 60 * 30; i++) gone.push(...crowd.step(FRAME));
    expect(gone.length).toBeGreaterThanOrEqual(walkers.length);
    // The other doors still hold: nobody goes in through them.
    expect(gone.every(event => event.type === 'crossed' && event.sector === 'portail')).toBe(true);
    expect(books(sim)).toBe(before);
  });
});

/** The light finds one single infected on his way up, `y` cells from the edge of the lot. */
function oneWalking(y: number) {
  const sim = untilDawn(4, 42, 0), walker = alive(sim).find(e => !e.def.boss)!;
  Object.assign(walker, { x: 11.5, y, offsetX: 0, offsetY: 0, action: 'walk', moveSpeed: walker.def.speed, travel: y, nettedFor: 0, stunnedFor: 0, windup: 0 });
  sim.enemies.splice(0, sim.enemies.length, walker);
  return { sim, walker };
}

it('sends back into the trees someone who had only just come out of them', () => {
  const { sim, walker: late } = oneWalking(.4);
  const desk = new Desk(sim);
  let there = true;
  for (let t = 0; t < 4.6; t += FRAME) there = desk.after(FRAME).has(late.id);
  expect(there).toBe(false);
});

it.each([60, 144])('lets a walker come to a stop at his ease, at %i pictures a second', rate => {
  const { sim, walker } = oneWalking(2.5);
  const crowd = new LastSteps(sim, false), pace = walker.moveSpeed;
  let slowing = 0, before = walker.travel;
  for (let i = 0; i < rate * 2; i++) {
    crowd.step(1 / rate);
    const speed = (walker.travel - before) * rate;
    before = walker.travel;
    if (speed <= pace * .02) break;
    if (speed < pace * .98) slowing += 1 / rate;
  }
  // Four tenths of a second from his pace to a standstill, less the two ends of the curve.
  expect(slowing).toBeGreaterThan(.28);
  expect(slowing).toBeLessThan(.4);
});

it('lowers a blow already raised instead of dropping it', () => {
  const sim = untilDawn(4, 42, 0), brute = alive(sim).find(e => e.def.windupSeconds > 0)!;
  Object.assign(brute, { action: 'windup', windup: brute.def.windupSeconds * .4, actionSeconds: brute.def.windupSeconds * .6 });
  const crowd = new LastSteps(sim, false);
  let raised = brute.actionSeconds;
  while (brute.action === 'windup') {
    crowd.step(FRAME);
    if (brute.action !== 'windup') break;
    expect(brute.actionSeconds).toBeLessThan(raised);
    raised = brute.actionSeconds;
  }
  expect(raised).toBeLessThan(.1);
  expect(brute.windup).toBe(0);
});
