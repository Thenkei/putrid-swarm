import { weekdayOf } from '../core/calendar';
import { clockLabel } from '../core/game';
import { SHED_TIME } from '../core/shed-time';
import type { GameState } from '../core/types';
import { fmt, S } from '../engine/i18n';

/** Entry and death share the same timestamp. A fatal bite keeps the entry state for a retry. */
export function shedWhen(state: Pick<GameState, 'day' | 'hoursLeft'>): string {
  const s = S();
  const day = SHED_TIME.night + 1;
  const date = { n: day, weekday: s.weekday[weekdayOf(day)] };
  return state.day === day ? fmt(s.day.day, date) + ' · ' + clockLabel(state.hoursLeft) : fmt(s.shed.when, date);
}
