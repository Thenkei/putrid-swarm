import { discover } from './scene-evidence';
import { chapterLook, chapterReport } from './chapter-look';
// The orchard, the morning after a camera went dark: a cut-scene that is played.
//
// core/orchard.ts decides what every input does. This file frames it (one wide shot, three places,
// the sky while sawing), makes it heard, and puts the keys on screen. Nothing here changes the
// campaign except `settle`, once, at the very end.

import { PLATE, OVER, pointOnShot, shotTransform, type Cam, type Shot, type ShotLayer } from './shot-camera';
import { PauseMenu } from './pause';
import { bindPromptButton, promptLayer, replacePrompts } from './prompt-pointer';
import { weekdayOf } from '../core/calendar';
import { endingId } from '../core/endings';
import { clockLabel, settleOrchard } from '../core/game';
import {
  NOTHING_HELD,
  ORCHARD,
  PLACES,
  infectionPace,
  isFate,
  press,
  promptsOf,
  startOrchard,
  tick,
  type Cue,
  type Ending,
  type Held,
  type Orchard,
  type Place,
  type Press,
  type Prompt,
  type PromptId,
  type Side,
} from '../core/orchard';
import type { GameState } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { sprite, warmArt } from '../engine/assets';
import { artOf } from '../render/art-sets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { S, fmt, durationLabel, line } from '../engine/i18n';
import { endingsTally, rememberEnding as remember } from '../engine/progress';
import { hush, say, type VoiceId } from '../engine/voice';
import { ARM_TRAVEL, Atmosphere, drawArm } from './atmosphere';
import { calmMotion } from '../render/lighting';
import { drawArmInfection } from '../render/orchard-infection';
import { CELS, CLAP_KEYS, TUMBLE_ON_ARM, celArt, drawCelAt, drawFlyingCel, drawRabbitCel, hasCels } from '../render/orchard-cels';
import { FIGHT_SPRITE, drawDrops, drawRabbitFight, drawUnbitten, fighting, jerks, wrenched } from '../render/orchard-fight';
import { CANOPY_SPRITE, bared, drawApple, drawHanging, gaze, type Stroke } from '../render/orchard-canopy';
import { HAND_SPRITE, drawHand, onHand, unruly } from '../render/orchard-hand';
import { RUN_GRASS, RUN_LANDINGS, RUN_SECONDS, pawGap, runAt, runSize } from '../render/orchard-run';
import { OPENING, barePlate, drawNearBough, drawNearGrass, drawStop, drawYard, forgetYard, overheard } from '../render/orchard-yard';
import { cardLaid } from './common';
import { goDay, goEnd, goTitle } from './flow';
import './orchard.css';

// ───────────────────────────── Framing ─────────────────────────────

/** Cinema bars, top and bottom. */
const BAR = 54;
const CX = STAGE_W / 2;
const CY = STAGE_H / 2;

const WIDE: Shot = { plate: 'plate_orchard', focusY: 0.45 };
const CANOPY: Shot = { plate: 'plate_orchard_canopy', focusY: 0.5 };
const SHOT: Readonly<Record<Place, Shot>> = {
  tree: { plate: 'plate_orchard_tree', focusY: 0.8 },
  pole: { plate: 'plate_orchard_pole', focusY: 0.7 },
  fence: { plate: 'plate_orchard_fence', focusY: 0 },
};

interface Point {
  readonly x: number;
  readonly y: number;
}

/** A point of a plate, given as fractions of the picture, in stage units for that shot. */
const at = (shot: Shot, fx: number, fy: number): Point => ({ x: fx * PLATE.w, y: fy * PLATE.h - OVER * shot.focusY });

const POLE_FADE_START = 0.74;
/** Seconds the wind takes to rise in the picture of a stop, once it is there. */
const WIND_RISES = 1.5;

/** Where things stand in the pictures. */
const SPOT = {
  /** The rabbit in the wide shot, to walk toward. */
  far: at(WIDE, 0.535, 0.5),
  /** Its feet on the flattened grass. */
  rabbit: at(SHOT.pole, 0.44, 0.71),
  /** The contact point on the original pole illustration, in stage units. */
  splice: { x: 893, y: 515 - OVER * SHOT.pole.focusY },
  /** The foot of the saw, between the roots. */
  saw: at(SHOT.tree, 0.555, 0.845),
  /** The bent nail the rope hangs on. */
  nail: at(SHOT.fence, 0.538, 0.1),
} as const;

/**
 * How much larger the rabbit is drawn than its cels were laid for: by the pole it was half the animal the wide view
 * paints there, then twice as large again on his arm. The camera, the hand held out and the leap all go by it.
 */
const RABBIT = 1.6;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const clamp01 = (v: number): number => clamp(v, 0, 1);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

// ───────────────────────────── Keys and prompts ─────────────────────────────

type KeyName = 'up' | 'down' | 'left' | 'right' | 'space';
type How = 'hold' | 'mash' | 'alternate' | 'both' | 'now';

interface PromptSpec {
  readonly keys: readonly KeyName[];
  readonly how?: How;
  /** What holding the prompt with the pointer holds down. */
  readonly hold?: keyof Held;
  /** What clicking it presses. */
  readonly tap?: Press;
  readonly at: Point;
  readonly big?: boolean;
}

const SPEC: Readonly<Record<PromptId, PromptSpec>> = {
  walk_in: { keys: ['up'], how: 'hold', hold: 'forward', at: { x: 640, y: 604 } },
  // Under its feet, where the walk in was asked for: the ears take all the room above it as he comes closer.
  approach: { keys: ['up'], how: 'hold', hold: 'forward', at: { x: 600, y: 604 } },
  clap: { keys: ['left', 'right'], how: 'both', tap: 'clap', at: { x: 936, y: 452 } },
  go_left: { keys: ['left'], how: 'hold', hold: 'left', at: { x: 132, y: 300 } },
  go_right: { keys: ['right'], how: 'hold', hold: 'right', at: { x: 1148, y: 300 } },
  look_saw: { keys: ['space'], tap: 'act', at: { x: 840, y: 420 } },
  take_saw: { keys: ['space'], tap: 'act', at: { x: 840, y: 420 } },
  look_rope: { keys: ['space'], tap: 'act', at: { x: 880, y: 236 } },
  take_rope: { keys: ['space'], tap: 'act', at: { x: 880, y: 236 } },
  guard: { keys: ['space'], how: 'now', tap: 'act', at: { x: 1014, y: 452 }, big: true },
  tug: { keys: ['space'], how: 'mash', tap: 'act', at: { x: 842, y: 404 }, big: true },
  tie: { keys: ['space'], how: 'hold', hold: 'act', at: { x: 640, y: 604 } },
  kneel: { keys: ['down'], tap: 'down', at: { x: 930, y: 604 } },
  saw: { keys: ['left', 'right'], how: 'alternate', at: { x: 640, y: 596 }, big: true },
  stand: { keys: ['up'], tap: 'up', at: { x: 1010, y: 604 } },
  splice: { keys: ['space'], how: 'hold', hold: 'act', at: { x: 900, y: 318 } },
};

/** Physical keys, so the same fingers work on AZERTY and QWERTY. */
const KEY_OF: Readonly<Record<string, keyof Held | 'down'>> = {
  ArrowUp: 'forward',
  KeyW: 'forward',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowDown: 'down',
  KeyS: 'down',
  Space: 'act',
  Enter: 'act',
  KeyE: 'act',
};

// ───────────────────────────── Timings of what the reducer does not time ─────────────────────────────

const INTRO_SECONDS = 2.6;
const CLAP_READY = 0.19;
const CLAP_CONTACT = 0.30;
const CLAP_SECONDS = 0.76;
const TAKE_SECONDS = 0.5;
const FLING_SECONDS = 0.7;
/** Where the rabbit he tears off is by then: past the edge of the picture, and how much smaller for the distance. */
const FLUNG = { x: 1440, y: 330, size: 0.34 } as const;
/** The arm that shook it off is out of the picture by then, and the same arm comes up with its wound. */
const ARM_BACK = 0.35;
const FACE_REVEAL = 0.92;
const CROUCH = 1.28;
const LEAP_LIFT = 0.24;
/** Where the fist closes: on the frame of the saw, on the binding of the rope. */
const SAW_GRIP: Point = { x: SPOT.saw.x - 23, y: SPOT.saw.y - 150 };
const ROPE_GRIP: Point = { x: SPOT.nail.x + 1, y: SPOT.nail.y + 113 };
/** From the fingertips of the reaching hand to the middle of it closed, on screen. */
const FIST = 77;
/** The arm is up in this long, and its teeth are in it. */
const CATCH_SECONDS = 0.19;
/** Where its jaws are on the raised arm, in pixels of the guard sprite, and how tall it leaps there for its head to be the size of the one that hangs on. */
const JAWS_ON_ARM = [251, 296] as const;
const CAUGHT_HEIGHT = 380;
/** His eyes follow it up to the trees: from when it has gone past where the next key comes up, and how far they lift. */
const WATCH_GO = { after: CLAP_SECONDS - CLAP_CONTACT, lift: 56 } as const;
const CHEW_GAPS = [2.4, 3.2, 2.75, 3.5];

// ───────────────────────────── Painted cels (src/render/orchard-cels.ts) ─────────────────────────────

/** A cel by the end of each stretch of its movement: the first stretch whose end is still ahead is shown. */
const celAt = (schedule: readonly (readonly [end: number, frame: number])[], t: number): number =>
  (schedule.find(([end]) => t < end) ?? schedule[schedule.length - 1]!)[1];
/** Turning round in the reveal, by its clock: listening, the head going round, the profile, the body turning with the
 *  face hidden, the face (on the sting), sinking, crouched. */
const TURN: readonly (readonly [number, number])[] = [[.18, 0], [.36, 1], [.72, 2], [.82, 3], [FACE_REVEAL, 4], [CROUCH, 5], [1.42, 6], [Infinity, 7]];
/** The first bound of the bolt starts from sitting; the others from the gathered landing of the one before. */
const FIRST_BOUND: readonly (readonly [number, number])[] = [[.1, 1], [.25, 2], [.76, 3], [.92, 4], [Infinity, 5]];
const NEXT_BOUND: readonly (readonly [number, number])[] = [[.08, 5], [.2, 6], [.34, 7], [.78, 3], [.92, 4], [Infinity, 5]];
/** The leap of a rabbit the arm meets early, by how far it is on its way to it. */
const CAUGHT_LEAP: readonly (readonly [number, number])[] = [[.18, 1], [.42, 2], [.72, 3], [Infinity, 4]];
/** Chewing, ten drawings a second, from the cel it sits on and back to it. */
const CHEW_LOOP = [0, 1, 2, 3, 1, 2, 3, 0];
/** How large the painted clap keys are drawn, and the stage row their sleeves are cut on at the top of the clap. */
const CLAP_SCALE = 1.3;
const CLAP_CUT = 780;
/** The tied arm was painted a little to the right of the bitten one in its picture: in sprite pixels, what lays it on the same arm. */
const TIED_SHIFT = 14;
const OUTRO: Readonly<Record<Ending, number>> = { spared: 2.8, maimed: 5.4, throat: 2.4, turned: 3.2, bled: 2.2 };
/** The orchard's endings are counted with every other in the game (core/endings.ts). */
const rememberEnding = (ending: Ending): boolean => remember(endingId('orchard', ending));

type Phase = 'intro' | 'play' | 'outro' | 'card';

export class OrchardScene implements Scene {
  private orchard: Orchard = startOrchard();
  private phase: Phase = 'intro';
  private opening!: ReturnType<typeof chapterLook>;
  private time = 0;
  private phaseTime = 0;
  private paused = false;
  private left = false;

  private readonly keys = new Set<string>();
  private pointerHold: keyof Held | null = null;
  private keyHold: { code: string; action: keyof Held } | null = null;

  private readonly cam: Cam = { zoom: 1.04, x: CX, y: CY };
  /** 0 on the ground, 1 looking up through the branches. */
  private canopy = 0;
  /** 0 to 1: how far the wind has risen at each stop. */
  private readonly wind: Record<Place, number> = { pole: 0, tree: 0, fence: 0 };
  /** Seconds since he looked up at branches that can move, and the strokes of the saw the tree has felt. */
  private lookedUp = 0;
  private readonly strokes: Stroke[] = [];
  private stride = 0;
  private gaitWeight = 0;
  private shake = 0;
  private white = 0;
  private red = 0;
  private pulse = 0;
  /** Seconds since the player started the clap. The rabbit bolts at palm contact. */
  private clap: number | null = null;
  private fling: number | null = null;
  private interceptedAt = 0;
  private kick = 0;
  /** Seconds since its teeth closed on the sleeve, and those at which he pulled. */
  private hung = 0;
  private readonly tugs: number[] = [];
  private sawSide: Side | null = null;
  private sawSwing = 0;
  private spliced = false;

  private nextChew = 1.2;
  private chewCycle = 0;
  private chewing = 0;
  private nextBeat = 0;
  private coaxed = false;
  private greeted = false;
  private workSound: 'tie' | 'splice' | null = null;
  private nextWorkStroke = 0;
  private ending: Ending | null = null;
  /** How much of its shade lies over the last picture: none while the report is put down to look at it. */
  private shade: () => number = () => 1;
  /** Whether this browser had never seen that ending: the end screen says so, as for every other death. */
  private firstTime = false;

  /** Mist, leaves and dust in the dawn light, and whatever gets thrown about. */
  private readonly atmo = new Atmosphere({ mist: 6, leaves: 12, motes: 28 });
  /** The right hand, when it comes into view: where its fingers are going and how far it has got. */
  private hand: { tip: Point; lean: number } = { tip: { x: 820, y: 640 }, lean: -0.42 };
  private handReach = 0;
  private take: { what: 'saw' | 'rope'; t: number } | null = null;
  private twitch = 0;
  /** How far the bitten arm is drawn toward the knot being pulled: follows the hold, and eases back once tied. */
  private knotPose = 0;
  private nextBreath = 1.5;

  private readonly queue: { at: number; run: () => void }[] = [];
  private readonly armCanvas = document.createElement('canvas');
  private bareCanopy: HTMLCanvasElement | null = null;

  private root!: HTMLElement;
  private titleEl!: HTMLElement;
  private promptsEl!: HTMLElement;
  private meterEl!: HTMLElement;
  private meterFill!: HTMLElement;
  private meterTag!: HTMLElement;
  private countdown!: HTMLElement;
  private caption!: HTMLElement;
  private noteEl!: HTMLElement;
  private overlay!: HTMLElement;
  private pauseMenu!: PauseMenu;
  private pauseButton!: HTMLButtonElement;
  private promptSignature = '';
  private readonly promptEls = new Map<PromptId, HTMLElement>();

  constructor(private readonly app: App) {}

  private get state(): GameState {
    if (!this.app.state) throw new Error('OrchardScene needs a running game');
    return this.app.state;
  }

  prepare(): Promise<void> {
    // The wide view in the dark, the close-ups and the cels while it is being looked at.
    const first = warmArt(['plate_orchard', 'orchard_yard']);
    void warmArt(artOf('orchard'));
    return first;
  }

  enter(): void {
    audio.setAmbience('day');
    audio.setMusic('orchard');
    const s = S();
    this.titleEl = el('div', { class: 'orchard-title' }, [el('h1', { text: s.orchard.title }), el('p', { text: fmt(s.orchard.when, { n: this.state.day + 1, weekday: s.weekday[weekdayOf(this.state.day + 1)] }) })]);
    this.promptsEl = promptLayer(() => { this.pointerHold = null; });
    this.meterFill = el('i');
    this.meterTag = el('b');
    this.countdown = el('time');
    this.caption = el('div', { class: 'orchard-caption' });
    this.meterEl = el('div', { class: 'orchard-meter' }, [el('span', { text: s.orchard.infection }), el('span', { class: 'bar' }, [this.meterFill]), this.countdown, this.meterTag]);
    this.noteEl = el('div', { class: 'orchard-note' });
    this.overlay = el('div');
    const pauseOverlay = el('div');
    this.pauseButton = el('button', { class: 'btn orchard-pause', text: s.finale.pause });
    // Clicking Pause must leave Space available for the next action after resuming.
    bindPromptButton(this.pauseButton, this.promptsEl, 'pause', false, () => this.togglePause());
    this.root = el('div', { class: 'orchard orchard-run orchard-scene' }, [this.titleEl, this.caption, this.promptsEl, this.meterEl, this.noteEl, this.pauseButton, this.overlay, pauseOverlay]);
    this.root.tabIndex = -1;
    this.root.setAttribute('aria-label', s.orchard.title);
    this.pauseMenu = new PauseMenu(this.app, pauseOverlay, this.root);
    this.opening = chapterLook(this.app, 'orchard', (ctx, index, seconds, dt) => this.paintClue(ctx, index, seconds, dt));
    this.opening.layer.hidden = true;
    this.root.append(this.opening.layer);
    this.app.ui.append(this.root);
    this.after(0.9, () => say('vo_orchard_arrive'));
  }

  exit(): void {
    this.left = true;
    hush();
    this.stopWorkSound();
    forgetYard();
  }

  // ───────────────────────────── Small machinery ─────────────────────────────

  /** Runs something later on the scene's own clock, so a pause holds it and leaving drops it. */
  private after(seconds: number, run: () => void): void {
    this.queue.push({ at: this.time + seconds, run });
  }

  private line(id: VoiceId, interrupt = false): void {
    say(id, { interrupt });
  }

  private stopWorkSound(): void {
    if (this.workSound) audio.fadeOut(this.workSound, .08);
    this.workSound = null;
  }

  private held(): Held {
    const down = (name: keyof Held): boolean => this.pointerHold === name || this.keyHold?.action === name || [...this.keys].some((code) => KEY_OF[code] === name);
    return { forward: down('forward'), left: down('left'), right: down('right'), act: down('act') };
  }

  private apply(turn: { orchard: Orchard; cues: readonly Cue[] }): void {
    this.orchard = turn.orchard;
    for (const cue of turn.cues) this.onCue(cue);
  }

  private send(key: Press): void {
    if (this.phase !== 'play' || this.paused) return;
    this.apply(press(this.orchard, key));
  }

  // ───────────────────────────── What happens, made seen and heard ─────────────────────────────

  private onCue(cue: Cue): void {
    switch (cue.type) {
      case 'arrived':
        // A labelled hold only takes Hugo to the destination it named. Direct
        // directional keys still allow continuous walking across the cut.
        this.pointerHold = null;
        this.keyHold = null;
        if (cue.place === 'pole' && this.orchard.beat === 'watch' && !this.greeted) {
          this.greeted = true;
          this.line('vo_orchard_see', true);
        }
        break;
      case 'looked':
        discover(this.app, cue.at);
        this.line(cue.at === 'saw' ? 'vo_orchard_saw' : 'vo_orchard_rope');
        break;
      case 'clapped':
        this.line('vo_orchard_clap', true);
        this.clap = 0;
        this.after(CLAP_CONTACT, () => {
          audio.play('clap');
          this.shake = 6;
          this.atmo.gust(1.4);
        });
        this.after(CLAP_CONTACT + 0.08, () => audio.play('rabbit_bolt'));
        this.after(1.9, () => this.line('vo_orchard_clapped'));
        break;
      case 'turned':
        hush();
        audio.setMusic('none');
        // The sting lands on the face, not on the turn of the head: for a moment it is still a rabbit.
        this.after(FACE_REVEAL, () => {
          audio.play('rabbit_sting');
          this.red = 0.7;
          this.shake = 10;
        });
        this.after(1.08, () => this.line('vo_orchard_reveal', true));
        break;
      case 'lunge':
        audio.play('rabbit_screech');
        break;
      case 'guarded':
        hush();
        audio.play('bite');
        this.after(0.08, () => audio.play('scream'));
        audio.setMusic('panic');
        this.shake = 14;
        this.white = 0.36;
        this.interceptedAt = clamp01(cue.at / ORCHARD.guardSeconds);
        this.nextBeat = this.time + 0.3;
        this.atmo.spray(300, 430, 16, '#7a1408', { angle: -0.9, spread: 1.6, speed: 520, size: 4 });
        break;
      case 'tug':
        audio.play('yank');
        this.shake = Math.max(this.shake, 9);
        this.kick = 1;
        this.tugs.push(this.hung);
        this.atmo.spray(300, 440, 5, '#7a1408', { angle: -1.1, spread: 1.4, speed: 380, size: 3.2 });
        break;
      case 'torn':
        audio.play('fling');
        this.shake = 16;
        this.fling = 0;
        this.atmo.spray(330, 430, 14, '#7a1408', { angle: -0.5, spread: 1.2, speed: 600, size: 3.6 });
        this.atmo.spray(330, 430, 10, '#efe6d2', { angle: -0.6, spread: 1.6, speed: 420, size: 2.6, gravity: 500, life: 1.1 });
        this.after(0.8, () => this.line('vo_orchard_infected', true));
        break;
      case 'took':
        discover(this.app, cue.what);
        audio.play(cue.what === 'rope' ? 'rope_take' : 'saw_take');
        this.take = { what: cue.what, t: 0 };
        // Said once, and only if it still applies: the saw alone is how this ends badly.
        if (cue.what === 'saw' && !this.orchard.tied) this.after(0.35, () => !this.orchard.tied && this.orchard.beat === 'loose' && this.line('vo_orchard_no_tie', true));
        break;
      case 'tied':
        this.white = 0.25;
        this.shake = 6;
        this.line('vo_orchard_tied', true);
        break;
      case 'knelt':
        this.line('vo_orchard_kneel', true);
        break;
      case 'stood':
        break;
      case 'stroke':
        audio.play('saw');
        if (cue.left % 3 === 1) audio.play('pain');
        this.shake = Math.max(this.shake, 12);
        this.red = Math.max(this.red, 0.55);
        this.sawSide = cue.side;
        this.sawSwing = 1;
        // Every stroke shakes the tree he is leaning on.
        this.strokes.push({ at: this.time, side: cue.side });
        this.atmo.gust(0.5);
        break;
      case 'severed':
        hush();
        audio.setMusic('none');
        audio.play('scream');
        this.shake = 30;
        this.white = 1;
        this.atmo.gust(2);
        if (!cue.tied) {
          this.nextBeat = this.time + 0.4;
          this.after(3.4, () => audio.play('body_fall'));
        }
        break;
      case 'spliced':
        this.spliced = true;
        this.line('vo_orchard_mended', true);
        break;
      case 'ended':
        this.finish(cue.ending);
        break;
    }
  }

  private finish(ending: Ending): void {
    this.ending = ending;
    this.phase = 'outro';
    this.phaseTime = 0;
    this.gaitWeight = 0;
    this.keys.clear();
    this.pointerHold = null;
    this.keyHold = null;
    this.stopWorkSound();
    // The picture goes dark on him: the button goes with it, and is not left alone on the black.
    if (ending !== 'spared') this.pauseButton.classList.add('gone-dark');
    this.firstTime = rememberEnding(ending);
    switch (ending) {
      case 'spared':
        break;
      case 'maimed':
        this.after(0.7, () => audio.play('body_fall'));
        this.after(1.5, () => this.line('vo_orchard_cut', true));
        break;
      case 'throat':
        hush();
        audio.setMusic('none');
        audio.play('bite');
        this.after(0.1, () => audio.play('scream'));
        this.after(1.0, () => audio.play('body_fall'));
        this.red = 1;
        this.shake = 34;
        break;
      case 'turned':
        hush();
        audio.setMusic('none');
        audio.play('groan');
        this.after(1.3, () => audio.play('body_fall'));
        break;
      case 'bled':
        audio.setMusic('none');
        break;
    }
  }

  /** Writes the outcome into the campaign and leaves. */
  private settle(): void {
    if (this.left || !this.ending) return;
    this.left = true;
    const result = settleOrchard(this.state, this.ending);
    if (!result.ok) {
      console.error('[orchard] could not settle the morning', result.error);
      goTitle(this.app);
      return;
    }
    this.app.state = result.value;
    this.app.save();
    if (result.value.phase === 'lost') goEnd(this.app, { firstTime: this.firstTime });
    else goDay(this.app, { fromOrchard: true });
  }

  private showCard(): void {
    const ending = this.ending;
    if (ending !== 'spared' && ending !== 'maimed') return;
    this.phase = 'card';
    this.pauseButton.remove();
    this.phaseTime = 0;
    audio.setMusic('morning');
    const s = S();
    const text = s.orchard.ending[ending];
    const seen = endingsTally('orchard');
    const next = settleOrchard(this.state, ending);
    const onward = this.app.replaying ? s.end.menu : import.meta.env.MODE === 'demo'
      ? line('Lire le journal', 'Read the paper') : fmt(s.orchard.next, { n: this.state.day + 1 });
    const cost = ending === 'maimed' ? fmt(text.cost, { faint: durationLabel(ORCHARD.faintHours + ORCHARD.dressingHours), dressing: durationLabel(ORCHARD.dressingHours) }) : text.cost;
    const card = el('div', { class: `card orchard-card ${ending}` }, [
      el('div', { class: 'orchard-record' }, [
        el('h2', { text: text.title }),
        next.ok && el('div', { class: 'orchard-hour', text: line('Retour à la maison', 'Back home') + ' · ' + clockLabel(next.value.hoursLeft) }),
        el('p', { text: text.text }),
        el(
          'ol',
          { class: 'trail' },
          this.orchard.trail.map((step) => el('li', { text: s.orchard.step[step] })),
        ),
        el('p', { class: `cost ${ending === 'maimed' ? 'bad' : 'good'}`, text: cost }),
        // His last word on it is on the card itself, so it is not laid over the button as a subtitle.
        ending === 'maimed' ? el('p', { class: 'quote', text: line(`« ${s.voice.vo_orchard_one_arm} »`, `“${s.voice.vo_orchard_one_arm}”`) }) : null,
      ]),
      el('div', { class: 'actions' }, [
        el('span', { class: 'paths', text: fmt(s.orchard.paths, { n: seen.seen, total: seen.total }) }),
        el('button', { class: 'btn btn-primary', text: onward, onClick: () => this.settle() }),
      ]),
    ]);
    this.shade = chapterReport(card, line('Revoir le verger', 'Look at the orchard'));
    this.overlay.replaceChildren(el('div', { class: 'modal orchard-modal' }, [card]));
    const record = card.querySelector<HTMLElement>('.orchard-record')!;
    record.tabIndex = -1;
    record.focus({ preventScroll: true });
    if (ending === 'maimed') this.after(0.8, () => say('vo_orchard_one_arm', { subtitle: false }));
  }

  // ───────────────────────────── Input ─────────────────────────────

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (code === 'Escape') {
      this.togglePause();
      return;
    }
    if (this.paused) return;
    if (event.target === this.pauseButton && (code === 'Space' || code === 'Enter')) return;
    const name = KEY_OF[code];
    if (!name) return;
    if (this.phase === 'card') {
      if (name !== 'act' || this.overlay.querySelector('.chapter-revisit[open]')) return;
      event.preventDefault();
      if (this.phaseTime > 0.6) this.settle();
      return;
    }
    event.preventDefault();
    if (this.phase === 'intro') {
      // Any of the scene's keys cuts the title short, once it has been readable.
      if (this.phaseTime > 0.8) this.phaseTime = INTRO_SECONDS;
    }
    const other = name === 'left' ? 'right' : name === 'right' ? 'left' : null;
    const bothHands = other !== null && this.held()[other] && this.orchard.beat === 'watch';
    this.keys.add(code);
    if (bothHands) this.send('clap');
    else if (name === 'act') this.send('act');
    else if (name === 'left' || name === 'right') this.send(name);
    else if (name === 'forward') this.send('up');
    else this.send('down');
  }

  onKeyUp(code: string): void {
    this.keys.delete(code);
    if (this.keyHold?.code === code) this.keyHold = null;
  }

  onBlur(): void {
    this.keys.clear();
    this.pointerHold = null;
    this.keyHold = null;
    if (!this.paused) this.togglePause(true);
  }

  private promptDown(id: PromptId, code?: string): void {
    if (this.paused || this.phase !== 'play') return;
    const spec = SPEC[id];
    if (spec.hold) {
      if (code) this.keyHold = { code, action: spec.hold };
      else this.pointerHold = spec.hold;
    } else if (id === 'saw') this.send(this.orchard.lastStroke === 'left' ? 'right' : 'left');
    else if (spec.tap) this.send(spec.tap);
  }

  private togglePause(auto = false): void {
    if (this.phase === 'card' || this.left) return;
    this.paused = !this.paused;
    this.keys.clear();
    this.pointerHold = null;
    this.keyHold = null;
    if (!this.paused) {
      this.pauseMenu.close();
      return;
    }
    this.stopWorkSound();
    this.pauseMenu.open(() => this.togglePause(), () => goTitle(this.app), auto);
  }

  // ───────────────────────────── Loop ─────────────────────────────

  update(dt: number): void {
    if (this.opening.dialog.open) return;
    if (this.paused || this.left) return;
    this.time += dt;
    this.phaseTime += dt;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const job = this.queue[i];
      if (job && job.at <= this.time) {
        this.queue.splice(i, 1);
        job.run();
      }
    }

    this.shake = Math.max(0, this.shake - dt * 64);
    this.white = Math.max(0, this.white - dt * 1.9);
    this.red = Math.max(0, this.red - dt * 2.2);
    this.pulse = Math.max(0, this.pulse - dt * 3.2);
    this.kick = Math.max(0, this.kick - dt * 7);
    this.sawSwing = Math.max(0, this.sawSwing - dt * 6);
    this.chewing = Math.max(0, this.chewing - dt);
    if (this.clap !== null) this.clap += dt;
    if (this.fling !== null) this.fling += dt;
    if (this.take && (this.take.t += dt) >= TAKE_SECONDS) this.take = null;
    this.twitch = Math.max(0, this.twitch - dt);
    {
      const o = this.orchard;
      const knot = o.hold > 0 && o.rope && !o.tied ? o.hold : 0;
      this.knotPose = knot > 0 ? knot : this.knotPose * Math.exp(-dt * 7);
    }
    this.atmo.update(dt);
    // Cold morning: every breath shows, and they come faster once there is something to fear.
    if (this.phase !== 'card' && this.time >= this.nextBreath) {
      const o = this.orchard;
      const afraid = o.infection > 0 || o.beat === 'reveal' || o.beat === 'guard' || o.beat === 'clamped';
      this.nextBreath = this.time + (afraid ? 1.1 : 3.3);
      if (this.canopy < 0.5 && this.ending === null) this.atmo.puff(CX + 30, STAGE_H - 96, afraid ? 74 : 60, 'rgba(236, 240, 244, 0.5)', 14, -34);
    }
    if (this.phase === 'intro' && this.phaseTime >= INTRO_SECONDS) {
      this.phase = 'play';
      this.phaseTime = 0;
    }
    if (this.phase === 'play') this.play(dt);
    this.fight(dt);
    if (this.phase === 'outro' && this.ending && this.phaseTime >= OUTRO[this.ending]) {
      if (isFate(this.ending)) this.settle();
      else this.showCard();
    }

    const up = this.orchard.beat === 'sawing' || this.orchard.beat === 'bleeding' || (this.phase === 'outro' && (this.ending === 'maimed' || this.ending === 'bled')) ? 1 : 0;
    this.canopy = clamp01(this.canopy + (up ? dt : -dt) * 2.4);
    this.lookedUp = this.canopy > 0 && this.canopyArt() ? this.lookedUp + dt : 0;
    this.follow(dt);
    this.raiseWind(dt);
    this.reach(dt);
    this.syncHud();
  }

  private play(dt: number): void {
    const held = this.clap !== null && this.clap < CLAP_SECONDS ? NOTHING_HELD : this.held();
    const before = this.orchard;
    this.apply(tick(before, dt, held));
    const o = this.orchard;
    if (this.phase !== 'play') return;

    // Footfalls follow distance covered, including the last step across a cut and the way back.
    const arriving = before.beat === 'arrive';
    const approaching = before.beat === 'watch' && (o.hold > 0 || before.hold > 0);
    const distance = arriving ? ((o.beat === 'watch' ? 1 : o.walk) - before.walk) * ORCHARD.walkInSeconds
      : approaching ? (o.hold - before.hold) * ORCHARD.approachSeconds
      : ((o.place === before.place ? o.walk : 1) - before.walk) * ORCHARD.walkSeconds;
    const travelled = Math.abs(distance);
    // A frame of no length has no speed; 0 / 0 would stay in the gait until the chapter ends.
    const weight = dt > 0 ? Math.min(1, travelled / dt) : 0;
    this.gaitWeight = lerp(this.gaitWeight, weight, 1 - Math.exp(-dt * (weight > 0 ? 12 : 8)));
    const stepsBefore = Math.floor(this.stride);
    const pace = approaching ? 1.7 : o.infection > 0 ? 2.9 : 2.2;
    this.stride += travelled * pace;
    if (Math.floor(this.stride) > stepsBefore) audio.play('step_grass', approaching ? 0.55 : distance < 0 ? 0.8 : 1);

    // The rabbit at work, heard from the pole.
    if (o.beat === 'watch' && o.clapWait === ORCHARD.clapWaitSeconds && before.clapWait !== o.clapWait) {
      this.chewing = 0;
      this.twitch = .72;
      this.nextChew = this.time + .88;
      audio.fadeOut('chew', .07);
    }
    if (o.beat === 'watch' && o.place === 'pole' && o.heading === null && o.hold < 0.75 && this.twitch <= 0 && this.time >= this.nextChew) {
      const gap = CHEW_GAPS[this.chewCycle++ % CHEW_GAPS.length]!;
      this.nextChew = this.time + gap;
      this.chewing = 0.9;
      audio.play('chew', 0.6 + o.hold * 0.5);
    }
    if (o.beat === 'watch' && o.hold > 0.3 && !this.coaxed) {
      this.coaxed = true;
      this.line('vo_orchard_approach', true);
    }

    // The knot and the splice are heard for as long as they are held.
    const working = held.act && o.hold > before.hold && (o.beat === 'loose' || o.beat === 'mend');
    if (working) {
      const sound = o.beat === 'loose' ? 'tie' : 'splice';
      if (this.workSound !== sound || this.time >= this.nextWorkStroke) {
        audio.play(sound);
        this.workSound = sound;
        this.nextWorkStroke = this.time + (sound === 'tie' ? 1.9 : .55);
      }
    } else this.stopWorkSound();

    // A heart that goes faster as it climbs, and slower as it empties.
    const beating = infectionPace(o) > 0 || o.beat === 'bleeding';
    if (beating && this.time >= this.nextBeat) {
      const gap = o.beat === 'bleeding' ? 0.55 + o.clock * 0.28 : lerp(0.92, 0.36, o.infection);
      this.nextBeat = this.time + gap;
      this.pulse = 1;
      audio.play('heartbeat', o.beat === 'bleeding' ? clamp01(1.1 - o.clock / ORCHARD.bleedSeconds) : 0.7 + o.infection * 0.5);
    }
  }

  /** It fights for as long as it hangs there, and through the moment it is thrown off: each jerk of it is felt. */
  private fight(dt: number): void {
    const before = this.hung;
    if (this.orchard.beat !== 'clamped') {
      if (this.fling !== null) this.hung += dt;
      return;
    }
    this.hung = this.orchard.clock - CATCH_SECONDS;
    if (this.fightArt() && jerks(this.hung) > jerks(before)) this.shake = Math.max(this.shake, 3);
  }

  /** Where a point of the current shot lands on screen, through the camera. */
  private onScreen(point: Point): Point {
    const shots = this.groundShots();
    const active = shots.find(layer => layer.place === this.orchard.place) ?? shots[0]!;
    return pointOnShot(active.shot, active.cam, point);
  }

  /** The right hand comes into view whenever it is doing something, and goes back out the way it came. */
  private reach(dt: number): void {
    const o = this.orchard;
    let wanted: { tip: Point; lean: number } | null = null;
    if (this.take) {
      // Out to the thing and back with it, in one movement.
      const saw = this.take.what === 'saw';
      const grip = this.onScreen(saw ? SAW_GRIP : ROPE_GRIP);
      const lean = saw ? -0.5 : -0.2;
      // A short way up first: that is what takes it off its nail, or from between the roots.
      const unhook = 18 * Math.sin(clamp01((this.take.t - TAKE_SECONDS * 0.5) / 0.14) * Math.PI);
      this.hand = { tip: { x: grip.x + Math.sin(lean) * FIST, y: grip.y - Math.cos(lean) * FIST - unhook }, lean };
      this.handReach = Math.sin(Math.min(1, this.take.t / TAKE_SECONDS) * Math.PI);
      return;
    }
    if (o.place === 'pole' && o.heading === null && ((o.beat === 'watch' && o.hold > 0.04) || (o.beat === 'reveal' && o.clock < 0.92))) {
      // Held out to it, palm down, the way one does with something small and frightened: never quite to its flank.
      const rabbit = this.onScreen({ x: SPOT.rabbit.x + 47 * RABBIT, y: SPOT.rabbit.y });
      const h = smooth(o.hold);
      wanted = { tip: { x: lerp(860, rabbit.x + 77, h), y: lerp(600, rabbit.y - 36, h) }, lean: -0.46 };
    } else if (o.beat === 'loose' && o.hold > 0 && o.rope && !o.tied) {
      // Across to the other arm, pulling the rope tight.
      wanted = { tip: { x: 452 + Math.sin(this.time * 22) * 5, y: 548 - o.hold * 26 }, lean: -1.2 };
    } else if (o.beat === 'mend' && o.hold > 0) {
      // Gather the loose ends, tack the first turn towards the left sleeve, then wind to the right.
      const h = o.hold;
      const offset = -47 * (1 - smooth(h / .33)) - 64 * smooth((h - .35) / .23) + 121 * smooth((h - .58) / .36);
      const turn = Math.sin(smooth((h - .35) / .6) * Math.PI * 8);
      const tip = this.onScreen({ x: SPOT.splice.x + offset, y: SPOT.splice.y + offset * .29 + turn * 3 });
      wanted = { tip, lean: -.55 + turn * .065 };
    }
    if (wanted) this.hand = wanted;
    // Slow out, quick back: a hand is snatched away faster than it is offered.
    const k = 1 - Math.exp(-dt * (wanted ? 9 : 16));
    this.handReach = lerp(this.handReach, wanted ? 1 : 0, k);
    if (this.handReach < 0.004) this.handReach = 0;
  }

  /** The camera eases toward where the moment wants it. */
  private follow(dt: number): void {
    const o = this.orchard;
    const still = calmMotion();
    const target: Cam = { zoom: 1.05, x: CX + (still ? 0 : Math.sin(this.time * 0.5) * 7), y: CY + (still ? 0 : Math.cos(this.time * 0.37) * 4) };
    if (o.place === 'pole' && o.heading === null) {
      if (o.beat === 'watch' && o.hold > 0) {
        const h = smooth(o.hold);
        target.zoom = 1.05 + 0.5 * h;
        target.x = lerp(target.x, SPOT.rabbit.x, h);
        target.y = lerp(target.y, SPOT.rabbit.y - 70 * RABBIT, h);
      } else if (o.beat === 'reveal' || o.beat === 'guard') {
        target.zoom = still ? 1.55 : 1.55 + 0.13 * smooth((o.clock - 0.4) / 0.55);
        if (o.beat === 'guard' && !still) target.zoom = 1.68 + 0.04 * smooth(o.clock / 0.32);
        target.x = SPOT.rabbit.x;
        target.y = SPOT.rabbit.y - 80 * RABBIT;
      } else if (o.beat === 'mend' || (this.spliced && this.phase === 'outro')) {
        // Settle in before the first wrap, then leave time to see the finished joint.
        const h = this.spliced ? 1 - smooth((this.phaseTime - .95) / 1.55) : smooth(o.hold / .55);
        target.zoom = 1.05 + .69 * h;
        target.x = lerp(target.x, SPOT.splice.x, h);
        const gone = this.clap === null ? Infinity : this.clap - CLAP_CONTACT;
        const watching = !still && gone > WATCH_GO.after && gone < RUN_SECONDS;
        target.y = lerp(target.y - (watching ? WATCH_GO.lift : 0), SPOT.splice.y - 16, h);
      }
    }
    const k = 1 - Math.exp(-dt * (o.beat === 'reveal' || o.beat === 'guard' ? 9 : 5));
    this.cam.zoom = lerp(this.cam.zoom, target.zoom, k);
    this.cam.x = lerp(this.cam.x, target.x, k);
    this.cam.y = lerp(this.cam.y, target.y, k);
  }

  // ───────────────────────────── HUD ─────────────────────────────

  private syncHud(): void {
    this.opening.layer.hidden = this.phase !== 'play' || this.orchard.beat !== 'arrive' || this.orchard.walk > .01;
    const s = S();
    const o = this.orchard;

    const titleOn = this.phase === 'intro' && this.phaseTime > 0.3 && this.phaseTime < INTRO_SECONDS - 0.5;
    this.titleEl.classList.toggle('on', titleOn);

    const handsFree = this.clap === null || this.clap >= CLAP_SECONDS;
    const prompts = this.phase === 'play' && !this.paused && handsFree ? promptsOf(o) : [];
    const signature = prompts.map((p) => `${p.id}:${p.to ?? ''}`).join('|');
    if (signature !== this.promptSignature) {
      this.promptSignature = signature;
      this.promptEls.clear();
      replacePrompts(this.promptsEl, prompts.map((prompt) => this.buildPrompt(prompt)), this.root);
    }
    const held = this.held();
    for (const prompt of prompts) {
      const node = this.promptEls.get(prompt.id);
      if (!node) continue;
      node.style.setProperty('--p', String(clamp01(prompt.progress ?? 0)));
      const spec = SPEC[prompt.id];
      node.classList.toggle('held', spec.hold !== undefined && held[spec.hold]);
      if (prompt.id === 'saw' || prompt.id === 'tug') {
        const count = prompt.id === 'tug' ? o.tugs + '/' + ORCHARD.tugs : o.strokes + '/' + ORCHARD.sawStrokes;
        if (node.dataset.count !== count) {
          node.dataset.count = count;
          node.setAttribute('aria-description', count);
        }
      }
      if (prompt.id === 'saw') {
        node.classList.toggle('next-left', o.lastStroke !== 'left');
        node.classList.toggle('next-right', o.lastStroke === 'left');
      }
    }

    const bitten = o.infection > 0 || o.beat === 'clamped';
    const meterOn = bitten && this.phase === 'play' && (o.beat === 'clamped' || o.beat === 'loose' || o.beat === 'sawing');
    this.meterEl.classList.toggle('on', meterOn);
    if (meterOn) {
      const remaining = Math.ceil((1 - o.infection) / infectionPace(o));
      const seconds = remaining + ' s';
      if (this.countdown.textContent !== seconds) this.countdown.textContent = seconds;
      const unsafe = !o.tied && o.saw;
      const tag = o.tied ? s.orchard.tourniquet + ' ✓'
        : unsafe ? line('Sans garrot', 'No tourniquet') : o.rope ? line('Corde', 'Rope') : '';
      if (this.meterTag.textContent !== tag) this.meterTag.textContent = tag;
      this.meterEl.classList.toggle('unsafe', unsafe);
    }
    const caption = this.phase !== 'play' || meterOn ? ''
      : o.beat === 'arrive' && o.walk === 0 ? line('Caméra 4 · Examiner les détails', 'Camera 4 · Inspect the details')
      : o.beat === 'reveal' && o.clock >= FACE_REVEAL ? line('Il va bondir…', 'It’s about to leap…')
      : o.beat === 'guard' ? line('Protéger la gorge !', 'Guard your throat!')
      : o.beat === 'watch' && o.place === 'pole' && !o.heading && this.twitch > 0 ? line('L’oreille a bougé.', 'Its ear twitched.')
      : '';
    if (this.caption.textContent !== caption) this.caption.textContent = caption;
    this.caption.classList.toggle('urgent', o.beat === 'reveal' || o.beat === 'guard');
    this.meterEl.classList.toggle('tied', o.tied);
    this.meterEl.classList.toggle('high', o.infection > 0.7);
    this.meterFill.style.width = `${o.infection * 100}%`;

    const note = o.beat === 'bleeding' && this.phase === 'play' ? s.orchard.bleeding : this.phase === 'outro' && this.ending === 'maimed' && this.phaseTime > 3 ? s.orchard.later : '';
    if (this.noteEl.textContent !== note) this.noteEl.textContent = note;
    this.noteEl.classList.toggle('on', note !== '');
  }

  private buildPrompt(prompt: Prompt): HTMLElement {
    const s = S();
    const spec = SPEC[prompt.id];
    const label = prompt.id === 'go_left' || prompt.id === 'go_right' ? fmt(s.orchard.prompt.go, { place: prompt.to ? s.orchard.place[prompt.to] : '' }) : s.orchard.prompt[prompt.id];
    const keys = spec.keys.map((key) => el('kbd', { class: `key-${key}`, text: s.orchard.key[key] }));
    const node = el(
      'button',
      {
        class: `qte qte-${prompt.id}${spec.how ? ` how-${spec.how}` : ''}${spec.big ? ' big' : ''}`,
        style: { left: `${spec.at.x}px`, top: `${spec.at.y}px` },
      },
      [el('span', { class: 'keys' }, keys), el('span', { class: 'what' }, [label, spec.how ? el('small', { text: s.orchard.how[spec.how] }) : null])],
    );
    // The pointer alternates each stroke on its own. Only directional keys
    // require the player to alternate, or to press both hands together.
    if (spec.how === 'alternate' || spec.how === 'mash') node.dataset.touch = line('Tapoter', 'Tap repeatedly');
    bindPromptButton(node, this.promptsEl, prompt.id, !!spec.hold, code => this.promptDown(prompt.id, code));
    this.promptEls.set(prompt.id, node);
    return node;
  }

  // ───────────────────────────── Drawing ─────────────────────────────

  private drawSprite(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, height: number, options: { ax?: number; ay?: number; flip?: boolean; squash?: number; rot?: number; alpha?: number } = {}): void {
    const art = sprite(key);
    if (!art) return;
    const width = (art.w / art.h) * height;
    ctx.save();
    ctx.translate(x, y);
    if (options.rot) ctx.rotate(options.rot);
    ctx.scale((options.flip ? -1 : 1) * (options.squash ?? 1), 1);
    ctx.globalAlpha *= options.alpha ?? 1;
    ctx.drawImage(art.img, -width * (options.ax ?? 0.5), -height * (options.ay ?? 1), width, height);
    ctx.restore();
  }

  /** Draws a plate through a camera, then whatever stands in it, in the same space. */
  private drawShot(ctx: CanvasRenderingContext2D, shot: Shot, cam: Cam, alpha: number, props?: () => void, painting: CanvasImageSource | undefined = sprite(shot.plate)?.img): void {
    if (alpha <= 0) return;
    const top = -OVER * shot.focusY;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.transform(...shotTransform(shot, cam));
    if (painting) ctx.drawImage(painting, 0, top, PLATE.w, PLATE.h);
    else {
      ctx.fillStyle = '#2b3220';
      ctx.fillRect(0, top, PLATE.w, PLATE.h);
    }
    props?.();
    ctx.restore();
  }

  private shadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, alpha: number): void {
    ctx.save();
    ctx.fillStyle = `rgba(24, 22, 10, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private propsOf(place: Place): () => void {
    return () => {
      const ctx = this.app.ctx;
      const o = this.orchard;
      const taken = this.inFist();
      const there = (what: 'saw' | 'rope'): boolean => !o[what] || (this.take?.what === what && taken !== what);
      if (place === 'tree') {
        // Its shadow leaves the ground as the saw does.
        const shade = there('saw') ? 1 : taken === 'saw' ? this.handReach : 0;
        if (shade > 0) this.shadow(ctx, SPOT.saw.x - 34, SPOT.saw.y - 4, 74, 13, 0.4 * shade);
        if (there('saw')) this.drawThing(ctx, 'saw');
      }
      if (place === 'fence' && there('rope')) this.drawThing(ctx, 'rope');
      if (place === 'pole') {
        if (this.spliced || (o.beat === 'mend' && o.hold > 0)) this.drawSplice(ctx, this.spliced ? 1 : o.hold);
        this.drawRabbit(ctx);
      }
    };
  }

  /** The saw propped against the root, where it has been since the last pruning; the rope on its nail. The plates are painted without them. */
  private drawThing(ctx: CanvasRenderingContext2D, what: 'saw' | 'rope'): void {
    if (what === 'saw') this.drawSprite(ctx, 'orchard_items_saw', SPOT.saw.x, SPOT.saw.y, 318, { ax: 0.14, ay: 0.975, flip: true, rot: -0.1 });
    else this.drawSprite(ctx, 'orchard_items_rope', SPOT.nail.x - 6, SPOT.nail.y - 4, 292, { ax: 0.42, ay: 0.03, rot: Math.sin(this.time * 0.9) * 0.012 });
  }

  /** What the fist has closed on, for as long as it is on its way out of the picture. */
  private inFist(): 'saw' | 'rope' | null {
    return this.take && this.take.t >= TAKE_SECONDS * 0.5 ? this.take.what : null;
  }

  /** It leaves in the fist: from where it was, along the way the arm goes back (drawArm), trailing a little behind it. */
  private drawTaken(ctx: CanvasRenderingContext2D): void {
    const what = this.inFist();
    if (!what) return;
    const layer = this.groundShots().find((shot) => shot.place === (what === 'saw' ? 'tree' : 'fence'));
    if (!layer) return;
    const { tip, lean } = this.hand;
    const back = (1 - this.handReach) * ARM_TRAVEL;
    // The hand has risen to unhook it: the thing has too.
    const grip = this.onScreen(what === 'saw' ? SAW_GRIP : ROPE_GRIP);
    const fist = { x: tip.x - Math.sin(lean) * (FIST + back), y: tip.y + Math.cos(lean) * (FIST + back) };
    ctx.save();
    ctx.translate(fist.x, fist.y);
    ctx.rotate((what === 'saw' ? -0.5 : 0.4) * (1 - this.handReach));
    ctx.translate(-grip.x, -grip.y);
    ctx.transform(...shotTransform(layer.shot, layer.cam));
    this.drawThing(ctx, what);
    ctx.restore();
  }

  /** Clapped away: over the cable and up the meadow in leaps, into the grass at each landing, until the mist has it. */
  private drawRun(ctx: CanvasRenderingContext2D, seconds: number): void {
    const top = -OVER * SHOT.pole.focusY;
    // The push and the nearest landings leave clumps of grass where they were.
    for (const landing of RUN_LANDINGS) {
      const age = (seconds - landing.at) / .27;
      const size = runSize(landing.y);
      if (age >= 0 && age <= 1 && size > .3) this.drawLanding(ctx, landing.x, landing.y + top, age, size * 1.2);
    }
    const step = runAt(seconds);
    if (!step) return;
    const size = RABBIT * step.size;
    const air = 4 * step.phase * (1 - step.phase);
    const y = step.y + top;
    this.shadow(ctx, step.x, y - 3 * size, (44 - air * 12) * size, 8 * size, (.32 - air * .14) * step.alpha);
    // Painted bounds: off its haunches, stretched out, front paws down, hind feet past them, and off again.
    const frame = celAt(step.leap === 0 ? FIRST_BOUND : NEXT_BOUND, step.phase);
    const paws = pawGap(frame) / (CELS.bound.unit ?? 1) * size;
    if (!drawRabbitCel(ctx, 'bound', frame, step.x, y - step.hop + paws, size, step.alpha)) {
      this.drawSprite(ctx, 'orchard_rabbit_bolt', step.x, y - step.hop, 157 * size, { alpha: step.alpha, rot: lerp(-.18, .16, step.phase), squash: 1 + .11 * air });
    }
    // The blades in front of it, back over it where they are painted.
    const grass = sprite(RUN_GRASS.sprite);
    if (!grass) return;
    const row = clamp(Math.round(step.tufts - RUN_GRASS.top), 0, grass.h - 1);
    ctx.drawImage(grass.img, 0, row, grass.w, grass.h - row, RUN_GRASS.left, RUN_GRASS.top + top + row, grass.w, grass.h - row);
  }

  private drawRabbit(ctx: CanvasRenderingContext2D): void {
    const { x, y } = SPOT.rabbit;
    const still = calmMotion();
    if (this.clap !== null && this.clap >= CLAP_CONTACT) {
      if (still) this.drawSprite(ctx, 'orchard_rabbit_more_side', x, y, 172 * RABBIT, { alpha: 1 - smooth((this.clap - CLAP_CONTACT) / .44) });
      else this.drawRun(ctx, this.clap - CLAP_CONTACT);
      return;
    }
    // Everything it does on the flattened grass is laid at the size of its cels, and grown from the ground under it.
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(RABBIT, RABBIT);
    ctx.translate(-x, -y);
    this.drawSitting(ctx);
    ctx.restore();
  }

  private drawSitting(ctx: CanvasRenderingContext2D): void {
    const o = this.orchard;
    const { x, y } = SPOT.rabbit;
    const still = calmMotion();
    if (o.beat === 'arrive' || o.beat === 'watch' || (this.clap !== null && this.clap < CLAP_CONTACT)) {
      this.shadow(ctx, x, y - 3, 56, 11, 0.36);
      // Close up, it has stopped chewing. That should have been a warning.
      if (o.hold > 0.75 || this.twitch > 0) this.drawSprite(ctx, 'orchard_rabbit_more_ears', x, y, 172);
      else {
        const frame = !still && this.chewing > 0 ? CHEW_LOOP[Math.floor((.9 - this.chewing) * 10) % CHEW_LOOP.length]! : 0;
        if (!drawRabbitCel(ctx, 'chew', frame, x, y)) this.drawSprite(ctx, 'orchard_rabbit_back', x, y, 166);
      }
      return;
    }
    if (o.beat === 'reveal' && hasCels('turn')) {
      this.shadow(ctx, x, y - 3, 56, 11, 0.36);
      const c = o.clock;
      const frame = celAt(TURN, c);
      // It flinches back as the face shows: the only move not painted, a few pixels on the face cel.
      const recoil = !still && frame === 5 ? Math.sin(smooth((c - FACE_REVEAL) / (CROUCH - FACE_REVEAL)) * Math.PI) : 0;
      ctx.save();
      ctx.translate(x + 7 * recoil, y);
      ctx.rotate(-.065 * recoil);
      drawRabbitCel(ctx, 'turn', frame, 0, 0);
      ctx.restore();
    } else if (o.beat === 'reveal') {
      this.shadow(ctx, x, y - 3, 56, 11, 0.36);
      const c = o.clock;
      // Its weight stays over the same patch of grass as it turns, reveals its face and leans back.
      if (c < .36) {
        this.drawSprite(ctx, 'orchard_rabbit_more_ears', x, y, 172, { rot: still ? 0 : -.033 * smooth(c / .36) });
      } else if (c < FACE_REVEAL) {
        this.drawSprite(ctx, 'orchard_rabbit_more_side', x + 6, y, 174, { rot: still ? 0 : .055 * smooth((c - .36) / .38) });
      } else if (c < CROUCH) {
        const recoil = Math.sin(smooth((c - FACE_REVEAL) / (CROUCH - FACE_REVEAL)) * Math.PI);
        this.drawSprite(ctx, 'orchard_rabbit_infected', x + (still ? 0 : 7 * recoil), y, 182, { rot: still ? 0 : -.065 * recoil });
      } else {
        const sink = smooth((c - CROUCH) / (ORCHARD.revealSeconds - CROUCH));
        this.drawSprite(ctx, 'orchard_rabbit_more_snarl', x, y + 2, still ? 146 : lerp(153, 135, sink), { squash: still ? 1 : 1 + .13 * sink });
      }
    } else if (o.beat === 'guard' && !still) {
      const lift = smooth(o.clock / (ORCHARD.guardSeconds * LEAP_LIFT));
      this.shadow(ctx, x, y - 3, 56 - 19 * lift, 11 - 5 * lift, .36 * (1 - lift));
    }
  }

  private drawLanding(ctx: CanvasRenderingContext2D, x: number, y: number, age: number, scale: number): void {
    ctx.save();
    ctx.globalAlpha *= (1 - age) * .58;
    for (let i = 0; i < 5; i++) {
      const dx = (i - 2) * (3 + 15 * age);
      const dy = (i % 3 + 1) * 9 * Math.sin(age * Math.PI) + age * 5;
      ctx.fillStyle = i % 2 ? '#a59f6b' : '#66633d';
      ctx.fillRect(Math.round(x + dx * scale - age * 14), Math.round(y - dy * scale), Math.max(2, 5 * scale), 3 * scale);
    }
    ctx.restore();
  }

  /** Each tile replaces only the working length of cable on the painted pole plate. */
  private drawSplice(ctx: CanvasRenderingContext2D, progress: number): void {
    const sheet = sprite('orchard_cable_repair');
    if (!sheet) return;
    const frame = Math.round(clamp01(progress) * 29);
    const w = sheet.w / 6;
    const h = sheet.h / 5;
    ctx.drawImage(sheet.img, (frame % 6) * w, Math.floor(frame / 6) * h, w, h, 740, 436 - OVER * SHOT.pole.focusY, w, h);
  }

  private groundShots(): ShotLayer<Place>[] {
    const o = this.orchard;
    const still = calmMotion();
    const bob = still ? 0 : Math.sin(this.stride * Math.PI) * this.gaitWeight * 7;

    if (this.phase === 'intro' || o.beat === 'arrive') {
      // Out of the back door, toward the white dot at the foot of the pole.
      const w = smooth(o.walk);
      const zoom = 1.04 + (still ? 0 : Math.min(this.time, INTRO_SECONDS) * 0.012) + w * 0.82;
      const cam: Cam = { zoom, x: lerp(CX, SPOT.far.x, w), y: lerp(CY, SPOT.far.y - 20, w) + bob };
      const arriving = clamp01((o.walk - POLE_FADE_START) / (1 - POLE_FADE_START));
      const shots: ShotLayer<Place>[] = [{ shot: WIDE, cam, alpha: 1 }];
      if (arriving > 0) shots.push({ shot: SHOT.pole, place: 'pole', cam: { zoom: 1.24 - 0.2 * arriving, x: CX, y: CY + bob }, alpha: arriving });
      return shots;
    }

    // A head is never level: it tips with each step, and it trembles once the arm has been bitten.
    const roll = still ? 0 : Math.sin(this.stride * Math.PI) * this.gaitWeight * 0.007 + (o.infection > 0 ? Math.sin(this.time * 9) * 0.0025 * (1 + o.infection * 2) : 0);
    // Zoomed in a little further when tilted, so the corners never show.
    const cam: Cam = { zoom: this.cam.zoom + Math.abs(roll) * 2.4, x: this.cam.x, y: this.cam.y + bob, roll };
    if (o.heading !== null && o.walk > 0) {
      // A few steps sideways: this place slides out, the next one comes in from where we are going.
      const direction = Math.sign(PLACES.indexOf(o.heading) - PLACES.indexOf(o.place));
      const e = smooth(o.walk);
      const incoming = clamp01((e - 0.4) / 0.45);
      return [
        { shot: SHOT[o.place], place: o.place, cam: { zoom: cam.zoom + 0.12 * e, x: cam.x + direction * e * 240, y: cam.y, roll }, alpha: 1 },
        { shot: SHOT[o.heading], place: o.heading, cam: { zoom: cam.zoom + 0.12 * (1 - e), x: CX - direction * (1 - e) * 240, y: CY + bob, roll }, alpha: incoming },
      ];
    }
    return [{ shot: SHOT[o.place], place: o.place, cam, alpha: 1 }];
  }

  private drawGround(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    this.keepBetweenBars(ctx);
    for (const layer of this.groundShots()) {
      const { shot, cam, alpha, place } = layer;
      const props = place && this.propsOf(place);
      if (alpha < 1) this.drawShot(ctx, shot, cam, alpha, props);
      else this.drawShot(ctx, shot, cam, alpha, () => {
        this.drawAir(ctx, layer);
        props?.();
      }, barePlate(place));
    }
    ctx.restore();
  }

  /**
   * One comes to a stop through a dissolve. Seen through, what lies over a painting would show what it hides: until the
   * dissolve is over, it is the painting alone, and the wind rises from there.
   */
  private raiseWind(dt: number): void {
    const layers = this.groundShots();
    for (const place of PLACES) {
      const whole = layers.some((layer) => layer.place === place && layer.alpha === 1);
      this.wind[place] = whole ? Math.min(1, this.wind[place] + dt / WIND_RISES) : 0;
    }
  }

  /**
   * What the two black bars will cover is a sixth of the painting: it is not worth drawing. A blow shakes the picture under
   * them, and their own edge falls between two pixels of most screens: a little more than is seen is drawn.
   */
  private keepBetweenBars(ctx: CanvasRenderingContext2D): void {
    const loose = Math.ceil(this.shake) + 1;
    ctx.beginPath();
    ctx.rect(-loose, BAR - loose, STAGE_W + 2 * loose, STAGE_H - 2 * (BAR - loose));
    ctx.clip();
  }

  /** What the wind moves in a painting, laid over it in its own pixels. */
  private drawAir(ctx: CanvasRenderingContext2D, { shot, place }: ShotLayer<Place>, time = this.time, acts = OPENING): void {
    ctx.save();
    ctx.translate(0, -OVER * shot.focusY);
    if (place) drawStop(ctx, place, time, smooth(this.wind[place]));
    else drawYard(ctx, time, acts);
    ctx.restore();
  }

  /** The wide view in the frame of a clue. The scene's clock stands while one is open: the wind, the leaves and the rabbit go on from there. */
  private paintClue(ctx: CanvasRenderingContext2D, index: number, seconds: number | null, dt: number): void {
    const layer = this.groundShots()[0];
    if (!layer) return;
    const acts = index === 0 ? overheard(this.time) : OPENING;
    const air = seconds === null ? undefined : () => this.drawAir(ctx, layer, this.time + seconds, acts);
    this.atmo.update(dt);
    this.drawShot(ctx, layer.shot, layer.cam, 1, air, air && barePlate());
    this.atmo.drawBack(ctx);
    // Its leaves are a few flat strokes, made to be seen from afar. This close, only the painted ones go by.
    if (!air) this.atmo.drawFront(ctx);
    this.drawVeil(ctx);
  }

  /** The grass and overhanging bough are by the back door. Walk past them before the pole comes into view. */
  private drawForeground(ctx: CanvasRenderingContext2D): void {
    const o = this.orchard;
    if (o.beat !== 'arrive' || o.walk >= POLE_FADE_START) return;
    const still = calmMotion();
    const bob = still ? 0 : Math.sin(this.stride * Math.PI) * this.gaitWeight * 12;
    const progress = o.walk / POLE_FADE_START;
    const push = still ? 0 : smooth(progress);
    ctx.save();
    this.keepBetweenBars(ctx);
    ctx.globalAlpha *= 1 - smooth((progress - 0.35) / 0.65);
    drawNearGrass(ctx, 'orchard_fg_grass_a', 96 - 400 * push, STAGE_H + 84 + bob, 590, this.time);
    drawNearGrass(ctx, 'orchard_fg_grass_b', 1196 + 400 * push, STAGE_H + 80 + bob, 560, this.time);
    drawNearBough(ctx, 1072 + 220 * push, -34 - 170 * push + bob * 0.4, 268, this.time);
    ctx.restore();
  }

  /** How he sees the branches: swaying, jolted by every stroke, and with his eyes going to the apple. */
  private canopyView(): Cam {
    if (calmMotion()) return { zoom: 1.2, x: CX, y: CY };
    const o = this.orchard;
    const fall = o.beat === 'bleeding' ? clamp01(o.clock / ORCHARD.bleedSeconds) : this.ending === 'bled' ? 1 : 0;
    const roll = Math.sin(this.time * 1.3) * 0.02 + this.sawSwing * (this.sawSide === 'left' ? -0.02 : 0.02) + fall * 0.22;
    const zoom = 1.2 + fall * 0.35 + Math.sin(this.time * 0.8) * 0.01;
    // The painting ends a little past the apple: however he is shaken, its edge stays out of sight.
    const last = PLATE.w - (CX * Math.cos(roll) + CY * Math.abs(Math.sin(roll)) + this.shake) / zoom;
    const x = CX + gaze(this.lookedUp, fall) + Math.sin(this.time * 0.9) * 14;
    return { zoom, roll, x: Math.min(x, last), y: CY + Math.cos(this.time * 0.7) * 10 };
  }

  /** What hangs in the painting of the branches, cut loose. Without it, and with motion reduced, the painting stays whole and still. */
  private canopyArt(): ReturnType<typeof sprite> {
    return calmMotion() ? undefined : sprite(CANOPY_SPRITE);
  }

  /** The branches over him, and what every stroke shakes in them, `since` seconds after they came into sight. */
  private drawBranches(ctx: CanvasRenderingContext2D, cam: Cam, alpha: number, since: number): void {
    const art = this.canopyArt(), plate = sprite(CANOPY.plate);
    const bare = this.bareCanopy ??= plate && art ? bared(plate, art, PLATE.w, PLATE.h) : null;
    if (!art || !bare) {
      this.drawShot(ctx, CANOPY, cam, alpha);
      return;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.transform(...shotTransform(CANOPY, cam));
    ctx.translate(0, -OVER * CANOPY.focusY);
    ctx.drawImage(bare, 0, 0);
    drawHanging(ctx, art, this.time, this.strokes, since);
    ctx.restore();
  }

  /** The apple he holds on to stays clear while the red and the white come over everything else. The dark takes it too. */
  private drawClearApple(ctx: CanvasRenderingContext2D): void {
    const o = this.orchard, art = this.canopyArt();
    if (!art || o.strokes === 0 || this.canopy === 0) return;
    const dark = o.beat === 'bleeding' ? clamp01(o.clock / ORCHARD.bleedSeconds) ** 2
      : this.ending === 'maimed' ? clamp01((this.phaseTime - 1.6) / 1.2)
      : this.ending === 'bled' ? 1 : 0;
    ctx.save();
    ctx.globalAlpha = .9 * smooth(o.strokes / ORCHARD.sawStrokes) * this.canopy * (1 - dark);
    this.jolt(ctx);
    ctx.transform(...shotTransform(CANOPY, this.canopyView()));
    ctx.translate(0, -OVER * CANOPY.focusY);
    drawApple(ctx, art, this.time, this.strokes);
    ctx.restore();
  }

  /** The bitten arm with the infection drawn into it, clipped to the arm itself. */
  private armLayer(tied: boolean, infection: number, pulse: number, knot = 0): HTMLCanvasElement | null {
    // While the knot is being pulled, the rope goes on in painted steps over the bitten arm (once round, three turns).
    const step = !tied && knot > .12 ? (knot < .55 ? 1 : 2) : 0;
    const art = step ? celArt('tie', step) : sprite(tied ? 'orchard_arm_tied' : 'orchard_arm_bitten');
    if (!art) return null;
    const canvas = this.armCanvas;
    if (canvas.width !== art.w || canvas.height !== art.h) {
      canvas.width = art.w;
      canvas.height = art.h;
    }
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.clearRect(0, 0, art.w, art.h);
    g.drawImage(art.img, 0, 0, art.w, art.h);
    const fingers = step || calmMotion() ? undefined : sprite(HAND_SPRITE);
    // The knot takes half its strength away, and it keeps still while the rope is drawn round the arm.
    const hand = fingers && unruly(this.time, infection, (tied ? .5 : 1) * (1 - smooth(this.knotPose / .12)));
    if (fingers && hand) drawHand(g, fingers, tied, hand);
    drawArmInfection(g, infection, pulse, tied, hand && onHand(hand, tied));
    return canvas;
  }

  /** The rabbit in the air, at his eyes. `caught`: how far the arm coming up has turned it aside, its teeth on `bite`. */
  private drawAttack(ctx: CanvasRenderingContext2D, t: number, caught = 0, bite: Point = { x: CX, y: CY }): void {
    const foot = this.onScreen(SPOT.rabbit);
    if (calmMotion()) {
      this.drawSprite(ctx, 'orchard_rabbit_more_leap', foot.x, foot.y - 115 * RABBIT, 270 * RABBIT, { ay: .5, alpha: 1 - caught });
      return;
    }
    const rise = smooth(t / LEAP_LIFT);
    const rush = Math.pow(clamp01((t - LEAP_LIFT) / (1 - LEAP_LIFT)), 1.8);
    const crouching = rise < .34;
    const crouchHeight = foot.y - this.onScreen({ x: SPOT.rabbit.x, y: SPOT.rabbit.y - 135 * RABBIT }).y;
    const airborne = lerp(crouchHeight, 304 * RABBIT, rise);
    const fromY = foot.y - lerp(crouchHeight / 2, 130 * RABBIT, rise);
    // Its jaws are a tenth of its height right of the middle of the leaping cels, and a little above it.
    const x = lerp(lerp(foot.x, CX, rush), bite.x - .1 * CAUGHT_HEIGHT, caught);
    const y = lerp(lerp(fromY, CY + 24, rush), bite.y + .04 * CAUGHT_HEIGHT, caught);
    const height = lerp(lerp(airborne, 1020, rush) + Math.max(0, t - 1) * 650, CAUGHT_HEIGHT, caught);
    if (hasCels('leap')) {
      // Painted: crouched, pushing off, leaving the ground, stretching out, at the eyes, jaws wide. The crouch is the
      // reveal's last cel, so the jump starts on the picture the turn ended on.
      const leap = rise < .34 ? 0 : rise < .72 ? 1 : rush < .12 ? 2 : rush < .3 ? 3 : rush < .62 ? 4 : 5;
      // Caught before it had left the ground, it goes through the same leap on its way to the arm.
      const frame = caught > 0 ? Math.max(leap, celAt(CAUGHT_LEAP, caught)) : leap;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-.06 * caught);
      drawFlyingCel(ctx, 'leap', frame, 0, 0, height);
      ctx.restore();
      return;
    }
    const art = crouching ? 'orchard_rabbit_more_snarl' : rush < .16 ? 'orchard_rabbit_more_leap' : 'orchard_rabbit_lunge';
    this.drawSprite(ctx, art, x, y, height, { ay: .5, squash: crouching ? 1.12 : 1, rot: -.06 * caught, alpha: 1 - smooth((caught - .64) / .36) });
  }

  /** What it is taken apart into so that it can fight. Without it, and with motion reduced, it hangs there as it was painted. */
  private fightArt(): ReturnType<typeof sprite> {
    return calmMotion() ? undefined : sprite(FIGHT_SPRITE);
  }

  /** Where the guard arm is drawn: the same place for the arm and for the rabbit hanging on it. */
  private guardPlace(contact: number, recoil: number, shiver: number, still: boolean): { x: number; y: number; rot: number } {
    const give = this.fightArt() ? wrenched(this.hung, this.tugs) : { x: 0, y: 0, turn: still ? 0 : -this.kick * .07 };
    return {
      x: -34 - recoil * 27 + shiver * this.shake * .3 + give.x,
      y: STAGE_H + 92 + (1 - contact) * 720 + recoil * 48 + give.y,
      rot: still ? 0 : give.turn - .08 * recoil + shiver * .008,
    };
  }

  /** The guard arm without the rabbit (tools/orchard-cels.py guard), and the rabbit alone, fighting where it hangs on it. */
  private drawGuard(ctx: CanvasRenderingContext2D, place: { x: number; y: number; rot: number }, layers: { bitten: boolean; rabbit: boolean }): void {
    const art = sprite(CELS.guard.sprite);
    if (!art) return;
    const scale = 810 / CELS.guard.cellH;
    ctx.save();
    ctx.translate(place.x, place.y);
    ctx.rotate(place.rot);
    drawCelAt(ctx, 'guard', 0, 0, -810, scale);
    const fight = this.fightArt();
    if (fight) {
      ctx.translate(0, -810);
      ctx.scale(scale, scale);
      if (!layers.bitten) drawUnbitten(ctx, fight);
      if (layers.rabbit) drawRabbitFight(ctx, fight, fighting(this.hung, this.tugs));
      drawDrops(ctx, this.hung, this.tugs);
    } else if (layers.rabbit) drawCelAt(ctx, 'guard', 1, 0, -810, scale);
    ctx.restore();
  }

  /** A point of the guard sprite, in its own pixels, on the stage. */
  private onGuard(place: { x: number; y: number; rot: number }, u: number, v: number): Point {
    const scale = 810 / CELS.guard.cellH;
    const lx = u * scale;
    const ly = v * scale - 810;
    return { x: place.x + lx * Math.cos(place.rot) - ly * Math.sin(place.rot), y: place.y + lx * Math.sin(place.rot) + ly * Math.cos(place.rot) };
  }

  /** What the player sees of himself: the arm, the rabbit on it, the saw. */
  private drawBody(ctx: CanvasRenderingContext2D): void {
    const o = this.orchard;
    const still = calmMotion();
    const shiver = still ? 0 : Math.sin(this.time * 35) * .68 + Math.sin(this.time * 57) * .32;

    if (o.beat === 'guard' || this.ending === 'throat') {
      // Straight at the eyes, teeth first.
      const t = this.ending === 'throat' ? 1 + this.phaseTime * 2.2 : o.clock / ORCHARD.guardSeconds;
      this.drawAttack(ctx, t);
      return;
    }

    if (o.beat === 'clamped' && hasCels('guard')) {
      // The arm swings up into view and the rabbit flies at it: teeth and sleeve get to the same point together, and from
      // then on it hangs there. Both are drawn from that point, so nothing jumps from one painting to the other.
      const caught = still ? 1 : clamp01(o.clock / CATCH_SECONDS);
      const recoil = still ? 0 : Math.sin(Math.PI * smooth((o.clock - .12) / .26));
      if (caught < 1) this.drawAttack(ctx, this.interceptedAt, caught, this.onGuard(this.guardPlace(1, recoil, shiver, still), ...JAWS_ON_ARM));
      this.drawGuard(ctx, this.guardPlace(smooth(caught), recoil, shiver, still), { bitten: caught === 1, rabbit: caught === 1 });
      return;
    }

    if (o.beat === 'clamped') {
      const contact = still ? 1 : smooth(o.clock / CATCH_SECONDS);
      const recoil = still ? 0 : Math.sin(Math.PI * smooth((o.clock - .12) / .26));
      if (contact < 1) this.drawAttack(ctx, this.interceptedAt, contact, this.onGuard(this.guardPlace(1, recoil, shiver, still), ...JAWS_ON_ARM));
      this.drawSprite(ctx, 'orchard_arm_guard', -34 - recoil * 27 + shiver * this.shake * .3, STAGE_H + 92 + (1 - contact) * 306 + recoil * 48, 810, {
        ax: 0,
        ay: 1,
        rot: still ? 0 : -this.kick * 0.07 - .08 * recoil + shiver * .008,
        alpha: still ? 1 : smooth((contact - .3) / .7),
      });
      return;
    }

    if (this.fling !== null && this.fling < FLING_SECONDS) {
      // Torn off and thrown: the arm goes down, the rabbit goes over the grass and out of the picture.
      const t = this.fling / FLING_SECONDS;
      const drop = this.fling / ARM_BACK;
      if (!still && hasCels('guard') && hasCels('tumble')) {
        // The arm drops away; the rabbit, torn off where it hung, tumbles over the grass on its painted cels.
        const start = this.guardPlace(1, 0, 0, false);
        const fight = this.fightArt();
        if (!fight) start.rot = 0;
        if (drop < 1) this.drawGuard(ctx, { x: start.x - drop * 160, y: start.y + drop * drop * 860, rot: start.rot - drop * .5 }, { bitten: true, rabbit: false });
        const [x0, y0, x1, y1] = TUMBLE_ON_ARM.guardBox;
        const from = this.onGuard(start, (x0 + x1) / 2, (y0 + y1) / 2);
        // The cel is drawn so the rabbit of its first frame is exactly as large as on the arm.
        const onArm = CELS.tumble.cellH * (810 / CELS.guard.cellH) / TUMBLE_ON_ARM.cellScale;
        const frame = t < .06 ? 0 : Math.min(5, 1 + Math.floor((t - .06) / .94 * 5));
        ctx.save();
        ctx.translate(lerp(from.x, FLUNG.x, t), lerp(from.y, FLUNG.y, t) - Math.sin(t * Math.PI) * 190);
        ctx.rotate(start.rot + t * 1.6);
        if (fight && frame === 0) {
          // It leaves the arm in the very pose it was fighting in.
          const size = 810 / CELS.guard.cellH * lerp(1, FLUNG.size, t);
          ctx.scale(size, size);
          ctx.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
          drawRabbitFight(ctx, fight, fighting(this.hung, this.tugs));
        } else drawFlyingCel(ctx, 'tumble', frame, 0, 0, onArm * lerp(1, FLUNG.size, t));
        ctx.restore();
      } else if (!still) {
        if (drop < 1) this.drawSprite(ctx, 'orchard_arm_guard', -34 - drop * 160, STAGE_H + 92 + drop * drop * 860, 810, { ax: 0, ay: 1, rot: -drop * 0.5 });
        this.drawSprite(ctx, 'orchard_rabbit_bolt', lerp(330, FLUNG.x, t), lerp(430, FLUNG.y, t) - Math.sin(t * Math.PI) * 190, 330 * lerp(1, FLUNG.size, t), { ay: 0.5, rot: t * 7 });
      }
    }

    if (o.beat === 'loose' || (o.beat === 'sawing' && this.canopy < 1) || this.ending === 'turned') {
      const rise = still || this.fling === null ? 1 : smooth((this.fling - ARM_BACK) / 0.5);
      const knot = o.hold > 0 && o.rope && !o.tied ? o.hold : 0;
      const layer = this.armLayer(o.tied, o.infection, still ? 0 : this.pulse, knot);
      if (layer && rise > 0) {
        const height = 610;
        const width = (layer.width / layer.height) * height;
        const tremble = 0.6 + o.infection * 2.2;
        ctx.save();
        ctx.globalAlpha = 1 - this.canopy;
        const bob = still ? 0 : Math.sin(this.stride * Math.PI) * this.gaitWeight * 14;
        // The arm drawn toward the knot eases back once it is tied, rather than snapping back.
        const pull = this.knotPose;
        ctx.translate(352 + pull * 60 + shiver * tremble, STAGE_H + 46 + (1 - rise) * 520 + bob - pull * 30);
        const sway = still ? 0 : Math.sin(this.time * 1.7) * 0.02 + shiver * tremble * .002;
        ctx.rotate(0.07 + pull * 0.16 + sway);
        // The tied arm's painting stands a little left in its picture: shifted, it is the same arm as the bitten one.
        const shift = o.tied && sprite('orchard_cels_tie') ? TIED_SHIFT * height / 640 : 0;
        ctx.drawImage(layer, -width / 2 + shift, -height, width, height);
        ctx.restore();
      }
    }

    // The right hand: offered, reaching, pulling, twisting.
    if (this.clap !== null && this.clap < CLAP_SECONDS) {
      this.drawClap(ctx, this.clap);
    } else if (this.handReach > 0 && this.canopy < 1) {
      this.drawTaken(ctx);
      const repairing = o.beat === 'mend' || this.spliced;
      const tapeHand = repairing && sprite('orchard_tape_hand');
      drawArm(ctx, tapeHand || this.reachingHand() || sprite('desk_hand_open'), this.hand.tip, {
        height: repairing ? 515 : 610, lean: this.hand.lean, reach: this.handReach, alpha: 1 - this.canopy,
        // The tape tongue protrudes to the left of the fingers.
        ...(tapeHand ? { contact: { x: .035, y: .023 } } : {}),
      });
    }

    if (o.beat === 'sawing' || (this.phase === 'outro' && this.ending === 'maimed' && this.phaseTime < 0.5)) {
      // Only the top of the saw's frame comes into view, going one way and the other.
      const side = this.sawSide === 'left' ? -1 : this.sawSide === 'right' ? 1 : 0;
      const swing = side * (1 - this.sawSwing) * 86;
      ctx.save();
      ctx.globalAlpha = this.canopy;
      this.drawSprite(ctx, 'orchard_items_saw', CX + 60 + swing, STAGE_H + 214 + this.sawSwing * 12, 520, { ax: 0.5, ay: 1, rot: -1.15 + side * 0.03 });
      ctx.restore();
    }
  }

  /**
   * The right hand on its painted cels: relaxed as it comes up, opening as it goes out (the open hand is the title
   * desk's), closed on what it takes and on the rope it pulls.
   */
  private reachingHand(): { img: CanvasImageSource; w: number; h: number } | undefined {
    const o = this.orchard;
    const grip = (this.take && this.take.t >= TAKE_SECONDS * .5) || (o.beat === 'loose' && o.hold > 0 && o.rope && !o.tied);
    const open = this.handReach < .4 ? 0 : this.handReach < .8 ? 1 : 2;
    return celArt('reach', grip ? 3 : open);
  }

  private drawClap(ctx: CanvasRenderingContext2D, t: number): void {
    if (hasCels('clap')) {
      // Six painted moments, each shown until halfway to the next: rising, raised, swinging in, palms together,
      // sprung apart, dropping. The forearms come up into view and go back down the way the older clap had them.
      const lift = smooth(t / CLAP_READY);
      const lower = smooth((t - CLAP_CONTACT - 0.08) / (CLAP_SECONDS - CLAP_CONTACT - 0.08));
      const drop = 278 * (1 - lift) + 312 * lower;
      let frame = 0;
      while (frame < CLAP_KEYS.length - 1 && t >= (CLAP_KEYS[frame]! + CLAP_KEYS[frame + 1]!) / 2) frame++;
      const w = CELS.clap.cellW * CLAP_SCALE;
      const h = CELS.clap.cellH * CLAP_SCALE;
      drawCelAt(ctx, 'clap', frame, CX - w / 2, CLAP_CUT + drop - h, CLAP_SCALE);
      return;
    }
    const hand = sprite('orchard_clap');
    const lift = smooth(t / CLAP_READY);
    const strike = smooth((t - CLAP_READY) / (CLAP_CONTACT - CLAP_READY));
    // Hold palm contact for a frame even at 20 fps, then let the wrists spring apart.
    const rebound = smooth((t - CLAP_CONTACT - 0.05) / 0.12);
    const lower = smooth((t - CLAP_CONTACT - 0.08) / (CLAP_SECONDS - CLAP_CONTACT - 0.08));
    const gap = 175 + 32 * lift - 184 * strike + 74 * rebound + 90 * lower;
    const y = 738 - 278 * lift - 38 * strike + 12 * rebound + 312 * lower;
    const lean = 0.38 - 0.35 * strike + 0.28 * rebound;
    drawArm(ctx, hand, { x: CX - gap, y: y + 4 }, { height: 590, lean, mirror: true });
    drawArm(ctx, hand, { x: CX + gap, y }, { height: 590, lean: -lean });
  }

  private drawVeil(ctx: CanvasRenderingContext2D): void {
    const o = this.orchard;
    const edge = (r: number, g: number, b: number, alpha: number, inner: number): void => {
      if (alpha <= 0) return;
      const gradient = ctx.createRadialGradient(CX, CY, STAGE_H * inner, CX, CY, STAGE_W * 0.62);
      gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
      gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${clamp01(alpha)})`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    };
    const flat = (color: string, alpha: number): void => {
      if (alpha <= 0) return;
      ctx.globalAlpha = clamp01(alpha);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      ctx.globalAlpha = 1;
    };

    // A little dread at the edges all along, more once it has turned round.
    edge(8, 10, 6, o.beat === 'reveal' || o.beat === 'guard' ? 0.75 : 0.34, 0.42);
    // The cold tint enters from the bitten side as the edges close in.
    if (o.infection > 0 && this.ending !== 'maimed' && o.beat !== 'bleeding' && this.ending !== 'bled') {
      const pressure = smooth(o.infection);
      const pulse = calmMotion() ? 0 : this.pulse * pressure;
      edge(13, 27, 24, .12 + pressure * .73 + pulse * .1, .54 - pressure * .34);
      const tint = ctx.createLinearGradient(0, STAGE_H, STAGE_W * .66, STAGE_H * .6);
      tint.addColorStop(0, `rgba(27, 28, 47, ${pressure * .33})`);
      tint.addColorStop(1, 'transparent');
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }
    edge(150, 12, 8, this.red * 0.75 + (o.beat === 'clamped' ? 0.18 + this.pulse * 0.1 : 0), 0.3);
    if (o.beat === 'sawing') flat('#1a0503', (o.strokes / ORCHARD.sawStrokes) * 0.34);
    if (o.beat === 'bleeding') {
      const t = clamp01(o.clock / ORCHARD.bleedSeconds);
      edge(0, 0, 0, 0.5 + t * 0.9, 0.5 - t * 0.48);
      flat('#000', t * t * 0.85);
    }
    if (calmMotion()) edge(103, 32, 15, this.white * .38, .38);
    else flat('#fff', this.white);

    if (this.phase === 'intro') flat('#000', 1 - this.phaseTime / 1.4);
    if (this.phase === 'outro' && this.ending) {
      const t = this.phaseTime;
      switch (this.ending) {
        case 'spared':
          break;
        case 'maimed':
          if (calmMotion()) flat('#000', clamp01(t / 2.8));
          else {
            flat('#fff', clamp01(t / 0.9) * (1 - clamp01((t - 1.6) / 1.2)));
            flat('#000', clamp01((t - 1.6) / 1.2));
          }
          break;
        case 'throat':
          flat('#3a0604', clamp01(t / 0.25));
          flat('#000', clamp01((t - 0.5) / 0.9));
          break;
        case 'turned':
          edge(6, 20, 8, 1, 0.5 - clamp01(t / 2) * 0.5);
          flat('#040c05', clamp01((t - 0.8) / 1.6));
          break;
        case 'bled':
          flat('#000', 0.85 + clamp01(t / 1.2) * 0.15);
          break;
      }
    }
    if (this.phase === 'card') {
      const laid = cardLaid(this.phaseTime), fainted = this.ending === 'maimed';
      // He had passed out: the branches come back from the dark.
      if (fainted) flat('#000', 1 - laid);
      flat('#0a0806', (fainted ? 0.62 : 0.4) * laid * this.shade());
    }
  }

  /** What shakes him shakes all he sees. */
  private jolt(ctx: CanvasRenderingContext2D): void {
    if (!calmMotion()) ctx.translate(Math.sin(this.time * 49) * this.shake, Math.sin(this.time * 61) * this.shake * .64);
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    const shown = !(this.phase === 'outro' && this.ending === 'throat' && this.phaseTime > 1.5);
    if (shown) {
      ctx.save();
      this.jolt(ctx);
      // He comes to on his back under the apple tree: the branches, and no plate with the rabbit painted back in it.
      if (this.phase === 'card' && this.ending === 'maimed') this.drawBranches(ctx, { zoom: 1.08 + (calmMotion() ? 0 : 0.04 * (1 - Math.exp(-this.phaseTime / 10))), x: CX, y: CY }, 1, this.phaseTime);
      else {
        if (this.canopy < 1) this.drawGround(ctx);
        // Looking anywhere but down.
        if (this.canopy > 0) this.drawBranches(ctx, this.canopyView(), this.canopy, this.lookedUp);
      }
      const slide = -(this.cam.x - CX) * 0.5;
      this.atmo.drawBack(ctx, slide, this.phase === 'card' ? 0.5 : 1 - this.canopy * 0.6);
      if (this.phase !== 'card') this.drawForeground(ctx);
      this.atmo.drawFront(ctx, slide * 1.6);
      ctx.restore();
      if (this.phase !== 'card') this.drawBody(ctx);
    }
    this.drawVeil(ctx);
    if (this.phase !== 'card') this.drawClearApple(ctx);

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, STAGE_W, BAR);
    ctx.fillRect(0, STAGE_H - BAR, STAGE_W, BAR);
  }
}
