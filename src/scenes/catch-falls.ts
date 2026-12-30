// How things come down when a search is lost: the tool board off its nail and the chairs off each other (catch-board.ts),
// and what a broken line was holding up (haul-board.ts). Seconds, and the units of the picture.

import type { Point } from './scene-parts';

/** Where a thing is, and how far round it is turned, in degrees. */
export interface Placed extends Point {
  readonly turn: number;
}

/** Down behind the bench in a third of a second. The board goes on turning the way it was leaning. */
const NAIL = { gravity: 2400, spin: 85 } as const;

/** Where what hung from the nail has got to. */
export function nailGives(from: Placed, since: number): Placed {
  return { x: from.x, y: from.y + NAIL.gravity * since * since / 2, turn: from.turn + (from.turn < 0 ? -1 : 1) * NAIL.spin * since };
}

/** When the chair at the bottom is down, how much later each of those above it is, and the last small bounce. */
export const PILE_SECONDS = { first: 0.38, each: 0.055, bounce: 0.2 } as const;
/** Half a chair's width where its feet are: it goes over the foot on the side it falls to. */
const FOOT = 36;
const GROUND = 163;
/** Where each of them lies, from the bottom one up: how far its feet are from where the stack stood, and how it is turned. */
const LIES = [{ out: 16, turn: 88 }, { out: 38, turn: 79 }, { out: 60, turn: 98 }, { out: 92, turn: 86 }] as const;

/**
 * The stack goes over to `side`, and comes apart on the way: the higher a chair stood, the farther it lands. `from` is
 * where the feet of the chair number `up` were, and how it leaned with the others.
 */
export function stackGoes(from: Placed, up: number, side: 1 | -1, stack: number, since: number): Placed {
  const lies = LIES[Math.min(up, LIES.length - 1)]!, lands = PILE_SECONDS.first + PILE_SECONDS.each * up;
  const along = Math.min(1, since / lands);
  const after = Math.min(1, Math.max(0, since - lands) / PILE_SECONDS.bounce), hop = Math.sin(after * Math.PI) * (1 - after);
  const turn = from.turn + (side * lies.turn - from.turn) * along ** 2.1;
  const risen = (degrees: number): number => FOOT * Math.sin(Math.min(90, Math.abs(degrees)) * Math.PI / 180);
  return {
    x: from.x + (stack + side * lies.out - from.x) * along ** 1.5,
    // On its foot all the way down, while what was under it goes from under it.
    y: from.y + (GROUND - from.y) * along ** 2.4 - risen(turn) + risen(from.turn) * (1 - along) - 7 * hop,
    turn: turn - side * 5 * hop,
  };
}

/** How long a weight that has lost its line takes to come down. */
export const WEIGHT_SECONDS = 0.17;

/**
 * How far that weight has come down, from 0 to 1. It gathers speed all the way, unlike the light ends of the line, then
 * rocks a little on what stopped it.
 */
export function weightDrops(since: number): number {
  if (since < WEIGHT_SECONDS) return (since / WEIGHT_SECONDS) ** 2;
  const after = since - WEIGHT_SECONDS;
  return 1 - 0.09 * Math.exp(-13 * after) * Math.abs(Math.sin(24 * after));
}
