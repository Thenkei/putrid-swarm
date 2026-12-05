// Those who got in and wait in the house, on the desk: how many, and when Hugo goes down for them.
// Presentation only: the count and the delay are the simulation's (core/night.ts).

import { el } from '../engine/dom';
import { fmt, S } from '../engine/i18n';

export class IntruderNotice {
  readonly root = el('div', { class: 'desk-intruders' });
  private shown: string | null = null;

  constructor() {
    this.root.setAttribute('role', 'status');
    this.root.hidden = true;
  }

  /** `sortieIn` is 0 when nothing but an outing keeps him from going down. */
  sync(inside: number, sortieIn: number): void {
    const seconds = Math.ceil(sortieIn);
    const signature = inside > 0 ? `${inside}:${seconds}` : '';
    if (this.shown === signature) return;
    this.shown = signature;
    this.root.hidden = inside <= 0;
    if (inside <= 0) return;
    const s = S().night;
    this.root.textContent = seconds > 0 ? fmt(s.insideWaiting, { n: inside, s: seconds }) : fmt(s.insideOwed, { n: inside });
  }
}
