import aliveUrl from '../assets/mechanic-alive.webp';
import billUrl from '../assets/mechanic-bill-alive.webp';
import movesUrl from '../assets/mechanic-workshop-moves.webp';
import paintingUrl from '../assets/mechanic-workshop.webp';
import { BOSS } from '../core/data/enemies';
import type { NeighborMeeting } from '../core/game';
import { assetUrl } from '../engine/assets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line, S } from '../engine/i18n';
import { readingSeconds } from '../engine/voice';
import { Beat, drawBill, drawPalm, empty, kept } from '../render/close-ups';
import type { Sheet } from '../render/cutout';
import { calmMotion } from '../render/lighting';
import MOVES from '../render/mechanic-visit-cels.json';
import { Speech } from '../render/talking';
import { costLine } from './common';
import { ambient, leaveScene } from './lived-scene';
import './mechanic-visit.css';

/** How long each picture holds by itself; what is said under it may take longer to read (`mechanicPace`). */
const STOP_SECONDS = 1.35;
const TAUT_SECONDS = 1.15;
const GIFT_SECONDS = 1.5;
const CHAIN_SETTLE = .36;
const PENCIL_SECONDS = .55;
/** How long his hand takes to bring the gift to where it lies. */
const GIFT_MOVE_SECONDS = .79;
type Pose = 'stop' | 'drag' | 'taut' | 'gift' | 'invoice';

/** What was left up long enough to be read. Said again on a later visit, it keeps the pace of the pictures. */
const read = new Set<string>();

/**
 * When each thing comes, in seconds from the start of the visit. Nothing takes the place of words that could not be read
 * yet, but the chain is not held back for its own: they stay up under the links already taut.
 */
export function mechanicPace(words: Readonly<Record<Pose, string>>, known: ReadonlySet<string>) {
  const hold = (pose: Pose, picture: number): number => Math.max(picture, known.has(words[pose]) ? 0 : readingSeconds(words[pose]));
  const chainStart = hold('stop', STOP_SECONDS);
  const silence = chainStart + hold('drag', BOSS.mechanic.chainSeconds);
  const handover = silence + hold('taut', TAUT_SECONDS);
  return { chainStart, chainStill: chainStart + BOSS.mechanic.chainSeconds, silence, handover, invoice: handover + hold('gift', GIFT_SECONDS) };
}

/** A painted move between two of the six paintings (tools/mechanic-visit-cels.py): its row of cels in the moves sheet. */
export interface MechanicMove {
  readonly row: number;
  readonly cels: number;
  /** When each cel starts, in seconds from the start of the move. */
  readonly times: readonly number[];
  /** When the painting the move ends on takes over. */
  readonly end: number;
}
export type MechanicMoveName = 'chain' | 'springs' | 'scrap' | 'invoice';
export const MECHANIC_MOVES: { readonly cellW: number; readonly cellH: number; readonly moves: Readonly<Record<MechanicMoveName, MechanicMove>> } = MOVES;

/** The cel of `move` shown `t` seconds into it, or null where the painting itself stands (before its first cel, from its end). */
export function mechanicMoveCel(move: MechanicMove, t: number): number | null {
  if (t >= move.end || t < move.times[0]!) return null;
  let cel = 0;
  while (cel + 1 < move.times.length && t >= move.times[cel + 1]!) cel += 1;
  return cel;
}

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
const BILL_LINE = 'vo_mechanic_bill';

/** Gérard bills on a voice channel of his own. Returns how long he speaks, 0 when nobody recorded him. */
const sayMechanicBill = (): number => audio.sayOn(VOICE_CHANNEL, BILL_LINE, 1);

/** How much of it has been heard, or null when nothing is. */
function billHeard(): number | null {
  const at = audio.positionOn(VOICE_CHANNEL);
  return at === null ? null : Math.max(0, at - audio.lag);
}

/** Leaving the scene cuts him short. */
function hushMechanicBill(): void {
  audio.hushOn(VOICE_CHANNEL, .03);
}

const ready = (picture: HTMLImageElement): boolean => picture.complete && picture.naturalWidth > 0;

/** A visit is already booked at arrival. These gestures only show what the mechanic did. */
export class MechanicVisit {
  private readonly painting = new Image();
  /** The moves painted between the paintings, one row of cels per move. */
  private readonly moves = new Image();
  /** What lives in the first painting, then in the last: his palm and his hoist, his jaw and his pencil. */
  private readonly alive = new Image();
  private readonly billing = new Image();
  /** The same two paintings without what lives in them. */
  private readonly emptied: { palm?: HTMLCanvasElement; bill?: HTMLCanvasElement } = {};
  private readonly beat = new Beat();
  private readonly speech = new Speech();
  /** How long his palm had been up when the pieces came that move it. */
  private late: number | null = null;
  private readonly canvas = el('canvas', { class: 'mechanic-cels' });
  private readonly frame = el('div', { class: 'mechanic-frame' }, [this.canvas]);
  /** The workshop's colours, out of focus, on either side of the painting. */
  private readonly around = ambient(this.canvas);
  private readonly caption = el('p', { class: 'mechanic-caption' });
  private readonly note = el('p', { class: 'mechanic-note' });
  private readonly cargo = el('p', { class: 'mechanic-cargo' });
  private readonly root: HTMLDialogElement;
  private readonly still = calmMotion();
  private readonly searchButton: HTMLButtonElement;
  /** The scene's name, where the focus goes: nothing in it is pointed out from code. */
  private readonly title: HTMLElement;
  /** One line per question he still has an answer to; shown once the scene has come to rest. */
  private asking: Asking[] = [];
  private heard = 0;
  private readonly words: Readonly<Record<Pose, string>>;
  private readonly pace: ReturnType<typeof mechanicPace>;
  private age = 0;
  private pose: Pose = 'stop';
  /** Whose words are up: the chain's outlast it. */
  private said: Pose = 'stop';
  private prepared = false;
  private sampleWait = .45;
  private playing = false;

  constructor(host: HTMLElement, private readonly meeting: NeighborMeeting, search: () => void, leave: () => void,
    /** His moped is no longer against the wall. He does not know where it went. */
    mopedGone = false,
    /** The day's note after the invoice, or a remark about a previous search on a return visit. */
    note = '',
    /** The day of his night: the same paintings, with the blood gone from them. */
    pale = false,
    /** What Hugo can still ask him about. A question with nothing left to answer has no button. */
    questions: readonly MechanicQuestion[] = []) {
    this.words = {
      stop: line('Une paume noire de cambouis vous barre le passage. « Bougez pas. »', 'He holds up a palm black with grease. “Hold it.”'),
      drag: line('La chaîne du palan racle le fer.', 'The hoist chain rasps against the iron.'),
      taut: (mopedGone
        ? line('Les maillons se tendent. Il fixe la tache d’huile de sa mob.', 'The links pull tight. He eyes the oil stain his moped left.')
        : line('Les maillons se tendent. Silence.', 'The links pull tight. Silence.')) + (meeting.first ? '' : ' ' + S().neighbor.mechanic.later),
      gift: meeting.gift.springs
        ? line('Du bout des doigts, il fait rouler un ressort vers vous.', 'With two fingers he rolls a spring across the bench to you.')
        : line('Il pousse deux bouts de ferraille à portée de votre main.', 'He pushes two pieces of scrap metal within reach.'),
      invoice: line('Un trait de crayon sur le carbone. ', 'His pencil presses through the carbon copy. ') + S().voice.vo_mechanic_bill,
    };
    this.pace = mechanicPace(this.words, read);
    // Lived as the scenes of the house are (scenes/lived-scene.ts): the workshop is the screen, what he does is told
    // at its foot, and what Hugo can do about it are the next lines there. The way back to the wagon is at the top left.
    const searchButton = el('button', { class: 'btn-primary', text: line('Fouiller le garage', 'Search the garage'), onClick: search });
    this.searchButton = searchButton;
    for (const question of questions) {
      if (question.answers.length === 0) continue;
      // The second click of a double click would have him say the next thing over what he has just said.
      const asking: Asking = { question, given: 0, button: el('button', { class: 'btn-primary', text: question.label,
        onClick: event => { if (event.detail < 2) this.ask(asking); } }) };
      this.asking.push(asking);
    }
    // His answers take the note's place: it is announced as the caption is.
    if (this.asking.length > 0) this.note.setAttribute('role', 'status');
    const leaveButton = el('button', { class: 'lived-leave', text: S().loc.leave, onClick: leave });
    leaveButton.setAttribute('aria-label', S().loc.leave);
    this.title = el('h2', { text: S().neighbor.mechanic.name });
    this.title.tabIndex = -1;
    this.caption.classList.add('lived-note');
    this.root = el('dialog', { class: 'lived mechanic-visit' }, [
      el('header', { class: 'find-heading lived-top' }, [leaveButton, this.title]),
      el('div', { class: 'lived-picture mechanic-picture' }, [this.around.node, this.frame]),
      el('div', { class: 'lived-story' }, [
        this.caption, this.note, this.cargo,
        el('div', { class: 'lived-choices' }, [searchButton, ...this.asking.map(asking => asking.button)]),
      ]),
    ]);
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
    this.moves.src = movesUrl;
    if (!this.still) {
      this.alive.src = aliveUrl;
      if (meeting.first) this.billing.src = billUrl;
    }
    if (meeting.first) this.cargo.append(costLine(meeting.gift, undefined, '+'));
    this.note.textContent = note;
    // The keys of the place behind are not for this scene. Escape goes on to the search, which costs nothing; the
    // way back to the refuge is only ever pressed.
    this.root.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); search(); }
    });
    this.root.addEventListener('cancel', event => { event.preventDefault(); search(); });
    host.append(this.root);
    this.root.showModal();
    this.show('stop');
    this.tell('stop');
    this.title.focus({ preventScroll: true });
    void audio.prepareSample('mechanic_chain').then(() => { this.prepared = true; });
    if (meeting.first) void audio.prepareSample(BILL_LINE);
  }

  private show(pose: Pose): void {
    this.pose = pose;
    this.frame.dataset.pose = pose;
    this.draw();
  }

  private tell(said: Pose): void {
    if (said !== this.said) read.add(this.words[this.said]);
    this.said = said;
    this.caption.textContent = this.words[said];
    this.cargo.hidden = said !== 'invoice' && said !== 'gift';
    // On a return visit the scene ends at the hoist. An answer of his stays up.
    const settled = said === (this.meeting.first ? 'invoice' : 'taut');
    this.note.hidden = this.heard === 0 && (!settled || !this.note.textContent);
    // The question waits for the scene to come to rest, so that it never cuts his gestures short.
    for (const { button } of this.asking) button.hidden = !settled;
    if (said === 'invoice') this.speech.begin(BILL_LINE, sayMechanicBill());
  }

  /** His next answer, on screen only: these have no voice, and his billing line is not said again. */
  private ask(asking: Asking): void {
    const answer = asking.question.answers[asking.given];
    if (answer === undefined || !this.asking.includes(asking)) return;
    asking.given += 1;
    this.heard += 1;
    // A shorter answer than the note it replaces must not let the picture grow above it: the foot keeps its height.
    const story = this.note.parentElement;
    if (story && matchMedia('(orientation:landscape)').matches) story.style.minHeight = `${story.offsetHeight}px`;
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
    const { chainStart, chainStill, silence, handover, invoice } = this.pace;
    if (this.said === 'invoice') {
      if (this.still) return;
      this.speech.step(dt, billHeard());
      if (this.age >= invoice + PENCIL_SECONDS) {
        // The blurred copy on either side is not painted again for what moves from here on, nor for his palm.
        this.age += dt;
        if (this.beat.due(dt)) this.paint();
        return;
      }
    }
    if (!this.meeting.first && this.said === 'taut' && (this.still || this.age >= chainStill + CHAIN_SETTLE)) return;
    if (!this.painting.complete) return;
    const before = this.age;
    this.age += dt;
    if (this.age >= chainStart && this.age < chainStill) {
      if (!this.prepared && this.sampleWait > 0) {
        this.sampleWait -= dt;
        this.age = chainStart;
        return;
      }
      if (!this.playing) {
        this.playing = true;
        audio.play('mechanic_chain', .82, 1, Math.max(0, this.age - chainStart - dt));
      }
    } else if (this.playing) this.pause();
    const pose = this.age < chainStart ? 'stop' : this.age < chainStill ? 'drag'
      : this.age < handover || !this.meeting.first ? 'taut' : this.age < invoice ? 'gift' : 'invoice';
    if (pose !== this.pose) this.show(pose);
    else if (!this.still && (pose === 'drag' || (pose === 'taut' && before < chainStill + CHAIN_SETTLE)
      || (pose === 'gift' && before < handover + GIFT_MOVE_SECONDS) || pose === 'invoice')) this.draw();
    else if (!this.still && pose === 'stop' && this.beat.due(dt)) this.paint();
    const said = pose === 'taut' && this.age < silence ? 'drag' : pose;
    if (said !== this.said) this.tell(said);
  }

  /** The painted move under way and how far into it, if any. */
  private move(): { readonly name: MechanicMoveName; readonly t: number } | null {
    switch (this.pose) {
      case 'drag':
      case 'taut': return { name: 'chain', t: this.age - this.pace.chainStart };
      case 'gift': return { name: this.meeting.gift.springs ? 'springs' : 'scrap', t: this.age - this.pace.handover };
      case 'invoice': return { name: 'invoice', t: this.age - this.pace.invoice };
      default: return null;
    }
  }

  private draw(): void {
    this.paint();
    this.around.refresh();
  }

  private paint(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx || !ready(this.painting)) return;
    if (!this.still && this.pose === 'stop' && ready(this.alive)) this.paintPalm(ctx);
    else if (!this.still && this.pose === 'invoice' && ready(this.billing)) this.paintBill(ctx);
    else this.paintPicture(ctx);
  }

  private paintPalm(ctx: CanvasRenderingContext2D): void {
    const art = { img: this.alive };
    // So soon, the scene is still coming up from the dark: it is as if they had been there.
    this.late ??= this.age < .12 ? 0 : this.age;
    ctx.drawImage(this.without('palm', art), 0, 0);
    drawPalm(ctx, art, this.age, this.pace.chainStart, this.late);
  }

  private paintBill(ctx: CanvasRenderingContext2D): void {
    const art = { img: this.billing }, t = this.age - this.pace.invoice;
    const comes = ready(this.moves) && mechanicMoveCel(MECHANIC_MOVES.moves.invoice, t) !== null;
    if (comes) this.paintPicture(ctx);
    else ctx.drawImage(this.without('bill', art), 0, 0);
    drawBill(ctx, art, t, this.speech.mouth, this.speech.lean, comes);
  }

  private without(picture: 'palm' | 'bill', art: Sheet): HTMLCanvasElement {
    return this.emptied[picture] ??= kept(this.canvas, ctx => {
      this.paintPicture(ctx);
      empty(ctx, art, picture);
    });
  }

  /** The painting that stands, or the cel of the move between two of them. */
  private paintPicture(ctx: CanvasRenderingContext2D): void {
    const w = this.canvas.width, h = this.canvas.height;
    const under = this.still ? null : this.move();
    const move = under ? MECHANIC_MOVES.moves[under.name] : null;
    const cel = under && move ? mechanicMoveCel(move, under.t) : null;
    if (move && cel !== null && ready(this.moves)) {
      const { cellW, cellH } = MECHANIC_MOVES;
      ctx.drawImage(this.moves, cel * cellW, move.row * cellH, cellW, cellH, 0, 0, w, h);
      return;
    }
    // The paintings themselves: before a move, after it, in reduced motion, or while the moves are still loading.
    const index = this.pose === 'stop' ? 0 : this.pose === 'drag' ? 1 : this.pose === 'taut' ? 2
      : this.pose === 'invoice' ? 5 : this.meeting.gift.springs ? 3 : 4;
    const sw = this.painting.naturalWidth / 3, sh = this.painting.naturalHeight / 2;
    ctx.drawImage(this.painting, index % 3 * sw, Math.floor(index / 3) * sh, sw, sh, 0, 0, w, h);
  }

  pause(): void {
    if (this.playing) audio.fadeOut('mechanic_chain', .015);
    this.playing = false;
    if (this.pose !== 'invoice') return;
    hushMechanicBill();
    this.speech.end();
  }

  close(then?: () => void): void {
    this.pause();
    leaveScene(this.root, () => {
      this.root.remove();
      then?.();
    });
  }
}
