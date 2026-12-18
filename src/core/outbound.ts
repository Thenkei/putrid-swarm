import { shouldPlayCrossing } from './crossing';
import { LOCATIONS } from './data/locations';
import { driveThroughYard } from './driveway';
import { daylightMinutes, isUnlocked, roundTripHours, visitBudget } from './game';
import { roadStop } from './roadside';
import { LOCATION_IDS, type GameState, type LocationId } from './types';

/** The wagon has left the yard but no visit has been rolled or paid for yet.
 * Keep the original map choices separate from a turn suggested on the road. */
export interface Outbound {
  readonly selected: LocationId;
  readonly searches: Readonly<Partial<Record<LocationId, number>>>;
  readonly destination: LocationId;
  readonly stop: 'mail' | 'camper' | 'herd';
  readonly reply?: 'window' | 'stop';
  /** Enough to reconstruct the parked illustration even after a longer radio segment. */
  readonly parked?: { readonly metres: number; readonly seconds: number };
}

export function departureTarget(state: GameState, selected: LocationId, searches?: number) {
  return searches === undefined ? undefined
    : daylightMinutes(visitBudget(state, LOCATIONS[selected], searches).hoursAfterReturn);
}

export function outboundStop(state: GameState, selected: LocationId, searches: ReadonlyMap<LocationId, number>) {
  const speaker = roadStop(state, selected);
  const stop = speaker === 'mail' || speaker === 'camper' ? speaker
    : shouldPlayCrossing(state, selected) ? 'herd' : null;
  if (!stop) return null;
  const outbound: Outbound = { selected, destination: selected, searches: Object.fromEntries(searches), stop };
  return { ...state, yard: driveThroughYard(state.yard), outbound };
}

/** Turning round preserves the tip, radio and driveway damage. */
export function turnBack({ outbound, ...state }: GameState) {
  const searches = new Map<LocationId, number>();
  for (const id of LOCATION_IDS) {
    const count = outbound?.searches[id];
    if (count !== undefined) searches.set(id, count);
  }
  return { state, draft: { selected: outbound?.selected ?? null, searches } };
}

function location(value: unknown): value is LocationId {
  return typeof value === 'string' && LOCATION_IDS.includes(value as LocationId);
}

/** Optional in older saves. Invalid stops fall back to the intact campaign,
 * never to a locked destination or a second conversation with the camper. */
export function restoreOutbound(state: GameState, raw: unknown): Outbound | undefined {
  if (state.phase !== 'day' || state.where !== 'home' || !raw || typeof raw !== 'object') return;
  const { selected, destination, stop, reply, searches: counts, parked } = raw as Record<string, unknown>;
  if (!location(selected) || !location(destination) || !isUnlocked(LOCATIONS[selected], state.day)
    || state.hoursLeft + 1e-9 < roundTripHours(LOCATIONS[selected])) return;
  if (stop === 'herd') {
    if (reply !== undefined || !shouldPlayCrossing(state, destination)) return;
    if (selected !== destination && !(state.day === 2 && destination === 'grocery' && state.flags['road:mail'])) return;
  } else {
    if ((stop !== 'mail' && stop !== 'camper') || selected !== destination) return;
    if (reply === undefined) {
      if (roadStop(state, selected) !== stop) return;
    } else if ((reply !== 'window' && reply !== 'stop') || !state.flags['road:' + stop]
      || state.flags['fm:passed:' + stop] || state.day !== (stop === 'mail' ? 2 : 4)
      || state.hoursLeft < roundTripHours(LOCATIONS[stop === 'mail' ? 'grocery' : 'garage'])) return;
  }
  const searches: Partial<Record<LocationId, number>> = {};
  if (counts && typeof counts === 'object' && !Array.isArray(counts)) {
    for (const id of LOCATION_IDS) {
      const n = (counts as Record<string, unknown>)[id];
      if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= LOCATIONS[id].spots.length) searches[id] = n;
    }
  }
  const outbound: Outbound = { selected, destination, stop, searches, ...(reply && { reply }) };
  if (stop !== 'herd' && parked && typeof parked === 'object') {
    const { metres, seconds } = parked as Record<string, unknown>;
    if (typeof metres === 'number' && metres >= 0 && metres < 1e6 &&
      typeof seconds === 'number' && seconds >= 0 && seconds <= 60) return { ...outbound, parked: { metres, seconds } };
  }
  return outbound;
}
