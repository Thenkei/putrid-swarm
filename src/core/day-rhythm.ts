import { failingCamera, failingCameraKnown } from './orchard';
import { canPrepareRattle, wireForNight } from './rattle';
import type { GameState } from './types';
import { decision, today } from './week';

export type YardMoment = 'carrier' | 'parcel' | 'tow' | 'camera' | 'tins';

/** The single thing asking for attention, independent of what is already usable.
 * Derive it from campaign state so a long outing, reload or undo needs no queue. */
export function yardMoment(state: GameState): YardMoment | null {
  if (state.phase !== 'day' || state.where !== 'home' || state.day !== 2) return null;
  const morning = state.hoursLeft > 7 + 1e-9;
  if (morning && !state.flags['monday.returned']) return state.flags['monday.carrier'] ? null : 'carrier';

  const incident = today(state);
  const pending = (incident === 'parcel' || incident === 'tow') && !decision(state, incident) ? incident : null;
  if (morning || (state.hoursLeft > 3 + 1e-9 && pending)) return pending;
  if (failingCamera(state) && !wireForNight(state)) {
    if (!failingCameraKnown(state)) return 'camera';
    if (canPrepareRattle(state)) return 'tins';
  }
  return pending;
}
