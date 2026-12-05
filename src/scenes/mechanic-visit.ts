import paintingUrl from '../assets/mechanic-workshop.webp';
import { BOSS } from '../core/data/enemies';
import type { NeighborMeeting } from '../core/game';
import { smoothstep } from '../core/math';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line, S } from '../engine/i18n';
import { calmMotion } from '../render/lighting';
import { costLine } from './common';
import './mechanic-visit.css';

const CHAIN_START = 1.35;
const CHAIN_STILL = CHAIN_START + BOSS.mechanic.chainSeconds;
const TAUT_SECONDS = 1.15;
/** Long enough to read where he looks once the moped is gone, before the gift takes the caption. */
const STAIN_SECONDS = 2.6;
const GIFT_SECONDS = 1.5;
const CHAIN_SETTLE = .36;
const PENCIL_SECONDS = .55;
type Pose = 'stop' | 'drag' | 'taut' | 'gift' | 'invoice';

/** Fixed margins around the painted chain, hand and pencil. Only the pixels inside each margin deform. */
const PATCH = {
  drag: { top: .27, full: .82, outerLeft: .33, left: .42, right: .73, outerRight: .86 },
  taut: { top: .28, full: .93, outerLeft: .37, left: .43, right: .62, outerRight: .70 },
  gift: { top: .29, full: .70, outerLeft: .015, left: .11, right: .81, outerRight: .9 },
  invoice: { top: .38, full: .76, outerLeft: .02, left: .15, right: .41, outerRight: .47 },
} as const;
/** Something Hugo can ask him about: the moped, the canvas case. Each answer is said once, in order. */
export interface MechanicQuestion {
  readonly label: string;
  /** What he has left to answer, in order. None once all is said. */
  readonly answers: readonly string[];
  /** One of them has just been given: the scene that owns the game counts it. */
  readonly heard: () => void;
}
interface Asking { readonly question: MechanicQuestion; readonly button: HTMLButtonElement; given: number }
const VOICE_CHANNEL = 'mechanic-bill';

/** Gérard bills on a voice channel of his own. */
function sayMechanicBill(): void {
  audio.sayOn(VOICE_CHANNEL, 'vo_mechanic_bill', 1);
}

/** Closing his card cuts him short. */
function hushMechanicBill(): void {
  audio.hushOn(VOICE_CHANNEL, .03);
}

/** A visit is already booked at arrival. These gestures only show what the mechanic did. */
export class MechanicVisit {
  private readonly painting = new Image();
  private readonly canvas = el('canvas', { class: 'mechanic-cels' });
  private readonly frame = el('div', { class: 'mechanic-frame' }, [this.canvas]);
  private readonly caption = el('p', { class: 'mechanic-caption' });
  private readonly note = el('p', { class: 'mechanic-note' });
  private readonly cargo = el('p', { class: 'mechanic-cargo' });
  private readonly root: HTMLElement;
  private readonly still = calmMotion();
  private readonly searchButton: HTMLButtonElement;
  /** One button per question he still has an answer to; shown once the card has come to rest. */
  private asking: Asking[] = [];
  private heard = 0;
  private readonly handover: number;
  private readonly invoice: number;
  private age = 0;
  private pose: Pose = 'stop';
  private prepared = false;
  private sampleWait = .45;
  private playing = false;

  constructor(host: HTMLElement, private readonly meeting: NeighborMeeting, search: () => void, leave: () => void,
    /** His moped is no longer against the wall. He does not know where it went. */
    private readonly mopedGone = false,
    /** What the day's note says once the pencil is down. */
    note = '',
    /** The day of his night: the same paintings, with the blood gone from them. */
    pale = false,
    /** What Hugo can still ask him about. A question with nothing left to answer has no button. */
    questions: readonly MechanicQuestion[] = []) {
    this.handover = CHAIN_STILL + (mopedGone ? STAIN_SECONDS : TAUT_SECONDS);
    this.invoice = this.handover + GIFT_SECONDS;
    const searchButton = el('button', { class: 'btn btn-primary', text: line('Fouiller le garage', 'Search the garage'), onClick: search });
    this.searchButton = searchButton;
    for (const question of questions) {
      if (question.answers.length === 0) continue;
      const asking: Asking = { question, given: 0, button: el('button', { class: 'btn', text: question.label, onClick: () => this.ask(asking) }) };
      this.asking.push(asking);
    }
    // His answers take the note's place: it is announced as the caption is.
    if (this.asking.length > 0) this.note.setAttribute('role', 'status');
    const leaveButton = el('button', { class: 'btn', text: S().loc.leave, onClick: leave });
    const body = el('div', { class: 'mechanic-copy' }, [
      el('h2', { text: S().neighbor.mechanic.name }), this.caption, this.note, this.cargo,
      el('div', { class: 'mechanic-actions' }, [searchButton, ...this.asking.map(asking => asking.button), leaveButton]),
    ]);
    this.root = el('div', { class: 'modal mechanic-visit' }, [el('div', { class: 'card mechanic-card' }, [this.frame, body])]);
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', S().neighbor.mechanic.name);
    this.caption.setAttribute('role', 'status');
    this.frame.setAttribute('aria-hidden', 'true');
    this.frame.classList.toggle('pale', pale);
    this.canvas.width = 690;
    this.canvas.height = 460;
    const portrait = assetUrl('por_mechanic_alive');
    if (portrait) this.frame.style.backgroundImage = `url("${portrait}")`;
    this.painting.addEventListener('load', () => this.draw(), { once: true });
    this.painting.src = paintingUrl;
    if (meeting.first) {
      this.cargo.append(costLine(meeting.gift, undefined, '+'));
      this.note.textContent = note;
    }
    this.root.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.stopPropagation(); search(); }
      if (event.key === 'Tab') {
        event.preventDefault();
        const stops = [searchButton, ...this.asking.map(asking => asking.button), leaveButton].filter(button => !button.hidden);
        const at = stops.indexOf(document.activeElement as HTMLButtonElement);
        const step = event.shiftKey ? stops.length - 1 : 1;
        stops[((at < 0 && event.shiftKey ? 0 : at) + step) % stops.length]!.focus();
      }
    });
    host.append(this.root);
    this.show('stop');
    searchButton.focus({ preventScroll: true });
    void audio.prepareSample('mechanic_chain').then(() => { this.prepared = true; });
    if (meeting.first) void audio.prepareSample('vo_mechanic_bill');
  }

  private show(pose: Pose): void {
    this.pose = pose;
    this.frame.dataset.pose = pose;
    this.draw();
    this.cargo.hidden = pose !== 'invoice' && pose !== 'gift';
    // The note belongs under the pencil stroke, on the first visit of the day. An answer of his stays up.
    this.note.hidden = this.heard === 0 && (pose !== 'invoice' || !this.note.textContent);
    // The question waits for the card to come to rest, so that it never cuts his gestures short.
    for (const { button } of this.asking) button.hidden = pose !== 'invoice' && (this.meeting.first || pose !== 'taut');
    switch (pose) {
      case 'stop':
        this.caption.textContent = line('Une paume noire de cambouis vous barre le passage. « Bougez pas. »', 'He holds up a palm black with grease. “Hold it.”');
        break;
      case 'drag':
        this.caption.textContent = line('La chaîne du palan racle le fer.', 'The hoist chain rasps against the iron.');
        break;
      case 'taut':
        this.caption.textContent = (this.mopedGone
          ? line('Les maillons se tendent. Il fixe la tache d’huile de sa mob.', 'The links pull tight. He eyes the oil stain his moped left.')
          : line('Les maillons se tendent. Silence.', 'The links pull tight. Silence.')) + (this.meeting.first ? '' : ' ' + S().neighbor.mechanic.later);
        break;
      case 'gift':
        this.caption.textContent = this.meeting.gift.springs
          ? line('Du bout des doigts, il fait rouler un ressort vers vous.', 'With two fingers he rolls a spring across the bench to you.')
          : line('Il pousse deux bouts de ferraille à portée de votre main.', 'He pushes two pieces of scrap metal within reach.');
        break;
      case 'invoice':
        this.caption.textContent = line('Un trait de crayon sur le carbone. ', 'His pencil presses through the carbon copy. ') + S().voice.vo_mechanic_bill;
        sayMechanicBill();
    }
  }

  /** His next answer, on screen only: these have no voice, and his billing line is not said again. */
  private ask(asking: Asking): void {
    const answer = asking.question.answers[asking.given];
    if (answer === undefined || !this.asking.includes(asking)) return;
    // A short answer in place of a long note would shrink the card under the pointer.
    if (!this.note.hidden) this.note.style.minHeight = `${this.note.offsetHeight}px`;
    asking.given += 1;
    this.heard += 1;
    this.note.textContent = answer;
    this.note.hidden = false;
    asking.question.heard();
    if (asking.given < asking.question.answers.length) return;
    const focused = document.activeElement === asking.button;
    asking.button.remove();
    this.asking = this.asking.filter(other => other !== asking);
    if (focused) (this.asking[0]?.button ?? this.searchButton).focus({ preventScroll: true });
  }

  update(dt: number): void {
    if (document.hidden || !document.hasFocus()) return;
    if (this.pose === 'invoice' && (this.still || this.age >= this.invoice + PENCIL_SECONDS)) return;
    if (!this.meeting.first && this.pose === 'taut' && (this.still || this.age >= CHAIN_STILL + CHAIN_SETTLE)) return;
    if (!this.painting.complete) return;
    const before = this.age;
    this.age += dt;
    if (this.age >= CHAIN_START && this.age < CHAIN_STILL) {
      if (!this.prepared && this.sampleWait > 0) {
        this.sampleWait -= dt;
        this.age = CHAIN_START;
        return;
      }
      if (!this.playing) {
        this.playing = true;
        audio.play('mechanic_chain', .82, 1, Math.max(0, this.age - CHAIN_START - dt));
      }
    } else if (this.playing) this.pause();
    const pose = this.age < CHAIN_START ? 'stop' : this.age < CHAIN_STILL ? 'drag'
      : this.age < this.handover || !this.meeting.first ? 'taut' : this.age < this.invoice ? 'gift' : 'invoice';
    if (pose !== this.pose) this.show(pose);
    else if (!this.still && (pose === 'drag' || (pose === 'taut' && before < CHAIN_STILL + CHAIN_SETTLE)
      || (pose === 'gift' && before < this.handover + .79) || pose === 'invoice')) this.draw();
  }

  private draw(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx || !this.painting.complete || !this.painting.naturalWidth) return;
    const cel = this.pose === 'stop' ? 0 : this.pose === 'drag' ? 1 : this.pose === 'taut' ? 2
      : this.pose === 'invoice' ? 5 : this.meeting.gift.springs ? 3 : 4;
    const w = this.canvas.width, h = this.canvas.height;
    const sw = this.painting.naturalWidth / 3, sh = this.painting.naturalHeight / 2;
    const x = cel % 3 * sw, y = Math.floor(cel / 3) * sh;
    ctx.drawImage(this.painting, x, y, sw, sh, 0, 0, w, h);
    if (this.still || this.pose === 'stop') return;
    let shift = 0;
    if (this.pose === 'drag') {
      const age = this.age - CHAIN_START;
      const pull = smoothstep(0, BOSS.mechanic.chainSeconds, age);
      shift = -37 * pull + 10 * Math.sin(age * 21) * (1 - pull);
    } else if (this.pose === 'taut') {
      const age = this.age - CHAIN_STILL;
      shift = 9 * Math.sin(age * 27) * (1 - smoothstep(0, CHAIN_SETTLE, age));
    } else if (this.pose === 'gift') {
      const age = this.age - this.handover;
      shift = -43 * (1 - smoothstep(.02, .55, age))
        + (this.meeting.gift.springs ? 8 : 3) * Math.sin(Math.PI * smoothstep(.33, .79, age));
    } else {
      const ink = smoothstep(.06, PENCIL_SECONDS, this.age - this.invoice);
      shift = -6 * (1 - ink) + 1.5 * Math.sin(ink * Math.PI * 6);
    }
    if (Math.abs(shift) < .2) return;
    const patch = PATCH[this.pose];
    // The seams of the patch stay anchored to the painting. Strips taper the motion back to those seams.
    const sourceCuts = [patch.outerLeft, patch.left, patch.right, patch.outerRight];
    for (let row = Math.ceil(patch.top * h); row < h; row += 5) {
      const height = Math.min(5, h - row);
      const amount = shift * smoothstep(patch.top, patch.full, row / h);
      const sy = y + row / h * sh, rh = height / h * sh;
      const destCuts = [Math.round(patch.outerLeft * w), Math.round(patch.left * w + amount),
        Math.round(patch.right * w + amount), Math.round(patch.outerRight * w)];
      for (let i = 0; i < 3; i++) {
        const from = sourceCuts[i]!, to = sourceCuts[i + 1]!;
        const left = destCuts[i]!, right = destCuts[i + 1]!;
        ctx.drawImage(this.painting, x + from * sw, sy, (to - from) * sw, rh, left, row, right - left, height);
      }
    }
  }

  pause(): void {
    if (this.playing) audio.fadeOut('mechanic_chain', .015);
    this.playing = false;
    if (this.pose === 'invoice') hushMechanicBill();
  }

  close(): void {
    this.pause();
    this.root.remove();
  }
}
