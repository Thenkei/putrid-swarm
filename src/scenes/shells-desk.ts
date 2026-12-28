// The shotgun's count on the desk's top bar, beside the house: plain, then a calm amber when few are left,
// the last one marked, and none. Presentation only: the count is the simulation's (core/night.ts).

import { shellStage, type ShellStage } from '../core/shells';
import { el } from '../engine/dom';
import { S } from '../engine/i18n';
import { shellChip } from './common';

export class ShellCounter {
  readonly root: HTMLElement;
  private readonly mark = el('span', { class: 'shells-mark' });
  private readonly chip: HTMLElement;
  private readonly count = el('span', { class: 'shells-count' });
  private shown: string | null = null;

  constructor() {
    this.chip = shellChip('');
    this.chip.append(this.count);
    this.root = el('span', { class: 'cell shells-cell', title: S().shells.desk }, [this.chip, this.mark]);
  }

  sync(shells: number): void {
    const count = Number.isFinite(shells) ? Math.max(0, shells) : 0;
    const stage: ShellStage = shellStage(count);
    const signature = `${count}:${stage}`;
    if (this.shown === signature) return;
    this.shown = signature;
    this.root.className = `cell shells-cell ${stage}`;
    this.root.dataset['stage'] = stage;
    this.count.textContent = String(count);
    this.mark.textContent = stage === 'last' ? S().shells.last : stage === 'empty' ? S().shells.empty : '';
    this.mark.hidden = stage !== 'last' && stage !== 'empty';
  }
}
