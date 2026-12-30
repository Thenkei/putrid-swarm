import { missesConvoy } from '../core/day-rhythm';
import { clockLabel } from '../core/game';
import type { GameState } from '../core/types';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { closeSoftly, closeThenAnswer } from '../engine/shade';
import './day-choices.css';

/** Check a proposed finish (or return) before committing anything. The caller
 * still owns the action, including its stock, clock, history and animation. */
export function confirmConvoy(state: GameState, remaining: number, onConfirm: () => void, uncertain = false): boolean {
  if (!missesConvoy(state, remaining)) return true;
  if (document.querySelector('.convoy-choice[open]')) return false;
  const title = uncertain ? L('Vous risquez de manquer le convoi', 'You might miss the convoy')
    : L('Le convoi partira sans vous', 'The convoy will leave without you');
  const dialog = el('dialog', { class: 'convoy-choice' });
  dialog.setAttribute('aria-label', title);
  const stay = el('button', { class: 'btn btn-primary', text: L('Annuler', 'Cancel'), onClick: () => closeSoftly(dialog) });
  const accept = el('button', { class: 'btn', text: L('Continuer quand même', 'Continue anyway'), onClick: () => closeThenAnswer(dialog, onConfirm) });
  dialog.append(el('div', { class: 'label-strong', text: L('Samedi · Départ du refuge', 'Saturday · Leave the refuge') }),
    el('h2', { text: title }), el('p', { text: L('Il faut quitter la cour à 10 h au plus tard pour être au pont à 11 h.',
      'Leave the yard by 10 am to reach the bridge at 11 am.') }),
    el('strong', { text: (uncertain ? L('Retour au plus tard', 'Latest return') : L('Heure prévue dans la cour', 'Expected time in the yard')) + ' · ' + clockLabel(remaining) }),
    el('div', { class: 'actions' }, [stay, accept]));
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  stay.focus({ preventScroll: true });
  return false;
}
