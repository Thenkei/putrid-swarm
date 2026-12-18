import { el } from '../engine/dom';
import { S } from '../engine/i18n';
import type { App } from '../engine/app';
import { notebookButton } from './field-notebook';

export class PauseMenu {
  private previousFocus: HTMLElement | null = null;
  private blocked: HTMLElement[] = [];
  private waiting: AbortController | null = null;

  constructor(private readonly app: App, private readonly overlay: HTMLElement, private readonly fallbackFocus?: HTMLElement) {}

  open(onResume: () => void, onLeave: () => void, auto: boolean, leaveLabel = S().night.leaveToTitle,
    choice?: { title: string; note: string; resume: string }): void {
    const s = S().night;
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

    const title = el('h1', { text: choice?.title ?? s.paused });
    title.id = 'pause-title';
    const resume = el('button', { class: 'btn btn-primary', text: choice?.resume ?? s.resume, onClick: onResume });
    const leave = el('button', { class: 'btn', text: leaveLabel, onClick: onLeave });
    const note = auto || choice ? el('p', { class: 'pause-reason', text: choice?.note ?? s.away }) : null;
    const actions = choice ? [resume, leave] : [resume, notebookButton(this.app), leave];
    const dialog = el('div', { class: 'modal pause' }, [title, note, ...actions]);
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', title.id);
    if (note) {
      note.id = 'pause-description';
      dialog.setAttribute('aria-describedby', note.id);
    }
    dialog.addEventListener('keydown', event => {
      // Modal navigation must never move a character or complete a gesture underneath.
      if (event.code !== 'Escape' && event.code !== 'KeyP') event.stopPropagation();
      if (event.code !== 'Tab') return;
      event.preventDefault();
      const current = actions.findIndex(button => button === document.activeElement);
      actions[(current + (event.shiftKey ? -1 : 1) + actions.length) % actions.length]!.focus();
    });
    this.overlay.replaceChildren(dialog);
    resume.focus();
  }

  close(): void {
    if (this.waiting) {
      this.waiting.abort();
      this.waiting = null;
      return;
    }
    this.overlay.replaceChildren();
    for (const node of this.blocked) node.inert = false;
    this.blocked = [];
    const previous = this.previousFocus;
    (previous?.isConnected && previous !== document.body ? previous : this.fallbackFocus)?.focus();
    this.previousFocus = null;
  }
}
