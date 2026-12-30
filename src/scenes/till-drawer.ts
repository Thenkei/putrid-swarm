import { bookRead, canStrayGauge, gaugeMinutes, hullPocketed } from '../core/shell-trail';
import { shellsOf } from '../core/shells';
import type { App } from '../engine/app';
import { warmPictures } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, line as L, S } from '../engine/i18n';
import type { Reveal } from './scavenge';
import { openCashBook } from './shell-trail';
import greenUrl from '../assets/till-box-12.webp';
import emptiedUrl from '../assets/till-box-12-empty.webp';
import redUrl from '../assets/till-box-16.webp';
import roundUrl from '../assets/till-round.webp';
import print from './till-carton.svg?raw';
import './till-drawer.css';

function carton(gauge: 12 | 16, painted: string) {
  const box = el('span', { class: 'till-carton', data: { gauge: String(gauge) }, html: print });
  box.querySelector('image')!.setAttribute('href', painted);
  box.querySelector('.carton-number')!.textContent = String(gauge);
  box.setAttribute('aria-hidden', 'true');
  return box;
}

/** The till is already caught. The book can still be read without paying for
 * another attempt. The shells stay in the drawer until the player takes them. */
export function gaugeReveal(app: App, stray: () => void, found: () => number): Reveal {
  void warmPictures([redUrl, greenUrl, emptiedUrl, roundUrl]);
  return ({ board, brief, status, button, turn, restored, markFound, lost }) => {
    const s = S().shellTrail.gauge;
    const title = el('h3', { text: s.title });
    title.tabIndex = -1;
    const words = el('p', { class: 'salvage-clue' });
    const clues = el('div', { class: 'till-clues' });
    brief.replaceChildren(title, words);
    board.before(clues);
    board.classList.add('till-drawer');

    const book = el('button', { class: 'till-book', onClick: () => {
      openCashBook(app, () => {
        if (!board.isConnected) return;
        showClue();
        book.focus({ preventScroll: true });
      });
    } });
    book.setAttribute('aria-haspopup', 'dialog');
    const showClue = () => {
      const state = app.state!;
      const read = bookRead(state);
      book.textContent = read ? s.read : s.check;
      // Either clue is enough. Never show the sales entry before the book was opened.
      const clue = hullPocketed(state) ? el('span', { class: 'till-hull', text: s.pocket })
        : read ? el('span', { class: 'till-entry', text: S().shellTrail.book.lines[2]! }) : null;
      clues.replaceChildren(...(clue ? [clue, book] : [book]));
    };

    const showFind = () => {
      const shells = found();
      const state = app.state!;
      const stock = shellsOf(state) + (state.outing?.shells ?? 0);
      if (!restored) audio.play('ready');
      board.dataset.stage = 'found';
      title.textContent = s.found;
      words.textContent = fmt(s.right, { n: shells });
      clues.replaceChildren();
      status.classList.remove('fumbling');
      status.textContent = fmt(s.returned, { n: stock + shells });
      const rounds = el('span', { class: 'till-rounds' }, Array.from({ length: shells }, () => el('i')));
      rounds.setAttribute('aria-hidden', 'true');
      const take = button(s.take);
      board.replaceChildren(el('div', { class: 'till-found' }, [carton(12, emptiedUrl), rounds]), take);
      take.focus();
    };

    const showDrawer = (lost?: number) => {
      const state = app.state!;
      const both = canStrayGauge(state);
      const minutes = lost ?? gaugeMinutes(state);
      board.dataset.stage = both ? 'choose' : 'retry';
      words.textContent = both ? s.choose : lost === undefined ? s.left : s.wrong;
      status.classList.toggle('fumbling', lost !== undefined && lost > 0);
      status.textContent = minutes ? fmt(both ? s.risk : s.lost, { n: minutes }) : s.spare;
      const green = button(s.green, () => {
        markFound();
        turn(showFind);
      });
      green.prepend(carton(12, greenUrl));
      green.setAttribute('aria-description', L('Calibre 12', '12 gauge'));
      const red = both ? button(s.red, () => {
        const price = gaugeMinutes(app.state!);
        stray();
        audio.play('deny');
        turn(() => showDrawer(price));
      }) : el('span', { class: 'till-rejected' });
      red.prepend(carton(16, redUrl));
      if (both) red.setAttribute('aria-description', L('Calibre 16', '16 gauge'));
      else red.setAttribute('aria-hidden', 'true');
      const drawer = el('div', { class: 'salvage-choice' }, [red, green]);
      // Opening the drawer under a stationary cursor must not suggest a colour.
      drawer.addEventListener('pointermove', event => {
        drawer.classList.toggle('aiming', event.pointerType !== 'touch');
      });
      drawer.setAttribute('role', 'group');
      drawer.setAttribute('aria-label', both ? s.text : s.left);
      board.replaceChildren(drawer);
      showClue();
      // The key used to catch the drawer must not pick a colour on repeat.
      if (both) title.focus();
      else green.focus();
    };
    if (restored) showFind();
    else showDrawer(lost);
  };
}
