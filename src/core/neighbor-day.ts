import { BOSS_NIGHT } from './data/locations';
import type { NeighborId } from './types';

/** The note under a neighbour's first line of the day: the usual one, or the one kept for the day of his night. */
export type NeighborNote = 'usual' | 'lastDay';

export interface NeighborDay {
  /** The day of his night: the last on which he is met alive, and the one on which he looks unwell. */
  readonly lastDay: boolean;
  readonly note: NeighborNote;
}

/** Every neighbour has a `lastDayNote` line in both languages: pale, an excuse, a limb kept covered. */
export function neighborDay(id: NeighborId, day: number): NeighborDay {
  const lastDay = day === BOSS_NIGHT[id];
  return { lastDay, note: lastDay ? 'lastDay' : 'usual' };
}

/** The mail carrier's own note on each day before her last: your stop on the card, the neighbour's parcel, the registered letter. */
export type MailDayNote = 'day2' | 'day3' | 'day4';
const MAIL_DAY_NOTES: Readonly<Record<number, MailDayNote>> = { 2: 'day2', 3: 'day3', 4: 'day4' };

/** Null on a day she has no line of her own for: the usual note, or her last day's, stands. */
export const mailDayNote = (day: number): MailDayNote | null => MAIL_DAY_NOTES[day] ?? null;

/** What the Mower's empty shed says: the strip he mowed the morning after his night, the receipts on his bench from then on. */
export const mowerGoneNote = (day: number): 'goneNextDay' | 'gone' => (day === BOSS_NIGHT.mower + 1 ? 'goneNextDay' : 'gone');

/**
 * Which of the Chief's two lines opens a visit. He states his rule on the first visit of a day, except on
 * his last day: the note under his line already opens on the two places, and the card says it once.
 */
export function chiefGreeting(firstVisit: boolean, lastDay: boolean): 'first' | 'later' {
  return firstVisit && !lastDay ? 'first' : 'later';
}

/** The Mower has this many remarks for someone who comes back the same day. */
export const MOWER_RETURN_LINES = 2;

/** Which remark a return visit gets. `visit` counts the day's meetings from 1, so the first return is visit 2. */
export function mowerReturnLine(day: number, visit: number): number {
  // Shifted by the day, so that one return a day still hears both remarks over his two days.
  return (Math.max(1, day) - 1 + Math.max(2, visit) - 2) % MOWER_RETURN_LINES;
}
