// The pile coming down (stack-board.ts). The rules only say that it fell; this says where everything goes, from what
// really touched what, so that the player sees their own mistake happen: the piece comes out along its length, drags what
// lay on it and rubs what it lay on, each of them takes along what it touches in turn, and nothing is left as it was.

import { STACK_FLOOR, type StackPiece } from '../core/stack';

/** Where a piece ends up from where it lay: floor units and degrees clockwise, after waiting its turn (seconds). */
export interface Slip {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  readonly wait: number;
}

interface Point { readonly x: number; readonly y: number }

/** How far the piece itself comes out before the pile jams it, in floor units. Nothing it drags goes further. */
const PULL = 12;
/** The share of a movement that a piece passes on: to what weighs on it, and to what it only rubs from above. */
const GRIP = { above: .95, below: .6 } as const;
/** Pieces come down as they are let go of, not all at once: the time from one to the next, and the last one's wait. */
const NEXT = .055, LAST = .26;
/** Everything comes down turning a little, but nothing spins like a needle (degrees). */
const TUMBLE = 3.5, MOST = 26;
/** The middle of a piece stays this far inside the floor, or the fall would happen out of sight. */
const EDGE = 5;

/** Which way out is the shorter for a piece, along its own length: 1 towards its right end, -1 towards its left. */
export const wayOut = (piece: StackPiece): 1 | -1 =>
  (piece.x < STACK_FLOOR.width / 2) === (Math.cos(piece.angle * Math.PI / 180) >= 0) ? -1 : 1;

const within = (value: number, most: number): number => Math.max(-most, Math.min(most, value));
const onFloor = (from: number, by: number, size: number): number => Math.max(EDGE, Math.min(size - EDGE, from + by)) - from;

/** Where two pieces lying across each other touch: where their middles cross, never past the end of the first. */
function touch(a: StackPiece, b: StackPiece): Point {
  const p = a.angle * Math.PI / 180, q = b.angle * Math.PI / 180;
  const across = Math.sin(q - p);
  const along = Math.abs(across) < .05 ? 0 : ((b.x - a.x) * Math.sin(q) - (b.y - a.y) * Math.cos(q)) / across;
  const reach = within(along, a.length / 2);
  return { x: a.x + reach * Math.cos(p), y: a.y + reach * Math.sin(p) };
}

/** How a point of a piece moves with it. */
function carried(piece: StackPiece, slip: Slip, at: Point): Point {
  const turn = slip.turn * Math.PI / 180, armX = at.x - piece.x, armY = at.y - piece.y;
  return {
    x: slip.x + armX * (Math.cos(turn) - 1) - armY * Math.sin(turn),
    y: slip.y + armY * (Math.cos(turn) - 1) + armX * Math.sin(turn),
  };
}

/**
 * A piece caught at one point is carried and turned about its middle, as a free rod would be: held by the middle it only
 * follows, held near an end it mostly swings.
 */
export function dragged(piece: StackPiece, at: Point, by: Point): Omit<Slip, 'wait'> {
  const armX = at.x - piece.x, armY = at.y - piece.y;
  const inertia = (piece.length ** 2 + piece.width ** 2) / 12;
  const share = Math.min(1, PULL / Math.max(1e-6, Math.hypot(by.x, by.y))) / (1 + (armX ** 2 + armY ** 2) / inertia);
  const x = by.x * share, y = by.y * share;
  return { x, y, turn: (armX * y - armY * x) / inertia * 180 / Math.PI };
}

/** `resting` gives what lies directly on a piece. The pieces come bottom first, as in the pile. */
export function collapse(pieces: readonly StackPiece[], pulled: number, resting: (piece: number) => readonly number[]): Slip[] {
  const above = pieces.map((_, i) => resting(i));
  const touching = (piece: number): readonly (readonly [number, number])[] => [
    ...above[piece]!.map(other => [other, GRIP.above] as const),
    ...above.flatMap((lying, other) => (lying.includes(piece) ? [[other, GRIP.below] as const] : [])),
  ];
  const settled = (i: number, { x, y, turn }: Omit<Slip, 'wait'>, wait: number): Slip => ({
    x: onFloor(pieces[i]!.x, x, STACK_FLOOR.width), y: onFloor(pieces[i]!.y, y, STACK_FLOOR.height),
    turn: within(turn + (turn < 0 || (turn === 0 && i % 2) ? -TUMBLE : TUMBLE), MOST), wait: Math.min(LAST, wait),
  });
  // What nothing drags still feels the floor shake.
  const slips = pieces.map((_, i) => settled(i, { x: 0, y: 0, turn: 0 }, 2 * NEXT));
  const lean = pieces[pulled]!.angle * Math.PI / 180, out = wayOut(pieces[pulled]!) * PULL;
  slips[pulled] = { x: out * Math.cos(lean), y: out * Math.sin(lean), turn: 0, wait: 0 };
  // From one piece to those it touches, the nearest first: each is taken along once, by the first that catches it.
  const falling = [pulled];
  for (const by of falling) for (const [other, grip] of touching(by)) {
    if (falling.includes(other)) continue;
    falling.push(other);
    const at = touch(pieces[other]!, pieces[by]!), move = carried(pieces[by]!, slips[by]!, at);
    slips[other] = settled(other, dragged(pieces[other]!, at, { x: move.x * grip, y: move.y * grip }), slips[by]!.wait + NEXT);
  }
  return slips;
}
