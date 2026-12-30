// Directional character cels share a foot anchor across all four cameras. The combat simulation
// owns travel and action time, so a paused, obstructed or restrained character cannot tread air.

import { BOSS } from '../core/data/enemies';
import { DEVICES } from '../core/data/devices';
import { BLOW_RECOVERY_SECONDS, BOLT_STOP_SECONDS, HIT_REACTION_SECONDS, hoistAge, type Enemy, type LetterCarrier, type LogTarget } from '../core/night';
import type { EnemyTypeId, SectorId } from '../core/types';
import { sprite, type Sprite } from '../engine/assets';
import { BRACE_SECONDS, bossActAssetKey, hasBossAct, JAM_SECONDS, mailStep, OFFER_SECONDS, paintsBossAct, REV_SECONDS, SPEECH_SECONDS, type BossAct } from './boss-acts';
import { calmMotion, type ActorLight } from './lighting';
import { GRID_H, GRID_W } from '../core/map';
import {
  chiefPostureAssetKey, chiefPostureAt, chiefPostureCel, type ChiefPosture, CRAWL_COLUMNS, CRAWL_SLOTS, crawlAssetKey, crawlMoment, crawlMount,
  braceCel, FILE_ASSET, fileTurn, FLINCH_TYPES, flinchAssetKey, flinchCel, STRUGGLE_TYPES, struggleAssetKey, struggleCel, struggleOver, VAULT_ASSET, VAULT_FROM, VAULT_TO, vaultMoment,
} from './infected-moves';
import { mobCycle, mobGaitAssetKey, mobStrikeAssetKey } from './mob-cycles';
import { strideBeat, supportAt, waitingBeat } from './mob-stride';
import { infectedStride, infectedTrait as trait } from './infected-stride';
import type { MoonLot } from './moon-yard';
import { fallCel, groundContactAge, mobFallAssetKey, mobFallLayout, recoilFrame } from './mob-falls';
import { buckle, commonWalker, landingGrit, startle } from './infected-reaction';
import type { SweepPose } from './log-sweep';
import type { DefenseMotion } from './defenses';
import { bossRecoilFrame, mobRecoilAssetKey, mobRecoilCels, mobRecoilFrames } from './mob-recoils';
import mobGaits from './mob-gaits.json';
import { drawHoist, drawMobGesture, type MobGesture } from './mob-signatures';
import type { EntrancePerformance } from './neighbor-entrance';
import mowerGait from './mower-gait.json';
import { smoothstep } from './noise';
import { project, TH, TW, type View } from './projection';
import { registeredGrip, registeredLean, type LetterOrigin } from './registered-paper';
import { castSilhouette, contactShadow } from './shadows';
import { catchPose, drawCatchLine, drawCatchMark } from './hedge-catch';
import { watchPoint } from './watch';
import { netWrapAt } from './trap-fx';
import type { DeviceVisual } from './world';
import { HUD_FACE } from './hud-face';

export interface Fallen {
  readonly sweep?: SweepPose;
  readonly threshold?: SectorId;
  readonly id: number;
  readonly type: EnemyTypeId;
  readonly x: number;
  readonly y: number;
  readonly fx: number;
  readonly fy: number;
  readonly crawlDepth?: number;
  readonly nettedFor?: number;
  age: number;
}

export const FALL_SECONDS = 2.6;

// Centre of the resting silhouettes in the 224×144 front/rear death cels, by actor row.
// The standing boot anchor reaches the near edge of a prone body instead of its ground centre.
const RESTING_CENTRES = [
  [[112, 109], [110, 94]], [[107, 109], [112, 95]], [[110, 106], [109, 95]],
  [[109, 90], [112, 91]], [[105, 96], [111, 92]], [[110, 107], [110, 107]],
  [[113, 105], [115, 97]], [[105, 108], [118, 93]], [[112, 113], [113, 106]],
  [[116, 115], [116, 108]], [[120, 112], [117, 100]],
] as const;

interface CharacterArt {
  readonly key: string;
  readonly row: number;
  readonly height: number;
  /** Grid cells travelled in a complete two-step gait cycle. */
  readonly stride: number;
  readonly bounce: number;
  readonly animal?: boolean;
  readonly wheels?: boolean;
  readonly heavy?: boolean;
  /** The original front paintings for this character face screen right. */
  readonly reverseFrontPaint?: boolean;
}

const ART: Readonly<Record<EnemyTypeId, CharacterArt>> = {
  shambler: { key: 'en_shambler', row: 0, height: 64, stride: 0.85, bounce: 0.026 },
  runner: { key: 'en_runner', row: 1, height: 64, stride: 1.19, bounce: 0.045 },
  brute: { key: 'en_brute', row: 2, height: 84, stride: 0.76, bounce: 0.024, heavy: true },
  dog: { key: 'en_dog', row: 3, height: 40, stride: 1.18, bounce: 0.066, animal: true },
  boar: { key: 'en_boar', row: 4, height: 54, stride: 1.08, bounce: 0.052, animal: true, heavy: true },
  deer: { key: 'en_deer', row: 5, height: 74, stride: 1.52, bounce: 0.058, animal: true, reverseFrontPaint: true },
  mower: { key: 'boss_mower', row: 6, height: mowerGait.renderHeight, stride: 1.35, bounce: 0.009, wheels: true },
  mechanic: { key: 'boss_mechanic', row: 7, height: 92, stride: 0.92, bounce: 0.009, wheels: true, heavy: true, reverseFrontPaint: true },
  mail: { key: 'boss_mail', row: 8, height: 76, stride: 1.37, bounce: 0.046 },
  chief: { key: 'boss_chief', row: 9, height: 86, stride: 0.88, bounce: 0.021, heavy: true },
  mayor: { key: 'boss_mayor', row: 10, height: 96, stride: 2.0, bounce: 0.006, wheels: true, heavy: true },
};

/** How tall a figure of this kind stands at zoom 1, for whatever has to find it on screen. */
export const figureHeight = (type: EnemyTypeId): number => ART[type].height;

const CLIPS = ['walk', 'run', 'grip', 'hit', 'fall', 'dead'] as const;
const CRAWL_CLIPS = ['kneel', 'crawlLeft', 'crawlGather', 'crawlRight'] as const;
const CRAWL_CYCLE = ['crawlLeft', 'crawlGather', 'crawlRight', 'crawlGather'] as const;
// Top of the ink and midpoint of the supporting limbs in each 216×148 crawl painting.
// The lowest toe changes across strokes and is on the near side in both camera views.
const CRAWL_CONTACTS = [
  [[41, 106, 139], [72, 107, 132], [89, 105, 141], [84, 103, 134]],
  [[32, 106, 131], [47, 97, 124], [62, 95, 130], [54, 83, 129]],
  [[12, 108, 128], [50, 112, 129], [70, 129, 130], [59, 119, 124]],
  [[4, 102, 126], [28, 102, 116], [59, 104, 130], [46, 106, 123]],
] as const;
type Clip = (typeof CLIPS)[number];
type CrawlClip = (typeof CRAWL_CLIPS)[number];
type Pose = Clip | CrawlClip | 'a' | 'p' | 'b' | 'x' | 'watch' | 'exposed';
interface Figure {
  readonly source: Sprite;
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
  /** Dimensions in multiples of the standing character height. */
  readonly width: number;
  readonly height: number;
  readonly reverse: boolean;
  /** Transparent space below the gait's authored ground line, in standing heights. */
  readonly groundPadding?: number;
  /** Travel from the lower centre of a crawl crop to its ground mount, in standing heights. */
  readonly crawlMount?: readonly [number, number];
}

const figures = new Map<string, Figure>();
const reverseFront = (art: CharacterArt): boolean =>
  art.reverseFrontPaint === true || (art.key === 'boss_chief' && mobCycle('chief')?.mirrorFront === true);

function figureFor(art: CharacterArt, front: boolean, pose: Pose): Figure | null {
  const base = art.key + (front ? '_front' : '_back');
  const key = pose === 'exposed' || pose === 'watch' ? 'chief_' + pose + '_pose_' + (front ? 'front' : 'back') : base + '_' + pose;
  const known = figures.get(key);
  if (known) return known;
  let figure: Figure;
  const clip = CLIPS.indexOf(pose as Clip);
  const crawl = CRAWL_CLIPS.indexOf(pose as CrawlClip);
  const atlas = clip >= 0 ? sprite('defense_mob_poses') : undefined;
  if (crawl >= 0) {
    const sheet = sprite('defense_crawl');
    if (!sheet) return figureFor(art, front, 'fall');
    const cw = sheet.w / CRAWL_CLIPS.length;
    const ch = sheet.h / 4;
    const row = (art.key === 'en_dog' ? 2 : 0) + (front ? 0 : 1);
    const [top, x, y] = CRAWL_CONTACTS[row]![crawl]!;
    figure = { source: sheet, sx: crawl * cw, sy: row * ch + top, sw: cw, sh: 146 - top,
      width: cw / 128, height: 1, reverse: false, crawlMount: [(cw / 2 - x) / 128, (146 - y) / (146 - top)] };
  } else if (atlas) {
    const cw = atlas.w / (CLIPS.length * 2);
    const ch = atlas.h / 11;
    figure = { source: atlas, sx: (clip * 2 + (front ? 0 : 1)) * cw, sy: art.row * ch, sw: cw, sh: ch, width: 2, height: 2 * ch / cw, reverse: false };
  } else {
    const reference = sprite(base + '_a') ?? sprite(base);
    const source = sprite(key) ?? (pose === 'grip' ? sprite(base + '_x') : undefined) ?? reference;
    if (!source || !reference) return null;
    const reversingAction = pose === 'x' && (art.key === 'boss_mechanic' && mobCycle('mechanic') ||
      art.key === 'en_deer' && mobCycle('deer') || art.key === 'boss_chief' && mobCycle('chief'));
    const reverse = front && reverseFront(art) && (pose === 'a' || pose === 'p' || pose === 'b' || pose === 'watch' || pose === 'exposed' || !!reversingAction);
    figure = { source, sx: 0, sy: 0, sw: source.w, sh: source.h, width: source.w / reference.h, height: source.h / reference.h, reverse };
  }
  figures.set(key, figure);
  return figure;
}

const mowerCels: Figure[] = [];
const gaitCels = new Map<string, Figure>();

function gaitFigure(type: EnemyTypeId, art: CharacterArt, front: boolean, phase: number, blow = false): Figure | undefined {
  const { frames, columns, cellHeight: sh, inkHeight, groundInset } = mobGaits;
  // A blow is painted in wider cels than a gait, around the same ground point.
  const sw = blow ? mobGaits.strikeCellWidth : mobGaits.cellWidth;
  const index = (front ? 0 : frames) + Math.min(frames - 1, Math.floor(phase * frames));
  const key = `${type}:${blow ? 'blow' : 'gait'}:${index}`;
  const cached = gaitCels.get(key);
  if (cached) return cached;
  const atlas = sprite(blow ? mobStrikeAssetKey(type) : mobGaitAssetKey(type));
  const rows = Math.ceil(2 * frames / columns);
  if (!atlas || atlas.img.width !== sw * columns || atlas.img.height !== sh * rows) return;
  const figure = {
    source: atlas, sx: index % columns * sw, sy: Math.floor(index / columns) * sh,
    sw, sh, width: sw / inkHeight, height: sh / inkHeight, groundPadding: groundInset / inkHeight,
    reverse: front && reverseFront(art),
  };
  gaitCels.set(key, figure);
  return figure;
}

/** A cel of a painted move laid out like a gait atlas (tools/infected-moves.py): the Chief's walk in a floodlight. */
function movedGaitFigure(assetKey: string, art: CharacterArt, front: boolean, phase: number): Figure | undefined {
  const { frames, columns, cellWidth: sw, cellHeight: sh, inkHeight, groundInset } = mobGaits;
  const index = (front ? 0 : frames) + Math.min(frames - 1, Math.floor(phase * frames));
  const key = `${assetKey}:${index}`;
  const atlas = sprite(assetKey);
  const cached = gaitCels.get(key);
  if (cached?.source === atlas) return cached;
  if (!atlas || atlas.img.width !== sw * columns || atlas.img.height !== sh * Math.ceil(2 * frames / columns)) return;
  const figure = {
    source: atlas, sx: index % columns * sw, sy: Math.floor(index / columns) * sh,
    sw, sh, width: sw / inkHeight, height: sh / inkHeight, groundPadding: groundInset / inkHeight,
    reverse: front && reverseFront(art),
  };
  gaitCels.set(key, figure);
  return figure;
}
const chiefPostureFigure = (posture: ChiefPosture, front: boolean, phase: number) =>
  movedGaitFigure(chiefPostureAssetKey(posture), ART.chief, front, phase);

/** A cel of a crawler's painted crawl, in cels as wide as a blow's around the gait's ground point. */
function crawlFigure(type: EnemyTypeId, front: boolean, cel: number): Figure | undefined {
  const { strikeCellWidth: sw, cellHeight: sh, inkHeight, groundInset } = mobGaits;
  const assetKey = crawlAssetKey(type);
  const index = (front ? 0 : CRAWL_SLOTS) + cel;
  const key = `${assetKey}:${index}`;
  const atlas = sprite(assetKey);
  const cached = gaitCels.get(key);
  if (cached?.source === atlas) return cached;
  if (!atlas || atlas.img.width !== sw * CRAWL_COLUMNS || atlas.img.height !== sh * 2 * CRAWL_SLOTS / CRAWL_COLUMNS) return;
  // Its supporting limbs, not its lowest ink, stand on the ground point once it is down, as the older crawl's did.
  const mount = crawlMount(type, front);
  const figure: Figure = {
    source: atlas, sx: index % CRAWL_COLUMNS * sw, sy: Math.floor(index / CRAWL_COLUMNS) * sh,
    sw, sh, width: sw / inkHeight, height: sh / inkHeight, groundPadding: groundInset / inkHeight, reverse: false,
    ...(mount && { crawlMount: mount }),
  };
  gaitCels.set(key, figure);
  return figure;
}

/** A cel of a boss's painted act, laid out like his blow (tools/boss-acts.py), or undefined where none is painted. */
function actFigure(type: EnemyTypeId, art: CharacterArt, front: boolean, act: BossAct): Figure | undefined {
  if (!hasBossAct(act.name, type, front)) return;
  const { frames, columns, cellHeight: sh, inkHeight, groundInset, strikeCellWidth: sw } = mobGaits;
  const index = (front ? 0 : frames) + Math.max(0, Math.min(frames - 1, Math.floor(act.phase * frames)));
  const key = `${type}:${act.name}:${index}`;
  const cached = gaitCels.get(key);
  if (cached) return cached;
  const atlas = sprite(bossActAssetKey(act.name, type));
  if (!atlas || atlas.img.width !== sw * columns || atlas.img.height !== sh * Math.ceil(2 * frames / columns)) return;
  const figure = {
    source: atlas, sx: index % columns * sw, sy: Math.floor(index / columns) * sh,
    sw, sh, width: sw / inkHeight, height: sh / inkHeight, groundPadding: groundInset / inkHeight,
    reverse: front && reverseFront(art),
  };
  gaitCels.set(key, figure);
  return figure;
}

/**
 * The round of a painted loop a boss holds for `duration` seconds from `start`, fitted to a whole number of rounds of
 * about `period` so that it starts and ends on the picture the loop is painted from.
 */
function heldLoop(name: BossAct['name'], seconds: number, start: number, duration: number, period: number): BossAct {
  const rounds = Math.max(1, Math.round(duration / period));
  const t = Math.max(0, Math.min(1, (seconds - start) / duration));
  return { name, phase: (t * rounds) % 1 };
}

function mowerFigure(e: Enemy, front: boolean, reduced: boolean): Figure | undefined {
  if ((e.action !== 'walk' && e.action !== 'charge') || e.hitFlash > 0 || e.nettedFor > 0 ||
    e.stunnedFor > 0 || e.crawlDepth > 0 || e.blowRecovery > 0) return;
  const atlas = sprite('boss_mower_gait');
  if (!atlas) return;

  const { columns, cycleFrames, cellWidth, cellHeight, atlasScale, standingHeight, chargeStride, walkStride } = mowerGait;
  const view = front ? 0 : 1;
  const charging = e.action === 'charge';
  const cycles = e.travel / (charging ? chargeStride : walkStride);
  const frame = Math.floor((cycles % 1) * cycleFrames);
  // With motion reduced he holds the walk's first painted key, both boots down, as the other infected hold theirs.
  const index = reduced ? view * cycleFrames : ((charging ? 2 : 0) + view) * cycleFrames + frame;
  const sw = cellWidth * atlasScale;
  const sh = cellHeight * atlasScale;
  const rows = Math.ceil(4 * cycleFrames / columns);
  if (atlas.img.width !== sw * columns || atlas.img.height !== sh * rows) return;

  return mowerCels[index] ??= {
    source: atlas,
    sx: index % columns * sw,
    sy: Math.floor(index / columns) * sh,
    sw,
    sh,
    width: cellWidth / standingHeight,
    height: cellHeight / standingHeight,
    groundPadding: mowerGait.groundPadding / standingHeight,
    reverse: false,
  };
}

const TAU = Math.PI * 2;
const NIGHT_LIFT = 0.32;
const stature = (art: CharacterArt, id: number): number => art.row >= 6 ? 1 : 0.965 + 0.07 * trait(id);
/** The painted blow of whoever has one: the gait profiles' (src/render/mob-cycles), and the Mower's, who has none. */
const paintedStrike = (type: EnemyTypeId) => mobCycle(type)?.strike ?? (type === 'mower' ? mowerGait.strike : undefined);
/** Seconds before a wind-up's blow lands in which the painted blow sets off from the picture the wind-up holds. */
const STRIKE_LEAD = 0.2;
export const handsOnBoard = (e: Enemy) => e.gripTarget != null && commonWalker(e.type);

/** One clock for the shoulder or jaw and the timber it holds. Positive load pulls
 * toward the attacker; a ram first drives the board into its fixings. */
export function attackBeat(e: Enemy) {
  const palms = handsOnBoard(e);
  if (e.blowRecovery > 0) {
    const recovery = 1 - e.blowRecovery / BLOW_RECOVERY_SECONDS;
    const impact = 1 - smoothstep(0.06, 0.75, recovery);
    const rebound = Math.sin(Math.PI * smoothstep(0.45, 1, recovery)) * 0.21;
    const press = palms ? smoothstep(0, .27, recovery) * (1 - smoothstep(.38, .85, recovery)) : 0;
    return { phase: 0.3 + recovery * 0.68, reach: palms ? 1 - smoothstep(.52, .91, recovery) : impact, load: rebound - impact, press };
  }
  const cycle = ART[e.type].animal ? 0.71 : 0.92;
  const phase = (e.actionSeconds / (cycle * (0.94 + 0.12 * trait(e.id)))) % 1;
  if (palms) {
    const reach = smoothstep(.09, .28, phase) * (1 - smoothstep(.70, .94, phase));
    const press = smoothstep(.28, .48, phase) * (1 - smoothstep(.58, .77, phase));
    const spring = .16 * Math.sin(Math.PI * smoothstep(.72, .95, phase));
    // On the gate the hands catch and pull a plank. A freestanding obstacle takes a push.
    const load = typeof e.gripTarget === 'number' ? spring - press : press - spring;
    return { phase, reach, load, press };
  }
  const reach = smoothstep(0.08, 0.29, phase) * (1 - smoothstep(0.72, 0.96, phase));
  const tug = smoothstep(0.29, 0.57, phase) * (1 - smoothstep(0.66, 0.81, phase));
  const spring = Math.sin(Math.PI * smoothstep(0.78, 0.97, phase)) * 0.14;
  return { phase, reach: reach - 0.72 * tug, load: tug - spring, press: 0 };
}

function facing(view: View, fx: number, fy: number) {
  const sign = view.rot === 0 ? 1 : -1;
  const dx = (fx - fy) * sign;
  const dy = (fx + fy) * sign;
  const front = Math.abs(dy) < 0.08 ? view.rot === 0 : dy > 0;
  const dir = Math.abs(dx) < 0.04 ? (front ? -1 : 1) : Math.sign(dx);
  // The mirror chooses between two paintings. Lunges, recoil and debris follow
  // the continuous grid heading, including straight toward or across the camera.
  const length = Math.hypot(fx, fy) || 1;
  return { front, flip: front ? dir > 0 : dir < 0, forwardX: dx / length, forwardY: dy / length * TH / TW };
}

/** Match the registered-letter hand before the carrier leaves her waiting pose. */
export function letterOrigin(view: View, carrier: LetterCarrier): LetterOrigin {
  const art = ART.mail;
  const { front, flip, forwardX } = facing(view, carrier.fx, carrier.fy);
  const point = project(view, carrier.x, carrier.y);
  const figure = figureFor(art, front, 'grip');
  const height = art.height * view.zoom * stature(art, carrier.id);
  const hand = registeredGrip(front, carrier.offer);
  const side = flip !== (figure?.reverse ?? false) ? -1 : 1;
  const lean = forwardX * registeredLean(carrier.offer);
  const x = side * hand.x * height, y = hand.y * height;
  const padding = figure?.groundPadding === undefined ? 3 * view.zoom : figure.groundPadding * height;
  return {
    x: point.x + x * Math.cos(lean) - y * Math.sin(lean),
    y: point.y + padding + x * Math.sin(lean) + y * Math.cos(lean),
    angle: lean + side * hand.angle,
    w: height * .13,
    h: height * .078,
    mirrored: (side < 0) !== !front,
  };
}

// The rear painting includes the distance from the near boot to the far shoulder.
// Follow one continuous height envelope through kneel, alternate reaches and rise.
function crawlHeight(art: CharacterArt, front: boolean, depth: number): number {
  const standing = art.animal ? 1 : 0.92;
  const prone = art.animal ? (front ? 0.57 : 0.68) : (front ? 0.42 : 0.50);
  return standing + (prone - standing) * smoothstep(0, 1, depth);
}

interface Movement {
  pose: Pose;
  /** Displacement and squash use standing height as unit; forward is movement towards the target. */
  forward: number;
  up: number;
  lean: number;
  squash: number;
  flash: number;
  step: number;
  gait?: number;
  stride?: ReturnType<typeof infectedStride>;
  resting?: boolean;
  /** Phase of the painted blow against a board, for those who have one: it stands in for the pose. */
  blow?: number;
  palmPress?: number;
  /** Cel of the painted fall a struck figure reels through (src/render/mob-falls.ts): it stands in for the `hit` pose. */
  recoil?: number;
  /** Moving portion of a signature gesture, independent of camera angle. */
  signature?: MobGesture;
  /** Cel of the deer's painted leap over a fence (src/render/infected-moves.ts): it stands in for the pose. */
  vaultCel?: number;
  /** Cel of a crawler's painted crawl under a log, going down and getting up (src/render/infected-moves.ts). */
  crawlCel?: number;
  /** Cel of a common infected's painted flinch from a floodlight (src/render/infected-moves.ts). */
  flinchCel?: number;
  /** Cel of a common infected's painted struggle under a net (src/render/infected-moves.ts). */
  struggleCel?: number;
  /** Cel of a shamblers' painted brace or turn in the Chief's file (src/render/infected-moves.ts). */
  fileCel?: number;
  /** A boss's painted act (src/render/boss-acts.ts): it stands in for the pose where it is painted. */
  act?: BossAct;
}

/** Ground projection and shoulder height of the actor held in the release frame. */
export function shoulderAt(view: View, target: LogTarget) {
  const art = ART[target.type];
  const h = art.height * view.zoom * stature(art, target.id);
  const { forwardX, forwardY, front } = facing(view, target.fx, target.fy);
  const low = smoothstep(0, 1, target.crawlDepth);
  const p = project(view, target.x, target.y);
  const upright = art.animal ? 0.25 : 0.08;
  const forward = upright + (0.28 - upright) * low;
  const shoulder = art.animal ? 0.57 : 0.73;
  const lift = h * (shoulder + (crawlHeight(art, front, 1) * 0.67 - shoulder) * low);
  return { x: p.x + h * forwardX * forward, y: p.y + h * forwardY * forward, lift };
}

const grounded: Movement = { pose: 'p', forward: 0, up: 0, lean: 0, squash: 1, flash: 0, step: 1 };

const gaitPhase = (e: Pick<Enemy, 'id' | 'travel'>, stride: number) => (e.travel / stride + trait(e.id)) % 1;

/** A wrap marks an audible plant of the same boot or paw that touches the picture. */
export function infectedStep(e: Pick<Enemy, 'id' | 'travel' | 'type'>) {
  const profile = mobCycle(e.type);
  return profile && strideBeat(e.type, gaitPhase(e, profile.stride))?.step;
}

// Length and onset of each footfall come from the painted gait. The hind legs
// of a galloping animal carry one full phase, unlike two alternating boots.
function locomotion(e: Enemy, art: CharacterArt, m: Movement, reduced: boolean, leader?: Enemy): void {
  const profile = mobCycle(e.type);
  const stride = !leader && !reduced && commonWalker(e.type)
    ? infectedStride(e) : undefined;
  const phase = leader ? gaitPhase(leader, mobCycle('chief')?.stride ?? ART.chief.stride)
    : stride?.phase ?? gaitPhase(e, profile?.stride ?? art.stride);
  const segment = Math.floor(phase * 4);
  const run = e.action === 'charge' || e.moveSpeed >= 1.45 || e.hasteFor > 0;
  m.pose = segment === 0 ? 'a' : segment === 1 ? (run ? 'run' : 'walk') : segment === 2 ? 'b' : 'p';
  if (!profile) {
    const step = art.animal && run ? phase : (phase * 2) % 1;
    const lift = Math.sin(Math.PI * step) ** 2;
    m.up = lift * art.bounce * (run ? 1.1 : 0.75);
    if (m.pose === 'run' && !art.wheels) m.up += 0.08;
    m.lean = (run && !art.wheels ? 0.065 : 0.014) + Math.sin(TAU * phase) * (art.wheels ? 0.008 : 0.022);
    m.squash = 1 - (1 - lift) * (run && !art.wheels ? 0.022 : 0.009);
    m.step = step;
    return;
  }
  m.gait = reduced ? 0 : phase;
  if (reduced) return;
  const beat = strideBeat(e.type, phase);
  if (beat) {
    Object.assign(m, beat);
    if (stride) {
      m.stride = stride;
      m.lean += stride.lean;
      m.squash -= stride.dip;
      m.forward += stride.drive;
    }
    if (leader && e.type === 'shambler') {
      m.lean = .077;
      m.squash = .93;
    }
    return;
  }
  const step = (phase * 2) % 1;
  const lift = Math.sin(Math.PI * step) ** 2;
  m.step = step;
  m.up = lift * art.bounce;
  m.lean = 0.012 + Math.sin(TAU * phase) * 0.023;
  m.squash = 1 - (1 - lift) * (art.heavy ? 0.046 : 0.023);
  switch (e.type) {
    case 'mail':
      m.up = Math.sin(Math.PI * smoothstep(0.14, 0.82, step)) * 0.083;
      m.lean += 0.054;
      break;
    case 'chief':
      m.up *= 0.52;
      m.squash -= 0.044 * (1 - smoothstep(0.03, 0.22, step));
      break;
    case 'mechanic':
    case 'mayor':
      m.up = 0;
      m.lean *= 0.27;
      m.squash = 1;
      break;
  }
  m.up *= profile.lift;
  m.lean *= profile.lean;
}

/**
 * A boss whose blow is painted from the picture his wind-up ends on (the Mechanic's load hauled up, la Maire's
 * megaphone raised) sets off on it a moment before the blow lands, so that the blow lands on its painted contact:
 * the transforms of the wind-up ease out as the painting takes over.
 */
function strikeLead(e: Enemy, m: Movement, reduced: boolean): void {
  const strike = reduced || e.action !== 'windup' || !e.def.boss ? undefined : paintedStrike(e.type);
  if (!strike || e.windup <= 0 || e.windup >= STRIKE_LEAD) return;
  const go = 1 - e.windup / STRIKE_LEAD;
  m.blow = strike.keys[strike.contact]! * go;
  m.forward *= 1 - go;
  m.lean *= 1 - go;
  m.squash = 1 + (m.squash - 1) * (1 - go);
  delete m.signature;
}

function windup(e: Enemy, m: Movement, enhanced: boolean, reduced: boolean): void {
  const age = hoistAge(e);
  if (age !== null) {
    const pull = Math.min(1, age / BOSS.mechanic.chainSeconds);
    // He gathers the loose chain standing close to the upright, then steps back into the pull.
    m.pose = pull < (reduced ? 1 : 0.44) ? 'p' : 'x';
    if (m.pose === 'x') {
      // The wheels stay on the dirt. Only the boot, chain and suspended engine take the load.
      m.signature = { kind: 'hoist', time: pull, force: smoothstep(0.44, 1, pull) };
    }
    // Painted, he takes the chain and hauls the load up on his own keys, to the picture the overlay gave at full pull.
    if (!reduced && paintsBossAct('haul', e.type)) {
      Object.assign(m, { pose: 'x', act: { name: 'haul', phase: pull } });
      delete m.signature;
    }
    strikeLead(e, m, reduced);
    return;
  }
  const t = Math.min(1, e.actionSeconds / e.def.windupSeconds);
  if (!enhanced) {
    m.pose = 'x';
    m.forward = -0.035 * t;
    m.lean = -0.07 * t;
    m.squash = 1 - 0.045 * t;
    return;
  }
  const load = smoothstep(0.07, 0.76, t);
  m.pose = t < 0.13 ? 'p' : 'x';
  m.forward = -0.042 * load;
  m.lean = -0.078 * load;
  m.squash = 1 - 0.038 * load;
  if (e.type === 'boar') {
    m.pose = t < 0.46 ? 'p' : 'x';
    m.squash = 1 - 0.17 * load;
    m.lean = 0.058 * load;
  } else if (e.action === 'rev') {
    m.lean -= 0.025 * Math.sin(e.actionSeconds * 36) * load;
    m.signature = { kind: 'rev', time: e.actionSeconds, force: load };
    // Painted, he revs from his stand and back to it, whole rounds through the wind-up, and charges from it.
    if (!reduced && paintsBossAct('rev', e.type)) {
      Object.assign(m, { pose: 'p', forward: 0, lean: 0, squash: 1, act: heldLoop('rev', e.actionSeconds, 0, e.def.windupSeconds, REV_SECONDS) });
    }
  } else if (e.action === 'speech') {
    const declaim = Math.sin(Math.PI * 3 * t) ** 2 * load;
    m.forward = 0.016 + 0.044 * declaim;
    m.lean = 0.072 * declaim;
    m.squash = 1 + 0.028 * declaim;
    m.signature = { kind: 'speech', time: t, force: load };
  }
  // La Maire, painted, rises to her megaphone raised from the stand she was in (front view only)...
  if (!reduced && e.type === 'mayor' && (e.action === 'speech' || e.action === 'windup') && m.pose === 'p' && paintsBossAct('rise', e.type)) {
    Object.assign(m, { forward: 0, lean: 0, squash: 1, act: { name: 'rise', phase: e.actionSeconds / (0.13 * e.def.windupSeconds) } });
  }
  // ...then harangues from it and back to it, in whole rounds; before a blow the last round ends as the blow sets off
  // from that same picture.
  if (!reduced && e.type === 'mayor' && (e.action === 'speech' || e.action === 'windup') && m.pose === 'x' && paintsBossAct('speech', e.type)) {
    const start = 0.13 * e.def.windupSeconds;
    const end = e.def.windupSeconds - (e.action === 'windup' ? STRIKE_LEAD : 0);
    Object.assign(m, { forward: 0, lean: 0, squash: 1, act: heldLoop('speech', e.actionSeconds, start, end - start, SPEECH_SECONDS) });
  }
  strikeLead(e, m, reduced);
}

/** How far over a fence an enemy is, or undefined with both feet on the ground. */
function vaultProgress(e: Enemy): number | undefined {
  if (!e.vault) return undefined;
  const progress = (e.travel - e.vault.start) / e.vault.length;
  return progress >= 0 && progress < 1 ? progress : undefined;
}

/**
 * The deer's painted leap: it gallops on into the cel its leap leaves the ground from, goes through the painted keys
 * on the arc the old poses were carried on, and lands on a cel of its gallop, from which it gallops on to where its
 * stride has got to when the vault ends; so it neither leaves nor rejoins the gallop with a jump.
 */
function paintedVault(e: Enemy, art: CharacterArt, m: Movement, progress: number, vault: { readonly start: number; readonly length: number }): void {
  const stride = mobCycle(e.type)?.stride ?? art.stride;
  const phaseAt = (travel: number) => (travel / stride + trait(e.id)) % 1;
  // The gallop's own transforms at a phase, as locomotion gives them.
  const galloping = (phase: number) => {
    const g = { ...grounded };
    locomotion({ ...e, travel: (phase - trait(e.id) + 1) * stride }, art, g, false);
    return g;
  };
  const at = vaultMoment(progress, phaseAt(vault.start), phaseAt(vault.start + vault.length));
  if (at.toward === undefined) {
    Object.assign(m, galloping(at.gait));
    return;
  }
  const leave = galloping(VAULT_FROM), land = galloping(VAULT_TO);
  m.pose = 'a';
  m.vaultCel = at.cel;
  m.up = 0.5 * at.air + leave.up + (land.up - leave.up) * at.toward;
  m.lean = leave.lean + (land.lean - leave.lean) * at.toward;
  m.squash = 1;
  m.step = 1;
}

/**
 * A crawler under a log on its painted cels (src/render/infected-moves.ts): its run carries it into going down and
 * out of getting up, so it neither leaves nor rejoins its stride with a jump. `held` keeps the cel it is on while
 * something holds it, and keeps the transforms the caller set for that. False without the atlas.
 */
function paintedCrawl(e: Enemy, art: CharacterArt, m: Movement, depth: number, held: boolean): boolean {
  if (!sprite(crawlAssetKey(e.type))) return false;
  const stride = mobCycle(e.type)?.stride ?? art.stride;
  const run = ((e.travel / stride + trait(e.id)) % 1 + 1) % 1;
  const at = crawlMoment(e.id, e.type, depth, e.action === 'crawl', held, e.travel, run);
  if (at.cel === undefined) {
    locomotion({ ...e, travel: (at.gait - trait(e.id) + 1) * stride }, art, m, false);
    return true;
  }
  m.pose = 'p';
  m.crawlCel = at.cel;
  delete m.gait;
  if (held) return true;
  m.up = 0;
  m.lean = 0;
  m.squash = 1;
  m.forward = 0;
  m.step = 1;
  return true;
}

function motion(e: Enemy, art: CharacterArt, reduced: boolean, leader?: Enemy, horn?: DeviceVisual): Movement {
  const m = { ...grounded };
  // Their passing pose gathers every boot or paw in the air. A stopped actor
  // settles on the planted walk contact while the simulation holds it still.
  const planted = art.animal || e.type === 'runner' || e.type === 'mail' ? 'walk' : 'p';
  const enhanced = e.type === 'mower' || !!mobCycle(e.type);
  if (e.hitFlash > 0) {
    const t = 1 - e.hitFlash / HIT_REACTION_SECONDS;
    const recoil = (1 - smoothstep(0.24, 1, t)) * (0.65 + 0.35 * smoothstep(0, 0.15, t));
    m.pose = 'hit';
    m.forward = -(enhanced ? art.wheels ? 0.039 : art.heavy ? 0.049 : 0.085 : 0.065) * recoil;
    m.lean = -(enhanced ? art.wheels ? 0.031 : art.animal ? 0.15 : 0.10 : 0.09) * recoil;
    m.squash = 1 - (enhanced ? art.animal ? 0.093 : 0.049 : 0.045) * recoil;
    m.flash = 0.4 * (1 - smoothstep(0, 0.3, t));
    const low = e.hitCrawlDepth ?? e.crawlDepth;
    if (low > 0) {
      // The forearm folds under the runner. The hound pulls its forepaws under its
      // muzzle before stretching back out. Both keep the shoulder below the rig.
      m.pose = low < 0.6 ? 'kneel' : art.animal && t > 0.64 ? 'crawlRight' : 'crawlGather';
      m.forward = -(art.animal ? 0.07 : 0.035) * recoil;
      m.lean = (art.animal ? -0.025 : 0.10) * recoil;
      m.squash = 1 - (art.animal ? 0.20 : 0.24) * recoil;
      // A painted crawler takes the blow on the cel it was crawling on.
      if (!reduced) paintedCrawl(e, art, m, low, true);
    } else if (!reduced && !e.def.boss) {
      // A boss's fall sets his machine or his parcel going from its first keys: a blow he stands up from plays his
      // own painted recoil instead (struckBoss), or, where that cannot start from his stride, the older one.
      const cel = recoilFrame(e.type, t);
      if (cel !== undefined) m.recoil = cel;
      if (commonWalker(e.type) && !e.nettedFor && !e.stunnedFor) {
        const weight = buckle(e.type, t);
        m.lean += weight.lean;
        m.squash -= weight.compression;
      }
    }
  } else if (e.nettedFor > 0 || e.stunnedFor > 0 || (e.action === 'idle' && e.crawlDepth > 0)) {
    const low = Math.max(e.crawlDepth, e.hitCrawlDepth ?? 0);
    m.pose = low >= 0.6 ? 'crawlGather' : low > 0 ? 'kneel' : planted;
    if (e.type === 'chief' && (e.nettedFor > 0 || e.lit)) m.pose = 'exposed';
    const pull = enhanced && e.nettedFor > 0 ? Math.sin(e.nettedFor * 21) * smoothstep(0, 0.4, e.nettedFor) : 0;
    m.squash = enhanced ? 0.93 + 0.021 * pull : 0.96;
    m.lean = 0.044 * pull;
    // Held down while crawling, a painted crawler stays on the cel it was crawling on.
    if (low > 0 && !reduced) paintedCrawl(e, art, m, low, true);
    // Under a net, a common infected stops short and struggles on its painted cels; the Chief stands in his
    // dazzled posture, painted on his own walk (drawEnemy picks it).
    else if (e.nettedFor > 0 && !reduced && STRUGGLE_TYPES.includes(e.type) && sprite(struggleAssetKey(e.type))) {
      m.struggleCel = struggleCel(e.id, e.nettedFor);
      m.squash = 1;
      m.lean = 0;
    } else if (e.nettedFor > 0 && e.type === 'chief' && sprite(chiefPostureAssetKey('exposed'))) {
      m.gait = reduced ? 0 : mobCycle('chief')?.keys?.[2] ?? 0.25;
    }
    if (e.nettedFor <= 0) struggleOver(e.id);
  } else if (e.crawlDepth > 0 && !reduced && paintedCrawl(e, art, m, e.crawlDepth, false)) {
    // Going down, crawling and getting up on painted cels: m is set.
  } else if (e.crawlDepth > 0) {
    const phase = (e.travel / (art.animal ? 0.83 : 0.68) + trait(e.id)) % 1;
    m.pose = e.crawlDepth < 0.6 ? 'kneel' : CRAWL_CYCLE[Math.floor(phase * 4)]!;
    m.squash = 1 - 0.025 * Math.sin(TAU * phase) * e.crawlDepth;
    m.forward = 0.023 * Math.sin(TAU * phase);
    m.lean = 0.022 * Math.cos(TAU * phase);
  } else if (e.type === 'mail' && e.boss?.phase === 'signature' && e.blowRecovery <= 0) {
    const progress = 1 - e.boss.timer / BOSS.mail.signatureSeconds;
    m.pose = 'grip';
    m.lean = registeredLean(progress);
    m.signature = { kind: 'registered', time: reduced ? 0 : progress, force: 1 };
    // Painted, she first holds her hand out on her own keys, from her last knock's picture; the letter is in it after.
    const offer = (progress * BOSS.mail.signatureSeconds - BLOW_RECOVERY_SECONDS) / OFFER_SECONDS;
    if (!reduced && offer < 1 && paintsBossAct('offer', e.type)) {
      Object.assign(m, { lean: 0, act: { name: 'offer', phase: Math.max(0, offer) } });
      delete m.signature;
    }
  } else if (e.type === 'chief' && e.lit && sprite(chiefPostureAssetKey('exposed'))) {
    // Dazzled, he walks on his own strides shading his eyes, the painted posture drawEnemy picks for his cel;
    // standing, he holds the passing key of that walk.
    if (e.action === 'walk') locomotion(e, art, m, reduced);
    else m.gait = reduced ? 0 : mobCycle('chief')?.keys?.[2] ?? 0.25;
  } else if (e.type === 'chief' && e.lit) {
    m.pose = 'exposed';
    const step = e.travel / art.stride;
    m.up = .014 * Math.sin(TAU * step) ** 2;
    m.lean = -.024 + .014 * Math.sin(TAU * step);
  } else if (e.type === 'chief' && e.boss && e.boss.ability <= BOSS.chief.watchLead) {
    m.pose = 'watch';
    m.lean = .025;
  } else if (enhanced && e.type === 'chief' && e.boss && e.boss.ability > BOSS.chief.whistleEvery - 0.7) {
    const t = (BOSS.chief.whistleEvery - e.boss.ability) / 0.7;
    m.pose = 'x';
    m.lean = -0.04 * (1 - smoothstep(0.45, 1, t));
    m.signature = { kind: 'whistle', time: t, force: 1 };
    // Painted, he puts his watch away, blows and settles behind his shield on his own keys.
    if (!reduced && paintsBossAct('whistle', e.type)) Object.assign(m, { lean: 0, act: { name: 'whistle', phase: t } });
  } else if (e.blowRecovery > 0 || (e.action === 'attack' && (e.type !== 'mail' || e.cooldown <= 0))) {
    // A discrete blow starts at contact. Continuous attackers reach, keep their grip, tug and release.
    const { phase: t, reach, press } = attackBeat(e);
    const armed = e.type === 'shambler' || e.type === 'brute' || (enhanced && (e.def.flanks || e.type === 'deer'));
    m.pose = t < 0.1 || t > 0.94 ? 'p' : t < 0.23 && armed ? 'x' : 'grip';
    m.forward = (enhanced && art.animal ? 0.125 : 0.095) * reach;
    m.lean = reach * (enhanced ? e.type === 'brute' ? 0.15 : 0.084 : 0.07);
    m.squash = 1 - (enhanced ? 0.058 : 0.038) * reach;
    if (handsOnBoard(e)) {
      m.pose = t < .09 || t > .94 ? planted : t < .19 ? 'x' : 'grip';
      m.forward = .11 * reach;
      m.lean = 0;
      m.squash = 1;
      if (!reduced && m.pose === 'grip') m.palmPress = press;
    }
    if (!reduced && paintedStrike(e.type)) {
      // The wind-up, the slam, the weight leaned in and the hands coming off are painted, on planted feet, as is
      // the lunge of an animal on its hind legs: the body is only carried to the board, as the gripping pose was.
      // A boss's blow is painted reaching the door from where he stands, his machine or cart planted: nothing carries him.
      m.blow = t;
      // The soles are already registered to the palms at a doorway.
      if (e.def.boss || (commonWalker(e.type) && typeof e.gripTarget === 'string')) m.forward = 0;
      else if (!art.animal) m.forward = .11 * reach;
      m.lean = 0;
      m.squash = 1;
    }
    if (enhanced && e.type === 'mail' && t < 0.78) {
      const secondKnock = e.boss?.knocks === 0;
      m.pose = 'x';
      m.forward *= secondKnock ? 1.2 : 0.78;
      m.lean *= secondKnock ? 1.1 : 0.82;
      m.signature = { kind: 'delivery', time: (t - 0.3) / 0.68, force: secondKnock ? 1 : 0.62 };
    } else if (enhanced && e.type === 'mechanic' && e.blowRecovery > 0 && t < 0.88 && m.blow === undefined) {
      m.pose = 'x';
      m.signature = { kind: 'hoist', time: t, force: -2.5 * reach };
    }
  } else if (e.type === 'mail' && e.action === 'attack' && !reduced && paintedStrike('mail')) {
    // Between two knocks she draws the parcel back for the next one: the painted knock up to its contact, on the
    // knock's own clock, so that the next lands on it. Waiting longer, she holds the ready stance it starts from.
    const strike = paintedStrike('mail')!;
    const gap = BOSS.mail.knockInterval - BLOW_RECOVERY_SECONDS;
    m.blow = strike.keys[strike.contact]! * Math.max(0, Math.min(1, 1 - e.cooldown / gap));
  } else if (e.action === 'windup' || e.action === 'rev' || e.action === 'speech') {
    windup(e, m, enhanced, reduced);
  } else if (e.type === 'chief' && e.boss && e.boss.ability > BOSS.chief.whistleEvery - 0.42) {
    m.pose = 'x';
  } else if (e.action === 'jam') {
    const recoil = Math.sin(e.actionSeconds * 24) * (1 - smoothstep(0, 0.46, e.actionSeconds));
    m.pose = e.actionSeconds < 0.22 ? 'hit' : 'p';
    m.lean = -0.106 * recoil;
    m.squash = 1 - 0.056 * Math.abs(recoil);
    m.signature = { kind: 'jam', time: e.actionSeconds, force: 1 - smoothstep(1, 2.5, e.actionSeconds) };
    // Thrown off his jammed mower (not after a blow, which ends on his stand), he recovers on painted keys.
    if (!reduced && e.actionSeconds < JAM_SECONDS && paintsBossAct('jam', e.type)) {
      Object.assign(m, { lean: 0, squash: 1, act: { name: 'jam', phase: e.actionSeconds / JAM_SECONDS } });
    }
  } else if (leader && (e.action === 'walk' || e.action === 'idle') &&
    (horn || (leader.boss && leader.boss.ability <= BOSS.chief.watchLead))) {
    // The rear rank takes the same low, forward brace a fraction after the front.
    const age = horn?.activeAge ?? (BOSS.chief.watchLead - leader.boss!.ability);
    const press = smoothstep(0, 0.17, age - ((e.fileRank ?? 1) - 1) * 0.065);
    // A shambler of the file braces on its painted cels, lowering into the press.
    const brace = !reduced && e.type === 'shambler' && sprite(FILE_ASSET) ? braceCel(press, age) : undefined;
    if (!reduced && e.type === 'shambler' && sprite(FILE_ASSET)) {
      if (brace !== undefined) m.fileCel = brace;
      else if (e.action === 'walk') locomotion(e, art, m, reduced, leader);
      else m.pose = planted;
      m.lean = 0.03 * press;
      m.forward = 0.045 * press;
    } else {
      m.pose = press > 0.35 ? 'grip' : 'p';
      m.squash = 1 - 0.16 * press;
      m.lean = 0.12 * press;
      m.forward = 0.045 * press;
    }
  } else if (horn && e.lureDevice === horn.id && (e.action === 'walk' || e.action === 'idle')
    // One caught by the horn halfway over a fence finishes the jump first: it is not walking through the posts.
    && !(enhanced && e.action === 'walk' && vaultProgress(e) !== undefined)) {
    // Turn toward the sound, shoulders following the head before the new stride takes over.
    const recoil = Math.sin(Math.PI * smoothstep(.08, .54, horn.activeAge ?? 0));
    if (e.action === 'walk') locomotion(e, art, m, reduced);
    else m.pose = planted;
    if (e.action === 'idle' && (e.type === 'shambler' || e.type === 'brute')) m.gait = 0;
    m.lean += .087 * recoil;
    m.squash *= 1 - .042 * recoil;
  } else if (e.action === 'walk' || e.action === 'charge') {
    const vault = enhanced ? vaultProgress(e) : undefined;
    if (vault !== undefined && !reduced && e.vault && sprite(VAULT_ASSET)) paintedVault(e, art, m, vault, e.vault);
    else if (vault !== undefined) {
      m.pose = vault < 0.15 ? 'x' : vault < 0.74 ? 'a' : 'b';
      const takeoff = smoothstep(0.05, 0.58, vault);
      const landing = smoothstep(0.58, 0.99, vault);
      m.up = 0.58 * Math.sin(Math.PI / 2 * (takeoff + landing));
      m.lean = 0.17 * Math.sin(TAU * vault);
      m.squash = 1 - 0.15 * smoothstep(0.76, 0.91, vault) * (1 - smoothstep(0.92, 1, vault));
    } else locomotion(e, art, m, reduced, leader);
  } else if (e.action === 'idle') {
    m.pose = planted;
    if (!reduced && !leader && !e.def.boss) {
      m.resting = true;
      Object.assign(m, waitingBeat(e.type, e.actionSeconds, trait(e.id)));
    }
  }
  // The Factrice's painted steps into her first knock and out of her last, over her run.
  const step = reduced ? undefined : mailStep(e, e.action === 'walk' && m.gait !== undefined);
  if (step) {
    Object.assign(m, { act: step, lean: 0, up: 0, forward: 0, squash: 1, step: 1 });
    delete m.gait;
  }
  if (reduced) {
    m.lean = 0;
    m.up = 0;
    if (enhanced) m.squash = 1;
    m.forward *= 0.35;
    m.flash = 0;
    if (m.signature?.kind !== 'registered' && !(m.signature?.kind === 'hoist' && e.windup > 0)) delete m.signature;
  }
  return m;
}

function paintCel(ctx: CanvasRenderingContext2D, f: Figure, x: number, y: number, w: number, h: number): void {
  ctx.drawImage(f.source.img, f.sx, f.sy, f.sw, f.sh, x, y, w, h);
}

/**
 * A painted stop, from the walk cel the approach ends on to the picture he then holds, as the older arrival held it:
 * the Mower behind his mower revving it, the Mechanic hauling on his hoist, the Factrice holding out her registered
 * letter, la Maire with her megaphone raised and her speech.
 */
function paintedArrival(enemy: Enemy, arrival: EntrancePerformance): Movement {
  const m = { ...grounded };
  if (arrival.age < BRACE_SECONDS) {
    m.act = { name: 'brace', phase: arrival.age / BRACE_SECONDS };
    return m;
  }
  if (arrival.gesture) m.signature = arrival.gesture;
  const held = arrival.age - BRACE_SECONDS;
  switch (enemy.type) {
    case 'mower':
      if (paintsBossAct('rev', enemy.type)) m.act = { name: 'rev', phase: (held / REV_SECONDS) % 1 };
      break;
    case 'mechanic':
      m.pose = 'x';
      break;
    case 'mail':
      // Her parcel thrust out, as she knocks with it, upright: the lean of the older arrival is painted into the stop.
      m.pose = 'x';
      break;
    case 'mayor':
      m.pose = 'x';
      if (paintsBossAct('speech', enemy.type)) m.act = { name: 'speech', phase: (held / SPEECH_SECONDS) % 1 };
      break;
  }
  return m;
}

/** Props and feet use the same poses as the live neighbor, paced for the close-up. */
function arrivalMotion(enemy: Enemy, art: CharacterArt, reduced: boolean, arrival: EntrancePerformance, front: boolean): Movement {
  const m = { ...grounded };
  if (arrival.walking) {
    locomotion(enemy, art, m, reduced);
    return m;
  }
  if (!reduced && hasBossAct('brace', enemy.type, front)) return paintedArrival(enemy, arrival);
  const brace = arrival.bracing;
  m.pose = brace < .48 ? 'p' : enemy.type === 'mail' ? 'grip' : 'x';
  if (brace < .48) return m;
  if (arrival.gesture) m.signature = arrival.gesture;
  if (reduced) return m;
  switch (enemy.type) {
    case 'mower': {
      const rev = arrival.gesture;
      m.lean = -.035 * brace - (rev ? Math.sin(rev.time * 29) * .026 * rev.force : 0);
      break;
    }
    case 'mechanic':
      m.forward = -.017 * brace;
      break;
    case 'mail':
      m.forward = .023 * brace;
      m.lean = .057 * brace;
      break;
    case 'mayor':
      m.lean = .039 * brace;
      break;
  }
  return m;
}

/** Rope lies on the cutout under the head. Pre-mask it per cel so a crowd never becomes a stack of cages. */
const netOverlays = new WeakMap<Figure, HTMLCanvasElement>();
function netOverlay(f: Figure): HTMLCanvasElement {
  const known = netOverlays.get(f);
  if (known) return known;
  const base = 110;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(base * f.width);
  canvas.height = Math.ceil(base * f.height);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bottom = canvas.height - base * 0.12;
    const top = Math.max(0, canvas.height - base * 0.72);
    ctx.beginPath();
    ctx.rect(0, top, canvas.width, bottom - top);
    ctx.clip();
    ctx.beginPath();
    for (let x = -base; x < canvas.width + base; x += base * 0.23) {
      for (const side of [-1, 1]) {
        ctx.moveTo(x, top);
        ctx.quadraticCurveTo(x + side * base * 0.13, top + base * 0.32, x + side * base * 0.46, bottom);
      }
    }
    ctx.strokeStyle = '#3e301b';
    ctx.lineWidth = 3.3;
    ctx.stroke();
    ctx.strokeStyle = '#c6ab72';
    ctx.lineWidth = 1.55;
    ctx.stroke();
    ctx.globalCompositeOperation = 'destination-in';
    paintCel(ctx, f, 0, 0, canvas.width, canvas.height);
  }
  netOverlays.set(f, canvas);
  return canvas;
}

// The infrared exposure is fixed for a live or fallen character. Bake the small source
// rectangle once, so each camera can blit the figure with one ordinary source-over draw.
type Exposure = 'live' | 'door' | 'fallen';
const cameraCels = new WeakMap<Figure, Partial<Record<Exposure, HTMLCanvasElement>>>();
function cameraCel(f: Figure, exposure: Exposure): HTMLCanvasElement | undefined {
  let cels = cameraCels.get(f);
  if (!cels) {
    cels = {};
    cameraCels.set(f, cels);
  }
  if (cels[exposure]) return cels[exposure];
  const canvas = document.createElement('canvas');
  canvas.width = f.sw;
  canvas.height = f.sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const lift = exposure === 'fallen' ? NIGHT_LIFT * 0.55 : exposure === 'door' ? 0.09 : NIGHT_LIFT;
  if (typeof ctx.filter === 'string') {
    ctx.filter = `brightness(${1 + lift})`;
    paintCel(ctx, f, 0, 0, canvas.width, canvas.height);
    ctx.filter = 'none';
  } else {
    paintCel(ctx, f, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = lift;
    paintCel(ctx, f, 0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  if (exposure === 'door') {
    // The lamp and the villager's coat share the wood's ochre. Keep the wrist
    // and shoulder legible against the grain with a narrow warm ink contour.
    const ink = document.createElement('canvas');
    ink.width = canvas.width;
    ink.height = canvas.height;
    const outline = ink.getContext('2d');
    if (outline) {
      outline.drawImage(canvas, 0, 0);
      outline.globalCompositeOperation = 'source-in';
      outline.fillStyle = '#33271f';
      outline.fillRect(0, 0, ink.width, ink.height);
      ctx.globalCompositeOperation = 'destination-over';
      const radius = f.sw / (64 * f.width) * 1.45;
      for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) ctx.drawImage(ink, x * radius, y * radius);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  cels[exposure] = canvas;
  return canvas;
}

// Split the grip painting along the line from the wrists to the trailing heel.
// Both pieces meet on that fixed line as the elbows fold and the shoulder drops.
function pressIntoBoard(ctx: CanvasRenderingContext2D, front: boolean, press: number, width: number, height: number, paint: () => void): void {
  const sign = front ? 1 : -1;
  const wristX = (front ? -.075 : .17) * width, wristY = (front ? -.49 : -.59) * height;
  const heelX = sign * .23 * width;
  const slope = (heelX - wristX) / -wristY;
  const topX = heelX - height * slope;
  for (const torso of [false, true]) {
    ctx.save();
    const edge = (torso ? sign : -sign) * width;
    ctx.beginPath();
    ctx.moveTo(heelX, 0); ctx.lineTo(topX, -height);
    ctx.lineTo(edge, -height); ctx.lineTo(edge, 0);
    ctx.closePath(); ctx.clip();
    if (torso) {
      const bend = -.24 * press, drop = sign * .12 * press;
      ctx.transform(1 + bend, drop, -bend * slope, 1 - drop * slope, -bend * heelX, -drop * heelX);
    }
    paint();
    ctx.restore();
  }
}

/** Measured neck height per painted walking cel (front row, back row).
 * Two continuous hinges on the ink, at the belt and neck, keep both boots
 * on their original gait while the head leads a turn and the shoulders catch up. */
const neck = {
  shambler: [61,67,68,60,59,60,62,63,60,64,68,66,62,58,60,62, 58,60,62,59,59,59,58,57,55,56,61,61,58,58,57,57],
  brute: [55,57,57,55,54,55,58,54,54,56,57,55,54,55,56,57, 52,59,59,55,52,50,49,52,56,61,61,58,53,51,51,51],
  runner: [69,59,61,65,75,73,61,62,69,59,61,65,75,73,61,62, 51,45,50,50,56,56,51,51,51,45,50,50,56,70,51,51],
};

const gaitIndex = (f: Figure) => f.sy / f.sh * mobGaits.columns + f.sx / f.sw;

function gaitAccent(type: EnemyTypeId, figure: Figure, front: boolean, phase: number, e?: Enemy, glareAge = 0,
  hornAge?: number, stride?: Movement['stride']) {
  if ((type !== 'shambler' && type !== 'brute' && type !== 'runner') || figure.source !== sprite(mobGaitAssetKey(type))) return;
  const heavy = type === 'brute';
  const cycle = stride?.phase ?? (e ? e.travel / (mobCycle(type)?.stride ?? ART[type].stride) + trait(e.id) : phase);
  const seed = e ? trait(e.id) : 0;
  const reach = front ? -1 : 1;
  const sway = Math.sin(TAU * cycle + seed * .8);
  const look = hornAge === undefined ? 0 : smoothstep(0, .09, hornAge) * (1 - smoothstep(.16, .45, hornAge));
  const blink = e?.lit ? smoothstep(.34, .48, glareAge) * (1 - smoothstep(.5, .82, glareAge)) : 0;
  const collar = neck[type][gaitIndex(figure)]! / mobGaits.cellHeight;
  const catchStep = stride?.stumble ?? 0;
  const lag = stride?.twist ?? 0;
  if (type === 'runner') {
    // The pulling shoulder leads the arm swing. The head counters it and
    // settles a beat after the boot lands, while the pack trails the back.
    const landing = Math.cos(2 * TAU * cycle);
    return { neck: collar, shoulder: .12 * sway + reach * (.07 * landing - .15 * blink + .23 * catchStep),
      dip: .038 * landing + .14 * catchStep, head: -.14 * sway + reach * (.25 * look - .21 * blink + lag) };
  }
  const transfer = heavy ? .15 : .075 + .03 * seed;
  return {
    neck: collar,
    shoulder: sway * transfer + reach * (.32 * catchStep - .17 * blink),
    dip: .17 * catchStep + (heavy ? .09 * Math.cos(2 * TAU * cycle) : 0),
    head: reach * (.37 * look - .29 * blink + lag) - sway * .085,
  };
}

type Accent = NonNullable<ReturnType<typeof gaitAccent>>;
/** `pad` is the room left around the cel in its own pixels, for a light that spills over its edges. */
function articulatedWalk(ctx: CanvasRenderingContext2D, f: Figure, baked: HTMLCanvasElement | undefined, w: number, h: number, pose: Accent, pad = 0) {
  const ink = baked ?? f.source.img;
  const sx = baked ? pad : f.sx, sy = baked ? pad : f.sy;
  const belt = .61 * h;
  const collar = pose.neck * h;
  const seam = .5;
  const across = pad * w / f.sw, along = pad * h / f.sh;
  function band(y: number, bottom: number) {
    ctx.drawImage(ink, sx - pad, sy + y * f.sh / h, f.sw + 2 * pad, (bottom - y) * f.sh / h, -w / 2 - across, y, w + 2 * across, bottom - y);
  }
  ctx.save();
  ctx.translate(0, -h);
  band(belt, h + along);
  ctx.transform(1, 0, -pose.shoulder, 1 - pose.dip, belt * pose.shoulder, belt * pose.dip);
  band(collar, belt + seam);
  ctx.transform(1, 0, -pose.head, 1, collar * pose.head, 0);
  band(-along, collar + seam);
  ctx.restore();
}

// The moon behind whoever comes out of the hedge. A canvas shadow costs a layer on the graphics card for each piece
// of each walker on each camera, over a hundred a frame on a crowded night: its blurred light is baked once per cel.
const RIM_COLOR = 'rgb(152,206,255)';
interface Rim { readonly canvas: HTMLCanvasElement; readonly pad: number }
const rims = new WeakMap<Figure, Map<number, Rim>>();
/** `blur` is the deviation of the light's blur, in pixels of the cel. */
function rimCel(f: Figure, blur: number): Rim | undefined {
  let sizes = rims.get(f);
  if (!sizes) rims.set(f, sizes = new Map());
  const known = sizes.get(blur);
  if (known) return known;
  const pad = Math.ceil(3 * blur);
  const canvas = document.createElement('canvas');
  canvas.width = f.sw + 2 * pad;
  canvas.height = f.sh + 2 * pad;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  // The cel stays outside the canvas: only its shadow falls on it.
  ctx.shadowColor = RIM_COLOR;
  ctx.shadowBlur = 2 * blur;
  ctx.shadowOffsetX = canvas.width;
  paintCel(ctx, f, pad - canvas.width, pad, f.sw, f.sh);
  const rim = { canvas, pad };
  sizes.set(blur, rim);
  return rim;
}

/**
 * Drawn under the figure and registered on it. `scale` is the pixels of the screen in a unit of the stage: the light
 * keeps its width in screen pixels, whichever monitor it is seen on.
 */
function drawRim(ctx: CanvasRenderingContext2D, f: Figure, height: number, zoom: number, scale: number, crawlDepth: number, accent?: Accent): void {
  const w = f.width * height;
  const h = f.height * height;
  const blur = Math.max(.5, Math.round(2 * zoom * f.sh / (scale * h)) / 2);
  const rim = rimCel(f, blur);
  if (!rim) return;
  if (f.crawlMount) ctx.translate(f.crawlMount[0] * height * crawlDepth, f.crawlMount[1] * height * crawlDepth);
  if (f.reverse) ctx.scale(-1, 1);
  if (accent) return articulatedWalk(ctx, f, rim.canvas, w, h, accent, rim.pad);
  const across = rim.pad * w / f.sw, along = rim.pad * h / f.sh;
  ctx.drawImage(rim.canvas, -w / 2 - across, -h - along, w + 2 * across, h + 2 * along);
}

function drawFigure(
  ctx: CanvasRenderingContext2D, f: Figure, height: number, exposure: Exposure, night: boolean,
  flash = 0, front = false, signature?: MobGesture, crawlDepth = 0, palmPress = 0, netWrap = 0, accent?: Accent,
): void {
  const w = f.width * height;
  const h = f.height * height;
  ctx.save();
  if (f.crawlMount) ctx.translate(f.crawlMount[0] * height * crawlDepth, f.crawlMount[1] * height * crawlDepth);
  if (f.reverse) ctx.scale(-1, 1);
  const baked = night ? cameraCel(f, exposure) : undefined;
  if (accent) {
    articulatedWalk(ctx, f, baked, w, h, accent);
  } else if (signature?.kind === 'hoist' && f.sw === (front ? 331 : 302) && f.sh === (front ? 269 : 268)) {
    drawHoist(ctx, front, w, h, signature, () => {
      if (baked) ctx.drawImage(baked, -w / 2, -h, w, h);
      else paintCel(ctx, f, -w / 2, -h, w, h);
    });
  } else if (palmPress > 0 && f.source === sprite('defense_mob_poses')) {
    pressIntoBoard(ctx, front, palmPress, w, h, () => {
      if (baked) ctx.drawImage(baked, -w / 2, -h, w, h);
      else paintCel(ctx, f, -w / 2, -h, w, h);
    });
  } else if (baked) ctx.drawImage(baked, -w / 2, -h, w, h);
  else paintCel(ctx, f, -w / 2, -h, w, h);
  if (netWrap > 0) {
    ctx.save();
    ctx.globalAlpha *= netWrap;
    ctx.drawImage(netOverlay(f), -w / 2, -h, w, h);
    ctx.restore();
  }
  if (signature) drawMobGesture(ctx, front, height, signature);
  if (flash > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= flash;
    paintCel(ctx, f, -w / 2, -h, w, h);
  }
  ctx.restore();
}

/** Keep the lowest paw or boot on the ground through pitch and compression.
 * In flight, let the body turn about its centre as the legs change places. */
function strideBase(foot: number, padding: number, lean: number, squash: number, up: number) {
  const plant = 1 - smoothstep(0, .04, up);
  return padding * squash * Math.cos(lean) - foot * plant * Math.sin(lean) - up;
}

/** The finale, VHS targets and route replays share the yard's stride. */
export function drawMobStride(ctx: CanvasRenderingContext2D, type: EnemyTypeId, phase: number, height: number): boolean {
  const reduced = calmMotion();
  const cycle = reduced ? 0 : phase - Math.floor(phase);
  const f = gaitFigure(type, ART[type], true, cycle);
  if (!f) return false;
  ctx.save();
  const beat = reduced ? undefined : strideBeat(type, cycle);
  if (beat) {
    const foot = supportAt(type, gaitIndex(f), f.reverse)!;
    ctx.translate(0, height * strideBase(foot, f.groundPadding!, -beat.lean, beat.squash, beat.up));
    ctx.rotate(-beat.lean);
    ctx.scale(1, beat.squash);
  } else ctx.translate(0, height * (f.groundPadding ?? 0));
  const accent = reduced ? undefined : gaitAccent(type, f, true, cycle);
  drawFigure(ctx, f, height, 'live', false, 0, true, undefined, 0, 0, 0, accent);
  ctx.restore();
  return true;
}

interface Moment { readonly time: number; readonly night: boolean }

/** Count down from the same clock that releases the attack, including a held mower rev. */
function attackWarning(ctx: CanvasRenderingContext2D, enemy: Enemy, x: number, top: number, zoom: number): void {
  const boss = enemy.boss;
  const remaining = boss?.phase === 'rev' || boss?.phase === 'speech' ? boss.timer : enemy.windup;
  // Whoever is on his way back is only lowering his arms.
  if (remaining <= 0 || enemy.def.windupSeconds <= 0 || enemy.ebb) return;
  const fraction = Math.min(1, remaining / enemy.def.windupSeconds);
  const ink = '#171a19';
  const amber = fraction <= .3 ? '#ffae64' : '#ffe08a';
  const radius = 10 * zoom;
  const size = 10 * zoom;
  ctx.save();
  ctx.translate(x, top - 22 * zoom);

  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(2, 3 * zoom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius, -Math.PI / 2, -Math.PI / 2 + fraction * TAU);
  ctx.strokeStyle = amber;
  ctx.lineWidth = Math.max(1.25, 1.5 * zoom);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = amber;
  ctx.fillRect(-size / 2, -size / 2, size, size);
  ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = ink;
  ctx.font = `700 ${12 * zoom}px ${HUD_FACE}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 0, .6 * zoom);
  ctx.restore();
}

type EnemyFrame = Moment & {
  devices: readonly DeviceVisual[];
  entrance?: EntrancePerformance;
  fallen?: readonly Fallen[];
  defenseMotion?: DefenseMotion;
  /** Set in the yard of the full-moon story: a picture, with no countdown and no life bar over anybody. */
  moonLot?: MoonLot;
};
type Actor = Enemy & { threshold?: SectorId; sweep?: SweepPose };

const nightShapes = new WeakMap<Figure, HTMLCanvasElement>();
function nightShape(f: Figure) {
  const cached = nightShapes.get(f);
  if (cached) return cached;
  const shape = document.createElement('canvas');
  shape.height = 48;
  shape.width = Math.max(1, Math.round(48 * f.width / f.height));
  const c = shape.getContext('2d')!;
  paintCel(c, f, 0, 0, shape.width, shape.height);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = '#09091a';
  c.fillRect(0, 0, shape.width, shape.height);
  nightShapes.set(f, shape);
  return shape;
}

export function drawEnemy(ctx: CanvasRenderingContext2D, view: View, frame: EnemyFrame, enemy: Actor, chief?: Enemy): void {
  prepareEnemy(ctx, view, frame, enemy, chief)?.draw();
}

/** Resolve one pose for both passes so a turn, recoil or lifted leg has the
 * same registration on the ground and in the depth-sorted scene. */
export function prepareEnemy(ctx: CanvasRenderingContext2D, view: View, frame: EnemyFrame, enemy: Actor, chief?: Enemy, light?: ActorLight) {
  const z = view.zoom;
  const art = ART[enemy.type];
  const p = project(view, enemy.x, enemy.y);
  if (p.x < view.x - 110 * z || p.x > view.x + view.w + 110 * z || p.y < view.y - 25 * z || p.y > view.y + view.h + 125 * z) return;
  const leader = enemy.fileRank && enemy.shielded && chief?.action === 'walk' && (enemy.action === 'walk' || enemy.action === 'idle') &&
    enemy.nettedFor <= 0 && enemy.stunnedFor <= 0 && enemy.hitFlash <= 0 ? chief : undefined;
  const horn = leader || enemy.lureDevice !== null ? frame.devices.find(d => d.type === 'horn' && d.state === 'active' &&
    (d.activeAge ?? Infinity) < 0.8 && (enemy.lureDevice === d.id || (leader &&
      Math.hypot(enemy.x - d.x - 0.5, enemy.y - d.y - 0.5) <= DEVICES.horn.radius))) : undefined;
  const facingTarget = horn && enemy.lureDevice === horn.id ? horn : undefined;
  const dx = facingTarget ? facingTarget.x + 0.5 - enemy.x : 0;
  const dy = facingTarget ? facingTarget.y + 0.5 - enemy.y : 0;
  const reach = Math.hypot(dx, dy);
  // The rig can catch an arrival before the simulation has given it a heading.
  const caught = enemy.stunnedFor > 0 && enemy.nettedFor <= 0 && enemy.hitFlash <= 0 ? enemy.hedgeCatch : undefined;
  const inward = caught && watchPoint(caught.sector).inward;
  const { front, flip, forwardX, forwardY } = inward ? facing(view, inward.x, inward.y)
    : reach > 0.001 ? facing(view, dx / reach, dy / reach)
    : facing(view, leader?.fx ?? enemy.fx, leader?.fy ?? enemy.fy);
  const h = art.height * z * stature(art, enemy.id);
  const reduced = calmMotion();
  const arrival = frame.entrance?.id === enemy.id ? frame.entrance : undefined;
  const struck = arrival ? undefined : struckBoss(enemy, art, front, reduced, leader, horn);
  const gait = struck?.figure ?? (enemy.type === 'mower' && (!arrival || arrival.walking) ? mowerFigure(enemy, front, reduced) : undefined);
  const movement = struck?.movement ?? (gait ? grounded : arrival ? arrivalMotion(enemy, art, reduced, arrival, front) : motion(enemy, art, reduced, leader, horn));
  if (caught && sprite(struggleAssetKey(enemy.type))) {
    const pose = catchPose(caught.kind,frame.time - caught.at,reduced);
    movement.struggleCel = pose.cel;
    movement.forward = pose.forward;
    movement.lean = pose.lean;
    movement.squash = 1;
  }
  const glareAge = frame.time - (enemy.glareAt ?? -Infinity);
  if (!gait && !arrival && enemy.type !== 'chief' && enemy.lit && glareAge < .40 && enemy.hitFlash <= 0 && enemy.nettedFor <= 0 &&
    enemy.stunnedFor <= 0 && enemy.crawlDepth <= 0 && (enemy.action === 'walk' || enemy.action === 'idle')) {
    const recoil = smoothstep(0, .08, glareAge) * (1 - smoothstep(.16, .40, glareAge));
    // A common infected with a painted flinch shields its eyes on its own cels, its feet where its stride had them.
    const flinch = !reduced && FLINCH_TYPES.includes(enemy.type) && sprite(flinchAssetKey(enemy.type))
      ? flinchCel(enemy.id, enemy.glareAt ?? 0, glareAge, movement.gait ?? 0) : undefined;
    if (flinch !== undefined) {
      movement.flinchCel = flinch;
      delete movement.gait;
      movement.lean = -recoil * .04;
      movement.forward = -recoil * .03;
      movement.up = 0;
      movement.squash = 1;
      movement.step = 1;
    } else if (!reduced) {
      movement.lean -= recoil * (art.animal ? .11 : .15);
      movement.forward -= recoil * .047;
      movement.up *= 1 - recoil;
      movement.squash *= 1 - recoil * .09;
    }
    if (flinch === undefined && recoil > .52 && !art.animal) {
      movement.pose = 'x';
      delete movement.gait;
    }
  }
  // The Chief in a floodlight walks shading his eyes, and passes through a painted halfway posture when the light
  // catches him or lets him go: the same strides in all three, so his legs go on as they were.
  const dazzle = enemy.type === 'chief' && !arrival
    ? chiefPostureCel(chiefPostureAt(enemy.id, enemy.lit || enemy.nettedFor > 0, frame.time, reduced)) : undefined;
  // A follower of the Chief's file turns round on two painted cels when he changes heading, in the view it turns from.
  const turn = leader && enemy.type === 'shambler' && !reduced && sprite(FILE_ASSET) ? fileTurn(enemy.id, front, flip, frame.time) : undefined;
  if (turn) movement.fileCel = turn.cel;
  const moveCel = movement.fileCel !== undefined ? movedGaitFigure(FILE_ASSET, art, turn?.front ?? front, (movement.fileCel + .5) / mobGaits.frames)
    : movement.crawlCel !== undefined ? crawlFigure(enemy.type, front, movement.crawlCel)
    : movement.flinchCel !== undefined ? movedGaitFigure(flinchAssetKey(enemy.type), art, front, (movement.flinchCel + .5) / mobGaits.frames)
    : movement.struggleCel !== undefined ? movedGaitFigure(struggleAssetKey(enemy.type), art, front, (movement.struggleCel + .5) / mobGaits.frames)
    : movement.vaultCel !== undefined ? movedGaitFigure(VAULT_ASSET, art, front, (movement.vaultCel + .5) / mobGaits.frames)
    : movement.gait === undefined ? undefined
    : (dazzle && chiefPostureFigure(dazzle, front, movement.gait)) || gaitFigure(enemy.type, art, front, movement.gait);
  const blowCel = movement.blow === undefined ? undefined : gaitFigure(enemy.type, art, front, movement.blow, true);
  const actCel = movement.act === undefined ? undefined : actFigure(enemy.type, art, front, movement.act);
  const hitCel = movement.recoil === undefined ? undefined : fallFigure(enemy.type, front, movement.recoil);
  const f = gait ?? moveCel ?? blowCel ?? actCel ?? hitCel ?? figureFor(art, front, movement.pose);
  const crouching = CRAWL_CLIPS.includes(movement.pose as CrawlClip);
  const low = enemy.hitFlash > 0 || enemy.nettedFor > 0 || enemy.stunnedFor > 0
    ? Math.max(enemy.crawlDepth, enemy.hitCrawlDepth ?? 0) : enemy.crawlDepth;
  const posture = crouching ? crawlHeight(art, front, low) : 1;
  if (f && !moveCel && !blowCel && !actCel && !reduced && movement.step < 1 && movement.pose === 'p' && !art.wheels) {
    // With legs tucked, the bottom of the cel is the lifted foot. Keep the chest
    // near the stride's shoulder line while a grounded walker retains a little dip.
    const flight = art.animal || enemy.type === 'runner' || enemy.type === 'mail';
    movement.up += Math.max(0, 1 - f.height) * (flight ? 0.8 : 0.45);
  }

  const sweep = reduced ? undefined : enemy.sweep;
  if (sweep) {
    movement.up += sweep.lift;
    movement.squash -= sweep.compression;
  }
  const groundX = p.x + forwardX * movement.forward * h, groundY = p.y + forwardY * movement.forward * h;
  const support = f?.crawlMount ? smoothstep(0, 1, low) : 0;
  const mirrored = turn?.flip ?? flip;
  const lean = forwardX * movement.lean + (view.rot ? -1 : 1) * (sweep?.roll ?? 0);
  const foot = f && !reduced && movement.gait !== undefined && f === moveCel && movement.fileCel === undefined
    ? supportAt(enemy.type, gaitIndex(f), mirrored !== f.reverse) : undefined;
  const accent = frame.night && f && !reduced && !leader && !arrival && (enemy.action === 'walk' || (enemy.action === 'idle' && facingTarget)) && !enemy.threshold
    && enemy.nettedFor <= 0 && enemy.stunnedFor <= 0 && enemy.hitFlash <= 0 && enemy.crawlDepth <= 0
    ? gaitAccent(enemy.type, f, front, movement.gait ?? 0, enemy, glareAge, facingTarget?.activeAge, movement.stride) : undefined;
  const brush = accent && frame.defenseMotion?.shoulder(enemy.id);
  if (brush && accent && f) {
    const side = Boolean(view.rot) === (mirrored !== f.reverse) ? 1 : -1;
    const deflect = (brush.x - brush.y) * side * brush.force;
    accent.shoulder -= .19 * deflect;
    accent.head += .14 * deflect;
    accent.dip += .105 * brush.force;
  }
  if (accent && frame.fallen?.length && f) {
    const flinch = startle(enemy, frame.fallen, view.rot, mirrored !== f.reverse);
    if (flinch) {
      accent.head += flinch.head;
      accent.shoulder += flinch.shoulder;
      accent.dip += flinch.dip;
    }
  }
  const edge = Math.min(enemy.x, enemy.y, GRID_W - enemy.x, GRID_H - enemy.y);
  const rim = (light?.rim ?? 0) * (1 - smoothstep(.5, 4, edge));
  const cast = f && light && !enemy.threshold ? () => {
    const height = f.height * h * posture * movement.squash;
    const shape = nightShape(f);
    for (const ray of light.casts) {
      const facingLeft = mirrored !== f.reverse;
      const skew = lean + (accent ? (facingLeft ? -1 : 1) * (accent.shoulder * .36 + accent.head * .15) : 0);
      const reach = { x: ray.reach.x + skew, y: ray.reach.y };
      castSilhouette(ctx, shape, groundX + reach.x * h * (sweep?.lift ?? 0), groundY + reach.y * h * (sweep?.lift ?? 0),
        height * (1 - .32 * (accent?.dip ?? 0)), facingLeft,
        ray.alpha, reach, [.5, 1 - (f.groundPadding ?? 0) / f.height]);
    }
  } : undefined;
  const draw = () => {
    const air = foot === undefined ? 0 : smoothstep(0, .038, movement.up);
    contactShadow(ctx, groundX, groundY + z, 18 * enemy.def.size * z, 7 * enemy.def.size * z,
      foot === undefined ? .58 - movement.up : .47 - .21 * air);
    if (foot !== undefined && air < 1) {
      contactShadow(ctx, groundX + foot * h, groundY, h * (art.animal ? .165 : .11), h * .039, .58 * (1 - air));
    }
    if (sweep?.landed) landingGrit(ctx, enemy.id, groundX, groundY, h, sweep.landed * .30);
    if (caught) drawCatchLine(ctx,view,caught,frame.time-caught.at,groundX,groundY,reduced);
    const burst = enemy.burst;
    if (burst && burst.stage !== 'ready' && !enemy.threshold) {
      ctx.save();
      ctx.translate(groundX, groundY - h * .53);
      ctx.strokeStyle = burst.stage === 'signal' ? '#ffd283' : '#f1d091ab';
      ctx.lineWidth = 2 * z;
      ctx.beginPath();
      if (burst.stage === 'signal') {
        const radius = (reduced ? 17 : 22 - burst.left * 10) * z;
        for (const sign of [-1,1]) {
          ctx.moveTo(sign * radius, -h * .38);
          ctx.lineTo(sign * (radius + 7*z), -h * .38 - 9*z);
        }
      } else {
        for (const y of [0,7*z]) {
          ctx.moveTo(0, y);
          ctx.lineTo(-forwardX * h * .8, y - forwardY * h * .8);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
    if (art.heavy && movement.step < 0.24 && !reduced) {
      const t = movement.step / 0.24;
      ctx.fillStyle = 'rgba(172,154,121,' + (0.19 * (1 - t)) + ')';
      ctx.beginPath();
      ctx.ellipse(groundX + (foot ?? 0) * h - forwardX * h * t * .1, groundY + z - forwardY * h * t * .1,
        h * (0.08 + t * 0.12), h * (0.025 + t * 0.032), 0, 0, TAU);
      ctx.fill();
    }
    // A painted blow stands where the pose it replaces stood, so that its hands meet the same board.
    const padding = f?.groundPadding === undefined ? 3 * z : f.groundPadding * h + (f === blowCel || f === actCel ? 3 * z : 0);
    const base = foot === undefined ? padding * (1 - support) - h * movement.up
      : h * strideBase(foot, padding / h, lean, movement.squash, movement.up);
    const stand = (dx: number, dy: number) => {
      ctx.translate(groundX + dx, groundY + base + dy);
      if (movement.resting && movement.flinchCel === undefined) {
        // Head and shoulders can search for the noise without rocking the planted paws.
        ctx.transform(1, 0, -lean, 1, 0, 0);
      } else ctx.rotate(lean);
      ctx.scale(mirrored ? -1 : 1, posture * movement.squash);
    };
    if (f && rim > .01) {
      const scale = ctx.getTransform().a || 1;
      ctx.save();
      stand((view.rot ? 1 : -1) * 1.4 * z / scale, -z / scale);
      ctx.globalAlpha *= rim;
      drawRim(ctx, f, h, z, scale, support, accent);
      ctx.restore();
    }
    ctx.save();
    stand(0, 0);
    if (f) drawFigure(ctx, f, h, enemy.threshold ? 'door' : 'live', frame.night, movement.flash, front, movement.signature, support, movement.palmPress, netWrapAt(enemy, frame.time, reduced), accent);
    else {
      ctx.fillStyle = enemy.def.boss ? '#a8433a' : '#7d9a58';
      ctx.beginPath();
      ctx.ellipse(0, -h / 2, h * 0.22, h / 2, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    if (arrival) return;

    const top = p.y - h * posture;
    // A neighbour held by his first bolt shows the bolt standing in him (drawn over the feed), not a log's stars.
    const boltHeld = enemy.boltStoppedAt !== undefined && frame.time - enemy.boltStoppedAt < BOLT_STOP_SECONDS;
    if (caught) {
      drawCatchMark(ctx,caught,frame.time-caught.at,p.x,top-5*z,z,reduced);
    } else if (enemy.stunnedFor > 0 && !boltHeld && !enemy.hedgeCatch) {
      for (let i = 0; i < 3; i++) {
        const a = (reduced ? 0 : frame.time * 6) + (i * Math.PI * 2) / 3;
        ctx.fillStyle = '#ffe58a';
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(a) * 11 * z, top - 4 * z + Math.sin(a) * 4 * z, 2.4 * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (!frame.moonLot) attackWarning(ctx, enemy, p.x, top, z);
    if (enemy.hasteFor > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.2 * z;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(p.x - forwardX * 14 * z, p.y - (10 + i * 12 + forwardY * 14) * z);
        ctx.lineTo(p.x - forwardX * 24 * z, p.y - (10 + i * 12 + forwardY * 24) * z);
        ctx.stroke();
      }
    }
    if (enemy.shielded) {
      ctx.strokeStyle = 'rgba(120,150,255,0.75)';
      ctx.lineWidth = 1.5 * z;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 13 * z, 6 * z, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Health: bosses always, others once hurt.
    const ratio = enemy.hp / enemy.def.hp;
    if (!frame.moonLot && (enemy.def.boss || ratio < 0.999)) {
      const barW = (enemy.def.boss ? 54 : 24) * z;
      const barH = (enemy.def.boss ? 5 : 3) * z;
      const by = top - (enemy.def.boss ? 8 : 5) * z;
      ctx.fillStyle = 'rgba(10,8,6,0.85)';
      ctx.fillRect(p.x - barW / 2 - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = enemy.def.boss ? '#d8483a' : '#c9d36a';
      ctx.fillRect(p.x - barW / 2, by, barW * Math.max(0, ratio), barH);
    }
  };
  return { cast, draw };
}

// A boss's painted recoil (src/render/mob-recoils.ts) is laid out like the cels of his walk, so it is drawn with
// their registration: his machine or cart stays where the walk cel has it, wheels on the ground.
const recoilCels = new Map<string, Figure>();
function recoilFigure(type: EnemyTypeId, art: CharacterArt, front: boolean, frame: number): Figure | undefined {
  const cels = mobRecoilCels(type);
  const atlas = sprite(mobRecoilAssetKey(type));
  if (!cels || !atlas) return;
  const key = `${type}:${front ? 'front' : 'back'}:${frame}`;
  const known = recoilCels.get(key);
  if (known?.source === atlas) return known;
  const { cellWidth: sw, cellHeight: sh } = cels;
  if (atlas.img.width !== mobRecoilFrames * sw || atlas.img.height !== 2 * sh) return;
  const mower = type === 'mower';
  const unit = mower ? mowerGait.standingHeight * mowerGait.atlasScale : mobGaits.inkHeight;
  const cel = {
    source: atlas, sx: frame * sw, sy: front ? 0 : sh, sw, sh, width: sw / unit, height: sh / unit,
    groundPadding: mower ? mowerGait.groundPadding / mowerGait.standingHeight : mobGaits.groundInset / mobGaits.inkHeight,
    reverse: !mower && front && reverseFront(art),
  };
  recoilCels.set(key, cel);
  return cel;
}

/**
 * A boss struck by a blow he stands up from, on his painted recoil: the figure and the movement to draw it with.
 * Unhurt he would be walking on a cel of his stride with the transforms of that step; the reaction starts on that
 * very cel, goes through the painted keys with those transforms, and ends on the cel of the stride he has reached
 * (the simulation keeps him going), so that it neither leaves nor rejoins the walk with a jump. Standing still,
 * striking or crouched, reduced motion, or without the atlas, he keeps the older recoil.
 */
function struckBoss(e: Enemy, art: CharacterArt, front: boolean, reduced: boolean, leader?: Enemy, horn?: DeviceVisual):
  { figure: Figure; movement: Movement } | undefined {
  if (reduced || !e.def.boss || e.hitFlash <= 0 || (e.hitCrawlDepth ?? e.crawlDepth) > 0) return;
  const t = 1 - e.hitFlash / HIT_REACTION_SECONDS;
  const cel = bossRecoilFrame(e.type, t);
  if (cel === undefined) return;
  const calm: Enemy = { ...e, hitFlash: 0 };
  const mower = e.type === 'mower';
  const movement = mower ? { ...grounded } : motion(calm, art, reduced, leader, horn);
  const stride = mower ? mowerFigure(calm, front, reduced)
    : movement.gait === undefined ? undefined : gaitFigure(e.type, art, front, movement.gait);
  const figure = cel === 0 || cel === mobRecoilFrames - 1 ? stride : stride && recoilFigure(e.type, art, front, cel);
  if (!figure) return;
  movement.flash = 0.4 * (1 - smoothstep(0, 0.3, t));
  return { figure, movement };
}

// The fall has its own drawings. A log can carry the body through the
// first few, but the last cel always meets the same resting painting.
const fallCels = new Map<string, Figure>();
function fallFigure(type: EnemyTypeId, front: boolean, frame: number): Figure | undefined {
  const key = `${type}:${front ? 'front' : 'back'}:${frame}`;
  const known = fallCels.get(key);
  if (known) return known;
  const { cellWidth: sw, cellHeight: sh, frames } = mobFallLayout;
  const atlas = sprite(mobFallAssetKey(type));
  if (!atlas || atlas.img.width !== frames * sw || atlas.img.height !== 2 * sh) return;
  const cel = { source: atlas, sx: frame * sw, sy: front ? 0 : sh, sw, sh, width: 2, height: 2 * sh / sw, reverse: false };
  fallCels.set(key, cel);
  return cel;
}

function paintedFall(type: EnemyTypeId, front: boolean, age: number): { cel: Figure; prone: number } | undefined {
  const at = fallCel(type, front, age);
  const cel = at && fallFigure(type, front, at.frame);
  return cel && { cel, prone: at.prone };
}

function drawPaintedFall(ctx: CanvasRenderingContext2D, view: View, frame: Moment, body: Fallen, painted: { cel: Figure; prone: number },
  { x, h, collapse, opacity, distance }: { x: number; h: number; collapse: number; opacity: number; distance: number }): void {
  const art = ART[body.type];
  const { front, flip, forwardY } = facing(view, body.fx, body.fy);
  const { cel, prone } = painted;
  const y = project(view, body.x, body.y).y + view.zoom * 3 * (1 - prone) - forwardY * distance;
  const sweep = body.sweep;
  contactShadow(ctx, x, y - h * collapse * (1 - prone) * 0.075, h * (0.22 + 0.15 * collapse), h * (0.075 + 0.03 * collapse),
    (0.51 - (sweep?.lift ?? 0)) * opacity);
  if (commonWalker(body.type) && !body.threshold) {
    landingGrit(ctx, body.id, x, y, h, groundContactAge(body.type, body.age));
  }
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.translate(x, y - h * (sweep?.lift ?? 0));
  if (sweep) ctx.rotate((view.rot ? -1 : 1) * sweep.roll);
  ctx.scale(flip ? -1 : 1, 1 - (sweep?.compression ?? 0));
  const [cx, cy] = RESTING_CENTRES[art.row]![front ? 0 : 1];
  const pixel = 2 * h / mobFallLayout.cellWidth;
  ctx.translate((112 - cx) * pixel * prone, (144 - cy) * pixel * prone);
  drawFigure(ctx, cel, h, 'fallen', frame.night, 0, front, undefined, 0, 0, smoothstep(0, .32, (body.nettedFor ?? 0) - body.age));
  ctx.restore();
}

// Each cel has its own silhouette: recoil, knees buckling, then a fully prone resting pose.
// Changes of drawing coincide with the fastest movement, followed by a long still hold.
export function drawFallen(ctx: CanvasRenderingContext2D, view: View, frame: Moment, body: Fallen): void {
  const art = ART[body.type];
  const h = art.height * view.zoom * stature(art, body.id);
  const age = body.age;
  const opacity = 1 - smoothstep(FALL_SECONDS - 0.62, FALL_SECONDS, age);
  if (opacity <= 0) return;
  const { front, flip, forwardX, forwardY } = facing(view, body.fx, body.fy);
  const initialDepth = body.crawlDepth ?? 0;
  const low = initialDepth > 0;
  const enhanced = body.type === 'mower' || !!mobCycle(body.type);
  const rollEnd = low ? 0.24 : enhanced && art.wheels ? 0.52 : enhanced && art.heavy ? 0.45 : enhanced && art.animal ? 0.31 : 0.39;
  const recoilEnd = enhanced ? rollEnd * (art.wheels ? 0.34 : 0.27) : 0.12;
  const under = initialDepth + (1 - initialDepth) * smoothstep(0, rollEnd, age);
  const falling: Pose = low ? (under < 0.6 ? 'kneel' : 'crawlGather') : (age < recoilEnd ? 'hit' : 'fall');
  const pose = age < rollEnd ? falling : 'dead';
  const cel = figureFor(art, front, pose);
  if (!cel) return;
  const p = project(view, body.x, body.y);
  const reduced = calmMotion();
  const collapse = smoothstep(0.04, rollEnd + 0.065, age);
  const buckle = smoothstep(low ? 0 : recoilEnd, rollEnd, age);
  const landing = smoothstep(rollEnd, rollEnd + 0.18, age);
  const settle = Math.sin(Math.PI * landing);
  const slide = low ? 0.075 : enhanced && art.wheels ? 0.18 : enhanced && art.animal ? 0.16 : 0.115;
  const distance = h * collapse * (reduced ? 0.03 : slide);
  const x = p.x - forwardX * distance;
  const painted = low || reduced ? undefined : paintedFall(body.type, front, age);
  if (painted) {
    drawPaintedFall(ctx, view, frame, body, painted, { x, h, collapse, opacity, distance });
    return;
  }
  // A crawler is already grounded between its limbs when the resting painting arrives.
  const prone = sprite('defense_mob_poses') ? low && pose === 'dead' ? 1 : smoothstep(recoilEnd, rollEnd + .17, age) : 0;
  const support = cel.crawlMount ? smoothstep(0, 1, under) : 0;
  const y = p.y + view.zoom * 3 * (1 - Math.max(support, prone)) - forwardY * distance;
  contactShadow(ctx, x, y - h * collapse * (1 - Math.max(support, prone)) * 0.075, h * (0.22 + 0.15 * collapse), h * (0.075 + 0.03 * collapse), 0.51 * opacity);
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.translate(x, y);
  if (low) {
    const tilt = art.animal ? -0.06 : 0.14;
    ctx.rotate(reduced ? 0 : forwardX * tilt * (pose === 'dead' ? 1 - settle * 0.3 : buckle));
  } else if (!reduced) {
    if (!sprite('defense_mob_poses')) ctx.rotate(-forwardX * collapse * 1.35);
    else if (pose !== 'dead') ctx.rotate(forwardX * (pose === 'hit' ? -0.08 : -buckle * (art.wheels ? 0.075 : 0.16)));
  }
  const squash = pose === 'crawlGather' ? 1 - 0.28 * buckle : pose === 'fall' ? 1 - 0.22 * buckle : 1 - 0.045 * settle;
  const posture = low ? pose === 'dead' ? 0.80 : crawlHeight(art, front, under) : 1;
  ctx.scale(flip ? -1 : 1, posture * (reduced ? 1 : squash));
  if (prone > 0 && !cel.crawlMount) {
    const [cx, cy] = RESTING_CENTRES[art.row]![front ? 0 : 1];
    const pixel = 2 * h / 224;
    ctx.translate((112 - cx) * pixel * prone, (144 - cy) * pixel * prone);
  }
  const netWrap = smoothstep(0, .32, (body.nettedFor ?? 0) - age);
  drawFigure(ctx, cel, h, 'fallen', frame.night, 0, front, undefined, support, 0, netWrap);
  ctx.restore();
}
