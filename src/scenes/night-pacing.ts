// What the desk lets through at once, so the night can be read: one warning per wind-up, one alert per new
// contact at a door, one banner at a time, one voice line per batch of events, and the asides kept for the
// breaths between assaults. Presentation only: nothing here changes what the simulation does.

import type { SectorId } from '../core/types';

/**
 * Remembers the wind-up warnings heard. A warning re-sent before its own wind-up could have ended is the same
 * warning: on the full moon a boar at a raised barrier re-announces his blow on every tick (core/night.ts).
 */
export class WarningGate {
  private readonly last = new Map<string, number>();

  /** True when this warning is a new one for that enemy; every call counts as heard, so a stream of them is one. */
  admit(enemyId: number, kind: string, now: number, seconds: number): boolean {
    const key = `${enemyId}:${kind}`;
    const previous = this.last.get(key);
    this.last.set(key, now);
    return previous === undefined || now - previous >= seconds;
  }

  forget(enemyId: number): void {
    for (const key of this.last.keys()) if (key.startsWith(`${enemyId}:`)) this.last.delete(key);
  }
}

/** How long a door must stand empty before someone at it is news again. */
export const DOOR_REARM_SECONDS = 3;

interface DoorState {
  armed: boolean;
  bossArmed: boolean;
  emptySince: number | null;
  bossGoneSince: number | null;
}

/** The sound for a door nobody is watching: on a new contact only, never as a metronome. */
export class DoorAlerts {
  private readonly doors = new Map<SectorId, DoorState>();

  constructor(private readonly rearm = DOOR_REARM_SECONDS) {}

  /**
   * One door, now. True when someone just reached it (it had stood empty) or the neighbour just did, and
   * the door is not on the main monitor. A contact on the watched door is seen, so it is used up silently.
   */
  contact(sector: SectorId, now: number, atDoor: number, bossAtDoor: boolean, watched: boolean): boolean {
    const door = this.doors.get(sector) ?? { armed: true, bossArmed: true, emptySince: null, bossGoneSince: null };
    this.doors.set(sector, door);
    let news = false;
    if (atDoor > 0) {
      door.emptySince = null;
      if (door.armed) news = true;
      door.armed = false;
    } else {
      door.emptySince ??= now;
      if (now - door.emptySince >= this.rearm) door.armed = true;
    }
    if (bossAtDoor) {
      door.bossGoneSince = null;
      if (door.bossArmed) news = true;
      door.bossArmed = false;
    } else {
      door.bossGoneSince ??= now;
      if (now - door.bossGoneSince >= this.rearm) door.bossArmed = true;
    }
    return news && !watched;
  }
}

export interface Banner {
  readonly text: string;
  readonly kind: '' | 'bad' | 'good';
  /** Something to act on (a door gone, a lane, a lost camera): it goes before the news. */
  readonly urgent: boolean;
}

/** Banner timing, in seconds of the night (it stands still while the night is held). */
export const BANNER = {
  /** The CSS animation's whole life (styles.css `.banner div`). */
  life: 3.2,
  /** The least a banner stays up when another is waiting: long enough to read three words. */
  minShow: 1.5,
  /** A banner that waited longer than this is old news and is dropped. */
  maxWait: 4,
} as const;

interface Waiting extends Banner {
  readonly at: number;
}

/** One banner on the monitor at a time; the others wait their turn, what can be acted on first. */
export class BannerQueue {
  private showing: { readonly banner: Banner; readonly since: number } | null = null;
  private readonly waiting: Waiting[] = [];

  push(banner: Banner, now: number): void {
    // The same words already up or waiting say nothing new.
    if (this.showing?.banner.text === banner.text && now - this.showing.since < BANNER.minShow) return;
    if (this.waiting.some(w => w.text === banner.text)) return;
    this.waiting.push({ ...banner, at: now });
  }

  /** The one showing was taken down (its animation ended, or the desk was cleared). */
  gone(): void {
    this.showing = null;
  }

  clear(): void {
    this.showing = null;
    this.waiting.length = 0;
  }

  get current(): Banner | null {
    return this.showing?.banner ?? null;
  }

  get queued(): number {
    return this.waiting.length;
  }

  /** The banner to put up now (the one showing comes down for it), or null when nothing changes. */
  next(now: number): Banner | null {
    if (this.showing && now - this.showing.since >= BANNER.life) this.showing = null;
    for (let i = this.waiting.length - 1; i >= 0; i--) if (now - this.waiting[i]!.at > BANNER.maxWait) this.waiting.splice(i, 1);
    if (this.waiting.length === 0) return null;
    if (this.showing && now - this.showing.since < BANNER.minShow) return null;
    const pick = Math.max(0, this.waiting.findIndex(w => w.urgent));
    const [chosen] = this.waiting.splice(pick, 1);
    const { at: _at, ...banner } = chosen!;
    this.showing = { banner, since: now };
    return banner;
  }
}

/** A voice line asked for by one event of a batch. */
export interface VoiceAsk {
  /** It cuts a line in progress. */
  readonly interrupt: boolean;
}

/**
 * The order in which the lines asked for in one batch of events are tried; the first one heard ends it.
 * A line that a later line of the same batch would cut is never started: the last interrupting line goes first,
 * then the earlier interrupting ones, then the others in the order they came (as each would have been dropped
 * behind the first one heard).
 */
export function voiceOrder(asks: readonly VoiceAsk[]): number[] {
  const cutting = asks.map((ask, i) => (ask.interrupt ? i : -1)).filter(i => i >= 0).reverse();
  const polite = asks.map((ask, i) => (ask.interrupt ? -1 : i)).filter(i => i >= 0);
  return [...cutting, ...polite];
}

/** A line that is not urgent, kept for the next breath of the night instead of being said over an assault. */
export interface HeldLine {
  readonly id: string;
  readonly at: number;
  /** Past this (night seconds) it is old news and is dropped; Infinity for a line that still says something true. */
  readonly until: number;
}

/**
 * The asides of an assault (praise, a trap gone, a neighbour's patter): held while the yard is busy and a breath
 * is still to come, then said one at a time in the breath. Each id waits once; a stale one is dropped.
 */
export class BreathLines {
  private readonly held: HeldLine[] = [];

  /** `first` puts a line said once a run ahead of the pooled asides already waiting. */
  hold(id: string, now: number, staleAfter: number, first = false): void {
    if (this.held.some(line => line.id === id)) return;
    const line = { id, at: now, until: now + staleAfter };
    if (first) this.held.unshift(line);
    else this.held.push(line);
  }

  get waiting(): number {
    return this.held.length;
  }

  /** The line to say now: in a breath, with nothing being said. Stale lines go first, unsaid. */
  next(now: number, breathing: boolean, speaking: boolean): HeldLine | null {
    for (let i = this.held.length - 1; i >= 0; i--) if (now > this.held[i]!.until) this.held.splice(i, 1);
    if (!breathing || speaking) return null;
    return this.held.shift() ?? null;
  }

  clear(): void {
    this.held.length = 0;
  }
}

/**
 * How long « La porte a lâché ! » waits for the house defence that follows a breach. Over nights 1–7, five seeds
 * and seven yards, 196 of the 199 defences that came within 3 s of a breach came within one step (1/60 s) of it.
 */
export const BREACH_LINE_GRACE = 0.1;
