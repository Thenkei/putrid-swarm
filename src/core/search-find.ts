import type { SearchSpot } from './data/locations';
import { deliveryAfterPayment, units } from './encounters';
import { repairNeed } from './repair-supplies';
import { shellsOf } from './shells';
import { RESOURCE_IDS, type Cost, type GameState, type ResourceId } from './types';

export type FindItem = ResourceId | 'shells';
export interface SearchFind {
  item: FindItem;
  thought?: 'repairs' | 'short' | 'late' | 'battery' | 'shells';
}

/** In practice there is no trip and no roll. Illustrate a guaranteed part of this lot. */
export function practiceFind(spot: SearchSpot, full: boolean): FindItem | undefined {
  const minimum = full ? 1 : 2;
  return (spot.shells?.[0] ?? 0) >= minimum ? 'shells' : RESOURCE_IDS.find(id => (spot.loot[id]?.[0] ?? 0) >= minimum);
}

/** The object Hugo stops to look at. The space beside the moped is rounded on the
 * entire boot. Only count real gains towards tonight, including previous finds. */
export function searchFind(before: GameState, after: GameState, kept: Cost, shells: number): SearchFind | null {
  const prior = repairNeed(before).missing;
  const useful = RESOURCE_IDS.find(id => prior[id] && kept[id]);
  if (useful) {
    const need = repairNeed(after);
    const short = units(need.missing) > 0;
    return { item: useful, thought: short ? 'short' : need.home + 1e-9 < need.hours ? 'late' : 'repairs' };
  }
  if (shells && !shellsOf(before) && !before.outing?.shells) return { item: 'shells', thought: 'shells' };
  if (kept.battery && !before.inventory.battery && !deliveryAfterPayment(before, {}).battery)
    return { item: 'battery', thought: 'battery' };
  let best: ResourceId | undefined;
  for (const id of RESOURCE_IDS) if ((kept[id] ?? 0) > (best ? kept[best]! : 0)) best = id;
  return best ? { item: best } : shells ? { item: 'shells' } : null;
}
