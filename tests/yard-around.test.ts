import { describe, expect, it } from 'vitest';
import { carManeuver, departureTiming, type DepartureRoute } from '../src/core/car-path';
import { newGame } from '../src/core/game';
import { TIN_STAKE } from '../src/core/map';
import type { DeviceInstance, GameState } from '../src/core/types';
import { clearOfWagon } from '../src/render/gate-visitor';
import { yardAround } from '../src/render/yard-picture';

const monday = (flags: Record<string, number> = {}): GameState => {
  const base = newGame(11);
  return { ...base, day: 2, phase: 'day', where: 'home', hoursLeft: 11, flags: { ...base.flags, 'week.version': 1, ...flags } };
};
const TOW = { 'week.date.tow': 2 };

/** The least room between a spot and the body of the wagon on its way out, in cells. */
function room(spot: { x: number; y: number }, route: DepartureRoute): number {
  let least = Infinity;
  for (let t = 0; t <= departureTiming(route).duration; t += .02) {
    const { position, yaw } = carManeuver(t, route);
    const dx = spot.x - position.x, dy = spot.y - position.y;
    const along = Math.abs(dx * Math.sin(yaw) - dy * Math.cos(yaw)), across = Math.abs(dx * Math.cos(yaw) + dy * Math.sin(yaw));
    least = Math.min(least, Math.hypot(Math.max(0, along - 1.35), Math.max(0, across - .72)));
  }
  return least;
}

describe('the yard as the wagon leaves it and comes back to it', () => {
  it('keeps Gérard in it until he is answered, clear of the wagon', () => {
    const { mechanic } = yardAround(monday(TOW));
    expect(mechanic?.who).toBe('mechanic');
    for (const route of ['reverse', 'carefulReverse', 'forward'] as const) expect(room(mechanic!.pose(), route)).toBeGreaterThan(.6);
    expect(yardAround(monday({ ...TOW, 'week.answer.tow': 1 })).mechanic).toBeUndefined();
    expect(yardAround(monday()).mechanic).toBeUndefined();
  });

  it('never stands him on a trap, nor against the tins', () => {
    const free = clearOfWagon([]);
    const trap = { ...newGame(11).yard.devices[0]!, x: Math.floor(free.x), y: Math.floor(free.y) } satisfies DeviceInstance;
    const moved = clearOfWagon([trap]);
    expect(moved).not.toEqual(free);
    for (const spot of [free, moved]) expect(Math.hypot(spot.x - TIN_STAKE.x, spot.y - TIN_STAKE.y)).toBeGreaterThan(2);
  });

  it('shows the Mail Carrier at the gate, unless she is about to be met on the road', () => {
    expect(yardAround(monday()).gateVisitor?.who).toBe('mail');
    expect(yardAround(monday(), 'mail').gateVisitor).toBeUndefined();
    expect(yardAround(monday(), 'herd').gateVisitor?.who).toBe('mail');
    expect(yardAround(monday({ 'monday.carrier': 1 })).gateVisitor).toBeUndefined();
  });

  it('leaves the tins on their stake, but not where the wagon drives over it', () => {
    expect(yardAround(monday(), undefined, 'reverse').tinStake).toBeDefined();
    expect(yardAround(monday(), undefined, 'forward').tinStake).toBeUndefined();
    expect(room(TIN_STAKE, 'reverse')).toBeGreaterThan(.6);
    expect(room(TIN_STAKE, 'forward')).toBe(0);
  });
});
