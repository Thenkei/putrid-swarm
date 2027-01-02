import { discover } from './scene-evidence';
import { remembers } from '../core/band';
import { chapterLook, chapterReport } from './chapter-look';
// The shed, the morning after night 4: a cut-scene that is played.
//
// core/shed.ts decides what every input does. This file frames it (a wide shot from the door, three places,
// a bare wall to look at while the current runs), makes it heard, and puts the keys on screen. Nothing
// here changes the campaign except `settle`, once, at the very end.

import { PLATE, OVER, pointOnShot, shotTransform, type Cam, type Shot, type ShotLayer } from './shot-camera';
import { PauseMenu } from './pause';
import chainLinks from '../render/shed-chain.webp';
import leadSleeves from '../render/shed-lead-sleeves.webp';
import openLock from '../render/shed-padlock.webp';
import bakerHands from '../assets/baker-hands.webp';
import { calmMotion } from '../render/lighting';
import { contactShadow } from '../render/shadows';
import HANDS from '../render/fp-hands.json';
import { BAKER, Beast, EXIT, LOOPS, SEATED as SEAT_UNITS, cycleIndex, frameAt, headUp, homeward, pathBetween, rising, sequence, sipping, type BakerFrame, type Pose, type Step } from '../render/shed-baker';
import { BakerFace, FACE_SPRITE, SNARL, drawFaceOver, drawKnockedLock, drawWater, type Jaw } from '../render/baker-face';
import { lipsOf } from '../render/talking';
import { bindPromptButton, promptLayer, replaceAnswers, replacePrompts } from './prompt-pointer';
import { BOSS_NIGHT } from '../core/data/locations';
import { markEpic } from '../core/epics';
import { clockLabel, settleShed } from '../core/game';
import { hasLeftArm, ORCHARD } from '../core/orchard';
import {
  ENDINGS,
  PLACES,
  SHED,
  canAsk,
  carriesWifeNote,
  doing,
  isShedFate,
  press,
  promptsOf,
  resultOf,
  shedInYard,
  silenceCeilingOf,
  startShed,
  tick,
  voiceSeconds,
  replySeconds,
  zoneOf,
  type Cue,
  type Ending,
  type Held,
  type Item,
  type Place,
  type Press,
  type Prompt,
  type PromptId,
  type Question,
  type Shed,
  type Zone,
} from '../core/shed';
import { shedWhen } from './shed-clock';
import { endingId } from '../core/endings';
import { endingsTally, rememberEnding as remember } from '../engine/progress';
import type { GameState } from '../core/types';
import { STAGE_H, STAGE_W, type App, type Scene } from '../engine/app';
import { sprite, warmArt } from '../engine/assets';
import { artOf } from '../render/art-sets';
import { audio } from '../engine/audio';
import { el } from '../engine/dom';
import { onPointed, pointedAt, reached } from '../engine/pointing';
import { svg } from '../engine/svg';
import { S, fmt, durationLabel, line } from '../engine/i18n';
import { hush, pickLine, say, sayAny, showSubtitle, type VoiceId } from '../engine/voice';
import { Atmosphere, drawArm } from './atmosphere';
import { cardLaid } from './common';
import { goDay, goEnd, goTitle } from './flow';
import { outlinePath, type PlaceOutline } from './place-things';
import './orchard.css';
import './shed.css';

// ───────────────────────────── Framing ─────────────────────────────

const BAR = 54;
const POST_FADE_START = .74;
const CX = STAGE_W / 2;
const CY = STAGE_H / 2;

const WIDE: Shot = { plate: 'plate_shed', focusY: 0.5 };
const WALL: Shot = { plate: 'plate_shed_wall', focusY: 0.5 };
const SHOT: Readonly<Record<Place, Shot>> = {
  bench: { plate: 'plate_shed_bench', focusY: 0.55 },
  post: { plate: 'plate_shed_post', focusY: 0.62 },
  shelf: { plate: 'plate_shed_shelf', focusY: 0.5 },
};

interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * What lies on the bench in its picture, as rectangles of that picture (in its 1280 × 853 pixels).
 * Once one is picked up, the same rectangle of the bare bench is painted over it, edges feathered.
 */
const BENCH_ITEMS: Readonly<Record<'leads' | 'hammer', { readonly x: number; readonly y: number; readonly w: number; readonly h: number }>> = {
  leads: { x: 290, y: 416, w: 350, h: 228 },
  hammer: { x: 628, y: 438, w: 344, h: 166 },
};
const BENCH_BARE = 'plate_shed_bench_bare';
// Match the painted objects and the hand animation. Only reversible pickups
// live on the scenery. Using a tool on the baker requires a separate action.
const SUPPLIES = {
  ...BENCH_ITEMS,
  bowl: { x: 18, y: 205, w: 228, h: 329 },
  flour: { x: 250, y: 227, w: 188, h: 273 },
};
/** Their outlines as they are painted, in the same pixels: what lights up under the hand, and what it can take hold of. */
const OUTLINES: Readonly<Record<keyof typeof SUPPLIES, PlaceOutline>> = {
  leads: [[380, 444], [400, 439], [425, 436], [445, 438], [465, 443], [485, 451], [502, 462], [525, 460], [548, 463], [570, 470], [590, 481], [606, 496], [618, 514], [624, 531], [621, 544], [610, 550],
    [590, 553], [602, 566], [614, 579], [618, 589], [615, 598], [605, 602], [596, 601], [572, 590], [546, 578], [543, 563], [528, 561], [505, 565], [484, 567], [500, 576], [518, 583], [531, 592],
    [532, 604], [525, 615], [505, 616], [480, 611], [458, 614], [420, 618], [397, 619], [370, 618], [348, 614], [330, 607], [318, 596], [315, 585], [320, 574], [332, 565], [350, 560], [380, 557]],
  hammer: [[646, 527], [650, 515], [660, 507], [671, 505], [666, 500], [668, 490], [675, 480], [686, 470], [702, 463], [722, 460], [748, 460], [767, 462], [769, 472], [752, 474], [728, 477], [748, 478],
    [768, 480], [767, 492], [745, 493], [790, 503], [830, 512], [880, 520], [912, 528], [934, 534], [942, 546], [938, 562], [930, 573], [914, 579], [890, 574], [850, 560], [800, 544], [760, 531],
    [735, 525], [716, 525], [711, 528], [700, 525], [693, 527], [687, 541], [679, 550], [668, 552], [655, 548], [648, 539]],
  bowl: [[46, 248], [57, 230], [68, 212], [82, 209], [115, 205], [142, 205], [168, 207], [190, 209], [201, 215], [212, 236], [220, 249], [236, 256], [244, 267], [246, 282], [246, 498], [242, 514],
    [230, 523], [200, 530], [150, 536], [130, 541], [112, 540], [60, 531], [38, 525], [27, 511], [21, 494], [21, 275], [26, 262], [36, 252]],
  flour: [[243, 264], [256, 250], [272, 238], [287, 233], [320, 234], [337, 241], [352, 248], [368, 250], [374, 232], [383, 208], [391, 198], [401, 199], [405, 207], [402, 218], [394, 238], [385, 259],
    [404, 272], [418, 283], [431, 293], [435, 306], [436, 330], [440, 347], [427, 351], [434, 372], [438, 398], [435, 430], [444, 449], [443, 463], [455, 475], [467, 487], [440, 491], [410, 497],
    [370, 502], [325, 505], [308, 499], [293, 493], [280, 499], [266, 506], [247, 509], [256, 495], [262, 487], [255, 472], [249, 440], [247, 350], [252, 325], [259, 314], [250, 298], [245, 284]],
};
const PICKUP: Partial<Record<PromptId, Item>> = {
  take_bowl: 'bowl', refill: 'bowl', take_flour: 'flour', take_hammer: 'hammer', take_leads: 'leads',
  put_bowl: 'bowl', put_flour: 'flour', put_hammer: 'hammer', put_leads: 'leads',
};

/**
 * The hand taking the leads or the hammer off the bench, painted key by key (tools/fp-hands.py): it reaches in
 * open, closes on the thing where it lies, and lifts it. Each cel is placed by the point the fingers close on,
 * in pixels of the bench picture, at the camera's scale; the bench is bare from the closing key on.
 */
const TAKE_ATLAS = 'shed_hands_cels';
interface TakeCel {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly ax: number;
  readonly ay: number;
}
interface TakeGesture {
  readonly grip: readonly number[];
  readonly reach: readonly number[];
  readonly close: number;
  readonly lift: readonly number[];
}
const TAKES = HANDS.shed_hands_cels as unknown as { readonly scale: number; readonly cels: readonly TakeCel[] } & Readonly<Record<'leads' | 'hammer', TakeGesture>>;
/** Within a take: the open hand reaches until the first, the fingers close until the second, then it lifts. */
const TAKE_CLOSE = 0.2;
const TAKE_LIFT = 0.3;
/** How far the arm is drawn back along its length when not reaching, as `drawArm` does. */
const ARM_TRAVEL = 760;
const ARM_HEIGHT = 620;
const FEATHER = 16;

/** A rectangle of a picture whose edges fade out, so it can be laid over its twin without a seam. */
function featheredPatch(art: { img: CanvasImageSource; w: number; h: number }, box: { x: number; y: number; w: number; h: number }): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = box.w;
  canvas.height = box.h;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const sx = art.w / PLATE.w;
  const sy = art.h / PLATE.h;
  g.drawImage(art.img, box.x * sx, box.y * sy, box.w * sx, box.h * sy, 0, 0, box.w, box.h);
  g.globalCompositeOperation = 'destination-out';
  const edges: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
    [0, 0, FEATHER, 0, 0, 0, FEATHER, box.h],
    [box.w, 0, box.w - FEATHER, 0, box.w - FEATHER, 0, FEATHER, box.h],
    [0, 0, 0, FEATHER, 0, 0, box.w, FEATHER],
    [0, box.h, 0, box.h - FEATHER, 0, box.h - FEATHER, box.w, FEATHER],
  ];
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of edges) {
    const fade = g.createLinearGradient(x0, y0, x1, y1);
    fade.addColorStop(0, 'rgba(0, 0, 0, 1)');
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = fade;
    g.fillRect(rx, ry, rw, rh);
  }
  return canvas;
}

/** A point of a plate, given as fractions of the picture, in stage units for that shot. */
const at = (shot: Shot, fx: number, fy: number): Point => ({ x: fx * PLATE.w, y: fy * PLATE.h - OVER * shot.focusY });

/** Where things are in the pictures. */
const SPOT = {
  /** Where he sits in the wide shot, in front of the post, to walk toward. */
  far: at(WIDE, 0.47, 0.74),
  /** His feet, in front of the post. */
  seat: at(SHOT.post, 0.53, 0.86),
  /** The keyhole of the padlock on the post. */
  keyhole: at(SHOT.post, 0.6055, 0.357),
  /** The loose end of the chain on the floor, where the leads are clipped. */
  coil: at(SHOT.post, 0.08, 0.6),
  /** The inside edge of the last painted link, where the tether takes over. */
  tether: at(SHOT.post, 0.126, 0.616),
  /** The battery on the bench, where the leads come from. */
  battery: at(SHOT.bench, 0.18, 0.47),
  /** The jerrycan's tap and the flour sack. */
  tap: at(SHOT.shelf, 0.15, 0.53),
  sack: at(SHOT.shelf, 0.28, 0.33),
  /** The strip of grille the tarpaulin does not cover. */
  tarp: at(SHOT.shelf, 0.86, 0.6),
} as const;

/** How tall he is drawn at the post, sitting. */
const SEATED = 400;
/**
 * The padlock once it has given (tools/shed-padlock.mjs), in pixels of the post's picture: its place without its body,
 * then the body, which drops off one leg of the shackle and hangs by the other. `x` and `y` are where each lies shut.
 */
const LOCK = {
  place: { x: 695, y: 245, w: 160, h: 140 },
  body: { x: 700, y: 250, sw: 170, sh: 152, scale: PLATE.w / 1536 },
  heel: { x: 724.5, y: 275 },
  drop: 6,
  hang: 0.42,
} as const;
/** Where along the key's hand the lock begins once the key is in: its bit is inside. */
const KEY_IN = { x: 0.15, y: 0.075 };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const clamp01 = (v: number): number => clamp(v, 0, 1);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** How cold and green the edges of the shed are, by who is there. */
const GLOOM: Readonly<Record<Zone, number>> = { feral: 0.4, drift: 0.18, lucid: 0, breaking: 0 };
/** How bright the doorway gets as he is let out into the morning. */
const DAYLIGHT = 0.4;
const smooth = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

// ───────────────────────────── Keys and prompts ─────────────────────────────

type KeyName = 'up' | 'down' | 'left' | 'right' | 'space' | '1' | '2' | '3' | '4' | 'T';
type How = 'hold' | 'now';

interface PromptSpec {
  readonly keys: readonly KeyName[];
  readonly how?: How;
  /** What holding the prompt with the pointer holds down. */
  readonly hold?: keyof Held;
  /** What clicking it presses. */
  readonly tap?: Press;
  /** Dialogue uses a separate column. Only actions need a position in the shot. */
  readonly at?: Point;
  readonly big?: boolean;
  readonly ask?: Question;
}

const LEFT = 250;
const MID = 640;
const RIGHT = 1000;
const LOW = 604;

const SPEC: Readonly<Record<PromptId, PromptSpec>> = {
  knock: { keys: ['T'], tap: 'knock' },
  walk_in: { keys: ['up'], how: 'hold', hold: 'forward', at: { x: MID, y: LOW } },
  approach: { keys: ['up'], how: 'hold', hold: 'forward', at: { x: MID, y: LOW } },
  silence: { keys: ['space'], how: 'hold', hold: 'act', at: { x: LEFT, y: LOW } },
  clip: { keys: ['space'], tap: 'act', at: { x: LEFT, y: LOW } },
  leave: { keys: ['down'], how: 'hold', hold: 'back', at: { x: RIGHT, y: LOW } },
  go_left: { keys: ['left'], how: 'hold', hold: 'left', at: { x: 132, y: 452 } },
  go_right: { keys: ['right'], how: 'hold', hold: 'right', at: { x: 1148, y: 452 } },
  current: { keys: ['space'], how: 'hold', hold: 'act', at: { x: MID, y: 350 }, big: true },
  take_leads: { keys: ['space'], tap: 'act', at: { x: LEFT, y: LOW } },
  put_leads: { keys: ['space'], tap: 'act', at: { x: LEFT, y: LOW } },
  take_hammer: { keys: ['up'], tap: 'up', at: { x: RIGHT, y: LOW } },
  put_hammer: { keys: ['up'], tap: 'up', at: { x: RIGHT, y: LOW } },
  take_bowl: { keys: ['space'], tap: 'act', at: { x: LEFT, y: LOW } },
  refill: { keys: ['space'], tap: 'act', at: { x: LEFT, y: LOW } },
  put_bowl: { keys: ['space'], tap: 'act', at: { x: LEFT, y: LOW } },
  take_flour: { keys: ['up'], tap: 'up', at: { x: RIGHT, y: LOW } },
  put_flour: { keys: ['up'], tap: 'up', at: { x: RIGHT, y: LOW } },
  give_water: { keys: ['space'], how: 'hold', hold: 'act', at: { x: 560, y: LOW } },
  give_flour: { keys: ['space'], tap: 'act', at: { x: 560, y: LOW } },
  strike: { keys: ['space'], tap: 'act', at: { x: 560, y: LOW } },
  unlock: { keys: ['space'], how: 'hold', hold: 'act', at: { x: 560, y: LOW } },
  step_back: { keys: ['down'], tap: 'down', at: { x: 960, y: LOW } },
  dodge: { keys: ['down'], how: 'now', tap: 'down', at: { x: 1014, y: 454 }, big: true },
  ask_stash: { keys: ['1'], tap: 'ask_stash', ask: 'stash' },
  ask_tonight: { keys: ['2'], tap: 'ask_tonight', ask: 'tonight' },
  ask_chief: { keys: ['3'], tap: 'ask_chief', ask: 'chief' },
  ask_first: { keys: ['4'], tap: 'ask_first', ask: 'first' },
};

/** Physical keys, so the same fingers work on AZERTY and QWERTY. */
const KEY_OF: Readonly<Record<string, keyof Held | Question>> = {
  ArrowUp: 'forward',
  KeyW: 'forward',
  ArrowDown: 'back',
  KeyS: 'back',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'act',
  Enter: 'act',
  KeyE: 'act',
  Digit1: 'stash',
  Numpad1: 'stash',
  Digit2: 'tonight',
  Numpad2: 'tonight',
  Digit3: 'chief',
  Numpad3: 'chief',
  Digit4: 'first',
  Numpad4: 'first',
};
const HELD_KEYS: readonly (keyof Held)[] = ['forward', 'back', 'left', 'right', 'act'];
const isHeld = (name: keyof Held | Question): name is keyof Held => (HELD_KEYS as readonly string[]).includes(name);

/** The answers, as he says them. The first one has one line per piece. */
const ANSWER: Readonly<Record<Exclude<Question, 'first'>, VoiceId>> = { stash: 'vo_baker_stash', tonight: 'vo_baker_tonight', chief: 'vo_baker_chief' };
const FIRST: readonly VoiceId[] = ['vo_baker_first_1', 'vo_baker_first_2', 'vo_baker_first_3'];

// ───────────────────────────── Timings of what the reducer does not time ─────────────────────────────

const INTRO_SECONDS = 2.8;
/** Hugo speaks at the door, and the beast raises his head on « toujours ». */
const ARRIVE_LINE = 1;
const HEAD_UP = ARRIVE_LINE + .7;
const TAKE_SECONDS = 0.5;
const FLOUR_INSERT = 2.65;
/** When each of the four pictures of his hands takes over from the one before, and how long that takes. */
const HANDS_AT = [0, .48, 1.14, 1.83] as const;
const HANDS_TURN = .16;
const POSE_FADE = 0.22;
const RECOIL_SECONDS = 0.56;
/** His shadow on the wall: a convulsion of the current, and the length of his collapse under the hammer. */
const SHOCK_FRAME_SECONDS = 0.075;
const COLLAPSE_SECONDS = 0.7;
/** How long each way out is played. After a bite the picture is black before the body has done falling: it ends with that sound. */
const OUTRO: Readonly<Record<Ending, number>> = { freed: 6.2, finished: 4.2, chained: 3.4, emptied: 5.6, bitten: 2.1 };
const rememberEnding = (ending: Ending): boolean => remember(endingId('shed', ending));

/** The sprite each older painting of him is drawn from. Between them he moves on painted cels (src/render/shed-baker.ts). */
const POSE_SPRITE: Readonly<Record<Pose, string>> = {
  feral: 'shed_baker_feral',
  drift: 'shed_baker_drift',
  lucid: 'shed_baker_lucid',
  lunge: 'shed_baker_lunge',
  drink: 'shed_baker_more_drink',
  knead: 'shed_baker_more_knead',
  slump: 'shed_baker_more_slump',
  stand: 'shed_baker_more_stand',
};
/** Where his shackle is, as fractions of each sprite: the end of the chain. */
const SHACKLE: Readonly<Record<Pose, Point>> = {
  feral: { x: 0.83, y: 0.79 },
  drift: { x: 0.66, y: 0.88 },
  lucid: { x: 0.64, y: 0.92 },
  lunge: { x: 0.8, y: 0.86 },
  drink: { x: 0.66, y: 0.9 },
  knead: { x: 0.66, y: 0.88 },
  slump: { x: 0.68, y: 0.9 },
  stand: { x: 0.5, y: 0.98 },
};
/** Where his mouth and his hands are, as fractions of his height from his feet. */
const MOUTH = 0.8;
const LAP = 0.36;

/** How he waits at the end of his chain. */
const CROUCHED: BakerFrame = { pose: 'feral', shackle: [] };
/** How far he leans as he pulls on it, and how far his padlock is knocked aside. */
const PULL_LEAN = .018;
const LOCK_KNOCK = .055;

const lungeExtension = (seconds: number): number => Math.pow(clamp01(seconds / SHED.lungeSeconds), 1.6);

/** From reaching the post to the line that says who this man is. */
const GREETING_DELAY = 0.5;
/** The most of Hugo's message the baker waits out before answering it; a longer rest is cut, as any line is when he comes to. */
const ERRAND_TAIL = 1.5;

type Phase = 'intro' | 'play' | 'outro' | 'card';

export class ShedScene implements Scene {
  private shed: Shed;
  private askedAfterWife = false;
  /** Her message, owed by whoever read her note and sat down before the baker had named her: said once Hugo has room to speak. */
  private errandOwed = false;
  /** Not before the line that says who this man is has been said and read, sound on or off. */
  private errandFrom = 0;
  private errandEndsAt = 0;
  private phase: Phase = 'intro';
  private opening!: ReturnType<typeof chapterLook>;
  private time = 0;
  private phaseTime = 0;
  private paused = false;
  private left = false;
  private readonly oneArm: boolean;

  private readonly keys = new Set<string>();
  /**
   * A key whose press just did something (took the bowl, gave the flour, stepped back out of a lunge) does not
   * also count as held until it has been let go: holding Space after the flour must not open the padlock, and
   * holding ↓ after a dodge must not walk out of the door.
   */
  private readonly latched = new Set<keyof Held>();
  private pointerHold: keyof Held | null = null;
  private keyHold: { code: string; action: keyof Held } | null = null;

  private readonly cam: Cam = { zoom: 1.04, x: CX, y: CY };
  private stride = 0;
  private gaitWeight = 0;
  private shake = 0;
  private white = 0;
  private red = 0;
  private flicker = 0;
  /** The light of the shed follows who is there: cold while only the virus is, warm while he is. It slides, never jumps. */
  private gloom = 0;
  private warmth = 0;
  /** 1 while he lunges. The red comes at once, and takes a moment to go. */
  private menace = 0;
  /** 0 looking where we stand, 1 looking at the bare wall. */
  private away = 0;
  /** 0 standing, 1 sitting on the upturned pot. */
  private seated = 0;

  private pose: Pose = 'feral';
  private prevPose: Pose = 'feral';
  private poseAt = -10;
  /** The painting he has settled in once the painted changes under way are played; what loops while he stays. */
  private shown: Pose = 'feral';
  private steps: Step[] = [];
  private stepTime = 0;
  private loopTime = 0;
  /** The frames of his lunge, from the pose he was in, and where in them the crouch he falls back into is (-1 none). */
  private lungeMove: { frames: readonly BakerFrame[]; crouch: number } | null = null;
  /** Stepped back from: the frames he is thrown back through, and their pace. */
  private recoilMove: { frames: readonly BakerFrame[]; seconds: number; t: number } | null = null;
  /** A change no painting leads through: cross-faded from this older painting. */
  private fadeFrom: Pose = 'feral';
  private fadeAt = -10;
  /** Seconds since flour went into his hands; null before. */
  private flourInsert: number | null = null;
  private readonly bakerHands = new Image();
  private recoil: { time: number; extension: number } | null = null;
  /** His face while he is himself: what he looks at, and the lips of what he says. */
  private readonly face = new BakerFace();
  private readonly beast = new Beast(SNARL);
  private lastDoing: ReturnType<typeof doing> = null;
  /** A hand out to the shelf or the bench and back; `back`: putting the thing down where it lay. */
  private take: { what: Item; t: number; back?: boolean } | null = null;

  private nextRattle = 2;
  private nextSnarl = 1.2;
  private nextMumble = 5;
  private nextIdle = 0;
  private nextGulp = 0;
  private nextCry = 0;
  private nextBreath = 2;
  private greeted = false;
  private sawTarp = false;
  private said = new Set<string>();
  private ending: Ending | null = null;
  /** How much of its shade lies over the last picture: none while the report is put down to look at it. */
  private shade: () => number = () => 1;

  private readonly atmo = new Atmosphere({ mist: 2, leaves: 3, motes: 46 });
  /** The right hand, when it comes into view: where its fingers are going, how it leans and how far it has got. */
  private hand: { tip: Point; lean: number; art: string } = { tip: { x: 900, y: 620 }, lean: -0.4, art: 'desk_hand_open' };
  /** While the hand takes something off the bench: the painted cel, where its anchor is and its scale. */
  private takeCel: { index: number; at: Point; zoom: number } | null = null;
  private handReach = 0;
  private support = 0;
  /** How much water is seen in the bowl, 0 to 1. */
  private waterSeen = 1;

  private readonly queue: { at: number; run: () => void }[] = [];
  private readonly shadowCanvas = document.createElement('canvas');

  private root!: HTMLElement;
  private titleEl!: HTMLElement;
  private promptsEl!: HTMLElement;
  private questionsEl!: HTMLElement;
  private suppliesEl!: HTMLElement;
  private readonly pickups = new Map<PromptId, HTMLButtonElement>();
  private gaugeEl!: HTMLElement;
  private needleEl!: HTMLElement;
  private zoneEl!: HTMLElement;
  private remnantEl!: HTMLElement;
  private remnantFill!: HTMLElement;
  private windowEl!: HTMLElement;
  private noteEl!: HTMLElement;
  private gestureStatus!: HTMLElement;
  private overlay!: HTMLElement;
  private pauseMenu!: PauseMenu;
  private pauseButton!: HTMLButtonElement;
  private promptSignature = '';
  private readonly promptEls = new Map<PromptId, HTMLElement>();

  constructor(private readonly app: App) {
    this.oneArm = app.state ? !hasLeftArm(app.state) : false;
    // Whoever read the note left in the mailbox walks in carrying her message.
    this.shed = app.state ? startShed(carriesWifeNote(app.state), remembers(app.state, 'pane')) : startShed();
  }

  private get state(): GameState {
    if (!this.app.state) throw new Error('ShedScene needs a running game');
    return this.app.state;
  }

  prepare(): Promise<void> {
    // The wide view in the dark, the close-ups and the cels while it is being looked at.
    const first = warmArt(['plate_shed']);
    void warmArt(artOf('shed'));
    return first;
  }

  enter(): void {
    this.chainLinks.src = chainLinks;
    this.leadPainting.src = leadSleeves;
    this.openLock.src = openLock;
    this.bakerHands.src = bakerHands;
    audio.setAmbience('day');
    audio.setMusic('shed');
    const s = S();
    const when = shedWhen(this.state);
    this.titleEl = el('div', { class: 'orchard-title' }, [el('h1', { text: s.shed.title }), el('p', { text: when })]);
    this.promptsEl = promptLayer(() => { this.pointerHold = null; });
    this.questionsEl = el('div', { class: 'shed-questions' });
    this.suppliesEl = el('div', { class: 'shed-supplies' });
    this.needleEl = el('i', { class: 'needle' });
    this.zoneEl = el('b');
    const bands = el('span', { class: 'bands' }, [
      el('span', { class: 'band feral', style: { width: `${SHED.feral * 100}%` } }),
      el('span', { class: 'band drift', style: { width: `${(SHED.lucid - SHED.feral) * 100}%` } }),
      el('span', { class: 'band lucid', style: { width: `${(SHED.breaking - SHED.lucid) * 100}%` } }),
      el('span', { class: 'band breaking', style: { width: `${(1 - SHED.breaking) * 100}%` } }),
      this.needleEl,
    ]);
    this.remnantFill = el('i');
    this.remnantEl = el('div', { class: 'remnant' }, [el('span', { text: s.shed.remnant }), el('span', { class: 'bar' }, [this.remnantFill])]);
    this.gaugeEl = el('div', { class: 'shed-gauge' }, [el('div', { class: 'row' }, [bands, this.zoneEl]), this.remnantEl]);
    this.windowEl = el('div', { class: 'shed-window', text: s.shed.window });
    this.noteEl = el('div', { class: 'orchard-note' });
    this.noteEl.setAttribute('role', 'status');
    this.gestureStatus = el('span', { style: { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)' } });
    this.gestureStatus.setAttribute('role', 'status');
    this.overlay = el('div');
    const pauseOverlay = el('div');
    this.pauseButton = el('button', { class: 'btn orchard-pause', text: s.finale.pause });
    // Clicking Pause must leave Space available for the next action after resuming.
    bindPromptButton(this.pauseButton, this.promptsEl, 'pause', false, () => this.togglePause());
    this.root = el('div', { class: 'orchard orchard-run orchard-scene shed' }, [this.titleEl, this.gaugeEl, this.windowEl, this.suppliesEl, this.questionsEl, this.promptsEl, this.noteEl, this.gestureStatus, this.pauseButton, this.overlay, pauseOverlay]);
    this.root.tabIndex = -1;
    this.root.setAttribute('aria-label', s.shed.title);
    this.pauseMenu = new PauseMenu(this.app, pauseOverlay, this.root);
    this.opening = chapterLook(this.app, 'shed');
    this.opening.layer.hidden = true;
    this.root.append(this.opening.layer);
    this.app.ui.append(this.root);
    this.after(ARRIVE_LINE, () => this.line('vo_shed_arrive'));
  }

  exit(): void {
    this.left = true;
    hush();
    audio.fadeOut('zap', 0.2);
    audio.fadeOut('knead', 0.2);
  }

  // ───────────────────────────── Small machinery ─────────────────────────────

  private after(seconds: number, run: () => void): void {
    this.queue.push({ at: this.time + seconds, run });
  }

  private line(id: VoiceId, interrupt = false, subtitle = true): number {
    const seconds = say(id, { interrupt, subtitle });
    if (seconds === 0) return 0;
    // Only his own lines have lips here. Any other is said over his.
    if (lipsOf(id)) this.face.says(id, seconds);
    else this.face.cut();
    return seconds;
  }

  /** Whoever speaks is cut off: the voice, the words under the picture, and the baker's lips. */
  private quiet(): void {
    hush();
    this.face.cut();
  }

  /** The beast is heard, and his jaw goes with it. */
  private snarl(volume = 1): void {
    audio.play('snarl', volume);
    this.beast.snarls();
  }

  /** A line said once in the scene, the first time it applies. Returns how long it lasts, 0 when it was not said. */
  private once(id: VoiceId, interrupt = false): number {
    if (this.said.has(id)) return 0;
    const seconds = this.line(id, interrupt);
    if (seconds > 0 || interrupt) this.said.add(id);
    return seconds;
  }

  private held(): Held {
    const down = (name: keyof Held): boolean => this.pointerHold === name || this.keyHold?.action === name || (!this.latched.has(name) && [...this.keys].some((code) => KEY_OF[code] === name));
    return { forward: down('forward'), back: down('back'), left: down('left'), right: down('right'), act: down('act') };
  }

  private apply(turn: { shed: Shed; cues: readonly Cue[] }): void {
    this.shed = turn.shed;
    for (const cue of turn.cues) this.onCue(cue);
  }

  /** Presses a key in the scene; true when it did something. */
  private send(key: Press): boolean {
    if (this.phase !== 'play' || this.paused || this.flourInsert !== null) return false;
    const turn = press(this.shed, key);
    const changed = turn.shed !== this.shed;
    if (changed && key === 'knock') this.quiet();
    this.apply(turn);
    return changed;
  }

  // ───────────────────────────── What happens, made seen and heard ─────────────────────────────

  private onCue(cue: Cue): void {
    switch (cue.type) {
      case 'tap':
        audio.play('stick_tap', cue.reply ? .95 : .68, cue.reply ? .7 : 1);
        if (cue.reply) this.nextMumble = this.time + 5;
        break;
      case 'arrived':
        // Stop at the post long enough to act. A fresh press is required to cross
        // the room or crouch within reach, even when the key is still repeating.
        this.pointerHold = null;
        this.keyHold = null;
        for (const code of this.keys) {
          const direction = KEY_OF[code];
          if (direction === 'forward' || direction === 'left' || direction === 'right') this.latched.add(direction);
        }
        if (cue.place === 'post' && !this.greeted) {
          this.greeted = true;
          this.errandFrom = this.time + GREETING_DELAY + 0.1;
          this.after(GREETING_DELAY, () => {
            if (this.shed.beat !== 'knocking') this.errandFrom = this.time + this.once('vo_shed_see');
          });
        }
        if (cue.place === 'shelf' && !this.sawTarp) {
          this.sawTarp = true;
          this.after(0.6, () => this.once('vo_shed_tarp'));
        }
        break;
      case 'took':
        discover(this.app, cue.what);
        this.take = { what: cue.what, t: 0 };
        if (cue.what === 'bowl') audio.play('pour');
        if (cue.what === 'flour') {
          audio.play('flour');
          this.after(0.4, () => this.once('vo_shed_flour'));
        }
        if (cue.what === 'leads') this.after(0.4, () => this.once('vo_shed_leads'));
        if (cue.what === 'hammer') this.after(0.4, () => this.once('vo_shed_hammer'));
        break;
      case 'put':
        audio.play('rummage', 0.6);
        // The leads and the hammer are laid back on the bench by hand: the take, played backward.
        if (this.takesPainted(cue.what)) this.take = { what: cue.what, t: 0, back: true };
        break;
      case 'refilled':
        this.take = { what: 'bowl', t: 0 };
        audio.play('pour');
        break;
      case 'crouched':
        audio.play('chain', 0.6);
        break;
      case 'stood':
        break;
      case 'wired':
        audio.play('clamp');
        this.flicker = 0.4;
        this.after(0.5, () => this.once('vo_shed_wired', true));
        break;
      case 'emptied_bowl':
        audio.play('gulp', 0.6);
        break;
      case 'floured':
        this.quiet();
        audio.play('flour');
        this.flourInsert = 0;
        this.gestureStatus.textContent = line('Du pouce, il essuie la farine sur son annulaire. Ses mains replient une pâte invisible.', 'His thumb wipes flour off his ring finger. His hands fold an invisible piece of dough.');
        this.atmo.spray(this.onScreen(this.lap()).x, this.onScreen(this.lap()).y, 22, '#f6efe0', { angle: -Math.PI / 2, spread: 2.6, speed: 160, size: 3, gravity: 120, life: 1.4 });
        this.after(1.58, () => audio.play('knead', .48));
        this.after(2.18, () => {
          // His first lucid line about his wife follows immediately after the
          // insert if the flour brought him back. Give that line the room.
          if (this.shed.named || this.shed.presence < SHED.lucid) this.once('vo_baker_kneaded', true);
        });
        break;
      case 'flash': {
        // Her message nearly out of Hugo's mouth: the baker answers it instead of talking over it.
        const left = this.errandEndsAt - this.time;
        const answers = left > 0 && left <= ERRAND_TAIL ? left : 0;
        if (answers === 0) this.quiet();
        this.white = 0.25;
        this.after(answers + 0.25, () => this.line(cue.hurt ? 'vo_baker_flash_hurt' : 'vo_baker_flash', true));
        // Unhurt, he asks whether she closed the bakery: the notebook may set it beside the night of the stove.
        if (!cue.hurt) this.askedAfterWife = true;
        this.nextIdle = this.time + 9;
        break;
      }
      case 'asked': {
        this.quiet();
        const id = cue.question === 'first' ? FIRST[this.shed.fragments] ?? 'vo_baker_first_3' : ANSWER[cue.question];
        this.after(0.15, () => {
          const current = this.shed;
          if (current.beat !== 'answer' || current.asking !== cue.question) return;
          const left = replySeconds(current, cue.question) - current.clock;
          const voice = voiceSeconds(current);
          if (voice >= left) { this.line(id, true); return; }
          // A full subtitle on the first frame would reveal words he never gets to say.
          const words = S().voice[id].split(' ');
          const heard = words.slice(0, Math.floor(words.length * voice / left)).join(' ');
          this.line(id, true, false);
          showSubtitle(heard.replace(/[.,…]+$/, '') + '…', voice + .1);
        });
        this.nextIdle = this.time + 10;
        break;
      }
      case 'answered':
        this.nextIdle = this.time + 6;
        break;
      case 'cut':
        // Mid-word: the man is gone and something else answers.
        this.quiet();
        this.snarl();
        this.shake = Math.max(this.shake, 10);
        this.red = Math.max(this.red, 0.35);
        if (cue.fragment === null) this.after(0.7, () => sayAny('shedCut', { interrupt: true }));
        break;
      case 'surge':
        this.snarl(0.9);
        audio.play('chain', 0.8);
        this.shake = Math.max(this.shake, 8);
        break;
      case 'lunge':
        this.quiet();
        this.recoil = null;
        this.startLunge();
        audio.play('chain', 0.65);
        this.snarl();
        this.shake = 14;
        this.red = 0.5;
        break;
      case 'dodged':
        this.recoil = { time: 0, extension: lungeExtension(cue.at) };
        this.startRecoil(cue.at);
        this.shake = 8;
        audio.play('chain_snap', 0.55 + this.recoil.extension * .35);
        if (cue.dropped === 'bowl') audio.play('tin', 0.7);
        this.after(0.5, () => sayAny('shedDodge', { interrupt: true }));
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
    this.keys.clear();
    this.keyHold = null;
    this.pointerHold = null;
    this.gaitWeight = 0;
    audio.fadeOut('zap', 0.3);
    rememberEnding(ending);
    switch (ending) {
      case 'freed':
        audio.play('unlock');
        this.after(0.6, () => this.line('vo_shed_free', true));
        this.after(2.6, () => this.line('vo_baker_freed', true));
        this.after(3.8, () => audio.play('step_shed'));
        this.after(4.3, () => audio.play('step_shed'));
        break;
      case 'finished':
        this.quiet();
        this.after(0.3, () => this.line('vo_shed_finish', true));
        this.after(1.9, () => {
          audio.setMusic('none');
          audio.play('thud');
          this.shake = 12;
        });
        break;
      case 'chained':
        this.after(0.2, () => this.line('vo_shed_leave', true));
        this.after(2, () => audio.play('shed_door'));
        break;
      case 'emptied':
        audio.fadeOut('zap', 0.6);
        this.after(0.8, () => this.line('vo_shed_emptied', true));
        this.after(3.6, () => {
          audio.setMusic('none');
          audio.play('thud');
          this.shake = 10;
        });
        break;
      case 'bitten':
        this.quiet();
        audio.setMusic('none');
        audio.play('bite');
        this.after(0.1, () => audio.play('scream'));
        this.after(1.1, () => audio.play('body_fall'));
        this.red = 1;
        this.shake = 34;
        break;
    }
  }

  /** Writes the outcome into the campaign and leaves. */
  private settle(): void {
    if (this.left || !this.ending) return;
    const result = resultOf(this.shed);
    if (!result) return;
    this.left = true;
    const settled = settleShed(this.state, result);
    if (!settled.ok) {
      console.error('[shed] could not settle the morning', settled.error);
      goTitle(this.app);
      return;
    }
    this.app.state = this.askedAfterWife ? markEpic(settled.value, 'bakerWife') : settled.value;
    this.app.save();
    if (settled.value.phase === 'lost') goEnd(this.app);
    else goDay(this.app);
  }

  private showCard(): void {
    const ending = this.ending;
    const result = resultOf(this.shed);
    if (!ending || isShedFate(ending) || !result) return;
    this.phase = 'card';
    this.phaseTime = 0;
    audio.setMusic('morning');
    const s = S();
    const text = s.shed.ending[ending];
    const seen = endingsTally('shed');
    const next = settleShed(this.state, result);
    const learned: string[] = this.shed.learned.map((intel) =>
      intel === 'stash'
        ? fmt(s.shed.learned.stash, { wood: SHED.stash.wood ?? 0, battery: SHED.stash.battery ?? 0 })
        : intel === 'chief'
          ? fmt(s.shed.learned.chief, { n: BOSS_NIGHT.chief })
          : s.shed.learned.tonight,
    );
    if (result.knocked) learned.push(line('Au snack, mardi, quelqu’un avait répondu à ma place. Lui aussi connaît nos trois coups.',
      'On Tuesday someone answered for me at the snack bar. He knows our three knocks too.'));
    if (this.shed.fragments > 0) learned.push(fmt(s.shed.learned.first, { n: this.shed.fragments }) + ' ' + s.voice[FIRST[this.shed.fragments - 1]!]);
    const cost = fmt(text.cost, { duration: durationLabel(result.hours), n: SHED.delivery.wood ?? 0, upkeep: durationLabel(SHED.upkeepHours) });
    const fromYard = shedInYard(this.state);
    const dressing = this.oneArm && !fromYard ? line('Pansement', 'Dressing') + ' · ' + durationLabel(ORCHARD.dressingHours) : '';
    const resume = fromYard ? line('Revenir dans la cour', 'Back to the yard') : fmt(s.shed.next, { n: this.state.day + 1 });
    const card = el('div', { class: `card orchard-card shed-card ${ending}` }, [
      el('div', { class: 'orchard-record' }, [
        el('h2', { text: text.title }),
        next.ok && el('div', { class: 'orchard-hour', text: line('Retour à la maison', 'Back home') + ' · ' + clockLabel(next.value.hoursLeft) }),
        dressing && el('div', { class: 'shed-dressing', text: dressing }),
        el('p', { text: text.text }),
        el(
          'ol',
          { class: 'trail' },
          this.shed.trail.map((step) => el('li', { text: s.shed.step[step] })),
        ),
        el('ul', { class: 'learned' }, (learned.length > 0 ? learned : [s.shed.learned.nothing]).map((line) => el('li', { text: line }))),
        el('p', { class: `cost ${ending === 'freed' ? 'good' : 'bad'}`, text: cost }),
      ]),
      el('div', { class: 'actions' }, [
        el('span', { class: 'paths', text: fmt(s.shed.paths, { n: seen.seen, total: seen.total }) }),
        el('button', { class: 'btn btn-primary', text: this.app.replaying ? s.end.menu : resume, onClick: () => this.settle() }),
      ]),
    ]);
    this.shade = chapterReport(card, line('Revoir le poteau', 'Look at the post'));
    this.overlay.replaceChildren(el('div', { class: 'modal orchard-modal' }, [card]));
    const record = card.querySelector<HTMLElement>('.orchard-record')!;
    record.tabIndex = -1;
    record.focus({ preventScroll: true });
  }

  // ───────────────────────────── Input ─────────────────────────────

  onKeyDown(code: string, event: KeyboardEvent): void {
    if (code === 'Escape') {
      this.togglePause();
      return;
    }
    if (this.paused) return;
    if (event.target === this.pauseButton && (code === 'Enter' || code === 'Space')) return;
    if (code === 'KeyT' && !event.repeat && this.send('knock')) {
      event.preventDefault();
      return;
    }
    const name = KEY_OF[code];
    if (!name) return;
    if (this.phase === 'card') {
      if (name !== 'act' || this.overlay.querySelector('.chapter-revisit[open]')) return;
      event.preventDefault();
      if (this.phaseTime > 0.6) this.settle();
      return;
    }
    event.preventDefault();
    if (this.phase === 'intro' && this.phaseTime > 0.8) this.phaseTime = INTRO_SECONDS;
    if (!isHeld(name)) {
      this.send(`ask_${name}`);
      return;
    }
    if (event.repeat) return;
    this.keys.add(code);
    const did = name === 'act' ? this.send('act') : name === 'left' || name === 'right' ? this.send(name) : name === 'forward' ? this.send('up') : this.send('down');
    if (did && name !== 'left' && name !== 'right') this.latched.add(name);
  }

  onKeyUp(code: string): void {
    this.keys.delete(code);
    if (this.keyHold?.code === code) this.keyHold = null;
    const name = KEY_OF[code];
    if (name && isHeld(name) && ![...this.keys].some((other) => KEY_OF[other] === name)) this.latched.delete(name);
  }

  onBlur(): void {
    this.keys.clear();
    this.latched.clear();
    this.pointerHold = null;
    this.keyHold = null;
    if (!this.paused) this.togglePause(true);
  }

  private promptDown(id: PromptId, code?: string): void {
    if (this.paused || this.phase !== 'play' || this.flourInsert !== null) return;
    const spec = SPEC[id];
    if (spec.hold) {
      if (code) this.keyHold = { code, action: spec.hold };
      else this.pointerHold = spec.hold;
    } else if (spec.tap) this.send(spec.tap);
  }

  private togglePause(auto = false): void {
    if (this.phase === 'card' || this.left) return;
    this.paused = !this.paused;
    this.keys.clear();
    this.latched.clear();
    this.pointerHold = null;
    this.keyHold = null;
    if (!this.paused) {
      this.pauseMenu.close();
      return;
    }
    audio.fadeOut('zap', 0.2);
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

    this.shake = Math.max(0, this.shake - dt * 46);
    this.white = Math.max(0, this.white - dt * 1.9);
    this.red = Math.max(0, this.red - dt * 2.2);
    this.flicker = Math.max(0, this.flicker - dt * 3);
    this.light(dt);
    if (this.take && (this.take.t += dt) >= TAKE_SECONDS) this.take = null;
    if (this.recoil && (this.recoil.time += dt) >= RECOIL_SECONDS) this.recoil = null;
    this.atmo.update(dt);

    if (this.phase === 'intro' && this.phaseTime >= INTRO_SECONDS) {
      this.phase = 'play';
      this.phaseTime = 0;
    }
    if (this.flourInsert !== null) {
      this.flourInsert += dt;
      if (this.flourInsert >= FLOUR_INSERT) {
        this.flourInsert = null;
        audio.fadeOut('knead', 0.5);
      }
    }
    // Played in the tick the close-up ends too: the flour may have brought him back, and he speaks before he can be asked.
    if (this.flourInsert === null && this.phase === 'play') this.play(dt);
    if (this.phase === 'outro' && this.ending && this.phaseTime >= OUTRO[this.ending]) {
      if (isShedFate(this.ending)) this.settle();
      else this.showCard();
    }

    this.updatePose();
    this.beast.step(dt, this.chained());
    this.animate(dt);
    this.drain(dt);
    this.liveFace(dt);
    this.follow(dt);
    this.reach(dt);
    this.syncHud();
  }

  private play(dt: number): void {
    const held = this.held();
    const before = this.shed;
    const now = doing(before, held);
    this.apply(tick(before, dt, held));
    const o = this.shed;
    if (this.phase !== 'play') {
      this.stopDoing();
      return;
    }

    const arriving = before.beat === 'arrive';
    const crouching = before.near !== o.near;
    const distance = arriving ? ((o.beat === 'arrive' ? o.walk : 1) - before.walk) * SHED.walkInSeconds
      : crouching ? (o.near - before.near) * SHED.approachSeconds
      : ((o.place === before.place ? o.walk : 1) - before.walk) * SHED.walkSeconds;
    const travelled = Math.min(Math.abs(distance), dt * SHED.retreat);
    const steps = Math.floor(this.stride);
    this.stride += travelled * 2.3;
    // A frame of no length has no speed; 0 / 0 would stay in the gait until the chapter ends.
    if (dt > 0) this.gaitWeight = lerp(this.gaitWeight, Math.min(1, travelled / dt), 1 - Math.exp(-dt * 10));
    if (Math.floor(this.stride) > steps) audio.play('step_shed', crouching ? 0.5 : distance < 0 ? 0.72 : 1);

    // What is being done with held keys, started and stopped.
    const doingNow = o.beat === 'play' ? now : null;
    if (doingNow !== this.lastDoing) {
      if (this.lastDoing === 'current') audio.fadeOut('zap', 0.35);
      if (doingNow === 'current') {
        audio.play('zap');
        this.nextCry = this.time + 0.35;
        this.once('vo_shed_shock', true);
      }
      if (doingNow === 'silence') {
        if (o.briefed && !o.named) this.errandOwed = true;
        else if (o.named && !audio.speaking) say(pickLine('shedName'));
        else this.once('vo_shed_sit');
      }
      if (doingNow === 'drinking') {
        this.nextGulp = this.time + 0.3;
        this.once('vo_shed_water');
      }
      this.lastDoing = doingNow;
    }
    // Her message waits for the line that says who this man is, and for whatever Hugo is still saying.
    if (this.errandOwed) {
      if (doingNow !== 'silence' || o.named) this.errandOwed = false;
      else if (this.time >= this.errandFrom && !audio.speaking) {
        this.errandOwed = false;
        this.errandEndsAt = this.time + say(pickLine('shedName'));
      }
    }
    if (doingNow === 'current') {
      if (this.time >= this.nextCry) {
        this.nextCry = this.time + 1.7;
        audio.play('cry', 0.9);
      }
    }
    if (doingNow === 'drinking' && this.time >= this.nextGulp) {
      this.nextGulp = this.time + 1.5;
      audio.play('gulp');
    }

    // He is heard wherever we stand: the chain, the snarls, the old words.
    const zone = zoneOf(o.presence);
    if (zone === 'feral' && o.beat !== 'knocking' && this.time >= this.nextRattle) {
      this.nextRattle = this.time + 1.8 + Math.random() * 2.2;
      audio.play('chain', o.place === 'post' ? 0.8 : 0.45);
      if (this.chained()) this.beast.pulls();
    }
    if (zone === 'feral' && this.time >= this.nextSnarl && o.beat === 'play') {
      this.nextSnarl = this.time + 3.5 + Math.random() * 3;
      this.snarl(o.place === 'post' ? 0.75 : 0.4);
    }
    if (zone === 'drift' && o.beat === 'play' && doingNow === null && this.time >= this.nextMumble && !audio.speaking) {
      this.nextMumble = this.time + 7 + Math.random() * 4;
      this.line(pickLine('bakerDrift'));
    }
    if (zone !== 'feral' && zone !== 'drift' && o.beat === 'play' && o.named && doingNow === null && this.time >= this.nextIdle && !audio.speaking) {
      this.nextIdle = this.time + 10;
      if (o.hurt && !this.said.has('vo_baker_hurt')) this.once('vo_baker_hurt');
      else this.line(pickLine('bakerLucid'));
    }
  }

  private stopDoing(): void {
    if (this.lastDoing === 'current') audio.fadeOut('zap', 0.35);
    this.lastDoing = null;
  }

  /** Which picture of him, from where he is and what is being done to him. */
  private updatePose(): void {
    const o = this.shed;
    const zone: Zone = zoneOf(o.presence);
    let next: Pose = zone === 'feral' ? 'feral' : zone === 'drift' ? 'drift' : 'lucid';
    if (o.remnant < 0.35 && zone !== 'lucid') next = 'slump';
    if (this.lastDoing === 'drinking') next = 'drink';
    // The flour's own picture covers the screen: he changes to kneading under it, once it is all there.
    if (this.flourInsert !== null && zone !== 'feral' && (this.flourInsert > .14 || !this.animated())) next = 'knead';
    const recoiling = this.recoil && this.recoil.time < .32 && !calmMotion() && !this.animated();
    if (o.beat === 'lunge' || this.ending === 'bitten' || recoiling) next = 'lunge';
    if (this.ending === 'emptied') next = 'slump';
    if (this.ending === 'freed') next = this.phaseTime > EXIT.rise ? 'stand' : 'lucid';
    if (next !== this.pose) {
      this.prevPose = this.pose;
      this.pose = next;
      this.poseAt = this.time;
      this.retarget(next);
    }
  }

  /** Whether he moves on painted cels: not with reduced motion, nor without the atlas (then the older paintings cross-fade). */
  private animated(): boolean {
    return !calmMotion() && sprite(BAKER.sprite) !== undefined;
  }

  /** Whether he is going from one pose to another. */
  private moving(): boolean {
    return this.steps.length > 0 || this.lungeMove !== null || this.recoilMove !== null || this.time - this.fadeAt < POSE_FADE;
  }

  /** Whether he sits there as himself, in the middle of no painted movement: his face is his own then. */
  private himself(): boolean {
    if (!this.animated() || !sprite(FACE_SPRITE) || this.shown !== 'lucid') return false;
    return !this.moving() && (this.ending !== 'freed' || this.phaseTime < EXIT.rise);
  }

  /** Whether the beast crouches there with only his chain to fight, and Hugo out of his reach: nothing he does then may pass for a lunge. */
  private chained(): boolean {
    const { beat, place, heading, near, close } = this.shed;
    return this.phase === 'play' && beat === 'play' && place === 'post' && heading === null && near === 0 && !close && this.shown === 'feral' && !this.moving();
  }

  /** What his face knows of the scene: what is heard, who speaks, what is held out to him. */
  private liveFace(dt: number): void {
    const { saying } = this.face;
    const held = this.shed.place === 'post' ? this.shed.holding : null;
    this.face.step(dt, {
      himself: this.himself(),
      heard: saying === null ? null : audio.voiceTime(saying),
      spokenTo: saying === null && audio.speaking,
      held: this.lastDoing === 'unlock' ? 'key' : held,
    });
  }

  /** The pose he is going to: the painted changes that take him there from where he is, played one after the other. */
  private retarget(next: Pose): void {
    if (next === 'lunge' || next === 'stand' || this.ending === 'freed') return;
    if (!this.animated()) {
      this.steps = [];
      this.shown = next;
      return;
    }
    if (this.lungeMove || this.recoilMove) return; // where he lands is settled once he has landed
    const current = this.steps[0];
    if (current && this.steps.length === 1 && current.from === next) {
      // Turned back half-way: the same change, played back from where it is.
      this.steps = [{ ...current, reverse: !current.reverse, from: current.to, to: current.from }];
      this.stepTime = Math.max(0, this.stepSeconds() - this.stepTime);
      return;
    }
    const from = current ? current.to : this.shown;
    const path = pathBetween(from, next);
    if (path) {
      this.steps = current ? [current, ...path] : path;
      return;
    }
    // No painting leads there: the older cross-fade, from what shows now.
    const showing = this.frameNow();
    this.fadeFrom = (showing?.pose as Pose | undefined) ?? (current ? current.to : this.shown);
    this.fadeAt = this.time;
    this.steps = [];
    this.stepTime = 0;
    this.shown = next;
    this.loopTime = 0;
  }

  /** How long the change under way takes: the virus snaps him back faster than anything brings him up. As he comes to, he already has a line on his lips. */
  private stepSeconds(): number {
    if (this.pose === 'feral') return 0.26;
    return this.shed.beat === 'flash' ? 0.3 : 0.42;
  }

  private startLunge(): void {
    this.steps = [];
    this.stepTime = 0;
    this.recoilMove = null;
    const step = this.steps[0];
    const from = step ? (this.stepTime > this.stepSeconds() / 2 ? step.to : step.from) : this.shown;
    const lunge = sequence('lunge');
    const surge = sequence('surge');
    const back = sequence('feral_drift');
    if (!lunge || !this.animated()) {
      this.lungeMove = null;
      return;
    }
    if (from === 'lucid' && surge) this.lungeMove = { frames: surge.frames, crouch: -1 };
    else if (from === 'drift' && back) {
      // Up off the floor into the crouch, then at you.
      const up = [...back.frames].reverse().slice(0, -1);
      this.lungeMove = { frames: [...up, ...lunge.frames], crouch: up.length };
    } else this.lungeMove = { frames: lunge.frames, crouch: 0 };
  }

  /** Where in his lunge he is, `seconds` into it. */
  private lungeIndex(seconds: number): number {
    const frames = this.lungeMove?.frames.length ?? 1;
    return Math.round(clamp01(lungeExtension(seconds) * 1.25) * (frames - 1));
  }

  /** Stepped back from: the chain throws him back into his crouch, or he settles back into it if he was still gathering. */
  private startRecoil(at: number): void {
    const move = this.lungeMove;
    const index = this.lungeIndex(at);
    this.lungeMove = null;
    const recoil = sequence('recoil');
    if (!move || !recoil || !this.animated()) return;
    if (index >= move.frames.length - 2) this.recoilMove = { frames: recoil.frames, seconds: RECOIL_SECONDS, t: 0 };
    else if (move.crouch >= 0) {
      const frames = index >= move.crouch ? move.frames.slice(move.crouch, index + 1).reverse() : move.frames.slice(index, move.crouch + 1);
      this.recoilMove = { frames, seconds: Math.max(0.12, frames.length * 0.07), t: 0 };
    } else {
      // Still getting up out of sitting when he was stepped back from: down into the crouch at once.
      this.fadeFrom = 'lunge';
      this.fadeAt = this.time;
    }
    this.shown = 'feral';
  }

  /** Plays the changes under way, his loops, and his landing after a lunge. */
  private animate(dt: number): void {
    if (!this.animated()) return;
    if (this.recoilMove) {
      this.recoilMove.t += dt;
      if (this.recoilMove.t < this.recoilMove.seconds) return;
      this.recoilMove = null;
      this.shown = 'feral';
      if (this.pose !== 'feral' && this.pose !== 'lunge') this.retarget(this.pose);
      return;
    }
    if (this.lungeMove) return;
    const step = this.steps[0];
    // He lets go of his chain first: the change starts from his crouch.
    if (step && this.stepTime === 0 && this.beast.frame) return;
    const loop = LOOPS[this.shown];
    const looped = loop ? sequence(loop.sequence) : undefined;
    if (step && this.stepTime === 0 && loop && looped && cycleIndex(looped, this.loopTime, loop.frameSeconds) !== (looped.cycle ?? 0)) {
      // The change starts from the painting its loop starts from: he gets there quickly, and the shorter way round.
      this.loopTime = homeward(looped, this.loopTime, loop.frameSeconds, dt * 3);
      return;
    }
    if (!step) {
      this.loopTime += dt;
      return;
    }
    this.stepTime += dt;
    if (this.stepTime < this.stepSeconds()) return;
    this.steps.shift();
    this.stepTime = 0;
    this.shown = step.to;
    this.loopTime = 0;
    // The first sip of a drink lands on the swallow of its loop: the gulps go with it.
    const drink = LOOPS.drink;
    if (step.to === 'drink' && drink && this.lastDoing === 'drinking') this.nextGulp = this.time + 4 * drink.frameSeconds;
  }

  /** What shows of him right now, when he moves on painted cels (null: the older paintings, cross-faded). */
  private frameNow(): BakerFrame | null {
    if (!this.animated()) return null;
    const o = this.shed;
    if (this.lungeMove && (o.beat === 'lunge' || this.ending === 'bitten')) {
      const index = this.ending === 'bitten' ? this.lungeMove.frames.length - 1 : this.lungeIndex(o.clock);
      return this.lungeMove.frames[index] ?? null;
    }
    if (this.recoilMove) return frameAt(this.recoilMove.frames, this.recoilMove.t / this.recoilMove.seconds);
    if (this.shown === 'feral' && this.stepTime === 0 && this.beast.frame) return this.beast.frame;
    if (o.beat === 'arrive') return headUp(this.time - HEAD_UP).frame ?? CROUCHED;
    const step = this.steps[0];
    if (step) {
      const seq = sequence(step.sequence);
      if (seq) return frameAt(seq.frames, this.stepTime / this.stepSeconds(), step.reverse);
    }
    if (this.time - this.fadeAt < POSE_FADE) return null;
    const loop = LOOPS[this.shown];
    const looped = loop ? sequence(loop.sequence) : undefined;
    if (loop && looped) return looped.frames[cycleIndex(looped, this.loopTime, loop.frameSeconds)] ?? null;
    return this.shown === 'feral' ? CROUCHED : { pose: this.shown, shackle: [] };
  }

  /** Where a point of the current shot lands on screen, through the camera. */
  private onScreen(point: Point): Point {
    const shots = this.groundShots();
    const active = shots.find(layer => layer.place === this.shed.place) ?? shots[0]!;
    return pointOnShot(active.shot, active.cam, point);
  }

  /** His mouth and his lap, in the post shot. */
  private mouth(): Point {
    return { x: SPOT.seat.x, y: SPOT.seat.y - SEATED * MOUTH };
  }
  private lap(): Point {
    return { x: SPOT.seat.x, y: SPOT.seat.y - SEATED * LAP };
  }

  /** How far his lips are in the bowl, 0 to 1. */
  private sip(): number {
    return this.shown === 'drink' && this.steps.length === 0 ? sipping(this.loopTime) : 0;
  }

  /** The water goes down while his lips are in it, and only then: what is seen catches up with what is left when he stops, or at the tap. */
  private drain(dt: number): void {
    // Put back or dropped, the bowl leaves as it was.
    if (this.shed.holding !== 'bowl') return;
    const pace = this.lastDoing === 'drinking' ? this.sip() : 1;
    this.waterSeen += (this.shed.water - this.waterSeen) * (1 - Math.exp(-dt * 8 * pace));
  }

  /** The right hand comes into view whenever it holds or does something, and goes back out the way it came. */
  private reach(dt: number): void {
    const o = this.shed;
    const art = (what: Item | 'key' | null): string => (what ? `shed_hands_${what}` : 'desk_hand_open');
    let wanted: { tip: Point; lean: number; art: string; reach: number } | null = null;
    let support = 0;
    const atPost = o.place === 'post' && o.heading === null && this.phase !== 'card';
    this.takeCel = null;
    if (this.take && this.takesPainted(this.take.what)) {
      this.reachForBench(this.take.what, this.take.back ? TAKE_SECONDS - this.take.t : this.take.t);
      return;
    }
    if (this.take) {
      // Out to the shelf or the bench and back, in one movement.
      const from = o.place === 'shelf' ? (this.take.what === 'bowl' ? SPOT.tap : SPOT.sack) : SPOT.battery;
      const target = this.onScreen({ x: from.x + 60, y: from.y + 40 });
      this.hand = { tip: target, lean: -0.45, art: art(this.take.what) };
      this.handReach = Math.sin(Math.min(1, this.take.t / TAKE_SECONDS) * Math.PI) * 0.9 + 0.1;
      this.support = 0;
      return;
    }
    if (o.beat === 'play' && o.close && atPost) {
      if (this.lastDoing === 'drinking') {
        // The bowl comes down a little each time his head goes up to swallow.
        const m = this.onScreen(this.mouth()), down = this.animated() ? 1 - this.sip() : 0;
        wanted = { tip: { x: m.x + 40, y: m.y + 70 + 8 * down }, lean: -0.55 + 0.04 * down, art: art('bowl'), reach: 1 };
        // Two hands under a bowl, when there are two.
        support = this.oneArm ? 0 : 1;
      } else if (this.lastDoing === 'unlock') {
        // The hand turns about the hole the key is in.
        wanted = { tip: this.onScreen(SPOT.keyhole), lean: -0.42 + (calmMotion() ? 0 : Math.sin(this.time * 11) * 0.06), art: art('key'), reach: 1 };
      } else if (o.holding) {
        const l = this.onScreen(this.lap());
        // Held out at his side, in reach of him and of the eye.
        wanted = { tip: { x: l.x + 250, y: l.y + 30 }, lean: -0.42, art: art(o.holding), reach: 1 };
      }
    } else if (o.holding && this.phase === 'play' && o.beat !== 'lunge') {
      // Carried, low in the frame.
      wanted = { tip: { x: 930, y: 610 + (calmMotion() ? 0 : this.gaitWeight * Math.sin(this.stride * Math.PI) * 12) }, lean: -0.32, art: art(o.holding), reach: 0.62 };
    } else if (this.lastDoing === 'current') {
      wanted = { tip: { x: 150 + Math.sin(this.time * 40) * 3, y: 640 }, lean: 0.35, art: art('leads'), reach: 0.5 };
    }
    // Drawn back at once, but not from the lock that has just given: that one is seen to leave.
    const k = 1 - Math.exp(-dt * (wanted ? 9 : this.ending === 'freed' ? 6 : 16));
    if (wanted) {
      this.hand = {
        tip: { x: lerp(this.hand.tip.x, wanted.tip.x, k), y: lerp(this.hand.tip.y, wanted.tip.y, k) },
        lean: lerp(this.hand.lean, wanted.lean, k),
        art: wanted.art,
      };
    }
    this.handReach = lerp(this.handReach, wanted ? wanted.reach : 0, k);
    if (this.handReach < 0.004) this.handReach = 0;
    this.support = lerp(this.support, support, k);
  }

  /** Whether this take is painted: the leads or the hammer, off the bench, with the atlas loaded and motion on. */
  private takesPainted(what: Item): what is 'leads' | 'hammer' {
    return (what === 'leads' || what === 'hammer') && this.shed.place === 'bench' && !calmMotion() && sprite(TAKE_ATLAS) !== undefined;
  }

  /** Whether the thing still lies on the bench while the hand goes for it. */
  private stillLying(what: 'leads' | 'hammer'): boolean {
    return this.take?.what === what && !this.take.back && this.takesPainted(what) && this.take.t < TAKE_CLOSE;
  }

  /** Whether the hand still has the thing while it lays it back on the bench. */
  private layingBack(what: 'leads' | 'hammer'): boolean {
    return this.take?.what === what && this.take.back === true && this.takesPainted(what) && TAKE_SECONDS - this.take.t >= TAKE_CLOSE;
  }

  /** The open hand out to the thing, the fingers closing on it, then the arm drawn back with it. */
  private reachForBench(what: 'leads' | 'hammer', t: number): void {
    const gesture = TAKES[what];
    const point = (x: number, y: number): Point => this.onScreen({ x, y: y - OVER * SHOT.bench.focusY });
    const [gx = 0, gy = 0] = gesture.grip;
    const [rx = 0, ry = 0] = gesture.reach;
    const grip = point(gx, gy);
    const zoom = Math.hypot(point(gx + 100, gy).x - grip.x, point(gx + 100, gy).y - grip.y) / 100;
    this.support = 0;
    if (t < TAKE_CLOSE) {
      this.hand = { tip: point(gx + rx, gy + ry), lean: -0.45, art: 'desk_hand_open' };
      this.handReach = 0.1 + 0.9 * smooth(t / TAKE_CLOSE);
      return;
    }
    this.hand = { tip: grip, lean: -0.45, art: `shed_hands_${what}` };
    const lift = gesture.lift;
    const index = t < TAKE_LIFT ? gesture.close : lift[Math.min(lift.length - 1, Math.floor((t - TAKE_LIFT) / 0.04))] ?? gesture.close;
    this.handReach = t < TAKE_LIFT ? 1 : 1 - 0.9 * smooth((t - TAKE_LIFT) / (TAKE_SECONDS - TAKE_LIFT));
    this.takeCel = { index, at: grip, zoom };
  }

  /** The camera eases toward where the moment wants it. */
  private follow(dt: number): void {
    const o = this.shed;
    const still = calmMotion();
    const target: Cam = { zoom: 1.05, x: CX + (still ? 0 : Math.sin(this.time * 0.45) * 6), y: CY + (still ? 0 : Math.cos(this.time * 0.33) * 4) };
    const sitting = this.lastDoing === 'silence';
    this.seated = clamp01(this.seated + (sitting ? dt * 1.6 : -dt * 2.4));
    if (this.phase === 'outro' && this.ending === 'freed') {
      // Stepped back to let him stand up and by: his head and the shackle on the floor both in the frame.
      target.zoom = 1.02;
      target.y = CY - 5;
    } else if (o.place === 'post' && o.heading === null) {
      const face = this.mouth();
      const n = smooth(o.near);
      if (o.beat === 'lunge' || this.ending === 'bitten') {
        target.zoom = still ? 1.31 : 1.5;
        target.x = face.x;
        target.y = face.y + 60;
      } else if (o.beat === 'answer' || o.beat === 'flash') {
        target.zoom = lerp(1.32, 1.6, n) + (o.beat === 'answer' ? Math.min(0.12, o.clock * 0.02) : 0);
        target.x = lerp(target.x, face.x, 0.9);
        target.y = lerp(target.y, face.y + 70, 0.9);
      } else if (n > 0) {
        target.zoom = 1.05 + 0.34 * n;
        target.x = lerp(target.x, face.x, n);
        // Up to the padlock while the key is in it: it was half under the bar, and Hugo's sleeve ended above the other.
        target.y = lerp(target.y, face.y + (this.lastDoing === 'unlock' ? -16 : 110), n);
      }
      // Sitting on an upturned pot: lower, a little wider, looking up at him.
      target.y -= this.seated * 46;
      target.zoom -= this.seated * 0.03;
    }
    const k = 1 - Math.exp(-dt * (!still && (o.beat === 'lunge' || this.recoil) ? 10 : 4.5));
    this.cam.zoom = lerp(this.cam.zoom, target.zoom, k);
    this.cam.x = lerp(this.cam.x, target.x, k);
    this.cam.y = lerp(this.cam.y, target.y, k);
    // Looking away: while the current runs, and while it is ended with the hammer.
    const look = this.lastDoing === 'current' || (this.phase === 'outro' && (this.ending === 'finished' || (this.ending === 'emptied' && this.phaseTime > 2.6)));
    this.away = clamp01(this.away + (look ? dt * 2.2 : -dt * 1.8));
  }

  private light(dt: number): void {
    const { presence, place, beat } = this.shed, zone = zoneOf(presence), post = place === 'post';
    const turn = 1 - Math.exp(-dt * 7);
    this.gloom += ((post && beat !== 'arrive' ? GLOOM[zone] : 0) - this.gloom) * turn;
    this.warmth += ((post && zone === 'lucid' ? 1 : 0) - this.warmth) * turn;
    this.menace = beat === 'lunge' ? 1 : Math.max(0, this.menace - dt * 4);
  }

  // ───────────────────────────── HUD ─────────────────────────────

  private syncHud(): void {
    this.opening.layer.hidden = this.paused || this.phase !== 'play' || this.shed.beat !== 'arrive' || this.shed.walk > .01;
    const s = S();
    const o = this.shed;

    const titleOn = this.phase === 'intro' && this.phaseTime > 0.3 && this.phaseTime < INTRO_SECONDS - 0.5;
    this.titleEl.classList.toggle('on', titleOn);

    const inPlay = this.phase === 'play' && this.flourInsert === null;
    this.root.toggleAttribute('data-talking', (o.named || o.knowsKnocks) && this.phase === 'play');
    const prompts = inPlay && !this.paused ? promptsOf(o) : [];
    const signature = prompts.map((p) => `${p.id}:${p.to ?? ''}:${p.id === 'silence' ? o.named : ''}`).join('|');
    if (signature !== this.promptSignature) {
      this.promptSignature = signature;
      this.promptEls.clear();
      this.pickups.clear();
      this.suppliesEl.replaceChildren();
      const nodes = prompts.map((prompt) => this.buildPrompt(prompt));
      replaceAnswers(this.questionsEl, nodes.filter(node => node.classList.contains('ask')), this.root);
      replacePrompts(this.promptsEl, nodes.filter(node => !node.classList.contains('ask')), this.root);
    }
    const held = this.held();
    this.positionSupplies();
    for (const prompt of prompts) {
      const node = this.promptEls.get(prompt.id);
      if (!node) continue;
      node.style.setProperty('--p', String(clamp01(prompt.progress ?? (prompt.id === 'silence' ? o.presence / silenceCeilingOf(o) : 0))));
      const spec = SPEC[prompt.id];
      node.classList.toggle('held', spec.hold !== undefined && held[spec.hold]);
      if (spec.ask) {
        const fragile = voiceSeconds(o) < replySeconds(o, spec.ask) + .1;
        const state = spec.ask === 'first'
          ? (o.fragments + 1) + '/' + SHED.firstCuts.length + (fragile ? line(' · fragile', ' · fading') : line(' · stable', ' · steady'))
          : fragile ? line('Voix fragile', 'Fading voice') : line('Voix stable', 'Steady voice');
        const hint = node.querySelector('small')!;
        if (hint.textContent !== state) hint.textContent = state;
        node.classList.toggle('fragile', fragile);
      }
    }

    // The gauge: where he is, between the virus and the man.
    const gaugeOn = inPlay && o.beat !== 'arrive';
    const zone = zoneOf(o.presence);
    this.gaugeEl.classList.toggle('on', gaugeOn);
    this.gaugeEl.dataset['zone'] = zone;
    this.needleEl.style.left = `${o.presence * 100}%`;
    if (this.zoneEl.textContent !== s.shed.gauge[zone]) this.zoneEl.textContent = s.shed.gauge[zone];
    this.remnantEl.classList.toggle('on', o.hurt);
    this.remnantEl.classList.toggle('low', o.remnant < 0.35);
    this.remnantFill.style.width = `${o.remnant * 100}%`;
    const draining = o.hurt && this.lastDoing === 'current' && o.presence > SHED.breaking;
    // As far as silence brings him: its key says so too.
    const hushed = this.lastDoing === 'silence' && !o.named && !o.briefed && o.presence >= SHED.silenceCeiling;
    this.promptEls.get('silence')?.classList.toggle('spent', hushed);
    const tip = !inPlay ? ''
      : o.beat === 'arrive' ? line('Sur le seuil · Examiner', 'Doorway · Inspect')
      : o.beat === 'lunge' ? s.shed.prompt.dodge
      : o.beat === 'answer' && o.close ? line('Reculer pendant sa réponse', 'Step back while he speaks')
      : draining ? line('Coupe le courant !', 'Cut the power!')
      : canAsk(o) ? s.shed.window
      : o.close ? line('À sa portée', 'Within reach')
      : o.place === 'post' && o.near > 0 && o.presence < SHED.feral ? line('Il va bondir', 'He’ll lunge')
      : hushed ? line('Le silence ne suffit plus.', 'Silence is not enough.') : '';
    if (this.windowEl.textContent !== tip) this.windowEl.textContent = tip;
    this.windowEl.classList.toggle('on', !!tip);
    this.windowEl.classList.toggle('danger', draining || o.beat === 'lunge' || (o.near > 0 && o.presence < SHED.feral));

    const tapping = o.beat === 'knocking';
    const note = tapping ? (o.clock >= SHED.knocks[3]
      ? line('Son ongle contre le poteau. Quatre.', 'His nail against the post. Four.')
      : o.clock >= SHED.knocks[2] ? line('Toc. Toc. Toc…', 'Tap. Tap. Tap…')
      : o.clock >= SHED.knocks[1] ? line('Toc. Toc.', 'Tap. Tap.') : o.clock >= SHED.knocks[0] ? line('Toc.', 'Tap.') : '')
      : this.phase === 'outro' && this.ending === 'chained' && this.phaseTime > 1.8 ? s.shed.later : '';
    this.noteEl.classList.toggle('knocks', tapping);
    if (this.noteEl.textContent !== note) this.noteEl.textContent = note;
    this.noteEl.classList.toggle('on', note !== '');
  }

  /** Map the hit areas and key hints through the actual camera, including the settling motion. */
  private positionSupplies(): void {
    if (!this.pickups.size) return;
    const layer = this.groundShots()[0]!;
    const top = -OVER * layer.shot.focusY;
    for (const [id, button] of this.pickups) {
      const box = SUPPLIES[PICKUP[id]!];
      const a = pointOnShot(layer.shot, layer.cam, { x: box.x, y: box.y + top });
      const b = pointOnShot(layer.shot, layer.cam, { x: box.x + box.w, y: box.y + box.h + top });
      button.style.left = a.x / STAGE_W * 100 + '%';
      button.style.top = a.y / STAGE_H * 100 + '%';
      button.style.width = (b.x - a.x) / STAGE_W * 100 + '%';
      button.style.height = (b.y - a.y) / STAGE_H * 100 + '%';
      const key = this.promptEls.get(id)!;
      key.style.left = (a.x + b.x) / 2 + 'px';
      key.style.top = Math.max(BAR + 30, a.y - 20) + 'px';
    }
    // The camera turns toward the wall while the current flows.
    this.suppliesEl.hidden = this.away > .05;
  }

  private buildPrompt(prompt: Prompt): HTMLElement {
    const s = S();
    const o = this.shed;
    const spec = SPEC[prompt.id];
    const label =
      prompt.id === 'go_left' || prompt.id === 'go_right'
        ? fmt(s.shed.prompt.go, { place: prompt.to ? s.shed.place[prompt.to] : '' })
        : prompt.id === 'silence' && o.named
          ? s.shed.prompt.silenceNamed
          : prompt.id === 'silence' && o.briefed
            ? s.shed.prompt.errand
            : s.shed.prompt[prompt.id];
    const keys = spec.keys.map((key) => el('kbd', { class: `key-${key}`, text: key in s.orchard.key ? s.orchard.key[key as keyof typeof s.orchard.key] : key }));
    const node = el(
      'button',
      {
        class: `qte qte-${prompt.id}${spec.how ? ` how-${spec.how}` : ''}${spec.big ? ' big' : ''}${spec.ask || prompt.id === 'knock' ? ' ask' : ''}`,
        style: spec.at ? { left: `${spec.at.x}px`, top: `${spec.at.y}px` } : {},
      },
      [el('span', { class: 'keys' }, keys), el('span', { class: 'what' }, [label, spec.how ? el('small', { text: s.orchard.how[spec.how] }) : null])],
    );
    if (spec.ask) node.querySelector('.what')!.append(el('small'));
    bindPromptButton(node, this.promptsEl, prompt.id, !!spec.hold, code => this.promptDown(prompt.id, code));
    const item = PICKUP[prompt.id];
    if (item) {
      const { x, y, w, h } = SUPPLIES[item];
      const d = outlinePath(OUTLINES[item]);
      const shape = svg('path', { class: 'place-shape', d });
      const pickup = el('button', { class: 'shed-pickup', data: { item }, title: label, onClick: () => this.promptDown(prompt.id) });
      pickup.append(svg('svg', { viewBox: `${x} ${y} ${w} ${h}`, 'aria-hidden': 'true' }, [shape, svg('path', { class: 'shed-hand', d })]));
      pickup.tabIndex = -1; // Tab already reaches this action via its labelled key.
      pickup.setAttribute('aria-label', label);
      // The thing and its key light up together, whichever of the two he is on.
      const light = (): void => {
        const pointed = pointedAt(pickup);
        node.classList.toggle('aimed', pointed);
        shape.classList.toggle('is-on', pointed || pointedAt(node));
        shape.classList.toggle('is-focus', reached(node));
      };
      for (const either of [pickup, node]) onPointed(either, light);
      this.pickups.set(prompt.id, pickup);
      this.suppliesEl.append(pickup);
    }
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

  private drawShot(ctx: CanvasRenderingContext2D, shot: Shot, cam: Cam, alpha: number, props?: () => void): void {
    if (alpha <= 0) return;
    const top = -OVER * shot.focusY;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.transform(...shotTransform(shot, cam));
    const art = sprite(shot.plate);
    if (art) ctx.drawImage(art.img, 0, top, PLATE.w, PLATE.h);
    else {
      ctx.fillStyle = '#3a2a1a';
      ctx.fillRect(0, top, PLATE.w, PLATE.h);
    }
    props?.();
    ctx.restore();
  }

  private readonly chainLinks = new Image();

  /** A chain from one point to another, link by link, slack on the ground or taut: links of the painted one it hangs from (tools/shed-chain.py). */
  private drawChain(ctx: CanvasRenderingContext2D, from: Point, to: Point, sag: number, ring: number): void {
    const art = this.chainLinks;
    if (!art.complete || !art.naturalWidth) return;
    const links = Math.max(3, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 15));
    const curve = (t: number): number => lerp(from.y, to.y, t) + Math.sin(t * Math.PI) * (sag + ring * Math.sin(t * Math.PI * 3));
    const lies = clamp01(sag / 26);
    for (let i = 0; i < links; i++) contactShadow(ctx, lerp(from.x, to.x, (i + 0.5) / links) + 2, curve((i + 0.5) / links) + 6, 15, 7, 0.5 * lies);
    // One in two is seen from its side, the next edge on, through both of its neighbours.
    for (const edge of [0, 1]) {
      for (let i = edge; i < links; i += 2) {
        const t = (i + 0.5) / links;
        const x = lerp(from.x, to.x, t);
        const y = curve(t);
        const next = Math.min(1, t + 0.5 / links);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(curve(next) - y, lerp(from.x, to.x, next) - x));
        if (edge) ctx.drawImage(art, 0, 32, 56, 16, -14, -4, 28, 8);
        else ctx.drawImage(art, 0, 0, 56, 32, -14, -8, 28, 16);
        ctx.restore();
      }
    }
  }

  private readonly leadPainting = new Image();
  /** Traced on the 1280 × 853 paintings. The tabletop leads curl over the timber lip. */
  private readonly leadPaths = {
    bench: [
      new Path2D('M 378 532 C 407 537 395 574 462 581 S 568 565 591 588 C 619 615 574 619 590 633 C 604 645 604 641 608 664 C 622 751 650 808 714 893'),
      new Path2D('M 379 547 C 421 550 405 590 479 599 S 565 582 574 599 C 583 617 550 621 553 636 C 553 652 568 647 570 678 C 570 743 601 827 641 886'),
    ],
    post: [
      new Path2D('M 104 511 C 87 524 97 540 67 543 S 20 531 -8 544 L -50 560'),
      new Path2D('M 101 520 C 82 523 84 552 58 554 S 19 544 -6 551 L -50 568'),
    ],
  };

  private drawLeads(ctx: CanvasRenderingContext2D, place: 'bench' | 'post', live: boolean): void {
    const bench = place === 'bench';
    const painted = this.leadPainting.complete && this.leadPainting.naturalWidth > 0;
    ctx.save();
    ctx.translate(0, -OVER * SHOT[place].focusY);
    ctx.lineCap = 'round';
    for (const [index, lead] of this.leadPaths[place].entries()) {
      const red = index === 0;
      ctx.save();
      ctx.translate(-2, 4);
      ctx.strokeStyle = '#301d1180';
      ctx.lineWidth = 11;
      ctx.stroke(lead);
      ctx.restore();
      if (painted) continue;
      ctx.strokeStyle = red ? '#48261d' : '#28231d';
      ctx.lineWidth = 9;
      ctx.stroke(lead);
      const sleeve = ctx.createLinearGradient(0, bench ? 530 : 505, 0, bench ? 760 : 573);
      sleeve.addColorStop(0, red ? '#985139' : '#574f41');
      sleeve.addColorStop(.45, red ? '#aa5537' : '#61594b');
      sleeve.addColorStop(.56, red ? '#713a2b' : '#403c34');
      sleeve.addColorStop(1, red ? '#593428' : '#38352f');
      ctx.strokeStyle = sleeve;
      ctx.lineWidth = 6.3;
      ctx.stroke(lead);
      ctx.save();
      ctx.translate(.5, -1.5);
      ctx.strokeStyle = red ? '#e6986594' : '#b0a38c80';
      ctx.setLineDash([12, 8, 3, 7, 34, 21]);
      ctx.lineWidth = 1.2;
      ctx.stroke(lead);
      ctx.restore();
    }
    // Rubber cross-sections and scuffs are sampled from the original coil painting, then
    // laid along these paths. The bench cutout begins at the occluding edge of the box.
    if (painted) {
      if (bench) ctx.drawImage(this.leadPainting, 0, 0, 363, 336, 366, 517, 363, 336);
      else ctx.drawImage(this.leadPainting, 363, 0, 180, 82, -62, 497, 180, 82);
    }
    if (live) this.drawContact(ctx, bench ? { x: 378, y: 539 } : { x: 102, y: 516 });
    ctx.restore();
  }

  private drawContact(ctx: CanvasRenderingContext2D, point: Point): void {
    const still = calmMotion();
    const cycle = (this.time * 4) % 1;
    const pulse = still ? .52 : .28 + .72 * Math.max(0, 1 - cycle * 4) ** 2;
    const halo = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, 42);
    halo.addColorStop(0, `rgba(255, 222, 130, ${pulse * .58})`);
    halo.addColorStop(1, 'rgba(255, 182, 91, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(point.x - 42, point.y - 42, 84, 84);
    if (still || cycle > .29) return;
    ctx.save();
    ctx.globalAlpha *= pulse;
    ctx.strokeStyle = '#fff1b5';
    ctx.lineWidth = 2.2;
    const sway = Math.sin(Math.floor(this.time * 4) * 2.7) * 8;
    ctx.beginPath();
    ctx.moveTo(point.x - 6, point.y + 3);
    ctx.lineTo(point.x - 1, point.y - 8 - sway);
    ctx.lineTo(point.x + 5, point.y + 3 + sway * .5);
    ctx.lineTo(point.x + 12, point.y - 7);
    ctx.stroke();
    ctx.restore();
  }

  /** Him, where he sits: the painted frame of the moment (or, without them, the older paintings cross-faded). */
  private drawBaker(ctx: CanvasRenderingContext2D, base: Point, height: number, chainFrom: Point | null): void {
    if (this.ending === 'freed' && (this.phase === 'card' || this.phaseTime >= EXIT.rise)) {
      this.drawExit(ctx, base, height, chainFrom);
      return;
    }
    const o = this.shed;
    const still = calmMotion();
    const frame = this.frameNow();
    const zone = zoneOf(o.presence);
    const beast = this.animated() ? this.beast : null;
    // Drawn whole, he can only be stretched a little: as himself his chest does it.
    const breathe = still ? 0 : Math.sin(this.time * (zone === 'feral' ? 3.4 : 1.6)) * 0.008 * (1 - this.face.himself);
    const jitter = !still && zone === 'feral' ? Math.sin(this.time * 31) * 1.6 : 0;
    let x = base.x + jitter;
    let y = base.y;
    let h = height * (1 + breathe);
    // He goes down with the effort, his shoulders up with a snarl.
    if (beast) h *= (1 - .012 * beast.lean + .01 * beast.jaw) * (o.beat === 'arrive' ? headUp(this.time - HEAD_UP).tall : 1);
    const recoil = this.recoil ? clamp01(this.recoil.time / RECOIL_SECONDS) : 1;
    let extension = 0;
    if (o.beat === 'lunge') extension = still ? .16 : lungeExtension(o.clock);
    else if (this.ending === 'bitten') extension = still ? .16 : 1 + this.phaseTime * 2;
    else if (!still && this.recoil) extension = this.recoil.extension * (1 - smooth(recoil / .75));
    // He comes at the eye: painted, he gathers himself first, and only the spring and the reach come closer.
    const near = frame ? Math.max(0, (extension - .25) / .75) : extension;
    if (near > 0) {
      h = height * (1 + near * 1.5);
      y = base.y + height * .9 * near;
      if (!still) x += Math.sin(this.time * 23) * 5 * Math.min(1, near);
    }
    const lean = (beast?.lean ?? 0) * PULL_LEAN;
    // Without painted frames, the older paintings cross-fade.
    const fadeFrom = this.animated() ? this.fadeFrom : this.prevPose;
    const fadeTo = this.animated() ? this.shown : this.pose;
    const fade = still ? 1 : smooth((this.time - (this.animated() ? this.fadeAt : this.poseAt)) / POSE_FADE);
    if (chainFrom) {
      const attach = (pose: Pose): Point => this.shackleOf({ pose, shackle: [] }, x, y, h);
      const end = frame ? this.shackleOf(frame, x, y, h) : (() => {
        const a = attach(fadeFrom), b = attach(fadeTo);
        return { x: lerp(a.x, b.x, fade), y: lerp(a.y, b.y, fade) };
      })();
      const ring = still ? 0 : Math.sin(recoil * Math.PI * 6) * (1 - recoil) ** 2 * 24;
      const pulled = beast?.chain ?? { taut: 0, shiver: 0 };
      this.drawChain(ctx, chainFrom, { x: end.x + lean * (y - end.y), y: end.y }, lerp(26, 0, Math.max(clamp01(near * 1.6), pulled.taut * .8)), ring + pulled.shiver * 11);
    }
    contactShadow(ctx, base.x, base.y - 6, height * 0.52, height * 0.1, 0.8);
    if (frame) {
      // He leans from where he stands: his feet stay there.
      ctx.save();
      ctx.transform(1, 0, -lean, 1, lean * y, 0);
      this.drawFrame(ctx, frame, x, y, h, 1);
      ctx.restore();
      return;
    }
    if (fade < 1) this.drawSprite(ctx, POSE_SPRITE[fadeFrom], x, y, h, { alpha: 1 - fade });
    this.drawSprite(ctx, POSE_SPRITE[fadeTo], x, y, h, { alpha: fade });
  }

  /** One frame of him: an older painting, or a cel of the atlas laid in the seat frame. */
  private drawFrame(ctx: CanvasRenderingContext2D, frame: BakerFrame, x: number, y: number, h: number, alpha: number): void {
    if (alpha <= 0) return;
    const face = this.animated() ? sprite(FACE_SPRITE) : undefined;
    const jaw: Jaw = { mouth: this.face.mouth, mumble: this.face.mumble, snarl: this.beast.jaw };
    if (frame.pose) {
      const painting = sprite(POSE_SPRITE[frame.pose as Pose]);
      if (face && painting && frame.pose === 'lucid') {
        this.face.draw(ctx, painting, face, x, y, h);
        return;
      }
      this.drawSprite(ctx, POSE_SPRITE[frame.pose as Pose], x, y, h, { alpha });
      if (face && painting) drawFaceOver(ctx, face, frame.pose, jaw, x - painting.w * h / painting.h / 2, y - h, h / painting.h);
      return;
    }
    const atlas = sprite(BAKER.sprite);
    const rect = frame.cel === undefined ? undefined : BAKER.cels[frame.cel];
    if (!atlas || !rect) return;
    const [sx, sy, sw, sh, ox, oy, p] = rect;
    const k = h / SEAT_UNITS;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(atlas.img, sx, sy, sw, sh, x + ox * k, y + oy * k, (sw / p) * k, (sh / p) * k);
    if (face && frame.cel !== undefined) drawFaceOver(ctx, face, frame.cel, jaw, x + ox * k, y + oy * k, k / p);
    ctx.restore();
  }

  /** Where the end of his chain is in a frame drawn at x, y, `h` tall. */
  private shackleOf(frame: BakerFrame, x: number, y: number, h: number): Point {
    if (frame.pose) {
      const pose = frame.pose as Pose;
      const art = sprite(POSE_SPRITE[pose]);
      const w = art ? (art.w / art.h) * h : h * .8;
      return { x: x + (SHACKLE[pose].x - .5) * w, y: y + (SHACKLE[pose].y - 1) * h };
    }
    const k = h / SEAT_UNITS;
    return { x: x + (frame.shackle[0] ?? 0) * k, y: y + (frame.shackle[1] ?? 0) * k };
  }

  /**
   * Let go: he gets up, the shackle slipping off onto the floor, stands a moment with his hand on his heart, then walks
   * past toward the door, coming nearer the eye at every step. On the card, only the chain and the open shackle are left.
   */
  private drawExit(ctx: CanvasRenderingContext2D, base: Point, height: number, chainFrom: Point | null): void {
    const still = calmMotion();
    const rise = sequence('rise');
    const walk = sequence('walk');
    const k = height / SEAT_UNITS;
    const gone = this.phase === 'card';
    if (!rise || !walk || !sprite(BAKER.sprite)) {
      // Without the painted frames: the older standing painting, at his standing height, fading where he stands.
      if (chainFrom) this.drawChain(ctx, chainFrom, { x: SPOT.tether.x + 146, y: SPOT.tether.y + 26 }, 28, 0);
      if (!gone) this.drawSprite(ctx, POSE_SPRITE.stand, base.x, base.y, height * BAKER.standing, { alpha: 1 - clamp01((this.phaseTime - EXIT.walk) / EXIT.walkSeconds) });
      return;
    }
    const last = rise.frames[rise.frames.length - 1]!;
    const rest = { x: base.x + (last.shackle[0] ?? 0) * k, y: base.y + (last.shackle[1] ?? 0) * k };
    const t = this.phaseTime;
    let frame: BakerFrame | null = null;
    let onFloor = true;
    let x = base.x, y = base.y, h = height, alpha = 1, bent = 0;
    const riseU = still ? 1 : (t - EXIT.rise) / EXIT.riseSeconds;
    if (gone) frame = null;
    else if (riseU < 1) {
      const up = rising(rise.frames, riseU);
      frame = rise.frames[up.index]!;
      onFloor = up.index >= (rise.dropped ?? 0);
      bent = up.bent;
    } else if (still || t < EXIT.walk) {
      frame = last;
      if (still) alpha = 1 - clamp01((t - EXIT.walk) / EXIT.walkSeconds);
    } else if (t < EXIT.walk + EXIT.walkSeconds) {
      const tw = t - EXIT.walk;
      const setOff = (walk.cycle ?? 0) * EXIT.setOffFrameSeconds;
      const index = tw < setOff ? Math.floor(tw / EXIT.setOffFrameSeconds) : cycleIndex(walk, tw - setOff, EXIT.walkFrameSeconds);
      frame = walk.frames[index]!;
      // Toward the eye at an even pace: his eyes stay on the horizon of a viewer his height, his feet come down past the frame.
      const s = clamp01(tw / EXIT.walkSeconds);
      const d = 1 - EXIT.approach * s;
      const horizon = base.y - EXIT.eyes * height * BAKER.standing;
      x = base.x + (EXIT.across * k * s) / d;
      y = horizon + (base.y - horizon) / d;
      h = height / d;
      alpha = 1 - clamp01((tw - 1.6) / 0.4);
    }
    if (chainFrom) this.drawChain(ctx, chainFrom, onFloor || !frame ? rest : this.shackleOf(frame, x, y, h), onFloor ? 28 : 26, 0);
    if (onFloor) this.drawShackleProp(ctx, rest, k);
    if (!frame) return;
    contactShadow(ctx, x, y - 6, h * 0.42, h * 0.08, 0.8 * alpha);
    ctx.save();
    ctx.transform(1, 0, 0, 1 - bent, 0, bent * y);
    this.drawFrame(ctx, frame, x, y, h, alpha);
    ctx.restore();
  }

  /** The open shackle he left on the floor, hung from its ring where the chain ends. */
  private drawShackleProp(ctx: CanvasRenderingContext2D, ring: Point, k: number): void {
    const atlas = sprite(BAKER.sprite);
    const rect = BAKER.props.shackle === undefined ? undefined : BAKER.cels[BAKER.props.shackle];
    if (!atlas || !rect) return;
    const [sx, sy, sw, sh, ox, oy, p] = rect;
    ctx.drawImage(atlas.img, sx, sy, sw, sh, ring.x + ox * k, ring.y + oy * k, (sw / p) * k, (sh / p) * k);
  }

  private propsOf(place: Place): () => void {
    return () => {
      const ctx = this.app.ctx;
      const o = this.shed;
      if (place === 'post') {
        if (this.ending === 'freed') this.drawOpenLock(ctx);
        else this.drawKnockedLock(ctx);
        if (o.wired) this.drawLeads(ctx, 'post', this.lastDoing === 'current');
        this.drawBaker(ctx, SPOT.seat, SEATED, SPOT.tether);
      }
      if (place === 'bench') {
        // The picture has the leads and the hammer lying on the bench: not once they have been taken.
        if ((o.holding === 'leads' && !this.stillLying('leads')) || this.layingBack('leads') || o.wired) this.drawBenchGap(ctx, 'leads');
        if ((o.holding === 'hammer' && !this.stillLying('hammer')) || this.layingBack('hammer')) this.drawBenchGap(ctx, 'hammer');
        if (o.wired) this.drawLeads(ctx, 'bench', this.lastDoing === 'current');
      }
    };
  }

  private readonly openLock = new Image();

  /** The padlock has given: its body drops off one leg of the shackle and swings from the other. Shut, it is the plate's own. */
  private drawOpenLock(ctx: CanvasRenderingContext2D): void {
    const art = this.openLock;
    if (!art.complete || !art.naturalWidth) return;
    const { place, body, heel, drop, hang } = LOCK;
    const still = calmMotion(), settled = still || this.phase === 'card';
    const t = this.phaseTime, given = settled ? 1 : smooth(t / 0.12);
    ctx.save();
    if (still && this.phase !== 'card') ctx.globalAlpha *= smooth(t / 0.25);
    ctx.translate(0, -OVER * SHOT.post.focusY);
    ctx.drawImage(art, 0, 0, place.w, place.h, place.x, place.y, place.w, place.h);
    ctx.translate(heel.x, heel.y + drop * given);
    ctx.rotate(settled ? hang : hang * (1 - Math.exp(-2.4 * t) * Math.cos(8.5 * t)));
    // It hangs clear of the post now, and throws its shade on it.
    ctx.shadowColor = `rgba(14, 8, 4, ${0.6 * given})`;
    ctx.shadowBlur = 9;
    ctx.shadowOffsetX = 5;
    ctx.shadowOffsetY = 6;
    ctx.drawImage(art, 0, place.h, body.sw, body.sh, body.x - heel.x, body.y - heel.y, body.sw * body.scale, body.sh * body.scale);
    ctx.restore();
  }

  /** The padlock is the plate's own, but for the moment after a pull on the chain. */
  private drawKnockedLock(ctx: CanvasRenderingContext2D): void {
    const art = this.animated() ? sprite(FACE_SPRITE) : undefined, turn = this.beast.knock * LOCK_KNOCK;
    if (!art || Math.abs(turn) < .0008) return;
    ctx.save();
    ctx.translate(0, -OVER * SHOT.post.focusY);
    drawKnockedLock(ctx, art, turn);
    ctx.restore();
  }

  private readonly benchGaps = new Map<keyof typeof BENCH_ITEMS, HTMLCanvasElement>();

  /** Paints the bare bench where something lay. Without the bare picture the thing simply stays painted. */
  private drawBenchGap(ctx: CanvasRenderingContext2D, what: keyof typeof BENCH_ITEMS): void {
    const box = BENCH_ITEMS[what];
    let patch = this.benchGaps.get(what);
    if (!patch) {
      const bare = sprite(BENCH_BARE);
      if (!bare) return;
      patch = featheredPatch(bare, box);
      this.benchGaps.set(what, patch);
    }
    ctx.drawImage(patch, box.x, box.y - OVER * SHOT.bench.focusY, box.w, box.h);
  }

  private groundShots(): ShotLayer<Place>[] {
    const o = this.shed;
    const still = calmMotion();
    const step = still ? 0 : this.gaitWeight * Math.sin(this.stride * Math.PI);
    const bob = step * 6;

    if (this.phase === 'intro' || o.beat === 'arrive') {
      // In at the door, toward the shape against the post.
      const w = smooth(o.walk);
      const zoom = 1.04 + (still ? 0 : Math.min(this.time, INTRO_SECONDS) * .005) + w * 0.9;
      const cam: Cam = { zoom, x: lerp(CX, SPOT.far.x, w), y: lerp(CY, SPOT.far.y - 60, w) + bob };
      const arriving = clamp01((o.walk - POST_FADE_START) / (1 - POST_FADE_START));
      const shots: ShotLayer<Place>[] = [{ shot: WIDE, cam, alpha: 1 }];
      if (arriving > 0) shots.push({ shot: SHOT.post, place: 'post', cam: { zoom: 1.22 - 0.17 * arriving, x: CX, y: CY + bob }, alpha: arriving });
      return shots;
    }

    const roll = step * .006;
    const cam: Cam = { zoom: this.cam.zoom + Math.abs(roll) * 2.4, x: this.cam.x, y: this.cam.y + bob, roll };
    if (o.heading !== null && o.walk > 0) {
      const direction = Math.sign(PLACES.indexOf(o.heading) - PLACES.indexOf(o.place));
      const e = smooth(o.walk);
      const incoming = clamp01((e - 0.4) / 0.45);
      return [
        { shot: SHOT[o.place], place: o.place, cam: { zoom: cam.zoom + 0.1 * e, x: cam.x + direction * e * 240, y: cam.y, roll }, alpha: 1 },
        { shot: SHOT[o.heading], place: o.heading, cam: { zoom: cam.zoom + 0.1 * (1 - e), x: CX - direction * (1 - e) * 240, y: CY + bob, roll }, alpha: incoming },
      ];
    }
    return [{ shot: SHOT[o.place], place: o.place, cam, alpha: 1 }];
  }

  private drawGround(ctx: CanvasRenderingContext2D): void {
    for (const layer of this.groundShots()) {
      const props = layer.place ? this.propsOf(layer.place) : () => this.drawBaker(ctx, SPOT.far, 150, null);
      this.drawShot(ctx, layer.shot, layer.cam, layer.alpha, props);
    }
  }

  /** The bare wall, and his shadow on it: what is seen of the current, and of the hammer. */
  private drawWall(ctx: CanvasRenderingContext2D, alpha: number): void {
    if (alpha <= 0) return;
    const still = calmMotion();
    const pan = (1 - smooth(alpha)) * 220;
    this.drawShot(ctx, WALL, { zoom: 1.08 + (still ? 0 : Math.sin(this.time * 0.6) * 0.01), x: CX + pan, y: CY }, alpha, () => {
      const hammer = this.ending === 'finished' || this.ending === 'emptied';
      // With the leads off he is still between the light and the wall: his shadow leaves with it.
      const live = this.lastDoing === 'current';
      const blow = this.ending === 'finished' ? 1.9 : 3.6;
      const struck = hammer && this.phaseTime > blow;
      const shock = sequence('shock');
      const collapse = sequence('collapse');
      if (this.animated() && shock && collapse) {
        // Painted: the current runs through him in convulsions; struck, he keels over.
        const frame = live
          ? shock.frames[cycleIndex(shock, this.time, SHOCK_FRAME_SECONDS)]!
          : frameAt(collapse.frames, struck ? (this.phaseTime - blow) / COLLAPSE_SECONDS : 0);
        const down = struck ? smooth((this.phaseTime - blow) / COLLAPSE_SECONDS) : 0;
        this.drawSilhouette(ctx, frame, 580, 760, 540, 0.42 * (1 - down * .3));
        return;
      }
      const pose: Pose = hammer ? 'slump' : this.shed.presence > SHED.breaking ? 'lunge' : 'feral';
      const jolt = live && !still ? Math.sin(this.time * 28) * 5 + Math.sin(this.time * 43) * 2 : 0;
      const fall = struck ? smooth((this.phaseTime - blow) / .36) : 0;
      this.drawSilhouette(ctx, { pose, shackle: [] }, 580 + jolt, 760 + fall * 84, 540, 0.42 * (1 - fall * .6), live ? jolt * .004 : fall * .38);
    });
  }

  /** A frame of him as a soft dark shadow thrown on the planks, stretched by the light from the door. */
  private drawSilhouette(ctx: CanvasRenderingContext2D, frame: BakerFrame, x: number, y: number, height: number, alpha: number, rot = 0): void {
    if (alpha <= 0) return;
    let source: { img: CanvasImageSource; sx: number; sy: number; sw: number; sh: number; left: number; top: number; w: number; h: number };
    if (frame.pose) {
      const art = sprite(POSE_SPRITE[frame.pose as Pose]);
      if (!art) return;
      const width = (art.w / art.h) * height;
      source = { img: art.img, sx: 0, sy: 0, sw: art.w, sh: art.h, left: -width / 2, top: -height, w: width, h: height };
    } else {
      const atlas = sprite(BAKER.sprite);
      const rect = frame.cel === undefined ? undefined : BAKER.cels[frame.cel];
      if (!atlas || !rect) return;
      const [sx, sy, sw, sh, ox, oy, p] = rect;
      const k = height / SEAT_UNITS;
      source = { img: atlas.img, sx, sy, sw, sh, left: ox * k, top: oy * k, w: (sw / p) * k, h: (sh / p) * k };
    }
    const canvas = this.shadowCanvas;
    if (canvas.width !== source.sw || canvas.height !== source.sh) {
      canvas.width = source.sw;
      canvas.height = source.sh;
    }
    const g = canvas.getContext('2d');
    if (!g) return;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, source.sw, source.sh);
    g.drawImage(source.img, source.sx, source.sy, source.sw, source.sh, 0, 0, source.sw, source.sh);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#1a0f08';
    g.fillRect(0, 0, source.sw, source.sh);
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    // Slanted, as light from a low door throws it, and a little wider than he is.
    ctx.transform(1, 0, -0.28, 1, 0, 0);
    ctx.drawImage(canvas, source.left, source.top, source.w * 1.12, source.h);
    ctx.restore();
  }

  /** The door, rope and pots frame the threshold. They stay behind as Hugo goes in. */
  private drawForeground(ctx: CanvasRenderingContext2D): void {
    const o = this.shed;
    if (o.beat !== 'arrive' || o.walk >= POST_FADE_START) return;
    const still = calmMotion();
    const sway = still ? 0 : Math.sin(this.time * 0.9) * 0.02;
    const bob = still ? 0 : this.gaitWeight * Math.sin(this.stride * Math.PI) * 10;
    const progress = o.walk / POST_FADE_START;
    const push = still ? 0 : smooth(progress) * 420;
    ctx.save();
    ctx.globalAlpha *= 1 - smooth((progress - .35) / .65);
    this.drawSprite(ctx, 'shed_fg_door', 40 - push * 1.2, STAGE_H + 40 + bob, 900, { ay: 1 });
    this.drawSprite(ctx, 'shed_fg_rope', 1170 + push * .6, -40 + bob * .4, 380, { ay: 0, rot: sway });
    this.drawSprite(ctx, 'shed_fg_pots', 1210 + push, STAGE_H + 60 + bob, 400);
    ctx.restore();
  }

  /** What the player sees of himself: a hand holding out water, flour, a key, a hammer. */
  private drawBody(ctx: CanvasRenderingContext2D): void {
    const atlas = this.takeCel ? sprite(TAKE_ATLAS) : undefined;
    const cel = this.takeCel ? TAKES.cels[this.takeCel.index] : undefined;
    if (this.takeCel && atlas && cel && this.away < 1) {
      // Drawn back along the arm, as `drawArm` draws a hand that is not reaching.
      const { at, zoom } = this.takeCel;
      const k = zoom / TAKES.scale;
      ctx.save();
      ctx.globalAlpha *= 1 - this.away;
      ctx.translate(at.x, at.y);
      ctx.rotate(this.hand.lean);
      ctx.translate(0, (1 - this.handReach) * ARM_TRAVEL);
      ctx.rotate(-this.hand.lean);
      ctx.scale(k, k);
      ctx.drawImage(atlas.img, cel.x, cel.y, cel.w, cel.h, -cel.ax, -cel.ay, cel.w, cel.h);
      ctx.restore();
      return;
    }
    if (this.handReach > 0 && this.away < 1) {
      const art = sprite(this.hand.art) ?? sprite('desk_hand_open');
      if (this.support > 0.02 && this.hand.art === 'shed_hands_bowl') {
        // The left fingers tuck behind the near edge of the bowl as it comes up.
        drawArm(ctx, sprite('desk_hand_open'), { x: this.hand.tip.x - 48, y: this.hand.tip.y + 66 }, { height: ARM_HEIGHT, lean: 0.55, reach: this.support * this.handReach, mirror: true, alpha: 1 - this.away });
      }
      const { tip, lean } = this.hand, arm = { height: ARM_HEIGHT, lean, reach: this.handReach, alpha: 1 - this.away };
      if (this.hand.art !== 'shed_hands_key') {
        drawArm(ctx, art, tip, arm);
        if (this.hand.art === 'shed_hands_bowl') this.drawWater(ctx);
        return;
      }
      // What of the key is past the hole is in the padlock.
      ctx.save();
      ctx.translate(tip.x, tip.y);
      ctx.rotate(lean);
      ctx.beginPath();
      ctx.rect(-STAGE_W, 0, STAGE_W * 2, STAGE_W * 2);
      ctx.rotate(-lean);
      ctx.translate(-tip.x, -tip.y);
      ctx.clip();
      drawArm(ctx, art, tip, { ...arm, contact: KEY_IN });
      ctx.restore();
    }
  }

  /** The water he has drunk is gone from the bowl, which `drawArm` has just drawn full. */
  private drawWater(ctx: CanvasRenderingContext2D): void {
    const art = this.animated() ? sprite(FACE_SPRITE) : undefined, bowl = sprite('shed_hands_bowl');
    if (!art || !bowl || this.waterSeen > .995) return;
    ctx.save();
    ctx.globalAlpha *= 1 - this.away;
    ctx.translate(this.hand.tip.x, this.hand.tip.y);
    ctx.rotate(this.hand.lean);
    ctx.translate(0, (1 - this.handReach) * ARM_TRAVEL);
    ctx.scale(ARM_HEIGHT / bowl.h, ARM_HEIGHT / bowl.h);
    ctx.translate(-bowl.w * .5, -bowl.h * .04);
    drawWater(ctx, art, this.waterSeen);
    ctx.restore();
  }

  private drawVeil(ctx: CanvasRenderingContext2D): void {
    const o = this.shed;
    const still = calmMotion();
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

    // A shed is dark at the edges; darker, and greener, while only the virus is there. Warmer while he is.
    edge(10, 8, 4, 0.42, 0.42);
    edge(8, 22, 10, this.gloom, 0.45);
    flat('#ffcf7a', this.warmth * (0.05 + (still ? 0 : Math.sin(this.time * 1.4) * 0.015)));
    edge(150, 12, 8, this.red * 0.75 + this.menace * 0.3, 0.3);
    if (still) edge(248, 212, 153, this.flicker * .14 + this.white * .3, .45);
    else {
      flat('#fff3cc', this.flicker * 0.18);
      flat('#fff', this.white);
    }

    if (this.phase === 'intro') flat('#000', 1 - this.phaseTime / 1.4);
    if (this.phase === 'outro' && this.ending) {
      const t = this.phaseTime;
      switch (this.ending) {
        case 'freed':
          flat('#fff6e0', clamp01((t - 5) / 1.2) * DAYLIGHT);
          break;
        case 'finished':
          flat('#000', clamp01((t - 2.4) / 1.4));
          break;
        case 'chained':
          // The door shuts on him: the light goes from the sides in.
          flat('#000', clamp01((t - 1.8) / 1.2));
          break;
        case 'emptied':
          flat('#000', clamp01((t - 4) / 1.4));
          break;
        case 'bitten':
          flat('#3a0604', clamp01(t / 0.3));
          flat('#000', clamp01((t - 0.6) / 1));
          break;
      }
    }
    if (this.phase === 'card') {
      const laid = cardLaid(this.phaseTime);
      // The post comes back from what the way out ended on: the daylight he was let into, or the dark.
      if (this.ending === 'freed') flat('#fff6e0', DAYLIGHT * (1 - laid));
      else flat('#000', 1 - laid);
      flat('#0a0806', 0.45 * laid * this.shade());
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    ctx.save();
    const still = calmMotion();
    if (!still) ctx.translate(Math.sin(this.time * 39) * this.shake, Math.sin(this.time * 53) * this.shake * .65);
    if (this.phase === 'card') this.drawShot(ctx, SHOT.post, { zoom: 1.06 + (still ? 0 : Math.min(this.phaseTime, 2) * 0.004), x: CX, y: CY }, 1, this.ending === 'chained' || this.ending === 'freed' ? this.propsOf('post') : undefined);
    else {
      if (this.away < 1) this.drawGround(ctx);
      this.drawWall(ctx, this.away);
    }
    const slide = -(this.cam.x - CX) * 0.4;
    this.atmo.drawBack(ctx, slide, 0.7);
    if (this.phase !== 'card') this.drawForeground(ctx);
    this.atmo.drawFront(ctx, slide * 1.4);
    ctx.restore();
    if (this.phase !== 'card') this.drawBody(ctx);
    this.drawVeil(ctx);
    if (this.flourInsert !== null && this.bakerHands.complete && this.bakerHands.naturalWidth) {
      const t = this.flourInsert;
      const pose = HANDS_AT.filter(at => t >= at).length - 1;
      const sw = this.bakerHands.naturalWidth / 2, sh = this.bakerHands.naturalHeight / 2;
      const push = still ? 1 : 1 + .045 * smooth(t / FLOUR_INSERT);
      const dw = STAGE_W * push, dh = dw * sh / sw;
      ctx.save();
      const shown = still ? 1 : Math.min(smooth(t / .14), smooth((FLOUR_INSERT - t) / .18));
      const hands = (index: number, alpha: number) => {
        ctx.globalAlpha = alpha;
        ctx.drawImage(this.bakerHands, (index % 2) * sw, Math.floor(index / 2) * sh, sw, sh,
          (STAGE_W - dw) / 2, CY - dh * .54, dw, dh);
      };
      // One gesture, not four pictures: each comes over the one before, which stays whole under it.
      const turned = still || pose === 0 ? 1 : smooth((t - HANDS_AT[pose]!) / HANDS_TURN);
      if (turned < 1) hands(pose - 1, shown);
      hands(pose, shown * turned);
      ctx.restore();
    }

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, STAGE_W, BAR);
    ctx.fillRect(0, STAGE_H - BAR, STAGE_W, BAR);
  }
}
