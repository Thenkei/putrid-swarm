// The pile: things thrown down across one another, two of them worth taking. What lies on what is
// all on the board, so nothing here is luck: a piece comes away when nothing rests on it, and the pile
// comes down when something does.

import type { Rng } from './rng';
import { shuffled } from './scavenge';

/** How many marked pieces a pile hides. Both must come out. */
export const STACK_WANTED = 2;

/** The floor the pile lies on, in hundredths of its width. */
export const STACK_FLOOR = { width: 100, height: 48 } as const;
/** The chalk mark on a piece worth taking, along it and across, in the same units. */
export const STACK_MARK = { length: 5.9, width: 4.5 } as const;

/** What a pile is made of, in the units of its floor. The pieces of one pile are all cut alike. */
export interface StackCut {
  readonly width: number;
  /** Picked at random between these. A steep piece is never longer than the floor is high. */
  readonly length: readonly [number, number];
  /** How far one has to come over another to lie plainly on it, and how far from parallel, in degrees. */
  readonly overlap: number;
  readonly skew: number;
  /** Every piece shows at least this much of itself, in one run as wide as a mark, for the eye and for the pointer. */
  readonly bare: number;
}

/** Planks and wrenches: where two of them meet they are drawn as a clear X, never nearly parallel, never tip to tip. */
const LONG: StackCut = { width: 5.6, length: [34, 72], overlap: 7, skew: 24, bare: 8 };
/** The spots whose pile is of wide things, which keep the proportions they have in the painting of the place. */
const WIDE: Readonly<Record<string, StackCut>> = {
  barriers: { width: 11, length: [26, 26], overlap: 3, skew: 0, bare: 6.5 },
  boards: { width: 12.5, length: [22, 22], overlap: 3, skew: 0, bare: 6.5 },
};
export const stackCut = (spot: string): StackCut => WIDE[spot] ?? LONG;

/**
 * `pieces` in the pile; `moves` is the fewest that must be lifted, marked ones included, before both are
 * out. `loose` pieces at least lie on top holding down neither: they come away freely and are wasted time,
 * so a pile always asks which piece to move and not only which one can be.
 */
export interface StackShape {
  readonly pieces: number;
  readonly moves: number;
  readonly loose: number;
}

/** A piece by its centre, in floor units, and its lean in degrees clockwise from flat. */
export interface StackPiece {
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly width: number;
  readonly angle: number;
}

/**
 * Clearing pieces that hold nothing down costs daylight. What the pile needs is part of the search, with
 * one piece too many forgiven; every one after that is a trip across the room to put it down.
 */
export const STACK_FUMBLE = { sparePieces: 1, minutesPerPiece: 5 } as const;

const { width: W, height: H } = STACK_FLOOR;
/** Two pieces that do not lie on each other leave this much floor between them. */
const CLEARANCE = 1.6;
/** From flat enough to read as thrown down to steep enough to be a target on a small screen, short pieces included. */
const LEAN = [21, 62] as const;
/** Pieces thrown before a floor is given up as too crowded, and stacking orders tried on one that filled. */
const THROWS = 400;
const ORDERS = 12;

interface Point { readonly x: number; readonly y: number }

/** Where a point lies seen from a piece: along it, then across. */
function seenFrom(piece: StackPiece, { x, y }: Point): Point {
  const a = piece.angle * Math.PI / 180, dx = x - piece.x, dy = y - piece.y;
  return { x: dx * Math.cos(a) + dy * Math.sin(a), y: dy * Math.cos(a) - dx * Math.sin(a) };
}

/** Whether a piece hides that point of the floor. */
export function covers(piece: StackPiece, point: Point): boolean {
  const { x, y } = seenFrom(piece, point);
  return Math.abs(x) <= piece.length / 2 && Math.abs(y) <= piece.width / 2;
}

/** `cross` when one plainly lies over the other, `apart` when they plainly do not touch, null for anything doubtful. */
export function contact(a: StackPiece, b: StackPiece, cut: StackCut): 'cross' | 'apart' | null {
  const turn = (b.angle - a.angle) * Math.PI / 180, along = Math.abs(Math.cos(turn)), across = Math.abs(Math.sin(turn));
  const fromA = seenFrom(a, b), fromB = seenFrom(b, a);
  // How far they would have to be pushed apart to stop touching, by the side where that is shortest; below 0, how
  // far apart they lie at least. Two rectangles are apart when a side of one of them has the whole of the other beyond it.
  const over = Math.min(
    (a.length + b.length * along + b.width * across) / 2 - Math.abs(fromA.x), (a.width + b.length * across + b.width * along) / 2 - Math.abs(fromA.y),
    (b.length + a.length * along + a.width * across) / 2 - Math.abs(fromB.x), (b.width + a.length * across + a.width * along) / 2 - Math.abs(fromB.y),
  );
  if (over <= -CLEARANCE) return 'apart';
  return over >= cut.overlap && across >= Math.sin(cut.skew * Math.PI / 180) ? 'cross' : null;
}

/** A point of the floor under a piece, that far along it from its centre and that far across. */
export function pointOnPiece({ x, y, angle }: StackPiece, along: number, across: number): Point {
  const a = angle * Math.PI / 180;
  return { x: x + Math.cos(a) * along - Math.sin(a) * across, y: y + Math.sin(a) * along + Math.cos(a) * across };
}

/** Corners of the checked piece, in fractions of the piece resting on it.
 * The chalk rubbing is clipped to their common area, even on parallel boards. */
export function rubbing(checked: StackPiece, above: StackPiece): Point[] {
  const x = checked.length / 2, y = checked.width / 2;
  return [pointOnPiece(checked, -x, -y), pointOnPiece(checked, x, -y), pointOnPiece(checked, x, y), pointOnPiece(checked, -x, y)].map(corner => {
    const local = seenFrom(above, corner);
    return { x: .5 + local.x / above.length, y: .5 + local.y / above.width };
  });
}

/** The longest run down the middle of a piece, as wide as a mark, that nothing above it hides; and how far from its centre that run's middle is. */
function longestVisible(piece: StackPiece, above: readonly StackPiece[]): { readonly run: number; readonly middle: number } {
  const step = 0.5, edge = STACK_MARK.width / 2;
  let run = 0, best = { run: 0, middle: 0 };
  for (let at = -piece.length / 2; at <= piece.length / 2; at += step) {
    run = [0, -edge, edge].some(across => above.some(other => covers(other, pointOnPiece(piece, at, across)))) ? 0 : run + step;
    // The points found bare go from `at` back to one step short of the run.
    if (run > best.run) best = { run, middle: at - (run - step) / 2 };
  }
  return best;
}

export type LiftResult = 'lifted' | 'done' | 'fell';

/** What a pile is, bottom piece first: a piece can only rest on one that comes before it. */
interface Deal {
  readonly pieces: readonly StackPiece[];
  readonly wanted: readonly [number, number];
}

function throwPiece(rng: Rng, { width, length: [shortest, longest] }: StackCut): StackPiece {
  const lean = LEAN[0] + rng.next() * (LEAN[1] - LEAN[0]);
  const angle = rng.chance(0.5) ? lean : 180 - lean;
  const a = lean * Math.PI / 180;
  const tallest = (H - width * Math.cos(a) - 1) / Math.sin(a);
  const length = Math.min(shortest + rng.next() * (longest - shortest), tallest);
  const halfWidth = (length * Math.cos(a) + width * Math.sin(a)) / 2, halfHeight = (length * Math.sin(a) + width * Math.cos(a)) / 2;
  return {
    x: halfWidth + rng.next() * (W - 2 * halfWidth),
    y: halfHeight + rng.next() * (H - 2 * halfHeight),
    length, width, angle,
  };
}

/** Where `count` pieces fall, whichever lies on which; null when one of them finds no plain place. */
function throwPieces(rng: Rng, count: number, cut: StackCut): StackPiece[] | null {
  const pieces: StackPiece[] = [];
  for (let tries = 0; pieces.length < count; tries++) {
    if (tries > THROWS) return null;
    const piece = throwPiece(rng, cut);
    if (piece.length >= cut.length[0] && pieces.every(other => contact(other, piece, cut) !== null)) pieces.push(piece);
  }
  return pieces;
}

/**
 * Two marked pieces, each held down by something, that take exactly `moves` lifts between them and leave
 * `loose` others free for nothing. `held[i]` lists the later pieces lying straight on piece `i`.
 */
function chooseWanted(held: readonly (readonly number[])[], { moves, loose }: StackShape, rng: Rng): readonly [number, number] | null {
  // Everything to lift for each piece, a bit each: it, all that lies on it, and on that. Only later pieces can, so from the top down.
  const lifts: number[] = [];
  for (let i = held.length - 1; i >= 0; i--) lifts[i] = held[i]!.reduce((all, above) => all | lifts[above]!, 1 << i);
  const pairs: [number, number][] = [];
  for (let i = 0; i < held.length; i++) for (let j = i + 1; j < held.length; j++) {
    if (!held[i]!.length || !held[j]!.length) continue;
    const both = lifts[i]! | lifts[j]!;
    if (held.filter((_, piece) => both & 1 << piece).length === moves && held.filter((above, piece) => !above.length && !(both & 1 << piece)).length >= loose) pairs.push([i, j]);
  }
  return pairs.length ? rng.pick(pairs) : null;
}

function deal(rng: Rng, shape: StackShape, cut: StackCut): Deal {
  for (;;) {
    const thrown = throwPieces(rng, shape.pieces, cut);
    if (!thrown) continue;
    // Which crosses which does not depend on what lies on top: many piles come out of one throw.
    const crossing = thrown.map(a => thrown.map(b => a !== b && contact(a, b, cut) === 'cross'));
    for (let tries = 0; tries < ORDERS; tries++) {
      const order = shuffled(thrown.map((_, i) => i), rng);
      const held = order.map((a, i) => order.flatMap((b, j) => (j > i && crossing[a]![b] ? [j] : [])));
      const wanted = chooseWanted(held, shape, rng);
      if (!wanted) continue;
      const pieces = order.map(i => thrown[i]!);
      if (pieces.every((piece, i) => longestVisible(piece, held[i]!.map(j => pieces[j]!)).run >= cut.bare)) return { pieces, wanted };
    }
  }
}

export class Stack {
  /** Bottom first: a piece can only rest on those before it. */
  readonly pieces: readonly StackPiece[];
  readonly wanted: ReadonlySet<number>;
  /** The fewest lifts that bring both marked pieces out. */
  readonly par: number;
  private readonly gone = new Set<number>();

  constructor(rng: Rng, shape: StackShape, readonly cut: StackCut) {
    const { pieces, wanted } = deal(rng, shape, cut);
    this.pieces = pieces;
    this.wanted = new Set(wanted);
    this.par = shape.moves;
  }

  /** Pieces the pile lets the player move before moving them costs anything. */
  get free(): number {
    return this.par + STACK_FUMBLE.sparePieces;
  }

  get moved(): number {
    return this.gone.size;
  }

  get found(): number {
    return [...this.wanted].filter(piece => this.gone.has(piece)).length;
  }

  /** In the order they were lifted. */
  get lifted(): readonly number[] {
    return [...this.gone];
  }

  isLifted(piece: number): boolean {
    return this.gone.has(piece);
  }

  /** The pieces still lying on `piece`. */
  resting(piece: number): number[] {
    return this.pieces.flatMap((other, i) => (i > piece && !this.gone.has(i) && contact(this.pieces[piece]!, other, this.cut) === 'cross' ? [i] : []));
  }

  /** Where along `piece`, from 0 to 1, the pile leaves most of it bare as it was thrown: the place for a mark. */
  bareAt(piece: number): number {
    const above = this.pieces.filter((other, i) => i > piece && contact(this.pieces[piece]!, other, this.cut) === 'cross');
    return 0.5 + longestVisible(this.pieces[piece]!, above).middle / this.pieces[piece]!.length;
  }

  lift(piece: number): LiftResult {
    if (this.resting(piece).length > 0) return 'fell';
    this.gone.add(piece);
    return this.found === STACK_WANTED ? 'done' : 'lifted';
  }

  /** Minutes of daylight the piece just moved cost: nothing while it is one the pile allows for. */
  get lastMinutes(): number {
    return this.moved > this.free ? STACK_FUMBLE.minutesPerPiece : 0;
  }
}
