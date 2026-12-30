import { villageBulletin } from './week';
import rock from '../assets/band-solo.mp3';
import duo from '../assets/band-duo.mp3';
import { drummerHome } from '../core/band';
import dance from '../assets/road-musette.mp3';
import hum from '../assets/road-hum.mp3';
import whim from '../assets/road-whim.mp3';
import { FINALE } from '../core/finale';
import { leavingValley, STATIONS, tuned, type Journey, type Station } from '../core/journey';
import type { GameState } from '../core/types';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { line as L, S } from '../engine/i18n';
import { hush, subtitleActive, type VoiceId } from '../engine/voice';
import { bulletin, dialName, frequency, missingRound, relay, thoughts } from './road-lines';

const CHANNEL = 'break';
const DRIVER = 'break-driver';
/** The last moment of the drive, over which the set and its words fade (seconds). */
const SET_LEAVES = 0.35;
/** As long as the captions' own transition (road-drive.css). */
const WORDS_FADE = 0.25;
const label = (button: HTMLButtonElement, name: string, shortcut: string) => {
  const key = shortcut === 'ArrowLeft' ? '←' : shortcut === 'ArrowRight' ? '→' : shortcut;
  button.title = `${name} (${key})`;
  button.setAttribute('aria-label', name);
  button.setAttribute('aria-keyshortcuts', shortcut);
};

export class RoadRadio {
  private station: Station;
  private song: ReturnType<typeof audio.carSong>;
  private voice: VoiceId | undefined;
  private signal = 0;
  private time = 0;
  private age = 0;
  private started = false;
  private retuned = false;
  private holding = false;
  private stopped = false;
  private alert = false;
  private driver: VoiceId | undefined;
  private previousBeat = -1;
  private lastText = '';
  private wordsGoneAt = 0;
  private readonly changes: Record<string, number> = {};
  private readonly display = el('span', { class: 'fm-display' });
  private readonly power = el('button', { class: 'fm-power', onClick: () => this.powerToggle() }, [this.display]);
  private readonly listen = el('button', { class: 'fm-listen', onClick: () => this.toggleListen() });
  private readonly caption = el('div', { class: 'fm-caption' });
  private readonly deck = el('div', { class: 'fm-deck' });
  private previous: Station;
  private readonly day: number;
  private readonly powerKey: string;
  private readonly listenKey: string;

  constructor(
    private readonly state: GameState,
    private readonly plan: Journey,
    host: HTMLElement,
    bootKey?: string,
  ) {
    // Only the drive home has a boot report. If its binding takes a
    // radio key, give that control the now-free C for this leg.
    this.powerKey = bootKey === 'R' ? 'C' : 'R';
    this.listenKey = bootKey === 'L' ? 'C' : 'L';
    this.day = state.day;
    this.station = plan.station;
    this.previous = this.station === 'off' ? tuned(state) : this.station;
    if (this.previous === 'off') this.previous = STATIONS[state.flags['fm:last'] ?? 0] ?? 'rock';
    const lines = plan.thought ? thoughts[plan.thought] : [];
    for (const id of lines) if (id) void audio.prepareSample(id);
    const key = (step: number, title: string) => {
      const button = el('button', { class: 'fm-key', text: step < 0 ? '◀' : '▶', onClick: () => this.turn(step) });
      label(button, title, step < 0 ? 'ArrowLeft' : 'ArrowRight');
      return button;
    };
    this.display.setAttribute('aria-live', 'polite');
    this.caption.setAttribute('aria-live', 'polite');
    this.deck.append(
      key(-1, L('Fréquence précédente', 'Previous station')),
      this.power,
      key(1, L('Fréquence suivante', 'Next station')),
      this.listen,
    );
    host.append(this.caption, this.deck);
    this.refresh();
    for (const id of [
      'vo_cb_news_1',
      'radio_static',
      'radio_knob',
      'vo_fm_rock',
      'vo_fm_signal',
      'vo_fm_field',
      'vo_fm_dead',
      'vo_fm_musette',
      ...STATIONS.map((s) => relay(s, this.state)),
    ])
      if (id) void audio.prepareSample(id);
  }

  private flag(key: string) {
    return this.changes[key] ?? this.state.flags[key] ?? 0;
  }

  private refresh() {
    const off = this.station === 'off';
    this.deck.classList.toggle('fm-off', off);
    this.display.replaceChildren(
      el('b', { text: dialName(this.station) }),
      el('small', { text: off ? L('Allumer', 'Power on') : 'FM ' + frequency[this.station] }),
    );
    label(this.power, off ? L('Allumer la radio', 'Turn radio on') : L('Éteindre la radio', 'Turn radio off'), this.powerKey);
    this.listen.textContent = this.holding
      ? L('Reprendre le trajet', 'Continue trip')
      : L('Écouter la suite', 'Keep listening');
    label(this.listen, this.listen.textContent, this.listenKey);
    this.listen.setAttribute('aria-pressed', String(this.holding));
    this.listen.hidden = !this.song || off || this.song.done;
  }

  private toggleListen() {
    if (this.listen.hidden || this.stopped) return;
    this.holding = !this.holding;
    this.refresh();
  }

  private powerToggle() {
    this.tune(this.station === 'off' ? this.previous : 'off');
  }
  private turn(step: number) {
    this.tune(STATIONS[(STATIONS.indexOf(this.station) + step + STATIONS.length) % STATIONS.length]!);
  }
  key(key: string) {
    if (this.stopped) return;
    if (key === 'ArrowLeft') this.turn(-1);
    if (key === 'ArrowRight') this.turn(1);
    if (key === this.powerKey) this.powerToggle();
    if (key === this.listenKey) this.toggleListen();
  }

  private speak(id: VoiceId) {
    this.voice = id;
    this.signal = this.age + (audio.sayOn(CHANNEL, id, 0.82) || 4) + 0.25;
  }

  // A line has its own channel so a station change or skip can cut it cleanly
  // without interrupting the next scene. Never replay a short take each frame.
  private hugo(id: VoiceId) {
    if (this.driver !== id) {
      this.driver = id;
      audio.sayOn(DRIVER, id, 1);
    }
    return S().voice[id];
  }

  private silence() {
    this.driver = undefined;
    audio.hushOn(DRIVER, 0.08);
    audio.hushOn(CHANNEL, 0.08);
    audio.hum('radio_static', 0);
    this.song?.stop();
    this.song = undefined;
    this.voice = undefined;
    this.holding = false;
  }

  private tune(station: Station, manual = true) {
    if (this.stopped) return;
    this.silence();
    this.station = station;
    this.age = 0;
    this.alert = false;
    this.previousBeat = -1;
    if (manual) {
      // The driver can tune in before the boarding line has finished.
      if (subtitleActive()) hush();
      this.started = true;
      this.retuned = true;
      this.changes['fm:preset'] = STATIONS.indexOf(station);
      if (station === 'off') this.changes['fm:last'] = STATIONS.indexOf(this.previous);
      audio.play(station === 'off' ? 'radio_off' : 'radio_knob', 0.65);
    }
    if (station !== 'off') this.previous = station;
    if (station === 'dance') {
      this.song = audio.carSong(dance);
      this.changes['fm:dance'] = this.flag('fm:dance') + 1;
      if (!this.flag('fm:firstDance')) this.changes['fm:firstDance'] = this.day;
    } else if (station === 'rock') {
      if (leavingValley(this.state)) this.song = audio.carSong(drummerHome(this.state) ? duo : rock);
      else if (this.day < 5) this.song = audio.carSong(rock);
      else audio.play('radio_squelch', 0.22);
    } else if (station === 'off' && !manual && (this.plan.chapter === 'hum' || this.plan.thought === 'dance')) {
      this.song = audio.carSong(this.plan.thought ? whim : hum, true);
    } else {
      const id = relay(station, this.state);
      if (id && station !== 'town') this.speak(id);
      if (station === 'town') audio.play('village_bell', 0.36);
    }
    this.refresh();
  }

  private text(approaching: boolean) {
    const { chapter, thought } = this.plan;
    if (this.voice && this.age < this.signal) return L(`« ${S().voice[this.voice]} »`, `“${S().voice[this.voice]}”`);
    if (this.station === 'town' && this.age < 4.1) return bulletin(this.day);
    if (this.station === 'town' && this.age < 8.5)
      return villageBulletin(this.state) || (this.voice ? '' : missingRound(this.state.shed));
    if (
      this.station === 'dance' &&
      this.age >= 0.45 &&
      this.age < 3.55 &&
      (!this.flag('fm:complaint') || this.driver === 'vo_fm_musette')
    ) {
      this.changes['fm:complaint'] = 1;
      return this.hugo('vo_fm_musette');
    }
    if (this.retuned || this.time < 0.8) return '';
    if (this.station === 'rock' && leavingValley(this.state))
      return L('♪ Répétition · Salle des fêtes', '♪ Rehearsal · Village hall');
    if (thought) {
      this.changes['fm:thought:' + thought] = 1;
      const [first, second] = thoughts[thought];
      if (this.time < 3.95) return first ? this.hugo(first) : L('♪ Mm… mmm, ta-da-da…', '♪ Mm… mmm, da-da-da…');
      return second && this.time >= 4.1 ? this.hugo(second) : '';
    }
    if (chapter === 'hum' && this.time < 5.7) return '♪ ' + S().voice.vo_fm_hum;
    if (chapter === 'fading' && this.time > 4.7) return this.hugo('vo_fm_field');
    if (approaching) return '';
    if (this.station !== 'rock') return '';
    switch (chapter) {
      case 'discover':
        return this.time < 3.85 ? this.hugo('vo_fm_rock') : '';
      case 'beat':
        return this.time < 3 ? '♪ ' + dialName('rock') + '  ·  96.7' : '';
      case 'fading':
        return this.time < 3.7 ? this.hugo('vo_fm_signal') : '';
      case 'dead':
        return this.time < 4 ? this.hugo('vo_fm_dead') : '';
      default:
        return '';
    }
  }

  get extended() {
    return this.holding;
  }
  get memory() {
    return this.changes;
  }

  update(dt: number, left: number) {
    if (!this.started) {
      // Even with sound off, let the line about the driveway finish before
      // the radio answers. Driving and braking stay on the journey clock.
      if (subtitleActive()) return;
      this.started = true;
      this.tune(this.station, false);
    }
    this.time += dt;
    this.age += dt;
    if (this.plan.chapter && this.time >= 0.8) this.changes['fm:day'] = this.day;
    const approaching = !!this.plan.approach && left <= 2.8;
    const volume = Math.min(1, left / (approaching ? 2.8 : 0.55));
    const rockFM = this.station === 'rock';
    const weak =
      rockFM && this.day === 3 && ((this.age > 1.6 && this.age < 2.42) || (this.age > 3.45 && this.age < 4.5));
    const dead = rockFM && this.day >= 5 && !leavingValley(this.state);
    if (rockFM && this.day === 4 && !this.alert && this.age > 2.55 && !approaching) {
      this.alert = true;
      this.silence();
      audio.play('radio_squelch', 0.27);
      this.speak('vo_cb_news_1');
      this.refresh();
    }
    if (!this.voice && this.station === 'town' && this.age >= 4.1) {
      const clip = relay('town', this.state);
      if (clip) this.speak(clip);
    }
    audio.hum('radio_static', volume * (weak ? 0.35 : dead ? 0.14 : this.voice ? 0.032 : 0));
    if (this.voice) audio.levelOn(CHANNEL, volume * 0.82);
    const caption = this.text(approaching);
    const song = this.song;
    if (song) {
      if (song.done || this.age > 85 || (!song.time && this.age > 4) || !audio.enabled || !audio.musicEnabled) {
        song.stop();
        this.song = undefined;
        this.holding = false;
        this.refresh();
      } else {
        const gain = rockFM ? (this.age < 1.45 ? 0.39 : 0.76) : this.station === 'dance' ? 0.48 : 0.45;
        song.level(volume * (weak ? 0.04 : gain) * (audio.speakingOn(DRIVER) ? 0.36 : 1));
        if (rockFM && song.time > 1.6) this.changes['fm:riff'] = 1;
      }
    }
    this.listen.hidden =
      !this.song || this.station === 'off' || (!!this.plan.approach && left <= 3.9) || (this.day === 4 && rockFM);
    if (caption !== this.lastText) {
      this.lastText = caption;
      // The last words stay written while they fade.
      if (caption) this.caption.textContent = caption;
      else this.wordsGoneAt = this.time + WORDS_FADE;
      this.caption.classList.toggle('fm-quiet', !caption);
    } else if (!caption && this.time >= this.wordsGoneAt && this.caption.textContent) this.caption.textContent = '';
    // The set leaves the picture along with its sound, rather than on the frame the wagon stops.
    if (left < SET_LEAVES) {
      const kept = String(Math.max(0, left / SET_LEAVES));
      for (const node of [this.deck, this.caption]) node.style.setProperty('--kept', kept);
    }
    // Hugo drums in time with the actual audio, including after a slow stream start.
    if (rockFM && this.day === 2 && !approaching) {
      const clock = this.song?.time ?? this.age;
      const beat = ((clock - FINALE.offset) * FINALE.bpm) / 60;
      if (beat >= 0 && Math.floor(beat) > this.previousBeat) {
        this.previousBeat = Math.floor(beat);
        if (audio.musicEnabled) audio.play('hand', 0.12, 0.74);
      }
      return beat < 0 ? 0 : Math.max(0, 1 - (beat % 1) * 3);
    }
    return 0;
  }

  /** Silent from here on. The set leaves the page too, unless it `stays` in the picture until that is gone. */
  stop(stays = false) {
    if (this.stopped) return;
    this.stopped = true;
    this.silence();
    if (stays) return;
    this.deck.remove();
    this.caption.remove();
  }
}
