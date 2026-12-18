import { HARDWARE_SPRING_BIN, LOCATIONS, SEARCH_HOURS, SPRING_RECEIPT_OFFER, type LocationDef } from './data/locations';
import { driveThroughYard } from './driveway';
import { deliveryAfterPayment, NO_STOCK, units } from './encounters';
import { epicFlag, mopedGain } from './epics';
import { hasSlipped } from './finish';
import { isUnlocked, visitBudget, visitSearchesLeft } from './game';
import { GARAGE_WORKBENCH, hasViceLeftovers } from './garage-vice';
import { spotRevealed } from './planque';
import { repairEstimate } from './repairs';
import { RESOURCE_IDS, type Cost, type GameState, type LocationId, type ResourceId } from './types';
import { gain, missingFor } from './yard';

/** Count only the portion of the current cargo that will reach the yard. */
export function repairNeed(state: GameState) {
  const { cost, hours } = repairEstimate(driveThroughYard(state.yard));
  const stock = gain(state.inventory, deliveryAfterPayment(state, {}));
  const home = state.hoursLeft - (state.where === 'home' || state.where === 'road' ? 0 : LOCATIONS[state.where].travelHours);
  return { missing: missingFor(stock, cost), hours, home };
}

type Amounts = Partial<Record<ResourceId, number>>;

interface Lot {
  index: number;
  paid: boolean;
  search: boolean;
  low: Amounts;
  high: Amounts;
}

function opportunities(state: GameState, place: LocationDef, missing: Cost) {
  const atHome = state.where === 'home';
  const budget = atHome ? visitBudget(state, place) : null;
  const progress = state.locations[place.id];
  const receipt = place.id === 'hardware' && state.springReceipt === 'left' && progress.looted.includes(HARDWARE_SPRING_BIN);
  const lots: Lot[] = [];
  if (receipt && missing.wire && (!budget || budget.pickup === 'wire'))
    lots.push({ index: HARDWARE_SPRING_BIN, paid: false, search: false, low: SPRING_RECEIPT_OFFER, high: SPRING_RECEIPT_OFFER });

  place.spots.forEach((spot, index) => {
    if (spot.fatalMiss || progress.searched.includes(index) || !spotRevealed(state, spot)) return;
    if (state.encounter?.kind === 'dispute' && state.encounter.spot === index) return;
    const vice = budget ? budget.pickup === 'springs' && index === GARAGE_WORKBENCH : hasViceLeftovers(state, place.id, index);
    if (budget && !vice && !budget.spots.includes(spot)) return;
    // Every variable material lot is graded. A miss fixes its yield at the
    // bottom of the range for this visit only, even after reloading the room.
    const rough = !atHome && hasSlipped(state, place.id, index);
    const lot: Lot = { index, paid: !vice, search: true, low: {}, high: {} };
    for (const id of RESOURCE_IDS) {
      const range = spot.loot[id];
      if (!range || !missing[id] || (vice && id !== 'springs')) continue;
      lot.low[id] = range[0];
      lot.high[id] = rough ? range[0] : range[1];
    }
    if (units(lot.high)) lots.push(lot);
  });

  // The vice costs a search but no daylight. The receipt costs neither.
  const limit = budget ? budget.limit + Number(budget.pickup === 'springs') : visitSearchesLeft(state, place);
  const direct = budget ? budget.hoursAfterReturn + budget.paid * SEARCH_HOURS : state.hoursLeft - place.travelHours;
  return { lots, limit, direct };
}

interface SupplyPlan {
  place: LocationId;
  spots: number[];
  home: number;
  low: number;
  high: number;
}

/** Compare subsets of the handful of visible lots at one address. Never draw from
 * the campaign RNG or inspect future encounters. These are leads for a successful search. */
export function repairSupplies(state: GameState, need = repairNeed(state)): SupplyPlan | null {
  if (!units(need.missing) || state.where === 'road') return null;
  const places = state.where === 'home' ? Object.values(LOCATIONS) : [LOCATIONS[state.where]];
  const deadline = Math.max(need.hours, (state.outing?.yardMinutes ?? 0) / 60);
  const trunk = state.outing?.trunk;
  const loaded = trunk && epicFlag(state, 'loaded');
  let best: SupplyPlan | null = null;
  let rank: number[] = [];
  for (const place of places) {
    if (!isUnlocked(place, state.day)) continue;
    const { lots, limit, direct } = opportunities(state, place, need.missing);
    for (let mask = 1; mask < 1 << lots.length; mask++) {
      const pick = lots.filter((_, i) => mask & (1 << i));
      if (pick.filter(l => l.search).length > limit) continue;
      const home = direct - pick.filter(l => l.paid).length * SEARCH_HOURS;
      if (home < -1e-9) continue;

      const useful = (bound: 'low' | 'high') => {
        const haul = pick.reduce((sum, lot) => gain(sum, lot[bound]), NO_STOCK);
        const kept = loaded ? mopedGain(trunk, gain(trunk, haul)) : haul;
        return units(need.missing) - units(missingFor(kept, need.missing));
      };
      const high = useful('high');
      if (!high) continue;
      const low = useful('low');
      // Keep time for the work and any earlier target, then prefer reliable coverage
      // over a lucky roll. At equal coverage, get home sooner with fewer searches.
      const score = [Number(home + 1e-9 >= deadline), Number(home + 1e-9 >= need.hours), low, high, home, -pick.length];
      const first = score.findIndex((value, i) => value !== rank[i]);
      if (best && (first < 0 || score[first]! < rank[first]!)) continue;
      rank = score;
      best = { place: place.id, spots: pick.map(l => l.index), home, low, high };
    }
  }
  return best;
}
