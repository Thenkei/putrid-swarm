import hubUrl from '../assets/tape-hub.webp';
import pencilUrl from '../assets/tape-pencil.webp';
import shellUrl from '../assets/tape-shell.webp';
import tableUrl from '../assets/tape-table.webp';
import { warmPictures } from '../engine/assets';
import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import art from './vhs-winder.svg?raw';

const QUARTER = Math.PI / 2;

/** The painted parts (tools/tape-winder.py), each where the drawing leaves its place. */
const PAINTED = { 'tape-shell': shellUrl, 'tape-hub': hubUrl, 'tape-pencil': pencilUrl };

/** Before he takes hold of the cassette: it is whole from its first frame. */
export const warmWinder = (): Promise<void> => warmPictures([tableUrl, ...Object.values(PAINTED)]);

/** The action line owns the four moves and the cost. The pencil simply
 * requests the next move, so a drag can be finished on the keyboard. */
export function pencilWinder(advance: HTMLButtonElement) {
  const film = el('div', { class: 'tv-cassette', html: art });
  for (const [part, url] of Object.entries(PAINTED)) {
    for (const image of film.querySelectorAll('.' + part)) image.setAttribute('href', url);
  }
  // The hub, the pencil and the shadow it throws, which stays on its side of it.
  const turning = film.querySelectorAll<SVGGElement>('.tape-turning');
  const pointer = film.querySelector<SVGGElement>('.tape-pointer')!;
  const ring = film.querySelector<SVGCircleElement>('.tape-progress')!;
  const bands = film.querySelectorAll<SVGPathElement>('.tape-band');
  const strands = film.querySelectorAll<SVGPathElement>('.tape-strand');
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
    for (const part of turning) part.setAttribute('transform', rotation);
    pointer.setAttribute('transform', 'rotate(' + 90 * steps + ')');
    pointer.style.visibility = advance.disabled || drag?.moving ? 'hidden' : 'visible';
    ring.setAttribute('stroke-dasharray', position + ' 4');
    // The slack shrinks from both sides of the guide. The last quarter
    // feeds the remaining loop into the slot and the room is redrawn.
    const slack = 1 - position / 4;
    const spread = 72 + 68 * slack;
    const sag = 62 + 298 * slack;
    // A line along the ribbon, from its outer edge (1) to its inner one (-1): it leaves the shell nearly edge on, shows
    // its width at the bottom, and has turned over once by the time it goes back in.
    const strand = (at: number): [number, number][] => [
      [273 - spread - 6 * at, 62],
      [273 - spread - 74 * slack - 11 * at, sag - 35 * slack + 17 * at],
      [273 + spread + 37 * slack + 3 * at, sag + 35 * slack + 13 * at],
      [273 + spread - 9 * at, 62],
    ];
    const run = ([from, ...rest]: [number, number][], to = 'M') => to + from!.join(' ') + 'C' + rest.map(point => point.join(' ')).join(' ');
    for (const band of bands) band.setAttribute('d', run(strand(1)) + run(strand(-1).reverse(), 'L') + 'Z');
    for (const line of strands) line.setAttribute('d', run(strand(Number(line.dataset.at))));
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
