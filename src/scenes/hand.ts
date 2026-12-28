// The one hand at the night desk, shown on the trap bar: which row of keys it is on, how far it is on
// its way to the other one, and what is waiting for it. Nothing here decides anything: the rules are
// NightSim's (`act`, `handView`); this only makes them readable, so a press that waits never looks lost.

import type { DeskPress, HandRow, HandView, NightSim } from '../core/night';
import { sectorOf } from '../core/map';
import type { SectorId } from '../core/types';
import { SECTOR_IDS } from '../core/types';
import { assetUrl } from '../engine/assets';
import { el } from '../engine/dom';
import { line, S } from '../engine/i18n';
import { trapKeyLabels } from '../engine/keys';
import { cameraLabel } from '../engine/bindings';
import { trapPage, TRAPS_PER_PAGE } from './trap-pages';
import { calmMotion } from '../render/lighting';
import { smoothstep } from '../render/noise';

// Whether the one-handed desk has been explained is kept per run, in the save (core/orchard.ts), not per browser.
export { handCoached, withHandCoached } from '../core/orchard';

function queuedLabel(slot: number) {
  const key = trapKeyLabels()[slot % TRAPS_PER_PAGE];
  return key && slot >= TRAPS_PER_PAGE ? `${key}/${trapPage(slot) + 1}` : key;
}

/** What the desk will do for each waiting press, as the key that was pressed for it. */
function keyOf(press: DeskPress, sim: NightSim, camera: SectorId): string {
  switch (press.kind) {
    case 'look':
      return cameraLabel(SECTOR_IDS.indexOf(press.sector));
    case 'key':
      return queuedLabel(press.slot) ?? '?';
    case 'fire': {
      const device = sim.device(press.deviceId);
      if (!device) return '?';
      const sector = sectorOf(device.x, device.y);
      const slot = sim.manualDevicesIn(sector).findIndex(d => d.id === device.id);
      const label = queuedLabel(slot) ?? S().device[device.type].name.slice(0, 1);
      return sector === camera ? label : `${cameraLabel(SECTOR_IDS.indexOf(sector))}·${label}`;
    }
  }
}

const side = (row: HandRow): number => row === 'traps' ? 0 : 1;

/** The gauge on the trap bar. Kept as one element so the bar can be rebuilt around it. */
export class HandGauge {
  readonly root: HTMLElement;
  private readonly title = el('b', { class: 'hand-title' });
  private readonly traps: HTMLElement;
  private readonly cameras: HTMLElement;
  private readonly glyph: HTMLElement;
  private readonly meter: HTMLElement;
  private readonly queue: HTMLElement;
  private readonly cancel: HTMLButtonElement;
  private signature = '';
  private position = .5;
  private reach: { origin: HandRow; target: HandRow; from: number; ready: number } | null = null;
  private refusedAt = -Infinity;

  constructor(undo: () => void) {
    const s = S().night.hand;
    this.traps = el('span', { class: 'hand-pad', text: s.traps });
    this.cameras = el('span', { class: 'hand-pad', text: s.cameras });
    const url = assetUrl('desk_hand_open');
    this.glyph = url ? el('img', { class: 'hand-glyph' }) : el('span', { class: 'hand-glyph', text: '✋' });
    if (url) (this.glyph as HTMLImageElement).src = url;
    this.meter = el('i');
    this.queue = el('span', { class: 'hand-queue' });
    const hint = line('Retirer le dernier ordre · Retour arrière', 'Cancel the last queued order · Backspace');
    this.cancel = el('button', { class: 'hand-undo', text: '⌫', title: hint, onClick: undo });
    this.cancel.setAttribute('aria-label', hint);
    this.cancel.setAttribute('aria-keyshortcuts', 'Backspace Control+Z Meta+Z');
    this.root = el('div', { class: 'hand-gauge' }, [
      el('div', { class: 'hand-heading' }, [this.title, this.cancel]),
      el('div', { class: 'hand-track' }, [this.traps, this.cameras, this.glyph]),
      el('span', { class: 'hand-meter' }, [this.meter]),
      this.queue,
    ]);
  }

  sync(view: HandView, sim: NightSim): void {
    const sector = sim.trapCamera;
    const label = sector === sim.camera ? S().night.hand.title : '→ ' + (SECTOR_IDS.indexOf(sector) + 1) + ' · ' + S().sector[sector];
    if (this.title.textContent !== label) this.title.textContent = label;
    const head = view.queue[0];
    const target: HandRow | null = head ? (head.kind === 'look' ? 'cameras' : 'traps') : null;
    const free = view.row === null || view.ready >= 1;
    const empty = !head;
    if (this.cancel.disabled !== empty) this.cancel.disabled = empty;
    this.root.classList.toggle('wait', !!head);
    this.root.classList.toggle('full', sim.time - this.refusedAt < .26);
    this.traps.classList.toggle('on', free || view.row === 'traps');
    this.cameras.classList.toggle('on', free || view.row === 'cameras');
    this.traps.classList.toggle('next', target === 'traps');
    this.cameras.classList.toggle('next', target === 'cameras');
    const still = calmMotion();
    const resting = view.row ? side(view.row) : .5;
    let lift = 0;
    let tilt = 0;
    if (view.row && target) {
      if (this.reach?.origin !== view.row || this.reach.target !== target || view.ready < this.reach.ready) {
        const from = this.reach?.target === view.row ? side(view.row) : this.position;
        this.reach = { origin: view.row, target, from, ready: view.ready };
      }
      const { from, ready } = this.reach;
      const travel = ready < 1 ? smoothstep(ready, 1, view.ready) : 1;
      this.position = from + (side(target) - from) * travel;
      lift = Math.sin(Math.PI * travel);
      tilt = (target === 'cameras' ? 1 : -1) * lift;
    } else {
      this.reach = null;
      this.position = resting + (.5 - resting) * smoothstep(.64, 1, view.ready);
    }
    const shown = still ? (free ? .5 : resting) : this.position;
    this.glyph.style.left = `${25 + shown * 50}%`;
    this.glyph.style.setProperty('--hand-lift', `${still ? 0 : -Math.round(lift * 9)}px`);
    this.glyph.style.setProperty('--hand-tilt', `${still ? 0 : Math.round(tilt * 12)}deg`);
    this.meter.style.width = `${(free ? 1 : view.ready) * 100}%`;
    let camera = sim.camera;
    const keys = view.queue.map(press => {
      if (press.kind === 'look') camera = press.sector;
      return keyOf(press, sim, camera);
    });
    const signature = keys.join(' ');
    if (signature !== this.signature) {
      this.signature = signature;
      this.queue.replaceChildren(...keys.map((key) => el('b', { text: key })));
    }
  }

  /** Too much was already waiting: the gauge says it, briefly. */
  refuse(time: number): void {
    this.refusedAt = time;
    this.root.classList.add('full');
  }
}
