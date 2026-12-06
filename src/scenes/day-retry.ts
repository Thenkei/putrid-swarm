// The morning of a day, kept for the tab like the evening before a night (scenes/night.ts): a night whose
// answer was in its day can be taken up again from that day's first hour.
import type { GameState } from '../core/types';

const KEY = 'putrid-swarm.daybreak';

/** Nights that offer their day again once lost: night 2's crowd is answered by what day 2 holds. */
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

/** The morning of the day whose night was just lost, if it was kept and that night offers it. */
export function daybreakOf(lost: GameState): GameState | null {
  const night = lost.lastNight?.night ?? lost.day;
  if (!DAY_RETRY_NIGHTS.includes(night)) return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    const kept = raw ? (JSON.parse(raw) as GameState) : null;
    return kept && kept.day === night && kept.seed === lost.seed ? kept : null;
  } catch {
    return null;
  }
}
