import { choiceRow, el } from '../engine/dom';
import { liftShade } from '../engine/shade';
import { S } from '../engine/i18n';
import type { App } from '../engine/app';
import { notebookButton } from './field-notebook';

interface PauseChoice { title: string; note: string; resume: string; summary?: HTMLElement }

export class PauseMenu {
  private previousFocus: HTMLElement | null = null;
  private blocked: HTMLElement[] = [];
  private waiting: AbortController | null = null;

  constructor(private readonly app: App, private readonly overlay: HTMLElement, private readonly fallbackFocus?: HTMLElement) {}

  open(onResume: () => void, onLeave: () => void, auto: boolean, leaveLabel = S().night.leaveToTitle,
    choice?: PauseChoice): void {
    const focused = document.activeElement;
    // Play is already stopped. Let the reader put down a modal page first,
    // so the pause menu can receive focus and remember the real game control.
    const page = focused?.closest('dialog[open]');
    if (auto && page && !page.contains(this.overlay)) {
      this.waiting = new AbortController();
      page.addEventListener('close', () => {
        this.waiting = null;
        if (this.overlay.isConnected) this.open(onResume, onLeave, auto, leaveLabel, choice);
      }, { once: true, signal: this.waiting.signal });
      return;
    }
    this.previousFocus = focused instanceof HTMLElement ? focused : null;
    this.blocked = Array.from(this.overlay.parentElement?.children ?? []).filter(
      (node): node is HTMLElement => node instanceof HTMLElement && node !== this.overlay && !node.inert,
    );
    for (const node of this.blocked) node.inert = true;

    this.show(onResume, onLeave, auto, leaveLabel, choice);
  }

  /** Replace the pause contents without losing the previous focus or unlocking the desk underneath. */
  confirm(onResume: () => void, onLeave: () => void, choice: PauseChoice): void {
    this.show(onResume, onLeave, false, S().night.leaveToTitle, choice);
  }

  private show(onResume: () => void, onLeave: () => void, auto: boolean, leaveLabel: string, choice?: PauseChoice): void {
    const s = S().night;
    const title = el('h1', { text: choice?.title ?? s.paused });
    title.id = 'pause-title';
    const resume = el('button', { class: 'btn btn-primary', text: choice?.resume ?? s.resume, onClick: onResume });
    const leave = el('button', { class: 'btn', text: leaveLabel, onClick: onLeave });
    const note = auto || choice ? el('p', { class: 'pause-reason', text: choice?.note ?? s.away }) : null;
    const actions = choice ? [resume, leave] : [resume, notebookButton(this.app), leave];
    const dialog = el('div', { class: 'modal pause' });
    if (choice?.summary) {
      // The former Leave button is now over the summary, away from confirmation.
      dialog.append(el('section', { class: 'pause-confirm' }, [
        title, note, choiceRow(resume, leave), choice.summary,
      ]));
      dialog.addEventListener('mousedown', event => {
        if (!(event.target as Element).closest('button')) event.preventDefault();
      });
    } else dialog.append(title, ...(note ? [note] : []), ...actions);
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', title.id);
    if (note) {
      note.id = 'pause-description';
      if (choice?.summary) choice.summary.id = 'pause-summary';
      dialog.setAttribute('aria-describedby', choice?.summary ? note.id + ' ' + choice.summary.id : note.id);
    }
    dialog.addEventListener('keydown', event => {
      // Modal navigation must never move a character or complete a gesture underneath.
      if (event.code !== 'Escape' && event.code !== 'KeyP') event.stopPropagation();
      if (event.code !== 'Tab') return;
      event.preventDefault();
      const current = actions.findIndex(button => button === document.activeElement);
      actions[(current + (event.shiftKey ? -1 : 1) + actions.length) % actions.length]!.focus();
    });
    // One sheet turned into the other: the shade is there already, and the night under it is not to be seen lit in between.
    if (this.overlay.firstElementChild) dialog.style.animation = 'none';
    this.overlay.replaceChildren(dialog);
    resume.focus();
  }

  close(): void {
    if (this.waiting) {
      this.waiting.abort();
      this.waiting = null;
      return;
    }
    const menu = this.overlay.firstElementChild;
    if (menu) liftShade(menu);
    this.overlay.replaceChildren();
    for (const node of this.blocked) node.inert = false;
    this.blocked = [];
    const previous = this.previousFocus;
    (previous?.isConnected && previous !== document.body ? previous : this.fallbackFocus)?.focus();
    this.previousFocus = null;
  }
}
