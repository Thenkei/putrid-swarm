import './scavenge.css';
import { haulBoard } from './haul-board';
import type { SearchDesk } from './search-desk';
import { showSearchReview, type ReviewActions } from './search-review';
import { stackBoard } from './stack-board';
import { SEARCH_HOURS, type SearchSpot } from '../core/data/locations';
import { COURSE, GATE_WINDOW, gateResult } from '../core/fairground';
import { GATE_HALF_ANGLE, Padlock } from '../core/padlock';
import { catchBands, catchResult, NEEDLE_PACE, needleAt } from '../core/catch';
import { PUZZLE_CURVE, type PuzzleLevel } from '../core/difficulty';
import type { SearchMove } from '../core/search-progress';
import type { Rng } from '../core/rng';
import { Rummage, RUMMAGE, type RummageShape } from '../core/rummage';
import { CIRCUIT_FUMBLE, circuitFreeTurns, circuitTiles, circuitTurnMinutes, PORTS, scaleWeights, shuffled, traceCircuit, turnTile, type CatchMotion, type CircuitShape, type Puzzle, type ScaleShape } from '../core/scavenge';
import { RECORD_DECOY_NOISE, rummageNoise } from '../core/street-noise';
import { audio, type Sfx } from '../engine/audio';
import { el, keepTab } from '../engine/dom';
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

export class ScavengePanel {
  readonly root = el('div', { class: 'modal scavenge' });
  private readonly photo = el('aside', { class: 'salvage-photo' });
  private readonly board = el('div', { class: 'salvage-board' });
  private readonly status = el('div', { class: 'salvage-status' });
  private readonly instruction = el('p', { class: 'salvage-instruction' });
  private readonly cost = el('small', { class: 'search-cost' });
  private readonly returnPreview = el('small', { class: 'search-return' });
  private advance: ((dt: number) => void) | null = null;
  private finishPresentation: (() => void) | null = null;

  private returnToReview: (() => void) | null = null;
  private mowerRunning = false;
  private started = false;
  private finished = false;
  private coursePaused = false;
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
      extraMinutes?: number;
      progress?: (move: SearchMove) => void;
      forecast?: string; mowerPresent?: boolean; takeBox?: () => void;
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
    this.setForecast(options.forecast);
    const cost = this.cost;
    cost.textContent = fmt(s.cost, { duration: durationLabel(SEARCH_HOURS) });
    cost.setAttribute('role', 'status');
    const photo = this.photo;
    photo.style.backgroundPosition = `${spot.x * 100}% ${spot.y * 100}%`;
    photo.append(el('div', { class: 'salvage-caption' }, [el('strong', { text: spotName }), cost, this.returnPreview]));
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
    // The pile and the haul word their own hint, with what the board allows.
    if (puzzle.kind === 'timing') this.offerHint(s.timing[puzzle.motion]);
    else if (puzzle.kind !== 'stack' && puzzle.kind !== 'haul') this.offerHint(s[puzzle.kind]);
    this.root.setAttribute('role', 'dialog');
    this.root.addEventListener('keydown', event => keepTab(this.root, event));
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', puzzle.title);
    this.status.setAttribute('role', 'status');
    this.board.classList.add(`board-${puzzle.kind}`);
    const fairground = puzzle.kind === 'vachette';
    const brief = el('div', { class: 'salvage-brief' }, [
      el('h2', { text: puzzle.title }), el('p', { class: 'salvage-clue', text: puzzle.clue }),
      this.instruction,
    ]);
    const main = el('div', { class: 'salvage-main' }, [
      brief, el('div', { class: 'salvage-play' }, [
        // Keep the lift warning in the same scroll area as the risky action.
        spot.fatalMiss ? el('strong', { class: 'salvage-danger', text: s.liftWarning }) : null,
        this.board,
      ]),
    ]);
    const sheet = el('div', { class: 'salvage-sheet' }, [
      fairground ? el('div', { class: 'vachette-cost' }, [cost, this.returnPreview]) : null,
      main, this.status,
      el('button', { class: 'salvage-back', text: s.back, onClick: () => this.cancel() }),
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
      case 'scale': this.scale(puzzle.unit, puzzle.gauge, tuning.scale, rng); break;
      case 'circuit': this.circuit(tuning.circuit, rng); break;
      case 'padlock': this.padlock(tuning.ringPace, rng); break;
      case 'timing': this.timing(puzzle.action, puzzle.motion, tuning.catchWidth, rng); break;
      case 'rummage': this.rummage(puzzle, tuning.rummage, rng, spot.key === 'bench'); break;
      case 'records': this.records(puzzle, rng); break;
      case 'directory': this.directory(puzzle.entries, rng); break;
      case 'vachette': this.vachette(); break;
      case 'stack': stackBoard(this.desk(), puzzle.piece, tuning.stack, rng); break;
      case 'haul': haulBoard(this.desk(), puzzle.load, tuning.haul, rng); break;
    }
  }

  private desk(): SearchDesk {
    return {
      board: this.board,
      resume: this.options.resume,
      lostBefore: this.options.extraMinutes ?? 0,
      gesture: () => this.gesture(),
      button: (label, action) => this.button(label, action),
      hint: (rule, stakes) => this.offerHint(rule, stakes),
      status: (text, fumbling) => {
        this.status.textContent = text;
        this.status.classList.toggle('fumbling', fumbling);
      },
      progress: move => {
        // A line let go of because the panel went away is not a move: that search is over, or already put down.
        if (!this.closed) this.options.progress?.(move);
      },
      fumble: minutes => this.options.onFumble?.(minutes) ?? minutes,
      everyFrame: step => { this.advance = step; },
      onPause: letGo => { this.letGo = letGo; },
      succeed: () => this.succeed(),
      miss: (message, struck) => this.miss(message, struck),
    };
  }

  // Looking closer never calls button(), which commits the first gesture and spends daylight.
  private offerHint(rule: string, stakes = ''): void {
    const s = S().scavenge;
    const hint = el('span', { text: rule });
    hint.hidden = true;
    const toggle = el('button', { class: 'salvage-hint', text: s.hint, onClick: () => {
      hint.hidden = !hint.hidden;
      toggle.textContent = hint.hidden ? s.hint : s.hideHint;
      toggle.setAttribute('aria-label', toggle.textContent);
      toggle.setAttribute('aria-expanded', String(!hint.hidden));
      if (!hint.hidden) hint.scrollIntoView({ block: 'nearest' });
    } });
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', s.hint);
    this.instruction.replaceChildren(toggle, ...(stakes ? [el('span', { class: 'salvage-stakes', text: stakes })] : []), hint);
  }

  close(): void {
    this.closed = true;
    if (this.mowerRunning) audio.fadeOut('mower', .12);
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

  showFailure(message: string, retry: () => void, actions?: ReviewActions): void {
    this.advance = null;
    const frozen = this.root.querySelector<HTMLElement>('.salvage-case')!;
    const inspect = () => {
      const review = this.root.firstElementChild!;
      const back = frozen.querySelector<HTMLButtonElement>('.salvage-back')!;
      frozen.classList.add('attempt-frozen');
      // Keep exactly what was on screen. Never redeal the pieces or restart a timer.
      for (const button of this.board.querySelectorAll('button')) button.disabled = true;
      this.status.textContent = message;
      this.status.classList.remove('fumbling');
      this.cost.textContent = line('Geste précédent', 'Last attempt');
      this.setForecast();
      back.textContent = line('Retour au bilan', 'Back to results');
      this.root.replaceChildren(frozen);
      back.focus({ preventScroll: true });
      this.returnToReview = () => {
        this.returnToReview = null;
        this.root.replaceChildren(review);
        review.querySelector<HTMLButtonElement>('.review-inspect')?.focus({ preventScroll: true });
      };
    };
    showSearchReview(this.root, this.photo, this.spotName, message, retry, this.onCancel, inspect, actions);
  }

  focus(): void {
    const title = this.board.matches('.till-drawer[data-stage="choose"]') && this.root.querySelector('h3');
    if (title) title.focus();
    else this.board.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }

  cancel(): void {
    // A committed action goes straight to its result when its animation is dismissed.
    if (this.returnToReview) this.returnToReview();
    else if (this.finishPresentation) this.finishPresentation();
    else {
      this.letGo?.();
      this.onCancel();
    }
  }

  update(dt: number): void {
    this.advance?.(dt);
  }

  pauseCourse(): void {
    this.coursePaused = true;
    this.letGo?.();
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
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    this.finishPresentation = () => {
      this.finishPresentation = null;
      this.advance = null;
      finish();
    };
    this.advance = dt => {
      seconds -= dt;
      if (seconds <= 0) this.finishPresentation?.();
    };
  }

  private miss(message: string, struck?: HTMLElement): void {
    if (this.mowerRunning) audio.fadeOut('mower', .08);
    this.mowerRunning = false;
    this.finished = true;
    this.advance = null;
    audio.play('deny');
    if (struck) {
      struck.dataset.impact = 'miss';
      this.onFailure(message, show => this.settlePresentation(.26, show));
    } else this.onFailure(message);
  }

  private vachette(): void {
    const { fairground: s, take } = S().scavenge;
    const arenaArt = assetUrl('plate_vachette');
    // She walks on her painted cels (src/render/vachette-cow.ts); without them her older painting slides.
    const cowCels = assetUrl('vachette_cow_cels');
    const cowArt = assetUrl('vachette_cow');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    const gates = COURSE.map(gate => {
      const span = gate.to - gate.from;
      return el('i', {
        class: 'vachette-gate',
        style: { left: `${gate.from + span * GATE_WINDOW.opens}%`, width: `${span * (GATE_WINDOW.closes - GATE_WINDOW.opens)}%` },
      });
    });
    const arena = el('div', { class: 'vachette-arena' }, [cow, el('div', { class: 'vachette-track' }, [...gates, marker])]);
    if (arenaArt) arena.style.backgroundImage = `url("${arenaArt}")`;
    arena.setAttribute('aria-hidden', 'true');
    const controls = el('div', { class: 'vachette-controls' });
    const leadIn = 0.55;
    const saved = this.options.resume?.kind === 'vachette' ? this.options.resume : null;
    let index = saved?.gates ?? 0;
    let elapsed = -leadIn;
    let untimed = saved?.untimed ?? false;
    let running = false;
    let markerAt: number = COURSE[index]?.from ?? COURSE.at(-1)!.to;
    const saveGates = () => this.options.progress?.({ kind: 'vachette', gates: index, untimed });
    // The marker is the game; the heifer follows it on foot, by the ground she covers.
    const walk = new CowWalk(markerAt);
    const markerSpeed = (): number => {
      const gate = COURSE[index]!;
      return running && elapsed >= 0 ? (gate.to - gate.from) / gate.seconds : 0;
    };
    const stepCow = (dt: number): void => {
      if (!cowCels || !cow) return;
      if (!still) walk.update(dt, markerAt, markerSpeed());
      const { cel, x } = still ? { cel: COW_STILL, x: markerAt } : walk.frame();
      cow.style.backgroundPosition = cowCelPosition(cel);
      arena.style.setProperty('--vachette-cow', `${x}%`);
    };

    const paint = (progress: number): void => {
      const gate = COURSE[index]!;
      markerAt = gate.from + (gate.to - gate.from) * Math.max(0, Math.min(1, progress));
      arena.style.setProperty('--vachette-position', `${markerAt}%`);
      arena.dataset.inBand = String(gateResult(progress) === 'caught');
    };
    const setGate = (): void => {
      elapsed = -leadIn;
      this.status.textContent = fmt(s.gate, { n: index + 1, total: COURSE.length });
      gates.forEach((gate, i) => { gate.dataset.state = i < index ? 'closed' : i === index ? 'active' : 'pending'; });
      paint(untimed ? (GATE_WINDOW.opens + GATE_WINDOW.closes) / 2 : 0);
      stepCow(0);
    };
    const action = this.button(s.close, () => {
      if (!untimed && elapsed < 0) return;
      const gate = COURSE[index]!;
      const result = untimed ? 'caught' : gateResult(elapsed / gate.seconds);
      if (result !== 'caught') return this.miss(s[result]);
      gates[index]!.dataset.state = 'closed';
      index++;
      saveGates();
      if (index < COURSE.length) setGate();
      else complete();
    });
    const complete = (): void => {
      // She walks on into the pen and halts there.
      running = false;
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
    const begin = (withoutTimer: boolean): void => {
      untimed = withoutTimer;
      running = !untimed;
      saveGates();
      controls.replaceChildren(action);
      action.focus();
      setGate();
      if (!untimed) {
        this.advance = dt => {
          if (this.coursePaused) {
            // The first frame back still measures time since an unfocused frame.
            this.coursePaused = document.hidden || !document.hasFocus();
            return;
          }
          elapsed += dt;
          const progress = elapsed / COURSE[index]!.seconds;
          if (progress >= 1) return this.miss(s.late);
          paint(progress);
          stepCow(dt);
        };
      }
    };
    this.advance = stepCow;
    this.board.append(arena, controls);
    if (!saved) {
      paint(0);
      stepCow(0);
      controls.append(this.button(s.start, () => begin(false)), this.button(s.untimed, () => begin(true)));
    } else if (index === COURSE.length) complete();
    else {
      setGate();
      // The clock cannot run while the player is still reading the restored scene.
      controls.append(untimed ? action : this.button(line('Reprendre', 'Resume'), () => begin(false)));
    }
  }

  private records(puzzle: Extract<Puzzle, { kind: 'records' }>, rng: Rng): void {
    const saved = this.options.resume;
    if (saved?.kind === 'records') {
      if (saved.landed) return this.readyRecord();
      return this.chooseRecordTarget(puzzle, saved.album, rng);
    }
    const albums = el('div', { class: 'record-albums' });
    for (const [cover, album] of puzzle.albums.entries()) {
      const button = this.button(album, () => {
        this.options.progress?.({ kind: 'records', album: cover, landed: false });
        this.chooseRecordTarget(puzzle, cover, rng);
      });
      button.dataset.cover = String(cover);
      albums.append(button);
    }
    this.board.append(albums);
  }

  private directory(entries: readonly string[], rng: Rng): void {
    const s = S().scavenge;
    const screen = el('div', { class: 'directory-screen', data: { page: 'standby' } });
    const keys = el('div', { class: 'directory-keys' });
    const showAddress = () => {
      screen.dataset.page = 'address';
      const mark = this.button(s.directoryMark, this.solved);
      keys.replaceChildren(el('p', { text: s.directoryCache }), mark);
      mark.focus();
    };
    const showIndex = () => {
      screen.dataset.page = 'index';
      const routes = shuffled([0, 1, 2], rng).map(index => this.button(entries[index]!, () => {
        if (index !== 0) {
          keys.querySelectorAll('button').forEach(button => {
            button.disabled = true;
            if (button.textContent === entries[index]) button.classList.add('missed-choice');
          });
          this.miss(s.directoryMiss, screen);
          return;
        }
        audio.play('ready');
        this.options.progress?.({ kind: 'directory', page: 'address' });
        showAddress();
      }));
      keys.replaceChildren(...routes);
      this.focus();
    };
    screen.append(keys);
    this.board.append(screen);
    const saved = this.options.resume;
    if (saved?.kind === 'directory') {
      if (saved.page === 'address') showAddress();
      else showIndex();
    } else keys.append(this.button(s.directoryOpen, () => {
      audio.play('radio_squelch', 0.6);
      this.options.progress?.({ kind: 'directory', page: 'index' });
      showIndex();
    }));
  }

  private readyRecord(): void {
    this.finished = true;
    this.instruction.hidden = true;
    const s = S().scavenge;
    const take = el('button', { class: 'salvage-piece', text: s.take, onClick: this.solved });
    this.board.replaceChildren(take);
    this.status.textContent = s.recordClear;
    take.focus();
  }

  private chooseRecordTarget(puzzle: Extract<Puzzle, { kind: 'records' }>, cover: number, rng: Rng): void {
    const s = S().scavenge;
    const targets = shuffled([
      { label: puzzle.target, miss: null, sound: 'tin', noise: 0 },
      { label: puzzle.decoys[0][0], miss: puzzle.decoys[0][1], sound: 'thud', noise: RECORD_DECOY_NOISE[0] },
      { label: puzzle.decoys[1][0], miss: puzzle.decoys[1][1], sound: 'broken', noise: RECORD_DECOY_NOISE[1] },
    ] as const, rng);
    const lane = el('div', { class: 'record-lane' });
    const buttons = el('div', { class: 'record-targets' }, targets.map((target, index) => this.button(target.label, () => {
      this.finished = true;
      for (const button of buttons.querySelectorAll('button')) button.disabled = true;
      const disc = el('span', { class: 'record-flight' });
      disc.style.setProperty('--record-landing', `${(index + 0.5) * 100 / targets.length}%`);
      lane.append(disc);
      audio.play('fling', 0.6);
      let showMiss: (() => void) | undefined;
      if (target.miss !== null) {
        // The throw is committed now. Its consequences must survive a reload during the flight.
        buttons.children[index]!.classList.add('missed-choice');
        this.onNoise(target.noise);
        this.onFailure(target.miss, show => { showMiss = show; });
      } else this.options.progress?.({ kind: 'records', album: cover, landed: true });
      const land = () => {
        this.instruction.hidden = true;
        audio.play(target.sound);
        if (showMiss) {
          audio.play('deny');
          showMiss();
          return;
        }
        this.readyRecord();
      };
      this.settlePresentation(.58, land);
    })));
    this.instruction.textContent = fmt(s.recordAim, { album: puzzle.albums[cover]! });
    this.board.replaceChildren(lane, buttons);
    this.focus();
  }

  private scale(unit: string, gauge: string, shape: ScaleShape, rng: Rng): void {
    const s = S().scavenge;
    const { weights, target } = scaleWeights(rng, shape);
    const selected = new Set<number>();
    const saved = this.options.resume;
    if (saved?.kind === 'scale' && saved.weight) selected.add(saved.weight);
    const load = el('b');
    const dial = el('div', { class: 'salvage-readout' }, [
      el('span', {}, [gauge, el('b', { class: 'scale-target', text: `${target} ${unit}` })]), el('span', {}, [s.loaded, load]),
    ]);
    // The beam leans towards the heavier side, as far as it goes when the pan is empty or holds twice too much.
    const picked = [el('i'), el('i')];
    const asked = el('i');
    asked.style.setProperty('--load', '1');
    const balance = el('div', { class: 'salvage-balance' }, [
      el('span', { class: 'balance-post' }),
      el('div', { class: 'balance-beam' }, [[asked], picked].map(load => el('div', { class: 'balance-pan' }, [el('div', {}, load)]))),
    ]);
    balance.setAttribute('aria-hidden', 'true');
    const pieces = el('div', { class: 'salvage-weights' });
    pieces.style.setProperty('--tags', String(weights.length));
    const update = (): number => {
      const tags = [...selected];
      const sum = tags.reduce((n, value) => n + value, 0);
      load.textContent = `${sum} ${unit}`;
      for (const [index, load] of picked.entries()) {
        load.hidden = tags[index] === undefined;
        load.style.setProperty('--load', String(Math.min(1, (tags[index] ?? 0) / target)));
      }
      balance.style.setProperty('--tilt', (11 * Math.max(-1, Math.min(1, (sum - target) / target))).toFixed(1));
      for (const btn of pieces.querySelectorAll('button')) btn.setAttribute('aria-pressed', String(selected.has(Number(btn.value))));
      return sum;
    };
    for (const weight of weights) {
      const button = this.button(`${weight} ${unit}`, () => {
        if (selected.has(weight)) selected.delete(weight);
        else selected.add(weight);
        const sum = update();
        this.status.textContent = '';
        if (selected.size !== 2) return this.options.progress?.({ kind: 'scale', weight: [...selected][0] ?? 0 });
        if (sum === target) this.solved();
        else this.miss(fmt(s.wrongSum, { n: sum, unit, target }));
      });
      button.value = String(weight);
      pieces.append(button);
    }
    update();
    this.board.append(balance, dial, pieces);
  }

  private circuit(shape: CircuitShape, rng: Rng): void {
    const board = circuitTiles(rng, shape);
    const { tiles } = board;
    const s = S().scavenge;
    const grid = el('div', { class: 'wire-grid' });
    grid.style.setProperty('--side', String(board.side));
    grid.style.setProperty('--inlet-row', String(board.inlet));
    grid.style.setProperty('--outlet-row', String(board.outlet));
    // The arrows are drawn by CSS; the instruction says where they are for anyone who cannot see them.
    // What the board needs is part of the search; trying every position is paid for in daylight, a piece at a time.
    const free = circuitFreeTurns(board);
    const ends = fmt(s.circuitEnds, { a: s.rows[board.side][board.inlet]!, b: s.rows[board.side][board.outlet]! });
    const allowance = fmt(s.circuitAllowance, { free, duration: durationLabel(CIRCUIT_FUMBLE.minutesPerTurn / 60) });
    this.offerHint(s.circuit, `${ends} ${allowance}`);
    const saved = this.options.resume?.kind === 'circuit' ? this.options.resume : null;
    const rotations = tiles.map((_, i) => saved?.rotations[i] ?? 0);
    rotations.forEach((n, i) => {
      for (let j = 0; j < n; j++) tiles[i] = turnTile(tiles[i]!);
    });
    let turns = saved?.turns ?? 0;
    let fumbled = this.options.extraMinutes ?? 0;
    const count = (): void => {
      this.status.textContent = fumbled > 0 ? fmt(s.circuitFumbled, { n: turns, duration: durationLabel(fumbled / 60) }) : fmt(s.circuitTurns, { n: turns, free });
      this.status.classList.toggle('fumbling', fumbled > 0);
    };
    count();
    const buttons = tiles.map((_, index) => this.button('', () => {
      tiles[index] = turnTile(tiles[index]!);
      const minutes = circuitTurnMinutes(board, ++turns);
      if (minutes > 0) fumbled += this.options.onFumble?.(minutes) ?? minutes;
      rotations[index] = (rotations[index]! + 1) % 4;
      this.options.progress?.({ kind: 'circuit', turns, rotations: [...rotations] });
      count();
      draw(index);
    }));
    let previousRoute: string | null = null;
    const draw = (turned?: number): void => {
      const trace = traceCircuit(board);
      const order = [...trace.lit];
      const route = order.map(index => `${index}:${tiles[index]}`).join(',');
      const traceChange = previousRoute !== null && route !== previousRoute;
      previousRoute = route;
      grid.classList.toggle('complete', trace.complete);
      buttons.forEach((button, i) => {
        const step = order.indexOf(i);
        if (turned === undefined || turned === i) {
          const ends = PORTS.filter(port => tiles[i]! & port);
          const rotor = el('span', { class: 'wire-rotor' }, ends.map(port => el('i', { class: `lead lead-${port}` })));
          rotor.classList.toggle('turned', turned === i);
          rotor.setAttribute('aria-hidden', 'true');
          button.querySelector('.wire-rotor')?.remove();
          button.prepend(rotor);
          const sides = ends.map(port => s.directions[PORTS.indexOf(port)]).join(' / ');
          button.setAttribute('aria-label', `${fmt(s.tile, { n: i + 1 })} · ${sides}`);
        }
        if (traceChange) {
          button.querySelector('.route-glint')?.remove();
          if (step >= 0) {
            const glint = el('i', { class: 'route-glint', style: { animationDelay: `${120 + step * 55}ms` } });
            glint.setAttribute('aria-hidden', 'true');
            button.append(glint);
          }
        }
        button.classList.toggle('connected', step >= 0);
        button.classList.toggle('wire-end', !trace.complete && i === order.at(-1));
      });
    };
    draw();
    grid.append(...buttons);
    this.board.append(grid, this.button(s.routeTest, () => {
      const trace = traceCircuit(board);
      if (trace.complete) return this.succeed();
      const last = [...trace.lit].at(-1);
      const index = last ?? board.inlet * board.side;
      buttons[index]!.classList.add('missed-choice');
      this.miss(last === undefined ? s.inletBlocked : fmt(s.routeBroken, { n: index + 1 }), grid);
    }));
  }

  /** The puzzle is solved: the lot is taken, or first shows what it has to show. */
  private succeed(): void {
    if (!this.options.reveal) return this.solved();
    this.options.progress?.({ kind: 'reveal', found: false });
    this.unveil(this.options.reveal);
  }

  /** The work is done and the thing has something to show: read first, taken by its own button. */
  private unveil(reveal: Reveal, resuming = false): void {
    if (!resuming) audio.play(typeof reveal === 'function' ? 'ready' : reveal.sound ?? 'ready');
    this.advance = null;
    this.instruction.hidden = true;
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

  private padlock(pace: number, rng: Rng): void {
    const lock = new Padlock(rng, pace);
    if (this.options.resume?.kind === 'padlock') {
      lock.setRings = this.options.resume.rings;
      lock.angles.fill(0, 0, lock.setRings);
    }
    const s = S().scavenge;
    const rings = lock.angles.map(() => el('i', { class: 'lock-ring' }));
    const dial = el('div', { class: 'lock-dial' }, [...rings, el('i', { class: 'lock-spindle' }), el('i', { class: 'lock-guide' })]);
    dial.style.setProperty('--gate', `${GATE_HALF_ANGLE}deg`);
    const housing = el('div', { class: 'lock-housing' }, [el('i', { class: 'lock-shackle' }), dial]);
    housing.setAttribute('aria-hidden', 'true');
    const stamps = rings.map((_, i) => el('span', { text: String(i + 1) }));
    const progress = el('div', { class: 'lock-progress' }, stamps);
    progress.setAttribute('aria-hidden', 'true');
    const action = this.button(s.catchRing, () => {
      if (lock.open) return this.solved();
      if (!lock.catchRing()) {
        const hour = Math.round(lock.angles[lock.setRings]! / 30) || 12;
        this.miss(`${fmt(s.ringCount, { n: lock.setRings })} · ${fmt(s.slipped, { hour })}`, housing);
        return;
      }
      this.options.progress?.({ kind: 'padlock', rings: lock.setRings });
      paint();
      if (lock.open) {
        audio.play('unlock');
        action.textContent = s.take;
        this.advance = null;
      } else audio.play('bolt_seat', .48, 1.12);
    });
    const rotate = (index: number): void => {
      rings[index]!.style.transform = `rotate(${lock.angles[index]}deg)`;
    };
    const paint = (): void => {
      rings.forEach((ring, i) => {
        rotate(i);
        ring.classList.toggle('turning', i === lock.setRings);
        ring.classList.toggle('latched', i < lock.setRings);
        stamps[i]!.classList.toggle('latched', i < lock.setRings);
      });
      housing.classList.toggle('unlatched', lock.open);
      housing.classList.toggle('aligned', lock.aligned);
      this.status.textContent = lock.open ? s.lockOpen : fmt(s.ringCount, { n: lock.setRings });
    };
    const speed = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.55 : 1;
    if (lock.open) action.textContent = s.take;
    else this.advance = dt => {
      lock.advance(dt * speed);
      rotate(lock.setRings);
      housing.classList.toggle('aligned', lock.aligned);
    };
    paint();
    this.board.append(housing, el('div', { class: 'lock-controls' }, [progress, action]));
  }

  private timing(action: string, motion: CatchMotion, width: number, rng: Rng): void {
    const s = S().scavenge;
    const needle = el('i', { class: 'catch-needle' });
    const band = el('i', { class: 'catch-band' });
    const track = el('span', { class: `catch-track catch-${motion}` }, [band, needle]);
    track.setAttribute('aria-hidden', 'true');
    const bands = catchBands(rng, width);
    let count = this.options.resume?.kind === 'timing' ? 1 : 0;
    let phase = rng.next() * 2;
    let position = 0;
    const placeBand = (): void => {
      const start = bands[count]!;
      if (motion === 'swing') {
        // Conic angles run clockwise from twelve; the pendulum hangs at six and sweeps 45° either way.
        track.style.setProperty('--band-from', `${225 - 90 * (start + width)}deg`);
        track.style.setProperty('--band-to', `${225 - 90 * start}deg`);
      } else if (motion === 'spin') {
        // A whole turn, clockwise from twelve like the bright spoke itself.
        track.style.setProperty('--band-from', `${360 * start}deg`);
        track.style.setProperty('--band-to', `${360 * (start + width)}deg`);
      } else {
        band.style.setProperty('--band-start', `${(start * 100).toFixed(1)}%`);
        band.style.setProperty('--band-size', `${(width * 100).toFixed(1)}%`);
      }
    };
    this.advance = dt => {
      phase = (phase + dt * NEEDLE_PACE) % 2;
      position = needleAt(phase, motion);
      if (motion === 'swing') needle.style.transform = `rotate(${45 - 90 * position}deg)`;
      else if (motion === 'spin') needle.style.transform = `rotate(${360 * position}deg)`;
      else needle.style.setProperty('--needle', `${position * 100}%`);
    };
    this.advance(0);
    placeBand();
    this.status.textContent = fmt(s.caught, { n: count });
    const grab = this.button(action, () => {
      const result = catchResult(phase, position, bands[count]!, width, motion);
      if (result !== 'caught') {
        this.miss(`${fmt(s.caught, { n: count })} · ${s.missed[motion][result]}`, track);
        return;
      }
      if (++count === bands.length) return this.succeed();
      this.options.progress?.({ kind: 'timing' });
      // Taken off and read back, so that the pulse starts again on every catch and not only the first.
      delete track.dataset.impact;
      void track.offsetWidth;
      track.dataset.impact = 'caught';
      placeBand();
      this.status.textContent = fmt(s.caught, { n: count });
    });
    grab.classList.add('catch-action');
    grab.prepend(track);
    this.board.append(grab);
  }

  private rummage(puzzle: Extract<Puzzle, { kind: 'rummage' }>, shape: RummageShape, rng: Rng, bench: boolean): void {
    const s = S().scavenge;
    const pile = new Rummage(rng, shape);
    const saved = this.options.resume;
    if (saved?.kind === 'rummage') {
      for (const id of saved.probed) pile.probe(id);
      for (const id of saved.taken) pile.take(id);
    }
    const progress = () => this.options.progress?.({
      kind: 'rummage', probed: pile.order.filter(i => pile.isProbed(i)), taken: pile.order.filter(i => pile.isTaken(i)),
    });
    if (bench) this.instruction.textContent = pile.noiseUsed === 0 ? s.benchListen : this.options.mowerPresent ? s.benchHeard : s.benchQuiet;
    else this.offerHint(fmt(s.rummage, { times: s.rummageTimes[shape.loudCost] }), s.noiseRisk);
    let footstep = 0;
    let elapsed = 0;
    this.mowerRunning = bench && !pile.noiseUsed && this.options.mowerPresent === true;
    if (this.mowerRunning) audio.play('mower', .32);
    if (bench) this.instruction.setAttribute('role', 'status');
    if (bench) this.advance = dt => {
      elapsed += dt;
      if (this.mowerRunning && elapsed >= 1.4) {
        audio.play('mower', .32);
        elapsed = 0;
      } else if (footstep > 0 && elapsed >= .45) {
        audio.play('step_gravel', footstep === 2 ? .4 : .62);
        footstep--;
        elapsed = 0;
      }
    };
    const leaveWithBox = bench && this.options.takeBox ? this.button(s.benchLeave, this.options.takeBox) : null;
    const heard = (): number => rummageNoise(pile.noiseUsed, shape.noise);
    const meter = el('span', { class: 'rummage-noise' });
    const grid = el('div', { class: 'rummage-pile', data: { gesture: puzzle.sound } });
    const said = (item: number): string => {
      const result = pile.reveal(item);
      return result.good ? puzzle.good : puzzle.junk[result.found];
    };
    const cards = pile.order.map(item => {
      const name = puzzle.items[item]!;
      const reveal = el('small', { class: 'rummage-reveal', text: s.rummageUnknown });
      const gesture = el('span', { class: 'rummage-gesture' });
      gesture.setAttribute('aria-hidden', 'true');
      const cost = pile.cost(item);
      const loud = cost > 1;
      // A loud container's cost rides on its tag, not its button: the button stays one line at every width.
      const probe = this.button(puzzle.probe, () => {
        const before = heard();
        const firstShake = pile.noiseUsed === 0;
        if (!pile.probe(item)) return;
        if (bench && firstShake) {
          this.instruction.textContent = this.mowerRunning ? s.benchHeard : s.benchQuiet;
          if (this.mowerRunning) {
            audio.fadeOut('mower', .08);
            this.mowerRunning = false;
            elapsed = 0;
            footstep = 2;
          }
        }
        const louder = heard() - before;
        if (louder > 0) this.onNoise(louder);
        progress();
        // The spot's own gesture, louder for the containers the game calls loud.
        audio.play(`probe_${puzzle.sound}`, loud ? 0.7 : 0.5);
        gesture.classList.add('probed');
        paint();
      });
      const take = this.button(s.rummageTake, () => {
        const result = pile.take(item);
        if (result === 'wrong') {
          card.classList.add('missed-choice');
          reveal.textContent = said(item);
          return this.miss(fmt(s.rummageWrong, { item: name, what: said(item) }));
        }
        audio.play('ready');
        if (result === 'done') return this.solved();
        progress();
        paint();
        this.focus();
      });
      probe.setAttribute('aria-label', `${puzzle.probe} · ${name}${loud ? ` · ${s.rummageLoud}` : ''}`);
      take.setAttribute('aria-label', `${s.rummageTake} · ${name}`);
      const card = el('div', { class: loud ? 'rummage-item loud' : 'rummage-item' }, [
        el('div', { class: 'rummage-label' }, [gesture, el('strong', { text: name })]),
        loud ? el('em', { class: 'rummage-loud', text: `${s.rummageLoud} ${'●'.repeat(cost)}` }) : null, reveal,
        el('div', { class: 'rummage-actions' }, [probe, take]),
      ]);
      if (bench) {
        const label = card.querySelector('strong')!;
        probe.replaceChildren(label);
        probe.title = puzzle.probe;
        card.prepend(probe);
      }
      return { item, card, reveal, probe, take };
    });
    const paint = (): void => {
      for (const { item, card, reveal, probe, take } of cards) {
        const known = pile.isProbed(item);
        reveal.textContent = known ? said(item) : s.rummageUnknown;
        card.dataset.state = pile.isTaken(item) ? 'taken' : known ? (pile.reveal(item).good ? 'good' : 'junk') : 'unknown';
        probe.disabled = !pile.canProbe(item);
        // Something already heard to be junk is not worth a grab.
        take.disabled = pile.isTaken(item) || (known && !pile.reveal(item).good);
      }
      if (leaveWithBox) leaveWithBox.hidden = pile.found !== 1;
      const used = pile.noiseUsed;
      meter.textContent = `${fmt(s.rummageNoise, { n: used, max: shape.noise })} ${'●'.repeat(used)}${'○'.repeat(pile.noiseLeft)}`;
      const stuck = cards.every(({ item }) => !pile.canProbe(item));
      this.status.textContent = `${fmt(s.rummageFound, { n: pile.found, total: RUMMAGE.wanted })}${stuck ? ` · ${s.rummageQuiet}` : ''}`;
    };
    grid.append(...cards.map(({ card }) => card));
    paint();
    this.board.append(meter, grid);
    if (leaveWithBox) this.board.append(leaveWithBox);
  }
}
