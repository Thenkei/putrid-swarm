// What Hugo says when the last few of a wave turn back to the hedge (the ebb, core/night.ts): the first three
// times in a run he works the rule out, one line each; after that, one remark a night at most, from a pool.

import type { GameState } from './types';

/** How many of the first three lines this run has heard (0 to 3). Absent in older saves: none yet. */
export const EBB_FLAG = 'ebb.heard';

export const FIRST_EBB_LINES = ['vo_ebb_1', 'vo_ebb_2', 'vo_ebb_3'] as const;

export type EbbLine = (typeof FIRST_EBB_LINES)[number] | 'ebbAgain';

/** The line for an ebb with a breath after it: the next of the first three, else the pool unless tonight already had it. */
export function ebbLine(flags: GameState['flags'], saidTonight: boolean): EbbLine | null {
  const heard = flags[EBB_FLAG] ?? 0;
  if (heard < FIRST_EBB_LINES.length) return FIRST_EBB_LINES[heard] ?? null;
  return saidTonight ? null : 'ebbAgain';
}

export const isEbbLine = (id: string): id is EbbLine => id === 'ebbAgain' || (FIRST_EBB_LINES as readonly string[]).includes(id);

/** The flags once `line` has been said: one of the first three moves the run on to the next. */
export function afterEbbLine(flags: GameState['flags'], line: EbbLine): GameState['flags'] {
  const heard = flags[EBB_FLAG] ?? 0;
  if (line === 'ebbAgain' || FIRST_EBB_LINES[heard] !== line) return flags;
  return { ...flags, [EBB_FLAG]: heard + 1 };
}

/** A night lost and played again from its evening keeps the lines already said: they are not heard twice. */
export function keepEbbHeard<T extends Pick<GameState, 'flags'>>(evening: T, lost: Pick<GameState, 'flags'>): T {
  const heard = lost.flags[EBB_FLAG] ?? 0;
  return heard > (evening.flags[EBB_FLAG] ?? 0) ? { ...evening, flags: { ...evening.flags, [EBB_FLAG]: heard } } : evening;
}
