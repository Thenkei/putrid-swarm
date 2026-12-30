import { decision, scheduled } from './week';
import { BOSS_NIGHT, DAY_HOURS, DAY_START_HOUR } from './data/locations';
import type { GameState } from './types';

/** The camper's invitation is good for one battery, on the day he gives it. */
export function camperBatteryDue({ day, flags }: Pick<GameState, 'day' | 'flags'>): boolean {
  return day === 4 && !!flags['road:camper'] && !flags['fm:passed:camper'] && !flags['road:battery'];
}

/** The hour Gérard takes the tow truck out, every day he is still met at his garage. */
export const TOW_TRUCK_HOUR = 14;

/** At his bench until the tow truck's hour, on the road from then until dark, gone for good after his night. */
export type MechanicWhereabouts = 'bench' | 'road' | 'gone';

export function mechanicWhereabouts(day: number, hoursLeft: number, flags?: GameState['flags']): MechanicWhereabouts {
  // Broken down on the bend that Monday, he only gets to his garage if Hugo gives him a hand.
  if (day === 2 && flags && scheduled({flags},'tow') && decision({flags},'tow') !== 'help') return 'road';
  if (day > BOSS_NIGHT.mechanic) return 'gone';
  // Daylight is spent in halves and quarters: the tolerance keeps a clock reading exactly 14 h on the road side.
  return hoursLeft <= DAY_HOURS + DAY_START_HOUR - TOW_TRUCK_HOUR + 1e-9 ? 'road' : 'bench';
}

type Clock = Pick<GameState, 'day' | 'hoursLeft'> & Partial<Pick<GameState,'flags'>>;

/** Somebody is watching the garage from the bench: what is taken is counted, and the moped is not touched. */
export const mechanicAtBench = (state: Clock): boolean => mechanicWhereabouts(state.day, state.hoursLeft, state.flags) === 'bench';

/** Alive, and out with the tow truck: the workshop is open and nobody is counting. */
export const mechanicOnRoad = (state: Clock): boolean => mechanicWhereabouts(state.day, state.hoursLeft, state.flags) === 'road';
