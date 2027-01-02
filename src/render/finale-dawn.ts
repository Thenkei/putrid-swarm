// What the last pictures lay over their paintings, depending on how the week went.
//
// The garden of the seventh dawn is two paintings (plate_victory, then plate_finale_dawn) with la
// Maire's lectern on its side in both. When she was not stopped on the last night a patch of grass
// takes it out of either, and she is drawn on her cart among the others. Those Hugo helped are laid
// in as well: the baker and the family in the garden, the man across the street at his window
// beyond the shed's fence. On the ride before it, another house stands on the lane where it is turned over. Every position
// is in pixels of the plate as it ships; the plates are never repainted.
// core/finale.ts says who is shown; this only knows where.

import clearedUrl from '../assets/finale-dawn-cleared.webp';
import clearedVictoryUrl from '../assets/finale-dawn-cleared-victory.webp';
import neighbourUrl from '../assets/finale-dawn-neighbour.webp';
import laneHouseUrl from '../assets/finale-lane-house.webp';
import type { Helped, MayorAtDawn } from '../core/finale';
import { smoothstep } from '../core/math';
import { STAGE_H, STAGE_W } from '../engine/app';
import { sprite } from '../engine/assets';
import { place, type Piece, type Sheet } from './cutout';
import layout from './finale-dawn.json';
import { copyOf, type Framing } from './finale-desk';
import { drawStems, windOn, type Stem } from './living-plate';
import { hash2, valueNoise } from './noise';

/** Where a plate was drawn on the stage (what `drawPlate` returns). */
export interface PlateRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The size the garden, shed and lane plates ship at. */
const PLATE = { w: 1280, h: 853 } as const;
/** The grass under the lectern and the megaphone, as tools/finale-dawn-patch.mjs cuts it. */
const PATCH = { x: 792, y: 436, w: 352, h: 200 } as const;

interface Standing {
  readonly key: string;
  /** Where the feet are, and how tall the figure stands. */
  readonly x: number;
  readonly y: number;
  readonly h: number;
}

/** On her cart where the lectern lay, megaphone up, turned to the door like everybody else. */
const MAYOR: Standing = { key: 'boss_mayor_back', x: 1012, y: 612, h: 235 };
/** Furthest back first, so whoever stands nearer is drawn over them. */
const IN_THE_GARDEN: Readonly<Partial<Record<Helped, Standing>>> = {
  // By the gap in the palisade, apart from the others, the open shackle at his foot.
  baker: { key: 'shed_baker_more_stand', x: 1190, y: 514, h: 160 },
  // The back row: the two pairs of ochre trousers, and the boy who looks round.
  family: { key: 'finale_family', x: 728, y: 704, h: 182 },
};

/** The sprites the garden needs, by their key in the art manifest. */
export const DAWN_SPRITES: readonly string[] = [MAYOR.key, ...Object.values(IN_THE_GARDEN).map((who) => who.key)];

/** The corner of his house beyond the fence, behind what grows there, as tools/shed-dawn.py cuts it (`HOUSE`). */
const HOUSE = { x: 0, y: 180, w: 200, h: 285 } as const;

/** The low house of the lane, whole, where its gabled one stands, as tools/finale-lane-house.py cuts it (`BOX`). */
const LANE_HOUSE = { x: 0, y: 105, w: 495, h: 545 } as const;

let art: Record<'cleared' | 'clearedVictory' | 'neighbour' | 'laneHouse', HTMLImageElement> | undefined;

const image = (url: string): HTMLImageElement => {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img;
};
const ready = (img: HTMLImageElement): boolean => img.complete && img.naturalWidth > 0;

/** Starts loading the pictures that are not in the art manifest. */
export function prepareFinaleDawn(): void {
  art ??= { cleared: image(clearedUrl), clearedVictory: image(clearedVictoryUrl), neighbour: image(neighbourUrl), laneHouse: image(laneHouseUrl) };
}

function stand(ctx: CanvasRenderingContext2D, plate: PlateRect, who: Standing): void {
  const figure = sprite(who.key);
  if (!figure) return;
  const scale = plate.w / PLATE.w;
  const h = who.h * scale;
  const w = (figure.w / figure.h) * h;
  ctx.drawImage(figure.img, plate.x + who.x * scale - w / 2, plate.y + who.y * scale - h, w, h);
}

/**
 * The lectern and the megaphone taken out of the garden: over either painting, wherever it was drawn.
 * `quiet` is how much of plate_victory still shows: its wider patch, which would cover a villager of
 * the other painting, fades out with it.
 */
export function clearLectern(ctx: CanvasRenderingContext2D, plate: PlateRect, quiet = 0): void {
  prepareFinaleDawn();
  if (!art || !ready(art.cleared)) return;
  const scale = plate.w / PLATE.w;
  const at = [plate.x + PATCH.x * scale, plate.y + PATCH.y * scale, PATCH.w * scale, PATCH.h * scale] as const;
  ctx.drawImage(art.cleared, ...at);
  if (quiet <= 0 || !ready(art.clearedVictory)) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, quiet);
  ctx.drawImage(art.clearedVictory, ...at);
  ctx.restore();
}

/** Who stands in the garden with the village, over plate_finale_dawn, as present as that painting is (`alpha`). */
export function drawDawnCrowd(ctx: CanvasRenderingContext2D, plate: PlateRect, mayor: MayorAtDawn | null, helped: readonly Helped[], alpha: number): void {
  if (alpha <= 0) return;
  const standing = [
    ...(Object.keys(IN_THE_GARDEN) as Helped[]).filter((who) => helped.includes(who)).map((who) => IN_THE_GARDEN[who] as Standing),
    ...(mayor === 'standing' ? [MAYOR] : []),
  ].sort((a, b) => a.y - b.y);
  ctx.save();
  ctx.globalAlpha = alpha;
  for (const who of standing) stand(ctx, plate, who);
  ctx.restore();
}

/** His house beyond the garden, to the left of plate_finale_shed: he raises at the window the lamp he kept on the back door all night. */
export function drawWatchingWindow(ctx: CanvasRenderingContext2D, plate: PlateRect): void {
  prepareFinaleDawn();
  if (!art || !ready(art.neighbour)) return;
  const scale = plate.w / PLATE.w;
  ctx.drawImage(art.neighbour, plate.x + HOUSE.x * scale, plate.y + HOUSE.y * scale, HOUSE.w * scale, HOUSE.h * scale);
}

/** The lane is tiled with its own mirror image: the second house stands on that one, or the first would face itself at every other joint. */
export function drawLaneHouse(ctx: CanvasRenderingContext2D, plate: PlateRect): void {
  prepareFinaleDawn();
  if (!art || !ready(art.laneHouse)) return;
  const scale = plate.w / PLATE.w;
  ctx.drawImage(art.laneHouse, plate.x + LANE_HOUSE.x * scale, plate.y + LANE_HOUSE.y * scale, LANE_HOUSE.w * scale, LANE_HOUSE.h * scale);
}

// ---- the village was already there

// Nobody is seen to come. The mist of the valley swells behind the fence, rolls over the garden and passes us: behind it
// the garden is the painting with everybody in it, before it still the empty one. The two line up to the pixel, and they
// meet where the mist hides everything.

const MIST = layout.mist as unknown as Readonly<Record<string, Piece>>;
/** The fence, the post with the camera, the crow: what stands before the valley. Shapes without paint, filled with either painting. */
const BEFORE = Object.values(layout.before) as unknown as readonly Piece[];
/** The painting in its own pixels. */
const WHOLE: PlateRect = { x: 0, y: 0, ...PLATE };
/** How many pixels of its picture make the width and the height of a whole bank of mist. */
const BANK = { w: 200, h: 68 } as const;
/** How many times smaller than the painting the mist is put together: nothing in it is sharp, and it is then drawn once. */
const SOFT = 5;

/** The house above the tallest hat, from `x` to the right edge: the same in both paintings but for the brush, so it turns by itself. */
const HOUSE_TOP = { x: 720, h: 248, from: 4.35, to: 5.05 } as const;

/** Pixels of the painting from one point of a line to the next. */
const STEP = 160;
/** Where the back of the mist is, second by second: how far down the painting, all the way across it. Before the house, no higher than the hats. */
const BACK: readonly { readonly at: number; readonly line: readonly number[] }[] = [
  { at: 3.5, line: [60, 60, 50, 40, 30, 235, 235, 235, 235] },
  { at: 4.1, line: [180, 160, 130, 100, 95, 235, 235, 235, 235] },
  // The file on the slope has stood there since the music stopped. Then some among the vegetables.
  { at: 4.5, line: [265, 240, 190, 155, 165, 235, 235, 235, 235] },
  { at: 4.85, line: [310, 318, 305, 270, 245, 240, 238, 236, 235] },
  // Before the porch, then at the gate.
  { at: 5.2, line: [370, 395, 405, 375, 340, 320, 312, 302, 290] },
  { at: 5.5, line: [455, 500, 530, 510, 455, 430, 440, 430, 395] },
  // On the mown path.
  { at: 5.78, line: [545, 610, 670, 665, 600, 585, 610, 595, 545] },
  // The three in front of us.
  { at: 6.04, line: [635, 730, 815, 840, 795, 780, 810, 790, 725] },
  { at: 6.3, line: [800, 890, 960, 990, 980, 975, 990, 980, 925] },
  { at: 6.7, line: [1160, 1210, 1260, 1280, 1280, 1280, 1280, 1280, 1260] },
];
const FROM = BACK[0]!.at, TO = BACK.at(-1)!.at;

const mix = (a: number, b: number, share: number): number => a + (b - a) * share;
const part = (v: number): number => v - Math.floor(v);

/** How far down the painting the back of the mist is, `x` pixels across it. */
export function backOfMist(t: number, x: number): number {
  const along = Math.min(BACK[0]!.line.length - 1.001, Math.max(0, x / STEP)), node = Math.floor(along), share = smoothstep(0, 1, along - node);
  const at = (key: number): { s: number; y: number } => {
    const { at: s, line } = BACK[Math.min(BACK.length - 1, Math.max(0, key))]!;
    return { s, y: mix(line[node]!, line[node + 1]!, share) };
  };
  if (t <= FROM) return at(0).y;
  if (t >= TO) return at(BACK.length - 1).y;
  const key = BACK.findIndex((next) => next.at > t) - 1, a = at(key), b = at(key + 1), before = at(key - 1), after = at(key + 2);
  // It does not change its pace at once from one line to the next.
  const pace = (p: typeof a, q: typeof a): number => (q.s > p.s ? (q.y - p.y) / (q.s - p.s) : 0);
  const long = b.s - a.s, u = (t - a.s) / long, out = pace(before, b) * long, into = pace(a, after) * long;
  const y = (2 * u ** 3 - 3 * u ** 2 + 1) * a.y + (u ** 3 - 2 * u ** 2 + u) * out + (3 * u ** 2 - 2 * u ** 3) * b.y + (u ** 3 - u ** 2) * into;
  return y + (valueNoise(x / 130, t * .9, 17) - .5) * y * .2;
}
/** How deep the mist is there, `y` down the painting: uneven, more of it towards us, and down to the grass along the front of the house. */
const deepAt = (t: number, x: number, y: number): number =>
  (34 + y * .12) * (.72 + .7 * valueNoise(x / 190, t * .5, 5)) * (1 + .8 * smoothstep(640, 800, x) * (1 - smoothstep(5, 5.45, t)));
/** How much of it has come, `x` pixels across: over the fence all at once, then round the corner of the house and along its front. */
const comeTo = (t: number, x: number): number => (x < HOUSE_TOP.x ? smoothstep(3.6, 4.05, t) : smoothstep(0, .3, t - 4.35 - (x - HOUSE_TOP.x) / 1400));

/** Pixels of the painting to a column of it, and how far into the mist one painting gives way to the other. */
const COLUMN = 80, UNDER = .62;
/** How far down the painting everybody already stands, column by column: nowhere the mist has not come. */
export const shownDownTo = (t: number): number[] => Array.from({ length: PLATE.w / COLUMN }, (_, i) => {
  const x = (i + .5) * COLUMN, y = backOfMist(t, x);
  return x > HOUSE_TOP.x && comeTo(t, x) < 1 ? 0 : Math.max(0, Math.round(y + deepAt(t, x, y) * UNDER));
});

/** One bank of mist: the middle of it, how wide it is, and how much of it there is. */
interface Bank { readonly cel: string; readonly x: number; readonly y: number; readonly wide: number; readonly much: number; readonly flip: boolean }
/** Less of a bank than this is not seen. */
const FAINT = .03;

/** Pixels of the painting from one of its banks to the next, and how far down it the stage ever shows. */
const LANE = 136, SHOWN = 775;
/** What rolls over the garden: thick under its back, in streaks where it runs ahead along the ground and where it is left behind. */
export function rollingMist(t: number): Bank[] {
  const banks: Bank[] = [];
  if (t <= FROM || t >= TO) return banks;
  for (let lane = 0; lane < 11; lane++) {
    const dice = (n: number): number => hash2(lane, n, 7);
    for (let row = 0; row < 2; row++) {
      const x = LANE * (lane - .7 + .5 * row) + 60 * (valueNoise(t * .7, lane + 20 * row, 3) - .5), y = backOfMist(t, x);
      banks.push({ cel: `bank_${Math.floor(dice(row) * 4)}`, x, y: y + deepAt(t, x, y) * (.45 + .42 * row), wide: 310 + y * .56, much: (.92 - .08 * row) * comeTo(t, x), flip: dice(row + 4) > .5 });
    }
    for (let wisp = 0; wisp < 2; wisp++) {
      const turn = t / 1.3 + dice(10 + wisp), u = part(turn), round = Math.floor(turn) * 13;
      const x = LANE * (lane - .5 + hash2(lane, wisp, 19 + round)) + 46 * u, back = backOfMist(t, x), y = back + deepAt(t, x, back) * mix(1.7, -1.1, u);
      banks.push({ cel: `wisp_${Math.floor(hash2(lane, wisp, 29 + round) * 4)}`, x, y, wide: 270 + y * .5, much: .85 * smoothstep(0, .2, u) * (1 - smoothstep(.6, 1, u)) * comeTo(t, x), flip: hash2(lane, wisp, 31 + round) > .5 });
    }
  }
  return banks.filter((bank) => bank.much >= FAINT && reach(bank).top < SHOWN);
}
/** How far over the painting a bank reaches. */
function reach({ cel, x, y, wide }: Bank): { left: number; top: number; right: number; bottom: number } {
  const [, , , h, , top] = MIST[cel]!, size = wide / BANK.w;
  return { left: x - wide / 2, top: y + (top - BANK.h / 2) * size, right: x + wide / 2, bottom: y + (top + h - BANK.h / 2) * size };
}

/** The middle of the valley behind the fence, at every 100 pixels from the left edge. */
const VALLEY = [235, 215, 180, 150, 125, 105, 96, 92, 92];
/** What lies in the valley all the time. It is slow, swells before it comes over the fence, and never quite goes. */
export function valleyMist(t: number): Bank[] {
  const much = .55 * smoothstep(0, 2.5, t) + .45 * smoothstep(3, 4, t) - .7 * smoothstep(4.1, 4.75, t), swell = smoothstep(3, 4.1, t);
  return Array.from({ length: 9 }, (_, i) => {
    const along = part(i / 9 + t * .011), x = -60 + 880 * along, node = Math.min(VALLEY.length - 2, Math.max(0, Math.floor(x / 100)));
    const y = mix(VALLEY[node]!, VALLEY[node + 1]!, x / 100 - node) + 34 * (hash2(i, 1, 9) - .5) + 5 * Math.sin(t * .5 + i * 2.4) - 12 * swell;
    return { cel: `${i % 3 ? 'bank' : 'wisp'}_${i % 4}`, x, y, wide: (270 + 90 * hash2(i, 2, 9)) * (1 + .35 * swell), much: much * smoothstep(0, .12, along) * (1 - smoothstep(.88, 1, along)), flip: hash2(i, 3, 9) > .5 };
  });
}

/** Banks put together on a small canvas and laid over the painting, as far as they reach on the ground they may be on. */
function drawBanks(ctx: CanvasRenderingContext2D, small: CanvasRenderingContext2D, mist: Sheet, banks: readonly Bank[], ground: Piece | undefined): void {
  if (!banks.length || !ground) return;
  small.setTransform(1, 0, 0, 1, 0, 0);
  small.globalCompositeOperation = 'source-over';
  small.clearRect(0, 0, small.canvas.width, small.canvas.height);
  for (const { cel, x, y, wide, much, flip } of banks) {
    const size = wide / BANK.w / SOFT;
    small.globalAlpha = much;
    small.setTransform(flip ? -size : size, 0, 0, size, x / SOFT, y / SOFT);
    place(small, mist, MIST[cel], -BANK.w / 2, -BANK.h / 2);
  }
  small.setTransform(1, 0, 0, 1, 0, 0);
  small.globalAlpha = 1;
  small.globalCompositeOperation = 'destination-in';
  place(small, mist, ground);
  const [, , wide, tall, from, high] = ground, ends = banks.map(reach);
  const x = Math.max(from, Math.floor(Math.min(...ends.map(({ left }) => left)) / SOFT)), w = Math.min(from + wide, Math.ceil(Math.max(...ends.map(({ right }) => right)) / SOFT)) - x;
  const y = Math.max(high, Math.floor(Math.min(...ends.map(({ top }) => top)) / SOFT)), h = Math.min(high + tall, Math.ceil(Math.max(...ends.map(({ bottom }) => bottom)) / SOFT)) - y;
  if (w > 0 && h > 0) ctx.drawImage(small.canvas, x, y, w, h, x * SOFT, y * SOFT, w * SOFT, h * SOFT);
}

const WIND = layout.wind as unknown as Readonly<Record<keyof typeof layout.wind, Piece>>;
/** The end of the oak's lowest bough, where it holds, and what hangs from its two twigs. */
const BOUGH: Stem = { piece: WIND.bough, root: [138, 84], lean: -.05 };
const LEAVES: readonly Stem[] = [
  { piece: WIND.leaf_near, root: [160, 92], lean: -.08, late: .2 },
  { piece: WIND.leaf_far, root: [184, 87], lean: -.1, late: .35 },
];
/** Two foxgloves in the near corner: the longer one comes later. */
const FOXGLOVES: readonly Stem[] = [
  { piece: WIND.spike_far, root: [1208, 745], lean: .075 },
  { piece: WIND.spike_near, root: [1196, 790], lean: .07, late: .3 },
];

/** What the wind still moves, when nobody does. */
function drawWind(ctx: CanvasRenderingContext2D, art: Sheet, t: number): void {
  const { piece, root: [x, y], lean } = BOUGH;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(windOn(BOUGH.root, t) * lean);
  ctx.translate(-x, -y);
  place(ctx, art, piece);
  drawStems(ctx, art, LEAVES, t);
  ctx.restore();
  drawStems(ctx, art, FOXGLOVES, t);
}

/** What the garden is drawn with: both paintings, the mist, what grows, what stands before the valley in each, and where the mist is put together. */
interface Garden {
  readonly quiet: CanvasImageSource;
  readonly crowd: CanvasImageSource;
  readonly mist: Sheet;
  readonly wind: Sheet;
  readonly beforeQuiet: Sheet;
  readonly beforeCrowd: Sheet;
  readonly small: CanvasRenderingContext2D;
}
let garden: Garden | undefined;

function gardenOfDawn(): Garden | undefined {
  const quiet = sprite('plate_victory')?.img, crowd = sprite('plate_finale_dawn')?.img;
  const mist = sprite('finale_dawn_mist'), wind = sprite('finale_dawn_wind'), before = sprite('finale_dawn_before');
  if (!quiet || !crowd || !mist || !wind || !before) return undefined;
  if (garden?.quiet === quiet && garden.crowd === crowd) return garden;
  const filled = (painting: CanvasImageSource): HTMLCanvasElement | undefined => copyOf(before.img, before.w, before.h, true, (ctx) => {
    ctx.globalCompositeOperation = 'source-atop';
    for (const [sx, sy, w, h, left, top] of BEFORE) ctx.drawImage(painting, left, top, w, h, sx, sy, w, h);
  });
  const beforeQuiet = filled(quiet), beforeCrowd = filled(crowd);
  const small = Object.assign(document.createElement('canvas'), { width: Math.ceil(PLATE.w / SOFT), height: Math.ceil(PLATE.h / SOFT) }).getContext('2d');
  if (!beforeQuiet || !beforeCrowd || !small) return undefined;
  garden = { quiet, crowd, mist, wind, beforeQuiet: { img: beforeQuiet }, beforeCrowd: { img: beforeCrowd }, small };
  return garden;
}

/**
 * Both paintings of the garden at once: everybody down to `line`, and nobody below. Cut in columns, as a clip of that
 * shape costs as much as a painting. `cleared` is whether the lectern is taken out of the empty one.
 */
function drawBoth(ctx: CanvasRenderingContext2D, { quiet, crowd }: Garden, line: readonly number[], t: number, cleared: boolean): void {
  const piece = (img: CanvasImageSource, x: number, w: number, top: number, bottom: number): void => {
    // Each laps over the next by a pixel, or a thread of what was there before would show between them.
    const y = Math.max(0, top), wide = Math.min(w + 1, PLATE.w - x), h = Math.min(PLATE.h, bottom) - y;
    if (h > 0) ctx.drawImage(img, x, y, wide, h, x, y, wide, h);
  };
  const house = smoothstep(HOUSE_TOP.from, HOUSE_TOP.to, t);
  for (const [left, right] of [[0, HOUSE_TOP.x], [HOUSE_TOP.x, PLATE.w]] as const) {
    const columns = line.slice(left / COLUMN, right / COLUMN), wide = right - left, turning = left > 0 && house < 1;
    const top = turning ? HOUSE_TOP.h : 0, flat = Math.max(top, Math.min(...columns));
    piece(quiet, left, wide, turning ? 0 : flat, PLATE.h);
    if (left && cleared) clearLectern(ctx, WHOLE, 1);
    if (turning) {
      ctx.globalAlpha = house;
      piece(crowd, left, wide, 0, top);
      ctx.globalAlpha = 1;
    }
    piece(crowd, left, wide, top, flat);
    columns.forEach((y, i) => piece(crowd, left + i * COLUMN, COLUMN, flat - 1, y));
  }
}

/** Draws above `line` only: whoever Hugo helped comes out of the mist with the others. */
function above(ctx: CanvasRenderingContext2D, line: readonly number[], draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  line.forEach((y, i) => ctx.rect(i * COLUMN, 0, COLUMN, y));
  ctx.clip();
  draw();
  ctx.restore();
}

/**
 * The garden of the last dawn, `t` seconds into it: nobody, then the mist, and behind it the whole village. False while
 * any of it is missing: the two paintings are then shown one after the other, as they are.
 */
export function drawVillage(ctx: CanvasRenderingContext2D, { zoom, focusX, focusY }: Framing, t: number, mayor: MayorAtDawn | null, helped: readonly Helped[]): boolean {
  const art = gardenOfDawn();
  if (!art) return false;
  const scale = Math.max(STAGE_W / PLATE.w, STAGE_H / PLATE.h) * zoom, cleared = mayor === 'standing';
  const people = (): void => {
    if (cleared) clearLectern(ctx, WHOLE);
    drawDawnCrowd(ctx, WHOLE, mayor, helped, 1);
  };
  ctx.save();
  ctx.translate((STAGE_W - PLATE.w * scale) * focusX, (STAGE_H - PLATE.h * scale) * focusY);
  ctx.scale(scale, scale);
  if (t <= FROM) {
    ctx.drawImage(art.quiet, 0, 0, PLATE.w, PLATE.h);
    if (cleared) clearLectern(ctx, WHOLE, 1);
  } else if (t < TO) {
    const line = shownDownTo(t);
    drawBoth(ctx, art, line, t, cleared);
    above(ctx, line, people);
  } else {
    ctx.drawImage(art.crowd, 0, 0, PLATE.w, PLATE.h);
    people();
  }
  place(ctx, art.wind, WIND.sky);
  place(ctx, art.wind, WIND.grass);

  // What of the roll has not come over the fence yet is still behind it.
  const roll = rollingMist(t);
  drawBanks(ctx, art.small, art.mist, [...valleyMist(t), ...roll.filter(({ x, y }) => x < 850 && y < 360)], MIST.valley);
  const passed = smoothstep(4.25, 4.6, t), before = (sheet: Sheet, alpha: number): void => {
    ctx.globalAlpha = alpha;
    for (const piece of BEFORE) place(ctx, sheet, piece);
    ctx.globalAlpha = 1;
  };
  if (passed < 1) before(art.beforeQuiet, 1);
  if (passed > 0) before(art.beforeCrowd, passed);
  drawWind(ctx, art.wind, t);
  drawBanks(ctx, art.small, art.mist, roll, MIST.garden);
  ctx.restore();
  return true;
}
