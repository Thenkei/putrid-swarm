// The town's puzzles tighten as the campaign wears on. The opening days keep the boards the game was tuned
// on; every later setting stays solvable by skill alone (tests/scavenge.test.ts proves it for each level).
import type { HaulShape } from './haul';
import type { HowlShape } from './howl';
import type { PinShape } from './pin-lock';
import type { ReachShape } from './reach';
import type { RingShape } from './ring-lock';
import type { RummageShape } from './rummage';
import type { CircuitShape } from './scavenge';
import type { StackShape } from './stack';
import type { GameState } from './types';
import type { ScaleShape } from './weighing';

export type PuzzleLevel = 0 | 1 | 2;
export const PUZZLE_LEVELS: readonly PuzzleLevel[] = [0, 1, 2];

/** First day of each level after the opening's: days 1–3 play level 0, days 4–5 level 1, days 6–7 level 2. */
const LEVEL_STARTS = [4, 6] as const;

export const puzzleLevel = ({ day }: Pick<GameState, 'day'>): PuzzleLevel =>
  LEVEL_STARTS.filter(start => day >= start).length as PuzzleLevel;

export interface PuzzleTuning {
  /** Clear a higher pile of flour to reach a narrower stack of baskets. */
  readonly basketWidth: number;
  /** More missing streets between the three surviving marks on a delivery slip. */
  readonly routeLength: number;
  /** Width of each catch band, as a share of the swing or of the turn. One hand closed on nothing is forgiven at every level: see `CATCH_FUMBLE`. */
  readonly catchWidth: number;
  readonly circuit: CircuitShape;
  /**
   * The noise is always every container's cost but one loud one's: exactly what testing the quiet ones
   * first needs. One less leaves a guess; any more only forgives careless orders. So the noise follows
   * the other two, and fewer loud containers is what tightens the pile: a third one would need a seventh
   * noise and let more careless orders through. One loud container at triple cost is as harsh as the
   * pile gets: dearer still, it could no longer be afforded late, which only steers a careless hand to
   * the safe tests.
   */
  readonly rummage: RummageShape;
  readonly scale: ScaleShape;
  /**
   * More pieces and more of them on top of the marked ones. The loose ones stay at two: a third needs a
   * floor so crowded that few throws give one, and two already cost a careless hand its spare lift.
   */
  readonly stack: StackShape;
  /** Bigger snags, so less strain is left over when one is reached. The line itself never pays out faster. */
  readonly haul: HaulShape;
  /**
   * More blows to count before the long pause, which itself gets shorter, with less warning: whoever counts still
   * gets through, whoever only pulls back in time does not for long (tests/reach.test.ts).
   */
  readonly reach: ReachShape;
  /**
   * Smaller quiet places that drift faster, and others where the howl only drops, never on the first note: that one is
   * there to learn on. It is heard from day 4, when the town hall opens.
   */
  readonly howl: HowlShape;
  /**
   * The shallow notches get closer to the deep one, then there are two of them and nothing beside a notch tells
   * which it is. Whoever goes on until the full rise opens it just the same.
   */
  readonly rings: RingShape;
  /** More pins, less room past the edge, and a pinched pin that is harder to pick out. */
  readonly pins: PinShape;
}

export const PUZZLE_CURVE: Readonly<Record<PuzzleLevel, PuzzleTuning>> = {
  0: {
    basketWidth: 88, routeLength: 5,
    catchWidth: 0.23, circuit: { side: 3, minRoute: 5 },
    rummage: { loud: 2, loudCost: 2, noise: 6 }, scale: { tags: 5, heaviest: 8 },
    stack: { pieces: 7, moves: 4, loose: 2 }, haul: { snags: 3, bite: [0.34, 0.56] },
    reach: { blows: 3, pause: 2.4, warning: 0.6 }, howl: { notes: 2, quiet: 26, drift: 0, dips: 0 },
    rings: { slope: [2, 1], shallow: [2] }, pins: { pins: 3, play: 0.15, tell: 0.1 },
  },
  1: {
    basketWidth: 74, routeLength: 6,
    catchWidth: 0.19, circuit: { side: 3, minRoute: 7 },
    rummage: { loud: 1, loudCost: 2, noise: 5 }, scale: { tags: 6, heaviest: 10 },
    stack: { pieces: 8, moves: 5, loose: 2 }, haul: { snags: 4, bite: [0.4, 0.66] },
    reach: { blows: 4, pause: 2.1, warning: 0.5 }, howl: { notes: 3, quiet: 21, drift: 8, dips: 2 },
    rings: { slope: [2, 1], shallow: [3] }, pins: { pins: 4, play: 0.125, tell: 0.08 },
  },
  2: {
    basketWidth: 62, routeLength: 7,
    catchWidth: 0.16, circuit: { side: 4, minRoute: 8 },
    rummage: { loud: 1, loudCost: 3, noise: 5 }, scale: { tags: 7, heaviest: 12 },
    stack: { pieces: 9, moves: 6, loose: 2 }, haul: { snags: 4, bite: [0.5, 0.76] },
    reach: { blows: 5, pause: 1.85, warning: 0.42 }, howl: { notes: 3, quiet: 16, drift: 14, dips: 2 },
    rings: { slope: [1, 0], shallow: [3, 3] }, pins: { pins: 5, play: 0.1, tell: 0.06 },
  },
};
