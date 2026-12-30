// Spoken lines with their subtitle. The subtitle is the source of truth for meaning: it shows
// with the sound off, when a recording is missing, and carries the translation in English.

import type { Strings } from '../i18n/fr';
import { audio } from './audio';
import { Decks } from './deck';
import { S } from './i18n';

export type VoiceId = keyof Strings['voice'];

const said = new Set<string>();
const decks = new Decks<VoiceId>();

const numbered = (stem: string, count: number): readonly VoiceId[] => Array.from({ length: count }, (_, i) => (i === 0 ? stem : `${stem}_${i + 1}`) as VoiceId);
const QUIET_HOME_LINES: readonly VoiceId[] = ['vo_home_4', 'vo_home_10'];

/** Moments that come back day after day have several lines, so the same one is not heard every time. */
export const LINES = {
  car: numbered('vo_car', 10),
  home: numbered('vo_home', 10).filter(line => !QUIET_HOME_LINES.includes(line)),
  nightfall: numbered('vo_nightfall', 4),
  dawn: numbered('vo_dawn', 4),
  houseVictory: ['vo_house_victory_1', 'vo_house_victory_2', 'vo_house_victory_3', 'vo_house_victory_4'],
  houseDefense: ['vo_house_shotgun_1', 'vo_house_shotgun_2', 'vo_house_shotgun_3'],
  /** Back at the desk with few shells left, then with none (core/shells.ts). */
  shellsLow: ['vo_shells_low_1', 'vo_shells_low_2', 'vo_shells_low_3'],
  shellsLast: ['vo_shells_last_1', 'vo_shells_last_2', 'vo_shells_last_3'],
  /** The last few of a wave turn back, once the first three ebbs of a run have been said (core/ebb-lines.ts). */
  ebbAgain: ['vo_ebb_again_1', 'vo_ebb_again_2', 'vo_ebb_again_3', 'vo_ebb_again_4'],
  praise: ['vo_good_1', 'vo_good_2', 'vo_good_3'],
  smoke: ['vo_egg_smoke_1', 'vo_egg_smoke_2', 'vo_egg_smoke_3'],
  /** The break's horn, honked in the yard for no reason; a washer dropped down the well. */
  honk: ['vo_egg_honk_1', 'vo_egg_honk_2', 'vo_egg_honk_3'],
  well: ['vo_egg_well_1', 'vo_egg_well_2', 'vo_egg_well_3'],
  /** The one hand had to go from one row of keys to the other (one-armed nights only). */
  hand: numbered('vo_hand', 4),
  // The shed: what comes back every time he drifts, comes to, is talked to, goes for you, or is lost mid-sentence.
  shedName: ['vo_shed_name_1', 'vo_shed_name_2', 'vo_shed_name_3'],
  shedDodge: ['vo_shed_dodge_1', 'vo_shed_dodge_2', 'vo_shed_dodge_3'],
  shedCut: ['vo_shed_cut_1', 'vo_shed_cut_2', 'vo_shed_cut_3'],
  bakerDrift: ['vo_baker_drift_1', 'vo_baker_drift_2', 'vo_baker_drift_3', 'vo_baker_drift_4'],
  bakerLucid: ['vo_baker_lucid_1', 'vo_baker_lucid_2', 'vo_baker_lucid_3', 'vo_baker_lucid_4'],
  // The radio: the voice slipping off the dial, every time it does.
  radioLost: ['vo_radio_lost_1', 'vo_radio_lost_2', 'vo_radio_lost_3'],
  // The relay of the last night: Hugo at the instrument as the hand gets nearer, the switch, and what answers.
  relayAgain: ['vo_relay_again_1', 'vo_relay_again_2', 'vo_relay_again_3'],
  relayFar: ['vo_relay_far_1', 'vo_relay_far_2', 'vo_relay_far_3'],
  relayCloser: ['vo_relay_closer_1', 'vo_relay_closer_2', 'vo_relay_closer_3'],
  relayCrests: ['vo_relay_crests_1', 'vo_relay_crests_2', 'vo_relay_crests_3'],
  relayAlmost: ['vo_relay_almost_1', 'vo_relay_almost_2', 'vo_relay_almost_3'],
  relayCaught: ['vo_relay_caught_1', 'vo_relay_caught_2', 'vo_relay_caught_3'],
  relayEarly: ['vo_relay_early_1', 'vo_relay_early_2', 'vo_relay_early_3'],
  relayCall: ['vo_relay_call_1', 'vo_relay_call_2', 'vo_relay_call_3'],
  relayFamily: ['vo_relay_family_1', 'vo_relay_family_2', 'vo_relay_family_3'],
  relayNobody: ['vo_relay_nobody_1', 'vo_relay_nobody_2', 'vo_relay_nobody_3'],
} as const satisfies Record<string, readonly VoiceId[]>;

/**
 * What a moment's lines become once the orchard has taken the arm: some lines about it join the
 * others, and the lines a man with both arms would say leave.
 */
const ONE_ARMED: Partial<Record<Moment, { readonly add: readonly VoiceId[]; readonly drop?: readonly VoiceId[] }>> = {
  car: { add: numbered('vo_car_arm', 3) },
  home: { add: numbered('vo_home_arm', 3), drop: ['vo_home_3'] },
  nightfall: { add: numbered('vo_nightfall_arm', 3) },
  dawn: { add: numbered('vo_dawn_arm', 3) },
};

/** The lines available for this moment in the current context. */
export function linesFor(moment: Moment, oneArmed = false, quietTrip = false, hoursLeft?: number): readonly VoiceId[] {
  const lines = moment === 'home' && quietTrip ? [...LINES.home, ...QUIET_HOME_LINES] : LINES[moment];
  const change = oneArmed ? ONE_ARMED[moment] : undefined;
  const available = change ? [...lines.filter((line) => !change.drop?.includes(line)), ...change.add] : lines;
  // Hugo only comments on the setting sun on a late return.
  return moment === 'home' && hoursLeft !== undefined && hoursLeft > 3
    ? available.filter(line => line !== 'vo_home_8') : available;
}

/** What is written under the picture: the seconds it still has to be read, and the clock taking it off while it can be. */
interface Caption { readonly seconds: number; readonly since: number; readonly timer: number | null }
let caption: Caption | null = null;
/** The screen is black, or on its way there, between two scenes. */
let curtain = false;

const host = (): HTMLElement | null => document.getElementById('subtitle');
export const subtitleActive = (): boolean => caption !== null;

/** A caption with less than this left to be read is not worth showing again (seconds). */
const LEAST_READING = 0.7;

/** Reading time for a line that has no recording. */
export const readingSeconds = (text: string): number => Math.min(6, 1.2 + text.length * 0.055);

export interface SayOptions {
  /** Hide the subtitle when the same words are already on screen. */
  readonly subtitle?: boolean;
  /** Cut off a line in progress instead of being dropped. */
  readonly interrupt?: boolean;
  /** For a recurring moment: the protagonist has one arm left, and some of what he says knows it. */
  readonly oneArmed?: boolean;
  /** The just-ended outing was recorded as having no encounters. */
  readonly quietTrip?: boolean;
  readonly hoursLeft?: number;
}

/** Speaks a line. Returns its duration in seconds, or 0 if it was dropped because another line is running. */
export function say(id: VoiceId, options: SayOptions = {}): number {
  if (audio.speaking && !options.interrupt) return 0;
  const text = S().voice[id];
  const seconds = audio.say(id, options.interrupt ?? false) || readingSeconds(text);
  if (options.subtitle !== false) showSubtitle(text, seconds + 0.6);
  return seconds;
}

/** Speaks a line the first time `key` is seen in this session; later calls are ignored. */
export function sayOnce(key: string, id: VoiceId, options: SayOptions = {}): number {
  if (said.has(key)) return 0;
  const seconds = say(id, options);
  if (seconds > 0) said.add(key);
  return seconds;
}

export type Moment = keyof typeof LINES;

/** The next line for a recurring moment, never the one picked last time. */
export const pickLine = (moment: Moment, oneArmed = false, quietTrip = false, hoursLeft?: number): VoiceId =>
  decks.next(moment, linesFor(moment, oneArmed, quietTrip, hoursLeft)) as VoiceId;

/** Speaks one of the lines written for a recurring moment. A line is only used up when it can be said. */
export function sayAny(moment: Moment, options: SayOptions = {}): number {
  if (audio.speaking && !options.interrupt) return 0;
  return say(pickLine(moment, options.oneArmed, options.quietTrip, options.hoursLeft), options);
}

export function showSubtitle(text: string, seconds: number): void {
  const node = host();
  if (!node) return;
  node.textContent = text;
  if (caption?.timer != null) window.clearTimeout(caption.timer);
  if (curtain) caption = { seconds, since: 0, timer: null };
  else runCaption(node, seconds);
}

function runCaption(node: HTMLElement, seconds: number): void {
  node.classList.add('on');
  const timer = window.setTimeout(() => {
    node.classList.remove('on');
    caption = null;
  }, seconds * 1000);
  caption = { seconds, since: performance.now(), timer };
}

/**
 * Between two scenes the voice may run on, but the words wait: every scene has its own place for them, and a caption
 * left up through the black jumped from one to the other. Its reading time waits with it.
 */
export function dropCurtain(): void {
  if (curtain) return;
  curtain = true;
  host()?.classList.remove('on');
  if (caption?.timer == null) return;
  window.clearTimeout(caption.timer);
  caption = { seconds: caption.seconds - (performance.now() - caption.since) / 1000, since: 0, timer: null };
}

export function raiseCurtain(): void {
  if (!curtain) return;
  curtain = false;
  const node = host();
  // Words that were about to leave are not brought back for a blink.
  if (node && caption && caption.seconds > LEAST_READING) runCaption(node, caption.seconds);
  else caption = null;
}

/** Cuts the current line and its subtitle (scene changes, skipping a cut-scene). */
export function hush(): void {
  audio.stopVoice();
  if (caption?.timer != null) window.clearTimeout(caption.timer);
  caption = null;
  host()?.classList.remove('on');
}
