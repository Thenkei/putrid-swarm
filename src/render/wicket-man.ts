// The man at the wicket on the third night, and the garden behind him, in the painting his window looks on. He was
// painted once, with his hand up, and so were those who roam the field. Here they are cut out of that painting
// (tools/wicket-man.py) and laid back over what was grown behind them, and he does what the pages tell about him.

import wicketSheet from '../assets/wicket-man.webp';
import layout from './wicket-man.json';
import { calmMotion } from '../engine/motion';
import { animate } from '../engine/moving-picture';
import { blink, breath, sway } from './alive';
import { DEGREE, hinged, place, type Piece, type Pieces, type Pivot, type Sheet } from './cutout';
import { drawGlow, drawMist, drawStems, windOn, type Stem } from './living-plate';
import { clamp01, hash2, smoothstep } from './noise';

export const PIECES = layout as unknown as Pieces;

const mix = (from: number, to: number, t: number): number => from + (to - from) * t;

// ---------------------------------------------------------------- the man

/** How he stands. All of it at 0 and his arm up, he is the man of the painting. */
export interface Pose {
  /** Degrees his head is bent towards the latch, and turned over his shoulder. */
  readonly down: number;
  readonly aside: number;
  /** 0 to 1: his chin and his brows lifted towards the light, and his lids shut. */
  readonly hope: number;
  readonly lids: number;
  /** His left arm: 0 on the gate, 1 up as it was painted. */
  readonly arm: number;
  /** Radians his raised forearm is turned on the elbow, and his hand on the wrist. */
  readonly wave: number;
  readonly hand: number;
  /** Pixels of the painting his hips are carried to his left and sunk on his knees, and radians he is bent over them. */
  readonly lean: number;
  readonly sink: number;
  readonly bend: number;
  /** 0 breathed out to 1 breathed in. */
  readonly chest: number;
}

export const PAINTED: Pose = { down: 0, aside: 0, hope: 0, lids: 0, arm: 1, wave: 0, hand: 0, lean: 0, sink: 0, bend: 0, chest: 0 };
const PARTS = Object.keys(PAINTED) as readonly (keyof Pose)[];

const between = (from: Pose, to: Pose, t: number): Pose =>
  Object.fromEntries(PARTS.map(part => [part, mix(from[part], to[part], t)])) as unknown as Pose;

// His joints, in pixels of the 1280 x 540 painting.
const HIPS: Pivot = [663.4, 356.5];
const GROUND = 462;
const NECK: Pivot = [705.6, 290];
const RAISED_ELBOW: Pivot = [717.8, 328.1];
const RAISED_WRIST: Pivot = [727.2, 309.7];
const LEANING_ELBOW: Pivot = [673.8, 333.8];
const LEANING_WRIST: Pivot = [693.8, 358.8];
const RESTING_ELBOW: Pivot = [714.4, 327.5];
const RESTING_HAND: Pivot = [723.4, 362];

/** His left arm is painted twice, on the gate and up. Each drawing is turned this far to meet the other half way, and is shorter there, where it points towards us. */
const MEETS_LOW = -66 * DEGREE, MEETS_HIGH = 74 * DEGREE, SHORTER = .36;
const foreshortened = (arm: number): number => 1 - SHORTER * Math.sin(Math.PI * clamp01(arm));
/** How much wider and higher he is with his lungs full. */
const WIDER = .008, HIGHER = .011;

/** Which way a limb points, in radians. */
const towards = ([x0, y0]: Pivot, [x1, y1]: Pivot): number => Math.atan2(y1 - y0, x1 - x0);

/** Where a point of his body is once he leans, sinks, bends and breathes. */
function carried({ lean, sink, bend, chest }: Pose, [x, y]: Pivot): Pivot {
  const wide = (x - HIPS[0]) * (1 + WIDER * chest), high = (y - HIPS[1]) * (1 + HIGHER * chest);
  return [HIPS[0] + lean + wide * Math.cos(bend) - high * Math.sin(bend), HIPS[1] + sink + wide * Math.sin(bend) + high * Math.cos(bend)];
}

/** Draws what his body carries with it. */
function withBody(ctx: CanvasRenderingContext2D, { lean, sink, bend, chest }: Pose, draw: () => void): void {
  ctx.save();
  ctx.translate(HIPS[0] + lean, HIPS[1] + sink);
  ctx.rotate(bend);
  ctx.scale(1 + WIDER * chest, 1 + HIGHER * chest);
  ctx.translate(-HIPS[0], -HIPS[1]);
  draw();
  ctx.restore();
}

/** Draws a limb turned about a `joint` that is `now` elsewhere, `long` times its length along the way it points. */
function withLimb(ctx: CanvasRenderingContext2D, [x, y]: Pivot, now: Pivot, turn: number, axis: number, long: number, draw: () => void): void {
  ctx.save();
  ctx.translate(now[0], now[1]);
  ctx.rotate(turn + axis);
  ctx.scale(long, 1);
  ctx.rotate(-axis);
  ctx.translate(-x, -y);
  draw();
  ctx.restore();
}

/** A forearm between an elbow that moves and a hand that holds on: how far it turns, and how much longer it is. */
const spanning = (elbow: Pivot, hand: Pivot, now: Pivot): readonly [turn: number, long: number] =>
  [towards(now, hand) - towards(elbow, hand), Math.hypot(hand[0] - now[0], hand[1] - now[1]) / Math.hypot(hand[0] - elbow[0], hand[1] - elbow[1])];

/** His boots stay where they are: his legs follow his hips. */
function drawLegs(ctx: CanvasRenderingContext2D, art: Sheet, { lean, sink }: Pose): void {
  const long = GROUND - HIPS[1];
  ctx.save();
  ctx.translate(0, GROUND);
  ctx.transform(1, 0, -lean / long, 1 - sink / long, 0, 0);
  ctx.translate(0, -GROUND);
  place(ctx, art, PIECES.legs);
  ctx.restore();
}

/** The arm he leans on: its hand does not leave the post, whatever his body does. */
function drawLeaningArm(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose): void {
  const elbow = carried(pose, LEANING_ELBOW);
  const [turn, long] = spanning(LEANING_ELBOW, LEANING_WRIST, elbow);
  withLimb(ctx, LEANING_ELBOW, elbow, turn, towards(LEANING_ELBOW, LEANING_WRIST), long, () => place(ctx, art, PIECES.arm));
  place(ctx, art, PIECES.fist);
  withBody(ctx, pose, () => place(ctx, art, PIECES.right_cuff));
}

/** His other arm on the gate, where its hand holds on too, or on its way up from there. */
function drawArmLow(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose): void {
  const { arm } = pose, lifted = arm * 2;
  const elbow = carried(pose, RESTING_ELBOW), axis = towards(RESTING_ELBOW, RESTING_HAND);
  const [turn, long] = spanning(RESTING_ELBOW, RESTING_HAND, elbow);
  withLimb(ctx, RESTING_ELBOW, elbow, mix(turn, MEETS_LOW, lifted), axis, mix(long, 1, lifted) * foreshortened(arm), () => place(ctx, art, PIECES.resting_arm));
  withLimb(ctx, RESTING_ELBOW, elbow, mix(turn * .5, MEETS_LOW * .8, lifted), axis, 1, () => place(ctx, art, PIECES.resting_cuff));
}

/** The same arm raised: it turns on the elbow, and the cuff less than the arm in it. */
function drawArmHigh(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose): void {
  const { arm, wave, hand, bend } = pose;
  const elbow = carried(pose, RAISED_ELBOW), axis = towards(RAISED_ELBOW, RAISED_WRIST);
  const turn = bend + mix(MEETS_HIGH, wave, arm * 2 - 1);
  withLimb(ctx, RAISED_ELBOW, elbow, turn, axis, foreshortened(arm), () => {
    place(ctx, art, PIECES.forearm);
    hinged(ctx, art, PIECES.hand, RAISED_WRIST, hand);
  });
  withLimb(ctx, RAISED_ELBOW, elbow, turn * mix(.35, .7, smoothstep(.3, 1.2, Math.abs(turn))), axis, 1, () => place(ctx, art, PIECES.cuff));
}

/** One drawing of his arm gives way to the other while it is at its fastest. */
function drawFreeArm(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose): void {
  const high = smoothstep(.43, .57, pose.arm);
  if (high < 1) drawArmLow(ctx, art, pose);
  if (!high) return;
  ctx.save();
  ctx.globalAlpha *= high;
  drawArmHigh(ctx, art, pose);
  ctx.restore();
}

const DOWN = ['head', 'head_down_1', 'head_down_2', 'head_down_3', 'head_down_4', 'head_down_5'];
const ASIDE = ['head', 'head_aside_1', 'head_aside_2', 'head_aside_3'];
/** Degrees from one of those heads to the next. */
const DOWN_STEP = 6, ASIDE_STEP = 10;

/** The two drawings of his head a pose lies between, and how much of the second shows. One gives way to the other about half way: between them they would be a blur. */
function headOf({ down, aside, hope, lids }: Pose): readonly [from: string, to: string, share: number] {
  const along = (heads: readonly string[], at: number) => {
    const from = Math.min(heads.length - 2, Math.floor(at));
    return [heads[from]!, heads[from + 1]!, smoothstep(.3, .7, at - from)] as const;
  };
  if (aside / ASIDE_STEP > down / DOWN_STEP) return along(ASIDE, aside / ASIDE_STEP);
  if (down > DOWN_STEP * .3) return along(DOWN, down / DOWN_STEP);
  return lids > .02 ? ['head', 'head_blink', lids] : ['head', 'head_hope', hope];
}

function drawHead(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose): void {
  const { down, aside } = pose;
  const [from, to, share] = headOf(pose);
  ctx.translate(NECK[0] + (down - aside) * .045, NECK[1] + down * .11);
  ctx.rotate(down * .0033 - aside * .001);
  ctx.translate(-NECK[0], -NECK[1]);
  if (share < 1) place(ctx, art, PIECES[from]);
  if (share <= 0) return;
  ctx.globalAlpha *= share;
  place(ctx, art, PIECES[to]);
}

/** Draws him in the painting's own pixels. */
export function drawWicketMan(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose): void {
  drawLegs(ctx, art, pose);
  withBody(ctx, pose, () => place(ctx, art, PIECES.jacket));
  drawLeaningArm(ctx, art, pose);
  withBody(ctx, pose, () => drawHead(ctx, art, pose));
  drawFreeArm(ctx, art, pose);
}

// ---------------------------------------------------------------- those who roam the field

/** One of them: the fork of its legs as it was painted, radians its legs open from the middle, and pixels it covers in two steps. */
interface Roamer { readonly fork: Pivot; readonly opens: number; readonly cycle: number }
type Name = 'brown' | 'pale' | 'dark';
const ROAMERS: Readonly<Record<Name, Roamer>> = {
  brown: { fork: [678.8, 185.6], opens: .32, cycle: 11.5 },
  pale: { fork: [742, 191.6], opens: .37, cycle: 15 },
  dark: { fork: [810.5, 182.8], opens: .31, cycle: 9 },
};

/** Where one of them is, which way it is turned (1 as it was painted, -1 the other way), and how many pixels it has walked. */
interface Whereabouts { readonly x: number; readonly facing: number; readonly walked: number }

/** Seconds one of them takes to turn round, and pixels a second it walks at most. */
const TURNS = .5, PACE = 9;
/** The stretch of field the pale and the dark one each keep to, and seconds from one of their walks to the next. */
const STRETCH = { pale: { left: 754, right: 766, every: 8.5, seed: 11 }, dark: { left: 806, right: 836, every: 11, seed: 26 } } as const;

/** A few steps, a halt, a few steps, and never the two of them by the same clock. */
function strolling(name: keyof typeof STRETCH, t: number): Whereabouts {
  const { left, right, every, seed } = STRETCH[name];
  let x = ROAMERS[name].fork[0], facing = 1, walked = 0;
  for (let nth = 0; ; nth++) {
    const starts = nth * every + .6 + 2.6 * hash2(nth, seed, 81);
    if (t < starts) return { x, facing, walked };
    const to = mix(left, right, hash2(nth, seed, 82)), way = Math.sign(to - x);
    const lasts = Math.abs(to - x) * 1.5 / PACE, gone = Math.abs(to - x) * smoothstep(TURNS, TURNS + lasts, t - starts);
    const turned = mix(facing, way, smoothstep(0, TURNS, t - starts));
    if (t < starts + TURNS + lasts) return { x: x + way * gone, facing: turned, walked: walked + gone };
    [x, facing, walked] = [to, way, walked + gone];
  }
}

/** The brown one crosses the field behind him, one way and then the other: how many times it has set out, and how long ago. */
export interface Crossing { readonly nth: number; readonly since: number }
export const NOBODY: Crossing = { nth: 0, since: 0 };
/** Where it stands on either side of him, how long it is under way, and how long before it may set out again. */
const SIDES = [ROAMERS.brown.fork[0], 737] as const, CROSSES = 9, APART = 14;

function crossingAt({ nth, since }: Crossing): Whereabouts {
  const [left, right] = SIDES;
  if (!nth) return { x: left, facing: 1, walked: 0 };
  const way = nth % 2 ? 1 : -1, gone = (right - left) * smoothstep(TURNS, CROSSES, since);
  return { x: (way > 0 ? left : right) + way * gone, facing: nth === 1 ? 1 : way * mix(-1, 1, smoothstep(0, TURNS, since)), walked: (nth - 1) * (right - left) + gone };
}

function drawRoamer(ctx: CanvasRenderingContext2D, art: Sheet, name: Name, { x, facing, walked }: Whereabouts, t: number): void {
  const { fork: [fx, fy], opens, cycle } = ROAMERS[name];
  // It was painted at the widest of its step.
  const step = Math.PI * (.5 + 2 * walked / cycle), closing = opens * (1 - Math.sin(step));
  const hip: Pivot = [fx, fy - 2];
  ctx.save();
  ctx.translate(x, 0);
  ctx.scale((facing < 0 ? -1 : 1) * Math.max(.3, Math.abs(facing)), 1);
  ctx.translate(-fx, 0);
  for (const [leg, turn, lifted] of [['left', -closing, -Math.cos(step)], ['right', closing, Math.cos(step)]] as const) {
    withLimb(ctx, hip, hip, turn, Math.PI / 2, 1 - .16 * Math.max(0, lifted), () => place(ctx, art, PIECES[`${name}_${leg}`]));
  }
  hinged(ctx, art, PIECES[name], hip, .06 * Math.cos(step) + .035 * sway(t, .09, fx), 0, -.6 * Math.cos(step) ** 2);
  ctx.restore();
}

// ---------------------------------------------------------------- the rest of the garden

/** The washing on its line, from the back: pixels of the painting its hem gives to the wind, and seconds it is behind it. */
const WASHING = [['towel', 2.6, .5], ['sheet', 4.2, .9], ['blue_shirt', 3.2, .35], ['pink_shirt', 3.6, .6], ['white_shirt', 2.8, .2]] as const;
/** Rows of the sheet a cloth is drawn by: each leans a little more than the one above. */
const ROWS = 32;

/** A cloth held by its upper edge: the wind runs down it, and the hem comes last. */
function drawCloth(ctx: CanvasRenderingContext2D, art: Sheet, piece: Piece | undefined, t: number, gives: number, late: number): void {
  if (!piece) return;
  const [sx, sy, w, h, left, top, fine = 1] = piece;
  const blown = (row: number): number => gives * (row / h) ** 1.4 * (windOn([left, top], t, late + .7 * row / h) + .12 * sway(t - .5 * row / h, .8, left));
  for (let row = 0; row < h; row += ROWS) {
    const rows = Math.min(ROWS, h - row), y = top + row / fine, here = blown(row), slant = (blown(row + rows) - here) * fine / rows;
    ctx.save();
    ctx.transform(1, 0, slant, 1, here - slant * y, 0);
    ctx.drawImage(art.img, sx, sy + row, w, rows, left, y, w / fine, rows / fine);
    ctx.restore();
  }
}

/** The bough of the apple tree on the sky, and the sprays lower in it: where each holds in the painting, radians it gives to the wind, and seconds it is behind it. */
const LEAVES = [
  ['bough', [488, 122], .028, .3], ['spray_1', [503, 163], .05, .5], ['spray_2', [531, 183], -.06, .2], ['spray_3', [545, 181], .045, .7],
  ['spray_4', [588, 178], -.07, .4], ['spray_5', [553, 207], -.05, .8], ['spray_6', [583, 228], -.08, .1],
] as const;
const STEMS: readonly Stem[] = LEAVES.map(([name, root, lean, late]) => ({ piece: PIECES[name]!, root, lean, late }));

/** Draws what was grown behind him and behind all that stirs, in the painting's own pixels. */
export function drawGrownBack(ctx: CanvasRenderingContext2D, art: Sheet): void {
  for (const patch of [PIECES.garden, PIECES.sky, PIECES.field, PIECES.hedge]) place(ctx, art, patch);
}

/** Draws what stirs in the garden. */
export function drawWicketGarden(ctx: CanvasRenderingContext2D, art: Sheet, t: number, crossing: Crossing): void {
  drawStems(ctx, art, STEMS, t);
  drawRoamer(ctx, art, 'dark', strolling('dark', t), t);
  // The mist lies beyond the two who are nearer.
  if (PIECES.mist) drawMist(ctx, art, PIECES.mist, t, 80, 2, 34);
  drawRoamer(ctx, art, 'brown', crossingAt(crossing), t);
  drawRoamer(ctx, art, 'pale', strolling('pale', t), t);
  for (const [name, gives, late] of WASHING) drawCloth(ctx, art, PIECES[name], t, gives, late);
  if (PIECES.lamplight) drawGlow(ctx, art, PIECES.lamplight, t, 3, 0, .5);
}

// ---------------------------------------------------------------- what he does

/** What a page tells about him. He does it once, when the page has settled; then he waits. */
export type WicketPage = 'sees the lamp' | 'sees the curtain' | 'hears them' | 'waits' | 'holds the latch' | 'is left';

/** A value that goes from mark to mark, easing into each. Two alike in a row are a rest. */
type Marks = readonly (readonly [second: number, value: number])[];
type Act = Partial<Readonly<Record<keyof Pose, Marks>>> & {
  /** When he waves, and how far his forearm goes to each side, in radians. */
  readonly waves?: readonly [second: number, wide: number];
  /** When he has done what the page tells. */
  readonly done: number;
};

function at(marks: Marks, t: number): number {
  let [from, held] = marks[0]!;
  for (const [to, value] of marks) {
    if (t < to) return mix(held, value, smoothstep(from, to, t));
    [from, held] = [to, value];
  }
  return held;
}

const ACTS: Readonly<Record<WicketPage, Act>> = {
  // Bent over the latch, he lifts his eyes, then his chin, and his hand once he is sure.
  'sees the lamp': {
    down: [[.95, 24], [1.2, 13], [1.38, 13], [1.85, 0]],
    sink: [[1.15, 2.8], [1.95, -.6], [2.5, 0], [5.8, 0], [6.15, 1.5], [7, .6]],
    bend: [[1.1, .032], [1.9, -.008], [2.5, 0], [5.8, 0], [6.3, .012]],
    hope: [[1.5, 0], [1.85, 1], [5.5, 1], [6.4, 0]],
    lean: [[2, 0], [2.3, -.9], [3, .6], [5.1, .6], [6.2, 0]],
    arm: [[2.2, 0], [2.95, 1], [5.15, 1], [6.05, 0]],
    waves: [3, .26],
    done: 6.6,
  },
  // A curtain is less than a lamp: he stops, listens, and it takes him a moment to look up.
  'sees the curtain': {
    down: [[1.9, 24], [2.2, 14], [2.7, 14], [3.3, 0]],
    sink: [[.1, 2.8], [.45, 3.8], [.8, 2.6], [1.1, 2.8], [2.3, 2.8], [3.3, -.6], [3.9, 0], [7.2, 0], [7.6, 1.5], [8.5, .6]],
    bend: [[2.1, .032], [3.3, -.008], [3.9, 0], [7.2, 0], [7.7, .012]],
    hope: [[3, 0], [3.4, 1], [7, 1], [7.9, 0]],
    lean: [[3.5, 0], [3.8, -.9], [4.5, .6], [6.5, .6], [7.6, 0]],
    arm: [[3.7, 0], [4.5, 1], [6.6, 1], [7.5, 0]],
    waves: [4.5, .24],
    done: 8,
  },
  'hears them': {
    aside: [[.5, 0], [.85, 30], [2.3, 30], [2.7, 0]],
    lean: [[.5, 0], [1, -1.1], [2.3, -1.1], [3, 0]],
    bend: [[.5, 0], [1, -.014], [2.3, -.014], [2.9, 0]],
    arm: [[0, 0]],
    done: 9,
  },
  'waits': {
    hope: [[.8, 0], [1.2, 1], [4, 1], [4.8, 0]],
    arm: [[.35, 0], [1.1, 1]],
    wave: [[3.1, 0], [6.5, .08]],
    waves: [1.3, .15],
    done: 5,
  },
  'holds the latch': {
    hope: [[.5, 0], [.9, 1]],
    lean: [[.5, 0], [1.4, 1.2]],
    down: [[3, 0], [3.6, 8], [4.4, 8], [5, 0]],
    arm: [[0, 0]],
    done: 6,
  },
  'is left': {
    hope: [[1.8, 1], [2.6, 0]],
    down: [[2.3, 0], [3.8, 20]],
    sink: [[2.5, 0], [4.2, 3]],
    bend: [[2.5, 0], [4.2, .03]],
    arm: [[0, 0]],
    done: 60,
  },
};

/** Seconds three strokes of his hand take. */
const STROKES = 1.8;

/** His forearm, `since` seconds into a wave: three strokes, each wearier than the last. */
function strokes(since: number, wide: number): number {
  const through = since / STROKES;
  const force = smoothstep(0, .1, through) * (1 - smoothstep(.82, 1.08, through)) * (1 - .45 * clamp01(through));
  return wide * force * (.16 + Math.sin(Math.PI * 2 * 3 * through));
}

/** Seconds his hand comes late on his arm, and how much of the way it is left behind at each turn. */
const LATE = .1, TRAILS = .85;

/** -1 to 1: the foot he stands on. He changes it now and then, and not by the clock. */
function weight(t: number): number {
  const nth = Math.floor(t / 5), on = (n: number): number => 2 * hash2(n, 5, 61) - 1;
  const moves = .5 + 2.5 * hash2(nth, 5, 62);
  return mix(on(nth - 1), on(nth), smoothstep(moves, moves + 1.3, t - nth * 5));
}

/** What he does when there is nothing to do: a look over his shoulder, or down at the latch. With his hand up, he waves again instead. */
function idling(t: number, handUp: boolean): Pick<Pose, 'down' | 'aside' | 'wave'> {
  const nth = Math.floor(t / 8), since = t - nth * 8 - 3 * hash2(nth, 9, 63), lasts = 1.2 + .9 * hash2(nth, 9, 64);
  const looks = smoothstep(0, .35, since) * (1 - smoothstep(lasts, lasts + .45, since));
  if (hash2(nth, 9, 65) < .6) return { aside: 30 * looks, down: 0, wave: 0 };
  return handUp ? { aside: 0, down: 0, wave: strokes(since, .12) } : { aside: 0, down: 14 * looks, wave: 0 };
}

/** His pose `since` seconds into a page, at the second `t` of the night. */
export function poseOn(page: WicketPage, since: number, t = since): Pose {
  const { waves, done, ...marks } = ACTS[page];
  const pose: { -readonly [part in keyof Pose]: number } = { ...PAINTED };
  for (const part of PARTS) if (marks[part]) pose[part] = at(marks[part], since);
  const idle = (s: number) => (s > done ? idling(s - done, pose.arm > .5) : { down: 0, aside: 0, wave: 0 });
  const waving = (s: number): number => (waves ? strokes(s - waves[0], waves[1]) : 0) + idle(s).wave;
  // Radians his forearm is from where it was painted: the hand follows what it did a moment ago.
  const forearm = (s: number): number => waving(s) + (marks.arm ? 2 * MEETS_HIGH * (1 - at(marks.arm, s)) : 0);
  const { down, aside } = idle(since);
  pose.wave += waving(since);
  pose.hand = Math.max(-.35, Math.min(.35, TRAILS * (forearm(since - LATE) - forearm(since))));
  pose.down += down;
  pose.aside += aside;
  pose.lean += 1.2 * weight(t);
  pose.chest = breath(t, BREATH);
  pose.lids = blink(t, 3);
  return pose;
}

/** Ducked: his head between his shoulders, both hands on the gate, and not a breath. */
const DUCKED: Pose = { ...PAINTED, arm: 0, down: 30, sink: 5.5, bend: .035, chest: .2, lids: 1 };
/** Seconds after the brown one has set out: it comes behind him, then it has gone, and he breathes again. */
const COMES = 2.3, GONE = 7, BREATHES = 7.5;

/** 0 to 1: how low he keeps. He goes down at once, and comes up when he is sure. */
export const hiding = ({ nth, since }: Crossing): number =>
  (nth ? smoothstep(COMES, COMES + .45, since) * (1 - smoothstep(GONE, GONE + 1.1, since)) : 0);

// ---------------------------------------------------------------- his breath in the cold

/** Seconds from one breath to the next, and from the start of one until he lets it go. */
const BREATH = 3.9, LETS_GO = .44 * BREATH;
/** Seconds it is seen, and where his mouth is in the painting. */
const SEEN = 2.2, MOUTH: Pivot = [713, 287];

/** What he breathes out, `since` seconds after it left him: it opens from his mouth, rises and is gone. */
function drawVapour(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose, since: number, size: number): void {
  const at = since / SEEN;
  if (at <= 0 || at >= 1) return;
  const [x, y] = carried(pose, MOUTH), opens = mix(.25, 1, 1 - (1 - at) ** 2) * size;
  ctx.save();
  ctx.globalAlpha *= .8 * smoothstep(0, .12, at) * (1 - smoothstep(.15, 1, at));
  ctx.translate(x + pose.aside * .1 + 5 * at, y + pose.down * .2 - 3 * at);
  ctx.rotate(-.35 * at);
  ctx.scale(opens, opens);
  ctx.translate(-MOUTH[0], -MOUTH[1]);
  place(ctx, art, PIECES.breath);
  ctx.restore();
}

/** His breath: none while he hides, then all of it at once. What he let go before stays where he stood: `free` is his pose if nobody passed. */
export function drawBreath(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose, free: Pose, t: number, crossing: Crossing): void {
  const since = t - Math.floor(t / BREATH) * BREATH - LETS_GO;
  if (!hiding({ ...crossing, since: crossing.since - since })) drawVapour(ctx, art, free, since, 1);
  if (crossing.nth) drawVapour(ctx, art, pose, crossing.since - BREATHES, 1.5);
}

// ---------------------------------------------------------------- in his page

/** The parts of the painting that are laid over it, in its pixels: what was grown back, what stirs, and him. Left, top, width, height. */
export const GROWN = [488, 76, 492, 394] as const, GARDEN = [488, 76, 614, 196] as const, AROUND = [604, 244, 168, 226] as const;
const WIDE = 1280, HIGH = 540;
/** How much finer than the painting a canvas is where something moves: between two pixels of the painting it would be a blur. */
const FINER = 2;
/** Seconds between two pictures of the garden, where nothing is quick, and of him while he only breathes. */
const EVERY = 1 / 24;
/** How far each part of him goes before he is drawn again sooner than that: about a sixth of a pixel of the painting. */
const SLIGHT: Pose = { down: .3, aside: .4, hope: .05, lids: .1, arm: .002, wave: .003, hand: .008, lean: .15, sink: .15, bend: .0015, chest: .15 };
/** Seconds he takes from what he was doing on one page to the next, and to the pose of the painting when his outline lights up. */
const TURNS_TO = .7, RESTS = .35;
/** Seconds a page is still too dark to see how he stands. */
const UNSEEN = .25;
/** Seconds into a page before somebody crosses behind him, where the page has time for it. */
const SETS_OUT: Partial<Readonly<Record<WicketPage, number>>> = { 'sees the lamp': 12, 'sees the curtain': 13, 'hears them': .8 };

function laidOver([x, y, w, h]: readonly [number, number, number, number], finer = 1) {
  const canvas = document.createElement('canvas');
  canvas.className = 'wicket-life';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas, { width: w * finer, height: h * finer });
  Object.assign(canvas.style, { left: `${x / WIDE * 100}%`, top: `${y / HIGH * 100}%`, width: `${w / WIDE * 100}%`, height: `${h / HIGH * 100}%` });
  const draw = (paint?: (ctx: CanvasRenderingContext2D) => void): void => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!paint) return;
    ctx.save();
    ctx.scale(finer, finer);
    ctx.translate(-x, -y);
    paint(ctx);
    ctx.restore();
  };
  return { canvas, draw };
}

/** Whether a painting stands enlarged: its page holds it so, or somebody has leant in on a thing of it. */
const standsEnlarged = (painting: HTMLElement): boolean => painting.style.transform !== '' && !painting.getAnimations().length;

/** The man and his garden, laid on the painting of one page after another: what he was doing goes on from page to page. */
export function manAtWicket() {
  const grown = laidOver(GROWN), garden = laidOver(GARDEN, FINER), man = laidOver(AROUND, FINER);
  const over = document.createElement('div');
  over.className = 'wicket-over';
  const art = new Image();
  art.src = wicketSheet;
  let image: HTMLImageElement | null = null, outline: Element | null = null;
  let t = 0, page: WicketPage = 'waits', opened = 0, rest = 0, moving = false, close = false;
  // What he does when nobody passes and his outline is not lit, now and as the page opened, and how he was drawn last.
  let does: Pose | undefined, did = PAINTED, drawn = PAINTED;
  let crossing = { nth: 0, at: -Infinity }, sets = Infinity, stirs = 0;

  /**
   * Lays him on a painting, under the light of the window. One that stands enlarged is drawn sharp only while there is
   * no canvas in it: he then lies over it, enlarged alike, and over that light too, which does not reach him.
   */
  const layOn = (painted: HTMLImageElement): void => {
    const painting = painted.parentElement!, { transform, transformOrigin } = painting.style;
    const canvases = [grown.canvas, garden.canvas, man.canvas];
    over.remove();
    if (!standsEnlarged(painting)) {
      painted.after(...canvases);
      return;
    }
    Object.assign(over.style, { transform, transformOrigin });
    over.append(...canvases);
    painting.after(over);
  };

  /** From what he was doing to what this page tells. */
  const begins = (told: WicketPage): void => {
    [page, opened, close] = [told, t, false];
    did = does ?? poseOn(told, 0, t);
    sets = Math.max(t + (SETS_OUT[told] ?? Infinity), crossing.at + APART);
  };

  const live = (seconds: number, dt: number): void => {
    t = seconds;
    const painting = image!.parentElement!;
    if (standsEnlarged(painting) !== over.isConnected) layOn(image!);
    if (calmMotion() || !art.complete || !art.naturalWidth) {
      // Until the pieces have come he is the man of the painting. Once he has been seen so, he goes on from there.
      if (t - opened > UNSEEN) does = PAINTED;
      for (const part of [grown, garden, man]) part.draw();
      return;
    }
    if (!moving) {
      begins(page);
      grown.draw(ctx => drawGrownBack(ctx, { img: art }));
    }
    moving = true;
    // Looked at closely, on the page where he waits, he is seen to duck.
    if (close !== painting.classList.contains('is-close')) {
      close = !close;
      sets = close ? Math.max(t + .5, crossing.at + APART) : Infinity;
    }
    if (t >= sets) {
      crossing = { nth: crossing.nth + 1, at: sets };
      sets += 24 + 9 * hash2(crossing.nth, 7, 83);
    }
    const now = { nth: crossing.nth, since: t - crossing.at };
    const lit = outline !== null && !close && Number(getComputedStyle(outline).strokeOpacity) > .04;
    rest = clamp01(rest + (lit ? dt : -dt) / RESTS);
    const free = between(did, poseOn(page, t - opened, t), smoothstep(0, TURNS_TO, t - opened));
    does = free;
    const pose = between(between(free, DUCKED, hiding(now)), { ...PAINTED, lids: free.lids, chest: free.chest * .5 }, smoothstep(0, 1, rest));
    const stirred = t >= stirs;
    if (stirred) {
      stirs = t + EVERY;
      garden.draw(ctx => drawWicketGarden(ctx, { img: art }, t, now));
    }
    if (!stirred && PARTS.every(part => Math.abs(pose[part] - drawn[part]) < SLIGHT[part])) return;
    drawn = pose;
    man.draw(ctx => {
      drawWicketMan(ctx, { img: art }, pose);
      drawBreath(ctx, { img: art }, pose, free, t, now);
    });
  };

  return {
    /** Puts him on the page just painted. He is never out of the game's page between two of them, so he does not stop. */
    stand(painted: HTMLImageElement, told: WicketPage): void {
      if (calmMotion()) return;
      const first = !image;
      image = painted;
      outline = painted.parentElement!.querySelector('.room-shape');
      layOn(painted);
      begins(told);
      if (first) animate(man.canvas, live);
    },
  };
}
