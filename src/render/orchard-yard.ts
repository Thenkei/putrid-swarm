// The orchard at dawn has air in it: one wind crosses it from the old tree to the lantern, and everything that holds by one
// end goes with it, the near things far and slowly, the far ones hardly. Mist slides between the trunks, a ripe apple comes
// off, and a rabbit at the foot of the pole hears it. The same wind, lighter, goes through the three places one stops at.
// Everything here is a function of the second it is given. The pieces are cut out of the paintings by tools/orchard-yard.py
// and lie over them: at rest they are them.

import type { Place } from '../core/orchard';
import { sprite, type Sprite } from '../engine/assets';
import { calmMotion } from '../engine/motion';
import { swung, sway } from './alive';
import { DEGREE, hinged, place, type Piece, type Pieces, type Pivot, type Sheet } from './cutout';
import { waver } from './lighting';
import { windOn } from './living-plate';
import { hash2, smoothstep, valueNoise } from './noise';
import layout from './orchard-yard.json';

/** In pixels of plate_orchard. */
const YARD = layout.yard as unknown as Pieces;
/** In pixels of plate_orchard_pole, plate_orchard_tree and plate_orchard_fence: a name begins with the stop it is at. */
const STOPS = layout.stops as unknown as Pieces;
const ROOTS = layout.roots as unknown as Readonly<Record<string, Pivot>>;
/** Where a long blade is jointed, and how far its tip hangs below that: -1 for a tip that stands, 1 for one that hangs. */
const TIPS = layout.tips as unknown as Readonly<Record<string, readonly [x: number, y: number, hangs: number]>>;
const named = (all: object, start: string): readonly string[] => Object.keys(all).filter((name) => name.startsWith(start));
const pieces = (sheet: Pieces, start: string): readonly Piece[] => named(sheet, start).map((name) => sheet[name] as Piece);

const bares = new Map<string, HTMLCanvasElement>();

/**
 * The painting of the yard, or of one of its stops, without what moves in it: what was behind each piece is laid on a copy
 * of it, once. To lay it all anew in every frame would cost a fifth of the painting. Undefined when nothing is to move: the
 * painting itself is shown then.
 */
export function barePlate(stop?: Place): HTMLCanvasElement | undefined {
  const name = stop ? `plate_orchard_${stop}` : 'plate_orchard';
  const plate = sprite(name), art = sprite(stop ? 'orchard_stops' : 'orchard_yard');
  if (!plate || !art || calmMotion()) return undefined;
  const known = bares.get(name);
  if (known) return known;
  const bare = Object.assign(document.createElement('canvas'), { width: plate.w, height: plate.h });
  bare.dataset.art = name;
  const ctx = bare.getContext('2d', { alpha: false });
  ctx?.drawImage(plate.img, 0, 0, plate.w, plate.h);
  const patches = stop ? pieces(STOPS, `${stop}-behind-`) : [...pieces(YARD, 'behind-tree-'), ...pieces(YARD, 'under-'), YARD['behind-rabbit']];
  if (ctx) for (const patch of patches) place(ctx, art, patch);
  bares.set(name, bare);
  return bare;
}

/** Lets go of the pictures kept aside, some twenty megabytes: the orchard is played once, and then there is a whole game to go. */
export function forgetYard(): void {
  bares.clear();
  bough = null;
  veil = null;
}

/** Between two gusts the air still breathes, now here, now there: nothing that grows is ever quite still. */
const breath = ([x]: Pivot, time: number): number => .14 * sway(time, .11, x / 90);
const blown = (root: Pivot, time: number, late = 0): number => windOn(root, time, late) + breath(root, time - late);

// ───────────────────────────── Grass ─────────────────────────────

interface Blade {
  readonly root: Pivot;
  readonly foot: readonly Piece[];
  readonly tip: readonly Piece[];
  readonly joint: (typeof TIPS)[string] | undefined;
  /** How far a gust leans it, and the seconds it comes after it: what is long bends more, and comes later. */
  readonly degrees: number;
  readonly late: number;
}
const bladeOf = (sheet: Pieces, name: string, degrees: number, late: number): Blade =>
  ({ root: ROOTS[name] as Pivot, foot: pieces(sheet, `${name}.`), tip: pieces(sheet, `${name}-tip.`), joint: TIPS[name], degrees, late });

/** From the farthest to the nearest. */
const BLADES = ([
  ['left-stalk', 4.5, .05], ['left-d', 5.5, .2], ['left-h', 4.5, .3], ['left-j', 5.5, .35], ['left-l', 5, .35],
  ['left-m', 5, .2], ['left-n', 6, .45], ['right-b', 5, .1], ['right-d', 5, .25], ['right-g', 5, .3], ['right-i', 6, .35],
  ['right-j', 5.5, .2],
] as const).map(([name, degrees, late]) => bladeOf(YARD, name, degrees, late));
/** Pixels the tops of the deep grass and the heather go at the height of a gust, from the farthest to the nearest. */
const SWARDS: readonly (readonly [name: string, reach: number])[] = [
  ['sward-f', 2], ['sward-g', 2.8], ['sward-h', 2.8], ['sward-c', 3], ['sward-a', 3], ['sward-b', 3.2], ['sward-i', 3.2], ['sward-j', 3.2], ['heather-a', 3.6],
];

function turnAbout(ctx: CanvasRenderingContext2D, [x, y]: Pivot, turn: number): void {
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.translate(-x, -y);
}

/** A blade leans from its foot, and its tip goes on from there: a tip that hangs is blown up and out, one that stands is blown down. */
function drawBlade(ctx: CanvasRenderingContext2D, art: Sheet, { root, foot, tip, joint, degrees, late }: Blade, seed: number, time: number, strength = 1): void {
  const turn = degrees * DEGREE * strength;
  const lean = windOn(root, time, late) * (1 + .1 * sway(time, 1.4 + (seed % 5) * .13, seed)) + breath(root, time);
  const bend = windOn(root, time, late + .3) * (1 + .35 * sway(time, 1.1 + (seed % 7) * .11, seed + 9)) + breath(root, time - .6);
  ctx.save();
  turnAbout(ctx, root, turn * lean);
  for (const band of foot) place(ctx, art, band);
  if (joint) {
    turnAbout(ctx, [joint[0], joint[1]], -joint[2] * 1.2 * turn * bend);
    for (const band of tip) place(ctx, art, band);
  }
  ctx.restore();
}

function drawGrass(ctx: CanvasRenderingContext2D, art: Sheet, time: number): void {
  for (const [name, reach] of SWARDS) place(ctx, art, YARD[name], reach * blown(ROOTS[name] as Pivot, time));
  BLADES.forEach((blade, seed) => drawBlade(ctx, art, blade, seed, time));
}

// ───────────────────────────── Mist ─────────────────────────────

/** What is seen of the air between the trunks, one window of it above the other in the picture where the banks are cut out. */
const AIR = pieces(YARD, 'air-').map((piece, i, all) => ({ piece, row: all.slice(0, i).reduce((rows, [, , , h]) => rows + h, 0) }));
/** Two banks between the trunks: where the first stands, how wide and tall it is drawn, the pixels it goes in a second, and how much of it is seen. */
const BANKS = [
  { from: 0, top: 220, wide: 620, tall: 230, speed: 7, alpha: .5 },
  { from: 300, top: 250, wide: 430, tall: 190, speed: 15, alpha: .55 },
] as const;
/** Mist goes a pixel in this many parts of a second: to draw it anew more often shows nothing. */
const MIST_STEPS = 15;
let veil: { readonly canvas: HTMLCanvasElement; step: number } | null = null;

function banks(aside: CanvasRenderingContext2D, art: Sheet, time: number): void {
  const [sx, sy, sw, sh] = YARD.bank as Piece;
  for (const { piece: [x, y, w, h, left, top, fine = 1], row } of AIR) {
    aside.save();
    aside.beginPath();
    aside.rect(0, row, w, h);
    aside.clip();
    aside.clearRect(0, row, w, h);
    for (const { from, top: high, wide, tall, speed, alpha } of BANKS) {
      const shift = (from + time * speed - left) % wide;
      aside.globalAlpha = alpha;
      for (let at = shift > 0 ? shift - wide : shift; at < w / fine; at += wide) aside.drawImage(art.img, sx, sy, sw, sh, at * fine, row + (high - top) * fine, wide * fine, tall * fine);
    }
    aside.globalAlpha = 1;
    aside.globalCompositeOperation = 'destination-in';
    aside.drawImage(art.img, x, y, w, h, 0, row, w, h);
    aside.restore();
  }
}

/** The banks slide behind the trunks and the leaves: they are drawn aside and cut out by the air of the painting before they are laid over it. */
function drawMist(ctx: CanvasRenderingContext2D, art: Sheet, time: number): void {
  veil ??= { canvas: Object.assign(document.createElement('canvas'), { width: Math.max(...AIR.map(({ piece }) => piece[2])), height: AIR.reduce((rows, { piece }) => rows + piece[3], 0) }), step: -1 };
  const step = Math.floor(time * MIST_STEPS), aside = veil.canvas.getContext('2d');
  if (!aside) return;
  if (step !== veil.step) banks(aside, art, step / MIST_STEPS);
  veil.step = step;
  for (const { piece: [, , w, h, left, top, fine = 1], row } of AIR) ctx.drawImage(veil.canvas, 0, row, w, h, left, top, w / fine, h / fine);
}

// ───────────────────────────── The trees ─────────────────────────────

/** Pixels the leaves of the trees in the mist go: the golden one is the farthest. */
const CLUMPS = named(YARD, 'clump-').map((name, i) => ({ name, seed: i, reach: i < 4 ? 2.4 : 1.8 }));

function drawClumps(ctx: CanvasRenderingContext2D, art: Sheet, time: number): void {
  for (const { name, seed, reach } of CLUMPS) {
    const wind = reach * blown(ROOTS[name] as Pivot, time, (seed % 3) * .12);
    place(ctx, art, YARD[name], wind, .5 * wind * sway(time, .7, seed));
  }
}

const TWIGS = ([['twig-d', 1.6, 0], ['twig-c', 1.8, .1], ['twig-b', 2.4, .1], ['twig-a', 1.5, .2], ['sapling', 1.8, .1]] as const)
  .map(([name, degrees, late]) => ({ root: ROOTS[name] as Pivot, bands: pieces(YARD, `${name}.`), degrees, late }));
const LEAVES = [...named(YARD, 'leaf-'), ...named(YARD, 'ivy-')].map((name, i) => ({ name, seed: i, lean: (name.startsWith('ivy') ? -8 : -13) * DEGREE }));
/** Each swings at its own rate, and takes its own time to settle. */
const APPLES = {
  ripe: { root: ROOTS.twig as Pivot, rate: .95, settles: .55, lean: -8 * DEGREE },
  'apple-a': { root: ROOTS['apple-a'] as Pivot, rate: 1.15, settles: .7, lean: -8 * DEGREE },
  'apple-c': { root: ROOTS['apple-c'] as Pivot, rate: 1.4, settles: .8, lean: -11 * DEGREE },
} as const;

/** What a hung thing makes of the last seconds of wind: it starts late, goes past, comes back, and settles after the gust has gone. */
function swinging(root: Pivot, time: number, rate: number, settles: number): number {
  const step = .11, turn = Math.PI * 2 * rate;
  let swing = 0;
  for (let ago = step / 2; ago < 4; ago += step) swing += windOn(root, time, ago) * swung(ago, rate, settles) * step;
  return swing * (settles * settles + turn * turn) / turn;
}

/** How far a leaf is turned by the wind: it never comes to rest in it, and no two keep time. Seen from close by it is large, and goes at a slower `pace`. */
const fluttering = (root: Pivot, time: number, seed: number, pace = 1): number =>
  windOn(root, time, .05 + (seed % 4) * .06) * (1 + .7 * sway(time, pace * (1.3 + (seed % 5) * .17), seed)) + breath(root, time);

const hangs = ({ root, rate, settles, lean: far }: (typeof APPLES)[keyof typeof APPLES], time: number): number => far * swinging(root, time, rate, settles);

function drawBough(ctx: CanvasRenderingContext2D, art: Sheet, time: number, acts: Acts): void {
  for (const { root, bands, degrees, late } of TWIGS) {
    const turn = degrees * DEGREE * blown(root, time, late);
    for (const band of bands) hinged(ctx, art, band, root, turn);
  }
  const since = time - acts.falls;
  const spring = swung(since, 2.6, 3);
  if (since < 0) for (const part of ['twig', 'apple-b']) hinged(ctx, art, YARD[part], APPLES.ripe.root, hangs(APPLES.ripe, time));
  else hinged(ctx, art, YARD.twig, APPLES.ripe.root, hangs(APPLES.ripe, acts.falls) * Math.exp(-3 * since) - (.05 + .16 * spring));
  hinged(ctx, art, YARD['apple-a'], APPLES['apple-a'].root, hangs(APPLES['apple-a'], time) + .1 * spring);
  hinged(ctx, art, YARD['apple-c'], APPLES['apple-c'].root, hangs(APPLES['apple-c'], time));
  for (const { name, seed, lean: far } of LEAVES) {
    const root = ROOTS[name] as Pivot;
    hinged(ctx, art, YARD[name], root, far * fluttering(root, time, seed));
  }
}

// ───────────────────────────── What happens ─────────────────────────────

/** The seconds at which the yard does something. */
interface Acts {
  /** The ripe apple of the near tree comes off. */
  readonly falls: number;
  /** An apple of the tree behind does: only for who watches the rabbit closely, where the near tree is out of sight. */
  readonly drops?: number;
  /** The rabbit hears it, one ear turned to the house. */
  readonly hears: number;
  /** Its nose goes back down to the cable. */
  readonly gnaws: number;
  /** Whether it was at the cable before. */
  readonly busy?: boolean;
}
/** In the wide view: once the title has gone, with the first gust at the old tree. */
export const OPENING: Acts = { falls: 2.75, hears: 3.5, gnaws: 5.1 };
/** What the clue of the ears tells, in its order and at the pace it is read, from the second `opened` on. */
export const overheard = (opened: number): Acts => ({ ...OPENING, drops: opened + 1, hears: opened + 1.95, gnaws: opened + 4, busy: true });

interface Leg { readonly from: number; readonly x: number; readonly y: number; readonly up: number; readonly turn: number }
/** Seconds from the near tree down to the wood pile. */
const LANDS = .55;
/** Where an apple goes, on plate_orchard: each leg starts at a second, at a place, and rises `up` pixels on its way to the next. */
const ONTO_THE_PILE: readonly Leg[] = [
  { from: 0, x: 407.4, y: 227.2, up: 0, turn: 0 },
  { from: LANDS, x: 407.4, y: 503, up: 15, turn: 6 },
  { from: .95, x: 422, y: 526, up: 5, turn: 20 },
  { from: 1.17, x: 431, y: 539.6, up: 0, turn: 32 },
];
const INTO_THE_GRASS: readonly Leg[] = [
  { from: 0, x: 571, y: 215, up: 0, turn: 0 },
  { from: .6, x: 571, y: 496, up: 13, turn: 9 },
  { from: .9, x: 564, y: 499, up: 3, turn: -35 },
  { from: 1.05, x: 561.5, y: 500, up: 0, turn: -48 },
];
/** The shade under an apple that lies is painted for the pile: how far it is from there to the grass. */
const SHADE_TO_GRASS = [130.5, -43] as const;

/** Where an apple is and how far it has rolled, `since` seconds after its stalk gave: it drops, bounces and rolls, and lies still. */
function fallen(legs: readonly Leg[], since: number): { x: number; y: number; turn: number } {
  const nth = legs.filter(({ from }) => since >= from).length - 1;
  const leg = legs[Math.max(0, nth)] as Leg, next = legs[nth + 1];
  if (nth < 0) return leg;
  if (!next) return { ...leg, turn: leg.turn - 9 * swung(since - leg.from, 2.4, 5) };
  const t = (since - leg.from) / (next.from - leg.from);
  const y = nth === 0 ? leg.y + (next.y - leg.y) * t * t : leg.y + (next.y - leg.y) * t - 4 * leg.up * t * (1 - t);
  return { x: leg.x + (next.x - leg.x) * t, y, turn: leg.turn + (next.turn - leg.turn) * t };
}
export const ripeAt = (since: number): ReturnType<typeof fallen> => fallen(ONTO_THE_PILE, since);

/** In pixels of plate_orchard: the middle of the ripe apple as it is painted. */
const RIPE: Pivot = [407.4, 227.2];

/** It hops off a twig of the wood pile, which springs, and lies behind a branch. */
function drawRipe(ctx: CanvasRenderingContext2D, art: Sheet, time: number, falls: number): void {
  const since = time - falls;
  if (since < 0) return;
  place(ctx, art, YARD['behind-perch']);
  hinged(ctx, art, YARD.perch, [399.5, 514.6], 9 * DEGREE * swung(since - LANDS, 3.1, 4.5));
  const { x, y, turn } = ripeAt(since);
  const { root } = APPLES.ripe;
  // The gust that takes it off holds it aside: it falls from there, and has made up for it when it lands.
  const aside = hangs(APPLES.ripe, falls) * Math.max(0, 1 - since / LANDS);
  const lying = smoothstep(.95, 1.17, since);
  ctx.save();
  ctx.globalAlpha *= .5 * lying;
  place(ctx, art, YARD.shadow);
  ctx.restore();
  hinged(ctx, art, YARD.ripe, RIPE, turn * DEGREE + aside, x - RIPE[0] - aside * (RIPE[1] - root[1]), y - RIPE[1] + aside * (RIPE[0] - root[0]));
  if (lying > 0) place(ctx, art, YARD.branch);
}

/** Another one, farther off: it sinks behind a tuft, which shivers at each bounce. */
function drawDropped(ctx: CanvasRenderingContext2D, art: Sheet, since: number): void {
  if (since < 0) return;
  const { x, y, turn } = fallen(INTO_THE_GRASS, since);
  ctx.save();
  ctx.globalAlpha *= .5 * smoothstep(.9, 1.05, since);
  place(ctx, art, YARD.shadow, ...SHADE_TO_GRASS);
  ctx.restore();
  hinged(ctx, art, YARD.windfall, [0, 0], turn * DEGREE, x, y);
  hinged(ctx, art, YARD.tuft, ROOTS.tuft as Pivot, 7 * DEGREE * (swung(since - .6, 3.2, 3.5) + .6 * swung(since - .9, 3.6, 4)));
}

// ───────────────────────────── The rabbit ─────────────────────────────

const EARS_EVERY = 6;

/** 0 to 1: how far an ear is turned to the house, `since` seconds after it heard something: it snaps round, listens, and lets go. */
const pricked = (since: number, listens: number): number => smoothstep(0, .12, since) * (1 - smoothstep(listens, listens + .45, since));

/** How far each ear is turned, and 0 to 1 how far the head is down at the cable. The ears never keep time: now one, now the other, now twice. */
export function rabbitAt(time: number, { hears, gnaws, busy = false }: Acts): { left: number; right: number; down: number } {
  const since = time - gnaws - 2.5, nth = Math.floor(since / EARS_EVERY);
  const at = since - nth * EARS_EVERY - .3 - hash2(nth, 5, 31);
  const which = hash2(nth, 7, 32), far = .55 + .45 * hash2(nth, 9, 33);
  const later = since < 0 ? 0 : Math.max(pricked(at, .3 + .9 * hash2(nth, 3, 34)), hash2(nth, 2, 35) > .6 ? pricked(at - 1.9, .2) : 0) * far;
  const first = pricked(time - hears, 1.15);
  const listening = since < 0 ? 0 : smoothstep(-.35, 0, at) * (1 - smoothstep(1.4, 2.2, at));
  return {
    left: which < .5 ? later : .25 * later,
    right: Math.max(first, which < .5 ? .2 * later : later),
    down: busy && time < gnaws ? 1 - smoothstep(hears - .05, hears + .16, time) : smoothstep(gnaws, gnaws + .55, time) * (1 - .75 * listening),
  };
}

/** Seen from behind: the ears turn, and the head goes down behind the back. Its face is never seen. */
function drawRabbit(ctx: CanvasRenderingContext2D, art: Sheet, time: number, acts: Acts): void {
  const { left, right, down } = rabbitAt(time, acts);
  const chews = .55 * down * smoothstep(.35, .6, valueNoise(time * .6, 3, 8)) * Math.max(0, Math.sin(time * 21));
  const dy = 3.2 * down + chews;
  for (const [name, turned, side] of [['ear-left', left, -1], ['ear-right', right, 1]] as const) {
    const [x, y] = ROOTS[name] as Pivot;
    ctx.save();
    ctx.translate(x, y + dy);
    ctx.rotate(side * turned * 27 * DEGREE);
    ctx.scale(1 - .3 * turned, 1);
    ctx.translate(-x, -y);
    place(ctx, art, YARD[name]);
    ctx.restore();
  }
  place(ctx, art, YARD.head, 0, dy);
  place(ctx, art, YARD.back);
}

// ───────────────────────────── The lantern ─────────────────────────────

const HOOK: Pivot = [1128, 137];
const WICK: Pivot = [1127.6, 226];

/** The lantern hardly swings, and its flame never stands quite still: when it sinks, the glass and the wall go darker with it. */
function drawLantern(ctx: CanvasRenderingContext2D, art: Sheet, time: number): void {
  const wind = windOn(HOOK, time);
  const light = waver(time, 4) * (1 - .35 * Math.max(0, wind));
  ctx.save();
  turnAbout(ctx, HOOK, -.7 * DEGREE * swinging(HOOK, time, .62, .5));
  place(ctx, art, YARD.lantern);
  place(ctx, art, YARD['behind-flame']);
  ctx.translate(WICK[0], WICK[1]);
  ctx.rotate((5 * wind + 2.5 * sway(time, .9, 3)) * DEGREE);
  ctx.scale(1, .9 + .16 * light);
  ctx.translate(-WICK[0], -WICK[1]);
  place(ctx, art, YARD.flame);
  ctx.restore();
  const dark = .55 * (.62 - light);
  if (dark <= 0) return;
  ctx.save();
  ctx.globalAlpha *= dark;
  place(ctx, art, YARD.shade);
  ctx.restore();
}

// ───────────────────────────── Leaves in the wind ─────────────────────────────

/** Seconds between two strong gusts: that is how the wind of the yard is made. */
const GUST_EVERY = Math.PI * 2 / .39;
/** Leaves that go with a gust, on plate_orchard: when after its front, from where, by how much, in how many seconds, and how large they start and end. */
const FLIGHTS = [
  { name: 'loose-a', at: 3.3, x: 775, y: 300, across: 500, down: 150, lasts: 3.4, size: [.35, 1] },
  { name: 'loose-b', at: 3.6, x: 20, y: 470, across: 1260, down: 110, lasts: 4.6, size: [1, 1.1] },
  { name: 'loose-c', at: 2.9, x: 412, y: 290, across: 240, down: 300, lasts: 3.1, size: [.8, .9] },
  { name: 'loose-d', at: 4.3, x: 330, y: 160, across: 950, down: 330, lasts: 4.2, size: [.7, 1] },
] as const;

/** A few leaves let go as the gust passes, tumble across the yard, and are gone with it. */
function drawLoose(ctx: CanvasRenderingContext2D, art: Sheet, time: number): void {
  const gust = Math.floor(time / GUST_EVERY);
  FLIGHTS.forEach(({ name, at, x, y, across, down, lasts, size: [small, large] }, seed) => {
    const chance = hash2(gust, seed, 41);
    const since = time - gust * GUST_EVERY - at - 1.2 * chance;
    if (since <= 0 || since >= lasts) return;
    const gone = since / lasts, size = small + (large - small) * gone, [, , w, h, left, top] = YARD[name] as Piece;
    ctx.save();
    ctx.globalAlpha *= smoothstep(0, .12, since) * (1 - smoothstep(lasts - .35, lasts, since));
    ctx.translate(x + across * gone ** 1.15, y + down * gone ** 1.5 + 24 * (chance - .5) + 15 * sway(since, .55, seed + gust));
    ctx.rotate(since * (2.1 + chance) + .7 * sway(since, .8, seed));
    ctx.scale(size * Math.cos(since * (4.3 + chance) + seed), size);
    place(ctx, art, YARD[name], -left - w / 2, -top - h / 2);
    ctx.restore();
  });
}

// ───────────────────────────── Close to the lens ─────────────────────────────

const NEAR_GRASS = { orchard_fg_grass_a: { root: [132, 700], reach: 30 }, orchard_fg_grass_b: { root: [1160, 700], reach: 28 } } as const;
const BANDS = 8;

/** The tall grass by the back door, its foot at `x`, `y` of the stage. It bends: its foot stays, and its tips come a little later than its middle. */
export function drawNearGrass(ctx: CanvasRenderingContext2D, key: keyof typeof NEAR_GRASS, x: number, y: number, height: number, time: number): void {
  const art = sprite(key);
  if (!art) return;
  const { root, reach } = NEAR_GRASS[key];
  const still = calmMotion(), bands = still ? 1 : BANDS;
  const width = art.w / art.h * height;
  const aside = (up: number): number => (still ? 0 : reach * up ** 1.7 * (windOn(root, time, .15 + up * .4) + .12 * sway(time, .16, root[0])));
  ctx.save();
  ctx.translate(x, y);
  for (let band = 0; band < bands; band++) {
    const low = band / bands, high = (band + 1) / bands;
    const slope = (aside(low) - aside(high)) / (height / bands);
    ctx.save();
    ctx.transform(1, 0, slope, 1, aside(low) + slope * low * height, 0);
    // A pixel more than the band: two bands that only touch would let a hair of the yard through.
    const top = (1 - high) * art.h, rows = Math.min(art.h - top, art.h / bands + 1);
    ctx.drawImage(art.img, 0, top, art.w, rows, -width / 2, -high * height, width, rows / art.h * height);
    ctx.restore();
  }
  ctx.restore();
}

const BOUGH: Pivot = [1043, 140];
/** In pixels of the sprite orchard_fg_branch: what hangs from it, where it is held, a line round it, and the box that holds it. */
const HUNG = Object.entries(layout.bough as unknown as Readonly<Record<string, readonly Pivot[]>>).map(([name, [root, ...outline]], seed) => {
  const xs = outline.map(([x]) => x), ys = outline.map(([, y]) => y), left = Math.min(...xs), top = Math.min(...ys);
  return { name, root: root as Pivot, outline, seed, box: [left, top, Math.max(...xs) - left, Math.max(...ys) - top] as const };
});
let bough: { readonly wood: HTMLCanvasElement; readonly hung: HTMLCanvasElement } | null = null;

/** A copy of the bough with only what hangs from it, or all but that. Cut once: to clip it anew in every frame costs more than to draw it. */
function cutBough(art: Sprite, hung: boolean): HTMLCanvasElement {
  const copy = Object.assign(document.createElement('canvas'), { width: art.w, height: art.h });
  copy.dataset.art = 'orchard_fg_branch';
  const ctx = copy.getContext('2d');
  if (!ctx) return copy;
  ctx.beginPath();
  if (!hung) ctx.rect(0, 0, art.w, art.h);
  for (const { outline } of HUNG) {
    outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
  ctx.clip('evenodd');
  ctx.drawImage(art.img, 0, 0, art.w, art.h);
  return copy;
}

/** The bough over the lens, the middle of its top at `x`, `y` of the stage: it gives slowly, each leaf flutters on its own stalk, and the apple comes last. */
export function drawNearBough(ctx: CanvasRenderingContext2D, x: number, y: number, height: number, time: number): void {
  const art = sprite('orchard_fg_branch');
  if (!art) return;
  const scale = height / art.h, width = art.w / art.h * height;
  ctx.save();
  ctx.translate(x, y);
  if (calmMotion()) ctx.drawImage(art.img, -width / 2, 0, width, height);
  else {
    ctx.scale(scale, scale);
    ctx.rotate(-2.2 * DEGREE * swinging(BOUGH, time, .42, .9));
    ctx.translate(-art.w / 2, 0);
    bough ??= { wood: cutBough(art, false), hung: cutBough(art, true) };
    ctx.drawImage(bough.wood, 0, 0);
    for (const { name, root, box: [left, top, w, h], seed } of HUNG) {
      const turn = name === 'apple' ? -9 * swinging(BOUGH, time, .8, .5) : -11 * windOn(BOUGH, time, .1 + seed * .05) * (1 + .8 * sway(time, .9 + seed * .09, seed));
      ctx.save();
      turnAbout(ctx, root, turn * DEGREE);
      ctx.drawImage(bough.hung, left, top, w, h, left, top, w, h);
      ctx.restore();
    }
  }
  ctx.restore();
}

// ───────────────────────────── The three stops ─────────────────────────────

/** What the wind moves at a stop, from the farthest to the nearest. */
const stopOf = (stop: Place) => ({
  swards: named(ROOTS, `${stop}-sward-`),
  blades: named(ROOTS, `${stop}-blade-`).map((name, i) => bladeOf(STOPS, name, 3.4, .1 + (i % 4) * .1)),
  leaves: named(ROOTS, `${stop}-leaf-`),
  apples: named(ROOTS, `${stop}-apple-`),
});
/** By the pole, only what grows at the two edges of the picture: nothing may stir near the rabbit but its own ear. */
const AT: Readonly<Record<Place, ReturnType<typeof stopOf>>> = { pole: stopOf('pole'), tree: stopOf('tree'), fence: stopOf('fence') };

/**
 * The wind of the yard at one of its stops, in the pixels of that plate: whoever calls has laid `barePlate` at 0, 0. At a
 * `strength` of 0 it is the painting: one comes to a stop through a dissolve, and the wind rises once it is over.
 */
export function drawStop(ctx: CanvasRenderingContext2D, stop: Place, time: number, strength: number): void {
  const art = sprite('orchard_stops');
  if (!art || calmMotion()) return;
  const { swards, blades, leaves, apples } = AT[stop];
  const root = (name: string): Pivot => ROOTS[name] as Pivot;
  for (const name of swards) place(ctx, art, STOPS[name], 2 * strength * blown(root(name), time));
  blades.forEach((blade, seed) => drawBlade(ctx, art, blade, seed, time, strength));
  leaves.forEach((name, seed) => hinged(ctx, art, STOPS[name], root(name), -8 * DEGREE * strength * fluttering(root(name), time, seed, .6)));
  apples.forEach((name, seed) => hinged(ctx, art, STOPS[name], root(name), -5 * DEGREE * strength * swinging(root(name), time, 1.05 + .3 * seed, .7)));
}

/** All that moves in the yard, in the pixels of plate_orchard: whoever calls has laid `barePlate` at 0, 0. */
export function drawYard(ctx: CanvasRenderingContext2D, time: number, acts: Acts = OPENING): void {
  const art = sprite('orchard_yard');
  if (!art || calmMotion()) return;
  drawClumps(ctx, art, time);
  drawMist(ctx, art, time);
  drawRabbit(ctx, art, time, acts);
  drawBough(ctx, art, time, acts);
  drawLantern(ctx, art, time);
  drawGrass(ctx, art, time);
  drawRipe(ctx, art, time, acts.falls);
  if (acts.drops !== undefined) drawDropped(ctx, art, time - acts.drops);
  drawLoose(ctx, art, time);
}
