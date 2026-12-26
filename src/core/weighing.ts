// The scales: goods of unknown weight, a counterweight that says what is asked for, and a pan with room for
// two. Old tags give the total weight of two goods together. Weigh one to find the other by subtraction.
// Under the mark costs a weighing; over it, the pan comes down.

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

export interface ScaleTag {
  readonly letter: string;
  readonly total: number;
  readonly other: number;
}

/** Reconstruct the same tickets on every visit, without drawing from the deal again. Each item has
 * at most one forbidden partner (all weights differ), so a full matching exists for 3+ items.
 * The last odd item is loose. No ticket ever names a winning pair. */
function pairTags(goods: readonly number[], target: number): readonly (ScaleTag | null)[] {
  const tags = goods.map((): ScaleTag | null => null);
  const pair = (left: number[], letter: number): boolean => {
    if (left.length < 2) return true;
    const first = left[0]!, rest = left.slice(1);
    for (const other of rest) {
      const total = goods[first]! + goods[other]!;
      if (total === target || !pair(rest.filter(i => i !== other), letter + 1)) continue;
      const stamp = { letter: String.fromCharCode(65 + letter), total };
      tags[first] = { ...stamp, other };
      tags[other] = { ...stamp, other: first };
      return true;
    }
    return false;
  };
  // The target offsets the second half of the shelf, varying which goods share their tags.
  const indices = goods.map((_, i) => i);
  const split = Math.floor(goods.length / 2);
  const far = indices.splice(split);
  far.push(...far.splice(0, target % far.length));
  pair(indices.flatMap((i, j) => [i, far[j]!]).concat(far.slice(split)), 0);
  return tags;
}

export class Weighing {
  readonly goods: readonly number[];
  readonly target: number;
  readonly tags: readonly (ScaleTag | null)[];
  /** On the pan, from left to right. An exchange keeps the other slot in place. */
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
    this.tags = pairTags(this.goods, this.target);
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

  /** Chalk from a paired ticket is separate from the pan's readings. Only the latter go into saves. */
  inferred(index: number): number | null {
    const tag = this.tags[index];
    if (!tag || this.known.has(index) || !this.known.has(tag.other)) return null;
    return tag.total - this.goods[tag.other]!;
  }

  /** What the beam alone can predict, or what follows from a tag if one is being read. */
  preview(index: number, withTags = false, replacing?: number): number | null {
    const weight = this.known.has(index) ? this.goods[index]! : withTags ? this.inferred(index) : null;
    if (weight === null) return null;
    if (replacing !== undefined) {
      return this.on.includes(replacing) && !this.on.includes(index) ? this.load - this.goods[replacing]! + weight : null;
    }
    if (this.on.includes(index)) return this.load - weight;
    return this.on.length < PAN_ROOM ? this.load + weight : null;
  }

  /** A direct exchange lifts the old weight first, so the two never pull
   * on the hook together. Only the newly added item counts as a weighing. */
  move(index: number, replacing?: number): Weighed {
    this.lastMinutes = 0;
    if (replacing !== undefined) {
      if (!this.on.includes(replacing) || this.on.includes(index) || this.goods[index] === undefined) return 'full';
      this.on = this.on.map(slot => slot === replacing ? index : slot);
    } else if (this.on.includes(index)) {
      this.on = this.on.filter(i => i !== index);
      return 'off';
    } else {
      if (this.on.length >= PAN_ROOM) return 'full';
      this.on = [...this.on, index];
    }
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
