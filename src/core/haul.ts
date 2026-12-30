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

/** A heave gains more ground per unit of strain, but hits a snag harder and faster. */
const HEAVE = { speed: 0.28, strain: 0.34, bite: 1.1, seconds: 0.64, recoil: 0.09 } as const;
/** Strain the hand is told to let go at, on clear line or as a snag comes through: 0.8 s before the line gives at the
 *  ordinary pace, time to read the word and act on it. At 0.87 it was 0.4 s, and whoever waited for it broke the line. */
const RELEASE_AT = 0.75;
const REACTION = 0.35;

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
/** One short draw of the hand. Advance by whole simulation steps so paying
 * out a length in little strokes costs exactly as much as holding the line. */
const HAND_STEPS = 18;

export type HaulEvent = 'through' | 'home' | 'snapped';
export type HaulTool = 'sling' | 'pliers';
export type Stroke = 'up' | 'down';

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
  private byHand = false;
  private hard = false;
  private recoil = 0;
  private over = false;
  /** How much work the snag had already taken when the hand helped it along. */
  private easedFrom: number | null = null;

  constructor(rng: Rng, shape: HaulShape, readonly tool?: HaulTool) {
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

  /** After the first deliberate hand stroke, the grip stays braced between
   * strokes. There is no rest or refund of strain until it is let go. */
  get braced(): boolean { return this.byHand; }
  tug(): HaulEvent[] {
    if (!this.holding) return [];
    const catching = !this.byHand && this.easeOff;
    this.byHand = true;
    // Grabbing a running line on the warning arrests it immediately.
    return catching ? [] : this.advance(HAND_STEPS * STEP);
  }

  /** Choose a grip before taking hold. The normal allowance and the cost per grip stay the same. */
  get heaving(): boolean { return this.hard; }
  setHeave(hard: boolean): void {
    if (!this.holding && !this.over) this.hard = hard;
  }

  /** Slip back to an ordinary grip on clear line. A long run at that
   * pace costs more strain per metre, so wait until just before a snag.
   * The sling and pliers have their own strokes instead. */
  soften(): boolean {
    if (this.tool || !this.holding || !this.hard || !this.next || this.biting) return false;
    this.hard = false;
    return true;
  }

  /** Loops come off opposite sides of the reel in turn. The sling always takes a lift. */
  stroke(index: number): Stroke { return this.tool === 'pliers' && index % 2 ? 'down' : 'up'; }
  get helped(): boolean { return this.easedFrom !== null; }

  /** A stroke during this pull can only ease the remaining work, never undo strain or add any. */
  help(direction: Stroke): boolean {
    if (!this.tool || !this.pulling || !this.next || this.helped || direction !== this.stroke(this.passed)) return false;
    // The sling carries the rear crate only. There is until halfway to get it
    // under the load. Pliers can work the wire from the very first turn.
    const start = this.tool === 'sling' ? 0.5 : 0;
    this.easedFrom = this.work(Math.max(start, (this.position - this.next.at) / SNAG_WIDTH));
    return true;
  }

  /** On the lift the leading crate climbs first. The rear crate takes more of the
   *  effort when the tie draws taut halfway up. Same total and never ahead of the forecast. */
  private work(share: number): number {
    if (this.tool !== 'sling') return share;
    return share - 0.36 * Math.max(0, Math.min(share, 1 - share));
  }

  private cost(snag: Snag, share = 1): number {
    const work = this.work(share);
    const relief = this.tool === 'sling' ? 0.45 : 0.3;
    const saved = this.easedFrom === null ? 0 : Math.max(0, work - this.easedFrom) * relief;
    return snag.bite * (this.hard ? HEAVE.bite : 1) * (work - saved);
  }
  private get speed(): number { return this.hard ? HEAVE.speed : HAUL_SPEED; }
  private get strainRate(): number { return this.hard ? HEAVE.strain : HAUL_STRAIN; }
  private get snagTime(): number { return this.hard ? HEAVE.seconds : SNAG_SECONDS; }

  /** Maximum safe strain at the entrance. The mark stays put while the snag is coming through. */
  get limit(): number { return this.next ? 1 - this.cost(this.next) : 1; }

  /** What the gauge will read on reaching the next snag in this grip. Once it
   *  bites, keep the entry reading until it clears or the line slips back. */
  get entryStrain(): number | null {
    const snag = this.next;
    if (!snag) return null;
    const distance = snag.at - this.position;
    return distance >= 0 ? this.strain + distance * this.strainRate / this.speed
      : this.strain - this.cost(snag, -distance / SNAG_WIDTH);
  }

  /** Is there too little room for the entire snag and a moment for the player to release? A grip that
   *  reaches it nearly slack can do no better, however big the snag is. */
  get tightEntry(): boolean {
    const entry = this.entryStrain;
    return entry !== null && entry > this.strainRate * REACTION / 2 && this.limit - entry <= 1 - RELEASE_AT;
  }

  /** Wait until there's room for the next snag or the run home, including
   *  time to let go. A long stretch may need another pull even at full slack. */
  get needsRest(): boolean {
    if (this.pulling || this.strain <= 0.01) return false;
    return this.next ? this.tightEntry : this.strain + (1 - this.position) / this.speed * this.strainRate >= RELEASE_AT;
  }

  /** A grip that can finish its snag and still let go behind it should keep going until it clears, even past the mark.
   *  One that cannot is told so all through the snag: letting it slip back costs a pull, not the line.
   *  Allow one last simulation step of strain at the far end of each stretch. */
  get easeOff(): boolean {
    const snag = this.next;
    if (!snag) {
      const left = (1 - this.position) / this.speed;
      return this.strain >= RELEASE_AT && this.strain + (left + STEP) * this.strainRate >= 1;
    }
    if (this.position > snag.at) {
      return this.tightEntry || this.entryStrain! + this.cost(snag, 1 + STEP / this.snagTime) >= 1;
    }
    if (this.strain >= RELEASE_AT) return true;
    // Let clear line travel. Give a fresh grip at least half the reaction window to get moving.
    const until = (snag.at - this.position) / this.speed;
    return until <= REACTION && this.strain > this.strainRate * REACTION / 2 && this.tightEntry;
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
    this.byHand = false;
    this.recoil = 0;
    this.easedFrom = null;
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
    return this.byHand ? [] : this.advance(seconds);
  }

  private advance(seconds: number): HaulEvent[] {
    const events: HaulEvent[] = [];
    for (let left = seconds; left > 1e-9 && !this.over; left -= STEP) this.step(Math.min(STEP, left), events);
    return events;
  }

  private step(dt: number, events: HaulEvent[]): void {
    if (!this.holding) {
      this.strain = Math.max(0, this.strain - HAUL_REST * dt);
      return;
    }
    // When a hard pull breaks free, let the line settle briefly before it takes the load again.
    if (this.recoil > 0) {
      this.recoil -= dt;
      return;
    }
    const snag = this.next;
    if (snag && this.position >= snag.at) {
      const step = dt / this.snagTime;
      const share = (this.position - snag.at) / SNAG_WIDTH;
      this.position += SNAG_WIDTH / this.snagTime * dt;
      this.strain += this.cost(snag, share + step) - this.cost(snag, share);
      if (this.strain < 1 && this.position >= snag.at + SNAG_WIDTH) {
        this.passed++;
        this.easedFrom = null;
        if (this.hard) this.recoil = HEAVE.recoil;
        events.push('through');
      }
    } else {
      // Up to the snag and no further: what is left of the step is too short to be felt.
      this.position = Math.min(this.position + this.speed * dt, snag?.at ?? 1);
      this.strain += this.strainRate * dt;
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
    this.byHand = false;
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
