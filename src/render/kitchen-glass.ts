// Those who push at the kitchen door on the night of the migration, behind its frosted pane. tools/kitchen-glass.py has
// taken the painted pane apart: the light with nobody in it, the relief, and the outline and the shade of each of them.
// Here they stand where the second has them, and the page looks at them again through the relief: whoever touches the
// glass is sharp and dark, whoever steps back from it goes pale and soft. Every place is in pixels of the kitchen's
// night paintings (1280 by 540), which all have the same door.

import { clamp01 } from '../core/math';
import { breath, sway, swung } from './alive';
import { DEGREE, hinged, place, type Pieces, type Pivot, type Sheet } from './cutout';
import layout from './kitchen-glass.json';
import { hash2, smoothstep } from './noise';

// ───────────────────────────── The blows ─────────────────────────────

/** Seconds from one blow on the door to the next. */
export const KNOCK_EVERY = 3.4;
/** Later than the gap the audio engine keeps between two door sounds (0.35 s), or the second kick is drawn and not heard. */
export const SECOND_KNOCK = .42;

/** 0 to 1: how far the door gives, `since` seconds after a blow. */
export function knockAt(since: number): number {
  return Math.max(0, 1 - since / .20, since < SECOND_KNOCK ? 0 : .72 * (1 - (since - SECOND_KNOCK) / .24));
}

// ───────────────────────────── What each of them does ─────────────────────────────

const BODIES = ['big', 'lowSleeve', 'left', 'highSleeve', 'right', 'small'] as const;
const HANDS = ['highHand', 'lowHand'] as const;
export type Who = typeof BODIES[number] | typeof HANDS[number];

/**
 * Where somebody is, next to where he was painted: moved by `x` and `y`, `size` times as large, turned about his feet,
 * the top of him carried `bend` aside and `lift` down. `head` and `feet` say how far they are from the glass: 0 is
 * against it, 1 is as painted, 2 is a good step back. `there` goes down to 0 as the night takes him back.
 */
export interface Stance {
  readonly x: number; readonly y: number; readonly size: number; readonly turn: number; readonly bend: number; readonly lift: number;
  readonly head: number; readonly feet: number; readonly there: number;
}
export type Crowd = Readonly<Record<Who, Stance>>;

const PAINTED: Stance = { x: 0, y: 0, size: 1, turn: 0, bend: 0, lift: 0, head: 1, feet: 1, there: 1 };
const FLAT: Stance = { ...PAINTED, head: 0, feet: 0 };
const asPainted = (who: Who): Stance => (who === 'highHand' || who === 'lowHand' ? FLAT : PAINTED);

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** What the two kicks of a blow do together, `since` seconds after the first: the second one does less. */
const kicked = (since: number, each: (since: number) => number): number => each(since) + .72 * each(since - SECOND_KNOCK);
const between = (a: Stance, b: Stance, t: number): Stance => ({
  x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), size: mix(a.size, b.size, t), turn: mix(a.turn, b.turn, t), bend: mix(a.bend, b.bend, t),
  lift: mix(a.lift, b.lift, t), head: mix(a.head, b.head, t), feet: mix(a.feet, b.feet, t), there: mix(a.there, b.there, t),
});

/** What a blow does to whoever stands beside: thrown at once, steady again in half a second. */
const shaken = (since: number, late: number): number =>
  kicked(since - late, at => smoothstep(0, .05, at) * (1 - smoothstep(.05, .45, at)));

const blowBefore = (t: number): readonly [nth: number, since: number] => [Math.floor(t / KNOCK_EVERY), t - Math.floor(t / KNOCK_EVERY) * KNOCK_EVERY];
/** The small face comes back once in so many blows, when the big one has stepped back from the last of them. */
const ROUND = 3;
const makesRoom = (nth: number): boolean => nth % ROUND === ROUND - 1;
/** When the big one steps back from the glass, after his nth blow: sooner when somebody is to be seen in his place. */
const leavesAt = (nth: number): number => (makesRoom(nth) ? 1.3 : 2.15 + .4 * hash2(nth, 2, 5));

/** How far he is from it: thrown back by his own blow, on it again for the second, hanging on it, then a step back into the night, and the run. */
function bigOneAway(t: number): number {
  const [nth, since] = blowBefore(t), leaves = leavesAt(nth), leans = .55 + .16 * sway(t, .29, 2);
  if (since < .2) return .6 * smoothstep(.05, .2, since);
  if (since < SECOND_KNOCK) return .6 * (1 - ((since - .2) / (SECOND_KNOCK - .2)) ** 2);
  if (since < leaves) return leans * smoothstep(SECOND_KNOCK + .08, SECOND_KNOCK + 1, since);
  const away = mix(leans, 1.5 + .4 * hash2(nth, 1, 5), smoothstep(leaves, leaves + .62, since));
  return away * (1 - clamp01((since - KNOCK_EVERY) / .2 + 1) ** 3);
}

function bigOne(t: number): Stance {
  const [nth, since] = blowBefore(t), leaves = leavesAt(nth), away = bigOneAway(t), close = Math.max(0, 1 - away), back = Math.max(0, away - 1);
  // He comes with one shoulder or the other, and winds himself up on the other side first.
  const side = (n: number): number => (hash2(n, 3, 5) > .5 ? 1 : -1) * (.7 + .6 * hash2(n, 4, 5));
  const shoulder = mix(side(nth), side(nth + 1), smoothstep(leaves, leaves + .5, since));
  const shifts = (at: number): number => 5 * sway(at, .15, 3), loose = 1 - .7 * close;
  // All his weight is on the pane after the second blow, and slips down it.
  const slips = 4 * smoothstep(.6, 2, since) * (1 - smoothstep(leaves, leaves + .6, since));
  // Out of breath, he pants against the glass, less and less.
  const pants = 2.2 * Math.sin(Math.PI * (since - .7) / .62) ** 2 * smoothstep(.7, .9, since) * (1 - smoothstep(1.4, 3, since));
  const aside = makesRoom(nth) ? 10 * clamp01(2 * back) : 0;
  return {
    ...PAINTED, x: shifts(t) * loose + 2 * shoulder * close + aside, y: slips + 1.5 * back - 1.5 * breath(t, 2.7) - pants, size: 1 + .062 * close - .048 * back,
    turn: (.8 * sway(t, .15, 3) + shoulder * (2.2 * close - 1.3 * back)) * DEGREE, bend: (shifts(t - .22) - shifts(t)) * 1.6 + 2.4 * sway(t, .31, 12) * loose,
    lift: 3 * close + 3 * shaken(since, 0), head: away, feet: away < 1 ? .25 + .75 * away : 1 + .8 * back,
  };
}

/** On the left, somebody sways from one foot to the other with his forehead against the pane. */
function swaying(t: number): Stance {
  const [, since] = blowBefore(t), hit = shaken(since, .04), sways = (at: number): number => 6 * sway(at, .13, 7);
  return {
    ...PAINTED, x: sways(t) - 3 * hit, y: -1.2 * breath(t + 1.1, 3.3), size: 1.02, turn: 2.2 * DEGREE * sway(t - .3, .13, 7),
    bend: (sways(t - .35) - sways(t)) * 1.5 - 2 * hit, head: .06 + .2 * (1 + sway(t, .19, 5)) + .35 * hit,
  };
}

/** On the right, farther from the glass, the one whose hand is up on it. */
function behindHisHand(t: number): Stance {
  const [, since] = blowBefore(t), hit = shaken(since, .1), sways = (at: number): number => 4 * sway(at, .14, 11);
  return { ...PAINTED, x: sways(t) + 1.6 * hit, turn: 1.4 * DEGREE * sway(t - .2, .14, 11), bend: sways(t - .3) - sways(t), head: 1 + .25 * sway(t, .17, 13), feet: 1.05 };
}

/**
 * A small face, lower than the others. It comes out of the night, goes along behind them, and the night takes it back. When
 * the big one steps aside it slips in from behind the one on the left, comes up to the glass, puts its head on one side and
 * looks. It is down again just before he comes.
 */
function smallFace(t: number): Stance {
  const round = ROUND * KNOCK_EVERY, nth = Math.max(0, Math.floor(t / round)), at = t - nth * round, comes = round - KNOCK_EVERY + leavesAt(ROUND - 1) + .2 + .2 * hash2(nth, 31, 3);
  const x = 2 * sway(t, .2, 4), y = 1.2 * sway(t, .33, 6), turn = 5 * DEGREE * sway(t, .17, 8);
  if (at < comes) {
    const nears = nth > 0 ? smoothstep(.5, 1.7, at) : 1, along = smoothstep(1, 3.6, at), goes = smoothstep(3.3, 4.8, at), away = 1 + .3 * along + .8 * goes + 1.4 * (1 - nears);
    return { ...PAINTED, x: x + 52 * along - 8 * (1 - nears), y: y + 5 * goes - 3 * along, turn, size: 1 - .06 * goes, head: away, feet: away, there: nears * (1 - goes) };
  }
  const nears = smoothstep(comes, comes + .7, at), ducks = smoothstep(round - .5, round - .15, at), looks = smoothstep(comes + .5, round - .5, at) * (1 - ducks);
  const away = mix(1.9, .3, nears) + 1.1 * ducks, side = hash2(nth, 32, 3) > .5 ? 1 : -1;
  return {
    ...PAINTED, x: x + mix(-20, -1 + 3 * hash2(nth, 33, 3), nears), y: y + mix(12, -4 - 5 * hash2(nth, 34, 3), nears) + 40 * ducks, turn: turn * .5 + side * mix(-4, 9, looks) * DEGREE * nears,
    size: 1 + .06 * nears, head: away, feet: away + .25, there: smoothstep(0, .35, nears) * (1 - smoothstep(round - .25, round - .1, at)),
  };
}

/** The low hand is off the glass when the first blow falls. It comes back flat on it with the second, stays, and slides down to where it was painted. */
function lowHand(t: number): Stance {
  const nth = Math.floor((t - SECOND_KNOCK) / KNOCK_EVERY), since = t - SECOND_KNOCK - nth * KNOCK_EVERY;
  const lands = (n: number) => (n < 0 ? { x: 0, y: 0, turn: 0 } : { x: -1 + 9 * hash2(n, 11, 3), y: -19 - 9 * hash2(n, 12, 3), turn: (hash2(n, 13, 3) - .5) * 14 * DEGREE });
  const here = lands(nth), next = lands(nth + 1), leaves = nth < 0 ? KNOCK_EVERY - SECOND_KNOCK + .04 : 2.25 + .35 * hash2(nth, 14, 3);
  const slides = smoothstep(.28, 1.95, since), drags = slides + .035 * Math.sin(slides * Math.PI * 5);
  const off = smoothstep(leaves, leaves + .2, since) * (1 - clamp01((since - KNOCK_EVERY) / .13 + 1) ** 2), goes = smoothstep(leaves + .05, KNOCK_EVERY - .1, since);
  return {
    ...FLAT, x: mix(here.x + 1.5 * slides, next.x, goes), y: mix(here.y * (1 - drags), next.y - 2, goes) + 3 * off * (1 - goes),
    turn: mix(here.turn * (1 - .5 * slides), next.turn, goes), size: 1 + (nth < 0 ? 0 : .07 * (1 - smoothstep(0, .14, since))) - .05 * off, head: .85 * off, feet: .85 * off,
  };
}

/** The high hand feels for a way in: it lies flat, drags, lifts just off the glass and tries a little farther. */
function highHand(t: number): Stance {
  const TRIES = 2.1, tried = (n: number) => (n <= 0 ? { x: 0, y: 0, turn: 0 } : { x: -5 + 15 * hash2(n, 21, 3), y: -7 + 12 * hash2(n, 22, 3), turn: (hash2(n, 23, 3) - .55) * 16 * DEGREE });
  const nth = Math.floor(t / TRIES + .35), since = t - (nth - .35) * TRIES - .25 * hash2(nth, 24, 3), last = tried(nth - 1), here = tried(nth);
  const goes = smoothstep(0, .46, since), drags = (after: number): number => 7 * smoothstep(.7, 2.1, after);
  const off = .42 * Math.sin(Math.PI * clamp01(since / .46)) ** 1.4 + .2 * shaken(blowBefore(t)[1], .1);
  return {
    ...FLAT, x: mix(last.x, here.x, goes), y: mix(last.y + (nth > 1 ? drags(since + TRIES) : 0), here.y, goes) + (nth > 0 ? drags(since) : 0),
    turn: mix(last.turn, here.turn, goes) + 1.2 * DEGREE * sway(t, .5, 9), head: off, feet: off,
  };
}

/** A sleeve goes up to its hand: its top goes with it, the rest of it follows from the elbow. */
const sleeveOf = (hand: Stance, reach: number, near: number): Stance =>
  ({ ...PAINTED, bend: hand.x * reach, lift: hand.y * reach, head: near + .5 * hand.head, feet: near + .35 });

/** They go from where they were painted to where they have got to. */
const wakingUp = (crowd: Crowd, wakes: number): Crowd =>
  Object.fromEntries([...BODIES, ...HANDS].map(who => [who, between(asPainted(who), crowd[who], wakes)])) as unknown as Crowd;

/** All of them, `t` seconds after the first blow. Negative before it: they are already there. */
export function crowdAt(t: number): Crowd {
  const high = highHand(t), low = lowHand(t);
  return {
    big: bigOne(t), left: swaying(t), right: behindHisHand(t), small: smallFace(t), highHand: high, lowHand: low,
    highSleeve: sleeveOf(high, 1, .55), lowSleeve: sleeveOf(low, 1.15, .6),
  };
}

// ───────────────────────────── What a blow shakes in the room ─────────────────────────────

const PIECES = layout as unknown as Pieces;
/** The bulb of the lamp, and how far its light goes. */
const BULB = [165, 82] as const, LIT = 360;
/** The part of the paintings where the room answers: left of the door, and as far down as the light of the lamp. */
export const ROOM = { w: 860, h: BULB[1] + LIT } as const;
/** Seconds after a blow, and everything hangs still again. */
const SETTLED = 2.4;
/** What hangs by the shelf, from the one against the wall to the one before it: each on its hook, and with its own weight. */
const HUNG = [
  { name: 'board', hook: [811.5, 98], late: .05, turns: 1.1, rate: 1.45, settles: 2.1 },
  { name: 'colander', hook: [734, 97], late: .02, turns: 2.5, rate: 2.05, settles: 1.9 },
  { name: 'pan', hook: [774, 101], late: .04, turns: 1.6, rate: 1.6, settles: 2 },
] as const satisfies readonly { name: string; hook: Pivot; late: number; turns: number; rate: number; settles: number }[];

/** The thing swings on its hook, and first it shivers against the wall. In degrees. */
const swings = (since: number, { late, turns, rate, settles }: typeof HUNG[number]): number =>
  kicked(since - late, at => turns * swung(at, rate, settles) + .5 * swung(at, 10.5, 8)) * (1 - smoothstep(SETTLED - 1, SETTLED - .4, since));

/** How many pixels the lid of the stove is off it: it jumps, and falls back in three times. */
export const lidJumps = (since: number): number => kicked(since - .02, at => {
  for (const [lasts, height] of [[.17, 3.6], [.1, 1.3], [.06, .5]] as const) {
    if (at <= 0) return 0;
    if (at < lasts) return height * 4 * (at / lasts) * (1 - at / lasts);
    at -= lasts;
  }
  return 0;
});

/** 0 to 1: how much of its light the lamp loses. It comes back, falters, and holds. */
const dims = (since: number): number => kicked(since, at =>
  smoothstep(0, .03, at) * (1 - smoothstep(.05, .15, at)) + .5 * smoothstep(.17, .2, at) * (1 - smoothstep(.2, .36, at)));

/** Cuts what a blow shakes out of the painting of the room, through the outlines of the sheet: each where the sheet has its own. */
export function cutRoom(ctx: CanvasRenderingContext2D, sheet: CanvasImageSource, plate: CanvasImageSource): void {
  for (const name of [...HUNG.map(thing => thing.name), 'lid']) {
    const [sx, sy, w, h, left, top] = PIECES[name]!;
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, sy, w, h);
    ctx.clip();
    ctx.drawImage(sheet, sx, sy, w, h, sx, sy, w, h);
    ctx.globalCompositeOperation = 'source-in';
    ctx.drawImage(plate, left, top, w, h, sx, sy, w, h);
    ctx.restore();
  }
}

/** The room `since` seconds after a blow, over its painting: false when nothing in it moves. `cut` is what `cutRoom` made, `atTheWall` whether the stove is still there, with its lid up. */
export function shakeRoom(ctx: CanvasRenderingContext2D, sheet: Sheet, cut: Sheet, since: number, atTheWall: boolean): boolean {
  if (since <= 0 || since >= SETTLED) return false;
  // Once they hang still they are the painting again, and the wall behind them can go without being missed.
  ctx.globalAlpha = smoothstep(0, .05, since) * (1 - smoothstep(SETTLED - .4, SETTLED, since));
  place(ctx, sheet, PIECES.wall);
  ctx.globalAlpha = 1;
  for (const thing of HUNG) hinged(ctx, cut, PIECES[thing.name], thing.hook, swings(since, thing) * DEGREE);
  const jumps = atTheWall ? lidJumps(since) : 0;
  if (jumps) {
    place(ctx, sheet, PIECES.underLid);
    place(ctx, cut, PIECES.lid, 0, -jumps);
  }
  const lost = dims(since);
  if (lost) {
    const [x, y] = BULB, dark = ctx.createRadialGradient(x, y, 0, x, y, LIT);
    for (const [at, much] of [[0, .3], [.35, .24], [.7, .1], [1, 0]] as const) dark.addColorStop(at, `rgba(20, 11, 5, ${(much * lost).toFixed(3)})`);
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, x + LIT, ROOM.h);
  }
  return true;
}

// ───────────────────────────── The glass ─────────────────────────────

/** What a page reads back out of a canvas. */
export interface Pixels { readonly data: Uint8Array | Uint8ClampedArray; readonly width: number; readonly height: number }

/** The box of the pane on the paintings. */
export const PANE = { x: PIECES.relief![4], y: PIECES.relief![5], w: PIECES.relief![2], h: PIECES.relief![3] } as const;
const { w: WIDE, h: TALL } = PANE, AREA = WIDE * TALL;
/** The pane is gone over in squares of this many pixels. */
const SQUARE = 4, ACROSS = WIDE / SQUARE, DOWN = Math.ceil(TALL / SQUARE), SQUARES = ACROSS * DOWN;

/** About what each of them turns and grows. */
const ROOTS: Readonly<Record<Who, Pivot>> = {
  small: [1037, 200], right: [1115, 250], left: [995, 250], highSleeve: [1140, 150], big: [1060, 250], lowSleeve: [975, 250], highHand: [1115, 78], lowHand: [992, 200],
};
/** What a level of the sheet is worth, as tools/kitchen-glass.py writes it: how far from an outline, for a body and for a hand, and a stroke of the relief. */
const FAR = 12, LEVELS = 5, HAND_FAR = 9, HAND_LEVELS = 12, RELIEF = 22;
/** How strong a stroke is over the bare night, and over the darkest of them. */
const STROKE = 15.5, IN_THE_DARK = 9.3;
/** Where the night is bare above their heads on all six paintings (points of the pane): left, top, width and height. */
const SKY = [12, 26, 68, 32] as const;
/** Cloth flattened by the glass, as the painting has the darkest of it. */
const PRESSED_CLOTH = [34, 36, 43] as const;
/** Seconds: how soon they are on the move, how long a hand stays written on the glass, and how often that is written down. */
const WAKES = .5, DRIES = 2.6, WRITTEN = .16;

// The pane is put together again twenty to thirty times a second, point by point. So it is kept in bytes and reckoned in
// whole numbers, which takes half the time: a distance to an outline is in eighths of a pixel, a slope of the relief in
// sixteenths of its usual one, and where a look falls on somebody in 65536ths of a point of him.
const EIGHTHS = 8, SIXTEENTHS = 16, ONE = 65536;
const aByte = (value: number): number => Math.min(127, Math.max(-127, Math.round(value)));
/** A plain loop, like all that reads the sheet and the painting: it runs once, as the page opens, and must not hold it up. */
function inBytes(points: ArrayLike<number>, each: (point: number) => number): Int8Array {
  const bytes = new Int8Array(points.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = aByte(each(points[i]!));
  return bytes;
}

interface Figure {
  readonly wide: number; readonly tall: number; readonly left: number; readonly top: number; readonly fine: number; readonly root: Pivot;
  /** How far inside his outline every point of him is, negative out of it. */
  readonly within: Int8Array;
  readonly shade: Uint8Array;
  /** How damp a hand leaves the glass where it lay: the fingers press, its heel hardly does. Nobody else touches it with bare skin. */
  readonly wet: Uint8Array;
}

/** The pane taken apart, ready to be looked through. What has colours has four bytes a point, as a picture has. */
export interface Glass {
  readonly light: Uint8Array;
  readonly relief: Int8Array;
  /** Which way the relief throws what is behind it, across and down. */
  readonly slopes: Int8Array;
  /** The most it does in each square, next to how much it usually does. */
  readonly throws: Float32Array;
  readonly edge: Uint8Array;
  readonly bottle: Uint8Array;
  readonly marked: Uint8Array;
  readonly figures: Readonly<Record<Who, Figure>>;
  /** The features of the small one, over his outline. */
  readonly face: Figure;
}

function cut(sheet: Pixels, name: string): Uint8Array {
  const [sx, sy, wide, tall] = PIECES[name]!, points = new Uint8Array(wide * tall * 4);
  for (let y = 0; y < tall; y++) {
    const from = ((sy + y) * sheet.width + sx) * 4;
    points.set(sheet.data.subarray(from, from + wide * 4), y * wide * 4);
  }
  return points;
}

/** A piece that is grey, one byte a point. */
function levels(sheet: Pixels, name: string): Uint8Array {
  const points = cut(sheet, name), grey = new Uint8Array(points.length / 4);
  for (let i = 0; i < grey.length; i++) grey[i] = points[i * 4 + 1]!;
  return grey;
}

/** A plane read between four of its points: the one `at`, the `next` on its right and the two `below`. */
const amid = (plane: ArrayLike<number>, at: number, next: number, below: number, across: number, down: number): number =>
  (plane[at]! * (1 - across) + plane[at + next]! * across) * (1 - down) + (plane[at + below]! * (1 - across) + plane[at + below + next]! * across) * down;

function figure(sheet: Pixels, name: Who | 'face', [rootX, rootY]: Pivot): Figure {
  // Hands and features are kept whole, and bodies at half their size.
  const [, , wide, tall, left, top, fine = 1] = PIECES[name]!, whole = fine === 1;
  const within = inBytes(levels(sheet, name), level => (whole ? level / HAND_LEVELS - HAND_FAR : level / LEVELS - FAR) * EIGHTHS);
  return {
    wide, tall, left: left - PANE.x, top: top - PANE.y, fine, root: [rootX - PANE.x, rootY - PANE.y], within, shade: cut(sheet, `${name}Shade`),
    wet: Uint8Array.from(within, (d, i) => 255 * clamp01(.5 + d / EIGHTHS / 2.4) * clamp01(1.9 - 2.6 * Math.floor(i / wide) / tall)),
  };
}

/** The light is kept small, and spread over the pane. */
function lightOf(sheet: Pixels): Uint8Array {
  const [, , wide, tall] = PIECES.light!, small = cut(sheet, 'light'), light = new Uint8Array(AREA * 4);
  for (let y = 0, to = 0; y < TALL; y++) for (let x = 0; x < WIDE; x++, to += 4) {
    const u = Math.min(wide - 1.001, Math.max(0, (x + .5) * wide / WIDE - .5)), v = Math.min(tall - 1.001, Math.max(0, (y + .5) * tall / TALL - .5)), at = (Math.floor(v) * wide + Math.floor(u)) * 4;
    for (let c = 0; c < 3; c++) light[to + c] = Math.round(amid(small, at + c, 4, wide * 4, u % 1, v % 1));
  }
  return light;
}

/** The light of the sheet with the tone of this painting: from one plate to the next the night is a little lighter or darker. */
function lightOn(painting: Pixels, { light, relief }: Glass): Uint8ClampedArray {
  const [left, top, wide, tall] = SKY, off = [0, 0, 0, 0];
  for (let y = top; y < top + tall; y++) for (let x = left; x < left + wide; x++) {
    const o = (y * WIDE + x) * 4;
    for (let c = 0; c < 3; c++) off[c]! += (painting.data[o + c]! - light[o + c]! - relief[o + c]! * STROKE / RELIEF) / wide / tall;
  }
  const toned = new Uint8ClampedArray(light);
  for (let i = 0; i < toned.length; i++) toned[i]! += off[i % 4]!;
  return toned;
}

/** The slopes of the relief, from its strokes: a stroke is where the glass turns. */
function slopesOf(relief: Int8Array): Int8Array {
  const grey = new Float32Array(AREA), soft = new Float32Array(AREA), slopes = new Float32Array(AREA * 2);
  for (let i = 0; i < AREA; i++) grey[i] = relief[i * 4]! + relief[i * 4 + 1]! + relief[i * 4 + 2]!;
  for (let y = 1; y < TALL - 1; y++) for (let i = y * WIDE + 1, n = i - WIDE, s = i + WIDE; i < (y + 1) * WIDE - 1; i++, n++, s++) {
    soft[i] = 4 * grey[i]! + 2 * (grey[i - 1]! + grey[i + 1]! + grey[n]! + grey[s]!) + grey[n - 1]! + grey[n + 1]! + grey[s - 1]! + grey[s + 1]!;
  }
  let sum = 0;
  for (let y = 1; y < TALL - 1; y++) for (let i = y * WIDE + 1; i < (y + 1) * WIDE - 1; i++) {
    const across = slopes[i * 2] = soft[i + 1]! - soft[i - 1]!, down = slopes[i * 2 + 1] = soft[i + WIDE]! - soft[i - WIDE]!;
    sum += across * across + down * down;
  }
  const usual = Math.sqrt(sum / AREA / 2);
  return inBytes(slopes, slope => slope / usual * SIXTEENTHS);
}

/** The steepest slope of each square of the pane. */
function steepest(slopes: Int8Array): Float32Array {
  const most = new Float32Array(SQUARES);
  for (let i = 0; i < AREA; i++) {
    const square = squareOf(i % WIDE, Math.floor(i / WIDE));
    most[square] = Math.max(most[square]!, slopes[i * 2]! ** 2 + slopes[i * 2 + 1]! ** 2);
  }
  return most.map(steep => Math.sqrt(steep) / SIXTEENTHS);
}

/** Undefined when these are not the pixels of the sheet: some browsers scramble what a page reads back. */
export function readGlass(sheet: Pixels): Glass | undefined {
  const edge = levels(sheet, 'pane');
  if (edge[AREA / 2 + WIDE / 2]! < 250 || edge[0]! > 5 || edge[AREA - 1]! > 5) return undefined;
  const relief = inBytes(cut(sheet, 'relief'), level => level - 128), slopes = slopesOf(relief);
  const figures = Object.fromEntries([...BODIES, ...HANDS].map(who => [who, figure(sheet, who, ROOTS[who])])) as Record<Who, Figure>;
  return {
    light: lightOf(sheet), relief, slopes, throws: steepest(slopes), edge, bottle: levels(sheet, 'bottle'), marked: levels(sheet, 'marked'),
    figures, face: figure(sheet, 'face', ROOTS.small),
  };
}

const squareOf = (x: number, y: number): number => (y >> 2) * ACROSS + (x >> 2);

/**
 * The pane of one of the paintings. What the sheet does not say of it is read off the painting itself: the tone of its
 * night and its strokes, which are not quite the same from one plate to the next, are kept for good, and what else tells
 * it from the pane put together here goes as they wake. So the first picture is the painting.
 */
export class Pane {
  /** The pane as it is to be shown, in RGBA. */
  readonly picture = new Uint8ClampedArray(AREA * 4);
  /** Where the door was, in points of the pane, when that was last cut out. */
  private cutAt = NaN;
  /** What there is behind the relief: for each point its colour, and how far the relief is flattened there, under a hand, a forehead, or the damp. */
  private readonly behind = new Uint8ClampedArray(AREA * 4);
  /** The squares nobody sees: out of the pane, or behind the bottle. */
  private readonly unseen: Uint8Array;
  /** Those, and the squares where somebody plainly stands before whoever is looked for after him. */
  private readonly hidden = new Uint8Array(SQUARES);
  /** The squares where there is somebody, or the damp, and those where there was in the last picture. */
  private readonly touched = new Uint8Array(SQUARES);
  private readonly struck = new Uint8Array(SQUARES);
  /** The colour of somebody in the square that is being looked at, and how far he flattens the relief there. */
  private readonly tone = new Int32Array(4);
  private readonly damp = new Uint8Array(AREA);
  private readonly soaked = new Uint8Array(SQUARES);
  /** The moment the glass has dried until. */
  private dampAt = NaN;
  private readonly light: Uint8ClampedArray;
  private readonly relief: Int8Array;
  private readonly apart = new Int16Array(AREA * 4);

  /** `painting` is the box of the pane on the plate, and `bottled` whether the gas bottle stands before it. */
  constructor(private readonly glass: Glass, painting: Pixels, private readonly bottled: boolean) {
    this.light = lightOn(painting, glass);
    this.relief = glass.relief.slice();
    this.unseen = unseen(glass, bottled);
    this.see(Object.fromEntries([...BODIES, ...HANDS].map(who => [who, asPainted(who)])) as Record<Who, Stance>, 0, 0);
    this.compare(painting);
    this.keepStrokes();
    this.compare(painting);
  }

  /** Paints the picture `t` seconds after the first blow and `awake` seconds after they began to move, on a door that the blow has pushed by `shift` and `lift`. */
  paint(t: number, awake: number, shift = 0, lift = 0): void {
    const wakes = smoothstep(0, WAKES, awake), left = 1 - smoothstep(0, WAKES * .7, awake), crowd = crowdAt(t);
    this.see(wakes < 1 ? wakingUp(crowd, wakes) : crowd, shift, lift);
    this.moisten(t, wakes);
    if (left) this.touched.fill(1);
    this.strike();
    if (left) for (let i = 0; i < AREA * 4; i++) this.picture[i]! += this.apart[i]! * left;
    if (this.cutAt !== lift * WIDE + shift) this.cutOut(lift * WIDE + shift);
  }

  /** Looks for everybody through the relief, from the nearest to the farthest: each only darkens what is there. Then their hands. */
  private see(crowd: Crowd, shift: number, lift: number): void {
    const { figures, face } = this.glass, { small } = crowd;
    this.behind.set(this.light);
    this.touched.fill(0);
    this.hidden.set(this.unseen);
    for (const who of BODIES) this.stand(figures[who], crowd[who], shift, lift);
    // A head only has a face close to the glass.
    const comesOut = small.there * clamp01(1.3 * (1 - small.head));
    if (comesOut) this.lay(face, small, shift, lift, comesOut);
    for (const who of HANDS) this.lay(figures[who], crowd[who], shift, lift);
  }

  /** Most squares are plainly in him or out of him: only about his outline is every point looked for through the relief. */
  private stand(body: Figure, at: Stance, shift: number, lift: number): void {
    if (at.there <= 0) return;
    const { throws } = this.glass, { hidden, touched } = this, { wide, tall, within, top: highest, root: [, rootY] } = body;
    const half = SQUARE / 2, [x0, x1, y0, y1] = reach(body, at, shift, lift);
    for (let top = y0 - y0 % SQUARE; top <= y1; top += SQUARE) {
      const up = clamp01((rootY + at.y - top - half - lift) / (rootY - highest)), spot = placed(body, at, up, shift, lift), look = lookAt(mix(at.feet, at.head, up ** 3));
      for (let left = x0 - x0 % SQUARE; left <= x1; left += SQUARE) {
        const square = squareOf(left, top);
        if (hidden[square]) continue;
        const u = spot.cos * (left + half) + spot.sin * (top + half) + spot.u - .5, v = spot.cos * (top + half) - spot.sin * (left + half) + spot.v - .5;
        if (u < 0 || v < 0 || u >= wide - 1 || v >= tall - 1) continue;
        const column = Math.floor(u), row = Math.floor(v), deep = amid(within, row * wide + column, 1, wide, u - column, v - row) / EIGHTHS, doubt = look.soft + SQUARE * .55 + look.bends * throws[square]!;
        if (deep < -doubt) continue;
        touched[square] = 1;
        this.dress(body, Math.round(v) * wide + Math.round(u), deep, look, at.there, left, top);
        if (deep <= doubt) this.trace(body, spot, look, left, top);
        else {
          this.fill(left, top);
          if (at.there === 1 && !look.pale) hidden[square] = 1;
        }
      }
    }
  }

  /** The tone of him in a square: his own, blacker and flatter where his clothes touch the glass, lost in the light when he steps back. It changes little from one point to the next. */
  private dress({ shade }: Figure, point: number, deep: number, { pale, close }: Look, there: number, left: number, top: number): void {
    const { light, tone } = this, at = (Math.min(TALL - 1, top + 1) * WIDE + left + 1) * 4;
    const touches = close * (.6 + .4 * smoothstep(0, 14, deep)), cloth = touches * .8 * there, shows = (there - cloth) * (1 - pale), bare = 1 - cloth - shows;
    for (let c = 0; c < 3; c++) tone[c] = shade[point * 4 + c]! * shows + PRESSED_CLOTH[c]! * cloth + light[at + c]! * bare + .5;
    tone[3] = 255 * .55 * clamp01((touches - .5) * 2.4);
  }

  private fill(left: number, top: number): void {
    const { behind, tone } = this, red = tone[0]!, green = tone[1]!, blue = tone[2]!, flat = tone[3]!;
    for (let y = top, bottom = Math.min(TALL, top + SQUARE); y < bottom; y++) for (let o = (y * WIDE + left) * 4, end = o + SQUARE * 4; o < end; o += 4) {
      if (red < behind[o]!) behind[o] = red;
      if (green < behind[o + 1]!) behind[o + 1] = green;
      if (blue < behind[o + 2]!) behind[o + 2] = blue;
      if (flat > behind[o + 3]!) behind[o + 3] = flat;
    }
  }

  /** A square about his outline: every point of it shows what the relief bends it to. */
  private trace({ wide, tall, within }: Figure, { cos, sin, u: fromU, v: fromV }: Placed, { soft, bends }: Look, left: number, top: number): void {
    const { slopes } = this.glass, { behind, tone } = this, red = tone[0]!, green = tone[1]!, blue = tone[2]!, flat = tone[3]!;
    const along = cos * ONE | 0, aside = sin * ONE | 0, bendsAlong = along * bends / SIXTEENTHS | 0, bendsAside = aside * bends / SIXTEENTHS | 0;
    // Between four points a distance comes out sixteen times finer.
    const edge = soft * EIGHTHS * 16 | 0, eases = COVERS * ONE / (2 * edge) | 0;
    for (let y = top, bottom = Math.min(TALL, top + SQUARE); y < bottom; y++) {
      let u = (cos * (left + .5) + sin * (y + .5) + fromU - .5) * ONE | 0, v = (cos * (y + .5) - sin * (left + .5) + fromV - .5) * ONE | 0;
      for (let i = y * WIDE + left, end = i + SQUARE; i < end; i++, u += along, v -= aside) {
        const o = i * 4;
        // Somebody darker may stand there already.
        if (red >= behind[o]! && green >= behind[o + 1]! && blue >= behind[o + 2]! && flat <= behind[o + 3]!) continue;
        const x = slopes[i * 2]!, down = slopes[i * 2 + 1]!, a = u + x * bendsAlong + down * bendsAside | 0, b = v + down * bendsAlong - x * bendsAside | 0, column = a >> 16, row = b >> 16;
        if (column < 0 || row < 0 || column >= wide - 1 || row >= tall - 1) continue;
        const n = row * wide + column, next = a >> 8 & 255, below = b >> 8 & 255;
        const deep = edge + ((within[n]! * (256 - next) + within[n + 1]! * next) * (256 - below) + (within[n + wide]! * (256 - next) + within[n + wide + 1]! * next) * below >> 12);
        if (deep > 0) this.darken(o, deep >= 2 * edge ? 256 : EASED[deep * eases >> 16]!);
      }
    }
  }

  /** `cover` goes up to 256. */
  private darken(at: number, cover: number): void {
    const { behind, tone } = this, red = behind[at]!, green = behind[at + 1]!, blue = behind[at + 2]!;
    if (tone[0]! < red) behind[at] = red + ((tone[0]! - red) * cover + 128 >> 8);
    if (tone[1]! < green) behind[at + 1] = green + ((tone[1]! - green) * cover + 128 >> 8);
    if (tone[2]! < blue) behind[at + 2] = blue + ((tone[2]! - blue) * cover + 128 >> 8);
    if (tone[3]! > behind[at + 3]!) behind[at + 3] = tone[3]!;
  }

  /** A hand is nearer than all of them, and is laid over them. */
  private lay(hand: Figure, at: Stance, shift: number, lift: number, comesOut = 1): void {
    const { throws } = this.glass, { unseen, touched } = this, { wide, tall, within } = hand, spot = placed(hand, at, 0, shift, lift), { cos, sin } = spot, look = handAt(at.head, comesOut);
    const half = SQUARE / 2, [x0, x1, y0, y1] = reach(hand, at, shift, lift);
    for (let top = y0 - y0 % SQUARE; top <= y1; top += SQUARE) for (let left = x0 - x0 % SQUARE; left <= x1; left += SQUARE) {
      const u = Math.floor(cos * (left + half) + sin * (top + half) + spot.u), v = Math.floor(cos * (top + half) - sin * (left + half) + spot.v), square = squareOf(left, top);
      if (u < 0 || v < 0 || u >= wide || v >= tall || unseen[square] || within[v * wide + u]! / EIGHTHS < -look.soft - SQUARE * .75 - look.bends * throws[square]!) continue;
      touched[square] = 1;
      this.print(hand, spot, look, left, top);
    }
  }

  /** A square of a hand, in its own colours. */
  private print({ wide, tall, within, shade }: Figure, { cos, sin, u: fromU, v: fromV }: Placed, { soft, bends, shows, drowns }: HandLook, left: number, top: number): void {
    const { slopes } = this.glass, { behind } = this, throws = bends / SIXTEENTHS, edge = soft * EIGHTHS;
    for (let y = top, bottom = Math.min(TALL, top + SQUARE); y < bottom; y++) for (let x = left, i = y * WIDE + left; x < left + SQUARE; x++, i++) {
      const a = x + .5 + slopes[i * 2]! * throws, b = y + .5 + slopes[i * 2 + 1]! * throws, u = cos * a + sin * b + fromU - .5, v = cos * b - sin * a + fromV - .5;
      if (u < 0 || v < 0 || u >= wide - 1 || v >= tall - 1) continue;
      const column = Math.floor(u), row = Math.floor(v), n = row * wide + column, across = u - column, down = v - row;
      const one = (1 - across) * (1 - down), next = across * (1 - down), below = (1 - across) * down, last = across * down;
      const deep = within[n]! * one + within[n + 1]! * next + within[n + wide]! * below + within[n + wide + 1]! * last;
      if (deep <= -edge) continue;
      const cover = smoothstep(-edge, edge, deep), lies = cover * shows, o = i * 4, m = n * 4, under = m + wide * 4;
      for (let c = 0; c < 3; c++) behind[o + c]! += (shade[m + c]! * one + shade[m + 4 + c]! * next + shade[under + c]! * below + shade[under + 4 + c]! * last - behind[o + c]!) * lies;
      behind[o + 3]! += (255 - behind[o + 3]!) * cover * drowns;
    }
  }

  /** Where a hand lay a moment ago the glass is damp: the relief drowns in it, and the night comes through clearer. */
  private moisten(t: number, wakes: number): void {
    const { damp, soaked, touched, behind, light } = this;
    this.dryUntil(Math.floor(t / WRITTEN));
    for (let square = 0; square < SQUARES; square++) {
      if (!soaked[square]) continue;
      touched[square] = 1;
      const left = square % ACROSS * SQUARE, top = Math.floor(square / ACROSS) * SQUARE;
      for (let y = top, bottom = Math.min(TALL, top + SQUARE); y < bottom; y++) for (let i = y * WIDE + left, end = i + SQUARE; i < end; i++) {
        const o = i * 4, wet = damp[i]! * (255 - behind[o + 3]!) * wakes / (255 * 255);
        for (let c = 0; c < 3; c++) behind[o + c]! += (light[o + c]! - behind[o + c]!) * wet * .55;
        behind[o + 3]! += (255 - behind[o + 3]!) * wet * .85;
      }
    }
  }

  /** From moment to moment the glass dries a little, and the hands that lie on it wet it again. Begun anew from far enough back, it comes to the same. */
  private dryUntil(now: number): void {
    const { damp, soaked } = this, moments = Math.ceil(DRIES / WRITTEN);
    if (!(this.dampAt <= now)) {
      this.dampAt = now - moments;
      damp.fill(0);
      soaked.fill(0);
    }
    for (; this.dampAt < now; this.dampAt++) {
      for (let square = 0; square < SQUARES; square++) if (soaked[square]) soaked[square] = this.dry(square, Math.ceil(255 / moments));
      const at = (this.dampAt + 1) * WRITTEN;
      this.press(this.glass.figures.lowHand, lowHand(at));
      this.press(this.glass.figures.highHand, highHand(at));
    }
  }

  /** 1 as long as there is some damp left in the square. */
  private dry(square: number, by: number): number {
    const { damp } = this, left = square % ACROSS * SQUARE, top = Math.floor(square / ACROSS) * SQUARE;
    let wet = 0;
    for (let y = top, bottom = Math.min(TALL, top + SQUARE); y < bottom; y++) for (let i = y * WIDE + left, end = i + SQUARE; i < end; i++) {
      damp[i] = Math.max(0, damp[i]! - by);
      if (damp[i]) wet = 1;
    }
    return wet;
  }

  private press({ wet, wide, tall, left, top, root: [rootX, rootY] }: Figure, at: Stance): void {
    if (at.head > .1) return;
    const { damp, soaked } = this, cos = Math.cos(at.turn), sin = Math.sin(at.turn), fromX = Math.floor(left + at.x), fromY = Math.floor(top + at.y);
    for (let y = Math.max(0, fromY), bottom = Math.min(TALL, fromY + tall); y < bottom; y++) for (let x = Math.max(0, fromX), right = Math.min(WIDE, fromX + wide); x < right; x++) {
      const i = y * WIDE + x, a = x - rootX - at.x, b = y - rootY - at.y, u = Math.round(cos * a + sin * b + rootX - left), v = Math.round(cos * b - sin * a + rootY - top);
      if (u < 0 || v < 0 || u >= wide || v >= tall || wet[v * wide + u]! <= damp[i]!) continue;
      damp[i] = wet[v * wide + u]!;
      soaked[squareOf(x, y)] = 1;
    }
  }

  /** The strokes of the relief over them all. Where there is nobody, nor was in the last picture, the glass is as it was. */
  private strike(): void {
    const { picture, behind, relief, touched, struck } = this;
    for (let square = 0; square < SQUARES; square++) {
      if (!touched[square] && !struck[square]) continue;
      struck[square] = touched[square]!;
      const left = square % ACROSS * SQUARE, top = Math.floor(square / ACROSS) * SQUARE;
      for (let y = top, bottom = Math.min(TALL, top + SQUARE); y < bottom; y++) for (let o = (y * WIDE + left) * 4, end = o + SQUARE * 4; o < end; o += 4) {
        const red = behind[o]!, green = behind[o + 1]!, blue = behind[o + 2]!, stroke = strokeOver(red, green, blue) * (255 - behind[o + 3]!);
        picture[o] = red + (relief[o]! * stroke + HALF >> 16);
        picture[o + 1] = green + (relief[o + 1]! * stroke + HALF >> 16);
        picture[o + 2] = blue + (relief[o + 2]! * stroke + HALF >> 16);
      }
    }
  }

  /** The bottle stands in the room: it stays where it is while the pane gives behind it. */
  private cutOut(at: number): void {
    const { edge, bottle } = this.glass;
    this.cutAt = at;
    for (let i = 0; i < AREA; i++) this.picture[i * 4 + 3] = edge[i]! * (this.bottled ? 1 - (bottle[i + at] ?? 0) / 255 : 1);
  }

  /** What tells the painting from the pane put together here. */
  private compare(painting: Pixels): void {
    this.touched.fill(1);
    this.strike();
    for (let i = 0; i < AREA * 4; i++) this.apart[i] = i % 4 < 3 ? painting.data[i]! - this.picture[i]! : 0;
  }

  /** Of all that, its strokes: what is finer than a body, where no one had marked them. */
  private keepStrokes(): void {
    const { edge, bottle, marked } = this.glass, { behind, relief, apart } = this;
    const sure = Float32Array.from({ length: AREA }, (_, i) => (edge[i]! > 250 && !(this.bottled && bottle[i]! > 5) ? 1 - marked[i]! / 255 : 0)), weight = blurred(sure);
    const broad = [0, 1, 2].map(c => blurred(sure.map((known, i) => known * apart[i * 4 + c]!)));
    for (let i = 0, o = 0; i < AREA; i++, o += 4) {
      const stroke = strokeOver(behind[o]!, behind[o + 1]!, behind[o + 2]!) * (255 - behind[o + 3]!) / ONE;
      if (stroke < .05) continue;
      for (let c = 0; c < 3; c++) relief[o + c] = aByte(relief[o + c]! + sure[i]! * (apart[o + c]! - broad[c]![i]! / (weight[i]! + 1e-4)) / stroke);
    }
  }
}

/** The strength of a stroke over each level of light, for a level of the sheet: it takes its own from behind. */
const STROKES = Uint8Array.from({ length: 256 }, (_, light) => 256 / RELIEF * (STROKE - (STROKE - IN_THE_DARK) * (1 - smoothstep(58, 127, light)))), HALF = ONE / 2;
const strokeOver = (red: number, green: number, blue: number): number => STROKES[red * 77 + green * 151 + blue * 28 >> 8]!;
/** How much of him there is from just out of his outline to just in it. */
const COVERS = 255, EASED = Uint16Array.from({ length: COVERS + 1 }, (_, i) => 256 * smoothstep(0, COVERS, i));

/** The squares that nothing shows of, however far the door gives: a blow pushes it by 5 pixels, and lifts it by 3. */
function unseen({ edge, bottle }: Glass, bottled: boolean): Uint8Array {
  const squares = new Uint8Array(SQUARES).fill(1);
  const behindIt = (x: number, y: number): boolean => {
    if (!bottled || x < 5 || y < 3) return false;
    for (let b = y - 3; b <= y; b++) for (let a = x - 5; a <= x; a++) if (bottle[b * WIDE + a]! < 253) return false;
    return true;
  };
  for (let y = 0; y < TALL; y++) for (let x = 0; x < WIDE; x++) if (edge[y * WIDE + x] && !behindIt(x, y)) squares[squareOf(x, y)] = 0;
  return squares;
}

/** Where a point (x, y) of the pane falls in the piece of somebody: at (`cos` x + `sin` y + `u`, `cos` y - `sin` x + `v`). */
interface Placed { readonly cos: number; readonly sin: number; readonly u: number; readonly v: number }
/** He leans from his feet: `up` is how high on him, from 0 to 1. */
function placed({ fine, left, top, root: [rootX, rootY] }: Figure, at: Stance, up: number, shift: number, lift: number): Placed {
  const cos = Math.cos(at.turn) * fine / at.size, sin = Math.sin(at.turn) * fine / at.size;
  const x = shift - rootX - at.x - at.bend * up * up, y = lift - rootY - at.y - at.lift * up * up;
  return { cos, sin, u: cos * x + sin * y + (rootX - left) * fine, v: cos * y - sin * x + (rootY - top) * fine };
}

/** How a body shows through the glass: the farther from it the softer, the more thrown about by the relief and the paler. */
interface Look { readonly soft: number; readonly bends: number; readonly pale: number; readonly close: number }
/** A body is round: where its outline is, it has already left the glass it is pressed on. */
const ROUNDS = .35;
function lookAt(away: number): Look {
  const edge = Math.max(away, mix(ROUNDS, 1, away));
  return { soft: .9 + 1.9 * edge + .9 * edge * edge, bends: 2.7 * edge, pale: away > 1 ? Math.min(.85, (away - 1) * .5) : 0, close: Math.max(0, 1 - away) };
}

/** A hand lies flat: its outline is sharp on the glass, where it drowns the relief, and lost not far from it. `comesOut` is how much there is to see of it at all. */
interface HandLook { readonly soft: number; readonly bends: number; readonly shows: number; readonly drowns: number }
const handAt = (away: number, comesOut: number): HandLook =>
  ({ soft: .9 + 3 * away + .9 * away * away, bends: 1.7 * away, shows: comesOut * (1 - Math.min(.9, .62 * away)), drowns: comesOut * clamp01(1 - away * 2.2) * .8 });

/** The part of the pane where somebody can be seen, with all the relief may throw him aside. */
function reach({ left, top, wide, tall, fine, root: [rootX, rootY] }: Figure, at: Stance, shift: number, lift: number): readonly [number, number, number, number] {
  const far = Math.max(at.head, at.feet), margin = 2 + 11 * far + far * far, cos = Math.cos(at.turn) * at.size, sin = Math.sin(at.turn) * at.size;
  const corners = [[left, top], [left + wide / fine, top], [left, top + tall / fine], [left + wide / fine, top + tall / fine]].map(([x, y]) => {
    const a = x! - rootX, b = y! - rootY, up = clamp01(-b / (rootY - top)) ** 2;
    return [rootX + at.x - shift + at.bend * up + a * cos - b * sin, rootY + at.y - lift + at.lift * up + a * sin + b * cos] as const;
  });
  const xs = corners.map(corner => corner[0]), ys = corners.map(corner => corner[1]);
  return [Math.max(0, Math.floor(Math.min(...xs) - margin)), Math.min(WIDE - 1, Math.ceil(Math.max(...xs) + margin)),
    Math.max(0, Math.floor(Math.min(...ys) - margin)), Math.min(TALL - 1, Math.ceil(Math.max(...ys) + margin))];
}

/** A plane of the pane without what is finer than a few pixels. */
function blurred(plane: Float32Array): Float32Array {
  const along = (from: Float32Array, step: number, lines: number, next: number, length: number): Float32Array => {
    const to = new Float32Array(AREA);
    for (let line = 0; line < lines; line++) for (let n = 0; n < length; n++) {
      let sum = 0;
      for (let d = -3; d <= 3; d++) sum += from[line * next + Math.min(length - 1, Math.max(0, n + d)) * step]! * (4 - Math.abs(d));
      to[line * next + n * step] = sum / 16;
    }
    return to;
  };
  return along(along(plane, 1, TALL, WIDE, WIDE), WIDE, WIDE, 1, TALL);
}
