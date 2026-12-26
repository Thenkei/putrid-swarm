import { describe, expect, it } from 'vitest';
import { PUZZLE_CURVE, PUZZLE_LEVELS } from '../src/core/difficulty';
import { createRng } from '../src/core/rng';
import { contact, covers, rubbing, Stack, STACK_FLOOR, STACK_FUMBLE, STACK_MARK, STACK_WANTED, stackCut } from '../src/core/stack';

const SEEDS = Array.from({ length: 60 }, (_, seed) => seed);
/** One spot for each way a pile is cut: long things, crowd barriers, election boards. */
const PILES = PUZZLE_LEVELS.flatMap(level => (['planks', 'barriers', 'boards'] as const).map(spot => ({ level, spot })));
const left = (pile: Stack): number[] => pile.pieces.map((_, i) => i).filter(i => !pile.isLifted(i));
const free = (pile: Stack): number[] => left(pile).filter(i => pile.resting(i).length === 0);

/** What an attentive player does: goes for a marked piece, and for whatever lies on it first. */
function nextUseful(pile: Stack): number {
  let piece = [...pile.wanted].find(i => !pile.isLifted(i))!;
  for (let above = pile.resting(piece); above.length > 0; above = pile.resting(piece)) piece = above[0]!;
  return piece;
}

it('projects chalk onto the upper piece at the crossing, including parallel and oblique pieces', () => {
  const top = { x: 30, y: 28, width: 10, length: 20, angle: 90 };
  const below = { ...top, x: 35, y: 30, width: 6, length: 36, angle: 0 };
  const parallel = rubbing(top, top);
  expect(parallel[0]!.x).toBeCloseTo(0);
  expect(parallel[2]!.y).toBeCloseTo(1);
  const points = rubbing(below, top);
  expect(points[0]!.x).toBeCloseTo(.45);
  expect(points[2]!.x).toBeCloseTo(.75);
  expect(points[0]!.y).toBeGreaterThan(1);
  expect(points[2]!.y).toBeLessThan(0);
  const skew = rubbing({ ...below, angle: 45 }, top);
  expect(skew[1]!.x - skew[0]!.x).toBeCloseTo(below.length / Math.SQRT2 / top.length);
});

describe.each(PILES)('the pile of $spot at level $level', ({ level, spot }) => {
  const shape = PUZZLE_CURVE[level].stack, cut = stackCut(spot);
  const deal = (seed: number) => new Stack(createRng(seed), shape, cut);

  it('lies plainly on the floor: every pair of pieces crosses or stands clear, and none is hidden', () => {
    for (const seed of SEEDS) {
      const { pieces } = deal(seed);
      expect(pieces).toHaveLength(shape.pieces);
      for (const [i, piece] of pieces.entries()) {
        const lean = piece.angle * Math.PI / 180;
        const halfWidth = (piece.length * Math.abs(Math.cos(lean)) + piece.width * Math.sin(lean)) / 2;
        const halfHeight = (piece.length * Math.sin(lean) + piece.width * Math.abs(Math.cos(lean))) / 2;
        expect(piece.x - halfWidth).toBeGreaterThanOrEqual(-1e-6);
        expect(piece.x + halfWidth).toBeLessThanOrEqual(STACK_FLOOR.width + 1e-6);
        expect(piece.y - halfHeight).toBeGreaterThanOrEqual(-1e-6);
        expect(piece.y + halfHeight).toBeLessThanOrEqual(STACK_FLOOR.height + 1e-6);
        for (const other of pieces.slice(i + 1)) expect(contact(piece, other, cut)).not.toBeNull();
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

  it('puts each mark where the pile leaves its piece bare', () => {
    for (const seed of SEEDS) {
      const pile = deal(seed);
      for (const marked of pile.wanted) {
        const piece = pile.pieces[marked]!, lean = piece.angle * Math.PI / 180;
        const middle = (pile.bareAt(marked) - 0.5) * piece.length;
        // All of the mark, to its four corners: half of one under another piece no longer reads as a mark.
        for (const along of [middle - STACK_MARK.length / 2, middle, middle + STACK_MARK.length / 2]) for (const across of [-STACK_MARK.width / 2, 0, STACK_MARK.width / 2]) {
          const chalk = { x: piece.x + Math.cos(lean) * along - Math.sin(lean) * across, y: piece.y + Math.sin(lean) * along + Math.cos(lean) * across };
          expect(covers(piece, chalk)).toBe(true);
          for (const above of pile.pieces.slice(marked + 1)) expect(covers(above, chalk)).toBe(false);
        }
      }
    }
  });

  it('deals the same pile again from the same seed', () => {
    expect(deal(7)).toEqual(deal(7));
    expect(deal(7).pieces).not.toEqual(deal(8).pieces);
  });
});
