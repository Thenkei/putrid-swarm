import type { FindItem, SearchFind } from '../core/search-find';
import { NOISE_PER_LOST_SEARCH } from '../core/street-noise';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { cssProp } from './search-props';
import './search-stories.css';

const CELL: Record<FindItem, number> = { wood: 0, scrap: 1, springs: 2, battery: 3, wire: 4, shells: 5 };

export function findPortrait(item: FindItem) {
  const pos = CELL[item];
  const art = el('i', { class: 'find-portrait', data: { item }, style: {
    backgroundImage: cssProp('first-find'),
    backgroundPosition: `${pos % 3 * 50}% ${pos < 3 ? 0 : 100}%`,
  } });
  art.setAttribute('aria-hidden', 'true');
  return art;
}

export function findLine(find: SearchFind | null): string {
  if (!find) return L('Pas de place à côté de la mob.', 'No room beside the moped.');
  switch (find.thought) {
    case 'repairs': return L('J’ai les pièces. Encore le temps de réparer.', 'Got the parts. Still time for repairs.');
    case 'short': return L('De quoi commencer les réparations.', 'That’ll go towards repairs.');
    case 'late': return L('J’ai les pièces. Il va me manquer du jour.', 'Got the parts. Short on daylight.');
    case 'battery': return L('Enfin du courant pour ce soir.', 'Finally, power for tonight.');
    case 'shells': return L('J’en avais plus une seule.', 'I was down to an empty gun.');
    default: return '';
  }
}

const losses = (noise: number) => Math.floor(noise / NOISE_PER_LOST_SEARCH);

/** The meter rolls over every three marks. The visitor stays at the glass. */
export function windowView(total: number, previous = total) {
  if (!total) return null;
  const step = Math.min(total, NOISE_PER_LOST_SEARCH);
  const frame = el('span', { class: 'search-window', data: { step: String(step) }, style: {
    backgroundImage: cssProp('at-the-window'), backgroundPosition: `center ${(step - 1) * 50}%`,
  } });
  frame.setAttribute('aria-hidden', 'true');
  if (losses(total) > losses(previous)) frame.classList.add('knock');
  return frame;
}

/** Never replay a cue when opening a second board or inspecting a frozen one. */
export function streetResponse(previous: number, total: number) {
  if (losses(total) > losses(previous)) audio.play('door', .64);
  else if (total % NOISE_PER_LOST_SEARCH === NOISE_PER_LOST_SEARCH - 1) audio.play('groan', .32);
  else audio.play('step_gravel', .48);
}
