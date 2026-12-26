// The postman had every delivery on the Minitel. What's left of a carbon copy gives
// numbered stops and the number of streets between them. Any walk that fits will do.
import type { Rng } from './rng';
import { shuffled } from './scavenge';

const CELLS = Array.from({ length: 9 }, (_, i) => i);

/** Cell indices in reading order. A street is blocked in both directions. */
export type Street = readonly [number, number];

export interface PostRoute {
  /** Stop numbers in reading order on the terminal. */
  readonly stops: readonly number[];
  /** A blank on the slip stands for one other stop. */
  readonly slip: readonly (number | null)[];
  readonly closed?: readonly Street[];
}

export const neighbours = (a: number, b: number): boolean =>
  Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) + Math.abs(a % 3 - b % 3) === 1;

export function streetOpen(closed: readonly Street[] | undefined, a: number, b: number): boolean {
  return neighbours(a, b) && !closed?.some(([u, v]) => u === Math.min(a, b) && v === Math.max(a, b));
}

/** Leave the original walk intact. Prefer the other way round a corner at a
 * washed-out stop. Keep the signs apart so a key never has two barriers. */
function closures(path: readonly number[], middle: number, stops: readonly number[]): Street[] {
  const detours = new Set<number>();
  const street = (a: number, b: number) => Math.min(a, b) * CELLS.length + Math.max(a, b);
  for (let i = 1; i < path.length - 1; i++) {
    if (i === middle) continue;
    const crossing = CELLS.find(n => !path.includes(n) && neighbours(n, path[i - 1]!) && neighbours(n, path[i + 1]!));
    if (crossing !== undefined) {
      detours.add(street(crossing, path[i - 1]!));
      detours.add(street(crossing, path[i + 1]!));
    }
  }
  const unused: Street[] = [];
  for (const a of CELLS) for (const b of CELLS) {
    if (a >= b || !neighbours(a, b)) continue;
    if (path.includes(a) && path.includes(b) && Math.abs(path.indexOf(a) - path.indexOf(b)) === 1) continue;
    unused.push([a, b]);
  }
  // The shuffled stop numbers break ties, so a save needs only the rule and
  // the campaign's random cursor never advances for the roadworks.
  const rank = ([a, b]: Street) => (detours.has(street(a, b)) ? 0 : 100) + stops[a]! * 10 + stops[b]!;
  for (const first of unused.sort((a, b) => rank(a) - rank(b))) {
    if (path.length === 6) return [first];
    const second = unused.find(other => !other.some(i => first.includes(i)));
    if (second) return [first, second];
  }
  throw new Error('Postal route leaves no room for signs');
}

/** Two samples of a continuous drag. Never infer which way someone turned. */
export function crossedStop(a: number, b: number): number | undefined {
  const gap = Math.abs(a - b);
  if (gap === 6 || (gap === 2 && Math.floor(a / 3) === Math.floor(b / 3))) return (a + b) / 2;
  return undefined;
}

export function postRoute(rng: Rng, length: number, roadworks = false): PostRoute {
  const stops = shuffled(CELLS.map(i => i + 1), rng);
  // Grow an actual walk, backtracking out of dead ends. Never ask the player to guess
  // which of two possible turns was the one we dealt.
  const path: number[] = [];
  function walk(): boolean {
    if (path.length === length) return true;
    const tail = path.at(-1);
    const available = CELLS.filter(i => !path.includes(i) && (tail === undefined || neighbours(tail, i)));
    for (const cell of shuffled(available, rng)) {
      path.push(cell);
      if (walk()) return true;
      path.pop();
    }
    return false;
  }
  if (!walk()) throw new Error('Postal route too long');
  const middle = Math.floor(length / 2);
  const slip = path.map((i, n) => n === 0 || n === middle || n === length - 1 ? stops[i]! : null);
  return roadworks && length > 5 ? { stops, slip, closed: closures(path, middle, stops) } : { stops, slip };
}

/** A paid search can be put down with a wrong route still on the screen. */
export function validPath(path: unknown, length: number, closed?: readonly Street[]): path is number[] {
  return Array.isArray(path) && path.length <= length && new Set(path).size === path.length &&
    path.every((i, n) => CELLS.includes(i) && (!n || streetOpen(closed, path[n - 1], i)));
}

/** First wrong stop on a submitted route, by position on the slip, or -1. */
export function missedStop({ stops, slip }: PostRoute, path: readonly number[]): number {
  return slip.findIndex((number, n) => n >= path.length || (number !== null && stops[path[n]!] !== number));
}

/** Count down to the next printed number. Only flag a lost cause: a short way
 * there doesn't promise that a detour will fit, or that the last leg is clear. */
export function postTarget({ stops, slip, closed }: PostRoute, path: readonly number[]) {
  const index = slip.findIndex((stop, i) => i >= path.length && stop !== null);
  if (index < 0) return undefined;
  const stop = slip[index]!;
  const cell = stops.indexOf(stop), moves = index + 1 - path.length;
  let state: 'step' | 'used' | 'far' = 'step';
  const last = path.at(-1);
  if (path.includes(cell)) state = 'used';
  else if (last !== undefined) {
    const seen = new Set(path);
    let edge = [last];
    for (let n = 0; n < moves && !seen.has(cell); n++) {
      edge = CELLS.filter(i => !seen.has(i) && edge.some(j => streetOpen(closed, i, j)));
      for (const i of edge) seen.add(i);
    }
    if (!seen.has(cell)) state = 'far';
  }
  return { index, stop, cell, moves, state };
}
