import { endingId } from '../core/endings';
import { CONVOY, moves, route, travelEstimate, type Move } from '../core/escape';
import type { App, Scene } from '../engine/app';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { archiveReplay } from '../engine/replays';
import { rememberEnding } from '../engine/progress';
import { loadFilm } from '../render/escape-film';
import { Screening } from './escape-screening';
import { hush, say } from '../engine/voice';
import { drawPlate, oneArmed } from './common';
import { convoyTape } from './band-memories';
import road from './escape.webp';
import { albumButton } from './ending-album';
import { account, endingNames, labels, titles } from './escape-story';
import { goDay, goEscape, goTitle, goTravel } from './flow';
import './escape.css';

const clock = (minutes: number) => [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':');
let roadside: HTMLImageElement | undefined;

export class EscapeScene implements Scene {
  constructor(private readonly app: App) {}
  private get log() { return this.app.state!.escape ?? []; }
  private get channel() { return 16 + (this.app.state!.seed >>> 0) % 7; }
  private plate = 'plate_radio_set';
  private dial = 14;
  private pressure = 0;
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
    const panel = el('section', { class: 'escape-page' });
    this.plate = ending === 'detour' ? 'plate_return' : ending === 'cold' ? 'plate_drive_cabin'
      : stop === 'call' ? 'plate_radio_set' : stop === 'barrier' ? 'plate_roadblock'
      : stop === 'seat' || stop === 'boot' || stop === 'farewell' ? 'plate_trunk' : 'plate_drive_road';
    const actions = el('div', { class: 'escape-actions' });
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
    panel.append(el('p', { text: account(r, log) }));
    if (stop === 'call') panel.append(this.tape());
    if (stop === 'fork' && r.inspected) {
      root.append(el('figure', { class: 'escape-rubbing' }, [
        el('figcaption', { text: L('Empreinte sous la flèche', 'Mark under the sign') }),
      ]));
    }
    if (!ending && stop === 'bridge') panel.append(this.receiver(r.passenger === 'leonie'));
    if (!ending && r.ticket && ['station', 'barrier', 'bridge'].includes(stop)) {
      panel.append(el('aside', { text: L('SAM.  06:12   /   GAZOLE   ·   84 L\nAu dos  —  Bac du convoi · CB ', 'SAT.  06:12   /   DIESEL   ·   84 L\nOn the back  —  Convoy ferry · CB ') + this.channel + '  /  11:00' }));
    }
    const names = labels(r);
    for (const move of moves(r)) {
      const after = route(state.hoursLeft, [...log, move], state)!;
      const estimate = travelEstimate(r, move, after);
      const clue = move === 'inspect' || move === 'receipt' || move === 'ledger';
      const text = el('span', { text: names[move] });
      if (estimate?.wait) {
        const { wait, minutes } = estimate;
        text.append(el('em', { text: L(`Attente ${wait} min · Route ${minutes - wait} min`,
          `Wait ${wait} min · Drive ${minutes - wait} min`) }));
      }
      const price = estimate ? el('small', { text: '+' + estimate.minutes + ' min' }) : null;
      if (estimate && price && !clue) {
        const time = el('time', { text: clock(estimate.arrival) });
        time.setAttribute('aria-label', L('Arrivée à ', 'Arrival at ') + time.textContent);
        if (estimate.arrival > CONVOY && r.minutes <= CONVOY) time.className = 'late';
        price.append(time);
      }
      const label = el('span', { class: 'escape-label' }, [text, price]);
      const button = el('button', { data: { move }, onClick: () => this.choose(move) }, [label]);
      if (clue) {
        button.className = 'escape-clue';
        root.append(button);
      } else if (move === 'fill') {
        actions.append(this.pump(button, !!r.week?.oneArm), button);
      } else actions.append(button);
    }
    if (!ending && driving && stop !== 'signal' && stop !== 'ridge') {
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
    if (log.length) panel.append(el('button', { class: 'escape-back', text: L('↶  Reprendre avant ce choix', '↶  Rewind one choice'), onClick: () => this.back() }));
    root.append(panel);
    this.app.ui.replaceChildren(root);
    heading.focus({ preventScroll: true });
    if (shot) this.screening = new Screening(shot, r, panel, heading);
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

  private pump(fill: HTMLButtonElement, oneArm: boolean) {
    const stroke = oneArm ? 2 : 3;
    const gauge = el('meter');
    gauge.max = 8;
    gauge.low = 4.9;
    gauge.high = 5.1;
    gauge.optimum = 5;
    const status = el('output');
    const adjust = (delta: number) => {
      const pressure = this.pressure = Math.max(0, Math.min(8, this.pressure + delta));
      gauge.value = pressure;
      fill.disabled = pressure !== 5;
      status.textContent = pressure + ' / 5 bar · ' + (pressure === 5 ? L('Pompe amorcée', 'Pump primed')
        : pressure < 5 ? L('Monter à 5 bar', 'Raise to 5 bar') : L('Trop de pression', 'Pressure too high'));
      if (delta) audio.play(pressure === 5 ? 'car_latch' : 'radio_knob');
    };
    adjust(0);
    return el('div', { class: 'escape-pump' }, [
      gauge, status,
      el('button', { text: L('Pomper +', 'Pump +') + stroke, onClick: () => adjust(stroke) }),
      el('button', { text: L('Purger −1', 'Bleed −1'), onClick: () => adjust(-1) }),
    ]);
  }

  private receiver(conductor: boolean) {
    const readout = el('b');
    const message = el('div');
    message.setAttribute('aria-live', 'polite');
    const refresh = () => {
      readout.textContent = 'CB  ' + this.dial;
      message.textContent = this.dial === this.channel
        ? L('« Au bruit du train, descendez sous les rails. Ignorez la voix qui dit bienvenue. »',
          '“When you hear the train, go down under the tracks. Ignore the voice saying welcome.”')
        : conductor ? L('Léonie montre son ticket. « Essaie le ', 'Léonie points at her ticket. “Try channel ') + this.channel + L('. »', '.”')
        : L('Du souffle. Le canal est sur le ticket.', 'Static. The channel is on the receipt.');
    };
    const knob = (n: number) => {
      const b = el('button', { text: n < 0 ? '−' : '+', onClick: () => {
        this.dial = (this.dial - 12 + n + 13) % 13 + 12;
        audio.play('radio_knob');
        refresh();
      } });
      b.setAttribute('aria-label', n < 0 ? L('Canal précédent', 'Previous channel') : L('Canal suivant', 'Next channel'));
      return b;
    };
    refresh();
    return el('div', { class: 'escape-cb' }, [knob(-1), readout, knob(1), message]);
  }

  private save(log: readonly Move[]) {
    this.app.state = { ...this.app.state!, phase: 'escape', escape: log };
    this.app.save();
  }

  private choose(move: Move) {
    const next = [...this.log, move];
    const state = this.app.state!;
    const r = route(state.hoursLeft, next, state);
    if (!r) return;
    hush();
    audio.play('click');
    this.save(next);
    if (['alone', 'can', 'cutters', 'tracks', 'arrow', 'postal', 'rescue', 'leave', 'siding', 'packAid', 'fill', 'rush', 'vouch', 'drop', 'pass', 'cross', 'cut', 'guide'].includes(move)) {
      goTravel(this.app, { plate: 'plate_drive_road', title: titles()[r.stop], sub: clock(r.minutes),
        ignitionAt: this.app.time, next: () => goEscape(this.app) });
    } else this.show();
  }

  private home() {
    const { escape, ...state } = this.app.state!;
    if (state.phase === 'escape') {
      this.app.state = { ...state, phase: 'day' };
      this.app.save();
    }
    goDay(this.app);
  }

  private back() {
    if (!this.log.length) return this.home();
    this.save(this.log.slice(0, -1));
    this.show();
  }

  exit() { this.stopTape(); this.screening?.stop(); hush(); }
  onKeyDown(code: string) { if (code === 'Escape') goTitle(this.app); }
  update(dt: number) {
    this.screening?.tick(dt);
    if (this.listening?.started && !audio.speaking) this.stopTape();
  }
  render(ctx: CanvasRenderingContext2D) {
    drawPlate(ctx, this.plate, { oneArmed: oneArmed(this.app.state) });
    this.screening?.draw(ctx);
  }
}
