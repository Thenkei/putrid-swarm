import { relayControl, relayCue, relayDials, relayStage, switchHolds, type RelayAnswer, type RelayCue, type RelaySetting, type RelayStage } from '../core/last-watch';
import { smoothstep } from '../core/math';
import { el } from '../engine/dom';
import { audio } from '../engine/audio';
import { getLang } from '../engine/i18n';
import { pickLine, say, type Moment, type VoiceId } from '../engine/voice';
import { calmMotion } from '../render/lighting';
import { relayWitness } from './relay-witness';
import { relaySwitch } from './relay-switch';
import './last-watch.css';

export interface LastWatchOptions {
  readonly seed: number;
  /** The neighbour brought home on night 3, and the cub saved on night 6: who gives the figures, and who answers. */
  readonly neighbour: boolean;
  readonly child: boolean;
  /** The first time the instrument opens it explains itself: Hugo says what it is and what to do, and the target glows. */
  readonly explain: boolean;
  readonly answers: readonly RelayAnswer[];
  readonly observe: (id: 'flashes' | 'cry' | 'cough') => void;
  /** The switch held on OK: the relay's rules apply now. Returns what the glass then reads (the doors taken). */
  readonly engage: () => string;
  /** The first answer is being heard: who watches is written, and the desk can be taken back. */
  readonly answered: () => void;
}

/** After the switch holds, in seconds: the hum rising, the carrier caught, Hugo on the microphone, the first answer after him. */
const POWER = { humFrom: .3, humFull: 1.9, carrier: 1.1, settled: 1.9, call: 2.1, answerGap: .6, silence: 1.4 } as const;
const TUNED_METER = .62;
/** The hum keeps under a voice. */
const HUM_UNDER_VOICE = .55;
/** A cue that cannot wait still lets the line being said have its first second. */
const UNCUT = 1;
const CUES: Readonly<Record<RelayCue, Moment>> = { far: 'relayFar', closer: 'relayCloser', crests: 'relayCrests', almost: 'relayAlmost', caught: 'relayCaught' };

type Line = VoiceId | Moment;

/**
 * Hugo's lines at the instrument, never over one another. A line waits for the one being said; a cue that cannot wait
 * (the relay catching, the switch refused) cuts it, but only once it is a second old. Of the cues waiting, only the
 * latest is kept, and only while it is still true. The clock is the audio's: real seconds.
 */
class Lines {
  private busyUntil = 0;
  private startedAt = -Infinity;
  private pending: { line: Line; urgent: boolean; still: () => boolean } | null = null;
  private readonly queue: { line: Line | (() => Line | null); gap: number; said: (() => void) | undefined }[] = [];
  private freeSince = 0;

  private now = () => performance.now() / 1000;
  private busy = () => this.now() < this.busyUntil || audio.speaking;

  private speak(line: Line): number {
    const id = line.startsWith('vo_') ? line as VoiceId : pickLine(line as Moment);
    const seconds = say(id, { interrupt: true });
    this.startedAt = this.now();
    this.busyUntil = this.startedAt + seconds;
    return seconds;
  }

  /** A cue for what the hand just did. */
  cue(line: Line, still: () => boolean, urgent = false): void {
    this.pending = { line, urgent, still };
    this.tick();
  }

  /** Lines said in turn on the frames that follow, each `gap` seconds after the one before it has ended; a function is asked at its turn and may skip. */
  then(line: Line | (() => Line | null), gap = 0, said?: () => void): void {
    this.queue.push({ line, gap, said });
  }

  /** The cue waiting is no longer news (the switch has been thrown). */
  drop(): void {
    this.pending = null;
  }

  tick(): void {
    const now = this.now();
    if (this.pending && !this.pending.still()) this.pending = null;
    if (this.busy()) {
      this.freeSince = now;
      if (this.pending?.urgent && now - this.startedAt >= UNCUT) this.say(this.pending);
      return;
    }
    const next = this.queue[0];
    if (next) {
      if (now - Math.max(this.freeSince, this.busyUntil) < next.gap) return;
      this.queue.shift();
      const line = typeof next.line === 'function' ? next.line() : next.line;
      if (line) this.speak(line);
      next.said?.();
      if (line) return;
    }
    if (this.pending) this.say(this.pending);
  }

  private say(pending: { line: Line }) {
    this.pending = null;
    this.speak(pending.line);
  }
}

/**
 * The relay on the desk of the last night: line up the solid trace on the dotted one with the two sliders, then throw
 * the switch painted on the set up to OK. Each slider controls one property the glass shows, and stays in the player's hand.
 */
export function lastWatchDesk(field: HTMLElement, caption: HTMLElement, options: LastWatchOptions) {
  const fr = getLang() === 'fr';
  const still = calmMotion();
  const dials = relayDials(options.seed);
  const scope = el('canvas');
  scope.width = 720; scope.height = 200;
  scope.setAttribute('aria-hidden', 'true');
  const lines = new Lines();
  const setting = (): RelaySetting => ({ frequency: +freq.input.value, phase: +shift.input.value });
  const locked = () => switchHolds(setting(), dials);
  let stage: RelayStage;
  const makeDial = (label: string, min: number, max: number, target: number) => {
    const input = el('input');
    input.type = 'range'; input.min = String(min); input.max = String(max); input.value = String(min);
    input.setAttribute('aria-label', label);
    const value = el('output', { text: input.value });
    const tape = el('span', { text: label });
    const show = () => {
      value.value = input.value;
      input.setAttribute('aria-valuetext', input.value + (+input.value === target ? (fr ? ' · calée' : ' · matched') : ''));
    };
    input.addEventListener('input', () => {
      show();
      audio.play(locked() ? 'radio_squelch' : 'radio_knob', locked() ? 0.5 : 0.28);
      heard();
      redraw();
    });
    // A witness gives the figure. It goes on the tape above the slot, and the slider is left where the hand put it.
    return { input, root: el('label', {}, [tape, input, value]), note() { tape.textContent = label + ' · ' + target; } };
  };
  const freq = makeDial(fr ? 'Fréquence' : 'Frequency', 1, 9, dials.frequency);
  const shift = makeDial(fr ? 'Phase' : 'Phase', 0, 9, dials.phase);
  stage = relayStage(setting(), dials);
  const status = el('div', { class: 'last-watch-state' });
  status.id = 'last-watch-status';
  status.setAttribute('aria-live', 'polite');
  for (const dial of [freq, shift]) dial.input.setAttribute('aria-describedby', status.id);
  const toggle = relaySwitch(status.id, () => thrown());
  /** What the hand just did, as Hugo hears it: a change of stage is a cue. */
  function heard() {
    const now = relayStage(setting(), dials);
    const cue = relayCue(stage, now);
    stage = now;
    if (cue) lines.cue(CUES[cue], () => relayStage(setting(), dials) === now, cue === 'caught');
  }
  const updateStatus = (retry = false) => {
    const higher = +freq.input.value < dials.frequency;
    const later = +shift.input.value < dials.phase;
    freq.root.dataset.matched = String(+freq.input.value === dials.frequency);
    shift.root.dataset.matched = String(+shift.input.value === dials.phase);
    const error = Math.abs(+freq.input.value - dials.frequency) + Math.abs(+shift.input.value - dials.phase);
    meter.style.setProperty('--strength', String(TUNED_METER * Math.max(.15, 1 - error / 12)));
    status.dataset.locked = String(locked());
    // The control the hand is wanted on next pulses; the switch only once the traces are one.
    const wanted = relayControl(setting(), dials);
    receiver.dataset.want = wanted;
    toggle.want(wanted === 'switch');
    // One short line on the glass: what is off, and which way to move which slider. Thrown too early, it says so first.
    const way = +freq.input.value !== dials.frequency
      ? (fr ? (higher ? 'monte la fréquence.' : 'baisse la fréquence.') : (higher ? 'raise the frequency.' : 'lower the frequency.'))
      : (fr ? (later ? 'monte la phase.' : 'baisse la phase.') : (later ? 'raise the phase.' : 'lower the phase.'));
    const what = +freq.input.value !== dials.frequency
      ? (fr ? (higher ? 'Trop peu de crêtes. ' : 'Trop de crêtes. ') : (higher ? 'Too few crests. ' : 'Too many crests. '))
      : (fr ? 'Crêtes justes. ' : 'Crests right. ');
    const message = locked() ? (fr ? 'Crêtes superposées. Bascule sur OK.' : 'Crests lined up. Flip to OK.')
      : retry ? (fr ? 'Trop tôt : ' : 'Too soon: ') + way
      : what + way.charAt(0).toUpperCase() + way.slice(1);
    if (status.textContent !== message) status.textContent = message;
  };
  /** 0 until the switch holds; then seconds since. */
  let on = -1, elapsed = 0, connected = '';
  const paint = () => {
    const ctx = scope.getContext('2d');
    if (!ctx) return;
    const glass = ctx.createRadialGradient(358, 94, 12, 360, 100, 395);
    glass.addColorStop(0, '#293e32'); glass.addColorStop(1, '#101e1b');
    ctx.fillStyle = glass; ctx.fillRect(0, 0, 720, 200);
    ctx.strokeStyle = '#314442'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < 720; x += 30) { ctx.moveTo(x, 0); ctx.lineTo(x, 200); }
    for (let y = 0; y < 200; y += 25) { ctx.moveTo(0, y); ctx.lineTo(720, y); }
    ctx.stroke();
    if (!still && on >= 0 && on < POWER.carrier) {
      const sweep = smoothstep(.16, POWER.carrier, on);
      const bright = smoothstep(.08, .28, on) * (1 - smoothstep(.8, 1, sweep));
      const y = sweep * 200;
      const beam = ctx.createLinearGradient(0, y - 25, 0, y + 9);
      beam.addColorStop(0, '#78cca500');
      beam.addColorStop(.68, `rgba(120,204,165,${.18 * bright})`);
      beam.addColorStop(1, '#78cca500');
      ctx.fillStyle = beam;
      ctx.fillRect(0, y - 25, 720, 34);
    }
    const trace = (f: number, p: number, color: string, dash: number[], wobble = 0, width = 3, glow = 6) => {
      ctx.beginPath(); ctx.strokeStyle = color; ctx.setLineDash(dash); ctx.lineWidth = width;
      for (let x = 0; x <= 720; x += 2) {
        const roll = wobble * .015 * Math.sin(x * .023 + elapsed * 4);
        const y = 100 + 65 * Math.sin(2 * Math.PI * (x * f / 720 + p / 10 + roll));
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = glow; ctx.stroke(); ctx.restore();
      ctx.setLineDash([]);
    };
    // Both traces converge as the tube warms, then the received signal settles to a steady line.
    const caught = on >= POWER.carrier;
    let interference = locked() ? 0 : witness.interference();
    if (on >= 0 && !still) interference = 3.4 * smoothstep(0, .22, on) * (1 - smoothstep(.28, POWER.carrier, on));
    // The first time, the target is shown on the glass: the dotted trace breathes under a halo until the traces are one.
    if (options.explain && on < 0 && !locked()) {
      const breath = still ? .5 : .5 + .5 * Math.sin(elapsed * 3.2);
      trace(dials.frequency, dials.phase, `rgba(170,230,210,${.16 + .26 * breath})`, [], 0, 13, 22);
    }
    const afterglow = caught && !still ? 1 - smoothstep(POWER.carrier, POWER.settled, on) : 0;
    trace(dials.frequency, dials.phase, caught ? '#9cf0b4' : '#9ad4c2', caught ? [] : [6, 6], 0, 3, caught ? 7 + 7 * afterglow : 6);
    if (!caught) {
      const opacity = still ? 1 : 1 - smoothstep(.72, POWER.carrier, on);
      trace(+freq.input.value, +shift.input.value, `rgba(230,170,97,${opacity})`, [], interference);
    }
  };
  const tags = el('div', { class: 'last-watch-legend' }, [
    el('span', { text: fr ? 'La ferme du haut' : 'The hill farm' }), el('span', { text: fr ? 'Ton poste' : 'Your set' }),
  ]);
  const meter = el('i', { class: 'relay-carrier-meter' });
  meter.setAttribute('aria-hidden', 'true');
  const screen = el('div', { class: 'last-watch-screen' }, [scope, tags, status]);
  scope.className = 'relay-trace';
  const receiver = el('div', { class: 'last-watch-scope relay-rack' }, [screen, freq.root, shift.root, meter, toggle.root]);
  receiver.dataset.explain = String(options.explain);
  field.append(receiver);
  const witness = relayWitness(screen, caption, options.neighbour, options.child, dials, (which, by) => {
    (which === 'frequency' ? freq : shift).note();
    options.observe(by === 'lamp' ? 'flashes' : by === 'child' ? 'cry' : 'cough');
  });
  function redraw(retry = false) { updateStatus(retry); paint(); }
  redraw();
  const focusDial = () => (+freq.input.value === dials.frequency ? shift.input : freq.input).focus();
  focusDial();
  // What the instrument is and why tonight; the first time, what to do with it, unless the hand has already found the crests.
  if (options.explain) {
    lines.then('vo_relay_open');
    lines.then(() => (['far', 'closer'].includes(relayStage(setting(), dials)) ? 'vo_relay_how' : null), .35);
  } else lines.then('relayAgain');

  function thrown() {
    if (on >= 0) return;
    if (!locked()) {
      toggle.spring();
      audio.play('relay_spring', .8);
      lines.cue('relayEarly', () => on < 0 && !locked(), true);
      redraw(true);
      focusDial();
      return;
    }
    on = 0;
    toggle.hold();
    audio.play('relay_switch', .9);
    audio.play('relay_power', .7);
    freq.input.disabled = shift.input.disabled = true;
    receiver.dataset.want = 'none';
    receiver.dataset.carrier = 'false';
    connected = options.engage();
    status.textContent = fr ? 'Accrochage de la porteuse…' : 'Acquiring carrier…';
    void audio.prepareSample('relay_hum');
    // Hugo keys the microphone once the carrier is caught; then whoever answers, one after the other; alone, a silence first.
    lines.drop();
    lines.then(() => { audio.play('radio_ptt', .65); return 'relayCall'; }, .3);
    // The desk can be taken back as soon as someone (or the silence) has answered; what follows is said over it.
    options.answers.forEach((answer, i) => lines.then(
      answer === 'neighbour' ? 'vo_epic_neighbor_relay' : answer === 'family' ? 'relayFamily' : 'relayNobody',
      answer === 'nobody' ? POWER.silence : POWER.answerGap,
      i === 0 ? options.answered : undefined,
    ));
  }

  let duck = 1;
  return {
    statusId: status.id,
    switch: toggle.root,
    /** Everything that can still sound when the panel closes: steps, the mower, and the hum, faded. */
    hush() {
      witness.hush();
      audio.hum('relay_hum', 0);
    },
    tick(dt: number) {
      elapsed += dt;
      const guide = still ? 1 : .5 - .5 * Math.cos(elapsed * 2 * Math.PI / 1.3);
      toggle.tick(dt, guide);
      let dirty = witness.tick(dt);
      if (on >= 0) {
        // The call waits for the set to be on: the queue is only let through once the carrier is caught.
        const before = on;
        on += dt;
        if (before < POWER.carrier && on >= POWER.carrier) {
          audio.play('relay_carrier', .75);
          meter.dataset.caught = 'true';
          receiver.dataset.carrier = 'true';
          meter.style.setProperty('--strength', '1');
          status.textContent = connected;
          dirty = true;
        } else if (!still && on < POWER.carrier) {
          const power = smoothstep(.22, POWER.carrier, on);
          meter.style.setProperty('--strength', String(TUNED_METER + (1 - TUNED_METER) * power));
        }
        duck += ((audio.speaking ? HUM_UNDER_VOICE : 1) - duck) * Math.min(1, dt / .35);
        audio.hum('relay_hum', smoothstep(POWER.humFrom, POWER.humFull, on) * duck);
        dirty = dirty || (!still && before < POWER.settled);
        if (on >= POWER.call) lines.tick();
      } else {
        lines.tick();
        if (!still) {
          receiver.style.setProperty('--relay-guide', String(guide));
          if (options.explain && !locked()) dirty = true;
        }
      }
      if (dirty) paint();
    },
  };
}
