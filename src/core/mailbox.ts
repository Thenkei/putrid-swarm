// The mailbox at the gate, and the papers waiting in it on a given day.
//
// Day 4 is the one day it holds more than one: the baker's wife's note, left there before dawn and still in
// the box if Hugo did not read it with the night's report, and the Mail Carrier's delivery slip, which turns
// up at noon and stays through day 5. A paper that arrives never takes the place of one already there: the
// box holds a list, oldest first, and each paper leaves it by its own rule. What the slip says on its back
// and what signing it costs is in core/registered-letter.ts.

import { BOSS } from './data/enemies';
import { wifeNoteWaits } from './shed';
import type { GameState } from './types';

/** `breadNote`: the bread bag folded in four, her note on its back. `slip`: the Mail Carrier's delivery slip. */
export type MailboxPaper = 'breadNote' | 'slip';

export const MAILBOX_HOURS = {
  /** The day runs from 07:00 to 19:00: the slip is in the box from noon, seven hours of daylight left. */
  slipFrom: 7,
} as const;

/** The slip comes the day before her night, at noon, and nobody takes it out: it is still in the box all of the day of her round. */
export const slipInBox = (state: Pick<GameState, 'phase' | 'day' | 'hoursLeft'>): boolean =>
  state.phase === 'day' &&
  ((state.day === BOSS.mail.deliveryNight - 1 && state.hoursLeft <= MAILBOX_HOURS.slipFrom) || state.day === BOSS.mail.deliveryNight);

/** On the day of her round the slip has dried, and its « demain » is that evening. */
export const slipDried = (state: Pick<GameState, 'phase' | 'day' | 'hoursLeft'>): boolean =>
  slipInBox(state) && state.day === BOSS.mail.deliveryNight;

/** Everything in the box right now, in the order it was put there. */
export function mailboxPapers(state: GameState): readonly MailboxPaper[] {
  const papers: MailboxPaper[] = [];
  if (wifeNoteWaits(state)) papers.push('breadNote');
  if (slipInBox(state)) papers.push('slip');
  return papers;
}
