import { DAY_HOURS, LOCATIONS, SEARCH_HOURS } from './data/locations';
import { NIGHTS, planForNight } from './data/waves';
import { daylightMinutes, isUnlocked, roundTripHours, travelTo, visitBudget, type TravelOutcome } from './game';
import { mechanicWhereabouts } from './mechanic-hours';
import type { GameState, LocationId, SectorId } from './types';

export const HERD_WAIT_HOURS = 0.5;
export type CrossingRoute = 'wait' | 'garage';
/** The herd has been passed, by waiting or round by the farm track: it is not met again this run. */
const CROSSED = 'road:crossing';
/** Hugo sat the half hour out and watched all of it go by. Absent in older saves: passed, not watched. */
const WATCHED = 'herd:watched';
/** His line on the road has been said, and his line at the desk on the night they jump the fence. */
const ROAD_LINE_SAID = 'herd:roadLine';
const RECOGNISED = 'herd:recognised';
/** The first day the herd can be met; its tracks are in the lane at that day's dawn. */
export const HERD_FIRST_DAY = 2;
/** The infected walk with the dark, the beasts too: the herd is only on the road at the two ends of the day. */
export const HERD_DAWN_HOURS = 2;
export const HERD_DUSK_HOURS = 3;

/** Which end of the day a departure falls in, if any. The evening is wider: the wait must still leave a search. */
export function herdHour(hoursLeft: number): 'dawn' | 'dusk' | null {
  if (hoursLeft + 1e-9 >= DAY_HOURS - HERD_DAWN_HOURS) return 'dawn';
  return hoursLeft <= HERD_DUSK_HOURS + 1e-9 ? 'dusk' : null;
}

export function shouldPlayCrossing(state: GameState, planned: LocationId): boolean {
  const destination = LOCATIONS[planned];
  return state.phase === 'day' && state.where === 'home' && state.day >= HERD_FIRST_DAY
    && planned !== 'garage' && planned !== 'shed' && !state.flags[CROSSED]
    && herdHour(state.hoursLeft) !== null
    && isUnlocked(destination, state.day)
    && state.hoursLeft + 1e-9 >= roundTripHours(destination) + HERD_WAIT_HOURS;
}

function crossingDeparture(state: GameState, planned: LocationId, route: CrossingRoute): { state: GameState; id: LocationId } | null {
  if (!shouldPlayCrossing(state, planned)) return null;
  return {
    id: route === 'wait' ? planned : 'garage',
    state: {
      ...state,
      hoursLeft: state.hoursLeft - (route === 'wait' ? HERD_WAIT_HOURS : 0),
      // Waiting is watching: only the half hour paid for teaches him their tracks.
      flags: { ...state.flags, [CROSSED]: 1, ...(route === 'wait' ? { [WATCHED]: 1 } : {}) },
    },
  };
}

/** The farm track comes out at the garage: whether Gérard is out with the tow truck at the hour the break pulls up there. */
export const farmTrackFindsWorkshopOpen = (state: GameState): boolean =>
  mechanicWhereabouts(state.day, state.hoursLeft - LOCATIONS.garage.travelHours, state.flags) === 'road';

export function crossingBudget(state: GameState, planned: LocationId, route: CrossingRoute, yardMinutes?: number) {
  const trip = crossingDeparture(state, planned, route);
  if (!trip) return null;
  const { limit, pickup, hoursAfterReturn } = visitBudget(trip.state, LOCATIONS[trip.id], 0);
  const spare = daylightMinutes(hoursAfterReturn) - (yardMinutes ?? 0);
  const paid = Math.min(limit, Math.max(0, Math.floor(spare / (SEARCH_HOURS * 60))));
  return { searches: paid + Number(pickup === 'springs'), late: spare < 0, earliest: hoursAfterReturn };
}

export function crossingSearches(state: GameState, planned: LocationId, route: CrossingRoute): number | null {
  return crossingBudget(state, planned, route)?.searches ?? null;
}

/** Charge the route only when the player commits. The chosen trip uses normal scavenging arrival rules. */
export function chooseCrossing(state: GameState, planned: LocationId, route: CrossingRoute, yardMinutes?: number): (TravelOutcome & { id: LocationId }) | null {
  const trip = crossingDeparture(state, planned, route);
  if (!trip) return null;
  const result = travelTo(trip.state, trip.id, yardMinutes);
  if (!result.ok) return null;
  const { state: arrived, meeting } = result.value;
  const outing = arrived.outing && { ...arrived.outing, quiet: false };
  return { state: { ...arrived, outing }, meeting, id: trip.id };
}

// ───────────────────────────── What the herd leaves ─────────────────────────────

const deerSectors = (night: number): readonly SectorId[] => {
  const groups = planForNight(night).waves.flatMap(wave => wave.groups.filter(group => group.type === 'deer').sort((a, b) => a.delay - b.delay));
  return [...new Set(groups.map(group => group.sector))];
};

/** The first night the jumpers come over the fence: the one after which their hooves have left the lane. */
export const HERD_FIRST_NIGHT = NIGHTS.findIndex((_, index) => deerSectors(index + 1).length > 0) + 1;

/** A sheet « Sur le chemin » beside the dawn report: hooves that pass the gate by, then hooves that have turned in. */
export type HoofSheet = 'tracks' | 'turned';

/** What the herd left in the mud by the dawn that follows `night`, for every player, met on the road or not. */
export const hoofSheets = (night: number): readonly HoofSheet[] =>
  night === HERD_FIRST_DAY - 1 ? ['tracks'] : night === HERD_FIRST_NIGHT ? ['turned'] : [];

export const herdWatched = (state: GameState): boolean => (state.flags[WATCHED] ?? 0) > 0;

/**
 * The hooves Hugo can tell among the evening's fresh tracks, once he has watched the herd go by: the doors
 * tonight's jumpers come to, in the order they come. Empty when none do; null when he never learnt to read them.
 */
export const hoovesTonight = (state: GameState): readonly SectorId[] | null =>
  herdWatched(state) ? deerSectors(state.day) : null;

/** « Jusque-là, rien d’anormal. » Once a run, and only while no jumper has come yet: after that night it would be false. */
export const roadLineDue = (state: GameState): boolean => state.day <= HERD_FIRST_NIGHT && !state.flags[ROAD_LINE_SAID];
export const withRoadLineSaid = (state: GameState): GameState => ({ ...state, flags: { ...state.flags, [ROAD_LINE_SAID]: 1 } });

/** The wave of `night` the jumpers first come in, counted from 1; 0 when none do. */
const firstDeerWave = (night: number): number => planForNight(night).waves.findIndex(wave => wave.groups.some(group => group.type === 'deer')) + 1;

/**
 * Hugo knows the oak leaf: in the breath after wave `wave` of the first night the jumpers come, if the herd had
 * been passed on the road before that night. Once a run.
 */
export const recognisesHerd = (state: GameState, wave: number): boolean =>
  state.day === HERD_FIRST_NIGHT && wave === firstDeerWave(state.day) && (state.flags[CROSSED] ?? 0) > 0 && !state.flags[RECOGNISED];
export const withHerdRecognised = (state: GameState): GameState => ({ ...state, flags: { ...state.flags, [RECOGNISED]: 1 } });

/** A night lost and played again, from its evening or from its morning, keeps both lines said: neither is heard twice (as core/ebb-lines.ts). */
export function keepHerdLines<T extends Pick<GameState, 'flags'>>(earlier: T, lost: Pick<GameState, 'flags'>): T {
  const said = [ROAD_LINE_SAID, RECOGNISED].filter(flag => lost.flags[flag] && !earlier.flags[flag]);
  return said.length ? { ...earlier, flags: { ...earlier.flags, ...Object.fromEntries(said.map(flag => [flag, 1])) } } : earlier;
}
