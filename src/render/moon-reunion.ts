// The mother bends to her cub, held close for three seconds. The painting lies under all of it, and what moves was cut
// out of it (tools/moon-reunion.py): each head is one stiff piece, and the fur that carries it gives with it, drawn
// again from the painting a cell at a time. Every coordinate is a pixel of epic-moon-reunion.webp, 1440 x 672.

import { smoothstep } from '../core/math';
import { sway } from './alive';
import { DEGREE, hinged, place, type Piece, type Pieces, type Pivot, type Sheet } from './cutout';
import LAYOUT from './moon-reunion.json';

export const REUNION_SHEET = 'epic_pack_reunion';
const PIECES = LAYOUT.pieces as unknown as Pieces;
/** Fur cut in cells. Each: where it is, its size, then in hundredths, at its four corners, how much of a head's move the fur follows there and how much of a breath. */
type Net = readonly (readonly number[])[];
const NETS = LAYOUT.nets as Readonly<Record<'mane' | 'nape' | 'shoulder' | 'ruff' | 'tail' | 'standing' | 'rising' | 'low', Net>>;
/** A cell that leans by less than this at its edges, in pixels of its picture, is laid straight: nobody sees it, and without a graphics card it costs a third. */
const SLIPS = .3;
const PAINTING: Piece = [0, 0, 1440, 672, 0, 0];
/** How many pictures each lid was painted in on its way down. */
const LIDS = { herLid: 4, cubLid: 3 } as const;

/** Where their noses meet: both heads rock on it. */
const NOSES: Pivot = [636, 320];
/** What each ear turns on. */
const NEAR_EAR: Pivot = [624, 116];
const FAR_EAR: Pivot = [700, 136];
const CUB_EAR: Pivot = [741, 349];
/** And her thumb, on his flank. */
const THUMB: Pivot = [838, 396];

/** How far something has gone, in pixels of the painting, and turned, in degrees. */
interface Move { readonly x: number; readonly y: number; readonly turn: number }

/** A breath in the cold: whose, the second it is let out, its size beside the painted one, and whether it is the second drawing of it. */
interface Breath { readonly of: 'herBreath' | 'cubBreath'; readonly at: number; readonly size: number; readonly second?: boolean }
const BREATHS: readonly Breath[] = [
  // The two of the painting were let out before the picture came.
  { of: 'herBreath', at: -.62, size: 1 },
  { of: 'cubBreath', at: -.5, size: 1 },
  { of: 'cubBreath', at: .36, size: .86, second: true },
  { of: 'herBreath', at: .72, size: 1.04, second: true },
  { of: 'cubBreath', at: 1.42, size: .92 },
  { of: 'cubBreath', at: 2.14, size: .84, second: true },
  { of: 'herBreath', at: 2.5, size: .96 },
];
/** The nostril each comes from, how long it is seen, and how fast that chest goes. */
const NOSTRILS = {
  herBreath: { from: [604, 318] as Pivot, lasts: 2, pace: 1 },
  cubBreath: { from: [646, 308] as Pivot, lasts: 1.5, pace: .62 },
};
const letOut = (of: Breath['of']): readonly number[] => BREATHS.filter(breath => breath.of === of).map(breath => breath.at);
const HERS = letOut('herBreath'), CUBS = letOut('cubBreath');

/** From mark to mark, resting an instant on each. */
function through(t: number, marks: readonly (readonly [at: number, value: number])[]): number {
  let value = marks[0]![1];
  for (let i = 1; i < marks.length; i++) value += (marks[i]![1] - marks[i - 1]![1]) * smoothstep(marks[i - 1]![0], marks[i]![0], t);
  return value;
}

/** 0 breathed out to 1 breathed in: a chest is full at each second `at` which it lets a breath go. */
export const heave = (at: readonly number[], t: number, pace = 1): number =>
  Math.max(...at.map(full => smoothstep(full - .62 * pace, full, t) * (1 - smoothstep(full, full + .95 * pace, t))));

/** Everything that moves, `t` seconds after the picture is there. */
export function embraceAt(t: number) {
  // Until they touch each has its own way to go; then their noses go together, and lean by turns.
  const apart = 1 - smoothstep(.04, .66, t);
  const press = through(t, [[.62, 0], [1, 1], [1.5, .2], [2.02, 1], [2.7, .3], [3.2, .8]]);
  const meetX = through(t, [[.62, 0], [1.02, 1.6], [1.56, -2], [2.1, 1.2], [2.75, -1.4], [3.3, .6]]);
  const meetY = through(t, [[.62, 0], [1.04, 2.2], [1.58, -2.8], [2.14, 1.6], [2.8, -1.8], [3.3, .6]]);
  const herChest = heave(HERS, t, NOSTRILS.herBreath.pace), cubChest = heave(CUBS, t, NOSTRILS.cubBreath.pace);
  return {
    herChest, cubChest,
    her: {
      x: meetX - 12 * apart + .8 * press + sway(t, .31, 2) * .25,
      y: meetY - 8 * apart + press - .6 * herChest,
      turn: 2.6 * apart + through(t, [[.5, 0], [1.06, -1.2], [1.6, .2], [2.1, -1.7], [2.8, -.4], [3.3, -1.1]]) + sway(t, .23, 5) * .12,
    },
    cub: {
      x: meetX + 2.5 * apart - .8 * press,
      y: meetY + 3.5 * apart - .8 * press - .4 * cubChest,
      turn: 1.6 * apart + through(t, [[.5, 0], [1.04, -1.4], [1.5, .6], [2.08, -2], [2.75, .2], [3.3, -1.2]]) + sway(t, .41, 9) * .2,
    },
    nearEar: through(t, [[.12, 0], [.24, -5], [.44, -1], [.62, -1], [1, -9], [1.3, -7.5]]),
    farEar: through(t, [[.3, 0], [.42, 2.5], [.6, .5], [.74, .5], [1.14, 6], [1.45, 5]]),
    cubEar: through(t, [[.66, 0], [.98, 1], [1.4, .8], [1.72, .25], [2.12, 1], [2.9, .8]]),
    herLid: smoothstep(.48, .8, t),
    cubLid: through(t, [[.68, 0], [.9, 1], [1.5, 1], [1.72, .3], [1.96, .3], [2.14, 1]]),
    thumb: through(t, [[.7, 0], [1.22, 5], [1.9, 1.5], [2.46, 5.5], [3.2, 3.5]]),
  };
}

const moved = ({ x, y, turn }: Move, [px, py]: Pivot, at: Pivot): Pivot => {
  const cos = Math.cos(turn * DEGREE), sin = Math.sin(turn * DEGREE), dx = at[0] - px, dy = at[1] - py;
  return [x + cos * dx - sin * dy - dx, y + sin * dx + cos * dy - dy];
};

/** Fur that gives: each cell of a net, cut from `art`, laid where its four corners have gone with a head and a breath. */
function drawGiving(ctx: CanvasRenderingContext2D, art: Sheet, [sx, sy, w, h, left, top]: Piece, net: Net, move: Move, pivot: Pivot, rise: Pivot): void {
  for (const [x = 0, y = 0, wide = 0, high = 0, ...share] of net) {
    // A cell reaches a little under the next one, so that no line of the painting shows between them.
    const l = Math.max(x - .75, left), t = Math.max(y - .75, top);
    const across = Math.min(x + wide + .75, left + w) - l, down = Math.min(y + high + .75, top + h) - t;
    if (across <= 0 || down <= 0) continue;
    const gone = (k: 0 | 1 | 2 | 3): Pivot => {
      const [dx, dy] = moved(move, pivot, [x + (k % 2) * wide, y + (k >> 1) * high]);
      return [(dx * share[k]! + rise[0] * share[k + 4]!) / 100, (dy * share[k]! + rise[1] * share[k + 4]!) / 100];
    };
    const a = gone(0), b = gone(1), c = gone(2), d = gone(3);
    const alongX = (b[0] + d[0] - a[0] - c[0]) / 2 / wide, downY = (c[1] + d[1] - a[1] - b[1]) / 2 / high;
    let alongY = (b[1] + d[1] - a[1] - c[1]) / 2 / wide, downX = (c[0] + d[0] - a[0] - b[0]) / 2 / high;
    if (Math.max(Math.abs(alongY) * wide, Math.abs(downX) * high) < 2 * SLIPS) alongY = downX = 0;
    const midX = x + wide / 2, midY = y + high / 2;
    ctx.save();
    ctx.transform(1 + alongX, alongY, downX, 1 + downY, (a[0] + b[0] + c[0] + d[0]) / 4 - alongX * midX - downX * midY, (a[1] + b[1] + c[1] + d[1]) / 4 - alongY * midX - downY * midY);
    ctx.drawImage(art.img, l - left + sx, t - top + sy, across, down, l, t, across, down);
    ctx.restore();
  }
}

function carried(ctx: CanvasRenderingContext2D, { x, y, turn }: Move, [px, py]: Pivot, draw: () => void): void {
  ctx.save();
  ctx.translate(px + x, py + y);
  ctx.rotate(turn * DEGREE);
  ctx.translate(-px, -py);
  draw();
  ctx.restore();
}

/** A painted breath let out at a point `age` seconds ago: it leaves small, swells, and is carried up as it thins. */
export function drawBreath(ctx: CanvasRenderingContext2D, art: Sheet, of: Breath['of'], [atX, atY]: Pivot, age: number, { size, second, lean = 0, face = 1 }: { readonly size: number; readonly second?: boolean; readonly lean?: number; readonly face?: number }): void {
  const { from: [x, y], lasts } = NOSTRILS[of];
  if (age <= 0 || age >= lasts) return;
  const swell = size * 1.3 * (1 - Math.exp(-(age + .12) / .5));
  ctx.save();
  ctx.globalAlpha *= smoothstep(0, .2, age) * (1 - smoothstep(.5, lasts, age));
  ctx.translate(atX, atY - 9 * size * age * age);
  ctx.rotate(lean * DEGREE);
  ctx.scale(swell * face, swell);
  ctx.translate(-x, -y);
  place(ctx, art, PIECES[second ? `${of}2` : of]);
  ctx.restore();
}

function drawLid(ctx: CanvasRenderingContext2D, art: Sheet, name: keyof typeof LIDS, down: number): void {
  place(ctx, art, PIECES[name + Math.round(down * LIDS[name])]);
}

/** The two of them over the painting they were cut from, `t` seconds after the picture is there: whoever calls has set the scale. */
export function drawEmbrace(ctx: CanvasRenderingContext2D, painting: HTMLImageElement, art: Sheet, t: number): void {
  const now = embraceAt(t), whole = { img: painting }, still: Move = { x: 0, y: 0, turn: 0 };
  drawGiving(ctx, whole, PAINTING, NETS.shoulder, still, NOSES, [-.7 * now.herChest, -2 * now.herChest]);
  drawGiving(ctx, whole, PAINTING, NETS.mane, now.her, NOSES, [0, 0]);
  drawGiving(ctx, art, PIECES.nape!, NETS.nape, now.her, NOSES, [0, 0]);
  place(ctx, art, PIECES.leaves);
  place(ctx, art, PIECES.chest);
  drawGiving(ctx, whole, PAINTING, NETS.ruff, now.cub, NOSES, [0, -1.3 * now.cubChest]);
  place(ctx, art, PIECES.underThumb);
  hinged(ctx, art, PIECES.thumb, THUMB, now.thumb * DEGREE);
  // The fur of the cub brings with it the strip of night above its back, which would cut a breath drawn before it.
  for (const { of, at, ...drawn } of BREATHS) drawBreath(ctx, art, of, NOSTRILS[of].from, t - at, drawn);
  carried(ctx, now.cub, NOSES, () => {
    place(ctx, art, PIECES.cub);
    drawLid(ctx, art, 'cubLid', now.cubLid);
    hinged(ctx, art, PIECES.cubEar, CUB_EAR, now.cubEar * 9 * DEGREE);
  });
  carried(ctx, now.her, NOSES, () => {
    hinged(ctx, art, PIECES.farEar, FAR_EAR, now.farEar * DEGREE);
    place(ctx, art, PIECES.her);
    drawLid(ctx, art, 'herLid', now.herLid);
    hinged(ctx, art, PIECES.nearEar, NEAR_EAR, now.nearEar * DEGREE);
  });
}

// The cub of the hollow. Its cels (CUB_MOVES in moon-pack.ts) are single drawings: here each of those it holds breathes,
// blinks, and has its ear; the one it stands on has its head and its tail too. Coordinates are pixels of a cel.

export const CUB_ALIVE = 'epic_cub_alive';
const CUB = LAYOUT.cub as unknown as Pieces;
const CEL = { columns: 4, width: 192, height: 152 } as const;
/** What its head and its tail turn on, standing; and its near ear, in the two drawings where it is up. */
const CUB_NECK: Pivot = [124, 84];
const CUB_TAIL: Pivot = [60, 92];
const CUB_EARS = { standing: [131.5, 71], rising: [133.5, 85.5] } as const;
/** How far its back rises on a breath. */
const CUB_BREATH = 1.5;

/** What the cub does of itself, over the drawing it is in: its flank from empty to full, its lid from open to shut, and
 * in degrees its near ear laid back, its head raised and its tail raised. */
export interface CubLife { readonly chest: number; readonly lid: number; readonly ear: number; readonly head: number; readonly tail: number }

/** The drawings that live: standing, half risen, low, flat and bristling. */
export const cubLives = (cel: number): boolean => cel <= 4;

export function drawCub(ctx: CanvasRenderingContext2D, moves: Sheet, art: Sheet, cel: number, life: CubLife): void {
  const upright = cel === 0 ? 'standing' : cel === 1 ? 'rising' : undefined;
  const head: Move = { x: 0, y: 0, turn: cel === 0 ? -life.head : 0 }, rise: Pivot = [0, -CUB_BREATH * life.chest];
  if (cel === 0) drawGiving(ctx, art, CUB.standing!, NETS.tail, { x: 0, y: 0, turn: life.tail }, CUB_TAIL, [0, 0]);
  if (upright) drawGiving(ctx, art, CUB[upright]!, NETS[upright], head, CUB_NECK, rise);
  else drawGiving(ctx, moves, [cel % CEL.columns * CEL.width, Math.floor(cel / CEL.columns) * CEL.height, CEL.width, CEL.height, 0, 0], NETS.low, head, CUB_NECK, rise);
  carried(ctx, head, CUB_NECK, () => {
    if (life.lid > .3) place(ctx, art, CUB[`lid${cel}${life.lid > .8 ? 'shut' : 'half'}`]);
    if (upright) hinged(ctx, art, CUB[`${upright}Ear`], CUB_EARS[upright], -life.ear * DEGREE);
  });
}
