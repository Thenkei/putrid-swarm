import { remembers } from '../core/band';
import { HUD_FACE } from '../render/hud-face';
import { drawRig, prepareBand } from '../render/band-show';
import { BandCredits } from './band-credits';
import { danceCoda } from './dance-ticket';
import duo from '../assets/band-duo.mp3';
import solo from '../assets/band-solo.mp3';
import { discover } from './scene-evidence';
import { chapterLook } from './chapter-look';
// The end of a run: every run ends with the village in the garden.
//
// A lost house is brief, whichever night it fell: the control room door gives way. Only the seventh
// dawn, when they do not leave, goes out through the shed: a ride-on mower with a blade on the front
// and two amplifier stacks on the back, and the keyboard played like a guitar: a top-row key holds a
// chord, Space hits the strings. core/finale.ts holds the song, its chart and what a strum is worth;
// nothing played here changes how it ends. What it was worth is handed to the end screen, which is
// the last picture of this scene held still.

import { endingsOf, FINAL_CHORD, FINALE, giveWholeSong, GUITAR, JAM, JAM_MODES, SONG, chartOf, chordRate, chordsOf, fallenHouseOf, finaleOf, helpedOf, keptOnLeaving, leftBeforeSong, letGo, mayorAtDawn, songStarted, recordMode, sectionAt, settle, startJam, strum, toSemiquaver, type FinaleKind, type Helped, type Jam, type JamMode, type LeftStage, type MayorAtDawn, type Note, type Verdict } from '../core/finale';
import { hasLeftArm } from '../core/orchard';
import { fallenDeskArm, fallenDeskPicture, type Picture } from '../core/pictures';
import { epicFlag } from '../core/epics';
import { guestOf, shedAtFinale } from '../core/radio';
import type { GameState } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { sprite, warmArt } from '../engine/assets';
import { artOf } from '../render/art-sets';
import { audio } from '../engine/audio';
import { Decks } from '../engine/deck';
import { el, putAway } from '../engine/dom';
import { S, fmt, line } from '../engine/i18n';
import { archiveReplay } from '../engine/replays';
import { keepJam, rememberEndings } from '../engine/progress';
import { hush, say } from '../engine/voice';
import { drawMobStride } from '../render/infected';
import { fallCel, mobFallAssetKey, mobFallLayout } from '../render/mob-falls';
import { drawStrummingRider, riderFrame, strokeAt, STRUM, type Stroke } from '../render/finale-strum';
import { calmMotion } from '../render/lighting';
import { drawFinaleLetter, LETTER, prepareFinaleLetter } from '../render/finale-letter';
import { CHAIR, drawRush, prepareRush } from '../render/finale-desk';
import { clearLectern, drawDawnCrowd, drawLaneHouse, drawVillage, drawWatchingWindow, prepareFinaleDawn } from '../render/finale-dawn';
import { Atmosphere, drawArm } from './atmosphere';
import { TRAP_KEY_CODES, physicalRow as trapKeyLabels } from '../engine/keys';
import { warmWatchRoom } from '../render/refuge';
import { drawWhip, whipIn, whipOut } from '../render/whip';
import { drawControlRoom, drawPlate, plateArt } from './common';
import type { EndOptions } from './end';
import { goEnd } from './flow';
import { PauseMenu } from './pause';

type Stage = 'dawn' | 'fall' | 'devoured' | 'letter' | 'shed' | 'practice' | 'jam' | 'swarm';
type JamCue = 'vo_finale_shed_dawn' | 'vo_finale_one_arm' | 'vo_finale_go';

const SECONDS: Readonly<Record<Exclude<Stage, 'jam' | 'practice'>, number>> = { dawn: 10.4, fall: 3, devoured: 5.6, letter: LETTER.end, shed: 9, swarm: 9 };
/** When the last picture of a lost night starts going to black, and how long it takes. The mention of the way on goes with it (styles.css). */
const DEVOURED_DARK = { at: 3.6, seconds: 1.6 } as const;
/** The seventh dawn: the quiet picture, then the same picture with everyone in it. */
const DAWN = { reveal: 4.4, dissolve: 1.8, line: 6.4 } as const;
/** In the shed: the amplifiers are switched on, then the engine catches. */
const SHED = { amp: 1.6, engine: 3.4 } as const;

export interface FinaleOptions {
  /** Straight back to the shed, from the end screen: the song again, for the record. */
  readonly encore?: boolean;
}

/** Where things are on the jam screen. */
const GROUND = 640;
const MOWER = { x: 300, height: 318 } as const;
const BLADE_X = 488;
const LANE = { y: 112, hitX: 236 } as const;
const MODE_KEY = 'putrid-swarm.jam';

/** The way the song was last played; the gentle one the first time. */
function storedMode(): JamMode {
  try {
    const stored = localStorage.getItem(MODE_KEY);
    return JAM_MODES.find((mode) => mode === stored) ?? 'soft';
  } catch {
    return 'soft';
  }
}
const CHORD_COLORS = ['#f2a531', '#dc4330', '#a3cf5c', '#7fc4b8', '#c58be0', '#fff1c9'] as const;
const SCROLL = 430;
/** The cut between two pictures is a turn of the head: this long on each side of it. */
const WHIP = 0.2;
/** The infected arms that come into the picture at the desk: where the fingers end up, from which side, when. */
const GRABS = [
  { key: 'finale_hands_a', tip: { x: 430, y: 380 }, lean: 0.34, at: 1.0 },
  { key: 'finale_hands_b', tip: { x: 900, y: 350 }, lean: -0.38, at: 1.5 },
  { key: 'finale_hands_c', tip: { x: 660, y: 470 }, lean: 0.04, at: 2.0 },
] as const;
const GRAVITY = 1500;

const WALKERS = [
  { type: 'shambler', height: 128, speed: 150, weight: 6 },
  { type: 'runner', height: 124, speed: 250, weight: 3 },
  { type: 'dog', height: 74, speed: 300, weight: 2 },
  { type: 'brute', height: 168, speed: 120, weight: 1 },
] as const;
const WALK_CYCLE = ['a', 'p', 'b', 'p'] as const;

interface Walker {
  readonly kind: (typeof WALKERS)[number];
  x: number;
  readonly groundY: number;
  phase: number;
  /** Null while on its feet; once hit it is a thing in the air. */
  thrown: { y: number; vx: number; vy: number; spin: number; angle: number; age: number } | null;
}

interface Ring {
  readonly x: number;
  readonly y: number;
  readonly color: string;
  readonly reach: number;
  age: number;
}

/** A note let go by, from where it was when it could no longer be played. */
interface Fallen {
  readonly note: Note;
  readonly x: number;
  age: number;
}
/** Seconds it takes to go: its colour first, then its place on the lane. */
const FALL_LIFE = .5;
/**
 * The strings under a note let go by: the deadened strum of the bank, far under the song and never twice running at
 * one pitch. While nothing is played it fades out: whoever puts the guitar down to listen is left with the song.
 */
const DAMPED = { rates: [.7, .76, .83, .9], volumes: [.15, .1, .06] } as const;
const damped = new Decks<number>();

interface Pop {
  readonly text: string;
  readonly color: string;
  age: number;
}

/** Of the spin a blow gives a body, what a painted fall shows: the drawings do most of the tumbling. */
const PAINTED_SPIN = 0.3;

/**
 * A walker in the air, at (0, 0): its painted fall (the struck painting, the reel, the crumple, the limp body,
 * tools/mob-falls.py) played from the blow, turning a little about its middle. False without that atlas.
 */
function drawThrown(ctx: CanvasRenderingContext2D, type: Walker['kind']['type'], thrown: NonNullable<Walker['thrown']>, standing: number): boolean {
  const atlas = sprite(mobFallAssetKey(type));
  const { cellWidth: sw, cellHeight: sh, frames } = mobFallLayout;
  if (!atlas || atlas.img.width !== frames * sw) return false;
  // Reduced motion keeps the struck painting, turned no further than it was thrown.
  const still = calmMotion();
  const frame = still ? 0 : fallCel(type, true, thrown.age)?.frame ?? frames - 1;
  // The cels are drawn as the yard draws them: twice the standing height wide, feet on the bottom edge.
  const w = 2 * standing;
  const h = (w * sh) / sw;
  ctx.translate(0, -h / 2);
  if (!still) ctx.rotate(thrown.angle * PAINTED_SPIN);
  ctx.drawImage(atlas.img, frame * sw, 0, sw, sh, -w / 2, -h / 2, w, h);
  return true;
}

const CENTRE = { x: STAGE_W / 2, y: STAGE_H / 2 } as const;
const POP_LIFE = 1.4;
/** The horde picture the song ends on, and how dark it ends: the end screen takes it up from there. */
export const SWARMED = { plate: 'plate_finale_swarmed_dawn', veil: 0.6, zoom: (t: number): number => 1.03 + t * 0.012 } as const;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export class FinaleScene implements Scene {
  private readonly kind: FinaleKind;
  private readonly oneArmed: boolean;
  /** Who comes through the door depends on the night: nobody who was still alive that day. */
  private readonly deskPlate: Picture;
  /** And whose sleeves reach in after them: the same rule, arm by arm. */
  private readonly grabs: readonly { key: string; tip: { x: number; y: number }; lean: number; at: number }[];
  private readonly carriesLetter: boolean;
  /** What the seventh dawn shows of la Maire, and of those Hugo helped: null and nobody when the house fell. */
  private readonly mayor: MayorAtDawn | null;
  private readonly helped: readonly Helped[];
  private stage: Stage = 'fall';
  private opening?: ReturnType<typeof chapterLook>;
  /** How long the shed had been looked at when the guitar was picked up: its picture goes on from there. */
  private shedSeconds: number = SECONDS.shed;
  private time = 0;
  private stageTime = 0;
  private left = false;
  private shake = 0;
  private red = 0;
  private readonly queue: { at: number; run: () => void }[] = [];
  /** Embers, dust, smoke and whatever the blade throws up. */
  private readonly atmo = new Atmosphere({ embers: 30, motes: 16 });
  private flicker = 0;
  private smokeDue = 0;

  // The jam.
  private mode: JamMode = storedMode();
  private chart: readonly Note[] = chartOf(this.mode);
  private readonly modeEls = new Map<JamMode, HTMLElement>();
  private jam: Jam = startJam();
  /** Seconds since the song was started, off the wall clock: a slow frame must not put the notes late. */
  private clock = 0;
  private startedAt = 0;
  private pausedAt: number | null = null;
  private helpAt: number | null = null;
  private labelsChanged = false;
  private cue: { id: JamCue; until: number } | null = null;
  private drift = 0;
  /** Chord keys held, oldest first: the last one pressed is the one that sounds. */
  private readonly chords: number[] = [];
  private readonly walkers: Walker[] = [];
  private readonly rings: Ring[] = [];
  private readonly pops: Pop[] = [];
  private readonly fallen: Fallen[] = [];
  /** Notes let go by since the strings were last hit. */
  private unplayed = 0;
  private spawnDue = 0;
  private passive = 0;
  private scroll = 0;
  private punch = 0;
  private lastStroke = -Infinity;
  /** The rider's last stroke on the strings, in beats of the song: his picking hand follows the player's. */
  private stroke: Stroke | null = null;
  private flash = 0;
  private playedOut = false;
  private band?: ReturnType<typeof prepareBand>;
  private saluted = false;
  private tapePlayed = false;
  /** Every way the song was played this time: switching halfway decides which record it counts for. */
  private readonly played = new Set<JamMode>();
  /** What goes on to the end screen. */
  private ending: EndOptions = {};
  /** The section of the song last seen, and whether the last chord has been announced. */
  private section: string | null = null;
  private warned = false;

  private root!: HTMLElement;
  private readonly overlay = el('div', { class: 'finale-overlay' });
  private pauseMenu!: PauseMenu;
  private countEl!: HTMLElement;
  private scoreEl!: HTMLElement;
  private replyEl!: HTMLElement;
  private replyUntil = 0;
  private comboEl!: HTMLElement;
  private outEl!: HTMLButtonElement;
  private hintEl!: HTMLElement;
  private readonly keyEls: HTMLElement[] = [];
  private spaceEl!: HTMLElement;

  constructor(
    private readonly app: App,
    private readonly options: FinaleOptions = {},
  ) {
    const state = this.state;
    // A run that is not over has no business here; it is shown the short way out.
    this.kind = finaleOf(state) ?? 'desk';
    this.oneArmed = !hasLeftArm(state);
    const fellOn = fallenHouseOf(state).night;
    this.deskPlate = fallenDeskPicture(fellOn);
    this.grabs = GRABS.map((grab) => ({ ...grab, key: fallenDeskArm(grab.key, fellOn) }));
    this.carriesLetter = this.kind === 'dawn' && !options.encore && Boolean(epicFlag(state, 'readComplaint'));
    this.mayor = this.kind === 'dawn' ? mayorAtDawn(state) : null;
    this.helped = this.kind === 'dawn' ? helpedOf(state) : [];
  }

  private get dawn(): boolean {
    return this.kind === 'dawn';
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('FinaleScene needs a finished game');
    return this.app.state;
  }

  private get now(): number {
    return this.clock + this.drift;
  }

  private get tally(): number {
    return this.jam.mown + this.passive;
  }

  async prepare(): Promise<void> {
    // A lost house begins at the desk; everything else about it, and the whole of the dawn, carries the word in its name.
    const first = this.dawn ? [] : [...plateArt('plate_control_room', this.oneArmed), ...plateArt(this.deskPlate)];
    await Promise.all([warmArt([...first, ...artOf('finale'), 'plate_victory']), !this.dawn && warmWatchRoom()]);
  }

  enter(): void {
    audio.setAmbience(this.dawn ? 'day' : 'night');
    audio.setMusic('none');
    if (this.carriesLetter) {
      prepareFinaleLetter();
      void audio.prepareSample('letter_fold');
      void audio.prepareSample('mower_start');
    }
    this.root = el('div', { class: 'finale' });
    this.root.tabIndex = -1;
    this.pauseMenu = new PauseMenu(this.app, this.overlay, this.root);
    this.app.ui.append(this.root, this.overlay);
    if (this.dawn) {
      prepareFinaleDawn();
      if (this.state.shed === 'chained') void audio.prepareSample('baker_bowl_slide');
      if (guestOf(this.state) === 'turned') void audio.prepareSample('camper_inside_knock');
      if (this.state.flags['fm:riff']) void audio.prepareSample('vo_fm_play');
      this.band = prepareBand(this.helped.includes('neighbour'));
      audio.prepareMusic(this.take);
      if (this.helped.includes('neighbour')) void audio.prepareSample('vo_band_count');
      if (remembers(this.state, 'mix')) void audio.prepareSample('vo_band_rehearse');
      this.go(this.options.encore ? 'shed' : 'dawn');
      return;
    }
    if (!calmMotion()) prepareRush(this.deskPlate);
    audio.play('breach');
    this.shake = 20;
    this.red = 0.8;
    this.after(0.5, () => audio.play('inside'));
    this.after(0.7, () => say('vo_finale_desk', { interrupt: true }));
    this.skipNote();
  }

  exit(): void {
    this.left = true;
    hush();
    audio.setMusic('none');
  }

  private after(seconds: number, run: () => void): void {
    this.queue.push({ at: this.time + seconds, run });
  }

  private skipButton(): HTMLButtonElement {
    const skip = el('button', { class: 'finale-skip finale-next', disabled: this.stageTime < .9, onClick: () => {
      if (this.pausedAt === null) this.advance();
    } }, [
      el('span', { class: 'jam-key-hint', text: S().finale.skip }),
      el('span', { class: 'jam-touch-hint', text: line('Passer', 'Skip') }),
    ]);
    if (skip.disabled) this.after(.9 - this.stageTime, () => { skip.disabled = false; });
    return skip;
  }

  private skipNote(): void {
    this.root.replaceChildren(this.skipButton());
  }

  // ───────────────────────────── Stages ─────────────────────────────

  private go(stage: Stage): void {
    this.stage = stage;
    this.stageTime = 0;
    this.queue.length = 0;
    const s = S();
    switch (stage) {
      case 'dawn': {
        // The quiet that winning used to be: its picture, its music, its line. Then they are all there.
        audio.setMusic('won');
        this.after(0.9, () => say('vo_won', { interrupt: true }));
        const card = (text: { title: string; sub: string }, when?: string, mayor?: string): HTMLElement =>
          el('div', { class: 'finale-title dawn' }, [when ? el('p', { class: 'finale-when', text: when }) : null, el('h1', { text: text.title }), el('p', { text: text.sub }), mayor ? el('p', { class: 'finale-mayor', text: mayor }) : null]);
        // The day and the hour of the complaint in the registered letter, before anyone is in the picture.
        // Her ending is said here, nothing being reported after her night: stopped, over the lectern in the grass; standing, once she is seen.
        this.root.replaceChildren(card(s.finale.calm, s.finale.calm.when, this.mayor === 'stopped' ? s.neighbor.mayor.defeated : undefined), this.skipButton());
        this.after(DAWN.reveal, () => {
          audio.setMusic('none');
          audio.play('groan');
          this.root.replaceChildren(card(s.finale.still, undefined, this.mayor === 'standing' ? s.finale.mayorStanding : undefined), this.skipButton());
        });
        this.after(DAWN.reveal + 0.9, () => audio.play('groan', 0.7));
        this.after(DAWN.line, () => say('vo_finale_dawn', { interrupt: true }));
        break;
      }
      case 'fall':
        break;
      case 'devoured':
        this.shake = 26;
        this.red = 1;
        audio.play('devour');
        this.after(0.3, () => audio.play('groan'));
        this.after(CHAIR, () => { this.shake = Math.max(this.shake, 15); });
        this.after(2.6, () => audio.play('lost'));
        this.skipNote();
        // The mention goes out with the picture, and is not left alone on the black.
        this.after(DEVOURED_DARK.at, () => this.root.querySelector('.finale-skip')?.classList.add('gone-dark'));
        this.ending = this.remember();
        break;
      case 'letter': {
        discover(this.app, 'sunday');
        hush();
        audio.setMusic('none');
        audio.play('shed_door');
        this.after(LETTER.fold, () => audio.play('letter_fold', .62));
        this.after(LETTER.turn, () => audio.play('mower_start'));
        this.skipNote();
        const insert = el('div', { class: 'finale-letter' });
        insert.setAttribute('role', 'img');
        insert.setAttribute('aria-label', line('Hugo relit « dimanche à 7 h 12 », glisse le recommandé sous la sangle et tourne la clé.', 'Hugo rereads “Sunday at 7:12”, slips the letter under the strap and turns the key.'));
        this.root.prepend(insert);
        if (document.hidden || !document.hasFocus()) this.pause(true);
        break;
      }
      case 'shed': {
        const occupants = shedAtFinale(this.state);
        audio.setMusic('none');
        if (!this.carriesLetter) audio.play('shed_door');
        this.shake = 10;
        // The camper who turned in there overnight: his one knock from inside, before Hugo says a word.
        if (guestOf(this.state) === 'turned') this.after(0.35, () => audio.play('camper_inside_knock'));
        if (this.state.shed === 'chained') this.after(0.1, () => audio.play('baker_bowl_slide', .6));
        this.after(0.9, () => this.speakCue('vo_finale_shed_dawn'));
        this.startRig(0);
        if (this.oneArmed) this.after(3.6, () => this.speakCue('vo_finale_one_arm'));
        this.modeEls.clear();
        this.root.replaceChildren(
          el('div', { class: 'finale-title' }, [
            el('h1', { text: s.finale.shed }),
            el('p', { text: s.finale.shedSub }),
            occupants ? el('p', { text: s.finale[occupants] }) : null,
          ]),
          // How to play it is chosen here, before the engine drowns everything out.
          el('div', { class: 'jam-modes' }, [
            el('span', { class: 'pick', text: s.finale.pick }),
            ...JAM_MODES.map((mode) => {
              const node = el('button', { class: 'jam-mode', onClick: () => this.pickMode(mode) }, [el('b', { text: s.finale.mode[mode].name }), el('small', { text: s.finale.mode[mode].note })]);
              this.modeEls.set(mode, node);
              return node;
            }),
          ]),
          el('button', { class: 'finale-skip jam-start', onClick: () => this.advance() }, [
            el('span', { class: 'jam-key-hint', text: s.finale.start }),
            el('span', { class: 'jam-touch-hint', text: s.finale.touchStart }),
          ]),
        );
        this.opening = chapterLook(this.app, 'finale');
        this.opening.layer.inert = true;
        this.root.append(this.opening.layer);
        this.pickMode(this.mode);
        if (document.hidden || !document.hasFocus()) this.pause(true);
        break;
      }
      case 'practice':
        this.startRig(this.shedSeconds);
        if (this.state.flags['fm:riff']) say('vo_fm_play', { interrupt: true, subtitle: false });
        this.buildPractice();
        this.root.focus();
        break;
      case 'jam':
        this.startJam();
        if (this.app.state && songStarted(this.app.state) !== this.app.state) {
          this.app.state = songStarted(this.app.state);
          this.app.save();
        }
        break;
      case 'swarm': {
        hush();
        audio.setMusic('none');
        audio.play('amp_die');
        audio.play('horde');
        this.shake = 14;
        const last = 'vo_finale_end_dawn';
        this.after(1.8, () => say(last, { subtitle: false }));
        this.keepSong();
        // No numbers here: the tally waits on the end screen, over this same picture.
        this.root.replaceChildren(
          el('div', { class: 'finale-swarm' }, [
            el('h1', { text: this.playedOut ? s.finale.swarmTitle : line('Le silence', 'Silence') }),
            el('p', { text: danceCoda(this.state, this.playedOut) ?? (this.playedOut ? s.finale.swarmFull : s.finale.swarmEarly) }),
            el('p', { class: 'quote', text: line(`« ${s.voice[last]} »`, `“${s.voice[last]}”`) }),
          ]),
          this.skipButton(),
        );
        break;
      }
    }
  }

  /** The amplifiers and the engine come on in their own time, whether or not he waits for them before trying his chord. */
  private startRig(since: number): void {
    if (since < SHED.amp) this.after(SHED.amp - since, () => audio.play('amp_on'));
    if (since < SHED.engine && !this.carriesLetter) this.after(SHED.engine - since, () => audio.play('mower_start'));
  }

  private get chordCount(): number {
    return chordsOf(this.mode);
  }

  /** Pixels a note travels per second: slower when it is given longer to cross the screen. */
  private get laneSpeed(): number {
    return (STAGE_W - LANE.hitX) / JAM[this.mode].lead;
  }

  private pickMode(mode: JamMode): void {
    this.mode = mode;
    for (const [id, node] of this.modeEls) {
      node.classList.toggle('on', id === mode);
      node.setAttribute('aria-pressed', String(id === mode));
    }
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      // Non-fatal: the choice simply will not be remembered.
    }
  }

  /** Counts the endings this last scene reached. Says whether its scene was seen for the first time. */
  private remember(): EndOptions {
    // The full song can add both the dawn and the last chord, or just the chord on an encore.
    const known = rememberEndings(endingsOf(this.kind, this.playedOut));
    if (this.dawn && !this.app.replaying) archiveReplay('finale',this.state);
    return known;
  }

  /** The song is over, one way or the other: weigh it against the record, and keep it for the end screen. */
  private keepSong(): void {
    const { score, best, perfect, good } = this.jam;
    const result = { mode: recordMode([...this.played]), mown: this.tally, score, best, perfect, hits: perfect + good, full: this.playedOut };
    this.ending = { song: { result, record: keepJam(result) }, ...this.remember() };
    if (this.playedOut && this.app.state && !this.app.replaying) {
      this.app.state = giveWholeSong(this.app.state);
      this.app.save();
    }
  }

  /** Changing one's mind mid-song: the other chart takes over from the next bar, the tally carries on. */
  private switchMode(): void {
    this.pickMode(this.mode === 'soft' ? 'hard' : 'soft');
    this.played.add(this.mode);
    this.chart = chartOf(this.mode);
    const resume = this.now + 60 / FINALE.bpm;
    const next = this.chart.findIndex((note) => note.time > resume);
    this.jam = { ...this.jam, next: next < 0 ? this.chart.length : next, combo: 0 };
    this.chords.length = 0;
    this.buildJamHud();
    const text = S().finale.mode[this.mode].name.toUpperCase();
    this.showReply(text);
  }

  /** The stage that follows the current one, or the end screen. */
  private advance(): void {
    if (this.left) return;
    switch (this.stage) {
      case 'dawn':
        this.go(this.carriesLetter ? 'letter' : 'shed');
        break;
      case 'fall':
        this.go('devoured');
        break;
      case 'letter':
        if (this.stageTime < LETTER.turn) audio.play('mower_start');
        this.go('shed');
        break;
      case 'shed':
        this.shedSeconds = this.stageTime;
        this.go('practice');
        break;
      case 'jam':
        this.go('swarm');
        break;
      case 'devoured':
      case 'swarm':
        this.left = true;
        const ending = { ...this.ending, ...(this.stage === 'swarm' && this.stageTime >= SECONDS.swarm && { swarmTime: this.stageTime }) };
        if (this.stage === 'swarm' && this.playedOut && !this.options.encore) {
          this.app.go(() => new BandCredits(this.app, this.state, () => goEnd(this.app, ending)));
        } else goEnd(this.app, ending);
        break;
    }
  }

  // ───────────────────────────── The jam ─────────────────────────────

  /** A stationary first chord. Only the song itself owns a clock, a score and a record. */
  private buildPractice(): void {
    const s = S().finale;
    const label = trapKeyLabels()[0]!;
    const pad = el('button', { text: label, onClick: () => this.playPractice() });
    pad.setAttribute('aria-label', fmt(s.playChord, { key: label }));
    this.spaceEl = el('kbd', { class: 'space', text: s.space });
    const panel = el('div', { class: 'jam-practice' }, [
      el('h2', { text: this.state.flags['fm:riff'] ? '96.7 FM · ' + S().voice.vo_fm_play : s.practice }),
      el('p', {}, [el('span', { class: 'jam-key-hint', text: fmt(s.practiceKey, { key: label, space: s.space }) }),
        el('span', { class: 'jam-touch-hint', text: s.practiceTap })]),
      el('div', { class: 'jam-keys' }, [pad, this.spaceEl]),
      el('div', { class: 'jam-rules' }, [
        el('b', { text: `${s.verdict.good} +${GUITAR.good}  ·  ${s.verdict.perfect} +${GUITAR.perfect}` }),
        el('span', { text: fmt(s.scoring, { streak: GUITAR.streak }) }),
      ]),
      el('button', { class: 'btn', text: s.pause, onClick: () => this.pause(false) }),
    ]);
    // Keys that change their names are written again where they are. Otherwise the panel comes in as the shed's title leaves.
    const shown = this.root.querySelector('.jam-practice');
    if (shown) shown.replaceWith(panel);
    else {
      for (const left of [...this.root.children] as HTMLElement[]) putAway(left);
      panel.classList.add('comes');
      this.root.append(panel);
    }
    this.spaceEl.classList.toggle('hit', this.chords.includes(0));
  }

  private playPractice(): void {
    if (this.stage !== 'practice' || this.pausedAt !== null) return;
    audio.play('chord', 1, chordRate(0, this.mode));
    this.chords.length = 0;
    this.go('jam');
  }

  /** The recording the guitar plays along to. */
  private get take(): string {
    return this.helped.includes('neighbour') ? duo : solo;
  }

  private startJam(): void {
    audio.setMusic('finale', this.take);
    this.speakCue('vo_finale_go');
    this.clock = 0;
    this.startedAt = performance.now();
    this.drift = 0;
    this.shake = 12;
    this.chart = chartOf(this.mode);
    this.jam = startJam();
    this.fallen.length = 0;
    this.unplayed = 0;
    this.stroke = null;
    this.played.clear();
    this.played.add(this.mode);
    this.buildJamHud();
    for (let i = 0; i < 26; i++) this.spawn(640 + Math.random() * 760);
  }

  /** The keys of the mode being played, the tally, and the ways out. */
  private buildJamHud(): void {
    const s = S();
    const labels = trapKeyLabels();
    this.keyEls.length = 0;
    const keys = Array.from({ length: this.chordCount }, (_, i) => {
      const label = labels[i] ?? '';
      const key = el('button', { text: label, style: { borderColor: CHORD_COLORS[i] ?? '#fff' } });
      key.setAttribute('aria-label', fmt(s.finale.playChord, { key: label }));
      // Strike on contact so the note lands on the beat even if the finger lingers.
      key.addEventListener('pointerdown', event => {
        if (event.button === 0) this.hitStrings(i);
      });
      key.addEventListener('click', event => {
        if (event.detail === 0) this.hitStrings(i);
      });
      this.keyEls.push(key);
      return key;
    });
    this.spaceEl = el('kbd', { class: 'space', text: s.finale.space });
    this.countEl = el('b', { text: String(this.tally) });
    this.scoreEl = el('b', { text: String(this.jam.score) });
    this.comboEl = el('b', { text: String(this.jam.combo) });
    this.replyEl = el('div', { class: 'jam-reply' });
    const meter = el('div', { class: 'jam-meter' }, [
      el('div', { class: 'jam-score' }, [s.finale.guitar, this.scoreEl]),
      this.replyEl,
      el('div', { class: 'jam-count' }, [this.countEl, s.finale.mown]),
      el('div', { class: 'jam-combo' }, [s.finale.combo, this.comboEl]),
    ]);
    this.hintEl = el('div', { class: 'jam-hint' }, [
      el('span', { class: 'jam-key-hint', text: fmt(s.finale.hint, { keys: labels.slice(0, this.chordCount).join(' '), space: s.finale.space }) }),
      el('span', { class: 'jam-touch-hint', text: s.finale.tapHint }),
    ]);
    const other = s.finale.mode[this.mode === 'soft' ? 'hard' : 'soft'].name;
    const swap = el('button', { class: 'jam-swap', onClick: () => this.switchMode() }, [el('kbd', { text: 'TAB' }), el('span', { text: fmt(s.finale.swap, { mode: other }) })]);
    this.outEl = el('button', { class: 'jam-out', disabled: this.now < FINALE.skipAfter, onClick: () => this.bowOut() }, [el('kbd', { text: s.finale.enter }), el('span', {}, [s.finale.out, el('small', { text: s.finale.outNote })])]);
    const actions = el('div', { class: 'jam-actions' }, [swap, this.outEl,
      el('button', { class: 'jam-pause', text: s.finale.pause, onClick: () => this.pause(false) }),
    ]);
    this.root.replaceChildren(
      el('div', { class: 'jam' }, [meter, el('div', { class: 'jam-keys' }, [...keys, this.spaceEl]), this.hintEl, actions]),
    );
  }

  /** Leaving before the end of the song, once it has been offered. */
  private bowOut(): void {
    if (this.stage === 'jam' && this.now >= FINALE.skipAfter) this.pause(false, true);
  }

  private spawn(x = STAGE_W + 40 + Math.random() * 160): void {
    const total = WALKERS.reduce((sum, w) => sum + w.weight, 0);
    let pick = Math.random() * total;
    const kind = WALKERS.find((w) => (pick -= w.weight) < 0) ?? WALKERS[0];
    this.walkers.push({ kind, x, groundY: GROUND - 40 + Math.random() * 112, phase: Math.random() * 4, thrown: null });
  }

  private throwWalker(walker: Walker, power: number): void {
    walker.thrown = { y: walker.groundY, vx: 160 + Math.random() * 420 * power, vy: -(420 + Math.random() * 520) * power, spin: (Math.random() * 2 - 1) * 14, angle: 0, age: 0 };
  }

  // One fixed readout for the most recent stroke, even in a run of quavers.
  private showReply(text: string, verdict?: Verdict): void {
    this.replyEl.textContent = text;
    this.replyEl.dataset.verdict = verdict ?? '';
    this.replyUntil = this.time + .75;
  }

  private updateMeter(): void {
    const set = (node: HTMLElement, value: number) => {
      if (node.textContent !== String(value)) node.textContent = String(value);
    };
    // A streak that breaks is seen to: its nought comes up out of the dark.
    if (this.jam.combo === 0 && this.comboEl.textContent !== '0') {
      this.comboEl.animate([{ opacity: .15, color: '#ffad95' }, { opacity: 1 }], { duration: 450, easing: 'ease-out' });
    }
    set(this.countEl, this.tally);
    set(this.scoreEl, this.jam.score);
    set(this.comboEl, this.jam.combo);
    if (this.time >= this.replyUntil && this.replyEl.textContent) this.replyEl.textContent = '';
  }

  /** The jam moves on, and the notes it let go of are seen to go. */
  private settleInto(jam: Jam): void {
    const gone = letGo(this.jam, jam, this.chart);
    this.jam = jam;
    if (gone.length === 0) return;
    for (const note of gone) this.fallen.push({ note, x: LANE.hitX + (note.time - this.now) * this.laneSpeed, age: 0 });
    const volume = DAMPED.volumes[this.unplayed];
    this.unplayed += gone.length;
    // Strings that have just been hit are still sounding: the wrong chord on this very note was its answer.
    if (volume === undefined || this.time - this.lastStroke < .3) return;
    this.after(toSemiquaver(this.now), () => audio.play('scratch', volume, damped.next('let go', DAMPED.rates)));
  }

  private hitStrings(chord = this.chords.at(-1) ?? null): void {
    const result = strum(this.jam, this.chart, this.now, chord, this.mode);
    const gained = result.jam.score - this.jam.score;
    this.lastStroke = this.time;
    this.settleInto(result.jam);
    this.unplayed = 0;
    this.updateMeter();
    const verdict = result.verdict;
    const text = S().finale.verdict[verdict];
    this.showReply(gained ? `${text} +${gained}` : text, verdict);
    this.stroke = strokeAt(this.stroke, (this.now - FINALE.offset) / (60 / FINALE.bpm));
    this.spaceEl.classList.add('hit');
    window.setTimeout(() => this.spaceEl.classList.remove('hit'), 90);

    if (chord === null) {
      audio.play('scratch');
      return;
    }
    const rate = chordRate(chord, this.mode);
    const color = CHORD_COLORS[chord] ?? '#fff';
    if (verdict === 'perfect' || verdict === 'good') audio.play('chord', verdict === 'perfect' ? 1 : 0.85, rate);
    else audio.play('chug', verdict === 'wrong' ? 0.7 : 0.9, rate);
    if (verdict === 'perfect' && this.jam.combo % GUITAR.streak === 0) audio.play('blast');

    // The amplifiers do the rest: the better the note, the further it carries.
    const reach = verdict === 'perfect' ? Math.min(620, 400 + this.jam.combo * 3) : verdict === 'good' ? 330 : 230;
    this.after(.075, () => this.pulseAmp(color, reach, verdict));
    this.after(.12, () => this.scatterCrowd(reach, verdict, result.mown));
  }

  private pulseAmp(color: string, reach: number, verdict: Verdict): void {
    this.rings.push({ x: MOWER.x - 60, y: GROUND - 150, color, reach, age: 0 });
    this.punch = verdict === 'perfect' ? 1 : 0.6;
    // The valves spit when they are pushed that hard.
    if (verdict === 'perfect') this.atmo.spray(MOWER.x - 120, GROUND - 290, 8, color, { angle: -Math.PI / 2, spread: 2, speed: 380, size: 2.6, gravity: 600, life: 0.6 });
    this.shake = Math.max(this.shake, verdict === 'perfect' ? 9 : 5);
    this.flash = verdict === 'perfect' ? 0.22 : 0.1;
  }

  private scatterCrowd(reach: number, verdict: Verdict, mown: number): void {
    // However good the note, there are always more of them than it knocks over.
    let toThrow = Math.min(mown, 7);
    for (const walker of [...this.walkers].sort((a, b) => a.x - b.x)) {
      if (toThrow <= 0) break;
      if (walker.thrown || walker.x > BLADE_X + reach) continue;
      this.throwWalker(walker, verdict === 'perfect' ? 1.25 : 1);
      toThrow--;
    }
  }

  private updateJam(dt: number): void {
    this.clock = (performance.now() - this.startedAt) / 1000;
    const heard = audio.musicTime();
    // The song is the clock when it can be heard; the scene's own clock otherwise, eased onto it.
    if (heard !== null && heard > 0.05) this.drift = lerp(this.drift, heard - this.clock, 0.08);
    const now = this.now;
    if (!this.saluted && now >= 6.35 && this.helped.includes('neighbour')) {
      this.saluted = true;
      say('vo_band_count', { interrupt: true });
    }
    if (!this.tapePlayed && now >= 38.53 && remembers(this.state, 'mix')) {
      this.tapePlayed = true;
      say('vo_band_rehearse', { interrupt: true });
    }
    this.settleInto(settle(this.jam, this.chart, now, this.mode));
    const progress = clamp01(now / FINALE.seconds);

    this.scroll += SCROLL * dt;
    this.punch = Math.max(0, this.punch - dt * 5);
    this.flash = Math.max(0, this.flash - dt * 1.4);

    // They keep coming, and more of them, whatever is played.
    this.spawnDue -= dt;
    while (this.spawnDue <= 0 && this.walkers.length < 170) {
      this.spawnDue += 1 / lerp(9, 30, progress);
      this.spawn();
    }
    if (this.spawnDue < 0) this.spawnDue = 0;
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const walker = this.walkers[i] as Walker;
      if (walker.thrown) {
        walker.thrown.y += walker.thrown.vy * dt + 0.5 * GRAVITY * dt * dt;
        walker.thrown.vy += GRAVITY * dt;
        walker.x += walker.thrown.vx * dt;
        walker.thrown.angle += walker.thrown.spin * dt;
        walker.thrown.age += dt;
        if (walker.thrown.y > STAGE_H + 220 || walker.x > STAGE_W + 300) this.walkers.splice(i, 1);
        continue;
      }
      walker.x -= (walker.kind.speed + SCROLL * 0.45) * dt;
      walker.phase += dt * (walker.kind.speed / 26);
      if (walker.x < BLADE_X) {
        // What the sound does not reach, the blade does.
        this.throwWalker(walker, 0.8);
        this.passive++;
        audio.play('kill', 0.5);
        this.atmo.spray(BLADE_X + 8, walker.groundY - 34, 5, '#55702a', { angle: -0.7, spread: 1.3, speed: 460, size: 3.4 });
        if (Math.random() < 0.4) this.atmo.spray(BLADE_X, walker.groundY - 10, 4, '#ffd27a', { angle: -0.4, spread: 1.6, speed: 620, size: 2, gravity: 800, life: 0.4 });
      }
    }
    // Exhaust behind, earth off the back wheel.
    if ((this.smokeDue -= dt) <= 0) {
      this.smokeDue = 0.11;
      this.atmo.puff(MOWER.x - 168, GROUND - 46, 34, 'rgba(190, 190, 196, 0.4)', -260, -40);
      this.atmo.spray(MOWER.x - 96, GROUND + 6, 2, '#4a3a22', { angle: Math.PI + 0.5, spread: 0.6, speed: 380, size: 3, life: 0.5 });
    }
    for (const ring of this.rings) ring.age += dt;
    for (let i = this.rings.length - 1; i >= 0; i--) if ((this.rings[i] as Ring).age > 0.5) this.rings.splice(i, 1);
    for (const note of this.fallen) note.age += dt;
    while (this.fallen[0] && this.fallen[0].age > FALL_LIFE) this.fallen.shift();
    for (const pop of this.pops) pop.age += dt;
    for (let i = this.pops.length - 1; i >= 0; i--) if ((this.pops[i] as Pop).age > POP_LIFE) this.pops.splice(i, 1);

    // HUD.
    this.updateMeter();
    const sounding = this.chords.at(-1);
    this.keyEls.forEach((key, i) => key.classList.toggle('held', i === sounding));
    this.outEl.classList.toggle('on', now >= FINALE.skipAfter);
    if (this.outEl.disabled && now >= FINALE.skipAfter) this.outEl.disabled = false;
    this.hintEl.classList.toggle('on', now < 14);
    this.markTheSong(now);

    // Once the last chord has rung out, the song is over.
    if (now >= SONG.finalChord.silence || (audio.musicEnded && now > FINALE.skipAfter)) {
      this.playedOut = true;
      this.go('swarm');
    }
  }

  /** What the song is doing, said once as it happens: the solo comes in, and the last chord is next. */
  private markTheSong(now: number): void {
    const s = S().finale;
    const section = sectionAt(now)?.kind ?? null;
    if (section !== this.section) {
      if (section === 'solo') {
        this.pops.push({ text: s.solo, color: '#fff1c9', age: 0 });
        this.flash = Math.max(this.flash, 0.3);
        this.shake = Math.max(this.shake, 10);
      }
      this.section = section;
    }
    const warn = FINAL_CHORD - 2 * (60 / FINALE.bpm);
    if (!this.warned && now >= warn) {
      this.warned = true;
      this.pops.push({ text: s.last, color: '#f2a531', age: 0 });
    }
  }

  // ───────────────────────────── Input ─────────────────────────────

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (this.pausedAt !== null) {
      if (code === 'Escape') {
        event.preventDefault();
        this.resume();
      }
      return;
    }
    if (this.stage === 'practice') {
      if (code === TRAP_KEY_CODES[0]) {
        event.preventDefault();
        if (!this.chords.includes(0)) this.chords.push(0);
        this.spaceEl.classList.add('hit');
      } else if (code === 'Space' && (this.chords.includes(0) || event.target === this.root)) {
        event.preventDefault();
        if (this.chords.includes(0)) this.playPractice();
      } else if (code === 'Escape') {
        event.preventDefault();
        this.pause(false);
      }
      return;
    }
    if (this.stage === 'letter' && (code === 'Escape' || code === 'KeyP')) {
      event.preventDefault();
      this.pause(false);
      return;
    }
    if (this.stage === 'jam') {
      if (code === 'Escape') {
        event.preventDefault();
        this.pause(false);
        return;
      }
      const chord = (TRAP_KEY_CODES as readonly string[]).indexOf(code);
      if (chord >= 0 && chord < this.chordCount) {
        event.preventDefault();
        if (!this.chords.includes(chord)) this.chords.push(chord);
        return;
      }
      if (code === 'Tab') {
        event.preventDefault();
        this.switchMode();
      } else if (code === 'Space') {
        event.preventDefault();
        this.hitStrings();
      } else if (code === 'Enter') {
        event.preventDefault();
        this.bowOut();
      }
      return;
    }
    if (this.stage === 'shed' && event.target instanceof HTMLButtonElement) {
      // Enter selects the focused mode. Space starts only once that mode is selected.
      if (code === 'Enter' || (code === 'Space' && event.target !== this.modeEls.get(this.mode))) return;
    }
    if (this.stage === 'shed' && (code === 'ArrowLeft' || code === 'ArrowRight')) {
      event.preventDefault();
      this.pickMode(this.mode === 'soft' ? 'hard' : 'soft');
      this.modeEls.get(this.mode)?.focus({ preventScroll: true });
      audio.play('click');
      return;
    }
    // The pictures can be cut short, once they have been seen for a moment.
    if ((code === 'Space' || code === 'Enter' || code === 'Escape') && this.stageTime > 0.9) {
      event.preventDefault();
      this.advance();
    }
  }

  onKeyUp(code: string): void {
    const chord = (TRAP_KEY_CODES as readonly string[]).indexOf(code);
    const held = this.chords.indexOf(chord);
    if (held >= 0) this.chords.splice(held, 1);
    if (this.stage === 'practice' && chord === 0) this.spaceEl.classList.remove('hit');
  }

  onBlur(): void {
    if (this.stage === 'jam' || this.stage === 'shed' || this.stage === 'practice' || this.stage === 'letter') this.pause(true);
  }

  // The song and its fallback clock advance independently of the scene loop.
  // Opening the guide over the pause menu must leave that pause in charge.
  onHelpOpen(): void {
    if (this.stage !== 'jam' || this.pausedAt !== null || this.left) return;
    this.helpAt = performance.now();
    audio.setMusicPaused(true);
  }

  onHelpClose(): void {
    if (this.helpAt === null) return;
    this.resumeSong(this.helpAt);
    this.helpAt = null;
  }

  private resumeSong(since: number): void {
    this.startedAt += performance.now() - since;
    audio.setMusicPaused(false);
  }

  private pause(auto: boolean, finishSong = false): void {
    if (this.left || this.pausedAt !== null) return;
    this.pausedAt = performance.now();
    this.chords.length = 0;
    if (this.stage === 'practice') this.spaceEl.classList.remove('hit');
    this.keyEls.forEach(key => key.classList.remove('held'));
    if (this.stage === 'jam') audio.setMusicPaused(true);
    hush();
    if (finishSong) {
      this.pauseMenu.open(() => this.resume(), () => {
        this.resume();
        this.go('swarm');
      }, false, line('Couper le moteur', 'Cut the engine'), {
        title: line('La main sur le contact', 'Hand on the ignition'),
        note: line('Il reste du morceau. Si tu tournes la clé maintenant, le riff s’arrête ici.', 'There’s music left. Turn the key now and this is where the riff ends.'),
        resume: line('Reprendre le riff', 'Keep playing'),
      });
      return;
    }
    this.pauseMenu.open(() => this.resume(), () => this.leave(), auto, S().finale.leaveSong);
  }

  /** Out through the pause menu. The run is over all the same: the end screen gets what was reached. */
  private leave(): void {
    const stage = this.stage as LeftStage;
    if (keptOnLeaving(stage).song) this.keepSong();
    else this.ending = this.remember();
    // The end text, even reopened later, must know whether the song was ever played.
    if (this.app.state && leftBeforeSong(this.app.state, stage, Boolean(this.options.encore)) !== this.app.state) {
      this.app.state = leftBeforeSong(this.app.state, stage, Boolean(this.options.encore));
      this.app.save();
    }
    this.left = true;
    goEnd(this.app, this.ending);
  }

  private speakCue(id: JamCue): void {
    const duration = say(id, { interrupt: true });
    this.cue = { id, until: this.time + duration };
  }

  private resume(): void {
    if (this.left || this.pausedAt === null) return;
    if (this.stage === 'jam') this.resumeSong(this.pausedAt);
    this.pausedAt = null;
    this.pauseMenu.close();
    if (this.cue && this.time < this.cue.until) this.speakCue(this.cue.id);
    if (this.stage === 'jam') {
      if (this.labelsChanged) this.buildJamHud();
      this.labelsChanged = false;
      this.root.focus();
    }
  }

  onKeyLabels(): void {
    if (this.stage === 'practice') { this.buildPractice(); return; }
    if (this.stage !== 'jam') return;
    if (this.pausedAt !== null) this.labelsChanged = true;
    else this.buildJamHud();
  }

  // ───────────────────────────── Loop ─────────────────────────────

  /** How long he has been in the shed, the first chord included. Null anywhere else. */
  private get shedTime(): number | null {
    if (this.stage === 'shed') return this.stageTime;
    return this.stage === 'practice' ? this.shedSeconds + this.stageTime : null;
  }

  update(dt: number): void {
    if (this.opening?.dialog.open) return;
    if (this.left || this.pausedAt !== null) return;
    this.time += dt;
    this.stageTime += dt;
    // The shed's inspection points refer to the wide shot, after the sticker insert.
    if (this.stage === 'shed' && this.opening?.layer.inert && this.stageTime >= 3.55)
      this.opening.layer.inert = false;
    this.shake = Math.max(0, this.shake - dt * 30);
    this.red = Math.max(0, this.red - dt * 0.9);
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const job = this.queue[i];
      if (job && job.at <= this.time) {
        this.queue.splice(i, 1);
        job.run();
      }
    }
    if (this.stage === 'jam') this.updateJam(dt);
    else if (this.stage !== 'practice' && this.stageTime >= SECONDS[this.stage]) this.advance();
    // The door goes on being hit while it holds.
    if (this.stage === 'fall' && Math.floor(this.stageTime / 0.55) !== Math.floor((this.stageTime - dt) / 0.55)) {
      audio.play('door');
      this.shake = Math.max(this.shake, 8);
      // Every blow brings dust down from the beams and makes the bulb dip.
      for (let i = 0; i < 4; i++) this.atmo.spray(120 + Math.random() * 1040, 20, 6, '#cdbf9f', { angle: Math.PI / 2, spread: 0.7, speed: 150, size: 2, gravity: 420, life: 1.5 });
      this.flicker = 0.3;
    }
    this.atmo.update(dt);
    this.flicker = Math.max(0, this.flicker - dt * 2.2);
    if (this.stage === 'devoured') {
      for (const grab of GRABS) {
        if (this.stageTime >= grab.at && this.stageTime - dt < grab.at) {
          this.shake = Math.max(this.shake, 16);
          this.red = Math.max(this.red, 0.7);
          audio.play('hit');
        }
      }
    }
    if (this.shedTime !== null && (this.carriesLetter || this.shedTime > 3.5)) {
      // The engine has caught: the whole shed shakes with it, and it smokes.
      this.shake = Math.max(this.shake, 2.5);
      if ((this.smokeDue -= dt) <= 0) {
        this.smokeDue = 0.16;
        this.atmo.puff(930 + Math.random() * 40, 560, 46, 'rgba(200, 200, 205, 0.45)', 60, -60);
      }
    }
    if (this.stage === 'swarm' && Math.random() < dt * 3) {
      this.atmo.spray(920, 250, 14, '#ffd27a', { angle: -Math.PI / 2, spread: 2.4, speed: 420, size: 2.4, gravity: 700, life: 0.9 });
      this.flicker = 0.25;
    }
  }

  // ───────────────────────────── Drawing ─────────────────────────────

  private veil(ctx: CanvasRenderingContext2D, color: string, alpha: number): void {
    if (alpha <= 0) return;
    ctx.globalAlpha = clamp01(alpha);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.globalAlpha = 1;
  }

  /**
   * The shed under its bulb and the lane painted at night, at seven in the morning: a warm sky laid over them
   * (soft light) and a rose haze lifting the shadows (screen). Blend modes, not filters.
   */
  private daybreak(ctx: CanvasRenderingContext2D, strength: number): void {
    ctx.save();
    ctx.globalAlpha = strength;
    ctx.globalCompositeOperation = 'soft-light';
    const sky = ctx.createLinearGradient(0, 0, 0, STAGE_H);
    sky.addColorStop(0, '#ffc98a');
    sky.addColorStop(0.55, '#f0a070');
    sky.addColorStop(1, '#8a6a58');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = strength * 0.28;
    const haze = ctx.createLinearGradient(0, 0, 0, STAGE_H);
    haze.addColorStop(0, '#ffb48c');
    haze.addColorStop(1, '#3a2a30');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.restore();
  }

  private drawJam(ctx: CanvasRenderingContext2D): void {
    const now = this.now;
    const beat = 60 / FINALE.bpm;

    // The lane, scrolled past: the picture and its mirror image, side by side for ever, each with its own house.
    const art = sprite('plate_finale_run');
    const scale = 1.08;
    const width = STAGE_W * scale;
    const height = width * (art ? art.h / art.w : 0.666);
    const top = STAGE_H - height;
    const offset = this.scroll % (width * 2);
    for (let tile = 0; tile < 3; tile++) {
      const x = tile * width - offset;
      if (x > STAGE_W || x + width < 0 || !art) continue;
      ctx.save();
      if (tile % 2 === 1) {
        ctx.translate(x + width, top);
        ctx.scale(-1, 1);
      } else ctx.translate(x, top);
      // Half a pixel over each neighbour, or the dark behind them draws a line down every joint.
      ctx.drawImage(art.img, -.5, 0, width + 1, height);
      if (tile % 2 === 1) drawLaneHouse(ctx, { x: 0, y: 0, w: width, h: height });
      ctx.restore();
    }
    this.daybreak(ctx, 0.75);
    if (remembers(this.state, 'lights')) drawRig(ctx, now);

    // Headlights.
    const cone = ctx.createLinearGradient(BLADE_X - 60, 0, BLADE_X + 620, 0);
    cone.addColorStop(0, 'rgba(255, 226, 150, 0.34)');
    cone.addColorStop(1, 'rgba(255, 226, 150, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(BLADE_X - 70, GROUND - 96);
    ctx.lineTo(BLADE_X + 640, GROUND - 200);
    ctx.lineTo(BLADE_X + 640, GROUND + 70);
    ctx.lineTo(BLADE_X - 70, GROUND - 60);
    ctx.fill();

    // Everything standing on the lane, the furthest first.
    const walking = (walker: Walker): void => {
      const frame = WALK_CYCLE[Math.floor(walker.phase) % WALK_CYCLE.length] as string;
      const base = `en_${walker.kind.type}_front`;
      const stride = sprite(`${base}_a`);
      const pose = sprite(`${base}_${frame}`) ?? stride ?? sprite(base);
      if (!pose) return;
      // Perspective is set by the lane. The pose sheet has one pixel scale, even in a tucked stride or in flight.
      const standing = walker.kind.height * (0.9 + (walker.groundY - GROUND) / 500);
      const scale = standing / (stride ?? pose).h;
      const h = pose.h * scale;
      const w = pose.w * scale;
      const lift = Math.max(0, standing - h) * 0.6 + Math.abs(Math.sin(walker.phase * Math.PI)) * 3;
      ctx.save();
      ctx.translate(walker.x, walker.thrown?.y ?? walker.groundY);
      if (!walker.thrown) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.beginPath();
        ctx.ellipse(0, 0, w * 0.34, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        if (drawMobStride(ctx, walker.kind.type, (walker.phase % WALK_CYCLE.length) / WALK_CYCLE.length, standing)) {
          ctx.restore();
          return;
        }
      }
      if (walker.thrown && drawThrown(ctx, walker.kind.type, walker.thrown, standing)) {
        ctx.restore();
        return;
      }
      ctx.translate(0, -lift - h / 2);
      if (walker.thrown) ctx.rotate(walker.thrown.angle);
      ctx.drawImage(pose.img, -w / 2, -h / 2, w, h);
      ctx.restore();
    };
    const behind = this.walkers.filter((w) => !w.thrown && w.groundY <= GROUND + 6).sort((a, b) => a.groundY - b.groundY);
    const ahead = this.walkers.filter((w) => !w.thrown && w.groundY > GROUND + 6).sort((a, b) => a.groundY - b.groundY);
    behind.forEach(walking);

    // The mower: shaking with its engine, kicked forward by a good chord. Its rider strikes the strings when the
    // player does, painted cel by cel, and waits with his hand raised when the player does not; without that
    // atlas, the still painting.
    const atlas = sprite('finale_strum_atlas');
    const rider = atlas ? null : sprite(this.oneArmed ? 'finale_mower_rider_one_arm' : 'finale_mower_rider');
    if (atlas || rider) {
      const h = MOWER.height * (1 + this.punch * 0.035);
      const w = rider ? (rider.w / rider.h) * h : (STRUM.mower.w / STRUM.mower.h) * h;
      ctx.save();
      ctx.translate(MOWER.x + this.punch * 10, GROUND + 14 + Math.sin(this.time * 46) * 1.4);
      ctx.rotate(-this.punch * 0.02);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.beginPath();
      ctx.ellipse(10, -4, w * 0.44, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      if (atlas) drawStrummingRider(ctx, atlas, this.oneArmed, h, riderFrame(this.stroke, (now - FINALE.offset) / beat, calmMotion(), this.time - this.lastStroke));
      else if (rider) ctx.drawImage(rider.img, -w / 2, -h, w, h);
      ctx.restore();
    }
    ahead.forEach(walking);
    this.walkers.filter((w) => w.thrown).forEach(walking);

    // What the amplifiers throw out.
    for (const ring of this.rings) {
      const t = ring.age / 0.5;
      ctx.strokeStyle = ring.color;
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.lineWidth = 10 * (1 - t) + 2;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 60 + ring.reach * t, -0.62, 0.62);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    this.atmo.drawFront(ctx);
    this.veil(ctx, '#fff', this.flash);

    this.band?.window(ctx, now);
  }

  /** Keep the timing target steady when a chord shakes the garden. Grow the
   * letters on small screens without moving the beat or shortening the lead. */
  private drawChart(ctx: CanvasRenderingContext2D): void {
    const now = this.now;
    const beat = 60 / FINALE.bpm;
    const onBeat = 1 - (((now - FINALE.offset) % beat) + beat) % beat / beat;
    const scale = Math.min(innerWidth / STAGE_W, innerHeight / STAGE_H);
    const font = Math.max(26, Math.min(56, Math.round(14 / scale)));
    const half = Math.round(font * .8);
    const lane = half + 15;
    ctx.fillStyle = 'rgba(6, 6, 10, 0.72)';
    ctx.fillRect(0, LANE.y - lane, STAGE_W, lane * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    for (let b = Math.ceil((now - FINALE.offset) / beat); ; b++) {
      const x = LANE.hitX + (FINALE.offset + b * beat - now) * this.laneSpeed;
      if (x > STAGE_W) break;
      ctx.fillRect(x - 1, LANE.y - lane, 2, lane * 2);
    }
    const labels = trapKeyLabels();
    ctx.font = `700 ${font}px ${HUD_FACE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const still = calmMotion();
    // The last one is the final chord: bigger, and ringed.
    const sizeOf = (note: Note) => note === this.chart.at(-1) ? half + 9 : half;
    for (const { note, x, age } of this.fallen) {
      // Nobody played it: its colour goes out, the lane lets it slip, and it drops.
      const t = age / FALL_LIFE, drop = still ? 0 : t * t, size = sizeOf(note);
      ctx.save();
      ctx.globalAlpha = 1 - t * t;
      ctx.translate(x - (still ? 0 : this.laneSpeed * .07 * (1 - Math.exp(-age / .07))), LANE.y + drop * lane);
      ctx.rotate(-.5 * drop);
      for (const [color, alpha] of [['#746b60', 1], [CHORD_COLORS[note.chord] ?? '#fff', 1 - t * 5]] as const) {
        if (alpha <= 0) continue;
        ctx.globalAlpha = (1 - t * t) * alpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(-size, -size, size * 2, size * 2, 9);
        ctx.fill();
        if (size > half) {
          ctx.strokeStyle = '#fff6e0';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(-size - 7, -size - 7, size * 2 + 14, size * 2 + 14, 13);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1 - t * t;
      ctx.fillStyle = '#17130d';
      ctx.fillText(labels[note.chord] ?? '', 0, 2);
      ctx.restore();
    }
    for (let i = this.jam.next; i < this.chart.length; i++) {
      const note = this.chart[i] as Note;
      const x = LANE.hitX + (note.time - now) * this.laneSpeed;
      if (x > STAGE_W + half + 20) break;
      const size = sizeOf(note);
      ctx.fillStyle = CHORD_COLORS[note.chord] ?? '#fff';
      ctx.beginPath();
      ctx.roundRect(x - size, LANE.y - size, size * 2, size * 2, 9);
      ctx.fill();
      if (size > half) {
        ctx.strokeStyle = '#fff6e0';
        ctx.lineWidth = 3 + onBeat * 3;
        ctx.beginPath();
        ctx.roundRect(x - size - 7, LANE.y - size - 7, size * 2 + 14, size * 2 + 14, 13);
        ctx.stroke();
      }
      ctx.fillStyle = '#17130d';
      ctx.fillText(labels[note.chord] ?? '', x, LANE.y + 2);
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4 + onBeat * onBeat * 4;
    // The string under a note let go by goes dead a moment.
    ctx.globalAlpha = .4 + .6 * clamp01((this.fallen.at(-1)?.age ?? 1) / .3);
    ctx.beginPath();
    const ring = half + 6;
    ctx.roundRect(LANE.hitX - ring, LANE.y - ring, ring * 2, ring * 2, 12);
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (const pop of this.pops) {
      const t = pop.age / POP_LIFE;
      ctx.globalAlpha = 1 - t * t;
      // Clear of the score and touch controls even on a short landscape screen.
      const rise = calmMotion() ? 0 : t;
      const y = 418 - rise * 20;
      ctx.font = `700 ${Math.round(78 + rise * 26)}px ${HUD_FACE}`;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillText(pop.text, STAGE_W / 2 + 104, y + 4, 872);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, STAGE_W / 2 + 100, y, 872);
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // How much of the song is left.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(0, STAGE_H - 5, STAGE_W, 5);
    ctx.fillStyle = '#f2a531';
    ctx.fillRect(0, STAGE_H - 5, STAGE_W * clamp01(now / FINALE.seconds), 5);
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.save();
    const still = calmMotion();
    if (!still && this.shake > 0) {
      const x = .68 * Math.sin(this.time * 38) + .28 * Math.sin(this.time * 57);
      const y = .57 * Math.sin(this.time * 47 + .5);
      ctx.translate(x * this.shake, y * this.shake);
    }
    const t = this.stageTime;
    // Leaving the desk (or the garden at dawn) and landing on the next picture is one turn of the head, not a cut.
    const inShed = this.shedTime;
    const whip = still ? 0
      : this.stage === 'fall' || this.stage === 'dawn' ? whipOut((t - (SECONDS[this.stage] - WHIP)) / WHIP, STAGE_W)
        : this.stage === 'devoured' || inShed !== null ? whipIn((inShed ?? t) / WHIP, STAGE_W) : 0;
    const turn = (): void => drawWhip(ctx, STAGE_W, STAGE_H, whip, WHIP);
    switch (this.stage) {
      case 'dawn': {
        // The same garden twice: empty, then — without a cut — full. Mist goes over it, and behind the mist they stand.
        const zoom = still ? 1.02 : 1.02 + t * 0.008;
        if (!still && drawVillage(ctx, { zoom, focusX: 0.5, focusY: 0.45 }, t, this.mayor, this.helped)) {
          turn();
          break;
        }
        const full = clamp01((t - DAWN.reveal) / DAWN.dissolve);
        const there = full * full * (3 - 2 * full);
        const quiet = drawPlate(ctx, 'plate_victory', { zoom, focusY: 0.45 });
        const plate = (full > 0 ? drawPlate(ctx, 'plate_finale_dawn', { zoom, focusY: 0.45, alpha: there }) : null) ?? quiet;
        if (!plate) break;
        // Both paintings have her lectern on its side: not when she is still standing at it.
        if (this.mayor === 'standing') clearLectern(ctx, plate, 1 - there);
        drawDawnCrowd(ctx, plate, this.mayor, this.helped, there);
        turn();
        break;
      }
      case 'fall':
        drawControlRoom(ctx, this.state, still ? 1.06 : 1.06 + t * .02, t);
        this.atmo.drawFront(ctx);
        turn();
        break;
      case 'devoured': {
        // Turned round in the chair, and they are already at arm's length. Here they come.
        const framing = { zoom: still ? 1.04 : 1.04 + t * 0.07, focusX: 0.55, focusY: 0.4 };
        if (still || !drawRush(ctx, this.deskPlate, framing, t)) drawPlate(ctx, this.deskPlate, framing);
        this.atmo.drawFront(ctx);
        turn();
        for (const grab of this.grabs) {
          const since = t - grab.at;
          if (since <= 0) continue;
          // In fast, then closer and closer, with a held gesture in reduced motion.
          const reach = still ? 1 : 1 - Math.pow(1 - clamp01(since / 0.32), 3);
          const closing = still ? .46 : Math.min(1, since / 3);
          const tremor = still ? 0 : Math.sin(this.time * 31 + grab.at * 9) * 4;
          drawArm(ctx, sprite(grab.key), { x: lerp(grab.tip.x, CENTRE.x, closing * 0.5) + tremor, y: lerp(grab.tip.y, CENTRE.y, closing * 0.4) }, { height: 720 + closing * 520, lean: grab.lean, reach, travel: 900 });
        }
        break;
      }
      case 'letter':
        if (!drawFinaleLetter(ctx, t)) drawPlate(ctx, 'plate_finale_shed');
        this.daybreak(ctx, .22);
        break;
      case 'shed':
      case 'practice': {
        // The first chord is tried right there: the picture goes on behind it, lamps lit and engine running.
        const here = inShed ?? t;
        const start = this.carriesLetter ? 1 : clamp01((here - 3.5) / 0.6);
        const zoom = still ? 1.04 : 1.2 - Math.min(1, here / 5) * 0.16;
        const plate = drawPlate(ctx, 'plate_finale_shed', { zoom, focusX: 0.55, focusY: 0.55 });
        if (plate && this.helped.includes('neighbour')) drawWatchingWindow(ctx, plate);
        turn();
        this.daybreak(ctx, 0.6);
        // The headlights come up with the engine.
        if (start > 0) this.veil(ctx, '#ffdf9a', start * (still ? .1 : .1 + Math.sin(this.time * 38) * .03));
        this.atmo.drawFront(ctx);
        // The two doors, thrown open from the middle.
        const open = still ? Number(here >= .34) : 1 - Math.pow(1 - clamp01((here - 0.15) / 0.55), 3);
        if (!this.carriesLetter && open < 1) {
          ctx.fillStyle = '#060403';
          ctx.fillRect(0, 0, CENTRE.x * (1 - open), STAGE_H);
          ctx.fillRect(STAGE_W - CENTRE.x * (1 - open), 0, CENTRE.x * (1 - open), STAGE_H);
        }
        if (this.stage === 'shed') this.band?.amp(ctx, t);
        else this.band?.amp(ctx, this.shedSeconds, t);
        break;
      }
      case 'jam':
        this.drawJam(ctx);
        break;
      case 'swarm':
        drawPlate(ctx, SWARMED.plate, { zoom: SWARMED.zoom(still ? SECONDS.swarm : t), focusY: 0.5, oneArmed: this.oneArmed });
        if (!still) this.atmo.drawFront(ctx, 0, clamp01((SECONDS.swarm - t) / .85));
        break;
    }
    ctx.restore();
    if (!still) this.veil(ctx, '#000', this.flicker * 0.5);

    this.veil(ctx, '#7a0d06', this.red * 0.55);
    if (this.stage === 'devoured') {
      this.veil(ctx, '#5a0804', clamp01((t - 1.2) / 2.6) * 0.75);
      this.veil(ctx, '#000', clamp01((t - DEVOURED_DARK.at) / DEVOURED_DARK.seconds));
    }
    if (this.stage === 'jam') {
      this.veil(ctx, '#fff', 1 - this.clock / 0.4);
      this.drawChart(ctx);
    }
    if (this.stage === 'dawn') this.veil(ctx, '#fff8e8', 1 - t / 0.9);
    if (this.stage === 'swarm') {
      this.veil(ctx, '#fff', 1 - t / 0.5);
      // Keep the frame for the recap when leaving early or replaying the song.
      this.veil(ctx, '#0a0604', 0.3 + clamp01((t - 5.5) / 3.2) * (SWARMED.veil - 0.3));
      if (this.playedOut && !this.options.encore) this.veil(ctx, '#000', clamp01((t - 7) / 1.8));
    }
  }
}
