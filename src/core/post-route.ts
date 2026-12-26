// The postman had every delivery on the Minitel. What's left of a carbon copy gives
// numbered stops and the number of streets between them. Any walk that fits will do.
import type { Rng } from './rng';
import { shuffled } from './scavenge';

const CELLS = Array.from({ length: 9 }, (_, i) => i);

export interface PostRoute {
  /** Stop numbers in reading order on the terminal. */
  readonly stops: readonly number[];
  /** A blank on the slip stands for one other stop. */
  readonly slip: readonly (number | null)[];
}

export const neighbours = (a: number, b: number): boolean =>
  Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) + Math.abs(a % 3 - b % 3) === 1;

export function postRoute(rng: Rng, length: number): PostRoute {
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
  return { stops, slip: path.map((i, n) => n === 0 || n === middle || n === length - 1 ? stops[i]! : null) };
}

/** A paid search can be put down with a wrong route still on the screen. */
export function validPath(path: unknown, length: number): path is number[] {
  return Array.isArray(path) && path.length <= length && new Set(path).size === path.length &&
    path.every((i, n) => CELLS.includes(i) && (!n || neighbours(path[n - 1], i)));
}

/** First wrong stop on a submitted route, by position on the slip, or -1. */
export function missedStop({ stops, slip }: PostRoute, path: readonly number[]): number {
  return slip.findIndex((number, n) => n >= path.length || (number !== null && stops[path[n]!] !== number));
}
