import { SEARCH_HOURS } from '../core/data/locations';
import { NOISE_PER_LOST_SEARCH } from '../core/street-noise';
import type { LocationId } from '../core/types';

const SEARCH_MINUTES = SEARCH_HOURS * 60;
export const TARGET = 4;

/** A single practice visit. Two ticks for a whole lot, one for a single
 * box. Only starting a board commits a search. The last one can always
 * be finished, even if a fumble or a noise uses up the remaining margin. */
export class BeforeDark {
  minutes = 100;
  noise = 0;
  readonly attempts: { key: string; points: number }[] = [];

  constructor(readonly place: LocationId, readonly seed: number) {}

  get score(): number { return this.attempts.reduce((n, move) => n + move.points, 0); }
  earned(key: string): number { return this.attempts.find(a => a.key === key && a.points)?.points ?? 0; }
  get left(): number {
    const slots = 3 - this.attempts.length - Math.floor(this.noise / NOISE_PER_LOST_SEARCH);
    return Math.max(0, Math.min(slots, Math.floor(this.minutes / SEARCH_MINUTES)));
  }

  start(key: string): void {
    this.attempts.push({ key, points: 0 });
    this.spend(SEARCH_MINUTES);
  }

  collect(full: boolean): void {
    this.attempts.at(-1)!.points = full ? 2 : 1;
  }

  spend(minutes: number): number {
    const lost = Math.min(this.minutes, minutes);
    this.minutes -= lost;
    return lost;
  }
}
