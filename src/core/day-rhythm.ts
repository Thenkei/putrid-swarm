import { DAY_HOURS, DAY_START_HOUR } from './data/locations';
import { spareHours } from './encounters';
import { canLeave } from './escape';
import { GARDEN_NIGHT } from './epics';
import { canTrySignal, coldAshtraySeen, lampSet } from './lamp';
import { slipInBox } from './mailbox';
import { failingCamera, failingCameraKnown } from './orchard';
import { canPrepareRattle, wireForNight } from './rattle';
import { slipBackRead } from './registered-letter';
import { shedInYard, wifeNoteWaits } from './shed';
import { scheduleSiren } from './siren';
import { camperWarning, kitchenWork } from './stove';
import { canWindTape } from './tape';
import type { GameState } from './types';
import { decision, today, type Incident } from './week';

/** Counts the drive back before comparing the two possible departure times. */
export function missesConvoy(state: GameState, remaining: number): boolean {
  if (state.day !== 7 || state.phase !== 'day') return false;
  const home = { ...state, where: 'home' as const };
  return canLeave({ ...home, hoursLeft: spareHours(state) }) && !canLeave({ ...home, hoursLeft: remaining });
}

export function dayPeriod(hoursLeft: number) {
  const hour = DAY_START_HOUR + DAY_HOURS - hoursLeft + 1e-9;
  if (hour < 10) return 'early';
  if (hour < 12) return 'morning';
  if (hour < 14) return 'noon';
  if (hour < 17) return 'afternoon';
  return hoursLeft > 1e-9 ? 'evening' : 'night';
}

/** The light in the street while a place is searched: pale before ten, low and copper from five, and the full day between. */
export type StreetLight = 'early' | 'day' | 'late';

export function streetLight(hoursLeft: number): StreetLight {
  const period = dayPeriod(hoursLeft);
  if (period === 'early') return 'early';
  return period === 'evening' || period === 'night' ? 'late' : 'day';
}

export type YardMoment = 'carrier' | 'camera' | 'tins' | 'wifeNote' | 'slip' | 'lamp' | 'sirenBox' | 'tape' | 'stove' | 'convoy' | 'shed' | 'camper' | Incident;

export function camperAtGate(state: GameState) {
  return camperWarning(state) && (state.flags['yard.camper'] === state.day || state.flags['yard.lastReturn'] === state.day);
}

/** Leave his visit until Hugo has had a chance to act. Undo can give back the
 * cost of a fence, but the sound of the hammer has already carried to the gate. */
export function callCamper(state: GameState) {
  return !camperWarning(state) || camperAtGate(state) ? state
    : { ...state, flags: { ...state.flags, 'yard.camper': state.day } };
}

export function pendingIncident(state: GameState) {
  const id = today(state);
  return id && !decision(state, id) ? id : null;
}

/** Whoever has come to the gate on foot and has not been heard yet. */
export function callerAtGate(state: GameState): 'mail' | 'camper' | null {
  return camperAtGate(state) ? 'camper' : yardMoment(state) === 'carrier' ? 'mail' : null;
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
    if (shedInYard(state)) return 'shed';
    if (camperAtGate(state)) return 'camper';
    // The crate can be inspected early. The knock comes in the late afternoon.
    if (pending === 'visitor') return state.hoursLeft <= 3 + 1e-9 ? pending : null;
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
