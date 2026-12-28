import { wagonWear } from './driveway';
import { units } from './encounters';
import { epicFlag, mopedCargo } from './epics';
import { route } from './escape';
import { clamp01 } from './math';
import type { GameState, WagonWear } from './types';

/** Visual amounts only, all in [0, 1]. No mechanical effects or cargo limits. */
export interface WagonCondition extends WagonWear {
  readonly wet: number;
  readonly load: number;
}

function bootLoad(state: GameState) {
  const trip = state.outing;
  if (!trip) return 0;
  const moped = epicFlag(state, 'loaded');
  const cargo = moped ? mopedCargo(trip.trunk).kept : trip.trunk;
  // Four typical searches settle the springs fully. A moped takes half
  // the boot, and only the goods that actually fit ride home alongside it.
  return clamp01((moped ? .5 : 0) + (units(cargo) + (trip.shells ?? 0) / 4) / 20);
}

/** The escape log is reversible, including the wash at the ford. Derive it
 * from the same saved choices as the clock, so a replay can't wash twice. */
export function wagonCondition(state: GameState, secondsSinceFord = 0): WagonCondition {
  const wear = wagonWear(state);
  const log = state.phase === 'escape' && state.escape;
  const trip = log && route(state.hoursLeft, log, state);
  if (!log || !trip) return { ...wear, load: bootLoad(state), wet: 0 };

  const packed = log.includes('load') || log.includes('pack');
  const load = (packed ? .2 : 0) + (trip.passenger ? .35 : 0) + (trip.can ? .2 : 0) + (trip.cutters ? .1 : 0);
  const ford = log.includes('cut') || log.includes('guide');
  // The next stop beyond the signal is Sunday morning. The tyres have
  // dried by then. The smaller amount of mud remains on the body.
  const wet = ford && trip.stop === 'signal' ? clamp01(1 - secondsSinceFord / 20) : 0;
  return { mud: ford ? wear.mud * .45 : wear.mud, scratches: wear.scratches, wet, load };
}
