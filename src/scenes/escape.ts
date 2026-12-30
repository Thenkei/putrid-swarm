import { wagonCondition } from '../core/wagon-condition';
import { endingId } from '../core/endings';
import { beforeEmptyTank, CB, CONVOY, convoyChannel, escapeGear, isDrive, landing, moves, route, travelEstimate, type EscapeGear, type Move, type Route } from '../core/escape';
import type { App, Scene } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { archiveReplay } from '../engine/replays';
import { rememberEnding } from '../engine/progress';
import { layGuitar, loadFilm } from '../render/escape-film';
import { calmMotion } from '../render/lighting';
import { loadRiver, paintShore, type RiverView } from '../render/river';
import { RiverTrip } from './river-trip';
import { Screening } from './escape-screening';
import { hush, say } from '../engine/voice';
import { drawPlate, oneArmed } from './common';
import { convoyTape } from './band-memories';
import road from './escape.webp';
import { albumButton } from './ending-album';
import { account, endingNames, labels, titles } from './escape-story';
import { layThings, type Painted } from './escape-things';
import { leavePage, turnPage } from './escape-turn';
import { goDay, goEscape, goTitle, goTravel } from './flow';
import { PauseMenu } from './pause';
import './escape.css';
import { fuelPump, receipt, receiver } from './escape-instruments';

const clock = (minutes: number) => [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':');
let roadside: HTMLImageElement | undefined;

export class EscapeScene implements Scene {
  private readonly overlay = el('div');
  private readonly pauseMenu: PauseMenu;
  private paused = false;

  constructor(private readonly app: App) {
    this.pauseMenu = new PauseMenu(app, this.overlay);
  }
  private get log() { return this.app.state!.escape ?? []; }
  private plate = 'plate_radio_set';
  /** The farewell is said and the boot still open: the guitar is in it. */
  private packed = false;
  private bank: RiverView | undefined;
  /** The style sheet paints this place on the page itself. */
  private onPage = false;
  private screening: Screening | undefined;
  private listening: { button: HTMLButtonElement; started: boolean } | null = null;

  enter() {
    loadFilm();
    // Decode the junction before the first drive, not over the wagon on arrival.
    if (!roadside) {
      roadside = new Image();
      roadside.src = road;
    }
    hush();
    audio.setMusic('none');
    audio.setAmbience('day');
    this.show();
  }

  private show() {
    this.stopTape();
    this.screening?.stop();
    this.screening = undefined;
    const log = this.log;
    const state = this.app.state!;
    const r = route(state.hoursLeft, log, state)!;
    const { stop, ending } = r;
    if (ending) {
      rememberEnding(endingId('escape', ending));
      if (!this.app.replaying) archiveReplay('escape', state);
    }
    const shot = ending ?? (stop === 'farewell' || stop === 'forest' || stop === 'ridge' ? stop : undefined);
    const root = el('div', { class: 'escape', data: { stop: ending ?? stop, ...(shot && { shot }) } });
    this.bank = ending ? undefined : stop === 'crossing' ? landing(r) : stop === 'signal' ? 'tracks' : undefined;
    if (this.bank || stop === 'barrier' || stop === 'bridge') loadRiver();
    if (this.bank) root.dataset.bank = this.bank;
    const panel = el('section', { class: 'escape-page' });
    this.plate = ending === 'detour' ? 'plate_return' : ending === 'cold' ? 'plate_drive_cabin'
      : stop === 'call' ? 'plate_radio_set' : stop === 'barrier' ? 'plate_roadblock'
      : stop === 'seat' || stop === 'boot' || stop === 'farewell' ? 'plate_trunk' : 'plate_drive_road';
    this.packed = !!r.week && (stop === 'seat' || stop === 'boot');
    this.onPage = !ending && (stop === 'fork' || stop === 'station' || stop === 'bridge');
    const actions = el('div', { class: 'escape-actions' });
    const things = new Map<Painted, HTMLButtonElement>();
    const heading = el('h1', { text: ending ? endingNames()[ending] : titles()[stop] });
    heading.tabIndex = -1;
    const passenger = r.passenger === 'marcel' ? 'Marcel' : r.passenger ? 'Léonie' : L('Seul', 'Alone');
    const cargo = [passenger, r.can && L('Essence', 'Fuel'), r.cutters && L('Pince', 'Cutters')].filter(Boolean).join('  ·  ');
    const driving = r.can || r.cutters;
    panel.append(
      el('header', {}, [
        el('span', { text: ending ? L('Fin de route', 'End of the road') : stop === 'ridge' ? L('Dimanche · Aube', 'Sunday · Dawn') : L('Samedi', 'Saturday') + '  /  ' + clock(r.minutes) }),
        el('button', { class: 'escape-jump', text: L('Choix ↓', 'Choices ↓'), onClick: () => {
          actions.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true });
          panel.scrollTop = actions.offsetTop - 52;
        } }),
        el('button', { text: L('Menu', 'Menu'), onClick: () => goTitle(this.app) }),
      ]),
      heading,
    );
    if (driving || stop === 'boot') panel.append(el('div', { class: 'escape-cargo', text: cargo }));
    const station = beforeEmptyTank(r,log);
    if (station) panel.append(el('strong', { class: 'escape-dry', text: L('Panne sèche', 'Out of fuel') }));
    panel.append(el('p', { text: account(r, log) }));
    if (stop === 'call') panel.append(this.tape());
    if (stop === 'barrier' && r.checked) {
      const isolated = r.passenger === 'marcel';
      root.append(el('figure', { class: 'escape-register', data: { status: isolated ? 'isolated' : 'cleared' } }, [
        el('figcaption', { text: L('Registre du dépôt', 'Depot register') }),
        el('b', { text: passenger }),
        el('span', { text: isolated ? L('Vendredi · 23 h', 'Friday · 11 pm') : L('Dernier ramassage', 'Last collection') }),
        el('strong', { text: isolated ? L('Morsure · isolé', 'Bite · isolated') : L('Sortie autorisée', 'Cleared to leave') }),
      ]));
    }
    if (!ending && stop === 'signal') things.set('tracks', this.tracks(panel, actions, log.at(-1) === 'cross'));
    if (stop === 'fork' && r.inspected) {
      root.append(el('figure', { class: 'escape-rubbing' }, [
        el('figcaption', { text: L('Empreinte sous la flèche', 'Mark under the sign') }),
      ]));
    }
    const channel = convoyChannel(state.seed);
    const adjust = (gear: EscapeGear) => this.save(log, r, gear);
    if (!ending && stop === 'bridge') {
      panel.append(receiver(channel, r.passenger === 'leonie', !!r.ticket, state.escapeGear?.dial ?? CB.start, adjust));
    }
    if (!ending && r.ticket && ['station', 'barrier', 'bridge'].includes(stop)) panel.append(receipt(channel));
    const names = labels(r);
    for (const move of moves(r)) {
      const after = route(state.hoursLeft, [...log, move], state)!;
      const estimate = travelEstimate(r, move, after);
      const look = move === 'inspect' || move === 'receipt' || move === 'ledger';
      const text = el('span', { text: names[move] });
      if (estimate?.wait) {
        const { wait, minutes } = estimate;
        text.append(el('em', { text: L(`Attente ${wait} min · Route ${minutes - wait} min`,
          `Wait ${wait} min · Drive ${minutes - wait} min`) }));
      }
      const price = estimate ? el('small', { text: '+' + estimate.minutes + ' min' }) : null;
      if (estimate && price && !look) {
        const time = el('time', { text: clock(estimate.arrival) });
        time.setAttribute('aria-label', L('Arrivée à ', 'Arrival at ') + time.textContent);
        if (estimate.arrival > CONVOY && r.minutes <= CONVOY) time.className = 'late';
        price.append(time);
      }
      const label = el('span', { class: 'escape-label' }, [text, price]);
      const button = el('button', { data: { move }, onClick: () => this.choose(move) }, [label]);
      if (look) {
        button.className = 'escape-look';
        things.set(move, button);
      }
      if (move === 'fill') {
        const gauge = fuelPump(button, !!r.week?.oneArm, state.escapeGear?.pressure ?? 0, adjust);
        things.set('pump', gauge.handle);
        actions.append(gauge.panel, button);
      } else actions.append(button);
    }
    if (!ending && !station && driving && stop !== 'signal' && stop !== 'ridge') {
      const left = CONVOY - r.minutes;
      const deadline = left > 0 ? L(`Bac à 11 h · encore ${left} min`, `Ferry at 11 am · ${left} min left`)
        : left === 0 ? L('11 h · Dernière minute pour embarquer', '11 am · Last minute to board')
        : L('Bac parti à 11 h', 'Ferry left at 11 am');
      panel.append(el('small', { class: 'escape-time', text: deadline }));
    }
    if (ending) {
      actions.append(albumButton('end')!, el('button', { data: { restart: '' }, text: this.app.replaying ? L('Retour au menu', 'Back to menu') : L('Revenir au samedi matin', 'Return to Saturday morning'), onClick: () => this.home() }));
    }
    if (stop === 'call' || stop === 'farewell') actions.append(el('button', { data: { stay: '' }, text: L('Rester pour le concert', 'Stay for the concert'), onClick: () => this.home() }));
    panel.append(actions);
    if (station) {
      const earlier = route(state.hoursLeft, station, state)!;
      panel.append(el('button', { class: 'escape-station-back',
        text: L('← Reprendre à la pompe', '← Rewind to the pump') + ' · ' + clock(earlier.minutes),
        onClick: () => { this.save(station, earlier); this.show(); },
      }));
    }
    if (log.length) panel.append(el('button', { class: 'escape-back', text: L('← Reprendre avant ce choix', '← Rewind one choice'), onClick: () => this.back() }));
    root.append(panel);
    layThings(root, panel, things);
    const before = this.app.ui.querySelector<HTMLElement>(':scope > .escape');
    const left = before && leavePage(this.app, before);
    this.app.ui.replaceChildren(root, this.overlay);
    heading.focus({ preventScroll: true });
    if (shot) this.screening = new Screening(shot, r, panel, heading, () => this.app.dissolve(), wagonCondition(state));
    if (left) turnPage(this.app, left, root);
  }

  private tracks(panel: HTMLElement, actions: HTMLElement, ferry: boolean) {
    const evidence = el('p', { class: 'escape-evidence', text: ferry
      ? L('Même dessin que les pneus du camion sur le bac. Les traces filent tout droit. À droite, la poussière est intacte.',
        'The tread matches the lorry on the ferry. The tracks lead straight on. The dust on the right is undisturbed.')
      : L('Deux sillons pleins de boue, comme au gué. Ils filent tout droit. À droite, la poussière est intacte.',
        'Two ruts full of mud, just like at the ford. They lead straight on. The dust on the right is undisturbed.') });
    evidence.hidden = true;
    evidence.id = 'river-tracks';
    const inspect = L('Voir les traces', 'Check the tracks');
    const label = el('span', { class: 'escape-label', text: inspect });
    const check = el('button', { class: 'escape-look escape-tracks', onClick: () => {
      evidence.hidden = !evidence.hidden;
      check.setAttribute('aria-expanded', String(!evidence.hidden));
      label.textContent = evidence.hidden ? inspect : L('Traces humides', 'Wet tracks');
      if (!evidence.hidden) evidence.scrollIntoView({ block: 'nearest' });
      audio.play('step_gravel', .35);
    } }, [label]);
    check.setAttribute('aria-controls',evidence.id);
    check.setAttribute('aria-expanded','false');
    evidence.setAttribute('role','status');
    panel.append(evidence);
    actions.append(check);
    return check;
  }

  private tape() {
    const { title, lines } = convoyTape();
    const muted = !audio.enabled || audio.volume === 0;
    const tape = el('div', { class: 'escape-tape' }, [
      el('small', { text: title + (muted ? L(' · Son coupé', ' · Muted') : '') }),
    ]);
    for (const [speaker, id] of lines) {
      const button = el('button', { class: 'escape-voice', disabled: muted }, [
        el('b', { text: speaker }), el('span', { text: S().voice[id] }),
      ]);
      button.setAttribute('aria-pressed', 'false');
      button.onclick = async () => {
        const stop = this.listening?.button === button;
        this.stopTape();
        if (stop) return;
        const request = this.listening = { button, started: false };
        button.setAttribute('aria-pressed', 'true');
        await audio.prepareSample(id);
        if (this.listening !== request || !button.isConnected) return;
        const seconds = say(id, { interrupt: true, subtitle: false });
        if (!audio.speaking) return this.stopTape();
        this.listening.started = true;
        button.style.setProperty('--playing', seconds + 's');
      };
      tape.append(button);
    }
    return tape;
  }

  private stopTape() {
    if (!this.listening) return;
    this.listening.button.setAttribute('aria-pressed', 'false');
    this.listening.button.style.removeProperty('--playing');
    this.listening = null;
    hush();
  }

  private save(log: readonly Move[], r: Route, settings?: EscapeGear) {
    const { escapeGear: previous, ...state } = this.app.state!;
    const gear = escapeGear(r, log, { ...previous, ...settings });
    this.app.state = { ...state, phase: 'escape', escape: log, ...(gear && { escapeGear: gear }) };
    this.app.save();
  }

  private choose(move: Move) {
    const next = [...this.log, move];
    const state = this.app.state!;
    const r = route(state.hoursLeft, next, state);
    if (!r) return;
    hush();
    audio.play('click');
    this.save(next, r);
    if (move === 'cross' || move === 'cut' || move === 'guide') {
      const crossing = { before: wagonCondition(state), after: wagonCondition(this.app.state!) };
      this.app.go(() => new RiverTrip(this.app.ui, move, clock(r.minutes), () => goEscape(this.app), !!r.week?.oneArm, crossing));
    } else if (isDrive(move)) {
      goTravel(this.app, { plate: 'plate_drive_road', title: titles()[r.stop], sub: clock(r.minutes),
        ignitionAt: this.app.time, next: () => goEscape(this.app) });
    } else this.show();
  }

  private home() {
    const { escape, escapeGear, ...state } = this.app.state!;
    if (state.phase === 'escape') {
      this.app.state = { ...state, phase: 'day' };
      this.app.save();
    }
    goDay(this.app);
  }

  private back() {
    if (!this.log.length) return this.home();
    const state = this.app.state!;
    const log = this.log.slice(0, -1);
    this.save(log, route(state.hoursLeft, log, state)!);
    this.show();
  }

  /** The film under the pause waits on its picture, and its music with it. */
  private togglePause() {
    this.paused = !this.paused;
    if (this.paused) this.stopTape();
    this.screening?.hold(this.paused);
    if (this.paused) this.pauseMenu.open(() => this.togglePause(), () => goTitle(this.app), false);
    else this.pauseMenu.close();
  }

  exit() { this.stopTape(); this.screening?.stop(); hush(); }
  onKeyDown(code: string) { if (code === 'Escape' || (this.paused && code === 'KeyP')) this.togglePause(); }
  update(dt: number) {
    if (this.paused) return;
    this.screening?.tick(dt);
    if (this.listening?.started && !audio.speaking) this.stopTape();
  }
  render(ctx: CanvasRenderingContext2D) {
    // Left black under a painted page: the road was seen through it as it thins out on the way to the next scene.
    if (this.onPage) return;
    if (this.bank) return paintShore(ctx, this.bank, calmMotion() ? 0 : this.app.time);
    drawPlate(ctx, this.plate, { oneArmed: oneArmed(this.app.state) });
    if (this.packed) layGuitar(ctx);
    this.screening?.draw(ctx);
  }
}
