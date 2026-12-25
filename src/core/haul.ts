// The haul: something long or heavy drawn in by hand, that catches on its way. Holding on pulls and
// builds strain, letting go rests it. A snag slips back when let go of, so it has to come through in one
// pull, begun slack enough for its size. Nothing waits on a clock: impatience is the only thing that snaps it.

import type { Rng } from './rng';

export interface HaulShape {
  readonly snags: number;
  /** Strain each snag adds from one side to the other, as a share of what the line bears. */
  readonly bite: readonly [min: number, max: number];
}

export interface Snag {
  /** Where the snag begins, as a share of the whole haul. */
  readonly at: number;
  readonly bite: number;
}

/** Share of the haul drawn in per second of pulling on a clear stretch, and the strain that adds. */
export const HAUL_SPEED = 0.17;
export const HAUL_STRAIN = 0.3;
/** Strain that lets off per second of rest. */
export const HAUL_REST = 0.62;
/** Seconds a snag takes to come through, whatever its size: a bigger one pulls harder, not longer. */
export const SNAG_SECONDS = 0.85;
/** Share of the haul a snag takes up. */
export const SNAG_WIDTH = 0.05;

/**
 * Taking hold again and again costs daylight. What the haul needs is part of the search, with one pull
 * too many forgiven; every one after that is minutes, so a string of little tugs is no way through.
 */
export const HAUL_FUMBLE = { sparePulls: 1, minutesPerPull: 3 } as const;

/** Clear line before the first snag, between two, and after the last. */
const LEAD = 0.1;
const GAP = 0.075;
const TAIL = 0.05;
/** Strain an attentive hand lets go at: the allowance is counted for a person, not for the last hundredth. */
const STEADY = 0.92;
/** The rules advance in steps this long, so the outcome does not depend on the frame rate. */
const STEP = 1 / 120;

export type HaulEvent = 'through' | 'home' | 'snapped';

/** The most strain a snag of this size leaves room for when it is reached. */
export const slackFor = (snag: Pick<Snag, 'bite'>): number => 1 - snag.bite;

export class Haul {
  readonly snags: readonly Snag[];
  /** Pulls a steady hand brings it home in. */
  readonly par: number;
  /** Share of the haul drawn in. */
  position = 0;
  /** From 0, slack, to 1, where it gives. */
  strain = 0;
  /** Snags already through: they never slip back. */
  passed = 0;
  /** Times the line was taken hold of. */
  pulls = 0;
  private holding = false;
  private over = false;

  constructor(rng: Rng, shape: HaulShape) {
    const room = 1 - LEAD - TAIL - shape.snags * SNAG_WIDTH - (shape.snags - 1) * GAP;
    // The spare line is cut at random between the snags, so their spacing cannot be learnt.
    const cuts = Array.from({ length: shape.snags }, () => rng.next()).sort((a, b) => a - b);
    const [least, most] = shape.bite;
    // One snag is always the biggest this day deals, and the rest are drawn: every haul has its moment.
    const worst = rng.int(0, shape.snags - 1);
    this.snags = cuts.map((cut, i) => ({
      at: LEAD + cut * room + i * (SNAG_WIDTH + GAP),
      bite: i === worst ? most : least + rng.next() * (most - least),
    }));
    this.par = this.steadyPulls();
  }

  /** Pulls the haul allows before taking hold costs anything. */
  get free(): number {
    return this.par + HAUL_FUMBLE.sparePulls;
  }

  get next(): Snag | null {
    return this.snags[this.passed] ?? null;
  }

  /** The snag being drawn through at this moment. */
  get biting(): Snag | null {
    const snag = this.next;
    return snag && this.position > snag.at ? snag : null;
  }

  get pulling(): boolean {
    return this.holding;
  }

  /** Takes hold. Returns the minutes of daylight this pull costs. */
  grip(): number {
    if (this.holding || this.over) return 0;
    this.holding = true;
    this.pulls++;
    return this.pulls > this.free ? HAUL_FUMBLE.minutesPerPull : 0;
  }

  /** Lets go. A snag that was not all the way through slips back to where it caught. */
  release(): void {
    this.holding = false;
    const snag = this.biting;
    if (snag) this.position = snag.at;
  }

  /** Whether the haul can lie at `position` with nobody holding it: unfinished, and not halfway through a snag. */
  canRest(position: number): boolean {
    return position >= 0 && position < 1 && this.snags.every(({ at }) => position <= at || position >= at + SNAG_WIDTH);
  }

  /** Picks the haul up again where it was let go of, slack and with nobody holding it. */
  resume(position: number, pulls: number): void {
    this.position = position;
    this.pulls = pulls;
    this.passed = this.snags.filter(({ at }) => position >= at + SNAG_WIDTH).length;
    this.strain = 0;
  }

  /** What happened during `seconds`, in order. Nothing happens once it is home or snapped. */
  update(seconds: number): HaulEvent[] {
    const events: HaulEvent[] = [];
    for (let left = seconds; left > 1e-9 && !this.over; left -= STEP) this.step(Math.min(STEP, left), events);
    return events;
  }

  private step(dt: number, events: HaulEvent[]): void {
    if (!this.holding) {
      this.strain = Math.max(0, this.strain - HAUL_REST * dt);
      return;
    }
    const snag = this.next;
    if (snag && this.position >= snag.at) {
      this.position += SNAG_WIDTH / SNAG_SECONDS * dt;
      this.strain += snag.bite / SNAG_SECONDS * dt;
      if (this.strain < 1 && this.position >= snag.at + SNAG_WIDTH) {
        this.passed++;
        events.push('through');
      }
    } else {
      // Up to the snag and no further: what is left of the step is too short to be felt.
      this.position = Math.min(this.position + HAUL_SPEED * dt, snag?.at ?? 1);
      this.strain += HAUL_STRAIN * dt;
    }
    if (this.strain >= 1) {
      this.strain = 1;
      this.end('snapped', events);
    } else if (this.position >= 1) this.end('home', events);
  }

  /** Either way there is nothing left to hold: letting go afterwards changes nothing. */
  private end(event: 'home' | 'snapped', events: HaulEvent[]): void {
    this.over = true;
    this.holding = false;
    events.push(event);
  }

  /**
   * Pulls for a hand that never strains past `STEADY` and rests right down: each one goes as far as it can,
   * and a snag that would not fit in what is left of it waits for the next. A bolder hand can do with fewer.
   */
  private steadyPulls(): number {
    let pulls = 1;
    let room = STEADY;
    let from = 0;
    const rest = (): void => {
      pulls++;
      room = STEADY;
    };
    const draw = (to: number): void => {
      let cost = (to - from) / HAUL_SPEED * HAUL_STRAIN;
      while (cost > room) {
        cost -= room;
        rest();
      }
      room -= cost;
    };
    for (const { at, bite } of this.snags) {
      draw(at);
      if (bite > room) rest();
      room -= bite;
      from = at + SNAG_WIDTH;
    }
    draw(1);
    return pulls;
  }
}
