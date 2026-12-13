import type { RoadView, getRoad } from '../render/road/drive';
import { line as L } from '../engine/i18n';
import { el } from '../engine/dom';
import { calmMotion } from '../render/lighting';
import { smoothstep } from '../render/noise';
import './road-drive.css';

type Draw = NonNullable<ReturnType<typeof getRoad>>;

export function roadView(
  outings: number,
  returning: boolean,
  daylight: number,
  oneArm: boolean,
  day: number,
): RoadView {
  return {
    cabin: (outings % 2 === 1) !== returning,
    leaving: !returning,
    start: (outings * 83 + (returning ? 36 : 1)) % 512,
    dusk: smoothstep(0.43, 0.99, 1 - daylight),
    day,
    oneArm,
    steer: 0,
    throttle: 0,
  };
}

// Distance only advances this shot. The map has already committed the destination and travel cost.
export class RoadDrive {
  private draw: Draw | undefined;
  private active = false;
  private stopped = false;
  private frameTime = 0;
  private distance = 0;
  private speed = 9.6;
  private elapsed = 0;
  private readonly keys = new Set<string>();
  private dragged = false;
  private finger: { x: number; y: number; id: number } | null = null;
  private readonly camera = el('button', { class: 'btn road-camera', onClick: () => this.switchView() });
  private readonly hint = el('span', {
    class: 'road-hint',
    text: matchMedia('(pointer:coarse)').matches
      ? L('Glisser pour conduire', 'Drag to steer')
      : L('Flèches pour conduire', 'Arrow keys to drive'),
  });

  constructor(
    private readonly view: RoadView,
    private readonly summary: HTMLElement,
    private readonly length: number,
    skip: () => void,
  ) {
    this.label();
    this.camera.hidden = this.hint.hidden = true;
    summary.append(this.camera, this.hint);
    const pane = summary.querySelector<HTMLElement>('.center-col')!;
    pane.onclick = () => {
      if (!this.dragged) skip();
      this.dragged = false;
    };
    pane.onpointerdown = (e) => {
      if (!e.isPrimary) return;
      this.dragged = false;
      if (!this.active) return;
      pane.setPointerCapture(e.pointerId);
      this.finger = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    pane.onpointermove = (e) => {
      const start = this.finger;
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x,
        dy = start.y - e.clientY;
      if (!this.dragged && Math.hypot(dx, dy) < 7) return;
      this.dragged = true;
      const range = Math.max(38, pane.getBoundingClientRect().width * 0.11);
      view.steer = Math.max(-1, Math.min(1, dx / range));
      view.throttle = Math.max(-1, Math.min(1, dy / range));
    };
    pane.onpointerup = pane.onpointercancel = (e) => {
      if (this.finger?.id === e.pointerId) this.reset();
    };
    if (!calmMotion())
      void import('../render/road/drive')
        .then(({ getRoad }) => {
          if (!this.stopped && !calmMotion()) this.draw = getRoad();
        })
        .catch((error) => this.stop(error));
  }

  private label() {
    this.camera.textContent = this.view.cabin ? L('Vue extérieure', 'Chase view') : L('Au volant', 'Driver view');
    this.camera.title = this.camera.textContent + ' (C)';
  }

  private switchView() {
    this.view.cabin = !this.view.cabin;
    this.label();
  }

  key(code: string, down: boolean) {
    if (!this.active) return;
    if (code === 'KeyC' && down) this.switchView();
    if (!code.startsWith('Arrow')) return;
    if (down) this.keys.add(code);
    else this.keys.delete(code);
    this.view.throttle = Number(this.keys.has('ArrowUp')) - Number(this.keys.has('ArrowDown'));
    this.view.steer = Number(this.keys.has('ArrowRight')) - Number(this.keys.has('ArrowLeft'));
  }

  reset() {
    this.keys.clear();
    this.finger = null;
    this.view.steer = this.view.throttle = 0;
  }

  stop(error?: unknown) {
    if (error) console.warn('[road] Using the illustrated journey', error);
    this.stopped = true;
    this.draw = undefined;
    this.active = false;
    this.reset();
    this.summary.classList.remove('on-road');
    this.camera.hidden = this.hint.hidden = true;
  }

  get driving() {
    return this.active;
  }

  update(dt: number) {
    if (this.stopped) return;
    this.elapsed += dt;
    if (calmMotion() || (!this.draw && this.elapsed > 0.5)) return this.stop();
    if (!this.active) return;
    this.speed +=
      (9.6 + this.view.throttle * 8 - this.speed) * (1 - Math.exp(-dt * (this.view.throttle < 0 ? 4.5 : 1.75)));
    this.distance += dt * this.speed;
    this.frameTime = dt;
    if (this.distance >= this.length || this.elapsed >= 12) this.stop();
  }

  render(ctx: CanvasRenderingContext2D) {
    if (!this.draw) return false;
    try {
      if (this.draw(ctx, this.view, this.frameTime, this.speed)) {
        if (!this.active) {
          this.active = true;
          this.summary.classList.add('on-road');
          this.camera.hidden = this.hint.hidden = false;
        }
        return true;
      }
      this.stop();
    } catch (error) {
      this.stop(error);
    }
    return false;
  }
}
