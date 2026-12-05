import { CORNERED_SECONDS, HOLLOW_OPENINGS, HOLLOW_SECONDS, hollowGaze } from '../core/moon-pack';
import { clamp01, smoothstep } from '../core/math';
import { lightPool, patrolCel } from './epic-night-light';
import { sprite } from '../engine/assets';
import { calmMotion } from './lighting';
import { cub, CUB_MOVES, cubCrouchCel, cubRisingCel, heldStride, wolf, WOLF_LEAP, wolfMoves, type WolfStride } from './moon-pack';
import { hash2 } from './noise';

// The clearing of the hollow oak, in the 900 × 420 units of its painting. Everything here is a
// function of the clocks it is handed, so a paused stand-off stands still.
export type HollowRoute = 'noise' | 'track';
export interface Spot { readonly x: number; readonly y: number }
/** The point of the painting at the centre of the frame, and how close the camera is. */
export interface Shot extends Spot { readonly zoom: number }
export interface Body extends Spot {
  readonly height: number;
  /** 1 walks to the right, towards the oak; -1 faces the trunk Hugo is behind. */
  readonly face: number;
  /** Width left of a body seen mid-turn. */
  readonly turn: number;
  /** Ground covered, which picks the stride; null stands planted. */
  readonly stride: number | null;
  readonly eyes: number;
  readonly lean: number;
}

export const FRAME = { w: 900, h: 420 } as const;
/** Between the roots, at the mouth of the arch. */
export const DEN: Spot = { x: 690, y: 262 };
/** Where Hugo's fingers are when he calls, and where the cub comes to. */
export const HAND: Spot = { x: 322, y: 372 };
/** The rim of the painted pail. */
export const PAIL: Spot = { x: 186, y: 300 };
export const WIDE: Shot = { x: 450, y: 210, zoom: 1 };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (a: Spot, b: Spot, t: number): Spot => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });
export const blend = (a: Shot, b: Shot, t: number): Shot => ({ ...between(a, b, t), zoom: mix(a.zoom, b.zoom, t) });

/** A hand-held tremor that dies with its strength: the same at the same instant. */
export function tremor(time: number, strength: number): Spot {
  return { x: strength * (.68 * Math.sin(time * 38) + .28 * Math.sin(time * 57)), y: strength * .57 * Math.sin(time * 47 + .5) };
}

/** The point the camera can really centre on: the painting always covers the frame. */
function centre(shot: Shot, zoom: number, reachX = 0, reachY = 0): Spot {
  const halfW = FRAME.w / 2 / zoom, halfH = FRAME.h / 2 / zoom;
  return { x: Math.min(FRAME.w - halfW - reachX, Math.max(halfW + reachX, shot.x)), y: Math.min(FRAME.h - halfH - reachY, Math.max(halfH + reachY, shot.y)) };
}

/** Draws through the camera, shaken or not. */
export function framed(ctx: CanvasRenderingContext2D, shot: Shot, shake: Spot, draw: () => void) {
  const zoom = Math.max(shot.zoom, 1 + 2 * Math.max(Math.abs(shake.x) / FRAME.w, Math.abs(shake.y) / FRAME.h));
  const at = centre(shot, zoom, Math.abs(shake.x) / zoom, Math.abs(shake.y) / zoom);
  ctx.save();
  ctx.translate(FRAME.w / 2 + shake.x, FRAME.h / 2 + shake.y); ctx.scale(zoom, zoom); ctx.translate(-at.x, -at.y);
  draw();
  ctx.restore();
}

/** Where a point of the painting falls in the frame of a camera at rest. */
export function onScreen(shot: Shot, spot: Spot): Spot {
  const zoom = Math.max(1, shot.zoom), at = centre(shot, zoom);
  return { x: FRAME.w / 2 + (spot.x - at.x) * zoom, y: FRAME.h / 2 + (spot.y - at.y) * zoom };
}

export function plate(ctx: CanvasRenderingContext2D, image: HTMLImageElement) {
  ctx.fillStyle = '#10171c'; ctx.fillRect(0, 0, FRAME.w, FRAME.h);
  if (image.naturalWidth) ctx.drawImage(image, 0, 0, FRAME.w, FRAME.h);
}

const OPEN_SECONDS = HOLLOW_OPENINGS.reduce((sum, [start, end]) => sum + end - start, 0);
const opened = (time: number) => HOLLOW_OPENINGS.reduce((sum, [start, end]) => sum + Math.max(0, Math.min(end, time) - start), 0);

// Leader first. On the tracks the last one lags, looking back; by the pail the whole file halts when the leader listens.
const PATHS = {
  track: { from: [{ x: 338, y: 288 }, { x: 268, y: 281 }, { x: 196, y: 293 }], to: [{ x: 648, y: 275 }, { x: 604, y: 270 }, { x: 446, y: 287 }] },
  noise: { from: [{ x: 420, y: 288 }, { x: 352, y: 281 }, { x: 284, y: 293 }], to: [{ x: 648, y: 275 }, { x: 604, y: 270 }, { x: 560, y: 285 }] },
} as const;
const HEIGHTS = [86, 82, 92] as const;
const LURED = [{ x: 388, y: 340, height: 150 }, { x: 276, y: 362, height: 178 }, { x: 486, y: 330, height: 138 }] as const;
const ON_HUGO = [{ x: 318, y: 396, height: 214 }, { x: 160, y: 418, height: 246 }, { x: 468, y: 378, height: 190 }] as const;
const ON_DEN = [{ x: 664, y: 268, height: 86 }, { x: 698, y: 275, height: 90 }, { x: 728, y: 266, height: 84 }] as const;

/** The three stragglers of the stand-off: `time` is their clock, `lured` how far the pail has drawn them off. */
export function stragglers(route: HollowRoute, time: number, lured: number): Body[] {
  const clock = Math.min(time, HOLLOW_SECONDS), gaze = hollowGaze(clock);
  const path = PATHS[route];
  return [0, 1, 2].map(i => {
    const watcher = route === 'track' ? i === 2 : i === 0;
    const halts = route === 'noise' || watcher;
    const share = route === 'noise' ? (clock - opened(clock)) / (HOLLOW_SECONDS - OPEN_SECONDS)
      : watcher ? opened(clock) / OPEN_SECONDS : clock / HOLLOW_SECONDS;
    const walked = between(path.from[i]!, path.to[i]!, share);
    const planted = time >= HOLLOW_SECONDS || (halts && (route === 'noise' ? gaze > .5 : gaze < .5));
    // On the tracks the watcher's back is the opening; by the pail the leader turning an ear is.
    const towards = watcher ? (route === 'track' ? 1 - gaze : gaze) : 0;
    const drawn = smoothstep(0, 1, lured);
    const spot = between(walked, LURED[i]!, drawn);
    return {
      ...spot, height: mix(HEIGHTS[i]!, LURED[i]!.height, drawn),
      face: drawn > .02 || towards > .5 ? -1 : 1,
      turn: drawn > .02 ? 1 : Math.max(.4, Math.abs(1 - 2 * towards)),
      stride: planted ? null : Math.hypot(spot.x - path.from[i]!.x, spot.y - path.from[i]!.y) + i * 17,
      eyes: Math.max(drawn, clamp01(towards * 2 - 1)), lean: 0,
    };
  });
}

/** Cornered: they leave the hollow and come for the man behind the trunk, slowly, then all at once. */
export function closing(from: readonly Body[], seconds: number): Body[] {
  return from.map((body, i) => {
    const turned = clamp01((seconds - .14 * i) / .34);
    const near = clamp01((seconds - .5 - .1 * i) / (CORNERED_SECONDS - .5 - .1 * i)) ** 1.7;
    const spot = between(body, ON_HUGO[i]!, near);
    const facing = body.face < 0 ? 1 : turned;
    return {
      ...spot, height: mix(body.height, ON_HUGO[i]!.height, near), face: facing > .5 ? -1 : 1,
      turn: Math.max(.4, Math.abs(1 - 2 * facing)), stride: near > 0 ? Math.hypot(spot.x - body.x, spot.y - body.y) + i * 23 : null,
      eyes: clamp01(facing * 2 - 1), lean: -.06 * near,
    };
  });
}

/** His path barred, they fall back on the roots. */
export function fallingBack(from: readonly Body[], seconds: number): Body[] {
  return from.map((body, i) => {
    const turned = clamp01((seconds - .3 - .1 * i) / .3);
    const back = smoothstep(.45 + .08 * i, 1.75 + .1 * i, seconds);
    const spot = between(body, ON_DEN[i]!, back);
    return {
      ...spot, height: mix(body.height, ON_DEN[i]!.height, back), face: turned > .5 ? 1 : -1,
      turn: Math.max(.4, Math.abs(1 - 2 * turned)), stride: back > 0 && back < 1 ? Math.hypot(spot.x - body.x, spot.y - body.y) * 1.5 : null,
      eyes: 1 - turned, lean: .1 * Math.sin(Math.PI * back),
    };
  });
}

/** Two points of light where a face is turned to the camera. */
export function glints(ctx: CanvasRenderingContext2D, x: number, y: number, gap: number, open: number, colour: string) {
  if (open <= 0) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, open);
  lightPool(ctx, x, y, gap * 3.4, gap * 2.1, colour + '55');
  ctx.fillStyle = colour;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(x + side * gap, y, gap * .42, gap * .3 * Math.min(1, open * 1.6), 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// A struck straggler goes down on painted cels, graded as the patrol's walk is (patrolCel) so it stays the same man:
// thrown on its back (tools/pack-run.py `thrown`), or pitched forward on the shambler's own fall (mob_fall_shambler,
// its front row). Both are 224 × 144 cels at the pixel size of the walk, the feet on FALL_FEET.
export const STRUCK = { thrown: { sheet: 'epic_thrown_shambler', cels: 8 }, felled: { sheet: 'mob_fall_shambler', cels: 14 } } as const;
const FALL_W = 224, FALL_H = 144, FALL_FEET = 141, WALK_INK = 110;
const graded = new Map<string, HTMLCanvasElement>();
function gradedSheet(key: string): HTMLCanvasElement | undefined {
  const atlas = sprite(key);
  if (!atlas) return undefined;
  let out = graded.get(key);
  if (!out) {
    out = document.createElement('canvas');
    out.width = atlas.img.naturalWidth; out.height = atlas.img.naturalHeight;
    const ink = out.getContext('2d');
    if (!ink) return undefined;
    ink.filter = 'saturate(.23) brightness(.92)';
    ink.drawImage(atlas.img, 0, 0);
    ink.filter = 'none';
    ink.globalCompositeOperation = 'source-atop';
    ink.fillStyle = '#516b772e';
    ink.fillRect(0, 0, out.width, out.height);
    graded.set(key, out);
  }
  return out;
}

/** A painted fall of a straggler, or undefined when its sheet is missing or motion is reduced. */
export interface Struck { readonly sheet: keyof typeof STRUCK; readonly cel: number }

export function straggler(ctx: CanvasRenderingContext2D, body: Body, alpha = 1, struck?: Struck) {
  const fall = struck && !calmMotion() ? gradedSheet(STRUCK[struck.sheet].sheet) : undefined;
  ctx.save();
  ctx.globalAlpha *= alpha;
  lightPool(ctx, body.x, body.y + 1, body.height * .25, body.height * .055, '#0d1011b0');
  if (fall && struck) {
    // The painting carries the whole of the fall: no lean.
    const scale = body.height / WALK_INK;
    ctx.translate(body.x, body.y); ctx.scale(-body.face * body.turn * scale, scale);
    ctx.drawImage(fall, Math.min(STRUCK[struck.sheet].cels - 1, struck.cel) * FALL_W, 0, FALL_W, FALL_H, -FALL_W / 2, -FALL_FEET, FALL_W, FALL_H);
    ctx.restore();
    return;
  }
  ctx.translate(body.x, body.y); ctx.rotate(body.lean); ctx.scale(body.turn, 1);
  patrolCel(ctx, 0, 0, body.height, body.face, body.stride);
  ctx.restore();
  if (alpha === 1 && Math.abs(body.lean) < .5) glints(ctx, body.x + body.face * body.height * .05, body.y - body.height * .875, body.height * .034, body.eyes, '#cfe0c6');
}

// The crouch the scenes ask for comes in steps (standing, half down, flat): the cub goes there at its own pace.
// One cub is drawn at a time; a clock that jumps (another scene, a replay) starts it where it is asked to be.
let crouching = { time: -1, shown: 0 };
function crouchShown(time: number, target: number): number {
  const dt = time - crouching.time;
  if (crouching.time < 0 || dt < 0 || dt > .5) crouching = { time, shown: target };
  else if (dt > 0) crouching = { time, shown: target + (crouching.shown - target) * Math.exp(-6 * dt) };
  return crouching.shown;
}

/** The cub, feet at the given point: flattened when it hides, shivering when they are close. */
export function pup(ctx: CanvasRenderingContext2D, at: Spot, scale: number, face: number, time: number, moving: boolean, crouch = 0, shiver = 0) {
  if (!calmMotion() && sprite(CUB_MOVES.sheet)) {
    // Painted: the crouch eases down and up through its drawings, the shiver is the bristling one, and a cub that
    // sets off from low gets up on its own drawings before its run takes over.
    const shown = crouchShown(time, moving ? 0 : crouch);
    const pose = moving ? (shown > .08 ? cubRisingCel(shown) : undefined) : cubCrouchCel(shown, shiver > .5, time);
    ctx.save();
    ctx.translate(at.x, at.y); ctx.scale(scale, scale); ctx.translate(0, -338);
    cub(ctx, 0, face, time, moving, 0, pose);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(at.x + shiver * 1.3 * Math.sin(time * 43), at.y);
  ctx.scale(scale, scale * (1 - .26 * crouch)); ctx.translate(0, -338);
  cub(ctx, 0, face, time, moving);
  ctx.restore();
}

/** Where the cub is on its way from the roots to Hugo's hand, and how large it has grown in the frame. */
export function cubCrossing(gained: number): Spot & { scale: number } {
  const way = smoothstep(0, 1, gained);
  return { ...between(DEN, HAND, way), scale: mix(.72, 1.34, way) };
}

/** The ground a body has covered, in units of its own size, `share` of the way along a straight line of `distance`
 * units of the painting over which it is drawn from scale `from` to scale `to`: it shrinks as it goes off. */
export function ownGround(distance: number, from: number, to: number, share: number): number {
  return Math.abs(to - from) < 1e-6 ? distance * share / from : distance / (to - from) * Math.log((from + (to - from) * share) / from);
}

/** Where a parent is in its stride `seconds` into a move that eases from 0 to 1 over `span` seconds along a straight
 * line of `distance` units of the painting, its scale going from `from` to `to`; `ends` are the older poses it
 * leaves at the start and settles into at the end (see heldStride). */
export function moveStride(distance: number, from: number, to: number, span: number, seconds: number,
  ends: { readonly from?: number; readonly to?: number } = {}): WolfStride {
  return heldStride(s => ownGround(distance, from, to, smoothstep(0, span, s)), span, seconds, ends);
}

/** A parent: feet at the point, squashed on landing, lifted in a bound. The shadow stays on the ground.
 * A `stride` (see moveStride) puts a parent that is crossing the ground on its prowl or its run, whose paws carry it:
 * the hops and the landing squash that stand in for steps on the older cels are then left out. */
export function parent(ctx: CanvasRenderingContext2D, at: Spot, scale: number, face: number, pose: number, time: number, lift = 0, squash = 0, tilt = 0, stride?: WolfStride, leap?: number) {
  if (stride && wolfMoves(stride.gait)) lift = squash = 0;
  // A painted leap carries its own lean and landing: only the arc stays.
  if (leap !== undefined && !calmMotion() && sprite(WOLF_LEAP.sheet)) squash = tilt = 0;
  lightPool(ctx, at.x, at.y, Math.max(8, 30 - lift * .22) * scale, 5 * scale, '#0c1112a0');
  ctx.save();
  ctx.translate(at.x, at.y - lift);
  ctx.rotate(tilt * face);
  ctx.scale(1 + .12 * squash, 1 - .24 * squash);
  wolf(ctx, 0, 0, scale, face, time, pose, stride, leap);
  ctx.restore();
}

/** Darkness closing from the edges of the frame. */
export function vignette(ctx: CanvasRenderingContext2D, strength: number, colour = '4, 8, 12') {
  if (strength <= 0) return;
  const shade = ctx.createRadialGradient(FRAME.w / 2, FRAME.h / 2, FRAME.h * .28, FRAME.w / 2, FRAME.h / 2, FRAME.w * .62);
  shade.addColorStop(0, `rgba(${colour}, 0)`);
  shade.addColorStop(1, `rgba(${colour}, ${Math.min(.92, strength)})`);
  ctx.fillStyle = shade; ctx.fillRect(0, 0, FRAME.w, FRAME.h);
}

export function wash(ctx: CanvasRenderingContext2D, colour: string, alpha: number) {
  if (alpha <= 0) return;
  ctx.save(); ctx.globalAlpha = Math.min(1, alpha); ctx.fillStyle = colour; ctx.fillRect(0, 0, FRAME.w, FRAME.h); ctx.restore();
}

/** Fern blades between the eye and the clearing: they slide further than the painting when the camera moves. */
export function fronds(ctx: CanvasRenderingContext2D, shot: Shot, time: number) {
  const slide = { x: (WIDE.x - shot.x) * 1.9 * shot.zoom, y: (WIDE.y - shot.y) * 1.5 * shot.zoom + (shot.zoom - 1) * 96 };
  ctx.save();
  ctx.translate(slide.x, slide.y);
  for (let i = 0; i < 26; i++) {
    const right = i % 2 === 1;
    const root = { x: right ? 930 - hash2(i, 1, 61) * 230 : -40 + hash2(i, 1, 61) * 210, y: 452 + hash2(i, 2, 61) * 26 };
    const length = 74 + hash2(i, 3, 61) * 92;
    const sway = Math.sin(time * (.7 + hash2(i, 4, 61) * .6) + i) * 5;
    const bend = (right ? -1 : 1) * (22 + hash2(i, 5, 61) * 58) + sway;
    const tip = { x: root.x + bend, y: root.y - length };
    ctx.fillStyle = i % 3 ? '#06090a' : '#0b1210';
    ctx.beginPath();
    ctx.moveTo(root.x - 7, root.y);
    ctx.quadraticCurveTo(root.x - 6 + bend * .2, root.y - length * .6, tip.x, tip.y);
    ctx.quadraticCurveTo(root.x + 8 + bend * .45, root.y - length * .5, root.x + 7, root.y);
    ctx.fill();
  }
  ctx.restore();
}

/** The stand-off and the moment it turns: the painting, whatever watches from the arch, the cub, the three stragglers. */
export interface StandoffFrame {
  readonly route: HollowRoute;
  readonly bodies: readonly Body[];
  readonly cub: Spot & { scale: number };
  readonly cubFace: number;
  readonly cubMoving: boolean;
  readonly crouch: number;
  readonly shiver: number;
  /** Seconds of the scene, for breath and blinks. */
  readonly clock: number;
  /** How open the eyes in the dark of the arch are. */
  readonly watched: number;
}

export function drawStandoff(ctx: CanvasRenderingContext2D, image: HTMLImageElement, frame: StandoffFrame) {
  plate(ctx, image);
  const blink = frame.clock % 3.7 < .13 ? .1 : 1;
  glints(ctx, 716, 199, 4.6, frame.watched * blink, '#e8b65a');
  const cast = [
    ...frame.bodies.map(body => ({ y: body.y, draw: () => straggler(ctx, body) })),
    { y: frame.cub.y, draw: () => pup(ctx, frame.cub, frame.cub.scale, frame.cubFace, frame.clock, frame.cubMoving, frame.crouch, frame.shiver) },
  ].sort((a, b) => a.y - b.y);
  for (const figure of cast) figure.draw();
}

/** The night the hollow is given up: three backs over the roots, then the dark, then who was watching. */
export function drawGivenUp(ctx: CanvasRenderingContext2D, image: HTMLImageElement, bodies: readonly Body[], seconds: number, clock: number) {
  plate(ctx, image);
  const hidden = smoothstep(1.35, 1.8, seconds);
  if (hidden < 1) pup(ctx, { x: DEN.x + 12 * smoothstep(.3, 1.2, seconds), y: DEN.y - 3 }, .72, -1, clock, false, 1, 1);
  for (const body of [...bodies].sort((a, b) => a.y - b.y)) straggler(ctx, body);
}

/** Two pairs of eyes in a black wood, coming closer with each howl. */
export function drawWatchers(ctx: CanvasRenderingContext2D, seconds: number) {
  for (const [x, y, at, grow] of [[262, 176, .25, 1], [648, 150, .95, 1.25]] as const) {
    const open = smoothstep(at, at + .35, seconds);
    const near = 1 + .9 * smoothstep(at + .5, at + 2.4, seconds);
    glints(ctx, x, y + 26 * (near - 1), 9 * grow * near, open, '#f0b04a');
  }
}

// The car parked in the yard of the house painting, from the roof rack to the bumper, as a silhouette in FRAME
// units, and its windows: a parent that passes behind it is drawn first and the car's piece of the painting over it,
// the windows only half over, so that it shows through the glass.
const CAR = [[0, 214], [72, 214], [78, 236], [104, 241], [108, 256], [150, 294], [200, 303], [236, 321], [247, 330],
  [247, 362], [238, 372], [200, 380], [190, 420], [0, 420]] as const;
const GLASS = [[0, 259], [102, 257], [143, 294], [0, 302]] as const;
function outline(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]) {
  ctx.moveTo(points[0]![0], points[0]![1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
}

/** Before dawn at the house: two parents come to the door their cub will not come back through. */
export function drawAtTheDoor(ctx: CanvasRenderingContext2D, image: HTMLImageElement, seconds: number, clock: number, still: boolean) {
  plate(ctx, image);
  const t = still ? 3.4 : seconds;
  const arrive = (from: Spot, to: Spot, start: number, face: number, scale: number, behindCar = false) => {
    const way = smoothstep(start, start + 2.5, t), bounds = way * 3;
    const hop = way < 1 ? Math.abs(Math.sin(bounds * Math.PI)) : 0;
    const at = between(from, to, way);
    const running = way > 0 && way < 1 ? moveStride(Math.hypot(to.x - from.x, to.y - from.y), scale, scale, 2.5, t - start, { to: 1 }) : undefined;
    parent(ctx, at, scale, face, way >= 1 ? 1 : hop > .45 ? 2 : 1, clock, 16 * hop * scale, way < 1 ? .5 * (1 - hop) : 0, 0, running);
    if (behindCar && image.naturalWidth) {
      ctx.save();
      ctx.beginPath(); outline(ctx, CAR); outline(ctx, GLASS); ctx.clip('evenodd');
      ctx.drawImage(image, 0, 0, FRAME.w, FRAME.h);
      ctx.restore();
      ctx.save();
      ctx.beginPath(); outline(ctx, GLASS); ctx.clip();
      ctx.globalAlpha = .6; ctx.drawImage(image, 0, 0, FRAME.w, FRAME.h);
      ctx.restore();
    }
    if (way >= 1) glints(ctx, at.x + face * 33 * scale, at.y - 118 * scale, 3.4 * scale, 1, '#f0b04a');
  };
  // The first comes along the far side of the car, on the gravel between it and the house, to the foot of the steps.
  arrive({ x: -70, y: 292 }, { x: 150, y: 300 }, .2, 1, 1.02, true);
  arrive({ x: 640, y: 344 }, { x: 318, y: 302 }, .7, -1, .96);
  // The lantern by the door gutters as they reach it.
  const gutter = still ? .5 : smoothstep(2.9, 3.6, t) * (.55 + .45 * Math.sin(t * 31));
  wash(ctx, '#05080c', .62 * gutter);
}
