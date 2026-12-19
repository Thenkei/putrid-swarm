import { LOCATIONS } from './data/locations';
import { acquaintance } from './encounters';
import { roundTripHours, type NeighborMeeting } from './game';
import { camperBatteryDue, mechanicAtBench } from './mechanic-hours';
import { hasStoveIdea } from './stove';
import type { GameState, LocationId } from './types';
import { gain } from './yard';

export type RoadStop = 'mail' | 'camper' | 'shutter';

export function roadStop(state: GameState, planned: LocationId): RoadStop | null {
  if (state.phase !== 'day' || state.where !== 'home') return null;
  if (state.day === 2 && !state.flags['fm:passed:mail'] && !state.flags['road:mail'] && !hasStoveIdea(state)
    && state.hoursLeft >= roundTripHours(LOCATIONS.grocery)) return 'mail';
  if (state.day !== 4 || state.flags['fm:passed:camper'] || state.flags['road:battery'] || state.hoursLeft < roundTripHours(LOCATIONS.garage)) return null;
  if (!state.flags['road:camper']) return 'camper';
  // The promise is still good later that day, even if the driver stayed on course.
  return planned === 'garage' && camperBatteryDue(state) ? 'shutter' : null;
}

/** Passing someone leaves a memory, never the invitation or the garage password. */
export function passBy(state: GameState, speaker: 'mail' | 'camper'): GameState {
  return { ...state, flags: { ...state.flags, ['fm:passed:' + speaker]: state.day } };
}

export function hearTip(state: GameState, speaker: 'mail' | 'camper'): GameState {
  const flag = 'road:' + speaker;
  if (state.flags[flag]) return state;
  const flags = { ...state.flags, [flag]: 1 };
  if (speaker === 'mail') return { ...state, flags };
  // He cannot race us to the very next shop and introduce himself a second time.
  const camper = acquaintance(state, 'camper');
  return {
    ...state, flags: { ...flags, ['rival:camper:' + state.day]: 1 },
    people: { ...state.people, camper: { ...camper, met: camper.met + 1 } },
  };
}

export function atShutter(state: GameState): boolean {
  return state.phase === 'day' && state.day === 4 && state.where === 'garage' && !!state.outing?.shutter
    && (camperBatteryDue(state) || !!state.flags['road:battery']);
}

/** Replay the greeting that was rolled on arrival without handing over another gift. */
export function shutterMeeting(state: GameState): NeighborMeeting | null {
  const greeting = state.outing?.shutter;
  return greeting?.visit && atShutter(state)
    ? { neighbor: 'mechanic', first: greeting.visit === 1, hoursLost: 0, ...greeting } : null;
}

/** Entering on foot before sounding the horn leaves the promise good for another visit. */
export function walkRound(arrival: GameState): GameState {
  if (!arrival.outing || !atShutter(arrival)) return arrival;
  const { shutter, ...outing } = arrival.outing;
  return { ...arrival, outing };
}

/** Resolve against the actual arrival time, never the time the car left the yard. */
export function honkTwice(arrival: GameState): GameState {
  const { outing, flags } = arrival;
  if (!outing || !atShutter(arrival) || flags['road:battery']) return arrival;
  if (!mechanicAtBench(arrival)) return { ...arrival, phase: 'lost', fate: 'horn', outing: null };
  return {
    ...arrival, flags: { ...flags, 'road:battery': 1 },
    outing: { ...outing, trunk: gain(outing.trunk, { battery: 1 }), quiet: false },
  };
}
