// The quick day retry also works for tabs opened before the campaign gained its own history.
import { deserialize } from '../core/save';
import { keepBeatsSeen } from '../core/beats';
import { keepBoltsShot } from '../core/crossbow-night';
import { keepHerdLines } from '../core/crossing';
import { keepEbbHeard } from '../core/ebb-lines';
import { epicFlag, markEpic } from '../core/epics';
import { journalAfterRetry } from '../core/journal';
import type { Checkpoint } from '../engine/campaign-storage';
import type { GameState } from '../core/types';

const KEY = 'putrid-swarm.daybreak';

export function lostNight(state: GameState): boolean {
  return state.phase === 'lost' && (state.fate === null || state.fate === 'charred'
    || state.fate === 'outside' || state.fate === 'werewolves');
}

/** The history preview, the selected save and the shortcuts on the recap must all agree. */
export function replayState(point: Checkpoint, current: GameState): GameState {
  const snapshot = journalAfterRetry(point.state, current);
  if (point.moment === 'chapter' || snapshot.day !== current.day) return snapshot;
  // A replay of this day after the house fell remembers lines already heard, but
  // the moped and bolts only stay spent when restarting directly at dusk.
  const evening = point.moment === 'night';
  if (!evening && !lostNight(current)) return snapshot;
  const remembered = keepHerdLines(keepEbbHeard(keepBeatsSeen(snapshot, current), current), current);
  if (!evening) return remembered;
  const armed = keepBoltsShot(remembered, current);
  return epicFlag(current, 'spent') ? markEpic(armed, 'spent') : armed;
}

// Before Alpha 0.7 the only copy of dusk was in the tab.
export function legacyEvening(lost: GameState): GameState | null {
  try {
    const raw = sessionStorage.getItem('putrid-swarm.evening');
    const saved = raw && deserialize(raw);
    return saved && saved.seed === lost.seed && saved.day === lost.day && saved.where === 'home'
      && saved.phase === 'day' && saved.hoursLeft === 0 ? { ...saved, phase: 'night' } : null;
  } catch {
    return null;
  }
}

/** Nights that offer their day again however they were lost: the first neighbour arrives on night two. */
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
