import type { Passage } from '../core/escape';
import type { Scene } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { calmMotion } from '../render/lighting';
import { loadRiver, paintPassage, type CrossingWear } from '../render/river';

// The new bank has already been saved. A skip, reload or loss of focus
// cannot charge for the crossing again.
export class RiverTrip implements Scene {
  private elapsed = 0;
  private finished = false;
  private still = false;

  constructor(private readonly ui: HTMLElement, private readonly move: Passage, private readonly clock: string,
    private readonly arrive: () => void, private readonly oneArm = false, private readonly crossing?: CrossingWear) {}

  enter() {
    loadRiver();
    this.still = calmMotion();
    audio.setAmbience('day');
    const title = this.move === 'cross' ? L('À bord du bac', 'Aboard the ferry')
      : this.move === 'guide' ? L('Dans le sillage du passeur', 'In the ferryman’s wake')
      : L('Le gué des Pins', 'The Pines ford');
    const skip = el('button', { class: 'escape-skip travel-skip', text: S().map.skipTravel, onClick: () => this.finish() });
    this.ui.append(el('div', { class: 'escape-strip river-trip', data: { passage: this.move } }, [
      el('span', { text: title + ' · ' + this.clock }), skip,
    ]));
    skip.focus({ preventScroll: true });
  }

  private finish() {
    if (this.finished) return;
    this.finished = true;
    this.arrive();
  }

  onKeyDown(code: string) {
    if (code === 'Escape' || code === 'Space' || code === 'Enter') this.finish();
  }

  update(dt: number) {
    if (this.finished) return;
    const before = this.elapsed;
    this.elapsed += dt;
    if (this.still) {
      if (this.elapsed >= 2.4) this.finish();
      return;
    }
    const at = (seconds: number) => before < seconds && this.elapsed >= seconds;
    const start = this.move === 'cut' ? 1 : 0;
    if (start && at(.89)) audio.play('chain_snap', .65);
    if (at(start+.18)) audio.play('engine', .4, .86);
    if (this.move === 'cross') {
      if (at(1.02) || at(1.64)) audio.play('river_ramp');
      if (at(2.74)) audio.fadeOut('engine', .5);
    } else if (at(start+.68) || at(start+1.24)) audio.play('river_splash');
    if (this.elapsed >= start + 3.65) this.finish();
  }

  render(ctx: CanvasRenderingContext2D) {
    const still = this.move === 'cross' ? 2.95 : this.move === 'cut' ? 2.28 : 1.28;
    paintPassage(ctx, this.move, this.still ? still : this.elapsed, this.oneArm, this.crossing);
  }

  exit() { audio.fadeOut('engine', .18); }
}
