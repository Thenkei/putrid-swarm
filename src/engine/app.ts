// Application shell: one canvas, one HUD layer, one active scene, one fixed-step loop.

import { archiveReplay, type Replay } from './replays';
import { CampaignStorage, type Checkpoint } from './campaign-storage';
import { S } from './i18n';
import type { GameState, LocationId } from '../core/types';
import { shedInYard } from '../core/shed-time';
import { audio, type Sfx } from './audio';
import { el } from './dom';
import { hearKey } from './keys';

export const STAGE_W = 1280;
export const STAGE_H = 720;
const MAX_FRAME = 0.1;

export interface Pointer {
  x: number;
  y: number;
  down: boolean;
  overCanvas: boolean;
}

interface Contact { id: number; x: number; y: number }
export interface Pinch { x: number; y: number; span: number }

function pinchOf([a, b]: [Contact, Contact]): Pinch {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y) };
}

export interface Scene {
  enter?(): void;
  exit?(): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  onPointerDown?(pointer: Pointer, event: PointerEvent): void;
  onPointerMove?(pointer: Pointer): void;
  onPointerUp?(pointer: Pointer): void;
  /** End an interrupted gesture without committing its release action. */
  onPointerCancel?(): void;
  onKeyDown?(code: string, event: KeyboardEvent): void;
  onKeyUp?(code: string, event: KeyboardEvent): void;
  /** The window lost focus or the document was hidden. */
  onBlur?(): void;
  /** F1 stops frame updates. Scenes also own captured gestures and real-time clocks. */
  onHelpOpen?(): void;
  onHelpClose?(): void;
  /** The keyboard turned out not to be the one guessed: key labels on screen are out of date. */
  onKeyLabels?(): void;
  onWheel?(deltaY: number, pointer: Pointer): void;
  /** A pair of fingers replaces a press. Neither release should trigger a click. */
  startPinch?(from: Pinch): (to: Pinch) => void;
}

export class App {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly ui: HTMLElement;
  readonly pointer: Pointer = { x: 0, y: 0, down: false, overCanvas: false };
  /** The campaign. Null until a run is started or loaded. */
  private campaign: GameState | null = null;
  get state(): GameState | null { return this.campaign; }
  set state(next: GameState | null) { this.campaign = next && this.recordDiscoveries(next); }
  time = 0;

  private scene: Scene | null = null;
  private readonly stage: HTMLElement;
  private readonly toastHost: HTMLElement;
  private readonly saves = new CampaignStorage();
  private readonly saveStatus = el('div', { class: 'save-status' });
  private scale = 1;
  private dpr = 1;
  private last = 0;
  private fade = 0;
  private fadeTarget = 0;
  private pendingScene: (() => Scene) | null = null;
  private cutPending = false;
  private canvasPointer: { id: number; button: number; buttons: number; touch: boolean } | null = null;
  private pinch: { contacts: [Contact, Contact]; move: (to: Pinch) => void } | null = null;
  private clientPointer: { x: number; y: number } | null = null;
  private help: HTMLDialogElement | null = null;

  constructor(private readonly recordDiscoveries: (state: GameState) => GameState) {
    this.canvas = document.getElementById('game') as HTMLCanvasElement;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.ui = document.getElementById('ui') as HTMLElement;
    this.stage = document.getElementById('stage') as HTMLElement;
    this.toastHost = document.getElementById('toast') as HTMLElement;
    this.saveStatus.setAttribute('role', 'status');
    this.stage.append(this.saveStatus);

    window.addEventListener('resize', () => this.resize());
    this.resize();

    const toStage = (event: PointerEvent | WheelEvent): void => {
      // A mouse cursor stays on screen when the viewport changes. A touch ends with its gesture.
      this.clientPointer = event instanceof PointerEvent && event.pointerType === 'touch'
        ? null : { x: event.clientX, y: event.clientY };
      // A captured finger keeps dispatching to the canvas even over a panel or the letterbox.
      const captured = event instanceof PointerEvent && this.canvas.hasPointerCapture(event.pointerId);
      const target = captured ? document.elementFromPoint(event.clientX, event.clientY) : event.target;
      this.locatePointer(event.clientX, event.clientY, target);
    };
    this.canvas.addEventListener('pointerdown', (event) => {
      if (this.pendingScene || this.pinch) return;
      const touch = event.pointerType === 'touch';
      if (!event.isPrimary && touch && this.canvasPointer?.touch && this.scene?.startPinch) {
        const first = { id: this.canvasPointer.id, x: this.pointer.x, y: this.pointer.y };
        this.cancelPointer();
        const contacts: [Contact, Contact] = [first, { id: event.pointerId, ...this.stagePoint(event.clientX, event.clientY) }];
        this.pinch = { contacts, move: this.scene.startPinch(pinchOf(contacts)) };
        event.preventDefault();
        return;
      }
      if (!event.isPrimary || this.canvasPointer !== null) return;
      audio.unlock();
      toStage(event);
      this.canvasPointer = { id: event.pointerId, button: event.button, buttons: event.buttons, touch };
      this.pointer.down = true;
      this.scene?.onPointerDown?.(this.pointer, event);
    });
    const finishPointer = (event: PointerEvent) => {
      toStage(event);
      this.canvasPointer = null;
      this.pointer.down = false;
      if (!this.pendingScene) this.scene?.onPointerUp?.(this.pointer);
      if (event.pointerType === 'touch' && this.pointer.overCanvas) {
        this.pointer.overCanvas = false;
        if (!this.pendingScene) this.scene?.onPointerMove?.(this.pointer);
      }
    };
    window.addEventListener('pointermove', (event) => {
      if (this.help) return;
      if (this.pinch) {
        const contact = this.pinch.contacts.find(p => p.id === event.pointerId);
        if (!contact || this.pendingScene) return;
        Object.assign(contact, this.stagePoint(event.clientX, event.clientY));
        this.pinch.move(pinchOf(this.pinch.contacts));
        return;
      }
      const held = this.canvasPointer;
      // A finger left over after a pinch or a cancellation cannot hover.
      if (!held && event.pointerType === 'touch' && this.scene?.startPinch) return;
      if (!event.isPrimary || (held && held.id !== event.pointerId)) return;
      if (held && !(event.buttons & held.buttons)) {
        // Releasing the initiating button while another is down generates pointermove.
        if (event.button === held.button && event.buttons !== 0) {
          finishPointer(event);
          return;
        }
        // A mouse can be released outside this window and return without a pointerup.
        this.cancelPointer();
      }
      toStage(event);
      if (!this.pendingScene) this.scene?.onPointerMove?.(this.pointer);
    });
    window.addEventListener('pointerup', (event) => {
      if (this.pinch?.contacts.some(p => p.id === event.pointerId)) this.pinch = null;
      if (event.pointerId !== this.canvasPointer?.id) return;
      if (event.button === this.canvasPointer.button) finishPointer(event);
      else this.cancelPointer();
    });
    const cancel = (event: PointerEvent) => {
      if (event.pointerId === this.canvasPointer?.id || this.pinch?.contacts.some(p => p.id === event.pointerId)) this.cancelPointer();
    };
    window.addEventListener('pointercancel', cancel);
    this.canvas.addEventListener('lostpointercapture', cancel);
    this.canvas.addEventListener('wheel', (event) => {
      // Chrome rounds WheelEvent coordinates down to whole CSS pixels, even
      // when the last pointer sample was fractional. Keep that precise aim.
      const last = this.clientPointer;
      if (last && Math.floor(last.x) === event.clientX && Math.floor(last.y) === event.clientY) {
        this.locatePointer(last.x, last.y, event.target);
      } else toStage(event);
      // A typical desktop notch is three lines or about 120 pixels. Read
      // deltaMode first so browsers reporting lines keep their native units.
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 120 : 1;
      if (!this.pendingScene) this.scene?.onWheel?.(event.deltaY * unit, this.pointer);
      event.preventDefault();
    }, { passive: false });
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('keydown', (event) => {
      if (this.pendingScene) return;
      audio.unlock();
      if (event.repeat) return;
      // What the key types is what is printed on it: the prompts follow the keyboard actually in use.
      if (hearKey(event.code, event.key)) this.scene?.onKeyLabels?.();
      this.scene?.onKeyDown?.(event.code, event);
    });
    window.addEventListener('keyup', (event) => this.scene?.onKeyUp?.(event.code, event));
    const blur = () => {
      this.closeHelp();
      this.clientPointer = null;
      this.cancelPointer();
      this.scene?.onBlur?.();
    };
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) blur();
    });
    this.ui.addEventListener('pointerdown', () => audio.unlock(), true);
  }

  /** Intercept F1 before even a focused modal can take the shortcut. Native
   * modal focus keeps pointer clicks out of the game and restores focus on release. */
  bindHelp(build: () => HTMLDialogElement): void {
    window.addEventListener('keydown', event => {
      if (this.help) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.code === 'Escape') this.closeHelp();
        return;
      }
      if (event.code !== 'F1' || event.altKey || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat || this.pendingScene || event.isComposing) return;
      this.cancelPointer();
      this.scene?.onHelpOpen?.();
      this.help = build();
      document.body.append(this.help);
      this.help.showModal();
    }, true);
    window.addEventListener('keyup', event => {
      if (event.code !== 'F1') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.closeHelp();
    }, true);
  }

  private closeHelp(): void {
    if (!this.help) return;
    this.help.close();
    this.help.remove();
    this.help = null;
    this.scene?.onHelpClose?.();
    this.refreshPointer();
  }

  private cancelPointer(): void {
    this.pinch = null;
    if (this.canvasPointer === null) return;
    this.canvasPointer = null;
    this.pointer.down = false;
    this.pointer.overCanvas = false;
    this.scene?.onPointerCancel?.();
  }

  private stagePoint(clientX: number, clientY: number): { x: number; y: number } {
    // On small screens the yard resizes just the painted part of the canvas.
    // Use the same bounds for taps, dragging and both fingers of a pinch.
    const rect = this.canvas.getBoundingClientRect();
    return { x: (clientX - rect.left) * STAGE_W / rect.width, y: (clientY - rect.top) * STAGE_H / rect.height };
  }

  private locatePointer(clientX: number, clientY: number, target: EventTarget | null): void {
    Object.assign(this.pointer, this.stagePoint(clientX, clientY));
    this.pointer.overCanvas = target === this.canvas;
  }

  private resize(): void {
    // Stage coordinates change under a held button. Reframe without committing the old gesture.
    this.cancelPointer();
    this.scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
    this.stage.style.setProperty('--stage-scale', String(this.scale));
    this.stage.style.transform = `translate(-50%, -50%) scale(${this.scale})`;
    this.dpr = Math.min(2, Math.max(1, (window.devicePixelRatio || 1) * Math.min(1.5, this.scale)));
    this.canvas.width = Math.round(STAGE_W * this.dpr);
    this.canvas.height = Math.round(STAGE_H * this.dpr);
    this.refreshPointer();
  }

  /** Re-evaluate the stationary cursor after a stage resize or a covering panel closes. */
  refreshPointer(): void {
    if (!this.clientPointer) return;
    const { x, y } = this.clientPointer;
    this.locatePointer(x, y, document.elementFromPoint(x, y));
    if (!this.pendingScene) this.scene?.onPointerMove?.(this.pointer);
  }

  /** Device pixels per stage unit; offscreen layers use it to stay sharp. */
  get pixelRatio(): number {
    return this.dpr;
  }

  start(scene: Scene): void {
    this.swap(scene);
    this.last = performance.now();
    const frame = (now: number): void => {
      const dt = Math.min(MAX_FRAME, (now - this.last) / 1000);
      this.last = now;
      this.tick(dt);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** Play a delayed cue only while the scene that requested it is still active. */
  playSceneCue(effect: Sfx, delayMs: number): void {
    const owner = this.scene;
    window.setTimeout(() => {
      if (owner === this.scene && !this.pendingScene) audio.play(effect);
    }, delayMs);
  }

  /** Switches scene behind a short fade to black. */
  go(factory: () => Scene, transition: 'fade' | 'cut' = 'fade'): void {
    if (this.pendingScene) return;
    this.pendingScene = factory;
    this.ui.inert = true;
    // The replay control lives outside the HUD. A press during a transition
    // would otherwise reach go() while there is already a scene queued.
    if (this.replayOrigin) this.replayOrigin.exit.hidden = true;
    this.cutPending = transition === 'cut';
    this.fadeTarget = this.cutPending ? 0 : 1;
  }

  private swap(scene: Scene): void {
    this.closeHelp();
    this.cancelPointer();
    this.scene?.exit?.();
    this.ui.replaceChildren();
    this.ui.inert = false;
    this.pointer.down = false;
    this.clearToast();
    this.scene = scene;
    if (this.replayOrigin) this.replayOrigin.exit.hidden = false;
    scene.enter?.();
  }

  private tick(dt: number): void {
    // The animation-frame clock keeps advancing. No catch-up on release.
    if (this.help) return;
    this.time += dt;
    try {
      if (this.fade !== this.fadeTarget) {
        const step = dt / 0.22;
        this.fade = this.fadeTarget > this.fade ? Math.min(this.fadeTarget, this.fade + step) : Math.max(this.fadeTarget, this.fade - step);
      }
      // A scene may request its successor during enter(), while the screen is already black.
      if (this.pendingScene && (this.fade === 1 || this.cutPending)) {
        const factory = this.pendingScene;
        this.pendingScene = null;
        this.cutPending = false;
        this.fadeTarget = 0;
        this.swap(factory());
      }
      this.scene?.update(dt);
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, STAGE_W, STAGE_H);
      this.scene?.render(ctx);
      if (this.fade > 0) {
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.globalAlpha = this.fade;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        ctx.globalAlpha = 1;
      }
      this.ui.style.opacity = String(1 - this.fade);
    } catch (error) {
      // A scene bug must be loud in the console but must not freeze the loop silently.
      console.error('[app] frame failed', error);
    }
  }

  // ───────────────────────────── Feedback ─────────────────────────────

  clearToast(): void {
    this.toastHost.replaceChildren();
  }

  toast(message: string, kind: 'info' | 'error' | 'good' = 'info'): void {
    if (!message) return;
    const node = el('div', { class: `toast toast-${kind}`, text: message });
    this.toastHost.replaceChildren(node);
    window.setTimeout(() => node.classList.add('toast-out'), 2200);
    window.setTimeout(() => node.remove(), 2700);
  }

  // ───────────────────────────── Persistence ─────────────────────────────

  private replayOrigin: { state: GameState | null; exit: HTMLElement } | null = null;
  private chapterEntry: { id: Replay; state: GameState } | null = null;
  get replaying() { return this.replayOrigin !== null; }

  stageChapter(id: Replay) {
    if (!this.replaying && this.state) this.chapterEntry = { id, state: this.state };
  }

  beginReplay(state: GameState, exit: HTMLElement) {
    if (this.replaying) return;
    this.replayOrigin = { state: this.state, exit };
    this.campaign = state;
    document.body.append(exit);
  }

  leaveReplay() {
    this.chapterEntry = null;
    if (!this.replayOrigin) return;
    this.replayOrigin.exit.remove();
    this.campaign = this.replayOrigin.state;
    this.replayOrigin = null;
  }

  history(state: GameState): Checkpoint[] {
    if (this.replaying) return [];
    return this.saves.history(state);
  }

  rewind(point: Checkpoint, state: GameState): void {
    if (this.replaying) return;
    this.saves.rewind(point);
    this.state = state;
    this.save();
  }

  save(moment?: 'outing', destination?: LocationId): void {
    if (!this.state || this.replaying) return;
    this.saves.save(this.state, moment, destination);
    // A close-up in the shed can save a photograph before the chapter ends.
    if (this.chapterEntry && !shedInYard(this.state) && (this.state.phase === 'day' || this.state.phase === 'lost')) {
      const { id, state } = this.chapterEntry;
      this.chapterEntry = null;
      if (state.seed === this.state.seed) archiveReplay(id,state);
    }
    this.updateSaveStatus();
  }

  loadSave(): GameState | null {
    const state = this.saves.load();
    this.updateSaveStatus();
    return state;
  }

  clearSave(): void {
    if (this.replaying) return;
    this.saves.clear();
    this.updateSaveStatus();
  }

  private updateSaveStatus(): void {
    const scope = this.saves.scope;
    const message = scope === 'device' ? '' : S().saveStatus[scope];
    if (this.saveStatus.textContent !== message) this.saveStatus.textContent = message;
  }
}
