// The last thing Hugo sees of a lost night: he has turned round in his chair, and they are in the room. The painting
// has them standing there; here they come. Whoever moves is cut out of the painting of that very night, neighbours
// included (tools/finale-desk.py), and lies over himself a little larger, so that nobody is ever seen twice.

import { clamp01, smoothstep } from '../core/math';
import type { Picture } from '../core/pictures';
import { STAGE_H, STAGE_W } from '../engine/app';
import { sprite } from '../engine/assets';
import { pictureArt } from '../scenes/common';
import { sway, swung } from './alive';
import { DEGREE, type Piece, type Pivot, type Sheet } from './cutout';
import layout from './finale-desk.json';
import { hash2 } from './noise';

/** Each name has as many pieces as it takes to leave out its empty corners. */
type Cuts = Readonly<Record<string, readonly Piece[]>>;
/** A rectangle of the painting. */
type Box = readonly [x: number, y: number, w: number, h: number];
/** Shapes without paint: each is filled with the part of the painting that it was read on. */
const SHAPES = layout.shapes as unknown as Cuts;
/** What no painting has: jaws in other openings, and the room behind a hand that has moved. */
const PAINT = layout.paint as unknown as Cuts;
/** Boxes inside a shape where it is solid: nothing behind them is seen. */
const SOLID = layout.solid as unknown as Readonly<Record<string, readonly Box[]>>;

/** How a painting covers the stage, as `drawPlate` has it (scenes/common.ts). */
export interface Framing { readonly zoom: number; readonly focusX: number; readonly focusY: number }

/**
 * Where something of the painting is now: what was at `px`, `py` is at `x + wide * px`, `y + tall * py`. Nobody is ever
 * turned, they stretch and squash: on a canvas without a graphics card a turned piece costs twice an upright one.
 */
interface Place { readonly x: number; readonly y: number; readonly wide: number; readonly tall: number }
const HOME: Place = { x: 0, y: 0, wide: 1, tall: 1 };

/** Larger about a point of the painting, which has itself gone `dx`, `dy` away, and by so much taller than wide. */
const grown = ([x, y]: Pivot, by: number, stretch = 0, dx = 0, dy = 0): Place => {
  const wide = by * (1 - stretch / 2), tall = by * (1 + stretch);
  return { x: x + dx - wide * x, y: y + dy - tall * y, wide, tall };
};
/** What a head or a hand does, done on a body that does something else. */
const on = (body: Place, limb: Place): Place =>
  ({ x: body.x + body.wide * limb.x, y: body.y + body.tall * limb.y, wide: body.wide * limb.wide, tall: body.tall * limb.tall });

/** One shove of a rush: it gathers speed from `from` on, runs into something at `to`, and has then brought them `by` closer. */
interface Shove { readonly from: number; readonly to: number; readonly by: number }

/** What hangs from a body, and about which point. It grows with it, and goes its own way while it is ahead, or late. */
interface Limb {
  readonly at: Pivot;
  readonly grows: number;
  /** For a whole shove ahead of the body, or behind it: how much taller, and how many pixels away. */
  readonly stretches: number;
  readonly goes: readonly [x: number, y: number];
}

interface Comer {
  readonly shoves: readonly Shove[];
  /** Where he comes from: nothing is seen to move there, and the rest of him goes away from it. */
  readonly foot: Pivot;
  readonly grows: number;
  readonly head: Limb;
  readonly hand?: Limb;
  /** The openings his jaw was painted in, in pixels from the one of the painting, which is 0. */
  readonly jaws: readonly number[];
}

// Everybody comes in two goes, each at his own moment, and lurches again when one of them gets a hand on Hugo, at 1,
// 1.5 and 2 seconds (scenes/finale.ts). After that they only struggle, and the picture is already going to black.
/** When the first of them runs into his chair: he feels it (scenes/finale.ts). */
export const CHAIR = .62;
const WOMAN: readonly Shove[] = [{ from: .15, to: CHAIR, by: .6 }, { from: .8, to: 1.01, by: .4 }, { from: 1.34, to: 1.51, by: .24 }, { from: 1.86, to: 2.01, by: .22 }, { from: 2.6, to: 2.8, by: .12 }, { from: 3.3, to: 3.45, by: .12 }];
const WOMAN_JAWS = [-20, -16, -12, -8, -4, 0, 4, 8, 12, 16, 20];
/** Her eyes are on him, and stay there: she gets larger about them. Her shoulders come up from under. */
const EYES: Pivot = [809, 433];
const HIPS: Pivot = [830, 650];
const KNOT: Pivot = [704, 450];
const WRIST: Pivot = [1030, 535];
const CUFF: Pivot = [655, 690];

const NEAR_JAWS = [-12, -8, -4, 0, 4, 8];
const FAR_JAWS = [-8, -4, 0, 4, 7];
const BRACES: Comer = {
  shoves: [{ from: .24, to: .68, by: .62 }, { from: .86, to: 1.07, by: .38 }, { from: 1.38, to: 1.56, by: .22 }, { from: 1.9, to: 2.06, by: .2 }, { from: 2.44, to: 2.62, by: .12 }, { from: 3.02, to: 3.2, by: .12 }],
  foot: [250, 600], grows: .19,
  head: { at: [345, 335], grows: .07, stretches: .34, goes: [70, 36] },
  hand: { at: [232, 466], grows: .22, stretches: .3, goes: [64, -46] },
  jaws: NEAR_JAWS,
};
const BEARD: Comer = {
  shoves: [{ from: .36, to: .78, by: .62 }, { from: .98, to: 1.13, by: .38 }, { from: 1.46, to: 1.61, by: .22 }, { from: 1.98, to: 2.11, by: .2 }, { from: 2.7, to: 2.9, by: .14 }],
  foot: [740, 420], grows: .15,
  head: { at: [680, 218], grows: .06, stretches: .3, goes: [-44, 46] },
  hand: { at: [590, 300], grows: .22, stretches: .3, goes: [-34, -46] },
  jaws: FAR_JAWS,
};
const YOUNG: Comer = {
  shoves: [{ from: .5, to: .9, by: .66 }, { from: 1.4, to: 1.55, by: .34 }, { from: 1.92, to: 2.05, by: .2 }, { from: 2.5, to: 2.7, by: .14 }],
  foot: [1060, 330], grows: .12,
  head: { at: [935, 300], grows: .06, stretches: .3, goes: [-50, 32] },
  jaws: FAR_JAWS,
};
const CURLS: Comer = {
  shoves: [{ from: .3, to: .72, by: .6 }, { from: 1, to: 1.15, by: .4 }, { from: 1.5, to: 1.63, by: .2 }, { from: 2.3, to: 2.5, by: .2 }],
  foot: [480, 335], grows: .1,
  head: { at: [495, 250], grows: .06, stretches: .3, goes: [34, 22] },
  jaws: [-7, 0, 4],
};
/** Those who are not through the door yet: they heave up behind the others. */
const BEHIND: readonly { readonly piece: string; readonly foot: Pivot; readonly grows: number; readonly shoves: readonly Shove[] }[] = [
  { piece: 'fence', foot: [505, 262], grows: .09, shoves: [{ from: .2, to: .56, by: .7 }, { from: 1.1, to: 1.26, by: .4 }, { from: 2.1, to: 2.3, by: .3 }] },
  { piece: 'brows', foot: [588, 250], grows: .1, shoves: [{ from: .46, to: .84, by: .7 }, { from: 1.55, to: 1.7, by: .4 }, { from: 2.5, to: 2.7, by: .3 }] },
  { piece: 'apron', foot: [915, 300], grows: .09, shoves: [{ from: .1, to: .5, by: .7 }, { from: 1.2, to: 1.36, by: .4 }, { from: 2.2, to: 2.45, by: .3 }] },
  { piece: 'capped', foot: [800, 290], grows: .11, shoves: [{ from: .34, to: .74, by: .7 }, { from: 1.3, to: 1.45, by: .4 }, { from: 2.4, to: 2.55, by: .3 }] },
];
const ARM: readonly Shove[] = [{ from: .36, to: .7, by: .7 }, { from: 1.2, to: 1.34, by: .5 }, { from: 2.1, to: 2.3, by: .3 }];

/** Heads are this many seconds ahead of their shoulders, and hands this many behind. */
const LEAD = .06;
const TRAIL = .09;

/** How much closer a row of shoves has brought somebody, 1 being all the way. Each starts slowly, stops dead on what it runs into, and gives a little. */
export function closer(t: number, shoves: readonly Shove[]): number {
  let way = 0;
  for (const { from, to, by } of shoves) way += by * (clamp01((t - from) / (to - from)) ** 2.6 - .24 * swung(t - to, 2.6, 7));
  return way;
}

const mix = (a: number, b: number, share: number): number => a + (b - a) * share;

/** How many pixels lower than painted a chin is. It drops as they come, and snaps shut on what they run into. */
function chin(t: number, shoves: readonly Shove[], wide: number, shut: number): number {
  const shove = shoves.filter(({ from }) => t >= from).at(-1);
  if (!shove) return 0;
  const { from, to } = shove;
  if (t < to) return wide * smoothstep(from, to - .03, t);
  return mix(mix(wide, shut, smoothstep(to, to + .07, t)), 0, smoothstep(to + .1, to + .24, t));
}

/** She comes with her teeth showing, and screams from the first shove on. What she runs into shuts her mouth, and so do her bites. */
function womanChin(t: number): number {
  const wide = mix(-20, 16 + 3 * sway(t, 3.1, 5), smoothstep(.3, .58, t));
  const shut = [[.62, .9], [1.52, 1.76], [2.02, 2.3], [2.8, 3.06]].reduce((most, [from = 0, to = 0]) =>
    Math.max(most, smoothstep(from, from + .06, t) * (1 - smoothstep(to - .14, to, t))), 0);
  return mix(wide, -14, shut);
}

function lay(ctx: CanvasRenderingContext2D, { img }: Sheet, pieces: readonly Piece[] | undefined, { x, y, wide, tall }: Place): void {
  for (const [sx, sy, w, h, left, top] of pieces ?? []) ctx.drawImage(img, sx, sy, w, h, x + wide * left, y + tall * top, wide * w, tall * h);
}

/** What a shape hides of the others where it is now. */
const hidden = (shape: string, at: Place): Box[] =>
  (SOLID[shape] ?? []).map(([x, y, w, h]) => [at.x + at.wide * x, at.y + at.tall * y, at.wide * w, at.tall * h]);

/** Draws everywhere but in these boxes. Somebody nearer covers them, and what is covered costs as much as what is seen. */
function behind(ctx: CanvasRenderingContext2D, boxes: readonly Box[], draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(-1280, -853, 3840, 2559);
  // Where two of them lap, it is drawn for nothing: no harm is done.
  for (const box of boxes) ctx.rect(...box);
  ctx.clip('evenodd');
  draw();
  ctx.restore();
}

/** The jaw painted nearest to an opening. The one of the painting needs no paint of its own. */
function drawJaw(ctx: CanvasRenderingContext2D, people: Sheet, paint: Sheet, name: string, jaws: readonly number[], opening: number, at: Place): void {
  const nearest = jaws.reduce((best, jaw) => (Math.abs(jaw - opening) < Math.abs(best - opening) ? jaw : best));
  if (nearest === 0) lay(ctx, people, SHAPES[`${name}_jaw`], at);
  else lay(ctx, paint, PAINT[`${name}_jaw_${nearest}`], at);
}

/** Where somebody is who comes: his body from the foot, his head before it and his hand after it. */
function comerAt({ shoves, foot, grows, head, hand }: Comer, t: number): { body: Place; head: Place; hand: Place } {
  const now = closer(t, shoves);
  const limb = ({ at, grows, stretches, goes }: Limb, then: number): Place =>
    on(body, grown(at, 1 + grows * then, stretches * (then - now), goes[0] * (then - now), goes[1] * (then - now)));
  const body = grown(foot, 1 + grows * now);
  return { body, head: limb(head, closer(t + LEAD, shoves)), hand: hand ? limb(hand, closer(t - TRAIL, shoves)) : body };
}

function drawComer(ctx: CanvasRenderingContext2D, people: Sheet, paint: Sheet, name: string, comer: Comer, t: number): void {
  const { body, head, hand } = comerAt(comer, t);
  const { shoves, jaws } = comer;
  lay(ctx, people, SHAPES[`${name}_body`], body);
  lay(ctx, people, SHAPES[`${name}_hand`], hand);
  lay(ctx, people, SHAPES[`${name}_head`], head);
  drawJaw(ctx, people, paint, name, jaws, chin(t, shoves, jaws.at(-1) ?? 0, jaws[0] ?? 0), head);
}

/** Where the woman with the scarf is, in front of all of them: head first, shoulders up, one hand from the side and one from below. */
function womanAt(t: number): { body: Place; reach: Place; head: Place; hand: Place; tails: number } {
  const now = closer(t, WOMAN);
  const ahead = closer(t + LEAD, WOMAN);
  const late = closer(t - TRAIL, WOMAN);
  // The man with braces runs into her back, twice.
  const knocked = BRACES.shoves.slice(0, 2).reduce((sum, { to }) => sum + swung(t - to, 2.9, 6), 0);
  const body = grown(HIPS, 1 + .24 * now, .14 * (ahead - now), 9 * knocked);
  return {
    body,
    reach: on(body, grown(CUFF, 1 + .25 * late)),
    head: grown(EYES, 1 + .33 * ahead, .34 * (ahead - now), 15 * knocked + 4 * now * sway(t, .9, 4), 40 * (ahead - now) + 3 * now * sway(t, 1.1, 6)),
    // It comes for his face, so it goes inwards as it gets larger. It is the last to arrive, from under.
    hand: on(body, grown(WRIST, 1 + .3 * late, .3 * (late - now), -34 * late + 5 * now * sway(t, 1.3, 8), 8 * late - 60 * (late - now) + 4 * now * sway(t, 1.6, 2))),
    tails: 60 * (late - now) + 5 * now * sway(t, 1.9, 3),
  };
}

function drawWoman(ctx: CanvasRenderingContext2D, people: Sheet, paint: Sheet, t: number): void {
  const { body, reach, head, hand, tails } = womanAt(t);
  lay(ctx, people, SHAPES.woman_reach, reach);
  lay(ctx, people, SHAPES.woman_body, body);
  // The ends of her scarf are the one thing that hangs loose: they are turned, about the knot.
  ctx.save();
  ctx.transform(head.wide, 0, 0, head.tall, head.x, head.y);
  ctx.translate(...KNOT);
  ctx.rotate(tails * DEGREE);
  ctx.translate(-KNOT[0], -KNOT[1]);
  lay(ctx, people, SHAPES.woman_tails, HOME);
  ctx.restore();
  lay(ctx, people, SHAPES.woman_head, head);
  drawJaw(ctx, people, paint, 'woman', WOMAN_JAWS, womanChin(t), head);
  lay(ctx, people, SHAPES.woman_hand, hand);
}

/** Somebody's arm, round the door post. Whose it is does not show. */
function drawLongArm(ctx: CanvasRenderingContext2D, people: Sheet, t: number): void {
  const reached = closer(t, ARM);
  lay(ctx, people, SHAPES.arm, grown([976, 228], 1 + .1 * reached, 0, -6 * reached, 8 * reached));
}

/** The wall lamp drops out three times, and the fourth time it does not come back, but for a spark or two. */
export function lampLit(t: number): boolean {
  if (t > 1.46) return t < 2.6 && hash2(Math.floor(t * 24), 2, 41) > .88;
  return ![.42, .7, 1.04].some((out) => t > out && t < out + .1);
}

/** The lamp with nothing but a red thread in it, and the wall without its light. */
function putOut(ctx: CanvasRenderingContext2D, paint: Sheet): void {
  lay(ctx, paint, PAINT.dead_lamp, HOME);
  const pool = ctx.createRadialGradient(286, 130, 30, 286, 130, 230);
  pool.addColorStop(0, 'rgba(22, 14, 12, .62)');
  pool.addColorStop(.5, 'rgba(22, 14, 12, .4)');
  pool.addColorStop(1, 'rgba(22, 14, 12, 0)');
  ctx.fillStyle = pool;
  ctx.fillRect(56, 0, 460, 360);
}

/** The dead tube on his left: every cel is the painting's own snow, thrown about. */
function drawSnow(ctx: CanvasRenderingContext2D, paint: Sheet, t: number): void {
  // None of them is the painting's own, which comes back now and then.
  lay(ctx, paint, PAINT[`snow_${Math.floor(hash2(Math.floor(t * 20), 5, 23) * 4)}`], HOME);
}

/** A night taken apart: the room with nobody's hand in the way, its lamp lit or dead, and the people cut out of the painting. */
interface Night {
  readonly painting: CanvasImageSource;
  readonly lit: HTMLCanvasElement;
  readonly dead: HTMLCanvasElement;
  readonly people: Sheet;
  /** Who stands where he stood, from back to front. */
  readonly comers: readonly (readonly [name: string, comer: Comer])[];
}
/** The last one that was asked for: there is one a game, and it takes as much room as three paintings. */
let prepared: Night | undefined;

/** A picture with something more on it. One without holes says so: it is then drawn faster. */
export function copyOf(img: CanvasImageSource, w: number, h: number, alpha: boolean, more: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement | undefined {
  const copy = document.createElement('canvas');
  copy.width = w; copy.height = h;
  const ctx = copy.getContext('2d', { alpha });
  if (!ctx) return undefined;
  ctx.drawImage(img, 0, 0, w, h);
  more(ctx);
  return copy;
}

/**
 * Takes a night apart before it is seen, so that the first picture of the rush does not wait for it. What does not move
 * by itself is laid here once and for all: the healed room, the necks, the sleeve under a hand.
 */
export function prepareRush(picture: Picture): Night | undefined {
  const painting = pictureArt(picture), shapes = sprite('finale_desk_shapes'), paint = sprite('finale_desk_paint');
  // A neighbour who is not loaded yet would be cut out of somebody else.
  if (!painting || !shapes || !paint || picture.over.some((layer) => !sprite(layer))) return undefined;
  if (prepared?.painting === painting.img) return prepared;
  const { img, w, h } = painting;
  const here = (neighbour: string): boolean => picture.over.includes(neighbour);
  const braces = here('finale_desk_mower') ? 'mower' : 'braces';
  const beard = here('finale_desk_mechanic') ? 'mechanic' : 'beard';
  const young = here('finale_desk_mail') ? 'mail' : 'young';
  const healed = (...patches: string[]) => (ctx: CanvasRenderingContext2D): void => { for (const patch of patches) lay(ctx, paint, PAINT[patch], HOME); };

  const lit = copyOf(img, w, h, false, healed('room_hand', 'room_ribbon', 'room_tails', 'room_braces', `${braces}_lap`, `${braces}_arm_room`, `${beard}_room`, 'arm_room'));
  const dead = lit && copyOf(lit, w, h, false, (ctx) => putOut(ctx, paint));
  const bare = copyOf(img, w, h, false, healed(...['woman', braces, beard, young, 'curls'].map((name) => `${name}_neck`), `${braces}_lap`, 'woman_sleeve'));
  const people = bare && copyOf(shapes.img, shapes.w, shapes.h, true, (ctx) => {
    ctx.globalCompositeOperation = 'source-atop';
    for (const [name, pieces] of Object.entries(SHAPES)) {
      for (const [sx, sy, wide, tall, left, top] of pieces) ctx.drawImage(name.endsWith('_body') ? bare : img, left, top, wide, tall, sx, sy, wide, tall);
    }
  });
  if (!lit || !dead || !people) return undefined;
  prepared = { painting: img, lit, dead, people: { img: people }, comers: [['curls', CURLS], [beard, BEARD], [young, YOUNG], [braces, BRACES]] };
  return prepared;
}

/**
 * Draws the painting of a night, `t` seconds after he has turned round, and everybody in it coming at him. While anything
 * is missing it draws nothing, and says so: the painting is then shown as it is.
 */
export function drawRush(ctx: CanvasRenderingContext2D, picture: Picture, { zoom, focusX, focusY }: Framing, t: number): boolean {
  const night = prepareRush(picture), paint = sprite('finale_desk_paint');
  if (!night || !paint) return false;
  const { lit, dead, people, comers } = night, room = lampLit(t) ? lit : dead;
  const scale = Math.max(STAGE_W / room.width, STAGE_H / room.height) * zoom;
  ctx.save();
  ctx.translate((STAGE_W - room.width * scale) * focusX, (STAGE_H - room.height * scale) * focusY);
  ctx.scale(scale, scale);

  const her = womanAt(t);
  const covered = [...hidden('woman_head', her.head), ...hidden('woman_body', her.body), ...hidden('woman_hand', her.hand)];
  for (const [name, comer] of comers) {
    const { body, head } = comerAt(comer, t);
    covered.push(...hidden(`${name}_body`, body), ...hidden(`${name}_head`, head));
  }
  behind(ctx, covered, () => ctx.drawImage(room, 0, 0));

  drawSnow(ctx, paint, t);
  for (const { piece, foot, grows, shoves } of BEHIND) lay(ctx, people, SHAPES[piece], grown(foot, 1 + grows * closer(t, shoves)));
  for (const [name, comer] of comers) {
    // The long arm at the door post comes in front of those who are behind it.
    if (comer === YOUNG) drawLongArm(ctx, people, t);
    drawComer(ctx, people, paint, name, comer, t);
  }
  drawWoman(ctx, people, paint, t);
  ctx.restore();
  return true;
}
