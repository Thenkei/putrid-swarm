// From one thing said to the next. A meeting is told anew at every answer (encounter.ts) and its foot is never twice
// the same height, so whoever stands on it would jump along with it. They are carried from where they were instead,
// while the words that have changed come in. What has not changed does not move.

import { calmMotion } from '../engine/motion';

// Set down as well as picked up: gone at full speed, they had left their place in one picture.
const CARRIED: KeyframeAnimationOptions = { duration: 240, easing: 'cubic-bezier(.4, 0, .2, 1)' };
const SAID: KeyframeAnimationOptions = { duration: 200, easing: 'ease-out' };
/** Words come in from a whisper, as on a sheet told anew (sheet-turn.ts): from nothing, the foot blinked empty. */
const FAINT = .3;
const STRUCK_MS = 260;

/** Where the foot of the scene and whoever stands on it were last seen, and what was being said. */
export interface Standing {
  readonly foot: DOMRect;
  readonly figure: DOMRect | null;
  readonly said: ReadonlySet<string>;
}

const footOf = (card: HTMLElement): HTMLElement | null => card.querySelector('.body');
const figureOf = (card: HTMLElement): HTMLElement | null => card.querySelector('.meeting-figure');
const linesOf = (card: HTMLElement): HTMLElement[] => [...card.querySelectorAll<HTMLElement>('.body > :not(.meeting-words), .meeting-words > *')];
const wordsOf = (line: HTMLElement): string => `${line.className}|${line.textContent ?? ''}`;

/** Null when nothing of it is on screen. */
export function standing(card: HTMLElement): Standing | null {
  const foot = footOf(card)?.getBoundingClientRect(), figure = figureOf(card)?.getBoundingClientRect();
  if (!foot?.width) return null;
  // No figure is drawn beside the words on a small screen.
  return { foot, figure: figure?.width ? figure : null, said: new Set(linesOf(card).map(wordsOf)) };
}

/** Takes the new card from where the last one stood to its own place. */
export function carryOn(from: Standing, card: HTMLElement): void {
  const foot = footOf(card), figure = figureOf(card), now = standing(card);
  if (calmMotion() || !foot || !now) return;
  // The stage is drawn at the size of the window: what is measured on screen is not what is asked of the styles.
  const drawn = now.foot.width / foot.offsetWidth;
  const rise = (from.foot.top - now.foot.top) / drawn;
  if (Math.abs(rise) > 1) foot.animate([{ translate: `0 ${rise}px` }, { translate: '0 0' }], CARRIED);
  if (figure && from.figure && now.figure) {
    const [x = 0, y = 0] = getComputedStyle(figure).transformOrigin.split(' ').map(parseFloat);
    const across = x / figure.offsetWidth, down = y / figure.offsetHeight;
    const size = from.figure.height / now.figure.height;
    const dx = (from.figure.left + from.figure.width * across - now.figure.left - now.figure.width * across) / drawn;
    const dy = (from.figure.top + from.figure.height * down - now.figure.top - now.figure.height * down) / drawn;
    figure.animate([{ translate: `${dx}px ${dy}px`, scale: String(size) }, { translate: '0 0', scale: '1' }], CARRIED);
  }
  for (const line of linesOf(card)) {
    if (!from.said.has(wordsOf(line))) line.animate([{ opacity: FAINT, translate: '0 7px' }, { opacity: 1, translate: '0 0' }], SAID);
  }
}

/** Over the last one, which is on its way out: they do not share a layout, so nothing is carried. */
export function comeIn(modal: HTMLElement): void {
  if (!calmMotion()) modal.animate([{ opacity: 0 }, { opacity: 1 }], SAID);
}

/** The place itself is knocked, once for each blow taken. A little larger meanwhile, so that its edges never show. */
export function knockPlace(place: HTMLElement, blows: number): void {
  if (calmMotion()) return;
  place.animate([
    { translate: '0 0', scale: '1' },
    { translate: '-10px 6px', scale: '1.02', offset: .14 },
    { translate: '6px -3px', scale: '1.014', offset: .4 },
    { translate: '-2px 1px', scale: '1.006', offset: .68 },
    { translate: '0 0', scale: '1' },
  ], { duration: STRUCK_MS, iterations: blows, easing: 'ease-out' });
}

/** When each blow of an exchange lands, in milliseconds. */
export const blowTimes = (blows: number): readonly number[] => Array.from({ length: blows }, (_, i) => i * STRUCK_MS);
