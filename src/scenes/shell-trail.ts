// The shells' trail, in the scenes (core/shell-trail.ts): the hulls in the corridor, read at dawn or from the yard;
// the sales book on the hardware shop's counter, written over the blank register page; and the two boxes the till's
// drawer shows before its lot is taken. Nothing here is painted: every word is laid by the code.

import registerArt from '../assets/police-register.webp';
import { bookRead, bookReadable, bookShowsHugoLine, canStrayGauge, hullCount, hullPocketed, hullsWaiting, pocketHull, readBook } from '../core/shell-trail';
import type { GameState } from '../core/types';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, line as L, S } from '../engine/i18n';
import { say } from '../engine/voice';
import { platePoint } from './common';
import type { Reveal } from './scavenge';
import { paperDialog } from './seal-rack';
import './seal-rack.css';

/** What lies on the corridor floor this morning: last night's count, one alone, or only « some » left from an earlier night. */
export function hullWords(state: Pick<GameState, 'lastNight'>): string {
  const s = S().shellTrail.hull;
  const n = hullCount(state);
  return `${n > 1 ? fmt(s.many, { n }) : n === 1 ? s.one : s.some} ${s.box}`;
}

/**
 * « Douilles dans le couloir »: a sheet of the dawn report, or something lying at the front door in the yard, the
 * same either way. It waits; nothing is lost by leaving it shut. Pocketing a hull is what writes the notebook and gives the map
 * its lead, and Hugo says his one line then.
 */
export function hullSheet(app: App, cls: string): HTMLDetailsElement | null {
  const state = app.state;
  if (!state || !hullsWaiting(state)) return null;
  const s = S().shellTrail.hull;
  void audio.prepareSample('vo_shells_hull');
  const pocketed = el('p', { class: 'hull-pocketed', text: s.pocketed });
  pocketed.tabIndex = -1;
  const pocket = el('button', { class: 'btn', text: s.pocket, onClick: () => {
    const next = pocketHull(app.state!);
    if (next === app.state) return;
    app.state = next;
    app.save();
    audio.play('click');
    pocket.replaceWith(pocketed);
    // Held up to the screen, the sheet is in front of the subtitle band: his line is written on it as well.
    if (pocketed.closest('dialog[open]')) pocketed.after(el('p', { class: 'hull-said', text: L('«\u00a0', '“') + S().voice.vo_shells_hull + L('\u00a0»', '”') }));
    pocketed.focus({ preventScroll: true });
    say('vo_shells_hull', { interrupt: true });
  } });
  return el('details', { class: cls, data: { hull: 'waiting' } }, [el('summary', { text: s.title }), el('p', { text: hullWords(state) }), pocket]);
}

/**
 * Where the book lies on the hardware shop's plate: the flat of the counter, in front of the till. The plate has no
 * book painted on it: the open page (the same picture that is held to be read) is laid there, small and turned to
 * the worktop's plane.
 */
const BOOK_AT = { x: .2977, y: .5516 };

/** The sales book on the counter, free to read like the register at the station. Null when the place is not the hardware shop. */
export function cashBookSpot(app: App, plate: string, open: () => void): HTMLElement | null {
  if (!app.state || !bookReadable(app.state)) return null;
  const s = S().shellTrail.book;
  const p = platePoint(plate, BOOK_AT.x, BOOK_AT.y);
  return el('button', { class: 'spot seal-spot', data: { seal: 'book' }, style: { left: `${p.x}px`, top: `${p.y}px` }, title: s.free, onClick: open }, [
    el('span', { class: 'ring', text: '?' }),
    el('span', { class: 'tag' }, [s.name, el('small', { text: s.free })]),
  ]);
}

/** The book as it lies on the counter, under the dusk the canvas lays over the room (`veil`, 0 by day). Null as the spot is. */
export function cashBookLying(app: App, plate: string, veil: number): HTMLElement | null {
  if (!app.state || !bookReadable(app.state)) return null;
  const p = platePoint(plate, BOOK_AT.x, BOOK_AT.y);
  const book = el('span', { class: 'cash-book-lying', style: { left: `${p.x}px`, top: `${p.y}px`, backgroundImage: `url("${registerArt}")` } });
  book.setAttribute('aria-hidden', 'true');
  if (veil > 0) book.style.setProperty('--veil', veil.toFixed(3));
  return book;
}

/** The open page: three sales in the shopkeeper's hand, and Hugo's own line once he has come back after taking the box. */
export function cashBookPaper(state: Pick<GameState, 'flags' | 'locations'>): HTMLElement {
  const s = S().shellTrail.book;
  const paper = el('figure', { class: 'seal-paper seal-register cash-book' }, [
    el('h3', { text: s.name }),
    el('ol', {}, [
      ...s.lines.map(text => el('li', { text })),
      bookShowsHugoLine(state) ? el('li', { class: 'seal-register-late', data: { entry: 'hugo' }, text: s.hugo }) : null,
    ]),
  ]);
  paper.style.backgroundImage = `url("${registerArt}")`;
  return paper;
}

/** Reading the book spends no daylight. At the first reading Hugo says his line, written at the foot of the screen: the subtitle band is behind the paper. */
export function openCashBook(app: App, closed: () => void): void {
  const state = app.state;
  if (!state || !bookReadable(state)) return;
  const first = !bookRead(state);
  if (first) {
    app.state = readBook(state);
    app.save();
  }
  audio.play('letter_fold', .6);
  const said = first ? el('p', { class: 'paper-said cash-book-said', text: L('« ', '“') + S().voice.vo_shells_credit + L(' »', '”') }) : null;
  const { dialog } = paperDialog(app, S().shellTrail.book.name, cashBookPaper(app.state!), said ? [said] : [], closed);
  if (first) void audio.prepareSample('vo_shells_credit').then(() => {
    if (dialog.isConnected && dialog.open) say('vo_shells_credit', { interrupt: true, subtitle: false });
  });
}

/**
 * The till's drawer, open for the second time: two boxes, and it will not stay open for both. The red ones are
 * offered once (`stray` performs it and answers with the minutes it took); the green ones lead to what the search
 * found, counted by `found` at that moment, then to the lot.
 */
export function gaugeReveal(state: Pick<GameState, 'flags'>, stray: () => void, found: () => number): Reveal {
  const s = S().shellTrail.gauge;
  const right = (): Reveal => ({ lines: [fmt(s.right, { n: found() })], take: s.take });
  return {
    title: s.title,
    lines: [s.text, ...(hullPocketed(state) ? [s.pocket] : [])],
    take: s.green,
    then: right,
    ...(canStrayGauge(state) && { stray: { label: s.red, pick: () => {
      stray();
      return { lines: [s.wrong], take: s.green, sound: 'deny' as const, then: right };
    } } }),
  };
}
