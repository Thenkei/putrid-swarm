import { epicFlag } from './epics';
import type { GameState } from './types';

/** One of them, walking a stretch of the lane up and down and standing a moment at each end. */
export interface Prowler {
  readonly from: number;
  readonly to: number;
  /** Metres a second: a shamble, well under the neighbour's pace. */
  readonly speed: number;
  /** Seconds it stands at each end before turning back. */
  readonly rest: number;
  /** Seconds into its round at the moment the camera cuts to the garden. */
  readonly lead: number;
}

export interface Garden {
  readonly length: number;
  /** The stretch where a man who holds still cannot be found. */
  readonly cover: readonly [number, number];
  readonly prowlers: readonly Prowler[];
}

/**
 * Positions are metres along the neighbour's route. Each camera watches one garden. Every round runs from well
 * short of the cover to well past its near end, so one of them can only be got past by letting it walk by while he
 * holds still in there, and from anywhere in the cover the way out opens once a round. The first garden is mostly
 * hedge and teaches that; the washing line is one hanging sheet between two open runs, as wide as the sheet the feed
 * draws; the greenhouse has two of them on one rhythm, and both must be behind him at once.
 */
export const GARDENS: readonly Garden[] = [
  { length: 18, cover: [6.6, 14.4], prowlers: [{ from: 3.2, to: 14.6, speed: 1.4, rest: 1.6, lead: 3.1 }] },
  { length: 22, cover: [9, 11.4], prowlers: [{ from: 4.4, to: 17.4, speed: 1.4, rest: 1.5, lead: 17.8 }] },
  { length: 24, cover: [7, 12.4], prowlers: [
    { from: 3.6, to: 11.8, speed: 1.2, rest: 2.77, lead: 18.7 },
    { from: 3.8, to: 19.4, speed: 1.9, rest: 1.4, lead: .9 },
  ] },
];

/** 'wicket': he reaches the end of a garden. 'next': the camera cuts to the following one. */
export type GardenEvent = 'moving' | 'caught' | 'wicket' | 'next' | 'home' | 'fled';

export const WALK_SPEED = 2.9;
/** How far his steps carry: one of them within this of a man who moves hears him. */
export const HEARING = 3.2;
/** One of them this close to a man standing in the open is on him. */
export const TOUCH = 1.1;
/** He lets one that walks at him no nearer than this: he gives ground first. */
export const RETREAT = 2;
/** The gatepost he starts each garden behind hides him as well as the cover does. */
export const GATEPOST = .7;
/** Seconds of steps heard, or of one of them standing over him, before they turn on him. */
export const HEARD_SECONDS = .75;
export const FOUND_SECONDS = .9;
const CALM_RATE = .5;
/** They stand and listen this long after a noise stops, and longer over the place they heard him bolt from. */
const LINGER_SECONDS = 1.3;
const SEARCH_SECONDS = 2.6;
const LURE_SPEED = 1.5;
const LURE_REACH = 1.6;
const BOLT_SPEED = 5.6;
/** The latch, the wicket, a look back at the window. */
export const GATE_SECONDS = .9;
/** His refuge is this far inside the near end of the cover. */
const REFUGE_DEPTH = .8;
/** Told to stop this close to his cover or to the wicket, he takes the last stride to it rather than freeze in the open. */
export const DIVE = .9;
/** How long before the warning comes true: time to read it and take the signal away. */
export const WARNING_SECONDS = .8;
/** A curtain is seen later than a lamp. */
export const CURTAIN_DELAY = .4;
/** Each run starts the rounds of the later gardens a little differently: at most this many steps of this many seconds. */
/** The moments of the next stride at which a step is tried against their hearing. */
const PINNED_AHEAD = [.1, WARNING_SECONDS / 2, WARNING_SECONDS] as const;
const START_SHIFTS = 5;
const START_SHIFT_SECONDS = .9;

const cycle = (p: Prowler) => 2 * ((p.to - p.from) / p.speed + p.rest);

/**
 * Where a round has one of them `t` seconds in, which way it walks (0 while it stands at an end), and how much of
 * its pause there has gone by (0 to 1).
 */
export function roundAt(p: Prowler, t: number): { x: number; heading: -1 | 0 | 1; end: -1 | 0 | 1; rest: number } {
  const leg = (p.to - p.from) / p.speed;
  const u = ((t + p.lead) % cycle(p) + cycle(p)) % cycle(p);
  if (u < leg) return { x: p.from + u * p.speed, heading: 1, end: 0, rest: 0 };
  if (u < leg + p.rest) return { x: p.to, heading: 0, end: 1, rest: (u - leg) / p.rest };
  if (u < 2 * leg + p.rest) return { x: p.to - (u - leg - p.rest) * p.speed, heading: -1, end: 0, rest: 0 };
  return { x: p.from, heading: 0, end: -1, rest: (u - 2 * leg - p.rest) / p.rest };
}

/** At an end it stands facing the way it came, then turns: the last third of the pause shows where it goes next. */
const TURN_AT = .62;

export class GardenEscort {
  garden = 0;
  position = 0;
  /** Seconds since the camera cut to this garden. */
  time = 0;
  /** The clock their rounds run on. It stops while any of them has heard something, so the pattern never drifts. */
  beat = 0;
  alert = 0;
  strikes = 0;
  advance = false;
  walking = false;
  signalTime = -Infinity;
  signalPosition = 0;
  /** 'path': he is the player's to guide. 'bolt': heard, he runs back to his refuge. 'gate': through a wicket. */
  mode: 'path' | 'bolt' | 'gate' = 'path';
  /** When he last changed between moving and holding still. */
  paceTime = -Infinity;
  /** When and where he was last heard out. */
  caughtTime = -Infinity;
  caughtPosition = 0;
  gateTime = -Infinity;
  /** One of them is walking at him where he stands in the open: he gives ground at its pace. */
  backing = false;
  /** Seconds they still stand listening. */
  attention = 0;
  /** Where the noise came from. */
  noiseAt = 0;
  /** How far each has stepped off its round, towards the noise. */
  readonly lure: number[] = [];
  /** Which of them heard him last: they face the noise, the others only stop. */
  readonly drawn: boolean[] = [];
  outcome: 'playing' | 'home' | 'fled' = 'playing';
  private delay = 0;
  /** Where the stop signal already given will take effect. */
  private haltAt = 0;
  private checkpoint = 0;

  /** `garden` opens the escort on a later camera: the tests and the measuring tools start there. */
  constructor(readonly lamp: boolean, private readonly seed: number, garden = 0) { this.enter(garden); }

  get layout() { return GARDENS[this.garden]!; }
  get noiseLevel() { return Math.min(1, this.alert); }
  get inCover() { return covered(this.layout, this.position); }
  /** Cover only hides a man who holds still. */
  get hidden() { return this.mode === 'path' && this.inCover && !this.walking; }
  /** The shelter he would run back to. */
  get refuge() { return this.checkpoint; }

  /** Where one of them stands on the lane now, or `ahead` seconds from now if nothing disturbs its round. */
  prowlerAt(index: number, ahead = 0) {
    return roundAt(this.layout.prowlers[index]!, this.beat + ahead).x + (this.lure[index] ?? 0);
  }
  /** Which way it faces: the noise while it listens, otherwise the way it walks or is about to walk. */
  facing(index: number): -1 | 1 {
    if (this.listening && this.drawn[index]) return this.noiseAt >= this.prowlerAt(index) ? 1 : -1;
    const lure = this.lure[index] ?? 0;
    // Walking back to its round after a noise.
    if (lure !== 0) return lure > 0 ? -1 : 1;
    const { heading, end, rest } = roundAt(this.layout.prowlers[index]!, this.beat);
    if (heading) return heading;
    return (rest < TURN_AT ? end : -end) as -1 | 1;
  }
  /** They have stopped for a noise. */
  get listening() { return this.attention > 0 || this.watched; }

  private near(reach: number, at = this.position, ahead = 0) {
    return this.layout.prowlers.some((_, i) => Math.abs(at - this.prowlerAt(i, ahead)) <= reach);
  }
  /** Inside the hearing of one of them, whatever he is doing. */
  get inEarshot() { return this.mode === 'path' && this.near(HEARING); }
  /**
   * Holding still with one of them near enough that setting off now would be heard before the warning could help.
   * One that trails behind him and falls back as he runs does not pin him.
   */
  get pinned() {
    if (this.mode !== 'path' || this.walking) return false;
    const wait = this.lamp ? 0 : CURTAIN_DELAY;
    return PINNED_AHEAD.some(ahead =>
      this.near(HEARING, Math.min(this.layout.length, this.position + WALK_SPEED * ahead), this.listening ? 0 : wait + ahead));
  }
  /** His steps are being heard right now. */
  get heard() { return this.mode === 'path' && this.walking && this.near(HEARING); }
  /** Standing in the open with one of them on him: it came from behind, and he never saw it. */
  get found() { return this.mode === 'path' && !this.walking && !this.inCover && !this.backing && this.near(TOUCH - .01); }
  /** The gauge is filling. */
  get watched() { return this.heard || this.found; }

  /**
   * True a moment before something happens to him if nothing changes: his steps about to enter their hearing, or
   * one of them about to reach him where he stands in the open. A curtain is read later than a lamp, so its warning
   * looks that much further ahead: the time left to the player is the same with either.
   */
  get closingIn() {
    if (this.mode !== 'path' || this.watched) return false;
    const ahead = WARNING_SECONDS + (this.lamp ? 0 : CURTAIN_DELAY);
    const reaction = Math.max(0, Math.min(ahead, this.delay));
    const movingTime = (this.walking ? reaction : 0) + (this.advance ? ahead - reaction : 0);
    const projected = this.advance ? Math.min(this.layout.length, this.position + WALK_SPEED * movingTime) : this.stopPosition;
    // Their rounds stand still while they listen.
    const clock = this.listening ? 0 : ahead;
    if (this.advance || this.delay > ahead) return this.near(HEARING, projected, clock);
    return !covered(this.layout, projected) && this.near(RETREAT + .2, projected, clock);
  }

  /** Where he would stop if signalled now, including the last stride into cover or through a wicket.
   * This is a destination, not a promise that the patrol will let him reach it. */
  get stopPosition(): number {
    if (!this.walking) return this.position;
    if (!this.advance) return this.haltAt;
    const at = this.position + (this.lamp ? 0 : CURTAIN_DELAY * WALK_SPEED);
    const { cover, length } = this.layout;
    if (at < cover[0] && cover[0] - at <= DIVE) return cover[0];
    return length - at <= DIVE ? length : at;
  }

  signal() {
    if (this.outcome !== 'playing' || this.mode !== 'path') return;
    if (this.advance) this.haltAt = this.stopPosition;
    this.advance = !this.advance;
    this.signalTime = this.time;
    this.signalPosition = this.position;
    this.delay = this.lamp ? 0 : CURTAIN_DELAY;
  }

  private enter(garden: number) {
    this.garden = garden;
    this.position = this.checkpoint = this.time = this.alert = this.attention = 0;
    // The first garden always opens on the same moment of the round, with the way to the hedge clear.
    this.beat = garden === 0 ? 0 : (this.seed >>> 0) % START_SHIFTS * START_SHIFT_SECONDS;
    this.mode = 'path';
    this.backing = false;
    this.paceTime = this.caughtTime = this.gateTime = -Infinity;
    this.lure.length = this.drawn.length = 0;
    for (let i = 0; i < this.layout.prowlers.length; i++) { this.lure.push(0); this.drawn.push(false); }
  }

  private halt() {
    if (this.walking) this.paceTime = this.time;
    this.walking = this.advance = false;
    this.signalTime = -Infinity;
    this.delay = 0;
  }

  /** Their side of a step: lean towards a noise, stand and listen, walk back to the round, then carry on. */
  private prowl(dt: number, noisy: boolean) {
    const { prowlers } = this.layout;
    if (noisy) {
      this.attention = Math.max(this.attention, LINGER_SECONDS);
      this.noiseAt = this.position;
      for (let i = 0; i < prowlers.length; i++) {
        const gap = this.position - this.prowlerAt(i);
        this.drawn[i] = Math.abs(gap) <= HEARING;
        // It steps towards the noise, never onto it: a noise alone does not walk one of them into him.
        if (this.drawn[i] && Math.abs(gap) > TOUCH + .3) this.lure[i] = clamp(this.lure[i]! + Math.sign(gap) * LURE_SPEED * dt, LURE_REACH);
      }
      return;
    }
    if (this.attention > 0) { this.attention -= dt; return; }
    let back = true;
    for (const [i, p] of prowlers.entries()) {
      const lure = this.lure[i]!;
      if (lure === 0) continue;
      back = false;
      this.lure[i] = Math.abs(lure) <= p.speed * dt ? 0 : lure - Math.sign(lure) * p.speed * dt;
    }
    if (!back) return;
    this.drawn.fill(false);
    this.beat += dt;
  }

  step(dt: number): GardenEvent {
    if (this.outcome === 'home') return 'home';
    this.time += dt;
    if (this.outcome === 'fled') {
      // He is back in his shelter for the night; they stand over the noise a while, then take up their rounds.
      this.prowl(dt, false);
      return 'fled';
    }
    if (this.mode === 'gate') {
      // Nothing is heard over a latch he knows; their rounds go on behind him.
      this.beat += dt;
      if (this.time - this.gateTime < GATE_SECONDS) return 'moving';
      if (this.garden === GARDENS.length - 1) return this.outcome = 'home';
      this.enter(this.garden + 1);
      return 'next';
    }
    if (this.mode === 'bolt') {
      this.position = Math.max(this.checkpoint, this.position - BOLT_SPEED * dt);
      // Whoever heard him goes to where the noise was and stands over it.
      for (let i = 0; i < this.layout.prowlers.length; i++) {
        if (!this.drawn[i]) continue;
        const gap = this.caughtPosition - this.prowlerAt(i);
        if (Math.abs(gap) > .4) this.lure[i] = clamp(this.lure[i]! + Math.sign(gap) * LURE_SPEED * dt, LURE_REACH * 1.5);
      }
      if (this.position > this.checkpoint) return 'moving';
      this.mode = 'path';
      this.paceTime = this.time;
      if (this.strikes === 2) return this.outcome = 'fled';
      return 'moving';
    }
    this.delay -= dt;
    // Resolve the stop by distance so a short or late frame cannot carry him past
    // the indicated patch of cover. His last moving step is still audible.
    if (this.walking !== this.advance && (this.advance ? this.delay <= 0 : this.position >= this.haltAt)) {
      this.walking = this.advance;
      this.paceTime = this.time;
    }
    if (this.walking) this.position = Math.min(this.advance ? this.layout.length : this.haltAt, this.position + WALK_SPEED * dt);
    this.backing = false;
    if (!this.walking && this.attention <= 0) {
      // One of them comes up the lane at him: he backs away at its pace, without a sound, until something hides him.
      for (let i = 0; i < this.layout.prowlers.length; i++) {
        const x = this.prowlerAt(i);
        if (this.inCover || x <= this.position || x - this.position >= RETREAT) continue;
        this.position = Math.max(0, x - RETREAT);
        this.backing = !this.inCover;
      }
    }
    // His refuge is the near end of the cover he has reached: being heard costs the ground won since.
    if (this.hidden && this.position > GATEPOST) this.checkpoint = this.layout.cover[0] + REFUGE_DEPTH;
    const heard = this.heard, found = this.found;
    this.prowl(dt, heard || found);
    if (heard) this.alert += dt / HEARD_SECONDS;
    else if (found) this.alert += dt / FOUND_SECONDS;
    // A man holding still in the open inside their hearing keeps what they have of him: he holds his breath.
    else if (this.hidden || !this.inEarshot) this.alert = Math.max(0, this.alert - CALM_RATE * dt);
    if (this.alert >= 1) {
      this.strikes++;
      this.caughtTime = this.time;
      this.caughtPosition = this.position;
      this.alert = 0;
      this.halt();
      this.attention = SEARCH_SECONDS;
      this.mode = 'bolt';
      return 'caught';
    }
    if (this.position < this.layout.length) return 'moving';
    this.position = this.layout.length;
    this.halt();
    this.mode = 'gate';
    this.gateTime = this.time;
    return 'wicket';
  }
}

const clamp = (value: number, reach: number) => Math.max(-reach, Math.min(reach, value));

/** The gatepost and the garden's cover are the two places a still man is hidden. */
export function covered(garden: Garden, position: number) {
  return position <= GATEPOST || (position >= garden.cover[0] && position <= garden.cover[1]);
}

export type GardenDawn = 'home' | 'fled' | 'shut';

/** What the house across the street shows at the dawn after the escort. A crossing outranks a refusal. */
export function gardenDawn(state: GameState, night: number): GardenDawn | undefined {
  // Earlier campaigns played the escort on night six.
  if (night !== (epicFlag(state, 'gardenNight') || 6)) return;
  if (epicFlag(state, 'neighbor')) return 'home';
  if (epicFlag(state, 'gardenWalk')) return 'fled';
  // Saves from before the refusal was recorded carry no flag and show nothing, as they always did.
  if (epicFlag(state, 'gardenShut')) return 'shut';
}
