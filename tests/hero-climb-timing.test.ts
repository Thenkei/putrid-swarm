import { describe, expect, it, vi } from 'vitest';
import { newGame } from '../src/core/game';
import { build } from '../src/core/yard';
import type { Facing } from '../src/core/types';
import { approachView, footstepSound, heroApproachShot, sampleApproach } from '../src/render/hero-approach';
import { BOARDING_VIEW } from '../src/render/car-departure';
import { project } from '../src/render/projection';

vi.mock('../src/engine/assets', () => ({ sprite: () => ({}) }));

const fresh = newGame(42);
type Post = [number, number, Facing?];
function fenced(posts: Post[]) {
  let state = { ...fresh, inventory: { ...fresh.inventory, wood: 30 } };
  for (const [x, y, facing] of posts) {
    const placed = build(state, 'fence', x, y, facing);
    if (!placed.ok) throw Error(JSON.stringify(placed.error));
    state = placed.value;
  }
  return state.yard.devices;
}

describe('the walk past player-built palisades', () => {
  it.each([0, 1, 2])('keeps the original pace and camera in the starter yard (exit %i)', visit => {
    const clear = heroApproachShot(visit, false, 1)!;
    const starter = heroApproachShot(visit, false, 1, fresh.yard.devices)!;
    expect(starter.walk).toEqual(clear.walk);
    expect(starter.climbs).toEqual([]);
    expect(starter.pace).toEqual(clear.pace);
    expect(starter.cues).toEqual(clear.cues);
    expect(approachView(starter, starter.duration, BOARDING_VIEW)).toEqual(BOARDING_VIEW);
  });

  it.each([0, 1, 2])('holds the rail and sounds the landing on the correct painting (exit %i)', visit => {
    const devices = fenced(visit === 2
      ? Array.from({ length: 7 }, (_, i) => [13 + i, 12])
      : [[12, 13, 1], [12, 14, 1], [12, 15, 1]]);
    for (const injured of [false, true]) {
      const shot = heroApproachShot(visit, injured, 1, devices)!;
      expect(shot.climbs).toHaveLength(1);
      const { at, duration, from, to, fence } = shot.climbs[0]!;
      expect(duration).toBe(injured ? 1.65 : 1.15);
      const pose = (t: number) => sampleApproach(shot, at + duration * t);
      expect(pose(-.00001).stride).toBeDefined();
      expect(pose(1.00001).stride).toBeDefined();
      for (const t of [-.00001, 0, .16, .48, .68, .82, .99, 1.00001]) {
        const hero = pose(t);
        if (t >= 0 && t < 1) {
          expect(hero.climb?.progress).toBeCloseTo(t);
          expect(hero.stride).toBeUndefined();
        }
        const view = approachView(shot, at + duration * t, BOARDING_VIEW);
        const feet = project(view, hero.position.x, hero.position.y);
        expect(feet.y - (hero.lift + 78) * view.zoom).toBeGreaterThan(0);
        expect(feet.y).toBeLessThan(view.h);
      }
      for (const axis of ['x', 'y'] as const) {
        expect(pose(-.00001).position[axis]).toBeCloseTo(from[axis], 6);
        expect(pose(.48).position[axis]).toBeCloseTo(fence[axis] + .5, 6);
        expect(pose(.82).position[axis]).toBeCloseTo(to[axis], 6);
        expect(pose(1.00001).position[axis]).toBeCloseTo(to[axis], 6);
      }
      expect(pose(.48).lift).toBeGreaterThan(22);
      expect(pose(.82).lift).toBeCloseTo(0);
      const sounds = shot.cues.filter(cue => cue.at >= at && cue.at < at + duration);
      expect(sounds).toEqual([
        { at: at + .16 * duration, sound: 'hand' },
        { at: at + .82 * duration, position: to, sound: footstepSound(to) },
      ]);
      expect(sampleApproach(shot, shot.duration).stride).toMatchObject({ halt: 7, row: 1 });
    }
  });

  it.each([0, 1, 2])('turns on a passing pose on each side of the fence (exit %i)', visit => {
    const barn = visit === 2;
    const devices = fenced(barn
      ? Array.from({ length: 7 }, (_, i) => [13 + i, 12])
      : [[12, 13, 1], [12, 14, 1], [12, 15, 1]]);
    for (const injured of [false, true]) {
      const shot = heroApproachShot(visit, injured, 1, devices)!;
      const { at, duration } = shot.climbs[0]!;
      const step = (time: number) => sampleApproach(shot, time).stride!;
      for (const stride of [step(at - 1e-5), step(at + duration + 1e-5)]) {
        expect(stride.phase % .5).toBeCloseTo(.25, 6);
        expect(stride.pivot?.body).toBe(barn ? 'left' : 'right');
        expect(stride.halt).toBeGreaterThanOrEqual(4);
      }
      if (barn) {
        expect([.25,.195,.13,.065,.01].map(dt => step(at-dt).pivot?.body))
          .toEqual(['right','inside_right','down','inside_left','left']);
      } else {
        expect([.01,.09,.17].map(dt => step(at+duration+dt).pivot?.body))
          .toEqual(['right','inside_right','down']);
      }
    }
  });

  it('uses the porch if a post blocks the barn sill, or the other jamb when only the barn survives', () => {
    const posts = fenced([[13, 9], [14, 9]]);
    expect(heroApproachShot(2, false, 1, posts)?.start).toBe('portail');
    const shot = heroApproachShot(2, false, .1, posts)!;
    expect(shot.start).toBe('grange');
    expect(shot.walk[0]!.from.y).toBeGreaterThan(10);
  });

  it('keeps his boots in frame on a long detour and rejoins the boarding camera', () => {
    const devices = fenced([[14, 12], [16, 16], [17, 16, 1]]);
    const shot = heroApproachShot(0, false, 1, devices)!;
    for (let i = 0; i < shot.duration * 60; i++) {
      const { position } = sampleApproach(shot, i / 60);
      const view = approachView(shot, i / 60, BOARDING_VIEW);
      const feet = project(view, position.x, position.y);
      expect(feet.y + 15 * view.zoom).toBeLessThan(view.h);
    }
    expect(approachView(shot, shot.duration, BOARDING_VIEW)).toEqual(BOARDING_VIEW);
  });

  it('cuts to the wagon if even the landing beyond the rail is fenced in', () => {
    const posts = fenced(Array.from({ length: 15 }, (_, i) => [17 + Math.floor(i / 5), 12 + i % 5]));
    for (const visit of [0, 1, 2]) expect(heroApproachShot(visit, false, 1, posts)).toBeNull();
  });
});
