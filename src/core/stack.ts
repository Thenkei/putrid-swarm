// The pile: long things thrown down across one another, two of them worth taking. What lies on what is
// all on the board, so nothing here is luck: a piece comes away when nothing rests on it, and the pile
// comes down when something does.

import type { Rng } from './rng';
import { shuffled } from './scavenge';

/** How many marked pieces a pile hides. Both must come out. */
export const STACK_WANTED = 2;

/** The floor the pile lies on and the width of a piece, in hundredths of the floor's width. */
export const STACK_FLOOR = { width: 100, height: 48, thickness: 5.6 } as const;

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
  readonly angle: number;
}

/**
 * Clearing pieces that hold nothing down costs daylight. What the pile needs is part of the search, with
 * one piece too many forgiven; every one after that is a trip across the room to put it down.
 */
export const STACK_FUMBLE = { sparePieces: 1, minutesPerPiece: 5 } as const;

const { width: W, height: H, thickness: T } = STACK_FLOOR;
/** A crossing is drawn as a clear X: never nearly parallel, never at the very tip of a piece. */
const MIN_CROSSING = 24;
const CROSSING_INSET = T * 0.8;
/** Two pieces that do not cross leave this much floor between them. */
const CLEARANCE = 1.6;
/** Every piece shows at least this much of itself, in one run, for the eye and for the pointer. */
const MIN_VISIBLE = T * 1.7;
/** From flat enough to read as thrown down to steep enough to be a target on a small screen, short pieces included. */
const LEAN = [21, 62] as const;
const LENGTH = [34, 72] as const;
/** Pieces thrown before a floor is given up as too crowded, and stacking orders tried on one that filled. */
const THROWS = 400;
const ORDERS = 12;

interface Point { readonly x: number; readonly y: number }

const along = ({ x, y, angle }: StackPiece, distance: number): Point => {
  const a = angle * Math.PI / 180;
  return { x: x + Math.cos(a) * distance, y: y + Math.sin(a) * distance };
};
const tips = (piece: StackPiece): readonly [Point, Point] => [along(piece, -piece.length / 2), along(piece, piece.length / 2)];

/** Degrees between two leans, from 0 (parallel) to 90. */
function crossingAngle(a: StackPiece, b: StackPiece): number {
  const apart = Math.abs(a.angle - b.angle) % 180;
  return Math.min(apart, 180 - apart);
}

/** How far along each piece from its centre the two centre lines meet, or null when they are parallel. */
function meeting(a: StackPiece, b: StackPiece): readonly [number, number] | null {
  const p = a.angle * Math.PI / 180, q = b.angle * Math.PI / 180;
  const cross = Math.sin(q - p);
  if (Math.abs(cross) < 1e-6) return null;
  const dx = b.x - a.x, dy = b.y - a.y;
  return [(dx * Math.sin(q) - dy * Math.cos(q)) / cross, (dx * Math.sin(p) - dy * Math.cos(p)) / cross];
}

function distanceToPiece(point: Point, piece: StackPiece): number {
  const a = piece.angle * Math.PI / 180;
  const dx = point.x - piece.x, dy = point.y - piece.y;
  const on = Math.max(-piece.length / 2, Math.min(piece.length / 2, dx * Math.cos(a) + dy * Math.sin(a)));
  const nearest = along(piece, on);
  return Math.hypot(point.x - nearest.x, point.y - nearest.y);
}

/** `cross` when one plainly lies over the other, `apart` when they plainly do not touch, null for anything doubtful. */
export function contact(a: StackPiece, b: StackPiece): 'cross' | 'apart' | null {
  const met = meeting(a, b);
  const reach = (piece: StackPiece, at: number) => piece.length / 2 - Math.abs(at);
  if (met && reach(a, met[0]) >= 0 && reach(b, met[1]) >= 0) {
    const clear = crossingAngle(a, b) >= MIN_CROSSING && reach(a, met[0]) >= CROSSING_INSET && reach(b, met[1]) >= CROSSING_INSET;
    return clear ? 'cross' : null;
  }
  // Two centre lines that do not meet are nearest at one of their four tips, and no point of a piece is
  // further than half its width from its own.
  const gap = Math.min(...tips(a).map(tip => distanceToPiece(tip, b)), ...tips(b).map(tip => distanceToPiece(tip, a)));
  return gap >= T + CLEARANCE ? 'apart' : null;
}

/** The longest run of a piece's centre line that nothing above it hides, and how far from its centre that run's middle is. */
function longestVisible(piece: StackPiece, above: readonly StackPiece[]): { readonly run: number; readonly middle: number } {
  const step = 0.5;
  let run = 0, best = { run: 0, middle: 0 };
  for (let at = -piece.length / 2; at <= piece.length / 2; at += step) {
    const point = along(piece, at);
    run = above.some(other => distanceToPiece(point, other) <= T / 2) ? 0 : run + step;
    if (run > best.run) best = { run, middle: at - run / 2 };
  }
  return best;
}

export type LiftResult = 'lifted' | 'done' | 'fell';

/** What a pile is, bottom piece first: a piece can only rest on one that comes before it. */
interface Deal {
  readonly pieces: readonly StackPiece[];
  readonly wanted: readonly [number, number];
}

function throwPiece(rng: Rng): StackPiece {
  const lean = LEAN[0] + rng.next() * (LEAN[1] - LEAN[0]);
  const angle = rng.chance(0.5) ? lean : 180 - lean;
  const a = lean * Math.PI / 180;
  const tallest = (H - T * Math.cos(a) - 1) / Math.sin(a);
  const length = Math.min(LENGTH[0] + rng.next() * (LENGTH[1] - LENGTH[0]), tallest);
  const halfWidth = (length * Math.cos(a) + T * Math.sin(a)) / 2, halfHeight = (length * Math.sin(a) + T * Math.cos(a)) / 2;
  return {
    x: halfWidth + rng.next() * (W - 2 * halfWidth),
    y: halfHeight + rng.next() * (H - 2 * halfHeight),
    length, angle,
  };
}

/** Where `count` pieces fall, whichever lies on which; null when one of them finds no plain place. */
function throwPieces(rng: Rng, count: number): StackPiece[] | null {
  const pieces: StackPiece[] = [];
  for (let tries = 0; pieces.length < count; tries++) {
    if (tries > THROWS) return null;
    const piece = throwPiece(rng);
    if (piece.length >= LENGTH[0] && pieces.every(other => contact(other, piece) !== null)) pieces.push(piece);
  }
  return pieces;
}

/**
 * Two marked pieces, each held down by something, that take exactly `moves` lifts between them and leave
 * `loose` others free for nothing. `held[i]` lists the later pieces lying straight on piece `i`.
 */
function chooseWanted(held: readonly (readonly number[])[], { moves, loose }: StackShape, rng: Rng): readonly [number, number] | null {
  // Everything to lift for each piece: it, all that lies on it, and on that. Only later pieces can, so from the top down.
  const lifts: Set<number>[] = [];
  for (let i = held.length - 1; i >= 0; i--) lifts[i] = new Set([i, ...held[i]!.flatMap(above => [...lifts[above]!])]);
  const pairs: [number, number][] = [];
  for (let i = 0; i < held.length; i++) for (let j = i + 1; j < held.length; j++) {
    if (!held[i]!.length || !held[j]!.length) continue;
    const both = new Set([...lifts[i]!, ...lifts[j]!]);
    if (both.size === moves && held.filter((above, piece) => !above.length && !both.has(piece)).length >= loose) pairs.push([i, j]);
  }
  return pairs.length ? rng.pick(pairs) : null;
}

function deal(rng: Rng, shape: StackShape): Deal {
  for (;;) {
    const thrown = throwPieces(rng, shape.pieces);
    if (!thrown) continue;
    // Which crosses which does not depend on what lies on top: many piles come out of one throw.
    const crossing = thrown.map(a => thrown.map(b => a !== b && contact(a, b) === 'cross'));
    for (let tries = 0; tries < ORDERS; tries++) {
      const order = shuffled(thrown.map((_, i) => i), rng);
      const held = order.map((a, i) => order.flatMap((b, j) => (j > i && crossing[a]![b] ? [j] : [])));
      const wanted = chooseWanted(held, shape, rng);
      if (!wanted) continue;
      const pieces = order.map(i => thrown[i]!);
      if (pieces.every((piece, i) => longestVisible(piece, held[i]!.map(j => pieces[j]!)).run >= MIN_VISIBLE)) return { pieces, wanted };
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

  constructor(rng: Rng, shape: StackShape) {
    const { pieces, wanted } = deal(rng, shape);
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
    return this.pieces.flatMap((other, i) => (i > piece && !this.gone.has(i) && contact(this.pieces[piece]!, other) === 'cross' ? [i] : []));
  }

  /** Where along `piece`, from 0 to 1, the pile leaves most of it bare as it was thrown: the place for a mark. */
  bareAt(piece: number): number {
    const above = this.pieces.filter((other, i) => i > piece && contact(this.pieces[piece]!, other) === 'cross');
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
