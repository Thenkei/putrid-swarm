// Audio: recorded effects, beds, music and voice lines from public/assets/audio, with the original
// WebAudio synthesis kept underneath as a fallback — a missing or still-loading file degrades to a
// synthesised sound (or to silence for music and voices), never to an error.
// Sound is a reinforcement only: every state it signals also has a visible equivalent.

import { Decks } from './deck';
import { Track } from './track';

export type Sfx =
  | 'epic_flare' | 'moped_door' | 'moped_blade_contact' | 'epic_mob' | 'epic_mob_blast' | 'epic_tape' | 'epic_pack'
  | 'cub_whine' | 'wolf_lunge' | 'wolf_howl'
  | 'window_knock' | 'bolt_slide' | 'bolt_seat' | 'photo_dip' | 'photo_lift' | 'vhs_play' | 'vhs_eject' | 'vhs_knock'
  | 'click'
  | 'deny'
  | 'build'
  | 'rummage'
  | 'loot'
  | 'spikes'
  | 'log'
  | 'net'
  | 'barrier'
  | 'horn'
  | 'floodlight'
  | 'ready'
  | 'tracker_ping'
  | 'siren_test'
  | 'hit'
  | 'kill'
  | 'door'
  | 'breach'
  | 'house_shotgun' | 'tape_shot'
  /** The trigger on an empty chamber, as someone gets in with no shell left. */
  | 'shotgun_dry'
  | 'inside'
  | 'alert'
  | 'boss'
  | 'mower'
  | 'whistle'
  | 'chief_watch'
  | 'chief_dawn_whistle'
  | 'chief_pocket'
  | 'megaphone'
  | 'ram'
  | 'interrupt'
  | 'camera'
  /** The one hand going from the trap row to the camera keys, or back. */
  | 'hand'
  | 'engine'
  | 'engine_depart'
  | 'wagon_gravel'
  | 'rail_creak' | 'wagon_spring' | 'effort_breath'
  | 'news'
  | 'exhale' | 'relief_breath'
  | 'marcel_cough' | 'wiper'
  | 'stick_tap'
  | 'dawn'
  | 'lost'
  | 'broken'
  | 'car_door'
  | 'car_latch'
  | 'boot_open'
  | 'board_falls' | 'chairs_fall' | 'cow_bolt' | 'fuse_pop'
  | 'fuel_stroke' | 'fuel_valve' | 'fuel_prime'
  | 'river_ramp' | 'river_splash'
  | 'groan' | 'owl_call' | 'hedge_leaves' | 'hedge_twig' | 'moth_tick'
  | 'engine_stop'
  | 'loot_wood'
  | 'loot_scrap'
  | 'loot_springs'
  | 'loot_wire'
  | 'loot_battery'
  | 'crt_off'
  | 'crt_on'
  | 'knob'
  | 'sip'
  | 'bulb'
  | 'washer'
  | 'tin'
  | 'spring_snap'
  | 'hedge_chimes'
  | 'scuffle'
  | 'crate'
  /** Testing a container in a rummage puzzle, by the spot's verb (see `ProbeSound`). */
  | 'probe_shake'
  | 'probe_weigh'
  | 'probe_feel'
  | 'signal_lost'
  | 'step_grass'
  | 'step_gravel'
  | 'yard_cat'
  | 'cat_bonnet'
  | 'village_bell' | 'alarm_clock' | 'shop_keys' | 'well_plop' | 'dawn_swallows'
  | 'chew'
  | 'clap'
  | 'rabbit_bolt'
  | 'rabbit_sting'
  | 'rabbit_screech'
  | 'bite'
  | 'scream'
  | 'pain'
  | 'yank'
  | 'fling'
  | 'rope_take'
  | 'tie'
  | 'saw_take'
  | 'saw'
  | 'heartbeat'
  | 'splice'
  | 'body_fall'
  | 'step_shed'
  | 'chain'
  | 'snarl'
  | 'chain_snap'
  | 'zap'
  | 'cry'
  | 'pour'
  | 'gulp'
  | 'flour'
  | 'knead'
  | 'baker_bowl_slide'
  | 'camper_zip'
  | 'mechanic_chain'
  | 'camper_breath'
  | 'camper_inside_knock'
  | 'letter_fold'
  | 'clamp'
  | 'unlock'
  | 'stamp'
  | 'thud'
  | 'devour'
  | 'shed_door'
  | 'shed_latch'
  | 'amp_on'
  | 'mower_start'
  | 'chord'
  | 'chug'
  | 'scratch'
  | 'blast'
  | 'horde'
  | 'amp_die'
  /** The CB at the desk: static between stations (also held as a bed, see `hum`), the dial, the microphone, the squelch, the switch. */
  | 'radio_static'
  | 'radio_knob'
  | 'radio_ptt'
  | 'radio_squelch'
  | 'radio_off'
  /** The crossbow: its shot, a bolt going into someone, cocking it, a window shutter pulled open and nailed back, a seal on the police rack. */
  | 'crossbow_shot' | 'bolt_hit' | 'crossbow_cock' | 'crossbow_cock_one_arm' | 'shutter_open' | 'shutter_close' | 'seal_break' | 'crossbow_lift'
  /** The relay of the last night: its switch seated on OK, the switch springing back, the valves warming, the carrier caught. */
  | 'relay_switch' | 'relay_spring' | 'relay_power' | 'relay_carrier';

export type Ambience = 'none' | 'room' | 'day' | 'night' | 'car';
export type Music = 'none' | 'title' | 'day' | 'night' | 'boss' | 'morning' | 'won' | 'orchard' | 'shed' | 'panic' | 'finale' | 'credits';

const STORAGE_KEY = 'putrid-swarm.sound';
const MUSIC_KEY = 'putrid-swarm.music';
const VOLUME_KEY = 'putrid-swarm.volume';
const BASE = `${import.meta.env.BASE_URL}assets/audio/`;
const MASTER_GAIN = 0.7;
const AUDIO_LOAD_LIMIT = 6;
const OPENING_SAMPLES = new Set(['amb_room', 'news', 'vo_broadcast', 'vo_later', 'crt_on', 'crt_off', 'knob', 'exhale', 'radio_static']);

interface SampleEntry {
  readonly file: string;
  readonly kind: 'sfx' | 'loop' | 'music' | 'voice';
  readonly seconds: number;
  readonly gain: number;
}

interface Sample {
  readonly entry: SampleEntry;
  /** Encoded bytes, kept until an AudioContext exists to decode them. */
  data: ArrayBuffer | null;
  buffer: AudioBuffer | null;
  download: Promise<void> | null;
  decoding: Promise<void> | null;
}

/** Effects keep a little signal in both ears. A microphone behind the house
 * also loses the sharp edge of a sound before it reaches the main feed. */
export interface SoundField {
  readonly pan: number;
  readonly lowpass?: number;
}

interface Playing<T extends AudioScheduledSourceNode = AudioBufferSourceNode> {
  readonly source: T;
  readonly amp: GainNode;
}

const numbered = (stem: string, count: number, firstIsBare = true): readonly string[] =>
  Array.from({ length: count }, (_, i) => (i === 0 && firstIsBare ? stem : `${stem}_${i + 1}`));

/** Effects that have several recordings. They are dealt like a shuffled deck, so none comes twice in a row. */
export const VARIANTS: Partial<Record<Sfx, readonly string[]>> = {
  groan: numbered('groan', 5, false),
  hit: numbered('hit', 3),
  kill: numbered('kill', 3),
  door: numbered('door', 3),
  vhs_knock: ['door'],
  build: numbered('build', 3),
  rummage: numbered('rummage', 4),
  loot: numbered('loot', 3),
  loot_wood: numbered('loot_wood', 2, false),
  loot_scrap: numbered('loot_scrap', 2, false),
  loot_springs: numbered('loot_springs', 2, false),
  loot_wire: numbered('loot_wire', 2, false),
  loot_battery: numbered('loot_battery', 2, false),
  shotgun_dry: numbered('shotgun_dry', 3, false),
  engine: numbered('engine', 5),
  engine_depart: ['engine_2'],
  engine_stop: numbered('engine_stop', 3, false),
  car_door: numbered('car_door', 3),
  car_latch: ['car_door'],
  washer: numbered('washer', 3, false),
  tin: numbered('tin', 3, false),
  scuffle: numbered('scuffle', 3, false),
  crate: numbered('crate', 2, false),
  probe_shake: numbered('probe_shake', 4, false),
  probe_weigh: numbered('probe_weigh', 4, false),
  probe_feel: numbered('probe_feel', 4, false),
  step_grass: numbered('step_grass', 4, false),
  chew: numbered('chew', 3, false),
  scream: numbered('scream', 2, false),
  pain: numbered('pain', 4, false),
  yank: numbered('yank', 3, false),
  saw: numbered('saw', 4, false),
  heartbeat: numbered('heartbeat', 2, false),
  hand: numbered('hand', 3, false),
  step_shed: numbered('step_shed', 4, false),
  chain: numbered('chain', 3, false),
  snarl: numbered('snarl', 3, false),
  cub_whine: numbered('cub_whine', 2, false),
  zap: numbered('zap', 2, false),
  cry: numbered('cry', 2, false),
  gulp: numbered('gulp', 2, false),
  radio_knob: numbered('radio_knob', 3, false),
  radio_ptt: numbered('radio_ptt', 3, false),
  radio_squelch: numbered('radio_squelch', 3, false),
  // Three bolts a week: one take of the shot and of the impact for each, none heard twice.
  crossbow_shot: numbered('crossbow_shot', 3, false),
  bolt_hit: numbered('bolt_hit', 3, false),
  crossbow_cock: numbered('crossbow_cock', 2, false),
  shutter_open: numbered('shutter_open', 2, false),
  shutter_close: numbered('shutter_close', 2, false),
  seal_break: numbered('seal_break', 2, false),
  relay_spring: numbered('relay_spring', 3, false),
  wagon_gravel: numbered('wagon_gravel', 3),
  rail_creak: numbered('rail_creak', 3),
  wagon_spring: numbered('wagon_spring', 2),
  effort_breath: numbered('effort_breath', 3),
  relief_breath: numbered('relief_breath', 2),
  boot_open: numbered('boot_open', 2),
  board_falls: numbered('board_falls', 2),
  chairs_fall: numbered('chairs_fall', 2),
  cow_bolt: numbered('cow_bolt', 2),
  fuse_pop: numbered('fuse_pop', 2),
  stick_tap: numbered('stick_tap', 3),
  wiper: numbered('wiper', 3),
  river_ramp: numbered('river_ramp', 2),
  river_splash: numbered('river_splash', 2),
  spring_snap: numbered('spring_snap', 2),
  hedge_chimes: numbered('hedge_chimes', 2),
  stamp: numbered('stamp', 2),
};
/** Effects heard many times in a row: a little pitch drift keeps them from sounding stamped. */
const PITCH_DRIFT: Partial<Record<Sfx, number>> = { hit: 0.1, kill: 0.08, door: 0.06, spikes: 0.05, groan: 0.1, build: 0.05, rummage: 0.05, loot: 0.06, car_door: 0.04, engine: 0.03, washer: 0.08, tin: 0.06, scuffle: 0.05, probe_shake: 0.07, probe_weigh: 0.05, probe_feel: 0.07, step_grass: 0.08, chew: 0.06, pain: 0.05, yank: 0.06, saw: 0.06, heartbeat: 0.03, hand: 0.06, step_shed: 0.08, chain: 0.06, snarl: 0.06, cry: 0.04, gulp: 0.05, radio_knob: 0.08, radio_ptt: 0.04, radio_squelch: 0.06, crossbow_shot: 0.03, bolt_hit: 0.05, shutter_close: 0.03, cub_whine: 0.06, wolf_howl: 0.03, wagon_gravel: 0.05, rail_creak: 0.06, wagon_spring: 0.05, effort_breath: 0.04, spring_snap: 0.04, hedge_chimes: 0.03, stamp: 0.04 };
/** Minimum seconds between two plays of the same effect. */
const MIN_GAP: Partial<Record<Sfx, number>> = { hit: 0.09, kill: 0.14, door: 0.35, spikes: 0.08, groan: 1.5 };
const CUE_SECONDS: Partial<Record<Sfx, number>> = {
  mechanic_chain: .72, chief_watch: .22, chief_dawn_whistle: 1.04, wagon_gravel: .46,
  rail_creak: .28, wagon_spring: .32, effort_breath: .47,
};
const LOOPING_MUSIC: ReadonlySet<Music> = new Set<Music>(['title', 'day', 'night', 'boss', 'orchard', 'shed', 'panic']);
const LOOP_CROSSFADE = 1.4;
const DUCK = 0.4;
/** Nothing stops dead: beds, voices and music are always faded out over these durations (seconds). */
const BED_FADE_IN = 0.6;
const BED_FADE_OUT = 1.1;
const VOICE_FADE_OUT = 0.14;
/** Music volume step per 50 ms tick: about 1.4 s up, 2.5 s down. */
const MUSIC_TICK_MS = 50;
const MUSIC_RISE = 0.035;
const MUSIC_FALL = 0.02;
/** A looping track starts again this long before its end, under its own tail. */
const MUSIC_LOOP_OVERLAP = 3;

interface Bed {
  readonly group: GainNode;
  readonly nodes: AudioNode[];
}

/** Something that sounds for as long as it is held, at a level set every frame: static under a radio. */
interface Hum {
  readonly source: AudioScheduledSourceNode;
  readonly amp: GainNode;
  readonly base: number;
  readonly pitch: AudioParam | null;
}

/** Sounds held at a level: the recording of the same name, or a synthesised stand-in. */
export type HumId = 'radio_static' | 'radio_whistle' | 'relay_hum' | 'pa_howl';
/** Seconds a held recording loops over, when its file is longer than its loop (tools/audio-manifest.mjs). */
const HUM_LOOP_END: Partial<Record<HumId, number>> = { relay_hum: 5.7 };

/** A voice heard through something, at a level that follows it: a radio, tuned or not. */
interface Channel {
  readonly playing: Playing;
  readonly gain: number;
  readonly endsAt: number;
}

interface FadingTrack {
  readonly track: Track;
  readonly base: number;
  level: number;
}

const contextClass = (): typeof AudioContext | undefined =>
  window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

class AudioEngine {
  private ctx: AudioContext | null = null;
  /** Opened behind the loading screen, silent until the first gesture makes it `ctx`. */
  private opened: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly fallbackCues = new Map<Sfx, AudioBuffer>();
  private bed: Bed | null = null;
  private ambienceKind: Ambience = 'none';
  private birdTimer: number | null = null;
  private lastPlayed = new Map<Sfx, number>();
  private readonly samples = new Map<string, Sample>();
  private manifestReady: Promise<string[]> | null = null;
  private sfxBus: GainNode | null = null;
  private bedBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private loopToken = 0;
  private voice: Playing | null = null;
  private readonly sounding = new Map<Sfx, Set<Playing<AudioScheduledSourceNode>>>();
  private synthMix: { readonly name: Sfx; readonly volume: number; readonly field: SoundField | undefined } | null = null;
  private readonly decks = new Decks<string>();
  private voiceEndsAt = 0;
  private voiceBeganAt = 0;
  private voiceId = '';
  private musicKind: Music = 'none';
  private musicTake: string | undefined;
  private musicPaused = false;
  private music: Track | null = null;
  /** Decoded ahead of the scene that will ask for it (prepareMusic). */
  private preparedMusic: Track | null = null;
  private musicLevel = 0;
  private musicBase = 0;
  private musicTimer: number | null = null;
  private dying: FadingTrack[] = [];
  private readonly hums = new Map<HumId, Hum>();
  private readonly channels = new Map<string, Channel>();
  enabled = true;
  musicEnabled = true;
  /** Overall level, 0..1, on top of the on/off switch. */
  volume = 1;

  constructor() {
    try {
      this.enabled = localStorage.getItem(STORAGE_KEY) !== 'off';
      this.musicEnabled = localStorage.getItem(MUSIC_KEY) !== 'off';
      const stored = Number(localStorage.getItem(VOLUME_KEY) ?? '1');
      if (Number.isFinite(stored)) this.volume = Math.min(1, Math.max(0, stored));
    } catch {
      this.enabled = true;
    }
  }

  private get masterLevel(): number {
    return this.enabled ? MASTER_GAIN * this.volume : 0;
  }

  /**
   * Fetches the recorded sounds. Safe to call before any user gesture: bytes are only decoded once
   * an AudioContext exists. Music is fetched when it is asked for (engine/track.ts), and not here.
   */
  async preload(): Promise<void> {
    const queue = await (this.manifestReady ??= this.readManifest());
    let next = 0;
    async function worker(engine: AudioEngine): Promise<void> {
      for (let id = queue[next++]; id !== undefined; id = queue[next++]) {
        await engine.loadSample(id);
      }
    }
    await Promise.all(Array.from({ length: AUDIO_LOAD_LIMIT }, () => worker(this)));
  }

  private async readManifest(): Promise<string[]> {
    let manifest: Record<string, SampleEntry>;
    try {
      const response = await fetch(`${BASE}manifest.json`);
      if (!response.ok) {
        console.warn(`[audio] manifest.json returned ${response.status}; using synthesised sound only`);
        return [];
      }
      manifest = (await response.json()) as Record<string, SampleEntry>;
    } catch (error) {
      console.warn('[audio] manifest.json unavailable; using synthesised sound only', error);
      return [];
    }
    const opening: string[] = [];
    const later: string[] = [];
    for (const [id, entry] of Object.entries(manifest)) {
      this.samples.set(id, { entry, data: null, buffer: null, download: null, decoding: null });
      if (entry.kind !== 'music') (OPENING_SAMPLES.has(id) ? opening : later).push(id);
    }
    // The title may already be visible. Start whichever track the current scene asked for.
    this.startRequestedMusic();
    return [...opening, ...later];
  }

  private async loadSample(id: string, priority: 'high' | 'low' = OPENING_SAMPLES.has(id) ? 'high' : 'low'): Promise<void> {
    const sample = this.samples.get(id);
    if (!sample) return;
    await (sample.download ??= this.downloadSample(id, sample, priority));
    await this.decode(id, sample);
  }

  private async downloadSample(id: string, sample: Sample, priority: 'high' | 'low'): Promise<void> {
    try {
      const response = await fetch(BASE + sample.entry.file, { priority });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      sample.data = await response.arrayBuffer();
    } catch (error) {
      console.warn(`[audio] ${id} unavailable`, error);
    }
  }

  private decode(id: string, sample: Sample): Promise<void> | undefined {
    if (sample.decoding) return sample.decoding;
    const ctx = this.ctx;
    if (!ctx || !sample.data || sample.buffer) return;
    const data = sample.data;
    sample.data = null;
    sample.decoding = Promise.resolve()
      .then(() => ctx.decodeAudioData(data))
      .then((buffer) => {
        sample.buffer = buffer;
        // A bed requested before its recording was ready takes over from the synthesised one.
        if (id === `amb_${this.ambienceKind}`) {
          const kind = this.ambienceKind;
          this.ambienceKind = 'none';
          this.setAmbience(kind);
        }
      })
      .catch((error) => console.warn(`[audio] could not decode ${id}`, error))
      .finally(() => { sample.decoding = null; });
    return sample.decoding;
  }

  /**
   * Asks the system for its sound output, which holds the page up for a fifth of a second the first time. Called
   * while the loading screen is up, so that the first click does not pay for it; `unlock` does without it.
   */
  open(): void {
    if (this.ctx || this.opened) return;
    try {
      const Ctor = contextClass();
      if (Ctor) this.opened = new Ctor();
    } catch (error) {
      console.warn('[audio] output not opened ahead', error);
    }
  }

  /** Browsers only allow audio after a user gesture; call this from the first click or key press. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.resumeMusic();
      return;
    }
    try {
      const Ctor = contextClass();
      if (!Ctor) return;
      this.ctx = this.opened ?? new Ctor();
      this.opened = null;
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.masterLevel;
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.bedBus = this.ctx.createGain();
      this.voiceBus = this.ctx.createGain();
      for (const bus of [this.sfxBus, this.bedBus, this.voiceBus]) bus.connect(this.master);
      for (const [id, sample] of this.samples) void this.decode(id, sample);
      const length = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      const pending = this.ambienceKind;
      this.ambienceKind = 'none';
      this.setAmbience(pending);
      this.resumeMusic();
    } catch (error) {
      console.warn('[audio] unavailable', error);
      this.ctx = null;
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
      // Non-fatal.
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.masterLevel, this.ctx.currentTime, 0.05);
    this.applyMusicVolume();
    if (enabled) this.resumeMusic();
  }

  /** Sets the overall level (0..1) and remembers it. */
  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, Math.round(volume * 100) / 100));
    try {
      localStorage.setItem(VOLUME_KEY, String(this.volume));
    } catch {
      // Non-fatal.
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.masterLevel, this.ctx.currentTime, 0.05);
    this.applyMusicVolume();
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    try {
      localStorage.setItem(MUSIC_KEY, enabled ? 'on' : 'off');
    } catch {
      // Non-fatal.
    }
    this.applyMusicVolume();
    if (enabled) this.resumeMusic();
  }

  // ───────────────────────────── Building blocks ─────────────────────────────

  private tone(type: OscillatorType, from: number, to: number, duration: number, gain: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + duration);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(amp);
    this.sendSynth(osc, amp);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  private noise(filter: BiquadFilterType, from: number, to: number, duration: number, gain: number, delay = 0, q = 0.8): void {
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const biquad = this.ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.Q.value = q;
    biquad.frequency.setValueAtTime(from, t);
    biquad.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + duration);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(biquad).connect(amp);
    this.sendSynth(source, amp);
    source.start(t, Math.random());
    source.stop(t + duration + 0.05);
  }

  // ───────────────────────────── Effects ─────────────────────────────

  private sendSynth(source: AudioScheduledSourceNode, envelope: GainNode): void {
    if (!this.master || !this.ctx) return;
    const mix = this.synthMix;
    if (!mix || !this.sfxBus) {
      envelope.connect(this.master);
      return;
    }
    // Keep the envelope independent of a volume change or a fade on skip.
    const amp = this.ctx.createGain();
    amp.gain.value = mix.volume;
    envelope.connect(amp);
    this.sendEffect(source, amp, this.sfxBus, mix.field);
    this.track(mix.name, { source, amp });
  }

  private sendEffect(source: AudioScheduledSourceNode, amp: GainNode, bus: AudioNode, field?: SoundField): void {
    if (!field || !this.ctx) {
      amp.connect(bus);
      return;
    }
    let tail: AudioNode = amp;
    if (field.lowpass) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = field.lowpass;
      filter.Q.value = .55;
      tail = tail.connect(filter);
    }
    if (field.pan && this.ctx.createStereoPanner) {
      const pan = this.ctx.createStereoPanner();
      pan.pan.value = field.pan;
      tail = tail.connect(pan);
    }
    tail.connect(bus);
    source.addEventListener('ended', () => tail.disconnect(), { once: true });
  }

  /** These short cues are synchronised to poses. A buffer can seek or stop even before the recording loads. */
  private fallbackCue(name: Sfx, ctx: AudioContext): AudioBuffer | null {
    const seconds = CUE_SECONDS[name];
    if (!seconds) return null;
    const cached = this.fallbackCues.get(name);
    if (cached) return cached;
    const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
    const waveform = buffer.getChannelData(0);
    if (name === 'wagon_gravel') {
      // The tyre rolls low under short, uneven cracks that bunch up as it gains speed.
      const noise = this.noiseBuffer?.getChannelData(0);
      if (!noise) return null;
      const low = 1 - Math.exp(-2 * Math.PI * 320 / ctx.sampleRate);
      const high = 1 - Math.exp(-2 * Math.PI * 2400 / ctx.sampleRate);
      const decay = Math.exp(-1 / (.004 * ctx.sampleRate));
      let tyre = 0, grit = 0, crack = 0;
      for (let i = 0; i < waveform.length; i++) {
        const t = i / ctx.sampleRate;
        tyre += low * (noise[i]! - tyre);
        grit += high * (noise[i]! - grit);
        crack *= decay;
        if (Math.random() < (75 + 230 * t) / ctx.sampleRate) crack = .12 + .37 * Math.random();
        const weight = Math.min(1, t / .08, (seconds - t) / .16);
        waveform[i] = weight * (.22 * tyre + crack * (grit - tyre));
      }
    } else if (name === 'effort_breath') {
      // Short unvoiced breath. Its high end closes first as the air runs out.
      const noise = this.noiseBuffer?.getChannelData(0);
      const chest = 1 - Math.exp(-2 * Math.PI * 330 / ctx.sampleRate);
      let low = 0, high = 0;
      for (let i = 0; i < waveform.length; i++) {
        const u = i / waveform.length;
        const air = noise?.[i] ?? 0;
        low += (air - low) * chest;
        high += (air - high) * (1 - Math.exp(-2 * Math.PI * (2350 - 1650 * u) / ctx.sampleRate));
        waveform[i] = .34 * (high - low) * Math.sin(Math.PI * u ** .62) * (1 - .5 * u);
      }
    } else if (name === 'rail_creak' || name === 'wagon_spring') {
      // Uneven slips along the grain excite the timber. On the wagon a
      // low seat thump comes first, then a short metallic spring rebound.
      const timber = name === 'rail_creak';
      const noise = this.noiseBuffer?.getChannelData(0);
      let phase = 0, scrape = 0;
      const decay = Math.exp(-1 / (ctx.sampleRate * .012));
      for (let i = 0; i < waveform.length; i++) {
        const t = i / ctx.sampleRate, u = t / seconds;
        const grain = noise?.[i] ?? 0;
        scrape *= decay;
        if (grain > 1 - 100 / ctx.sampleRate) scrape = 1;
        const hz = timber ? 183 + 62 * u + 9 * Math.sin(72 * t) : 326 - 76 * Math.sin(Math.PI * u);
        phase += 2 * Math.PI * hz / ctx.sampleRate;
        const rub = (.3 + .7 * scrape) * (.13 * Math.sin(phase) + .064 * Math.sin(phase * 2.08) + .043 * grain);
        const weight = timber ? 0 : .27 * Math.sin(2 * Math.PI * (90 - 64 * t) * t) * Math.exp(-22 * t);
        waveform[i] = Math.min(1, t * 270, (1 - u) * 5) * (weight + rub * Math.sin(Math.PI * u) * (timber ? 1 : .53));
      }
    } else if (name === 'chief_dawn_whistle') {
      const breath = this.noiseBuffer?.getChannelData(0);
      for (let i = 0; i < waveform.length; i++) {
        const t = i / ctx.sampleRate;
        const attack = Math.min(1, t / .12);
        const release = Math.min(1, (seconds - t) / .22);
        const phase = 2 * Math.PI * (2310 * t + .8 * Math.sin(26 * t));
        waveform[i] = attack * release * (.18 * Math.sin(phase) + .04 * (breath?.[i] ?? 0));
      }
    } else {
      const strikes: ReadonlyArray<readonly [number, number]> = name === 'chief_watch'
        ? [[0, 1340], [.095, 2190]]
        : [[0, 770], [.17, 880], [.39, 730], [.64, 1260]];
      for (const [onset, frequency] of strikes) {
        const start = Math.round(onset * ctx.sampleRate);
        const end = Math.min(waveform.length, start + Math.round(.1 * ctx.sampleRate));
        for (let i = start; i < end; i++) {
          const t = (i - start) / ctx.sampleRate;
          const angle = 2 * Math.PI * frequency * t;
          const envelope = Math.min(1, t * 900) * Math.exp(-70 * t);
          waveform[i] = envelope * (.25 * Math.sin(angle) + .17 * Math.sin(2.63 * angle));
        }
      }
    }
    this.fallbackCues.set(name, buffer);
    return buffer;
  }

  /**
   * Plays an effect: the recording when it is loaded, the synthesised version otherwise.
   * `volume` scales it (1 = normal); `rate` replays it faster and higher, for one recording played as several notes.
   * A nonzero `offset` resumes a recording at that many seconds.
   */
  play(name: Sfx, volume = 1, rate = 1, offset = 0, field?: SoundField): void {
    if (!this.ctx || !this.enabled) return;
    // Collapse bursts of the same sound (twenty hits in one frame should not clip).
    const now = this.ctx.currentTime;
    const last = this.lastPlayed.get(name) ?? -1;
    if (now - last < (MIN_GAP[name] ?? 0.045)) return;
    this.lastPlayed.set(name, now);

    const sample = this.deal(name, VARIANTS[name] ?? [name]);
    const buffer = sample?.buffer ?? this.fallbackCue(name, this.ctx);
    if (buffer && this.sfxBus) {
      if (offset >= buffer.duration) return;
      const drift = PITCH_DRIFT[name] ?? 0;
      const playing = this.playBuffer(buffer, this.sfxBus, (sample?.entry.gain ?? 1) * volume, rate * (1 + (Math.random() * 2 - 1) * drift), offset, field);
      if (playing) this.track(name, playing);
      return;
    }
    if (offset !== 0) return;
    // The fallback builds all its oscillators synchronously, including any
    // delayed ones. Give them the same level and perspective as a decoded recording.
    this.synthMix = { name, volume, field };
    try { this.synth(name, rate); }
    finally { this.synthMix = null; }
  }

  /** Play the indoor report through the narrow-band microphone on the yard camera. */
  playTapeShot(): void {
    if (!this.ctx || !this.enabled || !this.sfxBus) return;
    const sample = this.samples.get('house_shotgun');
    const buffer = sample?.buffer ?? this.noiseBuffer;
    if (!buffer) return;
    const mic = this.ctx.createBiquadFilter();
    mic.type = 'lowpass';
    mic.frequency.value = 950;
    mic.Q.value = .6;
    mic.connect(this.sfxBus);
    const playing = this.playBuffer(buffer, mic, sample?.buffer ? sample.entry.gain * .49 : .18);
    if (!playing) { mic.disconnect(); return; }
    if (!sample?.buffer) {
      const now = this.ctx.currentTime;
      playing.amp.gain.setValueAtTime(.18, now);
      playing.amp.gain.exponentialRampToValueAtTime(.001, now + .20);
      playing.source.stop(now + .21);
    }
    this.track('tape_shot', playing);
    playing.source.addEventListener('ended', () => mic.disconnect(), { once: true });
  }

  /** Seconds into the music track that is playing, or null when there is none to go by (sound off, not started). */
  musicTime(): number | null {
    if (!this.music?.sounding || !this.enabled || !this.musicEnabled) return null;
    return this.music.time;
  }

  /** Whether the current music track has played to its end. */
  get musicEnded(): boolean {
    return this.music?.ended ?? false;
  }

  /** Fades out every recording of an effect that is still sounding (a long sound outliving its scene). */
  fadeOut(name: Sfx, seconds = 0.5): void {
    for (const playing of this.sounding.get(name) ?? []) this.release(playing, seconds);
  }

  /** Next recording of a sound that has several, among the ones that are loaded (see Decks). */
  private deal(key: string, ids: readonly string[]): Sample | undefined {
    const id = this.decks.next(
      key,
      ids.filter((candidate) => this.samples.get(candidate)?.buffer),
    );
    return id === undefined ? undefined : this.samples.get(id);
  }

  private track(name: Sfx, playing: Playing<AudioScheduledSourceNode>): void {
    let set = this.sounding.get(name);
    if (!set) this.sounding.set(name, (set = new Set()));
    const owner = set;
    owner.add(playing);
    playing.source.addEventListener('ended', () => owner.delete(playing), { once: true });
  }

  private playBuffer(buffer: AudioBuffer, bus: AudioNode, gain: number, rate = 1, offset = 0, field?: SoundField): Playing | null {
    if (!this.ctx) return null;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const amp = this.ctx.createGain();
    amp.gain.value = gain;
    source.connect(amp);
    this.sendEffect(source, amp, bus, field);
    source.start(0, offset);
    return { source, amp };
  }

  /** Fades a playing buffer to silence, then stops it. */
  private release(playing: Playing<AudioScheduledSourceNode>, seconds: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    try {
      playing.amp.gain.cancelScheduledValues(t);
      playing.amp.gain.setValueAtTime(playing.amp.gain.value, t);
      playing.amp.gain.linearRampToValueAtTime(0, t + seconds);
      playing.source.stop(t + seconds + 0.02);
    } catch {
      // Already ended.
    }
  }

  // ───────────────────────────── Voices ─────────────────────────────

  /** Prepare a scene cue before the background audio queue reaches it. */
  async prepareSample(id: string): Promise<void> {
    if (!this.enabled) return;
    await this.manifestReady;
    await this.loadSample(id, 'high');
  }

  /**
   * Speaks a recorded line and returns how long it lasts in seconds, so the caller can time a
   * subtitle; 0 when there is no recording. The duration is returned even with the sound off.
   * A line never talks over another unless `interrupt` is set.
   */
  say(id: string, interrupt = false): number {
    const sample = this.samples.get(id);
    if (!sample || sample.entry.kind !== 'voice') return 0;
    const seconds = sample.entry.seconds;
    if (!this.ctx || !this.enabled || !sample.buffer || !this.voiceBus) return seconds;
    if (this.ctx.currentTime < this.voiceEndsAt) {
      if (!interrupt) return 0;
      this.stopVoice();
    }
    this.voice = this.playBuffer(sample.buffer, this.voiceBus, sample.entry.gain);
    this.voiceId = id;
    this.voiceBeganAt = this.ctx.currentTime;
    this.voiceEndsAt = this.voiceBeganAt + seconds;
    this.duck(seconds);
    return seconds;
  }

  /** True while a line is being spoken. */
  get speaking(): boolean {
    return this.ctx !== null && this.ctx.currentTime < this.voiceEndsAt;
  }

  /** Seconds from the clock of the sound to the ear: a few hundredths, or several tenths in wireless headphones. Safari does not say. */
  get lag(): number {
    return this.ctx?.outputLatency || 0;
  }

  /**
   * Seconds of that line that have been heard, all of them once it is over. Null when there is no sound to go by: another
   * line since, this one cut short or not recorded, the sound off, or not let through by the browser yet.
   */
  voiceTime(id: string): number | null {
    const buffer = this.voiceId === id ? this.voice?.source.buffer : undefined;
    if (!this.ctx || !this.enabled || !buffer || this.ctx.state !== 'running') return null;
    return Math.min(buffer.duration, Math.max(0, this.ctx.currentTime - this.voiceBeganAt - this.lag));
  }

  /** The line being spoken comes from across a room that fills up: duller and duller, and gone in `seconds`. */
  muffleVoice(seconds: number): void {
    if (!this.ctx || !this.voiceBus || !this.voice || !this.speaking) return;
    const { source, amp } = this.voice;
    const now = this.ctx.currentTime;
    const room = this.ctx.createBiquadFilter();
    room.type = 'lowpass';
    room.Q.value = .5;
    room.frequency.setValueAtTime(2600, now);
    room.frequency.exponentialRampToValueAtTime(330, now + seconds * .7);
    amp.disconnect();
    amp.connect(room).connect(this.voiceBus);
    amp.gain.cancelScheduledValues(now);
    amp.gain.setValueAtTime(amp.gain.value, now);
    amp.gain.linearRampToValueAtTime(0, now + seconds);
    source.addEventListener('ended', () => room.disconnect(), { once: true });
  }

  stopVoice(): void {
    if (this.voice) this.release(this.voice, VOICE_FADE_OUT);
    this.voice = null;
    this.voiceEndsAt = 0;
    this.duck(0);
  }

  // ───────────────────────────── Held sounds and tuned voices ─────────────────────────────

  /**
   * Holds a sound at `level` (0 lets it go, faded, never cut), with `pitch` in hertz for a synthesised
   * whistle. Called every frame by whoever holds it; starts it the first time.
   */
  hum(name: HumId, level: number, pitch = 0): void {
    if (!this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    let held = this.hums.get(name);
    if (level <= 0.002 || !this.enabled) {
      if (held) {
        this.hums.delete(name);
        held.amp.gain.cancelScheduledValues(t);
        held.amp.gain.setValueAtTime(held.amp.gain.value, t);
        held.amp.gain.linearRampToValueAtTime(0, t + 0.4);
        held.source.stop(t + 0.45);
      }
      return;
    }
    if (!held) {
      const started = this.startHum(name);
      if (!started) return;
      this.hums.set(name, started);
      held = started;
    }
    held.amp.gain.setTargetAtTime(held.base * Math.min(1, level), t, 0.05);
    if (held.pitch && pitch > 0) held.pitch.setTargetAtTime(pitch, t, 0.04);
  }

  private startHum(name: HumId): Hum | null {
    if (!this.ctx || !this.sfxBus) return null;
    const amp = this.ctx.createGain();
    amp.gain.value = 0;
    amp.connect(this.sfxBus);
    const recorded = this.samples.get(name);
    if (recorded?.buffer) {
      const source = this.ctx.createBufferSource();
      source.buffer = recorded.buffer;
      source.loop = true;
      // Where the recording's loop really ends, before the silence the encoder pads its last frame with.
      const end = HUM_LOOP_END[name];
      if (end !== undefined && end < recorded.buffer.duration) source.loopEnd = end;
      source.connect(amp);
      source.start(this.ctx.currentTime, Math.random() * (end ?? recorded.buffer.duration));
      return { source, amp, base: recorded.entry.gain, pitch: null };
    }
    if (name === 'radio_whistle') {
      // The whistle of two carriers beating: a thin sine whose pitch is how far off the dial is.
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 900;
      osc.connect(amp);
      osc.start();
      return { source: osc, amp, base: 0.035, pitch: osc.frequency };
    }
    if (name === 'pa_howl') {
      // A mic hearing its own speaker: one note, with the edge an overdriven cone puts on it.
      const osc = this.ctx.createOscillator();
      osc.setPeriodicWave(this.ctx.createPeriodicWave(new Float32Array([0, 1, 0.34, 0.2, 0.07, 0.04]), new Float32Array(6)));
      osc.frequency.value = 600;
      osc.connect(amp);
      osc.start();
      return { source: osc, amp, base: 0.055, pitch: osc.frequency };
    }
    if (name === 'relay_hum') {
      // Mains hum through a transformer, until the recording is there.
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 100;
      osc.connect(amp);
      osc.start();
      return { source: osc, amp, base: 0.05, pitch: null };
    }
    if (!this.noiseBuffer) return null;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1900;
    band.Q.value = 0.5;
    source.connect(band).connect(amp);
    source.start();
    return { source, amp, base: 0.22, pitch: null };
  }

  /**
   * Speaks a recorded line on a channel of its own, at `level`, alongside the protagonist's lines and
   * whatever else is tuned in. Returns its duration (0 with no recording); a line already on that
   * channel is faded out first.
   */
  sayOn(channel: string, id: string, level: number, offset = 0): number {
    const sample = this.samples.get(id);
    if (!sample || sample.entry.kind !== 'voice') return 0;
    if (this.voiceBus) this.sampleOn(channel, sample, this.voiceBus, level, offset);
    return sample.entry.seconds;
  }

  /** The very same recording as in the village, heard through the CB's small speaker. */
  receiveFoley(id: 'camper_zip' | 'camper_breath', level: number, offset = 0): void {
    const sample = this.samples.get(id);
    if (!sample?.buffer || !this.ctx || !this.enabled || !this.sfxBus) return;
    const speaker = this.ctx.createBiquadFilter();
    speaker.type = 'bandpass';
    speaker.frequency.value = 1500;
    speaker.Q.value = .62;
    speaker.connect(this.sfxBus);
    const playing = this.sampleOn('radio-foley', sample, speaker, level, offset);
    if (playing) playing.source.addEventListener('ended', () => speaker.disconnect(), { once: true });
    else speaker.disconnect();
  }

  private sampleOn(channel: string, sample: Sample, bus: AudioNode, level: number, offset: number): Playing | null {
    if (!this.ctx || !this.enabled || !sample.buffer) return null;
    this.hushOn(channel);
    const remaining = sample.buffer.duration - offset;
    if (remaining <= 0) return null;
    const playing = this.playBuffer(sample.buffer, bus, sample.entry.gain * Math.max(0, level), 1, offset);
    if (playing) this.channels.set(channel, { playing, gain: sample.entry.gain, endsAt: this.ctx.currentTime + remaining });
    return playing;
  }

  /** Follows the tuning: the line on that channel, louder or fainter. */
  levelOn(channel: string, level: number): void {
    const on = this.channels.get(channel);
    if (!on || !this.ctx) return;
    on.playing.amp.gain.setTargetAtTime(on.gain * Math.max(0, level), this.ctx.currentTime, 0.04);
  }

  /** Whether that channel is still speaking. */
  speakingOn(channel: string): boolean {
    const on = this.channels.get(channel);
    return on !== undefined && this.ctx !== null && this.ctx.currentTime < on.endsAt;
  }

  /** Current playhead in the decoded recording, or null when the channel is silent. */
  positionOn(channel: string): number | null {
    const on = this.channels.get(channel);
    const buffer = on?.playing.source.buffer;
    if (!on || !buffer || !this.ctx || this.ctx.currentTime >= on.endsAt) return null;
    return Math.max(0, buffer.duration - (on.endsAt - this.ctx.currentTime));
  }

  /** Fades out whatever that channel is saying. */
  hushOn(channel: string, seconds = VOICE_FADE_OUT): void {
    const on = this.channels.get(channel);
    if (!on) return;
    this.channels.delete(channel);
    this.release(on.playing, seconds);
  }

  /** Pulls the beds and the music down under a spoken line, then lets them back up. */
  private duck(seconds: number): void {
    if (!this.ctx || !this.bedBus) return;
    const t = this.ctx.currentTime;
    this.bedBus.gain.cancelScheduledValues(t);
    this.bedBus.gain.setTargetAtTime(seconds > 0 ? 0.55 : 1, t, 0.08);
    if (seconds > 0) this.bedBus.gain.setTargetAtTime(1, t + seconds, 0.25);
    this.applyMusicVolume();
    if (seconds > 0) window.setTimeout(() => this.applyMusicVolume(), seconds * 1000 + 60);
  }

  // ───────────────────────────── Music ─────────────────────────────

  /** Play the same take as the finale, through a dashboard speaker. This
   * playhead never owns the music clock used to judge the guitar chart. */
  carSong(url: string, inCabin = false) {
    const ctx = this.ctx;
    if (!ctx || !this.bedBus || !this.enabled || !this.musicEnabled) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.bedBus);
    let entry: AudioNode = gain;
    if (!inCabin) {
      const speaker = ctx.createBiquadFilter();
      speaker.type = 'bandpass';
      speaker.frequency.value = 1350;
      speaker.Q.value = .46;
      speaker.connect(gain);
      entry = speaker;
    }
    const song = new Track(url);
    song.level(1);
    song.play(ctx, entry);
    let closed = false;
    return {
      get time() { return song.time; },
      get done() { return song.failed || song.ended; },
      level: (volume: number) => gain.gain.setTargetAtTime(this.musicEnabled ? volume : 0, ctx.currentTime, .043),
      stop() {
        if (closed) return;
        closed = true;
        gain.gain.setTargetAtTime(0, ctx.currentTime, .025);
        window.setTimeout(() => {
          song.stop();
          entry.disconnect();
          gain.disconnect();
        }, 125);
      },
    };
  }

  /** All three stems start on the same audio frame, even when the last one loads late. */
  rehearsal(urls: string[]) {
    const ctx = this.ctx, bus = this.sfxBus;
    const controller = new AbortController();
    const tracks: AudioBufferSourceNode[] = [];
    const gains: GainNode[] = [];
    const meters: AnalyserNode[] = [];
    const wave = new Float32Array(1024);
    let levels: readonly number[] = [];
    const mix = (next: readonly number[]) => {
      levels = next;
      gains.forEach((g, i) => g.gain.setTargetAtTime((next[i] ?? 0) * .17, g.context.currentTime, .02));
    };
    if (ctx && bus && this.enabled && this.musicEnabled) {
      void Promise.all(urls.map(async url => {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('Rehearsal audio ' + response.status);
        return ctx.decodeAudioData(await response.arrayBuffer());
      })).then(buffers => {
        if (controller.signal.aborted) return;
        const at = ctx.currentTime + .06;
        buffers.forEach(buffer => {
          const gain = ctx.createGain(), source = ctx.createBufferSource(), meter = ctx.createAnalyser();
          gain.gain.value = 0;
          meter.fftSize = wave.length;
          source.buffer = buffer;
          source.loop = true;
          source.connect(meter).connect(gain).connect(bus);
          source.start(at);
          gains.push(gain);
          meters.push(meter);
          tracks.push(source);
        });
        mix(levels);
      }).catch(error => {
        if (!controller.signal.aborted) console.warn('Rehearsal unavailable', error);
      });
    }
    /** How strongly a stem is playing at this instant, whatever its fader does: what a needle follows. 0 while nothing plays. */
    const heard = (i: number): number => {
      const meter = meters[i];
      if (!meter) return 0;
      meter.getFloatTimeDomainData(wave);
      return Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);
    };
    return { mix, heard, stop() {
      controller.abort();
      tracks.forEach(t => { t.stop(); t.disconnect(); });
      gains.forEach(g => g.disconnect());
      meters.length = 0;
    } };
  }

  /** Decodes a take before it is asked for: a scene that plays along to it must not wait for its first bar. */
  prepareMusic(take: string): void {
    if (this.preparedMusic?.url === take) return;
    this.preparedMusic?.stop();
    this.preparedMusic = new Track(take);
    if (this.ctx) void this.preparedMusic.load(this.ctx);
  }

  /** Plays a music track, cross-fading from whatever was playing. */
  setMusic(kind: Music, take?: string): void {
    if (kind === this.musicKind && take === this.musicTake) return;
    this.musicTake = take;
    this.musicKind = kind;
    this.musicPaused = false;
    this.retireMusic();
    this.startRequestedMusic();
    // Another track than the one that was prepared: that scene was left before its song.
    if (kind !== 'none') {
      this.preparedMusic?.stop();
      this.preparedMusic = null;
    }
    if (this.dying.length > 0) this.ensureMusicTimer();
  }

  /** Hold this track's playhead, including while waiting for a gesture or the manifest. */
  setMusicPaused(paused: boolean): void {
    this.musicPaused = paused;
    if (paused) this.music?.pause();
    else this.resumeMusic();
  }

  private startRequestedMusic(): void {
    if (this.music || this.musicKind === 'none') return;
    const sample = this.samples.get(`mus_${this.musicKind}`);
    if (!sample) return;
    this.musicBase = sample.entry.gain;
    this.startMusic(this.musicTake ?? BASE + sample.entry.file);
    this.ensureMusicTimer();
  }

  private ensureMusicTimer(): void {
    if (this.musicTimer === null) this.musicTimer = window.setInterval(() => this.fadeMusic(), MUSIC_TICK_MS);
  }

  private startMusic(url: string, track?: Track): void {
    if (!track && this.preparedMusic?.url === url) {
      track = this.preparedMusic;
      this.preparedMusic = null;
    }
    this.music = track ?? new Track(url);
    this.musicLevel = 0;
    this.resumeMusic();
  }

  /** Hands the current track to the fade-out list. */
  private retireMusic(): void {
    if (this.music) this.dying.push({ track: this.music, base: this.musicBase, level: this.musicLevel });
    this.music = null;
    this.musicLevel = 0;
  }

  private resumeMusic(): void {
    // There is no context before the first user gesture; unlock() calls back here.
    if (!this.ctx || !this.music || this.musicPaused || !this.enabled || !this.musicEnabled) return;
    this.music.play(this.ctx, this.ctx.destination);
  }

  private musicVolumeFor(base: number, level: number): number {
    if (!this.enabled || !this.musicEnabled) return 0;
    return Math.max(0, Math.min(1, base * level * (this.speaking ? DUCK : 1) * MASTER_GAIN * this.volume));
  }

  private applyMusicVolume(): void {
    this.music?.level(this.musicVolumeFor(this.musicBase, this.musicLevel));
    for (const { track, base, level } of this.dying) track.level(this.musicVolumeFor(base, level));
  }

  private fadeMusic(): void {
    // A looping track is restarted under its own tail: the generated tracks do not all end where they begin.
    const current = this.music;
    const loops = LOOPING_MUSIC.has(this.musicKind);
    if (current && loops && current.sounding && current.duration - current.time < MUSIC_LOOP_OVERLAP) {
      this.retireMusic();
      this.startMusic(current.url, current.again());
    }
    // It rises once it can be heard, and not while it is being decoded.
    if (!this.music || this.music.sounding) this.musicLevel = Math.min(1, this.musicLevel + MUSIC_RISE);
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const fading = this.dying[i] as FadingTrack;
      fading.level = Math.max(0, fading.level - MUSIC_FALL);
      if (fading.level <= 0 || fading.track.ended) {
        fading.track.stop();
        this.dying.splice(i, 1);
      }
    }
    this.applyMusicVolume();
    const settled = this.musicLevel >= 1 && this.dying.length === 0;
    if (settled && (!this.music || !loops) && this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  // ───────────────────────────── Synthesised fallback ─────────────────────────────

  private synth(name: Sfx, rate = 1): void {
    switch (name) {
      case 'shotgun_dry':
        this.noise('bandpass', 2600, 1800, .12, .03);
        this.noise('bandpass', 1200, 900, .1, .06, .22);
        break;
      case 'house_shotgun':
        this.noise('lowpass', 3100, 180, .29, .48);
        this.tone('triangle', 154, 61, .26, .35);
        this.noise('bandpass', 1400, 680, .09, .10, .40);
        this.noise('bandpass', 2300, 880, .055, .14, .54);
        break;
      case 'epic_flare': this.noise('lowpass', 2000, 420, .42, .2); break;
      case 'moped_door':
        this.noise('bandpass', 2100, 1300, .045, .07);
        this.noise('bandpass', 840, 630, .052, .052, .048);
        this.noise('bandpass', 510, 910, .35, .045, .105, 9);
        this.tone('triangle', 290, 395, .24, .023, .135);
        break;
      case 'moped_blade_contact':
        this.noise('bandpass', 3100, 800, .17, .10, 0, 2);
        this.tone('triangle', 420, 135, .065, .055, .12);
        break;
      case 'epic_mob':
        for (let i = 0; i < 13; i++) {
          const rev = 53 + i * 8;
          const onset = i * .16 - i * i * .003;
          this.tone('sawtooth', rev, rev * 1.24, .19, .054, onset);
          this.noise('bandpass', 340 + i * 42, 520 + i * 62, .085, .058, onset);
        }
        break;
      case 'epic_mob_blast':
        this.tone('sine', 114, 43, .34, .20);
        this.noise('lowpass', 2900, 230, .45, .25);
        this.noise('bandpass', 2900, 1700, .065, .08, .13, 2);
        this.noise('bandpass', 1800, 950, .085, .055, .28, 3);
        break;
      case 'epic_tape':
        this.noise('highpass', 1500, 1500, .026, .13);
        this.tone('sine', 105, 105, .062, .095);
        this.noise('bandpass', 2300, 2300, .023, .07, .026, 1.6);
        break;
      case 'moth_tick':
        this.tone('sine', 2700, 2300, .027, .024);
        this.tone('triangle', 3800, 3500, .012, .008);
        break;
      case 'epic_pack': this.tone('sine', 430, 575, .55, .045); break;
      case 'click':
        this.tone('square', 660, 440, 0.05, 0.08);
        break;
      case 'deny':
        this.tone('sawtooth', 150, 110, 0.16, 0.14);
        this.tone('sawtooth', 157, 112, 0.16, 0.1);
        break;
      case 'build':
        for (let i = 0; i < 3; i++) {
          this.noise('bandpass', 1800, 900, 0.06, 0.4, i * 0.13, 2);
          this.tone('triangle', 220, 140, 0.07, 0.2, i * 0.13);
        }
        break;
      case 'rummage':
        for (let i = 0; i < 4; i++) this.noise('bandpass', 900 + Math.random() * 1600, 500, 0.12, 0.22, i * 0.11, 1.5);
        break;
      case 'loot':
      case 'loot_wood':
      case 'loot_scrap':
      case 'loot_springs':
      case 'loot_wire':
      case 'loot_battery':
        this.tone('triangle', 520, 520, 0.09, 0.16);
        this.tone('triangle', 780, 780, 0.14, 0.16, 0.09);
        break;
      case 'spikes':
        this.noise('highpass', 3000, 1200, 0.12, 0.45, 0, 1);
        this.tone('square', 180, 60, 0.14, 0.25);
        break;
      case 'log':
        this.noise('lowpass', 500, 120, 0.45, 0.5);
        this.tone('sine', 110, 38, 0.4, 0.55, 0.22);
        this.noise('bandpass', 1400, 400, 0.18, 0.35, 0.24, 1.2);
        break;
      case 'river_ramp':
        this.tone('triangle', 115, 64, .25, .16);
        this.noise('bandpass', 750, 180, .35, .22);
        this.tone('sine', 321, 298, .38, .08, .045);
        break;
      case 'river_splash':
        this.noise('lowpass', 1250, 320, .85, .23);
        this.noise('bandpass', 1750, 3600, .66, .18, .07);
        this.noise('highpass', 5100, 1600, .73, .06, .16);
        break;
      case 'fuel_stroke':
        // Plunger drawn against the seal, then the metal stop.
        this.noise('bandpass', 470 * rate, 1380 * rate, .32, .16, 0, 1.6);
        this.tone('triangle', 134 * rate, 82 * rate, .21, .095);
        this.noise('bandpass', 1900, 720, .085, .17, .14);
        this.tone('sine', 175, 69, .14, .12, .14);
        break;
      case 'fuel_valve':
        this.noise('highpass', 3200, 1700, .42, .12);
        this.noise('bandpass', 6100 * rate, 1600, .32, .11, .012, 2.3);
        break;
      case 'fuel_prime':
        this.noise('bandpass', 2100, 820, .08, .14, .18);
        this.tone('triangle', 381, 363, .22, .095, .18);
        this.tone('sine', 780, 754, .17, .038, .18);
        break;
      case 'spring_snap':
        // Latch, a rapidly unwinding coil, then the short strike of the loose end.
        this.noise('highpass', 3500, 1700, .068, .18);
        this.tone('triangle', 830 * rate, 184 * rate, .27, .16);
        this.tone('sine', 1230 * rate, 520 * rate, .21, .075, .024);
        this.noise('bandpass', 1400, 490, .12, .13, .11);
        break;
      case 'hedge_chimes':
        // Unequal brass tubes ring at the same instant as the dog pulls back.
        this.noise('highpass', 6200, 3800, .055, .09);
        this.tone('sine', 1288 * rate, 1285 * rate, .64, .135);
        this.tone('sine', 2720 * rate, 2713 * rate, .34, .05);
        this.tone('sine', 963 * rate, 961 * rate, .77, .12, .063);
        this.tone('sine', 1986 * rate, 1982 * rate, .42, .038, .074);
        break;
      case 'net':
        this.noise('bandpass', 600, 2400, 0.3, 0.35, 0, 1.2);
        this.noise('lowpass', 900, 300, 0.2, 0.25, 0.26);
        break;
      case 'barrier':
        this.tone('square', 90, 220, 0.12, 0.28);
        this.noise('bandpass', 2200, 1200, 0.07, 0.4, 0.1, 2);
        this.tone('square', 880, 880, 0.07, 0.07, 0.2);
        break;
      case 'horn':
        this.tone('square', 392, 392, 0.75, 0.16);
        this.tone('square', 494, 494, 0.75, 0.14);
        this.tone('sawtooth', 196, 196, 0.75, 0.1);
        break;
      case 'floodlight':
        this.noise('highpass', 5000, 5000, 0.04, 0.4);
        this.tone('sine', 120, 120, 0.5, 0.1, 0.03);
        break;
      case 'ready':
        this.tone('sine', 880, 1320, 0.08, 0.07);
        break;
      case 'tracker_ping':
        this.tone('triangle', 940, 760, 0.12, 0.1);
        break;
      case 'siren_test':
        this.tone('triangle', 165, 275, 0.65, 0.15);
        this.tone('sine', 280, 135, 0.8, 0.12, 0.62);
        break;
      case 'hit':
        this.tone('sine', 150, 60, 0.09, 0.3);
        this.noise('lowpass', 800, 200, 0.07, 0.25);
        break;
      case 'kill':
        this.tone('sawtooth', 130, 45, 0.3, 0.16);
        this.noise('lowpass', 500, 100, 0.25, 0.25, 0.04);
        break;
      case 'window_knock':
        for (const delay of [0, .25]) {
          this.noise('bandpass', 2600, 1500, .035, .22, delay / rate);
          this.tone('sine', 640, 430, .05, .09, delay / rate);
        }
        break;
      case 'vhs_knock':
        for (const delay of [0, .32, .62]) {
          this.noise('lowpass', 620, 110, .12, .19, delay / rate);
          this.tone('triangle', 104, 51, .13, .17, delay / rate);
        }
        break;
      case 'door':
        this.tone('sine', 85, 45, 0.16, 0.5);
        this.noise('lowpass', 400, 120, 0.12, 0.3);
        break;
      case 'breach':
        this.noise('lowpass', 2400, 150, 0.9, 0.7);
        this.tone('sawtooth', 110, 30, 0.8, 0.35);
        for (let i = 0; i < 4; i++) this.noise('bandpass', 1500 + i * 400, 500, 0.12, 0.35, 0.1 + i * 0.12, 2);
        break;
      case 'inside':
        this.tone('sawtooth', 220, 70, 0.5, 0.25);
        this.tone('square', 233, 74, 0.5, 0.14);
        break;
      case 'alert':
        this.tone('square', 740, 740, 0.09, 0.1);
        this.tone('square', 740, 740, 0.09, 0.1, 0.16);
        break;
      case 'boss':
        this.tone('sawtooth', 55, 52, 1.6, 0.3);
        this.tone('sawtooth', 82, 78, 1.6, 0.2);
        this.tone('sine', 110, 104, 1.6, 0.22, 0.2);
        break;
      case 'mower':
        // A reel mower pushed far too hard: a rising clatter.
        for (let i = 0; i < 14; i++) {
          const at = i * (0.13 - i * 0.004);
          this.noise('bandpass', 1400 + i * 120, 900, 0.05, 0.3, at, 3);
          this.tone('square', 70 + i * 6, 60, 0.05, 0.12, at);
        }
        break;
      case 'whistle':
        this.tone('sine', 2500, 2900, 0.28, 0.14);
        this.tone('sine', 2900, 2500, 0.3, 0.14, 0.3);
        break;
      case 'megaphone':
        for (let i = 0; i < 4; i++) {
          this.tone('square', 260 + Math.random() * 120, 200 + Math.random() * 80, 0.22, 0.13, i * 0.27);
          this.noise('bandpass', 1300, 900, 0.2, 0.2, i * 0.27, 4);
        }
        break;
      case 'ram':
        this.tone('sawtooth', 60, 110, 0.5, 0.22);
        this.noise('bandpass', 700, 1500, 0.5, 0.2, 0, 2);
        break;
      case 'interrupt':
        this.tone('square', 900, 300, 0.12, 0.12);
        this.noise('highpass', 2500, 2500, 0.06, 0.2, 0.02);
        break;
      case 'camera':
        this.noise('highpass', 3500, 6000, 0.07, 0.22);
        this.tone('square', 1200, 1200, 0.025, 0.05);
        break;
      case 'hand':
        // A sleeve brushing across the desk.
        this.noise('bandpass', 1800, 900, 0.22, 0.12, 0, 0.8);
        this.noise('bandpass', 900, 1400, 0.16, 0.08, 0.08, 0.8);
        break;
      case 'engine_depart':
        this.noise('bandpass', 500, 160, 0.28, 0.22);
        this.tone('sawtooth', 66, 54, 0.85, 0.18, 0.22);
        break;
      case 'engine':
        // The old break: three laboured turns of the starter, then it catches.
        for (let i = 0; i < 3; i++) {
          this.tone('sawtooth', 65, 48, 0.3, 0.22, i * 0.42);
          this.noise('lowpass', 500, 200, 0.28, 0.22, i * 0.42);
        }
        this.tone('sawtooth', 50, 95, 1.1, 0.26, 1.3);
        this.noise('lowpass', 300, 700, 1.1, 0.25, 1.3);
        break;
      case 'engine_stop':
        this.tone('sawtooth', 80, 34, 0.9, 0.2);
        this.noise('lowpass', 500, 120, 0.9, 0.2);
        break;
      case 'crt_off':
        this.noise('highpass', 6000, 1500, 0.12, 0.25);
        this.tone('sine', 9000, 300, 0.35, 0.05);
        break;
      case 'crt_on':
        this.tone('sine', 60, 60, 0.5, 0.25);
        this.tone('sine', 400, 9000, 0.6, 0.04, 0.1);
        break;
      case 'knob':
        this.noise('highpass', 3000, 3000, 0.02, 0.2);
        break;
      case 'washer':
        this.tone('triangle', 2600, 2200, 0.05, 0.14);
        this.noise('highpass', 4000, 4000, 0.04, 0.12, 0.05);
        break;
      case 'tin':
        this.tone('square', 900, 620, 0.16, 0.1);
        this.tone('triangle', 1900, 1500, 0.12, 0.1, 0.03);
        break;
      case 'scuffle':
        for (let i = 0; i < 3; i++) this.noise('bandpass', 500 + Math.random() * 600, 300, 0.12, 0.3, i * 0.14, 1.2);
        break;
      case 'crate':
        this.noise('bandpass', 700, 300, 0.25, 0.3, 0, 1.4);
        this.noise('highpass', 3000, 3000, 0.08, 0.15, 0.12);
        break;
      case 'probe_shake':
        for (let i = 0; i < 2; i++) this.noise('bandpass', 2400 + Math.random() * 1200, 1600, 0.08, 0.12, i * 0.14, 2);
        break;
      case 'probe_weigh':
        this.noise('lowpass', 900, 300, 0.18, 0.1);
        this.tone('sine', 120, 70, 0.12, 0.12, 0.1);
        break;
      case 'probe_feel':
        for (let i = 0; i < 4; i++) this.noise('highpass', 4500, 3500, 0.04, 0.06, i * 0.07 + Math.random() * 0.03);
        break;
      case 'sip':
        this.noise('bandpass', 2400, 900, 0.5, 0.12, 0, 1.2);
        break;
      case 'bulb':
        this.noise('highpass', 5000, 5000, 0.03, 0.08);
        this.noise('highpass', 5000, 5000, 0.03, 0.08, 0.09);
        break;
      case 'news':
        this.tone('triangle', 523, 523, 0.14, 0.14);
        this.tone('triangle', 659, 659, 0.14, 0.14, 0.15);
        this.tone('triangle', 784, 784, 0.34, 0.14, 0.3);
        break;
      case 'marcel_cough':
        // Two short, voiced bursts through a sleeve, then an abrupt silence.
        for (const delay of [0, .39]) {
          this.noise('bandpass', 2050, 620, .21, .22, delay, .65);
          this.noise('lowpass', 850, 330, .27, .16, delay + .035);
          this.tone('triangle', 172, 81, .16, .055, delay + .02);
        }
        break;
      case 'wiper':
        // Old rubber on dry glass: it catches and lets go several times on its way.
        for (let i = 0; i < 6; i++) this.noise('bandpass', (900 + 90 * i) * rate, (640 + 60 * i) * rate, .05, .1, i * .075, 5);
        break;
      case 'stick_tap':
        this.noise('highpass', 3700 * rate, 1700 * rate, .026, .09);
        this.tone('triangle', 1680 * rate, 1290 * rate, .046, .105);
        this.tone('sine', 884 * rate, 832 * rate, .083, .064);
        break;
      case 'exhale':
        this.noise('bandpass', 1400, 400, 2.4, 0.3, 0, 0.6);
        break;
      case 'relief_breath':
        this.noise('bandpass', 1300, 380, 1.5, 0.3, 0, 0.6);
        break;
      case 'dawn':
        this.tone('sine', 392, 392, 1.6, 0.12);
        this.tone('sine', 494, 494, 1.6, 0.1, 0.25);
        this.tone('sine', 587, 587, 1.8, 0.1, 0.5);
        break;
      case 'lost':
        this.tone('sawtooth', 196, 49, 2.2, 0.22);
        this.tone('sine', 98, 41, 2.4, 0.3, 0.2);
        break;
      case 'broken':
        this.noise('bandpass', 1600, 500, 0.3, 0.4, 0, 1.5);
        this.tone('square', 160, 60, 0.2, 0.2, 0.05);
        break;
      case 'bolt_slide':
        this.noise('bandpass', 1250, 480, .24, .07);
        break;
      case 'bolt_seat':
        this.noise('bandpass', 1900, 610, .055, .16);
        this.tone('triangle', 210, 113, .10, .10);
        break;
      case 'photo_dip':
        this.noise('lowpass', 850, 340, .19, .065);
        break;
      case 'photo_lift':
        this.noise('highpass', 530, 1100, .11, .035);
        this.tone('sine', 710, 420, .045, .045, .20);
        this.tone('sine', 800, 540, .035, .035, .37);
        break;
      case 'vhs_play':
        this.noise('bandpass', 1300, 430, .05, .09);
        this.tone('triangle', 95, 170, .3, .048, .045);
        break;
      case 'vhs_eject':
        this.tone('triangle', 170, 88, .22, .055);
        this.noise('bandpass', 1400, 410, .07, .12, .22);
        this.noise('lowpass', 1000, 310, .08, .10, .30);
        break;
      case 'car_latch':
      case 'car_door':
        this.tone('sine', 120, 50, 0.14, 0.4);
        this.noise('lowpass', 600, 200, 0.1, 0.3);
        break;
      case 'boot_open':
        this.tone('sine', 150, 62, 0.1, 0.3);
        this.noise('bandpass', 2100, 700, 0.06, 0.16);
        this.noise('bandpass', 620, 1150, 0.42, 0.05, 0.12, 3);
        break;
      case 'board_falls':
        this.tone('sine', 140, 58, 0.14, 0.32);
        for (const at of [0.02, 0.14, 0.25]) this.tone('square', 860 - 900 * at, 560, 0.12, 0.07, at);
        break;
      case 'chairs_fall':
        for (const at of [0, 0.12, 0.27, 0.4]) {
          this.noise('bandpass', 1700 - 1500 * at, 700, 0.14, 0.24, at, 2);
          this.tone('triangle', 520 - 300 * at, 380, 0.2, 0.08, at);
        }
        break;
      case 'cow_bolt':
        this.tone('sawtooth', 210, 120, 0.36, 0.14);
        for (const at of [0.42, 0.52, 0.72, 0.82, 1.02]) this.tone('sine', 95, 46, 0.09, 0.3 * (1.3 - at), at);
        break;
      case 'fuse_pop':
        this.noise('highpass', 3200, 1800, 0.05, 0.3);
        this.noise('bandpass', 5200, 2600, 0.22, 0.05, 0.05, 2);
        break;
      case 'owl_call':
        this.tone('sine', 485, 437, .34, .055);
        this.tone('sine', 447, 401, .54, .045, .38);
        break;
      case 'hedge_leaves':
        this.noise('bandpass', 1300, 2000, .24, .035);
        this.noise('bandpass', 1800, 920, .27, .025, .20);
        break;
      case 'hedge_twig':
        this.noise('bandpass', 2350, 750, .035, .075);
        this.noise('lowpass', 1450, 560, .048, .022, .095);
        break;
      case 'groan':
        this.tone('sawtooth', 95 + Math.random() * 30, 70, 0.9, 0.06);
        break;
      case 'signal_lost':
        this.noise('highpass', 3000, 1200, 0.9, 0.3);
        this.tone('sawtooth', 1400, 180, 0.5, 0.08);
        break;
      case 'step_grass':
        this.noise('bandpass', 1400 + Math.random() * 500, 600, 0.16, 0.14, 0, 0.9);
        break;
      case 'chew':
        for (let i = 0; i < 5; i++) this.noise('highpass', 3600, 3000, 0.03, 0.09, i * 0.09);
        break;
      case 'clap':
        this.noise('bandpass', 1900, 1500, 0.07, 0.6, 0, 1.2);
        break;
      case 'rabbit_bolt':
        for (let i = 0; i < 4; i++) this.noise('bandpass', 1500, 700, 0.09, 0.2 - i * 0.04, i * 0.12, 1);
        break;
      case 'rabbit_sting':
        this.tone('sawtooth', 1480, 1560, 1.1, 0.12);
        this.tone('sawtooth', 1568, 1500, 1.1, 0.1);
        this.tone('sine', 70, 34, 1.8, 0.4);
        break;
      case 'rabbit_screech':
        this.tone('sawtooth', 2100, 1300, 0.5, 0.14);
        this.noise('bandpass', 3200, 1800, 0.5, 0.2, 0, 3);
        break;
      case 'bite':
        this.noise('bandpass', 700, 250, 0.2, 0.5, 0, 1.4);
        this.tone('square', 150, 60, 0.14, 0.2);
        break;
      case 'scream':
      case 'pain':
        this.tone('sawtooth', 300, 190, name === 'scream' ? 0.7 : 0.4, 0.1);
        break;
      case 'yank':
        this.noise('bandpass', 900, 400, 0.14, 0.3, 0, 1.2);
        break;
      case 'fling':
        this.noise('bandpass', 1300, 300, 0.4, 0.35, 0, 1);
        this.tone('sine', 110, 50, 0.16, 0.3, 0.38);
        break;
      case 'rope_take':
        this.noise('bandpass', 800, 500, 0.3, 0.2, 0, 1.4);
        break;
      case 'tie':
        for (let i = 0; i < 6; i++) this.noise('bandpass', 500 + i * 60, 420 + i * 60, 0.22, 0.14, i * 0.33, 4);
        break;
      case 'saw_take':
        this.tone('triangle', 1700, 1500, 0.4, 0.08);
        this.noise('highpass', 2600, 2600, 0.15, 0.14);
        break;
      case 'saw':
        this.noise('bandpass', 1100, 700, 0.3, 0.4, 0, 2.5);
        break;
      case 'heartbeat':
        this.tone('sine', 62, 40, 0.14, 0.5);
        this.tone('sine', 56, 36, 0.16, 0.36, 0.2);
        break;
      case 'splice':
        for (let i = 0; i < 4; i++) this.noise('highpass', 3200, 2800, 0.05, 0.1, i * 0.4);
        this.tone('square', 880, 880, 0.1, 0.07, 2);
        break;
      case 'body_fall':
        this.tone('sine', 90, 38, 0.3, 0.45);
        this.noise('lowpass', 500, 160, 0.5, 0.3, 0.1);
        break;
      case 'step_shed':
        this.noise('bandpass', 900 + Math.random() * 400, 500, 0.12, 0.14, 0, 0.9);
        break;
      case 'step_gravel':
        this.noise('lowpass', 790, 270, .075, .065);
        this.noise('highpass', 2600, 1100, .11, .045, .024);
        break;
      case 'yard_cat':
        this.tone('triangle', 420, 610, .12, .024);
        this.tone('triangle', 605, 448, .14, .022, .10);
        break;
      case 'cat_bonnet':
        this.noise('lowpass', 850, 260, .08, .035);
        this.tone('sine', 153, 110, .12, .025, .035);
        break;
      case 'well_plop':
        this.tone('sine', 440, 178, .11, .05);
        this.noise('bandpass', 2200, 750, .14, .022, .025);
        break;
      case 'shop_keys':
        this.tone('triangle', 2580, 2350, .08, .022);
        this.tone('sine', 1620, 1580, .12, .015, .08);
        break;
      case 'dawn_swallows':
        this.tone('sine', 2450, 3300, .105, .028);
        this.tone('sine', 3000, 2600, .09, .024, .16);
        this.tone('sine', 2340, 2890, .13, .015, .88);
        break;
      case 'alarm_clock':
        // Spring hammer alternating between two small, slightly mismatched bells.
        for (let i = 0; i < 9; i++) {
          const at = i * .058;
          const pitch = i % 2 ? 1970 : 1770;
          this.tone('sine', pitch, pitch * .996, .19, .013, at);
          this.tone('sine', pitch * 2.67, pitch * 2.65, .072, .004, at);
          this.noise('bandpass', 2400, 1700, .018, .014, at);
        }
        break;
      case 'village_bell':
        this.tone('sine', 348, 345, 1.4, .04);
        this.tone('sine', 829, 822, .87, .022);
        break;
      case 'chain':
        for (let i = 0; i < 6; i++) this.tone('triangle', 1800 + Math.random() * 900, 1500, 0.05, 0.05, i * 0.09);
        break;
      case 'snarl':
        this.tone('sawtooth', 110 + Math.random() * 30, 80, 0.7, 0.1);
        this.noise('bandpass', 700, 400, 0.6, 0.12, 0, 1.5);
        break;
      case 'chain_snap':
        this.tone('square', 1400, 600, 0.12, 0.12);
        this.noise('bandpass', 2600, 1200, 0.2, 0.3, 0, 2);
        this.tone('sawtooth', 120, 70, 0.4, 0.1, 0.05);
        break;
      case 'zap':
        // Buzz and spit, faded in and out like everything else: it is cut by fadeOut when let go.
        this.tone('sawtooth', 100, 100, 1.4, 0.07);
        for (let i = 0; i < 7; i++) this.noise('highpass', 4000, 2500, 0.05, 0.16, i * 0.19, 2);
        break;
      case 'cry':
        this.tone('sawtooth', 260, 170, 1.1, 0.06);
        break;
      case 'pour':
        this.noise('bandpass', 1800, 1300, 1.1, 0.12, 0, 1.4);
        break;
      case 'gulp':
        for (let i = 0; i < 3; i++) this.tone('sine', 220, 120, 0.12, 0.18, i * 0.38);
        break;
      case 'baker_bowl_slide':
        this.noise('bandpass', 760, 410, .35, .056, 0, 2);
        this.tone('triangle', 340, 240, .075, .025, .32);
        break;
      case 'camper_zip':
        this.noise('bandpass', 1100, 2800, .16, .078, 0, 2);
        this.noise('bandpass', 2100, 900, .38, .09, .44, 2);
        this.tone('triangle', 1750, 1250, .045, .028, .82);
        break;
      case 'camper_breath':
        this.noise('lowpass', 1300, 760, .19, .06);
        this.noise('lowpass', 850, 1300, .24, .047, .27);
        break;
      case 'camper_inside_knock':
        this.tone('sine', 138, 62, .22, .26);
        this.noise('lowpass', 650, 175, .16, .16);
        break;
      case 'letter_fold':
        this.noise('highpass', 2300, 4000, .16, .044);
        this.noise('bandpass', 2800, 900, .24, .049, .16, 2);
        break;
      case 'crossbow_shot':
        this.tone('triangle', 190, 70, .16, .12);
        this.noise('bandpass', 900, 300, .09, .08, 0, 2);
        break;
      case 'bolt_hit':
        this.tone('sine', 120, 55, .14, .16);
        this.noise('lowpass', 700, 200, .1, .1);
        break;
      case 'crossbow_cock':
      case 'crossbow_cock_one_arm': {
        const latch = name === 'crossbow_cock' ? 1.38 : 2.97;
        this.noise('bandpass', 600, 1300, latch - .2, .025, .1, 3);
        this.tone('square', 2400, 1800, .03, .05, latch);
        break;
      }
      case 'shutter_open':
        for (let i = 0; i < 2; i++) this.noise('bandpass', 2600, 3400, .4, .03, .3 + i * 1.1, 6);
        break;
      case 'shutter_close':
        this.tone('sine', 140, 70, .12, .12);
        for (let i = 0; i < 4; i++) this.tone('triangle', 520, 300, .05, .06, .7 + i * .45);
        break;
      case 'seal_break':
        this.noise('highpass', 3000, 4200, .05, .06);
        this.noise('bandpass', 2400, 1100, .35, .05, .5, 1.5);
        break;
      case 'crossbow_lift':
        this.noise('bandpass', 2200, 900, .5, .03);
        this.tone('sine', 150, 90, .12, .05, .5);
        break;
      case 'flour':
      case 'knead':
        for (let i = 0; i < 3; i++) this.noise('lowpass', 700, 300, 0.2, 0.14, i * (name === 'knead' ? 0.5 : 0.22));
        break;
      case 'clamp':
        this.tone('square', 2200, 1600, 0.04, 0.12);
        this.tone('square', 2100, 1500, 0.04, 0.12, 0.2);
        break;
      case 'unlock':
        this.tone('triangle', 1600, 1300, 0.06, 0.12);
        this.tone('square', 900, 500, 0.08, 0.12, 0.25);
        for (let i = 0; i < 5; i++) this.tone('triangle', 1400 + Math.random() * 700, 1100, 0.06, 0.05, 0.5 + i * 0.1);
        break;
      case 'stamp':
        this.noise('bandpass', 2400, 780, .045, .18);
        this.tone('triangle', 235, 82, .075, .23);
        this.noise('lowpass', 1100, 290, .065, .18, .012);
        break;
      case 'thud':
        this.tone('sine', 80, 40, 0.3, 0.4);
        this.noise('lowpass', 400, 140, 0.4, 0.25, 0.08);
        break;
      case 'devour':
        for (let i = 0; i < 5; i++) this.noise('bandpass', 500 + Math.random() * 500, 240, 0.3, 0.3, i * 0.4, 1.4);
        break;
      case 'shed_door':
        this.tone('sine', 110, 46, 0.2, 0.5);
        this.noise('lowpass', 900, 260, 0.3, 0.4, 0.05);
        break;
      case 'shed_latch':
        // A small iron latch falling into its keeper: one click, and the ring the iron keeps.
        this.noise('bandpass', 3400, 2200, 0.035, 0.2, 0, 2.4);
        this.tone('triangle', 1900, 1500, 0.05, 0.1);
        this.tone('sine', 640, 560, 0.16, 0.05, 0.015);
        break;
      case 'amp_on':
        this.tone('sawtooth', 50, 100, 1.2, 0.08);
        this.tone('sine', 1800, 2600, 0.5, 0.05, 1.1);
        break;
      case 'mower_start':
        for (let i = 0; i < 3; i++) this.tone('sawtooth', 70, 150, 0.5, 0.14, 0.4 + i * 0.6);
        break;
      case 'chord':
      case 'chug': {
        // A fifth, square and loud: a power chord in spirit.
        const root = 82.4 * rate;
        const length = name === 'chord' ? 0.9 : 0.16;
        this.tone('sawtooth', root, root, length, 0.16);
        this.tone('sawtooth', root * 1.5, root * 1.5, length, 0.12);
        this.tone('square', root * 2, root * 2, length, 0.06);
        break;
      }
      case 'scratch':
        this.noise('bandpass', 2400, 1800, 0.06, 0.3, 0, 1.6);
        break;
      case 'blast':
        this.tone('sine', 90, 30, 0.6, 0.5);
        this.noise('lowpass', 1400, 200, 0.5, 0.4);
        break;
      case 'horde':
        for (let i = 0; i < 7; i++) this.tone('sawtooth', 80 + Math.random() * 50, 60, 1.6, 0.05, i * 0.4);
        break;
      case 'amp_die':
        this.tone('sine', 2400, 180, 1.8, 0.1);
        this.noise('highpass', 3000, 3000, 0.08, 0.3, 1.9);
        break;
      case 'radio_static':
        this.noise('bandpass', 2000, 1600, 0.5, 0.25, 0, 0.5);
        break;
      case 'radio_knob':
        for (let i = 0; i < 3; i++) this.noise('highpass', 3500, 3500, 0.02, 0.18, i * 0.07, 2);
        break;
      case 'radio_ptt':
        this.tone('square', 900, 700, 0.03, 0.08);
        this.noise('bandpass', 2400, 2000, 0.05, 0.12, 0.02, 1);
        break;
      case 'radio_squelch':
        this.noise('bandpass', 2600, 1400, 0.22, 0.28, 0, 0.7);
        this.tone('square', 700, 500, 0.03, 0.06, 0.22);
        break;
      case 'radio_off':
        this.tone('square', 300, 200, 0.04, 0.12);
        this.tone('sine', 1800, 120, 1.2, 0.06, 0.04);
        this.noise('bandpass', 1800, 300, 0.8, 0.18, 0.04, 0.6);
        break;
      case 'relay_switch':
        this.tone('square', 260, 180, 0.05, 0.12);
        this.noise('bandpass', 1600, 900, 0.06, 0.14, 0.01, 2);
        break;
      case 'relay_spring':
        this.noise('bandpass', 1300, 900, 0.04, 0.08);
        this.tone('square', 220, 160, 0.05, 0.1, 0.12);
        this.tone('sine', 1900, 1500, 0.12, 0.03, 0.13);
        break;
      case 'relay_power':
        this.tone('triangle', 60, 100, 1.6, 0.05);
        this.tone('sine', 400, 1600, 1.4, 0.015, 0.2);
        break;
      case 'relay_carrier':
        this.tone('sine', 2200, 60, 0.7, 0.04);
        this.noise('bandpass', 2400, 1800, 0.6, 0.05, 0.7, 0.7);
        break;
    }
  }

  // ───────────────────────────── Ambience ─────────────────────────────

  /** The woods fall quiet on the first sight of a neighbour. Only this
   * particular bed dips. The camera, traps, radio and speech stay clear. */
  hushWoods(): void {
    if (this.ambienceKind !== 'night' || !this.bed || !this.ctx) return;
    const gain = this.bed.group.gain, t = this.ctx.currentTime;
    const level = gain.value;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(level, t);
    gain.linearRampToValueAtTime(.055, t + .18);
    gain.setTargetAtTime(1, t + 1.65, .6);
  }

  /** Gravel and air recede with wheel speed. The engine is a separate cue. */
  roadNoise(speedFraction: number): void {
    if (this.ambienceKind !== 'car' || !this.bed || !this.ctx) return;
    this.bed.group.gain.setTargetAtTime(.14 + .86 * speedFraction, this.ctx.currentTime, .085);
  }

  /** Switches the background bed. The old one fades out while the new one fades in over `fadeIn` seconds. */
  setAmbience(kind: Ambience, fadeIn = BED_FADE_IN): void {
    if (kind === this.ambienceKind) return;
    this.ambienceKind = kind;
    this.retireBed();
    this.loopToken++;
    if (this.birdTimer !== null) {
      window.clearInterval(this.birdTimer);
      this.birdTimer = null;
    }
    if (!this.ctx || !this.master || !this.noiseBuffer || kind === 'none') return;

    const group = this.ctx.createGain();
    group.gain.setValueAtTime(0, this.ctx.currentTime);
    group.gain.linearRampToValueAtTime(1, this.ctx.currentTime + fadeIn);
    const current: Bed = { group, nodes: [] };
    this.bed = current;

    const recorded = this.samples.get(`amb_${kind}`);
    if (recorded?.buffer && this.bedBus) {
      group.connect(this.bedBus);
      this.startLoop(recorded.buffer, recorded.entry.gain, this.loopToken, current);
      return;
    }
    group.connect(this.master);

    const bed = (frequency: number, gain: number, lfoRate: number): void => {
      if (!this.ctx || !this.noiseBuffer) return;
      const source = this.ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = frequency;
      const amp = this.ctx.createGain();
      amp.gain.value = gain;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = lfoRate;
      const depth = this.ctx.createGain();
      depth.gain.value = frequency * 0.45;
      lfo.connect(depth).connect(filter.frequency);
      source.connect(filter).connect(amp).connect(group);
      source.start();
      lfo.start();
      current.nodes.push(source, lfo, amp, filter, depth);
    };

    if (kind === 'room') {
      bed(220, 0.05, 0.07);
      const hum = this.ctx.createOscillator();
      hum.frequency.value = 100;
      const amp = this.ctx.createGain();
      amp.gain.value = 0.012;
      hum.connect(amp).connect(group);
      hum.start();
      current.nodes.push(hum, amp);
    } else if (kind === 'day') {
      bed(700, 0.035, 0.11);
      this.birdTimer = window.setInterval(() => {
        if (!this.enabled || Math.random() > 0.55) return;
        const base = 2200 + Math.random() * 1600;
        this.tone('sine', base, base * 1.25, 0.09, 0.03);
        this.tone('sine', base * 1.2, base * 0.95, 0.11, 0.03, 0.12);
      }, 1700);
    } else if (kind === 'night') {
      bed(320, 0.09, 0.05);
      bed(1200, 0.012, 0.13);
    } else if (kind === 'car') {
      bed(160, 0.12, 0.9);
    }
  }

  /**
   * Loops a recorded bed by overlapping each pass with the next: MP3 padding makes a plain
   * `loop = true` click, a cross-fade does not. Stops when `token` is no longer current.
   */
  /** Fades the current bed out, then stops and disconnects everything it was made of. */
  private retireBed(): void {
    const bed = this.bed;
    this.bed = null;
    if (!bed || !this.ctx) return;
    const t = this.ctx.currentTime;
    bed.group.gain.cancelScheduledValues(t);
    bed.group.gain.setValueAtTime(bed.group.gain.value, t);
    bed.group.gain.linearRampToValueAtTime(0, t + BED_FADE_OUT);
    window.setTimeout(() => {
      for (const node of bed.nodes) {
        try {
          (node as AudioScheduledSourceNode).stop?.();
          node.disconnect();
        } catch {
          // Already stopped.
        }
      }
      bed.group.disconnect();
    }, BED_FADE_OUT * 1000 + 80);
  }

  private startLoop(buffer: AudioBuffer, gain: number, token: number, bed: Bed, first = true): void {
    if (!this.ctx || token !== this.loopToken) return;
    const fade = Math.min(LOOP_CROSSFADE, buffer.duration / 4);
    const t = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    // The first pass starts at full level: the bed's group gain is what fades it in.
    amp.gain.linearRampToValueAtTime(gain, t + (first ? 0.02 : fade));
    amp.gain.setValueAtTime(gain, t + buffer.duration - fade);
    amp.gain.linearRampToValueAtTime(0, t + buffer.duration);
    source.connect(amp).connect(bed.group);
    source.start(t);
    bed.nodes.push(source, amp);
    // Passes that have played out are finished and silent: keep only the last three.
    if (bed.nodes.length > 6) bed.nodes.splice(0, 2);
    window.setTimeout(() => this.startLoop(buffer, gain, token, bed, false), (buffer.duration - fade) * 1000);
  }
}

export const audio = new AudioEngine();
