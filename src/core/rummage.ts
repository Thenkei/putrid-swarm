import { shuffled } from './scavenge';
import { createRng, type Rng } from './rng';
import type { PuzzleLevel } from './difficulty';

/** Six containers, two of which hold the loot. How loud testing them is comes with the day: see `RummageShape`. */
export const RUMMAGE = { items: 6, wanted: 2 } as const;

/** A loud test makes twice or three times the noise of a quiet one; the panel says which in words. */
export type LoudCost = 2 | 3;

/**
 * The first `loud` names of a spot's list are noisy containers (a tin, a glass jar) and cost `loudCost`
 * noise to test; the rest cost one. `noise` is the street's scale, even on a shorter search.
 */
export interface RummageShape {
  readonly loud: number;
  readonly loudCost: LoudCost;
  readonly noise: number;
}

export type ProbeResult = { readonly good: true } | { readonly good: false; readonly found: 0 | 1 };
export type TakeResult = 'kept' | 'done' | 'wrong';

export const probeCost = (item: number, shape: RummageShape): number => (item < shape.loud ? shape.loudCost : 1);

/** Late parcels and evidence can be solved from their marks in at most four quiet tests.
 * Old paid searches without this limit keep the full allowance, even after another save. */
export function rummageLimit(spot: string, level: PuzzleLevel): 4 | undefined {
  return level === 2 && (spot === 'parcels' || spot === 'locker') ? 4 : undefined;
}

/** At the bench only, the first rattle can be muffled down to one dot. */
export function rummageSpent(probed: readonly number[], shape: RummageShape, muffled?: number): number {
  return probed.reduce((n, item) => n + (item === muffled ? 1 : probeCost(item, shape)), 0);
}

export interface RummageMarks {
  readonly kind: 'label' | 'seal';
  readonly codes: readonly string[];
}

/**
 * Testing a container (shaking, weighing, feeling) says what is inside but makes noise. On unmarked
 * piles the budget is exactly what testing the quiet containers first needs: either they show both good ones,
 * or loud tests settle the rest, and the last loud container never needs a test because elimination
 * names it. Testing every loud one early can leave two untested containers and a guess. A wrong grab
 * ends the attempt. Each level's shape is in `PUZZLE_CURVE` (difficulty.ts); tests/scavenge.test.ts
 * proves the rule over every deal at every level.
 */
export class Rummage {
  /** Display order: indices into the spot's item names. */
  readonly order: readonly number[];
  private readonly good: ReadonlySet<number>;
  private readonly junk: readonly (0 | 1)[];
  private readonly stampSeed: number;
  private readonly probed = new Set<number>();
  private readonly taken = new Set<number>();
  private covered: number | undefined;

  constructor(rng: Rng, readonly shape: RummageShape, readonly budget = shape.noise) {
    const all = Array.from({ length: RUMMAGE.items }, (_, i) => i);
    this.order = shuffled(all, rng);
    this.good = new Set(shuffled(all, rng).slice(0, RUMMAGE.wanted));
    this.junk = all.map(() => (rng.chance(0.5) ? 1 : 0));
    this.stampSeed = rng.state();
  }

  /** Stamp the existing deal, without changing its order, contents or RNG cursor.
   * Never sort either kind of box by its position on the floor. */
  marks(spot: string): RummageMarks | undefined {
    if (spot !== 'parcels' && spot !== 'locker') return;
    const rng = createRng(this.stampSeed);
    const good = shuffled([...this.good], rng);
    const rest = shuffled(this.order.filter(i => !this.good.has(i)), rng);
    const codes: string[] = [];
    if (spot === 'parcels') {
      // Any neighbouring serials could be the two halves of this shipment.
      const start = rng.int(11, 94), first = rng.int(0, RUMMAGE.items - 2);
      rest.splice(first, 0, ...good);
      rest.forEach((item, i) => { codes[item] = String(start + i); });
      return { kind: 'label', codes };
    }
    // Two cases of three bags, one metal exhibit apiece. Leave B for the old B-### exhibit tags.
    good.forEach((item, i) => {
      for (const bag of [item, ...rest.slice(i * 2, i * 2 + 2)]) codes[bag] = i ? 'Z' : 'A';
    });
    return { kind: 'seal', codes };
  }

  get muffled(): number | undefined {
    return this.covered;
  }

  get checks(): readonly number[] {
    return [...this.probed];
  }

  /** Noise one test of `item` makes. */
  cost(item: number, muffle = false): number {
    return muffle && !this.probed.size ? 1 : probeCost(item, this.shape);
  }

  get noiseUsed(): number {
    return rummageSpent(this.checks, this.shape, this.covered);
  }

  get noiseLeft(): number {
    return this.budget - this.noiseUsed;
  }

  get found(): number {
    return this.taken.size;
  }

  isProbed(item: number): boolean {
    return this.probed.has(item);
  }

  isTaken(item: number): boolean {
    return this.taken.has(item);
  }

  canProbe(item: number): boolean {
    return !this.probed.has(item) && this.cost(item) <= this.noiseLeft;
  }

  /** What is inside `item`. Re-testing is free; a test the noise cannot cover returns null. */
  probe(item: number, muffle = false): ProbeResult | null {
    if (!this.probed.has(item)) {
      if (!this.canProbe(item)) return null;
      if (muffle && !this.probed.size && this.cost(item) > 1) this.covered = item;
      this.probed.add(item);
    }
    return this.reveal(item);
  }

  reveal(item: number): ProbeResult {
    return this.good.has(item) ? { good: true } : { good: false, found: this.junk[item]! };
  }

  take(item: number): TakeResult {
    if (!this.good.has(item)) return 'wrong';
    this.taken.add(item);
    return this.taken.size >= RUMMAGE.wanted ? 'done' : 'kept';
  }
}
