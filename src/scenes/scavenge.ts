import { calmMotion } from '../engine/motion';
import './scavenge.css';
import { catchBoard } from './catch-board';
import { circuitBoard } from './circuit-board';
import { directoryBoard } from './directory-board';
import { haulBoard } from './haul-board';
import { howlBoard } from './howl-board';
import { MowerAtWork } from './mower-at-work';
import { pinBoard } from './pin-board';
import { reachBoard, type ReachFind } from './reach-board';
import { recordBoard, type Flight } from './record-board';
import { ringBoard } from './ring-board';
import { rummageBoard, type Earshot } from './rummage-board';
import { scaleBoard } from './scale-board';
import type { SearchDesk } from './search-desk';
import { cssProp, floorOf } from './search-props';
import { roomOf } from './search-rooms';
import { placeOf, searchView } from './search-views';
import { showSearchReview, type ReviewActions } from './search-review';
import { streetResponse, windowView } from './search-stories';
import { stackBoard } from './stack-board';
import { SEARCH_HOURS, type SearchSpot } from '../core/data/locations';
import { BRAKE, COURSE, SWEET_SPOT, courseStep, gateBand, gateCentre, gateResult } from '../core/fairground';
import { PUZZLE_CURVE, type PuzzleLevel } from '../core/difficulty';
import type { SearchMove } from '../core/search-progress';
import type { Rng } from '../core/rng';
import type { Puzzle } from '../core/scavenge';
import { audio, type Sfx } from '../engine/audio';
import { el, keepTab } from '../engine/dom';
import { svg } from '../engine/svg';
import { fmt, S, line, durationLabel } from '../engine/i18n';
import { assetUrl } from '../engine/assets';
import { COW_ATLAS_SIZE, COW_STILL, CowWalk, cowCelPosition } from '../render/vachette-cow';

/** Solving can reveal a written find, or an object to inspect before taking the lot.
 * Only the final take commits the haul. Both use the same search and cancel controls. */
export type Reveal = {
  readonly lines: readonly string[];
  readonly take: string;
  readonly sound?: Sfx;
} | ((view: {
  restored: boolean;
  markFound: () => void;
  lost?: number;
  board: HTMLElement;
  brief: HTMLElement;
  status: HTMLElement;
  button: (label: string, action?: () => void) => HTMLButtonElement;
}) => void);

/** How long a solved board stays up before the lot is taken. */
const SOLVED_SECONDS = 0.55;

/** Give the player the immediate objective. The illustration keeps its story title. */
function objective(puzzle: Puzzle, spot: SearchSpot): string {
  const { goal } = S().scavenge;
  switch (puzzle.kind) {
    case 'stack': return goal.stack[spot.key === 'timber' ? 'timber' : puzzle.piece];
    case 'haul': return goal.haul[puzzle.load];
    case 'timing': return goal.timing[puzzle.scene];
    default: return goal[puzzle.kind];
  }
}

/** What a search of the spot can bring back, in the order its results name it. */
export const findsOf = ({ loot, shells }: Pick<SearchSpot, 'loot' | 'shells'>): readonly ReachFind[] =>
  [...Object.keys(loot) as (keyof typeof loot)[], ...(shells ? ['shells' as const] : [])];

export class ScavengePanel {
  private static hintNumber = 0;
  readonly root = el('div', { class: 'modal scavenge' });
  private readonly photo = el('aside', { class: 'salvage-photo' });
  private outside = 0;
  private airborne = false;
  private atImpact: (() => void) | undefined;
  private lastBreath = -Infinity;
  private readonly board = el('div', { class: 'salvage-board' });
  private readonly heading = el('h2', { class: 'salvage-clue' });
  private readonly storyTitle: string;
  private readonly status = el('div', { class: 'salvage-status' });
  private readonly instruction = el('div', { class: 'salvage-instruction' });
  private readonly cost = el('small', { class: 'search-cost' });
  private readonly returnPreview = el('small', { class: 'search-return' });
  private advance: ((dt: number) => void) | null = null;
  private finishPresentation: (() => void) | null = null;

  private returnToReview: (() => void) | null = null;
  private practiceRetry: (() => void) | null = null;
  private advice: string;
  private mower: MowerAtWork | null = null;
  private started = false;
  private finished = false;
  private onAway: (() => void) | null = null;
  private dismiss: (() => boolean) | null = null;
  private closed = false;
  /** Lets go of whatever the player is holding on to: nothing is held while they look away, or on the way out. */
  private letGo: (() => void) | null = null;

  constructor(
    puzzle: Puzzle, private readonly spotName: string, spot: SearchSpot, plate: string, rng: Rng, level: PuzzleLevel,
    private readonly solved: () => void, private readonly onCancel: () => void,
    private readonly onStart: () => void,
    private readonly onFailure: (message: string, present?: (show: () => void) => void) => void,
    /**
     * Street noise made during the attempt, reported as it happens so it stands however the attempt ends,
     * backing out included (see core/street-noise.ts); a failure's own noise is the caller's.
     */
    private readonly onNoise: (amount: number) => void = () => {},
    private readonly options: {
      resume?: SearchMove;
      initialNoise?: number;
      divertedAt?: number;
      extraMinutes?: number;
      progress?: (move: SearchMove) => void;
      forecast?: string; mowerPresent?: boolean; takeBox?: () => void;
      boxContents?: () => HTMLElement;
      /** Daylight lost feeling one's way round a puzzle; answers with the minutes the day actually had left to lose. */
      onFumble?: (minutes: number) => number;
      /**
       * What a mended circuit or a caught drawer shows before the lot is taken: its lines take the board's place,
       * then the button that takes it (the Minitel's address page does the same). Backing out there leaves the lot
       * where it is.
       */
      reveal?: Reveal;
    } = {},
  ) {
    const s = S().scavenge;
    this.storyTitle = puzzle.title;
    this.advice = s.nextTry[puzzle.kind];
    this.setForecast(options.forecast);
    const cost = this.cost;
    cost.textContent = fmt(s.cost, { duration: durationLabel(SEARCH_HOURS) });
    cost.setAttribute('role', 'status');
    const photo = this.photo;
    this.outside = this.options.initialNoise ?? 0;
    photo.dataset.place = placeOf(plate) ?? '';
    const visitor = windowView(photo.dataset.place, this.outside, options.divertedAt);
    if (visitor) photo.append(visitor);
    photo.style.backgroundPosition = `${spot.x * 100}% ${spot.y * 100}%`;
    photo.append(
      el('div', { class: 'salvage-story' }, [el('strong', { text: puzzle.title }), puzzle.clue]),
      el('div', { class: 'salvage-caption' }, [el('strong', { text: spotName }), cost, this.returnPreview]),
    );
    const closeUp = puzzle.kind === 'records' ? 'plate_records' : spot.fatalMiss === 'lift' ? 'plate_lift_raised' : null;
    const url = (closeUp && assetUrl(closeUp)) || assetUrl(plate);
    if (spot.fatalMiss === 'lift') {
      photo.style.backgroundPosition = '54% center';
      photo.classList.add('lift-shudder');
      audio.play('shed_door', .45, .68);
    }
    if (puzzle.kind === 'records') {
      photo.style.backgroundPosition = 'center';
      photo.classList.add('records-photo');
    }
    if (url) photo.style.backgroundImage = `url("${url}")`;
    const view = searchView(plate, spot.key);
    if (view) {
      const detail = el('img', { class: 'salvage-detail', style: { objectPosition: view.position } });
      detail.alt = '';
      detail.onerror = () => detail.remove();
      detail.src = view.src;
      photo.prepend(detail);
    }
    this.root.setAttribute('role', 'dialog');
    // Holding Enter through a change of focus must not pay for the next
    // move. Space still has its original down and up for held gestures.
    this.root.addEventListener('keydown', event => {
      if (event.repeat && (event.key === 'Enter' || event.key === ' ') && event.target instanceof HTMLButtonElement) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    this.root.addEventListener('keydown', event => keepTab(this.root, event));
    this.root.setAttribute('aria-modal', 'true');
    this.heading.textContent = objective(puzzle, spot);
    this.root.setAttribute('aria-label', this.heading.textContent);
    this.status.setAttribute('role', 'status');
    this.board.classList.add(`board-${puzzle.kind}`);
    const fairground = puzzle.kind === 'vachette';
    const brief = el('div', { class: 'salvage-brief' }, [
      this.heading, el('p', { class: 'salvage-context', text: puzzle.clue }), this.instruction,
    ]);
    const main = el('div', { class: 'salvage-main' }, [
      brief, el('div', { class: 'salvage-play' }, [
        // Keep the lift warning in the same scroll area as the risky action.
        spot.fatalMiss ? el('strong', { class: 'salvage-danger', text: s.liftWarning }) : null,
        this.board,
      ]),
    ]);
    const back = el('button', { class: 'salvage-back', text: s.back, onClick: () => this.cancel() });
    back.setAttribute('aria-keyshortcuts', 'Escape');
    const sheet = el('div', { class: 'salvage-sheet' }, [
      fairground ? el('div', { class: 'vachette-cost' }, [cost, this.returnPreview]) : null,
      main, el('div', { class: 'salvage-foot' }, [back, this.status]),
    ]);
    this.root.append(el('div', { class: fairground ? 'salvage-case vachette-case' : 'salvage-case' }, [fairground ? null : photo, sheet]));
    if (options.resume) {
      this.markPaid(SEARCH_HOURS + (options.extraMinutes ?? 0) / 60);
      if (options.resume.kind === 'reveal' && options.reveal) {
        this.unveil(options.reveal, true);
        return;
      }
    }
    const tuning = PUZZLE_CURVE[level];
    switch (puzzle.kind) {
      case 'scale': scaleBoard(this.desk(plate, spot), puzzle.goods, puzzle.unit, puzzle.gauge, tuning.scale, rng); break;
      case 'circuit':
        this.board.style.setProperty('--casing', cssProp(spot.key === 'radios' ? 'casing-radio' : spot.key === 'siren' ? 'casing-siren' : 'casing'));
        circuitBoard(this.desk(plate, spot), tuning.circuit, rng, spot.key);
        break;
      case 'rings': ringBoard(this.desk(plate, spot), spot.key, tuning.rings, rng); break;
      case 'pins': pinBoard(this.desk(plate, spot), spot.key, tuning.pins, rng); break;
      case 'timing': catchBoard(this.desk(plate, spot), puzzle.action, puzzle.scene, tuning.catchWidth, rng); break;
      case 'rummage': rummageBoard(this.desk(plate, spot), spot.key, puzzle, level, rng, this.earshot(spot.key)); break;
      case 'records':
        if (options.resume?.kind === 'records' && options.resume.landed) {
          this.retireHint();
          photo.style.backgroundImage = cssProp('record-baskets');
        }
        recordBoard(this.desk(plate, spot), puzzle, tuning.basketWidth, rng, flight => this.launch(flight), this.solved);
        break;
      case 'directory': directoryBoard(this.desk(plate, spot), tuning.routeLength, rng, this.solved); break;
      case 'vachette': this.vachette(level); break;
      case 'stack': stackBoard(this.desk(plate, spot), spot.key, puzzle.piece, tuning.stack, rng); break;
      case 'haul': haulBoard(this.desk(plate, spot), puzzle.load, tuning.haul, rng); break;
      case 'reach': reachBoard(this.desk(plate, spot), puzzle.trap, findsOf(spot), tuning.reach, rng); break;
      case 'howl': howlBoard(this.desk(plate, spot), tuning.howl, rng); break;
    }
  }

  private desk(plate: string, spot: SearchSpot): SearchDesk {
    return {
      board: this.board,
      floor: floorOf(plate, spot.key),
      room: roomOf(plate, spot),
      resume: this.options.resume,
      lostBefore: this.options.extraMinutes ?? 0,
      gesture: () => this.gesture(),
      button: (label, action) => this.button(label, action),
      hint: (rule, stakes, onToggle) => this.offerHint(rule, stakes, onToggle),
      retireHint: () => this.retireHint(),
      status: (text, fumbling) => {
        this.status.textContent = text;
        this.status.classList.toggle('fumbling', fumbling);
      },
      progress: move => {
        // A line let go of because the panel went away is not a move: that search is over, or already put down.
        if (!this.closed) this.options.progress?.(move);
      },
      fumble: minutes => {
        const lost = this.options.onFumble?.(minutes) ?? minutes;
        if (lost > 0 && performance.now() - this.lastBreath > 2800) {
          this.lastBreath = performance.now();
          audio.play('effort_breath', .32);
        }
        return lost;
      },
      everyFrame: step => { this.advance = step; },
      onPause: letGo => { this.letGo = letGo; },
      onEscape: cancel => { this.dismiss = cancel; },
      succeed: () => this.succeed(),
      miss: (message, struck, advice) => this.miss(message, struck, advice),
    };
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.repeat || event.defaultPrevented || this.root.closest('[inert]') || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      if (!this.finished && this.dismiss?.()) {
        event.preventDefault();
        return;
      }
      return this.cancel();
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key.toLowerCase() === 'r') {
      // Only a free replay can be reached with a single key. A campaign
      // retry charges immediately and always goes through the offer.
      const replay = this.root.querySelector<HTMLButtonElement>('.salvage-retry[aria-keyshortcuts="R"]');
      if (replay || this.practiceRetry) event.preventDefault();
      if (replay) replay.click();
      else this.practiceRetry?.();
      return;
    }
    if (event.key !== '?' && event.key.toLowerCase() !== 'h') return;
    const inspect = this.root.querySelector<HTMLButtonElement>('.review-inspect');
    if (inspect) {
      event.preventDefault();
      inspect.click();
      this.openHint();
      return;
    }
    if ((this.finished && !this.returnToReview) || this.instruction.hidden || !this.instruction.isConnected) return;
    event.preventDefault();
    this.instruction.querySelector('button')?.click();
  }

  private openHint(): void {
    if (!this.instruction.hidden) this.instruction.querySelector<HTMLButtonElement>('button[aria-expanded=false]')?.click();
  }

  // Looking closer never calls button(), which commits the first gesture and spends daylight.
  private offerHint(rule: string, stakes: string | HTMLElement = '', onToggle?: (shown: boolean) => void): HTMLSpanElement {
    const s = S().scavenge;
    const book = this.instruction.closest<HTMLElement>('.salvage-case')!;
    const keepOpen = book.hasAttribute('data-hint');
    book.removeAttribute('data-hint');
    const hint = el('span', { class: 'salvage-note', text: rule });
    hint.hidden = true;
    hint.setAttribute('aria-live', 'polite');
    hint.id = 'search-hint-' + ++ScavengePanel.hintNumber;
    const toggle = el('button', { class: 'salvage-hint', text: s.hint, onClick: () => {
      const shown = book.toggleAttribute('data-hint');
      hint.hidden = !shown;
      toggle.textContent = shown ? s.hideHint : s.hint;
      toggle.setAttribute('aria-label', toggle.textContent);
      toggle.setAttribute('aria-expanded', String(shown));
      toggle.title = toggle.textContent + ' (H)';
      if (shown) hint.scrollIntoView({ block: 'nearest' });
      onToggle?.(shown);
    } });
    toggle.title = s.hint + ' (H)';
    // The mouse can turn the note over without dropping a keyboard grip.
    toggle.addEventListener('mousedown', event => {
      if (event.button === 0 && this.board.contains(document.activeElement)) event.preventDefault();
    });
    toggle.setAttribute('aria-keyshortcuts', 'H ?');
    toggle.setAttribute('aria-controls', hint.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', s.hint);
    this.instruction.replaceChildren(toggle, hint);
    if (stakes) {
      const line = typeof stakes === 'string' ? el('span', { text: stakes }) : stakes;
      line.classList.add('salvage-stakes');
      this.instruction.append(line);
    }
    if (keepOpen) this.openHint();
    return hint;
  }

  private retireHint(): void {
    // The puzzle is over. Keep its title while the player reads or takes the find.
    this.heading.textContent = this.storyTitle;
    this.root.setAttribute('aria-label', this.storyTitle);
    this.instruction.closest('.salvage-case')?.removeAttribute('data-hint');
    this.instruction.hidden = true;
  }

  close(): void {
    this.closed = true;
    this.letGo?.();
    this.mower?.stop(0.12);
    this.root.remove();
  }

  private markPaid(spent: number): void {
    this.started = true;
    const prefix = this.options.resume ? line('Reprise · ', 'Resumed · ') : '';
    this.cost.textContent = prefix + fmt(S().scavenge.paid, { duration: durationLabel(spent) });
    this.cost.classList.add('paid');
  }

  start(): void {
    if (this.started) return;
    this.markPaid(SEARCH_HOURS);
    this.onStart();
  }

  /** When the wagon would be home after this attempt: it moves while minutes are being lost. */
  setForecast(forecast?: string, spent?: number): void {
    if (spent !== undefined) this.markPaid(spent);
    this.returnPreview.textContent = forecast ?? '';
    this.returnPreview.hidden = !forecast;
  }

  hearStreet(total: number, gauge?: () => void): void {
    if (this.airborne) {
      this.atImpact = () => this.hearStreet(total, gauge);
      return;
    }
    gauge?.();
    if (total <= this.outside) return;
    streetResponse(this.outside, total);
    this.photo.querySelector('.search-window')?.remove();
    this.photo.append(windowView(this.photo.dataset.place, total, this.options.divertedAt, this.outside)!);
    this.outside = total;
  }

  showFailure(message: string, retry: (again: { hint: boolean }) => void, actions: ReviewActions): void {
    this.advance = null;
    this.photo.querySelector('.knock')?.classList.remove('knock');
    const frozen = this.root.querySelector<HTMLElement>('.salvage-case')!;
    const again = () => retry({ hint: frozen.hasAttribute('data-hint') });
    const inspect = () => {
      const review = this.root.firstElementChild!;
      const back = frozen.querySelector<HTMLButtonElement>('.salvage-back')!;
      frozen.classList.add('attempt-frozen');
      // Keep exactly what was on screen. Never redeal the pieces or restart a timer.
      for (const control of this.board.querySelectorAll<HTMLInputElement | HTMLButtonElement>('button,input')) control.disabled = true;
      this.status.textContent = message;
      this.status.classList.remove('fumbling');
      this.cost.textContent = line('Geste précédent', 'Last attempt');
      this.setForecast();
      back.textContent = line('Retour au bilan', 'Back to results');
      if (review.querySelector('.salvage-retry[aria-keyshortcuts="R"]')) this.practiceRetry = again;
      this.root.replaceChildren(frozen);
      back.focus({ preventScroll: true });
      this.returnToReview = () => {
        this.returnToReview = null;
        this.practiceRetry = null;
        this.root.replaceChildren(review);
        review.querySelector<HTMLButtonElement>('.review-inspect')?.focus({ preventScroll: true });
      };
    };
    showSearchReview(this.root, this.photo, this.spotName, message, this.advice, again, this.onCancel, inspect, actions);
  }

  focus(withHint = false): void {
    if (withHint) this.openHint();
    const title = this.board.matches('.till-drawer[data-stage="choose"]') && this.root.querySelector('h3');
    if (title) title.focus();
    else (this.board.querySelector<HTMLElement>('button[data-initial-focus]:enabled')
      ?? this.board.querySelector<HTMLElement>('button:enabled,input:enabled'))?.focus();
  }

  cancel(): void {
    if (this.returnToReview) return this.returnToReview();
    // Releasing the last pin can itself solve the search. With reduced motion it even closes it.
    this.letGo?.();
    if (this.closed) return;
    if (this.finishPresentation) this.finishPresentation();
    else this.onCancel();
  }

  update(dt: number): void {
    this.advance?.(dt);
  }

  /** F1 already stops the scene clock. Only losing the window needs a manual resume. */
  releaseGesture(): void {
    this.letGo?.();
  }

  pauseCourse(): void {
    if (this.onAway) this.onAway();
    else this.releaseGesture();
  }

  /** The first gesture pays for the search. False once the attempt is over and gestures no longer count. */
  private gesture(): boolean {
    if (this.finished || !this.root.isConnected) return false;
    this.start();
    return true;
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    return el('button', { class: 'salvage-piece', text: label, onClick: () => {
      if (!this.gesture()) return;
      audio.play('click');
      action();
    } });
  }

  private settlePresentation(seconds: number, finish: () => void): void {
    if (calmMotion()) {
      this.advance = null;
      finish();
      return;
    }
    this.finishPresentation = () => {
      this.finishPresentation = null;
      this.advance = null;
      finish();
    };
    // Whatever was moving on the board goes on to where it was going.
    const play = this.advance;
    this.advance = dt => {
      play?.(dt);
      seconds -= dt;
      if (seconds <= 0) this.finishPresentation?.();
    };
  }

  private miss(message: string, struck?: HTMLElement, advice?: string): void {
    if (advice) this.advice = advice;
    this.mower?.stop(0.08);
    this.finished = true;
    this.advance = null;
    audio.play('deny');
    if (struck) {
      struck.dataset.impact = 'miss';
      this.onFailure(message, show => this.settlePresentation(.26, show));
    } else this.onFailure(message);
  }

  private vachette(level: PuzzleLevel): void {
    const { fairground: s, take, vachette } = S().scavenge;
    const timing = level ? `${s.centre} ${s.slide}` : s.centre;
    const arenaArt = assetUrl('plate_vachette');
    // She walks on her painted cels (src/render/vachette-cow.ts); without them her older painting slides.
    const cowCels = assetUrl('vachette_cow_cels');
    const cowArt = assetUrl('vachette_cow');
    const still = calmMotion();
    let cow: HTMLElement | null = null;
    if (cowCels) {
      cow = el('div', { class: 'vachette-cow', style: { backgroundImage: `url("${cowCels}")`, backgroundSize: COW_ATLAS_SIZE } });
    } else if (cowArt) {
      const picture = el('img', { class: 'vachette-cow' });
      picture.src = cowArt;
      picture.alt = '';
      cow = picture;
    }
    const marker = el('i', { class: 'vachette-marker' });
    const saved = this.options.resume?.kind === 'vachette' ? this.options.resume : null;
    let untimed = saved?.untimed ?? false;
    const gates = COURSE.map((_, i) => el('i', { class: 'vachette-gate' }, [
      i < COURSE.length - 1 && el('b', { style: { width: `${100 * SWEET_SPOT}%` } }),
    ]));
    const placeBand = (i: number, seconds: number) => {
      const gate = COURSE[i]!, band = gateBand(untimed ? 0 : level, i, seconds);
      const span = gate.to - gate.from;
      const stripe = gates[i]!;
      stripe.style.left = `${gate.from + span * band.opens}%`;
      stripe.style.width = `${span * (band.closes - band.opens)}%`;
      stripe.dataset.slide = band.slide > 0 ? 'away' : band.slide < 0 ? 'toward' : 'still';
      return band;
    };
    gates.forEach((_, i) => placeBand(i, 0));
    // Swing each real gate shut behind her when she clears its post.
    const rails = COURSE.map(gate => el('i', { class: 'vachette-rail', style: { left: `${gate.from - 6}%` } }));
    const guide = el('input', { class: 'vachette-guide' });
    guide.type = 'range';
    guide.setAttribute('aria-label', s.line);
    const arena = el('div', { class: 'vachette-arena' }, [cow, ...rails, el('div', { class: 'vachette-track' }, [...gates, marker])]);
    if (arenaArt) arena.style.backgroundImage = `url("${arenaArt}")`;
    const controls = el('div', { class: 'vachette-controls' });
    const leadIn = 0.55;
    let index = saved?.gates ?? 0;
    let elapsed = -leadIn;
    let latchTime = -leadIn;
    let running = false;
    let holding: 'space' | number | null = null;
    let steady = saved?.steady ?? false;
    let centred = false;
    const capacity = () => BRAKE.duration + (steady ? BRAKE.bonus : 0);
    let breath: number = BRAKE.duration;
    let result: ReturnType<typeof gateResult> = 'early';
    const slow = (): boolean => running && holding !== null && breath > 0;
    const release = (): void => {
      holding = null;
      arena.classList.remove('braking');
    };
    this.letGo = release;
    let markerAt: number = COURSE[index]?.from ?? COURSE.at(-1)!.to;
    const saveGates = () => this.options.progress?.({ kind: 'vachette', gates: index, untimed, ...(steady && { steady: true }) });
    // The marker is the game; the heifer follows it on foot, by the ground she covers.
    const walk = new CowWalk(markerAt);
    const markerSpeed = (): number => {
      const gate = COURSE[index]!;
      return running && elapsed >= 0 ? (gate.to - gate.from) / gate.seconds * (slow() ? BRAKE.speed : 1) : 0;
    };
    let lastStep = -1;
    const stepCow = (dt: number): void => {
      if (!cowCels || !cow) return;
      if (!still && !untimed) walk.update(dt, markerAt, markerSpeed());
      const { cel, x } = still || untimed ? { cel: COW_STILL, x: markerAt } : walk.frame();
      cow.style.backgroundPosition = cowCelPosition(cel);
      arena.style.setProperty('--vachette-cow', `${x}%`);
      // The four quarter-strides in the atlas alternate hind and fore hoof contact.
      if (cel < 16 && !still && !untimed) {
        const step = Math.floor(cel / 4);
        if (step !== lastStep && lastStep !== -1 && !slow()) {
          const dust = el('i', { class: 'vachette-dust', style: { left: `${x + (step % 2 ? 4.3 : -3.4)}%` } });
          arena.insertBefore(dust, cow);
          dust.animate([
            { transform: 'translate(-45%, -10%) scale(.3)', opacity: .8 },
            { transform: 'translate(-110%, -70%) scale(1.3)', opacity: 0 },
          ], { duration: 450 }).onfinish = () => dust.remove();
        }
        lastStep = step;
      }
    };

    const cueForGate = (): string => {
      if (result === 'caught') return s.now;
      if (untimed) return result === 'early' ? s.forward : s.back;
      if (result === 'late') return s.passed;
      if (slow()) return s.slow;
      if (breath === 0) return s.spent;
      if (!level) return '';
      return index === 0 ? s.short : index === 1 ? s.away : s.toward;
    };
    const paint = (fraction: number): void => {
      const progress = Math.max(0, Math.min(1, fraction));
      const gate = COURSE[index]!;
      markerAt = gate.from + (gate.to - gate.from) * progress;
      arena.style.setProperty('--vachette-position', `${markerAt}%`);
      const band = placeBand(index, latchTime);
      result = gateResult(progress, band);
      centred = running && index < COURSE.length - 1 && gateCentre(progress, band);
      arena.dataset.centred = String(centred);
      arena.dataset.inBand = String(result === 'caught');
      arena.dataset.passed = String(result === 'late' && running);
      arena.classList.toggle('braking', slow());
      const cue = cueForGate();
      if (untimed) {
        guide.valueAsNumber = markerAt;
        guide.setAttribute('aria-valuetext', cue);
      }
      if (!untimed && !running) return;
      const message = fmt(s.gate, { n: index + 1, total: COURSE.length }) + (cue ? ' · ' + cue : '');
      if (this.status.textContent !== message) this.status.textContent = message;
    };
    const setGate = (): void => {
      latchTime = elapsed = -leadIn;
      breath = capacity();
      release();
      action.dataset.steady = String(steady);
      action.textContent = steady ? s.close + ' · ' + s.bonus : s.close;
      controls.style.setProperty('--breath', '100%');
      rails.forEach((rail, i) => { rail.classList.toggle('closed', i < index); });
      gates.forEach((gate, i) => { gate.dataset.state = i < index ? 'closed' : i === index ? 'active' : 'pending'; });
      paint(0);
      stepCow(0);
      if (untimed) guide.focus({ preventScroll: true });
    };
    guide.oninput = () => {
      const gate = COURSE[index];
      if (!gate || !untimed || this.finished) return;
      paint((guide.valueAsNumber - gate.from) / (gate.to - gate.from));
      stepCow(0);
    };
    const miss = (when: 'early' | 'late'): void => {
      release();
      const tip = when === 'early' ? s.waitForLight : breath === 0 ? s.saveBrake : undefined;
      this.miss(fmt(s.gate, { n: index + 1, total: COURSE.length }) + ' · ' + s[when], arena, tip);
    };
    const action = this.button(s.close, () => {
      if (!untimed && (!running || elapsed < 0 || holding !== null)) return;
      if (untimed && result !== 'caught') {
        guide.focus();
        return;
      }
      if (result !== 'caught') return miss(result);
      steady = centred;
      audio.play('barrier', .56, .93 + index * .06 + (centred ? .16 : 0));
      gates[index]!.dataset.state = 'closed';
      rails[index]!.classList.add('closed');
      index++;
      saveGates();
      if (index < COURSE.length) setGate();
      else complete();
    });
    // Let only the hand on the brake release it. Looking at the note with
    // H, moving the mouse, or a stale keyup after a pause are all harmless.
    action.addEventListener('pointerdown', e => {
      if (running && holding === null && e.isPrimary && e.button === 0) holding = e.pointerId;
    });
    for (const event of ['pointerup', 'pointerleave', 'pointercancel'] as const) {
      action.addEventListener(event, e => { if (holding === e.pointerId) release(); });
    }
    action.addEventListener('keydown', e => {
      if (!running || e.key !== ' ') return;
      e.preventDefault();
      if (!e.repeat && holding === null) holding = 'space';
    });
    action.addEventListener('keyup', e => {
      if (!running || e.key !== ' ') return;
      e.preventDefault();
      if (holding !== 'space') return;
      release();
      action.click();
    });
    action.addEventListener('blur', release);
    const complete = (): void => {
      this.retireHint();
      // She walks on into the pen and halts there.
      running = false;
      release();
      guide.remove();
      for (const rail of rails) rail.classList.add('closed');
      markerAt = COURSE.at(-1)!.to;
      for (const gate of gates) gate.dataset.state = 'closed';
      this.advance = stepCow;
      arena.dataset.inBand = 'false';
      arena.style.setProperty('--vachette-position', `${markerAt}%`);
      stepCow(0);
      this.status.textContent = s.clear;
      const collect = this.button(take, this.solved);
      controls.replaceChildren(collect);
      collect.focus();
    };
    const begin = (withoutTimer: boolean, resume = false): void => {
      untimed = withoutTimer;
      running = !untimed;
      if (!resume) saveGates();
      this.offerHint(untimed ? vachette : timing, untimed ? s.line : s.brake);
      if (untimed) {
        gates.forEach((_, i) => placeBand(i, 0));
        arena.append(guide);
      }
      action.classList.toggle('vachette-brake', running);
      controls.replaceChildren(action);
      action.focus();
      setGate();
      if (!untimed) {
        let justResumed = false;
        // A separate button keeps the end of the interrupted press from
        // closing a gate. Resume this exact stride, not a fresh run-up.
        const resumeRun = el('button', { class: 'salvage-piece vachette-resume', text: s.resume, onClick: () => {
          if (running || this.finished || document.hidden || !document.hasFocus()) return;
          running = justResumed = true;
          arena.removeAttribute('data-paused');
          controls.replaceChildren(action);
          action.focus({ preventScroll: true });
          paint(elapsed / COURSE[index]!.seconds);
        } });
        this.onAway = () => {
          if (!running || this.finished) return;
          running = false;
          release();
          arena.setAttribute('data-paused', '');
          this.status.textContent = fmt(s.gate, { n: index + 1, total: COURSE.length }) + ' · ' + s.paused;
          controls.replaceChildren(resumeRun);
          resumeRun.focus({ preventScroll: true });
        };
        this.advance = dt => {
          if (!running) return;
          // Do not bill time since the frame before the resume click.
          if (justResumed) { justResumed = false; return; }
          const step = courseStep(dt, breath, holding !== null && elapsed >= 0);
          if (step.left !== breath) controls.style.setProperty('--breath', `${100 * step.left / capacity()}%`);
          breath = step.left;
          latchTime += dt;
          elapsed += step.elapsed;
          const progress = elapsed / COURSE[index]!.seconds;
          paint(progress);
          stepCow(dt);
          if (progress >= 1) miss('late');
        };
      }
    };
    this.advance = stepCow;
    this.board.append(arena, controls);
    if (!saved) {
      this.offerHint(`${s.brake} ${s.centre}`, s.choice);
      setGate();
      controls.append(this.button(s.start, () => begin(false)), this.button(s.untimed, () => begin(true)));
    } else if (index === COURSE.length) complete();
    else if (untimed) begin(true, true);
    else {
      this.offerHint(timing, s.brake);
      setGate();
      this.status.textContent = fmt(s.gate, { n: index + 1, total: COURSE.length });
      // The clock cannot run while the player is still reading the restored scene.
      controls.append(this.button(s.resume, () => begin(false, true)));
    }
  }

  /** A throwing decision is final even when the game closes while the disc is in the air. */
  private launch(flight: Flight): void {
    this.finished = true;
    // Commit at release, let the street react only at impact.
    this.airborne = true;
    let review: (() => void) | undefined;
    if (flight.noise) this.onNoise(flight.noise);
    if (flight.miss) {
      this.advice = flight.advice;
      this.onFailure(flight.miss, show => { review = show; });
    } else this.options.progress?.({ kind: 'records', album: flight.album, landed: true, ...(flight.noise && { rim: true }) });
    this.advance = flight.advance;
    this.settlePresentation(flight.seconds, () => {
      if (!flight.miss) this.retireHint();
      if (flight.hit !== 'floor' && flight.hit !== 'door') this.photo.style.backgroundImage = cssProp(`record-${flight.hit}`);
      flight.land();
      this.airborne = false;
      this.atImpact?.();
      this.atImpact = undefined;
      if (review) {
        // The failure is already saved. Let the player see the impact before showing the bill.
        const show = review;
        this.settlePresentation(.52, () => { audio.play('deny'); show(); });
      }
    });
  }

  /**
   * The puzzle is solved. What came of the last gesture is seen for a moment, with every button dead: whoever is
   * still pressing must not land on what comes next. Then the lot is taken, or first shows what it has to show.
   */
  private succeed(): void {
    const { reveal } = this.options;
    if (reveal) this.options.progress?.({ kind: 'reveal', found: false });
    this.finished = true;
    this.board.classList.add('solved');
    // Sign the margin during the existing settling beat. No extra wait
    // and no overlay on the object the player just set in motion.
    const tick = svg('svg', { class: 'salvage-tick', viewBox: '0 0 74 42', 'aria-hidden': 'true' }, [
      svg('path', { pathLength: 1, d: 'M12 20 Q20 24 25 34 Q41 14 65 4 M61 5 Q42 13 25 32' }),
    ]);
    this.instruction.append(tick);
    this.settlePresentation(SOLVED_SECONDS, () => {
      this.finished = false;
      if (reveal) this.unveil(reveal);
      else this.solved();
    });
  }

  /** The work is done and the thing has something to show: read first, taken by its own button. */
  private unveil(reveal: Reveal, resuming = false): void {
    if (!resuming) audio.play(typeof reveal === 'function' ? 'ready' : reveal.sound ?? 'ready');
    this.advance = null;
    this.retireHint();
    this.status.textContent = '';
    this.status.classList.remove('fumbling');
    this.board.className = 'salvage-board salvage-reveal';
    if (typeof reveal === 'function') {
      this.board.replaceChildren();
      reveal({
        restored: this.options.resume?.kind === 'reveal' && this.options.resume.found,
        markFound: () => this.options.progress?.({ kind: 'reveal', found: true }),
        ...(resuming && this.options.extraMinutes && { lost: Math.round(this.options.extraMinutes) }),
        board: this.board, brief: this.root.querySelector<HTMLElement>('.salvage-brief')!, status: this.status,
        button: (label, action = this.solved) => this.button(label, action),
      });
      return;
    }
    const take = this.button(reveal.take, this.solved);
    this.board.replaceChildren(...reveal.lines.map(words => el('p', { text: words })), take);
    take.focus();
  }

  /** What each rummage lets out: the street hears them all, and the Mower the one at his own bench. */
  private earshot(spot: string): Earshot {
    const street = this.onNoise;
    const { mowerPresent, takeBox, boxContents } = this.options;
    if (spot !== 'bench') return { street, takeBox, boxContents };
    const s = S().scavenge;
    const cue = el('span');
    cue.setAttribute('role', 'status');
    const hint = this.offerHint(s.benchHint, cue);
    return { street, takeBox, boxContents, bench: {
      rev: () => this.mower?.rev,
      tell: shaken => {
        cue.textContent = shaken ? (mowerPresent ? s.benchHeard : s.benchQuiet) : (mowerPresent ? s.benchListen : s.benchRag);
        if (shaken) {
          hint.textContent = s.benchAfter;
          this.mower?.startle();
        } else if (mowerPresent) this.mower = new MowerAtWork();
      },
      update: dt => this.mower?.update(dt),
    } };
  }
}
