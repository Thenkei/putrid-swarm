// The reach: a hand slid under something that keeps coming down, to bring back the two things lying there.
// Whatever comes down keeps a beat: a few short pauses, then one long enough to go in and out again. Counting
// the blows is what gets through. The start it gives before each blow is a last warning, and it comes too late
// for a hand that is already all the way in.

import type { Rng } from './rng';

export interface ReachShape {
  /** Blows before the beat comes round again: only one of them is followed by the long pause. */
  readonly blows: number;
  /** Seconds the long pause lasts. */
  readonly pause: number;
  /** Seconds of warning before each blow. */
  readonly warning: number;
}

/** What lies under it, brought out one at a time. */
export const REACH_THINGS = 2;

export const REACH = {
  /** Seconds the hand takes to go all the way in, to come back empty, and to come back with something in it. */
  in: 0.95,
  out: 0.5,
  laden: 0.68,
  /** Share of the way in past which the hand is under what comes down. Up to there it can wait for the next pause. */
  lip: 0.35,
  /** Seconds a blow stays down before it lifts again. */
  down: 0.4,
  /** The short pauses, in seconds: over before a hand waiting at the lip could be in and out again. */
  short: [0.5, 0.85],
  /** While listening at the lip, run through the same beats in less time. */
  listenRate: 2.5,
} as const;

/**
 * Trying one's luck costs daylight. The two trips are part of the search, with two more forgiven; every time the
 * hand goes under after that is minutes, so darting in at each pause is no way through.
 */
export const REACH_FUMBLE = { spareTrips: 2, minutesPerTrip: 3 } as const;

/** Times the hand goes under before it costs anything. */
export const FREE_TRIPS = REACH_THINGS + REACH_FUMBLE.spareTrips;

/** The rules advance in steps this long, so the outcome does not depend on the frame rate. */
const STEP = 1 / 120;
/** From the lip to the prize and back to safety, with no delay at the grip. */
const TRIP_SECONDS = (1 - REACH.lip) * (REACH.in + REACH.laden);

/**
 * `warning`, `blow` and `lift` are the thing's own beat. `under` is the hand going past the lip, `grab` its closing
 * on something, `out` that something being safe, `caught` the end of the attempt.
 */
export type ReachEvent = 'warning' | 'blow' | 'lift' | 'under' | 'grab' | 'out' | 'caught';
export type ReachMiss = 'short' | 'late' | 'held' | 'slow';

export class Reach {
  /** Seconds between two blows, in the order they come round. The first one heard follows any of the blows. */
  readonly pauses: readonly number[];
  /** How far in the hand is: 0 drawn back, 1 on what it came for. */
  depth = 0;
  /** Things brought out. */
  brought = 0;
  /** Times the hand went under. */
  trips = 0;
  /** Something is in the hand, and not out from under yet. */
  laden = false;
  /** What went wrong at impact, before the blow forces the grip open. */
  caught: ReachMiss | null = null;
  /** Seconds left of the pause, or of the blow while it is down. */
  private left: number = REACH.down;
  private beat: number;
  private falling = true;
  private holding = false;
  private ready = false;
  private quick = false;
  /** Time covered by the last update, including the beats heard while listening. */
  elapsed = 0;
  private heardPause = false;
  private wentLate = false;
  private over = false;

  constructor(rng: Rng, private readonly shape: ReachShape) {
    const [least, most] = REACH.short;
    const long = rng.int(0, shape.blows - 1);
    this.pauses = Array.from({ length: shape.blows }, (_, i) => i === long ? shape.pause : least + rng.next() * (most - least));
    // The search opens on a blow, anywhere in the beat except before the long pause: nobody is let in on it
    // before having heard it once.
    this.beat = (long + rng.int(0, shape.blows - 2)) % shape.blows;
  }

  get reaching(): boolean {
    return this.holding;
  }

  /** Park at the safe edge between blows. Crossing it still takes a deliberate hold. */
  get waiting(): boolean { return this.ready; }
  waitAtEdge(): void {
    if (!this.over && !this.holding && this.depth <= REACH.lip) this.ready = true;
  }

  /** Hold at the lip to listen ahead. A tap still parks the hand at normal
   *  speed. Neither gesture can cross the lip or take the prize. */
  get listening(): boolean { return this.quick; }
  listen(): void {
    this.waitAtEdge();
    this.quick = this.ready && !this.opening;
  }
  stopListening(): void { this.quick = false; }

  /** After hearing a whole long pause, a hand at the edge recognises it on the next round.
   *  Leave a third of a second to react to the grab before pulling back. */
  get opening(): boolean {
    return this.ready && this.heardPause && this.depth >= REACH.lip && this.untilBlow >= TRIP_SECONDS + 1 / 3;
  }

  /** A hand already under the trap has to start coming back before the blow. */
  get warning(): boolean { return !this.falling && this.left <= this.shape.warning; }

  /** With a full hand the mechanical warning can arrive after it is too late to
   *  get back. Give a quarter-second's notice at the fingers themselves. */
  get lastChance(): boolean {
    const retreat = (this.depth - REACH.lip) * REACH.laden;
    return this.holding && this.laden && this.untilBlow <= retreat + 0.25;
  }

  /** It is down: nothing goes past the lip. */
  get down(): boolean {
    return this.falling;
  }

  /** Seconds before the next blow lands, 0 while it is down. */
  get untilBlow(): number {
    return this.falling ? 0 : this.left;
  }

  /** Seconds since it came down, or null while it is up. */
  get sinceBlow(): number | null {
    return this.falling ? REACH.down - this.left : null;
  }

  /** Minutes of daylight the last time the hand went under costs. */
  get toll(): number {
    return this.trips > FREE_TRIPS ? REACH_FUMBLE.minutesPerTrip : 0;
  }

  /** Slides the hand in for as long as it is held. */
  reach(): void {
    this.stopListening();
    this.ready = false;
    if (!this.over) this.holding = true;
  }

  /** Draws it back. */
  release(): void {
    this.stopListening();
    this.ready = false;
    this.holding = false;
  }

  /** Picks the search up again with the hand drawn back. */
  resume(brought: number, trips: number): void {
    this.brought = brought;
    this.trips = trips;
  }

  /** What happened during `seconds`, in order. Nothing happens once both things are out or the hand is caught. */
  update(seconds: number): ReachEvent[] {
    const events: ReachEvent[] = [];
    this.elapsed = 0;
    const pace = this.quick && this.depth === REACH.lip ? REACH.listenRate : 1;
    for (let rest = seconds * pace; rest > 1e-9 && !this.over; rest -= STEP) {
      const step = Math.min(STEP, rest);
      this.step(step, events);
      this.elapsed += step;
      // Stop on the first recognised lift, even on a slow frame. Holding on
      // never speeds up the opening or starts listening again by itself.
      if (this.quick && this.opening) {
        this.stopListening();
        break;
      }
    }
    return events;
  }

  private step(dt: number, events: ReachEvent[]): void {
    this.move(dt, events);
    if (this.over) return;
    const before = this.left;
    this.left -= dt;
    if (this.falling) {
      if (this.left > 0) return;
      this.falling = false;
      this.beat = (this.beat + 1) % this.pauses.length;
      this.left += this.pauses[this.beat]!;
      events.push('lift');
      // A pause no longer than the warning is nothing but warning.
      if (this.left <= this.shape.warning) events.push('warning');
    } else {
      if (before > this.shape.warning && this.left <= this.shape.warning) events.push('warning');
      if (this.left > 0) return;
      if (this.pauses[this.beat] === this.shape.pause) this.heardPause = true;
      this.falling = true;
      this.left += REACH.down;
      events.push('blow');
      if (this.depth > REACH.lip) {
        this.caught = this.pauses[this.beat] !== this.shape.pause ? 'short'
          : this.wentLate ? 'late' : !this.holding ? 'slow' : 'held';
        this.end('caught', events);
      }
    }
  }

  private move(dt: number, events: ReachEvent[]): void {
    const before = this.depth;
    if (this.ready) this.depth = Math.min(REACH.lip, before + dt / REACH.in);
    else if (!this.holding) this.depth = Math.max(0, before - dt / (this.laden ? REACH.laden : REACH.out));
    // With something in it the hand has nothing more to go in for: it stays until it is drawn back.
    else if (!this.laden) this.depth = Math.min(this.falling ? REACH.lip : 1, before + dt / REACH.in);
    if (before <= REACH.lip && this.depth > REACH.lip) {
      this.trips++;
      this.wentLate = this.left < TRIP_SECONDS;
      events.push('under');
    }
    if (!this.laden && this.depth >= 1) {
      this.laden = true;
      events.push('grab');
    }
    if (this.laden && this.depth <= REACH.lip) {
      this.laden = false;
      this.brought++;
      events.push('out');
      if (this.brought === REACH_THINGS) this.over = true;
    }
  }

  private end(event: 'caught', events: ReachEvent[]): void {
    this.over = true;
    this.holding = false;
    events.push(event);
  }
}
