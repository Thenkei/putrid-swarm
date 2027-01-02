// Hugo breathes out his smoke, and the set goes on behind it: the one shot of the opening that is on him. The pieces are
// cut by tools/intro-smoke.py and laid in pixels of plate_smoke, as is every place named here. Each second of the shot is
// one picture: nothing keeps a clock, and nothing comes round again before the smoke has closed over him.

import { sprite, type Sprite } from '../engine/assets';
import { lidsDown, sway } from './alive';
import { DEGREE, hinged, place, type Pieces, type Pivot, type Sheet } from './cutout';
import LAYOUT from './intro-smoke.json';
import { waver } from './lighting';
import { TV } from './newscast';
import { clamp01, smoothstep } from './noise';

export const SMOKE_ART = ['plate_smoke', 'intro_smoke'] as const;

const PIECES = LAYOUT.pieces as unknown as Pieces;
/** Where the pieces that are the painting itself lie once they are cut out of it. Each has its mask, by the same name, in the sheet. */
const CUT = LAYOUT.cut as unknown as Pieces;

/** What is on behind him: the picture of the bulletin, and what it throws on the room. */
export interface SetOn {
  readonly picture: CanvasImageSource;
  readonly color: readonly [number, number, number];
  readonly level: number;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A line given by a few of its points, x then the values there, read at `x`. */
function along(x: number, points: readonly (readonly number[])[], value = 1): number {
  const next = points.findIndex(point => point[0]! > x);
  if (next === 0) return points[0]![value]!;
  const to = points[next], from = points[next - 1] ?? points.at(-1)!;
  return to ? mix(from[value]!, to[value]!, (x - from[0]!) / (to[0]! - from[0]!)) : from[value]!;
}

// ───────────────────────────── What he does ─────────────────────────────

/**
 * 0 to 1: how much leaves his lips, in seconds of the shot. What he was blowing out at the cut runs down to a thread while
 * the ember still crackles in the recording; he holds the rest, and lets go of it on the sigh that is heard.
 */
export function breathAt(t: number): number {
  const first = (1 - .3 * smoothstep(0, 1.1, t)) * (1 - .62 * smoothstep(1, 1.65, t));
  const sigh = smoothstep(1.98, 2.32, t);
  return mix(first, 1, sigh) * (1 - smoothstep(2.5, 3.5, t));
}

/** How far the cloud has been carried, in units of its own drift: it never stops, and each breath pushes it. 0 is where it was painted. */
const carried = (t: number): number => 1.1 * t + smoothstep(-.6, 1.5, t) + 1.4 * smoothstep(2.05, 3.6, t) - 2.26;

export interface Pose {
  /** 0 as he was painted, half shut already, to 1 shut. */
  readonly lids: number;
  /** 0 where he was looking, 1 at the set. */
  readonly look: number;
  /** -1 lifted to 1 drawn down. */
  readonly brows: number;
  /** 0 lips closed to 1 as far as his jaw goes. */
  readonly jaw: number;
  /** Degrees his head is turned on his neck: less than 0 is back, against the armchair. */
  readonly tip: number;
  /** Pixels his shoulders are down. */
  readonly sink: number;
  /** 1 as it comes away from his mouth, 0 where it was painted. */
  readonly arm: number;
}

export function hugoAt(t: number): Pose {
  const breathless = smoothstep(1.35, 2, t) * (1 - smoothstep(2.05, 2.5, t));
  const gone = smoothstep(2.02, 2.95, t);
  const look = smoothstep(.42, .56, t) * (1 - smoothstep(1.52, 1.7, t));
  // His eyes half shut as they come away, as eyes do; then, on the sigh, they close, and take their time to open.
  const closed = smoothstep(1.95, 2.5, t) * (1 - .88 * smoothstep(3.05, 3.8, t));
  return {
    look,
    lids: Math.max(.45 * lidsDown(t - 1.6), closed),
    brows: .8 * look - smoothstep(2.1, 2.55, t) * (1 - .6 * smoothstep(3.1, 3.9, t)),
    jaw: Math.max(.34 * (1 - smoothstep(1, 1.6, t)), smoothstep(1.95, 2.25, t) * (1 - .8 * smoothstep(2.55, 3.4, t))),
    tip: .5 * (1 - smoothstep(0, 1, t)) + .25 * breathless - .95 * gone + .06 * sway(t, .21, 4),
    sink: -1.4 * (1 - smoothstep(0, 1.4, t)) - 1.3 * breathless + 3.2 * gone,
    arm: 1 - smoothstep(0, .85, t) - .05 * Math.sin(Math.PI * clamp01((t - .7) / .6)),
  };
}

// ───────────────────────────── The pieces ─────────────────────────────

/** A canvas nobody sees, where a piece is put together before it is drawn. */
function bench(w: number, h: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d');
}

interface Parts {
  readonly art: Sprite;
  /** The painting, and behind what moves over it, what was there. */
  readonly room: Sheet;
  /** What is cut out of the painting itself. */
  readonly cut: Sheet;
  /** The strip that the breath is unrolled from. */
  readonly strip: Sheet;
  readonly breath: CanvasRenderingContext2D;
  readonly thread: CanvasRenderingContext2D;
}

/** These go over what was grown behind the breath and the arm: they are cut out of the room, and not out of the painting. */
const HIS = new Set(['head', 'chest', 'lockFront', 'lockBack']);

function cutOut(cut: CanvasRenderingContext2D, from: CanvasImageSource, art: Sheet, name: string): void {
  const [x, y, w, h, left, top] = CUT[name]!;
  cut.save();
  cut.beginPath();
  cut.rect(x, y, w, h);
  cut.clip();
  cut.drawImage(from, left, top, w, h, x, y, w, h);
  cut.globalCompositeOperation = 'destination-in';
  cut.translate(x - left, y - top);
  place(cut, art, PIECES[name]);
  cut.restore();
}

/** Where the strip is `high` pixels high, on the canvas that has it at its own height, then at half of it, and half again. */
const rowOf = (high: number): number => 2 * (PIECES.breath![3] - high);
const LEAST_HIGH = 9;

/**
 * The strip of breath at each of its heights: at his lips it is drawn a twentieth as high. Of a picture, the browser makes
 * every part smaller by itself, but it keeps them all, and there would be hundreds more each second.
 */
function atEveryHeight(art: Sheet): CanvasRenderingContext2D | null {
  const [sx, sy, w, h] = PIECES.breath!;
  const strip = bench(w, 2 * h);
  strip?.drawImage(art.img, sx, sy, w, h, 0, 0, w, h);
  for (let high = h; high > LEAST_HIGH; high /= 2) strip?.drawImage(strip.canvas, 0, rowOf(high), w, high, 0, rowOf(high / 2), w, high / 2);
  return strip;
}

function takenApart(): Parts | null {
  const [plate, art] = SMOKE_ART.map(key => sprite(key));
  if (!plate || !art) return null;
  const [cutWide = 1, cutHigh = 1] = LAYOUT.cutSize;
  const room = bench(plate.w, plate.h), cut = bench(cutWide, cutHigh);
  const strip = atEveryHeight(art), breath = bench(FLOW.right - FLOW.left, FLOW.bottom - FLOW.top), thread = bench(150, 190);
  if (!room || !cut || !strip || !breath || !thread) return null;
  room.drawImage(plate.img, 0, 0, plate.w, plate.h);
  for (const grown of ['wall', 'tips', 'haze', 'underArm']) place(room, art, PIECES[grown]);
  for (const name of Object.keys(CUT)) cutOut(cut, HIS.has(name) ? room.canvas : plate.img, art, name);
  return { art, room: { img: room.canvas }, cut: { img: cut.canvas }, strip: { img: strip.canvas }, breath, thread };
}

// ───────────────────────────── The set ─────────────────────────────

const [SCREEN_LEFT = 0, SCREEN_FOOT = 0, SCREEN_WIDE = 0] = LAYOUT.screen;

/** The bulletin on the glass, the smoke that hangs before it, and as much of that smoke again, sliding over. */
function drawSet(ctx: CanvasRenderingContext2D, { art }: Parts, set: SetOn, t: number): void {
  const high = SCREEN_WIDE * TV.h / TV.w;
  ctx.drawImage(set.picture, SCREEN_LEFT, SCREEN_FOOT - high, SCREEN_WIDE, high);
  place(ctx, art, PIECES.pane);
  place(ctx, art, PIECES.veil, 1.3 * carried(t) + 2 * sway(t, .17, 2), -.7 * carried(t));
}

/** A pool of light with no edge, laid over what is there as light. */
function drawLight(ctx: CanvasRenderingContext2D, [x, y]: Pivot, reach: number, color: readonly number[], strength: number): void {
  const light = ctx.createRadialGradient(x, y, 1, x, y, reach);
  light.addColorStop(0, `rgba(${color.join(', ')}, ${strength.toFixed(3)})`);
  light.addColorStop(1, `rgba(${color.join(', ')}, 0)`);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = light;
  ctx.fillRect(x - reach, y - reach, reach * 2, reach * 2);
  ctx.restore();
}

// ───────────────────────────── The smoke ─────────────────────────────

/** Where the smoke leaves him. */
const MOUTH: Pivot = [467, 262];

/** How each billow goes while the cloud is carried by 1: pixels across and down, degrees, and its share of growth. The farther from his lips, the slower. */
const BILLOWS: Readonly<Record<string, readonly [dx: number, dy: number, turn: number, grows: number]>> = {
  billowH: [4, -7, 1, .01], billowG: [5, -9, -1.6, .016], billowE: [6, -9, -1.4, .016], billowC: [7, -9, -1.8, .018], billowF: [8, -6, -1.2, .014],
  billowI: [7, -5, 1.2, .012], billowK: [6, -5, -1.2, .014], billowL: [8, -4, -1.5, .016], billowM: [4, -6, .8, .01], billowN: [6, -6, 1.5, .014],
  billowJ: [9, -5, -1.8, .018], billowD: [11, -7, -2.2, .022], billowB: [13, -6, -1.6, .022], billowA: [18, -6, -2, .03],
};

function drawCloud(ctx: CanvasRenderingContext2D, { cut }: Parts, t: number): void {
  const far = carried(t);
  const grown = 1 + .009 * far;
  ctx.save();
  ctx.translate(MOUTH[0] + 5 * far, MOUTH[1] - 4 * far);
  ctx.scale(grown, grown);
  place(ctx, cut, CUT.cloud, -MOUTH[0], -MOUTH[1]);
  ctx.restore();
  for (const [name, [dx, dy, turn, grows]] of Object.entries(BILLOWS)) {
    const [, , w, h, left, top] = CUT[name]!;
    const x = left + w / 2, y = top + h / 2;
    ctx.save();
    ctx.translate(x + dx * far, y + dy * far);
    ctx.rotate(turn * far * DEGREE);
    ctx.scale(1 + grows * far, 1 + grows * far);
    place(ctx, cut, CUT[name], -x, -y);
    ctx.restore();
  }
}

/** The breath as it was painted: where its middle is and half its height, from his lips to where the cloud takes it. */
const CONE = LAYOUT.cone;
/** How it goes, as the strip it is unrolled on was made: pixels a second at his lips, how far from them it is half as fast, columns to a second. */
const { speed: SPEED, slack: SLACK, stretch: STRETCH, beyond: BEYOND, length: LENGTH } = LAYOUT.flow;
/** The box it is put together in. */
const FLOW = { left: CONE[0]![0]!, right: CONE.at(-1)![0]!, top: 150, bottom: 362 } as const;

/** Seconds the smoke has taken to come `far` pixels from his lips. */
const sinceLips = (far: number): number => (far + far * far / (2 * SLACK)) / SPEED;

/** What he blows drives what he blew before: farther out, a stronger breath is seen in this share of the time the smoke takes. */
const PUSH = .4;

/**
 * What leaves his lips: a strip of his own smoke that runs out of them, slower and wider as it goes, and in gusts. It is as
 * thick as he is blowing, so that a breath begins and ends in a thread.
 */
function drawBreath(ctx: CanvasRenderingContext2D, { strip, breath }: Parts, t: number): void {
  const { left, right, top, bottom } = FLOW;
  breath.clearRect(0, 0, right - left, bottom - top);
  for (let far = 0; far < right - left; far++) {
    const since = sinceLips(far), at = left + far + .5;
    const blown = breathAt(t - since * PUSH);
    breath.globalAlpha = smoothstep(.02, .45, blown) * smoothstep(-2, 9, far) * smoothstep(right, right - 56, at);
    if (breath.globalAlpha === 0) continue;
    const gusts = 1 + .1 * Math.sin((t - since) * 7.1) + .06 * Math.sin((t - since) * 12.7 + 5.2);
    const half = along(at, CONE, 2) * BEYOND * (.08 + .92 * blown ** .9) * gusts;
    // It wavers as it slows down.
    const middle = along(at, CONE) + .016 * far * Math.sin(far / 27 - t * 4.1);
    const from = (since - t) * STRETCH, to = (sinceLips(far + 1) - t) * STRETCH;
    let high = PIECES.breath![3];
    while (high > LEAST_HIGH && high / 2 >= half * 2) high /= 2;
    breath.drawImage(strip.img, from - LENGTH * Math.floor(from / LENGTH), rowOf(high), to - from, high, far, middle - half - top, 1, half * 2);
  }
  ctx.drawImage(breath.canvas, left, top);
}

/** A thread of smoke, row by row: `bend` says how far each is from where it was painted, by its height over the foot of the thread. */
function drawThread(ctx: CanvasRenderingContext2D, { art, thread }: Parts, name: string, bend: (up: number) => readonly [dx: number, dy: number]): void {
  const [sx, sy, w, h, left, top] = PIECES[name]!;
  const ROW = 2, MARGIN = 12;
  thread.clearRect(0, 0, thread.canvas.width, thread.canvas.height);
  for (let y = 0; y < h; y += ROW) {
    const [dx, dy] = bend(h - y);
    const from = Math.min(h - ROW, Math.max(0, y - dy));
    thread.drawImage(art.img, sx, sy + from, w, ROW, MARGIN + dx, y, w, ROW);
  }
  ctx.drawImage(thread.canvas, left - MARGIN, top);
}

/** Smoke that rises by itself: waves that climb it, wider and wider, and never the same two together. */
const wavering = (up: number, t: number, wide: number, seed: number): number =>
  wide * (Math.sin(up / 17 - t * 2.9 + seed) + .55 * Math.sin(up / 9.5 - t * 4.3 + seed * 2.3)) / 1.55;

// ───────────────────────────── Hugo ─────────────────────────────

/** The top of his neck, his elbow on the arm of the chair, and below what height his chest does not move. */
const NAPE: Pivot = [305, 322], ELBOW: Pivot = [750, 790], BELT = 590;
const LIDS = 7, LOOKS = 3, JAWS = 3;

/** One part of his face between two of its states, the next one coming in over the last. */
function drawState(ctx: CanvasRenderingContext2D, art: Sheet, part: string, at: number): void {
  const last = Math.floor(at), on = at - last;
  if (last > 0) place(ctx, art, PIECES[part + last]);
  if (on < .01) return;
  ctx.globalAlpha = on;
  place(ctx, art, PIECES[part + (last + 1)]);
  ctx.globalAlpha = 1;
}

function drawFace(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose): void {
  if (pose.brows < 0) drawState(ctx, art, 'browsUp', -pose.brows * 2);
  else drawState(ctx, art, 'browsDown', pose.brows * .99);
  for (const eye of ['near', 'far']) {
    if (pose.look > 0) drawState(ctx, art, eye + 'Look', pose.look * LOOKS);
    drawState(ctx, art, eye + 'Lid', pose.lids * LIDS);
  }
  drawState(ctx, art, 'jaw', pose.jaw * JAWS);
}

function drawHugo(ctx: CanvasRenderingContext2D, { art, cut }: Parts, t: number, set: SetOn): void {
  const pose = hugoAt(t);
  ctx.save();
  ctx.translate(0, BELT);
  ctx.scale(1, 1 - pose.sink / (BELT - 360));
  place(ctx, cut, CUT.chest, 0, -BELT);
  ctx.restore();

  ctx.save();
  ctx.translate(NAPE[0], NAPE[1] + pose.sink * 1.1);
  ctx.rotate(pose.tip * DEGREE);
  ctx.translate(-NAPE[0], -NAPE[1]);
  place(ctx, cut, CUT.head);
  // What hangs free comes after his head, and goes a little past it.
  const late = (hugoAt(t - .22).tip - pose.tip) * DEGREE;
  hinged(ctx, cut, CUT.lockFront, [486, 128], late * 2.2 + .006 * sway(t, .31, 7));
  hinged(ctx, cut, CUT.lockBack, [276, 190], late * 1.6 + .004 * sway(t, .27, 3));
  drawFace(ctx, art, pose);
  drawLight(ctx, [494, 226], 58, set.color, .13 * set.level);
  ctx.restore();
}

/** The crackles of the recording: when the ember is fanned. */
const CRACKLES = [.02, .2, .46, .98, 1.28] as const;
const EMBER: Pivot = [521, 383];

/** The ash that the crackle at one second lets go of: when each flake leaves, how far aside it drifts in a second, and its size. */
const ASH = [[.99, -7, 1.7], [1.05, 4, 1.1], [1.3, -3, 1.3]] as const;
const ASH_SECONDS = 1.5;

/** It weighs nothing: it falls no faster than it did at first, and turns over as it goes. */
function drawAsh(ctx: CanvasRenderingContext2D, t: number): void {
  ctx.save();
  ctx.fillStyle = 'rgb(186, 176, 164)';
  ASH.forEach(([leaves, drift, size], i) => {
    const age = t - leaves;
    if (age <= 0 || age >= ASH_SECONDS) return;
    const x = EMBER[0] - 4 + i * 3 + drift * age + 2.4 * Math.sin(age * 5.2 + i * 2);
    const y = EMBER[1] + 8 + 58 * (age - .2 * (1 - Math.exp(-age / .2)));
    const edgeOn = .35 + .3 * Math.abs(Math.sin(age * 6 + i));
    ctx.globalAlpha = .85 * (1 - smoothstep(.7, ASH_SECONDS, age));
    ctx.beginPath();
    ctx.ellipse(x, y, size, size * edgeOn, age * 2.4 + i, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

function drawArm(ctx: CanvasRenderingContext2D, parts: Parts, t: number): void {
  const pose = hugoAt(t);
  const nearer = 1 + .03 * pose.arm, turn = -.35 * pose.arm * DEGREE;
  const dy = .3 * pose.sink;
  ctx.save();
  ctx.translate(ELBOW[0], ELBOW[1] + dy);
  ctx.rotate(turn);
  ctx.scale(nearer, nearer);
  ctx.translate(-ELBOW[0], -ELBOW[1]);
  place(ctx, parts.cut, CUT.arm);
  const fanned = CRACKLES.reduce((sum, at) => sum + (t < at ? 0 : Math.exp(-(t - at) * 6)), 0);
  drawLight(ctx, EMBER, 13, [255, 148, 62], .16 + .1 * waver(t, 5) + .42 * Math.min(1, fanned));
  ctx.restore();
  drawAsh(ctx, t);
  // Its smoke is left a little behind by the hand.
  const across = (EMBER[0] - ELBOW[0]) * (nearer - 1), down = (EMBER[1] - ELBOW[1]) * (nearer - 1) + dy;
  drawThread(ctx, parts, 'thread', up => {
    const held = (1 - clamp01(up / 90)) ** 1.5;
    return [across * held + wavering(up, t, 4.5 * smoothstep(6, 80, up), 1), down * held];
  });
}

// ───────────────────────────── The room ─────────────────────────────

/** Each leaf on its stalk: how far it stirs, in radians, and how often. Nobody is moving but him, and the air he moved comes late. */
const LEAVES: readonly (readonly [name: string, stalk: Pivot, stirs: number, rate: number])[] = [
  ['leafLow', [243, 64], .02, .23], ['leafMiddle', [207, 121], .016, .19], ['leafHigh', [106, 87], .013, .16],
];

function drawRoom(ctx: CanvasRenderingContext2D, parts: Parts, t: number): void {
  LEAVES.forEach(([name, stalk, stirs, rate], i) => hinged(ctx, parts.cut, CUT[name], stalk, stirs * sway(t, rate, i + 2)));
  drawThread(ctx, parts, 'ashThread', up => [wavering(up, t, 5 * smoothstep(4, 120, up), 4), 0]);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .02 + .09 * waver(t * .6, 9);
  place(ctx, parts.art, PIECES.lamp);
  ctx.restore();
}

/** The shot, for as long as he is on screen. */
export class Exhale {
  private parts: Parts | null = null;

  /** The picture `t` seconds after the cut, in pixels of the painting. False when a piece of it is missing: nothing was drawn. */
  draw(ctx: CanvasRenderingContext2D, t: number, set: SetOn): boolean {
    const parts = this.parts ??= takenApart();
    if (!parts) return false;
    ctx.drawImage(parts.room.img, 0, 0);
    drawSet(ctx, parts, set, t);
    drawCloud(ctx, parts, t);
    drawLight(ctx, [740, 384], 141, set.color, .2 * set.level);
    drawHugo(ctx, parts, t, set);
    drawBreath(ctx, parts, t);
    drawArm(ctx, parts, t);
    drawRoom(ctx, parts, t);
    return true;
  }
}
