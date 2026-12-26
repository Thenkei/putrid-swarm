import { describe, expect, it } from 'vitest';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { BRAKE, courseStep } from '../src/core/fairground';
import { missedStop, postRoute, validPath, type PostRoute } from '../src/core/post-route';
import { INITIAL_AIM, recordAisle, recordThrow, RELEASE, TILES } from '../src/core/record-throw';
import { createRng } from '../src/core/rng';

function solve({ stops, slip }: PostRoute, path: number[] = []): number[] | undefined {
  if (path.length === slip.length) return path;
  const prev = path.at(-1);
  for (let cell = 0; cell < 9; cell++) {
    if (path.includes(cell)) continue;
    if (prev !== undefined && Math.abs(cell % 3 - prev % 3) + Math.abs(Math.floor(cell / 3) - Math.floor(prev / 3)) !== 1) continue;
    if (slip[path.length] && slip[path.length] !== stops[cell]) continue;
    const answer = solve({ stops, slip }, [...path, cell]);
    if (answer) return answer;
  }
}

describe.each(PUZZLE_LEVELS)('the grocery and post office at difficulty %i', level => {
  const { basketWidth, routeLength } = PUZZLE_CURVE[level];

  it('always prints a playable route from the same three clues, with different paths between deals', () => {
    const paths = new Set<string>();
    for (let seed = 0; seed < 180; seed++) {
      const job = postRoute(createRng(seed), routeLength);
      expect(job).toEqual(postRoute(createRng(seed), routeLength));
      expect(job.slip.filter(Boolean)).toHaveLength(3);
      expect([...job.stops].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      const path = solve(job)!;
      expect(validPath(path, routeLength)).toBe(true);
      expect(missedStop(job, path)).toBe(-1);
      expect(missedStop(job, path.slice().reverse())).toBe(0);
      paths.add(path.join(''));
    }
    expect(paths.size).toBeGreaterThan(35);
  });

  it('lets every pressing land on metal using whole slider ticks, leaving room for a shaky hand', () => {
    for (let seed = 0; seed < 160; seed++) {
      const aisle = recordAisle(createRng(seed), basketWidth);
      expect(aisle.sacks.x + aisle.sacks.width).toBeLessThan(aisle.cart.x);
      expect(aisle.cart.x + aisle.cart.width).toBeLessThan(408);
      for (let album = 0; album < 3; album++) {
        const shoot = (power: number, loft: number) => recordThrow(aisle, album, { power, loft });
        const high = shoot(100, 100);
        expect(high.hit).toBe('window');
        expect(high.at(0)).toEqual(RELEASE);
        expect(high.at(high.time).x).toBeCloseTo(408);
        expect(shoot(100, 0).hit).toBe('flour');
        expect(shoot(0, 0).hit).toBe('floor');
        const hits = Array.from({ length: 101 }, (_, power) => shoot(power, 85)).filter(shot => shot.hit === 'baskets');
        expect(hits.length).toBeGreaterThan(5);
        const quiet = hits.filter(shot => !shot.rim);
        expect(quiet.length).toBeGreaterThanOrEqual(5);
        expect(hits.some(shot => shot.rim)).toBe(true);
        for (const shot of [quiet[0]!, quiet.at(-1)!]) {
          expect(shot.at(shot.time).y).toBeCloseTo(TILES - aisle.cart.height);
        }
        for (const shot of [hits[0]!, hits.at(-1)!]) {
          const end = shot.at(shot.time);
          expect(end.x).toBeGreaterThanOrEqual(aisle.cart.x - 1e-6);
          expect(end.x).toBeLessThanOrEqual(aisle.cart.x + aisle.cart.width);
          expect(end.y).toBeLessThan(TILES - aisle.cart.height * .2);
        }
      }
    }
  });
});

it('distinguishes the wooden kick panel from the glass and the tiles', () => {
  const aisle = { cart: { x: 265, width: 62, height: 68.2 }, sacks: { x: 108, width: 93, height: 82 } };
  const shot = recordThrow(aisle, 0, { power: 100, loft: 59 });
  expect(shot.hit).toBe('door');
  expect(shot.at(shot.time).x).toBeCloseTo(408);
  expect(shot.at(shot.time).y).toBeGreaterThan(126);
  expect(shot.at(shot.time).y).toBeLessThan(TILES);
  const short = recordThrow(aisle, 0, { power: 0, loft: 0 });
  expect(short.at(short.time).y).toBeCloseTo(TILES);
});

it('gives each sleeve its own flight and keeps the initial throw short of the baskets', () => {
  const aisle = recordAisle(createRng(1), 88);
  const shots = [0, 1, 2].map(i => recordThrow(aisle, i, INITIAL_AIM));
  expect(shots.every(s => s.hit !== 'baskets')).toBe(true);
  expect(new Set(shots.map(s => s.at(0.1).x)).size).toBe(3);
});

it('accepts both ways around a missing corner and rejects a repeat, a jump or a wrapped row', () => {
  const job = { stops: [1,2,3,4,5,6,7,8,9], slip: [1,null,5,null,9] };
  for (const path of [[0,1,4,7,8], [0,3,4,5,8]]) {
    expect(validPath(path, 5)).toBe(true);
    expect(missedStop(job, path)).toBe(-1);
  }
  for (const path of [[0,1,0],[0,2],[2,3],[0,4],[-1],[9],[0,1,2,5,8,7]]) expect(validPath(path, 5)).toBe(false);
  expect(missedStop(job, [0,1,2,5,8])).toBe(2);
});

it('uses a single breath per gate even when crossing a frame boundary', () => {
  const whole = courseStep(2, BRAKE.duration, true);
  let left: number = BRAKE.duration, elapsed = 0;
  for (let i = 0; i < 40; i++) {
    const step = courseStep(.05, left, true);
    left = step.left;
    elapsed += step.elapsed;
  }
  expect(left).toBe(0);
  expect(elapsed).toBeCloseTo(whole.elapsed);
  expect(whole.elapsed).toBeCloseTo(2 - BRAKE.duration * (1 - BRAKE.speed));
  expect(courseStep(.5, left, true).elapsed).toBe(.5);
  expect(courseStep(.5, BRAKE.duration, false)).toEqual({ elapsed: .5, left: BRAKE.duration });
});
