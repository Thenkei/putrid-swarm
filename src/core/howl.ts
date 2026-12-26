// The howl: a live mic that hears its own speaker. Somewhere in front of it the hall throws nothing back, and there
// the howl falls to nothing. Kept in that place, the note dies; the hall then rings on another one, whose quiet
// place is elsewhere. The street listens all the while: the louder and the longer, the more heads turn.

import type { Rng } from './rng';

export interface HowlShape {
  /** Notes the hall rings on, one after the other. */
  readonly notes: number;
  /** How far from the middle of a quiet place it is still quiet. */
  readonly quiet: number;
  /** How far a quiet place drifts in a second. */
  readonly drift: number;
  /** Notes, the last ones, that also have a place where the howl only drops. */
  readonly dips: number;
}

/** The room there is to move the mic in, in the units every distance here is counted in. It starts against the speaker. */
export const ROOM = { width: 270, height: 78, start: { x: 0, y: 34 } } as const;

export const HOWL = {
  /** Distance from the edge of a quiet place over which the howl swells to its loudest. */
  swell: 180,
  /** The least it falls to in a place where it only drops. */
  dip: 0.34,
  /** Seconds in the quiet it takes for a note to die. Leaving revives it twice as fast. */
  dying: 1.2,
  /** Distance the hand covers in a second, at most. */
  hand: 460,
  /** Cupping the grille takes a second hand, quietening the sound but slowing a sweep across the room. */
  cuppedHand: 86,
  cuppedVolume: 0.55,
  handspan: 16,
  /** Seconds for an echo to return to a covered mic, to catch it, then to die away.
   * Throw it back once per note. The shallow dips give a longer distraction. */
  echo: { returnIn: .75, window: .5, fade: .4, distract: .8, falseLead: 1.3, loss: .9 },
  /** How far a note's quiet place is, at least, from where the mic is when it starts: against the speaker, then in the last one. */
  apart: [130, 95],
  /** Heads in the street. The last one to turn brings them in. */
  heads: 5,
  /** Seconds of the loudest howl for each head. */
  perHead: 1.5,
} as const;

/** Two heads may turn. For each one after that Hugo waits, flat against the wall, until it looks away. */
export const HOWL_FUMBLE = { freeHeads: 2, minutesPerHead: 5 } as const;

/** The rules advance in steps this long, so the outcome does not depend on the frame rate. */
const STEP = 1 / 120;

export interface Spot {
  readonly x: number;
  readonly y: number;
}
interface Note {
  readonly quiet: Spot;
  readonly dip: Spot | null;
  /** Which way the quiet place drifts, in radians. */
  readonly heading: number;
}

/**
 * `hush` is the mic reaching a quiet place, `back` its leaving before the note has died, `died` the end of a note and
 * `silence` that of the last one. `turned` is a head in the street, `found` the last of them: the end of the attempt.
 */
export type HowlEvent = 'hush' | 'back' | 'died' | 'silence' | 'turned' | 'found';

const away = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y);

export class Howl {
  mic: Spot = ROOM.start;
  /** Notes that have died. */
  dead = 0;
  /** Heads that have turned. */
  heads = 0;
  /** How far gone the note is: 1 and it is dead. */
  dying = 0;
  cupped = false;
  private readonly notes: readonly Note[];
  private target: Spot = ROOM.start;
  private quiet: Spot;
  private heading: number;
  private noise = 0;
  private hushed = false;
  private over = false;
  private echoAge = 0;
  private spent = false;
  private diverted = 0;
  private duration = 0;

  constructor(rng: Rng, private readonly shape: HowlShape) {
    const [first, next] = HOWL.apart;
    // Clear of the edges, so a quiet place can be overshot on every side, and heard as such. The first draw far enough
    // from all of those, or the farthest of the lot: two places can leave no room for a third.
    const place = (from: readonly Spot[], apart: number): Spot => {
      let best: Spot = ROOM.start, clear = -1;
      for (let i = 0; i < 40 && clear < apart; i++) {
        const at = { x: 30 + rng.next() * (ROOM.width - 50), y: 14 + rng.next() * (ROOM.height - 28) };
        const least = Math.min(...from.map(other => away(at, other)));
        if (least > clear) [best, clear] = [at, least];
      }
      return best;
    };
    let before: Spot = ROOM.start;
    this.notes = Array.from({ length: shape.notes }, (_, i) => {
      const quiet = place([before], i ? next : first);
      // Never where the mic already is: the howl opens at full voice, not on a false hope.
      const dip = i >= shape.notes - shape.dips ? place([quiet, before], next) : null;
      before = quiet;
      return { quiet, dip, heading: rng.next() * Math.PI * 2 };
    });
    this.quiet = this.notes[0]!.quiet;
    this.heading = this.notes[0]!.heading;
  }

  /** 0 where it is quiet, 1 at its loudest. */
  get level(): number {
    return this.levelAt(this.mic);
  }

  /** What escapes into the street. A hand over the grille buys time but cannot kill a note. */
  get heard(): number {
    return this.level * (this.cupped ? HOWL.cuppedVolume : 1);
  }

  /** After finding real silence, a hand over the grille can follow it as it moves.
   * A lost note leaves a brief trace only as long as it can still be recovered. */
  get pocket(): Spot | null {
    return this.cupped && this.dying > 0 && !this.over ? this.quiet : null;
  }

  /** Fraction of the noise it takes to turn the next head. */
  get attention(): number {
    return this.noise / HOWL.perHead;
  }

  /** The returning echo closes on the grille. At 1, lifting the hand
   * throws it down the street. Holding too long lets it pass. */
  get echo(): number | null {
    if (!this.cupped || !this.canEcho || this.level === 0 || this.echoAge >= HOWL.echo.returnIn + HOWL.echo.window) return null;
    return Math.min(1, this.echoAge / HOWL.echo.returnIn);
  }

  get canEcho(): boolean { return !this.over && !this.spent; }
  /** How much longer the next listener is looking away, as a share of the diversion. */
  get distraction(): number { return this.diverted > 0 ? this.diverted / this.duration : 0; }

  /** Uncover on purpose. A blur or a cancelled drag never makes this choice. */
  uncover(intentional: boolean): boolean {
    const caught = intentional && this.echo === 1;
    this.releaseSweep(intentional);
    this.cupped = false;
    this.echoAge = 0;
    if (!caught) return false;
    this.spent = true;
    this.duration = this.diverted = this.dipped ? HOWL.echo.falseLead : HOWL.echo.distract;
    return true;
  }

  /** Listen one handspan either side of the mic. A flat spot gives no direction,
   * and the shallow dips of the later notes can lead a player astray. */
  get quieter(): Spot | null {
    const { x, y } = this.mic;
    const left = this.levelAt({ x: Math.max(0, x - HOWL.handspan), y });
    const right = this.levelAt({ x: Math.min(ROOM.width, x + HOWL.handspan), y });
    const above = this.levelAt({ x, y: Math.max(0, y - HOWL.handspan) });
    const below = this.levelAt({ x, y: Math.min(ROOM.height, y + HOWL.handspan) });
    if (Math.min(left, right, above, below) >= this.level) return null;
    return Math.min(left, right) < Math.min(above, below)
      ? { x: left < right ? -1 : 1, y: 0 }
      : { x: 0, y: above < below ? -1 : 1 };
  }

  private levelAt(at: Spot): number {
    const swell = (from: Spot): number => Math.max(0, Math.min(1, (away(at, from) - this.shape.quiet) / HOWL.swell));
    const dip = this.notes[this.dead]?.dip;
    return Math.min(swell(this.quiet), dip ? Math.max(HOWL.dip, swell(dip)) : 1);
  }

  /** The mic is in a place where it only drops: as low as it gets there. */
  get dipped(): boolean {
    return this.level === HOWL.dip;
  }

  /** Minutes of daylight the last head to turn costs. */
  get toll(): number {
    return this.heads > HOWL_FUMBLE.freeHeads ? HOWL_FUMBLE.minutesPerHead : 0;
  }

  /** Where the hand takes the mic next, as fast as it can. */
  get destination(): Spot { return this.target; }

  /** Brake in silence. A short correction that stays in the same pocket
   * can finish, as can a flick in open sound. Cancelling always stops. */
  releaseSweep(intentional: boolean): void {
    if (!intentional || (this.level === 0 && this.levelAt(this.target) > 0)) this.target = this.mic;
  }

  carry({ x, y }: Spot): void {
    this.target = { x: Math.max(0, Math.min(ROOM.width, x)), y: Math.max(0, Math.min(ROOM.height, y)) };
  }

  /** Picks the search up again, the mic back against the speaker. False if it could not have been left like this. */
  resume(dead: number, heads: number): boolean {
    if (dead >= this.notes.length || heads >= HOWL.heads) return false;
    this.dead = dead;
    this.heads = heads;
    this.ring();
    return true;
  }

  /** What happened during `seconds`, in order. Nothing happens once the last note is dead or the last head has turned. */
  update(seconds: number): HowlEvent[] {
    const events: HowlEvent[] = [];
    for (let rest = seconds; rest > 1e-9 && !this.over; rest -= STEP) this.step(Math.min(STEP, rest), events);
    return events;
  }

  private ring(): void {
    const { quiet, heading } = this.notes[this.dead]!;
    this.quiet = quiet;
    this.heading = heading;
    this.dying = 0;
    this.hushed = false;
    this.spent = false;
    this.echoAge = this.diverted = 0;
  }

  private step(dt: number, events: HowlEvent[]): void {
    this.move(dt);
    const { heard } = this;
    const { returnIn, window, fade, loss } = HOWL.echo;
    this.echoAge = this.cupped && !this.spent && heard > 0 ? (this.echoAge + dt) % (returnIn + window + fade) : 0;
    if ((heard === 0) !== this.hushed) {
      this.hushed = heard === 0;
      events.push(this.hushed ? 'hush' : 'back');
    }
    this.dying = Math.max(0, this.dying + dt / HOWL.dying * (this.hushed ? 1 : -2));
    if (this.dying >= 1) {
      this.dead++;
      this.over = this.dead === this.notes.length;
      events.push(this.over ? 'silence' : 'died');
      if (!this.over) this.ring();
      return;
    }
    // The listener's attention ebbs, but the live mic can still hear itself.
    // A thrown echo never kills a note or undoes a head that already turned.
    if (this.diverted > 0) {
      const away = Math.min(this.diverted, dt);
      this.diverted -= away;
      this.noise = Math.max(0, this.noise - away * loss) + heard * (dt - away);
    } else this.noise += heard * dt;
    if (this.noise < HOWL.perHead) return;
    this.noise -= HOWL.perHead;
    this.heads++;
    this.over = this.heads === HOWL.heads;
    events.push(this.over ? 'found' : 'turned');
  }

  private move(dt: number): void {
    const far = away(this.mic, this.target);
    const speed = this.cupped ? HOWL.cuppedHand : HOWL.hand;
    const share = far > 0 ? Math.min(1, speed * dt / far) : 0;
    this.mic = { x: this.mic.x + (this.target.x - this.mic.x) * share, y: this.mic.y + (this.target.y - this.mic.y) * share };
    let x = this.quiet.x + Math.cos(this.heading) * this.shape.drift * dt, y = this.quiet.y + Math.sin(this.heading) * this.shape.drift * dt;
    // It turns back at the walls.
    if (x < 20 || x > ROOM.width - 10) this.heading = Math.PI - this.heading;
    if (y < 12 || y > ROOM.height - 12) this.heading = -this.heading;
    x = Math.max(20, Math.min(ROOM.width - 10, x));
    y = Math.max(12, Math.min(ROOM.height - 12, y));
    this.quiet = { x, y };
  }
}
