import { el } from '../engine/dom';
import { line as L } from '../engine/i18n';
import { closeWith } from '../engine/shade';
import { fitPaper, putPaperDown } from './hand-paper';
import './held-thing.css';

/**
 * Something lying in the scene that Hugo picks up to read, in place of a text folded under a triangle. Lying there
 * it shows only its name; pressed, it is held up to the screen over the scene, and put back with a press beside
 * it, Escape or its own button.
 *
 * It stays the <details> it was given, for whoever listens to its `toggle` (the notebook writes its line when it
 * is first opened) or reads its text: everything but the summary moves into a sheet inside it, which is held up
 * while the details is open. Held up, it is as large as the screen allows, whatever the size of the stage.
 *
 * A thing that is a paper of its own (`data-held="paper"` on its details) is held as a paper is (scenes/hand-paper.ts):
 * the paper alone over the dimmed scene, drawn as large as the screen has room for, the way out at the top left,
 * and what is told of it (its `.held-told` lines) at the foot of the screen.
 */
export function pickUp<T extends HTMLDetailsElement>(detail: T): T {
  const summary = detail.querySelector<HTMLElement>(':scope > summary');
  if (!summary || detail.classList.contains('held-thing') || typeof HTMLDialogElement === 'undefined') return detail;
  const body = el('div', { class: 'held-body' });
  body.append(...[...detail.childNodes].filter(node => node !== summary));
  const foot = el('div', { class: 'held-foot' });
  const back = el('button', { class: 'held-back', text: L('Reposer', 'Put it back'), onClick: () => putBack() });
  // Its name is its words: the arrow drawn before them when a paper is held is not read out.
  back.setAttribute('aria-label', back.textContent ?? '');
  const sheet = el('dialog', { class: 'held-sheet' }, [el('h3', { text: summary.textContent ?? '' }), body, foot, back]);
  sheet.setAttribute('aria-label', summary.textContent ?? '');
  detail.append(sheet);
  detail.classList.add('held-thing');
  const paper = () => detail.dataset.held === 'paper';
  const putBack = () => {
    if (paper()) putPaperDown(sheet);
    // Down again the way it came up (held-thing.css, `held-up`).
    else closeWith(sheet, [{ opacity: 0, translate: '0 min(26px, 2.4dvh)', rotate: '-3deg', scale: .94 }], { seconds: .18 });
  };
  const fit = () => { const sheetOfPaper = body.firstElementChild; if (sheetOfPaper instanceof HTMLElement) fitPaper(body, sheetOfPaper); };
  detail.addEventListener('toggle', () => {
    if (detail.open && !sheet.open && detail.isConnected) {
      // A paper is held as a paper: alone on the screen, what is told of it at its foot.
      sheet.classList.toggle('paper-scene', paper());
      body.classList.toggle('paper-stage', paper());
      foot.classList.toggle('paper-foot', paper());
      back.classList.toggle('lived-leave', paper());
      foot.append(...body.querySelectorAll(':scope > .held-told'));
      sheet.showModal();
      // The keyboard starts on the way out, not on the paper's own stage (which scrolls on a low screen).
      if (paper()) back.focus({ preventScroll: true });
      // What has been picked up once no longer calls for it.
      detail.classList.add('held-read');
      if (paper()) {
        fit();
        window.addEventListener('resize', fit);
      }
    } else if (!detail.open && sheet.open) sheet.close();
  });
  sheet.addEventListener('close', () => {
    window.removeEventListener('resize', fit);
    detail.open = false;
    if (detail.isConnected) summary.focus({ preventScroll: true });
  });
  // A press beside the sheet puts it back; beside a paper, that is anywhere that is not the paper.
  sheet.addEventListener('click', event => {
    const on = event.target as Element;
    if (on === sheet || (paper() && !on.closest('.held-body > *, button, a'))) putBack();
  });
  sheet.addEventListener('cancel', event => {
    event.preventDefault();
    putBack();
  });
  // The keys of the scene behind are not for what is held.
  sheet.addEventListener('keydown', event => event.stopPropagation());
  return detail;
}

/** Everything folded under `root` becomes something to pick up. */
export function pickUpAll(root: ParentNode) {
  for (const detail of root.querySelectorAll('details')) pickUp(detail);
}
