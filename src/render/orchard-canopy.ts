// What he looks at so as not to look at his arm: the branches over him. Their apples, their leaves and their thin twigs
// are cut loose (tools/orchard-canopy.py) and each holds by the point it was cut at. They hardly stir by themselves, but
// he leans on that tree: every stroke of the saw runs through it, and what is thin answers later, and for longer.

import { swung } from './alive';
import { DEGREE, place, type Pieces, type Pivot, type Sheet } from './cutout';
import { windOn } from './living-plate';
import { hash2, smoothstep } from './noise';
import layout from './orchard-canopy.json';

export const CANOPY_SPRITE = 'orchard_canopy';
export const CANOPY_PIECES = layout.pieces as unknown as Pieces;

/** A stroke of the saw, on the clock of the scene. */
export interface Stroke { readonly at: number; readonly side: 'left' | 'right' }

/** Degrees nothing turns past, whatever it hangs on. */
const MOST = 13;
/** Where he leans on the tree, in pixels of plate_orchard_canopy, and how far a shock runs along it in a second. */
const TRUNK: Pivot = [330, 470], RUNS = 9000;
/** How much a stroke makes the tree drop, next to how much it pushes it aside. */
const DROP = .6;

/** Degrees a stroke turns something, how many times a second it swings back and forth, how soon it settles, and degrees it leans in a gust. */
interface Habit { readonly knock: number; readonly rate: number; readonly settles: number; readonly lean: number }

interface Hung {
  readonly name: string;
  readonly root: Pivot;
  /** Its middle, seen from its root. */
  readonly weight: Pivot;
  readonly habit: Habit;
  /** Seconds the shock takes to reach it. */
  readonly late: number;
  readonly carries: readonly Hung[];
}

const LISTED = Object.entries(layout.hung as unknown as Readonly<Record<string, { root: Pivot; weight: Pivot; on?: string }>>);

function habitOf(name: string, [across, down]: Pivot): Habit {
  const reach = 2 * Math.hypot(across, down), own = hash2(Math.round(across * 10), Math.round(down * 10), 5);
  if (name.endsWith('apple')) return { knock: 12.5, rate: 1.45, settles: 3.3, lean: 1.4 };
  if (name.includes('leaf')) return { knock: 12, rate: 1.9 + .8 * own, settles: 3.1 + own, lean: 4.5 };
  return { knock: Math.min(7.5, 290 / reach), rate: Math.min(3.6, 20 / Math.sqrt(reach)), settles: 1.7 + .5 * own, lean: Math.min(2.4, 90 / reach) };
}

const hungOn = (twig: string | undefined, late: number): readonly Hung[] => LISTED.filter(([, one]) => one.on === twig).map(([name, { root, weight }]) => {
  const reached = late + (twig ? .035 : .02 + Math.hypot(root[0] - TRUNK[0], root[1] - TRUNK[1]) / RUNS);
  return { name, root, weight, habit: habitOf(name, weight), late: reached, carries: hungOn(name, reached) };
});

const FALLING = 'leaf_falling';
/** The leaf that was painted in mid-air, and the way it points. */
const IN_AIR: Pivot = (layout.hung[FALLING].root as unknown as Pivot), LYING: Pivot = [-61, 58];
const TREE = hungOn(undefined, 0).filter(({ name }) => name !== FALLING);
const APPLE_TWIG = TREE.find(({ name }) => name === 'twig_1')!;

/** Pixels of the plate his eyes go to the right to find the apple, `since` he looked up, and then to keep it as he falls back (`fall`, 0 to 1). */
export const gaze = (since: number, fall: number): number => (80 + 90 * fall) * smoothstep(0, 1.5, since);

/** A leaf coming down: pixels a second, pixels and seconds of its swing from side to side, seconds from the top of the picture to where
 * the first was painted, and seconds from one leaf to the next. */
const FALL = { speed: 64, wide: 46, swing: 2.7, seconds: 7.5, every: 10 } as const;

/** Nearly `v`, and never past `most`. */
const within = (v: number, most: number): number => v / (1 + (v / most) ** 4) ** .25;

/** A knock that takes something `1` aside at its furthest. */
function knocked(since: number, rate: number, settles: number): number {
  const turning = Math.PI * 2 * rate, peak = Math.atan2(turning, settles) / turning;
  return swung(since, rate, settles) / swung(peak, rate, settles);
}

/** How the strokes shake something: 1 is a whole knock, clockwise. */
function shaken({ weight: [across, down], habit: { rate, settles }, late }: Hung, time: number, strokes: readonly Stroke[]): number {
  const length = Math.hypot(across, down) * Math.hypot(1, DROP);
  return strokes.reduce((sum, { at, side }) => sum + (across * DROP + (side === 'left' ? down : -down)) / length * knocked(time - at - late, rate, settles), 0);
}

/** Degrees it is turned from how it was painted, `carried` of them by what it hangs on. */
const turned = (hung: Hung, time: number, strokes: readonly Stroke[], carried: number): number =>
  within(carried + hung.habit.knock * shaken(hung, time, strokes) + hung.habit.lean * windOn(hung.root, time, hung.late), MOST);

const turnAbout = (ctx: CanvasRenderingContext2D, [x, y]: Pivot, turn: number): void => {
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.translate(-x, -y);
};

/** How much of itself a shaken leaf still shows, turning on its stalk: 1 as it was painted, and never less than half. */
const faced = (shake: number): number => 1 - .5 * shake ** 2 / (1 + shake ** 2);

/** Draws a leaf turned on its stalk: `width` of 1 is how it was painted. */
function narrowed(ctx: CanvasRenderingContext2D, [x, y]: Pivot, [across, down]: Pivot, width: number): void {
  const lies = Math.atan2(down, across);
  ctx.translate(x, y);
  ctx.rotate(lies);
  ctx.scale(1, width);
  ctx.rotate(-lies);
  ctx.translate(-x, -y);
}

function drawHung(ctx: CanvasRenderingContext2D, art: Sheet, hung: Hung, time: number, strokes: readonly Stroke[], carried = 0): void {
  const turn = turned(hung, time, strokes, carried);
  ctx.save();
  turnAbout(ctx, hung.root, (turn - carried) * DEGREE);
  if (hung.name.includes('leaf')) narrowed(ctx, hung.root, hung.weight, faced(shaken(hung, time - .09, strokes)));
  place(ctx, art, CANOPY_PIECES[hung.name]);
  for (const one of hung.carries) drawHung(ctx, art, one, time, strokes, turn);
  ctx.restore();
}

/** One leaf and then another comes down, rocking, `since` seconds after he looked up. The first is where it was painted half a second in. */
function drawFalling(ctx: CanvasRenderingContext2D, art: Sheet, since: number): void {
  for (let nth = Math.max(0, Math.floor((since - FALL.seconds) / FALL.every) - 1); nth * FALL.every < since + FALL.seconds; nth++) {
    const own = (seed: number): number => (nth ? hash2(nth, seed, 91) : .5);
    const at = since - .5 - nth * FALL.every - (nth && own(1) * 5);
    if (at < -FALL.seconds || at > FALL.seconds) continue;
    // It swings down from side to side like something hung from the sky: slow and steep at each end, quick and flat between them.
    const swing = Math.PI * 2 * at / FALL.swing, aside = Math.cos(swing), flat = Math.sin(swing) ** 2;
    ctx.save();
    ctx.translate(IN_AIR[0] + (own(2) - .5) * 340, IN_AIR[1] + FALL.speed * at + 26 * flat);
    if (own(3) > .5) ctx.scale(-1, 1);
    ctx.translate(FALL.wide * (aside - 1), 0);
    ctx.rotate((1 - aside) * 40 * DEGREE);
    ctx.translate(-IN_AIR[0], -IN_AIR[1]);
    narrowed(ctx, IN_AIR, LYING, 1 - .35 * flat);
    place(ctx, art, CANOPY_PIECES[FALLING]);
    ctx.restore();
  }
}

/** The painting of the branches with nothing hanging in it, in its own pixels. What was behind never moves: it is put together once. */
export function bared(plate: Sheet, art: Sheet, width: number, height: number): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // Nothing is seen through it, and a canvas that says so costs no more to draw than the painting did.
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;
  ctx.drawImage(plate.img, 0, 0, width, height);
  for (const [name] of LISTED) place(ctx, art, CANOPY_PIECES[`${name}_behind`]);
  return canvas;
}

/** What hangs over him, laid over that, `since` seconds after he looked up. */
export function drawHanging(ctx: CanvasRenderingContext2D, art: Sheet, time: number, strokes: readonly Stroke[], since: number): void {
  for (const hung of TREE) drawHung(ctx, art, hung, time, strokes);
  drawFalling(ctx, art, since);
}

/** The apple he looks at, by itself, where drawHanging has it. */
export function drawApple(ctx: CanvasRenderingContext2D, art: Sheet, time: number, strokes: readonly Stroke[]): void {
  const apple = APPLE_TWIG.carries[0]!, twig = turned(APPLE_TWIG, time, strokes, 0);
  ctx.save();
  turnAbout(ctx, APPLE_TWIG.root, twig * DEGREE);
  turnAbout(ctx, apple.root, (turned(apple, time, strokes, twig) - twig) * DEGREE);
  place(ctx, art, CANOPY_PIECES.apple_alone);
  ctx.restore();
}
