import { weekdayOf } from '../core/calendar';
import { chapterWaiting } from '../core/chapters';
import { boltsLeft, hasCrossbow } from '../core/crossbow';
import { HOUSE_MAX_HP } from '../core/data/devices';
import { epicFlag } from '../core/epics';
import { clockLabel } from '../core/game';
import { shellsOf } from '../core/shells';
import type { GameState } from '../core/types';
import type { App, Scene } from '../engine/app';
import { audio } from '../engine/audio';
import { dayOf, type Checkpoint } from '../engine/campaign-storage';
import { el } from '../engine/dom';
import { S, fmt, line as L } from '../engine/i18n';
import { hush } from '../engine/voice';
import { printView } from '../render/night-tracks';
import { prepareWorld } from '../render/world';
import { drawYardPicture } from '../render/yard-picture';
import { drawPlate, inventoryBar, oneArmed } from './common';
import { replayState } from './day-retry';
import { goTitle, resumeGame } from './flow';
import './rewind.css';

export const rewindLabel = () => L('Remonter le temps', 'Rewind');

function label(point: Checkpoint): string {
  switch (point.moment) {
    case 'chapter': {
      const chapter = chapterWaiting(point.state);
      return chapter ? S().chapter[chapter].go : L('Aux premières lueurs', 'First light');
    }
    case 'morning': return L('Dans la cour', 'Back in the yard');
    case 'outing': return point.destination
      ? L('Avant le départ · ', 'Before leaving · ') + S().location[point.destination].name
      : L('Avant la dernière sortie', 'Before the last outing');
    case 'night': return L('À la tombée de la nuit', 'At dusk');
  }
}

function hour(point: Checkpoint) {
  return point.moment === 'chapter' ? L('Aube', 'Dawn') : clockLabel(point.state.hoursLeft);
}

function date(point: Checkpoint) {
  const n = dayOf(point);
  return fmt(S().day.day, { n, weekday: S().weekday[weekdayOf(n)] });
}

/** Paint from the state that would actually be restored, without taking space in the save. */
function preview(point: Checkpoint, state: GameState) {
  const view = printView(0);
  const picture = el('canvas');
  picture.width = view.w;
  picture.height = view.h;
  const ctx = picture.getContext('2d')!;
  const chapter = point.moment === 'chapter' && chapterWaiting(state);
  if (chapter) drawPlate(ctx, 'plate_' + chapter, { oneArmed: oneArmed(state) });
  else {
    prepareWorld(view);
    drawYardPicture(ctx, view, state);
  }
  const devices = state.yard.devices.filter(d => !d.broken).length;
  const fields = [
    S().day.house + ' ' + Math.ceil(state.yard.houseHp) + '/' + HOUSE_MAX_HP,
    fmt(L('{n} {n:défense en état|défenses en état}', '{n} working {n:defense|defenses}'), { n: devices }),
  ];
  if (hasCrossbow(state)) fields.push(fmt(L('{n} {n:carreau|carreaux}', '{n} {n:bolt|bolts}'), { n: boltsLeft(state) }));
  if (epicFlag(state, 'moped')) fields.push(epicFlag(state, 'spent')
    ? L('Mob utilisée', 'Moped spent') : L('Mob prête', 'Moped ready'));
  if (oneArmed(state)) fields.push(S().day.oneArm);
  const stock = inventoryBar(state.inventory, shellsOf(state));
  stock.setAttribute('aria-label', L('Réserves au refuge', 'Stock at home'));
  return el('figure', { class: 'rewind-print', data: { moment: point.moment } }, [
    el('div', { class: 'rewind-photo' }, [picture, el('time', { text: date(point) + ' · ' + hour(point) })]),
    el('figcaption', {}, [
      el('strong', { text: label(point) }),
      el('div', { class: 'rewind-state' }, fields.map(text => el('span', { text }))),
      stock,
    ]),
  ]);
}

/** Keep the live score, the photos and the scroll position behind the dialog.
 * The only write is the explicit confirmation, using the exact state on display. */
export function openRewind(app: App, current: GameState, onCancel?: () => void): void {
  const points = app.history(current);
  if (!points.length) { onCancel?.(); return; }
  const dialog = el('dialog', { class: 'rewind' });
  const title = el('h1', { text: rewindLabel() });
  dialog.setAttribute('aria-label', rewindLabel());
  const list = el('div', { class: 'rewind-list' });
  const photo = el('div', { class: 'rewind-preview' });
  const warning = el('div', { class: 'rewind-warning' });
  warning.id = 'rewind-warning';
  warning.hidden = true;
  const counter = el('span', { class: 'rewind-count' });
  const back = el('button', { class: 'btn', text: S().title.back, onClick: cancel });
  const accept = el('button', { class: 'btn btn-primary', text: L('Repartir d’ici', 'Resume from here'),
    onClick: () => {
      if (!confirming) return;
      const { point, state } = choices[active]!;
      dialog.close('resume');
      app.rewind(point, state);
      resumeGame(app, state);
    },
  });
  accept.hidden = true;
  const hint = el('span', { text: L('Sauvegardes des deux derniers jours', 'Autosaves from the last two days') });
  const sheet = el('section', { class: 'rewind-sheet' }, [
    el('header', {}, [title, counter]),
    list, warning, photo,
    el('footer', {}, [back, hint, accept]),
  ]);
  let active = -1;
  let confirming = false;
  const choices = points.map((point, index) => {
    const row = el('button', { data: { moment: point.moment, day: String(dayOf(point)) }, onClick: () => select(index) }, [
      el('b', { text: date(point) }), el('time', { text: hour(point) }), el('span', { text: label(point) }),
    ]);
    row.addEventListener('focus', () => show(index));
    row.addEventListener('pointermove', event => {
      // Pressing Enter must choose the moment shown, even just after hovering with the mouse.
      if (event.pointerType === 'mouse' && document.activeElement !== row) row.focus({ preventScroll: true });
    });
    row.addEventListener('keydown', event => {
      const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1
        : event.key === 'Home' ? 0 : event.key === 'End' ? points.length - 1 : null;
      if (next === null) return;
      event.preventDefault();
      choices[next]?.row.focus();
    });
    list.append(row);
    return { point, row, state: replayState(point, current) };
  });

  function show(index: number) {
    if (active === index || confirming) return;
    active = index;
    const { state, point } = choices[index]!;
    choices.forEach(({ row }, i) => row.setAttribute('aria-current', String(i === index)));
    counter.textContent = (index + 1) + ' / ' + choices.length;
    photo.replaceChildren(preview(point, state));
  }

  function select(index: number) {
    show(index);
    audio.play('click');
    confirming = true;
    const point = points[index]!;
    warning.replaceChildren(
      el('h2', { text: L('Revenir à ce moment ?', 'Return to this moment?') }),
      el('strong', { text: date(point) + ' · ' + hour(point) }),
      el('p', { text: L('La suite de cette partie sera remplacée. Tes notes et les fins découvertes restent.',
        'Later progress will be replaced. Your notes and discovered endings stay.') }),
    );
    if (index > 0) warning.append(el('p', { class: 'rewind-erased', text: fmt(L(
      '{n} {n:point de reprise plus récent sera effacé|points de reprise plus récents seront effacés}.',
      '{n} newer {n:checkpoint will be removed|checkpoints will be removed}.'), { n: index }) }));
    list.hidden = hint.hidden = true;
    warning.hidden = accept.hidden = false;
    warning.scrollTop = 0;
    back.setAttribute('aria-describedby', warning.id);
    back.focus({ preventScroll: true });
  }

  function cancel() {
    if (!confirming) { dialog.close(); return; }
    confirming = false;
    list.hidden = hint.hidden = false;
    back.removeAttribute('aria-describedby');
    warning.hidden = accept.hidden = true;
    choices[active]!.row.focus();
  }

  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('cancel', event => { event.preventDefault(); cancel(); });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (dialog.returnValue !== 'resume') onCancel?.();
  });
  dialog.append(sheet);
  app.ui.append(dialog);
  dialog.showModal();
  choices[0]!.row.focus();
}

/** The title can still be loading the yard when the player opens the list.
 * Wait for its art through the same transition as Continue. */
export class RewindScene implements Scene {
  constructor(private readonly app: App, private readonly current: GameState) {}
  enter(): void { hush(); openRewind(this.app, this.current, () => goTitle(this.app)); }
  update(): void {}
  render(ctx: CanvasRenderingContext2D): void { drawPlate(ctx, 'plate_map'); }
}
