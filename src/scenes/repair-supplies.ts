import repairIcon from '../assets/yard-repair.png';
import { clockLabel } from '../core/game';
import { repairNeed, repairSupplies } from '../core/repair-supplies';
import type { GameState } from '../core/types';
import { el } from '../engine/dom';
import { dayKey } from '../engine/bindings';
import { describeCost, line as L } from '../engine/i18n';
import { costLine } from './common';
import type { PlaceThings } from './place-things';
import './repair-supplies.css';

export function supplyButton(toggle: () => void) {
  const title = L('Suivre les matériaux des réparations', 'Track repair supplies');
  const icon = el('img');
  icon.src = repairIcon;
  icon.alt = '';
  const button = el('button', { class: 'btn supply-toggle', title: title + ' (' + dayKey('supplies') + ')', onClick: toggle }, [
    icon, el('span', { text: L('Travaux', 'Repairs') }),
  ]);
  button.setAttribute('aria-label', title);
  button.setAttribute('aria-keyshortcuts', dayKey('supplies'));
  return button;
}

/** Replace just the refuge totals while the list is open. Leave the boot,
 * the artwork, and all hit targets in place. */
export function showSupplies(state: GameState, things: PlaceThings, readouts: HTMLElement, button: HTMLButtonElement, active: boolean) {
  button.setAttribute('aria-pressed', String(active));
  readouts.querySelector('.supply-status')?.remove();
  if (!active) {
    things.markSupplies([], '');
    return;
  }
  const need = repairNeed(state);
  const plan = repairSupplies(state, need);
  things.markSupplies(plan?.spots ?? [], L('Utile pour les travaux', 'Useful for repairs'));

  const short = describeCost(need.missing);
  const late = need.home + 1e-9 < need.hours;
  // A 22½ minute job still needs 23 whole minutes when reading the deadline.
  const deadline = L('Retour ', 'Home by ') + clockLabel(Math.ceil(need.hours * 60) / 60) + L(' max.', '');
  const timing = late ? L('Temps insuffisant pour tout réparer', 'Too late for all repairs')
    : plan && plan.home + 1e-9 < need.hours ? L('Pas le temps de tout faire', 'Too little time for all') : deadline;
  const caption = !short ? L('Tout est là', 'All packed') : plan ? L('À rapporter', 'Still need') : L('Sans piste ici', 'No leads here');
  const status = el('div', { class: 'supply-status' }, [
    el('b', { text: caption }), short ? costLine(need.missing) : null,
    el('span', { class: timing !== deadline ? 'late' : '', text: timing }),
  ]);
  status.setAttribute('role', 'status');
  status.setAttribute('aria-label', [caption, short, timing].filter(Boolean).join(' · '));
  readouts.append(status);
}
