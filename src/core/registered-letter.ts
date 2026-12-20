// The registered letter of night 5, outside the six seconds at the gate (those are in core/night.ts).
//
// By day: the delivery slip in the mailbox has a back. Its small print is the night's criterion, in the Post's
// words: the slip is not to be signed, the carrier knocks twice and waits, without a signature she ticks her own
// box and leaves the letter, and any gesture against her counts as a refusal. Signing the slip and putting it
// back is the one wrong turn: a quarter of an hour, once, nothing changed that night, and the slip turned over
// for whoever had not read its back.
//
// At dawn: a letter delivered waits, morning after morning, until it is opened; a letter refused leaves its
// receipt card at the foot of the door, her box ticked all the same.

import { BOSS } from './data/enemies';
import { hasDaylight } from './calendar';
import { epicFlag, markEpic } from './epics';
import { slipInBox } from './mailbox';
import type { GameState, NightReport } from './types';

/**
 * The back of the slip was read. It is the notebook's finding `slipBack` (scenes/scene-evidence.ts), so the note
 * under her name and the line recalled when she comes in (core/beats.ts) hang on the same flag.
 */
export const SLIP_BACK_FLAG = 'epic.found.slipBack';
const BACK = SLIP_BACK_FLAG.slice('epic.'.length);
const SIGNED = 'slipSigned';
/** The letter went under the door on her night: kept for the mornings after, when the night's report is another night's. */
const UNDER_DOOR = 'letterUnderDoor';
/** Set by the morning scene when the complaint is unfolded; the last scene asks for it (scenes/finale.ts). */
const OPENED = 'readComplaint';

export const slipBackRead = (state: GameState): boolean => epicFlag(state, BACK) > 0;

/** Turning the slip over takes no daylight, like reading its front. */
export const turnSlip = (state: GameState): GameState => (slipBackRead(state) ? state : markEpic(state, BACK));

/** What signing the slip and putting it back in the box takes from the day. */
export const SIGN_SLIP_HOURS = 0.25;

export const slipSigned = (state: GameState): boolean => epicFlag(state, SIGNED) > 0;

/** Offered while the slip is in the box, once a run, and while the day still has the quarter of an hour. */
export const canSignSlip = (state: GameState): boolean =>
  slipInBox(state) && !slipSigned(state) && hasDaylight(state, SIGN_SLIP_HOURS);

/** Costs its daylight, changes nothing that night, and shows the back: the same state comes back when it is not open. */
export function signSlip(state: GameState): GameState {
  if (!canSignSlip(state)) return state;
  return { ...turnSlip(markEpic(state, SIGNED)), hoursLeft: Math.max(0, state.hoursLeft - SIGN_SLIP_HOURS) };
}

/** The flags after `report`: a letter delivered on her night stays in the house until it is opened. */
export function withLetterUnderDoor(flags: GameState['flags'], report: Pick<NightReport, 'night' | 'letterDelivered'>): GameState['flags'] {
  return report.night === BOSS.mail.deliveryNight && report.letterDelivered ? { ...flags, ['epic.' + UNDER_DOOR]: 1 } : flags;
}

export const letterOpened = (state: GameState): boolean => epicFlag(state, OPENED) > 0;

export const openLetter = (state: GameState): GameState => (letterOpened(state) ? state : markEpic(state, OPENED));

/**
 * What the morning's papers hold of the letter. `delivered`: the morning after her night, to open. `shut`: a
 * later morning, the letter still not opened. `refused`: the morning after her night, what is left at the foot
 * of the door. A campaign saved before the letter was kept only has it on the first morning, as it always did.
 */
export type LetterAtDawn = 'delivered' | 'shut' | 'refused';
export function letterAtDawn(state: GameState): LetterAtDawn | null {
  const report = state.lastNight;
  if (state.phase !== 'morning' || !report) return null;
  if (report.night === BOSS.mail.deliveryNight) return report.letterDelivered ? 'delivered' : report.letterRefused ? 'refused' : null;
  return report.night > BOSS.mail.deliveryNight && epicFlag(state, UNDER_DOOR) > 0 && !letterOpened(state) ? 'shut' : null;
}
