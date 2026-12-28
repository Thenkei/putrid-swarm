// A key lock without its key. A bent wire pushes the pins up one at a time while the barrel is kept under tension, so
// that it pinches one pin at once. That one is stiff: it stays where it is pushed, and holds for good once its cut
// stands level with the edge of the barrel. The loose ones only spring back. Pushed too far past the edge, the
// pinched pin snaps the wire.

import type { Rng } from './rng';

export interface PinShape {
  readonly pins: number;
  /** How far past the edge a cut still holds, as a share of a pin's travel. */
  readonly play: number;
  /** How much higher than the loose ones the pinched pin stands before it is touched: what gives it away. */
  readonly tell: number;
}

export const PIN = {
  /** Share of its travel a pin goes up in a second: pinched, then loose. A loose one falls back at `fall`. */
  stiff: 0.42,
  loose: 5,
  fall: 7,
  /** How far up a pin's cut comes level with the edge. */
  cut: [0.42, 0.8],
} as const;

/**
 * Prodding costs daylight. Two pushes a pin are part of the search, one to come near the edge and one to finish, with
 * two more forgiven: enough for whoever looks for the pinched pin, not for whoever tries them all.
 */
export const PIN_FUMBLE = { pushesPerPin: 2, sparePushes: 2, minutesPerPush: 2 } as const;

/** The rules advance in steps this long, so the outcome does not depend on the frame rate. */
const STEP = 1 / 240;

/**
 * `level` is the pinched pin's cut reaching the edge, `set` its staying there once let go of, `open` the last one.
 * `top` is a loose pin going as far up as it can, and `snapped` the end of the attempt.
 */
export type PinEvent = 'level' | 'set' | 'open' | 'top' | 'snapped';

/** What the hook feels when slid under a pin without lifting it. */
export type PinContact = 'set' | 'binding' | 'loose';

export class PinLock {
  /** How far up each pin's cut comes level with the edge. */
  readonly cuts: readonly number[];
  /** The order the barrel pinches them in. */
  readonly order: readonly number[];
  /** How far up each pin stands. */
  readonly heights: number[];
  /** Pins that hold. */
  held = 0;
  pushes = 0;
  /** Pushes that are part of the search. */
  readonly free: number;
  /** The pin being pushed. */
  private pushed: number | null = null;
  private manual = false;
  private over = false;

  constructor(rng: Rng, private readonly shape: PinShape) {
    const [low, high] = PIN.cut;
    this.cuts = Array.from({ length: shape.pins }, () => low + rng.next() * (high - low));
    const left = this.cuts.map((_, pin) => pin);
    this.order = this.cuts.map(() => left.splice(rng.int(0, left.length - 1), 1)[0]!);
    this.heights = this.cuts.map(() => 0);
    this.free = shape.pins * PIN_FUMBLE.pushesPerPin + PIN_FUMBLE.sparePushes;
    this.pinch();
  }

  /** The pin the barrel pinches, or undefined once they all hold. */
  get pinched(): number | undefined {
    return this.order[this.held];
  }

  get pushing(): number | null {
    return this.pushed;
  }

  /** Ease off against the barrel to stop the automatic push. Only a binding pin will stay put. */
  brace(): boolean {
    if (this.pushed !== this.pinched || this.over) return false;
    this.manual = true;
    return true;
  }

  /** Minutes of daylight the last push costs. */
  get toll(): number {
    return this.pushes > this.free ? PIN_FUMBLE.minutesPerPush : 0;
  }

  holds(pin: number): boolean {
    return this.order.indexOf(pin) < this.held;
  }

  /** Sweep the wire sideways. A loose spring gives and comes back, the pin
   *  against the barrel catches the hook. Neither takes a push. */
  contact(pin: number): PinContact {
    return this.holds(pin) ? 'set' : pin === this.pinched ? 'binding' : 'loose';
  }

  /** Pushes on a pin for as long as it is held. False for one that holds already: the wire finds nothing under it. */
  push(pin: number): boolean {
    if (this.over || this.pushed !== null || this.holds(pin)) return false;
    this.pushed = pin;
    this.manual = false;
    this.pushes++;
    return true;
  }

  /** Lets go. A pinched pin stays where it got to, and holds if that is far enough. */
  release(): PinEvent[] {
    const pin = this.pushed;
    this.pushed = null;
    if (pin === null || pin !== this.pinched || this.heights[pin]! < this.cuts[pin]!) return [];
    this.heights[pin] = this.cuts[pin]!;
    this.held++;
    this.pinch();
    this.over = this.held === this.cuts.length;
    return this.over ? ['set', 'open'] : ['set'];
  }

  /** What happened during `seconds`, in order. */
  update(seconds: number): PinEvent[] {
    const events: PinEvent[] = [];
    for (let left = seconds; left > 1e-9 && !this.over; left -= STEP) this.step(Math.min(STEP, left), events);
    return events;
  }

  /** Taking the wire in hand replaces the timed push until release. A binding pin stays up
   * while the player stops to look. A loose one runs to its stop with much less pressure. */
  lift(distance: number): PinEvent[] {
    const pin = this.pushed;
    if (pin === null || this.over || distance <= 0) return [];
    this.manual = true;
    const events: PinEvent[] = [];
    this.raise(pin, distance, events);
    return events;
  }

  /** Picks the lock up again with that many pins holding and the next one left at `height`. False if it cannot be. */
  resume(held: number, height: number, pushes: number): boolean {
    const next = this.order[held];
    if (next === undefined || height < this.shape.tell || height >= this.cuts[next]! || pushes < held) return false;
    this.held = held;
    this.pushes = pushes;
    this.heights.fill(0);
    for (const pin of this.order.slice(0, held)) this.heights[pin] = this.cuts[pin]!;
    this.heights[next] = height;
    return true;
  }

  private pinch(): void {
    if (this.pinched !== undefined) this.heights[this.pinched] = this.shape.tell;
  }

  private step(dt: number, events: PinEvent[]): void {
    this.heights.forEach((height, pin) => {
      if (pin !== this.pushed && pin !== this.pinched && !this.holds(pin)) this.heights[pin] = Math.max(0, height - PIN.fall * dt);
    });
    if (this.pushed !== null && !this.manual) this.raise(this.pushed, PIN.stiff * dt, events);
  }

  private raise(pin: number, distance: number, events: PinEvent[]): void {
    const before = this.heights[pin]!;
    if (pin !== this.pinched) {
      this.heights[pin] = Math.min(1, before + distance * PIN.loose / PIN.stiff);
      if (before < 1 && this.heights[pin] === 1) events.push('top');
      return;
    }
    const cut = this.cuts[pin]!;
    const after = this.heights[pin] = Math.min(1, before + distance);
    if (before < cut && after >= cut) events.push('level');
    if (after > cut + this.shape.play) {
      this.over = true;
      this.pushed = null;
      events.push('snapped');
    }
  }
}
