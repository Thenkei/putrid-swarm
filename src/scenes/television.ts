import { canWindTape, sleeveKept, TAPE_FREE_HOURS, tvCorner } from '../core/tape';
import type { GameState } from '../core/types';
import { el, putAway } from '../engine/dom';
import { durationLabel, line as L } from '../engine/i18n';
import type { Lived } from './lived-scene';
import type { paintedRoom } from './painted-room';
import { sleeveButton } from './vhs-sleeve';
import { pencilWinder, warmWinder } from './vhs-winder';
import './television.css';

export interface Television {
  select(index: number | null): void;
  wind(steps: number): void;
}

/** One set of objects, reachable even when the front door or the VCR is
 * beyond the edge of a narrow screen. Each shortcut uses the painted point. */
export function television(scene: Lived, room: ReturnType<typeof paintedRoom>, state: GameState): Television {
  const { dialog, frame, choices } = scene;
  dialog.classList.add('room-work', 'tv-room');
  dialog.querySelector('.tv-strip')?.remove();
  const strip = el('div', { class: 'work-progress tv-strip' });
  const stage = tvCorner(state);
  if (stage === 'jammed') void warmWinder();
  const points = room.board.querySelectorAll<HTMLButtonElement>('.room-point');
  const deck = L('Lecteur', 'VCR');
  const labels = stage === 'card' ? [L('Carton', 'Card'), deck, L('Verrou', 'Bolt')] : [deck];
  const buttons = labels.map((text, i) => el('button', { text, onClick: () =>
    (buttons[i]!.getAttribute('aria-pressed') === 'true' ? room.back : points[i]!).click(),
  }));
  strip.append(el('div', { class: 'tv-objects' }, buttons));
  if (stage === 'card') {
    const card = el('span', { class: 'tv-card', text: L('RAPPEL', 'OVERDUE') });
    card.setAttribute('aria-hidden', 'true');
    room.image.after(card);
    if (sleeveKept(state)) strip.append(sleeveButton(dialog));
  } else {
    const freed = stage === 'freed';
    const available = canWindTape(state);
    const status = freed ? L('Caméras · enregistrement prêt pour ce soir', 'Cameras · ready to record tonight')
      : available ? L('Pour enregistrer ce soir · ', 'To record tonight · ') + durationLabel(TAPE_FREE_HOURS)
      : L('Trop tard · aucun enregistrement cette nuit', 'Too late · no recording tonight');
    strip.dataset.stage = freed ? 'ready' : available ? 'on-time' : 'short';
    strip.append(el('b', { text: status }));
  }
  dialog.append(strip);
  let winder: ReturnType<typeof pencilWinder> | undefined;
  function select(index: number | null) {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    if (winder) putAway(winder.root);
    winder = undefined;
    if (stage === 'jammed' && index !== null) {
      const advance = choices.querySelector<HTMLButtonElement>('button')!;
      winder = pencilWinder(advance);
      frame.append(winder.root);
    }
    dialog.classList.toggle('tv-winding', !!winder);
  }
  select(null);
  return { select, wind: steps => winder?.set(steps) };
}
