import { NO_STOCK } from './encounters';
import { epicFlag, mopedCargo } from './epics';
import { arriveHome } from './game';
import { repairEstimate, repairPlan, repairSites, repairStep } from './repairs';
import { shellsOf } from './shells';
import type { GameState } from './types';
import { affordableDevices, missingFor } from './yard';

/** Compare the same damaged yard, with the same daylight, on either side
 * of the stock transfer. Each site is an alternative, not a bulk purchase. */
export function unlockedRepairs(road: GameState, home: GameState) {
  const before = { ...home, inventory: road.inventory };
  return repairSites(home.yard).filter(({ key }) => !repairStep(before, key).ok && repairStep(home, key).ok);
}

/** Project the real unload, including damage from the driveway. Never apply
 * the projected state: the radio can still change while the car is moving. */
export function returnReport(road: GameState) {
  const trip = road.outing;
  const arrival = arriveHome(road);
  if (!trip || !arrival.ok) return;
  const { state: home, brought } = arrival.value;
  const estimate = repairEstimate(home.yard);
  const fixed = estimate.actions.length && !estimate.blocked ? repairPlan(home, estimate.actions) : undefined;
  const options = (state: GameState) => affordableDevices(state.inventory, NO_STOCK, state.hoursLeft);
  return {
    stock: home.inventory, shells: shellsOf(home), brought, rounds: trip.shells ?? 0,
    lost: trip.parted, displaced: epicFlag(road, 'loaded') ? mopedCargo(trip.trunk).displaced : undefined,
    buildable: options(home),
    unlocked: unlockedRepairs(road, home),
    repairs: estimate.actions.length || estimate.blocked ? {
      missing: missingFor(home.inventory, estimate.cost), blocked: estimate.blocked,
      hours: estimate.hours, late: Math.max(0, estimate.hours - home.hoursLeft),
      after: fixed?.ok ? { hours: fixed.value.hoursLeft, buildable: options(fixed.value) } : null,
    } : null,
  };
}

export type ReturnReport = NonNullable<ReturnType<typeof returnReport>>;
