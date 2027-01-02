// The newsreader of Télé Vallée, put together at every frame from painted pieces (tools/news-desk.py): a head without
// features, then the mouth, the nose, the eyes and the brows, each moved a little further than what is behind it, so
// that she turns and nods where a flat picture would slide. Her lips follow her recording (tools/news-lips.py).
// All of it is a function of the second of the broadcast: the same second gives the same picture on every screen.

import type { Sprite } from '../engine/assets';
import { clamp01 } from '../core/math';
import { hash2, smoothstep } from './noise';
import LAYOUT from './newscast.json';
import VOICE from './newscast-voice.json';

/** Where a piece is in its atlas, where its corner lies on the painting it was cut from, and how many times finer than it. */
export type Piece = readonly [sx: number, sy: number, w: number, h: number, left: number, top: number, fine?: number];
type Pivot = readonly [x: number, y: number];

const PIECES = LAYOUT.anchor as unknown as Readonly<Record<string, Piece>>;
const PIVOTS = LAYOUT.pivots as unknown as Readonly<Record<string, Pivot>>;
/** Where her neck carries her head. */
const NECK: Pivot = [478, 470];
const DEGREE = Math.PI / 180;

export function place(ctx: CanvasRenderingContext2D, art: Sprite, piece: Piece | undefined, dx = 0, dy = 0): void {
  if (!piece) return;
  const [sx, sy, w, h, left, top, fine = 1] = piece;
  ctx.drawImage(art.img, sx, sy, w, h, left + dx, top + dy, w / fine, h / fine);
}

/** At the camera, aside to the picture beside her, off to somebody the camera does not show, down at her notes. */
type Look = 'At' | 'Aside' | 'Off' | 'Down';

/** What she does besides speaking: where she looks from when on, when she blinks, and the syllables she leans on. */
export interface Acting {
  readonly looks: readonly (readonly [from: number, look: Look])[];
  readonly blinks: readonly number[];
  readonly beats: readonly (readonly number[])[];
  /** Her eyes stay wide from here to the end. */
  readonly wideFrom: number;
  /** Seconds after which it starts again. */
  readonly loop?: number;
}

/** On air. She blinks where her sentences end, as people do, and no more once she has looked off: she stares. */
export const ON_AIR: Acting = {
  looks: [[-9, 'Down'], [-.34, 'At'], [2.5, 'Aside'], [3, 'At'], [13.5, 'Aside'], [14.02, 'At'], [19.76, 'Off'], [20.34, 'At']],
  blinks: [-.32, .74, 2.48, 4.98, 7.56, 13.98, 15.02, 16.42, 17.96, 19.74],
  beats: VOICE.beats,
  wideFrom: 20.44,
};

/** Before she is on air, in the corner of the title screen: her notes, the picture from outside, the camera. */
export const STANDING_BY: Acting = {
  looks: [[0, 'At'], [3.1, 'Down'], [6.4, 'At'], [9.2, 'Aside'], [11.3, 'At']],
  blinks: [1.3, 3.1, 6.38, 8.1, 9.2, 11.3],
  beats: [],
  wideFrom: Infinity,
  loop: 13,
};

/** How far her head goes with her eyes: across (-1 left of the screen, 1 right) and down. */
const TURNS: Readonly<Record<Look, readonly [yaw: number, pitch: number]>> = {
  At: [0, 0], Aside: [.62, .05], Off: [-.8, -.05], Down: [.05, 1.25],
};

interface Pose {
  /** Painted pixels her head has moved. */
  readonly x: number;
  readonly y: number;
  readonly roll: number;
  readonly yaw: number;
  readonly pitch: number;
  /** Painted pixels her brows are up. */
  readonly brows: number;
}

/** -1 to 1, never still and never twice the same: two slow waves that do not meet. */
const sway = (t: number, rate: number, seed: number): number =>
  (Math.sin(Math.PI * 2 * rate * t + seed * 1.7) + .6 * Math.sin(Math.PI * 2 * rate * 1.73 * t + seed * 4.1)) / 1.6;

/** A nod starts a little before the syllable it leans on and takes its time to come back. */
const nod = (since: number): number => smoothstep(-.1, .05, since) * (1 - smoothstep(.05, .5, since));

function pose(t: number, acting: Acting): Pose {
  const at = acting.loop ? t % acting.loop : t;
  let down = 0, tilt = 0, brows = 0;
  acting.beats.forEach(([when = 0, force = 0], i) => {
    const lean = nod(at - when) * force * force;
    if (lean === 0) return;
    down += lean;
    tilt += lean * (hash2(i, 1, 61) * 2 - 1);
    brows += lean * (hash2(i, 2, 61) > .55 ? 1 : .25);
  });
  let yaw = sway(t, .09, 4) * .2, pitch = down * .6;
  acting.looks.forEach(([from, look], i) => {
    const before = TURNS[acting.looks[i - 1]?.[1] ?? look];
    const after = TURNS[look];
    // The eyes go first and the head follows.
    const gone = smoothstep(from + .02, from + .44, at);
    yaw += (after[0] - before[0]) * gone;
    pitch += (after[1] - before[1]) * gone;
  });
  return {
    x: sway(t, .13, 1) * 1.5 + yaw * 3,
    y: sway(t, .17, 2) + down * 4.4 + Math.max(0, pitch - down * .6) * 4,
    roll: (sway(t, .11, 3) * .5 + tilt * .8 + yaw * .5) * DEGREE,
    yaw,
    pitch,
    brows: brows * 2.6,
  };
}

/** The mouth of the sound she is making. Shut when she is not. */
export const mouthAt = (t: number): string => (t < 0 ? 'a' : VOICE.mouth[Math.floor(t * VOICE.fps + 1e-6)] ?? 'a');

/** Seconds from the middle of a blink, and how far the lids are down by then. */
const LIDS = [[-.09, 'open'], [-.045, 'low'], [-.005, 'half'], [.055, 'shut'], [.1, 'half'], [.15, 'low']] as const;

function lids(at: number, acting: Acting, look: Look): string {
  for (const blink of acting.blinks) {
    const since = at - blink;
    if (since < LIDS[0][0] || since >= LIDS[LIDS.length - 1]![0]) continue;
    return LIDS.find(([until]) => since < until)![1];
  }
  if (look === 'Down') return 'low';
  return look === 'At' && at >= acting.wideFrom ? 'wide' : 'open';
}

/** The names of the two eyes painted for this moment, without the side. */
export function eyesAt(t: number, acting: Acting): string {
  const at = acting.loop ? t % acting.loop : t;
  let look: Look = acting.looks[0]![1];
  for (const [from, next] of acting.looks) if (at >= from) look = next;
  const lid = lids(at, acting, look);
  return lid === 'shut' ? '-shut' : `${look}-${look === 'Down' && lid === 'open' ? 'low' : lid}`;
}

/** Draws her where she sits on the painting: whoever calls has set the scale. */
export function drawAnchor(ctx: CanvasRenderingContext2D, art: Sprite, t: number, acting: Acting): void {
  const now = pose(t, acting);
  const breath = Math.sin(Math.PI * 2 * .26 * t) * 1.2;
  ctx.save();
  ctx.translate(now.x * .22, breath);
  // She is cut flat where the picture's foot hides her: breathing must not lift that edge.
  place(ctx, art, PIECES.body);

  ctx.translate(now.x * .78 + NECK[0], now.y + NECK[1]);
  ctx.rotate(now.roll);
  ctx.translate(-NECK[0], -NECK[1]);
  place(ctx, art, PIECES.head);
  const mouth = acting.loop ? 'a' : mouthAt(t);
  place(ctx, art, PIECES['mouth-' + mouth], now.yaw * 1.4, now.pitch * .9);
  place(ctx, art, PIECES.nose, now.yaw * 3.6, now.pitch * 1.9);
  const eyes = eyesAt(t, acting);
  const ex = now.yaw * 2.5, ey = now.pitch * 1.5;
  place(ctx, art, PIECES['eyeLeft' + eyes], ex, ey);
  place(ctx, art, PIECES['eyeRight' + eyes], ex, ey);
  place(ctx, art, PIECES.browLeft, now.yaw * 2.3, now.pitch * 1.2 - now.brows);
  place(ctx, art, PIECES.browRight, now.yaw * 2.3, now.pitch * 1.2 - now.brows * .8);

  // What hangs from her head stays behind when it moves, then catches up.
  const late = pose(t - .13, acting);
  const swing = (late.x - now.x) * .014 + (late.roll - now.roll) * 1.1;
  for (const [name, loose] of [['curlLeft', 1], ['curlRight', .8], ['hoopLeft', 1.9], ['hoopRight', 1.9]] as const) {
    const [x, y] = PIVOTS[name]!;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((clamp01(.5 + swing * loose * 3) - .5) / 3 - now.roll * (loose > 1 ? .8 : 0) + sway(t, .31, loose) * .008);
    ctx.translate(-x, -y);
    place(ctx, art, PIECES[name]);
    ctx.restore();
  }
  ctx.restore();
}
