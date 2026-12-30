import { describe, expect, it } from 'vitest';
import { PUZZLE_CURVE } from '../src/core/difficulty';
import { createRng } from '../src/core/rng';
import { STACK_FLOOR, Stack, stackCut, type StackPiece } from '../src/core/stack';
import { collapse, dragged, wayOut } from '../src/scenes/stack-collapse';

const flat = (x: number, y: number, angle: number, length = 40): StackPiece => ({ x, y, length, width: 5.6, angle });
const far = ({ x, y }: { x: number; y: number }) => Math.hypot(x, y);

describe('the pile coming down', () => {
  it('pulls the piece out along its own length, by the side it is nearer to', () => {
    for (const piece of [flat(30, 20, 30), flat(70, 20, 30), flat(30, 20, 150), flat(70, 20, 150)]) {
      const [slip] = collapse([piece], 0, () => []);
      expect(slip!.turn).toBe(0);
      expect(Math.sign(slip!.x)).toBe(piece.x < 50 ? -1 : 1);
      const lean = piece.angle * Math.PI / 180;
      expect(slip!.x * Math.sin(lean) - slip!.y * Math.cos(lean)).toBeCloseTo(0);
      expect(Math.sign(slip!.x * Math.cos(lean))).toBe(wayOut(piece));
    }
  });

  it('carries a piece held by the middle, and swings one caught near its end the way it is dragged', () => {
    const upright = flat(30, 24, 90), left = { x: -10, y: 0 };
    const held = dragged(upright, { x: 30, y: 24 }, left);
    const caught = dragged(upright, { x: 30, y: 8 }, left);
    expect(held).toMatchObject({ x: -10, turn: 0 });
    // Its upper end goes left: it turns counterclockwise, and its middle follows from further behind.
    expect(caught.turn).toBeLessThan(-10);
    expect(far(caught)).toBeLessThan(far(held));
  });

  it.each(['planks', 'barriers', 'boards'])('leaves nothing as it was, and nothing out of sight, in any pile of %s', spot => {
    let fallen = 0;
    for (const { stack } of Object.values(PUZZLE_CURVE)) for (let seed = 1; seed <= 40; seed++) {
      const pile = new Stack(createRng(seed), stack, stackCut(spot));
      for (let pulled = 0; pulled < pile.pieces.length; pulled++) {
        const pinning = pile.resting(pulled);
        if (!pinning.length) continue;
        fallen++;
        const slips = collapse(pile.pieces, pulled, i => pile.resting(i));
        expect(slips).toHaveLength(pile.pieces.length);
        slips.forEach((slip, i) => {
          const { x, y } = pile.pieces[i]!;
          for (const value of Object.values(slip)) expect(Number.isFinite(value)).toBe(true);
          expect(far(slip) + Math.abs(slip.turn)).toBeGreaterThan(3);
          expect(Math.abs(slip.turn)).toBeLessThanOrEqual(26);
          // The whole fall fits in the time a lost board stays up, with a moment left to look at it.
          expect(slip.wait).toBeLessThanOrEqual(.26);
          if (i === pulled) return;
          expect(x + slip.x).toBeGreaterThanOrEqual(5);
          expect(x + slip.x).toBeLessThanOrEqual(STACK_FLOOR.width - 5);
          expect(y + slip.y).toBeGreaterThanOrEqual(5);
          expect(y + slip.y).toBeLessThanOrEqual(STACK_FLOOR.height - 5);
        });
        // What weighed on it goes first, and with it.
        for (const i of pinning) expect(slips[i]!.wait).toBeLessThan(.06);
      }
    }
    expect(fallen).toBeGreaterThan(100);
  });
});
