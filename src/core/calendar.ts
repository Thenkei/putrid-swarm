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
