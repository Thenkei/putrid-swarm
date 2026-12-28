import { describe, expect, it } from 'vitest';
import { Shake } from '../src/scenes/shake';

/** Goes through these points in small steps, the way a pointer does; says after how many of them it was a shake. */
function follow(points: readonly (readonly [number, number])[], stroke = 15): number | null {
  const shake = new Shake(stroke);
  let [x, y] = [0, 0];
  for (const [index, [toX, toY]] of points.entries()) {
    const steps = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y) / 3));
    for (let i = 1; i <= steps; i++) {
      if (shake.move(x + (toX - x) * i / steps, y + (toY - y) * i / steps)) return index + 1;
    }
    [x, y] = [toX, toY];
  }
  return null;
}

describe('telling a shake from a carry', () => {
  it('knows a thing going to and fro, either way', () => {
    expect(follow([[25, 0], [-25, 0], [25, 0], [-25, 0]])).toBe(4);
    expect(follow([[0, -20], [0, 20], [0, -20], [0, 20]])).toBe(4);
  });

  it('does not mind where the shaking is done', () => {
    expect(follow([[180, 60], [150, 55], [182, 62], [150, 50], [181, 60]])).toBe(4);
  });

  it('lets a thing be carried, even by a player who changes their mind', () => {
    expect(follow([[320, 90]])).toBeNull();
    // Lifted, over to the bag, and back to its place after all.
    expect(follow([[20, -60], [300, 60], [0, 0]])).toBeNull();
  });

  it('takes no notice of a hand that trembles', () => {
    const tremble = Array.from({ length: 40 }, (_, i) => [i % 2 ? 6 : -6, i % 3 ? 5 : -5] as const);
    expect(follow(tremble)).toBeNull();
    // Nor of the small steps back on a long way.
    expect(follow([[60, 0], [52, 0], [120, 0], [111, 0], [190, 0], [180, 0], [250, 0]])).toBeNull();
  });

  it('asks for as wide a stroke as it is told', () => {
    // Small, and around where it was taken: the first half of the first stroke is too short to count.
    const gesture = [[12, 0], [-12, 0], [12, 0], [-12, 0], [12, 0]] as const;
    expect(follow(gesture, 15)).toBe(5);
    expect(follow(gesture, 30)).toBeNull();
  });
});
