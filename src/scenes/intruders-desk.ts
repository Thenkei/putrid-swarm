// Those who got in and wait in the house, on the desk: how many, and when Hugo goes down for them.
// Presentation only: the count and the delay are the simulation's (core/night.ts).

import { el } from '../engine/dom';
import { decimalLabel, fmt, S } from '../engine/i18n';
import type { NightSim } from '../core/night';
import './corridor.css';

/** One shell per visitor. The strip shows this sortie, the top bar still shows the reserve. */
export class CorridorNotice {
  private readonly phase = el('strong');
  private readonly door = el('span', { class: 'corridor-door' });
  private readonly strip = el('div', { class: 'corridor-shells' });
  private readonly counts = el('span', { class: 'corridor-counts' });
  private readonly clock = el('b', { class: 'corridor-clock' });
  private readonly rule = el('small');
  private readonly shot = el('small', { class: 'corridor-shot' });
  readonly root = el('div', { class: 'desk-away corridor' }, [
    el('div', {}, [this.door, this.phase]),
    el('div', {}, [this.strip, this.counts]),
    el('div', {}, [this.clock, this.rule]),
    this.shot,
  ]);
  private shown = '';

  constructor() {
    this.root.setAttribute('role', 'status');
    this.strip.setAttribute('aria-hidden', 'true');
    this.shot.setAttribute('aria-hidden', 'true');
    this.root.hidden = true;
  }

  sync(sim: NightSim) {
    const status = sim.corridorStatus;
    this.root.hidden = !status;
    if (!status) { this.shown = ''; return; }
    const { sector, phase, waiting, spent, short, ready, returnIn, shotIn } = status;
    const s = S(), words = s.night.corridor;
    const countdown = shotIn === null ? '' : fmt(words.shotIn, { s: decimalLabel(Math.ceil(shotIn * 10) / 10) });
    if (countdown !== this.shot.textContent) this.shot.textContent = countdown;
    const seconds = Math.ceil(returnIn ?? 0);
    const signature = [sector, phase, waiting, spent, short, ready, seconds, sim.shells].join('/');
    if (signature === this.shown) return;
    this.shown = signature;
    this.root.dataset.phase = phase;
    this.root.classList.toggle('short', short > 0);
    this.door.textContent = s.sector[sector];
    this.phase.textContent = short && !sim.shells ? words.empty : words[phase];
    this.clock.textContent = short ? fmt(words.missing, { n: short })
      : returnIn === null ? words.incoming : fmt(words.returnIn, { s: seconds });
    this.rule.textContent = ready ? fmt(words.auto, { n: ready }) : words.none;
    this.counts.textContent = fmt(words.counts, { n: waiting, i: spent });
    const total = spent + waiting;
    const shells = [];
    // Keep the remaining rounds and any missing ones in view on a crowded night.
    if (total > 9) shells.push('…');
    for (let i = Math.max(0, total - 9); i < total; i++) {
      const kind = i < spent ? 'spent' : i >= total - short ? 'missing' : 'loaded';
      shells.push(el('i', { class: kind }));
    }
    this.strip.replaceChildren(...shells);
  }
}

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
