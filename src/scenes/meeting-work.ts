import { choiceReturn, repairOffer } from '../core/encounter-return';
import { deliveryAfterPayment, NO_STOCK, spareHours, units, type Choice } from '../core/encounters';
import { epicFlag } from '../core/epics';
import { repairReserve } from '../core/repairs';
import { RESOURCE_IDS, type Ambush, type Cost, type GameState, type Inventory, type ResourceId } from '../core/types';
import { missingFor } from '../core/yard';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, line } from '../engine/i18n';
import { costLine, resourceChip } from './common';

function workLine(missing: Cost, shortHours: number): HTMLElement {
  const short = units(missing) > 0;
  const late = shortHours > 1e-9;
  return el('span', { class: 'work-balance' + (short || late ? ' late' : '') }, [
    short || late ? line('Travaux · il manque', 'Repairs · short by') : line('Travaux · matériel réuni', 'Repair supplies ready'),
    short ? costLine(missing) : null,
    late ? el('span', { text: (short ? '+ ' : '') + durationLabel(Math.ceil(shortHours * 60 - 1e-9) / 60) }) : null,
  ]);
}

/** The listed exchange takes place at the shop. Only the net change after
 * loading the moped counts towards the repairs. */
export function choiceDetails(state: GameState, choice: Choice): HTMLElement[] {
  const forecast = choiceReturn(state, choice);
  if (!forecast) return [];
  const { before, after, missing, changed, shortHours } = forecast;
  const details: HTMLElement[] = [];
  if (epicFlag(state, 'loaded') && (choice.gives || choice.gains)) {
    const changes = RESOURCE_IDS.filter(id => before[id] !== after[id]).map(id =>
      resourceChip(id, (after[id] > before[id] ? '+' : '−') + Math.abs(after[id] - before[id])));
    details.push(el('span', { class: 'deal net-delivery' }, changes.length
      ? [line('À la maison', 'At home'), ...changes] : [line('Retour inchangé', 'No change at home')]));
  }
  if (changed || (shortHours > 1e-9 && choice.hours > 0)) details.push(workLine(missing, shortHours));
  return details;
}

/** The alternative edits this draft only. Manual changes start a fresh offer. */
export function paymentWork(state: GameState, ambush: Ambush, payment: Record<ResourceId, number>, refresh: () => void) {
  const { required, hours } = repairReserve(state);
  if (!hours) return null;
  const proposed = repairOffer(state, ambush, required);
  const shortage = (offer: Inventory) => missingFor(deliveryAfterPayment(state, offer), required);
  const best = proposed ? shortage(proposed) : null;
  const balance = el('div', { class: 'payment-balance' });
  balance.setAttribute('role', 'status');
  let previous: Inventory | null = null;
  const alternative = el('button', { class: 'work-offer', onClick: () => {
    if (!proposed) return;
    const restore = previous;
    previous = restore ? null : { ...payment };
    Object.assign(payment, restore ?? proposed);
    audio.play('click');
    refresh();
  } });
  // Keep the row height while adjusting quantities so touch controls don't move.
  const duration = el('span', { class: 'work-duration', text: line('Travaux · ', 'Repairs · ') + durationLabel(hours) });
  const element = el('div', { class: 'meeting-work' }, [balance, alternative, duration]);
  return {
    element,
    update(manual: boolean) {
      if (manual) previous = null;
      const missing = shortage(payment);
      balance.replaceChildren(workLine(missing, hours - spareHours(state)));
      const improves = best && units(payment) === ambush.toll && units(missing) > units(best);
      alternative.disabled = !previous && !improves;
      if (previous) alternative.textContent = line('Revenir à mon offre', 'Restore my offer');
      else if (improves) {
        const saved = missingFor({ ...NO_STOCK, ...best }, missing);
        alternative.replaceChildren(line('Garder', 'Keep'), costLine(saved), line('pour réparer', 'for repairs'));
        element.classList.add('has-offer');
      }
    },
  };
}
