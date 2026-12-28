import { RADIO, canTurn, clarity, hoursOnAir, type AnswerId, type Radio } from '../core/radio';
import type { Inventory, ShedChapter } from '../core/types';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, durationLabel, line } from '../engine/i18n';
import { STAGE_H, STAGE_W } from '../engine/app';

/** The same span is used for painting the trace and for picking a point on it. */
export const TRACE_SPAN = .16;
export const mhz = (dial: number): string => (26.965 + dial * .44).toFixed(3);

// Only terms Hugo can know before transmitting. A hidden listener or a bite should
// be inferred from what came through on the air, never from the price of an answer.
export function offerNote(id: AnswerId, stock: Inventory, shed: ShedChapter): string {
  switch (id) {
    case 'landmark': return line('Trajet', 'Trip') + ' · ' + durationLabel(RADIO.fetchHours);
    case 'shed': return (shed === 'chained' ? line('Avec le boulanger', 'With the baker') : line('Aide', 'Help')) + ' · +' + durationLabel(RADIO.helperHours) + ' max';
    case 'planks': return (stock.wood < RADIO.planks
      ? line('Stock insuffisant', 'Short on wood')
      : line('Bois', 'Wood') + ' −' + RADIO.planks) + ' · ' + durationLabel(RADIO.crossroadsHours);
    case 'battery': return stock.battery < 1 ? line('Batterie manquante', 'No battery') : line('Batterie −1', 'Battery −1');
    case 'stay': case 'info': return line('Écouter la suite', 'Keep listening');
    default: return '';
  }
}

type Point = { x: number; y: number };

export function radioPanel(change: (delta: number) => void) {
  const knob = el('div', { class: 'radio-knob', title: line('Glisser pour régler', 'Drag to tune') });
  const trace = el('div', { class: 'radio-trace', title: line('Viser le pic', 'Pick a peak') });
  // These duplicate the accessible arrows below the set.
  const plate = el('div', { class: 'radio-plate' }, [knob, trace]);
  plate.setAttribute('aria-hidden', 'true');
  plate.hidden = true;
  let drag: { id: number; x: number; y: number; span: number } | null = null;
  const cancel = () => { drag = null; };
  knob.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    audio.unlock();
    knob.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, span: Math.min(540, Math.max(230, plate.clientWidth / 2)) };
  });
  knob.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId) return;
    // Incremental travel lets the hand reverse immediately at a stop. A vertical
    // stroke also works near the right edge of a phone.
    const dx = e.clientX - drag.x, dy = drag.y - e.clientY;
    change((Math.abs(dx) >= Math.abs(dy) ? dx : dy) / drag.span);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) knob.addEventListener(event, cancel);
  trace.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    audio.unlock();
    const box = trace.getBoundingClientRect();
    change(((e.clientX - box.left) / box.width - .5) * TRACE_SPAN);
  });

  const dial = el('b');
  const message = el('span');
  const clock = el('time');
  const status = el('div', { class: 'radio-status' }, [dial, message, clock]);
  function sync(o: Radio, playing: boolean, missed: boolean, centre: Point, a: Point, b: Point, zoom: number) {
    plate.hidden = !playing || !canTurn(o);
    if (plate.hidden) cancel();
    else {
      knob.style.left = centre.x / STAGE_W * 100 + '%';
      knob.style.top = centre.y / STAGE_H * 100 + '%';
      knob.style.width = 166 * zoom / STAGE_W * 100 + '%';
      trace.style.left = a.x / STAGE_W * 100 + '%';
      trace.style.top = (a.y + b.y) / 2 / STAGE_H * 100 + '%';
      trace.style.width = (b.x - a.x) / STAGE_W * 100 + '%';
      trace.style.height = (b.y - a.y) / STAGE_H * 100 + '%';
    }
    status.hidden = !playing || o.beat === 'arrive';
    if (status.hidden) return;
    const search = o.beat === 'search';
    const weak = !search && !o.said && clarity(o) < RADIO.reachThem;
    const waiting = o.beat === 'answer' && !o.pending;
    const text = o.said ? line('Émission', 'Sending')
      : o.pending ? line('Vers le micro', 'Reaching for mic')
      : missed ? S().radio.missed
      : weak ? line('Signal trop faible', 'Signal too weak')
      : search ? o.lockFor > 0 ? line('Garder le pic centré', 'Hold the peak centred')
        : line('Glisser le bouton · toucher un pic', 'Drag the knob · tap a peak')
      : waiting ? S().radio.waiting : line('Réception', 'Receiving');
    if (message.textContent !== text) message.textContent = text;
    const freq = mhz(o.dial) + ' ' + S().radio.mhz;
    if (dial.textContent !== freq) dial.textContent = freq;
    const cost = waiting ? Math.ceil(Math.max(0, RADIO.answerWindow - o.clock)) + ' s' : durationLabel(hoursOnAir(o.elapsed));
    if (clock.textContent !== cost) clock.textContent = cost;
    status.classList.toggle('weak', weak || missed);
    status.classList.toggle('waiting', waiting);
    status.classList.toggle('locking', search && o.lockFor > 0);
    const progress = waiting ? 1 - o.clock / RADIO.answerWindow : search ? o.lockFor / RADIO.lockSeconds : 0;
    status.style.setProperty('--level', Math.max(0, progress) * 100 + '%');
  }
  return { plate, status, sync, cancel };
}
