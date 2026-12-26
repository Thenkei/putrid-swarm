// The scales: goods of unknown weight, a counterweight that says what is asked for, and a pan with room for
// two. The beam is the only thing that knows, and it only speaks of what it carries: what a thing weighs is
// learnt by putting it on. Under the mark costs a weighing; over it, the pan comes down.

import type { Rng } from './rng';
import { shuffled } from './scavenge';

/** Room on the pan. */
export const PAN_ROOM = 2;

export interface ScaleShape {
  /** Things to choose from, each of its own weight between 1 and `heaviest`. */
  readonly tags: number;
  readonly heaviest: number;
}

/**
 * Every thing set on the pan is a weighing; taking one off is not. One for each thing and one to put a pair
 * together belong to the search: whoever stops once the pair is known never pays (tests/weighing.test.ts).
 */
export const SCALE_FUMBLE = { spareWeighings: 1, minutesPerWeighing: 2 } as const;

/** `heavy` brings the pan down and ends the attempt; `full` is no weighing at all. */
export type Weighed = 'light' | 'level' | 'heavy' | 'off' | 'full';

export class Weighing {
  readonly goods: readonly number[];
  readonly target: number;
  /** On the pan, in the order they were set on it. */
  on: readonly number[] = [];
  /** Things that have been weighed: their weight is known from then on. */
  readonly known = new Set<number>();
  weighings = 0;
  /** Minutes the last thing set on the pan cost. */
  lastMinutes = 0;

  constructor(rng: Rng, { tags, heaviest }: ScaleShape) {
    this.goods = shuffled(Array.from({ length: heaviest }, (_, i) => i + 1), rng).slice(0, tags);
    const top = Math.max(...this.goods);
    // Nothing is too heavy on its own, so a first weighing always teaches something and never ends the search.
    const pairs = this.goods.flatMap((a, i) => this.goods.slice(i + 1).map(b => a + b)).filter(sum => sum > top);
    const highest = Math.max(...pairs);
    // One pair at least is too much together, or any two could be tried without a thought.
    this.target = rng.pick(pairs.filter(sum => sum < highest));
  }

  /** The place of each thing by weight, from the lightest (0) up: no two weigh the same. The board draws it, so that what looks heavy is. */
  get ranks(): readonly number[] {
    return this.goods.map(weight => this.goods.filter(other => other < weight).length);
  }

  /** Weighings that belong to the search. */
  get free(): number {
    return this.goods.length + SCALE_FUMBLE.spareWeighings;
  }

  get load(): number {
    return this.on.reduce((sum, i) => sum + this.goods[i]!, 0);
  }

  get missing(): number {
    return this.target - this.load;
  }

  /** What can be predicted without spending another weighing. Never peek at an unweighed item. */
  preview(index: number): number | null {
    if (!this.known.has(index)) return null;
    if (this.on.includes(index)) return this.load - this.goods[index]!;
    return this.on.length < PAN_ROOM ? this.load + this.goods[index]! : null;
  }

  /** Sets a thing on the pan, or takes it off. */
  move(index: number): Weighed {
    this.lastMinutes = 0;
    if (this.on.includes(index)) {
      this.on = this.on.filter(i => i !== index);
      return 'off';
    }
    if (this.on.length >= PAN_ROOM) return 'full';
    this.on = [...this.on, index];
    this.known.add(index);
    this.weighings++;
    if (this.weighings > this.free) this.lastMinutes = SCALE_FUMBLE.minutesPerWeighing;
    return this.missing > 0 ? 'light' : this.missing < 0 ? 'heavy' : 'level';
  }

  /** Puts back what a reload found on the pan. Answers whether the scales could have been left like that. */
  resume(on: readonly number[], known: readonly number[], weighings: number): boolean {
    const real = (list: readonly number[]) => list.every(i => this.goods[i] !== undefined) && new Set(list).size === list.length;
    if (!known.length || !real(known) || !real(on) || on.length > PAN_ROOM || !on.every(i => known.includes(i)) || weighings < known.length) return false;
    if (on.reduce((sum, i) => sum + this.goods[i]!, 0) >= this.target) return false;
    this.on = [...on];
    for (const i of known) this.known.add(i);
    this.weighings = weighings;
    return true;
  }
}
