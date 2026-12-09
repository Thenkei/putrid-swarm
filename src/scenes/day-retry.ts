// The morning of a day, kept for the tab like the evening before a night (scenes/night.ts): a night whose
// answer was in its day can be taken up again from that day's first hour.
import type { GameState } from '../core/types';

const KEY = 'putrid-swarm.daybreak';

/** Nights that offer their day again however they were lost: night 2's crowd is answered by what day 2 holds. */
export const DAY_RETRY_NIGHTS: readonly number[] = [2];

/** Called as the yard is shown by day: keeps the earliest hour of the day that was seen. */
export function rememberDaybreak(state: GameState): void {
  if (state.phase !== 'day' || state.where !== 'home') return;
  try {
    const raw = sessionStorage.getItem(KEY);
    const kept = raw ? (JSON.parse(raw) as GameState) : null;
    if (kept && kept.day === state.day && kept.seed === state.seed && kept.hoursLeft > state.hoursLeft) return;
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Non-fatal: "take the day again" will simply not be offered.
  }
}

/**
 * Whether a lost night offers its day again: night 2 always, and any night on which the house fell with the shotgun
 * empty. Played again from its evening, that night would start with the same shells: the answer was in the day.
 */
export const offersDayAgain = (lost: GameState): boolean =>
  DAY_RETRY_NIGHTS.includes(lost.lastNight?.night ?? lost.day) || lost.lastNight?.dry === true;

/** The morning of the day whose night was just lost, if it was kept and that night offers it. */
export function daybreakOf(lost: GameState): GameState | null {
  const night = lost.lastNight?.night ?? lost.day;
  if (!offersDayAgain(lost)) return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    const kept = raw ? (JSON.parse(raw) as GameState) : null;
    return kept && kept.day === night && kept.seed === lost.seed ? kept : null;
  } catch {
    return null;
  }
}
