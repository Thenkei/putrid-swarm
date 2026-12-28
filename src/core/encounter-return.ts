import { ENCOUNTER } from './data/rivals';
import { deliveryAfterPayment, NO_STOCK, spareHours, units, worth, type Choice } from './encounters';
import { repairReserve } from './repairs';
import { RESOURCE_IDS, type Ambush, type Cost, type GameState, type Inventory } from './types';
import { missingFor } from './yard';

/** Only quote settled exchanges. A threat, a wager or a fight still has an unknown outcome. */
export function choiceReturn(state: GameState, choice: Choice) {
  if (choice.blocked || !['share', 'trade', 'favor', 'concede', 'bargain', 'detour'].includes(choice.id)) return null;
  const before = deliveryAfterPayment(state, {});
  const after = deliveryAfterPayment(state, choice.gives ?? {}, choice.gains ?? {});
  const { required, hours } = repairReserve(state);
  const missing = missingFor(after, required);
  const previous = missingFor(before, required);
  const changed = RESOURCE_IDS.some(id => previous[id] !== missing[id]);
  const shortHours = Math.max(0, hours - (spareHours(state) - choice.hours));
  return { before, after, missing, changed, shortHours };
}

/** A toll is at most five pieces including a grudge. Compare all legal offers
 * by usable repair materials first, then by the value actually unloaded.
 * Paying an odd single can be free when the moped is in the boot. */
export function repairOffer(state: GameState, ambush: Ambush, required: Cost): Inventory | null {
  const trunk = state.outing?.trunk ?? NO_STOCK;
  if (!units(required) || ambush.toll > ENCOUNTER.tollMax + 1) return null;
  const accepted = RESOURCE_IDS.filter(id => trunk[id] && ambush.accepts.includes(id));
  const offer = { ...NO_STOCK };
  let best: Inventory | null = null;
  let leastMissing = Infinity;
  let mostValue = -1;
  function visit(index: number, left: number) {
    if (!left) {
      const cargo = deliveryAfterPayment(state, offer);
      const short = units(missingFor(cargo, required));
      const value = worth(cargo);
      if (short < leastMissing || short === leastMissing && value > mostValue) {
        best = { ...offer };
        leastMissing = short;
        mostValue = value;
      }
      return;
    }
    const id = accepted[index];
    if (!id) return;
    for (let n = Math.min(left, trunk[id]); n >= 0; n--) {
      offer[id] = n;
      visit(index + 1, left - n);
    }
    offer[id] = 0;
  }
  visit(0, ambush.toll);
  return best;
}
