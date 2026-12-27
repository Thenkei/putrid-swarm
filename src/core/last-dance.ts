import { hallOpen } from './band';
import { BOSS_NIGHT, LOCATIONS } from './data/locations';
import { neighborsStopped, searchStop } from './game';
import type { GameState } from './types';

/** Separate from the registered letter. The committee kept the 2009 complaint.
 * The pink ticket is for this Saturday, pinned up while both were still alive. */
export const DANCE = {
  read: 'dance:read', carried: 'dance:carried', answered: 'dance:asked', posted: 'dance:posted',
} as const;
export type DanceStage = 'hidden' | keyof typeof DANCE;

export function danceStage({ flags }: Pick<GameState, 'flags'>): DanceStage {
  if (flags[DANCE.posted]) return 'posted';
  if (flags[DANCE.answered]) return 'answered';
  if (flags[DANCE.carried]) return 'carried';
  return flags[DANCE.read] ? 'read' : 'hidden';
}

function mark(s: GameState, step: keyof typeof DANCE): GameState {
  return { ...s, flags: { ...s.flags, [DANCE[step]]: s.day } };
}

/** The old complaint can still be read when the dance has become impossible. */
export const readDance = (s: GameState) =>
  danceStage(s) === 'hidden' && !s.paidSearch && hallOpen(s) ? mark(s, 'read') : s;

export const takeDance = (s: GameState) =>
  danceStage(s) === 'read' && s.day <= BOSS_NIGHT.mail && !s.paidSearch && hallOpen(s) ? mark(s, 'carried') : s;

function visiting(s: GameState, place: 'post' | 'shed') {
  return s.phase === 'day' && s.day >= LOCATIONS.townhall.unlockDay
    && s.where === place && s.outing?.to === place && !s.encounter && !s.paidSearch && !searchStop(s, LOCATIONS[place]);
}

export const canAskDance = (s: GameState) => s.day <= BOSS_NIGHT.mail && danceStage(s) === 'carried' && visiting(s, 'post');
export const askDance = (s: GameState) => canAskDance(s) ? mark(s, 'answered') : s;

// Posting costs no time beyond the drive. The box is still there even if the Mower fell on Monday.
export const canPostDance = (s: GameState) => s.day <= BOSS_NIGHT.mail && danceStage(s) === 'answered' && visiting(s, 'shed');
export const postDance = (s: GameState) => canPostDance(s) ? mark(s, 'posted') : s;

// Whether Hugo saw the trace is separate from the delivery. He can still meet them on the bus if he missed it.
export const DANCE_TRACE = 'dance:trace';
export const danceTraceDue = (s: GameState) => s.day > BOSS_NIGHT.mail && danceStage(s) === 'posted'
  && !s.flags[DANCE_TRACE] && !neighborsStopped(s).includes('mower');
export const canSeeDanceTrace = (s: GameState) => danceTraceDue(s) && visiting(s, 'shed');
export const seeDanceTrace = (s: GameState): GameState => canSeeDanceTrace(s)
  ? { ...s, flags: { ...s.flags, [DANCE_TRACE]: s.day } } : s;
