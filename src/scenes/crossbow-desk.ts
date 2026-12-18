// The crossbow's control on the desk: « Sortir tirer · {secteur} » with the quiver drawn on it, the refusals said
// once a night, the line about the shotgun, the sounds of each opening, and the bolt itself (`CrossbowBolt`).

import { boltsLeft, crossbowReady, QUIVER } from '../core/crossbow';
import { CROSSBOW_LINES, refusalLine, type Opening, type SortieRefusal } from '../core/crossbow-night';
import type { NightSim } from '../core/night';
import type { GameState, SectorId } from '../core/types';
import type { App } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, S } from '../engine/i18n';
import { say, showSubtitle } from '../engine/voice';
import { captionSeconds, CrossbowBolt } from './crossbow-bolt';

/** How long a refusal stays written under the control. */
const REFUSAL_SECONDS = 2.4;

/** One bolt of the quiver, point up: filled while it is left, its outline only once shot. Static markup, no input in it. */
const BOLT_MARK = '<svg viewBox="0 0 10 30" aria-hidden="true" focusable="false"><path d="M5 .8 9.2 7.6H6.2V20l3 4.6V29L5 26.2 .8 29v-4.4l3-4.6V7.6H.8Z"/></svg>';

export class CrossbowDesk {
  /** What a bolt going in does. */
  readonly bolt: CrossbowBolt;
  /** The desk's control; null when there is nothing to shoot with tonight. */
  readonly control: HTMLButtonElement | null = null;
  private readonly hint = el('small');
  /** The week's bolts on the control, one mark each, so how many are left out of how many reads at a glance. */
  private readonly quiver = el('span', { class: 'crossbow-quiver' });
  private readonly marks: HTMLElement[] = [];
  private refusal: { at: number; sector: SectorId; text: string } | null = null;
  /** « Le fusil, ça les appelle » is said once a night at most. */
  private firstSaid = false;
  /** Each refusal is said aloud once a night; after that its caption only. */
  private readonly refusalsSaid = new Set<SortieRefusal>();

  constructor(private readonly app: App, private readonly sim: NightSim, desk: HTMLElement, private readonly camera: () => SectorId, press: () => void) {
    this.bolt = new CrossbowBolt(app, sim);
    if (!crossbowReady(this.state)) return;
    for (const id of [CROSSBOW_LINES.first, ...Object.values(CROSSBOW_LINES.refused)]) void audio.prepareSample(id);
    this.bolt.prepare();
    this.quiver.setAttribute('role', 'img');
    for (let n = 0; n < QUIVER; n++) {
      const mark = el('span', { class: 'crossbow-bolt-mark', html: BOLT_MARK });
      this.marks.push(mark);
      this.quiver.append(mark);
    }
    const control = el('button', { class: 'btn epic-launch epic-crossbow', onClick: press }) as HTMLButtonElement;
    control.append(el('span', { class: 'crossbow-go' }), el('span', { class: 'crossbow-ammo' }, [this.quiver, this.hint]));
    control.setAttribute('aria-live', 'polite');
    control.setAttribute('aria-keyshortcuts', 'C');
    this.control = control;
    desk.append(control);
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('The crossbow needs a running game');
    return this.app.state;
  }

  /** Keeps the control in step with the camera on screen and what is left to shoot; `picking` while a target is being chosen. */
  sync(out: boolean, picking: boolean): void {
    const control = this.control;
    if (!control) return;
    const s = S().crossbowNight;
    const left = boltsLeft(this.state);
    const go = control.firstElementChild as HTMLElement;
    const label = fmt(s.go, { sector: S().sector[this.camera()] });
    if (go.textContent !== label) go.textContent = label;
    if (this.refusal && (out || picking || this.refusal.sector !== this.camera() || this.sim.time - this.refusal.at >= REFUSAL_SECONDS)) {
      this.refusal = null;
    }
    const refused = this.refusal?.text;
    const hint = left === 0 ? s.empty : refused ?? s.key;
    if (this.hint.textContent !== hint) this.hint.textContent = hint;
    this.hint.classList.toggle('crossbow-key', hint === s.key);
    const quiver = fmt(s.quiver, { n: left, total: QUIVER });
    if (this.quiver.getAttribute('aria-label') !== quiver) this.quiver.setAttribute('aria-label', quiver);
    // The first marks are the ones left, the spent ones after them, as bolts are drawn from the front of a quiver.
    this.marks.forEach((mark, n) => mark.classList.toggle('spent', n >= left));
    control.disabled = left === 0 || out || this.sim.outcome !== 'ongoing';
    const stage = left === 0 ? 'spent' : refused ? 'refused' : picking ? 'picking' : 'armed';
    if (control.dataset.stage !== stage) control.dataset.stage = stage;
    control.setAttribute('aria-pressed', String(picking));
  }

  clearRefusal(): void {
    this.refusal = null;
  }

  /** He will not open: the refusal is heard, its line said once a night and only read after that. */
  refuse(refusal: SortieRefusal): void {
    audio.play('deny');
    const id = refusalLine(refusal);
    if (!id) return;
    const text = S().voice[id];
    this.refusal = { at: this.sim.time, sector: this.camera(), text };
    if (this.refusalsSaid.has(refusal)) showSubtitle(text, captionSeconds(text));
    else {
      this.refusalsSaid.add(refusal);
      say(id, { interrupt: true });
    }
  }

  /** The bar slides out of its keepers; a shutter has its nails pulled, slowly, to stay quiet. */
  opening(opening: Opening): void {
    if (opening === 'door') audio.play('bolt_slide', 0.8);
    else audio.play('shutter_open', 0.8);
  }

  /** A latch and a hinge: the door swinging in, or the unnailed shutter swinging out. */
  opened(opening: Opening): void {
    audio.play('moped_door', 0.7, opening === 'door' ? 1 : 1.12);
  }

  /** The bar seated again, or the shutter nailed back. */
  closing(opening: Opening): void {
    if (opening === 'door') audio.play('bolt_seat', 0.9);
    else audio.play('shutter_close', 0.8);
  }

  /** Shoved back through the doorway: the scuffle, the bar dropping back crooked, and the line that says so. */
  pushed(): void {
    const text = S().crossbowNight.pushed;
    audio.play('scuffle', 0.9);
    audio.play('bolt_seat', 0.9);
    showSubtitle(text, captionSeconds(text));
  }

  /** The first time out with the crossbow, with nothing shot yet: why it, and not the shotgun. Once a night. */
  sayFirst(): void {
    if (boltsLeft(this.state) !== QUIVER || this.firstSaid) return;
    this.firstSaid = true;
    say(CROSSBOW_LINES.first, { interrupt: true });
  }

  dispose(): void {
    this.bolt.dispose();
  }
}
