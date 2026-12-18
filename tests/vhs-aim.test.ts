import { describe, expect, it } from 'vitest';
import { VHS_STREET_SECONDS, vhsAcross, vhsFoot, vhsHeight, vhsLaneAt, vhsStreet } from '../src/render/vhs-street';

describe('touching the actors in NIGHT IV', () => {
  for (const turn of [0, 1, 2, 3]) it('tracks a side lane into the distance on shot ' + (turn + 1), () => {
    for (const still of [false, true]) for (const lane of [-1, 1]) {
      const frame = vhsStreet(turn * VHS_STREET_SECONDS + .7, -lane, still);
      const depth = .22;
      const targets = [{ kind: 'runner', lane: 0, depth }, { kind: 'brute', lane, depth }] as const;
      const x = vhsAcross(frame, lane, depth);
      const y = vhsFoot(frame, depth) - vhsHeight(depth) / 2;
      expect(x).toBeGreaterThan(320);
      expect(x).toBeLessThan(640);
      expect(vhsLaneAt(frame, targets, x, y)).toBe(lane);
      expect(vhsLaneAt(frame, targets, frame.center, y)).toBe(0);
      // The pavement above and below an actor is still free steering space.
      expect(vhsLaneAt(frame, targets, x, 20)).toBe(0);
      expect(vhsLaneAt(frame, targets, x, 399)).toBe(0);
    }
  });

  it('uses the moving cyclist’s nearest lane and does not change the actor', () => {
    const frame = vhsStreet(8, 0, false);
    const target = { lane: -.78, depth: .6, kind: 'mail' } as const;
    const x = vhsAcross(frame, target.lane, target.depth);
    const y = vhsFoot(frame, target.depth) - vhsHeight(target.depth) / 2;
    expect(vhsLaneAt(frame, [target], x, y)).toBe(-1);
    expect(target.lane).toBe(-.78);
  });

  it('keeps steering at the outer lanes when a captured drag leaves the film', () => {
    const frame = vhsStreet(0, 0, true);
    expect([-12, 309, 320, 639, 640, 1050].map(x => vhsLaneAt(frame, [], x, 370))).toEqual([-1, -1, 0, 0, 1, 1]);
  });
});
