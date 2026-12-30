import { postmanPoints } from '../core/tape';
import { drawVhsRoadProp } from '../render/vhs-road-props';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { closeSoftly } from '../engine/shade';
import { drawVhsStreet, streetName, VHS_DURATION, VHS_STREET_SECONDS, vhsStreet } from '../render/vhs-street';
import { papers } from './find-notes';
import { enlargeable } from './notebook-print';
import './vhs-sleeve.css';

function cover() {
  const img = el('img');
  img.alt = '';
  img.src = papers.vhs[1];
  return img;
}

/** The postman rides through one of the four film sets. The missing
 * fifth still gives away nothing about the last frame. */
function sleeve(host: HTMLDialogElement, origin: HTMLButtonElement) {
  const title = L('NUIT IV', 'NIGHT IV');
  const label = L('Jaquette du vidéoclub', 'Video shop sleeve');
  const back = L('‹ Jaquette', '‹ Sleeve');
  const front = el('figure', { class: 'sleeve-front' }, [cover()]);
  enlargeable(front, label, undefined, back);
  const frames = el('div', { class: 'sleeve-frames' });
  for (let time = 0; time < VHS_DURATION; time += VHS_STREET_SECONDS) {
    const frame = vhsStreet(time, 0, true);
    const name = streetName(frame);
    const canvas = el('canvas');
    canvas.width = 960;
    canvas.height = 412;
    const ctx = canvas.getContext('2d')!;
    drawVhsStreet(ctx, frame, time, true);
    if (frame.street.id === 'cinema') {
      ctx.fillStyle = '#180e0c80';
      ctx.beginPath();
      ctx.ellipse(555, 355, 93, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      drawVhsRoadProp(ctx, 'mail', 555, 354, 189, .25);
    }
    const figure = el('figure', {}, [canvas, el('figcaption', { text: name })]);
    enlargeable(figure, name, undefined, back);
    frames.append(figure);
  }
  const flap = el('article', { class: 'sleeve-back' }, [
    el('header', {}, [el('b', { text: title }), el('span', { text: 'VHS  •  PAL' })]),
    frames,
    el('div', { class: 'sleeve-tear' }, [
      el('i', { text: '05' }),
      el('span', { text: L('Cinquième vignette arrachée', 'Fifth still torn off') }),
    ]),
    el('p', { text: L('« Pour ma première cascade, vous me comptez double. »',
      '“For my first stunt, you count me double.”') }),
  ]);
  const leave = el('button', { class: 'lived-leave', text: L('Ranger la jaquette', 'Put the sleeve away'), onClick: () => closeSoftly(dialog) });
  const dialog = el('dialog', { class: 'sleeve-view' }, [
    el('header', {}, [leave, el('span', { text: L('Vidéoclub · location 24 h', 'Video shop · 24 h rental') })]),
    el('div', { class: 'sleeve-desk' }, [
      flap, el('b', { class: 'sleeve-spine', text: title }), front,
    ]),
    el('footer', { text: L('★ Facteur à vélo · cachet double · ', '★ Postman on his bike · double fee · ') + postmanPoints(true) + L(' pts avant combo', ' pts before combo') }),
  ]);
  dialog.setAttribute('aria-label', label);
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => {
    dialog.remove();
    origin.focus({ preventScroll: true });
  }, { once: true });
  host.append(dialog);
  dialog.showModal();
  audio.play('letter_fold', .32);
}

export function sleeveButton(host: HTMLDialogElement) {
  const open: HTMLButtonElement = el('button', {
    class: 'sleeve-open', onClick: () => sleeve(host, open),
  }, [
    cover(), el('span', { text: L('Retourner la jaquette', 'Turn the sleeve over') }),
  ]);
  open.setAttribute('aria-haspopup', 'dialog');
  return open;
}
