import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/core/data/enemies';
import { ONE_HAND } from '../src/core/data/desk';
import { newGame } from '../src/core/game';
import { ENTRIES } from '../src/core/map';
import { NightSim, type Enemy } from '../src/core/night';
import { SECTOR_IDS, type EnemyTypeId, type SectorId } from '../src/core/types';
import { DOOR_OUTWARD, doorStance, THRESHOLDS } from '../src/house-layout';
import { crossingPose, doorFacing, setOut, shotDown, throughTheDoor } from '../src/render/door-crossing';
import { project } from '../src/render/projection';
import { apart, Desk, FASTEST, FRAME } from './pictures';

const model = (() => {
  const sim = new NightSim(1, newGame(3).yard, 3);
  while (!sim.enemies.length) sim.step(FRAME);
  return sim.enemies[0]!;
})();

/** Someone who has just set foot on this doorstep, a little to one side of it. */
function onTheStep(sector: SectorId, type: EnemyTypeId = 'shambler', aside = 0): Enemy {
  const [nx, ny] = DOOR_OUTWARD[sector], entry = ENTRIES[sector];
  return { ...model, id: 7, type, def: ENEMIES[type], target: sector, action: 'attack',
    x: entry.x + .5 + nx * .9 + (nx ? 0 : aside), y: entry.y + .5 + ny * .9 + (nx ? aside : 0) };
}

describe.each(SECTOR_IDS)('the way in through %s', sector => {
  it.each(['shambler', 'runner', 'brute', 'dog'] as const)('takes a %s from where he stood to the dark, without a jump', type => {
    for (const aside of [-.6, 0, .6]) {
      const enemy = onTheStep(sector, type, aside), crossing = setOut(enemy, sector);
      let last = crossingPose(crossing, false);
      expect(apart(last, doorStance(enemy))).toBeLessThan(1e-6);
      expect(last.presence).toBe(1);
      expect(last.inside).toBeLessThan(-.25);
      while (!throughTheDoor(crossing, false)) {
        crossing.age += FRAME;
        const now = crossingPose(crossing, false);
        expect(now.inside).toBeGreaterThanOrEqual(last.inside);
        expect(now.presence).toBeLessThanOrEqual(last.presence);
        expect(apart(now, last)).toBeLessThan(.06);
        // Still himself for as long as he is out in the yard.
        if (now.inside < 0) expect(now.presence).toBe(1);
        last = now;
      }
      expect(crossing.age).toBeGreaterThan(.6);
      expect(crossing.age).toBeLessThan(2.6);
    }
  });

  it('goes over the middle of the sill, up and away behind the jamb', () => {
    const { view, sx, sy, width } = THRESHOLDS[sector];
    const crossing = setOut(onTheStep(sector, 'shambler', .6), sector);
    while (crossingPose(crossing, false).inside < 0) crossing.age += FRAME;
    const over = crossingPose(crossing, false), at = project(view, over.x, over.y);
    expect(Math.hypot(at.x - sx, at.y - sy)).toBeLessThan(width * .25);
    while (!throughTheDoor(crossing, false)) crossing.age += FRAME;
    const gone = crossingPose(crossing, false), end = project(view, gone.x, gone.y);
    // The door opens on this side of the picture; the house is on the other.
    expect((end.x - sx) * doorFacing(sector)).toBeLessThan(-width * .5);
    expect(end.y).toBeLessThan(sy);
  });

  it('is a fade on the spot when motion is reduced', () => {
    const crossing = setOut(onTheStep(sector), sector), first = crossingPose(crossing, true);
    expect(first.presence).toBe(1);
    while (!throughTheDoor(crossing, true)) {
      crossing.age += FRAME;
      expect(apart(crossingPose(crossing, true), first)).toBeLessThan(1e-9);
    }
    expect(crossing.age).toBeLessThan(.5);
  });
});

describe('the blast from the corridor', () => {
  it('drops whoever is still on the steps where he stands', () => {
    const crossing = setOut(onTheStep('portail'), 'portail');
    crossing.age = .2;
    const pose = crossingPose(crossing, false), body = shotDown(crossing, false)!;
    expect(body).toMatchObject({ id: 7, type: 'shambler', threshold: 'portail', x: pose.x, y: pose.y, age: 0 });
  });

  it('leaves whoever is further in to the dark, and at once', () => {
    const crossing = setOut(onTheStep('portail'), 'portail');
    while (crossingPose(crossing, false).inside < .3) crossing.age += FRAME;
    const shot = crossingPose(crossing, false);
    expect(shotDown(crossing, false)).toBeUndefined();
    crossing.age += .1;
    expect(apart(crossingPose(crossing, false), shot)).toBeLessThan(1e-9);
    crossing.age += .25;
    expect(throughTheDoor(crossing, false)).toBe(true);
  });
});

/** A night with the orchard door open and `count` people on its doorstep, one behind the other. */
function openDoor(count: number) {
  const sim = new NightSim(1, newGame(3).yard, 3, null, ONE_HAND);
  while (!sim.enemies.length) sim.step(FRAME);
  sim.enemies.length = 0;
  sim.barricades.verger.hp = 0;
  const { x, y } = ENTRIES.verger;
  for (let i = 0; i < count; i++) sim.enemies.push({ ...model, id: 100 + i, target: 'verger', trampled: new Set(), x: x + .5 - 2.2 - i * 2.4, y: y + .5 });
  sim.drainEvents();
  return sim;
}

it('tells the pictures who goes in, and whom each blast is for', () => {
  const sim = openDoor(3), crossed: number[] = [], shot: number[] = [];
  for (let i = 0; i < 60 * 14; i++) {
    sim.step(FRAME);
    for (const event of sim.drainEvents()) {
      if (event.type === 'crossed' && event.sector === 'verger') crossed.push(event.enemy.id);
      if (event.type === 'house_shot' && event.sector === 'verger') shot.push(event.enemyId);
    }
  }
  expect(crossed).toEqual([100, 101, 102]);
  expect(shot).toEqual(crossed);
});

it('never lets anyone vanish from an open doorstep', () => {
  const sim = openDoor(5), desk = new Desk(sim);
  let last = desk.picture();
  const wentIn = new Set<number>(), fell = new Set<number>();
  for (let i = 0; i < 60 * 20 && sim.outcome === 'ongoing'; i++) {
    sim.step(FRAME);
    const now = desk.picture();
    for (const [id, before] of last) {
      const at = now.get(id);
      // On a doorstep one picture, he is still somewhere on the next.
      if (before.as === 'standing' && before.threshold) expect(at, `#${id} at ${sim.time.toFixed(2)} s`).toBeDefined();
      if (!at) continue;
      if (at.as === 'going in') wentIn.add(id);
      if (at.as === 'lying') fell.add(id);
      expect(apart(before, at)).toBeLessThan(FASTEST);
    }
    last = now;
  }
  expect(wentIn.size + fell.size).toBeGreaterThanOrEqual(5);
  expect(fell.size).toBeGreaterThan(0);
});
