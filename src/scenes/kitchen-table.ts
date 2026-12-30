import { clockLabel } from '../core/game';
import { kitchenWork, RIG_STEPS, strayHours } from '../core/stove';
import type { GameState } from '../core/types';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { durationLabel, line as L } from '../engine/i18n';
import { closeSoftly } from '../engine/shade';
import { papers, story } from './find-notes';
import { enlargeable } from './notebook-print';
import './kitchen-table.css';

type Work = NonNullable<ReturnType<typeof kitchenWork>>;

function prints() {
  return papers.menu.map(url => {
    const print = el('img');
    print.alt = '';
    print.src = url;
    return print;
  });
}

/** The papers are laid side by side, with the original scale and lettering
 * available in the loupe. Nothing here changes the gesture underneath. */
function readPapers(host: HTMLDialogElement, state: GameState, work: Work, origin: HTMLElement) {
  const title = L('Les papiers du snack', 'Papers from the snack counter');
  const words = story('menu');
  const back = el('button', { class: 'lived-leave', text: L('Revenir à la cuisine', 'Back to the kitchen'), onClick: () => closeSoftly(dialog) });
  const sheets = prints().map((print, index) => {
    const label = index ? L('Dessin du cuistot', 'Cook’s drawing') : L('Page de magazine', 'Magazine page');
    print.alt = index ? words.clue : words.other;
    const figure = el('figure', {}, [print]);
    enlargeable(figure, label, undefined, '‹ Table');
    return figure;
  });
  const spent = strayHours(state);
  const timing = work.porch ? L('Tout est prêt. Reste à la sortir avant la nuit.', 'All done. Get it onto the porch before dark.')
    : work.canFinish ? L('Au plus tôt, j’aurai fini à ', 'Earliest finish at ') + clockLabel(state.hoursLeft - work.left) + '.'
    : L('Pas assez de jour pour finir. Le travail fait reste en place.', 'Too late to finish. The work I’ve done will keep.');
  const dialog = el('dialog', { class: 'kitchen-table' }, [
    el('header', {}, [back, el('h2', { text: title })]),
    el('div', { class: 'table-cloth' }, sheets),
    el('footer', {}, [
      el('strong', { text: timing }),
      spent ? el('span', { text: L('Fausses pistes · ', 'False leads · ') + durationLabel(spent) }) : null,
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

/** The original table stays inspectable. The same two pages can also be
 * consulted from the clock while the table is out of frame. */
export function setKitchenTable(dialog: HTMLDialogElement, painting: HTMLElement, state: GameState) {
  dialog.querySelector('.kitchen-progress')?.remove();
  const work = kitchenWork(state);
  dialog.classList.toggle('room-work', !!work);
  if (!work) return;
  const title = L('Revoir les papiers', 'Check the papers');
  const make = (name: string) => {
    const button: HTMLButtonElement = el('button', {
      class: name, onClick: () => readPapers(dialog, state, work, button),
    }, [el('span', { class: 'paper-pair' }, prints())]);
    button.setAttribute('aria-haspopup', 'dialog');
    return button;
  };
  const pair = make('kitchen-pages');
  pair.setAttribute('aria-label', L('Relire les papiers sur la table', 'Reread the papers on the table'));
  painting.append(pair);

  const strip = make('kitchen-progress work-progress');
  const marks = el('span', { class: 'kitchen-marks' }, RIG_STEPS.map((_, i) => el('i', { class: i < work.done ? 'checked' : '' })));
  marks.setAttribute('aria-hidden', 'true');
  const balance = work.porch ? L('Prête à sortir · sans délai', 'Ready for the porch · no time cost')
    : work.canFinish ? L('Reste ', 'Still needed · ') + durationLabel(work.left) + ' minimum'
    : L('Il manque ', 'Short by ') + durationLabel(work.left - state.hoursLeft);
  strip.dataset.stage = work.porch ? 'ready' : work.canFinish ? 'on-time' : 'short';
  strip.append(el('span', { class: 'work-read', text: title }), marks, el('b', { text: balance }));
  strip.setAttribute('aria-label', [title, work.done + '/' + RIG_STEPS.length, balance].join(' · '));
  dialog.append(strip);
}
