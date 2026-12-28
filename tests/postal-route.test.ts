import { expect, it } from 'vitest';
import { crossedStop, missedStop, postRoute, postTarget, streetOpen, validPath, type PostRoute } from '../src/core/post-route';
import { createRng } from '../src/core/rng';

const stops = [1, 2, 3, 4, 5, 6, 7, 8, 9];

it('fills the middle of a fast straight drag in either direction, never a turn or a row wrap', () => {
  for (const [a, b, middle] of [[0, 2, 1], [3, 5, 4], [6, 8, 7], [0, 6, 3], [1, 7, 4], [2, 8, 5]] as const) {
    expect(crossedStop(a, b)).toBe(middle);
    expect(crossedStop(b, a)).toBe(middle);
  }
  for (const [a, b] of [[0, 0], [1, 2], [2, 3], [2, 4], [0, 4], [0, 8], [0, 7]] as const) {
    expect(crossedStop(a, b)).toBeUndefined();
  }
});

it('counts down to printed stops without choosing a turn for a blank', () => {
  const route = { stops, slip: [1, null, 5, null, 9] };
  for (const path of [[0, 1, 4, 7, 8], [0, 3, 4, 5, 8]]) {
    expect(missedStop(route, path)).toBe(-1);
    expect(postTarget(route, path)).toBeUndefined();
    for (const n of [1, 2, 3, 4]) {
      expect(postTarget(route, path.slice(0, n))).toMatchObject({
        moves: n % 2 ? 2 : 1, stop: n < 3 ? 5 : 9, state: 'step',
      });
    }
  }
});

it('warns about a blocked street or a premature visit, while allowing both to be saved and undone', () => {
  const route = { stops, slip: [1, null, null, 6, null, 4] };
  const detour = [0, 1, 4, 5], early = [0, 3, 4, 5];
  for (const path of [detour, early]) expect(validPath(path, route.slip.length)).toBe(true);
  expect(postTarget(route, detour)).toMatchObject({ stop: 4, moves: 2, state: 'far' });
  expect(postTarget(route, early)).toMatchObject({ stop: 4, moves: 2, state: 'used' });
  expect(postTarget(route, [0, 1, 2, 5])).toMatchObject({ stop: 4, moves: 2, state: 'step' });
  expect(missedStop(route, [0, 1, 2, 5, 4, 3])).toBe(-1);
});

it('treats a blocked street in both directions, including in the distance warning', () => {
  const route: PostRoute = { stops, slip: [1, null, 5, null, 9], closed: [[1, 4]] };
  expect(validPath([1, 4], 5, route.closed)).toBe(false);
  expect(validPath([4, 1], 5, route.closed)).toBe(false);
  expect(postTarget(route, [0, 1])?.state).toBe('far');
  expect(postTarget(route, [0, 3])?.state).toBe('step');
});

it.each([5, 6, 7])('can connect every %i-stop slip from the public numbers and road signs', length => {
  for (let seed = 0; seed < 300; seed++) {
    const rng = createRng(seed), old = createRng(seed);
    const route = postRoute(rng, length, true);
    expect(route).toMatchObject(postRoute(old, length));
    expect(rng.state()).toBe(old.state());
    const closed = route.closed ?? [];
    expect(closed).toHaveLength(length - 5);
    expect(new Set(closed.flat()).size).toBe(2 * closed.length);
    // Nothing here knows which way the postman's original walk went.
    const solve = (path: number[]): number[] | undefined => {
      if (path.length === length) return path;
      const last = path.at(-1), mark = route.slip[path.length];
      for (let i = 0; i < 9; i++) {
        if (path.includes(i) || (mark && route.stops[i] !== mark)) continue;
        if (last !== undefined && !streetOpen(closed, last, i)) continue;
        const answer = solve([...path, i]);
        if (answer) return answer;
      }
    };
    const path = solve([])!;
    expect(validPath(path, length, closed)).toBe(true);
    expect(missedStop(route, path)).toBe(-1);
    for (let n = 1; n < length; n++) expect(postTarget(route, path.slice(0, n))?.state).toBe('step');
  }
});
