import { DAY_HOURS, DAY_START_HOUR } from './data/locations';
import { canLeave } from './escape';
import { GARDEN_NIGHT } from './epics';
import { canTrySignal, coldAshtraySeen, lampSet } from './lamp';
import { slipInBox } from './mailbox';
import { failingCamera, failingCameraKnown } from './orchard';
import { canPrepareRattle, wireForNight } from './rattle';
import { slipBackRead } from './registered-letter';
import { wifeNoteWaits } from './shed';
import { scheduleSiren } from './siren';
import { kitchenWork } from './stove';
import { canWindTape } from './tape';
import type { GameState } from './types';
import { decision, today, type Incident } from './week';

export function dayPeriod(hoursLeft: number) {
  const hour = DAY_START_HOUR + DAY_HOURS - hoursLeft + 1e-9;
  if (hour < 10) return 'early';
  if (hour < 12) return 'morning';
  if (hour < 14) return 'noon';
  if (hour < 17) return 'afternoon';
  return hoursLeft > 1e-9 ? 'evening' : 'night';
}

export type YardMoment = 'carrier' | 'camera' | 'tins' | 'wifeNote' | 'slip' | 'lamp' | 'sirenBox' | 'tape' | 'stove' | 'convoy' | Incident;

export function pendingIncident(state: GameState) {
  const id = today(state);
  return id && !decision(state, id) ? id : null;
}

/** The single thing asking for attention, independent of what is already usable.
 * Derive it from campaign state so a long outing, reload or undo needs no queue. */
export function yardMoment(state: GameState): YardMoment | null {
  if (state.phase !== 'day' || state.where !== 'home') return null;
  const pending = pendingIncident(state);
  const period = dayPeriod(state.hoursLeft);
  const morning = period === 'early' || period === 'morning';
  if (state.day !== 2) {
    // Nothing waits for a new period to become playable. Only the single
    // label on the painting changes. The convoy takes precedence even at 10:00.
    if (canLeave(state)) return 'convoy';
    if (pending === 'visitor') return pending;
    if (morning && wifeNoteWaits(state)) return 'wifeNote';
    if (period === 'early') return null;
    if (pending === 'tracks' || pending === 'rail') return pending;
    if (state.day === GARDEN_NIGHT && !lampSet(state) && (!coldAshtraySeen(state) || canTrySignal(state))) return 'lamp';
    if (period === 'morning') return null;
    if (pending && (pending !== 'flood' || period !== 'noon')) return pending;
    if (slipInBox(state) && !slipBackRead(state)) return 'slip';
    if (period === 'noon') return null;
    if (canWindTape(state)) return 'tape';
    if (scheduleSiren(state)) return 'sirenBox';
    if (kitchenWork(state)?.canAdvance) return 'stove';
    return null;
  }
  if (morning && !state.flags['monday.returned']) return state.flags['monday.carrier'] ? null : 'carrier';

  if (morning || (state.hoursLeft > 3 + 1e-9 && pending)) return pending;
  if (failingCamera(state) && !wireForNight(state)) {
    if (!failingCameraKnown(state)) return 'camera';
    if (canPrepareRattle(state)) return 'tins';
  }
  return pending;
}
