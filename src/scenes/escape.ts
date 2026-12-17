import { endingId } from '../core/endings';
import { CONVOY, moves, route, type Move } from '../core/escape';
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
import { albumButton } from './ending-album';
import { account, endingNames, labels, titles } from './escape-story';
import { goDay, goEscape, goTitle, goTravel } from './flow';
import './escape.css';

const clock = (minutes: number) => [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':');
const clue = { inspect: [45, 40], receipt: [16, 54], ledger: [35, 65] } as const;

export class EscapeScene implements Scene {
  constructor(private readonly app: App) {}
  private get log() { return this.app.state!.escape ?? []; }
  private get channel() { return 16 + (this.app.state!.seed >>> 0) % 7; }
  private plate = 'plate_radio_set';
  private dial = 14;
  private pressure = 0;
  private screening: Screening | undefined;

  enter() {
    loadFilm();
    hush();
    audio.setMusic('none');
    audio.setAmbience('day');
    this.show();
  }

  private show() {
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
    const heading = el('h1', { text: ending ? endingNames()[ending] : titles()[stop] });
    heading.tabIndex = -1;
    const passenger = r.passenger === 'marcel' ? 'Marcel' : r.passenger ? 'Léonie' : L('Seul', 'Alone');
    const cargo = [passenger, r.can && L('Essence', 'Fuel'), r.cutters && L('Pince', 'Cutters')].filter(Boolean).join('  ·  ');
    const driving = r.can || r.cutters;
    panel.append(
      el('header', {}, [
        el('span', { text: ending ? L('Fin de route', 'End of the road') : stop === 'ridge' ? L('Dimanche · Aube', 'Sunday · Dawn') : L('Samedi', 'Saturday') + '  /  ' + clock(r.minutes) }),
        el('button', { text: L('Menu', 'Menu'), onClick: () => goTitle(this.app) }),
      ]),
      heading,
    );
    if (driving) panel.append(el('div', { class: 'escape-cargo', text: cargo }));
    panel.append(el('p', { text: account(r, log) }));
    if (stop === 'call') {
      for (const id of ['vo_band_convoy', 'vo_band_bridge'] as const) {
        panel.append(el('button', { class: 'escape-voice', text: '▶  ' + S().voice[id],
          onClick: () => say(id, { interrupt: true, subtitle: false }) }));
      }
    }
    if (!ending && stop === 'bridge') panel.append(this.receiver(r.passenger === 'leonie'));
    if (!ending && r.ticket && ['station', 'barrier', 'bridge'].includes(stop)) {
      panel.append(el('aside', { text: L('SAM.  06:12   /   GAZOLE   ·   84 L\nAu dos  —  Bac du convoi · CB ', 'SAT.  06:12   /   DIESEL   ·   84 L\nOn the back  —  Convoy ferry · CB ') + this.channel + '  /  11:00' }));
    }
    const actions = el('div', { class: 'escape-actions' });
    const names = labels(r);
    for (const move of moves(r)) {
      const after = route(state.hoursLeft, [...log, move], state)!;
      const unknownRoad = stop === 'fork' && !r.inspected && (move === 'tracks' || move === 'arrow');
      const cost = unknownRoad ? 0 : after.minutes - r.minutes;
      const button = el('button', { data: { move }, onClick: () => this.choose(move) }, [
        names[move], cost ? el('small', { text: '+' + cost + ' min' }) : null,
      ]);
      if (move === 'inspect' || move === 'receipt' || move === 'ledger') {
        const [x,y] = clue[move];
        button.className = 'escape-clue';
        button.style.left = x + '%';
        button.style.top = y + '%';
        root.append(button);
      } else if (move === 'fill') {
        actions.append(this.pump(button, !!r.week?.oneArm), button);
      } else actions.append(button);
    }
    if (!ending && driving && stop !== 'signal' && stop !== 'ridge') {
      const left = CONVOY - r.minutes;
      panel.append(el('small', { class: 'escape-time', text: left >= 0
        ? L('Fermeture dans ', 'Gate closes in ') + left + ' min'
        : L('Barrière fermée à 11 h', 'Gate closed at 11 am') }));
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

  exit() { this.screening?.stop(); hush(); }
  onKeyDown(code: string) { if (code === 'Escape') goTitle(this.app); }
  update(dt: number) { this.screening?.tick(dt); }
  render(ctx: CanvasRenderingContext2D) {
    drawPlate(ctx, this.plate, { oneArmed: oneArmed(this.app.state) });
    this.screening?.draw(ctx);
  }
}
