import { describe, expect, it, vi } from 'vitest';
import { newGame } from '../src/core/game';
import { build } from '../src/core/yard';
import { GRAVEL } from '../src/render/car-departure';
import { departureBrush, landingLeaves } from '../src/render/departure-ground';
import { heroApproachShot } from '../src/render/hero-approach';
import { ASTRIDE, GRIP, LET_GO, railSink, TOUCHDOWN } from '../src/render/rail-load';

vi.mock('../src/engine/assets', () => ({ sprite: () => ({}) }));

function crossing(injured: boolean) {
  const game = newGame(42);
  let state = { ...game, inventory: { ...game.inventory, wood: 30 } };
  for (const y of [13, 14, 15]) {
    const placed = build(state, 'fence', 12, y, 1);
    if (!placed.ok) throw Error(JSON.stringify(placed.error));
    state = placed.value;
  }
  return heroApproachShot(0, injured, 1, state.yard.devices)!;
}

describe('physical contacts in the departure shot', () => {
  it('first takes the palm, then the full load, then rebounds with decreasing amplitude', () => {
    expect(railSink(GRIP)).toBe(0);
    expect(railSink(.215)).toBeGreaterThan(.8);
    expect(railSink(ASTRIDE)).toBeCloseTo(2.8);
    expect(railSink(LET_GO)).toBeCloseTo(0);
    expect(railSink(LET_GO + .04)).toBeLessThan(-.8);
    expect(railSink(LET_GO + .12)).toBeGreaterThan(0);
    expect(Math.abs(railSink(LET_GO + .12))).toBeLessThan(.6);
    expect(railSink(1)).toBe(0);
  });

  it.each([false, true])('uses the boot landing and lets the turf recover, one arm %s', injured => {
    const approach = crossing(injured);
    const {at, duration, to} = approach.climbs[0]!;
    const landing = at + TOUCHDOWN * duration;
    const start = 198;
    const brush = departureBrush(approach, 'reverse', approach.duration + 1.7, start);
    const atBoot = (age: number) => brush.displacement(to.x, to.y, 0, start + landing + age);
    expect(atBoot(-.02).pressure).toBe(0);
    expect(atBoot(.09).pressure).toBeCloseTo(1);
    expect(atBoot(approach.duration).pressure).toBe(0);
    const leaves = (age: number) => [...landingLeaves(approach, landing + age)];
    expect(leaves(-.01)).toEqual([]);
    const lifted = leaves(.15);
    expect(lifted).toHaveLength(5);
    expect(lifted.every(l => l.height > 0 && Math.hypot(l.x - to.x, l.y - to.y) < 1.1)).toBe(true);
    expect(leaves(.91).every(l => l.height === 0)).toBe(true);
    expect(leaves(1.4)).toEqual([]);
    expect(leaves(.15)).toEqual(lifted);
  });

  it.each(['forward','reverse','carefulReverse'] as const)('disturbs the verge at the tyre, including a mid-shot entry on %s', route => {
    const roll = -1.5;
    const brush = departureBrush(null, route, roll, 23);
    const contact = GRAVEL[route][0]!;
    const sample = (age: number) => brush.displacement(contact.x, contact.y, 0, 23 + roll + contact.at + age);
    expect(sample(-.02).pressure).toBe(0);
    expect(sample(.13).pressure).toBeCloseTo(1);
    expect(sample(10).pressure).toBe(0);
    expect(sample(.13).pressure).toBeCloseTo(1);
  });
});
