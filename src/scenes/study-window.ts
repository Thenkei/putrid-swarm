import { DAY_HOURS } from '../core/data/locations';
import { canTrySignal, hasWindowPrint, LAMP_HOURS, lampSet, lampStrayHours } from '../core/lamp';
import type { GameState } from '../core/types';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, line as L } from '../engine/i18n';
import { closeSoftly } from '../engine/shade';
import { daylightAt } from '../render/sky';
import { papers, printMessage } from './find-notes';
import './study-window.css';

/** The kitchen was painted at noon, the study at dusk and the TV corner
 * at night. All three follow the same clock as the yard. */
export function roomDaylight(layer: HTMLElement, hours: number, key: 'stove' | 'lamp' | 'tape') {
  const { dawn, sunset, twilight } = daylightAt(1 - hours / DAY_HOURS);
  layer.classList.add(({ stove: 'kitchen-light', lamp: 'study-light', tape: 'tv-light' })[key]);
  layer.style.setProperty('--first-light', String(dawn));
  layer.style.setProperty('--evening', String(sunset * (1 - twilight)));
  layer.style.setProperty('--blue-hour', String(twilight));
}

function photo() {
  const image = el('img');
  image.src = papers.photo[1];
  image.alt = '';
  return image;
}

/** Keep the same lamp, window light and plectrum, even when comparing
 * mid-gesture. Never copy the zoom transform or the interactive points. */
function sillDetail(layer: HTMLElement) {
  const detail = el('div', { class: 'room-painting study-light', data: { windowLight: layer.dataset.windowLight! } });
  for (const key of ['--first-light', '--evening', '--blue-hour'])
    detail.style.setProperty(key, layer.style.getPropertyValue(key));
  for (const node of layer.querySelectorAll(':scope > img, .room-lamp, .mark-plectrum'))
    detail.append(node.cloneNode(true));
  detail.setAttribute('aria-hidden', 'true');
  return detail;
}

function compare(host: HTMLDialogElement, layer: HTMLElement, origin: HTMLElement) {
  const title = L('Depuis sa fenêtre', 'From his window');
  const back = el('button', { class: 'lived-leave', text: L('Revenir au bureau', 'Back to the study'), onClick: () => closeSoftly(dialog) });
  const image = photo();
  image.alt = L('Le cendrier et le montant de la fenêtre sur le tirage.', 'The ashtray and window frame on the print.');
  const message = el('span', { class: 'print-message', text: printMessage() });
  message.hidden = true;
  const front = L('Son tirage', 'His print');
  const reverse = L('Lire au dos', 'Read the back');
  const caption = el('strong', { text: front });
  const turn = el('span', { text: reverse });
  const flip = el('button', { class: 'print-flip', onClick: () => {
    message.hidden = !message.hidden;
    image.hidden = !message.hidden;
    caption.textContent = message.hidden ? front : L('Au dos', 'On the back');
    turn.textContent = message.hidden ? reverse : L('Revoir la photo', 'Show photograph');
    audio.play('letter_fold', .32);
  } }, [
    el('span', { class: 'print-paper' }, [image, message]),
    el('span', { class: 'print-caption' }, [caption, turn]),
  ]);
  const lit = layer.dataset.windowLight === 'true';
  const label = lit ? L('Mon rebord éclairé', 'My sill, lit') : L('Mon rebord', 'My sill');
  const detail = el('div', { class: 'print-sill' }, [sillDetail(layer)]);
  detail.setAttribute('role', 'img');
  detail.setAttribute('aria-label', label + L(' · le cendrier ébréché au pied du montant', ' · the chipped ashtray by the frame'));
  const zoom = el('button', { class: 'print-zoom', text: L('Agrandir les deux', 'Enlarge both'), onClick: () => {
    const enlarged = dialog.classList.toggle('print-close');
    zoom.setAttribute('aria-pressed', String(enlarged));
    zoom.textContent = enlarged ? L('Reculer', 'Zoom out') : L('Agrandir les deux', 'Enlarge both');
    if (!message.hidden) flip.click();
  } });
  zoom.setAttribute('aria-pressed', 'false');
  const dialog = el('dialog', { class: 'print-compare' }, [
    el('header', {}, [back, el('h2', { text: title }), zoom]),
    el('div', { class: 'print-pair' }, [
      el('figure', {}, [flip]),
      el('figure', {}, [detail, el('figcaption', { class: 'print-caption', text: label })]),
    ]),
  ]);
  dialog.setAttribute('aria-label', title);
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => {
    dialog.remove();
    origin.focus({ preventScroll: true });
  }, { once: true });
  host.append(dialog);
  dialog.showModal();
  back.focus({ preventScroll: true });
  audio.play('letter_fold', .32);
}

export function setWindowPrint(dialog: HTMLDialogElement, layer: HTMLElement, state: GameState) {
  dialog.querySelector('.window-progress')?.remove();
  dialog.classList.add('study-room', 'room-work');
  if (!hasWindowPrint(state)) return;
  const make = (name: string, label: string) => {
    const button: HTMLButtonElement = el('button', { class: name, onClick: () => compare(dialog, layer, button) }, [photo()]);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-label', label);
    return button;
  };
  layer.append(make('window-print', L('Examiner le tirage sur la vitre', 'Inspect the print on the pane')));
  const lit = lampSet(state);
  const enough = canTrySignal(state);
  const lost = lampStrayHours(state);
  const read = L('Comparer le tirage', 'Compare print');
  const cost = lit ? L('Signal prêt', 'Signal ready') : enough
    ? L('Un essai · ', 'One try · ') + durationLabel(LAMP_HOURS)
    : L('Trop tard pour ce soir', 'Too late tonight');
  const strip = make('window-progress work-progress', read + ' · ' + cost);
  strip.dataset.stage = lit ? 'ready' : enough ? 'on-time' : 'short';
  strip.append(el('span', { class: 'work-read', text: read }), el('b', { text: cost }));
  if (lost) strip.append(el('span', { class: 'window-lost', text: L('Fausses pistes · ', 'False leads · ') + durationLabel(lost) }));
  dialog.append(strip);
}
