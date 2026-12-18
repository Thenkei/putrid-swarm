import { trapOpening } from '../core/camera-priority';
import type { DeviceRuntime, NightSim } from '../core/night';
import type { SectorId } from '../core/types';
import { el } from '../engine/dom';
import { line } from '../engine/i18n';
import { TRAP_KEY_CODES } from '../engine/keys';
import './trap-pages.css';

export const TRAPS_PER_PAGE = TRAP_KEY_CODES.length;
export const trapPage = (slot: number) => Math.floor(slot / TRAPS_PER_PAGE);

/** Remember a separate row of keys for each camera. The simulation always gets
 * an absolute slot, even if the player changes pages while a press is queued. */
export class TrapPages {
  private readonly selected = new Map<SectorId, number>();
  private readonly tabs = el('div', { class:'trap-tabs' });
  readonly root = el('div', { class:'trap-pages' }, [
    el('span', { text:line('Pièges', 'Traps') }), this.tabs,
  ]);
  private buttons: HTMLButtonElement[] = [];

  constructor(private readonly choose: (page: number) => void) {
    this.root.hidden = true;
    this.root.setAttribute('role','group');
    this.root.setAttribute('aria-label', line('Pages de pièges', 'Trap pages'));
    this.root.title = line('Changer de page de pièges', 'Switch trap pages') + ' · PgUp / PgDn';
    this.root.setAttribute('aria-keyshortcuts', 'PageUp PageDown');
  }

  current(sector: SectorId, length: number): number {
    // When the carrier leaves, any keys assigned to automatic devices disappear.
    const last = Math.max(0, trapPage(length - 1));
    const page = this.selected.get(sector) ?? 0;
    if (page > last) this.select(sector, last);
    return Math.min(last, page);
  }

  select(sector: SectorId, page: number) {
    this.selected.set(sector, page);
  }

  visible(sector: SectorId, devices: DeviceRuntime[]): DeviceRuntime[] {
    const start = this.current(sector, devices.length) * TRAPS_PER_PAGE;
    return devices.slice(start, start + TRAPS_PER_PAGE);
  }

  keyDown(event: KeyboardEvent, sector: SectorId, length: number): boolean {
    if (event.ctrlKey || event.altKey || event.metaKey || length <= TRAPS_PER_PAGE) return false;
    const step = event.code === 'PageDown' ? 1 : event.code === 'PageUp' ? -1 : 0;
    if (!step) return false;
    event.preventDefault();
    const count = Math.ceil(length / TRAPS_PER_PAGE);
    this.choose((this.current(sector, length) + step + count) % count);
    return true;
  }

  /** A yellow tab offers a shot. Never change the player's shortcuts on a cue. */
  sync(sim: NightSim, sector: SectorId, devices: DeviceRuntime[], cues: boolean, locked: boolean, queued?: ReadonlySet<number>) {
    const count = Math.ceil(devices.length / TRAPS_PER_PAGE);
    if (this.root.hidden !== (count < 2)) this.root.hidden = count < 2;
    if (count < 2) return;
    if (count !== this.buttons.length) {
      this.buttons = Array.from({length:count}, (_, index) =>
        el('button', { text:String(index + 1), data:{page:String(index + 1)}, onClick:() => this.choose(index) }));
      this.tabs.replaceChildren(...this.buttons);
    }
    const page = this.current(sector, devices.length);
    for (const [index, button] of this.buttons.entries()) {
      const current = page === index;
      const start = index * TRAPS_PER_PAGE;
      const ready = cues && !current && devices.slice(start, start + TRAPS_PER_PAGE)
        .some(d => trapOpening(sim, d.id, queued));
      if (button.disabled !== locked) button.disabled = locked;
      if (button.getAttribute('aria-pressed') !== String(current)) {
        button.setAttribute('aria-pressed',String(current));
        if (current) this.tabs.scrollLeft = button.offsetLeft - (this.tabs.clientWidth - button.offsetWidth) / 2;
      }
      if (button.classList.contains('ready') !== ready || !button.hasAttribute('aria-label')) {
        button.classList.toggle('ready',ready);
        button.setAttribute('aria-label', line('Pièges, page ', 'Traps, page ') + (index + 1)
          + (ready ? line(' · Feu !', ' · Fire!') : ''));
      }
    }
  }
}
