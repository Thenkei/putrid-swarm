import { expect, it } from 'vitest';
import { crossedStop, missedStop, postTarget, validPath } from '../src/core/post-route';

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
