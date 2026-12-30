import { describe, expect, it } from 'vitest';
import { GRID_H, GRID_W, isStaticBlocked, MAILBOX, roadCentre, TIN_STAKE } from '../src/core/map';
import { AT_GATE, BY_WAGON, GateVisitor, type VisitorPose } from '../src/render/gate-visitor';
import { CUTS, feet, reached, type Stepping } from '../src/render/neighbour-steps';
import { GAITS } from '../src/render/yard-visits';

const FRAME = 1 / 60;

/** Every picture of them until they are gone, or for `seconds`. */
function watched(visitor: GateVisitor, seconds = 20, building = false, still = false): VisitorPose[] {
  const poses = [visitor.pose(still)];
  for (let t = 0; t < seconds && !visitor.gone; t += FRAME) {
    visitor.advance(FRAME, building, still);
    poses.push(visitor.pose(still));
  }
  return poses;
}

describe('whoever comes to the gate', () => {
  it('waits beside the mailbox until heard', () => {
    const visitor = new GateVisitor('mail', true);
    const poses = watched(visitor, 3);
    expect(poses.at(-1)).toMatchObject({ ...AT_GATE, presence: 1, turned: 1, stride: 0 });
    expect(visitor.gone).toBe(false);
  });

  it('runs back to the road without a jump, round the mailbox, and the trees close on her', () => {
    const visitor = new GateVisitor('mail', true);
    visitor.leave();
    const poses = watched(visitor);
    expect(visitor.gone).toBe(true);
    for (let i = 1; i < poses.length; i++) {
      const from = poses[i - 1]!, to = poses[i]!;
      expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeLessThan(GAITS.mail.pace * FRAME * 1.05);
      expect(Math.abs(to.presence - from.presence)).toBeLessThan(.05);
      expect(to.presence).toBeLessThanOrEqual(from.presence);
      expect(Math.hypot(to.x - MAILBOX.x - .5, to.y - MAILBOX.y - .5)).toBeGreaterThan(.5);
    }
    // Her back is turned before she is off the grass, she runs from then on, and she is out of the lot before she fades.
    expect(poses.find(pose => pose.x < MAILBOX.x + 1)!).toMatchObject({ turned: -1, stride: 1 });
    expect(poses.filter(({ stride, turned }) => stride > 0 && turned > .5)).toEqual([]);
    const fades = poses.find(pose => pose.presence < 1)!;
    expect(fades.y).toBeGreaterThan(GRID_H);
    expect(Math.abs(fades.x - roadCentre('gate', fades.y))).toBeLessThan(.05);
    expect(poses.at(-1)!.presence).toBe(0);
  });

  it('turns back to the house and to their place when what sent them away is undone', () => {
    const visitor = new GateVisitor('mail', true);
    visitor.leave();
    expect(watched(visitor, 1).at(-1)!.turned).toBe(-1);
    visitor.stay();
    const poses = watched(visitor, 6);
    for (let i = 1; i < poses.length; i++) expect(Math.abs(poses[i]!.turned - poses[i - 1]!.turned)).toBeLessThan(.25);
    expect(poses.at(-1)).toMatchObject({ ...AT_GATE, presence: 1, turned: 1, stride: 0 });
    expect(visitor.gone).toBe(false);
  });

  it('comes up the same way, facing the house', () => {
    const visitor = new GateVisitor('camper', false);
    expect(visitor.pose(false).presence).toBe(0);
    const poses = watched(visitor, 6);
    expect(poses.every(pose => pose.turned === 1)).toBe(true);
    expect(poses.at(-1)).toMatchObject({ ...AT_GATE, presence: 1, stride: 0 });
    // The legs go on, whichever way they walk.
    for (let i = 1; i < poses.length; i++) expect(poses[i]!.trodden).toBeGreaterThanOrEqual(poses[i - 1]!.trodden);
    expect(visitor.gone).toBe(false);
  });

  it('steps aside for whoever builds, and is back after', () => {
    const visitor = new GateVisitor('mail', true);
    const away = watched(visitor, .3, true).map(pose => pose.presence);
    expect(away[1]).toBeGreaterThan(.8);
    expect(away.at(-1)).toBe(0);
    expect(watched(visitor, .3).at(-1)!.presence).toBe(1);
  });

  it('is heard step by step, fainter down the road', () => {
    const visitor = new GateVisitor('mail', true);
    visitor.leave();
    const steps: number[] = [];
    while (!visitor.gone) { const step = visitor.advance(FRAME, false, false); if (step) steps.push(step); }
    expect(steps.length).toBeGreaterThan(3);
    expect(steps).toEqual([...steps].sort((a, b) => b - a));
  });

  it('does not walk when movements are reduced', () => {
    const visitor = new GateVisitor('mail', true);
    visitor.leave();
    const poses = watched(visitor, 20, false, true);
    expect(poses.length).toBeLessThan(30);
    expect(poses.every(({ x, y, stride, turned }) => x === AT_GATE.x && y === AT_GATE.y && stride === 0 && turned === 1)).toBe(true);
    expect(poses.at(-1)!.presence).toBe(0);
  });
});

describe('Gérard, whose truck has broken down', () => {
  it('waits against the wagon, with no trap behind his legs', () => {
    expect(new GateVisitor('mechanic', true).pose(false)).toMatchObject({ ...BY_WAGON, presence: 1, turned: 1, stride: 0 });
    // Seen from the front of the house, the cells he hides are those up the screen from his feet.
    for (const back of [.5, 1, 1.5]) expect(isStaticBlocked(Math.floor(BY_WAGON.x - back), Math.floor(BY_WAGON.y - back))).toBe(true);
  });

  it('goes back to it by the track of the barn, round the wagon and the tins on their stake', () => {
    const visitor = new GateVisitor('mechanic', true);
    visitor.leave();
    const poses = watched(visitor);
    expect(visitor.gone).toBe(true);
    for (let i = 1; i < poses.length; i++) {
      const from = poses[i - 1]!, to = poses[i]!;
      expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeLessThan(.03);
      expect(Math.abs(to.presence - from.presence)).toBeLessThan(.03);
      expect(Math.hypot(to.x - TIN_STAKE.x, to.y - TIN_STAKE.y)).toBeGreaterThan(.5);
      if (to.x < GRID_W) expect(isStaticBlocked(Math.floor(to.x), Math.floor(to.y))).toBe(false);
    }
    const fades = poses.find(pose => pose.presence < 1)!;
    expect(fades.x).toBeGreaterThan(GRID_W);
    expect(Math.abs(fades.y - roadCentre('barn', fades.x))).toBeLessThan(.05);
    expect(poses.at(-1)!.presence).toBe(0);
  });
});

describe('the legs of whoever walks', () => {
  const HEIGHT = 320, walk = (steps: number, more: Partial<Stepping> = {}): Stepping => ({ steps, stride: 1, reach: .1, slope: .5, ...more });

  it('are those of the picture until they set off', () => {
    for (const cut of Object.values(CUTS)) expect(feet(cut, HEIGHT, walk(0, { stride: 0 }))).toEqual(cut.legs.map(leg => leg.foot));
  });

  it('swing ahead one after the other, without a jump', () => {
    expect([0, 1, 2].map(reached)).toEqual([-1, 1, -1]);
    for (let u = 0; u < 2; u += .01) expect(Math.abs(reached(u + .01) - reached(u))).toBeLessThan(.04);
  });

  it('keep the foot they stand on where it is on the ground, while the body goes over it', () => {
    for (const cut of Object.values(CUTS)) for (const planted of [0, 1] as const) {
      // Leg 0 is in the air for the first step and planted for the second, leg 1 the other way round.
      const from = planted === 0 ? 1.02 : .02, marks: number[] = [], heights: number[] = [];
      for (let u = 0; u < .95; u += .05) {
        const [x, y] = feet(cut, HEIGHT, walk(from + u))[planted];
        const gone = u * 2 * .1 * HEIGHT;
        marks.push(x + gone);
        heights.push(y + gone * .5);
      }
      for (const list of [marks, heights]) expect(Math.max(...list) - Math.min(...list)).toBeLessThan(.01);
    }
  });
});
