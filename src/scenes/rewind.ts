import { keepBeatsSeen } from '../core/beats';
import { keepBoltsShot } from '../core/crossbow-night';
import { keepHerdLines } from '../core/crossing';
import { keepEbbHeard } from '../core/ebb-lines';
import { epicFlag, markEpic } from '../core/epics';
import { clockLabel } from '../core/game';
import { journalAfterRetry } from '../core/journal';
import type { GameState } from '../core/types';
import type { App, Scene } from '../engine/app';
import { audio } from '../engine/audio';
import { dayOf, type Checkpoint } from '../engine/campaign-storage';
import { el } from '../engine/dom';
import { S, line as L } from '../engine/i18n';
import { hush } from '../engine/voice';
import { drawPlate } from './common';
import { goEnd, goTitle, resumeGame } from './flow';
import './rewind.css';

export const rewindLabel = () => L('Remonter le temps', 'Rewind');

export function replayState(point: Checkpoint, current: GameState): GameState {
  const snapshot = journalAfterRetry(point.state, current);
  if (point.moment !== 'night' || snapshot.day !== current.day) return snapshot;
  // Same rules as the direct night retry. A previous day belongs to a different timeline.
  const evening = keepHerdLines(keepEbbHeard(keepBeatsSeen(keepBoltsShot(snapshot, current), current), current), current);
  return epicFlag(current, 'spent') ? markEpic(evening, 'spent') : evening;
}

function label(point: Checkpoint): string {
  switch (point.moment) {
    case 'chapter': return L('Aux premières lueurs', 'First light');
    case 'morning': return L('Dans la cour', 'Back in the yard');
    case 'outing': return L('Avant la dernière sortie', 'Before the last outing');
    case 'night': return L('À la tombée de la nuit', 'At dusk');
  }
}

export class RewindScene implements Scene {
  private selected: Checkpoint | undefined;
  constructor(private readonly app: App, private readonly current: GameState, private readonly fromEnd = false) {}

  enter(): void { hush(); this.show(); }

  private back(): void {
    if (this.selected) this.show();
    else if (this.fromEnd) goEnd(this.app);
    else goTitle(this.app);
  }

  private show(pick?: Checkpoint): void {
    const previous = this.selected;
    this.selected = pick;
    const page = el('section', { class: 'rewind-sheet' }, [
      el('h1', { text: rewindLabel() }),
      el('p', { text: pick
        ? L('La suite de cette partie sera remplacée. Tes notes et les fins découvertes restent.', 'Later progress will be replaced. Your notes and discovered endings stay.')
        : L('Sauvegardes automatiques des deux derniers jours.', 'Autosaves from the last two days.') }),
    ]);
    const list = el('div', { class: 'rewind-list' });
    let returnTo: HTMLButtonElement | undefined;
    for (const point of pick ? [pick] : this.app.history(this.current)) {
      const hour = point.moment === 'chapter' ? L('Aube', 'Dawn') : clockLabel(point.state.hoursLeft);
      const row = el('button', { disabled: !!pick, onClick: () => { audio.play('click'); this.show(point); } }, [
        el('b', { text: L('Jour ', 'Day ') + dayOf(point) }),
        el('time', { text: hour }), el('span', { text: label(point) }),
      ]);
      list.append(row);
      if (point === previous) returnTo = row;
    }
    const back = el('button', { class: 'btn', text: S().title.back, onClick: () => this.back() });
    page.append(list, el('div', { class: 'row' }, [back, pick && el('button', {
      class: 'btn btn-primary', text: L('Repartir d’ici', 'Resume from here'),
      onClick: () => {
        const state = replayState(pick, this.current);
        this.app.rewind(pick, state);
        resumeGame(this.app, state);
      },
    })]));
    this.app.ui.replaceChildren(el('div', { class: 'rewind' }, [page]));
    (pick ? back : returnTo ?? list.querySelector('button'))?.focus();
  }

  onKeyDown(code: string): void { if (code === 'Escape') this.back(); }
  update(): void {}
  render(ctx: CanvasRenderingContext2D): void { drawPlate(ctx, 'plate_map'); }
}
