import { describe, expect, it, vi } from 'vitest';
import { DOOR_OUTWARD, THRESHOLDS } from '../src/house-layout';
import { footfalls, heroApproachShot, sampleApproach, walkedStrides, walkPhase } from '../src/render/hero-approach';
import { CAT_BONNET_AT, CAT_LANDS_AT, CAT_SETTLES_AT, catWakeTime, sampleYardCat } from '../src/render/yard-cat';
import { groundTerrainAt } from '../src/render/terrainfield';
import { carManeuver } from '../src/render/car-departure';

// The route uses the registered feet, timing and scene geometry without drawing the atlas.
vi.mock('../src/engine/assets', () => ({ sprite: () => ({}) }));

describe('the walk from the house to the wagon', () => {
  it.each([false, true])('clears the sill before either door closes (one arm = %s)', oneArmed => {
    for (const [visit, sector] of [[0, 'portail'], [2, 'grange']] as const) {
      const shot = heroApproachShot(visit, oneArmed, 1)!;
      expect(shot.start).toBe(sector);
      const sill = THRESHOLDS[sector];
      const [nx, ny] = DOOR_OUTWARD[sector];
      const beyondSill = (at: number) => {
        const { position } = sampleApproach(shot, at);
        return (position.x - sill.gx) * nx + (position.y - sill.gy) * ny;
      };
      expect(sampleApproach(shot, 0)).toMatchObject({ opening: 0, emergence: 0 });
      expect(beyondSill(.4)).toBeLessThan(0);
      expect(sampleApproach(shot, .65).opening).toBe(1);
      expect(beyondSill(shot.intro)).toBeGreaterThan(1);
      expect(sampleApproach(shot, shot.intro).position).toEqual(shot.walk[0]!.from);
      expect(sampleApproach(shot, shot.intro - 0.0001).position.x).toBeCloseTo(shot.walk[0]!.from.x);
      expect(sampleApproach(shot, shot.intro - 0.0001).position.y).toBeCloseTo(shot.walk[0]!.from.y);
      expect(sampleApproach(shot, shot.intro + .6).opening).toBe(0);
      const atCar = sampleApproach(shot, shot.duration);
      expect(atCar.position.x).toBeCloseTo(shot.walk.at(-1)!.to.x);
      expect(atCar.position.y).toBeCloseTo(shot.walk.at(-1)!.to.y);
      expect(sampleApproach(shot, shot.duration - .12)).toEqual(atCar);
    }
  });

  it('uses the upstairs escape only while its facade can support the climb', () => {
    expect(heroApproachShot(1, false, 1)!.start).toBe('window');
    expect(heroApproachShot(1, false, .5)!.start).toBe('portail');
    expect(heroApproachShot(1, true, .1)!.start).toBe('grange');
  });

  it.each([false, true])('lowers the hero through each grip and sounds the landing on contact (one arm = %s)', oneArmed => {
    const shot = heroApproachShot(1, oneArmed, 1)!;
    const poses = new Set<number>();
    let previous = sampleApproach(shot, 0).lift;
    for (let frame = 1; frame <= Math.ceil(shot.intro * 60); frame++) {
      const hero = sampleApproach(shot, frame / 60);
      expect(hero.lift).toBeLessThanOrEqual(previous + 1e-8);
      expect(previous - hero.lift).toBeLessThan(3);
      if (hero.windowPose !== undefined) poses.add(hero.windowPose);
      previous = hero.lift;
    }
    expect([...poses]).toEqual([0, 1, 2, 3]);
    const contact = shot.cues.find(cue => cue.sound === 'step_shed' && !cue.position)!.at;
    expect(sampleApproach(shot, contact - 1 / 60).lift).toBeGreaterThan(0);
    expect(sampleApproach(shot, contact).lift).toBeCloseTo(0);
    expect(sampleApproach(shot, contact).frame).toBe(7);
  });

  it.each([0, 1, 2])('wakes the cat on an approaching boot and registers every outdoor step to its surface (exit %s)', visit => {
    for (const oneArm of [false, true]) {
      const shot = heroApproachShot(visit, oneArm, 1)!;
      const steps = shot.cues.filter(cue => cue.position);
      expect(steps.some(cue => cue.at === catWakeTime(shot))).toBe(true);
      for (const cue of steps) {
        const boots = sampleApproach(shot, cue.at).position;
        expect(cue.position).toEqual(boots);
        const terrain = groundTerrainAt(boots.x, boots.y);
        expect(cue.sound).toBe(terrain === 'gravel' ? 'step_gravel' : terrain === 'path' ? 'step_shed' : 'step_grass');
      }
      expect(steps.some(cue => cue.sound === 'step_gravel')).toBe(true);
      expect(catWakeTime(shot) + CAT_LANDS_AT).toBeLessThan(shot.duration + 1.25);
    }
  });

  it.each([0, 2])('brings a heel down on the painted walk exactly where a footstep sounds (exit %s)', visit => {
    const shot = heroApproachShot(visit, false, 1)!;
    const painted = shot.cues.filter(cue => cue.position).map(cue => sampleApproach(shot, cue.at));
    expect(painted.length).toBeGreaterThanOrEqual(3);
    for (const hero of painted) {
      const half = (2 * walkPhase(hero.pace!)) % 1;
      expect(Math.min(half, 1 - half)).toBeLessThan(1e-6);
    }
    // Driven by the ground he covers on screen, the cycle never runs backwards and never jumps more than a cel a frame.
    let previous = 0;
    for (let at = shot.intro; at < shot.duration - .2; at += 1 / 60) {
      const pace = sampleApproach(shot, at).pace!;
      expect(pace).toBeGreaterThanOrEqual(previous);
      expect(walkPhase(pace - previous)).toBeLessThan(1 / 16);
      previous = pace;
    }
  });

  it('sounds a step on every painted heel strike of a yard walk, and none once he stands still', () => {
    // A route like the full-moon night's: down the yard, down-left to the tracks, then off down-right.
    const route = [{ x: 12.4, y: 13.1 }, { x: 10.5, y: 14.7 }, { x: 10.5, y: 16.8 }, { x: 13.2, y: 17.4 }];
    const lengths = route.slice(1).map((p, i) => Math.hypot(p.x - route[i]!.x, p.y - route[i]!.y));
    const total = lengths.reduce((a, b) => a + b, 0);
    const along = (p: { x: number; y: number }) => {
      let walked = 0;
      for (let i = 1; i < route.length; i++) {
        const a = route[i - 1]!, b = route[i]!;
        const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / lengths[i - 1]! ** 2;
        if (t >= -1e-9 && t <= 1 + 1e-9 && Math.hypot(a.x + (b.x - a.x) * t - p.x, a.y + (b.y - a.y) * t - p.y) < 1e-6) return walked + t * lengths[i - 1]!;
        walked += lengths[i - 1]!;
      }
      throw new Error('off the route');
    };
    // Frame by frame at the scene's 4.4 tiles a second, and on for a second after he has arrived.
    const heard: { x: number; y: number }[] = [];
    let last = 0;
    for (let frame = 1; frame <= Math.ceil((total / 4.4 + 1) * 60); frame++) {
      const distance = frame / 60 * 4.4;
      heard.push(...footfalls(route, last, distance));
      last = distance;
    }
    expect(heard.length).toBe(Math.floor(2 * walkedStrides(route, total)));
    expect(heard.length).toBeGreaterThan(6);
    for (const fall of heard) {
      const half = 2 * walkedStrides(route, along(fall));
      expect(Math.abs(half - Math.round(half))).toBeLessThan(1e-6);
    }
    expect(footfalls(route, total, total + 5)).toEqual([]);
    expect(footfalls(route, 3, 3)).toEqual([]);
  });

  it('lands continuously on the bonnet and on the ground, then sits clear of the moving wagon', () => {
    for (const t of [CAT_BONNET_AT, CAT_LANDS_AT, CAT_SETTLES_AT]) {
      const before = sampleYardCat(t - .00001), landed = sampleYardCat(t);
      for (const axis of ['x','y','lift'] as const) expect(before[axis]).toBeCloseTo(landed[axis], 2);
      expect(landed.shadow.lift).toBe(landed.lift);
    }
    const cat = sampleYardCat(CAT_SETTLES_AT);
    expect(cat.cel).toBe(7);
    for (let t = 0; t < 6; t += .1) {
      const { position } = carManeuver(t);
      expect(Math.hypot(position.x - cat.x, position.y - cat.y)).toBeGreaterThan(3);
    }
  });
});
