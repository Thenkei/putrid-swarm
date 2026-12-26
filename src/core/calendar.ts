import type { GameState } from './types';
import { SHED_RESERVE, shedInYard } from './shed-time';

// The week the run is played in. Day 1 is a Sunday; the dawn after the seventh night is the Sunday
// after it. The names of the days are in the translation tables, under `weekday`.

/** In the order of the run: `WEEKDAYS[0]` is day 1. */
export const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** The weekday of a day of the run: 1 is a Sunday, 7 a Saturday, 8 a Sunday again. */
export function weekdayOf(day: number): Weekday {
  const index = (((Math.floor(day) - 1) % WEEKDAYS.length) + WEEKDAYS.length) % WEEKDAYS.length;
  return WEEKDAYS[index] as Weekday;
}

// Five six-minute posts may leave 0.24999999999999956 hours at 18:45.
// Compare exact costs with a tolerance for arithmetic, never rounded HUD minutes.
const EPS = 1e-9;
type Clock = Pick<GameState, 'hoursLeft'> & Partial<Pick<GameState, 'day' | 'phase' | 'where' | 'shed'>>;
export const availableDaylight = (state: Clock) => Math.max(0, state.hoursLeft - (shedInYard(state) ? SHED_RESERVE : 0));
export const hasDaylight = (state: Clock, hours: number) =>
  availableDaylight(state) + EPS >= hours;

export function daylightAfter(state: Clock, cost: number) {
  const left = state.hoursLeft - cost;
  return left > EPS ? left : 0;
}
