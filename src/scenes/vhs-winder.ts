import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import art from './vhs-winder.svg?raw';

const QUARTER = Math.PI / 2;

/** The action line owns the four moves and the cost. The pencil simply
 * requests the next move, so a drag can be finished on the keyboard. */
export function pencilWinder(advance: HTMLButtonElement) {
  const film = el('div', { class: 'tv-cassette', html: art });
  const wheel = film.querySelector<SVGGElement>('.tape-wheel')!;
  const pencil = film.querySelector<SVGGElement>('.tape-pencil')!;
  const pointer = film.querySelector<SVGGElement>('.tape-pointer')!;
  const ring = film.querySelector<SVGCircleElement>('.tape-progress')!;
  const loop = film.querySelectorAll<SVGPathElement>('.tape-loop,.tape-shadow,.tape-edge');
  film.querySelector('.tape-title')!.textContent = L('NUIT IV', 'NIGHT IV');
  film.querySelector('.tape-return')!.textContent = L('RETOUR', 'RETURN');
  const spool = el('button', { class: 'tv-spool', disabled: advance.disabled });
  spool.setAttribute('aria-label', L('Tourner le crayon d’un quart de tour', 'Turn the pencil a quarter turn'));
  film.append(spool);
  const turns = el('b');
  turns.setAttribute('aria-live', 'polite');
  const hint = advance.disabled ? L('Bande coincée', 'Tape jammed')
    : L('Tourne le crayon ↻ ou appuie dessus.', 'Turn the pencil ↻ or tap it.');
  const root = el('div', { class: 'tv-winder' }, [
    el('div', { class: 'tv-winder-field' }, [film]),
    el('div', { class: 'tv-instruction' }, [el('span', { text: hint }), turns]),
  ]);
  let steps = 0;
  let drag: { id: number; x: number; y: number; angle: number | null; moving: boolean; fraction: number } | null = null;
  let skipClick = false;
  function paint() {
    const position = steps + (drag?.fraction ?? 0);
    const rotation = 'rotate(' + 90 * position + ')';
    wheel.setAttribute('transform', rotation);
    pencil.setAttribute('transform', rotation);
    pointer.setAttribute('transform', 'rotate(' + 90 * steps + ')');
    pointer.style.visibility = advance.disabled || drag?.moving ? 'hidden' : 'visible';
    ring.setAttribute('stroke-dasharray', position + ' 4');
    // The slack shrinks from both sides of the guide. The last quarter
    // feeds the remaining loop into the slot and the room is redrawn.
    const slack = 1 - position / 4;
    const spread = 72 + 68 * slack;
    const sag = 82 + 298 * slack;
    for (const layer of loop) layer.setAttribute('d',
      `M${260-spread} 82 C${260-spread-74*slack} ${sag-35*slack} ${260+spread+37*slack} ${sag+35*slack} ${260+spread} 82`);
  }
  function angle(event: PointerEvent) {
    const rect = spool.getBoundingClientRect();
    const x = event.clientX - rect.x - rect.width / 2;
    const y = event.clientY - rect.y - rect.height / 2;
    return Math.hypot(x, y) < rect.width * .11 ? null : Math.atan2(y, x);
  }
  spool.addEventListener('pointerdown', event => {
    if (advance.disabled || !event.isPrimary || event.button !== 0 || drag) return;
    spool.setPointerCapture(event.pointerId);
    skipClick = false;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, angle: angle(event), moving: false, fraction: 0 };
  });
  const rotate = (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.moving && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    drag.moving = true;
    const next = angle(event);
    if (next !== null && drag.angle !== null) {
      const delta = next - drag.angle;
      const arc = Math.atan2(Math.sin(delta), Math.cos(delta));
      drag.fraction = Math.max(0, drag.fraction + arc / QUARTER);
      while (drag.fraction >= 1 - 1e-6) {
        drag.fraction = Math.max(0, drag.fraction - 1);
        advance.click();
        if (!drag || !advance.isConnected) return;
      }
    }
    drag.angle = next;
    paint();
  };
  spool.addEventListener('pointermove', rotate);
  spool.addEventListener('pointerup', rotate);
  spool.addEventListener('lostpointercapture', event => {
    if (drag?.id !== event.pointerId) return;
    skipClick = drag.moving;
    drag = null;
    paint();
  });
  spool.addEventListener('click', event => {
    if (!skipClick || event.detail === 0) advance.click();
    skipClick = false;
  });
  const set = (count: number) => {
    steps = count;
    const text = count + ' / 4';
    if (turns.textContent !== text) turns.textContent = text;
    paint();
  };
  set(0);
  return { root, set };
}
