// From one stop of the road to the next. A page is written anew at every choice (escape.ts) and used to replace the last
// one in a single frame: another place, another light, another sheet. The place that is left now goes over the one that
// comes, and the sheet only turns to its new words (sheet-turn.ts).

import { DISSOLVE, STAGE_H, STAGE_W, type App } from '../engine/app';
import { el } from '../engine/dom';
import { calmMotion } from '../engine/motion';
import { toldSheet, turnSheet, type ToldSheet } from './sheet-turn';

/** At some stops the place is painted by the style sheet, on the page itself, over what the stage shows. */
const PAINTED = ['backgroundColor', 'backgroundImage', 'backgroundPosition', 'backgroundRepeat', 'backgroundSize'] as const;

/** A page about to be replaced, read while it is still on screen. */
export interface LeftPage {
  readonly stop: string;
  readonly sheet: HTMLElement;
  /** Null while a film plays: the sheet is away. */
  readonly told: ToldSheet | null;
  readonly painted: Readonly<Partial<Record<typeof PAINTED[number], string>>>;
  /** A narrow window slides the stage aside, by its own measure at each stop (escape.css): in widths of the stage. */
  readonly aside: number;
  /** What was lit on the painting. */
  readonly things: SVGElement | null;
}

const sheetOf = (page: HTMLElement): HTMLElement | null => page.querySelector<HTMLElement>(':scope > .escape-page');

/** Null when nothing is to move. */
export function leavePage(app: App, page: HTMLElement): LeftPage | null {
  const sheet = sheetOf(page);
  if (calmMotion() || !sheet) return null;
  const style = getComputedStyle(page);
  return {
    stop: page.dataset['stop'] ?? '',
    sheet,
    told: sheet.hidden ? null : toldSheet(sheet),
    painted: Object.fromEntries(PAINTED.map(name => [name, style[name]])),
    aside: new DOMMatrix(getComputedStyle(app.canvas).transform).e / (app.canvas.offsetWidth || 1),
    things: page.querySelector<SVGElement>(':scope > .escape-things'),
  };
}

/** Called once the new page is in place, its film started if it opens on one. */
export function turnPage(app: App, left: LeftPage, page: HTMLElement): void {
  const sheet = sheetOf(page);
  if (!sheet) return;
  if (left.stop !== page.dataset['stop']) {
    // On the page rather than on the stage (App.dissolve): the place that comes may be painted on the page as well.
    const stage = app.picture({ x: 0, y: 0, w: STAGE_W, h: STAGE_H }), over = el('div');
    Object.assign(over.style, left.painted);
    if (stage) stage.style.translate = `${left.aside * 100}% 0`;
    const place = el('div', { class: 'escape-left', data: { stop: left.stop } }, [stage, over]);
    place.inert = true;
    if (sheet.hidden && left.told) {
      // A film opens without the sheet, which goes with the place it spoke of. Its choices are no longer any.
      for (const choice of left.sheet.querySelectorAll('[data-move]')) choice.removeAttribute('data-move');
      place.append(left.sheet);
    }
    page.prepend(place);
    const goes = place.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DISSOLVE * 1000, easing: 'ease-in-out', fill: 'forwards' });
    goes.onfinish = goes.oncancel = () => place.remove();
  } else if (left.things) {
    // The same place, once the thing in the hand has been looked at: it goes out rather than off.
    const { things } = left;
    for (const hand of things.querySelectorAll('.escape-hand')) hand.remove();
    page.prepend(things);
    const goes = things.animate({ opacity: [1, 0] }, { duration: 250, easing: 'ease-out', fill: 'forwards' });
    goes.onfinish = goes.oncancel = () => things.remove();
  }
  if (!sheet.hidden && left.told) turnSheet(left.told, sheet);
}

/** The sheet comes back once a film is over. */
export function layDown(sheet: HTMLElement): void {
  if (calmMotion()) return;
  sheet.animate([{ opacity: 0, translate: '22px 0' }, { opacity: 1, translate: '0 0' }], { duration: 320, easing: 'cubic-bezier(.16, 1, .3, 1)' });
}
