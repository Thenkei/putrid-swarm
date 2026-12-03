import { SEARCH_HOURS, type SearchSpot } from '../core/data/locations';
import { COURSE, GATE_WINDOW, gateResult } from '../core/fairground';
import { GATE_HALF_ANGLE, Padlock } from '../core/padlock';
import { catchBands, inBand, NEEDLE_PACE, needleAt } from '../core/catch';
import { PUZZLE_CURVE, type PuzzleLevel } from '../core/difficulty';
import type { Rng } from '../core/rng';
import { Rummage, RUMMAGE, type RummageShape } from '../core/rummage';
import { circuitTiles, PORTS, scaleWeights, shuffled, traceCircuit, turnTile, type CatchMotion, type CircuitShape, type Puzzle, type ScaleShape } from '../core/scavenge';
import { RECORD_DECOY_NOISE, rummageNoise } from '../core/street-noise';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { fmt, S, durationLabel } from '../engine/i18n';
import { assetUrl } from '../engine/assets';

export class ScavengePanel {
  readonly root = el('div', { class: 'modal scavenge' });
  private readonly board = el('div', { class: 'salvage-board' });
  private readonly status = el('div', { class: 'salvage-status' });
  private readonly instruction = el('p', { class: 'salvage-instruction' });
  private readonly returnPreview = el('small', { class: 'search-return' });
  private advance: ((dt: number) => void) | null = null;

  private mowerRunning = false;
  private started = false;
  private finished = false;
  private coursePaused = false;

  constructor(
    puzzle: Puzzle, spotName: string, spot: SearchSpot, plate: string, rng: Rng, level: PuzzleLevel,
    private readonly solved: () => void, readonly cancel: () => void,
    private readonly onStart: () => void, private readonly onFailure: (message: string) => void,
    /**
     * Street noise made during the attempt, reported as it happens so it stands however the attempt ends,
     * backing out included (see core/street-noise.ts); a failure's own noise is the caller's.
     */
    private readonly onNoise: (amount: number) => void = () => {},
    private readonly options: { forecast?: string; mowerPresent?: boolean; takeBox?: () => void } = {},
  ) {
    const s = S().scavenge;
    this.setForecast(options.forecast);
    const cost = el('small', { text: fmt(s.cost, { duration: durationLabel(SEARCH_HOURS) }) });
    const photo = el('aside', { class: 'salvage-photo', style: { backgroundPosition: `${spot.x * 100}% ${spot.y * 100}%` } }, [
      el('div', { class: 'salvage-caption' }, [el('strong', { text: spotName }), cost, this.returnPreview]),
    ]);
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
    this.instruction.textContent = puzzle.kind === 'timing' ? s.timing[puzzle.motion] : s[puzzle.kind];
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', puzzle.title);
    this.status.setAttribute('role', 'status');
    this.board.classList.add(`board-${puzzle.kind}`);
    const fairground = puzzle.kind === 'vachette';
    this.root.append(el('div', { class: fairground ? 'salvage-case vachette-case' : 'salvage-case' }, [fairground ? null : photo, el('div', { class: 'salvage-sheet' }, [
      el('h2', { text: puzzle.title }), el('p', { class: 'salvage-clue', text: puzzle.clue }),
      spot.fatalMiss ? el('strong', { class: 'salvage-danger', text: s.liftWarning }) : null,
      fairground ? el('div', { class: 'vachette-cost' }, [cost, this.returnPreview]) : null,
      this.instruction, this.board, this.status,
      el('button', { class: 'salvage-back', text: s.back, onClick: cancel }),
    ])]));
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
    }
  }

  close(): void {
    if (this.mowerRunning) audio.fadeOut('mower', .12);
    this.root.remove();
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.onStart();
  }

  private setForecast(forecast?: string): void {
    this.returnPreview.textContent = forecast ?? '';
    this.returnPreview.hidden = !forecast;
  }

  showFailure(message: string, retry: (() => void) | null, retryForecast?: string): void {
    const s = S().scavenge;
    this.setForecast(retryForecast);
    this.board.replaceChildren(el('strong', { text: fmt(s.spent, { duration: durationLabel(SEARCH_HOURS) }) }));
    this.board.className = 'salvage-board';
    this.status.textContent = message;
    if (retry) {
      const button = el('button', { class: 'salvage-piece salvage-retry', text: fmt(s.retry, { duration: durationLabel(SEARCH_HOURS) }), onClick: () => {
        if (!button.isConnected || button.disabled) return;
        button.disabled = true;
        retry();
      } });
      this.board.append(button);
      button.focus();
    } else this.root.querySelector<HTMLButtonElement>('.salvage-back')?.focus();
  }

  focus(): void {
    this.board.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }

  update(dt: number): void {
    this.advance?.(dt);
  }

  pauseCourse(): void {
    this.coursePaused = true;
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    return el('button', { class: 'salvage-piece', text: label, onClick: () => {
      if (this.finished || !this.root.isConnected) return;
      this.start();
      audio.play('click');
      action();
    } });
  }

  private miss(message: string): void {
    if (this.mowerRunning) audio.fadeOut('mower', .08);
    this.mowerRunning = false;
    this.finished = true;
    this.advance = null;
    audio.play('deny');
    this.onFailure(message);
  }

  private vachette(): void {
    const { fairground: s, take } = S().scavenge;
    const arenaArt = assetUrl('plate_vachette');
    const cowArt = assetUrl('vachette_cow');
    const cow = cowArt ? el('img', { class: 'vachette-cow' }) : null;
    if (cow && cowArt) {
      cow.src = cowArt;
      cow.alt = '';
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
    let index = 0;
    let elapsed = -leadIn;
    let untimed = false;

    const paint = (progress: number): void => {
      const gate = COURSE[index]!;
      const position = gate.from + (gate.to - gate.from) * Math.max(0, Math.min(1, progress));
      arena.style.setProperty('--vachette-position', `${position}%`);
      arena.dataset.inBand = String(gateResult(progress) === 'caught');
    };
    const setGate = (): void => {
      elapsed = -leadIn;
      this.status.textContent = fmt(s.gate, { n: index + 1, total: COURSE.length });
      gates.forEach((gate, i) => { gate.dataset.state = i < index ? 'closed' : i === index ? 'active' : 'pending'; });
      paint(untimed ? (GATE_WINDOW.opens + GATE_WINDOW.closes) / 2 : 0);
    };
    const action = this.button(s.close, () => {
      if (!untimed && elapsed < 0) return;
      const gate = COURSE[index]!;
      const result = untimed ? 'caught' : gateResult(elapsed / gate.seconds);
      if (result !== 'caught') return this.miss(s[result]);
      gates[index]!.dataset.state = 'closed';
      if (++index < COURSE.length) {
        setGate();
        return;
      }
      this.advance = null;
      arena.dataset.inBand = 'false';
      arena.style.setProperty('--vachette-position', `${gate.to}%`);
      this.status.textContent = s.clear;
      const collect = this.button(take, this.solved);
      controls.replaceChildren(collect);
      collect.focus();
    });
    const begin = (withoutTimer: boolean): void => {
      untimed = withoutTimer;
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
        };
      }
    };
    paint(0);
    controls.append(this.button(s.start, () => begin(false)), this.button(s.untimed, () => begin(true)));
    this.board.append(arena, controls);
  }

  private records(puzzle: Extract<Puzzle, { kind: 'records' }>, rng: Rng): void {
    const albums = el('div', { class: 'record-albums' });
    for (const [cover, album] of puzzle.albums.entries()) {
      const button = this.button(album, () => this.chooseRecordTarget(puzzle, album, rng));
      button.dataset.cover = String(cover);
      albums.append(button);
    }
    this.board.append(albums);
  }

  private directory(entries: readonly string[], rng: Rng): void {
    const s = S().scavenge;
    const screen = el('div', { class: 'directory-screen' });
    const open = this.button(s.directoryOpen, () => {
      audio.play('radio_squelch', 0.6);
      screen.replaceChildren(...shuffled([0, 1, 2], rng).map(index => this.button(entries[index]!, () => {
        if (index !== 0) {
          this.miss(s.directoryMiss);
          return;
        }
        audio.play('ready');
        const mark = this.button(s.directoryMark, this.solved);
        screen.replaceChildren(el('p', { text: s.directoryCache }), mark);
        mark.focus();
      })));
      this.focus();
    });
    screen.append(open);
    this.board.append(screen);
  }

  private chooseRecordTarget(puzzle: Extract<Puzzle, { kind: 'records' }>, album: string, rng: Rng): void {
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
      let remaining = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.58;
      lane.append(disc);
      audio.play('fling', 0.6);
      this.advance = (dt) => {
        remaining -= dt;
        if (remaining > 0) return;
        this.advance = null;
        this.instruction.hidden = true;
        audio.play(target.sound);
        if (target.miss !== null) {
          this.onNoise(target.noise);
          this.miss(target.miss);
          return;
        }
        const take = el('button', { class: 'salvage-piece', text: s.take, onClick: this.solved });
        this.board.replaceChildren(take);
        this.status.textContent = s.recordClear;
        take.focus();
      };
    })));
    this.instruction.textContent = fmt(s.recordAim, { album });
    this.board.replaceChildren(lane, buttons);
    this.focus();
  }

  private scale(unit: string, gauge: string, shape: ScaleShape, rng: Rng): void {
    const s = S().scavenge;
    const { weights, target } = scaleWeights(rng, shape);
    const selected = new Set<number>();
    const load = el('b');
    const dial = el('div', { class: 'salvage-readout' }, [
      el('span', {}, [gauge, el('b', { class: 'scale-target', text: `${target} ${unit}` })]), el('span', {}, [s.loaded, load]),
    ]);
    const pieces = el('div', { class: 'salvage-weights' });
    pieces.style.setProperty('--tags', String(weights.length));
    const update = (): number => {
      const sum = [...selected].reduce((n, value) => n + value, 0);
      load.textContent = `${sum} ${unit}`;
      for (const btn of pieces.querySelectorAll('button')) btn.setAttribute('aria-pressed', String(selected.has(Number(btn.value))));
      return sum;
    };
    for (const weight of weights) {
      const button = this.button(`${weight} ${unit}`, () => {
        if (selected.has(weight)) selected.delete(weight);
        else selected.add(weight);
        const sum = update();
        this.status.textContent = '';
        if (selected.size !== 2) return;
        if (sum === target) this.solved();
        else this.miss(fmt(s.wrongSum, { n: sum }));
      });
      button.value = String(weight);
      pieces.append(button);
    }
    update();
    this.board.append(dial, pieces);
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
    this.instruction.textContent = `${s.circuit} ${fmt(s.circuitEnds, { a: s.rows[board.side][board.inlet]!, b: s.rows[board.side][board.outlet]! })}`;
    const buttons = tiles.map((_, index) => this.button('', () => {
      tiles[index] = turnTile(tiles[index]!);
      draw();
    }));
    let previousRoute: string | null = null;
    const draw = (): void => {
      const trace = traceCircuit(board);
      const order = [...trace.lit];
      const route = order.map(index => `${index}:${tiles[index]}`).join(',');
      const traceChange = previousRoute !== null && route !== previousRoute;
      previousRoute = route;
      buttons.forEach((button, i) => {
        const ends = PORTS.filter(port => tiles[i]! & port);
        const leads = ends.map(port => el('i', { class: `lead lead-${port}` }));
        const step = order.indexOf(i);
        if (traceChange && step >= 0) {
          const glint = el('i', { class: 'route-glint', style: { animationDelay: `${step * 65}ms` } });
          glint.setAttribute('aria-hidden', 'true');
          leads.push(glint);
        }
        button.replaceChildren(...leads);
        button.classList.toggle('connected', step >= 0);
        const sides = ends.map(port => s.directions[PORTS.indexOf(port)]).join(' / ');
        button.setAttribute('aria-label', `${fmt(s.tile, { n: i + 1 })} · ${sides}`);
      });
    };
    draw();
    grid.append(...buttons);
    this.board.append(grid, this.button(s.routeTest, () => {
      if (traceCircuit(board).complete) this.solved();
      else this.miss(s.routeBroken);
    }));
  }

  private padlock(pace: number, rng: Rng): void {
    const lock = new Padlock(rng, pace);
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
        this.miss(`${fmt(s.ringCount, { n: lock.setRings })} · ${s.slipped}`);
        return;
      }
      paint();
      if (lock.open) {
        audio.play('unlock');
        action.textContent = s.take;
        this.advance = null;
      }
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
    this.advance = dt => {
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
    let count = 0;
    let phase = rng.next() * 2;
    let position = 0;
    const placeBand = (): void => {
      const start = bands[count]!;
      if (motion === 'swing') {
        // Conic angles run clockwise from twelve; the pendulum hangs at six and sweeps 45° either way.
        track.style.setProperty('--band-from', `${225 - 90 * (start + width)}deg`);
        track.style.setProperty('--band-to', `${225 - 90 * start}deg`);
      } else {
        band.style.setProperty('--band-start', `${(start * 100).toFixed(1)}%`);
        band.style.setProperty('--band-size', `${(width * 100).toFixed(1)}%`);
      }
    };
    this.advance = dt => {
      phase = (phase + dt * NEEDLE_PACE) % 2;
      position = needleAt(phase, motion);
      if (motion === 'swing') needle.style.transform = `rotate(${45 - 90 * position}deg)`;
      else needle.style.setProperty('--needle', `${position * 100}%`);
    };
    this.advance(0);
    placeBand();
    this.status.textContent = fmt(s.caught, { n: 0 });
    const grab = this.button(action, () => {
      if (!inBand(position, bands[count]!, width)) {
        this.miss(`${fmt(s.caught, { n: count })} · ${s.missed[motion]}`);
        return;
      }
      if (++count === bands.length) return this.solved();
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
    this.instruction.textContent = bench ? s.benchListen : fmt(s.rummage, { times: s.rummageTimes[shape.loudCost] });
    let footstep = 0;
    let elapsed = 0;
    this.mowerRunning = bench && this.options.mowerPresent === true;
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
    const grid = el('div', { class: 'rummage-pile' });
    const said = (item: number): string => {
      const result = pile.reveal(item);
      return result.good ? puzzle.good : puzzle.junk[result.found];
    };
    const cards = pile.order.map(item => {
      const name = puzzle.items[item]!;
      const reveal = el('small', { class: 'rummage-reveal', text: s.rummageUnknown });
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
        // The spot's own gesture, louder for the containers the game calls loud.
        audio.play(`probe_${puzzle.sound}`, loud ? 0.7 : 0.5);
        paint();
      });
      const take = this.button(s.rummageTake, () => {
        const result = pile.take(item);
        if (result === 'wrong') return this.miss(fmt(s.rummageWrong, { item: name, what: said(item) }));
        audio.play('ready');
        if (result === 'done') return this.solved();
        paint();
        this.focus();
      });
      probe.setAttribute('aria-label', `${puzzle.probe} · ${name}${loud ? ` · ${s.rummageLoud}` : ''}`);
      take.setAttribute('aria-label', `${s.rummageTake} · ${name}`);
      const card = el('div', { class: loud ? 'rummage-item loud' : 'rummage-item' }, [
        el('strong', { text: name }), loud ? el('em', { class: 'rummage-loud', text: `${s.rummageLoud} ${'●'.repeat(cost)}` }) : null, reveal,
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
