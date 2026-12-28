import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import './garage-empty-place.css';

/** Where Gérard's moped stood, once it is at Hugo's: an old oil stain to look at. Nothing is taken, counted or said aloud. */
export function garageEmptyPlace(
  /** Gérard is at his bench, a few steps from the stain. */
  watched: boolean) {
  // The caption wears the box of the thought Hugo has in front of the parked moped.
  const caption = el('span', { class: 'garage-moped-memory', text: watched
    ? L('Une tache d’huile, là où elle était. Tu regardes ailleurs.', 'An oil stain, where it used to stand. You look away.')
    : L('Une tache d’huile, là où elle était.', 'An oil stain, where it used to stand.') });
  caption.id = 'garage-empty-place-note';
  caption.setAttribute('role', 'status');
  caption.hidden = true;
  const stain = el('button', { class: 'garage-oil-stain' });
  stain.setAttribute('aria-label', L('Regarder la place vide contre le mur', 'Look at the empty place against the wall'));
  stain.setAttribute('aria-controls', caption.id);
  const show = (open: boolean) => {
    caption.hidden = !open;
    stain.setAttribute('aria-expanded', String(open));
  };
  show(false);
  // Some browsers do not focus a button on click: the click takes the focus itself, so that leaving the stain closes the caption.
  stain.addEventListener('click', () => { stain.focus({ preventScroll: true }); show(true); });
  stain.addEventListener('focus', () => show(true));
  stain.addEventListener('blur', () => show(false));
  return el('div', { class: 'garage-empty-place' }, [stain, caption]);
}
