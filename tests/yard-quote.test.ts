import { describe, expect, it } from 'vitest';
import { quoteCorner, type Corner } from '../src/scenes/yard-desktop';

const size = { w: 263, h: 122 };
/** Feet of a row of palisades, from one point to another. */
const row = (from: [number, number], to: [number, number], posts = 7) => Array.from({ length: posts }, (_, i) => ({
  x: from[0] + (to[0] - from[0]) * i / (posts - 1), y: from[1] + (to[1] - from[1]) * i / (posts - 1),
}));
const covers = (at: Corner, pointer: { x: number; y: number }, foot: { x: number; y: number }) => {
  const left = at.left ? pointer.x - 25 - size.w : pointer.x + 25, top = at.above ? pointer.y - 22 - size.h : pointer.y + 22;
  return foot.x > left && foot.x < left + size.w && foot.y > top && foot.y < top + size.h;
};

describe('the price beside the pointer', () => {
  it('keeps its usual side when nothing is in the way', () => {
    expect(quoteCorner({ x: 200, y: 300 }, size, [], null)).toEqual({ left: false, above: false });
    expect(quoteCorner({ x: 500, y: 500 }, size, [], null)).toEqual({ left: true, above: true });
    expect(quoteCorner({ x: 900, y: 300 }, size, [], null)).toEqual({ left: true, above: false });
  });

  it('never lies on the row being drawn, whichever way it goes', () => {
    const middle = { x: 640, y: 330 };
    for (let turn = 0; turn < 24; turn++) {
      const angle = turn * Math.PI / 12, end = { x: middle.x + 250 * Math.cos(angle), y: middle.y + 125 * Math.sin(angle) };
      const posts = row([middle.x, middle.y], [end.x, end.y]);
      const at = quoteCorner(end, size, posts, null);
      expect(posts.filter(foot => covers(at, end, foot)), `turn ${turn}`).toEqual([]);
    }
  });

  it('does not hop from side to side while the row grows', () => {
    const start = { x: 990, y: 230 }, end = { x: 815, y: 435 };
    let held: Corner | null = null;
    let moves = 0;
    for (let i = 1; i <= 60; i++) {
      const pointer = { x: start.x + (end.x - start.x) * i / 60, y: start.y + (end.y - start.y) * i / 60 };
      const at = quoteCorner(pointer, size, row([start.x, start.y], [pointer.x, pointer.y], 2 + Math.floor(i / 10)), held);
      if (held && (at.left !== held.left || at.above !== held.above)) moves++;
      held = at;
    }
    expect(moves).toBeLessThanOrEqual(1);
  });

  it('turns to the other side rather than pass under the open house panel', () => {
    const right = 915;
    for (let x = 340; x <= 910; x += 10) {
      const at = quoteCorner({ x, y: 300 }, size, [], null, right);
      if (!at.left) expect(x + 25 + size.w).toBeLessThanOrEqual(right);
    }
  });
});
