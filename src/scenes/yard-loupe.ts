import { DEVICES } from '../core/data/devices';
import type { Cell, DeviceInstance, GameState } from '../core/types';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { depthOf, unproject, type View } from '../render/projection';
import { dayDeviceVisual, type Ghost } from '../render/world';
import { drawAim } from '../render/yard-aim';
import { drawYardPicture, yardStill } from '../render/yard-picture';
import { deviceHealth } from './device-survey';
import './yard-loupe.css';

/** A separate close view over the tools, clear of the finger. Redraw only
 * when the aim changes tiles. No second clock or changes to the main view. */
export class YardLoupe {
  private readonly canvas = el('canvas');
  private readonly name = el('strong');
  private readonly spot = el('span');
  private readonly cue = el('div');
  private readonly root = el('aside', { class: 'yard-loupe' }, [
    el('header', {}, [this.name, this.spot]), this.canvas, this.cue,
  ]);
  private last = '';
  color = '#ffe59e';

  constructor(desk: HTMLElement, readonly origin: Cell, readonly pixelsPerUnit: number) {
    this.canvas.width = 540;
    this.canvas.height = 286;
    this.root.setAttribute('role', 'status');
    desk.append(this.root);
  }

  dispose() { this.root.remove(); }

  show(state: GameState, rot: View['rot'], cell: Cell | null, device: DeviceInstance | null, ghost: Ghost | null,
    removing: boolean, problem: string | null) {
    const key = cell ? [cell.x, cell.y, ghost?.facing, problem].join('/') : 'outside';
    if (this.last === key) return;
    this.last = key;
    this.root.dataset.cell = cell ? cell.x + ',' + cell.y : '';
    this.root.classList.toggle('outside', !cell);
    this.root.classList.toggle('risk', !!problem);
    if (!cell) {
      this.name.textContent = L('Hors de la cour', 'Outside the yard');
      this.spot.textContent = '';
      this.cue.textContent = L('Relâche pour annuler', 'Release to cancel');
      return;
    }
    this.color = problem ? (ghost?.ok ? '#ffb248' : '#ff8264') : ghost ? '#c1f693' : '#ffe59e';
    const s = S();
    this.spot.textContent = cell.x + ', ' + cell.y;
    this.name.textContent = ghost ? s.device[ghost.type].name : device
      ? s.device[device.type].name + ' · ' + deviceHealth(device) + ' / ' + DEVICES[device.type].maxHp
      : L('Aucune défense', 'No defense');
    this.cue.textContent = problem ? problem + (ghost?.ok ? L(' · Sors pour annuler', ' · Slide out to cancel') : '')
      : ghost ? L('Relâche pour poser · Sors pour annuler', 'Release to build · Slide out to cancel')
      : !device ? L('Glisse vers une défense', 'Slide to a defense')
      : removing ? L('Relâche pour vérifier le démontage', 'Release to review removal')
      : L('Relâche pour examiner', 'Release to inspect');

    const w = this.canvas.width, h = this.canvas.height;
    const focus = { x: cell.x + .5, y: cell.y + .5 };
    const camera: View = { x: 0, y: 0, w, h, rot, zoom: 2.45, cx: focus.x, cy: focus.y };
    const centre = unproject(camera, w / 2, h / 2 - 48);
    const view = { ...camera, cx: centre.gx, cy: centre.gy };
    const x = w / 2, y = h / 2 + 48;
    const ctx = this.canvas.getContext('2d')!;
    const scene = yardStill(state);
    const devices = state.yard.devices.map(d => dayDeviceVisual(d, d.id === device?.id));
    drawYardPicture(ctx, view, state, {
      ...scene, inspectionSpot: focus, hoverCell: cell, ghost, showBuildable: !!ghost,
      ...(ghost && { workTarget: { x, y, depth: depthOf(rot, focus.x, focus.y) + .31 } }),
    }, { devices, particles: [] });
    drawAim(ctx, view, cell, this.color, .45);
  }
}
