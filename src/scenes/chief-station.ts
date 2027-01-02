import aliveUrl from '../assets/chief-alive.webp';
import glareUrl from '../assets/chief-station-glare.webp';
import paintingUrl from '../assets/chief-station.webp';
import { BOSS } from '../core/data/enemies';
import { smoothstep } from '../core/math';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line, S } from '../engine/i18n';
import { Beat, drawDoor, drawWelcome, empty, kept } from '../render/close-ups';
import type { Sheet } from '../render/cutout';
import { calmMotion } from '../render/lighting';
import { ambient, leaveScene } from './lived-scene';
import './chief-station.css';

type Pose = 'welcome' | 'reflection' | 'glare' | 'watch' | 'snap' | 'door';
const CEL: Record<Pose, number> = { welcome: 0, watch: 1, snap: 2, reflection: 3, glare: 4, door: 5 };
const GLARE = .64;
const WATCH = 1.94;
const SNAP = 2.72;
const WATCH_SOUND = SNAP - .10;
const GLARE_SWEEP = .49;
const LID_START = SNAP - .23;
const WATCH_TAIL = SNAP + .16;
const HINGE_X = 191;
/** When each painted cel between the reflection and the glare comes on, as a share of the sweep; then the glare. */
const GLARE_CELS = [.2, .38, .56] as const;

/** The inside of the painted lid in the open watch close-up. */
function lidOutline(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(106, 77);
  ctx.bezierCurveTo(145, 71, 178, 134, 190, 204);
  ctx.bezierCurveTo(202, 260, 183, 295, 154, 298);
  ctx.bezierCurveTo(116, 303, 77, 233, 70, 170);
  ctx.bezierCurveTo(61, 123, 73, 84, 106, 77);
  ctx.closePath();
}

/** The lamp crosses the glass in one sweep. Its brightest reflection covers the cut between poses. */
function lampSweep(ctx: CanvasRenderingContext2D, age: number) {
  const sweep = smoothstep(0, GLARE_SWEEP, age);
  const strength = Math.sin(Math.PI * sweep);
  const x = 181 + 143 * sweep, y = 405 - 183 * sweep;
  const spill = ctx.createRadialGradient(x, y, 4, x, y, 182);
  spill.addColorStop(0, `rgba(255,235,184,${.51 * strength})`);
  spill.addColorStop(.52, `rgba(238,165,83,${.17 * strength})`);
  spill.addColorStop(1, '#eab27900');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = spill;
  ctx.fillRect(x - 182, y - 182, 364, 364);
  ctx.restore();
}

/** The pieces of a painting are in its own pixels, and it is shown from 2 px inside its cel. */
function inItsPixels(ctx: CanvasRenderingContext2D, draw: () => void) {
  ctx.save();
  ctx.scale(512 / 508, 512 / 508);
  ctx.translate(-2, -2);
  draw();
  ctx.restore();
}

/** The watch belongs to the second paid search. Reading the scene spends no daylight. */
export class ChiefStation {
  private readonly canvas = el('canvas', { class: 'chief-cel' });
  private readonly frame = el('div', { class: 'chief-frame' }, [this.canvas]);
  /** The station's colours, out of focus, on either side of the painting. */
  private readonly around = ambient(this.canvas);
  private readonly painting = new Image();
  /** The lamp swinging round, once decoded. */
  private turning: HTMLImageElement | null = null;
  /** What moves on the two pictures where he waits for you, once decoded (tools/close-ups.py). */
  private alive: Sheet | null = null;
  /** The one of these two that is shown, without what moves on it. */
  private emptied: HTMLCanvasElement | null = null;
  private readonly beat = new Beat();
  /** Seconds lived on the picture of now, when it is one of those two, and when his whistle was cut short. */
  private waited = 0;
  private hushed = Infinity;
  private readonly caption = el('p', { class: 'chief-caption' });
  private readonly root: HTMLDialogElement;
  private readonly still = calmMotion();
  private pose: Pose;
  private paintingState: 'loading' | 'ready' | 'missing' = 'loading';
  private time = 0;
  private watchAudible = false;

  constructor(host: HTMLElement, greeting: string | null,
    /** What the day's note says under his greeting. */
    note: string,
    /** The day of his night: the same paintings, with the blood gone from them. */
    pale: boolean, dismiss: () => void, leave: () => void) {
    const welcome = greeting !== null;
    this.pose = welcome ? 'welcome' : 'reflection';
    // Lived as the scenes of the house are (scenes/lived-scene.ts): the station is the screen, what the Chief does
    // is told at its foot, with what Hugo can still do here as the next line. The way back to the wagon is at the top left.
    const stay = el('button', { class: 'btn-primary', text: welcome ? line('Fouiller le poste', 'Search the station') : line('Voir le coffre', 'Check the boot'), onClick: dismiss });
    const go = el('button', { class: 'lived-leave', text: S().loc.leave, onClick: leave });
    go.setAttribute('aria-label', S().loc.leave);
    const title = el('h2', { text: S().neighbor.chief.name });
    title.tabIndex = -1;
    this.caption.classList.add('lived-note');
    this.root = el('dialog', { class: 'lived chief-station' }, [
      el('header', { class: 'find-heading lived-top' }, [go, title]),
      el('div', { class: 'lived-picture chief-picture' }, [this.around.node, this.frame]),
      el('div', { class: 'lived-story' }, [
        this.caption, welcome ? el('p', { class: 'chief-note', text: note }) : null,
        el('div', { class: 'lived-choices' }, [stay]),
      ]),
    ]);
    this.root.setAttribute('aria-label', S().neighbor.chief.name);
    this.caption.setAttribute('role', 'status');
    this.frame.setAttribute('aria-hidden', 'true');
    this.frame.classList.toggle('pale', pale);
    this.canvas.width = this.canvas.height = 512;
    const fallback = assetUrl('por_chief_alive');
    if (fallback) this.frame.style.backgroundImage = `url("${fallback}")`;
    this.painting.src = paintingUrl;
    void this.painting.decode().then(() => {
      this.paintingState = 'ready';
      if (this.root.isConnected) this.draw();
    }, () => { this.paintingState = 'missing'; });
    if (!this.still) {
      const turning = new Image();
      turning.src = glareUrl;
      void turning.decode().then(() => { this.turning = turning; }, () => undefined);
      const alive = new Image();
      alive.src = aliveUrl;
      void alive.decode().then(() => { this.alive = { img: alive }; }, () => undefined);
    }
    this.show(this.pose, greeting);
    // The keys of the place behind are not for this scene. Escape stays at the station, which costs nothing; the way
    // back to the refuge is only ever pressed.
    this.root.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); dismiss(); }
    });
    this.root.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
    host.append(this.root);
    this.root.showModal();
    // The focus goes to the scene's name: nothing in it is pointed out from code.
    title.focus({ preventScroll: true });
    void audio.prepareSample('chief_watch');
    void audio.prepareSample('whistle');
  }

  private show(pose: Pose, greeting: string | null = null): void {
    this.pose = pose;
    this.waited = 0;
    this.frame.dataset.pose = pose;
    switch (pose) {
      case 'welcome': this.caption.textContent = greeting; break;
      case 'reflection': this.caption.textContent = line('Dans la vitre, il vous surveille encore.', 'His reflection is still watching you.'); break;
      case 'glare': this.caption.textContent = line('La lampe pivote. Dans la vitre, le Chef détourne les yeux.', 'The lamp swings round. In the glass, the Chief turns his eyes away.'); break;
      case 'watch': this.caption.textContent = line('Son pouce se pose sur le couvercle.', 'His thumb rests on the lid.'); break;
      case 'snap': this.caption.textContent = line('La montre claque.', 'The watch snaps shut.'); break;
      case 'door':
        this.caption.textContent = line('Deux coups de sifflet. Du doigt, il vous montre la sortie.', 'Two blasts on the whistle. He points you to the door.');
        audio.play('whistle', .66);
        break;
    }
    this.draw();
  }

  update(dt: number): void {
    if (this.paintingState === 'loading' || document.hidden || !document.hasFocus()) return;
    if (this.pose === 'welcome' || this.pose === 'door') {
      // His welcome begins once he can move. At the door the whistle waits for nobody, and he is as far as it is.
      if (this.alive || this.pose === 'door') this.waited += dt;
      // The colours around him stay as they are: nothing that moves here would change them.
      if (this.alive && this.beat.due(dt)) this.paint();
      return;
    }
    const before = this.time;
    this.time += dt;
    const pose = this.time < GLARE ? 'reflection' : this.time < WATCH ? 'glare'
      : this.time < SNAP ? 'watch' : this.time < WATCH_SOUND + BOSS.chief.watchLead ? 'snap' : 'door';
    // The sample begins with the lid moving. Its metal tick lands a tenth of a second later.
    if (!this.watchAudible && this.time >= WATCH_SOUND && before < SNAP && this.time < WATCH_TAIL) {
      audio.play('chief_watch', .91, 1, Math.max(0, before - WATCH_SOUND));
      this.watchAudible = true;
    }
    if (pose !== this.pose) this.show(pose);
    else if (!this.still && ((pose === 'glare' && before < GLARE + GLARE_SWEEP)
      || (pose === 'watch' && this.time >= LID_START) || (pose === 'snap' && before < WATCH_TAIL))) this.draw();
  }

  private draw(): void {
    this.paint();
    this.around.refresh();
  }

  private paint(): void {
    if (this.paintingState !== 'ready') return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const sw = this.painting.naturalWidth / 3, sh = this.painting.naturalHeight / 2;
    const cel = (index: number, on = ctx) => on.drawImage(this.painting, index % 3 * sw + 2, Math.floor(index / 3) * sh + 2, sw - 4, sh - 4, 0, 0, 512, 512);
    if (this.still) { cel(CEL[this.pose]); return; }
    if (this.pose === 'glare') {
      const age = this.time - GLARE;
      // The lamp swings up and the reflection turns from it on two painted cels between the two paintings
      // (tools/chief-cels.py), under the sweep; without them the sweep covers a cut.
      const step = GLARE_CELS.filter(at => age >= at * GLARE_SWEEP).length;
      if (!this.turning) cel(age < GLARE_SWEEP * .46 ? CEL.reflection : CEL.glare);
      else if (step === 0) cel(CEL.reflection);
      else if (step > GLARE_CELS.length - 1) cel(CEL.glare);
      // Cut with the same 2 px inset as the paintings' cels, so the window does not move by a pixel.
      else ctx.drawImage(this.turning, (step - 1) * 512 + 2, 2, 508, 508, 0, 0, 512, 512);
      if (age < GLARE_SWEEP) lampSweep(ctx, age);
      return;
    }
    const { alive, pose } = this;
    if (alive && (pose === 'welcome' || pose === 'door')) {
      this.emptied ??= kept(this.canvas, on => {
        cel(CEL[pose], on);
        inItsPixels(on, () => empty(on, alive, pose));
      });
      ctx.drawImage(this.emptied, 0, 0);
      inItsPixels(ctx, () => {
        if (pose === 'door') drawDoor(ctx, alive, this.waited, this.hushed);
        else drawWelcome(ctx, alive, this.waited);
      });
      return;
    }
    cel(CEL[pose]);
    if (this.pose === 'watch' && this.time > LID_START) {
      const swing = smoothstep(LID_START, SNAP, this.time);
      // The window onto the open lid is replaced with the registered closed plate as the lid leaves it.
      ctx.save();
      lidOutline(ctx); ctx.clip();
      cel(CEL.snap);
      ctx.restore();
      ctx.save();
      ctx.translate(HINGE_X, 0);
      ctx.scale(Math.max(.035, Math.abs(Math.cos(Math.PI * swing))), 1);
      ctx.translate(-HINGE_X, 0);
      if (swing < .5) lidOutline(ctx);
      else {
        ctx.beginPath();
        ctx.ellipse(304, 211, 105, 113, -.035, 0, Math.PI * 2);
      }
      ctx.clip();
      cel(swing < .5 ? CEL.watch : CEL.snap);
      ctx.restore();
      return;
    }
    if (this.pose === 'snap' && this.time < WATCH_TAIL) {
      const age = this.time - SNAP;
      ctx.strokeStyle = `rgba(255,235,171,${.62 * (1 - smoothstep(0, WATCH_TAIL - SNAP, age))})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(305, 211, 97, 104, -.035, 3.75 - age * 5, 4.86 - age * 5);
      ctx.stroke();
    }
  }

  pause(): void {
    audio.fadeOut('chief_watch', .025);
    this.watchAudible = false;
    if (this.pose !== 'door') return;
    audio.fadeOut('whistle', .04);
    this.hushed = Math.min(this.hushed, this.waited);
  }

  close(then?: () => void): void {
    this.pause();
    leaveScene(this.root, () => {
      this.root.remove();
      then?.();
    });
  }
}
