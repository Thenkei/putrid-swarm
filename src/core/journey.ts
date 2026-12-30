import { epicFlag } from './epics';
import { convoyLeg, type ConvoyRoad } from './escape';
import { hasLeftArm } from './orchard';
import type { GameState } from './types';

export const STATIONS = ['rock', 'dance', 'town', 'news', 'pirate', 'off'] as const;
export type Station = (typeof STATIONS)[number];
export type Approach = 'mail' | 'camper' | 'ambush' | 'herd';
export type Thought =
  | 'bottle'
  | 'arm'
  | 'sleep'
  | 'toll'
  | 'shared'
  | 'empty'
  | 'mail'
  | 'camper'
  | 'dance'
  | 'drummer'
  | 'moped';
export type Chapter = 'discover' | 'beat' | 'fading' | 'alert' | 'dead' | 'hum' | 'quiet';

const week: readonly Chapter[] = ['discover', 'beat', 'fading', 'alert', 'dead', 'hum', 'quiet'];

export function tuned(state: GameState): Station {
  return STATIONS[state.flags['fm:preset'] ?? 0] ?? 'rock';
}

export function leavingValley(s: GameState) {
  const log = s.escape;
  return s.phase === 'escape' && log?.[0] === 'goodbye' && ['alone', 'can', 'cutters'].includes(log[log.length - 1]!);
}

// Geography and the cost of the trip belong to the map. A journey can change only
// the radio's memory. Never draw from the gameplay RNG to choose a line.
function reflection(s: GameState): Thought | undefined {
  const trip = s.outing;
  if (!trip) return;
  const fresh = (id: Thought) => !s.flags['fm:thought:' + id];
  if (trip.to === 'grocery' && epicFlag(s, 'spare') === s.day && fresh('bottle')) return 'bottle';
  if (!hasLeftArm(s) && fresh('arm')) return 'arm';
  if (s.flags['fm:passed:mail'] === s.day && fresh('mail')) return 'mail';
  if (s.flags['fm:passed:camper'] === s.day && fresh('camper')) return 'camper';
  if (trip.marks.some((m) => m.outcome === 'paid') && fresh('toll')) return 'toll';
  if (trip.marks.some((m) => m.outcome === 'shared') && fresh('shared')) return 'shared';
  if (epicFlag(s, 'loaded') && fresh('moped')) return 'moped';
  if ((s.lastNight?.breaches || s.lastNight?.devicesBroken || s.lastNight?.houseDamage) && fresh('sleep'))
    return 'sleep';
  if ((s.flags['fm:dance'] ?? 0) >= 2 && (s.flags['fm:firstDance'] ?? s.day) < s.day && fresh('dance')) return 'dance';
  if (epicFlag(s, 'neighbor') && fresh('drummer')) return 'drummer';
  if (!trip.shells && !Object.values(trip.trunk).some(Boolean) && fresh('empty')) return 'empty';
}

/** How long the stretches of the last day are driven for: the more minutes one takes, the longer it is on screen. The first has the radio to play (`leavingValley`), except in the old saves. */
export const CONVOY_SECONDS: Readonly<Record<ConvoyRoad, number>> = {
  siding: 3.6, round: 3.8, valley: 4, river: 4.2, ruts: 4.4, orchards: 4.6, pines: 5, main: 5.4,
};

export function journey(s: GameState, outbound: boolean, approach?: Approach) {
  const first = outbound && s.flags['fm:day'] !== s.day;
  const chapter = first ? week[s.day - 1] : undefined;
  const thought = outbound || approach ? undefined : reflection(s);
  // A return is usually just engine noise. The dial remembers the player's
  // explicit OFF across days, even on the first airing of a new chapter.
  const preset = tuned(s);
  if (leavingValley(s)) {
    const station: Station = preset === 'off' ? 'off' : 'rock';
    return { chapter, thought, station, seconds: 6.5, approach };
  }
  const station: Station =
    !outbound || chapter === 'quiet' || chapter === 'hum'
      ? 'off'
      : first || s.flags['fm:preset'] !== undefined
        ? preset
        : 'off';
  const story = chapter && chapter !== 'quiet' && (station !== 'off' || chapter === 'hum' || chapter === 'fading');
  const leg = convoyLeg(s);
  const seconds = leg ? CONVOY_SECONDS[leg.road] : approach ? (story ? 9 : 5.2) : story ? 8.4 : thought ? 7 : 3.6;
  return { chapter, thought, station, seconds, approach };
}
export type Journey = ReturnType<typeof journey>;

/** A stopped view of the road, including any extra distance travelled while listening. */
export interface ParkedView {
  readonly metres: number;
  readonly seconds: number;
}

export function readParkedView(raw: unknown): ParkedView | undefined {
  if (!raw || typeof raw !== 'object') return;
  const { metres, seconds } = raw as Record<string, unknown>;
  if (typeof metres === 'number' && metres >= 0 && metres < 1e6 &&
      typeof seconds === 'number' && seconds >= 0 && seconds <= 60) return { metres, seconds };
}

export const BRAKING_SECONDS = 2.8;

/** Close the distance in the final seconds, even after an extended listen.
 * Distance and speed are the integral and derivative of the same braking curve. */
export function roadMotion(secondsLeft: number, stopping: boolean) {
  const cruise = 9.6;
  const t = Math.max(0, secondsLeft);
  if (!stopping) return { speed: cruise, remaining: t * cruise };
  const braking = BRAKING_SECONDS;
  const u = Math.min(1, t / braking);
  return {
    speed: cruise * u * u * (3 - 2 * u),
    remaining: cruise * (braking * u ** 3 * (1 - 0.5 * u) + Math.max(0, t - braking)),
  };
}
