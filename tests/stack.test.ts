import { describe, expect, it } from 'vitest';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { createRng } from '../src/core/rng';
import { contact, Stack, STACK_FLOOR, STACK_FUMBLE, STACK_WANTED, type StackPiece } from '../src/core/stack';

const SEEDS = Array.from({ length: 60 }, (_, seed) => seed);
const left = (pile: Stack): number[] => pile.pieces.map((_, i) => i).filter(i => !pile.isLifted(i));
const free = (pile: Stack): number[] => left(pile).filter(i => pile.resting(i).length === 0);

/** What an attentive player does: goes for a marked piece, and for whatever lies on it first. */
function nextUseful(pile: Stack): number {
  let piece = [...pile.wanted].find(i => !pile.isLifted(i))!;
  for (let above = pile.resting(piece); above.length > 0; above = pile.resting(piece)) piece = above[0]!;
  return piece;
}

describe.each(PUZZLE_LEVELS)('the pile at level %i', level => {
  const shape = PUZZLE_CURVE[level].stack;
  const deal = (seed: number) => new Stack(createRng(seed), shape);

  it('lies plainly on the floor: every pair of pieces crosses or stands clear, and none is hidden', () => {
    for (const seed of SEEDS) {
      const { pieces } = deal(seed);
      expect(pieces).toHaveLength(shape.pieces);
      for (const [i, piece] of pieces.entries()) {
        const lean = piece.angle * Math.PI / 180;
        const halfWidth = (piece.length * Math.abs(Math.cos(lean)) + STACK_FLOOR.thickness * Math.sin(lean)) / 2;
        const halfHeight = (piece.length * Math.sin(lean) + STACK_FLOOR.thickness * Math.abs(Math.cos(lean))) / 2;
        expect(piece.x - halfWidth).toBeGreaterThanOrEqual(-1e-6);
        expect(piece.x + halfWidth).toBeLessThanOrEqual(STACK_FLOOR.width + 1e-6);
        expect(piece.y - halfHeight).toBeGreaterThanOrEqual(-1e-6);
        expect(piece.y + halfHeight).toBeLessThanOrEqual(STACK_FLOOR.height + 1e-6);
        for (const other of pieces.slice(i + 1)) expect(contact(piece, other)).not.toBeNull();
      }
    }
  });

  it('always brings both marked pieces out in the promised number of lifts, and never in fewer', () => {
    for (const seed of SEEDS) {
      const pile = deal(seed);
      expect(pile.wanted.size).toBe(STACK_WANTED);
      // Neither is simply there for the taking.
      for (const piece of pile.wanted) expect(pile.resting(piece).length).toBeGreaterThan(0);
      for (;;) {
        const result = pile.lift(nextUseful(pile));
        if (result === 'done') break;
        expect(result).toBe('lifted');
        expect(pile.lastMinutes).toBe(0);
      }
      // `nextUseful` only ever lifts what has to go, so its count is the fewest there is.
      expect(pile.moved).toBe(shape.moves);
      expect(pile.par).toBe(shape.moves);
    }
  });

  it('never leaves a player stuck, but makes a careless one pay', () => {
    let wasted = 0;
    for (const seed of SEEDS) {
      const pile = deal(seed);
      const hand = createRng(seed + 1000);
      let minutes = 0;
      for (let result = 'lifted'; result === 'lifted';) {
        result = pile.lift(hand.pick(free(pile)));
        minutes += pile.lastMinutes;
      }
      expect(pile.found).toBe(STACK_WANTED);
      expect(minutes).toBe(Math.max(0, pile.moved - pile.free) * STACK_FUMBLE.minutesPerPiece);
      wasted += minutes;
    }
    // Lifting whatever is free, without asking what it holds down, goes past the spare lift on an ordinary day.
    expect(wasted / SEEDS.length).toBeGreaterThan(STACK_FUMBLE.minutesPerPiece);
  });

  it('comes down when a piece still pinned is touched, and leaves it where it was', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const pile = deal(seed);
      for (const piece of left(pile).filter(i => pile.resting(i).length > 0)) expect(pile.lift(piece)).toBe('fell');
      expect(pile.moved).toBe(0);
    }
  });

  it('puts each mark on wood the pile leaves bare', () => {
    for (const seed of SEEDS) {
      const pile = deal(seed);
      for (const marked of pile.wanted) {
        const piece = pile.pieces[marked]!;
        const from = (pile.bareAt(marked) - 0.5) * piece.length, lean = piece.angle * Math.PI / 180;
        // A stub as short as the mark, on the same line: nothing above may cross it.
        const stub: StackPiece = { ...piece, x: piece.x + Math.cos(lean) * from, y: piece.y + Math.sin(lean) * from, length: 1 };
        for (const above of pile.resting(marked)) expect(contact(stub, pile.pieces[above]!)).not.toBe('cross');
      }
    }
  });

  it('deals the same pile again from the same seed', () => {
    expect(deal(7)).toEqual(deal(7));
    expect(deal(7).pieces).not.toEqual(deal(8).pieces);
  });
});
